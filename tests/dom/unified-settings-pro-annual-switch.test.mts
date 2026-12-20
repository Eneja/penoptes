/**
 * The Settings billing section is the dashboard's entry point for the in-place
 * Pro Monthly -> Pro Yearly switch: ProBanner is suppressed for paying users
 * (decideProBannerMount, the fade-out and the pre-paint premium hint), so the
 * switch lives where a Pro Monthly owner already manages billing.
 *
 * Harness mirrors unified-settings-subscription-loading.test.mts.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { initTestI18n } from './helpers/i18n.mts';
import { I18N_RESOURCES_LOADED_EVENT } from '@/services/i18n';
import { ACTIVE_PROMO } from '../../shared/promo-campaign';
import type { UnifiedSettingsConfig } from '@/components/UnifiedSettings';
import type { AuthSession } from '@/services/auth-state';
import type { SubscriptionInfo } from '@/services/billing';

const session: AuthSession = {
  user: { id: 'A', name: 'Owner A', email: 'owner@example.com', role: 'pro' },
  isPending: false,
};

/** Both flipped per case; read lazily by the billing mock below. */
let subscriptionLoaded = false;
let mockSubscription: SubscriptionInfo | null = null;

const storageValues = new Map<string, string>();
const storage: Storage = {
  get length() { return storageValues.size; },
  clear: () => storageValues.clear(),
  getItem: (key) => storageValues.get(key) ?? null,
  key: (index) => [...storageValues.keys()][index] ?? null,
  removeItem: (key) => { storageValues.delete(key); },
  setItem: (key, value) => { storageValues.set(key, value); },
};

vi.mock('@/services/desktop-runtime', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/desktop-runtime')>()),
  isDesktopRuntime: () => false,
}));

vi.mock('@/services/auth-state', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/auth-state')>()),
  getAuthState: () => session,
  subscribeAuthState: () => () => {},
}));

// Entitled, and the entitlement snapshot has already resolved (non-null), so
// the pre-entitlement "Checking your plan…" guard is skipped — any pending
// render in these cases must come from the new subscription-unresolved guard.
vi.mock('@/services/entitlements', () => ({
  getEntitlementState: () => ({ planKey: 'pro_monthly', validUntil: Date.now() + 1e9 }),
  getEntitlementVerificationStatus: () => 'ready',
  hasFeature: () => true,
  hasEmbedAccessForAccount: () => true,
  isEntitled: () => true,
  onEntitlementChange: () => () => {},
  onEntitlementVerificationChange: () => () => {},
}));

vi.mock('@/services/panel-gating', () => ({
  hasPremiumAccess: () => true,
}));

vi.mock('@/services/widget-store', () => ({
  isProUser: () => true,
}));

vi.mock('@/services/preferences-content', () => ({
  renderPreferenceSection: () => ({ html: '', attach: () => () => {} }),
}));

vi.mock('@/services/notifications-settings', () => ({
  renderNotificationsSettings: () => ({ html: '', attach: () => () => {} }),
}));

vi.mock('@/config/feeds-meta', () => ({
  CANONICAL_FEEDS_META: {},
  INTEL_SOURCES_META: [],
  SOURCE_REGION_MAP: {},
}));

vi.mock('@/config/panels', () => ({
  PANEL_CATEGORY_MAP: {},
  ALL_PANELS: {},
  VARIANT_DEFAULTS: { full: [] },
  getEffectivePanelConfig: () => ({ name: '', enabled: false }),
  getVariantPanelCategories: () => [],
  isPanelEntitled: () => true,
  FREE_MAX_PANELS: 3,
  countFreePanelCapUsage: () => 0,
  isFreePanelCapCounted: () => false,
}));

vi.mock('@/config/variant', () => ({
  SITE_VARIANT: 'full',
}));

vi.mock('@/services/billing', () => ({
  getSubscription: () => mockSubscription,
  isSubscriptionLoaded: () => subscriptionLoaded,
  onSubscriptionChange: () => () => {},
  openBillingPortal: async () => ({ outcome: 'no-customer' as const }),
  prereserveBillingPortalTab: () => null,
  listBusinessSeats: async () => ({
    businessSubscriptionId: null,
    ownerDomain: null,
    ownerIsCorporateDomain: false,
    seats: [],
  }),
  inviteBusinessSeats: async () => ({ invited: [] }),
  removeBusinessSeat: async () => ({ status: 'removed' as const }),
}));

