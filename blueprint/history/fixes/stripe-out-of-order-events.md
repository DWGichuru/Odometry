# Late Stripe events can overwrite newer subscription status

**Type:** Fix

## The problem

Stripe doesn't guarantee event order and retries failed deliveries
(https://docs.stripe.com/webhooks#event-ordering). `app/api/stripe/route.ts` treats each
event as current, so a late one overwrites newer state:

| Late event | What happens |
| --- | --- |
| `customer.subscription.updated` after a cancellation | The canceled driver becomes `active` again and keeps free access, since no later event corrects it |
| `customer.subscription.updated` from before a successful payment retry | A paying driver becomes `past_due` and loses access |
| `checkout.session.completed` for an old, ended subscription | The driver's newer, live subscription is canceled in Stripe |

Invoice events had the same flaw, but a second bug hid it: the code read
`invoice.parent.subscription`, while Stripe's types put it at
`invoice.parent.subscription_details.subscription`. In that format every invoice event
was silently ignored. The old tests used the wrong shape, so they passed.

## The fix

- For updates and invoices, fetch the subscription from Stripe and save its current
  status and period end instead of inferring them from the event.
- Never move a canceled row back to another status for the same subscription. Canceled is
  final in Stripe, and this closes the gap when two events are processed at once.
- Read the subscription ID from the correct place on the invoice.
- Ignore a completed checkout whose subscription has already ended.

Must not break:

- Apple-owned rows stay untouched, and rows with no provider still update.
- A driver who canceled can subscribe again: that checkout has a new subscription ID.
- A failed Stripe request still returns 500, so Stripe retries the event.

Out of scope: correcting rows that are already wrong, and how `unpaid`, `paused`, and
`incomplete_expired` map to `past_due`.

## Build steps

- [x] **Save current status, not event status** - the first three parts of the fix, with
  tests. *Done when:* late update and invoice events leave the correct status, realistic
  invoice events are no longer ignored, and the update tests fail on the old code.
- [x] **Ignore ended checkouts** - the last part, with a test. *Done when:* a late
  checkout for an ended subscription cancels nothing and leaves the row alone, and the
  test fails on the old code.

## Verify

- `npm test`, plus a build with `npx next build`.
