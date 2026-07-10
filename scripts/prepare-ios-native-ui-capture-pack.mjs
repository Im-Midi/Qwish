#!/usr/bin/env node
import { access, chmod, mkdir, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { markdownNativeUiChecklist } from './collect-ios-native-ui-evidence.mjs';
import { nativeUiTemplate } from './prepare-ios-readiness-templates.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IOS_ROOT = path.join(ROOT, 'ios-native');
const REQUIRED_SCREENS = [
  'login',
  'home',
  'warehouse',
  'wild',
  'gacha',
  'gacha-single',
  'gacha-ten',
  'shop',
  'shop-membership',
  'shop-coins',
  'shop-starshop',
  'profile',
];
const REQUIRED_IPAD_SCREENS = ['home', 'gacha', 'shop'];
const BUNDLE_ID = 'com.qwish.petparadise';

function usage() {
  return `Usage: node scripts/prepare-ios-native-ui-capture-pack.mjs [options]

Writes a fail-closed native iOS UI capture pack for an operator with full Xcode.
It creates a shell helper that builds the native SwiftUI app, boots a simulator,
installs Qwish.app, launches it with QWISH_API_BASE_URL, and prompts the operator
to capture the native screenshots required by ios:native-ui-evidence. It also
writes a fail-closed ios-native-ui-launch-readiness.json template unless one
already exists.

Options:
  --operator <name>              operator name, default $PET_PARADISE_IOS_OPERATOR
  --device <text>                simulator/device note, default "iPhone 15 Pro"
  --ipad-device <text>           iPad simulator/device note, default "iPad Pro 13-inch (M4)"
  --backend-url <url>            HTTPS backend URL, default $PET_PARADISE_IOS_BACKEND_URL
  --scheme <name>                Xcode scheme, default Qwish
  --configuration <name>         Xcode configuration, default Debug
  --auto-capture                 launch each capture target, wait, and screenshot without per-screen Enter prompts
  --capture-delay <seconds>      delay before each automated screenshot, default 4
  --output-dir <dir>             output directory, default docs/prelaunch
  --date-label <YYYY-MM-DD>      filename label, default Asia/Shanghai today
  --skip-probe                   do not run xcodebuild/xcrun probes
  --force-readiness              overwrite an existing readiness template
  --json                         print JSON
  --help                         show this help

Example:
  npm run ios:native-ui-capture-pack -- \\
    --operator "NG" \\
    --device "iPhone 15 Pro" \\
    --backend-url https://qwish.example.com \\
    --output-dir docs/prelaunch \\
    --json`;
}

function shanghaiDateLabel() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function parseArgs(argv) {
  const args = {
    operator: process.env.PET_PARADISE_IOS_OPERATOR || '',
    device: 'iPhone 15 Pro',
    ipadDevice: 'iPad Pro 13-inch (M4)',
    backendUrl: process.env.PET_PARADISE_IOS_BACKEND_URL || '',
    scheme: 'Qwish',
    configuration: 'Debug',
    autoCapture: false,
    captureDelay: 4,
    outputDir: 'docs/prelaunch',
    dateLabel: shanghaiDateLabel(),
    skipProbe: false,
    forceReadiness: false,
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--operator') args.operator = argv[++i];
    else if (arg === '--device') args.device = argv[++i];
    else if (arg === '--ipad-device') args.ipadDevice = argv[++i];
    else if (arg === '--backend-url') args.backendUrl = argv[++i];
    else if (arg === '--scheme') args.scheme = argv[++i];
    else if (arg === '--configuration') args.configuration = argv[++i];
    else if (arg === '--auto-capture') args.autoCapture = true;
    else if (arg === '--capture-delay') args.captureDelay = Number(argv[++i]);
    else if (arg === '--output-dir') args.outputDir = argv[++i];
    else if (arg === '--date-label') args.dateLabel = argv[++i];
    else if (arg === '--skip-probe') args.skipProbe = true;
    else if (arg === '--force-readiness') args.forceReadiness = true;
    else if (arg === '--json') args.json = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }

  for (const key of ['operator', 'device', 'ipadDevice', 'backendUrl', 'scheme', 'configuration', 'outputDir', 'dateLabel']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  if (!args.outputDir) throw new Error('--output-dir requires a value');
  if (!Number.isFinite(args.captureDelay) || args.captureDelay < 0) {
    throw new Error('--capture-delay must be a non-negative number of seconds');
  }
  args.outputDir = path.resolve(ROOT, args.outputDir);
  return args;
}

function rel(file) {
  return path.relative(ROOT, file).split(path.sep).join('/');
}

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

function validHttpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && Boolean(url.host) && !url.host.includes('example');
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

function tail(text, lines = 8) {
  return String(text || '').split('\n').slice(-lines).join('\n').trim();
}

function parseXcodeList(stdout) {
  try {
    const project = JSON.parse(stdout).project || {};
    return {
      schemes: Array.isArray(project.schemes) ? project.schemes : [],
      targets: Array.isArray(project.targets) ? project.targets : [],
    };
  } catch {
    return { schemes: [], targets: [] };
  }
}

function parseSimulatorList(stdout, deviceNames) {
  try {
    const names = new Set(Array.isArray(deviceNames) ? deviceNames : [deviceNames]);
    const devices = Object.values(JSON.parse(stdout).devices || {}).flat();
    return devices
      .filter(device => device?.isAvailable !== false)
      .map(device => ({
        name: device.name,
        udid: device.udid,
        state: device.state,
        exactMatch: names.has(device.name),
      }));
  } catch {
    return [];
  }
}

async function probeXcode(args) {
  if (args.skipProbe) {
    return {
      ok: false,
      skipped: true,
      developerDir: null,
      version: null,
      project: { ok: false, schemes: [], targets: [] },
      simulators: [],
      errors: ['Xcode probe skipped; capture pack is not launch evidence'],
    };
  }

  const errors = [];
  let developerDir = null;
  let version = null;
  let project = { ok: false, schemes: [], targets: [] };
  let simulators = [];

  try {
    developerDir = (await execFilePromise('xcode-select', ['-p'], { timeout: 30000 })).stdout.trim();
  } catch (err) {
    errors.push(`xcode-select failed: ${err?.message || err}`);
  }

  try {
    version = (await execFilePromise('xcodebuild', ['-version'], { timeout: 30000 })).stdout.trim();
  } catch (err) {
    errors.push(`xcodebuild -version failed: ${err?.message || err}; ${tail(err.stderr)}`);
  }

  try {
    const result = await execFilePromise('xcodebuild', [
      '-list',
      '-project',
      path.join(IOS_ROOT, 'QwishNative.xcodeproj'),
      '-json',
    ], { timeout: 60000 });
    const parsed = parseXcodeList(result.stdout);
    project = {
      ok: parsed.schemes.includes(args.scheme) && parsed.targets.includes(args.scheme),
      schemes: parsed.schemes,
      targets: parsed.targets,
    };
    if (!project.ok) errors.push(`Xcode project does not list scheme/target ${args.scheme}`);
  } catch (err) {
    errors.push(`xcodebuild -list failed: ${err?.message || err}; ${tail(err.stderr)}`);
  }

  try {
    const result = await execFilePromise('xcrun', ['simctl', 'list', 'devices', 'available', '--json'], { timeout: 60000 });
    simulators = parseSimulatorList(result.stdout, [args.device, args.ipadDevice]);
    if (!simulators.some(device => device.name === args.device)) errors.push(`No available simulator named ${args.device}`);
    if (!simulators.some(device => device.name === args.ipadDevice)) errors.push(`No available iPad simulator named ${args.ipadDevice}`);
  } catch (err) {
    errors.push(`xcrun simctl list failed: ${err?.message || err}; ${tail(err.stderr)}`);
  }

  const fullXcode = Boolean(developerDir && developerDir.includes('/Xcode.app/'));
  if (!fullXcode) errors.push(`active developer directory is not full Xcode: ${developerDir || '<unknown>'}`);

  return {
    ok: errors.length === 0,
    skipped: false,
    developerDir,
    version,
    project,
    simulators: simulators.slice(0, 12),
    errors,
  };
}

function shellEscape(value) {
  return String(value).replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('`', '\\`').replaceAll('$', '\\$');
}

function renderReadinessBindingHelper(args, captureDir) {
  const screenshots = Object.fromEntries(REQUIRED_SCREENS.map(screen => [screen, `ios-native-ui-${screen}.png`]));
  const ipadScreenshots = Object.fromEntries(REQUIRED_IPAD_SCREENS.map(screen => [screen, `ios-native-ui-ipad-${screen}.png`]));
  return `#!/usr/bin/env node
import { access, readFile, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HELPER_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_CANDIDATES = [path.resolve(HELPER_DIR, '../..'), process.cwd()];
const ROOT = ROOT_CANDIDATES.find(candidate => existsSync(path.join(candidate, 'package.json'))) || ROOT_CANDIDATES[0];
const CAPTURE_DIR = path.join(ROOT, '${rel(captureDir)}');
const READINESS_FILE = path.join(CAPTURE_DIR, 'ios-native-ui-launch-readiness.json');
const SESSION_MANIFEST_FILE = path.join(CAPTURE_DIR, 'ios-native-ui-capture-session.json');
const SCREENSHOT_FILES = ${JSON.stringify(screenshots, null, 2)};
const IPAD_SCREENSHOT_FILES = ${JSON.stringify(ipadScreenshots, null, 2)};
const MIN_IOS_SCREENSHOT_WIDTH = 320;
const MIN_IOS_SCREENSHOT_HEIGHT = 568;
const MIN_IPAD_SCREENSHOT_WIDTH = 768;
const MIN_IPAD_SCREENSHOT_HEIGHT = 1024;
const REQUIRED_NATIVE_RUN_METADATA = ${JSON.stringify([
    'nativeRunSessionId',
    'device',
    'baseUrl',
    'appBuild',
    'appCommit',
    'screenshotSet',
    'startedAt',
    'completedAt',
    'sameNativeRunConfirmed',
    'allScreenshotsFromSameRunConfirmed',
  ], null, 2)};

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function rel(file) {
  return path.relative(ROOT, file).split(path.sep).join('/');
}

function usableString(value) {
  return typeof value === 'string'
    && value.trim().length > 0
    && !value.includes('<')
    && !value.includes('>');
}

function hasPngSignature(buffer) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return buffer.length >= signature.length && buffer.subarray(0, signature.length).equals(signature);
}

function pngDimensions(buffer) {
  const hasIhdr = buffer.length >= 24 && buffer.subarray(12, 16).toString('ascii') === 'IHDR';
  if (!hasIhdr) return { width: 0, height: 0, ok: false };
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  return { width, height, ok: width > 0 && height > 0 };
}

function screenshotDimensionsOk(width, height, minWidth, minHeight) {
  return (width >= minWidth && height >= minHeight)
    || (width >= minHeight && height >= minWidth);
}

async function readJsonIfExists(file) {
  if (!(await exists(file))) return null;
  return JSON.parse(await readFile(file, 'utf8'));
}

async function screenshotFileState(file, minWidth, minHeight) {
  try {
    const fileStat = await stat(file);
    if (!fileStat.isFile()) {
      return { ok: false, sha256: null, error: 'screenshot path is not a file' };
    }
    const buffer = await readFile(file);
    const digest = sha256(buffer);
    const validSignature = hasPngSignature(buffer);
    const dimensions = validSignature ? pngDimensions(buffer) : { width: 0, height: 0, ok: false };
    const dimensionsOk = dimensions.ok && screenshotDimensionsOk(dimensions.width, dimensions.height, minWidth, minHeight);
    const errors = [
      fileStat.size > 0 ? '' : 'screenshot file is empty',
      validSignature ? '' : 'invalid PNG signature',
      validSignature && !dimensions.ok ? 'PNG dimensions could not be read' : '',
      validSignature && dimensions.ok && !dimensionsOk
        ? \`screenshot dimensions below \${minWidth}x\${minHeight}\`
        : '',
    ].filter(Boolean);
    return {
      ok: errors.length === 0,
      sha256: digest,
      bytes: fileStat.size,
      validSignature,
      width: dimensions.width,
      height: dimensions.height,
      dimensionsOk,
      error: errors.length ? errors.join('; ') : null,
    };
  } catch (err) {
    if (err?.code === 'ENOENT') return { ok: false, sha256: null, error: 'missing screenshot file' };
    return { ok: false, sha256: null, error: err?.message || String(err) };
  }
}

const sessionManifest = await readJsonIfExists(SESSION_MANIFEST_FILE);
const readiness = JSON.parse(await readFile(READINESS_FILE, 'utf8'));
readiness.requiredNativeRunMetadata = Array.isArray(readiness.requiredNativeRunMetadata)
  ? readiness.requiredNativeRunMetadata
  : REQUIRED_NATIVE_RUN_METADATA;
readiness.nativeRun = readiness.nativeRun && typeof readiness.nativeRun === 'object'
  ? readiness.nativeRun
  : {};
readiness.nativeRun.nativeRunSessionId = usableString(readiness.nativeRun.nativeRunSessionId)
  ? readiness.nativeRun.nativeRunSessionId
  : (usableString(sessionManifest?.captureRunId) ? sessionManifest.captureRunId : '<stable id for this native UI screenshot run>');
readiness.nativeRun.device = usableString(readiness.nativeRun.device)
  ? readiness.nativeRun.device
  : (usableString(sessionManifest?.device) ? sessionManifest.device : ${JSON.stringify(args.device || '<iPhone simulator/device>')});
readiness.nativeRun.baseUrl = usableString(readiness.nativeRun.baseUrl)
  ? readiness.nativeRun.baseUrl
  : (usableString(sessionManifest?.backendUrl) ? sessionManifest.backendUrl : ${JSON.stringify(args.backendUrl || '<backend URL>')});
readiness.nativeRun.appBuild = usableString(readiness.nativeRun.appBuild)
  ? readiness.nativeRun.appBuild
  : (usableString(sessionManifest?.appBuild) ? sessionManifest.appBuild : '<bundle version/build>');
readiness.nativeRun.appCommit = usableString(readiness.nativeRun.appCommit)
  ? readiness.nativeRun.appCommit
  : (usableString(sessionManifest?.gitCommit) ? sessionManifest.gitCommit : '<git commit hash of reviewed native build>');
readiness.nativeRun.screenshotSet = rel(CAPTURE_DIR);
readiness.nativeRun.startedAt = readiness.nativeRun.startedAt || sessionManifest?.startedAt || null;
readiness.nativeRun.completedAt = readiness.nativeRun.completedAt || sessionManifest?.completedAt || null;
readiness.nativeRun.sameNativeRunConfirmed = readiness.nativeRun.sameNativeRunConfirmed === true;
readiness.nativeRun.allScreenshotsFromSameRunConfirmed = readiness.nativeRun.allScreenshotsFromSameRunConfirmed === true;
readiness.screenReviews = readiness.screenReviews && typeof readiness.screenReviews === 'object'
  ? readiness.screenReviews
  : {};
readiness.ipadScreenReviews = readiness.ipadScreenReviews && typeof readiness.ipadScreenReviews === 'object'
  ? readiness.ipadScreenReviews
  : {};
readiness.sha256Binding = {
  notLaunchEvidence: true,
  replacesNativeUiEvidence: false,
  replacesHumanReview: false,
  boundAt: new Date().toISOString(),
  helper: rel(fileURLToPath(import.meta.url)),
  captureDir: rel(CAPTURE_DIR),
  sessionManifest: sessionManifest ? rel(SESSION_MANIFEST_FILE) : null,
};

const bound = [];
const missing = [];
const invalid = [];
const duplicateScreenshots = [];
const seenSha256 = new Map();

async function bindScreenshots(group, files, reviewTarget, label, minWidth, minHeight) {
  for (const [screen, filename] of Object.entries(files)) {
  const file = path.join(CAPTURE_DIR, filename);
  if (!(await exists(file))) {
    missing.push(filename);
    continue;
  }
  const state = await screenshotFileState(file, minWidth, minHeight);
  if (!state.ok) {
    invalid.push({ filename, error: state.error, bytes: state.bytes || 0, width: state.width || 0, height: state.height || 0 });
    continue;
  }
    if (seenSha256.has(state.sha256)) {
      duplicateScreenshots.push({
        filename,
        screen,
        group,
        sha256: state.sha256,
        duplicateOf: seenSha256.get(state.sha256),
      });
      continue;
    }
    seenSha256.set(state.sha256, filename);
    const previous = reviewTarget[screen] && typeof reviewTarget[screen] === 'object'
      ? reviewTarget[screen]
    : {};
    reviewTarget[screen] = {
    reviewed: previous.reviewed === true,
    screenshotSha256: state.sha256,
    operatorNote: typeof previous.operatorNote === 'string' ? previous.operatorNote : '',
  };
    bound.push({ group, screen, label, file: rel(file), sha256: state.sha256, bytes: state.bytes, width: state.width, height: state.height });
  }
}

await bindScreenshots('screenReviews', SCREENSHOT_FILES, readiness.screenReviews, 'iPhone compact', MIN_IOS_SCREENSHOT_WIDTH, MIN_IOS_SCREENSHOT_HEIGHT);
await bindScreenshots('ipadScreenReviews', IPAD_SCREENSHOT_FILES, readiness.ipadScreenReviews, 'iPad regular', MIN_IPAD_SCREENSHOT_WIDTH, MIN_IPAD_SCREENSHOT_HEIGHT);

if (missing.length) {
  console.error(JSON.stringify({
    ok: false,
    status: 'missing-ios-native-ui-screenshots',
    captureDir: rel(CAPTURE_DIR),
    missing,
  }, null, 2));
  process.exit(1);
}

if (invalid.length) {
  console.error(JSON.stringify({
    ok: false,
    status: 'invalid-ios-native-ui-screenshots',
    captureDir: rel(CAPTURE_DIR),
    invalid,
  }, null, 2));
  process.exit(1);
}

if (duplicateScreenshots.length) {
  console.error(JSON.stringify({
    ok: false,
    status: 'duplicate-ios-native-ui-screenshots',
    captureDir: rel(CAPTURE_DIR),
    duplicateScreenshots,
  }, null, 2));
  process.exit(1);
}

await writeFile(READINESS_FILE, \`\${JSON.stringify(readiness, null, 2)}\\n\`);
console.log(JSON.stringify({
  ok: true,
  status: 'sha256-bound',
  notLaunchEvidence: true,
  replacesNativeUiEvidence: false,
  replacesHumanReview: false,
  readinessFile: rel(READINESS_FILE),
  sessionManifest: sessionManifest ? rel(SESSION_MANIFEST_FILE) : null,
  bound,
  next: 'Set nativeRun metadata, screenReviews/ipadScreenReviews reviewed=true, operatorNote, checks=true, defects=false, and ok=true only after the real native iOS UI review is complete, then run npm run ios:native-ui-evidence.',
}, null, 2));
`;
}

function renderBindingCommand(bindingHelper) {
  return `node ${rel(bindingHelper)}`;
}

function renderCaptureShell(args, captureDir, readinessBindingHelper) {
  const screenLines = REQUIRED_SCREENS.map(screen => `  "${screen}"`).join('\n');
  const ipadScreenLines = REQUIRED_IPAD_SCREENS.map(screen => `  "${screen}"`).join('\n');
  const reviewPrompts = {
    login: 'login/register screen with native safe-area layout',
    home: 'home dashboard with authenticated API-backed data',
    warehouse: 'warehouse screen with sharp pet preview and no WebView chrome',
    wild: 'wild capture screen showing non-zodiac wild rule context',
    gacha: 'gacha screen with probability disclosure and segmented summon mode visible',
    'gacha-single': 'gacha screen with 单抽 selected, current cost, projected balance, and primary summon button visible',
    'gacha-ten': 'gacha screen with 十连 selected, discounted cost, projected balance, and primary summon button visible',
    shop: 'shop screen with Apple IAP pricing, benefits, and minor payment limit visible',
    'shop-membership': 'shop screen with 会员 selected and V1/V2/V3 membership purchase rows visible',
    'shop-coins': 'shop screen with 金币道具 selected and coin pack / rename card Apple IAP rows visible',
    'shop-starshop': 'shop screen with 套装 selected and star shop set purchase rows visible',
    profile: 'profile screen with logout and account deletion entry points',
  };
  const ipadReviewPrompts = {
    home: 'iPad regular home screen with NavigationSplitView sidebar visible, not a stretched iPhone TabView',
    gacha: 'iPad regular gacha screen with sidebar, probability disclosure, and summon controls visible',
    shop: 'iPad regular shop screen with sidebar, StoreKit disclosure, and category controls visible',
  };
  const promptCase = REQUIRED_SCREENS
    .map(screen => `    "${screen}") echo "${shellEscape(reviewPrompts[screen])}" ;;`)
    .join('\n');
  const ipadPromptCase = REQUIRED_IPAD_SCREENS
    .map(screen => `    "${screen}") echo "${shellEscape(ipadReviewPrompts[screen])}" ;;`)
    .join('\n');
  const bindingCommand = renderBindingCommand(readinessBindingHelper);

  return `#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
IOS_ROOT="$ROOT/ios-native"
OUTPUT_DIR="$ROOT/${rel(captureDir)}"
SESSION_MANIFEST="$OUTPUT_DIR/ios-native-ui-capture-session.json"
DERIVED_DATA="$OUTPUT_DIR/DerivedData"
SCHEME="${shellEscape(args.scheme)}"
CONFIGURATION="${shellEscape(args.configuration)}"
DEVICE_NAME="${shellEscape(args.device)}"
IPAD_DEVICE_NAME="${shellEscape(args.ipadDevice)}"
BACKEND_URL="${shellEscape(args.backendUrl || '<SET_QWISH_API_BASE_URL>')}"
AUTO_CAPTURE="\${QWISH_IOS_AUTO_CAPTURE:-${args.autoCapture ? '1' : '0'}}"
CAPTURE_DELAY_SECONDS="\${QWISH_IOS_CAPTURE_DELAY:-${args.captureDelay}}"
BUNDLE_ID="${BUNDLE_ID}"

if [[ "$BACKEND_URL" == *example* || "$BACKEND_URL" != https://* ]]; then
  echo "QWISH_API_BASE_URL must be a real HTTPS backend URL, got: $BACKEND_URL" >&2
  exit 2
fi

mkdir -p "$OUTPUT_DIR"
CAPTURE_STARTED_AT="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
GIT_COMMIT="$(git -C "$ROOT" rev-parse HEAD)"
CAPTURE_RUN_ID="native-ui-$(date -u +"%Y%m%dT%H%M%SZ")-\${GIT_COMMIT:0:7}"

echo "[1/6] Checking full Xcode"
xcode-select -p
xcodebuild -version
xcodebuild -list -project "$IOS_ROOT/QwishNative.xcodeproj"

echo "[2/6] Booting simulator: $DEVICE_NAME"
UDID="$(xcrun simctl list devices available --json | /usr/bin/python3 -c 'import json,sys; data=json.load(sys.stdin); name=sys.argv[1]; matches=[d for ds in data.get("devices",{}).values() for d in ds if d.get("isAvailable", True) and d.get("name")==name]; print(matches[0]["udid"] if matches else "")' "$DEVICE_NAME")"
if [[ -z "$UDID" ]]; then
  echo "No available simulator named $DEVICE_NAME" >&2
  exit 3
fi
xcrun simctl boot "$UDID" || true
xcrun simctl bootstatus "$UDID" -b

echo "[2b/6] Booting iPad simulator: $IPAD_DEVICE_NAME"
IPAD_UDID="$(xcrun simctl list devices available --json | /usr/bin/python3 -c 'import json,sys; data=json.load(sys.stdin); name=sys.argv[1]; matches=[d for ds in data.get("devices",{}).values() for d in ds if d.get("isAvailable", True) and d.get("name")==name]; print(matches[0]["udid"] if matches else "")' "$IPAD_DEVICE_NAME")"
if [[ -z "$IPAD_UDID" ]]; then
  echo "No available iPad simulator named $IPAD_DEVICE_NAME" >&2
  exit 3
fi
xcrun simctl boot "$IPAD_UDID" || true
xcrun simctl bootstatus "$IPAD_UDID" -b

echo "[3/6] Building native SwiftUI app"
xcodebuild \\
  -project "$IOS_ROOT/QwishNative.xcodeproj" \\
  -scheme "$SCHEME" \\
  -configuration "$CONFIGURATION" \\
  -destination "platform=iOS Simulator,id=$UDID" \\
  -derivedDataPath "$DERIVED_DATA" \\
  QWISH_API_BASE_URL="$BACKEND_URL" \\
  build

APP_PATH="$DERIVED_DATA/Build/Products/$CONFIGURATION-iphonesimulator/Qwish.app"
if [[ ! -d "$APP_PATH" ]]; then
  echo "Built app not found: $APP_PATH" >&2
  exit 4
fi
APP_VERSION="$(/usr/libexec/PlistBuddy -c "Print :CFBundleShortVersionString" "$APP_PATH/Info.plist" 2>/dev/null || true)"
APP_BUILD_NUMBER="$(/usr/libexec/PlistBuddy -c "Print :CFBundleVersion" "$APP_PATH/Info.plist" 2>/dev/null || true)"
if [[ -n "$APP_VERSION" && -n "$APP_BUILD_NUMBER" ]]; then
  APP_BUILD_LABEL="$APP_VERSION ($APP_BUILD_NUMBER)"
else
  APP_BUILD_LABEL="${shellEscape(args.configuration)} simulator build"
fi

export SESSION_MANIFEST CAPTURE_RUN_ID CAPTURE_STARTED_AT GIT_COMMIT APP_BUILD_LABEL DEVICE_NAME IPAD_DEVICE_NAME BACKEND_URL SCHEME CONFIGURATION AUTO_CAPTURE CAPTURE_DELAY_SECONDS UDID IPAD_UDID APP_PATH OUTPUT_DIR
/usr/bin/python3 - <<'PY'
import json
import os
from pathlib import Path

manifest = {
    "ok": False,
    "notLaunchEvidence": True,
    "replacesNativeUiEvidence": False,
    "captureRunId": os.environ["CAPTURE_RUN_ID"],
    "startedAt": os.environ["CAPTURE_STARTED_AT"],
    "completedAt": None,
    "gitCommit": os.environ["GIT_COMMIT"],
    "appBuild": os.environ["APP_BUILD_LABEL"],
    "backendUrl": os.environ["BACKEND_URL"],
    "device": os.environ["DEVICE_NAME"],
    "deviceUdid": os.environ["UDID"],
    "ipadDevice": os.environ["IPAD_DEVICE_NAME"],
    "ipadDeviceUdid": os.environ["IPAD_UDID"],
    "scheme": os.environ["SCHEME"],
    "configuration": os.environ["CONFIGURATION"],
    "autoCapture": os.environ["AUTO_CAPTURE"] == "1",
    "captureDelaySeconds": os.environ["CAPTURE_DELAY_SECONDS"],
    "appPath": os.environ["APP_PATH"],
    "requiredScreenshots": 15,
    "screenshotsCaptured": 0,
    "screenshotFiles": [],
}
Path(os.environ["SESSION_MANIFEST"]).write_text(json.dumps(manifest, indent=2) + "\\n")
PY

echo "[4/6] Installing and launching $BUNDLE_ID"
xcrun simctl install "$UDID" "$APP_PATH"
xcrun simctl install "$IPAD_UDID" "$APP_PATH"
open -a Simulator
if [[ "$AUTO_CAPTURE" == "1" ]]; then
  echo "Auto-capture mode is enabled; each target waits $CAPTURE_DELAY_SECONDS seconds before screenshot."
  echo "Human review is still required before ios:native-ui-evidence can pass."
else
  echo "Prompted capture mode is enabled; press Enter after each screen is visually ready."
fi

echo "[5/6] Capture required screens"
SCREENS=(
${screenLines}
)

cat <<'EOF'
Expected output files:
  ios-native-ui-login.png
  ios-native-ui-home.png
  ios-native-ui-warehouse.png
  ios-native-ui-wild.png
  ios-native-ui-gacha.png
  ios-native-ui-gacha-single.png
  ios-native-ui-gacha-ten.png
  ios-native-ui-shop.png
  ios-native-ui-shop-membership.png
  ios-native-ui-shop-coins.png
  ios-native-ui-shop-starshop.png
  ios-native-ui-profile.png
  ios-native-ui-ipad-home.png
  ios-native-ui-ipad-gacha.png
  ios-native-ui-ipad-shop.png
EOF

for screen in "\${SCREENS[@]}"; do
  case "$screen" in
${promptCase}
  esac
  echo ""
  echo "Launching native app with QWISH_CAPTURE_TARGET=$screen"
  SIMCTL_CHILD_QWISH_API_BASE_URL="$BACKEND_URL" \\
    SIMCTL_CHILD_QWISH_CAPTURE_TARGET="$screen" \\
    xcrun simctl launch --terminate-running-process "$UDID" "$BUNDLE_ID"
  if [[ "$AUTO_CAPTURE" == "1" ]]; then
    echo "Waiting $CAPTURE_DELAY_SECONDS seconds before auto-capturing ios-native-ui-$screen.png"
    sleep "$CAPTURE_DELAY_SECONDS"
  else
    echo "Confirm the native app is showing: $screen"
    echo "If the session is not authenticated yet, log in once, rerun this helper, and continue."
    echo "Review focus above must be visible. Press Enter to capture ios-native-ui-$screen.png"
    read -r _
  fi
  xcrun simctl io "$UDID" screenshot "$OUTPUT_DIR/ios-native-ui-$screen.png"
done

echo ""
echo "[5b/6] Capture required iPad regular screens"
IPAD_SCREENS=(
${ipadScreenLines}
)

for screen in "\${IPAD_SCREENS[@]}"; do
  case "$screen" in
${ipadPromptCase}
  esac
  echo ""
  echo "Launching native iPad app with QWISH_CAPTURE_TARGET=$screen"
  SIMCTL_CHILD_QWISH_API_BASE_URL="$BACKEND_URL" \\
    SIMCTL_CHILD_QWISH_CAPTURE_TARGET="$screen" \\
    xcrun simctl launch --terminate-running-process "$IPAD_UDID" "$BUNDLE_ID"
  if [[ "$AUTO_CAPTURE" == "1" ]]; then
    echo "Waiting $CAPTURE_DELAY_SECONDS seconds before auto-capturing ios-native-ui-ipad-$screen.png"
    sleep "$CAPTURE_DELAY_SECONDS"
  else
    echo "Confirm the iPad regular layout is showing: $screen"
    echo "The sidebar must be visible; this must not be a phone-scaled bottom-tab layout."
    echo "Press Enter to capture ios-native-ui-ipad-$screen.png"
    read -r _
  fi
  xcrun simctl io "$IPAD_UDID" screenshot "$OUTPUT_DIR/ios-native-ui-ipad-$screen.png"
done

echo "[6/6] Next steps"
/usr/bin/python3 - <<'PY'
import json
import os
from pathlib import Path

manifest_path = Path(os.environ["SESSION_MANIFEST"])
manifest = json.loads(manifest_path.read_text())
manifest["completedAt"] = os.popen('date -u +"%Y-%m-%dT%H:%M:%SZ"').read().strip()
files = sorted(p.name for p in Path(os.environ["OUTPUT_DIR"]).glob("ios-native-ui-*.png"))
manifest["screenshotsCaptured"] = len(files)
manifest["screenshotFiles"] = files
manifest_path.write_text(json.dumps(manifest, indent=2) + "\\n")
PY
cat <<'EOF'
Bind SHA256 values into ios-native-ui-launch-readiness.json after reviewing the 12 compact screenshots and 3 iPad regular screenshots:

${bindingCommand}

Then fill nativeRun metadata for the same native screenshot run, and fill each
screenReviews.<screen> / ipadScreenReviews.<screen> with reviewed=true,
screenshotSha256, and a concrete operatorNote. Then run:

npm run ios:native-ui-evidence -- \\
  --operator "<operator>" \\
  --device "<iPhone simulator/device>" \\
  --base-url "<backend URL>" \\
  --screenshots-dir ${rel(captureDir)} \\
  --operator-checklist docs/prelaunch/ios-native-ui-operator-checklist-${args.dateLabel}.md \\
  --report docs/prelaunch/ios-native-ui-evidence-${args.dateLabel}.json \\
  --json

This capture script is not launch evidence by itself.
EOF
`;
}

function renderMarkdown(pack) {
  const lines = [
    '# iOS Native UI Capture Pack',
    '',
    `Generated at: ${pack.createdAt}`,
    `Status: ${pack.status.toUpperCase()}`,
    `Capture shell: ${pack.captureShell}`,
    `Capture mode: ${pack.autoCapture ? `auto after ${pack.captureDelaySeconds}s` : 'prompted manual confirmation'}`,
    `Capture directory: ${pack.captureDir}`,
    `Operator checklist: ${pack.operatorChecklist}`,
    `Launch readiness file: ${pack.launchReadinessFile}`,
    `Capture session manifest: ${pack.sessionManifest}`,
    `SHA256 binding helper: ${pack.readinessBindingHelper}`,
    '',
    'This pack does not satisfy `ios:gate`. It only prepares the exact native screenshot capture workflow for a full-Xcode machine.',
    '',
    '## Xcode Probe',
    '',
    `- Ready: ${pack.xcodeProbe.ok ? 'yes' : 'no'}`,
    `- Developer directory: ${pack.xcodeProbe.developerDir || '-'}`,
    `- Version: ${pack.xcodeProbe.version || '-'}`,
    `- Project schemes: ${(pack.xcodeProbe.project?.schemes || []).join(', ') || '-'}`,
    `- Matching simulator: ${pack.xcodeProbe.simulators?.some(item => item.exactMatch) ? 'yes' : 'no'}`,
    '',
  ];
  if (pack.xcodeProbe.errors.length) {
    lines.push('## Probe Errors', '');
    for (const error of pack.xcodeProbe.errors) lines.push(`- ${error}`);
    lines.push('');
  }
  lines.push(
    '## Operator Command',
    '',
    '```bash',
    `bash ${pack.captureShell}`,
    '```',
    '',
    'Set `QWISH_IOS_AUTO_CAPTURE=1` and optionally `QWISH_IOS_CAPTURE_DELAY=<seconds>` when running the shell to override the generated mode. Auto-capture only writes PNGs faster; the readiness JSON remains fail-closed until human review fills checks, defects, same-run confirmations, and per-screen notes.',
    '',
    '## Operator Checklist',
    '',
    `- ${pack.operatorChecklist}`,
    '',
    '## Required Screenshots',
    '',
    ...REQUIRED_SCREENS.map(screen => `- ${pack.captureDir}/ios-native-ui-${screen}.png`),
    ...REQUIRED_IPAD_SCREENS.map(screen => `- ${pack.captureDir}/ios-native-ui-ipad-${screen}.png`),
    `- ${pack.captureDir}/ios-native-ui-launch-readiness.json`,
    `- ${pack.captureDir}/ios-native-ui-capture-session.json`,
    '',
    '## Capture Session Manifest',
    '',
    'The shell helper writes `ios-native-ui-capture-session.json` with the native run id, git commit, app build label, backend URL, simulator devices/UDIDs, and capture start/end timestamps. The SHA256 helper uses it to prefill `nativeRun` metadata while keeping `sameNativeRunConfirmed`, `allScreenshotsFromSameRunConfirmed`, `ok`, `checks`, and `defects` fail-closed for human review.',
    '',
    '## SHA256 Binding Helper',
    '',
    'Run this after the 12 compact native screenshots and 3 iPad regular screenshots are real and reviewed. It refuses empty files, text placeholders, invalid PNG signatures, compact screenshots below 320x568, iPad regular screenshots below 768x1024, and duplicate screenshot content reused across screens before binding SHA256 values. It writes only `screenReviews.<screen>.screenshotSha256` and `ipadScreenReviews.<screen>.screenshotSha256` values, initializes/preserves `nativeRun` metadata, and preserves fail-closed `ok`, `checks`, `defects`, `reviewed`, same-run confirmations, and operator notes until the human review is complete.',
    '',
    '```bash',
    `node ${pack.readinessBindingHelper}`,
    '```',
    '',
    '## Final Evidence Command',
    '',
    '```bash',
    'npm run ios:native-ui-evidence -- \\',
    '  --operator "<operator>" \\',
    '  --device "<iPhone simulator/device>" \\',
    '  --base-url "<backend URL>" \\',
    `  --screenshots-dir ${pack.captureDir} \\`,
    `  --operator-checklist docs/prelaunch/ios-native-ui-operator-checklist-${pack.dateLabel}.md \\`,
    `  --report docs/prelaunch/ios-native-ui-evidence-${pack.dateLabel}.json \\`,
    '  --json',
    '```',
    '',
  );
  return `${lines.join('\n')}\n`;
}

export async function prepareIosNativeUiCapturePack(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  await mkdir(args.outputDir, { recursive: true });
  const date = args.dateLabel;
  const captureDir = path.join(args.outputDir, `ios-native-ui-screenshots-${date}`);
  await mkdir(captureDir, { recursive: true });
  const reportFile = path.join(args.outputDir, `ios-native-ui-capture-pack-${date}.json`);
  const markdownFile = path.join(args.outputDir, `ios-native-ui-capture-pack-${date}.md`);
  const captureShell = path.join(args.outputDir, `ios-native-ui-capture-${date}.sh`);
  const readinessBindingHelper = path.join(args.outputDir, `ios-native-ui-bind-readiness-${date}.mjs`);
  const operatorChecklist = path.join(args.outputDir, `ios-native-ui-operator-checklist-${date}.md`);
  const launchReadinessFile = path.join(captureDir, 'ios-native-ui-launch-readiness.json');
  const sessionManifest = path.join(captureDir, 'ios-native-ui-capture-session.json');
  const xcodeProbe = await probeXcode(args);
  const backendUrlOk = validHttpsUrl(args.backendUrl);
  const readinessAlreadyExists = await exists(launchReadinessFile);
  let readinessDraftWritten = false;
  let readinessDraftPreserved = false;
  if (readinessAlreadyExists && !args.forceReadiness) {
    readinessDraftPreserved = true;
  } else {
    await writeFile(launchReadinessFile, `${JSON.stringify(nativeUiTemplate({
      ...args,
      nativeUiScreenshotSet: rel(captureDir),
    }), null, 2)}\n`);
    readinessDraftWritten = true;
  }
  const operatorChecklistAlreadyExists = await exists(operatorChecklist);
  let operatorChecklistWritten = false;
  let operatorChecklistPreserved = false;
  if (operatorChecklistAlreadyExists) {
    operatorChecklistPreserved = true;
  } else {
    await writeFile(operatorChecklist, markdownNativeUiChecklist({
      operator: args.operator,
      device: args.device,
      baseUrl: args.backendUrl,
      screenshotsDir: captureDir,
      checklistFile: operatorChecklist,
    }));
    operatorChecklistWritten = true;
  }
  const pack = {
    ok: xcodeProbe.ok && backendUrlOk,
    status: xcodeProbe.ok && backendUrlOk ? 'ready-for-native-ui-capture' : 'blocked-before-native-ui-capture',
    createdAt: new Date().toISOString(),
    reportFile: rel(reportFile),
    markdownFile: rel(markdownFile),
    captureShell: rel(captureShell),
    readinessBindingHelper: rel(readinessBindingHelper),
    operatorChecklist: rel(operatorChecklist),
    captureDir: rel(captureDir),
    launchReadinessFile: rel(launchReadinessFile),
    sessionManifest: rel(sessionManifest),
    notLaunchEvidence: true,
    replacesNativeUiEvidence: false,
    requiresFullXcode: true,
    requiresHumanNavigation: !args.autoCapture,
    requiresHumanReview: true,
    supportsAutomatedScreenshots: true,
    autoCapture: args.autoCapture,
    captureDelaySeconds: args.captureDelay,
    supportsCaptureTargetLaunch: true,
    requiresLaunchReadiness: true,
    readinessDraftWritten,
    readinessDraftPreserved,
    operatorChecklistWritten,
    operatorChecklistPreserved,
    forceReadiness: args.forceReadiness,
    operator: args.operator || null,
    device: args.device,
    ipadDevice: args.ipadDevice,
    backendUrl: args.backendUrl || null,
    backendUrlOk,
    scheme: args.scheme,
    configuration: args.configuration,
    dateLabel: date,
    requiredScreens: REQUIRED_SCREENS,
    requiredIpadScreens: REQUIRED_IPAD_SCREENS,
    requiredScreenshots: REQUIRED_SCREENS.length + REQUIRED_IPAD_SCREENS.length,
    xcodeProbe,
    nextCommands: [
      `bash ${rel(captureShell)}`,
      `node ${rel(readinessBindingHelper)}`,
      `npm run ios:native-ui-evidence -- --operator "${args.operator || 'NG'}" --device "${args.device}" --base-url ${args.backendUrl || '<HTTPS_BACKEND_URL>'} --screenshots-dir ${rel(captureDir)} --operator-checklist docs/prelaunch/ios-native-ui-operator-checklist-${date}.md --report docs/prelaunch/ios-native-ui-evidence-${date}.json --json`,
      'npm run ios:gate -- --json',
    ],
    errors: [
      backendUrlOk ? '' : 'backend URL must be a real HTTPS URL and must not be an example placeholder',
      ...xcodeProbe.errors,
    ].filter(Boolean),
  };

  await writeFile(captureShell, renderCaptureShell(args, captureDir, readinessBindingHelper));
  await chmod(captureShell, 0o755);
  await writeFile(readinessBindingHelper, renderReadinessBindingHelper(args, captureDir));
  await chmod(readinessBindingHelper, 0o755);
  await writeFile(reportFile, `${JSON.stringify(pack, null, 2)}\n`);
  await writeFile(markdownFile, renderMarkdown(pack));
  return pack;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const result = await prepareIosNativeUiCapturePack();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(`[${result.status.toUpperCase()}] iOS native UI capture pack written: ${result.markdownFile}`);
    }
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[ios-native-ui-capture-pack] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
