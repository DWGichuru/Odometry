import { NextRequest } from "next/server";
import { handleApiRequest, readJsonObject, requireAuth, unwrap } from "@/lib/api-auth";
import { parseEarningsField, parseSessionShiftFields, requireTimeZone } from "@/lib/api-input";
import { createShiftFromSession, sessionInputFromLegacy } from "@/lib/services/shift-session";

/**
 * Saves a COMPLETED session as a Shift. Times and odometer come from the session;
 * the body supplies the reviewed `{ date?, earnings[] }` (or the legacy single-platform
 * `{ platform?, amountEarned?, tripsCompleted? }`) plus the device's `timeZone`, used to
 * store the session times as wall-clock time. Optional `correctedFields` names the screenshot
 * fields the driver changed, or is null when no screenshot was used.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return handleApiRequest(async () => {
    const userId = await requireAuth(req);
    const { id } = await params;
    const body = await readJsonObject(req);
    const earnings = parseEarningsField(body);
    const fields = parseSessionShiftFields(body);
    const input = earnings ? { date: fields.date, lines: earnings } : sessionInputFromLegacy(fields);
    const { shiftId } = unwrap(
      await createShiftFromSession(userId, id, input, requireTimeZone(body), body.correctedFields),
    );
    return { shiftId };
  }, 201);
}
