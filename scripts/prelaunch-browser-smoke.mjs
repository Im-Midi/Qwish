#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { access, mkdir, mkdtemp, open, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import net from 'node:net';

const ROOT = path.resolve(import.meta.dirname, '..');
const DEFAULT_BROWSER_PATHS = [
  process.env.PET_PARADISE_CHROME_PATH,
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
].filter(Boolean);

const DEFAULT_VIEWS = [
  ['home', '#homeView', 'TODAY ADVENTURE|今天和伙伴上岛|WELCOME ABOARD'],
  ['warehouse', '#warehouseView', '精灵仓库|伙伴仓库'],
  ['bag', '#bagView', '背包'],
  ['wild', '#wildView', '野外捕捉|星辉野外保护区|初心草地'],
  ['pokedex', '#pokedexView', '图鉴'],
  ['training', '#trainingView', '学习训练|学习地图|今日训练'],
  ['daily', '#dailyView', '每日'],
  ['dungeon', '#dungeonView', '学习副本'],
  ['shop', '#shopView', '星辉商城'],
];
const REQUIRED_MANUAL_E2E_HAPPY_PATHS = 15;
const MIN_CANDIDATE_IMAGE_WIDTH = 320;
const MIN_CANDIDATE_IMAGE_HEIGHT = 240;

function usage() {
  return `Usage: node scripts/prelaunch-browser-smoke.mjs [options]

Runs a real headless Chrome/Edge/Chromium smoke for launch checklist #12/#13:
register/login in a browser session, open starter ball, visit core views, probe
wild battle APIs, and fail on console errors, runtime exceptions, or broken
same-origin resources.

Options:
  --url <url>          Existing app base URL. When omitted, starts a temp local server.
  --browser <path>     Chrome/Edge/Chromium executable path.
  --timeout-ms <n>     Per-wait timeout (default: 15000).
  --screenshot-dir <d> Optional screenshot directory.
  --manual-e2e-readiness
                       Capture 15 non-gating Happy Path readiness screenshots.
  --manual-e2e-candidate-artifacts
                       Capture 15 named PNG candidate artifacts into --artifact-dir.
                       These include a temporary candidate case marker and still
                       require human readiness/sign-off before launch:gate.
  --artifact-dir <d>   Formal/candidate artifact directory for manual E2E PNGs.
  --report <file>      Write JSON report.
  --json               Print JSON output.
  --keep-browser       Keep the launched browser open for debugging.
  --help               Show this help.

Environment:
  PET_PARADISE_CHROME_PATH=/path/to/Chrome`;
}

function parseArgs(argv) {
  const options = {
    url: '',
    browser: process.env.PET_PARADISE_CHROME_PATH || '',
    timeoutMs: Number(process.env.PET_PARADISE_BROWSER_SMOKE_TIMEOUT_MS || 15000),
    screenshotDir: '',
    manualE2eReadiness: false,
    manualE2eCandidateArtifacts: false,
    artifactDir: '',
    report: '',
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
    else if (arg === '--manual-e2e-readiness') options.manualE2eReadiness = true;
    else if (arg === '--manual-e2e-candidate-artifacts') options.manualE2eCandidateArtifacts = true;
    else if (arg === '--artifact-dir') options.artifactDir = argv[++i];
    else if (arg === '--report') options.report = argv[++i];
    else if (arg === '--json') options.json = true;
    else if (arg === '--keep-browser') options.keepBrowser = true;
    else if (arg === '--help' || arg === '-h') options.help = true;
    else throw new Error(`unknown argument: ${arg}`);
  }
  options.timeoutMs = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0 ? Math.floor(options.timeoutMs) : 15000;
  if (options.manualE2eReadiness) {
    const stamp = new Date().toISOString().slice(0, 10);
    if (!options.screenshotDir) options.screenshotDir = `docs/prelaunch/manual-e2e-readiness-artifacts-${stamp}`;
    if (!options.report) options.report = `docs/prelaunch/manual-e2e-readiness-${stamp}.json`;
  }
  if (options.manualE2eCandidateArtifacts) {
    const stamp = new Date().toISOString().slice(0, 10);
    if (!options.artifactDir) options.artifactDir = `docs/prelaunch/manual-e2e-artifacts-${stamp}`;
    if (!options.report) options.report = `docs/prelaunch/manual-e2e-candidate-artifacts-${stamp}.json`;
  }
  return options;
}

