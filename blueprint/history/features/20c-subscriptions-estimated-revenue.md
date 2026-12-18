# Feature: Subscriptions and estimated revenue

**From build-plan:** feature 20c
**Status:** complete

## Goal

Extend `/admin` to answer two more questions from existing data: do trials turn into
paying drivers, and roughly how much does Odometry earn per month right now?

## Design reference

No mockup. Reuse the `/admin` page frame and `AdminStat` cards.

## In scope

- Trials: active, ending within 7 days, and expired without subscribing
- Trial-to-paid conversion
- Payers, split by Stripe and App Store, and estimated MRR
- Past due, canceled, and lifetime-free slots used

## Out of scope

- Churn, MRR history, refunds, and drivers who turned off renewal but still have access.
  The app overwrites that data today (21b).
- Real revenue, discounts, fees, tax, and any call to Stripe or Apple (22b, 22d)
- Feature use and driver totals (20d)
- Granting lifetime-free access, changing who has access, or fixing how webhooks map
  statuses
- Replacing the `$3.99` text already on the billing and landing pages
- Schema changes, per-driver views, charts, and an API for iOS

## Build loop

Build one step at a time. Show the diff, prove the done-when, and wait for approval
before the next step.

## Build steps

- [x] **Step 1 - Subscription states** - sort each account into one state, add the query,
  and add a Subscriptions section below Retention with six cards: active trials, trials
  ending soon, expired trials, paying drivers, past due, and canceled. *Done when:* tests
  cover every state, the order of the rules, the exact trial-end and 7-day boundaries,
  and App Store sandbox rows; an empty database shows zeros; and the page figures match a
  direct count on a non-production database.
- [x] **Step 2 - Conversion, MRR, and lifetime slots** - three more cards, plus a shared
  price and lifetime cap. *Done when:* tests cover conversion with no ended trials, a
  driver who subscribed mid-trial, and a payer who later canceled; conversion reads "No
  data yet" when no trial has ended; MRR is payers x $3.99, and $0.00 with no payers;
  lifetime slots include the demo account; and the page figures match a direct count on a
  non-production database.

## Files / areas

- `lib/admin-subscriptions.ts`, `lib/admin-subscriptions.test.ts` (new) - calculations
- `lib/services/admin-subscriptions.ts` (new) - queries
- `lib/subscription.ts` - export `PRO_PRICE_USD` and `LIFETIME_FREE_CAP`
- `prisma/demo-user.ts` - import the cap instead of defining its own
- `app/admin/page.tsx` - new section

## Data / contracts

No migration. Reuse `requireAdmin()`, `realUserWhere()`, `rate()`, and `formatRate()`
from 20a.

**Load-bearing:** every account has exactly one state, set by the first rule that matches.
21a's daily snapshot should use the same states.

| Order | State | Rule |
| --- | --- | --- |
| 1 | `lifetime` | `isLifetimeFree` |
| 2 | `sandbox` | `provider` is `APPLE` and `appleEnvironment` is `Sandbox` |
| 3 | `paying` | `provider` is set and `status` is `active` |
| 4 | `pastDue` | `provider` is set and `status` is `past_due` |
| 5 | `canceled` | `provider` is set and `status` is `canceled` |
| 6 | `trial` | `freeTrialEndsAt` is after now |
| 7 | `expired` | Everything else |

- **Why `provider`:** it is set only once a driver subscribes, and the App Store migration
  filled it in for older Stripe rows. `status` alone is not enough: it stays `trialing`
  after an app trial runs out.
- **Sandbox** rows are App Review and TestFlight purchases, not real money. They are left
  out of every card here. Check `provider` too, because a driver who later moves to Stripe
  keeps the old `appleEnvironment`.
- **Ending soon** is the part of `trial` that ends within 7 x 24 hours, boundary included.
  This matches the warning drivers see.

| Metric | Definition |
| --- | --- |
| Trial-to-paid | Accounts that ever subscribed / all accounts whose free trial has ended. Leaves out `lifetime` and `sandbox`. |
| Ever subscribed | `provider` is set, so past due and canceled drivers still count as converted |
| Estimated MRR | `paying` x `PRO_PRICE_USD`, shown as US dollars with cents |
| Lifetime slots | Every `isLifetimeFree` row, out of `LIFETIME_FREE_CAP` (5) |

- A driver who subscribes mid-trial is a payer right away, but joins the conversion rate
  only when their trial period ends. Otherwise early subscribers would inflate it.
- MRR leaves out past due drivers because they have not paid and have lost access. The
  22b plan includes them in Stripe's gross MRR, so settle on one definition in that spec.
- Lifetime slots are the one figure that does not use `realUserWhere()`. The cap covers
  all accounts, and the demo account takes a slot.

```ts
type SubscriptionState =
  | "lifetime" | "sandbox" | "paying" | "pastDue" | "canceled" | "trial" | "expired";

interface SubscriptionStats {
  trials: number;
  trialsEndingSoon: number;
  expiredTrials: number;
  paying: { total: number; stripe: number; apple: number };
  pastDue: number;
  canceled: number;
  // Added in step 2
  conversion: { converted: number; ended: number; rate: number | null };
  estimatedMrrUsd: number;
}
```

The service returns the lifetime slot count beside these, from its own query.

## Testing

- Vitest for `lib/admin-subscriptions.ts`. Pass `now` in; never read the clock inside it.
- Run `npm test`, `npm run lint`, and `npx next build`. Do not use `npm run build`: it
  also runs production migrations.
- Browser check against the Neon dev branch or a throwaway local database, never the
  `DIRECT_URL` in `.env`, which is production. Seed one account per state, a payer on each
  provider, and an `@odometry.dev` payer to prove it is left out.
- Screenshot `/admin` at phone and desktop widths, both seeded and empty.
- `prisma/demo-user.ts` still type-checks. Do not run it: it targets `DIRECT_URL`.

## Notes for the AI

- Server components only. Nothing here is interactive.
- Select only `status`, `provider`, `appleEnvironment`, `freeTrialEndsAt`, and
  `isLifetimeFree`. Never load names, emails, or Stripe and Apple IDs.
- Apply the sandbox rule in the calculation, not the query. A Prisma `not` filter on
  `appleEnvironment` would also drop every row where it is null.
- Card details carry the caveats:
  - Estimated MRR: "Payers x $3.99, before discounts, fees, and tax". Checkout accepts
    promotion codes, so the real figure can be lower.
  - Canceled: current state only. A driver who resubscribes is no longer counted.
  - Paying: includes drivers who have turned off renewal, until their paid period ends.
- Past due can include Stripe's `unpaid` and `paused`, which the webhook maps to it.
  Leave that mapping alone.
