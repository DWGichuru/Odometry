import Link from "next/link";
import { COMPARE_OPTIONS, type CompareDays } from "@/lib/admin-compare";

interface CompareControlProps {
  path: string;
  selected: CompareDays;
}

export default function CompareControl({ path, selected }: CompareControlProps) {
  return (
    <nav aria-labelledby="compare-label" className="grid flex-none justify-items-end gap-1.5 max-[42.5em]:mt-4 max-[42.5em]:justify-items-start">
      <p id="compare-label" className="text-[13px] text-text-secondary">Compared with</p>
      <div className="flex flex-wrap rounded-[26px] bg-surface p-[3px] shadow-md">
        {COMPARE_OPTIONS.map(({ days, label }) => (
          <Link
            key={days}
            href={`${path}?compare=${days}`}
            replace
            scroll={false}
            prefetch={false}
            aria-current={days === selected ? "true" : undefined}
            className="grid min-h-11 place-items-center rounded-full px-4 text-[13px] font-medium text-text-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-[current]:bg-foreground aria-[current]:text-surface"
          >
            {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
