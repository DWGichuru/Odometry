import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { alertOnFailure } from "./alert";

describe("alertOnFailure", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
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
    await alertOnFailure("Checkout failed", new Error("card_declined"));
    expect(slackText()).toContain("Checkout failed\ncard_declined");
  });

  it("posts only the name of a Prisma validation error, which quotes its input", async () => {
    const err = new Error('Argument `notWorking`: Invalid value "Dana earned $812"');
    err.name = "PrismaClientValidationError";
    await alertOnFailure("Failed to save", err);
    expect(slackText()).toContain("Failed to save\nPrismaClientValidationError");
    expect(slackText()).not.toContain("Dana");
  });

  it("sends nothing without a webhook and never throws when Slack is down", async () => {
    vi.stubEnv("SLACK_ALERT_WEBHOOK_URL", "");
    await alertOnFailure("Failed", new Error("x"));
    expect(fetchMock).not.toHaveBeenCalled();

    vi.stubEnv("SLACK_ALERT_WEBHOOK_URL", "https://slack.test/webhook");
    fetchMock.mockRejectedValue(new Error("offline"));
    await expect(alertOnFailure("Failed", new Error("x"))).resolves.toBeUndefined();
  });
});
