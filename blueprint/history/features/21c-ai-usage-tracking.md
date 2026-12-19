# Feature: AI usage tracking

**From build-plan:** feature 21c
**Status:** complete

## Goal

The app throws away everything it learns from an AI request except the answer. Save the
result, tokens, estimated cost, and duration of each one, so the developer can see how
often photos are read correctly and what AI costs per driver. Store no photos, prompts,
responses, readings, or user IDs.

Past results can't be recovered, so each day before this ships is lost.

**Deadline nearby:** OpenAI shuts down `gpt-4o-mini`, the model behind all three AI
features, on January 14, 2027. Changing models is a separate fix. Shipping this first
gives a baseline to compare the new model against, but must not delay that fix.

## Design reference

No new design. Reuse `AdminStat` and the table style of `FeatureMixTable`. The admin
mockups in `prototypes/` belong to a separate redesign. Do not port `theme.css` here.

## In scope

- An `AiCall` table with one row per request sent to OpenAI
- Recording from odometer photos, earnings screenshots, and trend insights, on web and iOS
- A cost estimate from a price table in code
- Daily totals in `DailyMetric`, and deletion of rows after 90 days, in the existing daily job
- An "AI use" section on `/admin`
- Keeping OpenAI's error text out of Slack alerts and logs
- Privacy policy wording

## Out of scope

- Replacing `gpt-4o-mini` (separate `/fix`, due before January 14, 2027)
- A timeout on OpenAI requests. If the server stops a hung request, no row is saved.
- Counting failed insights toward the monthly limit of 5
- OpenAI's billed cost (22c)
- Whether drivers correct a reading (23a)
- Finding one driver's usage: impossible by design, because rows have no user ID
- General error counts (21d)

## Build loop

Build one step at a time. Show the diff, prove the done-when, and wait for approval
before the next step.

## Build steps

- [x] **Step 1 - Table and rules** - add the `AiCall` model, enums, and migration, plus
  pure functions for the cost estimate and for each feature's outcome. *Done when:* the
  migration SQL only adds two enums, one table, and its index; it applies to a development
  database; and tests cover cached tokens, missing usage, an unknown model, and every row
  of the outcome table.
- [x] **Step 2 - Return usage from OpenAI calls** - make `lib/openai.ts` return the answer
  with its usage and duration, and throw `OpenAIError` on failure. Move the JSON parsing
  repeated in the three parsers into one helper that can tell malformed JSON from an
  unreadable image. *Done when:* tests cover success, missing usage, an HTTP error, a
  network error, a non-JSON body, and an empty answer; no test error message contains the
  response body; and all existing AI tests keep their assertions on what drivers see.
- [x] **Step 3 - Record each request** - add `recordAiCall()` and call it from the three
  services. *Done when:* tests show exactly one row for each outcome, no row when OpenAI
  wasn't called, and an unchanged driver result when the insert fails; and on the
  development database, one real request of each kind saves a row with tokens and a cost.
- [x] **Step 4 - Daily totals and cleanup** - extend the daily job. *Done when:* tests show
  that a failed AI total doesn't stop the account snapshot, or the reverse, and that either
  returns 500; and on the development database, two runs give the same totals, today's rows
  aren't totaled, and a 91-day-old row is deleted while its day's total remains.
- [x] **Step 5 - Admin section** - add "AI use" after "Feature use". *Done when:* tests
  cover the rates, percentiles, and empty case; screenshots at phone and desktop widths
  show the seeded and empty states; and the figures match a direct count.
- [x] **Step 6 - Privacy policy** - add the wording below and the release date. *Done
  when:* a screenshot of `/privacy` shows the new text and the owner has approved it.

Release all six steps together, so recording never runs without the policy wording.

## Files / areas

