import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

async function runScript(args) {
  const child = spawn(process.execPath, ['scripts/collect-console-evidence.mjs', ...args], {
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

test('console evidence records clean F12 results for five core pages', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const checklist = await readFile(path.join(root, 'docs/LAUNCH_CHECKLIST.md'), 'utf8');
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const launchGate = await readFile(path.join(root, 'scripts/launch-gate.mjs'), 'utf8');
  assert.equal(pkg.scripts['prelaunch:console-evidence'], 'node scripts/collect-console-evidence.mjs');
  assert.match(checklist, /prelaunch:console-evidence/);
  assert.match(runbook, /prelaunch:console-evidence/);
  assert.match(launchGate, /console-evidence-/);

  const help = await runScript(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /collect-console-evidence\.mjs/);

  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-console-evidence-'));
  const report = path.join(dir, 'console-evidence.json');
  try {
    const result = await runScript([
      '--operator', 'NG',
      '--url', 'https://qwish.example.com',
      '--browser', 'Chrome 126 / MacBook Air',
      '--home', 'F12 Console stayed clean for 5s',
      '--battle', 'F12 Console stayed clean during wild battle',
      '--warehouse', 'F12 Console stayed clean opening pet warehouse',
      '--pokedex', 'F12 Console stayed clean opening pokedex',
      '--training', 'F12 Console stayed clean opening training',
      '--report', report,
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, true);
    assert.equal(payload.checklist.satisfiedByThisEvidence, true);
    assert.equal(payload.requiredPages.length, 5);
    assert.equal(Object.values(payload.pages).every(page => page.ok), true);

    const saved = JSON.parse(await readFile(report, 'utf8'));
    assert.equal(saved.ok, true);
    assert.equal(saved.pages.battle.ok, true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('console evidence refuses missing or failed core page checks', async () => {
  const result = await runScript([
    '--operator', 'NG',
    '--url', 'https://qwish.example.com',
    '--browser', 'Chrome 126',
    '--home', 'F12 Console clean',
    '--battle', 'F12 Console has red error',
    '--battle-status', 'fail',
    '--warehouse', 'F12 Console clean',
    '--pokedex', 'F12 Console clean',
    '--json',
  ]);
  assert.notEqual(result.code, 0);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.ok, false);
  assert.equal(payload.pages.home.ok, true);
  assert.equal(payload.pages.battle.ok, false);
  assert.equal(payload.pages.training.ok, false);
  assert.equal(payload.checklist.satisfiedByThisEvidence, false);
  assert.match(payload.errors.join('\n'), /battle/i);
  assert.match(payload.errors.join('\n'), /training/i);
});