// Partial: only the UX-state verdict is pinned for this file's cases. The
// status-tone helpers stay real so a new billing-state export cannot silently
// leave this stub short (#7315).
vi.mock('@/services/billing-state', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/billing-state')>()),
  deriveBillingUxState: () => 'active',
  getReactivationHref: () => '/pro#pricing',
}));

vi.mock('@/services/api-keys', () => ({
  createApiKey: vi.fn(),
  listApiKeys: vi.fn(),
  revokeApiKey: vi.fn(),
}));

vi.mock('@/services/api-plan-limit-notices', () => ({
  acknowledgePlanLimitNotice: vi.fn(),
  listCurrentPlanLimitNotices: vi.fn(),
}));

vi.mock('@/services/mcp-clients', () => ({
  listMcpClients: vi.fn(),
  fetchMcpQuota: vi.fn(),
  revokeMcpClient: vi.fn(),
}));

const startProAnnualSwitch = vi.hoisted(() => vi.fn(
  async (_planKey: unknown, _fallback: () => void, _onDismiss?: () => void) => {},
));
vi.mock('@/services/checkout', () => ({ startProAnnualSwitch }));

const { UnifiedSettings } = await import('@/components/UnifiedSettings');

type SettingsInternals = {
  renderUpgradeSection(): string;
  replaceUpgradeSection(): void;
  overlay: HTMLElement;
  switchPromoPricesLoad: Promise<void> | null;
  switchPromoExpiryTimer: ReturnType<typeof setTimeout> | null;
};

const PROMO = ACTIVE_PROMO!;

let settings: InstanceType<typeof UnifiedSettings>;

function config(): UnifiedSettingsConfig {
  return {
    getPanelSettings: () => ({}),
    savePanelSettings: () => {},
    getDisabledSources: () => new Set(),
    toggleSource: () => {},
    setSourcesEnabled: () => {},
    getAllSourceNames: () => [],
    getLocalizedPanelName: (_key, fallback) => fallback,
    resetLayout: () => {},
    isDesktopApp: false,
  };
}

beforeAll(async () => {
  await initTestI18n();
});

beforeEach(() => {
  storageValues.clear();
  vi.stubGlobal('localStorage', storage);
  settings = new UnifiedSettings(config());
});

afterEach(() => {
  settings?.destroy();
  subscriptionLoaded = false;
  mockSubscription = null;
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

const DURING_OFFER = Date.UTC(2026, 10, 27, 12, 0, 0);
const AFTER_OFFER = PROMO.endsAtMs + 60_000;

function proSubscription(planKey: string, status: SubscriptionInfo['status'] = 'active'): SubscriptionInfo {
  return { planKey, displayName: 'Pro', status, currentPeriodEnd: Date.now() + 1e9, renewalVerificationState: null };
}

async function renderSettled(): Promise<string> {
  const internal = settings as unknown as SettingsInternals;
  internal.renderUpgradeSection();
  await internal.switchPromoPricesLoad;
  return internal.renderUpgradeSection();
}

describe('UnifiedSettings Pro Monthly -> Pro Yearly switch', () => {
  afterEach(() => { vi.useRealTimers(); startProAnnualSwitch.mockClear(); });

  it.each([
    ['pro_monthly', 'active'],
    ['pro_annual', 'active'],
    ['pro_business_monthly', 'active'],
    ['api_starter', 'active'],
    ['pro_monthly', 'on_hold'],
  ] as const)('offers no yearly switch or price offer to %s (%s)', async (planKey, status) => {
    vi.useFakeTimers({ toFake: ['Date'], now: DURING_OFFER });
    subscriptionLoaded = true;
    mockSubscription = proSubscription(planKey, status);
    const html = await renderSettled();
    expect(html).not.toContain('switch-to-yearly-btn');
    expect(html).not.toContain('upgrade-pro-offer-line');
    expect(html).not.toMatch(/\$\d/);
  });

  it('starts no offer expiry timer while Settings is open', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: PROMO.endsAtMs - 60_000 });
    subscriptionLoaded = true;
    mockSubscription = proSubscription('pro_monthly');
    settings.open('account');
    const internal = settings as unknown as SettingsInternals;
    await internal.switchPromoPricesLoad;
    expect(internal.switchPromoExpiryTimer ?? null).toBeNull();
    expect(internal.overlay.querySelector('.upgrade-pro-offer-line')).toBeNull();
    expect(startProAnnualSwitch).not.toHaveBeenCalled();
  });
});
