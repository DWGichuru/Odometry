# Feature: Revenue tab

**From build-plan:** feature 22d
**Status:** complete

## Goal

Rebuild `/admin/revenue` to match its mockup, on the 30-day, 90-day, or all-time period
from 22c, and add the figures moved here from 21b-3: churn, recovery from failed payments,
drivers who turned off renewal, and past MRR. Subscription history only started on
December 18, 2026, so most trends will say there is no earlier data yet. That is the
intended result, not a gap to fill with estimates.

## Design reference

- `prototypes/admin-revenue.html` - the target for this page
- `prototypes/admin-states.html` - "Subscribers gained and lost" falling below zero (a bad
  month), its empty box ("No subscribers yet"), and the loading and failed cards
- `prototypes/admin.js` - chart selection and readout behavior, as in 22c
- `prototypes/theme.css` - the gauge, split bar, loss color, and chart rules. Colors are
  already in `app/globals.css` (`--loss`, `--gauge-track` included), so there is no token step.

The mockup has no churn card. Build "Churn and recovery" from the existing parts: the card
head, the facts list, and the table style of "Paying now, by provider".

## In scope

- Period control in the heading, and the chosen period kept when moving between the Usage
  and Revenue tabs (deferred here from 22c)
- Four stat cards: Estimated MRR, Paying drivers, Payers kept, Active trials
- "Estimated MRR by month" chart, by provider, from daily snapshots (past MRR)
- "Trial to paid" gauge, on the period, with a comparison
- "Subscribers gained and lost" chart with bars below zero
- "Everyone who subscribed" split bar, legend rows, and "Paying now, by provider" table
- "Accounts by subscription" meters and lifetime-free slots
- "Churn and recovery" card: monthly churn by reason, failed payments recovered, and
  drivers who turned renewal off
- Empty, loading, and failed states for every card, using the 22b parts

## Out of scope

- Real Stripe or Apple revenue, refunds, fees, or net income (23b, 23d). Every money figure
  here stays "payers x $3.99", as the description line says.
- Any schema change, new counter, or change to the daily job
- Reconstructing history from before December 18, 2026 (21b-2 was skipped: no payers then)
- The Overview tab and removing `AdminStat` and `WeeklyBarChart` (22e)
- Carrying the period to Drivers, which has its own compared-with control

## Build loop

Build one step at a time. Show the diff, prove the done-when, and wait for approval
before the next step. Checkpoint commits are optional.

## Build steps

- [x] **Step 1 - Current-state logic** - add `lib/admin-revenue.ts` with pure functions over
  today's `Subscription` rows: trial to paid for a period with its comparison in points,
  the "Everyone who subscribed" breakdown, the accounts-by-subscription shares, and the
  provider table. Add `pointChange` to `lib/admin-compare.ts`. *Done when:* tests cover
  every row of the trial-to-paid table below, a trial ending exactly on the window edge,
  lifetime and Sandbox accounts left out, Stripe `trialing` counted as a trial, shares that
  round below 1% ("under 1%"), and no rows at all.
- [x] **Step 2 - History logic** - pure functions for the snapshot and event figures:
  payers on a past day from `paying_by_provider`, the Estimated MRR and Paying drivers
  comparisons, Payers kept from `SubscriptionEvent` rows, and drivers with renewal off.
  *Done when:* tests cover every row of the stat-card table below, a day before
  `SUBSCRIPTION_HISTORY_START`, a missing snapshot day, a driver who canceled and
  resubscribed, a late event (`applied: false`) being ignored, and renewal turned off then
  on again.
- [x] **Step 3 - Loaders, period control, and stat cards** - add
  `lib/services/admin-revenue.ts` (cached loaders, below), the period control in the
  heading, the four stat cards, and period links on the tabs. Remove the old Estimated MRR,
  Paying drivers, Active trials, and Trials ending soon tiles; the rest stay until Steps 6
  and 7 replace them. *Done when:* the row matches the mockup in both themes for each period;
  `?period=90` survives a reload; moving from Revenue to Usage and back keeps the period;
  an unknown value shows 30 days; Estimated MRR and Paying drivers equal the old tiles; and
  a signed-in non-admin gets a 404 status on `/admin/revenue?period=90`.
