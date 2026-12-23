import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAuth, mockTrack, mockEnabled } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockTrack: vi.fn(),
  mockEnabled: vi.fn(),
}));

vi.mock("@/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/events/track", () => ({ track: mockTrack, eventsEnabled: mockEnabled }));

import { POST } from "@/app/api/events/route";

const VISIT = "3f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b";
const EVENT = { name: "capture_retaken", visitId: VISIT, props: { kind: "end" } };

function send(body: unknown, headers: Record<string, string> = {}, omit: string[] = []) {
  const all: Record<string, string> = {
    host: "odometry.app",
    origin: "https://odometry.app",
    "user-agent": "Mozilla/5.0 (iPhone)",
    ...headers,
  };
  for (const name of omit) delete all[name];
  return POST(
    new NextRequest("https://odometry.app/api/events", {
      method: "POST",
      headers: all,
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

async function expectIgnored(response: Promise<Response>) {
  const res = await response;
  expect(res.status).toBe(204);
  expect(await res.text()).toBe("");
  expect(mockTrack).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.clearAllMocks();
  mockEnabled.mockReturnValue(true);
  mockAuth.mockResolvedValue(null);
});

describe("POST /api/events", () => {
  it("records a signed-out event once, as WEB", async () => {
    const res = await send(EVENT);
    expect(res.status).toBe(204);
    expect(mockTrack).toHaveBeenCalledOnce();
    expect(mockTrack).toHaveBeenCalledWith("capture_retaken", {
      client: "WEB",
      userId: undefined,
      visitId: VISIT,
      props: { kind: "end" },
    });
  });

  it("takes the user from the session, never the body or a bearer token", async () => {
    mockAuth.mockResolvedValue({ user: { id: "session-user" } });
    const body = { ...EVENT, userId: "forged", client: "IOS", props: { kind: "end", userId: "forged" } };
    await send(body, { authorization: "Bearer x" });
    expect(mockTrack).toHaveBeenCalledWith("capture_retaken", {
      client: "WEB",
      userId: "session-user",
      visitId: VISIT,
      props: { kind: "end" },
    });
  });

  it("does nothing when events are switched off", async () => {
    mockEnabled.mockReturnValue(false);
    await expectIgnored(send(EVENT));
    expect(mockAuth).not.toHaveBeenCalled();
  });

  it("ignores a missing, foreign, or opaque origin", async () => {
    await expectIgnored(send(EVENT, {}, ["origin"]));
    await expectIgnored(send(EVENT, { origin: "https://evil.example" }));
    await expectIgnored(send(EVENT, { origin: "https://odometry.app.evil.example" }));
    await expectIgnored(send(EVENT, { origin: "null" }));
  });

  it("ignores a body over 2 KB, whatever its declared length", async () => {
    const big = { ...EVENT, pad: "x".repeat(2048) };
    await expectIgnored(send(big));
    await expectIgnored(send(big, { "content-length": "10" }));
    await expectIgnored(send(EVENT, { "content-length": "5000" }));
  });

  it("ignores malformed JSON and unknown events", async () => {
    await expectIgnored(send("{"));
    await expectIgnored(send(""));
    await expectIgnored(send({ ...EVENT, name: "shift_saved" }));
  });

  it.each(["Googlebot/2.1", "bingbot", "facebookexternalhit/1.1", "Baiduspider", "Chrome-Lighthouse"])(
    "ignores %s",
    async (agent) => {
      await expectIgnored(send(EVENT, { "user-agent": agent }));
    },
  );

  it("counts a CUBOT phone as a person", async () => {
    await send(EVENT, { "user-agent": "Mozilla/5.0 (Linux; Android 12; CUBOT P60)" });
    expect(mockTrack).toHaveBeenCalledOnce();
  });

  it("answers 204 when the session lookup fails", async () => {
    mockAuth.mockRejectedValue(new Error("bad token"));
    await expectIgnored(send(EVENT));
  });
});
