// Landscape review UI. Run: bun run scripts/ui.ts (zero dependencies).
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { ROOT, ApprovalError, createApprovals, json, safe, safeTicket } from "./approvals.mjs";
import { isLocalRequest } from "./ui-origin.mjs";
import { listWorkspaces, registerService, registerWorkspace, registry } from "./workspaces.mjs";

const PORT = Number(process.env.LANDSCAPE_UI_PORT ?? 4310);
if (existsSync(ROOT)) registerWorkspace(process.cwd());

function workspaceFor(body: any) {
  const workspaces = listWorkspaces();
  const workspace = body.workspace ?? (workspaces.length === 1 ? workspaces[0] : null);
  if (typeof workspace !== "string" || !workspaces.includes(workspace)) throw new ApprovalError("Select a registered workspace.");
  return { workspace, root: join(workspace, ".landscape"), approvals: createApprovals(workspace) };
}

// Agents append replies to threads.json directly (author, role "agent"). This endpoint writes human messages.
async function thread(req: Request) {
  const b = await req.json().catch(() => null);
  if (!b || !safeTicket(b.ticket) || !["docs", "code"].includes(b.phase)) return new Response("bad request", { status: 400 });
  let context;
  try { context = workspaceFor(b); }
  catch (error) {
    if (error instanceof ApprovalError) return new Response(error.message, { status: error.status });
    throw error;
  }
  let dir = join(context.root, b.ticket);
  if (!existsSync(dir)) return new Response("ticket not found", { status: 404 });
  if (b.phase === "code") {
    if (!safe(b.sliceId)) return new Response("bad sliceId", { status: 400 });
    const slices = json(join(dir, "slices.json"));
    if (Array.isArray(slices) && slices.length > 1) return new Response("A work item must have at most one slice.", { status: 409 });
    if (!Array.isArray(slices) || !slices.some((s: any) => s.id === b.sliceId)) return new Response("slice not found", { status: 404 });
    dir = join(dir, "slices", b.sliceId);
  }
  const file = join(dir, "threads.json");
  const all: any[] = json(file) ?? [];
  const body = typeof b.body === "string" ? b.body.trim() : "";
  const msg = { author: "human", role: "human", body, at: new Date().toISOString() };
  let t: any, reopened = false;
  if (b.threadId) {
    t = all.find((x) => x.id === b.threadId);
    if (!t) return new Response("no such thread", { status: 404 });
    reopened = t.status === "resolved" && b.resolved === false;
    if (body) t.messages.push(msg);
    if (typeof b.resolved === "boolean") {
      const status = b.resolved ? "resolved" : "open";
      // The stamp stops Resolve then Reopen from restoring the text that an earlier approval covered.
      if (t.status !== status) Object.assign(t, { status, statusChangedAt: msg.at });
    }
  } else {
    if (!body || typeof b.target !== "string" || !b.target) return new Response("bad request", { status: 400 });
    if (b.anchor !== undefined && (typeof b.anchor !== "string" || b.anchor.length > 20000)) return new Response("bad anchor", { status: 400 });
    t = { id: "T" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), target: b.target, phase: b.phase, status: "open", ...(b.anchor !== undefined ? { anchor: b.anchor } : {}), messages: [msg] };
    all.push(t);
  }
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, JSON.stringify(all, null, 2));
  if (body || reopened) context.approvals.resumeOnFeedback(b.ticket);
  return Response.json(t);
}

async function approve(req: Request) {
  const b = await req.json().catch(() => null);
  if (!b) return new Response("bad request", { status: 400 });
  try {
    return Response.json(workspaceFor(b).approvals.saveArtifact(b.ticket, b.artifact, b.vote ?? "PASS", b.fingerprint));
  } catch (error) {
    if (error instanceof ApprovalError) return new Response(error.message, { status: error.status });
    throw error;
  }
}

async function review(req: Request) {
  const b = await req.json().catch(() => null);
  if (!b) return new Response("bad request", { status: 400 });
  try {
    return Response.json(workspaceFor(b).approvals.saveReview(b.ticket, b.phase, b.sliceId, b.vote, b.fingerprint, Array.isArray(b.blockers) ? b.blockers : []));
  } catch (error) {
    if (error instanceof ApprovalError) return new Response(error.message, { status: error.status });
    throw error;
  }
}

