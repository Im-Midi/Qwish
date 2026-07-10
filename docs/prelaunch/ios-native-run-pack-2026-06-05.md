# iOS Native Launch Run Pack

Generated at: 2026-06-05T10:02:10.302Z
Status: READY-FOR-IOS-EVIDENCE-RUN
Run pack JSON: docs/prelaunch/ios-native-run-pack-2026-06-05.json

This pack is operator guidance only. It does not satisfy ios:gate, does not replace Xcode/simulator/device screenshots, StoreKit sandbox evidence, or native animation visual review.

## Run Info

- Operator: Codex
- Device/channel: iPhone 15 Pro Simulator / iOS 18
- Backend URL: https://qwish.example.com
- Renderer: SwiftUI Canvas

## Existing Evidence Status

| Evidence | Status | File | Errors |
|---|---|---|---|
| Native UI evidence | BLOCK | docs/prelaunch/ios-native-ui-evidence-2026-06-05.json | xcodebuild project readiness did not pass: Command failed: xcodebuild -version
xcode-select: error: tool 'xcodebuild' requires Xcode, but active developer directory '/Library/Developer/CommandLineTools' is a command line tools instance
; missing simulator/device screenshots: login, home, warehouse, wild, gacha, gacha-single, gacha-ten, shop, shop-membership, shop-coins, shop-starshop, profile; native UI readiness attestation failed: native UI readiness ok must be true; native UI readiness reviewedAt must be an ISO timestamp; native UI readiness checks must be true: nativeSwiftUiConfirmed, noWebViewWrapperConfirmed, safeAreaAndNavigationConfirmed, loginSessionFlowConfirmed, apiBackedDataConfirmed, zodiacWildCaptureRuleVisible, gachaProbabilityDisclosureVisible, shopAppleIapDisclosureVisible, minorPaymentLimitVisible, shopGachaControlsVisible, screenshotsMatchNativeRun; native UI readiness defects must be false: webViewOrBrowserPreview, croppedOrOverflowingLayout, missingCommerceDisclosure, missingZodiacRule, brokenImages, blurredWarehouseSprite, thirdPartyPaymentEntry, deadNavigationOrBackStack |
| StoreKit evidence | BLOCK | docs/prelaunch/ios-storekit-evidence-2026-06-05.json | invalid StoreKit review files: ios-storekit-product-fetch: ok must be true; ios-storekit-membership-purchase: ok must be true; membership purchase JSON must include transactionId or orderId; ios-storekit-coin-pack-purchase: ok must be true; coin pack purchase JSON must include transactionId or orderId; ios-storekit-starshop-purchase: ok must be true; star shop purchase JSON must include transactionId or orderId; ios-storekit-rename-card-purchase: ok must be true; rename card purchase JSON must include transactionId or orderId; ios-storekit-restore-purchase: ok must be true; restore purchase JSON must include restoredProductIds or productIds; ios-storekit-backend-verification: ok must be true; backend verification JSON must include a launch productId; backend verification JSON must include transactionId; backend verification JSON must include orderId; backend verification JSON must include backendVerified=true, verified=true, or receiptVerified=true; backend verification JSON must include fulfilled=true or fulfillment="fulfilled"; StoreKit readiness attestation failed: StoreKit readiness ok must be true; StoreKit readiness reviewedAt must be an ISO timestamp; StoreKit readiness checks must be true: appleIapOnlyConfirmed, noThirdPartyPaymentEntry, productFetchAllLaunchIdsConfirmed, membershipV1V2V3Purchased, coinPackDelivered, starShopSetDelivered, renameCardDelivered, restorePurchaseConfirmed, backendReceiptVerified, appStorePriceSourceConfirmed, minorPaymentLimitsVisible, fulfillmentIdempotencyReviewed; StoreKit readiness defects must be false: thirdPartyPaymentEntry, walletOrTestPaymentEntry, missingMembershipTierPurchase, missingRestoreEvidence, receiptNotVerified, fulfillmentMismatch, duplicateFulfillment, priceSourceMismatch, missingMinorPaymentDisclosure |
| Native animation evidence | BLOCK | docs/prelaunch/ios-animation-evidence-2026-06-05.json | missing visual review files: movement, capture, battle, gacha; visual quality attestation failed: visual quality attestation ok must be true; visual quality reviewedAt must be an ISO timestamp; visual quality checks must be true: nativeRendererConfirmed, zeroGifRuntimeConfirmed, spriteSheetTextureAtlasConfirmed, movementFrameClarityConfirmed, captureTimingReadable, battleLayeringReadable, gachaRevealReadable, controlsRemainVisible, reviewFilesMatchNativeRun; visual quality defects must be false: blurOrOverscaledSprite, blackLineArtifacts, retainedGhosting, frameJitter, gifFallback, webPreviewArtifact |
| SwiftPM smoke evidence | PASS | docs/prelaunch/ios-swiftpm-smoke-2026-06-05.json | - |

