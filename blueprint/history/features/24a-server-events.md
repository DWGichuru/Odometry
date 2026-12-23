# Feature: Server events (product event tracking, part 1)

**From build-plan:** feature 24a
**Status:** complete
**Plan:** `blueprint/reference/admin-dashboard/01-in-app-tracking-plan.md`, sections 3 to 8 and 10 (Feature A). Line numbers there are from `1dffc92`; this spec rechecked them against `314371c`.

## Goal

Record what drivers do on the server, for both web and iOS, in one append-only `AppEvent`
table: sign-ups, photo and screenshot readings, odometer corrections, shift sessions, saves,
insights, exports, and checkouts. Ship it switched off (`EVENTS_ENABLED`), with the privacy
policy update, a Profile opt-out, and 13-month pruning, so it can be turned on once drivers
have been told.

## In scope

- `AppEvent` model, `EventClient` enum, and `User.usageTracking` in one migration.
- `lib/events/`: typed event catalogue, `resolveClient(headers)`, and `track()`.
- Server events: `sign_up_submitted`, `app_active`, `odometer_read`, `screenshot_read`,
  `shift_session_started`, `shift_session_ended`, `shift_session_cancelled`,
  `shift_session_discarded`, `shift_saved`, `insight_requested`, `export_downloaded`,
  `checkout_started`.
- Stable warning codes from `checkOdometerPlausibility` (display strings kept as they are).
- Odometer corrections: optional `capture` input on the start and end session actions, sent
  by the web capture page, compared on the server by a pure helper.
- Screenshot corrections: the web import and review pages send the names of changed fields.
- Privacy policy update, Profile "Usage records" switch, and pruning rows older than 395 days
  in the existing daily cron job.

## Out of scope

- `POST /api/events`, page views, visit IDs, UTM and referrer capture, `capture_opened`,
  `capture_retaken`, `checkout_returned`, and sign-up attribution (24b).
- Any `/api/v1` request change: `X-Odometry-Client` is parsed if present, but the iOS app
  doesn't send it yet. `POST /api/v1/events`, `app_opened`, iOS `capture` and
  `correctedFields`, `entrySource: SCREENSHOT` on `POST /shifts` (fixes K5), a
  `usageTracking` field on `/api/v1/user/profile`, and the iOS guide update (24c).
- Admin dashboard panels for any of these metrics (24c).
- A web "cancel shift" button (plan open question 6).
- Google sign-ups: they submit no form, and 21a already counts them.
- Turning tracking on. That is the release gate below, not code.

## Release gate (manual, after merge)

Decided 2026-12-22:

- **Retention:** 13 months (395 days).
- **Consent:** opt-out. `usageTracking` defaults to true; drivers can turn it off in Profile.
- **No driver email or notice period.** The app is not officially released, so there are no
  existing drivers to notify. The new policy takes effect when step 10 deploys.

`EVENTS_ENABLED` stays unset until the owner:

1. confirms the updated policy (step 10) is live in production,
2. updates the App Store privacy label (Usage Data > Product Interaction, Analytics, linked,
   not tracking) before the next App Store submission, since server-recorded iOS events
   count as collection even without an app update.

Then set `EVENTS_ENABLED=true` in Vercel's **Production** environment only.

## Build loop

Build one step at a time, never the whole feature at once.

1. Plan mode lays out the step before any code.
2. The AI implements just that step.
3. It shows the diff (not full files); you read it and understand it.
4. You approve, then choose whether to commit a checkpoint or roll straight on.
   Checkpoints are optional; `/complete` makes the real feature-level commit at the end.

Never accept a step you haven't read. If a diff is too big to review, the step was too big, so split it.

## Build steps

