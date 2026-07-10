#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import net from 'node:net';

const ROOT = path.resolve(import.meta.dirname, '..');
const DEFAULT_BROWSER_PATHS = [
  process.env.PET_PARADISE_CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
].filter(Boolean);

const VIEWPORTS = [
  { id: 'macbook-air', label: 'MacBook Air 1440x800', width: 1440, height: 800, deviceScaleFactor: 1 },
  { id: 'mobile-ios', label: 'iPhone logical 390x844', width: 390, height: 844, deviceScaleFactor: 3, mobile: true },
];

const SCENARIOS = [
  {
    id: 'gacha',
    button: '#shopMenuGachaBtn',
    ready: '.gacha-shell-xinghai',
    screenshot: 'gacha',
    critical: ['#gachaSingleBtn', '#gachaTenBtn', '.gacha-terminal-panel .gacha-stage'],
  },
  {
    id: 'equipment',
    button: '#shopMenuEquipBtn',
    ready: '.equipment-shop-page',
    screenshot: 'equipment',
    critical: ['.equipment-game-hud', '.star-shop-buy-btn'],
  },
];

function usage() {
  return `Usage: node scripts/diagnose-shop-gacha-layout.mjs [options]

Starts a temporary server, logs into a real browser session, opens shop/gacha,
captures screenshots, and measures MacBook Air/mobile layout containment.

Options:
  --url <url>              Existing app base URL. Omit to start a temp server.
  --browser <path>         Chrome/Edge/Chromium executable path.
  --timeout-ms <n>         Per wait timeout. Default: 15000.
  --screenshot-dir <dir>   Output screenshots dir. Default: docs/prelaunch/shop-gacha-layout-screenshots-YYYY-MM-DD
  --report <file>          JSON report. Default: docs/prelaunch/shop-gacha-layout-diagnostics-YYYY-MM-DD.json
  --json                   Print JSON.
  --keep-browser           Keep browser open for debugging.
  --help                   Show this help.`;
}

function todayStamp() {
  return new Date().toISOString().slice(0, 10);
}

function parseArgs(argv) {
  const stamp = todayStamp();
  const options = {
    url: '',
    browser: process.env.PET_PARADISE_CHROME_PATH || '',
    timeoutMs: Number(process.env.PET_PARADISE_SHOP_GACHA_LAYOUT_TIMEOUT_MS || 15000),
    screenshotDir: `docs/prelaunch/shop-gacha-layout-screenshots-${stamp}`,
    report: `docs/prelaunch/shop-gacha-layout-diagnostics-${stamp}.json`,
    json: false,
    keepBrowser: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--url') options.url = argv[++i];
    else if (arg === '--browser') options.browser = argv[++i];
    else if (arg === '--timeout-ms') options.timeoutMs = Number(argv[++i]);
    else if (arg === '--screenshot-dir') options.screenshotDir = argv[++i];
    else if (arg === '--report') options.report = argv[++i];
    else if (arg === '--json') options.json = true;
    else if (arg === '--keep-browser') options.keepBrowser = true;
    else if (arg === '--help' || arg === '-h') options.help = true;
    else throw new Error(`unknown argument: ${arg}`);
  }
  options.timeoutMs = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0 ? Math.floor(options.timeoutMs) : 15000;
  return options;
}

async function sleep(ms) {
  await new Promise(resolve => setTimeout(resolve, ms));
}

async function terminateChild(child, label = 'child process') {
  if (!child || child.exitCode !== null || child.signalCode) return;
  await new Promise(resolve => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(killTimer);
      clearTimeout(forceTimer);
      resolve();
    };
    const forceTimer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch {}
      finish();
    }, 2500);
    const killTimer = setTimeout(() => {
      try { child.kill('SIGTERM'); } catch {}
    }, 0);
    child.once('exit', finish);
    child.once('error', finish);
    try { child.kill('SIGTERM'); } catch {
      try { console.warn(`[shop-gacha-layout] ${label} cleanup failed`); } catch {}
      finish();
    }
  });
}

