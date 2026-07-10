#!/usr/bin/env node
import { access, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const REVIEW_DIR = path.join(ROOT, 'docs/prelaunch/ios-animation-review-2026-06-06');
const QUALITY_FILE = path.join(REVIEW_DIR, 'ios-animation-visual-quality.json');
const REVIEW_FILES = {
  "movement": "ios-animation-movement",
  "capture": "ios-animation-capture",
  "battle": "ios-animation-battle",
  "gacha": "ios-animation-gacha"
};
const REVIEW_EXTENSIONS = [".mp4",".mov",".png",".jpg",".jpeg"];

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function findReviewFile(basename) {
  for (const extension of REVIEW_EXTENSIONS) {
    const file = path.join(REVIEW_DIR, `${basename}${extension}`);
    if (await exists(file)) return file;
  }
  return null;
}

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function rel(file) {
  return path.relative(ROOT, file).split(path.sep).join('/');
}

const quality = JSON.parse(await readFile(QUALITY_FILE, 'utf8'));
quality.fileReviews = quality.fileReviews && typeof quality.fileReviews === 'object'
  ? quality.fileReviews
  : {};
quality.sha256Binding = {
  notLaunchEvidence: true,
  replacesAnimationEvidence: false,
  boundAt: new Date().toISOString(),
  helper: rel(fileURLToPath(import.meta.url)),
  reviewDir: rel(REVIEW_DIR),
};

const bound = [];
const missing = [];
for (const [review, basename] of Object.entries(REVIEW_FILES)) {
  const file = await findReviewFile(basename);
  if (!file) {
    missing.push(`${basename}{${REVIEW_EXTENSIONS.join(',')}}`);
    continue;
  }
  const digest = sha256(await readFile(file));
  const previous = quality.fileReviews[review] && typeof quality.fileReviews[review] === 'object'
    ? quality.fileReviews[review]
    : {};
  quality.fileReviews[review] = {
    reviewed: previous.reviewed === true,
    sha256: digest,
    operatorNote: typeof previous.operatorNote === 'string' ? previous.operatorNote : '',
  };
  bound.push({ review, file: rel(file), sha256: digest });
}

if (missing.length) {
  console.error(JSON.stringify({
    ok: false,
    status: 'missing-native-animation-review-media',
    reviewDir: rel(REVIEW_DIR),
    missing,
  }, null, 2));
  process.exit(1);
}

await writeFile(QUALITY_FILE, `${JSON.stringify(quality, null, 2)}\n`);
console.log(JSON.stringify({
  ok: true,
  status: 'sha256-bound',
  notLaunchEvidence: true,
  replacesAnimationEvidence: false,
  qualityFile: rel(QUALITY_FILE),
  bound,
  next: 'Set reviewed=true, operatorNote, checks=true, defects=false, and ok=true only after real native animation visual review is complete, then run npm run ios:animation-evidence.',
}, null, 2));
