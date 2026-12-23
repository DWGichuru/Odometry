# Feature: Stripe revenue

**From build-plan:** feature 23b
**Status:** not started
**Plan:** `blueprint/reference/admin-dashboard/02-outside-sources-plan.md`, sections 3 and 9 to 11. Where this spec differs, this spec wins.

## Goal

Show what Stripe actually collected, not payers x $3.99. The existing daily job reads
Stripe and saves daily totals; the Revenue tab shows MRR after discounts, money received
by month (charges, refunds, disputes, fees, net), and how many checkouts were abandoned.

Already built in 21a: `DailyMetric`, `GET /api/cron/metrics`, its schedule, and `CRON_SECRET`.

## Design reference

No mockup covers these cards. Match the Revenue tab as built: the table in
`components/admin/ChurnCard.tsx`, plus `AdminCard`, `Facts`, `EmptyBox`, and `CardBoundary`.

## In scope

- A `MetricSync` table recording when each outside source last synced (23c and 23d reuse it)
- A read-only Stripe client with its own restricted key
- Daily Stripe totals saved in `DailyMetric`, with full history read on the first run
- A "Stripe revenue by month" card and a "Stripe MRR and checkouts" card
- Not connected, waiting, failed, out-of-date, and empty states

## Out of scope

- OpenAI cost (23c); App Store money and combined Stripe and Apple revenue (23d)
- Replacing the "Estimated MRR" figures: they include App Store payers, which Stripe can't see
- New payers, churn, and failed payments: 22d shows these from the app's own history
- LTV, currency conversion, and tax (Stripe tax is not turned on)
- Past MRR: Stripe reports only today's, so daily MRR starts with the first sync
- Webhook changes, a sync button, and any `/api/v1` change

## Build loop

Build one step at a time, never the whole feature at once.

1. Plan mode lays out the step before any code.
2. The AI implements just that step.
3. It shows the diff (not full files); you read it and understand it.
4. You approve, then choose whether to commit a checkpoint or roll straight on.
   Checkpoints are optional; `/complete` makes the real feature-level commit at the end.

Never accept a step you haven't read. If a diff is too big to review, the step was too big, so split it.

## Build steps

- [ ] **Step 1 - Sync table and metric names** - add `MetricSync` and its migration, and
  the Stripe metric names to `lib/metrics.ts`. *Done when:* the migration SQL only creates
  one table, it applies to a development database, and `npx tsc --noEmit` passes.
- [ ] **Step 2 - MRR logic** - add `lib/stripe-metrics.ts` with minor-unit conversion and
  pure functions from Stripe subscriptions to MRR per currency and a payer count. *Done
  when:* tests cover every row of the MRR table below, zero-decimal currencies, two
  currencies kept apart, one customer with two subscriptions, and no subscriptions.
- [ ] **Step 3 - Money and checkout logic** - pure functions from balance transactions and
  checkout sessions to daily totals. *Done when:* tests cover every row of the money table
  below, an unknown type landing in `other`, the parts always adding up to net, the UTC day
  boundary, open and non-subscription sessions ignored, and empty input.
- [ ] **Step 4 - Fetch and save** - add `lib/services/stripe-metrics.ts` with the client,
  the paginated reads, and `syncStripeMetrics()`. *Done when:* tests cover the first run
  reading all history, later runs starting 7 days before the last success, a failure
  keeping old totals and saving the error label, and a missing key doing nothing; and on a
  development database, two runs leave the same rows.
- [ ] **Step 5 - Daily job** - add the sync to `JOBS` in the cron route, its alert context,
  and `STRIPE_METRICS_KEY` in `AGENTS.md`. *Done when:* tests show a Stripe failure returns
  500 and alerts while the other two jobs still run, and any other job failing doesn't stop
  Stripe; and a curl with a Stripe test-mode key saves rows on a development database.
- [ ] **Step 6 - Revenue by month card** - the loader, sync-state logic, monthly rows, and
  card. *Done when:* tests cover every row of the state table below, the 12-month cap, a
  month with no payments, and two currencies; and screenshots show each state in both
  themes at 1280 and 320 px with no sideways page scroll.
