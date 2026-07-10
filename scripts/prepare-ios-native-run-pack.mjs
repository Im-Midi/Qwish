#!/usr/bin/env node
import { access, chmod, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectIosNativeUiEvidence } from './collect-ios-native-ui-evidence.mjs';
import { collectIosStoreKitEvidence } from './collect-ios-storekit-evidence.mjs';
import { collectIosAnimationEvidence } from './collect-ios-animation-evidence.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PRELAUNCH_DIR = path.join(ROOT, 'docs/prelaunch');
const NATIVE_UI_SCREENS = ['login', 'home', 'warehouse', 'wild', 'gacha', 'gacha-single', 'gacha-ten', 'shop', 'shop-membership', 'shop-coins', 'shop-starshop', 'profile'];
const NATIVE_UI_IPAD_SCREENS = ['home', 'gacha', 'shop'];
const STOREKIT_REVIEW_FILES = [
  'ios-storekit-product-fetch',
  'ios-storekit-membership-purchase',
  'ios-storekit-coin-pack-purchase',
  'ios-storekit-starshop-purchase',
  'ios-storekit-rename-card-purchase',
  'ios-storekit-restore-purchase',
  'ios-storekit-backend-verification',
  'ios-storekit-launch-readiness',
];
const ANIMATION_REVIEW_FILES = [
  'ios-animation-movement',
  'ios-animation-capture',
  'ios-animation-battle',
  'ios-animation-gacha',
  'ios-animation-visual-quality',
];

