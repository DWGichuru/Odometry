import PeriodTag from "@/components/admin/PeriodTag";

export interface Fact {
  label: string;
  detail?: string;
  /** A period tag after the label, for a figure the period control changes. */
  tag?: string;
  /** Null shows "No data yet". */
  value: string | null;
}

export default function Facts({ facts }: { facts: Fact[] }) {
  return (
    <dl className="mt-auto pt-5 text-sm">
      {facts.map(({ label, detail, tag, value }) => (
        <div key={label} className="flex justify-between gap-4 border-t border-border-light py-2.5 last:pb-0">
          <dt className="text-text-secondary">
            {label}
            {tag && <PeriodTag className="ml-2">{tag}</PeriodTag>}
            {detail && <small className="block text-xs text-muted">{detail}</small>}
          </dt>
          <dd className="text-right font-semibold tabular-nums">
            {value ?? <span className="text-muted">No data yet</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
