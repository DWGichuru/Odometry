# Feature: Web visits and funnels (product event tracking, part 2)

**From build-plan:** feature 24b
**Status:** complete
**Plan:** `blueprint/reference/admin-dashboard/01-in-app-tracking-plan.md`, sections 3, 5.1, 5.4, 7.2, 8, and 10 (Feature B). This spec rechecked it against `16c9332`; where they differ, this spec wins.

## Goal

Record how people move through the website: which pages they open, where they came from, and
where they stop during sign-up, odometer capture, and checkout. It uses no cookies or browser
storage. Results go into the `AppEvent` table from 24a, behind the same `EVENTS_ENABLED` switch.

This feature only records. The dashboard panels that show the funnels are 24c.

## In scope

- `POST /api/events`: a public, strictly validated endpoint for four browser events:
  `page_view`, `capture_opened`, `capture_retaken`, `checkout_returned`.
- A random visit ID and the visit's source (referring host and UTM values), held only in
  memory for one page load.
- A page view recorder in `AppShell`.
- Sign-up attribution: `sign_up_submitted` from the web carries the visit ID, and its
  `created` outcome also carries the source.
- Privacy policy update for page views, visit IDs, and traffic source.

## Out of scope

- Admin panels, funnel formulas, and internal-account exclusions (24c).
- Anything for iOS: `/api/v1/events`, `app_opened`, iOS capture events (24c).
- Unique visitors. A reload starts a new visit, so only visits can be counted.
- Counting the web form's own checks. A password mismatch or empty field is caught in the
  browser and never reaches the server, so it looks like "opened sign-up, didn't submit".
- A shared rate limiter in code (see the release gate).
- Schema changes. `AppEvent.visitId` and its index already exist.

## Release gate (manual)

- **Policy first.** Step 6 must ship in the same deploy as the rest. If `EVENTS_ENABLED` is
  already `true` in Production, web visits start recording as soon as this deploys.
- **Rate limit.** Add a Vercel Firewall rate limit on `/api/events` if the project's plan
  includes one (not verified). `EVENTS_ENABLED` is the fallback if the endpoint is spammed.
- **EU and UK visitors (owner to confirm).** Opt-out was decided for feature 24, but
  signed-out visitors have no switch, and the plan (8.3) leaves open whether reading the
  referrer needs consent there.
- No driver email is needed: the app is not officially released.

## Build loop

Build one step at a time, never the whole feature at once.

1. Plan mode lays out the step before any code.
2. The AI implements just that step.
3. It shows the diff (not full files); you read it and understand it.
4. You approve, then choose whether to commit a checkpoint or roll straight on.
   Checkpoints are optional; `/complete` makes the real feature-level commit at the end.

Never accept a step you haven't read. If a diff is too big to review, the step was too big, so split it.

## Build steps

- [x] **Step 1 - Contracts and validation** - add the four events and `VisitSource` to
  `lib/events/catalogue.ts`; add `lib/events/routes.ts` (`ROUTES`, `toRoute(pathname)`) and
  `lib/events/browser-events.ts` (`parseVisitId`, `parseSource`, `parseBrowserEvent`); let
  `track()` accept and store `visitId`. *Done when:* tests show `/shifts/abc/edit` becomes
  `/shifts/[id]/edit` and unknown paths become `other`; every non-admin `app/**/page.tsx` is
  in `ROUTES`; an unknown event name, unlisted route, or non-UUID visit ID is rejected; a bad
  UTM value or referrer is dropped while the event is kept; unknown props are dropped; and
  `track()` writes `visitId`, or null when it isn't given.
- [x] **Step 2 - `POST /api/events`** - the route handler, following the rules in Data /
  contracts. *Done when:* tests show 204 with no event for a disabled flag, a missing or
  foreign `Origin`, a body over 2 KB, malformed JSON, a self-identified bot, and a failing
  `auth()`; a valid event is recorded once as `WEB`; and a `userId` in the body is ignored in
  favor of the session's.
- [x] **Step 3 - Page views** - `lib/events/visit.ts` (in-memory visit ID, source, and
  `sendEvent()`) and `components/layout/PageViews.tsx`, rendered by `AppShell`. *Done when:*
  in a browser against a non-production database, `/?utm_source=test` then the sign-up link
  gives exactly two rows with one `visitId`, only the first with `entry: true` and
  `utmSource: "test"`; a reload gives a new `visitId`; cookies, localStorage, and
  sessionStorage gain nothing; and `/reset-password?token=abc` stores `/reset-password` with
  no trace of the token.
- [x] **Step 4 - Sign-up attribution** - `SignUpForm` fills one hidden `visit` field on
  submit; `register` validates it and passes `visitId` on every outcome and the source on
  `created` only. *Done when:* tests show a missing, malformed, or oversized `visit` never
  blocks a sign-up, and the source appears only on `created`; in the browser, signing up from
  `/?utm_source=test` stores `test` on the `created` row, including after a first attempt
  that failed on the server.
- [x] **Step 5 - Capture and checkout events** - `capture_opened` and `capture_retaken` in
  `app/capture/page.tsx`; a small client component on `/billing` for `checkout_returned`.
  *Done when:* in the browser, allowing the camera records one `ready` row and denying it one
  `unavailable` row; `/capture?type=end` records `kind: "end"`; Retake records one row;
  `/billing?checkout=canceled` and `?checkout=success` each record one row, and a reload
  afterwards records no second one; `?checkout=already-subscribed` records none; and starting
  a shift by photo still works.
