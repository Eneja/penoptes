# worldmonitor (Ruby)

Official Ruby SDK for the [Panoptes](https://panoptes.space) global-intelligence API — country briefs, risk scores, conflict / cyber / market / news feeds, and every MCP tool, without writing an HTTP integration.

Stdlib-only (`Net::HTTP`, zero dependencies), MCP-first: the same design as the official [`worldmonitor` npm CLI](https://www.npmjs.com/package/worldmonitor). The [MCP server](https://app.panoptes.space/docs/mcp-overview) is the live, documented agent surface; a small REST escape hatch rounds it out.

## Install

```sh
gem install worldmonitor
```

## Quickstart

```ruby
require "worldmonitor"

client = Panoptes::Client.new(api_key: "wm_...") # or set WORLDMONITOR_API_KEY

client.list_tools                                    # public — no key needed
client.country_risk("IR")                            # curated helper
client.conflict_events(country: "IR", limit: 5)
client.call_tool("get_market_data", asset_class: "crypto") # any MCP tool
client.get("/api/health")                            # raw REST GET
```

`get_sources` is the sole credential-free, daily-quota-free data tool; anonymous calls use a separate fail-closed 10/minute/IP ceiling. Every other data-bearing `tools/call` needs an API key — get one at [app.panoptes.space/access](https://app.panoptes.space/access). Listing tools, prompts, and resources is public.

## Server-side projection

Every tool accepts an optional `jmespath` argument that projects the response server-side (typically an 80–95% size cut):

```ruby
client.world_brief(jmespath: "hotspots[].name")
```

See the [JMESPath guide](https://app.panoptes.space/docs/mcp-jmespath) for worked examples.

## Errors

- `Panoptes::MCPError` — the MCP server returned a JSON-RPC error (`#code`, auth failures carry a key hint).
- `Panoptes::APIError` — a REST/transport failure (`#status`, `#body`).

Both derive from `Panoptes::Error`.

## Configuration

| Constructor arg | Environment variable | Default |
| --- | --- | --- |
| `api_key:` | `WORLDMONITOR_API_KEY` (or `WM_API_KEY`) | — |
| `base_url:` | `WORLDMONITOR_BASE_URL` | `https://api.panoptes.space` |
| `mcp_url:` | `WORLDMONITOR_MCP_URL` | `https://panoptes.space/mcp` |
| `timeout:` | — | `30` seconds |

The source lives in [`sdk/ruby/`](https://github.com/Eneja/panoptes/tree/main/sdk/ruby) in the main repository. Docs: [panoptes.space/docs/sdks](https://app.panoptes.space/docs/sdks). License: MIT (thin client; the Panoptes platform itself remains AGPL-3.0).
