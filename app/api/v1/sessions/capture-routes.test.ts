import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockStart, mockEnd } = vi.hoisted(() => ({ mockStart: vi.fn(), mockEnd: vi.fn() }));

vi.mock("@/lib/api-auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api-auth")>()),
  requireAuth: vi.fn().mockResolvedValue("user-1"),
}));
vi.mock("@/lib/services/shift-session", () => ({
  startShiftSession: mockStart,
  endShiftSession: mockEnd,
}));

import { POST as end } from "@/app/api/v1/sessions/end/route";
import { POST as start } from "@/app/api/v1/sessions/start/route";

const request = (body: unknown) =>
  new NextRequest("http://localhost/api/v1/sessions", { method: "POST", body: JSON.stringify(body) });

beforeEach(() => {
  vi.clearAllMocks();
  mockStart.mockResolvedValue({ success: true, data: { id: "s1" } });
  mockEnd.mockResolvedValue({ success: true, data: { id: "s1" } });
});

describe.each([
  { route: "start", post: start, service: mockStart, field: "startOdometer", status: 201 },
  { route: "end", post: end, service: mockEnd, field: "endOdometer", status: 200 },
])("POST /api/v1/sessions/$route", ({ post, service, field, status }) => {
  it("passes what the AI read to the service", async () => {
    const capture = { aiReadingKm: 48100.4, confidence: "high" };
    expect((await post(request({ [field]: 48100, capture }))).status).toBe(status);
    expect(service).toHaveBeenCalledWith("user-1", 48100, capture);
  });

  it("works without a capture, as older app versions do", async () => {
    expect((await post(request({ [field]: 48100 }))).status).toBe(status);
    expect(service).toHaveBeenCalledWith("user-1", 48100, undefined);
  });

  it("still requires a numeric reading", async () => {
    expect((await post(request({ [field]: "48100" }))).status).toBe(400);
    expect(service).not.toHaveBeenCalled();
  });
});
