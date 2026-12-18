# Feature: Engagement and retention

**From build-plan:** feature 20b
**Status:** complete

## Goal

Extend `/admin` to answer two more questions from existing data: how many drivers are
using the app now, and do they keep logging shifts in the weeks after they sign up?

## Design reference

No mockup. Reuse the `/admin` page frame, `AdminStat` cards, and the table style in
`components/admin/WeeklyBarChart.tsx`.

## In scope

- Engagement: daily, weekly, and monthly active drivers, shifts per active driver,
  and dormant drivers
- Retention: week 1, 4, and 8 rates by sign-up month, for the last 12 months

## Out of scope

- Subscriptions (20c), feature use and driver totals (20d)
- App opens or page views as activity (23). Only a logged shift counts here.
- Active-driver history or charts, and the DAU/MAU ratio
- Correcting retention for deleted accounts (needs the counters from 21a)
- Schema changes, per-driver views, date filters, and an API for iOS

## Build loop

Build one step at a time. Show the diff, prove the done-when, and wait for approval
before the next step.

## Build steps

- [x] **Step 1 - Engagement** - the calculation, its query, and an Engagement section
  with five cards below Activation. *Done when:* tests cover no drivers, the exact
  1, 7, and 30-day boundaries, and drivers who never logged a shift; shifts per active
  driver reads "No data yet" when nobody is active; and the page figures match a direct
  count on a non-production database.
- [x] **Step 2 - Retention** - the cohort calculation, its query, and a Retention table
  below Engagement. *Done when:* tests cover the window edges, accounts too new to
  count, the UTC month boundary, and the 12-month limit; a window nobody has finished
  reads "Too early", not 0%; no sign-ups shows an empty message; the table fits a
  375px-wide screen; and the page figures match a direct count on a non-production
  database.

## Files / areas

- `lib/admin-engagement.ts`, `lib/admin-engagement.test.ts` (new)
- `lib/services/admin-engagement.ts` (new) - queries
- `lib/admin-retention.ts`, `lib/admin-retention.test.ts` (new)
- `lib/services/admin-retention.ts` (new) - queries
- `components/admin/RetentionTable.tsx` (new) - server component
- `app/admin/page.tsx` - two new sections

## Data / contracts

No migration. Reuse `requireAdmin()`, `realUserWhere()`, `rate()`, and `formatRate()`
from 20a.

**Load-bearing:** a driver is active in a period if they logged at least one shift in
it, by `Shift.createdAt`. This matches 20a. `Shift.date` can be backdated, so it says
when they drove, not when they used the app. Later cost-per-active-driver figures
(21c, 22c) should use the same definition.

**Engagement**

| Metric | Definition |
| --- | --- |
| Daily, weekly, monthly active | Last logged shift was within 1, 7, or 30 x 24 hours of now, boundary included |
| Shifts per active driver | Shifts logged in the last 30 days / monthly active drivers, one decimal |
| Dormant | Logged a shift at some point, but none in the last 30 days |

- Windows are rolling, so no time zone has to be chosen.
- Monthly active + dormant + never logged (20a) = total accounts.

**Retention**

- **Cohort:** accounts grouped by UTC calendar month of `User.createdAt`.
- **Week N:** from 7 x N days after a driver's own sign-up, up to but not including
  7 x (N + 1) days. Week 1 is therefore days 7 to 13; the first 7 days are activation.
- **Retained:** logged at least one shift inside that window. Activity before or after
  it does not count.
- **Eligible:** the window has fully passed, so account age is at least 7 x (N + 1)
  days. Newer accounts are left out of both sides of the rate.
- **Rate:** retained / eligible, `null` when nobody is eligible.
- **Denominator:** every eligible account, including drivers who never logged a shift.

```ts
interface RetentionCell {
  week: number;
  retained: number;
  eligible: number;
  rate: number | null;
}

interface RetentionCohort {
  month: string; // "2026-12"
  label: string; // "Dec 2026"
  signUps: number;
  weeks: RetentionCell[]; // weeks 1, 4, 8
}
```

Rows run newest first, covering the current month and the 11 before it. Months with no
sign-ups are left out. Each cell shows the rate with "x of y" beneath it, because small
cohorts make a percentage misleading on its own.

## Testing

- Vitest for both calculation files. Pass `now` in; never read the clock inside them.
- Run `npm test`, `npm run lint`, and `npx next build`. Do not use `npm run build`: it
  also runs production migrations.
- Browser check against the Neon dev branch or a throwaway local database, never the
  `DIRECT_URL` in `.env`, which is production. Seed drivers that are active, dormant,
  never logged, and retained, plus one `@odometry.dev` account to prove it is left out.
- Screenshot `/admin` at phone and desktop widths, both seeded and empty.

## Notes for the AI

- Server components only. Nothing here is interactive.
- Select only the fields needed: user id and timestamps. Never load names, emails, or
  earnings.
- Engagement needs each driver's latest `createdAt` (`groupBy` with `_max`) and one
  30-day shift count, not every shift row. Retention needs shift timestamps, limited to
  drivers in the 12 cohort months.
- Use one `now` for the queries and calculation within each service, so the windows
  agree.
- Deleted accounts are missing from their cohort, so retention can read high. Say so in
  a short note by the table. The page header already covers shrinking totals.
- Export the existing day constant from `lib/admin-growth.ts` rather than adding another
  copy.
