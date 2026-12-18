import { rate } from "@/lib/admin-growth";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export const ACTIVATION_DAYS = 7;
export const ENGAGED_SHIFTS = 5;

export interface DriverActivity {
  signedUpAt: Date;
  /** When the first shift was logged, not the shift's own date, which can be backdated. */
  firstShiftLoggedAt: Date | null;
  shiftCount: number;
}

export interface ActivationStats {
  activated: number;
  /** Accounts old enough to have had the full activation window. */
  eligible: number;
  activationRate: number | null;
  medianMsToFirstShift: number | null;
  engaged: number;
  neverLogged: number;
  total: number;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function summarizeActivation(drivers: DriverActivity[], now: Date): ActivationStats {
  const windowMs = ACTIVATION_DAYS * DAY_MS;
  const eligible = drivers.filter((d) => now.getTime() - d.signedUpAt.getTime() >= windowMs);
  const msToFirstShift = (d: DriverActivity) =>
    d.firstShiftLoggedAt ? d.firstShiftLoggedAt.getTime() - d.signedUpAt.getTime() : null;

  const activated = eligible.filter((d) => {
    const ms = msToFirstShift(d);
    return ms !== null && ms <= windowMs;
  }).length;

  return {
    activated,
    eligible: eligible.length,
    activationRate: rate(activated, eligible.length),
    medianMsToFirstShift: median(drivers.map(msToFirstShift).filter((ms) => ms !== null)),
    engaged: drivers.filter((d) => d.shiftCount >= ENGAGED_SHIFTS).length,
    neverLogged: drivers.filter((d) => d.shiftCount === 0).length,
    total: drivers.length,
  };
}

export function formatWait(ms: number | null): string {
  if (ms === null) return "No data yet";
  if (ms < HOUR_MS) return `${Math.max(1, Math.floor(ms / MINUTE_MS))} min`;
  if (ms < DAY_MS) return `${Math.floor(ms / HOUR_MS)} hr`;
  const days = Math.floor(ms / DAY_MS);
  return `${days} ${days === 1 ? "day" : "days"}`;
}