## Operator Checklists

| Area | Checklist | Evidence command |
|---|---|---|
| Native UI | docs/prelaunch/ios-native-ui-operator-checklist-2026-06-05.md | npm run ios:native-ui-evidence |
| StoreKit 2 | docs/prelaunch/ios-storekit-operator-checklist-2026-06-05.md | npm run ios:storekit-evidence |
| Native Animation | docs/prelaunch/ios-animation-operator-checklist-2026-06-05.md | npm run ios:animation-evidence |

## Required Artifact Paths

### Native UI

- docs/prelaunch/ios-native-ui-screenshots-2026-06-05/ios-native-ui-login.png — required real screenshot or video
- docs/prelaunch/ios-native-ui-screenshots-2026-06-05/ios-native-ui-home.png — required real screenshot or video
- docs/prelaunch/ios-native-ui-screenshots-2026-06-05/ios-native-ui-warehouse.png — required real screenshot or video
- docs/prelaunch/ios-native-ui-screenshots-2026-06-05/ios-native-ui-wild.png — required real screenshot or video
- docs/prelaunch/ios-native-ui-screenshots-2026-06-05/ios-native-ui-gacha.png — required real screenshot or video
- docs/prelaunch/ios-native-ui-screenshots-2026-06-05/ios-native-ui-gacha-single.png — required real screenshot or video
- docs/prelaunch/ios-native-ui-screenshots-2026-06-05/ios-native-ui-gacha-ten.png — required real screenshot or video
- docs/prelaunch/ios-native-ui-screenshots-2026-06-05/ios-native-ui-shop.png — required real screenshot or video
- docs/prelaunch/ios-native-ui-screenshots-2026-06-05/ios-native-ui-shop-membership.png — required real screenshot or video
- docs/prelaunch/ios-native-ui-screenshots-2026-06-05/ios-native-ui-shop-coins.png — required real screenshot or video
- docs/prelaunch/ios-native-ui-screenshots-2026-06-05/ios-native-ui-shop-starshop.png — required real screenshot or video
- docs/prelaunch/ios-native-ui-screenshots-2026-06-05/ios-native-ui-profile.png — required real screenshot or video
- docs/prelaunch/ios-native-ui-screenshots-2026-06-05/ios-native-ui-launch-readiness.json — required structured readiness JSON

### StoreKit 2

- docs/prelaunch/ios-storekit-review-2026-06-05/ios-storekit-product-fetch{.png,.jpg,.jpeg,.mp4,.mov} — required real screenshot or video
- docs/prelaunch/ios-storekit-review-2026-06-05/ios-storekit-membership-purchase{.png,.jpg,.jpeg,.mp4,.mov} — required real screenshot or video
- docs/prelaunch/ios-storekit-review-2026-06-05/ios-storekit-coin-pack-purchase{.png,.jpg,.jpeg,.mp4,.mov} — required real screenshot or video
- docs/prelaunch/ios-storekit-review-2026-06-05/ios-storekit-starshop-purchase{.png,.jpg,.jpeg,.mp4,.mov} — required real screenshot or video
- docs/prelaunch/ios-storekit-review-2026-06-05/ios-storekit-rename-card-purchase{.png,.jpg,.jpeg,.mp4,.mov} — required real screenshot or video
- docs/prelaunch/ios-storekit-review-2026-06-05/ios-storekit-restore-purchase{.png,.jpg,.jpeg,.mp4,.mov} — required real screenshot or video
- docs/prelaunch/ios-storekit-review-2026-06-05/ios-storekit-backend-verification{.png,.jpg,.jpeg,.mp4,.mov} — required real screenshot or video
- docs/prelaunch/ios-storekit-review-2026-06-05/ios-storekit-launch-readiness.json — required structured readiness JSON

### Native Animation

