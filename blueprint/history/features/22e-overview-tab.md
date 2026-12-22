# Feature: Overview tab

**From build-plan:** feature 22e
**Status:** complete

## Goal

Rebuild `/admin` (Overview) to match its mockup: four top figures, a sign-ups chart, a
"Needs attention" list, a compact Trial to paid card, and two monthly trend charts, all on
the 30-day, 90-day, or all-time period. Build it from the parts 22b to 22d made, remove the
last legacy admin components, and delete `prototypes/`, which closes feature 22.

## Design reference

- `prototypes/admin-overview.html` - the target for this page, at each period
- `prototypes/admin-states.html` - "A bad month" (falling sign-ups, flat retention), "Little
  or no data" (new app: "Too early", "No data yet", "First account on June 1"), the failed
  Paying drivers card, and the loading skeletons for Sign-ups and Needs attention
- `prototypes/admin.js` - chart selection and readout behavior, as in 22c
- `prototypes/theme.css` - `.todo` list, `.col i.in` (narrow bar inside the base bar),
  `.col i.pending` and `.key .pend` (dashed "too early" marker). Colors are already in
  `app/globals.css`, so there is no token step.

## In scope

- Period control in the heading; the Overview tab link carries the period like Usage and
  Revenue
- Four stat cards: New accounts, Week 4 retention, Paying drivers, Payers kept
- "Sign-ups" chart: by week (last 5 or 13 weeks) or by month (all time), with "First shift
  within 7 days" drawn inside each bar, a "too early" marker, and a Share column
- "Needs attention" list linking to the Revenue, Usage, and Drivers cards it summarizes
- Compact "Trial to paid" card (stat style, not the gauge)
- "Week 4 retention" by sign-up month chart
- "Subscribers gained and lost", reusing the Revenue card as is
- Empty, loading, and failed states for every card, using the 22b parts
- Removing `AdminStat`, `WeeklyBarChart`, `weeklySignUps`, the `weekly` field of
  `getGrowthStats`, and `getSubscriptionStats` once nothing uses them
- Deleting `prototypes/` as the last step

## Out of scope

- Any schema change, new counter, or change to the daily job
- Real Stripe or Apple revenue (23b, 23d); money stays "payers x $3.99"
- Vendor links (23a) and product events (24)
- Changing the Drivers, Revenue, or Usage cards beyond the two anchors in Step 6
- Counting deleted accounts in sign-up or retention figures (no stored history for them)

## Build loop

Build one step at a time. Show the diff, prove the done-when, and wait for approval
before the next step. Checkpoint commits are optional.

## Build steps

- [x] **Step 1 - Top-figure logic** - add `lib/admin-overview.ts` with pure functions for
  New accounts (period count and comparison), Week 4 retention (latest cohort, its
  comparison, and all time), and the Needs-attention items. *Done when:* tests cover every
  row of the New accounts and Week 4 retention tables below; a period that starts before
  the first account; a cohort with sign-ups but none old enough; the latest cohort's figure
  equal to `retentionByCohort`'s week-4 cell for the same month; Needs-attention items with
  zero counts left out, singular wording ("1 payment past due"), and an all-zero list.
- [x] **Step 2 - Overview chart logic** - pure functions for the sign-up columns (weeks for
  30 and 90, months for all time) with first-shift counts, pending columns, and Share, and
  for the week-4 retention columns by sign-up month. *Done when:* tests cover the week and
  month edges in UTC (a sign-up at Monday 00:00 and at the last millisecond of a month), a
  week exactly 7 days old (counted) and one a millisecond younger (pending), a first shift
  logged at exactly 7 days (counted), a column with no sign-ups (Share "-"), the 12-month
  cap, a month with no sign-ups in the retention chart (`missing: "No sign-ups"`), and the
  current month left out of the retention chart when none of its accounts are old enough.
