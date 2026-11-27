# Feature: App Store notifications backend

**From build-plan:** feature 19a (parent: 19. App Store subscriptions)
**Status:** complete

## Goal

Let the iOS app sell Pro through StoreKit while the server stays the only judge of
access. Apple sends signed App Store Server Notifications V2 to the backend whenever a
subscription starts, renews, fails, expires, or is refunded. This feature verifies
those messages, links each one to a driver, and writes the result into the existing
`Subscription` row, so `hasAccess()` and every `403 SUBSCRIPTION_REQUIRED` gate work
for Apple subscribers with no changes. Stripe stays fully working for web subscribers.

## How it fits together

1. iOS calls `GET /api/v1/billing/subscription` and reads a per-user `appAccountToken` (UUID).
2. iOS buys with `product.purchase(options: [.appAccountToken(token)])`.
3. Apple POSTs `{ signedPayload }` to `/api/apple/notifications`.
4. The server verifies the JWS chain against Apple's root CA, decodes the transaction,
   finds the user by `appleOriginalTransactionId` (or by `appAccountToken` on first
   contact), maps the event to a `SubscriptionStatus`, and saves it.
5. iOS refreshes `GET /billing/subscription`. In 19b it also POSTs the transaction
   right after purchase, which removes the notification delay.

## In scope

- Schema: a `BillingProvider` enum and Apple fields on `Subscription`, plus a migration with a backfill.
- `@apple/app-store-server-library` for JWS verification (`SignedDataVerifier`), with
  Apple root certificates embedded as constants.
- Environment handling: try Production, fall back to Sandbox. App Review and
  TestFlight purchase in Sandbox against the production server.
- A pure mapping from (notificationType, subtype, transaction) to a status update.
- `POST /api/apple/notifications` webhook route.
- **Provider ownership:** a subscribe event (Stripe `checkout.session.completed`,
  Apple `SUBSCRIBED`) takes ownership of the row. Every other webhook writes status
  only while its provider owns the row. The Stripe webhook gets this guard as well.
- `appAccountToken` and `provider` added to `GET /api/v1/billing/subscription`.
- New env vars documented in `AGENTS.md`.

## Out of scope (19b or later)

- `POST /api/v1/billing/apple/transactions` (client-pushed transaction for instant sync and restore). **19b.**
- Stripe checkout/portal refusing Apple-backed users, the web billing/profile copy,
  and the account-deletion warning. **19b.**
- The API Update 1.3 hand-off doc for the iOS team. **19b**, but the contract below is locked now.
- The App Store Server API client (status lookups, `requestTestNotification`,
  refund consumption responses). Needs an API key; not required to work correctly.
- Any iOS code, App Store Connect product setup, and price changes.
- Offer codes, promotional offers, Family Sharing (keep it off for this product).

## Build loop

Build one step at a time, never the whole feature at once.

1. Plan mode lays out the step before any code.
2. The AI implements just that step.
3. It shows the diff (not full files); you read it and understand it.
4. You approve, then choose whether to commit a checkpoint or roll straight on.
   Checkpoints are optional; `/complete` makes the real feature-level commit at the end.

Never accept a step you haven't read. If a diff is too big to review, the step was too big, so split it.

## Build steps

- [x] **Step 1 - Schema + migration** - add `BillingProvider` and the Apple fields
  (see Data / contracts) via `prisma migrate dev`. The migration backfills
  `provider = 'STRIPE'` where `stripeSubscriptionId IS NOT NULL` and generates
  `appAccountToken` for existing rows with `gen_random_uuid()`. **Run it against a
  dev branch database, not the `.env` prod URL** (see memory: a local build migrates prod).
  *Done when:* `prisma migrate status` is clean, every existing row has a unique
  `appAccountToken`, Stripe-backed rows show `provider = STRIPE`, and `npm run build` passes.

- [x] **Step 2 - Apple status mapping (pure)** - `lib/apple-subscription.ts` exporting
  `mapAppleNotification(input): AppleStatusUpdate | null`, with no I/O. Ships with
  `lib/apple-subscription.test.ts`.
  *Done when:* `npm test` passes, covering every row of the mapping table below plus:
  - the free-trial intro offer maps to `trialing`
  - a wrong `productId` returns `null`
  - an unknown type returns `null`
  - `currentPeriodEnd` comes from `expiresDate`

