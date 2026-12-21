/**
 * #5911 — `startCheckout()` on desktop must open Dodo's hosted checkout in the
 * OS browser and must ask Dodo to return the buyer to a WEB origin.
 *
 * Two separate defects, both invisible to the existing web-path suites:
 *
 *   1. `window.location.assign(hostedCheckoutUrl)` replaced the entire Tauri
 *      WebView with Dodo's page — no tab, no back button — and ran 3DS/fraud
 *      inside an embedded WebView, the exact nesting #4449 moved away from.
 *   2. The return URL was built from `window.location.origin`, which on
 *      desktop is `tauri://localhost`. A buyer who paid was redirected to a
 *      route no browser can open, so the `?wm_checkout=return` reconciliation
 *      never ran anywhere.
 *
 * Drives the REAL `startCheckout` through the same esbuild stub harness the
 * other checkout suites use (`checkout-unparsable-success-body.test.mts`), so
 * the real hosted-URL guard, the real return-URL builders and the real
 * `external-navigation` + `tauri-bridge` modules are all exercised. Only the
 * runtime detector is stubbed, so a case states its runtime rather than
 * inferring one from a synthesised window.
 */

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { build, type Plugin } from 'esbuild';

interface TauriInvocation {
  command: string;
  payload?: Record<string, unknown>;
}

interface HarnessState {
  desktop: boolean;
  /** Simulates the native opener refusing / hanging past its timeout. */
  invokeRejects: boolean;
  /** null models a signed-out desktop user (first launch, before sign-in). */
  currentUser: { id: string; email: string } | null;
  responseStatus: number;
  /** Bodies POSTed to /api/create-checkout. */
  requestBodies: Array<Record<string, unknown>>;
  invocations: TauriInvocation[];
  /** WebView navigations — must stay empty on desktop. */
  assignedUrls: string[];
  openedWindows: string[];
  toasts: string[];
  errorToasts: string[];
  responseBody: string;
  productLoad: Promise<void>;
  onProductLoad: () => void;
  onAuthState: (state: { user: { id: string } | null }) => void;
  signInCalls: number;
  /** How the app's Clerk load settles before the opener reads the session. */
  initClerk: () => Promise<void>;
  pageShowListeners: Set<(event: { persisted: boolean }) => void>;
}

declare global {
  // eslint-disable-next-line no-var
  var __desktopCheckoutHarness: HarnessState;
}

const HOSTED_CHECKOUT_URL = 'https://checkout.dodopayments.com/buy/sess_123';
// The desktop opener looks up the signed-in account before a /pro launch, so
// that IPC call lands a few ticks after the caller returns.
async function settleOpens(): Promise<void> {
  for (let i = 0; i < 200; i++) await new Promise((resolve) => setImmediate(resolve));
}

// The account digest runs on the libuv threadpool, so a loaded runner can
// take longer than any fixed number of event-loop ticks.
async function waitForInvocations(count: number): Promise<void> {
  const deadline = Date.now() + 5_000;
  while (globalThis.__desktopCheckoutHarness.invocations.length < count && Date.now() < deadline) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

const USER_1_ACCOUNT = createHash('sha256').update('wm-desktop-checkout:user_1').digest('hex').slice(0, 16);

class MemoryStorage {
  private readonly store = new Map<string, string>();
  getItem(key: string): string | null {
    return this.store.has(key) ? (this.store.get(key) as string) : null;
  }
  setItem(key: string, value: string): void {
    this.store.set(key, String(value));
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
  clear(): void {
    this.store.clear();
  }
}

/**
 * Minimal `document` double: the desktop branch renders the "return to app"
 * toast, which the web path never reached, so the shared harness never needed
 * one. Only what `utils/toast.ts` touches is modelled.
 */
function installDocument(): void {
  const body = {
    appendChild: (el: { textContent: string }) => {
      globalThis.__desktopCheckoutHarness.toasts.push(el.textContent);
    },
  };
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      body,
      querySelector: () => null,
      getElementById: () => null,
      createElement: () => ({
        className: '',
        textContent: '',
        style: {},
        classList: { add: () => {}, remove: () => {} },
        setAttribute: () => {},
        remove: () => {},
      }),
    },
  });
  Object.defineProperty(globalThis, 'requestAnimationFrame', {
    configurable: true,
    value: (fn: () => void) => {
      fn();
      return 1;
    },
  });
}