async function fileExists(file) {
  if (!file) return false;
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function resolveBrowserPath(explicitPath) {
  if (explicitPath && await fileExists(explicitPath)) return explicitPath;
  for (const candidate of DEFAULT_BROWSER_PATHS) {
    if (await fileExists(candidate)) return candidate;
  }
  throw new Error('Chrome/Edge/Chromium not found. Set PET_PARADISE_CHROME_PATH or pass --browser.');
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

async function startTempServer() {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-shop-gacha-layout-'));
  const dataDir = path.join(dir, 'data');
  const dbFile = path.join(dataDir, 'db.json');
  await mkdir(dataDir, { recursive: true });
  await writeFile(dbFile, JSON.stringify({ users: [], nextUserId: 1, audit: [], clientErrors: [] }, null, 2));
  const port = await findFreePort();
  const child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: ROOT,
    env: {
      ...process.env,
      NODE_ENV: 'development',
      PORT: String(port),
      PET_PARADISE_DATA_DIR: dataDir,
      PET_PARADISE_DB_FILE: dbFile,
      SESSION_SECRET: 'shop-gacha-layout-secret-32-chars',
      PET_PARADISE_ADMIN_PASSWORD: 'LayoutAdmin_2026!',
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
  for (let i = 0; i < 150; i += 1) {
    try {
      const res = await fetch(`${base}/api/health`);
      if (res.ok) return { base, child, dir, logs: () => logs };
    } catch {}
    await sleep(80);
  }
  child.kill('SIGTERM');
  await rm(dir, { recursive: true, force: true });
  throw new Error('temporary server did not start:\n' + logs);
}

async function launchBrowser(browserPath) {
  const debugPort = await findFreePort();
  const profileDir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-layout-profile-'));
  const args = [
    '--remote-debugging-address=127.0.0.1',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profileDir}`,
    '--headless=new',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-sync',
    '--disable-component-update',
    '--disable-default-apps',
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1440,800',
    'about:blank',
  ];
  const child = spawn(browserPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = '';
  child.stdout.on('data', d => { logs += d; });
  child.stderr.on('data', d => { logs += d; });

  for (let i = 0; i < 150; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${debugPort}/json/version`);
      if (res.ok) return { child, profileDir, debugPort, logs: () => logs };
    } catch {}
    await sleep(80);
  }
  child.kill('SIGTERM');
  await rm(profileDir, { recursive: true, force: true });
  throw new Error('browser remote debugging did not start:\n' + logs);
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
    this.ws.addEventListener('message', event => this.onMessage(event.data));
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
    const id = this.nextId;
    this.nextId += 1;
    this.ws.send(JSON.stringify({ id, method, params }));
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
  if (!page) throw new Error('No debuggable page target found.');
  return page.webSocketDebuggerUrl;
}

async function evaluateValue(client, expression, timeoutMs = 10000) {
  const result = await client.send('Runtime.evaluate', {
    awaitPromise: true,
    returnByValue: true,
    expression,
    timeout: timeoutMs,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text || result.exceptionDetails.exception?.description || 'Runtime.evaluate failed');
  }
  return result.result?.value;
}

async function waitFor(client, expression, timeoutMs, label) {
  const started = Date.now();
  let last;
  while (Date.now() - started < timeoutMs) {
    last = await evaluateValue(client, expression);
    if (last?.ok || last === true) return last;
    await sleep(100);
  }
  throw new Error(`${label} timed out: ${JSON.stringify(last)}`);
}

async function registerAndOpenStarter(client, timeoutMs) {
  const stamp = String(Date.now()).slice(-8);
  const phone = `139${stamp}`;
  const username = `layout_${stamp}`;
  const password = 'Test123!';
  const result = await evaluateValue(client, `(
    async () => {
      const csrfRes = await fetch('/api/csrf', { credentials: 'same-origin' });
      const csrf = await csrfRes.json();
      const headers = { 'content-type': 'application/json', 'x-csrf-token': csrf.csrfToken };
      const body = {
        phone: ${JSON.stringify(phone)},
        username: ${JSON.stringify(username)},
        password: ${JSON.stringify(password)},
        passwordConfirm: ${JSON.stringify(password)},
        age: 14,
        grade: 8,
        goal: 'prelaunch shop gacha layout'
      };
      const regRes = await fetch('/api/register', {
        method: 'POST',
        credentials: 'same-origin',
        headers,
        body: JSON.stringify(body)
      });
      const reg = await regRes.json();
      if (!regRes.ok) return { ok: false, step: 'register', status: regRes.status, body: reg };
      const openRes = await fetch('/api/open-ball', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'x-csrf-token': reg.csrfToken || csrf.csrfToken },
        body: '{}'
      });
      const opened = await openRes.json();
      if (!openRes.ok) return { ok: false, step: 'open-ball', status: openRes.status, body: opened };
      return {
        ok: true,
        phone: ${JSON.stringify(phone)},
        username: ${JSON.stringify(username)},
        userId: opened.user?.id,
        petCount: Array.isArray(opened.user?.pokemon) ? opened.user.pokemon.length : 0
      };
    }
  )()`, timeoutMs);
  if (!result?.ok) throw new Error(`registration failed: ${JSON.stringify(result)}`);
  return result;
}

