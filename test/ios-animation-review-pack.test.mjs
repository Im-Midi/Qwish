import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const animationReviewFixture = path.join(
  root,
  'docs/prelaunch/browser-matrix-screenshots-2026-06-05/chrome-home.png',
);

async function runReviewPack(args) {
  const child = spawn(process.execPath, ['scripts/prepare-ios-animation-review-pack.mjs', ...args], {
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

async function fileExists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

test('iOS native animation review pack writes fail-closed visual review templates without fake media', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const checklist = await readFile(path.join(root, 'docs/IOS_LAUNCH_CHECKLIST.md'), 'utf8');
  const releaseNotes = await readFile(path.join(root, 'docs/RELEASE_NOTES_v1.0.md'), 'utf8');
  const runPackScript = await readFile(path.join(root, 'scripts/prepare-ios-native-run-pack.mjs'), 'utf8');
  const queueScript = await readFile(path.join(root, 'scripts/prepare-launch-unblock-queue.mjs'), 'utf8');

  assert.equal(pkg.scripts['ios:animation-review-pack'], 'node scripts/prepare-ios-animation-review-pack.mjs');
  assert.match(runbook, /ios:animation-review-pack/);
  assert.match(checklist, /ios:animation-review-pack/);
  assert.match(releaseNotes, /ios:animation-review-pack/);
  assert.match(runPackScript, /ios:animation-review-pack/);
  assert.match(queueScript, /ios:animation-review-pack/);

  const help = await runReviewPack(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /prepare-ios-animation-review-pack\.mjs/);
  assert.match(help.stdout, /fail-closed native animation visual review pack/);
  assert.match(help.stdout, /never creates fake screenshots or videos/);
  assert.match(help.stdout, /--auto-record/);
  assert.match(help.stdout, /--record-duration/);
  assert.match(help.stdout, /--record-warmup/);

  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-ios-animation-review-pack-'));
  const reviewDir = path.join(dir, 'ios-animation-review-2026-06-05-test');
  try {
    const result = await runReviewPack([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro Simulator / iOS 18',
      '--backend-url', 'https://metal-ways-hunt.loca.lt',
      '--renderer', 'SwiftUI Canvas',
      '--review-dir', reviewDir,
      '--output-dir', dir,
      '--date-label', '2026-06-05-test',
      '--skip-probe',
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.status, 'blocked-before-native-animation-recording');
    assert.equal(payload.notLaunchEvidence, true);
    assert.equal(payload.replacesAnimationEvidence, false);
    assert.equal(payload.requiresFullXcode, true);
    assert.equal(payload.requiresNativeMedia, true);
    assert.equal(payload.requiresVisualQualityAttestation, true);
    assert.equal(payload.requiresHumanNavigation, true);
    assert.equal(payload.requiresHumanReview, true);
    assert.equal(payload.supportsAutomatedRecording, true);
    assert.equal(payload.autoRecord, false);
    assert.equal(payload.recordDurationSeconds, 8);
    assert.equal(payload.recordWarmupSeconds, 3);
    assert.equal(payload.backendUrlOk, true);
    assert.match(payload.operatorChecklist, /ios-animation-operator-checklist-2026-06-05-test\.md/);
    assert.equal(payload.operatorChecklistWritten, true);
    assert.equal(payload.operatorChecklistPreserved, false);
    assert.equal(payload.xcodeProbe.skipped, true);
    assert.match(payload.errors.join('\n'), /Xcode probe skipped/);
    assert.deepEqual(payload.requiredReviews, ['movement', 'capture', 'battle', 'gacha']);
    assert.match(payload.requiredMediaFiles.join('\n'), /ios-animation-gacha/);
    assert.ok(Array.isArray(payload.visualDefectRubric.movement));
    assert.ok(payload.visualDefectRubric.movement.some(item => item.blockingDefects.includes('blackLineArtifacts')));
    assert.ok(payload.visualDefectRubric.movement.some(item => item.blockingDefects.includes('frameJitter')));
    assert.ok(payload.visualDefectRubric.movement.some(item => item.blockingDefects.includes('gifFallback')));
    assert.ok(payload.visualDefectRubric.gacha.some(item => item.blockingDefects.includes('retainedGhosting')));
    assert.ok(payload.visualDefectRubric.gacha.some(item => item.blockingDefects.includes('blurOrOverscaledSprite')));
    assert.ok(payload.visualDefectRubric.gacha.some(item => item.key === 'nativeUiFit'));
    assert.deepEqual(payload.manifestCheck.missingCaptureMetadata, []);
    assert.equal(payload.templates.length, 4);
    assert.match(payload.recordingShell, /ios-animation-recording-2026-06-05-test\.sh/);
    assert.match(payload.visualQualityBindingHelper, /ios-animation-bind-quality-2026-06-05-test\.mjs/);
    assert.match(payload.captureSessionManifest, /ios-animation-capture-session\.json/);
    assert.match(payload.nextCommands.join('\n'), /ios-animation-recording-2026-06-05-test\.sh/);
    assert.match(payload.nextCommands.join('\n'), /ios-animation-bind-quality-2026-06-05-test\.mjs/);
    assert.match(payload.nextCommands.join('\n'), /ios-animation-operator-checklist-2026-06-05-test\.md/);
    assert.match(payload.nextCommands.join('\n'), /ios:animation-evidence/);

    const checklistFile = path.join(dir, 'ios-animation-operator-checklist-2026-06-05-test.md');
    const operatorChecklist = await readFile(checklistFile, 'utf8');
    assert.match(operatorChecklist, /iOS Native Animation Operator Checklist/);
    assert.match(operatorChecklist, /Operator: NG/);
    assert.match(operatorChecklist, /iPhone 15 Pro Simulator \/ iOS 18/);
    assert.match(operatorChecklist, /ios-animation-review-2026-06-05-test/);
    assert.match(operatorChecklist, /ios-animation-movement/);
    assert.match(operatorChecklist, /ios-animation-capture/);
    assert.match(operatorChecklist, /ios-animation-battle/);
    assert.match(operatorChecklist, /ios-animation-gacha/);
    assert.match(operatorChecklist, /fileReviews\.<review>\.sha256/);
    assert.match(operatorChecklist, /npm run ios:animation-evidence/);

    const guide = await readFile(path.join(reviewDir, 'ios-animation-review-guide.md'), 'utf8');
    assert.match(guide, /iOS Native Animation Review Guide/);
    assert.match(guide, /Do not create placeholder media/);
    assert.match(guide, /ios-animation-movement/);
    assert.match(guide, /ios-animation-gacha/);
    assert.match(guide, /Visual Defect Rubric/);
    assert.match(guide, /blackLineArtifacts/);
    assert.match(guide, /retainedGhosting/);
    assert.match(guide, /frameJitter/);
    assert.match(guide, /gifFallback/);
    assert.match(guide, /SHA256 Binding Helper/);
    assert.match(guide, /ios-animation-bind-quality-2026-06-05-test\.mjs/);
    assert.match(guide, /does not mark `ok`, `reviewed`,/);
    assert.match(guide, /fileReviews\.<review>\.sha256/);
    assert.match(guide, /nativeRunSessionId/);
    assert.match(guide, /appCommit/);
    assert.match(guide, /startedAt/);
    assert.match(guide, /sameNativeRunConfirmed: true/);
    assert.match(guide, /reducedMotionFallbackReviewed: true/);

    const quality = JSON.parse(await readFile(path.join(reviewDir, 'ios-animation-visual-quality.json'), 'utf8'));
    assert.equal(quality.ok, false);
    assert.equal(quality.template, true);
    assert.equal(quality.notLaunchEvidence, true);
    assert.equal(quality.replacesAnimationEvidence, false);
    assert.deepEqual(quality.requiredCaptureMetadata, [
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
    assert.equal(quality.capture.nativeRunSessionId, '<stable id from this simulator/device recording run>');
    assert.equal(quality.capture.device, 'iPhone 15 Pro Simulator / iOS 18');
    assert.equal(quality.capture.renderer, 'SwiftUI Canvas');
    assert.equal(quality.capture.reviewDir, path.relative(root, reviewDir).split(path.sep).join('/'));
    assert.equal(quality.capture.appBuild, '<bundle version/build>');
    assert.equal(quality.capture.appCommit, '<git commit hash of reviewed native build>');
    assert.equal(quality.capture.screenScale, null);
    assert.equal(quality.capture.captureSource, 'Xcode native capture on iPhone 15 Pro Simulator / iOS 18');
    assert.equal(quality.capture.startedAt, null);
    assert.equal(quality.capture.completedAt, null);
    assert.equal(quality.capture.sameNativeRunConfirmed, false);
    assert.equal(quality.capture.reducedMotionFallbackReviewed, false);
    assert.equal(quality.checks.nativeRendererConfirmed, false);
    assert.equal(quality.checks.gachaRevealReadable, false);
    assert.equal(quality.defects.blackLineArtifacts, null);
    assert.equal(quality.defects.retainedGhosting, null);
    assert.equal(quality.visualDefectRubric.capture[0].key, 'throwAndResolve');
    assert.ok(quality.visualDefectRubric.battle[0].blockingDefects.includes('blackLineArtifacts'));
    assert.ok(quality.visualDefectRubric.gacha[1].requiredObservation.includes('safe-area'));
    assert.equal(quality.fileReviews.movement.reviewed, false);
    assert.equal(quality.fileReviews.movement.sha256, '<sha256 of the reviewed media>');
    assert.equal(quality.fileReviews.movement.operatorNote, '');
    assert.equal(quality.renderQualityContract.minFramePaddingPixels, 2);
    assert.equal(quality.renderQualityContract.nearestNeighborInterpolation, true);

    const recordingShell = await readFile(path.join(dir, 'ios-animation-recording-2026-06-05-test.sh'), 'utf8');
    assert.match(recordingShell, /xcrun simctl io "\$UDID" recordVideo/);
    assert.match(recordingShell, /AUTO_RECORD="\$\{QWISH_IOS_ANIMATION_AUTO_RECORD:-0\}"/);
    assert.match(recordingShell, /RECORD_DURATION_SECONDS="\$\{QWISH_IOS_ANIMATION_RECORD_DURATION:-8\}"/);
    assert.match(recordingShell, /RECORD_WARMUP_SECONDS="\$\{QWISH_IOS_ANIMATION_RECORD_WARMUP:-3\}"/);
    assert.match(recordingShell, /ios-animation-capture-session\.json/);
    assert.match(recordingShell, /CAPTURE_RUN_ID/);
    assert.match(recordingShell, /git -C "\$ROOT" rev-parse HEAD/);
    assert.match(recordingShell, /CFBundleShortVersionString/);
    assert.match(recordingShell, /mediaCaptured/);
    assert.match(recordingShell, /"autoRecord": os\.environ\["AUTO_RECORD"\] == "1"/);
    assert.match(recordingShell, /"recordDurationSeconds": os\.environ\["RECORD_DURATION_SECONDS"\]/);
    assert.match(recordingShell, /"recordWarmupSeconds": os\.environ\["RECORD_WARMUP_SECONDS"\]/);
    assert.match(recordingShell, /ios-animation-movement\.mp4/);
    assert.match(recordingShell, /ios-animation-gacha\.mp4/);
    assert.match(recordingShell, /QWISH_API_BASE_URL/);
    assert.match(recordingShell, /SIMCTL_CHILD_QWISH_CAPTURE_TARGET="\$CAPTURE_TARGET"/);
    assert.match(recordingShell, /QWISH_CAPTURE_TARGET=\$CAPTURE_TARGET/);
    assert.match(recordingShell, /"movement"\) CAPTURE_TARGET="warehouse"/);
    assert.match(recordingShell, /"capture"\) CAPTURE_TARGET="wild"/);
    assert.match(recordingShell, /"battle"\) CAPTURE_TARGET="home"/);
    assert.match(recordingShell, /"gacha"\) CAPTURE_TARGET="gacha"/);
    assert.match(recordingShell, /Auto-record mode is enabled/);
    assert.match(recordingShell, /Prompted recording mode is enabled/);
    assert.match(recordingShell, /sleep "\$RECORD_WARMUP_SECONDS"/);
    assert.match(recordingShell, /sleep "\$RECORD_DURATION_SECONDS"/);
    assert.match(recordingShell, /ios-animation-bind-quality-2026-06-05-test\.mjs/);
    assert.match(recordingShell, /ios-animation-visual-quality\.json/);

    const bindingHelperFile = path.join(dir, 'ios-animation-bind-quality-2026-06-05-test.mjs');
    const bindingHelper = await readFile(bindingHelperFile, 'utf8');
    assert.match(bindingHelper, /notLaunchEvidence: true/);
    assert.match(bindingHelper, /replacesAnimationEvidence: false/);
    assert.match(bindingHelper, /SESSION_MANIFEST_FILE/);
    assert.match(bindingHelper, /readJsonIfExists/);
    assert.match(bindingHelper, /sessionManifest\?\.captureRunId/);
    assert.match(bindingHelper, /sessionManifest\?\.gitCommit/);
    assert.match(bindingHelper, /invalid-native-animation-review-media/);
    assert.match(bindingHelper, /validateReviewHeader/);
    assert.match(bindingHelper, /review image is too small/);
    assert.match(bindingHelper, /duplicateReviewGroups/);
    assert.match(bindingHelper, /quality\.requiredCaptureMetadata/);
    assert.match(bindingHelper, /quality\.capture\.nativeRunSessionId/);
    assert.match(bindingHelper, /quality\.capture\.appCommit/);
    assert.match(bindingHelper, /quality\.capture\.startedAt/);
    assert.match(bindingHelper, /quality\.capture\.reducedMotionFallbackReviewed/);
    assert.match(bindingHelper, /reviewed: previous\.reviewed === true/);
    assert.doesNotMatch(bindingHelper, /quality\.ok\s*=/);
    assert.doesNotMatch(bindingHelper, /quality\.checks\s*=/);
    assert.doesNotMatch(bindingHelper, /quality\.defects\s*=/);

    assert.equal(await fileExists(path.join(reviewDir, 'ios-animation-movement.png')), false);
    assert.equal(await fileExists(path.join(reviewDir, 'ios-animation-capture.mp4')), false);

    await writeFile(path.join(reviewDir, 'ios-animation-capture-session.json'), `${JSON.stringify({
      ok: false,
      notLaunchEvidence: true,
      replacesAnimationEvidence: false,
      captureRunId: 'animation-20260605T010203Z-abcdef1',
      startedAt: '2026-06-05T01:02:03Z',
      completedAt: '2026-06-05T01:05:03Z',
      gitCommit: 'abcdef1234567890abcdef1234567890abcdef12',
      appBuild: '1.6.0 (42)',
      backendUrl: 'https://metal-ways-hunt.loca.lt',
      device: 'iPhone 15 Pro Simulator / iOS 18',
      deviceUdid: 'iphone-udid',
      renderer: 'SwiftUI Canvas',
      captureSource: 'Xcode native animation recording on iPhone 15 Pro Simulator / iOS 18',
      scheme: 'Qwish',
      configuration: 'Debug',
      appPath: '/tmp/Qwish.app',
      requiredReviews: ['movement', 'capture', 'battle', 'gacha'],
      mediaCaptured: 4,
      mediaFiles: [
        'ios-animation-movement.png',
        'ios-animation-capture.png',
        'ios-animation-battle.png',
        'ios-animation-gacha.png',
      ],
    }, null, 2)}\n`);
    await writeFile(path.join(reviewDir, 'ios-animation-movement.mp4'), 'real movement media placeholder for hash binding only\n');
    await writeFile(path.join(reviewDir, 'ios-animation-capture.mov'), 'real capture media placeholder for hash binding only\n');
    await writeFile(path.join(reviewDir, 'ios-animation-battle.png'), 'real battle media placeholder for hash binding only\n');
    await writeFile(path.join(reviewDir, 'ios-animation-gacha.jpg'), 'real gacha media placeholder for hash binding only\n');
    const invalidBindingResult = await runNodeFile(bindingHelperFile);
    assert.notEqual(invalidBindingResult.code, 0);
    assert.match(invalidBindingResult.stderr, /invalid-native-animation-review-media/);
    assert.match(invalidBindingResult.stderr, /invalid MP4 signature|invalid MOV signature|invalid PNG signature|invalid JPEG signature/);

    const fixture = await readFile(animationReviewFixture);
    await Promise.all(['movement', 'capture', 'battle', 'gacha'].map(review => (
      writeFile(path.join(reviewDir, `ios-animation-${review}.png`), Buffer.concat([fixture, Buffer.from(`\nreview:${review}\n`)]))
    )));
    const bindingResult = await runNodeFile(bindingHelperFile);
    assert.equal(bindingResult.code, 0, bindingResult.stderr);
    const bindingPayload = JSON.parse(bindingResult.stdout);
    assert.equal(bindingPayload.ok, true);
    assert.equal(bindingPayload.notLaunchEvidence, true);
    assert.equal(bindingPayload.replacesAnimationEvidence, false);
    assert.equal(bindingPayload.bound.length, 4);
    assert.match(bindingPayload.next, /Set capture metadata, reviewed=true/);

    const boundQuality = JSON.parse(await readFile(path.join(reviewDir, 'ios-animation-visual-quality.json'), 'utf8'));
    assert.equal(boundQuality.ok, false);
    assert.equal(boundQuality.template, true);
    assert.equal(boundQuality.checks.nativeRendererConfirmed, false);
    assert.equal(boundQuality.defects.blackLineArtifacts, null);
    assert.equal(boundQuality.capture.nativeRunSessionId, 'animation-20260605T010203Z-abcdef1');
    assert.equal(boundQuality.capture.device, 'iPhone 15 Pro Simulator / iOS 18');
    assert.equal(boundQuality.capture.renderer, 'SwiftUI Canvas');
    assert.equal(boundQuality.capture.reviewDir, path.relative(root, reviewDir).split(path.sep).join('/'));
    assert.equal(boundQuality.capture.appBuild, '1.6.0 (42)');
    assert.equal(boundQuality.capture.appCommit, 'abcdef1234567890abcdef1234567890abcdef12');
    assert.equal(boundQuality.capture.captureSource, 'Xcode native animation recording on iPhone 15 Pro Simulator / iOS 18');
    assert.equal(boundQuality.capture.startedAt, '2026-06-05T01:02:03Z');
    assert.equal(boundQuality.capture.completedAt, '2026-06-05T01:05:03Z');
    assert.equal(boundQuality.capture.sameNativeRunConfirmed, false);
    assert.equal(boundQuality.capture.reducedMotionFallbackReviewed, false);
    assert.equal(boundQuality.fileReviews.movement.reviewed, false);
    assert.equal(
      boundQuality.fileReviews.movement.sha256,
      sha256(await readFile(path.join(reviewDir, 'ios-animation-movement.png'))),
    );
    assert.equal(
      boundQuality.fileReviews.capture.sha256,
      sha256(await readFile(path.join(reviewDir, 'ios-animation-capture.png'))),
    );
    assert.equal(
      boundQuality.fileReviews.battle.sha256,
      sha256(await readFile(path.join(reviewDir, 'ios-animation-battle.png'))),
    );
    assert.equal(boundQuality.fileReviews.movement.operatorNote, '');
    assert.equal(boundQuality.sha256Binding.notLaunchEvidence, true);
    assert.equal(boundQuality.sha256Binding.replacesAnimationEvidence, false);
    assert.match(boundQuality.sha256Binding.sessionManifest, /ios-animation-capture-session\.json/);

    const markdown = await readFile(path.resolve(root, payload.markdownFile), 'utf8');
    assert.match(markdown, /iOS Native Animation Review Pack/);
    assert.match(markdown, /not animation evidence/);
    assert.match(markdown, /real native movement, capture, battle, and gacha screenshots\/videos are still required/);
    assert.match(markdown, /Recording mode: prompted manual start\/stop/);
    assert.match(markdown, /QWISH_IOS_ANIMATION_AUTO_RECORD=1/);
    assert.match(markdown, /QWISH_IOS_ANIMATION_RECORD_DURATION=<seconds>/);
    assert.match(markdown, /visual-quality JSON remains fail-closed/);
    assert.match(markdown, /Operator checklist: .*ios-animation-operator-checklist-2026-06-05-test\.md/);
    assert.match(markdown, /Capture session manifest:/);
    assert.match(markdown, /ios-animation-capture-session\.json/);
    assert.match(markdown, /native animation run id, git commit, app build label/);
    assert.match(markdown, /ios-animation-operator-checklist-2026-06-05-test\.md/);
    assert.match(markdown, /Visual Defect Rubric/);
    assert.match(markdown, /spriteClarity/);
    assert.match(markdown, /impactLayering/);
    assert.match(markdown, /SHA256 Binding Helper/);
    assert.match(markdown, /ios-animation-bind-quality-2026-06-05-test\.mjs/);
    assert.match(markdown, /does not mark `ok`, `reviewed`, `checks`, or `defects`/);
    assert.match(markdown, /same native run/);
    assert.match(markdown, /reduced-motion fallback/);

    await writeFile(path.join(reviewDir, 'ios-animation-visual-quality.json'), '{"ok":true,"custom":"preserve"}\n');
    await writeFile(checklistFile, '# Custom checklist\n');
    const preservedResult = await runReviewPack([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro Simulator / iOS 18',
      '--backend-url', 'https://metal-ways-hunt.loca.lt',
      '--renderer', 'SwiftUI Canvas',
      '--review-dir', reviewDir,
      '--output-dir', dir,
      '--date-label', '2026-06-05-test',
      '--skip-probe',
      '--json',
    ]);
    assert.equal(preservedResult.code, 0, preservedResult.stderr);
    const preserved = JSON.parse(preservedResult.stdout);
    assert.ok(preserved.templates.some(item => item.file.endsWith('ios-animation-visual-quality.json') && item.preserved));
    assert.equal(preserved.operatorChecklistWritten, false);
    assert.equal(preserved.operatorChecklistPreserved, true);
    assert.match(preserved.operatorChecklistResult.file, /ios-animation-operator-checklist-2026-06-05-test\.md/);
    const preservedQuality = JSON.parse(await readFile(path.join(reviewDir, 'ios-animation-visual-quality.json'), 'utf8'));
    assert.equal(preservedQuality.custom, 'preserve');
    const preservedChecklist = await readFile(checklistFile, 'utf8');
    assert.equal(preservedChecklist, '# Custom checklist\n');

    const autoResult = await runReviewPack([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro Simulator / iOS 18',
      '--backend-url', 'https://metal-ways-hunt.loca.lt',
      '--renderer', 'SwiftUI Canvas',
      '--review-dir', path.join(dir, 'ios-animation-review-2026-06-05-auto-test'),
      '--output-dir', dir,
      '--date-label', '2026-06-05-auto-test',
      '--skip-probe',
      '--auto-record',
      '--record-duration', '2.5',
      '--record-warmup', '1.5',
      '--json',
    ]);
    assert.equal(autoResult.code, 0, autoResult.stderr);
    const autoPayload = JSON.parse(autoResult.stdout);
    assert.equal(autoPayload.ok, false);
    assert.equal(autoPayload.requiresHumanNavigation, false);
    assert.equal(autoPayload.requiresHumanReview, true);
    assert.equal(autoPayload.supportsAutomatedRecording, true);
    assert.equal(autoPayload.autoRecord, true);
    assert.equal(autoPayload.recordDurationSeconds, 2.5);
    assert.equal(autoPayload.recordWarmupSeconds, 1.5);
    const autoShell = await readFile(path.join(dir, 'ios-animation-recording-2026-06-05-auto-test.sh'), 'utf8');
    assert.match(autoShell, /AUTO_RECORD="\$\{QWISH_IOS_ANIMATION_AUTO_RECORD:-1\}"/);
    assert.match(autoShell, /RECORD_DURATION_SECONDS="\$\{QWISH_IOS_ANIMATION_RECORD_DURATION:-2.5\}"/);
    assert.match(autoShell, /RECORD_WARMUP_SECONDS="\$\{QWISH_IOS_ANIMATION_RECORD_WARMUP:-1.5\}"/);
    assert.match(autoShell, /Recording for \$RECORD_DURATION_SECONDS seconds/);
    const autoMarkdown = await readFile(path.resolve(root, autoPayload.markdownFile), 'utf8');
    assert.match(autoMarkdown, /Recording mode: auto 2.5s after 1.5s warmup/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS native animation review pack blocks renderer mismatch while staying fail-closed', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-ios-animation-review-pack-renderer-'));
  try {
    const result = await runReviewPack([
      '--backend-url', 'https://metal-ways-hunt.loca.lt',
      '--renderer', 'SpriteKit',
      '--review-dir', path.join(dir, 'ios-animation-review-2026-06-05-test'),
      '--output-dir', dir,
      '--date-label', '2026-06-05-test',
      '--skip-probe',
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.status, 'blocked-before-native-animation-recording');
    assert.equal(payload.manifestCheck.rendererAllowed, true);
    assert.equal(payload.manifestCheck.rendererMatchesManifest, false);
    assert.match(payload.errors.join('\n'), /must match --renderer SpriteKit/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
