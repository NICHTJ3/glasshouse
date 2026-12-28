---
name: knowledge
description: Find or add Landscape knowledge and reviewer voices. Use for /landscape:knowledge, questions about saved knowledge, or requests to record it.
---

# Knowledge

Use `/landscape:knowledge ask <question>` to answer from saved knowledge or `/landscape:knowledge add <information>` to propose an addition or update. If the action or input is unclear, ask the human. Do not delegate or build an index.

## Lookup

- Use the identified repository, or `-` when no repository is identified. If multiple repositories are plausible, ask the human. Resolve each repository separately.
- Run `node <plugin-root>/scripts/knowledge.mjs list <repo|-> <scope>` to map relative paths to effective files. Scope is a relative file or directory; `.` lists all files.
- Run `node <plugin-root>/scripts/knowledge.mjs search <repo|-> <scope> <regex>` to find matching effective paths. Use narrow scopes and patterns. Inspect matches with `rg -n -C 2 -- <regex> <paths>`, then read surrounding context as needed. Narrow or paginate large results. Do not search raw layers or shadowed files.
- Stop and report lookup errors. Reread after knowledge changes.

## Ask

- Search for relevant terms and synonyms. Broaden the scope or pattern if needed, then read the relevant context.
- Answer from the effective files and cite paths and lines. Identify conflicting or missing information; do not invent an answer.

## Add

- Ask whether the change belongs in user-global knowledge or a selected repository. User-global files live in `$XDG_CONFIG_HOME/landscape/knowledge/`, or `~/.config/landscape/knowledge/` when unset or relative; repository files live in `<repo>/.landscape/knowledge/`. Never write bundled defaults.
- Choose a relevant relative Markdown path. Use `domains/<name>.md` for domain knowledge or `voices/<name>.md` for a reviewer voice. For voices, follow `<plugin-root>/skills/grow/knowledge/templates/voice.template.md`, use a safe name (`[A-Za-z0-9_.-]+`), and ask about applicability if unclear. Reject absolute paths, traversal, and symlinks in the destination.
- Resolve global changes with `-` and repository changes with the selected Git repository. Read the destination if it exists. If it would override an inherited file, also read and show that file; do not silently copy inherited content into a repository.
- Keep only durable information that changes what a future agent does. Leave out ticket IDs and in-flight specifics, open questions that more investigation can answer, and anything whose absence would not matter. Resolve a question before recording its answer.
- Show the exact destination and complete proposed file. Explain when repository content will be shared. Obtain explicit approval before writing.
- Re-resolve the selected scope and recheck the destination and inherited file after approval. If either changed, show the revised proposal and obtain fresh approval. Write only the approved file and report its path.
