# Panoptes build plan

Goal: a private, rebranded copy of World Monitor (AGPL-3.0) called **Panoptes**, on the same kind of cloud setup as the original (Vercel, Upstash, Convex, Clerk, Railway). It includes all Pro features, the themed editions (Tech, Finance, Commodity, Happy, Energy), alerts and digests, and the MCP server. Access is invite-only, managed by a superadmin who issues and revokes account access codes and bare guest keys. No payments. No upstream syncing.

## Decisions
| Topic | Decision |
|---|---|
| Audience | Private; superadmin issues and revokes access |
| Access | Account access codes (full features) **and** bare guest keys (Pro panels and AI in one browser) |
| Visitors without access | Blocked entirely (private site) |
| Sign-up | Invite-only (Clerk restricted mode) |
| Hosting | Vercel + Upstash Redis + Convex + Clerk + Railway |
| Railway | Merged into 3 services |
| AI | OpenRouter |
| Rename depth | Everything users see, plus domains, app IDs and Docker images; internal identifiers kept |
| Logo | Neutral text placeholder ("P") for now |
| Domain | `panoptes.space` (owned). App at `app.panoptes.space`; the apex is reserved for a separate marketing site. Upstream `www.` maps to `app.`; every other subdomain keeps its label (`api.`, `tech.`, `finance.`, `commodity.`, `happy.`, `energy.`, `clerk.`, `mail.`) |
| Upstream sync | No |
| Legal operator | Parker Alliance (unregistered business name), Nigerian law, `legal@panoptes.space`. Terms, EULA, Privacy Policy and DPA rewritten for a private, free, invite-only service; Chinese pages carry the English text (`scripts/panoptes/sync-zh-legal.mjs`) |
| Telemetry | Opt-in only. Umami needs `VITE_ANALYTICS_ENABLED=true` (and `BRIEF_ANALYTICS_ENABLED=true` for email briefs); DebugBear needs `VITE_DEBUGBEAR_RUM_KEY`; Sentry and Axiom need their own keys. Nothing reports to upstream accounts |
| Marketing and SEO pages | Set aside for the future marketing site at `panoptes.space`: `blog-site/`, the `/pro` landing in `pro-test/`, and the generated search pages stay in the repo but are not built into or served by the app |
| Desktop apps | Include downloadable Panoptes desktop apps for macOS, Windows, and Linux, built from `Eneja/panoptes` releases. Bundle identifier `space.panoptes.desktop`; binary name `panoptes` |
| Documentation | `/docs` no longer loads upstream World Monitor documentation. It uses a separate Panoptes Mintlify project named by `PANOPTES_DOCS_ORIGIN`. Until that project exists, `/docs` serves the Panoptes legal documents from the app |
| Publishing | Push the finished changes directly to `main` |

## Phase 0: Preparation
- Node 24, `npm ci`, baseline build and tests.
- `panoptes` branch.
- Upstream-only CI (SDK publishing, monitors) stays in the repo but is disabled in the GitHub Actions settings; about 58 test files read those workflow files, so deleting them would break the suite. Keep enabled: `test`, `typecheck`, `lint-code`, `proto-check`, `convex-deploy`, `codeql`, `security-audit`, and the desktop build and release workflows (`build-desktop.yml`, `desktop-release-train.yml`).
- About 10 GB more free disk space needed.

## Phase 1: Rebrand
- Central brand config: name, short name, domain, support email. Used by `index.html` meta, the installable-app manifest, `src/config/variant-meta.ts`, the SEO configs and edition names.
- Replace "World Monitor" in all 29 `src/locales/*.json` files.
- Rebrand script: `scripts/panoptes/rebrand.mjs` (idempotent; text between `<!-- keep-upstream -->` markers is preserved). Placeholder icons: `scripts/panoptes/generate-placeholder-icons.mjs`.
- Domains applied repo-wide, including every hard-coded origin: CORS (`api/_cors.js`, `server/cors.ts`), CSP (`vercel.json`, `docker/nginx*`), `src/services/runtime.ts`, `src/config/web-origin.ts`, `convex/payments/returnUrlOrigin.ts`, and `api/widget-agent.ts` (proxy URL becomes a setting).
- Remove links to the original's servers: Umami analytics, the self-host key relay to `api.worldmonitor.app`, desktop download links, install script, X handle, Sentry and DebugBear, docs links.
- Replace the trademarked logos and icons (`public/favico`, `public/favicon.ico`) with neutral placeholders.
- Short README rewrite with "Based on World Monitor (AGPL-3.0)" and a link to the public source code.
- Not renamed: `X-WorldMonitor-*` headers, `WORLDMONITOR_*` / `WM_*` settings variables, cookies, storage keys, Redis keys, the `wm_` key prefix.
- Update the tests that check user-visible text.

