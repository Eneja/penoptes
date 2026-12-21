/**
 * End-to-end regression for WORLDMONITOR-XV: POST /api/create-checkout
 * answered HTTP 200 with a body that was not valid JSON.
 *
 * The old success path ran a bare `await resp.json()`, so the parse threw a
 * raw browser DOMException (Safari: `SyntaxError: The string did not match
 * the expected pattern.`, code 12). That exception skipped the deliberately
 * built contract-violation reporter and landed in the generic catch, which
 * meant the event was tagged `action: exception`, carried NO upstream
 * snapshot, and was phrased differently by every browser engine — so one
 * bug fragmented across a Sentry fingerprint per engine and nothing
 * recorded what the 200 body actually was.
 *
 * Drives the REAL startCheckout through an esbuild stub harness (mirroring
 * tests/checkout-overlay-lifecycle.test.mts) with the REAL checkout-errors
 * and checkout-sentry-policy modules bundled in, so parsing, redaction and
 * the emit policy are all genuinely exercised rather than stubbed.
 */

import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
// A successful web redirect holds the checkout guard until the page leaves
// or a 15 s timer fires. Return the buyer from the back-forward cache after
// each test so that timer never outlives it.
type PageShowListener = (event: { persisted: boolean }) => void;
const pageShowListeners = new Set<PageShowListener>();
afterEach(() => {
  for (const fn of [...pageShowListeners]) fn({ persisted: true });
  pageShowListeners.clear();
});

import { build, type Plugin } from 'esbuild';

interface CapturedReport {
  message: string;
  level?: string;
  tags?: Record<string, string>;
  extra?: Record<string, unknown>;
}

interface HarnessState {
  reports: CapturedReport[];
  assignedUrls: string[];
  checkoutEffects: string[];
  toastMessages: string[];
  fetchCalls: number;
  currentUser: { id: string; email: string } | null;
  /** Body + headers the stub fetch should answer the create-checkout POST with. */
  responseBody: string;
  responseHeaders: Record<string, string>;
  responseStatus: number;
  /** When set, text() rejects — models a stream that dies mid-read. */
  failBodyRead?: boolean;
}

declare global {
  // eslint-disable-next-line no-var
  var __xvHarness: HarnessState;
}

class MemoryStorage {
  private readonly store = new Map<string, string>();
  constructor(private readonly onSet?: (key: string) => void) {}
  getItem(key: string): string | null {
    return this.store.has(key) ? (this.store.get(key) as string) : null;
  }
  setItem(key: string, value: string): void {
    this.store.set(key, String(value));
    this.onSet?.(key);
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
  clear(): void {
    this.store.clear();
  }
}

function installBrowserGlobals(): void {
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: new MemoryStorage((key) => globalThis.__xvHarness.checkoutEffects.push(`session:${key}`)),
  });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: new MemoryStorage() });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      addEventListener: (type: string, fn: PageShowListener) => {
        if (type === 'pageshow') pageShowListeners.add(fn);
      },
      removeEventListener: (type: string, fn: PageShowListener) => {
        if (type === 'pageshow') pageShowListeners.delete(fn);
      },
      setInterval: () => 1,
      clearInterval: () => {},
      location: {
        href: 'https://panoptes.space/dashboard',
        origin: 'https://panoptes.space',
        pathname: '/dashboard',
        search: '',
        hash: '',
        assign: (url: string) => {
          globalThis.__xvHarness.assignedUrls.push(url);
          globalThis.__xvHarness.checkoutEffects.push(`navigate:${url}`);
        },
      },
      history: { replaceState: () => {} },
    },
  });
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    value: async () => {
      const harness = globalThis.__xvHarness;
      harness.fetchCalls += 1;
      // A faithful Response double: real ones always expose text(), and
      // text() never rejects on a malformed payload — only json() does.
      // That asymmetry is the whole point of the fix.
      return {
        ok: harness.responseStatus >= 200 && harness.responseStatus < 300,
        status: harness.responseStatus,
        text: async () => {
          if (harness.failBodyRead) throw new TypeError('network error');
          return harness.responseBody;
        },
        json: async () => JSON.parse(harness.responseBody),
        headers: { get: (name: string) => harness.responseHeaders[name.toLowerCase()] ?? null },
      };
    },
  });
}

function resetHarness(
  responseBody: string,
  responseHeaders: Record<string, string> = {},
  currentUser: HarnessState['currentUser'] = { id: 'user_1', email: 'pro@example.com' },
  responseStatus = 200,
): void {
  globalThis.__xvHarness = {
    reports: [],
    assignedUrls: [],
    checkoutEffects: [],
    toastMessages: [],
    fetchCalls: 0,
    currentUser,
    responseBody,
    responseHeaders,
    responseStatus,
  };
  installBrowserGlobals();
}

