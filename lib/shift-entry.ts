import { isCalendarDate, isClockTime } from "@/lib/shift-time";
import { MAX_EARNING_LINES, totalsFromLines } from "@/lib/shift-earnings";
import { PLATFORM_LABELS } from "@/lib/platform";
import type { ExtractedShiftFields } from "@/lib/extract-parser";
import { EntrySource, Platform, type EarningLine, type Shift } from "@/types/shift";

/** One platform row as typed into a form. */
export interface EarningLineInput {
  platform: Platform;
  amountEarned: string;
  tripsCompleted: string;
}

export interface ShiftFormData {
  date: string;
  lines: EarningLineInput[];
  startTime: string;
  endTime: string;
  odoMode: "odometer" | "distance";
  startOdometer: string;
  distance: string;
  endOdometer: string;
}

/** Flat map of field errors; row errors use `lineErrorKey` and list errors use `lines`. */
export type ShiftEntryErrors = Partial<Record<string, string>>;

export function lineErrorKey(index: number, field: keyof EarningLineInput): string {
  return `lines.${index}.${field}`;
}

function empty(s: string): boolean {
  return s.trim() === "";
}

export function validateShiftEntry(data: ShiftFormData): ShiftEntryErrors {
  const errors: ShiftEntryErrors = {};

  if (!data.date) errors.date = "Required";
  else if (!isCalendarDate(data.date)) errors.date = "Must be a real date (YYYY-MM-DD)";

  Object.assign(errors, validateEarningLineInputs(data.lines));

  if (!data.startTime) errors.startTime = "Required";
  else if (!isClockTime(data.startTime)) errors.startTime = "Must be HH:MM (24-hour)";
  if (!data.endTime) errors.endTime = "Required";
  else if (!isClockTime(data.endTime)) errors.endTime = "Must be HH:MM (24-hour)";

  const endOdo = Number(data.endOdometer);
  if (empty(data.endOdometer) || Number.isNaN(endOdo)) {
    errors.endOdometer = "Required";
  } else if (endOdo < 0) {
    errors.endOdometer = "Must be 0 or more";
  }

  if (data.odoMode === "odometer") {
    const startOdo = Number(data.startOdometer);
    if (empty(data.startOdometer) || Number.isNaN(startOdo)) {
      errors.startOdometer = "Required";
    } else if (startOdo < 0) {
      errors.startOdometer = "Must be 0 or more";
    } else if (!isNaN(endOdo) && startOdo >= endOdo) {
      errors.startOdometer = "Must be less than end odometer";
    }
  } else {
    const distance = Number(data.distance);
    if (empty(data.distance) || Number.isNaN(distance)) {
      errors.distance = "Required";
    } else if (distance <= 0) {
      errors.distance = "Must be more than 0";
    } else if (!isNaN(endOdo) && distance > endOdo) {
      errors.distance = "Cannot exceed end odometer";
    }
  }

  return errors;
}

export function validateEarningLineInputs(lines: EarningLineInput[]): ShiftEntryErrors {
  const errors: ShiftEntryErrors = {};
  if (lines.length === 0) {
    errors.lines = "Add at least one platform";
    return errors;
  }
  if (lines.length > MAX_EARNING_LINES) {
    errors.lines = `Add at most ${MAX_EARNING_LINES} platforms`;
  }

  const seen = new Set<Platform>();
  lines.forEach((line, i) => {
    if (!(Object.values(Platform) as string[]).includes(line.platform)) {
      errors[lineErrorKey(i, "platform")] = `Must be one of ${Object.values(Platform).join(", ")}`;
    } else if (seen.has(line.platform)) {
      errors[lineErrorKey(i, "platform")] = `${PLATFORM_LABELS[line.platform]} is already listed`;
    }
    seen.add(line.platform);

    const amount = Number(line.amountEarned);
    if (empty(line.amountEarned) || Number.isNaN(amount)) {
      errors[lineErrorKey(i, "amountEarned")] = "Required";
    } else if (amount < 0) {
      errors[lineErrorKey(i, "amountEarned")] = "Must be 0 or more";
    }

    const trips = Number(line.tripsCompleted);
    if (empty(line.tripsCompleted) || Number.isNaN(trips)) {
      errors[lineErrorKey(i, "tripsCompleted")] = "Required";
    } else if (!Number.isInteger(trips) || trips < 0) {
      errors[lineErrorKey(i, "tripsCompleted")] = "Must be a whole number (0 or more)";
    }
  });
  return errors;
}

