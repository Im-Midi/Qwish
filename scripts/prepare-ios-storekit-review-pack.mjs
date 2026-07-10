#!/usr/bin/env node
import { access, chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { markdownStoreKitChecklist } from './collect-ios-storekit-evidence.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IOS_ROOT = path.join(ROOT, 'ios-native');
const PRODUCT_CATALOG_FILE = path.join(IOS_ROOT, 'StoreKit/QwishStoreKitProductCatalog.json');
const LOCAL_STOREKIT_FILE = path.join(IOS_ROOT, 'StoreKit/QwishLaunchLocalStoreKit.json');
const XCODE_STOREKIT_FILE = path.join(IOS_ROOT, 'StoreKit/QwishLaunch.storekit');
const REVIEW_FILES = [
  'ios-storekit-product-fetch',
  'ios-storekit-membership-purchase',
  'ios-storekit-coin-pack-purchase',
  'ios-storekit-starshop-purchase',
  'ios-storekit-rename-card-purchase',
  'ios-storekit-restore-purchase',
  'ios-storekit-backend-verification',
];
const REVIEW_KEYS = [
  ['productFetch', 'ios-storekit-product-fetch'],
  ['membershipPurchase', 'ios-storekit-membership-purchase'],
  ['coinPackPurchase', 'ios-storekit-coin-pack-purchase'],
  ['starShopPurchase', 'ios-storekit-starshop-purchase'],
  ['renameCardPurchase', 'ios-storekit-rename-card-purchase'],
  ['restorePurchase', 'ios-storekit-restore-purchase'],
  ['backendVerification', 'ios-storekit-backend-verification'],
];
const STOREKIT_READINESS_FILE = 'ios-storekit-launch-readiness.json';
const STOREKIT_SESSION_FILE = 'ios-storekit-run-session.json';
const STOREKIT_SHA_BINDING_FILES = REVIEW_FILES.map(file => `${file}.json`);
const STOREKIT_REVIEW_EXTENSIONS = ['.json', '.png', '.jpg', '.jpeg', '.mp4', '.mov'];
const REQUIRED_READINESS_CHECKS = [
  'appleIapOnlyConfirmed',
  'noThirdPartyPaymentEntry',
  'productFetchAllLaunchIdsConfirmed',
  'membershipV1V2V3Purchased',
  'coinPackDelivered',
  'starShopSetDelivered',
  'renameCardDelivered',
  'restorePurchaseConfirmed',
  'backendReceiptVerified',
  'appStorePriceSourceConfirmed',
  'minorPaymentLimitsVisible',
  'fulfillmentIdempotencyReviewed',
];
const REQUIRED_DEFECT_FLAGS = [
  'thirdPartyPaymentEntry',
  'walletOrTestPaymentEntry',
  'missingMembershipTierPurchase',
  'missingRestoreEvidence',
  'receiptNotVerified',
  'fulfillmentMismatch',
  'duplicateFulfillment',
  'priceSourceMismatch',
  'missingMinorPaymentDisclosure',
];
const REQUIRED_RUN_METADATA = [
  'storekitRunSessionId',
  'device',
  'backendUrl',
  'reviewDir',
  'sandboxAccount',
  'storekitEnvironment',
  'appBuild',
  'appCommit',
  'backendRunId',
  'startedAt',
  'completedAt',
  'sameStoreKitRunConfirmed',
  'allTransactionsFromSameAccount',
];

function usage() {
  return `Usage: node scripts/prepare-ios-storekit-review-pack.mjs [options]

Writes fail-closed StoreKit sandbox review JSON templates for the launch Product
IDs. The generated files guide the real sandbox/TestFlight run but do not satisfy
ios:storekit-evidence until an operator replaces template values with real
StoreKit transactions, backend verification, and a passing readiness attestation.
It also writes an optional interactive capture helper for recording real
transaction/order/restore/backend verification fields into the review JSON files.

Options:
  --operator <name>              operator name, default $PET_PARADISE_IOS_OPERATOR
  --device <text>                simulator/device/TestFlight note
  --backend-url <url>            HTTPS backend URL, default $PET_PARADISE_IOS_BACKEND_URL
  --review-dir <dir>             review directory, default docs/prelaunch/ios-storekit-review-<date-label>
  --output-dir <dir>             output directory, default docs/prelaunch
  --date-label <YYYY-MM-DD>      filename label, default Asia/Shanghai today
  --force                        overwrite existing review JSON templates
  --json                         print JSON
  --help                         show this help

Example:
  npm run ios:storekit-review-pack -- \\
    --operator "NG" \\
    --device "iPhone 15 Pro / TestFlight sandbox" \\
    --backend-url https://qwish.example.com \\
    --output-dir docs/prelaunch \\
    --json`;
}

function shanghaiDateLabel() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function parseArgs(argv) {
  const args = {
    operator: process.env.PET_PARADISE_IOS_OPERATOR || '',
    device: '',
    backendUrl: process.env.PET_PARADISE_IOS_BACKEND_URL || '',
    reviewDir: '',
    outputDir: 'docs/prelaunch',
    dateLabel: shanghaiDateLabel(),
    force: false,
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--operator') args.operator = argv[++i];
    else if (arg === '--device') args.device = argv[++i];
    else if (arg === '--backend-url') args.backendUrl = argv[++i];
    else if (arg === '--review-dir') args.reviewDir = argv[++i];
    else if (arg === '--output-dir') args.outputDir = argv[++i];
    else if (arg === '--date-label') args.dateLabel = argv[++i];
    else if (arg === '--force') args.force = true;
    else if (arg === '--json') args.json = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }

  for (const key of ['operator', 'device', 'backendUrl', 'reviewDir', 'outputDir', 'dateLabel']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  args.outputDir = path.resolve(ROOT, args.outputDir);
  if (!args.reviewDir) args.reviewDir = `docs/prelaunch/ios-storekit-review-${args.dateLabel}`;
  args.reviewDir = path.resolve(ROOT, args.reviewDir);
  return args;
}

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'));
}

function rel(file) {
  return path.relative(ROOT, file).split(path.sep).join('/');
}

function validHttpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && Boolean(url.host) && !url.host.includes('example');
  } catch {
    return false;
  }
}