- [x] **Step 3 - JWS verifier wrapper** - `lib/apple.ts`: install
  `@apple/app-store-server-library`, add embedded root certs (`lib/apple-root-certs.ts`,
  base64 of AppleRootCA-G3), and `verifyNotification(signedPayload)`. It tries the
  Production verifier first and retries with Sandbox on `INVALID_ENVIRONMENT` or `INVALID_APP_IDENTIFIER` (Sandbox payloads carry no `appAppleId`, so Production rejects them on the app ID first), then
  returns the decoded notification, transaction, renewal info, and environment.
  Missing env vars throw a clear config error.
  *Done when:* `npm test` passes with the library mocked:
  - Production accepted
  - Sandbox fallback
  - a bad signature rejected
  - a bundle ID mismatch rejected
  - missing env vars throw

  `npm run build` also passes.

- [x] **Step 4 - Notifications webhook** - `app/api/apple/notifications/route.ts`:
  1. Read `{ signedPayload }`.
  2. Verify it; a failure returns 400.
  3. Ignore a `TEST` notification with a 200.
  4. Find the row by `appleOriginalTransactionId`, or by `appAccountToken` on first
     contact. No match means alert and return 200 (a deleted account or a missing
     token must not make Apple retry forever).
  5. Apply the mapping, writing only when the row's `provider` is `APPLE`, or the
     event is a subscribe event that takes ownership.
  6. Skip events whose `signedDate` is older than `appleLastEventAt` (out-of-order retries).
  7. Return 200. A DB failure alerts and returns 500, so Apple retries.

  If a subscribe event lands on a row with a live Stripe subscription, still take
  ownership (the driver has paid Apple) and `alertOnFailure` so the owner can cancel
  the Stripe one.
  *Done when:* route tests pass (verifier + Prisma mocked) for:
  - a first `SUBSCRIBED` that links by token
  - a renewal by `originalTransactionId`
  - `EXPIRED`, which sets `canceled`
  - a stale event, which is skipped
  - an unknown user, which returns 200 with an alert
  - a bad signature, which returns 400
  - a DB error, which returns 500
  - a `TEST` notification, which returns 200

- [x] **Step 5 - Stripe ownership guard** - in `app/api/stripe/route.ts`:
  - `checkout.session.completed` sets `provider = STRIPE`.
  - Every other status write adds `provider: { not: 'APPLE' }` to its `where`.

  *Done when:* a new `app/api/stripe/route.test.ts` proves:
  - a `customer.subscription.deleted` for a row now owned by Apple leaves its status untouched
  - a Stripe-owned row still updates as before

  `npm test` and `npm run build` pass.

- [x] **Step 6 - Expose the token + env docs** - `GET /api/v1/billing/subscription`
  adds `provider` and `appAccountToken`. Also add `APPLE_BUNDLE_ID`, `APPLE_APP_ID`,
  and `APPLE_PRODUCT_ID` to the `AGENTS.md` env table, plus the notification URL
  under "Third-party dashboard URLs" (App Store Connect, both Production and Sandbox
  URL fields).
  *Done when:*
  - `curl` with a valid access token returns both new fields
  - a route test asserts the shape
  - `npm test` and `npm run build` pass

## Files / areas

- `prisma/schema.prisma`, `prisma/migrations/<ts>_add_apple_billing/`
- `lib/apple-subscription.ts` (+ test): pure mapping
- `lib/apple.ts` (+ test), `lib/apple-root-certs.ts`: verification
- `app/api/apple/notifications/route.ts` (+ test): new webhook
- `app/api/stripe/route.ts` (+ new test): ownership guard
- `app/api/v1/billing/subscription/route.ts` (+ test)
- `AGENTS.md`: env vars and dashboard URL
- `package.json`: `@apple/app-store-server-library`

## Data / contracts

**Load-bearing.** 19b and the iOS app depend on these fields.

```prisma
enum BillingProvider {
  STRIPE
  APPLE
}

model Subscription {
  // existing fields unchanged
  provider                   BillingProvider?          // who currently backs `status`; null = trial only
  appAccountToken            String   @unique @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  appleOriginalTransactionId String?  @unique
  appleEnvironment           String?                   // "Production" | "Sandbox"
  appleLastEventAt           DateTime?                 // signedDate of the last applied notification
}
```