async function openShopScenario(client, baseUrl, scenario, timeoutMs) {
  await client.send('Page.navigate', { url: baseUrl });
  await waitFor(client, `(() => {
    const home = document.querySelector('#homeView');
    const userbox = document.querySelector('#userbox');
    const visible = el => !!el && !el.classList.contains('hide') && getComputedStyle(el).display !== 'none';
    const loggedIn = /当前用户/.test(userbox?.innerText || '');
    return { ok: visible(home) && loggedIn, text: (userbox?.innerText || home?.innerText || '').slice(0, 160) };
  })()`, timeoutMs, 'logged-in home');
  await evaluateValue(client, `(() => {
    const btn = document.querySelector('#shopNavBtn') || document.querySelector('nav button[data-view="shop"]');
    if (!btn) return { ok: false, missing: 'shop nav' };
    btn.click();
    return { ok: true };
  })()`);
  await waitFor(client, `(() => ({
    ok: !!document.querySelector('#shopMenuEquipBtn') && !!document.querySelector('#shopMenuGachaBtn'),
    text: document.querySelector('#shopView')?.innerText?.slice(0, 120) || ''
  }))()`, timeoutMs, 'shop menu');
  await evaluateValue(client, `(() => {
    const btn = document.querySelector(${JSON.stringify(scenario.button)});
    if (!btn) return { ok: false, missing: ${JSON.stringify(scenario.button)} };
    btn.click();
    return { ok: true };
  })()`);
  await waitFor(client, `(() => {
    const root = document.querySelector(${JSON.stringify(scenario.ready)});
    const visible = el => !!el && !el.classList.contains('hide') && getComputedStyle(el).display !== 'none';
    return { ok: visible(root), text: root?.innerText?.slice(0, 160) || '' };
  })()`, timeoutMs, `${scenario.id} ready`);
  await sleep(900);
  await evaluateValue(client, `window.scrollTo(0, 0); document.querySelector('main')?.scrollTo?.(0, 0); true`);
  await sleep(150);
}

async function captureScreenshot(client, file) {
  const screenshot = await client.send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, Buffer.from(screenshot.data, 'base64'));
}

