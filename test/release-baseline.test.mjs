import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

async function runBaseline(args) {
  const child = spawn(process.execPath, ['scripts/check-release-baseline.mjs', ...args], {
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

async function writeBackupFixture(dir, { commit, db = '{"ok":true}\n', latestCommit = commit, manifestCommit = commit } = {}) {
  const backupDir = path.join(dir, 'prelaunch-test');
  await mkdir(backupDir, { recursive: true });
  const dbFile = path.join(backupDir, 'db.json');
  await writeFile(dbFile, db);
  const dbSha256 = createHash('sha256').update(db).digest('hex');
  const manifestFile = path.join(backupDir, 'backup-manifest.json');
  await writeFile(manifestFile, `${JSON.stringify({
    kind: 'pet-paradise-prelaunch-cold-backup',
    commit: manifestCommit,
    backupDir,
    db: {
      sha256: dbSha256,
    },
  }, null, 2)}\n`);
  const latestFile = path.join(dir, 'latest-prelaunch-backup.json');
  await writeFile(latestFile, `${JSON.stringify({
    backupDir,
    manifest: manifestFile,
    commit: latestCommit,
    tag: 'v1.0-rollback',
    dbSha256,
  }, null, 2)}\n`);
  return { backupDir, dbFile, dbSha256, latestFile, manifestFile };
}

test('release baseline check validates HEAD, rollback tag, latest backup, and db sha', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const checklist = await readFile(path.join(root, 'docs/LAUNCH_CHECKLIST.md'), 'utf8');
  assert.equal(pkg.scripts['release:baseline-check'], 'node scripts/check-release-baseline.mjs');
  assert.match(runbook, /release:baseline-check/);
  assert.match(checklist, /release:baseline-check/);

  const help = await runBaseline(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /check-release-baseline\.mjs/);

  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-release-baseline-'));
  try {
    const commit = 'abcdef0123456789abcdef0123456789abcdef01';
    const { latestFile } = await writeBackupFixture(dir, { commit });
    const report = path.join(dir, 'release-baseline.json');
    const result = await runBaseline([
      '--latest', latestFile,
      '--head-override', commit,
      '--tag-override', commit,
      '--dirty-count-override', '0',
      '--report', report,
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, true);
    assert.equal(payload.git.head, commit);
    assert.equal(payload.git.tagCommit, commit);
    assert.equal(payload.backup.latestCommit, commit);
    assert.equal(payload.backup.actualDbSha256, payload.backup.latestDbSha256);

    const saved = JSON.parse(await readFile(report, 'utf8'));
    assert.equal(saved.ok, true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('release baseline check refuses baseline drift', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-release-baseline-drift-'));
  try {
    const head = '1111111111111111111111111111111111111111';
    const tagCommit = '2222222222222222222222222222222222222222';
    const backupCommit = '3333333333333333333333333333333333333333';
    const { latestFile } = await writeBackupFixture(dir, { commit: backupCommit });
    const result = await runBaseline([
      '--latest', latestFile,
      '--head-override', head,
      '--tag-override', tagCommit,
      '--dirty-count-override', '2',
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.match(payload.errors.join('\n'), /git worktree is dirty/);
    assert.match(payload.errors.join('\n'), /does not match v1\.0-rollback/);
    assert.match(payload.errors.join('\n'), /latest backup commit/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
