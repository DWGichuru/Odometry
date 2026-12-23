import { NextRequest } from "next/server";
import { badRequest, handleApiRequest, readJsonObject, requireAuth } from "@/lib/api-auth";
import { parseAppEvent } from "@/lib/events/app-events";
import { track } from "@/lib/events/track";

/**
 * Records a usage event sent by the iOS app. Accepted doesn't mean stored: tracking may be off,
 * or the driver may have opted out.
 */
export async function POST(req: NextRequest) {
  return handleApiRequest(async () => {
    const userId = await requireAuth(req);
    const event = parseAppEvent(await readJsonObject(req));
    if (!event) throw badRequest("Unknown event, or missing or invalid props");
    track(event.name, { client: "IOS", userId, props: event.props });
    return { accepted: true };
  });
}
