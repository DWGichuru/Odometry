# App Store submission checklist

Everything to do by hand before the next Odometry iOS submission, in order. Checked against
both codebases and the live site on 2026-12-23. It assumes this is the first public release.

- **Backend:** this repo, `gigwise`
- **iOS app:** the `Odometry` repo, version 1.0, build 1
- **Blocker** means a likely rejection, a broken purchase, or a wrong privacy label. Finish
  every blocker first. The rest is recommended.

## At a glance

| Part | What | Blockers |
| --- | --- | --- |
| 1 | Backend: confirm the deploy, check settings | 2 |
| 2 | iOS app: billing fix, AI permission, privacy manifest | 3 |
| 3 | App Store Connect: privacy label, subscription, listing | 5 |
| 4 | Reviewer accounts and notes | 2 |
| 5 | Test on a real device | 1 |
| 6 | Submit, then turn on usage recording | 0 |

---

## 1. Backend

- [x] **Fix old Apple transactions cancelling a live subscription.** Pushed to `main` on
  2026-12-23 as `a0ab166`. An earlier billing period no longer overwrites the current one, and
  a later period is accepted even if Apple signed it earlier. Tested with a mocked database
  only, so part 5 covers it in Sandbox. Spec: `blueprint/history/fixes/apple-stale-transactions.md`.
- [ ] **Blocker: confirm that fix is live.** In Vercel, check that the current Production
  deployment is `a0ab166` or later, then tell the iOS team. It must be live before the new
  build is.
- [x] **Deploy `main` with feature 24c.** Confirmed live on 2026-12-23: "Usage records" at
  <https://www.odometry.app/privacy#collect> mentions the iOS app's version.
- [ ] **Blocker: check the Apple settings in Vercel** (Settings > Environment Variables,
  Production), and redeploy if you change one:

  | Variable | Expected value |
  | --- | --- |
  | `APPLE_BUNDLE_ID` | `dgdevelopers.Odometry` |
  | `APPLE_PRODUCT_ID` | `dgdevelopers.monthlySub` |
  | `APPLE_APP_ID` | The number in App Store Connect > App Information > Apple ID |

- [ ] **Publish a support page.** App Store Connect needs a Support URL with an easy way to
  contact you. `/support` is a 404 today. Any page with a contact email works.
- [ ] **Leave `EVENTS_ENABLED` unset** until part 6.

## 2. iOS app

- [ ] **Blocker: build the billing compliance fix.** It is already specified in the iOS repo's
  `blueprint/context/current-feature.md`, with no step checked yet. It adds:
  - Privacy Policy and Terms of Use links on both billing screens and Profile (the app has none
    today), with Apple's standard terms as you decided
  - the billing period beside the price, and the renewal terms
  - Restore Purchases on the Billing screen (today it is not there)
  - recovery for a purchase that was paid but not activated
  - correct deletion wording: Apple subscribers are currently told their subscription is
    cancelled, which is false
- [ ] **Blocker: ask permission before sending data to OpenAI.** Apple requires apps to say
  where personal data goes, including to third-party AI, and to get explicit permission first
  (guideline 5.1.2(i)). The app never mentions OpenAI. Before the first use of each feature
  below, or once for all of them, show a screen that names OpenAI, says what is sent, links to
  the privacy policy, and has Allow and Not now. Not now must leave manual entry working.

  | Feature | Sent to OpenAI |
  | --- | --- |
  | Odometer photo | The photo |
  | Screenshot import | The screenshot |
  | Trend insights | Shift history and the driver's name |

- [ ] **Blocker: add `PrivacyInfo.xcprivacy`** to the app target. The app has none, and it uses
  `UserDefaults`, which Apple requires a declared reason for.
  - Required-reason API: `NSPrivacyAccessedAPICategoryUserDefaults`, reason `CA92.1` (the app's
    own data only)
  - `NSPrivacyTracking`: `false`
  - Collected data: the same rows as the privacy label in part 3
- [ ] **Add the 1.4 usage events** (recommended, not required). Copy
  `blueprint/ios-conversion/api-update-1.4-usage-events.md` from this repo to the iOS repo's
  `blueprint/reference/` and build from it. That folder is git-ignored here, so the file exists
  only on this computer. Without this step:
  - drivers can't turn usage records off inside the app, only on the website
  - screenshot imports are still saved as manual
- [ ] **Answer export compliance once.** Set `ITSAppUsesNonExemptEncryption` to `NO` in the
  target's Info settings, provided HTTPS and Apple's own encryption are all the app uses.
- [ ] **Decide the minimum iOS version.** The target requires iOS 26.5, so anyone on an older
  version can't install the app. Lower it if you want a wider audience, then retest.
- [ ] **Raise the build number** for every upload. It is 1 now.

## 3. App Store Connect

### Privacy

- [ ] **Blocker: fill in the privacy label** (App Privacy). Proposed answers, based on what the
  app and server store. Confirm them, since you are the one certifying the label. Every row is
  **linked to the user** and **not used for tracking**.

  | Apple's category | Data type | Purpose | Why |
  | --- | --- | --- | --- |
  | Contact Info | Name | App Functionality | Account; also sent for insights |
  | Contact Info | Email Address | App Functionality | Sign-in |
  | Identifiers | User ID | App Functionality, Analytics | Account ID; usage records are linked to it |
  | Financial Info | Other Financial Info | App Functionality | Shift earnings |
  | User Content | Photos or Videos | App Functionality | We discard images, but OpenAI may keep them for up to 30 days |
  | User Content | Other User Content | App Functionality | Shift details and odometer readings |
  | Purchases | Purchase History | App Functionality | Subscription status and history |
  | Usage Data | Product Interaction | Analytics | Usage records |

  Declare Product Interaction even if the app sends no 1.4 events, because the server records
  iOS activity by itself. No tracking permission prompt is needed.
