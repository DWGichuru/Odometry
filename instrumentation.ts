import type { Instrumentation } from "next";

/** Next.js calls this for unhandled server errors in pages, server actions, and routes. */
export const onRequestError: Instrumentation.onRequestError = async (err, _request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const [{ routeContext }, { recordError }] = await Promise.all([
    import("@/lib/errors"),
    import("@/lib/services/errors"),
  ]);
  await recordError(routeContext(context.routeType, context.routePath), err);
};
