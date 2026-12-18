# Keep driver data out of Slack alerts

**Type:** Fix

## The problem

When an AI insight response can't be parsed, `lib/services/insights.ts` passes the whole
response to `alertOnFailure`, which writes it to the server log and posts it to Slack.
The prompt includes the driver's name and shift earnings, so the response can repeat
them. The privacy policy says Slack alerts "contain technical error details".

A second, rarer route: when Prisma rejects invalid input, its error message quotes that
input, in production too. `alertOnFailure` posts the message to Slack, so any alert
around a database write could carry driver data.

## The fix

- Send the response length instead of its text. The alert still fires, and the length
  still helps spot an empty or cut-off response.
- For Prisma validation errors, post only the error name to Slack. The full error stays
  in the server log, where it is needed to debug.

Must not break:

- The driver sees the same "Could not generate insights right now" message.
- The alert keeps its title, so any Slack search or rule still matches.
- Failed responses are still not saved.

Out of scope:

- Messages already posted to Slack or written to logs. Those need deleting by hand.
- Counting failed insights toward the monthly limit, which is a separate issue.

## Build steps

- [x] **Report the size, not the text** - change the one alert call and add a test in
  `actions/insights.test.ts`. *Done when:* the test fails on the old code and passes on
  the new code, proving a response with a name and an amount reaches neither the Slack
  request nor the server log.
- [x] **Hide rejected input** - change the message `lib/alert.ts` posts and add
  `lib/alert.test.ts`. *Done when:* a real Prisma validation error no longer puts its
  input in the Slack request, and other errors still post their message.

## Verify

- `npm test`, plus a build with `npx next build`.
- Read through every other `alertOnFailure` call for driver data.
