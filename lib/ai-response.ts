const CODE_FENCE = /^```(?:json)?\s*\n?([\s\S]*?)\n?```$/;

/** The JSON object in an AI response, with or without a code fence. Null if there isn't one. */
export function parseJsonObject(raw: string): Record<string, unknown> | null {
  const text = raw?.trim();
  if (!text) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(text.match(CODE_FENCE)?.[1].trim() ?? text);
  } catch {
    return null;
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  return parsed as Record<string, unknown>;
}
