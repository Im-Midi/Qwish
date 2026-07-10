# Qwish iOS Native Evidence Pack

Generated at: 2026-07-10T01:43:55.816Z
Status: NO-GO
Gate report: docs/prelaunch/ios-launch-gate-2026-07-10.json
Evidence pack: docs/prelaunch/ios-evidence-pack-2026-07-10.md

Formal iOS launch must be native. WebView / Capacitor packages are allowed only for temporary QA previews and cannot satisfy this pack.

Summary: 11/15 gates passed, 4 blockers.

## Supporting Native Compile Evidence

This section proves native Swift Package compile/runtime smoke only. It does not satisfy Xcode simulator/device screenshots, StoreKit sandbox purchase reviews, or native animation visual review files.

| Evidence | Status | File | Details |
|---|---|---|---|
| SwiftPM smoke | PASS | docs/prelaunch/ios-swiftpm-smoke-2026-07-10.json | QwishCoreSmoke:pass, QwishUISmoke:pass, QwishAppSmoke:pass, QwishAnimationSmoke:pass, nativeDeliveryAudit:pass, wrapperMatches:0 |

## Gate Results

| Gate | Checklist | Status | Evidence | Summary |
|---|---:|---|---|---|
| ios-native-policy | 1, 2, 3 | PASS | docs/ADR-IOS-NATIVE-APP-2026-06-04.md | Accepted ADR and iOS checklist reject the WebView wrapper path. |
| ios-swift-core | 4, 5, 6 | PASS | ios-native/Package.swift | Swift Package core exists with Bearer auth and Keychain token storage. |
| ios-no-webview-wrapper-source | 7 | PASS | ios-native | ios-native source and project manifests have no WebView wrapper markers. |
| ios-swiftui-source | 8, 10, 11 | PASS | ios-native/Sources/QwishUI/QwishNativeScreens.swift | SwiftUI native screen and capture target source exists for the core iOS app shell. |
| ios-swiftui-app-entry-source | 4, 8, 10, 11 | PASS | ios-native/Sources/QwishApp/QwishApp.swift | SwiftUI @main app entry source exists for the native iOS app target. |
| ios-xcode-project-source | 4, 8 | PASS | ios-native/QwishNative.xcodeproj/project.pbxproj | Xcode iOS application project source exists for the native SwiftUI app target. |
| ios-native-session-source | 9, 10, 11 | PASS | ios-native/Sources/QwishUI/QwishSessionViewModel.swift | SwiftUI session source wires login/register/current-user/logout through QwishAuthService. |
| ios-native-game-data-source | 8, 9, 10, 11, 12 | PASS | ios-native/Sources/QwishCore/QwishGameService.swift | SwiftUI native screens have game API service/view-model data flow source. |
| ios-storekit-source | 13, 14, 15, 16 | PASS | ios-native/Sources/QwishCore/QwishStoreKitService.swift | StoreKit 2 product/purchase/restore/backend verification source exists. |
| ios-native-animation-source | 17, 18, 19 | PASS | ios-native/Sources/QwishAnimation/QwishSpriteSheetAnimation.swift | Native SwiftUI Canvas sprite-sheet animation source exists and is smoke-tested. |
| ios-account-deletion-source | 21, 24, 25 | PASS | server/routes/routes-account.mjs | In-app account deletion request/cancel source exists for iOS review. |
| ios-native-ui | 8, 9, 10, 11, 12 | BLOCK | docs/prelaunch/ios-native-ui-evidence-2026-07-10.json | SwiftUI native screen evidence is incomplete. |
| ios-storekit | 13, 14, 15, 16 | BLOCK | docs/prelaunch/ios-storekit-evidence-2026-07-10.json | StoreKit 2 sandbox purchase evidence is incomplete. |
| ios-native-animation | 17, 18, 19 | BLOCK | docs/prelaunch/ios-animation-evidence-2026-07-10.json | native animation evidence is incomplete. |
| ios-app-store-assets | 20, 21, 22, 23, 24, 25 | BLOCK | docs/prelaunch/ios-app-store-evidence-2026-07-10.json | App Store submission asset evidence is incomplete. |

## Missing Native Evidence

### ios-native-ui

Checklist: 8, 9, 10, 11, 12
Reason: SwiftUI native screen evidence is incomplete.

Evidence errors:
- xcodebuild project readiness did not pass: Command failed: xcodebuild -version
xcode-select: error: tool 'xcodebuild' requires Xcode, but active developer directory '/Library/Developer/CommandLineTools' is a command line tools instance

