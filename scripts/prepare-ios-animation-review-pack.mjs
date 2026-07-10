#!/usr/bin/env node
import { access, chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { markdownAnimationChecklist } from './collect-ios-animation-evidence.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IOS_ROOT = path.join(ROOT, 'ios-native');
const REVIEW_MANIFEST_FILE = path.join(IOS_ROOT, 'Animation/QwishAnimationReviewManifest.json');
const QUALITY_ATTESTATION_FILE = 'ios-animation-visual-quality.json';
const REVIEW_GUIDE_FILE = 'ios-animation-review-guide.md';
const CAPTURE_SESSION_FILE = 'ios-animation-capture-session.json';
const BUNDLE_ID = 'com.qwish.petparadise';
const REQUIRED_REVIEWS = ['movement', 'capture', 'battle', 'gacha'];
const CAPTURE_TARGET_BY_REVIEW = {
  movement: 'warehouse',
  capture: 'wild',
  battle: 'home',
  gacha: 'gacha',
};
const ANIMATION_REVIEW_EXTENSIONS = ['.mp4', '.mov', '.png', '.jpg', '.jpeg'];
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
const VISUAL_DEFECT_RUBRIC = {
  movement: [
    {
      key: 'spriteClarity',
      requiredObservation: 'Review walking/path movement at normal speed and after route turns.',
      passCondition: 'Sprite edges remain crisp with no overscaled blur, no eye-line artifacts, and no frame jitter.',
      blockingDefects: ['blurOrOverscaledSprite', 'blackLineArtifacts', 'frameJitter', 'gifFallback', 'webPreviewArtifact'],
    },
    {
      key: 'nativePlayback',
      requiredObservation: 'Confirm the recording comes from QwishNative.xcodeproj on simulator/device.',
      passCondition: 'Playback uses the native sprite sheet renderer, not a browser preview or GIF fallback.',
      blockingDefects: ['gifFallback', 'webPreviewArtifact'],
    },
  ],
  capture: [
    {
      key: 'throwAndResolve',
      requiredObservation: 'Review the capture card throw, hit feedback, and success/fail resolve.',
      passCondition: 'Timing is readable and previous motion paths do not remain as ghost layers.',
      blockingDefects: ['retainedGhosting', 'frameJitter', 'gifFallback', 'webPreviewArtifact'],
    },
    {
      key: 'controlsVisibility',
      requiredObservation: 'Check that capture controls, HP, and prompts stay visible during effects.',
      passCondition: 'Effects do not hide or cover required native controls.',
      blockingDefects: ['webPreviewArtifact'],
    },
  ],
  battle: [
    {
      key: 'impactLayering',
      requiredObservation: 'Review attack, hit, damage, and PK effect layering.',
      passCondition: 'Effects read clearly without black frame lines, retained ghosting, or jitter.',
      blockingDefects: ['blackLineArtifacts', 'retainedGhosting', 'frameJitter', 'gifFallback', 'webPreviewArtifact'],
    },
    {
      key: 'spriteIntegrity',
      requiredObservation: 'Pause during heavy effects and inspect creature eyes/edges.',
      passCondition: 'No black-line frame artifact appears on eyes or sprite edges.',
      blockingDefects: ['blackLineArtifacts', 'blurOrOverscaledSprite'],
    },
  ],
  gacha: [
    {
      key: 'revealClarity',
      requiredObservation: 'Review card flip, summon reveal, rare glow, and final pet pose.',
      passCondition: 'Reveal is readable, crisp, and does not leave old angle/layer residue.',
      blockingDefects: ['blurOrOverscaledSprite', 'blackLineArtifacts', 'retainedGhosting', 'gifFallback', 'webPreviewArtifact'],
    },
    {
      key: 'nativeUiFit',
      requiredObservation: 'Check MacBook Air-sized layout equivalent and iPhone safe-area fit in native UI.',
      passCondition: 'Animation stays inside native bounds and controls remain visible.',
      blockingDefects: ['webPreviewArtifact'],
    },
  ],
};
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
const ALLOWED_RENDERERS = ['SwiftUI Canvas', 'SpriteKit', 'Metal'];

function usage() {
  return `Usage: node scripts/prepare-ios-animation-review-pack.mjs [options]

Writes a fail-closed native animation visual review pack. The pack creates an
operator guide and ios-animation-visual-quality.json template, but it never creates fake screenshots or videos.
Real movement, capture, battle, and gacha native media files are still required
before ios:animation-evidence can pass.

Options:
  --operator <name>              operator name, default $PET_PARADISE_IOS_OPERATOR
  --device <text>                simulator/device note
  --backend-url <url>            HTTPS backend URL, default $PET_PARADISE_IOS_BACKEND_URL
  --renderer <text>              animation renderer, default "SwiftUI Canvas"
  --scheme <name>                Xcode scheme, default Qwish
  --configuration <name>         Xcode configuration, default Debug
  --auto-record                  launch each animation target, wait, and record fixed-duration MP4 files
  --record-duration <seconds>    duration for each automated recording, default 8
  --record-warmup <seconds>      wait after each target launch before automated recording, default 3
  --review-dir <dir>             review directory, default docs/prelaunch/ios-animation-review-<date-label>
  --output-dir <dir>             output directory, default docs/prelaunch
  --date-label <YYYY-MM-DD>      filename label, default Asia/Shanghai today
  --force                        overwrite existing guide and quality template
  --skip-probe                   do not run xcodebuild/xcrun probes
  --json                         print JSON
  --help                         show this help

Example:
  npm run ios:animation-review-pack -- \\
    --operator "NG" \\
    --device "iPhone 15 Pro Simulator / iOS 18" \\
    --backend-url https://qwish.example.com \\
    --renderer "SwiftUI Canvas" \\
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
    backendUrl: process.env.PET_PARADISE_IOS_BACKEND_URL || '',
    renderer: 'SwiftUI Canvas',
    scheme: 'Qwish',
    configuration: 'Debug',
    autoRecord: false,
    recordDuration: 8,
    recordWarmup: 3,
    reviewDir: '',
    outputDir: 'docs/prelaunch',
    dateLabel: shanghaiDateLabel(),
    force: false,
    skipProbe: false,
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--operator') args.operator = argv[++i];
    else if (arg === '--device') args.device = argv[++i];
    else if (arg === '--backend-url') args.backendUrl = argv[++i];
    else if (arg === '--renderer') args.renderer = argv[++i];
    else if (arg === '--scheme') args.scheme = argv[++i];
    else if (arg === '--configuration') args.configuration = argv[++i];
    else if (arg === '--auto-record') args.autoRecord = true;
    else if (arg === '--record-duration') args.recordDuration = Number(argv[++i]);
    else if (arg === '--record-warmup') args.recordWarmup = Number(argv[++i]);
    else if (arg === '--review-dir') args.reviewDir = argv[++i];
    else if (arg === '--output-dir') args.outputDir = argv[++i];
    else if (arg === '--date-label') args.dateLabel = argv[++i];
    else if (arg === '--force') args.force = true;
    else if (arg === '--skip-probe') args.skipProbe = true;
    else if (arg === '--json') args.json = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }

  for (const key of ['operator', 'device', 'backendUrl', 'renderer', 'scheme', 'configuration', 'reviewDir', 'outputDir', 'dateLabel']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  if (!args.reviewDir) args.reviewDir = `docs/prelaunch/ios-animation-review-${args.dateLabel}`;
  if (!Number.isFinite(args.recordDuration) || args.recordDuration <= 0) {
    throw new Error('--record-duration must be a positive number of seconds');
  }
  if (!Number.isFinite(args.recordWarmup) || args.recordWarmup < 0) {
    throw new Error('--record-warmup must be a non-negative number of seconds');
  }
  args.reviewDir = path.resolve(ROOT, args.reviewDir);
  args.outputDir = path.resolve(ROOT, args.outputDir || 'docs/prelaunch');
  return args;
}

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'));
}

function rel(file) {
  return path.relative(ROOT, file).split(path.sep).join('/');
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

function parseSimulatorList(stdout, deviceName) {
  try {
    const devices = Object.values(JSON.parse(stdout).devices || {}).flat();
    return devices
      .filter(device => device?.isAvailable !== false)
      .map(device => ({
        name: device.name,
        udid: device.udid,
        state: device.state,
        exactMatch: device.name === deviceName,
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
      errors: ['Xcode probe skipped; animation review pack is not launch evidence'],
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
    simulators = parseSimulatorList(result.stdout, args.device);
    if (!simulators.some(device => device.exactMatch)) errors.push(`No available simulator named ${args.device}`);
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

function manifestState(manifest, renderer) {
  const reviews = Array.isArray(manifest.reviews) ? manifest.reviews : [];
  const reviewKeys = new Set(reviews.map(review => String(review.key)));
  const requiredReviewFiles = Array.isArray(manifest.requiredReviewFiles)
    ? manifest.requiredReviewFiles.map(String)
    : [];
  const requiredQualityChecks = Array.isArray(manifest.requiredQualityChecks)
    ? manifest.requiredQualityChecks.map(String)
    : [];
  const requiredDefectFlags = Array.isArray(manifest.requiredDefectFlags)
    ? manifest.requiredDefectFlags.map(String)
    : [];
  const requiredCaptureMetadata = Array.isArray(manifest.requiredCaptureMetadata)
    ? manifest.requiredCaptureMetadata.map(String)
    : [];
  const contract = manifest.renderQualityContract && typeof manifest.renderQualityContract === 'object'
    ? manifest.renderQualityContract
    : {};
  const missingReviews = REQUIRED_REVIEWS.filter(key => !reviewKeys.has(key));
  const missingRequiredFiles = REQUIRED_REVIEWS
    .map(key => `ios-animation-${key}`)
    .filter(file => !requiredReviewFiles.includes(file));
  const missingQualityChecks = REQUIRED_QUALITY_CHECKS.filter(check => !requiredQualityChecks.includes(check));
  const missingDefectFlags = REQUIRED_DEFECT_FLAGS.filter(flag => !requiredDefectFlags.includes(flag));
  const missingCaptureMetadata = REQUIRED_CAPTURE_METADATA.filter(field => !requiredCaptureMetadata.includes(field));
  const renderQualityErrors = Object.entries(REQUIRED_RENDER_QUALITY_CONTRACT)
    .filter(([key, expected]) => contract[key] !== expected)
    .map(([key, expected]) => `${key} must be ${expected}`);
  const rendererAllowed = ALLOWED_RENDERERS.includes(renderer);
  const rendererMatchesManifest = manifest.renderer === renderer;
  const errors = [
    manifest.bundleIdentifier === 'com.qwish.petparadise' ? '' : 'review manifest bundleIdentifier must be com.qwish.petparadise',
    rendererAllowed ? '' : `renderer must be one of: ${ALLOWED_RENDERERS.join(', ')}`,
    rendererMatchesManifest ? '' : `review manifest renderer ${manifest.renderer || '<missing>'} must match --renderer ${renderer}`,
    manifest.requiresSpriteSheet === true ? '' : 'review manifest must require sprite sheet playback',
    manifest.requiresZeroGif === true ? '' : 'review manifest must require zero GIF runtime',
    missingReviews.length ? `review manifest missing reviews: ${missingReviews.join(', ')}` : '',
    missingRequiredFiles.length ? `review manifest missing requiredReviewFiles: ${missingRequiredFiles.join(', ')}` : '',
    missingQualityChecks.length ? `review manifest missing requiredQualityChecks: ${missingQualityChecks.join(', ')}` : '',
    missingDefectFlags.length ? `review manifest missing requiredDefectFlags: ${missingDefectFlags.join(', ')}` : '',
    missingCaptureMetadata.length ? `review manifest missing requiredCaptureMetadata: ${missingCaptureMetadata.join(', ')}` : '',
    renderQualityErrors.length ? `review manifest renderQualityContract invalid: ${renderQualityErrors.join('; ')}` : '',
  ].filter(Boolean);
  return {
    ok: errors.length === 0,
    rendererAllowed,
    rendererMatchesManifest,
    missingReviews,
    missingRequiredFiles,
    missingQualityChecks,
    missingDefectFlags,
    missingCaptureMetadata,
    renderQualityErrors,
    errors,
  };
}

function failClosedTemplateMeta(args, kind) {
  return {
    ok: false,
    template: true,
    notLaunchEvidence: true,
    replacesAnimationEvidence: false,
    kind,
    operator: args.operator || null,
    device: args.device || null,
    renderer: args.renderer,
    createdAt: new Date().toISOString(),
  };
}

function rubricMarkdownRows(rubric = VISUAL_DEFECT_RUBRIC) {
  return Object.entries(rubric)
    .flatMap(([review, items]) => items.map(item => (
      `| ${review} | ${item.key} | ${item.requiredObservation.replaceAll('|', '/')} | ${item.passCondition.replaceAll('|', '/')} | ${item.blockingDefects.join(', ')} |`
    )))
    .join('\n');
}

function visualQualityTemplate(args, manifest) {
  return {
    ...failClosedTemplateMeta(args, 'ios-animation-visual-quality'),
    reviewer: args.operator || null,
    reviewManifest: rel(REVIEW_MANIFEST_FILE),
    sourceFile: manifest.sourceFile || 'ios-native/Sources/QwishAnimation/QwishSpriteSheetAnimation.swift',
    uiEntryFile: manifest.uiEntryFile || 'ios-native/Sources/QwishUI/QwishNativeScreens.swift',
    requiredCaptureMetadata: REQUIRED_CAPTURE_METADATA,
    capture: {
      nativeRunSessionId: '<stable id from this simulator/device recording run>',
      device: args.device || '<iPhone simulator/device>',
      renderer: args.renderer,
      reviewDir: rel(args.reviewDir),
      appBuild: '<bundle version/build>',
      appCommit: '<git commit hash of reviewed native build>',
      screenScale: null,
      captureSource: args.device ? `Xcode native capture on ${args.device}` : '<Xcode simulator | Xcode device | TestFlight device>',
      startedAt: null,
      completedAt: null,
      sameNativeRunConfirmed: false,
      reducedMotionFallbackReviewed: false,
    },
    reviewedFiles: Object.fromEntries(REQUIRED_REVIEWS.map(review => [review, `ios-animation-${review}`])),
    fileReviews: Object.fromEntries(REQUIRED_REVIEWS.map(review => [review, {
      reviewed: false,
      sha256: '<sha256 of the reviewed media>',
      operatorNote: '',
    }])),
    requiredMediaFiles: Object.fromEntries(REQUIRED_REVIEWS.map(review => [
      review,
      `ios-animation-${review}.{png,jpg,jpeg,mp4,mov}`,
    ])),
    checks: Object.fromEntries(REQUIRED_QUALITY_CHECKS.map(check => [check, false])),
    defects: Object.fromEntries(REQUIRED_DEFECT_FLAGS.map(flag => [flag, null])),
    visualDefectRubric: VISUAL_DEFECT_RUBRIC,
    renderQualityContract: manifest.renderQualityContract || REQUIRED_RENDER_QUALITY_CONTRACT,
    instructions: 'Set ok=true only after real native Xcode movement/capture/battle/gacha visual review files exist, fileReviews sha256 values match those media files, and all checks/defects are confirmed.',
  };
}

function renderReviewGuide(args, manifest) {
  const reviewRows = (manifest.reviews || [])
    .filter(review => REQUIRED_REVIEWS.includes(String(review.key)))
    .map(review => `| ${review.label || review.key} | ${review.fileBasename || `ios-animation-${review.key}`} | ${review.preferredMedia || 'mp4'} | ${review.scene || '-'} | ${String(review.focus || '').replaceAll('|', '/')} |`)
    .join('\n');
  const reviewDir = rel(args.reviewDir);
  return `# iOS Native Animation Review Guide

This guide is not launch evidence. It names the real native screenshots or
videos that must be recorded from \`ios-native/QwishNative.xcodeproj\` before
\`npm run ios:animation-evidence\` can pass.

## Run Metadata

- Operator: ${args.operator || '<fill before run>'}
- Device: ${args.device || '<iPhone simulator/device>'}
- Renderer: ${args.renderer}
- Review directory: \`${reviewDir}\`
- Manifest: \`${rel(REVIEW_MANIFEST_FILE)}\`

## Required Native Media

Do not create placeholder media. Each file must be a real native screenshot or
video with valid signature; images below 320x240 and duplicate files reused
across reviews are rejected.
For simulator runs, \`ios-animation-recording-${args.dateLabel}.sh\` can build,
install, launch, and record the four preferred MP4 files with \`xcrun simctl io recordVideo\`.

| Review | File basename | Preferred media | Native scene | Focus |
|---|---|---|---|---|
${reviewRows}

## Required Files

${REQUIRED_REVIEWS.map(review => `- \`${reviewDir}/ios-animation-${review}{.png,.jpg,.jpeg,.mp4,.mov}\``).join('\n')}
- \`${reviewDir}/${QUALITY_ATTESTATION_FILE}\`

## Visual Defect Rubric

Any blocking defect below must keep \`${QUALITY_ATTESTATION_FILE}\` fail-closed.

| Review | Check | Required observation | Pass condition | Blocking defect flags |
|---|---|---|---|---|
${rubricMarkdownRows()}

## SHA256 Binding Helper

After the native media files are real and reviewed, bind each file to
\`ios-animation-visual-quality.json\`. The recording helper writes MP4 by
default; if you captured PNG/JPG/MOV instead, the binding helper will discover
the first matching media file for each required review. It only writes
\`fileReviews.<review>.sha256\`; it does not mark \`ok\`, \`reviewed\`,
\`checks\`, or \`defects\` as passing.
Before writing, it rejects empty/text placeholder media, invalid PNG/JPEG/MP4/MOV
signatures, images below 320x240, and duplicate media reused across reviews.

The visual quality JSON must also be completed with native capture metadata:
\`nativeRunSessionId\`, \`device\`, \`renderer\`, \`reviewDir\`,
\`appBuild\`, \`appCommit\`, \`screenScale\`, \`captureSource\`,
\`startedAt\`, \`completedAt\`, \`sameNativeRunConfirmed: true\`, and
\`reducedMotionFallbackReviewed: true\`.
Use one session id for all four media files from the same native run.

\`\`\`bash
node docs/prelaunch/ios-animation-bind-quality-${args.dateLabel}.mjs
\`\`\`

## Evidence Command

\`\`\`bash
npm run ios:animation-evidence -- \\
  --operator "<operator>" \\
  --device "<iPhone simulator/device>" \\
  --renderer "${args.renderer}" \\
  --review-dir ${reviewDir} \\
  --operator-checklist docs/prelaunch/ios-animation-operator-checklist-${args.dateLabel}.md \\
  --report docs/prelaunch/ios-animation-evidence-${args.dateLabel}.json \\
  --json
\`\`\`

For a first-pass simulator capture, generate the pack with
\`--auto-record --record-duration <seconds> --record-warmup <seconds>\`, or set
\`QWISH_IOS_ANIMATION_AUTO_RECORD=1\` before running the generated shell. This
only writes candidate MP4 files faster; the visual-quality JSON stays
fail-closed until a human reviews every clip.
`;
}

