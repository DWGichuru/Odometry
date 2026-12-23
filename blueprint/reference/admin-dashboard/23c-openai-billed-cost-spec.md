# Feature: OpenAI billed cost

**From build-plan:** feature 23c
**Status:** deferred (2026-12-23), waiting for an OpenAI organization admin key
**Plan:** `blueprint/reference/admin-dashboard/02-outside-sources-plan.md`, sections 5 and 9 to 13. Where this spec differs, this spec wins.

## Goal

Show what OpenAI actually billed for the Odometry project next to the app's own estimate from 21c. The daily metrics job reads OpenAI's organization costs endpoint and saves daily totals by line item in `DailyMetric`, and the Usage tab shows billed spend, the app estimate, the unexplained gap, cost per active driver, and spend by line item.

No migration: 23c reuses `MetricSync` (23b added it as a string keyed table for this) and `DailyMetric`. Existing 23b sync and revenue cards stay as they are.

## Design reference

No new mockup. Match the existing admin cards: `AdminCard`, `Facts`, `EmptyBox`, `CardSkeleton`, `CardBoundary`, the sync note in `StripeSyncNote`, and the table style in `StripeRevenueCard` and `AiUseTable`. The card sits on the Usage tab after "AI use" as a full-width card.

## In scope

- A strict parser for `GET /v1/organization/costs` responses, grouped by `line_item`
- A fetcher with the organization admin key and project filter, following `next_page`
- Saving daily billed spend by line item in `DailyMetric`, with full history on the first run and a trailing 7-day refetch after that
- Adding the sync to the existing daily `/api/cron/metrics` job and documenting the two new env vars
- An "OpenAI billed cost" card on `/admin/usage` with the same not connected, waiting, failed, no spend, up to date, and out of date states as the Stripe cards
- Billed spend, app estimate from `ai_cost_usd`, unexplained gap, cost per active driver, and spend by line item

## Out of scope

- App Store sales, combined Stripe and Apple revenue (23d), and Sentry (25)
- The OpenAI token usage endpoint; `AiCall` already records tokens per feature
- Changing `AiCall`, its retention, prompts, model, or price table
- Per-driver or per-key cost: `AiCall` has no user ID by design and the costs endpoint is read without `user_id` or `api_key_id` grouping
- Currency conversion, tax, discounts, or credits beyond summing `amount.value`
- A sync button, webhook, new `/api/v1` route, or backfill script
- Changing the Revenue tab's MRR or the existing "AI use" card

## Build loop

Build one step at a time, never the whole feature at once.

1. Plan mode lays out the step before any code.
2. The AI implements just that step.
3. It shows the diff (not full files); you read it and understand it.
4. You approve, then choose whether to commit a checkpoint or roll straight on. Checkpoints are optional; `/complete` makes the real feature-level commit at the end.

Never accept a step you haven't read. If a diff is too big to review, the step was too big, so split it.

## Build steps

