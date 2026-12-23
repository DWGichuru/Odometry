import { cache } from "react";
import type { Prisma } from "@/generated/prisma/client";
import { parseAdminEmails, realUserWhere } from "@/lib/admin";
import type { Activation } from "@/lib/admin-checkout";
import { withoutVisits, type UsageEvent } from "@/lib/admin-events";
import { periodStart, type Period } from "@/lib/admin-period";
import { SUBSCRIPTION_ROW_SELECT, subscriptionState } from "@/lib/admin-subscriptions";
import { prisma } from "@/lib/prisma";

const realUsers = () => realUserWhere(parseAdminEmails(process.env.ADMIN_EMAILS));

/** Usage events in the period, read once per request for every card that shows them. */
export const getUsageEvents = cache(async (period: Period): Promise<UsageEvent[]> => {
  const since = periodStart(new Date(), period);
  const inPeriod: Prisma.AppEventWhereInput = since ? { createdAt: { gte: since } } : {};

  const [events, internalVisits] = await Promise.all([
    prisma.appEvent.findMany({
      where: { ...inPeriod, OR: [{ userId: null }, { user: realUsers() }] },
      select: {
        name: true,
        client: true,
        clientVersion: true,
        userId: true,
        visitId: true,
        props: true,
        createdAt: true,
      },
    }),
    prisma.appEvent.findMany({
      where: { ...inPeriod, visitId: { not: null }, user: { NOT: realUsers() } },
      distinct: ["visitId"],
      select: { visitId: true },
    }),
  ]);
  // Rows are written only through track(), whose types come from the same catalogue.
  return withoutVisits(
    events as unknown as UsageEvent[],
    new Set(internalVisits.flatMap(({ visitId }) => visitId ?? [])),
  );
});

/** The oldest usage record. Records are deleted after 13 months, so this moves forward. */
export const getRecordsSince = cache(async (): Promise<Date | null> => {
  const { _min } = await prisma.appEvent.aggregate({ _min: { createdAt: true } });
  return _min.createdAt;
});

export async function getPayingUserIds(): Promise<Set<string>> {
  const rows = await prisma.subscription.findMany({
    where: { user: realUsers(), provider: { not: null } },
    select: { ...SUBSCRIPTION_ROW_SELECT, userId: true },
  });
  const now = new Date();
  return new Set(rows.filter((row) => subscriptionState(row, now) === "paying").map((row) => row.userId));
}

/** When real drivers' subscriptions started, for matching to their checkouts. */
export async function getActivations(period: Period): Promise<Activation[]> {
  const since = periodStart(new Date(), period);
  const rows = await prisma.subscriptionEvent.findMany({
    where: {
      change: "STARTED",
      ...(since && { occurredAt: { gte: since } }),
      subscription: { user: realUsers() },
    },
    select: { occurredAt: true, subscription: { select: { userId: true } } },
  });
  return rows.map(({ occurredAt, subscription }) => ({ occurredAt, userId: subscription.userId }));
}
