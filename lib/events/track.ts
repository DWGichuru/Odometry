import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { after } from "next/server";
import type { EventClient } from "@/generated/prisma/client";
import { resolveClient } from "@/lib/events/client";
import type { EventName, EventProps, NoProps } from "@/lib/events/catalogue";
import { prisma } from "@/lib/prisma";

type PropsInput<N extends EventName> = [EventProps[N]] extends [NoProps]
  ? { props?: EventProps[N] }
  : { props: EventProps[N] };

export type TrackInput<N extends EventName> = {
  userId?: string | null;
  subjectId?: string | null;
  visitId?: string | null;
  /** For requests whose headers don't show the client, such as iOS sign-up. */
  client?: EventClient;
} & PropsInput<N>;

export function eventsEnabled(): boolean {
  return process.env.EVENTS_ENABLED === "true";
}

async function writeEvent(name: EventName, input: TrackInput<EventName>): Promise<void> {
  const detected = resolveClient(await headers());
  const client = input.client ?? detected.client;
  const clientVersion = client === detected.client ? detected.clientVersion : null;
  const userId = input.userId ?? null;

  // One statement, so an opted-out driver costs no extra round trip.
  await prisma.$executeRaw`
    INSERT INTO "AppEvent" ("id", "name", "client", "clientVersion", "userId", "subjectId", "visitId", "props", "createdAt")
    SELECT ${randomUUID()}, ${name}, ${client}::"EventClient", ${clientVersion}, ${userId},
           ${input.subjectId ?? null}, ${input.visitId ?? null}, ${JSON.stringify(input.props ?? {})}::jsonb,
           now() AT TIME ZONE 'UTC'
    WHERE ${userId}::text IS NULL
       OR EXISTS (SELECT 1 FROM "User" WHERE "id" = ${userId} AND "usageTracking")`;
}

function logFailure(err: unknown): void {
  // Not alertOnFailure or recordError: a database outage would flood both.
  console.error("Usage event skipped", err instanceof Error ? err.name : typeof err);
}

/**
 * Records an event once the response is sent. Never throws and never delays the caller.
 * Call it after any transaction commits, and never from a Server Component page.
 */
export function track<N extends EventName>(name: N, input: TrackInput<N>): void {
  if (!eventsEnabled()) return;
  try {
    after(() => writeEvent(name, input as TrackInput<EventName>).catch(logFailure));
  } catch (err) {
    // after() throws outside a request: scripts and unit tests.
    logFailure(err);
  }
}
