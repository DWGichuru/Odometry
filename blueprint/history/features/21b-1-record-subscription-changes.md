# Feature: Record subscription changes

**From build-plan:** feature 21b-1
**Status:** complete

## Goal

Each Stripe or Apple update overwrites the last one, so past starts, payments, failures,
and cancellations are lost. Save each change as it happens, with its amount and end
reason. Also keep anonymous monthly counts, because a driver's history is deleted with
their account.

Ships before the backfill and admin figures: some of what is missed today can't be
recovered later.

## Design reference

None. The only visible change is text on `/privacy`.

## In scope

- A `SubscriptionEvent` table, deleted with the account
- Recording from the Stripe webhook, Apple notifications, and the iOS purchase sync
- Monthly counts of subscriptions started, ended, past due, and recovered
- Counting a subscription that ends because the account was deleted
- Privacy policy wording, including the missing mention of Apple

## Out of scope

- Recovering past changes (21b-2)
- Anything on `/admin` (21b-3)
- Stripe refunds, fees, and net revenue (22b). They need a new webhook event, and Stripe keeps them.
- Apple refund amounts (22d). The refund itself is recorded here.
- Dates of lifetime-free grants
- Any change to who has access, or to which provider wins

## Build loop

Build one step at a time. Show the diff, prove the done-when, and wait for approval
before the next step.

## Build steps

- [x] **Step 1 - Table and rules** - add the model, enums, and migration, plus pure
  functions for the change between two states, which counters it adds to, and Stripe and
  Apple amounts. *Done when:* the migration SQL only adds three enums, one table, its
  indexes, and its foreign key; it applies to a development database; and tests cover
  every row of the change table, excluded accounts, and zero-decimal currencies.
- [x] **Step 2 - Shared write helper** - add `saveSubscriptionEvent()`, which applies a
  subscription update and records it together. Nothing calls it yet. *Done when:* tests
  cover a duplicate, a skipped update, an event not worth saving, and a history failure
  that still applies the update; and on the development database, sending one event twice
  at the same time leaves one row and adds 1 to the counter.
- [x] **Step 3 - Record Apple changes** - map notifications to a kind and end reason, and
  send both Apple routes through the helper. *Done when:* tests cover each notification
  type in the table below, a repeat, a late event, and a sync that changes nothing; and
  the existing Apple ownership, ordering, and "already linked" tests keep their assertions.
- [x] **Step 4 - Record Stripe changes** - do the same for the Stripe webhook. *Done when:*
  tests cover each event type in the table below, an invoice that arrives before checkout,
  a canceled duplicate subscription, and renewal turned off and on; the existing ownership
  and late-event tests keep their assertions; and a subscribe, renewal-off, and cancel run
  with Stripe test keys leaves the expected rows.
- [x] **Step 5 - Count endings from account deletion** - lock the subscription inside the
  deletion transaction and count it as ended if it is still subscribed. *Done when:* tests
  cover a paying account, a trial, an already canceled account, and a failed counter that
  still deletes the account; and deleting a paying test account adds exactly 1 to
  `subscriptions_ended`, whether Stripe's webhook arrives before or after.
- [x] **Step 6 - Privacy policy** - add the wording below and the release date. *Done
  when:* a screenshot of `/privacy` shows the new text and the owner has approved it.

## Files / areas

- `prisma/schema.prisma` and one new migration
- `lib/subscription-history.ts` and test (new) - pure rules
- `lib/services/subscription-history.ts` and test (new) - lock, write, and fallback
- `lib/metrics.ts` and test - new counter names
- `lib/apple-subscription.ts`, `lib/services/apple-billing.ts`, and tests
- `app/api/apple/notifications/route.ts`, `app/api/v1/billing/apple/transactions/route.ts`, and tests
- `app/api/stripe/route.ts` and test
- `lib/services/account.ts` and test
- `app/privacy/page.tsx`

## Data / contracts

**Load-bearing.** 21b-2 writes to this table and 21b-3 reads it.

