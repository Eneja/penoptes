---
title: "Penoptes support and contact"
description: "Support contacts, service status, and issue reporting."
canonical: "https://app.penoptes.space/support.md"
---

# Support & Contact - Penoptes

Last updated: July 5, 2026

How to reach Penoptes, by concern. Human-readable version: https://app.penoptes.space/docs/support

## Channels

| Concern | Channel | Notes |
| --- | --- | --- |
| General support and account issues | support@penoptes.space | Primary support channel |
| Legal matters | legal@penoptes.space | Legal and privacy questions |
| Bug reports & feature requests | https://github.com/Eneja/penoptes/issues | Public open-source repository |
| Service status & incidents | https://status.penoptes.space | Email subscription available on the page |
| In-app contact form | Form on https://app.penoptes.space/access | Submits `POST /api/leads/v1/submit-contact`; Turnstile-protected, intended for humans in a browser — agents should email support@ instead |

## Response Expectations

- Accounts and guest keys: best-effort support via email and GitHub. No formal SLA.
- API: best-effort support via email; include your key prefix (never the full key) and request IDs.

## Common Self-Serve Answers

- Find, create, or replace a `wm_` key: https://app.penoptes.space/docs/api-keys. Full keys are shown only once and cannot be recovered; revoke a lost key and create a replacement.
- API key rotation or limit increases: see https://app.penoptes.space/docs/usage-auth and https://app.penoptes.space/docs/usage-rate-limits, or email support@penoptes.space.
- Access information: https://app.penoptes.space/access (markdown) or `GET https://app.penoptes.space/api/product-catalog` (JSON, public).
- Access codes and guest keys: enter them at https://app.penoptes.space/access. Penoptes has no paid plans or billing portal.
- Delete a signed-in account: Avatar → Access → Delete account, then type DELETE. If you cannot sign in, email support@penoptes.space from the account address so support can confirm the Clerk user id. Anonymous use has no server account; clear local site data. Export remains a support request.
- Security reports: see https://app.penoptes.space/.well-known/security.txt

## Machine-Readable Summary

```json
{
  "product": "Penoptes",
  "support_email": "support@penoptes.space",
  "legal_email": "legal@penoptes.space",
  "issues_url": "https://github.com/Eneja/penoptes/issues",
  "status_url": "https://status.penoptes.space",
  "security_txt": "https://app.penoptes.space/.well-known/security.txt",
  "sla": { "accounts": "best-effort", "api": "best-effort" }
}
```
