import { NextRequest } from "next/server";
import { handleApiRequest, readJsonObject, requireAuth, unwrap } from "@/lib/api-auth";
import { requireNumber } from "@/lib/api-input";
import { endShiftSession } from "@/lib/services/shift-session";

/**
 * Body: `{ endOdometer, capture? }`, in km. Ends the driver's open session and leaves it COMPLETED
 * for review. `capture` works as in /sessions/start.
 */
export async function POST(req: NextRequest) {
  return handleApiRequest(async () => {
    const userId = await requireAuth(req);
    const body = await readJsonObject(req);
    const endOdometer = requireNumber(body, "endOdometer");
    return unwrap(await endShiftSession(userId, endOdometer, body.capture)).data;
  });
}
