# False "lower than your last saved shift" odometer warning

**Type:** Fix

## The problem

A driver whose car reads in miles photographs the same odometer value their last shift
ended on. About half the time the app says "Reading is lower than your last saved shift.
Did you reset the trip meter?" and marks the reading as low confidence.

Readings are stored in km. Saving a photo reading rounds it to 2 decimals, but
`checkOdometerPlausibility` in `lib/odometer-parser.ts` compares that saved value with a
new, unrounded conversion:

| Step | 10,001 mi in km |
| --- | --- |
| Saved by the last shift | 16095.01 |
| New photo reading | 16095.00934 |
| Result | "Lower" |

When the rounding goes the other way, the new reading counts as higher, so the existing
"same as your last shift" message is missed too.

## The fix

Round both values to 2 decimals before comparing them. Both sides need it, because
manually entered shifts store an unrounded end reading.

Also remove the "The reading is the same as your last shift. The car may not have moved."
warning, which feature 12b added. Parking after one shift and starting the next from the
same spot is normal, and once the rounding is fixed every mile driver who does so would
see it. Ending a shift without moving is still refused, because `endShiftSession` requires
an end reading above the start.

Must not break:

- A reading that is really lower still warns, down to 0.1 mi or 0.1 km.
- The `reading` returned to the web and iOS apps keeps its current value.
- Km readings, the trip-meter warning, and the too-high warning behave as before.

Out of scope: the last shift is looked up by date only, so with two shifts on one date the
check may use the wrong one.

## Build steps

- [x] **Compare rounded readings** - change the comparison and add tests for the check
  and for the photo-reading action. *Done when:* re-reading any whole-mile value from
  10,000 to 19,999 gives no warning, against both rounded and unrounded saved values, and
  the tests fail on the old code.

## Verify

- `npm test`, plus a build with `npx next build`.
