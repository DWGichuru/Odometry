import PeriodTag from "@/components/admin/PeriodTag";
import SegmentLinks from "@/components/admin/SegmentLinks";
import { PERIOD_OPTIONS, type Period } from "@/lib/admin-period";

interface PeriodControlProps {
  path: string;
  selected: Period;
}

export default function PeriodControl({ path, selected }: PeriodControlProps) {
  return (
    <nav aria-label="Period" className="grid flex-none justify-items-end gap-2 max-[42.5em]:mt-4 max-[42.5em]:justify-items-start">
      <SegmentLinks
        segments={PERIOD_OPTIONS.map(({ period, label }) => ({
          href: `${path}?period=${period}`,
          label,
          current: period === selected,
        }))}
      />
      <p className="text-[13px] text-text-secondary">
        Sets comparisons and figures tagged <PeriodTag>like this</PeriodTag>
      </p>
    </nav>
  );
}