- missing simulator/device screenshots: ios-native-ui-login.png, ios-native-ui-home.png, ios-native-ui-warehouse.png, ios-native-ui-wild.png, ios-native-ui-gacha.png, ios-native-ui-gacha-single.png, ios-native-ui-gacha-ten.png, ios-native-ui-shop.png, ios-native-ui-shop-membership.png, ios-native-ui-shop-coins.png, ios-native-ui-shop-starshop.png, ios-native-ui-profile.png, ios-native-ui-ipad-home.png, ios-native-ui-ipad-gacha.png, ios-native-ui-ipad-shop.png
- native UI readiness attestation failed: native UI readiness ok must be true; native UI readiness device must match --device iPhone simulator pending Xcode 26; native UI readiness reviewedAt must be an ISO timestamp; native UI readiness nativeRun metadata invalid: nativeRun.nativeRunSessionId must be a real stable id; nativeRun.device must match --device iPhone simulator pending Xcode 26; nativeRun.appBuild must identify the reviewed native build; nativeRun.appCommit must be a git commit hash; nativeRun.startedAt must be an ISO timestamp; nativeRun.completedAt must be an ISO timestamp; nativeRun.sameNativeRunConfirmed must be true; nativeRun.allScreenshotsFromSameRunConfirmed must be true; native UI readiness checks must be true: nativeSwiftUiConfirmed, noWebViewWrapperConfirmed, safeAreaAndNavigationConfirmed, loginSessionFlowConfirmed, apiBackedDataConfirmed, zodiacWildCaptureRuleVisible, gachaProbabilityDisclosureVisible, shopAppleIapDisclosureVisible, minorPaymentLimitVisible, shopGachaControlsVisible, ipadRegularSidebarConfirmed, screenshotsMatchNativeRun; native UI readiness defects must be false: webViewOrBrowserPreview, croppedOrOverflowingLayout, missingCommerceDisclosure, missingZodiacRule, brokenImages, blurredWarehouseSprite, thirdPartyPaymentEntry, ipadPhoneScaledLayout, deadNavigationOrBackStack; native UI readiness screenReviews invalid: login screenReview.reviewed must be true; login screenshot sha256 is unavailable for screenReview binding; login screenReview.operatorNote must describe the native UI observation; home screenReview.reviewed must be true; home screenshot sha256 is unavailable for screenReview binding; home screenReview.operatorNote must describe the native UI observation; warehouse screenReview.reviewed must be true; warehouse screenshot sha256 is unavailable for screenReview binding; warehouse screenReview.operatorNote must describe the native UI observation; wild screenReview.reviewed must be true; wild screenshot sha256 is unavailable for screenReview binding; wild screenReview.operatorNote must describe the native UI observation; gacha screenReview.reviewed must be true; gacha screenshot sha256 is unavailable for screenReview binding; gacha screenReview.operatorNote must describe the native UI observation; gacha-single screenReview.reviewed must be true; gacha-single screenshot sha256 is unavailable for screenReview binding; gacha-single screenReview.operatorNote must describe the native UI observation; gacha-ten screenReview.reviewed must be true; gacha-ten screenshot sha256 is unavailable for screenReview binding; gacha-ten screenReview.operatorNote must describe the native UI observation; shop screenReview.reviewed must be true; shop screenshot sha256 is unavailable for screenReview binding; shop screenReview.operatorNote must describe the native UI observation; shop-membership screenReview.reviewed must be true; shop-membership screenshot sha256 is unavailable for screenReview binding; shop-membership screenReview.operatorNote must describe the native UI observation; shop-coins screenReview.reviewed must be true; shop-coins screenshot sha256 is unavailable for screenReview binding; shop-coins screenReview.operatorNote must describe the native UI observation; shop-starshop screenReview.reviewed must be true; shop-starshop screenshot sha256 is unavailable for screenReview binding; shop-starshop screenReview.operatorNote must describe the native UI observation; profile screenReview.reviewed must be true; profile screenshot sha256 is unavailable for screenReview binding; profile screenReview.operatorNote must describe the native UI observation; native UI readiness ipadScreenReviews invalid: home ipadScreenReview.reviewed must be true; home iPad screenshot sha256 is unavailable for ipadScreenReview binding; home ipadScreenReview.operatorNote must describe the iPad regular UI observation; gacha ipadScreenReview.reviewed must be true; gacha iPad screenshot sha256 is unavailable for ipadScreenReview binding; gacha ipadScreenReview.operatorNote must describe the iPad regular UI observation; shop ipadScreenReview.reviewed must be true; shop iPad screenshot sha256 is unavailable for ipadScreenReview binding; shop ipadScreenReview.operatorNote must describe the iPad regular UI observation

