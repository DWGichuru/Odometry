import { parseCaptureOpened, parseCaptureRetaken } from "@/lib/events/browser-events";
import type { AppEventName, EventProps } from "@/lib/events/catalogue";

export type AppEvent = {
  [N in AppEventName]: { name: N; props: EventProps[N] };
}[AppEventName];

/** Checks an untrusted request body. Returns null unless it is an event the iOS app may send. */
export function parseAppEvent({ name, props }: Record<string, unknown>): AppEvent | null {
  switch (name) {
    case "app_opened":
      return { name, props: {} };
    case "capture_opened": {
      const opened = parseCaptureOpened(props);
      return opened && { name, props: opened };
    }
    case "capture_retaken": {
      const retaken = parseCaptureRetaken(props);
      return retaken && { name, props: retaken };
    }
    default:
      return null;
  }
}