async function sleep(ms) {
  await new Promise(resolve => setTimeout(resolve, ms));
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
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-browser-smoke-'));
  const dataDir = path.join(dir, 'data');
  const dbFile = path.join(dataDir, 'db.json');
  await mkdir(dataDir, { recursive: true });
  await writeFile(dbFile, JSON.stringify({
    users: [],
    nextUserId: 1,
    audit: [],
    clientErrors: [],
  }, null, 2));
  const port = await findFreePort();
  const child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: ROOT,
    env: {
      ...process.env,
      NODE_ENV: 'development',
      PORT: String(port),
      PET_PARADISE_DATA_DIR: dataDir,
      PET_PARADISE_DB_FILE: dbFile,
      SESSION_SECRET: 'browser-smoke-secret-32-characters',
      PET_PARADISE_ADMIN_PASSWORD: 'SmokeAdmin_2026!',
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

async function stopChild(child, killAfterMs = 1500) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise(resolve => child.once('exit', resolve));
  try { child.kill('SIGTERM'); } catch {}
  await Promise.race([
    exited,
    sleep(killAfterMs).then(() => {
      if (child.exitCode === null && child.signalCode === null) {
        try { child.kill('SIGKILL'); } catch {}
      }
    }),
  ]).catch(() => {});
}

function browserLaunchAttempts(debugPort, profileDir) {
  const commonArgs = [
    '--remote-debugging-address=127.0.0.1',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profileDir}`,
    '--disable-extensions',
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1440,900',
    'about:blank',
  ];
  return [
    {
      mode: 'headless-new',
      args: [
        ...commonArgs.slice(0, -1),
        '--headless=new',
        '--disable-gpu',
        '--disable-background-networking',
        '--disable-sync',
        '--disable-component-update',
        '--disable-default-apps',
        'about:blank',
      ],
    },
    {
      mode: 'headless-legacy',
      args: [
        ...commonArgs.slice(0, -1),
        '--headless',
        '--disable-gpu',
        '--disable-background-networking',
        '--disable-sync',
        '--disable-component-update',
        '--disable-default-apps',
        'about:blank',
      ],
    },
    {
      mode: 'headed-cdp',
      args: commonArgs,
    },
  ];
}

async function tryLaunchBrowser(browserPath, attempt, timeoutMs) {
  const debugPort = await findFreePort();
  const profileDir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-browser-profile-'));
  const args = attempt.args(debugPort, profileDir);
  const child = spawn(browserPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', d => { stdout += d; });
  child.stderr.on('data', d => { stderr += d; });

  const started = Date.now();
  let version = null;
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${debugPort}/json/version`);
      if (res.ok) {
        version = await res.json().catch(() => null);
        return {
          ok: true,
          child,
          profileDir,
          debugPort,
          launchMode: attempt.mode,
          version,
          attempts: [],
          logs: () => `${stdout}${stderr}`,
        };
      }
    } catch {}
    if (child.exitCode !== null || child.signalCode !== null) break;
    await sleep(120);
  }

  const summary = {
    mode: attempt.mode,
    debugPort,
    timedOut: Date.now() - started >= timeoutMs,
    durationMs: Date.now() - started,
    exitCode: child.exitCode,
    signalCode: child.signalCode,
    stdoutTail: stdout.slice(-1200),
    stderrTail: stderr.slice(-1200),
  };
  await stopChild(child);
  await rm(profileDir, { recursive: true, force: true });
  return { ok: false, summary };
}

async function launchBrowser(browserPath, timeoutMs = 15000) {
  const launchTimeoutMs = Math.max(4000, Math.min(Number(timeoutMs) || 15000, 20000));
  const attempts = [
    { mode: 'headless-new', args: (debugPort, profileDir) => browserLaunchAttempts(debugPort, profileDir)[0].args },
    { mode: 'headless-legacy', args: (debugPort, profileDir) => browserLaunchAttempts(debugPort, profileDir)[1].args },
    { mode: 'headed-cdp', args: (debugPort, profileDir) => browserLaunchAttempts(debugPort, profileDir)[2].args },
  ];
  const summaries = [];
  for (const attempt of attempts) {
    const launched = await tryLaunchBrowser(browserPath, attempt, launchTimeoutMs);
    if (launched.ok) {
      launched.attempts = summaries;
      return launched;
    }
    summaries.push(launched.summary);
  }
  throw new Error(`browser remote debugging did not start after ${attempts.length} launch modes:\n${JSON.stringify(summaries, null, 2)}`);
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

function textFromConsoleArgs(args = []) {
  return args.map(a => {
    if (a.value != null) return String(a.value);
    if (a.description) return String(a.description);
    if (a.className) return String(a.className);
    return '';
  }).filter(Boolean).join(' ');
}

function isSameOriginUrl(url, origin) {
  try {
    return new URL(url).origin === origin;
  } catch {
    return false;
  }
}

function shouldIgnoreRequestFailure(item) {
  const url = String(item.url || '');
  if (url.includes('/api/client-errors')) return true;
  if (url.includes('/favicon.ico')) return true;
  if (item.errorText === 'net::ERR_ABORTED' && ['Fetch', 'XHR'].includes(String(item.type || ''))) return true;
  return false;
}

async function evaluateValue(client, expression, timeoutMs = 10000) {
  const result = await client.send('Runtime.evaluate', {
    awaitPromise: true,
    returnByValue: true,
    expression,
    timeout: timeoutMs,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text || 'Runtime.evaluate failed');
  }
  return result.result?.value;
}

async function captureScreenshot(client, file) {
  const absolute = path.resolve(ROOT, file);
  await mkdir(path.dirname(absolute), { recursive: true });
  const screenshot = await client.send('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
    captureBeyondViewport: false,
  });
  await writeFile(absolute, Buffer.from(screenshot.data, 'base64'));
  return absolute;
}

