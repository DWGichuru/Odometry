# Admin dashboard: outside data sources

> Reference plan, not an active spec. Researched 2026-12-18 from vendor docs and
> the code on `main`. No live vendor account or database was queried.
> Run `/feature` on the build-plan lines in section 12 when ready to build.
>
> Related plans: in-app product events (`AppEvent`) belong to plan 01.
> Subscription history, deletions, AI call usage (`AiCall`) and persisted errors
> (`ErrorEvent`) belong to plan 03. This plan uses those names but does not
> design them.

## 1. Recommendation

Build two small integrations (Stripe, OpenAI costs), add Apple sales once there
are sales to report, and link to the vendor's own dashboard for the rest.

| Source | Decision | Why |
|---|---|---|
| Stripe | **Build first** | Real MRR and net revenue. Our row count cannot see discounts, fees or refunds |
| OpenAI costs | **Build second, small** | One endpoint gives billed spend, which checks the `AiCall` estimates |
| Apple Sales and Trends | **Build after the first App Store sales** | Downloads, net proceeds and paid subscriber counts. Link until then |
| Apple Analytics (impressions, conversion, retention, crashes) | **Link out** | Low-volume rows are withheld and the import work is large |
| Vercel traffic, latency, errors | **Link out** | Short retention on lower plans; exports need Pro |
| Sentry | **Separate feature, then link out** | Useful for web and iOS crashes, but it is not a dashboard task |
| Resend | **Link out** | Only two email types are sent. The database already shows verification rate |

The links are a feature in their own right: one card per vendor on `/admin`, with
a line saying what to look for there.

## 2. What the code does today

- `lib/stripe.ts`: one price (`STRIPE_PRICE_ID`), with `allow_promotion_codes: true`.
  **Active payers x $3.99 therefore overstates MRR** if any promotion code is used.
- `app/api/stripe/route.ts`: handles checkout completed, subscription updated and
  deleted, invoice paid and failed. It does not handle `checkout.session.expired`,
  refunds or disputes.
- `lib/apple.ts`: verifies signed notifications and transactions with the App Store
  Server Library. That is a different API and key from App Store **Connect**, which
  supplies reports.
- `lib/openai.ts`: plain `fetch` with a project key, `gpt-4o-mini`, usage discarded.
- `lib/resend.ts`: verification and password reset email only.
- There is no `vercel.json` and no scheduled job.

## 3. Stripe

### Metrics

| Metric | Definition |
|---|---|
| MRR (gross) | Sum over `active` and `past_due` subscriptions of monthly price x quantity, less recurring discounts. Excludes trials, tax and one-time discounts |
| Paying subscribers | Distinct customers with MRR above zero |
| New / churned payers | Customers in today's MRR set but not yesterday's, and the reverse |
| Monthly logo churn | Payers at month start who are not payers at month end, divided by payers at month start |
| Gross charges | Sum of `amount` where `reporting_category` is `charge` |
| Refunds and disputes | Sums for the `refund`, `dispute` and `dispute_reversal` categories, shown separately |
| Processing fees | Sum of `fee` on every transaction, plus the negated `amount` of `reporting_category = fee` rows |
| Net revenue | Sum of `net` across charges, refunds, disputes and fees. Never include payouts or transfers |
| Failed payments | Open invoices with at least one attempt, and their amount due |
| Checkout abandonment | Expired sessions / (complete + expired sessions), by creation day. Exclude sessions still open |
| LTV estimate | Average net revenue per payer per month / monthly churn. Hide it below 50 payers or when churn is zero |

