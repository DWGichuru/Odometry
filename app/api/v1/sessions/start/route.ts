import { NextRequest } from "next/server";
import { handleApiRequest, readJsonObject, requireAuth, unwrap } from "@/lib/api-auth";
import { requireNumber } from "@/lib/api-input";
import { startShiftSession } from "@/lib/services/shift-session";

/**
 * Body: `{ startOdometer, capture? }`, in km. `capture` is what the AI read, used only to record
 * whether the driver changed it. The server stamps `startedAt`; the client clock is never used.
 */
export async function POST(req: NextRequest) {
  return handleApiRequest(async () => {
    const userId = await requireAuth(req);
    const body = await readJsonObject(req);
    const startOdometer = requireNumber(body, "startOdometer");
    return unwrap(await startShiftSession(userId, startOdometer, body.capture)).data;
  }, 201);
}
