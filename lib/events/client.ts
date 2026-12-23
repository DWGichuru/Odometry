import type { EventClient } from "@/generated/prisma/client";

export interface ResolvedClient {
  client: EventClient;
  clientVersion: string | null;
}

const CLIENT_HEADER = /^ios\/(\d{1,4}\.\d{1,4}(?:\.\d{1,4})?)$/i;

/** Only the `/api/v1` clients send bearer tokens; the website signs in with a cookie. */
export function resolveClient(headers: Pick<Headers, "get">): ResolvedClient {
  const version = headers.get("x-odometry-client")?.trim().match(CLIENT_HEADER)?.[1];
  if (version) return { client: "IOS", clientVersion: version };

  if (/^bearer\s/i.test(headers.get("authorization") ?? "")) {
    return { client: "IOS", clientVersion: null };
  }
  return { client: "WEB", clientVersion: null };
}
