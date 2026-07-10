#!/usr/bin/env node
import { constants as fsConstants } from 'node:fs';
import { access, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { execFile, spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PRELAUNCH_DIR = path.join(ROOT, 'docs/prelaunch');
const DEFAULT_EDGE_APP = '/Applications/Microsoft Edge.app';
const DEFAULT_SCREENSHOT_DIR = 'docs/prelaunch/browser-matrix-screenshots-YYYY-MM-DD';

function usage() {
  return `Usage: node scripts/diagnose-edge-browser-blocker.mjs [options]

Collects diagnostics for the launch checklist #14 Edge blocker. This command
does not satisfy browser-matrix by itself; it helps the operator fix Edge and
capture the required edge-home.png screenshot.

Options:
  --app-path <dir>             Microsoft Edge.app path, default /Applications/Microsoft Edge.app
  --screenshot-dir <dir>       browser matrix screenshot directory
  --browser-matrix-evidence <file> latest browser matrix evidence, default latest docs/prelaunch/browser-matrix-evidence-*.json
  --url <url>                    target URL for launch probes, default http://127.0.0.1:5304/
  --probe-launch                 try Edge headless screenshot and CDP probes
  --probe-screencapture          try macOS screencapture availability probe without writing edge-home.png
  --timeout-ms <n>               launch probe timeout, default 15000
  --report <file>              write JSON diagnostics
  --skip-xattr                 skip xattr probe
  --skip-codesign              skip codesign probe
  --json                       print JSON
  --help                       show this help

Example:
  npm run prelaunch:edge-diagnostics -- \\
    --screenshot-dir docs/prelaunch/browser-matrix-screenshots-2026-06-05 \\
    --url http://127.0.0.1:5304/ \\
    --probe-launch \\
    --timeout-ms 6000 \\
    --report docs/prelaunch/edge-diagnostics-2026-06-05.json \\
    --json
`;
}

function parseArgs(argv) {
  const args = {
    appPath: DEFAULT_EDGE_APP,
    screenshotDir: DEFAULT_SCREENSHOT_DIR,
    browserMatrixEvidence: '',
    url: process.env.PET_PARADISE_EDGE_DIAGNOSTIC_URL || 'http://127.0.0.1:5304/',
    probeLaunch: false,
    probeScreencapture: false,
    timeoutMs: Number(process.env.PET_PARADISE_EDGE_DIAGNOSTIC_TIMEOUT_MS || 15000),
    report: '',
    skipXattr: false,
    skipCodesign: false,
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--app-path') args.appPath = argv[++i];
    else if (arg === '--screenshot-dir') args.screenshotDir = argv[++i];
    else if (arg === '--browser-matrix-evidence') args.browserMatrixEvidence = argv[++i];
    else if (arg === '--url') args.url = argv[++i];
    else if (arg === '--probe-launch') args.probeLaunch = true;
    else if (arg === '--probe-screencapture') args.probeScreencapture = true;
    else if (arg === '--timeout-ms') args.timeoutMs = Number(argv[++i]);
    else if (arg === '--report') args.report = argv[++i];
    else if (arg === '--skip-xattr') args.skipXattr = true;
    else if (arg === '--skip-codesign') args.skipCodesign = true;
    else if (arg === '--json') args.json = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  for (const key of ['appPath', 'screenshotDir', 'browserMatrixEvidence', 'url', 'report']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  if (!Number.isFinite(args.timeoutMs) || args.timeoutMs <= 0) args.timeoutMs = 15000;
  args.timeoutMs = Math.floor(args.timeoutMs);
  args.appPath = path.resolve(ROOT, args.appPath);
  args.screenshotDir = path.resolve(ROOT, args.screenshotDir);
  if (args.browserMatrixEvidence) args.browserMatrixEvidence = path.resolve(ROOT, args.browserMatrixEvidence);
  if (args.report) args.report = path.resolve(ROOT, args.report);
  return args;
}

async function pathExists(file) {
  try {
    await access(file, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function execFilePromise(command, args, options = {}) {
  return new Promise(resolve => {
    execFile(command, args, options, (error, stdout, stderr) => {
      resolve({
        ok: !error,
        code: error?.code ?? 0,
        stdout: String(stdout || ''),
        stderr: String(stderr || ''),
        error: error?.message || null,
      });
    });
  });
}

async function fileSize(file) {
  try {
    const s = await stat(file);
    return s.size;
  } catch {
    return 0;
  }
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

async function probeTargetUrl(url, timeoutMs) {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.min(timeoutMs, 5000));
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'user-agent': 'pet-paradise-edge-diagnostics/1.0' },
    });
    const contentType = res.headers.get('content-type') || '';
    await res.arrayBuffer();
    return {
      ok: res.ok,
      url,
      status: res.status,
      statusText: res.statusText,
      contentType,
      durationMs: Date.now() - started,
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      url,
      status: null,
      statusText: '',
      contentType: '',
      durationMs: Date.now() - started,
      error: err?.name === 'AbortError' ? `target URL timed out after ${Math.min(timeoutMs, 5000)}ms` : err?.message || String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function probeCdpLaunch(executable, url, timeoutMs) {
  const port = await findFreePort();
  const profileDir = await mkdtemp(path.join(tmpdir(), 'pet-edge-cdp-'));
  const args = [
    '--remote-debugging-address=127.0.0.1',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--window-size=1440,1000',
    url,
  ];
  const child = spawn(executable, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', d => { stdout += d; });
  child.stderr.on('data', d => { stderr += d; });
  let exposed = false;
  let version = null;
  const started = Date.now();
  try {
    while (Date.now() - started < timeoutMs) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/json/version`);
        if (res.ok) {
          exposed = true;
          version = await res.json();
          break;
        }
      } catch {}
      if (child.exitCode !== null) break;
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise(resolve => child.once('exit', resolve));
      try { child.kill('SIGTERM'); } catch {}
      await exited.catch(() => {});
    }
    await rm(profileDir, { recursive: true, force: true });
  }
  return {
    ok: exposed,
    port,
    exposed,
    timedOut: !exposed && Date.now() - started >= timeoutMs,
    exitCode: child.exitCode,
    signalCode: child.signalCode,
    version,
    stdoutTail: stdout.slice(-2000),
    stderrTail: stderr.slice(-2000),
  };
}

async function probeHeadlessScreenshot(executable, url, screenshotFile, timeoutMs) {
  const profileDir = await mkdtemp(path.join(tmpdir(), 'pet-edge-headless-'));
  await mkdir(path.dirname(screenshotFile), { recursive: true });
  const result = await execFilePromise(executable, [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    `--user-data-dir=${profileDir}`,
    '--window-size=1440,1000',
    `--screenshot=${screenshotFile}`,
    url,
  ], { timeout: timeoutMs });
  const bytes = await fileSize(screenshotFile);
  await rm(profileDir, { recursive: true, force: true });
  return {
    ok: result.ok && bytes > 0,
    wroteScreenshot: bytes > 0,
    screenshotFile,
    bytes,
    exitCode: result.code,
    error: result.error,
    stdoutTail: result.stdout.slice(-2000),
    stderrTail: result.stderr.slice(-2000),
  };
}

async function runLaunchProbes({ probeLaunch, executableExists, executable, url, screenshotFile, timeoutMs }) {
  if (!probeLaunch || !executableExists) return { enabled: false };
  const headlessScreenshot = await probeHeadlessScreenshot(executable, url, screenshotFile, timeoutMs);
  const cdp = await probeCdpLaunch(executable, url, timeoutMs);
  return {
    enabled: true,
    url,
    timeoutMs,
    headlessScreenshot,
    cdp,
  };
}

async function probeScreencaptureAvailability({ enabled, screenshotDir, timeoutMs }) {
  if (!enabled || process.platform !== 'darwin') {
    return {
      enabled: Boolean(enabled),
      skipped: true,
      reason: enabled ? `unsupported platform: ${process.platform}` : 'not requested',
    };
  }
  await mkdir(screenshotDir, { recursive: true });
  const probeFile = path.join(screenshotDir, 'edge-screencapture-probe.png');
  const result = await execFilePromise('screencapture', ['-x', probeFile], { timeout: Math.min(timeoutMs, 10000) });
  const bytes = await fileSize(probeFile);
  await rm(probeFile, { force: true });
  return {
    enabled: true,
    skipped: false,
    ok: result.ok && bytes > 0,
    probeFile,
    bytes,
    stdoutTail: result.stdout.slice(-2000),
    stderrTail: result.stderr.slice(-2000),
    error: result.error || (bytes > 0 ? null : 'screencapture did not create a readable image'),
    note: 'This probe checks capture availability only. It does not create browser-matrix edge-home.png or satisfy launch evidence.',
  };
}

async function latestEvidence(prefix) {
  if (!(await pathExists(PRELAUNCH_DIR))) return '';
  const entries = await readdir(PRELAUNCH_DIR);
  const matches = entries
    .filter(name => name.startsWith(prefix) && name.endsWith('.json'))
    .sort();
  return matches.length ? path.join(PRELAUNCH_DIR, matches[matches.length - 1]) : '';
}

async function readJson(file) {
  if (!file || !(await pathExists(file))) return null;
  return JSON.parse(await readFile(file, 'utf8'));
}

async function plistVersion(appPath) {
  const plist = path.join(appPath, 'Contents/Info.plist');
  if (!(await pathExists(plist))) return null;
  const result = await execFilePromise('/usr/libexec/PlistBuddy', ['-c', 'Print:CFBundleShortVersionString', plist], { timeout: 10000 });
  if (result.ok && result.stdout.trim()) return result.stdout.trim();
  try {
    const xml = await readFile(plist, 'utf8');
    return xml.match(/<key>\s*CFBundleShortVersionString\s*<\/key>\s*<string>\s*([^<]+?)\s*<\/string>/i)?.[1]?.trim() || null;
  } catch {
    return null;
  }
}

function rel(file) {
  return file ? path.relative(ROOT, file) : null;
}

function firstNonEmpty(...values) {
  return values.find(value => typeof value === 'string' && value.trim()) || '';
}

function recommendationLines({ installed, executableExists, screenshotExists, screenshotFile, xattr, codesign, matrixEdge, launchProbes, screencapture, targetUrl }) {
  const lines = [];
  const screenshotPath = rel(screenshotFile) || 'docs/prelaunch/browser-matrix-screenshots-YYYY-MM-DD/edge-home.png';
  if (!installed) {
    lines.push('Install Microsoft Edge from the official Microsoft installer, then rerun this diagnostic.');
  }
  if (installed && !executableExists) {
    lines.push('Reinstall Microsoft Edge; the app bundle exists but the executable is missing.');
  }
  if (xattr?.hasQuarantine) {
    lines.push('If the operator approves, clear quarantine on Microsoft Edge: xattr -dr com.apple.quarantine "/Applications/Microsoft Edge.app"');
  }
  if (codesign && codesign.ok === false) {
    lines.push('Reinstall Microsoft Edge or repair the application signature; codesign verification failed.');
  }
  if (!screenshotExists && targetUrl?.ok === false) {
    lines.push(`Target URL did not return 2xx before Edge launch probes: ${targetUrl.error || targetUrl.status || 'unknown error'}.`);
  }
  if (!screenshotExists) {
    lines.push(`Open the target URL in Edge and save ${screenshotPath}.`);
  }
  if (launchProbes?.enabled && launchProbes.headlessScreenshot?.ok === false) {
    lines.push('Edge headless screenshot probe failed; use GUI/manual Edge capture or reinstall Edge if GUI also fails.');
  }
  if (launchProbes?.enabled && launchProbes.cdp?.ok === false) {
    lines.push('Edge CDP probe did not expose /json/version; do not mark browser matrix pass without a manual Edge screenshot.');
  }
  if (screencapture?.enabled && screencapture.ok === false) {
    lines.push('macOS screencapture probe failed in this environment; a human operator must save edge-home.png from Edge manually.');
  }
  if (screencapture?.enabled && screencapture.ok === true) {
    lines.push('macOS screencapture is available, but edge-home.png still requires a reviewed Edge page screenshot before browser matrix can pass.');
  }
  if (matrixEdge?.error) {
    lines.push(`Current browser matrix Edge error: ${matrixEdge.error}`);
  }
  lines.push('After fixing Edge and saving edge-home.png, rerun prelaunch:browser-matrix-evidence with --require-screenshots.');
  return [...new Set(lines)];
}

function dateLabelFromPath(file) {
  const match = path.basename(file || '').match(/(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : 'YYYY-MM-DD';
}

function commandQuote(value) {
  const text = String(value ?? '');
  return `"${text.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
}

function browserMatrixReportFor({ browserMatrixEvidence, screenshotDir }) {
  if (browserMatrixEvidence) return rel(browserMatrixEvidence);
  const dateLabel = dateLabelFromPath(screenshotDir);
  return `docs/prelaunch/browser-matrix-evidence-${dateLabel}.json`;
}

function browserMatrixChecklistFor(screenshotDir) {
  const dateLabel = dateLabelFromPath(screenshotDir);
  return `docs/prelaunch/browser-matrix-operator-checklist-${dateLabel}.md`;
}

function buildNextBrowserMatrixCommand({ url, screenshotDir, browserMatrixEvidence, edgeVersion }) {
  const screenshotDirRel = rel(screenshotDir) || screenshotDir;
  const reportRel = browserMatrixReportFor({ browserMatrixEvidence, screenshotDir });
  const checklistRel = browserMatrixChecklistFor(screenshotDir);
  const chromeShot = `${screenshotDirRel}/chrome-home.png`;
  const firefoxShot = `${screenshotDirRel}/firefox-home.png`;
  const edgeShot = `${screenshotDirRel}/edge-home.png`;
  const edgeLabel = edgeVersion ? `Edge ${edgeVersion}` : 'Edge VERSION';
  return [
    'npm run prelaunch:browser-matrix-evidence -- \\',
    '  --operator "NG" \\',
    `  --url ${commandQuote(url)} \\`,
    `  --chrome ${commandQuote(`Chrome VERSION / pass: screenshot ${chromeShot}`)} \\`,
    `  --firefox ${commandQuote(`Firefox VERSION / pass: screenshot ${firefoxShot}`)} \\`,
    `  --edge ${commandQuote(`${edgeLabel} / pass: screenshot ${edgeShot}`)} \\`,
    `  --screenshot-dir ${commandQuote(screenshotDirRel)} \\`,
    '  --require-screenshots \\',
    '  --probe-installed \\',
    '  --require-installed \\',
    `  --operator-checklist ${commandQuote(checklistRel)} \\`,
    `  --report ${commandQuote(reportRel)} \\`,
    '  --json',
  ];
}

export async function diagnoseEdgeBrowserBlocker(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  const browserMatrixEvidence = args.browserMatrixEvidence || await latestEvidence('browser-matrix-evidence-');
  const browserMatrixPayload = await readJson(browserMatrixEvidence);
  const matrixEdge = browserMatrixPayload?.browsers?.edge || null;
  const screenshotFile = path.join(args.screenshotDir, 'edge-home.png');
  const executable = path.join(args.appPath, 'Contents/MacOS/Microsoft Edge');
  const installed = await pathExists(args.appPath);
  const executableExists = await pathExists(executable);
  const screenshotExists = await pathExists(screenshotFile);
  const version = installed ? await plistVersion(args.appPath) : null;
  const targetUrl = await probeTargetUrl(args.url, args.timeoutMs);

  const xattrRaw = args.skipXattr || !installed
    ? { skipped: true }
    : await execFilePromise('xattr', ['-l', args.appPath], { timeout: 10000 });
  const xattr = {
    skipped: xattrRaw.skipped === true,
    ok: xattrRaw.skipped === true ? null : xattrRaw.ok,
    hasQuarantine: xattrRaw.skipped === true ? false : /com\.apple\.quarantine/.test(firstNonEmpty(xattrRaw.stdout, xattrRaw.stderr)),
    stdoutTail: xattrRaw.stdout ? xattrRaw.stdout.slice(-2000) : '',
    stderrTail: xattrRaw.stderr ? xattrRaw.stderr.slice(-2000) : '',
    error: xattrRaw.error || null,
  };

  const codesignRaw = args.skipCodesign || !installed
    ? { skipped: true }
    : await execFilePromise('codesign', ['--verify', '--deep', '--strict', '--verbose=2', args.appPath], { timeout: 20000 });
  const codesign = {
    skipped: codesignRaw.skipped === true,
    ok: codesignRaw.skipped === true ? null : codesignRaw.ok,
    stdoutTail: codesignRaw.stdout ? codesignRaw.stdout.slice(-2000) : '',
    stderrTail: codesignRaw.stderr ? codesignRaw.stderr.slice(-2000) : '',
    error: codesignRaw.error || null,
  };

  const launchProbes = await runLaunchProbes({
    probeLaunch: args.probeLaunch,
    executableExists,
    executable,
    url: args.url,
    screenshotFile,
    timeoutMs: args.timeoutMs,
  });
  const screencapture = await probeScreencaptureAvailability({
    enabled: args.probeScreencapture,
    screenshotDir: args.screenshotDir,
    timeoutMs: args.timeoutMs,
  });
  const screenshotExistsAfterProbe = await pathExists(screenshotFile);

  const launchProbeReady = launchProbes?.enabled === false
    || (launchProbes?.headlessScreenshot?.ok === true && launchProbes?.cdp?.ok === true);
  const launchReady = installed
    && executableExists
    && screenshotExistsAfterProbe
    && launchProbeReady;
  const recommendations = recommendationLines({ installed, executableExists, screenshotExists: screenshotExistsAfterProbe, screenshotFile, xattr, codesign, matrixEdge, launchProbes, screencapture, targetUrl });
  const result = {
    ok: launchReady,
    status: launchReady ? 'pass' : 'blocked',
    checkedAt: new Date().toISOString(),
    app: {
      path: args.appPath,
      installed,
      executable,
      executableExists,
      version,
    },
    screenshot: {
      directory: args.screenshotDir,
      expectedFile: screenshotFile,
      exists: screenshotExistsAfterProbe,
    },
    browserMatrixEvidence: browserMatrixEvidence || null,
    browserMatrixEdge: matrixEdge,
    targetUrl,
    xattr,
    codesign,
    launchProbes,
    screencapture,
    recommendations,
    nextCommand: buildNextBrowserMatrixCommand({
      url: args.url,
      screenshotDir: args.screenshotDir,
      browserMatrixEvidence,
      edgeVersion: version,
    }),
  };

  if (args.report) {
    await mkdir(path.dirname(args.report), { recursive: true });
    await writeFile(args.report, `${JSON.stringify(result, null, 2)}\n`);
    result.report = args.report;
  }
  return result;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const result = await diagnoseEdgeBrowserBlocker();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else if (result.ok) {
      console.log(`[OK] Edge browser diagnostics: screenshot exists at ${result.screenshot.expectedFile}`);
    } else {
      console.error(`[NO-GO] Edge browser blocker remains: ${result.recommendations.join('; ')}`);
      if (result.report) console.error(`[OK] report: ${result.report}`);
    }
    if (!result.ok) process.exitCode = 1;
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[edge-diagnostics] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