SwiftUI Native UI Evidence:

- Only create this after an Xcode native app, not a WebView shell, has run on simulator or device.
- xcodebuild -version and xcodebuild -list must run through a full Xcode developer directory, not only Command Line Tools.
- Screens must be SwiftUI/UIKit screens with real API data flow for the listed core routes and the required gacha/shop segmented states.
- The readiness JSON must reject browser previews, cropped MacBook layouts, broken images, blurred warehouse sprites, and missing zodiac / commerce disclosure text.

Evidence command:

```bash
npm run ios:native-ui-evidence -- \
  --operator "NG" \
  --device "iPhone simulator/device name" \
  --base-url https://qwish.example.com \
  --screenshots-dir docs/prelaunch/ios-native-ui-screenshots-YYYY-MM-DD \
  --operator-checklist docs/prelaunch/ios-native-ui-operator-checklist-YYYY-MM-DD.md \
  --report docs/prelaunch/ios-native-ui-evidence-YYYY-MM-DD.json \
  --json
```

Evidence file: docs/prelaunch/ios-native-ui-evidence-YYYY-MM-DD.json

```json
{
  "ok": true,
  "noWebViewWrapper": true,
  "xcodeProject": {
    "ok": true,
    "schemes": [
      "Qwish"
    ]
  },
  "screens": {
    "login": true,
    "home": true,
    "warehouse": true,
    "wild": true,
    "gacha": true,
    "gacha-single": true,
    "gacha-ten": true,
    "shop": true,
    "shop-membership": true,
    "shop-coins": true,
    "shop-starshop": true,
    "profile": true
  },
  "nativeUiReadiness": {
    "ok": true,
    "reviewer": "NG",
    "device": "iPhone simulator/device name",
    "baseUrl": "https://qwish.example.com",
    "reviewedAt": "YYYY-MM-DDTHH:mm:ss.sssZ",
    "file": "docs/prelaunch/ios-native-ui-screenshots-YYYY-MM-DD/ios-native-ui-launch-readiness.json",
    "screenshots": {
      "login": "ios-native-ui-login.png",
      "home": "ios-native-ui-home.png",
      "warehouse": "ios-native-ui-warehouse.png",
      "wild": "ios-native-ui-wild.png",
      "gacha": "ios-native-ui-gacha.png",
      "gacha-single": "ios-native-ui-gacha-single.png",
      "gacha-ten": "ios-native-ui-gacha-ten.png",
      "shop": "ios-native-ui-shop.png",
      "shop-membership": "ios-native-ui-shop-membership.png",
      "shop-coins": "ios-native-ui-shop-coins.png",
      "shop-starshop": "ios-native-ui-shop-starshop.png",
      "profile": "ios-native-ui-profile.png"
    },
    "checks": {
      "nativeSwiftUiConfirmed": true,
      "noWebViewWrapperConfirmed": true,
      "safeAreaAndNavigationConfirmed": true,
      "loginSessionFlowConfirmed": true,
      "apiBackedDataConfirmed": true,
      "zodiacWildCaptureRuleVisible": true,
      "gachaProbabilityDisclosureVisible": true,
      "shopAppleIapDisclosureVisible": true,
      "minorPaymentLimitVisible": true,
      "shopGachaControlsVisible": true,
      "screenshotsMatchNativeRun": true
    },
    "defects": {
      "webViewOrBrowserPreview": false,
      "croppedOrOverflowingLayout": false,
      "missingCommerceDisclosure": false,
      "missingZodiacRule": false,
      "brokenImages": false,
      "blurredWarehouseSprite": false,
      "thirdPartyPaymentEntry": false,
      "deadNavigationOrBackStack": false
    }
  }
}
```

### ios-storekit

Checklist: 13, 14, 15, 16
Reason: StoreKit 2 sandbox purchase evidence is incomplete.

