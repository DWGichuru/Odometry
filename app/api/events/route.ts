import type { NextRequest } from "next/server";
import { auth } from "@/auth";
import { parseBrowserEvent } from "@/lib/events/browser-events";
import { eventsEnabled, track } from "@/lib/events/track";

const MAX_BODY_BYTES = 2048;

// CUBOT is an Android phone brand, not a crawler.
const BOT = /(?<!cu)bot|crawl|spider|slurp|facebookexternalhit|lighthouse/i;

function isSameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin || !URL.canParse(origin)) return false;
  return new URL(origin).host === req.headers.get("host");
}

async function record(req: NextRequest): Promise<void> {
  if (!eventsEnabled() || !isSameOrigin(req)) return;
  if (BOT.test(req.headers.get("user-agent") ?? "")) return;
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return;

  const text = await req.text();
  if (Buffer.byteLength(text) > MAX_BODY_BYTES) return;
  const event = parseBrowserEvent(JSON.parse(text));
  if (!event) return;

  const session = await auth();
  const { name, visitId, props } = event;
  track(name, { client: "WEB", userId: session?.user?.id, visitId, props });
}

/**
 * Records usage events sent by the website. Public, so it always answers 204: the reply
 * reveals nothing, and junk requests never reach the error counts.
 */
export async function POST(req: NextRequest): Promise<Response> {
  try {
    await record(req);
  } catch {
    // Malformed JSON or a failed session lookup. Losing a usage event is fine.
  }
  return new Response(null, { status: 204 });
}
