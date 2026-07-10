#!/usr/bin/env node
import { constants as fsConstants } from 'node:fs';
import { access, mkdir, open, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IOS_ROOT = path.join(ROOT, 'ios-native');
const STOREKIT_PRODUCT_CATALOG = path.join(IOS_ROOT, 'StoreKit/QwishStoreKitProductCatalog.json');
const STOREKIT_LOCAL_CONFIG = path.join(IOS_ROOT, 'StoreKit/QwishLaunchLocalStoreKit.json');
const STOREKIT_XCODE_CONFIG = path.join(IOS_ROOT, 'StoreKit/QwishLaunch.storekit');
const REQUIRED_REVIEWS = [
  'productFetch',
  'membershipPurchase',
  'coinPackPurchase',
  'starShopPurchase',
  'renameCardPurchase',
  'restorePurchase',
  'backendVerification',
];
const REVIEW_FILE_NAMES = {
  productFetch: 'ios-storekit-product-fetch',
  membershipPurchase: 'ios-storekit-membership-purchase',
  coinPackPurchase: 'ios-storekit-coin-pack-purchase',
  starShopPurchase: 'ios-storekit-starshop-purchase',
  renameCardPurchase: 'ios-storekit-rename-card-purchase',
  restorePurchase: 'ios-storekit-restore-purchase',
  backendVerification: 'ios-storekit-backend-verification',
};
const STOREKIT_READINESS_FILE = 'ios-storekit-launch-readiness.json';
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
const REVIEW_LABELS = {
  productFetch: 'Product fetch',
  membershipPurchase: 'Membership sandbox purchases (V1/V2/V3)',
  coinPackPurchase: 'Coin pack sandbox purchase',
  starShopPurchase: 'Star shop sandbox purchase',
  renameCardPurchase: 'Rename card sandbox purchase',
  restorePurchase: 'Restore purchase',
  backendVerification: 'Backend Apple IAP verification',
};
const REVIEW_EXTENSIONS = ['.json', '.png', '.jpg', '.jpeg', '.mp4', '.mov'];
const MIN_REVIEW_IMAGE_WIDTH = 320;
const MIN_REVIEW_IMAGE_HEIGHT = 240;
const LAUNCH_PRODUCT_IDS = [
  'com.qwish.membership.v1',
  'com.qwish.membership.v2',
  'com.qwish.membership.v3',
  'com.qwish.coin_pack.100',
  'com.qwish.starshop.set.common',
  'com.qwish.item.rename_card',
];
const MEMBERSHIP_PRODUCT_IDS = LAUNCH_PRODUCT_IDS.filter(id => id.startsWith('com.qwish.membership.'));
const FULFILLMENT_PROOF_CONTRACT = {
  'com.qwish.membership.v1': { kind: 'membership', tier: 'v1', months: 1, proofFields: ['transactionId', 'originalTransactionId', 'orderId', 'membershipTier', 'membershipExpiresAt'] },
  'com.qwish.membership.v2': { kind: 'membership', tier: 'v2', months: 1, proofFields: ['transactionId', 'originalTransactionId', 'orderId', 'membershipTier', 'membershipExpiresAt'] },
  'com.qwish.membership.v3': { kind: 'membership', tier: 'v3', months: 1, proofFields: ['transactionId', 'originalTransactionId', 'orderId', 'membershipTier', 'membershipExpiresAt'] },
  'com.qwish.coin_pack.100': { kind: 'coinPack', quantity: 100, proofFields: ['transactionId', 'originalTransactionId', 'orderId', 'coinDelta', 'balanceAfter'] },
  'com.qwish.starshop.set.common': { kind: 'starShopSet', setId: 'star-shop-common', proofFields: ['transactionId', 'originalTransactionId', 'orderId', 'setId', 'inventoryItemIds'] },
  'com.qwish.item.rename_card': { kind: 'renameCard', itemId: 'rename-card', quantity: 1, proofFields: ['transactionId', 'originalTransactionId', 'orderId', 'itemId', 'itemQuantity'] },
};
const STOREKIT_COVERAGE_MATRIX = [
  {
    key: 'appleIapOnlyConfirmed',
    type: 'check',
    artifacts: ['ios-storekit-product-fetch', 'ios-storekit-launch-readiness'],
    evidence: 'Native shop must use StoreKit 2 products and Apple IAP order creation only.',
  },
  {
    key: 'noThirdPartyPaymentEntry',
    type: 'check',
    artifacts: ['ios-storekit-product-fetch', 'ios-storekit-launch-readiness'],
    evidence: 'Native shop review must confirm no WeChat, Alipay, wallet deduction, or test-payment path.',
  },
  {
    key: 'productFetchAllLaunchIdsConfirmed',
    type: 'check',
    artifacts: ['ios-storekit-product-fetch'],
    evidence: `Product fetch JSON or media must show all launch IDs: ${LAUNCH_PRODUCT_IDS.join(', ')}.`,
  },
  {
    key: 'membershipV1V2V3Purchased',
    type: 'check',
    artifacts: ['ios-storekit-membership-purchase'],
    evidence: `Membership purchase evidence must cover ${MEMBERSHIP_PRODUCT_IDS.join(', ')} with transaction/original transaction/order proof.`,
  },
  {
    key: 'coinPackDelivered',
    type: 'check',
    artifacts: ['ios-storekit-coin-pack-purchase'],
    evidence: 'Coin pack purchase must show productId com.qwish.coin_pack.100 plus transaction/original transaction/order proof and delivery.',
  },
  {
    key: 'starShopSetDelivered',
    type: 'check',
    artifacts: ['ios-storekit-starshop-purchase'],
    evidence: 'Star shop set purchase must show productId com.qwish.starshop.set.common plus transaction/original transaction/order proof and delivery.',
  },
  {
    key: 'renameCardDelivered',
    type: 'check',
    artifacts: ['ios-storekit-rename-card-purchase'],
    evidence: 'Rename card purchase must show productId com.qwish.item.rename_card plus transaction/original transaction/order proof and delivery.',
  },
  {
    key: 'restorePurchaseConfirmed',
    type: 'check',
    artifacts: ['ios-storekit-restore-purchase'],
    evidence: 'Restore evidence must show restoredProductIds/current entitlements from StoreKit 2.',
  },
  {
    key: 'backendReceiptVerified',
    type: 'check',
    artifacts: ['ios-storekit-backend-verification'],
    evidence: 'Backend verification must include Apple signed JWS verification, appAccountToken and Bearer ownership matching, product/transaction/order proof, fulfillment, and Notifications V2 review.',
  },
  {
    key: 'appStorePriceSourceConfirmed',
    type: 'check',
    artifacts: ['ios-storekit-product-fetch', 'ios-storekit-launch-readiness'],
    evidence: 'Native shop must show price strings from StoreKit/App Store products, not hardcoded wallet pricing.',
  },
  {
    key: 'minorPaymentLimitsVisible',
    type: 'check',
    artifacts: ['ios-storekit-product-fetch', 'ios-storekit-launch-readiness'],
    evidence: 'Native shop screenshot or readiness note must confirm minor payment limit copy is visible.',
  },
  {
    key: 'fulfillmentIdempotencyReviewed',
    type: 'check',
    artifacts: ['ios-storekit-backend-verification'],
    evidence: 'Backend verification evidence must show fulfillment is idempotent and avoids duplicate delivery.',
  },
  {
    key: 'thirdPartyPaymentEntry',
    type: 'defect',
    artifacts: ['ios-storekit-product-fetch', 'ios-storekit-launch-readiness'],
    evidence: 'Must remain false; no non-Apple payment entry may be visible in iOS.',
  },
  {
    key: 'walletOrTestPaymentEntry',
    type: 'defect',
    artifacts: ['ios-storekit-product-fetch', 'ios-storekit-launch-readiness'],
    evidence: 'Must remain false; no wallet deduction or test-payment shortcut may appear in the launch iOS shop.',
  },
  {
    key: 'missingMembershipTierPurchase',
    type: 'defect',
    artifacts: ['ios-storekit-membership-purchase'],
    evidence: 'Must remain false; V1, V2, and V3 membership sandbox purchases must all be present.',
  },
  {
    key: 'missingRestoreEvidence',
    type: 'defect',
    artifacts: ['ios-storekit-restore-purchase'],
    evidence: 'Must remain false; restore/current entitlement evidence is required.',
  },
  {
    key: 'receiptNotVerified',
    type: 'defect',
    artifacts: ['ios-storekit-backend-verification'],
    evidence: 'Legacy key retained for schema compatibility; it must remain false and backend Apple signed JWS verification must pass.',
  },
  {
    key: 'fulfillmentMismatch',
    type: 'defect',
    artifacts: ['ios-storekit-coin-pack-purchase', 'ios-storekit-starshop-purchase', 'ios-storekit-rename-card-purchase', 'ios-storekit-backend-verification'],
    evidence: 'Must remain false; purchased digital goods must match backend delivery.',
  },
  {
    key: 'duplicateFulfillment',
    type: 'defect',
    artifacts: ['ios-storekit-backend-verification'],
    evidence: 'Must remain false; repeated callback/restore must not duplicate items or membership benefits.',
  },
  {
    key: 'priceSourceMismatch',
    type: 'defect',
    artifacts: ['ios-storekit-product-fetch'],
    evidence: 'Must remain false; displayed prices must match StoreKit product price strings.',
  },
  {
    key: 'missingMinorPaymentDisclosure',
    type: 'defect',
    artifacts: ['ios-storekit-product-fetch', 'ios-storekit-launch-readiness'],
    evidence: 'Must remain false; minor payment safety disclosure must be visible.',
  },
];

function usage() {
  return `Usage: node scripts/collect-ios-storekit-evidence.mjs [options]

Collects native iOS StoreKit 2 evidence for ios:gate. It verifies the
QwishStoreKitService source shape, runs QwishCoreSmoke by default, checks the
Apple IAP backend source, and requires real sandbox/TestFlight materials before
the evidence can go green.

Options:
  --operator <name>                 operator name
  --device <text>                   simulator/device/TestFlight note
  --backend-url <url>               backend URL used by the native StoreKit run
  --review-dir <dir>                directory containing StoreKit review files
  --operator-checklist <file>       write a fillable StoreKit sandbox checklist
  --skip-smoke                      skip swift run QwishCoreSmoke (records an error)
  --report <file>                   write JSON evidence
  --json                            print JSON
  --help                            show this help

Required review filenames, each with .json/.png/.jpg/.jpeg/.mp4/.mov:
  ${Object.values(REVIEW_FILE_NAMES).join(', ')}
  ${STOREKIT_READINESS_FILE}

Example:
  npm run ios:storekit-evidence -- \\
    --operator "NG" \\
    --device "iPhone 15 Pro / TestFlight sandbox" \\
    --backend-url https://qwish.example.com \\
    --review-dir docs/prelaunch/ios-storekit-review-2026-06-04 \\
    --operator-checklist docs/prelaunch/ios-storekit-operator-checklist-2026-06-04.md \\
    --report docs/prelaunch/ios-storekit-evidence-2026-06-04.json \\
    --json`;
}

function parseArgs(argv) {
  const args = {
    operator: process.env.PET_PARADISE_IOS_OPERATOR || '',
    device: '',
    backendUrl: process.env.PET_PARADISE_IOS_BACKEND_URL || '',
    reviewDir: '',
    operatorChecklist: '',
    skipSmoke: false,
    report: '',
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--operator') args.operator = argv[++i];
    else if (arg === '--device') args.device = argv[++i];
    else if (arg === '--backend-url') args.backendUrl = argv[++i];
    else if (arg === '--review-dir') args.reviewDir = argv[++i];
    else if (arg === '--operator-checklist') args.operatorChecklist = argv[++i];
    else if (arg === '--skip-smoke') args.skipSmoke = true;
    else if (arg === '--report') args.report = argv[++i];
    else if (arg === '--json') args.json = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else throw new Error(`unknown argument: ${arg}`);
  }

  for (const key of ['operator', 'device', 'backendUrl', 'reviewDir', 'operatorChecklist', 'report']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  if (args.reviewDir) args.reviewDir = path.resolve(ROOT, args.reviewDir);
  if (args.operatorChecklist) args.operatorChecklist = path.resolve(ROOT, args.operatorChecklist);
  if (args.report) args.report = path.resolve(ROOT, args.report);
  return args;
}

async function exists(file) {
  try {
    await access(file, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function readTextIfExists(file) {
  if (!(await exists(file))) return '';
  return readFile(file, 'utf8');
}

async function readProductCatalog() {
  const text = await readTextIfExists(STOREKIT_PRODUCT_CATALOG);
  if (!text) return { products: [], requiredReviewFiles: [] };
  return JSON.parse(text);
}

async function readLocalStoreKitConfig() {
  const text = await readTextIfExists(STOREKIT_LOCAL_CONFIG);
  if (!text) return { products: [] };
  return JSON.parse(text);
}

async function readXcodeStoreKitConfig() {
  const text = await readTextIfExists(STOREKIT_XCODE_CONFIG);
  if (!text) return { products: [], nonRenewingSubscriptions: [], settings: {}, version: null };
  return JSON.parse(text);
}

function markdownTableCell(value) {
  return String(value ?? '').replaceAll('|', '\\|').replace(/\s+/g, ' ').trim();
}

function relativeFromRoot(file) {
  if (!file) return '';
  const relative = path.relative(ROOT, file);
  return relative.startsWith('..') ? file : relative;
}

function normalizePathForComparison(value) {
  if (!value) return '';
  return path.resolve(ROOT, String(value)).split(path.sep).join('/');
}

function dateLabelForChecklist(file) {
  const match = String(file || '').match(/20\d{2}-\d{2}-\d{2}/);
  if (match) return match[0];
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function evidencePathHint(reviewDir, review) {
  const fileName = REVIEW_FILE_NAMES[review];
  if (!reviewDir) return `docs/prelaunch/ios-storekit-review-YYYY-MM-DD/${fileName}.{json,png,jpg,jpeg,mp4,mov}`;
  return `${relativeFromRoot(reviewDir)}/${fileName}.{json,png,jpg,jpeg,mp4,mov}`;
}

function storeKitCoverageRows() {
  return STOREKIT_COVERAGE_MATRIX
    .map(item => `| ${[
      markdownTableCell(item.key),
      markdownTableCell(item.type),
      markdownTableCell(item.artifacts.join(', ')),
      markdownTableCell(item.evidence),
    ].join(' | ')} |`)
    .join('\n');
}

export function markdownStoreKitChecklist({ productCatalog, operator, device, backendUrl, reviewDir, checklistFile }) {
  const dateLabel = dateLabelForChecklist(checklistFile);
  const products = (productCatalog.products || []).filter(product => product.requiredForLaunch);
  const requiredReviewFiles = productCatalog.requiredReviewFiles?.length
    ? productCatalog.requiredReviewFiles
    : Object.values(REVIEW_FILE_NAMES);
  const productRows = products
    .map(product => `| ${[
      markdownTableCell(product.productId),
      markdownTableCell(product.appleProductType),
      markdownTableCell(product.nativeOrderKind),
      markdownTableCell(product.backendEndpoint),
      markdownTableCell(product.reviewFile),
    ].join(' | ')} |`)
    .join('\n');
  const reviewRows = REQUIRED_REVIEWS
    .map(review => `| ${[
      markdownTableCell(REVIEW_LABELS[review]),
      markdownTableCell(REVIEW_FILE_NAMES[review]),
      markdownTableCell(evidencePathHint(reviewDir, review)),
      '[ ]',
    ].join(' | ')} |`)
    .join('\n');
  const reviewDirText = reviewDir ? relativeFromRoot(reviewDir) : `docs/prelaunch/ios-storekit-review-${dateLabel}`;
  const reportText = `docs/prelaunch/ios-storekit-evidence-${dateLabel}.json`;
  const checklistText = relativeFromRoot(checklistFile) || `docs/prelaunch/ios-storekit-operator-checklist-${dateLabel}.md`;

  return `# iOS StoreKit Sandbox Operator Checklist (${dateLabel})

> This checklist is operator guidance only. It is not launch evidence until the review files below exist and \`npm run ios:storekit-evidence\` returns GO.

## Run Metadata

- Operator: ${operator ? markdownTableCell(operator) : '<fill before run>'}
- Device / channel: ${device ? markdownTableCell(device) : '<iPhone simulator/device/TestFlight sandbox>'}
- Backend URL: ${backendUrl ? markdownTableCell(backendUrl) : '<production or staging backend URL>'}
- Review directory: \`${reviewDirText}\`
- Product catalog: \`${relativeFromRoot(STOREKIT_PRODUCT_CATALOG)}\`
- Local StoreKit setup: \`${relativeFromRoot(STOREKIT_LOCAL_CONFIG)}\`
- Xcode StoreKit configuration: \`${relativeFromRoot(STOREKIT_XCODE_CONFIG)}\`

## Launch Product Catalog

| Product ID | Apple Type | Native Order | Backend Endpoint | Review File |
| --- | --- | --- | --- | --- |
${productRows}

## Required Review Files

Each evidence file may be \`.json\`, \`.png\`, \`.jpg\`, \`.jpeg\`, \`.mp4\`, or \`.mov\`. JSON files should include at least \`ok\`, \`productIds\`, and the real \`orderId\` / \`transactionId\` / \`originalTransactionId\` captured from the same StoreKit run. The membership evidence must cover all three launch membership Product IDs: ${MEMBERSHIP_PRODUCT_IDS.map(id => `\`${id}\``).join(', ')}. Image/video evidence must be a real screenshot or recording with a valid file signature; empty files, text placeholders, and duplicate review file content reused across StoreKit reviews are rejected. The review directory must also include \`${STOREKIT_READINESS_FILE}\` confirming Apple-IAP-only payment, V1/V2/V3 purchase coverage, restore and unfinished reconciliation, backend Apple signed JWS verification, appAccountToken and Bearer ownership matching, Notifications V2, App Store price source, fulfillment, minor-payment disclosures, \`storekitRun\` metadata for the same sandbox/TestFlight run, and \`fileReviews.<review>.sha256\` values that match the actual StoreKit review files.

| Step | File basename | Expected path | Done |
| --- | --- | --- | --- |
${reviewRows}

Required basenames: ${requiredReviewFiles.map(name => `\`${name}\``).join(', ')}

## Launch Coverage Matrix

Each \`${STOREKIT_READINESS_FILE}\` field must be backed by matching StoreKit review files, matching file sha256 values, transaction/order IDs, and operator notes.

| Field | Type | Required artifact coverage | Evidence note |
| --- | --- | --- | --- |
${storeKitCoverageRows()}

## Operator Steps

- [ ] Confirm App Store Connect or local StoreKit configuration contains exactly the launch Product IDs above.
- [ ] Open \`${relativeFromRoot(STOREKIT_XCODE_CONFIG)}\` in Xcode and attach it to the native app scheme Run Options before local StoreKit Testing.
- [ ] Use \`${relativeFromRoot(STOREKIT_LOCAL_CONFIG)}\` and \`${relativeFromRoot(STOREKIT_XCODE_CONFIG)}\` as the sources when creating or checking App Store Connect products.
- [ ] Open the native iOS app from \`ios-native/QwishNative.xcodeproj\`; do not use WebView / Capacitor for this run.
- [ ] Load the shop and confirm StoreKit returns all launch Product IDs. Save \`${REVIEW_FILE_NAMES.productFetch}\`.
- [ ] Buy V1, V2, and V3 membership tiers through StoreKit 2 and confirm each backend order verifies. Save \`${REVIEW_FILE_NAMES.membershipPurchase}\` with all three membership Product IDs visible or listed.
- [ ] Buy \`com.qwish.coin_pack.100\` through StoreKit 2 and confirm coin delivery. Save \`${REVIEW_FILE_NAMES.coinPackPurchase}\`.
- [ ] Buy \`com.qwish.starshop.set.common\` through StoreKit 2 and confirm the star shop set is delivered. Save \`${REVIEW_FILE_NAMES.starShopPurchase}\`.
- [ ] Buy \`com.qwish.item.rename_card\` through StoreKit 2 and confirm the item is delivered. Save \`${REVIEW_FILE_NAMES.renameCardPurchase}\`.
- [ ] Run restore purchases and confirm current entitlements are loaded. Save \`${REVIEW_FILE_NAMES.restorePurchase}\`.
- [ ] Capture backend verification logs or JSON showing \`orderId\`, \`transactionId\`, \`originalTransactionId\`, \`productId\`, Apple signed JWS verification, \`appAccountToken\`, native Bearer ownership, Notifications V2, idempotency, and fulfillment. Save \`${REVIEW_FILE_NAMES.backendVerification}\`.
- [ ] Record one \`storekitRun.storekitRunSessionId\` for the whole sandbox/TestFlight run and use it for product fetch, all purchases, restore, backend verification, and readiness.
- [ ] Confirm all transactions use the same sandbox/TestFlight account and backend run/deployment before setting \`sameStoreKitRunConfirmed=true\`.
- [ ] Fill \`${STOREKIT_READINESS_FILE}\` after reviewing all StoreKit sandbox materials:

\`\`\`json
{
  "ok": true,
  "reviewer": "<operator>",
  "device": "<iPhone simulator/device/TestFlight sandbox>",
  "backendUrl": "<backend URL>",
  "reviewedAt": "${new Date().toISOString()}",
  "storekitRun": {
    "storekitRunSessionId": "<stable id for this StoreKit sandbox/TestFlight run>",
    "device": "<iPhone simulator/device/TestFlight sandbox>",
    "backendUrl": "<backend URL>",
    "reviewDir": "${reviewDirText}",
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
  "productIds": ${JSON.stringify(LAUNCH_PRODUCT_IDS, null, 4).replace(/\n/g, '\n  ')},
  "reviewedFiles": {
${REQUIRED_REVIEWS.map((review, index) => `    "${review}": "${REVIEW_FILE_NAMES[review]}"${index === REQUIRED_REVIEWS.length - 1 ? '' : ','}`).join('\n')}
  },
  "fileReviews": {
${REQUIRED_REVIEWS.map((review, index) => `    "${review}": {
      "reviewed": true,
      "sha256": "<sha256 of ${REVIEW_FILE_NAMES[review]} review file>",
      "operatorNote": "${REVIEW_LABELS[review]} material reviewed against StoreKit launch requirements."
    }${index === REQUIRED_REVIEWS.length - 1 ? '' : ','}`).join('\n')}
  },
  "checks": {
${REQUIRED_READINESS_CHECKS.map((check, index) => `    "${check}": true${index === REQUIRED_READINESS_CHECKS.length - 1 ? '' : ','}`).join('\n')}
  },
  "defects": {
${REQUIRED_DEFECT_FLAGS.map((flag, index) => `    "${flag}": false${index === REQUIRED_DEFECT_FLAGS.length - 1 ? '' : ','}`).join('\n')}
  }
}
\`\`\`

- [ ] Run the evidence command below and confirm \`ok: true\` before marking checklist items 13, 14, 15, 16, and 28 complete.

## Evidence Command

\`\`\`bash
npm run ios:storekit-evidence -- \\
  --operator "<operator>" \\
  --device "<iPhone simulator/device/TestFlight sandbox>" \\
  --backend-url "<backend URL>" \\
  --review-dir ${reviewDirText} \\
  --operator-checklist ${checklistText} \\
  --report ${reportText} \\
  --json
\`\`\`

## Gate Command

\`\`\`bash
npm run ios:gate -- \\
  --storekit-evidence ${reportText} \\
  --json
\`\`\`
`;
}

async function writeOperatorChecklist(args) {
  const productCatalog = await readProductCatalog();
  await mkdir(path.dirname(args.operatorChecklist), { recursive: true });
  if (await exists(args.operatorChecklist)) {
    return {
      ok: true,
      mode: 'operator-checklist',
      createdAt: new Date().toISOString(),
      operatorChecklist: args.operatorChecklist,
      written: false,
      preserved: true,
      productCatalog: STOREKIT_PRODUCT_CATALOG,
      localStoreKitConfig: STOREKIT_LOCAL_CONFIG,
      xcodeStoreKitConfig: STOREKIT_XCODE_CONFIG,
      productIds: (productCatalog.products || [])
        .filter(product => product.requiredForLaunch)
        .map(product => String(product.productId)),
      requiredReviews: REQUIRED_REVIEWS.length,
      readinessCoverageMatrix: STOREKIT_COVERAGE_MATRIX,
    };
  }
  await writeFile(args.operatorChecklist, markdownStoreKitChecklist({
    productCatalog,
    operator: args.operator,
    device: args.device,
    backendUrl: args.backendUrl,
    reviewDir: args.reviewDir,
    checklistFile: args.operatorChecklist,
  }));
  return {
    ok: true,
    mode: 'operator-checklist',
    createdAt: new Date().toISOString(),
    operatorChecklist: args.operatorChecklist,
    written: true,
    preserved: false,
    productCatalog: STOREKIT_PRODUCT_CATALOG,
    localStoreKitConfig: STOREKIT_LOCAL_CONFIG,
    xcodeStoreKitConfig: STOREKIT_XCODE_CONFIG,
    productIds: (productCatalog.products || [])
      .filter(product => product.requiredForLaunch)
      .map(product => String(product.productId)),
    requiredReviews: REQUIRED_REVIEWS.length,
    readinessCoverageMatrix: STOREKIT_COVERAGE_MATRIX,
  };
}

function collectLocalStoreKitConfigState(localConfig, productCatalog) {
  const requiredProducts = (productCatalog.products || []).filter(product => product.requiredForLaunch);
  const localProducts = Array.isArray(localConfig.products) ? localConfig.products : [];
  const localById = new Map(localProducts.map(product => [String(product.productId), product]));
  const missingProductIds = requiredProducts
    .map(product => String(product.productId))
    .filter(productId => !localById.has(productId));
  const mismatchedProducts = requiredProducts
    .map(product => {
      const local = localById.get(String(product.productId));
      if (!local) return null;
      const mismatches = [
        local.appleProductType === product.appleProductType ? '' : 'appleProductType',
        local.backendEndpoint === product.backendEndpoint ? '' : 'backendEndpoint',
        local.reviewFile === product.reviewFile ? '' : 'reviewFile',
        JSON.stringify(local.fulfillment || null) === JSON.stringify(product.fulfillment || null) ? '' : 'fulfillment',
        local.requiredForLaunch === true ? '' : 'requiredForLaunch',
      ].filter(Boolean);
      return mismatches.length ? { productId: product.productId, mismatches } : null;
    })
    .filter(Boolean);
  return {
    ok: localConfig.bundleIdentifier === 'com.qwish.petparadise'
      && localConfig.backendVerificationEndpoint === '/api/payment/callback/apple-iap'
      && missingProductIds.length === 0
      && mismatchedProducts.length === 0,
    file: STOREKIT_LOCAL_CONFIG,
    bundleIdentifier: localConfig.bundleIdentifier || null,
    backendVerificationEndpoint: localConfig.backendVerificationEndpoint || null,
    currency: localConfig.currency || null,
    productIds: localProducts.filter(product => product.requiredForLaunch).map(product => String(product.productId)),
    missingProductIds,
    mismatchedProducts,
  };
}

function expectedXcodeStoreKitType(product) {
  if (product.appleProductType === 'Consumable') return 'Consumable';
  if (product.appleProductType === 'Non-Consumable') return 'NonConsumable';
  if (product.appleProductType === 'Non-Renewing Subscription') return 'NonRenewingSubscription';
  return product.appleProductType || null;
}

function collectXcodeStoreKitConfigState(xcodeConfig, localConfig, productCatalog) {
  const requiredProducts = (productCatalog.products || []).filter(product => product.requiredForLaunch);
  const xcodeProducts = [
    ...(Array.isArray(xcodeConfig.products) ? xcodeConfig.products : []),
    ...(Array.isArray(xcodeConfig.nonRenewingSubscriptions) ? xcodeConfig.nonRenewingSubscriptions : []),
  ];
  const xcodeById = new Map(xcodeProducts.map(product => [String(product.productID), product]));
  const localById = new Map((localConfig.products || []).map(product => [String(product.productId), product]));
  const missingProductIds = requiredProducts
    .map(product => String(product.productId))
    .filter(productId => !xcodeById.has(productId));
  const mismatchedProducts = requiredProducts
    .map(product => {
      const productId = String(product.productId);
      const xcodeProduct = xcodeById.get(productId);
      const localProduct = localById.get(productId);
      if (!xcodeProduct) return null;
      const expectedType = expectedXcodeStoreKitType(product);
      const mismatches = [
        xcodeProduct.type === expectedType ? '' : 'type',
        xcodeProduct.referenceName === product.referenceName ? '' : 'referenceName',
        localProduct && xcodeProduct.displayPrice === localProduct.displayPrice ? '' : 'displayPrice',
        product.appleProductType === 'Non-Renewing Subscription' && xcodeProduct.subscriptionPeriod !== localProduct?.subscriptionPeriod ? 'subscriptionPeriod' : '',
      ].filter(Boolean);
      return mismatches.length ? { productId, mismatches } : null;
    })
    .filter(Boolean);
  const version = xcodeConfig.version || {};
  return {
    ok: xcodeConfig.identifier === 'QWISHLAUNCH20260605'
      && Number(version.major) >= 2
      && missingProductIds.length === 0
      && mismatchedProducts.length === 0,
    file: STOREKIT_XCODE_CONFIG,
    identifier: xcodeConfig.identifier || null,
    version,
    productIds: xcodeProducts.map(product => String(product.productID)).filter(Boolean),
    missingProductIds,
    mismatchedProducts,
    nonRenewingSubscriptionIds: (xcodeConfig.nonRenewingSubscriptions || []).map(product => String(product.productID)),
    localProductIds: (localConfig.products || []).filter(product => product.requiredForLaunch).map(product => String(product.productId)),
  };
}

function collectFulfillmentContractState(productCatalog, localConfig) {
  const catalogProducts = (productCatalog.products || []).filter(product => product.requiredForLaunch);
  const localById = new Map((localConfig.products || []).map(product => [String(product.productId), product]));
  const errors = [];
  const products = catalogProducts.map(product => {
    const productId = String(product.productId);
    const expected = FULFILLMENT_PROOF_CONTRACT[productId];
    const catalogFulfillment = product.fulfillment || {};
    const localFulfillment = localById.get(productId)?.fulfillment || {};
    const proofFields = Array.isArray(catalogFulfillment.proofFields) ? catalogFulfillment.proofFields.map(String) : [];
    const missingProofFields = (expected?.proofFields || []).filter(field => !proofFields.includes(field));
    const mismatches = [
      expected && catalogFulfillment.kind === expected.kind ? '' : 'kind',
      expected?.tier && catalogFulfillment.tier !== expected.tier ? 'tier' : '',
      expected?.months && catalogFulfillment.months !== expected.months ? 'months' : '',
      expected?.quantity && catalogFulfillment.quantity !== expected.quantity ? 'quantity' : '',
      expected?.setId && catalogFulfillment.setId !== expected.setId ? 'setId' : '',
      expected?.itemId && catalogFulfillment.itemId !== expected.itemId ? 'itemId' : '',
      catalogFulfillment.idempotencyRequired === true ? '' : 'idempotencyRequired',
      missingProofFields.length ? 'proofFields' : '',
      JSON.stringify(localFulfillment) === JSON.stringify(catalogFulfillment) ? '' : 'localFulfillment',
    ].filter(Boolean);
    if (!expected) errors.push(`missing expected fulfillment contract for ${productId}`);
    if (mismatches.length) errors.push(`fulfillment contract mismatch for ${productId}: ${mismatches.join(', ')}`);
    return {
      productId,
      ok: expected && mismatches.length === 0,
      catalogFulfillment,
      localFulfillment,
      missingProofFields,
      mismatches,
    };
  });
  return {
    ok: errors.length === 0 && products.length === LAUNCH_PRODUCT_IDS.length,
    requiredProductIds: LAUNCH_PRODUCT_IDS,
    products,
    errors,
  };
}

function execFilePromise(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    execFile(command, args, options, (error, stdout, stderr) => {
      if (error) {
        error.stdout = stdout;
        error.stderr = stderr;
        reject(error);
      } else {
        resolve({ stdout, stderr });
      }
    });
  });
}

function validHttpUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol);
  } catch {
    return false;
  }
}

async function runCoreSmoke(skipSmoke) {
  if (skipSmoke) {
    return { ok: false, skipped: true, stdout: '', stderr: '', error: 'QwishCoreSmoke was skipped' };
  }
  try {
    const result = await execFilePromise('swift', ['run', 'QwishCoreSmoke'], {
      cwd: IOS_ROOT,
      timeout: 120000,
    });
    return {
      ok: /QwishCoreSmoke passed/.test(`${result.stdout}\n${result.stderr}`),
      skipped: false,
      stdout: result.stdout,
      stderr: result.stderr,
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      skipped: false,
      stdout: err.stdout || '',
      stderr: err.stderr || '',
      error: err?.message || String(err),
    };
  }
}

async function collectSourceState() {
  const storeKitPath = path.join(ROOT, 'ios-native/Sources/QwishCore/QwishStoreKitService.swift');
  const storeKitViewModelPath = path.join(ROOT, 'ios-native/Sources/QwishUI/QwishStoreKitViewModel.swift');
  const smokePath = path.join(ROOT, 'ios-native/Sources/QwishCoreSmoke/main.swift');
  const uiSmokePath = path.join(ROOT, 'ios-native/Sources/QwishUISmoke/main.swift');
  const backendPath = path.join(ROOT, 'server/routes/payment-callbacks.mjs');
  const backendVerifierPath = path.join(ROOT, 'server/store/apple-iap-verifier.mjs');
  const readmePath = path.join(ROOT, 'ios-native/README.md');
  const uiPath = path.join(ROOT, 'ios-native/Sources/QwishUI/QwishNativeScreens.swift');
  const productCatalog = await readProductCatalog();
  const localStoreKitConfig = await readLocalStoreKitConfig();
  const xcodeStoreKitConfig = await readXcodeStoreKitConfig();
  const storeKit = await readTextIfExists(storeKitPath);
  const storeKitViewModel = await readTextIfExists(storeKitViewModelPath);
  const smoke = await readTextIfExists(smokePath);
  const uiSmoke = await readTextIfExists(uiSmokePath);
  const backend = await readTextIfExists(backendPath);
  const backendVerifier = await readTextIfExists(backendVerifierPath);
  const readme = await readTextIfExists(readmePath);
  const ui = await readTextIfExists(uiPath);
  const requiredProductIds = (productCatalog.products || [])
    .filter(product => product.requiredForLaunch)
    .map(product => String(product.productId));
  const productIds = requiredProductIds.filter(id => storeKit.includes(id) || (
    id === 'com.qwish.coin_pack.100' && /coinPack\(100\)/.test(storeKit)
  ) || (
    id === 'com.qwish.starshop.set.common' && /starShopSet\("common"\)/.test(storeKit)
  ));
  const localStoreKitConfigState = collectLocalStoreKitConfigState(localStoreKitConfig, productCatalog);
  const xcodeStoreKitConfigState = collectXcodeStoreKitConfigState(xcodeStoreKitConfig, localStoreKitConfig, productCatalog);
  const fulfillmentContract = collectFulfillmentContractState(productCatalog, localStoreKitConfig);
  return {
    files: { storeKit: storeKitPath, storeKitViewModel: storeKitViewModelPath, smoke: smokePath, uiSmoke: uiSmokePath, backend: backendPath, backendVerifier: backendVerifierPath, readme: readmePath, ui: uiPath, productCatalog: STOREKIT_PRODUCT_CATALOG, localStoreKitConfig: STOREKIT_LOCAL_CONFIG, xcodeStoreKitConfig: STOREKIT_XCODE_CONFIG },
    productCatalog: {
      ok: productCatalog.bundleIdentifier === 'com.qwish.petparadise'
        && requiredProductIds.length >= 6
        && requiredProductIds.includes('com.qwish.starshop.set.common')
        && !requiredProductIds.some(id => /starshop\.set\.(starter|spring)/.test(id))
        && fulfillmentContract.ok === true,
      bundleIdentifier: productCatalog.bundleIdentifier || null,
      requiredProductIds,
      requiredReviewFiles: productCatalog.requiredReviewFiles || [],
    },
    localStoreKitConfig: localStoreKitConfigState,
    xcodeStoreKitConfig: xcodeStoreKitConfigState,
    fulfillmentContract,
    storeKit2: /import StoreKit/.test(storeKit)
      && /QwishStoreKitService/.test(storeKit)
      && /Product\.products/.test(storeKit)
      && /purchaseAndVerify/.test(storeKit)
      && /Transaction\.currentEntitlements/.test(storeKit)
      && /Transaction\.updates/.test(storeKit)
      && /verification\.jwsRepresentation/.test(storeKit)
      && /\.appAccountToken\(appAccountToken\)/.test(storeKit)
      && /guard let backend = try await verifyWithBackend\(orderId: orderId, transaction: verified\), backend\.ok else/.test(storeKit)
      && /verifyAppleIAP/.test(storeKit),
    appleIapOrderCreation: /QwishAppleIAPOrderKind/.test(storeKit)
      && /createAppleIAPOrder/.test(storeKit)
      && /createMembershipAppleIAPOrder/.test(storeKit)
      && /createCoinPackAppleIAPOrder/.test(storeKit)
      && /createStarShopSetAppleIAPOrder/.test(storeKit)
      && /createRenameCardAppleIAPOrder/.test(storeKit)
      && /paymentProvider: String = "apple-iap"/.test(storeKit)
      && /purchase\(_ product: Product, for kind: QwishAppleIAPOrderKind\)/.test(storeKit),
    backendAppleIap: /\/api\/payment\/callback\/apple-iap/.test(backend)
      && /verifyAppleSignedTransaction/.test(backend)
      && /appleAppAccountToken/.test(backend)
      && /validateAppleSignedTransactionForOrder/.test(backend)
      && /fulfillOrderInline/.test(backend)
      && !/verifyReceipt|IAP_SHARED_SECRET|receiptData/.test(backend)
      && /@apple\/app-store-server-library/.test(backendVerifier)
      && /verifyAndDecodeTransaction/.test(backendVerifier)
      && /AppleRootCA-G2\.cer/.test(backendVerifier)
      && /AppleRootCA-G3\.cer/.test(backendVerifier),
    uiAppleOnly: /App Store 商品/.test(ui)
      && /Apple In-App Purchase/.test(ui)
      && /iOS 数字商品仅通过 Apple In-App Purchase 购买/.test(ui)
      && !/微信|支付宝|钱包抵扣|测试支付/.test(ui),
    nativeStoreKitUi: /QwishStoreKitViewModel/.test(storeKitViewModel)
      && /loadProducts/.test(storeKitViewModel)
      && /restorePurchases/.test(storeKitViewModel)
      && /startTransactionListener/.test(storeKitViewModel)
      && /confirmTransactionWithBackend/.test(storeKitViewModel)
      && /storeKitService\.purchase\(product, for: kind\)/.test(storeKitViewModel)
      && /storeKit\.startTransactionListener\(\)/.test(ui)
      && /QwishStoreKitProductsSection/.test(ui)
      && /QwishIAPActionRow/.test(ui)
      && /\.membership\(tier:/.test(ui)
      && /\.coinPack\(quantity:/.test(ui)
      && /QwishAppleIAPOrderKind\.starShopSet|\.starShopSet\(setId:/.test(ui)
      && /\.renameCard/.test(ui)
      && /QwishStoreKitViewModel/.test(uiSmoke)
      && /star-shop-common.*com\.qwish\.starshop\.set\.common/s.test(uiSmoke),
    readmeDocumentsStoreKit: /StoreKit 2 product IDs/.test(readme)
      && /\/api\/payment\/callback\/apple-iap/.test(readme),
    smokeCoversIap: /testIapProductCatalog/.test(smoke)
      && /testAppleIAPVerificationRequest/.test(smoke),
    productIds,
    missingProductIds: requiredProductIds.filter(id => !productIds.includes(id)),
  };
}

function jsonArrayStrings(value) {
  return Array.isArray(value) ? value.map(item => String(item)).filter(Boolean) : [];
}

function productIdsFromReviewPayload(payload) {
  return [
    ...jsonArrayStrings(payload.productIds),
    ...jsonArrayStrings(payload.restoredProductIds),
    ...jsonArrayStrings(payload.purchasedProductIds),
    payload.productId ? String(payload.productId) : '',
  ].filter(Boolean);
}

function includesEvery(values, required) {
  return required.every(item => values.includes(item));
}

function includesAny(values, required) {
  return required.some(item => values.includes(item));
}

function hasTransactionProof(payload) {
  return Boolean(payload.transactionId || payload.orderId || payload.originalTransactionId);
}

function payloadValue(payload, field) {
  if (Object.prototype.hasOwnProperty.call(payload, field)) return payload[field];
  if (payload.fulfillment && Object.prototype.hasOwnProperty.call(payload.fulfillment, field)) return payload.fulfillment[field];
  return undefined;
}

function fulfilledProducts(payload) {
  if (Array.isArray(payload.fulfillments)) return payload.fulfillments;
  if (Array.isArray(payload.productFulfillments)) return payload.productFulfillments;
  return [];
}

function fulfillmentFor(payload, productId) {
  if (payload.fulfillment && typeof payload.fulfillment === 'object' && String(payload.fulfillment.productId || '') === productId) {
    return payload.fulfillment;
  }
  return fulfilledProducts(payload).find(item => String(item?.productId || '') === productId) || payload;
}

function hasValue(value) {
  if (Array.isArray(value)) return value.length > 0;
  return value !== null && value !== undefined && String(value).trim() !== '';
}

function hasSignedTransactionProof(payload) {
  return payload.signedTransactionInfoCaptured === true
    || payload.signedTransactionInfoSubmitted === true
    || payload.jwsRepresentationCaptured === true
    || hasValue(payload.signedTransactionInfo);
}

function validateFulfillmentProof(payload, productId) {
  const contract = FULFILLMENT_PROOF_CONTRACT[productId];
  if (!contract) return [`missing fulfillment contract for ${productId}`];
  const proof = fulfillmentFor(payload, productId);
  const errors = [];
  if (payload.fulfilled !== true && payload.fulfillment !== 'fulfilled' && proof.fulfilled !== true && proof.fulfillment !== 'fulfilled' && proof.delivered !== true) {
    errors.push(`${productId} fulfillment must be fulfilled or delivered`);
  }
  if (payload.idempotencyReviewed !== true && payload.idempotent !== true && proof.idempotencyReviewed !== true && proof.idempotent !== true) {
    errors.push(`${productId} idempotencyReviewed or idempotent must be true`);
  }
  for (const field of contract.proofFields) {
    if (!hasValue(payloadValue(proof, field))) errors.push(`${productId} fulfillment proof missing ${field}`);
  }
  if (!hasSignedTransactionProof(proof) && !hasSignedTransactionProof(payload)) {
    errors.push(`${productId} fulfillment proof missing signedTransactionInfoCaptured`);
  }
  if (contract.tier && payloadValue(proof, 'membershipTier') !== contract.tier) {
    errors.push(`${productId} membershipTier must be ${contract.tier}`);
  }
  if (contract.quantity && Number(payloadValue(proof, contract.kind === 'coinPack' ? 'coinDelta' : 'itemQuantity')) !== contract.quantity) {
    errors.push(`${productId} quantity proof must be ${contract.quantity}`);
  }
  if (contract.setId && payloadValue(proof, 'setId') !== contract.setId) {
    errors.push(`${productId} setId must be ${contract.setId}`);
  }
  if (contract.itemId && payloadValue(proof, 'itemId') !== contract.itemId) {
    errors.push(`${productId} itemId must be ${contract.itemId}`);
  }
  return errors;
}

function validateReviewJson(review, payload) {
  const productIds = productIdsFromReviewPayload(payload);
  const errors = [];
  if (payload.ok !== true) errors.push('ok must be true');
  if (review === 'productFetch' && !includesEvery(productIds, LAUNCH_PRODUCT_IDS)) {
    errors.push(`productIds must include all launch products: ${LAUNCH_PRODUCT_IDS.join(', ')}`);
  }
  if (review === 'membershipPurchase') {
    if (!includesEvery(productIds, MEMBERSHIP_PRODUCT_IDS)) {
      errors.push(`productIds must include all launch membership products: ${MEMBERSHIP_PRODUCT_IDS.join(', ')}`);
    }
    if (!hasTransactionProof(payload)) errors.push('membership purchase JSON must include transactionId, originalTransactionId, or orderId');
    for (const productId of MEMBERSHIP_PRODUCT_IDS) {
      errors.push(...validateFulfillmentProof(payload, productId));
    }
  }
  if (review === 'coinPackPurchase') {
    if (!productIds.includes('com.qwish.coin_pack.100')) errors.push('productIds must include com.qwish.coin_pack.100');
    if (!hasTransactionProof(payload)) errors.push('coin pack purchase JSON must include transactionId, originalTransactionId, or orderId');
    errors.push(...validateFulfillmentProof(payload, 'com.qwish.coin_pack.100'));
  }
  if (review === 'starShopPurchase') {
    if (!productIds.includes('com.qwish.starshop.set.common')) errors.push('productIds must include com.qwish.starshop.set.common');
    if (!hasTransactionProof(payload)) errors.push('star shop purchase JSON must include transactionId, originalTransactionId, or orderId');
    errors.push(...validateFulfillmentProof(payload, 'com.qwish.starshop.set.common'));
  }
  if (review === 'renameCardPurchase') {
    if (!productIds.includes('com.qwish.item.rename_card')) errors.push('productIds must include com.qwish.item.rename_card');
    if (!hasTransactionProof(payload)) errors.push('rename card purchase JSON must include transactionId, originalTransactionId, or orderId');
    errors.push(...validateFulfillmentProof(payload, 'com.qwish.item.rename_card'));
  }
  if (review === 'restorePurchase' && productIds.length === 0) {
    errors.push('restore purchase JSON must include restoredProductIds or productIds');
  }
  if (review === 'backendVerification') {
    if (!includesAny(productIds, LAUNCH_PRODUCT_IDS)) errors.push('backend verification JSON must include a launch productId');
    if (!payload.transactionId) errors.push('backend verification JSON must include transactionId');
    if (!payload.originalTransactionId) errors.push('backend verification JSON must include originalTransactionId');
    if (!payload.orderId) errors.push('backend verification JSON must include orderId');
    if (!hasSignedTransactionProof(payload)) errors.push('backend verification JSON must confirm signedTransactionInfo was submitted');
    if (payload.productIdMatched !== true && payload.receiptProductMatched !== true && payload.storeKitProductMatched !== true) {
      errors.push('backend verification JSON must confirm productIdMatched=true');
    }
    if (payload.transactionIdMatched !== true && payload.receiptTransactionMatched !== true && payload.storeKitTransactionMatched !== true) {
      errors.push('backend verification JSON must confirm transactionIdMatched=true');
    }
    if (payload.originalTransactionIdMatched !== true && payload.receiptOriginalTransactionMatched !== true && payload.storeKitOriginalTransactionMatched !== true) {
      errors.push('backend verification JSON must confirm originalTransactionIdMatched=true');
    }
    if (!(payload.backendVerified === true || payload.verified === true || payload.receiptVerified === true)) {
      errors.push('backend verification JSON must include backendVerified=true, verified=true, or legacy receiptVerified=true');
    }
    if (payload.signedTransactionVerified !== true) errors.push('backend verification JSON must include signedTransactionVerified=true');
    if (payload.appAccountTokenMatched !== true) errors.push('backend verification JSON must include appAccountTokenMatched=true');
    if (payload.nativeBearerOwnerMatched !== true) errors.push('backend verification JSON must include nativeBearerOwnerMatched=true');
    if (payload.serverNotificationsV2Reviewed !== true) errors.push('backend verification JSON must include serverNotificationsV2Reviewed=true');
    if (!(payload.fulfilled === true || payload.fulfillment === 'fulfilled')) {
      errors.push('backend verification JSON must include fulfilled=true or fulfillment="fulfilled"');
    }
    if (!(payload.idempotencyReviewed === true || payload.idempotent === true || payload.alreadyPaid === true || payload.duplicate === true)) {
      errors.push('backend verification JSON must include idempotencyReviewed=true, idempotent=true, alreadyPaid=true, or duplicate=true');
    }
  }
  return { ok: errors.length === 0, productIds, errors };
}

async function imageDimensions(file) {
  try {
    const { stdout } = await execFilePromise('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file], { timeout: 10000 });
    const width = Number(stdout.match(/pixelWidth:\s*([0-9.]+)/)?.[1] || 0);
    const height = Number(stdout.match(/pixelHeight:\s*([0-9.]+)/)?.[1] || 0);
    return { width, height, ok: width > 0 && height > 0 };
  } catch {
    return { width: 0, height: 0, ok: false };
  }
}

async function readFileHeader(file, byteLength = 32) {
  const handle = await open(file, 'r');
  try {
    const buffer = Buffer.alloc(byteLength);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

async function fileSha256(file) {
  return createHash('sha256').update(await readFile(file)).digest('hex');
}

function hasPngSignature(header) {
  const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return header.length >= pngSignature.length && header.subarray(0, pngSignature.length).equals(pngSignature);
}

function hasJpegSignature(header) {
  return header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
}

function hasMp4MovSignature(header) {
  return header.length >= 12 && header.subarray(4, 8).toString('ascii') === 'ftyp';
}

function reviewImageDimensionsOk(width, height) {
  return (width >= MIN_REVIEW_IMAGE_WIDTH && height >= MIN_REVIEW_IMAGE_HEIGHT)
    || (width >= MIN_REVIEW_IMAGE_HEIGHT && height >= MIN_REVIEW_IMAGE_WIDTH);
}

async function validateReviewMediaFile(file) {
  const extension = path.extname(file).toLowerCase();
  try {
    const fileStat = await stat(file);
    const sha256 = await fileSha256(file);
    if (!fileStat.isFile()) {
      return {
        extension,
        mediaType: 'file',
        bytes: 0,
        sha256: null,
        validSignature: false,
        width: 0,
        height: 0,
        dimensionsOk: false,
        ok: false,
        error: 'review path is not a file',
      };
    }
    const header = await readFileHeader(file);
    const isImage = ['.png', '.jpg', '.jpeg'].includes(extension);
    const isVideo = ['.mp4', '.mov'].includes(extension);
    const signatureOk = extension === '.png'
      ? hasPngSignature(header)
      : extension === '.jpg' || extension === '.jpeg'
        ? hasJpegSignature(header)
        : isVideo
          ? hasMp4MovSignature(header)
          : false;
    const dimensions = isImage && signatureOk ? await imageDimensions(file) : { width: 0, height: 0, ok: false };
    const dimensionsOk = isImage ? dimensions.ok && reviewImageDimensionsOk(dimensions.width, dimensions.height) : isVideo;
    const errors = [
      fileStat.size > 0 ? '' : 'review file is empty',
      signatureOk ? '' : `invalid ${extension.slice(1).toUpperCase()} signature`,
      isImage && signatureOk && !dimensions.ok ? 'image dimensions could not be read' : '',
      isImage && signatureOk && dimensions.ok && !dimensionsOk
        ? `image dimensions below ${MIN_REVIEW_IMAGE_WIDTH}x${MIN_REVIEW_IMAGE_HEIGHT}`
        : '',
    ].filter(Boolean);
    return {
      extension,
      mediaType: isVideo ? 'video' : isImage ? 'image' : 'unknown',
      bytes: fileStat.size,
      sha256,
      validSignature: signatureOk,
      width: dimensions.width,
      height: dimensions.height,
      dimensionsOk,
      ok: errors.length === 0,
      error: errors.length ? errors.join('; ') : null,
    };
  } catch (err) {
    return {
      extension,
      mediaType: 'unknown',
      bytes: 0,
      sha256: null,
      validSignature: false,
      width: 0,
      height: 0,
      dimensionsOk: false,
      ok: false,
      error: err?.message || String(err),
    };
  }
}

async function reviewFileState(reviewDir, review) {
  const baseName = REVIEW_FILE_NAMES[review];
  if (!reviewDir) {
    return { review, file: null, present: false, parsedJson: false, ok: false, error: null, extension: null, bytes: 0 };
  }
  if (!(await exists(reviewDir))) {
    return { review, file: path.join(reviewDir, `${baseName}.json`), present: false, parsedJson: false, ok: false, error: null, extension: '.json', bytes: 0 };
  }
  const entries = await readdir(reviewDir);
  const found = entries
    .map(name => path.join(reviewDir, name))
    .find(file => REVIEW_EXTENSIONS.includes(path.extname(file).toLowerCase()) && path.basename(file, path.extname(file)) === baseName);
  if (!found) {
    return { review, file: path.join(reviewDir, `${baseName}.json`), present: false, parsedJson: false, ok: false, error: null, extension: '.json', bytes: 0 };
  }
  const extension = path.extname(found).toLowerCase();
  if (extension !== '.json') {
    const media = await validateReviewMediaFile(found);
    return {
      review,
      file: found,
      present: true,
      parsedJson: false,
      ok: media.ok,
      extension,
      mediaType: media.mediaType,
      bytes: media.bytes,
      sha256: media.sha256,
      validSignature: media.validSignature,
      width: media.width,
      height: media.height,
      dimensionsOk: media.dimensionsOk,
      error: media.error,
    };
  }
  try {
    const fileStat = await stat(found);
    const sha256 = await fileSha256(found);
    const payload = JSON.parse(await readFile(found, 'utf8'));
    const validation = validateReviewJson(review, payload);
    return {
      review,
      file: found,
      present: true,
      parsedJson: true,
      ok: validation.ok,
      extension,
      bytes: fileStat.size,
      sha256,
      productIds: validation.productIds,
      transactionId: payload.transactionId ? String(payload.transactionId) : null,
      orderId: payload.orderId ? String(payload.orderId) : null,
      validationErrors: validation.errors,
      error: validation.errors.length ? validation.errors.join('; ') : null,
    };
  } catch (err) {
    return { review, file: found, present: true, parsedJson: false, ok: false, extension, bytes: 0, error: err?.message || String(err) };
  }
}

async function collectReviewState(reviewDir) {
  const items = await Promise.all(REQUIRED_REVIEWS.map(review => reviewFileState(reviewDir, review)));
  return {
    items,
    reviewed: Object.fromEntries(items.map(item => [item.review, item.ok === true])),
  };
}

function duplicateReviewGroups(reviewItems) {
  const byHash = new Map();
  for (const item of reviewItems || []) {
    if (item?.ok !== true || !item.sha256) continue;
    const group = byHash.get(item.sha256) || [];
    group.push(item.review);
    byHash.set(item.sha256, group);
  }
  return [...byHash.values()]
    .filter(group => group.length > 1)
    .map(group => group.sort());
}

function readinessFileReviewErrors(fileReviews, reviewItems) {
  const reviewByName = Object.fromEntries((reviewItems || []).map(item => [item.review, item]));
  const errors = [];
  for (const review of REQUIRED_REVIEWS) {
    const fileReview = fileReviews?.[review];
    const reviewItem = reviewByName[review];
    if (!fileReview || typeof fileReview !== 'object') {
      errors.push(`${review} fileReview is required`);
      continue;
    }
    if (fileReview.reviewed !== true) {
      errors.push(`${review} fileReview.reviewed must be true`);
    }
    if (!reviewItem?.sha256) {
      errors.push(`${review} review file sha256 is unavailable for fileReview binding`);
    } else if (String(fileReview.sha256 || '').trim() !== reviewItem.sha256) {
      errors.push(`${review} fileReview.sha256 must match`);
    }
    if (String(fileReview.operatorNote || '').trim().length < 12) {
      errors.push(`${review} fileReview.operatorNote must describe the StoreKit observation`);
    }
  }
  return errors;
}

function looksLikePlaceholder(value) {
  return /<|>|\b(todo|tbd|placeholder|fill|example|sample|demo)\b/i.test(String(value || ''));
}

function storeKitRunMetadataErrors(storekitRun, expectedDevice, expectedBackendUrl, expectedReviewDir) {
  const errors = [];
  if (!storekitRun || typeof storekitRun !== 'object') {
    return REQUIRED_RUN_METADATA.map(field => `storekitRun.${field} is required`);
  }
  const storekitRunSessionId = String(storekitRun.storekitRunSessionId || '').trim();
  const device = String(storekitRun.device || '').trim();
  const backendUrl = String(storekitRun.backendUrl || '').trim();
  const reviewDir = String(storekitRun.reviewDir || '').trim();
  const sandboxAccount = String(storekitRun.sandboxAccount || '').trim();
  const storekitEnvironment = String(storekitRun.storekitEnvironment || '').trim();
  const appBuild = String(storekitRun.appBuild || '').trim();
  const appCommit = String(storekitRun.appCommit || '').trim();
  const backendRunId = String(storekitRun.backendRunId || '').trim();
  const startedAt = String(storekitRun.startedAt || '').trim();
  const completedAt = String(storekitRun.completedAt || '').trim();
  const startedMs = Date.parse(startedAt);
  const completedMs = Date.parse(completedAt);
  const allowedEnvironments = ['local-storekit', 'sandbox', 'testflight-sandbox'];
  if (storekitRunSessionId.length < 8 || looksLikePlaceholder(storekitRunSessionId)) {
    errors.push('storekitRun.storekitRunSessionId must be a real stable id with at least 8 characters');
  }
  if (device !== expectedDevice || looksLikePlaceholder(device)) {
    errors.push(`storekitRun.device must match --device ${expectedDevice}`);
  }
  if (backendUrl !== expectedBackendUrl || !validHttpUrl(backendUrl)) {
    errors.push(`storekitRun.backendUrl must match --backend-url ${expectedBackendUrl}`);
  }
  if (!reviewDir || normalizePathForComparison(reviewDir) !== normalizePathForComparison(expectedReviewDir) || looksLikePlaceholder(reviewDir)) {
    errors.push(`storekitRun.reviewDir must match --review-dir ${relativeFromRoot(expectedReviewDir)}`);
  }
  if (sandboxAccount.length < 4 || looksLikePlaceholder(sandboxAccount)) {
    errors.push('storekitRun.sandboxAccount must identify the sandbox/TestFlight account used for the run');
  }
  if (!allowedEnvironments.includes(storekitEnvironment)) {
    errors.push(`storekitRun.storekitEnvironment must be one of: ${allowedEnvironments.join(', ')}`);
  }
  if (appBuild.length < 2 || looksLikePlaceholder(appBuild)) {
    errors.push('storekitRun.appBuild must identify the reviewed native build');
  }
  if (!/^[a-f0-9]{7,40}$/i.test(appCommit) || looksLikePlaceholder(appCommit)) {
    errors.push('storekitRun.appCommit must be a real git commit hash for the reviewed native build');
  }
  if (backendRunId.length < 6 || looksLikePlaceholder(backendRunId)) {
    errors.push('storekitRun.backendRunId must identify the backend deployment/run/log set used for verification');
  }
  if (!Number.isFinite(startedMs)) {
    errors.push('storekitRun.startedAt must be an ISO timestamp');
  }
  if (!Number.isFinite(completedMs)) {
    errors.push('storekitRun.completedAt must be an ISO timestamp');
  }
  if (Number.isFinite(startedMs) && Number.isFinite(completedMs) && completedMs <= startedMs) {
    errors.push('storekitRun.completedAt must be after storekitRun.startedAt');
  }
  if (storekitRun.sameStoreKitRunConfirmed !== true) {
    errors.push('storekitRun.sameStoreKitRunConfirmed must be true');
  }
  if (storekitRun.allTransactionsFromSameAccount !== true) {
    errors.push('storekitRun.allTransactionsFromSameAccount must be true');
  }
  return errors;
}

async function storeKitReadinessState(reviewDir, expectedDevice, expectedBackendUrl, reviewItems = []) {
  const file = reviewDir ? path.join(reviewDir, STOREKIT_READINESS_FILE) : null;
  const baseState = {
    file,
    present: false,
    ok: false,
    reviewer: null,
    device: null,
    backendUrl: null,
    reviewedAt: null,
    requiredRunMetadata: REQUIRED_RUN_METADATA,
    storekitRun: {},
    productIds: [],
    reviewedFiles: {},
    fileReviews: {},
    checks: {},
    defects: {},
    errors: [],
  };
  if (!file) return { ...baseState, errors: [`missing ${STOREKIT_READINESS_FILE}`] };
  if (!(await exists(file))) return { ...baseState, errors: [`missing ${STOREKIT_READINESS_FILE}`] };

  let payload;
  try {
    payload = JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    return { ...baseState, present: true, errors: [`invalid ${STOREKIT_READINESS_FILE}: ${err?.message || String(err)}`] };
  }

  const productIds = productIdsFromReviewPayload(payload);
  const declaredRunMetadata = Array.isArray(payload?.requiredRunMetadata)
    ? payload.requiredRunMetadata.map(String)
    : [];
  const storekitRun = payload?.storekitRun && typeof payload.storekitRun === 'object' ? payload.storekitRun : {};
  const reviewedFiles = payload?.reviewedFiles && typeof payload.reviewedFiles === 'object' ? payload.reviewedFiles : {};
  const fileReviews = payload?.fileReviews && typeof payload.fileReviews === 'object' ? payload.fileReviews : {};
  const checks = payload?.checks && typeof payload.checks === 'object' ? payload.checks : {};
  const defects = payload?.defects && typeof payload.defects === 'object' ? payload.defects : {};
  const missingReviewedFiles = REQUIRED_REVIEWS
    .filter(review => String(reviewedFiles[review] || '') !== REVIEW_FILE_NAMES[review]);
  const invalidFileReviews = readinessFileReviewErrors(fileReviews, reviewItems);
  const missingChecks = REQUIRED_READINESS_CHECKS.filter(check => checks[check] !== true);
  const failedDefects = REQUIRED_DEFECT_FLAGS.filter(flag => defects[flag] !== false);
  const missingRunMetadata = REQUIRED_RUN_METADATA.filter(field => !declaredRunMetadata.includes(field));
  const invalidStoreKitRun = storeKitRunMetadataErrors(storekitRun, expectedDevice, expectedBackendUrl, reviewDir);
  const missingProductIds = LAUNCH_PRODUCT_IDS.filter(productId => !productIds.includes(productId));
  const reviewedAt = String(payload?.reviewedAt || '');
  const reviewedAtOk = reviewedAt.length > 0 && Number.isFinite(Date.parse(reviewedAt));
  const errors = [
    payload?.ok === true ? '' : 'StoreKit readiness ok must be true',
    String(payload?.reviewer || '').trim().length >= 2 ? '' : 'StoreKit readiness reviewer is required',
    payload?.device === expectedDevice ? '' : `StoreKit readiness device must match --device ${expectedDevice}`,
    payload?.backendUrl === expectedBackendUrl ? '' : `StoreKit readiness backendUrl must match --backend-url ${expectedBackendUrl}`,
    reviewedAtOk ? '' : 'StoreKit readiness reviewedAt must be an ISO timestamp',
    missingRunMetadata.length ? `StoreKit readiness requiredRunMetadata missing: ${missingRunMetadata.join(', ')}` : '',
    invalidStoreKitRun.length ? `StoreKit readiness storekitRun metadata invalid: ${invalidStoreKitRun.join('; ')}` : '',
    missingProductIds.length ? `StoreKit readiness productIds missing launch products: ${missingProductIds.join(', ')}` : '',
    missingReviewedFiles.length ? `StoreKit readiness reviewedFiles missing or mismatched: ${missingReviewedFiles.join(', ')}` : '',
    invalidFileReviews.length ? `StoreKit readiness fileReviews invalid: ${invalidFileReviews.join('; ')}` : '',
    missingChecks.length ? `StoreKit readiness checks must be true: ${missingChecks.join(', ')}` : '',
    failedDefects.length ? `StoreKit readiness defects must be false: ${failedDefects.join(', ')}` : '',
  ].filter(Boolean);

  return {
    file,
    present: true,
    ok: errors.length === 0,
    reviewer: String(payload?.reviewer || '').trim() || null,
    device: payload?.device || null,
    backendUrl: payload?.backendUrl || null,
    reviewedAt: payload?.reviewedAt || null,
    requiredRunMetadata: declaredRunMetadata,
    storekitRun,
    productIds,
    reviewedFiles,
    fileReviews,
    checks,
    defects,
    errors,
  };
}

export async function collectIosStoreKitEvidence(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };
  if (args.operatorChecklist && !args.report) return writeOperatorChecklist(args);

  const [source, smoke, reviews] = await Promise.all([
    collectSourceState(),
    runCoreSmoke(args.skipSmoke),
    collectReviewState(args.reviewDir),
  ]);
  const storeKitReadiness = await storeKitReadinessState(args.reviewDir, args.device, args.backendUrl, reviews.items);
  let operatorChecklist = null;
  if (args.operatorChecklist) {
    const checklistResult = await writeOperatorChecklist(args);
    operatorChecklist = checklistResult.operatorChecklist;
  }
  const reviewed = reviews.reviewed;
  const invalidReviewFiles = reviews.items
    .filter(item => item.present && item.ok !== true)
    .map(item => `${REVIEW_FILE_NAMES[item.review]}: ${item.error || 'invalid review file'}`);
  const reviewByName = Object.fromEntries(reviews.items.map(item => [item.review, item]));
  const missingReviewFiles = names => names
    .filter(name => reviewByName[name]?.present !== true)
    .map(name => REVIEW_FILE_NAMES[name]);
  const sandboxPurchase = ['membershipPurchase', 'coinPackPurchase', 'starShopPurchase', 'renameCardPurchase']
    .every(name => reviewed[name] === true);
  const restorePurchase = reviewed.restorePurchase === true;
  const backendVerified = reviewed.backendVerification === true;
  const productFetch = reviewed.productFetch === true;
  const duplicateReviewFiles = duplicateReviewGroups(reviews.items);
  const errors = [
    String(args.operator || '').trim().length < 2 ? 'missing --operator' : '',
    String(args.device || '').trim().length < 4 ? 'missing --device simulator/device note' : '',
    !validHttpUrl(args.backendUrl) ? 'missing or invalid --backend-url' : '',
    smoke.ok ? '' : `QwishCoreSmoke did not pass${smoke.error ? `: ${smoke.error}` : ''}`,
    source.storeKit2 ? '' : 'StoreKit 2 native source is incomplete',
    source.appleIapOrderCreation ? '' : 'Apple IAP native order creation source is incomplete',
    source.backendAppleIap ? '' : 'backend Apple IAP signed JWS verification source is incomplete',
    source.uiAppleOnly ? '' : 'native shop source does not clearly use Apple IAP only',
    source.nativeStoreKitUi ? '' : 'native StoreKit shop UI/view-model source is incomplete',
    source.readmeDocumentsStoreKit ? '' : 'ios-native README does not document StoreKit product ids/backend callback',
    source.smokeCoversIap ? '' : 'QwishCoreSmoke does not cover IAP product catalog/backend verification request',
    source.productCatalog.ok ? '' : 'StoreKit product catalog is missing or inconsistent',
    source.localStoreKitConfig.ok ? '' : 'local StoreKit setup config is missing or inconsistent',
    source.xcodeStoreKitConfig.ok ? '' : 'Xcode StoreKit configuration is missing or inconsistent',
    source.fulfillmentContract.ok ? '' : `StoreKit fulfillment contract is missing or inconsistent: ${source.fulfillmentContract.errors.join('; ')}`,
    source.missingProductIds.length ? `missing StoreKit product IDs in source: ${source.missingProductIds.join(', ')}` : '',
    productFetch || reviewByName.productFetch?.present ? '' : 'missing StoreKit product fetch sandbox review file',
    sandboxPurchase || missingReviewFiles(['membershipPurchase', 'coinPackPurchase', 'starShopPurchase', 'renameCardPurchase']).length === 0
      ? ''
      : `missing sandbox purchase review files: ${missingReviewFiles(['membershipPurchase', 'coinPackPurchase', 'starShopPurchase', 'renameCardPurchase']).join(', ')}`,
    restorePurchase || reviewByName.restorePurchase?.present ? '' : 'missing restore purchase sandbox review file',
    backendVerified || reviewByName.backendVerification?.present ? '' : 'missing backend Apple IAP verification review file',
    invalidReviewFiles.length ? `invalid StoreKit review files: ${invalidReviewFiles.join('; ')}` : '',
    duplicateReviewFiles.length ? `duplicate StoreKit review files: ${duplicateReviewFiles.map(group => group.join('=')).join(', ')}` : '',
    storeKitReadiness.ok ? '' : `StoreKit readiness attestation failed: ${storeKitReadiness.errors.join('; ')}`,
  ].filter(Boolean);
  const ok = errors.length === 0;
  const result = {
    ok,
    createdAt: new Date().toISOString(),
    checklist: {
      items: [13, 14, 15, 16, 28],
      satisfiedByThisEvidence: ok,
    },
    operator: String(args.operator || '').trim() || null,
    device: String(args.device || '').trim() || null,
    backendUrl: args.backendUrl || null,
    storeKit2: source.storeKit2,
    sandboxPurchase,
    restorePurchase,
    backendVerified,
    productIds: source.productIds,
    missingProductIds: source.missingProductIds,
    operatorChecklist,
    reviewed,
    reviewDir: args.reviewDir || null,
    reviewFiles: reviews.items,
    duplicateReviewFiles,
    storeKitReadiness,
    source,
    smoke: {
      ok: smoke.ok,
      skipped: smoke.skipped,
      stdoutTail: smoke.stdout.split('\n').slice(-8).join('\n'),
      stderrTail: smoke.stderr.split('\n').slice(-8).join('\n'),
      error: smoke.error,
    },
    errors,
  };

  if (args.report) {
    await mkdir(path.dirname(args.report), { recursive: true });
    await writeFile(args.report, `${JSON.stringify(result, null, 2)}\n`);
    result.report = args.report;
  }
  return result;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const result = await collectIosStoreKitEvidence();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else if (result.mode === 'operator-checklist') {
      console.log(`[OK] iOS StoreKit operator checklist written: ${result.operatorChecklist}`);
    } else if (result.ok) {
      console.log('[OK] iOS StoreKit evidence is complete');
    } else {
      console.error(`[NO-GO] iOS StoreKit evidence incomplete: ${result.errors.join('; ')}`);
      if (result.report) console.error(`[OK] evidence written: ${result.report}`);
    }
    if (!result.ok) process.exitCode = 1;
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[ios-storekit-evidence] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
