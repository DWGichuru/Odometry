import type { AiUsage } from "@/lib/ai-usage";

const OPENAI_API_URL = "https://api.openai.com/v1/chat/completions";
const MODEL = "gpt-6-luna";

export interface OpenAIResult {
  content: string;
  model: string;
  /** Null if OpenAI didn't report it. */
  usage: AiUsage | null;
  durationMs: number;
}

interface FailedCall {
  model: string;
  durationMs: number;
  /** Null when there was no response. */
  httpStatus: number | null;
  /** Set when a response with no answer was still billed. */
  usage: AiUsage | null;
}

/** A request that was sent and failed. Never holds the response text, which can quote the input. */
export class OpenAIError extends Error {
  constructor(
    message: string,
    readonly call: FailedCall,
  ) {
    super(message);
    this.name = "OpenAIError";
  }
}

interface ChatResponse {
  choices?: { message?: { content?: string | null } }[];
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    prompt_tokens_details?: { cached_tokens?: number; cache_write_tokens?: number } | null;
  } | null;
  error?: { code?: unknown } | null;
}

function readUsage(usage: ChatResponse["usage"]): AiUsage | null {
  if (typeof usage?.prompt_tokens !== "number" || typeof usage.completion_tokens !== "number") {
    return null;
  }
  return {
    promptTokens: usage.prompt_tokens,
    cachedTokens: usage.prompt_tokens_details?.cached_tokens ?? 0,
    cacheWriteTokens: usage.prompt_tokens_details?.cache_write_tokens ?? 0,
    completionTokens: usage.completion_tokens,
  };
}

/** OpenAI's short code, such as "insufficient_quota". Anything else could be free text. */
function errorCode(body: ChatResponse | null): string {
  const code = body?.error?.code;
  return typeof code === "string" && /^[a-z0-9_]+$/.test(code) ? ` (${code})` : "";
}

async function sendChat(request: {
  messages: unknown[];
  max_completion_tokens: number;
  temperature: number;
}): Promise<OpenAIResult> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is not configured");
  }

  const startedAt = performance.now();
  let httpStatus: number | null = null;
  const elapsed = () => Math.round(performance.now() - startedAt);
  const failure = (message: string, usage: AiUsage | null = null) =>
    new OpenAIError(message, { model: MODEL, durationMs: elapsed(), httpStatus, usage });

  let response: Response;
  let text: string;
  try {
    response = await fetch(OPENAI_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      // Reasoning is on by default and would use up the output limit before the answer.
      body: JSON.stringify({ model: MODEL, reasoning_effort: "none", ...request }),
    });
    httpStatus = response.status;
    text = await response.text();
  } catch (err) {
    const name = err instanceof Error ? err.name : "unknown error";
    throw failure(`OpenAI request failed: ${name}`);
  }

  let data: ChatResponse | null = null;
  try {
    data = JSON.parse(text) as ChatResponse | null;
  } catch {
    // Handled below: an error page or a cut-off body isn't JSON.
  }

  if (!response.ok) throw failure(`OpenAI API error ${response.status}${errorCode(data)}`);
  if (!data) throw failure("OpenAI returned a response that isn't JSON");

  const usage = readUsage(data.usage);
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw failure("OpenAI returned an empty response", usage);

  return { content, model: MODEL, usage, durationMs: elapsed() };
}

function buildScreenshotExtractionPrompt(today: string): string {
  return `You are a shift data extractor. Extract the following fields from this rideshare earnings screenshot. Return ONLY a valid JSON object, no other text, no markdown, no explanation:

{
  "date": "YYYY-MM-DD",
  "platform": "UBER" | "LYFT" | "DOORDASH",
  "startTime": "HH:MM",
  "endTime": "HH:MM",
  "amountEarned": number,
  "tripsCompleted": integer,
  "endOdometer": number or null
}

Today's date is ${today}. Rideshare earnings screenshots often show a date with
no year (e.g. "Thu, Jun 26"). If the screenshot's date has no year, infer it
from today's date: use the current year, unless that would place the date in
the future, in which case use the previous year instead.

If a field is not visible in the screenshot, set it to null.`;
}