- [ ] **Privacy Policy URL:** `https://www.odometry.app/privacy`

### Subscription

- [ ] **Blocker: finish the subscription product** `dgdevelopers.monthlySub`: one month, US$3.99,
  name, description, and review screenshot. Leave out any introductory offer, and keep Billing
  Grace Period off. The server supports neither.
- [ ] **Blocker: attach the subscription to this app version** before you submit. Apple requires
  the first subscription to go in with a new app version.
- [ ] **Blocker: sign the Paid Applications agreement** and complete tax and banking (Business).
  Without it, products don't load.
- [ ] **Blocker: set both notification URLs** (App Information > App Store Server Notifications,
  Version 2, Production and Sandbox) to:

  ```
  https://www.odometry.app/api/apple/notifications
  ```

  Keep the `www`. The address without it redirects, and Apple's message may not follow. Send a
  test notification to confirm.

### Listing

- [ ] Description, subtitle, keywords, and category. The build says Business.
- [ ] Link to the Terms of Use in the description:
  `https://www.apple.com/legal/internet-services/itunes/dev/stdeula/`
- [ ] Support URL from part 1.
- [ ] Screenshots. The four iPhone (1320 x 2868) and four iPad (2064 x 2752) images in
  `AppStoreScreenshots/` are accepted sizes. Retake any screen that has changed, and consider
  adding the odometer photo, which is the headline feature and isn't shown.
- [ ] Age rating questionnaire. The privacy policy says 18 and over, so make sure the rating
  doesn't contradict it.
- [ ] Countries. To sell in the EU, declare your trader status first. If you do include the EU
  or UK, also decide whether signed-out website visits need consent there (open since 24b).

## 4. Reviewer access

- [ ] **Blocker: reset the demo account.** Preview, then apply. This writes to production.

  ```
  DEMO_USER_PASSWORD='...' npm run demo:reset
  DEMO_USER_PASSWORD='...' npm run demo:reset -- --apply
  ```

  Then sign in as `demo@odometry.app` in the app and check that shifts and trends appear.
- [ ] **Blocker: create a second account for testing the purchase.** The demo account is
  lifetime free, so it never sees the paywall. Use an email you control, verify it, and check
  that Billing shows the subscribe button.
- [ ] **Paste review notes** (App Review Information), with the passwords filled in there only:

  > Odometry helps gig drivers log shifts and see their earnings.
  >
  > Account 1 (sample data, full access): demo@odometry.app / [password]
  > Account 2 (to test the subscription): [email] / [password]. Go to Profile > Manage billing.
  >
  > To start a shift, photograph a car odometer, or choose a photo of one. A photo of an
  > odometer on another screen works. Every shift can also be entered by hand.
  >
  > Photos, screenshots, and insight requests are processed by OpenAI. The app asks for
  > permission first.
  >
  > Delete an account in Profile > Delete account.

- [ ] Attach a sample odometer photo, since reviewers won't have a car nearby.

## 5. Test on a real device

Use the TestFlight build and a Sandbox Apple Account. No sandbox purchase is recorded yet.

- [ ] **Blocker: buy, restore, and expire.** Buy Pro with account 2 and confirm access. Delete
  and reinstall the app, then tap Restore Purchases. Let it renew at least once (about every five
  minutes in Sandbox) and confirm access stays. Turn off renewal and confirm access ends.
- [ ] Buy with the API unreachable, reconnect, and confirm access arrives without paying twice.
- [ ] Close the app through at least one sandbox renewal while renewal is on, reopen it, and
  confirm access stays. This checks the old-transactions fix from part 1.
- [ ] Request a refund and confirm access ends.
- [ ] Run a full odometer shift, closing the app between the start and end photos.
- [ ] Refuse the camera, then the OpenAI permission. Manual entry must still work both times.
- [ ] Sign up with a new email, verify it, then delete the account in the app.
- [ ] Open the Privacy Policy and Terms links on each screen.
- [ ] Check iPhone and iPad, light and dark.
- [ ] If you built 1.4, run section 9 of the 1.4 document.
- [ ] After testing the purchase, create a fresh account 2 for the reviewer.

## 6. Submit, then turn on recording

- [ ] Confirm every blocker above is checked, then submit with the subscription attached.
- [ ] Choose manual release, so you decide when it goes live.
- [ ] Once the privacy label is published, set `EVENTS_ENABLED=true` in Vercel, **Production
  only**, and redeploy. The admin usage cards stay empty until then.
- [ ] If your Vercel plan includes it, add a firewall rate limit on `/api/events`.
- [ ] After release, remember that the privacy policy promises drivers an email before any
  material change.

## Sources

Apple's rules change, so check these again on the day you submit:

- [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- [Upcoming requirements](https://developer.apple.com/news/upcoming-requirements/)
- [App privacy details](https://developer.apple.com/app-store/app-privacy-details/)
- [Submit an in-app purchase](https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/submit-an-in-app-purchase)
- [Screenshot specifications](https://developer.apple.com/help/app-store-connect/reference/screenshot-specifications)
