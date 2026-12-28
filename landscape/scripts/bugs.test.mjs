import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("the repository bug register shares worktrees and schedules pattern reviews", (t) => {
  const root = mkdtempSync(join(tmpdir(), "landscape-bugs-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const repo = join(root, "repo"), worktree = join(root, "worktree");
  mkdirSync(repo);
  const git = (...args) => {
    const result = spawnSync("git", ["-C", repo, "-c", "commit.gpgsign=false", "-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
  };
  git("init", "-b", "main");
  writeFileSync(join(repo, "file.txt"), "base\n");
  git("add", "file.txt"); git("commit", "-m", "base");
  git("worktree", "add", "-b", "other", worktree);
  const script = fileURLToPath(new URL("./bugs.mjs", import.meta.url));
  const run = (action, path = repo, data) => spawnSync(process.execPath, [script, action, path], {
    encoding: "utf8", ...(data === undefined ? {} : { input: JSON.stringify(data) }),
  });
  const parse = (result) => { assert.equal(result.status, 0, result.stderr); return JSON.parse(result.stdout); };
  const bug = (n, origin = "existing") => ({ title: `Bug ${n}`, description: `Unexpected result ${n}`, evidence: "Reported by user", origin });
  assert.equal(parse(run("record", repo, bug(0, "current-work"))).recorded, false);
  const ids = [];
  for (let i = 1; i <= 5; i++) ids.push(parse(run("record", i === 3 ? worktree : repo, bug(i, i === 2 ? "unclear" : "existing"))).bug.id);
  assert.equal(parse(run("record", repo, bug(1))).duplicate, ids[0]);
  const before = parse(run("status", worktree));
  assert.equal(before.bugs.length, 5);
  assert.equal(before.patternReviewDue, true);
  assert.equal(before.file, parse(run("status", repo)).file);
  assert.notEqual(run("review", repo, { bugIds: ["missing"], findings: [] }).status, 0);
  parse(run("review", repo, { bugIds: ids.slice(0, 4), findings: ["Four reports affect the same boundary."] }));
  assert.equal(parse(run("status", repo)).pending, 1);
  for (let i = 6; i <= 9; i++) parse(run("record", repo, bug(i)));
  assert.equal(parse(run("status", repo)).patternReviewDue, true);
});
