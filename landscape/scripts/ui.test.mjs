import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { webcrypto } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { get } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createApprovals } from "./approvals.mjs";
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

const [nodeMajor, nodeMinor] = process.versions.node.split(".").map(Number);
const supportsDomTest = (nodeMajor === 20 && nodeMinor >= 19) || (nodeMajor === 22 && nodeMinor >= 12) || nodeMajor >= 24;

// On Windows, "bun" can be a command shim that spawn cannot run.
function bunPath() {
  if (process.platform !== "win32") return "bun";
  const bun = spawnSync(process.env.ComSpec, ["/d", "/s", "/c", 'bun -e "console.log(process.execPath)"'], { encoding: "utf8", windowsVerbatimArguments: true });
  assert.equal(bun.status, 0, bun.stderr);
  assert.ok(bun.stdout.trim(), "Bun did not report its executable path");
  return bun.stdout.trim();
}

test("UI accepts local requests on port 80 and rejects untrusted hosts and origins", (t) => {
  const root = mkdtempSync(join(tmpdir(), "landscape-port-80-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const accepted = 404, rejected = 403;
  const cases = [
    [80, "GET", { host: "localhost" }, accepted],
    [80, "GET", { host: "127.0.0.1" }, accepted],
    [80, "GET", { host: "localhost:80" }, accepted],
    [80, "POST", { host: "localhost", origin: "http://localhost" }, accepted],
    [80, "POST", { host: "127.0.0.1", origin: "http://127.0.0.1" }, accepted],
    [80, "GET", {}, rejected],
    [80, "GET", { host: "example.com" }, rejected],
    [80, "GET", { host: "localhost.example.com" }, rejected],
    [80, "GET", { host: "localhost:81" }, rejected],
    [80, "POST", { host: "example.com", origin: "http://localhost" }, rejected],
    [80, "POST", { host: "localhost", origin: "http://example.com" }, rejected],
    [80, "POST", { host: "localhost", origin: "http://localhost:81" }, rejected],
    [80, "POST", { host: "localhost", origin: "https://localhost" }, rejected],
    [80, "POST", { host: "localhost", origin: "null" }, rejected],
    [4310, "GET", { host: "localhost" }, rejected],
    [4310, "POST", { host: "localhost:4310", origin: "http://localhost" }, rejected],
  ];
  // Port 80 can be busy or privileged, so call the server's request handler without a socket.
  const script = `
    let handle;
    Bun.serve = (options) => { handle = options.fetch; return { port: 80 }; };
    await import(${JSON.stringify(new URL("./ui.ts", import.meta.url).href)});
    const statuses = [];
    for (const [port, method, headers] of ${JSON.stringify(cases)}) {
      statuses.push((await handle(new Request("http://localhost/unknown", { method, headers }), { port })).status);
    }
    console.log(JSON.stringify(statuses));
  `;
  const run = spawnSync(bunPath(), ["-e", script], {
    cwd: root, encoding: "utf8", env: { ...process.env, LANDSCAPE_WORKSPACES_DIR: join(root, "workspaces") },
  });
  assert.equal(run.status, 0, run.stderr);
  const statuses = JSON.parse(run.stdout.trim().split("\n").at(-1));
  const label = ([port, method, headers], status) => `${port} ${method} ${JSON.stringify(headers)} ${status}`;
  assert.deepEqual(cases.map((request, index) => label(request, statuses[index])), cases.map((request) => label(request, request[3])));
});

test("Markdown preview sanitizes content and keeps comments accessible", { skip: !supportsDomTest }, async (t) => {
  const { JSDOM } = await import("jsdom");
  const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
  const dom = new JSDOM(read("./ui.html"), { url: "http://localhost/", runScripts: "outside-only" });
  t.after(() => dom.window.close());
  const { window } = dom;
  const { document } = window;
  const content = '# Heading\n\n**bold** [bad](javascript:alert(1))\n\n![alt](https://example.com/image.png)\n\n<img src="x" onerror="alert(1)"><script>alert(1)</script>\n\n<button id="ok" data-approve="ticket">Approve</button><input id="sel"><span data-t="TICKET-1" id="close">Fake control</span>';
  const artifact = (text = "") => ({ content: text, fingerprint: null, approved: false });
  const thread = { id: "thread1", target: "req|L1", anchor: "# Requirements", status: "open", messages: [{ role: "human", author: "Reviewer", body: "A comment", at: "today" }] };
  const ticket = {
    id: "TICKET-1", board: { status: "todo" }, slices: [], threads: [thread], votes: [],
    artifacts: { ticket: artifact(content), prd: artifact("# Product plan\n\n**Goal**"), requirements: artifact("# Requirements\n\n- Requirement"), tickets: artifact() },
    docsReview: { fingerprint: null }, docs: { context: "" },
  };
  const requests = [];
  let failComments = false;
  window.fetch = async (path, options) => {
    requests.push({ path, method: options?.method || "GET", body: options?.body && JSON.parse(options.body) });
    if(options?.method === "POST" && path === "/api/thread"){
      if(failComments)return {ok:false,text:async()=>"Comment could not be saved"};
      const body = JSON.parse(options.body);
      const all = body.phase === "code" ? ticket.slices[0].threads : ticket.threads;
      if(body.threadId)all.find(h=>h.id===body.threadId).messages.push({role:"human",author:"human",body:body.body,at:"today"});
      else all.push({id:body.phase==="code"?"code-thread":"new-thread",target:body.target,status:"open",messages:[{role:"human",author:"human",body:body.body,at:"today"}]});
    }
    return { ok: true, json: async () => JSON.parse(JSON.stringify([ticket])) };
  };
  window.setInterval = () => 0;
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLElement.prototype.scrollIntoView = function () {};
  for (const file of ["./vendor/marked.js", "./vendor/purify.min.js", "./ui.js"]) window.eval(read(file));
  await new Promise((resolve) => setTimeout(resolve, 0));
  document.querySelector('[data-t="TICKET-1"]').click();
  assert.equal(document.querySelector('[data-tab="0"]'), null);
  assert.equal(document.querySelector('[data-approve="ticket"]'), null);
  const preview = document.querySelector(".markdown");
  assert.equal(preview.querySelector("h1").textContent, "Heading");
  assert.equal(preview.querySelector("strong").textContent, "bold");
  assert.equal(preview.querySelector("img, script, svg, button, input"), null);
  assert.equal(preview.querySelector("[onerror], [href^='javascript:'], [data-t], [data-approve], [id]"), null);
  assert.match(preview.textContent, /alt/);
  preview.querySelector("span").click();
  assert.equal(requests.some((request) => request.method === "POST"), false);
  document.querySelector('[data-doc-view="ticket"]').click();
  assert.ok(document.querySelector('[data-doc="ticket"][data-line="1"]'));
  document.querySelector('[data-doc-view="ticket"]').click();
  document.querySelector('[data-tab="1"]').click();
  assert.equal(document.querySelector(".markdown h1").textContent, "Product plan");
  assert.equal(document.querySelector(".markdown strong").textContent, "Goal");
  document.querySelector('[data-tab="2"]').click();
  assert.equal(document.querySelector(".markdown h1").textContent, "Requirements");
  assert.equal(document.querySelector(".markdown li").textContent, "Requirement");
  document.querySelector('[data-doc-view="req"]').click();
  assert.ok(document.querySelector('[data-doc="req"][data-line="1"]'));
  assert.match(document.querySelector("#thread-thread1").textContent, /A comment/);
  const input = document.querySelector("#general-comment");
  input.value = "Please clarify the requirements";
  input.dispatchEvent(new window.Event("input", { bubbles: true }));
  document.querySelector('[data-tab="-1"]').click();
  assert.equal(document.querySelector("#general-comment").value, "");
  document.querySelector('[data-tab="2"]').click();
  assert.equal(document.querySelector("#general-comment").value, "Please clarify the requirements");
  document.querySelector("#send-comment").click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(requests.find(r=>r.method==="POST").body, {ticket:"TICKET-1",phase:"docs",target:"req|general",body:"Please clarify the requirements"});
  assert.equal(document.querySelector("#general-comment").value, "");
  assert.match(document.querySelector("#drawer-thread-new-thread").textContent, /Please clarify/);
  const reply = document.querySelector("#drawer-thread-thread1 [data-reply]");
  reply.value = "Updated";
  reply.dispatchEvent(new window.Event("input", { bubbles: true }));
  document.querySelector("#drawer-thread-thread1 [data-send-reply]").click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(requests.filter(r=>r.method==="POST").at(-1).body.threadId, "thread1");
  assert.match(document.querySelector("#drawer-thread-thread1").textContent, /Updated/);
  document.querySelector('[data-view="inbox"]').click();
  document.querySelector('[data-inbox-focus="thread-thread1"]').click();
  assert.ok(document.querySelector('[data-doc="req"][data-line="1"]'));
  assert.match(document.querySelector("#thread-thread1").textContent, /A comment/);
  document.querySelector('[data-doc="req"][data-line="1"]').click();
  const lineInput = document.querySelector("[data-active-comment]");
  lineInput.value = "Line feedback";
  lineInput.dispatchEvent(new window.Event("input", {bubbles:true}));
  document.querySelector("[data-send-inline]").click();
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.deepEqual(requests.filter(r=>r.method==="POST").at(-1).body,{ticket:"TICKET-1",phase:"docs",target:"req|L1",anchor:"# Requirements",body:"Line feedback"});
  ticket.slices.push({id:"S1",threads:[],votes:[],review:{fingerprint:null},diff:"",dirty:false});
  await window.eval("poll()");
  document.querySelector('[data-tab="4"]').click();
  const codeInput = document.querySelector("#general-comment");
  codeInput.value = "Review this slice";
  codeInput.dispatchEvent(new window.Event("input", {bubbles:true}));
  failComments = true;
  document.querySelector("#send-comment").click();
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(document.querySelector("#general-comment").value, "Review this slice");
  assert.match(document.querySelector("#modal-error").textContent, /could not be saved/);
  failComments = false;
  document.querySelector("#general-comment").dispatchEvent(new window.KeyboardEvent("keydown",{key:"Enter",ctrlKey:true,bubbles:true}));
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.deepEqual(requests.filter(r=>r.method==="POST").at(-1).body,{ticket:"TICKET-1",sliceId:"S1",phase:"code",target:"slice",body:"Review this slice"});
  assert.equal(document.querySelector("#general-comment").value, "");
  document.querySelector('[data-tab="-1"]').click();
  assert.match(document.querySelector("#drawer-thread-code-thread").textContent, /Review this slice/);
  const codeReply = document.querySelector("#drawer-thread-code-thread [data-reply]");
  codeReply.value = "Clarified";
  codeReply.dispatchEvent(new window.Event("input", { bubbles: true }));
  document.querySelector("#drawer-thread-code-thread [data-send-reply]").click();
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.deepEqual(requests.filter(r=>r.method==="POST").at(-1).body,{ticket:"TICKET-1",sliceId:"S1",phase:"code",threadId:"code-thread",body:"Clarified"});
  const message = document.querySelector("#general-comment");
  message.value = "Please explain the plan";
  message.dispatchEvent(new window.Event("input", { bubbles: true }));
  document.querySelector("#send-comment").click();
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.deepEqual(requests.filter(r=>r.method==="POST").at(-1).body,{ticket:"TICKET-1",phase:"docs",target:"work|general",body:"Please explain the plan"});
});

test("context is visible and supports existing and new line comments", { skip: !supportsDomTest }, async (t) => {
  const { JSDOM } = await import("jsdom");
  const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
  const dom = new JSDOM(read("./ui.html"), { url: "http://localhost/", runScripts: "outside-only" });
  t.after(() => dom.window.close());
  const { window } = dom, { document } = window;
  const ticket = {
    id: "TICKET-1", board: { status: "todo" }, slices: [], votes: [], checklist: [],
    artifacts: { ticket: { content: "# Brief" }, prd: {}, requirements: {}, tickets: {} },
    docsReview: {}, docs: { context: "# Context\nOriginal context" },
    threads: [{ id: "context-thread", target: "ctx|L2", anchor: "Original context", status: "open",
      messages: [{ role: "human", author: "Reviewer", body: "Existing feedback", at: "today" }] }],
  };
  const writes = [];
  window.fetch = async (path, options) => {
    if (options?.method === "POST") {
      const body = JSON.parse(options.body);
      writes.push(body);
      ticket.threads.push({ id: "new-context-thread", target: body.target, anchor: body.anchor, status: "open",
        messages: [{ role: "human", author: "Reviewer", body: body.body, at: "today" }] });
    }
    return { ok: true, json: async () => JSON.parse(JSON.stringify([ticket])) };
  };
  window.setInterval = () => 0;
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  for (const file of ["./vendor/marked.js", "./vendor/purify.min.js", "./ui.js"]) window.eval(read(file));
  const wait = () => new Promise(resolve => setTimeout(resolve, 0));
  await wait();
  document.querySelector('[data-t="TICKET-1"]').click();
  assert.match(document.querySelector("#content").textContent, /Original context/);
  document.querySelector('[data-doc-view="ctx"]').click();
  assert.match(document.querySelector("#thread-context-thread").textContent, /Existing feedback/);
  document.querySelector('[data-doc="ctx"][data-line="2"]').click();
  const input = document.querySelector("[data-active-comment]");
  input.value = "New context feedback";
  input.dispatchEvent(new window.Event("input", { bubbles: true }));
  document.querySelector('[data-send-inline="document"]').click();
  await wait();
  assert.deepEqual(writes.at(-1), { ticket: "TICKET-1", phase: "docs", target: "ctx|L2",
    anchor: "Original context", body: "New context feedback" });
  assert.match(document.querySelector("#thread-new-context-thread").textContent, /New context feedback/);
});

test("leaving a keyboard-selected card cancels the move and resumes board updates", { skip: !supportsDomTest }, async (t) => {
  const { JSDOM } = await import("jsdom");
  const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
  const dom = new JSDOM(read("./ui.html"), { url: "http://localhost/", runScripts: "outside-only" });
  t.after(() => dom.window.close());
  const { window } = dom, { document } = window;
  const item = (id) => ({ id, board: { status: "todo" }, slices: [], threads: [], votes: [], docsReview: {}, docs: {},
    artifacts: { ticket: { content: id }, prd: {}, requirements: {}, tickets: {} } });
  const tickets = [item("FIRST"), item("SECOND")], writes = [];
  window.fetch = async (path, options) => {
    if (options?.method === "POST") writes.push(path);
    return { ok: true, json: async () => JSON.parse(JSON.stringify(tickets)) };
  };
  let tick;
  window.setInterval = (callback) => { tick = callback; return 0; };
  for (const file of ["./vendor/marked.js", "./vendor/purify.min.js", "./ui.js"]) window.eval(read(file));
  const wait = () => new Promise(resolve => setTimeout(resolve, 0));
  await wait();
  const first = document.querySelector('[data-card="FIRST"]');
  first.focus();
  first.dispatchEvent(new window.KeyboardEvent("keydown", { key: " ", bubbles: true }));
  tickets[0].artifacts.ticket.content = "Updated brief";
  await tick();
  assert.doesNotMatch(document.querySelector('[data-card="FIRST"]').textContent, /Updated brief/);
  document.querySelector('[data-card="SECOND"]').focus();
  await wait();
  await tick();
  assert.match(document.querySelector('[data-card="FIRST"]').textContent, /Updated brief/);
  const second = document.querySelector('[data-card="SECOND"]');
  second.focus();
  second.dispatchEvent(new window.KeyboardEvent("keydown", { key: " ", bubbles: true }));
  assert.match(document.querySelector("#board-status").textContent, /Card selected/);
  second.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  assert.match(document.querySelector("#board-status").textContent, /Move cancelled/);
  assert.deepEqual(writes, []);
  await wait();
});

test("a board update does not interrupt opening a card with the pointer", { skip: !supportsDomTest }, async (t) => {
  const { JSDOM } = await import("jsdom");
  const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
  const dom = new JSDOM(read("./ui.html"), { url: "http://localhost/", runScripts: "outside-only" });
  t.after(() => dom.window.close());
  const { window } = dom, { document } = window;
  const item = (id) => ({ id, board: { status: "todo" }, slices: [], threads: [], votes: [], docsReview: {}, docs: {},
    artifacts: { ticket: { content: id }, prd: {}, requirements: {}, tickets: {} } });
  const tickets = [item("FIRST"), item("SECOND")];
  window.fetch = async () => ({ ok: true, json: async () => JSON.parse(JSON.stringify(tickets)) });
  window.setInterval = () => 0;
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  const wait = () => new Promise(resolve => setTimeout(resolve, 0));
  for (const file of ["./vendor/marked.js", "./vendor/purify.min.js", "./ui.js"]) window.eval(read(file));
  await wait();
  const first = document.querySelector('[data-card="FIRST"]');
  first.focus();
  first.dispatchEvent(new window.KeyboardEvent("keydown", { key: " ", bubbles: true }));
  tickets[0].artifacts.ticket.content = "Updated brief";
  const target = document.querySelector('[data-t="SECOND"]');
  target.dispatchEvent(new window.MouseEvent("pointerdown", { bubbles: true }));
  const connection = document.querySelector("#connection").textContent;
  target.focus();
  await wait();
  await window.eval("poll()");
  assert.equal(target.isConnected, true);
  assert.equal(document.querySelector("#connection").textContent, connection);
  target.dispatchEvent(new window.MouseEvent("pointerup", { bubbles: true }));
  target.click();
  await wait();
  assert.equal(document.querySelector("#detail").open, true);
  assert.match(document.querySelector("#modal-title").textContent, /SECOND/);
  assert.match(document.querySelector('[data-card="FIRST"]').textContent, /Updated brief/);
});

test("board opens and writes duplicate ticket IDs in the selected workspace", { skip: !supportsDomTest }, async (t) => {
  const { JSDOM } = await import("jsdom");
  const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
  const dom = new JSDOM(read("./ui.html"), { url: "http://localhost/", runScripts: "outside-only" });
  t.after(() => dom.window.close());
  const { window } = dom, { document } = window;
  const artifact = { content: "Work", fingerprint: null, approved: false };
  const ticket = { id: "SAME", board: { status: "todo" }, slices: [], threads: [], votes: [],
    artifacts: { ticket: artifact, prd: {}, requirements: {}, tickets: {} }, docsReview: {}, docs: {} };
  const tickets = [{ ...ticket, workspace: "C:\\one" }, { ...ticket, workspace: "C:\\two" }];
  const writes = [];
  window.fetch = async (path, options) => {
    if (options?.method === "POST") writes.push(JSON.parse(options.body));
    return { ok: true, json: async () => JSON.parse(JSON.stringify(tickets)) };
  };
  window.setInterval = () => 0;
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  for (const file of ["./vendor/marked.js", "./vendor/purify.min.js", "./ui.js"]) window.eval(read(file));
  await new Promise((resolve) => setTimeout(resolve, 0));
  const cards = [...document.querySelectorAll(".card-open")];
  assert.equal(cards.length, 2);
  cards.find((card) => card.textContent.includes("two")).click();
  document.querySelector("#general-comment").value = "Feedback";
  document.querySelector("#send-comment").click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(writes[0].workspace, "C:\\two");
  assert.equal(writes[0].ticket, "SAME");
});

test("navigation URLs restore workspace, ticket, and tab across reload and history", { skip: !supportsDomTest }, async (t) => {
  const { JSDOM } = await import("jsdom");
  const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
  const artifact = { content: "# Plan", fingerprint: null, approved: false };
  const tickets = ["C:\\one", "C:\\two"].map(workspace => ({
    id: "SAME", workspace, board: { status: "todo" }, slices: [], threads: [], votes: [],
    artifacts: { ticket: artifact, prd: artifact, requirements: artifact, tickets: {} },
    docsReview: {}, docs: {},
  }));
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));
  async function start(url) {
    const dom = new JSDOM(read("./ui.html"), { url, runScripts: "outside-only" });
    t.after(() => dom.window.close());
    const { window } = dom;
    window.fetch = async () => ({ ok: true, json: async () => JSON.parse(JSON.stringify(tickets)) });
    window.setInterval = () => 0;
    window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    window.HTMLDialogElement.prototype.close = function () {
      this.open = false;
      window.setTimeout(() => this.dispatchEvent(new window.Event("close")), 0);
    };
    for (const file of ["./vendor/marked.js", "./vendor/purify.min.js", "./ui.js"]) window.eval(read(file));
    await settle();
    return window;
  }
  const window = await start("http://localhost/");
  const { document } = window;
  document.querySelector('[data-view="inbox"]').click();
  assert.equal(new URL(window.location.href).searchParams.get("view"), "inbox");
  document.querySelector('[data-view="board"]').click();
  [...document.querySelectorAll(".card-open")].find(card => card.textContent.includes("two")).click();
  assert.equal(new URL(window.location.href).searchParams.get("workspace"), "C:\\two");
  assert.equal(new URL(window.location.href).searchParams.get("ticket"), "SAME");
  document.querySelector('[data-tab="1"]').click();
  assert.equal(new URL(window.location.href).searchParams.get("tab"), "prd");
  const reloaded = await start(window.location.href);
  assert.equal(reloaded.document.querySelector("#detail").open, true);
  assert.match(reloaded.document.querySelector("#modal-title").textContent, /two/);
  assert.equal(reloaded.document.querySelector('[data-tab="1"]').classList.contains("on"), true);

  async function travel(direction) {
    await new Promise(resolve => {
      window.addEventListener("popstate", resolve, { once: true });
      window.history[direction]();
    });
    await settle();
  }
  await travel("back");
  assert.equal(document.querySelector('[data-tab="-1"]').classList.contains("on"), true);
  await travel("back");
  assert.equal(document.querySelector("#detail").open, false);
  await travel("forward");
  assert.equal(document.querySelector("#detail").open, true);
  assert.match(document.querySelector("#modal-title").textContent, /two/);
  await travel("forward");
  assert.equal(document.querySelector('[data-tab="1"]').classList.contains("on"), true);
  document.querySelector("#close").click();
  await settle();
  assert.equal(new URL(window.location.href).searchParams.has("ticket"), false);
  assert.match(document.activeElement.textContent, /two/);
  await travel("back");
  assert.equal(document.querySelector("#detail").open, true);
  assert.equal(document.querySelector('[data-tab="1"]').classList.contains("on"), true);

  const missing = await start("http://localhost/?workspace=C%3A%5Cmissing&ticket=SAME&tab=prd");
  assert.equal(missing.document.querySelector("#detail").open, false);
  assert.equal(missing.document.querySelectorAll(".card-open").length, 2);
});

