# Data loss plan (admin dashboard, reference 3 of 3)

Status: proposal for review, researched 2026-12-18 against commit `1dffc92`. Nothing
here is built. Line numbers refer to that commit.

Scope: facts the app already sees and then throws away. Product events (`AppEvent`)
belong to reference 1, vendor data sources to reference 2. No production data was
queried, so nothing here states how many rows are affected.

## 1. Summary

| Rank | Capture | Why this order | Recoverable later? |
| --- | --- | --- | --- |
| 1 | Anonymous counters for sign-ups and deletions (`DailyMetric`) | Nothing else can rebuild a deleted account | No |
| 2 | Subscription history (`SubscriptionEvent`) | Churn, MRR history, cancel intent, refunds | Partly, with time limits |
| 3 | AI calls (`AiCall`) | Cost and photo-reading success | Cost partly (vendor), outcomes no |
| 4 | Errors (`ErrorEvent`) | Reliability trend; also fixes a privacy leak | Mostly no |

Two existing problems should be fixed before, or separately from, this work:

- **Raw AI text goes to Slack.** See section 6. It is small and independent: do it first.
- **Late Stripe events can overwrite newer state.** See section 4. History recorded on
  top of a wrong status is a wrong history.

## 2. Write paths today

### Subscription

| Write | Location | What is lost |
| --- | --- | --- |
| Trial start, web | `actions/auth.ts:52-68` | Nothing while the account exists |
| Trial start, API | `app/api/v1/auth/sign-up/route.ts:74-90` | Same |
| Trial start, adapter hook | `auth.ts:57-82` | Appears unreachable: only the Credentials provider remains, and it does not use the adapter's create path |
| Stripe customer link | `actions/auth.ts:72`, `sign-up/route.ts:98`, `lib/services/billing.ts:56` | Replaced customer ID |
| Checkout completed | `app/api/stripe/route.ts:57-86` | Event ID, amount, promotion code, previous status |
| Stripe updated | `route.ts:88-92` via `syncSubscription` (`:29-37`) | Previous status, `cancel_at_period_end`, reason |
| Stripe deleted | `route.ts:94-101` | Cancellation reason and timing |
| Invoice paid / failed | `route.ts:103-123` | Amount, attempt, recovery from past due |
| Trial will end | `route.ts:125-127` | Ignored |
| Apple notification | `app/api/apple/notifications/route.ts:66-113` | Type, subtype, UUID, price, renewal info |
| Apple app sync | `app/api/v1/billing/apple/transactions/route.ts:48-90` | Same |
| Both Apple paths write in | `lib/services/apple-billing.ts:42-71` | Previous status; skipped updates leave no trace |
| Lifetime-free grant | Only `prisma/demo-user.ts:93` | No app path exists, so real grants appear to be manual and have no date |

### Deletion

Both `actions/account.ts:7` and `app/api/v1/user/route.ts:25` call
`lib/services/account.ts:7-52`. It deletes the Stripe customer first, then the `User`
in a transaction (`:46-49`). Every related row cascades. `prisma/demo-user.ts:81` and
`tests/teardown.ts:16` delete users directly and must not be counted.

### AI

`lib/openai.ts:34-87` (vision) and `:147-185` (chat) return only `content`. Token
usage, model and request ID are dropped. Callers:

- `lib/services/extraction.ts:59` (screenshot) and `:91` (odometer)
- `lib/services/insights.ts:88` (insights)

### Errors

All `alertOnFailure` callers end in `lib/alert.ts:3-22`: console plus an optional Slack
message. Callers by area:

