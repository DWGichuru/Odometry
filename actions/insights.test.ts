import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockPrisma, mockCallOpenAIChat, mockTrack } = vi.hoisted(() => ({
  mockTrack: vi.fn(),
  mockPrisma: {
    subscription: { findUnique: vi.fn() },
    shift: { findMany: vi.fn() },
    user: { findUnique: vi.fn() },
    aiCall: { create: vi.fn() },
    insight: { count: vi.fn(), create: vi.fn(), findFirst: vi.fn() },
  },
  mockCallOpenAIChat: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: mockPrisma,
}));

vi.mock("@/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/events/track", () => ({ track: mockTrack }));

vi.mock("@/lib/openai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/openai")>();
  return { ...actual, callOpenAIChat: mockCallOpenAIChat };
});

import { auth } from "@/auth";
import { generateTrendInsights, getInsightsStatus } from "@/actions/insights";
import { OpenAIError } from "@/lib/openai";

function answer(content: string) {
  return {
    content,
    model: "gpt-6-luna",
    usage: { promptTokens: 1000, cachedTokens: 0, cacheWriteTokens: 0, completionTokens: 100 },
    durationMs: 1200,
  };
}

function mockAuth(userId: string | null) {
  vi.mocked(auth).mockResolvedValue(userId ? { user: { id: userId } } : null);
}

function mockActiveSubscription() {
  vi.mocked(mockPrisma.subscription.findUnique).mockResolvedValue({
    status: "active",
    freeTrialEndsAt: new Date(Date.now() + 86400000),
    isLifetimeFree: false,
  });
}

function makeShifts(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: `shift-${i}`,
    date: new Date(`2026-06-${String(i + 1).padStart(2, "0")}`),
    earnings: [{ platform: "UBER", amountEarned: 100, tripsCompleted: 8 }],
    startTime: new Date(`2026-06-${String(i + 1).padStart(2, "0")}T09:00:00Z`),
    endTime: new Date(`2026-06-${String(i + 1).padStart(2, "0")}T13:00:00Z`),
    amountEarned: 100,
    tripsCompleted: 8,
    startOdometer: 1000 + i * 100,
    endOdometer: 1080 + i * 100,
  }));
}

const VALID_RESPONSE = JSON.stringify({
  bestTimes: "You earn the most on Friday and Saturday evenings.",
  idealShiftLength: "Shifts around 4 hours earn the best per hour.",
  notWorking: "Tuesday mornings consistently earn less than the rest of the week.",
});

