# Glasshouse

Glasshouse provides agent plugins for software development and related workflows. Landscape helps agents turn ideas into reviewed pull requests.

## Install Landscape

```sh
copilot plugin marketplace add NICHTJ3/glasshouse
copilot plugin install landscape@glasshouse
```

## Grow, Tend, and Writing Style

- `/landscape:grow` takes an idea or ticket through review to pull requests.
- `/landscape:grow setup` configures per-agent models and reasoning budgets.
- `/landscape:tend` investigates recurring corrections and proposes architecture, type, test, or lint fixes.
- `/landscape:writing-style` drafts, revises, or reviews clear writing.
- Grow accepts `status`, `ui`, `learn <ticket-id>`, and `abort <ticket-id>`.

The slash examples use VS Code's plugin prefix. Copilot CLI lists skills by their own names; invocation can vary by client.

Landscape keeps ticket state in `.landscape/<ticket-id>/` and approved local checks in `.landscape/tend/`. Node.js runs checks; Bun runs the optional review UI. Use the available integrations for the selected ticket, documentation, and code hosting providers.

- Discuss changes and approve work in chat or the UI at any time. Start the UI with `/landscape:grow ui` to view tickets on a board and open their details.
- Proposed tickets and epics have linked cards and their own review flows. Drag cards to move them; workflow progress updates the same board. Moving a card does not approve work.
- The inbox collects pending reviews and feedback across tickets. Comment on document lines and code diffs in the ticket view.
- Approve the source ticket, then the PRD and engineering requirements and design document in sequence when applicable. The engineering document informs proposed work and slices.
- Approve proposed tickets, document review, and each slice's code review separately.
- Approvals apply to the displayed content. Changed content needs a new approval. Shipping still needs a separate confirmation.

Writing Style uses `curl`, `sha256sum`, and `pdftotext` to prepare and verify a local reference cache.

The bundled Copilot hook checks recognized actions when the plugin is loaded and trusted. It does not enforce checks outside Copilot or act as a security boundary.