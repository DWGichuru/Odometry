# Feature: Admin shell and tabs

**From build-plan:** feature 22a
**Status:** complete

## Goal

Split the single long `/admin` page into Overview, Drivers, Revenue, and Usage tabs with
the approved header, colors, and light/dark switch. Today's sections move into the tabs
unchanged, so no figure is lost while 22b to 22e rebuild each tab.

## Design reference

- `prototypes/theme.css` - source of truth for colors, type, spacing, and breakpoints
- `prototypes/admin-overview.html`, `admin-drivers.html`, `admin-revenue.html`,
  `admin-usage.html` - header, tabs, and page heading only. Their cards belong to 22b to 22e.
- `blueprint/reference/admin-redesign/` - the images the mockups are based on

## In scope

- The mockups' color tokens, limited to admin pages
- Four routes, each checking admin access
- Header with logo, tabs, and theme switch, at all of the mockups' widths
- Page heading with description, "As of" time, and last daily snapshot
- Moving every current section to one tab

## Out of scope

- Restyled cards, comparisons, the compared-with control, and card-level empty, loading,
  and failed states, including the late-snapshot notice (22b)
- The period control, new charts, and restyled AI use and Errors sections (22c)
- New revenue figures (22d) and the final Overview (22e)
- The mockups' "Sample data" button, which exists only in the prototype
- Any change to how a figure is calculated, or to the look of driver pages

## Build loop

Build one step at a time. Show the diff, prove the done-when, and wait for approval
before the next step. Checkpoint commits are optional.

## Build steps

- [x] **Step 1 - Tokens and frame** - add the mockups' tokens to `app/globals.css` under
  `.admin`, and an admin layout that checks access and wraps the page in that class.
  *Done when:* `/admin` shows the mockup background and card colors in light and dark,
  following the system setting; and before-and-after screenshots of `/`, `/dashboard`, and
  `/trends` match in both.
- [x] **Step 2 - Drivers and Revenue pages** - create both routes and move their sections
  out of `/admin`. Hide the bottom navigation on every admin route. *Done when:* both URLs
  show the moved sections with the same figures as before; a signed-out visitor is sent to
  sign-in; and a signed-in non-admin gets the same 404 page as an unknown URL, with no
  admin header or title.
- [x] **Step 3 - Usage page** - create the route, move its sections, and leave Overview
  with the rest. *Done when:* every row of the placement table below appears on exactly
  one tab, with the same figure as before the move, and `/admin/usage` passes the same
  access checks.
- [x] **Step 4 - Header and tabs** - build the header from the mockup, without the theme
  switch. *Done when:* each tab opens its page and is the only one marked current; the tabs
  work by keyboard with a visible focus ring; and at 1280, 900, 390, and 320 px the header
  matches the mockup with no sideways page scroll.
- [x] **Step 5 - Page heading** - add the shared title, description, "As of" time, and
  snapshot date, and remove the old heading and snapshot line. *Done when:* tests cover
  the date text, including a missing snapshot; and each tab shows its mockup heading.
- [x] **Step 6 - Theme switch** - add the button and save the choice in a cookie. *Done
  when:* tests cover a valid, missing, and unknown cookie value; a choice opposite to the
  system setting survives a reload with no flash of the other theme and stays while
  changing tabs; and leaving admin for a driver page or `/` doesn't change that page's theme.

## Files / areas

- `app/globals.css`
- `app/admin/layout.tsx` (new), `app/admin/page.tsx`
- `app/admin/drivers/page.tsx`, `app/admin/revenue/page.tsx`, `app/admin/usage/page.tsx` (new)
- `components/admin/AdminFrame.tsx`, `AdminTabs.tsx`, `AdminPageHead.tsx`, `ThemeSwitch.tsx` (new)
- `components/layout/AppShell.tsx`
- `lib/admin-theme.ts`, `lib/admin-format.ts`, and tests (new)
- `lib/services/admin-access.ts`, `lib/services/metrics.ts`

## Data / contracts

No schema change. **Load-bearing for 22b to 22e:**

### Routes

| Tab | Route |
| --- | --- |
| Overview | `/admin` |
| Drivers | `/admin/drivers` |
| Revenue | `/admin/revenue` |
| Usage | `/admin/usage` |

### Where each section goes

| Section today | Tab |
| --- | --- |
| Growth: total accounts, new this week, sign-ups per week | Overview |
| Growth: email verified, accounts ever created, accounts deleted, deleted while paying | Drivers |
| Activation, Engagement, Retention | Drivers |
| Subscriptions | Revenue |
| Feature use, Driver totals, AI use, Errors | Usage, in that order |

Keep every explanatory note with its section. Each page runs only the queries it needs.
Usage also needs `getEngagementStats()`, for AI cost per active driver.

### Tokens

- Port every color, shadow, and chart token from `theme.css` now, so later parts add none.
  Use its names, and add the new ones to `@theme inline`.
- Define them on `.admin`, never on `:root`: several share a name with a driver token but
  have a different value, such as `--background`, `--muted`, and `--accent`.
- Also set tokens the moved sections use but `theme.css` lacks, such as `--card-shadow-sm`.
  Otherwise they follow the system theme instead of the admin one.
- Card corners are 20 px in the mockup. The app's `--radius-lg` is 16 px, so add
  `--radius-card` instead of changing it.

### Theme

- Cookie `admin-theme`, value `light` or `dark`, path `/admin`, one year, `SameSite=Lax`.
- Missing or unknown means follow the system.
- The layout reads the cookie and sets `data-theme` on the `.admin` element, so the first
  HTML already has the right theme. This replaces the prototype's `localStorage` script.
- Never set `data-theme` on `<html>`. The landing page's `ThemeToggle` owns it, and it
  would carry over to driver pages.

### Access

- Call `requireAdmin()` in the layout **and** first in every page. Layouts don't run again
  when changing tabs, so the layout check alone isn't enough. The page check alone would
  show the admin header around a 404.
- Wrap it in React's `cache()` so the two calls share one lookup per request.

## Testing

- Vitest for the theme cookie parser and the date text. Moved figures keep their tests.
- Before Step 2, save the figures `/admin` shows, then compare them after Step 3 on the
  same database.
- Screenshots of all four tabs in both themes, at 1280 and 390 px, beside the mockups.
- Run `npm test`, `npm run lint`, and `npx next build`.

## Notes for the AI

- **Protect production.** `.env` holds the production `DIRECT_URL`. Use the development
  database and confirm the host before starting the app. Never run `npm run build`
  locally: it runs migrations. Don't run the Playwright suite without that check either,
  because its setup writes test users to `DIRECT_URL`. A one-off screenshot script is fine.
- **Keep `prototypes/` when this part is completed.** `/complete` normally deletes it once
  a feature uses it, but 22b to 22e still need it. 22e deletes it.
- `AppShell` hides the bottom navigation when the `.admin` frame is on the page, not by URL,
  so a non-admin's 404 looks like any other.
- `AppShell` already renders `<main>`, so don't add another. Its top padding for the phone
  status bar sits outside `.admin`; make sure no strip of another color shows there.
- Server components by default. Only the tabs, theme switch, and the frame that holds the
  theme need `"use client"`.
- Don't add `app/admin/loading.tsx`. It would start the response before the access check
  finishes, so non-admins would get status 200 instead of 404.
- Use Tailwind for the layout. Don't copy the prototype's class names or global element
  styles into `globals.css`.
- Set `robots: noindex` in the admin layout and don't link to `/admin` from the driver app.
- The moved sections will look plain and wide at 1280 px. That is expected until 22b to 22e.
