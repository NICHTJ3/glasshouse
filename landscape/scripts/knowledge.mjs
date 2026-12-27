#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { lstatSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const bundledKnowledge = resolve(dirname(fileURLToPath(import.meta.url)), "../knowledge");

function repositoryRoot(repo) {
  const result = spawnSync("git", ["-C", resolve(repo), "rev-parse", "--show-toplevel"], { encoding: "utf8" });
  if (result.error || result.status !== 0) {
    throw new Error((result.stderr || result.error?.message || "git command failed").trim());
  }
  return result.stdout.replace(/\r?\n$/, "");
}

function matches(name, scope) {
  return scope === "." || name === scope || name.startsWith(`${scope}/`);
}

function normalizeScope(scope) {
  const clean = scope.replace(/\/+$/, "");
  if (!clean || clean.includes("\\") ||
      (clean !== "." && clean.split("/").some((part) => !part || part === "." || part === ".."))) {
    throw new Error("Knowledge scope must be a relative file or directory.");
  }
  return clean;
}

function addFiles(root, files, scope, prefix = "", optional = true) {
  let entries;
  try {
    if (!prefix && lstatSync(root).isSymbolicLink()) throw new Error(`Knowledge symlinks are not supported: ${root}`);
    entries = readdirSync(join(root, prefix), { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT" && !prefix && optional) return;
    throw error;
  }
  for (const entry of entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
    const name = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (!matches(name, scope) && !scope.startsWith(`${name}/`)) continue;
    if (entry.isSymbolicLink()) throw new Error(`Knowledge symlinks are not supported: ${join(root, name)}`);
    if (entry.isDirectory()) addFiles(root, files, scope, name, optional);
    else if (entry.isFile() && entry.name.endsWith(".md") && matches(name, scope)) files[name] = join(root, name);
  }
}

export function resolveKnowledge(repo, options = {}) {
  const xdg = process.env.XDG_CONFIG_HOME;
  const configHome = xdg && isAbsolute(xdg) ? xdg : join(homedir(), ".config");
  const global = options.globalDir ?? join(configHome, "landscape", "knowledge");
  const root = repo ? repositoryRoot(repo) : null;
  const files = Object.create(null);
  const scope = normalizeScope(options.scope ?? ".");
  addFiles(options.bundledDir ?? bundledKnowledge, files, scope, "", false);
  addFiles(global, files, scope);
  if (root) {
    let path = root;
    for (const part of [".config", "landscape", "knowledge"]) {
      path = join(path, part);
      try {
        if (lstatSync(path).isSymbolicLink()) throw new Error(`Knowledge symlinks are not supported: ${path}`);
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
        break;
      }
    }
    addFiles(join(root, ".config", "landscape", "knowledge"), files, scope);
  }
  return { repo: root, files };
}

export function searchKnowledge(files, pattern) {
  const paths = Object.values(files);
  const matches = [];
  for (let i = 0; i < paths.length || i === 0; i += 100) {
    const batch = paths.slice(i, i + 100);
    const result = spawnSync("rg", ["--files-with-matches", "--null", "--ignore-case", "--no-ignore", "--", pattern, ...batch], { encoding: "utf8", input: batch.length ? undefined : "" });
    if (result.error || ![0, 1].includes(result.status)) {
      throw new Error((result.stderr || result.error?.message || "knowledge search failed").trim());
    }
    if (batch.length && result.status === 0) matches.push(...result.stdout.split("\0").filter(Boolean));
  }
  return matches.sort();
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [command, repo, scope, pattern, ...extra] = process.argv.slice(2);
    if (!repo || !scope || extra.length || !["list", "search"].includes(command) ||
        (command === "list" && pattern !== undefined) || (command === "search" && !pattern)) {
      throw new Error("Usage: knowledge.mjs list <repo|-> <scope> | search <repo|-> <scope> <regex>");
    }
    const resolved = resolveKnowledge(repo === "-" ? null : repo, { scope });
    const result = command === "list" ? resolved.files : searchKnowledge(resolved.files, pattern);
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(`Landscape knowledge: ${error.message}`);
    process.exitCode = 1;
  }
}