- [x] **Step 4 - Chart logic** - extend `lib/admin-chart.ts`: `axisTicks` with a negative
  minimum, dollar axis labels, monthly MRR columns from snapshots, and monthly
  gained-and-lost columns from counters. *Done when:* tests cover axis ranges of 0 to 0,
  -1 to 1, the mockup's -40 to 206 (ticks -50 to 250), only losses, and dollar labels
  ("$500", "$1.5K"); MRR months with no snapshot; the 12-month cap; the first month of
  history; and the month in progress taking today's live payer count.
- [x] **Step 5 - Chart below zero and money** - extend `BarChart` with a below-zero series,
  the `loss` color, a money axis and readout, and a missing-month note, then add
  "Estimated MRR by month". *Done when:* it matches the mockup in both themes; the readout
  and table show Stripe, App Store, and Total in dollars; a month without a snapshot shows
  no bar and "No snapshot" in the readout and table; with one column (today) the chart
  still selects it; and the Usage chart looks unchanged.
- [x] **Step 6 - Trial to paid and Subscribers gained and lost** - the gauge card and the
  below-zero chart. *Done when:* both match the mockup (and the "bad month" in
  `admin-states.html` for a falling month); the gauge and its facts change with the period
  and the chart doesn't; Net shows a sign ("+22", "-49", "0"); all time matches the old
  Trial-to-paid tile, which is removed; and each shows its empty box with no data.
- [x] **Step 7 - Everyone who subscribed and Accounts by subscription** - the split bar,
  legend rows, Stripe past-due link, note, and provider table, then the meters and
  lifetime-free slots. Remove the old "Subscriptions" heading and grid. *Done when:* every
  count matches the old tiles; the meters add up to the account total; the Stripe link
  opens in a new tab; and both cards work at 320 px with the table scrolling inside the card.
- [x] **Step 8 - Churn and recovery** - logic and tests for the monthly rows, then the card.
  *Done when:* tests cover a month with no starting snapshot, a month with no ends, every
  end reason including `account_deleted`, and recovery with no failed payments; the card
  shows the facts and table below in both themes and at 320 px; and with no subscribers
  it shows its empty box.

## Files / areas

- `app/admin/revenue/page.tsx`
- `lib/admin-revenue.ts` and tests (new), `lib/admin-churn.ts` and tests (new, Step 8)
- `lib/admin-chart.ts`, `lib/admin-compare.ts`, and their tests
- `lib/services/admin-revenue.ts` (new); `lib/services/admin-subscriptions.ts` reused
- `components/admin/`: `RevenueStats.tsx`, `MrrByMonthCard.tsx`, `TrialToPaidCard.tsx`,
  `GainedLostCard.tsx`, `SubscribersCard.tsx`, `AccountsBySubscriptionCard.tsx`,
  `ChurnCard.tsx`, `Gauge.tsx`, `SplitBar.tsx` (new); `BarChart.tsx`, `AdminTabs.tsx`,
  `StatRow.tsx`, `StatCard.tsx`, `MeterRow.tsx`, `Facts.tsx`, `AdminCard.tsx`,
  `PeriodControl.tsx`, `PeriodTag.tsx`

## Data / contracts

No schema change. Every figure leaves out internal, lifetime-free, and Apple Sandbox
accounts, as 20c and 21b-1 do, except the lifetime-free rows that say otherwise.

### Sources

