/**
 * Checkout entry points for the dashboard.
 *
 * Penoptes has no payments. Checkout and plan-change requests open the
 * access page, where a user enters an access code or a guest key.
 */

import type { DodoProductId } from '@/config/products';
import { enqueueSentryCall } from '@/bootstrap/sentry-defer';
import {
  getClerkHydrationError,
  getCurrentClerkUser,
  initClerk,
  isClerkAuthEnabled,
  isClerkReady,
  openSignIn,
} from './clerk';
import { getAuthState, subscribeAuthState } from './auth-state';
import {
  clearPendingCheckoutIntent,
  consumePostCheckoutFlag,
  capturePendingCheckoutIntentFromUrl,
  initCheckoutWatchers,
  loadPendingCheckoutIntent,
  type PendingCheckoutIntent,
} from './checkout-boot-state';
import {
  type CheckoutError,
  type CheckoutErrorCode,
} from './checkout-errors';
import {
  getEntitlementState,
  getEntitlementVerificationStatus,
  isEntitled,
  onEntitlementChange,
} from './entitlements';
import {
  CLASSIC_AUTO_DISMISS_MS,
  CLERK_HYDRATION_RETRY_DELAYS_MS,
  ENTITLEMENT_POLL_MS,
  EXTENDED_UNLOCK_TIMEOUT_MS,
  LATE_ACTIVATION_GRACE_MS,
  SIGN_IN_REQUIRED_SETTLE_MS,
  maskEmail,
  setCheckoutActivationPending,
  type CheckoutSuccessBannerState,
} from './checkout-banner-state';
import {
  startEntitlementWait,
  type EntitlementWaitTimeoutReason,
} from './checkout-entitlement-wait';
import {
  trackCheckoutEntitlementTimeout,
  type CheckoutAttribution,
  type CheckoutContext,
  type CheckoutSurface,
} from './analytics';

export {
  EXTENDED_UNLOCK_TIMEOUT_MS,
  maskEmail,
  type CheckoutSuccessBannerState,
} from './checkout-banner-state';

export {
  saveCheckoutAttempt,
  loadCheckoutAttempt,
  clearCheckoutAttempt,
  type CheckoutAttempt,
  type CheckoutAttemptClearReason,
} from './checkout-attempt';

export {
  consumePostCheckoutFlag,
  initCheckoutWatchers,
  capturePendingCheckoutIntentFromUrl,
  type PendingCheckoutIntent,
};

/**
 * The desktop "return to app" step (#5911). Handing checkout to the OS
 * browser is otherwise indistinguishable from a dead click: the app window
 * stays exactly as it was while the browser comes forward somewhere else, or
 * not at all when the app is fullscreen. The message also states the return
 * contract — nothing redirects back into the app, Pro arrives over the live
 * entitlement subscription — so the buyer knows there is nothing to do here
 * but wait.
 */
export const DESKTOP_CHECKOUT_HANDOFF_MESSAGE =
  'Open the access page to enter an access code.';

export async function resumePendingCheckout(_options?: {
  openAuth?: () => void;
}): Promise<boolean> {
  // Penoptes has no payments, so a stored checkout intent is discarded.
  if (loadPendingCheckoutIntent()) clearPendingCheckoutIntent();
  return false;
}


/**
 * In-place Pro Monthly → Pro Yearly switch, with the running offer applied.
 * Reached from Settings (an active Pro Monthly) and from the checkout 409 when
 * a Pro Monthly subscriber starts a Pro Yearly checkout. `fallback` runs when
 * no quote comes back.
 */
export async function startProAnnualSwitch(
  planKey: unknown,
  fallback: () => void,
  /** Settings returns focus to its switch button; the checkout 409 path passes nothing. */
  onDismiss?: () => void,
): Promise<void> {
  // Penoptes has no payments. Plan-change requests open the access page.
  void planKey;
  void fallback;
  void onDismiss;
  const { openUpgradePlans } = await import('./upgrade-flow');
  await openUpgradePlans();
}

