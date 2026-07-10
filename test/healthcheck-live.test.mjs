import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

async function startServer(t) {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-healthcheck-'));
  const dataDir = path.join(dir, 'data');
  const dbFile = path.join(dataDir, 'db.json');
  await mkdir(dataDir, { recursive: true });
  await writeFile(dbFile, JSON.stringify({ users: [], nextUserId: 1, audit: [] }, null, 2));
  const port = 32000 + Math.floor(Math.random() * 10000);
  const child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: {
      ...process.env,
      NODE_ENV: 'development',
      PORT: String(port),
      PET_PARADISE_DATA_DIR: dataDir,
      PET_PARADISE_DB_FILE: dbFile,
      SESSION_SECRET: 'healthcheck-live-test-secret-32-chars',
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
      if (res.ok) return { base, logs: () => logs };
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 80));
  }
  throw new Error('healthcheck live server did not start: ' + logs);
}

async function runScript(args) {
  const child = spawn(process.execPath, ['scripts/healthcheck.mjs', ...args], {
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

test('/api/health returns public 200 OK payload for uptime probes', async (t) => {
  const { base } = await startServer(t);
  const res = await fetch(base + '/api/health', { headers: { accept: 'application/json' } });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /application\/json/);
  const json = await res.json();

  assert.equal(json.ok, true);
  assert.equal(json.status, 'ok');
  assert.equal(json.store, 'json');
  assert.equal(json.dataStore, 'json');
  assert.equal(json.remoteRuntimeCalls, false);
  assert.match(json.timestamp, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(typeof json.uptime, 'number');
  assert.equal(typeof json.memoryUsageMB, 'number');

  for (const forbidden of ['users', 'userCount', 'env', 'sessionSecret', 'adminPassword', 'mysqlPassword']) {
    assert.equal(Object.hasOwn(json, forbidden), false, `/api/health must not expose ${forbidden}`);
  }
});

test('scripts/healthcheck.mjs exits 0 for healthy server and non-zero for down endpoint', async (t) => {
  const { base } = await startServer(t);
  const healthy = await runScript(['--url', `${base}/api/health`, '--json']);
  assert.equal(healthy.code, 0, healthy.stderr);
  const payload = JSON.parse(healthy.stdout);
  assert.equal(payload.ok, true);
  assert.equal(payload.status, 'ok');
  assert.equal(payload.dataStore, 'json');

  const down = await runScript(['--url', 'http://127.0.0.1:9/api/health', '--timeout-ms', '200']);
  assert.notEqual(down.code, 0);
  assert.match(down.stderr, /\[ALERT\]/);
});
