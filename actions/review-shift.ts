"use server";

import { auth } from "@/auth";
import {
  createShiftFromSession as createFromSession,
  type SessionShiftInput,
} from "@/lib/services/shift-session";
import type { ScreenshotField } from "@/lib/events/catalogue";
import { toActionResult } from "@/lib/services/result";
import { isCalendarDate } from "@/lib/shift-time";

export async function createShiftFromSession(
  sessionId: string,
  input: SessionShiftInput,
  timeZone: string,
  correctedFields?: ScreenshotField[] | null,
): Promise<{ success: true; shiftId: string } | { error: string }> {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: "You must be signed in." };
  }
  // Server action arguments arrive untyped from the client.
  if (!Array.isArray(input?.lines) || (input.date !== null && !isCalendarDate(input.date))) {
    return { error: "Check the shift details and try again." };
  }
  return toActionResult(
    await createFromSession(session.user.id, sessionId, input, timeZone, correctedFields),
  );
}
