# AGENTS.md

Claude Code reads this via `CLAUDE.md`. The Blueprint workflow layer (.agents/,
.claude/, blueprint/) is overlaid on top of the app. Never run a framework
scaffolder inside this directory -- it already has scaffold files and will fail.

## Context files (load these every session)

- `blueprint/context/project-overview.md` -- architecture, data model, tech stack
- `blueprint/context/coding-standards.md` -- naming, file layout, patterns
- `blueprint/context/ai-interaction.md` -- workflow loop, commit/branch rules
- `blueprint/context/current-feature.md` -- the one thing being built right now

## Commands

- Dev server: `npm run dev` (http://localhost:3000)
- Build: `npm run build`
- Lint: `npm run lint`
- Test: `npm test` (Vitest; watch mode: `npm run test:watch`)
- Demo user: `DEMO_USER_PASSWORD=... npm run demo:reset` (dry run; add `-- --apply`
  to write). Rebuilds `demo@odometry.app` with ~2 months of shifts against
  `DIRECT_URL`, for App Store review and demos. The password is the one the
  reviewers sign in with; never commit it. Aborts if that email has a Stripe customer.

## Stack specifics

- Next.js 16 (React 19) with App Router at repo root (no `src/` directory)
- TypeScript strict mode, `@/*` path alias maps to repo root
- Tailwind v4 via `@tailwindcss/postcss` -- CSS-first config in `app/globals.css` (`@theme`), no `tailwind.config.js`
- ESLint v9 flat config (`eslint.config.mjs`)
- Server components by default; `'use client'` only when needed

## Blueprint workflow

Build one feature or fix at a time. Run `$feature` (or `/feature`) to spec from
`blueprint/build-plan.md`, `$implement` to build, `$complete` to merge. Skills
live in `.agents/skills/<name>/SKILL.md` and `.claude/skills/<name>/SKILL.md`.
The `$status` skill shows current progress.

## Environment Variables

Required for Vercel production deployment (set in Settings > Environment Variables):

| Variable | Purpose |
|----------|---------|
| `DATABASE_URL` | Prisma Accelerate connection string |
| `DIRECT_URL` | Direct PostgreSQL connection (for `prisma migrate deploy`) |
| `AUTH_SECRET` | NextAuth secret (`openssl rand -base64 32`) |
| `AUTH_URL` | Production URL, e.g. `https://odometry.app` |
| `NEXT_PUBLIC_URL` | Production URL including scheme, e.g. `https://odometry.app` -- used to build absolute links for Stripe checkout/portal redirects and transactional emails. Must include `http://` or `https://`. |
| `OPENAI_API_KEY` | OpenAI API key (vision model for screenshot/odometer extraction) |
| `STRIPE_SECRET_KEY` | Stripe secret key |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret |
| `STRIPE_PRICE_ID` | Stripe price ID for the Pro plan |
| `RESEND_API_KEY` | Resend API key for sending transactional emails |
| `JWT_SECRET` | Signs `/api/v1` access tokens for the iOS app (`openssl rand -base64 32`, at least 32 chars). The API returns 500 if it is missing. |
| `JWT_REFRESH_SECRET` | Signs `/api/v1` refresh tokens; must differ from `JWT_SECRET` |
| `APPLE_BUNDLE_ID` | iOS bundle ID the App Store notification verifier checks |
| `APPLE_APP_ID` | Numeric App Apple ID (App Store Connect > App Information), required to verify Production notifications |
| `APPLE_PRODUCT_ID` | The monthly Pro product ID; App Store notifications for other products are ignored |
| `ADMIN_EMAILS` | Comma-separated emails of verified accounts allowed to open `/admin`. If unset, nobody can. |
| `EVENTS_ENABLED` | Set to `true` to record product usage events in `AppEvent`; anything else records nothing, so it is also the kill switch. Set it in the Production environment only, and only once the updated privacy policy is live and the App Store privacy label declares usage data. |
| `CRON_SECRET` | Authenticates the daily `/api/cron/metrics` job that Vercel Cron runs (at least 16 letters and numbers). If unset, the job returns 401 and no snapshot is saved. |
| `STRIPE_METRICS_KEY` | Restricted, read-only Stripe key for the daily metrics job (Read on subscriptions, coupons, balance transactions, and checkout sessions; nothing else). Production only. If unset, the Stripe sync is skipped. |

Third-party dashboard URLs to update with the production domain:

- Stripe Dashboard: `https://<domain>/api/stripe`
- App Store Connect (App Information > App Store Server Notifications, Version 2, set
  both the Production and Sandbox URL fields): `https://<domain>/api/apple/notifications`
