import { formatDay } from "@/lib/admin-format";
import type { StripeSync, StripeSyncState } from "@/lib/admin-stripe";

export default function StripeSyncNote({
  state,
  sync,
}: {
  state: StripeSyncState;
  sync: StripeSync;
}) {
  return (
    <p className="text-[13px] text-muted">
      Updated {formatDay(sync.lastSuccessAt!)}
      {state === "out_of_date" && <span className="font-medium text-accent"> · Out of date</span>}
      {state === "out_of_date" && sync.lastError ? ` · ${sync.lastError}` : ""}
    </p>
  );
}
