import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

async function runPack(args) {
  const child = spawn(process.execPath, ['scripts/prepare-launch-evidence-pack.mjs', ...args], {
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

test('launch evidence pack writes gate JSON and markdown next-step commands', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const releaseNotes = await readFile(path.join(root, 'docs/RELEASE_NOTES_v1.0.md'), 'utf8');
  assert.equal(pkg.scripts['prelaunch:evidence-pack'], 'node scripts/prepare-launch-evidence-pack.mjs');
  assert.match(runbook, /prelaunch:evidence-pack/);
  assert.match(releaseNotes, /prelaunch:evidence-pack/);

  const help = await runPack(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /prepare-launch-evidence-pack\.mjs/);

  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-launch-evidence-pack-'));
  try {
    const result = await runPack([
      '--latest', '/definitely/missing/latest-prelaunch-backup.json',
      '--output-dir', dir,
      '--date-label', '2026-06-04-test',
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.status, 'no-go');
    assert.match(payload.jsonReport, /launch-gate-2026-06-04-test\.json$/);
    assert.match(payload.markdownReport, /launch-evidence-pack-2026-06-04-test\.md$/);

    const gate = JSON.parse(await readFile(payload.jsonReport, 'utf8'));
    assert.equal(gate.ok, false);
    assert.ok(gate.summary.blockerIds.includes('prelaunch-backup-verify'));
    assert.ok(gate.summary.blockerIds.includes('firewall-https'));
    assert.ok(gate.summary.blockerIds.includes('external-backup'));

    const markdown = await readFile(payload.markdownReport, 'utf8');
    assert.match(markdown, /Qwish Launch Evidence Pack/);
    assert.match(markdown, /Status: NO-GO/);
    assert.match(markdown, /Missing Evidence/);
    assert.match(markdown, /npm run prelaunch:manual-e2e-run-pack/);
    assert.match(markdown, /npm run prelaunch:manual-e2e-fixtures/);
    assert.match(markdown, /manual-e2e-fixtures-YYYY-MM-DD/);
    assert.match(markdown, /npm run prelaunch:manual-e2e-readiness/);
    assert.match(markdown, /npm run prelaunch:manual-e2e-artifact-pack/);
    assert.match(markdown, /--timeout-ms 60000/);
    assert.match(markdown, /npm run prelaunch:manual-e2e-evidence/);
    assert.doesNotMatch(markdown, /npm run prelaunch:browser-matrix-evidence/);
    assert.doesNotMatch(markdown, /npm run prelaunch:edge-diagnostics/);
    assert.doesNotMatch(markdown, /--probe-launch/);
    assert.match(markdown, /\| production-env \| 1, 2, 3, 4 \| PASS \| docs\/prelaunch\/production-env-evidence-2026-06-04\.json \|/);
    assert.match(markdown, /\| firewall-https \| 5 \| BLOCK \| docs\/prelaunch\/network-evidence-2026-06-04\.json \|/);
    assert.match(markdown, /Firewall\/HTTPS evidence is incomplete or rehearsal-only/);
    assert.match(markdown, /\| external-backup \| 6 \| BLOCK \| docs\/prelaunch\/external-backup-evidence-2026-06-13\.json \|/);
    assert.match(markdown, /External backup evidence is stale or incomplete/);
    assert.match(markdown, /\| daily-backup-schedule \| 7 \| PASS \| docs\/prelaunch\/daily-backup-schedule-evidence-2026-06-04\.json \|/);
    assert.match(markdown, /\| console-f12 \| 13 \| PASS \| docs\/prelaunch\/console-evidence-2026-06-04\.json \|/);
    assert.equal(/### production-env/.test(markdown), false);
    assert.equal(/### firewall-https/.test(markdown), true);
    assert.match(markdown, /npm run prelaunch:network-evidence/);
    assert.equal(/### console-f12/.test(markdown), false);
    assert.match(markdown, /Final Gate Command/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
