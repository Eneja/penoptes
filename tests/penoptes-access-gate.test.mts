import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import middleware from '../middleware.ts';
import { decideAccess, validateGuestKey } from '../server/_shared/penoptes-access.ts';
import { penoptesDocsOrigin } from '../server/_shared/penoptes-docs.ts';

const ENV_KEYS = [
  'VERCEL',
  'CONVEX_SITE_URL',
  'CONVEX_SERVER_SHARED_SECRET',
  'PENOPTES_ACCESS_GATE',
  'PENOPTES_DOCS_ORIGIN',
  'WORLDMONITOR_VALID_KEYS',
  'UPSTASH_REDIS_REST_URL',
  'UPSTASH_REDIS_REST_TOKEN',
];
const saved = new Map(ENV_KEYS.map((key) => [key, process.env[key]]));
const originalFetch = globalThis.fetch;

function enableGate(): void {
  process.env.VERCEL = '1';
  process.env.CONVEX_SITE_URL = 'https://convex.example.test';
  process.env.CONVEX_SERVER_SHARED_SECRET = 'shared-secret-for-tests-123456';
  delete process.env.PENOPTES_ACCESS_GATE;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
}

afterEach(() => {
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  globalThis.fetch = originalFetch;
});

function html(path: string, headers: Record<string, string> = {}): Request {
  return new Request(`https://app.penoptes.space${path}`, {
    headers: { accept: 'text/html', 'user-agent': 'Mozilla/5.0', ...headers },
  });
}

describe('Penoptes private gate', () => {
  it('redirects a visitor without access to the access page', async () => {
    enableGate();
    globalThis.fetch = (async () => Response.json({ valid: false })) as typeof fetch;
    const response = await middleware(html('/dashboard?view=mena'));
    assert.equal(response?.status, 302);
    const location = new URL(response!.headers.get('location')!);
    assert.equal(location.pathname, '/access');
    assert.equal(location.searchParams.get('next'), '/dashboard?view=mena');
  });

  it('refuses API requests without access', async () => {
    enableGate();
    globalThis.fetch = (async () => Response.json({ valid: false })) as typeof fetch;
    const response = await middleware(new Request('https://app.penoptes.space/api/bootstrap'));
    assert.equal(response?.status, 401);
    assert.equal((await response!.json()).code, 'access_required');
  });

  it('refuses static data files without access', async () => {
    enableGate();
    globalThis.fetch = (async () => Response.json({ valid: false })) as typeof fetch;
    const response = await middleware(new Request('https://app.penoptes.space/data/countries.json'));
    assert.equal(response?.status, 401);
  });

  it('keeps the access page and its scripts reachable', async () => {
    enableGate();
    const calls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      calls.push(String(input instanceof Request ? input.url : input));
      return Response.json({ valid: false });
    }) as typeof fetch;
    for (const path of ['/access', '/admin', '/api/access/status', '/assets/access-abc.js', '/legal/terms.pdf', '/docs/privacy', '/docs/zh/terms']) {
      const response = await middleware(html(path));
      assert.notEqual(response?.status, 401, path);
      assert.notEqual(response?.headers.get('location')?.includes('/access?'), true, path);
    }
  });

  it('lets an operator key through', async () => {
    enableGate();
    process.env.WORLDMONITOR_VALID_KEYS = 'operator-key-1';
    const decision = await decideAccess(new Request('https://app.penoptes.space/api/bootstrap', {
      headers: { 'x-worldmonitor-key': 'operator-key-1' },
    }));
    assert.deepEqual(decision, { allowed: true, kind: 'operator' });
  });

  it('accepts a valid guest key and rejects malformed keys without a lookup', async () => {
    enableGate();
    let lookups = 0;
    globalThis.fetch = (async () => {
      lookups++;
      return Response.json({ valid: true, id: 'key1', planKey: 'pro_monthly', tier: 1, features: { tier: 1 }, expiresAt: null });
    }) as typeof fetch;
    const key = `pnx_${'a'.repeat(40)}`;
    const decision = await decideAccess(new Request('https://app.penoptes.space/dashboard', {
      headers: { cookie: `pnx-guest-key=${key}` },
    }));
    assert.equal(decision.allowed, true);
    assert.equal(decision.kind, 'guest');
    assert.equal(lookups, 1);

    assert.deepEqual(await validateGuestKey('pnx_short'), { valid: false });
    assert.equal(lookups, 1);
  });

  it('can be switched off explicitly', async () => {
    enableGate();
    process.env.PENOPTES_ACCESS_GATE = 'off';
    const response = await middleware(html('/dashboard'));
    assert.notEqual(response?.status, 401);
  });
});

describe('Penoptes documentation', () => {
  it('does not use the upstream World Monitor documentation', async () => {
    delete process.env.PENOPTES_DOCS_ORIGIN;
    const requested: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      requested.push(String(input instanceof Request ? input.url : input));
      return new Response('upstream');
    }) as typeof fetch;
    process.env.PENOPTES_ACCESS_GATE = 'off';
    const legal = await middleware(html('/docs/privacy'));
    assert.equal(legal?.status, 302);
    assert.equal(new URL(legal!.headers.get('location')!).pathname, '/legal/privacy.pdf');

    const page = await middleware(html('/docs/documentation'));
    assert.equal(page?.status, 200);
    assert.match(await page!.text(), /Penoptes documentation/);
    assert.equal(requested.some((url) => url.includes('worldmonitor.mintlify.dev')), false);
  });

  it('ignores a documentation origin that points at upstream', () => {
    process.env.PENOPTES_DOCS_ORIGIN = 'https://worldmonitor.mintlify.dev';
    assert.equal(penoptesDocsOrigin(), null);
    process.env.PENOPTES_DOCS_ORIGIN = 'https://penoptes.mintlify.app/';
    assert.equal(penoptesDocsOrigin(), 'https://penoptes.mintlify.app');
  });
});
