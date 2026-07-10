#!/usr/bin/env node
import { access, readFile, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HELPER_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_CANDIDATES = [path.resolve(HELPER_DIR, '../..'), process.cwd()];
const ROOT = ROOT_CANDIDATES.find(candidate => existsSync(path.join(candidate, 'package.json'))) || ROOT_CANDIDATES[0];
const CAPTURE_DIR = path.join(ROOT, 'docs/prelaunch/ios-native-ui-screenshots-2026-07-10');
const READINESS_FILE = path.join(CAPTURE_DIR, 'ios-native-ui-launch-readiness.json');
const SESSION_MANIFEST_FILE = path.join(CAPTURE_DIR, 'ios-native-ui-capture-session.json');
const SCREENSHOT_FILES = {
  "login": "ios-native-ui-login.png",
  "home": "ios-native-ui-home.png",
  "warehouse": "ios-native-ui-warehouse.png",
  "wild": "ios-native-ui-wild.png",
  "gacha": "ios-native-ui-gacha.png",
  "gacha-single": "ios-native-ui-gacha-single.png",
  "gacha-ten": "ios-native-ui-gacha-ten.png",
  "shop": "ios-native-ui-shop.png",
  "shop-membership": "ios-native-ui-shop-membership.png",
  "shop-coins": "ios-native-ui-shop-coins.png",
  "shop-starshop": "ios-native-ui-shop-starshop.png",
  "profile": "ios-native-ui-profile.png"
};
const IPAD_SCREENSHOT_FILES = {
  "home": "ios-native-ui-ipad-home.png",
  "gacha": "ios-native-ui-ipad-gacha.png",
  "shop": "ios-native-ui-ipad-shop.png"
};
const MIN_IOS_SCREENSHOT_WIDTH = 320;
const MIN_IOS_SCREENSHOT_HEIGHT = 568;
const MIN_IPAD_SCREENSHOT_WIDTH = 768;
const MIN_IPAD_SCREENSHOT_HEIGHT = 1024;
const REQUIRED_NATIVE_RUN_METADATA = [
  "nativeRunSessionId",
  "device",
  "baseUrl",
  "appBuild",
  "appCommit",
  "screenshotSet",
  "startedAt",
  "completedAt",
  "sameNativeRunConfirmed",
  "allScreenshotsFromSameRunConfirmed"
];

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
        ? `screenshot dimensions below ${minWidth}x${minHeight}`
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
  : (usableString(sessionManifest?.device) ? sessionManifest.device : "iPhone simulator pending Xcode 26");
readiness.nativeRun.baseUrl = usableString(readiness.nativeRun.baseUrl)
  ? readiness.nativeRun.baseUrl
  : (usableString(sessionManifest?.backendUrl) ? sessionManifest.backendUrl : "https://qwish.example.com");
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

await writeFile(READINESS_FILE, `${JSON.stringify(readiness, null, 2)}\n`);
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
