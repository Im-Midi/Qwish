import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const requiredScreens = ['login', 'home', 'warehouse', 'wild', 'gacha', 'gacha-single', 'gacha-ten', 'shop', 'shop-membership', 'shop-coins', 'shop-starshop', 'profile'];
const requiredIpadScreens = ['home', 'gacha', 'shop'];
const requiredScreenshotFiles = [
  ...requiredScreens.map(screen => `ios-native-ui-${screen}.png`),
  ...requiredIpadScreens.map(screen => `ios-native-ui-ipad-${screen}.png`),
];
const realScreenshotFixture = path.join(root, 'test/fixtures/ios-app-store-screenshots/qwish-screenshot-1.png');

async function runScript(args) {
  const child = spawn(process.execPath, ['scripts/diagnose-ios-xcode-blocker.mjs', ...args], {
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

async function writeFixtureFiles(dir) {
  const xcodeApp = path.join(dir, 'Xcode.app');
  const developerDir = path.join(xcodeApp, 'Contents/Developer');
  const screenshotsDir = path.join(dir, 'screenshots');
  await mkdir(developerDir, { recursive: true });
  await mkdir(screenshotsDir, { recursive: true });
  const realScreenshot = await readFile(realScreenshotFixture);
  for (const screen of requiredScreens) {
    await writeFile(path.join(screenshotsDir, `ios-native-ui-${screen}.png`), realScreenshot);
  }
  for (const screen of requiredIpadScreens) {
    await writeFile(path.join(screenshotsDir, `ios-native-ui-ipad-${screen}.png`), realScreenshot);
  }
  const xcodeList = path.join(dir, 'xcode-list.json');
  await writeFile(xcodeList, JSON.stringify({
    project: {
      schemes: ['Qwish'],
      targets: ['Qwish'],
      configurations: ['Debug', 'Release'],
    },
  }));
  const simctlList = path.join(dir, 'simctl-list.json');
  await writeFile(simctlList, JSON.stringify({
    devices: {
      'com.apple.CoreSimulator.SimRuntime.iOS-18-0': [
        { name: 'iPhone 15', udid: 'SIM-1', isAvailable: true, state: 'Shutdown' },
        { name: 'iPad Pro 13-inch (M4)', udid: 'SIM-2', isAvailable: true, state: 'Shutdown' },
      ],
    },
  }));
  const nativeUiEvidence = path.join(dir, 'ios-native-ui-evidence.json');
  await writeFile(nativeUiEvidence, JSON.stringify({ ok: false, errors: [] }));
  return { xcodeApp, developerDir, screenshotsDir, xcodeList, simctlList, nativeUiEvidence };
}

test('iOS Xcode diagnostics reports ready when full Xcode fixtures and screenshots exist', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const releaseNotes = await readFile(path.join(root, 'docs/RELEASE_NOTES_v1.0.md'), 'utf8');
  const queueScript = await readFile(path.join(root, 'scripts/prepare-launch-unblock-queue.mjs'), 'utf8');

  assert.equal(pkg.scripts['ios:xcode-diagnostics'], 'node scripts/diagnose-ios-xcode-blocker.mjs');
  assert.match(runbook, /ios:xcode-diagnostics/);
  assert.match(releaseNotes, /ios:xcode-diagnostics/);
  assert.match(queueScript, /ios:xcode-diagnostics/);

  const help = await runScript(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /diagnose-ios-xcode-blocker\.mjs/);

  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-xcode-diagnostics-'));
  try {
    const fixture = await writeFixtureFiles(dir);
    const report = path.join(dir, 'ios-xcode-diagnostics.json');
    const result = await runScript([
      '--xcode-app', fixture.xcodeApp,
      '--developer-dir', fixture.developerDir,
      '--xcode-version', 'Xcode 26.0\nBuild version 17A5305f',
      '--xcode-list-json', fixture.xcodeList,
      '--simctl-list-json', fixture.simctlList,
      '--screenshots-dir', fixture.screenshotsDir,
      '--native-ui-evidence', fixture.nativeUiEvidence,
      '--report', report,
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, true);
    assert.equal(payload.status, 'pass');
    assert.equal(payload.xcode.appInstalled, true);
    assert.equal(payload.xcode.activeFullXcode, true);
    assert.equal(payload.xcode.versionState.meetsAppStoreMinimum, true);
    assert.equal(payload.xcode.versionState.minimumMajor, 26);
    assert.equal(payload.xcode.versionState.requiredSdk, 'iOS 26');
    assert.equal(payload.project.hasQwishScheme, true);
    assert.equal(payload.project.hasQwishTarget, true);
    assert.equal(payload.simulators.availableIphones.length, 1);
    assert.equal(payload.simulators.availableIpads.length, 1);
    assert.deepEqual(payload.screenshots.missing, []);
    assert.deepEqual(payload.screenshots.invalid, []);
    assert.equal(payload.screenshots.valid, requiredScreenshotFiles.length);
    assert.equal(payload.screenshots.total, requiredScreenshotFiles.length);
    assert.ok(payload.screenshots.items.every(item => item.validSignature === true));
    assert.ok(payload.screenshots.items.every(item => item.dimensionsOk === true));
    assert.match(payload.nextCommand.join('\n'), /ios:native-ui-evidence/);

    const saved = JSON.parse(await readFile(report, 'utf8'));
    assert.equal(saved.ok, true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS Xcode diagnostics stays blocked for Command Line Tools and missing screenshots', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-xcode-diagnostics-blocked-'));
  try {
    const fixture = await writeFixtureFiles(dir);
    const emptyScreenshots = path.join(dir, 'empty-screenshots');
    await mkdir(emptyScreenshots);
    const result = await runScript([
      '--xcode-app', fixture.xcodeApp,
      '--developer-dir', '/Library/Developer/CommandLineTools',
      '--xcode-version', 'xcode-select: active developer directory is Command Line Tools',
      '--xcode-list-json', fixture.xcodeList,
      '--simctl-list-json', fixture.simctlList,
      '--screenshots-dir', emptyScreenshots,
      '--native-ui-evidence', fixture.nativeUiEvidence,
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.status, 'blocked');
    assert.equal(payload.xcode.activeFullXcode, false);
    assert.deepEqual(payload.screenshots.missing, requiredScreenshotFiles);
    assert.equal(payload.screenshots.valid, 0);
    assert.match(payload.recommendations.join('\n'), /sudo xcode-select -s/);
    assert.match(payload.recommendations.join('\n'), /ios-native-ui-login\.png/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS Xcode diagnostics refuses placeholder text files with png names', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-xcode-diagnostics-placeholder-'));
  try {
    const fixture = await writeFixtureFiles(dir);
    for (const screen of requiredScreens) {
      await writeFile(path.join(fixture.screenshotsDir, `ios-native-ui-${screen}.png`), `placeholder ${screen}`);
    }
    for (const screen of requiredIpadScreens) {
      await writeFile(path.join(fixture.screenshotsDir, `ios-native-ui-ipad-${screen}.png`), `placeholder ipad ${screen}`);
    }
    const result = await runScript([
      '--xcode-app', fixture.xcodeApp,
      '--developer-dir', fixture.developerDir,
      '--xcode-version', 'Xcode 26.0\nBuild version 17A5305f',
      '--xcode-list-json', fixture.xcodeList,
      '--simctl-list-json', fixture.simctlList,
      '--screenshots-dir', fixture.screenshotsDir,
      '--native-ui-evidence', fixture.nativeUiEvidence,
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.status, 'blocked');
    assert.deepEqual(payload.screenshots.missing, []);
    assert.equal(payload.screenshots.valid, 0);
    assert.equal(payload.screenshots.invalid.length, requiredScreenshotFiles.length);
    assert.ok(payload.screenshots.items.every(item => item.validSignature === false));
    assert.match(payload.recommendations.join('\n'), /Replace invalid native UI screenshots/);
    assert.match(payload.recommendations.join('\n'), /invalid PNG signature/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS Xcode diagnostics rejects Xcode versions that App Store Connect no longer accepts', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-xcode-diagnostics-old-xcode-'));
  try {
    const fixture = await writeFixtureFiles(dir);
    const result = await runScript([
      '--xcode-app', fixture.xcodeApp,
      '--developer-dir', fixture.developerDir,
      '--xcode-version', 'Xcode 16.2\nBuild version 16C5032a',
      '--xcode-list-json', fixture.xcodeList,
      '--simctl-list-json', fixture.simctlList,
      '--screenshots-dir', fixture.screenshotsDir,
      '--native-ui-evidence', fixture.nativeUiEvidence,
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.xcode.versionState.major, 16);
    assert.equal(payload.xcode.versionState.meetsAppStoreMinimum, false);
    assert.match(payload.recommendations.join('\n'), /Xcode 26 or later/);
    assert.match(payload.recommendations.join('\n'), /April 28, 2026/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
