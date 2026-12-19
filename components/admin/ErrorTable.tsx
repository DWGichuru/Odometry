import type { ErrorType } from "@/lib/admin-errors";

function formatDay(day: Date): string {
  return day.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

export default function ErrorTable({ types }: { types: ErrorType[] }) {
  if (types.length === 0) {
    return <p className="text-[13px] text-muted">No errors recorded in the last 30 days.</p>;
  }

  return (
    <table className="w-full text-[13px]">
      <thead>
        <tr className="text-left text-xs text-muted">
          <th scope="col" className="pb-2 font-medium">What failed</th>
          <th scope="col" className="pb-2 pl-3 text-right font-medium">Count</th>
          <th scope="col" className="pb-2 pl-3 text-right font-medium whitespace-nowrap">Last seen</th>
        </tr>
      </thead>
      <tbody>
        {types.map(({ context, name, code, count, lastDay, isNew }) => (
          <tr key={`${context}|${name}|${code}`} className="border-t border-border align-top">
            <th scope="row" className="py-2 text-left font-medium wrap-anywhere">
              {context}
              <span className="block text-xs font-normal text-muted">
                {code ? `${name}, ${code}` : name}
              </span>
            </th>
            <td className="py-2 pl-3 text-right font-semibold tabular-nums">
              {count.toLocaleString("en-US")}
            </td>
            <td className="py-2 pl-3 text-right whitespace-nowrap tabular-nums">
              {formatDay(lastDay)}
              {isNew && <span className="block text-xs font-semibold">New</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
