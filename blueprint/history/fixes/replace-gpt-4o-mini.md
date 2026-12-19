# Fix: Replace gpt-4o-mini with gpt-6-luna

**Type:** Fix

## The problem

OpenAI shuts down `gpt-4o-mini` on **January 14, 2027**
([deprecations](https://developers.openai.com/api/docs/deprecations)). After that, odometer
photos, screenshot import, and trend insights all fail, on web and iOS. All three use the
single `MODEL` constant in `lib/openai.ts`.

## The fix

Switch all three to `gpt-6-luna`, OpenAI's recommended replacement. It accepts images and
works with the Chat Completions endpoint the app already calls.

| Model | Input | Cached input | Output |
| --- | --- | --- | --- |
| `gpt-4o-mini` | $0.15 | $0.075 | $0.60 |
| `gpt-6-luna` | $0.10 | $0.01 | $0.50 |

Prices are per million tokens, from OpenAI's
[pricing page](https://developers.openai.com/api/docs/pricing), checked 2026-12-19.

Changing the name alone is not enough:

- **Reasoning:** `gpt-6-luna` reasons at `medium` effort by default. Reasoning tokens count
  toward the output limit, so the current limits of 300 and 500 could cut answers off or leave
  them empty. Send `reasoning_effort: "none"`.
- **Output limit:** `max_tokens` is deprecated. Send `max_completion_tokens` with the same
  values (300 for images, 500 for insights).
- **Temperature:** OpenAI says to remove it when reasoning is on, but doesn't say whether it is
  accepted at `none`. Keep 0 for images and 0.65 for insights if step 1 shows it works.
  Otherwise remove it.
- **Cost estimate:** replace the `gpt-4o-mini` entry in `PRICES` (`lib/ai-usage.ts`). Without a
  `gpt-6-luna` entry, `/admin` shows no cost for new requests. Saved rows keep their cost.
- **Cache writes:** `gpt-6-luna` charges $0.125 per million for these, which the estimate
  ignores. Add them only if step 1 shows the app's requests incur them.

Must not change: prompts, parsers, `callOpenAI*` signatures, the `/api/v1` responses, what
`AiCall` records, or the rule that errors never contain OpenAI's response text.

Out of scope: moving to the Responses API, a request timeout, prompt changes, and a fallback model.

## Build steps

- [x] **Step 1 - Compare the models on real photos.** With a throwaway script outside the repo,
  send the five photos in `blueprint/reference/odometer images/` to both models, using the app's
  odometer prompt and the settings above. The filenames hold the expected readings. Also send
  one earnings screenshot (supplied by the developer) and one insights prompt with made-up shifts.
  These are paid requests on the project's OpenAI key. Don't touch the database.
  **Done when:** a table shows each model's reading against the expected one, with unit, tokens,
  time, and cost; the accepted parameters are known; and `gpt-6-luna` reads at least as many
  photos correctly as `gpt-4o-mini`. If it reads fewer, stop and choose another setting or model
  together before step 2.

  Result (2026-12-19, one run per input, reasoning off):

  | Check | `gpt-4o-mini` | `gpt-6-luna` |
  | --- | --- | --- |
  | Odometer numbers correct | 5 of 5 | 5 of 5 |
  | Odometer units correct | 3 of 5 | 5 of 5 |
  | Screenshot fields correct | 6 of 7 (wrong year) | 7 of 7 |
  | Insights | 3 valid sections | 3 valid sections |
  | Input tokens per photo | 14,268-36,936 | 373-3,786 |
  | Time per request | 1.7-2.7 s | 1.0-2.6 s |

  `max_completion_tokens`, `reasoning_effort: "none"`, and both temperatures are accepted.
  Requests of 1,780 tokens or more reported cache writes (`cache_write_tokens`), so step 2
  adds them to the cost estimate. They are not saved in `AiCall`.
- [x] **Step 2 - Switch the app.** Update `MODEL` and the request settings in `lib/openai.ts`, the
  price and checked date in `lib/ai-usage.ts`, and the affected tests. Tests must cover the exact
  request body for images and insights, and the new prices. Update the model name in `README.md`,
  `blueprint/project-plan.md`, `blueprint/context/project-overview.md`, and
  `blueprint/reference/admin-dashboard/02-outside-sources-plan.md`. Leave
  `blueprint/history/` and completed build-plan items alone.
  **Done when:** `npm test` passes, `npm run lint` and `npx tsc --noEmit` report no errors that
  `main` doesn't already have, and no `gpt-4o-mini` remains in `lib/`, `actions/`, or `README.md`.

  `main` already has 5 lint errors and 22 type errors, all unrelated to this fix.

## Verify

`npm run build` applies migrations to the database in `.env`, which is production. Ask before
running it. This fix adds no migration.

1. In the running app, photograph an odometer at `/capture`: the reading and unit are correct.
2. Import an earnings screenshot at `/import`: the fields match the screenshot.
3. Generate insights on `/trends`: all three sections are filled in.
4. On `/admin`, the new requests appear under "AI use" with a cost. Requests from internal
   accounts count only toward the internal cost.
5. **After deploying, before January 14, 2027:** compare the success rates and times on `/admin`
   with those from before the switch.

**At completion (2026-12-19):** one real request per feature through the new code gave correct
results. The in-app checks above (1-4) had not been run, because `.env` points to the
production database.
