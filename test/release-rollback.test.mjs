import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

async function runPrepareRollback(args) {
  const child = spawn(process.execPath, ['scripts/prepare-release-rollback.mjs', ...args], {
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

async function runVerifyBackup(args) {
  const child = spawn(process.execPath, ['scripts/verify-prelaunch-backup.mjs', ...args], {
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

test('release rollback preparation remains scriptable and refuses fake dirty-worktree tags', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const script = await readFile(path.join(root, 'scripts/prepare-release-rollback.mjs'), 'utf8');
  const checklist = await readFile(path.join(root, 'docs/LAUNCH_CHECKLIST.md'), 'utf8');
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');

  assert.equal(pkg.scripts['release:prepare-rollback'], 'node scripts/prepare-release-rollback.mjs');
  assert.equal(pkg.scripts['backup:verify'], 'node scripts/verify-prelaunch-backup.mjs');
  assert.match(script, /\['status', '--porcelain=v1'\]/);
  assert.match(script, /Refusing to prepare/);
  assert.match(script, /--create-tag/);
  assert.match(script, /latest-prelaunch-backup\.json/);
  assert.match(checklist, /release:prepare-rollback/);
  assert.match(checklist, /backup:verify/);
  assert.match(runbook, /release:prepare-rollback/);
  assert.match(runbook, /backup:verify/);
});

test('release rollback preparation can create a verified cold db backup without touching git tags', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-release-rollback-'));
  const dataDir = path.join(dir, 'data');
  const backupRoot = path.join(dir, 'backups');
  const dbFile = path.join(dataDir, 'db.json');
  await mkdir(dataDir, { recursive: true });
  await mkdir(path.join(dataDir, 'question-bank'), { recursive: true });
  await mkdir(path.join(dataDir, 'learning-paths'), { recursive: true });
  await mkdir(path.join(dataDir, 'prompts'), { recursive: true });
  await writeFile(path.join(dataDir, 'question-bank', 'math.json'), '[]\n');
  await writeFile(path.join(dataDir, 'learning-paths', 'math.json'), '[]\n');
  await writeFile(path.join(dataDir, 'prompts', 'knowledge-ladder.json'), '[]\n');
  await writeFile(path.join(dataDir, 'creatures.json'), '[]\n');
  await writeFile(path.join(dataDir, 'creature-moves.json'), '[]\n');
  await writeFile(path.join(dataDir, 'star-shop-sets.json'), '[]\n');
  await writeFile(dbFile, JSON.stringify({
    users: [{ id: 1, phone: '13800000000', role: 'student' }],
    nextUserId: 2,
    audit: [{ at: '2026-06-04T00:00:00.000Z', type: 'test' }],
    clientErrors: [],
  }, null, 2));
  t.after(async () => { await rm(dir, { recursive: true, force: true }); });

  const result = await runPrepareRollback([
    '--skip-tag',
    '--backup-root', backupRoot,
    '--db', dbFile,
    '--json',
  ]);
  assert.equal(result.code, 0, result.stderr);

  const payload = JSON.parse(result.stdout);
  assert.equal(payload.ok, true);
  assert.equal(payload.tag.skipped, true);
  assert.equal(payload.backup.db.users, 1);
  assert.equal(payload.backup.db.audit, 1);
  assert.match(payload.backup.db.sha256, /^[a-f0-9]{64}$/);

  const copiedDb = JSON.parse(await readFile(path.join(payload.backup.backupDir, 'db.json'), 'utf8'));
  assert.equal(copiedDb.users.length, 1);
  const manifest = JSON.parse(await readFile(payload.backup.manifest, 'utf8'));
  assert.equal(manifest.kind, 'pet-paradise-prelaunch-cold-backup');
  assert.equal(manifest.db.sha256, payload.backup.db.sha256);
  assert.match(manifest.restore.copyDb, /cp .+db\.json/);

  const latest = JSON.parse(await readFile(path.join(backupRoot, 'latest-prelaunch-backup.json'), 'utf8'));
  assert.equal(latest.backupDir, payload.backup.backupDir);
  assert.equal(latest.dbSha256, payload.backup.db.sha256);

  const verified = await runVerifyBackup([
    '--latest', path.join(backupRoot, 'latest-prelaunch-backup.json'),
    '--restore-root', path.join(dir, 'restore-root'),
    '--allow-dirty-manifest',
    '--json',
  ]);
  assert.equal(verified.code, 0, verified.stderr);
  const verifyPayload = JSON.parse(verified.stdout);
  assert.equal(verifyPayload.ok, true);
  assert.equal(verifyPayload.db.sha256, payload.backup.db.sha256);
  assert.equal(verifyPayload.restored.rehearsed, true);
  assert.equal(verifyPayload.restoreRemoved, true);
  assert.equal(verifyPayload.includes.questionBank.exists, true);
  assert.equal(verifyPayload.includes.creatures.included, true);
});
