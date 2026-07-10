import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createFileLogger, logDateKey } from '../server/file-logger.mjs';

test('file logger rotates by Asia/Shanghai day and keeps each file under the byte cap', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-file-logger-unit-'));
  t.after(async () => { await rm(dir, { recursive: true, force: true }); });

  assert.equal(logDateKey(new Date('2026-06-03T16:01:00.000Z')), '2026-06-04');

  let now = new Date('2026-06-04T01:00:00.000Z');
  const logger = createFileLogger({
    logDir: dir,
    maxBytes: 300,
    now: () => now,
  });

  for (let i = 0; i < 10; i++) {
    logger.write('info', [`line-${i}`, 'x'.repeat(48)]);
  }
  now = new Date('2026-06-05T01:00:00.000Z');
  logger.write('error', [new Error('next-day-boom')]);

  const files = (await readdir(dir)).sort();
  assert.ok(files.includes('server-2026-06-04.log'));
  assert.ok(files.some(file => /^server-2026-06-04\.\d+\.log$/.test(file)), files.join(', '));
  assert.ok(files.includes('server-2026-06-05.log'));

  for (const file of files) {
    const size = (await stat(path.join(dir, file))).size;
    assert.ok(size < 300, `${file} should stay under cap, got ${size}`);
  }

  const nextDay = await readFile(path.join(dir, 'server-2026-06-05.log'), 'utf8');
  assert.match(nextDay, /\[ERROR\]/);
  assert.match(nextDay, /next-day-boom/);
});

test('server writes startup logs to configured rotating log directory when file logs are enabled', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-file-logger-live-'));
  const dataDir = path.join(dir, 'data');
  const logDir = path.join(dir, 'logs');
  const dbFile = path.join(dataDir, 'db.json');
  await mkdir(dataDir, { recursive: true });
  await writeFile(dbFile, JSON.stringify({ users: [], nextUserId: 1, audit: [] }, null, 2));
  const port = 31000 + Math.floor(Math.random() * 10000);
  const child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: {
      ...process.env,
      NODE_ENV: 'development',
      PORT: String(port),
      PET_PARADISE_DATA_DIR: dataDir,
      PET_PARADISE_DB_FILE: dbFile,
      PET_PARADISE_ENABLE_FILE_LOGS: '1',
      PET_PARADISE_LOG_DIR: logDir,
      PET_PARADISE_LOG_MAX_BYTES: '4096',
      SESSION_SECRET: 'file-logger-live-test-secret-32-chars',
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
      if (res.ok) break;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 80));
    if (i === 119) throw new Error('file logger live server did not start: ' + logs);
  }

  let files = [];
  for (let i = 0; i < 40; i++) {
    try {
      files = (await readdir(logDir)).sort();
      if (files.length) break;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert.ok(files.some(file => /^server-\d{4}-\d{2}-\d{2}\.log$/.test(file)), files.join(', '));

  const text = (await Promise.all(files.map(file => readFile(path.join(logDir, file), 'utf8')))).join('\n');
  assert.match(text, /\[file-logger\] enabled dir=/);
  assert.match(text, /Pet Paradise running: http:\/\/localhost:/);
});
