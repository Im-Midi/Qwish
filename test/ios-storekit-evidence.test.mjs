import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const mediaFixture = path.join(root, 'docs/prelaunch/browser-matrix-screenshots-2026-06-05/chrome-home.png');
const reviewFileBasenames = {
  productFetch: 'ios-storekit-product-fetch',
  membershipPurchase: 'ios-storekit-membership-purchase',
  coinPackPurchase: 'ios-storekit-coin-pack-purchase',
  starShopPurchase: 'ios-storekit-starshop-purchase',
  renameCardPurchase: 'ios-storekit-rename-card-purchase',
  restorePurchase: 'ios-storekit-restore-purchase',
  backendVerification: 'ios-storekit-backend-verification',
};
const reviewBasenames = Object.values(reviewFileBasenames);
const reviewExtensions = ['.json', '.png', '.jpg', '.jpeg', '.mp4', '.mov'];
const launchProductIds = [
  'com.qwish.membership.v1',
  'com.qwish.membership.v2',
  'com.qwish.membership.v3',
  'com.qwish.coin_pack.100',
  'com.qwish.starshop.set.common',
  'com.qwish.item.rename_card',
];
const requiredReadinessChecks = [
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
const requiredDefectFlags = [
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
const requiredRunMetadata = [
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
const fulfillmentContracts = {
  'com.qwish.membership.v1': { kind: 'membership', tier: 'v1', months: 1 },
  'com.qwish.membership.v2': { kind: 'membership', tier: 'v2', months: 1 },
  'com.qwish.membership.v3': { kind: 'membership', tier: 'v3', months: 1 },
  'com.qwish.coin_pack.100': { kind: 'coinPack', quantity: 100 },
  'com.qwish.starshop.set.common': { kind: 'starShopSet', setId: 'star-shop-common' },
  'com.qwish.item.rename_card': { kind: 'renameCard', itemId: 'rename-card', quantity: 1 },
};

async function runScript(args) {
  const child = spawn(process.execPath, ['scripts/collect-ios-storekit-evidence.mjs', ...args], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', d => { stdout += d; });
  child.stderr.on('data', d => { stderr += d; });
  const code = await new Promise(resolve => child.once('exit', resolve));
  return { code, stdout, stderr };
}

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

async function existingReviewFile(reviewDir, review) {
  const basename = reviewFileBasenames[review];
  for (const extension of reviewExtensions) {
    const file = path.join(reviewDir, `${basename}${extension}`);
    try {
      await readFile(file);
      return file;
    } catch (err) {
      if (err?.code !== 'ENOENT') throw err;
    }
  }
  return path.join(reviewDir, `${basename}.json`);
}

async function validFileReviews(reviewDir) {
  return Object.fromEntries(await Promise.all(Object.keys(reviewFileBasenames).map(async review => {
    const file = await existingReviewFile(reviewDir, review);
    return [
      review,
      {
        reviewed: true,
        sha256: sha256(await readFile(file)),
        operatorNote: `${review} StoreKit material reviewed for launch readiness.`,
      },
    ];
  })));
}

function validStoreKitReadiness(overrides = {}) {
  return {
    ok: true,
    reviewer: 'NG',
    device: 'iPhone 15 Pro / TestFlight sandbox',
    backendUrl: 'https://qwish.example.com',
    reviewedAt: '2026-06-05T08:00:00.000Z',
    requiredRunMetadata,
    productIds: launchProductIds,
    storekitRun: {
      storekitRunSessionId: 'storekit-run-20260605-0800',
      device: 'iPhone 15 Pro / TestFlight sandbox',
      backendUrl: 'https://qwish.example.com',
      reviewDir: '<review-dir>',
      sandboxAccount: 'sandbox-reviewer-qwish',
      storekitEnvironment: 'testflight-sandbox',
      appBuild: '1.6.0 (160)',
      appCommit: '9d0a62c1c4bd19c632adb7119798edf8015df30a',
      backendRunId: 'backend-run-20260605',
      startedAt: '2026-06-05T08:00:00.000Z',
      completedAt: '2026-06-05T08:30:00.000Z',
      sameStoreKitRunConfirmed: true,
      allTransactionsFromSameAccount: true,
    },
    reviewedFiles: reviewFileBasenames,
    fileReviews: {},
    checks: Object.fromEntries(requiredReadinessChecks.map(check => [check, true])),
    defects: Object.fromEntries(requiredDefectFlags.map(flag => [flag, false])),
    ...overrides,
    checks: {
      ...Object.fromEntries(requiredReadinessChecks.map(check => [check, true])),
      ...(overrides.checks || {}),
    },
    defects: {
      ...Object.fromEntries(requiredDefectFlags.map(flag => [flag, false])),
      ...(overrides.defects || {}),
    },
    storekitRun: {
      storekitRunSessionId: 'storekit-run-20260605-0800',
      device: 'iPhone 15 Pro / TestFlight sandbox',
      backendUrl: 'https://qwish.example.com',
      reviewDir: '<review-dir>',
      sandboxAccount: 'sandbox-reviewer-qwish',
      storekitEnvironment: 'testflight-sandbox',
      appBuild: '1.6.0 (160)',
      appCommit: '9d0a62c1c4bd19c632adb7119798edf8015df30a',
      backendRunId: 'backend-run-20260605',
      startedAt: '2026-06-05T08:00:00.000Z',
      completedAt: '2026-06-05T08:30:00.000Z',
      sameStoreKitRunConfirmed: true,
      allTransactionsFromSameAccount: true,
      ...(overrides.storekitRun || {}),
    },
    reviewedFiles: {
      ...reviewFileBasenames,
      ...(overrides.reviewedFiles || {}),
    },
    fileReviews: {
      ...(overrides.fileReviews || {}),
    },
  };
}

async function writeStoreKitReadiness(reviewDir, overrides = {}) {
  const fileReviews = overrides.fileReviews || (await validFileReviews(reviewDir));
  await writeFile(
    path.join(reviewDir, 'ios-storekit-launch-readiness.json'),
    `${JSON.stringify(validStoreKitReadiness({
      fileReviews,
      ...overrides,
      storekitRun: { reviewDir, ...(overrides.storekitRun || {}) },
    }), null, 2)}\n`,
  );
}

async function writeValidStoreKitJsonReviews(reviewDir) {
  await writeFile(path.join(reviewDir, 'ios-storekit-product-fetch.json'), JSON.stringify({
    ok: true,
    reviewedAt: '2026-06-05T08:00:00.000Z',
    productIds: launchProductIds,
  }, null, 2));
  await writeFile(path.join(reviewDir, 'ios-storekit-membership-purchase.json'), JSON.stringify({
    ok: true,
    reviewedAt: '2026-06-05T08:00:00.000Z',
    productIds: ['com.qwish.membership.v1', 'com.qwish.membership.v2', 'com.qwish.membership.v3'],
    transactionId: 'tx-v1,tx-v2,tx-v3',
    originalTransactionId: 'orig-v1,orig-v2,orig-v3',
    orderId: 'ord-v1,ord-v2,ord-v3',
    signedTransactionInfoCaptured: true,
    fulfillments: ['v1', 'v2', 'v3'].map(tier => ({
      productId: `com.qwish.membership.${tier}`,
      transactionId: `tx-${tier}`,
      originalTransactionId: `orig-${tier}`,
      orderId: `ord-${tier}`,
      signedTransactionInfoCaptured: true,
      fulfilled: true,
      idempotencyReviewed: true,
      membershipTier: tier,
      membershipExpiresAt: '2026-07-05T08:00:00.000Z',
    })),
  }, null, 2));
  await writeFile(path.join(reviewDir, 'ios-storekit-coin-pack-purchase.json'), JSON.stringify({
    ok: true,
    reviewedAt: '2026-06-05T08:00:00.000Z',
    productIds: ['com.qwish.coin_pack.100'],
    productId: 'com.qwish.coin_pack.100',
    transactionId: 'tx-coins',
    originalTransactionId: 'orig-coins',
    orderId: 'ord-coins',
    signedTransactionInfoCaptured: true,
    delivered: true,
    fulfillment: {
      productId: 'com.qwish.coin_pack.100',
      transactionId: 'tx-coins',
      originalTransactionId: 'orig-coins',
      orderId: 'ord-coins',
      signedTransactionInfoCaptured: true,
      fulfilled: true,
      idempotencyReviewed: true,
      coinDelta: 100,
      balanceAfter: 120,
    },
  }, null, 2));
  await writeFile(path.join(reviewDir, 'ios-storekit-starshop-purchase.json'), JSON.stringify({
    ok: true,
    reviewedAt: '2026-06-05T08:00:00.000Z',
    productIds: ['com.qwish.starshop.set.common'],
    productId: 'com.qwish.starshop.set.common',
    transactionId: 'tx-set',
    originalTransactionId: 'orig-set',
    orderId: 'ord-set',
    signedTransactionInfoCaptured: true,
    delivered: true,
    fulfillment: {
      productId: 'com.qwish.starshop.set.common',
      transactionId: 'tx-set',
      originalTransactionId: 'orig-set',
      orderId: 'ord-set',
      signedTransactionInfoCaptured: true,
      fulfilled: true,
      idempotencyReviewed: true,
      setId: 'star-shop-common',
      inventoryItemIds: ['star-common-1'],
    },
  }, null, 2));
  await writeFile(path.join(reviewDir, 'ios-storekit-rename-card-purchase.json'), JSON.stringify({
    ok: true,
    reviewedAt: '2026-06-05T08:00:00.000Z',
    productIds: ['com.qwish.item.rename_card'],
    productId: 'com.qwish.item.rename_card',
    transactionId: 'tx-rename',
    originalTransactionId: 'orig-rename',
    orderId: 'ord-rename',
    signedTransactionInfoCaptured: true,
    delivered: true,
    fulfillment: {
      productId: 'com.qwish.item.rename_card',
      transactionId: 'tx-rename',
      originalTransactionId: 'orig-rename',
      orderId: 'ord-rename',
      signedTransactionInfoCaptured: true,
      fulfilled: true,
      idempotencyReviewed: true,
      itemId: 'rename-card',
      itemQuantity: 1,
    },
  }, null, 2));
  await writeFile(path.join(reviewDir, 'ios-storekit-restore-purchase.json'), JSON.stringify({
    ok: true,
    reviewedAt: '2026-06-05T08:00:00.000Z',
    restoredProductIds: ['com.qwish.membership.v1'],
  }, null, 2));
  await writeFile(path.join(reviewDir, 'ios-storekit-backend-verification.json'), JSON.stringify({
    ok: true,
    reviewedAt: '2026-06-05T08:00:00.000Z',
    productIds: ['com.qwish.coin_pack.100'],
    productId: 'com.qwish.coin_pack.100',
    transactionId: 'tx-coins',
    originalTransactionId: 'orig-coins',
    orderId: 'ord-coins',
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
    idempotencyReviewed: true,
  }, null, 2));
}

test('iOS StoreKit evidence command verifies source shape but refuses missing sandbox reviews', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const checklist = await readFile(path.join(root, 'docs/IOS_LAUNCH_CHECKLIST.md'), 'utf8');
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const releaseNotes = await readFile(path.join(root, 'docs/RELEASE_NOTES_v1.0.md'), 'utf8');
  const script = await readFile(path.join(root, 'scripts/collect-ios-storekit-evidence.mjs'), 'utf8');
  const project = await readFile(path.join(root, 'ios-native/QwishNative.xcodeproj/project.pbxproj'), 'utf8');
  const catalog = JSON.parse(await readFile(path.join(root, 'ios-native/StoreKit/QwishStoreKitProductCatalog.json'), 'utf8'));
  const localStoreKit = JSON.parse(await readFile(path.join(root, 'ios-native/StoreKit/QwishLaunchLocalStoreKit.json'), 'utf8'));
  const xcodeStoreKit = JSON.parse(await readFile(path.join(root, 'ios-native/StoreKit/QwishLaunch.storekit'), 'utf8'));

  assert.equal(pkg.scripts['ios:storekit-evidence'], 'node scripts/collect-ios-storekit-evidence.mjs');
  assert.ok(catalog.products.some(product => product.productId === 'com.qwish.starshop.set.common'));
  assert.deepEqual(Object.fromEntries(catalog.products.filter(product => product.requiredForLaunch).map(product => [product.productId, product.fulfillment?.kind])), Object.fromEntries(Object.entries(fulfillmentContracts).map(([productId, contract]) => [productId, contract.kind])));
  assert.ok(!catalog.products.some(product => /starter|spring/.test(product.productId)));
  assert.equal(localStoreKit.bundleIdentifier, 'com.qwish.petparadise');
  assert.equal(localStoreKit.backendVerificationEndpoint, '/api/payment/callback/apple-iap');
  assert.equal(xcodeStoreKit.identifier, 'QWISHLAUNCH20260605');
  assert.equal(xcodeStoreKit.version.major >= 2, true);
  assert.deepEqual(
    [
      ...xcodeStoreKit.products.map(product => product.productID),
      ...xcodeStoreKit.nonRenewingSubscriptions.map(product => product.productID),
    ].sort(),
    catalog.products.filter(product => product.requiredForLaunch).map(product => product.productId).sort(),
  );
  assert.deepEqual(
    xcodeStoreKit.nonRenewingSubscriptions.map(product => product.productID).sort(),
    ['com.qwish.membership.v1', 'com.qwish.membership.v2', 'com.qwish.membership.v3'],
  );
  assert.equal(xcodeStoreKit.products.find(product => product.productID === 'com.qwish.coin_pack.100').type, 'Consumable');
  assert.equal(xcodeStoreKit.products.find(product => product.productID === 'com.qwish.starshop.set.common').type, 'NonConsumable');
  assert.match(project, /QwishLaunch\.storekit/);
  assert.deepEqual(
    localStoreKit.products.filter(product => product.requiredForLaunch).map(product => product.productId).sort(),
    catalog.products.filter(product => product.requiredForLaunch).map(product => product.productId).sort(),
  );
  assert.match(checklist, /ios:storekit-evidence/);
  assert.match(runbook, /ios:storekit-evidence/);
  assert.match(releaseNotes, /ios:storekit-evidence/);
  assert.match(script, /QwishCoreSmoke/);
  assert.match(script, /QwishStoreKitProductCatalog\.json/);
  assert.match(script, /QwishLaunchLocalStoreKit\.json/);
  assert.match(script, /QwishLaunch\.storekit/);
  assert.match(script, /backendVerification/);
  assert.match(script, /QwishStoreKitViewModel/);
  assert.match(script, /appleIapOrderCreation/);
  assert.match(script, /ios-storekit-launch-readiness\.json/);
  assert.match(script, /appleIapOnlyConfirmed/);
  assert.match(script, /membershipV1V2V3Purchased/);
  assert.match(script, /thirdPartyPaymentEntry/);

  const help = await runScript(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /collect-ios-storekit-evidence\.mjs/);
  assert.match(help.stdout, /--operator-checklist/);

  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-storekit-evidence-'));
  const report = path.join(dir, 'ios-storekit-evidence.json');
  const operatorChecklist = path.join(dir, 'ios-storekit-operator-checklist-2026-06-05.md');
  try {
    const checklistResult = await runScript([
      '--operator-checklist', operatorChecklist,
      '--json',
    ]);
    assert.equal(checklistResult.code, 0, checklistResult.stderr);
    const checklistPayload = JSON.parse(checklistResult.stdout);
    assert.equal(checklistPayload.ok, true);
    assert.equal(checklistPayload.mode, 'operator-checklist');
    assert.equal(checklistPayload.requiredReviews, 7);
    assert.equal(checklistPayload.operatorChecklist, operatorChecklist);
    assert.equal(checklistPayload.written, true);
    assert.equal(checklistPayload.preserved, false);
    assert.equal(checklistPayload.localStoreKitConfig, path.join(root, 'ios-native/StoreKit/QwishLaunchLocalStoreKit.json'));
    assert.equal(checklistPayload.xcodeStoreKitConfig, path.join(root, 'ios-native/StoreKit/QwishLaunch.storekit'));
    assert.ok(checklistPayload.productIds.includes('com.qwish.starshop.set.common'));

    const checklistText = await readFile(operatorChecklist, 'utf8');
    assert.match(checklistText, /iOS StoreKit Sandbox Operator Checklist \(2026-06-05\)/);
    assert.match(checklistText, /com\.qwish\.starshop\.set\.common/);
    assert.match(checklistText, /QwishLaunchLocalStoreKit\.json/);
    assert.match(checklistText, /QwishLaunch\.storekit/);
    assert.match(checklistText, /ios-storekit-product-fetch/);
    assert.match(checklistText, /ios-storekit-backend-verification/);
    assert.match(checklistText, /Membership sandbox purchases \(V1\/V2\/V3\)/);
    assert.match(checklistText, /com\.qwish\.membership\.v1/);
    assert.match(checklistText, /com\.qwish\.membership\.v2/);
    assert.match(checklistText, /com\.qwish\.membership\.v3/);
    assert.match(checklistText, /Buy V1, V2, and V3 membership tiers through StoreKit 2/);
    assert.match(checklistText, /all three membership Product IDs/);
    assert.match(checklistText, /valid file signature/);
    assert.match(checklistText, /duplicate review file content/);
    assert.match(checklistText, /storekitRunSessionId/);
    assert.match(checklistText, /appCommit/);
    assert.match(checklistText, /startedAt/);
    assert.match(checklistText, /completedAt/);
    assert.match(checklistText, /sameStoreKitRunConfirmed/);
    assert.match(checklistText, /allTransactionsFromSameAccount/);

    await writeFile(operatorChecklist, '# Custom StoreKit checklist\n');
    const preservedChecklistResult = await runScript([
      '--operator-checklist', operatorChecklist,
      '--json',
    ]);
    assert.equal(preservedChecklistResult.code, 0, preservedChecklistResult.stderr);
    const preservedChecklistPayload = JSON.parse(preservedChecklistResult.stdout);
    assert.equal(preservedChecklistPayload.written, false);
    assert.equal(preservedChecklistPayload.preserved, true);
    assert.equal(await readFile(operatorChecklist, 'utf8'), '# Custom StoreKit checklist\n');
    assert.match(checklistText, /text placeholders/);
    assert.match(checklistText, /ios-storekit-launch-readiness\.json/);
    assert.match(checklistText, /"fileReviews":/);
    assert.match(checklistText, /"sha256": "<sha256 of ios-storekit-product-fetch review file>"/);
    assert.match(checklistText, /fileReviews\.<review>\.sha256/);
    assert.match(checklistText, /appleIapOnlyConfirmed/);
    assert.match(checklistText, /membershipV1V2V3Purchased/);
    assert.match(checklistText, /"thirdPartyPaymentEntry": false/);
    assert.doesNotMatch(checklistText, /starshop\.set\.(starter|spring)/);

    const result = await runScript([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro / TestFlight sandbox',
      '--backend-url', 'https://qwish.example.com',
      '--review-dir', dir,
      '--operator-checklist', operatorChecklist,
      '--skip-smoke',
      '--report', report,
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.storeKit2, true);
    assert.equal(payload.source.productCatalog.ok, true);
    assert.equal(payload.source.localStoreKitConfig.ok, true);
    assert.equal(payload.source.xcodeStoreKitConfig.ok, true);
    assert.equal(payload.source.fulfillmentContract.ok, true);
    assert.deepEqual(payload.source.fulfillmentContract.errors, []);
    assert.equal(payload.source.fulfillmentContract.products.find(item => item.productId === 'com.qwish.coin_pack.100').catalogFulfillment.quantity, 100);
    assert.equal(payload.source.localStoreKitConfig.backendVerificationEndpoint, '/api/payment/callback/apple-iap');
    assert.deepEqual(payload.source.localStoreKitConfig.missingProductIds, []);
    assert.deepEqual(payload.source.localStoreKitConfig.mismatchedProducts, []);
    assert.deepEqual(payload.source.xcodeStoreKitConfig.missingProductIds, []);
    assert.deepEqual(payload.source.xcodeStoreKitConfig.mismatchedProducts, []);
    assert.ok(payload.source.xcodeStoreKitConfig.nonRenewingSubscriptionIds.includes('com.qwish.membership.v3'));
    assert.equal(payload.source.appleIapOrderCreation, true);
    assert.equal(payload.source.nativeStoreKitUi, true);
    assert.equal(payload.sandboxPurchase, false);
    assert.equal(payload.restorePurchase, false);
    assert.equal(payload.backendVerified, false);
    assert.equal(payload.storeKitReadiness.present, false);
    assert.equal(payload.storeKitReadiness.ok, false);
    assert.deepEqual(payload.missingProductIds, []);
    assert.equal(payload.operatorChecklist, operatorChecklist);
    assert.ok(payload.productIds.includes('com.qwish.membership.v1'));
    assert.ok(payload.productIds.includes('com.qwish.coin_pack.100'));
    assert.ok(payload.productIds.includes('com.qwish.starshop.set.common'));
    assert.ok(!payload.productIds.includes('com.qwish.starshop.set.starter'));
    assert.ok(!payload.productIds.includes('com.qwish.starshop.set.spring'));
    assert.deepEqual(Object.keys(payload.reviewed).sort(), [
      'backendVerification',
      'coinPackPurchase',
      'membershipPurchase',
      'productFetch',
      'renameCardPurchase',
      'restorePurchase',
      'starShopPurchase',
    ]);
    assert.match(payload.errors.join('\n'), /QwishCoreSmoke was skipped|missing StoreKit product fetch|missing sandbox purchase|missing restore purchase|missing backend Apple IAP verification|StoreKit readiness attestation failed/);

    const saved = JSON.parse(await readFile(report, 'utf8'));
    assert.equal(saved.checklist.satisfiedByThisEvidence, false);
    assert.equal(saved.operatorChecklist, operatorChecklist);
    assert.equal(saved.smoke.skipped, true);
    assert.equal(saved.storeKitReadiness.ok, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS StoreKit evidence refuses placeholder media review files without image or video signatures', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-storekit-placeholder-media-'));
  const reviewDir = path.join(dir, 'reviews');
  const report = path.join(dir, 'ios-storekit-evidence.json');
  try {
    await mkdir(reviewDir, { recursive: true });
    for (const basename of reviewBasenames) {
      await writeFile(path.join(reviewDir, `${basename}.png`), `placeholder ${basename}`);
    }

    const result = await runScript([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro / TestFlight sandbox',
      '--backend-url', 'https://qwish.example.com',
      '--review-dir', reviewDir,
      '--skip-smoke',
      '--report', report,
      '--json',
    ]);

    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.reviewFiles.every(item => item.present === true), true);
    assert.equal(payload.reviewFiles.every(item => item.parsedJson === false), true);
    assert.equal(payload.reviewFiles.every(item => item.validSignature === false), true);
    assert.match(payload.reviewFiles.find(item => item.review === 'productFetch').error, /invalid PNG signature/);
    assert.match(payload.errors.join('\n'), /invalid StoreKit review files/);

    const saved = JSON.parse(await readFile(report, 'utf8'));
    assert.equal(saved.checklist.satisfiedByThisEvidence, false);
    assert.equal(saved.reviewFiles.find(item => item.review === 'backendVerification').ok, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS StoreKit evidence accepts real media signatures but still fails skipped smoke gates', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-storekit-valid-media-'));
  const reviewDir = path.join(dir, 'reviews');
  const report = path.join(dir, 'ios-storekit-evidence.json');
  try {
    await mkdir(reviewDir, { recursive: true });
    const png = await readFile(mediaFixture);
    for (const basename of reviewBasenames) {
      await writeFile(path.join(reviewDir, `${basename}.png`), Buffer.concat([png, Buffer.from(`\n${basename}\n`)]));
    }
    await writeStoreKitReadiness(reviewDir);

    const result = await runScript([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro / TestFlight sandbox',
      '--backend-url', 'https://qwish.example.com',
      '--review-dir', reviewDir,
      '--skip-smoke',
      '--report', report,
      '--json',
    ]);

    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(Object.values(payload.reviewed).every(Boolean), true);
    assert.equal(payload.reviewFiles.every(item => item.ok === true && item.validSignature === true), true);
    assert.equal(payload.reviewFiles.every(item => item.mediaType === 'image' && item.dimensionsOk === true), true);
    assert.deepEqual(payload.duplicateReviewFiles, []);
    assert.equal(payload.sandboxPurchase, true);
    assert.equal(payload.restorePurchase, true);
    assert.equal(payload.backendVerified, true);
    assert.equal(payload.storeKitReadiness.ok, true);
    assert.equal(payload.storeKitReadiness.storekitRun.storekitRunSessionId, 'storekit-run-20260605-0800');
    assert.equal(payload.storeKitReadiness.storekitRun.device, 'iPhone 15 Pro / TestFlight sandbox');
    assert.equal(payload.storeKitReadiness.storekitRun.backendUrl, 'https://qwish.example.com');
    assert.equal(payload.storeKitReadiness.storekitRun.reviewDir, reviewDir);
    assert.equal(payload.storeKitReadiness.storekitRun.appCommit, '9d0a62c1c4bd19c632adb7119798edf8015df30a');
    assert.equal(payload.storeKitReadiness.storekitRun.sameStoreKitRunConfirmed, true);
    assert.equal(payload.storeKitReadiness.storekitRun.allTransactionsFromSameAccount, true);
    assert.equal(payload.storeKitReadiness.fileReviews.backendVerification.reviewed, true);
    assert.equal(payload.storeKitReadiness.fileReviews.backendVerification.sha256, payload.reviewFiles.find(item => item.review === 'backendVerification').sha256);
    assert.doesNotMatch(payload.errors.join('\n'), /missing StoreKit product fetch|missing sandbox purchase|invalid StoreKit review files/);
    assert.doesNotMatch(payload.errors.join('\n'), /StoreKit readiness attestation failed/);
    assert.match(payload.errors.join('\n'), /QwishCoreSmoke was skipped/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS StoreKit evidence refuses duplicate review file content even when readiness hashes match', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-storekit-duplicate-review-files-'));
  const reviewDir = path.join(dir, 'reviews');
  const report = path.join(dir, 'ios-storekit-evidence.json');
  try {
    await mkdir(reviewDir, { recursive: true });
    const png = await readFile(mediaFixture);
    for (const basename of reviewBasenames) {
      await writeFile(path.join(reviewDir, `${basename}.png`), png);
    }
    await writeStoreKitReadiness(reviewDir);

    const result = await runScript([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro / TestFlight sandbox',
      '--backend-url', 'https://qwish.example.com',
      '--review-dir', reviewDir,
      '--skip-smoke',
      '--report', report,
      '--json',
    ]);

    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.reviewFiles.every(item => item.ok === true && item.sha256), true);
    assert.equal(payload.storeKitReadiness.ok, true);
    assert.equal(payload.duplicateReviewFiles.length, 1);
    assert.deepEqual(payload.duplicateReviewFiles[0], [
      'backendVerification',
      'coinPackPurchase',
      'membershipPurchase',
      'productFetch',
      'renameCardPurchase',
      'restorePurchase',
      'starShopPurchase',
    ]);
    assert.match(payload.errors.join('\n'), /duplicate StoreKit review files/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS StoreKit evidence refuses readiness without same-run StoreKit metadata', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-storekit-run-metadata-'));
  const reviewDir = path.join(dir, 'reviews');
  const report = path.join(dir, 'ios-storekit-evidence.json');
  try {
    await mkdir(reviewDir, { recursive: true });
    await writeValidStoreKitJsonReviews(reviewDir);
    await writeStoreKitReadiness(reviewDir, {
      requiredRunMetadata: ['storekitRunSessionId'],
      storekitRun: {
        storekitRunSessionId: '<fill later>',
        device: 'iPhone 14 / wrong device',
        backendUrl: 'https://wrong.example.com',
        reviewDir: 'docs/prelaunch/wrong-review-dir',
        sandboxAccount: 'todo',
        storekitEnvironment: 'demo',
        appBuild: '<bundle version/build>',
        appCommit: 'not-a-commit',
        backendRunId: 'sample',
        startedAt: 'not-a-date',
        completedAt: '2026-06-05T07:00:00.000Z',
        sameStoreKitRunConfirmed: false,
        allTransactionsFromSameAccount: false,
      },
    });

    const result = await runScript([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro / TestFlight sandbox',
      '--backend-url', 'https://qwish.example.com',
      '--review-dir', reviewDir,
      '--skip-smoke',
      '--report', report,
      '--json',
    ]);

    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.storeKitReadiness.present, true);
    assert.equal(payload.storeKitReadiness.ok, false);
    assert.match(payload.storeKitReadiness.errors.join('\n'), /requiredRunMetadata missing/);
    assert.match(payload.storeKitReadiness.errors.join('\n'), /storekitRun\.storekitRunSessionId/);
    assert.match(payload.storeKitReadiness.errors.join('\n'), /storekitRun\.device/);
    assert.match(payload.storeKitReadiness.errors.join('\n'), /storekitRun\.backendUrl/);
    assert.match(payload.storeKitReadiness.errors.join('\n'), /storekitRun\.reviewDir/);
    assert.match(payload.storeKitReadiness.errors.join('\n'), /storekitRun\.sandboxAccount/);
    assert.match(payload.storeKitReadiness.errors.join('\n'), /storekitRun\.storekitEnvironment/);
    assert.match(payload.storeKitReadiness.errors.join('\n'), /storekitRun\.appBuild/);
    assert.match(payload.storeKitReadiness.errors.join('\n'), /storekitRun\.appCommit/);
    assert.match(payload.storeKitReadiness.errors.join('\n'), /storekitRun\.backendRunId/);
    assert.match(payload.storeKitReadiness.errors.join('\n'), /storekitRun\.startedAt/);
    assert.match(payload.storeKitReadiness.errors.join('\n'), /storekitRun\.sameStoreKitRunConfirmed/);
    assert.match(payload.storeKitReadiness.errors.join('\n'), /storekitRun\.allTransactionsFromSameAccount/);
    assert.match(payload.errors.join('\n'), /StoreKit readiness attestation failed/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS StoreKit evidence refuses launch readiness without artifact-bound file reviews', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-storekit-file-review-binding-'));
  const reviewDir = path.join(dir, 'reviews');
  const report = path.join(dir, 'ios-storekit-evidence.json');
  try {
    await mkdir(reviewDir, { recursive: true });
    const png = await readFile(mediaFixture);
    for (const basename of reviewBasenames) {
      await writeFile(path.join(reviewDir, `${basename}.png`), Buffer.concat([png, Buffer.from(`\n${basename}\n`)]));
    }
    const fileReviews = await validFileReviews(reviewDir);
    fileReviews.productFetch.reviewed = false;
    delete fileReviews.membershipPurchase;
    fileReviews.coinPackPurchase.sha256 = 'not-the-reviewed-storekit-file';
    fileReviews.backendVerification.operatorNote = 'short';
    await writeStoreKitReadiness(reviewDir, { fileReviews });

    const result = await runScript([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro / TestFlight sandbox',
      '--backend-url', 'https://qwish.example.com',
      '--review-dir', reviewDir,
      '--skip-smoke',
      '--report', report,
      '--json',
    ]);

    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(Object.values(payload.reviewed).every(Boolean), true);
    assert.equal(payload.reviewFiles.every(item => item.ok === true && item.sha256), true);
    assert.equal(payload.storeKitReadiness.present, true);
    assert.equal(payload.storeKitReadiness.ok, false);
    assert.match(payload.storeKitReadiness.errors.join('\n'), /productFetch fileReview\.reviewed must be true/);
    assert.match(payload.storeKitReadiness.errors.join('\n'), /membershipPurchase fileReview is required/);
    assert.match(payload.storeKitReadiness.errors.join('\n'), /coinPackPurchase fileReview\.sha256 must match/);
    assert.match(payload.storeKitReadiness.errors.join('\n'), /backendVerification fileReview\.operatorNote/);
    assert.match(payload.errors.join('\n'), /StoreKit readiness attestation failed/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS StoreKit evidence refuses failed launch readiness attestation', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-storekit-readiness-'));
  const reviewDir = path.join(dir, 'reviews');
  const report = path.join(dir, 'ios-storekit-evidence.json');
  try {
    await mkdir(reviewDir, { recursive: true });
    const png = await readFile(mediaFixture);
    for (const basename of reviewBasenames) {
      await writeFile(path.join(reviewDir, `${basename}.png`), png);
    }
    await writeStoreKitReadiness(reviewDir, {
      checks: {
        membershipV1V2V3Purchased: false,
        backendReceiptVerified: false,
      },
      defects: {
        thirdPartyPaymentEntry: true,
        receiptNotVerified: true,
        duplicateFulfillment: true,
      },
    });

    const result = await runScript([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro / TestFlight sandbox',
      '--backend-url', 'https://qwish.example.com',
      '--review-dir', reviewDir,
      '--skip-smoke',
      '--report', report,
      '--json',
    ]);

    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.storeKitReadiness.present, true);
    assert.equal(payload.storeKitReadiness.ok, false);
    assert.match(payload.storeKitReadiness.errors.join('\n'), /membershipV1V2V3Purchased/);
    assert.match(payload.storeKitReadiness.errors.join('\n'), /backendReceiptVerified/);
    assert.match(payload.storeKitReadiness.errors.join('\n'), /thirdPartyPaymentEntry/);
    assert.match(payload.storeKitReadiness.errors.join('\n'), /receiptNotVerified/);
    assert.match(payload.storeKitReadiness.errors.join('\n'), /duplicateFulfillment/);
    assert.match(payload.errors.join('\n'), /StoreKit readiness attestation failed/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS StoreKit evidence refuses placeholder JSON review files without transaction proof', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-storekit-placeholder-'));
  const reviewDir = path.join(dir, 'reviews');
  const report = path.join(dir, 'ios-storekit-evidence.json');
  try {
    await mkdir(reviewDir, { recursive: true });
    for (const basename of reviewBasenames) {
      await writeFile(path.join(reviewDir, `${basename}.json`), JSON.stringify({
        ok: true,
        productIds: ['com.qwish.coin_pack.100'],
        note: 'placeholder without transaction/order/backend proof',
      }, null, 2));
    }

    const result = await runScript([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro / TestFlight sandbox',
      '--backend-url', 'https://qwish.example.com',
      '--review-dir', reviewDir,
      '--skip-smoke',
      '--report', report,
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.reviewFiles.every(item => item.present), true);
    assert.match(
      payload.reviewFiles.find(item => item.review === 'membershipPurchase').validationErrors.join('\n'),
      /all launch membership products/,
    );
    assert.equal(payload.reviewFiles.find(item => item.review === 'coinPackPurchase').ok, false);
    assert.match(
      payload.reviewFiles.find(item => item.review === 'coinPackPurchase').validationErrors.join('\n'),
      /transactionId, originalTransactionId, or orderId|fulfillment proof missing|signedTransactionInfoCaptured|idempotency/,
    );
    assert.match(
      payload.reviewFiles.find(item => item.review === 'backendVerification').validationErrors.join('\n'),
      /transactionId|originalTransactionId|orderId|signedTransactionInfo|productIdMatched|transactionIdMatched|originalTransactionIdMatched|backendVerified|fulfilled/,
    );
    assert.match(payload.errors.join('\n'), /invalid StoreKit review files/);
    assert.doesNotMatch(payload.errors.join('\n'), /missing StoreKit product fetch|missing sandbox purchase|missing restore purchase|missing backend Apple IAP verification/);

    const saved = JSON.parse(await readFile(report, 'utf8'));
    assert.equal(saved.checklist.satisfiedByThisEvidence, false);
    assert.equal(saved.reviewFiles.find(item => item.review === 'productFetch').ok, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS StoreKit evidence validates JSON fulfillment proof before smoke and operator gates', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-storekit-valid-json-'));
  const reviewDir = path.join(dir, 'reviews');
  const report = path.join(dir, 'ios-storekit-evidence.json');
  try {
    await mkdir(reviewDir, { recursive: true });
    await writeValidStoreKitJsonReviews(reviewDir);
    await writeStoreKitReadiness(reviewDir);

    const result = await runScript([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro / TestFlight sandbox',
      '--backend-url', 'https://qwish.example.com',
      '--review-dir', reviewDir,
      '--skip-smoke',
      '--report', report,
      '--json',
    ]);

    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(Object.values(payload.reviewed).every(Boolean), true);
    assert.equal(payload.reviewFiles.every(item => item.parsedJson === true && item.ok === true), true);
    assert.equal(payload.sandboxPurchase, true);
    assert.equal(payload.restorePurchase, true);
    assert.equal(payload.backendVerified, true);
    assert.equal(payload.source.fulfillmentContract.ok, true);
    assert.doesNotMatch(payload.errors.join('\n'), /invalid StoreKit review files|StoreKit readiness attestation failed/);
    assert.match(payload.errors.join('\n'), /QwishCoreSmoke was skipped/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
