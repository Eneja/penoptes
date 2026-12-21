/**
 * Panoptes private-access checks shared by the routing middleware and the API.
 *
 * Access comes from one of:
 * - a signed-in Clerk user who is a superadmin or holds an active entitlement
 *   (granted by redeeming an access code),
 * - a bare guest key (`pnx_…`) in the `pnx-guest-key` cookie or the
 *   `X-Panoptes-Guest-Key` header,
 * - an operator key from WORLDMONITOR_VALID_KEYS,
 * - a service credential that the target route verifies itself.
 */

import { validateBearerToken } from '../auth-session.js';

export const GUEST_KEY_COOKIE = 'pnx-guest-key';
export const GUEST_KEY_HEADER = 'X-Panoptes-Guest-Key';
const GUEST_KEY_PATTERN = /^pnx_[A-Za-z0-9]{40}$/;
const CACHE_TTL_SECONDS = 60;
const CONVEX_TIMEOUT_MS = 4_000;

export interface GuestKeyGrant {
  valid: boolean;
  id?: string;
  planKey?: string;
  tier?: number;
  features?: Record<string, unknown>;
  expiresAt?: number | null;
}

export function accessGateEnabled(): boolean {
  if ((process.env.PANOPTES_ACCESS_GATE ?? '').trim().toLowerCase() === 'off') return false;
  // Local development without the cloud services stays usable. Deployed
  // environments enforce the gate unless it is explicitly switched off.
  if (!process.env.VERCEL && !process.env.CONVEX_SITE_URL) return false;
  return true;
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function readCookie(request: Request, name: string): string {
  const raw = request.headers.get('cookie') ?? '';
  const prefix = `${name}=`;
  for (const part of raw.split(';')) {
    const trimmed = part.trim();
    if (!trimmed.startsWith(prefix)) continue;
    const value = trimmed.slice(prefix.length);
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return '';
}

async function redisCommand(command: unknown[]): Promise<unknown> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  try {
    const response = await fetch(`${url}/`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'User-Agent': 'panoptes-access/1.0',
      },
      body: JSON.stringify(command),
      signal: AbortSignal.timeout(1_500),
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { result?: unknown };
    return data.result ?? null;
  } catch {
    return null;
  }
}

async function cacheGet<T>(key: string): Promise<T | null> {
  const value = await redisCommand(['GET', key]);
  if (typeof value !== 'string') return null;
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}

async function cacheSet(key: string, value: unknown): Promise<void> {
  await redisCommand(['SET', key, JSON.stringify(value), 'EX', String(CACHE_TTL_SECONDS)]);
}

async function convexPost(path: string, body: unknown): Promise<Record<string, unknown> | null> {
  const siteUrl = (process.env.CONVEX_SITE_URL ?? '').replace(/\/+$/, '');
  const secret = process.env.CONVEX_SERVER_SHARED_SECRET ?? '';
  if (!siteUrl || !secret) return null;
  try {
    const response = await fetch(`${siteUrl}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-convex-shared-secret': secret,
        'User-Agent': 'panoptes-access/1.0',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(CONVEX_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    return (await response.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function presentedGuestKey(request: Request): string {
  const header = (request.headers.get(GUEST_KEY_HEADER) ?? '').trim();
  if (header) return header;
  return readCookie(request, GUEST_KEY_COOKIE).trim();
}

export async function validateGuestKey(key: string): Promise<GuestKeyGrant> {
  if (!GUEST_KEY_PATTERN.test(key)) return { valid: false };
  const keyHash = await sha256Hex(key);
  const cacheKey = `panoptes:guest-key:${keyHash}`;
  const cached = await cacheGet<GuestKeyGrant>(cacheKey);
  if (cached) return cached;
  const result = await convexPost('/api/internal-panoptes-guest-key', { keyHash });
  if (!result) return { valid: false };
  const grant: GuestKeyGrant = result.valid === true
    ? {
        valid: true,
        id: String(result.id ?? ''),
        planKey: String(result.planKey ?? 'free'),
        tier: Number(result.tier ?? 0),
        features: (result.features as Record<string, unknown>) ?? {},
        expiresAt: typeof result.expiresAt === 'number' ? result.expiresAt : null,
      }
    : { valid: false };
  await cacheSet(cacheKey, grant);
  return grant;
}

export const GUEST_PRINCIPAL_PREFIX = 'guestkey:';

/** Entitlement for a synthetic guest principal (`guestkey:<id>`), used by entitlement checks. */
export async function guestPrincipalEntitlements(userId: string): Promise<{
  planKey: string;
  features: Record<string, unknown>;
  validUntil: number;
} | null> {
  if (!userId.startsWith(GUEST_PRINCIPAL_PREFIX)) return null;
  const keyId = userId.slice(GUEST_PRINCIPAL_PREFIX.length);
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(keyId)) return null;
  const cacheKey = `panoptes:guest-principal:${keyId}`;
  const cached = await cacheGet<{ planKey: string; features: Record<string, unknown>; validUntil: number } | { missing: true }>(cacheKey);
  if (cached) return 'missing' in cached ? null : cached;
  const result = await convexPost('/api/internal-panoptes-guest-key-id', { keyId });
  if (!result || result.valid !== true) {
    if (result) await cacheSet(cacheKey, { missing: true });
    return null;
  }
  const entitlement = {
    planKey: String(result.planKey ?? 'free'),
    features: (result.features as Record<string, unknown>) ?? {},
    validUntil: Number(result.validUntil ?? 0),
  };
  await cacheSet(cacheKey, entitlement);
  return entitlement;
}

export async function guestGrantForRequest(request: Request): Promise<GuestKeyGrant | null> {
  const key = presentedGuestKey(request);
  if (!key) return null;
  const grant = await validateGuestKey(key);
  return grant.valid ? grant : null;
}

export async function userHasAccess(userId: string): Promise<{ allowed: boolean; superadmin: boolean; planKey: string }> {
  const cacheKey = `panoptes:user-access:${userId}`;
  const cached = await cacheGet<{ allowed: boolean; superadmin: boolean; planKey: string }>(cacheKey);
  if (cached) return cached;
  const result = await convexPost('/api/internal-panoptes-user-access', { userId });
  if (!result) return { allowed: false, superadmin: false, planKey: 'free' };
  const access = {
    allowed: result.allowed === true,
    superadmin: result.superadmin === true,
    planKey: typeof result.planKey === 'string' ? result.planKey : 'free',
  };
  await cacheSet(cacheKey, access);
  return access;
}

/** Clerk session token from the Authorization header or the __session cookie. */
export function clerkTokenFromRequest(request: Request): string {
  const auth = request.headers.get('authorization') ?? '';
  if (auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    if (token.split('.').length === 3) return token;
  }
  const cookie = readCookie(request, '__session');
  if (cookie) return cookie;
  // Clerk suffixes the cookie with a publishable-key hash on some setups.
  const raw = request.headers.get('cookie') ?? '';
  const match = /(?:^|;\s*)__session_[A-Za-z0-9]+=([^;]+)/.exec(raw);
  return match?.[1] ? decodeURIComponent(match[1]) : '';
}

export async function clerkUserIdFromRequest(request: Request): Promise<string | null> {
  const token = clerkTokenFromRequest(request);
  if (!token) return null;
  const session = await validateBearerToken(token, { resolvePlan: false });
  return session.valid && session.userId ? session.userId : null;
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function isOperatorKey(candidate: string): boolean {
  if (!candidate) return false;
  const keys = (process.env.WORLDMONITOR_VALID_KEYS ?? '').split(',').map((k) => k.trim()).filter(Boolean);
  return keys.some((key) => timingSafeEqual(candidate, key));
}

const SERVICE_SECRET_ENV = [
  'RELAY_SHARED_SECRET',
  'CRON_SECRET',
  'CONVEX_SERVER_SHARED_SECRET',
  'CONVEX_TENANT_RELAY_SECRET',
  'INTERNAL_MCP_SECRET',
];

// Internal cache warm-ups send their dedicated key in X-WorldMonitor-Key.
// The gateway checks the same key again and limits each key to its own routes,
// so passing the private gate here grants nothing beyond those warm-ups.
const INTERNAL_WARMUP_KEYS: ReadonlyArray<{ env: string; paths: ReadonlySet<string>; refreshOnly?: boolean }> = [
  {
    env: 'WORLDMONITOR_RELAY_KEY',
    paths: new Set([
      '/api/infrastructure/v1/list-service-statuses',
      '/api/infrastructure/v1/get-cable-health',
      '/api/infrastructure/v1/list-temporal-anomalies',
      '/api/intelligence/v1/get-risk-scores',
      '/api/supply-chain/v1/get-chokepoint-status',
      '/api/news/v1/list-feed-digest',
      '/api/maritime/v1/list-navigational-warnings',
      '/api/intelligence/v1/get-china-decision-signals',
    ]),
  },
  {
    env: 'WORLDMONITOR_SEED_REFRESH_KEY',
    paths: new Set([
      '/api/resilience/v1/get-resilience-ranking',
      '/api/resilience/v1/get-runtime-manifest',
    ]),
  },
];

export function hasInternalWarmupKey(request: Request): boolean {
  const candidate = (request.headers.get('x-worldmonitor-key') ?? '').trim();
  if (!candidate) return false;
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/')) return false;
  return INTERNAL_WARMUP_KEYS.some(({ env, paths }) => {
    const expected = (process.env[env] ?? '').trim();
    return expected.length >= 16 && paths.has(url.pathname) && timingSafeEqual(candidate, expected);
  });
}

/** Service-to-service callers present a shared secret; the route checks it again. */
export function hasServiceCredential(request: Request): boolean {
  const presented: string[] = [];
  const auth = request.headers.get('authorization') ?? '';
  if (auth.startsWith('Bearer ')) presented.push(auth.slice(7).trim());
  for (const header of ['x-relay-secret', 'x-relay-shared-secret', 'x-convex-shared-secret', 'x-internal-secret']) {
    const value = request.headers.get(header);
    if (value) presented.push(value.trim());
  }
  if (!presented.length) return false;
  const secrets = SERVICE_SECRET_ENV.map((name) => (process.env[name] ?? '').trim()).filter((s) => s.length >= 16);
  return presented.some((value) => secrets.some((secret) => timingSafeEqual(value, secret)));
}

export interface AccessDecision {
  allowed: boolean;
  kind: 'disabled' | 'user' | 'superadmin' | 'guest' | 'operator' | 'service' | 'public' | 'none';
  userId?: string;
  signedIn?: boolean;
  guest?: GuestKeyGrant;
}

export async function decideAccess(request: Request): Promise<AccessDecision> {
  const headerKey = (request.headers.get('x-worldmonitor-key') ?? request.headers.get('x-api-key') ?? '').trim();
  if (isOperatorKey(headerKey)) return { allowed: true, kind: 'operator' };
  for (const cookieName of ['__Host-wm-pro-key', '__Host-wm-widget-key']) {
    if (isOperatorKey(readCookie(request, cookieName))) return { allowed: true, kind: 'operator' };
  }
  if (hasServiceCredential(request)) return { allowed: true, kind: 'service' };
  if (hasInternalWarmupKey(request)) return { allowed: true, kind: 'service' };

  const guestKey = presentedGuestKey(request);
  let guest: GuestKeyGrant | undefined;
  if (guestKey) {
    guest = await validateGuestKey(guestKey);
    if (guest.valid) return { allowed: true, kind: 'guest', guest };
  }

  const userId = await clerkUserIdFromRequest(request);
  if (userId) {
    const access = await userHasAccess(userId);
    if (access.allowed) {
      return { allowed: true, kind: access.superadmin ? 'superadmin' : 'user', userId, signedIn: true, guest };
    }
    return { allowed: false, kind: 'none', userId, signedIn: true, guest };
  }

  // A user API key (`wm_…`) passes only when its owner currently has access.
  const path = new URL(request.url).pathname;
  if (/^wm_[a-f0-9]{40}$/.test(headerKey) && (path.startsWith('/api/') || path.startsWith('/mcp'))) {
    const owner = await convexPost('/api/internal-validate-api-key', { keyHash: await sha256Hex(headerKey) });
    const ownerId = owner && typeof owner.userId === 'string' ? owner.userId : '';
    if (ownerId && (await userHasAccess(ownerId)).allowed) {
      return { allowed: true, kind: 'user', userId: ownerId, guest };
    }
  }

  return { allowed: false, kind: 'none', signedIn: false, guest };
}
