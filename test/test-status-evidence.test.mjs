import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { collectLaunchSourceInventory, collectTestInventory } from '../scripts/test-inventory.mjs';

const root = path.resolve(import.meta.dirname, '..');

async function runScript(args) {
  const child = spawn(process.execPath, ['scripts/collect-test-status-evidence.mjs', ...args], {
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

test('test status evidence records a clean npm test result for launch gate', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const launchGate = await readFile(path.join(root, 'scripts/launch-gate.mjs'), 'utf8');
  const checklist = await readFile(path.join(root, 'docs/LAUNCH_CHECKLIST.md'), 'utf8');
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const releaseNotes = await readFile(path.join(root, 'docs/RELEASE_NOTES_v1.0.md'), 'utf8');

  assert.equal(pkg.scripts['prelaunch:test-status-evidence'], 'node scripts/collect-test-status-evidence.mjs');
  assert.match(launchGate, /test-status-evidence-/);
  assert.match(checklist, /test-status-evidence/);
  assert.match(runbook, /prelaunch:test-status-evidence/);
  assert.match(releaseNotes, /392 tests \/ 392 pass \/ 0 fail \/ 0 skip/);
  assert.match(launchGate, /testInventory/);
  assert.match(launchGate, /sourceInventory/);

  const help = await runScript(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /collect-test-status-evidence\.mjs/);

  const inventory = await collectTestInventory();
  assert.ok(inventory.fileCount >= 80);
  assert.match(inventory.hash, /^[a-f0-9]{64}$/);
  const sourceInventory = await collectLaunchSourceInventory();
  assert.ok(sourceInventory.fileCount > inventory.fileCount);
  assert.match(sourceInventory.hash, /^[a-f0-9]{64}$/);
  assert.ok(sourceInventory.excluded.includes('docs/prelaunch/'));

  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-test-status-'));
  const report = path.join(dir, 'test-status-evidence.json');
  try {
    const result = await runScript([
      '--operator', 'NG',
      '--tested-at', '2026-06-05T04:55:00.000Z',
      '--tests', '389',
      '--pass', '389',
      '--fail', '0',
      '--skip', '0',
      '--report', report,
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, true);
    assert.equal(payload.command, 'npm test');
    assert.equal(payload.tests, 389);
    assert.equal(payload.pass, 389);
    assert.equal(payload.fail, 0);
    assert.equal(payload.skip, 0);
    assert.equal(payload.checklist.satisfiedByThisEvidence, true);
    assert.equal(payload.testInventory.hash, inventory.hash);
    assert.equal(payload.testInventory.fileCount, inventory.fileCount);
    assert.equal(payload.sourceInventory.hash, sourceInventory.hash);
    assert.equal(payload.sourceInventory.fileCount, sourceInventory.fileCount);

    const saved = JSON.parse(await readFile(report, 'utf8'));
    assert.equal(saved.ok, true);
    assert.equal(saved.tests, 389);
    assert.equal(saved.testInventory.hash, inventory.hash);
    assert.equal(saved.sourceInventory.hash, sourceInventory.hash);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('test status evidence refuses stale or incomplete totals', async () => {
  const result = await runScript([
    '--operator', 'NG',
    '--tests', '389',
    '--pass', '388',
    '--fail', '1',
    '--skip', '0',
    '--json',
  ]);
  assert.notEqual(result.code, 0);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.ok, false);
  assert.match(payload.errors.join('\n'), /not all tests passed/);
  assert.match(payload.errors.join('\n'), /fail count must be 0/);
});