Evidence errors:
- invalid StoreKit review files: ios-storekit-product-fetch: ok must be true; ios-storekit-membership-purchase: ok must be true; membership purchase JSON must include transactionId, originalTransactionId, or orderId; com.qwish.membership.v1 fulfillment must be fulfilled or delivered; com.qwish.membership.v1 idempotencyReviewed or idempotent must be true; com.qwish.membership.v1 fulfillment proof missing transactionId; com.qwish.membership.v1 fulfillment proof missing originalTransactionId; com.qwish.membership.v1 fulfillment proof missing orderId; com.qwish.membership.v1 fulfillment proof missing membershipExpiresAt; com.qwish.membership.v1 fulfillment proof missing signedTransactionInfoCaptured; com.qwish.membership.v2 fulfillment must be fulfilled or delivered; com.qwish.membership.v2 idempotencyReviewed or idempotent must be true; com.qwish.membership.v2 fulfillment proof missing transactionId; com.qwish.membership.v2 fulfillment proof missing originalTransactionId; com.qwish.membership.v2 fulfillment proof missing orderId; com.qwish.membership.v2 fulfillment proof missing membershipExpiresAt; com.qwish.membership.v2 fulfillment proof missing signedTransactionInfoCaptured; com.qwish.membership.v3 fulfillment must be fulfilled or delivered; com.qwish.membership.v3 idempotencyReviewed or idempotent must be true; com.qwish.membership.v3 fulfillment proof missing transactionId; com.qwish.membership.v3 fulfillment proof missing originalTransactionId; com.qwish.membership.v3 fulfillment proof missing orderId; com.qwish.membership.v3 fulfillment proof missing membershipExpiresAt; com.qwish.membership.v3 fulfillment proof missing signedTransactionInfoCaptured; ios-storekit-coin-pack-purchase: ok must be true; coin pack purchase JSON must include transactionId, originalTransactionId, or orderId; com.qwish.coin_pack.100 fulfillment must be fulfilled or delivered; com.qwish.coin_pack.100 idempotencyReviewed or idempotent must be true; com.qwish.coin_pack.100 fulfillment proof missing transactionId; com.qwish.coin_pack.100 fulfillment proof missing originalTransactionId; com.qwish.coin_pack.100 fulfillment proof missing orderId; com.qwish.coin_pack.100 fulfillment proof missing balanceAfter; com.qwish.coin_pack.100 fulfillment proof missing signedTransactionInfoCaptured; ios-storekit-starshop-purchase: ok must be true; star shop purchase JSON must include transactionId, originalTransactionId, or orderId; com.qwish.starshop.set.common fulfillment must be fulfilled or delivered; com.qwish.starshop.set.common idempotencyReviewed or idempotent must be true; com.qwish.starshop.set.common fulfillment proof missing transactionId; com.qwish.starshop.set.common fulfillment proof missing originalTransactionId; com.qwish.starshop.set.common fulfillment proof missing orderId; com.qwish.starshop.set.common fulfillment proof missing inventoryItemIds; com.qwish.starshop.set.common fulfillment proof missing signedTransactionInfoCaptured; ios-storekit-rename-card-purchase: ok must be true; rename card purchase JSON must include transactionId, originalTransactionId, or orderId; com.qwish.item.rename_card fulfillment must be fulfilled or delivered; com.qwish.item.rename_card idempotencyReviewed or idempotent must be true; com.qwish.item.rename_card fulfillment proof missing transactionId; com.qwish.item.rename_card fulfillment proof missing originalTransactionId; com.qwish.item.rename_card fulfillment proof missing orderId; com.qwish.item.rename_card fulfillment proof missing signedTransactionInfoCaptured; ios-storekit-restore-purchase: ok must be true; restore purchase JSON must include restoredProductIds or productIds; ios-storekit-backend-verification: ok must be true; backend verification JSON must include a launch productId; backend verification JSON must include transactionId; backend verification JSON must include originalTransactionId; backend verification JSON must include orderId; backend verification JSON must confirm signedTransactionInfo was submitted; backend verification JSON must confirm productIdMatched=true; backend verification JSON must confirm transactionIdMatched=true; backend verification JSON must confirm originalTransactionIdMatched=true; backend verification JSON must include backendVerified=true, verified=true, or legacy receiptVerified=true; backend verification JSON must include signedTransactionVerified=true; backend verification JSON must include appAccountTokenMatched=true; backend verification JSON must include nativeBearerOwnerMatched=true; backend verification JSON must include serverNotificationsV2Reviewed=true; backend verification JSON must include fulfilled=true or fulfillment="fulfilled"; backend verification JSON must include idempotencyReviewed=true, idempotent=true, alreadyPaid=true, or duplicate=true
- StoreKit readiness attestation failed: StoreKit readiness ok must be true; StoreKit readiness device must match --device iPhone simulator pending Xcode 26; StoreKit readiness reviewedAt must be an ISO timestamp; StoreKit readiness storekitRun metadata invalid: storekitRun.storekitRunSessionId must be a real stable id with at least 8 characters; storekitRun.device must match --device iPhone simulator pending Xcode 26; storekitRun.sandboxAccount must identify the sandbox/TestFlight account used for the run; storekitRun.storekitEnvironment must be one of: local-storekit, sandbox, testflight-sandbox; storekitRun.appBuild must identify the reviewed native build; storekitRun.appCommit must be a real git commit hash for the reviewed native build; storekitRun.backendRunId must identify the backend deployment/run/log set used for verification; storekitRun.startedAt must be an ISO timestamp; storekitRun.completedAt must be an ISO timestamp; storekitRun.sameStoreKitRunConfirmed must be true; storekitRun.allTransactionsFromSameAccount must be true; StoreKit readiness fileReviews invalid: productFetch fileReview.reviewed must be true; productFetch fileReview.sha256 must match; productFetch fileReview.operatorNote must describe the StoreKit observation; membershipPurchase fileReview.reviewed must be true; membershipPurchase fileReview.sha256 must match; membershipPurchase fileReview.operatorNote must describe the StoreKit observation; coinPackPurchase fileReview.reviewed must be true; coinPackPurchase fileReview.sha256 must match; coinPackPurchase fileReview.operatorNote must describe the StoreKit observation; starShopPurchase fileReview.reviewed must be true; starShopPurchase fileReview.sha256 must match; starShopPurchase fileReview.operatorNote must describe the StoreKit observation; renameCardPurchase fileReview.reviewed must be true; renameCardPurchase fileReview.sha256 must match; renameCardPurchase fileReview.operatorNote must describe the StoreKit observation; restorePurchase fileReview.reviewed must be true; restorePurchase fileReview.sha256 must match; restorePurchase fileReview.operatorNote must describe the StoreKit observation; backendVerification fileReview.reviewed must be true; backendVerification fileReview.sha256 must match; backendVerification fileReview.operatorNote must describe the StoreKit observation; StoreKit readiness checks must be true: appleIapOnlyConfirmed, noThirdPartyPaymentEntry, productFetchAllLaunchIdsConfirmed, membershipV1V2V3Purchased, coinPackDelivered, starShopSetDelivered, renameCardDelivered, restorePurchaseConfirmed, backendReceiptVerified, appStorePriceSourceConfirmed, minorPaymentLimitsVisible, fulfillmentIdempotencyReviewed; StoreKit readiness defects must be false: thirdPartyPaymentEntry, walletOrTestPaymentEntry, missingMembershipTierPurchase, missingRestoreEvidence, receiptNotVerified, fulfillmentMismatch, duplicateFulfillment, priceSourceMismatch, missingMinorPaymentDisclosure

