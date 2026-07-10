# iOS Native Launch Run Pack

Generated at: 2026-07-10T00:48:59.447Z
Status: READY-FOR-IOS-EVIDENCE-RUN
Run pack JSON: docs/prelaunch/ios-native-run-pack-2026-07-10.json
Field capture shell: docs/prelaunch/ios-native-field-capture-2026-07-10.sh

This pack is operator guidance only. It does not satisfy ios:gate, does not replace Xcode/simulator/device screenshots, StoreKit sandbox evidence, or native animation visual review.

## Run Info

- Operator: NG
- Device/channel: Pending Xcode 26 iPhone and iPad simulators
- Backend URL: https://qwish.example.com
- Renderer: SwiftUI Canvas

## Existing Evidence Status

| Evidence | Status | File | Errors |
|---|---|---|---|
| Native UI evidence | BLOCK | docs/prelaunch/ios-native-ui-evidence-2026-06-13.json | xcodebuild project readiness did not pass: Command failed: xcodebuild -version
xcode-select: error: tool 'xcodebuild' requires Xcode, but active developer directory '/Library/Developer/CommandLineTools' is a command line tools instance
; missing simulator/device screenshots: ios-native-ui-login.png, ios-native-ui-home.png, ios-native-ui-warehouse.png, ios-native-ui-wild.png, ios-native-ui-gacha.png, ios-native-ui-gacha-single.png, ios-native-ui-gacha-ten.png, ios-native-ui-shop.png, ios-native-ui-shop-membership.png, ios-native-ui-shop-coins.png, ios-native-ui-shop-starshop.png, ios-native-ui-profile.png, ios-native-ui-ipad-home.png, ios-native-ui-ipad-gacha.png, ios-native-ui-ipad-shop.png; native UI readiness attestation failed: native UI readiness ok must be true; native UI readiness device must match --device iPhone 15 Pro Simulator / iOS 18; native UI readiness reviewedAt must be an ISO timestamp; native UI readiness nativeRun metadata invalid: nativeRun.nativeRunSessionId must be a real stable id; nativeRun.device must match --device iPhone 15 Pro Simulator / iOS 18; nativeRun.appBuild must identify the reviewed native build; nativeRun.appCommit must be a git commit hash; nativeRun.startedAt must be an ISO timestamp; nativeRun.completedAt must be an ISO timestamp; nativeRun.sameNativeRunConfirmed must be true; nativeRun.allScreenshotsFromSameRunConfirmed must be true; native UI readiness checks must be true: nativeSwiftUiConfirmed, noWebViewWrapperConfirmed, safeAreaAndNavigationConfirmed, loginSessionFlowConfirmed, apiBackedDataConfirmed, zodiacWildCaptureRuleVisible, gachaProbabilityDisclosureVisible, shopAppleIapDisclosureVisible, minorPaymentLimitVisible, shopGachaControlsVisible, ipadRegularSidebarConfirmed, screenshotsMatchNativeRun; native UI readiness defects must be false: webViewOrBrowserPreview, croppedOrOverflowingLayout, missingCommerceDisclosure, missingZodiacRule, brokenImages, blurredWarehouseSprite, thirdPartyPaymentEntry, ipadPhoneScaledLayout, deadNavigationOrBackStack; native UI readiness screenReviews invalid: login screenReview.reviewed must be true; login screenshot sha256 is unavailable for screenReview binding; login screenReview.operatorNote must describe the native UI observation; home screenReview.reviewed must be true; home screenshot sha256 is unavailable for screenReview binding; home screenReview.operatorNote must describe the native UI observation; warehouse screenReview.reviewed must be true; warehouse screenshot sha256 is unavailable for screenReview binding; warehouse screenReview.operatorNote must describe the native UI observation; wild screenReview.reviewed must be true; wild screenshot sha256 is unavailable for screenReview binding; wild screenReview.operatorNote must describe the native UI observation; gacha screenReview.reviewed must be true; gacha screenshot sha256 is unavailable for screenReview binding; gacha screenReview.operatorNote must describe the native UI observation; gacha-single screenReview.reviewed must be true; gacha-single screenshot sha256 is unavailable for screenReview binding; gacha-single screenReview.operatorNote must describe the native UI observation; gacha-ten screenReview.reviewed must be true; gacha-ten screenshot sha256 is unavailable for screenReview binding; gacha-ten screenReview.operatorNote must describe the native UI observation; shop screenReview.reviewed must be true; shop screenshot sha256 is unavailable for screenReview binding; shop screenReview.operatorNote must describe the native UI observation; shop-membership screenReview.reviewed must be true; shop-membership screenshot sha256 is unavailable for screenReview binding; shop-membership screenReview.operatorNote must describe the native UI observation; shop-coins screenReview.reviewed must be true; shop-coins screenshot sha256 is unavailable for screenReview binding; shop-coins screenReview.operatorNote must describe the native UI observation; shop-starshop screenReview.reviewed must be true; shop-starshop screenshot sha256 is unavailable for screenReview binding; shop-starshop screenReview.operatorNote must describe the native UI observation; profile screenReview.reviewed must be true; profile screenshot sha256 is unavailable for screenReview binding; profile screenReview.operatorNote must describe the native UI observation; native UI readiness ipadScreenReviews invalid: home ipadScreenReview.reviewed must be true; home iPad screenshot sha256 is unavailable for ipadScreenReview binding; home ipadScreenReview.operatorNote must describe the iPad regular UI observation; gacha ipadScreenReview.reviewed must be true; gacha iPad screenshot sha256 is unavailable for ipadScreenReview binding; gacha ipadScreenReview.operatorNote must describe the iPad regular UI observation; shop ipadScreenReview.reviewed must be true; shop iPad screenshot sha256 is unavailable for ipadScreenReview binding; shop ipadScreenReview.operatorNote must describe the iPad regular UI observation |
| StoreKit evidence | BLOCK | docs/prelaunch/ios-storekit-evidence-2026-06-13.json | invalid StoreKit review files: ios-storekit-product-fetch: ok must be true; ios-storekit-membership-purchase: ok must be true; membership purchase JSON must include transactionId, originalTransactionId, or orderId; com.qwish.membership.v1 fulfillment must be fulfilled or delivered; com.qwish.membership.v1 idempotencyReviewed or idempotent must be true; com.qwish.membership.v1 fulfillment proof missing transactionId; com.qwish.membership.v1 fulfillment proof missing originalTransactionId; com.qwish.membership.v1 fulfillment proof missing orderId; com.qwish.membership.v1 fulfillment proof missing membershipExpiresAt; com.qwish.membership.v1 fulfillment proof missing signedTransactionInfoCaptured; com.qwish.membership.v2 fulfillment must be fulfilled or delivered; com.qwish.membership.v2 idempotencyReviewed or idempotent must be true; com.qwish.membership.v2 fulfillment proof missing transactionId; com.qwish.membership.v2 fulfillment proof missing originalTransactionId; com.qwish.membership.v2 fulfillment proof missing orderId; com.qwish.membership.v2 fulfillment proof missing membershipExpiresAt; com.qwish.membership.v2 fulfillment proof missing signedTransactionInfoCaptured; com.qwish.membership.v3 fulfillment must be fulfilled or delivered; com.qwish.membership.v3 idempotencyReviewed or idempotent must be true; com.qwish.membership.v3 fulfillment proof missing transactionId; com.qwish.membership.v3 fulfillment proof missing originalTransactionId; com.qwish.membership.v3 fulfillment proof missing orderId; com.qwish.membership.v3 fulfillment proof missing membershipExpiresAt; com.qwish.membership.v3 fulfillment proof missing signedTransactionInfoCaptured; ios-storekit-coin-pack-purchase: ok must be true; coin pack purchase JSON must include transactionId, originalTransactionId, or orderId; com.qwish.coin_pack.100 fulfillment must be fulfilled or delivered; com.qwish.coin_pack.100 idempotencyReviewed or idempotent must be true; com.qwish.coin_pack.100 fulfillment proof missing transactionId; com.qwish.coin_pack.100 fulfillment proof missing originalTransactionId; com.qwish.coin_pack.100 fulfillment proof missing orderId; com.qwish.coin_pack.100 fulfillment proof missing balanceAfter; com.qwish.coin_pack.100 fulfillment proof missing signedTransactionInfoCaptured; ios-storekit-starshop-purchase: ok must be true; star shop purchase JSON must include transactionId, originalTransactionId, or orderId; com.qwish.starshop.set.common fulfillment must be fulfilled or delivered; com.qwish.starshop.set.common idempotencyReviewed or idempotent must be true; com.qwish.starshop.set.common fulfillment proof missing transactionId; com.qwish.starshop.set.common fulfillment proof missing originalTransactionId; com.qwish.starshop.set.common fulfillment proof missing orderId; com.qwish.starshop.set.common fulfillment proof missing inventoryItemIds; com.qwish.starshop.set.common fulfillment proof missing signedTransactionInfoCaptured; ios-storekit-rename-card-purchase: ok must be true; rename card purchase JSON must include transactionId, originalTransactionId, or orderId; com.qwish.item.rename_card fulfillment must be fulfilled or delivered; com.qwish.item.rename_card idempotencyReviewed or idempotent must be true; com.qwish.item.rename_card fulfillment proof missing transactionId; com.qwish.item.rename_card fulfillment proof missing originalTransactionId; com.qwish.item.rename_card fulfillment proof missing orderId; com.qwish.item.rename_card fulfillment proof missing signedTransactionInfoCaptured; ios-storekit-restore-purchase: ok must be true; restore purchase JSON must include restoredProductIds or productIds; ios-storekit-backend-verification: ok must be true; backend verification JSON must include a launch productId; backend verification JSON must include transactionId; backend verification JSON must include originalTransactionId; backend verification JSON must include orderId; backend verification JSON must confirm signedTransactionInfo was submitted; backend verification JSON must confirm productIdMatched=true; backend verification JSON must confirm transactionIdMatched=true; backend verification JSON must confirm originalTransactionIdMatched=true; backend verification JSON must include backendVerified=true, verified=true, or receiptVerified=true; backend verification JSON must include fulfilled=true or fulfillment="fulfilled"; backend verification JSON must include idempotencyReviewed=true, idempotent=true, alreadyPaid=true, or duplicate=true; StoreKit readiness attestation failed: StoreKit readiness ok must be true; StoreKit readiness device must match --device iPhone 15 Pro / TestFlight sandbox; StoreKit readiness reviewedAt must be an ISO timestamp; StoreKit readiness storekitRun metadata invalid: storekitRun.storekitRunSessionId must be a real stable id with at least 8 characters; storekitRun.device must match --device iPhone 15 Pro / TestFlight sandbox; storekitRun.sandboxAccount must identify the sandbox/TestFlight account used for the run; storekitRun.storekitEnvironment must be one of: local-storekit, sandbox, testflight-sandbox; storekitRun.appBuild must identify the reviewed native build; storekitRun.appCommit must be a real git commit hash for the reviewed native build; storekitRun.backendRunId must identify the backend deployment/run/log set used for verification; storekitRun.startedAt must be an ISO timestamp; storekitRun.completedAt must be an ISO timestamp; storekitRun.sameStoreKitRunConfirmed must be true; storekitRun.allTransactionsFromSameAccount must be true; StoreKit readiness fileReviews invalid: productFetch fileReview.reviewed must be true; productFetch fileReview.sha256 must match; productFetch fileReview.operatorNote must describe the StoreKit observation; membershipPurchase fileReview.reviewed must be true; membershipPurchase fileReview.sha256 must match; membershipPurchase fileReview.operatorNote must describe the StoreKit observation; coinPackPurchase fileReview.reviewed must be true; coinPackPurchase fileReview.sha256 must match; coinPackPurchase fileReview.operatorNote must describe the StoreKit observation; starShopPurchase fileReview.reviewed must be true; starShopPurchase fileReview.sha256 must match; starShopPurchase fileReview.operatorNote must describe the StoreKit observation; renameCardPurchase fileReview.reviewed must be true; renameCardPurchase fileReview.sha256 must match; renameCardPurchase fileReview.operatorNote must describe the StoreKit observation; restorePurchase fileReview.reviewed must be true; restorePurchase fileReview.sha256 must match; restorePurchase fileReview.operatorNote must describe the StoreKit observation; backendVerification fileReview.reviewed must be true; backendVerification fileReview.sha256 must match; backendVerification fileReview.operatorNote must describe the StoreKit observation; StoreKit readiness checks must be true: appleIapOnlyConfirmed, noThirdPartyPaymentEntry, productFetchAllLaunchIdsConfirmed, membershipV1V2V3Purchased, coinPackDelivered, starShopSetDelivered, renameCardDelivered, restorePurchaseConfirmed, backendReceiptVerified, appStorePriceSourceConfirmed, minorPaymentLimitsVisible, fulfillmentIdempotencyReviewed; StoreKit readiness defects must be false: thirdPartyPaymentEntry, walletOrTestPaymentEntry, missingMembershipTierPurchase, missingRestoreEvidence, receiptNotVerified, fulfillmentMismatch, duplicateFulfillment, priceSourceMismatch, missingMinorPaymentDisclosure |
| Native animation evidence | BLOCK | docs/prelaunch/ios-animation-evidence-2026-06-13.json | missing visual review files: movement, capture, battle, gacha; visual quality attestation failed: visual quality attestation ok must be true; visual quality reviewedAt must be an ISO timestamp; visual quality capture metadata invalid: capture.nativeRunSessionId must be a real stable id with at least 8 characters; capture.appBuild must identify the reviewed native build; capture.appCommit must be the git commit hash of the reviewed native build; capture.screenScale must be a number from 2 to 4; capture.startedAt must be an ISO timestamp; capture.completedAt must be an ISO timestamp; capture.sameNativeRunConfirmed must be true; capture.reducedMotionFallbackReviewed must be true; visual quality fileReviews invalid: movement fileReview.reviewed must be true; movement review file sha256 is unavailable for fileReview binding; movement fileReview.operatorNote must describe the native animation observation; capture fileReview.reviewed must be true; capture review file sha256 is unavailable for fileReview binding; capture fileReview.operatorNote must describe the native animation observation; battle fileReview.reviewed must be true; battle review file sha256 is unavailable for fileReview binding; battle fileReview.operatorNote must describe the native animation observation; gacha fileReview.reviewed must be true; gacha review file sha256 is unavailable for fileReview binding; gacha fileReview.operatorNote must describe the native animation observation; visual quality checks must be true: nativeRendererConfirmed, zeroGifRuntimeConfirmed, spriteSheetTextureAtlasConfirmed, movementFrameClarityConfirmed, captureTimingReadable, battleLayeringReadable, gachaRevealReadable, controlsRemainVisible, reviewFilesMatchNativeRun; visual quality defects must be false: blurOrOverscaledSprite, blackLineArtifacts, retainedGhosting, frameJitter, gifFallback, webPreviewArtifact |
| App Store assets evidence | BLOCK | docs/prelaunch/ios-app-store-evidence-2026-06-13.json | temporary tunnel backends are rehearsal-only; Review Notes evidence is incomplete; App Store submission readiness is incomplete: submission readiness ok must be true; submission readiness template must be filled by a human; submission readiness reviewedAt must be an ISO timestamp; submissionRun.submissionRunSessionId must be a real stable id; submissionRun.backendUrl must match the reviewer backend URL and be final public HTTPS; submissionRun.appBuild must be the reviewed native build; submissionRun.appCommit must be a git commit hash; submissionRun.reviewNotesVersion must identify the reviewed App Store submission notes; submissionRun.startedAt must be an ISO timestamp; submissionRun.completedAt must be an ISO timestamp; submissionRun.appStoreConnectDraftConfirmed must be true; submissionRun.screenshotsFromSameBuildConfirmed must be true; submissionRun.reviewNotesMatchBackendConfirmed must be true; submissionRun.privacyLabelsReviewedForThisSubmission must be true; screenshotReviews.1.reviewed must be true; screenshotReviews.1.operatorNote must describe the reviewed screenshot; screenshotReviews.1.sha256 must match qwish-screenshot-1.png; screenshotReviews.2.reviewed must be true; screenshotReviews.2.operatorNote must describe the reviewed screenshot; screenshotReviews.2.sha256 must match qwish-screenshot-2.png; screenshotReviews.3.reviewed must be true; screenshotReviews.3.operatorNote must describe the reviewed screenshot; screenshotReviews.3.sha256 must match qwish-screenshot-3.png; screenshotReviews.4.reviewed must be true; screenshotReviews.4.operatorNote must describe the reviewed screenshot; screenshotReviews.4.sha256 must match qwish-screenshot-4.png; screenshotReviews.5.reviewed must be true; screenshotReviews.5.operatorNote must describe the reviewed screenshot; screenshotReviews.5.sha256 must match qwish-screenshot-5.png; ipadScreenshotReviews.1.reviewed must be true; ipadScreenshotReviews.1.operatorNote must describe the reviewed iPad screenshot; ipadScreenshotReviews.1.sha256 must match qwish-ipad-screenshot-1.png; ipadScreenshotReviews.2.reviewed must be true; ipadScreenshotReviews.2.operatorNote must describe the reviewed iPad screenshot; ipadScreenshotReviews.2.sha256 must match qwish-ipad-screenshot-2.png; ipadScreenshotReviews.3.reviewed must be true; ipadScreenshotReviews.3.operatorNote must describe the reviewed iPad screenshot; ipadScreenshotReviews.3.sha256 must match qwish-ipad-screenshot-3.png; ipadScreenshotReviews.4.reviewed must be true; ipadScreenshotReviews.4.operatorNote must describe the reviewed iPad screenshot; ipadScreenshotReviews.4.sha256 must match qwish-ipad-screenshot-4.png; ipadScreenshotReviews.5.reviewed must be true; ipadScreenshotReviews.5.operatorNote must describe the reviewed iPad screenshot; ipadScreenshotReviews.5.sha256 must match qwish-ipad-screenshot-5.png |
| SwiftPM smoke evidence | PASS | docs/prelaunch/ios-swiftpm-smoke-2026-07-10.json | - |

