import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

async function sha256File(file) {
  const hash = crypto.createHash('sha256');
  hash.update(await readFile(file));
  return hash.digest('hex');
}

async function runMirror(args) {
  const child = spawn(process.execPath, ['scripts/mirror-external-backup.mjs', ...args], {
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

async function createSourceBackup(dir) {
  const sourceRoot = path.join(dir, 'source-prelaunch');
  const backupDir = path.join(sourceRoot, 'prelaunch-20260604-000000-abcdef0');
  const dbFile = path.join(backupDir, 'db.json');
  await mkdir(path.join(backupDir, 'question-bank'), { recursive: true });
  await mkdir(path.join(backupDir, 'learning-paths'), { recursive: true });
  await mkdir(path.join(backupDir, 'prompts'), { recursive: true });
  await writeFile(path.join(backupDir, 'question-bank', 'math.json'), '[]\n');
  await writeFile(path.join(backupDir, 'learning-paths', 'math.json'), '[]\n');
  await writeFile(path.join(backupDir, 'prompts', 'knowledge-ladder.json'), '[]\n');
  await writeFile(path.join(backupDir, 'creatures.json'), '[]\n');
  await writeFile(path.join(backupDir, 'creature-moves.json'), '[]\n');
  await writeFile(path.join(backupDir, 'star-shop-sets.json'), '[]\n');
  await writeFile(dbFile, JSON.stringify({
    users: [{ id: 1, username: 'mirror_source_user' }],
    nextUserId: 2,
    audit: [{ at: '2026-06-04T00:00:00.000Z', type: 'mirror-test' }],
    clientErrors: [],
  }, null, 2));
  const dbSha256 = await sha256File(dbFile);
  const manifestPath = path.join(backupDir, 'backup-manifest.json');
  await writeFile(manifestPath, JSON.stringify({
    kind: 'pet-paradise-prelaunch-cold-backup',
    createdAt: '2026-06-04T00:00:00.000Z',
    repository: root,
    branch: 'test',
    commit: 'abcdef0123456789',
    shortCommit: 'abcdef0',
    tag: { tag: 'v1.0-rollback', commit: 'abcdef0123456789' },
    dirtyEntryCount: 0,
    dirtyEntries: [],
    sourceDbFile: path.join(dir, 'restore-target', 'db.json'),
    backupDir,
    db: { sha256: dbSha256, file: 'db.json', users: 1, audit: 1, clientErrors: 0, keys: 4 },
    included: {
      questionBank: true,
      learningPaths: true,
      prompts: true,
      creatures: true,
      creatureMoves: true,
      starShopSets: true,
    },
    restore: { copyDb: `cp ${dbFile} ${path.join(dir, 'restore-target', 'db.json')}` },
  }, null, 2));
  const restoreNotes = path.join(backupDir, 'ROLLBACK_RESTORE.md');
  await writeFile(restoreNotes, '# restore\n');
  const latest = path.join(sourceRoot, 'latest-prelaunch-backup.json');
  await writeFile(latest, JSON.stringify({
    createdAt: '2026-06-04T00:00:00.000Z',
    backupDir,
    manifest: manifestPath,
    restoreNotes,
    commit: 'abcdef0123456789',
    tag: 'v1.0-rollback',
    dbSha256,
  }, null, 2));
  return { latest, backupDir, dbSha256 };
}

test('external backup mirror copies latest cold backup to two destinations and writes evidence', async (t) => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const checklist = await readFile(path.join(root, 'docs/LAUNCH_CHECKLIST.md'), 'utf8');
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  assert.equal(pkg.scripts['backup:mirror-external'], 'node scripts/mirror-external-backup.mjs');
  assert.match(checklist, /backup:mirror-external/);
  assert.match(runbook, /backup:mirror-external/);
  assert.match(runbook, /satisfiedByThisEvidence/);

  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-external-mirror-'));
  t.after(async () => { await rm(dir, { recursive: true, force: true }); });
  const source = await createSourceBackup(dir);
  const destA = path.join(dir, 'external-a');
  const destB = path.join(dir, 'external-b');
  const evidence = path.join(dir, 'evidence.json');
  const restoreRoot = path.join(dir, 'restore-root');

  const result = await runMirror([
    '--latest', source.latest,
    '--dest', destA,
    '--dest', destB,
    '--evidence', evidence,
    '--restore-root', restoreRoot,
    '--json',
  ]);
  assert.equal(result.code, 0, result.stderr);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.ok, true);
  assert.equal(payload.checklist.satisfiedByThisEvidence, true);
  assert.equal(payload.destinations.length, 2);
  assert.equal(payload.source.db.sha256, source.dbSha256);

  const evidencePayload = JSON.parse(await readFile(evidence, 'utf8'));
  assert.equal(evidencePayload.ok, true);
  assert.equal(evidencePayload.destinations.length, 2);

  for (const dest of payload.destinations) {
    assert.equal(dest.verified, true);
    assert.equal(await sha256File(path.join(dest.backupDir, 'db.json')), source.dbSha256);
    const mirroredManifest = JSON.parse(await readFile(dest.manifest, 'utf8'));
    assert.equal(mirroredManifest.backupDir, dest.backupDir);
    assert.equal(mirroredManifest.sourceBackupDir, source.backupDir);
    assert.equal(mirroredManifest.mirror.sourceBackupDir, source.backupDir);
    assert.equal(mirroredManifest.db.sha256, source.dbSha256);
    const latest = JSON.parse(await readFile(dest.latest, 'utf8'));
    assert.equal(latest.backupDir, dest.backupDir);
    assert.equal(latest.dbSha256, source.dbSha256);
  }
});

test('external backup mirror help is available without destination arguments', async () => {
  const result = await runMirror(['--help']);
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /mirror-external-backup\.mjs/);
  assert.match(result.stdout, /--evidence <file>/);
  assert.equal(result.stderr, '');
});

test('external backup mirror refuses fewer than two destinations by default', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-external-mirror-refuse-'));
  t.after(async () => { await rm(dir, { recursive: true, force: true }); });
  const source = await createSourceBackup(dir);
  const result = await runMirror([
    '--latest', source.latest,
    '--dest', path.join(dir, 'external-a'),
    '--json',
  ]);
  assert.notEqual(result.code, 0);
  assert.match(result.stderr, /At least 2 --dest values are required/);
});
