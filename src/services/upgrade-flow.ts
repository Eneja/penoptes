import type { CheckoutAttribution } from './analytics';
import { showCheckoutErrorToast } from '@/services/checkout-error-toast';
import { accessPageUrl } from '@/services/access-page';

function reportPlanOpenFailure(): void {
  try {
    showCheckoutErrorToast('The access page did not open. Please try again.');
  } catch {
    // Nothing to render into; the CTA stays clickable for a retry.
  }
}

/**
 * Penoptes has no paid plans. Every upgrade prompt opens the access page,
 * where a signed-in user enters an access code or a guest enters a guest key.
 * Desktop WebViews hand the URL to the OS browser through `openExternalUrl`.
 */
export async function openUpgradePlans(_attribution?: CheckoutAttribution): Promise<void> {
  try {
    const { openExternalUrl } = await import('@/services/external-navigation');
    const outcome = await openExternalUrl(accessPageUrl(), null, { desktopPopupFallback: false });
    if (outcome === 'failed') reportPlanOpenFailure();
  } catch {
    reportPlanOpenFailure();
  }
}
