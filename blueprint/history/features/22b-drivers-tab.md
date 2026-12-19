# Feature: Drivers tab

**From build-plan:** feature 22b
**Status:** complete

## Goal

Rebuild `/admin/drivers` to match its mockup, with activity figures compared to one or
three months ago. It also adds the stat card and the empty, loading, and failed card states
that 22c to 22e reuse.

## Design reference

- `prototypes/admin-drivers.html` - the target for this page
- `prototypes/admin-states.html` - falling, little or no data, failed, loading, and the late
  snapshot notice
- `prototypes/theme.css` - sizes, spacing, and breakpoints. Its colors are already in
  `app/globals.css` from 22a, so there is no token step.

## In scope

- Four stat cards with comparisons, and the compared-with control
- Sign-up steps, account standing, and retention cards
- Shared card, stat card, and empty, loading, and failed states
- Late-snapshot notice in the shared page heading, so it shows on all four tabs

## Out of scope

- The 30-day, 90-day, or all-time period control, and charts (22c)
- Restyling cards on the other tabs (22c to 22e). `AdminStat` stays until they stop using it.
- Changes measured in points, such as "Up 3 points" (22d)
- Any schema change, or any change to how a current figure is calculated

## Build loop

Build one step at a time. Show the diff, prove the done-when, and wait for approval
before the next step. Checkpoint commits are optional.

## Build steps

- [x] **Step 1 - Comparison figures** - let `getEngagementStats` calculate its figures as of
  an earlier day, and add the comparison logic. *Done when:* tests cover every row of the
  comparison table below, the window edges, and a missing or unknown `compare` value; and
  Drivers and Usage show the same current figures as before.
- [x] **Step 2 - Card and its states** - build the shared card, skeleton, empty box, and
  failed state with "Try again", and use them for the retention card. *Done when:* the table
  matches the mockup in both themes; with no sign-ups it shows the empty box; with its query
  delayed, the title and skeleton show while the rest of the page works; and with its query
  made to throw, only that card fails, and "Try again" loads it once the query works.
- [x] **Step 3 - Stat cards** - build the stat card and change pill, and replace the
  Engagement section's four matching figures, compared with a month ago. *Done when:* the
  row matches the mockup, and up, down, no change, and no earlier data each match
  `admin-states.html`.
- [x] **Step 4 - Compared-with control** - add it to the page heading. *Done when:* choosing
  "Three months ago" changes the pills and earlier figures but not the current ones, adds
  `?compare=90`, and survives a reload; the control works by keyboard with a visible focus
  ring; and an unknown value shows a month ago.
- [x] **Step 5 - Sign-up steps card** - replace the Activation section and "Email verified".
  *Done when:* the four steps, "First shift within 7 days", and median time match the old
  figures, and the card shows its empty box with no accounts.
- [x] **Step 6 - Account standing card** - replace the remaining figures. *Done when:*
  Active, Dormant, and Never logged add up to all accounts; the deletion figures match the
  old ones, including "No data yet" before counting starts; and no old section is left.
- [x] **Step 7 - Page heading states** - add the late-snapshot notice, and stop a failed
  snapshot lookup from breaking the page. *Done when:* tests cover on time, one day late,
  several days late, before and after the daily cutoff, and no snapshot yet; the notice
  shows on all four tabs when late; and a failed lookup replaces only the snapshot text.

## Files / areas

- `app/admin/drivers/page.tsx`
- `lib/admin-compare.ts` and tests (new), `lib/admin-format.ts` and tests
- `lib/services/admin-engagement.ts`, `admin-growth.ts`, `admin-activation.ts`
- `components/admin/`: `AdminCard.tsx`, `CardBoundary.tsx`, `FailedCard.tsx`,
  `CardStates.tsx`, `StatCard.tsx`, `CompareControl.tsx`, `AdminIcon.tsx`, and the three Drivers cards (new);
  `RetentionTable.tsx`, `AdminPageHead.tsx`

## Data / contracts

No schema change. **Load-bearing for 22c to 22e:** the comparison rules and card states.

### Comparisons

- "A month ago" is 30 days and "Three months ago" is 90. Both come from existing shifts, not
  the daily snapshots, so they work now.
- For a moment `T`, use the same windows as today, ending at `T`: for example, monthly
  active then is drivers who logged a shift in the 30 days up to `T`. Use the shift's
  `createdAt`, as now, and ignore shifts logged after `T`.
