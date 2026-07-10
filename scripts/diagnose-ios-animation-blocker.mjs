#!/usr/bin/env node
import { constants as fsConstants } from 'node:fs';
import { access, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectIosAnimationEvidence } from './collect-ios-animation-evidence.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PRELAUNCH_DIR = path.join(ROOT, 'docs/prelaunch');
const REVIEW_MANIFEST = path.join(ROOT, 'ios-native/Animation/QwishAnimationReviewManifest.json');
const DEFAULT_REVIEW_DIR = 'docs/prelaunch/ios-animation-review-YYYY-MM-DD';
const REVIEW_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.mp4', '.mov'];
const REQUIRED_REVIEWS = ['movement', 'capture', 'battle', 'gacha'];
const REQUIRED_RENDER_QUALITY_CONTRACT = {
  minFramePaddingPixels: 2,
  maxSpritePointSize: 112,
  maxSpriteScale: 1.12,
  sourceRectPixelSnapping: true,
  nearestNeighborInterpolation: true,
  canvasClearsEveryFrame: true,
  textureBleedGuard: true,
  reducedMotionRequired: true,
};

function usage() {
  return `Usage: node scripts/diagnose-ios-animation-blocker.mjs [options]

Collects diagnostics for the iOS native animation blocker. This command does
not satisfy ios:gate by itself; it helps the operator prepare movement,
capture, battle, and gacha native visual review files before rerunning
ios:animation-evidence.

Options:
  --review-dir <dir>               native animation review directory
  --animation-evidence <file>      latest animation evidence, default latest docs/prelaunch/ios-animation-evidence-*.json
  --device <text>                  device/channel used for native animation capture metadata
  --renderer <SwiftUI Canvas|SpriteKit|Metal>
  --report <file>                  write JSON diagnostics
  --json                           print JSON
  --help                           show this help

Example:
  npm run ios:animation-diagnostics -- \\
    --review-dir docs/prelaunch/ios-animation-review-2026-06-05 \\
    --animation-evidence docs/prelaunch/ios-animation-evidence-2026-06-05.json \\
    --report docs/prelaunch/ios-animation-diagnostics-2026-06-05.json \\
    --json
`;
}