## Operator Checklists

| Area | Checklist | Evidence command |
|---|---|---|
| Native UI | docs/prelaunch/ios-native-ui-operator-checklist-2026-07-10.md | npm run ios:native-ui-evidence |
| StoreKit 2 | docs/prelaunch/ios-storekit-operator-checklist-2026-07-10.md | npm run ios:storekit-evidence |
| Native Animation | docs/prelaunch/ios-animation-operator-checklist-2026-07-10.md | npm run ios:animation-evidence |

## Required Artifact Paths

### Native UI

- docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-login.png — required real screenshot or video
- docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-home.png — required real screenshot or video
- docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-warehouse.png — required real screenshot or video
- docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-wild.png — required real screenshot or video
- docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-gacha.png — required real screenshot or video
- docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-gacha-single.png — required real screenshot or video
- docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-gacha-ten.png — required real screenshot or video
- docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-shop.png — required real screenshot or video
- docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-shop-membership.png — required real screenshot or video
- docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-shop-coins.png — required real screenshot or video
- docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-shop-starshop.png — required real screenshot or video
- docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-profile.png — required real screenshot or video
- docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-ipad-home.png — required real screenshot or video
- docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-ipad-gacha.png — required real screenshot or video
- docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-ipad-shop.png — required real screenshot or video
- docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-launch-readiness.json — required structured readiness JSON

