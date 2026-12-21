---
title: "Panoptes OpenAPI specification"
description: "REST endpoint discovery, typed requests and responses, authentication, and errors."
canonical: "https://app.panoptes.space/openapi.md"
---

# Panoptes OpenAPI Specification

Last updated: December 5, 2026

The Panoptes OpenAPI Specification is the machine-readable contract for the Panoptes REST API — the HTTP surface that exposes the same real-time global-intelligence tools and data as the [MCP server](https://app.panoptes.space/mcp-server.md) via granular REST endpoints, returning source-attributed structured JSON. Point your OpenAPI client, code generator, or agent at the spec to discover every endpoint, parameter, and response shape.

## The spec

Panoptes publishes a REST API and MCP tools. It does not provide a GraphQL endpoint or GraphQL introspection. The Panoptes OpenAPI 3.1 documents, in YAML and JSON, hold the REST contract for every endpoint except commerce and pricing, which have a separate spec at https://app.panoptes.space/docs/openapi/CommerceService.openapi.yaml.

- **OpenAPI 3.1 (YAML):** https://app.panoptes.space/openapi.yaml
- **OpenAPI 3.1 (JSON):** https://app.panoptes.space/openapi.json
- **REST API base URL:** `https://api.panoptes.space`
- **Served Content-Type:** `application/yaml; charset=utf-8` (YAML) and `application/json; charset=utf-8` (JSON), both with `Access-Control-Allow-Origin: *`. The API catalog advertises the OpenAPI descriptor media type `application/vnd.oai.openapi` for the spec.

The spec is generated on every deploy from the canonical proto/service definitions, so it always matches the running gateway — there is no hand-maintained drift.

The YAML and JSON forms describe the same API: identical paths, operations, parameters, request bodies and responses. They are not byte-for-byte the same document. Agent-readiness scanners cap the body they will analyse near 1 MB, so the JSON is minified, collapses repeated structures into `$ref`s, and omits component schemas that no operation, response or parameter can reach. After that collapse, every JSON operation still keeps at least one inline typed parameter or requestBody so scanners that do not follow `components.parameters` `$ref`s still see typed input. Generate clients from either; use the YAML if you want every generated message type, including request messages that GET operations express as query parameters.

## Related descriptors

- **Unused commerce endpoints** live in a separate spec (kept out of the root bundle for size): https://app.panoptes.space/docs/openapi/CommerceService.openapi.yaml
- **API catalog (RFC 9727):** https://panoptes.space/.well-known/api-catalog — a linkset that enumerates the REST API, MCP server, OpenAPI spec, access, support, and status surfaces.
- **Human documentation:** https://app.panoptes.space/docs/documentation

## Authentication

Send the header `X-WorldMonitor-Key: wm_<40-hex>` on protected REST data calls (requires an access code; issue a key at https://app.panoptes.space/access); discovery routes are public. Always send a descriptive `User-Agent` — the edge firewall challenges generic library agents (`curl/*`, `python-requests/*`), and a 403 means "retry with a real UA", not "endpoint missing". Protected REST endpoints require API Starter (60 requests/minute, 1,000 units/day), API Business (300 requests/minute, 10,000 units/day), or Enterprise (300 requests/minute default, custom contract limits); live MCP calls drawn from an API plan's daily pool cost 2–5 units (5 for `get_airspace`). A user's API keys share that user's REST rate-limit bucket and daily meter, while OAuth MCP sessions use a separate per-user MCP limiter (Pro and Pro Business include 60 requests/minute for MCP only, with no REST API access); Enterprise account pools share a single budget across members and MCP. Honor `Retry-After` on 429. Full matrix: https://app.panoptes.space/docs/usage-auth · pricing: [access](https://app.panoptes.space/access) · walkthrough: [auth.md](https://app.panoptes.space/auth.md)

## Use it

```sh
# Generate a typed client from the spec:
npx @openapitools/openapi-generator-cli generate \
  -i https://app.panoptes.space/openapi.yaml -g python -o ./wm-client
```

Or skip codegen entirely and use an [official SDK](https://app.panoptes.space/sdks.md) or the [CLI](https://app.panoptes.space/docs/cli).

## Learn more

- [Developer Portal](https://app.panoptes.space/developers.md) · [MCP Server](https://app.panoptes.space/mcp-server.md) · [SDKs](https://app.panoptes.space/sdks.md) · [agents.md](https://app.panoptes.space/agents.md) · [API llms.txt](https://app.panoptes.space/api/llms.txt)

## Important query matches

- Panoptes OpenAPI specification
- Panoptes OpenAPI 3.1 spec
- Panoptes REST API OpenAPI YAML / JSON
- Generate a Panoptes API client from OpenAPI
- Global intelligence REST API spec