StoreKit 2 Sandbox Purchase Evidence:

- Only create this after StoreKit 2 product fetch, sandbox purchase, restore, and backend Apple IAP verification pass.
- The product IDs must match the native ADR and App Store Connect configuration.
- The product IDs must also match ios-native/StoreKit/QwishStoreKitProductCatalog.json and ios-native/StoreKit/QwishLaunchLocalStoreKit.json.
- Membership sandbox evidence must include all three launch tiers: v1, v2, and v3.
- The readiness JSON must confirm Apple-IAP-only payment, App Store price source, restore, backend signed JWS/appAccountToken verification, Notifications V2, idempotent fulfillment, and minor-payment disclosures.

Evidence command:

```bash
npm run ios:storekit-evidence -- \
  --operator "NG" \
  --device "iPhone simulator/device/TestFlight sandbox" \
  --backend-url https://qwish.example.com \
  --review-dir docs/prelaunch/ios-storekit-review-YYYY-MM-DD \
  --operator-checklist docs/prelaunch/ios-storekit-operator-checklist-YYYY-MM-DD.md \
  --report docs/prelaunch/ios-storekit-evidence-YYYY-MM-DD.json \
  --json
```

Evidence file: docs/prelaunch/ios-storekit-evidence-YYYY-MM-DD.json

