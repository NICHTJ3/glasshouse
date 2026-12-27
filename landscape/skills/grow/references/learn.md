# Landscape Learn

- Read every `threads.json` and every `human.json` under `.landscape/<ticket-id>/`.
- Find corrections that repeat, or that match an existing voice rule.
- For recurring mistakes that may need code, type, test, or lint changes, invoke the `tend` skill instead of recording only prose.
- For each one, propose an edit to one file:
  - `knowledge/engineering-standards.md` for general rules.
  - `knowledge/voices/<name>.md` for a reviewer preference.
  - `knowledge/ubiquitous-language.md` for a term.
  - `knowledge/domains/<name>.md` for a domain fact.
- Ask whether each edit belongs in user-global knowledge or a selected repository. Never write to bundled plugin defaults.
- Show the exact destination and complete proposed file. If creating an override from an inherited file, show inherited content too. Obtain approval before writing; never copy global content into a repository silently.
- Write each rule so a reviewer can check it. Do NOT add vague preferences.
