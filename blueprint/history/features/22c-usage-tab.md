# Feature: Usage tab

**From build-plan:** feature 22c
**Status:** complete

## Goal

Rebuild `/admin/usage` to match its mockup, with a 30-day, 90-day, or all-time period
control. It also adds the period control and the bar chart with its table view, which 22d
and 22e reuse.

## Design reference

- `prototypes/admin-usage.html` - the target for this page
- `prototypes/admin-states.html` - empty, loading, and failed cards, and a chart with a
  month in progress
- `prototypes/admin.js` - how the chart's selected column and readout behave
- `prototypes/theme.css` - sizes, spacing, breakpoints, and chart rules. Its colors are
  already in `app/globals.css` from 22a, so there is no token step.

The mockup has no AI use or Errors cards. Build them from the same parts: the card head,
facts list, and table style of "Earnings by currency".

## In scope

- Period control in the page heading, with the "Sets comparisons and figures tagged like
  this" line, and period tags on the cards it changes
- Four shift stat cards: shifts logged (with a comparison), hours, trips, and distance
- Shared bar chart with readout, keyboard control, month in progress, and table view, used
  for "Shifts logged by month"
- Entry method, Platforms, AI insights, Unfinished shifts, and Earnings by currency cards
- AI use and Errors restyled as cards at the bottom, with their figures unchanged
- Empty, loading, and failed states for every card, using the 22b parts

## Out of scope

- The period control on Overview and Revenue, and keeping the chosen period when moving
  between tabs (22d, when a second tab has the control)
- Bars below zero, such as subscribers lost (22d extends the chart if it needs them)
- Replacing `WeeklyBarChart` on Overview (22e)
- Putting AI use and Errors on the period: AI totals are kept for 90 days only, and both
  stay on their current windows
- Removing `AdminStat`, which Overview and Revenue still use
- Any schema change

## Build loop

Build one step at a time. Show the diff, prove the done-when, and wait for approval
before the next step. Checkpoint commits are optional.

## Build steps

- [x] **Step 1 - Period logic** - add `lib/admin-period.ts` (options, `parsePeriod`, window
  start, the shifts-logged comparison, per-shift figures), and let the entry method,
  platform, and totals summaries take a period. Pure functions only. *Done when:* tests
  cover `parsePeriod` (missing, unknown, repeated), the window edges, every row of the
  comparison table below, and a period with no shifts.
- [x] **Step 2 - One shift query** - load the Usage shifts once per request with `cache()`
  and feed every summary from it, replacing the two full shift reads; add insights created
  for a period. *Done when:* the current page shows the same figures as before, and the
  server log shows one shift read per page load.
- [x] **Step 3 - Period control and shift stat cards** - add the control to the heading and
  replace "Driver totals" with the four stat cards. Share the segmented-link markup with
  `CompareControl`. *Done when:* the row matches the mockup in both themes; choosing
  "90 days" changes the values, tags, and comparison, adds `?period=90`, and survives a
  reload; "All time" shows no pill; an unknown value shows 30 days; and the control works
  by keyboard with a visible focus ring.
- [x] **Step 4 - Monthly counts and axis** - add the logic that groups shifts by UTC month
  and entry method, and the axis scale. *Done when:* tests cover months with no shifts in
  the middle, the 12-month cap, a first shift this month, the month in progress, no shifts,
  and axis steps for maximums of 0, 1, 7, 12,171, and an exact step.
- [x] **Step 5 - Bar chart** - build the shared chart and use it for "Shifts logged by
  month". *Done when:* it matches the mockup in both themes; hovering, clicking, and the
  arrow, Home, and End keys move the selection and readout; the month in progress is
  hatched and marked "(so far)"; "View as table" shows every month; axis labels thin out at
  narrow widths and the latest month always shows; and with no shifts it shows the empty box.
- [x] **Step 6 - Entry method and Platforms cards** - replace "How shifts are logged", and
  narrow the chart to 8 columns beside Entry method from 1081 px (it stays full width until
  then, so wide screens never show an empty gap).
  *Done when:* both cards match the mockup for each period; shares and counts match the old
  table at 30 days and all time; and with no shifts in the period both show the empty box.
  Delete `FeatureMixTable` if nothing else uses it.
- [x] **Step 7 - Insights, Unfinished shifts, and currency cards** - replace the remaining
  feature-use figures and "Earnings by currency". *Done when:* each figure matches the old
  one; only "Insights created" changes with the period; and the currency table hides amounts
  as before.
