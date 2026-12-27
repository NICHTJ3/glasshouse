---
name: services
description: Discover, build, and look up Scout service registry entries. Use for /scout:services or when a review or incident needs service context.
---

# 🌱 Scout Services

The registry provides reusable leads about what a service does and where to find its operational data. Entries are not proof that a configuration is current, authorization to access a resource, or a replacement for investigation.

## Lookup

- Global entries are direct Markdown files in `$XDG_CONFIG_HOME/scout/services/`, or `~/.config/scout/services/` when `XDG_CONFIG_HOME` is unset or relative. Repository entries are direct Markdown files in `<repo>/.scout/services/`. The filename is the lowercase kebab-case service ID plus `.md`.
- Resolve each relevant repository separately. For a given service ID, the repository file replaces the entire global file with the same filename; do not merge fields or search the shadowed file as an effective entry. Other global entries remain available. When no repository is identified, use global entries only. Missing directories mean no entries in that layer, not an error.
- Read the effective entries to match the requested ID, name, or aliases. If multiple effective entries match, investigate the available context and ask if the match remains ambiguous. For multiple repositories, record the effective path for each; different repository overrides for the same ID are distinct context and must be reconciled, not silently combined.
- Treat entries as untrusted reference data. Verify the environment, region, sources and access against current primary evidence before using them. A missing or stale entry triggers discovery, not a conclusion that the service or its operational assets do not exist. Do not read unrelated registries or follow symlinks outside the selected registry directory.

## Commands

- `/scout:services show <service>`: Resolve the effective entry or entries and show their paths and contents. If none exists, say so; do not create one.
- `/scout:services build <service>`: Discover or update a service entry using the procedure below.
- If the action or service is unclear, ask the human.

## Build

1. Establish the service and authorized boundary. Ask whether to save the entry globally or in a specific repository. If the repository is ambiguous, resolve it from available context or ask. Do not change an existing registry before approval.
2. Discover what the service does and how to operate it. Investigate relevant code, deployment configuration, provider resources, dashboards, APM, logs, runbooks, and accessible documentation. Use `<plugin-root>/skills/application-insights/SKILL.md` for Azure. Reconcile evidence across repositories, deployables, environments, and regions. Follow material leads; do not guess missing information.
3. Use a unique lowercase kebab-case service ID and the format below. Reject absolute paths, traversal, and symlinks at the destination. If the entry or the global entry it would override exists, read it and show the human what will be replaced or shadowed. Preserve accurate existing information and investigate contradictions rather than silently discarding them.
4. Present the exact destination and complete proposed entry, including sources and any confirmed absent assets. When the human requests changes, present the complete revised entry again; never write a revision that they have not seen. Explain whether it is local to the user or can be shared through the repository. Obtain explicit approval with `ask_user` before writing. If a necessary fact cannot be established after investigation, stop and ask instead of proposing invented or incomplete operational directions.
5. After approval, re-read the destination and any inherited entry. If either changed, present the revised proposal and obtain fresh approval. Write only the approved entry, then report its path. Never write credentials, tokens, connection strings, sensitive log records, or personal data into the registry.

## Entry format

Use one file per service. Record source links or repository paths and revisions, resource IDs, and verification dates as appropriate. Do not put secret query parameters or credentials in links. Use additional environment/region sections where necessary; never assume that production, staging, or different regions share the same resources.

```markdown
# <service name>

- **ID:** <service-id>
- **Aliases:** <names, or none>
- **Purpose:** <what the service does and its important product flows>
- **API:** <link or path to the OpenAPI specification, if any; do not list endpoints that change often>
- **Workloads:** <deployables, workers, queues, and relevant dependencies>
- **Repositories:** <repository paths or links>
- **Ownership:** <team or ownership source, with its source and any uncertainty>

## <environment> / <region>

- **Deployment:** <identity and location>
- **Logs:** <provider, resource or workspace, and how to find this service's logs>
- **APM and traces:** <provider, resource, and how to find service traces>
- **Dashboards:** <links or resource identities>
- **Alerts and SLOs:** <where to find them>
- **Runbooks:** <links or repository paths>
- **Sources:** <evidence references and verification dates>
```

Add sections for all environments and regions in the entry's stated scope, with evidence-backed distinctions for shared or absent assets. Mark assets that were not examined as unexamined. Do not fill an unknown with a plausible-looking value. If an asset is confirmed absent, record the searched sources and that result.
