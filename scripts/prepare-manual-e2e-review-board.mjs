#!/usr/bin/env node
import { constants as fsConstants } from 'node:fs';
import { access, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readinessTemplate } from './prepare-manual-e2e-readiness-template.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_MANIFEST = path.join(ROOT, 'docs/E2E_ARTIFACT_MANIFEST.json');
const LAUNCH_READINESS_FILE = 'manual-e2e-launch-readiness.json';
const READINESS_REVIEW_MATRIX = [
  {
    key: 'zodiacWildCaptureBlocked',
    type: 'check',
    cases: ['E2E-PP-HP-06', 'E2E-PP-HP-07'],
    evidence: 'Wild encounter/catch review confirms the 12 zodiac pets never appear as catchable wild targets.',
  },
  {
    key: 'wildCaptureUsesUnifiedRules',
    type: 'check',
    cases: ['E2E-PP-HP-06', 'E2E-PP-HP-08'],
    evidence: 'Wild catch and quota behavior use the unified post-v1 rules with no legacy v1 branch.',
  },
  {
    key: 'zeroGifRuntimeConfirmed',
    type: 'check',
    cases: ['E2E-PP-HP-02', 'E2E-PP-HP-06', 'E2E-PP-HP-11'],
    evidence: 'Onboarding, battle/catch, and pokedex animation review show WebP sheet/CSS step runtime with no GIF dependency.',
  },
  {
    key: 'webpSheetCssStepsConfirmed',
    type: 'check',
    cases: ['E2E-PP-HP-02', 'E2E-PP-HP-06', 'E2E-PP-HP-11'],
    evidence: 'Motion uses snapped WebP sheet frames instead of fake rotating-layer WebP or GIF playback.',
  },
  {
    key: 'shopGachaMacBookAirFitConfirmed',
    type: 'check',
    cases: ['E2E-PP-HP-14'],
    evidence: 'MacBook Air 1440x800 run confirms shop and gacha primary controls, images, and disclosures remain visible.',
  },
  {
    key: 'gachaUiQualityReviewed',
    type: 'check',
    cases: ['E2E-PP-HP-14'],
    evidence: 'Gacha screen visual hierarchy, draw controls, result reveal, and probability copy are readable and not confusing.',
  },
  {
    key: 'assetLinksRendered',
    type: 'check',
    cases: ['E2E-PP-HP-02', 'E2E-PP-HP-09', 'E2E-PP-HP-11', 'E2E-PP-HP-14'],
    evidence: 'Starter, warehouse, pokedex, shop, and gacha assets render from valid local links without broken images.',
  },
  {
    key: 'animationVisualQualityReviewed',
    type: 'check',
    cases: ['E2E-PP-HP-02', 'E2E-PP-HP-06', 'E2E-PP-HP-11', 'E2E-PP-HP-14'],
    evidence: 'Movement, capture, battle, pokedex, and gacha animation quality has no ghosting, black-line artifact, blur, or jitter.',
  },
  {
    key: 'rewardQuotaMathReviewed',
    type: 'check',
    cases: ['E2E-PP-HP-03', 'E2E-PP-HP-05', 'E2E-PP-HP-07', 'E2E-PP-HP-08', 'E2E-PP-HP-12', 'E2E-PP-HP-13'],
    evidence: 'Exp, coins, item rewards, daily quota, streak, and weekend multiplier numbers match the expected product rules.',
  },
  {
    key: 'brokenImages',
    type: 'defect',
    cases: ['E2E-PP-HP-02', 'E2E-PP-HP-09', 'E2E-PP-HP-11', 'E2E-PP-HP-14'],
    evidence: 'Must remain false after checking starter, warehouse, pokedex, shop, and gacha images.',
  },
  {
    key: 'oversizedShopOrGachaLayout',
    type: 'defect',
    cases: ['E2E-PP-HP-14'],
    evidence: 'Must remain false after MacBook Air 1440x800 shop/gacha review.',
  },
  {
    key: 'gachaUiConfusing',
    type: 'defect',
    cases: ['E2E-PP-HP-14'],
    evidence: 'Must remain false after checking draw entry, probability text, result state, and post-draw recovery.',
  },
  {
    key: 'gifRuntimeDependency',
    type: 'defect',
    cases: ['E2E-PP-HP-02', 'E2E-PP-HP-06', 'E2E-PP-HP-11'],
    evidence: 'Must remain false after confirming no runtime GIF use in visible pet animation paths.',
  },
  {
    key: 'zodiacWildCaptureAllowed',
    type: 'defect',
    cases: ['E2E-PP-HP-06', 'E2E-PP-HP-07'],
    evidence: 'Must remain false after wild encounter/catch review.',
  },
  {
    key: 'animationGhostingOrBlackLine',
    type: 'defect',
    cases: ['E2E-PP-HP-02', 'E2E-PP-HP-06', 'E2E-PP-HP-09', 'E2E-PP-HP-11', 'E2E-PP-HP-14'],
    evidence: 'Must remain false after checking sprite eyes/edges, catch effects, battle effects, and gacha reveal frames.',
  },
  {
    key: 'rewardOrQuotaMismatch',
    type: 'defect',
    cases: ['E2E-PP-HP-03', 'E2E-PP-HP-05', 'E2E-PP-HP-07', 'E2E-PP-HP-08', 'E2E-PP-HP-12', 'E2E-PP-HP-13'],
    evidence: 'Must remain false after reward and quota math review.',
  },
];

