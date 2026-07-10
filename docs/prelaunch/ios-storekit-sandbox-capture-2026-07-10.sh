#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
REVIEW_DIR="$ROOT/docs/prelaunch/ios-storekit-review-2026-07-10"
REVIEW_DIR_REL="docs/prelaunch/ios-storekit-review-2026-07-10"
SESSION_MANIFEST="$REVIEW_DIR/ios-storekit-run-session.json"
BACKEND_URL="https://qwish.example.com"
OPERATOR="NG"
DEVICE="Pending Xcode 26 iPhone simulator"

if [[ "$BACKEND_URL" == *example* || -z "$BACKEND_URL" || "$BACKEND_URL" != https://* ]]; then
  echo "QWISH StoreKit backend URL must be a real HTTPS URL, got: $BACKEND_URL" >&2
  exit 2
fi

mkdir -p "$REVIEW_DIR"
CAPTURE_STARTED_AT="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
GIT_COMMIT="$(git -C "$ROOT" rev-parse HEAD)"
STOREKIT_RUN_SESSION_ID="storekit-$(date -u +"%Y%m%dT%H%M%SZ")-${GIT_COMMIT:0:7}"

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
Use one storekitRun.storekitRunSessionId, one sandbox/TestFlight account, one
native build/git commit, one backend URL/run id, and one review directory for
the whole capture; copy those values into
ios-storekit-launch-readiness.json before running evidence.
The helper writes ios-storekit-run-session.json so the SHA256 binding helper can
prefill run metadata without marking the readiness review as passing.

Required output JSON files:
  ios-storekit-product-fetch.json
  ios-storekit-membership-purchase.json
  ios-storekit-coin-pack-purchase.json
  ios-storekit-starshop-purchase.json
  ios-storekit-rename-card-purchase.json
  ios-storekit-restore-purchase.json
  ios-storekit-backend-verification.json
EOF

ROOT="$ROOT" OPERATOR="$OPERATOR" DEVICE="$DEVICE" BACKEND_URL="$BACKEND_URL" REVIEW_DIR="$REVIEW_DIR" REVIEW_DIR_REL="$REVIEW_DIR_REL" SESSION_MANIFEST="$SESSION_MANIFEST" CAPTURE_STARTED_AT="$CAPTURE_STARTED_AT" GIT_COMMIT="$GIT_COMMIT" STOREKIT_RUN_SESSION_ID="$STOREKIT_RUN_SESSION_ID" node <<'NODE'
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline/promises');
const { stdin: input, stdout: output } = require('node:process');

const root = process.env.ROOT;
const reviewDir = process.env.REVIEW_DIR;
const reviewDirRel = process.env.REVIEW_DIR_REL;
const sessionManifestFile = process.env.SESSION_MANIFEST;
const storekitRunSessionId = process.env.STOREKIT_RUN_SESSION_ID;
const startedAt = process.env.CAPTURE_STARTED_AT;
const appCommit = process.env.GIT_COMMIT;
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
      "originalTransactionId",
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
      "originalTransactionId",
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
      "originalTransactionId",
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
      "originalTransactionId",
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
      "originalTransactionId",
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
      "originalTransactionId",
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

function relFromRoot(file) {
  return path.relative(root, file).split(path.sep).join('/');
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

let sandboxAccount = null;
let storekitEnvironment = null;
let appBuild = null;
let backendRunId = null;

function writeSessionManifest(completedAt = null, reviewFilesCaptured = []) {
  const reviewFilesExpected = Object.values(reviewFiles).map(basename => `${basename}.json`);
  const manifest = {
    ok: false,
    notLaunchEvidence: true,
    replacesStoreKitEvidence: false,
    storekitRunSessionId,
    startedAt,
    completedAt,
    backendUrl,
    device,
    sandboxAccount,
    storekitEnvironment,
    appBuild,
    appCommit,
    backendRunId,
    reviewDir: reviewDirRel || relFromRoot(reviewDir),
    reviewFilesExpected,
    reviewFilesCaptured,
  };
  fs.writeFileSync(sessionManifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`  wrote ${sessionManifestFile}`);
}

console.log('\nLaunch Product IDs:');
for (const id of launchProductIds) console.log(`  - ${id}`);

sandboxAccount = await askRequired('\nSandbox Apple ID / reviewer account label: ');
storekitEnvironment = await askRequired(
  'StoreKit environment (local-storekit | sandbox | testflight-sandbox): ',
  value => ['local-storekit', 'sandbox', 'testflight-sandbox'].includes(value),
  'enter local-storekit, sandbox, or testflight-sandbox'
);
appBuild = await askRequired('Native app bundle version/build reviewed: ');
backendRunId = await askRequired('Backend deployment/run/log id reviewed: ');
writeSessionManifest(null, []);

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
  const originalTransactionId = await askRequired('  StoreKit originalTransactionId: ');
  const orderId = await askRequired('  backend orderId: ');
  await askRequired(
    '  Type SIGNED_TRANSACTION_SUBMITTED after jwsRepresentation was submitted to backend: ',
    value => value === 'SIGNED_TRANSACTION_SUBMITTED',
    'type SIGNED_TRANSACTION_SUBMITTED only after signedTransactionInfo/jwsRepresentation was submitted'
  );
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
    originalTransactionId,
    orderId,
    signedTransactionInfoCaptured: true,
    fulfilled: true,
    idempotencyReviewed: true,
    membershipTier,
    membershipExpiresAt,
  });
}
writeJson(reviewFiles.membershipPurchase, {
  ...base('ios-storekit-membership-purchase', membershipProductIds),
  transactionId: membershipTransactions.map(item => item.transactionId).join(','),
  originalTransactionId: membershipTransactions.map(item => item.originalTransactionId).join(','),
  orderId: membershipTransactions.map(item => item.orderId).join(','),
  signedTransactionInfoCaptured: true,
  fulfillments: membershipTransactions,
  notes: ['V1, V2, and V3 membership tiers were purchased through StoreKit 2.'],
});

