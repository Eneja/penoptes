/**
 * Panoptes invite-only access: account access codes and bare guest keys.
 *
 * Access codes are redeemed by a signed-in Clerk account and grant that
 * account a complimentary entitlement. Guest keys unlock Pro features in one
 * browser and are checked by the API through the HTTP endpoint in http.ts.
 * Only SHA-256 hashes are stored; plaintext is returned once, at creation.
 */

import { ConvexError, v } from "convex/values";
import {
  internalAction,
  internalMutation,
  internalQuery,
  type MutationCtx,
} from "./_generated/server";
import { anyApi } from "convex/server";
import type { Doc, Id } from "./_generated/dataModel";
import { isSignedInAccount, isSuperadmin } from "./lib/superadmin";
import { assertAccountWritable } from "./accountDeletion/guard";
import { PRODUCT_CATALOG } from "./config/productCatalog";
import { getFeaturesForPlan } from "./lib/entitlements";
import { recomputeEntitlementFromAllSubs } from "./payments/subscriptionHelpers";

const NO_EXPIRY = Date.UTC(2100, 0, 1);
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const KEY_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

export const ACCESS_PLANS = [
  "enterprise",
  "pro_business_monthly",
  "pro_monthly",
  "api_business",
  "api_starter",
] as const;

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function normalizeAccessCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function randomString(length: number, alphabet: string): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const byte of bytes) out += alphabet[byte % alphabet.length];
  return out;
}

function newAccessCode(): string {
  const raw = randomString(16, CODE_ALPHABET);
  return `PNX-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}`;
}

function newGuestKey(): string {
  return `pnx_${randomString(40, KEY_ALPHABET)}`;
}

function assertPlan(planKey: string): void {
  if (!(ACCESS_PLANS as readonly string[]).includes(planKey) || !PRODUCT_CATALOG[planKey]) {
    throw new ConvexError({ kind: "INVALID_PLAN", planKey });
  }
}

function requireSuperadmin(userId: string): string {
  if (!isSuperadmin(userId)) throw new ConvexError({ kind: "FORBIDDEN" });
  return userId;
}

function planRank(planKey: string): number {
  const features = getFeaturesForPlan(planKey);
  const order = ["free", "pro_monthly", "pro_business_monthly", "api_starter", "api_business", "enterprise"];
  return features.tier * 10 + Math.max(0, order.indexOf(planKey));
}

/**
 * Rewrites the user's complimentary entitlement from the access-code
 * redemptions that are still active, then recomputes the effective plan.
 */
async function syncComplimentaryFromCodes(ctx: MutationCtx, userId: string, now: number): Promise<void> {
  await assertAccountWritable(ctx, userId);
  const redemptions = await ctx.db
    .query("accessCodeRedemptions")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .collect();

  let best: { planKey: string; until: number } | null = null;
  for (const redemption of redemptions) {
    if (redemption.revokedAt !== undefined) continue;
    const code = await ctx.db.get(redemption.codeId);
    if (!code || code.revokedAt !== undefined) continue;
    const until = redemption.expiresAt ?? NO_EXPIRY;
    if (until <= now) continue;
    if (
      !best ||
      planRank(redemption.planKey) > planRank(best.planKey) ||
      (planRank(redemption.planKey) === planRank(best.planKey) && until > best.until)
    ) {
      best = { planKey: redemption.planKey, until };
    }
  }

  const existing = await ctx.db
    .query("entitlements")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .first();

  if (best) {
    if (existing) {
      await ctx.db.patch(existing._id, { compPlanKey: best.planKey, compUntil: best.until, updatedAt: now });
    } else {
      await ctx.db.insert("entitlements", {
        userId,
        planKey: best.planKey,
        features: getFeaturesForPlan(best.planKey),
        validUntil: best.until,
        compPlanKey: best.planKey,
        compUntil: best.until,
        updatedAt: now,
      });
    }
  } else if (existing && (existing.compUntil !== undefined || existing.compPlanKey !== undefined)) {
    await ctx.db.patch(existing._id, { compPlanKey: undefined, compUntil: undefined, updatedAt: now });
  }
  await recomputeEntitlementFromAllSubs(ctx, userId, now);
}

