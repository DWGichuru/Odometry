import type { AgeBucket } from "@/lib/events/catalogue";

const HOUR_MS = 3_600_000;

/** How long a session was open, without storing either time. */
export function ageBucket(startedAt: Date, now: Date): AgeBucket {
  const age = now.getTime() - startedAt.getTime();
  if (age < HOUR_MS) return "under_1h";
  if (age < 4 * HOUR_MS) return "1_to_4h";
  if (age < 12 * HOUR_MS) return "4_to_12h";
  return "over_12h";
}
