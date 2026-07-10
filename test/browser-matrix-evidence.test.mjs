import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const browserScreenshotFixture = path.join(
  root,
  'docs/prelaunch/browser-matrix-screenshots-2026-06-05/chrome-home.png',
);

async function runScript(args) {
  const child = spawn(process.execPath, ['scripts/collect-browser-matrix-evidence.mjs', ...args], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', d => { stdout += d; });
  child.stderr.on('data', d => { stderr += d; });
  const code = await new Promise(resolve => child.once('exit', resolve));
  return { code, stdout, stderr };
}

test('browser matrix evidence records Chrome Firefox and Edge pass results', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const checklist = await readFile(path.join(root, 'docs/LAUNCH_CHECKLIST.md'), 'utf8');
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const launchGate = await readFile(path.join(root, 'scripts/launch-gate.mjs'), 'utf8');
  assert.equal(pkg.scripts['prelaunch:browser-matrix-evidence'], 'node scripts/collect-browser-matrix-evidence.mjs');
  assert.match(checklist, /browser-matrix-evidence-2026-06-05\.json/);
  assert.match(checklist, /edge-home\.png/);
  assert.match(runbook, /prelaunch:browser-matrix-evidence/);
  assert.match(runbook, /probe-installed/);
  assert.match(launchGate, /payload\.checklist\?\.satisfiedByThisEvidence === true/);

  const help = await runScript(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /collect-browser-matrix-evidence\.mjs/);
  assert.match(help.stdout, /operator-checklist/);

  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-browser-matrix-'));
  const report = path.join(dir, 'browser-matrix-evidence.json');
  const operatorChecklist = path.join(dir, 'browser-matrix-operator-checklist-2026-06-05.md');
  const screenshotDir = path.join(dir, 'browser-matrix-screenshots-2026-06-05');
  try {
    await mkdir(screenshotDir, { recursive: true });
    const screenshotFixture = await readFile(browserScreenshotFixture);
    await Promise.all(['chrome', 'firefox', 'edge'].map(key => (
      writeFile(path.join(screenshotDir, `${key}-home.png`), screenshotFixture)
    )));

    const checklistResult = await runScript([
      '--operator-checklist', operatorChecklist,
      '--json',
    ]);
    assert.equal(checklistResult.code, 0, checklistResult.stderr);
    const checklistPayload = JSON.parse(checklistResult.stdout);
    assert.equal(checklistPayload.ok, true);
    assert.equal(checklistPayload.mode, 'operator-checklist');
    assert.equal(checklistPayload.operatorChecklist, operatorChecklist);
    assert.deepEqual(checklistPayload.requiredBrowsers, ['chrome', 'firefox', 'edge']);

    const checklistText = await readFile(operatorChecklist, 'utf8');
    assert.match(checklistText, /Browser Matrix Operator Checklist \(2026-06-05\)/);
    assert.match(checklistText, /Chrome/);
    assert.match(checklistText, /Firefox/);
    assert.match(checklistText, /Edge/);
    assert.match(checklistText, /edge-home\.png/);
    assert.match(checklistText, /prelaunch:browser-matrix-evidence/);
    assert.match(checklistText, /Do not mark Edge pass/);
    assert.match(checklistText, /require-screenshots/);
    assert.match(checklistText, /invalid PNG signatures/);
    assert.match(checklistText, /below 640x480/);

    const result = await runScript([
      '--operator', 'NG',
      '--url', 'https://qwish.example.com',
      '--chrome', `Chrome 126 / MacBook Air / pass: home wild gacha shop; screenshot ${path.join(screenshotDir, 'chrome-home.png')}`,
      '--firefox', `Firefox 127 / MacBook Air / pass: home wild gacha shop; screenshot ${path.join(screenshotDir, 'firefox-home.png')}`,
      '--edge', `Edge 126 / MacBook Air / pass: home wild gacha shop; screenshot ${path.join(screenshotDir, 'edge-home.png')}`,
      '--screenshot-dir', screenshotDir,
      '--require-screenshots',
      '--operator-checklist', operatorChecklist,
      '--report', report,
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, true);
    assert.equal(payload.checklist.satisfiedByThisEvidence, true);
    assert.equal(payload.browsers.chrome.ok, true);
    assert.equal(payload.browsers.firefox.ok, true);
    assert.equal(payload.browsers.edge.ok, true);
    assert.equal(payload.screenshotsSatisfied, true);
    assert.equal(payload.requireScreenshots, true);
    assert.equal(payload.browsers.edge.screenshot.exists, true);
    assert.equal(payload.browsers.edge.screenshot.validSignature, true);
    assert.equal(payload.browsers.edge.screenshot.dimensionsOk, true);
    assert.equal(payload.browsers.edge.screenshot.width, 1440);
    assert.equal(payload.browsers.edge.screenshot.height, 1000);
    assert.equal(payload.operatorChecklist, operatorChecklist);

    const saved = JSON.parse(await readFile(report, 'utf8'));
    assert.equal(saved.ok, true);
    assert.equal(saved.screenshotsSatisfied, true);
    assert.equal(saved.requiredBrowsers.length, 3);
    assert.equal(saved.operatorChecklist, operatorChecklist);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('browser matrix evidence refuses placeholder screenshots without PNG signatures', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-browser-matrix-placeholder-shot-'));
  const screenshotDir = path.join(dir, 'browser-matrix-screenshots-2026-06-05');
  try {
    await mkdir(screenshotDir, { recursive: true });
    await Promise.all(['chrome', 'firefox', 'edge'].map(key => (
      writeFile(path.join(screenshotDir, `${key}-home.png`), `placeholder ${key}`)
    )));

    const result = await runScript([
      '--operator', 'NG',
      '--url', 'https://qwish.example.com',
      '--chrome', 'Chrome 126 / MacBook Air / pass',
      '--firefox', 'Firefox 127 / MacBook Air / pass',
      '--edge', 'Edge 126 / MacBook Air / pass',
      '--screenshot-dir', screenshotDir,
      '--require-screenshots',
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.screenshotsSatisfied, false);
    assert.equal(payload.screenshots.chrome.exists, true);
    assert.equal(payload.screenshots.chrome.validSignature, false);
    assert.match(payload.screenshots.chrome.error, /invalid PNG signature/);
    assert.match(payload.errors.join('\n'), /chrome screenshot is invalid/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('browser matrix evidence refuses required screenshots when files are missing', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-browser-matrix-missing-shot-'));
  try {
    const result = await runScript([
      '--operator', 'NG',
      '--url', 'https://qwish.example.com',
      '--chrome', 'Chrome 126 / MacBook Air / pass',
      '--firefox', 'Firefox 127 / MacBook Air / pass',
      '--edge', 'Edge 126 / MacBook Air / pass',
      '--screenshot-dir', dir,
      '--require-screenshots',
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.screenshotsSatisfied, false);
    assert.equal(payload.browsers.chrome.ok, false);
    assert.match(payload.errors.join('\n'), /screenshot is missing/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('browser matrix evidence refuses missing Firefox evidence', async () => {
  const result = await runScript([
    '--operator', 'NG',
    '--url', 'https://qwish.example.com',
    '--chrome', 'Chrome 126 / MacBook Air / pass',
    '--edge', 'Edge 126 / MacBook Air / pass',
    '--probe-installed',
    '--json',
  ]);
  assert.notEqual(result.code, 0);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.ok, false);
  assert.equal(payload.browsers.chrome.ok, true);
  assert.equal(payload.browsers.firefox.ok, false);
  assert.equal(payload.browsers.edge.ok, true);
  assert.equal(payload.probeInstalled, true);
  assert.deepEqual(Object.keys(payload.probes).sort(), ['chrome', 'edge', 'firefox']);
  assert.equal(payload.checklist.satisfiedByThisEvidence, false);
  assert.match(payload.errors.join('\n'), /firefox/i);
});
