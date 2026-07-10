import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const appStoreScreenshotFixtureDir = path.join(root, 'test/fixtures/ios-app-store-screenshots');

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

async function writeValidSubmissionReadiness(file, {
  backendUrl,
  screenshotDir,
  screenshotShas,
  ipadScreenshotShas,
}) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify({
    ok: true,
    template: false,
    notLaunchEvidence: false,
    kind: 'ios-app-store-submission-readiness',
    reviewer: 'QA',
    reviewedAt: '2026-06-05T04:30:00.000Z',
    requiredSubmissionMetadata: [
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
    ],
    submissionRun: {
      submissionRunSessionId: 'app-store-run-20260605-0430',
      backendUrl,
      appBuild: '1.0.0 (100)',
      appCommit: 'abcdef1234567890',
      screenshotSet: screenshotDir,
      privacyLabelsVersion: 2,
      reviewNotesVersion: 'app-store-connect-draft-20260605',
      startedAt: '2026-06-05T04:30:00.000Z',
      completedAt: '2026-06-05T04:45:00.000Z',
      appStoreConnectDraftConfirmed: true,
      screenshotsFromSameBuildConfirmed: true,
      reviewNotesMatchBackendConfirmed: true,
      privacyLabelsReviewedForThisSubmission: true,
    },
    screenshotReviews: Object.fromEntries([1, 2, 3, 4, 5].map(index => [String(index), {
      reviewed: true,
      sha256: screenshotShas[String(index)],
      operatorNote: `Screenshot ${index} reviewed from the same native App Store submission build.`,
    }])),
    ipadScreenshotReviews: Object.fromEntries([1, 2, 3, 4, 5].map(index => [String(index), {
      reviewed: true,
      sha256: ipadScreenshotShas[String(index)],
      operatorNote: `iPad screenshot ${index} reviewed from the same native App Store submission build.`,
    }])),
  }, null, 2)}\n`);
}

async function writeScreenshotFixtures(screenshotDir) {
  const screenshotShas = {};
  const ipadScreenshotShas = {};
  await mkdir(screenshotDir, { recursive: true });
  for (let index = 1; index <= 5; index += 1) {
    const iphoneBuffer = await readFile(path.join(appStoreScreenshotFixtureDir, `qwish-screenshot-${index}.png`));
    await writeFile(path.join(screenshotDir, `qwish-screenshot-${index}.png`), iphoneBuffer);
    screenshotShas[String(index)] = sha256(iphoneBuffer);

    const ipadBuffer = await readFile(path.join(appStoreScreenshotFixtureDir, `qwish-ipad-screenshot-${index}.png`));
    await writeFile(path.join(screenshotDir, `qwish-ipad-screenshot-${index}.png`), ipadBuffer);
    ipadScreenshotShas[String(index)] = sha256(ipadBuffer);
  }
  return { screenshotShas, ipadScreenshotShas };
}

async function runScript(args) {
  const child = spawn(process.execPath, ['scripts/diagnose-ios-app-store-blocker.mjs', ...args], {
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

test('iOS App Store diagnostics reports ready when submission assets are complete', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const checklist = await readFile(path.join(root, 'docs/IOS_LAUNCH_CHECKLIST.md'), 'utf8');
  const releaseNotes = await readFile(path.join(root, 'docs/RELEASE_NOTES_v1.0.md'), 'utf8');
  const queueScript = await readFile(path.join(root, 'scripts/prepare-launch-unblock-queue.mjs'), 'utf8');

  assert.equal(pkg.scripts['ios:app-store-diagnostics'], 'node scripts/diagnose-ios-app-store-blocker.mjs');
  assert.match(runbook, /ios:app-store-diagnostics/);
  assert.match(checklist, /ios:app-store-diagnostics/);
  assert.match(releaseNotes, /ios:app-store-diagnostics/);
  assert.match(queueScript, /ios:app-store-diagnostics/);

  const help = await runScript(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /diagnose-ios-app-store-blocker\.mjs/);

  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-app-store-diagnostics-'));
  const screenshotDir = path.join(dir, 'screenshots');
  const submissionReadiness = path.join(dir, 'ios-app-store-submission-readiness.json');
  const evidence = path.join(dir, 'ios-app-store-evidence.json');
  const report = path.join(dir, 'ios-app-store-diagnostics.json');
  try {
    const { screenshotShas, ipadScreenshotShas } = await writeScreenshotFixtures(screenshotDir);
    await writeValidSubmissionReadiness(submissionReadiness, {
      backendUrl: 'https://reviewer.qwish.app',
      screenshotDir,
      screenshotShas,
      ipadScreenshotShas,
    });
    await writeFile(evidence, JSON.stringify({ ok: false, errors: [] }));

    const result = await runScript([
      '--screenshot-dir', screenshotDir,
      '--submission-readiness', submissionReadiness,
      '--app-store-evidence', evidence,
      '--backend-url', 'https://reviewer.qwish.app',
      '--test-account', 'reviewer account note',
      '--iap-notes', 'StoreKit sandbox products visible',
      '--report', report,
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, true);
    assert.equal(payload.status, 'pass');
    assert.equal(payload.screenshots.iphone.valid, 5);
    assert.equal(payload.screenshots.ipad.valid, 5);
    assert.equal(payload.screenshots.contentUnique, true);
    assert.equal(payload.assets.nativeAssetCatalog, true);
    assert.equal(payload.compliance.privacyLabels, true);
    assert.equal(payload.compliance.reviewNotes, true);
    assert.equal(payload.readiness.ok, true);
    assert.match(payload.nextCommand.join('\n'), /ios:app-store-evidence/);

    const saved = JSON.parse(await readFile(report, 'utf8'));
    assert.equal(saved.ok, true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS App Store diagnostics stays blocked when submission readiness and screenshots are missing', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-app-store-diagnostics-blocked-'));
  const screenshotDir = path.join(dir, 'missing-screenshots');
  const submissionReadiness = path.join(dir, 'missing-readiness.json');
  const evidence = path.join(dir, 'ios-app-store-evidence.json');
  try {
    await writeFile(evidence, JSON.stringify({
      ok: false,
      errors: ['Review Notes evidence is incomplete'],
    }));
    const result = await runScript([
      '--screenshot-dir', screenshotDir,
      '--submission-readiness', submissionReadiness,
      '--app-store-evidence', evidence,
      '--backend-url', 'https://qwish.example.com',
      '--report', path.join(dir, 'ios-app-store-diagnostics.json'),
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.status, 'blocked');
    assert.equal(payload.screenshots.iphone.valid, 0);
    assert.deepEqual(payload.screenshots.iphone.missing, [1, 2, 3, 4, 5]);
    assert.equal(payload.screenshots.ipad.valid, 0);
    assert.equal(payload.readiness.ok, false);
    assert.match(payload.recommendations.join('\n'), /submission-readiness/);
    assert.match(payload.recommendations.join('\n'), /temporary tunnels|reviewer backend|example domains/i);
    assert.match(payload.appStoreEvidenceErrors.join('\n'), /Review Notes evidence is incomplete/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