- [x] **Step 6 - Privacy policy** - update "Usage records" in section 1 of
  `app/privacy/page.tsx`, plus `LAST_UPDATED` if the date has changed. It must say that we
  record which pages are opened (including by signed-out visitors), the referring website and
  campaign name, and a random visit number kept only until the page is closed or reloaded,
  which links the pages someone viewed before signing up to their new account. It must also
  say that the Profile switch covers signed-in use only. Check that the short version and
  section 2 are still true. *Done when:* a screenshot shows the new wording and every claim
  matches steps 1 to 5.

## Files / areas

- New: `lib/events/routes.ts`, `lib/events/browser-events.ts`, `lib/events/visit.ts`,
  `app/api/events/route.ts`, `components/layout/PageViews.tsx`,
  `components/billing/CheckoutReturned.tsx`, and tests for the logic
- `lib/events/catalogue.ts`, `lib/events/track.ts`, `lib/events/track.test.ts`
- `components/layout/AppShell.tsx`, `components/auth/SignUpForm.tsx`, `actions/auth.ts`,
  `actions/sign-up-events.test.ts`
- `app/capture/page.tsx`, `app/billing/page.tsx`, `app/privacy/page.tsx`
- `components/dashboard/InstallBanner.tsx` (share its installed-app check with `PageViews`)

## Data / contracts

**Load-bearing** (24c reads these; add to them, never rename or reuse):

```ts
interface VisitSource {
  referrerHost?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
}
```

| Event | Props | Sent when |
| --- | --- | --- |
| `page_view` | `route`, `entry`, `standalone`; plus `VisitSource` when `entry` is true | The pathname changes. Query-only changes don't count. |
| `capture_opened` | `kind`: `start`, `end`; `camera`: `ready`, `unavailable` | Once per opening, when the camera starts or fails |
| `capture_retaken` | `kind` | Retake is tapped on the review sheet |
| `checkout_returned` | `result`: `success`, `canceled` | `/billing` loads with that `?checkout=` value |
| `sign_up_submitted` (existing) | adds `VisitSource`, on `created` only | As in 24a |

**Request:** `POST /api/events` with `{ name, visitId, props }`, always answered with an empty
`204`.

- **Accept only if:** `EVENTS_ENABLED` is `"true"`, the `Origin` host equals the request's
  `Host`, the body is at most 2 KB, and the user agent doesn't name itself as a bot.
- **`userId`** comes from `auth()`. The browser never supplies a user, client, or time.
- **`visitId`** must be a UUID.
- **UTM values** are lowercased and must match `^[a-z0-9_-]{1,64}$`, or they are dropped.
- **`referrerHost`** is a lowercase hostname only. The browser omits our own host.
- **Routes:** the browser maps the path before sending, so raw paths never leave it. The server
  accepts only names in `ROUTES`. Admin pages and 404s are `other`.

**Sign-up field:** hidden input `visit`, holding JSON `{ visitId, source }`, at most 1 KB,
checked with the same functions as the endpoint.

**Reading the data in 24c:**

- Returning from Stripe is a full page load, so it starts a new visit whose referrer is
  Stripe. Count traffic sources from visits that enter on `/`, `/sign-in`, or `/sign-up`, and
  join `checkout_returned` to `checkout_started` by `userId`, not `visitId`.
- `canceled` counts only Stripe's own back link. Closing the tab or using the browser's Back
  button records nothing, so measure abandonment against subscription history.
- Someone who leaves while the camera prompt is open has a `/capture` page view but no
  `capture_opened`.
- An installed app resumed from the background doesn't reload, so one visit can span days.

## Testing

Vitest is configured (`npm test`), so logic ships with passing tests:

- Route mapping, validators, event parsing, and `track()` with `visitId` - step 1
- The endpoint's accept and reject rules - step 2
- Sign-up attribution, extending `actions/sign-up-events.test.ts` - step 4

`visit.ts`, `PageViews`, and steps 3, 5, and 6 ride on browser evidence, the stored rows, and
`npx next build`. `npm test` must be green before each step is approved.

## Notes for the AI

- **Never test against production.** `.env` holds the production database. Set
  `EVENTS_ENABLED=true` and a dev-branch or pglite `DIRECT_URL` inline, and build with
  `npx next build`, not `npm run build`, which migrates whatever `.env` points at.
- Reuse `track()`, so the opt-out, `after()` write, and failure handling stay in one place.
  The endpoint passes `client: "WEB"`, so a forged bearer header can't record as iOS.
- The endpoint must never throw: `onRequestError` would add public junk to the error counts.
- The browser always sends and the server decides, so the kill switch works without a reload.
- `sendEvent()` uses `fetch` with `keepalive: true`, ignores the result, and swallows errors.
  If `crypto.randomUUID` is missing (plain HTTP on a local network), it sends nothing.
- React Strict Mode runs effects twice in development. Guard `page_view`, `capture_opened`,
  and `checkout_returned` so each still sends once.
- Child effects run before `AppShell`'s, so the visit must initialize on first use, whichever
  event comes first. `entry` belongs to the first `page_view`, not the first event.
- Capture `kind` comes from an async search param and defaults to `start`. Wait for it before
  sending, without restarting the camera. `cameraReady` is also set by `onLoadedMetadata`, so
  don't use it alone as the trigger.
- After sending `checkout_returned`, remove the query with `window.history.replaceState` so a
  reload doesn't count again.
- Fill the hidden `visit` input in the form's existing `onSubmit` handler, not during render.
  A random ID in rendered HTML causes a hydration mismatch, and React resets uncontrolled
  fields after each action.
- The bot check must not match CUBOT, an Android phone brand whose name contains "bot".
- Never store: names, emails, tokens, full URLs, query strings, IPs, or user agents.
