import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

async function request(base, method, url, { cookie = '', bearer = '', csrf = '', headers: extraHeaders = {}, body } = {}) {
  const headers = { accept: 'application/json', ...extraHeaders };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (cookie) headers.cookie = cookie;
  if (bearer) headers.authorization = `Bearer ${bearer}`;
  if (csrf) headers['x-csrf-token'] = csrf;
  const res = await fetch(base + url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  return {
    status: res.status,
    json,
    cookie: res.headers.get('set-cookie')?.split(';')[0] || cookie,
  };
}

async function runClientErrorsScript(args) {
  const child = spawn(process.execPath, ['scripts/check-client-errors.mjs', ...args], {
    cwd: path.resolve(import.meta.dirname, '..'),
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

async function startServer(t) {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-client-errors-'));
  const dbFile = path.join(dir, 'db.json');
  await writeFile(dbFile, JSON.stringify({ users: [], nextUserId: 1, audit: [] }, null, 2));
  const port = 28000 + Math.floor(Math.random() * 10000);
  const child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: {
      ...process.env,
      NODE_ENV: 'development',
      PORT: String(port),
      PET_PARADISE_DATA_DIR: dir,
      PET_PARADISE_DB_FILE: dbFile,
      SESSION_SECRET: 'client-errors-live-test-secret-32-chars',
      PET_PARADISE_ADMIN_PASSWORD: 'TestAdmin_2026',
      PET_PARADISE_ALLOW_FIRST_ADMIN: '1',
      PET_PARADISE_DISABLE_RATELIMIT: '1',
      PET_PARADISE_DISABLE_CSRF: '0',
      PET_PARADISE_DISABLE_MODE_GATING: '1',
      PET_PARADISE_TRUST_PROXY: '1',
      DATA_STORE: 'json',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  let exited = false;
  child.stdout.on('data', d => { logs += d; });
  child.stderr.on('data', d => { logs += d; });
  child.once('exit', () => { exited = true; });
  t.after(async () => {
    if (!exited) {
      child.kill('SIGTERM');
      await new Promise(resolve => child.once('exit', resolve));
    }
    await rm(dir, { recursive: true, force: true });
  });

  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 120; i++) {
    try {
      const res = await fetch(base + '/api/health');
      if (res.ok) return { base, dbFile, logs: () => logs };
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 80));
  }
  throw new Error('client-errors live server did not start: ' + logs);
}

async function registerNativeAdmin(base) {
  const res = await request(base, 'POST', '/api/register', {
    body: {
      phone: '13971000001',
      username: 'client_errors_admin',
      password: 'secret123',
      passwordConfirm: 'secret123',
      age: 30,
      grade: 12,
      client: 'ios',
      issueApiToken: true,
    },
  });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.user.role, 'admin');
  assert.match(res.json.apiToken.token, /^qwish_/);
  return res;
}

test('client-errors accepts unauthenticated reports with CSRF enabled and rate-limits anonymous floods', async (t) => {
  const { base, dbFile } = await startServer(t);

  for (let i = 0; i < 3; i++) {
    const res = await request(base, 'POST', '/api/client-errors', {
      body: {
        source: 'test',
        message: `anonymous error ${i}`,
        stack: 'stack',
        url: '/test',
        userAgent: 'node-test',
        ts: new Date().toISOString(),
      },
    });
    assert.equal(res.status, 200, JSON.stringify(res.json));
    assert.equal(res.json.ok, true);
  }

  const limited = await request(base, 'POST', '/api/client-errors', {
    body: { source: 'test', message: 'anonymous error 4', url: '/test' },
  });
  assert.equal(limited.status, 429, JSON.stringify(limited.json));
  assert.equal(limited.json.code, 'CLIENT_ERROR_RATE_LIMITED');

  const db = JSON.parse(await readFile(dbFile, 'utf8'));
  assert.equal(db.clientErrors.length, 3);
  assert.equal(db.clientErrors.every(e => e.ip && e.message.startsWith('anonymous error')), true);
});

test('client-errors admin view lists and clears stored errors', async (t) => {
  const { base, dbFile } = await startServer(t);
  const admin = await registerNativeAdmin(base);

  for (let i = 0; i < 2; i++) {
    const res = await request(base, 'POST', '/api/client-errors', {
      body: { source: 'test', message: `prelaunch visible ${i}`, url: '/prelaunch', userAgent: 'node-test' },
    });
    assert.equal(res.status, 200, JSON.stringify(res.json));
  }

  const list = await request(base, 'GET', '/api/admin/client-errors', {
    bearer: admin.json.apiToken.token,
  });
  assert.equal(list.status, 200, JSON.stringify(list.json));
  assert.equal(Array.isArray(list.json.errors), true);
  assert.equal(list.json.errors.length, 2);
  assert.equal(list.json.errors[0].message, 'prelaunch visible 1');

  const cleared = await request(base, 'DELETE', '/api/admin/client-errors', {
    bearer: admin.json.apiToken.token,
  });
  assert.equal(cleared.status, 200, JSON.stringify(cleared.json));
  assert.equal(cleared.json.ok, true);
  assert.equal(cleared.json.cleared, 2);

  const after = await request(base, 'GET', '/api/admin/client-errors', {
    bearer: admin.json.apiToken.token,
  });
  assert.equal(after.status, 200, JSON.stringify(after.json));
  assert.equal(after.json.errors.length, 0);

  const db = JSON.parse(await readFile(dbFile, 'utf8'));
  assert.equal(Array.isArray(db.clientErrors), true);
  assert.equal(db.clientErrors.length, 0);
  assert.ok(db.audit.some(e => e.type === 'client-errors-clear' && e.cleared === 2));
});

test('client-errors prelaunch CLI detects backlog, clears it, and verifies zero', async (t) => {
  const { base, dbFile } = await startServer(t);
  const admin = await registerNativeAdmin(base);
  const token = admin.json.apiToken.token;

  for (let i = 0; i < 3; i++) {
    const res = await request(base, 'POST', '/api/client-errors', {
      headers: { 'x-forwarded-for': `10.20.0.${i + 1}` },
      body: { source: 'prelaunch-cli', message: `prelaunch backlog ${i}`, url: '/prelaunch-cli' },
    });
    assert.equal(res.status, 200, JSON.stringify(res.json));
  }

  const dirty = await runClientErrorsScript(['--url', base, '--token', token, '--max', '0', '--json']);
  assert.notEqual(dirty.code, 0);
  const dirtyPayload = JSON.parse(dirty.stdout);
  assert.equal(dirtyPayload.ok, false);
  assert.equal(dirtyPayload.beforeCount, 3);
  assert.equal(dirtyPayload.afterCount, 3);

  const cleared = await runClientErrorsScript(['--url', base, '--token', token, '--max', '0', '--clear', '--json']);
  assert.equal(cleared.code, 0, cleared.stderr);
  const payload = JSON.parse(cleared.stdout);
  assert.equal(payload.ok, true);
  assert.equal(payload.beforeCount, 3);
  assert.equal(payload.cleared, 3);
  assert.equal(payload.afterCount, 0);

  const db = JSON.parse(await readFile(dbFile, 'utf8'));
  assert.equal(db.clientErrors.length, 0);
  assert.ok(db.audit.some(e => e.type === 'client-errors-clear' && e.cleared === 3));
});

test('client-errors admin view keeps the newest 100 out of the retained 200 reports', async (t) => {
  const { base, dbFile } = await startServer(t);
  const admin = await registerNativeAdmin(base);

  for (let i = 0; i < 205; i++) {
    const res = await request(base, 'POST', '/api/client-errors', {
      headers: { 'x-forwarded-for': `10.10.0.${i + 1}` },
      body: { source: 'test', message: `retained ${String(i).padStart(3, '0')}`, url: '/retained' },
    });
    assert.equal(res.status, 200, `report ${i}: ${JSON.stringify(res.json)}`);
  }

  const db = JSON.parse(await readFile(dbFile, 'utf8'));
  assert.equal(db.clientErrors.length, 200);
  assert.equal(db.clientErrors[0].message, 'retained 005');
  assert.equal(db.clientErrors[199].message, 'retained 204');

  const list = await request(base, 'GET', '/api/admin/client-errors', {
    bearer: admin.json.apiToken.token,
  });
  assert.equal(list.status, 200, JSON.stringify(list.json));
  assert.equal(list.json.errors.length, 100);
  assert.equal(list.json.errors[0].message, 'retained 204');
  assert.equal(list.json.errors[99].message, 'retained 105');
});
