#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import net from 'node:net';

const ROOT = path.resolve(import.meta.dirname, '..');
const DEFAULT_CHROME_PATHS = [
  process.env.PET_PARADISE_CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
].filter(Boolean);

const FAST_3G = {
  label: 'Fast 3G',
  latencyMs: 150,
  downloadThroughputBytes: Math.floor(1_600_000 / 8),
  uploadThroughputBytes: Math.floor(750_000 / 8),
};

function parseArgs(argv) {
  const out = {
    url: '',
    path: '/',
    thresholdMs: Number(process.env.PET_PARADISE_FIRST_SCREEN_THRESHOLD_MS || 2000),
    timeoutMs: Number(process.env.PET_PARADISE_FIRST_SCREEN_TIMEOUT_MS || 15000),
    browser: process.env.PET_PARADISE_CHROME_PATH || '',
    json: false,
    report: '',
    keepBrowser: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--url') out.url = argv[++i];
    else if (arg === '--path') out.path = argv[++i] || '/';
    else if (arg === '--threshold-ms') out.thresholdMs = Number(argv[++i]);
    else if (arg === '--timeout-ms') out.timeoutMs = Number(argv[++i]);
    else if (arg === '--browser') out.browser = argv[++i];
    else if (arg === '--report') out.report = argv[++i];
    else if (arg === '--json') out.json = true;
    else if (arg === '--keep-browser') out.keepBrowser = true;
    else if (arg === '--help' || arg === '-h') out.help = true;
    else throw new Error(`unknown argument: ${arg}`);
  }
  out.thresholdMs = Number.isFinite(out.thresholdMs) && out.thresholdMs > 0 ? Math.floor(out.thresholdMs) : 2000;
  out.timeoutMs = Number.isFinite(out.timeoutMs) && out.timeoutMs > 0 ? Math.floor(out.timeoutMs) : 15000;
  if (!out.path.startsWith('/')) out.path = '/' + out.path;
  return out;
}

function usage() {
  return `Usage: node scripts/measure-first-screen.mjs [--url URL] [--path /] [--threshold-ms 2000] [--json] [--report FILE]

Runs a real Chrome DevTools Protocol measurement with Network.emulateNetworkConditions(${FAST_3G.label}).
When --url is omitted, a temporary local Express server is started automatically.

Environment:
  PET_PARADISE_CHROME_PATH=/path/to/Chrome
  PET_PARADISE_FIRST_SCREEN_THRESHOLD_MS=2000
  PET_PARADISE_FIRST_SCREEN_TIMEOUT_MS=15000`;
}

async function findFreePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

async function sleep(ms) {
  await new Promise(resolve => setTimeout(resolve, ms));
}

async function fileExists(file) {
  if (!file) return false;
  try {
    await import('node:fs/promises').then(fs => fs.access(file));
    return true;
  } catch {
    return false;
  }
}

async function resolveBrowserPath(explicitPath) {
  if (explicitPath && await fileExists(explicitPath)) return explicitPath;
  for (const candidate of DEFAULT_CHROME_PATHS) {
    if (await fileExists(candidate)) return candidate;
  }
  throw new Error('Chrome/Edge/Chromium not found. Set PET_PARADISE_CHROME_PATH or pass --browser.');
}

async function startServer() {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-first-screen-'));
  const dataDir = path.join(dir, 'data');
  const dbFile = path.join(dataDir, 'db.json');
  await mkdir(dataDir, { recursive: true });
  await writeFile(dbFile, JSON.stringify({ users: [], nextUserId: 1, audit: [] }, null, 2));
  const port = await findFreePort();
  const child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: ROOT,
    env: {
      ...process.env,
      NODE_ENV: 'development',
      PORT: String(port),
      PET_PARADISE_DATA_DIR: dataDir,
      PET_PARADISE_DB_FILE: dbFile,
      SESSION_SECRET: 'first-screen-measure-secret-32-chars',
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
  child.stdout.on('data', d => { logs += d; });
  child.stderr.on('data', d => { logs += d; });

  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 120; i++) {
    try {
      const res = await fetch(base + '/api/health');
      if (res.ok) return { base, child, dir, logs: () => logs };
    } catch {}
    await sleep(80);
  }
  child.kill('SIGTERM');
  await rm(dir, { recursive: true, force: true });
  throw new Error('temporary server did not start:\n' + logs);
}