function parseArgs(argv) {
  const args = {
    reviewDir: DEFAULT_REVIEW_DIR,
    animationEvidence: '',
    device: 'diagnostic simulator',
    renderer: 'SwiftUI Canvas',
    report: '',
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--review-dir') args.reviewDir = argv[++i];
    else if (arg === '--animation-evidence') args.animationEvidence = argv[++i];
    else if (arg === '--device') args.device = argv[++i];
    else if (arg === '--renderer') args.renderer = argv[++i];
    else if (arg === '--report') args.report = argv[++i];
    else if (arg === '--json') args.json = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  for (const key of ['reviewDir', 'animationEvidence', 'device', 'renderer', 'report']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  args.reviewDir = path.resolve(ROOT, args.reviewDir);
  if (args.animationEvidence) args.animationEvidence = path.resolve(ROOT, args.animationEvidence);
  if (args.report) args.report = path.resolve(ROOT, args.report);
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

async function collectReviewFiles(reviewDir, reviewManifest) {
  const required = reviewManifest?.requiredReviewFiles?.length
    ? reviewManifest.requiredReviewFiles
    : REQUIRED_REVIEWS.map(review => `ios-animation-${review}`);
  const dirExists = await pathExists(reviewDir);
  const entries = dirExists ? await readdir(reviewDir) : [];
  const items = required.map(baseName => {
    const found = entries.find(name => {
      const ext = path.extname(name).toLowerCase();
      return REVIEW_EXTENSIONS.includes(ext) && path.basename(name, ext) === baseName;
    });
    return {
      baseName,
      expectedMp4: path.join(reviewDir, `${baseName}.mp4`),
      file: found ? path.join(reviewDir, found) : null,
      exists: Boolean(found),
    };
  });
  return {
    directory: reviewDir,
    directoryExists: dirExists,
    required,
    missing: items.filter(item => !item.exists).map(item => item.baseName),
    items,
  };
}

function manifestState(reviewManifest) {
  const required = reviewManifest?.requiredReviewFiles || [];
  const reviewKeys = (reviewManifest?.reviews || []).map(review => review.key);
  const missingReviewKeys = REQUIRED_REVIEWS.filter(key => !reviewKeys.includes(key));
  const missingFiles = REQUIRED_REVIEWS
    .map(key => `ios-animation-${key}`)
    .filter(baseName => !required.includes(baseName));
  const renderQualityContract = reviewManifest?.renderQualityContract && typeof reviewManifest.renderQualityContract === 'object'
    ? reviewManifest.renderQualityContract
    : {};
  const renderQualityErrors = Object.entries(REQUIRED_RENDER_QUALITY_CONTRACT)
    .filter(([key, expected]) => renderQualityContract[key] !== expected)
    .map(([key, expected]) => `${key} must be ${expected}`);
  return {
    ok: reviewManifest?.bundleIdentifier === 'com.qwish.petparadise'
      && ['SwiftUI Canvas', 'SpriteKit', 'Metal'].includes(reviewManifest?.renderer)
      && reviewManifest?.requiresSpriteSheet === true
      && reviewManifest?.requiresZeroGif === true
      && missingReviewKeys.length === 0
      && missingFiles.length === 0
      && renderQualityErrors.length === 0,
    bundleIdentifier: reviewManifest?.bundleIdentifier || null,
    renderer: reviewManifest?.renderer || null,
    requiresSpriteSheet: reviewManifest?.requiresSpriteSheet === true,
    requiresZeroGif: reviewManifest?.requiresZeroGif === true,
    renderQualityContract,
    renderQualityErrors,
    requiredReviewFiles: required,
    missingReviewKeys,
    missingFiles,
  };
}

function recommendationLines({ manifest, reviews, source, evidence }) {
  const lines = [];
  if (!manifest.ok) {
    lines.push('Fix ios-native/Animation/QwishAnimationReviewManifest.json so renderer, sprite-sheet, zero-GIF, render quality contract, and required review files match launch requirements.');
  }
  if (source?.spriteSheet !== true || source?.noGifInBundle !== true) {
    lines.push('Review native animation source; diagnostics found missing sprite-sheet playback support or GIF files in ios-native.');
  }
  if (reviews.missing.length) {
    lines.push(`Create missing native animation visual review files in ${path.relative(ROOT, reviews.directory)}: ${reviews.missing.join(', ')}`);
  }
  if (source?.reviewValidation?.invalidReviewFiles?.length) {
    lines.push(`Replace invalid native animation visual review files: ${source.reviewValidation.invalidReviewFiles.map(item => `${item.baseName}: ${item.error}`).join('; ')}`);
  }
  if (source?.readiness?.ok === false) {
    lines.push(`Fix ${path.basename(source.readiness.file || 'ios-animation-visual-quality.json')}: ${source.readiness.errors.join('; ')}`);
  }
  if (evidence?.errors?.length) {
    lines.push(`Latest animation evidence errors: ${evidence.errors.join('; ')}`);
  }
  lines.push('After native visual review files are saved, rerun ios:animation-evidence and then ios:gate.');
  return [...new Set(lines)];
}

export async function diagnoseIosAnimationBlocker(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  const animationEvidenceFile = args.animationEvidence || await latestEvidence('ios-animation-evidence-');
  const [reviewManifest, animationEvidence] = await Promise.all([
    readJson(REVIEW_MANIFEST),
    readJson(animationEvidenceFile),
  ]);
  const [reviews, source] = await Promise.all([
    collectReviewFiles(args.reviewDir, reviewManifest),
    collectIosAnimationEvidence([
      '--operator', 'diagnostic',
      '--device', args.device,
      '--renderer', args.renderer,
      '--review-dir', args.reviewDir,
      '--skip-smoke',
    ]),
  ]);
  const manifest = manifestState(reviewManifest);
  const reviewStates = source.reviewFileStates || {};
  const invalidReviewFiles = Object.entries(reviewStates)
    .filter(([, item]) => item?.exists === true && item?.valid !== true)
    .map(([review, item]) => ({
      review,
      baseName: path.basename(item.file || '', path.extname(item.file || '')) || `ios-animation-${review}`,
      file: item.file || null,
      error: item.error || 'invalid visual review file',
    }));
  const validReviewFiles = Object.values(reviewStates).filter(item => item?.exists === true && item?.valid === true).length;
  const reviewValidation = {
    ok: reviews.missing.length === 0 && invalidReviewFiles.length === 0,
    valid: validReviewFiles,
    total: REQUIRED_REVIEWS.length,
    missing: reviews.missing,
    invalidReviewFiles,
  };
  const readiness = {
    ok: source.visualQuality?.ok === true,
    file: source.visualQuality?.file || path.join(args.reviewDir, 'ios-animation-visual-quality.json'),
    present: source.visualQuality?.present === true,
    errors: source.visualQuality?.errors || ['missing ios-animation-visual-quality.json'],
  };
  const readyForAnimationEvidence = manifest.ok
    && source.spriteSheet === true
    && source.noGifInBundle === true
    && source.source?.wiredInUi === true
    && source.source?.hasRemoteAssetLoader === true
    && source.source?.hasDynamicCreatureWiring === true
    && source.source?.nativeAssetQuality?.ok === true
    && reviewValidation.ok === true
    && readiness.ok === true;
  const recommendations = recommendationLines({
    manifest,
    reviews,
    source: {
      ...source,
      reviewValidation,
      readiness,
    },
    evidence: animationEvidence,
  });
  const result = {
    ok: readyForAnimationEvidence,
    status: readyForAnimationEvidence ? 'pass' : 'blocked',
    checkedAt: new Date().toISOString(),
    reviewManifest: {
      file: REVIEW_MANIFEST,
      exists: Boolean(reviewManifest),
      ...manifest,
    },
    source: {
      spriteSheet: source.spriteSheet,
      noGifInBundle: source.noGifInBundle,
      wiredInUi: source.source?.wiredInUi === true,
      remoteAssetLoader: source.source?.hasRemoteAssetLoader === true,
      dynamicCreatureWiring: source.source?.hasDynamicCreatureWiring === true,
      nativeAssetQualityOk: source.source?.nativeAssetQuality?.ok === true,
      nativeAssetQualityErrors: source.source?.nativeAssetQuality?.errors || [],
      renderer: args.renderer,
      device: args.device,
      reviewManifestOk: source.reviewManifest?.ok === true,
      gifFiles: source.gifFiles || [],
      errors: source.errors || [],
    },
    reviewValidation,
    readiness,
    reviews,
    animationEvidence: animationEvidenceFile || null,
    animationEvidenceErrors: animationEvidence?.errors || [],
    recommendations,
    nextCommand: [
      'npm run ios:animation-evidence -- \\',
      '  --operator "NG" \\',
      '  --device "iPhone simulator or real iPhone" \\',
      '  --renderer "SwiftUI Canvas" \\',
      '  --review-dir docs/prelaunch/ios-animation-review-YYYY-MM-DD \\',
      '  --operator-checklist docs/prelaunch/ios-animation-operator-checklist-YYYY-MM-DD.md \\',
      '  --report docs/prelaunch/ios-animation-evidence-YYYY-MM-DD.json \\',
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
    const result = await diagnoseIosAnimationBlocker();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else if (result.ok) {
      console.log(`[OK] iOS animation diagnostics: ready to rerun animation evidence from ${result.reviews.directory}`);
    } else {
      console.error(`[NO-GO] iOS animation blocker remains: ${result.recommendations.join('; ')}`);
      if (result.report) console.error(`[OK] report: ${result.report}`);
    }
    if (!result.ok) process.exitCode = 1;
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[ios-animation-diagnostics] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
