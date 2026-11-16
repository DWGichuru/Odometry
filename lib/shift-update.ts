import type { EarningLineInput, ShiftFormData } from "@/lib/shift-entry";
import { primaryPlatform, totalsFromLines } from "@/lib/shift-earnings";
import { convertOdometerFieldsToKm } from "@/lib/units";
import type { EarningLine, Platform } from "@/types/shift";

export interface ShiftUpdateBody {
  date?: string;
  platform?: string;
  startTime?: string;
  endTime?: string;
  amountEarned?: string | number;
  tripsCompleted?: string | number;
  odoMode?: "odometer" | "distance";
  startOdometer?: string | number;
  distance?: string | number;
  endOdometer?: string | number;
  /** Already parsed; replaces every line when sent. */
  earnings?: EarningLine[] | null;
}

export interface StoredEarningLine {
  platform: string;
  amountEarned: number;
  tripsCompleted: number;
}

export interface StoredShift {
  date: Date;
  earnings: StoredEarningLine[];
  startTime: Date;
  endTime: Date;
  startOdometer: number;
  endOdometer: number;
}

export interface MergedShiftUpdate {
  formData: ShiftFormData;
  timesSent: boolean;
}

function isOmitted(value: unknown): value is null | undefined {
  return value === undefined || value === null;
}

function sentOrEmpty(value: string | number | undefined | null): string {
  return isOmitted(value) ? "" : String(value);
}

// Stored manual/screenshot times are floating UTC, so the UTC clock is the
// driver's wall-clock time.
function toUtcHHMM(date: Date): string {
  return date.toISOString().slice(11, 16);
}

function toCents(value: string | number): number {
  return Math.round(Number(value) * 100);
}

/**
 * True when a legacy body sets platform, amount, or trips to something other than
 * what the API reports for the shift (primary platform and totals). Old iOS builds
 * resend those fields unchanged on every edit, so only a real change counts.
 */
export function changesLegacyEarnings(body: ShiftUpdateBody, lines: StoredEarningLine[]): boolean {
  const totals = totalsFromLines(lines);
  return (
    (!isOmitted(body.platform) && body.platform !== primaryPlatform(lines)) ||
    (!isOmitted(body.amountEarned) && toCents(body.amountEarned) !== toCents(totals.amountEarned)) ||
    (!isOmitted(body.tripsCompleted) && Number(body.tripsCompleted) !== totals.tripsCompleted)
  );
}

function toLineInput(line: StoredEarningLine): EarningLineInput {
  return {
    platform: line.platform as Platform,
    amountEarned: String(line.amountEarned),
    tripsCompleted: String(line.tripsCompleted),
  };
}

/**
 * `earnings` replaces the lines. Legacy fields edit the line of a single-line shift;
 * a multi-line shift keeps its lines (the caller rejects a legacy change first).
 */
function mergeLines(body: ShiftUpdateBody, stored: StoredEarningLine[]): EarningLineInput[] {
  if (body.earnings) return body.earnings.map(toLineInput);
  if (stored.length > 1) return stored.map(toLineInput);
  const [line] = stored;
  return [
    {
      platform: (body.platform ?? line.platform) as Platform,
      amountEarned: String(body.amountEarned ?? line.amountEarned),
      tripsCompleted: String(body.tripsCompleted ?? line.tripsCompleted),
    },
  ];
}

/**
 * Fills a partial PATCH body from the stored shift. Stored fallbacks are put in
 * the form's input shape (`HH:MM` times, km odometer) and only odometer values
 * the client sent are converted from the user's unit.
 */
export function mergeShiftUpdate(
  body: ShiftUpdateBody,
  existing: StoredShift,
  unit: "KM" | "MI",
): MergedShiftUpdate {
  const converted = convertOdometerFieldsToKm(
    {
      startOdometer: sentOrEmpty(body.startOdometer),
      distance: sentOrEmpty(body.distance),
      endOdometer: sentOrEmpty(body.endOdometer),
    },
    unit,
  );

  const formData: ShiftFormData = {
    date: String(body.date ?? existing.date.toISOString().split("T")[0]),
    lines: mergeLines(body, existing.earnings),
    startTime: String(body.startTime ?? toUtcHHMM(existing.startTime)),
    endTime: String(body.endTime ?? toUtcHHMM(existing.endTime)),
    odoMode: body.odoMode ?? "odometer",
    startOdometer: isOmitted(body.startOdometer)
      ? String(existing.startOdometer)
      : converted.startOdometer,
    distance: converted.distance,
    endOdometer: isOmitted(body.endOdometer)
      ? String(existing.endOdometer)
      : converted.endOdometer,
  };

  const timesSent =
    !isOmitted(body.date) || !isOmitted(body.startTime) || !isOmitted(body.endTime);

  return { formData, timesSent };
}
