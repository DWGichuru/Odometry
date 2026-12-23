---
name: Odometry
description: A night-ready instrument panel for gig drivers, with one lit number per screen.
colors:
  accent: "#3b82f6"
  accent-ink: "#ffffff"
  accent-muted: "rgba(59, 130, 246, 0.12)"
  live: "#10b981"
  live-ink: "#05271c"
  live-muted: "rgba(16, 185, 129, 0.14)"
  background: "#0b0e11"
  surface: "#15181e"
  surface-raised: "#1c2028"
  border: "#232833"
  border-light: "#2d3340"
  foreground: "#f1f5f9"
  text-secondary: "#cbd5e1"
  muted: "#64748b"
  faint: "#475569"
  success: "#22c55e"
  success-muted: "rgba(34, 197, 94, 0.12)"
  warning: "#f59e0b"
  warning-muted: "rgba(245, 158, 11, 0.12)"
  danger: "#ef4444"
  danger-muted: "rgba(239, 68, 68, 0.12)"
  uber: "#276ef1"
  lyft: "#ff00bf"
  doordash: "#ff3008"
  overlay-scrim: "rgba(6, 8, 11, 0.72)"
  overlay-chrome: "rgba(15, 18, 24, 0.66)"
typography:
  display:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "clamp(2.6rem, 6vw, 4.5rem)"
    fontWeight: 800
    lineHeight: 1.02
    letterSpacing: "-0.03em"
  section-headline:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "clamp(2rem, 4vw, 3rem)"
    fontWeight: 800
    letterSpacing: "-0.02em"
  hero-number:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "44px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.05em"
    fontFeature: "tnum"
  page-title:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "24px"
    fontWeight: 700
    letterSpacing: "-0.025em"
  stat-number:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "24px"
    fontWeight: 700
    letterSpacing: "-0.025em"
    fontFeature: "tnum"
  title:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 600
    letterSpacing: "-0.025em"
  card-title:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
  meta:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 500
  field-label:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
  metric-label:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    letterSpacing: "0.08em"
  odometer:
    fontFamily: "Geist Mono, monospace"
    fontSize: "40px"
    fontWeight: 700
    letterSpacing: "0.06em"
    fontFeature: "tnum"
rounded:
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  full: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-ink}"
    rounded: "{rounded.md}"
    padding: "12px"
    width: "100%"
  button-secondary:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.text-secondary}"
    rounded: "{rounded.md}"
    padding: "13px"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.accent-ink}"
    rounded: "{rounded.md}"
    padding: "12px"
  button-live:
    backgroundColor: "{colors.live}"
    textColor: "{colors.live-ink}"
    rounded: "{rounded.md}"
    padding: "13px"
  button-marketing:
    textColor: "{colors.accent-ink}"
    rounded: "{rounded.full}"
    height: "48px"
    padding: "0 22px"
  log-button:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-ink}"
    rounded: "{rounded.full}"
    size: "52px"
  log-button-live:
    backgroundColor: "{colors.live}"
    textColor: "{colors.live-ink}"
    rounded: "{rounded.full}"
    height: "52px"
    padding: "0 18px"
  input:
    backgroundColor: "{colors.background}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "10px 12px"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "20px"
  stat-card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.md}"
    padding: "14px 16px"
  filter-chip:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.text-secondary}"
    rounded: "{rounded.full}"
    padding: "5px 11px"
---

# Design System: Odometry

## Overview

**Creative North Star: "The Night Dashboard"**

Odometry looks like a car's instrument cluster after dark. The panel is near-black and quiet, one number is lit, and color comes on only when it has something to say. A driver glancing down between trips should find the answer before they start reading.

The system is restrained on purpose. Surfaces separate by small steps in tone and thin borders, and type does most of the work: large, tight, tabular figures against small, quiet labels. Blue marks what can be pressed or what is current. Green means a shift is running or a result is good. The platform colors belong to Uber, Lyft, and DoorDash and appear only as their labels.

