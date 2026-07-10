import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

async function runReviewPack(args) {
  const child = spawn(process.execPath, ['scripts/prepare-ios-storekit-review-pack.mjs', ...args], {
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

async function runNodeFile(file) {
  const child = spawn(process.execPath, [file], {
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

const launchProductIds = [
  'com.qwish.membership.v1',
  'com.qwish.membership.v2',
  'com.qwish.membership.v3',
  'com.qwish.coin_pack.100',
  'com.qwish.starshop.set.common',
  'com.qwish.item.rename_card',
];

async function writeValidStoreKitJsonReviews(reviewDir) {
  await writeFile(path.join(reviewDir, 'ios-storekit-product-fetch.json'), `${JSON.stringify({
    ok: true,
    template: false,
    kind: 'ios-storekit-product-fetch',
    reviewedAt: '2026-06-05T08:00:00.000Z',
    productIds: launchProductIds,
  }, null, 2)}\n`);
  await writeFile(path.join(reviewDir, 'ios-storekit-membership-purchase.json'), `${JSON.stringify({
    ok: true,
    template: false,
    kind: 'ios-storekit-membership-purchase',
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
  }, null, 2)}\n`);
  await writeFile(path.join(reviewDir, 'ios-storekit-coin-pack-purchase.json'), `${JSON.stringify({
    ok: true,
    template: false,
    kind: 'ios-storekit-coin-pack-purchase',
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
  }, null, 2)}\n`);
  await writeFile(path.join(reviewDir, 'ios-storekit-starshop-purchase.json'), `${JSON.stringify({
    ok: true,
    template: false,
    kind: 'ios-storekit-starshop-purchase',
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
  }, null, 2)}\n`);
  await writeFile(path.join(reviewDir, 'ios-storekit-rename-card-purchase.json'), `${JSON.stringify({
    ok: true,
    template: false,
    kind: 'ios-storekit-rename-card-purchase',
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
  }, null, 2)}\n`);
  await writeFile(path.join(reviewDir, 'ios-storekit-restore-purchase.json'), `${JSON.stringify({
    ok: true,
    template: false,
    kind: 'ios-storekit-restore-purchase',
    reviewedAt: '2026-06-05T08:00:00.000Z',
    restoredProductIds: ['com.qwish.membership.v1'],
  }, null, 2)}\n`);
  await writeFile(path.join(reviewDir, 'ios-storekit-backend-verification.json'), `${JSON.stringify({
    ok: true,
    template: false,
    kind: 'ios-storekit-backend-verification',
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
  }, null, 2)}\n`);
}

function duplicateCoinPackAndBackendReviewJson() {
  return `${JSON.stringify({
    ok: true,
    template: false,
    kind: 'ios-storekit-coin-pack-and-backend-verification-review',
    productIds: ['com.qwish.coin_pack.100'],
    productId: 'com.qwish.coin_pack.100',
    transactionId: 'tx-duplicate',
    originalTransactionId: 'orig-duplicate',
    orderId: 'ord-duplicate',
    signedTransactionInfoCaptured: true,
    signedTransactionInfoSubmitted: true,
    delivered: true,
    fulfillment: {
      productId: 'com.qwish.coin_pack.100',
      transactionId: 'tx-duplicate',
      originalTransactionId: 'orig-duplicate',
      orderId: 'ord-duplicate',
      signedTransactionInfoCaptured: true,
      fulfilled: true,
      idempotencyReviewed: true,
      coinDelta: 100,
      balanceAfter: 120,
    },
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
  }, null, 2)}\n`;
}

test('iOS StoreKit review pack writes fail-closed sandbox templates without replacing evidence', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const checklist = await readFile(path.join(root, 'docs/IOS_LAUNCH_CHECKLIST.md'), 'utf8');
  const releaseNotes = await readFile(path.join(root, 'docs/RELEASE_NOTES_v1.0.md'), 'utf8');
  const runPackScript = await readFile(path.join(root, 'scripts/prepare-ios-native-run-pack.mjs'), 'utf8');
  const queueScript = await readFile(path.join(root, 'scripts/prepare-launch-unblock-queue.mjs'), 'utf8');

  assert.equal(pkg.scripts['ios:storekit-review-pack'], 'node scripts/prepare-ios-storekit-review-pack.mjs');
  assert.match(runbook, /ios:storekit-review-pack/);
  assert.match(checklist, /ios:storekit-review-pack/);
  assert.match(releaseNotes, /ios:storekit-review-pack/);
  assert.match(runPackScript, /ios:storekit-review-pack/);
  assert.match(queueScript, /ios:storekit-review-pack/);

  const help = await runReviewPack(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /prepare-ios-storekit-review-pack\.mjs/);
  assert.match(help.stdout, /fail-closed StoreKit sandbox review JSON templates/);
  assert.match(help.stdout, /interactive capture helper/);
  assert.match(help.stdout, /do not satisfy\s+ios:storekit-evidence/);

  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-ios-storekit-review-pack-'));
  const reviewDir = path.join(dir, 'ios-storekit-review-2026-06-05-test');
  try {
    const result = await runReviewPack([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro / TestFlight sandbox',
      '--backend-url', 'https://metal-ways-hunt.loca.lt',
      '--review-dir', reviewDir,
      '--output-dir', dir,
      '--date-label', '2026-06-05-test',
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, true);
    assert.equal(payload.status, 'ready-for-storekit-sandbox-review');
    assert.equal(payload.notLaunchEvidence, true);
    assert.equal(payload.replacesStoreKitEvidence, false);
    assert.equal(payload.requiresSandboxTransactions, true);
    assert.equal(payload.requiresBackendVerification, true);
    assert.equal(payload.backendUrlOk, true);
    assert.equal(payload.xcodeStoreKit, 'ios-native/StoreKit/QwishLaunch.storekit');
    assert.equal(payload.storeKitConfigurationAudit.ok, true);
    assert.deepEqual(payload.storeKitConfigurationAudit.missingLocalProductIds, []);
    assert.deepEqual(payload.storeKitConfigurationAudit.missingXcodeProductIds, []);
    assert.deepEqual(payload.storeKitConfigurationAudit.mismatchedLocalProducts, []);
    assert.deepEqual(payload.storeKitConfigurationAudit.mismatchedXcodeProducts, []);
    assert.equal(payload.storeKitConfigurationAudit.localBundleIdentifier, 'com.qwish.petparadise');
    assert.equal(payload.storeKitConfigurationAudit.backendVerificationEndpoint, '/api/payment/callback/apple-iap');
    assert.equal(payload.storeKitConfigurationAudit.xcodeIdentifier, 'QWISHLAUNCH20260605');
    assert.match(payload.operatorChecklist, /ios-storekit-operator-checklist-2026-06-05-test\.md/);
    assert.equal(payload.operatorChecklistWritten, true);
    assert.equal(payload.operatorChecklistPreserved, false);
    assert.match(payload.captureShell, /ios-storekit-sandbox-capture-2026-06-05-test\.sh/);
    assert.match(payload.readinessBindingHelper, /ios-storekit-bind-readiness-2026-06-05-test\.mjs/);
    assert.match(payload.sessionManifest, /ios-storekit-run-session\.json/);
    assert.equal(payload.templates.length, 8);
    assert.ok(payload.productIds.includes('com.qwish.membership.v1'));
    assert.ok(payload.productIds.includes('com.qwish.membership.v2'));
    assert.ok(payload.productIds.includes('com.qwish.membership.v3'));
    assert.ok(payload.productIds.includes('com.qwish.starshop.set.common'));
    assert.match(payload.nextCommands.join('\n'), /ios-storekit-sandbox-capture/);
    assert.match(payload.nextCommands.join('\n'), /ios-storekit-bind-readiness/);
    assert.match(payload.nextCommands.join('\n'), /ios-storekit-operator-checklist-2026-06-05-test\.md/);
    assert.match(payload.nextCommands.join('\n'), /ios:storekit-evidence/);

    const operatorChecklist = await readFile(path.join(dir, 'ios-storekit-operator-checklist-2026-06-05-test.md'), 'utf8');
    assert.match(operatorChecklist, /iOS StoreKit Sandbox Operator Checklist/);
    assert.match(operatorChecklist, /Operator: NG/);
    assert.match(operatorChecklist, /iPhone 15 Pro \/ TestFlight sandbox/);
    assert.match(operatorChecklist, /https:\/\/metal-ways-hunt\.loca\.lt/);
    assert.match(operatorChecklist, /ios-storekit-review-2026-06-05-test/);
    assert.match(operatorChecklist, /com\.qwish\.membership\.v1/);
    assert.match(operatorChecklist, /ios-storekit-product-fetch/);
    assert.match(operatorChecklist, /ios-storekit-backend-verification/);
    assert.match(operatorChecklist, /fileReviews\.<review>\.sha256/);
    assert.match(operatorChecklist, /storekitRunSessionId/);
    assert.match(operatorChecklist, /appCommit/);
    assert.match(operatorChecklist, /startedAt/);
    assert.match(operatorChecklist, /sameStoreKitRunConfirmed/);
    assert.match(operatorChecklist, /npm run ios:storekit-evidence/);

    const shell = await readFile(path.join(dir, 'ios-storekit-sandbox-capture-2026-06-05-test.sh'), 'utf8');
    assert.match(shell, /STOREKIT_PRODUCTS_VISIBLE/);
    assert.match(shell, /BACKEND_VERIFIED/);
    assert.match(shell, /FULFILLED/);
    assert.match(shell, /IDEMPOTENT/);
    assert.match(shell, /membership expiresAt after fulfillment/);
    assert.match(shell, /Coin pack balanceAfter/);
    assert.match(shell, /com\.qwish\.membership\.v1/);
    assert.match(shell, /ios-storekit-backend-verification\.json/);
    assert.match(shell, /shasum -a 256/);
    assert.match(shell, /ios-storekit-product-fetch\.json/);
    assert.match(shell, /fileReviews\.<review>\.sha256/);
    assert.match(shell, /ios-storekit-run-session\.json/);
    assert.match(shell, /STOREKIT_RUN_SESSION_ID/);
    assert.match(shell, /prefill run metadata without marking the readiness review as passing/);
    assert.match(shell, /storekitRun\.storekitRunSessionId/);
    assert.match(shell, /native build\/git commit/);
    assert.match(shell, /sandbox\/TestFlight account/);
    assert.match(shell, /Backend deployment\/run\/log id reviewed/);

    const bindingHelperFile = path.join(dir, 'ios-storekit-bind-readiness-2026-06-05-test.mjs');
    const bindingHelper = await readFile(bindingHelperFile, 'utf8');
    assert.match(bindingHelper, /notLaunchEvidence: true/);
    assert.match(bindingHelper, /replacesStoreKitEvidence: false/);
    assert.match(bindingHelper, /readiness\.storekitRun/);
    assert.match(bindingHelper, /sessionManifest\?\.storekitRunSessionId/);
    assert.match(bindingHelper, /sessionManifest\?\.appCommit/);
    assert.match(bindingHelper, /invalid-storekit-review-files/);
    assert.match(bindingHelper, /review JSON is still a fail-closed template/);
    assert.match(bindingHelper, /StoreKit readiness binding requires JSON review files/);
    assert.match(bindingHelper, /product fetch JSON must include every launch Product ID/);
    assert.match(bindingHelper, /duplicate-storekit-review-files/);
    assert.match(bindingHelper, /seenSha256/);
    assert.match(bindingHelper, /backend verification must confirm Apple signed JWS verification/);
    assert.match(bindingHelper, /sameStoreKitRunConfirmed !== true/);
    assert.match(bindingHelper, /allTransactionsFromSameAccount !== true/);
    assert.match(bindingHelper, /reviewed: previous\.reviewed === true/);
    assert.doesNotMatch(bindingHelper, /readiness\.ok\s*=/);
    assert.doesNotMatch(bindingHelper, /readiness\.checks\s*=/);
    assert.doesNotMatch(bindingHelper, /readiness\.defects\s*=/);

    const membership = JSON.parse(await readFile(path.join(reviewDir, 'ios-storekit-membership-purchase.json'), 'utf8'));
    assert.equal(membership.ok, false);
    assert.equal(membership.template, true);
    assert.equal(membership.notLaunchEvidence, true);
    assert.equal(membership.replacesStoreKitEvidence, false);
    assert.deepEqual(membership.productIds, [
      'com.qwish.membership.v1',
      'com.qwish.membership.v2',
      'com.qwish.membership.v3',
    ]);
    assert.equal(membership.transactionId, null);
    assert.equal(membership.originalTransactionId, null);
    assert.equal(membership.orderId, null);
    assert.equal(membership.signedTransactionInfoCaptured, false);
    assert.match(membership.requiredFields.join('\n'), /transactionId \+ originalTransactionId \+ orderId/);
    assert.match(membership.requiredFields.join('\n'), /signedTransactionInfoCaptured=true/);
    assert.match(membership.requiredFields.join('\n'), /membershipTier\/membershipExpiresAt/);
    assert.equal(membership.fulfillmentContract['com.qwish.membership.v1'].tier, 'v1');
    assert.equal(membership.fulfillments.length, 3);
    assert.equal(membership.fulfillments[0].originalTransactionId, null);
    assert.equal(membership.fulfillments[0].signedTransactionInfoCaptured, false);
    assert.equal(membership.fulfillments[0].idempotencyReviewed, false);

    const backend = JSON.parse(await readFile(path.join(reviewDir, 'ios-storekit-backend-verification.json'), 'utf8'));
    assert.equal(backend.ok, false);
    assert.equal(backend.backendVerified, false);
    assert.equal(backend.fulfilled, false);
    assert.equal(backend.idempotencyReviewed, false);
    assert.equal(backend.transactionId, null);
    assert.equal(backend.originalTransactionId, null);
    assert.equal(backend.orderId, null);
    assert.equal(backend.signedTransactionInfoSubmitted, false);
    assert.equal(backend.productIdMatched, false);
    assert.equal(backend.transactionIdMatched, false);
    assert.equal(backend.originalTransactionIdMatched, false);
    assert.equal(backend.signedTransactionVerified, false);
    assert.equal(backend.appAccountTokenMatched, false);
    assert.equal(backend.nativeBearerOwnerMatched, false);
    assert.equal(backend.serverNotificationsV2Reviewed, false);

    const coinPackTemplate = JSON.parse(await readFile(path.join(reviewDir, 'ios-storekit-coin-pack-purchase.json'), 'utf8'));
    assert.equal(coinPackTemplate.fulfillmentContract.kind, 'coinPack');
    assert.equal(coinPackTemplate.originalTransactionId, null);
    assert.equal(coinPackTemplate.signedTransactionInfoCaptured, false);
    assert.equal(coinPackTemplate.fulfillment.coinDelta, 100);
    assert.equal(coinPackTemplate.fulfillment.originalTransactionId, null);
    assert.equal(coinPackTemplate.fulfillment.signedTransactionInfoCaptured, false);
    assert.equal(coinPackTemplate.fulfillment.idempotencyReviewed, false);

    const readiness = JSON.parse(await readFile(path.join(reviewDir, 'ios-storekit-launch-readiness.json'), 'utf8'));
    assert.equal(readiness.ok, false);
    assert.equal(readiness.template, true);
    assert.equal(readiness.checks.appleIapOnlyConfirmed, false);
    assert.equal(readiness.checks.membershipV1V2V3Purchased, false);
    assert.equal(readiness.defects.thirdPartyPaymentEntry, null);
    assert.equal(readiness.defects.missingRestoreEvidence, null);
    assert.deepEqual(readiness.requiredRunMetadata, [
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
    ]);
    assert.equal(readiness.storekitRun.storekitRunSessionId, '<stable id for this StoreKit sandbox/TestFlight run>');
    assert.equal(readiness.storekitRun.device, 'iPhone 15 Pro / TestFlight sandbox');
    assert.equal(readiness.storekitRun.backendUrl, 'https://metal-ways-hunt.loca.lt');
    assert.match(readiness.storekitRun.reviewDir, /ios-storekit-review-2026-06-05-test/);
    assert.equal(readiness.storekitRun.sandboxAccount, '<sandbox Apple ID or reviewer account label>');
    assert.equal(readiness.storekitRun.storekitEnvironment, '<local-storekit | sandbox | testflight-sandbox>');
    assert.equal(readiness.storekitRun.appCommit, '<git commit hash of reviewed native build>');
    assert.equal(readiness.storekitRun.startedAt, null);
    assert.equal(readiness.storekitRun.completedAt, null);
    assert.equal(readiness.storekitRun.sameStoreKitRunConfirmed, false);
    assert.equal(readiness.storekitRun.allTransactionsFromSameAccount, false);
    assert.equal(readiness.fileReviews.productFetch.reviewed, false);
    assert.equal(readiness.fileReviews.productFetch.sha256, '<sha256 of the reviewed StoreKit file>');
    assert.equal(readiness.fileReviews.productFetch.operatorNote, '');

    await writeFile(path.join(reviewDir, 'ios-storekit-run-session.json'), `${JSON.stringify({
      ok: false,
      notLaunchEvidence: true,
      replacesStoreKitEvidence: false,
      storekitRunSessionId: 'storekit-20260605T010203Z-abc1234',
      startedAt: '2026-06-05T01:02:03Z',
      completedAt: '2026-06-05T01:15:30Z',
      backendUrl: 'https://metal-ways-hunt.loca.lt',
      device: 'iPhone 15 Pro / TestFlight sandbox',
      sandboxAccount: 'sandbox-reviewer@example.test',
      storekitEnvironment: 'testflight-sandbox',
      appBuild: '1.0 (42)',
      appCommit: 'abcdef1234567890',
      backendRunId: 'backend-run-20260605',
      reviewDir: path.relative(root, reviewDir).split(path.sep).join('/'),
      reviewFilesExpected: [
        'ios-storekit-product-fetch.json',
        'ios-storekit-membership-purchase.json',
        'ios-storekit-coin-pack-purchase.json',
        'ios-storekit-starshop-purchase.json',
        'ios-storekit-rename-card-purchase.json',
        'ios-storekit-restore-purchase.json',
        'ios-storekit-backend-verification.json',
      ],
      reviewFilesCaptured: [
        'ios-storekit-product-fetch.json',
        'ios-storekit-membership-purchase.json',
        'ios-storekit-coin-pack-purchase.json',
        'ios-storekit-starshop-purchase.json',
        'ios-storekit-rename-card-purchase.json',
        'ios-storekit-restore-purchase.json',
        'ios-storekit-backend-verification.json',
      ],
    }, null, 2)}\n`);

    const templateBindingResult = await runNodeFile(bindingHelperFile);
    assert.equal(templateBindingResult.code, 1);
    assert.match(templateBindingResult.stderr, /invalid-storekit-review-files/);
    assert.match(templateBindingResult.stderr, /review JSON is still a fail-closed template/);

    await writeValidStoreKitJsonReviews(reviewDir);
    const duplicateReviewJson = duplicateCoinPackAndBackendReviewJson();
    await writeFile(path.join(reviewDir, 'ios-storekit-coin-pack-purchase.json'), duplicateReviewJson);
    await writeFile(path.join(reviewDir, 'ios-storekit-backend-verification.json'), duplicateReviewJson);
    const duplicateBindingResult = await runNodeFile(bindingHelperFile);
    assert.equal(duplicateBindingResult.code, 1);
    assert.match(duplicateBindingResult.stderr, /duplicate-storekit-review-files/);

    await writeValidStoreKitJsonReviews(reviewDir);
    const bindingResult = await runNodeFile(bindingHelperFile);
    assert.equal(bindingResult.code, 0, bindingResult.stderr);
    const bindingPayload = JSON.parse(bindingResult.stdout);
    assert.equal(bindingPayload.ok, true);
    assert.equal(bindingPayload.notLaunchEvidence, true);
    assert.equal(bindingPayload.replacesStoreKitEvidence, false);
    assert.equal(bindingPayload.bound.length, 7);
    assert.match(bindingPayload.next, /Set storekitRun metadata/);

    const boundReadiness = JSON.parse(await readFile(path.join(reviewDir, 'ios-storekit-launch-readiness.json'), 'utf8'));
    assert.equal(boundReadiness.ok, false);
    assert.equal(boundReadiness.template, true);
    assert.equal(boundReadiness.checks.appleIapOnlyConfirmed, false);
    assert.equal(boundReadiness.defects.thirdPartyPaymentEntry, null);
    assert.equal(boundReadiness.storekitRun.storekitRunSessionId, 'storekit-20260605T010203Z-abc1234');
    assert.equal(boundReadiness.storekitRun.device, 'iPhone 15 Pro / TestFlight sandbox');
    assert.equal(boundReadiness.storekitRun.backendUrl, 'https://metal-ways-hunt.loca.lt');
    assert.match(boundReadiness.storekitRun.reviewDir, /ios-storekit-review-2026-06-05-test/);
    assert.equal(boundReadiness.storekitRun.sandboxAccount, 'sandbox-reviewer@example.test');
    assert.equal(boundReadiness.storekitRun.storekitEnvironment, 'testflight-sandbox');
    assert.equal(boundReadiness.storekitRun.appBuild, '1.0 (42)');
    assert.equal(boundReadiness.storekitRun.appCommit, 'abcdef1234567890');
    assert.equal(boundReadiness.storekitRun.backendRunId, 'backend-run-20260605');
    assert.equal(boundReadiness.storekitRun.startedAt, '2026-06-05T01:02:03Z');
    assert.equal(boundReadiness.storekitRun.completedAt, '2026-06-05T01:15:30Z');
    assert.equal(boundReadiness.storekitRun.sameStoreKitRunConfirmed, false);
    assert.equal(boundReadiness.storekitRun.allTransactionsFromSameAccount, false);
    assert.equal(boundReadiness.fileReviews.productFetch.reviewed, false);
    assert.equal(
      boundReadiness.fileReviews.productFetch.sha256,
      sha256(await readFile(path.join(reviewDir, 'ios-storekit-product-fetch.json'))),
    );
    assert.equal(boundReadiness.fileReviews.productFetch.operatorNote, '');
    assert.equal(boundReadiness.sha256Binding.notLaunchEvidence, true);
    assert.equal(boundReadiness.sha256Binding.replacesStoreKitEvidence, false);
    assert.match(boundReadiness.sha256Binding.sessionManifest, /ios-storekit-run-session\.json/);

    const markdown = await readFile(path.resolve(root, payload.markdownFile), 'utf8');
    assert.match(markdown, /iOS StoreKit Review Pack/);
    assert.match(markdown, /StoreKit Configuration Audit/);
    assert.match(markdown, /Xcode StoreKit config: ios-native\/StoreKit\/QwishLaunch\.storekit/);
    assert.match(markdown, /Audit: PASS/);
    assert.match(markdown, /Operator checklist: .*ios-storekit-operator-checklist-2026-06-05-test\.md/);
    assert.match(markdown, /not StoreKit evidence/);
    assert.match(markdown, /bash .*ios-storekit-sandbox-capture-2026-06-05-test\.sh/);
    assert.match(markdown, /com\.qwish\.membership\.v1/);
    assert.match(markdown, /ios-storekit-backend-verification\.json/);
    assert.match(markdown, /fulfillment proof fields/);
    assert.match(markdown, /idempotency review/);
    assert.match(markdown, /SHA256 Binding Helper/);
    assert.match(markdown, /ios-storekit-bind-readiness-2026-06-05-test\.mjs/);
    assert.match(markdown, /refuses fail-closed templates/);
    assert.match(markdown, /duplicate review file content reused across reviews/);
    assert.match(markdown, /missing transaction\/order IDs/);
    assert.match(markdown, /StoreKit session manifest/);
    assert.match(markdown, /ios-storekit-run-session\.json/);
    assert.match(markdown, /fileReviews\.<review>\.sha256/);
    assert.match(markdown, /storekitRun/);
    assert.match(markdown, /same sandbox\/TestFlight run/);
    assert.match(markdown, /npm run ios:storekit-evidence/);

    await writeFile(path.join(dir, 'ios-storekit-operator-checklist-2026-06-05-test.md'), '# Custom StoreKit checklist\n');
    await writeFile(path.join(reviewDir, 'ios-storekit-coin-pack-purchase.json'), '{"ok":true,"custom":"preserve"}\n');
    const preservedResult = await runReviewPack([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro / TestFlight sandbox',
      '--backend-url', 'https://metal-ways-hunt.loca.lt',
      '--review-dir', reviewDir,
      '--output-dir', dir,
      '--date-label', '2026-06-05-test',
      '--json',
    ]);
    assert.equal(preservedResult.code, 0, preservedResult.stderr);
    const preserved = JSON.parse(preservedResult.stdout);
    assert.equal(preserved.operatorChecklistWritten, false);
    assert.equal(preserved.operatorChecklistPreserved, true);
    assert.ok(preserved.outputs.some(item => item.file.endsWith('ios-storekit-sandbox-capture-2026-06-05-test.sh') && item.written && item.generated));
    assert.ok(preserved.outputs.some(item => item.file.endsWith('ios-storekit-bind-readiness-2026-06-05-test.mjs') && item.written && item.generated));
    assert.ok(preserved.templates.some(item => item.file.endsWith('ios-storekit-coin-pack-purchase.json') && item.preserved));
    assert.equal(await readFile(path.join(dir, 'ios-storekit-operator-checklist-2026-06-05-test.md'), 'utf8'), '# Custom StoreKit checklist\n');
    const coinPack = JSON.parse(await readFile(path.join(reviewDir, 'ios-storekit-coin-pack-purchase.json'), 'utf8'));
    assert.equal(coinPack.custom, 'preserve');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS StoreKit review pack rejects placeholder backend URLs while staying fail-closed', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-ios-storekit-review-pack-url-'));
  try {
    const result = await runReviewPack([
      '--backend-url', 'https://qwish.example.com',
      '--review-dir', path.join(dir, 'ios-storekit-review-2026-06-05-test'),
      '--output-dir', dir,
      '--date-label', '2026-06-05-test',
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.status, 'blocked-before-storekit-sandbox-review');
    assert.equal(payload.backendUrlOk, false);
    assert.match(payload.errors.join('\n'), /backend URL must be a real HTTPS URL/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
