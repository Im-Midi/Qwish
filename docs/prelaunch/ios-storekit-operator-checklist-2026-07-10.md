# iOS StoreKit Sandbox Operator Checklist (2026-07-10)

> This checklist is operator guidance only. It is not launch evidence until the review files below exist and `npm run ios:storekit-evidence` returns GO.

## Run Metadata

- Operator: NG
- Device / channel: Pending Xcode 26 iPhone and iPad simulators
- Backend URL: https://qwish.example.com
- Review directory: `docs/prelaunch/ios-storekit-review-2026-07-10`
- Product catalog: `ios-native/StoreKit/QwishStoreKitProductCatalog.json`
- Local StoreKit setup: `ios-native/StoreKit/QwishLaunchLocalStoreKit.json`
- Xcode StoreKit configuration: `ios-native/StoreKit/QwishLaunch.storekit`

## Launch Product Catalog

| Product ID | Apple Type | Native Order | Backend Endpoint | Review File |
| --- | --- | --- | --- | --- |
| com.qwish.membership.v1 | Non-Renewing Subscription | membership(tier: v1, months: 1) | /api/membership/purchase | ios-storekit-membership-purchase |
| com.qwish.membership.v2 | Non-Renewing Subscription | membership(tier: v2, months: 1) | /api/membership/purchase | ios-storekit-membership-purchase |
| com.qwish.membership.v3 | Non-Renewing Subscription | membership(tier: v3, months: 1) | /api/membership/purchase | ios-storekit-membership-purchase |
| com.qwish.coin_pack.100 | Consumable | coinPack(quantity: 100) | /api/star-shop/buy-coins | ios-storekit-coin-pack-purchase |
| com.qwish.starshop.set.common | Non-Consumable | starShopSet(setId: star-shop-common) | /api/star-shop/purchase | ios-storekit-starshop-purchase |
| com.qwish.item.rename_card | Consumable | renameCard | /api/star-shop/buy-rename-card | ios-storekit-rename-card-purchase |

## Required Review Files

Each evidence file may be `.json`, `.png`, `.jpg`, `.jpeg`, `.mp4`, or `.mov`. JSON files should include at least `ok`, `productIds`, and the real `orderId` / `transactionId` / `originalTransactionId` captured from the same StoreKit run. The membership evidence must cover all three launch membership Product IDs: `com.qwish.membership.v1`, `com.qwish.membership.v2`, `com.qwish.membership.v3`. Image/video evidence must be a real screenshot or recording with a valid file signature; empty files, text placeholders, and duplicate review file content reused across StoreKit reviews are rejected. The review directory must also include `ios-storekit-launch-readiness.json` confirming Apple-IAP-only payment, V1/V2/V3 purchase coverage, restore and unfinished reconciliation, backend Apple signed JWS verification, appAccountToken and Bearer ownership matching, Notifications V2, App Store price source, fulfillment, minor-payment disclosures, `storekitRun` metadata for the same sandbox/TestFlight run, and `fileReviews.<review>.sha256` values that match the actual StoreKit review files.

| Step | File basename | Expected path | Done |
| --- | --- | --- | --- |
| Product fetch | ios-storekit-product-fetch | docs/prelaunch/ios-storekit-review-2026-07-10/ios-storekit-product-fetch.{json,png,jpg,jpeg,mp4,mov} | [ ] |
| Membership sandbox purchases (V1/V2/V3) | ios-storekit-membership-purchase | docs/prelaunch/ios-storekit-review-2026-07-10/ios-storekit-membership-purchase.{json,png,jpg,jpeg,mp4,mov} | [ ] |
| Coin pack sandbox purchase | ios-storekit-coin-pack-purchase | docs/prelaunch/ios-storekit-review-2026-07-10/ios-storekit-coin-pack-purchase.{json,png,jpg,jpeg,mp4,mov} | [ ] |
| Star shop sandbox purchase | ios-storekit-starshop-purchase | docs/prelaunch/ios-storekit-review-2026-07-10/ios-storekit-starshop-purchase.{json,png,jpg,jpeg,mp4,mov} | [ ] |
| Rename card sandbox purchase | ios-storekit-rename-card-purchase | docs/prelaunch/ios-storekit-review-2026-07-10/ios-storekit-rename-card-purchase.{json,png,jpg,jpeg,mp4,mov} | [ ] |
| Restore purchase | ios-storekit-restore-purchase | docs/prelaunch/ios-storekit-review-2026-07-10/ios-storekit-restore-purchase.{json,png,jpg,jpeg,mp4,mov} | [ ] |
| Backend Apple IAP verification | ios-storekit-backend-verification | docs/prelaunch/ios-storekit-review-2026-07-10/ios-storekit-backend-verification.{json,png,jpg,jpeg,mp4,mov} | [ ] |

Required basenames: `ios-storekit-product-fetch`, `ios-storekit-membership-purchase`, `ios-storekit-coin-pack-purchase`, `ios-storekit-starshop-purchase`, `ios-storekit-rename-card-purchase`, `ios-storekit-restore-purchase`, `ios-storekit-backend-verification`

