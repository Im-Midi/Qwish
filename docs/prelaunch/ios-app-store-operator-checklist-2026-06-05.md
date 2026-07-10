# iOS App Store Asset Operator Checklist (2026-06-05)

> This checklist is operator guidance only. It is not launch evidence until the assets, screenshots, legal copy, and review notes below exist and `npm run ios:app-store-evidence` returns GO.

## Run Metadata

- Operator: Codex
- Reviewer backend URL: http://127.0.0.1:5177
- Test account note: Reviewer credentials are provided in App Store Connect Review Notes, not committed to git
- IAP notes: StoreKit sandbox products configured for membership, coin packs, star shop sets, and rename card
- Screenshot directory: `docs/prelaunch/ios-app-store-screenshots-2026-06-05`

## Required Assets And Compliance

| Item | Evidence | Review focus | Done |
| --- | --- | --- | --- |
| 1024 App Icon | public/assets/ios/app-icon-1024.svg | Must render 1024x1024 and match Qwish branding. | [ ] |
| Launch Screen | public/assets/ios/launch-screen.svg | Must be readable on iPhone launch and avoid web wrapper messaging. | [ ] |
| Five 6.7 inch screenshots | docs/prelaunch/ios-app-store-screenshots-2026-06-05/qwish-screenshot-1..5.png | Five real PNGs must have valid file signatures, be nonempty, exactly 1290x2796, and come from the current template or real App Store-ready captures. | [ ] |
| Privacy labels | docs/IOS_APP_PRIVACY_LABELS.json + docs/IOS_APP_STORE_SUBMISSION.md | Must match actual account, contact, purchase, diagnostics, and learning data collection with linked/tracking declarations. | [ ] |
| Review notes | docs/IOS_APP_STORE_SUBMISSION.md | Must include reviewer backend URL, test account, IAP sandbox notes, and core gameplay entry points. | [ ] |
| Account deletion | server/routes/routes-account.mjs + ios-native/Sources/QwishUI/QwishNativeScreens.swift | Must show in-app delete request and cancel path, not only a web page. | [ ] |
| Minor protection | public/privacy.html + docs/IOS_APP_STORE_SUBMISSION.md | Must disclose minor protection and recharge limits. | [ ] |

## Required Screenshots

| Screenshot | Expected path | Required size | Done |
| --- | --- | --- | --- |
| 1 | docs/prelaunch/ios-app-store-screenshots-2026-06-05/qwish-screenshot-1.png | 1290x2796 | [ ] |
| 2 | docs/prelaunch/ios-app-store-screenshots-2026-06-05/qwish-screenshot-2.png | 1290x2796 | [ ] |
| 3 | docs/prelaunch/ios-app-store-screenshots-2026-06-05/qwish-screenshot-3.png | 1290x2796 | [ ] |
| 4 | docs/prelaunch/ios-app-store-screenshots-2026-06-05/qwish-screenshot-4.png | 1290x2796 | [ ] |
| 5 | docs/prelaunch/ios-app-store-screenshots-2026-06-05/qwish-screenshot-5.png | 1290x2796 | [ ] |

## Operator Steps

- [ ] Confirm `public/assets/ios/app-icon-1024.svg` renders exactly 1024x1024.
- [ ] Confirm `public/assets/ios/launch-screen.svg` is readable and brand-correct.
- [ ] Generate or replace the 5 App Store screenshots as real 1290x2796 PNG files with valid file signatures.
- [ ] Reject text placeholders, empty files, tiny images, cropped images, or fake PNG filenames before submission.
- [ ] Remove all legal placeholders from `public/privacy.html`, `public/terms.html`, and `docs/IOS_APP_STORE_SUBMISSION.md`.
- [ ] Fill App Privacy Labels from `docs/IOS_APP_PRIVACY_LABELS.json`, using Apple's App Privacy Details reference: https://developer.apple.com/app-store/app-privacy-details/.
- [ ] Confirm linked-to-user data covers contact info, identifiers, purchases, user content, usage data, and diagnostics; confirm tracking remains false.
- [ ] Add reviewer backend URL, test account, StoreKit sandbox notes, and core gameplay entry points to Review Notes.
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
  --generate-screenshots \
  --screenshot-dir docs/prelaunch/ios-app-store-screenshots-2026-06-05 \
  --operator-checklist docs/prelaunch/ios-app-store-operator-checklist-2026-06-05.md \
  --report docs/prelaunch/ios-app-store-evidence-2026-06-05.json \
  --json
```

## Gate Command

```bash
npm run ios:gate -- \
  --app-store-evidence docs/prelaunch/ios-app-store-evidence-2026-06-05.json \
  --json
```
