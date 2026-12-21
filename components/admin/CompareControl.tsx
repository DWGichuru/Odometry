import SegmentLinks from "@/components/admin/SegmentLinks";
import { COMPARE_OPTIONS, type CompareDays } from "@/lib/admin-compare";

interface CompareControlProps {
  path: string;
  selected: CompareDays;
}

export default function CompareControl({ path, selected }: CompareControlProps) {
  return (
    <nav aria-labelledby="compare-label" className="grid flex-none justify-items-end gap-1.5 max-[42.5em]:mt-4 max-[42.5em]:justify-items-start">
      <p id="compare-label" className="text-[13px] text-text-secondary">Compared with</p>
      <SegmentLinks
        segments={COMPARE_OPTIONS.map(({ days, label }) => ({
          href: `${path}?compare=${days}`,
          label,
          current: days === selected,
        }))}
      />
    </nav>
  );
}
