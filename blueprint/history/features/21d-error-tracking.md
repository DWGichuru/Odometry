# Feature: Error tracking

**From build-plan:** feature 21d
**Status:** complete

## Goal

Failures today go to the server log, which expires, and to Slack, which can't be charted.
Unhandled API and page errors reach only the log. Save a daily count of each type of error
so the developer can see what fails, how often, and what is new. Store no messages, user
IDs, URLs, or exact times.

Past errors can't be recovered, so each day before this ships is lost.

## Design reference

No new design. Reuse `AdminStat` and the table style of `AiUseTable`. The mockups in
`prototypes/` belong to feature 22 and have no errors section. Do not port `theme.css` here.

## In scope

- An `ErrorCount` table with one row per type of error per day
- Counting every `alertOnFailure` call, unhandled `/api/v1` errors, and unhandled server
  errors in pages, server actions, and other routes
- Counting each failure once, even when code alerts and then throws again
- Daily counts of webhook calls rejected for a bad signature, in `DailyMetric`
- An "Errors" section on `/admin`
- Privacy policy wording

## Out of scope

- Errors in the browser, iOS crashes, and stack traces (25)
- Slack alerts for unhandled errors. They are counted only; alerting on them belongs to 25.
- Removing emails, tokens, and IDs from Slack messages. Alerts still post `err.message`, so
  this deserves its own `/fix`.
- An error rate, which needs request counts from Vercel
- Errors that code catches and ignores, or that NextAuth handles itself
- Expected failures: `ApiError` responses and `ServiceFailure` results are not errors here
- Custom error pages (`error.tsx`)

## Build loop

Build one step at a time. Show the diff, prove the done-when, and wait for approval
before the next step.

## Build steps

- [x] **Step 1 - Table and rules** - add the `ErrorCount` model and migration, plus
  `lib/errors.ts` with the context types and a pure function that turns any thrown value
  into a safe name and code. *Done when:* the migration SQL only creates one table; it
  applies to a development database; and tests cover Prisma, Stripe, Node, and OpenAI
  errors, a thrown string, null, and a name or code that fails the pattern.
- [x] **Step 2 - Count alerts** - add `recordError()` and call it from `alertOnFailure`.
  Type its `context`, and replace the built-up name in the cron route with two fixed ones.
  *Done when:* tests show one count per alert, Slack still posted when the database fails,
  the count still saved when Slack fails, no repeat count for a marked error, and no write
  in development, preview, or a build; all Slack titles are unchanged; and
  `npx tsc --noEmit` reports no new errors.
- [x] **Step 3 - Count unhandled API errors** - call `recordError()` from
  `handleApiRequest`, and add `cause` to the four errors that replace an alerted one.
  *Done when:* tests show one count for an unhandled error, none for an `ApiError`, and one
  in total for an error that was alerted and then rethrown or wrapped; and API responses are
  unchanged.
- [x] **Step 4 - Count page and action errors** - add `instrumentation.ts`. *Done when:* in a
  production build against the development database, a temporary page that throws adds
  exactly one count under its route pattern, without its query string; an alerted error
  rethrown from a server action adds one count in total; and a redirect and a 404 add none.
  Remove the temporary code before review.
- [x] **Step 5 - Count rejected webhooks** - add the `webhook_rejected` metric to both
  webhook routes. *Done when:* tests show one count for a bad signature, none for a Stripe
  call with no signature header or an Apple call with no payload, no Slack alert, and the
  same 400 response when the count fails.
- [x] **Step 6 - Admin section** - add "Errors" after "AI use". *Done when:* tests cover the
  totals, sorting, "New" label, row limit, and empty case; screenshots at phone and desktop
  widths show seeded and empty states; and the figures match a direct count.
- [x] **Step 7 - Privacy policy** - add the wording below and update the date. *Done when:* a
  screenshot of `/privacy` shows the new text and the owner has approved it.

Release all seven steps together, so counting never runs without the policy wording.

## Files / areas

- `prisma/schema.prisma` and one new migration
- `lib/errors.ts` and test (new) - contexts, name and code rules
- `lib/admin-errors.ts` and test (new) - admin summary
- `lib/services/errors.ts` and test (new) - `recordError()` and the read for `/admin`
- `lib/alert.ts` and test, `lib/api-auth.ts` and test
- `instrumentation.ts` (new, repo root)
- `app/api/v1/shifts/route.ts`, `app/api/v1/shifts/[id]/route.ts`,
  `app/api/v1/user/profile/route.ts` - add `cause`
- `app/api/cron/metrics/route.ts`, `app/api/stripe/route.ts`,
  `app/api/apple/notifications/route.ts`, and their tests
- `lib/metrics.ts`, `lib/services/metrics.ts` - new counter
- `components/admin/ErrorTable.tsx` (new), `app/admin/page.tsx`, `app/privacy/page.tsx`

## Data / contracts

**Load-bearing.** Feature 22 charts these counts, and 25 runs alongside them.

```prisma
/// One row per type of error per UTC day. Never store a message, URL, ID, or exact time here.
model ErrorCount {
  day     DateTime @db.Date
  /// A fixed string from the code, or a route pattern such as "/shifts/[id]/edit".
  context String
  name    String
  /// Empty when the error has no safe code.
  code    String   @default("")
  count   Int      @default(1)

  @@id([day, context, name, code])
}
```

Changes from the reference plan's `ErrorEvent`:

- **No fingerprint hash.** The four columns are the key, and stay readable.
- **No `firstAt` or `lastAt`.** An exact time could be matched to a driver's activity, the
  same reason `AiCall` stores only a day.
- **No deletion after 180 days.** Rows are already daily totals with no personal data, and
  their number is limited by how many types of error exist, not by traffic.

