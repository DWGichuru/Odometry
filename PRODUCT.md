# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

**Primary: solo gig drivers** who drive or deliver for Uber, Lyft, and DoorDash, often
on more than one platform. They log shifts on a phone, between trips, and want entry to
be fast and totals to be readable at a glance. They are not fleets or accountants.

**Visitors** see the public landing page and decide whether to sign up.

**The developer** uses a private `/admin` page for app-wide statistics: whether drivers
sign up, stay, and pay.

## Product Purpose

Each gig app shows its own numbers in its own place, so a driver can't tell what their
hours, earnings, trips, and distance add up to. Odometry records every shift in one place
and reports the combined totals, plus earnings per hour, trip, and km or mile.

Success means a driver logs shifts with almost no effort, keeps doing it, and stays on
after the free month.

## Positioning

**No-typing capture.** Photograph the odometer to start a shift and again to end it, then
add the earnings screenshot. The app reads the values and the server records the times, so
the driver reviews a filled-in shift instead of typing one.

Combined totals across platforms and the driver's real rate support this claim; they do
not replace it.

## Operating Context

- Used on a phone in or beside a parked car, between trips or at the start and end of a
  shift, in bright sun or at night, often one-handed.
- A shift can span hours with the app closed. The open shift is stored on the server and
  is waiting when the driver comes back.
- Source materials are the car's odometer and the platform's end-of-shift earnings summary.
- At tax time, drivers export a PDF summary or a CSV of their shifts.
- The web app can be installed to the home screen. A separate iOS app uses the same
  backend through `/api/v1`; it is outside this repo's UI.

## Capabilities and Constraints

- **Three ways to log a shift:** odometer photos, screenshot import, or manual entry.
- **Review before saving:** extracted values are shown for the driver to check and edit.
- **Photos are not kept:** screenshots and odometer photos are processed, then discarded.
- **One shift at a time:** a driver has at most one open shift, and must save or discard a
  finished one before starting another.
- **Times come from the server**, when the odometer photo is processed, never from the
  phone's clock or photo metadata.
- **Platforms:** Uber, Lyft, and DoorDash only.
- **Units:** each driver chooses a currency and km or miles. Screens must handle both.
- **AI trend insights** are limited to 5 requests per driver per calendar month.
- **Pricing:** free for the first month, then Pro at $3.99 per month, billed through Stripe
  on the web or the App Store on iOS.
- **Admin statistics** are totals and rates, never an individual driver's earnings.
- **Stack:** Next.js App Router, React 19, and Tailwind CSS v4 with tokens in
  `app/globals.css`. No component library is installed.

**Terms:** shift, trip, platform, odometer, capture, review, trends, export, Pro.

**Undecided:** whether the landing page hero should change. It currently leads with
combined totals ("Every shift. Every platform. One number."), not no-typing capture.

## Brand Commitments

- **Name:** Odometry.
- **App icon:** a gauge with a needle. Sources are in `design/app-icon/`, exports in
  `public/icons/`.
- **Theme support:** dark mode first, with light mode as an option.
- **References named in the project plan:** Uber (color palette), Notion (organization),
  Raycast (quick access), DoorDash (font and playful icons).
- **Writing rule:** no em dashes, en dashes, or ellipsis characters in generated content.

## Evidence on Hand

- Product screenshots in `public/screens/`: dashboard, capture, import, new shift, shifts,
  trends, and export.
- A script that rebuilds a demo account with about two months of sample shifts
  (`npm run demo:reset`). Its figures are sample data, not real driver results.

**Not available, do not fabricate:** testimonials, user counts, usage figures, press,
App Store ratings or links, measured time savings, and extraction accuracy rates.

## Product Principles

1. **Capture over typing.** If the app can read or record a value, don't ask the driver
   for it.
2. **The driver has the final say.** Show what was read, make doubtful values obvious, and
   make corrections easy.
3. **Glanceable first.** The number that answers the question comes before any detail.
4. **Never lose a reading.** The car moves on and an odometer photo can't be retaken, so
   interruptions must not cost the driver data.
5. **Claim only what is true.** Rely on the product itself until real evidence exists.

## Accessibility & Inclusion

Target WCAG 2.2 AA, plus in-car use by a parked driver:

- Large tap targets, with main actions reachable one-handed.
- Key numbers readable at a glance in direct sun and at night.
- Platform and status never shown by color alone.
- Reduced-motion preferences respected.