- [x] **Step 8 - AI use and Errors cards** - restyle both sections as cards at the bottom.
  *Done when:* every figure and note matches the old page; both cards work at 320 px with
  the tables scrolling inside the card, not the page; and no old section heading is left.

## Files / areas

- `app/admin/usage/page.tsx`
- `lib/admin-period.ts` and tests (new), `lib/admin-chart.ts` and tests (new)
- `lib/admin-feature-use.ts`, `lib/admin-totals.ts` and their tests
- `lib/services/admin-feature-use.ts`, `lib/services/admin-totals.ts`
- `components/admin/`: `PeriodControl.tsx`, `SegmentLinks.tsx`, `PeriodTag.tsx`,
  `BarChart.tsx` (client), `ShiftStats.tsx`, `ShiftsByMonthCard.tsx`,
  `EntryMethodCard.tsx`, `PlatformsCard.tsx`, `InsightsColumn.tsx` (AI insights and
  Unfinished shifts), `CurrencyCard.tsx`, `AiUseCard.tsx`, `ErrorsCard.tsx`, `StatRow.tsx`,
  `MeterRow.tsx`, `NoShiftsInPeriod.tsx` (new); `CompareControl.tsx`, `StatCard.tsx`,
  `ActivityStats.tsx`, `AdminCard.tsx`, `Facts.tsx`, `AdminIcon.tsx`, `CurrencyTable.tsx`,
  `AiUseTable.tsx`, `ErrorTable.tsx`; `FeatureMixTable.tsx` (deleted)
- `lib/services/admin-usage.ts` (new): `getUsageShifts`, the one cached shift read

## Data / contracts

No schema change. **Load-bearing for 22d and 22e:** the period parameter, the chart's props,
and the period tag.

### Period

- URL parameter `period`, value `30`, `90`, or `all`. Missing, repeated, or unknown means
  `30`. Labels: "30 days", "90 days", "All time"; tags: "Last 30 days", "Last 90 days",
  "All time".
- A 30-day period starts at `windowStart(now, 30)`, as the current figures do. All shift
  figures use the shift's `createdAt`, as now, so they match the chart and the old page.
- Tagged (change with the period): the four stat cards, Entry method, Platforms, and
  "Insights created". Not tagged: the chart (all months), eligible drivers who used
  insights, drivers at the limit (this month), Unfinished shifts (now), Earnings by currency
  (all time), AI use and Errors (their current windows).

### Shifts-logged comparison

The earlier window is the same length, ending where the current one starts. Reuse
`percentChange` from `lib/admin-compare.ts`.

| Case | Pill | Line below |
| --- | --- | --- |
| Higher or lower | "36%" with an up or down arrow | "10,733 in the 30 days before" |
| Rounds to 0% | "No change" | "10,733 in the 30 days before" |
| Earlier window had 0, but a shift was logged before it | None | "0 in the 30 days before" |
| First shift was logged inside the earlier or current window | "No earlier data" | "First shift logged on Dec 3, 2026" |
| All time | None | "Since the first shift on Jun 1, 2026" |
| No shifts at all | None | "No shifts logged yet" |

"First shift inside the earlier window" also means no earlier data, because that window is
only partly covered. Hours and trips show "6.2 per shift" and "14.2 per shift" (one
decimal); with no shifts in the period they show "0" and "No shifts in this period".
Distance shows km with miles below, as now.

### Chart (`BarChart`, client component)

```ts
interface ChartSeries { key: string; label: string; color: "series-1" | "series-2" | "series-3" | "bar-base" | "bar-strong" }
interface ChartColumn { label: string; short: string; values: Record<string, number>; partial: boolean }
interface BarChartProps { label: string; series: ChartSeries[]; columns: ChartColumn[]; showTotal: boolean }
```

- Bars stack in series order from the bottom. Values are zero or more.
- `label` names the chart for screen readers. The plot is a focusable `role="slider"`
  whose value text matches the readout, as in the mockup.
- The selected column starts on the last full period, or the only column when there is one.
- A partial column is hatched and its label ends with "(so far)". The key shows "Month in
  progress" only when a column is partial.
- Axis: five steps from 0 to a rounded maximum, using steps of 1, 2, 2.5, or 5 times a power
  of ten, labeled "3K", "1.5M". Steps are always whole numbers, so 2.5 is used only from 25
  up, and small counts read 0 to 5.
- Axis labels thin out by chart width, counted from the latest column so it always shows.
  With more than 8 columns they thin out sooner, as on the mockup's 12-week chart.
- "View as table" lists every column, with a Total column when `showTotal` is set.
- `countByMonth` and `axisTicks` in `lib/admin-chart.ts` build the columns and axis, and
  `donutArcs` the Entry method donut. `countByMonth` takes any rows with a `createdAt`, so
  22e can reuse it.

