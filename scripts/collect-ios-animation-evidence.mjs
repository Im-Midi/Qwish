#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import { access, mkdir, open, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IOS_ROOT = path.join(ROOT, 'ios-native');
const ANIMATION_REVIEW_MANIFEST = path.join(IOS_ROOT, 'Animation/QwishAnimationReviewManifest.json');
const NATIVE_SHEETS_MANIFEST = path.join(IOS_ROOT, 'Sources/QwishAnimation/Resources/CreatureSheets/QwishNativeCreatureSheets.json');
const REQUIRED_REVIEWS = ['movement', 'capture', 'battle', 'gacha'];
const REQUIRED_NATIVE_ASSET_IDS = [1, 12, 25, 101];
const REQUIRED_PRODUCTION_CREATURE_COUNT = 438;
const REVIEW_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.mp4', '.mov'];
const QUALITY_ATTESTATION_FILE = 'ios-animation-visual-quality.json';
const REQUIRED_QUALITY_CHECKS = [
  'nativeRendererConfirmed',
  'zeroGifRuntimeConfirmed',
  'spriteSheetTextureAtlasConfirmed',
  'movementFrameClarityConfirmed',
  'captureTimingReadable',
  'battleLayeringReadable',
  'gachaRevealReadable',
  'controlsRemainVisible',
  'reviewFilesMatchNativeRun',
];
const REQUIRED_DEFECT_FLAGS = [
  'blurOrOverscaledSprite',
  'blackLineArtifacts',
  'retainedGhosting',
  'frameJitter',
  'gifFallback',
  'webPreviewArtifact',
];
const REQUIRED_CAPTURE_METADATA = [
  'nativeRunSessionId',
  'device',
  'renderer',
  'reviewDir',
  'appBuild',
  'appCommit',
  'screenScale',
  'captureSource',
  'startedAt',
  'completedAt',
  'sameNativeRunConfirmed',
  'reducedMotionFallbackReviewed',
];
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
const MIN_REVIEW_IMAGE_WIDTH = 320;
const MIN_REVIEW_IMAGE_HEIGHT = 240;
const REVIEW_LABELS = {
  movement: 'Movement / idle',
  capture: 'Capture effect',
  battle: 'PK battle effect',
  gacha: 'Gacha reveal effect',
};
const REVIEW_FOCUS = {
  movement: 'Show warehouse active-pet sprite-sheet playback, movement trajectory, frame clarity, snapped source rects, nearest-neighbor interpolation, and no GIF fallback.',
  capture: 'Show wild-page capture animation timing, hit/settle effect, and no browser/web preview artifact.',
  battle: 'Show home-page PK battle impact/readability, effect layering, and stable frame alignment.',
  gacha: 'Show native gacha-page reveal animation with visible controls and no oversized/blurred sprite frame.',
};
const ANIMATION_COVERAGE_MATRIX = [
  {
    key: 'nativeRendererConfirmed',
    type: 'check',
    artifacts: ['ios-animation-movement', 'ios-animation-capture', 'ios-animation-battle', 'ios-animation-gacha'],
    evidence: 'All media must be captured from the native SwiftUI Canvas/SpriteKit/Metal renderer, not browser or WebView preview.',
  },
  {
    key: 'zeroGifRuntimeConfirmed',
    type: 'check',
    artifacts: ['ios-animation-movement', 'ios-animation-capture', 'ios-animation-battle', 'ios-animation-gacha'],
    evidence: 'Visible animation paths must use sprite sheet/texture atlas runtime with no GIF fallback.',
  },
  {
    key: 'spriteSheetTextureAtlasConfirmed',
    type: 'check',
    artifacts: ['ios-animation-movement', 'ios-animation-capture', 'ios-animation-battle', 'ios-animation-gacha'],
    evidence: 'Review media must show frame-stepped sprite sheet or texture atlas playback from native assets.',
  },
  {
    key: 'movementFrameClarityConfirmed',
    type: 'check',
    artifacts: ['ios-animation-movement'],
    evidence: 'Movement/idle review must show crisp frames, stable trajectory, and no blurry oversized warehouse sprite.',
  },
  {
    key: 'captureTimingReadable',
    type: 'check',
    artifacts: ['ios-animation-capture'],
    evidence: 'Capture review must show timing, hit/settle effect, and readable outcome state.',
  },
  {
    key: 'battleLayeringReadable',
    type: 'check',
    artifacts: ['ios-animation-battle'],
    evidence: 'PK battle review must show readable effect layering, impact timing, and aligned sprite frames.',
  },
  {
    key: 'gachaRevealReadable',
    type: 'check',
    artifacts: ['ios-animation-gacha'],
    evidence: 'Gacha reveal review must show result reveal clearly while primary controls stay visible.',
  },
  {
    key: 'controlsRemainVisible',
    type: 'check',
    artifacts: ['ios-animation-capture', 'ios-animation-battle', 'ios-animation-gacha'],
    evidence: 'Animation must not cover or push out key action controls and result text.',
  },
  {
    key: 'reviewFilesMatchNativeRun',
    type: 'check',
    artifacts: ['ios-animation-movement', 'ios-animation-capture', 'ios-animation-battle', 'ios-animation-gacha'],
    evidence: 'All four media files must come from the same native run/device/channel and declared renderer.',
  },
  {
    key: 'blurOrOverscaledSprite',
    type: 'defect',
    artifacts: ['ios-animation-movement', 'ios-animation-gacha'],
    evidence: 'Must remain false; sprite previews cannot be enlarged into blurry native frames.',
  },
  {
    key: 'blackLineArtifacts',
    type: 'defect',
    artifacts: ['ios-animation-movement', 'ios-animation-battle', 'ios-animation-gacha'],
    evidence: 'Must remain false; no black-line frame edge, eye line, or texture-bleed artifact may appear.',
  },
  {
    key: 'retainedGhosting',
    type: 'defect',
    artifacts: ['ios-animation-capture', 'ios-animation-battle', 'ios-animation-gacha'],
    evidence: 'Must remain false; previous frames/effect trails cannot remain as unwanted ghost layers.',
  },
  {
    key: 'frameJitter',
    type: 'defect',
    artifacts: ['ios-animation-movement', 'ios-animation-battle'],
    evidence: 'Must remain false; sprite frame positions must not jitter during movement or battle.',
  },
  {
    key: 'gifFallback',
    type: 'defect',
    artifacts: ['ios-animation-movement', 'ios-animation-capture', 'ios-animation-battle', 'ios-animation-gacha'],
    evidence: 'Must remain false; iOS bundle/runtime must not use GIF for pet or battle animation.',
  },
  {
    key: 'webPreviewArtifact',
    type: 'defect',
    artifacts: ['ios-animation-movement', 'ios-animation-capture', 'ios-animation-battle', 'ios-animation-gacha'],
    evidence: 'Must remain false; media cannot be captured from web preview or WebView wrapper.',
  },
];

