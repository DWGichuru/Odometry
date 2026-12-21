import { CardSkeleton } from "@/components/admin/CardStates";

export const STAT_ROW = "grid grid-cols-12 gap-4 max-[42.5em]:gap-3";

/** Spans for a row of four stat cards: the first and last go full width on phones. */
export const STAT_SPANS = [
  "col-span-3 max-[67.5em]:col-span-6 max-[42.5em]:col-span-12",
  "col-span-3 max-[67.5em]:col-span-6 max-[22em]:col-span-12",
  "col-span-3 max-[67.5em]:col-span-6 max-[22em]:col-span-12",
  "col-span-3 max-[67.5em]:col-span-6 max-[42.5em]:col-span-12",
] as const;

export function StatRowSkeleton({ titles }: { titles: readonly string[] }) {
  return (
    <div className={STAT_ROW}>
      {titles.map((title, i) => (
        <div key={title} className={`grid min-w-0 ${STAT_SPANS[i]}`}>
          <CardSkeleton title={title} height="h-21" />
        </div>
      ))}
    </div>
  );
}
