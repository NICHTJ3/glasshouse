---
name: setup
description: Initialize Gardner for a workspace, detect repositories and language toolchains, and configure local Tend checks. Use for /gardner:setup before the first ticket or after workspace changes.
---

# Gardner Setup

Run once per workspace. Re-run after adding repositories or changing build and lint tools.

## Inspect

- Confirm the Gardner plugin is enabled and the workspace is trusted.
- Confirm `asd-ste100` is installed. Confirm GitHub MCP is available for ticket and PR workflows. Confluence MCP is needed only when recon conditions require it.
- Read `knowledge/local-dev.md`.
- Scan workspace repositories to depth 2. Resolve each repository root with Git.
- For every repo, inspect project manifests, existing lint configuration, and documented verification commands.
- Detect every language in each repo. Do NOT assume one language per repo.
- Check that Node.js is available for Gardner. Check Bun only if the user wants to run the local UI.
- Confirm `/env` lists the Gardner `preToolUse` hook.

## Propose Local Checks

- List each repo, detected language, available toolchain, and existing lint command.
- For .NET, detect `.sln`, `.slnx`, `.csproj`, `.fsproj`, and `.vbproj` files. Read `global.json`, `Directory.Build.props`, and existing analyzer configuration.
- Inspect existing commands before proposing a new command. For example, use configured Roslyn analyzers or `dotnet format --verify-no-changes` when the repo supports it.
- Apply the same process to every other detected language. Use the repo's existing tools and configuration.
- Do NOT install dependencies, add project files, or invent lint rules.
- Ask the human which existing checks Gardner can run. Show each proposed command as an argv array.

## Initialize

- For each approved repo, run `node <plugin-root>/scripts/gardner.mjs setup <repo-root>`.
- Add each approved check to that repo's `.gardner/tend/rules.json`. Use a unique `id` and an argv `command` array.
- Keep `.gardner/` local. Gardner adds it to `.git/info/exclude`.
- Run `node <plugin-root>/scripts/gardner.mjs check <repo-root>`.
- Stop if setup fails, a check fails, or `/env` does not list the hook. Report the failing repo and command.
- Report each repo, detected language, installed local checks, and hook status.

Rules apply only to the repo that owns `.gardner/tend/rules.json`. Set up every repo in a multi-repo workspace separately.

## Earlier Orion State

- If a repo contains `.orion/` but no `.gardner/tend/rules.json`, setup and checks stop rather than silently dropping the old rules.
- Inspect the old state and the destination. Do NOT overwrite existing files.
- Copy `.orion/gardner/rules.json` to `.gardner/tend/rules.json` if it exists. Otherwise create an empty `{"version":1,"rules":[]}` file after the human approves.
- Copy any ticket state that the human wants to keep into `.gardner/<ticket-id>/`. Keep the old files until the human confirms the migration.
- Re-run setup and checks. The review UI reads `.gardner/`, not `.orion/`.
