# Glasshouse

Glasshouse is a marketplace for agent plugins that help you build things.

## Landscape

Landscape gives agents workflows for building, reviewing, and writing. It takes work from an idea or ticket to pull requests, turns recurring mistakes into enforceable checks, and helps agents write clearly.

## Install

Add the marketplace and install Landscape with Copilot CLI:

```sh
copilot plugin marketplace add NICHTJ3/glasshouse
copilot plugin install landscape@glasshouse
```

## Grow

Give Grow a ticket, an epic, or an idea. It coordinates agents to build and review the work, with your approval before it ships.

### Setup

Run setup before the first ticket to choose the models and reasoning levels for Grow's agents:

```text
/landscape:grow setup
```

### Build

Start Grow with a ticket or an idea:

```text
/landscape:grow Add dark mode to the settings page
```

Grow takes the work through these phases:

1. **Investigate:** Read the request and affected repositories, then size up the work.
2. **Plan:** For larger changes, prepare designs and split the work into reviewable pieces.
3. **Build and review:** Implement and verify each piece, then have other agents review it.
4. **Ship:** Review the results and approve before Grow opens pull requests.

Grow asks for your approval along the way. Smaller changes skip the extra planning documents.

### UI

Start the optional ticket board with `/landscape:grow ui`. It shows active work, pending approvals, and feedback. Open a ticket to review documents and code, leave comments, or approve work. You can also do this in chat.

Other Grow commands:

| Command | Purpose |
| --- | --- |
| `/landscape:grow status` | Show active tickets and pending approvals. |
| `/landscape:grow learn <ticket-id>` | Propose reusable knowledge updates. |
| `/landscape:grow abort <ticket-id>` | Stop a ticket and clean up its local work. |

## Tend

Tend investigates recurring agent mistakes and proposes ways to prevent them, including lint rules and other executable checks.

```text
/landscape:tend <correction, finding, ticket, or repository>
```

Tend tests proposed rules and asks for approval before enabling them. In a configured repository, Landscape's Copilot hook can block recognized commit, push, and pull request actions when a check fails.

## Writing Style

Writing Style guides agents to write clear, direct text without filler or stock AI phrasing. Grow uses it for written output, and you can invoke it separately:

```text
/landscape:writing-style <writing request>
```

The [skill definitions](landscape/skills/) have the full workflow details.
