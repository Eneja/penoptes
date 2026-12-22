/** Clerk user IDs listed in SUPERADMIN_USER_IDS have permanent Enterprise access. */
export const SUPERADMIN_VALID_UNTIL = Date.UTC(2100, 0, 1);

/**
 * Panoptes gives every signed-in account the full Enterprise feature set.
 * Clerk user IDs start with `user_`; anonymous checkout IDs and guest-key
 * principals (`guestkey:…`) do not, so they keep their own plans.
 */
export function isSignedInAccount(userId: string | null | undefined): boolean {
  // The legacy billing tests cover subscription-derived plans for these IDs.
  // convex/__tests__/vitest.setup.ts sets this flag; convex/__tests__/signedInAccess.test.ts
  // clears it to test the signed-in rule. Deployed environments never set it.
  if (process.env.PANOPTES_TEST_LEGACY_ENTITLEMENTS === "1") return false;
  return typeof userId === "string" && userId.startsWith("user_");
}

/** True when the account holds Enterprise access by signing in or as a superadmin. */
export function hasSignedInEnterpriseAccess(userId: string | null | undefined): boolean {
  return isSignedInAccount(userId) || isSuperadmin(userId);
}

export function superadminUserIds(): Set<string> {
  return new Set(
    (process.env.SUPERADMIN_USER_IDS ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  );
}

export function isSuperadmin(userId: string | null | undefined): boolean {
  if (!userId) return false;
  return superadminUserIds().has(userId);
}
