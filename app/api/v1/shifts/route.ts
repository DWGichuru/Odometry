import { NextRequest } from 'next/server';
import { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/lib/prisma';
import { requireAuth, handleApiRequest, ApiError, badRequest, readJsonObject } from '@/lib/api-auth';
import { parseEarningsField, parseEntrySource } from '@/lib/api-input';
import { hasAccess } from '@/lib/subscription';
import { buildShift, isValid, validateShiftEntry } from '@/lib/shift-entry';
import type { EarningLineInput, ShiftFormData } from '@/lib/shift-entry';
import { convertOdometerFieldsToKm } from '@/lib/units';
import { EntrySource, Platform, type EarningLine } from '@/types/shift';
import { alertOnFailure } from '@/lib/alert';
import { sanitizeCorrectedFields } from '@/lib/events/changed-fields';
import { track } from '@/lib/events/track';
import { buildShiftListWhere, encodeCursor, parseShiftListQuery } from '@/lib/shift-list-query';
import { EARNINGS_INCLUDE, writeShiftEarnings } from '@/lib/shift-earnings';
import { toApiShift, type ApiShift } from '@/lib/api-shift';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ShiftData {
  id?: unknown;
  date: string;
  platform?: string;
  startTime: string;
  endTime: string;
  amountEarned?: string | number;
  tripsCompleted?: string | number;
  odoMode?: 'odometer' | 'distance';
  startOdometer?: string | number;
  distance?: string | number;
  endOdometer?: string | number;
}


async function handleListShifts(
  req: NextRequest,
): Promise<{ shifts: ApiShift[]; nextCursor: string | null }> {
  const userId = await requireAuth(req);
  const query = parseShiftListQuery(req.nextUrl.searchParams);
  const { limit } = query;

  // Check subscription access
  const subscription = await prisma.subscription.findUnique({
    where: { userId },
  });

  if (!subscription || !hasAccess(subscription)) {
    throw new ApiError('Your subscription has expired', 403, 'SUBSCRIPTION_REQUIRED');
  }

  // One extra row tells us whether another page exists without a count query.
  const rows = await prisma.shift.findMany({
    where: buildShiftListWhere(userId, query),
    orderBy: [{ date: 'desc' }, { startTime: 'desc' }, { id: 'desc' }],
    include: EARNINGS_INCLUDE,
    ...(limit !== null && { take: limit + 1 }),
  });
  const hasMore = limit !== null && rows.length > limit;
  const shifts = hasMore ? rows.slice(0, limit) : rows;

  return {
    shifts: shifts.map(toApiShift),
    nextCursor: hasMore ? encodeCursor(shifts[shifts.length - 1]) : null,
  };
}

function parseClientShiftId(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw badRequest('id must be a UUID');
  }
  return value.toLowerCase();
}

/** A retried create resolves to the shift the first attempt made; another driver's id conflicts. */
async function findRetriedShift(id: string, userId: string): Promise<{ shiftId: string } | null> {
  const existing = await prisma.shift.findUnique({ where: { id }, select: { userId: true } });
  if (!existing) return null;
  if (existing.userId !== userId) {
    throw new ApiError('A shift with this id already exists', 409, 'CONFLICT');
  }
  return { shiftId: id };
}

function toLineInput({ platform, amountEarned, tripsCompleted }: EarningLine): EarningLineInput {
  return { platform, amountEarned: String(amountEarned), tripsCompleted: String(tripsCompleted) };
}

function legacyLine(shiftData: ShiftData): EarningLineInput {
  return {
    platform: (shiftData.platform ?? '') as Platform,
    amountEarned: String(shiftData.amountEarned ?? ''),
    tripsCompleted: String(shiftData.tripsCompleted ?? ''),
  };
}

async function handleCreateShift(req: NextRequest): Promise<{ shiftId: string }> {
  const userId = await requireAuth(req);
  const body = await readJsonObject(req);
  const shiftData = body as unknown as ShiftData;
  const clientId = parseClientShiftId(shiftData.id);
  const earnings = parseEarningsField(body);
  const entrySource = parseEntrySource(body);

  // Check subscription access
  const [subscription, user] = await Promise.all([
    prisma.subscription.findUnique({ where: { userId } }),
    prisma.user.findUnique({
      where: { id: userId },
      select: { distanceUnit: true },
    }),
  ]);

  if (!subscription || !hasAccess(subscription)) {
    throw new ApiError('Your subscription has expired', 403, 'SUBSCRIPTION_REQUIRED');
  }

  const distanceUnit = user?.distanceUnit ?? 'MI';

  // Build form data for validation
  const formData: ShiftFormData = {
    date: String(shiftData.date ?? ''),
    lines: earnings ? earnings.map(toLineInput) : [legacyLine(shiftData)],
    startTime: String(shiftData.startTime ?? ''),
    endTime: String(shiftData.endTime ?? ''),
    odoMode: (shiftData.odoMode ?? 'odometer') as ShiftFormData['odoMode'],
    ...convertOdometerFieldsToKm(
      {
        startOdometer: String(shiftData.startOdometer ?? ''),
        distance: String(shiftData.distance ?? ''),
        endOdometer: String(shiftData.endOdometer ?? ''),
      },
      distanceUnit,
    ),
  };

  // Validate
  const errors = validateShiftEntry(formData);
  if (!isValid(errors)) {
    throw badRequest(Object.values(errors).join(' '));
  }

  if (clientId) {
    const retried = await findRetriedShift(clientId, userId);
    if (retried) return retried;
  }

  // Build shift object
  const shift = buildShift(formData, userId, entrySource ?? EntrySource.MANUAL);

  try {
    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.shift.create({
        data: {
          id: clientId ?? shift.id,
          userId: shift.userId,
          date: new Date(`${shift.date}T00:00:00`),
          startTime: new Date(shift.startTime),
          endTime: new Date(shift.endTime),
          startOdometer: shift.startOdometer,
          endOdometer: shift.endOdometer,
          distanceKm: shift.distanceKm,
          entrySource: shift.entrySource,
        },
      });
      await writeShiftEarnings(tx, row.id, shift.earnings);
      return row;
    });

    // App versions that don't send entrySource save screenshot imports as MANUAL, so it's unknown.
    const importUsed = entrySource === null ? null : entrySource === EntrySource.SCREENSHOT;
    track('shift_saved', {
      userId,
      props: {
        entrySource: shift.entrySource,
        importUsed,
        correctedFields: importUsed ? sanitizeCorrectedFields(body.correctedFields) : [],
      },
    });
    return { shiftId: created.id };
  } catch (err) {
    // Two racing retries both pass the lookup above; the loser lands here.
    if (
      clientId &&
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002'
    ) {
      const retried = await findRetriedShift(clientId, userId);
      if (retried) return retried;
    }
    await alertOnFailure('Failed to create shift', err);
    throw new Error('Failed to create shift', { cause: err });
  }
}

export async function GET(req: NextRequest) {
  return handleApiRequest(() => handleListShifts(req));
}

export async function POST(req: NextRequest) {
  return handleApiRequest(() => handleCreateShift(req), 201);
}