## Phase 2: Remove payments
- Hide pricing, Upgrade buttons, checkout, the `/pro` page and the billing portal. "Upgrade" prompts become "Enter access code".
- Leave the Dodo Payments code unused and unconfigured.
- Remove the blog, `/pro`, crawlable corpus and sitemap steps from the app build, and their routes; `robots.txt` disallows everything.
- `/docs` previously reverse-proxied upstream's Mintlify site. It now uses the separate Panoptes Mintlify project configured by `PANOPTES_DOCS_ORIGIN`, and serves the legal pages from the app while that setting is empty. The upstream documentation host is refused even if it is configured.

## Phase 3: Access system
- `SUPERADMIN_USER_IDS` (Clerk user IDs) gives a permanent Enterprise plan and admin rights.
- Convex `accessCodes` table (hashed): label, plan, expiry, maximum uses, redemptions.
  - Redeeming calls `grantComplimentaryEntitlement`.
  - Revoking calls `revokeComplimentaryEntitlement` for everyone who redeemed the code.
- Convex `guestKeys` table (`pnx_…`, hashed): label, plan, expiry, last-used time.
  - Checked server-side through a Redis cache of about 60 seconds.
  - Gives only its plan's limits, never the operator bypass.
- `/admin` page (superadmin only): invite emails (Clerk invitations), create codes and keys (shown once), list them, see redemptions, revoke a code, a key or a user's Pro.
- Private gate in `middleware.ts`, with the same rules on API routes. Allowed through: signed-in users with access, browsers with a valid guest key, and the sign-in pages and webhooks.
- Emergency master key via `WORLDMONITOR_VALID_KEYS`.
- Tests: code redemption, revocation, key expiry, the private gate, admin-only access.

## Phase 4: Cloud setup
| Service | Role | Likely cost |
|---|---|---|
| Vercel | Website and API (likely the Pro plan) | about $20/month |
| Upstash Redis | Data cache | about $0–20/month |
| Convex | Accounts data, entitlements, alerts, codes | Free tier probably enough |
| Clerk | Sign-in and invitations | Free up to 10k users |
| Railway | 3 merged services (below) | about $15–40/month |
| OpenRouter | AI | Pay per use |

Railway services:
- `panoptes-relay`: AIS ship tracking, X and Telegram feeds, widget-builder AI.
- `panoptes-seeders`: every seeder on a schedule in one container.
- `panoptes-workers`: one container (supervisord) for notification relay, digests, Scenario, simulation and deep-forecast workers, company monitoring, shipping and incident webhooks.

Dropped: Cloudflare Workers, Umami, the verification desk. First deployment goes to `*.vercel.app`.

## Phase 5: Data, AI and alert keys
Add keys as they come in. A missing key just leaves its panel empty.

## Phase 6: Verification
- Test as superadmin, as a code holder, as a guest-key holder, and as a stranger (who must be blocked).
- Confirm Pro panels load, AI chat works, a test alert arrives, a digest sends, and MCP answers with a key.
- Check `/api/health` for data coverage.

## Phase 7: Domain
DNS on `panoptes.space` for `app.`, `api.` and the edition subdomains (`tech.`, `finance.`, `commodity.`, `happy.`, `energy.`) pointing at Vercel, `clerk.` for Clerk, and `mail.` plus the apex for Resend. Then update the OAuth redirect URLs. The apex itself stays free for the marketing site.

## What's needed from you (Phase 4 onward)
- **Required:** Vercel (`vercel login`), Upstash, Convex, Clerk, Railway, OpenRouter.
- **Access:** `SUPERADMIN_USER_IDS` (comma-separated Clerk user IDs) on Convex and Vercel; `CONVEX_SITE_URL` and `CONVEX_SERVER_SHARED_SECRET` on Vercel; `CLERK_SECRET_KEY` on Convex for invitations; Clerk sign-up set to restricted mode. `PANOPTES_ACCESS_GATE=off` disables the private gate.
- **Documentation:** `PANOPTES_DOCS_ORIGIN` set to the Panoptes Mintlify project's URL once that project is created.
- **Desktop releases:** GitHub Actions secrets for macOS signing and notarization (`APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `KEYCHAIN_PASSWORD`, `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID`) if signed macOS builds are wanted. Unsigned builds can still be produced.
- **Alerts:** Resend, a Telegram bot (@BotFather), optional Slack, Discord and Notion apps. Web-push keys are generated locally.
- **Free data keys:** FRED, EIA, NASA FIRMS, AISStream, Finnhub, Alpha Vantage, ACLED, Cloudflare Radar, UCDP, OpenSky.
- **Optional paid:** X API, Telegram MTProto, AviationStack.
