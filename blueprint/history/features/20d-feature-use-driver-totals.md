# Feature: Feature use and driver totals

**From build-plan:** feature 20d
**Status:** complete

## Goal

Finish `/admin` by answering two questions from existing data: which features do drivers
use, and how much work has Odometry tracked in total?

## Design reference

No mockup. Reuse the `/admin` page frame and `AdminStat` cards, and the table style in
`RetentionTable`.

## In scope

- Entry method mix: odometer, screenshot, and manual
- Platform mix, and shifts that cover more than one platform
- Stuck shift sessions
- Insight use
- Total hours, trips, and distance, and earnings by currency

## Out of scope

- Fixing iOS screenshot imports, which are saved as `MANUAL` (feature 23 plan)
- Cancel and discard rates, failed insights, exports, and web vs iOS use (23)
- AI cost and failures (21c)
- Closing or cleaning up stuck sessions, or contacting their drivers
- Converting currencies or adding them together
- Schema changes, per-driver views, charts over time, and an API for iOS

## Build loop

Build one step at a time. Show the diff, prove the done-when, and wait for approval
before the next step.

## Build steps

- [x] **Step 1 - Entry method and platform mix** - the mix calculation, its query, and a
  "Feature use" section below Subscriptions. It holds one table with rows for each entry
  method, each platform, and multi-app shifts, and columns for the last 30 days and all
  time. *Done when:* tests cover no shifts, a method or platform nobody used, a two-platform
  shift, and the exact 30-day boundary; an empty database reads "No data yet" instead of
  0%; and the page figures match a direct count on a non-production database.
- [x] **Step 2 - Stuck sessions and insight use** - five cards in the same section: shifts
  never ended, shifts never saved, insights created, drivers using insights, and drivers
  at the monthly limit. *Done when:* tests cover the eligibility rule, the limit, and no
  eligible drivers; sessions seeded at 23 and 25 hours show that only the older one counts;
  cancelled sessions are never counted; and existing insight tests still pass.
- [x] **Step 3 - Driver totals** - a "Driver totals" section with cards for hours, trips,
  and distance, and a table of earnings by currency. *Done when:* tests cover no shifts, an
  overnight shift, cents that add up exactly, two currencies, and a currency with one
  driver; that driver's amount is never sent to the page; and the figures match a direct
  count on a non-production database.

## Files / areas

- `lib/admin-feature-use.ts`, `lib/admin-feature-use.test.ts` (new) - mix and insight use
- `lib/services/admin-feature-use.ts` (new) - queries for steps 1 and 2
- `lib/admin-totals.ts`, `lib/admin-totals.test.ts` (new) - driver totals
- `lib/services/admin-totals.ts` (new) - query for step 3
- `lib/insight-limits.ts` (new) - `MONTHLY_CAP`, `MIN_SHIFTS`, and the UTC month start,
  moved out of `lib/services/insights.ts` so both use the same values
- `components/admin/FeatureMixTable.tsx`, `components/admin/CurrencyTable.tsx` (new)
- `app/admin/page.tsx` - two new sections

## Data / contracts

No migration. Reuse `requireAdmin()`, `realUserWhere()`, `rate()`, `formatRate()`,
`windowStart()`, and `MONTHLY_DAYS`.

| Metric | Definition |
| --- | --- |
| Entry method share | Shifts with that `entrySource` / all shifts. Adds up to 100%. |
| Platform share | Shifts with an earnings line for that platform / all shifts. Can add up to more than 100%. |
| Multi-app share | Shifts with two or more earnings lines / all shifts |
| Last 30 days | By `createdAt`, when the shift was logged, to match Engagement |
| Never ended | `OPEN` sessions with `startedAt` more than 24 hours ago |
| Never saved | `COMPLETED` sessions with `endedAt` more than 24 hours ago |
| Insights created | `Insight` rows from the last 30 days, with the all-time count as detail |
| Drivers using insights | Drivers with `MIN_SHIFTS` (5) or more shifts and at least one insight / all drivers with 5 or more shifts |
| At the monthly limit | Drivers with `MONTHLY_CAP` (5) or more insights this calendar month (UTC) |
| Hours | Sum of `endTime - startTime` |
| Trips, distance | Sums of `tripsCompleted` and `distanceKm`. Distance shows km, with miles as detail. |
| Earnings by currency | Sum of `amountEarned`, grouped by the driver's current `User.currency` |

- **24 hours:** no real shift lasts that long, and an unresolved session blocks the driver
  from starting another by odometer.
- **Privacy rule (load-bearing):** the dashboard never shows one driver's earnings. A
  currency with fewer than `MIN_DRIVERS_FOR_EARNINGS` (2) drivers shows its driver and
  shift counts, and "Hidden" for the amount. The calculation returns null, so the page
  never receives the number. Any later earnings breakdown must follow the same rule.

```ts
interface MixShare {
  count: number;
  rate: number | null;
}

interface FeatureMix {
  totalShifts: number;
  entrySources: Record<EntrySource, MixShare>;
  platforms: Record<Platform, MixShare>;
  multiApp: MixShare;
}

interface FeatureUseStats {
  last30Days: FeatureMix;
  allTime: FeatureMix;
  // Added in step 2
  sessions: { neverEnded: number; neverSaved: number };
  insights: {
    last30Days: number;
    allTime: number;
    users: { used: number; eligible: number; rate: number | null };
    atMonthlyLimit: number;
  };
}

interface CurrencyTotal {
  currency: string;
  drivers: number;
  shifts: number;
  /** Null when too few drivers use this currency to show a total. */
  amountEarned: number | null;
}

interface DriverTotals {
  shifts: number;
  hours: number;
  trips: number;
  distanceKm: number;
  /** Most drivers first, then by currency code. */
  byCurrency: CurrencyTotal[];
}
```

## Testing

- Vitest for `lib/admin-feature-use.ts`, `lib/admin-totals.ts`, and the month start in
  `lib/insight-limits.ts`. Pass `now` in; never read the clock inside them.
- Run `npm test`, `npm run lint`, and `npx next build`. Do not use `npm run build`: it
  also runs production migrations.
- Browser check against the Neon dev branch or a throwaway local database, never the
  `DIRECT_URL` in `.env`, which is production. Seed each entry method and platform, a
  two-platform shift, sessions either side of 24 hours, two currencies (one with a single
  driver), and an `@odometry.dev` driver to prove it is left out.
- Screenshot `/admin` at phone and desktop widths, both seeded and empty.

## Notes for the AI

- Server components only. Nothing here is interactive.
- Select only the fields each calculation needs. Never load names, emails, odometer
  readings, or insight text.
- Compare session times with the real clock. `Shift.startTime` and `endTime` are stored as
  the driver's local time, so use them only for a shift's length, never against `now`.
- Add earnings in cents, as `totalsFromLines` does.
- Show the currency code in each row. `formatMoney` uses "$" for USD, CAD, and AUD.
- Page text carries the caveats:
  - Entry method: iOS screenshot imports count as manual, so screenshots read low.
  - Odometer: includes readings the driver typed, so do not label the row "Photo".
  - Platforms: a shift can count under more than one.
  - Earnings: use each driver's current currency. Changing it moves their past earnings
    too, without converting them.
- Keep the insight limit values and messages unchanged when moving the constants.
