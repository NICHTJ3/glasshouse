// Landscape review UI. Run: bun run scripts/ui.ts (zero dependencies).
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, ApprovalError, json, safe, safeTicket, state, saveArtifact, saveBoard, saveReview } from "./approvals.mjs";

const PORT = Number(process.env.LANDSCAPE_UI_PORT ?? 4310);

// Agents append replies to threads.json directly (author, role "agent"). This endpoint writes human messages.
async function thread(req: Request) {
  const b = await req.json().catch(() => null);
  if (!b || !safeTicket(b.ticket) || !["docs", "code"].includes(b.phase)) return new Response("bad request", { status: 400 });
  let dir = join(ROOT, b.ticket);
  if (!existsSync(dir)) return new Response("ticket not found", { status: 404 });
  if (b.phase === "code") {
    if (!safe(b.sliceId)) return new Response("bad sliceId", { status: 400 });
    const slices = json(join(dir, "slices.json"));
    if (!Array.isArray(slices) || !slices.some((s: any) => s.id === b.sliceId)) return new Response("slice not found", { status: 404 });
    dir = join(dir, "slices", b.sliceId);
  }
  const file = join(dir, "threads.json");
  const all: any[] = json(file) ?? [];
  const body = typeof b.body === "string" ? b.body.trim() : "";
  const msg = { author: "human", role: "human", body, at: new Date().toISOString() };
  let t: any;
  if (b.threadId) {
    t = all.find((x) => x.id === b.threadId);
    if (!t) return new Response("no such thread", { status: 404 });
    if (body) t.messages.push(msg);
    if (typeof b.resolved === "boolean") t.status = b.resolved ? "resolved" : "open";
  } else {
    if (!body || typeof b.target !== "string" || !b.target) return new Response("bad request", { status: 400 });
    if (b.anchor !== undefined && (typeof b.anchor !== "string" || b.anchor.length > 20000)) return new Response("bad anchor", { status: 400 });
    t = { id: "T" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), target: b.target, phase: b.phase, status: "open", ...(b.anchor !== undefined ? { anchor: b.anchor } : {}), messages: [msg] };
    all.push(t);
  }
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, JSON.stringify(all, null, 2));
  return Response.json(t);
}

async function approve(req: Request) {
  const b = await req.json().catch(() => null);
  if (!b) return new Response("bad request", { status: 400 });
  try {
    return Response.json(saveArtifact(b.ticket, b.artifact, b.vote ?? "PASS", b.fingerprint));
  } catch (error) {
    if (error instanceof ApprovalError) return new Response(error.message, { status: error.status });
    throw error;
  }
}

async function review(req: Request) {
  const b = await req.json().catch(() => null);
  if (!b) return new Response("bad request", { status: 400 });
  try {
    return Response.json(saveReview(b.ticket, b.phase, b.sliceId, b.vote, b.fingerprint, Array.isArray(b.blockers) ? b.blockers : []));
  } catch (error) {
    if (error instanceof ApprovalError) return new Response(error.message, { status: error.status });
    throw error;
  }
}

async function board(req: Request) {
  const b = await req.json().catch(() => null);
  if (!b) return new Response("bad request", { status: 400 });
  try {
    return Response.json(saveBoard(b.ticket, b.status, b.expected));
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
    // Block DNS rebinding and cross-site writes.
    const hosts = [`localhost:${server.port}`, `127.0.0.1:${server.port}`];
    if (!hosts.includes(req.headers.get("host") ?? "")) return new Response("forbidden", { status: 403 });
    const origin = req.headers.get("origin");
    if (req.method === "POST" && origin && !hosts.some((host) => origin === `http://${host}`)) return new Response("forbidden", { status: 403 });
    if (pathname === "/api/state" && req.method === "GET") return Response.json(state());
    if (pathname === "/api/thread" && req.method === "POST") return thread(req);
    if (pathname === "/api/approve" && req.method === "POST") return approve(req);
    if (pathname === "/api/review" && req.method === "POST") return review(req);
    if (pathname === "/api/board" && req.method === "POST") return board(req);
    if (req.method === "GET" && pathname === "/") return new Response(Bun.file(new URL("./ui.html", import.meta.url)), { headers: { "content-type": "text/html; charset=utf-8" } });
    if (req.method === "GET" && pathname === "/ui.css") return new Response(Bun.file(new URL("./ui.css", import.meta.url)), { headers: { "content-type": "text/css; charset=utf-8" } });
    if (req.method === "GET" && pathname === "/ui.js") return new Response(Bun.file(new URL("./ui.js", import.meta.url)), { headers: { "content-type": "text/javascript; charset=utf-8" } });
    return new Response("not found", { status: 404 });
  },
});
console.log(`Landscape UI: http://localhost:${server.port}`);