### Name and code

- Both must match `^[A-Za-z0-9_.-]{1,64}$`. Otherwise the name becomes `Unknown` and the code
  is empty.
- **Name:** `err.name`. If that is just `Error` and `err.type` is a valid string, use the
  type: Stripe puts `StripeCardError` there. Never use `constructor.name`, which a
  production build can shorten. Anything thrown that isn't an `Error` is `Unknown`.
- **Code:** `err.code`, then `err.statusCode`, then `err.call.httpStatus` (`OpenAIError`).
- Never read `message`, `stack`, or Prisma's `meta`.

### Contexts

| Source | `context` |
| --- | --- |
| `alertOnFailure` | The caller's fixed string |
| `handleApiRequest` | `Unhandled API error` |
| `onRequestError` | Next.js `routeType` and `routePath`, such as `render /shifts/[id]/edit` |

- `AlertContext` is a union of every string callers pass today, so building one from driver
  data fails the type check. Keep the strings exactly as they are: Slack searches may rely on them.
- For `onRequestError`, use only `context.routeType` and `context.routePath`. `request.path`
  can hold reset and verification tokens, and headers hold cookies. Drop a trailing `/page`
  or `/route`, and anything from a `?` onward.

### `recordError(context, err)`

- Adds 1 with a single `INSERT ... ON CONFLICT DO UPDATE`, like `addToCounter`.
- Never throws. A failed write goes to `console.error` only. It must never call
  `alertOnFailure`, or a database failure would loop.
- **Counts once.** Before writing, mark the error with a hidden
  `Symbol.for("odometry.error-counted")` property, and skip any error that has it or whose
  `cause` chain does. Don't use a module-level `WeakSet`: Next.js may bundle
  `instrumentation.ts` separately, giving it its own copy. A frozen error or a thrown
  string can't be marked, so it may count twice.
- **Writes only in production:** `NODE_ENV` is `production`, `VERCEL_ENV` isn't `preview`,
  and `NEXT_PHASE` isn't `phase-production-build`. Local, preview, and build errors would
  otherwise be mixed into the counts of whichever database is configured. The webhook
  counter follows the same rule, so share one check.
- `alertOnFailure` starts the write and the Slack post together and waits for both, so
  neither delays or blocks the other.

A database outage can't be counted, because the count needs the database. Slack still
receives alerted failures.

### Rejected webhooks

| Metric | `day` | `dimension` |
| --- | --- | --- |
| `webhook_rejected` | UTC day | `STRIPE` or `APPLE` |

- Count only a signature that was sent and failed. A jump usually means a wrong secret or
  Apple setting.
- Anyone can call these URLs, so never alert. The count can grow, but not the table.
- A retryable Apple verification failure already alerts, so it counts as an error instead.

### Admin section

Read from `ErrorCount` by UTC day. Last 30 days includes today.

| Card | Value | Detail |
| --- | --- | --- |
| Errors | Sum of `count`, last 30 days | Last 30 days |
| Errors this week | Sum, last 7 days | The 7 days before that |
| Rejected webhooks | Sum, last 30 days | Stripe and App Store counts |

The table lists the 10 most frequent types in the last 30 days, then the most recent on a
tie. If there are more, say how many are hidden.

| Column | Content |
| --- | --- |
| What failed | Context, with the name and code below it in muted text |
| Count | Last 30 days |
| Last seen | Day, with "New" if the type first appeared in the last 7 days |

- Long contexts wrap, so the table never scrolls sideways on a phone.
- "First appeared" looks at all saved history, so every type is new in the first week.
- With no rows, show "No errors recorded in the last 30 days", not an error.
- The page header says internal accounts are left out. The note here must say that errors
  include them, because errors aren't linked to accounts. It also says that counts are
  failures, not drivers affected, because one retry loop can add many.
- An OpenAI failure appears here and under "AI use". Never add the two together.

### Privacy policy wording (draft, not legal advice)

- **Error records**, after "AI request records": "When something goes wrong, we add to a
  daily count of that type of error. These counts don't contain your name, email, account ID,
  or shift details."
- The "How we use it" section already covers finding and fixing errors.

## Testing

- Vitest for the name and code rules, the recorder, the production-only rule, `alertOnFailure`,
  `handleApiRequest`, both webhook routes, the cron route, and the admin summary.
- Include a test that an error whose message holds an email and an amount saves neither.
- The recorder does nothing under `NODE_ENV=test`, so existing tests need no new Prisma
  mocks. Recorder tests must set `NODE_ENV` themselves.
- `lib/alert.test.ts` must mock the recorder. Importing the real one loads `.env`.
- Mocks can't prove the SQL. Check repeat and parallel counts on a development database.
- Steps 4 and 6 need `npx next build` and `npx next start` against the development database,
  because `npm run dev` never writes counts.
- Run `npm test`, `npm run lint`, and `npx next build`. `main` already has 5 lint errors and
  22 type errors.

## Notes for the AI

- **Protect production.** `.env` holds the production `DIRECT_URL`, and Prisma commands use it.
  `.env.local` overrides it for the Next.js app only. Set `DIRECT_URL` to the development database in the shell and confirm the host
  before any migration, `next start`, or test write. Never run `npm run build` locally: it
  runs migrations.
- `instrumentation.ts` should import the recorder inside `onRequestError`, and only when
  `NEXT_RUNTIME` is `nodejs`. Prisma can't load in the Edge runtime.
- Next.js already leaves redirects, 404s, and closed connections out of `onRequestError`.
  Confirm this in step 4 instead of adding a filter.
- `lib/services/errors.ts` must not import `lib/alert.ts` or `lib/services/metrics.ts`,
  which would create an import loop.
- What drivers see, API responses, Slack messages, and log lines must not change.
