import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const tinyPng = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

async function runReviewBoard(args) {
  const child = spawn(process.execPath, ['scripts/prepare-manual-e2e-review-board.mjs', ...args], {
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

test('manual E2E review board creates fail-closed human review page', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const checklist = await readFile(path.join(root, 'docs/LAUNCH_CHECKLIST.md'), 'utf8');
  const releaseNotes = await readFile(path.join(root, 'docs/RELEASE_NOTES_v1.0.md'), 'utf8');
  const runPackScript = await readFile(path.join(root, 'scripts/prepare-manual-e2e-run-pack.mjs'), 'utf8');
  const queueScript = await readFile(path.join(root, 'scripts/prepare-launch-unblock-queue.mjs'), 'utf8');

  assert.equal(pkg.scripts['prelaunch:manual-e2e-review-board'], 'node scripts/prepare-manual-e2e-review-board.mjs');
  assert.match(runbook, /manual-e2e-review-board/);
  assert.match(checklist, /manual-e2e-review-board/);
  assert.match(releaseNotes, /manual-e2e-review-board/);
  assert.match(runPackScript, /manual-e2e-review-board/);
  assert.match(queueScript, /manual-e2e-review-board/);

  const help = await runReviewBoard(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /prepare-manual-e2e-review-board\.mjs/);
  assert.match(help.stdout, /does not satisfy launch:gate/);

  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-manual-e2e-review-board-'));
  const artifactDir = path.join(dir, 'manual-e2e-artifacts-2026-06-05-test');
  const candidateDir = path.join(dir, 'manual-e2e-candidate-artifacts-2026-06-05-test');
  try {
    await mkdir(candidateDir, { recursive: true });
    for (let index = 1; index <= 15; index += 1) {
      const id = `E2E-PP-HP-${String(index).padStart(2, '0')}`;
      await writeFile(path.join(candidateDir, `${id}.png`), tinyPng);
    }

    const result = await runReviewBoard([
      '--operator', 'NG',
      '--url', 'https://metal-ways-hunt.loca.lt',
      '--browser', 'Chrome / MacBook Air',
      '--artifact-dir', artifactDir,
      '--candidate-dir', candidateDir,
      '--output-dir', dir,
      '--date-label', '2026-06-05-test',
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, true);
    assert.equal(payload.status, 'review-board-ready');
    assert.equal(payload.notLaunchEvidence, true);
    assert.equal(payload.replacesManualEvidence, false);
    assert.equal(payload.replacesManualSignoff, false);
    assert.equal(payload.requiresHumanRun, true);
    assert.equal(payload.requiresLaunchReadiness, true);
    assert.equal(payload.readinessReviewMatrix.length, 16);
    assert.deepEqual(
      payload.readinessReviewMatrix.find(item => item.key === 'shopGachaMacBookAirFitConfirmed').cases,
      ['E2E-PP-HP-14'],
    );
    assert.equal(payload.formalArtifactsPresent, 0);
    assert.equal(payload.candidateArtifactsPresent, 15);
    assert.equal(payload.requiredCases, 15);
    assert.match(payload.boardFile, /manual-e2e-review-board-2026-06-05-test\.html$/);
    assert.match(payload.readinessFile, /manual-e2e-launch-readiness\.json$/);
    assert.match(payload.finalCommand, /prelaunch:manual-e2e-evidence/);
    assert.match(payload.finalCommand, /--require-artifacts/);
    assert.match(payload.shaBindingCommand, /shasum -a 256/);
    assert.match(payload.shaBindingCommand, /E2E-PP-HP-01\.png/);
    assert.match(payload.shaBindingCommand, /E2E-PP-HP-15\.png/);

    const html = await readFile(path.resolve(root, payload.boardFile), 'utf8');
    assert.match(html, /Manual E2E Review Board/);
    assert.match(html, /Candidate previews are not launch evidence/);
    assert.match(html, /E2E-PP-HP-01/);
    assert.match(html, /E2E-PP-HP-15/);
    assert.match(html, /candidate preview/);
    assert.match(html, /Launch Readiness Coverage Matrix/);
    assert.match(html, /shopGachaMacBookAirFitConfirmed/);
    assert.match(html, /E2E-PP-HP-14/);
    assert.match(html, /MacBook Air 1440x800/);
    assert.match(html, /Fail-Closed Readiness Draft/);
    assert.match(html, /zodiacWildCaptureBlocked/);
    assert.match(html, /SHA256 Binding Helper/);
    assert.match(html, /shasum -a 256/);
    assert.match(html, /caseReviews\.E2E-PP-HP-xx\.artifactSha256/);
    assert.match(html, /Final Evidence Command/);

    const readiness = JSON.parse(await readFile(path.join(artifactDir, 'manual-e2e-launch-readiness.json'), 'utf8'));
    assert.equal(readiness.ok, false);
    assert.equal(readiness.template, true);
    assert.equal(readiness.notLaunchEvidence, true);
    assert.equal(readiness.replacesManualEvidence, false);
    assert.equal(readiness.source, 'manual-e2e-review-board');
    assert.equal(readiness.checks.zeroGifRuntimeConfirmed, false);
    assert.equal(readiness.defects.animationGhostingOrBlackLine, null);
    assert.equal(Object.keys(readiness.caseReviews).length, 15);
    assert.equal(readiness.caseReviews['E2E-PP-HP-01'].passed, false);
    assert.equal(readiness.caseReviews['E2E-PP-HP-15'].artifactReviewed, false);
    assert.equal(readiness.caseReviews['E2E-PP-HP-15'].artifactSha256, '<sha256 of the reviewed artifact>');

    const preserved = await runReviewBoard([
      '--operator', 'NG',
      '--url', 'https://metal-ways-hunt.loca.lt',
      '--browser', 'Chrome / MacBook Air',
      '--artifact-dir', artifactDir,
      '--candidate-dir', candidateDir,
      '--output-dir', dir,
      '--date-label', '2026-06-05-test',
      '--json',
    ]);
    assert.equal(preserved.code, 0, preserved.stderr);
    const preservedPayload = JSON.parse(preserved.stdout);
    assert.equal(preservedPayload.readinessDraftWritten, false);
    assert.equal(preservedPayload.readinessDraftPreserved, true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
