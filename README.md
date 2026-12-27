<!--TODO: Rework readme scout is in the wrong spot and adds way too much implementation detail-->
# 🌿 Glasshouse

> Glasshouse is a work in progress.

Glasshouse is a marketplace for agent plugins that help developers build and maintain software.

## 🌿 Landscape

Landscape provides workflows for building, reviewing, and writing. It moves work from an idea or ticket to pull requests, turns recurring mistakes into enforceable checks, and helps agents produce clear written output.

## Install

Add the marketplace and install Landscape with Copilot CLI:

```sh
copilot plugin marketplace add NICHTJ3/glasshouse
copilot plugin install landscape@glasshouse
```

Landscape uses Node.js 18 or newer, Git, and ripgrep. The optional ticket board also uses Bun. Setup checks these tools and asks before installing or upgrading them.

## 🔎 Scout

Scout reviews service reliability and investigates incidents across repositories, deployables, regions, and environments.

Install Scout separately after adding the marketplace:

```sh
copilot plugin install scout@glasshouse
```

Start a review or investigate an issue:

```text
/scout:review Review the checkout service in production
/scout:triage Investigate checkout failures in production
```

Scout investigates the service and its dashboards, alerts, SLOs, runbooks, and deployments. Reviewers work in parallel where useful; an independent reviewer challenges the coverage and findings. Scout stops and asks when it cannot resolve information needed to complete the review. You can steer it during the review.

Build a service registry entry from available code, deployments, and operational sources:

```text
/scout:services build checkout
```

Scout asks whether to save the entry globally or in a repository and shows it for approval. Global entries live in `$XDG_CONFIG_HOME/scout/services/`, or `~/.config/scout/services/` when unset or relative. Repository entries live in `.scout/services/` and override global entries with the same service ID. Both reviews and triage use these entries as leads and verify them against current sources.

Scout supports Application Insights and Azure Monitor through a configured read-only integration or the authenticated Azure CLI. It can also inspect accessible repositories and documentation providers. It does not configure infrastructure or operational assets. Review artifacts are written under `.scout/reviews/` and triage artifacts under `.scout/triage/` in the selected workspace. Artifacts and service entries may contain sensitive operational information; review them before committing or sharing.

## 🌱 Grow

Give Grow a ticket, epic, or idea. It coordinates agents through investigation, planning, implementation, and review. Grow asks for your approval before opening pull requests.

### Setup

Run setup before the first ticket to choose the models and reasoning levels for Grow's agents:

```text
/landscape:grow setup
```

Setup asks whether to configure global choices or a private repository override. It proposes available models, shows known costs, and asks for approval before saving changes. Code reviewers use a different model family from the builder.

Global choices apply across repositories. Repository overrides apply per agent invocation when supported by the runtime. Worktrees share overrides; separate clones have their own. At the first ticket of each session, you can also approve per-task reasoning adjustments.

### Build

Start Grow with a ticket or an idea:

```text
/landscape:grow Add dark mode to the settings page
```

Grow follows these phases:

1. **Investigate:** Read the request and affected repositories, then size up the work.
2. **Plan:** For larger changes, prepare designs and split the work into reviewable pieces.
3. **Build and review:** Implement and verify each piece, then have other agents review it.
4. **Ship:** Review the results and approve before Grow opens pull requests.

Grow asks for your approval along the way. Smaller changes skip the extra planning documents and use a smaller review set. Security-sensitive changes receive security review regardless of size. Grow uses CLI tools for mechanical work and delegates independent work as needed.

### UI

Start the optional ticket board with `/landscape:grow ui`. It shows active work, pending approvals, and feedback. Open a ticket to review documents and code, leave comments, or approve work. You can also do this in chat.

Other Grow commands:

| Command | Purpose |
| --- | --- |
| `/landscape:grow status` | Show active tickets and pending approvals. |
| `/landscape:grow learn <ticket-id>` | Propose reusable knowledge updates. |
| `/landscape:grow abort <ticket-id>` | Stop a ticket and clean up its local work. |

### Knowledge and voices

Use `/landscape:knowledge ask <question>` to find knowledge or `/landscape:knowledge add <information>` to propose a change.

Add domain knowledge and reviewer voices as Markdown files:

- **Global:** `$XDG_CONFIG_HOME/landscape/knowledge/`, or `~/.config/landscape/knowledge/`.
- **Repository:** `.landscape/knowledge/`. Commit these files to share them.

Repository files override global files with the same path; both override bundled defaults. For example, add `domains/orders.md` or use the [voice template](landscape/skills/grow/knowledge/templates/voice.template.md) to create `voices/reviewer.md`. Forks can customize bundled knowledge directly.

If you customized an older plugin installation, copy your knowledge to a global or repository path before updating.

## ✂️ Tend

Every codebase needs someone to tend to it and stop agents from running amok. Tend investigates recurring agent mistakes, proposes executable fixes, and adds repository rules that prevent agents from ignoring project conventions.

```text
/landscape:tend <correction, finding, ticket, or repository>
```

Tend tests proposed rules and asks for approval before enabling them. In a configured repository, Landscape's Copilot hook can block commit, push, and pull request actions when a rule fails.

## ✍️ Writing Style

Writing Style guides agents to write clear, direct text without filler or stock AI phrasing. Grow uses it for written output, or you can invoke it directly:

```text
/landscape:writing-style <writing request>
```

The [skill definitions](landscape/skills/) have the full workflow details.