describe("generateTrendInsights", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("keeps the AI response out of logs and Slack alerts when it can't be parsed", async () => {
    mockAuth("user-1");
    mockActiveSubscription();
    mockPrisma.insight.count.mockResolvedValue(0);
    mockPrisma.shift.findMany.mockResolvedValue(makeShifts(5));
    mockPrisma.user.findUnique.mockResolvedValue({ name: "Dana", email: "dana@example.com" });
    const response = "Dana, you earned $812.40 on Friday.";
    mockCallOpenAIChat.mockResolvedValue(answer(response));
    vi.stubEnv("SLACK_ALERT_WEBHOOK_URL", "https://slack.test/webhook");
    const fetchMock = vi.fn().mockResolvedValue(new Response("ok"));
    vi.stubGlobal("fetch", fetchMock);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const result = await generateTrendInsights();

      expect(result).toHaveProperty("error");
      expect(mockPrisma.insight.create).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const slackBody = fetchMock.mock.calls[0][1].body as string;
      const logged = consoleError.mock.calls.flat().map(String).join(" ");
      expect(slackBody).toContain("Trend insights response failed to parse");
      expect(slackBody).toContain(`${response.length} characters`);
      for (const output of [slackBody, logged]) {
        expect(output).not.toContain("Dana");
        expect(output).not.toContain("812");
      }
    } finally {
      consoleError.mockRestore();
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it("rejects unauthenticated calls", async () => {
    mockAuth(null);

    const result = await generateTrendInsights();

    expect(result).toEqual({ error: "You must be signed in." });
    expect(mockPrisma.insight.create).not.toHaveBeenCalled();
  });

  it("rejects when the user has no valid subscription", async () => {
    mockAuth("user-1");
    vi.mocked(mockPrisma.subscription.findUnique).mockResolvedValue({
      status: "canceled",
      freeTrialEndsAt: new Date(Date.now() - 86400000),
      isLifetimeFree: false,
    });

    const result = await generateTrendInsights();

    expect(result).toEqual({
      error: "Your free trial has ended. Subscribe to continue.",
    });
  });

  it("rejects when the monthly cap is reached", async () => {
    mockAuth("user-1");
    mockActiveSubscription();
    mockPrisma.insight.count.mockResolvedValue(5);

    const result = await generateTrendInsights();

    expect(result).toEqual({
      error: "You've used all 5 insight requests this month. They reset next month.",
    });
    expect(mockPrisma.shift.findMany).not.toHaveBeenCalled();
    expect(mockCallOpenAIChat).not.toHaveBeenCalled();
  });

  it("rejects when the driver has too few shifts", async () => {
    mockAuth("user-1");
    mockActiveSubscription();
    mockPrisma.insight.count.mockResolvedValue(0);
    mockPrisma.shift.findMany.mockResolvedValue(makeShifts(3));

    const result = await generateTrendInsights();

    expect(result).toEqual({
      error: "Log a few more shifts before requesting insights.",
    });
    expect(mockCallOpenAIChat).not.toHaveBeenCalled();
  });

  it("generates and stores an insight on the happy path", async () => {
    mockAuth("user-1");
    mockActiveSubscription();
    mockPrisma.insight.count.mockResolvedValue(2);
    mockPrisma.shift.findMany.mockResolvedValue(makeShifts(5));
    mockCallOpenAIChat.mockResolvedValue(answer(VALID_RESPONSE));

    const now = new Date("2026-07-22T12:00:00Z");
    vi.setSystemTime(now);
    mockPrisma.insight.create.mockResolvedValue({
      id: "insight-1",
      userId: "user-1",
      bestTimes: "You earn the most on Friday and Saturday evenings.",
      idealShiftLength: "Shifts around 4 hours earn the best per hour.",
      notWorking: "Tuesday mornings consistently earn less than the rest of the week.",
      createdAt: now,
    });

    const result = await generateTrendInsights();

    expect(result).toEqual({
      success: true,
      data: {
        bestTimes: "You earn the most on Friday and Saturday evenings.",
        idealShiftLength: "Shifts around 4 hours earn the best per hour.",
        notWorking: "Tuesday mornings consistently earn less than the rest of the week.",
        remaining: 2, // cap 5 - (2 already used + this one)
        createdAt: now.toISOString(),
      },
    });
    expect(mockPrisma.insight.create).toHaveBeenCalledWith({
      data: {
        userId: "user-1",
        bestTimes: "You earn the most on Friday and Saturday evenings.",
        idealShiftLength: "Shifts around 4 hours earn the best per hour.",
        notWorking: "Tuesday mornings consistently earn less than the rest of the week.",
      },
    });

    vi.useRealTimers();
  });

  it("returns a friendly error when the AI call fails", async () => {
    mockAuth("user-1");
    mockActiveSubscription();
    mockPrisma.insight.count.mockResolvedValue(0);
    mockPrisma.shift.findMany.mockResolvedValue(makeShifts(5));
    mockCallOpenAIChat.mockRejectedValue(new Error("OpenAI API error 500"));

    const result = await generateTrendInsights();

    expect(result).toEqual({
      error: "Could not generate insights right now. Try again later.",
    });
    expect(mockPrisma.insight.create).not.toHaveBeenCalled();
  });

  it("returns a friendly error when the AI response fails to parse", async () => {
    mockAuth("user-1");
    mockActiveSubscription();
    mockPrisma.insight.count.mockResolvedValue(0);
    mockPrisma.shift.findMany.mockResolvedValue(makeShifts(5));
    mockCallOpenAIChat.mockResolvedValue(answer("not valid json"));

    const result = await generateTrendInsights();

    expect(result).toEqual({
      error: "Could not generate insights right now. Try again later.",
    });
    expect(mockPrisma.insight.create).not.toHaveBeenCalled();
  });
});

describe("recording insight requests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth("user-1");
    mockActiveSubscription();
    mockPrisma.insight.count.mockResolvedValue(0);
    mockPrisma.shift.findMany.mockResolvedValue(makeShifts(5));
    mockPrisma.user.findUnique.mockResolvedValue({ name: "Dana", email: "dana@example.com" });
  });

  const savedRows = () => mockPrisma.aiCall.create.mock.calls.map(([{ data }]) => data);

  it("saves one OK row, even if the insight itself can't be saved", async () => {
    mockCallOpenAIChat.mockResolvedValue(answer(VALID_RESPONSE));
    mockPrisma.insight.create.mockRejectedValue(new Error("db down"));
    await expect(generateTrendInsights()).rejects.toThrow("db down");
    expect(savedRows()).toEqual([expect.objectContaining({ kind: "INSIGHT", outcome: "OK" })]);
  });

  it.each(["not valid json", '{"bestTimes": "Fridays."}'])(
    "saves one PARSE_FAILED row for %j",
    async (content) => {
      mockCallOpenAIChat.mockResolvedValue(answer(content));
      await generateTrendInsights();
      expect(savedRows()).toEqual([
        expect.objectContaining({ kind: "INSIGHT", outcome: "PARSE_FAILED" }),
      ]);
    },
  );

  it("saves one UPSTREAM_ERROR row when OpenAI fails", async () => {
    mockCallOpenAIChat.mockRejectedValue(
      new OpenAIError("OpenAI API error 500", {
        model: "gpt-6-luna",
        durationMs: 300,
        httpStatus: 500,
        usage: null,
      }),
    );
    await generateTrendInsights();
    expect(savedRows()).toEqual([
      expect.objectContaining({ kind: "INSIGHT", outcome: "UPSTREAM_ERROR", httpStatus: 500 }),
    ]);
  });

  it("saves nothing when the monthly cap stops the request", async () => {
    mockPrisma.insight.count.mockResolvedValue(5);
    await generateTrendInsights();
    expect(savedRows()).toEqual([]);
  });
});