test("changed files start expanded and only reviewed marking collapses them", { skip: !supportsDomTest }, async (t) => {
  const { JSDOM } = await import("jsdom");
  const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
  const dom = new JSDOM(read("./ui.html"), { url: "http://localhost/", runScripts: "outside-only" });
  t.after(() => dom.window.close());
  const { window } = dom, { document } = window;
  window.TextEncoder = TextEncoder;
  Object.defineProperty(window.crypto, "subtle", { value: webcrypto.subtle });
  window.setInterval = () => 0;
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLElement.prototype.scrollIntoView = function () {};
  const artifact = { content: "Ticket", fingerprint: null, approved: false };
  const slice = { id: "S1", title: "Changes", intent: "Change a file", threads: [], votes: [], review: {fingerprint:"review-fingerprint"}, dirty: false,
    repo:"repo", branch:"feature", base:"main", ship:{remote:"https://example.invalid/repo.git",candidateFingerprint:"ship-fingerprint",approved:false,draft:{title:"Example PR",body:"## Summary\n\n**Description**",draft:true}},
    diff: "diff --git a/src.txt b/src.txt\n@@ -1 +1 @@\n-old\n+new\n" +
      "diff --git a/package-lock.json b/package-lock.json\n@@ -1 +1 @@\n-old\n+generated\n" };
  const ticket = { id: "TICKET-1", board: { status: "review" }, slices: [slice], threads: [], votes: [],
    artifacts: { ticket: artifact, prd: {}, requirements: {}, tickets: {} }, docsReview: {}, docs: {}, checklist: [], slicePlan: [] };
  const proposed = { ...ticket, id:"DRAFT-1", board:{status:"proposed"}, proposal:{title:"Draft",parent:"TICKET-1"}, slices:[], threads:[] };
  const moves = [], shipRequests = [];
  window.fetch = async (path,options) => {
    if(path==="/api/board"&&options?.method==="POST"){
      const body=JSON.parse(options.body);moves.push(body);ticket.board.status=body.status;
    }
    if(path==="/api/approve-and-ship"&&options?.method==="POST")shipRequests.push(JSON.parse(options.body));
    return { ok: true, json: async () => JSON.parse(JSON.stringify([ticket,proposed])) };
  };
  for (const file of ["./vendor/marked.js", "./vendor/purify.min.js", "./ui.js"]) window.eval(read(file));
  const wait = () => new Promise(resolve => setTimeout(resolve, 30));
  await wait();
  document.querySelector("#theme").click();
  assert.equal(document.documentElement.dataset.theme, "dark");
  assert.equal(document.querySelector("#theme").getAttribute("aria-label"), "Switch to light mode");
  assert.equal(window.localStorage.getItem("landscape.theme"), "dark");
  document.querySelector("#theme").click();
  const search = document.querySelector("#board-search");
  search.value = "missing";
  search.dispatchEvent(new window.Event("input", { bubbles: true }));
  assert.equal(document.querySelector('[data-t="TICKET-1"]'), null);
  search.value = "ticket";
  search.dispatchEvent(new window.Event("input", { bubbles: true }));
  assert.ok(document.querySelector('[data-t="TICKET-1"]'));
  assert.equal(document.querySelector('[data-t="DRAFT-1"]'), null);
  assert.equal(document.querySelector('[data-column="proposed"]'), null);
  assert.equal(document.querySelector('[data-move]'), null);
  assert.equal(document.querySelector('[data-conversation]'), null);
  const card = document.querySelector('[data-card="TICKET-1"]');
  for(const key of [" ","ArrowLeft","Enter"])card.dispatchEvent(new window.KeyboardEvent("keydown",{key,bubbles:true}));
  await wait();
  assert.deepEqual(moves[0],{ticket:"TICKET-1",status:"in-progress",expected:"review"});
  document.querySelector('[data-t="TICKET-1"]').click();
  assert.match(document.querySelector("#content").textContent, /Change a file/);
  assert.equal(document.querySelector(".overview-actions"), null);
  document.querySelector('[data-tab="4"]').click();
  await wait();
  assert.equal(document.querySelector("#sel"), null);
  assert.equal(document.querySelector("#ok"), null);
  assert.equal(document.querySelector("#approve-ship").textContent, "Approve and push PR");
  assert.match(document.querySelector(".ship-review").textContent, /example\.invalid\/repo\.git/);
  assert.equal(document.querySelector(".ship-review h4").textContent, "Example PR");
  assert.equal(document.querySelector(".ship-review strong").textContent, "Description");
  document.querySelector("#approve-ship").click();
  await wait();
  assert.deepEqual(shipRequests[0],{ticket:"TICKET-1",sliceId:"S1",phase:"code",reviewFingerprint:"review-fingerprint",shipFingerprint:"ship-fingerprint"});
  const shown = () => Array.from(document.querySelectorAll(".diff-body"), (body) => !body.hidden);
  const pressed = () => document.querySelector('[data-review-file="0"]').getAttribute("aria-pressed");
  const mark = () => document.querySelector('[data-review-file="0"]').click();
  assert.deepEqual(shown(), [true, true]);
  assert.equal(document.querySelector(".file-diffs details, .file-diffs summary"), null);
  mark();
  assert.deepEqual(shown(), [false, true]);
  await wait();
  assert.equal(pressed(), "true");
  mark();
  assert.deepEqual(shown(), [true, true]);
  await wait();
  assert.equal(pressed(), "false");
  mark();
  await wait();
  assert.match(document.querySelector("#review-progress").textContent, /1 of 2/);
  const filter = document.querySelector("#file-filter");
  filter.value = "unreviewed";
  filter.dispatchEvent(new window.Event("change", { bubbles: true }));
  assert.equal(document.querySelector("#diff-file-0").hidden, true);
  assert.equal(document.querySelector("#diff-file-1").hidden, false);
  filter.value = "all";
  filter.dispatchEvent(new window.Event("change", { bubbles: true }));
  window.eval("renderContent()");
  // A reviewed file stays collapsed on a new render, before the asynchronous check ends.
  assert.deepEqual(shown(), [false, true]);
  assert.equal(pressed(), "true");
  await wait();
  document.querySelector('[data-jump-file="0"]').click();
  assert.deepEqual(shown(), [false, true]);
  slice.diff = slice.diff.replace("diff --git a/src.txt b/src.txt\n", "diff --git a/src.txt b/src.txt\nindex 1111111..2222222 100644\n");
  await window.eval("poll()");
  await wait();
  assert.equal(pressed(), "false");
  assert.deepEqual(shown(), [true, true]);
  mark();
  await wait();
  slice.diff = slice.diff.replace("+new", "+changed again");
  await window.eval("poll()");
  await wait();
  assert.equal(pressed(), "false");
  assert.deepEqual(shown(), [true, true]);
  slice.dirty = true;
  slice.review = { fingerprint: null, blocker: "Commit changes before approving the review." };
  await window.eval("poll()");
  await wait();
  assert.match(document.querySelector("#content .notice").textContent, /uncommitted changes/);
  assert.equal(document.querySelector("#approve-ship").disabled, true);
});

