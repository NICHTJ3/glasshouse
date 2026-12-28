#!/usr/bin/env node
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { ROOT, artifactFiles, safe, safeTicket } from "./approvals.mjs";

const invalid = Symbol("invalid");

function readJson(path) {
  try { return JSON.parse(readFileSync(path, "utf8")); }
  catch (error) {
    if (error.code === "ENOENT") return null;
    if (error instanceof SyntaxError) return invalid;
    throw error;
  }
}

function directories(path, isSafe) {
  try { return readdirSync(path, { withFileTypes: true }).filter((entry) => entry.isDirectory() && isSafe(entry.name)).map((entry) => entry.name).sort(); }
  catch (error) { if (error.code === "ENOENT") return []; throw error; }
}

function snapshot(previous) {
  const records = {}, events = [];
  function recordValue(value, event) {
    const key = JSON.stringify(event);
    if (value === invalid) {
      if (Object.hasOwn(previous, key)) records[key] = previous[key];
      return;
    }
    const hash = value === null ? null : createHash("sha256").update(JSON.stringify(value)).digest("hex");
    records[key] = hash;
    if ((Object.hasOwn(previous, key) ? previous[key] !== hash : hash !== null)) events.push(event);
  }
  function record(path, event) { recordValue(readJson(path), event); }
  function feedback(path, ticket, sliceId) {
    const threads = readJson(path);
    if (threads === invalid) {
      for (const key of Object.keys(previous)) {
        const event = JSON.parse(key);
        if (["thread", "feedback"].includes(event.kind) && event.ticket === ticket && event.sliceId === sliceId) records[key] = previous[key];
      }
      return;
    }
    if (!Array.isArray(threads)) return;
    for (const thread of threads) {
      if (!safe(thread?.id) || !Array.isArray(thread.messages)) continue;
      const event = { kind: "thread", ticket, ...(sliceId && { sliceId }), threadId: thread.id };
      recordValue(thread.status ?? null, event);
      const human = thread.messages.filter((message) => message?.role === "human");
      const feedbackEvent = { ...event, kind: "feedback" };
      recordValue(human.length ? human : null, feedbackEvent);
      if (thread.status === "open" && thread.messages.at(-1)?.role === "human" &&
          !events.some((item) => JSON.stringify(item) === JSON.stringify(feedbackEvent))) events.push(feedbackEvent);
    }
  }
  for (const ticket of directories(ROOT, safeTicket)) {
    const base = join(ROOT, ticket);
    record(join(base, "board.json"), { kind: "board", ticket });
    for (const artifact of Object.keys(artifactFiles)) record(join(base, "approvals", `${artifact}.json`), { kind: "artifact", ticket, artifact });
    record(join(base, "votes", "human.json"), { kind: "review", ticket, phase: "docs" });
    feedback(join(base, "threads.json"), ticket);
    for (const sliceId of directories(join(base, "slices"), safe)) {
      const slice = join(base, "slices", sliceId);
      record(join(slice, "votes", "human.json"), { kind: "review", ticket, phase: "code", sliceId });
      record(join(slice, "ship-approval.json"), { kind: "ship", ticket, sliceId });
      feedback(join(slice, "threads.json"), ticket, sliceId);
    }
  }
  for (const key of Object.keys(previous)) {
    if (!Object.hasOwn(records, key)) {
      const event = JSON.parse(key);
      if (event.kind !== "feedback") events.push(event);
    }
  }
  return { records, events };
}

function argumentsFor(argv) {
  const out = { timeout: 300, interval: 1, once: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--once") out.once = true;
    else if (arg === "--cursor" && argv[i + 1]) out.cursor = resolve(argv[++i]);
    else if (arg === "--timeout" && argv[i + 1]) out.timeout = Number(argv[++i]);
    else if (arg === "--interval" && argv[i + 1]) out.interval = Number(argv[++i]);
    else throw new Error("Usage: wait-for-ui.mjs --cursor <session-file> [--once] [--timeout seconds] [--interval seconds]");
  }
  if (!out.cursor || !Number.isFinite(out.timeout) || out.timeout < 0 || !Number.isFinite(out.interval) || out.interval <= 0) throw new Error("Invalid cursor, timeout, or interval.");
  return out;
}

async function main() {
  const options = argumentsFor(process.argv.slice(2));
  function save() {
    const temporary = `${options.cursor}.${process.pid}.tmp`;
    writeFileSync(temporary, JSON.stringify(cursor));
    renameSync(temporary, options.cursor);
  }
  let cursor = existsSync(options.cursor) ? readJson(options.cursor) : null;
  if (cursor === invalid || (cursor && (cursor.version !== 1 || cursor.root !== ROOT || !cursor.records || typeof cursor.records !== "object" || Array.isArray(cursor.records)))) throw new Error("Invalid cursor or workspace mismatch.");
  if (!cursor) {
    const initial = snapshot({});
    cursor = { version: 1, root: ROOT, records: initial.records };
    save();
  }
  const deadline = Date.now() + (options.once ? 0 : options.timeout * 1000);
  while (true) {
    const next = snapshot(cursor.records);
    if (next.events.length) {
      cursor.records = next.records;
      save();
      console.log(JSON.stringify({ events: next.events }));
      return;
    }
    if (Date.now() >= deadline) {
      console.log(JSON.stringify({ events: [] }));
      process.exitCode = 2;
      return;
    }
    await sleep(Math.min(options.interval * 1000, Math.max(0, deadline - Date.now())));
  }
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