It is not accounting software, a trading terminal, a generic SaaS page, or a game. It is a tool in a car, used one-handed by someone who is working.

**Key Characteristics:**
- Dark mode first, with a complete light theme that follows the device setting.
- One dominant number per screen, with supporting figures clearly smaller.
- Thin borders and tonal steps for structure; colored glow only on the main action.
- Geist for everything, with Geist Mono reserved for odometer readings.
- A single centered column on a phone, with the main action in the bottom bar.

## Colors

A near-black, blue-tinted neutral panel with one signal blue, one live green, and three borrowed platform colors. The frontmatter holds the dark theme, which is the default design target. Light values are listed under Neutral.

### Primary
- **Signal Blue** (`accent`): primary buttons, links, the current tab, the latest bar in a chart, focus borders, and the camera guide. Its 12% tint (`accent-muted`) backs focus rings, selected rows, and the total line in a review list.

### Secondary
- **Ignition Green** (`live`): a shift in progress and nothing else that is still running. Text on it is Deep Ignition (`live-ink`), never white. Its tint also backs the "Nothing left to type" confirmation.

### Tertiary
- **Uber Blue** (`uber`), **Lyft Pink** (`lyft`), **DoorDash Red** (`doordash`): platform badges, the earnings split bar, and its legend. Badges use the color as text on a 12% tint of itself.

### Status
- **Good Green** (`success`): hourly rate, confirmed readings, active plans.
- **Caution Amber** (`warning`): readings to check, trial notices, past-due billing.
- **Fault Red** (`danger`): errors, deletion, canceled plans.

Each status color has a 12% tint for its background.

### Neutral
- **Night Panel** (`background`): the page, and the inside of form fields.
- **Instrument Face** (`surface`): cards, sheets, and the bottom bar.
- **Raised Face** (`surface-raised`): controls and tiles that sit inside a card.
- **Bezel** (`border`) and **Light Bezel** (`border-light`): card edges, and dividers inside cards.
- **Lit White** (`foreground`), **Soft White** (`text-secondary`), **Dim Slate** (`muted`), **Unlit Slate** (`faint`): four steps of text emphasis, strongest to weakest.

Light theme values, for the tokens that change:

| Token | Light value |
|---|---|
| `accent` | #2563eb |
| `accent-muted` | rgba(37, 99, 235, 0.08) |
| `background` | #f8fafc |
| `surface` | #ffffff |
| `surface-raised` | #f1f5f9 |
| `border` | #e2e8f0 |
| `border-light` | #e9eef3 |
| `foreground` | #0f172a |
| `text-secondary` | #334155 |
| `faint` | #94a3b8 |

### Named Rules
**The Signal Rule.** Color reports a state or marks an action. If removing a color loses no information, remove it.

**The Borrowed Color Rule.** Platform colors identify platforms. They never style buttons, headings, or decoration, and the platform's name always appears with them.

**The Legible Label Rule.** Anything a driver needs to read uses `text-secondary` or stronger. In the dark theme `muted` on `surface` measures 3.7:1 and `faint` 2.4:1, both below the 4.5:1 that WCAG AA requires for small text.

## Typography

**Display and Body Font:** Geist (with system-ui, sans-serif)
**Odometer Font:** Geist Mono

**Character:** One clean sans at strong weights, pulled tight at large sizes so figures read as a single shape. The monospaced face appears only where the app shows what it read from the car.

### Hierarchy
- **Display** (800, clamp(2.6rem, 6vw, 4.5rem), 1.02): the landing page headline only.
- **Section headline** (800, clamp(2rem, 4vw, 3rem)): landing page sections only.
- **Hero number** (700, 44px, 1): the one lit figure on a screen. The live timer uses 40px and the shift review total 34px.
- **Page title** (700, 24px): one per app screen. Sign-in screens use 26px.
- **Stat number** (700, 24px): supporting figures in stat cards.
- **Title** (600, 17px): a group of content, such as "This week's shifts". The amount on a shift row is the same size at weight 700.
- **Card title** (600, 15px): headings inside cards.
- **Body** (400, 15px): form input and running text. Button labels are weight 600, at 14.5px to 16px.
- **Meta** (500, 13px): times, trips, distance, and hints.
- **Field label** (500, 12px): form labels and stat captions.
- **Metric label** (600, 11px, uppercase, 0.08em): names the hero number directly below it.
- **Odometer** (Geist Mono 700, 40px, 0.06em): a captured reading, padded to six digits. Smaller readings in the live banner use 15px.

