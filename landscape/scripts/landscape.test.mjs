import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { handleHook, runChecks, setup } from "./landscape.mjs";

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "landscape-test-"));
  mkdirSync(join(root, ".landscape", "tend"), { recursive: true });
  execFileSync("git", ["-C", root, "init", "-q"]);
  execFileSync("git", ["-C", root, "config", "--local", "landscape.tend.enabled", "true"]);
  return root;
}

test("check runs approved argv commands without a shell", (t) => {
  const root = fixture();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, ".landscape/tend/rules.json"), JSON.stringify({
    version: 1,
    rules: [{ id: "pass-check", command: [process.execPath, "-e", "process.exit(0)"] }],
  }));
  const out = [];
  const result = runChecks(root, { write: (value) => out.push(value) });
  assert.deepEqual(result, { ok: true, passed: 1, failed: 0 });
  assert.match(out.join(""), /\[PASS\] pass-check/);
});

test("an empty ruleset reports that no verification ran", (t) => {
  const root = fixture();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, ".landscape/tend/rules.json"), JSON.stringify({ version: 1, rules: [] }));
  const out = [];
  assert.deepEqual(runChecks(root, { write: (value) => out.push(value) }), { ok: true, passed: 0, failed: 0 });
  assert.match(out.join(""), /no checks ran and behavior was not verified/);
});

