import { cache } from "react";
import { parseAdminEmails, realUserWhere } from "@/lib/admin";
import { summarizeActivation, type ActivationStats } from "@/lib/admin-activation";
import { prisma } from "@/lib/prisma";

export const getActivationStats = cache(async (): Promise<ActivationStats> => {
  const realUsers = realUserWhere(parseAdminEmails(process.env.ADMIN_EMAILS));

  const [users, shiftGroups] = await Promise.all([
    prisma.user.findMany({ where: realUsers, select: { id: true, createdAt: true } }),
    prisma.shift.groupBy({
      by: ["userId"],
      where: { user: realUsers },
      _min: { createdAt: true },
      _count: true,
    }),
  ]);
  const shiftsByUser = new Map(shiftGroups.map((g) => [g.userId, g]));

  return summarizeActivation(
    users.map((user) => {
      const shifts = shiftsByUser.get(user.id);
      return {
        signedUpAt: user.createdAt,
        firstShiftLoggedAt: shifts?._min.createdAt ?? null,
        shiftCount: shifts?._count ?? 0,
      };
    }),
    new Date(),
  );
});
