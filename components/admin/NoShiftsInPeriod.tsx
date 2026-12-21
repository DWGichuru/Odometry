import { EmptyBox } from "@/components/admin/CardStates";
import type { Period } from "@/lib/admin-period";

export default function NoShiftsInPeriod({ period }: { period: Period }) {
  return period === "all" ? (
    <EmptyBox title="No shifts yet">No shifts logged yet.</EmptyBox>
  ) : (
    <EmptyBox title="No shifts in this period">Try a longer period.</EmptyBox>
  );
}