### StoreKit 2

- docs/prelaunch/ios-storekit-review-2026-07-10/ios-storekit-product-fetch{.png,.jpg,.jpeg,.mp4,.mov} — required real screenshot or video
- docs/prelaunch/ios-storekit-review-2026-07-10/ios-storekit-membership-purchase{.png,.jpg,.jpeg,.mp4,.mov} — required real screenshot or video
- docs/prelaunch/ios-storekit-review-2026-07-10/ios-storekit-coin-pack-purchase{.png,.jpg,.jpeg,.mp4,.mov} — required real screenshot or video
- docs/prelaunch/ios-storekit-review-2026-07-10/ios-storekit-starshop-purchase{.png,.jpg,.jpeg,.mp4,.mov} — required real screenshot or video
- docs/prelaunch/ios-storekit-review-2026-07-10/ios-storekit-rename-card-purchase{.png,.jpg,.jpeg,.mp4,.mov} — required real screenshot or video
- docs/prelaunch/ios-storekit-review-2026-07-10/ios-storekit-restore-purchase{.png,.jpg,.jpeg,.mp4,.mov} — required real screenshot or video
- docs/prelaunch/ios-storekit-review-2026-07-10/ios-storekit-backend-verification{.png,.jpg,.jpeg,.mp4,.mov} — required real screenshot or video
- docs/prelaunch/ios-storekit-review-2026-07-10/ios-storekit-launch-readiness.json — required structured readiness JSON