function renderVisualQualityBindingHelper(args) {
  const reviewMap = Object.fromEntries(REQUIRED_REVIEWS.map(review => [review, `ios-animation-${review}`]));
  const helperDevice = JSON.stringify(args.device || '<iPhone simulator/device>');
  const helperRenderer = JSON.stringify(args.renderer);
  const helperCaptureSource = JSON.stringify(args.device ? `Xcode native capture on ${args.device}` : '<Xcode simulator | Xcode device | TestFlight device>');
  return `#!/usr/bin/env node
import { access, open, readFile, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const REVIEW_DIR = path.join(ROOT, '${rel(args.reviewDir)}');
const QUALITY_FILE = path.join(REVIEW_DIR, '${QUALITY_ATTESTATION_FILE}');
const SESSION_MANIFEST_FILE = path.join(REVIEW_DIR, '${CAPTURE_SESSION_FILE}');
const REVIEW_FILES = ${JSON.stringify(reviewMap, null, 2)};
const REVIEW_EXTENSIONS = ${JSON.stringify(ANIMATION_REVIEW_EXTENSIONS)};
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
      : \`invalid \${ext.slice(1).toUpperCase()} signature\`;
  }
  return \`unsupported review extension: \${extension}\`;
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
    const buffer = await readFile(file);
    const isPng = buffer.length >= 24
      && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      && buffer.readUInt32BE(8) === 13
      && buffer.subarray(12, 16).toString('ascii') === 'IHDR';
    if (isPng) return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };

    if (buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xd8) {
      const startOfFrame = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
      let offset = 2;
      while (offset + 3 < buffer.length) {
        while (offset < buffer.length && buffer[offset] === 0xff) offset += 1;
        const marker = buffer[offset];
        offset += 1;
        if (marker === 0xd8 || marker === 0x01) continue;
        if (marker === 0xd9 || marker === 0xda || offset + 2 > buffer.length) break;
        const segmentLength = buffer.readUInt16BE(offset);
        if (segmentLength < 2 || offset + segmentLength > buffer.length) break;
        if (startOfFrame.has(marker) && segmentLength >= 7) {
          return { width: buffer.readUInt16BE(offset + 5), height: buffer.readUInt16BE(offset + 3) };
        }
        offset += segmentLength;
      }
    }
    return { width: 0, height: 0 };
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
      ? \`review image is too small: expected at least \${MIN_REVIEW_IMAGE_WIDTH}x\${MIN_REVIEW_IMAGE_HEIGHT}, got \${dimensions.width}x\${dimensions.height}\`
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
    const file = path.join(REVIEW_DIR, \`\${basename}\${extension}\`);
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
quality.requiredCaptureMetadata = ${JSON.stringify(REQUIRED_CAPTURE_METADATA, null, 2)};
quality.capture = quality.capture && typeof quality.capture === 'object'
  ? quality.capture
  : {};
quality.capture.nativeRunSessionId = usableString(quality.capture.nativeRunSessionId)
  ? quality.capture.nativeRunSessionId
  : (usableString(sessionManifest?.captureRunId) ? sessionManifest.captureRunId : '<stable id from this simulator/device recording run>');
quality.capture.device = usableString(quality.capture.device)
  ? quality.capture.device
  : (usableString(sessionManifest?.device) ? sessionManifest.device : ${helperDevice});
quality.capture.renderer = usableString(quality.capture.renderer)
  ? quality.capture.renderer
  : (usableString(sessionManifest?.renderer) ? sessionManifest.renderer : ${helperRenderer});
quality.capture.reviewDir = usableString(quality.capture.reviewDir) ? quality.capture.reviewDir : rel(REVIEW_DIR);
quality.capture.appBuild = usableString(quality.capture.appBuild)
  ? quality.capture.appBuild
  : (usableString(sessionManifest?.appBuild) ? sessionManifest.appBuild : '<bundle version/build>');
quality.capture.appCommit = usableString(quality.capture.appCommit)
  ? quality.capture.appCommit
  : (usableString(sessionManifest?.gitCommit) ? sessionManifest.gitCommit : '<git commit hash of reviewed native build>');
if (typeof quality.capture.screenScale !== 'number') quality.capture.screenScale = null;
quality.capture.captureSource = usableString(quality.capture.captureSource)
  && (!sessionManifest || quality.capture.captureSource !== ${helperCaptureSource})
  ? quality.capture.captureSource
  : (usableString(sessionManifest?.captureSource) ? sessionManifest.captureSource : ${helperCaptureSource});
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
    missing.push(\`\${basename}{\${REVIEW_EXTENSIONS.join(',')}}\`);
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

await writeFile(QUALITY_FILE, \`\${JSON.stringify(quality, null, 2)}\\n\`);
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
`;
}