function usage() {
  return `Usage: node scripts/collect-ios-animation-evidence.mjs [options]

Collects native iOS animation evidence for ios:gate. It verifies the SwiftUI
Canvas sprite-sheet source, runs QwishAnimationSmoke by default, scans the iOS
bundle/source tree for GIF files, and requires visual review files for movement,
capture, battle, and gacha before the evidence can go green.

Options:
  --operator <name>                 operator name
  --device <text>                   simulator/device note
  --renderer <SwiftUI Canvas|SpriteKit|Metal>
  --review-dir <dir>                directory containing ios-animation-<review>.(png|mp4|mov|jpg)
  --operator-checklist <file>       write a fillable native animation review checklist
  --skip-smoke                      skip swift run QwishAnimationSmoke (records an error)
  --report <file>                   write JSON evidence
  --json                            print JSON
  --help                            show this help

Required review files:
  ${REQUIRED_REVIEWS.map(name => `ios-animation-${name}.png or .mp4`).join(', ')}
  ${QUALITY_ATTESTATION_FILE}

Example:
  npm run ios:animation-evidence -- \\
    --operator "NG" \\
    --device "iPhone 15 Pro Simulator / iOS 18" \\
    --renderer "SwiftUI Canvas" \\
    --review-dir docs/prelaunch/ios-animation-review-2026-06-04 \\
    --operator-checklist docs/prelaunch/ios-animation-operator-checklist-2026-06-04.md \\
    --report docs/prelaunch/ios-animation-evidence-2026-06-04.json \\
    --json`;
}

