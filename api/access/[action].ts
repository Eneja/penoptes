/**
 * Penoptes access endpoints.
 *
 * GET  /api/access/config  public Clerk publishable key for the access pages
 * GET  /api/access/status  who the caller is and whether they have access
 * POST /api/access/redeem  redeem an account access code (signed-in users)
 * POST /api/access/guest   store a guest key in an HttpOnly cookie
 * POST /api/access/guest-clear
 * POST /api/access/admin   superadmin operations: list, create, revoke, invite
 */

import {
  GUEST_KEY_COOKIE,
  clerkUserIdFromRequest,
  decideAccess,
  userHasAccess,
  validateGuestKey,
} from '../../server/_shared/penoptes-access';
// @ts-expect-error JS module without declarations.
import { checkRateLimit } from '../_rate-limit.js';

export const config = { runtime: 'edge' };

const ADMIN_OPS = new Set(['list', 'create-code', 'create-key', 'revoke-code', 'revoke-key', 'revoke-user', 'invite']);

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex, nofollow',
      ...extra,
    },
  });
}

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return request.headers.get('sec-fetch-site') !== 'cross-site';
  try {
    return new URL(origin).host === new URL(request.url).host || new URL(origin).host === (request.headers.get('host') ?? '');
  } catch {
    return false;
  }
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    return body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

async function convexAccess(payload: Record<string, unknown>): Promise<{ status: number; body: unknown }> {
  const siteUrl = (process.env.CONVEX_SITE_URL ?? '').replace(/\/+$/, '');
  const secret = process.env.CONVEX_SERVER_SHARED_SECRET ?? '';
  if (!siteUrl || !secret) return { status: 503, body: { error: 'Access service is not configured' } };
  try {
    const response = await fetch(`${siteUrl}/api/internal-penoptes-access`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-convex-shared-secret': secret,
        'User-Agent': 'penoptes-access/1.0',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8_000),
    });
    const body = await response.json().catch(() => ({ error: 'INVALID_RESPONSE' }));
    return { status: response.status, body };
  } catch {
    return { status: 503, body: { error: 'Access service is unavailable' } };
  }
}

function guestCookie(request: Request, value: string, maxAge: number): string {
  const host = (request.headers.get('host') ?? new URL(request.url).hostname).toLowerCase().split(':')[0] ?? '';
  const domain = host === 'penoptes.space' || host.endsWith('.penoptes.space') ? '; Domain=.penoptes.space' : '';
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${GUEST_KEY_COOKIE}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}${domain}; HttpOnly${secure}; SameSite=Lax`;
}

export default async function handler(request: Request): Promise<Response> {
  const action = new URL(request.url).pathname.split('/').filter(Boolean).pop() ?? '';

  if (action === 'config' && request.method === 'GET') {
    return json({
      clerkPublishableKey: process.env.VITE_CLERK_PUBLISHABLE_KEY || process.env.CLERK_PUBLISHABLE_KEY || '',
    });
  }

  if (action === 'status' && request.method === 'GET') {
    const decision = await decideAccess(request);
    const userId = decision.userId ?? await clerkUserIdFromRequest(request);
    const access = userId ? await userHasAccess(userId) : null;
    return json({
      allowed: decision.allowed,
      kind: decision.kind,
      signedIn: Boolean(userId),
      userId: userId ?? null,
      superadmin: access?.superadmin === true,
      planKey: access?.planKey ?? decision.guest?.planKey ?? null,
      guest: decision.guest?.valid === true,
    });
  }

  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, { Allow: 'GET, POST' });
  if (!sameOrigin(request)) return json({ error: 'Cross-site request refused' }, 403);

  const limited = await checkRateLimit(request, {}, {
    scope: `penoptes-access-${action}`,
    limit: 20,
    window: '60 s',
  });
  if (limited) return limited;

  if (action === 'guest') {
    const body = await readJson(request);
    const key = typeof body.key === 'string' ? body.key.trim() : '';
    const grant = await validateGuestKey(key);
    if (!grant.valid) return json({ ok: false, error: 'This guest key is invalid, expired, or revoked.' }, 401);
    const maxAge = grant.expiresAt
      ? Math.max(60, Math.min(Math.floor((grant.expiresAt - Date.now()) / 1000), 365 * 24 * 3600))
      : 180 * 24 * 3600;
    return json({ ok: true, planKey: grant.planKey }, 200, { 'Set-Cookie': guestCookie(request, key, maxAge) });
  }

  if (action === 'guest-clear') {
    return json({ ok: true }, 200, { 'Set-Cookie': guestCookie(request, '', 0) });
  }

  const userId = await clerkUserIdFromRequest(request);

  if (action === 'redeem') {
    if (!userId) return json({ ok: false, error: 'Sign in before entering an access code.' }, 401);
    const body = await readJson(request);
    const code = typeof body.code === 'string' ? body.code.slice(0, 64) : '';
    const result = await convexAccess({ op: 'redeem', userId, code });
    return json(result.body, result.status);
  }

  if (action === 'admin') {
    if (!userId) return json({ error: 'Sign in required' }, 401);
    if (!(await userHasAccess(userId)).superadmin) return json({ error: 'Superadmin access required' }, 403);
    const body = await readJson(request);
    const op = typeof body.op === 'string' ? body.op : '';
    if (!ADMIN_OPS.has(op)) return json({ error: 'Unknown operation' }, 400);
    const { userId: _ignored, ...rest } = body;
    const result = await convexAccess({ ...rest, op, userId });
    return json(result.body, result.status);
  }

  return json({ error: 'Not found' }, 404);
}
