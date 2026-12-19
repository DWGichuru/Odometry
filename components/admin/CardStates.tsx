import { CARD, CARD_TITLE } from "@/components/admin/AdminCard";

export function EmptyBox({ title, children }: { title: string; children: string }) {
  return (
    <div className="grid min-h-45 flex-1 place-content-center justify-items-center gap-1 rounded-md border border-dashed border-muted p-5 text-center text-sm">
      <strong className="font-semibold">{title}</strong>
      <p className="max-w-[34ch] text-[13px] text-muted">{children}</p>
    </div>
  );
}

interface CardSkeletonProps {
  title: string;
  /** Tailwind height of the placeholder, close to the loaded content's. */
  height: string;
}

export function CardSkeleton({ title, height }: CardSkeletonProps) {
  return (
    <section className={CARD} aria-busy="true">
      <h2 className={`mb-5 ${CARD_TITLE}`}>{title}</h2>
      <div className={`animate-pulse rounded-sm bg-surface-raised motion-reduce:animate-none ${height}`} />
      <span className="sr-only">Loading</span>
    </section>
  );
}
