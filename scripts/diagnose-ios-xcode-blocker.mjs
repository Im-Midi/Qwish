#!/usr/bin/env node
import { constants as fsConstants } from 'node:fs';
import { access, mkdir, open, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PRELAUNCH_DIR = path.join(ROOT, 'docs/prelaunch');
const IOS_ROOT = path.join(ROOT, 'ios-native');
const DEFAULT_XCODE_APP = '/Applications/Xcode.app';
const MINIMUM_APP_STORE_XCODE_MAJOR = 26;
const MINIMUM_APP_STORE_SDK = 'iOS 26';
const DEFAULT_SCREENSHOT_DIR = 'docs/prelaunch/ios-native-ui-screenshots-YYYY-MM-DD';
const REQUIRED_SCREENS = ['login', 'home', 'warehouse', 'wild', 'gacha', 'gacha-single', 'gacha-ten', 'shop', 'shop-membership', 'shop-coins', 'shop-starshop', 'profile'];
const REQUIRED_IPAD_SCREENS = ['home', 'gacha', 'shop'];
const REQUIRED_NATIVE_UI_SCREENSHOTS = [
  ...REQUIRED_SCREENS.map(screen => ({ kind: 'compact', screen, fileName: `ios-native-ui-${screen}.png` })),
  ...REQUIRED_IPAD_SCREENS.map(screen => ({ kind: 'ipad', screen, fileName: `ios-native-ui-ipad-${screen}.png` })),
];
const MIN_IOS_SCREENSHOT_WIDTH = 320;
const MIN_IOS_SCREENSHOT_HEIGHT = 568;

function usage() {
  return `Usage: node scripts/diagnose-ios-xcode-blocker.mjs [options]

Collects diagnostics for the iOS native UI blocker. This command does not
satisfy ios:gate by itself; it helps the operator fix the full Xcode,
simulator, project-list, and screenshot prerequisites before rerunning
ios:native-ui-evidence. App Store uploads made on or after April 28, 2026
require Xcode 26 or later with the iOS 26 SDK.

Options:
  --xcode-app <dir>              Xcode.app path, default /Applications/Xcode.app
  --screenshots-dir <dir>        iOS native UI screenshot directory
  --native-ui-evidence <file>    latest native UI evidence, default latest docs/prelaunch/ios-native-ui-evidence-*.json
  --report <file>                write JSON diagnostics
  --skip-simctl                  skip simulator availability probe
  --developer-dir <dir>          override xcode-select -p, mainly for fixtures
  --xcode-version <text>         override xcodebuild -version, mainly for fixtures
  --xcode-list-json <file>       read xcodebuild -list JSON from file
  --simctl-list-json <file>      read xcrun simctl list devices JSON from file
  --json                         print JSON
  --help                         show this help

Example:
  npm run ios:xcode-diagnostics -- \\
    --screenshots-dir docs/prelaunch/ios-native-ui-screenshots-2026-06-05 \\
    --report docs/prelaunch/ios-xcode-diagnostics-2026-06-05.json \\
    --json
`;
}

function parseArgs(argv) {
  const args = {
    xcodeApp: DEFAULT_XCODE_APP,
    screenshotsDir: DEFAULT_SCREENSHOT_DIR,
    nativeUiEvidence: '',
    report: '',
    skipSimctl: false,
    developerDir: '',
    xcodeVersion: '',
    xcodeListJson: '',
    simctlListJson: '',
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--xcode-app') args.xcodeApp = argv[++i];
    else if (arg === '--screenshots-dir') args.screenshotsDir = argv[++i];
    else if (arg === '--native-ui-evidence') args.nativeUiEvidence = argv[++i];
    else if (arg === '--report') args.report = argv[++i];
    else if (arg === '--skip-simctl') args.skipSimctl = true;
    else if (arg === '--developer-dir') args.developerDir = argv[++i];
    else if (arg === '--xcode-version') args.xcodeVersion = argv[++i];
    else if (arg === '--xcode-list-json') args.xcodeListJson = argv[++i];
    else if (arg === '--simctl-list-json') args.simctlListJson = argv[++i];
    else if (arg === '--json') args.json = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  for (const key of ['xcodeApp', 'screenshotsDir', 'nativeUiEvidence', 'report', 'developerDir', 'xcodeVersion', 'xcodeListJson', 'simctlListJson']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  args.xcodeApp = path.resolve(ROOT, args.xcodeApp);
  args.screenshotsDir = path.resolve(ROOT, args.screenshotsDir);
  if (args.nativeUiEvidence) args.nativeUiEvidence = path.resolve(ROOT, args.nativeUiEvidence);
  if (args.report) args.report = path.resolve(ROOT, args.report);
  if (args.developerDir) args.developerDir = path.resolve(ROOT, args.developerDir);
  if (args.xcodeListJson) args.xcodeListJson = path.resolve(ROOT, args.xcodeListJson);
  if (args.simctlListJson) args.simctlListJson = path.resolve(ROOT, args.simctlListJson);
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

function execFileProbe(command, args, options = {}) {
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

async function probeDeveloperDir(args) {
  if (args.developerDir) {
    return {
      ok: true,
      value: args.developerDir,
      source: 'override',
      stdoutTail: args.developerDir,
      stderrTail: '',
      error: null,
    };
  }
  const result = await execFileProbe('xcode-select', ['-p'], { timeout: 10000 });
  return {
    ok: result.ok,
    value: result.stdout.trim() || null,
    source: 'xcode-select -p',
    stdoutTail: result.stdout.slice(-2000),
    stderrTail: result.stderr.slice(-2000),
    error: result.error,
  };
}

async function probeXcodeVersion(args) {
  if (args.xcodeVersion) {
    return {
      ok: true,
      value: args.xcodeVersion,
      source: 'override',
      stdoutTail: args.xcodeVersion,
      stderrTail: '',
      error: null,
    };
  }
  const result = await execFileProbe('xcodebuild', ['-version'], { timeout: 20000 });
  return {
    ok: result.ok,
    value: result.stdout.trim() || null,
    source: 'xcodebuild -version',
    stdoutTail: result.stdout.slice(-2000),
    stderrTail: result.stderr.slice(-2000),
    error: result.error,
  };
}

function parseXcodeList(jsonText) {
  try {
    const payload = JSON.parse(jsonText);
    const project = payload.project || {};
    return {
      schemes: Array.isArray(project.schemes) ? project.schemes : [],
      targets: Array.isArray(project.targets) ? project.targets : [],
      configurations: Array.isArray(project.configurations) ? project.configurations : [],
    };
  } catch {
    return { schemes: [], targets: [], configurations: [] };
  }
}

async function probeXcodeProject(args) {
  let result;
  if (args.xcodeListJson) {
    result = {
      ok: true,
      stdout: await readFile(args.xcodeListJson, 'utf8'),
      stderr: '',
      error: null,
      source: args.xcodeListJson,
    };
  } else {
    result = await execFileProbe('xcodebuild', ['-list', '-project', path.join(IOS_ROOT, 'QwishNative.xcodeproj'), '-json'], {
      timeout: 60000,
    });
    result.source = 'xcodebuild -list';
  }
  const parsed = result.ok ? parseXcodeList(result.stdout) : { schemes: [], targets: [], configurations: [] };
  const hasQwishScheme = parsed.schemes.includes('Qwish');
  const hasQwishTarget = parsed.targets.includes('Qwish');
  return {
    ok: result.ok && hasQwishScheme && hasQwishTarget,
    source: result.source,
    schemes: parsed.schemes,
    targets: parsed.targets,
    configurations: parsed.configurations,
    hasQwishScheme,
    hasQwishTarget,
    stdoutTail: result.stdout.slice(-2000),
    stderrTail: result.stderr.slice(-2000),
    error: result.ok
      ? (hasQwishScheme && hasQwishTarget ? null : 'Qwish scheme/target missing from Xcode project list')
      : result.error,
  };
}

function parseAvailableSimulators(jsonText, familyPattern) {
  try {
    const payload = JSON.parse(jsonText);
    const devices = Object.entries(payload.devices || {})
      .flatMap(([runtime, list]) => (Array.isArray(list) ? list.map(item => ({ runtime, ...item })) : []));
    return devices
      .filter(device => device.isAvailable === true && familyPattern.test(device.name || ''))
      .map(device => ({
        name: device.name,
        udid: device.udid || null,
        runtime: device.runtime,
        state: device.state || null,
      }));
  } catch {
    return [];
  }
}

async function probeSimulators(args) {
  if (args.skipSimctl) {
    return {
      ok: false,
      skipped: true,
      source: 'skipped',
      availableIphones: [],
      stdoutTail: '',
      stderrTail: '',
      error: 'simulator availability probe was skipped',
    };
  }
  let result;
  if (args.simctlListJson) {
    result = {
      ok: true,
      stdout: await readFile(args.simctlListJson, 'utf8'),
      stderr: '',
      error: null,
      source: args.simctlListJson,
    };
  } else {
    result = await execFileProbe('xcrun', ['simctl', 'list', 'devices', 'available', '-j'], { timeout: 30000 });
    result.source = 'xcrun simctl list devices available -j';
  }
  const availableIphones = result.ok ? parseAvailableSimulators(result.stdout, /iPhone/i) : [];
  const availableIpads = result.ok ? parseAvailableSimulators(result.stdout, /iPad/i) : [];
  return {
    ok: result.ok && availableIphones.length > 0 && availableIpads.length > 0,
    skipped: false,
    source: result.source,
    availableIphones,
    availableIpads,
    stdoutTail: result.stdout.slice(-2000),
    stderrTail: result.stderr.slice(-2000),
    error: result.ok
      ? [
        availableIphones.length ? '' : 'no available iPhone simulator found',
        availableIpads.length ? '' : 'no available iPad simulator found',
      ].filter(Boolean).join('; ') || null
      : result.error,
  };
}

async function imageDimensions(file) {
  try {
    const result = await execFileProbe('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file], { timeout: 10000 });
    if (!result.ok) return { width: 0, height: 0, ok: false };
    const width = Number(result.stdout.match(/pixelWidth:\s*([0-9.]+)/)?.[1] || 0);
    const height = Number(result.stdout.match(/pixelHeight:\s*([0-9.]+)/)?.[1] || 0);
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

function screenshotDimensionsOk(width, height) {
  return (width >= MIN_IOS_SCREENSHOT_WIDTH && height >= MIN_IOS_SCREENSHOT_HEIGHT)
    || (width >= MIN_IOS_SCREENSHOT_HEIGHT && height >= MIN_IOS_SCREENSHOT_WIDTH);
}

async function screenshotFileState(file) {
  try {
    const fileStat = await stat(file);
    if (!fileStat.isFile()) {
      return {
        exists: true,
        bytes: 0,
        sha256: null,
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
    const fileBytes = await readFile(file);
    const sha256 = createHash('sha256').update(fileBytes).digest('hex');
    const dimensions = validSignature ? await imageDimensions(file) : { width: 0, height: 0, ok: false };
    const dimensionsOk = dimensions.ok && screenshotDimensionsOk(dimensions.width, dimensions.height);
    const errors = [
      fileStat.size > 0 ? '' : 'screenshot file is empty',
      validSignature ? '' : 'invalid PNG signature',
      validSignature && !dimensions.ok ? 'PNG dimensions could not be read' : '',
      validSignature && dimensions.ok && !dimensionsOk
        ? `screenshot dimensions below ${MIN_IOS_SCREENSHOT_WIDTH}x${MIN_IOS_SCREENSHOT_HEIGHT}`
        : '',
    ].filter(Boolean);
    return {
      exists: true,
      bytes: fileStat.size,
      sha256,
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
        sha256: null,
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
      sha256: null,
      validSignature: false,
      width: 0,
      height: 0,
      dimensionsOk: false,
      ok: false,
      error: err?.message || String(err),
    };
  }
}

async function collectScreenshots(screenshotsDir) {
  const items = [];
  for (const item of REQUIRED_NATIVE_UI_SCREENSHOTS) {
    const file = path.join(screenshotsDir, item.fileName);
    const state = await screenshotFileState(file);
    items.push({ ...item, file, ...state });
  }
  return items;
}

function rel(file) {
  return file ? path.relative(ROOT, file) : null;
}

function isFullXcodeDeveloperDir(developerDir, xcodeApp) {
  if (!developerDir) return false;
  const normalizedDeveloperDir = path.normalize(developerDir);
  const normalizedXcodeDeveloperDir = path.join(path.normalize(xcodeApp), 'Contents/Developer');
  return normalizedDeveloperDir === normalizedXcodeDeveloperDir || normalizedDeveloperDir.includes('.app/Contents/Developer');
}

function xcodeVersionState(version) {
  const match = String(version?.value || '').match(/Xcode\s+(\d+)(?:\.(\d+))?/i);
  const major = match ? Number(match[1]) : null;
  const minor = match ? Number(match[2] || 0) : null;
  return {
    parsed: Number.isInteger(major),
    major,
    minor,
    minimumMajor: MINIMUM_APP_STORE_XCODE_MAJOR,
    requiredSdk: MINIMUM_APP_STORE_SDK,
    meetsAppStoreMinimum: version?.ok === true && Number.isInteger(major) && major >= MINIMUM_APP_STORE_XCODE_MAJOR,
  };
}

function recommendationLines({ xcodeAppInstalled, activeFullXcode, version, versionState, project, simulators, missingScreenshots, invalidScreenshots, nativeUiEvidence }) {
  const lines = [];
  if (!xcodeAppInstalled) {
    lines.push('Install full Xcode from the Mac App Store or Apple Developer downloads; Command Line Tools alone cannot produce iOS launch evidence.');
  }
  if (!activeFullXcode) {
    lines.push('Switch Terminal to full Xcode: sudo xcode-select -s /Applications/Xcode.app/Contents/Developer');
  }
  if (version.ok === false) {
    lines.push('Open Xcode once, accept the license, and run xcodebuild -runFirstLaunch if Xcode requests setup.');
  }
  if (version.ok === true && versionState.meetsAppStoreMinimum === false) {
    lines.push(`Upgrade to Xcode ${MINIMUM_APP_STORE_XCODE_MAJOR} or later with the ${MINIMUM_APP_STORE_SDK} SDK; older Xcode builds cannot be uploaded to App Store Connect after April 28, 2026.`);
  }
  if (project.ok === false) {
    lines.push('Open ios-native/QwishNative.xcodeproj in Xcode and confirm scheme/target Qwish are listed.');
  }
  if (simulators.ok === false && simulators.skipped !== true) {
    lines.push('Install at least one iPhone simulator runtime and one iPad simulator runtime in Xcode Settings > Platforms.');
  }
  if (missingScreenshots.length) {
    lines.push(`Capture missing native UI screenshots: ${missingScreenshots.join(', ')}`);
  }
  if (invalidScreenshots.length) {
    lines.push(`Replace invalid native UI screenshots with real PNG files from the native Xcode app target: ${invalidScreenshots.map(item => `${item.fileName} (${item.error || 'invalid screenshot'})`).join(', ')}`);
  }
  if (nativeUiEvidence?.errors?.length) {
    lines.push(`Latest native UI evidence errors: ${nativeUiEvidence.errors.join('; ')}`);
  }
  lines.push('After Xcode and screenshots are ready, rerun ios:native-ui-evidence and then ios:gate.');
  return [...new Set(lines)];
}

export async function diagnoseIosXcodeBlocker(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  const nativeUiEvidenceFile = args.nativeUiEvidence || await latestEvidence('ios-native-ui-evidence-');
  const nativeUiEvidence = await readJson(nativeUiEvidenceFile);
  const [
    xcodeAppInstalled,
    developerDir,
    version,
    project,
    simulators,
    screenshots,
  ] = await Promise.all([
    pathExists(args.xcodeApp),
    probeDeveloperDir(args),
    probeXcodeVersion(args),
    probeXcodeProject(args),
    probeSimulators(args),
    collectScreenshots(args.screenshotsDir),
  ]);

  const activeFullXcode = isFullXcodeDeveloperDir(developerDir.value, args.xcodeApp);
  const versionState = xcodeVersionState(version);
  const missingScreenshots = screenshots.filter(item => item.exists !== true).map(item => item.fileName);
  const invalidScreenshots = screenshots.filter(item => item.exists === true && item.ok !== true);
  const validScreenshots = screenshots.filter(item => item.ok === true).length;
  const readyForNativeUiEvidence = xcodeAppInstalled
    && activeFullXcode
    && versionState.meetsAppStoreMinimum
    && project.ok
    && simulators.ok
    && missingScreenshots.length === 0
    && invalidScreenshots.length === 0;
  const recommendations = recommendationLines({
    xcodeAppInstalled,
    activeFullXcode,
    version,
    versionState,
    project,
    simulators,
    missingScreenshots,
    invalidScreenshots,
    nativeUiEvidence,
  });
  const result = {
    ok: readyForNativeUiEvidence,
    status: readyForNativeUiEvidence ? 'pass' : 'blocked',
    checkedAt: new Date().toISOString(),
    xcode: {
      appPath: args.xcodeApp,
      appInstalled: xcodeAppInstalled,
      developerDir,
      activeFullXcode,
      version,
      versionState,
    },
    project,
    simulators,
    screenshots: {
      directory: args.screenshotsDir,
      required: REQUIRED_NATIVE_UI_SCREENSHOTS.map(item => item.fileName),
      requiredCompact: REQUIRED_SCREENS.map(screen => `ios-native-ui-${screen}.png`),
      requiredIpad: REQUIRED_IPAD_SCREENS.map(screen => `ios-native-ui-ipad-${screen}.png`),
      missing: missingScreenshots,
      invalid: invalidScreenshots.map(item => ({
        kind: item.kind,
        screen: item.screen,
        fileName: item.fileName,
        file: item.file,
        error: item.error,
        bytes: item.bytes,
        validSignature: item.validSignature,
        width: item.width,
        height: item.height,
        dimensionsOk: item.dimensionsOk,
      })),
      valid: validScreenshots,
      total: REQUIRED_NATIVE_UI_SCREENSHOTS.length,
      minimumDimensions: {
        width: MIN_IOS_SCREENSHOT_WIDTH,
        height: MIN_IOS_SCREENSHOT_HEIGHT,
      },
      items: screenshots,
    },
    nativeUiEvidence: nativeUiEvidenceFile || null,
    nativeUiEvidenceErrors: nativeUiEvidence?.errors || [],
    recommendations,
    nextCommand: [
      'npm run ios:native-ui-evidence -- \\',
      '  --operator "NG" \\',
      '  --device "iPhone simulator or real iPhone" \\',
      '  --base-url https://qwish.example.com \\',
      '  --screenshots-dir docs/prelaunch/ios-native-ui-screenshots-YYYY-MM-DD \\',
      '  --operator-checklist docs/prelaunch/ios-native-ui-operator-checklist-YYYY-MM-DD.md \\',
      '  --report docs/prelaunch/ios-native-ui-evidence-YYYY-MM-DD.json \\',
      '  --json',
    ],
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
    const result = await diagnoseIosXcodeBlocker();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else if (result.ok) {
      console.log(`[OK] iOS Xcode diagnostics: ready to rerun native UI evidence with screenshots from ${result.screenshots.directory}`);
    } else {
      console.error(`[NO-GO] iOS Xcode blocker remains: ${result.recommendations.join('; ')}`);
      if (result.report) console.error(`[OK] report: ${result.report}`);
    }
    if (!result.ok) process.exitCode = 1;
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[ios-xcode-diagnostics] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
