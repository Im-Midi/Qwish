# iOS App Store Asset Operator Checklist (2026-06-13)

> This checklist is operator guidance only. It is not launch evidence until the assets, screenshots, legal copy, and review notes below exist and `npm run ios:app-store-evidence` returns GO.

## Run Metadata

- Operator: Codex
- Reviewer backend URL: https://metal-ways-hunt.loca.lt
- Test account note: App Store reviewer account note pending final ASC entry
- IAP notes: StoreKit sandbox products configured; TestFlight/sandbox evidence still required
- Screenshot directory: `docs/prelaunch/ios-app-store-screenshots-2026-06-13`
- Submission readiness: `docs/prelaunch/ios-app-store-review-2026-06-13/ios-app-store-submission-readiness.json`

## Required Assets And Compliance

| Item | Evidence | Review focus | Done |
| --- | --- | --- | --- |
| 1024 App Icon | public/assets/ios/app-icon-1024.svg | Must render 1024x1024 and match Qwish branding. | [ ] |
| Launch Screen | public/assets/ios/launch-screen.svg | Must be readable on iPhone launch and avoid web wrapper messaging. | [ ] |
| Native Xcode asset catalog | ios-native/Xcode/QwishApp/Assets.xcassets | Must be wired into the native Xcode target with AppIcon, AccentColor, and LaunchBackground resources. | [ ] |
| Five 6.7 inch screenshots | docs/prelaunch/ios-app-store-screenshots-2026-06-13/qwish-screenshot-1..5.png | Five real PNGs must have valid file signatures, be nonempty, exactly 1290x2796, unique by SHA256, and come from the current template or real App Store-ready captures. | [ ] |
| Five 13 inch iPad screenshots | docs/prelaunch/ios-app-store-screenshots-2026-06-13/qwish-ipad-screenshot-1..5.png | Because the native target supports iPad, five real PNGs must be nonempty, exactly 2064x2752, unique by SHA256, and bound to App Store submission readiness. | [ ] |
| Privacy labels | docs/IOS_APP_PRIVACY_LABELS.json + docs/IOS_APP_STORE_SUBMISSION.md | Must match actual account, contact, purchase, diagnostics, and learning data collection with linked/tracking declarations. | [ ] |
| Review notes | docs/IOS_APP_STORE_SUBMISSION.md | Must include reviewer backend URL, test account, IAP sandbox notes, and core gameplay entry points. | [ ] |
| Account deletion | server/routes/routes-account.mjs + ios-native/Sources/QwishUI/QwishNativeScreens.swift | Must show in-app delete request and cancel path, not only a web page. | [ ] |
| Minor protection | public/privacy.html + docs/IOS_APP_STORE_SUBMISSION.md | Must disclose minor protection and recharge limits. | [ ] |

## Required Screenshots

| Device | Screenshot | Expected path | Required size | Done |
| --- | --- | --- | --- | --- |
| iPhone | 1 | docs/prelaunch/ios-app-store-screenshots-2026-06-13/qwish-screenshot-1.png | 1290x2796 | [ ] |
| iPhone | 2 | docs/prelaunch/ios-app-store-screenshots-2026-06-13/qwish-screenshot-2.png | 1290x2796 | [ ] |
| iPhone | 3 | docs/prelaunch/ios-app-store-screenshots-2026-06-13/qwish-screenshot-3.png | 1290x2796 | [ ] |
| iPhone | 4 | docs/prelaunch/ios-app-store-screenshots-2026-06-13/qwish-screenshot-4.png | 1290x2796 | [ ] |
| iPhone | 5 | docs/prelaunch/ios-app-store-screenshots-2026-06-13/qwish-screenshot-5.png | 1290x2796 | [ ] |
| iPad | 1 | docs/prelaunch/ios-app-store-screenshots-2026-06-13/qwish-ipad-screenshot-1.png | 2064x2752 | [ ] |
| iPad | 2 | docs/prelaunch/ios-app-store-screenshots-2026-06-13/qwish-ipad-screenshot-2.png | 2064x2752 | [ ] |
| iPad | 3 | docs/prelaunch/ios-app-store-screenshots-2026-06-13/qwish-ipad-screenshot-3.png | 2064x2752 | [ ] |
| iPad | 4 | docs/prelaunch/ios-app-store-screenshots-2026-06-13/qwish-ipad-screenshot-4.png | 2064x2752 | [ ] |
| iPad | 5 | docs/prelaunch/ios-app-store-screenshots-2026-06-13/qwish-ipad-screenshot-5.png | 2064x2752 | [ ] |

