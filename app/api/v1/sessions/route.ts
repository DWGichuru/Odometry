import { NextRequest } from "next/server";
import { handleApiRequest, requireAuth } from "@/lib/api-auth";
import { track } from "@/lib/events/track";
import { getCompletedSession, getOpenSession } from "@/lib/services/shift-session";

/** The in-progress shift, plus the latest completed one still waiting for review. */
export async function GET(req: NextRequest) {
  return handleApiRequest(async () => {
    const userId = await requireAuth(req);
    // iOS calls this on launch and on return to the foreground.
    track("app_active", { userId });
    const [open, completed] = await Promise.all([
      getOpenSession(userId),
      getCompletedSession(userId),
    ]);
    return { open, completed };
  });
}
