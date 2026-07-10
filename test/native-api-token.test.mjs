import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

async function request(base, method, url, { cookie = '', bearer = '', body } = {}) {
  const headers = { accept: 'application/json' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (cookie) headers.cookie = cookie;
  if (bearer) headers.authorization = `Bearer ${bearer}`;
  const res = await fetch(base + url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  return { status: res.status, json, cookie: res.headers.get('set-cookie')?.split(';')[0] || cookie };
}

async function startServer(t) {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-native-token-'));
  const dbFile = path.join(dir, 'db.json');
  await writeFile(dbFile, JSON.stringify({ users: [], nextUserId: 1, audit: [] }, null, 2));
  const port = 26000 + Math.floor(Math.random() * 10000);
  const child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: {
      ...process.env,
      PORT: String(port),
      PET_PARADISE_DATA_DIR: dir,
      PET_PARADISE_DB_FILE: dbFile,
      SESSION_SECRET: 'native-token-test-secret',
      PET_PARADISE_DISABLE_RATELIMIT: '1',
      DATA_STORE: 'json',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout.on('data', d => { logs += d; });
  child.stderr.on('data', d => { logs += d; });
  t.after(async () => {
    child.kill('SIGTERM');
    await new Promise(resolve => child.once('exit', resolve));
    await rm(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch(base + '/api/health');
      if (res.ok) return { base, dbFile, logs: () => logs };
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error('server did not start: ' + logs);
}

test('native clients can use Bearer apiToken without browser cookie or CSRF', async t => {
  const { base, dbFile } = await startServer(t);

  const register = await request(base, 'POST', '/api/register', {
    body: {
      phone: '13960000001',
      username: 'native_ios_user',
      password: 'secret123',
      passwordConfirm: 'secret123',
      age: 12,
      grade: 6,
      client: 'ios',
      issueApiToken: true,
    },
  });
  assert.equal(register.status, 200, JSON.stringify(register.json));
  assert.equal(register.json.apiToken.tokenType, 'Bearer');
  assert.match(register.json.apiToken.token, /^qwish_[A-Za-z0-9_-]{32,}$/);
  assert.equal('apiTokens' in register.json.user, false);

  const firstToken = register.json.apiToken.token;
  const dbText = await readFile(dbFile, 'utf8');
  assert.match(dbText, /"apiTokens"/);
  assert.doesNotMatch(dbText, new RegExp(firstToken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

  const me = await request(base, 'GET', '/api/me', { bearer: firstToken });
  assert.equal(me.status, 200);
  assert.equal(me.json.user.username, 'native_ios_user');

  const pulse = await request(base, 'POST', '/api/play-pulse', { bearer: firstToken, body: {} });
  assert.equal(pulse.status, 200, JSON.stringify(pulse.json));
  assert.equal(pulse.json.ok, true);

  const logout = await request(base, 'POST', '/api/logout', { bearer: firstToken, body: {} });
  assert.equal(logout.status, 200);
  assert.equal(logout.json.revokedApiToken, true);

  const revokedPulse = await request(base, 'POST', '/api/play-pulse', { bearer: firstToken, body: {} });
  assert.equal(revokedPulse.status, 401);

  const login = await request(base, 'POST', '/api/login', {
    body: {
      phone: '13960000001',
      password: 'secret123',
      client: 'ios',
      issueApiToken: true,
    },
  });
  assert.equal(login.status, 200, JSON.stringify(login.json));
  assert.notEqual(login.json.apiToken.token, firstToken);

  const meAfterLogin = await request(base, 'GET', '/api/me', { bearer: login.json.apiToken.token });
  assert.equal(meAfterLogin.status, 200);
  assert.equal(meAfterLogin.json.user.id, register.json.user.id);
});