function renderRecordingShell(args, manifest) {
  const reviews = Array.isArray(manifest.reviews) ? manifest.reviews : [];
  const byKey = new Map(reviews.map(review => [String(review.key), review]));
  const reviewLines = REQUIRED_REVIEWS.map(review => `  "${review}"`).join('\n');
  const targetCase = REQUIRED_REVIEWS
    .map(review => `    "${review}") CAPTURE_TARGET="${CAPTURE_TARGET_BY_REVIEW[review]}" ;;`)
    .join('\n');
  const focusCase = REQUIRED_REVIEWS
    .map(review => {
      const item = byKey.get(review) || {};
      const scene = shellEscape(item.scene || review);
      const focus = shellEscape(item.focus || `Record native ${review} animation.`);
      return `    "${review}") echo "Scene: ${scene}"; echo "Focus: ${focus}" ;;`;
    })
    .join('\n');
  const reviewDir = rel(args.reviewDir);

  return `#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
IOS_ROOT="$ROOT/ios-native"
OUTPUT_DIR="$ROOT/${reviewDir}"
SESSION_MANIFEST="$OUTPUT_DIR/${CAPTURE_SESSION_FILE}"
DERIVED_DATA="$OUTPUT_DIR/DerivedData"
SCHEME="${shellEscape(args.scheme)}"
CONFIGURATION="${shellEscape(args.configuration)}"
DEVICE_NAME="${shellEscape(args.device)}"
BACKEND_URL="${shellEscape(args.backendUrl || '<SET_QWISH_API_BASE_URL>')}"
AUTO_RECORD="\${QWISH_IOS_ANIMATION_AUTO_RECORD:-${args.autoRecord ? '1' : '0'}}"
RECORD_DURATION_SECONDS="\${QWISH_IOS_ANIMATION_RECORD_DURATION:-${args.recordDuration}}"
RECORD_WARMUP_SECONDS="\${QWISH_IOS_ANIMATION_RECORD_WARMUP:-${args.recordWarmup}}"
BUNDLE_ID="${BUNDLE_ID}"

if [[ "$BACKEND_URL" == *example* || "$BACKEND_URL" != https://* ]]; then
  echo "QWISH_API_BASE_URL must be a real HTTPS backend URL, got: $BACKEND_URL" >&2
  exit 2
fi

mkdir -p "$OUTPUT_DIR"
CAPTURE_STARTED_AT="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
GIT_COMMIT="$(git -C "$ROOT" rev-parse HEAD)"
CAPTURE_RUN_ID="animation-$(date -u +"%Y%m%dT%H%M%SZ")-\${GIT_COMMIT:0:7}"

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

export SESSION_MANIFEST CAPTURE_RUN_ID CAPTURE_STARTED_AT GIT_COMMIT APP_BUILD_LABEL DEVICE_NAME BACKEND_URL SCHEME CONFIGURATION AUTO_RECORD RECORD_DURATION_SECONDS RECORD_WARMUP_SECONDS UDID APP_PATH OUTPUT_DIR
/usr/bin/python3 - <<'PY'
import json
import os
from pathlib import Path

manifest = {
    "ok": False,
    "notLaunchEvidence": True,
    "replacesAnimationEvidence": False,
    "captureRunId": os.environ["CAPTURE_RUN_ID"],
    "startedAt": os.environ["CAPTURE_STARTED_AT"],
    "completedAt": None,
    "gitCommit": os.environ["GIT_COMMIT"],
    "appBuild": os.environ["APP_BUILD_LABEL"],
    "backendUrl": os.environ["BACKEND_URL"],
    "device": os.environ["DEVICE_NAME"],
    "deviceUdid": os.environ["UDID"],
    "renderer": "${shellEscape(args.renderer)}",
    "captureSource": "Xcode native animation recording on " + os.environ["DEVICE_NAME"],
    "scheme": os.environ["SCHEME"],
    "configuration": os.environ["CONFIGURATION"],
    "autoRecord": os.environ["AUTO_RECORD"] == "1",
    "recordDurationSeconds": os.environ["RECORD_DURATION_SECONDS"],
    "recordWarmupSeconds": os.environ["RECORD_WARMUP_SECONDS"],
    "appPath": os.environ["APP_PATH"],
    "requiredReviews": ${JSON.stringify(REQUIRED_REVIEWS)},
    "mediaCaptured": 0,
    "mediaFiles": [],
}
Path(os.environ["SESSION_MANIFEST"]).write_text(json.dumps(manifest, indent=2) + "\\n")
PY

echo "[4/6] Installing and launching $BUNDLE_ID"
xcrun simctl install "$UDID" "$APP_PATH"
SIMCTL_CHILD_QWISH_API_BASE_URL="$BACKEND_URL" xcrun simctl launch --terminate-running-process "$UDID" "$BUNDLE_ID"
open -a Simulator
if [[ "$AUTO_RECORD" == "1" ]]; then
  echo "Auto-record mode is enabled; each target warms up $RECORD_WARMUP_SECONDS seconds and records $RECORD_DURATION_SECONDS seconds."
  echo "Human visual review is still required before ios:animation-evidence can pass."
else
  echo "Prompted recording mode is enabled; press Enter to start and stop each recording."
fi

echo "[5/6] Record required native animation reviews"
REVIEWS=(
${reviewLines}
)

cat <<'EOF'
Expected output files:
  ios-animation-movement.mp4
  ios-animation-capture.mp4
  ios-animation-battle.mp4
  ios-animation-gacha.mp4
EOF

for review in "\${REVIEWS[@]}"; do
  CAPTURE_TARGET=""
  case "$review" in
${targetCase}
  esac
  case "$review" in
${focusCase}
  esac
  MEDIA="$OUTPUT_DIR/ios-animation-$review.mp4"
  echo ""
  echo "Launching native app with QWISH_CAPTURE_TARGET=$CAPTURE_TARGET"
  SIMCTL_CHILD_QWISH_API_BASE_URL="$BACKEND_URL" \\
    SIMCTL_CHILD_QWISH_CAPTURE_TARGET="$CAPTURE_TARGET" \\
    xcrun simctl launch --terminate-running-process "$UDID" "$BUNDLE_ID"
  if [[ "$AUTO_RECORD" == "1" ]]; then
    echo "Waiting $RECORD_WARMUP_SECONDS seconds before auto-recording $MEDIA"
    sleep "$RECORD_WARMUP_SECONDS"
  else
    echo "Navigate the native app to the review scene above and trigger the animation."
    echo "Press Enter to start recording $MEDIA"
    read -r _
  fi
  rm -f "$MEDIA"
  xcrun simctl io "$UDID" recordVideo "$MEDIA" &
  REC_PID=$!
  if [[ "$AUTO_RECORD" == "1" ]]; then
    echo "Recording for $RECORD_DURATION_SECONDS seconds. Candidate media still needs human review."
    sleep "$RECORD_DURATION_SECONDS"
  else
    echo "Recording. Exercise the animation clearly, then press Enter to stop."
    read -r _
  fi
  kill -INT "$REC_PID" || true
  wait "$REC_PID" || true
  if [[ ! -s "$MEDIA" ]]; then
    echo "Recording did not produce a non-empty file: $MEDIA" >&2
    exit 5
  fi
done

echo "[6/6] Next steps"
/usr/bin/python3 - <<'PY'
import json
import os
from pathlib import Path

manifest_path = Path(os.environ["SESSION_MANIFEST"])
manifest = json.loads(manifest_path.read_text())
manifest["completedAt"] = os.popen('date -u +"%Y-%m-%dT%H:%M:%SZ"').read().strip()
extensions = {".mp4", ".mov", ".png", ".jpg", ".jpeg"}
files = sorted(p.name for p in Path(os.environ["OUTPUT_DIR"]).iterdir() if p.name.startswith("ios-animation-") and p.suffix.lower() in extensions)
manifest["mediaCaptured"] = len(files)
manifest["mediaFiles"] = files
manifest_path.write_text(json.dumps(manifest, indent=2) + "\\n")
PY
cat <<'EOF'
Bind SHA256 values into ios-animation-visual-quality.json after reviewing the four videos:

node docs/prelaunch/ios-animation-bind-quality-${args.dateLabel}.mjs

Then fill capture.nativeRunSessionId, capture.device, capture.renderer,
capture.reviewDir, capture.appBuild, capture.appCommit, capture.screenScale,
capture.captureSource, capture.startedAt, capture.completedAt,
capture.sameNativeRunConfirmed=true, capture.reducedMotionFallbackReviewed=true,
reviewed=true, and operatorNote for each fileReviews entry, then run:

npm run ios:animation-evidence -- \\
  --operator "<operator>" \\
  --device "<iPhone simulator/device>" \\
  --renderer "SwiftUI Canvas" \\
  --review-dir ${reviewDir} \\
  --operator-checklist docs/prelaunch/ios-animation-operator-checklist-${args.dateLabel}.md \\
  --report docs/prelaunch/ios-animation-evidence-${args.dateLabel}.json \\
  --json

This recording script is not launch evidence by itself.
EOF
`;
}

