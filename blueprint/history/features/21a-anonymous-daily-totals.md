# Feature: Anonymous daily totals

**From build-plan:** feature 21a
**Status:** complete

## Goal

Keep counts that the app loses today. When a driver deletes their account, every trace
goes, so past figures shrink. Count sign-ups and deletions as they happen, and save
account and subscriber totals once a day, without storing anything about a person.

Counting can't be backfilled: each day before this ships is lost.

## Design reference

No new design. Reuse `AdminStat` on the current `/admin` page. The admin mockups in
`prototypes/` belong to a separate redesign that is not in the build plan. Do not port
`theme.css` here.

## In scope

- One `DailyMetric` table, which 21c, 22b, 22c, and 22d can also use
- Sign-up counts from the website and the iOS API
- Deletion counts, with separate breakdowns by sign-up month and subscription state
- A protected daily job that saves account and subscriber totals
- Three cards on `/admin`, plus the date of the last daily snapshot
- Privacy policy wording for these totals

## Out of scope

- Subscription starts, renewals, cancellations, and churn (21b)
- AI and error counts (21c, 21d)
- Stripe, OpenAI, and App Store figures, and their sync status (22b to 22d)
- Trend charts and "a month ago" comparisons: there is no history to show yet
- Correcting the weekly sign-up chart or retention rates for deleted accounts
- A daily snapshot of active drivers
- Deletions by number of shifts logged (see Privacy rules)
- Recovering past deletions from Stripe

## Build loop

Build one step at a time. Show the diff, prove the done-when, and wait for approval
before the next step.

## Build steps

- [x] **Step 1 - Table and metric names** - add the `DailyMetric` model and migration,
  the typed names and UTC date helpers, and the two write helpers (add to a counter, set
  a snapshot value). *Done when:* the migration SQL only creates one table and one index;
  it applies to a development database; tests cover UTC day and month boundaries; and on
  that database, two concurrent adds give 2 and two sets leave the latest value.
- [x] **Step 2 - Count sign-ups** - move the duplicated account creation in the web and
  API sign-up into one `createAccount()` service that also adds 1 to `signups`. *Done
  when:* a sign-up through each path adds 1; tests prove an internal email is not counted,
  a duplicate email is not counted, and a failed counter still creates the account.
- [x] **Step 3 - Count deletions** - add the deletion counters to `deleteAccount()`.
  *Done when:* deleting a test account adds 1 to the total and to one row in each
  breakdown; tests cover every subscription state, an account with no subscription, an
  internal account, and a failed counter that still deletes the account; a wrong password
  or Stripe failure counts nothing; and the existing deletion rules still pass.
- [x] **Step 4 - Daily snapshot job** - add `GET /api/cron/metrics`, its schedule in a new
  `vercel.json`, and `CRON_SECRET` in `AGENTS.md` and `.env.example`. *Done when:* tests
  show 401 for a missing, wrong, or unset secret and 500 plus an alert when the database
  fails; two runs on one day leave one set of rows; and the saved figures match `/admin`.
- [x] **Step 5 - Admin cards** - add the three cards and the last snapshot date to Growth,
  and correct the page intro. *Done when:* screenshots at phone and desktop widths show
  the seeded and empty states, and the figures match a direct count.
- [x] **Step 6 - Privacy policy** - add the wording below and a new "last updated" date.
  *Done when:* a screenshot of `/privacy` shows the new text and the owner has approved
  the wording.

## Files / areas

- `prisma/schema.prisma` and one new migration
- `lib/metrics.ts`, `lib/metrics.test.ts` (new) - names, dates, and which counters to add
- `lib/services/metrics.ts` and test (new) - writes, snapshot, and reads for `/admin`
- `lib/admin.ts` and test - `isInternalEmail()`, sharing its rules with `realUserWhere()`
- `lib/services/account.ts` and test - `createAccount()` and deletion counters
- `actions/auth.ts`, `app/api/v1/auth/sign-up/route.ts` - call `createAccount()`
- `app/api/cron/metrics/route.ts` and test, `vercel.json` (new)
- `app/admin/page.tsx`, `app/privacy/page.tsx`, `AGENTS.md`, `.env.example`

## Data / contracts

**Load-bearing.** Later features write to this table.

```prisma
/// Totals only. Never store an ID, email, or free text in `dimension`.
model DailyMetric {
  day       DateTime @db.Date
  metric    String
  dimension String   @default("")
  value     Decimal  @db.Decimal(18, 6)

  @@id([day, metric, dimension])
  @@index([metric, day])
}
```

This replaces both `DailyMetric` and `MetricSnapshot` in the reference plans. `Decimal`
lets 22b store money here, with the currency code in `dimension`. Sync status gets its own
table in 22b.

