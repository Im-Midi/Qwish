import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';

const root = path.resolve(import.meta.dirname, '..');
const launchProductIds = [
  'com.qwish.membership.v1',
  'com.qwish.membership.v2',
  'com.qwish.membership.v3',
  'com.qwish.coin_pack.100',
  'com.qwish.starshop.set.common',
  'com.qwish.item.rename_card',
];
const membershipProductIds = launchProductIds.filter(id => id.startsWith('com.qwish.membership.'));
const requiredReviewFiles = [
  'ios-storekit-product-fetch',
  'ios-storekit-membership-purchase',
  'ios-storekit-coin-pack-purchase',
  'ios-storekit-starshop-purchase',
  'ios-storekit-rename-card-purchase',
  'ios-storekit-restore-purchase',
  'ios-storekit-backend-verification',
];
const reviewKeys = [
  'productFetch',
  'membershipPurchase',
  'coinPackPurchase',
  'starShopPurchase',
  'renameCardPurchase',
  'restorePurchase',
  'backendVerification',
];
const reviewFileByKey = Object.fromEntries(reviewKeys.map((key, index) => [key, requiredReviewFiles[index]]));
const readinessChecks = [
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
const defectFlags = [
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

function sha256(text) {
  return createHash('sha256').update(text).digest('hex');
}

async function writeJsonWithHash(file, payload) {
  const text = `${JSON.stringify(payload, null, 2)}\n`;
  await writeFile(file, text);
  return sha256(text);
}

async function writeValidReviewFixtures(reviewDir) {
  const hashes = {};
  hashes.productFetch = await writeJsonWithHash(path.join(reviewDir, `${reviewFileByKey.productFetch}.json`), {
    ok: true,
    productIds: launchProductIds,
  });
  hashes.membershipPurchase = await writeJsonWithHash(path.join(reviewDir, `${reviewFileByKey.membershipPurchase}.json`), {
    ok: true,
    productIds: membershipProductIds,
    transactionId: 'tx-membership-all',
    originalTransactionId: 'orig-membership-all',
    orderId: 'order-membership-all',
    signedTransactionInfoCaptured: true,
    fulfillments: membershipProductIds.map(productId => ({
      productId,
      fulfilled: true,
      idempotencyReviewed: true,
      transactionId: `tx-${productId}`,
      originalTransactionId: `orig-${productId}`,
      orderId: `order-${productId}`,
      signedTransactionInfoCaptured: true,
      membershipTier: productId.endsWith('.v1') ? 'v1' : productId.endsWith('.v2') ? 'v2' : 'v3',
      membershipExpiresAt: '2026-07-05T00:00:00.000Z',
    })),
  });
  hashes.coinPackPurchase = await writeJsonWithHash(path.join(reviewDir, `${reviewFileByKey.coinPackPurchase}.json`), {
    ok: true,
    productIds: ['com.qwish.coin_pack.100'],
    transactionId: 'tx-coin-100',
    originalTransactionId: 'orig-coin-100',
    orderId: 'order-coin-100',
    signedTransactionInfoCaptured: true,
    fulfillment: {
      productId: 'com.qwish.coin_pack.100',
      fulfilled: true,
      idempotencyReviewed: true,
      transactionId: 'tx-coin-100',
      originalTransactionId: 'orig-coin-100',
      orderId: 'order-coin-100',
      signedTransactionInfoCaptured: true,
      coinDelta: 100,
      balanceAfter: 1100,
    },
  });
  hashes.starShopPurchase = await writeJsonWithHash(path.join(reviewDir, `${reviewFileByKey.starShopPurchase}.json`), {
    ok: true,
    productIds: ['com.qwish.starshop.set.common'],
    transactionId: 'tx-starshop-common',
    originalTransactionId: 'orig-starshop-common',
    orderId: 'order-starshop-common',
    signedTransactionInfoCaptured: true,
    fulfillment: {
      productId: 'com.qwish.starshop.set.common',
      fulfilled: true,
      idempotencyReviewed: true,
      transactionId: 'tx-starshop-common',
      originalTransactionId: 'orig-starshop-common',
      orderId: 'order-starshop-common',
      signedTransactionInfoCaptured: true,
      setId: 'star-shop-common',
      inventoryItemIds: ['star-shop-common-1', 'star-shop-common-2'],
    },
  });
  hashes.renameCardPurchase = await writeJsonWithHash(path.join(reviewDir, `${reviewFileByKey.renameCardPurchase}.json`), {
    ok: true,
    productIds: ['com.qwish.item.rename_card'],
    transactionId: 'tx-rename-card',
    originalTransactionId: 'orig-rename-card',
    orderId: 'order-rename-card',
    signedTransactionInfoCaptured: true,
    fulfillment: {
      productId: 'com.qwish.item.rename_card',
      fulfilled: true,
      idempotencyReviewed: true,
      transactionId: 'tx-rename-card',
      originalTransactionId: 'orig-rename-card',
      orderId: 'order-rename-card',
      signedTransactionInfoCaptured: true,
      itemId: 'rename-card',
      itemQuantity: 1,
    },
  });
  hashes.restorePurchase = await writeJsonWithHash(path.join(reviewDir, `${reviewFileByKey.restorePurchase}.json`), {
    ok: true,
    restoredProductIds: launchProductIds,
  });
  hashes.backendVerification = await writeJsonWithHash(path.join(reviewDir, `${reviewFileByKey.backendVerification}.json`), {
    ok: true,
    productId: 'com.qwish.coin_pack.100',
    transactionId: 'tx-coin-100',
    originalTransactionId: 'orig-coin-100',
    orderId: 'order-coin-100',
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
  });
  await writeFile(
    path.join(reviewDir, 'ios-storekit-launch-readiness.json'),
    `${JSON.stringify({
      ok: true,
      reviewer: 'QA',
      device: 'diagnostic sandbox',
      backendUrl: 'https://qwish.example.com',
      reviewedAt: '2026-06-05T12:00:00.000Z',
      requiredRunMetadata,
      productIds: launchProductIds,
      storekitRun: {
        storekitRunSessionId: 'storekit-diagnostics-run-20260605',
        device: 'diagnostic sandbox',
        backendUrl: 'https://qwish.example.com',
        reviewDir,
        sandboxAccount: 'diagnostic-sandbox-reviewer',
        storekitEnvironment: 'sandbox',
        appBuild: '1.6.0 (160)',
        appCommit: '9d0a62c1c4bd19c632adb7119798edf8015df30a',
        backendRunId: 'diagnostic-backend-run-20260605',
        startedAt: '2026-06-05T12:00:00.000Z',
        completedAt: '2026-06-05T12:30:00.000Z',
        sameStoreKitRunConfirmed: true,
        allTransactionsFromSameAccount: true,
      },
      reviewedFiles: Object.fromEntries(reviewKeys.map(key => [key, reviewFileByKey[key]])),
      fileReviews: Object.fromEntries(reviewKeys.map(key => [key, {
        reviewed: true,
        sha256: hashes[key],
        operatorNote: `${key} StoreKit material reviewed against launch requirements.`,
      }])),
      checks: Object.fromEntries(readinessChecks.map(key => [key, true])),
      defects: Object.fromEntries(defectFlags.map(key => [key, false])),
    }, null, 2)}\n`,
  );
}

async function runScript(args) {
  const child = spawn(process.execPath, ['scripts/diagnose-ios-storekit-blocker.mjs', ...args], {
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

test('iOS StoreKit diagnostics reports ready when review fixtures exist', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const releaseNotes = await readFile(path.join(root, 'docs/RELEASE_NOTES_v1.0.md'), 'utf8');
  const queueScript = await readFile(path.join(root, 'scripts/prepare-launch-unblock-queue.mjs'), 'utf8');

  assert.equal(pkg.scripts['ios:storekit-diagnostics'], 'node scripts/diagnose-ios-storekit-blocker.mjs');
  assert.match(runbook, /ios:storekit-diagnostics/);
  assert.match(releaseNotes, /ios:storekit-diagnostics/);
  assert.match(queueScript, /ios:storekit-diagnostics/);

  const help = await runScript(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /diagnose-ios-storekit-blocker\.mjs/);

  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-storekit-diagnostics-'));
  const reviewDir = path.join(dir, 'review');
  await mkdir(reviewDir);
  try {
    await writeValidReviewFixtures(reviewDir);
    const evidence = path.join(dir, 'ios-storekit-evidence.json');
    await writeFile(evidence, JSON.stringify({ ok: false, errors: [] }));
    const report = path.join(dir, 'ios-storekit-diagnostics.json');
    const result = await runScript([
      '--review-dir', reviewDir,
      '--storekit-evidence', evidence,
      '--report', report,
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, true);
    assert.equal(payload.status, 'pass');
    assert.equal(payload.comparison.ok, true);
    assert.equal(payload.source.storeKit2, true);
    assert.equal(payload.source.appleIapOrderCreation, true);
    assert.equal(payload.source.backendAppleIap, true);
    assert.equal(payload.source.nativeStoreKitUi, true);
    assert.equal(payload.source.fulfillmentContractOk, true);
    assert.deepEqual(payload.source.fulfillmentContractErrors, []);
    assert.equal(payload.reviewValidation.ok, true);
    assert.equal(payload.reviewValidation.valid, 7);
    assert.equal(payload.reviewValidation.total, 7);
    assert.deepEqual(payload.reviewValidation.invalidReviewFiles, []);
    assert.equal(payload.readiness.ok, true);
    assert.deepEqual(payload.reviews.missing, []);
    assert.match(payload.nextCommand.join('\n'), /ios:storekit-evidence/);

    const saved = JSON.parse(await readFile(report, 'utf8'));
    assert.equal(saved.ok, true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS StoreKit diagnostics stays blocked when review files are missing', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-storekit-diagnostics-blocked-'));
  try {
    const evidence = path.join(dir, 'ios-storekit-evidence.json');
    await writeFile(evidence, JSON.stringify({
      ok: false,
      errors: [
        'missing StoreKit product fetch sandbox review file',
        'missing sandbox purchase review files: membership, coin pack, star shop, rename card',
      ],
    }));
    const result = await runScript([
      '--review-dir', path.join(dir, 'missing-review-dir'),
      '--storekit-evidence', evidence,
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.status, 'blocked');
    assert.equal(payload.comparison.ok, true);
    assert.equal(payload.source.fulfillmentContractOk, true);
    assert.equal(payload.reviewValidation.ok, false);
    assert.deepEqual(payload.reviews.missing, requiredReviewFiles);
    assert.match(payload.recommendations.join('\n'), /Create missing StoreKit review files/);
    assert.match(payload.recommendations.join('\n'), /missing StoreKit product fetch sandbox review file/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS StoreKit diagnostics stays blocked when review files exist but fail validation', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-storekit-diagnostics-invalid-'));
  const reviewDir = path.join(dir, 'review');
  await mkdir(reviewDir);
  try {
    for (const baseName of requiredReviewFiles) {
      await writeFile(path.join(reviewDir, `${baseName}.json`), JSON.stringify({ ok: false, productIds: [] }));
    }
    const result = await runScript([
      '--review-dir', reviewDir,
      '--storekit-evidence', path.join(dir, 'missing-evidence.json'),
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.status, 'blocked');
    assert.deepEqual(payload.reviews.missing, []);
    assert.equal(payload.reviewValidation.ok, false);
    assert.equal(payload.reviewValidation.valid, 0);
    assert.equal(payload.reviewValidation.total, 7);
    assert.equal(payload.reviewValidation.invalidReviewFiles.length, 7);
    assert.equal(payload.readiness.ok, false);
    assert.match(payload.recommendations.join('\n'), /Replace invalid StoreKit review files/);
    assert.match(payload.recommendations.join('\n'), /Fix ios-storekit-launch-readiness\.json/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
