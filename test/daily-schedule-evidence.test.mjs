import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

async function runScript(args) {
  const child = spawn(process.execPath, ['scripts/collect-daily-schedule-evidence.mjs', ...args], {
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

async function writeFixtureData(dataDir) {
  await mkdir(path.join(dataDir, 'question-bank'), { recursive: true });
  await mkdir(path.join(dataDir, 'learning-paths'), { recursive: true });
  await mkdir(path.join(dataDir, 'prompts'), { recursive: true });
  await writeFile(path.join(dataDir, 'question-bank', 'math.json'), '[]\n');
  await writeFile(path.join(dataDir, 'learning-paths', 'math.json'), '[]\n');
  await writeFile(path.join(dataDir, 'prompts', 'knowledge-ladder.json'), '[]\n');
  await writeFile(path.join(dataDir, 'creatures.json'), '[]\n');
  await writeFile(path.join(dataDir, 'creature-moves.json'), '[]\n');
  await writeFile(path.join(dataDir, 'star-shop-sets.json'), '[]\n');
  await writeFile(path.join(dataDir, 'db.json'), JSON.stringify({
    users: [{ id: 1, username: 'schedule_user' }],
    nextUserId: 2,
    audit: [],
    clientErrors: [],
  }, null, 2));
}

test('daily schedule evidence records scheduler setup and first backup run', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const checklist = await readFile(path.join(root, 'docs/LAUNCH_CHECKLIST.md'), 'utf8');
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const launchGate = await readFile(path.join(root, 'scripts/launch-gate.mjs'), 'utf8');
  assert.equal(pkg.scripts['prelaunch:daily-schedule-evidence'], 'node scripts/collect-daily-schedule-evidence.mjs');
  assert.match(checklist, /prelaunch:daily-schedule-evidence/);
  assert.match(runbook, /prelaunch:daily-schedule-evidence/);
  assert.match(launchGate, /payload\.checklist\?\.satisfiedByThisEvidence === true/);

  const help = await runScript(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /collect-daily-schedule-evidence\.mjs/);

  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-daily-schedule-evidence-'));
  const dataDir = path.join(dir, 'data');
  const backupRoot = path.join(dir, 'daily');
  const report = path.join(dir, 'daily-backup-schedule-evidence.json');
  try {
    await writeFixtureData(dataDir);
    const result = await runScript([
      '--backup-root', backupRoot,
      '--db', path.join(dataDir, 'db.json'),
      '--schedule-kind', 'cron',
      '--schedule-evidence', '15 3 * * * cd /opt/pet-paradise && npm run backup:daily -- --backup-root /var/backups/pet-paradise/daily --json',
      '--report', report,
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, true);
    assert.equal(payload.scheduleInstalled, true);
    assert.equal(payload.schedule.kind, 'cron');
    assert.equal(payload.firstRun.ok, true);
    assert.match(payload.firstRun.db.sha256, /^[a-f0-9]{64}$/);
    assert.equal(payload.checklist.satisfiedByThisEvidence, true);

    const saved = JSON.parse(await readFile(report, 'utf8'));
    assert.equal(saved.ok, true);
    assert.equal(saved.firstRun.backupDir, payload.firstRun.backupDir);
    const latest = JSON.parse(await readFile(path.join(backupRoot, 'latest-daily-backup.json'), 'utf8'));
    assert.equal(latest.backupDir, payload.firstRun.backupDir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