"Shifts logged by month" shows one column per UTC calendar month, from the first shift's
month to this month, at most the last 12, with months that had no shifts at zero.

### Card states

Same as 22b: one `CardBoundary` per data source. The stat row, chart, Entry method, and
Platforms each get a boundary but share the one cached shift query. The insight and
session counts share another. Currency, AI use, and Errors each have their own. The stat
row loads as four skeletons and fails as one full-width card. AI insights and Unfinished
shifts share one boundary, so they load and fail as one column.

| Card | Empty when | Empty box |
| --- | --- | --- |
| Shifts logged by month | No shifts | "No shifts yet" / "Monthly counts show once drivers log shifts." |
| Entry method, Platforms | No shifts in the period | "No shifts in this period" / "Try a longer period." (all time: "No shifts logged yet.") |
| AI insights meter | No driver has 5 or more shifts | Meter hidden; "No drivers can use insights yet" with the other facts shown |
| Earnings by currency | No shifts | "No shifts logged yet" / "Earnings show here by currency once drivers log shifts." |
| Errors table | No errors in the 30 days | "No errors recorded" / "Nothing failed in the last 30 days." |
| AI use | No requests in the 30 days | Keep the current note, with the cost figures shown as now |

## Testing

- Vitest for `parsePeriod`, window edges, the comparison table, per-shift figures, monthly
  grouping, and the axis scale. Update the feature-use and totals tests. Existing tests
  keep passing.
- Before Step 1, save every figure on the Usage page, then compare after Steps 2, 6, 7, and
  8 on the same database.
- Check failed and loading states with a temporary throw or delay in a query. Remove it
  before showing the diff.
- Screenshots beside the mockup in both themes at 1280, 900, 390, and 320 px, for each
  period, with no sideways page scroll.
- After Step 3, confirm a signed-in non-admin still gets a 404 status on
  `/admin/usage?period=90`.
- Run `npm test`, `npm run lint`, and `npx next build`.

## Notes for the AI

- **Protect production.** `.env` holds the production `DIRECT_URL`. Use the development
  database and confirm the host before starting the app. Never run `npm run build` locally,
  because it runs migrations. Don't run the Playwright suite without the same check.
- **Keep `prototypes/` when this part is completed.** 22e deletes it.
- Await `requireAdmin()` before any `Suspense`, and don't add a `loading.tsx`. Otherwise
  non-admins get status 200 instead of 404.
- Pass cached loaders the period string, not a `Date`, because `cache()` treats each new
  `Date` as a different call.
- The period is server state in the URL, like `compare`, so the mockup's `.p` blocks and
  `localStorage` aren't needed: render only the chosen period's figures. Links use
  `replace` and `scroll={false}`, as `CompareControl` does.
- Server components by default. Only `BarChart` and `FailedCard` use `"use client"`; the
  chart gets plain numbers and strings, never a `Date`.
- Bar heights, positions, meter widths, and donut arcs depend on data. Set them with SVG
  attributes or a CSS variable, and use Tailwind for everything else. Don't copy the
  prototype's class names. The axis label thinning needs container queries: use Tailwind's
  `@container` variants, or a few rules in `globals.css` if `nth-last-child` can't be
  expressed there.
- "AI cost per active driver" still divides by 30-day active drivers from
  `getEngagementStats`, whatever the period.
- Respect reduced motion; the chart has no animation.
- The mockup's "Since launch on June 1" becomes "Since the first shift on ...", because the
  app has no launch date.
- Keep the old notes' meaning: odometer includes typed readings, iOS screenshot imports
  count as manual, a shift with two apps counts under both, and currency changes move past
  earnings without converting them.

## As built

Differences from the plan above, all on purpose:

- A card stays full width until the card beside it exists, so wide screens never show an
  empty gap mid-build. The chart and Entry method split 8 and 4 columns from 1081 px, and
  Platforms and the insights column split 6 and 6 down to phones.
- `AdminCard`'s subtitle is optional, because the mockup's Entry method, Platforms, and AI
  insights cards have none. `Facts` takes an optional detail and an optional period tag.
- `StatRow.tsx` holds the four-card row layout and skeleton, now shared by Drivers and Usage.
- The insights query (`getFeatureUseStats`) is cached, so the column reads it once.
- A dev server can miss Tailwind classes that first appear during a hot reload. A card then
  squeezes into one grid column above 1080 px. Restarting the dev server fixes it; the
  production build was never affected.
