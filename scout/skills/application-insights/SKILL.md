---
name: application-insights
description: Discover and inspect Application Insights and Azure Monitor evidence for a read-only Scout reliability review.
---

# 🔭 Application Insights and Azure Monitor

This is Scout's initial provider adapter. Use it from `scout:review`, `scout:triage`, `scout:services`, or for a focused read-only investigation. It describes evidence collection; it does not create dashboards, alerts, resources, or SLOs.

## Access and scope

- Prefer an existing authorized read-only Azure integration. Otherwise use an authenticated Azure CLI (`az`) with read access. Check `az account show` and `az account list` before querying; do not change the default subscription. Specify the subscription or full resource ID on each query. Do not log in, change roles, install extensions, or grant access without the human's approval.
- Determine relevant tenants, subscriptions, resource groups, environments, regions, and resource IDs from the service map, deployment configuration, resource tags, and provider inventory. The current CLI subscription is not evidence that other subscriptions are irrelevant. Record inaccessible or ambiguous scopes and investigate or ask before declaring coverage complete.
- Query only authorized scopes. Never print tokens, connection strings, instrumentation keys, secret values, raw request bodies, or personal data into the review. Use bounded time windows, aggregation, and minimal fields. Keep source IDs, query text or parameters, times, filters, and completeness so another reviewer can reproduce the evidence without copying sensitive records.
- Treat environments that serve production traffic as sensitive. Start with short time windows and aggregate queries, widen only as the question needs, and avoid raw telemetry. When the human sets a read boundary or time window, stay inside it.
- For repeated or large queries, write a small script that queries with bounded windows and saves aggregated output to local files. Search those files with `rg` instead of reading raw CLI output into the transcript. Keep the script and its parameters with the evidence. Some assignments let you write only one artifact. If your assignment has this limit, write script or output files only if the orchestrator gives you their paths. If not, use aggregate queries. Record each query and its parameters in your artifact.

## Discover

With Azure CLI, use `az resource list --subscription <subscription-id> --resource-type <resource-type> --query '[].{id:id,name:name,type:type,location:location}' --output json` for each relevant subscription and resource type. Verify CLI syntax with `az <command> --help`; resource listings can be filtered by resource group when its scope is known. Useful resource types include:

- `Microsoft.Insights/components` for Application Insights.
- `Microsoft.OperationalInsights/workspaces` for Log Analytics.
- `Microsoft.Insights/workbooks` and `Microsoft.Portal/dashboards` for workbooks and Azure dashboards.
- `Microsoft.Insights/metricAlerts`, `Microsoft.Insights/scheduledQueryRules`, `Microsoft.Insights/activityLogAlerts`, and `Microsoft.Insights/actionGroups` for alert rules and routing.

Inspect relevant resource definitions, scopes and references using the available integration or `az resource show --ids <resource-id>` with a `--query` that selects only the necessary non-sensitive fields. Do not dump unfiltered resource properties or action-group recipients into the transcript or artifacts. Match components, workspace links, dashboards, rules, and action groups to deployables and regions using resource IDs and configuration, not names alone. A dashboard can be shared or live outside the application resource group; alert scopes can span resources. Search all relevant accessible subscriptions and configured sources rather than only the current resource group.

Application Insights does not by itself establish the existence or absence of external dashboards, SLOs, alert destinations, deployment controls, or runbooks. Follow references into repositories, deployment systems and documentation providers. A rule definition or action group does not prove a notification was received or a runbook was used.

## Query and assess

- Inspect relevant Application Insights telemetry and Azure Monitor metrics through the available read-only integration or the installed CLI commands. Azure CLI entry points include `az monitor app-insights query`, `az monitor log-analytics query`, and `az monitor metrics list`. Use each command's `--help` to determine supported query parameters and required extensions; if a necessary capability is unavailable, stop and ask for it rather than silently skipping the evidence.
- Check request rate, failure rate and latency distributions; dependency failures and latency; and saturation where suitable resource metrics exist. Discover telemetry tables and dimensions before assuming schema, success semantics, sampling, or region labels. Check ingestion gaps, sampling, time ranges, result truncation, and query errors.
- Check each metric's dimensions, aggregation type, unit, and time grain before interpreting it. Investigate conflicting aggregations instead of assuming a trend. For a gateway or other shared resource, filter by API or backend identifier before attributing traffic, latency, or failures to one service, and keep gateway-wide capacity separate from service-specific signals.
- Availability tests exist in more than one format. Classic tests keep their URL in test XML; standard tests keep it in the request definition (for example `Request.RequestUrl`). Check both and record how many tests and URLs were parsed.
- For workers, look for telemetry supporting processing rate and duration, queue depth and oldest message age, retries, failures, dead letters and stalled processing. These may live in queue or infrastructure resources rather than Application Insights. Trace custom events and metrics to code and product outcomes.
- Inspect dashboard queries, alert conditions, evaluation windows, target scopes, enabled state and action routing. Compare them with actual flows and relevant regions. Inspect SLI calculations, SLO targets and burn-rate alerts where they exist; do not infer targets or error-budget performance from an alert alone.
- Record query scope and limitations in the calling workflow's evidence artifacts. Distinguish no matching data from an absent control, and absence of evidence from proof of absence. Follow the calling workflow's gates when permissions, telemetry, or provider capabilities prevent a reliable conclusion.