const stubSources: Record<string, string> = {
  // Records the full Sentry payload so the test can assert on tags + extra.
  '@/bootstrap/sentry-defer': `
    export function enqueueSentryCall(fn) {
      fn({
        addBreadcrumb: () => {},
        captureMessage: (message, payload) => globalThis.__xvHarness.reports.push({ message, ...payload }),
        captureException: (err, payload) => globalThis.__xvHarness.reports.push({ message: String(err && err.message || err), ...payload }),
      });
    }
  `,
  './billing': `
    export const openBillingPortal = async () => {};
    export const prereserveBillingPortalTab = () => null;
    export const requestProBusinessUpgrade = async () => { throw new Error('stub'); };
    export const requestProAnnualSwitch = async () => { throw new Error('stub'); };
    export const requestApiStarterSwitch = async () => { throw new Error('stub'); };
  `,
  './clerk': `
    export const getCurrentClerkUser = () => globalThis.__xvHarness.currentUser;
    export const getClerkToken = async () => 'tok_test';
    export const openSignIn = () => globalThis.__xvHarness.checkoutEffects.push('openSignIn');
    export const initClerk = async () => {};
    export const isClerkAuthEnabled = () => true;
    export const isClerkReady = () => true;
    export const getClerkHydrationError = () => null;
  `,
  './analytics': `
    export const trackCheckoutStart = (_productId, _authed, surface, _attribution, context) => (
      context ?? { eventSurface: surface, origin: { kind: 'dashboard' } }
    );
    export const trackCheckoutUnavailable = () => {};
    export const trackCheckoutEntitlementTimeout = () => {};
  `,
  // #5911 pulled the desktop detector into checkout.ts (desktop routes
  // checkout to the OS browser). Stubbed so these web-path suites STATE their
  // runtime rather than inferring it from a synthesised window.
  './desktop-runtime': `
    export const isDesktopRuntime = () => false;
  `,
  './auth-state': `
    export const getAuthState = () => ({ user: globalThis.__xvHarness.currentUser, isPending: false });
    export const subscribeAuthState = () => () => {};
  `,
  './checkout-attempt': `
    export const saveCheckoutAttempt = () => globalThis.__xvHarness.checkoutEffects.push('saveCheckoutAttempt');
    export const loadCheckoutAttempt = () => null;
    export const clearCheckoutAttempt = () => {};
  `,
  './checkout-error-toast': `
    export const showCheckoutErrorToast = (message) => globalThis.__xvHarness.toastMessages.push(message);
  `,
  './entitlements': `
    export const isEntitled = () => false;
    export const onEntitlementChange = () => () => {};
    export const getEntitlementState = () => null;
    export const getEntitlementVerificationStatus = () => 'pending';
  `,
  './checkout-banner-state': `
    export const CLASSIC_AUTO_DISMISS_MS = 5000;
    export const EXTENDED_UNLOCK_TIMEOUT_MS = 30000;
    export const ENTITLEMENT_POLL_MS = 1000;
    export const LATE_ACTIVATION_GRACE_MS = 300000;
    export const CLERK_HYDRATION_RETRY_DELAYS_MS = [2000, 5000];
    export const SIGN_IN_REQUIRED_SETTLE_MS = 2000;
    export const maskEmail = (email) => email ?? null;
    export const setCheckoutActivationPending = () => {};
  `,
  './referral-capture': `
    export const loadActiveReferral = () => null;
    // Re-exported real, never faked: startCheckout gates its outgoing
    // referral on this, so a stub that always returns true would make any
    // referral assertion in this harness vacuous (#6493).
    export { isAffiliateCode } from './src/services/referral-capture.ts';
  `,
  './checkout-duplicate-dialog': `
    export const showDuplicateSubscriptionDialog = () => {};
  `,
  './checkout-pending-dialog': `
    export const showCheckoutPendingDialog = () => {};
  `,
  './checkout-plan-names': `
    export const resolvePlanDisplayName = () => 'Pro';
  `,
};

const harnessPlugin: Plugin = {
  name: 'xv-harness',
  setup(buildApi) {
    buildApi.onResolve({ filter: /.*/ }, (args) =>
      Object.hasOwn(stubSources, args.path) ? { path: args.path, namespace: 'xv-stub' } : null,
    );
    buildApi.onLoad({ filter: /.*/, namespace: 'xv-stub' }, (args) => ({
      contents: stubSources[args.path],
      loader: 'js',
      // Lets a stub re-export the real module it partially replaces.
      resolveDir: process.cwd(),
    }));
  },
};

async function loadCheckoutModule(): Promise<{ startCheckout: (productId: string) => Promise<boolean> }> {
  const result = await build({
    absWorkingDir: process.cwd(),
    stdin: {
      contents: `export { startCheckout } from './src/services/checkout.ts';`,
      resolveDir: process.cwd(),
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    write: false,
    define: { 'import.meta.env.VITE_DODO_ENVIRONMENT': '"test_mode"' },
    plugins: [harnessPlugin],
  });
  const dataUrl = `data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`;
  return await import(`${dataUrl}#${Date.now()}-${Math.random()}`);
}

function soleReport(): CapturedReport {
  const { reports } = globalThis.__xvHarness;
  assert.equal(reports.length, 1, `expected exactly one Sentry report, got ${reports.length}`);
  return reports[0];
}