export function toEarningLines(lines: EarningLineInput[]): EarningLine[] {
  return lines.map((line) => ({
    platform: line.platform,
    amountEarned: Number(line.amountEarned),
    tripsCompleted: Number(line.tripsCompleted),
  }));
}

/**
 * Folds one screenshot's earnings into the rows: a platform already listed has its
 * row replaced in place, otherwise a row is added. An unreadable platform takes the
 * next unused one; with every platform taken the rows are returned unchanged.
 * Values the screenshot didn't show stay blank so validation asks for them.
 */
export function mergeExtractedLine(
  lines: EarningLineInput[],
  extracted: Pick<ExtractedShiftFields, "platform" | "amountEarned" | "tripsCompleted">,
): EarningLineInput[] {
  const platform = extracted.platform ?? nextUnusedPlatform(lines);
  if (!platform) return lines;

  const line: EarningLineInput = {
    platform,
    amountEarned: extracted.amountEarned == null ? "" : String(extracted.amountEarned),
    tripsCompleted: extracted.tripsCompleted == null ? "" : String(extracted.tripsCompleted),
  };
  const existing = lines.findIndex((l) => l.platform === platform);
  if (existing === -1) return [...lines, line];
  return lines.map((l, i) => (i === existing ? line : l));
}

/** The first platform no row uses yet, or null when every platform is taken. */
export function nextUnusedPlatform(lines: EarningLineInput[]): Platform | null {
  const used = new Set(lines.map((l) => l.platform));
  return Object.values(Platform).find((p) => !used.has(p)) ?? null;
}

export function emptyLine(platform: Platform): EarningLineInput {
  return { platform, amountEarned: "", tripsCompleted: "" };
}

/**
 * Reads platform rows from repeated `platform`, `amountEarned`, and `tripsCompleted`
 * fields, paired by position. A single set of fields reads as one row.
 */
export function linesFromFormData(fd: FormData): EarningLineInput[] {
  const amounts = fd.getAll("amountEarned");
  const trips = fd.getAll("tripsCompleted");
  return fd.getAll("platform").map((platform, i) => ({
    platform: String(platform) as Platform,
    amountEarned: String(amounts[i] ?? ""),
    tripsCompleted: String(trips[i] ?? ""),
  }));
}

export function isValid(entry: ShiftEntryErrors): boolean {
  return Object.keys(entry).length === 0;
}

export function buildShift(
  data: ShiftFormData,
  userId: string,
  entrySource: EntrySource = EntrySource.MANUAL,
): Shift {
  const date = data.date;
  const endOdometer = Number(data.endOdometer);
  const startOdometer =
    data.odoMode === "odometer"
      ? Number(data.startOdometer)
      : endOdometer - Number(data.distance);

  const distanceKm = Math.round((endOdometer - startOdometer) * 100) / 100;

  const [sh, sm] = data.startTime.split(":").map(Number);
  const [eh, em] = data.endTime.split(":").map(Number);
  const [year, month, day] = date.split("-").map(Number);

  const startDate = new Date(Date.UTC(year, month - 1, day, sh, sm));
  const endDate = new Date(Date.UTC(year, month - 1, day, eh, em));
  if (endDate <= startDate) {
    endDate.setUTCDate(endDate.getUTCDate() + 1);
  }

  const now = new Date().toISOString();
  const earnings = toEarningLines(data.lines);

  return {
    id: crypto.randomUUID(),
    userId,
    date,
    earnings,
    startTime: startDate.toISOString(),
    endTime: endDate.toISOString(),
    ...totalsFromLines(earnings),
    startOdometer: Math.round(startOdometer * 100) / 100,
    endOdometer,
    distanceKm,
    entrySource,
    createdAt: now,
    updatedAt: now,
  };
}

const MS_PER_HOUR = 3_600_000;

export function getShiftHours(shift: Shift): number {
  return (
    (new Date(shift.endTime).getTime() - new Date(shift.startTime).getTime()) /
    MS_PER_HOUR
  );
}
