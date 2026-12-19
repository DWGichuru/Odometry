/** Such as "Dec 18, 2026", in UTC like every saved day. */
export function formatDay(day: Date): string {
  return day.toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" });
}

/** Leaves out the snapshot's year unless it differs from the current one. */
export function formatFreshness(now: Date, lastSnapshot: Date | null): string {
  const asOf = `As of ${now.toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" })}, ${now.toISOString().slice(11, 16)} UTC.`;
  if (!lastSnapshot) return `${asOf} No daily snapshot yet.`;

  const sameYear = lastSnapshot.getUTCFullYear() === now.getUTCFullYear();
  const day = lastSnapshot.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: sameYear ? undefined : "numeric",
    timeZone: "UTC",
  });
  return `${asOf} Last daily snapshot: ${day} (UTC).`;
}
