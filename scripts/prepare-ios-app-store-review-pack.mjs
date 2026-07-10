#!/usr/bin/env node
import { access, chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectIosAppStoreEvidence } from './collect-ios-app-store-evidence.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REQUIRED_SCREENSHOTS = [1, 2, 3, 4, 5];
const SUBMISSION_SESSION_FILE = 'ios-app-store-submission-session.json';
const REQUIRED_SUBMISSION_METADATA = [
  'submissionRunSessionId',
  'backendUrl',
  'appBuild',
  'appCommit',
  'screenshotSet',
  'privacyLabelsVersion',
  'reviewNotesVersion',
  'startedAt',
  'completedAt',
  'appStoreConnectDraftConfirmed',
  'screenshotsFromSameBuildConfirmed',
  'reviewNotesMatchBackendConfirmed',
  'privacyLabelsReviewedForThisSubmission',
];

function usage() {
  return `Usage: node scripts/prepare-ios-app-store-review-pack.mjs [options]

Writes a fail-closed App Store submission review pack. The generated files guide
the real App Store Connect / screenshot / Review Notes pass but do not satisfy
ios:app-store-evidence until an operator captures real screenshots, binds SHA256
values, fills submission readiness, and uses a final public HTTPS backend.

Options:
  --operator <name>              operator name, default $PET_PARADISE_IOS_OPERATOR
  --backend-url <url>            final reviewer backend URL
  --test-account <text>          reviewer test account note
  --iap-notes <text>             StoreKit sandbox / IAP review note
  --screenshot-dir <dir>         screenshot dir, default docs/prelaunch/ios-app-store-screenshots-<date-label>
  --review-dir <dir>             review dir, default docs/prelaunch/ios-app-store-review-<date-label>
  --output-dir <dir>             output dir, default docs/prelaunch
  --date-label <YYYY-MM-DD>      filename label, default Asia/Shanghai today
  --chrome <path>                deprecated compatibility option; native screenshots never use Chrome
  --force                        overwrite existing templates
  --json                         print JSON
  --help                         show this help

Example:
  npm run ios:app-store-review-pack -- \\
    --operator "NG" \\
    --backend-url https://reviewer.qwish.app \\
    --test-account "reviewer account stored in App Store Connect notes" \\
    --iap-notes "StoreKit sandbox products configured in App Store Connect" \\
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
    backendUrl: process.env.PET_PARADISE_IOS_BACKEND_URL || '',
    testAccount: process.env.PET_PARADISE_IOS_TEST_ACCOUNT || '',
    iapNotes: process.env.PET_PARADISE_IOS_IAP_NOTES || '',
    screenshotDir: '',
    reviewDir: '',
    outputDir: 'docs/prelaunch',
    dateLabel: shanghaiDateLabel(),
    chrome: process.env.PET_PARADISE_CHROME_PATH || '',
    force: false,
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--operator') args.operator = argv[++i];
    else if (arg === '--backend-url') args.backendUrl = argv[++i];
    else if (arg === '--test-account') args.testAccount = argv[++i];
    else if (arg === '--iap-notes') args.iapNotes = argv[++i];
    else if (arg === '--screenshot-dir') args.screenshotDir = argv[++i];
    else if (arg === '--review-dir') args.reviewDir = argv[++i];
    else if (arg === '--output-dir') args.outputDir = argv[++i];
    else if (arg === '--date-label') args.dateLabel = argv[++i];
    else if (arg === '--chrome') args.chrome = argv[++i];
    else if (arg === '--force') args.force = true;
    else if (arg === '--json') args.json = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }

  for (const key of ['operator', 'backendUrl', 'testAccount', 'iapNotes', 'screenshotDir', 'reviewDir', 'outputDir', 'dateLabel', 'chrome']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }

  args.outputDir = path.resolve(ROOT, args.outputDir);
  if (!args.screenshotDir) args.screenshotDir = path.join(args.outputDir, `ios-app-store-screenshots-${args.dateLabel}`);
  if (!args.reviewDir) args.reviewDir = path.join(args.outputDir, `ios-app-store-review-${args.dateLabel}`);
  args.screenshotDir = path.resolve(ROOT, args.screenshotDir);
  args.reviewDir = path.resolve(ROOT, args.reviewDir);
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

function rel(file) {
  return path.relative(ROOT, file).split(path.sep).join('/');
}

function shellEscape(value) {
  return String(value).replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('`', '\\`').replaceAll('$', '\\$');
}

async function writeTextTemplate(file, content, force) {
  const alreadyExists = await exists(file);
  if (alreadyExists && !force) return { file: rel(file), written: false, preserved: true };
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, content);
  return { file: rel(file), written: true, preserved: false };
}

async function writeJsonTemplate(file, payload, force) {
  return writeTextTemplate(file, `${JSON.stringify(payload, null, 2)}\n`, force);
}

function emptyScreenshotReviews(prefix) {
  return Object.fromEntries(REQUIRED_SCREENSHOTS.map(index => [String(index), {
    reviewed: false,
    sha256: `<sha256 of ${prefix}-${index}.png>`,
    operatorNote: '',
  }]));
}

function submissionReadinessTemplate(args) {
  return {
    ok: false,
    template: true,
    notLaunchEvidence: true,
    replacesAppStoreEvidence: false,
    kind: 'ios-app-store-submission-readiness',
    operator: args.operator || null,
    backendUrl: args.backendUrl || '<final public HTTPS reviewer backend URL>',
    createdAt: new Date().toISOString(),
    reviewedAt: null,
    requiredSubmissionMetadata: REQUIRED_SUBMISSION_METADATA,
    submissionRun: {
      submissionRunSessionId: '<stable id for this App Store submission review run>',
      backendUrl: args.backendUrl || '<final public HTTPS reviewer backend URL>',
      appBuild: '<bundle version/build>',
      appCommit: '<git commit hash of submitted native build>',
      screenshotSet: rel(args.screenshotDir),
      privacyLabelsVersion: 2,
      reviewNotesVersion: '<App Store Connect draft/review notes version>',
      startedAt: null,
      completedAt: null,
      appStoreConnectDraftConfirmed: false,
      screenshotsFromSameBuildConfirmed: false,
      reviewNotesMatchBackendConfirmed: false,
      privacyLabelsReviewedForThisSubmission: false,
    },
    screenshotReviews: emptyScreenshotReviews('qwish-screenshot'),
    ipadScreenshotReviews: emptyScreenshotReviews('qwish-ipad-screenshot'),
    instructions: 'Set ok=true and template=false only after App Store Connect draft, final HTTPS reviewer backend, screenshots, privacy labels, Review Notes, native build, git commit, timestamps, and per-screenshot SHA256 bindings are human-reviewed for the same submission run.',
  };
}

function renderScreenshotHelper(args) {
  const screenshotDirRel = rel(args.screenshotDir);
  const reviewDirRel = rel(args.reviewDir);
  return `#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SCREENSHOT_DIR="$ROOT/${screenshotDirRel}"
REVIEW_DIR="$ROOT/${reviewDirRel}"
SESSION_MANIFEST="$REVIEW_DIR/${SUBMISSION_SESSION_FILE}"
BACKEND_URL="${shellEscape(args.backendUrl || '<final HTTPS reviewer backend>')}"
BUNDLE_ID="\${BUNDLE_ID:-com.qwish.petparadise}"
IPHONE_UDID="\${IPHONE_UDID:-}"
IPAD_UDID="\${IPAD_UDID:-}"
CAPTURE_DELAY="\${CAPTURE_DELAY:-2}"

if ! command -v xcrun >/dev/null 2>&1 || ! command -v xcodebuild >/dev/null 2>&1; then
  echo "Full Xcode 26+ is required for native App Store screenshots." >&2
  exit 2
fi

XCODE_MAJOR="$(xcodebuild -version | awk '/^Xcode / { split($2, v, "."); print v[1] }')"
if [[ -z "$XCODE_MAJOR" || "$XCODE_MAJOR" -lt 26 ]]; then
  echo "App Store uploads require Xcode 26 or later with the iOS 26 SDK." >&2
  exit 2
fi

if [[ -z "$IPHONE_UDID" || -z "$IPAD_UDID" ]]; then
  cat >&2 <<'EOF'
Set IPHONE_UDID and IPAD_UDID to booted Xcode simulators that produce accepted
App Store screenshot dimensions. Install the same Qwish build on both devices.
EOF
  exit 2
fi

mkdir -p "$SCREENSHOT_DIR" "$REVIEW_DIR"
CAPTURE_STARTED_AT="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
GIT_COMMIT="$(git -C "$ROOT" rev-parse HEAD)"
SUBMISSION_RUN_SESSION_ID="appstore-$(date -u +"%Y%m%dT%H%M%SZ")-\${GIT_COMMIT:0:7}"
PRIVACY_LABELS_VERSION="$(node -e "const fs=require('fs'); const p='$ROOT/docs/IOS_APP_PRIVACY_LABELS.json'; const j=JSON.parse(fs.readFileSync(p,'utf8')); console.log(j.version ?? 1)")"

echo "[1/3] Capturing native App Store screenshot PNGs into $SCREENSHOT_DIR"

CAPTURE_TARGETS=(home warehouse wild gacha shop)
for offset in "\${!CAPTURE_TARGETS[@]}"; do
  index=$((offset + 1))
  target="\${CAPTURE_TARGETS[$offset]}"

  echo "Capturing iPhone target: $target"
  SIMCTL_CHILD_QWISH_CAPTURE_TARGET="$target" \\
    xcrun simctl launch --terminate-running-process "$IPHONE_UDID" "$BUNDLE_ID" >/dev/null
  sleep "$CAPTURE_DELAY"
  xcrun simctl io "$IPHONE_UDID" screenshot "$SCREENSHOT_DIR/qwish-screenshot-$index.png"

  echo "Capturing iPad target: $target"
  SIMCTL_CHILD_QWISH_CAPTURE_TARGET="$target" \\
    xcrun simctl launch --terminate-running-process "$IPAD_UDID" "$BUNDLE_ID" >/dev/null
  sleep "$CAPTURE_DELAY"
  xcrun simctl io "$IPAD_UDID" screenshot "$SCREENSHOT_DIR/qwish-ipad-screenshot-$index.png"
done

echo ""
read -r -p "Submitted native app bundle version/build: " APP_BUILD
read -r -p "App Store Connect Review Notes version/draft id: " REVIEW_NOTES_VERSION
read -r -p "App Store Connect draft/account note label: " APP_STORE_CONNECT_DRAFT

CAPTURE_COMPLETED_AT="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
export ROOT SCREENSHOT_DIR REVIEW_DIR SESSION_MANIFEST BACKEND_URL CAPTURE_STARTED_AT CAPTURE_COMPLETED_AT GIT_COMMIT SUBMISSION_RUN_SESSION_ID PRIVACY_LABELS_VERSION APP_BUILD REVIEW_NOTES_VERSION APP_STORE_CONNECT_DRAFT
node <<'NODE'
const fs = require('node:fs');
const path = require('node:path');

const root = process.env.ROOT;
const screenshotDir = process.env.SCREENSHOT_DIR;
const screenshotDirRel = path.relative(root, screenshotDir).split(path.sep).join('/');
const reviewDir = process.env.REVIEW_DIR;
const reviewDirRel = path.relative(root, reviewDir).split(path.sep).join('/');
const files = [];
for (let index = 1; index <= 5; index += 1) {
  files.push(\`qwish-screenshot-\${index}.png\`);
  files.push(\`qwish-ipad-screenshot-\${index}.png\`);
}
const manifest = {
  ok: false,
  notLaunchEvidence: true,
  replacesAppStoreEvidence: false,
  submissionRunSessionId: process.env.SUBMISSION_RUN_SESSION_ID,
  startedAt: process.env.CAPTURE_STARTED_AT,
  completedAt: process.env.CAPTURE_COMPLETED_AT,
  backendUrl: process.env.BACKEND_URL,
  appBuild: process.env.APP_BUILD || null,
  appCommit: process.env.GIT_COMMIT,
  screenshotSet: screenshotDirRel,
  privacyLabelsVersion: Number(process.env.PRIVACY_LABELS_VERSION || 1),
  reviewNotesVersion: process.env.REVIEW_NOTES_VERSION || null,
  appStoreConnectDraft: process.env.APP_STORE_CONNECT_DRAFT || null,
  reviewDir: reviewDirRel,
  screenshotFiles: files,
};
fs.writeFileSync(process.env.SESSION_MANIFEST, \`\${JSON.stringify(manifest, null, 2)}\\n\`);
console.log(\`wrote \${process.env.SESSION_MANIFEST}\`);
NODE

echo "[2/3] Screenshot SHA256 values"
shasum -a 256 "$SCREENSHOT_DIR"/qwish-screenshot-*.png "$SCREENSHOT_DIR"/qwish-ipad-screenshot-*.png

cat <<'EOF'
[3/3] Next steps
- Open and visually review every native simulator PNG. Replace screenshots that
  contain test overlays, private student data, loading states, or errors.
- Run ios-app-store-bind-readiness-YYYY-MM-DD.mjs to copy SHA256 values into
  ios-app-store-submission-readiness.json and prefill submissionRun metadata
  from ios-app-store-submission-session.json.
- Fill reviewed=true, operatorNote, App Store Connect draft metadata, final
  backend URL, confirmations, privacy labels, and timestamps by hand.
- Then run ios:app-store-evidence. The helper does not replace human review.
EOF
`;
}

function renderBindReadinessHelper(args) {
  return `#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { open, readFile, stat, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const screenshotDir = path.join(ROOT, ${JSON.stringify(rel(args.screenshotDir))});
const readinessFile = path.join(ROOT, ${JSON.stringify(rel(path.join(args.reviewDir, 'ios-app-store-submission-readiness.json')))});
const sessionManifestFile = path.join(ROOT, ${JSON.stringify(rel(path.join(args.reviewDir, SUBMISSION_SESSION_FILE)))});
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
    const width = Number(stdout.match(/pixelWidth:\\s*([0-9.]+)/)?.[1] || 0);
    const height = Number(stdout.match(/pixelHeight:\\s*([0-9.]+)/)?.[1] || 0);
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
        ? \`expected \${spec.width}x\${spec.height}, got \${dimensions.width}x\${dimensions.height}\`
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
payload.requiredSubmissionMetadata = ${JSON.stringify(REQUIRED_SUBMISSION_METADATA, null, 2)};
payload.submissionRun.submissionRunSessionId = usableString(payload.submissionRun.submissionRunSessionId)
  ? payload.submissionRun.submissionRunSessionId
  : (usableString(sessionManifest?.submissionRunSessionId) ? sessionManifest.submissionRunSessionId : '<stable id for this App Store submission review run>');
payload.submissionRun.backendUrl = usableString(payload.submissionRun.backendUrl)
  ? payload.submissionRun.backendUrl
  : (usableString(sessionManifest?.backendUrl) ? sessionManifest.backendUrl : ${JSON.stringify(args.backendUrl || '<final public HTTPS reviewer backend URL>')});
payload.submissionRun.appBuild = usableString(payload.submissionRun.appBuild)
  ? payload.submissionRun.appBuild
  : (usableString(sessionManifest?.appBuild) ? sessionManifest.appBuild : '<bundle version/build>');
payload.submissionRun.appCommit = usableString(payload.submissionRun.appCommit)
  ? payload.submissionRun.appCommit
  : (usableString(sessionManifest?.appCommit) ? sessionManifest.appCommit : '<git commit hash of submitted native build>');
payload.submissionRun.screenshotSet = usableString(payload.submissionRun.screenshotSet)
  ? payload.submissionRun.screenshotSet
  : (usableString(sessionManifest?.screenshotSet) ? sessionManifest.screenshotSet : ${JSON.stringify(rel(args.screenshotDir))});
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
    const file = path.join(screenshotDir, \`\${spec.prefix}-\${index}.png\`);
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
      sha256: state.sha256 || payload[reviewKey][String(index)]?.sha256 || \`<sha256 of \${spec.prefix}-\${index}.png>\`,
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
await writeFile(readinessFile, \`\${JSON.stringify(payload, null, 2)}\\n\`);

console.log(\`[OK] Bound screenshot SHA256 values into \${path.relative(ROOT, readinessFile)}\`);
console.log('Review fields remain fail-closed until reviewed=true/operatorNote/submissionRun confirmations are filled by a human.');
`;
}

function renderMarkdownPack(args, outputs) {
  const evidenceFile = `docs/prelaunch/ios-app-store-evidence-${args.dateLabel}.json`;
  return `# iOS App Store Review Pack (${args.dateLabel})

> This pack is operator guidance only. It prepares App Store submission evidence files but does not satisfy \`ios:gate\` until \`npm run ios:app-store-evidence\` returns \`ok: true\` with real screenshots, final public HTTPS backend, Review Notes, privacy labels, and filled submission readiness.

## Files

- Operator checklist: \`${rel(outputs.operatorChecklist)}\`
- Submission readiness: \`${rel(outputs.submissionReadiness)}\`
- Submission session manifest: \`${rel(outputs.submissionSession)}\`
- Screenshot helper: \`${rel(outputs.screenshotHelper)}\`
- Readiness SHA binder: \`${rel(outputs.bindReadinessHelper)}\`
- Screenshot directory: \`${rel(args.screenshotDir)}\`

## Required Human Review

- Final public HTTPS reviewer backend must be the same URL in App Store Connect Review Notes and \`submissionRun.backendUrl\`.
- Five iPhone screenshots and five iPad screenshots must be visually reviewed from the submitted native build.
- \`ios-app-store-submission-readiness.json\` must bind every PNG SHA256 and include App Store Connect draft version, app build, git commit, timestamps, privacy label version, and human notes. The screenshot helper writes \`ios-app-store-submission-session.json\` so the binder can prefill run metadata without marking the submission as reviewed. The binder rejects empty files, text placeholders, invalid PNG signatures, iPhone screenshots that are not 1290x2796, iPad screenshots that are not 2064x2752, and duplicate screenshot content reused across iPhone/iPad slots before it writes SHA256 values.
- Temporary tunnels, placeholders, stale screenshots, mismatched backend URLs, or missing iPad screenshots keep the gate blocked.

## Commands

\`\`\`bash
bash ${rel(outputs.screenshotHelper)}
node ${rel(outputs.bindReadinessHelper)}

npm run ios:app-store-evidence -- \\
  --operator "${args.operator || '<operator>'}" \\
  --backend-url "${args.backendUrl || '<final HTTPS backend>'}" \\
  --test-account "${args.testAccount || '<reviewer account note>'}" \\
  --iap-notes "${args.iapNotes || '<StoreKit sandbox notes>'}" \\
  --submission-readiness ${rel(outputs.submissionReadiness)} \\
  --screenshot-dir ${rel(args.screenshotDir)} \\
  --operator-checklist ${rel(outputs.operatorChecklist)} \\
  --report ${evidenceFile} \\
  --json

npm run ios:gate -- \\
  --app-store-evidence ${evidenceFile} \\
  --json
\`\`\`
`;
}

export async function prepareIosAppStoreReviewPack(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  await mkdir(args.outputDir, { recursive: true });
  await mkdir(args.reviewDir, { recursive: true });
  await mkdir(args.screenshotDir, { recursive: true });

  const operatorChecklist = path.join(args.outputDir, `ios-app-store-operator-checklist-${args.dateLabel}.md`);
  const submissionReadiness = path.join(args.reviewDir, 'ios-app-store-submission-readiness.json');
  const submissionSession = path.join(args.reviewDir, SUBMISSION_SESSION_FILE);
  const screenshotHelper = path.join(args.outputDir, `ios-app-store-screenshot-capture-${args.dateLabel}.sh`);
  const bindReadinessHelper = path.join(args.outputDir, `ios-app-store-bind-readiness-${args.dateLabel}.mjs`);
  const markdownFile = path.join(args.outputDir, `ios-app-store-review-pack-${args.dateLabel}.md`);
  const jsonReport = path.join(args.outputDir, `ios-app-store-review-pack-${args.dateLabel}.json`);

  await collectIosAppStoreEvidence([
    '--operator', args.operator || 'NG',
    '--backend-url', args.backendUrl || '<final HTTPS backend>',
    '--test-account', args.testAccount || '<reviewer account note>',
    '--iap-notes', args.iapNotes || '<StoreKit sandbox notes>',
    '--screenshot-dir', rel(args.screenshotDir),
    '--operator-checklist', rel(operatorChecklist),
  ]);

  const outputs = {
    operatorChecklist,
    submissionReadiness,
    submissionSession,
    screenshotHelper,
    bindReadinessHelper,
    markdownFile,
    jsonReport,
  };
  const writeResults = [
    await writeJsonTemplate(submissionReadiness, submissionReadinessTemplate(args), args.force),
  ];
  await writeFile(screenshotHelper, renderScreenshotHelper(args));
  await writeFile(bindReadinessHelper, renderBindReadinessHelper(args));
  await writeFile(markdownFile, renderMarkdownPack(args, outputs));
  writeResults.push(
    { file: rel(screenshotHelper), written: true, preserved: false, generated: true },
    { file: rel(bindReadinessHelper), written: true, preserved: false, generated: true },
    { file: rel(markdownFile), written: true, preserved: false, generated: true },
  );
  await chmod(screenshotHelper, 0o755).catch(() => {});
  await chmod(bindReadinessHelper, 0o755).catch(() => {});

  const result = {
    ok: true,
    status: 'app-store-review-pack-ready',
    createdAt: new Date().toISOString(),
    notLaunchEvidence: true,
    replacesAppStoreEvidence: false,
    failClosed: true,
    force: args.force,
    operator: args.operator || null,
    backendUrl: args.backendUrl || null,
    testAccountProvided: String(args.testAccount || '').trim().length > 0,
    iapNotesProvided: String(args.iapNotes || '').trim().length > 0,
    dateLabel: args.dateLabel,
    outputDir: rel(args.outputDir),
    screenshotDir: rel(args.screenshotDir),
    reviewDir: rel(args.reviewDir),
    operatorChecklist: rel(operatorChecklist),
    submissionReadiness: rel(submissionReadiness),
    submissionSession: rel(submissionSession),
    screenshotHelper: rel(screenshotHelper),
    bindReadinessHelper: rel(bindReadinessHelper),
    markdownFile: rel(markdownFile),
    jsonReport: rel(jsonReport),
    writeResults,
    requiredScreenshots: {
      iphone: REQUIRED_SCREENSHOTS.map(index => `qwish-screenshot-${index}.png`),
      ipad: REQUIRED_SCREENSHOTS.map(index => `qwish-ipad-screenshot-${index}.png`),
    },
    nextCommands: [
      `bash ${rel(screenshotHelper)}`,
      `node ${rel(bindReadinessHelper)}`,
      `npm run ios:app-store-evidence -- --operator "${args.operator || '<operator>'}" --backend-url "${args.backendUrl || '<final HTTPS backend>'}" --test-account "${args.testAccount || '<reviewer account note>'}" --iap-notes "${args.iapNotes || '<StoreKit sandbox notes>'}" --submission-readiness ${rel(submissionReadiness)} --screenshot-dir ${rel(args.screenshotDir)} --operator-checklist ${rel(operatorChecklist)} --report docs/prelaunch/ios-app-store-evidence-${args.dateLabel}.json --json`,
    ],
  };

  await writeFile(jsonReport, `${JSON.stringify(result, null, 2)}\n`);
  return result;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const result = await prepareIosAppStoreReviewPack();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(`[OK] iOS App Store review pack written: ${result.markdownFile}`);
    }
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[ios-app-store-review-pack] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
