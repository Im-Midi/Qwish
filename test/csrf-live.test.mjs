import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer } from 'node:net';

async function getFreePort() {
  return await new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

async function request(base, method, url, { cookie = '', csrf = '', bearer = '', body } = {}) {
  const headers = { accept: 'application/json' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (cookie) headers.cookie = cookie;
  if (csrf) headers['x-csrf-token'] = csrf;
  if (bearer) headers.authorization = `Bearer ${bearer}`;
  const res = await fetch(base + url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  if (text) {
    try { json = JSON.parse(text); } catch { json = { raw: text }; }
  }
  return {
    status: res.status,
    json,
    cookie: res.headers.get('set-cookie')?.split(';')[0] || cookie,
  };
}

async function startServer(t) {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-csrf-'));
  const dbFile = path.join(dir, 'db.json');
  await writeFile(dbFile, JSON.stringify({ users: [], nextUserId: 1, audit: [] }, null, 2));
  const port = await getFreePort();
  const child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: {
      ...process.env,
      NODE_ENV: 'development',
      PORT: String(port),
      PET_PARADISE_DATA_DIR: dir,
      PET_PARADISE_DB_FILE: dbFile,
      SESSION_SECRET: 'csrf-live-test-secret-32-chars',
      PET_PARADISE_ADMIN_PASSWORD: 'TestAdmin_2026',
      PET_PARADISE_ALLOW_FIRST_ADMIN: '0',
      PET_PARADISE_DISABLE_RATELIMIT: '1',
      PET_PARADISE_DISABLE_CSRF: '0',
      PET_PARADISE_DISABLE_MODE_GATING: '1',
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
  throw new Error('csrf live server did not start: ' + logs);
}

test('CSRF live: web write APIs reject missing/wrong token and accept the session token', async (t) => {
  const { base } = await startServer(t);

  const csrf = await request(base, 'GET', '/api/csrf');
  assert.equal(csrf.status, 200);
  assert.match(csrf.json.csrfToken, /^[a-f0-9]{32}$/);
  assert.ok(csrf.cookie, 'csrf endpoint should create a session cookie');

  const body = {
    phone: '13970000001',
    username: 'csrf_web_user',
    password: 'secret123',
    passwordConfirm: 'secret123',
    age: 12,
    grade: 6,
  };

  const missingToken = await request(base, 'POST', '/api/register', { cookie: csrf.cookie, body });
  assert.equal(missingToken.status, 403);
  assert.match(String(missingToken.json?.error || ''), /CSRF/);

  const wrongToken = await request(base, 'POST', '/api/register', {
    cookie: csrf.cookie,
    csrf: 'bad-token',
    body,
  });
  assert.equal(wrongToken.status, 403);
  assert.match(String(wrongToken.json?.error || ''), /CSRF/);

  const registered = await request(base, 'POST', '/api/register', {
    cookie: csrf.cookie,
    csrf: csrf.json.csrfToken,
    body,
  });
  assert.equal(registered.status, 200, JSON.stringify(registered.json));
  assert.equal(registered.json.user.username, 'csrf_web_user');

  const noPulseToken = await request(base, 'POST', '/api/play-pulse', {
    cookie: registered.cookie,
    body: {},
  });
  assert.equal(noPulseToken.status, 403);
  assert.match(String(noPulseToken.json?.error || ''), /CSRF/);

  const pulse = await request(base, 'POST', '/api/play-pulse', {
    cookie: registered.cookie,
    csrf: registered.json.csrfToken,
    body: {},
  });
  assert.equal(pulse.status, 200, JSON.stringify(pulse.json));

  const noPatchToken = await request(base, 'PATCH', '/api/me/username', {
    cookie: registered.cookie,
    body: { username: 'csrf_renamed' },
  });
  assert.equal(noPatchToken.status, 403);
  assert.match(String(noPatchToken.json?.error || ''), /CSRF/);

  const patch = await request(base, 'PATCH', '/api/me/username', {
    cookie: registered.cookie,
    csrf: registered.json.csrfToken,
    body: { username: 'csrf_renamed' },
  });
  assert.equal(patch.status, 200, JSON.stringify(patch.json));
  assert.equal(patch.json.user.username, 'csrf_renamed');
});

test('CSRF live: native Bearer token writes bypass browser CSRF only after native auth', async (t) => {
  const { base } = await startServer(t);

  const nativeRegister = await request(base, 'POST', '/api/register', {
    body: {
      phone: '13970000002',
      username: 'csrf_native_user',
      password: 'secret123',
      passwordConfirm: 'secret123',
      age: 12,
      grade: 6,
      client: 'ios',
      issueApiToken: true,
    },
  });
  assert.equal(nativeRegister.status, 200, JSON.stringify(nativeRegister.json));
  assert.match(nativeRegister.json.apiToken.token, /^qwish_/);

  const pulse = await request(base, 'POST', '/api/play-pulse', {
    bearer: nativeRegister.json.apiToken.token,
    body: {},
  });
  assert.equal(pulse.status, 200, JSON.stringify(pulse.json));

  const anonymousWrite = await request(base, 'POST', '/api/play-pulse', { body: {} });
  assert.equal(anonymousWrite.status, 403);
  assert.match(String(anonymousWrite.json?.error || ''), /CSRF/);
});

test('CSRF live: unsafe methods are globally blocked before unknown routes without a token', async (t) => {
  const { base } = await startServer(t);
  const csrf = await request(base, 'GET', '/api/csrf');
  assert.equal(csrf.status, 200);

  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const res = await request(base, method, `/api/__csrf_probe_${method.toLowerCase()}`, {
      cookie: csrf.cookie,
      body: method === 'DELETE' ? undefined : {},
    });
    assert.equal(res.status, 403, `${method} should be blocked before route lookup`);
    assert.match(String(res.json?.error || ''), /CSRF/);
  }
});