async function readFileHeader(file, byteLength = 32) {
  const handle = await open(file, 'r');
  try {
    const buffer = Buffer.alloc(byteLength);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

function pngDimensions(header) {
  if (header.length < 24) return { width: 0, height: 0, ok: false };
  const width = header.readUInt32BE(16);
  const height = header.readUInt32BE(20);
  return {
    width,
    height,
    ok: width >= MIN_CANDIDATE_IMAGE_WIDTH && height >= MIN_CANDIDATE_IMAGE_HEIGHT,
  };
}

async function candidatePngState(record) {
  const file = record?.artifact || '';
  const base = {
    id: record?.id || null,
    artifact: file || null,
    exists: false,
    valid: false,
    bytes: 0,
    sha256: null,
    width: 0,
    height: 0,
    dimensionsOk: false,
    error: null,
  };
  if (!file) return { ...base, error: 'candidate artifact path is missing' };
  try {
    const fileStat = await stat(file);
    if (!fileStat.isFile()) return { ...base, exists: true, error: 'candidate artifact is not a file' };
    const header = await readFileHeader(file, 32);
    const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    const signatureOk = pngSignature.every((byte, index) => header[index] === byte);
    const dimensions = signatureOk ? pngDimensions(header) : { width: 0, height: 0, ok: false };
    const bytes = await readFile(file);
    const error = [
      signatureOk ? '' : 'PNG signature is missing',
      fileStat.size > 0 ? '' : 'candidate artifact is empty',
      signatureOk && !dimensions.ok
        ? `candidate artifact is too small: ${dimensions.width}x${dimensions.height}, minimum ${MIN_CANDIDATE_IMAGE_WIDTH}x${MIN_CANDIDATE_IMAGE_HEIGHT}`
        : '',
    ].filter(Boolean).join('; ') || null;
    return {
      ...base,
      exists: true,
      valid: !error,
      bytes: fileStat.size,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      width: dimensions.width,
      height: dimensions.height,
      dimensionsOk: dimensions.ok,
      error,
    };
  } catch (err) {
    return { ...base, error: err?.message || String(err) };
  }
}

export async function validateCandidateArtifacts(records, requiredHappyPaths = REQUIRED_MANUAL_E2E_HAPPY_PATHS) {
  const cases = Array.isArray(records) ? records : [];
  const checked = await Promise.all(cases.map(candidatePngState));
  const invalid = checked.filter(item => item.valid !== true).map(item => ({
    id: item.id,
    artifact: item.artifact,
    error: item.error || 'candidate artifact is invalid',
  }));
  const byHash = new Map();
  for (const item of checked) {
    if (!item.valid || !item.sha256) continue;
    const group = byHash.get(item.sha256) || [];
    group.push(item.id);
    byHash.set(item.sha256, group);
  }
  const duplicateHashes = [...byHash.entries()]
    .filter(([, ids]) => ids.length > 1)
    .map(([sha256, ids]) => ({ sha256, ids: ids.sort() }));
  const errors = [
    cases.length === requiredHappyPaths ? '' : `expected ${requiredHappyPaths} candidate artifacts, found ${cases.length}`,
    invalid.length ? `invalid candidate artifacts: ${invalid.map(item => item.id || item.artifact || '(unknown)').join(', ')}` : '',
    duplicateHashes.length ? `duplicate candidate artifact hashes: ${duplicateHashes.map(item => item.ids.join('=')).join(', ')}` : '',
  ].filter(Boolean);
  return {
    ok: errors.length === 0,
    requiredHappyPaths,
    caseCount: cases.length,
    checked,
    invalid,
    duplicateHashes,
    errors,
  };
}

async function captureCandidateScreenshot(client, file, item) {
  const label = `${item.id} candidate artifact`;
  const title = item.title || '';
  await evaluateValue(client, `(() => {
    const existing = document.querySelector('#manual-e2e-candidate-marker');
    if (existing) existing.remove();
    const marker = document.createElement('div');
    marker.id = 'manual-e2e-candidate-marker';
    marker.textContent = ${JSON.stringify(label)};
    marker.title = ${JSON.stringify(title)};
    marker.style.position = 'fixed';
    marker.style.right = '12px';
    marker.style.bottom = '12px';
    marker.style.zIndex = '2147483647';
    marker.style.padding = '6px 9px';
    marker.style.border = '1px solid rgba(15, 23, 42, 0.18)';
    marker.style.borderRadius = '6px';
    marker.style.background = 'rgba(255, 255, 255, 0.92)';
    marker.style.color = '#0f172a';
    marker.style.font = '600 12px/1.2 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    marker.style.boxShadow = '0 6px 18px rgba(15, 23, 42, 0.14)';
    marker.style.pointerEvents = 'none';
    marker.style.maxWidth = '280px';
    marker.style.whiteSpace = 'nowrap';
    marker.style.overflow = 'hidden';
    marker.style.textOverflow = 'ellipsis';
    document.body.appendChild(marker);
    return true;
  })()`);
  await sleep(50);
  const absolute = await captureScreenshot(client, file);
  await evaluateValue(client, `(() => {
    document.querySelector('#manual-e2e-candidate-marker')?.remove();
    return true;
  })()`);
  return absolute;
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

async function registerAccount(client, timeoutMs) {
  const phone = `139${String(Date.now()).slice(-8)}`;
  const username = `smoke_${String(Date.now()).slice(-8)}`;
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
        age: 9,
        grade: 3,
        goal: 'prelaunch browser smoke'
      };
      const regRes = await fetch('/api/register', {
        method: 'POST',
        credentials: 'same-origin',
        headers,
        body: JSON.stringify(body)
      });
      const reg = await regRes.json();
      if (!regRes.ok) return { ok: false, step: 'register', status: regRes.status, body: reg };
      return {
        ok: true,
        phone: ${JSON.stringify(phone)},
        username: ${JSON.stringify(username)},
        password: ${JSON.stringify(password)},
        userId: reg.user?.id,
        csrfToken: reg.csrfToken || csrf.csrfToken
      };
    }
  )()`, timeoutMs);
  if (!result?.ok) throw new Error(`browser registration failed: ${JSON.stringify(result)}`);
  return result;
}

async function openStarterBall(client, timeoutMs) {
  const result = await evaluateValue(client, `(
    async () => {
      const csrfRes = await fetch('/api/csrf', { credentials: 'same-origin' });
      const csrf = await csrfRes.json();
      const headers = { 'content-type': 'application/json', 'x-csrf-token': csrf.csrfToken };
      const openRes = await fetch('/api/open-ball', {
        method: 'POST',
        credentials: 'same-origin',
        headers,
        body: '{}'
      });
      const opened = await openRes.json();
      if (!openRes.ok) return { ok: false, step: 'open-ball', status: openRes.status, body: opened };
      return {
        ok: true,
        userId: opened.user?.id,
        petCount: Array.isArray(opened.user?.pokemon) ? opened.user.pokemon.length : 0,
        bagCount: Array.isArray(opened.user?.bag) ? opened.user.bag.reduce((s, x) => s + Number(x.qty || 0), 0) : 0,
        starter: opened.pokemon ? { id: opened.pokemon.id, name: opened.pokemon.displayName || opened.pokemon.name } : null
      };
    }
  )()`, timeoutMs);
  if (!result?.ok) throw new Error(`open starter ball failed: ${JSON.stringify(result)}`);
  return result;
}

async function reloadUntilLoggedIn(client, baseUrl, timeoutMs) {
  await client.send('Page.navigate', { url: baseUrl });
  return waitFor(client, `(() => {
    const home = document.querySelector('#homeView');
    const userbox = document.querySelector('#userbox');
    const visible = el => !!el && !el.classList.contains('hide') && getComputedStyle(el).display !== 'none';
    return {
      ok: visible(home) && /当前用户|会员/.test(userbox?.innerText || ''),
      viewText: home?.innerText?.slice(0, 120) || '',
      userbox: userbox?.innerText?.slice(0, 120) || ''
    };
  })()`, timeoutMs, 'logged-in home view');
}

async function checkView(client, view, selector, expectedText, timeoutMs) {
  await evaluateValue(client, `(() => {
    const btn = document.querySelector('nav button[data-view=${JSON.stringify(view)}]');
    if (!btn) return { ok: false, missingButton: true };
    btn.click();
    return { ok: true };
  })()`);
  const status = await waitFor(client, `(() => {
    const view = document.querySelector(${JSON.stringify(selector)});
    const visible = !!view && !view.classList.contains('hide') && getComputedStyle(view).display !== 'none';
    const text = (view?.innerText || '').trim();
    const renderFailed = /视图渲染失败|初始化失败|NetworkTimeout|undefined skill/i.test(text);
    return {
      ok: visible && text.length > 10 && ${JSON.stringify(expectedText)}.split('|').some(t => text.includes(t)) && !renderFailed,
      visible,
      text: text.slice(0, 180),
      renderFailed
    };
  })()`, timeoutMs, `view ${view}`);
  return {
    view,
    selector,
    ok: true,
    visible: !!status.visible,
    sampleText: status.text,
  };
}

async function runBattleApiSmoke(client, timeoutMs) {
  const result = await evaluateValue(client, `(
    async () => {
      const csrfRes = await fetch('/api/csrf', { credentials: 'same-origin' });
      const csrf = await csrfRes.json();
      const encRes = await fetch('/api/wild/encounter?regionId=grassland', { credentials: 'same-origin' });
      const enc = await encRes.json();
      if (!encRes.ok) return { ok: false, step: 'encounter', status: encRes.status, body: enc };
      const battleRes = await fetch('/api/battle/wild-challenge', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'x-csrf-token': csrf.csrfToken },
        body: JSON.stringify({ encounterId: enc.encounterId })
      });
      const battle = await battleRes.json();
      if (!battleRes.ok) return { ok: false, step: 'battle', status: battleRes.status, body: battle };
      return {
        ok: true,
        encounter: { id: enc.pokemon?.id || enc.creature?.id || null, level: enc.level || null },
        battle: {
          won: battle.battle?.won ?? null,
          turns: Array.isArray(battle.battle?.turns) ? battle.battle.turns.length : 0,
          canCatch: !!battle.canCatch
        }
      };
    }
  )()`, timeoutMs);
  if (!result?.ok) throw new Error(`wild battle API smoke failed: ${JSON.stringify(result)}`);
  if (!Number.isFinite(Number(result.battle?.turns)) || Number(result.battle.turns) <= 0) {
    throw new Error(`wild battle API returned no turns: ${JSON.stringify(result)}`);
  }
  return result;
}

async function loginAccount(client, account, timeoutMs) {
  const result = await evaluateValue(client, `(
    async () => {
      const csrfRes = await fetch('/api/csrf', { credentials: 'same-origin' });
      const csrf = await csrfRes.json();
      const res = await fetch('/api/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'x-csrf-token': csrf.csrfToken },
        body: JSON.stringify({ phone: ${JSON.stringify(account.phone)}, password: ${JSON.stringify(account.password)} })
      });
      const body = await res.json();
      if (!res.ok) return { ok: false, status: res.status, body };
      return { ok: true, userId: body.user?.id, username: body.user?.username };
    }
  )()`, timeoutMs);
  if (!result?.ok) throw new Error(`login smoke failed: ${JSON.stringify(result)}`);
  return result;
}

async function logoutAccount(client, timeoutMs) {
  return evaluateValue(client, `(
    async () => {
      const csrfRes = await fetch('/api/csrf', { credentials: 'same-origin' });
      const csrf = await csrfRes.json();
      const res = await fetch('/api/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'x-csrf-token': csrf.csrfToken }
      });
      return { ok: res.ok, status: res.status };
    }
  )()`, timeoutMs);
}

async function captureReadinessCase(client, options, readinessCases, candidateArtifactCases, item) {
  const shouldCaptureReadiness = options.manualE2eReadiness && options.screenshotDir;
  const shouldCaptureCandidateArtifact = options.manualE2eCandidateArtifacts && options.artifactDir;
  if (!shouldCaptureReadiness && !shouldCaptureCandidateArtifact) return null;
  if (item.view) {
    await checkView(client, item.view, item.selector, item.expectedText, options.timeoutMs);
    await sleep(250);
  }
  if (item.prepare) await item.prepare();
  const baseRecord = {
    id: item.id,
    title: item.title,
    automatedStatus: item.automatedStatus || 'ready-for-human-review',
    scope: item.scope || 'rendered current browser state for manual Happy Path preflight',
    replacesManualSignoff: false,
  };
  const records = {};
  if (shouldCaptureReadiness) {
    const file = path.join(options.screenshotDir, `${item.id}-readiness.png`);
    const absolute = await captureScreenshot(client, file);
    const record = {
      ...baseRecord,
      artifact: absolute,
      replacesManualEvidence: false,
    };
    readinessCases.push(record);
    records.readiness = record;
  }
  if (shouldCaptureCandidateArtifact) {
    const file = path.join(options.artifactDir, `${item.id}.png`);
    const absolute = await captureCandidateScreenshot(client, file, item);
    const record = {
      ...baseRecord,
      artifact: absolute,
      candidateArtifact: true,
      candidateMarkerInjected: true,
      replacesManualEvidence: false,
      requiresHumanReadiness: true,
    };
    candidateArtifactCases.push(record);
    records.candidateArtifact = record;
  }
  return records;
}

async function runSmoke(options) {
  const browserPath = await resolveBrowserPath(options.browser);
  const server = options.url ? null : await startTempServer();
  const baseUrl = (options.url || server.base).replace(/\/+$/, '/') ;
  const origin = new URL(baseUrl).origin;
  const browser = await launchBrowser(browserPath, options.timeoutMs);
  const client = new CdpClient(await getPageWebSocket(browser.debugPort));
  const consoleErrors = [];
  const consoleWarnings = [];
  const runtimeExceptions = [];
  const failedRequests = [];
  const requests = new Map();
  const readinessCases = [];
  const candidateArtifactCases = [];

  try {
    await client.connect();
    client.on('Runtime.consoleAPICalled', event => {
      const item = {
        type: event.type || '',
        text: textFromConsoleArgs(event.args || []),
        url: event.stackTrace?.callFrames?.[0]?.url || '',
      };
      if (item.type === 'error') consoleErrors.push(item);
      else if (item.type === 'warning') consoleWarnings.push(item);
    });
    client.on('Runtime.exceptionThrown', event => {
      runtimeExceptions.push({
        text: event.exceptionDetails?.text || '',
        description: event.exceptionDetails?.exception?.description || '',
        url: event.exceptionDetails?.url || '',
      });
    });
    client.on('Network.requestWillBeSent', event => {
      requests.set(event.requestId, {
        url: event.request?.url || '',
        method: event.request?.method || '',
        type: event.type || '',
      });
    });
    client.on('Network.loadingFailed', event => {
      const req = requests.get(event.requestId) || {};
      const item = { requestId: event.requestId, url: req.url || '', type: req.type || '', failed: true, errorText: event.errorText || '' };
      failedRequests.push(item);
    });
    client.on('Network.responseReceived', event => {
      const status = Number(event.response?.status || 0);
      const url = event.response?.url || '';
      if (status >= 400 && isSameOriginUrl(url, origin)) {
        failedRequests.push({ requestId: event.requestId, url, status, failed: false });
      }
    });

    await client.send('Network.enable');
    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('Log.enable');
    await client.send('Network.setCacheDisabled', { cacheDisabled: true });
    await client.send('Network.clearBrowserCache');
    await client.send('Network.clearBrowserCookies');
    await client.send('Page.navigate', { url: baseUrl });
    await waitFor(client, `(() => ({
      ok: !!document.querySelector('#authView') && document.body.innerText.length > 50,
      text: document.body.innerText.slice(0, 100)
    }))()`, options.timeoutMs, 'initial auth screen');

    const account = await registerAccount(client, options.timeoutMs);
    const home = await reloadUntilLoggedIn(client, baseUrl, options.timeoutMs);
    await captureReadinessCase(client, options, readinessCases, candidateArtifactCases, {
      id: 'E2E-PP-HP-01',
      title: '新用户注册直接进首页（不绑定）',
      scope: 'registered a fresh account through the production API and rendered the logged-in home view before opening the starter ball',
    });

    const starter = await openStarterBall(client, options.timeoutMs);
    await reloadUntilLoggedIn(client, baseUrl, options.timeoutMs);
    await captureReadinessCase(client, options, readinessCases, candidateArtifactCases, {
      id: 'E2E-PP-HP-02',
      title: 'onboardingPrimary 开新手球',
      scope: 'opened starter ball through the production API and rendered the post-reward home view; animation timing still needs human review',
    });

    const viewResults = [];
    for (const [view, selector, text] of DEFAULT_VIEWS) {
      viewResults.push(await checkView(client, view, selector, text, options.timeoutMs));
      await sleep(250);
    }
    const battle = await runBattleApiSmoke(client, options.timeoutMs);
    const readinessViews = [
      ['E2E-PP-HP-03', '学习训练 10 题 → 升级', 'training', '#trainingView', '学习训练|学习地图|今日训练', 'training screen renders; 10-answer reward and level-up math still needs manual/API case review'],
      ['E2E-PP-HP-04', '答错题 → 错题本复习', 'wrongbook', '#wrongbookView', '错题本', 'wrongbook screen renders; wrong-answer creation and retry reward suppression still needs human workflow review'],
      ['E2E-PP-HP-05', '学习副本"语文书院"自动滚动 + 通关', 'dungeon', '#dungeonView', '学习副本', 'dungeon hub renders; auto-scroll and clear rewards still need human workflow review'],
      ['E2E-PP-HP-06', '野外初心草地 → PK 赢 → 捕捉', 'wild', '#wildView', '野外捕捉|星辉野外保护区|初心草地', 'wild page renders and battle API smoke ran; capture visual/reward feel still needs human review'],
      ['E2E-PP-HP-07', '古代遗迹 → 寻找已进化 → 失败 → 剩余次数', 'wild', '#wildView', '野外捕捉|星辉野外保护区|初心草地', 'wild page renders; ancient ruins failure/quota path still needs seeded manual review'],
      ['E2E-PP-HP-08', '失败 3 次 → 三按钮全锁', 'wild', '#wildView', '野外捕捉|星辉野外保护区|初心草地', 'wild page renders; three-failure lock path still needs seeded quota review'],
      ['E2E-PP-HP-09', '仓库切换 active → 学习用新 active', 'warehouse', '#warehouseView', '精灵仓库|伙伴仓库', 'warehouse renders active-pet controls; downstream training active-pet use still needs workflow review'],
      ['E2E-PP-HP-10', 'sidebar 改用户名 + 重名 409', 'home', '#homeView', 'TODAY ADVENTURE|今天和伙伴上岛|WELCOME ABOARD', 'home/sidebar renders profile entry; duplicate-name 409 still needs manual/API workflow review'],
      ['E2E-PP-HP-11', '图鉴 438 原创精灵 + 18 type 分组', 'pokedex', '#pokedexView', '图鉴', 'pokedex renders; asset count remains covered by npm run check'],
      ['E2E-PP-HP-12', '每日签到 + 连胜阶梯', 'daily', '#dailyView', '每日', 'daily task screen renders; sign-in and streak reward numbers still need human workflow review'],
      ['E2E-PP-HP-13', '周末双倍 banner', 'home', '#homeView', 'TODAY ADVENTURE|今天和伙伴上岛|WELCOME ABOARD', 'home reward/streak areas render; weekend date condition still needs controlled-time review'],
      ['E2E-PP-HP-14', 'view 切换保持 PC 布局', 'home', '#homeView', 'TODAY ADVENTURE|今天和伙伴上岛|WELCOME ABOARD', 'desktop viewport stayed at 1440px throughout browser smoke'],
    ];
    for (const [id, title, view, selector, expectedText, scope] of readinessViews) {
      await captureReadinessCase(client, options, readinessCases, candidateArtifactCases, { id, title, view, selector, expectedText, scope });
    }

    await logoutAccount(client, options.timeoutMs);
    await client.send('Page.navigate', { url: baseUrl });
    await waitFor(client, `(() => ({
      ok: !!document.querySelector('#authView') && !document.querySelector('#authView').classList.contains('hide'),
      text: document.body.innerText.slice(0, 100)
    }))()`, options.timeoutMs, 'auth screen after logout');
    await loginAccount(client, account, options.timeoutMs);
    await reloadUntilLoggedIn(client, baseUrl, options.timeoutMs);
    await captureReadinessCase(client, options, readinessCases, candidateArtifactCases, {
      id: 'E2E-PP-HP-15',
      title: '注销 → 重登 → state 恢复',
      scope: 'logged out through the production API, logged back in, and rendered the restored home session',
    });
    await sleep(500);

    const normalizedFailures = failedRequests
      .map(item => item.url ? item : { ...item, url: item.url || '(loadingFailed)' })
      .filter(item => !shouldIgnoreRequestFailure(item));
    const candidateArtifactValidation = options.manualE2eCandidateArtifacts
      ? await validateCandidateArtifacts(candidateArtifactCases, REQUIRED_MANUAL_E2E_HAPPY_PATHS)
      : null;
    const candidateArtifactsSatisfied = options.manualE2eCandidateArtifacts
      && candidateArtifactCases.length === REQUIRED_MANUAL_E2E_HAPPY_PATHS
      && candidateArtifactValidation?.ok === true;
    const accountEvidence = {
      ok: account.ok,
      phone: account.phone,
      username: account.username,
      userId: account.userId,
      passwordRedacted: true,
      csrfTokenRedacted: true,
    };
    const result = {
      ok: consoleErrors.length === 0
        && runtimeExceptions.length === 0
        && normalizedFailures.length === 0
        && viewResults.every(v => v.ok)
        && (!options.manualE2eReadiness || readinessCases.length === REQUIRED_MANUAL_E2E_HAPPY_PATHS)
        && (!options.manualE2eCandidateArtifacts || candidateArtifactsSatisfied),
      createdAt: new Date().toISOString(),
      baseUrl,
      browserPath,
      browserLaunch: {
        mode: browser.launchMode,
        debugPort: browser.debugPort,
        version: browser.version,
        failedAttempts: browser.attempts || [],
      },
      account: accountEvidence,
      starter,
      home,
      views: viewResults,
      battle,
      manualE2eReadiness: {
        enabled: options.manualE2eReadiness,
        screenshotDir: options.screenshotDir ? path.resolve(ROOT, options.screenshotDir) : null,
        caseCount: readinessCases.length,
        requiredHappyPaths: REQUIRED_MANUAL_E2E_HAPPY_PATHS,
        cases: readinessCases,
        readyForHumanRun: !options.manualE2eReadiness || readinessCases.length === REQUIRED_MANUAL_E2E_HAPPY_PATHS,
        replacesManualEvidence: false,
        formalEvidenceCommand: 'npm run prelaunch:manual-e2e-evidence -- --all-pass --animation-reviewed --rewards-reviewed --feel-reviewed --require-artifacts ...',
      },
      manualE2eCandidateArtifacts: {
        enabled: options.manualE2eCandidateArtifacts,
        artifactDir: options.artifactDir ? path.resolve(ROOT, options.artifactDir) : null,
        caseCount: candidateArtifactCases.length,
        requiredHappyPaths: REQUIRED_MANUAL_E2E_HAPPY_PATHS,
        cases: candidateArtifactCases,
        candidateArtifactsSatisfied,
        validation: candidateArtifactValidation,
        replacesManualEvidence: false,
        replacesManualSignoff: false,
        requiresHumanReadiness: true,
        launchReadinessFile: options.artifactDir ? path.resolve(ROOT, options.artifactDir, 'manual-e2e-launch-readiness.json') : null,
        formalEvidenceCommand: 'After human review fills manual-e2e-launch-readiness.json: npm run prelaunch:manual-e2e-evidence -- --all-pass --animation-reviewed --rewards-reviewed --feel-reviewed --require-artifacts ...',
      },
      consoleErrors,
      consoleWarnings: consoleWarnings.slice(0, 20),
      runtimeExceptions,
      failedRequests: normalizedFailures,
      notes: [
        'This smoke is automated evidence for core rendering and console health.',
        'Manual E2E readiness screenshots are preflight artifacts only.',
        'Manual E2E candidate artifacts include a temporary case marker to prevent duplicate screenshots.',
        'Manual E2E candidate artifacts can reduce screenshot labor, but still require human Happy Path review and launch readiness.',
        'It does not replace manual animation/reward/feel sign-off in docs/E2E_TEST_PLAN.md.',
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
      browser.child.kill('SIGTERM');
      await new Promise(resolve => browser.child.once('exit', resolve)).catch(() => {});
      await rm(browser.profileDir, { recursive: true, force: true });
    }
    if (server) {
      server.child.kill('SIGTERM');
      await new Promise(resolve => server.child.once('exit', resolve)).catch(() => {});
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
  const result = await runSmoke(options);
  if (options.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(`[${result.ok ? 'OK' : 'FAIL'}] browser smoke ${result.baseUrl}`);
    console.log(`  account=${result.account.username} starter=${result.starter?.starter?.name || '-'} views=${result.views.length}`);
    if (result.manualE2eReadiness?.enabled) {
      console.log(`  manualE2eReadiness=${result.manualE2eReadiness.caseCount}/${result.manualE2eReadiness.requiredHappyPaths} screenshots=${result.manualE2eReadiness.screenshotDir}`);
    }
    if (result.manualE2eCandidateArtifacts?.enabled) {
      console.log(`  manualE2eCandidateArtifacts=${result.manualE2eCandidateArtifacts.caseCount}/${result.manualE2eCandidateArtifacts.requiredHappyPaths} artifacts=${result.manualE2eCandidateArtifacts.artifactDir}`);
    }
    console.log(`  consoleErrors=${result.consoleErrors.length} runtimeExceptions=${result.runtimeExceptions.length} failedRequests=${result.failedRequests.length}`);
    for (const view of result.views) console.log(`  view:${view.view} ok ${view.sampleText.slice(0, 60).replace(/\s+/g, ' ')}`);
  }
  if (!result.ok) process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(err => {
    console.error('[prelaunch-browser-smoke] fatal:', err?.message || err);
    process.exit(1);
  });
}
