import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';

function runNode(script, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script], {
      cwd: path.resolve(import.meta.dirname, '..'),
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { out += d; });
    child.on('exit', code => code === 0 ? resolve(out) : reject(new Error(out)));
  });
}

test('seed-admin creates and refreshes an enabled admin/admin account in an isolated db file', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-seed-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const dbFile = path.join(dir, 'db.json');
  const adminPassword = 'SeedTestPwd_2026';
  const env = { PET_PARADISE_DATA_DIR: dir, PET_PARADISE_DB_FILE: dbFile, PET_PARADISE_ADMIN_PASSWORD: adminPassword };

  const first = JSON.parse(await runNode('scripts/seed-admin.mjs', env));
  assert.equal(first.ok, true);
  let db = JSON.parse(await readFile(dbFile, 'utf8'));
  let admin = db.users.find(u => u.username === 'admin');
  assert.equal(admin.role, 'admin');
  assert.equal(admin.disabled, false);
  assert.equal(await bcrypt.compare(adminPassword, admin.passwordHash), true);
  assert.equal(db.nextUserId, 2);

  const second = JSON.parse(await runNode('scripts/seed-admin.mjs', env));
  assert.equal(second.ok, true);
  db = JSON.parse(await readFile(dbFile, 'utf8'));
  assert.equal(db.users.filter(u => u.username === 'admin').length, 1);
  admin = db.users.find(u => u.username === 'admin');
  assert.equal(admin.role, 'admin');
  assert.equal(await bcrypt.compare(adminPassword, admin.passwordHash), true);
  assert.ok(db.audit.some(a => a.type === 'seed-admin-update'));
});

test('seed-admin rejects when PET_PARADISE_ADMIN_PASSWORD is missing or too short', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-seed-reject-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const dbFile = path.join(dir, 'db.json');

  // 显式清空 env，避免父进程已有的 PET_PARADISE_ADMIN_PASSWORD 污染
  await assert.rejects(runNode('scripts/seed-admin.mjs', { PET_PARADISE_DATA_DIR: dir, PET_PARADISE_DB_FILE: dbFile, PET_PARADISE_ADMIN_PASSWORD: '' }));
  await assert.rejects(runNode('scripts/seed-admin.mjs', { PET_PARADISE_DATA_DIR: dir, PET_PARADISE_DB_FILE: dbFile, PET_PARADISE_ADMIN_PASSWORD: 'short' }));
});