- URL parameter `compare`, value `30` or `90`. Missing or unknown means 30.

| Case | Pill | Line below |
| --- | --- | --- |
| Higher or lower | "36%" with an up or down arrow | "942 a month ago" |
| Rounds to 0% | "No change" | "942 a month ago" |
| Earlier figure is 0, but shifts had been logged by then | None | "0 a month ago" |
| No shift had been logged by `T` | "No earlier data" | "First shift logged on Dec 3, 2026" |
| Average had no active drivers at `T` | "No earlier data" | "No active drivers a month ago" |
| No shifts at all | None | "No shifts logged yet" |

For shifts per active driver, compare the one-decimal values shown, so two equal figures
never show a change.

### Card states

- Each data source gets one boundary: the stat row, steps, standing, and retention. The stat
  row loads as four skeletons and fails as one full-width card, since one query feeds it.
- `CardBoundary` catches the error on the server and returns a failed card as normal content,
  inside `<Suspense>`. Don't use a client error boundary, including Next.js's
  `unstable_catchError`: in 16.2, refreshed data never reaches one that has failed, so "Try
  again" can't work.
- "Try again" reloads the whole page, which reloads every card's data. Don't use
  `router.refresh()`: in a production build it got stuck loading in 5 of 8 runs although the
  server had sent good data. A refresh in a transition, and a server action calling
  `refresh()`, each got stuck in 6 of 8.
- Never show the error's message. Because the error is caught, `CardBoundary` counts it with
  `recordError` under the same page name as before.

### Where each old figure goes

| Old figure | New place |
| --- | --- |
| Daily, weekly, monthly active; shifts per active driver | Stat cards |
| Email verified; logged 5 or more shifts | Steps |
| First shift within 7 days; median time to first shift | Facts under the steps |
| Dormant; never logged | Standing |
| Accounts ever created, deleted, deleted while paying | Facts under the standing |
| Retention table and its note | Retention |

"Logged a first shift" and "New this week" are added here from existing data. "New this
week" also stays on Overview until 22e.

### Late snapshot

The job runs at 18:00 UTC. Expect today's snapshot from 20:00 UTC, to allow for a late
start, and yesterday's before that. Days late is the expected day minus the last saved day.
"No daily snapshot yet" is not late.

## Testing

- Vitest for the comparison logic, `compare` parsing, and lateness. Existing tests keep passing.
- Before Step 1, save the Drivers and Usage figures, then compare them after Steps 1, 3, 5,
  and 6 on the same database.
- Check failed and loading states with a temporary throw or delay in a query. Remove it
  before showing the diff.
- Screenshots beside the mockups in both themes at 1280, 900, 390, and 320 px, with no
  sideways page scroll.
- After Step 7, confirm a signed-in non-admin still gets a 404 status on `/admin/drivers`.
- Run `npm test`, `npm run lint`, and `npx next build`.

## Notes for the AI

- **Protect production.** `.env` holds the production `DIRECT_URL`. Use the development
  database and confirm the host before starting the app. Never run `npm run build` locally,
  because it runs migrations. Don't run the Playwright suite without the same check.
- **Keep `prototypes/` when this part is completed.** 22e deletes it.
- Await `requireAdmin()` before any `Suspense`, and don't add a `loading.tsx`. Otherwise
  non-admins get status 200 instead of 404.
- Share a query between cards with React's `cache()`. Pass `getEngagementStats` a number of
  days, not a `Date`, because `cache()` would treat each new `Date` as a different call.
- Server components by default. Only `FailedCard` uses `"use client"`.
- While a new comparison loads, keep the old figures and their label together.
- Differences from the mockup, all on purpose:
  - Keep "Not counting deletions before [date]" under "Accounts ever created". The mockup's
    "Since June 1" would read as if older accounts were left out.
  - Cap the retention cell color at an 80% mix and stop it going below 0%. The mockup's
    formula reaches 90%, where the text falls below 4.5:1 contrast.
  - The late notice ends with "Saved daily history has a gap. Check the daily job." The
    mockup blames comparisons, but these don't use snapshots.
  - Days late counts missed snapshots, so the mockup's "3 days late" would be 2.
- Deleted accounts are missing from earlier figures, so growth can read high. Say so in the
  page description.
- Bar widths and cell colors depend on data. Set them with SVG attributes or a CSS variable,
  and use Tailwind for everything else. Don't copy the prototype's class names.
- Give the "Never logged" row `id="never-logged"`. Overview links to it in 22e.
