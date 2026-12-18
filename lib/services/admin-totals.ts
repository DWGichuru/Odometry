import { parseAdminEmails, realUserWhere } from "@/lib/admin";
import { summarizeDriverTotals, type DriverTotals } from "@/lib/admin-totals";
import { prisma } from "@/lib/prisma";

export async function getDriverTotals(): Promise<DriverTotals> {
  const shifts = await prisma.shift.findMany({
    where: { user: realUserWhere(parseAdminEmails(process.env.ADMIN_EMAILS)) },
    select: {
      userId: true,
      startTime: true,
      endTime: true,
      tripsCompleted: true,
      distanceKm: true,
      amountEarned: true,
      user: { select: { currency: true } },
    },
  });

  return summarizeDriverTotals(shifts);
}
