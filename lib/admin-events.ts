import type { EventClient } from "@/generated/prisma/client";
import { formatDay } from "@/lib/admin-format";
import { periodStart, type Period } from "@/lib/admin-period";
import type { EventName, EventProps } from "@/lib/events/catalogue";

interface EventBase {
  client: EventClient;
  clientVersion: string | null;
  userId: string | null;
  visitId: string | null;
  createdAt: Date;
}

export type UsageEvent = {
  [N in EventName]: EventBase & { name: N; props: EventProps[N] };
}[EventName];

export type UsageEventOf<N extends EventName> = Extract<UsageEvent, { name: N }>;

export function eventsNamed<N extends EventName>(events: UsageEvent[], name: N): UsageEventOf<N>[] {
  return events.filter((event): event is UsageEventOf<N> => event.name === name);
}

/** Our own signed-out page views carry no account, so they are matched by their visit. */
export function withoutVisits<T extends { visitId: string | null }>(events: T[], visitIds: Set<string>): T[] {
  return events.filter(({ visitId }) => visitId === null || !visitIds.has(visitId));
}

export interface Share {
  part: number;
  total: number;
}

/** Below this, one driver moves a percentage by more than 5 points. */
export const MIN_SHARE_TOTAL = 20;

export function shareOf<T>(items: T[], matches: (item: T) => boolean): Share {
  return { part: items.filter(matches).length, total: items.length };
}

/** Null when there are too few to show a percentage. */
export function shareRate({ part, total }: Share): number | null {
  return total >= MIN_SHARE_TOTAL ? part / total : null;
}

/** Says how far back the records go when they don't cover the whole period. */
export function recordsNote(since: Date | null, now: Date, period: Period): string {
  const start = periodStart(now, period);
  if (!since || (start && since <= start)) return "";
  return `Records go back to ${formatDay(since)} (UTC). `;
}
