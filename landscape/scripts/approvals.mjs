#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(process.cwd(), ".landscape");
export const artifactFiles = {
  ticket: "00-ticket.md",
  prd: "02-prd.md",
  requirements: "03-requirements.md",
  tickets: "03b-tickets.md",
};
export const boardStatuses = ["proposed", "todo", "in-progress", "review", "blocked", "done"];
export const safe = (s) => typeof s === "string" && /^[\w.-]+$/.test(s) && s !== "." && s !== "..";
export const safeTicket = (s) => safe(s) && !["tend", "knowledge"].includes(s.toLowerCase());
export const read = (p) => existsSync(p) ? readFileSync(p, "utf8") : null;
export const json = (p) => {
  const text = read(p);
  if (text === null) return null;
  try { return JSON.parse(text); } catch { return null; }
};
const dirs = (p) => existsSync(p) ? readdirSync(p).filter((n) => statSync(join(p, n)).isDirectory()).sort() : [];
const votes = (dir) => existsSync(dir)
  ? readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => json(join(dir, f))).filter(Boolean)
  : [];
const digest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

export class ApprovalError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function ticketBase(ticket) {
  if (!safeTicket(ticket)) throw new ApprovalError("invalid ticket");
  const base = join(ROOT, ticket);
  if (!existsSync(base)) throw new ApprovalError("ticket not found", 404);
  return base;
}

function gitDiff(repo, base) {
  if (typeof base !== "string" || !/^[\w][\w./-]*$/.test(base)) return "# invalid base ref";
  const status = spawnSync("git", ["-C", repo, "status", "--porcelain"], { encoding: "utf8" });
  if (status.error || status.status !== 0) return `# git status failed: ${status.error?.message ?? status.stderr}`;
  if (status.stdout.trim()) return "# git worktree has uncommitted changes";
  const diff = spawnSync("git", ["-C", repo, "diff", "-U3", `${base}...HEAD`], { encoding: "utf8" });
  return diff.error || diff.status !== 0 ? `# git diff failed: ${diff.error?.message ?? diff.stderr}` : diff.stdout;
}

function repoPath(ticket, repo) {
  const wt = join(ROOT, ticket, "worktrees", repo);
  return existsSync(wt) ? wt : join(process.cwd(), repo);
}

function proposalState(base) {
  const file = join(base, "proposal.json");
  if (!existsSync(file)) return null;
  const proposal = json(file);
  if (!proposal || !safeTicket(proposal.parent) || !["ticket", "epic"].includes(proposal.type) ||
      typeof proposal.title !== "string" || !proposal.title.trim() ||
      typeof proposal.body !== "string" || !proposal.body.trim() ||
      typeof proposal.provider !== "string" || !proposal.provider.trim() ||
      !(proposal.remoteParent === null || (typeof proposal.remoteParent === "string" && proposal.remoteParent.trim())) ||
      !proposal.fields || typeof proposal.fields !== "object" || Array.isArray(proposal.fields) ||
      Object.keys(proposal).some((key) => !["parent", "type", "title", "body", "provider", "remoteParent", "fields"].includes(key))) {
    return { error: "Invalid proposal.json" };
  }
  if (typeof proposal.remoteParent === "string" && proposal.remoteParent.startsWith("proposal:") &&
      proposal.remoteParent.slice("proposal:".length) !== proposal.parent) return { error: "Remote proposal parent must match the local parent" };
  return proposal;
}

function proposalLink(id, proposal) {
  const seen = new Set([id]);
  let child = id;
  let current = proposal;
  while (current) {
    const parent = current.parent;
    if (seen.has(parent)) return "Proposal parent cycle";
    seen.add(parent);
    const base = join(ROOT, parent);
    if (!existsSync(base)) return `Missing parent: ${parent}`;
    const ids = json(join(base, "proposals.json"));
    if (!Array.isArray(ids) || !ids.includes(child)) return `Proposal not listed by parent: ${parent}`;
    child = parent;
    current = proposalState(base);
    if (current?.error) return `Invalid parent proposal: ${parent}`;
  }
  return null;
}

