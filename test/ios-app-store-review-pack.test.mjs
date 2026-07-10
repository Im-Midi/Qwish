import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const appStoreScreenshotFixtureDir = path.join(root, 'test/fixtures/ios-app-store-screenshots');

async function runScript(args) {
  const child = spawn(process.execPath, ['scripts/prepare-ios-app-store-review-pack.mjs', ...args], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', data => { stdout += data; });
  child.stderr.on('data', data => { stderr += data; });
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
  child.stdout.on('data', data => { stdout += data; });
  child.stderr.on('data', data => { stderr += data; });
  const code = await new Promise(resolve => child.once('exit', resolve));
  return { code, stdout, stderr };
}

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

test('iOS App Store review pack writes fail-closed templates and helpers', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-app-store-review-pack-'));
  try {
    const result = await runScript([
      '--operator', 'NG',
      '--backend-url', 'https://reviewer.qwish.app',
      '--test-account', 'reviewer account stored in App Store Connect notes',
      '--iap-notes', 'StoreKit sandbox products configured in App Store Connect',
      '--output-dir', dir,
      '--date-label', '2026-06-05-test',
      '--force',
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, true);
    assert.equal(payload.status, 'app-store-review-pack-ready');
    assert.equal(payload.notLaunchEvidence, true);
    assert.equal(payload.replacesAppStoreEvidence, false);
    assert.equal(payload.failClosed, true);
    assert.match(payload.operatorChecklist, /ios-app-store-operator-checklist-2026-06-05-test\.md$/);
    assert.match(payload.submissionReadiness, /ios-app-store-review-2026-06-05-test\/ios-app-store-submission-readiness\.json$/);
    assert.match(payload.submissionSession, /ios-app-store-review-2026-06-05-test\/ios-app-store-submission-session\.json$/);
    assert.match(payload.screenshotHelper, /ios-app-store-screenshot-capture-2026-06-05-test\.sh$/);
    assert.match(payload.bindReadinessHelper, /ios-app-store-bind-readiness-2026-06-05-test\.mjs$/);
    assert.equal(payload.requiredScreenshots.iphone.length, 5);
    assert.equal(payload.requiredScreenshots.ipad.length, 5);
    assert.ok(payload.nextCommands.some(command => /ios:app-store-evidence/.test(command)));

    const readiness = JSON.parse(await readFile(path.join(root, payload.submissionReadiness), 'utf8'));
    assert.equal(readiness.ok, false);
    assert.equal(readiness.template, true);
    assert.equal(readiness.notLaunchEvidence, true);
    assert.equal(readiness.replacesAppStoreEvidence, false);
    assert.equal(readiness.kind, 'ios-app-store-submission-readiness');
    assert.equal(readiness.submissionRun.backendUrl, 'https://reviewer.qwish.app');
    assert.equal(readiness.submissionRun.privacyLabelsVersion, 2);
    assert.match(readiness.submissionRun.screenshotSet, /ios-app-store-screenshots-2026-06-05-test$/);
    assert.equal(readiness.submissionRun.appStoreConnectDraftConfirmed, false);
    assert.equal(readiness.submissionRun.screenshotsFromSameBuildConfirmed, false);
    assert.equal(readiness.submissionRun.reviewNotesMatchBackendConfirmed, false);
    assert.equal(readiness.submissionRun.privacyLabelsReviewedForThisSubmission, false);
    assert.deepEqual(Object.keys(readiness.screenshotReviews).sort(), ['1', '2', '3', '4', '5']);
    assert.deepEqual(Object.keys(readiness.ipadScreenshotReviews).sort(), ['1', '2', '3', '4', '5']);
    assert.ok(Object.values(readiness.screenshotReviews).every(review => review.reviewed === false));
    assert.ok(Object.values(readiness.ipadScreenshotReviews).every(review => review.reviewed === false));

    const checklist = await readFile(path.join(root, payload.operatorChecklist), 'utf8');
    assert.match(checklist, /iOS App Store Asset Operator Checklist/);
    assert.match(checklist, /qwish-screenshot-1\.png/);
    assert.match(checklist, /qwish-ipad-screenshot-1\.png/);
    assert.match(checklist, /Submission readiness/);
    assert.match(checklist, /shasum -a 256/);

    const markdown = await readFile(path.join(root, payload.markdownFile), 'utf8');
    assert.match(markdown, /iOS App Store Review Pack/);
    assert.match(markdown, /Final public HTTPS reviewer backend/);
    assert.match(markdown, /Temporary tunnels/);
    assert.match(markdown, /ios-app-store-submission-session\.json/);
    assert.match(markdown, /ios:gate/);

    const screenshotHelper = await readFile(path.join(root, payload.screenshotHelper), 'utf8');
    assert.match(screenshotHelper, /Xcode 26 or later/);
    assert.match(screenshotHelper, /IPHONE_UDID/);
    assert.match(screenshotHelper, /IPAD_UDID/);
    assert.match(screenshotHelper, /xcrun simctl launch/);
    assert.match(screenshotHelper, /xcrun simctl io/);
    assert.match(screenshotHelper, /SIMCTL_CHILD_QWISH_CAPTURE_TARGET/);
    assert.doesNotMatch(screenshotHelper, /Chrome|screenshot-templates\.html|--headless/);
    assert.match(screenshotHelper, /qwish-ipad-screenshot-\$index\.png/);
    assert.match(screenshotHelper, /SUBMISSION_RUN_SESSION_ID/);
    assert.match(screenshotHelper, /ios-app-store-submission-session\.json/);
    assert.match(screenshotHelper, /Submitted native app bundle version\/build/);

    const bindHelper = await readFile(path.join(root, payload.bindReadinessHelper), 'utf8');
    assert.match(bindHelper, /createHash/);
    assert.match(bindHelper, /`\$\{spec\.prefix\}-\$\{index\}\.png`/);
    assert.match(bindHelper, /sessionManifest\?\.submissionRunSessionId/);
    assert.match(bindHelper, /sessionManifest\?\.appCommit/);
    assert.match(bindHelper, /invalid-ios-app-store-screenshots/);
    assert.match(bindHelper, /invalid PNG signature/);
    assert.match(bindHelper, /expected \$\{spec\.width\}x\$\{spec\.height\}/);
    assert.match(bindHelper, /duplicate-ios-app-store-screenshots/);
    assert.match(bindHelper, /seenSha256/);
    assert.match(bindHelper, /reviewed=true\/operatorNote/);

    const screenshotDir = path.join(root, payload.screenshotDir);
    const fakePng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d,
    ]);
    for (let index = 1; index <= 5; index += 1) {
      await writeFile(path.join(screenshotDir, `qwish-screenshot-${index}.png`), Buffer.concat([fakePng, Buffer.from(`iphone-${index}`)]));
      await writeFile(path.join(screenshotDir, `qwish-ipad-screenshot-${index}.png`), Buffer.concat([fakePng, Buffer.from(`ipad-${index}`)]));
    }
    await writeFile(path.join(root, payload.submissionSession), `${JSON.stringify({
      ok: false,
      notLaunchEvidence: true,
      replacesAppStoreEvidence: false,
      submissionRunSessionId: 'appstore-20260605T010203Z-abc1234',
      startedAt: '2026-06-05T01:02:03Z',
      completedAt: '2026-06-05T01:12:03Z',
      backendUrl: 'https://reviewer.qwish.app',
      appBuild: '1.0 (42)',
      appCommit: 'abcdef1234567890',
      screenshotSet: payload.screenshotDir,
      privacyLabelsVersion: 2,
      reviewNotesVersion: 'ASC-review-notes-v1',
      appStoreConnectDraft: 'draft-20260605',
      reviewDir: payload.reviewDir,
      screenshotFiles: [
        'qwish-screenshot-1.png',
        'qwish-ipad-screenshot-1.png',
      ],
    }, null, 2)}\n`);

    const invalidBindingResult = await runNodeFile(path.join(root, payload.bindReadinessHelper));
    assert.notEqual(invalidBindingResult.code, 0);
    assert.match(invalidBindingResult.stderr, /invalid-ios-app-store-screenshots/);
    assert.match(invalidBindingResult.stderr, /invalid PNG signature|expected 1290x2796|expected 2064x2752/);

    for (let index = 1; index <= 5; index += 1) {
      await writeFile(
        path.join(screenshotDir, `qwish-screenshot-${index}.png`),
        await readFile(path.join(appStoreScreenshotFixtureDir, `qwish-screenshot-${index}.png`)),
      );
      await writeFile(
        path.join(screenshotDir, `qwish-ipad-screenshot-${index}.png`),
        await readFile(path.join(appStoreScreenshotFixtureDir, `qwish-ipad-screenshot-${index}.png`)),
      );
    }
    await writeFile(
      path.join(screenshotDir, 'qwish-screenshot-2.png'),
      await readFile(path.join(appStoreScreenshotFixtureDir, 'qwish-screenshot-1.png')),
    );
    const duplicateBindingResult = await runNodeFile(path.join(root, payload.bindReadinessHelper));
    assert.notEqual(duplicateBindingResult.code, 0);
    assert.match(duplicateBindingResult.stderr, /duplicate-ios-app-store-screenshots/);
    assert.match(duplicateBindingResult.stderr, /qwish-screenshot-2\.png/);
    assert.match(duplicateBindingResult.stderr, /duplicateOf/);

    for (let index = 1; index <= 5; index += 1) {
      await writeFile(
        path.join(screenshotDir, `qwish-screenshot-${index}.png`),
        await readFile(path.join(appStoreScreenshotFixtureDir, `qwish-screenshot-${index}.png`)),
      );
      await writeFile(
        path.join(screenshotDir, `qwish-ipad-screenshot-${index}.png`),
        await readFile(path.join(appStoreScreenshotFixtureDir, `qwish-ipad-screenshot-${index}.png`)),
      );
    }

    const bindingResult = await runNodeFile(path.join(root, payload.bindReadinessHelper));
    assert.equal(bindingResult.code, 0, bindingResult.stderr);
    assert.match(bindingResult.stdout, /Bound screenshot SHA256 values/);
    const boundReadiness = JSON.parse(await readFile(path.join(root, payload.submissionReadiness), 'utf8'));
    assert.equal(boundReadiness.ok, false);
    assert.equal(boundReadiness.template, true);
    assert.equal(boundReadiness.notLaunchEvidence, true);
    assert.equal(boundReadiness.submissionRun.submissionRunSessionId, 'appstore-20260605T010203Z-abc1234');
    assert.equal(boundReadiness.submissionRun.backendUrl, 'https://reviewer.qwish.app');
    assert.equal(boundReadiness.submissionRun.appBuild, '1.0 (42)');
    assert.equal(boundReadiness.submissionRun.appCommit, 'abcdef1234567890');
    assert.equal(boundReadiness.submissionRun.screenshotSet, payload.screenshotDir);
    assert.equal(boundReadiness.submissionRun.privacyLabelsVersion, 2);
    assert.equal(boundReadiness.submissionRun.reviewNotesVersion, 'ASC-review-notes-v1');
    assert.equal(boundReadiness.submissionRun.startedAt, '2026-06-05T01:02:03Z');
    assert.equal(boundReadiness.submissionRun.completedAt, '2026-06-05T01:12:03Z');
    assert.equal(boundReadiness.submissionRun.appStoreConnectDraftConfirmed, false);
    assert.equal(boundReadiness.submissionRun.screenshotsFromSameBuildConfirmed, false);
    assert.equal(boundReadiness.submissionRun.reviewNotesMatchBackendConfirmed, false);
    assert.equal(boundReadiness.submissionRun.privacyLabelsReviewedForThisSubmission, false);
    assert.equal(boundReadiness.screenshotReviews['1'].reviewed, false);
    assert.equal(
      boundReadiness.screenshotReviews['1'].sha256,
      sha256(await readFile(path.join(appStoreScreenshotFixtureDir, 'qwish-screenshot-1.png'))),
    );
    assert.equal(boundReadiness.ipadScreenshotReviews['1'].reviewed, false);
    assert.equal(
      boundReadiness.ipadScreenshotReviews['1'].sha256,
      sha256(await readFile(path.join(appStoreScreenshotFixtureDir, 'qwish-ipad-screenshot-1.png'))),
    );
    assert.match(boundReadiness.sha256Binding.sessionManifest, /ios-app-store-submission-session\.json/);

    const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
    const checklistDoc = await readFile(path.join(root, 'docs/IOS_LAUNCH_CHECKLIST.md'), 'utf8');
    assert.equal(pkg.scripts['ios:app-store-review-pack'], 'node scripts/prepare-ios-app-store-review-pack.mjs');
    assert.match(checklistDoc, /ios:app-store-review-pack/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