async function board(req: Request) {
  const b = await req.json().catch(() => null);
  if (!b) return new Response("bad request", { status: 400 });
  try {
    return Response.json(workspaceFor(b).approvals.saveBoard(b.ticket, b.status, b.expected));
  } catch (error) {
    if (error instanceof ApprovalError) return new Response(error.message, { status: error.status });
    throw error;
  }
}

async function shipApproval(req: Request) {
  const b = await req.json().catch(() => null);
  if (!b) return new Response("bad request", { status: 400 });
  try {
    return Response.json(workspaceFor(b).approvals.saveShipApproval(b.ticket, b.sliceId, b.fingerprint));
  } catch (error) {
    if (error instanceof ApprovalError) return new Response(error.message, { status: error.status });
    throw error;
  }
}

async function approveAndShip(req: Request) {
  const b = await req.json().catch(() => null);
  if (!b) return new Response("bad request", { status: 400 });
  try {
    return Response.json(workspaceFor(b).approvals.saveReviewAndShip(b.ticket, b.sliceId, b.reviewFingerprint, b.shipFingerprint));
  } catch (error) {
    if (error instanceof ApprovalError) return new Response(error.message, { status: error.status });
    throw error;
  }
}

const server = Bun.serve({
  port: PORT,
  hostname: "127.0.0.1",
  async fetch(req, server) {
    const { pathname } = new URL(req.url);
    if (!isLocalRequest(req, server.port)) return new Response("forbidden", { status: 403 });
    if (pathname === "/api/info" && req.method === "GET") return Response.json({ workspace: dirname(ROOT), global: true, registry, workspaces: listWorkspaces() });
    if (pathname === "/api/state" && req.method === "GET") {
      const items = [], errors = [];
      for (const workspace of listWorkspaces()) {
        try {
          if (!existsSync(join(workspace, ".landscape"))) throw new Error("Workspace is unavailable.");
          items.push(...createApprovals(workspace).state().map((ticket) => ({ ...ticket, workspace })));
        } catch (error) { errors.push(`${workspace}: ${error instanceof Error ? error.message : "Unable to read work items."}`); }
      }
      return Response.json(items, { headers: errors.length ? { "x-landscape-unavailable": encodeURIComponent(errors.join("\n")) } : {} });
    }
    if (pathname === "/api/thread" && req.method === "POST") return thread(req);
    if (pathname === "/api/approve" && req.method === "POST") return approve(req);
    if (pathname === "/api/review" && req.method === "POST") return review(req);
    if (pathname === "/api/ship-approval" && req.method === "POST") return shipApproval(req);
    if (pathname === "/api/approve-and-ship" && req.method === "POST") return approveAndShip(req);
    if (pathname === "/api/board" && req.method === "POST") return board(req);
    if (req.method === "GET" && pathname === "/") return new Response(Bun.file(new URL("./ui.html", import.meta.url)), { headers: { "content-type": "text/html; charset=utf-8" } });
    if (req.method === "GET" && pathname === "/ui.css") return new Response(Bun.file(new URL("./ui.css", import.meta.url)), { headers: { "content-type": "text/css; charset=utf-8" } });
    if (req.method === "GET" && pathname === "/ui.js") return new Response(Bun.file(new URL("./ui.js", import.meta.url)), { headers: { "content-type": "text/javascript; charset=utf-8" } });
    if (req.method === "GET" && pathname === "/vendor/marked.js") return new Response(Bun.file(new URL("./vendor/marked.js", import.meta.url)), { headers: { "content-type": "text/javascript; charset=utf-8" } });
    if (req.method === "GET" && pathname === "/vendor/purify.min.js") return new Response(Bun.file(new URL("./vendor/purify.min.js", import.meta.url)), { headers: { "content-type": "text/javascript; charset=utf-8" } });
    return new Response("not found", { status: 404 });
  },
});
registerService(server.port);
console.log(`Landscape UI: http://localhost:${server.port}`);
