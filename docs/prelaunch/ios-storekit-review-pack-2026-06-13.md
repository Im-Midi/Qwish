# iOS StoreKit Review Pack

Generated at: 2026-06-13T13:37:32.641Z
Status: READY-FOR-STOREKIT-SANDBOX-REVIEW
Review directory: docs/prelaunch/ios-storekit-review-2026-06-13
Operator checklist: docs/prelaunch/ios-storekit-operator-checklist-2026-06-13.md
StoreKit session manifest: docs/prelaunch/ios-storekit-review-2026-06-13/ios-storekit-run-session.json

This pack is not StoreKit evidence. It writes fail-closed JSON templates so the sandbox/TestFlight operator knows exactly what real transaction proof must replace.

## Launch Products

| Product ID | Apple Type | Backend endpoint | Review file |
|---|---|---|---|
| com.qwish.membership.v1 | Non-Renewing Subscription | /api/membership/purchase | ios-storekit-membership-purchase.json |
| com.qwish.membership.v2 | Non-Renewing Subscription | /api/membership/purchase | ios-storekit-membership-purchase.json |
| com.qwish.membership.v3 | Non-Renewing Subscription | /api/membership/purchase | ios-storekit-membership-purchase.json |
| com.qwish.coin_pack.100 | Consumable | /api/star-shop/buy-coins | ios-storekit-coin-pack-purchase.json |
| com.qwish.starshop.set.common | Non-Consumable | /api/star-shop/purchase | ios-storekit-starshop-purchase.json |
| com.qwish.item.rename_card | Consumable | /api/star-shop/buy-rename-card | ios-storekit-rename-card-purchase.json |

## StoreKit Configuration Audit

- Product catalog: ios-native/StoreKit/QwishStoreKitProductCatalog.json
- Local StoreKit manifest: ios-native/StoreKit/QwishLaunchLocalStoreKit.json
- Xcode StoreKit config: ios-native/StoreKit/QwishLaunch.storekit
- Audit: PASS
- Catalog Product IDs: com.qwish.coin_pack.100, com.qwish.item.rename_card, com.qwish.membership.v1, com.qwish.membership.v2, com.qwish.membership.v3, com.qwish.starshop.set.common
- Local manifest Product IDs: com.qwish.coin_pack.100, com.qwish.item.rename_card, com.qwish.membership.v1, com.qwish.membership.v2, com.qwish.membership.v3, com.qwish.starshop.set.common
- Xcode StoreKit Product IDs: com.qwish.coin_pack.100, com.qwish.item.rename_card, com.qwish.membership.v1, com.qwish.membership.v2, com.qwish.membership.v3, com.qwish.starshop.set.common

## Generated Templates

- docs/prelaunch/ios-storekit-operator-checklist-2026-06-13.md — preserved existing file
- docs/prelaunch/ios-storekit-review-2026-06-13/ios-storekit-product-fetch.json — preserved existing file
- docs/prelaunch/ios-storekit-review-2026-06-13/ios-storekit-membership-purchase.json — preserved existing file
- docs/prelaunch/ios-storekit-review-2026-06-13/ios-storekit-coin-pack-purchase.json — preserved existing file
- docs/prelaunch/ios-storekit-review-2026-06-13/ios-storekit-starshop-purchase.json — preserved existing file
- docs/prelaunch/ios-storekit-review-2026-06-13/ios-storekit-rename-card-purchase.json — preserved existing file
- docs/prelaunch/ios-storekit-review-2026-06-13/ios-storekit-restore-purchase.json — preserved existing file
- docs/prelaunch/ios-storekit-review-2026-06-13/ios-storekit-backend-verification.json — preserved existing file
- docs/prelaunch/ios-storekit-review-2026-06-13/ios-storekit-launch-readiness.json — preserved existing file

## Operator Rule

- Keep Apple IAP as the only payment entry in the native app.
- Replace each template with real StoreKit sandbox/TestFlight proof before running evidence.
- Membership evidence must cover V1, V2, and V3.
- Backend verification must include productId, transactionId, originalTransactionId, orderId, receipt verification, StoreKit 2 metadata cross-check, and fulfillment.
- JSON review files must include the product fulfillment proof fields from the catalog and idempotency review confirmation.
- Fill `ios-storekit-launch-readiness.json` only after all review files are real, and bind `storekitRun` to the same sandbox/TestFlight run, sandbox account, app build, and backend run id.
- Optional helper: run the capture shell below during the real StoreKit sandbox/TestFlight run to write the seven review JSON files and `ios-storekit-run-session.json` from actual transaction/order/restore/backend fields. It does not mark `ios-storekit-launch-readiness.json` as passing.

## Capture Helper

```bash
bash docs/prelaunch/ios-storekit-sandbox-capture-2026-06-13.sh
```

## SHA256 Binding Helper

Run this after the seven StoreKit review files contain real sandbox/TestFlight data. It refuses fail-closed templates, `ok=false` JSON, non-JSON review files, Product IDs outside the launch catalog, duplicate review file content reused across reviews, missing transaction/order IDs, missing signed transaction capture, missing fulfillment/idempotency proof, missing restore Product IDs, and incomplete backend receipt verification before binding SHA256 values. It writes the matching `fileReviews.<review>.sha256` values, prefills missing `storekitRun` fields from `ios-storekit-run-session.json`, and preserves the fail-closed review flags; it does not mark `ok`, `reviewed`, `checks`, `defects`, or same-run confirmation as passing.

```bash
node docs/prelaunch/ios-storekit-bind-readiness-2026-06-13.mjs
```

## Evidence Command

```bash
npm run ios:storekit-evidence -- \
  --operator "<operator>" \
  --device "<iPhone simulator/device/TestFlight sandbox>" \
  --backend-url "<backend URL>" \
  --review-dir docs/prelaunch/ios-storekit-review-2026-06-13 \
  --operator-checklist docs/prelaunch/ios-storekit-operator-checklist-2026-06-13.md \
  --report docs/prelaunch/ios-storekit-evidence-2026-06-13.json \
  --json
```

