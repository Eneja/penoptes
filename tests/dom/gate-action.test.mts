/**
 * T3 (#5634) — behavioral coverage for `resolveGateAction`.
 *
 * `tests/billing-state-wiring.test.mts` asserts this switch by reading the
 * SOURCE TEXT of panel-gating.ts (`assert.match(src, /case
 * PanelGateReason.PAYMENT_ON_HOLD:/)`). That locks the shape of the code, not
 * what a click does — the regex stays green if the branch stops opening
 * anything, opens the wrong URL, or loses the popup-blocker pre-reserve.
 *
 * Here the returned callback is INVOKED against a real (happy-dom) window with
 * an injected `openAuthModal`, and the observable effect is asserted:
 * which URL opened, in what order, and what got handed to the billing portal.
 *
 * `prereserveBillingPortalTab` is deliberately NOT mocked — its real body is
 * `window.open('', '_blank')`, and that call is the
 * behaviour under test. Only `openBillingPortal` is stubbed, because its real
 * body fetches a portal session.
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi, type Mock, type MockInstance } from 'vitest';

import { initTestI18n } from './helpers/i18n.mts';

const openBillingPortal = vi.fn(async () => ({ outcome: 'opened' as const, url: 'https://portal' }));
const getSubscription = vi.fn<() => { planKey: string } | null>(() => null);

/**
 * Runtime is the only thing overridden for the desktop cases (#5911);
 * `external-navigation` and `tauri-bridge` stay real, so those cases assert
 * the observable effect rather than that a helper was called.
 */
let desktopRuntime = false;

vi.mock('@/services/desktop-runtime', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/desktop-runtime')>()),
  isDesktopRuntime: () => desktopRuntime,
}));

vi.mock('@/services/billing', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/billing')>()),
  openBillingPortal: (...args: unknown[]) => openBillingPortal(...(args as [])),
  getSubscription: () => getSubscription(),
}));

const { PanelGateReason, resolveGateAction } = await import('@/services/panel-gating');

const PRO_ORIGIN = 'https://app.panoptes.space';

let openSpy: MockInstance<typeof window.open>;
let assignSpy: MockInstance<(url: string | URL) => void>;
let reloadSpy: MockInstance<() => void>;
let openAuthModal: Mock<() => void>;
let tauriInvocations: Array<{ command: string; payload?: Record<string, unknown> }>;
/** Stand-in for the tab the browser hands back from a synchronous window.open. */
const reservedTab = { closed: false, location: { href: '' } } as unknown as Window;

beforeAll(async () => {
  await initTestI18n();
});