```prisma
enum SubscriptionEventSource {
  STRIPE_WEBHOOK
  APPLE_NOTIFICATION
  APPLE_SYNC
  BACKFILL
}

/// What the provider said happened.
enum SubscriptionEventKind {
  PURCHASED
  PAID
  PAYMENT_FAILED
  RENEWAL_OFF
  RENEWAL_ON
  CANCELED
  REFUNDED
  OTHER
}

/// What changed for the driver.
enum SubscriptionChange {
  STARTED
  ENDED
  PAST_DUE
  RECOVERED
}

model SubscriptionEvent {
  id             String                  @id @default(cuid())
  subscriptionId String
  source         SubscriptionEventSource
  /// Stripe event ID, Apple notificationUUID, or `sync:<transactionId>:<signedDate>`.
  sourceEventId  String                  @unique
  /// The provider's own event name, with Apple's subtype after a colon.
  sourceType     String
  kind           SubscriptionEventKind
  provider       BillingProvider
  /// False when the event was late or belonged to a subscription the account no longer uses.
  applied        Boolean
  fromStatus     SubscriptionStatus
  toStatus       SubscriptionStatus
  change         SubscriptionChange?
  /// Set only when `change` is ENDED.
  endReason      String?
  /// Money received, in whole currency units. Null when no payment was reported.
  amount         Decimal?                @db.Decimal(18, 6)
  currency       String?
  /// Apple only: Production or Sandbox.
  environment    String?
  occurredAt     DateTime
  createdAt      DateTime                @default(now())

  subscription Subscription @relation(fields: [subscriptionId], references: [id], onDelete: Cascade)

  @@index([subscriptionId, occurredAt])
  @@index([change, occurredAt])
}
```

This replaces the model in the reference plan. The main differences:

- **`change` is separate from `kind`.** Several events describe one cancellation. Only the
  one that changes the stored status gets a `change`, so count starts and ends from
  `change`, never from `kind`.
- **`sourceEventId` is unique by itself**, so a backfill using the real event ID can't
  duplicate a live row.
- **Amounts are `Decimal` in whole units**, matching `DailyMetric`.

### Change rules

"Subscribed" means `provider` is set and `status` is not `canceled`. A trial in the app
only has no provider, although its status is `trialing`.

| Before | After | `change` |
| --- | --- | --- |
| Not subscribed | Subscribed | `STARTED` |
| Subscribed | Not subscribed | `ENDED` |
| `active` or `trialing` | `past_due` | `PAST_DUE` |
| `past_due` | `active` or `trialing` | `RECOVERED` |
| Anything else, including a switch between providers | | null |

The first matching row wins. Don't save an event whose kind is `OTHER` and whose status
and `change` both show no difference.

`endReason` is one of `driver_canceled`, `payment_failed`, `refunded`, or `other`, kept in
a typed constant. Never store Stripe's free-text cancellation comment.

### Apple events

| Type | Kind | Amount |
| --- | --- | --- |
| `SUBSCRIBED` | `PURCHASED` | `price` |
| `DID_RENEW` | `PAID` | `price` |
| `DID_FAIL_TO_RENEW` | `PAYMENT_FAILED` | |
| `DID_CHANGE_RENEWAL_STATUS` | `RENEWAL_OFF` or `RENEWAL_ON`, from the subtype | |
| `EXPIRED`, `REVOKE` | `CANCELED` | |
| `REFUND` | `REFUNDED` | |
| Other types handled today, and every iOS sync | `OTHER` | |

- End reason for `EXPIRED`: `VOLUNTARY` is `driver_canceled`, `BILLING_RETRY` is
  `payment_failed`, anything else is `other`. `REFUND` is `refunded`.
- Apple's `price` is in thousandths of a unit.
- The iOS sync never carries an amount, because Apple's notification reports the same payment.
- If `notificationUUID` is missing, build the ID from type, transaction ID, and signed date.

### Stripe events

| Event | Kind | Amount |
| --- | --- | --- |
| `checkout.session.completed` | `PURCHASED` | |
| `invoice.paid` | `PAID` | `amount_paid` |
| `invoice.payment_failed` | `PAYMENT_FAILED` | |
| `customer.subscription.updated` | `RENEWAL_OFF` or `RENEWAL_ON` if renewal changed, else `OTHER` | |
| `customer.subscription.deleted` | `CANCELED` | |

- Renewal changed if `previous_attributes` has `cancel_at_period_end` or `cancel_at`. It
  is off if either is now set. Check both: Stripe can schedule a cancellation with only `cancel_at`.
- End reason comes from `cancellation_details.reason` on the fetched subscription, or on
  the event for `deleted`. `cancellation_requested` is `driver_canceled`,
  `payment_failed` is `payment_failed`, anything else is `other`.
