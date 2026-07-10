import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

async function startServer(t) {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-static-cache-'));
  const dbFile = path.join(dir, 'db.json');
  await writeFile(dbFile, JSON.stringify({ users: [], nextUserId: 1, audit: [] }, null, 2));
  const port = 30000 + Math.floor(Math.random() * 10000);
  const child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: {
      ...process.env,
      NODE_ENV: 'development',
      PORT: String(port),
      PET_PARADISE_DATA_DIR: dir,
      PET_PARADISE_DB_FILE: dbFile,
      SESSION_SECRET: 'static-cache-headers-live-test-secret',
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
  throw new Error('static cache header live server did not start: ' + logs);
}

async function cacheControl(base, url) {
  const res = await fetch(base + url, { method: 'GET' });
  assert.equal(res.status, 200, `${url} -> ${res.status}`);
  return res.headers.get('cache-control') || '';
}

async function encodedHeaders(base, url) {
  const res = await fetch(base + url, {
    method: 'GET',
    headers: { 'accept-encoding': 'gzip' },
  });
  assert.equal(res.status, 200, `${url} -> ${res.status}`);
  const headers = {
    encoding: res.headers.get('content-encoding') || '',
    vary: res.headers.get('vary') || '',
  };
  await res.arrayBuffer();
  return headers;
}

function assertNoCache(cache, url) {
  assert.match(cache, /\bno-cache\b/i, `${url} should be no-cache, got ${cache}`);
  assert.doesNotMatch(cache, /\bmax-age=604800\b/i, `${url} should not use the 7d asset cache`);
}

function assertSevenDayCache(cache, url) {
  assert.match(cache, /\bpublic\b/i, `${url} should be public cacheable, got ${cache}`);
  assert.match(cache, /\bmax-age=604800\b/i, `${url} should use 7d cache, got ${cache}`);
}

test('static entry HTML, app JS/CSS, admin JS/CSS, service worker, and SPA fallback are no-cache', async (t) => {
  const { base } = await startServer(t);
  const urls = [
    '/index.html',
    '/app.js',
    '/styles.css',
    '/admin',
    '/admin.html',
    '/admin.js',
    '/admin.css',
    '/sw.js',
    '/privacy',
    '/terms',
    '/some/client/route',
  ];
  for (const url of urls) {
    assertNoCache(await cacheControl(base, url), url);
  }
});

test('static image, WebP sheet, audio, and SVG assets use the 7 day browser cache', async (t) => {
  const { base } = await startServer(t);
  const urls = [
    '/assets/creatures/1.png',
    '/assets/creatures/sheets/54.webp',
    '/assets/creatures/cry/265.ogg',
    '/assets/audio/julebu-correct.mp3',
    '/assets/ui/spirit-logo.svg',
  ];
  for (const url of urls) {
    assertSevenDayCache(await cacheControl(base, url), url);
  }
});

test('text entry assets are gzip-compressed for slow-network launch probes', async (t) => {
  const { base } = await startServer(t);
  for (const url of ['/app.js', '/styles.css', '/data/creature-animations.json']) {
    const headers = await encodedHeaders(base, url);
    assert.equal(headers.encoding, 'gzip', `${url} should gzip when accepted`);
    assert.match(headers.vary, /Accept-Encoding/i, `${url} should vary on Accept-Encoding`);
  }
});