- [ ] **Step 1 - Parser and metric names** - add `lib/openai-costs.ts` with `parseOpenAiCostsPage` and `aggregateOpenAiCosts`, and add the OpenAI metric names to `lib/metrics.ts`. *Done when:* tests cover several buckets and results, `next_page` and `has_more` handling including `has_more` true without a cursor throwing, an empty bucket/day, zero values skipped, null or blank `line_item` becoming `unlabeled`, negative adjustments kept, a non-USD currency throwing, malformed responses throwing, and aggregation of repeated day and line item pairs; `npx tsc --noEmit` passes.
- [ ] **Step 2 - Fetch, paginate, and save** - add `lib/services/openai-costs.ts` with the plain-fetch client, the paginated reads, and `syncOpenAiCosts()`. *Done when:* tests cover missing env skipping all work, the first run starting at `2026-07-01` UTC, later runs starting 7 days before the UTC day of `lastSuccessAt`, `bucket_width=1d`, `group_by=line_item`, `limit=180`, the project filter, following several pages, a repeated `next_page` failing instead of looping, an empty account succeeding, a 401 saving `OpenAiCostsError 401` and leaving old rows, a failure keeping old rows and rethrowing, and a failed status write not hiding the original error; and no response body or key appears in errors or saved status.
- [ ] **Step 3 - Daily job and env docs** - add the sync to `JOBS` in `app/api/cron/metrics/route.ts`, add its alert context in `lib/errors.ts`, update the route test, and add `OPENAI_ADMIN_KEY` and `OPENAI_PROJECT_ID` to the env table in `AGENTS.md`. *Done when:* tests show the OpenAI job runs with the right secret, a failure returns 500 and alerts with `OpenAI costs failed` while the other jobs still run, another job failing does not stop OpenAI, and `AGENTS.md` lists both variables as Production only with the skipped sync behavior.
- [ ] **Step 4 - Card logic and loader** - add `lib/admin-ai-costs.ts` with sync states and copy, period totals, gap, line items, cost per active driver, and signed money formatting, plus a cached `getOpenAiFigures()` loader. *Done when:* tests cover every row of the state table below, removing the config with old figures becoming out of date, period totals for 30 days, 90 days, and all time with today left out, summing every `ai_cost_usd` dimension including `INTERNAL`, billed rows with no `ai_cost_usd` rows, positive, negative, and zero gaps, line items grouped and sorted, null when there are no active drivers, and signed formatting; `npm test` passes.
- [ ] **Step 5 - OpenAI billed cost card** - add `components/admin/OpenAiCostCard.tsx` and place it on `/admin/usage` after "AI use" inside `CardBoundary`. *Done when:* screenshots show the up-to-date card with both figures, the gap, cost per active driver, and line item table in light and dark themes at 1280 and 320 px with no sideways page scroll; screenshots show the not connected, failed, empty, and out of date copies; changing the period changes billed, estimate, gap, and line items but not the 30-day cost per driver; a signed-in non-admin gets a 404 on `/admin/usage`; and `npm test`, `npm run lint` (only the known older errors), and `npx next build` pass.

## Files / areas

- `lib/metrics.ts` and test - `OPENAI_METRICS` and `OPENAI_DAILY_METRICS`
- `lib/openai-costs.ts` and test (new) - cost page parser, error type, aggregation
- `lib/services/openai-costs.ts` and test (new) - fetch, pagination, sync, failure recording
- `app/api/cron/metrics/route.ts` and test, `lib/errors.ts`, `AGENTS.md`
- `lib/admin-ai-costs.ts` and test (new) - states, totals, gap, line items, formatting
- `lib/services/admin-usage.ts` - cached `getOpenAiFigures()` alongside `getUsageShifts()`
- `components/admin/OpenAiCostCard.tsx` (new), `app/admin/usage/page.tsx`

## Data / contracts

**Load-bearing:** 23c adds no Prisma schema change or migration. It reuses `MetricSync.source = "OPENAI"` and `DailyMetric`.

```ts
// lib/metrics.ts
export const OPENAI_METRICS = {
  /** UTC day of the bucket. Dimension is the line item, or "unlabeled". USD, includes internal accounts. */
  cost: "openai_cost_usd",
} as const;

export const OPENAI_DAILY_METRICS = [OPENAI_METRICS.cost] as const;
```

| Metric in `DailyMetric` | `day` | `dimension` | Value |
| --- | --- | --- | --- |
| `openai_cost_usd` | Bucket's UTC day | Line item name, or `unlabeled` when OpenAI returns null or blank | Signed USD amount from `amount.value`, rounded to 6 decimals |

- All dimensions on a day sum to that day's billed spend. There is no separate total row.
- Zero-value result rows are dropped. Negative adjustments are kept.
- `amount.currency` must be `usd` (case-insensitive). Any other currency throws, so a non-USD bill is never silently added to USD.
- Only totals and vendor line item text are stored. Never store project IDs, API key IDs, user IDs, response bodies, or keys.

