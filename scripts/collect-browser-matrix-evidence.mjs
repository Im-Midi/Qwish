#!/usr/bin/env node
import { constants as fsConstants } from 'node:fs';
import { execFile } from 'node:child_process';
import { access, mkdir, open, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

const REQUIRED_BROWSERS = ['chrome', 'firefox', 'edge'];
const MIN_BROWSER_SCREENSHOT_WIDTH = 640;
const MIN_BROWSER_SCREENSHOT_HEIGHT = 480;
const MAC_BROWSER_APPS = {
  chrome: '/Applications/Google Chrome.app',
  firefox: '/Applications/Firefox.app',
  edge: '/Applications/Microsoft Edge.app',
};

function usage() {
  return `Usage: node scripts/collect-browser-matrix-evidence.mjs [options]

Collects launch checklist #14 evidence for the Chrome / Firefox / Edge browser
matrix. This records manual or semi-automated sign-off in a structured JSON
shape that launch:gate can verify.

Options:
  --operator <name>              tester/operator name
  --url <url>                    tested environment URL
  --chrome <evidence>            Chrome version/device/result note
  --firefox <evidence>           Firefox version/device/result note
  --edge <evidence>              Edge version/device/result note
  --chrome-status <pass|fail>    default pass when --chrome is present
  --firefox-status <pass|fail>   default pass when --firefox is present
  --edge-status <pass|fail>      default pass when --edge is present
  --probe-installed              record installed browser paths/versions
  --require-installed            require installed browser probes to pass
  --screenshot-dir <dir>         directory containing chrome-home.png, firefox-home.png, edge-home.png
  --require-screenshots          require one screenshot file per browser
  --notes <text>                 free-form notes
  --operator-checklist <file>    write Markdown operator checklist
  --report <file>                write JSON evidence
  --json                         print JSON
  --help                         show this help

Example:
  npm run prelaunch:browser-matrix-evidence -- \\
    --operator "NG" \\
    --url https://qwish.example.com \\
    --chrome "Chrome 126 / MacBook Air / pass: home, shop, gacha, wild" \\
    --firefox "Firefox 127 / MacBook Air / pass: home, shop, gacha, wild" \\
    --edge "Edge 126 / MacBook Air / pass: home, shop, gacha, wild" \\
    --operator-checklist docs/prelaunch/browser-matrix-operator-checklist-2026-06-04.md \\
    --report docs/prelaunch/browser-matrix-evidence-2026-06-04.json \\
    --json`;
}

function parseArgs(argv) {
  const args = {
    operator: process.env.PET_PARADISE_BROWSER_MATRIX_OPERATOR || '',
    url: process.env.PET_PARADISE_BROWSER_MATRIX_URL || '',
    browsers: {
      chrome: { evidence: '', status: '' },
      firefox: { evidence: '', status: '' },
      edge: { evidence: '', status: '' },
    },
    notes: '',
    screenshotDir: '',
    requireScreenshots: false,
    operatorChecklist: '',
    probeInstalled: false,
    requireInstalled: false,
    report: '',
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--operator') args.operator = argv[++i];
    else if (arg === '--url') args.url = argv[++i];
    else if (arg === '--chrome') args.browsers.chrome.evidence = argv[++i];
    else if (arg === '--firefox') args.browsers.firefox.evidence = argv[++i];
    else if (arg === '--edge') args.browsers.edge.evidence = argv[++i];
    else if (arg === '--chrome-status') args.browsers.chrome.status = argv[++i];
    else if (arg === '--firefox-status') args.browsers.firefox.status = argv[++i];
    else if (arg === '--edge-status') args.browsers.edge.status = argv[++i];
    else if (arg === '--probe-installed') args.probeInstalled = true;
    else if (arg === '--require-installed') args.requireInstalled = true;
    else if (arg === '--screenshot-dir') args.screenshotDir = argv[++i];
    else if (arg === '--require-screenshots') args.requireScreenshots = true;
    else if (arg === '--notes') args.notes = argv[++i] || '';
    else if (arg === '--operator-checklist') args.operatorChecklist = argv[++i];
    else if (arg === '--report') args.report = argv[++i];
    else if (arg === '--json') args.json = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else throw new Error(`unknown argument: ${arg}`);
  }

  for (const key of ['operator', 'url', 'notes', 'screenshotDir', 'operatorChecklist', 'report']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  if (args.screenshotDir) args.screenshotDir = path.resolve(args.screenshotDir);
  if (args.operatorChecklist) args.operatorChecklist = path.resolve(args.operatorChecklist);
  if (args.report) args.report = path.resolve(args.report);
  for (const key of REQUIRED_BROWSERS) {
    const item = args.browsers[key];
    if (item.evidence && String(item.evidence).startsWith('-')) throw new Error(`--${key} requires a value`);
    if (item.status && String(item.status).startsWith('-')) throw new Error(`--${key}-status requires a value`);
  }
  return args;
}

function markdownTableCell(value) {
  return String(value ?? '')
    .replaceAll('\n', ' ')
    .replaceAll('|', '\\|')
    .trim() || '-';
}

function labelForBrowser(key) {
  return key === 'edge' ? 'Edge' : key === 'firefox' ? 'Firefox' : 'Chrome';
}

function dateLabelForChecklist(file) {
  const match = path.basename(file || '').match(/(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : new Date().toISOString().slice(0, 10);
}

function screenshotDirForDate(dateLabel) {
  return `docs/prelaunch/browser-matrix-screenshots-${dateLabel}`;
}

function browserChecklistMarkdown(args) {
  const dateLabel = dateLabelForChecklist(args.operatorChecklist);
  const screenshotDir = screenshotDirForDate(dateLabel);
  const operator = String(args.operator || 'NG').trim() || 'NG';
  const url = String(args.url || 'https://qwish.example.com').trim();
  const checklistPath = args.operatorChecklist || `docs/prelaunch/browser-matrix-operator-checklist-${dateLabel}.md`;
  const reportPath = args.report || `docs/prelaunch/browser-matrix-evidence-${dateLabel}.json`;
  const rows = REQUIRED_BROWSERS.map(key => {
    const appPath = MAC_BROWSER_APPS[key];
    const screenshot = `${screenshotDir}/${key}-home.png`;
    return `| ${markdownTableCell(labelForBrowser(key))} | ${markdownTableCell(appPath)} | ${markdownTableCell('home, wild, gacha, shop pass note with browser version')} | ${markdownTableCell(screenshot)} |`;
  }).join('\n');

  return `# Browser Matrix Operator Checklist (${dateLabel})

This checklist guides manual browser matrix evidence for launch checklist #14.
It is not launch evidence until \`npm run prelaunch:browser-matrix-evidence\`
writes JSON with \`checklist.satisfiedByThisEvidence=true\`.

## Run Metadata

- Operator: ${operator}
- URL: ${url}
- Screenshot directory: \`${screenshotDir}\`
- Evidence report: \`${reportPath}\`

## Required Browsers

| Browser | macOS app path | Required evidence string | Screenshot |
| --- | --- | --- | --- |
${rows}

## Operator Steps

1. Open the target URL in Chrome, Firefox, and Edge.
2. In each browser, exercise home, wild capture, gacha, and shop.
3. Capture at least one clear PNG screenshot per browser in the screenshot directory. Empty files, text placeholders, invalid PNG signatures, and screenshots below ${MIN_BROWSER_SCREENSHOT_WIDTH}x${MIN_BROWSER_SCREENSHOT_HEIGHT} are rejected.
4. Record the browser version, device, tested flows, and pass/fail result in the evidence command.
5. If Edge cannot open, reinstall Edge or clear quarantine/codesign issues with user or system permission, then record the exact remediation in \`--notes\`.
6. Do not mark Edge pass without a real page screenshot or explicit human sign-off from the operator.
7. Run the evidence command below and keep the Web launch gate NO-GO unless all three browsers pass.

## Evidence Command

\`\`\`bash
npm run prelaunch:browser-matrix-evidence -- \\
  --operator "${operator}" \\
  --url ${url} \\
  --chrome "Chrome VERSION / MacBook Air / pass: home, wild, gacha, shop; screenshot ${screenshotDir}/chrome-home.png" \\
  --firefox "Firefox VERSION / MacBook Air / pass: home, wild, gacha, shop; screenshot ${screenshotDir}/firefox-home.png" \\
  --edge "Edge VERSION / MacBook Air / pass: home, wild, gacha, shop; screenshot ${screenshotDir}/edge-home.png" \\
  --screenshot-dir ${screenshotDir} \\
  --require-screenshots \\
  --probe-installed \\
  --require-installed \\
  --operator-checklist ${checklistPath} \\
  --report ${reportPath} \\
  --json
\`\`\`
`;
}

async function writeOperatorChecklist(args) {
  if (!args.operatorChecklist) return null;
  const file = path.resolve(args.operatorChecklist);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, browserChecklistMarkdown({ ...args, operatorChecklist: file }));
  return file;
}

function validUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol);
  } catch {
    return false;
  }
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
  return new Promise((resolve, reject) => {
    execFile(command, args, options, (error, stdout, stderr) => {
      if (error) {
        error.stdout = stdout;
        error.stderr = stderr;
        reject(error);
      } else {
        resolve({ stdout, stderr });
      }
    });
  });
}

