import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockRecord } = vi.hoisted(() => ({ mockRecord: vi.fn() }));

// The real one would load .env and connect to its database.
vi.mock("@/lib/services/errors", () => ({ recordError: mockRecord }));

import { alertOnFailure } from "./alert";

describe("alertOnFailure", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    mockRecord.mockReset().mockResolvedValue(undefined);
    fetchMock.mockReset().mockResolvedValue(new Response("ok"));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("SLACK_ALERT_WEBHOOK_URL", "https://slack.test/webhook");
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  function slackText(): string {
    return JSON.parse(fetchMock.mock.calls[0][1].body).text;
  }

  it("posts the title and message of an ordinary error", async () => {
    await alertOnFailure("Stripe checkout session creation failed", new Error("card_declined"));
    expect(slackText()).toContain("Stripe checkout session creation failed\ncard_declined");
  });

  it("posts only the name of a Prisma validation error, which quotes its input", async () => {
    const err = new Error('Argument `notWorking`: Invalid value "Dana earned $812"');
    err.name = "PrismaClientValidationError";
    await alertOnFailure("Failed to save trend insight", err);
    expect(slackText()).toContain("Failed to save trend insight\nPrismaClientValidationError");
    expect(slackText()).not.toContain("Dana");
  });

  it("sends nothing without a webhook and never throws when Slack is down", async () => {
    vi.stubEnv("SLACK_ALERT_WEBHOOK_URL", "");
    await alertOnFailure("CSV export failed", new Error("x"));
    expect(fetchMock).not.toHaveBeenCalled();

    vi.stubEnv("SLACK_ALERT_WEBHOOK_URL", "https://slack.test/webhook");
    fetchMock.mockRejectedValue(new Error("offline"));
    await expect(alertOnFailure("CSV export failed", new Error("x"))).resolves.toBeUndefined();
  });

  it("counts the error once, with or without Slack", async () => {
    const err = new Error("x");
    await alertOnFailure("CSV export failed", err);
    expect(mockRecord).toHaveBeenCalledExactlyOnceWith("CSV export failed", err);

    vi.stubEnv("SLACK_ALERT_WEBHOOK_URL", "");
    await alertOnFailure("CSV export failed", err);
    fetchMock.mockRejectedValue(new Error("offline"));
    vi.stubEnv("SLACK_ALERT_WEBHOOK_URL", "https://slack.test/webhook");
    await alertOnFailure("CSV export failed", err);
    expect(mockRecord).toHaveBeenCalledTimes(3);
  });

  it("posts to Slack without waiting for the count", async () => {
    let finish = () => {};
    mockRecord.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    const alert = alertOnFailure("CSV export failed", new Error("x"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    finish();
    await alert;
  });
});