```json
{
  "ok": true,
  "storeKit2": true,
  "sandboxPurchase": true,
  "restorePurchase": true,
  "backendVerified": true,
  "productIds": [
    "com.qwish.membership.v1",
    "com.qwish.membership.v2",
    "com.qwish.membership.v3",
    "com.qwish.coin_pack.100",
    "com.qwish.starshop.set.common",
    "com.qwish.item.rename_card"
  ],
  "reviewed": {
    "productFetch": true,
    "membershipPurchase": true,
    "coinPackPurchase": true,
    "starShopPurchase": true,
    "renameCardPurchase": true,
    "restorePurchase": true,
    "backendVerification": true
  },
  "source": {
    "productCatalog": {
      "ok": true
    },
    "localStoreKitConfig": {
      "ok": true
    }
  },
  "storeKitReadiness": {
    "ok": true,
    "reviewer": "NG",
    "device": "iPhone simulator/device/TestFlight sandbox",
    "backendUrl": "https://qwish.example.com",
    "reviewedAt": "YYYY-MM-DDTHH:mm:ss.sssZ",
    "file": "docs/prelaunch/ios-storekit-review-YYYY-MM-DD/ios-storekit-launch-readiness.json",
    "productIds": [
      "com.qwish.membership.v1",
      "com.qwish.membership.v2",
      "com.qwish.membership.v3",
      "com.qwish.coin_pack.100",
      "com.qwish.starshop.set.common",
      "com.qwish.item.rename_card"
    ],
    "reviewedFiles": {
      "productFetch": "ios-storekit-product-fetch",
      "membershipPurchase": "ios-storekit-membership-purchase",
      "coinPackPurchase": "ios-storekit-coin-pack-purchase",
      "starShopPurchase": "ios-storekit-starshop-purchase",
      "renameCardPurchase": "ios-storekit-rename-card-purchase",
      "restorePurchase": "ios-storekit-restore-purchase",
      "backendVerification": "ios-storekit-backend-verification"
    },
    "fileReviews": {
      "productFetch": {
        "reviewed": true,
        "sha256": "<sha256 of ios-storekit-product-fetch review file>",
        "operatorNote": "Product fetch material reviewed against StoreKit launch requirements."
      },
      "membershipPurchase": {
        "reviewed": true,
        "sha256": "<sha256 of ios-storekit-membership-purchase review file>",
        "operatorNote": "Membership purchase material reviewed against StoreKit launch requirements."
      },
      "coinPackPurchase": {
        "reviewed": true,
        "sha256": "<sha256 of ios-storekit-coin-pack-purchase review file>",
        "operatorNote": "Coin pack purchase material reviewed against StoreKit launch requirements."
      },
      "starShopPurchase": {
        "reviewed": true,
        "sha256": "<sha256 of ios-storekit-starshop-purchase review file>",
        "operatorNote": "Star shop purchase material reviewed against StoreKit launch requirements."
      },
      "renameCardPurchase": {
        "reviewed": true,
        "sha256": "<sha256 of ios-storekit-rename-card-purchase review file>",
        "operatorNote": "Rename card purchase material reviewed against StoreKit launch requirements."
      },
      "restorePurchase": {
        "reviewed": true,
        "sha256": "<sha256 of ios-storekit-restore-purchase review file>",
        "operatorNote": "Restore purchase material reviewed against StoreKit launch requirements."
      },
      "backendVerification": {
        "reviewed": true,
        "sha256": "<sha256 of ios-storekit-backend-verification review file>",
        "operatorNote": "Backend verification material reviewed against StoreKit launch requirements."
      }
    },
    "checks": {
      "appleIapOnlyConfirmed": true,
      "noThirdPartyPaymentEntry": true,
      "productFetchAllLaunchIdsConfirmed": true,
      "membershipV1V2V3Purchased": true,
      "coinPackDelivered": true,
      "starShopSetDelivered": true,
      "renameCardDelivered": true,
      "restorePurchaseConfirmed": true,
      "backendReceiptVerified": true,
      "appStorePriceSourceConfirmed": true,
      "minorPaymentLimitsVisible": true,
      "fulfillmentIdempotencyReviewed": true
    },
    "defects": {
      "thirdPartyPaymentEntry": false,
      "walletOrTestPaymentEntry": false,
      "missingMembershipTierPurchase": false,
      "missingRestoreEvidence": false,
      "receiptNotVerified": false,
      "fulfillmentMismatch": false,
      "duplicateFulfillment": false,
      "priceSourceMismatch": false,
      "missingMinorPaymentDisclosure": false
    }
  }
}
```

### ios-native-animation

Checklist: 17, 18, 19
Reason: native animation evidence is incomplete.

Evidence errors:
- missing visual review files: movement, capture, battle, gacha
- visual quality attestation failed: visual quality attestation ok must be true; visual quality reviewedAt must be an ISO timestamp; visual quality capture metadata invalid: capture.nativeRunSessionId must be a real stable id with at least 8 characters; capture.device must match --device iPhone simulator pending Xcode 26; capture.appBuild must identify the reviewed native build; capture.appCommit must be the git commit hash of the reviewed native build; capture.screenScale must be a number from 2 to 4; capture.startedAt must be an ISO timestamp; capture.completedAt must be an ISO timestamp; capture.sameNativeRunConfirmed must be true; capture.reducedMotionFallbackReviewed must be true; visual quality fileReviews invalid: movement fileReview.reviewed must be true; movement review file sha256 is unavailable for fileReview binding; movement fileReview.operatorNote must describe the native animation observation; capture fileReview.reviewed must be true; capture review file sha256 is unavailable for fileReview binding; capture fileReview.operatorNote must describe the native animation observation; battle fileReview.reviewed must be true; battle review file sha256 is unavailable for fileReview binding; battle fileReview.operatorNote must describe the native animation observation; gacha fileReview.reviewed must be true; gacha review file sha256 is unavailable for fileReview binding; gacha fileReview.operatorNote must describe the native animation observation; visual quality checks must be true: nativeRendererConfirmed, zeroGifRuntimeConfirmed, spriteSheetTextureAtlasConfirmed, movementFrameClarityConfirmed, captureTimingReadable, battleLayeringReadable, gachaRevealReadable, controlsRemainVisible, reviewFilesMatchNativeRun; visual quality defects must be false: blurOrOverscaledSprite, blackLineArtifacts, retainedGhosting, frameJitter, gifFallback, webPreviewArtifact

