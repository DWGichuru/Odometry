import { summarizeDriverTotals, type DriverTotals } from "@/lib/admin-totals";
import { getUsageShifts } from "@/lib/services/admin-usage";

export async function getDriverTotals(): Promise<DriverTotals> {
  return summarizeDriverTotals(await getUsageShifts());
}
