import type { Prisma } from "@/generated/prisma/client";
import { DEMO_EMAIL } from "@/lib/demo-data";

const TEST_EMAIL_DOMAIN = "@odometry.dev";

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Parses the comma-separated ADMIN_EMAILS value. */
export function parseAdminEmails(raw: string | undefined): string[] {
  return (raw ?? "").split(",").map(normalizeEmail).filter(Boolean);
}

export function isAdminAccount(
  user: { email: string; emailVerified: Date | null } | null,
  adminEmails: string[],
): boolean {
  if (!user?.emailVerified) return false;
  return adminEmails.includes(normalizeEmail(user.email));
}

/** Must match the same emails that realUserWhere leaves out. */
export function isInternalEmail(email: string, adminEmails: string[]): boolean {
  const normalized = normalizeEmail(email);
  return [DEMO_EMAIL, ...adminEmails].includes(normalized) || normalized.endsWith(TEST_EMAIL_DOMAIN);
}

/** Matches real drivers only: every admin statistic leaves out admin, demo, and test accounts. */
export function realUserWhere(adminEmails: string[]): Prisma.UserWhereInput {
  return {
    NOT: {
      OR: [
        { email: { in: [DEMO_EMAIL, ...adminEmails] } },
        { email: { endsWith: TEST_EMAIL_DOMAIN } },
      ],
    },
  };
}