Native Sprite Sheet Animation Evidence:

- Only create this after movement, capture, battle, and gacha animation reviews pass on iOS.
- The review files must match ios-native/Animation/QwishAnimationReviewManifest.json.
- The iOS bundle must contain no GIF runtime assets.
- Use the native SwiftUI Canvas sprite-sheet path for launch review unless a later ADR explicitly switches to SpriteKit or Metal.
- The visual quality attestation must reject WebP/GIF ghosting, black-line artifacts, overscaled warehouse sprites, jitter, and web-preview artifacts.

Evidence command:

```bash
npm run ios:animation-evidence -- \
  --operator "NG" \
  --device "iPhone simulator/device name" \
  --renderer "SwiftUI Canvas" \
  --review-dir docs/prelaunch/ios-animation-review-YYYY-MM-DD \
  --operator-checklist docs/prelaunch/ios-animation-operator-checklist-YYYY-MM-DD.md \
  --report docs/prelaunch/ios-animation-evidence-YYYY-MM-DD.json \
  --json
```

Evidence file: docs/prelaunch/ios-animation-evidence-YYYY-MM-DD.json

```json
{
  "ok": true,
  "renderer": "SwiftUI Canvas",
  "reviewManifest": {
    "ok": true,
    "renderer": "SwiftUI Canvas",
    "visualQualityAttestationFile": "ios-animation-visual-quality.json"
  },
  "spriteSheet": true,
  "noGifInBundle": true,
  "reviewed": {
    "movement": true,
    "capture": true,
    "battle": true,
    "gacha": true
  },
  "visualQuality": {
    "ok": true,
    "reviewer": "NG",
    "device": "iPhone simulator/device name",
    "file": "docs/prelaunch/ios-animation-review-YYYY-MM-DD/ios-animation-visual-quality.json",
    "renderer": "SwiftUI Canvas",
    "reviewedAt": "YYYY-MM-DDTHH:mm:ss.sssZ",
    "reviewedFiles": {
      "movement": "ios-animation-movement",
      "capture": "ios-animation-capture",
      "battle": "ios-animation-battle",
      "gacha": "ios-animation-gacha"
    },
    "fileReviews": {
      "movement": {
        "reviewed": true,
        "sha256": "<sha256 of ios-animation-movement media>",
        "operatorNote": "movement native animation media reviewed for launch visual quality."
      },
      "capture": {
        "reviewed": true,
        "sha256": "<sha256 of ios-animation-capture media>",
        "operatorNote": "capture native animation media reviewed for launch visual quality."
      },
      "battle": {
        "reviewed": true,
        "sha256": "<sha256 of ios-animation-battle media>",
        "operatorNote": "battle native animation media reviewed for launch visual quality."
      },
      "gacha": {
        "reviewed": true,
        "sha256": "<sha256 of ios-animation-gacha media>",
        "operatorNote": "gacha native animation media reviewed for launch visual quality."
      }
    },
    "checks": {
      "nativeRendererConfirmed": true,
      "zeroGifRuntimeConfirmed": true,
      "spriteSheetTextureAtlasConfirmed": true,
      "movementFrameClarityConfirmed": true,
      "captureTimingReadable": true,
      "battleLayeringReadable": true,
      "gachaRevealReadable": true,
      "controlsRemainVisible": true,
      "reviewFilesMatchNativeRun": true
    },
    "defects": {
      "blurOrOverscaledSprite": false,
      "blackLineArtifacts": false,
      "retainedGhosting": false,
      "frameJitter": false,
      "gifFallback": false,
      "webPreviewArtifact": false
    }
  }
}
```

### ios-app-store-assets

Checklist: 20, 21, 22, 23, 24, 25
Reason: App Store submission asset evidence is incomplete.

