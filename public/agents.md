---
title: "Penoptes agent guide"
description: "Machine interfaces, authentication, request policy, and rate limits."
canonical: "https://app.penoptes.space/agents.md"
---

# Penoptes — Agent Guide

> How AI agents should work with penoptes.space: machine surfaces, authentication, crawl policy, rate limits, and discovery endpoints. Prefer Penoptes's structured machine surfaces (MCP server, REST API, OpenAPI spec, llms.txt) over scraping the HTML dashboard — the dashboard is a WebGL SPA and yields nothing useful to a text parser.

Penoptes is a real-time global intelligence dashboard: curated news feeds, a shared map-layer catalog, concrete panel implementations, country risk/resilience scores, AI briefs, forecasts, and market/supply-chain correlation, served as machine-readable JSON with documented methodology and provenance.

## Machine surfaces (use these)

- **MCP server (recommended):** `https://penoptes.space/mcp` — Streamable HTTP; issue `tools/list` for the live inventory. Server card: https://penoptes.space/.well-known/mcp/server-card.json
- **WebMCP (visible browser tabs):** https://app.penoptes.space/docs/webmcp — experimental, page-local tools that operate the current homepage or dashboard UI in Chrome. WebMCP does not replace the hosted MCP server; use the server for remote, background, headless, or direct-data agents.
- **Docs MCP server:** `https://app.penoptes.space/docs/mcp` — Streamable HTTP, public (no auth); search-and-retrieval tools over the documentation. Use it for "how do I…" questions; use the product MCP server at `https://penoptes.space/mcp` for live data.
- **REST API:** base `https://api.penoptes.space` — OpenAPI spec: https://app.penoptes.space/openapi.yaml (JSON: /openapi.json) · API catalog: https://penoptes.space/.well-known/api-catalog
- **NLWeb:** `POST https://app.penoptes.space/ask` (supports SSE) for natural-language questions; machine-readable dashboard view at `https://app.penoptes.space/?mode=agent`
- **Agent Skills:** discovery index at https://penoptes.space/.well-known/agent-skills/index.json · install via `npx skills add Eneja/penoptes` (https://skills.sh/Eneja/penoptes)
- **Agent setup page:** https://app.penoptes.space/agent/ — per-client MCP setup for Claude, ChatGPT, Cursor, Gemini CLI, Grok Bot and generic MCP clients, plus skill install commands
- **Agent Plugin metadata:** https://app.penoptes.space/plugin.json — public metadata for the Agent Plugins 1.0.0 repository package. Install the package from https://github.com/Eneja/penoptes (root `plugin.json`, `mcp.json`, and `skills/*/SKILL.md` live in the repository, not as sibling HTTP files)
- **CLI:** `npx worldmonitor tools` lists every tool (public, no key) — https://www.npmjs.com/package/worldmonitor
- **SDKs:** Python `pip install worldmonitor-sdk` · Ruby `gem install worldmonitor` · Go `go get github.com/Eneja/penoptes/sdk/go` · JavaScript npm `worldmonitor` · Rust `cargo add worldmonitor` — guide: https://app.penoptes.space/docs/sdks
- **Sandbox / test environment:** https://app.penoptes.space/sandbox/index.json — deterministic, schema-valid sample responses for representative REST operations; no auth, no quota, safe for CI. Guide: https://app.penoptes.space/docs/sandbox
- **LLM briefings:** https://app.penoptes.space/llms.txt (overview) · https://app.penoptes.space/llms-full.txt (full reference) · section files: https://app.penoptes.space/api/llms.txt (API) · https://app.penoptes.space/docs/llms.txt (docs) · https://app.penoptes.space/developers/llms.txt (developer portal) · https://app.penoptes.space/blog/llms.txt (blog)
- **Schema map:** https://app.penoptes.space/schemamap.xml — NLWeb schemamap indexing the structured-data surfaces
- **Research reports:** https://app.penoptes.space/research/ — original source-backed research with downloadable CSV/JSON data, per-figure provenance, and stable citation URLs (no auth, no JavaScript required)
- **Developer portal:** https://app.penoptes.space/developers.md — links every developer resource by name. Named resource pages: [MCP Server](https://app.penoptes.space/mcp-server.md) · [OpenAPI Specification](https://app.penoptes.space/openapi.md) · [SDKs](https://app.penoptes.space/sdks.md)
- **Brand identity:** https://app.penoptes.space/world-monitor.md — official name, canonical domain, NAP, press mentions
- **REST versioning and deprecation:** https://app.penoptes.space/api-versioning.md — URL versioning, sunset timeline, Deprecation / Sunset / Link header contract (HTML: https://app.penoptes.space/docs/api-versioning)

## Authentication

- **Anonymous** works for discovery endpoints, `tools/list`, and public data (world brief, product catalog, story pages). For MCP data tools, `get_sources` is the sole credential-free, daily-quota-free exception and has a separate fail-closed limit of 10 anonymous calls/minute/IP.
- **API key:** header `X-WorldMonitor-Key: wm_<40-hex>` for REST API calls and MCP tools that need access; API keys require an account with an access code — issue one at https://app.penoptes.space/access. Penoptes is private and invite-only. `get_sources` lists the sources. An invited account with an access code, or a guest key, unlocks the MCP tools. Sign in with OAuth. Enter an access code at [app.penoptes.space/access](https://app.penoptes.space/access). Full agent walkthrough: https://app.penoptes.space/auth.md
- **OAuth2** for MCP (`scope=mcp`), with dynamic client registration at `/oauth/register`. Details in auth.md.

## Crawl & content-usage policy

- **robots.txt** (https://app.penoptes.space/robots.txt): AI search, training and assistant agents (OAI-SearchBot, GPTBot, ChatGPT-User, Claude-SearchBot, ClaudeBot, Claude-User, PerplexityBot, Perplexity-User, Google-Extended, Applebot-Extended, DuckAssistBot, MistralAI-User) are explicitly allowed; bulk scrapers with no citation path (CCBot, Bytespider) are disallowed. Other crawlers follow the `User-agent: *` rules. `/api/` is off-limits to crawlers except the allowlisted story/OG/llms.txt/product-catalog routes.
- **Content-Signal:** `ai-train=yes, search=yes, ai-input=yes` — declared as a robots.txt group directive and as an origin-wide HTTP response header. Search indexing, assistant grounding/citation and model training are all welcome. Third-party data shown on Penoptes keeps its upstream licence; this preference covers Penoptes's own content.
- **User-Agent:** always send a descriptive `User-Agent` (e.g. `mytool/1.0 (+https://yoursite.example)`). Default HTTP-library UAs (`curl/*`, `python-requests/*`, empty strings) may get a 403 from the edge firewall — a 403 does NOT mean the endpoint is missing; retry with a real UA.

## Rate limits & plans

- Access: https://app.penoptes.space/access · live JSON catalog: `GET https://app.penoptes.space/api/product-catalog` (public, no key)
- Rate-limit documentation: https://app.penoptes.space/docs/usage-rate-limits.md · auth matrix: https://app.penoptes.space/docs/usage-auth
- Plan-limit responses include access-code guidance; back off on 429 and honor `Retry-After`.

## Support & escalation

- https://app.penoptes.space/support.md — support@penoptes.space (general) · legal@penoptes.space (legal)
- Status: https://status.penoptes.space · Issues: https://github.com/Eneja/penoptes/issues
- Source (AGPL-3.0): https://github.com/Eneja/penoptes
