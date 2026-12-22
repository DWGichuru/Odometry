# Feature: Vendor links on the admin dashboard

**From build-plan:** feature 23a
**Status:** complete
**Plan:** `blueprint/reference/admin-dashboard/02-outside-sources-plan.md`, sections 1, 4, 6, 8, and 12

## Goal

Add one card to the admin Overview tab that links to App Store Connect, Stripe, OpenAI,
Vercel, and Resend, saying what to check in each. Some figures exist only in those
dashboards, and this gets the owner to them without copying any data into the app.

## Design reference

No mockup covers this card. Match the Overview tab as built: `AdminCard` for the frame and
the rows in `components/admin/NeedsAttentionCard.tsx` for the link style and focus outline.

## In scope

- An "Other dashboards" card, full width, last on `/admin`.
- Five links that open in a new tab, each with the vendor's name and one line of guidance.

## Out of scope

- Any vendor API call, key, environment variable, stored figure, or scheduled job (23b to 23d).
- Sentry: it isn't in use yet. Feature 25 adds its row.
- Turning on Vercel Web Analytics: the privacy policy rules it out today, so the card must
  not point to visitor or referrer figures.
- Links to a specific project, team, or app: those URLs hold account identifiers.
- The other three admin tabs.

## Build loop

Build one step at a time, never the whole feature at once.

1. Plan mode lays out the step before any code.
2. The AI implements just that step.
3. It shows the diff (not full files); you read it and understand it.
4. You approve, then choose whether to commit a checkpoint or roll straight on.
   Checkpoints are optional; `/complete` makes the real feature-level commit at the end.

Never accept a step you haven't read. If a diff is too big to review, the step was too big, so split it.

## Build steps

- [x] **Step 1 - Vendor links card** - add `VendorLinksCard` with the five rows below, add an
  `external` icon to `AdminIcon`, and place the card last on the Overview tab.
  *Done when:* `/admin` shows the five rows in the order below; each opens the listed URL
  in a new tab with `rel="noopener noreferrer"`; every row can be reached by keyboard with a
  visible focus outline and tells screen readers it opens in a new tab; text wraps without
  sideways scrolling at 375px; screenshots look right in light and dark at 375px and
  1280px; a signed-in non-admin still gets a 404 at `/admin`; `npm run lint` and
  `npx next build` pass.

## Files / areas

- New: `components/admin/VendorLinksCard.tsx`
- `components/admin/AdminIcon.tsx` (one new icon)
- `app/admin/page.tsx` (one grid item)

## Data / contracts

No schema, type, or API shape. The rows are a constant in the component:

| Name | What to check | URL |
| --- | --- | --- |
| App Store Connect | Downloads, proceeds, subscriptions, and app crashes | `https://appstoreconnect.apple.com/` |
| Stripe | Net revenue, fees, refunds, disputes, and failed payments | `https://dashboard.stripe.com/` |
| OpenAI | Billed spend, to compare with the AI cost estimate on the Usage tab | `https://platform.openai.com/usage` |
| Vercel | Failed requests, slow routes, and recent logs | `https://vercel.com/login` |
| Resend | Bounced, failed, or delayed verification and password reset emails | `https://resend.com/emails` |

Card title: "Other dashboards". Subtitle: "Figures kept outside Odometry".

## Testing

No unit test: the card is static UI with no logic. Verify with screenshots, a click on each
link, lint, and `npx next build`. Run `npm test` before completing to confirm nothing broke.

## Notes for the AI

- Server component. It loads nothing, so render it directly, without `CardBoundary` or a
  skeleton.
- `app/admin/page.tsx` already calls `requireAdmin()` first. Leave that in place; the card
  needs no check of its own.
- Use plain `<a>` elements, not `next/link`, for outside URLs.
- The period control doesn't affect this card, so don't give it a period tag.
- Vercel uses `/login` because `/dashboard` returned a 404 when signed out (2026-12-22). Confirm
  while signed in that it lands on the dashboard; if not, use the address that does.
- Don't add vendor logos: use the names as text.
- Never run `npm run build` for a check, since it can migrate the production database.

## As built

- Built to the spec with no changes to scope. The card reuses the existing `grid` icon in its
  header.
- `npm run lint` still exits with 5 errors, all older than this feature, in `InstallBanner`,
  `InstallModal`, `ThemeToggle`, and `ConnectionStatus`. The files changed here lint clean.
- Not confirmed at completion: that the Vercel link lands on the dashboard while signed in.
