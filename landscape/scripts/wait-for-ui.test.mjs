import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./wait-for-ui.mjs", import.meta.url));

test("monitor retains feedback until answered and notices approvals across waits", (t) => {
  const root = mkdtempSync(join(tmpdir(), "landscape-monitor-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const ticket = join(root, ".landscape", "TICKET-1"), slice = join(ticket, "slices", "S1");
  mkdirSync(join(slice, "votes"), { recursive: true });
  const cursor = join(root, "cursor.json"), threads = join(slice, "threads.json"), vote = join(slice, "votes", "human.json");
  const once = () => {
    const result = spawnSync(process.execPath, [script, "--cursor", cursor, "--once"], { cwd: root, encoding: "utf8" });
    assert.ok([0, 2].includes(result.status), result.stderr);
    return { status: result.status, ...JSON.parse(result.stdout) };
  };
  assert.equal(once().status, 2);
  const thread = { id:"T1", status:"open", messages:[{role:"human",body:"Private feedback"}] };
  writeFileSync(threads, JSON.stringify([thread]));
  assert.deepEqual(once().events, [{kind:"thread",ticket:"TICKET-1",sliceId:"S1",threadId:"T1"},{kind:"feedback",ticket:"TICKET-1",sliceId:"S1",threadId:"T1"}]);
  assert.deepEqual(once().events, [{kind:"feedback",ticket:"TICKET-1",sliceId:"S1",threadId:"T1"}]);
  thread.messages.push({role:"agent",body:"Addressed"});
  writeFileSync(threads, JSON.stringify([thread]));
  assert.equal(once().status, 2);
  thread.messages.push({role:"human",body:"Another point"},{role:"agent",body:"Earlier reply"});
  writeFileSync(threads, JSON.stringify([thread]));
  assert.deepEqual(once().events, [{kind:"feedback",ticket:"TICKET-1",sliceId:"S1",threadId:"T1"}]);
  assert.equal(once().status, 2);
  thread.status="resolved";
  writeFileSync(threads, JSON.stringify([thread]));
  assert.deepEqual(once().events, [{kind:"thread",ticket:"TICKET-1",sliceId:"S1",threadId:"T1"}]);
  writeFileSync(vote, JSON.stringify({vote:"PASS",fingerprint:"one"}));
  assert.deepEqual(once().events, [{kind:"review",ticket:"TICKET-1",phase:"code",sliceId:"S1"}]);
  assert.equal(once().status, 2);
  writeFileSync(vote, "{");
  assert.equal(once().status, 2);
  writeFileSync(vote, JSON.stringify({vote:"FAIL",fingerprint:"two"}));
  assert.deepEqual(once().events, [{kind:"review",ticket:"TICKET-1",phase:"code",sliceId:"S1"}]);
  assert.doesNotMatch(readFileSync(cursor, "utf8"), /Private feedback/);
});

test("background wait wakes for a later UI message", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "landscape-monitor-wait-"));
  const ticket = join(root, ".landscape", "TICKET-1");
  mkdirSync(ticket, { recursive: true });
  const cursor = join(root, "cursor.json");
  const init = spawnSync(process.execPath, [script, "--cursor", cursor, "--once"], { cwd: root, encoding: "utf8" });
  assert.equal(init.status, 2, init.stderr);
  const child = spawn(process.execPath, [script, "--cursor", cursor, "--timeout", "10", "--interval", "0.05"], { cwd: root });
  const ended = new Promise((resolve) => {
    let stdout = "", stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("close", (status) => resolve({ status, stdout, stderr }));
  });
  t.after(async () => { if (child.exitCode === null && child.signalCode === null) child.kill(); await ended; rmSync(root, { recursive:true, force:true }); });
  writeFileSync(join(ticket, "threads.json"), JSON.stringify([{id:"T2",status:"open",messages:[{role:"human",body:"New feedback"}]}]));
  const result = await ended;
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).events, [{kind:"thread",ticket:"TICKET-1",threadId:"T2"},{kind:"feedback",ticket:"TICKET-1",threadId:"T2"}]);
});