function shellEscape(value) {
  return String(value).replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('`', '\\`').replaceAll('$', '\\$');
}

function launchProducts(catalog) {
  return (catalog.products || []).filter(product => product.requiredForLaunch);
}

function productIds(catalog) {
  return launchProducts(catalog).map(product => product.productId);
}

function membershipProductIds(catalog) {
  return productIds(catalog).filter(id => id.startsWith('com.qwish.membership.'));
}

function productForReview(catalog, reviewFile) {
  return launchProducts(catalog).filter(product => product.reviewFile === reviewFile);
}

function fulfillmentByProductId(catalog) {
  return Object.fromEntries(launchProducts(catalog).map(product => [product.productId, product.fulfillment || null]));
}

function sortStrings(values) {
  return [...values].map(String).sort();
}

function normalizedAppleProductType(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function xcodeLaunchProducts(xcodeStoreKit) {
  const products = Array.isArray(xcodeStoreKit.products) ? xcodeStoreKit.products : [];
  const subscriptions = Array.isArray(xcodeStoreKit.nonRenewingSubscriptions) ? xcodeStoreKit.nonRenewingSubscriptions : [];
  return [
    ...products.map(product => ({ ...product, xcodeGroup: 'products' })),
    ...subscriptions.map(product => ({ ...product, xcodeGroup: 'nonRenewingSubscriptions' })),
  ];
}

function auditStoreKitConfiguration(catalog, localStoreKit, xcodeStoreKit) {
  const catalogProducts = launchProducts(catalog);
  const catalogIds = sortStrings(catalogProducts.map(product => product.productId));
  const localProducts = (localStoreKit.products || []).filter(product => product.requiredForLaunch);
  const localIds = sortStrings(localProducts.map(product => product.productId));
  const xcodeProducts = xcodeLaunchProducts(xcodeStoreKit);
  const xcodeIds = sortStrings(xcodeProducts.map(product => product.productID));
  const localById = new Map(localProducts.map(product => [product.productId, product]));
  const xcodeById = new Map(xcodeProducts.map(product => [product.productID, product]));

  const missingLocalProductIds = catalogIds.filter(id => !localIds.includes(id));
  const extraLocalProductIds = localIds.filter(id => !catalogIds.includes(id));
  const missingXcodeProductIds = catalogIds.filter(id => !xcodeIds.includes(id));
  const extraXcodeProductIds = xcodeIds.filter(id => !catalogIds.includes(id));
  const mismatchedLocalProducts = [];
  const mismatchedXcodeProducts = [];

  for (const catalogProduct of catalogProducts) {
    const localProduct = localById.get(catalogProduct.productId);
    if (localProduct) {
      const errors = [
        localProduct.referenceName === catalogProduct.referenceName ? '' : 'referenceName mismatch',
        localProduct.appleProductType === catalogProduct.appleProductType ? '' : 'appleProductType mismatch',
        localProduct.backendEndpoint === catalogProduct.backendEndpoint ? '' : 'backendEndpoint mismatch',
        localProduct.reviewFile === catalogProduct.reviewFile ? '' : 'reviewFile mismatch',
        localProduct.fulfillment?.kind === catalogProduct.fulfillment?.kind ? '' : 'fulfillment.kind mismatch',
      ].filter(Boolean);
      if (errors.length) {
        mismatchedLocalProducts.push({ productId: catalogProduct.productId, errors });
      }
    }

    const xcodeProduct = xcodeById.get(catalogProduct.productId);
    if (xcodeProduct) {
      const localProduct = localById.get(catalogProduct.productId);
      const expectedType = normalizedAppleProductType(catalogProduct.appleProductType);
      const actualType = normalizedAppleProductType(xcodeProduct.type);
      const errors = [
        actualType === expectedType ? '' : `type mismatch: expected ${catalogProduct.appleProductType}, got ${xcodeProduct.type || '<missing>'}`,
        xcodeProduct.referenceName === catalogProduct.referenceName ? '' : 'referenceName mismatch',
        !localProduct?.displayPrice || xcodeProduct.displayPrice === localProduct.displayPrice ? '' : `displayPrice mismatch: expected ${localProduct.displayPrice}, got ${xcodeProduct.displayPrice || '<missing>'}`,
        catalogProduct.appleProductType === 'Non-Renewing Subscription' && xcodeProduct.subscriptionPeriod !== localProduct?.subscriptionPeriod
          ? `subscriptionPeriod mismatch: expected ${localProduct?.subscriptionPeriod || '<missing>'}, got ${xcodeProduct.subscriptionPeriod || '<missing>'}`
          : '',
      ].filter(Boolean);
      if (errors.length) {
        mismatchedXcodeProducts.push({ productId: catalogProduct.productId, errors });
      }
    }
  }

  const errors = [
    localStoreKit.bundleIdentifier === 'com.qwish.petparadise' ? '' : 'local StoreKit manifest bundleIdentifier must be com.qwish.petparadise',
    localStoreKit.backendVerificationEndpoint === '/api/payment/callback/apple-iap' ? '' : 'local StoreKit backendVerificationEndpoint must be /api/payment/callback/apple-iap',
    xcodeStoreKit.identifier ? '' : 'Xcode StoreKit configuration identifier is missing',
    missingLocalProductIds.length ? `local StoreKit manifest missing launch Product IDs: ${missingLocalProductIds.join(', ')}` : '',
    extraLocalProductIds.length ? `local StoreKit manifest has extra launch Product IDs: ${extraLocalProductIds.join(', ')}` : '',
    missingXcodeProductIds.length ? `Xcode StoreKit configuration missing launch Product IDs: ${missingXcodeProductIds.join(', ')}` : '',
    extraXcodeProductIds.length ? `Xcode StoreKit configuration has extra launch Product IDs: ${extraXcodeProductIds.join(', ')}` : '',
    mismatchedLocalProducts.length ? `local StoreKit manifest mismatches: ${mismatchedLocalProducts.map(item => `${item.productId} (${item.errors.join('; ')})`).join(', ')}` : '',
    mismatchedXcodeProducts.length ? `Xcode StoreKit configuration mismatches: ${mismatchedXcodeProducts.map(item => `${item.productId} (${item.errors.join('; ')})`).join(', ')}` : '',
  ].filter(Boolean);

  return {
    ok: errors.length === 0,
    catalogProductIds: catalogIds,
    localProductIds: localIds,
    xcodeProductIds: xcodeIds,
    missingLocalProductIds,
    extraLocalProductIds,
    missingXcodeProductIds,
    extraXcodeProductIds,
    mismatchedLocalProducts,
    mismatchedXcodeProducts,
    localBundleIdentifier: localStoreKit.bundleIdentifier || null,
    backendVerificationEndpoint: localStoreKit.backendVerificationEndpoint || null,
    xcodeIdentifier: xcodeStoreKit.identifier || null,
    xcodeStoreKitVersion: xcodeStoreKit.version || null,
    errors,
  };
}

function failClosedTemplateMeta(args, kind) {
  return {
    ok: false,
    template: true,
    notLaunchEvidence: true,
    replacesStoreKitEvidence: false,
    kind,
    operator: args.operator || null,
    device: args.device || null,
    backendUrl: args.backendUrl || null,
    createdAt: new Date().toISOString(),
  };
}

function reviewTemplate(args, catalog, reviewFile) {
  const ids = productForReview(catalog, reviewFile).map(product => product.productId);
  const allIds = productIds(catalog);
  const memberships = membershipProductIds(catalog);
  const base = {
    ...failClosedTemplateMeta(args, reviewFile),
    sourceOfTruth: rel(PRODUCT_CATALOG_FILE),
    localStoreKit: rel(LOCAL_STOREKIT_FILE),
    productIds: ids,
    requiredFields: ['ok=true', 'reviewedAt', 'productIds'],
    notes: [],
  };

  if (reviewFile === 'ios-storekit-product-fetch') {
    return {
      ...base,
      productIds: allIds,
      requiredFields: ['ok=true', 'reviewedAt', 'productIds includes every launch Product ID'],
      notes: ['Record StoreKit Product.products result for all launch Product IDs.'],
    };
  }
  if (reviewFile === 'ios-storekit-membership-purchase') {
    return {
      ...base,
      productIds: memberships,
      fulfillmentContract: Object.fromEntries(memberships.map(productId => [productId, fulfillmentByProductId(catalog)[productId]])),
      requiredFields: ['ok=true', 'reviewedAt', 'productIds includes V1/V2/V3', 'transactionId + originalTransactionId + orderId', 'signedTransactionInfoCaptured=true', 'fulfillments include membershipTier/membershipExpiresAt for each tier', 'idempotencyReviewed=true'],
      transactionId: null,
      originalTransactionId: null,
      orderId: null,
      signedTransactionInfoCaptured: false,
      fulfillments: memberships.map(productId => ({
        productId,
        transactionId: null,
        originalTransactionId: null,
        orderId: null,
        signedTransactionInfoCaptured: false,
        fulfilled: false,
        idempotencyReviewed: false,
        membershipTier: fulfillmentByProductId(catalog)[productId]?.tier || null,
        membershipExpiresAt: null,
      })),
      notes: ['One evidence file must prove all three membership tiers were purchased through StoreKit 2.'],
    };
  }
  if (reviewFile === 'ios-storekit-restore-purchase') {
    return {
      ...base,
      productIds: [],
      restoredProductIds: [],
      requiredFields: ['ok=true', 'reviewedAt', 'restoredProductIds or productIds'],
      notes: ['Record StoreKit current entitlements or restore purchases result.'],
    };
  }
  if (reviewFile === 'ios-storekit-backend-verification') {
    return {
      ...base,
      productIds: [],
      productId: null,
      transactionId: null,
      originalTransactionId: null,
      orderId: null,
      signedTransactionInfoSubmitted: false,
      productIdMatched: false,
      transactionIdMatched: false,
      originalTransactionIdMatched: false,
      signedTransactionVerified: false,
      appAccountTokenMatched: false,
      nativeBearerOwnerMatched: false,
      serverNotificationsV2Reviewed: false,
      backendVerified: false,
      fulfilled: false,
      idempotencyReviewed: false,
      requiredFields: ['ok=true', 'reviewedAt', 'productId', 'transactionId', 'originalTransactionId', 'orderId', 'signedTransactionInfoSubmitted=true', 'signedTransactionVerified=true', 'appAccountTokenMatched=true', 'nativeBearerOwnerMatched=true', 'serverNotificationsV2Reviewed=true', 'productIdMatched=true', 'transactionIdMatched=true', 'originalTransactionIdMatched=true', 'backendVerified=true', 'fulfilled=true', 'idempotencyReviewed=true or alreadyPaid/duplicate replay proof'],
      notes: ['Record Apple signed JWS verification, appAccountToken and Bearer ownership checks, Notifications V2 review, and fulfillment proof.'],
    };
  }
  const productId = ids[0] || null;
  const fulfillment = productId ? fulfillmentByProductId(catalog)[productId] : null;
  const fulfillmentTemplate = fulfillment?.kind === 'coinPack'
    ? { coinDelta: fulfillment.quantity, balanceAfter: null }
    : fulfillment?.kind === 'starShopSet'
      ? { setId: fulfillment.setId, inventoryItemIds: [] }
      : fulfillment?.kind === 'renameCard'
        ? { itemId: fulfillment.itemId, itemQuantity: fulfillment.quantity }
        : {};
  return {
    ...base,
    productId,
    transactionId: null,
    originalTransactionId: null,
    orderId: null,
    signedTransactionInfoCaptured: false,
    fulfillmentContract: fulfillment,
    fulfillment: {
      productId,
      transactionId: null,
      originalTransactionId: null,
      orderId: null,
      signedTransactionInfoCaptured: false,
      fulfilled: false,
      idempotencyReviewed: false,
      ...fulfillmentTemplate,
    },
    delivered: false,
    requiredFields: ['ok=true', 'reviewedAt', 'productIds or productId', 'transactionId + originalTransactionId + orderId', 'signedTransactionInfoCaptured=true', 'delivered=true', 'fulfillment proof fields', 'idempotencyReviewed=true'],
    notes: ['Record StoreKit 2 purchase transaction metadata and backend delivery result.'],
  };
}

function readinessTemplate(args, catalog) {
  return {
    ...failClosedTemplateMeta(args, STOREKIT_READINESS_FILE.replace(/\.json$/, '')),
    reviewer: args.operator || null,
    productIds: productIds(catalog),
    requiredRunMetadata: REQUIRED_RUN_METADATA,
    storekitRun: {
      storekitRunSessionId: '<stable id for this StoreKit sandbox/TestFlight run>',
      device: args.device || '<iPhone simulator/device/TestFlight sandbox>',
      backendUrl: args.backendUrl || '<backend URL>',
      reviewDir: rel(args.reviewDir),
      sandboxAccount: '<sandbox Apple ID or reviewer account label>',
      storekitEnvironment: '<local-storekit | sandbox | testflight-sandbox>',
      appBuild: '<bundle version/build>',
      appCommit: '<git commit hash of reviewed native build>',
      backendRunId: '<backend deployment/run/log id>',
      startedAt: null,
      completedAt: null,
      sameStoreKitRunConfirmed: false,
      allTransactionsFromSameAccount: false,
    },
    reviewedFiles: Object.fromEntries(REVIEW_KEYS),
    fileReviews: Object.fromEntries(REVIEW_KEYS.map(([key]) => [key, {
      reviewed: false,
      sha256: '<sha256 of the reviewed StoreKit file>',
      operatorNote: '',
    }])),
    checks: Object.fromEntries(REQUIRED_READINESS_CHECKS.map(check => [check, false])),
    defects: Object.fromEntries(REQUIRED_DEFECT_FLAGS.map(flag => [flag, null])),
    instructions: 'Set ok=true only after real StoreKit sandbox/TestFlight product fetch, purchase, restore, backend verification, fulfillment review, and fileReviews sha256 bindings are complete.',
  };
}

async function writeJsonTemplate(file, payload, force) {
  const alreadyExists = await exists(file);
  if (alreadyExists && !force) {
    return { file: rel(file), written: false, preserved: true };
  }
  await writeFile(file, `${JSON.stringify(payload, null, 2)}\n`);
  return { file: rel(file), written: true, preserved: false };
}

async function writeTextTemplate(file, content, force) {
  const alreadyExists = await exists(file);
  if (alreadyExists && !force) {
    return { file: rel(file), written: false, preserved: true };
  }
  await writeFile(file, content);
  return { file: rel(file), written: true, preserved: false };
}

function renderCaptureShell(args, catalog) {
  const ids = productIds(catalog);
  const memberships = membershipProductIds(catalog);
  const reviewFiles = Object.fromEntries(REVIEW_KEYS);
  const operatorChecklist = args.operatorChecklist
    ? rel(args.operatorChecklist)
    : `docs/prelaunch/ios-storekit-operator-checklist-${args.dateLabel}.md`;
  const reviewDirRel = rel(args.reviewDir);
  return `#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
REVIEW_DIR="$ROOT/${reviewDirRel}"
REVIEW_DIR_REL="${reviewDirRel}"
SESSION_MANIFEST="$REVIEW_DIR/${STOREKIT_SESSION_FILE}"
BACKEND_URL="${shellEscape(args.backendUrl || '<SET_QWISH_IOS_BACKEND_URL>')}"
OPERATOR="${shellEscape(args.operator || '')}"
DEVICE="${shellEscape(args.device || '')}"

if [[ "$BACKEND_URL" == *example* || -z "$BACKEND_URL" || "$BACKEND_URL" != https://* ]]; then
  echo "QWISH StoreKit backend URL must be a real HTTPS URL, got: $BACKEND_URL" >&2
  exit 2
fi

mkdir -p "$REVIEW_DIR"
CAPTURE_STARTED_AT="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
GIT_COMMIT="$(git -C "$ROOT" rev-parse HEAD)"
STOREKIT_RUN_SESSION_ID="storekit-$(date -u +"%Y%m%dT%H%M%SZ")-\${GIT_COMMIT:0:7}"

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
The helper writes ${STOREKIT_SESSION_FILE} so the SHA256 binding helper can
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
const launchProductIds = ${JSON.stringify(ids, null, 2)};
const membershipProductIds = ${JSON.stringify(memberships, null, 2)};
const fulfillmentContract = ${JSON.stringify(fulfillmentByProductId(catalog), null, 2)};
const reviewFiles = ${JSON.stringify(reviewFiles, null, 2)};
const rl = readline.createInterface({ input, output });

function now() {
  return new Date().toISOString();
}

function hasPlaceholder(value) {
  return !value || /^(TODO|TBD|N\\/A|NA|null|undefined|example|placeholder)$/i.test(String(value).trim());
}

async function askRequired(prompt, validator = value => !hasPlaceholder(value), hint = 'value is required') {
  for (;;) {
    const value = (await rl.question(prompt)).trim();
    if (validator(value)) return value;
    console.log(\`  \${hint}\`);
  }
}

function splitList(value) {
  return String(value || '')
    .split(',')
    .map(item => item.trim())
    .filter(Boolean);
}

function writeJson(basename, payload) {
  const file = path.join(reviewDir, \`\${basename}.json\`);
  fs.writeFileSync(file, \`\${JSON.stringify(payload, null, 2)}\\n\`);
  console.log(\`  wrote \${file}\`);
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
  const reviewFilesExpected = Object.values(reviewFiles).map(basename => \`\${basename}.json\`);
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
  fs.writeFileSync(sessionManifestFile, \`\${JSON.stringify(manifest, null, 2)}\\n\`);
  console.log(\`  wrote \${sessionManifestFile}\`);
}

console.log('\\nLaunch Product IDs:');
for (const id of launchProductIds) console.log(\`  - \${id}\`);

sandboxAccount = await askRequired('\\nSandbox Apple ID / reviewer account label: ');
storekitEnvironment = await askRequired(
  'StoreKit environment (local-storekit | sandbox | testflight-sandbox): ',
  value => ['local-storekit', 'sandbox', 'testflight-sandbox'].includes(value),
  'enter local-storekit, sandbox, or testflight-sandbox'
);
appBuild = await askRequired('Native app bundle version/build reviewed: ');
backendRunId = await askRequired('Backend deployment/run/log id reviewed: ');
writeSessionManifest(null, []);

await askRequired(
  '\\nAfter StoreKit Product.products returns every launch Product ID, type STOREKIT_PRODUCTS_VISIBLE: ',
  value => value === 'STOREKIT_PRODUCTS_VISIBLE',
  'type STOREKIT_PRODUCTS_VISIBLE only after the real product fetch is visible'
);
writeJson(reviewFiles.productFetch, {
  ...base('ios-storekit-product-fetch', launchProductIds),
  notes: ['Operator confirmed Product.products returned every launch Product ID.'],
});

const membershipTransactions = [];
for (const productId of membershipProductIds) {
  console.log(\`\\nMembership purchase: \${productId}\`);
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
  console.log(\`\\n\${kind}: \${productId}\`);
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

const coinBalanceAfter = await askRequired('\\nCoin pack balanceAfter after fulfillment: ');
await captureDeliveredPurchase('ios-storekit-coin-pack-purchase', 'com.qwish.coin_pack.100', reviewFiles.coinPackPurchase, {
  coinDelta: fulfillmentContract['com.qwish.coin_pack.100']?.quantity || 100,
  balanceAfter: coinBalanceAfter,
});
const inventoryItemIds = splitList(await askRequired('\\nStar shop delivered inventory item IDs, comma-separated: '));
await captureDeliveredPurchase('ios-storekit-starshop-purchase', 'com.qwish.starshop.set.common', reviewFiles.starShopPurchase, {
  setId: fulfillmentContract['com.qwish.starshop.set.common']?.setId || 'star-shop-common',
  inventoryItemIds,
});
await captureDeliveredPurchase('ios-storekit-rename-card-purchase', 'com.qwish.item.rename_card', reviewFiles.renameCardPurchase, {
  itemId: fulfillmentContract['com.qwish.item.rename_card']?.itemId || 'rename-card',
  itemQuantity: fulfillmentContract['com.qwish.item.rename_card']?.quantity || 1,
});

console.log('\\nRestore purchases');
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

console.log('\\nBackend Apple IAP verification');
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
writeSessionManifest(now(), Object.values(reviewFiles).map(basename => \`\${basename}.json\`));

rl.close();
console.log('\\n[2/2] Review JSON capture complete.');
console.log('Next: review the files, bind sha256 values and session metadata into ios-storekit-launch-readiness.json, then run ios:storekit-evidence.');
NODE

echo ""
cat <<'EOF'
Next commands:

for f in \\
${STOREKIT_SHA_BINDING_FILES.map(file => `  ${file}`).join(' \\\n')}; do
  shasum -a 256 "${rel(args.reviewDir)}/$f"
done

# Paste each hash into ios-storekit-launch-readiness.json under the matching
# fileReviews.<review>.sha256 field after confirming reviewed=true and notes.

npm run ios:storekit-evidence -- \\
  --operator "<operator>" \\
  --device "<iPhone simulator/device/TestFlight sandbox>" \\
  --backend-url "<backend URL>" \\
  --review-dir ${rel(args.reviewDir)} \\
  --operator-checklist ${operatorChecklist} \\
  --report docs/prelaunch/ios-storekit-evidence-${args.dateLabel}.json \\
  --json

npm run ios:gate -- --json
EOF
`;
}

function renderReadinessBindingHelper(args, catalog) {
  const reviewMap = Object.fromEntries(REVIEW_KEYS);
  const launchProductIds = productIds(catalog);
  const memberships = membershipProductIds(catalog);
  const fulfillmentContract = fulfillmentByProductId(catalog);
  return `#!/usr/bin/env node
import { access, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const REVIEW_DIR = path.join(ROOT, '${rel(args.reviewDir)}');
const READINESS_FILE = path.join(REVIEW_DIR, '${STOREKIT_READINESS_FILE}');
const SESSION_MANIFEST_FILE = path.join(REVIEW_DIR, '${STOREKIT_SESSION_FILE}');
const REVIEW_FILES = ${JSON.stringify(reviewMap, null, 2)};
const REVIEW_EXTENSIONS = ${JSON.stringify(STOREKIT_REVIEW_EXTENSIONS)};
const LAUNCH_PRODUCT_IDS = ${JSON.stringify(launchProductIds, null, 2)};
const MEMBERSHIP_PRODUCT_IDS = ${JSON.stringify(memberships, null, 2)};
const FULFILLMENT_CONTRACT = ${JSON.stringify(fulfillmentContract, null, 2)};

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
    const file = path.join(REVIEW_DIR, \`\${basename}\${extension}\`);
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
    hasUsableString(payload.transactionId) ? '' : \`\${label} transactionId is required\`,
    hasUsableString(payload.originalTransactionId) ? '' : \`\${label} originalTransactionId is required\`,
    hasUsableString(payload.orderId) ? '' : \`\${label} orderId is required\`,
    payload.signedTransactionInfoCaptured === true || payload.signedTransactionInfoSubmitted === true
      ? ''
      : \`\${label} signedTransactionInfo capture/submission must be true\`,
  ].filter(Boolean);
}

function validateFulfillmentProof(proof, productId) {
  const errors = [];
  if (!proof || typeof proof !== 'object') return [\`\${productId} fulfillment proof is required\`];
  errors.push(...validateTransactionFields(proof, productId));
  if (!(proof.fulfilled === true || proof.delivered === true || proof.fulfillment === 'fulfilled' || proof.fulfillment === 'delivered')) {
    errors.push(\`\${productId} fulfillment must be fulfilled or delivered\`);
  }
  if (!(proof.idempotencyReviewed === true || proof.idempotent === true)) {
    errors.push(\`\${productId} idempotencyReviewed or idempotent must be true\`);
  }
  const contract = FULFILLMENT_CONTRACT[productId] || {};
  if (contract.kind === 'membership' && !hasUsableString(proof.membershipExpiresAt)) {
    errors.push(\`\${productId} membershipExpiresAt is required\`);
  }
  if (contract.kind === 'coinPack' && !hasUsableValue(proof.balanceAfter)) {
    errors.push(\`\${productId} balanceAfter is required\`);
  }
  if (contract.kind === 'starShopSet' && !Array.isArray(proof.inventoryItemIds)) {
    errors.push(\`\${productId} inventoryItemIds array is required\`);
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
    return { ok: false, errors: [\`review JSON could not be parsed: \${err?.message || err}\`] };
  }
}

const sessionManifest = await readJsonIfExists(SESSION_MANIFEST_FILE);
const readiness = JSON.parse(await readFile(READINESS_FILE, 'utf8'));
readiness.requiredRunMetadata = ${JSON.stringify(REQUIRED_RUN_METADATA, null, 2)};
readiness.storekitRun = readiness.storekitRun && typeof readiness.storekitRun === 'object'
  ? readiness.storekitRun
  : {};
readiness.storekitRun.storekitRunSessionId = usableString(readiness.storekitRun.storekitRunSessionId)
  ? readiness.storekitRun.storekitRunSessionId
  : (usableString(sessionManifest?.storekitRunSessionId) ? sessionManifest.storekitRunSessionId : '<stable id for this StoreKit sandbox/TestFlight run>');
readiness.storekitRun.device = usableString(readiness.storekitRun.device)
  ? readiness.storekitRun.device
  : (usableString(sessionManifest?.device) ? sessionManifest.device : ${JSON.stringify(args.device || '<iPhone simulator/device/TestFlight sandbox>')});
readiness.storekitRun.backendUrl = usableString(readiness.storekitRun.backendUrl)
  ? readiness.storekitRun.backendUrl
  : (usableString(sessionManifest?.backendUrl) ? sessionManifest.backendUrl : ${JSON.stringify(args.backendUrl || '<backend URL>')});
readiness.storekitRun.reviewDir = usableString(readiness.storekitRun.reviewDir)
  ? readiness.storekitRun.reviewDir
  : (usableString(sessionManifest?.reviewDir) ? sessionManifest.reviewDir : ${JSON.stringify(rel(args.reviewDir))});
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

await writeFile(READINESS_FILE, \`\${JSON.stringify(readiness, null, 2)}\\n\`);
console.log(JSON.stringify({
  ok: true,
  status: 'sha256-bound',
  notLaunchEvidence: true,
  replacesStoreKitEvidence: false,
  readinessFile: rel(READINESS_FILE),
  bound,
  next: 'Set storekitRun metadata, reviewed=true, operatorNote, checks=true, defects=false, and ok=true only after one real StoreKit sandbox/TestFlight run is complete, then run npm run ios:storekit-evidence.',
}, null, 2));
`;
}

function renderMarkdown(pack, catalog) {
  const lines = [
    '# iOS StoreKit Review Pack',
    '',
    `Generated at: ${pack.createdAt}`,
    `Status: ${pack.status.toUpperCase()}`,
    `Review directory: ${pack.reviewDir}`,
    `Operator checklist: ${pack.operatorChecklist}`,
    `StoreKit session manifest: ${pack.sessionManifest}`,
    '',
    'This pack is not StoreKit evidence. It writes fail-closed JSON templates so the sandbox/TestFlight operator knows exactly what real transaction proof must replace.',
    '',
    '## Launch Products',
    '',
    '| Product ID | Apple Type | Backend endpoint | Review file |',
    '|---|---|---|---|',
    ...launchProducts(catalog).map(product => `| ${product.productId} | ${product.appleProductType} | ${product.backendEndpoint} | ${product.reviewFile}.json |`),
    '',
    '## StoreKit Configuration Audit',
    '',
    `- Product catalog: ${pack.productCatalog}`,
    `- Local StoreKit manifest: ${pack.localStoreKit}`,
    `- Xcode StoreKit config: ${pack.xcodeStoreKit}`,
    `- Audit: ${pack.storeKitConfigurationAudit.ok ? 'PASS' : 'BLOCK'}`,
    `- Catalog Product IDs: ${pack.storeKitConfigurationAudit.catalogProductIds.join(', ')}`,
    `- Local manifest Product IDs: ${pack.storeKitConfigurationAudit.localProductIds.join(', ')}`,
    `- Xcode StoreKit Product IDs: ${pack.storeKitConfigurationAudit.xcodeProductIds.join(', ')}`,
    '',
    '## Generated Templates',
    '',
    `- ${pack.operatorChecklist} — ${pack.operatorChecklistWritten ? 'written' : 'preserved existing file'}`,
    ...pack.templates.map(item => `- ${item.file} — ${item.written ? 'written' : 'preserved existing file'}`),
    '',
    '## Operator Rule',
    '',
    '- Keep Apple IAP as the only payment entry in the native app.',
    '- Replace each template with real StoreKit sandbox/TestFlight proof before running evidence.',
    '- Membership evidence must cover V1, V2, and V3.',
    '- Backend verification must include productId, transactionId, originalTransactionId, orderId, Apple signed JWS verification, appAccountToken and Bearer ownership checks, Notifications V2, idempotency, and fulfillment.',
    '- JSON review files must include the product fulfillment proof fields from the catalog and idempotency review confirmation.',
    '- Fill `ios-storekit-launch-readiness.json` only after all review files are real, and bind `storekitRun` to the same sandbox/TestFlight run, sandbox account, app build, and backend run id.',
    '- Optional helper: run the capture shell below during the real StoreKit sandbox/TestFlight run to write the seven review JSON files and `ios-storekit-run-session.json` from actual transaction/order/restore/backend fields. It does not mark `ios-storekit-launch-readiness.json` as passing.',
    '',
    '## Capture Helper',
    '',
    '```bash',
    `bash ${pack.captureShell}`,
    '```',
    '',
    '## SHA256 Binding Helper',
    '',
    'Run this after the seven StoreKit review files contain real sandbox/TestFlight data. It refuses fail-closed templates, `ok=false` JSON, non-JSON review files, Product IDs outside the launch catalog, duplicate review file content reused across reviews, missing transaction/order IDs, missing signed transaction capture, missing fulfillment/idempotency proof, missing restore Product IDs, and incomplete backend signed JWS/appAccountToken/Bearer/Notifications V2 verification before binding SHA256 values. It writes the matching `fileReviews.<review>.sha256` values, prefills missing `storekitRun` fields from `ios-storekit-run-session.json`, and preserves the fail-closed review flags; it does not mark `ok`, `reviewed`, `checks`, `defects`, or same-run confirmation as passing.',
    '',
    '```bash',
    `node ${pack.readinessBindingHelper}`,
    '```',
    '',
    '## Evidence Command',
    '',
    '```bash',
    'npm run ios:storekit-evidence -- \\',
    '  --operator "<operator>" \\',
    '  --device "<iPhone simulator/device/TestFlight sandbox>" \\',
    '  --backend-url "<backend URL>" \\',
    `  --review-dir ${pack.reviewDir} \\`,
    `  --operator-checklist ${pack.operatorChecklist} \\`,
    `  --report docs/prelaunch/ios-storekit-evidence-${pack.dateLabel}.json \\`,
    '  --json',
    '```',
    '',
  ];
  return `${lines.join('\n')}\n`;
}

export async function prepareIosStoreKitReviewPack(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  const [catalog, localStoreKit, xcodeStoreKit] = await Promise.all([
    readJson(PRODUCT_CATALOG_FILE),
    readJson(LOCAL_STOREKIT_FILE),
    readJson(XCODE_STOREKIT_FILE),
  ]);
  await mkdir(args.outputDir, { recursive: true });
  await mkdir(args.reviewDir, { recursive: true });
  const reportFile = path.join(args.outputDir, `ios-storekit-review-pack-${args.dateLabel}.json`);
  const markdownFile = path.join(args.outputDir, `ios-storekit-review-pack-${args.dateLabel}.md`);
  const operatorChecklist = path.join(args.outputDir, `ios-storekit-operator-checklist-${args.dateLabel}.md`);
  const captureShell = path.join(args.outputDir, `ios-storekit-sandbox-capture-${args.dateLabel}.sh`);
  const readinessBindingHelper = path.join(args.outputDir, `ios-storekit-bind-readiness-${args.dateLabel}.mjs`);
  const sessionManifest = path.join(args.reviewDir, STOREKIT_SESSION_FILE);
  const backendUrlOk = validHttpsUrl(args.backendUrl);
  const storeKitConfigurationAudit = auditStoreKitConfiguration(catalog, localStoreKit, xcodeStoreKit);
  const missingLocalProductIds = storeKitConfigurationAudit.missingLocalProductIds;
  const templates = [];

  for (const reviewFile of REVIEW_FILES) {
    templates.push(await writeJsonTemplate(
      path.join(args.reviewDir, `${reviewFile}.json`),
      reviewTemplate(args, catalog, reviewFile),
      args.force,
    ));
  }
  templates.push(await writeJsonTemplate(
    path.join(args.reviewDir, STOREKIT_READINESS_FILE),
    readinessTemplate(args, catalog),
    args.force,
  ));
  const operatorChecklistOutput = await writeTextTemplate(operatorChecklist, markdownStoreKitChecklist({
    productCatalog: catalog,
    operator: args.operator,
    device: args.device,
    backendUrl: args.backendUrl,
    reviewDir: args.reviewDir,
    checklistFile: operatorChecklist,
  }), args.force);
  const renderArgs = { ...args, operatorChecklist };
  await writeFile(captureShell, renderCaptureShell(renderArgs, catalog));
  await chmod(captureShell, 0o755);
  const captureOutput = { file: rel(captureShell), written: true, preserved: false, generated: true };
  await writeFile(readinessBindingHelper, renderReadinessBindingHelper(args, catalog));
  await chmod(readinessBindingHelper, 0o755);
  const readinessBindingOutput = { file: rel(readinessBindingHelper), written: true, preserved: false, generated: true };

  const pack = {
    ok: backendUrlOk && storeKitConfigurationAudit.ok,
    status: backendUrlOk && storeKitConfigurationAudit.ok ? 'ready-for-storekit-sandbox-review' : 'blocked-before-storekit-sandbox-review',
    createdAt: new Date().toISOString(),
    reportFile: rel(reportFile),
    markdownFile: rel(markdownFile),
    operatorChecklist: rel(operatorChecklist),
    operatorChecklistWritten: operatorChecklistOutput.written,
    operatorChecklistPreserved: operatorChecklistOutput.preserved,
    operatorChecklistOutput,
    captureShell: rel(captureShell),
    readinessBindingHelper: rel(readinessBindingHelper),
    sessionManifest: rel(sessionManifest),
    reviewDir: rel(args.reviewDir),
    notLaunchEvidence: true,
    replacesStoreKitEvidence: false,
    requiresSandboxTransactions: true,
    requiresBackendVerification: true,
    operator: args.operator || null,
    device: args.device || null,
    backendUrl: args.backendUrl || null,
    backendUrlOk,
    dateLabel: args.dateLabel,
    productCatalog: rel(PRODUCT_CATALOG_FILE),
    localStoreKit: rel(LOCAL_STOREKIT_FILE),
    xcodeStoreKit: rel(XCODE_STOREKIT_FILE),
    storeKitConfigurationAudit,
    productIds: productIds(catalog),
    missingLocalProductIds,
    templates,
    outputs: [operatorChecklistOutput, captureOutput, readinessBindingOutput],
    nextCommands: [
      `bash ${rel(captureShell)}`,
      `node ${rel(readinessBindingHelper)}`,
      `npm run ios:storekit-evidence -- --operator "${args.operator || 'NG'}" --device "${args.device || 'iPhone simulator/device/TestFlight sandbox'}" --backend-url ${args.backendUrl || '<HTTPS_BACKEND_URL>'} --review-dir ${rel(args.reviewDir)} --operator-checklist ${rel(operatorChecklist)} --report docs/prelaunch/ios-storekit-evidence-${args.dateLabel}.json --json`,
      'npm run ios:gate -- --json',
    ],
    errors: [
      backendUrlOk ? '' : 'backend URL must be a real HTTPS URL and must not be an example placeholder',
      ...storeKitConfigurationAudit.errors,
    ].filter(Boolean),
  };

  await writeFile(reportFile, `${JSON.stringify(pack, null, 2)}\n`);
  await writeFile(markdownFile, renderMarkdown(pack, catalog));
  return pack;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const result = await prepareIosStoreKitReviewPack();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(`[${result.status.toUpperCase()}] iOS StoreKit review pack written: ${result.markdownFile}`);
    }
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[ios-storekit-review-pack] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
