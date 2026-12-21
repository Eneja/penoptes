import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isTrustedReturnUrlOrigin } from '../convex/payments/returnUrlOrigin.ts';

/**
 * WORLDMONITOR-K7 / -Q4: `_createCheckoutSession()` enumerated the origins allowed
 * as a post-payment `returnUrl`, but the list drifted from the set of hosts that
 * actually serve the app. Vercel serves the deployment on EVERY attached domain, so
 * `https://api.panoptes.space/dashboard` returns the real dashboard (verified HTTP
 * 200, `<title>Panoptes - Real-Time Global Intelligence Dashboard</title>`)
 * while `api.panoptes.space` was absent from the allowlist. 12 distinct signed-in
 * users were handed a 500 from /api/create-checkout instead of a Dodo checkout page.
 *
 * The guard exists to stop open redirects, so widening it to a blanket
 * `*.panoptes.space` suffix match is NOT safe: several subdomains are vendor-owned
 * CNAMEs (clerk., abacus.) and must never be post-payment redirect targets. The list
 * stays enumerated; these tests pin both directions.
 */

describe('checkout returnUrl origin allowlist', () => {
  it('accepts the API host, which serves the app on every Vercel-attached domain', () => {
    // Red before the fix: api.panoptes.space was missing from allowedOrigins.
    assert.equal(isTrustedReturnUrlOrigin('https://api.panoptes.space'), true);
  });

  it('accepts the apex, www, app and every variant host', () => {
    for (const origin of [
      'https://panoptes.space',
      'https://app.panoptes.space',
      'https://app.panoptes.space',
      'https://tech.panoptes.space',
      'https://finance.panoptes.space',
      'https://commodity.panoptes.space',
      'https://happy.panoptes.space',
      'https://energy.panoptes.space',
    ]) {
      assert.equal(isTrustedReturnUrlOrigin(origin), true, `expected trusted: ${origin}`);
    }
  });

  it('rejects vendor-owned panoptes.space subdomains', () => {
    // These resolve to third-party infrastructure (Clerk, Umami). A suffix-based
    // widening would silently make them valid redirect targets.
    for (const origin of [
      'https://clerk.panoptes.space',
      'https://abacus.panoptes.space',
    ]) {
      assert.equal(isTrustedReturnUrlOrigin(origin), false, `expected rejected: ${origin}`);
    }
  });

  it('rejects look-alike and hostile origins', () => {
    for (const origin of [
      'https://evilpanoptes.space',
      'https://panoptes.space.evil.com',
      'https://app.panoptes.space.evil.com',
      'http://panoptes.space',
      'https://attacker.example.com',
      'https://panoptes.space:8443',
      '',
    ]) {
      assert.equal(isTrustedReturnUrlOrigin(origin), false, `expected rejected: ${origin}`);
    }
  });
});