### Named Rules
**The One Lit Number Rule.** Each screen has a single figure at hero size. Everything else is 24px or smaller.

**The Steady Digits Rule.** Every figure that updates, lines up, or gets compared uses tabular numerals.

**The Odometer Face Rule.** Geist Mono means "read from the car". It is not used for money, times, code styling, or decoration.

## Layout

App screens are one centered column with 16px side padding. Width depends on the job: 384px for sign-in, 512px for forms and settings, 672px for the shift list, and 896px for dashboard, trends, export, and admin.

Spacing is compact and built mostly from 4, 8, 12, 16, and 20px. Related items sit 8 to 12px apart, cards 16px apart, and cards have 14 to 20px of padding. Driver stat cards sit three across. Admin stat grids go from two columns to three or four at 640px.

The bottom bar is fixed, 64px tall plus the device safe area, and app content reserves the same space beneath it. Entry and camera results arrive as bottom sheets, so the controls stay near the thumb.

The landing page uses a 1120px container with 24px side padding and 84px of vertical space per section. Its multi-column sections collapse to one column at 900px.

## Elevation & Depth

Depth comes from tone first: `background`, then `surface`, then `surface-raised`, each with a thin border. Shadows are faint and neutral, there to settle a card and not to float it. Colored glow is separate, and signals the main action.

### Shadow Vocabulary
- **Settle** (`box-shadow: 0 1px 2px rgba(0, 0, 0, 0.3)`): stat cards and shift rows.
- **Card** (`box-shadow: 0 1px 3px rgba(0, 0, 0, 0.4), 0 4px 12px rgba(0, 0, 0, 0.2)`): main cards, sheets, and tooltips.
- **Action glow** (`box-shadow: 0 6px 16px color-mix(in srgb, var(--accent) 45%, transparent)`): the round log button.
- **Live glow** (`box-shadow: 0 6px 16px rgba(16, 185, 129, 0.42)`): the same button while a shift is running.
- **Sheet glow** (`box-shadow: 0 8px 22px -6px color-mix(in srgb, var(--accent) 60%, transparent)`): the "Start live shift" option.

Light theme shadows use the same shapes at 6% black.

The hero card and live banner also carry a soft tint from the top-left corner, 14 to 16% of their signal color, like light falling across a dial.

### Named Rules
**The Glow Means Go Rule.** Only the main action may glow, and only one thing glows at a time on a screen. Cards, charts, and text never do.

## Shapes

Corners are gently rounded and get rounder as elements get larger: 8px for inputs, badges, and small tiles; 12px for buttons, stat cards, and rows; 16px for main cards; 24px for the top of bottom sheets and landing page cards. Pills (999px) are for toggles, filters, status badges, and landing page buttons.

Borders are 1px. A dashed border marks an empty state. Chart bars are rounded at the top only. Legend markers are small rounded squares, not circles.

Icons are simple outlines drawn on a 24px grid with a 2px stroke, round caps, and round joins, in the current text color.

## Components

### Buttons
Solid, plain, and easy to hit.
- **Primary:** flat Signal Blue, 12px corners, full width in forms, 12 to 13px vertical padding, weight 600.
- **Secondary:** `surface-raised` with `text-secondary`. When paired, the primary button takes twice the width.
- **Danger:** Fault Red with white text, used only for the final confirmation of a deletion.
- **Live:** Ignition Green with `live-ink`, used to end a running shift.
- **Landing page:** a 48px pill with the blue-to-indigo gradient (`--accent-gradient`), or a bordered `surface` pill for the second choice.
- **States:** hover drops opacity to 90%; landing page buttons move down 1px when pressed; disabled drops to 55 to 60% opacity with a "not allowed" cursor. No custom keyboard focus style exists, so the browser default applies.