`hasAccess()` is **unchanged**: `isLifetimeFree`, `status === "active"`, or
`now < freeTrialEndsAt`.

**Mapping table** (`mapAppleNotification`):

| Apple notificationType (subtype) | status | Notes |
| --- | --- | --- |
| `SUBSCRIBED` (INITIAL_BUY, RESUBSCRIBE) | `active` (`trialing` if intro free trial) | takes ownership, links `originalTransactionId` |
| `DID_RENEW` (any), `OFFER_REDEEMED`, `REFUND_REVERSED` | `active` | |
| `DID_CHANGE_RENEWAL_STATUS`, `DID_CHANGE_RENEWAL_PREF`, `RENEWAL_EXTENDED` | unchanged | update `currentPeriodEnd` only (auto-renew off keeps access until expiry) |
| `DID_FAIL_TO_RENEW` (any), `GRACE_PERIOD_EXPIRED` | `past_due` | |
| `EXPIRED` (any), `REFUND`, `REVOKE` | `canceled` | |
| `TEST`, `CONSUMPTION_REQUEST`, `PRICE_INCREASE`, anything else | no-op | return 200 |

`currentPeriodEnd` is set from `transaction.expiresDate` whenever a transaction is present.

**API response** `GET /api/v1/billing/subscription`, with the two new fields
`provider` and `appAccountToken`:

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

**Webhook:** `POST /api/apple/notifications` takes the body `{ "signedPayload": "<JWS>" }`.
It returns 200 for anything handled or ignored, 400 for a bad signature or body,
and 500 for a server failure.

**New env vars:**

| Variable | Purpose |
| --- | --- |
| `APPLE_BUNDLE_ID` | bundle ID the verifier checks |
| `APPLE_APP_ID` | numeric App Apple ID, required to verify Production payloads |
| `APPLE_PRODUCT_ID` | the monthly Pro product ID; other products are ignored |

## Testing

`npm test` (Vitest) is the gate. Every step ships tests:

- Step 2: the mapping is pure logic, so it needs the full table and its edge cases.
- Step 3: the verifier wrapper, with `vi.mock('@apple/app-store-server-library')`.
- Steps 4 to 6: route tests in the existing style (`vi.hoisted` mocks for Prisma,
  the verifier, and `alertOnFailure`; see `app/api/v1/user/route.test.ts`).
- Step 1 is schema-only: `prisma migrate status` plus the build.

Manual end-to-end check (after deploy, not a gate): a Sandbox purchase from a
TestFlight build should flip `GET /billing/subscription` to `active` with
`provider: "APPLE"` within a minute.

## Notes for the AI

- Never trust an unverified payload. The verifier checks the x5c chain to Apple's
  root, the bundle ID, and the App Apple ID. Never decode a JWS without verifying it.
- Link the user only through `appAccountToken` (server-issued and unique), never
  through an email or user ID inside the transaction. Once linked, use
  `appleOriginalTransactionId` (stable across renewals).
- Return 200 for anything Apple should stop retrying (unknown user, ignored type).
  Return 5xx only for real server failures.
- Embed the root certs as TS constants. Reading `.cer` files with `fs` at runtime
  is not reliably bundled on Vercel.
- Sandbox is accepted in production on purpose (App Review). Store `appleEnvironment`
  so Sandbox subscribers can be told apart. TestFlight testers get free Sandbox Pro
  on prod data, which is acceptable for testers.
- Keep `lib/apple-subscription.ts` free of Prisma so it stays unit-testable. The
  route does the I/O.
- Follow existing patterns: `alertOnFailure`, `updateMany` with a scoped `where`, no
  em dashes, and comments only for the why.
- **Open questions for the owner, not blockers:**
  1. **Trial stacking.** *Resolved 2026-11-27: the App Store product has no intro free trial.* (Also, `hasAccess()` does not grant access on `trialing`, so a trial outside `freeTrialEndsAt` would be locked out.)
  2. **Billing grace period.** If it's enabled in App Store Connect, Apple expects
     access to continue during the grace window. This spec maps `DID_FAIL_TO_RENEW`
     to `past_due` (no access), matching Stripe. Recommendation: leave grace period off for now.
