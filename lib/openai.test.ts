import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildInsightsPrompt,
  callOpenAIChat,
  callOpenAIOdometerVision,
  OpenAIError,
} from "@/lib/openai";

const SHIFTS = [
  {
    date: "2026-06-01",
    weekday: "Monday",
    startTime: "9:00 AM",
    endTime: "1:00 PM",
    durationHours: 4,
    amountEarned: 100,
    tripsCompleted: 8,
    distanceKm: 80,
    earnings: [{ platform: "UBER", amountEarned: 100, tripsCompleted: 8 }],
  },
  {
    date: "2026-06-02",
    weekday: "Tuesday",
    startTime: "10:00 AM",
    endTime: "2:00 PM",
    durationHours: 4,
    amountEarned: 90,
    tripsCompleted: 7,
    distanceKm: 75,
    earnings: [
      { platform: "UBER", amountEarned: 50, tripsCompleted: 4 },
      { platform: "LYFT", amountEarned: 40, tripsCompleted: 3 },
    ],
  },
];

describe("buildInsightsPrompt", () => {
  it("includes the driver's name when provided", () => {
    const prompt = buildInsightsPrompt(SHIFTS, "Jordan");

    expect(prompt).toContain("Jordan");
  });

  it("doesn't break or emit a placeholder when the name is absent", () => {
    const prompt = buildInsightsPrompt(SHIFTS);

    expect(prompt).not.toContain("undefined");
    expect(prompt).not.toContain("null");
    expect(prompt).not.toMatch(/\bDriver\b/);
  });

  it("still embeds every shift row", () => {
    const prompt = buildInsightsPrompt(SHIFTS, "Jordan");

    expect(prompt).toContain(
      "2026-06-01 | Monday | 9:00 AM-1:00 PM | 4.00h | $100.00 | 8 trips | 80.0km | UBER $100.00/8 trips",
    );
    expect(prompt).toContain(
      "2026-06-02 | Tuesday | 10:00 AM-2:00 PM | 4.00h | $90.00 | 7 trips | 75.0km | UBER $50.00/4 trips + LYFT $40.00/3 trips",
    );
  });

  it("tells the model platforms in one shift ran at the same time, so compare per trip", () => {
    const prompt = buildInsightsPrompt(SHIFTS, "Jordan");

    expect(prompt).toMatch(/at the same time/i);
    expect(prompt).toMatch(/per trip, not per hour/i);
  });

  it("writes to the driver in second person", () => {
    const prompt = buildInsightsPrompt(SHIFTS, "Jordan");

    expect(prompt).toMatch(/\byou\b/i);
    expect(prompt).toMatch(/\byour\b/i);
  });

  it("instructs the model to be honest and critical, not just encouraging", () => {
    const prompt = buildInsightsPrompt(SHIFTS, "Jordan");

    expect(prompt).toMatch(/critical/i);
    expect(prompt).toMatch(/honest/i);
  });
});

describe("OpenAI requests", () => {
  const mockFetch = vi.fn();
  const reply = (body: unknown, status = 200) =>
    mockFetch.mockResolvedValue(
      new Response(typeof body === "string" ? body : JSON.stringify(body), { status }),
    );
  const USAGE = {
    prompt_tokens: 2900,
    completion_tokens: 12,
    prompt_tokens_details: { cached_tokens: 1024, cache_write_tokens: 1800 },
  };

  async function failedCall(): Promise<OpenAIError> {
    const error = await callOpenAIChat("secret prompt").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(OpenAIError);
    return error as OpenAIError;
  }

  beforeEach(() => {
    mockFetch.mockReset();
    vi.stubGlobal("fetch", mockFetch);
    vi.stubEnv("OPENAI_API_KEY", "test-key");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("returns the answer with its usage and duration", async () => {
    reply({ model: "gpt-6-luna-2026-11-01", choices: [{ message: { content: "{}" } }], usage: USAGE });

    expect(await callOpenAIChat("hi")).toEqual({
      content: "{}",
      model: "gpt-6-luna",
      usage: {
        promptTokens: 2900,
        cachedTokens: 1024,
        cacheWriteTokens: 1800,
        completionTokens: 12,
      },
      durationMs: expect.any(Number),
    });
    expect(JSON.parse(mockFetch.mock.calls[0][1].body)).toEqual({
      model: "gpt-6-luna",
      messages: [{ role: "user", content: "hi" }],
      reasoning_effort: "none",
      max_completion_tokens: 500,
      temperature: 0.65,
    });
  });

  it("sends photos with reasoning off and no randomness", async () => {
    reply({ choices: [{ message: { content: "{}" } }] });
    await callOpenAIOdometerVision("aGVsbG8=");

    const body = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(body).toEqual({
      model: "gpt-6-luna",
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: expect.stringContaining("odometer reader") },
            { type: "image_url", image_url: { url: "data:image/jpeg;base64,aGVsbG8=" } },
          ],
        },
      ],
      reasoning_effort: "none",
      max_completion_tokens: 300,
      temperature: 0,
    });
  });

  it("returns null usage when OpenAI leaves it out", async () => {
    reply({ choices: [{ message: { content: "{}" } }] });
    expect((await callOpenAIChat("hi")).usage).toBeNull();
  });

  it("reports an HTTP error by status and code, without its message", async () => {
    reply({ error: { code: "insufficient_quota", message: "secret body" } }, 429);
    const error = await failedCall();
    expect(error.message).toBe("OpenAI API error 429 (insufficient_quota)");
    expect(error.call).toMatchObject({ httpStatus: 429, usage: null });
    expect(JSON.stringify(error)).not.toContain("secret");
  });

  it.each([{ error: { code: "Secret body text" } }, { error: { code: 5 } }, "<html>secret</html>"])(
    "leaves out an error code that could be free text: %j",
    async (body) => {
      reply(body, 500);
      expect((await failedCall()).message).toBe("OpenAI API error 500");
    },
  );

  it("reports a network error without its details", async () => {
    mockFetch.mockRejectedValue(new TypeError("fetch failed for secret"));
    const error = await failedCall();
    expect(error.message).toBe("OpenAI request failed: TypeError");
    expect(error.call.httpStatus).toBeNull();
  });

  it.each(["secret, not JSON", "null"])("rejects the body %j", async (body) => {
    reply(body);
    const error = await failedCall();
    expect(error.message).toBe("OpenAI returned a response that isn't JSON");
    expect(error.call.httpStatus).toBe(200);
  });

  it("keeps the usage of an empty answer, which is still billed", async () => {
    reply({ choices: [{ message: { content: null } }], usage: USAGE });
    const error = await failedCall();
    expect(error.message).toBe("OpenAI returned an empty response");
    expect(error.call.usage).toMatchObject({ promptTokens: 2900 });
  });

  it("sends nothing, and isn't an OpenAIError, when the key is missing", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    const error = await callOpenAIChat("hi").catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(OpenAIError);
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
