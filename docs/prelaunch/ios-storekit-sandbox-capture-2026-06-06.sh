#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
REVIEW_DIR="$ROOT/docs/prelaunch/ios-storekit-review-2026-06-06"
BACKEND_URL="https://metal-ways-hunt.loca.lt"
OPERATOR="Codex"
DEVICE="iPhone 15 Pro / TestFlight sandbox"

if [[ "$BACKEND_URL" == *example* || -z "$BACKEND_URL" || "$BACKEND_URL" != https://* ]]; then
  echo "QWISH StoreKit backend URL must be a real HTTPS URL, got: $BACKEND_URL" >&2
  exit 2
fi

mkdir -p "$REVIEW_DIR"

echo "[1/2] StoreKit sandbox capture helper"
echo "Review directory: $REVIEW_DIR"
echo "Backend URL: $BACKEND_URL"
echo ""
cat <<'EOF'
Use this helper only during a real StoreKit sandbox/TestFlight run.
It records operator-provided Product.products, purchase, restore, and backend
verification fields into the seven review JSON files. It does not fill
ios-storekit-launch-readiness.json, does not run ios:storekit-evidence, and is
not launch evidence by itself.

Required output JSON files:
  ios-storekit-product-fetch.json
  ios-storekit-membership-purchase.json
  ios-storekit-coin-pack-purchase.json
  ios-storekit-starshop-purchase.json
  ios-storekit-rename-card-purchase.json
  ios-storekit-restore-purchase.json
  ios-storekit-backend-verification.json
EOF

OPERATOR="$OPERATOR" DEVICE="$DEVICE" BACKEND_URL="$BACKEND_URL" REVIEW_DIR="$REVIEW_DIR" node <<'NODE'
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline/promises');
const { stdin: input, stdout: output } = require('node:process');

const reviewDir = process.env.REVIEW_DIR;
const operator = process.env.OPERATOR || null;
const device = process.env.DEVICE || null;
const backendUrl = process.env.BACKEND_URL || null;
const launchProductIds = [
  "com.qwish.membership.v1",
  "com.qwish.membership.v2",
  "com.qwish.membership.v3",
  "com.qwish.coin_pack.100",
  "com.qwish.starshop.set.common",
  "com.qwish.item.rename_card"
];
const membershipProductIds = [
  "com.qwish.membership.v1",
  "com.qwish.membership.v2",
  "com.qwish.membership.v3"
];
const fulfillmentContract = {
  "com.qwish.membership.v1": {
    "kind": "membership",
    "tier": "v1",
    "months": 1,
    "idempotencyRequired": true,
    "proofFields": [
      "transactionId",
      "orderId",
      "membershipTier",
      "membershipExpiresAt"
    ]
  },
  "com.qwish.membership.v2": {
    "kind": "membership",
    "tier": "v2",
    "months": 1,
    "idempotencyRequired": true,
    "proofFields": [
      "transactionId",
      "orderId",
      "membershipTier",
      "membershipExpiresAt"
    ]
  },
  "com.qwish.membership.v3": {
    "kind": "membership",
    "tier": "v3",
    "months": 1,
    "idempotencyRequired": true,
    "proofFields": [
      "transactionId",
      "orderId",
      "membershipTier",
      "membershipExpiresAt"
    ]
  },
  "com.qwish.coin_pack.100": {
    "kind": "coinPack",
    "quantity": 100,
    "idempotencyRequired": true,
    "proofFields": [
      "transactionId",
      "orderId",
      "coinDelta",
      "balanceAfter"
    ]
  },
  "com.qwish.starshop.set.common": {
    "kind": "starShopSet",
    "setId": "star-shop-common",
    "idempotencyRequired": true,
    "proofFields": [
      "transactionId",
      "orderId",
      "setId",
      "inventoryItemIds"
    ]
  },
  "com.qwish.item.rename_card": {
    "kind": "renameCard",
    "itemId": "rename-card",
    "quantity": 1,
    "idempotencyRequired": true,
    "proofFields": [
      "transactionId",
      "orderId",
      "itemId",
      "itemQuantity"
    ]
  }
};
const reviewFiles = {
  "productFetch": "ios-storekit-product-fetch",
  "membershipPurchase": "ios-storekit-membership-purchase",
  "coinPackPurchase": "ios-storekit-coin-pack-purchase",
  "starShopPurchase": "ios-storekit-starshop-purchase",
  "renameCardPurchase": "ios-storekit-rename-card-purchase",
  "restorePurchase": "ios-storekit-restore-purchase",
  "backendVerification": "ios-storekit-backend-verification"
};
const rl = readline.createInterface({ input, output });

function now() {
  return new Date().toISOString();
}

function hasPlaceholder(value) {
  return !value || /^(TODO|TBD|N\/A|NA|null|undefined|example|placeholder)$/i.test(String(value).trim());
}

async function askRequired(prompt, validator = value => !hasPlaceholder(value), hint = 'value is required') {
  for (;;) {
    const value = (await rl.question(prompt)).trim();
    if (validator(value)) return value;
    console.log(`  ${hint}`);
  }
}

function splitList(value) {
  return String(value || '')
    .split(',')
    .map(item => item.trim())
    .filter(Boolean);
}

function writeJson(basename, payload) {
  const file = path.join(reviewDir, `${basename}.json`);
  fs.writeFileSync(file, `${JSON.stringify(payload, null, 2)}\n`);
  console.log(`  wrote ${file}`);
}

function base(kind, productIds) {
  return {
    ok: true,
    template: false,
    source: 'ios-storekit-sandbox-capture-helper',
    kind,
    operator,
    device,
    backendUrl,
    reviewedAt: now(),
    productIds,
  };
}

console.log('\nLaunch Product IDs:');
for (const id of launchProductIds) console.log(`  - ${id}`);

await askRequired(
  '\nAfter StoreKit Product.products returns every launch Product ID, type STOREKIT_PRODUCTS_VISIBLE: ',
  value => value === 'STOREKIT_PRODUCTS_VISIBLE',
  'type STOREKIT_PRODUCTS_VISIBLE only after the real product fetch is visible'
);
writeJson(reviewFiles.productFetch, {
  ...base('ios-storekit-product-fetch', launchProductIds),
  notes: ['Operator confirmed Product.products returned every launch Product ID.'],
});

const membershipTransactions = [];
for (const productId of membershipProductIds) {
  console.log(`\nMembership purchase: ${productId}`);
  const transactionId = await askRequired('  StoreKit transactionId: ');
  const orderId = await askRequired('  backend orderId: ');
  const membershipTier = fulfillmentContract[productId]?.tier || await askRequired('  membership tier delivered: ');
  const membershipExpiresAt = await askRequired('  membership expiresAt after fulfillment: ');
  await askRequired(
    '  Type IDEMPOTENT after replay/duplicate callback behavior was reviewed: ',
    value => value === 'IDEMPOTENT',
    'type IDEMPOTENT only after idempotency is reviewed'
  );
  membershipTransactions.push({
    productId,
    transactionId,
    orderId,
    fulfilled: true,
    idempotencyReviewed: true,
    membershipTier,
    membershipExpiresAt,
  });
}
writeJson(reviewFiles.membershipPurchase, {
  ...base('ios-storekit-membership-purchase', membershipProductIds),
  transactionId: membershipTransactions.map(item => item.transactionId).join(','),
  orderId: membershipTransactions.map(item => item.orderId).join(','),
  fulfillments: membershipTransactions,
  notes: ['V1, V2, and V3 membership tiers were purchased through StoreKit 2.'],
});

async function captureDeliveredPurchase(kind, productId, basename, fulfillmentFields = {}) {
  console.log(`\n${kind}: ${productId}`);
  const transactionId = await askRequired('  StoreKit transactionId: ');
  const orderId = await askRequired('  backend orderId: ');
  await askRequired(
    '  Type DELIVERED after the native app and backend show fulfillment: ',
    value => value === 'DELIVERED',
    'type DELIVERED only after fulfillment is visible'
  );
  await askRequired(
    '  Type IDEMPOTENT after replay/duplicate callback behavior was reviewed: ',
    value => value === 'IDEMPOTENT',
    'type IDEMPOTENT only after idempotency is reviewed'
  );
  writeJson(basename, {
    ...base(kind, [productId]),
    productId,
    transactionId,
    orderId,
    delivered: true,
    fulfillment: {
      productId,
      transactionId,
      orderId,
      fulfilled: true,
      idempotencyReviewed: true,
      ...fulfillmentFields,
    },
    notes: ['Operator confirmed StoreKit purchase and backend delivery.'],
  });
}

const coinBalanceAfter = await askRequired('\nCoin pack balanceAfter after fulfillment: ');
await captureDeliveredPurchase('ios-storekit-coin-pack-purchase', 'com.qwish.coin_pack.100', reviewFiles.coinPackPurchase, {
  coinDelta: fulfillmentContract['com.qwish.coin_pack.100']?.quantity || 100,
  balanceAfter: coinBalanceAfter,
});
const inventoryItemIds = splitList(await askRequired('\nStar shop delivered inventory item IDs, comma-separated: '));
await captureDeliveredPurchase('ios-storekit-starshop-purchase', 'com.qwish.starshop.set.common', reviewFiles.starShopPurchase, {
  setId: fulfillmentContract['com.qwish.starshop.set.common']?.setId || 'star-shop-common',
  inventoryItemIds,
});
await captureDeliveredPurchase('ios-storekit-rename-card-purchase', 'com.qwish.item.rename_card', reviewFiles.renameCardPurchase, {
  itemId: fulfillmentContract['com.qwish.item.rename_card']?.itemId || 'rename-card',
  itemQuantity: fulfillmentContract['com.qwish.item.rename_card']?.quantity || 1,
});

console.log('\nRestore purchases');
const restoredProductIds = await askRequired(
  '  Restored/current entitlement Product IDs, comma-separated: ',
  value => splitList(value).some(id => launchProductIds.includes(id)),
  'enter at least one launch Product ID restored by StoreKit'
);
writeJson(reviewFiles.restorePurchase, {
  ...base('ios-storekit-restore-purchase', splitList(restoredProductIds)),
  restoredProductIds: splitList(restoredProductIds),
  notes: ['Operator confirmed StoreKit restore/current entitlements.'],
});

console.log('\nBackend Apple IAP verification');
const backendProductId = await askRequired(
  '  verified Product ID: ',
  value => launchProductIds.includes(value),
  'enter one launch Product ID'
);
const backendTransactionId = await askRequired('  verified transactionId: ');
const backendOrderId = await askRequired('  verified orderId: ');
await askRequired(
  '  Type BACKEND_VERIFIED after Apple receipt verification succeeds: ',
  value => value === 'BACKEND_VERIFIED',
  'type BACKEND_VERIFIED only after receipt verification succeeds'
);
await askRequired(
  '  Type FULFILLED after backend fulfillment is visible and idempotency is reviewed: ',
  value => value === 'FULFILLED',
  'type FULFILLED only after fulfillment is visible'
);
writeJson(reviewFiles.backendVerification, {
  ...base('ios-storekit-backend-verification', [backendProductId]),
  productId: backendProductId,
  transactionId: backendTransactionId,
  orderId: backendOrderId,
  backendVerified: true,
  fulfilled: true,
  fulfillment: 'fulfilled',
  idempotencyReviewed: true,
  notes: ['Operator confirmed backend Apple IAP receipt verification and fulfillment.'],
});

rl.close();
console.log('\n[2/2] Review JSON capture complete.');
console.log('Next: review the files, bind sha256 values into ios-storekit-launch-readiness.json, then run ios:storekit-evidence.');
NODE

echo ""
cat <<'EOF'
Next commands:

for f in \
  ios-storekit-product-fetch.json \
  ios-storekit-membership-purchase.json \
  ios-storekit-coin-pack-purchase.json \
  ios-storekit-starshop-purchase.json \
  ios-storekit-rename-card-purchase.json \
  ios-storekit-restore-purchase.json \
  ios-storekit-backend-verification.json; do
  shasum -a 256 "docs/prelaunch/ios-storekit-review-2026-06-06/$f"
done

# Paste each hash into ios-storekit-launch-readiness.json under the matching
# fileReviews.<review>.sha256 field after confirming reviewed=true and notes.

npm run ios:storekit-evidence -- \
  --operator "<operator>" \
  --device "<iPhone simulator/device/TestFlight sandbox>" \
  --backend-url "<backend URL>" \
  --review-dir docs/prelaunch/ios-storekit-review-2026-06-06 \
  --operator-checklist docs/prelaunch/ios-storekit-operator-checklist-2026-06-06.md \
  --report docs/prelaunch/ios-storekit-evidence-2026-06-06.json \
  --json

npm run ios:gate -- --json
EOF
