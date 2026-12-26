# Potting Shed

Potting Shed is a marketplace for agent plugins. Landscape is its first plugin.

## Install Landscape

After the marketplace is available on the repository's default branch:

```sh
copilot plugin marketplace add NICHTJ3/agentic-tinkering
copilot plugin install landscape@potting-shed
```

## Grow and Tend

- `/landscape:grow` takes an idea or ticket through review to pull requests.
- `/landscape:grow setup` configures per-agent models and reasoning budgets.
- `/landscape:tend` investigates recurring corrections and proposes architecture, type, test, or lint fixes.
- Grow accepts `status`, `ui`, `learn <ticket-id>`, and `abort <ticket-id>`.

The slash examples use VS Code's plugin prefix. Copilot CLI lists skills by their own names; invocation can vary by client.

Landscape keeps ticket state in `.landscape/<ticket-id>/` and approved local checks in `.landscape/tend/`. Node.js runs checks; Bun runs the optional review UI. Install the `asd-ste100` skill. GitHub MCP supports ticket and PR workflows; Confluence MCP is needed only for relevant recon.

The bundled Copilot hook checks recognized actions when the plugin is loaded and trusted. It does not enforce checks outside Copilot or act as a security boundary.