import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { SubscriptionInfo } from '@/services/billing';

const NOW = Date.now();
const DAY = 86_400_000;

const state = vi.hoisted(() => ({
  sub: null as unknown,
  subListeners: [] as Array<(sub: unknown) => void>,
  signedInEmail: 'elie.habib@example.com',
  updateBillingEmail: vi.fn(),
  openBillingPortal: vi.fn(async () => ({ outcome: 'opened', url: 'x' })),
}));

vi.mock('@/bootstrap/sentry-defer', () => ({ enqueueSentryCall: vi.fn() }));
vi.mock('@/services/i18n', () => ({
  t: (key: string, options?: Record<string, unknown>) =>
    typeof options?.email === 'string' && options.email !== '' ? `${key}[${options.email}]` : key,
}));
vi.mock('@/services/auth-state', () => ({
  getAuthState: () => ({ user: { id: 'u1', name: 'Elie', email: state.signedInEmail, role: 'pro' }, isPending: false }),
}));
vi.mock('@/services/entitlements', () => ({
  getEntitlementState: () => ({ planKey: 'pro_monthly', validUntil: NOW + 30 * DAY }),
  onEntitlementChange: () => () => {},
}));
vi.mock('@/services/billing', () => ({
  getSubscription: () => state.sub,
  onSubscriptionChange: (cb: (sub: unknown) => void) => {
    state.subListeners.push(cb);
    cb(state.sub);
    return () => {};
  },
  openBillingPortal: state.openBillingPortal,
  prereserveBillingPortalTab: () => null,
  updateBillingEmail: state.updateBillingEmail,
}));

import { initPaymentFailureBanner } from '@/components/payment-failure-banner';

const BOUNCED = 'elie.habbi+<b>bold</b>@example.com';

function subscription(overrides: Partial<SubscriptionInfo> = {}): SubscriptionInfo {
  return {
    planKey: 'pro_monthly',
    displayName: 'Pro',
    status: 'active',
    currentPeriodEnd: NOW + 30 * DAY,
    renewalVerificationState: null,
    billingEmail: BOUNCED,
    billingEmailBounced: true,
    ...overrides,
  };
}

function setSubscription(sub: SubscriptionInfo | null): void {
  state.sub = sub;
  for (const cb of state.subListeners) cb(sub);
}

function banner(): HTMLElement | null {
  return document.getElementById('payment-failure-banner');
}

describe('payment-failure banner: bounced billing email', () => {
  let teardown: () => void = () => {};

  beforeEach(() => {
    document.body.replaceChildren();
    sessionStorage.clear();
    state.sub = null;
    state.subListeners = [];
  });

  afterEach(() => {
    teardown();
    document.body.replaceChildren();
    sessionStorage.clear();
  });

  it('stays hidden for a bounced billing email because Panoptes has no payments', () => {
    state.sub = subscription();
    teardown = initPaymentFailureBanner();
    expect(banner()).toBeNull();
  });

  it('stays hidden when a payment is on hold and the billing email bounces', () => {
    state.sub = subscription({ status: 'on_hold' });
    teardown = initPaymentFailureBanner();
    expect(banner()).toBeNull();
    setSubscription(subscription());
    expect(banner()).toBeNull();
  });

  it('stays hidden for an active subscriber', () => {
    state.sub = subscription({ billingEmailBounced: false });
    teardown = initPaymentFailureBanner();
    expect(banner()).toBeNull();
  });
});
