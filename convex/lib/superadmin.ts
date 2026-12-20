/** Clerk user IDs listed in SUPERADMIN_USER_IDS have permanent Enterprise access. */
export const SUPERADMIN_VALID_UNTIL = Date.UTC(2100, 0, 1);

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