/**
 * In-place Pro → Pro Business upgrade (prorated Dodo plan change). Reached
 * from Settings (an active Pro) and from the checkout 409 when a Pro
 * subscriber starts a Pro Business checkout. `fallback` runs when no quote
 * comes back; the plan check lives in the lazy chunk to keep this one small.
 */
export async function startProBusinessUpgrade(
  planKey: unknown,
  fallback: () => void,
  /** Settings returns focus to its upgrade button; the checkout 409 path passes nothing. */
  onDismiss?: () => void,
): Promise<void> {
  // Penoptes has no payments. Plan-change requests open the access page.
  void planKey;
  void fallback;
  void onDismiss;
  const { openUpgradePlans } = await import('./upgrade-flow');
  await openUpgradePlans();
}

/**
 * In-place individual Pro → API Starter switch. Reached from Settings and,
 * before any API Starter checkout, from startCheckout. Resolves
 * 'not-switchable' when the account has no Pro the server would switch (or the
 * flow cannot run), and the caller then goes on as before. The server keeps
 * the cadence, so a Pro Yearly holder is quoted API Starter Annual whichever
 * API Starter product was picked.
 */
export async function startApiStarterSwitch(
  /** Settings returns focus to its switch button; the checkout path passes nothing. */
  onDismiss?: () => void,
): Promise<'shown' | 'not-switchable'> {
  // Penoptes has no payments. Plan-change requests open the access page.
  void onDismiss;
  const { openUpgradePlans } = await import('./upgrade-flow');
  await openUpgradePlans();
  return 'shown';
}

/**
 * High-level checkout entry point for UI code.
 *
 * Creates a checkout session via the /api/create-checkout edge endpoint
 * (which relays to Convex). Returns true if hosted checkout navigation succeeds.
 * Falls back to /pro page on any failure.
 */
export async function startCheckout(
  productId: DodoProductId,
  options?: {
    discountCode?: string;
    referralCode?: string;
    attributionSource?: string;
    bypassPendingGuard?: boolean;
  },
  behavior?: {
    fallbackToPricingPage?: boolean;
    analyticsSurface?: CheckoutSurface;
    analyticsAttribution?: CheckoutAttribution;
    checkoutContext?: CheckoutContext;
  },
): Promise<boolean> {
  // Penoptes has no payments. Checkout requests open the access-code page.
  void productId;
  void options;
  void behavior;
  const { openUpgradePlans } = await import('./upgrade-flow');
  await openUpgradePlans();
  return true;
}


/**
 * Capture a checkout error to Sentry with structured context. Raw
 * server-generated text is attached as `extra.serverMessage` — never
 * surfaces to the user.
 *
 * Unauthorized / session_expired are *expected* user states (nobody
 * signed in yet, Clerk session aged out) rather than engineering
 * failures. duplicate_subscription is also expected when an existing
 * Pro user clicks checkout again and should route to billing instead.
 * Capture them at `info` so the funnel is still observable without
 * triggering alerts. Everything else stays at `error`.
 */
export type SentryLevel = 'error' | 'info';
const INFO_LEVEL_CODES: ReadonlySet<CheckoutErrorCode> = new Set([
  'unauthorized',
  'session_expired',
  'duplicate_subscription',
  'account_deletion_in_progress',
  'rate_limited',
]);

export function checkoutErrorTelemetryLevel(error: Pick<CheckoutError, 'code'>): SentryLevel {
  return INFO_LEVEL_CODES.has(error.code) ? 'info' : 'error';
}

/**
 * Show the post-checkout success banner.
 *
 * Classic mode (no `waitForEntitlement`): renders "Payment received! ..."
 * and auto-dismisses after 5s. Used when entitlement unlock is a
 * synchronous consequence of the current page load or when the caller does
 * not own the entitlement lifecycle.
 *
 * Extended-unlock mode (`waitForEntitlement: true`): stays mounted and
 * transitions through three states that are observable via the
 * `data-entitlement-state` attribute:
 *   - `pending` (initial): "Payment received! Unlocking..."
 *   - `active`: "Premium activated — reloading..." (set either on
 *               mount when already entitled, or when the entitlement
 *               watcher fires free→pro). Lets the watcher trigger the
 *               actual reload so the banner persists across it.
 *   - `timeout`: after 30s with no transition, swap to an explicit
 *               "Refresh if features haven't unlocked" CTA + Sentry
 *               warning. Never silently disappears.
 *
 * Account-agnostic mode is a short-lived classic acknowledgement for a
 * desktop return in an arbitrary browser. It deliberately skips Clerk email
 * hydration and entitlement waiting because this browser may belong to nobody
 * or to a different account.
 */
