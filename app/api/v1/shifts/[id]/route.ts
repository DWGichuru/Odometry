import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, handleApiRequest, ApiError, badRequest, readJsonObject } from '@/lib/api-auth';
import { parseEarningsField } from '@/lib/api-input';
import { hasAccess } from '@/lib/subscription';
import { buildShift, isValid, validateShiftEntry } from '@/lib/shift-entry';
import { changesLegacyEarnings, mergeShiftUpdate, type ShiftUpdateBody } from '@/lib/shift-update';
import { alertOnFailure } from '@/lib/alert';
import { EARNINGS_INCLUDE, writeShiftEarnings } from '@/lib/shift-earnings';
import { toApiShift, type ApiShift } from '@/lib/api-shift';

async function handleGetShift(id: string, userId: string): Promise<ApiShift> {
  const shift = await prisma.shift.findUnique({
    where: { id },
    include: EARNINGS_INCLUDE,
  });

  if (!shift || shift.userId !== userId) {
    throw new ApiError('Shift not found', 404, 'SHIFT_NOT_FOUND');
  }

  return toApiShift(shift);
}

async function handleUpdateShift(id: string, userId: string, body: ShiftUpdateBody): Promise<ApiShift> {
  // Verify shift exists and belongs to user
  const existing = await prisma.shift.findUnique({
    where: { id },
    include: EARNINGS_INCLUDE,
  });

  if (!existing || existing.userId !== userId) {
    throw new ApiError('Shift not found', 404, 'SHIFT_NOT_FOUND');
  }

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

  // Collapsing several lines into one legacy line would silently lose the breakdown.
  if (!body.earnings && existing.earnings.length > 1 && changesLegacyEarnings(body, existing.earnings)) {
    throw new ApiError(
      'This shift has earnings from more than one platform. Update it with earnings[].',
      409,
      'MULTI_PLATFORM_SHIFT',
    );
  }

  const { formData, timesSent } = mergeShiftUpdate(body, existing, distanceUnit);

  // Validate
  const errors = validateShiftEntry(formData);
  if (!isValid(errors)) {
    throw badRequest(Object.values(errors).join(' '));
  }

  // Build shift object
  const shift = buildShift(formData, userId);

  try {
    const updated = await prisma.$transaction(async (tx) => {
      await tx.shift.update({
        where: { id },
        data: {
          date: new Date(`${shift.date}T00:00:00`),
          // Rebuilding untouched times would rewrite odometer shifts' real instants
          // as floating time and drop their seconds.
          startTime: timesSent ? new Date(shift.startTime) : existing.startTime,
          endTime: timesSent ? new Date(shift.endTime) : existing.endTime,
          startOdometer: shift.startOdometer,
          endOdometer: shift.endOdometer,
          distanceKm: shift.distanceKm,
        },
      });
      return writeShiftEarnings(tx, id, shift.earnings);
    });

    return toApiShift(updated);
  } catch (err) {
    await alertOnFailure('Failed to update shift', err);
    throw new Error('Failed to update shift', { cause: err });
  }
}

async function handleDeleteShift(id: string, userId: string): Promise<{ message: string }> {
  // Verify shift exists and belongs to user
  const existing = await prisma.shift.findUnique({
    where: { id },
  });

  if (!existing || existing.userId !== userId) {
    throw new ApiError('Shift not found', 404, 'SHIFT_NOT_FOUND');
  }

  // Check subscription access
  const subscription = await prisma.subscription.findUnique({
    where: { userId },
  });

  if (!subscription || !hasAccess(subscription)) {
    throw new ApiError('Your subscription has expired', 403, 'SUBSCRIPTION_REQUIRED');
  }

  try {
    await prisma.shift.delete({ where: { id } });
    return { message: 'Shift deleted successfully' };
  } catch (err) {
    await alertOnFailure('Failed to delete shift', err);
    throw new Error('Failed to delete shift', { cause: err });
  }
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handleApiRequest(async () => {
    const userId = await requireAuth(req);
    const { id } = await params;
    return handleGetShift(id, userId);
  });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handleApiRequest(async () => {
    const userId = await requireAuth(req);
    const { id } = await params;
    const body = await readJsonObject(req);
    const earnings = parseEarningsField(body);
    return handleUpdateShift(id, userId, { ...(body as ShiftUpdateBody), earnings });
  });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handleApiRequest(async () => {
    const userId = await requireAuth(req);
    const { id } = await params;
    return handleDeleteShift(id, userId);
  });
}
