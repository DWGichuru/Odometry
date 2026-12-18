# Admin dashboard reference plans

Research for the work after feature 20. These are inputs to `/feature`, not specs:
each item still gets its own spec, branch, and review.

| Build-plan item | Plan | Section |
| --- | --- | --- |
| 21a. Anonymous daily totals | [03-data-loss-plan.md](03-data-loss-plan.md) | 3 |
| 21b. Subscription history | [03-data-loss-plan.md](03-data-loss-plan.md) | 4 |
| 21c. AI usage | [03-data-loss-plan.md](03-data-loss-plan.md) | 5 |
| 21d. Error counts | [03-data-loss-plan.md](03-data-loss-plan.md) | 6 |
| 22a. Vendor links | [02-outside-sources-plan.md](02-outside-sources-plan.md) | 1, 12 |
| 22b. Stripe revenue | [02-outside-sources-plan.md](02-outside-sources-plan.md) | 3, 9 to 11 |
| 22c. OpenAI billed cost | [02-outside-sources-plan.md](02-outside-sources-plan.md) | 5 |
| 22d. App Store sales | [02-outside-sources-plan.md](02-outside-sources-plan.md) | 4a, 10 |
| 23a to 23c. Product events | [01-in-app-tracking-plan.md](01-in-app-tracking-plan.md) | 10 (Features A to C) |
| 24. Sentry | [02-outside-sources-plan.md](02-outside-sources-plan.md) | 7 |

## Settle before building

- **One daily-totals table.** Plan 03 proposes `DailyMetric` and plan 02 proposes
  `MetricSnapshot`. They do nearly the same job. Decide in the 21a spec whether one
  table can hold both; the default is to extend the 21a table in 22b, not add a second.
- **One privacy update.** Plans 01 and 03 each draft new policy wording. Combine the
  wording that applies to each release. The policy promises an email before material
  changes, so decide who must be told before any of 21 or 23 goes live.
- **Migrations.** `npm run build` applies pending migrations to production. Use
  `npx next build` to verify, and follow the migration notes in plan 03, section 9.

Each plan ends with the facts it could not verify. Recheck those when writing the spec.