function usage() {
  return `Usage: node scripts/prepare-ios-native-run-pack.mjs [options]

Writes a native iOS launch execution pack that bundles the native UI, StoreKit 2,
and native animation operator checklists, required artifact paths, and final
ios:gate command. This pack does not satisfy ios:gate by itself.

Options:
  --operator <name>              operator name, default $PET_PARADISE_IOS_OPERATOR
  --device <text>                iPhone simulator/device/TestFlight note
  --backend-url <url>            backend URL used by native runs, default $PET_PARADISE_IOS_BACKEND_URL
  --renderer <text>              animation renderer, default "SwiftUI Canvas"
  --output-dir <dir>             output directory, default docs/prelaunch
  --date-label <YYYY-MM-DD>      filename label, default Asia/Shanghai today
  --json                         print JSON
  --help                         show this help

Example:
  npm run ios:native-run-pack -- \\
    --operator "NG" \\
    --device "iPhone 15 Pro Simulator / iOS 18" \\
    --backend-url https://qwish.example.com \\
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
    device: '',
    backendUrl: process.env.PET_PARADISE_IOS_BACKEND_URL || '',
    renderer: 'SwiftUI Canvas',
    outputDir: 'docs/prelaunch',
    dateLabel: shanghaiDateLabel(),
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
    else if (arg === '--output-dir') args.outputDir = argv[++i];
    else if (arg === '--date-label') args.dateLabel = argv[++i];
    else if (arg === '--json') args.json = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }

  for (const key of ['operator', 'device', 'backendUrl', 'renderer', 'outputDir', 'dateLabel']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  if (!args.outputDir) throw new Error('--output-dir requires a value');
  args.outputDir = path.resolve(ROOT, args.outputDir);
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

async function latestEvidence(prefix) {
  if (!(await exists(PRELAUNCH_DIR))) return '';
  const entries = await readdir(PRELAUNCH_DIR);
  const matches = entries
    .filter(name => name.startsWith(prefix) && name.endsWith('.json'))
    .sort();
  return matches.length ? path.join(PRELAUNCH_DIR, matches[matches.length - 1]) : '';
}

async function readJson(file) {
  if (!file || !(await exists(file))) return null;
  return JSON.parse(await readFile(file, 'utf8'));
}

function rel(file) {
  return file ? path.relative(ROOT, file).split(path.sep).join('/') : null;
}

function shellEscape(value) {
  return String(value).replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('`', '\\`').replaceAll('$', '\\$');
}

function artifactItems(baseDir, names, extensions = ['.png', '.jpg', '.jpeg', '.mp4', '.mov']) {
  return names.map(name => {
    const isReadiness = name.endsWith('readiness') || name.endsWith('visual-quality');
    const expectedMedia = extensions.length === 1 ? `${baseDir}/${name}${extensions[0]}` : `${baseDir}/${name}{${extensions.join(',')}}`;
    return {
      id: name,
      expected: isReadiness ? `${baseDir}/${name}.json` : expectedMedia,
      present: false,
      note: isReadiness ? 'required structured readiness JSON' : 'required real screenshot or video',
    };
  });
}

function summarizeEvidence(id, label, file, payload) {
  return {
    id,
    label,
    file: rel(file),
    present: Boolean(payload),
    ok: payload?.ok === true,
    errors: Array.isArray(payload?.errors) ? payload.errors : payload ? [] : ['missing evidence file'],
  };
}

function commandBlock(lines) {
  return ['```bash', ...lines, '```'];
}

function renderFieldCaptureShell(args, paths) {
  const operator = shellEscape(args.operator || 'NG');
  const device = shellEscape(args.device || 'iPhone 15 Pro');
  const backendUrl = shellEscape(args.backendUrl || 'https://qwish.example.com');
  const backendHost = shellEscape((args.backendUrl || 'https://qwish.example.com').replace(/^https?:\/\//, '').replace(/\/.*$/, '').toLowerCase());
  const renderer = shellEscape(args.renderer);
  const date = shellEscape(args.dateLabel);
  const nativeUiDir = shellEscape(paths.nativeUiDir);
  const storekitDir = shellEscape(paths.storekitDir);
  const animationDir = shellEscape(paths.animationDir);
  const nativeUiChecklist = shellEscape(paths.nativeUiChecklist);
  const storekitChecklist = shellEscape(paths.storekitChecklist);
  const animationChecklist = shellEscape(paths.animationChecklist);
  const appStoreEvidenceForGate = shellEscape(paths.appStoreEvidenceForGate);

  return `#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

OPERATOR="${operator}"
DEVICE="${device}"
BACKEND_URL="${backendUrl}"
BACKEND_HOST="${backendHost}"
RENDERER="${renderer}"
DATE_LABEL="${date}"
NATIVE_UI_DIR="${nativeUiDir}"
STOREKIT_DIR="${storekitDir}"
ANIMATION_DIR="${animationDir}"

if [[ "$BACKEND_URL" == *example* || "$BACKEND_URL" != https://* ]]; then
  echo "BACKEND_URL must be a real HTTPS backend URL, got: $BACKEND_URL" >&2
  exit 2
fi

if [[ "$BACKEND_HOST" =~ (\\.loca\\.lt|\\.localtunnel\\.me|\\.ngrok-free\\.app|\\.ngrok\\.io|\\.trycloudflare\\.com)$ ]]; then
  echo "[BLOCK] Temporary tunnel backends are rehearsal-only; rerun this iOS field capture coordinator on the final production backend domain: $BACKEND_HOST" >&2
  exit 2
fi

if [[ "$BACKEND_HOST" == "localhost" || "$BACKEND_HOST" == *.localhost || "$BACKEND_HOST" == *.local || "$BACKEND_HOST" == *.lan || "$BACKEND_HOST" == *.test || "$BACKEND_HOST" == *.example || "$BACKEND_HOST" == *.invalid ]]; then
  echo "[BLOCK] Private/local/reserved backend hosts are rehearsal-only; rerun this iOS field capture coordinator on the final public production backend domain: $BACKEND_HOST" >&2
  exit 2
fi

if [[ ! "$BACKEND_HOST" =~ [.] && ! "$BACKEND_HOST" =~ : ]]; then
  echo "[BLOCK] Single-label backend hosts are not public launch domains: $BACKEND_HOST" >&2
  exit 2
fi

if [[ "$BACKEND_HOST" =~ ^([0-9]{1,3}\\.){3}[0-9]{1,3}$ ]]; then
  IFS=. read -r A B C D <<< "$BACKEND_HOST"
  if (( A == 0 || A == 10 || A == 127 || A >= 224 || (A == 169 && B == 254) || (A == 172 && B >= 16 && B <= 31) || (A == 192 && B == 168) || (A == 100 && B >= 64 && B <= 127) || (A == 192 && B == 0) || (A == 198 && (B == 18 || B == 19 || B == 51)) || (A == 203 && B == 0 && C == 113) )); then
    echo "[BLOCK] Private/reserved backend IP hosts are rehearsal-only; use the final public production backend domain: $BACKEND_HOST" >&2
    exit 2
  fi
fi

echo "[1/4] Preparing native UI capture pack"
npm run ios:native-ui-capture-pack -- \\
  --operator "$OPERATOR" \\
  --device "$DEVICE" \\
  --backend-url "$BACKEND_URL" \\
  --output-dir docs/prelaunch \\
  --date-label "$DATE_LABEL" \\
  --json

echo "[2/4] Preparing StoreKit sandbox review pack"
npm run ios:storekit-review-pack -- \\
  --operator "$OPERATOR" \\
  --device "$DEVICE" \\
  --backend-url "$BACKEND_URL" \\
  --review-dir "$STOREKIT_DIR" \\
  --output-dir docs/prelaunch \\
  --date-label "$DATE_LABEL" \\
  --json

echo "[3/4] Preparing native animation review pack"
npm run ios:animation-review-pack -- \\
  --operator "$OPERATOR" \\
  --device "$DEVICE" \\
  --backend-url "$BACKEND_URL" \\
  --renderer "$RENDERER" \\
  --review-dir "$ANIMATION_DIR" \\
  --output-dir docs/prelaunch \\
  --date-label "$DATE_LABEL" \\
  --json

echo "[4/4] Writing iOS native review board"
npm run ios:native-review-board -- \\
  --operator "$OPERATOR" \\
  --device "$DEVICE" \\
  --backend-url "$BACKEND_URL" \\
  --renderer "$RENDERER" \\
  --native-ui-dir "$NATIVE_UI_DIR" \\
  --storekit-dir "$STOREKIT_DIR" \\
  --animation-dir "$ANIMATION_DIR" \\
  --output-dir docs/prelaunch \\
  --date-label "$DATE_LABEL" \\
  --json

cat <<EOF

Field capture prep is complete. This script is not launch evidence.

Now capture/fill the real artifacts:
  - $NATIVE_UI_DIR/*.png plus $NATIVE_UI_DIR/ios-native-ui-launch-readiness.json
  - $STOREKIT_DIR/ios-storekit-*.json or media plus $STOREKIT_DIR/ios-storekit-launch-readiness.json
  - $ANIMATION_DIR/ios-animation-{movement,capture,battle,gacha}.{png,jpg,jpeg,mp4,mov} plus $ANIMATION_DIR/ios-animation-visual-quality.json

Run evidence after the real native artifacts are complete:

npm run ios:native-ui-evidence -- \\
  --operator "$OPERATOR" \\
  --device "$DEVICE" \\
  --base-url "$BACKEND_URL" \\
  --screenshots-dir "$NATIVE_UI_DIR" \\
  --operator-checklist "${nativeUiChecklist}" \\
  --report docs/prelaunch/ios-native-ui-evidence-$DATE_LABEL.json \\
  --json

npm run ios:storekit-evidence -- \\
  --operator "$OPERATOR" \\
  --device "$DEVICE" \\
  --backend-url "$BACKEND_URL" \\
  --review-dir "$STOREKIT_DIR" \\
  --operator-checklist "${storekitChecklist}" \\
  --report docs/prelaunch/ios-storekit-evidence-$DATE_LABEL.json \\
  --json

npm run ios:animation-evidence -- \\
  --operator "$OPERATOR" \\
  --device "$DEVICE" \\
  --renderer "$RENDERER" \\
  --review-dir "$ANIMATION_DIR" \\
  --operator-checklist "${animationChecklist}" \\
  --report docs/prelaunch/ios-animation-evidence-$DATE_LABEL.json \\
  --json

npm run ios:gate -- \\
  --native-ui-evidence docs/prelaunch/ios-native-ui-evidence-$DATE_LABEL.json \\
  --storekit-evidence docs/prelaunch/ios-storekit-evidence-$DATE_LABEL.json \\
  --animation-evidence docs/prelaunch/ios-animation-evidence-$DATE_LABEL.json \\
  --app-store-evidence ${appStoreEvidenceForGate} \\
  --report docs/prelaunch/ios-launch-gate-$DATE_LABEL.json \\
  --json
EOF
`;
}

function renderMarkdown(pack) {
  const lines = [
    '# iOS Native Launch Run Pack',
    '',
    `Generated at: ${pack.createdAt}`,
    `Status: ${pack.status.toUpperCase()}`,
    `Run pack JSON: ${pack.reportFile}`,
    `Field capture shell: ${pack.fieldCaptureShell}`,
    '',
    'This pack is operator guidance only. It does not satisfy ios:gate, does not replace Xcode/simulator/device screenshots, StoreKit sandbox evidence, or native animation visual review.',
    '',
    '## Run Info',
    '',
    `- Operator: ${pack.operator || '<fill before run>'}`,
    `- Device/channel: ${pack.device || '<fill before run>'}`,
    `- Backend URL: ${pack.backendUrl || '<fill before run>'}`,
    `- Renderer: ${pack.renderer}`,
    '',
    '## Existing Evidence Status',
    '',
    '| Evidence | Status | File | Errors |',
    '|---|---|---|---|',
    ...pack.existingEvidence.map(item => `| ${item.label} | ${item.ok ? 'PASS' : 'BLOCK'} | ${item.file || '-'} | ${(item.errors || []).join('; ').replaceAll('|', '/') || '-'} |`),
    '',
    '## Operator Checklists',
    '',
    '| Area | Checklist | Evidence command |',
    '|---|---|---|',
    ...pack.sections.map(section => `| ${section.label} | ${section.operatorChecklist} | ${section.evidenceCommandName} |`),
    '',
    '## Required Artifact Paths',
    '',
  ];

  for (const section of pack.sections) {
    lines.push(`### ${section.label}`, '');
    for (const item of section.requiredArtifacts) {
      lines.push(`- ${item.expected} — ${item.note}`);
    }
    lines.push('');
  }

  lines.push(
    '## Execution Order',
    '',
    '1. Install/select full Xcode and run the native app target, not a WebView or browser preview.',
    '2. Optionally run `ios:native-review-board` to review Native UI, StoreKit 2, and Native Animation gaps in one HTML page.',
    '3. Optionally run `ios:native-ui-capture-pack` on the full-Xcode Mac to create a prompted simulator screenshot helper.',
    '4. Use the native UI checklist to capture all required SwiftUI screen/state screenshots plus `ios-native-ui-launch-readiness.json`.',
    '5. Optionally run `ios:storekit-review-pack` to create fail-closed JSON templates and the sandbox capture helper for the seven StoreKit review files.',
    '6. During the real StoreKit sandbox/TestFlight run, use the capture helper to record product fetch, V1/V2/V3 membership purchases, digital goods purchases, restore, and backend verification fields, then fill `ios-storekit-launch-readiness.json`.',
    '7. Optionally run `ios:animation-review-pack` to create the native animation guide and fail-closed visual-quality template.',
    '8. Use the animation checklist to capture movement, capture, PK battle, gacha reveal, and `ios-animation-visual-quality.json`.',
    '9. Run the three evidence commands below, then run the final `ios:gate` command.',
    '',
    '## Field Capture Prep',
    '',
    'Run this on the full-Xcode Mac before the human capture session. It refuses temporary tunnel, private, local, or reserved backend hosts; prepares the Native UI capture pack, StoreKit sandbox review pack, Native Animation review pack, and review board; then prints the evidence commands. It still does not mark any evidence as passing.',
    '',
    ...commandBlock([`bash ${pack.fieldCaptureShell}`]),
    '',
    '## Evidence Commands',
    '',
    ...commandBlock(pack.commands.evidence),
    '',
    '## Final iOS Gate Command',
    '',
    ...commandBlock(pack.commands.gate),
    '',
  );
  return `${lines.join('\n')}\n`;
}

export async function prepareIosNativeRunPack(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  await mkdir(args.outputDir, { recursive: true });
  const date = args.dateLabel;
  const reportFile = path.join(args.outputDir, `ios-native-run-pack-${date}.json`);
  const markdownFile = path.join(args.outputDir, `ios-native-run-pack-${date}.md`);
  const fieldCaptureShell = path.join(args.outputDir, `ios-native-field-capture-${date}.sh`);
  const nativeUiDir = `docs/prelaunch/ios-native-ui-screenshots-${date}`;
  const storekitDir = `docs/prelaunch/ios-storekit-review-${date}`;
  const animationDir = `docs/prelaunch/ios-animation-review-${date}`;
  const nativeUiChecklist = path.join(args.outputDir, `ios-native-ui-operator-checklist-${date}.md`);
  const storekitChecklist = path.join(args.outputDir, `ios-storekit-operator-checklist-${date}.md`);
  const animationChecklist = path.join(args.outputDir, `ios-animation-operator-checklist-${date}.md`);

  const [nativeChecklistResult, storekitChecklistResult, animationChecklistResult] = await Promise.all([
    collectIosNativeUiEvidence([
      '--operator', args.operator || 'NG',
      '--device', args.device || 'iPhone simulator/device',
      '--base-url', args.backendUrl || 'https://qwish.example.com',
      '--screenshots-dir', nativeUiDir,
      '--operator-checklist', nativeUiChecklist,
    ]),
    collectIosStoreKitEvidence([
      '--operator', args.operator || 'NG',
      '--device', args.device || 'iPhone simulator/device/TestFlight sandbox',
      '--backend-url', args.backendUrl || 'https://qwish.example.com',
      '--review-dir', storekitDir,
      '--operator-checklist', storekitChecklist,
    ]),
    collectIosAnimationEvidence([
      '--operator', args.operator || 'NG',
      '--device', args.device || 'iPhone simulator/device',
      '--renderer', args.renderer,
      '--review-dir', animationDir,
      '--operator-checklist', animationChecklist,
    ]),
  ]);

  const latestNativeUi = await latestEvidence('ios-native-ui-evidence-');
  const latestStorekit = await latestEvidence('ios-storekit-evidence-');
  const latestAnimation = await latestEvidence('ios-animation-evidence-');
  const latestAppStore = await latestEvidence('ios-app-store-evidence-');
  const latestSwiftpm = await latestEvidence('ios-swiftpm-smoke-');
  const appStoreEvidenceForGate = latestAppStore
    ? rel(latestAppStore)
    : `docs/prelaunch/ios-app-store-evidence-${date}.json`;
  const existingEvidence = [
    summarizeEvidence('ios-native-ui', 'Native UI evidence', latestNativeUi, await readJson(latestNativeUi)),
    summarizeEvidence('ios-storekit', 'StoreKit evidence', latestStorekit, await readJson(latestStorekit)),
    summarizeEvidence('ios-animation', 'Native animation evidence', latestAnimation, await readJson(latestAnimation)),
    summarizeEvidence('ios-app-store-assets', 'App Store assets evidence', latestAppStore, await readJson(latestAppStore)),
    summarizeEvidence('ios-swiftpm-smoke', 'SwiftPM smoke evidence', latestSwiftpm, await readJson(latestSwiftpm)),
  ];
  const appStoreEvidence = existingEvidence.find(item => item.id === 'ios-app-store-assets');

  const pack = {
    ok: true,
    status: 'ready-for-ios-evidence-run',
    createdAt: new Date().toISOString(),
    reportFile: rel(reportFile),
    markdownFile: rel(markdownFile),
    fieldCaptureShell: rel(fieldCaptureShell),
    notLaunchEvidence: true,
    replacesIosGateEvidence: false,
    requiresXcodeDeviceEvidence: true,
    requiresStoreKitSandboxEvidence: true,
    requiresNativeAnimationReview: true,
    operator: args.operator || null,
    device: args.device || null,
    backendUrl: args.backendUrl || null,
    renderer: args.renderer,
    checklistResults: {
      nativeUi: {
        ok: nativeChecklistResult.ok === true,
        mode: nativeChecklistResult.mode,
        operatorChecklist: rel(nativeChecklistResult.operatorChecklist),
        readinessCoverageMatrix: nativeChecklistResult.readinessCoverageMatrix || [],
      },
      storekit: {
        ok: storekitChecklistResult.ok === true,
        mode: storekitChecklistResult.mode,
        operatorChecklist: rel(storekitChecklistResult.operatorChecklist),
        readinessCoverageMatrix: storekitChecklistResult.readinessCoverageMatrix || [],
      },
      animation: {
        ok: animationChecklistResult.ok === true,
        mode: animationChecklistResult.mode,
        operatorChecklist: rel(animationChecklistResult.operatorChecklist),
        readinessCoverageMatrix: animationChecklistResult.readinessCoverageMatrix || [],
      },
    },
    existingEvidence,
    sections: [
      {
        id: 'ios-native-ui',
        label: 'Native UI',
        operatorChecklist: rel(nativeUiChecklist),
        evidenceCommandName: 'npm run ios:native-ui-evidence',
        requiredArtifacts: artifactItems(nativeUiDir, [
          ...NATIVE_UI_SCREENS.map(screen => `ios-native-ui-${screen}`),
          ...NATIVE_UI_IPAD_SCREENS.map(screen => `ios-native-ui-ipad-${screen}`),
          'ios-native-ui-launch-readiness',
        ], ['.png']),
      },
      {
        id: 'ios-storekit',
        label: 'StoreKit 2',
        operatorChecklist: rel(storekitChecklist),
        evidenceCommandName: 'npm run ios:storekit-evidence',
        requiredArtifacts: artifactItems(storekitDir, STOREKIT_REVIEW_FILES),
      },
      {
        id: 'ios-native-animation',
        label: 'Native Animation',
        operatorChecklist: rel(animationChecklist),
        evidenceCommandName: 'npm run ios:animation-evidence',
        requiredArtifacts: artifactItems(animationDir, ANIMATION_REVIEW_FILES),
      },
    ],
    commands: {
      evidence: [
        'npm run ios:native-review-board -- \\',
        `  --operator "${args.operator || 'NG'}" \\`,
        `  --device "${args.device || 'iPhone 15 Pro'}" \\`,
        `  --backend-url ${args.backendUrl || 'https://qwish.example.com'} \\`,
        `  --renderer "${args.renderer}" \\`,
        `  --native-ui-dir ${nativeUiDir} \\`,
        `  --storekit-dir ${storekitDir} \\`,
        `  --animation-dir ${animationDir} \\`,
        `  --output-dir docs/prelaunch \\`,
        '  --json',
        '',
        'npm run ios:native-ui-capture-pack -- \\',
        `  --operator "${args.operator || 'NG'}" \\`,
        `  --device "${args.device || 'iPhone 15 Pro'}" \\`,
        '  --ipad-device "iPad Pro 13-inch (M4)" \\',
        `  --backend-url ${args.backendUrl || 'https://qwish.example.com'} \\`,
        `  --output-dir docs/prelaunch \\`,
        '  --json',
        '',
        'npm run ios:storekit-review-pack -- \\',
        `  --operator "${args.operator || 'NG'}" \\`,
        `  --device "${args.device || 'iPhone simulator/device/TestFlight sandbox'}" \\`,
        `  --backend-url ${args.backendUrl || 'https://qwish.example.com'} \\`,
        `  --review-dir ${storekitDir} \\`,
        `  --output-dir docs/prelaunch \\`,
        '  --json',
        '',
        `bash docs/prelaunch/ios-storekit-sandbox-capture-${date}.sh`,
        '',
        'npm run ios:animation-review-pack -- \\',
        `  --operator "${args.operator || 'NG'}" \\`,
        `  --device "${args.device || 'iPhone simulator/device'}" \\`,
        `  --backend-url ${args.backendUrl || 'https://qwish.example.com'} \\`,
        `  --renderer "${args.renderer}" \\`,
        `  --review-dir ${animationDir} \\`,
        `  --output-dir docs/prelaunch \\`,
        '  --json',
        '',
        'npm run ios:readiness-templates -- \\',
        `  --operator "${args.operator || 'NG'}" \\`,
        `  --device "${args.device || 'iPhone simulator/device'}" \\`,
        `  --backend-url ${args.backendUrl || 'https://qwish.example.com'} \\`,
        `  --renderer "${args.renderer}" \\`,
        `  --output-dir docs/prelaunch \\`,
        '  --json',
        '',
        'npm run ios:native-ui-evidence -- \\',
        `  --operator "${args.operator || 'NG'}" \\`,
        `  --device "${args.device || 'iPhone simulator/device'}" \\`,
        `  --base-url ${args.backendUrl || 'https://qwish.example.com'} \\`,
        `  --screenshots-dir ${nativeUiDir} \\`,
        `  --operator-checklist ${rel(nativeUiChecklist)} \\`,
        `  --report docs/prelaunch/ios-native-ui-evidence-${date}.json \\`,
        '  --json',
        '',
        'npm run ios:storekit-evidence -- \\',
        `  --operator "${args.operator || 'NG'}" \\`,
        `  --device "${args.device || 'iPhone simulator/device/TestFlight sandbox'}" \\`,
        `  --backend-url ${args.backendUrl || 'https://qwish.example.com'} \\`,
        `  --review-dir ${storekitDir} \\`,
        `  --operator-checklist ${rel(storekitChecklist)} \\`,
        `  --report docs/prelaunch/ios-storekit-evidence-${date}.json \\`,
        '  --json',
        '',
        'npm run ios:animation-evidence -- \\',
        `  --operator "${args.operator || 'NG'}" \\`,
        `  --device "${args.device || 'iPhone simulator/device'}" \\`,
        `  --renderer "${args.renderer}" \\`,
        `  --review-dir ${animationDir} \\`,
        `  --operator-checklist ${rel(animationChecklist)} \\`,
        `  --report docs/prelaunch/ios-animation-evidence-${date}.json \\`,
        '  --json',
      ],
      gate: [
        'npm run ios:gate -- \\',
        `  --native-ui-evidence docs/prelaunch/ios-native-ui-evidence-${date}.json \\`,
        `  --storekit-evidence docs/prelaunch/ios-storekit-evidence-${date}.json \\`,
        `  --animation-evidence docs/prelaunch/ios-animation-evidence-${date}.json \\`,
        `  --app-store-evidence ${appStoreEvidenceForGate} \\`,
        `  --report docs/prelaunch/ios-launch-gate-${date}.json \\`,
        '  --json',
      ],
    },
    remainingBlockers: [
      'missing real Xcode simulator/device native UI evidence',
      'missing real StoreKit sandbox/TestFlight evidence',
      'missing real native animation visual review evidence',
      ...(appStoreEvidence?.ok === true ? [] : ['missing final public HTTPS App Store reviewer backend and Review Notes evidence']),
    ],
  };
  await writeFile(fieldCaptureShell, renderFieldCaptureShell(args, {
    nativeUiDir,
    storekitDir,
    animationDir,
    nativeUiChecklist: rel(nativeUiChecklist),
    storekitChecklist: rel(storekitChecklist),
    animationChecklist: rel(animationChecklist),
    appStoreEvidenceForGate,
  }));
  await chmod(fieldCaptureShell, 0o755);
  await writeFile(reportFile, `${JSON.stringify(pack, null, 2)}\n`);
  await writeFile(markdownFile, renderMarkdown(pack));
  return pack;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const result = await prepareIosNativeRunPack();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(`[${result.status.toUpperCase()}] iOS native run pack written: ${result.markdownFile}`);
    }
    if (result.ok === false) process.exitCode = 1;
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[ios-native-run-pack] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