function parseArgs(argv) {
  const args = {
    operator: process.env.PET_PARADISE_IOS_OPERATOR || '',
    device: '',
    renderer: 'SwiftUI Canvas',
    reviewDir: '',
    operatorChecklist: '',
    skipSmoke: false,
    report: '',
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--operator') args.operator = argv[++i];
    else if (arg === '--device') args.device = argv[++i];
    else if (arg === '--renderer') args.renderer = argv[++i];
    else if (arg === '--review-dir') args.reviewDir = argv[++i];
    else if (arg === '--operator-checklist') args.operatorChecklist = argv[++i];
    else if (arg === '--skip-smoke') args.skipSmoke = true;
    else if (arg === '--report') args.report = argv[++i];
    else if (arg === '--json') args.json = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else throw new Error(`unknown argument: ${arg}`);
  }

  for (const key of ['operator', 'device', 'renderer', 'reviewDir', 'operatorChecklist', 'report']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  if (args.reviewDir) args.reviewDir = path.resolve(ROOT, args.reviewDir);
  if (args.operatorChecklist) args.operatorChecklist = path.resolve(ROOT, args.operatorChecklist);
  if (args.report) args.report = path.resolve(ROOT, args.report);
  return args;
}

async function exists(file) {
  try {
    await access(file, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function readTextIfExists(file) {
  if (!(await exists(file))) return '';
  return readFile(file, 'utf8');
}

async function readAnimationReviewManifest() {
  const text = await readTextIfExists(ANIMATION_REVIEW_MANIFEST);
  if (!text) return { reviews: [], requiredReviewFiles: [] };
  return JSON.parse(text);
}

function markdownTableCell(value) {
  return String(value ?? '').replaceAll('|', '\\|').replace(/\s+/g, ' ').trim();
}

function relativeFromRoot(file) {
  if (!file) return '';
  const relative = path.relative(ROOT, file);
  return relative.startsWith('..') ? file : relative;
}

function dateLabelForChecklist(file) {
  const match = String(file || '').match(/20\d{2}-\d{2}-\d{2}/);
  if (match) return match[0];
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function reviewPathHint(reviewDir, review) {
  const basename = `ios-animation-${review}`;
  if (!reviewDir) return `docs/prelaunch/ios-animation-review-YYYY-MM-DD/${basename}.{png,jpg,jpeg,mp4,mov}`;
  return `${relativeFromRoot(reviewDir)}/${basename}.{png,jpg,jpeg,mp4,mov}`;
}

function animationCoverageRows() {
  return ANIMATION_COVERAGE_MATRIX
    .map(item => `| ${[
      markdownTableCell(item.key),
      markdownTableCell(item.type),
      markdownTableCell(item.artifacts.join(', ')),
      markdownTableCell(item.evidence),
    ].join(' | ')} |`)
    .join('\n');
}

export function markdownAnimationChecklist({ operator, device, renderer, reviewDir, checklistFile }) {
  const dateLabel = dateLabelForChecklist(checklistFile);
  const reviewDirText = reviewDir ? relativeFromRoot(reviewDir) : `docs/prelaunch/ios-animation-review-${dateLabel}`;
  const checklistText = relativeFromRoot(checklistFile) || `docs/prelaunch/ios-animation-operator-checklist-${dateLabel}.md`;
  const reportText = `docs/prelaunch/ios-animation-evidence-${dateLabel}.json`;
  const reviewRows = REQUIRED_REVIEWS
    .map(review => `| ${[
      markdownTableCell(REVIEW_LABELS[review]),
      markdownTableCell(`ios-animation-${review}`),
      markdownTableCell(reviewPathHint(reviewDir, review)),
      markdownTableCell(REVIEW_FOCUS[review]),
      '[ ]',
    ].join(' | ')} |`)
    .join('\n');

  return `# iOS Native Animation Operator Checklist (${dateLabel})

> This checklist is operator guidance only. It is not launch evidence until the visual review files below exist and \`npm run ios:animation-evidence\` returns GO.

## Run Metadata

- Operator: ${operator ? markdownTableCell(operator) : '<fill before run>'}
- Device / channel: ${device ? markdownTableCell(device) : '<iPhone simulator/device>'}
- Renderer: ${renderer ? markdownTableCell(renderer) : 'SwiftUI Canvas'}
- Review directory: \`${reviewDirText}\`
- Native project: \`ios-native/QwishNative.xcodeproj\`
- Animation source: \`ios-native/Sources/QwishAnimation/QwishSpriteSheetAnimation.swift\`
- Review manifest: \`${relativeFromRoot(ANIMATION_REVIEW_MANIFEST)}\`

## Required Visual Reviews

Each review file may be \`.png\`, \`.jpg\`, \`.jpeg\`, \`.mp4\`, or \`.mov\`. Video is preferred for motion timing; still images are acceptable only when they clearly show the native animation state.
Evidence files must be real screenshots or videos with a valid file signature; empty files, text placeholders, images below ${MIN_REVIEW_IMAGE_WIDTH}x${MIN_REVIEW_IMAGE_HEIGHT}, and duplicate files reused across reviews are rejected by \`ios:animation-evidence\`.
The review directory must also include \`${QUALITY_ATTESTATION_FILE}\` with structured operator confirmation that the native run has no oversized blur, black-line frame artifacts, retained ghosting, frame jitter, GIF fallback, or browser/web preview artifact. Its \`fileReviews.<review>.sha256\` values must match the actual movement / capture / battle / gacha media files, so the quality attestation is bound to the reviewed native artifacts.
The same attestation must include capture metadata for the native run: \`nativeRunSessionId\`, \`device\`, \`renderer\`, \`reviewDir\`, \`appBuild\`, \`appCommit\`, \`screenScale\`, \`captureSource\`, \`startedAt\`, \`completedAt\`, \`sameNativeRunConfirmed: true\`, and \`reducedMotionFallbackReviewed: true\`. This prevents mixing files from different simulator/device runs and keeps the reduced-motion native path launch-reviewed.
The native source and \`${relativeFromRoot(ANIMATION_REVIEW_MANIFEST)}\` must keep the render quality contract: 2px frame padding, displayScale device-pixel snapping, nearest-neighbor interpolation, per-frame Canvas redraw, max sprite size 112pt, max scene scale 1.12, texture-bleed guard, and reduced-motion support.

| Review | File basename | Expected path | Review focus | Done |
| --- | --- | --- | --- | --- |
${reviewRows}

## Launch Coverage Matrix

Each \`${QUALITY_ATTESTATION_FILE}\` field must be backed by matching native animation screenshots/videos, matching file sha256 values, and operator notes.

| Field | Type | Required artifact coverage | Evidence note |
| --- | --- | --- | --- |
${animationCoverageRows()}

## Visual Quality Attestation

Create \`${reviewDirText}/${QUALITY_ATTESTATION_FILE}\` after reviewing the four native screenshots/videos:

\`\`\`json
{
  "ok": true,
  "reviewer": "<operator>",
  "device": "<iPhone simulator/device>",
  "renderer": "${renderer || 'SwiftUI Canvas'}",
  "reviewedAt": "${new Date().toISOString()}",
  "capture": {
    "nativeRunSessionId": "<stable id from this simulator/device recording run>",
    "device": "<iPhone simulator/device>",
    "renderer": "${renderer || 'SwiftUI Canvas'}",
    "reviewDir": "${reviewDirText}",
    "appBuild": "<bundle version/build>",
    "appCommit": "<git commit hash of reviewed native build>",
    "screenScale": 3,
    "captureSource": "<Xcode simulator | Xcode device | TestFlight device>",
    "startedAt": "${new Date().toISOString()}",
    "completedAt": "${new Date().toISOString()}",
    "sameNativeRunConfirmed": true,
    "reducedMotionFallbackReviewed": true
  },
  "reviewedFiles": {
    "movement": "ios-animation-movement",
    "capture": "ios-animation-capture",
    "battle": "ios-animation-battle",
    "gacha": "ios-animation-gacha"
  },
  "fileReviews": {
    "movement": {
      "reviewed": true,
      "sha256": "<sha256 of ios-animation-movement media>",
      "operatorNote": "Movement native animation media reviewed for frame clarity and trajectory."
    },
    "capture": {
      "reviewed": true,
      "sha256": "<sha256 of ios-animation-capture media>",
      "operatorNote": "Capture native animation media reviewed for timing and no retained ghosting."
    },
    "battle": {
      "reviewed": true,
      "sha256": "<sha256 of ios-animation-battle media>",
      "operatorNote": "Battle native animation media reviewed for readable layering and no black-line artifacts."
    },
    "gacha": {
      "reviewed": true,
      "sha256": "<sha256 of ios-animation-gacha media>",
      "operatorNote": "Gacha native animation media reviewed for reveal clarity and stable controls."
    }
  },
  "checks": {
${REQUIRED_QUALITY_CHECKS.map((check, index) => `    "${check}": true${index === REQUIRED_QUALITY_CHECKS.length - 1 ? '' : ','}`).join('\n')}
  },
  "defects": {
${REQUIRED_DEFECT_FLAGS.map((flag, index) => `    "${flag}": false${index === REQUIRED_DEFECT_FLAGS.length - 1 ? '' : ','}`).join('\n')}
  }
}
\`\`\`

## Operator Steps

- [ ] Open \`ios-native/QwishNative.xcodeproj\` in full Xcode and run the native app target.
- [ ] Confirm the animation renderer is native \`SwiftUI Canvas\`, \`SpriteKit\`, or \`Metal\`.
- [ ] Use \`${relativeFromRoot(ANIMATION_REVIEW_MANIFEST)}\` as the source of truth for required review files and visual focus.
- [ ] Confirm playback uses sprite sheet / texture atlas assets and not GIF runtime files.
- [ ] Record movement / idle animation from the warehouse active-pet stage. Save \`ios-animation-movement\`.
- [ ] Record capture effect from the wild-page capture stage. Save \`ios-animation-capture\`.
- [ ] Record PK battle effect from the home-page PK stage. Save \`ios-animation-battle\`.
- [ ] Record gacha reveal effect from the gacha-page reveal stage. Save \`ios-animation-gacha\`.
- [ ] Check sprite previews for blur, oversized scaling, frame jitter, black-line artifacts, and retained ghosting.
- [ ] Record a stable \`nativeRunSessionId\`, device, renderer, review directory, app build, git commit, and capture start/end timestamps for this simulator/device capture session and use it for all four animation reviews.
- [ ] Confirm the reduced-motion native fallback was reviewed in the same build and does not leave stale frames or oversized sprites.
- [ ] Fill \`${QUALITY_ATTESTATION_FILE}\` only after confirming native renderer, zero GIF runtime, sprite-sheet / texture-atlas playback, readable controls, no browser/web preview artifact, and \`fileReviews.<review>.sha256\` matches each recorded media file.
- [ ] Run the evidence command below and confirm \`ok: true\` before marking checklist items 17, 18, and 19 complete.

## Evidence Command

\`\`\`bash
npm run ios:animation-evidence -- \\
  --operator "<operator>" \\
  --device "<iPhone simulator/device>" \\
  --renderer "${renderer || 'SwiftUI Canvas'}" \\
  --review-dir ${reviewDirText} \\
  --operator-checklist ${checklistText} \\
  --report ${reportText} \\
  --json
\`\`\`

## Gate Command

\`\`\`bash
npm run ios:gate -- \\
  --animation-evidence ${reportText} \\
  --json
\`\`\`
`;
}

async function writeOperatorChecklist(args) {
  await mkdir(path.dirname(args.operatorChecklist), { recursive: true });
  if (await exists(args.operatorChecklist)) {
    return {
      ok: true,
      mode: 'operator-checklist',
      createdAt: new Date().toISOString(),
      operatorChecklist: args.operatorChecklist,
      written: false,
      preserved: true,
      reviews: REQUIRED_REVIEWS,
      requiredReviews: REQUIRED_REVIEWS.length,
      reviewManifest: ANIMATION_REVIEW_MANIFEST,
      readinessCoverageMatrix: ANIMATION_COVERAGE_MATRIX,
    };
  }
  await writeFile(args.operatorChecklist, markdownAnimationChecklist({
    operator: args.operator,
    device: args.device,
    renderer: args.renderer,
    reviewDir: args.reviewDir,
    checklistFile: args.operatorChecklist,
  }));
  return {
    ok: true,
    mode: 'operator-checklist',
    createdAt: new Date().toISOString(),
    operatorChecklist: args.operatorChecklist,
    written: true,
    preserved: false,
    reviews: REQUIRED_REVIEWS,
    requiredReviews: REQUIRED_REVIEWS.length,
    reviewManifest: ANIMATION_REVIEW_MANIFEST,
    readinessCoverageMatrix: ANIMATION_COVERAGE_MATRIX,
  };
}

function collectReviewManifestState(manifest) {
  const reviews = Array.isArray(manifest.reviews) ? manifest.reviews : [];
  const byKey = new Map(reviews.map(review => [String(review.key), review]));
  const missingReviews = REQUIRED_REVIEWS.filter(key => !byKey.has(key));
  const mismatchedReviews = REQUIRED_REVIEWS
    .map(key => {
      const review = byKey.get(key);
      if (!review) return null;
      const expectedBasename = `ios-animation-${key}`;
      const mismatches = [
        review.fileBasename === expectedBasename ? '' : 'fileBasename',
        String(review.focus || '').length >= 24 ? '' : 'focus',
        String(review.scene || '').length >= 4 ? '' : 'scene',
        ['mp4', 'mov', 'png', 'jpg', 'jpeg'].includes(String(review.preferredMedia || '').toLowerCase()) ? '' : 'preferredMedia',
      ].filter(Boolean);
      return mismatches.length ? { key, mismatches } : null;
    })
    .filter(Boolean);
  const requiredReviewFiles = Array.isArray(manifest.requiredReviewFiles)
    ? manifest.requiredReviewFiles.map(String)
    : [];
  const missingRequiredFiles = REQUIRED_REVIEWS
    .map(key => `ios-animation-${key}`)
    .filter(file => !requiredReviewFiles.includes(file));
  const requiredQualityChecks = Array.isArray(manifest.requiredQualityChecks)
    ? manifest.requiredQualityChecks.map(String)
    : [];
  const missingQualityChecks = REQUIRED_QUALITY_CHECKS
    .filter(check => !requiredQualityChecks.includes(check));
  const requiredDefectFlags = Array.isArray(manifest.requiredDefectFlags)
    ? manifest.requiredDefectFlags.map(String)
    : [];
  const missingDefectFlags = REQUIRED_DEFECT_FLAGS
    .filter(flag => !requiredDefectFlags.includes(flag));
  const requiredCaptureMetadata = Array.isArray(manifest.requiredCaptureMetadata)
    ? manifest.requiredCaptureMetadata.map(String)
    : [];
  const missingCaptureMetadata = REQUIRED_CAPTURE_METADATA
    .filter(field => !requiredCaptureMetadata.includes(field));
  const renderQualityContract = manifest.renderQualityContract && typeof manifest.renderQualityContract === 'object'
    ? manifest.renderQualityContract
    : {};
  const renderQualityErrors = Object.entries(REQUIRED_RENDER_QUALITY_CONTRACT)
    .filter(([key, expected]) => renderQualityContract[key] !== expected)
    .map(([key, expected]) => `${key} must be ${expected}`);
  return {
    ok: manifest.bundleIdentifier === 'com.qwish.petparadise'
      && ['SwiftUI Canvas', 'SpriteKit', 'Metal'].includes(manifest.renderer)
      && manifest.requiresSpriteSheet === true
      && manifest.requiresZeroGif === true
      && manifest.visualQualityAttestationFile === QUALITY_ATTESTATION_FILE
      && missingReviews.length === 0
      && mismatchedReviews.length === 0
      && missingRequiredFiles.length === 0
      && missingQualityChecks.length === 0
      && missingDefectFlags.length === 0
      && missingCaptureMetadata.length === 0
      && renderQualityErrors.length === 0,
    file: ANIMATION_REVIEW_MANIFEST,
    bundleIdentifier: manifest.bundleIdentifier || null,
    renderer: manifest.renderer || null,
    requiresSpriteSheet: manifest.requiresSpriteSheet === true,
    requiresZeroGif: manifest.requiresZeroGif === true,
    requiredReviewFiles,
    visualQualityAttestationFile: manifest.visualQualityAttestationFile || null,
    requiredQualityChecks,
    requiredDefectFlags,
    requiredCaptureMetadata,
    renderQualityContract,
    renderQualityErrors,
    missingReviews,
    mismatchedReviews,
    missingRequiredFiles,
    missingQualityChecks,
    missingDefectFlags,
    missingCaptureMetadata,
  };
}

function collectNativeAssetQualityState(manifest) {
  const assetQuality = manifest?.assetQuality && typeof manifest.assetQuality === 'object'
    ? manifest.assetQuality
    : {};
  const includedCreatureIds = Array.isArray(manifest?.includedCreatureIds)
    ? manifest.includedCreatureIds.map(Number)
    : [];
  const availableCreatureIds = Array.isArray(manifest?.availableCreatureIds)
    ? manifest.availableCreatureIds.map(Number).sort((a, b) => a - b)
    : [];
  const animations = manifest?.animations && typeof manifest.animations === 'object'
    ? manifest.animations
    : {};
  const animationCreatureIds = Object.keys(animations).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
  const expectedCreatureIds = Array.from({ length: REQUIRED_PRODUCTION_CREATURE_COUNT }, (_, index) => index + 1);
  const missingProductionCreatureIds = expectedCreatureIds.filter(id => !availableCreatureIds.includes(id) || !animations[String(id)]);
  const unexpectedProductionCreatureIds = availableCreatureIds.filter(id => id < 1 || id > REQUIRED_PRODUCTION_CREATURE_COUNT);
  const remoteCreatureIds = availableCreatureIds.filter(id => !includedCreatureIds.includes(id));
  const invalidRemoteAnimations = remoteCreatureIds
    .map(id => {
      const animation = animations[String(id)] || {};
      const errors = [
        animation.creatureId === id ? '' : 'creatureId',
        animation.resource == null ? '' : 'resource',
        animation.sourceWebp === `public/assets/creatures/sheets/${id}.webp` ? '' : 'sourceWebp',
        animation.sourceFallback === `public/assets/creatures/${id}.png` ? '' : 'sourceFallback',
        Number(animation.frames) > 0 ? '' : 'frames',
        Number(animation.padding) >= 2 ? '' : 'padding',
      ].filter(Boolean);
      return errors.length ? { id, errors } : null;
    })
    .filter(Boolean);
  const missingCreatureIds = REQUIRED_NATIVE_ASSET_IDS.filter(id => !includedCreatureIds.includes(id));
  const missingQuality = REQUIRED_NATIVE_ASSET_IDS.filter(id => !assetQuality[String(id)]);
  const failedQuality = REQUIRED_NATIVE_ASSET_IDS
    .map(id => {
      const quality = assetQuality[String(id)];
      if (!quality) return null;
      const failures = [
        quality.ok === true ? '' : 'ok',
        quality.paddingOpaquePixels === 0 ? '' : 'paddingOpaquePixels',
        quality.unusedFrameOpaquePixels === 0 ? '' : 'unusedFrameOpaquePixels',
        quality.transparentPaddingConfirmed === true ? '' : 'transparentPaddingConfirmed',
        quality.unusedFramesTransparentConfirmed === true ? '' : 'unusedFramesTransparentConfirmed',
        quality.textureBleedGuardConfirmed === true ? '' : 'textureBleedGuardConfirmed',
      ].filter(Boolean);
      return failures.length ? { id, failures, errors: quality.errors || [] } : null;
    })
    .filter(Boolean);
  const errors = [
    manifest?.format === 'png-sprite-sheet' ? '' : 'native creature sheet manifest format must be png-sprite-sheet',
    manifest?.generatedFrom === 'webp-sheet' ? '' : 'native creature sheet manifest generatedFrom must be webp-sheet',
    manifest?.requiresZeroGif === true ? '' : 'native creature sheet manifest must require zero GIF',
    availableCreatureIds.length === REQUIRED_PRODUCTION_CREATURE_COUNT ? '' : `native creature metadata must cover ${REQUIRED_PRODUCTION_CREATURE_COUNT} ids`,
    animationCreatureIds.length === REQUIRED_PRODUCTION_CREATURE_COUNT ? '' : `native animations map must cover ${REQUIRED_PRODUCTION_CREATURE_COUNT} ids`,
    missingProductionCreatureIds.length ? `native creature metadata missing ids: ${missingProductionCreatureIds.join(', ')}` : '',
    unexpectedProductionCreatureIds.length ? `native creature metadata has unexpected ids: ${unexpectedProductionCreatureIds.join(', ')}` : '',
    remoteCreatureIds.length === REQUIRED_PRODUCTION_CREATURE_COUNT - REQUIRED_NATIVE_ASSET_IDS.length ? '' : 'native remote creature count is inconsistent',
    invalidRemoteAnimations.length ? `native remote animation metadata invalid ids: ${invalidRemoteAnimations.map(item => item.id).join(', ')}` : '',
    missingCreatureIds.length ? `native creature sheet manifest missing ids: ${missingCreatureIds.join(', ')}` : '',
    missingQuality.length ? `native asset quality missing ids: ${missingQuality.join(', ')}` : '',
    failedQuality.length ? `native asset quality failed ids: ${failedQuality.map(item => item.id).join(', ')}` : '',
  ].filter(Boolean);
  return {
    ok: errors.length === 0,
    file: NATIVE_SHEETS_MANIFEST,
    format: manifest?.format || null,
    generatedFrom: manifest?.generatedFrom || null,
    requiresZeroGif: manifest?.requiresZeroGif === true,
    includedCreatureIds,
    availableCreatureIds,
    animationCreatureIds,
    productionCreatureCount: REQUIRED_PRODUCTION_CREATURE_COUNT,
    remoteCreatureCount: remoteCreatureIds.length,
    missingProductionCreatureIds,
    unexpectedProductionCreatureIds,
    invalidRemoteAnimations,
    requiredCreatureIds: REQUIRED_NATIVE_ASSET_IDS,
    missingCreatureIds,
    missingQuality,
    failedQuality,
    assetQuality,
    errors,
  };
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

async function listFilesRecursive(dir, predicate = () => true) {
  if (!(await exists(dir))) return [];
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...await listFilesRecursive(fullPath, predicate));
    } else if (predicate(fullPath)) {
      files.push(fullPath);
    }
  }
  return files;
}

async function runAnimationSmoke(skipSmoke) {
  if (skipSmoke) {
    return { ok: false, skipped: true, stdout: '', stderr: '', error: 'QwishAnimationSmoke was skipped' };
  }
  try {
    const result = await execFilePromise('swift', ['run', 'QwishAnimationSmoke'], {
      cwd: IOS_ROOT,
      timeout: 120000,
    });
    return {
      ok: /QwishAnimationSmoke passed/.test(`${result.stdout}\n${result.stderr}`),
      skipped: false,
      stdout: result.stdout,
      stderr: result.stderr,
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      skipped: false,
      stdout: err.stdout || '',
      stderr: err.stderr || '',
      error: err?.message || String(err),
    };
  }
}

async function sourceState() {
  const animationPath = path.join(ROOT, 'ios-native/Sources/QwishAnimation/QwishSpriteSheetAnimation.swift');
  const smokePath = path.join(ROOT, 'ios-native/Sources/QwishAnimationSmoke/main.swift');
  const uiPath = path.join(ROOT, 'ios-native/Sources/QwishUI/QwishNativeScreens.swift');
  const [animation, smoke, ui, reviewManifest, nativeSheetsManifestText] = await Promise.all([
    readTextIfExists(animationPath),
    readTextIfExists(smokePath),
    readTextIfExists(uiPath),
    readAnimationReviewManifest(),
    readTextIfExists(NATIVE_SHEETS_MANIFEST),
  ]);
  const reviewManifestState = collectReviewManifestState(reviewManifest);
  const nativeAssetQuality = collectNativeAssetQualityState(nativeSheetsManifestText ? JSON.parse(nativeSheetsManifestText) : null);
  return {
    files: { animation: animationPath, smoke: smokePath, ui: uiPath, reviewManifest: ANIMATION_REVIEW_MANIFEST, nativeSheetsManifest: NATIVE_SHEETS_MANIFEST },
    reviewManifest: reviewManifestState,
    nativeAssetQuality,
    hasManifest: /QwishSpriteSheetManifest: Codable/.test(animation),
    hasAnimator: /QwishSpriteSheetAnimator/.test(animation),
    hasCanvas: /Canvas/.test(animation),
    hasTimeline: /TimelineView\(\.animation\)/.test(animation),
    hasFrameRect: /frameSourceRect/.test(animation),
    hasPadding: /padding/.test(animation),
    hasRenderContract: /QwishAnimationRenderContract/.test(animation)
      && /maxSpritePointSize:\s*CGFloat\s*=\s*112/.test(animation)
      && /maxSpriteScale:\s*CGFloat\s*=\s*1\.12/.test(animation)
      && /edgePaddingPixels:\s*Int\s*=\s*2/.test(animation)
      && /clampedSpriteScale/.test(animation),
    hasPixelSnapAndNearest: /interpolation\(\.none\)/.test(animation)
      && /snapToDevicePixel/.test(animation)
      && /snappedFrameSourceRect/.test(animation)
      && /@Environment\(\\\.displayScale\)/.test(animation),
    hasReducedMotion: /reducedMotion/.test(animation),
    hasRemoteAssetLoader: /QwishRemoteSpriteSheetLoader/.test(animation)
      && /import ImageIO/.test(animation)
      && /URLCache/.test(animation)
      && /diskCacheBytes = 192 \* 1024 \* 1024/.test(animation)
      && /maximumAssetBytes = 8 \* 1024 \* 1024/.test(animation)
      && /baseURL\.scheme\?\.lowercased\(\) == "https"/.test(animation)
      && /path\.hasPrefix\("\/assets\/creatures\/"\)/.test(animation)
      && /manifest\.sourceWebp/.test(animation)
      && /manifest\.sourceFallback/.test(animation),
    hasReviewScenes: /QwishNativeAnimationScene/.test(animation) && /QwishNativeAnimationStageView: View/.test(animation),
    smokeSource: /QwishAnimationSmoke passed/.test(smoke),
    wiredInUi: /QwishNativeAnimationStageView\(\s*scene: \.movement/.test(ui)
      && /QwishNativeAnimationStageView\(\s*scene: \.capture/.test(ui)
      && /QwishNativeAnimationStageView\(\s*scene: \.battle/.test(ui)
      && /QwishNativeAnimationStageView\(\s*scene: \.gacha/.test(ui),
    hasDynamicCreatureWiring: /primaryCreatureId: gameData\.dashboard\?\.activePet\?\.pokemonId/.test(ui)
      && /primaryCreatureId: currentWildCreatureId/.test(ui)
      && /primaryCreatureId: gameData\.lastGachaResults\.first\?\.pokemon\.id/.test(ui)
      && /remoteAssetBaseURL: apiConfiguration\.baseURL/.test(ui)
      && /remoteAssetBaseURL: remoteAssetBaseURL/.test(ui),
  };
}

async function gifState() {
  const gifFiles = await listFilesRecursive(IOS_ROOT, file => file.toLowerCase().endsWith('.gif'));
  return {
    noGifInBundle: gifFiles.length === 0,
    gifFiles,
  };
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

function reviewMediaType(extension) {
  const ext = String(extension || '').toLowerCase();
  if (ext === '.png' || ext === '.jpg' || ext === '.jpeg') return 'image';
  if (ext === '.mp4' || ext === '.mov') return 'video';
  return 'unknown';
}

function reviewDimensionsOk(width, height) {
  return width >= MIN_REVIEW_IMAGE_WIDTH && height >= MIN_REVIEW_IMAGE_HEIGHT;
}

async function imageDimensions(file) {
  try {
    const { stdout } = await execFilePromise('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file], { timeout: 10000 });
    const width = Number(stdout.match(/pixelWidth:\s*([0-9.]+)/)?.[1] || 0);
    const height = Number(stdout.match(/pixelHeight:\s*([0-9.]+)/)?.[1] || 0);
    return { width, height, ok: width > 0 && height > 0 };
  } catch {
    return { width: 0, height: 0, ok: false };
  }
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

async function reviewFileState(file) {
  const extension = path.extname(file).toLowerCase();
  const mediaType = reviewMediaType(extension);
  const baseState = {
    file,
    extension,
    mediaType,
    width: 0,
    height: 0,
    dimensionsOk: mediaType === 'video',
  };
  try {
    const fileStat = await stat(file);
    if (!fileStat.isFile()) {
      return { ...baseState, exists: true, valid: false, bytes: 0, sha256: null, dimensionsOk: false, error: 'review path is not a file' };
    }
    const fileBytes = await readFile(file);
    const sha256 = createHash('sha256').update(fileBytes).digest('hex');
    const header = await readReviewHeader(file);
    const signatureError = fileStat.size > 0 ? validateReviewHeader(extension, header) : 'review file is empty';
    const dimensions = signatureError === null && mediaType === 'image' ? await imageDimensions(file) : { width: 0, height: 0, ok: false };
    const dimensionsOk = mediaType === 'video' ? signatureError === null : reviewDimensionsOk(dimensions.width, dimensions.height);
    const dimensionError = signatureError === null && mediaType === 'image' && !dimensionsOk
      ? `review image is too small: expected at least ${MIN_REVIEW_IMAGE_WIDTH}x${MIN_REVIEW_IMAGE_HEIGHT}, got ${dimensions.width}x${dimensions.height}`
      : null;
    const error = signatureError || dimensionError;
    return {
      ...baseState,
      exists: true,
      valid: error === null,
      bytes: fileStat.size,
      sha256,
      width: dimensions.width,
      height: dimensions.height,
      dimensionsOk,
      error,
    };
  } catch (err) {
    if (err?.code === 'ENOENT') {
      return { ...baseState, exists: false, valid: false, bytes: 0, sha256: null, error: null };
    }
    return { ...baseState, exists: false, valid: false, bytes: 0, sha256: null, dimensionsOk: false, error: err?.message || String(err) };
  }
}

async function reviewState(reviewDir) {
  const review = {};
  const files = {};
  const states = {};
  for (const name of REQUIRED_REVIEWS) {
    const candidates = reviewDir
      ? REVIEW_EXTENSIONS.map(ext => path.join(reviewDir, `ios-animation-${name}${ext}`))
      : [];
    let found = null;
    let firstExisting = null;
    for (const candidate of candidates) {
      const state = await reviewFileState(candidate);
      if (state.exists && firstExisting === null) firstExisting = state;
      if (state.valid) {
        found = state;
        break;
      }
    }
    const fallbackFile = reviewDir ? path.join(reviewDir, `ios-animation-${name}.mp4`) : null;
    const state = found || firstExisting || {
      file: fallbackFile,
      exists: false,
      valid: false,
      bytes: 0,
      sha256: null,
      extension: fallbackFile ? path.extname(fallbackFile).toLowerCase() : null,
      mediaType: fallbackFile ? reviewMediaType(path.extname(fallbackFile).toLowerCase()) : 'unknown',
      width: 0,
      height: 0,
      dimensionsOk: false,
      error: null,
    };
    review[name] = state.valid === true;
    files[name] = state.file;
    states[name] = state;
  }
  return { review, files, states };
}

function duplicateReviewGroups(states) {
  const byHash = new Map();
  for (const name of REQUIRED_REVIEWS) {
    const state = states[name];
    if (!state?.valid || !state.sha256) continue;
    const group = byHash.get(state.sha256) || [];
    group.push(name);
    byHash.set(state.sha256, group);
  }
  return [...byHash.values()]
    .filter(group => group.length > 1)
    .map(group => group.sort());
}

function fileReviewErrors(fileReviews, reviewStates) {
  const errors = [];
  for (const review of REQUIRED_REVIEWS) {
    const fileReview = fileReviews?.[review];
    const reviewStateForFile = reviewStates?.[review];
    if (!fileReview || typeof fileReview !== 'object') {
      errors.push(`${review} fileReview is required`);
      continue;
    }
    if (fileReview.reviewed !== true) {
      errors.push(`${review} fileReview.reviewed must be true`);
    }
    if (!reviewStateForFile?.sha256) {
      errors.push(`${review} review file sha256 is unavailable for fileReview binding`);
    } else if (String(fileReview.sha256 || '').trim() !== reviewStateForFile.sha256) {
      errors.push(`${review} fileReview.sha256 must match`);
    }
    if (String(fileReview.operatorNote || '').trim().length < 12) {
      errors.push(`${review} fileReview.operatorNote must describe the native animation observation`);
    }
  }
  return errors;
}

function looksLikePlaceholder(value) {
  return /<|>|\b(todo|tbd|placeholder|fill|example|sample)\b/i.test(String(value || ''));
}

function normalizeReviewDirForComparison(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  const resolved = path.isAbsolute(text) ? text : path.resolve(ROOT, text);
  const relative = path.relative(ROOT, resolved);
  if (!relative.startsWith('..') && !path.isAbsolute(relative)) {
    return relative.split(path.sep).join('/');
  }
  return text.replaceAll('\\', '/').replace(/^\.\//, '').replace(/\/+$/, '');
}

function isIsoTimestamp(value) {
  const text = String(value || '').trim();
  return text.length > 0 && Number.isFinite(Date.parse(text));
}

function captureMetadataErrors(capture, expected = {}) {
  const errors = [];
  if (!capture || typeof capture !== 'object') {
    return REQUIRED_CAPTURE_METADATA.map(field => `capture.${field} is required`);
  }
  const nativeRunSessionId = String(capture.nativeRunSessionId || '').trim();
  const device = String(capture.device || '').trim();
  const renderer = String(capture.renderer || '').trim();
  const reviewDir = normalizeReviewDirForComparison(capture.reviewDir);
  const expectedReviewDir = normalizeReviewDirForComparison(expected.reviewDir);
  const appBuild = String(capture.appBuild || '').trim();
  const appCommit = String(capture.appCommit || '').trim();
  const captureSource = String(capture.captureSource || '').trim();
  const screenScale = Number(capture.screenScale);
  const startedAt = String(capture.startedAt || '').trim();
  const completedAt = String(capture.completedAt || '').trim();
  if (nativeRunSessionId.length < 8 || looksLikePlaceholder(nativeRunSessionId)) {
    errors.push('capture.nativeRunSessionId must be a real stable id with at least 8 characters');
  }
  if (device.length < 4 || looksLikePlaceholder(device)) {
    errors.push('capture.device must identify the reviewed simulator/device');
  }
  if (expected.device && device !== expected.device) {
    errors.push(`capture.device must match --device ${expected.device}`);
  }
  if (!['SpriteKit', 'SwiftUI Canvas', 'Metal'].includes(renderer) || looksLikePlaceholder(renderer)) {
    errors.push('capture.renderer must be SwiftUI Canvas, SpriteKit, or Metal');
  }
  if (expected.renderer && renderer !== expected.renderer) {
    errors.push(`capture.renderer must match --renderer ${expected.renderer}`);
  }
  if (!reviewDir || looksLikePlaceholder(capture.reviewDir)) {
    errors.push('capture.reviewDir must identify the reviewed native animation directory');
  }
  if (expectedReviewDir && reviewDir !== expectedReviewDir) {
    errors.push(`capture.reviewDir must match --review-dir ${expectedReviewDir}`);
  }
  if (appBuild.length < 2 || looksLikePlaceholder(appBuild)) {
    errors.push('capture.appBuild must identify the reviewed native build');
  }
  if (!/^[a-f0-9]{7,40}$/i.test(appCommit) || looksLikePlaceholder(appCommit)) {
    errors.push('capture.appCommit must be the git commit hash of the reviewed native build');
  }
  if (!Number.isFinite(screenScale) || screenScale < 2 || screenScale > 4) {
    errors.push('capture.screenScale must be a number from 2 to 4');
  }
  if (captureSource.length < 6 || looksLikePlaceholder(captureSource)) {
    errors.push('capture.captureSource must describe the Xcode simulator/device or TestFlight device source');
  }
  if (!isIsoTimestamp(startedAt)) {
    errors.push('capture.startedAt must be an ISO timestamp');
  }
  if (!isIsoTimestamp(completedAt)) {
    errors.push('capture.completedAt must be an ISO timestamp');
  }
  if (isIsoTimestamp(startedAt) && isIsoTimestamp(completedAt) && Date.parse(completedAt) < Date.parse(startedAt)) {
    errors.push('capture.completedAt must be after capture.startedAt');
  }
  if (capture.sameNativeRunConfirmed !== true) {
    errors.push('capture.sameNativeRunConfirmed must be true');
  }
  if (capture.reducedMotionFallbackReviewed !== true) {
    errors.push('capture.reducedMotionFallbackReviewed must be true');
  }
  return errors;
}

async function visualQualityState(reviewDir, expectedRenderer, reviewStates = {}, expected = {}) {
  const file = reviewDir ? path.join(reviewDir, QUALITY_ATTESTATION_FILE) : null;
  const baseState = {
    file,
    present: false,
    ok: false,
    reviewer: null,
    device: null,
    renderer: null,
    reviewedAt: null,
    requiredCaptureMetadata: [],
    reviewedFiles: {},
    capture: {},
    fileReviews: {},
    checks: {},
    defects: {},
    errors: [],
  };
  if (!file) {
    return { ...baseState, errors: [`missing ${QUALITY_ATTESTATION_FILE}`] };
  }
  if (!(await exists(file))) {
    return { ...baseState, errors: [`missing ${QUALITY_ATTESTATION_FILE}`] };
  }

  let payload;
  try {
    payload = JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    return { ...baseState, present: true, errors: [`invalid ${QUALITY_ATTESTATION_FILE}: ${err?.message || String(err)}`] };
  }

  const checks = payload?.checks && typeof payload.checks === 'object' ? payload.checks : {};
  const defects = payload?.defects && typeof payload.defects === 'object' ? payload.defects : {};
  const reviewedFiles = payload?.reviewedFiles && typeof payload.reviewedFiles === 'object' ? payload.reviewedFiles : {};
  const capture = payload?.capture && typeof payload.capture === 'object' ? payload.capture : {};
  const fileReviews = payload?.fileReviews && typeof payload.fileReviews === 'object' ? payload.fileReviews : {};
  const requiredCaptureMetadata = Array.isArray(payload?.requiredCaptureMetadata)
    ? payload.requiredCaptureMetadata.map(String)
    : [];
  const missingCaptureMetadataFields = REQUIRED_CAPTURE_METADATA
    .filter(field => !requiredCaptureMetadata.includes(field));
  const missingChecks = REQUIRED_QUALITY_CHECKS.filter(check => checks[check] !== true);
  const failedDefects = REQUIRED_DEFECT_FLAGS.filter(flag => defects[flag] !== false);
  const missingReviewedFiles = REQUIRED_REVIEWS
    .filter(review => String(reviewedFiles[review] || '') !== `ios-animation-${review}`);
  const invalidFileReviews = fileReviewErrors(fileReviews, reviewStates);
  const invalidCaptureMetadata = captureMetadataErrors(capture, {
    device: expected.device || '',
    renderer: expectedRenderer,
    reviewDir,
  });
  const rendererAllowed = ['SpriteKit', 'SwiftUI Canvas', 'Metal'].includes(String(payload?.renderer || ''));
  const reviewedAt = String(payload?.reviewedAt || '');
  const reviewedAtOk = reviewedAt.length > 0 && Number.isFinite(Date.parse(reviewedAt));
  const errors = [
    payload?.ok === true ? '' : 'visual quality attestation ok must be true',
    String(payload?.reviewer || '').trim().length >= 2 ? '' : 'visual quality reviewer is required',
    String(payload?.device || '').trim().length >= 4 ? '' : 'visual quality device is required',
    rendererAllowed ? '' : 'visual quality renderer must be SwiftUI Canvas, SpriteKit, or Metal',
    payload?.renderer === expectedRenderer ? '' : `visual quality renderer must match --renderer ${expectedRenderer}`,
    reviewedAtOk ? '' : 'visual quality reviewedAt must be an ISO timestamp',
    missingCaptureMetadataFields.length ? `visual quality requiredCaptureMetadata missing: ${missingCaptureMetadataFields.join(', ')}` : '',
    invalidCaptureMetadata.length ? `visual quality capture metadata invalid: ${invalidCaptureMetadata.join('; ')}` : '',
    missingReviewedFiles.length ? `visual quality reviewedFiles missing or mismatched: ${missingReviewedFiles.join(', ')}` : '',
    invalidFileReviews.length ? `visual quality fileReviews invalid: ${invalidFileReviews.join('; ')}` : '',
    missingChecks.length ? `visual quality checks must be true: ${missingChecks.join(', ')}` : '',
    failedDefects.length ? `visual quality defects must be false: ${failedDefects.join(', ')}` : '',
  ].filter(Boolean);

  return {
    file,
    present: true,
    ok: errors.length === 0,
    reviewer: String(payload?.reviewer || '').trim() || null,
    device: String(payload?.device || '').trim() || null,
    renderer: payload?.renderer || null,
    reviewedAt: payload?.reviewedAt || null,
    requiredCaptureMetadata,
    reviewedFiles,
    capture,
    fileReviews,
    checks,
    defects,
    errors,
  };
}

export async function collectIosAnimationEvidence(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };
  if (args.operatorChecklist && !args.report) return writeOperatorChecklist(args);

  const [source, smoke, gifs, reviews] = await Promise.all([
    sourceState(),
    runAnimationSmoke(args.skipSmoke),
    gifState(),
    reviewState(args.reviewDir),
  ]);
  const visualQuality = await visualQualityState(args.reviewDir, args.renderer, reviews.states, {
    device: args.device,
  });
  let operatorChecklist = null;
  if (args.operatorChecklist) {
    const checklistResult = await writeOperatorChecklist(args);
    operatorChecklist = checklistResult.operatorChecklist;
  }
  const missingReviews = REQUIRED_REVIEWS.filter(name => reviews.states[name]?.exists !== true);
  const invalidReviews = REQUIRED_REVIEWS.filter(name => reviews.states[name]?.exists === true && reviews.states[name]?.valid !== true);
  const duplicateReviews = duplicateReviewGroups(reviews.states);
  const sourceErrors = [
    source.hasManifest ? '' : 'missing QwishSpriteSheetManifest',
    source.hasAnimator ? '' : 'missing QwishSpriteSheetAnimator',
    source.hasCanvas ? '' : 'missing SwiftUI Canvas renderer',
    source.hasTimeline ? '' : 'missing TimelineView(.animation)',
    source.hasFrameRect ? '' : 'missing frameSourceRect',
    source.hasPadding ? '' : 'missing sprite padding frame math',
    source.hasRenderContract ? '' : 'missing QwishAnimationRenderContract render quality caps',
    source.hasPixelSnapAndNearest ? '' : 'missing nearest-neighbor interpolation or displayScale pixel snapping',
    source.hasReducedMotion ? '' : 'missing reducedMotion support',
    source.hasRemoteAssetLoader ? '' : 'missing bounded HTTPS/ImageIO remote sprite-sheet loader',
    source.smokeSource ? '' : 'missing QwishAnimationSmoke source',
    source.wiredInUi ? '' : 'QwishNativeAnimationStageView review scenes are not wired into QwishUI',
    source.hasDynamicCreatureWiring ? '' : 'native gameplay scenes are not wired to actual creature ids and the production asset URL',
    source.reviewManifest.ok ? '' : 'animation review manifest is missing or inconsistent',
    source.nativeAssetQuality.ok ? '' : `native sprite sheet asset quality failed: ${source.nativeAssetQuality.errors.join('; ')}`,
  ].filter(Boolean);
  const rendererAllowed = ['SpriteKit', 'SwiftUI Canvas', 'Metal'].includes(args.renderer);
  const errors = [
    String(args.operator || '').trim().length < 2 ? 'missing --operator' : '',
    String(args.device || '').trim().length < 4 ? 'missing --device simulator/device note' : '',
    rendererAllowed ? '' : `unsupported --renderer ${args.renderer}`,
    smoke.ok ? '' : `QwishAnimationSmoke did not pass${smoke.error ? `: ${smoke.error}` : ''}`,
    gifs.noGifInBundle ? '' : `GIF files found in ios-native: ${gifs.gifFiles.join(', ')}`,
    ...sourceErrors,
    missingReviews.length ? `missing visual review files: ${missingReviews.join(', ')}` : '',
    invalidReviews.length ? `invalid visual review files: ${invalidReviews.join(', ')}` : '',
    duplicateReviews.length ? `duplicate visual review files: ${duplicateReviews.map(group => group.join('=')).join(', ')}` : '',
    visualQuality.ok ? '' : `visual quality attestation failed: ${visualQuality.errors.join('; ')}`,
  ].filter(Boolean);
  const ok = errors.length === 0;

  const result = {
    ok,
    createdAt: new Date().toISOString(),
    checklist: {
      items: [17, 18, 19],
      satisfiedByThisEvidence: ok,
    },
    operator: String(args.operator || '').trim() || null,
    device: String(args.device || '').trim() || null,
    renderer: args.renderer,
    reviewManifest: source.reviewManifest,
    spriteSheet: source.hasManifest
      && source.hasAnimator
      && source.hasCanvas
      && source.hasTimeline
      && source.hasFrameRect
      && source.hasRenderContract
      && source.hasPixelSnapAndNearest
      && source.hasRemoteAssetLoader
      && source.hasDynamicCreatureWiring
      && source.hasReviewScenes,
    noGifInBundle: gifs.noGifInBundle,
    reviewed: reviews.review,
    reviewFiles: reviews.files,
    reviewFileStates: reviews.states,
    duplicateReviews,
    visualQuality,
    reviewDir: args.reviewDir || null,
    operatorChecklist,
    smoke: {
      ok: smoke.ok,
      skipped: smoke.skipped,
      stdoutTail: smoke.stdout.split('\n').slice(-8).join('\n'),
      stderrTail: smoke.stderr.split('\n').slice(-8).join('\n'),
      error: smoke.error,
    },
    source,
    gifFiles: gifs.gifFiles,
    errors,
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
    const result = await collectIosAnimationEvidence();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else if (result.mode === 'operator-checklist') {
      console.log(`[OK] iOS native animation operator checklist written: ${result.operatorChecklist}`);
    } else if (result.ok) {
      console.log('[OK] iOS native animation evidence is complete');
    } else {
      console.error(`[NO-GO] iOS native animation evidence incomplete: ${result.errors.join('; ')}`);
      if (result.report) console.error(`[OK] evidence written: ${result.report}`);
    }
    if (!result.ok) process.exitCode = 1;
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[ios-animation-evidence] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
