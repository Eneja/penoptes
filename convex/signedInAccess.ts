/**
 * Gives every signed-in Panoptes account a stored Enterprise entitlement.
 *
 * The entitlement queries already answer Enterprise for signed-in accounts,
 * but many Convex features (alerts, API keys, embed keys, MCP tokens, team
 * dashboards, company monitoring) and the paid-user listings read the stored
 * `entitlements` row directly. This migration writes that row for accounts
 * that already exist; `ensureSignedInEntitlement` keeps it current when an
 * account signs in.
 */

import { v } from "convex/values";
import { makeFunctionReference } from "convex/server";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { isAccountDeleting } from "./accountDeletion/guard";
import { hasSignedInEnterpriseAccess, SUPERADMIN_VALID_UNTIL } from "./lib/superadmin";
import { recomputeEntitlementFromAllSubs } from "./payments/subscriptionHelpers";

/** Writes the Enterprise entitlement for a signed-in account when its stored row lacks it. */
export async function ensureSignedInEntitlement(ctx: MutationCtx, userId: string): Promise<boolean> {
  if (!hasSignedInEnterpriseAccess(userId)) return false;
  if (await isAccountDeleting(ctx, userId)) return false;
  const entitlement = await ctx.db
    .query("entitlements")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .first();
  if (
    entitlement
    && entitlement.planKey === "enterprise"
    && entitlement.validUntil >= SUPERADMIN_VALID_UNTIL
    && entitlement.features.tier >= 3
  ) {
    return false;
  }
  await recomputeEntitlementFromAllSubs(ctx, userId, Date.now());
  return true;
}

type MigrationPage = { cursor?: string | null };
const grantSignedInEnterpriseRef = makeFunctionReference<"mutation", MigrationPage>("signedInAccess:grantSignedInEnterprise");
const grantSignedInEnterpriseRowsRef = makeFunctionReference<"mutation", MigrationPage>("signedInAccess:grantSignedInEnterpriseRows");

/** One page of the migration over the `users` table. Schedules the next page itself. */
export const grantSignedInEnterprise = internalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, args) => {
    const page = await ctx.db.query("users").paginate({ cursor: args.cursor ?? null, numItems: 50 });
    let granted = 0;
    for (const user of page.page) {
      if (await ensureSignedInEntitlement(ctx, user.userId)) granted += 1;
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, grantSignedInEnterpriseRef, { cursor: page.continueCursor });
    } else {
      // Accounts that have an entitlement row but no `users` row.
      await ctx.scheduler.runAfter(0, grantSignedInEnterpriseRowsRef, { cursor: null });
    }
    console.log(`[signedInAccess] users page granted=${granted} scanned=${page.page.length} done=${page.isDone}`);
    return { granted, scanned: page.page.length, isDone: page.isDone };
  },
});

/** One page of the migration over existing `entitlements` rows. */
export const grantSignedInEnterpriseRows = internalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, args) => {
    const page = await ctx.db.query("entitlements").paginate({ cursor: args.cursor ?? null, numItems: 50 });
    let granted = 0;
    for (const row of page.page) {
      if (await ensureSignedInEntitlement(ctx, row.userId)) granted += 1;
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, grantSignedInEnterpriseRowsRef, { cursor: page.continueCursor });
    }
    console.log(`[signedInAccess] entitlements page granted=${granted} scanned=${page.page.length} done=${page.isDone}`);
    return { granted, scanned: page.page.length, isDone: page.isDone };
  },
});