### Native Animation

- docs/prelaunch/ios-animation-review-2026-07-10/ios-animation-movement{.png,.jpg,.jpeg,.mp4,.mov} — required real screenshot or video
- docs/prelaunch/ios-animation-review-2026-07-10/ios-animation-capture{.png,.jpg,.jpeg,.mp4,.mov} — required real screenshot or video
- docs/prelaunch/ios-animation-review-2026-07-10/ios-animation-battle{.png,.jpg,.jpeg,.mp4,.mov} — required real screenshot or video
- docs/prelaunch/ios-animation-review-2026-07-10/ios-animation-gacha{.png,.jpg,.jpeg,.mp4,.mov} — required real screenshot or video
- docs/prelaunch/ios-animation-review-2026-07-10/ios-animation-visual-quality.json — required structured readiness JSON

## Execution Order

1. Install/select full Xcode and run the native app target, not a WebView or browser preview.
2. Optionally run `ios:native-review-board` to review Native UI, StoreKit 2, and Native Animation gaps in one HTML page.
3. Optionally run `ios:native-ui-capture-pack` on the full-Xcode Mac to create a prompted simulator screenshot helper.
4. Use the native UI checklist to capture all required SwiftUI screen/state screenshots plus `ios-native-ui-launch-readiness.json`.
5. Optionally run `ios:storekit-review-pack` to create fail-closed JSON templates and the sandbox capture helper for the seven StoreKit review files.
6. During the real StoreKit sandbox/TestFlight run, use the capture helper to record product fetch, V1/V2/V3 membership purchases, digital goods purchases, restore, and backend verification fields, then fill `ios-storekit-launch-readiness.json`.
7. Optionally run `ios:animation-review-pack` to create the native animation guide and fail-closed visual-quality template.
8. Use the animation checklist to capture movement, capture, PK battle, gacha reveal, and `ios-animation-visual-quality.json`.
9. Run the three evidence commands below, then run the final `ios:gate` command.