// ---------------------------------------------------------------------------
// Account access codes
// ---------------------------------------------------------------------------

export const redeemAccessCode = internalMutation({
  args: { code: v.string(), userId: v.string() },
  handler: async (ctx, args) => {
    const userId = args.userId;
    if (!userId) throw new ConvexError({ kind: "AUTH_REQUIRED" });
    const normalized = normalizeAccessCode(args.code);
    if (normalized.length < 8 || normalized.length > 64) {
      return { ok: false as const, reason: "invalid" as const };
    }
    const codeHash = await sha256Hex(normalized);
    const code = await ctx.db
      .query("accessCodes")
      .withIndex("by_codeHash", (q) => q.eq("codeHash", codeHash))
      .first();
    const now = Date.now();
    if (!code || code.revokedAt !== undefined) return { ok: false as const, reason: "invalid" as const };
    if (code.expiresAt !== undefined && code.expiresAt <= now) {
      return { ok: false as const, reason: "expired" as const };
    }

    const previous = await ctx.db
      .query("accessCodeRedemptions")
      .withIndex("by_codeId_userId", (q) => q.eq("codeId", code._id).eq("userId", userId))
      .first();
    if (previous && previous.revokedAt === undefined) {
      await syncComplimentaryFromCodes(ctx, userId, now);
      return { ok: true as const, planKey: code.planKey, alreadyRedeemed: true };
    }
    if (code.useCount >= code.maxUses) return { ok: false as const, reason: "exhausted" as const };

    if (previous) {
      await ctx.db.patch(previous._id, {
        revokedAt: undefined,
        redeemedAt: now,
        planKey: code.planKey,
        expiresAt: code.expiresAt,
      });
    } else {
      await ctx.db.insert("accessCodeRedemptions", {
        codeId: code._id,
        userId,
        planKey: code.planKey,
        expiresAt: code.expiresAt,
        redeemedAt: now,
      });
    }
    await ctx.db.patch(code._id, { useCount: code.useCount + 1 });
    await syncComplimentaryFromCodes(ctx, userId, now);
    return { ok: true as const, planKey: code.planKey, alreadyRedeemed: false };
  },
});

export const myAccess = internalQuery({
  args: { userId: v.optional(v.string()) },
  handler: async (_ctx, args) => {
    const userId = args.userId ?? null;
    if (!userId) return { signedIn: false, superadmin: false };
    return { signedIn: true, superadmin: isSuperadmin(userId), userId };
  },
});

// ---------------------------------------------------------------------------
// Superadmin management
// ---------------------------------------------------------------------------

export const adminCreateAccessCode = internalMutation({
  args: {
    callerId: v.string(),
    label: v.string(),
    planKey: v.string(),
    expiresAt: v.optional(v.number()),
    maxUses: v.number(),
  },
  handler: async (ctx, args) => {
    const adminId = requireSuperadmin(args.callerId);
    assertPlan(args.planKey);
    const label = args.label.trim().slice(0, 120);
    if (!label) throw new ConvexError({ kind: "LABEL_REQUIRED" });
    if (!Number.isInteger(args.maxUses) || args.maxUses < 1 || args.maxUses > 10_000) {
      throw new ConvexError({ kind: "INVALID_MAX_USES" });
    }
    if (args.expiresAt !== undefined && args.expiresAt <= Date.now()) {
      throw new ConvexError({ kind: "EXPIRY_IN_PAST" });
    }
    const code = newAccessCode();
    const id = await ctx.db.insert("accessCodes", {
      codeHash: await sha256Hex(normalizeAccessCode(code)),
      codePrefix: code.slice(0, 8),
      label,
      planKey: args.planKey,
      expiresAt: args.expiresAt,
      maxUses: args.maxUses,
      useCount: 0,
      createdAt: Date.now(),
      createdBy: adminId,
    });
    return { id, code };
  },
});