The MRR definition follows
[Stripe Billing analytics](https://docs.stripe.com/billing/subscriptions/analytics.md),
which counts `active` and `past_due` and treats `canceled` and `unpaid` as churn.
Compare our number with Stripe's after launch. Stripe's discount settings are
configurable, so check them first.

### Access, cost and limits

- **Endpoints:** `subscriptions.list`, `balanceTransactions.list`, `invoices.list`,
  `checkout.sessions.list`. Balance transactions and checkout sessions accept a
  `created` range
  ([balance](https://docs.stripe.com/api/balance_transactions/list.md),
  [checkout](https://docs.stripe.com/api/checkout/sessions/list.md)).
- **Auth:** a separate [restricted key](https://docs.stripe.com/keys/restricted-api-keys.md)
  with Read on those resources only. Do not reuse `STRIPE_SECRET_KEY`.
- **Cost:** no charge for these reads that we found. Reports and Sigma are not needed.
- **Limits:** [100 requests a second in live mode, 25 per endpoint by default](https://docs.stripe.com/rate-limits).
  A daily job at this size is nowhere near that.
- **Latency:** near real time.
- **Backfill:** charges, refunds and fees can be read back to the first payment.
  Past MRR cannot be read from current subscription state. Use Stripe's
  downloadable "Customer MRR changes" report if that history is wanted. The
  [Events API only reaches back 30 days](https://docs.stripe.com/api/events).

### Storage, failure and privacy

- **Store:** daily snapshots (section 9). Money rows are grouped by UTC day of the
  transaction's `created`; MRR is recorded as at the time of the run.
- **Failure:** keep the last good rows and show their date. Never show zero for a
  failed fetch.
- **Privacy:** no new personal data if only totals are stored. Stripe is already
  listed in the policy.

## 4. Apple App Store Connect

Apple offers two separate report systems.

### 4a. Sales and Trends reports: build after the first sales

| Metric | Definition | Report |
|---|---|---|
| First-time downloads | Units for first-download product types. Exclude updates and redownloads | `SALES`, `SUMMARY`, `DAILY` |
| Net proceeds | Units x Developer Proceeds per unit, by currency of proceeds. Refund units are negative | `SALES`, `SUMMARY`, `DAILY` |
| Paid subscribers | Active standard price subscriptions | `SUBSCRIPTION`, `SUMMARY`, `DAILY`, version `1_3` |
| Free trials, billing retry, grace period | The columns of the same names | `SUBSCRIPTION` |
| Renewals, cancellations, refunds | Event counts by type | `SUBSCRIPTION_EVENT`, version `1_3` |

- **Endpoint:** [`GET /v1/salesReports`](https://developer.apple.com/documentation/appstoreconnectapi/get-v1-salesreports)
  returns a gzipped tab-separated file. Needs the vendor number.
- **Proceeds:** [already net of Apple's commission and applicable taxes](https://developer.apple.com/help/app-store-connect/reference/reporting/summary-sales-report/).
  Do not subtract commission again.
- **Auth:** App Store Connect API key, ES256 token valid for
  [at most 20 minutes](https://developer.apple.com/documentation/appstoreconnectapi/generating-tokens-for-api-requests).
  `jose`, already used by `lib/jwt.ts`, can sign it. Use the Sales and Reports role;
  confirm in App Store Connect that it covers this endpoint.
- **Latency:** [generally ready by 8 a.m. Pacific](https://developer.apple.com/help/app-store-connect/reference/sales-and-trends-reports-availability/).
- **Backfill:** daily, weekly and monthly reports are kept for **one year**. Waiting
  longer than that after launch loses daily history.
- **Availability:** subscription reports appear only after one subscription has sold.
- **Limits:** Apple's example shows 3,500 requests an hour and says
  [actual limits vary](https://developer.apple.com/documentation/appstoreconnectapi/identifying-rate-limits).
- **Estimates:** USD totals in Sales and Trends use average exchange rates. The
  monthly financial report and the bank payment are the final figures.

Apple also says the newer Analytics subscription reports
[replace the legacy Sales and Trends ones](https://developer.apple.com/help/app-store-connect-analytics/overview/analytics-reports-api/).
The legacy versions still appear in the endpoint reference. Recheck before building.

**Commission:** 30% standard, or 15% under the
[Small Business Program](https://developer.apple.com/app-store/small-business-program/)
(up to 1 million USD proceeds a year, and the Account Holder must enroll). On a
3.99 USD sale before tax, that is about 2.79 or 3.39 USD in proceeds. Enrolling is
probably worth more than any chart in this plan.

### 4b. Analytics reports: link out

| Metric | Definition |
|---|---|
| Impressions | Unique devices that saw the app on the App Store |
| Conversion rate | [Downloads and pre-orders / unique device impressions](https://developer.apple.com/app-store-connect/analytics) |
| Retention | Share of installs active on day 1, 7, 14 and 28 |
| Crash rate | Crashes / sessions, by app version |

Reasons not to import these yet, from
[Apple's overview](https://developer.apple.com/help/app-store-connect-analytics/overview/analytics-reports-api/):

- Detailed reports omit rows with fewer than five users or devices, and add noise.
- Sessions and crashes cover only people who opted in to share usage data.
- A day is complete only two days later.
- The first request for a report type needs an **Admin** key. A Sales and Reports
  key can download afterwards.
- Files arrive in segments, and each
  [instance is deleted after 35 days](https://developer.apple.com/documentation/analytics-reports).

History is not urgent: a one-time snapshot request (one a month) returns the
available history. Revisit at about 100 downloads a week.

**Privacy:** both report systems return aggregates, so nothing personal reaches us.

## 5. OpenAI organization costs

| Metric | Definition |
|---|---|
| Billed AI spend | Sum of `amount.value` per UTC day for the Odometry project |
| Spend by line item | The same, grouped by `line_item` (model plus token type) |
| Cost per active driver | Monthly spend / drivers with at least one shift that month |
| Unexplained spend | Billed spend less the `AiCall` estimate. A large gap means missed logging or a leaked key |

- **Endpoint:** [`GET /v1/organization/costs`](https://developers.openai.com/api/reference/resources/admin/subresources/organization/subresources/usage/methods/costs.md).
  Daily buckets only, up to 180 per request, filter by `project_ids`, follow `next_page`.
- **Skip the token usage endpoint.** `AiCall` records tokens per feature, which is
  more useful.
- **Auth:** an organization **Admin key**, not the project key in `OPENAI_API_KEY`.
  Choose read-only usage access if the key screen offers it. It is a sensitive
  credential: keep it in Production only.
- **Project filter:** needs Odometry to have its own OpenAI project. Otherwise the
  total includes other work.
- **Cost:** no charge found for this endpoint.
- **Latency and history:** neither is stated on the reference page. Refetch the last
  7 days each run, and test how far back a backfill reaches.
- **Failure:** show the last good date and fall back to the `AiCall` estimate, labelled
  as an estimate.
- **Privacy:** totals only. Do not group by `user_id`; it means OpenAI account users,
  not drivers.

## 6. Vercel: link out

| Metric | Definition | Where |
|---|---|---|
| Visitors and page views | Anonymous daily visitors; page loads and route changes | Web Analytics, if enabled |
| Referrers | Page views by referring site | Web Analytics |
| Function latency | Response time by route | Observability |
| Error rate | 5xx responses / all requests | Observability |

| Limit | Hobby | Pro |
|---|---|---|
| [Runtime logs](https://vercel.com/docs/logs/runtime) | 1 hour | 1 day (30 with Observability Plus) |
| [Observability range](https://vercel.com/docs/observability) | 12 hours | 1 day |
| [Web Analytics](https://vercel.com/docs/analytics/limits-and-pricing) | 50,000 events a month, 1 month of data | $0.03 per 1,000 events, 12 months |
| [Drains](https://vercel.com/docs/drains) (export) | No | Yes, billed by volume |

- **History:** none worth backfilling. `ErrorEvent` is the durable answer for errors.
- **Web Analytics is an owner decision.** It uses
  [no third-party cookies and discards visitor sessions after 24 hours](https://vercel.com/docs/analytics/privacy-policy),
  but the privacy policy says we do not "use analytics or tracking tools". That
  sentence must change before it is switched on.
- **Redact tokens first.** `/verify-email` and `/reset-password` carry a `token` in the
  query string. Vercel says it stores filtered query parameters; do not rely on that.
  Use `beforeSend` to drop the query string on both routes.
- **Env vars:** none.

## 7. Sentry: separate feature

| Metric | Definition |
|---|---|
| Unhandled errors | Error events a day, web and iOS projects separately |
| Affected users | Distinct users per issue. Leave off unless an ID is deliberately sent |
| Crash-free sessions (iOS) | Sessions without a crash / all sessions |

- **Cost:** the [Developer plan](https://sentry.io/pricing/) is free for one user with
  5,000 errors a month and 30 days of error history. Team is $29 a month.
- **API:** [`stats_v2`](https://docs.sentry.io/api/organizations/retrieve-event-counts-for-an-organization-v2.md)
  accepts an `org:read` token. Optional later; a link is enough.
- **Backfill:** none. Collection starts when the SDK ships.
- **Overlap:** `ErrorEvent` records handled failures that pass through `alertOnFailure`.
  Sentry catches unhandled ones and iOS crashes, with stack traces.
- **Privacy:** a new processor, so add it to the policy's provider list. Turn off
  default personal data and session replay, and scrub emails, tokens and images.
  The iOS SDK also affects the App Store privacy answers
  ([crash data is a declared type](https://developer.apple.com/app-store/app-privacy-details/)).
- **Env vars, when built:** `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_AUTH_TOKEN`.

## 8. Resend: link out

| Metric | Definition |
|---|---|
| Delivery rate | Delivered / sent |
| Bounce rate | Permanently rejected / sent |
| Complaint rate | Marked as spam / delivered |

- **If needed later:** [webhooks](https://resend.com/docs/webhooks/event-types) for
  `email.delivered`, `email.bounced` and `email.complained`, with
  [signature checks](https://resend.com/docs/webhooks/verify-webhooks-requests) on the
  raw body. Env var: `RESEND_WEBHOOK_SECRET`.
- **Alternative:** the [list endpoint](https://resend.com/docs/api-reference/emails/list-emails.md)
  returns 100 at a time but needs a full-access key.
- **History:** the [pricing page](https://resend.com/pricing) shows 30 days of retention.
- **Free plan:** [100 emails a day, 3,000 a month](https://resend.com/docs/knowledge-base/account-quotas-and-limits.md).
  Past that, sends fail with a 429 and are not retried, so new drivers could not verify.
- **Proxy from our data:** share of sign-ups that verify within 24 hours. A sudden drop
  is the signal to open Resend.
- **Privacy:** events contain email addresses. If built, store daily counts only.

**Build the webhook when** the verified share falls below 80% or sends pass 50 a day.
Both thresholds are judgement calls.

## 9. Storage

Use daily snapshots, not live fetches. History survives vendor retention limits, the
page stays fast, and a vendor outage cannot break `/admin`.

```prisma
enum MetricSource {
  STRIPE
  APPLE
  OPENAI
}

model MetricSnapshot {
  id        String       @id @default(cuid())
  source    MetricSource
  metric    String
  date      DateTime     @db.Date
  // Empty string, not null: Postgres treats nulls as distinct in a unique index.
  dimension String       @default("")
  currency  String       @default("")
  value     Decimal      @db.Decimal(18, 6)
  fetchedAt DateTime     @default(now())

  @@unique([source, metric, date, dimension, currency])
}

model MetricSync {
  source        MetricSource @id
  lastAttemptAt DateTime
  lastSuccessAt DateTime?
  lastError     String?
}
```

- **Load-bearing:** the unique key makes every sync a safe upsert.
- **Replace a day as a whole.** Delete and rewrite one source and date in a
  transaction, so a removed dimension does not linger.
- **Metric names** live in one TypeScript union, for example `mrr`, `payers`, `charges`,
  `refunds`, `fees`, `net`, `downloads`, `proceeds`, `ai_cost`.
- **Money:** divide Stripe minor units by the currency's factor. Not every currency has
  two decimals.
- **No personal data:** no customer IDs, emails or transaction IDs in either table.
- **`lastError`** holds a short code and HTTP status, never a response body.
- **Stale rule:** show "Updated <date>" always. Mark a source stale after 48 hours
  (72 for Apple). Show "Not connected" when its env vars are missing.

## 10. Combined revenue

Show these as separate figures. They answer different questions.

| Figure | Stripe | Apple |
|---|---|---|
| **Gross MRR** | Discounted monthly price of `active` + `past_due` | Paid subscribers x customer price |
| **Estimated net MRR** | Gross less the average fee share of the last 90 days | Paid subscribers x proceeds per unit |
| **Net revenue received** | Sum of balance transaction `net` | Sum of units x proceeds |

1. **Choose one source per provider.** Stripe money comes only from Stripe and Apple
   money only from Apple reports. Our `Subscription` table gives status, not money.
2. **Avoid double counting.** A driver can move from Stripe to Apple.
   `applyAppleUpdate` alerts when a live Stripe subscription is taken over. Both charges
   are real revenue until Stripe is cancelled, but the driver is one payer: take the
   combined payer count from distinct `Subscription.userId`.
3. **Exclude** lifetime-free users, the demo account, Apple sandbox rows
   (`appleEnvironment = "Sandbox"`) and Stripe test mode.
4. **Never sum currencies silently.** Show each currency's subtotal. If one headline is
   needed, convert with a monthly rate stored beside the number and label it an estimate.
   Stripe balance transactions are already in the settlement currency, so use those.
5. **Align the dates.** Stripe is grouped by UTC day and Apple by its report date. Compare
   months, not days. Apple pays by its own fiscal calendar, so payouts will not match.
6. **Tax:** Apple proceeds exclude it. Stripe charges may include it if tax is ever
   turned on, so subtract tax at that point.

**Fee check:** [Stripe's Canadian pricing](https://stripe.com/en-ca/pricing) lists 2.9% +
CA$0.30 for domestic cards, plus 0.7% for Billing. The fixed fee takes a large share of a
$3.99 charge, so gross MRR flatters the business. Read actual fees from balance
transactions and never hard-code them.

## 11. Scheduling

- **Vercel Cron works on any plan for this.** [Hobby allows one run a day](https://vercel.com/docs/cron-jobs/usage-and-pricing),
  at any point within the scheduled hour. Pro allows per-minute schedules. Both allow 100
  jobs per project.
- **Cron is now labelled legacy.** Vercel points to Schedules as the successor. Check which
  to use when building; the route handler is the same idea either way.
- **Schedule:** `0 18 * * *` (UTC). That is 10:00 or 11:00 Pacific, after Apple's usual
  8 a.m. release in both winter and summer.
- **Route:** `GET /api/cron/metrics`. Compare the bearer token with
  [`CRON_SECRET`](https://vercel.com/docs/cron-jobs/manage-cron-jobs) and return 401 when
  it is missing or wrong, including when the variable is unset.
- **Missed or repeated runs are normal.** Failed runs are not retried, so each run
  refetches a trailing 7 days and upserts.
- **Isolation:** run sources with `Promise.allSettled`. One failure must not stop another.
- **Backfill:** a local script that is a dry run unless `--apply` is passed, like
  `demo:reset`. Do not backfill inside the cron request.
- **Caution:** MRR snapshots cannot be recreated, so a missed day is a gap. Show it as a gap.

### Env vars for `AGENTS.md`

| Variable | Purpose | Needed for |
|---|---|---|
| `CRON_SECRET` | Authenticates the daily metrics job (random, 16+ characters) | Step 1 |
| `STRIPE_METRICS_KEY` | Restricted, read-only Stripe key | Stripe |
| `OPENAI_ADMIN_KEY` | Organization admin key for the costs endpoint | OpenAI |
| `OPENAI_PROJECT_ID` | Limits costs to the Odometry project | OpenAI |
| `ASC_ISSUER_ID` | App Store Connect API issuer ID | Apple |
| `ASC_KEY_ID` | App Store Connect API key ID | Apple |
| `ASC_PRIVATE_KEY` | Contents of the `.p8` key | Apple |
| `ASC_VENDOR_NUMBER` | Vendor number for sales reports | Apple |

Set these for Production only. Preview deployments should show "Not connected".

## 12. Build-plan lines

Number these after the existing admin items:

```markdown
- [ ] NNa. **Admin vendor links** - a card on `/admin` linking to App Store Connect, Vercel, Sentry, Resend, Stripe and OpenAI, saying what to check in each
- [ ] NNb. **Daily metrics job + Stripe revenue** - snapshot tables, a protected daily job, and real MRR, net revenue, refunds, fees and checkout abandonment on `/admin`
- [ ] NNc. **OpenAI billed cost** - daily AI spend on `/admin`, compared with the app's own usage log
- [ ] NNd. **App Store sales** - daily downloads, proceeds and paid subscribers from App Store Connect, plus combined Stripe and Apple revenue
- [ ] NN. **Sentry error monitoring** - capture unhandled web errors and iOS crashes, with personal data scrubbed
```

## 13. Build steps

Each step is one reviewable diff. Every step with logic ships a Vitest file beside its
source, with vendor calls mocked. UI steps ride on a screenshot and the build.

> `npm run build` runs `prisma migrate deploy` against the database in `.env`, which is
> production. Agree on a safe database target before the first migration step.

**NNa. Vendor links**

1. Add the card with links and one line of guidance each.
   - Done when: `/admin` shows six links that open in a new tab; a non-admin cannot see it.

**NNb. Job and Stripe**

1. Add the two models and their migration.
   - Done when: `prisma migrate status` is clean on the agreed database.
2. Add `lib/metrics/snapshots.ts`: replace a day, read a range, record a sync result.
   - Done when: tests show that running twice gives the same rows, and that a failed sync
     keeps the old ones.
3. Add `lib/metrics/stripe.ts` as pure functions from Stripe objects to metrics.
   - Done when: tests cover percent and fixed discounts, yearly prices, trials, `past_due`,
     refunds, fee rows, payouts excluded, zero-decimal currencies and empty input.
4. Add the Stripe fetcher with pagination and the restricted key.
   - Done when: a mocked two-page response is fully read and a 429 is recorded as a failure.
5. Add `/api/cron/metrics` and the schedule.
   - Done when: tests show 401 for a missing, wrong or unset secret, and one source failing
     does not stop the others.
6. Add the revenue section to `/admin`.
   - Done when: screenshots show the normal, stale, not connected and empty states.
7. Add the backfill script.
   - Done when: the default run prints totals and writes nothing. The owner compares one
     month with Stripe before using `--apply`.

**NNc. OpenAI**

1. Add the parser and fetcher.
   - Done when: tests cover several pages, an empty day, and a 401 from a non-admin key.
2. Show billed spend beside the `AiCall` estimate.
   - Done when: a screenshot shows both figures and the gap, and it still works before
     `AiCall` exists.

**NNd. Apple**

1. Add ES256 token signing.
   - Done when: a test verifies the signature and an expiry of 20 minutes or less.
2. Add the gzip and TSV parser, reading columns **by name**.
   - Done when: tests cover reordered columns, refunds, several currencies, updates excluded
     from downloads, and a missing column failing loudly.
3. Add the fetcher, treating "no report for this date" separately from an error.
   - Done when: a mocked no-sales day does not raise an alert.
4. Add combined revenue.
   - Done when: tests show no silent currency sum and a driver on both providers counted as
     one payer.

## 14. Risks

| Risk | Mitigation |
|---|---|
| An admin or vendor key leaks | Read-only scopes, Production only, server-only modules, no keys or bodies in logs |
| Numbers differ from Stripe's dashboard | Document our definitions, note the time zone, compare one month before trusting |
| Apple changes or retires a report version | Read columns by name, fail loudly, keep the last good rows |
| Small numbers look like trends | Show counts beside rates and hide LTV below the threshold |
| A backfill writes bad data to production | Dry run by default, idempotent upserts, owner approval |
| Effort exceeds the value | Ship links first and stop after Stripe if that answers the questions |

## 15. Open questions

1. Is the Vercel project on Hobby or Pro? Also check that the plan's terms allow a paid app.
2. Has any Stripe promotion code been issued?
3. In which currency does Stripe settle, and which should the headline use?
4. Is the app enrolled in Apple's Small Business Program?
5. Does Odometry have its own OpenAI project?
6. Are you willing to change the "no analytics" statement? Without that, skip Web Analytics.
7. Does the iOS subscription include an introductory free trial? See section 16.

## 16. Existing code to review

Found by reading, not reproduced. Each needs its own `/fix` if confirmed.

1. **Apple free trials can be recorded as paid.** `mapAppleNotification` returns `trialing`
   for an introductory free trial, but `mapAppleTransaction` returns `active` for any live
   transaction. Whichever arrives last with a newer date wins, so paying counts and MRR can
   be too high.
2. **An Apple trial may not grant access.** `hasAccess` accepts `active` or an unexpired
   `freeTrialEndsAt`, not `trialing`. A driver whose app trial ended and who then starts an
   Apple trial could be locked out if the notification is the last write. The project
   overview says `trialing` grants access. Both items matter only if the product has an
   introductory trial.
3. **Other Stripe statuses become `past_due`.** `mapStripeStatus` maps `unpaid`, `paused` and
   `incomplete_expired` to `past_due`, so the database count can exceed Stripe's, which
   treats `unpaid` as churn.
4. **The privacy policy omits Apple.** Its provider list has no entry for App Store billing,
   and the deletion section says only that Stripe is cancelled. Deleting an account does not
   cancel an App Store subscription.

## 17. Owner checklist

**Before NNb (Stripe)**

- [ ] Create a restricted live key with Read on subscriptions, balance transactions,
      invoices and checkout sessions. Add related reads only if Stripe reports they are missing
- [ ] Check the MRR and churn settings on Stripe's Billing overview
- [ ] Generate `CRON_SECRET`, add both variables in Vercel Production, then redeploy
- [ ] Choose a safe database target for the migration

**Before NNc (OpenAI)**

- [ ] Confirm or create a dedicated Odometry project
- [ ] As an organization owner, create an admin key with the narrowest access offered

**Before NNd (Apple)**

- [ ] Account Holder: enroll in the Small Business Program if eligible
- [ ] Create an App Store Connect API key with the Sales and Reports role, and save the
      `.p8` file, which can be downloaded only once
- [ ] Copy the issuer ID, key ID and vendor number

**Before Web Analytics or Sentry**

- [ ] Approve new privacy policy wording and publish it first
- [ ] Update the App Store privacy answers if the iOS app gains an SDK

## 18. Not verified

- Vercel Hobby terms on commercial use.
- The exact `SALES` report version to request, and the product type codes for first downloads.
- The App Store Connect role needed for `salesReports`, and one-time download of the `.p8` file.
- OpenAI cost latency, history depth and admin key scopes.
- Whether Schedules should replace Cron for this job today. Vercel's pages differ on Hobby limits.
- Stripe's extra fees for international cards and currency conversion.
- Sentry's free limits come from its pricing pages via search; recheck at sign-up.
