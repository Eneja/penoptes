import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { isTrustedReturnUrlOrigin } from '../convex/payments/returnUrlOrigin.ts';

/**
 * WORLDMONITOR-K7 / -Q4: `_createCheckoutSession()` enumerated the origins allowed
 * as a post-payment `returnUrl`, but the list drifted from the set of hosts that
 * actually serve the app. Vercel serves the deployment on EVERY attached domain, so
 * `https://api.penoptes.space/dashboard` returns the real dashboard (verified HTTP
 * 200, `<title>Penoptes - Real-Time Global Intelligence Dashboard</title>`)
 * while `api.penoptes.space` was absent from the allowlist. 12 distinct signed-in
 * users were handed a 500 from /api/create-checkout instead of a Dodo checkout page.
 *
 * The guard exists to stop open redirects, so widening it to a blanket
 * `*.penoptes.space` suffix match is NOT safe: several subdomains are vendor-owned
 * CNAMEs (clerk., abacus.) and must never be post-payment redirect targets. The list
 * stays enumerated; these tests pin both directions.
 */

describe('checkout returnUrl origin allowlist', () => {
  it('accepts the API host, which serves the app on every Vercel-attached domain', () => {
    // Red before the fix: api.penoptes.space was missing from allowedOrigins.
    assert.equal(isTrustedReturnUrlOrigin('https://api.penoptes.space'), true);
  });

  it('accepts the apex, www, app and every variant host', () => {
    for (const origin of [
      'https://penoptes.space',
      'https://app.penoptes.space',
      'https://app.penoptes.space',
      'https://tech.penoptes.space',
      'https://finance.penoptes.space',
      'https://commodity.penoptes.space',
      'https://happy.penoptes.space',
      'https://energy.penoptes.space',
    ]) {
      assert.equal(isTrustedReturnUrlOrigin(origin), true, `expected trusted: ${origin}`);
    }
  });

  it('rejects vendor-owned penoptes.space subdomains', () => {
    // These resolve to third-party infrastructure (Clerk, Umami). A suffix-based
    // widening would silently make them valid redirect targets.
    for (const origin of [
      'https://clerk.penoptes.space',
      'https://abacus.penoptes.space',
    ]) {
      assert.equal(isTrustedReturnUrlOrigin(origin), false, `expected rejected: ${origin}`);
    }
  });

  it('rejects look-alike and hostile origins', () => {
    for (const origin of [
      'https://evilpenoptes.space',
      'https://penoptes.space.evil.com',
      'https://app.penoptes.space.evil.com',
      'http://penoptes.space',
      'https://attacker.example.com',
      'https://penoptes.space:8443',
      '',
    ]) {
      assert.equal(isTrustedReturnUrlOrigin(origin), false, `expected rejected: ${origin}`);
    }
  });
});
