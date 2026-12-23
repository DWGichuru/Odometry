import { badRequest } from "@/lib/api-auth";
import type { SessionShiftFields } from "@/lib/services/shift-session";
import { validateEarningLines } from "@/lib/shift-earnings";
import { DATE_PATTERN, isCalendarDate, isValidTimeZone } from "@/lib/shift-time";
import { EntrySource, Platform, type EarningLine } from "@/types/shift";

export function requireNumber(body: Record<string, unknown>, key: string): number {
  const value = body[key];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw badRequest(`${key} must be a number`);
  }
  return value;
}

export function requireTimeZone(body: Record<string, unknown>): string {
  const value = body.timeZone;
  if (typeof value !== "string" || !isValidTimeZone(value)) {
    throw badRequest("timeZone must be an IANA time zone, e.g. America/Toronto");
  }
  return value;
}

function optionalNonNegative(value: unknown, key: string, integer: boolean): number | null {
  if (value === undefined || value === null) return null;
  const valid =
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    (!integer || Number.isInteger(value));
  if (!valid) {
    throw badRequest(`${key} must be a ${integer ? "whole number" : "number"} of 0 or more`);
  }
  return value;
}

function optionalDate(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) {
    throw badRequest("date must be in YYYY-MM-DD format");
  }
  if (!isCalendarDate(value)) {
    throw badRequest("date is not a real calendar date");
  }
  return value;
}

function optionalPlatform(value: unknown, key = "platform"): Platform | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" || !(Object.values(Platform) as string[]).includes(value)) {
    throw badRequest(`${key} must be one of ${Object.values(Platform).join(", ")}`);
  }
  return value as Platform;
}

/** Null for clients that don't say. Odometer shifts are saved from their session instead. */
export function parseEntrySource(
  body: Record<string, unknown>,
): EntrySource.MANUAL | EntrySource.SCREENSHOT | null {
  const value = body.entrySource;
  if (value === undefined || value === null) return null;
  if (value !== EntrySource.MANUAL && value !== EntrySource.SCREENSHOT) {
    throw badRequest("entrySource must be MANUAL or SCREENSHOT");
  }
  return value;
}

const LEGACY_EARNING_KEYS = ["platform", "amountEarned", "tripsCompleted"] as const;

function parseEarningLine(item: unknown, index: number): EarningLine {
  const key = `earnings[${index}]`;
  if (typeof item !== "object" || item === null || Array.isArray(item)) {
    throw badRequest(`${key} must be an object`);
  }
  const line = item as Record<string, unknown>;
  const platform = optionalPlatform(line.platform, `${key}.platform`);
  const amountEarned = optionalNonNegative(line.amountEarned, `${key}.amountEarned`, false);
  const tripsCompleted = optionalNonNegative(line.tripsCompleted, `${key}.tripsCompleted`, true);
  if (platform === null || amountEarned === null || tripsCompleted === null) {
    throw badRequest(`${key} needs platform, amountEarned, and tripsCompleted`);
  }
  return { platform, amountEarned, tripsCompleted };
}

/**
 * The body's `earnings[]`, or null when it uses the legacy single-platform fields
 * (`platform`, `amountEarned`, `tripsCompleted`). Sending both is ambiguous, so it's rejected.
 */
export function parseEarningsField(body: Record<string, unknown>): EarningLine[] | null {
  if (body.earnings === undefined || body.earnings === null) return null;
  if (LEGACY_EARNING_KEYS.some((k) => body[k] !== undefined && body[k] !== null)) {
    throw badRequest("Send earnings or platform/amountEarned/tripsCompleted, not both");
  }
  if (!Array.isArray(body.earnings)) throw badRequest("earnings must be an array");

  const lines = body.earnings.map(parseEarningLine);
  const errors = validateEarningLines(lines);
  if (errors.length > 0) throw badRequest(errors.join(" "));
  return lines;
}

export function parseSessionShiftFields(body: Record<string, unknown>): SessionShiftFields {
  return {
    date: optionalDate(body.date),
    platform: optionalPlatform(body.platform),
    amountEarned: optionalNonNegative(body.amountEarned, "amountEarned", false),
    tripsCompleted: optionalNonNegative(body.tripsCompleted, "tripsCompleted", true),
  };
}
