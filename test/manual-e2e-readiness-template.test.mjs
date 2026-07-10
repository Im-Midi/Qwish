import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

async function runTemplate(args) {
  const child = spawn(process.execPath, ['scripts/prepare-manual-e2e-readiness-template.mjs', ...args], {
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

test('manual E2E launch readiness template is fail-closed and preserves filled evidence', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const checklist = await readFile(path.join(root, 'docs/LAUNCH_CHECKLIST.md'), 'utf8');
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const releaseNotes = await readFile(path.join(root, 'docs/RELEASE_NOTES_v1.0.md'), 'utf8');
  const runPack = await readFile(path.join(root, 'scripts/prepare-manual-e2e-run-pack.mjs'), 'utf8');
  const queue = await readFile(path.join(root, 'scripts/prepare-launch-unblock-queue.mjs'), 'utf8');

  assert.equal(pkg.scripts['prelaunch:manual-e2e-readiness-template'], 'node scripts/prepare-manual-e2e-readiness-template.mjs');
  assert.match(checklist, /manual-e2e-readiness-template/);
  assert.match(runbook, /manual-e2e-readiness-template/);
  assert.match(releaseNotes, /manual-e2e-readiness-template/);
  assert.match(runPack, /manual-e2e-readiness-template/);
  assert.match(queue, /manual-e2e-readiness-template/);

  const help = await runTemplate(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /prepare-manual-e2e-readiness-template\.mjs/);
  assert.match(help.stdout, /does not satisfy\s+launch:gate/);

  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-manual-e2e-readiness-template-'));
  try {
    const result = await runTemplate([
      '--operator', 'NG',
      '--url', 'https://qwish.example.com',
      '--browser', 'Chrome 126 / MacBook Air',
      '--artifact-dir', dir,
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, true);
    assert.equal(payload.status, 'template-ready');
    assert.equal(payload.notLaunchEvidence, true);
    assert.equal(payload.replacesManualEvidence, false);
    assert.equal(payload.failClosed, true);
    assert.equal(payload.written, true);
    assert.equal(payload.preserved, false);

    const readinessFile = path.join(dir, 'manual-e2e-launch-readiness.json');
    const readiness = JSON.parse(await readFile(readinessFile, 'utf8'));
    assert.equal(readiness.ok, false);
    assert.equal(readiness.template, true);
    assert.equal(readiness.notLaunchEvidence, true);
    assert.equal(readiness.replacesManualEvidence, false);
    assert.equal(readiness.reviewer, 'NG');
    assert.equal(readiness.url, 'https://qwish.example.com');
    assert.equal(readiness.browser, 'Chrome 126 / MacBook Air');
    assert.equal(readiness.reviewedAt, null);
    assert.deepEqual(readiness.requiredManualRunMetadata, [
      'manualRunSessionId',
      'testedUrl',
      'browser',
      'deviceProfile',
      'appCommit',
      'accountPool',
      'startedAt',
      'completedAt',
      'allCasesFromSameRunConfirmed',
      'allArtifactsFromSameRunConfirmed',
    ]);
    assert.equal(readiness.manualRun.manualRunSessionId, '<stable id for this manual Happy Path run>');
    assert.equal(readiness.manualRun.testedUrl, 'https://qwish.example.com');
    assert.equal(readiness.manualRun.browser, 'Chrome 126 / MacBook Air');
    assert.equal(readiness.manualRun.deviceProfile, '<MacBook Air 1440x800 or reviewed device>');
    assert.equal(readiness.manualRun.appCommit, '<git commit hash of reviewed build>');
    assert.deepEqual(readiness.manualRun.accountPool, ['<QA account labels used in this run>']);
    assert.equal(readiness.manualRun.startedAt, null);
    assert.equal(readiness.manualRun.completedAt, null);
    assert.equal(readiness.manualRun.allCasesFromSameRunConfirmed, false);
    assert.equal(readiness.manualRun.allArtifactsFromSameRunConfirmed, false);
    assert.equal(readiness.checks.zodiacWildCaptureBlocked, false);
    assert.equal(readiness.checks.webpSheetCssStepsConfirmed, false);
    assert.equal(readiness.checks.rewardQuotaMathReviewed, false);
    assert.equal(readiness.defects.gifRuntimeDependency, null);
    assert.equal(readiness.defects.animationGhostingOrBlackLine, null);
    assert.equal(Object.keys(readiness.caseReviews).length, 15);
    assert.equal(readiness.caseReviews['E2E-PP-HP-01'].passed, false);
    assert.equal(readiness.caseReviews['E2E-PP-HP-01'].artifactReviewed, false);
    assert.equal(readiness.caseReviews['E2E-PP-HP-01'].artifactSha256, '<sha256 of the reviewed artifact>');
    assert.equal(readiness.caseReviews['E2E-PP-HP-15'].operatorNote, '');

    await writeFile(readinessFile, '{"operatorFilled":true}\n');
    const preserved = await runTemplate([
      '--operator', 'NG',
      '--url', 'https://qwish.example.com',
      '--browser', 'Chrome 126 / MacBook Air',
      '--artifact-dir', dir,
      '--json',
    ]);
    assert.equal(preserved.code, 0, preserved.stderr);
    const preservedPayload = JSON.parse(preserved.stdout);
    assert.equal(preservedPayload.written, false);
    assert.equal(preservedPayload.preserved, true);
    assert.equal(await readFile(readinessFile, 'utf8'), '{"operatorFilled":true}\n');

    const forced = await runTemplate([
      '--operator', 'NG',
      '--url', 'https://qwish.example.com',
      '--browser', 'Chrome 126 / MacBook Air',
      '--artifact-dir', dir,
      '--force',
      '--json',
    ]);
    assert.equal(forced.code, 0, forced.stderr);
    assert.equal(JSON.parse(await readFile(readinessFile, 'utf8')).template, true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
