#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { open, readFile, stat, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const screenshotDir = path.join(ROOT, "docs/prelaunch/ios-app-store-screenshots-2026-06-13");
const readinessFile = path.join(ROOT, "docs/prelaunch/ios-app-store-review-2026-06-13/ios-app-store-submission-readiness.json");
const sessionManifestFile = path.join(ROOT, "docs/prelaunch/ios-app-store-review-2026-06-13/ios-app-store-submission-session.json");
const SCREENSHOT_SPECS = {
  iphone: { prefix: 'qwish-screenshot', reviewKey: 'screenshotReviews', width: 1290, height: 2796 },
  ipad: { prefix: 'qwish-ipad-screenshot', reviewKey: 'ipadScreenshotReviews', width: 2064, height: 2752 },
};

async function sha256(file) {
  const buffer = await readFile(file);
  return createHash('sha256').update(buffer).digest('hex');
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

async function readFileHeader(file) {
  const handle = await open(file, 'r');
  try {
    const buffer = Buffer.alloc(16);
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

async function imageDimensions(file) {
  try {
    const { stdout } = await execFilePromise('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file], { timeout: 10000 });
    const width = Number(stdout.match(/pixelWidth:\s*([0-9.]+)/)?.[1] || 0);
    const height = Number(stdout.match(/pixelHeight:\s*([0-9.]+)/)?.[1] || 0);
    return { width, height };
  } catch {
    return { width: 0, height: 0 };
  }
}

async function screenshotState(file, spec) {
  try {
    const fileStat = await stat(file);
    if (!fileStat.isFile()) {
      return { file, ok: false, bytes: 0, sha256: null, width: 0, height: 0, error: 'screenshot path is not a file' };
    }
    const header = await readFileHeader(file);
    const validSignature = fileStat.size > 0 && hasPngSignature(header);
    const dimensions = validSignature ? await imageDimensions(file) : { width: 0, height: 0 };
    const dimensionsOk = dimensions.width === spec.width && dimensions.height === spec.height;
    const error = !validSignature
      ? 'invalid PNG signature'
      : !dimensionsOk
        ? `expected ${spec.width}x${spec.height}, got ${dimensions.width}x${dimensions.height}`
        : null;
    return {
      file,
      ok: error === null,
      bytes: fileStat.size,
      sha256: error === null ? await sha256(file) : null,
      width: dimensions.width,
      height: dimensions.height,
      error,
    };
  } catch (err) {
    if (err?.code === 'ENOENT') {
      return { file, ok: false, bytes: 0, sha256: null, width: 0, height: 0, error: 'missing screenshot file' };
    }
    return { file, ok: false, bytes: 0, sha256: null, width: 0, height: 0, error: err?.message || String(err) };
  }
}

async function readJsonIfExists(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    if (err && err.code === 'ENOENT') return null;
    throw err;
  }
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

const sessionManifest = await readJsonIfExists(sessionManifestFile);
const payload = JSON.parse(await readFile(readinessFile, 'utf8'));
payload.submissionRun = payload.submissionRun || {};
payload.requiredSubmissionMetadata = [
  "submissionRunSessionId",
  "backendUrl",
  "appBuild",
  "appCommit",
  "screenshotSet",
  "privacyLabelsVersion",
  "reviewNotesVersion",
  "startedAt",
  "completedAt",
  "appStoreConnectDraftConfirmed",
  "screenshotsFromSameBuildConfirmed",
  "reviewNotesMatchBackendConfirmed",
  "privacyLabelsReviewedForThisSubmission"
];
payload.submissionRun.submissionRunSessionId = usableString(payload.submissionRun.submissionRunSessionId)
  ? payload.submissionRun.submissionRunSessionId
  : (usableString(sessionManifest?.submissionRunSessionId) ? sessionManifest.submissionRunSessionId : '<stable id for this App Store submission review run>');
payload.submissionRun.backendUrl = usableString(payload.submissionRun.backendUrl)
  ? payload.submissionRun.backendUrl
  : (usableString(sessionManifest?.backendUrl) ? sessionManifest.backendUrl : "https://metal-ways-hunt.loca.lt");
payload.submissionRun.appBuild = usableString(payload.submissionRun.appBuild)
  ? payload.submissionRun.appBuild
  : (usableString(sessionManifest?.appBuild) ? sessionManifest.appBuild : '<bundle version/build>');
payload.submissionRun.appCommit = usableString(payload.submissionRun.appCommit)
  ? payload.submissionRun.appCommit
  : (usableString(sessionManifest?.appCommit) ? sessionManifest.appCommit : '<git commit hash of submitted native build>');
payload.submissionRun.screenshotSet = usableString(payload.submissionRun.screenshotSet)
  ? payload.submissionRun.screenshotSet
  : (usableString(sessionManifest?.screenshotSet) ? sessionManifest.screenshotSet : "docs/prelaunch/ios-app-store-screenshots-2026-06-13");
payload.submissionRun.privacyLabelsVersion = Number(payload.submissionRun.privacyLabelsVersion || sessionManifest?.privacyLabelsVersion || 1);
payload.submissionRun.reviewNotesVersion = usableString(payload.submissionRun.reviewNotesVersion)
  ? payload.submissionRun.reviewNotesVersion
  : (usableString(sessionManifest?.reviewNotesVersion) ? sessionManifest.reviewNotesVersion : '<App Store Connect draft/review notes version>');
payload.submissionRun.startedAt = payload.submissionRun.startedAt || sessionManifest?.startedAt || null;
payload.submissionRun.completedAt = payload.submissionRun.completedAt || sessionManifest?.completedAt || null;
payload.submissionRun.appStoreConnectDraftConfirmed = payload.submissionRun.appStoreConnectDraftConfirmed === true;
payload.submissionRun.screenshotsFromSameBuildConfirmed = payload.submissionRun.screenshotsFromSameBuildConfirmed === true;
payload.submissionRun.reviewNotesMatchBackendConfirmed = payload.submissionRun.reviewNotesMatchBackendConfirmed === true;
payload.submissionRun.privacyLabelsReviewedForThisSubmission = payload.submissionRun.privacyLabelsReviewedForThisSubmission === true;
payload.screenshotReviews = payload.screenshotReviews || {};
payload.ipadScreenshotReviews = payload.ipadScreenshotReviews || {};
payload.sha256Binding = {
  notLaunchEvidence: true,
  replacesAppStoreEvidence: false,
  boundAt: new Date().toISOString(),
  helper: rel(fileURLToPath(import.meta.url)),
  screenshotDir: rel(screenshotDir),
  sessionManifest: sessionManifest ? rel(sessionManifestFile) : null,
};

const invalid = [];
const states = [];
const duplicateScreenshots = [];
const seenSha256 = new Map();
for (const index of [1, 2, 3, 4, 5]) {
  for (const [device, spec] of Object.entries(SCREENSHOT_SPECS)) {
    const file = path.join(screenshotDir, `${spec.prefix}-${index}.png`);
    const state = await screenshotState(file, spec);
    const reviewKey = spec.reviewKey;
    states.push({ device, index, ...state, file: rel(file) });
    if (!state.ok) {
      invalid.push({
        device,
        index,
        file: rel(file),
        bytes: state.bytes,
        width: state.width,
        height: state.height,
        error: state.error,
      });
    }
    if (state.ok && seenSha256.has(state.sha256)) {
      duplicateScreenshots.push({
        device,
        index,
        file: rel(file),
        sha256: state.sha256,
        duplicateOf: seenSha256.get(state.sha256),
      });
    } else if (state.ok) {
      seenSha256.set(state.sha256, { device, index, file: rel(file) });
    }
    payload[reviewKey][String(index)] = {
      reviewed: payload[reviewKey][String(index)]?.reviewed === true,
      sha256: state.sha256 || payload[reviewKey][String(index)]?.sha256 || `<sha256 of ${spec.prefix}-${index}.png>`,
      operatorNote: payload[reviewKey][String(index)]?.operatorNote || '',
    };
  }
}

if (invalid.length) {
  console.error(JSON.stringify({
    ok: false,
    status: 'invalid-ios-app-store-screenshots',
    screenshotDir: rel(screenshotDir),
    invalid,
  }, null, 2));
  process.exit(1);
}

if (duplicateScreenshots.length) {
  console.error(JSON.stringify({
    ok: false,
    status: 'duplicate-ios-app-store-screenshots',
    screenshotDir: rel(screenshotDir),
    duplicateScreenshots,
  }, null, 2));
  process.exit(1);
}

for (const index of [1, 2, 3, 4, 5]) {
  const iphone = states.find(state => state.device === 'iphone' && state.index === index);
  const ipad = states.find(state => state.device === 'ipad' && state.index === index);
  payload.screenshotReviews[String(index)] = {
    reviewed: payload.screenshotReviews[String(index)]?.reviewed === true,
    sha256: iphone.sha256,
    operatorNote: payload.screenshotReviews[String(index)]?.operatorNote || '',
  };
  payload.ipadScreenshotReviews[String(index)] = {
    reviewed: payload.ipadScreenshotReviews[String(index)]?.reviewed === true,
    sha256: ipad.sha256,
    operatorNote: payload.ipadScreenshotReviews[String(index)]?.operatorNote || '',
  };
}

payload.template = payload.template !== false;
payload.notLaunchEvidence = payload.ok !== true;
await writeFile(readinessFile, `${JSON.stringify(payload, null, 2)}\n`);

console.log(`[OK] Bound screenshot SHA256 values into ${path.relative(ROOT, readinessFile)}`);
console.log('Review fields remain fail-closed until reviewed=true/operatorNote/submissionRun confirmations are filled by a human.');
