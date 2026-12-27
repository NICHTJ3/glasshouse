# Glasshouse

Glasshouse is a repository-based marketplace for Copilot agent plugins. It provides a source that Copilot can install plugins from and use in a workspace.

## Landscape

Landscape is a Copilot plugin for turning software work into reviewed changes. It keeps the work in explicit stages and records approvals, feedback, and local configuration in the selected repository.

Use its three skills for related parts of the workflow:

- **Grow** turns a ticket, epic, or idea into reviewed pull requests. Use it when work needs discovery, documentation, implementation, review, and a clear human approval path.
- **Tend** investigates repeated agent mistakes and proposes durable fixes. Use it when the same review finding or correction keeps returning.
- **Writing Style** drafts or revises technical prose. Use it for clear specifications, tickets, documentation, and pull request descriptions.

## Install Landscape

Add the marketplace, then install the plugin:

```sh
copilot plugin marketplace add NICHTJ3/glasshouse
copilot plugin install landscape@glasshouse
```

Enable the plugin and trust the workspace before you use Landscape.

## Grow

Grow is a delivery workflow for a ticket, epic, or idea. It turns the source material into approved design documents, implementation slices, reviewed code, and pull requests. This keeps product intent, engineering decisions, approvals, and review feedback available throughout the work.

Start Grow with:

```text
/landscape:grow <ticket, epic, or idea>
```

For example:

```text
/landscape:grow GH-123
/landscape:grow Add a dark mode to the settings page
```

Grow runs a staged workflow:

1. Reads and triages the source material.
2. Drafts the required documents and work slices.
3. Reviews the documents and code.
4. Requests human approval.
5. Creates pull requests and cleans up worktrees.

Run setup before the first ticket:

```text
/landscape:grow setup
```

Setup configures models, reasoning levels, and repository checks.

Grow also supports these commands:

| Command | Purpose |
| --- | --- |
| `/landscape:grow status` | Lists active tickets and pending approvals. |
| `/landscape:grow ui` | Starts the local ticket board at `http://localhost:4310`. |
| `/landscape:grow learn <ticket-id>` | Proposes updates to repository knowledge. |
| `/landscape:grow abort <ticket-id>` | Removes the ticket's worktrees and local state. |

The UI is optional. Node.js runs the setup and check scripts. Bun is required to start the UI.

## Tend

Tend is an investigation workflow for recurring agent mistakes. It separates repeated causes from preferences and one-off findings. It compares fixes such as architecture changes, stronger types, tests, existing analyzers, and deterministic checks before it recommends a change.

Start Tend with:

```text
/landscape:tend <correction, finding, ticket, or repository>
```

Tend:

- Groups repeated mistakes by their cause.
- Compares architecture, type, test, lint, and existing tool fixes.
- Creates a report under `.landscape/tend/reports/`.
- Requests approval before it changes repository files or enables a check.

The selected repository must approve and configure local checks before Tend enables them.

## Writing Style

Writing Style is an editing workflow for technical prose. It keeps the meaning and terminology intact while it removes ambiguity, repetition, filler, and unsupported claims. This is useful when a draft needs to become concise and direct for a specific audience.

Start Writing Style with:

```text
/landscape:writing-style <draft or revision request>
```

Writing Style uses a local verified copy of ASD-STE100 Issue 9. It does not send the text to an external writing service.

## Local State

Landscape stores ticket and review state in `.landscape/`. This state lets a workflow resume, share review threads, and verify that each approval matches the current artifact:

- `.landscape/<ticket-id>/` contains ticket artifacts, slices, approvals, and threads.
- `.landscape/tend/` contains recurring-fix reports and approved local checks.

The plugin hook runs approved local checks before builds and shipping. The plugin does not install Git hooks or enforce checks outside Copilot.

## Skill Details

The full workflows are in the local skill files:

- [Grow](landscape/skills/grow/SKILL.md)
- [Tend](landscape/skills/tend/SKILL.md)
- [Writing Style](landscape/skills/writing-style/SKILL.md)