// Module-scoped cleanup for the currently-mounted success banner.
// When `showCheckoutSuccess` is called a second time before the first
// resolves (e.g., Dodo has historically double-fired checkout.status
// — see docs/plans/2026-04-18-001-fix-pro-activation-race-*), this
// tears down the prior banner's entitlement subscription + timeout
// before mounting the new one. Without this, the prior `onEntitlementChange`
// listener stays in the Set with a closure over a detached DOM node,
// firing on every future entitlement update for the page lifetime.
let _currentBannerCleanup: (() => void) | null = null;

export function showCheckoutSuccess(
  options?: { waitForEntitlement?: boolean; email?: string | null; accountAgnostic?: boolean },
): void {
  _currentBannerCleanup?.();
  _currentBannerCleanup = null;

  const existing = document.getElementById('checkout-success-banner');
  if (existing) existing.remove();

  const banner = document.createElement('div');
  banner.id = 'checkout-success-banner';
  Object.assign(banner.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    right: '0',
    zIndex: '99999',
    padding: '14px 20px',
    background: 'linear-gradient(135deg, #16a34a, #22c55e)',
    color: '#fff',
    fontWeight: '600',
    fontSize: '14px',
    textAlign: 'center',
    boxShadow: '0 2px 12px rgba(0,0,0,0.3)',
    transition: 'opacity 0.4s ease, transform 0.4s ease',
    transform: 'translateY(-100%)',
    opacity: '0',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '8px 12px',
  });

  // Resolve email lazily. Clerk/auth-state is hydrated asynchronously
  // in App bootstrap (src/App.ts) AFTER PanelLayoutManager mounts, so
  // `getAuthState().user?.email` read synchronously at the call site
  // is usually null on post-reload returns. Wrap the reference in a
  // mutable container that later transitions can re-read, and
  // subscribe to auth-state once to update the banner text when email
  // hydrates.
  const accountAgnostic = options?.accountAgnostic === true;
  let currentMaskedEmail = accountAgnostic ? null : maskEmail(options?.email);
  let unsubscribeAuth: (() => void) | null = null;
  let emailPollInterval: ReturnType<typeof setInterval> | null = null;
  let currentState: CheckoutSuccessBannerState = 'pending';

  const applyEmail = (raw: string | null | undefined): boolean => {
    const next = maskEmail(raw ?? null);
    if (next && next !== currentMaskedEmail) {
      currentMaskedEmail = next;
      setBannerText(banner, currentState, currentMaskedEmail, accountAgnostic);
      stopEmailWatchers();
      return true;
    }
    return false;
  };
  const stopEmailWatchers = (): void => {
    unsubscribeAuth?.();
    unsubscribeAuth = null;
    if (emailPollInterval) {
      clearInterval(emailPollInterval);
      emailPollInterval = null;
    }
  };

  if (!accountAgnostic && !currentMaskedEmail) {
    // Two fallbacks needed. (1) subscribeAuthState should fire when Clerk
    // hydrates — but auth-state.ts subscribes to clerkInstance at the
    // moment subscribeAuthState is called; if showCheckoutSuccess runs
    // BEFORE initClerk() resolves, clerkInstance is null and
    // subscribeClerk returns a no-op unsubscribe. Nothing re-emits after
    // Clerk hydrates. (2) Polling getCurrentClerkUser() directly every
    // 500ms catches the late hydration regardless of auth-state's
    // subscription timing. Both stop as soon as we get a valid email.
    unsubscribeAuth = subscribeAuthState((state) => {
      applyEmail(state.user?.email);
    });
    const POLL_MS = 500;
    const POLL_BUDGET_MS = 15_000;
    const pollStart = Date.now();
    emailPollInterval = setInterval(() => {
      if (Date.now() - pollStart > POLL_BUDGET_MS) {
        if (emailPollInterval) { clearInterval(emailPollInterval); emailPollInterval = null; }
        return;
      }
      applyEmail(getCurrentClerkUser()?.email);
    }, POLL_MS);
  }
  setBannerText(banner, 'pending', currentMaskedEmail, accountAgnostic);
  document.body.appendChild(banner);

  requestAnimationFrame(() => {
    banner.style.transform = 'translateY(0)';
    banner.style.opacity = '1';
  });

  if (!options?.waitForEntitlement) {
    setTimeout(() => {
      stopEmailWatchers();
      dismissBanner(banner);
    }, CLASSIC_AUTO_DISMISS_MS);
    return;
  }

  // If the user is already entitled when the banner fires (PR-4 merged
  // the inline check — PR-3276's P1 #251 deleted the one-line
  // computeInitialBannerState helper as an identity function, so the
  // check is now direct). Auto-dismiss via CLASSIC_AUTO_DISMISS_MS
  // (PR-4 fix for the fast-path hang). PR-11 adds email-banner +
  // email-watcher cleanup so the stop callback doesn't leak into the
  // tab's lifetime when this fast-path fires with a backfill sub active.
  if (isEntitled()) {
    currentState = 'active';
    setBannerText(banner, 'active', currentMaskedEmail);
    setTimeout(() => {
      stopEmailWatchers();
      dismissBanner(banner);
    }, CLASSIC_AUTO_DISMISS_MS);
    return;
  }

  // The wait settles on a change event, a poll, or a re-check at the deadline,
  // drives eager Clerk hydration with bounded retries, surfaces a direct
  // sign-in CTA if Clerk confirms no session in this browser, and keeps
  // watching for a bounded grace period afterwards (WORLDMONITOR-PZ, WORLDMONITOR-1HT).
  setCheckoutActivationPending(true);
  let waitFinished = false;
  let observedSignedInUserId: string | null = getAuthState().user?.id ?? getCurrentClerkUser()?.id ?? null;
  const stopWait = startEntitlementWait(
    {
      timeoutMs: EXTENDED_UNLOCK_TIMEOUT_MS,
      pollMs: ENTITLEMENT_POLL_MS,
      lateGraceMs: LATE_ACTIVATION_GRACE_MS,
      clerkRetryDelaysMs: CLERK_HYDRATION_RETRY_DELAYS_MS,
      signInRequiredSettleMs: SIGN_IN_REQUIRED_SETTLE_MS,
    },
    {
      isEntitled,
      onEntitlementChange,
      ensureAuth: isClerkAuthEnabled() ? () => initClerk() : undefined,
      getAuthDiagnostic: () => {
        const auth = getAuthState();
        const entitlement = getEntitlementState();
        return {
          clerkConfigured: isClerkAuthEnabled(),
          clerkReady: isClerkReady(),
          authPending: auth.isPending,
          signedIn: Boolean(auth.user || getCurrentClerkUser()),
          clerkHydrationError: getClerkHydrationError(),
          entitlementLoaded: entitlement !== null,
          entitlementPlanKey: entitlement?.planKey ?? null,
          entitlementVerificationStatus: getEntitlementVerificationStatus(),
        };
      },
      onAuthChange: (listener) => subscribeAuthState((state) => {
        const nextUserId = state.user?.id ?? getCurrentClerkUser()?.id ?? null;
        if (observedSignedInUserId === null && nextUserId !== null) {
          observedSignedInUserId = nextUserId;
        } else if (observedSignedInUserId !== null && nextUserId !== observedSignedInUserId) {
          // Account signed out or switched to another user — release ProBanner
          // suppression so a different free account never inherits it.
          setCheckoutActivationPending(false);
        }
        listener();
      }),
      setTimeout: (handler, ms) => window.setTimeout(handler, ms),
      clearTimeout: (id) => window.clearTimeout(id),
      setInterval: (handler, ms) => window.setInterval(handler, ms),
      clearInterval: (id) => window.clearInterval(id),
      onState: (state, diagnostic) => {
        stopEmailWatchers();
        currentState = state;
        setBannerText(banner, state, currentMaskedEmail, false, diagnostic?.reason);
      },
      onDone: () => {
        waitFinished = true;
        setCheckoutActivationPending(false);
        _currentBannerCleanup = null;
      },
      onTimeoutReport: (diagnostic) => {
        trackCheckoutEntitlementTimeout();
        enqueueSentryCall((s) => s.captureMessage('Checkout entitlement-activation timeout', {
          level: 'warning',
          tags: {
            component: 'dodo-checkout',
            action: 'entitlement-timeout',
            timeout_reason: diagnostic.reason,
          },
          extra: {
            reason: diagnostic.reason,
            clerkConfigured: diagnostic.clerkConfigured,
            clerkReady: diagnostic.clerkReady,
            clerkLoadAttempts: diagnostic.clerkLoadAttempts,
            clerkHydrationError: diagnostic.clerkHydrationError,
            authPending: diagnostic.authPending,
            signedIn: diagnostic.signedIn,
            entitlementLoaded: diagnostic.entitlementLoaded,
            entitlementPlanKey: diagnostic.entitlementPlanKey,
            entitlementVerificationStatus: diagnostic.entitlementVerificationStatus,
          },
          fingerprint: ['dodo-checkout', 'entitlement-timeout', diagnostic.reason],
        }));
      },
    },
  );

  // Register cleanup so a re-entrant showCheckoutSuccess call (e.g. a
  // double-fire of `checkout.status=succeeded`) tears down this
  // banner's watchers before mounting a replacement.
  if (!waitFinished) {
    _currentBannerCleanup = stopWait;
  }
}

