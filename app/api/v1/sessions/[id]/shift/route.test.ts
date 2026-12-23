import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api-auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api-auth")>()),
  requireAuth: vi.fn().mockResolvedValue("user-1"),
}));

vi.mock("@/lib/services/shift-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/services/shift-session")>()),
  createShiftFromSession: vi.fn(),
}));

import { POST } from "@/app/api/v1/sessions/[id]/shift/route";
import { createShiftFromSession } from "@/lib/services/shift-session";

function save(body: Record<string, unknown>) {
  const req = new NextRequest("http://localhost/api/v1/sessions/session-1/shift", {
    method: "POST",
    body: JSON.stringify({ timeZone: "America/Toronto", ...body }),
  });
  return POST(req, { params: Promise.resolve({ id: "session-1" }) });
}

function savedInput() {
  return vi.mocked(createShiftFromSession).mock.calls[0][2];
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(createShiftFromSession).mockResolvedValue({ success: true, shiftId: "shift-1" });
});

describe("POST /api/v1/sessions/{id}/shift", () => {
  it("saves every line of an earnings body", async () => {
    const earnings = [
      { platform: "UBER", amountEarned: 80, tripsCompleted: 5 },
      { platform: "LYFT", amountEarned: 40, tripsCompleted: 3 },
    ];

    const res = await save({ date: "2026-11-05", earnings });

    expect(res.status).toBe(201);
    expect((await res.json()).data).toEqual({ shiftId: "shift-1" });
    expect(savedInput()).toEqual({ date: "2026-11-05", lines: earnings });
  });

  it("saves a legacy body as one line", async () => {
    const res = await save({ platform: "LYFT", amountEarned: 52.5, tripsCompleted: 4 });

    expect(res.status).toBe(201);
    expect(savedInput()).toEqual({
      date: null,
      lines: [{ platform: "LYFT", amountEarned: 52.5, tripsCompleted: 4 }],
    });
  });

  it("returns 400 without saving when earnings and legacy fields are both sent", async () => {
    const res = await save({
      amountEarned: 10,
      earnings: [{ platform: "UBER", amountEarned: 10, tripsCompleted: 1 }],
    });

    expect(res.status).toBe(400);
    expect(createShiftFromSession).not.toHaveBeenCalled();
  });

  it.each([[["amountEarned"]], [null], [undefined], ["junk"]])(
    "passes correctedFields %j on for the service to check",
    async (correctedFields) => {
      const res = await save({ platform: "LYFT", correctedFields });
      expect(res.status).toBe(201);
      expect(vi.mocked(createShiftFromSession).mock.calls[0][4]).toEqual(correctedFields);
    },
  );
});