- [x] **Step 3 - Loader, period control, and stat cards** - add
  `lib/services/admin-overview.ts` (below), the period control in the heading, the period
  on the Overview tab link, and the four stat cards. Remove the old "Total accounts" and
  "New this week" tiles; the weekly chart stays until Step 5. *Done when:* the row matches
  the mockup in both themes for each period; `?period=90` survives a reload and moving
  Overview -> Revenue -> Overview keeps it; Paying drivers and Payers kept equal the Revenue
  tab's cards for the same period; Week 4 retention all time equals the sum of the Drivers
  heat table's week-4 cells; and a signed-in non-admin gets a 404 status on `/admin?period=90`.
- [x] **Step 4 - Chart additions** - extend `BarChart` with an `inside` series (the narrow
  bar drawn in front of the one before it), `pending` cells ("Too early", dashed marker,
  no bar), extra text columns (Share, Accounts) in the readout and table, and a
  `partialLabel` for the hatched key entry. *Done when:* a temporary test card on Overview
  shows each addition in both themes and at 320 px; the slider's `aria-valuetext` reads
  "Week of Dec 7: Sign-ups 207, First shift within 7 days Too early, Share Too early"; and
  the Usage and Revenue charts look unchanged (screenshots before and after). Remove the
  test card before showing the diff.
- [x] **Step 5 - Sign-ups card** - the card with its period tag ("By week, last 5 weeks",
  "By week, last 13 weeks", "By month since June" or "By month, last 12 months"), key, and
  note. Remove `WeeklyBarChart` from the page. *Done when:* it matches the mockup at each
  period in both themes; the last 4 weeks' sign-ups match the old weekly chart's last 4
  bars (saved before this step); and with no accounts it shows its empty box.
- [x] **Step 6 - Needs attention and Trial to paid** - the stacked right column: the list,
  with `id="past-due"` on Revenue's Past due row and `id="trials"` on its Free trial meter
  row, then the compact Trial to paid card. *Done when:* each link lands on its card
  (`/admin/revenue#past-due`, `/admin/revenue#trials`, `/admin/usage#unfinished`,
  `/admin/drivers#never-logged`); every count equals the card it links to; with nothing to
  show the empty box appears; Trial to paid equals the Revenue gauge for each period; and
  the column works at 320 px.
- [x] **Step 7 - Monthly trends** - add a `percent` unit to `BarChart` ("37%", axis "60%"),
  then the "Week 4 retention" by sign-up month card and the reused "Subscribers gained and
  lost" card side by side. *Done when:* both match the mockup in both themes; each month's
  rate and "31 of 84" equal the Drivers heat table's week-4 cells; the partial month says
  "(so far)" and its key reads "Some accounts still too new"; and both show their empty
  boxes with no data.
- [x] **Step 8 - Cleanup and prototypes** - delete `AdminStat`, `WeeklyBarChart`,
  `weeklySignUps` and its tests, the `weekly` field of `getGrowthStats` (Drivers still uses
  the rest), and `getSubscriptionStats`; take the final mockup comparison screenshots, then
  delete `prototypes/` and the stale `prototypes/dashboard-v2.html` mention in the
  `lib/mock-data.ts` comment. *Done when:* the full page matches the mockup at 1280, 900,
  390, and 320 px in both themes (taken before the delete); `grep` finds no use of the
  removed names; `grep -r prototypes` in `app/`, `components/`, and `lib/` finds nothing;
  and tests, lint, and `npx next build` pass.

## Files / areas

- `app/admin/page.tsx`
- `lib/admin-overview.ts` and tests (new), `lib/admin-growth.ts` and tests
- `lib/services/admin-overview.ts` (new), `lib/services/admin-growth.ts`,
  `lib/services/admin-subscriptions.ts`
- `components/admin/`: `OverviewStats.tsx`, `SignUpsCard.tsx`, `NeedsAttentionCard.tsx`,
  `TrialToPaidStat.tsx`, `RetentionByMonthCard.tsx` (new); `BarChart.tsx`, `AdminTabs.tsx`,
  `SubscribersCard.tsx`, `AccountsBySubscriptionCard.tsx` (anchors); `AdminStat.tsx`,
  `WeeklyBarChart.tsx` (deleted)
- `prototypes/` (deleted in Step 8)

## Data / contracts

