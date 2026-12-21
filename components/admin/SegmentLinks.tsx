import Link from "next/link";

export interface Segment {
  href: string;
  label: string;
  current: boolean;
}

/** Pill-shaped choices that each load the page with a different URL parameter. */
export default function SegmentLinks({ segments }: { segments: Segment[] }) {
  return (
    <div className="flex flex-wrap rounded-[26px] bg-surface p-[3px] shadow-md">
      {segments.map(({ href, label, current }) => (
        <Link
          key={href}
          href={href}
          replace
          scroll={false}
          prefetch={false}
          aria-current={current ? "true" : undefined}
          className="grid min-h-11 place-items-center rounded-full px-4 text-[13px] font-medium text-text-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-[current]:bg-foreground aria-[current]:text-surface"
        >
          {label}
        </Link>
      ))}
    </div>
  );
}