function proposalText(id, proposal) {
  return `## ${proposal.type === "epic" ? "Epic" : "Ticket"}: ${proposal.title}\n\n` +
    `- Local ID: ${id}\n- Parent: ${proposal.parent}\n- Provider: ${proposal.provider}\n` +
    `- Remote parent: ${proposal.remoteParent ?? "none"}\n\n` +
    `### Fields\n\n${JSON.stringify(proposal.fields, null, 2)}\n\n### Description\n\n${proposal.body}\n`;
}

function proposalList(base) {
  const file = join(base, "proposals.json");
  if (!existsSync(file)) return null;
  const ids = json(file);
  if (!Array.isArray(ids) || ids.some((id) => !safeTicket(id)) || new Set(ids).size !== ids.length)
    return { error: "Invalid proposals.json" };
  const parent = base.slice(ROOT.length + 1);
  const items = [];
  for (const id of ids) {
    if (id === parent || !existsSync(join(ROOT, id))) return { error: `Invalid proposed child: ${id}` };
    const proposal = proposalState(join(ROOT, id));
    if (!proposal || proposal.error || proposal.parent !== parent) return { error: `Invalid proposal for ${id}` };
    const linkError = proposalLink(id, proposal);
    if (linkError) return { error: `${id}: ${linkError}` };
    items.push({ id, proposal });
  }
  return { items };
}

function artifactState(base, key) {
  let content = read(join(base, artifactFiles[key]));
  let error;
  let binding;
  if (key === "ticket") {
    const proposal = proposalState(base);
    if (proposal?.error) { content = null; error = proposal.error; }
    else if (proposal) {
      const id = base.slice(ROOT.length + 1);
      content = proposalText(id, proposal);
      binding = { id, proposal };
      error = proposalLink(id, proposal) ?? undefined;
    }
  } else if (key === "tickets") {
    const list = proposalList(base);
    if (list?.error) { content = null; error = list.error; }
    else if (list) {
      binding = list.items;
      content = list.items.length ? list.items.map(({ id, proposal }) => proposalText(id, proposal)).join("\n") : "No proposed work.\n";
    }
  }
  const fingerprint = !error && content?.trim() ? digest(binding ?? content) : null;
  const approval = json(join(base, "approvals", `${key}.json`));
  return { content, fingerprint, error, vote: approval?.vote ?? null, approved: !!fingerprint && approval?.fingerprint === fingerprint && approval?.vote === "PASS" };
}

function boardState(base) {
  const file = join(base, "board.json");
  if (!existsSync(file)) return { status: existsSync(join(base, "proposal.json")) ? "proposed" : "todo" };
  const board = json(file);
  return board && boardStatuses.includes(board.status) ? board : { status: "todo", error: "Invalid board status" };
}

function reviewFingerprint(base, phase, slice, diff) {
  if (phase === "docs") {
    const docs = ["prd", "requirements", "tickets"].map((key) => artifactState(base, key));
    const ticket = artifactState(base, "ticket");
    return docs.every((v) => v.fingerprint) && ticket.fingerprint
      ? digest([docs.map((v) => v.fingerprint), ticket.fingerprint, ...["01-context.md", "slices.json", "checklist.json", "threads.json"].map((f) => read(join(base, f)))])
      : null;
  }
  const verification = slice && read(join(base, "slices", slice.id, "04-verification.md"));
  const checklist = read(join(base, "checklist.json"));
  if (!slice || !verification || !checklist || !diff || diff.startsWith("# ")) return null;
  return digest([slice, diff, verification, checklist, read(join(base, "slices", slice.id, "threads.json"))]);
}