async function imageDimensions(file) {
  try {
    const { stdout } = await execFilePromise('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file], { timeout: 10000 });
    const width = Number(stdout.match(/pixelWidth:\s*([0-9.]+)/)?.[1] || 0);
    const height = Number(stdout.match(/pixelHeight:\s*([0-9.]+)/)?.[1] || 0);
    return { width, height, ok: width > 0 && height > 0 };
  } catch {
    return { width: 0, height: 0, ok: false };
  }
}

async function readFileHeader(file, byteLength = 16) {
  const handle = await open(file, 'r');
  try {
    const buffer = Buffer.alloc(byteLength);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

function hasPngSignature(header) {
  const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return header.length >= pngSignature.length && header.subarray(0, pngSignature.length).equals(pngSignature);
}

function browserScreenshotDimensionsOk(width, height) {
  return width >= MIN_BROWSER_SCREENSHOT_WIDTH && height >= MIN_BROWSER_SCREENSHOT_HEIGHT;
}

async function screenshotFileState(file) {
  try {
    const fileStat = await stat(file);
    if (!fileStat.isFile()) {
      return {
        exists: true,
        bytes: 0,
        validSignature: false,
        width: 0,
        height: 0,
        dimensionsOk: false,
        ok: false,
        error: 'screenshot path is not a file',
      };
    }
    const header = await readFileHeader(file);
    const validSignature = hasPngSignature(header);
    const dimensions = validSignature ? await imageDimensions(file) : { width: 0, height: 0, ok: false };
    const dimensionsOk = dimensions.ok && browserScreenshotDimensionsOk(dimensions.width, dimensions.height);
    const errors = [
      fileStat.size > 0 ? '' : 'screenshot file is empty',
      validSignature ? '' : 'invalid PNG signature',
      validSignature && !dimensions.ok ? 'PNG dimensions could not be read' : '',
      validSignature && dimensions.ok && !dimensionsOk
        ? `screenshot dimensions below ${MIN_BROWSER_SCREENSHOT_WIDTH}x${MIN_BROWSER_SCREENSHOT_HEIGHT}`
        : '',
    ].filter(Boolean);
    return {
      exists: true,
      bytes: fileStat.size,
      validSignature,
      width: dimensions.width,
      height: dimensions.height,
      dimensionsOk,
      ok: errors.length === 0,
      error: errors.length ? errors.join('; ') : null,
    };
  } catch (err) {
    if (err?.code === 'ENOENT') {
      return {
        exists: false,
        bytes: 0,
        validSignature: false,
        width: 0,
        height: 0,
        dimensionsOk: false,
        ok: false,
        error: null,
      };
    }
    return {
      exists: false,
      bytes: 0,
      validSignature: false,
      width: 0,
      height: 0,
      dimensionsOk: false,
      ok: false,
      error: err?.message || String(err),
    };
  }
}

async function macAppVersion(appPath) {
  const plist = path.join(appPath, 'Contents/Info.plist');
  try {
    const { stdout } = await execFilePromise('/usr/libexec/PlistBuddy', ['-c', 'Print:CFBundleShortVersionString', plist], { timeout: 10000 });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

async function probeInstalledBrowsers() {
  const entries = await Promise.all(REQUIRED_BROWSERS.map(async key => {
    const appPath = MAC_BROWSER_APPS[key];
    const installed = process.platform === 'darwin' && await pathExists(appPath);
    return [key, {
      key,
      label: key === 'edge' ? 'Edge' : key === 'firefox' ? 'Firefox' : 'Chrome',
      platform: process.platform,
      installed,
      path: installed ? appPath : null,
      version: installed ? await macAppVersion(appPath) : null,
    }];
  }));
  return Object.fromEntries(entries);
}

function screenshotPathFor(screenshotDir, key) {
  if (!screenshotDir) return null;
  return path.join(screenshotDir, `${key}-home.png`);
}

async function collectScreenshotState(screenshotDir) {
  if (!screenshotDir) return {};
  const entries = await Promise.all(REQUIRED_BROWSERS.map(async key => {
    const file = screenshotPathFor(screenshotDir, key);
    const state = await screenshotFileState(file);
    return [key, {
      key,
      expectedFile: file,
      exists: state.exists,
      bytes: state.bytes,
      validSignature: state.validSignature,
      width: state.width,
      height: state.height,
      dimensionsOk: state.dimensionsOk,
      ok: state.ok,
      error: state.error,
    }];
  }));
  return Object.fromEntries(entries);
}

function normalizeBrowser(key, item, probe = null, requireInstalled = false, screenshot = null, requireScreenshots = false) {
  const evidence = String(item.evidence || '').trim();
  const status = String(item.status || (evidence ? 'pass' : 'missing')).trim().toLowerCase();
  const validStatus = ['pass', 'fail', 'missing'].includes(status);
  const installedOk = !requireInstalled || probe?.installed === true;
  const screenshotOk = !requireScreenshots || screenshot?.ok === true;
  const ok = validStatus && status === 'pass' && evidence.length >= 8 && installedOk && screenshotOk;
  return {
    key,
    label: key === 'edge' ? 'Edge' : key === 'firefox' ? 'Firefox' : 'Chrome',
    ok,
    status: validStatus ? status : 'invalid',
    evidence: evidence || null,
    installed: probe?.installed ?? null,
    version: probe?.version || null,
    path: probe?.path || null,
    screenshot: screenshot || null,
    error: ok ? null : browserError(key, status, evidence, validStatus, probe, requireInstalled, screenshot, requireScreenshots),
  };
}

function browserError(key, status, evidence, validStatus, probe, requireInstalled, screenshot, requireScreenshots) {
  if (requireInstalled && probe?.installed !== true) return `${key} is not installed`;
  if (requireScreenshots && screenshot?.exists !== true) return `${key} screenshot is missing`;
  if (requireScreenshots && screenshot?.ok !== true) return `${key} screenshot is invalid${screenshot?.error ? `: ${screenshot.error}` : ''}`;
  if (!validStatus) return `${key} has invalid status ${status}`;
  if (!evidence) return `${key} evidence is missing`;
  if (evidence.length < 8) return `${key} evidence is too short`;
  if (status !== 'pass') return `${key} status is ${status}`;
  return `${key} is incomplete`;
}

export async function collectBrowserMatrixEvidence(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  if (args.operatorChecklist && !args.report) {
    const operatorChecklist = await writeOperatorChecklist(args);
    return {
      ok: true,
      mode: 'operator-checklist',
      createdAt: new Date().toISOString(),
      operatorChecklist,
      requiredBrowsers: REQUIRED_BROWSERS,
    };
  }

  const [probes, screenshots] = await Promise.all([
    args.probeInstalled || args.requireInstalled ? probeInstalledBrowsers() : {},
    args.screenshotDir || args.requireScreenshots ? collectScreenshotState(args.screenshotDir) : {},
  ]);
  const browsers = Object.fromEntries(REQUIRED_BROWSERS.map(key => [
    key,
    normalizeBrowser(key, args.browsers[key], probes[key] || null, args.requireInstalled, screenshots[key] || null, args.requireScreenshots),
  ]));
  const errors = [
    String(args.operator || '').trim().length < 2 ? 'missing --operator' : '',
    !validUrl(args.url) ? 'missing or invalid --url' : '',
    ...REQUIRED_BROWSERS.map(key => browsers[key].error || ''),
  ].filter(Boolean);
  const ok = errors.length === 0;
  const result = {
    ok,
    createdAt: new Date().toISOString(),
    checklist: {
      items: [14],
      satisfiedByThisEvidence: ok,
    },
    operator: String(args.operator || '').trim() || null,
    url: args.url || null,
    requiredBrowsers: REQUIRED_BROWSERS,
    browsers,
    probes,
    screenshots,
    screenshotDir: args.screenshotDir || null,
    requireScreenshots: args.requireScreenshots,
    screenshotsSatisfied: !args.requireScreenshots || REQUIRED_BROWSERS.every(key => screenshots[key]?.ok === true),
    probeInstalled: args.probeInstalled || args.requireInstalled,
    requireInstalled: args.requireInstalled,
    operatorChecklist: null,
    notes: args.notes || '',
    errors,
  };

  if (args.operatorChecklist) {
    result.operatorChecklist = await writeOperatorChecklist(args);
  }

  if (args.report) {
    const report = args.report;
    await mkdir(path.dirname(report), { recursive: true });
    await writeFile(report, `${JSON.stringify(result, null, 2)}\n`);
    result.report = report;
  }
  return result;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const result = await collectBrowserMatrixEvidence();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (result.mode === 'operator-checklist' && process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else if (result.mode === 'operator-checklist') {
      console.log(`[OK] browser matrix operator checklist written: ${result.operatorChecklist}`);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else if (result.ok) {
      console.log('[OK] browser matrix evidence: Chrome/Firefox/Edge passed');
    } else {
      console.error(`[NO-GO] browser matrix evidence incomplete: ${result.errors.join('; ')}`);
      if (result.report) console.error(`[OK] evidence written: ${result.report}`);
    }
    if (!result.ok) process.exitCode = 1;
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[browser-matrix-evidence] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