| Source | Read by | Survives account deletion |
| --- | --- | --- |
| Today's `Subscription` rows (`subscriptionState`) | Stat cards (now), Trial to paid, Everyone who subscribed, Accounts by subscription | No |
| `DailyMetric` snapshots `paying_by_provider`, `accounts_by_state` | MRR and Paying comparisons, MRR by month, churn's starting payers | Yes |
| `DailyMetric` counters `subscriptions_started`, `_ended`, `_ended_by_reason`, `_past_due`, `_recovered` | Gained and lost, Churn and recovery | Yes |
| `SubscriptionEvent` rows | Payers kept, renewal off | No |

`SUBSCRIPTION_HISTORY_START` is a constant in `lib/admin-revenue.ts`: the UTC day 21b-1
reached production. Default `2026-12-18`; confirm before Step 2. A figure that needs a day
before it shows "No earlier data", never zero.

### Stat cards

| Card | Value | Period line | Comparison |
| --- | --- | --- | --- |
| Estimated MRR | Paying now x $3.99 | "Now, 512 payers x $3.99" | Snapshot payers 30 or 90 days ago x $3.99 |
| Paying drivers | Paying now | "Now" | Snapshot payers 30 or 90 days ago |
| Payers kept | Of drivers paying N days ago, the share still subscribed now (paying or past due) | Tag: "Paying 30 days ago", "Paying 90 days ago", "All subscribers" | Same rate for drivers paying 2N days ago, measured N days ago, in points |
| Active trials | Trials now | "Now" | None; foot "141 end within 7 days" |

| Case | Pill | Foot |
| --- | --- | --- |
| Earlier value exists and differs | "31%" or "1 point", up or down | "$1,560.09 30 days ago", "84% in the 30 days before" |
| Rounds to no change | "No change" | as above |
| Earlier day before history start, or no snapshot that day | "No earlier data" | "Snapshots start Dec 18, 2026" (or "History starts ...") |
| Earlier value is 0 (MRR, Paying) | None | "$0.00 30 days ago" |
| No payers N days ago (Payers kept) | None | Value "None"; foot "No payers 30 days ago" |
| Payers N days ago, none 2N days ago (Payers kept) | None | "78 of 124 haven't canceled", "No payers 90 days earlier" |
| All time | None | MRR and Paying: "218 Stripe, 294 App Store"; Payers kept: "536 of 663 haven't canceled" |

- The foot says "30 days ago" or "90 days ago", not the mockup's "a month ago", to match the
  period labels.
- "Paying N days ago" uses events: a subscription was paying at a moment if its latest
  applied event at or before it has `toStatus` `active`. Payers kept leaves out deleted
  accounts, because their events are deleted with them; the Churn card counts them.
- A snapshot "on a day" is that UTC day's row. Payers in a snapshot are
  `paying_by_provider` STRIPE plus APPLE.

### Trial to paid (period-tagged)

Trials whose `freeTrialEndsAt` falls in the period; "subscribed at some point" means the
account has a provider (state `paying`, `pastDue`, or `canceled`). All time is every
trial that has ended, matching today's tile.

| Case | Gauge | Comparison |
| --- | --- | --- |
| Trials ended in both windows | "39% subscribed" | "Up 3 points", "36% in the 30 days before" |
| None ended in the earlier window | as above | No pill, "No trials ended in the 30 days before" |
| None ended in the period | "None" in the muted style, track only | Facts show 0 |
| All time | as above | None |

### Charts

Additions to the 22c chart contract, all optional so Usage is unchanged:

```ts
interface ChartSeries { key: string; label: string; color: "series-1" | "series-2" | "series-3" | "bar-base" | "bar-strong" | "loss"; below?: boolean }
interface ChartColumn { label: string; short: string; values: Record<string, number>; partial: boolean; missing?: string }
interface BarChartProps { label: string; series: ChartSeries[]; columns: ChartColumn[]; showTotal: boolean; totalLabel?: string; unit?: "count" | "usd"; signedTotal?: boolean }
```

- `below` series draw down from zero, stacking downward in series order. Values stay
  positive. With `signedTotal`, the total subtracts them and shows a sign ("+90", "-49",
  "0"), labeled by `totalLabel` ("Net").