- [x] **Step 1 - Schema and migration** - add `EventClient`, `AppEvent` (columns and indexes
  as in Data / contracts), `appEvents AppEvent[]` and `usageTracking Boolean @default(true)`
  on `User`. Create the migration against the Neon dev branch or pglite with `DIRECT_URL`
  set inline, never the `.env` URL. *Done when:* the migration applies cleanly to the dev
  database, `prisma migrate status` against production lists it as pending and unapplied,
  and `npx next build` passes.
- [x] **Step 2 - Catalogue, client detection, `track()`** - `lib/events/catalogue.ts`
  (event name to property type map), `lib/events/client.ts` (`resolveClient`),
  `lib/events/track.ts`. *Done when:* tests show: flag unset writes nothing; a rejected
  write or `after()` throwing outside a request never throws to the caller and logs once;
  an opted-out user's event inserts no row while an anonymous event still does; wrong
  property names or values fail type checking (`@ts-expect-error` cases); each
  `resolveClient` rule gives the right client and version, and a malformed header falls
  through to the next rule.
- [x] **Step 3 - Session events and `app_active`** - call `track()` from
  `startShiftSession`, `endShiftSession` (both `method: "unknown"` until step 8),
  `cancelShiftSession` (with `ageBucket`), `discardShiftSession` (only when
  `count === 1`), and `GET /api/v1/sessions`. *Done when:* tests show each success records
  exactly one event with the session id as `subjectId`, each `ageBucket` boundary is
  right, and a denied, conflicting, or not-found call records nothing.
- [x] **Step 4 - Insight, export, and checkout events** - `generateTrendInsights` (every
  outcome), both export routes (after the file is built), and `createCheckoutUrl` success.
  *Done when:* tests cover every insight outcome (`created`, `limit_reached`,
  `too_few_shifts`, `no_access`, and `failed` for an OpenAI error, a parse failure, and a
  save error), the export `period` maps to `month`, `year`, or `range`, and a failed
  checkout records nothing.
- [x] **Step 5 - Photo and screenshot reading events, with warning codes** - add a parallel
  `codes` array to `PlausibilityResult` (`trip_meter`, `too_high`, `below_last`); record
  `odometer_read` and `screenshot_read` in `lib/services/extraction.ts` for every outcome.
  *Done when:* tests cover each outcome and code, the API and action responses are
  unchanged (codes stay server-side), and no recorded prop holds a reading or amount.
- [x] **Step 6 - Shift save events** - `shift_saved` from `createShift`,
  `POST /api/v1/shifts` (`importUsed: null`), and `createShiftFromSession`, with
  `correctedFields` empty until step 9. *Done when:* tests show one event per new shift,
  and a retried API save (existing `clientId`, and the `P2002` branch) records none.
- [x] **Step 7 - Sign-up events** - `sign_up_submitted` from every return and throw path of
  `register` and `handleSignUp` (the latter with client `IOS`). *Done when:* tests show
  each outcome is recorded once, only `created` carries a `userId`, no prop contains an
  email or name, and a thrown `createAccount` still reaches the caller after `error` is
  recorded.
- [x] **Step 8 - Odometer corrections** - pure `compareCapture()` in
  `lib/events/corrections.ts`; optional `capture` argument on the start and end services
  and server actions; the capture page passes the AI reading and confidence from
  `handleConfirm`. *Done when:* tests show an untouched whole-mile reading is not
  corrected, a changed digit is, each `deltaBucket` boundary is right, and a malformed
  `capture` records `method: "unknown"` without blocking the start or end; in the browser,
  starting and ending a shift by photo still works.
- [x] **Step 9 - Screenshot corrections** - pure `changedFields(ai, saved)` against the
  allowlist; the import page (`handleSave`) and review page (`handleSave`) send
  `correctedFields`; the two save actions validate them against the allowlist and pass
  them to `shift_saved` with `importUsed`. *Done when:* tests show an empty AI field is
  not counted as corrected, unknown names are dropped, and a missing or malformed list
  still saves the shift; in the browser, an import save and a review save both still work.