async function captureDeliveredPurchase(kind, productId, basename, fulfillmentFields = {}) {
  console.log(`\n${kind}: ${productId}`);
  const transactionId = await askRequired('  StoreKit transactionId: ');
  const originalTransactionId = await askRequired('  StoreKit originalTransactionId: ');
  const orderId = await askRequired('  backend orderId: ');
  await askRequired(
    '  Type SIGNED_TRANSACTION_SUBMITTED after jwsRepresentation was submitted to backend: ',
    value => value === 'SIGNED_TRANSACTION_SUBMITTED',
    'type SIGNED_TRANSACTION_SUBMITTED only after signedTransactionInfo/jwsRepresentation was submitted'
  );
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
    originalTransactionId,
    orderId,
    signedTransactionInfoCaptured: true,
    delivered: true,
    fulfillment: {
      productId,
      transactionId,
      originalTransactionId,
      orderId,
      signedTransactionInfoCaptured: true,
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
const backendOriginalTransactionId = await askRequired('  verified originalTransactionId: ');
const backendOrderId = await askRequired('  verified orderId: ');
await askRequired(
  '  Type METADATA_MATCHED after backend matched productId + transactionId + originalTransactionId against the Apple signed JWS: ',
  value => value === 'METADATA_MATCHED',
  'type METADATA_MATCHED only after backend metadata cross-check succeeds'
);
await askRequired(
  '  Type SIGNED_TRANSACTION_SUBMITTED after backend received signedTransactionInfo/jwsRepresentation: ',
  value => value === 'SIGNED_TRANSACTION_SUBMITTED',
  'type SIGNED_TRANSACTION_SUBMITTED only after backend received signedTransactionInfo/jwsRepresentation'
);
await askRequired(
  '  Type BACKEND_VERIFIED after Apple signed JWS and certificate verification succeeds: ',
  value => value === 'BACKEND_VERIFIED',
  'type BACKEND_VERIFIED only after signed JWS verification succeeds'
);
await askRequired(
  '  Type ACCOUNT_TOKEN_MATCHED after the Apple-signed appAccountToken matched the backend order: ',
  value => value === 'ACCOUNT_TOKEN_MATCHED',
  'type ACCOUNT_TOKEN_MATCHED only after appAccountToken verification succeeds'
);
await askRequired(
  '  Type BEARER_OWNER_MATCHED after native Bearer ownership matched the order owner: ',
  value => value === 'BEARER_OWNER_MATCHED',
  'type BEARER_OWNER_MATCHED only after order ownership verification succeeds'
);
await askRequired(
  '  Type NOTIFICATIONS_V2_REVIEWED after TEST/refund/revoke handling was reviewed: ',
  value => value === 'NOTIFICATIONS_V2_REVIEWED',
  'type NOTIFICATIONS_V2_REVIEWED only after App Store Server Notifications V2 review'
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
  originalTransactionId: backendOriginalTransactionId,
  orderId: backendOrderId,
  signedTransactionInfoSubmitted: true,
  productIdMatched: true,
  transactionIdMatched: true,
  originalTransactionIdMatched: true,
  signedTransactionVerified: true,
  appAccountTokenMatched: true,
  nativeBearerOwnerMatched: true,
  serverNotificationsV2Reviewed: true,
  backendVerified: true,
  fulfilled: true,
  fulfillment: 'fulfilled',
  idempotencyReviewed: true,
  notes: ['Operator confirmed Apple signed JWS verification, appAccountToken and Bearer ownership checks, Notifications V2, idempotency, and fulfillment.'],
});
writeSessionManifest(now(), Object.values(reviewFiles).map(basename => `${basename}.json`));

rl.close();
console.log('\n[2/2] Review JSON capture complete.');
console.log('Next: review the files, bind sha256 values and session metadata into ios-storekit-launch-readiness.json, then run ios:storekit-evidence.');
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
  shasum -a 256 "docs/prelaunch/ios-storekit-review-2026-07-10/$f"
done

# Paste each hash into ios-storekit-launch-readiness.json under the matching
# fileReviews.<review>.sha256 field after confirming reviewed=true and notes.

npm run ios:storekit-evidence -- \
  --operator "<operator>" \
  --device "<iPhone simulator/device/TestFlight sandbox>" \
  --backend-url "<backend URL>" \
  --review-dir docs/prelaunch/ios-storekit-review-2026-07-10 \
  --operator-checklist docs/prelaunch/ios-storekit-operator-checklist-2026-07-10.md \
  --report docs/prelaunch/ios-storekit-evidence-2026-07-10.json \
  --json

npm run ios:gate -- --json
EOF
