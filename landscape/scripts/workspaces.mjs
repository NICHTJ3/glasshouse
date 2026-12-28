#!/usr/bin/env node
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const config = process.env.XDG_CONFIG_HOME;
export const registry = process.env.LANDSCAPE_WORKSPACES_DIR || join(config && isAbsolute(config) ? config : join(homedir(), ".config"), "landscape", "workspaces");
const serviceFile = join(dirname(registry), "ui.json");

function atomicWrite(file, value) {
  const temporary = join(dirname(file), `${randomUUID()}.tmp`);
  writeFileSync(temporary, JSON.stringify(value), { flag: "wx" });
  try { renameSync(temporary, file); }
  catch (error) {
    unlinkSync(temporary);
    throw error;
  }
}

export function registerWorkspace(path) {
  const workspace = realpathSync.native(resolve(path));
  const state = join(workspace, ".landscape");
  if (!existsSync(state) || !statSync(state).isDirectory()) throw new Error("Workspace has no .landscape directory.");
  mkdirSync(registry, { recursive: true });
  const identity = process.platform === "win32" ? workspace.toLowerCase() : workspace;
  const file = join(registry, createHash("sha256").update(identity).digest("hex") + ".json");
  if (!existsSync(file)) {
    try { atomicWrite(file, { workspace }); }
    catch (error) { if (!existsSync(file)) throw error; }
  }
  return workspace;
}

export function registerService(port) {
  mkdirSync(dirname(serviceFile), { recursive: true });
  atomicWrite(serviceFile, { url: `http://127.0.0.1:${port}` });
}

export async function discoverService() {
  try {
    const { url } = JSON.parse(readFileSync(serviceFile, "utf8"));
    if (typeof url !== "string" || !/^http:\/\/127\.0\.0\.1:\d+$/.test(url)) return null;
    const response = await fetch(`${url}/api/info`, { signal: AbortSignal.timeout(2000) });
    const info = await response.json();
    return response.ok && info.global === true && info.registry === registry ? url : null;
  } catch { return null; }
}

export function listWorkspaces() {
  if (!existsSync(registry)) return [];
  return readdirSync(registry).filter((file) => /^[a-f0-9]{64}\.json$/.test(file)).sort().map((file) => {
    const item = JSON.parse(readFileSync(join(registry, file), "utf8"));
    if (typeof item.workspace !== "string" || !isAbsolute(item.workspace)) throw new Error("Invalid workspace registry entry.");
    return item.workspace;
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv[2] === "register" && process.argv.length <= 4) console.log(registerWorkspace(process.argv[3] ?? process.cwd()));
    else if (process.argv[2] === "ui" && process.argv.length === 3) {
      const url = await discoverService();
      if (url) console.log(url);
      else process.exitCode = 2;
    } else throw new Error("Usage: workspaces.mjs register [workspace] | ui");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
