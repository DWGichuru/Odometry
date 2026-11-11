# Feature: Shift list pagination

**From build-plan:** feature 18
**Status:** complete

## Goal

Speed up the iOS app by letting it load only the shifts a screen needs. `GET /api/v1/shifts` today returns a driver's entire history in one response, and the dashboard, history, and trends all wait on it. Add **optional** cursor pagination and date filters (no params behaves as today), index the `Shift` table, and hand the iOS team and their AI agent a versioned update guide (API Update 1.1).

## In scope

- Optional `limit` and `cursor` query params (keyset pagination) on `GET /api/v1/shifts`.
- Optional `from` and `to` query params (inclusive `YYYY-MM-DD` range on the shift's `date`).
- Deterministic ordering for every request: `date desc, startTime desc, id desc`.
- A `nextCursor` field on the response (`null` on the last page and for unpaginated requests).
- `@@index([userId, date, startTime])` on `Shift`, plus its migration.
- New doc `blueprint/ios-conversion/api-update-1.1-shift-pagination.md`.
- Alignment edits to `blueprint/ios-conversion/api-implementation-guide.md` (version line, 6.3, remove K8, 8.5 to 8.7, 10.6, 11).

## Out of scope

- The web app's pages and server actions, which read Prisma directly and are not slow.
- The full-history read in `lib/services/insights.ts`, which needs every shift.
- Aggregate or summary endpoints (dashboard totals on the server). A possible later step if paging is not enough.
- Pagination on any other endpoint (no other endpoint returns a list).
- Any iOS code. This repo only ships the API and the hand-off docs.

## Build loop

Build one step at a time, never the whole feature at once.

1. Plan mode lays out the step before any code.
2. The AI implements just that step.
3. It shows the diff (not full files); you read it and understand it.
4. You approve, then choose whether to commit a checkpoint or roll straight on.
   Checkpoints are optional; `/complete` makes the real feature-level commit at the end.

Never accept a step you haven't read. If a diff is too big to review, the step was too big, so split it.

## Build steps

- [x] **Step 1 - Query parsing and cursor logic** - new `lib/shift-list-query.ts` with:
  - `parseShiftListQuery(searchParams)`
  - `encodeCursor` and `decodeCursor`
  - `buildShiftListWhere(userId, query)`

  Ships with `lib/shift-list-query.test.ts`. No route changes yet.
  *Done when:* `npm test` passes, with cases for:
  - defaults: no params means unpaginated; a cursor alone gets the 50-row default
  - `limit` bounds: `0`, `101`, `abc`, `1.5` are rejected; `1` and `100` are accepted
  - malformed, non-base64, and wrong-shape cursors are rejected
  - impossible `from`/`to` dates and `from > to` are rejected
  - a cursor survives an encode/decode round trip
  - the keyset `where` clause has the expected three-branch `OR`, combined with the date range and `userId`

- [x] **Step 2 - Wire the route** - in `app/api/v1/shifts/route.ts`, `handleListShifts` uses the parser:
  - the new three-key `orderBy`
  - `take: limit + 1` when paging, returning `{ shifts, nextCursor }`
  - the subscription check and the serializer unchanged

  Extend `route.test.ts` (add `shift.findMany` to the mock).
  *Done when:* route tests pass for:
  - no params: full list and `nextCursor: null`
  - `limit=2` over 3 rows: 2 rows plus a cursor
  - following that cursor: 1 row and `null`
  - `from`/`to` reach the `findMany` `where`
  - an invalid param: `400 VALIDATION_ERROR` and `findMany` never called

  `npm run lint` and `npm run build` must also pass.

- [x] **Step 3 - Shift index migration** - add `@@index([userId, date, startTime])` to `model Shift`, then run `npx prisma migrate dev --name add_shift_user_date_index`.
  *Done when:* the migration folder exists with a single `CREATE INDEX`, `npx prisma migrate status` reports in sync, and the build passes.

- [x] **Step 4 - Live check against the dev server** - sign in as the demo user with `POST /api/v1/auth/sign-in`, then `curl`:
  - no params
  - `?limit=10`, following `nextCursor` to the end
  - one week of `?from=&to=`
  - `?limit=0`
  - `?from=2026-02-30`

  No code changes in this step. Capture the real responses for the docs.
  *Done when:*
  - the paged walk returns the same count as the unpaginated call, with no duplicate ids
  - the week filter returns only shifts with `date` in range
  - both bad requests return 400

- [x] **Step 5 - Versioned update guide** - write `blueprint/ios-conversion/api-update-1.1-shift-pagination.md` for the iOS team and their AI agent:
  1. version header (1.1, baseline 1.0, 2026-11-11), audience, and why
  2. compatibility (non-breaking)
  3. param reference table with examples
  4. response shape
  5. semantics: opaque cursor, a new run when filters change, deletes are safe mid-scroll, new shifts appear on refresh, `from`/`to` are `date` strings with no time-zone math, the ordering guarantee
  6. errors
  7. per-screen client changes: dashboard by week, history infinite scroll, `lastEndOdometer` via `limit=1`, trends from a background full fetch, cache rules after writes
  8. Swift reference: `ShiftsPageDTO`, `ShiftListQuery`, the `OdometryAPI` changes, an `allShifts()` paging loop
  9. testing checklist additions
  10. changelog

  *Done when:* every example in the doc matches a real Step 4 response, and the doc has no em dashes.

- [x] **Step 6 - Align the main guide** - in `api-implementation-guide.md`:
  - add a version line and a link to the 1.1 update
  - rewrite `GET /shifts` in 6.3 (params, `nextCursor`, ordering guaranteed)
  - delete the K8 row in section 9
  - update 8.5 (history paging), 8.6 (dashboard fetches the week), 8.7 (trends uses the full cached list)
  - change `shifts()` in 10.6
  - add the checklist items to section 11

  *Done when:* `grep -n "K8\|No pagination" blueprint/ios-conversion/api-implementation-guide.md` returns nothing, and the guide and the 1.1 doc agree on every param, default, and limit.

## Files / areas

| File | Change | Side |
| --- | --- | --- |
| `lib/shift-list-query.ts` (+ `.test.ts`) | new | server |
| `app/api/v1/shifts/route.ts` (+ `route.test.ts`) | edit | server (API route) |
| `prisma/schema.prisma` + `prisma/migrations/<ts>_add_shift_user_date_index/` | edit / new | database |
| `blueprint/ios-conversion/api-update-1.1-shift-pagination.md` | new | docs |
| `blueprint/ios-conversion/api-implementation-guide.md` | edit | docs |
| `blueprint/build-plan.md` | item 18 added | docs |

## Data / contracts

**Load-bearing. The iOS client codes against these.**

**Request:** `GET /api/v1/shifts?limit=&cursor=&from=&to=`. Every param is optional; unknown params are ignored.

| Param | Type | Rules | Default |
| --- | --- | --- | --- |
| `limit` | integer | 1 to 100 | none (unpaginated); 50 when `cursor` is sent alone |
| `cursor` | opaque string | a value from a previous `nextCursor`, unchanged | none (first page) |
| `from` | `YYYY-MM-DD` | real calendar date, inclusive, compared to `date` | no lower bound |
| `to` | `YYYY-MM-DD` | real calendar date, inclusive, `>= from` | no upper bound |

**Response `200`:**

```json
{ "success": true, "data": { "shifts": [Shift], "nextCursor": "eyJ..." | null } }
```

The `Shift` object is unchanged. An empty result is `{ "shifts": [], "nextCursor": null }`.

**Ordering:** always `date desc, startTime desc, id desc`.

**Cursor internals (server only):** base64url JSON `{ "d": "YYYY-MM-DD", "s": "<ISO startTime>", "i": "<id>" }` holding the last returned row's values. Clients must treat it as opaque.

**Errors:** `400 VALIDATION_ERROR` for a bad `limit`, `cursor`, `from`, `to`, or for `from > to`. `401` and `403 SUBSCRIPTION_REQUIRED` behave as before.

**Schema:** `Shift` gains `@@index([userId, date, startTime])`. No column changes.

## Testing

`AGENTS.md` declares `npm test` (Vitest), so the test gate applies.

- **Step 1 (logic):** unit tests for the parser, the cursor codec, and the `where` builder.
- **Step 2 (route):** route tests with mocked Prisma, following the pattern in `app/api/v1/shifts/route.test.ts`.
- **Step 3:** `prisma migrate status` plus the build.
- **Step 4:** live `curl` evidence against `npm run dev` with demo data.
- **Steps 5-6 (docs):** reviewed against the Step 4 output.

`npm test`, `npm run lint`, and `npm run build` must be green before any checkpoint and before `/complete`.

## Notes for the AI

- **Scoping:** always scope by the authenticated `userId` from `requireAuth`. A tampered cursor can only move within that user's rows, because `userId` is always in the `where` clause.
- **Validation helpers:** reuse `badRequest` from `lib/api-auth.ts`, and `DATE_PATTERN` and `isCalendarDate` from `lib/shift-time.ts`. Don't add Zod for four params; match the hand-rolled style in `lib/api-input.ts`.
- **Date filters:** build `from`/`to` as `new Date("YYYY-MM-DDT00:00:00.000Z")`. `date` is `@db.Date`; production runs in UTC, matching how create stores it.
- **Keyset, not offset:** use a keyset condition, not Prisma's `cursor: { id }` option. Prisma's option fails when the cursor row was deleted mid-scroll.
- **Response type:** keep `handleListShifts`'s return type explicit (`{ shifts: Shift[]; nextCursor: string | null }`).
- **Migration:** needs `DIRECT_URL` and DB access. If it can't reach the DB, stop and ask; don't fall back to `db push`.
- **Docs style:** no em dashes, en dashes, or ellipsis characters. Match the main guide's tone and section style.
- **No other changes:** don't change the `Shift` serializer or any other endpoint.