Missing flags:
- screenshots
- ipadScreenshots
- reviewNotes

Evidence errors:
- 5 generated 1290x2796 screenshot PNGs are missing
- 5 generated 2064x2752 iPad screenshot PNGs are missing
- private/local/reserved reviewer backend hosts are not App Store review evidence
- Review Notes evidence is incomplete
- App Store submission readiness is incomplete: submission readiness ok must be true; submission readiness template must be filled by a human; submission readiness reviewedAt must be an ISO timestamp; submissionRun.submissionRunSessionId must be a real stable id; submissionRun.backendUrl must match the reviewer backend URL and be final public HTTPS; submissionRun.appBuild must be the reviewed native build; submissionRun.appCommit must be a git commit hash; submissionRun.reviewNotesVersion must identify the reviewed App Store submission notes; submissionRun.startedAt must be an ISO timestamp; submissionRun.completedAt must be an ISO timestamp; submissionRun.appStoreConnectDraftConfirmed must be true; submissionRun.screenshotsFromSameBuildConfirmed must be true; submissionRun.reviewNotesMatchBackendConfirmed must be true; submissionRun.privacyLabelsReviewedForThisSubmission must be true; screenshotReviews.1.reviewed must be true; screenshotReviews.1.operatorNote must describe the reviewed screenshot; screenshotReviews.1 cannot pass because the screenshot file is invalid; screenshotReviews.2.reviewed must be true; screenshotReviews.2.operatorNote must describe the reviewed screenshot; screenshotReviews.2 cannot pass because the screenshot file is invalid; screenshotReviews.3.reviewed must be true; screenshotReviews.3.operatorNote must describe the reviewed screenshot; screenshotReviews.3 cannot pass because the screenshot file is invalid; screenshotReviews.4.reviewed must be true; screenshotReviews.4.operatorNote must describe the reviewed screenshot; screenshotReviews.4 cannot pass because the screenshot file is invalid; screenshotReviews.5.reviewed must be true; screenshotReviews.5.operatorNote must describe the reviewed screenshot; screenshotReviews.5 cannot pass because the screenshot file is invalid; ipadScreenshotReviews.1.reviewed must be true; ipadScreenshotReviews.1.operatorNote must describe the reviewed iPad screenshot; ipadScreenshotReviews.1 cannot pass because the iPad screenshot file is invalid; ipadScreenshotReviews.2.reviewed must be true; ipadScreenshotReviews.2.operatorNote must describe the reviewed iPad screenshot; ipadScreenshotReviews.2 cannot pass because the iPad screenshot file is invalid; ipadScreenshotReviews.3.reviewed must be true; ipadScreenshotReviews.3.operatorNote must describe the reviewed iPad screenshot; ipadScreenshotReviews.3 cannot pass because the iPad screenshot file is invalid; ipadScreenshotReviews.4.reviewed must be true; ipadScreenshotReviews.4.operatorNote must describe the reviewed iPad screenshot; ipadScreenshotReviews.4 cannot pass because the iPad screenshot file is invalid; ipadScreenshotReviews.5.reviewed must be true; ipadScreenshotReviews.5.operatorNote must describe the reviewed iPad screenshot; ipadScreenshotReviews.5 cannot pass because the iPad screenshot file is invalid

App Store Asset And Compliance Evidence:

- Only create this after App Store assets, privacy labels, review notes, account deletion, minor protection text, and ios-app-store-submission-readiness.json are complete.
- Review notes must include a test account, backend URL, IAP sandbox notes, and core gameplay entry points.
- Submission readiness must bind the same final backend, native build, git commit, App Store Connect draft, privacy label version, and screenshot sha256 values.

Evidence file: docs/prelaunch/ios-app-store-evidence-YYYY-MM-DD.json

```json
{
  "ok": true,
  "icon1024": true,
  "launchScreen": true,
  "screenshots": true,
  "privacyLabels": true,
  "reviewNotes": true,
  "submissionReadiness": true,
  "accountDeletion": true,
  "minorProtection": true
}
```

## Final iOS Gate Command

```bash
npm run ios:gate -- \
  --native-ui-evidence docs/prelaunch/ios-native-ui-evidence-YYYY-MM-DD.json \
  --storekit-evidence docs/prelaunch/ios-storekit-evidence-YYYY-MM-DD.json \
  --animation-evidence docs/prelaunch/ios-animation-evidence-YYYY-MM-DD.json \
  --app-store-evidence docs/prelaunch/ios-app-store-evidence-YYYY-MM-DD.json \
  --report docs/prelaunch/ios-launch-gate-YYYY-MM-DD.json \
  --json
```

