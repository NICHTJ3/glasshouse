# Landscape Learn

- Read every `threads.json` and every `human.json` under `.landscape/<ticket-id>/`.
- Find corrections that repeat, or that match an existing voice rule.
- For recurring mistakes that may need code, type, test, or lint changes, invoke the `tend` skill instead of recording only prose.
- For each one, propose an edit to one file:
  - `knowledge/engineering-standards.md` for general rules.
  - `knowledge/voices/<name>.md` for a reviewer preference.
  - `knowledge/ubiquitous-language.md` for a term.
  - `knowledge/domains/<name>.md` for a domain fact.
- For each edit, follow the Add instructions in `<plugin-root>/skills/knowledge/SKILL.md`.
- Write each rule so a reviewer can check it. Do NOT add vague preferences.
- Do NOT record ticket IDs, in-flight work, or unanswered questions. Investigate a question first and record only the answer. Skip a fact if leaving it out would change nothing.
