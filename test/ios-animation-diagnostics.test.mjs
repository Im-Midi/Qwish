import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';

const root = path.resolve(import.meta.dirname, '..');
const reviewKeys = ['movement', 'capture', 'battle', 'gacha'];
const requiredReviewFiles = [
  'ios-animation-movement',
  'ios-animation-capture',
  'ios-animation-battle',
  'ios-animation-gacha',
];
const requiredQualityChecks = [
  'nativeRendererConfirmed',
  'zeroGifRuntimeConfirmed',
  'spriteSheetTextureAtlasConfirmed',
  'movementFrameClarityConfirmed',
  'captureTimingReadable',
  'battleLayeringReadable',
  'gachaRevealReadable',
  'controlsRemainVisible',
  'reviewFilesMatchNativeRun',
];
const defectFlags = [
  'blurOrOverscaledSprite',
  'blackLineArtifacts',
  'retainedGhosting',
  'frameJitter',
  'gifFallback',
  'webPreviewArtifact',
];

function mp4Fixture(label) {
  return Buffer.concat([
    Buffer.from([0x00, 0x00, 0x00, 0x18]),
    Buffer.from('ftypisom', 'ascii'),
    Buffer.from([0x00, 0x00, 0x02, 0x00]),
    Buffer.from('isomiso2', 'ascii'),
    Buffer.from(label, 'utf8'),
  ]);
}

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function writeValidVisualReviewFixtures(reviewDir) {
  const hashes = {};
  for (const [index, key] of reviewKeys.entries()) {
    const bytes = mp4Fixture(`${key}-${index}`);
    hashes[key] = sha256(bytes);
    await writeFile(path.join(reviewDir, `ios-animation-${key}.mp4`), bytes);
  }
  await writeFile(
    path.join(reviewDir, 'ios-animation-visual-quality.json'),
    `${JSON.stringify({
      ok: true,
      reviewer: 'QA',
      device: 'diagnostic simulator',
      renderer: 'SwiftUI Canvas',
      reviewedAt: '2026-06-05T12:00:00.000Z',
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
        nativeRunSessionId: 'diagnostic-run-20260605',
        device: 'diagnostic simulator',
        renderer: 'SwiftUI Canvas',
        reviewDir,
        appBuild: '1.6.0 (160)',
        appCommit: '2787267f',
        screenScale: 3,
        captureSource: 'Xcode simulator diagnostic run',
        startedAt: '2026-06-05T12:00:00.000Z',
        completedAt: '2026-06-05T12:05:00.000Z',
        sameNativeRunConfirmed: true,
        reducedMotionFallbackReviewed: true,
      },
      reviewedFiles: Object.fromEntries(reviewKeys.map(key => [key, `ios-animation-${key}`])),
      fileReviews: Object.fromEntries(reviewKeys.map(key => [key, {
        reviewed: true,
        sha256: hashes[key],
        operatorNote: `${key} native animation review material is readable and launch-safe.`,
      }])),
      checks: Object.fromEntries(requiredQualityChecks.map(key => [key, true])),
      defects: Object.fromEntries(defectFlags.map(key => [key, false])),
    }, null, 2)}\n`,
  );
}

