import { cache } from "react";
import { parseAdminEmails, realUserWhere } from "@/lib/admin";
import type { DriverHistory } from "@/lib/admin-retention";
import { prisma } from "@/lib/prisma";

/**
 * Every real account's sign-up and shift-logging times, read once per request for the
 * Overview's sign-up and retention figures. Fine at today's size; past roughly 100,000
 * shifts, count in SQL instead.
 */
export const getSignUpHistory = cache(async (): Promise<DriverHistory[]> => {
  const realUsers = realUserWhere(parseAdminEmails(process.env.ADMIN_EMAILS));
  const [users, shifts] = await Promise.all([
    prisma.user.findMany({ where: realUsers, select: { id: true, createdAt: true } }),
    prisma.shift.findMany({ where: { user: realUsers }, select: { userId: true, createdAt: true } }),
  ]);

  const loggedAt = new Map<string, Date[]>();
  for (const shift of shifts) {
    const list = loggedAt.get(shift.userId);
    if (list) list.push(shift.createdAt);
    else loggedAt.set(shift.userId, [shift.createdAt]);
  }
  return users.map((user) => ({ signedUpAt: user.createdAt, shiftsLoggedAt: loggedAt.get(user.id) ?? [] }));
});