function usage() {
  return `Usage: node scripts/prepare-manual-e2e-review-board.mjs [options]

Writes a static HTML review board for the human manual Happy Path sign-off.
The board displays all 15 required cases, formal artifacts if present, optional
candidate screenshots, a fail-closed launch readiness draft, and the final
manual evidence command. It does not satisfy launch:gate by itself.

Options:
  --operator <name>              reviewer name, default $PET_PARADISE_E2E_OPERATOR
  --url <url>                    tested environment URL, default $PET_PARADISE_E2E_URL
  --browser <text>               browser/device note, default $PET_PARADISE_E2E_BROWSER
  --artifact-dir <dir>           formal artifact directory, default docs/prelaunch/manual-e2e-artifacts-<date-label>
  --candidate-dir <dir>          optional candidate artifact directory to preview
  --output-dir <dir>             output directory, default docs/prelaunch
  --date-label <YYYY-MM-DD>      filename label, default Asia/Shanghai today
  --artifact-manifest <file>     artifact manifest, default docs/E2E_ARTIFACT_MANIFEST.json
  --force                        overwrite existing readiness draft
  --json                         print JSON
  --help                         show this help

Example:
  npm run prelaunch:manual-e2e-review-board -- \\
    --operator "NG" \\
    --url https://qwish.example.com \\
    --browser "Chrome / MacBook Air" \\
    --candidate-dir docs/prelaunch/manual-e2e-candidate-artifacts-2026-06-05-local \\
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
    candidateDir: '',
    outputDir: 'docs/prelaunch',
    dateLabel: shanghaiDateLabel(),
    artifactManifest: DEFAULT_MANIFEST,
    force: false,
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--operator') args.operator = argv[++i];
    else if (arg === '--url') args.url = argv[++i];
    else if (arg === '--browser') args.browser = argv[++i];
    else if (arg === '--artifact-dir') args.artifactDir = argv[++i];
    else if (arg === '--candidate-dir') args.candidateDir = argv[++i];
    else if (arg === '--output-dir') args.outputDir = argv[++i];
    else if (arg === '--date-label') args.dateLabel = argv[++i];
    else if (arg === '--artifact-manifest') args.artifactManifest = argv[++i];
    else if (arg === '--force') args.force = true;
    else if (arg === '--json') args.json = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }

  for (const key of ['operator', 'url', 'browser', 'artifactDir', 'candidateDir', 'outputDir', 'dateLabel', 'artifactManifest']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  if (!args.artifactDir) args.artifactDir = `docs/prelaunch/manual-e2e-artifacts-${args.dateLabel}`;
  args.artifactDir = path.resolve(ROOT, args.artifactDir);
  args.outputDir = path.resolve(ROOT, args.outputDir || 'docs/prelaunch');
  args.candidateDir = args.candidateDir ? path.resolve(ROOT, args.candidateDir) : '';
  args.artifactManifest = path.resolve(ROOT, args.artifactManifest || DEFAULT_MANIFEST);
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

function rel(file) {
  return path.relative(ROOT, file).split(path.sep).join('/');
}

function htmlEscape(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function attr(value) {
  return htmlEscape(value).replaceAll("'", '&#39;');
}

function renderShaBindingLoop(files, artifactDir) {
  return [
    'for f in \\',
    ...files.map((file, index) => `  ${file}${index === files.length - 1 ? '' : ' \\'}`),
    'do',
    `  shasum -a 256 "${artifactDir}/$f"`,
    'done',
  ].join('\n');
}

async function readManifest(file) {
  const payload = JSON.parse(await readFile(file, 'utf8'));
  const cases = Array.isArray(payload.cases) ? payload.cases : [];
  const ids = new Set();
  const duplicateIds = [];
  for (const item of cases) {
    if (ids.has(item.id)) duplicateIds.push(item.id);
    ids.add(item.id);
  }
  const errors = [
    payload.version === 1 ? '' : 'artifact manifest version must be 1',
    payload.planFile === 'docs/E2E_TEST_PLAN.md' ? '' : 'artifact manifest planFile must be docs/E2E_TEST_PLAN.md',
    cases.length === 15 ? '' : 'artifact manifest must contain 15 Happy Path cases',
    duplicateIds.length ? `duplicate case ids: ${duplicateIds.join(', ')}` : '',
  ].filter(Boolean);
  return {
    ok: errors.length === 0,
    file,
    errors,
    cases: cases.map(item => ({
      id: String(item.id || ''),
      title: String(item.title || ''),
      artifactBasename: String(item.artifactBasename || item.id || ''),
    })),
  };
}

async function artifactInfo(dir, basename) {
  if (!dir) return null;
  const file = path.join(dir, `${basename}.png`);
  if (!(await exists(file))) return null;
  const fileStat = await stat(file);
  return {
    file,
    relative: rel(file),
    bytes: fileStat.size,
    present: fileStat.size > 0,
  };
}

function readinessDraft(args) {
  return {
    ...readinessTemplate(args),
    source: 'manual-e2e-review-board',
    instructions: [
      'Set ok=true only after a human has run all 15 Happy Paths from docs/E2E_TEST_PLAN.md.',
      'Every formal artifact must exist in the artifact directory and match the reviewed run.',
      'Every check must be true and every defect must be false before running prelaunch:manual-e2e-evidence.',
    ],
  };
}

function renderCard(item) {
  const image = item.formalArtifact || item.candidateArtifact;
  const badge = item.formalArtifact
    ? '<span class="badge ok">formal artifact</span>'
    : item.candidateArtifact
      ? '<span class="badge candidate">candidate preview</span>'
      : '<span class="badge missing">missing artifact</span>';
  const img = image
    ? `<a href="${attr(path.relative(path.dirname(item.boardFile), image.file).split(path.sep).join('/'))}" target="_blank" rel="noreferrer"><img src="${attr(path.relative(path.dirname(item.boardFile), image.file).split(path.sep).join('/'))}" alt="${attr(item.id)} artifact preview"></a>`
    : '<div class="empty">No preview yet</div>';
  return `<article class="case">
  <header>
    <div>
      <p class="case-id">${htmlEscape(item.id)}</p>
      <h2>${htmlEscape(item.title)}</h2>
    </div>
    ${badge}
  </header>
  ${img}
  <div class="checks">
    <label><input type="checkbox"> Human run matched this case</label>
    <label><input type="checkbox"> UI/artifacts readable</label>
    <label><input type="checkbox"> Rewards/rules/animation acceptable</label>
  </div>
  <p class="path">Required: <code>${htmlEscape(item.expectedFormal)}</code></p>
</article>`;
}

function renderReadinessMatrix() {
  return READINESS_REVIEW_MATRIX.map(item => `<tr>
    <td><code>${htmlEscape(item.key)}</code></td>
    <td>${htmlEscape(item.type)}</td>
    <td>${htmlEscape(item.cases.join(', '))}</td>
    <td>${htmlEscape(item.evidence)}</td>
  </tr>`).join('\n');
}

function renderHtml({ args, manifest, rows, boardFile, readinessFile, draft, shaBindingCommand, finalCommand }) {
  const formalCount = rows.filter(item => item.formalArtifact).length;
  const candidateCount = rows.filter(item => item.candidateArtifact).length;
  const cards = rows.map(item => renderCard({ ...item, boardFile })).join('\n');
  const draftText = JSON.stringify(draft, null, 2);
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Manual E2E Review Board ${htmlEscape(args.dateLabel)}</title>
  <style>
    :root { color-scheme: light; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #f6f7f9; color: #18202a; }
    body { margin: 0; }
    main { max-width: 1180px; margin: 0 auto; padding: 24px; }
    .hero { display: grid; gap: 12px; padding: 20px 0 18px; border-bottom: 1px solid #d7dde6; }
    h1 { font-size: 28px; line-height: 1.15; margin: 0; letter-spacing: 0; }
    h2 { font-size: 17px; line-height: 1.3; margin: 2px 0 0; letter-spacing: 0; }
    p { line-height: 1.55; }
    code, pre { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
    .meta { display: flex; flex-wrap: wrap; gap: 8px; }
    .pill { background: #ffffff; border: 1px solid #d7dde6; border-radius: 6px; padding: 7px 10px; font-size: 13px; }
    .warning { background: #fff5d6; border: 1px solid #e0bd4f; border-radius: 6px; padding: 12px 14px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 14px; margin-top: 18px; }
    .case { background: #fff; border: 1px solid #d9e0e8; border-radius: 8px; padding: 12px; display: grid; gap: 10px; }
    .case header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; min-height: 52px; }
    .case-id { margin: 0; color: #5e6b7c; font-size: 12px; font-weight: 700; }
    .badge { flex: 0 0 auto; border-radius: 999px; padding: 5px 8px; font-size: 12px; font-weight: 700; }
    .badge.ok { background: #ddf8e7; color: #176536; }
    .badge.candidate { background: #e2edff; color: #245699; }
    .badge.missing { background: #ffe3df; color: #9a2d20; }
    img, .empty { width: 100%; aspect-ratio: 16 / 9; border: 1px solid #e1e6ee; border-radius: 6px; background: #eef2f6; object-fit: contain; display: grid; place-items: center; color: #6d7887; }
    .checks { display: grid; gap: 7px; font-size: 14px; }
    label { display: flex; gap: 8px; align-items: center; }
    input { width: 16px; height: 16px; }
    .path { margin: 0; color: #536273; font-size: 12px; word-break: break-word; }
    .panel { background: #fff; border: 1px solid #d9e0e8; border-radius: 8px; padding: 14px; margin-top: 18px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th { text-align: left; color: #627083; font-size: 12px; text-transform: uppercase; border-bottom: 1px solid #d9e0e8; padding: 8px; }
    td { border-bottom: 1px solid #edf1f5; padding: 8px; vertical-align: top; }
    pre { white-space: pre-wrap; word-break: break-word; background: #18202a; color: #eef5ff; border-radius: 6px; padding: 12px; overflow: auto; }
    @media (max-width: 640px) { main { padding: 14px; } .grid { grid-template-columns: 1fr; } }
  </style>
</head>
<body>
  <main>
    <section class="hero">
      <h1>Manual E2E Review Board</h1>
      <div class="meta">
        <span class="pill">Date: ${htmlEscape(args.dateLabel)}</span>
        <span class="pill">Operator: ${htmlEscape(args.operator || '<fill>')}</span>
        <span class="pill">Formal artifacts: ${formalCount}/15</span>
        <span class="pill">Candidate previews: ${candidateCount}/15</span>
      </div>
      <p class="warning">This page is operator guidance only. Candidate previews are not launch evidence. The gate can pass only after a human run creates formal artifacts, fills <code>${htmlEscape(rel(readinessFile))}</code>, and runs the final evidence command.</p>
    </section>
    <section class="grid">
      ${cards}
    </section>
    <section class="panel">
      <h2>Launch Readiness Coverage Matrix</h2>
      <p>Every field in <code>${htmlEscape(rel(readinessFile))}</code> must be backed by matching Happy Path artifacts and operator notes.</p>
      <table>
        <thead><tr><th>Field</th><th>Type</th><th>Happy Path coverage</th><th>Evidence note</th></tr></thead>
        <tbody>${renderReadinessMatrix()}</tbody>
      </table>
    </section>
    <section class="panel">
      <h2>Fail-Closed Readiness Draft</h2>
      <p>Write this JSON to <code>${htmlEscape(rel(readinessFile))}</code> after the real review, then change only the fields that the human run proves.</p>
      <pre>${htmlEscape(draftText)}</pre>
    </section>
    <section class="panel">
      <h2>SHA256 Binding Helper</h2>
      <p>Run this after the formal artifacts are real and reviewed, then paste each hash into the matching <code>caseReviews.E2E-PP-HP-xx.artifactSha256</code> field.</p>
      <pre>${htmlEscape(shaBindingCommand)}</pre>
    </section>
    <section class="panel">
      <h2>Final Evidence Command</h2>
      <pre>${htmlEscape(finalCommand)}</pre>
    </section>
  </main>
</body>
</html>
`;
}

