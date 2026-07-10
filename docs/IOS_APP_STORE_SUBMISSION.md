# Qwish iOS App Store Submission Draft

Status: pre-submission readiness draft. Do not submit until the evidence command reports `ok: true` using the same backend URL, reviewer account, and StoreKit notes that are entered in App Store Connect.

## Asset Sources

- App icon source: `public/assets/ios/app-icon-1024.png`, 1024 x 1024, opaque original Qwish star/portal artwork with no third-party capture-ball visual language.
- Launch screen source: `public/assets/ios/launch-screen.svg`.
- Screenshot template: `public/assets/ios/screenshot-templates.html` is planning/rehearsal material only.
- Final screenshot target: real native Xcode simulator/device captures in `docs/prelaunch/ios-app-store-screenshots-YYYY-MM-DD/`; use accepted 6.9-inch iPhone and 13-inch iPad dimensions. HTML mockups do not satisfy submission readiness.

## Build Toolchain

- App Store uploads made on or after 2026-04-28 must use Xcode 26 or later and an iOS 26 SDK.
- Command Line Tools alone are insufficient. Install full Xcode, select `/Applications/Xcode.app/Contents/Developer`, run first-launch setup, and install iPhone and iPad simulator runtimes.
- The archive must set the Apple Development Team, final `QWISH_API_BASE_URL`, release version/build number, and valid signing before upload.

Prepare the native screenshot capture pack:

```bash
npm run ios:app-store-review-pack -- \
  --operator "Codex" \
  --backend-url "https://<final-public-https-backend>/" \
  --test-account "Reviewer credentials are provided in App Store Connect Review Notes, not committed to git" \
  --iap-notes "StoreKit sandbox products configured for membership, coin packs, star shop sets, and rename card" \
  --screenshot-dir docs/prelaunch/ios-app-store-screenshots-YYYY-MM-DD \
  --output-dir docs/prelaunch \
  --json

IPHONE_UDID=<booted-iphone-simulator-udid> \
IPAD_UDID=<booted-ipad-simulator-udid> \
bash docs/prelaunch/ios-app-store-screenshot-capture-YYYY-MM-DD.sh
```

The helper launches the installed native `com.qwish.petparadise` Xcode build and captures five iPhone plus five iPad screens with `simctl`. It refuses to generate HTML/Chrome mockups. After visual review and SHA binding, run the `ios:app-store-evidence` command printed by the review pack. Replace `https://<final-public-https-backend>/` with the final public HTTPS production or reviewer backend before generating green evidence. Localhost, private hosts, and temporary tunnels such as localtunnel/ngrok/trycloudflare are rehearsal-only and will keep `ios-app-store-assets` blocked.

## App Privacy Labels

Source of truth for App Store Connect privacy labels:

- Structured matrix: `docs/IOS_APP_PRIVACY_LABELS.json`.
- Bundled manifest: `ios-native/Xcode/QwishApp/PrivacyInfo.xcprivacy`.
- Apple reference: https://developer.apple.com/app-store/app-privacy-details/.
- Tracking: Qwish does not track users across third-party apps or websites for advertising.
- Linked to user: the data below is linked to the user's Qwish account or app session when collected.

Data linked to the user:

- Contact Info: phone number or email when provided for account login, support, or guardian contact.
- Identifiers: internal user ID, session identifier, order ID, Apple IAP transaction/order identifiers.
- Purchases: membership tier, coin pack, star shop set, rename card purchase status.
- User Content: nickname, class/school profile fields, optional feedback or identity review material.
- Usage Data: learning progress, answer attempts, game inventory, battle and gacha state.
- Diagnostics: crash, client error, and security audit logs.

Data not collected by default:

- Precise location.
- Contacts.
- Photos or camera data unless the user explicitly uploads review material.
- Microphone recordings.
- Payment card credentials; Apple processes iOS payment credentials.

Tracking:

- Qwish does not track users across third-party apps or websites for advertising.
- Qwish does not sell personal information.
- The bundled privacy manifest declares no tracking domains and no current required-reason APIs. Re-audit the manifest whenever native dependencies or APIs change.

Privacy policy URL:

- Reviewer backend URL + `/privacy`. Use the final public HTTPS backend after the real domain is assigned.

Terms URL:

- Reviewer backend URL + `/terms`. Use the final public HTTPS backend after the real domain is assigned.

## Review Notes

Paste the final App Store Connect review notes before generating green evidence. The credentials themselves must live in App Store Connect or the secure release vault, not in this repository.

Required review notes content:

- Reviewer test account and password.
- Backend URL and whether it points to production or a reviewer-only staging environment. It must be a final public HTTPS backend, not localhost, a private host, or a temporary tunnel.
- StoreKit sandbox product IDs:
  - `com.qwish.membership.v1`
  - `com.qwish.membership.v2`
  - `com.qwish.membership.v3`
  - `com.qwish.coin_pack.*`
  - `com.qwish.starshop.set.*`
  - `com.qwish.item.rename_card`
- Purchase verification path: `/api/payment/callback/apple-iap`.
- StoreKit 2 verification uses Apple-signed JWS, the Apple G2/G3 certificate chain, Bundle ID, transaction IDs, revocation state, native Bearer ownership, and the order's `appAccountToken`.
- App Store Server Notifications V2 production and sandbox URL: `/api/payment/callback/apple-server-notifications-v2`.
- Production backend variables include `IAP_BUNDLE_ID=com.qwish.petparadise`, the numeric `IAP_APP_APPLE_ID`, `IAP_ENVIRONMENT=auto`, and `IAP_ENABLE_ONLINE_CHECKS=true`.
- Core native gameplay entry points:
  - Login / register.
  - Home dashboard.
  - Warehouse.
  - Wild encounter.
  - Gacha.
  - Shop.
  - Profile and account deletion.
- Account deletion path:
  - Profile -> account/compliance section -> request account deletion.
  - 30-day retention period.
  - User can cancel during retention.

## Minor Protection / 未成年人保护

Qwish is an education and game-like learning product for students. The App Store submission must disclose:

- Registration and profile copy ask minors to use the service with guardian consent.
- Users under 8 cannot pay.
- Users age 8-15 have a single-purchase limit of RMB 50 and monthly limit of RMB 200.
- Users age 16-17 have a single-purchase limit of RMB 100 and monthly limit of RMB 400.
- Minor social and classroom features are restricted by school / guardian context.
- Privacy policy includes the minors chapter and deletion rights.

## Submission Guardrails

- Do not submit a WebView / Capacitor wrapper as the official iOS app.
- Do not include GIF files in the iOS bundle.
- Do not include third-party IP creature assets.
- Do not upload screenshots containing real student names, phone numbers, or school records.
- Do not mark `ios-app-store-assets` green until `public/privacy.html`, `public/terms.html`, App Store Connect Review Notes, and the generated evidence JSON all agree on the same backend/support details.

## China Mainland Distribution Decision

The release owner must explicitly choose the storefront scope before submission:

- Include China mainland only after the operating entity has the required app filing/ICP information and, because Qwish contains game mechanics such as gacha and battles, the applicable NPPA game approval number and supporting documents accepted by App Store Connect.
- If those materials are not ready, exclude China mainland from the first release and submit other approved storefronts. Do not enter placeholder filing or approval numbers.
- Record the decision in the release ticket and App Store Connect availability settings. Revisit mainland availability only after the legal and publishing materials are complete.
