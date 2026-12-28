import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { get } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { isLocalRequest } from "./ui-origin.mjs";

test("UI accepts local requests on the listening port and rejects others", () => {
  const allows = (port, headers, method = "POST") => isLocalRequest({ method, headers: new Headers(headers) }, port);
  for (const name of ["localhost", "127.0.0.1"]) {
    assert.equal(allows(80, { host: name, origin: `http://${name}` }), true);
    assert.equal(allows(4310, { host: `${name}:4310`, origin: `http://${name}:4310` }), true);
    assert.equal(allows(80, { host: name }), true);
    assert.equal(allows(80, { host: `${name}:80`, origin: `http://${name}:80` }), true);
    assert.equal(allows(80, { host: `${name}:80` }), true);
    assert.equal(allows(80, { host: `user@${name}:80` }), false);
    assert.equal(allows(80, { host: `${name}:81` }), false);
    assert.equal(allows(80, { host: name, origin: `http://user@${name}` }), false);
    assert.equal(allows(80, { host: name, origin: `http://${name}:81` }), false);
  }
  assert.equal(allows(80, { host: "example.com" }, "GET"), false);
  assert.equal(allows(4310, { host: "localhost" }, "GET"), false);
  assert.equal(allows(80, { host: "localhost", origin: "http://example.com" }), false);
  assert.equal(allows(4310, { host: "localhost:4310", origin: "http://localhost:4311" }), false);
});

