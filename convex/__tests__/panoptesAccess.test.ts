import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import { afterEach, describe, expect, test, vi } from "vitest";
import schema from "../schema";

const modules = import.meta.glob("../**/*.ts");

const createCode = makeFunctionReference<"mutation">("access:adminCreateAccessCode");
const createKey = makeFunctionReference<"mutation">("access:adminCreateGuestKey");
const redeem = makeFunctionReference<"mutation">("access:redeemAccessCode");
const revokeCode = makeFunctionReference<"mutation">("access:adminRevokeAccessCode");
const revokeKey = makeFunctionReference<"mutation">("access:adminRevokeGuestKey");
const revokeUser = makeFunctionReference<"mutation">("access:adminRevokeUserAccess");
const list = makeFunctionReference<"query">("access:adminListAccess");
const validateKey = makeFunctionReference<"query">("access:validateGuestKeyByHash");
const userAccess = makeFunctionReference<"query">("access:userHasAccess");
const entitlements = makeFunctionReference<"query">("entitlements:getEntitlementsByUserId");

const ADMIN = "user_superadmin";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function setup() {
  vi.stubEnv("SUPERADMIN_USER_IDS", ADMIN);
  return convexTest(schema, modules);
}

describe("Panoptes access codes", () => {
  test("only a superadmin can create codes", async () => {
    const t = setup();
    await expect(t.mutation(createCode, {
      callerId: "user_other", label: "Nope", planKey: "enterprise", maxUses: 1,
    })).rejects.toThrow();
  });

  test("redeeming a code grants its plan and repeating it does not use another slot", async () => {
    const t = setup();
    const created = await t.mutation(createCode, {
      callerId: ADMIN, label: "Analyst", planKey: "enterprise", maxUses: 1,
    }) as { code: string };
    expect(created.code).toMatch(/^PNX-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    expect(await t.query(userAccess, { userId: "user_a" })).toMatchObject({ allowed: false });
    const result = await t.mutation(redeem, { code: created.code.toLowerCase(), userId: "user_a" });
    expect(result).toMatchObject({ ok: true, planKey: "enterprise", alreadyRedeemed: false });
    expect(await t.query(userAccess, { userId: "user_a" })).toMatchObject({ allowed: true, planKey: "enterprise" });

    expect(await t.mutation(redeem, { code: created.code, userId: "user_a" })).toMatchObject({ ok: true, alreadyRedeemed: true });
    expect(await t.mutation(redeem, { code: created.code, userId: "user_b" })).toMatchObject({ ok: false, reason: "exhausted" });

    const stored = await t.run((ctx) => ctx.db.query("accessCodes").collect());
    expect(stored).toHaveLength(1);
    expect(stored[0]?.useCount).toBe(1);
    expect(JSON.stringify(stored)).not.toContain(created.code);
  });

  test("invalid and expired codes are refused", async () => {
    const t = setup();
    expect(await t.mutation(redeem, { code: "PNX-AAAA-AAAA-AAAA-AAAA", userId: "user_a" })).toMatchObject({ ok: false, reason: "invalid" });

    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const created = await t.mutation(createCode, {
      callerId: ADMIN, label: "Short", planKey: "pro_monthly", maxUses: 5, expiresAt: Date.parse("2026-01-02T00:00:00Z"),
    }) as { code: string };
    vi.setSystemTime(new Date("2026-01-03T00:00:00Z"));
    expect(await t.mutation(redeem, { code: created.code, userId: "user_a" })).toMatchObject({ ok: false, reason: "expired" });
  });

  test("revoking a code removes the access it granted", async () => {
    const t = setup();
    const created = await t.mutation(createCode, {
      callerId: ADMIN, label: "Team", planKey: "pro_business_monthly", maxUses: 3,
    }) as { id: string; code: string };
    await t.mutation(redeem, { code: created.code, userId: "user_a" });
    expect(await t.query(userAccess, { userId: "user_a" })).toMatchObject({ allowed: true });

    await t.mutation(revokeCode, { callerId: ADMIN, codeId: created.id });
    expect(await t.query(userAccess, { userId: "user_a" })).toMatchObject({ allowed: false });
    expect(await t.mutation(redeem, { code: created.code, userId: "user_c" })).toMatchObject({ ok: false, reason: "invalid" });
  });

  test("revoking one code keeps access granted by another active code", async () => {
    const t = setup();
    const first = await t.mutation(createCode, {
      callerId: ADMIN, label: "First", planKey: "pro_monthly", maxUses: 1,
    }) as { id: string; code: string };
    const second = await t.mutation(createCode, {
      callerId: ADMIN, label: "Second", planKey: "enterprise", maxUses: 1,
    }) as { code: string };
    await t.mutation(redeem, { code: first.code, userId: "user_a" });
    await t.mutation(redeem, { code: second.code, userId: "user_a" });
    expect(await t.query(userAccess, { userId: "user_a" })).toMatchObject({ allowed: true, planKey: "enterprise" });

    await t.mutation(revokeCode, { callerId: ADMIN, codeId: first.id });
    expect(await t.query(userAccess, { userId: "user_a" })).toMatchObject({ allowed: true, planKey: "enterprise" });
  });

  test("revoking a user's access removes code grants and refuses superadmins", async () => {
    const t = setup();
    const created = await t.mutation(createCode, {
      callerId: ADMIN, label: "User", planKey: "enterprise", maxUses: 1,
    }) as { code: string };
    await t.mutation(redeem, { code: created.code, userId: "user_a" });
    await t.mutation(revokeUser, { callerId: ADMIN, userId: "user_a" });
    expect(await t.query(userAccess, { userId: "user_a" })).toMatchObject({ allowed: false });
    await expect(t.mutation(revokeUser, { callerId: ADMIN, userId: ADMIN })).rejects.toThrow();
  });

  test("a non-superadmin cannot list access records", async () => {
    const t = setup();
    await expect(t.query(list, { callerId: "user_a" })).rejects.toThrow();
    await expect(t.query(list, { callerId: ADMIN })).resolves.toMatchObject({ codes: [], keys: [] });
  });

  test("superadmins have enterprise access", async () => {
    const t = setup();
    expect(await t.query(userAccess, { userId: ADMIN })).toMatchObject({ allowed: true, superadmin: true, planKey: "enterprise" });
    expect(await t.query(entitlements, { userId: ADMIN })).toMatchObject({ planKey: "enterprise" });
  });
});

describe("Panoptes guest keys", () => {
  test("a guest key validates by hash with its own plan and stops after revocation", async () => {
    const t = setup();
    const created = await t.mutation(createKey, {
      callerId: ADMIN, label: "Guest", planKey: "pro_monthly",
    }) as { id: string; key: string };
    expect(created.key).toMatch(/^pnx_[A-Za-z0-9]{40}$/);
    const keyHash = await sha256Hex(created.key);
    expect(await t.query(validateKey, { keyHash })).toMatchObject({ id: created.id, planKey: "pro_monthly" });
    expect(await t.query(validateKey, { keyHash: "0".repeat(64) })).toBeNull();

    const stored = await t.run((ctx) => ctx.db.query("guestKeys").collect());
    expect(JSON.stringify(stored)).not.toContain(created.key);

    await t.mutation(revokeKey, { callerId: ADMIN, keyId: created.id });
    expect(await t.query(validateKey, { keyHash })).toBeNull();
  });

  test("an expired guest key is refused", async () => {
    const t = setup();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const created = await t.mutation(createKey, {
      callerId: ADMIN, label: "Temporary", planKey: "enterprise", expiresAt: Date.parse("2026-01-02T00:00:00Z"),
    }) as { key: string };
    const keyHash = await sha256Hex(created.key);
    expect(await t.query(validateKey, { keyHash })).not.toBeNull();
    vi.setSystemTime(new Date("2026-01-03T00:00:00Z"));
    expect(await t.query(validateKey, { keyHash })).toBeNull();
  });

  test("only a superadmin can create guest keys", async () => {
    const t = setup();
    await expect(t.mutation(createKey, { callerId: "user_a", label: "Nope", planKey: "enterprise" })).rejects.toThrow();
  });
});
