import Link from "next/link";
import AdminCard from "@/components/admin/AdminCard";
import AdminIcon, { type AdminIconName } from "@/components/admin/AdminIcon";
import { EmptyBox } from "@/components/admin/CardStates";
import { needsAttention, type AttentionItem } from "@/lib/admin-overview";
import type { Period } from "@/lib/admin-period";
import { summarizeSubscribers } from "@/lib/admin-revenue";
import { summarizeSubscriptions } from "@/lib/admin-subscriptions";
import { getActivationStats } from "@/lib/services/admin-activation";
import { getFeatureUseStats } from "@/lib/services/admin-feature-use";
import { getRevenueRows } from "@/lib/services/admin-revenue";

export const ATTENTION_TITLE = "Needs attention";

const ICONS: Record<AttentionItem["key"], AdminIconName> = {
  pastDue: "card",
  trials: "clock",
  unfinished: "flag",
  neverLogged: "personX",
};

export default async function NeedsAttentionCard({ period }: { period: Period }) {
  const [{ rows }, { sessions }, activation] = await Promise.all([
    getRevenueRows(),
    getFeatureUseStats(),
    getActivationStats(),
  ]);
  const now = new Date();
  const items = needsAttention(
    {
      pastDue: summarizeSubscribers(rows, now).pastDue,
      trialsEndingSoon: summarizeSubscriptions(rows, now).trialsEndingSoon,
      neverEnded: sessions.neverEnded,
      neverSaved: sessions.neverSaved,
      neverLogged: activation.neverLogged,
      accounts: activation.total,
    },
    period,
  );

  return (
    <AdminCard title={ATTENTION_TITLE} subtitle="Now" icon="list">
      {items.length === 0 ? (
        <EmptyBox title="Nothing needs attention">
          Past-due payments, trials ending soon, unfinished shifts, and accounts with no shifts show here.
        </EmptyBox>
      ) : (
        <ul className="grid gap-2">
          {items.map((item) => (
            <li key={item.key}>
              <Link
                href={item.href}
                className="flex items-center gap-3 rounded-full bg-surface-raised py-2.5 pr-3.5 pl-2.5 transition-colors hover:bg-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <span
                  className={`grid size-10 flex-none place-items-center rounded-full ${
                    item.warn ? "bg-warning-muted text-warning-text" : "bg-surface text-accent"
                  }`}
                >
                  <AdminIcon name={ICONS[item.key]} />
                </span>
                <span className="min-w-0">
                  <strong className="block leading-[1.3] font-semibold">{item.title}</strong>
                  <small className="text-[13px] text-muted">{item.detail}</small>
                </span>
                <AdminIcon name="chevron" className="ml-auto size-[18px] stroke-2 text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AdminCard>
  );
}