export const adminCreateGuestKey = internalMutation({
  args: {
    callerId: v.string(),
    label: v.string(),
    planKey: v.string(),
    expiresAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const adminId = requireSuperadmin(args.callerId);
    assertPlan(args.planKey);
    const label = args.label.trim().slice(0, 120);
    if (!label) throw new ConvexError({ kind: "LABEL_REQUIRED" });
    if (args.expiresAt !== undefined && args.expiresAt <= Date.now()) {
      throw new ConvexError({ kind: "EXPIRY_IN_PAST" });
    }
    const key = newGuestKey();
    const id = await ctx.db.insert("guestKeys", {
      keyHash: await sha256Hex(key),
      keyPrefix: key.slice(0, 10),
      label,
      planKey: args.planKey,
      expiresAt: args.expiresAt,
      createdAt: Date.now(),
      createdBy: adminId,
    });
    return { id, key };
  },
});

export const adminListAccess = internalQuery({
  args: { callerId: v.string() },
  handler: async (ctx, args) => {
    requireSuperadmin(args.callerId);
    const codes = await ctx.db.query("accessCodes").withIndex("by_createdAt").order("desc").take(200);
    const keys = await ctx.db.query("guestKeys").withIndex("by_createdAt").order("desc").take(200);
    const codeRows = [];
    for (const code of codes) {
      const redemptions = await ctx.db
        .query("accessCodeRedemptions")
        .withIndex("by_codeId", (q) => q.eq("codeId", code._id))
        .collect();
      codeRows.push({
        id: code._id,
        label: code.label,
        prefix: code.codePrefix,
        planKey: code.planKey,
        expiresAt: code.expiresAt ?? null,
        maxUses: code.maxUses,
        useCount: code.useCount,
        createdAt: code.createdAt,
        revokedAt: code.revokedAt ?? null,
        redemptions: redemptions.map((r) => ({
          userId: r.userId,
          redeemedAt: r.redeemedAt,
          revokedAt: r.revokedAt ?? null,
        })),
      });
    }
    return {
      codes: codeRows,
      keys: keys.map((k) => ({
        id: k._id,
        label: k.label,
        prefix: k.keyPrefix,
        planKey: k.planKey,
        expiresAt: k.expiresAt ?? null,
        createdAt: k.createdAt,
        lastUsedAt: k.lastUsedAt ?? null,
        revokedAt: k.revokedAt ?? null,
      })),
    };
  },
});

async function revokeRedemptions(
  ctx: MutationCtx,
  redemptions: Doc<"accessCodeRedemptions">[],
  now: number,
): Promise<void> {
  const users = new Set<string>();
  for (const redemption of redemptions) {
    if (redemption.revokedAt === undefined) {
      await ctx.db.patch(redemption._id, { revokedAt: now });
    }
    users.add(redemption.userId);
  }
  for (const userId of users) await syncComplimentaryFromCodes(ctx, userId, now);
}

export const adminRevokeAccessCode = internalMutation({
  args: { codeId: v.id("accessCodes"), callerId: v.string() },
  handler: async (ctx, args) => {
    requireSuperadmin(args.callerId);
    const code = await ctx.db.get(args.codeId);
    if (!code) throw new ConvexError({ kind: "NOT_FOUND" });
    const now = Date.now();
    if (code.revokedAt === undefined) await ctx.db.patch(code._id, { revokedAt: now });
    const redemptions = await ctx.db
      .query("accessCodeRedemptions")
      .withIndex("by_codeId", (q) => q.eq("codeId", code._id))
      .collect();
    await revokeRedemptions(ctx, redemptions, now);
    return { revoked: true, users: new Set(redemptions.map((r) => r.userId)).size };
  },
});

export const adminRevokeGuestKey = internalMutation({
  args: { keyId: v.id("guestKeys"), callerId: v.string() },
  handler: async (ctx, args) => {
    requireSuperadmin(args.callerId);
    const key = await ctx.db.get(args.keyId);
    if (!key) throw new ConvexError({ kind: "NOT_FOUND" });
    if (key.revokedAt === undefined) await ctx.db.patch(key._id, { revokedAt: Date.now() });
    return { revoked: true };
  },
});

