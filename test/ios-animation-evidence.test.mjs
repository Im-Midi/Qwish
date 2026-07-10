import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const animationReviewFixture = path.join(
  root,
  'docs/prelaunch/browser-matrix-screenshots-2026-06-05/chrome-home.png',
);

async function runScript(args) {
  const child = spawn(process.execPath, ['scripts/collect-ios-animation-evidence.mjs', ...args], {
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

function tinyPngFixture() {
  return Buffer.from(
    '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6300010000050001a50d0a2d0000000049454e44ae426082',
    'hex',
  );
}

const animationReviews = ['movement', 'capture', 'battle', 'gacha'];

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function reviewDirForEvidence(dir) {
  const relative = path.relative(root, dir);
  if (!relative.startsWith('..') && !path.isAbsolute(relative)) {
    return relative.split(path.sep).join('/');
  }
  return dir;
}

async function validFileReviews(dir) {
  return Object.fromEntries(await Promise.all(animationReviews.map(async review => [
    review,
    {
      reviewed: true,
      sha256: sha256(await readFile(path.join(dir, `ios-animation-${review}.png`))),
      operatorNote: `${review} native animation media reviewed for launch visual quality.`,
    },
  ])));
}

function validQualityAttestation(overrides = {}) {
  return {
    ok: true,
    reviewer: 'NG',
    device: 'iPhone 15 Pro Simulator / iOS 18',
    renderer: 'SwiftUI Canvas',
    reviewedAt: '2026-06-05T04:00:00.000Z',
    requiredCaptureMetadata: [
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
    ],
    capture: {
      nativeRunSessionId: 'native-run-20260605-0400',
      device: 'iPhone 15 Pro Simulator / iOS 18',
      renderer: 'SwiftUI Canvas',
      reviewDir: '',
      appBuild: '1.6.0 (160)',
      appCommit: '2787267f',
      screenScale: 3,
      captureSource: 'Xcode simulator iPhone 15 Pro',
      startedAt: '2026-06-05T04:00:00.000Z',
      completedAt: '2026-06-05T04:05:00.000Z',
      sameNativeRunConfirmed: true,
      reducedMotionFallbackReviewed: true,
    },
    reviewedFiles: {
      movement: 'ios-animation-movement',
      capture: 'ios-animation-capture',
      battle: 'ios-animation-battle',
      gacha: 'ios-animation-gacha',
    },
    fileReviews: {},
    checks: {
      nativeRendererConfirmed: true,
      zeroGifRuntimeConfirmed: true,
      spriteSheetTextureAtlasConfirmed: true,
      movementFrameClarityConfirmed: true,
      captureTimingReadable: true,
      battleLayeringReadable: true,
      gachaRevealReadable: true,
      controlsRemainVisible: true,
      reviewFilesMatchNativeRun: true,
    },
    defects: {
      blurOrOverscaledSprite: false,
      blackLineArtifacts: false,
      retainedGhosting: false,
      frameJitter: false,
      gifFallback: false,
      webPreviewArtifact: false,
    },
    ...overrides,
  };
}

async function writeQualityAttestation(dir, overrides = {}) {
  const fileReviews = overrides.fileReviews || (await validFileReviews(dir));
  const capture = {
    ...validQualityAttestation().capture,
    reviewDir: reviewDirForEvidence(dir),
    ...(overrides.capture || {}),
  };
  await writeFile(
    path.join(dir, 'ios-animation-visual-quality.json'),
    `${JSON.stringify(validQualityAttestation({ fileReviews, ...overrides, capture }), null, 2)}\n`,
  );
}

test('iOS animation evidence command verifies source shape but refuses missing visual reviews', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const checklist = await readFile(path.join(root, 'docs/IOS_LAUNCH_CHECKLIST.md'), 'utf8');
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const releaseNotes = await readFile(path.join(root, 'docs/RELEASE_NOTES_v1.0.md'), 'utf8');
  const script = await readFile(path.join(root, 'scripts/collect-ios-animation-evidence.mjs'), 'utf8');
  const reviewManifest = JSON.parse(await readFile(path.join(root, 'ios-native/Animation/QwishAnimationReviewManifest.json'), 'utf8'));

  assert.equal(pkg.scripts['ios:animation-evidence'], 'node scripts/collect-ios-animation-evidence.mjs');
  assert.match(checklist, /ios:animation-evidence/);
  assert.match(runbook, /ios:animation-evidence/);
  assert.match(releaseNotes, /ios:animation-evidence/);
  assert.match(script, /QwishAnimationSmoke/);
  assert.match(script, /noGifInBundle/);
  assert.match(script, /QwishAnimationReviewManifest\.json/);
  assert.match(script, /QwishNativeCreatureSheets\.json/);
  assert.equal(reviewManifest.bundleIdentifier, 'com.qwish.petparadise');
  assert.equal(reviewManifest.renderer, 'SwiftUI Canvas');
  assert.equal(reviewManifest.requiresSpriteSheet, true);
  assert.equal(reviewManifest.requiresZeroGif, true);
  assert.deepEqual(reviewManifest.renderQualityContract, {
    minFramePaddingPixels: 2,
    maxSpritePointSize: 112,
    maxSpriteScale: 1.12,
    sourceRectPixelSnapping: true,
    nearestNeighborInterpolation: true,
    canvasClearsEveryFrame: true,
    textureBleedGuard: true,
    reducedMotionRequired: true,
  });
  assert.equal(reviewManifest.visualQualityAttestationFile, 'ios-animation-visual-quality.json');
  assert.deepEqual(reviewManifest.requiredReviewFiles, [
    'ios-animation-movement',
    'ios-animation-capture',
    'ios-animation-battle',
    'ios-animation-gacha',
  ]);
  assert.deepEqual(reviewManifest.requiredQualityChecks, [
    'nativeRendererConfirmed',
    'zeroGifRuntimeConfirmed',
    'spriteSheetTextureAtlasConfirmed',
    'movementFrameClarityConfirmed',
    'captureTimingReadable',
    'battleLayeringReadable',
    'gachaRevealReadable',
    'controlsRemainVisible',
    'reviewFilesMatchNativeRun',
  ]);
  assert.deepEqual(reviewManifest.requiredDefectFlags, [
    'blurOrOverscaledSprite',
    'blackLineArtifacts',
    'retainedGhosting',
    'frameJitter',
    'gifFallback',
    'webPreviewArtifact',
  ]);
  assert.deepEqual(reviewManifest.requiredCaptureMetadata, [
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
  assert.deepEqual(reviewManifest.reviews.map(review => review.key), ['movement', 'capture', 'battle', 'gacha']);

  const help = await runScript(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /collect-ios-animation-evidence\.mjs/);
  assert.match(help.stdout, /--operator-checklist/);

  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-animation-evidence-'));
  const report = path.join(dir, 'ios-animation-evidence.json');
  const operatorChecklist = path.join(dir, 'ios-animation-operator-checklist-2026-06-05.md');
  try {
    const checklistResult = await runScript([
      '--operator-checklist', operatorChecklist,
      '--json',
    ]);
    assert.equal(checklistResult.code, 0, checklistResult.stderr);
    const checklistPayload = JSON.parse(checklistResult.stdout);
    assert.equal(checklistPayload.ok, true);
    assert.equal(checklistPayload.mode, 'operator-checklist');
    assert.equal(checklistPayload.requiredReviews, 4);
    assert.equal(checklistPayload.operatorChecklist, operatorChecklist);
    assert.equal(checklistPayload.written, true);
    assert.equal(checklistPayload.preserved, false);
    assert.equal(checklistPayload.reviewManifest, path.join(root, 'ios-native/Animation/QwishAnimationReviewManifest.json'));
    assert.deepEqual(checklistPayload.reviews, ['movement', 'capture', 'battle', 'gacha']);

    const checklistText = await readFile(operatorChecklist, 'utf8');
    assert.match(checklistText, /iOS Native Animation Operator Checklist \(2026-06-05\)/);
    assert.match(checklistText, /QwishAnimationReviewManifest\.json/);
    assert.match(checklistText, /ios-animation-movement/);
    assert.match(checklistText, /ios-animation-battle/);
    assert.match(checklistText, /sprite sheet \/ texture atlas/);
    assert.match(checklistText, /not GIF runtime files/);
    assert.match(checklistText, /valid file signature/);
    assert.match(checklistText, /text placeholders/);
    assert.match(checklistText, /320x240/);
    assert.match(checklistText, /duplicate files reused across reviews/);
    assert.match(checklistText, /ios-animation-visual-quality\.json/);
    assert.match(checklistText, /render quality contract/);
    assert.match(checklistText, /max sprite size 112pt/);
    assert.match(checklistText, /max scene scale 1\.12/);
    assert.match(checklistText, /no oversized blur, black-line frame artifacts, retained ghosting, frame jitter, GIF fallback, or browser\/web preview artifact/);
    assert.match(checklistText, /"blurOrOverscaledSprite": false/);
    assert.match(checklistText, /"blackLineArtifacts": false/);
    assert.match(checklistText, /"retainedGhosting": false/);
    assert.match(checklistText, /"nativeRunSessionId": "<stable id from this simulator\/device recording run>"/);
    assert.match(checklistText, /"device": "<iPhone simulator\/device>"/);
    assert.match(checklistText, /"renderer": "SwiftUI Canvas"/);
    assert.match(checklistText, /"reviewDir":/);
    assert.match(checklistText, /"appCommit": "<git commit hash of reviewed native build>"/);
    assert.match(checklistText, /"startedAt":/);
    assert.match(checklistText, /"completedAt":/);
    assert.match(checklistText, /"sameNativeRunConfirmed": true/);
    assert.match(checklistText, /"reducedMotionFallbackReviewed": true/);
    assert.match(checklistText, /Record a stable `nativeRunSessionId`, device, renderer, review directory/);
    assert.match(checklistText, /"fileReviews":/);
    assert.match(checklistText, /"sha256": "<sha256 of ios-animation-movement media>"/);
    assert.match(checklistText, /fileReviews\.<review>\.sha256/);

    await writeFile(operatorChecklist, '# Custom animation checklist\n');
    const preservedChecklistResult = await runScript([
      '--operator-checklist', operatorChecklist,
      '--json',
    ]);
    assert.equal(preservedChecklistResult.code, 0, preservedChecklistResult.stderr);
    const preservedChecklistPayload = JSON.parse(preservedChecklistResult.stdout);
    assert.equal(preservedChecklistPayload.written, false);
    assert.equal(preservedChecklistPayload.preserved, true);
    assert.equal(await readFile(operatorChecklist, 'utf8'), '# Custom animation checklist\n');

    const result = await runScript([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro Simulator / iOS 18',
      '--renderer', 'SwiftUI Canvas',
      '--review-dir', dir,
      '--operator-checklist', operatorChecklist,
      '--skip-smoke',
      '--report', report,
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.renderer, 'SwiftUI Canvas');
    assert.equal(payload.reviewManifest.ok, true);
    assert.equal(payload.source.reviewManifest.ok, true);
    assert.equal(payload.source.files.reviewManifest, path.join(root, 'ios-native/Animation/QwishAnimationReviewManifest.json'));
    assert.equal(payload.source.files.nativeSheetsManifest, path.join(root, 'ios-native/Sources/QwishAnimation/Resources/CreatureSheets/QwishNativeCreatureSheets.json'));
    assert.equal(payload.source.nativeAssetQuality.ok, true);
    assert.equal(payload.source.nativeAssetQuality.productionCreatureCount, 438);
    assert.equal(payload.source.nativeAssetQuality.availableCreatureIds.length, 438);
    assert.equal(payload.source.nativeAssetQuality.animationCreatureIds.length, 438);
    assert.equal(payload.source.nativeAssetQuality.remoteCreatureCount, 434);
    assert.deepEqual(payload.source.nativeAssetQuality.missingProductionCreatureIds, []);
    assert.deepEqual(payload.source.nativeAssetQuality.invalidRemoteAnimations, []);
    assert.deepEqual(payload.source.nativeAssetQuality.missingCreatureIds, []);
    assert.deepEqual(payload.source.nativeAssetQuality.missingQuality, []);
    assert.deepEqual(payload.source.nativeAssetQuality.failedQuality, []);
    assert.equal(payload.source.nativeAssetQuality.assetQuality['1'].transparentPaddingConfirmed, true);
    assert.equal(payload.source.nativeAssetQuality.assetQuality['1'].unusedFramesTransparentConfirmed, true);
    assert.equal(payload.source.nativeAssetQuality.assetQuality['1'].textureBleedGuardConfirmed, true);
    assert.equal(payload.reviewManifest.visualQualityAttestationFile, 'ios-animation-visual-quality.json');
    assert.deepEqual(payload.reviewManifest.renderQualityErrors, []);
    assert.equal(payload.reviewManifest.renderQualityContract.maxSpritePointSize, 112);
    assert.equal(payload.reviewManifest.renderQualityContract.maxSpriteScale, 1.12);
    assert.deepEqual(payload.reviewManifest.missingQualityChecks, []);
    assert.deepEqual(payload.reviewManifest.missingDefectFlags, []);
    assert.deepEqual(payload.reviewManifest.missingCaptureMetadata, []);
    assert.equal(payload.source.hasRenderContract, true);
    assert.equal(payload.source.hasPixelSnapAndNearest, true);
    assert.equal(payload.source.hasRemoteAssetLoader, true);
    assert.equal(payload.source.hasDynamicCreatureWiring, true);
    assert.equal(payload.spriteSheet, true);
    assert.equal(payload.noGifInBundle, true);
    assert.deepEqual(Object.keys(payload.reviewed).sort(), ['battle', 'capture', 'gacha', 'movement']);
    assert.equal(Object.values(payload.reviewed).every(Boolean), false);
    assert.equal(payload.operatorChecklist, operatorChecklist);
    assert.ok(Object.values(payload.reviewFiles).every(file => file.endsWith('.mp4')));
    assert.equal(Object.values(payload.reviewFileStates).every(state => state.exists === false), true);
    assert.equal(payload.visualQuality.present, false);
    assert.equal(payload.visualQuality.ok, false);
    assert.match(payload.errors.join('\n'), /QwishAnimationSmoke was skipped|missing visual review files|visual quality attestation failed/);

    const saved = JSON.parse(await readFile(report, 'utf8'));
    assert.equal(saved.checklist.satisfiedByThisEvidence, false);
    assert.equal(saved.reviewManifest.ok, true);
    assert.equal(saved.operatorChecklist, operatorChecklist);
    assert.equal(saved.smoke.skipped, true);
    assert.equal(saved.visualQuality.ok, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS animation evidence refuses reused visual review files with duplicate hashes', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-animation-duplicate-review-'));
  const report = path.join(dir, 'ios-animation-evidence.json');
  try {
    await mkdir(dir, { recursive: true });
    const fixture = await readFile(animationReviewFixture);
    await Promise.all(['movement', 'capture', 'battle', 'gacha'].map(review => (
      writeFile(path.join(dir, `ios-animation-${review}.png`), fixture)
    )));

    const result = await runScript([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro Simulator / iOS 18',
      '--renderer', 'SwiftUI Canvas',
      '--review-dir', dir,
      '--skip-smoke',
      '--report', report,
      '--json',
    ]);

    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(Object.values(payload.reviewed).every(Boolean), true);
    assert.equal(Object.values(payload.reviewFileStates).every(state => state.valid === true), true);
    assert.equal(payload.duplicateReviews.length, 1);
    assert.deepEqual(payload.duplicateReviews[0], ['battle', 'capture', 'gacha', 'movement']);
    assert.match(payload.reviewFileStates.movement.sha256, /^[a-f0-9]{64}$/);
    assert.match(payload.errors.join('\n'), /duplicate visual review files/);
    assert.doesNotMatch(payload.errors.join('\n'), /missing visual review files|invalid visual review files/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS animation evidence refuses placeholder visual review files without image or video signatures', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-animation-placeholder-'));
  const report = path.join(dir, 'ios-animation-evidence.json');
  try {
    await Promise.all(['movement', 'capture', 'battle', 'gacha'].map(review => (
      writeFile(path.join(dir, `ios-animation-${review}.png`), `placeholder ${review}`)
    )));

    const result = await runScript([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro Simulator / iOS 18',
      '--renderer', 'SwiftUI Canvas',
      '--review-dir', dir,
      '--skip-smoke',
      '--report', report,
      '--json',
    ]);

    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(Object.values(payload.reviewed).every(Boolean), false);
    assert.equal(payload.reviewFileStates.movement.exists, true);
    assert.equal(payload.reviewFileStates.movement.valid, false);
    assert.match(payload.reviewFileStates.movement.error, /PNG signature/);
    assert.match(payload.errors.join('\n'), /invalid visual review files: movement, capture, battle, gacha/);
    assert.doesNotMatch(payload.errors.join('\n'), /missing visual review files/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS animation evidence refuses tiny image review files that cannot be visually reviewed', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-animation-tiny-review-'));
  const report = path.join(dir, 'ios-animation-evidence.json');
  try {
    await mkdir(dir, { recursive: true });
    await Promise.all(['movement', 'capture', 'battle', 'gacha'].map(review => (
      writeFile(path.join(dir, `ios-animation-${review}.png`), tinyPngFixture())
    )));

    const result = await runScript([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro Simulator / iOS 18',
      '--renderer', 'SwiftUI Canvas',
      '--review-dir', dir,
      '--skip-smoke',
      '--report', report,
      '--json',
    ]);

    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(Object.values(payload.reviewed).every(Boolean), false);
    assert.equal(payload.reviewFileStates.movement.exists, true);
    assert.equal(payload.reviewFileStates.movement.valid, false);
    assert.equal(payload.reviewFileStates.movement.width, 1);
    assert.equal(payload.reviewFileStates.movement.height, 1);
    assert.equal(payload.reviewFileStates.movement.dimensionsOk, false);
    assert.match(payload.reviewFileStates.movement.error, /too small/);
    assert.match(payload.errors.join('\n'), /invalid visual review files: movement, capture, battle, gacha/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS animation evidence accepts real visual review file signatures and dimensions before smoke and operator gates', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-animation-valid-signatures-'));
  const report = path.join(dir, 'ios-animation-evidence.json');
  try {
    await mkdir(dir, { recursive: true });
    const fixture = await readFile(animationReviewFixture);
    await Promise.all(['movement', 'capture', 'battle', 'gacha'].map(review => (
      writeFile(path.join(dir, `ios-animation-${review}.png`), Buffer.concat([fixture, Buffer.from(`\nreview:${review}\n`)]))
    )));
    await writeQualityAttestation(dir);

    const result = await runScript([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro Simulator / iOS 18',
      '--renderer', 'SwiftUI Canvas',
      '--review-dir', dir,
      '--skip-smoke',
      '--report', report,
      '--json',
    ]);

    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(Object.values(payload.reviewed).every(Boolean), true);
    assert.equal(Object.values(payload.reviewFileStates).every(state => state.exists === true && state.valid === true), true);
    assert.equal(Object.values(payload.reviewFileStates).every(state => state.mediaType === 'image'), true);
    assert.equal(Object.values(payload.reviewFileStates).every(state => state.dimensionsOk === true), true);
    assert.equal(Object.values(payload.reviewFileStates).every(state => state.width === 1440 && state.height === 1000), true);
    assert.equal(payload.duplicateReviews.length, 0);
    assert.equal(payload.visualQuality.ok, true);
    assert.equal(payload.visualQuality.fileReviews.gacha.reviewed, true);
    assert.equal(payload.visualQuality.capture.nativeRunSessionId, 'native-run-20260605-0400');
    assert.equal(payload.visualQuality.capture.device, 'iPhone 15 Pro Simulator / iOS 18');
    assert.equal(payload.visualQuality.capture.renderer, 'SwiftUI Canvas');
    assert.equal(payload.visualQuality.capture.reviewDir, reviewDirForEvidence(dir));
    assert.equal(payload.visualQuality.capture.appCommit, '2787267f');
    assert.equal(payload.visualQuality.capture.screenScale, 3);
    assert.equal(payload.visualQuality.capture.startedAt, '2026-06-05T04:00:00.000Z');
    assert.equal(payload.visualQuality.capture.completedAt, '2026-06-05T04:05:00.000Z');
    assert.equal(payload.visualQuality.capture.sameNativeRunConfirmed, true);
    assert.equal(payload.visualQuality.capture.reducedMotionFallbackReviewed, true);
    assert.equal(payload.visualQuality.fileReviews.gacha.sha256, payload.reviewFileStates.gacha.sha256);
    assert.equal(new Set(Object.values(payload.reviewFileStates).map(state => state.sha256)).size, 4);
    assert.doesNotMatch(payload.errors.join('\n'), /missing visual review files|invalid visual review files|duplicate visual review files|visual quality attestation failed/);
    assert.match(payload.errors.join('\n'), /QwishAnimationSmoke was skipped/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS animation evidence refuses visual quality attestation without native capture metadata', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-animation-capture-metadata-'));
  const report = path.join(dir, 'ios-animation-evidence.json');
  try {
    await mkdir(dir, { recursive: true });
    const fixture = await readFile(animationReviewFixture);
    await Promise.all(animationReviews.map(review => (
      writeFile(path.join(dir, `ios-animation-${review}.png`), Buffer.concat([fixture, Buffer.from(`\nreview:${review}\n`)]))
    )));
    await writeQualityAttestation(dir, {
      capture: {
        nativeRunSessionId: '<fill later>',
        device: '<fill later>',
        renderer: 'CSS',
        reviewDir: '<fill later>',
        appBuild: 'todo',
        appCommit: 'not-a-commit',
        screenScale: 1,
        captureSource: 'demo',
        startedAt: 'not-a-date',
        completedAt: '2026-06-05T03:00:00.000Z',
        sameNativeRunConfirmed: false,
        reducedMotionFallbackReviewed: false,
      },
    });

    const result = await runScript([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro Simulator / iOS 18',
      '--renderer', 'SwiftUI Canvas',
      '--review-dir', dir,
      '--skip-smoke',
      '--report', report,
      '--json',
    ]);

    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(Object.values(payload.reviewed).every(Boolean), true);
    assert.equal(Object.values(payload.reviewFileStates).every(state => state.valid === true), true);
    assert.equal(payload.visualQuality.present, true);
    assert.equal(payload.visualQuality.ok, false);
    assert.match(payload.visualQuality.errors.join('\n'), /capture\.nativeRunSessionId/);
    assert.match(payload.visualQuality.errors.join('\n'), /capture\.device/);
    assert.match(payload.visualQuality.errors.join('\n'), /capture\.renderer/);
    assert.match(payload.visualQuality.errors.join('\n'), /capture\.reviewDir/);
    assert.match(payload.visualQuality.errors.join('\n'), /capture\.appBuild/);
    assert.match(payload.visualQuality.errors.join('\n'), /capture\.appCommit/);
    assert.match(payload.visualQuality.errors.join('\n'), /capture\.screenScale/);
    assert.match(payload.visualQuality.errors.join('\n'), /capture\.captureSource/);
    assert.match(payload.visualQuality.errors.join('\n'), /capture\.startedAt/);
    assert.match(payload.visualQuality.errors.join('\n'), /capture\.sameNativeRunConfirmed/);
    assert.match(payload.visualQuality.errors.join('\n'), /capture\.reducedMotionFallbackReviewed/);
    assert.match(payload.errors.join('\n'), /visual quality attestation failed/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS animation evidence refuses visual quality attestation without artifact-bound file reviews', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-animation-file-review-binding-'));
  const report = path.join(dir, 'ios-animation-evidence.json');
  try {
    await mkdir(dir, { recursive: true });
    const fixture = await readFile(animationReviewFixture);
    await Promise.all(animationReviews.map(review => (
      writeFile(path.join(dir, `ios-animation-${review}.png`), Buffer.concat([fixture, Buffer.from(`\nreview:${review}\n`)]))
    )));
    const fileReviews = await validFileReviews(dir);
    fileReviews.movement.reviewed = false;
    delete fileReviews.capture;
    fileReviews.battle.sha256 = 'not-the-reviewed-media';
    fileReviews.gacha.operatorNote = 'short';
    await writeQualityAttestation(dir, { fileReviews });

    const result = await runScript([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro Simulator / iOS 18',
      '--renderer', 'SwiftUI Canvas',
      '--review-dir', dir,
      '--skip-smoke',
      '--report', report,
      '--json',
    ]);

    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(Object.values(payload.reviewed).every(Boolean), true);
    assert.equal(Object.values(payload.reviewFileStates).every(state => state.valid === true), true);
    assert.equal(payload.visualQuality.present, true);
    assert.equal(payload.visualQuality.ok, false);
    assert.match(payload.visualQuality.errors.join('\n'), /movement fileReview\.reviewed must be true/);
    assert.match(payload.visualQuality.errors.join('\n'), /capture fileReview is required/);
    assert.match(payload.visualQuality.errors.join('\n'), /battle fileReview\.sha256 must match/);
    assert.match(payload.visualQuality.errors.join('\n'), /gacha fileReview\.operatorNote/);
    assert.match(payload.errors.join('\n'), /visual quality attestation failed/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS animation evidence refuses visual quality attestation that reports launch-blocking artifacts', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-animation-quality-defects-'));
  const report = path.join(dir, 'ios-animation-evidence.json');
  try {
    await mkdir(dir, { recursive: true });
    const fixture = await readFile(animationReviewFixture);
    await Promise.all(['movement', 'capture', 'battle', 'gacha'].map(review => (
      writeFile(path.join(dir, `ios-animation-${review}.png`), Buffer.concat([fixture, Buffer.from(`\nreview:${review}\n`)]))
    )));
    await writeQualityAttestation(dir, {
      checks: {
        ...validQualityAttestation().checks,
        movementFrameClarityConfirmed: false,
      },
      defects: {
        ...validQualityAttestation().defects,
        blackLineArtifacts: true,
        retainedGhosting: true,
      },
    });

    const result = await runScript([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro Simulator / iOS 18',
      '--renderer', 'SwiftUI Canvas',
      '--review-dir', dir,
      '--skip-smoke',
      '--report', report,
      '--json',
    ]);

    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(Object.values(payload.reviewed).every(Boolean), true);
    assert.equal(Object.values(payload.reviewFileStates).every(state => state.valid === true), true);
    assert.equal(payload.visualQuality.present, true);
    assert.equal(payload.visualQuality.ok, false);
    assert.match(payload.visualQuality.errors.join('\n'), /movementFrameClarityConfirmed/);
    assert.match(payload.visualQuality.errors.join('\n'), /blackLineArtifacts/);
    assert.match(payload.visualQuality.errors.join('\n'), /retainedGhosting/);
    assert.match(payload.errors.join('\n'), /visual quality attestation failed/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
