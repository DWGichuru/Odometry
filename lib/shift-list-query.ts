import type { Prisma } from "@/generated/prisma/client";
import { badRequest } from "@/lib/api-auth";
import { isCalendarDate } from "@/lib/shift-time";

export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 100;

const LIMIT_PATTERN = /^\d+$/;
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;

/** The sort key of the last row on a page; the next page starts strictly after it. */
export interface ShiftListCursor {
  date: Date;
  startTime: Date;
  id: string;
}

/** `limit` is null when the request is unpaginated. */
export interface ShiftListQuery {
  limit: number | null;
  cursor: ShiftListCursor | null;
  from: Date | null;
  to: Date | null;
}

function utcDay(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function parseLimit(raw: string | null): number | null {
  if (raw === null) return null;
  const value = LIMIT_PATTERN.test(raw) ? Number(raw) : NaN;
  if (!Number.isInteger(value) || value < 1 || value > MAX_PAGE_SIZE) {
    throw badRequest(`limit must be a whole number from 1 to ${MAX_PAGE_SIZE}`);
  }
  return value;
}

function parseDay(raw: string | null, key: "from" | "to"): Date | null {
  if (raw === null) return null;
  if (!isCalendarDate(raw)) {
    throw badRequest(`${key} must be a real calendar date in YYYY-MM-DD format`);
  }
  return utcDay(raw);
}

export function encodeCursor(row: ShiftListCursor): string {
  const payload = {
    d: row.date.toISOString().slice(0, 10),
    s: row.startTime.toISOString(),
    i: row.id,
  };
  return Buffer.from(JSON.stringify(payload)).toString("base64url");
}

function readCursorPayload(raw: string): unknown {
  // Node's base64url decoder silently skips invalid characters, so check the alphabet first.
  if (!BASE64URL_PATTERN.test(raw)) return null;
  try {
    return JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

export function decodeCursor(raw: string): ShiftListCursor {
  const payload = readCursorPayload(raw);
  if (typeof payload === "object" && payload !== null) {
    const { d, s, i } = payload as Record<string, unknown>;
    const startTime = typeof s === "string" ? new Date(s) : null;
    const validStart = startTime !== null && !Number.isNaN(startTime.getTime()) && startTime.toISOString() === s;
    if (typeof d === "string" && isCalendarDate(d) && validStart && typeof i === "string" && i.length > 0) {
      return { date: utcDay(d), startTime, id: i };
    }
  }
  throw badRequest("cursor is invalid; pass a nextCursor value unchanged");
}

export function parseShiftListQuery(searchParams: URLSearchParams): ShiftListQuery {
  const rawCursor = searchParams.get("cursor");
  const cursor = rawCursor === null ? null : decodeCursor(rawCursor);
  const limit = parseLimit(searchParams.get("limit")) ?? (cursor ? DEFAULT_PAGE_SIZE : null);
  const from = parseDay(searchParams.get("from"), "from");
  const to = parseDay(searchParams.get("to"), "to");
  if (from && to && from > to) {
    throw badRequest("from must be on or before to");
  }
  return { limit, cursor, from, to };
}

/** Scopes to the user, applies the date range, and, after a cursor, keeps only rows that sort after it. */
export function buildShiftListWhere(userId: string, query: ShiftListQuery): Prisma.ShiftWhereInput {
  const where: Prisma.ShiftWhereInput = { userId };

  if (query.from || query.to) {
    where.date = {
      ...(query.from && { gte: query.from }),
      ...(query.to && { lte: query.to }),
    };
  }

  const { cursor } = query;
  if (cursor) {
    where.OR = [
      { date: { lt: cursor.date } },
      { date: cursor.date, startTime: { lt: cursor.startTime } },
      { date: cursor.date, startTime: cursor.startTime, id: { lt: cursor.id } },
    ];
  }

  return where;
}