async function runScript(args) {
  const child = spawn(process.execPath, ['scripts/diagnose-ios-animation-blocker.mjs', ...args], {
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

test('iOS animation diagnostics reports ready when native visual review fixtures exist', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const releaseNotes = await readFile(path.join(root, 'docs/RELEASE_NOTES_v1.0.md'), 'utf8');
  const queueScript = await readFile(path.join(root, 'scripts/prepare-launch-unblock-queue.mjs'), 'utf8');

  assert.equal(pkg.scripts['ios:animation-diagnostics'], 'node scripts/diagnose-ios-animation-blocker.mjs');
  assert.match(runbook, /ios:animation-diagnostics/);
  assert.match(releaseNotes, /ios:animation-diagnostics/);
  assert.match(queueScript, /ios:animation-diagnostics/);

  const help = await runScript(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /diagnose-ios-animation-blocker\.mjs/);

  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-animation-diagnostics-'));
  const reviewDir = path.join(dir, 'review');
  await mkdir(reviewDir);
  try {
    await writeValidVisualReviewFixtures(reviewDir);
    const evidence = path.join(dir, 'ios-animation-evidence.json');
    await writeFile(evidence, JSON.stringify({ ok: false, errors: [] }));
    const report = path.join(dir, 'ios-animation-diagnostics.json');
    const result = await runScript([
      '--review-dir', reviewDir,
      '--animation-evidence', evidence,
      '--report', report,
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, true);
    assert.equal(payload.status, 'pass');
    assert.equal(payload.reviewManifest.ok, true);
    assert.deepEqual(payload.reviewManifest.renderQualityErrors, []);
    assert.equal(payload.reviewManifest.renderQualityContract.maxSpritePointSize, 112);
    assert.equal(payload.reviewManifest.renderQualityContract.maxSpriteScale, 1.12);
    assert.equal(payload.source.spriteSheet, true);
    assert.equal(payload.source.noGifInBundle, true);
    assert.equal(payload.source.wiredInUi, true);
    assert.equal(payload.source.remoteAssetLoader, true);
    assert.equal(payload.source.dynamicCreatureWiring, true);
    assert.equal(payload.source.nativeAssetQualityOk, true);
    assert.deepEqual(payload.source.nativeAssetQualityErrors, []);
    assert.equal(payload.reviewValidation.ok, true);
    assert.equal(payload.reviewValidation.valid, 4);
    assert.equal(payload.reviewValidation.total, 4);
    assert.deepEqual(payload.reviewValidation.invalidReviewFiles, []);
    assert.equal(payload.readiness.ok, true);
    assert.deepEqual(payload.reviews.missing, []);
    assert.match(payload.nextCommand.join('\n'), /ios:animation-evidence/);

    const saved = JSON.parse(await readFile(report, 'utf8'));
    assert.equal(saved.ok, true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS animation diagnostics stays blocked when visual review files are missing', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-animation-diagnostics-blocked-'));
  try {
    const evidence = path.join(dir, 'ios-animation-evidence.json');
    await writeFile(evidence, JSON.stringify({
      ok: false,
      errors: ['missing visual review files: movement, capture, battle, gacha'],
    }));
    const result = await runScript([
      '--review-dir', path.join(dir, 'missing-review-dir'),
      '--animation-evidence', evidence,
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.status, 'blocked');
    assert.equal(payload.reviewManifest.ok, true);
    assert.deepEqual(payload.reviewManifest.renderQualityErrors, []);
    assert.equal(payload.source.nativeAssetQualityOk, true);
    assert.equal(payload.reviewValidation.ok, false);
    assert.deepEqual(payload.reviews.missing, requiredReviewFiles);
    assert.match(payload.recommendations.join('\n'), /Create missing native animation visual review files/);
    assert.match(payload.recommendations.join('\n'), /missing visual review files/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS animation diagnostics stays blocked when visual review files exist but fail validation', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-animation-diagnostics-invalid-'));
  const reviewDir = path.join(dir, 'review');
  await mkdir(reviewDir);
  try {
    for (const baseName of requiredReviewFiles) {
      await writeFile(path.join(reviewDir, `${baseName}.mp4`), 'fixture video');
    }
    const result = await runScript([
      '--review-dir', reviewDir,
      '--animation-evidence', path.join(dir, 'missing-evidence.json'),
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.status, 'blocked');
    assert.deepEqual(payload.reviews.missing, []);
    assert.equal(payload.reviewValidation.ok, false);
    assert.equal(payload.reviewValidation.valid, 0);
    assert.equal(payload.reviewValidation.total, 4);
    assert.equal(payload.reviewValidation.invalidReviewFiles.length, 4);
    assert.equal(payload.readiness.ok, false);
    assert.match(payload.recommendations.join('\n'), /Replace invalid native animation visual review files/);
    assert.match(payload.recommendations.join('\n'), /Fix ios-animation-visual-quality\.json/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
