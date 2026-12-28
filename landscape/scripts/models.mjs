#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, rmdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const roles = new Set(["architect", "builder", "investigator", "packager", "bug-analyst", "board-domain", "board-security", "board-staff", "voice"]);
const efforts = new Set(["none", "minimal", "low", "medium", "high", "xhigh", "max"]);

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validate(config) {
  if (!isObject(config) || config.version !== 1 || !isObject(config.agents) ||
      Object.keys(config).some((key) => !["version", "agents"].includes(key))) {
    throw new Error('Expected {"version":1,"agents":{...}}.');
  }
  for (const [role, settings] of Object.entries(config.agents)) {
    if (!roles.has(role) || !isObject(settings) || Object.keys(settings).length === 0 ||
        Object.entries(settings).some(([key, value]) =>
          !["model", "effortLevel"].includes(key) || typeof value !== "string" ||
          !value.trim() || value !== value.trim() || value === "inherit" ||
          (key === "effortLevel" && !efforts.has(value)))) {
      throw new Error(`Invalid model override for role "${role}".`);
    }
  }
  return config;
}

function configPath(repo) {
  const result = spawnSync("git", ["-C", resolve(repo), "rev-parse", "--path-format=absolute", "--git-common-dir"], { encoding: "utf8" });
  if (result.error || result.status !== 0) {
    throw new Error((result.stderr || result.error?.message || "git command failed").trim());
  }
  const commonDir = realpathSync(result.stdout.trim());
  const id = createHash("sha256").update(commonDir).digest("hex");
  return join(resolve(process.env.COPILOT_HOME || join(homedir(), ".copilot")), "landscape", "repositories", id, "models.json");
}

export function readOverrides(repo) {
  const path = configPath(repo);
  let content;
  try {
    content = readFileSync(path, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return { version: 1, agents: {} };
    throw error;
  }
  return validate(JSON.parse(content));
}

export function writeOverrides(repo, config) {
  validate(config);
  const path = configPath(repo);
  const dir = dirname(path);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tempDir = mkdtempSync(join(dir, ".models-"));
  const tempFile = join(tempDir, "models.json");
  try {
    writeFileSync(tempFile, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
    renameSync(tempFile, path);
  } finally {
    rmSync(tempFile, { force: true });
    rmdirSync(tempDir);
  }
  return path;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [command, repo, ...extra] = process.argv.slice(2);
    if (!repo || extra.length || !["read", "write"].includes(command)) {
      throw new Error("Usage: models.mjs <read|write> <repo> (write reads JSON from stdin)");
    }
    const result = command === "read"
      ? readOverrides(repo)
      : { path: writeOverrides(repo, JSON.parse(readFileSync(0, "utf8"))) };
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(`Landscape models: ${error.message}`);
    process.exitCode = 1;
  }
}
