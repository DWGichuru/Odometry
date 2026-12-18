# In-app tracking plan (`AppEvent`)

Reference plan, written 2026-12-18. Nothing here is built. Line numbers are from commit
`1dffc92`; recheck them when writing a spec.

**Audience:** whoever specs this with `/feature`.

## 1. Scope

This plan covers the dashboard metrics that only our own code can record:

- landing visits and traffic source
- web vs iOS
- sign-up and capture drop-off
- app opens and page views
- exports
- failed insights
- cancelled vs discarded shift sessions
- checkouts started and abandoned
- low-confidence odometer readings, and driver corrections to AI-read values

| Owned elsewhere | Where |
| --- | --- |
| App Store, Stripe, OpenAI cost, Vercel, Sentry, Resend data | External sources plan (subagent 2) |
| Subscription history, account deletions, `AiCall` (tokens, latency, API success), `ErrorEvent` | Data loss plan (subagent 3) |

**Boundary with `AiCall`:** `AiCall` answers "did the model call work, and what did it
cost?". `AppEvent` answers "did the driver get a usable result, and did they change it?".
Never compute API success or cost from `AppEvent`.

## 2. Constraints found in the code

1. **Local development points at production.** `.env` holds the production database, and
   `npm run build` runs `prisma migrate deploy` first. Tracking must be off by default
   outside production, and the migration must be developed against a separate database
   (section 10, step 1).
2. **Web and iOS share one service layer** (`lib/services/*`), but services receive only
   a `userId`, not the client.
3. **The web has no cancel button.** `cancelShiftSession` in `actions/shift-session.ts:35`
   has no caller in `app/` or `components/`. Only iOS can cancel an open session through
   `/api/v1/sessions/cancel`. Both platforms can discard a completed one.
4. **iOS screenshot imports are stored as `MANUAL`** (`app/api/v1/shifts/route.ts:146`,
   known issue K5 in the iOS guide). Feature-mix figures undercount screenshots until
   this is fixed.
5. **Low confidence is overstated.** See section 9.
6. **The privacy policy promises no analytics**, and promises an email before material
   changes. See section 8.

## 3. Decisions

| Decision | Choice | Why | Rejected |
| --- | --- | --- | --- |
| Storage | One append-only `AppEvent` table in Neon | Same database as the dashboard, no new data processor, joins to `User` | PostHog, GA4 or Vercel Analytics: another processor to disclose, and no direct join to our data |
| Event names | `String` column, typed catalogue in TypeScript | A new event needs no migration | Prisma enum: a migration per event. One table per event: too much schema |
| Server outcomes | Recorded on the server | Covers web and iOS, and can't be blocked or forged by a browser | Client events for everything |
| Page views | Small client component posting to `/api/events` | The root layout does not re-render on client navigation, and `/` may come from the service worker cache | Logging in layouts or `proxy.ts`: misses client navigation and counts prefetches |
| Visit identity | Random ID held in memory for one page load | No cookie or browser storage. Landing to sign-up uses `<Link>` (`app/page.tsx:49`, `285`, `300`), so the ID survives that funnel | Cookie or localStorage (device storage), hashed IP (personal data, changes on mobile) |
| Write timing | `after()` from `next/server` | Runs once the response is finished | Awaited write (adds latency); unawaited promise (can be lost when the function freezes) |
| Delivery | Best effort | Analytics can tolerate small losses | Queue or outbox: too much machinery at this size |

**Trade-off of in-memory visit IDs:** a reload starts a new visit, so the dashboard can
show visits but never "unique visitors".

