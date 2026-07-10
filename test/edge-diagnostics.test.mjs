import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

async function runScript(args) {
  const child = spawn(process.execPath, ['scripts/diagnose-edge-browser-blocker.mjs', ...args], {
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

async function createFakeEdgeApp(dir) {
  const appPath = path.join(dir, 'Microsoft Edge.app');
  const contents = path.join(appPath, 'Contents');
  const macos = path.join(contents, 'MacOS');
  await mkdir(macos, { recursive: true });
  await writeFile(path.join(macos, 'Microsoft Edge'), '#!/bin/sh\nexit 0\n');
  await writeFile(path.join(contents, 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleShortVersionString</key>
  <string>148.0.3967.96</string>
</dict>
</plist>
`);
  return appPath;
}

test('edge diagnostics records app, screenshot, and next browser matrix command', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const releaseNotes = await readFile(path.join(root, 'docs/RELEASE_NOTES_v1.0.md'), 'utf8');
  assert.equal(pkg.scripts['prelaunch:edge-diagnostics'], 'node scripts/diagnose-edge-browser-blocker.mjs');
  assert.match(runbook, /prelaunch:edge-diagnostics/);
  assert.match(releaseNotes, /prelaunch:edge-diagnostics/);
  assert.match(runbook, /--probe-launch/);
  assert.match(releaseNotes, /--probe-launch/);

  const help = await runScript(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /diagnose-edge-browser-blocker\.mjs/);
  assert.match(help.stdout, /--probe-launch/);
  assert.match(help.stdout, /--probe-screencapture/);

  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-edge-diagnostics-'));
  try {
    const appPath = await createFakeEdgeApp(dir);
    const screenshotDir = path.join(dir, 'screenshots');
    const evidence = path.join(dir, 'browser-matrix-evidence.json');
    const report = path.join(dir, 'edge-diagnostics.json');
    await mkdir(screenshotDir, { recursive: true });
    await writeFile(path.join(screenshotDir, 'edge-home.png'), 'screenshot placeholder');
    await writeFile(evidence, `${JSON.stringify({
      browsers: {
        edge: {
          ok: false,
          error: 'edge screenshot is missing',
        },
      },
    }, null, 2)}\n`);

    const result = await runScript([
      '--app-path', appPath,
      '--screenshot-dir', screenshotDir,
      '--browser-matrix-evidence', evidence,
      '--url', 'data:text/plain,edge-target-ok',
      '--report', report,
      '--skip-xattr',
      '--skip-codesign',
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, true);
    assert.equal(payload.app.installed, true);
    assert.equal(payload.app.executableExists, true);
    assert.equal(payload.screenshot.exists, true);
    assert.equal(payload.app.version, '148.0.3967.96');
    assert.equal(payload.targetUrl.ok, true);
    assert.equal(payload.targetUrl.status, 200);
    assert.equal(payload.launchProbes.enabled, false);
    assert.equal(payload.screencapture.enabled, false);
    assert.equal(payload.screencapture.skipped, true);
    assert.match(payload.nextCommand.join('\n'), /prelaunch:browser-matrix-evidence/);
    assert.match(payload.nextCommand.join('\n'), /data:text\/plain,edge-target-ok/);
    assert.match(payload.nextCommand.join('\n'), /browser-matrix-evidence\.json/);
    assert.match(payload.nextCommand.join('\n'), /edge-home\.png/);
    assert.doesNotMatch(payload.nextCommand.join('\n'), /qwish\.example\.com/);

    const saved = JSON.parse(await readFile(report, 'utf8'));
    assert.equal(saved.ok, true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('edge diagnostics stays blocked when edge-home screenshot is missing', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-edge-diagnostics-missing-'));
  try {
    const appPath = await createFakeEdgeApp(dir);
    const screenshotDir = path.join(dir, 'screenshots');
    await mkdir(screenshotDir, { recursive: true });
    const result = await runScript([
      '--app-path', appPath,
      '--screenshot-dir', screenshotDir,
      '--url', 'http://127.0.0.1:9/',
      '--probe-screencapture',
      '--skip-xattr',
      '--skip-codesign',
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.status, 'blocked');
    assert.equal(payload.screenshot.exists, false);
    assert.equal(payload.targetUrl.ok, false);
    assert.equal(payload.screencapture.enabled, true);
    if (payload.screencapture.skipped === false) {
      assert.equal(typeof payload.screencapture.ok, 'boolean');
      assert.match(payload.screencapture.note, /does not create browser-matrix edge-home\.png/);
    }
    assert.match(payload.recommendations.join('\n'), /edge-home\.png/);
    assert.match(payload.recommendations.join('\n'), /screenshots\/edge-home\.png/);
    assert.match(payload.recommendations.join('\n'), /Target URL did not return 2xx/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
