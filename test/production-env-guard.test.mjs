import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { collectProductionEnvErrors, isTruthyEnv } from '../server/env-guard.mjs';

function validProductionEnv(overrides = {}) {
  return {
    NODE_ENV: 'production',
    SESSION_SECRET: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    PET_PARADISE_ADMIN_PASSWORD: 'StrongAdmin_2026!',
    DATA_STORE: 'json',
    PAYMENT_STUB_AUTO_PAID: 'false',
    ...overrides,
  };
}

test('production env guard accepts a locked-down production profile', () => {
  assert.deepEqual(collectProductionEnvErrors(validProductionEnv()), []);
});

test('production env guard rejects weak session/admin secrets', () => {
  assert.match(collectProductionEnvErrors(validProductionEnv({ SESSION_SECRET: 'test-secret' })).join('\n'), /SESSION_SECRET/);
  assert.match(collectProductionEnvErrors(validProductionEnv({ SESSION_SECRET: 'short' })).join('\n'), /SESSION_SECRET/);
  assert.match(collectProductionEnvErrors(validProductionEnv({ PET_PARADISE_ADMIN_PASSWORD: 'simplepassword' })).join('\n'), /ADMIN_PASSWORD/);
});

test('production env guard rejects debug bypass flags', () => {
  const flags = [
    'PET_PARADISE_ALLOW_FIRST_ADMIN',
    'PET_PARADISE_DISABLE_RATELIMIT',
    'PET_PARADISE_DISABLE_CSRF',
    'PET_PARADISE_DISABLE_MODE_GATING',
    'PET_PARADISE_DISABLE_STORE_LOCK',
    'PAYMENT_STUB_AUTO_PAID',
    'KNOWLEDGE_LADDER_FORCE_OPEN',
  ];

  for (const flag of flags) {
    const errors = collectProductionEnvErrors(validProductionEnv({ [flag]: '1' }));
    assert.ok(errors.some(e => e.includes(flag)), `${flag} should be rejected: ${errors.join('; ')}`);
  }
});

test('production env guard rejects unsafe mysql defaults', () => {
  const errors = collectProductionEnvErrors(validProductionEnv({
    DATA_STORE: 'mysql',
    MYSQL_HOST: '127.0.0.1',
    MYSQL_USER: 'pet_paradise',
    MYSQL_PASSWORD: 'pet_paradise_dev',
    MYSQL_DATABASE: 'pet_paradise',
  }));
  assert.match(errors.join('\n'), /MYSQL_PASSWORD/);
});

test('env truthiness helper treats only explicit on values as enabled', () => {
  assert.equal(isTruthyEnv('1'), true);
  assert.equal(isTruthyEnv('true'), true);
  assert.equal(isTruthyEnv('yes'), true);
  assert.equal(isTruthyEnv('on'), true);
  assert.equal(isTruthyEnv('0'), false);
  assert.equal(isTruthyEnv('false'), false);
  assert.equal(isTruthyEnv(''), false);
});

test('.env.example stays safe for public handoff and production checks', async () => {
  const envExample = await readFile(new URL('../.env.example', import.meta.url), 'utf8');
  assert.doesNotMatch(envExample, /^DEEPSEEK_API_KEY=sk-/m);
  assert.doesNotMatch(envExample, /^KNOWLEDGE_LADDER_FORCE_OPEN=1/m);
  assert.doesNotMatch(envExample, /^PET_PARADISE_ALLOW_FIRST_ADMIN=1/m);
  assert.doesNotMatch(envExample, /^PET_PARADISE_DISABLE_[A-Z_]+=1/m);
  assert.match(envExample, /^PAYMENT_STUB_AUTO_PAID=false/m);
});

test('server refuses to listen in production when a bypass flag is enabled', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-prod-env-'));
  const dbFile = path.join(dir, 'db.json');
  await writeFile(dbFile, JSON.stringify({ users: [], nextUserId: 1, audit: [] }, null, 2));
  t.after(async () => { await rm(dir, { recursive: true, force: true }); });

  const child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(28000 + Math.floor(Math.random() * 10000)),
      DATA_STORE: 'json',
      PET_PARADISE_DATA_DIR: dir,
      PET_PARADISE_DB_FILE: dbFile,
      SESSION_SECRET: validProductionEnv().SESSION_SECRET,
      PET_PARADISE_ADMIN_PASSWORD: validProductionEnv().PET_PARADISE_ADMIN_PASSWORD,
      PET_PARADISE_DISABLE_CSRF: '1',
      PAYMENT_STUB_AUTO_PAID: 'false',
      KNOWLEDGE_LADDER_FORCE_OPEN: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout.on('data', d => { logs += d; });
  child.stderr.on('data', d => { logs += d; });
  const code = await new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      resolve('timeout');
    }, 8000);
    child.once('exit', (exitCode) => {
      clearTimeout(timer);
      resolve(exitCode);
    });
  });

  assert.equal(code, 1, logs);
  assert.match(logs, /生产环境配置不安全/);
  assert.match(logs, /PET_PARADISE_DISABLE_CSRF/);
});
