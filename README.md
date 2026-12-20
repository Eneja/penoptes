# Penoptes

<!-- keep-upstream -->
> **About this fork.** Penoptes is a private, invite-only deployment based on
> [World Monitor](https://github.com/koala73/worldmonitor) by Elie Habib.
> Based on World Monitor (AGPL-3.0).
> Source code for Penoptes, including all modifications, is available at
> [github.com/Eneja/penoptes](https://github.com/Eneja/penoptes) under the same
> license. Penoptes is not affiliated with or endorsed by World Monitor; see
> [TRADEMARK.md](TRADEMARK.md) for the upstream trademark policy.
> The build plan for this fork is in [PENOPTES_PLAN.md](PENOPTES_PLAN.md).
<!-- /keep-upstream -->

[简体中文](README.zh-CN.md) | [日本語](README.ja-JP.md) | [Русский](README.ru.md)

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL%20v3-blue.svg)](https://www.gnu.org/licenses/agpl-3.0)

Penoptes is a real-time global intelligence dashboard. It brings curated news, geopolitics, military activity, markets, climate, cyber threats, maritime traffic, and aviation together on one live map.

## Access

The hosted app at [app.penoptes.space](https://app.penoptes.space) is private and invite-only. Visitors without access are sent to the [access page](https://app.penoptes.space/access).

- **Invited accounts** sign in through an invitation and redeem an account access code. An account access code unlocks the full feature set, including alerts, digests, and saved dashboards.
- **Guest keys** unlock Pro panels and AI in one browser without an account.
- The superadmin issues and revokes access codes and guest keys from the admin page.

There are no paid plans and no checkout. Penoptes is free for everyone who has access.

The dashboard has themed editions: [Tech](https://tech.penoptes.space), [Finance](https://finance.penoptes.space), [Commodity](https://commodity.penoptes.space), [Happy](https://happy.penoptes.space), and [Energy](https://energy.penoptes.space).

## What it does

- Curated news feeds across global and regional categories, summarized into AI briefs
- A 3D globe and a WebGL flat map that share one catalog of map layers
- Correlation across military, economic, disaster, and escalation signals
- Country Instability Index (CII v14) scores for 31 Tier-1 countries, finance and market panels, and infrastructure tracking
- Alerts and scheduled digests by email, Telegram, Slack, Discord, Notion, and web push
- The MCP server at `https://penoptes.space/mcp` and the REST API at `https://api.penoptes.space`
- A multilingual interface with right-to-left support

## Desktop apps

Penoptes desktop apps for macOS, Windows, and Linux are published as [GitHub releases of Eneja/penoptes](https://github.com/Eneja/penoptes/releases/latest).

- [Windows (.exe)](https://app.penoptes.space/api/download?platform=windows-exe)
- [macOS, Apple Silicon](https://app.penoptes.space/api/download?platform=macos-arm64)
- [macOS, Intel](https://app.penoptes.space/api/download?platform=macos-x64)
- [Linux (.AppImage)](https://app.penoptes.space/api/download?platform=linux-appimage)

One desktop app covers every edition. Switch between the world, tech, finance, commodity, energy, and happy editions inside the app.

## Documentation

Documentation is at [app.penoptes.space/docs](https://app.penoptes.space/docs/documentation). Until the Penoptes documentation project is available, that address serves the Penoptes legal documents: [Terms](https://app.penoptes.space/legal/terms.pdf), [EULA](https://app.penoptes.space/legal/eula.pdf), [Privacy Policy](https://app.penoptes.space/legal/privacy.pdf), and [DPA](https://app.penoptes.space/legal/dpa.pdf).

## Local development and self-hosting

Requires Node.js 24, the version pinned in `.nvmrc`.

```bash
git clone https://github.com/Eneja/penoptes.git
cd penoptes
npm install
npm run dev
```

Open [localhost:3000](http://localhost:3000). Feature-specific data sources may need credentials; see [.env.example](.env.example).

To self-host the full stack with Docker:

```bash
curl -fsSL https://app.penoptes.space/install.sh | bash
```

See [SELF_HOSTING.md](./SELF_HOSTING.md) for details. The architecture is described in [ARCHITECTURE.md](./ARCHITECTURE.md), and contribution guidelines are in [CONTRIBUTING.md](./CONTRIBUTING.md).

## Tech stack

| Category | Technologies |
|----------|-------------|
| **Frontend** | Vanilla TypeScript, Vite, globe.gl + Three.js, deck.gl + MapLibre GL |
| **Desktop** | Tauri 2 (Rust) with a Node.js sidecar |
| **Accounts and access** | Clerk and Convex |
| **AI** | OpenRouter, Ollama, Transformers.js |
| **API contracts** | Protocol Buffers and sebuf HTTP annotations |
| **Deployment** | Vercel Edge Functions, Railway workers, Upstash Redis |

## License

The source code is licensed under **AGPL-3.0-only**. See [LICENSE](LICENSE).

Copyright (C) 2026 Elie Habib. All rights reserved.

Report security issues as described in [SECURITY.md](./SECURITY.md). Legal contact: `legal@penoptes.space`.
