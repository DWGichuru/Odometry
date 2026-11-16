# current-feature

**Title:** Multi-platform shifts: one shift holds earnings lines from Uber, Lyft, and DoorDash

**Type:** Fix

## The problem

A `Shift` has one `platform` column plus `amountEarned` / `tripsCompleted`
(`prisma/schema.prisma`, `types/shift.ts`). Drivers often run two or three apps at
once during one stretch of driving. Today they have to either:

- log one shift per platform, which repeats the same hours and odometer span, so
  totals, trends, export, and insights count time and distance two or three times, or
- pick one platform and lump all the money into it, which loses the per-platform
  breakdown on the dashboard.

Every entry flow assumes one platform: the manual form (`components/shifts/ShiftForm.tsx`),
the odometer review screen (`app/review-shift/page.tsx` with
`createShiftFromSession` in `lib/services/shift-session.ts`), and screenshot import
(`app/import/page.tsx`).

## The fix

One shift is one block of time and one odometer span. It holds **one earnings line
per platform** (platform, amount, trips). Hours and distance stay at the shift
level, because the apps ran at the same time and can't be split honestly.

**Data model**

- New `ShiftEarning` model: `id`, `shiftId` (FK, cascade), `platform`,
  `amountEarned`, `tripsCompleted`, `@@unique([shiftId, platform])`.
- `Shift` gains `earnings ShiftEarning[]` and **keeps** `amountEarned` /
  `tripsCompleted` as stored totals (the sum of the lines). Trends, the export
  summary, dashboard totals, and the API already aggregate these columns, so they
  keep working. Totals are written only by one helper, in the same transaction as
  the lines.
- `Shift.platform` is dropped. The API derives a "primary platform" for old clients.
- One migration: create the table, backfill one line per existing shift from its
  `platform` / `amountEarned` / `tripsCompleted`, then drop `Shift.platform`.

**Core logic** in new `lib/shift-earnings.ts` (unit tested):
`validateEarningLines` (1 to 3 lines, no duplicate platform, amount >= 0, trips a
whole number >= 0), `totalsFromLines`, `primaryPlatform` (highest earner, first
wins a tie), and the single write path `writeShiftEarnings(tx, shiftId, lines)`,
which replaces the lines and sets the totals.

**Must not break**

- The iOS app (`../Odometry`) reads `shift.platform`, `amountEarned`, and
  `tripsCompleted`. `/api/v1` changes are additive only: responses keep those
  fields (primary platform plus totals) and add `earnings[]`. Requests accept
  either `earnings[]` or the legacy single-platform fields. A legacy PATCH that
  changes platform or earnings on a shift with more than one line returns
  `409 MULTI_PLATFORM_SHIFT` instead of collapsing the breakdown.
- The odometer session lifecycle: save stays a single transaction conditional on
  the session still being `COMPLETED`.
- Existing shifts: after the migration each has exactly one line matching its old values.

> `npm run build` runs `prisma migrate deploy` against the DB in `.env` (prod).
> Until the migration is final, verify the build with `npx next build` and run
> migrations against a Neon dev branch only.

## Build steps

- [x] **1. Schema, migration, and earnings helper.** Add `ShiftEarning`, migration
  with backfill, `lib/shift-earnings.ts` + `lib/shift-earnings.test.ts`. Switch every
  shift writer (`actions/shifts.ts`, `lib/services/shift-session.ts`,
  `app/api/v1/shifts/*`, `lib/shift-update.ts`, `lib/demo-data.ts`) to write one line
  through the helper, and every reader of `shift.platform` to read lines. No UI change
  yet. **Done when:** migration applies on a dev DB with zero shifts lacking a line,
  the app behaves as before, and `npm test`, `npm run lint`, and `npx next build` pass.

- [x] **2. Manual form with multiple platforms.** In `ShiftForm.tsx` and
  `lib/shift-entry.ts`, replace the single platform/earnings/trips fields with
  platform rows (add up to 3, remove when more than 1, per-row errors). The edit page
  pre-fills all lines. **Done when:** a manual shift saved with Uber + Lyft shows both
  lines when edited, and `shift-entry` tests cover multi-line validation.

- [x] **3. Multi-screenshot review and import.** New shared
  `components/shifts/EarningLinesEditor.tsx`. On `/review-shift` and `/import`, each
  screenshot adds a line, "Add another platform" uploads the next one, a screenshot for
  a platform already in the list replaces that line, and lines are editable and
  removable. `createShiftFromSession` takes `lines`. **Done when:** an odometer shift
  is saved with Uber and Lyft screenshots as one shift with two lines, and
  `review-shift` tests cover multiple lines.

- [x] **4. Readers.** Dashboard platform bar sums lines and shift rows show every
  platform badge (`ShiftListItem` takes `platforms[]`). CSV export replaces `Platform`
  with `Platforms` ("Uber + Lyft") plus per-platform earnings and trips columns.
  The insights prompt lists each shift's breakdown and notes that platforms in one
  shift ran at the same time (compare per trip, not per hour). **Done when:** the
  dashboard and CSV show the breakdown with no double-counted hours or distance, and
  `export` and `insights` tests pass.

- [x] **5. iOS API compatibility.** Additive `earnings[]` on all `/api/v1` shift
  responses and requests, legacy fields still accepted, and the 409 rule above.
  **Done when:** route tests cover a legacy body, an `earnings` body, a legacy PATCH
  on a multi-line shift returning 409, and responses carrying both `platform` and
  `earnings`.

- [x] **6. iOS API update guide.** Written after steps 1-5 so it documents the
  shipped behavior, not the plan. Create
  `blueprint/ios-conversion/api-update-1.2-multi-platform-shifts.md` following the
  structure of `api-update-1.1-shift-pagination.md`: compatibility (old builds keep
  working, legacy fields kept), request shapes (`earnings[]` vs legacy fields on
  `POST /shifts`, `PATCH /shifts/[id]`, `POST /sessions/[id]/shift`), response
  (`earnings[]`, `platform` as primary platform, totals), semantics (1-3 lines, unique
  platform, totals = sum, primary platform tie-break), errors (validation errors,
  `409 MULTI_PLATFORM_SHIFT`), client changes per screen (dashboard, history row
  badges, finish shift with multiple screenshots, edit shift, manual entry), what
  did not change, Swift reference (DTOs, request bodies), testing checklist, and
  changelog. Add a pointer to it in `api-implementation-guide.md` if the 1.1 guide
  has one. **Done when:** every request and response example in the guide matches
  the route tests from step 5.

## Verify

1. `npm test`, `npm run lint`, `npx next build`.
2. Migration on a Neon dev branch: `SELECT count(*) FROM "Shift" s WHERE NOT EXISTS
   (SELECT 1 FROM "ShiftEarning" e WHERE e."shiftId" = s.id)` returns 0.
3. Dev server: log a manual shift with Uber + Lyft. Run the odometer flow, upload an
   Uber and a Lyft screenshot on review, and save. Check that the dashboard platform
   bar shows both, the shift list shows two badges, weekly hours and distance are
   counted once, and the CSV has the per-platform columns.
4. `curl` `GET /api/v1/shifts` with a JWT: each shift has `platform`, totals, and `earnings`.
