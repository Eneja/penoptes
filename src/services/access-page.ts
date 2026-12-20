/**
 * URL of the Penoptes access page, where a signed-in user enters an access
 * code and a guest enters a guest key.
 *
 * In a browser the page is served from the current origin, so the link stays
 * on the edition or self-hosted deployment the user is on. The desktop
 * WebView runs from `tauri://localhost`, which cannot be opened outside the
 * app, and the apex host is reserved for the marketing site, so both use the
 * app host.
 */
import { isDesktopRuntime } from '@/config/desktop-runtime';

export const APP_ACCESS_URL = 'https://app.penoptes.space/access';

export function accessPageUrl(): string {
  if (typeof window === 'undefined' || isDesktopRuntime()) return APP_ACCESS_URL;
  const { protocol, hostname, origin } = window.location;
  if (protocol !== 'https:' && protocol !== 'http:') return APP_ACCESS_URL;
  if (hostname === 'penoptes.space' || hostname === 'www.penoptes.space') return APP_ACCESS_URL;
  return new URL('/access', origin).toString();
}
