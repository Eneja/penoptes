import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import schema from "../schema";
import { SUPERADMIN_VALID_UNTIL } from "../lib/superadmin";
import { getFeaturesForPlan } from "../lib/entitlements";

const modules = import.meta.glob("../**/*.ts");

const userAccess = makeFunctionReference<"query">("access:userHasAccess");
const entitlements = makeFunctionReference<"query">("entitlements:getEntitlementsByUserId");
const grant = makeFunctionReference<"mutation">("signedInAccess:grantSignedInEnterprise");

beforeEach(() => {
  // Exercise the deployed rule: every signed-in account has Enterprise access.
  vi.stubEnv("PANOPTES_TEST_LEGACY_ENTITLEMENTS", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("signed-in Panoptes accounts", () => {
  test("a signed-in account without an access code has site access and Enterprise features", async () => {
    const t = convexTest(schema, modules);
    expect(await t.query(userAccess, { userId: "user_signed_in" })).toMatchObject({
      allowed: true,
      planKey: "enterprise",
    });
    expect(await t.query(entitlements, { userId: "user_signed_in" })).toMatchObject({
      planKey: "enterprise",
      validUntil: SUPERADMIN_VALID_UNTIL,
      features: { tier: getFeaturesForPlan("enterprise").tier },
    });
  });

  test("guest-key principals and anonymous checkout IDs keep their own plans", async () => {
    const t = convexTest(schema, modules);
    expect(await t.query(userAccess, { userId: "anon_checkout_1" })).toMatchObject({ allowed: false });
    expect(await t.query(entitlements, { userId: "anon_checkout_1" })).toMatchObject({ planKey: "free" });
    expect(await t.query(entitlements, { userId: "guestkey:abc" })).toMatchObject({ planKey: "free" });
  });

  test("the migration writes Enterprise rows for existing signed-in accounts", async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      await ctx.db.insert("users", { userId: "user_existing", firstSeenAt: Date.now(), lastSeenAt: Date.now() });
      await ctx.db.insert("entitlements", {
        userId: "user_existing",
        planKey: "free",
        features: getFeaturesForPlan("free"),
        validUntil: 0,
        updatedAt: Date.now(),
      });
      await ctx.db.insert("entitlements", {
        userId: "guestkey:legacy",
        planKey: "free",
        features: getFeaturesForPlan("free"),
        validUntil: 0,
        updatedAt: Date.now(),
      });
    });

    await t.mutation(grant, {});
    await t.finishInProgressScheduledFunctions();

    const rows = await t.run((ctx) => ctx.db.query("entitlements").collect());
    const signedIn = rows.find((row) => row.userId === "user_existing");
    const guest = rows.find((row) => row.userId === "guestkey:legacy");
    expect(signedIn).toMatchObject({ planKey: "enterprise", validUntil: SUPERADMIN_VALID_UNTIL });
    expect(signedIn?.features.tier).toBeGreaterThanOrEqual(3);
    expect(guest).toMatchObject({ planKey: "free" });
  });
});
