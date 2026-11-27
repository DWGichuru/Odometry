# Feature: iOS purchase sync + cross-provider guards

**From build-plan:** feature 19b (parent: 19. App Store subscriptions)
**Status:** complete

## Goal

Close the two remaining gaps from 19a:

1. **Speed.** Today an iOS purchase only lands when Apple's notification arrives,
   which can take seconds or longer. The iOS app now pushes the signed transaction
   straight to the server after a purchase or restore, so access unlocks at once.
2. **Safety across providers.** A driver backed by the App Store must not be sent
   into Stripe checkout or the Stripe portal, and the web pages must say where the
   subscription lives. Deleting an account cannot cancel an Apple subscription, so
   the driver is warned first.

The server stays the only judge of access: `hasAccess()` is unchanged.

## How it fits together

1. iOS buys with `product.purchase(options: [.appAccountToken(token)])` (19a contract).
2. On a `.verified` result, iOS sends `transaction.jwsRepresentation` to
   `POST /api/v1/billing/apple/transactions`.
3. The server verifies the JWS (Production, then Sandbox), checks the product, checks
   the transaction belongs to the caller, derives a status, and writes it with the
   same ownership and ordering rules as the 19a webhook.
4. The response is the `GET /billing/subscription` shape, so iOS updates its paywall
   without a second call.
5. Restore: `AppStore.sync()`, then post each `Transaction.currentEntitlements` entry
   for the Pro product. Apple's notifications keep flowing and stay the long-term
   source of renewals, failures, and refunds.

## In scope

- `verifyTransaction(signedTransaction)` in `lib/apple.ts`, sharing the
  Production-then-Sandbox fallback with `verifyNotification`.
- A pure `mapAppleTransaction(tx, productId, now)` in `lib/apple-subscription.ts`.
- Extracting the webhook's write logic (ordering, ownership, live-Stripe alert) into
  a shared service so the webhook and the new route can't drift.
- `POST /api/v1/billing/apple/transactions` route.
- A shared `toSubscriptionResponse(sub)` used by `GET /billing/subscription` and the new route.
- Stripe checkout refuses a live Apple-backed row; the Stripe portal refuses any
  Apple-backed row. Applies to both the web actions and `/api/v1/billing/*`.
- `/billing` page: "Managed in the App Store" state for Apple-backed rows.
- `/profile`: plan row notes the App Store, and the delete-account panel warns
  that deletion does not cancel an App Store subscription.
- `blueprint/ios-conversion/api-update-1.3-app-store-subscriptions.md` hand-off doc.

## Out of scope

- The App Store Server API client (status lookups, `requestTestNotification`,
  refund consumption). Needs an API key; still deferred.
- Any iOS code, App Store Connect setup, pricing.
- Offer codes, promotional offers, Family Sharing, tokenless purchases (see open questions).
- Cancelling an Apple subscription from the server (Apple does not allow it).
- Rate limiting the new route. It needs auth and only does signature checks.
- Rewriting the 1.0 guide. 1.3 is a delta that overrides its billing sections.

## Build loop

Build one step at a time, never the whole feature at once.

1. Plan mode lays out the step before any code.
2. The AI implements just that step.
3. It shows the diff (not full files); you read it and understand it.
4. You approve, then choose whether to commit a checkpoint or roll straight on.
   Checkpoints are optional; `/complete` makes the real feature-level commit at the end.

Never accept a step you haven't read. If a diff is too big to review, the step was too big, so split it.

## Build steps

- [x] **Step 1 - Transaction verifier** - in `lib/apple.ts`, pull the
  Production-then-Sandbox fallback out of `verifyNotification` into one private
  helper, and add `verifyTransaction(signedTransaction)` that returns
  `{ transaction, environment }`. A transaction JWS carries no `appAppleId`, so the
  fallback set (`INVALID_ENVIRONMENT`, `INVALID_APP_IDENTIFIER`) still applies.
  *Done when:* `lib/apple.test.ts` passes, with the existing notification cases unchanged, plus new cases for:
  - a Production transaction accepted
  - Sandbox fallback
  - a bad signature, which throws a non-retryable `AppleVerificationError`
  - a retryable failure, which throws with `retryable: true`
  - missing env vars, which throw `AppleConfigError`

  `npm run build` also passes.