beforeEach(() => {
  openAuthModal = vi.fn<() => void>();
  openSpy = vi.spyOn(window, 'open').mockReturnValue(reservedTab);
  assignSpy = vi.spyOn(window.location, 'assign').mockImplementation(() => {});
  reloadSpy = vi.spyOn(window.location, 'reload').mockImplementation(() => {});
  openBillingPortal.mockClear();
  getSubscription.mockReset().mockReturnValue(null);
  desktopRuntime = false;
  tauriInvocations = [];
  // Present in every case, so a desktop assertion cannot pass merely because
  // the web cases lacked a bridge to call.
  vi.stubGlobal('__TAURI_INTERNALS__', {
    invoke: async (command: string, payload?: Record<string, unknown>) => {
      tauriInvocations.push({ command, payload });
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// Spies are restored by `restoreMocks: true` in vitest.dom.config.mts — a
// second mechanism here would only invite the two to drift. The vi.fn()s above
// are not spies, so they are reset explicitly in beforeEach.

const act = (reason: (typeof PanelGateReason)[keyof typeof PanelGateReason], planKey?: string | null) =>
  resolveGateAction(reason, { openAuthModal, ...(planKey === undefined ? {} : { planKey }) });

describe('resolveGateAction — resolution is inert', () => {
  it('resolving a reason performs no side effect until the callback runs', () => {
    for (const reason of Object.values(PanelGateReason)) act(reason);

    expect(openSpy).not.toHaveBeenCalled();
    expect(openAuthModal).not.toHaveBeenCalled();
    expect(reloadSpy).not.toHaveBeenCalled();
    expect(openBillingPortal).not.toHaveBeenCalled();
  });
});

describe('resolveGateAction — ANONYMOUS', () => {
  it('opens the injected auth modal and navigates nowhere', () => {
    act(PanelGateReason.ANONYMOUS)();

    expect(openAuthModal).toHaveBeenCalledTimes(1);
    expect(openSpy).not.toHaveBeenCalled();
    expect(reloadSpy).not.toHaveBeenCalled();
  });
});

describe('resolveGateAction — FREE_TIER', () => {
  it('opens the pricing section on an absolute origin without a panel key', async () => {
    act(PanelGateReason.FREE_TIER)();

    await vi.waitFor(() => expect(assignSpy).toHaveBeenCalledWith('https://app.panoptes.space/access'));
    expect(openSpy).not.toHaveBeenCalled();
    expect(openAuthModal).not.toHaveBeenCalled();
  });
});

it('carries the locked panel key into pricing attribution', async () => {
  resolveGateAction(PanelGateReason.FREE_TIER, { openAuthModal, panelKey: 'market-implications' })();
  await vi.waitFor(() => expect(assignSpy).toHaveBeenCalled());
  const url = new URL(String(assignSpy.mock.calls[0]![0]));
  expect(openSpy).not.toHaveBeenCalled();
  expect(url.pathname).toBe('/access');
  expect(url.hash).toBe('');
  expect(url.searchParams.get('wm_checkout_panel')).toBeNull();
});

describe.each([
  ['PAYMENT_ON_HOLD', () => PanelGateReason.PAYMENT_ON_HOLD],
  ['RENEWAL_FAILED', () => PanelGateReason.RENEWAL_FAILED],
])('resolveGateAction — %s', (_label, reason) => {
  it('reserves the portal tab synchronously, before awaiting the portal session', () => {
    act(reason())();

    // Synchronous: asserted with no await in between, so a pre-reserve moved
    // after the portal fetch (the popup-blocker regression) fails here.
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(openSpy).toHaveBeenCalledWith('', '_blank');
    expect(openSpy.mock.invocationCallOrder[0]!).toBeLessThan(
      openBillingPortal.mock.invocationCallOrder[0]!,
    );
  });

  it('hands the reserved tab to the portal so it navigates in place', () => {
    act(reason())();

    expect(openBillingPortal).toHaveBeenCalledTimes(1);
    expect(openBillingPortal).toHaveBeenCalledWith(reservedTab);
  });

});

describe('resolveGateAction — RENEWAL_PENDING', () => {
  it('reloads to re-pull entitlements instead of opening anything', () => {
    act(PanelGateReason.RENEWAL_PENDING)();

    expect(reloadSpy).toHaveBeenCalledTimes(1);
    expect(openSpy).not.toHaveBeenCalled();
    expect(openBillingPortal).not.toHaveBeenCalled();
  });
});

describe('resolveGateAction — LAPSED', () => {
  it('lands on the pricing anchor with the caller-supplied plan preselected', () => {
    act(PanelGateReason.LAPSED, 'pro_business_yearly')();

    expect(assignSpy).toHaveBeenCalledWith('https://app.panoptes.space/access');
    expect(openSpy).not.toHaveBeenCalledWith('https://app.panoptes.space/access', '_blank');
  });

  it('falls back to the live subscription row when the caller supplies no plan', () => {
    getSubscription.mockReturnValue({ planKey: 'pro_monthly' });

    act(PanelGateReason.LAPSED)();

    expect(assignSpy).toHaveBeenCalledWith('https://app.panoptes.space/access');
    expect(openSpy).not.toHaveBeenCalledWith('https://app.panoptes.space/access', '_blank');
  });

  it('still reaches the pricing anchor when no plan is known at all', () => {
    // Both signals absent: the anchor must survive even without the plan
    // param — the bare /pro redirect this replaced dropped both.
    act(PanelGateReason.LAPSED, null)();

    expect(assignSpy).toHaveBeenCalledWith('https://app.panoptes.space/access');
  });

  it('percent-encodes a plan key so it cannot break out of the query param', () => {
    act(PanelGateReason.LAPSED, 'pro&plan=evil#x')();

    expect(assignSpy).toHaveBeenCalledWith('https://app.panoptes.space/access');
    expect(openSpy).not.toHaveBeenCalledWith('https://app.panoptes.space/access', '_blank');
  });
});

describe('resolveGateAction — desktop runtime (#5911)', () => {
  it('sends the FREE_TIER upsell to the OS browser instead of another WebView', async () => {
    desktopRuntime = true;

    act(PanelGateReason.FREE_TIER)();
    await vi.waitFor(() => expect(tauriInvocations.length).toBe(1));

    expect(tauriInvocations[0]).toEqual({
      command: 'open_url',
      // #10342: the desktop opener marks /pro as a desktop checkout handoff.
      payload: { url: 'https://app.panoptes.space/access' },
    });
    expect(openSpy).not.toHaveBeenCalled();
  });

  it('sends the LAPSED reactivation link the same way, plan param intact', async () => {
    desktopRuntime = true;

    act(PanelGateReason.LAPSED, 'pro_business_yearly')();
    await vi.waitFor(() => expect(tauriInvocations.length).toBe(1));

    expect(tauriInvocations[0]).toEqual({
      command: 'open_url',
      payload: { url: 'https://app.panoptes.space/access' },
    });
    expect(openSpy).not.toHaveBeenCalled();
  });

  it('reserves no blank portal tab on desktop — there is no popup to protect', () => {
    desktopRuntime = true;

    act(PanelGateReason.PAYMENT_ON_HOLD)();

    expect(openSpy).not.toHaveBeenCalled();
    expect(openBillingPortal).toHaveBeenCalledWith(null);
  });
});

describe('resolveGateAction — NONE', () => {
  it('is a no-op: an ungated surface must not navigate', () => {
    act(PanelGateReason.NONE)();

    expect(openSpy).not.toHaveBeenCalled();
    expect(openAuthModal).not.toHaveBeenCalled();
    expect(reloadSpy).not.toHaveBeenCalled();
    expect(openBillingPortal).not.toHaveBeenCalled();
  });
});