## Field Capture Prep

Run this on the full-Xcode Mac before the human capture session. It refuses temporary tunnel, private, local, or reserved backend hosts; prepares the Native UI capture pack, StoreKit sandbox review pack, Native Animation review pack, and review board; then prints the evidence commands. It still does not mark any evidence as passing.

```bash
bash docs/prelaunch/ios-native-field-capture-2026-07-10.sh
```

## Evidence Commands

```bash
npm run ios:native-review-board -- \
  --operator "NG" \
  --device "Pending Xcode 26 iPhone and iPad simulators" \
  --backend-url https://qwish.example.com \
  --renderer "SwiftUI Canvas" \
  --native-ui-dir docs/prelaunch/ios-native-ui-screenshots-2026-07-10 \
  --storekit-dir docs/prelaunch/ios-storekit-review-2026-07-10 \
  --animation-dir docs/prelaunch/ios-animation-review-2026-07-10 \
  --output-dir docs/prelaunch \
  --json

npm run ios:native-ui-capture-pack -- \
  --operator "NG" \
  --device "Pending Xcode 26 iPhone and iPad simulators" \
  --ipad-device "iPad Pro 13-inch (M4)" \
  --backend-url https://qwish.example.com \
  --output-dir docs/prelaunch \
  --json

npm run ios:storekit-review-pack -- \
  --operator "NG" \
  --device "Pending Xcode 26 iPhone and iPad simulators" \
  --backend-url https://qwish.example.com \
  --review-dir docs/prelaunch/ios-storekit-review-2026-07-10 \
  --output-dir docs/prelaunch \
  --json

bash docs/prelaunch/ios-storekit-sandbox-capture-2026-07-10.sh

npm run ios:animation-review-pack -- \
  --operator "NG" \
  --device "Pending Xcode 26 iPhone and iPad simulators" \
  --backend-url https://qwish.example.com \
  --renderer "SwiftUI Canvas" \
  --review-dir docs/prelaunch/ios-animation-review-2026-07-10 \
  --output-dir docs/prelaunch \
  --json

npm run ios:readiness-templates -- \
  --operator "NG" \
  --device "Pending Xcode 26 iPhone and iPad simulators" \
  --backend-url https://qwish.example.com \
  --renderer "SwiftUI Canvas" \
  --output-dir docs/prelaunch \
  --json

npm run ios:native-ui-evidence -- \
  --operator "NG" \
  --device "Pending Xcode 26 iPhone and iPad simulators" \
  --base-url https://qwish.example.com \
  --screenshots-dir docs/prelaunch/ios-native-ui-screenshots-2026-07-10 \
  --operator-checklist docs/prelaunch/ios-native-ui-operator-checklist-2026-07-10.md \
  --report docs/prelaunch/ios-native-ui-evidence-2026-07-10.json \
  --json

npm run ios:storekit-evidence -- \
  --operator "NG" \
  --device "Pending Xcode 26 iPhone and iPad simulators" \
  --backend-url https://qwish.example.com \
  --review-dir docs/prelaunch/ios-storekit-review-2026-07-10 \
  --operator-checklist docs/prelaunch/ios-storekit-operator-checklist-2026-07-10.md \
  --report docs/prelaunch/ios-storekit-evidence-2026-07-10.json \
  --json

npm run ios:animation-evidence -- \
  --operator "NG" \
  --device "Pending Xcode 26 iPhone and iPad simulators" \
  --renderer "SwiftUI Canvas" \
  --review-dir docs/prelaunch/ios-animation-review-2026-07-10 \
  --operator-checklist docs/prelaunch/ios-animation-operator-checklist-2026-07-10.md \
  --report docs/prelaunch/ios-animation-evidence-2026-07-10.json \
  --json
```

## Final iOS Gate Command

```bash
npm run ios:gate -- \
  --native-ui-evidence docs/prelaunch/ios-native-ui-evidence-2026-07-10.json \
  --storekit-evidence docs/prelaunch/ios-storekit-evidence-2026-07-10.json \
  --animation-evidence docs/prelaunch/ios-animation-evidence-2026-07-10.json \
  --app-store-evidence docs/prelaunch/ios-app-store-evidence-2026-06-13.json \
  --report docs/prelaunch/ios-launch-gate-2026-07-10.json \
  --json
```

