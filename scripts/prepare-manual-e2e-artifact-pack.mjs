#!/usr/bin/env node
import { access, chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readinessTemplate } from './prepare-manual-e2e-readiness-template.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_MANIFEST = path.join(ROOT, 'docs/E2E_ARTIFACT_MANIFEST.json');
const LAUNCH_READINESS_FILE = 'manual-e2e-launch-readiness.json';
const MANUAL_RUN_SESSION_FILE = 'manual-e2e-run-session.json';
const REQUIRED_CASES = 15;

function usage() {
  return `Usage: node scripts/prepare-manual-e2e-artifact-pack.mjs [options]

Writes a manual Happy Path artifact capture pack. The pack creates the formal
artifact directory, a guide, and a macOS interactive screenshot helper that
captures E2E-PP-HP-01.png through E2E-PP-HP-15.png using screencapture.
It also writes a fail-closed manual-e2e-launch-readiness.json template for the
human operator to fill after reviewing every artifact.
It also points to an optional browser-CDP candidate artifact command that can
pre-fill the same PNG names, while still requiring human review/readiness.
It does not mark cases pass, pass launch readiness, or satisfy launch:gate.

Options:
  --operator <name>              operator name, default $PET_PARADISE_E2E_OPERATOR
  --url <url>                    tested environment URL, default $PET_PARADISE_E2E_URL
  --browser <text>               browser/device note, default $PET_PARADISE_E2E_BROWSER
  --artifact-dir <dir>           formal artifact directory, default docs/prelaunch/manual-e2e-artifacts-<date-label>
  --output-dir <dir>             output directory, default docs/prelaunch
  --date-label <YYYY-MM-DD>      filename label, default Asia/Shanghai today
  --artifact-manifest <file>     artifact manifest, default docs/E2E_ARTIFACT_MANIFEST.json
  --force                        overwrite existing guide/helper files
  --json                         print JSON
  --help                         show this help

Example:
  npm run prelaunch:manual-e2e-artifact-pack -- \\
    --operator "NG" \\
    --url https://qwish.example.com \\
    --browser "Chrome / MacBook Air" \\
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
    operator: process.env.PET_PARADISE_E2E_OPERATOR || '',
    url: process.env.PET_PARADISE_E2E_URL || '',
    browser: process.env.PET_PARADISE_E2E_BROWSER || '',
    artifactDir: '',
    outputDir: 'docs/prelaunch',
    dateLabel: shanghaiDateLabel(),
    artifactManifest: DEFAULT_MANIFEST,
    force: false,
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--operator') args.operator = argv[++i];
    else if (arg === '--url') args.url = argv[++i];
    else if (arg === '--browser') args.browser = argv[++i];
    else if (arg === '--artifact-dir') args.artifactDir = argv[++i];
    else if (arg === '--output-dir') args.outputDir = argv[++i];
    else if (arg === '--date-label') args.dateLabel = argv[++i];
    else if (arg === '--artifact-manifest') args.artifactManifest = argv[++i];
    else if (arg === '--force') args.force = true;
    else if (arg === '--json') args.json = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }

  for (const key of ['operator', 'url', 'browser', 'artifactDir', 'outputDir', 'dateLabel', 'artifactManifest']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  args.outputDir = path.resolve(ROOT, args.outputDir || 'docs/prelaunch');
  if (!args.artifactDir) args.artifactDir = `docs/prelaunch/manual-e2e-artifacts-${args.dateLabel}`;
  args.artifactDir = path.resolve(ROOT, args.artifactDir);
  args.artifactManifest = path.resolve(ROOT, args.artifactManifest || DEFAULT_MANIFEST);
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

function validLaunchUrl(value) {
  try {
    const url = new URL(value);
    if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') return true;
    return url.protocol === 'https:' && Boolean(url.host) && !url.host.includes('example');
  } catch {
    return false;
  }
}

function shellEscape(value) {
  return String(value).replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('`', '\\`').replaceAll('$', '\\$');
}

async function readArtifactManifest(file) {
  const payload = JSON.parse(await readFile(file, 'utf8'));
  const cases = Array.isArray(payload.cases) ? payload.cases : [];
  const ids = new Set();
  const duplicateIds = [];
  for (const item of cases) {
    if (ids.has(item.id)) duplicateIds.push(item.id);
    ids.add(item.id);
  }
  const missingBasenames = cases
    .filter(item => !item.artifactBasename || item.artifactBasename !== item.id)
    .map(item => item.id || '<missing-id>');
  const requiredExtensions = Array.isArray(payload.requiredExtensions) ? payload.requiredExtensions : [];
  const ok = payload.version === 1
    && payload.planFile === 'docs/E2E_TEST_PLAN.md'
    && cases.length === REQUIRED_CASES
    && duplicateIds.length === 0
    && missingBasenames.length === 0
    && requiredExtensions.includes('.png');
  return {
    ok,
    file,
    planFile: payload.planFile || null,
    artifactDirPattern: payload.artifactDirPattern || null,
    requiredExtensions,
    cases,
    requiredCases: cases.length,
    errors: [
      payload.version === 1 ? '' : 'artifact manifest version must be 1',
      payload.planFile === 'docs/E2E_TEST_PLAN.md' ? '' : 'artifact manifest planFile must be docs/E2E_TEST_PLAN.md',
      cases.length === REQUIRED_CASES ? '' : `artifact manifest must contain ${REQUIRED_CASES} cases`,
      duplicateIds.length ? `duplicate case ids: ${duplicateIds.join(', ')}` : '',
      missingBasenames.length ? `artifactBasename must match id: ${missingBasenames.join(', ')}` : '',
      requiredExtensions.includes('.png') ? '' : 'artifact manifest must allow .png screenshots',
    ].filter(Boolean),
  };
}

async function writePreserving(file, content, force) {
  const alreadyExists = await exists(file);
  if (alreadyExists && !force) {
    return { file: rel(file), written: false, preserved: true };
  }
  await writeFile(file, content);
  return { file: rel(file), written: true, preserved: false };
}

function renderReadinessBindingHelper(args, manifest) {
  const cases = manifest.cases.map(item => ({
    id: item.id,
    basename: item.artifactBasename,
  }));
  const extensions = manifest.requiredExtensions?.length ? manifest.requiredExtensions : ['.png'];
  return `#!/usr/bin/env node
import { access, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HELPER_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_CANDIDATES = [path.resolve(HELPER_DIR, '../..'), process.cwd()];
const ROOT = ROOT_CANDIDATES.find(candidate => existsSync(path.join(candidate, 'package.json'))) || ROOT_CANDIDATES[0];
const ARTIFACT_DIR = path.join(ROOT, '${rel(args.artifactDir)}');
const READINESS_FILE = path.join(ARTIFACT_DIR, '${LAUNCH_READINESS_FILE}');
const SESSION_MANIFEST_FILE = path.join(ARTIFACT_DIR, '${MANUAL_RUN_SESSION_FILE}');
const REQUIRED_CASES = ${JSON.stringify(cases, null, 2)};
const ARTIFACT_EXTENSIONS = ${JSON.stringify(extensions)};

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function findArtifact(basename) {
  for (const extension of ARTIFACT_EXTENSIONS) {
    const file = path.join(ARTIFACT_DIR, \`\${basename}\${extension}\`);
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

function usableString(value) {
  return typeof value === 'string'
    && value.trim().length > 0
    && !value.includes('<')
    && !value.includes('>');
}

async function readJsonIfExists(file) {
  if (!(await exists(file))) return null;
  return JSON.parse(await readFile(file, 'utf8'));
}

const sessionManifest = await readJsonIfExists(SESSION_MANIFEST_FILE);
const readiness = JSON.parse(await readFile(READINESS_FILE, 'utf8'));
readiness.requiredManualRunMetadata = [
  'manualRunSessionId',
  'testedUrl',
  'browser',
  'deviceProfile',
  'appCommit',
  'accountPool',
  'startedAt',
  'completedAt',
  'allCasesFromSameRunConfirmed',
  'allArtifactsFromSameRunConfirmed',
];
readiness.manualRun = readiness.manualRun && typeof readiness.manualRun === 'object'
  ? readiness.manualRun
  : {};
readiness.manualRun.manualRunSessionId = usableString(readiness.manualRun.manualRunSessionId)
  ? readiness.manualRun.manualRunSessionId
  : (usableString(sessionManifest?.manualRunSessionId) ? sessionManifest.manualRunSessionId : '<stable id for this manual Happy Path run>');
readiness.manualRun.testedUrl = usableString(readiness.manualRun.testedUrl)
  ? readiness.manualRun.testedUrl
  : (usableString(sessionManifest?.testedUrl) ? sessionManifest.testedUrl : ${JSON.stringify(args.url || '<production or staging URL>')});
readiness.manualRun.browser = usableString(readiness.manualRun.browser)
  ? readiness.manualRun.browser
  : (usableString(sessionManifest?.browser) ? sessionManifest.browser : ${JSON.stringify(args.browser || '<browser / device>')});
readiness.manualRun.deviceProfile = usableString(readiness.manualRun.deviceProfile)
  ? readiness.manualRun.deviceProfile
  : (usableString(sessionManifest?.deviceProfile) ? sessionManifest.deviceProfile : '<MacBook Air 1440x800 or reviewed device>');
readiness.manualRun.appCommit = usableString(readiness.manualRun.appCommit)
  ? readiness.manualRun.appCommit
  : (usableString(sessionManifest?.appCommit) ? sessionManifest.appCommit : '<git commit hash of reviewed build>');
readiness.manualRun.accountPool = Array.isArray(readiness.manualRun.accountPool)
  && readiness.manualRun.accountPool.some(usableString)
  ? readiness.manualRun.accountPool
  : (Array.isArray(sessionManifest?.accountPool) && sessionManifest.accountPool.some(usableString) ? sessionManifest.accountPool : ['<QA account labels used in this run>']);
readiness.manualRun.startedAt = readiness.manualRun.startedAt || sessionManifest?.startedAt || null;
readiness.manualRun.completedAt = readiness.manualRun.completedAt || sessionManifest?.completedAt || null;
if (readiness.manualRun.allCasesFromSameRunConfirmed !== true) readiness.manualRun.allCasesFromSameRunConfirmed = false;
if (readiness.manualRun.allArtifactsFromSameRunConfirmed !== true) readiness.manualRun.allArtifactsFromSameRunConfirmed = false;
readiness.caseReviews = readiness.caseReviews && typeof readiness.caseReviews === 'object'
  ? readiness.caseReviews
  : {};
readiness.sha256Binding = {
  notLaunchEvidence: true,
  replacesManualEvidence: false,
  replacesManualSignoff: false,
  boundAt: new Date().toISOString(),
  helper: rel(fileURLToPath(import.meta.url)),
  artifactDir: rel(ARTIFACT_DIR),
  sessionManifest: sessionManifest ? rel(SESSION_MANIFEST_FILE) : null,
};

const bound = [];
const missing = [];
for (const item of REQUIRED_CASES) {
  const file = await findArtifact(item.basename);
  if (!file) {
    missing.push(\`\${item.basename}{\${ARTIFACT_EXTENSIONS.join(',')}}\`);
    continue;
  }
  const digest = sha256(await readFile(file));
  const previous = readiness.caseReviews[item.id] && typeof readiness.caseReviews[item.id] === 'object'
    ? readiness.caseReviews[item.id]
    : {};
  readiness.caseReviews[item.id] = {
    passed: previous.passed === true,
    artifactReviewed: previous.artifactReviewed === true,
    artifactSha256: digest,
    operatorNote: typeof previous.operatorNote === 'string' ? previous.operatorNote : '',
  };
  bound.push({ caseId: item.id, file: rel(file), sha256: digest });
}

if (missing.length) {
  console.error(JSON.stringify({
    ok: false,
    status: 'missing-manual-e2e-artifacts',
    artifactDir: rel(ARTIFACT_DIR),
    missing,
  }, null, 2));
  process.exit(1);
}

await writeFile(READINESS_FILE, \`\${JSON.stringify(readiness, null, 2)}\\n\`);
console.log(JSON.stringify({
  ok: true,
  status: 'sha256-bound',
  notLaunchEvidence: true,
  replacesManualEvidence: false,
  replacesManualSignoff: false,
  readinessFile: rel(READINESS_FILE),
  bound,
  next: 'Set manualRun metadata, passed=true, artifactReviewed=true, operatorNote, checks=true, defects=false, and ok=true only after one real human Happy Path review run is complete, then run npm run prelaunch:manual-e2e-evidence.',
}, null, 2));
`;
}

function renderCaptureShell(args, manifest) {
  const caseLines = manifest.cases.map(item => `  "${item.id}|${shellEscape(item.title)}|${item.artifactBasename}"`).join('\n');
  const expectedFiles = manifest.cases.map(item => `  ${item.artifactBasename}.png`).join('\n');
  const artifactDirRel = rel(args.artifactDir);
  return `#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
ARTIFACT_DIR="$ROOT/${artifactDirRel}"
ARTIFACT_DIR_REL="${artifactDirRel}"
SESSION_MANIFEST="$ARTIFACT_DIR/${MANUAL_RUN_SESSION_FILE}"
URL="${shellEscape(args.url || '<SET_MANUAL_E2E_URL>')}"
BROWSER="${shellEscape(args.browser || '<browser / device>')}"
OPERATOR="${shellEscape(args.operator || '')}"

if [[ "$URL" == *example* || -z "$URL" ]]; then
  echo "Set a real staging/prelaunch URL before capturing formal artifacts, got: $URL" >&2
  exit 2
fi

mkdir -p "$ARTIFACT_DIR"
CAPTURE_STARTED_AT="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
GIT_COMMIT="$(git -C "$ROOT" rev-parse HEAD)"
MANUAL_RUN_SESSION_ID="manual-e2e-$(date -u +"%Y%m%dT%H%M%SZ")-\${GIT_COMMIT:0:7}"

echo "[0/3] Manual Happy Path run metadata"
read -r -p "Reviewed device profile (for example MacBook Air 1440x800): " DEVICE_PROFILE
read -r -p "QA account labels used in this run, comma-separated: " ACCOUNT_POOL_RAW

write_session_manifest() {
  local completed_at="$1"
  local artifacts_json="$2"
  ROOT="$ROOT" ARTIFACT_DIR_REL="$ARTIFACT_DIR_REL" SESSION_MANIFEST="$SESSION_MANIFEST" URL="$URL" BROWSER="$BROWSER" OPERATOR="$OPERATOR" DEVICE_PROFILE="$DEVICE_PROFILE" ACCOUNT_POOL_RAW="$ACCOUNT_POOL_RAW" CAPTURE_STARTED_AT="$CAPTURE_STARTED_AT" CAPTURE_COMPLETED_AT="$completed_at" GIT_COMMIT="$GIT_COMMIT" MANUAL_RUN_SESSION_ID="$MANUAL_RUN_SESSION_ID" ARTIFACTS_JSON="$artifacts_json" node <<'NODE'
const fs = require('node:fs');

function splitList(value) {
  return String(value || '')
    .split(',')
    .map(item => item.trim())
    .filter(Boolean);
}

const manifest = {
  ok: false,
  notLaunchEvidence: true,
  replacesManualEvidence: false,
  replacesManualSignoff: false,
  manualRunSessionId: process.env.MANUAL_RUN_SESSION_ID,
  startedAt: process.env.CAPTURE_STARTED_AT,
  completedAt: process.env.CAPTURE_COMPLETED_AT || null,
  testedUrl: process.env.URL,
  browser: process.env.BROWSER,
  deviceProfile: process.env.DEVICE_PROFILE || null,
  appCommit: process.env.GIT_COMMIT,
  accountPool: splitList(process.env.ACCOUNT_POOL_RAW),
  operator: process.env.OPERATOR || null,
  artifactDir: process.env.ARTIFACT_DIR_REL,
  artifactsExpected: ${JSON.stringify(manifest.cases.map(item => `${item.artifactBasename}.png`), null, 2)},
  artifactsCaptured: JSON.parse(process.env.ARTIFACTS_JSON || '[]'),
};
fs.writeFileSync(process.env.SESSION_MANIFEST, \`\${JSON.stringify(manifest, null, 2)}\\n\`);
console.log(\`wrote \${process.env.SESSION_MANIFEST}\`);
NODE
}

write_session_manifest "" "[]"

echo "[1/3] Opening target URL"
open "$URL" || true

echo "[2/3] Capture one real screenshot per Happy Path"
CASES=(
${caseLines}
)

cat <<'EOF'
Use this helper only during the real human Happy Path run.
Each capture opens macOS interactive screencapture and writes the formal artifact name.
Do not reuse one image across cases. Do not capture placeholder or readiness screenshots.
This helper writes ${MANUAL_RUN_SESSION_FILE}; the binding helper can prefill
manualRun metadata from it, but it will not mark human review as passing.

Expected output files:
${expectedFiles}
EOF

CAPTURED_ARTIFACTS=()
for entry in "\${CASES[@]}"; do
  IFS='|' read -r id title basename <<< "$entry"
  target="$ARTIFACT_DIR/$basename.png"
  echo ""
  echo "$id $title"
  echo "Run the Happy Path steps manually. When the required state is visible, press Enter to capture $target"
  read -r _
  rm -f "$target"
  screencapture -i "$target"
  if [[ ! -s "$target" ]]; then
    echo "Capture missing or empty: $target" >&2
    exit 3
  fi
  CAPTURED_ARTIFACTS+=("$basename.png")
done

CAPTURE_COMPLETED_AT="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
ARTIFACTS_JSON="$(printf '%s\n' "\${CAPTURED_ARTIFACTS[@]}" | /usr/bin/python3 -c 'import json,sys; print(json.dumps([line.strip() for line in sys.stdin if line.strip()]))')"
write_session_manifest "$CAPTURE_COMPLETED_AT" "$ARTIFACTS_JSON"

echo "[3/3] Next steps"
cat <<'EOF'
Bind SHA256 values and manualRun metadata into manual-e2e-launch-readiness.json after reviewing the 15 screenshots:

node docs/prelaunch/manual-e2e-bind-readiness-${args.dateLabel}.mjs

Then fill each caseReviews.E2E-PP-HP-xx with passed=true,
artifactReviewed=true, artifactSha256, and a concrete operatorNote. Then run:

npm run prelaunch:manual-e2e-evidence -- \\
  --operator "<operator>" \\
  --url "<staging/prelaunch URL>" \\
  --browser "<browser/device>" \\
  --operator-checklist docs/prelaunch/manual-e2e-operator-checklist-${args.dateLabel}.md \\
  --all-pass \\
  --animation-reviewed \\
  --rewards-reviewed \\
  --feel-reviewed \\
  --artifact-dir ${rel(args.artifactDir)} \\
  --require-artifacts \\
  --notes "artifacts: ${rel(args.artifactDir)}/; launch readiness: manual-e2e-launch-readiness.json" \\
  --report docs/prelaunch/manual-e2e-evidence-${args.dateLabel}.json \\
  --json

This capture helper is not launch evidence by itself.
EOF
`;
}

function renderGuide(args, manifest, captureShell) {
  const rows = manifest.cases
    .map(item => `| ${item.id} | ${item.title.replaceAll('|', '/')} | ${item.artifactBasename}.png |`)
    .join('\n');
  return `# Manual Happy Path Artifact Capture Guide

This guide is not launch evidence. It helps the human operator save formal
artifacts with names required by \`docs/E2E_ARTIFACT_MANIFEST.json\`.

## Run Info

- Operator: ${args.operator || '<fill before run>'}
- URL: ${args.url || '<staging/prelaunch URL>'}
- Browser/device: ${args.browser || '<browser/device>'}
- Artifact directory: \`${rel(args.artifactDir)}\`
- Capture helper: \`${rel(captureShell)}\`
- Launch readiness file: \`${rel(path.join(args.artifactDir, LAUNCH_READINESS_FILE))}\`
- Manual run session manifest: \`${rel(path.join(args.artifactDir, MANUAL_RUN_SESSION_FILE))}\`

## Required Files

| Case | Title | Required artifact |
|---|---|---|
${rows}

Fill \`${rel(path.join(args.artifactDir, LAUNCH_READINESS_FILE))}\` after the human run.
Use one \`manualRun.manualRunSessionId\` for all 15 cases, the formal artifacts,
the QA account pool, and the launch readiness sign-off.

## SHA256 Binding Helper

Run this after the 15 formal screenshots/videos are real and reviewed. It writes
only the matching \`caseReviews.E2E-PP-HP-xx.artifactSha256\` values and
prefills missing \`manualRun\` fields from \`${MANUAL_RUN_SESSION_FILE}\`. It
preserves the fail-closed review flags; it does not mark \`ok\`, \`passed\`,
\`artifactReviewed\`, \`checks\`, \`defects\`, or same-run confirmations as passing.

\`\`\`bash
node docs/prelaunch/manual-e2e-bind-readiness-${args.dateLabel}.mjs
\`\`\`

## Optional Browser Candidate Artifacts

\`\`\`bash
npm run prelaunch:manual-e2e-candidate-artifacts -- \\
  --url ${args.url || '<URL>'} \\
  --timeout-ms 60000 \\
  --artifact-dir ${rel(args.artifactDir)} \\
  --report docs/prelaunch/manual-e2e-candidate-artifacts-${args.dateLabel}.json \\
  --json
\`\`\`

Candidate artifacts do not replace the human Happy Path run or launch readiness.
They include a temporary browser-only case marker so repeated views do not look
like reused screenshots.

## Capture Command

\`\`\`bash
bash ${rel(captureShell)}
\`\`\`

## Final Evidence Command

\`\`\`bash
npm run prelaunch:manual-e2e-evidence -- \\
  --operator "${args.operator || 'NG'}" \\
  --url ${args.url || '<URL>'} \\
  --browser "${args.browser || 'Chrome / MacBook Air'}" \\
  --operator-checklist docs/prelaunch/manual-e2e-operator-checklist-${args.dateLabel}.md \\
  --all-pass \\
  --animation-reviewed \\
  --rewards-reviewed \\
  --feel-reviewed \\
  --artifact-dir ${rel(args.artifactDir)} \\
  --require-artifacts \\
  --notes "artifacts: ${rel(args.artifactDir)}/; launch readiness: manual-e2e-launch-readiness.json" \\
  --report docs/prelaunch/manual-e2e-evidence-${args.dateLabel}.json \\
  --json
\`\`\`
`;
}

function renderMarkdown(pack) {
  return `# Manual Happy Path Artifact Pack

Generated at: ${pack.createdAt}
Status: ${pack.status.toUpperCase()}
Capture shell: ${pack.captureShell}
SHA256 binding helper: ${pack.readinessBindingHelper}
Artifact guide: ${pack.artifactGuide}
Artifact directory: ${pack.artifactDir}
Manual run session manifest: ${pack.sessionManifest}

This pack is not launch evidence. It does not mark Happy Paths pass, does not
pass \`${LAUNCH_READINESS_FILE}\`, and does not replace human sign-off.

## Required Artifacts

${pack.requiredArtifacts.map(item => `- ${item.expected}`).join('\n')}
- ${pack.launchReadinessFile}
- ${pack.sessionManifest}

## Operator Command

\`\`\`bash
bash ${pack.captureShell}
\`\`\`

## SHA256 Binding Helper

Run this after the real human Happy Path artifacts are captured and reviewed.
It writes only the matching \`caseReviews.E2E-PP-HP-xx.artifactSha256\` values
and prefills missing \`manualRun\` fields from \`${MANUAL_RUN_SESSION_FILE}\`.
It preserves the fail-closed review flags; it does not mark \`ok\`, \`passed\`,
\`artifactReviewed\`, \`checks\`, \`defects\`, or same-run confirmations as passing.

\`\`\`bash
node ${pack.readinessBindingHelper}
\`\`\`

## Optional Browser Candidate Artifact Command

\`\`\`bash
${pack.nextCommands[2]}
\`\`\`

## Final Evidence Command

\`\`\`bash
${pack.nextCommands[3]}
\`\`\`
`;
}

export async function prepareManualE2eArtifactPack(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  await mkdir(args.outputDir, { recursive: true });
  await mkdir(args.artifactDir, { recursive: true });
  const manifest = await readArtifactManifest(args.artifactManifest);
  const reportFile = path.join(args.outputDir, `manual-e2e-artifact-pack-${args.dateLabel}.json`);
  const markdownFile = path.join(args.outputDir, `manual-e2e-artifact-pack-${args.dateLabel}.md`);
  const captureShell = path.join(args.outputDir, `manual-e2e-artifact-capture-${args.dateLabel}.sh`);
  const readinessBindingHelper = path.join(args.outputDir, `manual-e2e-bind-readiness-${args.dateLabel}.mjs`);
  const artifactGuide = path.join(args.artifactDir, 'manual-e2e-artifact-guide.md');
  const launchReadinessFile = path.join(args.artifactDir, LAUNCH_READINESS_FILE);
  const sessionManifest = path.join(args.artifactDir, MANUAL_RUN_SESSION_FILE);
  const urlOk = validLaunchUrl(args.url);
  await writeFile(captureShell, renderCaptureShell(args, manifest));
  await writeFile(readinessBindingHelper, renderReadinessBindingHelper(args, manifest));
  const outputs = [
    { file: rel(captureShell), written: true, preserved: false, generated: true },
    { file: rel(readinessBindingHelper), written: true, preserved: false, generated: true },
    await writePreserving(artifactGuide, renderGuide(args, manifest, captureShell), args.force),
    await writePreserving(launchReadinessFile, `${JSON.stringify(readinessTemplate(args), null, 2)}\n`, args.force),
  ];
  await chmod(captureShell, 0o755);
  await chmod(readinessBindingHelper, 0o755);

  const pack = {
    ok: manifest.ok && urlOk,
    status: manifest.ok && urlOk ? 'ready-for-manual-artifact-capture' : 'blocked-before-manual-artifact-capture',
    createdAt: new Date().toISOString(),
    reportFile: rel(reportFile),
    markdownFile: rel(markdownFile),
    captureShell: rel(captureShell),
    readinessBindingHelper: rel(readinessBindingHelper),
    artifactGuide: rel(artifactGuide),
    artifactDir: rel(args.artifactDir),
    launchReadinessFile: rel(launchReadinessFile),
    sessionManifest: rel(sessionManifest),
    notLaunchEvidence: true,
    replacesManualEvidence: false,
    replacesManualSignoff: false,
    requiresHumanRun: true,
    requiresLaunchReadiness: true,
    operator: args.operator || null,
    url: args.url || null,
    urlOk,
    browser: args.browser || null,
    dateLabel: args.dateLabel,
    artifactManifest: {
      ok: manifest.ok,
      file: rel(manifest.file),
      requiredCases: manifest.requiredCases,
      requiredExtensions: manifest.requiredExtensions,
      errors: manifest.errors,
    },
    requiredArtifacts: manifest.cases.map(item => ({
      id: item.id,
      title: item.title,
      expected: `${rel(args.artifactDir)}/${item.artifactBasename}.png`,
      present: false,
      note: 'required real human-run screenshot',
    })),
    outputs,
    nextCommands: [
      `bash ${rel(captureShell)}`,
      `node ${rel(readinessBindingHelper)}`,
      `npm run prelaunch:manual-e2e-candidate-artifacts -- --url ${args.url || '<URL>'} --timeout-ms 60000 --artifact-dir ${rel(args.artifactDir)} --report docs/prelaunch/manual-e2e-candidate-artifacts-${args.dateLabel}.json --json`,
      `npm run prelaunch:manual-e2e-evidence -- --operator "${args.operator || 'NG'}" --url ${args.url || '<URL>'} --browser "${args.browser || 'Chrome / MacBook Air'}" --operator-checklist docs/prelaunch/manual-e2e-operator-checklist-${args.dateLabel}.md --all-pass --animation-reviewed --rewards-reviewed --feel-reviewed --artifact-dir ${rel(args.artifactDir)} --require-artifacts --notes "artifacts: ${rel(args.artifactDir)}/; launch readiness: manual-e2e-launch-readiness.json" --report docs/prelaunch/manual-e2e-evidence-${args.dateLabel}.json --json`,
      'npm run launch:gate -- --json',
    ],
    errors: [
      urlOk ? '' : 'URL must be a real staging/prelaunch URL, localhost URL, or HTTPS URL and must not be an example placeholder',
      ...manifest.errors,
    ].filter(Boolean),
  };

  await writeFile(reportFile, `${JSON.stringify(pack, null, 2)}\n`);
  await writeFile(markdownFile, renderMarkdown(pack));
  return pack;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const result = await prepareManualE2eArtifactPack();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(`[${result.status.toUpperCase()}] manual E2E artifact pack written: ${result.markdownFile}`);
    }
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[manual-e2e-artifact-pack] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