### Chips and Badges
- **Platform badge:** uppercase 11px, weight 600, platform color on its 12% tint, 8px corners.
- **Status badge:** a pill with a 7px dot, a text label, and the matching status tint.
- **Filter chip:** a bordered pill with a colored marker and its value. Turned off, it fades to 42% opacity.
- **Segmented toggle:** a `surface-raised` pill track with a 3px inset. The selected option fills with Signal Blue.

### Cards
- **Main card:** `surface`, 1px border, 16px corners, 20px padding, Card shadow.
- **Hero card:** a main card with the corner tint, holding the metric label, hero number, weekly bars, and platform split.
- **Detail rows:** label on the left, value on the right at weight 600, separated by `border-light`.

### Inputs
Recessed into the card, not raised from it.
- **Style:** `background` fill, 1px border, 8px corners, 15px text, with a 12px label above.
- **Focus:** Signal Blue border with a 2px `accent-muted` ring.
- **Error:** a red message. Form-level errors use a `danger-muted` box with a red border at 40%.

### Navigation
A fixed bottom bar with four labeled tabs and the log button. The bar is `surface` at 88% with a strong blur. The current tab is Signal Blue and the others are `muted`. Labels are 10px, weight 600, under 24px icons.

### Log Button (signature)
A 52px blue circle that rises 22px above the bottom bar and opens the entry sheet. While a shift is running it becomes a green pill showing the elapsed time, and tapping it ends the shift.

### Live Banner (signature)
The dashboard's running-shift panel: a green-tinted card with a 40px elapsed timer, the starting odometer in Geist Mono, and a full-width green button to end the shift.

### Flip Stat Card (signature)
Shows a rate on the front and the matching total on the back. Tapping turns it over in 500ms. A small two-arrow icon shows that it flips.

### Odometer Capture (signature)
A full-screen camera with the area outside the guide dimmed by `overlay-scrim`, a blue frame with heavier corners, and a 72px shutter. The result arrives in a bottom sheet with the photo thumbnail, the reading in Geist Mono, and a green "Read clearly" or amber "Check this reading" badge. An uncertain reading opens an editable field.

### Entry Sheet (signature)
Three ways to log a shift, ranked by effort. The camera option is filled with the stronger blue gradient and glows; screenshot and manual entry are plain bordered rows below it.

## Do's and Don'ts

### Do:
- **Do** design the dark theme first, then check the light theme, using the color tokens for both.
- **Do** give each screen one hero number, with a metric label naming it.
- **Do** use tabular numerals for money, time, trips, and distance.
- **Do** pair every status or platform color with a word or icon.
- **Do** use `text-secondary` or stronger for text a driver needs to read.
- **Do** make new tap targets at least 44px in both directions, for one-handed use in a parked car.
- **Do** respect reduced-motion settings in new motion, and keep transitions at 120 to 200ms. The 500ms card flip is the only exception.
- **Do** draw icons as 2px outlines in the current text color.

### Don't:
- **Don't** make it look like accounting software: no dense tables, spreadsheet grids, or walls of small gray text on driver screens.
- **Don't** make it look like a crypto or trading app: no neon effects, glowing charts, or red and green tickers.
- **Don't** make it look like a generic SaaS page: no new purple-blue gradients, gradient text, uppercase labels above every heading, or rows of identical icon cards. The landing page has some of these today; don't copy them elsewhere.
- **Don't** gamify it: no streaks, confetti, achievement badges, or mascots.
- **Don't** use Ignition Green for anything but a running shift and the capture flow's own confirmation.
- **Don't** put white text on Ignition Green; use `live-ink`.
- **Don't** use emoji as interface icons in new work. The capture and review screens still do.
- **Don't** hardcode a color that already has a token.
