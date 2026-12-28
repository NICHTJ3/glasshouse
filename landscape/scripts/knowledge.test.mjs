import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { resolveKnowledge, searchKnowledge } from "./knowledge.mjs";

function put(root, name, content = name) {
  const path = join(root, name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
  return path;
}

test("knowledge layers resolve per file and keep repositories isolated", (t) => {
  const root = mkdtempSync(join(tmpdir(), "landscape-knowledge-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bundled = join(root, "bundled");
  const global = join(root, "global");
  const repo = join(root, "repo");
  const other = join(root, "other");
  mkdirSync(repo);
  mkdirSync(other);
  execFileSync("git", ["init", "-q", repo]);
  execFileSync("git", ["init", "-q", other]);
  const defaults = put(bundled, "engineering-standards.md");
  put(bundled, "voices/alex.md", "bundled");
  const globalVoice = put(global, "voices/alex.md", "global");
  const globalDomain = put(global, "domains/shared.md");
  const project = join(repo, ".landscape", "knowledge");
  const repoVoice = put(project, "voices/alex.md", "repo");
  const repoDomain = put(project, "domains/project.md");
  const options = { bundledDir: bundled, globalDir: global };

  const resolved = resolveKnowledge(repo, options);
  assert.equal(realpathSync.native(resolved.repo), realpathSync.native(repo));
  assert.equal(resolved.files["engineering-standards.md"], defaults);
  assert.equal(realpathSync.native(resolved.files["voices/alex.md"]), realpathSync.native(repoVoice));
  assert.equal(resolved.files["domains/shared.md"], globalDomain);
  assert.equal(realpathSync.native(resolved.files["domains/project.md"]), realpathSync.native(repoDomain));
  assert.equal(resolveKnowledge(other, options).files["voices/alex.md"], globalVoice);
  assert.equal(resolveKnowledge(null, options).files["voices/alex.md"], globalVoice);
  assert.equal(resolveKnowledge(other, options).files["domains/project.md"], undefined);
  const worktree = join(root, "worktree");
  execFileSync("git", ["-C", repo, "worktree", "add", "--orphan", worktree], { stdio: "ignore" });
  const worktreeVoice = put(join(worktree, ".landscape", "knowledge"), "voices/alex.md");
  assert.equal(realpathSync.native(resolveKnowledge(worktree, options).files["voices/alex.md"]), realpathSync.native(worktreeVoice));
  const voices = resolveKnowledge(repo, { ...options, scope: "voices" }).files;
  assert.deepEqual(Object.keys(voices), ["voices/alex.md"]);
  assert.deepEqual(resolveKnowledge(repo, { ...options, scope: "voices/" }).files, voices);
  assert.throws(() => resolveKnowledge(repo, { ...options, scope: "../voices" }), /relative file or directory/);
  assert.deepEqual(searchKnowledge(voices, "repo").map((path) => realpathSync.native(path)), [realpathSync.native(repoVoice)]);
  assert.deepEqual(searchKnowledge(voices, "bundled|global"), []);
  assert.throws(() => searchKnowledge({}, "["), /regex parse error/i);
  const script = fileURLToPath(new URL("./knowledge.mjs", import.meta.url));
  const env = { ...process.env, XDG_CONFIG_HOME: join(root, "empty-config") };
  const list = spawnSync(process.execPath, [script, "list", repo, "voices"], { env, encoding: "utf8" });
  assert.equal(list.status, 0, list.stderr);
  assert.equal(realpathSync.native(JSON.parse(list.stdout)["voices/alex.md"]), realpathSync.native(repoVoice));
  const search = spawnSync(process.execPath, [script, "search", repo, "voices", "repo"], { env, encoding: "utf8" });
  assert.equal(search.status, 0, search.stderr);
  assert.deepEqual(JSON.parse(search.stdout).map((path) => realpathSync.native(path)), [realpathSync.native(repoVoice)]);
});

test("knowledge lookup fails on invalid repositories", (t) => {
  const root = mkdtempSync(join(tmpdir(), "landscape-knowledge-errors-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const script = fileURLToPath(new URL("./knowledge.mjs", import.meta.url));
  const result = spawnSync(process.execPath, [script, "list", join(root, "missing"), "."], { encoding: "utf8" });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Landscape knowledge:/);
});

test("knowledge lookup rejects file symlinks", (t) => {
  const root = mkdtempSync(join(tmpdir(), "landscape-knowledge-errors-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const global = join(root, "global");
  const bundled = join(root, "bundled");
  mkdirSync(global);
  mkdirSync(bundled);
  try {
    symlinkSync("missing.md", join(global, "linked.md"), "file");
  } catch (error) {
    if (process.platform !== "win32" || error.code !== "EPERM") throw error;
    t.skip("Creating file symlinks requires Windows permission");
    return;
  }
  assert.throws(() => resolveKnowledge(null, { bundledDir: bundled, globalDir: global }), /symlinks are not supported/);
  assert.deepEqual(Object.keys(resolveKnowledge(null, { bundledDir: bundled, globalDir: global, scope: "domains" }).files), []);
});

test("knowledge lookup rejects a linked repository knowledge directory", (t) => {
  const root = mkdtempSync(join(tmpdir(), "landscape-knowledge-link-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const global = join(root, "global");
  const bundled = join(root, "bundled");
  mkdirSync(global);
  mkdirSync(bundled);
  const repo = join(root, "repo");
  mkdirSync(repo);
  execFileSync("git", ["init", "-q", repo]);
  symlinkSync(global, join(repo, ".landscape"), process.platform === "win32" ? "junction" : "dir");
  assert.throws(() => resolveKnowledge(repo, { bundledDir: bundled, globalDir: join(root, "empty") }), /symlinks are not supported/);
});
