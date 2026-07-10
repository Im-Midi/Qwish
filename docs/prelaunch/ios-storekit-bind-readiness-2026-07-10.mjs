#!/usr/bin/env node
import { access, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const REVIEW_DIR = path.join(ROOT, 'docs/prelaunch/ios-storekit-review-2026-07-10');
const READINESS_FILE = path.join(REVIEW_DIR, 'ios-storekit-launch-readiness.json');
const SESSION_MANIFEST_FILE = path.join(REVIEW_DIR, 'ios-storekit-run-session.json');
const REVIEW_FILES = {
  "productFetch": "ios-storekit-product-fetch",
  "membershipPurchase": "ios-storekit-membership-purchase",
  "coinPackPurchase": "ios-storekit-coin-pack-purchase",
  "starShopPurchase": "ios-storekit-starshop-purchase",
  "renameCardPurchase": "ios-storekit-rename-card-purchase",
  "restorePurchase": "ios-storekit-restore-purchase",
  "backendVerification": "ios-storekit-backend-verification"
};
const REVIEW_EXTENSIONS = [".json",".png",".jpg",".jpeg",".mp4",".mov"];
const LAUNCH_PRODUCT_IDS = [
  "com.qwish.membership.v1",
  "com.qwish.membership.v2",
  "com.qwish.membership.v3",
  "com.qwish.coin_pack.100",
  "com.qwish.starshop.set.common",
  "com.qwish.item.rename_card"
];
const MEMBERSHIP_PRODUCT_IDS = [
  "com.qwish.membership.v1",
  "com.qwish.membership.v2",
  "com.qwish.membership.v3"
];
const FULFILLMENT_CONTRACT = {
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

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function findReviewFile(basename) {
  for (const extension of REVIEW_EXTENSIONS) {
    const file = path.join(REVIEW_DIR, `${basename}${extension}`);
    if (await exists(file)) return file;
  }
  return null;
}

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function rel(file) {
  return path.relative(ROOT, file).split(path.sep).join('/');
}

function usableString(value) {
  return typeof value === 'string'
    && value.trim().length > 0
    && !value.includes('<')
    && !value.includes('>');
}

async function readJsonIfExists(file) {
  if (!(await exists(file))) return null;
  return JSON.parse(await readFile(file, 'utf8'));
}

function hasUsableString(value) {
  return typeof value === 'string' && value.trim().length > 0 && !value.includes('<') && !value.includes('>');
}

function hasUsableValue(value) {
  return hasUsableString(value) || (typeof value === 'number' && Number.isFinite(value));
}

function listIncludesAll(values, expected) {
  const set = new Set((Array.isArray(values) ? values : []).map(String));
  return expected.every(value => set.has(value));
}

function boolish(value) {
  return value === true || value === 'true' || value === 'fulfilled' || value === 'delivered';
}

function firstArray(...values) {
  return values.find(value => Array.isArray(value)) || [];
}

function validateBaseJson(review, payload) {
  const errors = [];
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return ['review JSON must be an object'];
  }
  if (payload.template === true) errors.push('review JSON is still a fail-closed template');
  if (payload.ok !== true) errors.push('review JSON ok must be true');
  if (payload.replacesStoreKitEvidence === true) errors.push('review JSON must not claim to replace StoreKit evidence');
  if (!hasUsableString(payload.kind)) errors.push('review JSON kind is required');
  if (Array.isArray(payload.productIds) && !payload.productIds.every(id => LAUNCH_PRODUCT_IDS.includes(id))) {
    errors.push('review JSON contains Product IDs outside the launch catalog');
  }
  if (payload.productId && !LAUNCH_PRODUCT_IDS.includes(payload.productId)) {
    errors.push('review JSON productId is outside the launch catalog');
  }
  return errors;
}

function validateTransactionFields(payload, label) {
  return [
    hasUsableString(payload.transactionId) ? '' : `${label} transactionId is required`,
    hasUsableString(payload.originalTransactionId) ? '' : `${label} originalTransactionId is required`,
    hasUsableString(payload.orderId) ? '' : `${label} orderId is required`,
    payload.signedTransactionInfoCaptured === true || payload.signedTransactionInfoSubmitted === true
      ? ''
      : `${label} signedTransactionInfo capture/submission must be true`,
  ].filter(Boolean);
}

function validateFulfillmentProof(proof, productId) {
  const errors = [];
  if (!proof || typeof proof !== 'object') return [`${productId} fulfillment proof is required`];
  errors.push(...validateTransactionFields(proof, productId));
  if (!(proof.fulfilled === true || proof.delivered === true || proof.fulfillment === 'fulfilled' || proof.fulfillment === 'delivered')) {
    errors.push(`${productId} fulfillment must be fulfilled or delivered`);
  }
  if (!(proof.idempotencyReviewed === true || proof.idempotent === true)) {
    errors.push(`${productId} idempotencyReviewed or idempotent must be true`);
  }
  const contract = FULFILLMENT_CONTRACT[productId] || {};
  if (contract.kind === 'membership' && !hasUsableString(proof.membershipExpiresAt)) {
    errors.push(`${productId} membershipExpiresAt is required`);
  }
  if (contract.kind === 'coinPack' && !hasUsableValue(proof.balanceAfter)) {
    errors.push(`${productId} balanceAfter is required`);
  }
  if (contract.kind === 'starShopSet' && !Array.isArray(proof.inventoryItemIds)) {
    errors.push(`${productId} inventoryItemIds array is required`);
  }
  return errors.filter(Boolean);
}

function validateReviewPayload(review, payload) {
  const errors = validateBaseJson(review, payload);
  if (errors.length) return errors;

  if (review === 'productFetch') {
    if (!listIncludesAll(payload.productIds, LAUNCH_PRODUCT_IDS)) {
      errors.push('product fetch JSON must include every launch Product ID');
    }
  } else if (review === 'membershipPurchase') {
    if (!listIncludesAll(payload.productIds, MEMBERSHIP_PRODUCT_IDS)) {
      errors.push('membership purchase JSON must include V1, V2, and V3 Product IDs');
    }
    const fulfillments = firstArray(payload.fulfillments);
    const byProduct = new Map(fulfillments.map(item => [item?.productId, item]));
    for (const productId of MEMBERSHIP_PRODUCT_IDS) {
      errors.push(...validateFulfillmentProof(byProduct.get(productId), productId));
    }
  } else if (review === 'coinPackPurchase') {
    errors.push(...validateTransactionFields(payload, 'coin pack purchase'));
    errors.push(...validateFulfillmentProof(payload.fulfillment, 'com.qwish.coin_pack.100'));
  } else if (review === 'starShopPurchase') {
    errors.push(...validateTransactionFields(payload, 'star shop purchase'));
    errors.push(...validateFulfillmentProof(payload.fulfillment, 'com.qwish.starshop.set.common'));
  } else if (review === 'renameCardPurchase') {
    errors.push(...validateTransactionFields(payload, 'rename card purchase'));
    errors.push(...validateFulfillmentProof(payload.fulfillment, 'com.qwish.item.rename_card'));
  } else if (review === 'restorePurchase') {
    const restored = firstArray(payload.restoredProductIds, payload.productIds);
    if (!restored.some(productId => LAUNCH_PRODUCT_IDS.includes(productId))) {
      errors.push('restore purchase JSON must include at least one launch Product ID');
    }
  } else if (review === 'backendVerification') {
    errors.push(...validateTransactionFields({
      ...payload,
      signedTransactionInfoCaptured: payload.signedTransactionInfoSubmitted,
    }, 'backend verification'));
    if (!LAUNCH_PRODUCT_IDS.includes(payload.productId)) errors.push('backend verification productId must be a launch Product ID');
    if (payload.productIdMatched !== true) errors.push('backend verification productIdMatched must be true');
    if (payload.transactionIdMatched !== true) errors.push('backend verification transactionIdMatched must be true');
    if (payload.originalTransactionIdMatched !== true) errors.push('backend verification originalTransactionIdMatched must be true');
    if (!(payload.backendVerified === true || payload.verified === true || payload.receiptVerified === true)) {
      errors.push('backend verification must confirm Apple signed JWS verification');
    }
    if (payload.signedTransactionVerified !== true) errors.push('backend verification signedTransactionVerified must be true');
    if (payload.appAccountTokenMatched !== true) errors.push('backend verification appAccountTokenMatched must be true');
    if (payload.nativeBearerOwnerMatched !== true) errors.push('backend verification nativeBearerOwnerMatched must be true');
    if (payload.serverNotificationsV2Reviewed !== true) errors.push('backend verification serverNotificationsV2Reviewed must be true');
    if (!(payload.fulfilled === true || payload.fulfillment === 'fulfilled')) {
      errors.push('backend verification fulfillment must be fulfilled');
    }
    if (!(payload.idempotencyReviewed === true || payload.idempotent === true || payload.alreadyPaid === true || payload.duplicate === true)) {
      errors.push('backend verification idempotency review must be true');
    }
  }
  return errors.filter(Boolean);
}

async function validateReviewFile(review, file) {
  if (path.extname(file) !== '.json') {
    return {
      ok: false,
      errors: ['StoreKit readiness binding requires JSON review files from the sandbox capture helper'],
    };
  }
  try {
    const payload = JSON.parse(await readFile(file, 'utf8'));
    const errors = validateReviewPayload(review, payload);
    return { ok: errors.length === 0, errors };
  } catch (err) {
    return { ok: false, errors: [`review JSON could not be parsed: ${err?.message || err}`] };
  }
}

const sessionManifest = await readJsonIfExists(SESSION_MANIFEST_FILE);
const readiness = JSON.parse(await readFile(READINESS_FILE, 'utf8'));
readiness.requiredRunMetadata = [
  "storekitRunSessionId",
  "device",
  "backendUrl",
  "reviewDir",
  "sandboxAccount",
  "storekitEnvironment",
  "appBuild",
  "appCommit",
  "backendRunId",
  "startedAt",
  "completedAt",
  "sameStoreKitRunConfirmed",
  "allTransactionsFromSameAccount"
];
readiness.storekitRun = readiness.storekitRun && typeof readiness.storekitRun === 'object'
  ? readiness.storekitRun
  : {};
readiness.storekitRun.storekitRunSessionId = usableString(readiness.storekitRun.storekitRunSessionId)
  ? readiness.storekitRun.storekitRunSessionId
  : (usableString(sessionManifest?.storekitRunSessionId) ? sessionManifest.storekitRunSessionId : '<stable id for this StoreKit sandbox/TestFlight run>');
readiness.storekitRun.device = usableString(readiness.storekitRun.device)
  ? readiness.storekitRun.device
  : (usableString(sessionManifest?.device) ? sessionManifest.device : "Pending Xcode 26 iPhone simulator");
readiness.storekitRun.backendUrl = usableString(readiness.storekitRun.backendUrl)
  ? readiness.storekitRun.backendUrl
  : (usableString(sessionManifest?.backendUrl) ? sessionManifest.backendUrl : "https://qwish.example.com");
readiness.storekitRun.reviewDir = usableString(readiness.storekitRun.reviewDir)
  ? readiness.storekitRun.reviewDir
  : (usableString(sessionManifest?.reviewDir) ? sessionManifest.reviewDir : "docs/prelaunch/ios-storekit-review-2026-07-10");
readiness.storekitRun.sandboxAccount = usableString(readiness.storekitRun.sandboxAccount)
  ? readiness.storekitRun.sandboxAccount
  : (usableString(sessionManifest?.sandboxAccount) ? sessionManifest.sandboxAccount : '<sandbox Apple ID or reviewer account label>');
readiness.storekitRun.storekitEnvironment = usableString(readiness.storekitRun.storekitEnvironment)
  ? readiness.storekitRun.storekitEnvironment
  : (usableString(sessionManifest?.storekitEnvironment) ? sessionManifest.storekitEnvironment : '<local-storekit | sandbox | testflight-sandbox>');
readiness.storekitRun.appBuild = usableString(readiness.storekitRun.appBuild)
  ? readiness.storekitRun.appBuild
  : (usableString(sessionManifest?.appBuild) ? sessionManifest.appBuild : '<bundle version/build>');
readiness.storekitRun.appCommit = usableString(readiness.storekitRun.appCommit)
  ? readiness.storekitRun.appCommit
  : (usableString(sessionManifest?.appCommit) ? sessionManifest.appCommit : '<git commit hash of reviewed native build>');
readiness.storekitRun.backendRunId = usableString(readiness.storekitRun.backendRunId)
  ? readiness.storekitRun.backendRunId
  : (usableString(sessionManifest?.backendRunId) ? sessionManifest.backendRunId : '<backend deployment/run/log id>');
readiness.storekitRun.startedAt = readiness.storekitRun.startedAt || sessionManifest?.startedAt || null;
readiness.storekitRun.completedAt = readiness.storekitRun.completedAt || sessionManifest?.completedAt || null;
if (readiness.storekitRun.sameStoreKitRunConfirmed !== true) readiness.storekitRun.sameStoreKitRunConfirmed = false;
if (readiness.storekitRun.allTransactionsFromSameAccount !== true) readiness.storekitRun.allTransactionsFromSameAccount = false;
readiness.fileReviews = readiness.fileReviews && typeof readiness.fileReviews === 'object'
  ? readiness.fileReviews
  : {};
readiness.sha256Binding = {
  notLaunchEvidence: true,
  replacesStoreKitEvidence: false,
  boundAt: new Date().toISOString(),
  helper: rel(fileURLToPath(import.meta.url)),
  reviewDir: rel(REVIEW_DIR),
  sessionManifest: sessionManifest ? rel(SESSION_MANIFEST_FILE) : null,
};

const bound = [];
const missing = [];
const invalid = [];
const duplicateReviews = [];
const seenSha256 = new Map();
for (const [review, basename] of Object.entries(REVIEW_FILES)) {
  const file = await findReviewFile(basename);
  if (!file) {
    missing.push(basename);
    continue;
  }
  const validation = await validateReviewFile(review, file);
  if (!validation.ok) {
    invalid.push({ review, file: rel(file), errors: validation.errors });
    continue;
  }
  const digest = sha256(await readFile(file));
  if (seenSha256.has(digest)) {
    duplicateReviews.push({
      review,
      file: rel(file),
      sha256: digest,
      duplicateOf: seenSha256.get(digest),
    });
    continue;
  }
  seenSha256.set(digest, { review, file: rel(file) });
  const previous = readiness.fileReviews[review] && typeof readiness.fileReviews[review] === 'object'
    ? readiness.fileReviews[review]
    : {};
  readiness.fileReviews[review] = {
    reviewed: previous.reviewed === true,
    sha256: digest,
    operatorNote: typeof previous.operatorNote === 'string' ? previous.operatorNote : '',
  };
  bound.push({ review, file: rel(file), sha256: digest });
}

if (missing.length) {
  console.error(JSON.stringify({
    ok: false,
    status: 'missing-storekit-review-files',
    reviewDir: rel(REVIEW_DIR),
    missing,
  }, null, 2));
  process.exit(1);
}

if (invalid.length) {
  console.error(JSON.stringify({
    ok: false,
    status: 'invalid-storekit-review-files',
    reviewDir: rel(REVIEW_DIR),
    invalid,
  }, null, 2));
  process.exit(1);
}

if (duplicateReviews.length) {
  console.error(JSON.stringify({
    ok: false,
    status: 'duplicate-storekit-review-files',
    reviewDir: rel(REVIEW_DIR),
    duplicateReviews,
  }, null, 2));
  process.exit(1);
}

await writeFile(READINESS_FILE, `${JSON.stringify(readiness, null, 2)}\n`);
console.log(JSON.stringify({
  ok: true,
  status: 'sha256-bound',
  notLaunchEvidence: true,
  replacesStoreKitEvidence: false,
  readinessFile: rel(READINESS_FILE),
  bound,
  next: 'Set storekitRun metadata, reviewed=true, operatorNote, checks=true, defects=false, and ok=true only after one real StoreKit sandbox/TestFlight run is complete, then run npm run ios:storekit-evidence.',
}, null, 2));
