#!/usr/bin/env node
import { access, open, readFile, stat, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const REVIEW_DIR = path.join(ROOT, 'docs/prelaunch/ios-animation-review-2026-06-13');
const QUALITY_FILE = path.join(REVIEW_DIR, 'ios-animation-visual-quality.json');
const SESSION_MANIFEST_FILE = path.join(REVIEW_DIR, 'ios-animation-capture-session.json');
const REVIEW_FILES = {
  "movement": "ios-animation-movement",
  "capture": "ios-animation-capture",
  "battle": "ios-animation-battle",
  "gacha": "ios-animation-gacha"
};
const REVIEW_EXTENSIONS = [".mp4",".mov",".png",".jpg",".jpeg"];
const MIN_REVIEW_IMAGE_WIDTH = 320;
const MIN_REVIEW_IMAGE_HEIGHT = 240;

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

function usableString(value) {
  return typeof value === 'string'
    && value.trim().length > 0
    && !value.includes('<')
    && !value.includes('>');
}

function reviewMediaType(extension) {
  const ext = String(extension || '').toLowerCase();
  if (ext === '.png' || ext === '.jpg' || ext === '.jpeg') return 'image';
  if (ext === '.mp4' || ext === '.mov') return 'video';
  return 'unknown';
}

function validateReviewHeader(extension, header) {
  const ext = String(extension || '').toLowerCase();
  if (ext === '.png') {
    const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    return header.length >= pngSignature.length && header.subarray(0, pngSignature.length).equals(pngSignature)
      ? null
      : 'invalid PNG signature';
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    return header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff
      ? null
      : 'invalid JPEG signature';
  }
  if (ext === '.mp4' || ext === '.mov') {
    return header.length >= 12 && header.subarray(4, 8).toString('ascii') === 'ftyp'
      ? null
      : `invalid ${ext.slice(1).toUpperCase()} signature`;
  }
  return `unsupported review extension: ${extension}`;
}

async function readReviewHeader(file) {
  const handle = await open(file, 'r');
  try {
    const buffer = Buffer.alloc(32);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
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

async function reviewFileState(file) {
  const extension = path.extname(file).toLowerCase();
  const mediaType = reviewMediaType(extension);
  try {
    const fileStat = await stat(file);
    if (!fileStat.isFile()) {
      return { file, exists: true, valid: false, extension, mediaType, bytes: 0, sha256: null, width: 0, height: 0, error: 'review path is not a file' };
    }
    const fileBytes = await readFile(file);
    const digest = sha256(fileBytes);
    const header = await readReviewHeader(file);
    const signatureError = fileStat.size > 0 ? validateReviewHeader(extension, header) : 'review file is empty';
    const dimensions = signatureError === null && mediaType === 'image' ? await imageDimensions(file) : { width: 0, height: 0 };
    const dimensionsOk = mediaType === 'video'
      ? signatureError === null
      : dimensions.width >= MIN_REVIEW_IMAGE_WIDTH && dimensions.height >= MIN_REVIEW_IMAGE_HEIGHT;
    const dimensionError = signatureError === null && mediaType === 'image' && !dimensionsOk
      ? `review image is too small: expected at least ${MIN_REVIEW_IMAGE_WIDTH}x${MIN_REVIEW_IMAGE_HEIGHT}, got ${dimensions.width}x${dimensions.height}`
      : null;
    const error = signatureError || dimensionError;
    return {
      file,
      exists: true,
      valid: error === null,
      extension,
      mediaType,
      bytes: fileStat.size,
      sha256: digest,
      width: dimensions.width,
      height: dimensions.height,
      error,
    };
  } catch (err) {
    if (err?.code === 'ENOENT') {
      return { file, exists: false, valid: false, extension, mediaType, bytes: 0, sha256: null, width: 0, height: 0, error: null };
    }
    return { file, exists: false, valid: false, extension, mediaType, bytes: 0, sha256: null, width: 0, height: 0, error: err?.message || String(err) };
  }
}

async function findReviewState(basename) {
  let firstExisting = null;
  for (const extension of REVIEW_EXTENSIONS) {
    const file = path.join(REVIEW_DIR, `${basename}${extension}`);
    const state = await reviewFileState(file);
    if (state.exists && !firstExisting) firstExisting = state;
    if (state.valid) return state;
  }
  return firstExisting;
}

function duplicateReviewGroups(states) {
  const byHash = new Map();
  for (const [review, state] of Object.entries(states)) {
    if (!state?.valid || !state.sha256) continue;
    const group = byHash.get(state.sha256) || [];
    group.push(review);
    byHash.set(state.sha256, group);
  }
  return [...byHash.values()].filter(group => group.length > 1).map(group => group.sort());
}

async function readJsonIfExists(file) {
  if (!(await exists(file))) return null;
  return JSON.parse(await readFile(file, 'utf8'));
}

const sessionManifest = await readJsonIfExists(SESSION_MANIFEST_FILE);
const quality = JSON.parse(await readFile(QUALITY_FILE, 'utf8'));
quality.fileReviews = quality.fileReviews && typeof quality.fileReviews === 'object'
  ? quality.fileReviews
  : {};
quality.requiredCaptureMetadata = [
  "nativeRunSessionId",
  "device",
  "renderer",
  "reviewDir",
  "appBuild",
  "appCommit",
  "screenScale",
  "captureSource",
  "startedAt",
  "completedAt",
  "sameNativeRunConfirmed",
  "reducedMotionFallbackReviewed"
];
quality.capture = quality.capture && typeof quality.capture === 'object'
  ? quality.capture
  : {};
quality.capture.nativeRunSessionId = usableString(quality.capture.nativeRunSessionId)
  ? quality.capture.nativeRunSessionId
  : (usableString(sessionManifest?.captureRunId) ? sessionManifest.captureRunId : '<stable id from this simulator/device recording run>');
quality.capture.device = usableString(quality.capture.device)
  ? quality.capture.device
  : (usableString(sessionManifest?.device) ? sessionManifest.device : "iPhone 15 Pro / Xcode native simulator");
quality.capture.renderer = usableString(quality.capture.renderer)
  ? quality.capture.renderer
  : (usableString(sessionManifest?.renderer) ? sessionManifest.renderer : "SwiftUI Canvas");
quality.capture.reviewDir = usableString(quality.capture.reviewDir) ? quality.capture.reviewDir : rel(REVIEW_DIR);
quality.capture.appBuild = usableString(quality.capture.appBuild)
  ? quality.capture.appBuild
  : (usableString(sessionManifest?.appBuild) ? sessionManifest.appBuild : '<bundle version/build>');
quality.capture.appCommit = usableString(quality.capture.appCommit)
  ? quality.capture.appCommit
  : (usableString(sessionManifest?.gitCommit) ? sessionManifest.gitCommit : '<git commit hash of reviewed native build>');
if (typeof quality.capture.screenScale !== 'number') quality.capture.screenScale = null;
quality.capture.captureSource = usableString(quality.capture.captureSource)
  && (!sessionManifest || quality.capture.captureSource !== "Xcode native capture on iPhone 15 Pro / Xcode native simulator")
  ? quality.capture.captureSource
  : (usableString(sessionManifest?.captureSource) ? sessionManifest.captureSource : "Xcode native capture on iPhone 15 Pro / Xcode native simulator");
if (!quality.capture.startedAt) quality.capture.startedAt = sessionManifest?.startedAt || null;
if (!quality.capture.completedAt) quality.capture.completedAt = sessionManifest?.completedAt || null;
if (quality.capture.sameNativeRunConfirmed !== true) quality.capture.sameNativeRunConfirmed = false;
if (quality.capture.reducedMotionFallbackReviewed !== true) quality.capture.reducedMotionFallbackReviewed = false;
quality.sha256Binding = {
  notLaunchEvidence: true,
  replacesAnimationEvidence: false,
  boundAt: new Date().toISOString(),
  helper: rel(fileURLToPath(import.meta.url)),
  reviewDir: rel(REVIEW_DIR),
  sessionManifest: sessionManifest ? rel(SESSION_MANIFEST_FILE) : null,
};

const bound = [];
const missing = [];
const invalid = [];
const reviewStates = {};
for (const [review, basename] of Object.entries(REVIEW_FILES)) {
  const state = await findReviewState(basename);
  if (!state) {
    missing.push(`${basename}{${REVIEW_EXTENSIONS.join(',')}}`);
    continue;
  }
  reviewStates[review] = state;
  if (!state.valid) {
    invalid.push({
      review,
      file: rel(state.file),
      error: state.error || 'invalid native animation review media',
      bytes: state.bytes,
      mediaType: state.mediaType,
      width: state.width,
      height: state.height,
    });
    continue;
  }
}
const duplicateReviews = duplicateReviewGroups(reviewStates);

if (missing.length || invalid.length || duplicateReviews.length) {
  console.error(JSON.stringify({
    ok: false,
    status: missing.length ? 'missing-native-animation-review-media' : 'invalid-native-animation-review-media',
    reviewDir: rel(REVIEW_DIR),
    missing,
    invalid,
    duplicateReviews,
  }, null, 2));
  process.exit(1);
}

for (const [review, state] of Object.entries(reviewStates)) {
  const previous = quality.fileReviews[review] && typeof quality.fileReviews[review] === 'object'
    ? quality.fileReviews[review]
    : {};
  quality.fileReviews[review] = {
    reviewed: previous.reviewed === true,
    sha256: state.sha256,
    operatorNote: typeof previous.operatorNote === 'string' ? previous.operatorNote : '',
  };
  bound.push({
    review,
    file: rel(state.file),
    sha256: state.sha256,
    mediaType: state.mediaType,
    bytes: state.bytes,
    width: state.width,
    height: state.height,
  });
}

await writeFile(QUALITY_FILE, `${JSON.stringify(quality, null, 2)}\n`);
console.log(JSON.stringify({
  ok: true,
  status: 'sha256-bound',
  notLaunchEvidence: true,
  replacesAnimationEvidence: false,
  qualityFile: rel(QUALITY_FILE),
  sessionManifest: sessionManifest ? rel(SESSION_MANIFEST_FILE) : null,
  bound,
  next: 'Set capture metadata, reviewed=true, operatorNote, checks=true, defects=false, and ok=true only after real native animation visual review is complete, then run npm run ios:animation-evidence.',
}, null, 2));