- [x] **Step 2 - Transaction mapping (pure)** - `mapAppleTransaction({ transaction, productId, now })`
  in `lib/apple-subscription.ts` returns an `AppleStatusUpdate` or `null`:
  - wrong or missing `productId`: `null`
  - `revocationDate` set: `canceled`, no ownership
  - `expiresDate > now`: `active`, **takes ownership**
  - otherwise (expired): `canceled`, no ownership
  - `currentPeriodEnd` from `expiresDate`, `originalTransactionId` passed through

  Extend `AppleTransactionInfo` with `revocationDate` and `appAccountToken`.
  *Done when:* `npm test` passes, covering each branch above plus a missing `expiresDate` (treated as expired).

- [x] **Step 3 - Shared write service (refactor)** - move `shouldApply`,
  `applyUpdate`, `hasLiveStripe`, and the live-Stripe takeover alert out of
  `app/api/apple/notifications/route.ts` into `lib/services/apple-billing.ts` as
  `applyAppleUpdate(row, update, { environment, signedAt })`. It returns
  `{ applied: boolean }`. No behavior change.
  *Done when:* every existing `app/api/apple/notifications/route.test.ts` case passes unchanged, a short `lib/services/apple-billing.test.ts` covers the following, and `npm run build` passes:
  - a stale event is skipped
  - a non-owner event on a Stripe row is skipped
  - ownership is taken
  - the takeover alert fires

- [x] **Step 4 - Shared subscription response** - `lib/api-subscription.ts`
  exporting `toSubscriptionResponse(sub)` (the exact shape below), and use it in
  `app/api/v1/billing/subscription/route.ts`.
  *Done when:* the existing subscription route test still passes against the same JSON, and `npm run build` passes.

- [x] **Step 5 - `POST /api/v1/billing/apple/transactions`** - new route. Flow:
  1. `requireAuth`, then read `{ signedTransaction }`. A missing or empty value returns 400 `VALIDATION_ERROR`.
  2. Run `verifyTransaction`. A non-retryable failure returns 400
     `INVALID_TRANSACTION`, and a retryable one returns 502 `UPSTREAM_ERROR` with an alert.
  3. A missing `APPLE_PRODUCT_ID` returns 500 with an alert.
  4. Run `mapAppleTransaction`. `null` returns 422 `UNPROCESSABLE` ("This purchase is not the Odometry Pro plan.").
  5. Load the caller's row by `userId`. It belongs to them only if
     `tx.appAccountToken === row.appAccountToken` or
     `tx.originalTransactionId === row.appleOriginalTransactionId`. Otherwise return
     409 `CONFLICT` ("This App Store subscription belongs to another Odometry account.").
  6. Call `applyAppleUpdate` with `signedAt = tx.signedDate`. A `P2002` on
     `appleOriginalTransactionId` returns 409 `CONFLICT` with an alert.
  7. Re-read the row and return `toSubscriptionResponse`, also when the update was
     skipped as stale, so retries are idempotent.

  *Done when:* `app/api/v1/billing/apple/transactions/route.test.ts` (verifier and Prisma mocked) passes for:
  - a first purchase linking by token, which returns `provider: "APPLE"` and `hasAccess: true`
  - a restore by `originalTransactionId`
  - another user's token, which returns 409
  - a wrong product, which returns 422
  - a bad signature, which returns 400
  - a retryable failure, which returns 502
  - an expired transaction on a Stripe-owned row, which leaves it untouched and returns 200 with the current state
  - a stale transaction, which returns 200 unchanged
  - no auth, which returns 401

  `npm run build` passes.