- `axisTicks(max, min = 0)`: one step from the 22c rules, chosen for `max - min` over five
  steps, ticks from the multiple of the step at or below `min` to the one at or above
  `max`. Labels below zero show the absolute value, as in the mockup. The zero line is the
  strong one.
- `unit: "usd"` formats the axis as "$500", "$1.5K" and the readout and table as "$1,707.72".
- `missing` replaces the readout values and table cells with its text, and draws no bar.

**Estimated MRR by month:** one column per UTC month from the first snapshot's month to
this month, at most 12. Each month uses its last snapshot's `paying_by_provider` x $3.99,
by provider; a month with no snapshot gets `missing: "No snapshot"`. This month is partial
and uses today's live counts, so it equals the Estimated MRR card. Note: "Payers on each
month's last daily snapshot x $3.99. This month uses today's count."

**Subscribers gained and lost:** columns from the first month with any subscription
counter to this month, at most 12. Subscribed is `subscriptions_started`, Canceled is
`subscriptions_ended` (both providers, `below`). A month with no rows is zero. Months are
when the event was processed, in UTC.

### Everyone who subscribed (all time, today's rows)

- Split bar and rows: Still paying (state `paying`, "218 Stripe, 294 App Store"),
  Canceled ("Not counting drivers who resubscribed"), Past due ("10 Stripe, 14 App Store.
  Last payment failed." with "Open in Stripe" to
  `https://dashboard.stripe.com/subscriptions?status=past_due`, new tab, shown only when a
  Stripe driver is past due). Shares of the subtitle total.
- Note: "605 are past their free month and 58 are still in it. Drivers who turned renewal
  off count as paying until their paid period ends."
- "Paying now, by provider" table: Provider, Paying, Share, Estimated MRR, and a Total row.
- Stripe subscriptions still `trialing` stay under Free trial, as 20c counts them.

### Accounts by subscription (now)

