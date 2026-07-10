import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

async function runTemplates(args) {
  const child = spawn(process.execPath, ['scripts/prepare-ios-readiness-templates.mjs', ...args], {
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

test('iOS readiness templates are fail-closed and preserve filled evidence by default', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const checklist = await readFile(path.join(root, 'docs/IOS_LAUNCH_CHECKLIST.md'), 'utf8');
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const releaseNotes = await readFile(path.join(root, 'docs/RELEASE_NOTES_v1.0.md'), 'utf8');
  const runPack = await readFile(path.join(root, 'scripts/prepare-ios-native-run-pack.mjs'), 'utf8');
  const queue = await readFile(path.join(root, 'scripts/prepare-launch-unblock-queue.mjs'), 'utf8');

  assert.equal(pkg.scripts['ios:readiness-templates'], 'node scripts/prepare-ios-readiness-templates.mjs');
  assert.match(checklist, /ios:readiness-templates/);
  assert.match(runbook, /ios:readiness-templates/);
  assert.match(releaseNotes, /ios:readiness-templates/);
  assert.match(runPack, /ios:readiness-templates/);
  assert.match(queue, /ios:readiness-templates/);

  const help = await runTemplates(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /prepare-ios-readiness-templates\.mjs/);
  assert.match(help.stdout, /do not\s+satisfy ios:gate/);

  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-ios-readiness-templates-'));
  try {
    const result = await runTemplates([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro Simulator / iOS 18',
      '--backend-url', 'https://qwish.example.com',
      '--output-dir', dir,
      '--date-label', '2026-06-05-test',
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, true);
    assert.equal(payload.status, 'templates-ready');
    assert.equal(payload.notLaunchEvidence, true);
    assert.equal(payload.replacesIosGateEvidence, false);
    assert.equal(payload.failClosed, true);
    assert.equal(payload.outputs.length, 4);
    assert.equal(payload.outputs.filter(item => item.written).length, 4);

    const nativeUiPath = path.join(dir, 'ios-native-ui-screenshots-2026-06-05-test/ios-native-ui-launch-readiness.json');
    const storekitPath = path.join(dir, 'ios-storekit-review-2026-06-05-test/ios-storekit-launch-readiness.json');
    const animationPath = path.join(dir, 'ios-animation-review-2026-06-05-test/ios-animation-visual-quality.json');
    const appStorePath = path.join(dir, 'ios-app-store-review-2026-06-05-test/ios-app-store-submission-readiness.json');
    const nativeUi = JSON.parse(await readFile(nativeUiPath, 'utf8'));
    const storekit = JSON.parse(await readFile(storekitPath, 'utf8'));
    const animation = JSON.parse(await readFile(animationPath, 'utf8'));
    const appStore = JSON.parse(await readFile(appStorePath, 'utf8'));

    assert.equal(nativeUi.ok, false);
    assert.equal(nativeUi.template, true);
    assert.equal(nativeUi.notLaunchEvidence, true);
    assert.equal(nativeUi.device, 'iPhone 15 Pro Simulator / iOS 18');
    assert.equal(nativeUi.baseUrl, 'https://qwish.example.com');
    assert.deepEqual(nativeUi.requiredNativeRunMetadata, [
      'nativeRunSessionId',
      'device',
      'baseUrl',
      'appBuild',
      'appCommit',
      'screenshotSet',
      'startedAt',
      'completedAt',
      'sameNativeRunConfirmed',
      'allScreenshotsFromSameRunConfirmed',
    ]);
    assert.equal(nativeUi.nativeRun.nativeRunSessionId, '<stable id for this native UI screenshot run>');
    assert.equal(nativeUi.nativeRun.device, 'iPhone 15 Pro Simulator / iOS 18');
    assert.equal(nativeUi.nativeRun.baseUrl, 'https://qwish.example.com');
    assert.equal(nativeUi.nativeRun.appBuild, '<bundle version/build>');
    assert.equal(nativeUi.nativeRun.appCommit, '<git commit hash of reviewed native build>');
    assert.equal(nativeUi.nativeRun.screenshotSet, 'docs/prelaunch/ios-native-ui-screenshots-2026-06-05-test');
    assert.equal(nativeUi.nativeRun.sameNativeRunConfirmed, false);
    assert.equal(nativeUi.nativeRun.allScreenshotsFromSameRunConfirmed, false);
    assert.equal(nativeUi.screenshots.profile, 'ios-native-ui-profile.png');
    assert.equal(nativeUi.screenshots['gacha-single'], 'ios-native-ui-gacha-single.png');
    assert.equal(nativeUi.screenshots['shop-starshop'], 'ios-native-ui-shop-starshop.png');
    assert.equal(nativeUi.ipadScreenshots.home, 'ios-native-ui-ipad-home.png');
    assert.equal(nativeUi.ipadScreenshots.gacha, 'ios-native-ui-ipad-gacha.png');
    assert.equal(nativeUi.ipadScreenshots.shop, 'ios-native-ui-ipad-shop.png');
    assert.equal(nativeUi.checks.nativeSwiftUiConfirmed, false);
    assert.equal(nativeUi.checks.ipadRegularSidebarConfirmed, false);
    assert.equal(nativeUi.defects.webViewOrBrowserPreview, null);
    assert.equal(nativeUi.defects.ipadPhoneScaledLayout, null);
    assert.equal(Object.keys(nativeUi.screenReviews).length, 12);
    assert.equal(Object.keys(nativeUi.ipadScreenReviews).length, 3);
    assert.equal(nativeUi.screenReviews.login.reviewed, false);
    assert.equal(nativeUi.screenReviews.login.screenshotSha256, '<sha256 of the reviewed PNG>');
    assert.equal(nativeUi.screenReviews.profile.operatorNote, '');
    assert.equal(nativeUi.ipadScreenReviews.home.reviewed, false);
    assert.equal(nativeUi.ipadScreenReviews.shop.screenshotSha256, '<sha256 of the reviewed PNG>');

    assert.equal(storekit.ok, false);
    assert.equal(storekit.template, true);
    assert.ok(storekit.productIds.includes('com.qwish.membership.v1'));
    assert.ok(storekit.productIds.includes('com.qwish.starshop.set.common'));
    assert.equal(storekit.reviewedFiles.backendVerification, 'ios-storekit-backend-verification');
    assert.deepEqual(storekit.requiredRunMetadata, [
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
    assert.equal(storekit.storekitRun.storekitRunSessionId, '<stable id for this StoreKit sandbox/TestFlight run>');
    assert.equal(storekit.storekitRun.device, 'iPhone 15 Pro Simulator / iOS 18');
    assert.equal(storekit.storekitRun.backendUrl, 'https://qwish.example.com');
    assert.match(storekit.storekitRun.reviewDir, /ios-storekit-review-2026-06-05-test/);
    assert.equal(storekit.storekitRun.sandboxAccount, '<sandbox Apple ID or reviewer account label>');
    assert.equal(storekit.storekitRun.storekitEnvironment, '<local-storekit | sandbox | testflight-sandbox>');
    assert.equal(storekit.storekitRun.appBuild, '<bundle version/build>');
    assert.equal(storekit.storekitRun.appCommit, '<git commit hash of reviewed native build>');
    assert.equal(storekit.storekitRun.backendRunId, '<backend deployment/run/log id>');
    assert.equal(storekit.storekitRun.startedAt, null);
    assert.equal(storekit.storekitRun.completedAt, null);
    assert.equal(storekit.storekitRun.sameStoreKitRunConfirmed, false);
    assert.equal(storekit.storekitRun.allTransactionsFromSameAccount, false);
    assert.equal(storekit.fileReviews.backendVerification.reviewed, false);
    assert.equal(storekit.fileReviews.backendVerification.sha256, '<sha256 of the reviewed StoreKit file>');
    assert.equal(storekit.fileReviews.backendVerification.operatorNote, '');
    assert.equal(storekit.checks.backendReceiptVerified, false);
    assert.equal(storekit.defects.thirdPartyPaymentEntry, null);

    assert.equal(animation.ok, false);
    assert.equal(animation.template, true);
    assert.equal(animation.renderer, 'SwiftUI Canvas');
    assert.deepEqual(animation.requiredCaptureMetadata, [
      'nativeRunSessionId',
      'device',
      'renderer',
      'reviewDir',
      'appBuild',
      'appCommit',
      'screenScale',
      'captureSource',
      'startedAt',
      'completedAt',
      'sameNativeRunConfirmed',
      'reducedMotionFallbackReviewed',
    ]);
    assert.equal(animation.capture.nativeRunSessionId, '<stable id from this simulator/device recording run>');
    assert.equal(animation.capture.device, 'iPhone 15 Pro Simulator / iOS 18');
    assert.equal(animation.capture.renderer, 'SwiftUI Canvas');
    assert.match(animation.capture.reviewDir, /ios-animation-review-2026-06-05-test$/);
    assert.equal(animation.capture.appBuild, '<bundle version/build>');
    assert.equal(animation.capture.appCommit, '<git commit hash of reviewed native build>');
    assert.equal(animation.capture.screenScale, null);
    assert.equal(animation.capture.captureSource, 'Xcode native capture on iPhone 15 Pro Simulator / iOS 18');
    assert.equal(animation.capture.startedAt, null);
    assert.equal(animation.capture.completedAt, null);
    assert.equal(animation.capture.sameNativeRunConfirmed, false);
    assert.equal(animation.capture.reducedMotionFallbackReviewed, false);
    assert.equal(animation.reviewedFiles.gacha, 'ios-animation-gacha');
    assert.equal(animation.fileReviews.gacha.reviewed, false);
    assert.equal(animation.fileReviews.gacha.sha256, '<sha256 of the reviewed media>');
    assert.equal(animation.fileReviews.gacha.operatorNote, '');
    assert.equal(animation.checks.zeroGifRuntimeConfirmed, false);
    assert.equal(animation.defects.gifFallback, null);

    assert.equal(appStore.ok, false);
    assert.equal(appStore.template, true);
    assert.equal(appStore.kind, 'ios-app-store-submission-readiness');
    assert.deepEqual(appStore.requiredSubmissionMetadata, [
      'submissionRunSessionId',
      'backendUrl',
      'appBuild',
      'appCommit',
      'screenshotSet',
      'privacyLabelsVersion',
      'reviewNotesVersion',
      'startedAt',
      'completedAt',
      'appStoreConnectDraftConfirmed',
      'screenshotsFromSameBuildConfirmed',
      'reviewNotesMatchBackendConfirmed',
      'privacyLabelsReviewedForThisSubmission',
    ]);
    assert.equal(appStore.submissionRun.submissionRunSessionId, '<stable id for this App Store submission review run>');
    assert.equal(appStore.submissionRun.backendUrl, 'https://qwish.example.com');
    assert.equal(appStore.submissionRun.appBuild, '<bundle version/build>');
    assert.equal(appStore.submissionRun.appCommit, '<git commit hash of submitted native build>');
    assert.equal(appStore.submissionRun.screenshotSet, 'docs/prelaunch/ios-app-store-screenshots-2026-06-05-test');
    assert.equal(appStore.submissionRun.startedAt, null);
    assert.equal(appStore.submissionRun.completedAt, null);
    assert.equal(appStore.submissionRun.appStoreConnectDraftConfirmed, false);
    assert.equal(appStore.submissionRun.screenshotsFromSameBuildConfirmed, false);
    assert.equal(appStore.submissionRun.reviewNotesMatchBackendConfirmed, false);
    assert.equal(appStore.submissionRun.privacyLabelsReviewedForThisSubmission, false);
    assert.equal(appStore.screenshotReviews['1'].reviewed, false);
    assert.equal(appStore.screenshotReviews['1'].sha256, '<sha256 of qwish-screenshot-1.png>');
    assert.equal(appStore.screenshotReviews['1'].operatorNote, '');
    assert.equal(appStore.ipadScreenshotReviews['1'].reviewed, false);
    assert.equal(appStore.ipadScreenshotReviews['1'].sha256, '<sha256 of qwish-ipad-screenshot-1.png>');
    assert.equal(appStore.ipadScreenshotReviews['1'].operatorNote, '');

    await writeFile(nativeUiPath, '{"operatorFilled":true}\n');
    const preserved = await runTemplates([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro Simulator / iOS 18',
      '--backend-url', 'https://qwish.example.com',
      '--output-dir', dir,
      '--date-label', '2026-06-05-test',
      '--json',
    ]);
    assert.equal(preserved.code, 0, preserved.stderr);
    const preservedPayload = JSON.parse(preserved.stdout);
    assert.equal(preservedPayload.outputs.find(item => item.file.endsWith('ios-native-ui-launch-readiness.json')).preserved, true);
    assert.equal(await readFile(nativeUiPath, 'utf8'), '{"operatorFilled":true}\n');

    const forced = await runTemplates([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro Simulator / iOS 18',
      '--backend-url', 'https://qwish.example.com',
      '--output-dir', dir,
      '--date-label', '2026-06-05-test',
      '--force',
      '--json',
    ]);
    assert.equal(forced.code, 0, forced.stderr);
    assert.equal(JSON.parse(await readFile(nativeUiPath, 'utf8')).template, true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
