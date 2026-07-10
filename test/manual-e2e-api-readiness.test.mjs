import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

async function runApiReadiness(args) {
  const child = spawn(process.execPath, ['scripts/check-manual-e2e-api-readiness.mjs', ...args], {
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

test('manual E2E API readiness probes temp fixture server without replacing manual evidence', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const checklist = await readFile(path.join(root, 'docs/LAUNCH_CHECKLIST.md'), 'utf8');
  const queueScript = await readFile(path.join(root, 'scripts/prepare-launch-unblock-queue.mjs'), 'utf8');
  const evidencePackScript = await readFile(path.join(root, 'scripts/prepare-launch-evidence-pack.mjs'), 'utf8');

  assert.equal(pkg.scripts['prelaunch:manual-e2e-api-readiness'], 'node scripts/check-manual-e2e-api-readiness.mjs');
  assert.match(runbook, /prelaunch:manual-e2e-api-readiness/);
  assert.match(runbook, /replacesManualEvidence=false/);
  assert.match(checklist, /manual-e2e-api-readiness/);
  assert.match(queueScript, /Manual E2E API readiness/);
  assert.match(queueScript, /apiReadiness=/);
  assert.match(evidencePackScript, /prelaunch:manual-e2e-api-readiness/);

  const help = await runApiReadiness(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /check-manual-e2e-api-readiness\.mjs/);
  assert.match(help.stdout, /non-gating preflight/);

  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-manual-e2e-api-readiness-test-'));
  const report = path.join(dir, 'manual-e2e-api-readiness.json');
  try {
    const result = await runApiReadiness(['--report', report, '--json']);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, true);
    assert.equal(payload.status, 'ready');
    assert.equal(payload.replacesManualEvidence, false);
    assert.equal(payload.replacesManualSignoff, false);
    assert.equal(payload.fixtureReport.hpReadinessSummary.failed, 0);
    assert.equal(payload.checkSummary.failed, 0);
    assert.equal(payload.checkSummary.passed, payload.checkSummary.total);
    assert.equal(payload.checks.find(check => check.id === 'HP-01-register-reserved-phone').ok, true);
    assert.equal(payload.checks.find(check => check.id === 'HP-09-active-switch').ok, true);
    assert.equal(payload.checks.find(check => check.id === 'HP-10-username-duplicate').details.response.status, 409);
    assert.equal(payload.checks.find(check => check.id === 'HP-11-pokedex-total').details.summary.total, 438);
    assert.equal(payload.checks.find(check => check.id === 'HP-12-signin-repeat-guard').ok, true);
    assert.equal(payload.checks.find(check => check.id === 'HP-12-streak-tier-claim').ok, true);
    assert.equal(payload.checks.find(check => check.id === 'HP-06-wild-encounters-no-zodiac').details.zodiacWildIds.length, 0);
    assert.equal(payload.checks.find(check => check.id === 'HP-06-wild-catch-current-encounter-required').details.response.status, 409);
    assert.equal(payload.checks.find(check => check.id === 'cross-cutting-gacha-info').ok, true);
    assert.equal(payload.checks.find(check => check.id === 'HP-15-logout-login-recovery').ok, true);
    assert.equal(payload.checks.find(check => check.id === 'fixture-readiness-summary').ok, true);

    const reportPayload = JSON.parse(await readFile(report, 'utf8'));
    assert.deepEqual(reportPayload.checkSummary, payload.checkSummary);
    assert.equal(reportPayload.tempDataDir, null);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
