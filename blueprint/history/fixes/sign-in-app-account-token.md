# Sign-in returns the full subscription, including appAccountToken

**Type:** Fix

## The problem

The iOS client needs `appAccountToken` to tag StoreKit purchases so the App Store
notification and transaction routes can link them to the right `Subscription`. Today
it can't rely on the token being present, so an empty value reads as "web user"
instead of "something is wrong, refresh".

Where the token is and isn't returned:

| Endpoint | Returns `appAccountToken`? |
| -------- | -------------------------- |
| `GET /api/v1/billing/subscription` | Yes, via `toSubscriptionResponse` |
| `POST /api/v1/billing/apple/transactions` | Yes, via `toSubscriptionResponse` |
| `POST /api/v1/auth/sign-in` | **No** - builds its own `SubscriptionInfo` without `appAccountToken` or `provider` |

The column itself is safe: `appAccountToken` is `NOT NULL` with a `gen_random_uuid()`
default, and the migration backfilled every existing row with its own UUID. So the gap
is the sign-in payload, which is the first subscription data the app sees.

## The fix

- `app/api/v1/auth/sign-in/route.ts` drops its hand-built `SubscriptionInfo` and
  returns `toSubscriptionResponse(user.subscription)` from `lib/api-subscription.ts`.
  Sign-in's `subscription` then matches `GET /billing/subscription` field for field,
  adding `provider` and `appAccountToken`.
- The token is returned for every user, lifetime-free included. Lifetime users never
  purchase, so the iOS client simply doesn't use it; filtering it out would add a
  special case for no benefit and reintroduce the "empty means something" ambiguity.
- Keep the missing-row behavior as an error (sign-in throws, `GET /subscription`
  returns 404). Every sign-up path creates the row, so a missing row is a real fault
  the client should treat as an error, not something to paper over with a new trial.

Must not break:

- Existing sign-in fields (`hasAccess`, `freeTrialEndsAt`, `status`,
  `currentPeriodEnd`, `isLifetimeFree`) keep their names and formats; the change is
  additive for the iOS client.
- 401 / 403 (`EMAIL_NOT_VERIFIED`) paths are unchanged.

## Build steps

- [x] **Sign-in uses the shared subscription shape** - swap the inline object for
   `toSubscriptionResponse`, remove the now-unused `SubscriptionInfo` interface and
   `hasAccess` import, and add `app/api/v1/auth/sign-in/route.test.ts` (Prisma,
   bcrypt, and `generateTokens` mocked) covering: success returns `subscription`
   with `appAccountToken` and `provider`; wrong password is 401; unverified email
   is 403.
   **Done when:** `npm test` and `npm run build` pass, and the new test asserts
   `subscription.appAccountToken` equals the row's token.

## Verify

- `npm test` green, including the new sign-in test.
- Against the dev server, sign in with a verified credentials user:
  `curl -s -X POST localhost:3000/api/v1/auth/sign-in -H 'content-type: application/json' -d '{"email":"...","password":"..."}' | jq .data.subscription`
  shows a UUID `appAccountToken` and a `provider` field, matching
  `GET /api/v1/billing/subscription` for the same user.
- Note: `npm run build` runs `prisma migrate deploy` against the DB in `.env`; this fix
  has no migration, so that's a no-op here.