- [ ] **Step 7 - MRR and checkouts card** - the second card, and page wording that separates
  estimates from Stripe's figures. *Done when:* tests cover the abandonment rate for each
  period and with no checkouts; screenshots show the card in both themes; changing the
  period changes only the checkout facts; and a signed-in non-admin still gets a 404.

## Files / areas

- `prisma/schema.prisma` and one new migration
- `lib/metrics.ts`; `lib/stripe.ts` (export the API version only)
- `lib/stripe-metrics.ts` and test (new) - Stripe objects to totals
- `lib/services/stripe-metrics.ts` and test (new) - client, reads, saves
- `lib/admin-stripe.ts` and test (new) - totals to card figures and states
- `lib/services/admin-revenue.ts` - a cached `getStripeFigures()`
- `app/api/cron/metrics/route.ts` and test, `lib/errors.ts`, `AGENTS.md`
- `components/admin/StripeRevenueCard.tsx`, `components/admin/StripeMrrCard.tsx` (new)
- `app/admin/revenue/page.tsx`

## Data / contracts

**Load-bearing:** 23c and 23d reuse `MetricSync`, and 23d combines these metrics with Apple's.

```prisma
/// When each outside source was last read. Never store a response, ID, or message here.
model MetricSync {
  /// "STRIPE". A string, so 23c and 23d need no migration.
  source        String    @id
  lastAttemptAt DateTime
  lastSuccessAt DateTime?
  /// Error name and code from `labelError`. Null after a success.
  lastError     String?
}
```

| Metric in `DailyMetric` | `day` | `dimension` | Value |
| --- | --- | --- | --- |
| `stripe_mrr` | Day of the run | Currency, `USD` | MRR after recurring discounts |
| `stripe_payers` | Day of the run | none | Customers with MRR above zero; saved even when 0 |
| `stripe_charges`, `stripe_refunds`, `stripe_disputes`, `stripe_fees`, `stripe_other`, `stripe_net` | Transaction's UTC day | Settlement currency | Signed effect on the balance |
| `stripe_checkouts` | Session's UTC creation day | `complete`, `expired` | Count |

- Money is signed: charges are positive, and refunds and fees are normally negative, so
  charges + refunds + disputes + fees + other = net for every day and currency.
- Add up integer minor units, then convert once. Not every currency has two decimals.
- A currency is an uppercase code. Never add two currencies. MRR uses the price's currency
  and money received uses the settlement currency, so the two can differ.
- Totals only: no customer, subscription, or transaction IDs. Unlike other admin figures,
  these include internal accounts, because the money is real.

### MRR rules

| Case | Rule |
| --- | --- |
| Status | Count `active` and `past_due` only |
| Billing interval | Convert day, week, month, and year prices to a month, using `interval_count` and quantity |
| Percent or fixed discount | Subtract when the coupon is `forever`, or `repeating` with `end` in the future |
| `once` coupon | Ignore |
| Fixed discount in another currency | Throw, so a wrong figure is never saved |
| Discounts exceed the price | MRR is 0, and the customer is not a payer |
| Renewal turned off | Counts until the subscription ends |
| Price without a unit amount | Throw |

- Read coupons with `expand: ["data.discounts.source.coupon"]`. Discounts on a single
  subscription item or on the customer are not read; the app creates neither.
- Expect small differences from Stripe's own MRR, whose discount settings can be changed.

### Money rules

Classify by `type`, using `reporting_category` only where `type` is too broad.

| Bucket | Rows |
| --- | --- |
| Left out | Money that only moves: payouts, transfers, top-ups, reserves, and balance holds |
| `charges` | `charge`, `payment` |
| `refunds` | `refund`, `payment_refund`, `refund_failure`, `payment_failure_refund`, `payment_reversal` |
| `disputes` | `reporting_category` of `dispute` or `dispute_reversal` |
| `fees` | `stripe_fee`, `stripe_fx_fee`, `tax_fee`, `reporting_category` of `fee`, and the negated `fee` on every counted row |
| `other` | Anything else, so an unexpected type is visible and still counted in net |

### Sync

- `syncStripeMetrics()` returns at once when `STRIPE_METRICS_KEY` is unset.
- **First run:** read all history. This replaces the reference plan's backfill script, since
  the app isn't released and there is little to read.
