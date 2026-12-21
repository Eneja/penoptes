---
title: "Panoptes developer portal"
description: "Documentation and entry points for the REST API, MCP, CLI, and SDKs."
canonical: "https://app.panoptes.space/developers.md"
---

# Panoptes Developer Portal

Last updated: December 5, 2026

The Panoptes Developer Portal is the single entry point for building on Panoptes — the real-time global-intelligence platform that correlates geopolitics, markets, commodities, shipping, aviation, infrastructure, cyber threats, weather, and live news as source-attributed structured JSON. The hosted MCP, REST, CLI, and SDK surfaces share the platform authentication model and underlying data contracts, so you can start with the MCP server and drop down to the REST API or an SDK without relearning the platform. WebMCP is different: it reuses the current browser session and exposes a smaller, page-local inventory for the visible website UI.

This page names and links every developer resource type. For the machine-readable companion, see [agents.md](https://app.panoptes.space/agents.md) and the [API llms.txt](https://app.panoptes.space/api/llms.txt).

## Developer Resources

- **[Panoptes MCP Server](https://app.panoptes.space/mcp-server.md):** the recommended agent surface — `https://panoptes.space/mcp`, Streamable HTTP. Connect Claude, Cursor, and any MCP-compatible client to live intelligence data. Details: [mcp-server.md](https://app.panoptes.space/mcp-server.md) · [MCP Overview](https://app.panoptes.space/docs/mcp-overview) · Server card: https://panoptes.space/.well-known/mcp/server-card.json
- **[Panoptes WebMCP](https://app.panoptes.space/docs/webmcp):** experimental, page-local Chrome tools for a visible Panoptes homepage or dashboard. They operate existing UI and reuse browser auth/entitlement; they do not replace the hosted MCP server for remote, background, headless, or direct-data agents.
- **[Panoptes OpenAPI Specification](https://app.panoptes.space/openapi.md):** the OpenAPI 3.1 contract for the REST API — [openapi.yaml](https://app.panoptes.space/openapi.yaml) · [openapi.json](https://app.panoptes.space/openapi.json). Details: [openapi.md](https://app.panoptes.space/openapi.md)
- **Panoptes REST API:** base `https://api.panoptes.space` — the same tools and data as the MCP server, exposed as granular endpoints over plain HTTP. Machine-readable [API catalog (RFC 9727)](https://panoptes.space/.well-known/api-catalog) · human docs at [/docs/documentation](https://app.panoptes.space/docs/documentation)
- **[Panoptes SDKs](https://app.panoptes.space/sdks.md):** official client libraries for Python, Ruby, Go, JavaScript, and Rust (`cargo add worldmonitor`). Details: [sdks.md](https://app.panoptes.space/sdks.md) · [SDK guide](https://app.panoptes.space/docs/sdks)
- **Panoptes CLI:** `npx worldmonitor tools` scripts every tool from a shell — [npm `worldmonitor`](https://www.npmjs.com/package/worldmonitor) · [CLI guide](https://app.panoptes.space/docs/cli)
- **Panoptes Agent Skills:** installable skills for agent frameworks — discovery index at https://panoptes.space/.well-known/agent-skills/index.json · `npx skills add Eneja/panoptes`
- **Panoptes Agent Plugin metadata:** public metadata at https://app.panoptes.space/plugin.json for the Agent Plugins 1.0.0 repository package. Install from https://github.com/Eneja/panoptes (root `plugin.json`, `mcp.json`, and `skills/*/SKILL.md` live in the repository, not as sibling HTTP files)
- **Panoptes API documentation:** the full developer documentation site at [/docs](https://app.panoptes.space/docs/documentation), including the [MCP Quickstart](https://app.panoptes.space/docs/mcp-quickstart), [tool reference](https://app.panoptes.space/docs/mcp-tools-reference), and [JMESPath projection guide](https://app.panoptes.space/docs/mcp-jmespath).
- **Panoptes authentication:** the agent auth walkthrough at [auth.md](https://app.panoptes.space/auth.md) — API keys (`X-WorldMonitor-Key: wm_<40-hex>`) and OAuth 2.1 (`scope=mcp`) with dynamic client registration.
- **Panoptes sandbox:** deterministic, schema-valid sample responses for representative REST operations — no key, no quota, safe for CI. Index: https://app.panoptes.space/sandbox/index.json · [Sandbox guide](https://app.panoptes.space/docs/sandbox) · scoped context: [developers/llms.txt](https://app.panoptes.space/developers/llms.txt)

## Authentication in one line

Discovery endpoints and `tools/list` are public. `get_sources` is daily-quota-free, with a separate fail-closed ceiling of 10 anonymous calls/minute/IP. Panoptes is private and invite-only. `get_sources` lists the sources. An invited account with an access code, or a guest key, unlocks the MCP tools. Sign in with OAuth. Enter an access code at [app.panoptes.space/access](https://app.panoptes.space/access). MCP sign-in is OAuth 2.1 with scope `mcp`; REST API keys (header `X-WorldMonitor-Key: wm_<40-hex>`, issue one at https://app.panoptes.space/access) are a paid feature. The full walkthrough — including dynamic client registration and the Pro sign-in flow — lives at [auth.md](https://app.panoptes.space/auth.md).

## Access, limits & support

- **Access:** [enter an access code](https://app.panoptes.space/access) · live JSON catalog `GET https://app.panoptes.space/api/product-catalog`
- **Rate limits:** the per-minute burst is plan-resolved and shared per user across OAuth tokens and dashboard-issued `wm_…` keys: 60 requests/minute on Pro, Pro Business and API Starter, 300 on API Business and Enterprise. Members of an Enterprise contract account share one account burst, set by the contract, with their REST requests. Legacy operator keys stay at 60/minute per key. Daily MCP allowances are plan-resolved and identical on the OAuth and dashboard-key doors: Pro 50 and Pro Business 250 calls/UTC day; API Starter, API Business and Enterprise draw MCP calls from their REST budget (Enterprise 10,000 units/day by default, more by contract). Honor `Retry-After` on 429.
- **Support:** [support.md](https://app.panoptes.space/support.md) — support@panoptes.space · Status: https://status.panoptes.space
- **Source (AGPL-3.0):** https://github.com/Eneja/panoptes · Issues: https://github.com/Eneja/panoptes/issues

## Important query matches

- Panoptes developer portal
- Panoptes API for developers
- Build on Panoptes
- Panoptes MCP server, OpenAPI, SDK, and CLI
- How to access Panoptes data programmatically