function makeBannerButton(
  label: string,
  variant: 'primary' | 'secondary',
  onClick: () => void,
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = label;
  Object.assign(btn.style, variant === 'primary'
    ? {
        background: '#fff',
        color: '#16a34a',
        border: 'none',
        borderRadius: '4px',
        padding: '4px 12px',
        fontWeight: '600',
        fontSize: '12px',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
      }
    : {
        background: 'transparent',
        color: '#fff',
        border: '1px solid rgba(255,255,255,0.7)',
        borderRadius: '4px',
        padding: '4px 12px',
        fontWeight: '600',
        fontSize: '12px',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
      });
  btn.addEventListener('click', onClick);
  return btn;
}

function setBannerText(
  banner: HTMLElement,
  state: CheckoutSuccessBannerState,
  maskedEmail: string | null,
  accountAgnostic = false,
  timeoutReason?: EntitlementWaitTimeoutReason,
): void {
  banner.setAttribute('data-entitlement-state', state);
  if (state === 'pending') {
    if (accountAgnostic) {
      banner.textContent = 'Payment completed in the desktop app. Pro access will update there automatically.';
      return;
    }
    banner.textContent = maskedEmail
      ? `Access updated. Unlocking your premium features…`
      : 'Access updated. Unlocking your premium features…';
    return;
  }
  if (state === 'active') {
    banner.textContent = 'Premium activated — reloading…';
    return;
  }
  if (state === 'sign-in-required') {
    banner.innerHTML = '';
    const text = document.createElement('span');
    text.textContent = 'Sign in to unlock your premium features.';
    const signInBtn = makeBannerButton('Sign in', 'primary', () => openSignIn());
    const refreshBtn = makeBannerButton('Refresh', 'secondary', () => window.location.reload());
    banner.appendChild(text);
    banner.appendChild(signInBtn);
    banner.appendChild(refreshBtn);
    return;
  }
  // timeout
  banner.innerHTML = '';
  const text = document.createElement('span');
  text.textContent = timeoutReason === 'clerk_load_failed'
    ? "We couldn't verify your sign-in. Refresh the page to unlock."
    : "If features haven't unlocked, refresh the page.";
  const refreshBtn = makeBannerButton('Refresh', 'primary', () => window.location.reload());
  banner.appendChild(text);
  banner.appendChild(refreshBtn);
}

function dismissBanner(banner: HTMLElement): void {
  banner.style.transform = 'translateY(-100%)';
  banner.style.opacity = '0';
  setTimeout(() => banner.remove(), 400);
}