- `prisma/schema.prisma` and one new migration
- `lib/ai-usage.ts` and test (new) - price table, cost, outcomes, and admin summary
- `lib/ai-response.ts` and test (new) - shared JSON parsing
- `lib/extract-parser.ts`, `lib/odometer-parser.ts`, `lib/insights-parser.ts` - use it
- `lib/openai.ts` and test
- `lib/services/ai-usage.ts` and test (new) - record, total, clean up, and read for `/admin`
- `lib/services/extraction.ts`, `lib/services/insights.ts`
- `lib/metrics.ts` - new metric names
- `app/api/cron/metrics/route.ts` and test
- `components/admin/AiUseTable.tsx` (new), `app/admin/page.tsx`, `app/privacy/page.tsx`
- Tests that mock OpenAI: `lib/services/services.test.ts`,
  `actions/odometer-extract.test.ts`, `actions/insights.test.ts`

## Data / contracts

**Load-bearing.** 22c compares these costs with OpenAI's bill.

```prisma
enum AiCallKind {
  SCREENSHOT
  ODOMETER
  INSIGHT
}

enum AiCallOutcome {
  OK
  LOW_CONFIDENCE
  UNREADABLE
  IMPLAUSIBLE
  PARSE_FAILED
  UPSTREAM_ERROR
}

/// Never store a user ID, exact time, image, prompt, response, or reading here.
model AiCall {
  /// Random, because a cuid contains the time it was created.
  id               String        @id @default(uuid())
  /// UTC day. An exact time could be matched to a driver's shift or insight.
  day              DateTime      @db.Date
  kind             AiCallKind
  outcome          AiCallOutcome
  /// The model the app asked for.
  model            String
  promptTokens     Int?
  cachedTokens     Int?
  completionTokens Int?
  /// Estimate. Null when usage or the model's price is unknown.
  costUsd          Decimal?      @db.Decimal(18, 6)
  durationMs       Int
  httpStatus       Int?
  /// Admin, demo, and test accounts.
  isInternal       Boolean

  @@index([day])
}
```

Changes from the reference plan: a day instead of `createdAt`, a random ID, and cost in
dollars to match `DailyMetric`.

### Outcomes

| Outcome | Odometer | Screenshot | Insight |
| --- | --- | --- | --- |
| `OK` | High confidence | Earnings and trips both read | All three fields returned |
| `LOW_CONFIDENCE` | Low confidence | Something read, but earnings or trips missing | - |
| `UNREADABLE` | No reading returned | Valid JSON, nothing read | - |
| `IMPLAUSIBLE` | Failed the plausibility check | - | - |
| `PARSE_FAILED` | Not a JSON object | Not a JSON object | Not JSON, or a field is missing |
| `UPSTREAM_ERROR` | Request failed or empty answer | Same | Same |

- `OK` means the answer looked complete, not that it was right.
- Outcomes are only for statistics. What the driver sees doesn't change.
- A missing `OPENAI_API_KEY` sends no request, so it saves no row. It still alerts.
- If saving the `Insight` fails after a good answer, the outcome is still `OK`.

### OpenAI calls

- Success returns `{ content, model, usage, durationMs }`. `usage` is
  `{ promptTokens, cachedTokens, completionTokens }`, or null if OpenAI leaves it out.
- `OpenAIError` carries `model`, `durationMs`, `httpStatus` (null if there was no response),
  and `usage` when an empty answer was still billed.
- Its message has only the status and OpenAI's short `error.code`, and the code only if it
  matches `^[a-z0-9_]+$`. That keeps causes such as `insufficient_quota` visible in alerts.
- Duration runs from sending the request to reading the whole body.

### Cost

`(prompt - cached) x input + cached x cached input + completion x output`

| Model | Input | Cached input | Output | Checked |
| --- | --- | --- | --- | --- |
| `gpt-4o-mini` | $0.15 | $0.075 | $0.60 | 2026-12-19 |

- Prices are per million tokens, from OpenAI's pricing page. Keep the checked date in code.
- Look up the price by the model the app asked for. OpenAI can return a dated name.
- OpenAI bills images as input tokens. Its docs don't say outright that `prompt_tokens`
  includes them, so check that in step 3: a photo should show thousands of prompt tokens.

### Recording

- `recordAiCall(userId, call)` looks up the email, sets `isInternal` with
  `isInternalEmail()`, and discards both. Never log or alert with either.