## Operator Steps

- [ ] Confirm `public/assets/ios/app-icon-1024.svg` renders exactly 1024x1024.
- [ ] Confirm `public/assets/ios/launch-screen.svg` is readable and brand-correct.
- [ ] Generate or replace the 5 iPhone App Store screenshots as real 1290x2796 PNG files with valid file signatures.
- [ ] Generate or replace the 5 iPad App Store screenshots as real 2064x2752 PNG files with valid file signatures because the native target supports iPad.
- [ ] Reject text placeholders, empty files, tiny images, cropped images, fake PNG filenames, or duplicate screenshot content before submission.
- [ ] Remove all legal placeholders from `public/privacy.html`, `public/terms.html`, and `docs/IOS_APP_STORE_SUBMISSION.md`.
- [ ] Fill App Privacy Labels from `docs/IOS_APP_PRIVACY_LABELS.json`, using Apple's App Privacy Details reference: https://developer.apple.com/app-store/app-privacy-details/.
- [ ] Confirm linked-to-user data covers contact info, identifiers, purchases, user content, usage data, and diagnostics; confirm tracking remains false.
- [ ] Add reviewer backend URL, test account, StoreKit sandbox notes, and core gameplay entry points to Review Notes.
- [ ] Fill `docs/prelaunch/ios-app-store-review-2026-06-13/ios-app-store-submission-readiness.json` after the App Store Connect draft, screenshots, privacy labels, Review Notes, backend URL, app build, app commit, and start/end timestamps all refer to the same submission run.
- [ ] Set `submissionRun.appStoreConnectDraftConfirmed=true`, `screenshotsFromSameBuildConfirmed=true`, `reviewNotesMatchBackendConfirmed=true`, and `privacyLabelsReviewedForThisSubmission=true` only after human review.
- [ ] Bind each `screenshotReviews.<index>.sha256` to the actual generated or captured iPhone screenshot file with `shasum -a 256 docs/prelaunch/ios-app-store-screenshots-2026-06-13/qwish-screenshot-<index>.png`.
- [ ] Bind each `ipadScreenshotReviews.<index>.sha256` to the actual generated or captured iPad screenshot file with `shasum -a 256 docs/prelaunch/ios-app-store-screenshots-2026-06-13/qwish-ipad-screenshot-<index>.png`.
- [ ] Confirm account deletion request/cancel is reachable in the native profile screen.
- [ ] Confirm minor protection and recharge-limit disclosures are present.
- [ ] Run the evidence command below and confirm `ok: true` before marking checklist items 20, 21, 22, 23, 24, and 25 complete.

## Screenshot Generation Command

```bash
npm run ios:app-store-evidence -- \
  --operator "<operator>" \
  --backend-url "<backend URL>" \
  --test-account "<reviewer test account note>" \
  --iap-notes "<StoreKit sandbox notes>" \
  --submission-readiness docs/prelaunch/ios-app-store-review-2026-06-13/ios-app-store-submission-readiness.json \
  --generate-screenshots \
  --screenshot-dir docs/prelaunch/ios-app-store-screenshots-2026-06-13 \
  --operator-checklist docs/prelaunch/ios-app-store-operator-checklist-2026-06-13.md \
  --report docs/prelaunch/ios-app-store-evidence-2026-06-13.json \
  --json
```

## Gate Command

```bash
npm run ios:gate -- \
  --app-store-evidence docs/prelaunch/ios-app-store-evidence-2026-06-13.json \
  --json
```
