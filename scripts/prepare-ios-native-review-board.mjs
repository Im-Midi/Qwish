#!/usr/bin/env node
import { constants as fsConstants } from 'node:fs';
import { access, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PRELAUNCH_DIR = path.join(ROOT, 'docs/prelaunch');
const NATIVE_UI_SCREENS = ['login', 'home', 'warehouse', 'wild', 'gacha', 'gacha-single', 'gacha-ten', 'shop', 'shop-membership', 'shop-coins', 'shop-starshop', 'profile'];
const NATIVE_UI_IPAD_SCREENS = ['home', 'gacha', 'shop'];
const STOREKIT_FILES = [
  'ios-storekit-product-fetch',
  'ios-storekit-membership-purchase',
  'ios-storekit-coin-pack-purchase',
  'ios-storekit-starshop-purchase',
  'ios-storekit-rename-card-purchase',
  'ios-storekit-restore-purchase',
  'ios-storekit-backend-verification',
  'ios-storekit-launch-readiness',
];
const ANIMATION_MEDIA = ['ios-animation-movement', 'ios-animation-capture', 'ios-animation-battle', 'ios-animation-gacha'];
const ANIMATION_MEDIA_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.mp4', '.mov'];

function usage() {
  return `Usage: node scripts/prepare-ios-native-review-board.mjs [options]

Writes a static HTML review board for the iOS native launch operator. The board
summarizes Native UI, StoreKit 2, and Native Animation evidence gaps, required
artifact paths, existing evidence status, and the final ios:gate command.
It does not satisfy ios:gate by itself.

Options:
  --operator <name>              operator name, default $PET_PARADISE_IOS_OPERATOR
  --device <text>                iPhone simulator/device/TestFlight note
  --backend-url <url>            backend URL used by native runs, default $PET_PARADISE_IOS_BACKEND_URL
  --renderer <text>              animation renderer, default "SwiftUI Canvas"
  --native-ui-dir <dir>          native UI screenshot dir, default docs/prelaunch/ios-native-ui-screenshots-<date-label>
  --storekit-dir <dir>           StoreKit review dir, default docs/prelaunch/ios-storekit-review-<date-label>
  --animation-dir <dir>          animation review dir, default docs/prelaunch/ios-animation-review-<date-label>
  --output-dir <dir>             output directory, default docs/prelaunch
  --date-label <YYYY-MM-DD>      filename label, default Asia/Shanghai today
  --json                         print JSON
  --help                         show this help

Example:
  npm run ios:native-review-board -- \\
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
    nativeUiDir: '',
    storekitDir: '',
    animationDir: '',
    outputDir: 'docs/prelaunch',
    dateLabel: shanghaiDateLabel(),
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--operator') args.operator = argv[++i];
    else if (arg === '--device') args.device = argv[++i];
    else if (arg === '--backend-url') args.backendUrl = argv[++i];
    else if (arg === '--renderer') args.renderer = argv[++i];
    else if (arg === '--native-ui-dir') args.nativeUiDir = argv[++i];
    else if (arg === '--storekit-dir') args.storekitDir = argv[++i];
    else if (arg === '--animation-dir') args.animationDir = argv[++i];
    else if (arg === '--output-dir') args.outputDir = argv[++i];
    else if (arg === '--date-label') args.dateLabel = argv[++i];
    else if (arg === '--json') args.json = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }

  for (const key of ['operator', 'device', 'backendUrl', 'renderer', 'nativeUiDir', 'storekitDir', 'animationDir', 'outputDir', 'dateLabel']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  if (!args.nativeUiDir) args.nativeUiDir = `docs/prelaunch/ios-native-ui-screenshots-${args.dateLabel}`;
  if (!args.storekitDir) args.storekitDir = `docs/prelaunch/ios-storekit-review-${args.dateLabel}`;
  if (!args.animationDir) args.animationDir = `docs/prelaunch/ios-animation-review-${args.dateLabel}`;
  args.nativeUiDir = path.resolve(ROOT, args.nativeUiDir);
  args.storekitDir = path.resolve(ROOT, args.storekitDir);
  args.animationDir = path.resolve(ROOT, args.animationDir);
  args.outputDir = path.resolve(ROOT, args.outputDir || 'docs/prelaunch');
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

async function readJsonIfExists(file) {
  if (!(await exists(file))) return null;
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    return { ok: false, parseError: err?.message || String(err) };
  }
}

async function latestEvidence(prefix) {
  if (!(await exists(PRELAUNCH_DIR))) return '';
  const entries = await readdir(PRELAUNCH_DIR);
  const matches = entries.filter(name => name.startsWith(prefix) && name.endsWith('.json')).sort();
  return matches.length ? path.join(PRELAUNCH_DIR, matches[matches.length - 1]) : '';
}

function rel(file) {
  return file ? path.relative(ROOT, file).split(path.sep).join('/') : null;
}

function htmlEscape(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

async function fileItem(id, label, file, note) {
  const present = await exists(file);
  const fileStat = present ? await stat(file) : null;
  const isJson = path.extname(file).toLowerCase() === '.json';
  const jsonPayload = present && isJson ? await readJsonIfExists(file) : null;
  const jsonReady = !isJson || jsonPayload?.ok === true;
  return {
    id,
    label,
    expected: rel(file),
    present,
    bytes: fileStat?.size || 0,
    ok: present && fileStat.size > 0 && jsonReady,
    note: isJson && present && !jsonReady ? `${note}; existing JSON is fail-closed or not ok=true` : note,
  };
}

async function mediaItem(id, label, dir, note) {
  const matches = [];
  for (const ext of ANIMATION_MEDIA_EXTENSIONS) {
    const file = path.join(dir, `${id}${ext}`);
    if (await exists(file)) {
      const fileStat = await stat(file);
      matches.push({ file, relative: rel(file), bytes: fileStat.size });
    }
  }
  return {
    id,
    label,
    expected: `${rel(dir)}/${id}{${ANIMATION_MEDIA_EXTENSIONS.join(',')}}`,
    present: matches.length > 0,
    bytes: matches.reduce((sum, item) => sum + item.bytes, 0),
    ok: matches.some(item => item.bytes > 0),
    matches,
    note,
  };
}

function evidenceSummary(file, payload, label) {
  return {
    label,
    file: rel(file),
    present: Boolean(payload),
    ok: payload?.ok === true,
    status: payload?.status || (payload?.ok === true ? 'pass' : payload ? 'no-go' : 'missing'),
    errors: Array.isArray(payload?.errors) ? payload.errors : payload?.parseError ? [payload.parseError] : [],
  };
}

function commandLines(args) {
  return {
    nativeUiCapture: [
      'npm run ios:native-ui-capture-pack -- \\',
      `  --operator "${args.operator || 'NG'}" \\`,
      `  --device "${args.device || 'iPhone 15 Pro'}" \\`,
      '  --ipad-device "iPad Pro 13-inch (M4)" \\',
      `  --backend-url ${args.backendUrl || 'https://qwish.example.com'} \\`,
      '  --output-dir docs/prelaunch \\',
      '  --json',
    ].join('\n'),
    storekitReview: [
      'npm run ios:storekit-review-pack -- \\',
      `  --operator "${args.operator || 'NG'}" \\`,
      `  --device "${args.device || 'iPhone 15 Pro / TestFlight sandbox'}" \\`,
      `  --backend-url ${args.backendUrl || 'https://qwish.example.com'} \\`,
      `  --review-dir ${rel(args.storekitDir)} \\`,
      '  --output-dir docs/prelaunch \\',
      '  --json',
    ].join('\n'),
    animationReview: [
      'npm run ios:animation-review-pack -- \\',
      `  --operator "${args.operator || 'NG'}" \\`,
      `  --device "${args.device || 'iPhone 15 Pro'}" \\`,
      `  --backend-url ${args.backendUrl || 'https://qwish.example.com'} \\`,
      `  --renderer "${args.renderer}" \\`,
      `  --review-dir ${rel(args.animationDir)} \\`,
      '  --output-dir docs/prelaunch \\',
      '  --json',
    ].join('\n'),
    evidence: [
      'npm run ios:native-ui-evidence -- \\',
      `  --operator "${args.operator || 'NG'}" \\`,
      `  --device "${args.device || 'iPhone simulator/device'}" \\`,
      `  --base-url ${args.backendUrl || 'https://qwish.example.com'} \\`,
      `  --screenshots-dir ${rel(args.nativeUiDir)} \\`,
      `  --operator-checklist docs/prelaunch/ios-native-ui-operator-checklist-${args.dateLabel}.md \\`,
      `  --report docs/prelaunch/ios-native-ui-evidence-${args.dateLabel}.json \\`,
      '  --json',
      '',
      'npm run ios:storekit-evidence -- \\',
      `  --operator "${args.operator || 'NG'}" \\`,
      `  --device "${args.device || 'iPhone simulator/device/TestFlight sandbox'}" \\`,
      `  --backend-url ${args.backendUrl || 'https://qwish.example.com'} \\`,
      `  --review-dir ${rel(args.storekitDir)} \\`,
      `  --operator-checklist docs/prelaunch/ios-storekit-operator-checklist-${args.dateLabel}.md \\`,
      `  --report docs/prelaunch/ios-storekit-evidence-${args.dateLabel}.json \\`,
      '  --json',
      '',
      'npm run ios:animation-evidence -- \\',
      `  --operator "${args.operator || 'NG'}" \\`,
      `  --device "${args.device || 'iPhone simulator/device'}" \\`,
      `  --renderer "${args.renderer}" \\`,
      `  --review-dir ${rel(args.animationDir)} \\`,
      `  --operator-checklist docs/prelaunch/ios-animation-operator-checklist-${args.dateLabel}.md \\`,
      `  --report docs/prelaunch/ios-animation-evidence-${args.dateLabel}.json \\`,
      '  --json',
    ].join('\n'),
    gate: 'npm run ios:gate -- --json',
  };
}

function renderItems(items) {
  return items.map(item => `<tr>
    <td>${htmlEscape(item.label)}</td>
    <td><span class="badge ${item.ok ? 'ok' : 'missing'}">${item.ok ? 'present' : 'missing'}</span></td>
    <td><code>${htmlEscape(item.expected)}</code></td>
    <td>${htmlEscape(item.note)}</td>
  </tr>`).join('\n');
}

function renderHtml({ args, sections, evidence, commands, board }) {
  const totalRequired = sections.reduce((sum, section) => sum + section.items.length, 0);
  const totalPresent = sections.reduce((sum, section) => sum + section.items.filter(item => item.ok).length, 0);
  const sectionBlocks = sections.map(section => `<section class="panel">
    <h2>${htmlEscape(section.label)}</h2>
    <p>${htmlEscape(section.summary)}</p>
    <table>
      <thead><tr><th>Artifact</th><th>Status</th><th>Expected path</th><th>Review note</th></tr></thead>
      <tbody>${renderItems(section.items)}</tbody>
    </table>
  </section>`).join('\n');
  const evidenceRows = evidence.map(item => `<tr>
    <td>${htmlEscape(item.label)}</td>
    <td><span class="badge ${item.ok ? 'ok' : 'missing'}">${htmlEscape(item.status)}</span></td>
    <td><code>${htmlEscape(item.file || '-')}</code></td>
    <td>${htmlEscape(item.errors.join('; ') || '-')}</td>
  </tr>`).join('\n');
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>iOS Native Review Board ${htmlEscape(args.dateLabel)}</title>
  <style>
    :root { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #1b2530; background: #f5f7fa; }
    body { margin: 0; }
    main { max-width: 1180px; margin: 0 auto; padding: 24px; }
    h1 { font-size: 28px; margin: 0; letter-spacing: 0; }
    h2 { font-size: 19px; margin: 0 0 8px; letter-spacing: 0; }
    p { line-height: 1.55; }
    code, pre { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
    .hero, .panel { background: #fff; border: 1px solid #d9e0e8; border-radius: 8px; padding: 16px; margin-bottom: 14px; }
    .meta { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
    .pill { border: 1px solid #d7dde6; border-radius: 6px; padding: 7px 10px; font-size: 13px; background: #f8fafc; }
    .warning { background: #fff3cf; border: 1px solid #e0bd4f; border-radius: 6px; padding: 10px 12px; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th, td { border-bottom: 1px solid #e3e8ef; padding: 9px 8px; vertical-align: top; text-align: left; }
    th { color: #5b6675; font-size: 12px; text-transform: uppercase; }
    .badge { display: inline-block; border-radius: 999px; padding: 4px 8px; font-size: 12px; font-weight: 700; }
    .badge.ok { background: #ddf8e7; color: #176536; }
    .badge.missing { background: #ffe3df; color: #9a2d20; }
    pre { white-space: pre-wrap; word-break: break-word; background: #1b2530; color: #eef5ff; border-radius: 6px; padding: 12px; overflow: auto; }
    @media (max-width: 720px) { main { padding: 14px; } table { font-size: 13px; } }
  </style>
</head>
<body>
  <main>
    <section class="hero">
      <h1>iOS Native Review Board</h1>
      <div class="meta">
        <span class="pill">Date: ${htmlEscape(args.dateLabel)}</span>
        <span class="pill">Operator: ${htmlEscape(args.operator || '<fill>')}</span>
        <span class="pill">Device: ${htmlEscape(args.device || '<fill>')}</span>
        <span class="pill">Required artifacts: ${totalPresent}/${totalRequired}</span>
      </div>
      <p class="warning">This page is operator guidance only. It does not satisfy ios:gate. Formal evidence still requires full Xcode/native screenshots, StoreKit sandbox or TestFlight transactions, native animation visual files, passing readiness JSON, and the final evidence commands.</p>
      <p>Board JSON: <code>${htmlEscape(board.reportFile)}</code></p>
    </section>
    <section class="panel">
      <h2>Existing Evidence Status</h2>
      <table>
        <thead><tr><th>Evidence</th><th>Status</th><th>File</th><th>Errors</th></tr></thead>
        <tbody>${evidenceRows}</tbody>
      </table>
    </section>
    ${sectionBlocks}
    <section class="panel">
      <h2>Preparation Commands</h2>
      <pre>${htmlEscape([commands.nativeUiCapture, commands.storekitReview, commands.animationReview].join('\n\n'))}</pre>
    </section>
    <section class="panel">
      <h2>Evidence Commands</h2>
      <pre>${htmlEscape(commands.evidence)}</pre>
    </section>
    <section class="panel">
      <h2>Final Gate</h2>
      <pre>${htmlEscape(commands.gate)}</pre>
    </section>
  </main>
</body>
</html>
`;
}

export async function prepareIosNativeReviewBoard(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  await mkdir(args.outputDir, { recursive: true });
  await mkdir(args.nativeUiDir, { recursive: true });
  await mkdir(args.storekitDir, { recursive: true });
  await mkdir(args.animationDir, { recursive: true });

  const nativeUiItems = [
    ...(await Promise.all(NATIVE_UI_SCREENS.map(screen => fileItem(`ios-native-ui-${screen}`, screen, path.join(args.nativeUiDir, `ios-native-ui-${screen}.png`), 'real native SwiftUI screenshot')))),
    ...(await Promise.all(NATIVE_UI_IPAD_SCREENS.map(screen => fileItem(`ios-native-ui-ipad-${screen}`, `iPad ${screen}`, path.join(args.nativeUiDir, `ios-native-ui-ipad-${screen}.png`), 'real iPad regular native SwiftUI screenshot')))),
    await fileItem('ios-native-ui-launch-readiness', 'launch readiness', path.join(args.nativeUiDir, 'ios-native-ui-launch-readiness.json'), 'passing native UI readiness JSON'),
  ];
  const storekitItems = await Promise.all(STOREKIT_FILES.map(name => fileItem(name, name, path.join(args.storekitDir, `${name}.json`), 'real StoreKit sandbox/TestFlight review JSON')));
  const animationItems = [
    ...(await Promise.all(ANIMATION_MEDIA.map(name => mediaItem(name, name, args.animationDir, 'real native screenshot or video')))),
    await fileItem('ios-animation-visual-quality', 'ios-animation-visual-quality', path.join(args.animationDir, 'ios-animation-visual-quality.json'), 'passing native animation visual-quality JSON'),
  ];

  const evidenceFiles = {
    nativeUi: await latestEvidence('ios-native-ui-evidence-'),
    storekit: await latestEvidence('ios-storekit-evidence-'),
    animation: await latestEvidence('ios-animation-evidence-'),
    appStore: await latestEvidence('ios-app-store-evidence-'),
    swiftpm: await latestEvidence('ios-swiftpm-smoke-'),
  };
  const evidence = [
    evidenceSummary(evidenceFiles.nativeUi, await readJsonIfExists(evidenceFiles.nativeUi), 'Native UI evidence'),
    evidenceSummary(evidenceFiles.storekit, await readJsonIfExists(evidenceFiles.storekit), 'StoreKit evidence'),
    evidenceSummary(evidenceFiles.animation, await readJsonIfExists(evidenceFiles.animation), 'Native animation evidence'),
    evidenceSummary(evidenceFiles.appStore, await readJsonIfExists(evidenceFiles.appStore), 'App Store assets evidence'),
    evidenceSummary(evidenceFiles.swiftpm, await readJsonIfExists(evidenceFiles.swiftpm), 'SwiftPM smoke evidence'),
  ];
  const sections = [
    { id: 'ios-native-ui', label: 'Native UI', summary: 'Required real SwiftUI screen/state screenshots plus launch readiness are required.', items: nativeUiItems },
    { id: 'ios-storekit', label: 'StoreKit 2', summary: 'Launch products, purchases, restore, backend verification, and readiness are required.', items: storekitItems },
    { id: 'ios-native-animation', label: 'Native Animation', summary: 'Movement, capture, battle, gacha media, and visual-quality attestation are required.', items: animationItems },
  ];
  const commands = commandLines(args);
  const reportFile = path.join(args.outputDir, `ios-native-review-board-${args.dateLabel}.json`);
  const htmlFile = path.join(args.outputDir, `ios-native-review-board-${args.dateLabel}.html`);
  const totalRequired = sections.reduce((sum, section) => sum + section.items.length, 0);
  const totalPresent = sections.reduce((sum, section) => sum + section.items.filter(item => item.ok).length, 0);
  const board = {
    ok: true,
    status: 'review-board-ready',
    createdAt: new Date().toISOString(),
    notLaunchEvidence: true,
    replacesNativeEvidence: false,
    replacesStoreKitEvidence: false,
    replacesAnimationEvidence: false,
    requiresFullXcode: true,
    requiresHumanReview: true,
    operator: args.operator || null,
    device: args.device || null,
    backendUrl: args.backendUrl || null,
    renderer: args.renderer,
    dateLabel: args.dateLabel,
    reportFile: rel(reportFile),
    htmlFile: rel(htmlFile),
    nativeUiDir: rel(args.nativeUiDir),
    storekitDir: rel(args.storekitDir),
    animationDir: rel(args.animationDir),
    requiredArtifacts: {
      total: totalRequired,
      present: totalPresent,
      missing: totalRequired - totalPresent,
    },
    evidence,
    sections: sections.map(section => ({
      id: section.id,
      label: section.label,
      required: section.items.length,
      present: section.items.filter(item => item.ok).length,
      missing: section.items.filter(item => !item.ok).length,
      items: section.items,
    })),
    commands,
  };
  await writeFile(reportFile, `${JSON.stringify(board, null, 2)}\n`);
  await writeFile(htmlFile, renderHtml({ args, sections, evidence, commands, board }));
  return board;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const result = await prepareIosNativeReviewBoard();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(`[${result.status.toUpperCase()}] iOS native review board written: ${result.htmlFile}`);
    }
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[ios-native-review-board] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