async function measureScenario(client, viewport, scenario) {
  return evaluateValue(client, `(() => {
    const selectors = ${JSON.stringify(scenario.critical)};
    const round = n => Math.round(Number(n || 0) * 10) / 10;
    const rectFor = selector => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return {
        selector,
        found: true,
        display: style.display,
        visibility: style.visibility,
        width: round(r.width),
        height: round(r.height),
        top: round(r.top),
        right: round(r.right),
        bottom: round(r.bottom),
        left: round(r.left),
        visible: style.display !== 'none' && style.visibility !== 'hidden' && r.width > 0 && r.height > 0,
        inViewport: r.bottom <= innerHeight + 2 && r.top >= -2 && r.right <= innerWidth + 2 && r.left >= -2
      };
    };
    const allRects = selectors.map(selector => rectFor(selector) || { selector, found: false, visible: false, inViewport: false });
    const rootSelectors = [
      '#shopView',
      '.gacha-shell-xinghai',
      '.gacha-terminal-panel',
      '.gacha-pool-poster',
      '.equipment-shop-page',
      '.equipment-rpg-screen',
      '.equipment-market-panel',
      '.equipment-tool-panel'
    ];
    const roots = rootSelectors
      .map(selector => rectFor(selector))
      .filter(Boolean);
    const imgs = Array.from(document.querySelectorAll('#shopView img')).map(img => {
      const r = img.getBoundingClientRect();
      return {
      src: img.currentSrc || img.src || '',
      complete: img.complete,
      naturalWidth: img.naturalWidth || 0,
      naturalHeight: img.naturalHeight || 0,
      alt: img.alt || '',
      visibleBox: r.width > 0 && r.height > 0,
      inViewport: r.width > 0 && r.height > 0 && r.bottom >= -2 && r.top <= innerHeight + 2 && r.right >= -2 && r.left <= innerWidth + 2
    };
    });
    const brokenImages = imgs.filter(img => (
      (img.complete && (img.naturalWidth <= 0 || img.naturalHeight <= 0))
      || (img.inViewport && img.naturalWidth <= 0 && img.naturalHeight <= 0)
    ));
    const maxRight = Math.max(0, ...Array.from(document.querySelectorAll('#shopView *')).map(el => {
      const r = el.getBoundingClientRect();
      return Number.isFinite(r.right) ? r.right : 0;
    }));
    const minLeft = Math.min(0, ...Array.from(document.querySelectorAll('#shopView *')).map(el => {
      const r = el.getBoundingClientRect();
      return Number.isFinite(r.left) ? r.left : 0;
    }));
    const horizontalOverflowPx = Math.max(
      0,
      document.documentElement.scrollWidth - innerWidth,
      document.body.scrollWidth - innerWidth,
      Math.ceil(maxRight - innerWidth),
      Math.ceil(Math.abs(Math.min(0, minLeft)))
    );
    const overflowingElements = Array.from(document.querySelectorAll('#shopView *'))
      .map(el => {
        const r = el.getBoundingClientRect();
        return {
          tag: el.tagName.toLowerCase(),
          id: el.id || '',
          className: String(el.className || '').slice(0, 120),
          text: (el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 80),
          left: round(r.left),
          right: round(r.right),
          width: round(r.width),
          top: round(r.top),
          bottom: round(r.bottom)
        };
      })
      .filter(item => item.width > 0 && (item.left < -2 || item.right > innerWidth + 2))
      .slice(0, 12);
    const text = document.querySelector('#shopView')?.innerText || '';
    return {
      viewport: {
        id: ${JSON.stringify(viewport.id)},
        label: ${JSON.stringify(viewport.label)},
        width: innerWidth,
        height: innerHeight,
        devicePixelRatio
      },
      document: {
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        bodyScrollWidth: document.body.scrollWidth,
        scrollHeight: document.documentElement.scrollHeight
      },
      roots,
      critical: allRects,
      criticalInViewport: allRects.every(item => item.found && item.visible && item.inViewport),
      horizontalOverflowPx,
      hasHorizontalOverflow: horizontalOverflowPx > 2,
      overflowingElements,
      imageCount: imgs.length,
      brokenImages: brokenImages.slice(0, 20),
      renderFailed: /视图渲染失败|初始化失败|NetworkTimeout|undefined skill/i.test(text),
      textSample: text.trim().replace(/\\s+/g, ' ').slice(0, 220)
    };
  })()`);
}

