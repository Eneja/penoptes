---
title: "Panoptes support and contact"
description: "Support contacts, service status, and issue reporting."
canonical: "https://app.panoptes.space/support.md"
---

# Support & Contact - Panoptes

Last updated: July 5, 2026

How to reach Panoptes, by concern. Human-readable version: https://app.panoptes.space/docs/support

## Channels

| Concern | Channel | Notes |
| --- | --- | --- |
| General support and account issues | support@panoptes.space | Primary support channel |
| Legal matters | legal@panoptes.space | Legal and privacy questions |
| Bug reports & feature requests | https://github.com/Eneja/panoptes/issues | Public open-source repository |
| Service status & incidents | https://status.panoptes.space | Email subscription available on the page |
| In-app contact form | Form on https://app.panoptes.space/access | Submits `POST /api/leads/v1/submit-contact`; Turnstile-protected, intended for humans in a browser — agents should email support@ instead |

## Response Expectations

- Accounts and guest keys: best-effort support via email and GitHub. No formal SLA.
- API: best-effort support via email; include your key prefix (never the full key) and request IDs.

## Common Self-Serve Answers

- Find, create, or replace a `wm_` key: https://app.panoptes.space/docs/api-keys. Full keys are shown only once and cannot be recovered; revoke a lost key and create a replacement.
- API key rotation or limit increases: see https://app.panoptes.space/docs/usage-auth and https://app.panoptes.space/docs/usage-rate-limits, or email support@panoptes.space.
- Access information: https://app.panoptes.space/access (markdown) or `GET https://app.panoptes.space/api/product-catalog` (JSON, public).
- Access codes and guest keys: enter them at https://app.panoptes.space/access. Panoptes has no paid plans or billing portal.
- Delete a signed-in account: Avatar → Access → Delete account, then type DELETE. If you cannot sign in, email support@panoptes.space from the account address so support can confirm the Clerk user id. Anonymous use has no server account; clear local site data. Export remains a support request.
- Security reports: see https://app.panoptes.space/.well-known/security.txt

## Machine-Readable Summary

```json
{
  "product": "Panoptes",
  "support_email": "support@panoptes.space",
  "legal_email": "legal@panoptes.space",
  "issues_url": "https://github.com/Eneja/panoptes/issues",
  "status_url": "https://status.panoptes.space",
  "security_txt": "https://app.panoptes.space/.well-known/security.txt",
  "sla": { "accounts": "best-effort", "api": "best-effort" }
}
```