- **Billing:** `app/api/stripe/route.ts:130`; `app/api/apple/notifications/route.ts:61,78,95,105,108`; `app/api/v1/billing/apple/transactions/route.ts:24,60,80,83`; `lib/services/billing.ts:67,72,102,107`; `lib/services/apple-billing.ts:65`
- **AI:** `lib/services/extraction.ts:61,93`; `lib/services/insights.ts:90,96,111`
- **Accounts and email:** `actions/auth.ts:78,85`; `sign-up/route.ts:103,110`; `actions/verify-email.ts:48`; `actions/password-reset.ts:45`; `actions/profile.ts:53`; `app/api/v1/user/profile/route.ts:89`; `lib/services/account.ts:40`
- **Shifts:** `actions/shifts.ts:95,159,184`; `app/api/v1/shifts/route.ts:178`; `app/api/v1/shifts/[id]/route.ts:91,119`; `lib/services/shift-session.ts:99,136,172,194,295`
- **Export:** `app/api/export/csv/route.ts:30`; `app/api/export/pdf/route.ts:27`

Failures that reach neither Slack nor any table:

- Unhandled API errors: `lib/api-auth.ts:91` logs to the console only.
- Uncaught page and server action errors.
- Rejected webhook signatures: `app/api/stripe/route.ts:52` and
  `app/api/apple/notifications/route.ts:59`. A wrong webhook secret would look like silence.

## 3. Deleted accounts and daily counters

### What is lost

Sign-ups, shifts, subscription and insights all vanish, so past sign-up and retention
figures shrink and improve whenever someone leaves. Today you cannot answer: how many
people ever signed up, how many deleted, whether they had paid, or how long they stayed.