async function launchChrome(browserPath) {
  const debugPort = await findFreePort();
  const profileDir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-chrome-'));
  const args = [
    '--remote-debugging-address=127.0.0.1',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profileDir}`,
    '--headless',
    '--disable-gpu',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-sync',
    '--disable-component-update',
    '--disable-default-apps',
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    'about:blank',
  ];
  const child = spawn(browserPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = '';
  child.stdout.on('data', d => { logs += d; });
  child.stderr.on('data', d => { logs += d; });

  const versionUrl = `http://127.0.0.1:${debugPort}/json/version`;
  for (let i = 0; i < 120; i++) {
    try {
      const res = await fetch(versionUrl);
      if (res.ok) return { child, profileDir, debugPort, logs: () => logs };
    } catch {}
    await sleep(80);
  }
  child.kill('SIGTERM');
  await rm(profileDir, { recursive: true, force: true });
  throw new Error('Chrome remote debugging did not start:\n' + logs);
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    this.ws.addEventListener('message', (event) => this.onMessage(event.data));
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
  }

  onMessage(raw) {
    const msg = JSON.parse(raw);
    if (msg.id && this.pending.has(msg.id)) {
      const { resolve, reject } = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      if (msg.error) reject(new Error(`${msg.error.message || 'CDP error'}: ${JSON.stringify(msg.error)}`));
      else resolve(msg.result || {});
      return;
    }
    if (msg.method && this.listeners.has(msg.method)) {
      for (const fn of this.listeners.get(msg.method)) fn(msg.params || {});
    }
  }

  on(method, fn) {
    const list = this.listeners.get(method) || [];
    list.push(fn);
    this.listeners.set(method, list);
  }

  send(method, params = {}) {
    const id = this.nextId++;
    const payload = JSON.stringify({ id, method, params });
    this.ws.send(payload);
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP timeout: ${method}`));
        }
      }, 10000);
    });
  }

  close() {
    try { this.ws.close(); } catch {}
  }
}

async function getPageWebSocket(debugPort) {
  const list = await fetch(`http://127.0.0.1:${debugPort}/json/list`).then(r => r.json());
  const page = list.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
  if (!page) throw new Error('No debuggable Chrome page target found.');
  return page.webSocketDebuggerUrl;
}

