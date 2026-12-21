import StatCard from "@/components/admin/StatCard";
import { STAT_ROW, STAT_SPANS, StatRowSkeleton } from "@/components/admin/StatRow";
import {
  compareShiftsLogged,
  inPeriod,
  perShiftDetail,
  periodTag,
  type Period,
} from "@/lib/admin-period";
import { summarizeDriverTotals } from "@/lib/admin-totals";
import { getUsageShifts } from "@/lib/services/admin-usage";
import { kmToMiles } from "@/lib/units";

const TITLES = ["Shifts logged", "Hours worked", "Trips completed", "Distance covered"] as const;

const whole = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 0 });
const noComparison = (detail: string) => ({ change: null, detail });

export function ShiftStatsSkeleton() {
  return <StatRowSkeleton titles={TITLES} />;
}

export default async function ShiftStats({ period }: { period: Period }) {
  const shifts = await getUsageShifts();
  const now = new Date();
  const totals = summarizeDriverTotals(inPeriod(shifts, now, period));
  const when = periodTag(period);
  const [shiftsTitle, hoursTitle, tripsTitle, distanceTitle] = TITLES;

  return (
    <div className={STAT_ROW}>
      <StatCard
        title={shiftsTitle}
        when={when}
        tagged
        icon="car"
        lead
        className={STAT_SPANS[0]}
        value={whole(totals.shifts)}
        comparison={compareShiftsLogged(
          shifts.map((shift) => shift.createdAt),
          now,
          period,
        )}
      />
      <StatCard
        title={hoursTitle}
        when={when}
        tagged
        icon="clock"
        className={STAT_SPANS[1]}
        value={whole(totals.hours)}
        comparison={noComparison(perShiftDetail(totals.hours, totals.shifts))}
      />
      <StatCard
        title={tripsTitle}
        when={when}
        tagged
        icon="flag"
        className={STAT_SPANS[2]}
        value={whole(totals.trips)}
        comparison={noComparison(perShiftDetail(totals.trips, totals.shifts))}
      />
      <StatCard
        title={distanceTitle}
        when={when}
        tagged
        icon="route"
        className={STAT_SPANS[3]}
        value={`${whole(totals.distanceKm)} km`}
        comparison={noComparison(`${whole(kmToMiles(totals.distanceKm))} miles`)}
      />
    </div>
  );
}