function resetHarness(
  desktop: boolean,
  overrides: Partial<Pick<HarnessState, 'invokeRejects' | 'currentUser' | 'responseStatus' | 'responseBody' | 'initClerk'>> = {},
): void {
  globalThis.__desktopCheckoutHarness = {
    desktop,
    invokeRejects: false,
    currentUser: { id: 'user_1', email: 'buyer@example.com' },
    responseStatus: 200,
    requestBodies: [],
    invocations: [],
    assignedUrls: [],
    openedWindows: [],
    toasts: [],
    errorToasts: [],
    responseBody: JSON.stringify({ checkout_url: HOSTED_CHECKOUT_URL }),
    productLoad: Promise.resolve(),
    onProductLoad: () => {},
    onAuthState: () => {},
    signInCalls: 0,
    initClerk: async () => {},
    pageShowListeners: new Set(),
    ...overrides,
  };

  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: new MemoryStorage() });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: new MemoryStorage() });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      addEventListener: (type: string, fn: (event: { persisted: boolean }) => void) => {
        if (type === 'pageshow') globalThis.__desktopCheckoutHarness.pageShowListeners.add(fn);
      },
      removeEventListener: (type: string, fn: (event: { persisted: boolean }) => void) => {
        if (type === 'pageshow') globalThis.__desktopCheckoutHarness.pageShowListeners.delete(fn);
      },
      setInterval: () => 1,
      clearInterval: () => {},
      // The WebView origin a shipped Tauri build actually reports. On web the
      // suite uses the real dashboard origin.
      location: {
        // A VARIANT host on the web side on purpose: if it were
        // panoptes.space, the web return-origin assertion below would pass
        // even if resolveCheckoutReturnOrigin always returned the canonical
        // origin — the exact property the desktop case exists to prove.
        href: desktop ? 'tauri://localhost/index.html' : 'https://tech.panoptes.space/dashboard',
        origin: desktop ? 'tauri://localhost' : 'https://tech.panoptes.space',
        pathname: desktop ? '/index.html' : '/dashboard',
        search: '',
        hash: '',
        assign: (url: string) => {
          globalThis.__desktopCheckoutHarness.assignedUrls.push(url);
        },
      },
      open: (url: string) => {
        globalThis.__desktopCheckoutHarness.openedWindows.push(url);
        // A non-null handle models Tauri's window.open succeeding — i.e. the
        // fallback opened ANOTHER WEBVIEW, not the OS browser.
        return {} as unknown;
      },
      history: { replaceState: () => {} },
      __TAURI_INTERNALS__: {
        invoke: async (command: string, payload?: Record<string, unknown>) => {
          const harness = globalThis.__desktopCheckoutHarness;
          harness.invocations.push({ command, payload });
          if (harness.invokeRejects) throw new Error('open_url refused');
        },
      },
    },
  });
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    value: async (_url: string, init?: { body?: string }) => {
      const harness = globalThis.__desktopCheckoutHarness;
      harness.requestBodies.push(JSON.parse(init?.body ?? '{}'));
      return {
        ok: harness.responseStatus >= 200 && harness.responseStatus < 300,
        status: harness.responseStatus,
        text: async () => harness.responseBody,
        json: async () => JSON.parse(harness.responseBody),
        headers: { get: () => null },
      };
    },
  });
  installDocument();
}