async function waitForFirstScreen(client, timeoutMs) {
  const start = Date.now();
  let last = null;
  while (Date.now() - start < timeoutMs) {
    const result = await client.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const visible = (el) => {
          if (!el) return false;
          const style = getComputedStyle(el);
          const box = el.getBoundingClientRect();
          return style.display !== 'none' && style.visibility !== 'hidden' && !el.classList.contains('hide') && box.width > 0 && box.height > 0 && el.textContent.trim().length > 20;
        };
        const auth = document.querySelector('#authView');
        const home = document.querySelector('#homeView');
        const app = document.querySelector('#app');
        return {
          ready: !!app && (visible(auth) || visible(home)),
          now: performance.now(),
          title: document.title,
          visibleView: visible(auth) ? 'auth' : (visible(home) ? 'home' : 'none'),
          text: document.body ? document.body.innerText.trim().slice(0, 120) : ''
        };
      })()`,
    });
    last = result.result?.value || null;
    if (last?.ready) return last;
    await sleep(50);
  }
  throw new Error('first screen did not become visible in time: ' + JSON.stringify(last));
}

function navMs(nav, key) {
  const value = Number(nav?.[key] || 0);
  return Number.isFinite(value) && value > 0 ? Math.round(value) : null;
}

async function measure(options) {
  const browserPath = await resolveBrowserPath(options.browser);
  const server = options.url ? null : await startServer();
  const targetUrl = new URL(options.url || server.base + options.path);
  const chrome = await launchChrome(browserPath);
  const requests = new Map();
  let loadFired = false;
  const client = new CdpClient(await getPageWebSocket(chrome.debugPort));

  try {
    await client.connect();
    client.on('Network.requestWillBeSent', (event) => {
      requests.set(event.requestId, {
        url: event.request?.url || '',
        type: event.type || '',
        status: null,
        encodedDataLength: 0,
        failed: false,
      });
    });
    client.on('Network.responseReceived', (event) => {
      const r = requests.get(event.requestId);
      if (r) {
        r.status = event.response?.status || null;
        r.mimeType = event.response?.mimeType || '';
        r.fromDiskCache = !!event.response?.fromDiskCache;
        r.encodedDataLength = Math.max(r.encodedDataLength || 0, Number(event.response?.encodedDataLength || 0));
      }
    });
    client.on('Network.loadingFinished', (event) => {
      const r = requests.get(event.requestId);
      if (r) r.encodedDataLength = Math.max(r.encodedDataLength || 0, Number(event.encodedDataLength || 0));
    });
    client.on('Network.loadingFailed', (event) => {
      const r = requests.get(event.requestId);
      if (r) {
        r.failed = true;
        r.errorText = event.errorText || '';
      }
    });
    client.on('Page.loadEventFired', () => { loadFired = true; });

    await client.send('Network.enable');
    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('Network.setCacheDisabled', { cacheDisabled: true });
    await client.send('Network.clearBrowserCache');
    await client.send('Network.clearBrowserCookies');
    await client.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: FAST_3G.latencyMs,
      downloadThroughput: FAST_3G.downloadThroughputBytes,
      uploadThroughput: FAST_3G.uploadThroughputBytes,
      connectionType: 'cellular3g',
    });

    await client.send('Page.navigate', { url: targetUrl.toString() });
    const firstScreen = await waitForFirstScreen(client, options.timeoutMs);
    const loadStart = Date.now();
    while (!loadFired && Date.now() - loadStart < options.timeoutMs) await sleep(50);
    await sleep(250);

    const perf = await client.send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => ({
        navigation: performance.getEntriesByType('navigation')[0]?.toJSON?.() || null,
        paints: performance.getEntriesByType('paint').map(p => ({ name: p.name, startTime: p.startTime })),
        resources: performance.getEntriesByType('resource').map(r => ({
          name: r.name,
          initiatorType: r.initiatorType,
          duration: r.duration,
          transferSize: r.transferSize,
          encodedBodySize: r.encodedBodySize,
          decodedBodySize: r.decodedBodySize
        }))
      }))()`,
    });

    const value = perf.result?.value || {};
    const nav = value.navigation || {};
    const paints = value.paints || [];
    const fcp = paints.find(p => p.name === 'first-contentful-paint')?.startTime ?? null;
    const requestList = Array.from(requests.values()).filter(r => r.url.startsWith(targetUrl.origin));
    const result = {
      ok: Number(firstScreen.now) <= options.thresholdMs,
      thresholdMs: options.thresholdMs,
      url: targetUrl.toString(),
      browserPath,
      network: FAST_3G,
      metrics: {
        firstContentfulPaintMs: fcp == null ? null : Math.round(fcp),
        firstScreenReadyMs: Math.round(firstScreen.now),
        domContentLoadedMs: navMs(nav, 'domContentLoadedEventEnd'),
        loadEventEndMs: navMs(nav, 'loadEventEnd'),
        transferBytes: Math.round(requestList.reduce((sum, r) => sum + Number(r.encodedDataLength || 0), 0)),
        requestCount: requestList.length,
        failedRequestCount: requestList.filter(r => r.failed || (r.status && r.status >= 400)).length,
      },
      firstScreen: {
        visibleView: firstScreen.visibleView,
        title: firstScreen.title,
        text: firstScreen.text,
      },
      largestRequests: requestList
        .sort((a, b) => Number(b.encodedDataLength || 0) - Number(a.encodedDataLength || 0))
        .slice(0, 8)
        .map(r => ({
          url: r.url.replace(targetUrl.origin, ''),
          type: r.type,
          status: r.status,
          encodedDataLength: Math.round(r.encodedDataLength || 0),
          failed: !!r.failed,
        })),
    };
    result.ok = result.ok && result.metrics.failedRequestCount === 0;
    if (options.report) {
      await mkdir(path.dirname(path.resolve(ROOT, options.report)), { recursive: true });
      await writeFile(path.resolve(ROOT, options.report), JSON.stringify(result, null, 2) + '\n');
    }
    return result;
  } finally {
    client.close();
    if (!options.keepBrowser) {
      chrome.child.kill('SIGTERM');
      await new Promise(resolve => chrome.child.once('exit', resolve)).catch(() => {});
      await rm(chrome.profileDir, { recursive: true, force: true });
    }
    if (server) {
      server.child.kill('SIGTERM');
      await new Promise(resolve => server.child.once('exit', resolve)).catch(() => {});
      await rm(server.dir, { recursive: true, force: true });
    }
  }
}

function humanBytes(bytes) {
  if (!Number.isFinite(bytes)) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(usage());
    return;
  }
  const result = await measure(options);
  if (options.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    const m = result.metrics;
    console.log(`[${result.ok ? 'OK' : 'FAIL'}] firstScreenReady=${m.firstScreenReadyMs}ms threshold=${result.thresholdMs}ms FCP=${m.firstContentfulPaintMs ?? '-'}ms DCL=${m.domContentLoadedMs ?? '-'}ms load=${m.loadEventEndMs ?? '-'}ms transfer=${humanBytes(m.transferBytes)} requests=${m.requestCount} failed=${m.failedRequestCount}`);
    for (const r of result.largestRequests) {
      console.log(`  ${String(r.encodedDataLength).padStart(8)} B  ${r.status || '-'}  ${r.url}`);
    }
  }
  if (!result.ok) process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error('[measure-first-screen] fatal:', err?.message || err);
    process.exit(1);
  });
}
