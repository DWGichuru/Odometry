# Old Apple transactions can cancel a live subscription

**Type:** Fix

> Source: section 2 of `blueprint/reference/api-handover-apple-stale-transactions.md` in
> the iOS repo (`Odometry`), plus the reverse-order case, which the handover does not cover.
> Found by reading the code, not reproduced in Apple's sandbox.

## The problem

An Apple update for a past billing period can overwrite the current one, so a paying
driver becomes `canceled` and loses access. Two pieces combine to cause it:

- `mapAppleTransaction` (`lib/apple-subscription.ts`) maps any expired or revoked
  transaction to `canceled`, without knowing whether a newer renewal exists.
- `shouldApply` (`lib/services/apple-billing.ts`) orders updates only by `signedAt`, which
  is when Apple signed the data, not the period it covers.

| Path | How it happens |
| --- | --- |
| `POST /api/v1/billing/apple/transactions` | The app syncs December (live), then an unfinished November (expired) signed at the same time or later |
| `POST /api/apple/notifications` | Apple refunds November while December is live, and `REFUND` is the newest event |

The reverse order also loses access. If expired November is applied first, the row becomes
`canceled`. December then arrives with a slightly earlier `signedAt`, so `shouldApply`
drops it and the driver stays canceled.

## The fix

Both rules go in `lib/services/apple-billing.ts`.

**Rule 1, earlier period:** skip an update when all of these are true:

- the row's `provider` is `APPLE`;
- the stored and incoming period ends are both known;
- the incoming period end is earlier than the stored `currentPeriodEnd`;
- the update has the row's `originalTransactionId`, or does not take ownership.

**Rule 2, later period:** apply an update whatever its `signedAt` when all of these are
true:

- the row's `provider` is `APPLE`;
- the stored and incoming period ends are both known;
- the incoming period end is later than the stored `currentPeriodEnd`;
- the update has the row's `originalTransactionId`.

In every other case the `signedAt` check decides, as it does now.

How:

- Add `currentPeriodEnd` and `appleOriginalTransactionId` to `AppleBillingRow`. Both
  routes already load the full row. Drop the now duplicate field from `belongsTo`'s type
  in the transactions route.
- Add an `isSuperseded(row, update)` check for rule 1 and an `isLaterPeriod(row, update)`
  check for rule 2, and call both from `shouldApply`.
- Repeat both rules in the `updateMany` `where`, because the row is read before the write
  and two requests can race. Combine rule 1 with the `signedAt` condition under `AND`,
  since both need an `OR`. For rule 1:
  - Not taking ownership: the stored period end is null or `lte` the incoming one.
  - Taking ownership: the same, or the provider is null or `STRIPE`, or the stored
    original transaction is null or different. List the nulls explicitly, because a Prisma
    `not` filter does not match them.
  - Add no rule 1 condition when the incoming period end is unknown, or when an owning
    update has no original transaction ID. Prisma ignores `undefined` filters.
- For rule 2, add one more branch to the `signedAt` `OR`: provider `APPLE`, the same
  original transaction, and a stored period end `lt` the incoming one. Leave the branch out
  when the incoming period end or original transaction ID is unknown.
- Still save the update's own `signedAt` as `appleLastEventAt`, even when that moves it
  back. It then orders events within the new period, and rule 1 blocks older periods.

Must not break:

- Within one period, the `signedAt` check still drops older events. It also still applies
  to rows owned by Stripe or by no provider, and to a different original transaction.
- `EXPIRED`, `REFUND`, and `REVOKE` for the stored period still cancel, and a later
  renewal still activates.
- A Stripe period end never blocks a new Apple purchase, and neither does a different
  original transaction.
- Skipped updates still go through `saveSubscriptionEvent` with `update: null`, so refunds
  stay in the history.
- The transactions route still returns 200 with the current subscription on a skip.
  An error would make StoreKit deliver the transaction again.

No API contract change and no migration.

Out of scope:

- Section 3 of the handover (missed notifications, grace period, free trial offers,
  billing retry). Each needs an owner decision.
- Finding or correcting accounts already canceled this way (handover 2.7).

## Build steps

- [x] **Skip updates for an earlier period** - rule 1, its `where` condition, and its tests.
  *Done when:* the tests for earlier periods and the `where` condition fail on the old
  code, and every test passes with the fix.
- [x] **Accept a later period signed earlier** - rule 2, its `where` branch, and its tests.
  *Done when:* syncing November, then a December signed earlier, ends `active`, and that
  test fails without this step.

## Testing

`lib/services/apple-billing.test.ts`, rule 1:

- An expired update for an earlier period is not applied, signed later or at the same time.
- A live update for an earlier period of the same original transaction is not applied.
- A refund for an earlier period is not applied, but its event is saved.
- A refund for the stored period sets `canceled`.
- A renewal for a later period sets `active`.
- A live purchase replaces a Stripe row that has a later period end.
- A live purchase with a different original transaction is applied.
- The `where` contains the period rule, for owning and non-owning updates.

`lib/services/apple-billing.test.ts`, rule 2:

- A later period of the same original transaction, signed earlier, is applied, and
  `appleLastEventAt` takes its `signedAt`.
- An update for the stored period, signed earlier, is still not applied.
- A later period of a different original transaction, signed earlier, is still not applied.
- The `where` contains the later-period branch, and omits it when the period end is unknown.

Route tests:

- Transactions: syncing December, then November, returns 200 with `active` and the January
  end date. Syncing November, then a December signed earlier, returns the same.
- Notifications: a `REFUND` for an earlier period leaves the row `active`.

## Verify

- `npm test` and `npm run lint`.
- Build with `npx next build`, not `npm run build`, which migrates the database in `.env`.
- After deploying, tell the iOS team it is live, because their next release should follow it.