## Launch Coverage Matrix

Each `ios-storekit-launch-readiness.json` field must be backed by matching StoreKit review files, matching file sha256 values, transaction/order IDs, and operator notes.

| Field | Type | Required artifact coverage | Evidence note |
| --- | --- | --- | --- |
| appleIapOnlyConfirmed | check | ios-storekit-product-fetch, ios-storekit-launch-readiness | Native shop must use StoreKit 2 products and Apple IAP order creation only. |
| noThirdPartyPaymentEntry | check | ios-storekit-product-fetch, ios-storekit-launch-readiness | Native shop review must confirm no WeChat, Alipay, wallet deduction, or test-payment path. |
| productFetchAllLaunchIdsConfirmed | check | ios-storekit-product-fetch | Product fetch JSON or media must show all launch IDs: com.qwish.membership.v1, com.qwish.membership.v2, com.qwish.membership.v3, com.qwish.coin_pack.100, com.qwish.starshop.set.common, com.qwish.item.rename_card. |
| membershipV1V2V3Purchased | check | ios-storekit-membership-purchase | Membership purchase evidence must cover com.qwish.membership.v1, com.qwish.membership.v2, com.qwish.membership.v3 with transaction/original transaction/order proof. |
| coinPackDelivered | check | ios-storekit-coin-pack-purchase | Coin pack purchase must show productId com.qwish.coin_pack.100 plus transaction/original transaction/order proof and delivery. |
| starShopSetDelivered | check | ios-storekit-starshop-purchase | Star shop set purchase must show productId com.qwish.starshop.set.common plus transaction/original transaction/order proof and delivery. |
| renameCardDelivered | check | ios-storekit-rename-card-purchase | Rename card purchase must show productId com.qwish.item.rename_card plus transaction/original transaction/order proof and delivery. |
| restorePurchaseConfirmed | check | ios-storekit-restore-purchase | Restore evidence must show restoredProductIds/current entitlements from StoreKit 2. |
| backendReceiptVerified | check | ios-storekit-backend-verification | Backend verification must include Apple signed JWS verification, appAccountToken and Bearer ownership matching, product/transaction/order proof, fulfillment, and Notifications V2 review. |
| appStorePriceSourceConfirmed | check | ios-storekit-product-fetch, ios-storekit-launch-readiness | Native shop must show price strings from StoreKit/App Store products, not hardcoded wallet pricing. |
| minorPaymentLimitsVisible | check | ios-storekit-product-fetch, ios-storekit-launch-readiness | Native shop screenshot or readiness note must confirm minor payment limit copy is visible. |
| fulfillmentIdempotencyReviewed | check | ios-storekit-backend-verification | Backend verification evidence must show fulfillment is idempotent and avoids duplicate delivery. |
| thirdPartyPaymentEntry | defect | ios-storekit-product-fetch, ios-storekit-launch-readiness | Must remain false; no non-Apple payment entry may be visible in iOS. |
| walletOrTestPaymentEntry | defect | ios-storekit-product-fetch, ios-storekit-launch-readiness | Must remain false; no wallet deduction or test-payment shortcut may appear in the launch iOS shop. |
| missingMembershipTierPurchase | defect | ios-storekit-membership-purchase | Must remain false; V1, V2, and V3 membership sandbox purchases must all be present. |
| missingRestoreEvidence | defect | ios-storekit-restore-purchase | Must remain false; restore/current entitlement evidence is required. |
| receiptNotVerified | defect | ios-storekit-backend-verification | Legacy key retained for schema compatibility; it must remain false and backend Apple signed JWS verification must pass. |
| fulfillmentMismatch | defect | ios-storekit-coin-pack-purchase, ios-storekit-starshop-purchase, ios-storekit-rename-card-purchase, ios-storekit-backend-verification | Must remain false; purchased digital goods must match backend delivery. |
| duplicateFulfillment | defect | ios-storekit-backend-verification | Must remain false; repeated callback/restore must not duplicate items or membership benefits. |
| priceSourceMismatch | defect | ios-storekit-product-fetch | Must remain false; displayed prices must match StoreKit product price strings. |
| missingMinorPaymentDisclosure | defect | ios-storekit-product-fetch, ios-storekit-launch-readiness | Must remain false; minor payment safety disclosure must be visible. |

## Operator Steps