- [x] **Step 6 - Stripe guards** - in `lib/services/billing.ts`:
  - `createCheckoutUrl` returns `CONFLICT` ("Your subscription is managed in the
    App Store.") when `provider === "APPLE"` and `status !== "canceled"`.
  - `createPortalUrl` returns `CONFLICT` with the same message when `provider === "APPLE"`.

  Both web actions and both `/api/v1/billing/*` routes inherit this automatically.
  *Done when:* `npm test` passes with tests for:
  - an Apple `active` row refused at checkout
  - an Apple `canceled` row allowed through to checkout
  - an Apple row refused at the portal
  - a Stripe row still working on both

- [x] **Step 7 - `/billing` App Store state (UI)** - select `provider` on the
  billing page. For an Apple-backed row in `active`, `past_due`, or `canceled`:
  - replace the portal and "Update payment method" buttons with an "App Store"
    badge row and the text "Managed in the App Store. Change or cancel it on your
    iPhone in Settings > Apple ID > Subscriptions."
  - keep "Resubscribe" for `canceled` (Stripe is allowed once Apple has lapsed)
  - change the past-due copy so it doesn't say "charge your card"

  Stripe and trial states render exactly as before.
  *Done when:* screenshots at mobile width show:
  - an Apple `active` row
  - an Apple `past_due` row
  - an unchanged Stripe `active` row (row state set on a dev branch database)

  `npm run build` passes.

- [x] **Step 8 - Profile note + deletion warning (UI)** - select `provider` on
  `/profile`:
  - the plan row shows "via App Store" when it is Apple-backed
  - `DeleteAccount` takes a `hasAppleSubscription` prop (Apple-backed and not
    `canceled`). When true, the open panel shows a warning above the confirm field:
    "Deleting your account does not cancel your App Store subscription. Cancel it
    first in Settings > Apple ID > Subscriptions, or Apple will keep charging you."

  Deletion itself is not blocked.
  *Done when:* screenshots show:
  - the profile with the App Store note
  - the open delete panel with the warning for an Apple row
  - the delete panel with no warning for a Stripe row

  `npm run build` passes.

- [x] **Step 9 - API Update 1.3 doc** - `blueprint/ios-conversion/api-update-1.3-app-store-subscriptions.md`
  in the 1.2 format (header table, compatibility, endpoints, flows, errors). It covers:
  - the `provider` and `appAccountToken` fields
  - the purchase flow with `appAccountToken`
  - the new transactions endpoint and its errors
  - restore
  - when to show StoreKit purchase versus "Managed on the web" (a live Stripe row)
  - the checkout/portal `409`s
  - the delete-account warning
  - Sandbox and TestFlight behavior

  It also states that 1.3 overrides the 1.0 guide's "No StoreKit in v1" and the Safari
  checkout guidance for the iOS app.
  *Done when:* every endpoint, field, status code, and error code in the doc matches
  the code from steps 4 to 6 (cross-checked against the route tests), with no em dashes.

## Files / areas

- `lib/apple.ts` (+ test): `verifyTransaction`, shared fallback
- `lib/apple-subscription.ts` (+ test): `mapAppleTransaction`
- `lib/services/apple-billing.ts` (+ test): new shared write service
- `app/api/apple/notifications/route.ts`: uses the service (no behavior change)
- `lib/api-subscription.ts`: new response helper
- `app/api/v1/billing/subscription/route.ts`: uses the helper
- `app/api/v1/billing/apple/transactions/route.ts` (+ test): new
- `lib/services/billing.ts` (+ tests): provider guards
- `app/billing/page.tsx`, possibly `components/billing/StatusBadge.tsx`
- `app/profile/page.tsx`, `components/profile/PreferencesForm.tsx`, `components/profile/DeleteAccount.tsx`
- `blueprint/ios-conversion/api-update-1.3-app-store-subscriptions.md`: new

No schema change and no migration.

## Data / contracts

**Load-bearing.** The iOS app builds against these.

**Request** `POST /api/v1/billing/apple/transactions` (Auth: yes, Sub: no):

```json
{ "signedTransaction": "<Transaction.jwsRepresentation>" }
```

**Response `200`** is the same shape as `GET /billing/subscription` (built by `toSubscriptionResponse`):

```json
{
  "hasAccess": true,
  "status": "active",
  "freeTrialEndsAt": "2026-11-30T18:00:00.000Z",
  "currentPeriodEnd": "2026-12-27T18:00:00.000Z",
  "isLifetimeFree": false,
  "provider": "APPLE",
  "appAccountToken": "6f1c2a9e-3b7d-4e2a-9c1f-0a5b8d7e4c21"
}
```

**Errors:**

| Status | Code | When |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | missing or empty `signedTransaction` |
| 400 | `INVALID_TRANSACTION` | signature, bundle ID, or environment check failed |
| 401 | `UNAUTHORIZED` | missing or invalid access token |
| 409 | `CONFLICT` | transaction belongs to another Odometry account |
| 422 | `UNPROCESSABLE` | not the Pro product |
| 502 | `UPSTREAM_ERROR` | Apple revocation check unreachable; retry |
| 500 | `INTERNAL_ERROR` | server misconfigured |

**Transaction mapping** (`mapAppleTransaction`):

| Transaction state | status | takes ownership |
| --- | --- | --- |
| other product | `null` (422) | - |
| `revocationDate` set | `canceled` | no |
| `expiresDate > now` | `active` | yes |
| expired or no `expiresDate` | `canceled` | no |

**Billing guards:** `POST /billing/checkout` returns `409 CONFLICT` for a live
Apple row, and `POST /billing/portal` returns `409 CONFLICT` for any Apple row, both
with "Your subscription is managed in the App Store."

## Testing

`npm test` (Vitest) is the gate.

- Steps 1, 2, 3, 5, and 6 add logic and ship tests. Use the existing `vi.hoisted`
  mock style (see `app/api/apple/notifications/route.test.ts`).
- Step 4 is covered by the existing subscription route test.
- Steps 7 and 8 are UI: screenshots plus the build.
- Step 9 is docs: cross-checked against the route tests.

Manual end-to-end check (after deploy, not a gate): a Sandbox purchase from a
TestFlight build returns `provider: "APPLE"` from the transactions call in the same
request, before the notification arrives.

## Notes for the AI

- **Never trust the client's claim of ownership.** Ownership comes only from the
  verified transaction's `appAccountToken` or an already linked
  `originalTransactionId`. Never take a user ID or email from the body.
- **A client push must never downgrade or steal.** Only an unexpired transaction
  takes ownership. Expired or revoked transactions write only to an Apple-owned row.
  The `appleLastEventAt` ordering check from 19a applies, so an old cached
  transaction can't undo a newer notification.
- Reuse the webhook's write path (step 3). Two copies of the ownership rules will drift.
- `verifyNotification` behavior must not change; its tests are the guard.
- No migration in this feature, but `npm run build` still runs `migrate deploy`
  against the `.env` database (see memory). That is harmless with no new migration.
  Don't add one.
- UI follows the existing billing card patterns (`StatusCard`, `StatusRow`,
  `StatusBadge`, `NoticeBanner`). Dark mode first, no inline styles.
- No em dashes in code, copy, or the doc. Comment only the why.
- **Open questions for the owner, not blockers:**
  1. **Tokenless transactions.** A purchase made outside the app (an offer code
     redeemed in the App Store app) has no `appAccountToken`, so step 5 returns 409
     for it. Offer codes are out of scope, so this is acceptable for now.
  2. **Stripe-live driver buying on iOS.** The server accepts it (the driver paid
     Apple) and alerts the owner to cancel Stripe, as the 19a webhook does. The 1.3
     doc tells iOS to hide StoreKit purchase while `provider == "STRIPE"` and
     `status == "active"`, so this should be rare.
