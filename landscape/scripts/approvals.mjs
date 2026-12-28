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

export function createApprovals(workspace) {
  const ROOT = join(resolve(workspace), ".landscape");

  function ticketBase(ticket) {
    if (!safeTicket(ticket)) throw new ApprovalError("invalid ticket");
    const base = join(ROOT, ticket);
    if (!existsSync(base)) throw new ApprovalError("ticket not found", 404);
    return base;
  }

  function slicePlan(base) {
    const file = join(base, "slices.json");
    const slices = existsSync(file) ? json(file) : [];
    if (!Array.isArray(slices) || slices.length > 1) throw new ApprovalError("A work item must have at most one slice.", 409);
    return slices;
  }

  function gitDiff(repo, base) {
    if (typeof base !== "string" || !/^[\w][\w./-]*$/.test(base)) return { diff: "# invalid base ref", dirty: true };
    const status = spawnSync("git", ["-C", repo, "status", "--porcelain"], { encoding: "utf8" });
    if (status.error || status.status !== 0) return { diff: `# git status failed: ${status.error?.message ?? status.stderr}`, dirty: true };
    const dirty = Boolean(status.stdout.trim());
    let diffBase = `${base}...HEAD`;
    if (dirty) {
      const mergeBase = spawnSync("git", ["-C", repo, "merge-base", base, "HEAD"], { encoding: "utf8" });
      if (mergeBase.error || mergeBase.status !== 0) return { diff: `# git merge-base failed: ${mergeBase.error?.message ?? mergeBase.stderr}`, dirty };
      diffBase = mergeBase.stdout.trim();
    }
    const diff = spawnSync("git", ["-C", repo, "diff", "-U3", diffBase, "--"], { encoding: "utf8" });
    if (diff.error || diff.status !== 0) return { diff: `# git diff failed: ${diff.error?.message ?? diff.stderr}`, dirty };
    let untracked = [];
    if (dirty) {
      const result = spawnSync("git", ["-C", repo, "ls-files", "--others", "--exclude-standard", "-z"], { encoding: "utf8" });
      if (result.error || result.status !== 0) return { diff: `# git ls-files failed: ${result.error?.message ?? result.stderr}`, dirty };
      untracked = result.stdout.split("\0").filter(Boolean);
    }
    return { diff: diff.stdout, dirty, untracked };
  }

  function repoPath(ticket, repo) {
    const wt = join(ROOT, ticket, "worktrees", repo);
    return existsSync(wt) ? wt : join(workspace, repo);
  }

  function gitCommits(repo, base) {
    if (typeof base !== "string" || !/^[\w][\w./-]*$/.test(base)) return [];
    const result = spawnSync("git", ["-C", repo, "log", "-z", "--format=%H%x00%s%x00%aI", `${base}..HEAD`, "--"], { encoding: "utf8" });
    if (result.error || result.status !== 0) return [];
    const fields = result.stdout.split("\0");
    const commits = [];
    for (let i = 0; i + 2 < fields.length; i += 3) {
      commits.push({ hash: fields[i], subject: fields[i + 1], date: fields[i + 2] });
    }
    return commits;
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
    // Work item feedback applies to every slice, so both thread files bind code review and shipping.
    return digest([slice, diff, verification, checklist, read(join(base, "slices", slice.id, "threads.json")), read(join(base, "threads.json"))]);
  }

  function hostingTarget(remoteUrl) {
    if (typeof remoteUrl !== "string" || !remoteUrl.trim()) return null;
    const pathOf = (value) => {
      let path;
      try { path = decodeURIComponent(value); } catch { return null; }
      path = path.replace(/\.git$/i, "").replace(/\/+$/, "");
      if (!path.startsWith("/") || path.split("/").includes("..")) return null;
      return path;
    };
    try {
      const url = new URL(remoteUrl);
      if (!["https:", "http:", "ssh:"].includes(url.protocol) || !url.hostname) return null;
      const path = pathOf(url.pathname);
      const host = url.protocol === "ssh:" ? url.hostname.toLowerCase() : url.host.toLowerCase();
      return path ? { host, path } : null;
    } catch {
      const match = remoteUrl.match(/^[^@\s]+@([^:\s]+):([^?\s]+)$/);
      if (!match || !match[1]) return null;
      const path = pathOf(`/${match[2]}`);
      return path ? { host: match[1].toLowerCase(), path } : null;
    }
  }

  function originTargets(repo) {
    const remote = spawnSync("git", ["-C", repo, "remote", "get-url", "--push", "--all", "origin"], { encoding: "utf8" });
    if (remote.error || remote.status !== 0) return [];
    return remote.stdout.split(/\r?\n/).filter(Boolean).map(hostingTarget).filter(Boolean);
  }

  function parsePullRequestUrl(value) {
    if (typeof value !== "string" || !value || value !== value.trim()) return null;
    let url;
    try { url = new URL(value); } catch { return null; }
    if (url.protocol !== "https:" || url.username || url.password || url.hash) return null;
    let path;
    try { path = decodeURIComponent(url.pathname); } catch { return null; }
    path = path.replace(/\/+$/, "");
    if (!path.startsWith("/") || path === "/" || path.split("/").includes("..") || path.includes("\\")) return null;
    return { host: url.host.toLowerCase(), path, href: `${url.origin}${path}${url.search}` };
  }

  function matchesConfiguredProvider(link, targets) {
    return targets.some((target) => link.host === target.host && link.path.startsWith(`${target.path}/`));
  }

  function pullRequestLink(dir, repo) {
    const record = json(join(dir, "pull-request.json"));
    if (!record || typeof record.provider !== "string" || typeof record.url !== "string" ||
        Object.keys(record).some((key) => !["provider", "url"].includes(key))) return null;
    const link = parsePullRequestUrl(record.url);
    if (!link || link.host !== record.provider) return null;
    const targets = originTargets(repo);
    if (targets.length && !matchesConfiguredProvider(link, targets)) return null;
    return { url: link.href };
  }

  function shipState(base, slice, repo, review, dirty) {
    const dir = join(base, "slices", slice.id);
    const draft = json(join(dir, "05-pr.json"));
    const valid = draft && typeof draft.title === "string" && draft.title.trim() &&
      typeof draft.body === "string" && draft.body.trim() && typeof draft.draft === "boolean" &&
      Object.keys(draft).every((key) => ["title", "body", "draft"].includes(key));
    const remote = valid ? spawnSync("git", ["-C", repo, "remote", "get-url", "--push", "--all", "origin"], { encoding: "utf8" }) : null;
    const remoteUrls = remote?.status === 0 ? remote.stdout.trim().split(/\r?\n/).filter(Boolean) : [];
    const displayRemote = (remoteUrl) => {
      let remoteDisplay = null;
      try {
        const url = new URL(remoteUrl);
        if (["https:", "http:", "ssh:"].includes(url.protocol)) {
          url.username = ""; url.password = ""; url.search = ""; url.hash = "";
          remoteDisplay = url.toString();
        }
      } catch {
        const match = remoteUrl.match(/^[^@\s]+@([^:\s]+):([^?\s]+)$/);
        if (match) remoteDisplay = `${match[1]}/${match[2]}`;
      }
      return remoteDisplay ?? "Configured remote";
    };
    const remoteDisplay = remoteUrls.length ? remoteUrls.map(displayRemote).join(", ") : null;
    let blocker = !draft ? "Prepare a pull request draft." : !valid ? "The pull request draft is invalid." :
      dirty ? "Commit changes before approving a push." : !review.fingerprint ? review.blocker :
      boardState(base).status === "blocked" ? "The work item is blocked." :
      !["review", "done"].includes(boardState(base).status) ? "Move the work item to Review before approving a push." : null;
    let candidateFingerprint = null;
    if (!blocker) {
      const branch = spawnSync("git", ["-C", repo, "branch", "--show-current"], { encoding: "utf8" });
      const head = spawnSync("git", ["-C", repo, "rev-parse", "--verify", "HEAD"], { encoding: "utf8" });
      const ref = slice.base ?? "main";
      const target = /^[\w][\w./-]*$/.test(ref) ? spawnSync("git", ["-C", repo, "rev-parse", "--verify", ref], { encoding: "utf8" }) : null;
      if (!slice.branch || !remoteUrls.length || branch.status !== 0 || branch.stdout.trim() !== slice.branch || head.status !== 0 || !target || target.status !== 0) blocker = "Check the remote, branch, and base before approving.";
      else candidateFingerprint = digest([draft, slice.repo, remoteUrls, slice.branch, ref, head.stdout.trim(), target.stdout.trim(), review.fingerprint]);
    }
    const approval = json(join(dir, "ship-approval.json"));
    const fingerprint = review.approved ? candidateFingerprint : null;
    return { draft: valid ? draft : null, remote: remoteDisplay, fingerprint, candidateFingerprint, approved: !!fingerprint && approval?.fingerprint === fingerprint && approval?.vote === "PASS", blocker };
  }

  function ticketState(ticket, isolatePlanError = false) {
    const base = ticketBase(ticket);
    let slices = [];
    let planError;
    try { slices = slicePlan(base); }
    catch (error) {
      if (!isolatePlanError || !(error instanceof ApprovalError)) throw error;
      planError = error.message;
    }
    const artifacts = Object.fromEntries(Object.keys(artifactFiles).map((key) => [key, artifactState(base, key)]));
    const docsFingerprint = reviewFingerprint(base, "docs");
    const docsVote = json(join(base, "votes", "human.json"));
    return {
      id: ticket,
      board: planError ? { ...boardState(base), error: planError } : boardState(base),
      proposal: proposalState(base),
      proposals: proposalList(base),
      artifacts,
      docsReview: {
        fingerprint: docsFingerprint,
        approved: !!docsFingerprint && docsVote?.vote === "PASS" && docsVote?.fingerprint === docsFingerprint,
        blocker: docsFingerprint ? null : "The ticket and required documents are needed for review.",
      },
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
        const repo = repoPath(ticket, slice.repo);
        const { diff, dirty, untracked = [] } = gitDiff(repo, slice.base ?? "main");
        const fingerprint = dirty ? null : reviewFingerprint(base, "code", slice, diff);
        const humanVote = json(join(base, "slices", slice.id, "votes", "human.json"));
        const review = {
          fingerprint,
          approved: !!fingerprint && humanVote?.vote === "PASS" && humanVote?.fingerprint === fingerprint,
          blocker: fingerprint ? null : diff.startsWith("# ") ? diff.slice(2) : dirty ? "Commit changes before approving the review." : "A diff, checklist, and verification are needed for review.",
        };
        return {
          ...slice,
          verification: read(join(base, "slices", slice.id, "04-verification.md")),
          votes: votes(join(base, "slices", slice.id, "votes")),
          threads: json(join(base, "slices", slice.id, "threads.json")) ?? [],
          diff,
          dirty,
          untracked,
          commits: gitCommits(repo, slice.base ?? "main"),
          pullRequest: pullRequestLink(join(base, "slices", slice.id), repo),
          review,
          ship: shipState(base, slice, repo, review, dirty),
        };
      }),
    };
  }

  // The list keeps a work item with an invalid slice plan, so it cannot hide the others.
  const state = () => dirs(ROOT).filter(safeTicket).map((ticket) => ticketState(ticket, true));

  function save(dir, file, out) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, file), JSON.stringify(out, null, 2));
    return out;
  }

  function saveBoard(ticket, status, expected, reason) {
    const base = ticketBase(ticket);
    if (!boardStatuses.includes(status) || !boardStatuses.includes(expected)) throw new ApprovalError("invalid board status");
    if (reason !== undefined && (status !== "blocked" || typeof reason !== "string" || !reason.trim() || reason.length > 2000))
      throw new ApprovalError("invalid blocker reason");
    const current = boardState(base);
    if (current.error || current.status !== expected) throw new ApprovalError("board status changed or invalid", 409);
    return save(base, "board.json", { status, ...(reason !== undefined ? { reason: reason.trim() } : {}), updatedAt: new Date().toISOString() });
  }

  function resumeOnFeedback(ticket) {
    const current = boardState(ticketBase(ticket));
    if (current.error || current.status !== "review") return;
    try {
      saveBoard(ticket, "in-progress", "review");
    } catch (error) {
      if (!(error instanceof ApprovalError) || error.status !== 409) throw error;
    }
  }

  function readyForReview(ticket, gate) {
    const current = ticketState(ticket);
    if (current.board.error || !["todo", "in-progress", "review"].includes(current.board.status))
      throw new ApprovalError("The work item cannot move to review from its current status.", 409);
    if (["prd", "requirements", "tickets"].includes(gate)) {
      if (!current.artifacts[gate].fingerprint) throw new ApprovalError("The artifact is not ready for review.", 409);
    } else if (gate === "docs") {
      if (!current.docsReview.fingerprint) throw new ApprovalError(current.docsReview.blocker, 409);
    } else {
      const slice = current.slices.find((item) => item.id === gate);
      if (!slice) throw new ApprovalError("slice not found", 404);
      if (!slice.review.fingerprint) throw new ApprovalError(slice.review.blocker, 409);
      if (!slice.ship.draft) throw new ApprovalError("Prepare a valid pull request draft before review.", 409);
      const items = Array.isArray(current.checklist) ? current.checklist.filter((item) => !item.sliceId || item.sliceId === gate) : [];
      if (!items.length || items.some((item) => !["done", "pass"].includes(String(item.status).toLowerCase())))
        throw new ApprovalError("Complete the slice checklist before review.", 409);
    }
    if (current.board.status === "review") return current.board;
    const humanMessages = (value) => JSON.stringify([
      value.threads.map((thread) => [thread.id, thread.messages?.filter((message) => message.role === "human")]),
      value.slices.map((slice) => [slice.id, slice.threads.map((thread) => [thread.id, thread.messages?.filter((message) => message.role === "human")])]),
    ]);
    const before = humanMessages(current);
    saveBoard(ticket, "review", current.board.status);
    if (before !== humanMessages(ticketState(ticket))) resumeOnFeedback(ticket);
    return boardState(ticketBase(ticket));
  }

  function saveArtifact(ticket, artifact, vote, expected) {
    const base = ticketBase(ticket);
    if (!Object.hasOwn(artifactFiles, artifact) || !["PASS", "FAIL"].includes(vote)) throw new ApprovalError("invalid artifact or vote");
    const fingerprint = artifactState(base, artifact).fingerprint;
    if (vote === "PASS" && (!fingerprint || fingerprint !== expected)) throw new ApprovalError("artifact missing or changed", 409);
    const result = save(join(base, "approvals"), `${artifact}.json`, { vote, fingerprint, updatedAt: new Date().toISOString() });
    if (vote === "FAIL") resumeOnFeedback(ticket);
    return result;
  }

  function saveReview(ticket, phase, sliceId, vote, expected, blockers = []) {
    const base = ticketBase(ticket);
    if (!["docs", "code"].includes(phase) || !["PASS", "FAIL"].includes(vote)) throw new ApprovalError("invalid review or vote");
    let dir = join(base, "votes");
    let fingerprint;
    if (phase === "code") {
      if (!safe(sliceId)) throw new ApprovalError("invalid slice");
      const slices = slicePlan(base);
      const slice = slices.find((s) => s.id === sliceId);
      if (!slice) throw new ApprovalError("slice not found", 404);
      const { diff, dirty } = gitDiff(repoPath(ticket, slice.repo), slice.base ?? "main");
      fingerprint = dirty ? null : reviewFingerprint(base, phase, slice, diff);
      dir = join(base, "slices", sliceId, "votes");
    } else fingerprint = reviewFingerprint(base, phase);
    if (vote === "PASS" && (!fingerprint || fingerprint !== expected)) throw new ApprovalError("review content missing or changed", 409);
    const result = save(dir, "human.json", { reviewer: "human", phase, vote, fingerprint, blockers, updatedAt: new Date().toISOString() });
    if (vote === "FAIL") resumeOnFeedback(ticket);
    return result;
  }

  function saveShipApproval(ticket, sliceId, expected) {
    const base = ticketBase(ticket);
    if (!safe(sliceId)) throw new ApprovalError("invalid slice");
    if (boardState(base).status !== "review") throw new ApprovalError("The work item must be in Review before approving a push.", 409);
    const slice = ticketState(ticket).slices.find((item) => item.id === sliceId);
    if (!slice) throw new ApprovalError("slice not found", 404);
    if (!slice.ship.fingerprint || slice.ship.fingerprint !== expected) throw new ApprovalError("shipping content missing or changed", 409);
    return save(join(base, "slices", sliceId), "ship-approval.json", { vote: "PASS", fingerprint: expected, updatedAt: new Date().toISOString() });
  }

  function savePullRequest(ticket, sliceId, rawUrl) {
    const base = ticketBase(ticket);
    if (!safe(sliceId)) throw new ApprovalError("invalid slice");
    const slice = slicePlan(base).find((item) => item.id === sliceId);
    if (!slice) throw new ApprovalError("slice not found", 404);
    const targets = originTargets(repoPath(ticket, slice.repo));
    const link = parsePullRequestUrl(rawUrl);
    if (!targets.length || !link || !matchesConfiguredProvider(link, targets)) {
      throw new ApprovalError("The pull request URL is unsafe or does not match the configured provider.");
    }
    const out = { provider: link.host, url: link.href };
    const current = json(join(base, "slices", sliceId, "pull-request.json"));
    if (current && current.provider === out.provider && current.url === out.url && Object.keys(current).length === 2) return out;
    return save(join(base, "slices", sliceId), "pull-request.json", out);
  }

  function saveReviewAndShip(ticket, sliceId, expectedReview, expectedShip) {
    const slice = ticketState(ticket).slices.find((item) => item.id === sliceId);
    if (!slice) throw new ApprovalError("slice not found", 404);
    if (!slice.review.fingerprint || slice.review.fingerprint !== expectedReview ||
        !slice.ship.candidateFingerprint || slice.ship.candidateFingerprint !== expectedShip ||
        boardState(ticketBase(ticket)).status !== "review")
      throw new ApprovalError("Review or shipping content is missing or changed.", 409);
    saveReview(ticket, "code", sliceId, "PASS", expectedReview);
    return saveShipApproval(ticket, sliceId, expectedShip);
  }

  return { ticketState, state, saveBoard, resumeOnFeedback, readyForReview, saveArtifact, saveReview, saveShipApproval, savePullRequest, saveReviewAndShip };
}

