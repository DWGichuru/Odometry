interface PeriodTagProps {
  children: string;
  /** On the highlighted card's accent background. */
  lead?: boolean;
  className?: string;
}

/** Marks a figure that changes with the period control. */
export default function PeriodTag({ children, lead = false, className = "" }: PeriodTagProps) {
  return (
    <span
      className={`inline-block self-start rounded-full px-[9px] py-0.5 text-xs font-medium ${
        lead ? "bg-black/18 text-accent-ink" : "bg-accent-muted text-tag-ink"
      } ${className}`}
    >
      {children}
    </span>
  );
}