test("board indicators and pending writes reflect server outcomes", { skip: !supportsDomTest }, async (t) => {
  const { JSDOM } = await import("jsdom");
  const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
  const dom = new JSDOM(read("./ui.html"), { url: "http://localhost/", runScripts: "outside-only" });
  t.after(() => dom.window.close());
  const { window } = dom, { document } = window;
  window.TextEncoder = TextEncoder;
  Object.defineProperty(window.crypto, "subtle", { value: webcrypto.subtle });
  window.setInterval = () => 0;
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLElement.prototype.scrollIntoView = function () {};
  const slice = { id:"S1", threads:[], votes:[], review:{fingerprint:"review",approved:false}, ship:{candidateFingerprint:"ship"}, dirty:false,
    diff:"diff --git a/a.txt b/a.txt\n@@ -1 +1 @@\n-old\n+new\n" };
  const ticket = { id:"TICKET-1", board:{status:"review"}, slices:[slice], threads:[], votes:[],
    artifacts:{ticket:{content:"Ticket"},prd:{},requirements:{},tickets:{}}, docsReview:{}, docs:{}, checklist:[{item:"Untagged check",status:"PASS"}] };
  const writes = [];
  window.fetch = (path,options) => {
    if(options?.method==="POST")return new Promise(resolve=>writes.push({path,body:JSON.parse(options.body),resolve}));
    return Promise.resolve({ok:true,json:async()=>JSON.parse(JSON.stringify([ticket]))});
  };
  for(const file of ["./vendor/marked.js","./vendor/purify.min.js","./ui.js"])window.eval(read(file));
  const wait=()=>new Promise(resolve=>setTimeout(resolve,20));
  await wait();
  assert.match(document.querySelector('[data-card="TICKET-1"]').textContent,/Review needed/);
  const card=document.querySelector('[data-card="TICKET-1"]');
  for(const key of [" ","ArrowLeft","Enter"])card.dispatchEvent(new window.KeyboardEvent("keydown",{key,bubbles:true}));
  assert.match(document.querySelector('[data-card="TICKET-1"]').textContent,/Moving to In progress/);
  assert.equal(document.querySelector('[data-card="TICKET-1"]').getAttribute("aria-busy"),"true");
  ticket.board.status="in-progress";
  writes[0].resolve({ok:true});
  await wait();
  assert.equal(document.querySelector('[data-card="TICKET-1"]').getAttribute("aria-busy"),null);
  ticket.board={status:"blocked",reason:"Repository checks are not configured."};
  await window.eval("poll()");
  assert.match(document.querySelector('[data-card="TICKET-1"]').textContent,/Blocked/);
  assert.match(document.querySelector('[data-card="TICKET-1"]').textContent,/Repository checks are not configured/);
  document.querySelector('[data-t="TICKET-1"]').click();
  assert.match(document.querySelector(".overview-status").textContent,/Repository checks are not configured/);
  assert.match(document.querySelector("#content").textContent,/Untagged check/);
  ticket.board={status:"done"};
  await window.eval("poll()");
  document.querySelector('[data-tab="4"]').click();
  assert.equal(document.querySelector("#approve-ship").disabled,true);
  // Cleanup removes the worktree of shipped work, so Done must not ask for a commit or an approval.
  const beforeCleanup={review:slice.review,ship:slice.ship,dirty:slice.dirty};
  Object.assign(slice,{review:{blocker:"Commit changes before approving the review."},ship:{blocker:"Commit changes before approving a push."},dirty:true});
  await window.eval("poll()");
  assert.doesNotMatch(document.querySelector('[data-card="TICKET-1"]').textContent,/No approval recorded/);
  document.querySelector('[data-tab="4"]').click();
  assert.equal(document.querySelector("#approve-ship").disabled,true);
  assert.equal(document.querySelector(".ship-actions span").textContent,"No action needed");
  assert.doesNotMatch(document.body.textContent,/Commit (them|changes)|not approved/i);
  document.querySelector('[data-tab="-1"]').click();
  assert.match(document.querySelector(".overview-status").textContent,/No action needed/);
  assert.doesNotMatch(document.body.textContent,/Commit (them|changes)/);
  Object.assign(slice,beforeCleanup);
  ticket.board={status:"in-progress"};
  await window.eval("poll()");
  document.querySelector('[data-tab="4"]').click();
  document.querySelector("#approve-ship").click();
  assert.equal(document.querySelector("#approve-ship").textContent,"Saving approval…");
  assert.equal(document.querySelector("#approve-ship").disabled,true);
  assert.equal(document.querySelector("#rc").disabled,true);
  window.eval("renderContent()");
  assert.equal(document.querySelector("#approve-ship").disabled,true);
  document.querySelector("#approve-ship").click();
  assert.equal(writes.length,2);
  writes[1].resolve({ok:false,text:async()=>"Review changed"});
  await wait();
  assert.match(document.querySelector("#modal-error").textContent,/Review changed/);
  assert.equal(document.querySelector("#approve-ship").disabled,false);
  document.querySelector("#approve-ship").click();
  slice.review.approved=true;
  slice.ship.fingerprint="ship";
  slice.ship.approved=true;
  writes[2].resolve({ok:true});
  await wait();
  assert.match(document.querySelector("#modal-status").textContent,/Saved/);
  assert.match(document.querySelector('[data-card="TICKET-1"]').textContent,/Push approved/);
  ticket.threads.push({id:"T1",target:"work|general",status:"open",messages:[{role:"agent",author:"agent",body:"Please reply",at:"now"}]});
  await window.eval("poll()");
  assert.match(document.querySelector('[data-card="TICKET-1"]').textContent,/Push approved/);
  assert.match(document.querySelector('[data-card="TICKET-1"]').textContent,/Agent replied/);
  const input=document.querySelector("#general-comment");
  input.value="Question";
  input.dispatchEvent(new window.Event("input",{bubbles:true}));
  for(let i=0;i<2;i++)input.dispatchEvent(new window.KeyboardEvent("keydown",{key:"Enter",ctrlKey:true,bubbles:true}));
  assert.equal(writes.length,4);
  assert.equal(document.querySelector("#send-comment").textContent,"Posting…");
  writes[3].resolve({ok:false,text:async()=>"Please retry"});
  await wait();
  assert.equal(document.querySelector("#general-comment").value,"Question");
  assert.equal(document.querySelector("#send-comment").disabled,false);
  ticket.board.status="todo";slice.review={};slice.ship={};
  await window.eval("poll()");
  assert.match(document.querySelector('[data-card="TICKET-1"]').textContent,/Review not ready/);
  await wait();
});

