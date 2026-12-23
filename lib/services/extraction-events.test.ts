import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockPrisma, mockTrack, mockVision, mockOdometerVision } = vi.hoisted(() => ({
  mockTrack: vi.fn(),
  mockVision: vi.fn(),
  mockOdometerVision: vi.fn(),
  mockPrisma: { user: { findUnique: vi.fn() }, shift: { findFirst: vi.fn() } },
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/events/track", () => ({ track: mockTrack }));
vi.mock("@/lib/alert", () => ({ alertOnFailure: vi.fn() }));
vi.mock("@/lib/services/access", () => ({ requireSubscription: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/services/ai-usage", () => ({ recordAiCall: vi.fn(), recordFailedAiCall: vi.fn() }));
vi.mock("@/lib/openai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/openai")>()),
  callOpenAIVision: mockVision,
  callOpenAIOdometerVision: mockOdometerVision,
}));

import { OpenAIError } from "@/lib/openai";
import { extractOdometerFromPhoto, extractShiftFromScreenshot } from "@/lib/services/extraction";

function answer(content: unknown) {
  return { content: JSON.stringify(content), model: "gpt-6-luna", usage: null, durationMs: 5 };
}

const down = () =>
  new OpenAIError("down", { model: "gpt-6-luna", durationMs: 5, httpStatus: 503, usage: null });

function recorded() {
  expect(mockTrack).toHaveBeenCalledTimes(1);
  return mockTrack.mock.calls[0];
}

/** Everything a prop could leak: readings, amounts, and trips from the AI answer. */
function expectNoValues(call: unknown[], values: (string | number)[]) {
  const text = JSON.stringify(call);
  for (const value of values) expect(text).not.toContain(String(value));
}

beforeEach(() => {
  vi.clearAllMocks();
  mockPrisma.user.findUnique.mockResolvedValue({ distanceUnit: "KM" });
  mockPrisma.shift.findFirst.mockResolvedValue({ endOdometer: 48219 });
});

describe("odometer_read", () => {
  it("records a confident read without the reading", async () => {
    mockOdometerVision.mockResolvedValue(answer({ reading: 48321, unit: "km" }));
    const result = await extractOdometerFromPhoto("u1", "img");
    expect(result).toMatchObject({ success: true, data: { reading: 48321, warnings: [] } });
    const call = recorded();
    expect(call).toEqual([
      "odometer_read",
      { userId: "u1", props: { outcome: "read", confidence: "high", warnings: [] } },
    ]);
    expectNoValues(call, [48321, 48219]);
  });

  it("records a low-confidence read with codes, while the response keeps display strings", async () => {
    mockOdometerVision.mockResolvedValue(answer({ reading: 40000, unit: "km" }));
    const result = await extractOdometerFromPhoto("u1", "img");
    expect(result).toMatchObject({
      success: true,
      data: { warnings: ["Reading is lower than your last saved shift. Did you reset the trip meter?"] },
    });
    expect(result).not.toHaveProperty("data.codes");
    expect(recorded()[1]).toEqual({
      userId: "u1",
      props: { outcome: "read", confidence: "low", warnings: ["below_last"] },
    });
  });

  it.each([
    ["unreadable", () => mockOdometerVision.mockResolvedValue(answer({ reading: null }))],
    ["unreadable", () => mockOdometerVision.mockResolvedValue({ ...answer(0), content: "nope" })],
    ["implausible", () => mockOdometerVision.mockResolvedValue(answer({ reading: -5, unit: "km" }))],
    ["unavailable", () => mockOdometerVision.mockRejectedValue(down())],
  ])("records %s", async (outcome, arrange) => {
    arrange();
    expect(await extractOdometerFromPhoto("u1", "img")).toHaveProperty("error");
    expect(recorded()).toEqual(["odometer_read", { userId: "u1", props: { outcome } }]);
  });
});

describe("screenshot_read", () => {
  const file = new File([new Uint8Array([1, 2, 3])], "s.png", { type: "image/png" });

  it("records a read with the names of the fields the AI missed, and no values", async () => {
    mockVision.mockResolvedValue(
      answer({ platform: "UBER", amountEarned: 812.4, tripsCompleted: 17, date: "2026-12-20" }),
    );
    expect(await extractShiftFromScreenshot("u1", file, "48000")).toHaveProperty("success", true);
    const call = recorded();
    expect(call).toEqual([
      "screenshot_read",
      {
        userId: "u1",
        props: { outcome: "read", missingFields: ["startTime", "endTime", "endOdometer"] },
      },
    ]);
    expectNoValues(call, [812.4, 17, "2026-12-20", 48000]);
  });

  it.each([
    ["unreadable", () => mockVision.mockResolvedValue(answer({}))],
    ["unavailable", () => mockVision.mockRejectedValue(down())],
  ])("records %s", async (outcome, arrange) => {
    arrange();
    expect(await extractShiftFromScreenshot("u1", file, "")).toHaveProperty("error");
    expect(recorded()).toEqual(["screenshot_read", { userId: "u1", props: { outcome } }]);
  });

  it("records nothing when the upload is not a readable file", async () => {
    expect(await extractShiftFromScreenshot("u1", "not a file", "")).toHaveProperty("error");
    expect(mockTrack).not.toHaveBeenCalled();
  });
});