test("knowledge is excluded from ticket state and rejected as a ticket ID", (t) => {
  const root = mkdtempSync(join(tmpdir(), "landscape-ticket-ids-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const id of ["knowledge", "TEND", "TICKET-1"]) mkdirSync(join(root, ".landscape", id), { recursive: true });
  const moduleUrl = new URL("./approvals.mjs", import.meta.url).href;
  const list = spawnSync(process.execPath, ["--input-type=module", "-e",
    `import { state } from ${JSON.stringify(moduleUrl)}; console.log(JSON.stringify(state().map((ticket) => ticket.id)));`,
  ], { cwd: root, encoding: "utf8" });
  assert.equal(list.status, 0, list.stderr);
  assert.deepEqual(JSON.parse(list.stdout), ["TICKET-1"]);
  for (const id of ["knowledge", "KNOWLEDGE"]) {
    const result = spawnSync(process.execPath, [fileURLToPath(new URL("./approvals.mjs", import.meta.url)), "state", id], { cwd: root, encoding: "utf8" });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /invalid ticket/);
  }
});

test("UI and chat share approvals while keeping tickets independent", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "landscape-ui-"));
  mkdirSync(join(root, ".landscape", "tend"), { recursive: true });
  mkdirSync(join(root, ".landscape", "knowledge"), { recursive: true });
  mkdirSync(join(root, ".landscape", "TICKET-1"), { recursive: true });
  mkdirSync(join(root, ".landscape", "TICKET-2"), { recursive: true });
  mkdirSync(join(root, ".landscape", "TICKET-1-P1"), { recursive: true });
  mkdirSync(join(root, ".landscape", "TICKET-1-P2"), { recursive: true });
  mkdirSync(join(root, ".orion", "OLD-TICKET"), { recursive: true });
  mkdirSync(join(root, ".gardner", "OLD-TICKET"), { recursive: true });
  const ticket = join(root, ".landscape", "TICKET-1");
  const epic = join(root, ".landscape", "TICKET-1-P1");
  const child = join(root, ".landscape", "TICKET-1-P2");
  const epicProposal = { parent: "TICKET-1", type: "epic", title: "Export", body: "Add export", provider: "example", remoteParent: null, fields: {} };
  writeFileSync(join(ticket, "proposals.json"), JSON.stringify(["TICKET-1-P1"]));
  writeFileSync(join(epic, "proposal.json"), JSON.stringify(epicProposal));
  writeFileSync(join(epic, "proposals.json"), JSON.stringify(["TICKET-1-P2"]));
  writeFileSync(join(child, "proposal.json"), JSON.stringify({ parent: "TICKET-1-P1", type: "ticket", title: "Download", body: "Download results", provider: "example", remoteParent: "proposal:TICKET-1-P1", fields: {} }));
  writeFileSync(join(root, ".landscape", "TICKET-2", "00-ticket.md"), "Second ticket");
  for (const [file, content] of Object.entries({
    "00-ticket.md": "Original ticket",
    "02-prd.md": "PRD",
    "03-requirements.md": "Requirements",
    "03b-tickets.md": "Proposed ticket",
    "checklist.json": "[]",
    "slices.json": JSON.stringify([{ id: "S1", repo: "repo", base: "main" }]),
  })) writeFileSync(join(ticket, file), content);
  mkdirSync(join(ticket, "slices", "S1"), { recursive: true });
  writeFileSync(join(ticket, "slices", "S1", "04-verification.md"), "Verified");
  const repo = join(root, "repo");
  mkdirSync(repo);
  const git = (...args) => {
    const result = spawnSync("git", ["-C", repo, "-c", "commit.gpgsign=false", "-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
  };
  git("init", "-b", "main");
  writeFileSync(join(repo, "file.txt"), "base\n");
  git("add", "file.txt"); git("commit", "-m", "base");
  git("switch", "-c", "feature");
  writeFileSync(join(repo, "file.txt"), "change\n");
  git("commit", "-am", "change");

  const cli = (...args) => spawnSync(process.execPath, [fileURLToPath(new URL("./approvals.mjs", import.meta.url)), ...args], { cwd: root, encoding: "utf8" });
  const initial = JSON.parse(cli("state", "TICKET-1").stdout);
  assert.equal(cli("artifact", "TICKET-1", "ticket", "PASS", initial.artifacts.ticket.fingerprint).status, 0);

  const bun = process.platform === "win32"
    ? spawnSync(process.env.ComSpec, ["/d", "/s", "/c", 'bun -e "console.log(process.execPath)"'], { encoding: "utf8", windowsVerbatimArguments: true })
    : null;
  if (bun) assert.equal(bun.status, 0, bun.stderr);
  if (bun) assert.ok(bun.stdout.trim(), "Bun did not report its executable path");
  const server = spawn(bun ? bun.stdout.trim() : "bun", [fileURLToPath(new URL("./ui.ts", import.meta.url))], {
    cwd: root,
    env: { ...process.env, LANDSCAPE_UI_PORT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const stopped = new Promise((resolve) => server.once("close", resolve));
  t.after(async () => {
    if (server.exitCode === null && server.signalCode === null) server.kill();
    await stopped;
    rmSync(root, { recursive: true, force: true });
  });

  const base = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("UI did not start")), 10_000);
    server.stdout.once("data", (data) => {
      clearTimeout(timer);
      const match = data.toString().match(/http:\/\/localhost:(\d+)/);
      if (!match) return reject(new Error(`Unexpected UI startup output: ${data}`));
      resolve(`http://127.0.0.1:${match[1]}`);
    });
    server.once("error", (error) => { clearTimeout(timer); reject(error); });
    server.once("close", (code) => { clearTimeout(timer); reject(new Error(`UI exited: ${code}`)); });
  });

  const invalidHostStatus = await new Promise((resolve, reject) => {
    get(`${base}/api/state`, { headers: { host: "example.com" } }, (response) => {
      response.resume();
      resolve(response.statusCode);
    }).on("error", reject);
  });
  assert.equal(invalidHostStatus, 403);
  assert.equal((await fetch(`${base}/api/board`, { method: "POST", headers: { origin: "http://example.com" } })).status, 403);
  for (const [path, contentType] of [["/", "text/html"], ["/ui.css", "text/css"], ["/ui.js", "text/javascript"]]) {
    const asset = await fetch(`${base}${path}`);
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get("content-type"), new RegExp(contentType));
  }
  const response = await fetch(`${base}/api/state`);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).map((ticket) => ticket.id).sort(), ["TICKET-1", "TICKET-1-P1", "TICKET-1-P2", "TICKET-2"]);
  const state = async (id = "TICKET-1") => (await (await fetch(`${base}/api/state`)).json()).find((ticket) => ticket.id === id);
  const post = (path, body) => fetch(`${base}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ticket: "TICKET-1", ...body }),
  });
  assert.equal((await post("/api/thread", { ticket: "knowledge", phase: "docs", target: "x", body: "test" })).status, 400);
  let current = await state();
  assert.equal((await state("TICKET-1-P1")).board.status, "proposed");
  assert.equal((await state("TICKET-1-P2")).proposal.parent, "TICKET-1-P1");
  assert.match(current.artifacts.tickets.content, /Epic: Export/);
  assert.equal((await post("/api/approve", { artifact: "tickets", fingerprint: current.artifacts.tickets.fingerprint })).status, 200);
  writeFileSync(join(epic, "proposal.json"), JSON.stringify({ ...epicProposal, body: "Revised export" }));
  assert.equal((await state()).artifacts.tickets.approved, false);
  assert.equal((await post("/api/approve", { artifact: "tickets", fingerprint: current.artifacts.tickets.fingerprint })).status, 409);
  writeFileSync(join(epic, "proposal.json"), JSON.stringify(epicProposal));
  writeFileSync(join(ticket, "proposals.json"), JSON.stringify(["TICKET-1-P2"]));
  assert.equal((await state()).artifacts.tickets.fingerprint, null);
  assert.match((await state()).artifacts.tickets.error, /Invalid proposal/);
  assert.equal((await state("TICKET-1-P1")).artifacts.ticket.fingerprint, null);
  writeFileSync(join(ticket, "proposals.json"), JSON.stringify(["TICKET-1-P1"]));
  assert.equal(current.board.status, "todo");
  assert.equal((await post("/api/board", { status: "in-progress", expected: "todo" })).status, 200);
  assert.equal(JSON.parse(cli("state", "TICKET-1").stdout).board.status, "in-progress");
  assert.equal((await state("TICKET-2")).board.status, "todo");
  assert.equal(cli("board", "TICKET-1", "review", "in-progress").status, 0);
  assert.equal((await state()).board.status, "review");
  assert.equal((await post("/api/board", { status: "done", expected: "in-progress" })).status, 409);
  assert.equal((await post("/api/board", { status: "invalid", expected: "review" })).status, 400);
  assert.equal((await post("/api/board", { status: "blocked", expected: "review" })).status, 200);
  assert.equal((await state()).board.status, "blocked");
  assert.equal(current.artifacts.ticket.approved, true);
  assert.equal((await state("TICKET-2")).artifacts.ticket.approved, false);
  assert.equal(cli("artifact", "TICKET-1", "ticket", "FAIL", "-").status, 0);
  assert.equal((await state()).artifacts.ticket.approved, false);
  assert.equal((await post("/api/approve", { artifact: "ticket", fingerprint: current.artifacts.ticket.fingerprint })).status, 200);
  assert.equal((await state()).artifacts.ticket.approved, true);
  assert.equal(JSON.parse(cli("state", "TICKET-1").stdout).artifacts.ticket.approved, true);
  assert.equal((await state("TICKET-2")).artifacts.ticket.approved, false);
  writeFileSync(join(ticket, "00-ticket.md"), "Changed ticket");
  assert.equal((await state()).artifacts.ticket.approved, false);
  assert.equal((await post("/api/approve", { artifact: "ticket", fingerprint: current.artifacts.ticket.fingerprint })).status, 409);

  current = await state();
  for (const artifact of ["prd", "requirements", "tickets"]) {
    assert.equal((await post("/api/approve", { artifact, fingerprint: current.artifacts[artifact].fingerprint })).status, 200);
  }
  assert.equal((await post("/api/review", { phase: "docs", vote: "PASS", fingerprint: current.docsReview.fingerprint })).status, 200);
  assert.equal(cli("review", "TICKET-1", "code", "PASS", current.slices[0].review.fingerprint, "S1").status, 0);
  current = await state();
  assert.equal(current.docsReview.approved, true);
  assert.equal(current.slices[0].review.approved, true);
  assert.equal((await post("/api/thread", { phase: "docs", target: "req|L1", anchor: "Requirements", body: "Clarify this line" })).status, 200);
  assert.equal((await state()).threads[0].anchor, "Requirements");
  assert.equal((await post("/api/thread", { phase: "code", sliceId: "S1", target: "file.txt:1", anchor: "+change", body: "Check this change" })).status, 200);
  assert.equal((await state()).slices[0].threads[0].anchor, "+change");
  assert.equal((await state()).slices[0].review.approved, false);
  writeFileSync(join(ticket, "03-requirements.md"), "Changed requirements");
  writeFileSync(join(ticket, "slices", "S1", "04-verification.md"), "Changed verification");
  const changed = await state();
  assert.equal(changed.artifacts.requirements.approved, false);
  assert.equal(changed.artifacts.prd.approved, true);
  assert.equal(changed.docsReview.approved, false);
  assert.equal(changed.slices[0].review.approved, false);
  assert.equal((await post("/api/review", { phase: "docs", vote: "PASS", fingerprint: current.docsReview.fingerprint })).status, 409);
  assert.equal((await post("/api/review", { phase: "code", sliceId: "S1", vote: "PASS", fingerprint: current.slices[0].review.fingerprint })).status, 409);
  assert.notEqual(cli("review", "TICKET-1", "code", "PASS", current.slices[0].review.fingerprint, "S1").status, 0);
  writeFileSync(join(repo, "file.txt"), "uncommitted change\n");
  assert.equal((await state()).slices[0].review.fingerprint, null);
  assert.equal((await post("/api/review", { phase: "code", sliceId: "S1", vote: "PASS", fingerprint: current.slices[0].review.fingerprint })).status, 409);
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
  server.kill();
  await stopped;
  assert.equal(JSON.parse(cli("state", "TICKET-1").stdout).artifacts.prd.approved, true);
});