/** Removes access granted by access codes from one user. */
export const adminRevokeUserAccess = internalMutation({
  args: { userId: v.string(), callerId: v.string() },
  handler: async (ctx, args) => {
    requireSuperadmin(args.callerId);
    const userId = args.userId.trim();
    if (!userId) throw new ConvexError({ kind: "USER_REQUIRED" });
    if (isSuperadmin(userId)) throw new ConvexError({ kind: "CANNOT_REVOKE_SUPERADMIN" });
    const redemptions = await ctx.db
      .query("accessCodeRedemptions")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .collect();
    await revokeRedemptions(ctx, redemptions, Date.now());
    return { revoked: true, redemptions: redemptions.length };
  },
});

export const adminInvite = internalAction({
  args: { email: v.string(), callerId: v.string() },
  handler: async (_ctx, args): Promise<{ ok: boolean; error?: string }> => {
    if (!isSuperadmin(args.callerId)) throw new ConvexError({ kind: "FORBIDDEN" });
    const email = args.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return { ok: false, error: "Enter a valid email address." };
    }
    const secret = process.env.CLERK_SECRET_KEY;
    if (!secret) return { ok: false, error: "CLERK_SECRET_KEY is not configured in Convex." };
    const response = await fetch("https://api.clerk.com/v1/invitations", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
        "User-Agent": "Panoptes-Admin/1.0",
      },
      body: JSON.stringify({
        email_address: email,
        redirect_url: "https://app.panoptes.space/access",
        notify: true,
      }),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      return { ok: false, error: `Clerk rejected the invitation (${response.status}). ${detail.slice(0, 200)}` };
    }
    return { ok: true };
  },
});

// ---------------------------------------------------------------------------
// Server-side checks used by the Vercel API and middleware
// ---------------------------------------------------------------------------

export const validateGuestKeyByHash = internalQuery({
  args: { keyHash: v.string() },
  handler: async (ctx, args) => {
    const key = await ctx.db
      .query("guestKeys")
      .withIndex("by_keyHash", (q) => q.eq("keyHash", args.keyHash))
      .first();
    const now = Date.now();
    if (!key || key.revokedAt !== undefined) return null;
    if (key.expiresAt !== undefined && key.expiresAt <= now) return null;
    return {
      id: key._id,
      planKey: key.planKey,
      tier: getFeaturesForPlan(key.planKey).tier,
      features: getFeaturesForPlan(key.planKey),
      expiresAt: key.expiresAt ?? null,
      lastUsedAt: key.lastUsedAt ?? null,
    };
  },
});

export const guestKeyById = internalQuery({
  args: { keyId: v.string() },
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId("guestKeys", args.keyId);
    if (!id) return null;
    const key = await ctx.db.get(id);
    const now = Date.now();
    if (!key || key.revokedAt !== undefined) return null;
    if (key.expiresAt !== undefined && key.expiresAt <= now) return null;
    return {
      planKey: key.planKey,
      features: getFeaturesForPlan(key.planKey),
      validUntil: key.expiresAt ?? NO_EXPIRY,
    };
  },
});

export const touchGuestKey = internalMutation({
  args: { keyId: v.id("guestKeys") },
  handler: async (ctx, args) => {
    const key = await ctx.db.get(args.keyId as Id<"guestKeys">);
    if (key) await ctx.db.patch(key._id, { lastUsedAt: Date.now() });
  },
});

export const userHasAccess = internalQuery({
  args: { userId: v.string() },
  handler: async (ctx, args) => {
    if (isSuperadmin(args.userId)) return { allowed: true, superadmin: true, planKey: "enterprise" };
    // Anyone who signs in has access to every feature.
    if (isSignedInAccount(args.userId)) return { allowed: true, superadmin: false, planKey: "enterprise" };
    const entitlement = await ctx.runQuery(anyApi.entitlements!.getEntitlementsByUserId as any, { userId: args.userId });
    const tier = entitlement?.features?.tier ?? 0;
    const active = (entitlement?.validUntil ?? 0) > Date.now();
    return {
      allowed: tier >= 1 && active,
      superadmin: false,
      planKey: entitlement?.planKey ?? "free",
    };
  },
});