Meter rows in this order: Expired trial ("Never subscribed"), Free trial ("141 end within
7 days"), Paying, Canceled, Past due, Lifetime free ("Driver accounts only"), and Apple
test purchases (Sandbox) only when there are any. Shares of all real accounts with a
`Subscription` row, "under 1%" below 0.5%. Then "Lifetime-free slots used: 5 of 5,
Includes internal accounts".

### Churn and recovery (by month, UTC)

Facts first, then a table of the same months as the gained-and-lost chart, newest first.

- Facts: "Churn last full month" (or "No full month yet"), "Failed payments recovered"
  ("3 of 4 since Dec 18, 2026", or "No failed payments yet"), and "Renewal turned off"
  (drivers now `paying` whose latest renewal event is `RENEWAL_OFF`, "Still paying until
  their period ends").
- Table columns: Month, Payers at start, Ended, Driver canceled, Payment failed, Other
  (`refunded` + `other`), Deleted account, Churn, Failed payments, Recovered.
- Payers at start: `paying` + `pastDue` from `accounts_by_state` on the previous month's
  last day. Without that snapshot, the cell and Churn show "No snapshot".
- Churn: Ended / Payers at start, one decimal ("2.4%"); "-" when there were no payers.
- Recovered counts recoveries in the month, which can follow a failure from an earlier
  month, so there is no monthly recovery rate.
- Note: "Ended includes deleted accounts. Payers kept leaves them out."

### Loaders

`lib/services/admin-revenue.ts`, each wrapped in `cache()` and given the period string,
never a `Date`: `getRevenueRows()` (today's rows plus lifetime slots, reusing
`SUBSCRIPTION_ROW_SELECT`), `getSubscriptionSnapshots()` (the two snapshot metrics, last
13 months), `getSubscriptionCounters()` (the five counters, last 12 months), and
`getSubscriptionEvents()` (applied, non-Sandbox events of real, non-lifetime accounts, from
`SUBSCRIPTION_HISTORY_START`, with `subscriptionId`, `kind`, `toStatus`, `occurredAt`).

### Card states

One `CardBoundary` per card. The stat row loads as four skeletons and fails as one
full-width card.

| Card | Empty when | Empty box |
| --- | --- | --- |
| Estimated MRR by month | No snapshots | "No snapshots yet" / "Monthly MRR shows after the first daily snapshot." |
| Trial to paid | No trial has ended | Gauge "None", facts 0 |
| Subscribers gained and lost | No subscription counters | "No subscribers yet" / "Monthly bars appear here after the first driver subscribes." |
| Everyone who subscribed | No account has subscribed | "No subscribers yet" / "Payers and cancellations show here after the first driver subscribes." |
| Churn and recovery | No subscription counters | Same as gained and lost |

## Testing

- Vitest for everything in `lib/admin-revenue.ts`, `lib/admin-churn.ts`, the chart
  additions, and `pointChange`. Existing tests keep passing, including `axisTicks` with
  one argument.
- Before Step 3, save every figure on the old Revenue page and compare after Steps 3 and 7.
- Seed the development database with subscriptions, events, snapshots, and counters to
  see full cards and the falling month; screenshot both the seeded and the real (mostly
  empty) state.
- Check failed and loading states with a temporary throw or delay. Remove it before
  showing the diff.
- Screenshots beside the mockup in both themes at 1280, 900, 390, and 320 px, for each
  period, with no sideways page scroll.
- Run `npm test`, `npm run lint`, and `npx next build`.

## Notes for the AI

- **Protect production.** `.env` holds the production `DIRECT_URL`. Use the development
  database and confirm the host before starting the app or seeding. Never run
  `npm run build` locally, because it runs migrations.
- **Keep `prototypes/` when this part is completed.** 22e deletes it.
- Await `requireAdmin()` before any `Suspense`, and don't add a `loading.tsx`.
- `AdminTabs` is already a client component: read `period` with `useSearchParams` and add
  it to the Usage and Revenue links only when it isn't the default. 22e adds Overview.
- Reuse `subscriptionState`, `isSubscribed`, `PRO_PRICE_USD`, `LIFETIME_FREE_CAP`,
  `percentChange`, `utcMonthStart`, and `formatDay`. Don't add a second definition of
  "paying".
- Count starts and ends from `change` or the counters, never from `kind`, per 21b-1.
  Renewal off is the one figure that reads `kind`.
- Gauge arc, split widths, meter widths, and bar heights depend on data: set them with SVG
  attributes or a CSS variable, and use Tailwind for everything else.
- Server components by default; only `BarChart`, `AdminTabs`, and `FailedCard` are client
  components. The chart gets plain numbers and strings.
- Money is shown in USD with two decimals; the axis rounds.

## As built

Differences from the plan above, all on purpose:

- `mrrByMonth` and `gainedLostByMonth` live in `lib/admin-revenue.ts`, beside the snapshot
  and counter types they read. `lib/admin-chart.ts` holds only the shared month columns,
  the axis, and the gauge geometry.
- A missing snapshot after snapshots began reads "No snapshot on Nov 22, 2026"; "Snapshots
  start ..." is only for a day before the first snapshot.
- All-time Payers kept with no subscribers reads "Nobody has subscribed yet", as in
  `admin-states.html`.
- The Churn card's empty box says "Monthly churn shows here after the first driver
  subscribes." The table is not a chart, so "Monthly bars" didn't fit.
- "Failed payments recovered" counts since the oldest month shown ("5 of 9 since Aug
  2026"), not since the history start, so it stays right once the table drops old months.
- Churn can pass 100% in a month when drivers subscribe and cancel within it, because ended
  counts every end and the base is payers at the start.
- `getSubscriptionStats` in `lib/services/admin-subscriptions.ts` is no longer used. It was
  kept pending a decision, since Overview (22e) may reuse it.
