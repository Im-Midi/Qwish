#!/usr/bin/env node
import { access, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const REVIEW_DIR = path.join(ROOT, 'docs/prelaunch/ios-storekit-review-2026-06-06');
const READINESS_FILE = path.join(REVIEW_DIR, 'ios-storekit-launch-readiness.json');
const REVIEW_FILES = {
  "productFetch": "ios-storekit-product-fetch",
  "membershipPurchase": "ios-storekit-membership-purchase",
  "coinPackPurchase": "ios-storekit-coin-pack-purchase",
  "starShopPurchase": "ios-storekit-starshop-purchase",
  "renameCardPurchase": "ios-storekit-rename-card-purchase",
  "restorePurchase": "ios-storekit-restore-purchase",
  "backendVerification": "ios-storekit-backend-verification"
};
const REVIEW_EXTENSIONS = [".json",".png",".jpg",".jpeg",".mp4",".mov"];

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

const readiness = JSON.parse(await readFile(READINESS_FILE, 'utf8'));
readiness.fileReviews = readiness.fileReviews && typeof readiness.fileReviews === 'object'
  ? readiness.fileReviews
  : {};
readiness.sha256Binding = {
  notLaunchEvidence: true,
  replacesStoreKitEvidence: false,
  boundAt: new Date().toISOString(),
  helper: rel(fileURLToPath(import.meta.url)),
  reviewDir: rel(REVIEW_DIR),
};

const bound = [];
const missing = [];
for (const [review, basename] of Object.entries(REVIEW_FILES)) {
  const file = await findReviewFile(basename);
  if (!file) {
    missing.push(basename);
    continue;
  }
  const digest = sha256(await readFile(file));
  const previous = readiness.fileReviews[review] && typeof readiness.fileReviews[review] === 'object'
    ? readiness.fileReviews[review]
    : {};
  readiness.fileReviews[review] = {
    reviewed: previous.reviewed === true,
    sha256: digest,
    operatorNote: typeof previous.operatorNote === 'string' ? previous.operatorNote : '',
  };
  bound.push({ review, file: rel(file), sha256: digest });
}

if (missing.length) {
  console.error(JSON.stringify({
    ok: false,
    status: 'missing-storekit-review-files',
    reviewDir: rel(REVIEW_DIR),
    missing,
  }, null, 2));
  process.exit(1);
}

await writeFile(READINESS_FILE, `${JSON.stringify(readiness, null, 2)}\n`);
console.log(JSON.stringify({
  ok: true,
  status: 'sha256-bound',
  notLaunchEvidence: true,
  replacesStoreKitEvidence: false,
  readinessFile: rel(READINESS_FILE),
  bound,
  next: 'Set reviewed=true, operatorNote, checks=true, defects=false, and ok=true only after real StoreKit sandbox/TestFlight review is complete, then run npm run ios:storekit-evidence.',
}, null, 2));