test("inbox and cards request only possible review approvals", { skip: !supportsDomTest }, async (t) => {
  const { JSDOM } = await import("jsdom");
  const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
  const dom = new JSDOM(read("./ui.html"), { url: "http://localhost/", runScripts: "outside-only" });
  t.after(() => dom.window.close());
  const { window } = dom, { document } = window;
  const item = (id, status, ship) => ({ id, board: { status }, threads: [], votes: [], docsReview: {}, docs: {}, checklist: [],
    artifacts: { ticket: { content: id }, prd: {}, requirements: {}, tickets: {} },
    slices: [{ id: "S1", threads: [], votes: [], diff: "", dirty: false, review: { fingerprint: "review", approved: false }, ship }] });
  const tickets = [
    item("NO-DRAFT", "review", { blocker: "Prepare a pull request draft." }),
    item("EARLY", "in-progress", { blocker: "Move the work item to Review before approving a push." }),
    item("READY", "review", { candidateFingerprint: "ship" }),
  ];
  window.fetch = async () => ({ ok: true, json: async () => JSON.parse(JSON.stringify(tickets)) });
  window.setInterval = () => 0;
  for (const file of ["./vendor/marked.js", "./vendor/purify.min.js", "./ui.js"]) window.eval(read(file));
  await new Promise((resolve) => setTimeout(resolve, 0));
  const card = (id) => document.querySelector(`[data-card="${id}"]`).textContent;
  assert.match(card("NO-DRAFT"), /Review blocked/);
  assert.match(card("EARLY"), /Review not ready/);
  assert.match(card("READY"), /Review needed/);
  assert.deepEqual([...document.querySelectorAll("[data-inbox-ticket]")].map((button) => button.dataset.inboxTicket), ["READY"]);
});