test("setup stores ignored rules locally and can be repeated", (t) => {
  const root = mkdtempSync(join(tmpdir(), "landscape-setup-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  execFileSync("git", ["-C", root, "init", "-q"]);
  const first = setup(root);
  const second = setup(root);
  assert.equal(realpathSync.native(first.root), realpathSync.native(root));
  assert.equal(second.rules, first.rules);
  assert.equal(existsSync(first.runner), true);
  writeFileSync(first.runner, "custom local runner\n");
  setup(root);
  assert.equal(readFileSync(first.runner, "utf8"), "custom local runner\n");
  assert.match(readFileSync(first.rules, "utf8"), /"rules": \[\]/);
  assert.match(readFileSync(join(root, ".git/info/exclude"), "utf8"), /\/\.landscape\//);
  assert.equal(execFileSync("git", ["-C", root, "config", "--local", "--get", "landscape.tend.enabled"], { encoding: "utf8" }).trim(), "true");
});

test("setup migrates local exclusions while keeping repository knowledge trackable", (t) => {
  const root = mkdtempSync(join(tmpdir(), "landscape-exclude-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  execFileSync("git", ["-C", root, "init", "-q"]);
  const exclude = join(root, ".git", "info", "exclude");
  writeFileSync(exclude, "# Keep this rule\n/custom\n/.landscape/\n");
  setup(root);
  const migrated = readFileSync(exclude, "utf8");
  setup(root);
  assert.equal(readFileSync(exclude, "utf8"), migrated);
  assert.match(migrated, /# Keep this rule\n\/custom\n/);
  mkdirSync(join(root, ".landscape", "knowledge", "domains"), { recursive: true });
  mkdirSync(join(root, ".landscape", "TICKET-1"), { recursive: true });
  writeFileSync(join(root, ".landscape", "knowledge", "domains", "orders.md"), "Orders");
  writeFileSync(join(root, ".landscape", "TICKET-1", "00-ticket.md"), "Ticket");
  const globalExclude = join(root, ".git", "info", "empty-exclude");
  writeFileSync(globalExclude, "");
  const status = execFileSync("git", ["-C", root, "-c", `core.excludesFile=${globalExclude}`, "status", "--porcelain", "--untracked-files=all"], { encoding: "utf8" });
  assert.match(status, /\.landscape\/knowledge\/domains\/orders\.md/);
  assert.doesNotMatch(status, /\.landscape\/(?:TICKET-1|tend)\//);
});

test("setup does not expose an existing ticket named knowledge", (t) => {
  const root = mkdtempSync(join(tmpdir(), "landscape-reserved-ticket-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  execFileSync("git", ["-C", root, "init", "-q"]);
  const exclude = join(root, ".git", "info", "exclude");
  writeFileSync(exclude, "/.landscape/\n");
  mkdirSync(join(root, ".landscape", "knowledge"), { recursive: true });
  writeFileSync(join(root, ".landscape", "knowledge", "00-ticket.md"), "Existing ticket");
  assert.throws(() => setup(root), /reserved ID knowledge/);
  assert.equal(readFileSync(exclude, "utf8"), "/.landscape/\n");
  assert.equal(existsSync(join(root, ".landscape", "tend")), false);
});

for (const [legacyRoot, rulesDir] of [[".orion", "gardner"], [".gardner", "tend"]]) {
  test(`${legacyRoot} state blocks setup and writes until rules are migrated`, (t) => {
    const root = mkdtempSync(join(tmpdir(), "landscape-legacy-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    execFileSync("git", ["-C", root, "init", "-q"]);
    const legacyDir = join(root, legacyRoot, rulesDir);
    mkdirSync(legacyDir, { recursive: true });
    const rules = JSON.stringify({
      version: 1,
      rules: [{ id: "fail", command: [process.execPath, "-e", "process.exit(1)"] }],
    });
    writeFileSync(join(legacyDir, "rules.json"), rules);
    assert.throws(() => setup(root), /Legacy .* state/);
    assert.equal(existsSync(join(root, ".landscape")), false);
    const out = [];
    assert.deepEqual(handleHook({
      cwd: root, toolName: "bash", toolArgs: { command: "git push" },
    }, { write: (value) => out.push(value) }), { gated: true, ok: false });
    assert.match(JSON.parse(out[0]).permissionDecisionReason, /Legacy .* state/);
    assert.match(JSON.parse(out[0]).permissionDecisionReason, new RegExp(`\\${legacyRoot}`));

    mkdirSync(join(root, ".landscape", "tend"), { recursive: true });
    writeFileSync(join(root, ".landscape", "tend", "rules.json"), rules);
    setup(root);
    assert.equal(readFileSync(join(legacyDir, "rules.json"), "utf8"), rules);
    assert.equal(readFileSync(join(root, ".landscape", "tend", "rules.json"), "utf8"), rules);
    assert.equal(runChecks(root, { write() {} }).ok, false);
  });
}

test("worktrees use the configured repository's local rules", (t) => {
  const root = fixture();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  execFileSync("git", ["-C", root, "config", "user.name", "Landscape Test"]);
  execFileSync("git", ["-C", root, "config", "user.email", "landscape@example.invalid"]);
  writeFileSync(join(root, "file.txt"), "test\n");
  execFileSync("git", ["-C", root, "add", "file.txt"]);
  execFileSync("git", ["-C", root, "commit", "-qm", "initial"]);
  const worktree = join(dirname(root), `${basename(root)}-worktree`);
  t.after(() => rmSync(worktree, { recursive: true, force: true }));
  execFileSync("git", ["-C", root, "worktree", "add", "-qb", "test-worktree", worktree]);
  writeFileSync(join(root, ".landscape/tend/rules.json"), JSON.stringify({
    version: 1,
    rules: [{ id: "pass-check", command: [process.execPath, "-e", "process.exit(0)"] }],
  }));
  const result = runChecks(worktree, { write() {} });
  assert.deepEqual(result, { ok: true, passed: 1, failed: 0 });
});

test("check fails closed when a rule fails or cannot start", (t) => {
  const root = fixture();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, ".landscape/tend/rules.json"), JSON.stringify({
    version: 1,
    rules: [
      { id: "failing-check", command: [process.execPath, "-e", "process.exit(7)"] },
      { id: "missing-tool", command: ["landscape-test-command-that-does-not-exist"] },
    ],
  }));
  const result = runChecks(root, { write() {} });
  assert.deepEqual(result, { ok: false, passed: 0, failed: 2 });
});

test("pre-tool hook denies commit when Landscape reports failures", (t) => {
  const root = fixture();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, ".landscape/tend/rules.json"), JSON.stringify({
    version: 1,
    rules: [{ id: "fail", command: [process.execPath, "-e", "process.exit(1)"] }],
  }));
  const out = [];
  const result = handleHook({
    cwd: root,
    toolName: "bash",
    toolArgs: { command: "git commit -m test" },
  }, { write: (value) => out.push(value) });
  assert.deepEqual(result, { gated: true, ok: false });
  assert.equal(JSON.parse(out.at(-1)).permissionDecision, "deny");
});

test("pre-tool hook allows repos that did not opt in to Landscape", (t) => {
  const root = mkdtempSync(join(tmpdir(), "landscape-unmanaged-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  execFileSync("git", ["-C", root, "init", "-q"]);
  const out = [];
  const result = handleHook({
    cwd: root,
    toolName: "bash",
    toolArgs: { command: "git commit -m test" },
  }, { write: (value) => out.push(value) });
  assert.deepEqual(result, { gated: false, ok: true });
  assert.equal(out.length, 0);
});

test("repository knowledge alone does not enable local checks", (t) => {
  const root = mkdtempSync(join(tmpdir(), "landscape-knowledge-only-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  execFileSync("git", ["-C", root, "init", "-q"]);
  mkdirSync(join(root, ".landscape", "knowledge"), { recursive: true });
  const out = [];
  assert.deepEqual(handleHook({
    cwd: root, toolName: "bash", toolArgs: { command: "git commit -m test" },
  }, { write: (value) => out.push(value) }), { gated: false, ok: true });
  assert.equal(out.length, 0);
});

test("an existing ticket named knowledge still requires setup", (t) => {
  const root = mkdtempSync(join(tmpdir(), "landscape-knowledge-ticket-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  execFileSync("git", ["-C", root, "init", "-q"]);
  mkdirSync(join(root, ".landscape", "knowledge"), { recursive: true });
  writeFileSync(join(root, ".landscape", "knowledge", "00-ticket.md"), "Existing ticket");
  const out = [];
  assert.deepEqual(handleHook({
    cwd: root, toolName: "bash", toolArgs: { command: "git push" },
  }, { write: (value) => out.push(value) }), { gated: true, ok: false });
  assert.match(JSON.parse(out[0]).permissionDecisionReason, /not set up/);
});

test("pre-tool hook fails closed for an incomplete local Landscape setup", (t) => {
  const root = mkdtempSync(join(tmpdir(), "landscape-incomplete-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, ".landscape", "tend"), { recursive: true });
  execFileSync("git", ["-C", root, "init", "-q"]);
  const out = [];
  const result = handleHook({
    cwd: root,
    toolName: "bash",
    toolArgs: { command: "git push" },
  }, { write: (value) => out.push(value) });
  assert.deepEqual(result, { gated: true, ok: false });
  assert.equal(JSON.parse(out.at(-1)).permissionDecision, "deny");
});

test("pre-tool hook requires setup when Landscape state exists", (t) => {
  const root = mkdtempSync(join(tmpdir(), "landscape-landscape-state-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, ".landscape", "TICKET-1"), { recursive: true });
  execFileSync("git", ["-C", root, "init", "-q"]);
  const out = [];
  const result = handleHook({
    cwd: root,
    toolName: "bash",
    toolArgs: { command: "git push" },
  }, { write: (value) => out.push(value) });
  assert.deepEqual(result, { gated: true, ok: false });
  assert.equal(JSON.parse(out.at(-1)).permissionDecision, "deny");
});

test("pre-tool hook leaves unrelated commands alone", () => {
  const out = [];
  const result = handleHook({
    cwd: "/not/a/repository",
    toolName: "bash",
    toolArgs: { command: "git status --short" },
  }, { write: (value) => out.push(value) });
  assert.deepEqual(result, { gated: false, ok: true });
  assert.equal(out.length, 0);
});

test("pre-tool hook catches Git options that bypass Git hooks", (t) => {
  const root = fixture();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, ".landscape/tend/rules.json"), JSON.stringify({
    version: 1,
    rules: [{ id: "fail", command: [process.execPath, "-e", "process.exit(1)"] }],
  }));
  for (const command of [
    "git --no-verify commit -m test",
    "git -C other-repo push",
    "python -c 'git push'",
    "git send-pack origin refs/heads/main",
    "gh api repos/org/repo/contents/a.js -X POST",
  ]) {
    const out = [];
    const result = handleHook({
      cwd: root,
      toolName: "bash",
      toolArgs: { command },
    }, { write: (value) => out.push(value) });
    assert.deepEqual(result, { gated: true, ok: false }, command);
  }
});

test("pre-tool hook checks the repository targeted by -C and cd", (t) => {
  const root = fixture();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, ".landscape/tend/rules.json"), JSON.stringify({
    version: 1,
    rules: [{ id: "pass", command: [process.execPath, "-e", "process.exit(0)"] }],
  }));
  const target = join(root, "nested");
  mkdirSync(join(target, ".landscape", "tend"), { recursive: true });
  execFileSync("git", ["-C", target, "init", "-q"]);
  execFileSync("git", ["-C", target, "config", "--local", "landscape.tend.enabled", "true"]);
  writeFileSync(join(target, ".landscape/tend/rules.json"), JSON.stringify({
    version: 1,
    rules: [{ id: "fail", command: [process.execPath, "-e", "process.exit(1)"] }],
  }));
  for (const command of [
    "git -C nested push",
    "cd nested && git push",
    "Set-Location -Path nested; git push",
  ]) {
    const out = [];
    const result = handleHook({
      cwd: root,
      toolName: "bash",
      toolArgs: { command },
    }, { write: (value) => out.push(value) });
    assert.deepEqual(result, { gated: true, ok: false }, command);
  }
});

test("hook blocks direct GitHub writes and checks PR tools", (t) => {
  for (const toolName of [
    "github-mcp-server-push_files",
    "github-mcp-server-create_or_update_file",
    "github-mcp-server-delete_file",
    "github-mcp-server-update_pull_request_branch",
    "github-mcp-server-merge_pull_request",
    "github-mcp-server-create_pull_request",
    "github-mcp-server-update_pull_request",
  ]) {
    const root = fixture();
    t.after(() => rmSync(root, { recursive: true, force: true }));
    writeFileSync(join(root, ".landscape/tend/rules.json"), JSON.stringify({
      version: 1,
      rules: [{ id: "fail", command: [process.execPath, "-e", "process.exit(1)"] }],
    }));
    const out = [];
    const result = handleHook({ toolName, cwd: root, toolArgs: {} }, { write: (value) => out.push(value) });
    assert.deepEqual(result, { gated: true, ok: false });
    assert.equal(JSON.parse(out.at(-1)).permissionDecision, "deny");
  }
});

test("hook command emits only the Copilot permission response", (t) => {
  const root = fixture();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, ".landscape/tend/rules.json"), JSON.stringify({
    version: 1,
    rules: [{ id: "fail", command: [process.execPath, "-e", "process.exit(1)"] }],
  }));
  const script = fileURLToPath(new URL("./landscape.mjs", import.meta.url));
  const result = spawnSync(process.execPath, [script, "hook"], {
    input: JSON.stringify({ cwd: root, toolName: "bash", toolArgs: { command: "git push" } }),
    encoding: "utf8",
  });
  assert.equal(result.status, 0);
  const response = JSON.parse(result.stdout);
  assert.equal(response.permissionDecision, "deny");
  assert.match(response.permissionDecisionReason, /Landscape checks failed/);
});

test("plugin hook wrapper calls the runner and returns valid JSON", (t) => {
  const root = fixture();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, ".landscape/tend/rules.json"), JSON.stringify({
    version: 1,
    rules: [{ id: "fail", command: [process.execPath, "-e", "process.exit(1)"] }],
  }));
  const wrapper = fileURLToPath(new URL("../com.github.copilot/hooks/landscape-hook.mjs", import.meta.url));
  const result = spawnSync(process.execPath, [wrapper], {
    input: JSON.stringify({ cwd: root, toolName: "bash", toolArgs: { command: "git commit -m test" } }),
    encoding: "utf8",
  });
  assert.equal(result.status, 0);
  assert.equal(JSON.parse(result.stdout).permissionDecision, "deny");
});