- **Later runs:** read from 7 days before the UTC day of `lastSuccessAt`. That covers
  checkouts that expire later, and a job that was down for any length of time.
- Fetch everything before writing. Then, in one transaction: delete the money and checkout
  rows from the start day on, delete today's MRR and payer rows, insert the new rows with
  `skipDuplicates`, and save the success.
- On failure, save `lastAttemptAt` and `lastError`, leave the old totals alone, and rethrow
  the original error so the route alerts. Failing to save the status must not hide it.
- To rebuild everything after a logic fix, clear `lastSuccessAt` and run the job.

### Cards

Both sit after "Estimated MRR by month" and "Trial to paid", and share one loader.

**Stripe revenue by month** (8 of 12 columns): Month, Charges, Refunds, Disputes, Fees,
Net. One row per month and currency, newest first, from that currency's first payment, at
most 12 months. This month is labeled "so far". Show an Other column only when a value isn't
zero. Note: "Months are in UTC. Net is before payouts to your bank."

**Stripe MRR and checkouts** (4 of 12 columns), as facts:

- MRR after discounts, one per currency ("$0.00" when there is none), with the snapshot day
- Paying customers, "Includes internal accounts"
- Checkouts abandoned, period-tagged: "40%", "4 of 10 checkouts expired", or "None yet".
  Rate = expired / (complete + expired). It counts attempts, not drivers.

Show USD as "$3.99" and others with their own symbol ("CA$5.50"). Don't use `formatMoney`:
it shows unsupported currencies as dollars.

| State | When | Shown |
| --- | --- | --- |
| Not connected | No key, never synced | "Not connected" / "Add STRIPE_METRICS_KEY to read figures from Stripe." |
| Waiting | Key set, no attempt yet | "Waiting for the first sync" / "Figures show after the next daily job." |
| First sync failed | Attempted, never succeeded | "Couldn't read Stripe" and the saved error label |
| No payments | Synced, no money rows | "No Stripe payments yet" |
| Up to date | Last success within 48 hours | Figures and "Updated Dec 22, 2026" |
| Out of date | Last success over 48 hours ago | Figures, the date, "Out of date", and any error label |

If the key is removed later, old figures stay and become out of date.

## Testing

- Vitest for all logic above, with Stripe and Prisma mocked. Fake the list calls with async
  iterables, since the SDK handles paging.
- Mocks can't prove the replacement transaction: run the sync twice on a development
  database and compare rows.
- For real data, use a Stripe **test-mode** restricted key locally. Test mode can create a
  discounted subscription, a refund, and a dispute.
- Run `npm test`, `npm run lint` (5 older errors are known), and `npx next build`.
- After deploy, the owner compares one month's charges, refunds, and fees with Stripe.
  Stripe's reports may use another time zone, so days at a month's edge can differ.

## Notes for the AI

- **Protect production.** `.env` holds the production `DIRECT_URL`. Never run
  `npm run build` locally. Write the migration SQL with `prisma migrate diff` and apply it
  with `prisma migrate deploy` and an inline development `DIRECT_URL`; check the host first.
- **24a is being built in the main checkout** and also changes the schema, the cron route,
  `AGENTS.md`, and this file. Don't touch that checkout. Use a migration timestamp after
  `20261222120000`, and expect small merge conflicts in whichever lands second. Don't use
  `migrate dev`: a shared development database may hold 24a's migration, and it could offer a reset.
- Never fall back to `STRIPE_SECRET_KEY`: it can write. Never log a Stripe object.
- Stripe's pages did not confirm every `reporting_category` value or the restricted-key
  permission names. Check both against test mode in Step 4.
- Keep `requireAdmin()` before any `Suspense`. Both cards are server components.

## Owner setup (before deploying)

- Confirm this Stripe account is used only for Odometry. Balance transactions can't be
  separated by app, so other sales would be counted.
- Create a live restricted key with Read on subscriptions, coupons, balance transactions,
  and checkout sessions, and nothing else.
- Add it as `STRIPE_METRICS_KEY` in Vercel, Production only, then redeploy.
