import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockTrack, mockVerify, mockFindUser } = vi.hoisted(() => ({
  mockTrack: vi.fn(),
  mockVerify: vi.fn(),
  mockFindUser: vi.fn(),
}));

vi.mock("@/lib/events/track", () => ({ track: mockTrack }));
vi.mock("@/lib/jwt", () => ({ verifyAccessToken: mockVerify }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mockFindUser } } }));
vi.mock("@/lib/services/errors", () => ({ recordError: vi.fn() }));

import { POST } from "@/app/api/v1/events/route";

function send(body: unknown, headers: Record<string, string> = { authorization: "Bearer token" }) {
  return POST(
    new NextRequest("https://odometry.app/api/v1/events", {
      method: "POST",
      headers,
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockVerify.mockResolvedValue("user-1");
  mockFindUser.mockResolvedValue({ id: "user-1" });
});

describe("POST /api/v1/events", () => {
  it.each([
    ["app_opened", undefined, {}],
    ["capture_opened", { kind: "start", camera: "ready" }, { kind: "start", camera: "ready" }],
    ["capture_opened", { kind: "end", camera: "unavailable" }, { kind: "end", camera: "unavailable" }],
    ["capture_retaken", { kind: "end" }, { kind: "end" }],
  ])("records %s once as IOS for the signed-in driver", async (name, props, stored) => {
    const res = await send({ name, props });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, data: { accepted: true } });
    expect(mockTrack).toHaveBeenCalledOnce();
    expect(mockTrack).toHaveBeenCalledWith(name, { client: "IOS", userId: "user-1", props: stored });
  });

  it("ignores a user, client, or extra prop in the body", async () => {
    await send({
      name: "capture_retaken",
      userId: "someone-else",
      client: "WEB",
      props: { kind: "start", reading: 48000 },
    });
    expect(mockTrack).toHaveBeenCalledWith("capture_retaken", {
      client: "IOS",
      userId: "user-1",
      props: { kind: "start" },
    });
  });

  it.each([
    ["an unknown name", { name: "nope" }],
    ["a web-only event", { name: "page_view", props: { route: "/", entry: true, standalone: false } }],
    ["a server-only event", { name: "sign_up_submitted", props: { outcome: "created" } }],
    ["missing props", { name: "capture_opened" }],
    ["a bad kind", { name: "capture_retaken", props: { kind: "middle" } }],
    ["a bad camera", { name: "capture_opened", props: { kind: "start", camera: "broken" } }],
  ])("returns 400 for %s", async (_label, body) => {
    const res = await send(body);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ success: false, code: "VALIDATION_ERROR" });
    expect(mockTrack).not.toHaveBeenCalled();
  });

  it("returns 400 for a body that isn't JSON", async () => {
    expect((await send("nope")).status).toBe(400);
  });

  it("returns 401 without a valid token", async () => {
    expect((await send({ name: "app_opened" }, {})).status).toBe(401);
    mockVerify.mockResolvedValue(null);
    expect((await send({ name: "app_opened" })).status).toBe(401);
    expect(mockTrack).not.toHaveBeenCalled();
  });
});
