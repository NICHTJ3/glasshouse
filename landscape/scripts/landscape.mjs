#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const RULES_RELATIVE_PATH = join(".landscape", "tend", "rules.json");
const RULES_TEMPLATE = { version: 1, rules: [] };
const MAX_ACTIVE_RULES = 10;
const RULE_TIMEOUT_MS = 10_000;
const LEGACY_STATE_DIRS = [".gardner", ".orion"];
const TICKET_MARKERS = ["00-ticket.md", "00-idea.md", "board.json", "proposal.json", "slices.json", "worktrees"];

function git(cwd, args) {
  const result = spawnSync("git", ["-C", cwd, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error || result.status !== 0) {
    throw new Error((result.stderr || result.error?.message || "git command failed").trim());
  }
  return result.stdout.trim();
}

function repositoryRoot(cwd) {
  return git(resolve(cwd), ["rev-parse", "--show-toplevel"]);
}

function landscapeRoot(repo) {
  const commonDir = git(repo, ["rev-parse", "--git-common-dir"]);
  const absoluteCommonDir = isAbsolute(commonDir) ? commonDir : resolve(repo, commonDir);
  return basename(absoluteCommonDir).toLowerCase() === ".git"
    ? dirname(absoluteCommonDir)
    : repositoryRoot(repo);
}

function knowledgeTicketExists(root) {
  return TICKET_MARKERS.some((name) => existsSync(join(root, ".landscape", "knowledge", name)));
}

function isEnabled(repo) {
  try {
    if (git(repo, ["config", "--local", "--get", "landscape.tend.enabled"]) === "true") return true;
  } catch {
    // A partially initialized local Landscape directory must fail closed.
  }
  const root = landscapeRoot(repo);
  const stateDir = join(root, ".landscape");
  const entries = existsSync(stateDir) ? readdirSync(stateDir) : null;
  return (entries !== null && (entries.length === 0 || entries.some((entry) => entry !== "knowledge") || knowledgeTicketExists(root))) ||
    LEGACY_STATE_DIRS.some((dir) => existsSync(join(root, dir)));
}

function legacyState(root) {
  return LEGACY_STATE_DIRS.filter((dir) => existsSync(join(root, dir)));
}

function assertNoUnmigratedState(root, rules) {
  const legacy = legacyState(root);
  if (!existsSync(rules) && legacy.length > 0) {
    throw new Error(`Legacy ${legacy.join(" and ")} state found in ${root}. Migrate it before using Landscape; see the setup skill.`);
  }
}

function readRules(repo) {
  const root = landscapeRoot(repo);
  const path = join(root, RULES_RELATIVE_PATH);
  if (!existsSync(path)) {
    assertNoUnmigratedState(root, path);
    throw new Error(`Landscape is not set up in ${repo}. Run "node <plugin-root>/scripts/landscape.mjs setup".`);
  }
  const config = JSON.parse(readFileSync(path, "utf8"));
  if (config?.version !== 1 || !Array.isArray(config.rules)) {
    throw new Error(`${path} must contain {"version":1,"rules":[...]}.`);
  }
  const ids = new Set();
  for (const [index, rule] of config.rules.entries()) {
    if (rule.enabled === false) continue;
    if (
      typeof rule.id !== "string" ||
      !/^[a-z0-9][a-z0-9-]*$/.test(rule.id) ||
      !Array.isArray(rule.command) ||
      rule.command.length === 0 ||
      rule.command.some((part) => typeof part !== "string" || part.length === 0)
    ) {
      throw new Error(`Rule ${index + 1} needs an id and a non-empty command argument array.`);
    }
    if (ids.has(rule.id)) throw new Error(`Duplicate Landscape rule id: ${rule.id}`);
    ids.add(rule.id);
  }
  const active = config.rules.filter((rule) => rule.enabled !== false);
  if (active.length > MAX_ACTIVE_RULES) {
    throw new Error(`Landscape supports at most ${MAX_ACTIVE_RULES} active rules so hooks stay within their timeout.`);
  }
  return active;
}

export function runChecks(repo, output = process.stdout) {
  let rules;
  try {
    rules = readRules(repo);
  } catch (error) {
    output.write(`Landscape setup error: ${error.message}\n`);
    return { ok: false, passed: 0, failed: 1 };
  }

  if (rules.length === 0) {
    output.write("Landscape: no active rules configured; no checks ran and behavior was not verified.\n");
    return { ok: true, passed: 0, failed: 0 };
  }

  let passed = 0;
  let failed = 0;
  for (const rule of rules) {
    const [program, ...args] = rule.command;
    const result = spawnSync(program, args, {
      cwd: repo,
      encoding: "utf8",
      timeout: RULE_TIMEOUT_MS,
      maxBuffer: 256 * 1024,
    });
    const details = `${result.stdout ?? ""}${result.stderr ?? ""}`;
    if (details) output.write(details.endsWith("\n") ? details : `${details}\n`);
    if (result.error || result.status !== 0) {
      failed++;
      output.write(`[FAIL] ${rule.id}: ${result.error?.message ?? `exit ${result.status}`}\n`);
    } else {
      passed++;
      output.write(`[PASS] ${rule.id}\n`);
    }
  }
  output.write(`Landscape: ${passed} passed, ${failed} failed.\n`);
  return { ok: failed === 0, passed, failed };
}

function appendLocalExclude(repo) {
  const excludePath = git(repo, ["rev-parse", "--git-path", "info/exclude"]);
  const path = isAbsolute(excludePath) ? excludePath : resolve(repo, excludePath);
  mkdirSync(dirname(path), { recursive: true });
  const current = existsSync(path) ? readFileSync(path, "utf8") : "";
  if (current.split(/\r?\n/).includes("/.landscape/") && knowledgeTicketExists(repo)) {
    throw new Error("An existing ticket uses the reserved ID knowledge. Migrate its state before updating local exclusions.");
  }
  const patterns = ["/.landscape/*", "!/.landscape/knowledge/"];
  const lines = current.split(/\r?\n/).filter((line) => line !== "/.landscape/" && !patterns.includes(line));
  while (lines.at(-1) === "") lines.pop();
  const updated = `${[...lines, ...patterns].join("\n")}\n`;
  if (updated !== current) writeFileSync(path, updated);
}

export function setup(repo) {
  const worktreeRoot = repositoryRoot(repo);
  const root = landscapeRoot(worktreeRoot);
  const localDir = join(root, ".landscape", "tend");
  const runner = join(localDir, "landscape.mjs");
  const rules = join(localDir, "rules.json");
  assertNoUnmigratedState(root, rules);
  appendLocalExclude(root);
  mkdirSync(localDir, { recursive: true });
  if (!existsSync(rules)) writeFileSync(rules, `${JSON.stringify(RULES_TEMPLATE, null, 2)}\n`);
  if (!existsSync(runner) && resolve(runner) !== resolve(SCRIPT_PATH)) copyFileSync(SCRIPT_PATH, runner);
  git(worktreeRoot, ["config", "--local", "landscape.tend.enabled", "true"]);
  return { root, runner, rules };
}

function toolCommand(event) {
  const args = event.toolArgs ?? event.tool_input ?? {};
  if (typeof args === "string") return args;
  if (typeof args?.command === "string") return args.command;
  if (typeof args?.script === "string") return args.script;
  return JSON.stringify(args);
}

function gitOperationRepos(event) {
  const args = event.toolArgs ?? event.tool_input ?? {};
  let cwd = resolve(args.cwd || args.workdir || event.cwd || event.cwdPath || process.cwd());
  const repos = new Set();
  for (const segment of toolCommand(event).split(/&&|\|\||[;&|\n]/)) {
    const cd = segment.match(/^\s*(?:cd|set-location|sl)\s+(?:(?:-path|-literalpath)\s+)?(?:"([^"]+)"|'([^']+)'|([^\s]+))/i);
    if (cd) {
      cwd = resolve(cwd, cd[1] ?? cd[2] ?? cd[3]);
      continue;
    }
    if (/\b(pushd|popd|push-location|pop-location)\b/i.test(segment)) {
      cwd = "";
      continue;
    }
    if (!/\bgit(?:\.exe)?\b.*\b(commit|push)\b(?!-)/i.test(segment)) continue;
    if (!cwd) throw new Error("Cannot determine the working directory for a Git write. Run it from the repository root.");
    let target = cwd;
    const gitIndex = segment.search(/\bgit(?:\.exe)?\b/i);
    const gitTail = segment.slice(gitIndex).replace(/^\bgit(?:\.exe)?\b/i, "");
    const repoOption = gitTail.match(/(?:^|\s)-C\s+(?:"([^"]+)"|'([^']+)'|([^\s]+))/i);
    if (repoOption) target = resolve(cwd, repoOption[1] ?? repoOption[2] ?? repoOption[3]);
    repos.add(repositoryRoot(target));
  }
  return [...repos];
}

function isGatedAction(event) {
  const tool = String(event.toolName ?? event.tool_name ?? "");
  if (/push_files|create_or_update_file|delete_file|create_pull_request|update_pull_request|update_pull_request_branch|merge_pull_request/i.test(tool)) return true;
  const command = toolCommand(event);
  return command.split(/&&|\|\||[;&|\n]/).some((segment) =>
    /\bgit(?:\.exe)?\b.*\b(commit|push|send-pack)\b(?!-)/i.test(segment) ||
    /\bgh(?:\.exe)?\s+(?:pr|issue)\s+create\b/i.test(segment) ||
    /\bgh(?:\.exe)?\s+api\b[^;&|]*?(?:-X\s*|--method(?:=|\s+))(?:POST|PUT|PATCH|DELETE)\b/i.test(segment)
  );
}

function isDirectCodeWrite(event) {
  return /push_files|create_or_update_file|delete_file|update_pull_request_branch|merge_pull_request/i.test(
    String(event.toolName ?? event.tool_name ?? "")
  );
}

export function handleHook(event, output = process.stdout) {
  if (!isGatedAction(event)) return { gated: false, ok: true };
  let repos;
  try {
    repos = gitOperationRepos(event);
    if (repos.length === 0) {
      repos = [repositoryRoot(event.cwd || event.cwdPath || process.cwd())];
    }
  } catch (error) {
    output.write(JSON.stringify({
      permissionDecision: "deny",
      permissionDecisionReason: `Landscape could not find the repository: ${error.message}`,
    }));
    return { gated: true, ok: false };
  }
  repos = repos.filter(isEnabled);
  if (repos.length === 0) return { gated: false, ok: true };
  if (isDirectCodeWrite(event)) {
    output.write(JSON.stringify({
      permissionDecision: "deny",
      permissionDecisionReason: "Direct GitHub code writes bypass Landscape's local diff checks. Use the Landscape build and Git push workflow.",
    }));
    return { gated: true, ok: false };
  }
  const details = [];
  let passed = 0;
  let failed = 0;
  for (const repo of repos) {
    details.push(`Repository: ${repo}\n`);
    const result = runChecks(repo, { write: (text) => details.push(text) });
    passed += result.passed;
    failed += result.failed;
  }
  const summary = details.join("").slice(0, 6000);
  if (failed > 0) {
    output.write(JSON.stringify({
      permissionDecision: "deny",
      permissionDecisionReason: `Landscape checks failed. Fix the failures before commit, push, or PR creation.\n${summary}`,
    }));
  }
  return { gated: true, ok: failed === 0 };
}

async function main(args) {
  const [action, repoArg = "."] = args;
  if (action === "setup") {
    let result;
    try {
      result = setup(repoArg);
    } catch (error) {
      console.error(`Landscape setup error: ${error.message}`);
      return 1;
    }
    console.log(`Landscape set up for ${result.root}`);
    console.log(`Rules: ${result.rules}`);
    console.log("Landscape's Copilot hook ships with the Landscape plugin.");
    console.log("Setup does not verify behavior. Run configured checks and verify the changed behavior separately.");
    return 0;
  }
  if (action === "check") {
    let repo;
    try {
      repo = repositoryRoot(repoArg);
    } catch (error) {
      console.error(`Landscape: ${error.message}`);
      return 1;
    }
    return runChecks(repo).ok ? 0 : 1;
  }
  if (action === "hook") {
    let raw = "";
    for await (const chunk of process.stdin) raw += chunk;
    try {
      handleHook(JSON.parse(raw));
      return 0;
    } catch (error) {
      process.stdout.write(JSON.stringify({
        permissionDecision: "deny",
        permissionDecisionReason: `Landscape hook failed: ${error.message}`,
      }));
      return 0;
    }
  }
  console.error("Usage: landscape.mjs <setup|check|hook> [repository]");
  return 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await main(process.argv.slice(2));
}
