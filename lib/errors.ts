/** Every context `alertOnFailure` accepts. Fixed strings, so driver data can't end up in one. */
export type AlertContext =
  | "AI usage record failed and was skipped"
  | "Apple notification"
  | "Apple notification for unknown user"
  | "Apple notification processing failed"
  | "Apple notification verification failed"
  | "Apple subscription took over a live Stripe subscription; cancel it in Stripe"
  | "Apple transaction already linked to another account"
  | "Apple transaction sync"
  | "Apple transaction sync failed"
  | "Apple transaction verification failed"
  | "CSV export failed"
  | "Daily AI totals failed"
  | "Daily count failed and was skipped"
  | "Daily snapshot failed"
  | "Usage record pruning failed"
  | "Deletion count failed and was skipped"
  | "Failed sending user email"
  | "Failed to cancel shift session"
  | "Failed to create shift"
  | "Failed to create shift from session"
  | "Failed to delete shift"
  | "Failed to discard shift session"
  | "Failed to end shift session"
  | "Failed to save trend insight"
  | "Failed to send password reset email"
  | "Failed to send verification email"
  | "Failed to start shift session"
  | "Failed to update profile"
  | "Failed to update profile preferences"
  | "Failed to update shift"
  | "Failed to update usage tracking"
  | "Odometer vision extraction failed"
  | "PDF export failed"
  | "Screenshot extraction failed"
  | "Stripe checkout session creation failed"
  | "Stripe customer deletion failed during account deletion"
  | "Stripe metrics failed"
  | "Stripe portal session creation failed"
  | "Stripe webhook processing failed"
  | "Subscription history failed and was skipped"
  | "Trend insights generation failed"
  | "Trend insights response failed to parse"
  | "User registration on Stripe failed"
  | "User registration on stripe failed";

type RouteType = "render" | "route" | "action" | "proxy";

export type ErrorContext = AlertContext | "Unhandled API error" | `${RouteType} /${string}`;

export interface ErrorLabel {
  name: string;
  /** Empty when the error has no safe code. */
  code: string;
}

const SAFE_LABEL = /^[A-Za-z0-9_.-]{1,64}$/;

function safeLabel(value: unknown): string | null {
  const text = typeof value === "number" ? String(value) : value;
  return typeof text === "string" && SAFE_LABEL.test(text) ? text : null;
}

/** Never reads the message, stack, or Prisma's `meta`, which can hold driver data. */
export function labelError(err: unknown): ErrorLabel {
  if (!(err instanceof Error)) return { name: "Unknown", code: "" };

  const { type, code, statusCode, call } = err as Error & {
    type?: unknown;
    code?: unknown;
    statusCode?: unknown;
    call?: { httpStatus?: unknown };
  };
  // Stripe leaves `name` as "Error" and puts the real one in `type`.
  const name = err.name === "Error" ? (safeLabel(type) ?? "Error") : safeLabel(err.name);
  return {
    name: name ?? "Unknown",
    code: safeLabel(code) ?? safeLabel(statusCode) ?? safeLabel(call?.httpStatus) ?? "",
  };
}

/** Pass Next.js's route pattern, never the requested URL, which can hold tokens. */
export function routeContext(routeType: RouteType, routePath: string): ErrorContext {
  const pattern = routePath
    .split("?")[0]
    .replace(/\/(page|route)$/, "")
    .replace(/^\/+/, "");
  return `${routeType} /${pattern}`;
}
