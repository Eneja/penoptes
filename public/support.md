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
| General support, account or billing issues | support@penoptes.space | Primary support channel for all plans |
| Enterprise, sales, custom quotas | enterprise@penoptes.space | Custom pricing, deployments, higher API limits |
| Bug reports & feature requests | https://github.com/Eneja/penoptes/issues | Public open-source repository |
| Service status & incidents | https://status.penoptes.space | Email subscription available on the page |
| In-app contact form | Form on https://app.penoptes.space/pro | Submits `POST /api/leads/v1/submit-contact`; Turnstile-protected, intended for humans in a browser — agents should email support@ instead |

## Response Expectations

- Free and Pro: best-effort support via email and GitHub. No formal SLA.
- API: best-effort support via email; include your key prefix (never the full key) and request IDs.
- Enterprise: dedicated support with committed response times, agreed per contract — contact enterprise@penoptes.space.

## Common Self-Serve Answers

- Find, create, or replace a `wm_` key: https://app.penoptes.space/docs/api-keys. Full keys are shown only once and cannot be recovered; revoke a lost key and create a replacement.
- API key rotation or limit increases: see https://app.penoptes.space/docs/usage-auth and https://app.penoptes.space/docs/usage-rate-limits, or email support@penoptes.space.
- Pricing and plans: https://app.penoptes.space/pricing.md (markdown) or `GET https://app.penoptes.space/api/product-catalog` (JSON, public).
- Billing portal (invoices, cancel/renew): sign in at https://app.penoptes.space/pro and open the customer portal.
- Delete a signed-in account: Avatar → Plan & billing → Delete account, then type DELETE. Cancelling a subscription is not account deletion. If you cannot sign in, email support@penoptes.space from the account address so support can confirm the Clerk user id. Anonymous use has no server account; clear local site data. Export remains a support request.
- Security reports: see https://app.penoptes.space/.well-known/security.txt

## Machine-Readable Summary

```json
{
  "product": "Penoptes",
  "support_email": "support@penoptes.space",
  "enterprise_email": "enterprise@penoptes.space",
  "issues_url": "https://github.com/Eneja/penoptes/issues",
  "status_url": "https://status.penoptes.space",
  "security_txt": "https://app.penoptes.space/.well-known/security.txt",
  "sla": { "free": "best-effort", "pro": "best-effort", "api": "best-effort", "enterprise": "contracted" }
}
```