export const { ticketState, state, saveBoard, resumeOnFeedback, readyForReview, saveArtifact, saveReview, saveShipApproval, savePullRequest, saveReviewAndShip } = createApprovals(process.cwd());

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, ticket, kind, vote, fingerprint, sliceId] = process.argv.slice(2);
  try {
    let result;
    if (command === "state" && ticket && !kind) result = ticketState(ticket);
    else if (command === "board" && ticket && kind && vote && !sliceId) result = saveBoard(ticket, kind, vote, fingerprint);
    else if (command === "ready" && ticket && kind && !vote) result = readyForReview(ticket, kind);
    else if (command === "artifact" && ticket && kind && vote && !sliceId) result = saveArtifact(ticket, kind, vote, fingerprint);
    else if (command === "review" && ticket && kind && vote) result = saveReview(ticket, kind, sliceId, vote, fingerprint);
    else if (command === "ship" && ticket && kind && vote === "PASS" && fingerprint && !sliceId) result = saveShipApproval(ticket, kind, fingerprint);
    else if (command === "pull-request" && ticket && kind && vote && !fingerprint && !sliceId) result = savePullRequest(ticket, kind, vote);
    else throw new ApprovalError("usage: approvals.mjs state <ticket> | board <ticket> <status> <current-status> [blocker-reason] | ready <ticket> <prd|requirements|tickets|docs|slice> | artifact <ticket> <artifact> <PASS|FAIL> <fingerprint> | review <ticket> <docs|code> <PASS|FAIL> <fingerprint> [slice] | ship <ticket> <slice> PASS <fingerprint> | pull-request <ticket> <slice> <url>");
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    if (!(error instanceof ApprovalError)) throw error;
    console.error(error.message);
    process.exitCode = 1;
  }
}
