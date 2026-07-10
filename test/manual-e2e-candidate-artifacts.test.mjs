import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const validReviewPng = path.join(root, 'docs/prelaunch/browser-matrix-screenshots-2026-06-05/chrome-home.png');

async function runScript(args) {
  const child = spawn(process.execPath, ['scripts/validate-manual-e2e-candidate-artifacts.mjs', ...args], {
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

test('manual E2E candidate artifact validator records non-gating PNG quality evidence', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const checklist = await readFile(path.join(root, 'docs/LAUNCH_CHECKLIST.md'), 'utf8');
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const evidencePackScript = await readFile(path.join(root, 'scripts/prepare-launch-evidence-pack.mjs'), 'utf8');
  const queueScript = await readFile(path.join(root, 'scripts/prepare-launch-unblock-queue.mjs'), 'utf8');
  assert.equal(pkg.scripts['prelaunch:manual-e2e-candidate-validate'], 'node scripts/validate-manual-e2e-candidate-artifacts.mjs');
  assert.match(checklist, /prelaunch:manual-e2e-candidate-validate/);
  assert.match(runbook, /prelaunch:manual-e2e-candidate-validate/);
  assert.match(evidencePackScript, /prelaunch:manual-e2e-candidate-validate/);
  assert.match(queueScript, /prelaunch:manual-e2e-candidate-validate/);

  const help = await runScript(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /validate-manual-e2e-candidate-artifacts\.mjs/);
  assert.match(help.stdout, /never replaces the human Happy Path run/);

  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-manual-e2e-candidate-valid-'));
  const report = path.join(dir, 'candidate-validation.json');
  try {
    await mkdir(dir, { recursive: true });
    const fixture = await readFile(validReviewPng);
    await Promise.all(Array.from({ length: 15 }, (_, index) => {
      const id = `E2E-PP-HP-${String(index + 1).padStart(2, '0')}`;
      return writeFile(path.join(dir, `${id}.png`), Buffer.concat([fixture, Buffer.from(`\ncase:${id}\n`)]));
    }));
    const result = await runScript([
      '--operator', 'Codex',
      '--artifact-dir', dir,
      '--report', report,
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, true);
    assert.equal(payload.notLaunchEvidence, true);
    assert.equal(payload.replacesManualEvidence, false);
    assert.equal(payload.replacesManualSignoff, false);
    assert.equal(payload.requiresHumanReadiness, true);
    assert.equal(payload.checklist.satisfiedByThisEvidence, false);
    assert.equal(payload.validation.caseCount, 15);
    assert.equal(payload.validation.checked.length, 15);
    assert.equal(payload.validation.invalid.length, 0);
    assert.equal(payload.validation.duplicateHashes.length, 0);
    assert.match(payload.nextCommand.join('\n'), /prelaunch:manual-e2e-evidence/);
    const saved = JSON.parse(await readFile(report, 'utf8'));
    assert.equal(saved.ok, true);
    assert.equal(saved.validation.checked[0].width >= 320, true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
