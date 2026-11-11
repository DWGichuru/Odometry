# Feature: Demo user

**From build-plan:** feature 17
**Status:** complete

## Goal

A re-runnable script that creates (or rebuilds) a verified, lifetime-free demo account
with about 2 months of realistic shift history, so App Store reviewers and demo
audiences can sign in to the iOS app and see every screen with real-looking data.
Reviewers may delete the account (Apple requires deletion), so one command must
restore it.

## In scope

- A pure, deterministic shift-history generator plus a hand-written demo insight
- A reset script: dry run by default, `--apply` deletes and recreates the demo user in
  one transaction
- An npm script and AGENTS.md docs for running it
- Running it against production after explicit approval

## Out of scope

- Any app code change (no demo-mode flags, no blocking deletion for the demo account)
- Changing or removing the existing `prisma/seed.ts`
- Seeding an OPEN `ShiftSession` (reviewers should start the capture flow from scratch)
- Stripe customers or subscriptions for the demo user

## Build loop

Build one step at a time, never the whole feature at once.

1. Plan mode lays out the step before any code.
2. The AI implements just that step.
3. It shows the diff (not full files); you read it and understand it.
4. You approve, then choose whether to commit a checkpoint or roll straight on.
   Checkpoints are optional; `/complete` makes the real feature-level commit at the end.

Never accept a step you haven't read. If a diff is too big to review, the step was too big, so split it.

## Build steps

- [x] **Step 1 - Shift generator + tests** - `lib/demo-data.ts` exports
  `buildDemoShifts(today)` and `DEMO_INSIGHT`; `lib/demo-data.test.ts` covers it.
  *Done when:* `npm test` is green, and the new tests assert the window, the odometer
  chain, same-day times, platform/source coverage and determinism.
- [x] **Step 2 - Reset script (dry run)** - `prisma/demo-user.ts` validates
  `DEMO_USER_PASSWORD`, prints the DB host, the existing demo user (if any), the
  lifetime-free count and a summary of the generated data (shift count, date range,
  totals by platform). It writes nothing yet. *Done when:* a dry run prints that
  summary and the DB is unchanged; it exits non-zero with a clear message when the
  password is missing or shorter than 8 characters.
- [x] **Step 3 - Reset script (`--apply`)** - adds the transactional delete-and-recreate
  plus the Stripe-customer safety guard. *Done when:* `tsc --noEmit` and lint pass,
  and the code path matches the Data / contracts section (reviewed in the diff; it is
  run in Step 5).
- [x] **Step 4 - Wiring + docs** - `demo:reset` in `package.json`, and the command plus
  the `DEMO_USER_PASSWORD` note in `AGENTS.md`. *Done when:* `npm run demo:reset`
  runs the dry run.
- [x] **Step 5 - Apply to production (explicit OK required)** - run `--apply` against
  `DIRECT_URL`, then verify. *Done when:*
  - `POST /api/v1/auth/sign-in` with the demo credentials returns tokens and
    `emailVerified: true`
  - the dashboard, `/shifts`, `/trends` (with the insight) and `/export` show the data
  - a second `--apply` gives the same counts with no duplicates

## Files / areas

- `lib/demo-data.ts` (new)
- `lib/demo-data.test.ts` (new)
- `prisma/demo-user.ts` (new)
- `package.json` (add a script)
- `AGENTS.md` (Commands section; leave the existing uncommitted URL edit alone)

## Data / contracts

No schema change. The script writes existing models:

- **User:** `email: "demo@odometry.app"`, `name: "Alex Demo"`, `currency: "USD"`,
  `distanceUnit: "MI"`, `emailVerified` = the run time, `createdAt` = 65 days ago
- **Credential:** `bcrypt.hash(DEMO_USER_PASSWORD, 10)`
- **Subscription:** `isLifetimeFree: true`, `status: "active"`, `freeTrialEndsAt` =
  `createdAt` + 1 month
- **Shift**, about 45-50 rows, generated as follows:
  - **Window:** dated within the 61 days before `today`, with the last shift
    yesterday and nothing today
  - **Times:** floating wall-clock encoded as UTC (`Date.UTC(y, m, d, h, min)`), the
    same as manual entry and `toFloatingTime`. Each shift starts and ends on its
    `date`, and none crosses midnight. ODOMETER shifts carry non-zero seconds;
    MANUAL and SCREENSHOT ones are whole minutes.
  - **Odometer:** whole-km readings, continuous from about 48,300 km with 5-40 km
    personal gaps between shifts, so `distanceKm = endOdometer - startOdometer`
    exactly
  - **Patterns** (each with a $/hr range):

    | Pattern | Platform | $/hr |
    |---|---|---|
    | Weekday lunch | DoorDash | 20-24 |
    | Weekday evening | Uber/Lyft | 24-30 |
    | Fri/Sat night | Uber, 6-7h ending by 23:59 | 32-38 |
    | Sun brunch | DoorDash | 22-26 |
    | Occasional weekday afternoon | Lyft, the weak spot | 15-18 |

    About 5 driving days a week, a few double-shift days, and a slight upward
    earnings trend.
  - **Entry sources:** older shifts are MANUAL/SCREENSHOT and the last ~3 weeks are
    mostly ODOMETER, about 50/30/20 overall
  - **`createdAt`** = `endTime` + a few minutes
- **Insight:** one row from `DEMO_INSIGHT` (shape `ParsedInsights`), `createdAt` 3 days
  ago

The generator's output type `DemoShift` mirrors the `Shift` create input (minus
`userId`), so the script passes it straight to `createMany`.

## Testing

`npm test` (Vitest) is declared, so the generator is gated (Step 1). Tests pass
`today` in, so no fake timers are needed. Cases:

- the count is in range, and every date falls in the window with none today
- the odometer chain is strictly continuous (each start is at or after the previous
  end), and `distanceKm === end - start`
- `startTime < endTime`, both on `date`
- all 3 platforms and all 3 entry sources appear, and ODOMETER dominates the last 21
  days
- two calls with the same `today` are deep-equal (determinism)
- a month- and year-boundary `today` (for example 2027-01-01) still produces a valid
  window

The script itself is integration (DB writes), so it's verified by dry-run output, the
Step 5 sign-in curl and page screenshots, not unit tests.

## Notes for the AI

- Follow the `prisma/backfill-odometer-times.ts` pattern: `parseArgs`, dry run unless
  `--apply`, `prisma` from `lib/prisma.ts`, and `$disconnect` in `finally`.
- Never commit or log the password. Print only the DB host, never the full
  connection string.
- **Safety guard:** abort if the existing user with the demo email has a
  `stripeCustomerId` (a real paying account).
- Delete then recreate inside one interactive `$transaction` (raise its timeout for
  Neon latency). Delete `VerificationToken` (keyed on email) and the user; the
  remaining rows cascade.
- The dashboard week strip shows one shift per date, so keep double-shift days rare.
- Step 5 writes to production: ask for an explicit yes immediately before running
  `--apply`.
- No em dashes; comments only where the why isn't obvious.