export function ticketState(ticket) {
  const base = ticketBase(ticket);
  const slices = json(join(base, "slices.json")) ?? [];
  const artifacts = Object.fromEntries(Object.keys(artifactFiles).map((key) => [key, artifactState(base, key)]));
  const docsFingerprint = reviewFingerprint(base, "docs");
  const docsVote = json(join(base, "votes", "human.json"));
  return {
    id: ticket,
    board: boardState(base),
    proposal: proposalState(base),
    proposals: proposalList(base),
    artifacts,
    docsReview: { fingerprint: docsFingerprint, approved: !!docsFingerprint && docsVote?.vote === "PASS" && docsVote?.fingerprint === docsFingerprint },
    slicePlan: slices,
    docs: {
      context: read(join(base, "01-context.md")),
      prd: read(join(base, "02-prd.md")),
      requirements: read(join(base, "03-requirements.md")),
      tickets: read(join(base, "03b-tickets.md")),
    },
    checklist: json(join(base, "checklist.json")) ?? [],
    threads: json(join(base, "threads.json")) ?? [],
    votes: votes(join(base, "votes")),
    slices: slices.map((slice) => {
      const diff = gitDiff(repoPath(ticket, slice.repo), slice.base ?? "main");
      const fingerprint = reviewFingerprint(base, "code", slice, diff);
      const humanVote = json(join(base, "slices", slice.id, "votes", "human.json"));
      return {
        ...slice,
        verification: read(join(base, "slices", slice.id, "04-verification.md")),
        votes: votes(join(base, "slices", slice.id, "votes")),
        threads: json(join(base, "slices", slice.id, "threads.json")) ?? [],
        diff,
        review: { fingerprint, approved: !!fingerprint && humanVote?.vote === "PASS" && humanVote?.fingerprint === fingerprint },
      };
    }),
  };
}

export const state = () => dirs(ROOT).filter(safeTicket).map(ticketState);

function save(dir, file, out) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, file), JSON.stringify(out, null, 2));
  return out;
}

export function saveBoard(ticket, status, expected) {
  const base = ticketBase(ticket);
  if (!boardStatuses.includes(status) || !boardStatuses.includes(expected)) throw new ApprovalError("invalid board status");
  const current = boardState(base);
  if (current.error || current.status !== expected) throw new ApprovalError("board status changed or invalid", 409);
  return save(base, "board.json", { status, updatedAt: new Date().toISOString() });
}

export function saveArtifact(ticket, artifact, vote, expected) {
  const base = ticketBase(ticket);
  if (!Object.hasOwn(artifactFiles, artifact) || !["PASS", "FAIL"].includes(vote)) throw new ApprovalError("invalid artifact or vote");
  const fingerprint = artifactState(base, artifact).fingerprint;
  if (vote === "PASS" && (!fingerprint || fingerprint !== expected)) throw new ApprovalError("artifact missing or changed", 409);
  return save(join(base, "approvals"), `${artifact}.json`, { vote, fingerprint, updatedAt: new Date().toISOString() });
}

export function saveReview(ticket, phase, sliceId, vote, expected, blockers = []) {
  const base = ticketBase(ticket);
  if (!["docs", "code"].includes(phase) || !["PASS", "FAIL"].includes(vote)) throw new ApprovalError("invalid review or vote");
  let dir = join(base, "votes");
  let fingerprint;
  if (phase === "code") {
    if (!safe(sliceId)) throw new ApprovalError("invalid slice");
    const slices = json(join(base, "slices.json")) ?? [];
    const slice = slices.find((s) => s.id === sliceId);
    if (!slice) throw new ApprovalError("slice not found", 404);
    fingerprint = reviewFingerprint(base, phase, slice, gitDiff(repoPath(ticket, slice.repo), slice.base ?? "main"));
    dir = join(base, "slices", sliceId, "votes");
  } else fingerprint = reviewFingerprint(base, phase);
  if (vote === "PASS" && (!fingerprint || fingerprint !== expected)) throw new ApprovalError("review content missing or changed", 409);
  return save(dir, "human.json", { reviewer: "human", phase, vote, fingerprint, blockers, updatedAt: new Date().toISOString() });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, ticket, kind, vote, fingerprint, sliceId] = process.argv.slice(2);
  try {
    let result;
    if (command === "state" && ticket && !kind) result = ticketState(ticket);
    else if (command === "board" && ticket && kind && vote && !fingerprint) result = saveBoard(ticket, kind, vote);
    else if (command === "artifact" && ticket && kind && vote && !sliceId) result = saveArtifact(ticket, kind, vote, fingerprint);
    else if (command === "review" && ticket && kind && vote) result = saveReview(ticket, kind, sliceId, vote, fingerprint);
    else throw new ApprovalError("usage: approvals.mjs state <ticket> | board <ticket> <status> <current-status> | artifact <ticket> <artifact> <PASS|FAIL> <fingerprint> | review <ticket> <docs|code> <PASS|FAIL> <fingerprint> [slice]");
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    if (!(error instanceof ApprovalError)) throw error;
    console.error(error.message);
    process.exitCode = 1;
  }
}