No schema change. Every figure leaves out internal accounts, as 20a to 22d do; the
subscription figures also leave out lifetime-free and Apple Sandbox accounts. Deleted
accounts are gone, so past sign-up and retention figures can shrink (the existing note).

### Stat cards

**New accounts** (lead card, tagged with the period):

| Case | Value | Pill | Foot |
| --- | --- | --- | --- |
| 30 or 90, earlier window has accounts | Accounts created in the period | `percentChange` ("46%", "No change") | "543 in the 30 days before" |
| Earlier window starts before the first account | as above | "No earlier data" | "First account on June 1" |
| Earlier window has 0 accounts, but after the first | as above | None | "0 in the 30 days before" |
| All time | All accounts | None | "Since launch on June 1" (first account's UTC day) |
| No accounts | "0" | None | "No accounts yet" |

**Week 4 retention** (tagged): week 4 is days 28 to 34 after sign-up, and an account counts
once it is 35 days old, exactly as `retentionByCohort` and the Drivers heat table do.

| Case | Tag | Value | Pill | Foot |
| --- | --- | --- | --- | --- |
| 30 or 90 | "November sign-ups", plus " so far" while some of that month's accounts are under 35 days | Latest cohort with any account old enough | `pointChange` against the cohort 1 month (30) or 3 months (90) earlier | "126 of 243 old enough to count" / "49% for October sign-ups" |
| Earlier cohort has no account old enough, or none at all | as above | as above | None | "126 of 243 ..." / "No sign-ups in August" |
| All time | "All sign-ups old enough" | Retained / eligible over every account | None | "734 of 1,584 accounts" |
| Accounts, none old enough yet | "June sign-ups" | "Too early" (muted) | None | "First result on July 6" (first account + 35 days) |
| No accounts | period tag | "No data yet" | None | "No accounts yet" |

"Latest cohort" uses UTC months, and its tag says the cohort, not the period: both 30 and
90 show the same cohort and differ only in what they compare with (as in the mockup).

**Paying drivers** ("Now"): value and comparison from `comparePayers(..., "count")`, so it
always equals Revenue's card. Second foot line: "$2,042.88 estimated MRR", or "6 drivers
are in their free month" when nobody pays. The foot says "30 days ago", not the mockup's
"a month ago", as 22d decided.

**Payers kept**: the Revenue card exactly (`payersKept`, `payersKeptAllTime`, same tags).

### Sign-ups chart

| Period | Columns | Tag |
| --- | --- | --- |
| 30 | 5 UTC weeks (Monday start), the current one partial | "By week, last 5 weeks" |
| 90 | 13 UTC weeks | "By week, last 13 weeks" |
| All time | UTC months from the first account's month, at most 12 (`monthColumns`) | "By month since June", or "By month, last 12 months" when capped |

- Series: Sign-ups (`bar-base`), First shift within 7 days (`bar-strong`, `inside`):
  accounts in the column whose first shift was logged (`createdAt`, not the shift date)
  at most 7 days after sign-up, matching `summarizeActivation`.
- A column is pending for first shift when its end plus 7 days is after now (some account
  in it can still log a first shift in time). Pending cells read "Too early" in the readout
  and table, and Share reads "Too early" too.
- Share: first shift / sign-ups, whole percent; "-" with no sign-ups.
- Labels: weeks "Week of Nov 16" / axis "Nov 16"; months "Nov 2026" / "Nov".
- Key: Sign-ups, First shift within 7 days, "First shift: too early to count" (only when a
  column is pending), "Still in progress" (partial).
- Note: "The newest accounts have no first-shift figure until they are 7 days old. Deleted
  accounts are gone, so past figures can shrink."

Chart contract additions, all optional so the Usage and Revenue charts are unchanged:

```ts
interface ChartSeries { /* as 22d */ inside?: boolean }
interface ChartColumn { /* as 22d */ pending?: string[]; text?: Record<string, string> }
interface BarChartProps {
  /* as 22d */
  unit?: "count" | "usd" | "percent";
  /** Text-only columns after the series, such as Share or Accounts. */
  extra?: { key: string; label: string }[];
  /** The hatched key entry, "Month in progress" by default. */
  partialLabel?: string;
}
```

- An `inside` series is drawn from zero in front of the series before it, narrower, and is
  not added to the stack height or the total.
- `pending` lists series keys with no figure yet; `text` holds the `extra` values. A pending
  column's `extra` cells read "Too early".
- `percent` values are 0 to 1; the axis uses `axisTicks` on whole percents.

### Week 4 retention chart

- Columns: UTC months from the first sign-up month (within the last 12) to the newest month
  with any account old enough. A month with no sign-ups gets `missing: "No sign-ups"`.
- One series, "Logged a shift in week 4" (`series-1`), `unit: "percent"`; extra column
  Accounts ("31 of 84", retained of eligible). Labels "Oct 2026 sign-ups" / "Oct".
- Partial when some of the month's accounts are not yet 35 days old;
  `partialLabel: "Some accounts still too new"`.
- Note: "Week 4 is days 28 to 34 after signing up. December accounts are too new to
  measure." (the second sentence names the newest month left out, only when one is).

### Needs attention ("Now")

In this order; an item with a zero count is left out.

| Item | Text | Detail | Link |
| --- | --- | --- | --- |
| Past due (warning style) | "24 payments past due" | "10 Stripe, 14 App Store" | `/admin/revenue#past-due` |
| Trials ending | "141 trials end within 7 days" | "In their free month" | `/admin/revenue#trials` |
| Unfinished shifts | "26 unfinished shifts" | "17 never ended, 9 never saved" | `/admin/usage#unfinished` |
| Never logged | "744 accounts never logged a shift" | "30% of all accounts" | `/admin/drivers#never-logged` |

- Counts come from the same functions as the linked cards: `summarizeSubscribers` (past
  due by provider), `summarizeSubscriptions` (`trialsEndingSoon`), `getFeatureUseStats`
  (sessions), and `getActivationStats` (`neverLogged`, `total`).
- Trial detail is "In their free month", not the mockup's "Not subscribed yet": Stripe
  `trialing` drivers count as trials (20c) and have already subscribed.
- Links keep the current period on Revenue and Usage.
- Empty box: "Nothing needs attention" / "Past-due payments, trials ending soon,
  unfinished shifts, and accounts with no shifts show here."

### Trial to paid (compact)

`trialToPaid` for the period, shown as a stat: tag "Trials that ended: last 30 days" (90,
all time), value "39%" with the `pointChange` pill, foot "212 of 543 subscribed, 36% in
the 30 days before" (all time: "605 of 1,683 subscribed"). No trial ended in the period:
"None" (muted), foot "No trials ended in the last 30 days". No trial has ever ended: "No
data yet", foot "First trial ends July 1" (earliest `freeTrialEndsAt`), or "No trials yet".

### Loaders

`lib/services/admin-overview.ts`, wrapped in `cache()`: `getSignUpHistory()` returns each
real account's `createdAt`, first shift `createdAt`, and shift `createdAt` times, from one
user query plus one shift query selecting only `userId` and `createdAt`. The stat card and
both charts share it. All time reads every shift timestamp, which is fine at today's size
(the Drivers retention loader already reads 12 months of them); past roughly 100,000 shifts,
move the counting into SQL. Record the shift count from the development and production
admin pages in the Step 3 summary. Subscription figures reuse `getRevenueRows`,
`getSubscriptionSnapshots`, `getSubscriptionEvents`, and `getSubscriptionCounters`.

### Layout and card states

Grid as in the mockup: four `s3` stat cards; Sign-ups `s8` beside a `s4` column holding
Needs attention and Trial to paid; then the two trend charts `s6` each. At 1080 px and
below every card is full width, as on Revenue. One `CardBoundary` per card; the stat row
loads as four skeletons and fails as one full-width card.

| Card | Empty when | Empty box |
| --- | --- | --- |
| Sign-ups | No accounts | "No sign-ups yet" / "Bars appear here after the first account is created." |
| Needs attention | Every count is zero | As above |
| Week 4 retention | No account is 35 days old | "Too early" / "The first result shows on July 6." (or "No sign-ups yet" with no accounts) |
| Subscribers gained and lost | As on Revenue | As on Revenue |

## Testing

- Vitest for everything in `lib/admin-overview.ts` and the chart additions. Existing tests
  keep passing; delete `weeklySignUps` tests with the function in Step 8.
- Before Step 3, save every figure on the old Overview page (Total accounts, New this week,
  the 12 weekly bars) to compare after Steps 3 and 5.
- Seed the development database with accounts across several months, first shifts inside
  and outside 7 days, and week-4 shifts, to see full cards, a pending week, and a partial
  retention month; screenshot both the seeded and the real state.
- Check failed and loading states with a temporary throw or delay. Remove it before
  showing the diff.
- Screenshots beside the mockup in both themes at 1280, 900, 390, and 320 px, for each
  period, with no sideways page scroll.
- Run `npm test`, `npm run lint`, and `npx next build`.

## Notes for the AI

- **Protect production.** `.env` holds the production `DIRECT_URL`. Use the development
  database and confirm the host before starting the app or seeding. Never run
  `npm run build` locally, because it runs migrations.
- **Delete `prototypes/` only in Step 8**, after the last comparison screenshots. Earlier
  steps need it. `project-overview.md` still says the odometer screens follow mockups in
  `prototypes/`; it is generated, so leave it and flag at `/complete` that `/overview`
  should be re-run (`project-plan.md` has no mention to fix).
- Week 4 retention compares a cohort that may still be filling ("so far") with a complete
  one, as the mockup does. The tag says "so far" so the reader knows.
- Await `requireAdmin()` before any `Suspense`, and don't add a `loading.tsx`.
- Reuse `retentionByCohort`'s window rule, `summarizeActivation`'s 7-day rule,
  `startOfWeekUTC`, `monthColumns`, `trialToPaid`, `comparePayers`, `payersKept`,
  `percentChange`, `pointChange`, and `formatDay`. Don't add a second definition of
  "retained", "activated", or "paying".
- `BarChart` is 320 lines. If the additions push it past about 400, move `DataTable` and
  the readout into their own file in Step 4, without changing behavior.
- Bar heights depend on data: set them with a CSS variable, as `BarChart` does; Tailwind
  for everything else.
- Server components by default; only `BarChart`, `AdminTabs`, and `FailedCard` are client
  components.

## As built

Differences from the plan above, all on purpose:

- **Anchors scroll after streaming.** Cards load after the page, so the browser's jump to
  `#past-due`, `#trials`, `#unfinished`, and `#never-logged` found nothing, or was pushed
  down by cards above that loaded later. `ScrollToHash` (client) re-aligns the anchor while
  the page grows, until the reader scrolls or 5 seconds pass. It is on all four targets.
- **`BarChart` gained two more options:** `pendingLabel` for the dashed key entry, and
  `dates` for week labels such as "Nov 16", which thin out sooner (every fourth label
  below 38em when dense, every other below 20em). The default selection skips pending
  columns, and a column still in progress shows no dashed marker, since the hatch already
  says it isn't finished. Both match the mockup.
- **Compact Trial to paid** text comes from `trialToPaidStat` in `lib/admin-overview.ts`,
  tested against `trialToPaid` for every period.
- **`formatPercent`** lives in `lib/admin-chart.ts` and serves the chart axis, readouts, and
  the Overview figures.
- **`getGrowthStats`** now returns `newThisWeek` instead of `weekly`, because the Drivers
  "New this week" fact still needs it. `lib/services/admin-subscriptions.ts` held only
  `getSubscriptionStats`, so the file is gone.
- **Paying drivers** shows no second line when there are no payers and no trials, rather
  than "0 drivers are in their free month".
- **Dates** use `formatDay` ("Since launch on Jun 1, 2026"), like the other admin feet,
  not the mockup's "June 1".
- **Retention readout** says "Logged a shift in week 4", the series name, where the
  mockup's readout says "Came back in week 4".
- **Shift count:** the development branch has 169 shifts. Production wasn't queried.
