import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

async function runDailyBackup(args) {
  const child = spawn(process.execPath, ['scripts/backup-daily.mjs', ...args], {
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

test('daily backup script copies db/data slices, writes latest pointer, and prunes old backups', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-daily-backup-'));
  const dataDir = path.join(dir, 'data');
  const backupRoot = path.join(dir, 'daily');
  const dbFile = path.join(dataDir, 'db.json');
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
    users: [{ id: 1, username: 'daily_user' }],
    nextUserId: 2,
    audit: [{ at: '2026-06-04T00:00:00.000Z', type: 'daily-test' }],
    clientErrors: [],
  }, null, 2));
  await mkdir(backupRoot, { recursive: true });
  const oldDir = path.join(backupRoot, 'daily-20000101-000000');
  await mkdir(oldDir, { recursive: true });
  await writeFile(path.join(oldDir, 'backup-manifest.json'), JSON.stringify({
    kind: 'pet-paradise-daily-backup',
    createdAt: '2000-01-01T00:00:00.000Z',
  }, null, 2));
  await utimes(oldDir, new Date('2000-01-01T00:00:00.000Z'), new Date('2000-01-01T00:00:00.000Z'));
  t.after(async () => { await rm(dir, { recursive: true, force: true }); });

  const result = await runDailyBackup([
    '--backup-root', backupRoot,
    '--db', dbFile,
    '--retention-days', '1',
    '--keep-min', '0',
    '--json',
  ]);
  assert.equal(result.code, 0, result.stderr);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.ok, true);
  assert.equal(payload.backup.db.users, 1);
  assert.match(payload.backup.db.sha256, /^[a-f0-9]{64}$/);
  assert.equal(payload.backup.included.questionBank, true);
  assert.equal(payload.retention.pruned.includes(oldDir), true);

  const copiedDb = JSON.parse(await readFile(path.join(payload.backup.backupDir, 'db.json'), 'utf8'));
  assert.equal(copiedDb.users[0].username, 'daily_user');
  const manifest = JSON.parse(await readFile(payload.backup.manifest, 'utf8'));
  assert.equal(manifest.kind, 'pet-paradise-daily-backup');
  assert.equal(manifest.retention.retentionDays, 1);
  assert.equal(manifest.db.sha256, payload.backup.db.sha256);
  const latest = JSON.parse(await readFile(path.join(backupRoot, 'latest-daily-backup.json'), 'utf8'));
  assert.equal(latest.backupDir, payload.backup.backupDir);
  assert.equal(latest.dbSha256, payload.backup.db.sha256);

  await assert.rejects(readFile(path.join(oldDir, 'backup-manifest.json'), 'utf8'));
});
