/**
 * Panoptes has no payments. Checkout, plan changes, billing links and upgrade
 * prompts open the access page, and none of them contacts a payment provider.
 */

import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { build, type Plugin } from 'esbuild';

interface HarnessState {
  openedUrls: string[];
  assignedUrls: string[];
  fetchUrls: string[];
  reservedTabUrls: string[];
}

declare global {
  // eslint-disable-next-line no-var
  var __panoptesNoPayments: HarnessState;
}

class MemoryStorage {
  private readonly store = new Map<string, string>();
  getItem(key: string): string | null { return this.store.has(key) ? (this.store.get(key) as string) : null; }
  setItem(key: string, value: string): void { this.store.set(key, String(value)); }
  removeItem(key: string): void { this.store.delete(key); }
  clear(): void { this.store.clear(); }
}

beforeEach(() => {
  globalThis.__panoptesNoPayments = { openedUrls: [], assignedUrls: [], fetchUrls: [], reservedTabUrls: [] };
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: new MemoryStorage() });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: new MemoryStorage() });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      addEventListener: () => {},
      removeEventListener: () => {},
      setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
      clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
      setInterval: () => 1,
      clearInterval: () => {},
      open: (url: string) => {
        globalThis.__panoptesNoPayments.openedUrls.push(url);
        return null;
      },
      location: {
        href: 'https://app.panoptes.space/dashboard',
        origin: 'https://app.panoptes.space',
        pathname: '/dashboard',
        search: '',
        hash: '',
        assign: (url: string) => globalThis.__panoptesNoPayments.assignedUrls.push(url),
      },
      history: { replaceState: () => {} },
    },
  });
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      getElementById: () => null,
      createElement: () => ({ style: {}, setAttribute: () => {}, appendChild: () => {}, addEventListener: () => {} }),
      body: { appendChild: () => {} },
    },
  });
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    value: async (url: string) => {
      globalThis.__panoptesNoPayments.fetchUrls.push(String(url));
      throw new Error(`unexpected network request to ${url}`);
    },
  });
});

const stubSources: Record<string, string> = {
  '@/bootstrap/sentry-defer': `
    export function enqueueSentryCall(fn) {
      fn({ addBreadcrumb: () => {}, captureMessage: () => {}, captureException: () => {} });
    }
  `,
  '@/services/external-navigation': `
    export async function openExternalUrl(url) {
      globalThis.__panoptesNoPayments.openedUrls.push(url);
      return 'opened';
    }
    export function prereserveExternalTab() { return null; }
  `,
  '@/services/checkout-error-toast': `
    export function showCheckoutErrorToast() {}
  `,
};

const harnessPlugin: Plugin = {
  name: 'panoptes-no-payments-harness',
  setup(buildApi) {
    buildApi.onResolve({ filter: /.*/ }, (args) =>
      Object.hasOwn(stubSources, args.path) ? { path: args.path, namespace: 'pnp-stub' } : null,
    );
    buildApi.onLoad({ filter: /.*/, namespace: 'pnp-stub' }, (args) => ({
      contents: stubSources[args.path],
      loader: 'js',
      resolveDir: process.cwd(),
    }));
  },
};

async function loadModules(): Promise<{
  checkout: typeof import('../src/services/checkout.ts');
  billing: typeof import('../src/services/billing.ts');
  upgrade: typeof import('../src/services/upgrade-flow.ts');
  boot: typeof import('../src/services/checkout-boot-state.ts');
}> {
  const result = await build({
    absWorkingDir: process.cwd(),
    stdin: {
      contents: `
        export * as checkout from './src/services/checkout.ts';
        export * as billing from './src/services/billing.ts';
        export * as upgrade from './src/services/upgrade-flow.ts';
        export * as boot from './src/services/checkout-boot-state.ts';
      `,
      resolveDir: process.cwd(),
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    write: false,
    define: { 'import.meta.env': '{}', 'import.meta.env.VITE_DODO_ENVIRONMENT': '"test_mode"' },
    plugins: [harnessPlugin],
  });
  const dataUrl = `data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`;
  return await import(`${dataUrl}#${Date.now()}-${Math.random()}`);
}

const ACCESS_URL = 'https://app.panoptes.space/access';

function assertOnlyAccessOpened(): void {
  const state = globalThis.__panoptesNoPayments;
  assert.deepEqual(state.openedUrls, [], 'the access page must not open in a new tab');
  assert.deepEqual(state.assignedUrls, [ACCESS_URL], 'the access page opens in the current tab');
  assert.deepEqual(state.fetchUrls, [], 'no payment or other network request is sent');
}

describe('Panoptes checkout entry points open the access page', () => {
  it('startCheckout opens the access page without contacting a payment provider', async () => {
    const { checkout } = await loadModules();
    const opened = await checkout.startCheckout('prod_monthly' as never, { referralCode: 'affiliate1' });
    assert.equal(opened, true);
    assertOnlyAccessOpened();
  });

  for (const name of ['startProAnnualSwitch', 'startProBusinessUpgrade'] as const) {
    it(`${name} opens the access page`, async () => {
      const { checkout } = await loadModules();
      let fallbackCalls = 0;
      await checkout[name]('pro_annual', () => { fallbackCalls++; });
      assertOnlyAccessOpened();
      assert.equal(fallbackCalls, 0);
    });
  }

  it('startApiStarterSwitch opens the access page', async () => {
    const { checkout } = await loadModules();
    assert.equal(await checkout.startApiStarterSwitch(), 'shown');
    assertOnlyAccessOpened();
  });

  it('the shared upgrade prompt opens the access page', async () => {
    const { upgrade } = await loadModules();
    await upgrade.openUpgradePlans();
    assertOnlyAccessOpened();
  });

  it('resumePendingCheckout discards a stored intent without opening any page', async () => {
    const { checkout, boot } = await loadModules();
    boot.savePendingCheckoutIntent({ productId: 'prod_monthly' });
    assert.ok(boot.loadPendingCheckoutIntent());

    assert.equal(await checkout.resumePendingCheckout(), false);

    assert.equal(boot.loadPendingCheckoutIntent(), null);
    assert.deepEqual(globalThis.__panoptesNoPayments.openedUrls, []);
    assert.deepEqual(globalThis.__panoptesNoPayments.assignedUrls, []);
    assert.deepEqual(globalThis.__panoptesNoPayments.fetchUrls, []);
  });
});

describe('Panoptes billing links open the access page', () => {
  it('openBillingPortal navigates the current window to the access page', async () => {
    const { billing } = await loadModules();
    const result = await billing.openBillingPortal();
    assert.deepEqual(result, { outcome: 'opened', url: ACCESS_URL });
    assert.deepEqual(globalThis.__panoptesNoPayments.assignedUrls, [ACCESS_URL]);
    assert.deepEqual(globalThis.__panoptesNoPayments.fetchUrls, []);
  });

  it('openBillingPortal uses a tab reserved by the click handler', async () => {
    const { billing } = await loadModules();
    const tab = { closed: false, location: { href: 'about:blank' } };
    await billing.openBillingPortal(tab as unknown as Window);
    assert.equal(tab.location.href, ACCESS_URL);
    assert.deepEqual(globalThis.__panoptesNoPayments.assignedUrls, []);
  });
});