### Parser and fetcher contracts

```ts
export interface OpenAiCostPoint {
  day: Date;
  lineItem: string;
  costUsd: number;
}

export class OpenAiCostsError extends Error {
  constructor(message: string, readonly code: string);
}

export function parseOpenAiCostsPage(body: unknown): {
  points: OpenAiCostPoint[];
  nextPage: string | null;
};

export function aggregateOpenAiCosts(points: OpenAiCostPoint[]): OpenAiCostPoint[];
```

- `OpenAiCostsError` messages contain only the HTTP status or a short fixed code, never the response body. `labelError` turns it into a saved label such as `OpenAiCostsError 401`.
- `parseOpenAiCostsPage` validates `has_more` and `next_page`: when `has_more` is true, `nextPage` must be a non-empty string, otherwise it throws `OpenAiCostsError` with a fixed code.
- Request shape: `GET https://api.openai.com/v1/organization/costs` with `Authorization: Bearer $OPENAI_ADMIN_KEY` and query params `start_time`, `end_time` (both Unix seconds), `bucket_width=1d`, `group_by=line_item`, `limit=180`, `project_ids=<OPENAI_PROJECT_ID>`, and `page=<next_page>` on later pages. Keep the same filters on every page.
- In the fetcher, stop when `next_page` is null. If a cursor repeats, throw `OpenAiCostsError` with a fixed code instead of looping.
- `syncOpenAiCosts()` returns at once when either `OPENAI_ADMIN_KEY` or `OPENAI_PROJECT_ID` is unset.
- **First run:** read from `OPENAI_COSTS_START`, July 1, 2026 UTC, the month the repo started, through `now`. **Later runs:** read from 7 days before the UTC day of `lastSuccessAt`, through `now`. This replaces the reference plan's backfill script.
- Fetch all pages before writing. In one transaction: delete `openai_cost_usd` rows with `day >= startDay`, insert the aggregated points with `skipDuplicates` when there are any, and upsert `MetricSync` for `"OPENAI"` with `lastAttemptAt = now`, `lastSuccessAt = now`, `lastError = null`.
- On failure: save `lastAttemptAt` and `lastError` without changing `lastSuccessAt`, leave old rows alone, and rethrow the original error. If saving the failure status also fails, catch and log it without hiding the original error.
- The same `now` passed to `syncOpenAiCosts(now)` is used for `end_time`, the 7-day lookback, and the saved timestamps.

### OpenAI sync states

Same shape and thresholds as the Stripe cards; `hasConfig` means both `OPENAI_ADMIN_KEY` and `OPENAI_PROJECT_ID` are set, and `hasCosts` means at least one `openai_cost_usd` row exists for any day.

| State | When | Shown |
| --- | --- | --- |
| Not connected | No config, never synced | "Not connected" / "Add OPENAI_ADMIN_KEY and OPENAI_PROJECT_ID to read costs from OpenAI." |
| Waiting | Config set, no attempt yet | "Waiting for the first sync" / "Figures show after the next daily job." |
| First sync failed | Attempted, never succeeded | "Couldn't read OpenAI costs" and the saved error label |
| No spend | Synced, no `openai_cost_usd` rows | "No billed OpenAI spend yet" / "It shows here after OpenAI bills the project." |
| Up to date | Last success within 48 hours | Figures and "Updated Dec 22, 2026" |
| Out of date | Last success over 48 hours ago, or config removed after rows were saved | Figures, the date, "Out of date", and any error label |

### Card figures

`summarizeCosts(rows, now, period)` reads `DailyMetric` rows for both `openai_cost_usd` and `ai_cost_usd`, leaves out today, and applies `periodStart(now, period)`:

