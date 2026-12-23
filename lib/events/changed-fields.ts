import type { ExtractedShiftFields } from "@/lib/extract-parser";
import { SCREENSHOT_FIELDS, type ScreenshotField } from "@/lib/events/catalogue";

/** What the AI read across one or more screenshots, merged the way the import pages merge it. */
export interface ScreenshotRead {
  date: string | null;
  startTime: string | null;
  endTime: string | null;
  endOdometer: number | null;
  lines: Pick<ExtractedShiftFields, "platform" | "amountEarned" | "tripsCompleted">[];
}

/** What the driver saved. Leave a field out when the page doesn't save it from the screenshot. */
export interface SavedShiftValues {
  date?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  endOdometer?: number | null;
  lines: { platform: string; amountEarned: number; tripsCompleted: number }[];
}

/** Shift-level values come from the first screenshot that shows them; lines merge by platform. */
export function addScreenshotRead(
  read: ScreenshotRead | null,
  fields: ExtractedShiftFields,
): ScreenshotRead {
  const line = {
    platform: fields.platform,
    amountEarned: fields.amountEarned,
    tripsCompleted: fields.tripsCompleted,
  };
  const lines = read?.lines ?? [];
  const existing = line.platform ? lines.findIndex((l) => l.platform === line.platform) : -1;
  return {
    date: read?.date ?? fields.date,
    startTime: read?.startTime ?? fields.startTime,
    endTime: read?.endTime ?? fields.endTime,
    endOdometer: read?.endOdometer ?? fields.endOdometer,
    lines: existing === -1 ? [...lines, line] : lines.map((l, i) => (i === existing ? line : l)),
  };
}

const differs = (a: number, b: number) => Math.abs(a - b) > 0.005;

/**
 * Names of the fields the driver changed from what the AI read. A field the AI left empty
 * counts as missing, not corrected. Only names leave this function, never values.
 */
export function changedFields(read: ScreenshotRead, saved: SavedShiftValues): ScreenshotField[] {
  const changed = new Set<ScreenshotField>();

  for (const field of ["date", "startTime", "endTime"] as const) {
    const ai = read[field];
    const kept = saved[field];
    if (ai !== null && kept !== undefined && (kept ?? "").trim() !== ai) changed.add(field);
  }
  if (
    read.endOdometer !== null &&
    saved.endOdometer !== undefined &&
    (saved.endOdometer === null || differs(saved.endOdometer, read.endOdometer))
  ) {
    changed.add("endOdometer");
  }

  for (const line of read.lines) {
    if (line.platform === null) continue;
    const kept = saved.lines.find((l) => l.platform === line.platform);
    if (!kept) {
      changed.add("platform");
      continue;
    }
    if (line.amountEarned !== null && differs(kept.amountEarned, line.amountEarned)) {
      changed.add("amountEarned");
    }
    if (line.tripsCompleted !== null && kept.tripsCompleted !== line.tripsCompleted) {
      changed.add("tripsCompleted");
    }
  }

  return SCREENSHOT_FIELDS.filter((field) => changed.has(field));
}

/** Keeps only allowlisted names from an untrusted client list, once each. */
export function sanitizeCorrectedFields(value: unknown): ScreenshotField[] {
  if (!Array.isArray(value)) return [];
  return SCREENSHOT_FIELDS.filter((field) => value.includes(field));
}

/**
 * Reads a session save's untrusted screenshot report: an array means a screenshot was used,
 * null means none was, and anything else (including an older client) is unknown.
 */
export function screenshotUse(value: unknown): {
  importUsed: boolean | null;
  correctedFields: ScreenshotField[];
} {
  if (value === null) return { importUsed: false, correctedFields: [] };
  if (Array.isArray(value)) return { importUsed: true, correctedFields: sanitizeCorrectedFields(value) };
  return { importUsed: null, correctedFields: [] };
}