test("an invalid slice plan does not hide other work items", (t) => {
  const root = mkdtempSync(join(tmpdir(), "landscape-slice-plan-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const id of ["BROKEN", "VALID"]) mkdirSync(join(root, ".landscape", id), { recursive: true });
  writeFileSync(join(root, ".landscape", "BROKEN", "slices.json"), JSON.stringify([{ id: "S1" }, { id: "S2" }]));
  const moduleUrl = new URL("./approvals.mjs", import.meta.url).href;
  const list = spawnSync(process.execPath, ["--input-type=module", "-e",
    `import { state } from ${JSON.stringify(moduleUrl)}; console.log(JSON.stringify(state()));`,
  ], { cwd: root, encoding: "utf8" });
  assert.equal(list.status, 0, list.stderr);
  const [broken, valid] = JSON.parse(list.stdout);
  assert.equal(broken.id, "BROKEN");
  assert.match(broken.board.error, /at most one slice/);
  assert.deepEqual(broken.slices, []);
  assert.equal(valid.id, "VALID");
  assert.equal(valid.board.error, undefined);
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
    "checklist.json": JSON.stringify([{ sliceId: "S1", item: "Verify", status: "done" }]),
    "slices.json": JSON.stringify([{ id: "S1", repo: "repo", branch: "feature", base: "main" }]),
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
  git("remote", "add", "origin", "https://example.invalid/repo.git");
  writeFileSync(join(repo, "file.txt"), "base\n");
  git("add", "file.txt"); git("commit", "-m", "base");
  git("switch", "-c", "feature");
  writeFileSync(join(repo, "file.txt"), "change\n");
  git("commit", "-am", "change");

  const cli = (...args) => spawnSync(process.execPath, [fileURLToPath(new URL("./approvals.mjs", import.meta.url)), ...args], { cwd: root, encoding: "utf8" });
  const slicePlan = readFileSync(join(ticket, "slices.json"), "utf8");
  writeFileSync(join(ticket, "slices.json"), JSON.stringify([{ id: "S1" }, { id: "S2" }]));
  const invalidPlan = cli("state", "TICKET-1");
  assert.notEqual(invalidPlan.status, 0);
  assert.match(invalidPlan.stderr, /at most one slice/);
  writeFileSync(join(ticket, "slices.json"), slicePlan);
  const initial = JSON.parse(cli("state", "TICKET-1").stdout);
  assert.equal(cli("artifact", "TICKET-1", "ticket", "PASS", initial.artifacts.ticket.fingerprint).status, 0);

  const server = spawn(bunPath(), [fileURLToPath(new URL("./ui.ts", import.meta.url))], {
    cwd: root,
    env: { ...process.env, LANDSCAPE_UI_PORT: "0", LANDSCAPE_WORKSPACES_DIR: join(root, "workspaces") },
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
  assert.equal((await (await fetch(`${base}/api/info`)).json()).workspace, root);
  for (const [path, contentType] of [["/", "text/html"], ["/ui.css", "text/css"], ["/ui.js", "text/javascript"], ["/vendor/marked.js", "text/javascript"], ["/vendor/purify.min.js", "text/javascript"]]) {
    const asset = await fetch(`${base}${path}`);
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get("content-type"), new RegExp(contentType));
    if (path === "/") {
      const html = await asset.text();
      assert.match(html, /\/vendor\/marked\.js[\s\S]*\/vendor\/purify\.min\.js[\s\S]*\/ui\.js/);
    }
  }
  const response = await fetch(`${base}/api/state`);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).map((ticket) => ticket.id).sort(), ["TICKET-1", "TICKET-1-P1", "TICKET-1-P2", "TICKET-2"]);
  const state = async (id = "TICKET-1") => (await (await fetch(`${base}/api/state`)).json()).find((ticket) => ticket.id === id);
  assert.deepEqual((await state()).slices[0].commits.map((commit) => commit.subject), ["change"]);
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
  assert.equal(cli("board", "TICKET-1", "blocked", "review", "Repository checks are missing.").status, 0);
  assert.equal((await state()).board.status, "blocked");
  assert.equal((await state()).board.reason, "Repository checks are missing.");
  assert.notEqual(cli("ready", "TICKET-1", "prd").status, 0);
  assert.equal((await post("/api/review", { phase: "docs", vote: "FAIL" })).status, 200);
  assert.equal((await state()).board.status, "blocked");
  assert.equal((await post("/api/board", { status: "review", expected: "blocked" })).status, 200);
  assert.equal((await state()).board.reason, undefined);
  assert.equal((await post("/api/review", { phase: "docs", vote: "FAIL" })).status, 200);
  assert.equal((await state()).board.status, "in-progress");
  assert.notEqual(cli("ready", "TICKET-1", "S1").status, 0);
  assert.equal(cli("ready", "TICKET-1", "prd").status, 0);
  assert.equal((await state()).board.status, "review");
  assert.equal(cli("artifact", "TICKET-1", "prd", "FAIL", "-").status, 0);
  assert.equal((await state()).board.status, "in-progress");
  assert.equal((await post("/api/board", { status: "done", expected: "in-progress" })).status, 200);
  assert.equal((await post("/api/review", { phase: "docs", vote: "FAIL" })).status, 200);
  assert.equal((await state()).board.status, "done");
  assert.equal((await post("/api/board", { status: "blocked", expected: "done" })).status, 200);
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
  const prPath = join(ticket, "slices", "S1", "05-pr.json");
  const prDraft = { title: "Test change", body: "## Summary\n\nA test change.", draft: true };
  writeFileSync(prPath, JSON.stringify(prDraft));
  assert.equal((await post("/api/board", { status: "in-progress", expected: "blocked" })).status, 200);
  writeFileSync(join(ticket, "checklist.json"), JSON.stringify([{ sliceId: "S1", item: "Verify", status: "pending" }]));
  assert.notEqual(cli("ready", "TICKET-1", "S1").status, 0);
  writeFileSync(join(ticket, "checklist.json"), JSON.stringify([{ sliceId: "S1", item: "Verify", status: "done" }]));
  assert.equal(cli("ready", "TICKET-1", "S1").status, 0);
  assert.equal((await state()).board.status, "review");
  const ready = (await state()).slices[0];
  assert.equal(ready.review.approved, false);
  assert.ok(ready.ship.candidateFingerprint);
  writeFileSync(prPath, JSON.stringify({ ...prDraft, body: "Changed after display" }));
  assert.equal((await post("/api/approve-and-ship", { sliceId: "S1", reviewFingerprint: ready.review.fingerprint, shipFingerprint: ready.ship.candidateFingerprint })).status, 409);
  assert.equal((await state()).slices[0].review.approved, false);
  writeFileSync(prPath, JSON.stringify(prDraft));
  assert.equal((await post("/api/approve-and-ship", { sliceId: "S1", reviewFingerprint: ready.review.fingerprint, shipFingerprint: ready.ship.candidateFingerprint })).status, 200);
  assert.equal((await state()).slices[0].review.approved, true);
  assert.equal((await state()).slices[0].ship.approved, true);
  assert.equal((await post("/api/board", { status: "blocked", expected: "review" })).status, 200);
  assert.equal((await state()).slices[0].ship.fingerprint, null);
  assert.equal(cli("review", "TICKET-1", "code", "PASS", current.slices[0].review.fingerprint, "S1").status, 0);
  current = await state();
  assert.equal(current.docsReview.approved, true);
  assert.equal(current.slices[0].review.approved, true);
  assert.match(current.slices[0].ship.blocker, /blocked/);
  assert.equal((await post("/api/ship-approval", { sliceId: "S1", fingerprint: "invalid" })).status, 409);
  assert.equal((await post("/api/board", { status: "review", expected: "blocked" })).status, 200);
  const shipping = (await state()).slices[0].ship;
  assert.equal(shipping.approved, true);
  assert.deepEqual(shipping.draft, prDraft);
  assert.ok(shipping.fingerprint);
  assert.equal((await post("/api/ship-approval", { sliceId: "S1", fingerprint: shipping.fingerprint })).status, 200);
  assert.equal((await state()).slices[0].ship.approved, true);
  assert.equal((await post("/api/board", { status: "done", expected: "review" })).status, 200);
  assert.equal((await state()).slices[0].ship.approved, true);
  assert.equal((await post("/api/ship-approval", { sliceId: "S1", fingerprint: shipping.fingerprint })).status, 409);
  assert.equal((await post("/api/board", { status: "review", expected: "done" })).status, 200);
  git("remote", "set-url", "--push", "origin", "https://user:password@example.invalid/another.git");
  const changedRemote = (await state()).slices[0].ship;
  assert.equal(changedRemote.approved, false);
  assert.equal(changedRemote.remote, "https://example.invalid/another.git");
  git("config", "--unset", "remote.origin.pushurl");
  writeFileSync(join(repo, "file.txt"), "uncommitted\n");
  assert.equal((await state()).slices[0].ship.fingerprint, null);
  writeFileSync(join(repo, "file.txt"), "change\n");
  writeFileSync(prPath, JSON.stringify({ ...prDraft, body: "Changed body" }));
  assert.equal((await state()).slices[0].ship.approved, false);
  assert.equal((await post("/api/ship-approval", { sliceId: "S1", fingerprint: shipping.fingerprint })).status, 409);
  writeFileSync(prPath, JSON.stringify(prDraft));
  const docsThread = await post("/api/thread", { phase: "docs", target: "req|L1", anchor: "Requirements", body: "Clarify this line" });
  assert.equal(docsThread.status, 200);
  assert.equal((await state()).board.status, "in-progress");
  assert.equal((await post("/api/board", { status: "review", expected: "in-progress" })).status, 200);
  assert.equal((await post("/api/thread", { phase: "docs", threadId: (await docsThread.json()).id, resolved: true })).status, 200);
  assert.equal((await state()).board.status, "review");
  assert.equal((await state()).threads[0].anchor, "Requirements");
  const reopen = { phase: "docs", threadId: (await state()).threads[0].id, resolved: false };
  assert.equal((await post("/api/thread", reopen)).status, 200);
  assert.equal((await state()).board.status, "in-progress");
  assert.equal((await post("/api/board", { status: "review", expected: "in-progress" })).status, 200);
  assert.equal((await post("/api/thread", reopen)).status, 200);
  assert.equal((await state()).board.status, "review");
  assert.equal((await post("/api/thread", { phase: "code", sliceId: "S1", target: "file.txt:1", anchor: "+change", body: "Check this change" })).status, 200);
  assert.equal((await state()).board.status, "in-progress");
  assert.equal((await state()).slices[0].threads[0].anchor, "+change");
  assert.equal((await state()).slices[0].review.approved, false);
  assert.equal((await state()).slices[0].ship.approved, false);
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
  git("add", "file.txt");
  writeFileSync(join(repo, "file.txt"), "uncommitted change\nmore work\n");
  writeFileSync(join(repo, "new.txt"), "untracked change\n");
  const workingSlice = (await state()).slices[0];
  assert.equal(workingSlice.dirty, true);
  assert.match(workingSlice.diff, /\+uncommitted change/);
  assert.match(workingSlice.diff, /\+more work/);
  assert.deepEqual(workingSlice.untracked, ["new.txt"]);
  assert.doesNotMatch(workingSlice.diff, /\+untracked change/);
  assert.equal(workingSlice.review.fingerprint, null);
  assert.equal((await post("/api/review", { phase: "code", sliceId: "S1", vote: "PASS", fingerprint: current.slices[0].review.fingerprint })).status, 409);
  git("add", "new.txt");
  assert.match((await state()).slices[0].diff, /\+untracked change/);
  git("add", "file.txt");
  git("commit", "-m", "finish change");
  const cleanSlice = (await state()).slices[0];
  assert.equal(cleanSlice.dirty, false);
  assert.deepEqual(cleanSlice.commits.map((commit) => commit.subject), ["finish change", "change"]);
  assert.ok(cleanSlice.review.fingerprint);
  assert.equal((await post("/api/review", { phase: "code", sliceId: "S1", vote: "PASS", fingerprint: cleanSlice.review.fingerprint })).status, 200);
  assert.equal((await state()).slices[0].review.approved, true);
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

// A work item with one committed slice, a PR draft, and a running UI.
async function reviewableWork(t) {
  const root = mkdtempSync(join(tmpdir(), "landscape-feedback-"));
  const base = join(root, ".landscape", "TICKET-1"), slice = join(base, "slices", "S1"), repo = join(root, "repo");
  mkdirSync(slice, { recursive: true });
  mkdirSync(repo);
  const git = (...args) => {
    const result = spawnSync("git", ["-C", repo, "-c", "commit.gpgsign=false", "-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
  };
  git("init", "-b", "main");
  git("remote", "add", "origin", "https://example.invalid/repo.git");
  writeFileSync(join(repo, "file.txt"), "base\n");
  git("add", "file.txt"); git("commit", "-m", "base");
  git("switch", "-c", "feature");
  writeFileSync(join(repo, "file.txt"), "change\n");
  git("commit", "-am", "change");
  for (const [file, content] of Object.entries({
    "00-ticket.md": "Ticket",
    "02-prd.md": "PRD",
    "03-requirements.md": "Requirements",
    "checklist.json": JSON.stringify([{ sliceId: "S1", item: "Verify", status: "PASS" }]),
    "slices.json": JSON.stringify([{ id: "S1", repo: "repo", branch: "feature", base: "main" }]),
    "slices/S1/04-verification.md": "Verified",
    "slices/S1/05-pr.json": JSON.stringify({ title: "Test change", body: "A test change.", draft: true }),
  })) writeFileSync(join(base, file), content);
  const server = spawn(bunPath(), [fileURLToPath(new URL("./ui.ts", import.meta.url))], {
    cwd: root,
    env: { ...process.env, LANDSCAPE_UI_PORT: "0", LANDSCAPE_WORKSPACES_DIR: join(root, "workspaces") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const stopped = new Promise((resolve) => server.once("close", resolve));
  t.after(async () => {
    if (server.exitCode === null && server.signalCode === null) server.kill();
    await stopped;
    rmSync(root, { recursive: true, force: true });
  });
  const url = await new Promise((resolve, reject) => {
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
  return { base, slice, url, approvals: createApprovals(root) };
}

test("work item feedback keeps earlier code review and shipping approvals invalid", async (t) => {
  const { url, approvals } = await reviewableWork(t);
  // The synchronous approval calls block this process. A kept-alive socket can then be closed before reuse.
  const post = (body) => fetch(`${url}/api/thread`, { method: "POST", headers: { "content-type": "application/json", connection: "close" }, body: JSON.stringify({ ticket: "TICKET-1", phase: "docs", ...body }) });
  const current = () => approvals.ticketState("TICKET-1");
  const approved = () => { const [{ review, ship }] = current().slices; return { review: review.approved, ship: ship.approved }; };
  approvals.readyForReview("TICKET-1", "S1");
  for (const feedback of [{ target: "work|general" }, { target: "req|L1", anchor: "Requirements" }]) {
    const [{ review, ship }] = current().slices;
    const reuse = () => approvals.saveReviewAndShip("TICKET-1", "S1", review.fingerprint, ship.candidateFingerprint);
    reuse();
    assert.deepEqual(approved(), { review: true, ship: true });
    const response = await post({ ...feedback, body: "Please revise" });
    assert.equal(response.status, 200);
    const { id } = await response.json();
    assert.equal(current().board.status, "in-progress");
    approvals.readyForReview("TICKET-1", "S1");
    assert.equal(current().board.status, "review");
    assert.deepEqual(approved(), { review: false, ship: false }, feedback.target);
    assert.throws(reuse, /missing or changed/);
    assert.throws(() => approvals.saveShipApproval("TICKET-1", "S1", ship.candidateFingerprint), /missing or changed/);
    const setResolved = async (resolved) => assert.equal((await post({ threadId: id, resolved })).status, 200);
    // An approval given while this conversation is open must not return after Resolve and Reopen.
    const [now] = current().slices;
    approvals.saveReviewAndShip("TICKET-1", "S1", now.review.fingerprint, now.ship.candidateFingerprint);
    await setResolved(true);
    assert.deepEqual(approved(), { review: false, ship: false }, feedback.target);
    await setResolved(false);
    approvals.readyForReview("TICKET-1", "S1");
    assert.deepEqual(approved(), { review: false, ship: false }, feedback.target);
    await setResolved(true);
  }
});

test("resolved conversations stay visible and Reopen returns Review work to In progress", { skip: !supportsDomTest }, async (t) => {
  const { JSDOM } = await import("jsdom");
  const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
  const { base, slice, url, approvals } = await reviewableWork(t);
  const resolved = (id, target) => ({ id, target, status: "resolved", messages: [{ role: "human", author: "human", body: id, at: "today" }] });
  writeFileSync(join(base, "threads.json"), JSON.stringify([resolved("work", "work|general"), resolved("product", "prd|general")]));
  writeFileSync(join(slice, "threads.json"), JSON.stringify([resolved("code", "slice"), resolved("moved", "file.txt:9")]));
  approvals.readyForReview("TICKET-1", "S1");
  const dom = new JSDOM(read("./ui.html"), { url: "http://localhost/", runScripts: "outside-only" });
  t.after(() => dom.window.close());
  const { window } = dom, { document } = window;
  window.TextEncoder = TextEncoder;
  Object.defineProperty(window.crypto, "subtle", { value: webcrypto.subtle });
  window.setInterval = () => 0;
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.fetch = (path, options) => fetch(url + path, options);
  for (const file of ["./vendor/marked.js", "./vendor/purify.min.js", "./ui.js"]) window.eval(read(file));
  const until = async (condition) => {
    const deadline = Date.now() + 10_000;
    while (!condition()) {
      assert.ok(Date.now() < deadline, `Timed out: ${condition}`);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  };
  const button = (thread) => document.querySelector(`${thread} [data-res]:not([disabled])`);
  const board = () => approvals.ticketState("TICKET-1").board.status;
  await until(() => document.querySelector(".card-open"));
  document.querySelector(".card-open").click();
  for (const id of ["work", "product", "code", "moved"]) assert.equal(button(`#drawer-thread-${id}`)?.textContent, "Reopen", id);
  assert.equal(button("#content #thread-work")?.textContent, "Reopen");
  button("#content #thread-work").click();
  await until(() => button("#content #thread-work")?.textContent === "Resolve");
  assert.equal(board(), "in-progress");
  button("#drawer-thread-work").click();
  await until(() => button("#drawer-thread-work")?.textContent === "Reopen");
  approvals.readyForReview("TICKET-1", "S1");
  document.querySelector('[data-tab="4"]').click();
  assert.equal(button("#content #thread-code")?.textContent, "Reopen");
  button("#content #thread-code").click();
  await until(() => button("#content #thread-code")?.textContent === "Resolve");
  assert.equal(board(), "in-progress");
  document.querySelector('[data-tab="1"]').click();
  assert.equal(button("#content #thread-product")?.textContent, "Reopen");
});

test("global UI routes duplicate ticket IDs to their registered workspaces", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "landscape-global-"));
  const first = join(root, "first"), second = join(root, "second");
  for (const workspace of [first, second]) {
    const ticket = join(workspace, ".landscape", "SAME");
    mkdirSync(ticket, { recursive: true });
    writeFileSync(join(ticket, "00-ticket.md"), workspace);
  }
  const secondTicket = join(second, ".landscape", "SAME");
  const repo = join(second, "repo");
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
  writeFileSync(join(secondTicket, "slices.json"), JSON.stringify([{ id: "S1", repo: "repo", branch: "feature", base: "main" }]));
  writeFileSync(join(secondTicket, "checklist.json"), "[]");
  mkdirSync(join(secondTicket, "slices", "S1"), { recursive: true });
  writeFileSync(join(secondTicket, "slices", "S1", "04-verification.md"), "Verified");
  const registry = join(root, "registry");
  const env = { ...process.env, LANDSCAPE_UI_PORT: "0", LANDSCAPE_WORKSPACES_DIR: registry };
  const server = spawn(bunPath(), [fileURLToPath(new URL("./ui.ts", import.meta.url))], { cwd: first, env, stdio: ["ignore", "pipe", "pipe"] });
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
    server.once("error", reject);
  });
  const registration = spawnSync(process.execPath, [fileURLToPath(new URL("./workspaces.mjs", import.meta.url)), "register", second], { env, encoding: "utf8" });
  assert.equal(registration.status, 0, registration.stderr);
  const info = await (await fetch(`${base}/api/info`)).json();
  assert.equal(info.global, true);
  assert.equal(info.workspaces.length, 2);
  const discovery = spawnSync(process.execPath, [fileURLToPath(new URL("./workspaces.mjs", import.meta.url)), "ui"], { env, encoding: "utf8" });
  assert.equal(discovery.status, 0, discovery.stderr);
  assert.equal(discovery.stdout.trim(), base);
  const tickets = await (await fetch(`${base}/api/state`)).json();
  assert.equal(tickets.length, 2);
  assert.deepEqual(tickets.map((ticket) => ticket.id), ["SAME", "SAME"]);
  const [one, two] = [tickets.find((ticket) => ticket.workspace.endsWith("first")), tickets.find((ticket) => ticket.workspace.endsWith("second"))];
  assert.equal(one.slices.length, 0);
  assert.ok(two.slices[0].review.fingerprint);
  assert.match(two.slices[0].diff, /\+change/);
  const post = (body) => fetch(`${base}/api/board`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  assert.equal((await post({ ticket: "SAME", status: "review", expected: "todo" })).status, 400);
  assert.equal((await post({ workspace: root, ticket: "SAME", status: "review", expected: "todo" })).status, 400);
  assert.equal((await post({ workspace: two.workspace, ticket: "SAME", status: "review", expected: "todo" })).status, 200);
  const updated = await (await fetch(`${base}/api/state`)).json();
  assert.equal(updated.find((ticket) => ticket.workspace === one.workspace).board.status, "todo");
  assert.equal(updated.find((ticket) => ticket.workspace === two.workspace).board.status, "review");
  const message = await fetch(`${base}/api/thread`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ workspace: two.workspace, ticket: "SAME", phase: "docs", target: "work|general", body: "Please revise" }) });
  assert.equal(message.status, 200);
  const final = await (await fetch(`${base}/api/state`)).json();
  assert.equal(final.find((ticket) => ticket.workspace === two.workspace).board.status, "in-progress");
  assert.equal(final.find((ticket) => ticket.workspace === one.workspace).threads.length, 0);
});

test("confirmed pull request links stay in slice state and survive worktree cleanup", (t) => {
  const root = mkdtempSync(join(tmpdir(), "landscape-pr-link-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const ticket = join(root, ".landscape", "TICKET-1");
  const slice = join(ticket, "slices", "S1");
  const worktree = join(ticket, "worktrees", "repo");
  mkdirSync(slice, { recursive: true });
  mkdirSync(worktree, { recursive: true });
  const git = (...args) => {
    const result = spawnSync("git", ["-C", worktree, "-c", "commit.gpgsign=false", "-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
  };
  git("init", "-b", "main");
  git("remote", "add", "origin", "git@example.invalid:owner/repo.git");
  writeFileSync(join(worktree, "file.txt"), "base\n");
  git("add", "file.txt");
  git("commit", "-m", "base");
  git("switch", "-c", "feature");
  writeFileSync(join(worktree, "file.txt"), "change\n");
  git("commit", "-am", "change");
  writeFileSync(join(ticket, "board.json"), JSON.stringify({ status: "review" }));
  writeFileSync(join(ticket, "00-ticket.md"), "Ticket");
  writeFileSync(join(ticket, "checklist.json"), JSON.stringify([{ sliceId: "S1", item: "Verify", status: "done" }]));
  writeFileSync(join(ticket, "slices.json"), JSON.stringify([{ id: "S1", repo: "repo", branch: "feature", base: "main" }]));
  writeFileSync(join(slice, "04-verification.md"), "Verified");
  writeFileSync(join(slice, "05-pr.json"), JSON.stringify({ title: "Test change", body: "A test change.", draft: false }));
  const approvals = createApprovals(root);
  const before = approvals.ticketState("TICKET-1").slices[0];
  assert.equal(before.pullRequest, null);
  assert.ok(before.review.fingerprint);
  assert.ok(before.ship.candidateFingerprint);
  approvals.saveReview("TICKET-1", "code", "S1", "PASS", before.review.fingerprint);
  const approved = approvals.ticketState("TICKET-1").slices[0];
  approvals.saveShipApproval("TICKET-1", "S1", approved.ship.fingerprint);
  const url = "https://example.invalid/owner/repo/pull/12";
  const cli = (...args) => spawnSync(process.execPath, [fileURLToPath(new URL("./approvals.mjs", import.meta.url)), ...args], { cwd: root, encoding: "utf8" });
  assert.equal(cli("pull-request", "TICKET-1", "S1", url).status, 0, cli("pull-request", "TICKET-1", "S1", url).stderr);
  const record = join(slice, "pull-request.json");
  const recorded = readFileSync(record, "utf8");
  assert.equal(cli("pull-request", "TICKET-1", "S1", `${url}/`).status, 0);
  assert.equal(readFileSync(record, "utf8"), recorded);
  const linked = approvals.ticketState("TICKET-1").slices[0];
  assert.deepEqual(linked.pullRequest, { url });
  assert.equal(linked.review.fingerprint, before.review.fingerprint);
  assert.equal(linked.review.approved, true);
  assert.equal(linked.ship.fingerprint, approved.ship.fingerprint);
  assert.equal(linked.ship.approved, true);
  assert.deepEqual(linked.ship.draft, { title: "Test change", body: "A test change.", draft: false });
  for (const bad of [
    "javascript:alert(1)",
    "http://example.invalid/owner/repo/pull/12",
    "https://user:secret@example.invalid/owner/repo/pull/12",
    "https://example.invalid/owner/repo/pull/12#note",
    "https://evil.example/owner/repo/pull/12",
    "https://example.invalid/owner/other/pull/12",
    "https://example.invalid/owner/repo",
  ]) {
    const rejected = cli("pull-request", "TICKET-1", "S1", bad);
    assert.notEqual(rejected.status, 0, bad);
    assert.match(rejected.stderr, /unsafe or does not match/);
    assert.equal(readFileSync(record, "utf8"), recorded);
  }
  git("remote", "set-url", "origin", "https://user:token@example.invalid/owner/repo.git");
  assert.equal(cli("pull-request", "TICKET-1", "S1", url).status, 0);
  assert.equal(approvals.ticketState("TICKET-1").slices[0].pullRequest.url, url);
  assert.doesNotMatch(readFileSync(record, "utf8"), /token/);
  writeFileSync(record, JSON.stringify({ provider: "evil.example", url: "https://evil.example/owner/repo/pull/1", extra: true }));
  assert.equal(approvals.ticketState("TICKET-1").slices[0].pullRequest, null);
  writeFileSync(record, JSON.stringify({ provider: "example.invalid", url }, null, 2));
  rmSync(worktree, { recursive: true, force: true });
  assert.deepEqual(approvals.ticketState("TICKET-1").slices[0].pullRequest, { url });
  assert.match(readFileSync(join(slice, "votes", "human.json"), "utf8"), new RegExp(before.review.fingerprint));
  assert.match(readFileSync(join(slice, "ship-approval.json"), "utf8"), new RegExp(approved.ship.fingerprint));
});

test("review UI shows a safe pull request link and hides an unsafe URL", { skip: !supportsDomTest }, async (t) => {
  const { JSDOM } = await import("jsdom");
  const read = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
  const dom = new JSDOM(read("./ui.html"), { url: "http://localhost/", runScripts: "outside-only" });
  t.after(() => dom.window.close());
  const { window } = dom, { document } = window;
  window.setInterval = () => 0;
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLElement.prototype.scrollIntoView = function () {};
  const url = "https://example.invalid/owner/repo/pull/12";
  const slice = {
    id: "S1", title: "Changes", intent: "Change a file", threads: [], votes: [], dirty: false,
    repo: "repo", branch: "feature", base: "main", review: { fingerprint: "review", approved: false },
    ship: { remote: "example.invalid/repo", candidateFingerprint: "ship", approved: false, draft: { title: "Example PR", body: "Body", draft: true } },
    pullRequest: { url },
    diff: "diff --git a/file.txt b/file.txt\n@@ -1 +1 @@\n-old\n+new\n",
  };
  const ticket = {
    id: "TICKET-1", board: { status: "review" }, slices: [slice], threads: [], votes: [], checklist: [],
    artifacts: { ticket: { content: "Ticket" }, prd: {}, requirements: {}, tickets: {} }, docsReview: {}, docs: {},
  };
  window.fetch = async () => ({ ok: true, json: async () => JSON.parse(JSON.stringify([ticket])) });
  for (const file of ["./vendor/marked.js", "./vendor/purify.min.js", "./ui.js"]) window.eval(read(file));
  const wait = () => new Promise((resolve) => setTimeout(resolve, 30));
  await wait();
  document.querySelector('[data-t="TICKET-1"]').click();
  const overview = document.querySelector(".overview-status a");
  assert.equal(overview.getAttribute("href"), url);
  assert.equal(overview.rel, "noopener noreferrer");
  assert.equal(overview.target, "_blank");
  document.querySelector('[data-tab="4"]').click();
  assert.equal(document.querySelector(".ship-review a").getAttribute("href"), url);
  slice.pullRequest = { url: "javascript:alert(1)" };
  document.dispatchEvent(new window.Event("dragend"));
  await wait();
  assert.equal(document.querySelector(".ship-review a"), null);
  assert.equal(document.querySelector('a[href^="javascript:"]'), null);
  slice.pullRequest = null;
  document.dispatchEvent(new window.Event("dragend"));
  await wait();
  assert.equal(document.querySelector(".ship-review a"), null);
  document.querySelector('[data-tab="-1"]').click();
  assert.equal(document.querySelector(".overview-status a"), null);
  assert.doesNotMatch(document.querySelector(".overview-status").textContent, /Pull request/);
});