function finalEvidenceCommand(args) {
  return `npm run prelaunch:manual-e2e-evidence -- --operator "${args.operator || 'NG'}" --url ${args.url || '<URL>'} --browser "${args.browser || 'Chrome / MacBook Air'}" --operator-checklist docs/prelaunch/manual-e2e-operator-checklist-${args.dateLabel}.md --all-pass --animation-reviewed --rewards-reviewed --feel-reviewed --artifact-dir ${rel(args.artifactDir)} --require-artifacts --notes "artifacts: ${rel(args.artifactDir)}/; launch readiness: manual-e2e-launch-readiness.json" --report docs/prelaunch/manual-e2e-evidence-${args.dateLabel}.json --json`;
}

export async function prepareManualE2eReviewBoard(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  await mkdir(args.outputDir, { recursive: true });
  await mkdir(args.artifactDir, { recursive: true });
  const manifest = await readManifest(args.artifactManifest);
  const boardFile = path.join(args.outputDir, `manual-e2e-review-board-${args.dateLabel}.html`);
  const reportFile = path.join(args.outputDir, `manual-e2e-review-board-${args.dateLabel}.json`);
  const readinessFile = path.join(args.artifactDir, LAUNCH_READINESS_FILE);
  const draft = readinessDraft(args);

  let readinessDraftWritten = false;
  let readinessDraftPreserved = false;
  if ((await exists(readinessFile)) && !args.force) {
    readinessDraftPreserved = true;
  } else {
    await writeFile(readinessFile, `${JSON.stringify(draft, null, 2)}\n`);
    readinessDraftWritten = true;
  }

  const rows = [];
  for (const item of manifest.cases) {
    const formalArtifact = await artifactInfo(args.artifactDir, item.artifactBasename);
    const candidateArtifact = await artifactInfo(args.candidateDir, item.artifactBasename);
    rows.push({
      id: item.id,
      title: item.title,
      expectedFormal: `${rel(args.artifactDir)}/${item.artifactBasename}.png`,
      formalArtifact,
      candidateArtifact,
    });
  }

  const finalCommand = finalEvidenceCommand(args);
  const shaBindingCommand = renderShaBindingLoop(
    manifest.cases.map(item => `${item.artifactBasename}.png`),
    rel(args.artifactDir),
  );
  await writeFile(boardFile, renderHtml({ args, manifest, rows, boardFile, readinessFile, draft, shaBindingCommand, finalCommand }));

  const report = {
    ok: manifest.ok,
    status: manifest.ok ? 'review-board-ready' : 'blocked-before-review-board',
    createdAt: new Date().toISOString(),
    notLaunchEvidence: true,
    replacesManualEvidence: false,
    replacesManualSignoff: false,
    requiresHumanRun: true,
    requiresLaunchReadiness: true,
    readinessReviewMatrix: READINESS_REVIEW_MATRIX,
    operator: args.operator || null,
    url: args.url || null,
    browser: args.browser || null,
    dateLabel: args.dateLabel,
    boardFile: rel(boardFile),
    reportFile: rel(reportFile),
    artifactDir: rel(args.artifactDir),
    candidateDir: args.candidateDir ? rel(args.candidateDir) : null,
    readinessFile: rel(readinessFile),
    readinessDraftWritten,
    readinessDraftPreserved,
    formalArtifactsPresent: rows.filter(item => item.formalArtifact).length,
    candidateArtifactsPresent: rows.filter(item => item.candidateArtifact).length,
    requiredCases: rows.length,
    artifactManifest: {
      ok: manifest.ok,
      file: rel(manifest.file),
      errors: manifest.errors,
    },
    cases: rows.map(item => ({
      id: item.id,
      title: item.title,
      expectedFormal: item.expectedFormal,
      formalArtifact: item.formalArtifact ? item.formalArtifact.relative : null,
      candidateArtifact: item.candidateArtifact ? item.candidateArtifact.relative : null,
    })),
    finalCommand,
    shaBindingCommand,
    errors: manifest.errors,
  };
  await writeFile(reportFile, `${JSON.stringify(report, null, 2)}\n`);
  return report;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const result = await prepareManualE2eReviewBoard();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(`[${result.status.toUpperCase()}] manual E2E review board written: ${result.boardFile}`);
    }
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[manual-e2e-review-board] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
