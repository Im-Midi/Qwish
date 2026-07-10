# iOS StoreKit Review Pack

Generated at: 2026-06-05T16:54:18.934Z
Status: READY-FOR-STOREKIT-SANDBOX-REVIEW
Review directory: docs/prelaunch/ios-storekit-review-2026-06-05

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

## Generated Templates

- docs/prelaunch/ios-storekit-review-2026-06-05/ios-storekit-product-fetch.json — written
- docs/prelaunch/ios-storekit-review-2026-06-05/ios-storekit-membership-purchase.json — written
- docs/prelaunch/ios-storekit-review-2026-06-05/ios-storekit-coin-pack-purchase.json — written
- docs/prelaunch/ios-storekit-review-2026-06-05/ios-storekit-starshop-purchase.json — written
- docs/prelaunch/ios-storekit-review-2026-06-05/ios-storekit-rename-card-purchase.json — written
- docs/prelaunch/ios-storekit-review-2026-06-05/ios-storekit-restore-purchase.json — written
- docs/prelaunch/ios-storekit-review-2026-06-05/ios-storekit-backend-verification.json — written
- docs/prelaunch/ios-storekit-review-2026-06-05/ios-storekit-launch-readiness.json — written

## Operator Rule

- Keep Apple IAP as the only payment entry in the native app.
- Replace each template with real StoreKit sandbox/TestFlight proof before running evidence.
- Membership evidence must cover V1, V2, and V3.
- Backend verification must include productId, transactionId, orderId, receipt verification, and fulfillment.
- JSON review files must include the product fulfillment proof fields from the catalog and idempotency review confirmation.
- Fill `ios-storekit-launch-readiness.json` only after all review files are real.
- Optional helper: run the capture shell below during the real StoreKit sandbox/TestFlight run to write the seven review JSON files from actual transaction/order/restore/backend fields. It does not fill `ios-storekit-launch-readiness.json`.

## Capture Helper

```bash
bash docs/prelaunch/ios-storekit-sandbox-capture-2026-06-05.sh
```

## SHA256 Binding Helper

Run this after the seven StoreKit review JSON files contain real sandbox/TestFlight data, then paste each hash into the matching `fileReviews.<review>.sha256` field in `ios-storekit-launch-readiness.json`.

```bash
for f in \
  ios-storekit-product-fetch.json \
  ios-storekit-membership-purchase.json \
  ios-storekit-coin-pack-purchase.json \
  ios-storekit-starshop-purchase.json \
  ios-storekit-rename-card-purchase.json \
  ios-storekit-restore-purchase.json \
  ios-storekit-backend-verification.json
do
  shasum -a 256 "docs/prelaunch/ios-storekit-review-2026-06-05/$f"
done
```

## Evidence Command

```bash
npm run ios:storekit-evidence -- \
  --operator "<operator>" \
  --device "<iPhone simulator/device/TestFlight sandbox>" \
  --backend-url "<backend URL>" \
  --review-dir docs/prelaunch/ios-storekit-review-2026-06-05 \
  --operator-checklist docs/prelaunch/ios-storekit-operator-checklist-2026-06-05.md \
  --report docs/prelaunch/ios-storekit-evidence-2026-06-05.json \
  --json
```