async function runDiagnostics(options) {
  const browserPath = await resolveBrowserPath(options.browser);
  const server = options.url ? null : await startTempServer();
  const baseUrl = (options.url || server.base).replace(/\/+$/, '/');
  const browser = await launchBrowser(browserPath);
  const client = new CdpClient(await getPageWebSocket(browser.debugPort));
  const screenshotsAbs = path.resolve(ROOT, options.screenshotDir);
  const networkFailures = [];
  const consoleErrors = [];
  const runtimeExceptions = [];

  try {
    await client.connect();
    client.on('Network.responseReceived', event => {
      const status = Number(event.response?.status || 0);
      const url = event.response?.url || '';
      if (status >= 400 && url.startsWith(baseUrl)) {
        networkFailures.push({ status, url });
      }
    });
    client.on('Runtime.consoleAPICalled', event => {
      if (event.type !== 'error') return;
      const text = (event.args || []).map(arg => String(arg.value || arg.description || '')).filter(Boolean).join(' ');
      consoleErrors.push({ type: event.type, text });
    });
    client.on('Runtime.exceptionThrown', event => {
      runtimeExceptions.push({
        text: event.exceptionDetails?.text || '',
        description: event.exceptionDetails?.exception?.description || '',
      });
    });
    await client.send('Network.enable');
    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('Network.setCacheDisabled', { cacheDisabled: true });
    await client.send('Network.clearBrowserCache');
    await client.send('Network.clearBrowserCookies');
    await client.send('Page.navigate', { url: baseUrl });
    await waitFor(client, `(() => ({
      ok: !!document.querySelector('#authView') && document.body.innerText.length > 50,
      text: document.body.innerText.slice(0, 120)
    }))()`, options.timeoutMs, 'initial auth screen');
    const account = await registerAndOpenStarter(client, options.timeoutMs);

    const runs = [];
    for (const viewport of VIEWPORTS) {
      await client.send('Emulation.setDeviceMetricsOverride', {
        width: viewport.width,
        height: viewport.height,
        deviceScaleFactor: viewport.deviceScaleFactor,
        mobile: !!viewport.mobile,
      });
      for (const scenario of SCENARIOS) {
        await openShopScenario(client, baseUrl, scenario, options.timeoutMs);
        const screenshotRel = path.join(options.screenshotDir, `${scenario.screenshot}-${viewport.id}.png`);
        const screenshotAbs = path.resolve(ROOT, screenshotRel);
        await captureScreenshot(client, screenshotAbs);
        const measurement = await measureScenario(client, viewport, scenario);
        const ok = !measurement.hasHorizontalOverflow
          && measurement.criticalInViewport
          && measurement.brokenImages.length === 0
          && !measurement.renderFailed;
        runs.push({
          ok,
          scenario: scenario.id,
          viewport: viewport.id,
          screenshot: screenshotAbs,
          measurement,
        });
      }
    }

    const sameOriginFailures = networkFailures.filter(item => !/\/api\/client-errors|\/favicon\.ico/.test(item.url));
    const result = {
      ok: runs.every(run => run.ok) && sameOriginFailures.length === 0 && consoleErrors.length === 0 && runtimeExceptions.length === 0,
      createdAt: new Date().toISOString(),
      baseUrl,
      browserPath,
      account,
      screenshotDir: screenshotsAbs,
      runs,
      networkFailures: sameOriginFailures,
      consoleErrors,
      runtimeExceptions,
      criteria: {
        horizontalOverflowPxMax: 2,
        gacha: 'single pull button, ten pull button, and stage must be visible in the viewport.',
        equipment: 'HUD, set grid, and first buy button must be visible in the viewport.',
        images: 'visible #shopView images must resolve with natural dimensions; lazy images below the fold are not treated as broken.',
      },
      notes: [
        'This is layout and asset evidence for the MacBook Air shop/gacha complaint.',
        'It does not replace manual Happy Path animation/reward/feel review.',
      ],
    };
    if (options.report) {
      const reportPath = path.resolve(ROOT, options.report);
      await mkdir(path.dirname(reportPath), { recursive: true });
      await writeFile(reportPath, `${JSON.stringify(result, null, 2)}\n`);
    }
    return result;
  } finally {
    client.close();
    if (!options.keepBrowser) {
      await terminateChild(browser.child, 'browser');
      await rm(browser.profileDir, { recursive: true, force: true });
    }
    if (server) {
      await terminateChild(server.child, 'server');
      await rm(server.dir, { recursive: true, force: true });
    }
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(usage());
    return;
  }
  const result = await runDiagnostics(options);
  if (options.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(`[${result.ok ? 'OK' : 'FAIL'}] shop/gacha layout ${result.baseUrl}`);
    for (const run of result.runs) {
      const m = run.measurement;
      console.log(`  ${run.viewport}/${run.scenario}: ${run.ok ? 'ok' : 'fail'} overflow=${m.horizontalOverflowPx}px critical=${m.criticalInViewport} brokenImages=${m.brokenImages.length}`);
      console.log(`    screenshot=${run.screenshot}`);
    }
    console.log(`  consoleErrors=${result.consoleErrors.length} runtimeExceptions=${result.runtimeExceptions.length} networkFailures=${result.networkFailures.length}`);
  }
  if (!result.ok) process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(err => {
    console.error('[shop-gacha-layout] fatal:', err?.message || err);
    process.exit(1);
  });
}