- docs/prelaunch/ios-animation-review-2026-06-05/ios-animation-movement{.png,.jpg,.jpeg,.mp4,.mov} — required real screenshot or video
- docs/prelaunch/ios-animation-review-2026-06-05/ios-animation-capture{.png,.jpg,.jpeg,.mp4,.mov} — required real screenshot or video
- docs/prelaunch/ios-animation-review-2026-06-05/ios-animation-battle{.png,.jpg,.jpeg,.mp4,.mov} — required real screenshot or video
- docs/prelaunch/ios-animation-review-2026-06-05/ios-animation-gacha{.png,.jpg,.jpeg,.mp4,.mov} — required real screenshot or video
- docs/prelaunch/ios-animation-review-2026-06-05/ios-animation-visual-quality.json — required structured readiness JSON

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

## Evidence Commands

```bash
npm run ios:native-review-board -- \
  --operator "Codex" \
  --device "iPhone 15 Pro Simulator / iOS 18" \
  --backend-url https://qwish.example.com \
  --renderer "SwiftUI Canvas" \
  --native-ui-dir docs/prelaunch/ios-native-ui-screenshots-2026-06-05 \
  --storekit-dir docs/prelaunch/ios-storekit-review-2026-06-05 \
  --animation-dir docs/prelaunch/ios-animation-review-2026-06-05 \
  --output-dir docs/prelaunch \
  --json

npm run ios:native-ui-capture-pack -- \
  --operator "Codex" \
  --device "iPhone 15 Pro Simulator / iOS 18" \
  --backend-url https://qwish.example.com \
  --output-dir docs/prelaunch \
  --json

npm run ios:storekit-review-pack -- \
  --operator "Codex" \
  --device "iPhone 15 Pro Simulator / iOS 18" \
  --backend-url https://qwish.example.com \
  --review-dir docs/prelaunch/ios-storekit-review-2026-06-05 \
  --output-dir docs/prelaunch \
  --json

bash docs/prelaunch/ios-storekit-sandbox-capture-2026-06-05.sh

npm run ios:animation-review-pack -- \
  --operator "Codex" \
  --device "iPhone 15 Pro Simulator / iOS 18" \
  --backend-url https://qwish.example.com \
  --renderer "SwiftUI Canvas" \
  --review-dir docs/prelaunch/ios-animation-review-2026-06-05 \
  --output-dir docs/prelaunch \
  --json

npm run ios:readiness-templates -- \
  --operator "Codex" \
  --device "iPhone 15 Pro Simulator / iOS 18" \
  --backend-url https://qwish.example.com \
  --renderer "SwiftUI Canvas" \
  --output-dir docs/prelaunch \
  --json

npm run ios:native-ui-evidence -- \
  --operator "Codex" \
  --device "iPhone 15 Pro Simulator / iOS 18" \
  --base-url https://qwish.example.com \
  --screenshots-dir docs/prelaunch/ios-native-ui-screenshots-2026-06-05 \
  --operator-checklist docs/prelaunch/ios-native-ui-operator-checklist-2026-06-05.md \
  --report docs/prelaunch/ios-native-ui-evidence-2026-06-05.json \
  --json

npm run ios:storekit-evidence -- \
  --operator "Codex" \
  --device "iPhone 15 Pro Simulator / iOS 18" \
  --backend-url https://qwish.example.com \
  --review-dir docs/prelaunch/ios-storekit-review-2026-06-05 \
  --operator-checklist docs/prelaunch/ios-storekit-operator-checklist-2026-06-05.md \
  --report docs/prelaunch/ios-storekit-evidence-2026-06-05.json \
  --json

npm run ios:animation-evidence -- \
  --operator "Codex" \
  --device "iPhone 15 Pro Simulator / iOS 18" \
  --renderer "SwiftUI Canvas" \
  --review-dir docs/prelaunch/ios-animation-review-2026-06-05 \
  --operator-checklist docs/prelaunch/ios-animation-operator-checklist-2026-06-05.md \
  --report docs/prelaunch/ios-animation-evidence-2026-06-05.json \
  --json
```

## Final iOS Gate Command

```bash
npm run ios:gate -- \
  --native-ui-evidence docs/prelaunch/ios-native-ui-evidence-2026-06-05.json \
  --storekit-evidence docs/prelaunch/ios-storekit-evidence-2026-06-05.json \
  --animation-evidence docs/prelaunch/ios-animation-evidence-2026-06-05.json \
  --app-store-evidence docs/prelaunch/ios-app-store-evidence-2026-06-05.json \
  --report docs/prelaunch/ios-launch-gate-2026-06-05.json \
  --json
```