async function writeFilePreserving(file, content, force) {
  const alreadyExists = await exists(file);
  if (alreadyExists && !force) {
    return { file: rel(file), written: false, preserved: true };
  }
  await writeFile(file, content);
  return { file: rel(file), written: true, preserved: false };
}

function renderMarkdown(pack, manifest) {
  const writtenFiles = [pack.operatorChecklistResult, ...pack.templates].filter(Boolean);
  const lines = [
    '# iOS Native Animation Review Pack',
    '',
    `Generated at: ${pack.createdAt}`,
    `Status: ${pack.status.toUpperCase()}`,
    `Operator checklist: ${pack.operatorChecklist}`,
    `Recording shell: ${pack.recordingShell}`,
    `Recording mode: ${pack.autoRecord ? `auto ${pack.recordDurationSeconds}s after ${pack.recordWarmupSeconds}s warmup` : 'prompted manual start/stop'}`,
    `Review directory: ${pack.reviewDir}`,
    `Capture session manifest: ${pack.captureSessionManifest}`,
    '',
    'This pack is not animation evidence. It creates a guide, a simulator recording helper, and fail-closed visual-quality JSON only; real native movement, capture, battle, and gacha screenshots/videos are still required.',
    '',
    '## Xcode Probe',
    '',
    `- Ready: ${pack.xcodeProbe.ok ? 'yes' : 'no'}`,
    `- Developer directory: ${pack.xcodeProbe.developerDir || '-'}`,
    `- Version: ${pack.xcodeProbe.version || '-'}`,
    `- Project schemes: ${(pack.xcodeProbe.project?.schemes || []).join(', ') || '-'}`,
    `- Matching simulator: ${pack.xcodeProbe.simulators?.some(item => item.exactMatch) ? 'yes' : 'no'}`,
    '',
    '## Manifest',
    '',
    `- Manifest: ${pack.reviewManifest}`,
    `- Renderer: ${manifest.renderer}`,
    `- Source: ${manifest.sourceFile}`,
    `- UI entry: ${manifest.uiEntryFile}`,
    `- Requires sprite sheet: ${manifest.requiresSpriteSheet === true ? 'yes' : 'no'}`,
    `- Requires zero GIF: ${manifest.requiresZeroGif === true ? 'yes' : 'no'}`,
    '',
    '## Written Files',
    '',
    ...writtenFiles.map(item => `- ${item.file} — ${item.written ? 'written' : 'preserved existing file'}`),
    '',
    '## Required Native Media',
    '',
    ...REQUIRED_REVIEWS.map(review => `- ${pack.reviewDir}/ios-animation-${review}{.png,.jpg,.jpeg,.mp4,.mov}`),
    `- ${pack.reviewDir}/${CAPTURE_SESSION_FILE}`,
    '',
    '## Capture Session Manifest',
    '',
    'The recording helper writes `ios-animation-capture-session.json` with the native animation run id, git commit, app build label, backend URL, simulator device/UDID, renderer, capture start/end timestamps, and captured media list. The SHA256 helper uses it to prefill `capture` metadata while keeping `sameNativeRunConfirmed`, `reducedMotionFallbackReviewed`, `ok`, `checks`, and `defects` fail-closed for human review.',
    '',
    '## Visual Defect Rubric',
    '',
    'Any listed blocking defect must keep the visual-quality JSON fail-closed.',
    '',
    '| Review | Check | Required observation | Pass condition | Blocking defect flags |',
    '|---|---|---|---|---|',
    rubricMarkdownRows(pack.visualDefectRubric),
    '',
    '## Operator Rule',
    '',
    '- Record from the native Xcode app target, not a browser or WebView preview.',
    '- Use video when timing matters; still images are acceptable only when the native animation state is clear.',
    '- Confirm no blur or overscaled sprite, black-line frame artifact, retained ghosting, frame jitter, GIF fallback, or web preview artifact.',
    '- Fill `ios-animation-visual-quality.json` only after the four real native media files exist, all files come from the same native run, the reduced-motion fallback has been reviewed, and each `fileReviews.<review>.sha256` matches the reviewed file.',
    '',
    '## Recording Command',
    '',
    '```bash',
    `bash ${pack.recordingShell}`,
    '```',
    '',
    'Set `QWISH_IOS_ANIMATION_AUTO_RECORD=1` and optionally `QWISH_IOS_ANIMATION_RECORD_DURATION=<seconds>` / `QWISH_IOS_ANIMATION_RECORD_WARMUP=<seconds>` when running the shell to override the generated mode. Auto-record only creates candidate MP4 files; the visual-quality JSON remains fail-closed until human review fills capture metadata, checks, defects, same-run confirmation, reduced-motion review, and per-file notes.',
    '',
    '## SHA256 Binding Helper',
    '',
    'Run this after recording or capturing the four real native media files. It writes only the matching `fileReviews.<review>.sha256` values and preserves the fail-closed review flags; it does not mark `ok`, `reviewed`, `checks`, or `defects` as passing.',
    'Before writing, it rejects empty/text placeholder media, invalid PNG/JPEG/MP4/MOV signatures, images below 320x240, and duplicate media reused across reviews.',
    '',
    '```bash',
    `node ${pack.visualQualityBindingHelper}`,
    '```',
    '',
    '## Evidence Command',
    '',
    '```bash',
    'npm run ios:animation-evidence -- \\',
    '  --operator "<operator>" \\',
    '  --device "<iPhone simulator/device>" \\',
    `  --renderer "${pack.renderer}" \\`,
    `  --review-dir ${pack.reviewDir} \\`,
    `  --operator-checklist ${pack.operatorChecklist} \\`,
    `  --report docs/prelaunch/ios-animation-evidence-${pack.dateLabel}.json \\`,
    '  --json',
    '```',
    '',
  ];
  return `${lines.join('\n')}\n`;
}

