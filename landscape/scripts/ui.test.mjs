import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("review UI lists ticket state but excludes Tend state", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "landscape-ui-"));
  mkdirSync(join(root, ".landscape", "tend"), { recursive: true });
  mkdirSync(join(root, ".landscape", "TICKET-1"), { recursive: true });
  mkdirSync(join(root, ".orion", "OLD-TICKET"), { recursive: true });
  mkdirSync(join(root, ".gardner", "OLD-TICKET"), { recursive: true });

  const server = spawn("bun", [fileURLToPath(new URL("./ui.ts", import.meta.url))], {
    cwd: root,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const stopped = new Promise((resolve) => server.once("close", resolve));
  t.after(async () => {
    if (server.exitCode === null && server.signalCode === null) server.kill();
    await stopped;
    rmSync(root, { recursive: true, force: true });
  });

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("UI did not start")), 10_000);
    server.stdout.once("data", () => { clearTimeout(timer); resolve(); });
    server.once("error", (error) => { clearTimeout(timer); reject(error); });
    server.once("close", (code) => { clearTimeout(timer); reject(new Error(`UI exited: ${code}`)); });
  });

  const base = "http://127.0.0.1:4310";
  const response = await fetch(`${base}/api/state`);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).map((ticket) => ticket.id), ["TICKET-1"]);
  for (const [path, body] of [
    ["/api/thread", { ticket: "Tend", phase: "docs", target: "x", body: "test" }],
    ["/api/review", { ticket: "tend", phase: "docs", vote: "PASS" }],
  ]) {
    const result = await fetch(`${base}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    assert.equal(result.status, 400);
  }
});
