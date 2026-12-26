# agentic-tinkering

## Gardner

Gardner is a Copilot agent plugin for taking ideas and tickets through review to pull requests.

- `/gardner:setup` discovers repositories and proposes existing checks, including .NET analyzers.
- `/gardner:gardner` starts the ticket workflow. Use `status`, `ui`, or `abort <ticket-id>` for local state.
- `/gardner:tend` investigates recurring corrections and proposes architecture, type, test, or lint fixes.
- `/gardner:learn <ticket-id>` proposes knowledge updates from ticket feedback.

Gardner keeps ticket state in `.gardner/<ticket-id>/` and approved local checks in `.gardner/tend/`. Setup requires Node.js and the `asd-ste100` skill. The review UI requires Bun. GitHub MCP supports ticket and PR workflows; Confluence MCP is needed only for relevant recon.

The bundled Copilot hook checks recognized actions when the plugin is loaded and trusted. It does not enforce checks outside Copilot or act as a security boundary.