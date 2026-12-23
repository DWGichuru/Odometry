/** Every driver-facing page. A test checks this against `app/`. Admin pages are `other`. */
export const ROUTES = [
  "/",
  "/billing",
  "/capture",
  "/dashboard",
  "/export",
  "/forgot-password",
  "/import",
  "/privacy",
  "/profile",
  "/reset-password",
  "/review-shift",
  "/shifts",
  "/shifts/[id]/edit",
  "/shifts/new",
  "/sign-in",
  "/sign-up",
  "/trends",
  "/verify-email",
] as const;

export type RouteName = (typeof ROUTES)[number] | "other";

export function isRouteName(value: unknown): value is RouteName {
  return value === "other" || (ROUTES as readonly unknown[]).includes(value);
}

/** Replaces a path with its route name, so no ID or unknown path is ever recorded. */
export function toRoute(pathname: string): RouteName {
  if (/^\/shifts\/[^/]+\/edit$/.test(pathname)) return "/shifts/[id]/edit";
  return isRouteName(pathname) ? pathname : "other";
}