| Metric | Kind | `day` | `dimension` |
| --- | --- | --- | --- |
| `signups` | Counter | UTC day | none |
| `account_deletions` | Counter | UTC day | none |
| `account_deletions_by_cohort` | Counter | First day of the deletion month | Sign-up month, `2026-12` |
| `account_deletions_by_state` | Counter | First day of the deletion month | `SubscriptionState` |
| `accounts` | Snapshot | UTC day | none |
| `accounts_by_state` | Snapshot | UTC day | `SubscriptionState` |
| `paying_by_provider` | Snapshot | UTC day | `STRIPE`, `APPLE` |

- `SubscriptionState` is the seven states from 20c. Reuse `subscriptionState()`.
- Snapshots write every dimension, including zeros. A missing day is a gap, not a zero.
- An account with no `Subscription` row is counted in the totals but in no state.
- All metrics leave out internal accounts.

### Privacy rules

- **Breakdowns are monthly.** With daily rows, one deletion on a quiet day would show its
  sign-up month and subscription state side by side, describing one person. Monthly rows
  reduce this but do not remove it: a month with a single deletion still has the problem.
- **No shift-count breakdown** (owner agreed, 2026-12-18). The reference plan lists one, but no planned figure uses
  it, and it would make a person easier to single out.
- **No `updatedAt`.** It would record the exact time of the latest deletion.

### Writing counters

- Add with one atomic statement through `$executeRaw`: `INSERT ... ON CONFLICT (day,
  metric, dimension) DO UPDATE SET value = "DailyMetric".value + EXCLUDED.value`.
- Put the counters in the same transaction as the account change, so a failed sign-up or
  deletion is never counted. Write the daily total first, so concurrent deletions lock
  rows in the same order.
- **Counting must never block a driver.** If the transaction fails, retry once without the
  counters. If the retry works, call `alertOnFailure` and accept the undercount. If it
  fails too, throw its error, as today.
- Read the subscription state in the first query of `deleteAccount()`, before calling
  Stripe. Deleting the customer triggers a webhook that can set the status to `canceled`.

### Daily job

- Schedule: `0 18 * * *` (UTC). On Vercel's Hobby plan it can run any time in that hour,
  which is well clear of midnight. 22b needs the same time for Apple's reports.
- Check `Authorization: Bearer <CRON_SECRET>`. Return 401 if the variable is unset.
- Vercel does not retry failed runs and can send one twice. The job overwrites the day's
  values, so a repeat is harmless.
- Vercel runs it on production only and calls cron jobs "legacy", with a move to Schedules
  planned but no end date given. The route would stay the same.

### Admin cards

| Card | Value | Detail |
| --- | --- | --- |
| Accounts ever created | Current accounts + `account_deletions` | Not counting deletions before `<start date>` |
| Accounts deleted | Sum of `account_deletions` | Since `<start date>` (UTC) |
| Deleted while paying | `paying` in `account_deletions_by_state` | Of `<n>` deleted accounts |

- Start date is the earliest `day` among `signups`, `account_deletions`, and `accounts`.
  Leave out the monthly metrics, whose `day` can be before counting began.
- Before any rows exist, show "No data yet" instead of 0.
- Below the cards: "Last daily snapshot: `<date>`", or "No daily snapshot yet". This is the
  only sign that a scheduled run was missed.
- "Accounts ever created" does not use `signups`: adding deletions to current accounts also
  covers drivers who joined before counting began. Someone who deletes and signs up again
  counts twice.

### Privacy policy wording (draft, not legal advice)

- **How we use it:** "To understand how Odometry is used, through totals such as how many
  accounts are created or deleted."
- **Deletion:** "We keep totals, such as how many accounts were deleted in a month, the
  month they signed up, and their subscription status. These totals don't contain your
  name, email, or account ID."

## Testing

- Vitest for the metric rules, `isInternalEmail()`, both account services, and the cron
  route, with Prisma mocked. Pass `now` into pure functions.
- `isInternalEmail()` and `realUserWhere()` must agree on admin, demo, and test emails.
- Mocks can't prove the SQL. Check adding, overwriting, and concurrent writes on a
  development database.
- Browser and curl checks: sign up through both paths, delete an account, call the job
  twice, then compare `/admin` with a direct count. `@odometry.dev` emails are not counted,
  so use another made-up address. Use test Stripe keys and block real emails.
- Run `npm test`, `npm run lint`, and `npx next build`.

## Notes for the AI

- **Protect production.** `prisma.config.ts` reads `.env`, whose `DIRECT_URL` is the
  production database. Set `DIRECT_URL` to the development database in the shell and
  confirm the host before any `prisma migrate` command or test write. Never run
  `npm run build` locally: it runs migrations.
- Keep `createAccount()` behavior identical: same fields, same one-month trial. Stripe
  customer creation and verification email stay in the callers.
- The `createUser` event in `auth.ts` appears unreachable. Leave it alone.
- Scripts and test seeds write users directly, so they are not counted. Keep it that way.
- Never log or alert with an email or user ID from the counter code.
- Set `CRON_SECRET` in Vercel (Production) before deploying. A new value takes effect only
  on the next deployment. Use at least 16 letters and numbers.
- The owner decided on 2026-12-18 that drivers don't need an email about this policy change.
  The new wording still ships in the same release as the counting.