- Take revenue only from `invoice.paid`. A fully discounted invoice is saved as 0.
- Find the account by subscription ID, then by customer ID. The fallback only records the
  event with `applied: false`. It never changes status. It covers an invoice that arrives
  before checkout links the subscription.

### Writing

1. Make all Stripe calls before opening the transaction.
2. In one interactive transaction: lock the `Subscription` row (`SELECT ... FOR UPDATE`),
   run today's update with today's conditions, work out `change`, insert the event and
   skip it if it exists, then add the counters only if a row was inserted.
3. **A repeated event still runs the update**, as today. Only the history and counts are skipped.
4. **History must never block access.** If the transaction fails, run today's update alone.
   If that works, call `alertOnFailure` and accept the gap. If it fails too, throw its
   error, so retries and the Apple "already linked" handling behave as they do today.

### Counters

| Metric | `day` | `dimension` |
| --- | --- | --- |
| `subscriptions_started` | First day of the month | `STRIPE`, `APPLE` |
| `subscriptions_ended` | First day of the month | `STRIPE`, `APPLE` |
| `subscriptions_past_due` | First day of the month | `STRIPE`, `APPLE` |
| `subscriptions_recovered` | First day of the month | `STRIPE`, `APPLE` |
| `subscriptions_ended_by_reason` | First day of the month | An end reason, or `account_deleted` |

- The month is when we process the event, in UTC. History uses `occurredAt`, so the two can
  differ around midnight on the last day.
- Monthly for the same privacy reason as 21a: daily rows could single someone out.
- Leave out internal accounts, lifetime-free accounts, and Apple Sandbox. Their events are
  still saved, and 21b-3 must filter them.
- A switch between providers isn't counted, so started minus ended won't match the payer
  count for each provider.

### Account deletion

- Order inside the transaction: lock the subscription, add the 21a counters and these, then
  delete. The webhook also locks the subscription first, so the two can't deadlock.
- Keep 21a's rule that its own subscription state is read before calling Stripe.
- If Stripe's webhook gets there first, the end is already counted, under
  `driver_canceled`. The total stays right, and the reason is slightly off.
- If counting fails, delete the account without counting, as 21a does.

### Privacy policy wording (draft, not legal advice)

- **Subscription information:** "Your trial end date, subscription status, renewal date,
  and the customer, subscription, and transaction IDs that Stripe or Apple gives us. We
  also keep a history of changes to your subscription, such as when it started, renewed,
  failed to renew, or ended, and the amounts charged. We never see or store your full card
  number."
- **How we use it:** "...such as how many accounts are created or deleted, and how many
  subscriptions start or end."
- **Providers, new Apple entry:** "Processes subscriptions bought in the iOS app. Apple
  handles your payment details and tells us about your subscription's status and charges."
- **Deletion:** add "subscription history" to the list of what is removed, and "It does not
  cancel an App Store subscription. Cancel that in your iPhone's settings first."
- **Totals:** "...and their subscription status. We also keep monthly totals of
  subscriptions that started, ended, or had a failed payment."

## Testing

- Vitest, with Prisma mocked, for the pure rules, the helper, both Apple routes, the Stripe
  route, and account deletion. Mocks must support the interactive transaction.
- Mocks can't prove locking or the unique rule. Check concurrent duplicates and the
  deletion race on a development database.
- Apple's signed notifications can't be produced locally. Rely on mapper tests, then check
  a TestFlight purchase after deploy. It should save a `Sandbox` row and change no counter.
- Run `npm test`, `npm run lint`, and `npx next build`.

## Notes for the AI

- **Protect production.** `prisma.config.ts` and `lib/prisma.ts` both use `DIRECT_URL`,
  which is the production database in `.env`. Set it to the development database in the
  shell and confirm the host before any migration, test write, or dev server. Never run
  `npm run build` locally: it runs migrations.
- Keep every existing ownership, ordering, and "canceled is final" condition. This feature
  watches billing and must not change it.
- Keep the alert for an Apple purchase that takes over a live Stripe subscription.
- Never store raw payloads. Never put an email, user ID, or provider ID in a new alert.
- The new foreign key briefly locks `Subscription`, so deploy at a quiet time.
- Before deploying, check in Stripe that the webhook sends all five event types above.
- Subscribers from before this ships have no `STARTED` row until 21b-2.
- The owner decided on 2026-12-18 that drivers don't need an email about this policy
  change. The wording ships in the same release as the recording.
