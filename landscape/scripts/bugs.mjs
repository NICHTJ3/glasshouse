#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

function registerPath(repo) {
  const root = resolve(repo);
  const git = (...args) => {
    const result = spawnSync("git", ["-C", root, ...args], { encoding: "utf8" });
    if (result.status !== 0 || result.error) throw new Error(result.stderr?.trim() || result.error?.message || "Git command failed.");
    return result.stdout.trim();
  };
  const common = git("rev-parse", "--git-common-dir");
  const absolute = isAbsolute(common) ? common : resolve(root, common);
  const repository = basename(absolute).toLowerCase() === ".git" ? dirname(absolute) : git("rev-parse", "--show-toplevel");
  return join(realpathSync.native(repository), ".landscape", "bugs.jsonl");
}

function entries(file) {
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean).map((line, index) => {
    let entry;
    try { entry = JSON.parse(line); } catch { throw new Error(`Invalid bug register entry on line ${index + 1}.`); }
    if (!entry || !["bug", "pattern-review"].includes(entry.type)) throw new Error(`Invalid bug register entry on line ${index + 1}.`);
    return entry;
  });
}

function append(file, entry) {
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, JSON.stringify(entry) + "\n", "utf8");
  return entry;
}

function nonempty(value) { return typeof value === "string" && !!value.trim(); }

function status(file) {
  const all = entries(file);
  const bugs = all.filter((entry) => entry.type === "bug");
  const reviews = all.filter((entry) => entry.type === "pattern-review");
  const reviewed = new Set(reviews.flatMap((review) => review.bugIds ?? []));
  const pending = bugs.filter((bug) => !reviewed.has(bug.id));
  return { file, bugs, reviews, pending: pending.length, patternReviewDue: pending.length >= 5 };
}

function record(file, input) {
  if (!input || !nonempty(input.title) || !nonempty(input.description) || !nonempty(input.evidence) ||
      !["existing", "unclear", "current-work"].includes(input.origin)) throw new Error("Provide title, description, evidence, and origin: existing, unclear, or current-work.");
  const existing = status(file);
  if (input.origin === "current-work") return { recorded: false, reason: "A confirmed regression in current work is not registered." };
  const key = (text) => text.trim().replace(/\s+/g, " ").toLowerCase();
  const duplicate = existing.bugs.find((bug) => key(bug.title) === key(input.title) && key(bug.description) === key(input.description));
  if (duplicate) return { recorded: false, duplicate: duplicate.id };
  const bug = append(file, { type: "bug", id: randomUUID(), title: input.title.trim(), description: input.description.trim(), evidence: input.evidence.trim(), origin: input.origin, at: new Date().toISOString() });
  return { recorded: true, bug, patternReviewDue: status(file).patternReviewDue };
}

function review(file, input) {
  const current = status(file);
  if (!input || !Array.isArray(input.bugIds) || !input.bugIds.length ||
      new Set(input.bugIds).size !== input.bugIds.length ||
      input.bugIds.some((id) => !current.bugs.some((bug) => bug.id === id)) ||
      !Array.isArray(input.findings) || input.findings.some((finding) => !nonempty(finding)))
    throw new Error("Provide known bugIds and a findings array.");
  return append(file, { type: "pattern-review", bugIds: input.bugIds, findings: input.findings.map((finding) => finding.trim()), at: new Date().toISOString() });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [action, repo] = process.argv.slice(2);
    if (!["status", "record", "review"].includes(action) || !repo || process.argv.length !== 4)
      throw new Error("Usage: bugs.mjs <status|record|review> <repo>; record and review read JSON from stdin.");
    const file = registerPath(repo);
    const result = action === "status" ? status(file) : (action === "record" ? record : review)(file, JSON.parse(readFileSync(0, "utf8")));
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
