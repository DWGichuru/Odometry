# Feature: iOS events and usage panels (product event tracking, part 3)

**From build-plan:** feature 24c
**Status:** complete
**Plan:** `blueprint/reference/admin-dashboard/01-in-app-tracking-plan.md`, sections 5.3, 6, 9, and 10 (Feature C). This spec rechecked it against `7bffa5c`; where they differ, this spec wins.

## Goal

Let the iOS app report its version, opens, camera use, and AI corrections, then show the
usage events recorded since 24a on the admin dashboard: website visits, traffic sources, web
and iOS use, photo and screenshot quality, insight requests, exports, and checkouts.

## Design reference

No new mockup. The panels reuse the shipped admin cards from feature 22 (`AdminCard`,
`MeterRow`, `Facts`, `EmptyBox`, `PeriodTag`, and the table styles in `CurrencyTable`), whose
source images are in `blueprint/reference/admin-redesign/`.

## In scope

- `POST /api/v1/events` for `app_opened`, `capture_opened`, and `capture_retaken`.
- Optional iOS fields: `capture` on session start and end, `correctedFields` on a session
  save, and `entrySource` plus `correctedFields` on `POST /api/v1/shifts` (fixes K5).
- `usageTracking` on `/api/v1/user/profile`, so iOS can show the opt-out.
- iOS docs: a 1.4 update document and matching edits to the main guide.
- Six cards on the Usage tab and one on the Revenue tab, following the period control.

## Out of scope

- The iOS app itself, its privacy manifest, and the App Store privacy label.
- Turning tracking on (`EVENTS_ENABLED`), which is the owner's release gate.
- Schema changes and migrations. Every column already exists.
- Charts over time, driver-level views, and a fifth admin tab.
- Correcting `entrySource` on iOS shifts saved before this ships.

## Release gate (manual)

- Update the App Store privacy label and manifest before submitting an iOS build that sends
  these events (Usage Data > Product Interaction, Analytics, linked, not tracking).
- Full list of manual tasks: `blueprint/reference/app-store-submission-checklist.md`.

## Build loop

Build one step at a time, never the whole feature at once.

1. Plan mode lays out the step before any code.
2. The AI implements just that step.
3. It shows the diff (not full files); you read it and understand it.
4. You approve, then choose whether to commit a checkpoint or roll straight on.
   Checkpoints are optional; `/complete` makes the real feature-level commit at the end.

Never accept a step you haven't read. If a diff is too big to review, the step was too big, so split it.

## Build steps

- [x] **Step 1 - `POST /api/v1/events`** - add `app_opened` to the catalogue, a parser for the
  three iOS events that shares its checks with the browser parser, and the route. *Done when:*
  tests show each event is recorded once as `IOS` for the signed-in driver; an unknown name,
  a web-only event, or bad props gives `400`; a missing token gives `401`; a `userId` in the
  body is ignored; and a valid event gives `200` whether or not tracking is on.
- [x] **Step 2 - Correction fields** - read the optional fields in the start, end, session
  save, and shift create routes. *Done when:* tests show requests without the new fields
  behave and record as before; a malformed `capture` or `correctedFields` never blocks a save;
  `entrySource: "SCREENSHOT"` is stored on the shift with `importUsed: true`; `"MANUAL"`
  records `importUsed: false`; and any other `entrySource` gives `400`.
- [x] **Step 3 - iOS opt-out and policy** - `usageTracking` on profile GET and PATCH; say in
  the privacy policy that the iOS app's version is recorded. *Done when:* tests show GET
  returns it, PATCH changes only it, and a non-boolean gives `400`.
- [x] **Step 4 - iOS documentation** - `api-update-1.4-usage-events.md`, plus the main guide:
  version note, header, changed endpoints, client flows, settings, K5, and test checklist.
  *Done when:* every field, status code, and value in the docs matches the routes.
- [x] **Step 5 - Event loading and visit formulas** - `lib/services/admin-events.ts` (cached,
  leaves out internal accounts) and pure visit and source formulas. *Done when:* tests on
  fixed data cover the funnel, source priority, the Stripe-return exclusion, internal visits,
  and empty input.
- [x] **Step 6 - Visit cards** - "Website visits" and "Traffic sources" on the Usage tab, with
  the shared empty state. *Done when:* screenshots with seeded data, no data, and recording
  off show the right content, and the empty state says how far back the records go.
- [x] **Step 7 - App use and quality formulas** - active drivers and opens by client, iOS
  versions, capture completion, readings, corrections, cancels, discards, insight requests,
  and exports. *Done when:* tests on fixed data cover every formula in the table below,
  including zero denominators and the 30-minute edge.
- [x] **Step 8 - App use and quality cards** - "Web and iOS", "Odometer photos", "Screenshot
  imports", and "Insight requests and exports" on the Usage tab; correct the Entry method
  note about iOS screenshots. *Done when:* seeded figures on screen match hand counts, in both
  themes and at phone width, with no console errors.