## 4. Data model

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
  visitId       String?
  // A ShiftSession id. No relation: the session is deleted when its shift is saved.
  subjectId     String?
  props         Json        @default("{}")
  createdAt     DateTime    @default(now())

  user User? @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([name, createdAt])
  @@index([userId, createdAt])
  @@index([visitId])
  @@index([createdAt])
}
```

Add `appEvents AppEvent[]` to `User`.

- **Load-bearing:** the column set, and the event and property names in section 5. Add
  to them; do not rename or reuse them.
- **Timestamps** are set by the server. Client clocks are never accepted.
- **Account deletion:** `Cascade` removes all events tied to the account, matching the
  deletion promise in the privacy policy. Past activity totals therefore fall when
  someone deletes an account. Surviving counts of deletions belong to the data loss plan.
  `SetNull` was rejected because `visitId` and `subjectId` could still group a deleted
  person's rows.
- **Retention:** 13 months (395 days), enough for a year-on-year comparison. This is a
  proposal for the owner to confirm. A daily job deletes older rows in batches.
- **Retention job:** `GET /api/cron/prune-events`, scheduled in `vercel.json`, rejecting
  any request whose `Authorization` header is not `Bearer <CRON_SECRET>`.
  [Vercel sends that header automatically](https://vercel.com/docs/cron-jobs/manage-cron-jobs)
  and only runs cron on production. Once a day is within the Hobby limit according to
  search results; confirm the project's plan. Share one daily job with the other plans
  if they also need pruning.

## 5. Event catalogue

Types live in `lib/events/catalogue.ts` as a map from event name to property type, so
`track()` rejects wrong properties at compile time.

### 5.1 Events sent by the browser

Sent to `POST /api/events`. The server accepts only these names.

| Event | Trigger | Properties | Answers |
| --- | --- | --- | --- |
| `page_view` | New client component in `components/layout/AppShell.tsx:15`, which already reads `usePathname()` | `route`, `entry` (first view of the visit), `standalone` (installed app); on entry only: `referrerHost`, `utmSource`, `utmMedium`, `utmCampaign` | Landing visits, traffic source, web opens, page use |
| `capture_opened` | `app/capture/page.tsx:51`, once the camera resolves (line 65) or fails (lines 55, 67) | `kind` (`start`, `end`), `camera` (`ready`, `unavailable`) | Capture funnel, camera failures |
| `capture_retaken` | `handleRetake`, `app/capture/page.tsx:181` | `kind` | Photo quality friction |
| `checkout_returned` | `/billing` loaded with `?checkout=` (URLs set in `lib/stripe.ts:51-52`) | `result` (`success`, `canceled`) | Explicit checkout cancellations |

`kind` is read from an async search param (`app/capture/page.tsx:45`), so wait for it
before sending, or every end capture may be recorded as `start`.

### 5.2 Events recorded by the server

| Event | Trigger | Properties | Answers |
| --- | --- | --- | --- |
| `sign_up_submitted` | Every return path of `register` (`actions/auth.ts:10`) and `handleSignUp` (`app/api/v1/auth/sign-up/route.ts:29`) | `outcome` (`created`, `missing_field`, `weak_password`, `password_mismatch`, `invalid_country`, `email_exists`, `error`); on `created`, the visit's source fields | Sign-up drop-off, sign-ups by source and client |
| `app_active` | `GET /api/v1/sessions` (`app/api/v1/sessions/route.ts:6`), which iOS calls on launch and foreground | None | iOS daily active users without an app update |
| `app_opened` | iOS only, through `POST /api/v1/events` | None | iOS opens (after an app update) |
| `odometer_read` | `extractOdometerFromPhoto` (`lib/services/extraction.ts`) | `outcome` (`read`, `unreadable`, `implausible`, `unavailable`), `confidence`, `warnings` (codes) | Usable readings, low-confidence rate |
| `screenshot_read` | `extractShiftFromScreenshot`, same file | `outcome` (`read`, `unreadable`, `unavailable`), `missingFields` (names) | Usable imports, fields the AI misses |
| `shift_session_started` | `startShiftSession` success (`lib/services/shift-session.ts`) | `method` (`photo`, `typed`, `unknown`), `corrected`, `deltaBucket`, `confidence` | Capture completion, odometer corrections |
| `shift_session_ended` | `endShiftSession` success | Same | Same |
| `shift_session_cancelled` | `cancelShiftSession` success | `ageBucket` | Cancelled vs discarded |
| `shift_session_discarded` | `discardShiftSession`, where `count === 1` | None | Cancelled vs discarded |
| `shift_saved` | `actions/shifts.ts:99`, `app/api/v1/shifts/route.ts:167`, and `createShiftFromSession` success | `entrySource`, `importUsed`, `correctedFields` (names) | Saves by client, screenshot corrections |
| `insight_requested` | `generateTrendInsights` (`lib/services/insights.ts`) | `outcome` (`created`, `limit_reached`, `too_few_shifts`, `no_access`, `failed`) | Failed insights, demand beyond the cap |
| `export_downloaded` | After the file is built: `app/api/export/csv/route.ts:20`, `app/api/export/pdf/route.ts:25` | `format` (`csv`, `pdf`), `period` (`month`, `year`, `range`) | Export use |
| `checkout_started` | `createCheckoutUrl` success (`lib/services/billing.ts:79`) | None | Checkout starts by client |

Session events set `subjectId` to the session ID, so a start can be joined to its end,
cancel, discard or save even if hours pass.

**Notes**

- Do not emit `shift_saved` when the API returns an existing shift for a retry
  (`app/api/v1/shifts/route.ts:142` and the `P2002` branch). That would double count.
- `warnings` needs stable codes. `checkOdometerPlausibility` returns only display
  strings, so add a parallel `codes` array: `trip_meter`, `too_high`, `below_last`,
  `same_as_last`. Keep the strings, because iOS shows them as they are.
- `insight_requested: failed` covers an OpenAI error, an unparseable response and a save
  error. `AiCall` and `ErrorEvent` separate those causes.
- Adding `DISCARDED` to `SessionStatus` was rejected. It changes a shared enum for a
  question an event answers. Past `CANCELLED` rows cannot be split reliably: a row with
  `endOdometer` set was discarded, and one without it was cancelled, which is a usable
  backfill for the dashboard.

### 5.3 Measuring corrections

**Odometer.** Today the server never learns what the AI read, only what the driver
confirmed.

1. Add an optional `capture: { aiReadingKm, confidence }` to `startShiftSession` and
   `endShiftSession`. The web passes it from `handleConfirm`
   (`app/capture/page.tsx:189`).
2. Compare on the server with a pure function, then discard the AI value.
3. Store `corrected` and `deltaBucket` (`none`, `under_10`, `10_to_100`, `over_100`,
   in the driver's unit). Never store the readings.

**Compare whole display units, not kilometres.** The review field is prefilled with
`Math.round(displayReading)` (`app/capture/page.tsx:149`), so an untouched value can
already differ from the AI value by up to half a unit. Corrected means
`Math.round(toDisplay(ai)) !== Math.round(toDisplay(confirmed))`.

Treat `capture` as untrusted: if it is malformed, record `method: "unknown"` and let the
shift proceed.

**Screenshots.** The client holds both versions, across several screenshots. It sends
only the names of changed fields, checked against an allowlist: `platform`,
`amountEarned`, `tripsCompleted`, `date`, `startTime`, `endTime`, `endOdometer`. A field
the AI left empty counts as missing, not corrected.

- Web import: `handleSave` in `app/import/page.tsx:124`
- Web review: `handleSave` in `app/review-shift/page.tsx:70`

### 5.4 Properties that are never allowed

Names, emails, earnings, odometer readings, distances, shift times, images, AI text,
tokens, IP addresses, full user agents, full URLs, query strings and raw error messages.

- **Routes** are mapped to a fixed list, so `/shifts/abc/edit` becomes
  `/shifts/[id]/edit`. This matters most for `/verify-email` and `/reset-password`,
  whose URLs carry secret tokens. Unknown paths become `other`.
- **UTM values** must match `^[a-z0-9_-]{1,64}$` after lowercasing, or they are dropped.
- **Referrers** are reduced to a hostname. Our own host is dropped.

## 6. Web vs iOS

Add `resolveClient(headers)` in `lib/events/client.ts`:

1. A valid `X-Odometry-Client: ios/1.3.0` header gives `IOS` and that version.
2. Otherwise, an `Authorization: Bearer` header gives `IOS` with no version. Only the
   `/api/v1` clients use bearer tokens; the website uses cookies.
3. Otherwise `WEB`.

iOS sign-up has no bearer token, so `handleSignUp` passes `IOS` explicitly.

**What works before any iOS release:** iOS vs web on server events, `app_active`,
sign-ups, shifts, sessions, insights and checkouts.

**What the iOS app must change:**

| Change | Unlocks |
| --- | --- |
| Send `X-Odometry-Client` on every request | Results by app version |
| `POST /api/v1/events` with `app_opened` on foreground, and `capture_opened`, `capture_retaken` | Opens and the iOS capture funnel |
| Send optional `aiReading` (km) and `confidence` to `/sessions/start` and `/sessions/end` | iOS odometer corrections |
| Send optional `entrySource: "SCREENSHOT"` and `correctedFields` to `POST /shifts` | Fixes K5, iOS screenshot corrections |
| Update the privacy manifest and App Store label | Section 8 |

All additions are optional, so installed versions keep working. Older versions show as
`unknown`, never as "not corrected". Document the changes in
`blueprint/ios-conversion/api-implementation-guide.md`.

## 7. Recording safely

### 7.1 Server: `track()`

```ts
export function track<N extends EventName>(name: N, input: TrackInput<N>): void
```

1. Return at once unless `EVENTS_ENABLED === "true"`. Set it only in Vercel's Production
   environment. It is also the kill switch.
2. Schedule the write with `after()`. Read `headers()` inside the callback, which the
   bundled Next docs allow in Route Handlers and Server Functions.
3. Catch everything, including `after()` throwing outside a request (scripts and unit
   tests).
4. On failure, call `console.error` once. Do not use `alertOnFailure`: a database outage
   would flood Slack.

Facts from `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/after.md`:

- `after` still runs when the handler throws or calls `redirect`. `checkoutAction`
  redirects, so its event is safe.
- It runs within the route's maximum duration. A function killed at that limit can lose
  the event.
- In Server Components, `headers()` inside the callback throws. Do not call `track()`
  from pages.

Never call `track()` inside a Prisma transaction. Call it after the commit.

### 7.2 Browser: `POST /api/events`

- Send with `fetch(..., { keepalive: true })` and ignore the result. The service worker
  already skips non-GET and `/api/` requests (`app/sw.js/route.ts:45-49`).
- Take `userId` from `auth()` on the server. Never accept it from the body.
- Return `204` for every outcome, so the endpoint reveals nothing.
- Limits: 2 KB body, one event per request, known names only, unknown properties
  dropped, and `Origin` must match the site.
- Ignore user agents that identify themselves as bots. Many crawlers never run the
  script, but some do, so visit counts remain estimates.

**Abuse risk:** the endpoint is public and an `Origin` check can be forged by scripts.
There is no shared rate limiter in the stack (Redis is optional and unused). Before
launch, add a rate limit at Vercel's firewall if the plan includes one (unverified).
`EVENTS_ENABLED` is the fallback.

## 8. Privacy

This section describes product work. Items marked **confirm** need a privacy professional
or the owner; they are not legal conclusions.

### 8.1 Policy wording that conflicts

From `app/privacy/page.tsx`:

| Section | Current wording | Problem |
| --- | --- | --- |
| Short version | "we collect only what the app needs to track your shifts and bill your subscription. We don't sell your data, show ads, use analytics or tracking tools, or track you across other apps and websites." | Directly contradicted |
| 1, Technical information | "We use these logs only to run, secure, and debug the service." | Still true of hosting logs, but events need their own entry |
| 3, How we use it | No analytics purpose listed | Incomplete |
| 6, Retention | Lists what deletion removes, without events | Incomplete |
| 10, Changes | "If a change materially affects how we use your data, we'll email you before it takes effect." | **Email users before turning tracking on** |

### 8.2 Proposed replacement

**Short version:**

> We collect what the app needs to track your shifts and bill your subscription, plus
> basic records of how Odometry is used so we can fix problems and improve it. We keep
> those records ourselves. We don't sell your data, show ads, use third-party analytics
> tools, or track you across other apps and websites.

**New entry in section 1, Usage information:**

> We record which screens you open, whether you use the website or the iOS app and its
> version, and the result of actions such as signing up, reading a photo, exporting, or
> starting a checkout. We also record whether you corrected a value the AI read, but not
> the value itself. On your first page we record the website that referred you and any
> campaign name in the link. When you are signed in, these records are linked to your
> account. They never include your earnings, odometer readings, photos, or location. We
> delete them after 13 months.

**New bullet in section 3:**

> To understand how people use Odometry, such as which features are used and where people
> get stuck, so we can improve it.

**Section 6:** add "usage records" to the deletion list.

"Third-party analytics tools" must be rechecked against the external sources plan. If a
hosted analytics or error service is adopted, change this wording and the provider list.

### 8.3 Consent: confirm

- **Canada.** The privacy commissioner's
  [consent guidelines](https://www.priv.gc.ca/en/privacy-topics/business-privacy/collecting-personal-information/consent/gl_omc_201805/)
  ask for plain purposes and for separating those integral to the service from the rest.
  Confirm whether notice plus an opt-out is enough.
- **EU and UK.** Sign-up offers the UK and nine EU countries (`lib/countries.ts`). The
  in-memory design avoids cookies and browser storage, but confirm whether reading the
  referrer still falls under device-access rules, and the GDPR basis for linked events.
  France's regulator describes a
  [conditional exemption for audience measurement](https://www.cnil.fr/en/sheet-ndeg16-use-analytics-your-websites-and-applications),
  which includes telling users and letting them object.
- **Recommended:** ship an opt-out in Profile with the first release
  (`User.usageTracking Boolean @default(true)`, checked by the write). It costs little
  and covers the main condition in both sources. Change the default if advice requires
  opt-in.

### 8.4 App Store privacy label

[Apple's definitions](https://developer.apple.com/support/app-privacy-on-the-app-store/)
point to this change:

| Field | Answer |
| --- | --- |
| Data type | Usage Data, Product Interaction ("app launches, taps, clicks") |
| Purpose | Analytics |
| Linked to the user | Yes, because events carry the account ID |
| Used for tracking | No: nothing is combined with third-party data for advertising or given to a data broker |

- Apple says data collected "on an ongoing basis after an initial request for permission
  must be disclosed", so the optional-disclosure exception does not fit.
- **This applies to server-recorded iOS events too**, because "collect" means sending
  data off the device and keeping it longer than needed to serve the request. Update the
  label before enabling events, even without an app release.
- The matching privacy manifest keys are `NSPrivacyCollectedDataTypeProductInteraction`
  and `NSPrivacyCollectedDataTypePurposeAnalytics`, seen in
  [Unity's documentation](https://docs.unity.com/en-us/analytics/privacy-and-consent/apple-privacy-manifest).
  Check them against Apple's reference.
- The current label and manifest are not in this repo and were not checked.

## 9. Metrics

Apply the dashboard's shared exclusions (demo, test and admin accounts) to every metric.
Show counts beside percentages, and hide a percentage when the denominator is under 20.

| Metric | Formula |
| --- | --- |
| Landing visits | Distinct `visitId` with `page_view`, `route = "/"` |
| Visits by source | Visits grouped by the entry event's `utmSource`, else `referrerHost`, else `direct or unknown` |
| Landing to sign-up page | Visits with `/` then `/sign-up`, divided by visits with `/` |
| Sign-up page to account | Visits with `sign_up_submitted: created`, divided by visits with `/sign-up` |
| Trial-to-paid by source | Paying users divided by users, grouped by source on their `created` event |
| Active users by client | Distinct `userId` per day: web from `page_view`, iOS from `app_active` or `app_opened` |
| Web opens | `page_view` with `entry = true` and a `userId` |
| Capture completion | `capture_opened` followed by a matching session event for that user within 30 minutes, divided by `capture_opened` |
| Low-confidence rate | `odometer_read` with `confidence = low`, divided by `outcome = read` |
| Odometer correction rate | Session events with `corrected = true`, divided by those with `method = photo` |
| Screenshot correction rate, per field | `shift_saved` listing the field, divided by `shift_saved` with `importUsed = true` |
| Cancel rate | `shift_session_cancelled` divided by `shift_session_started` |
| Discard rate | `shift_session_discarded` divided by `shift_session_ended` |
| Insight failure rate | `failed` divided by (`created` + `failed`) |
| Unmet insight demand | Distinct users with `limit_reached` |
| Checkout abandonment | `checkout_started` with no activation in the subscription history within 24 hours, divided by `checkout_started` |

**Reading them correctly**

- `app_active` fires on every session refresh. Count distinct users per day, never rows.
- Checkout completion must come from the subscription history, not
  `checkout_returned: success`, which depends on the browser returning.
- iOS checkouts return to Safari, where the driver may be signed out, so
  `checkout_returned` is mostly a web signal.
- **Low confidence is inflated by rounding.** Saved readings are rounded to two decimals,
  but a new reading is compared unrounded. For whole-mile readings from 40,000 to 59,999,
  rereading the same number gave "lower than your last saved shift" 50% of the time in a
  calculation using the app's conversion factor. This affects a car that has not moved
  between shifts. Fix it first with `/fix`, by comparing rounded values, or the metric
  starts out wrong.

## 10. Build steps

Split into three features. Each step is one reviewable diff.

### Feature A: event foundation and server events

1. **Table and migration.** Add the model on a Neon branch or local database, with
   `DIRECT_URL` overridden. Never run `prisma migrate dev` against the current `.env`.
   *Done when:* the migration applies cleanly to the separate database and production is
   untouched. Use `npx next build` as build evidence, because `npm run build` migrates
   whatever `.env` points at.
2. **Catalogue, client detection and `track()`.**
   *Done when:* tests show that a disabled flag writes nothing, a failed write never
   rejects, wrong properties fail type checking, and each client rule resolves
   correctly.
3. **Session, insight, export and checkout events.**
   *Done when:* on the separate database, each action writes exactly one row, and every
   insight outcome is covered by a test.
4. **Photo, screenshot, shift and sign-up events**, including warning codes.
   *Done when:* tests cover each outcome, a retried API save writes no second event, and
   no stored property contains an amount, reading or email.
5. **Corrections.** Add the optional `capture` input and pure comparison helpers.
   *Done when:* tests show an untouched mile reading is not corrected, a changed digit
   is, and a malformed `capture` does not block the shift.
6. **Policy, opt-out and retention.** Update the policy and its date, add the Profile
   switch and the daily prune job.
   *Done when:* an opted-out user produces no rows, the job rejects a bad secret, and
   only rows older than 395 days are deleted.

**Release gate:** send the policy email, let it take effect, and update the App Store
label. Only then set `EVENTS_ENABLED=true`.

### Feature B: web visits and funnels

1. **`/api/events` with validation.**
   *Done when:* tests reject unknown names, oversized bodies, foreign origins and bad
   UTM values, and show that a `userId` in the body is ignored.
2. **Page view component.**
   *Done when:* in a browser, landing to sign-up gives two rows with one `visitId`,
   nothing is added to cookies or browser storage, and a reset link stores only
   `/reset-password`.
3. **Sign-up attribution.** Pass the visit ID and source in hidden form fields and
   validate them on the server.
   *Done when:* a sign-up from `/?utm_source=test` shows `test` on its `created` event.
4. **Capture and checkout events.**
   *Done when:* denying the camera records `unavailable`, and leaving Stripe's page with
   its back link records `canceled`.

### Feature C: iOS events and dashboard panels

1. **API additions** from section 6, plus the updated iOS guide.
   *Done when:* requests without the new fields behave as before, and tests cover both.
2. **Dashboard panels** for the metrics in section 9.
   *Done when:* formula tests pass on fixed data, and empty states say when tracking
   began instead of showing zero.

Unit tests cover the catalogue, validators, comparison helpers and formulas. UI and
browser behaviour use screenshots and build evidence, per `coding-standards.md`.

## 11. Proposed build-plan lines

- Product event tracking - record key web and iOS outcomes (sign-ups, photo readings,
  corrections, sessions, insights, exports, checkouts) in an `AppEvent` table, with a
  privacy policy update, opt-out and 13-month retention
- Web visit and funnel tracking - cookieless page views, traffic source, and sign-up,
  capture and checkout drop-off
- iOS event reporting and usage panels - API support for app version, opens and
  corrections, plus admin dashboard panels for the new metrics

## 12. Risks

| Risk | Mitigation |
| --- | --- |
| Test events or migrations reach production | Flag off by default, separate database |
| Tracking starts before users are told | Release gate in section 10 |
| Public endpoint is spammed | Strict validation, firewall limit, kill switch |
| Page views dominate table growth | 13-month pruning. If volume becomes a problem, shorten page view retention first |
| Extra writes compete for database connections | One short insert after the response. Watch connection use after launch |
| Small numbers look like trends | Show counts and hide weak percentages |

## 13. Open questions for the owner

1. Is 13 months the right retention period?
2. Is an opt-out enough, or should tracking be opt-in for some or all countries?
3. Should signed-in page views be linked to accounts? Unlinking them improves privacy but
   removes web active users and per-user funnels.
4. Which Vercel plan is in use? It decides cron and firewall options.
5. What does the current App Store privacy label declare?
6. Should the web also get a "cancel shift" action, as iOS has?

## 14. Evidence and gaps

- **Read in the repo:** all call sites above, the iOS guide, the privacy policy, and the
  bundled Next 16 `after` documentation.
- **Read on the source page:** Apple's privacy definitions.
- **From search results only:** Vercel cron behaviour, Canadian guidance, French
  guidance and the Unity manifest example. Open each page before relying on it.
- **Not verified:** Vercel firewall availability, and how EU device-access rules treat
  referrers. The UK changed its analytics consent rules in 2025 and sources disagreed on
  when they took effect, so check the ICO site.
- **Not run:** nothing was built, migrated or queried.