const stubSources: Record<string, string> = {
  '@/bootstrap/sentry-defer': `
    export function enqueueSentryCall(fn) {
      fn({ addBreadcrumb: () => {}, captureMessage: () => {}, captureException: () => {} });
    }
  `,
  // The one behavioural knob: which runtime the case is asserting. The real
  // detector has its own coverage in tests/desktop-external-handoff.test.mts,
  // which drives it from a synthesised Tauri window.
  './desktop-runtime': `
    export const isDesktopRuntime = () => globalThis.__desktopCheckoutHarness.desktop;
  `,
  './billing': `
    export const openBillingPortal = async () => {};
    export const prereserveBillingPortalTab = () => null;
    export const requestProBusinessUpgrade = async () => { throw new Error('stub'); };
    export const requestProAnnualSwitch = async () => { throw new Error('stub'); };
    export const requestApiStarterSwitch = async () => { throw new Error('stub'); };
  `,
  './clerk': `
    export const getCurrentClerkUser = () => globalThis.__desktopCheckoutHarness.currentUser;
    export const getClerkToken = async () => 'tok_test';
    export const openSignIn = () => { globalThis.__desktopCheckoutHarness.signInCalls++; };
    export const initClerk = () => globalThis.__desktopCheckoutHarness.initClerk();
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
  './auth-state': `
    export const getAuthState = () => ({ user: globalThis.__desktopCheckoutHarness.currentUser, isPending: false });
    export const subscribeAuthState = (listener) => {
      const h = globalThis.__desktopCheckoutHarness;
      h.onAuthState = listener;
      listener({ user: h.currentUser });
      return () => {};
    };
  `,
  '@/config/products': `
    globalThis.__desktopCheckoutHarness.onProductLoad();
    await globalThis.__desktopCheckoutHarness.productLoad;
    export * from './src/config/products.ts';
  `,
  './checkout-attempt': `
    export const saveCheckoutAttempt = () => {};
    export const loadCheckoutAttempt = () => null;
    export const clearCheckoutAttempt = () => {};
  `,
  './checkout-error-toast': `
    export const showCheckoutErrorToast = (m) => globalThis.__desktopCheckoutHarness.errorToasts.push(m);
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
  name: 'desktop-checkout-harness',
  setup(buildApi) {
    buildApi.onResolve({ filter: /.*/ }, (args) =>
      Object.hasOwn(stubSources, args.path) ? { path: args.path, namespace: 'dch-stub' } : null,
    );
    buildApi.onLoad({ filter: /.*/, namespace: 'dch-stub' }, (args) => ({
      contents: stubSources[args.path],
      loader: 'js',
      // Lets a stub re-export the real module it partially replaces.
      resolveDir: process.cwd(),
    }));
  },
};

async function loadCheckoutModule(): Promise<{
  startCheckout: (productId: string) => Promise<boolean>;
  resumePendingCheckout: () => Promise<boolean>;
  initCheckoutWatchers: () => void;
  capturePendingCheckoutIntentFromUrl: () => unknown;
  DESKTOP_CHECKOUT_HANDOFF_MESSAGE: string;
}> {
  const result = await build({
    absWorkingDir: process.cwd(),
    stdin: {
      contents:
        `export { startCheckout, resumePendingCheckout, initCheckoutWatchers, capturePendingCheckoutIntentFromUrl, DESKTOP_CHECKOUT_HANDOFF_MESSAGE } from './src/services/checkout.ts';`,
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

// A successful web redirect holds the checkout guard until the page leaves or
// a 15 s timer fires. Return the buyer from the back-forward cache after each
// test so that timer never outlives it.
afterEach(() => {
  const listeners = globalThis.__desktopCheckoutHarness?.pageShowListeners;
  for (const fn of [...(listeners ?? [])]) fn({ persisted: true });
});

const PENDING_CHECKOUT_KEY = 'wm-pending-checkout';
const PRODUCT_ID = 'pdt_0Nbtt71uObulf7fGXhQup';

function pendingIntent(productId = PRODUCT_ID) {
  return { productId, savedByUserId: 'user_1', savedAt: Date.now() };
}

async function deferredResume() {
  resetHarness(false);
  const h = globalThis.__desktopCheckoutHarness;
  const load = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  h.productLoad = load.promise;
  h.onProductLoad = started.resolve;
  const checkout = await loadCheckoutModule();
  checkout.initCheckoutWatchers();
  sessionStorage.setItem(PENDING_CHECKOUT_KEY, JSON.stringify(pendingIntent()));
  const result = checkout.resumePendingCheckout();
  await started.promise;
  return { h, checkout, load, result };
}

// `location.assign` only starts navigation: the dashboard stays clickable
// until Dodo's page loads. Releasing the guard on return let a second click
// create a second Dodo session (same-account pairs 1-3 s apart in
// checkoutSessionEvents).