describe("getInsightsStatus", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unauthenticated calls", async () => {
    mockAuth(null);

    const result = await getInsightsStatus();

    expect(result).toEqual({ error: "You must be signed in." });
  });

  it("returns remaining=5 and latest=null when no insights exist yet", async () => {
    mockAuth("user-1");
    mockActiveSubscription();
    mockPrisma.insight.count.mockResolvedValue(0);
    mockPrisma.insight.findFirst.mockResolvedValue(null);

    const result = await getInsightsStatus();

    expect(result).toEqual({
      success: true,
      data: { remaining: 5, latest: null },
    });
  });

  it("returns the remaining quota and the most recent insight", async () => {
    mockAuth("user-1");
    mockActiveSubscription();
    mockPrisma.insight.count.mockResolvedValue(2);
    const createdAt = new Date("2026-07-20T10:00:00Z");
    mockPrisma.insight.findFirst.mockResolvedValue({
      id: "insight-1",
      userId: "user-1",
      bestTimes: "Best on weekends.",
      idealShiftLength: "4 hours.",
      notWorking: "Mondays underperform.",
      createdAt,
    });

    const result = await getInsightsStatus();

    expect(result).toEqual({
      success: true,
      data: {
        remaining: 3,
        latest: {
          bestTimes: "Best on weekends.",
          idealShiftLength: "4 hours.",
          notWorking: "Mondays underperform.",
          remaining: 3,
          createdAt: createdAt.toISOString(),
        },
      },
    });
  });

  it("floors remaining at 0 when the cap has been reached", async () => {
    mockAuth("user-1");
    mockActiveSubscription();
    mockPrisma.insight.count.mockResolvedValue(5);
    mockPrisma.insight.findFirst.mockResolvedValue(null);

    const result = await getInsightsStatus();

    expect(result).toEqual({
      success: true,
      data: { remaining: 0, latest: null },
    });
  });
});

describe("insight_requested event", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockAuth("user-1");
    mockActiveSubscription();
    mockPrisma.insight.count.mockResolvedValue(0);
    mockPrisma.shift.findMany.mockResolvedValue(makeShifts(5));
    mockPrisma.user.findUnique.mockResolvedValue({ name: "Dana" });
    mockCallOpenAIChat.mockResolvedValue(answer(VALID_RESPONSE));
    mockPrisma.insight.create.mockResolvedValue({
      bestTimes: "a",
      idealShiftLength: "b",
      notWorking: "c",
      createdAt: new Date(),
    });
  });

  function recordedOutcomes() {
    return mockTrack.mock.calls
      .filter(([name]) => name === "insight_requested")
      .map(([, input]) => input);
  }

  it.each([
    ["created", () => {}],
    [
      "no_access",
      () =>
        mockPrisma.subscription.findUnique.mockResolvedValue({
          status: "canceled",
          freeTrialEndsAt: new Date(Date.now() - 86400000),
          isLifetimeFree: false,
        }),
    ],
    ["limit_reached", () => mockPrisma.insight.count.mockResolvedValue(5)],
    ["too_few_shifts", () => mockPrisma.shift.findMany.mockResolvedValue(makeShifts(1))],
    ["failed", () => mockCallOpenAIChat.mockRejectedValue(new OpenAIError("down", { model: "gpt-6-luna", durationMs: 10, httpStatus: 503, usage: null }))],
    ["failed", () => mockCallOpenAIChat.mockResolvedValue(answer("not json"))],
  ])("records %s once", async (outcome, arrange) => {
    arrange();
    await generateTrendInsights();
    expect(recordedOutcomes()).toEqual([{ userId: "user-1", props: { outcome } }]);
  });

  it("records failed once when the insight can't be saved, and still throws", async () => {
    mockPrisma.insight.create.mockRejectedValue(new Error("db"));
    await expect(generateTrendInsights()).rejects.toThrow("db");
    expect(recordedOutcomes()).toEqual([{ userId: "user-1", props: { outcome: "failed" } }]);
  });

  it("records nothing for a signed-out request", async () => {
    mockAuth(null);
    await generateTrendInsights();
    expect(mockTrack).not.toHaveBeenCalled();
  });
});
