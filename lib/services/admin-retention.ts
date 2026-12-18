import { parseAdminEmails, realUserWhere } from "@/lib/admin";
import { firstCohortStart, retentionByCohort, type RetentionCohort } from "@/lib/admin-retention";
import { prisma } from "@/lib/prisma";

export async function getRetentionCohorts(): Promise<RetentionCohort[]> {
  const now = new Date();
  const users = await prisma.user.findMany({
    where: {
      ...realUserWhere(parseAdminEmails(process.env.ADMIN_EMAILS)),
      createdAt: { gte: firstCohortStart(now) },
    },
    select: { createdAt: true, shifts: { select: { createdAt: true } } },
  });

  return retentionByCohort(
    users.map((user) => ({
      signedUpAt: user.createdAt,
      shiftsLoggedAt: user.shifts.map((shift) => shift.createdAt),
    })),
    now,
  );
}