**Past recovery:** very limited. Stripe says deleted customers can still be retrieved
([docs](https://docs.stripe.com/api/customers/delete)) and canceled subscriptions of
deleted customers can be listed ([docs](https://docs.stripe.com/api/subscriptions/list)).
That could yield a manual total. Do not import those rows: it would recreate a record of
people who asked to be deleted. Apple-only and trial-only deletions may leave nothing.

### Model

Use counters, not one row per deleted person. At this app's size, a row holding sign-up
month, plan and shift count could still single someone out.

```prisma
/// Aggregate only. Never store an ID, email or free text in `dimension`.
model DailyMetric {
  day       DateTime @db.Date
  metric    String
  dimension String   @default("")
  value     Float
  updatedAt DateTime @updatedAt

  @@id([day, metric, dimension])
  @@index([metric, day])
}
```

Days are UTC. Metric names and allowed dimensions live in one typed constant.

| Metric | Kind | Dimension |
| --- | --- | --- |
| `signups` | Counter | none |
| `account_deletions` | Counter | none |
| `account_deletions_by_cohort` | Counter | Sign-up month, `2026-12` |
| `account_deletions_by_stage` | Counter | `trial`, `expired`, `paid`, `past_due`, `canceled`, `lifetime` |
| `account_deletions_by_shifts` | Counter | `0`, `1-4`, `5-19`, `20+` |
| `sub_started`, `sub_renewed`, `sub_canceled`, `sub_recovered` | Counter | `STRIPE`, `APPLE` |
| `active_paid`, `past_due`, `active_trials`, `total_users` | Daily snapshot | Provider where relevant |
| `ai_calls`, `ai_cost_micros` | Rollup | `kind:outcome`, `kind` |

Keep deletion dimensions separate. Do not combine cohort, stage and shifts in one key.

### Write points

- **Sign-up:** increment `signups` in the same transaction as `user.create` at
  `actions/auth.ts:52` and `sign-up/route.ts:74`. One shared helper, two callers.
- **Deletion:** turn `lib/services/account.ts:46-49` into an interactive transaction:
  lock the `Subscription` row, read stage and shift count, increment the counters, delete
  the tokens and user. Read the stage before calling Stripe as well, because the Stripe
  cancellation webhook can arrive between the two.
- If the locked row is still active, increment `sub_canceled` too. If the webhook got
  there first, it already did, so the total stays right.
- **Daily snapshot:** a protected cron route writes the snapshot metrics with an upsert,
  so a repeat run is harmless.

Counters use one atomic statement: `INSERT ... ON CONFLICT DO UPDATE SET value =
"DailyMetric".value + EXCLUDED.value`. Scripts and tests bypass the helper, so they are
not counted. Exclude internal accounts with the same helper the dashboard uses.

**If the write fails:** statistics must not block sign-up or deletion. A failed statement
aborts a Postgres transaction, so retry the whole transaction once without the counter
and record the error. Accept the undercount.

**Cron:** Vercel documents a once-per-day minimum on Hobby with hour-level precision
([limits](https://vercel.com/docs/cron-jobs/usage-and-pricing)) and secures calls with
`CRON_SECRET` ([guide](https://vercel.com/docs/cron-jobs/manage-cron-jobs)). Search
results also described a newer Schedules product, so recheck both before building. A
missed day stays a gap; show it as a gap, not a zero.

**Retention:** indefinite, since rows are aggregates. See the legal note in section 8.

### Metrics unlocked

- All-time sign-ups = sum of `signups` since launch of the counter, plus `User` rows older than it
- Cohort size = surviving users in cohort + deletions for that cohort
- Deletion rate = deletions by cohort / cohort size
- Paid deletion share = deletions at stage `paid` / all deletions

**Still unanswerable:** how active a deleted user was in week 4. Retention can use the
true cohort size, but deleted drivers count as not retained in every week, including
weeks when they were active. Fixing that needs weekly cohort counters, a later option.

## 4. Subscription history

### What is lost

Each webhook overwrites `status` and `currentPeriodEnd`. You cannot answer: MRR last
month, churn rate, voluntary versus failed-payment churn, past-due recovery, refunds,
average paid lifetime, or how many people turned off renewal but still have access.

That last one is the earliest churn signal and it is already in both feeds:

- Stripe sends `cancel_at_period_end`; `syncSubscription` ignores it.
- Apple sends `DID_CHANGE_RENEWAL_STATUS`; `lib/apple-subscription.ts:35-39` keeps only the period.

Refunds are also hidden. Apple `REFUND` becomes plain `canceled`
(`lib/apple-subscription.ts:41`), and no Stripe refund event is handled.

### Recovering the past

| Source | Reach | Use |
| --- | --- | --- |
| Stripe events | 30 days through the list endpoint ([docs](https://docs.stripe.com/api/events/list)) | Exact recent transitions |
| Stripe subscriptions | Canceled ones included with a status filter ([docs](https://docs.stripe.com/api/subscriptions/list)) | Start, end and cancellation dates |
| Stripe invoices | Retention not verified | Paid amounts and renewals |
| Apple notification history | Past 180 days in production ([docs](https://developer.apple.com/documentation/appstoreserverapi/get-notification-history)); requires V2 notifications to have been enabled, per a developer forum report | Full transitions |
| Apple transaction history and statuses | Per original transaction ID ([docs](https://developer.apple.com/documentation/appstoreserverapi/get-all-subscription-statuses)) | Older purchases and current state |

Apple support was committed on 2026-11-27. If production notifications began then, the
first would leave the 180-day window around 2027-05-26. Stripe's 30-day window is already
rolling, but subscriptions and invoices should cover most of the gap.

Apple backfill needs App Store Server API credentials, which are not in `.env.example`.
Sandbox history appears to have a shorter window (reported as 30 days, not verified) and
should not be imported anyway.

### Model

```prisma
enum SubscriptionEventSource {
  STRIPE_WEBHOOK
  APPLE_NOTIFICATION
  APPLE_SYNC
  BACKFILL
  ADMIN
}

enum SubscriptionEventKind {
  STARTED
  RENEWED
  RENEWAL_OFF
  RENEWAL_ON
  PAYMENT_FAILED
  RECOVERED
  CANCELED
  REFUNDED
  LIFETIME_GRANTED
  OTHER
}

model SubscriptionEvent {
  id             String                  @id @default(cuid())
  subscriptionId String
  source         SubscriptionEventSource
  /// Stripe event ID, Apple notificationUUID, or a key built from the transaction.
  sourceEventId  String
  sourceType     String
  kind           SubscriptionEventKind
  provider       BillingProvider?
  fromStatus     SubscriptionStatus?
  toStatus       SubscriptionStatus?
  /// False when ownership or ordering rules skipped the update.
  applied        Boolean
  reason         String?
  /// Millionths of the currency unit, so Stripe and Apple amounts share a scale.
  amountMicros   BigInt?
  currency       String?
  periodEnd      DateTime?
  environment    String?
  occurredAt     DateTime
  createdAt      DateTime                @default(now())

  subscription Subscription @relation(fields: [subscriptionId], references: [id], onDelete: Cascade)

  @@unique([source, sourceEventId])
  @@index([subscriptionId, occurredAt])
  @@index([kind, occurredAt])
}
```

`Subscription` gains the back-relation only. Notes:

- `reason` holds a value from a fixed list: Stripe's cancellation reason, or Apple's
  `expirationIntent` (customer canceled, billing error, price increase, unavailable,
  other). Never store Stripe's free-text cancellation comment.
- Apple `price` is in milliunits, so multiply by 1,000. Stripe uses the currency's
  smallest unit, so two-decimal currencies multiply by 10,000. Handle zero-decimal currencies.
- Do not store raw payloads. They carry more personal data than these metrics need.
- Checkout allows promotion codes (`lib/stripe.ts:54`), so paid amounts can be below
  $3.99. Record the real amount.
- Trial start and expiry need no event: `User.createdAt` and `freeTrialEndsAt` persist.

### Write points

1. `app/api/stripe/route.ts`: one `recordAndApply` helper used by each case. Make
   Stripe network calls before opening the transaction.
2. `lib/services/apple-billing.ts:42`: accept an event descriptor from both routes.
   Record skipped updates with `applied: false`.
3. `lib/apple-subscription.ts`: a pure function maps type, subtype and renewal info to
   `kind` and `reason`. `renewalInfo` is already decoded at `lib/apple.ts:83`.

In one transaction: lock the `Subscription` row, insert the event and skip duplicates,
stop if it existed, update the subscription, store `fromStatus` and `toStatus`, then
increment `DailyMetric`.

### Idempotency and ordering

- **Duplicates:** the unique key absorbs retries. Apple retries reuse the same
  `notificationUUID`, per an [Apple forum thread](https://developer.apple.com/forums/thread/756151).
  Because event and update commit together, a failed attempt leaves no row and its retry runs normally.
- **Two sources, one purchase:** an Apple purchase can arrive through the app sync and
  as `SUBSCRIBED`. Both rows are kept. Count transitions from `fromStatus` to `toStatus`,
  not raw rows, so the second adds nothing. For renewals and revenue, use
  `APPLE_NOTIFICATION` rows only, not `APPLE_SYNC`.
- **Two Stripe events, one purchase:** checkout, update and invoice events overlap. Take
  revenue only from `invoice.paid`.
- **Ordering:** Stripe does not guarantee delivery order
  ([docs](https://docs.stripe.com/webhooks#event-ordering)). Sort reports by `occurredAt`.
- **Existing bug:** `appleLastEventAt` guards Apple, but Stripe has no guard. A late
  `invoice.paid` after `customer.subscription.deleted` sets a canceled user back to
  `active`. Fix it first with `/fix`: fetch the current subscription from Stripe and write
  that state instead of inferring status from the event.
- **Early events:** `invoice.paid` can arrive before checkout links the subscription ID,
  and then matches no row. Look up by customer ID as a fallback so the payment is recorded.
- **Unknown users:** Apple keeps sending events after an account is deleted. Do not
  store them. Count `apple_unknown_user` in `DailyMetric`.

### If the write fails

Paid access matters more than history. If the combined transaction fails on the history
insert, run today's update alone, raise an alert, and return success. Keep returning 500
when the subscription update itself fails, so the provider retries. The unique violation
on `appleOriginalTransactionId` must still reach its current handler: match on the
constraint, not just on `P2002`.

### Retention and deletion

Keep events for the life of the account, then cascade delete. Counters already hold the
anonymous totals, so past churn does not change. Setting the link to null instead would
leave provider IDs that can be matched back to a person.

### Metrics unlocked

Exclude Apple sandbox, internal and lifetime-free accounts throughout.

- MRR on day D = sum of the latest paid amount for each subscription active on D, per currency. No currency mixing.
- Monthly churn = subscriptions canceled in the month / subscriptions active at its start
- Involuntary share = cancellations with a billing reason / all cancellations
- Recovery rate = `past_due` to `active` transitions / entries into `past_due`
- Cancel intent = latest renewal event is `RENEWAL_OFF` and status is still active
- Trial conversion = users whose first paid event exists / users whose trial ended in the period
- Refund rate = refunds / paid events

Amounts are gross. Fees and net proceeds come from the vendor sources in reference 2.

## 5. AI calls

### What is lost

Tokens, latency, request ID and outcome. You cannot answer: how often a photo is read
correctly the first time, what an active driver costs, or whether a prompt change helped.

**Past recovery:** OpenAI's organization costs endpoint can give past spend
([docs](https://developers.openai.com/api/reference/resources/organization/subresources/audit_logs/methods/get_costs)),
covered in reference 2. Success, latency and confidence cannot be recovered. Saved
`Insight` rows give a floor for successful insight calls.

### Model

```prisma
enum AiCallKind {
  SCREENSHOT
  ODOMETER
  INSIGHT
}

enum AiCallOutcome {
  OK
  LOW_CONFIDENCE
  UNREADABLE
  IMPLAUSIBLE
  PARSE_FAILED
  UPSTREAM_ERROR
}

model AiCall {
  id               String        @id @default(cuid())
  kind             AiCallKind
  outcome          AiCallOutcome
  model            String
  promptTokens     Int?
  cachedTokens     Int?
  completionTokens Int?
  costMicros       Int?
  durationMs       Int
  httpStatus       Int?
  isInternal       Boolean       @default(false)
  createdAt        DateTime      @default(now())

  @@index([createdAt])
  @@index([kind, createdAt])
}
```

There is deliberately no `userId`. Cost per active driver needs only the two totals. The
cost is that you cannot find one abusive account from this table; see open questions.
Never store images, prompts, responses, readings or amounts.

### Write points

1. `lib/openai.ts`: return `{ content, model, usage, durationMs }`. Throw a typed
   `OpenAIError` carrying status, duration and any usage, without the response body.
2. `lib/services/extraction.ts` and `lib/services/insights.ts`: record one row after the
   outcome is known. Every return path after the call needs exactly one row.
3. `parseExtractionResponse` returns the same empty result for malformed JSON and an
   unreadable image. Expose which one occurred, or report both as `UNREADABLE`.

The vision functions are mocked as strings in `lib/services/services.test.ts`,
`actions/odometer-extract.test.ts` and `actions/insights.test.ts`. Those mocks change too.

Await the insert: it is small next to a model call. Next.js also offers `after()` for
work once the response is sent ([docs](https://nextjs.org/docs/app/api-reference/functions/after)),
but it adds a request-scope dependency to the services. A failed insert is caught and
logged, and never changes the driver's result.

**Cost:** use a price table in code with an effective date. OpenAI's model page lists
`gpt-4o-mini` at $0.15 input, $0.075 cached input and $0.60 output per million tokens
([source](https://developers.openai.com/api/docs/models/gpt-4o-mini)). Check it again when
building. Dollars per million tokens equals micro-dollars per token:

`costMicros = (prompt - cached) * 0.15 + cached * 0.075 + completion * 0.60`

This assumes `prompt_tokens` includes cached and image tokens. Third-party sources support
the first; the second is not verified. Reconcile the first month with OpenAI's bill.

**Retention:** 90 days of rows, with daily totals kept in `DailyMetric`. The cron rolls up
a day before deleting it. No deletion work is needed because rows carry no user link.

### Metrics unlocked

- First-read success = `OK` / all calls, by kind. `LOW_CONFIDENCE` is shown separately.
- Upstream failure rate = `UPSTREAM_ERROR` / all calls
- Cost per weekly active driver = weekly cost / drivers with a shift that week
- Median and 95th percentile duration, by kind

Whether drivers correct a reading is a product event: see `AppEvent` in reference 1.

**Found while tracing:** failed insight parses save no `Insight`, so they do not use the
monthly cap of 5 (`lib/services/insights.ts:94-98`). A driver can retry a paid call without
limit. The OpenAI requests also set no timeout.

## 6. Errors

### Privacy problem to fix first

`lib/services/insights.ts:96` sends `new Error(rawResponse)` to `alertOnFailure`. The
insights prompt asks the model to address the driver by name and discuss their earnings,
so that text can reach Slack and the logs. `lib/openai.ts` also puts the whole OpenAI
error body in its message (screenshot, odometer and chat paths).

The privacy policy says Slack "Receives internal error alerts, which contain technical
error details." Driver names and earnings advice are not technical details.

Fix: send a fixed message plus safe facts such as response length, and scrub in
`lib/alert.ts` as a second layer. Removing messages already in Slack is a manual task for
the owner.

### What is lost

Console output expires. Vercel documents runtime log retention of 1 hour on Hobby, 1 day
on Pro and 30 days with Observability Plus
([docs](https://vercel.com/docs/logs/runtime)). The plan in use was not checked. Slack
messages can be searched but not charted. **Past recovery:** manual counts from Slack only.

### Model

```prisma
/// One row per error per day, so a failure loop cannot fill the table.
model ErrorEvent {
  day         DateTime @db.Date
  fingerprint String
  context     String
  errorName   String
  errorCode   String?
  count       Int      @default(1)
  firstAt     DateTime @default(now())
  lastAt      DateTime @default(now())

  @@id([day, fingerprint])
  @@index([lastAt])
}
```

`fingerprint` is a hash of context, error name and code.

### Scrubbing

Do not store the message at all. Store only:

- **Context:** the fixed string each caller passes. All current callers use constants; a
  typed union keeps it that way.
- **Name:** the error class.
- **Code:** a Prisma, Stripe or HTTP code that matches `^[A-Za-z0-9_.-]{1,64}$`, else null.

Slack keeps a short message after scrubbing: remove emails, bearer tokens, JWTs, secret
key prefixes, connection strings, long IDs and base64 runs, then cap it at 200 characters.
Scrubbing by pattern is a backup. It cannot recognize a person's name, so callers must not
pass user or model text.

### Write points

1. `lib/alert.ts`: console, then `ErrorEvent`, then Slack. Run both writes with separate
   error handling, so a database outage still reaches Slack.
2. `lib/api-auth.ts:91`: route unhandled errors through it. Several services alert and then
   rethrow, so mark handled error objects in a `WeakSet` to avoid counting them twice.
3. New `instrumentation.ts` with `onRequestError`, which Next.js calls for server errors
   ([docs](https://nextjs.org/docs/app/api-reference/file-conventions/instrumentation)).
   Store `routePath`, never `request.path` (it can hold tokens) or headers. React may
   replace the error object, so the `WeakSet` can miss some duplicates.
4. Rejected webhook signatures: count in `DailyMetric` as `webhook_rejected` by provider.
   No Slack alert, because anyone can call those URLs.

The recorder must never call `alertOnFailure`, or a database failure would loop.

**Retention:** 180 days. Rows hold no user data, so account deletion needs no change.

### Metrics unlocked

- Errors per day by context, and new fingerprints not seen in the last 30 days
- Webhook health = failures and rejections per day by provider
- An error *rate* needs request counts, which come from Vercel (reference 2)

## 7. Other losses checked

| Finding | Matters? | Decision |
| --- | --- | --- |
| Cancelled and discarded sessions share `CANCELLED` | No real loss | Already separable: cancel only touches `OPEN` rows, so `endedAt` is null; discard only touches `COMPLETED` rows, so it is set. No migration. |
| Session row deleted on save | Low | The shift keeps readings and times. Only review delay is lost. Skip. |
| Deleted shifts | Low to medium | Can make an activated driver look inactive. The policy promises immediate removal, so keep nothing. A "first shift" product event could cover it (reference 1). |
| Failed insights | Medium | Covered by `AiCall`. |
| Webhook payloads | Medium | Covered by `SubscriptionEvent`. Do not archive payloads. |
| Trial start and expiry | None | Dates persist. Expired trials keep the status `trialing`, so always check the date. |
| Lifetime-free grants | Low | At most 5. Add `LIFETIME_GRANTED` events by hand if dates matter. |
| Past-due recovery | High | Covered by transitions. |
| Web or iOS origin | High | Not recorded anywhere, and not recoverable. Owned by reference 1. |
| Stripe `paused`, `incomplete`, `unpaid` | Medium | `mapStripeStatus` turns all into `past_due`. Keep the original in `sourceType` or `reason`. |
| Currency or unit changes | Low | Only the latest value is kept. Skip. |
| Verification and reset tokens | Low | Skip; `emailVerified` persists. |

## 8. Privacy

### Text that constrains this work

From `app/privacy/page.tsx`, last updated November 11, 2026:

- "We don't sell your data, show ads, use analytics or tracking tools, or track you across other apps and websites."
- "We use these logs only to run, secure, and debug the service."
- "Deletion is permanent. It immediately removes your profile, shifts, in-progress shifts, insights, and sign-in data from our database."
- Subscription data is described as the trial end date, status, renewal date and the Stripe IDs.
- "If a change materially affects how we use your data, we'll email you before it takes effect."

The policy also does not mention Apple as a payment provider, although Apple billing
ships today. That gap exists regardless of this plan.

### Proposed wording

Draft for review, not legal advice:

- **Collect:** "We keep a history of changes to your subscription, such as when it started,
  renewed, failed to renew, or ended, and the amount charged."
- **Use:** "To understand how Odometry is used and how well it works, using totals such as
  sign-ups, cancellations, and photo-reading success."
- **Technical:** "We record the type and number of errors, and the cost, speed, and result
  of AI requests. These records don't contain your name, photos, or shift details."
- **Deletion:** "We also delete your subscription history. We keep totals, such as how many
  accounts were deleted in a month, that don't contain your name, email, or account ID."
- **Short version:** replace "use analytics or tracking tools" with "use third-party
  analytics or advertising trackers". Coordinate with reference 2: this is true only if no
  such tool is added.
- **Providers:** add Apple.

### Confirm with a qualified adviser

- Whether low-count totals are truly anonymous. Canada's privacy regulator found in 2026
  that removing direct identifiers was not enough on its own
  ([PIPEDA Findings 2026-001](https://www.priv.gc.ca/en/opc-actions-and-decisions/investigations/investigations-into-businesses/2026/pipeda-2026-001/)).
  At this app's size, many counts will be 1.
- Whether these changes are "material" and so require the promised email.
- Whether App Store privacy answers need updating.
- Whether any billing history must be kept for tax purposes after account deletion.

## 9. Build order

Each lettered item is one Blueprint feature with its own spec and branch. Tests follow
`coding-standards.md`: Vitest, files next to the source, Prisma mocked.

### Before: two fixes

1. **Safe alerts.** Done when: a failed insight parse sends Slack no model text.
   Tests: `lib/alert.test.ts` and an insights case asserting the raw response is absent.
2. **Stripe ordering.** Done when: `invoice.paid` processed after a deletion leaves the
   row `canceled`. Tests: out-of-order and duplicate events.

### A. Anonymous counters

1. `DailyMetric` migration. Done when: it applies on a development database and the build passes.
2. `lib/services/metrics.ts` with typed names and an atomic increment. Tests: dimension buckets, unknown names rejected.
3. Sign-up counters. Done when: web and API sign-up each add 1. Tests: a failed counter still creates the user.
4. Deletion counters. Done when: deleting a test account adds to each counter and leaves no row with its ID. Tests: stage buckets, webhook race, fallback.
5. Daily snapshot route. Done when: two runs on one day leave identical values and a call without the secret gets 401.

### B. Subscription history

1. Migration. Done when: existing billing tests pass unchanged.
2. Pure mappers from Stripe and Apple events to `kind`, `reason` and amount. Tests: every handled type, currencies, unknown types.
3. Apple write path. Done when: a repeated notification creates one row. Tests: duplicate, stale, skipped, fallback.
4. Stripe write path. Done when: Stripe CLI test events produce ordered rows. Tests: same cases.
5. Backfill script, dry run by default like `prisma/demo-user.ts`. Done when: the dry run prints counts and writes nothing, and a second `--apply` adds nothing.

### C. AI calls

1. Migration, plus the `lib/openai.ts` return type. Done when: all AI flows behave as before.
2. Cost calculator. Tests: cached tokens, missing usage, unknown model returns null.
3. Record in the three services. Tests: one row per outcome; a failed insert does not change the result.
4. Rollup and 90-day cleanup in the daily route. Tests: no row is deleted before its rollup.

### D. Errors

1. Migration and recorder. Tests: grouping, code allowlist, database down, no recursion.
2. Wire `lib/alert.ts` and `lib/api-auth.ts`. Done when: one forced API error gives one count.
3. `instrumentation.ts` and rejected-webhook counts. Done when: a forced page error is recorded without its URL query.

Publish the privacy wording before the matching feature reaches production.

### Migrations

`npm run build` runs `prisma migrate deploy`, and the local `.env` points at production. So:

- Develop against a separate database (a Neon branch is one option) and confirm the host
  before any `migrate dev` or build.
- Each migration only adds tables, enums and indexes. No required columns on existing
  tables, no backfill inside a migration.
- The new tables deploy before or with the code that writes to them. Older code ignores
  them, so rolling back the app is safe.
- Adding a foreign key to `Subscription` takes a brief lock. Run it at a quiet time.

## 10. Proposed build-plan lines

```markdown
- [ ] Anonymous daily metrics - count sign-ups and account deletions without personal data, plus a daily snapshot of user and subscriber totals
- [ ] Subscription history - record every Stripe and Apple change with reason and amount, with a one-time backfill, so churn and past MRR can be measured
- [ ] AI usage tracking - record outcome, tokens, cost and duration for each AI call without photos, prompts or user IDs
- [ ] Error tracking - store daily error counts by type, including unhandled API and page errors, with personal data kept out
```

Two items for `/fix`: keep AI responses out of Slack alerts, and stop late Stripe events
from overwriting newer subscription status.

## 11. Risks

| Risk | Mitigation |
| --- | --- |
| History code breaks paid access | Fallback to today's update; test it |
| Double-counted revenue | Revenue only from `invoice.paid` and Apple notifications |
| Small counts identify someone | Separate dimensions, private page, legal check |
| Counter and database totals disagree | Record the date counting began and show it on the dashboard |
| Cost estimate drifts | Dated price table, monthly check against the bill |
| Privacy text lags the code | Make the policy update a step in each spec |

## 12. Open questions

1. Is losing per-user AI cost acceptable? Finding abuse would need a user ID, with cascade
   delete and short retention. Recommended: stay anonymous.
2. Which Vercel plan is in use? It sets log retention and cron limits.
3. Can an App Store Server API key be created for the backfill?
4. Is a one-time count of already deleted Stripe customers wanted? Recommended: skip.
5. Are retention periods of 90 days (AI) and 180 days (errors) right?
6. Who are the real lifetime-free users, and when were they granted?
7. Should failed insight parses count toward the monthly cap?

## 13. Not verified

- Stripe invoice retention, and whether invoices can be listed for a deleted customer
- Apple's sandbox history window
- Image tokens being included in `prompt_tokens`
- Vercel's move from Cron Jobs to Schedules, and its current limits
- Stripe and Vercel settings in the live accounts
- Facts cited above were read from search results, not from the full pages. Recheck them
  when writing each spec.
