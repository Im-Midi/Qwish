import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const validReviewPng = path.join(root, 'docs/prelaunch/browser-matrix-screenshots-2026-06-05/chrome-home.png');

async function runHelp() {
  const child = spawn(process.execPath, ['scripts/prelaunch-browser-smoke.mjs', '--help'], {
    cwd: root,
    env: { ...process.env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', d => { stdout += d; });
  child.stderr.on('data', d => { stderr += d; });
  const code = await new Promise(resolve => child.once('exit', resolve));
  return { code, stdout, stderr };
}

test('prelaunch browser smoke is scriptable without making npm test browser-dependent', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const script = await readFile(path.join(root, 'scripts/prelaunch-browser-smoke.mjs'), 'utf8');
  const checklist = await readFile(path.join(root, 'docs/LAUNCH_CHECKLIST.md'), 'utf8');
  const report = JSON.parse(await readFile(path.join(root, 'docs/prelaunch/browser-smoke-2026-06-04.json'), 'utf8'));
  const { code, stdout, stderr } = await runHelp();

  assert.equal(code, 0, stderr);
  assert.match(stdout, /prelaunch-browser-smoke\.mjs/);
  assert.match(stdout, /console errors/);
  assert.match(stdout, /manual-e2e-readiness/);
  assert.match(stdout, /manual-e2e-candidate-artifacts/);
  assert.equal(pkg.scripts['prelaunch:browser-smoke'], 'node scripts/prelaunch-browser-smoke.mjs');
  assert.equal(pkg.scripts['prelaunch:manual-e2e-readiness'], 'node scripts/prelaunch-browser-smoke.mjs --manual-e2e-readiness');
  assert.equal(pkg.scripts['prelaunch:manual-e2e-candidate-artifacts'], 'node scripts/prelaunch-browser-smoke.mjs --manual-e2e-candidate-artifacts');

  assert.match(script, /Runtime\.consoleAPICalled/);
  assert.match(script, /Runtime\.exceptionThrown/);
  assert.match(script, /Network\.responseReceived/);
  assert.match(script, /Page\.captureScreenshot/);
  assert.match(script, /\/api\/open-ball/);
  assert.match(script, /manual-e2e-readiness-artifacts/);
  assert.match(script, /manual-e2e-candidate-artifacts/);
  assert.match(script, /manual-e2e-candidate-marker/);
  assert.match(script, /candidateMarkerInjected: true/);
  assert.match(script, /candidateArtifactsSatisfied/);
  assert.match(script, /headless-new/);
  assert.match(script, /headless-legacy/);
  assert.match(script, /headed-cdp/);
  assert.match(script, /browserLaunch/);
  assert.match(script, /failedAttempts/);
  assert.match(script, /validateCandidateArtifacts/);
  assert.match(script, /duplicate candidate artifact hashes/);
  assert.match(script, /MIN_CANDIDATE_IMAGE_WIDTH/);
  assert.match(script, /requiresHumanReadiness: true/);
  assert.match(script, /replacesManualEvidence: false/);
  assert.match(script, /replacesManualSignoff: false/);
  assert.match(script, /\/api\/battle\/wild-challenge/);
  assert.match(script, /DEFAULT_VIEWS/);

  assert.match(checklist, /prelaunch:browser-smoke/);
  assert.doesNotMatch(checklist, /手工 e2e.*\[x\]/);

  assert.equal(report.ok, true);
  assert.equal(report.views.length, 9);
  assert.equal(report.consoleErrors.length, 0);
  assert.equal(report.runtimeExceptions.length, 0);
  assert.equal(report.failedRequests.length, 0);
  assert.ok(report.battle.battle.turns > 0);
});

test('manual E2E candidate artifact validation rejects tiny or duplicate screenshots', async () => {
  const { validateCandidateArtifacts } = await import('../scripts/prelaunch-browser-smoke.mjs');
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-candidate-artifacts-'));
  try {
    await mkdir(dir, { recursive: true });
    const fixture = await readFile(validReviewPng);
    const a = path.join(dir, 'E2E-PP-HP-01.png');
    const b = path.join(dir, 'E2E-PP-HP-02.png');
    const tiny = path.join(dir, 'E2E-PP-HP-03.png');
    await writeFile(a, fixture);
    await writeFile(b, fixture);
    await writeFile(tiny, Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6300010000050001a50d0a2d0000000049454e44ae426082',
      'hex',
    ));
    const result = await validateCandidateArtifacts([
      { id: 'E2E-PP-HP-01', artifact: a },
      { id: 'E2E-PP-HP-02', artifact: b },
      { id: 'E2E-PP-HP-03', artifact: tiny },
    ], 3);
    assert.equal(result.ok, false);
    assert.equal(result.caseCount, 3);
    assert.equal(result.invalid.length, 1);
    assert.equal(result.invalid[0].id, 'E2E-PP-HP-03');
    assert.match(result.invalid[0].error, /too small/);
    assert.equal(result.duplicateHashes.length, 1);
    assert.deepEqual(result.duplicateHashes[0].ids, ['E2E-PP-HP-01', 'E2E-PP-HP-02']);
    assert.match(result.errors.join('\n'), /duplicate candidate artifact hashes/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