export async function prepareIosAnimationReviewPack(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  const manifest = await readJson(REVIEW_MANIFEST_FILE);
  const manifestCheck = manifestState(manifest, args.renderer);
  await mkdir(args.outputDir, { recursive: true });
  await mkdir(args.reviewDir, { recursive: true });

  const reportFile = path.join(args.outputDir, `ios-animation-review-pack-${args.dateLabel}.json`);
  const markdownFile = path.join(args.outputDir, `ios-animation-review-pack-${args.dateLabel}.md`);
  const operatorChecklist = path.join(args.outputDir, `ios-animation-operator-checklist-${args.dateLabel}.md`);
  const recordingShell = path.join(args.outputDir, `ios-animation-recording-${args.dateLabel}.sh`);
  const visualQualityBindingHelper = path.join(args.outputDir, `ios-animation-bind-quality-${args.dateLabel}.mjs`);
  const guideFile = path.join(args.reviewDir, REVIEW_GUIDE_FILE);
  const visualQualityFile = path.join(args.reviewDir, QUALITY_ATTESTATION_FILE);
  const captureSessionManifest = path.join(args.reviewDir, CAPTURE_SESSION_FILE);
  const xcodeProbe = await probeXcode(args);
  const backendUrlOk = validHttpsUrl(args.backendUrl);
  const operatorChecklistResult = await writeFilePreserving(
    operatorChecklist,
    markdownAnimationChecklist({
      operator: args.operator,
      device: args.device,
      renderer: args.renderer,
      reviewDir: args.reviewDir,
      checklistFile: operatorChecklist,
    }),
    args.force,
  );
  const templates = [
    await writeFilePreserving(
      guideFile,
      renderReviewGuide(args, manifest),
      args.force,
    ),
    await writeFilePreserving(
      visualQualityFile,
      `${JSON.stringify(visualQualityTemplate(args, manifest), null, 2)}\n`,
      args.force,
    ),
    await writeFilePreserving(
      recordingShell,
      renderRecordingShell(args, manifest),
      true,
    ),
    await writeFilePreserving(
      visualQualityBindingHelper,
      renderVisualQualityBindingHelper(args),
      true,
    ),
  ];
  await chmod(recordingShell, 0o755);
  await chmod(visualQualityBindingHelper, 0o755);

  const packOk = manifestCheck.ok && backendUrlOk && xcodeProbe.ok;

  const pack = {
    ok: packOk,
    status: packOk ? 'ready-for-native-animation-recording' : 'blocked-before-native-animation-recording',
    createdAt: new Date().toISOString(),
    reportFile: rel(reportFile),
    markdownFile: rel(markdownFile),
    operatorChecklist: rel(operatorChecklist),
    operatorChecklistWritten: operatorChecklistResult.written,
    operatorChecklistPreserved: operatorChecklistResult.preserved,
    recordingShell: rel(recordingShell),
    visualQualityBindingHelper: rel(visualQualityBindingHelper),
    reviewDir: rel(args.reviewDir),
    captureSessionManifest: rel(captureSessionManifest),
    notLaunchEvidence: true,
    replacesAnimationEvidence: false,
    requiresFullXcode: true,
    requiresNativeMedia: true,
    requiresVisualQualityAttestation: true,
    requiresHumanNavigation: !args.autoRecord,
    requiresHumanReview: true,
    supportsAutomatedRecording: true,
    autoRecord: args.autoRecord,
    recordDurationSeconds: args.recordDuration,
    recordWarmupSeconds: args.recordWarmup,
    operator: args.operator || null,
    device: args.device || null,
    backendUrl: args.backendUrl || null,
    backendUrlOk,
    renderer: args.renderer,
    scheme: args.scheme,
    configuration: args.configuration,
    dateLabel: args.dateLabel,
    reviewManifest: rel(REVIEW_MANIFEST_FILE),
    requiredReviews: REQUIRED_REVIEWS,
    requiredMediaFiles: REQUIRED_REVIEWS.map(review => `ios-animation-${review}{.png,.jpg,.jpeg,.mp4,.mov}`),
    visualDefectRubric: VISUAL_DEFECT_RUBRIC,
    qualityAttestationFile: QUALITY_ATTESTATION_FILE,
    manifestCheck,
    xcodeProbe,
    operatorChecklistResult,
    templates,
    nextCommands: [
      `bash ${rel(recordingShell)}`,
      `node ${rel(visualQualityBindingHelper)}`,
      `npm run ios:animation-evidence -- --operator "${args.operator || 'NG'}" --device "${args.device || 'iPhone simulator/device'}" --renderer "${args.renderer}" --review-dir ${rel(args.reviewDir)} --operator-checklist ${rel(operatorChecklist)} --report docs/prelaunch/ios-animation-evidence-${args.dateLabel}.json --json`,
      'npm run ios:gate -- --json',
    ],
    errors: [
      backendUrlOk ? '' : 'backend URL must be a real HTTPS URL and must not be an example placeholder',
      ...manifestCheck.errors,
      ...xcodeProbe.errors,
    ].filter(Boolean),
  };

  await writeFile(reportFile, `${JSON.stringify(pack, null, 2)}\n`);
  await writeFile(markdownFile, renderMarkdown(pack, manifest));
  return pack;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const result = await prepareIosAnimationReviewPack();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(`[${result.status.toUpperCase()}] iOS native animation review pack written: ${result.markdownFile}`);
    }
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[ios-animation-review-pack] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