- [ ] Confirm App Store Connect or local StoreKit configuration contains exactly the launch Product IDs above.
- [ ] Open `ios-native/StoreKit/QwishLaunch.storekit` in Xcode and attach it to the native app scheme Run Options before local StoreKit Testing.
- [ ] Use `ios-native/StoreKit/QwishLaunchLocalStoreKit.json` and `ios-native/StoreKit/QwishLaunch.storekit` as the sources when creating or checking App Store Connect products.
- [ ] Open the native iOS app from `ios-native/QwishNative.xcodeproj`; do not use WebView / Capacitor for this run.
- [ ] Load the shop and confirm StoreKit returns all launch Product IDs. Save `ios-storekit-product-fetch`.
- [ ] Buy V1, V2, and V3 membership tiers through StoreKit 2 and confirm each backend order verifies. Save `ios-storekit-membership-purchase` with all three membership Product IDs visible or listed.
- [ ] Buy `com.qwish.coin_pack.100` through StoreKit 2 and confirm coin delivery. Save `ios-storekit-coin-pack-purchase`.
- [ ] Buy `com.qwish.starshop.set.common` through StoreKit 2 and confirm the star shop set is delivered. Save `ios-storekit-starshop-purchase`.
- [ ] Buy `com.qwish.item.rename_card` through StoreKit 2 and confirm the item is delivered. Save `ios-storekit-rename-card-purchase`.
- [ ] Run restore purchases and confirm current entitlements are loaded. Save `ios-storekit-restore-purchase`.
- [ ] Capture backend verification logs or JSON showing `orderId`, `transactionId`, `originalTransactionId`, `productId`, Apple signed JWS verification, `appAccountToken`, native Bearer ownership, Notifications V2, idempotency, and fulfillment. Save `ios-storekit-backend-verification`.
- [ ] Record one `storekitRun.storekitRunSessionId` for the whole sandbox/TestFlight run and use it for product fetch, all purchases, restore, backend verification, and readiness.
- [ ] Confirm all transactions use the same sandbox/TestFlight account and backend run/deployment before setting `sameStoreKitRunConfirmed=true`.
- [ ] Fill `ios-storekit-launch-readiness.json` after reviewing all StoreKit sandbox materials:

```json
{
  "ok": true,
  "reviewer": "<operator>",
  "device": "<iPhone simulator/device/TestFlight sandbox>",
  "backendUrl": "<backend URL>",
  "reviewedAt": "2026-07-10T00:48:59.444Z",
  "storekitRun": {
    "storekitRunSessionId": "<stable id for this StoreKit sandbox/TestFlight run>",
    "device": "<iPhone simulator/device/TestFlight sandbox>",
    "backendUrl": "<backend URL>",
    "reviewDir": "docs/prelaunch/ios-storekit-review-2026-07-10",
    "sandboxAccount": "<sandbox Apple ID or reviewer account label>",
    "storekitEnvironment": "<local-storekit | sandbox | testflight-sandbox>",
    "appBuild": "<bundle version/build>",
    "appCommit": "<git commit hash of reviewed native build>",
    "backendRunId": "<backend deployment/run/log id>",
    "startedAt": "<ISO timestamp when the StoreKit run started>",
    "completedAt": "<ISO timestamp when the StoreKit run completed>",
    "sameStoreKitRunConfirmed": true,
    "allTransactionsFromSameAccount": true
  },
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
      "operatorNote": "Membership sandbox purchases (V1/V2/V3) material reviewed against StoreKit launch requirements."
    },
    "coinPackPurchase": {
      "reviewed": true,
      "sha256": "<sha256 of ios-storekit-coin-pack-purchase review file>",
      "operatorNote": "Coin pack sandbox purchase material reviewed against StoreKit launch requirements."
    },
    "starShopPurchase": {
      "reviewed": true,
      "sha256": "<sha256 of ios-storekit-starshop-purchase review file>",
      "operatorNote": "Star shop sandbox purchase material reviewed against StoreKit launch requirements."
    },
    "renameCardPurchase": {
      "reviewed": true,
      "sha256": "<sha256 of ios-storekit-rename-card-purchase review file>",
      "operatorNote": "Rename card sandbox purchase material reviewed against StoreKit launch requirements."
    },
    "restorePurchase": {
      "reviewed": true,
      "sha256": "<sha256 of ios-storekit-restore-purchase review file>",
      "operatorNote": "Restore purchase material reviewed against StoreKit launch requirements."
    },
    "backendVerification": {
      "reviewed": true,
      "sha256": "<sha256 of ios-storekit-backend-verification review file>",
      "operatorNote": "Backend Apple IAP verification material reviewed against StoreKit launch requirements."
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
```

- [ ] Run the evidence command below and confirm `ok: true` before marking checklist items 13, 14, 15, 16, and 28 complete.

## Evidence Command

```bash
npm run ios:storekit-evidence -- \
  --operator "<operator>" \
  --device "<iPhone simulator/device/TestFlight sandbox>" \
  --backend-url "<backend URL>" \
  --review-dir docs/prelaunch/ios-storekit-review-2026-07-10 \
  --operator-checklist docs/prelaunch/ios-storekit-operator-checklist-2026-07-10.md \
  --report docs/prelaunch/ios-storekit-evidence-2026-07-10.json \
  --json
```

## Gate Command

```bash
npm run ios:gate -- \
  --storekit-evidence docs/prelaunch/ios-storekit-evidence-2026-07-10.json \
  --json
```
