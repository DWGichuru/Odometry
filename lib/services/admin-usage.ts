import { cache } from "react";
import { parseAdminEmails, realUserWhere } from "@/lib/admin";
import { prisma } from "@/lib/prisma";

/** Every real driver's shifts, read once per request for all the Usage cards. */
export const getUsageShifts = cache(() =>
  prisma.shift.findMany({
    where: { user: realUserWhere(parseAdminEmails(process.env.ADMIN_EMAILS)) },
    select: {
      userId: true,
      createdAt: true,
      entrySource: true,
      startTime: true,
      endTime: true,
      tripsCompleted: true,
      distanceKm: true,
      amountEarned: true,
      user: { select: { currency: true } },
      earnings: { select: { platform: true } },
    },
  }),
);
