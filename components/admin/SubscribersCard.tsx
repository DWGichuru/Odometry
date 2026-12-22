import type { ReactNode } from "react";
import AdminCard from "@/components/admin/AdminCard";
import { EmptyBox } from "@/components/admin/CardStates";
import ScrollToHash from "@/components/admin/ScrollToHash";
import SplitBar from "@/components/admin/SplitBar";
import {
  formatShare,
  formatUsd,
  providerTable,
  STRIPE_PAST_DUE_URL,
  summarizeSubscribers,
  type ByProvider,
} from "@/lib/admin-revenue";
import { rate } from "@/lib/admin-growth";
import { getRevenueRows } from "@/lib/services/admin-revenue";
import { PRO_PRICE_USD } from "@/lib/subscription";

export const SUBSCRIBERS_TITLE = "Everyone who subscribed";

const HEAD = "pb-[11px] pl-4 text-right font-medium first:pl-0 first:text-left";
const CELL = "border-t border-border-light py-[11px] pl-4 text-right whitespace-nowrap";
const ROW_HEAD = "border-t border-border-light py-[11px] text-left font-medium";

const count = (value: number) => value.toLocaleString("en-US");
const verb = (value: number) => (value === 1 ? "is" : "are");
const split = ({ stripe, apple }: ByProvider) => `${count(stripe)} Stripe, ${count(apple)} App Store`;

interface LegendRowProps {
  /** A link target, such as "past-due". */
  id?: string;
  dot: string;
  label: string;
  detail: ReactNode;
  value: number;
  total: number;
}

function LegendRow({ id, dot, label, detail, value, total }: LegendRowProps) {
  return (
    <li id={id} className="flex scroll-mt-4 items-center gap-2.5 py-2.5 [&+&]:border-t [&+&]:border-border-light">
      <i className={`size-2.5 flex-none rounded-[3px] ${dot}`} />
      <span className="min-w-0">
        {label}
        <small className="block text-xs text-muted">{detail}</small>
      </span>
      <b className="ml-auto text-right font-semibold tabular-nums">
        {count(value)}
        <small className="block text-xs font-normal text-muted">{formatShare(rate(value, total))}</small>
      </b>
    </li>
  );
}

function ProviderTable({ paying }: { paying: ByProvider }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm tabular-nums">
        <thead>
          <tr className="text-[13px] text-muted">
            <th scope="col" className={HEAD}>Provider</th>
            <th scope="col" className={HEAD}>Paying</th>
            <th scope="col" className={HEAD}>Share</th>
            <th scope="col" className={HEAD}>Estimated MRR</th>
          </tr>
        </thead>
        <tbody>
          {providerTable(paying).map((row) => (
            <tr key={row.provider}>
              <th scope="row" className={ROW_HEAD}>{row.label}</th>
              <td className={CELL}>{count(row.paying)}</td>
              <td className={CELL}>{formatShare(row.share)}</td>
              <td className={CELL}>{formatUsd(row.mrrUsd)}</td>
            </tr>
          ))}
          <tr className="font-semibold">
            <th scope="row" className={ROW_HEAD}>Total</th>
            <td className={CELL}>{count(paying.total)}</td>
            <td className={CELL}>{paying.total > 0 ? "100%" : "0%"}</td>
            <td className={CELL}>{formatUsd(paying.total * PRO_PRICE_USD)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export default async function SubscribersCard() {
  const { rows } = await getRevenueRows();
  const subscribers = summarizeSubscribers(rows, new Date());
  const { total, paying, pastDue, canceled } = subscribers;
  const subtitle = `${count(total)} ${total === 1 ? "driver" : "drivers"}, all time`;

  if (total === 0) {
    return (
      <AdminCard title={SUBSCRIBERS_TITLE} icon="people">
        <EmptyBox title="No subscribers yet">
          Payers and cancellations show here after the first driver subscribes.
        </EmptyBox>
      </AdminCard>
    );
  }

  return (
    <AdminCard title={SUBSCRIBERS_TITLE} subtitle={subtitle} icon="people">
      <SplitBar
        parts={[
          { key: "paying", value: paying.total, fill: "bg-series-1" },
          { key: "canceled", value: canceled, fill: "bg-loss" },
          { key: "pastDue", value: pastDue.total, fill: "bg-neutral-fill" },
        ]}
      />
      <ul className="text-sm">
        <LegendRow dot="bg-series-1" label="Still paying" detail={split(paying)} value={paying.total} total={total} />
        <LegendRow
          dot="bg-loss"
          label="Canceled"
          detail="Not counting drivers who resubscribed"
          value={canceled}
          total={total}
        />
        <LegendRow
          id="past-due"
          dot="bg-neutral-fill"
          label="Past due"
          detail={
            <>
              {split(pastDue)}. Last payment failed.
              {pastDue.stripe > 0 && (
                <>
                  {" "}
                  <a
                    href={STRIPE_PAST_DUE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block py-[5px] font-medium whitespace-nowrap text-accent"
                  >
                    Open in Stripe
                  </a>
                </>
              )}
            </>
          }
          value={pastDue.total}
          total={total}
        />
      </ul>
      <ScrollToHash id="past-due" />
      <p className="max-w-[75ch] pt-3 text-[13px] text-muted">
        {count(subscribers.pastFreeMonth)} {verb(subscribers.pastFreeMonth)} past their free month and{" "}
        {count(subscribers.inFreeMonth)} {verb(subscribers.inFreeMonth)} still in it. Drivers who turned
        renewal off count as paying until their paid period ends.
      </p>
      <h3 className="mt-5 mb-3 text-[15px] font-semibold">Paying now, by provider</h3>
      <ProviderTable paying={paying} />
    </AdminCard>
  );
}
