import type { ErrorType } from "@/lib/admin-errors";

function formatDay(day: Date): string {
  return day.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

const HEAD = "pb-[11px] pl-4 text-right font-medium whitespace-nowrap first:pl-0 first:text-left";
const CELL = "border-t border-border-light py-[11px] pl-4 text-right whitespace-nowrap";

export default function ErrorTable({ types }: { types: ErrorType[] }) {
  return (
    <table className="w-full text-sm tabular-nums">
      <thead>
        <tr className="text-[13px] text-muted">
          <th scope="col" className={HEAD}>What failed</th>
          <th scope="col" className={HEAD}>Count</th>
          <th scope="col" className={HEAD}>Last seen</th>
        </tr>
      </thead>
      <tbody>
        {types.map(({ context, name, code, count, lastDay, isNew }) => (
          <tr key={`${context}|${name}|${code}`} className="align-top">
            <th scope="row" className="border-t border-border-light py-[11px] text-left font-medium wrap-anywhere">
              {context}
              <small className="block text-xs font-normal text-muted">{code ? `${name}, ${code}` : name}</small>
            </th>
            <td className={`${CELL} font-semibold`}>{count.toLocaleString("en-US")}</td>
            <td className={CELL}>
              {formatDay(lastDay)}
              {isNew && <small className="block text-xs font-semibold">New</small>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
