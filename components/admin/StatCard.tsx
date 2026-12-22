import AdminIcon, { type AdminIconName } from "@/components/admin/AdminIcon";
import PeriodTag from "@/components/admin/PeriodTag";
import type { Change, Comparison } from "@/lib/admin-compare";

const CHANGE_STYLES: Record<Change["direction"], string> = {
  up: "bg-success-muted text-success-text",
  down: "bg-danger-muted text-danger-text",
  flat: "bg-surface-raised text-text-secondary",
  none: "bg-surface-raised text-text-secondary",
};
const CHANGE_ICONS = { up: "arrowUp", down: "arrowDown", flat: "minus", none: null } as const;
const SPOKEN = { up: "Up ", down: "Down ", flat: "", none: "" };

export function ChangePill({ change, lead = false }: { change: Change; lead?: boolean }) {
  const icon = CHANGE_ICONS[change.direction];
  return (
    <span
      className={`inline-flex items-center gap-[3px] rounded-full px-[9px] py-1 text-xs leading-[1.2] font-semibold tracking-normal ${
        lead ? "bg-black/18 text-accent-ink" : CHANGE_STYLES[change.direction]
      }`}
    >
      {icon && <AdminIcon name={icon} className="size-3 stroke-[2.5]" />}
      <span className="sr-only">{SPOKEN[change.direction]}</span>
      {change.label}
    </span>
  );
}

interface StatCardProps {
  title: string;
  when: string;
  /** Shows `when` as a period tag, for a figure the period control changes. */
  tagged?: boolean;
  icon: AdminIconName;
  /** Null shows `emptyLabel`. */
  value: string | null;
  emptyLabel?: string;
  comparison: Comparison;
  /** A second line under the comparison. */
  note?: string;
  /** The one highlighted card in a row. */
  lead?: boolean;
  className: string;
}

export default function StatCard({
  title,
  when,
  tagged = false,
  icon,
  value,
  emptyLabel = "No data yet",
  comparison,
  note,
  lead = false,
  className,
}: StatCardProps) {
  const soft = lead ? "text-accent-ink-soft" : "text-muted";
  const size = lead
    ? "text-[40px] leading-none max-[22em]:text-[30px]"
    : "text-[30px] leading-[1.15] max-[42.5em]:text-[26px]";

  return (
    <section
      className={`flex min-w-0 flex-col rounded-card p-5 shadow-md max-[42.5em]:p-4 ${
        lead ? "bg-accent-fill text-accent-ink" : "bg-surface"
      } ${className}`}
    >
      <div className="mb-3 flex justify-between gap-2">
        <div>
          <h2 className={`text-sm leading-[1.3] font-medium ${lead ? soft : "text-text-secondary"}`}>{title}</h2>
          {tagged ? (
            <PeriodTag lead={lead} className="mt-[3px] -ml-0.5">{when}</PeriodTag>
          ) : (
            <p className={`text-[13px] ${soft}`}>{when}</p>
          )}
        </div>
        <span
          className={`grid size-10.5 flex-none place-items-center rounded-full max-[42.5em]:hidden ${
            lead ? "bg-accent-ink text-accent-fill" : "bg-surface-raised text-accent"
          }`}
        >
          <AdminIcon name={icon} />
        </span>
      </div>
      <p className={`flex flex-wrap items-center gap-x-2.5 gap-y-1 font-semibold tracking-[-0.035em] ${size}`}>
        {value ?? <span className={`text-[22px] tracking-[-0.02em] ${lead ? "" : "text-text-secondary"}`}>{emptyLabel}</span>}
        {comparison.change && <ChangePill change={comparison.change} lead={lead} />}
      </p>
      <p className={`mt-auto pt-2 text-[13px] ${soft}`}>
        {comparison.detail}
        {note && <span className="block">{note}</span>}
      </p>
    </section>
  );
}
