import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const validReviewPng = path.join(root, 'docs/prelaunch/browser-matrix-screenshots-2026-06-05/chrome-home.png');

async function runScript(args) {
  const child = spawn(process.execPath, ['scripts/diagnose-manual-e2e-blocker.mjs', ...args], {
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

async function writeFormalArtifacts(artifactDir) {
  await mkdir(artifactDir, { recursive: true });
  const fixture = await readFile(validReviewPng);
  const shas = {};
  for (let index = 1; index <= 15; index += 1) {
    const id = `E2E-PP-HP-${String(index).padStart(2, '0')}`;
    const bytes = Buffer.concat([fixture, Buffer.from(`\nmanual-diagnostics:${id}\n`)]);
    await writeFile(path.join(artifactDir, `${id}.png`), bytes);
    shas[id] = createHash('sha256').update(bytes).digest('hex');
  }
  return shas;
}

async function writeLaunchReadiness(artifactDir, shas) {
  await writeFile(path.join(artifactDir, 'manual-e2e-launch-readiness.json'), `${JSON.stringify({
    ok: true,
    reviewer: 'QA',
    url: 'https://qwish.example.com',
    browser: 'Chrome / MacBook Air',
    reviewedAt: '2026-06-05T04:20:00.000Z',
    manualRun: {
      manualRunSessionId: 'manual-run-20260605-0420',
      testedUrl: 'https://qwish.example.com',
      browser: 'Chrome / MacBook Air',
      deviceProfile: 'MacBook Air 1440x800',
      appCommit: 'abcdef1234567890',
      accountPool: ['qa-bound-001', 'qa-endgame-001', 'qa-new-user-phone'],
      startedAt: '2026-06-05T04:00:00.000Z',
      completedAt: '2026-06-05T04:20:00.000Z',
      allCasesFromSameRunConfirmed: true,
      allArtifactsFromSameRunConfirmed: true,
    },
    checks: {
      zodiacWildCaptureBlocked: true,
      wildCaptureUsesUnifiedRules: true,
      zeroGifRuntimeConfirmed: true,
      webpSheetCssStepsConfirmed: true,
      shopGachaMacBookAirFitConfirmed: true,
      gachaUiQualityReviewed: true,
      assetLinksRendered: true,
      animationVisualQualityReviewed: true,
      rewardQuotaMathReviewed: true,
    },
    defects: {
      brokenImages: false,
      oversizedShopOrGachaLayout: false,
      gachaUiConfusing: false,
      gifRuntimeDependency: false,
      zodiacWildCaptureAllowed: false,
      animationGhostingOrBlackLine: false,
      rewardOrQuotaMismatch: false,
    },
    caseReviews: Object.fromEntries(Object.entries(shas).map(([id, artifactSha256]) => [id, {
      passed: true,
      artifactReviewed: true,
      artifactSha256,
      operatorNote: `${id} manually reviewed with matching formal artifact.`,
    }])),
  }, null, 2)}\n`);
}

test('manual E2E diagnostics reports ready when formal artifacts and readiness exist', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const releaseNotes = await readFile(path.join(root, 'docs/RELEASE_NOTES_v1.0.md'), 'utf8');
  const launchChecklist = await readFile(path.join(root, 'docs/LAUNCH_CHECKLIST.md'), 'utf8');
  const queueScript = await readFile(path.join(root, 'scripts/prepare-launch-unblock-queue.mjs'), 'utf8');

  assert.equal(pkg.scripts['prelaunch:manual-e2e-diagnostics'], 'node scripts/diagnose-manual-e2e-blocker.mjs');
  assert.match(runbook, /manual-e2e-diagnostics/);
  assert.match(releaseNotes, /manual-e2e-diagnostics/);
  assert.match(launchChecklist, /manual-e2e-diagnostics/);
  assert.match(queueScript, /manual-e2e-diagnostics/);

  const help = await runScript(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /diagnose-manual-e2e-blocker\.mjs/);

  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-manual-e2e-diagnostics-'));
  const artifactDir = path.join(dir, 'manual-e2e-artifacts');
  const evidence = path.join(dir, 'manual-e2e-evidence.json');
  const report = path.join(dir, 'manual-e2e-diagnostics.json');
  try {
    const shas = await writeFormalArtifacts(artifactDir);
    await writeLaunchReadiness(artifactDir, shas);
    await writeFile(evidence, JSON.stringify({ ok: false, errors: [] }));
    const result = await runScript([
      '--artifact-dir', artifactDir,
      '--manual-e2e-evidence', evidence,
      '--url', 'https://qwish.example.com',
      '--browser', 'Chrome / MacBook Air',
      '--report', report,
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, true);
    assert.equal(payload.status, 'pass');
    assert.equal(payload.publicUrl.productionReady, true);
    assert.equal(payload.artifactValidation.valid, 15);
    assert.equal(payload.artifactValidation.total, 15);
    assert.deepEqual(payload.artifactValidation.missing, []);
    assert.equal(payload.readiness.ok, true);
    assert.match(payload.nextCommand.join('\n'), /prelaunch:manual-e2e-evidence/);

    const saved = JSON.parse(await readFile(report, 'utf8'));
    assert.equal(saved.ok, true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('manual E2E diagnostics stays blocked when formal artifacts and readiness are missing', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-manual-e2e-diagnostics-blocked-'));
  const artifactDir = path.join(dir, 'missing-artifacts');
  const evidence = path.join(dir, 'manual-e2e-evidence.json');
  try {
    await writeFile(evidence, JSON.stringify({
      ok: false,
      errors: ['missing Happy Path artifacts: E2E-PP-HP-01'],
    }));
    const result = await runScript([
      '--artifact-dir', artifactDir,
      '--manual-e2e-evidence', evidence,
      '--url', 'https://metal-ways-hunt.loca.lt',
      '--browser', 'Chrome / MacBook Air',
      '--report', path.join(dir, 'manual-e2e-diagnostics.json'),
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.status, 'blocked');
    assert.equal(payload.publicUrl.classification, 'temporary-tunnel');
    assert.equal(payload.artifactValidation.valid, 0);
    assert.equal(payload.artifactValidation.missing.length, 15);
    assert.equal(payload.readiness.ok, false);
    assert.match(payload.recommendations.join('\n'), /final public HTTPS production domain/);
    assert.match(payload.recommendations.join('\n'), /manual-e2e-launch-readiness/);
    assert.match(payload.manualE2eEvidenceErrors.join('\n'), /missing Happy Path artifacts/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