- Await it. It catches its own errors, sends one alert, and never changes the driver's result.
- In `extractOdometerFromPhoto`, read the last shift before calling OpenAI. Today that query
  runs afterwards, so a database error there would lose the row for a paid request.

### Daily totals

| Metric | `day` | `dimension` | Internal accounts |
| --- | --- | --- | --- |
| `ai_calls` | UTC day | `<kind>:<outcome>`, such as `ODOMETER:OK` | Left out |
| `ai_cost_usd` | UTC day | Kind, or `INTERNAL` | Under `INTERNAL` |

- OpenAI bills internal use too, so 22c must compare against the sum of every
  `ai_cost_usd` dimension.
- Total every finished UTC day still in `AiCall`, replacing earlier values. A missed run
  then fixes itself the next day. Never total today.
- Use one `INSERT ... SELECT ... GROUP BY ... ON CONFLICT DO UPDATE` per metric.
- In the same transaction, after totaling, delete rows with `day` more than 90 days ago.
- No row for a finished day means no requests. Unlike snapshots, zeros aren't written.
- Run this separately from `saveDailySnapshot()`, so one failing doesn't stop the other.
  Alert for each failure and return 500 if either fails.

### Admin section

Last 30 days, read from `AiCall`. Internal accounts are left out except in their own card.

| Card | Value | Detail |
| --- | --- | --- |
| Estimated AI cost | Sum of `costUsd` | Last 30 days |
| AI cost per active driver | That cost / monthly active drivers | Drivers who logged a shift in the last 30 days |
| Internal AI cost | Sum for internal accounts | Admin, demo, and test accounts |

The table has one column per kind (Odometer, Screenshot, Insight) so it fits a phone:

| Row | Definition |
| --- | --- |
| Requests | All rows |
| Worked | `OK` / requests |
| Needs checking | `LOW_CONFIDENCE` / requests |
| Not usable | `UNREADABLE`, `IMPLAUSIBLE`, and `PARSE_FAILED` / requests |
| OpenAI failed | `UPSTREAM_ERROR` / requests |
| Typical time | Median duration, without `UPSTREAM_ERROR` |
| Slowest 5% | 95th percentile duration, without `UPSTREAM_ERROR` |
| Cost per request | Cost / requests with a cost |

- Show small costs with enough decimals: a photo can cost under one cent.
- With no rows or no active drivers, show "No data yet", not 0 or an error.
- The note below says costs are estimates, gives the first recorded day if it is within the
  30 days, and counts answered requests with no cost estimate if there are any.

### Privacy policy wording (draft, not legal advice)

- **Technical information:** "For each AI request, we record the day, the type of request,
  whether it worked, how long it took, and what it cost. These records don't contain your
  name, account ID, photos, or shift details. We delete them after about 90 days and keep
  only daily totals."
- **How we use it:** extend the totals line with "and how often photos are read successfully".

## Testing

- Vitest for cost, outcomes, JSON parsing, the OpenAI client (with `fetch` mocked), the
  recorder, the three services, the admin summary, and the cron route.
- Include a test that the saved row has no user ID, email, or response text.
- The OpenAI mocks now return an object. Add `aiCall.create` to the Prisma mocks, or the
  recorder's caught error will trigger extra alerts.
- Mocks can't prove the SQL. Check totals, reruns, and deletion on a development database.
- Browser and curl checks: one request of each kind on the website, one photo through
  `/api/v1/import/odometer`, and one forced failure with a bad API key. Test accounts on
  `@odometry.dev` are recorded as internal, so also use another made-up address.
- Run `npm test`, `npm run lint`, and `npx next build`.

## Notes for the AI

- **Protect production.** `prisma.config.ts` reads `.env`, whose `DIRECT_URL` is the
  production database. Set `DIRECT_URL` to the development database in the shell and
  confirm the host before any `prisma migrate` command or test write. Never run
  `npm run build` locally: it runs migrations.
- Keep prompts, model settings, and driver-facing messages exactly as they are.
- `unwrap`, server actions, and the iOS API responses must not change.
- Real requests cost money. Use a few, with the photos in
  `blueprint/reference/odometer images/`.
- The model fix must add the new model's price, or its costs will be empty.
