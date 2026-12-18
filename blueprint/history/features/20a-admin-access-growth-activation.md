# Feature: Admin access, growth, and activation

**From build-plan:** feature 20a
**Status:** complete

## Goal

Give the developer a private `/admin` page that answers two questions from data
already in the database: are drivers signing up, and do they log a shift once they
do? It also sets the access rule and page frame that 20b, 20c, and 20d reuse.

## Design reference

No mockup. Reuse the trends page frame, card, and chart styles, with the theme
tokens in `app/globals.css`.

## In scope

- `/admin`, open only to verified accounts listed in `ADMIN_EMAILS`
- Internal accounts (admin, demo, test) left out of every figure
- Growth: total users, verified %, sign-ups per week for the last 12 weeks
- Activation: % logging a first shift within 7 days, median time to first shift,
  drivers with 5 or more shifts, drivers who never logged one

## Out of scope

- Engagement and retention (20b), subscriptions (20c), feature use (20d)
- Schema changes, event tracking, and outside data sources
- Any per-driver view, names, emails, or earnings
- A separate admin password, a role column, or an admin API for iOS

## Build loop

Build one step at a time. Show the diff, prove the done-when, and wait for approval
before the next step.

## Build steps

- [x] **Step 1 - Admin access** - allowlist logic, server-side guard, an `/admin`
  page shell, and the `ADMIN_EMAILS` docs. *Done when:* a signed-out visitor goes
  to sign-in, a signed-in driver gets a 404, an allowlisted account sees the page,
  and an unset or blank `ADMIN_EMAILS` admits nobody.
- [x] **Step 2 - Growth** - weekly sign-up buckets and verified rate, the query that
  feeds them, and the cards and chart. *Done when:* tests cover empty data, weeks
  with no sign-ups, and the UTC Monday boundary, and the page figures match a direct
  count on the dev database.
- [x] **Step 3 - Activation** - first-shift metrics and their cards. *Done when:*
  tests cover accounts under 7 days old, the exact 7-day boundary, and no eligible
  accounts (shown as "No data yet", not 0%), and the page figures match a direct
  count on the dev database.

## Files / areas

- `lib/admin.ts`, `lib/admin.test.ts` - allowlist and internal-account rules
- `lib/services/admin-access.ts` - the guard
- `lib/admin-growth.ts`, `lib/admin-growth.test.ts` - metric calculations
- `lib/services/admin-growth.ts` - database queries
- `app/admin/page.tsx`, `components/admin/*`
- `components/layout/AppShell.tsx` - hide the driver navigation on `/admin`
- `AGENTS.md`, `.env.example`

## Data / contracts

No migration. Load-bearing for 20b to 20d:

- `requireAdmin()` - every admin page and action calls this first. It reads the
  account from the database by session user id, so a deleted account loses access
  even while its session token is still valid.
- `realUserWhere()` - the filter every admin query uses. It leaves out `ADMIN_EMAILS`
  accounts, the demo account, and every `@odometry.dev` test account.
- Weeks start Monday 00:00 UTC. Rates are `null` when nobody is eligible.

Metric definitions:

- **Activation** = accounts whose first shift was logged within 7 days of sign-up
  / accounts at least 7 days old.
- **First shift** = earliest `Shift.createdAt`, the time it was logged. The shift's
  own date can be backdated.

## Testing

- Vitest for the allowlist rules and every metric calculation.
- Browser check for the access cases and page figures, on the dev database only.
- Build with `npx next build`. `npm run build` also runs production migrations.

## Notes for the AI

- Server components only, unless a chart needs interactivity.
- `/admin` stays out of the proxy's protected paths: that check also redirects
  accounts with a lapsed trial to `/billing`, which would lock the developer out.
- Deleted accounts and shifts are gone from the database, so past figures can
  shrink. Say so on the page.
