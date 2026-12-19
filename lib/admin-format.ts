import { DAY_MS } from "@/lib/admin-growth";
import { utcDay } from "@/lib/metrics";

/** The daily job runs at 18:00 UTC (vercel.json); this allows for a late start. */
const SNAPSHOT_DUE_HOUR = 20;

/** Such as "Dec 18, 2026", in UTC like every saved day. */
export function formatDay(day: Date): string {
  return day.toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" });
}

function formatSnapshotDay(now: Date, day: Date): string {
  const sameYear = day.getUTCFullYear() === now.getUTCFullYear();
  return day.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: sameYear ? undefined : "numeric",
    timeZone: "UTC",
  });
}

/** Pass undefined when the last snapshot couldn't be looked up, and null when there is none. */
export function formatFreshness(now: Date, lastSnapshot: Date | null | undefined): string {
  const asOf = `As of ${now.toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" })}, ${now.toISOString().slice(11, 16)} UTC.`;
  if (lastSnapshot === undefined) return `${asOf} Couldn't load the last daily snapshot.`;
  if (!lastSnapshot) return `${asOf} No daily snapshot yet.`;
  return `${asOf} Last daily snapshot: ${formatSnapshotDay(now, lastSnapshot)} (UTC).`;
}

/** Null when the daily job is up to date. */
export function lateSnapshotNotice(now: Date, lastSnapshot: Date): string | null {
  const today = utcDay(now).getTime();
  const due = now.getUTCHours() >= SNAPSHOT_DUE_HOUR ? today : today - DAY_MS;
  const daysLate = Math.round((due - lastSnapshot.getTime()) / DAY_MS);
  if (daysLate <= 0) return null;
  return `Last daily snapshot: ${formatSnapshotDay(now, lastSnapshot)} (UTC), ${daysLate} ${daysLate === 1 ? "day" : "days"} late`;
}