| Figure | Rule |
| --- | --- |
| Billed by OpenAI | Sum of `openai_cost_usd` across every dimension; 0 when there are no rows |
| App estimate | Sum of `ai_cost_usd` across every dimension, including `INTERNAL`; 0 when there are no rows, so the card works with no `AiCall` data |
| Unexplained spend | Billed minus app estimate; positive, negative, or zero; sign shown explicitly for non-zero |
| Spend by line item | Sum of `openai_cost_usd` by dimension, sorted by spend descending then name, `unlabeled` shown as "Unlabeled" |
| Cost per active driver | Billed last 30 days divided by drivers who logged a shift in the last 30 days (`getEngagementStats(0).monthly`); null when there are no active drivers; fixed to 30 days regardless of the page period |

- Show money with `formatCost` from `lib/ai-usage.ts` (four decimals under $1, two above). Add a signed formatter for the gap: `+$0.0123`, `-$0.0010`, or `$0.0000` when rounded to zero.
- Card facts: "Billed by OpenAI", "App estimate", "Unexplained spend" tagged with `periodTag(period)`, and "Cost per active driver" with detail "Drivers who logged a shift in the last 30 days".
- If the card is up to date but the selected period has no billed rows, show the zero facts and "No billed spend in this period." instead of an empty table.
- Note: "Days are in UTC, and today is left out until both figures are complete. Billed spend comes from OpenAI for the Odometry project and includes internal accounts. The app estimate sums recorded AI requests at list prices. A positive gap can mean missed logging or a leaked key; a negative gap can mean an out-of-date price."

## Testing

- Vitest for the parser, fetcher and sync, card logic, and cron route, with `fetch` and Prisma mocked. Use a fake admin key in tests and assert that no response body or key lands in errors or `lastError`.
- No browser unit tests. Verify the UI with screenshots using seeded `DailyMetric` and `MetricSync` rows in a development database, covering both themes at 1280 and 320 px and every state copy. Check there is no sideways page scroll.
- Run `npm test`, `npm run lint`, and `npx next build`. Never run `npm run build` locally: it runs `prisma migrate deploy` against the production database in `.env`. Even though 23c adds no migration, keep this rule.
- When an admin key is available, run one dev sync manually against a development database to confirm the query encoding and how far history reaches; do not log the key or raw response. The owner can compare a month with the OpenAI usage dashboard after deploy.

## Notes for the AI

- **Protect production.** `.env` holds the production `DIRECT_URL`. Point `DIRECT_URL` at a development database in the shell and confirm the host before any database write or sync test. Never log OpenAI objects, response bodies, headers, or keys. Never use `OPENAI_API_KEY` for the costs endpoint and never fall back to it.
- Follow 23b's `lib/services/stripe-metrics.ts` patterns for sync state, replacement transaction, failure labels, and card states, without changing the Stripe code or its tests.
- Keep `requireAdmin()` before any `Suspense`; the card is a server component. Reuse `CardBoundary` on the Usage page so a failed load shows the existing failed card state.
- The Usage page already has a period control; pass `period` into `OpenAiCostCard`. The cost per active driver fact stays last 30 days, matching 21c's "AI use" card.
- The reference plan's `OPENAI_PROJECT_ID` filter and `group_by=line_item` are required. Without the project ID, costs would include other work in the organization; without line item grouping, `line_item` is null.
- All formatting and copy must follow `coding-standards.md`: no em dashes or en dashes, Tailwind only, no inline styles, and no new comments restating the code.

## Owner setup (before deploying)

- Confirm or create a dedicated Odometry OpenAI project, and copy its project ID.
- As an organization owner, create an admin key with the narrowest read-only usage access offered. Do not use the project key in `OPENAI_API_KEY`.
- Add `OPENAI_ADMIN_KEY` and `OPENAI_PROJECT_ID` in Vercel, Production only, then redeploy. Preview deployments should show "Not connected".
- No privacy policy update is needed for this feature: only daily totals and vendor line item names are stored, with no user, key, or project IDs.
