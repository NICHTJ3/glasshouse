import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { readOverrides, writeOverrides } from "./models.mjs";

test("repository overrides are private, isolated, and replaceable", (t) => {
  const root = mkdtempSync(join(tmpdir(), "landscape-models-"));
  const previous = process.env.COPILOT_HOME;
  t.after(() => {
    if (previous === undefined) delete process.env.COPILOT_HOME;
    else process.env.COPILOT_HOME = previous;
    rmSync(root, { recursive: true, force: true });
  });
  process.env.COPILOT_HOME = join(root, "home");
  const first = join(root, "first");
  const second = join(root, "second");
  mkdirSync(first);
  mkdirSync(second);
  execFileSync("git", ["init", "-q", first]);
  execFileSync("git", ["init", "-q", second]);

  const empty = { version: 1, agents: {} };
  const config = { version: 1, agents: { builder: { model: "example-model", effortLevel: "high" }, "bug-analyst": { model: "analyst-model" } } };
  assert.deepEqual(readOverrides(first), empty);
  const path = writeOverrides(first, config);
  assert.deepEqual(readOverrides(first), config);
  assert.deepEqual(readOverrides(second), empty);
  const worktree = join(root, "worktree");
  execFileSync("git", ["-C", first, "worktree", "add", "--orphan", worktree], { stdio: "ignore" });
  assert.deepEqual(readOverrides(worktree), config);
  if (process.platform !== "win32") assert.equal(statSync(path).mode & 0o777, 0o600);
  writeOverrides(first, empty);
  assert.deepEqual(readOverrides(first), empty);
  assert.throws(() => writeOverrides(first, { version: 1, agents: { builder: { model: "inherit" } } }), /Invalid model override/);
  assert.throws(() => writeOverrides(first, { version: 1, agents: { builder: { effortLevel: "invalid" } } }), /Invalid model override/);
  assert.throws(() => readOverrides(join(root, "missing")), /fatal|cannot change/i);

  writeFileSync(path, "not json");
  assert.throws(() => readOverrides(first), SyntaxError);
});

test("agent definitions declare only documented tool aliases", () => {
  const agents = new URL("../com.github.copilot/agents/", import.meta.url);
  const aliases = ["read", "edit", "search", "shell", "web", "*"];
  for (const file of readdirSync(agents)) {
    const declared = readFileSync(new URL(file, agents), "utf8").match(/^tools: \[(.*)\]/m);
    assert.ok(declared, `${file} declares tools`);
    const tools = declared[1].split(",").map((tool) => tool.trim().slice(1, -1));
    for (const tool of tools) assert.ok(aliases.includes(tool), `${file}: ${tool}`);
    // Every agent writes artifacts and runs commands.
    assert.ok(tools.includes("*") || (tools.includes("edit") && tools.includes("shell")), `${file} can edit and run commands`);
  }
});

test("model override CLI reads JSON from stdin", (t) => {
  const root = mkdtempSync(join(tmpdir(), "landscape-models-cli-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const repo = join(root, "repo");
  mkdirSync(repo);
  execFileSync("git", ["init", "-q", repo]);
  const script = fileURLToPath(new URL("./models.mjs", import.meta.url));
  const env = { ...process.env, COPILOT_HOME: join(root, "home") };
  const config = { version: 1, agents: { "board-staff": { model: "review-model" } } };
  const write = spawnSync(process.execPath, [script, "write", repo], { env, input: JSON.stringify(config), encoding: "utf8" });
  assert.equal(write.status, 0, write.stderr);
  assert.deepEqual(JSON.parse(readFileSync(JSON.parse(write.stdout).path, "utf8")), config);
  const read = spawnSync(process.execPath, [script, "read", repo], { env, encoding: "utf8" });
  assert.equal(read.status, 0, read.stderr);
  assert.deepEqual(JSON.parse(read.stdout), config);
});