- [x] **Step 10 - Privacy policy and opt-out switch** - update `app/privacy/page.tsx`
  (short version, a new "Usage records" entry in section 1, a bullet in section 3, usage
  records in section 6's deletion list, `LAST_UPDATED`); add a "Usage records" switch to
  `/profile` backed by a server action that updates `usageTracking`. *Done when:* the
  switch persists across reloads (screenshot), the policy no longer says "use analytics or
  tracking tools", and a test shows the action rejects a non-boolean and requires sign-in.
- [x] **Step 11 - 13-month pruning** - `pruneAppEvents()` deletes rows with `createdAt`
  older than 395 days in batches, added to `JOBS` in `app/api/cron/metrics/route.ts`.
  *Done when:* tests show the cutoff is exactly 395 days, batching stops when a batch
  deletes fewer rows than its size, and a prune failure doesn't stop the other jobs.

## Files / areas

- `prisma/schema.prisma`, `prisma/migrations/<new>/`
- New: `lib/events/catalogue.ts`, `client.ts`, `track.ts`, `corrections.ts`, and their tests
- `lib/services/shift-session.ts`, `extraction.ts`, `insights.ts`, `billing.ts`
- `lib/odometer-parser.ts` (codes)
- `actions/auth.ts`, `actions/shifts.ts`, `actions/shift-session.ts`,
  `actions/review-shift.ts`, `actions/profile.ts`
- `app/api/v1/auth/sign-up/route.ts`, `app/api/v1/shifts/route.ts`,
  `app/api/v1/sessions/route.ts`, `app/api/export/csv/route.ts`,
  `app/api/export/pdf/route.ts`, `app/api/cron/metrics/route.ts`
- `app/capture/page.tsx`, `app/import/page.tsx`, `app/review-shift/page.tsx`
- `app/privacy/page.tsx`, `app/profile/page.tsx`, `components/profile/`

## Data / contracts

**Load-bearing** (24b and 24c build on these; add to them, never rename or reuse):

```prisma
enum EventClient {
  WEB
  IOS
}

model AppEvent {
  id            String      @id @default(cuid())
  name          String
  client        EventClient
  clientVersion String?
  userId        String?
  visitId       String?     // set from 24b
  subjectId     String?     // a ShiftSession id; no relation, the session is deleted on save
  props         Json        @default("{}")
  createdAt     DateTime    @default(now())

  user User? @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([name, createdAt])
  @@index([userId, createdAt])
  @@index([visitId])
  @@index([createdAt])
}

// on User
usageTracking Boolean    @default(true)
appEvents     AppEvent[]
```

**Event catalogue (server events in this feature):**

| Event | Props |
| --- | --- |
| `sign_up_submitted` | `outcome`: `created`, `missing_field`, `weak_password`, `password_mismatch`, `invalid_country`, `email_exists`, `error` |
| `app_active` | none |
| `odometer_read` | `outcome`: `read`, `unreadable`, `implausible`, `unavailable`; `confidence`: `high`, `low` (only when read); `warnings`: code[] |
| `screenshot_read` | `outcome`: `read`, `unreadable`, `unavailable`; `missingFields`: field name[] |
| `shift_session_started`, `shift_session_ended` | `method`: `photo`, `typed`, `unknown`; `corrected`: boolean (photo only); `deltaBucket`: `none`, `under_10`, `10_to_100`, `over_100` (photo only); `confidence`: `high`, `low` (photo only) |
| `shift_session_cancelled` | `ageBucket`: `under_1h`, `1_to_4h`, `4_to_12h`, `over_12h` |
| `shift_session_discarded` | none |
| `shift_saved` | `entrySource`: `MANUAL`, `SCREENSHOT`, `ODOMETER`; `importUsed`: boolean or null (null = client didn't say, as on iOS until 24c); `correctedFields`: allowlisted name[] |
| `insight_requested` | `outcome`: `created`, `limit_reached`, `too_few_shifts`, `no_access`, `failed` |
| `export_downloaded` | `format`: `csv`, `pdf`; `period`: `month`, `year`, `range` |
| `checkout_started` | none |

- Session events and `shift_saved` from a session set `subjectId` to the session id.
- Warning codes: `trip_meter`, `too_high`, `below_last`. The plan's `same_as_last` has no
  matching check today (fix `173ce3b` removed that warning), so it is not added.
- Screenshot field allowlist: `platform`, `amountEarned`, `tripsCompleted`, `date`,
  `startTime`, `endTime`, `endOdometer`.
- `capture` input (web start/end only, optional, untrusted):
  `{ aiReadingKm: number, confidence: "high" | "low" }`. Corrected means
  `Math.round(toDisplay(ai)) !== Math.round(toDisplay(confirmed))` in the driver's unit.
  The AI value is compared and dropped; no reading is stored.
- `track<N extends EventName>(name: N, input: TrackInput<N>): void`, where `TrackInput`
  carries `userId`, `subjectId`, `props`, and an optional `client` override.
- **Never stored as a prop:** names, emails, earnings, odometer readings, distances, shift
  times, images, AI text, tokens, IPs, user agents, URLs, query strings, raw error messages.

**Env:** `EVENTS_ENABLED` (`"true"` to record). Add it to the AGENTS.md table in step 2.

## Testing

Vitest is configured (`npm test`), so logic-bearing steps ship passing tests:

- Catalogue types, `resolveClient`, `track()` (flag, opt-out, failure swallowing) - step 2
- Event calls per service and outcome, with Prisma and `next/server`'s `after` mocked so
  the callback runs inline - steps 3 to 7
- Plausibility codes - step 5
- `compareCapture` and `changedFields`, including malformed input - steps 8 and 9
- Profile opt-out action - step 10
- Prune cutoff and batching - step 11

UI changes (capture, import, review, profile, privacy) ride on browser screenshots and
`npx next build`. Run `npm test` green before each step is approved.

## Notes for the AI

- **Never run `npm run build` once the migration folder exists**: it migrates the
  production database in `.env`. Use `npx next build`. Migrate the dev branch with
  `DIRECT_URL=<dev url> npx prisma migrate deploy` (see the local-build memory note).
- `track()` returns immediately unless `process.env.EVENTS_ENABLED === "true"`. To test
  writes locally, set it inline on a dev-branch server run only.
- Schedule the write with `after()` from `next/server` and read `headers()` inside the
  callback. Wrap the whole thing, including the `after()` call, in try/catch: scripts
  (`demo:reset`) and unit tests run outside a request. On failure use `console.error` once,
  never `alertOnFailure` (a database outage would flood Slack) and never `recordError`.
- Check the opt-out in the write itself, in one statement: insert only when `userId` is
  null or that user's `usageTracking` is true (for example an `INSERT ... SELECT ... WHERE`).
  No extra round trip before the response.
- Never call `track()` inside a Prisma transaction. `startShiftSession` returns from inside
  `$transaction`, so track after it resolves with success.
- Never call `track()` from a Server Component page: `headers()` inside `after()` throws
  there.
- `sign_up_submitted: email_exists` must not carry the existing account's id. Only
  `created` sets `userId`.
- `register` doesn't catch a `createAccount` failure today; record `error` and rethrow,
  without changing what the driver sees.
- `iOS` sign-up has no bearer token, so `handleSignUp` passes `client: "IOS"` explicitly.
- Insight `failed` on a save error must be tracked before the existing rethrow.
- `app_active` fires on every iOS session refresh; that is expected (24c counts distinct
  users per day).
- Internal accounts (admin, demo, test) are still recorded; the dashboard excludes them in
  24c, as it does for every other admin figure.
- Keep the existing response shapes of every action and `/api/v1` route unchanged.
- Policy wording: use plan section 8.2. It already fits 21's additions (AI and error records
  stay). Keep "third-party analytics tools" accurate: Sentry (25) is not adopted yet.