- [x] **Step 9 - Checkout card** - the abandonment formula and a "Checkouts" card on the
  Revenue tab. *Done when:* tests show a start inside 24 hours is still pending, an activation
  within 24 hours completes it, and a later one doesn't; the seeded card matches.

## Files / areas

- `lib/events/catalogue.ts`, `lib/events/browser-events.ts`, `lib/events/app-events.ts` (new)
- `app/api/v1/events/route.ts` (new), `app/api/v1/sessions/{start,end,[id]/shift}/route.ts`,
  `app/api/v1/shifts/route.ts`, `app/api/v1/user/profile/route.ts`, `lib/api-input.ts`
- `app/privacy/page.tsx`, `blueprint/ios-conversion/`
- New: `lib/admin-events.ts`, `lib/admin-visits.ts`, `lib/admin-app-use.ts`,
  `lib/admin-checkout.ts`, `lib/services/admin-events.ts`, their tests, and the cards in
  `components/admin/`
- `app/admin/usage/page.tsx`, `app/admin/revenue/page.tsx`, `components/admin/EntryMethodCard.tsx`

## Data / contracts

**Load-bearing** (the iOS app builds on these; add to them, never rename or reuse):

| Request | New optional input | Meaning |
| --- | --- | --- |
| Any `/api/v1` call | header `X-Odometry-Client: ios/1.4.0` | App version (parsed since 24a) |
| `POST /events` | `{ name, props }` | `app_opened` (no props); `capture_opened` `{ kind, camera }`; `capture_retaken` `{ kind }` |
| `POST /sessions/start`, `/sessions/end` | `capture: { aiReadingKm, confidence }` | Same shape as the web |
| `POST /sessions/{id}/shift` | `correctedFields`: name[] or `null` | Array: a screenshot was used. `null`: none was. Absent: unknown |
| `POST /shifts` | `entrySource`: `MANUAL`, `SCREENSHOT`; `correctedFields`: name[] | Absent: stored as `MANUAL`, `importUsed` unknown |
| `GET`, `PATCH /user/profile` | `usageTracking`: boolean | The opt-out |

- `POST /events` returns `200 { accepted: true }` even when tracking is off or the driver opted
  out, and `400` for a bad event, so an iOS developer sees the mistake.
- `entrySource` is stored data, so a bad value is rejected. `capture` and `correctedFields`
  are analytics, so a bad value is ignored.

**Formulas.** Real drivers only. "Share" shows a percentage from 20 up, and only the counts below.

| Figure | Formula |
| --- | --- |
| Landing visits | Distinct `visitId` with `page_view` on `/` |
| Opened sign-up | Of those, visits that also viewed `/sign-up` |
| Created an account | Visits that viewed `/sign-up` and have `sign_up_submitted: created`, as a share of visits that viewed `/sign-up` |
| Visits by source | Entry page views on `/`, `/sign-in`, or `/sign-up`, by `utmSource`, else `referrerHost`, else direct |
| Accounts and paying by source | Web `created` events by their source; paying uses `subscriptionState` |
| Active drivers | Distinct `userId`: web from `page_view`, iOS from `app_active` or `app_opened` |
| Average per day | Distinct drivers in each 24-hour day counted back from now, averaged over the days records cover |
| Opens | Web: `page_view` with `entry` and a `userId`. iOS: `app_opened` |
| iOS versions | Each iOS driver's most recent version |
| Capture completion | `capture_opened` with a matching session event for that driver within 30 minutes, divided by openings at least 30 minutes old |
| Readable, low confidence | `odometer_read`: `read` of all; `low` of `read` |
| Corrected readings | `corrected` of session events with `method: photo` |
| Cancelled, discarded | Cancelled of started; discarded of ended |
| Screenshot fields corrected | `shift_saved` listing the field, of those with `importUsed: true` |
| Insight failures, turned away | `failed` of `created` + `failed`; distinct drivers with `limit_reached` |
| Checkouts not finished | `checkout_started` with no `STARTED` change within 24 hours, of starts at least 24 hours old |

## Testing

Vitest is configured (`npm test`), so logic ships with passing tests: the event parser and
route (1), route inputs (2, 3), and every formula (5, 7, 9). Cards ride on screenshots from a
seeded throwaway database plus `npx next build`.

## Notes for the AI

- **Never test against production**, and never run `npm run build`: it migrates the database
  in `.env`. Use pglite with `DIRECT_URL` inline, and `npx next build`.
- Reuse `track()`, `compareCapture`, `screenshotUse`, and `sanitizeCorrectedFields`.
- The iOS event route passes `client: "IOS"`, and never accepts a user, time, or version from
  the body.
- Signed-out visits have no account, so ours can only be left out when the same visit also
  carries an internal account.
- `app_active` repeats on every refresh: count distinct drivers, never rows.
- Empty cards say how far back records go, or that recording is off. They never show zeros
  for a time before tracking began.
- Records older than 13 months are deleted, so "all time" can't reach further back.