const ODOMETER_EXTRACTION_PROMPT = `You are an odometer reader. Read the odometer value from this car dashboard photo. Return ONLY a valid JSON object, no other text, no markdown, no explanation:

{
  "reading": number,
  "unit": "km" | "mi"
}

The reading is the main total-distance number, NOT the trip meter. If the photo is too blurry or you cannot see an odometer, return { "reading": null, "unit": null }.`;

export async function callOpenAIVision(
  imageBase64: string,
  prompt: string = buildScreenshotExtractionPrompt(
    new Date().toISOString().slice(0, 10),
  ),
): Promise<OpenAIResult> {
  return sendChat({
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: prompt },
          {
            type: "image_url",
            image_url: {
              url: `data:image/jpeg;base64,${imageBase64}`,
            },
          },
        ],
      },
    ],
    max_completion_tokens: 300,
    temperature: 0,
  });
}

export async function callOpenAIOdometerVision(imageBase64: string): Promise<OpenAIResult> {
  return callOpenAIVision(imageBase64, ODOMETER_EXTRACTION_PROMPT);
}

interface InsightShiftInput {
  date: string;
  weekday: string;
  startTime: string;
  endTime: string;
  durationHours: number;
  amountEarned: number;
  tripsCompleted: number;
  distanceKm: number;
  earnings: { platform: string; amountEarned: number; tripsCompleted: number }[];
}

function formatBreakdown(earnings: InsightShiftInput["earnings"]): string {
  return earnings
    .map((e) => `${e.platform} $${e.amountEarned.toFixed(2)}/${e.tripsCompleted} trips`)
    .join(" + ");
}

export function buildInsightsPrompt(
  shifts: InsightShiftInput[],
  driverName?: string,
): string {
  const rows = shifts
    .map(
      (s) =>
        `${s.date} | ${s.weekday} | ${s.startTime}-${s.endTime} | ${s.durationHours.toFixed(2)}h | $${s.amountEarned.toFixed(2)} | ${s.tripsCompleted} trips | ${s.distanceKm.toFixed(1)}km | ${formatBreakdown(s.earnings)}`,
    )
    .join("\n");

  const addressing = driverName
    ? `You're a coach talking directly to a gig driver named ${driverName}. Address them by name at least once.`
    : "You're a coach talking directly to a gig driver.";

  return `${addressing} Write to them in second person ("you"/"your"), in a warm, conversational tone, like a coach giving advice, not an analyst writing a report. Be honest and critical, not just encouraging: call out what's underperforming as directly as what's going well, so they get maximum value out of their own history instead of a pep talk. Here is every shift from their history, one per line, as "date | weekday | start-end | duration | earnings | trips | distance | per-platform breakdown":

${rows}

Earnings and trips are totals for the shift; the last column splits them by platform. When a shift lists more than one platform, those apps ran at the same time during that one stretch of driving, so its hours and distance belong to the whole shift and can't be divided between platforms. Compare platforms per trip, not per hour or per km, unless you are comparing shifts that each used only one platform.

Return ONLY a valid JSON object, no other text, no markdown, no explanation:

{
  "bestTimes": string,
  "idealShiftLength": string,
  "notWorking": string
}

- "bestTimes": which days and times of day earn them the most per hour. If earnings per hour show a clear upward or downward trend across the history, mention that trend here too.
- "idealShiftLength": the shift duration that tends to earn them the best per hour.
- "notWorking": patterns that are costing them money - for example a weekday or time slot that consistently underperforms, or (when they use more than one platform) a platform that earns meaningfully less per hour or per trip than another. Be specific and direct about what to stop or change, not just what to keep doing.

Each field must be 1-3 sentences of plain, specific advice grounded only in the data above, written directly to them - honest and critical where the data calls for it, encouraging where it's earned. Do not invent numbers not supported by the data.`;
}

export async function callOpenAIChat(prompt: string): Promise<OpenAIResult> {
  return sendChat({
    messages: [{ role: "user", content: prompt }],
    max_completion_tokens: 500,
    temperature: 0.65,
  });
}
