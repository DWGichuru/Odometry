import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockUser } = vi.hoisted(() => ({ mockUser: { findUnique: vi.fn(), update: vi.fn() } }));

vi.mock("@/lib/prisma", () => ({ prisma: { user: mockUser } }));
vi.mock("@/lib/api-auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api-auth")>()),
  requireAuth: vi.fn().mockResolvedValue("user-1"),
}));
vi.mock("@/lib/alert", () => ({ alertOnFailure: vi.fn() }));

import { GET, PATCH } from "@/app/api/v1/user/profile/route";

const PROFILE = {
  id: "user-1",
  name: "Sam",
  email: "sam@example.com",
  emailVerified: new Date("2026-12-01T00:00:00Z"),
  image: null,
  currency: "USD",
  distanceUnit: "MI",
  usageTracking: true,
};
const URL_ = "http://localhost/api/v1/user/profile";
const patch = (body: unknown) =>
  PATCH(new NextRequest(URL_, { method: "PATCH", body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  mockUser.findUnique.mockResolvedValue(PROFILE);
  mockUser.update.mockImplementation(async ({ data }) => ({ ...PROFILE, ...data }));
});

describe("/api/v1/user/profile usageTracking", () => {
  it("is part of the profile", async () => {
    const { data } = await (await GET(new NextRequest(URL_))).json();
    expect(mockUser.findUnique.mock.calls[0][0].select.usageTracking).toBe(true);
    expect(data).toEqual({ ...PROFILE, emailVerified: true });
  });

  it.each([true, false])("changes only the opt-out when set to %s", async (usageTracking) => {
    const res = await patch({ usageTracking });
    expect(res.status).toBe(200);
    expect(mockUser.update.mock.calls[0][0].data).toEqual({ usageTracking });
    expect((await res.json()).data.usageTracking).toBe(usageTracking);
  });

  it("leaves it alone when the app doesn't send it", async () => {
    await patch({ currency: "CAD" });
    expect(mockUser.update.mock.calls[0][0].data).toEqual({ currency: "CAD" });
  });

  it.each(["false", 0, null])("returns 400 for %j", async (usageTracking) => {
    expect((await patch({ usageTracking })).status).toBe(400);
    expect(mockUser.update).not.toHaveBeenCalled();
  });
});
