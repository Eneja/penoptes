import type { CheckoutAttribution } from './analytics';
import { showCheckoutErrorToast } from '@/services/checkout-error-toast';
import { accessPageUrl } from '@/services/access-page';
import { isDesktopRuntime } from '@/config/desktop-runtime';

function reportPlanOpenFailure(): void {
  try {
    showCheckoutErrorToast('The sign-in page did not open. Please try again.');
  } catch {
    // Nothing to render into; the CTA stays clickable for a retry.
  }
}

/**
 * Panoptes has no paid plans, and every signed-in account has all features.
 * A locked prompt therefore only remains for visitors who are not signed in,
 * and it opens the access page in the same tab so they can sign in.
 * Desktop WebViews hand the URL to the OS browser through `openExternalUrl`.
 */
export async function openUpgradePlans(_attribution?: CheckoutAttribution): Promise<void> {
  try {
    if (!isDesktopRuntime() && typeof window !== 'undefined') {
      window.location.assign(accessPageUrl());
      return;
    }
    const { openExternalUrl } = await import('@/services/external-navigation');
    const outcome = await openExternalUrl(accessPageUrl(), null, { desktopPopupFallback: false });
    if (outcome === 'failed') reportPlanOpenFailure();
  } catch {
    reportPlanOpenFailure();
  }
}
