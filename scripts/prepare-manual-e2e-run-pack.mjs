#!/usr/bin/env node
import { access, chmod, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectManualE2eEvidence } from './collect-manual-e2e-evidence.mjs';
import { readinessTemplate } from './prepare-manual-e2e-readiness-template.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PRELAUNCH_DIR = path.join(ROOT, 'docs/prelaunch');
const REQUIRED_HAPPY_PATHS = 15;

function usage() {
  return `Usage: node scripts/prepare-manual-e2e-run-pack.mjs [options]

Writes a manual Happy Path execution pack that bundles non-gating preflight
evidence, an operator checklist, artifact paths, and the final formal evidence
command. This pack does not satisfy launch:gate by itself.

Options:
  --operator <name>                  operator name, default $PET_PARADISE_E2E_OPERATOR
  --url <url>                        tested environment URL, default $PET_PARADISE_E2E_URL
  --browser <text>                   browser/device note, default $PET_PARADISE_E2E_BROWSER
  --fixture-report <file>            manual-e2e-fixtures report, default latest docs/prelaunch/manual-e2e-fixtures-*.json
  --api-readiness-report <file>      manual-e2e-api-readiness report, default latest docs/prelaunch/manual-e2e-api-readiness-*.json
  --browser-readiness-report <file>  manual-e2e-readiness report, default latest docs/prelaunch/manual-e2e-readiness-*.json
  --output-dir <dir>                 output directory, default docs/prelaunch
  --date-label <YYYY-MM-DD>          filename label, default Asia/Shanghai today
  --json                             print JSON
  --help                             show this help

Example:
  npm run prelaunch:manual-e2e-run-pack -- \\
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
    fixtureReport: '',
    apiReadinessReport: '',
    browserReadinessReport: '',
    outputDir: 'docs/prelaunch',
    dateLabel: shanghaiDateLabel(),
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--operator') args.operator = argv[++i];
    else if (arg === '--url') args.url = argv[++i];
    else if (arg === '--browser') args.browser = argv[++i];
    else if (arg === '--fixture-report') args.fixtureReport = argv[++i];
    else if (arg === '--api-readiness-report') args.apiReadinessReport = argv[++i];
    else if (arg === '--browser-readiness-report') args.browserReadinessReport = argv[++i];
    else if (arg === '--output-dir') args.outputDir = argv[++i];
    else if (arg === '--date-label') args.dateLabel = argv[++i];
    else if (arg === '--json') args.json = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }

  for (const key of ['operator', 'url', 'browser', 'fixtureReport', 'apiReadinessReport', 'browserReadinessReport', 'outputDir', 'dateLabel']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  for (const key of ['fixtureReport', 'apiReadinessReport', 'browserReadinessReport', 'outputDir']) {
    if (args[key]) args[key] = path.resolve(ROOT, args[key]);
  }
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

function summarizeFixture(file, payload) {
  const summary = payload?.hpReadinessSummary || {};
  const total = Number(summary.total || 0);
  const passed = Number(summary.passed || 0);
  const failed = Number(summary.failed || 0);
  const ok = payload?.ok === true
    && failed === 0
    && total >= 1
    && passed === total
    && payload?.invariants?.replacesManualEvidence === false
    && payload?.invariants?.replacesManualSignoff === false;
  return {
    id: 'fixture-readiness',
    label: 'Manual E2E fixture readiness',
    file: rel(file),
    ok,
    present: Boolean(payload),
    summary: total ? `hpReadiness=${passed}/${total}` : 'missing hpReadinessSummary',
    replacesManualEvidence: payload?.invariants?.replacesManualEvidence ?? null,
    replacesManualSignoff: payload?.invariants?.replacesManualSignoff ?? null,
    errors: payload ? [
      ...(Array.isArray(payload.errors) ? payload.errors : []),
      ok ? '' : 'fixture readiness is not fully ready or does not preserve manual signoff boundary',
    ].filter(Boolean) : ['missing fixture readiness report'],
  };
}

function summarizeApiReadiness(file, payload) {
  const summary = payload?.checkSummary || {};
  const total = Number(summary.total || 0);
  const passed = Number(summary.passed || 0);
  const failed = Number(summary.failed || 0);
  const ok = payload?.ok === true
    && payload?.status === 'ready'
    && failed === 0
    && total >= 1
    && passed === total
    && payload?.replacesManualEvidence === false
    && payload?.replacesManualSignoff === false;
  return {
    id: 'api-readiness',
    label: 'Manual E2E API readiness',
    file: rel(file),
    ok,
    present: Boolean(payload),
    summary: total ? `apiReadiness=${passed}/${total}` : 'missing checkSummary',
    replacesManualEvidence: payload?.replacesManualEvidence ?? null,
    replacesManualSignoff: payload?.replacesManualSignoff ?? null,
    errors: payload ? [
      ...(Array.isArray(payload.errors) ? payload.errors : []),
      ok ? '' : 'API readiness is not fully ready or does not preserve manual signoff boundary',
    ].filter(Boolean) : ['missing API readiness report'],
  };
}

function summarizeBrowserReadiness(file, payload) {
  const readiness = payload?.manualE2eReadiness || {};
  const caseCount = Number(readiness.caseCount || 0);
  const required = Number(readiness.requiredHappyPaths || REQUIRED_HAPPY_PATHS);
  const ok = payload?.ok === true
    && readiness.readyForHumanRun === true
    && caseCount >= required
    && readiness.replacesManualEvidence === false;
  return {
    id: 'browser-readiness',
    label: 'Manual E2E browser readiness',
    file: rel(file),
    ok,
    present: Boolean(payload),
    summary: caseCount ? `readyCases=${caseCount}/${required}` : 'missing manualE2eReadiness',
    screenshotDir: rel(readiness.screenshotDir || ''),
    replacesManualEvidence: readiness.replacesManualEvidence ?? null,
    replacesManualSignoff: false,
    errors: ok ? [] : ['browser readiness is missing or not ready for human run'],
  };
}

function commandBlock(lines) {
  return ['```bash', ...lines, '```'];
}

function shellEscape(value) {
  return `'${String(value ?? '').replaceAll("'", "'\\''")}'`;
}

function renderFieldCaptureShell(args, pack) {
  const operator = args.operator || 'NG';
  const url = args.url || 'https://qwish.example.com';
  const browser = args.browser || 'Chrome / MacBook Air';
  const domain = url.replace(/^https?:\/\//, '').replace(/\/.*$/, '').toLowerCase() || 'qwish.example.com';
  return `#!/usr/bin/env bash
set -euo pipefail

OPERATOR=${shellEscape(operator)}
URL=${shellEscape(url)}
BROWSER=${shellEscape(browser)}
DATE_LABEL=${shellEscape(args.dateLabel)}
DOMAIN=${shellEscape(domain)}
ARTIFACT_DIR=${shellEscape(pack.artifactDir)}
FINAL_EVIDENCE=${shellEscape(pack.finalEvidenceFile)}
CHECKLIST=${shellEscape(pack.operatorChecklist)}

if [[ "$URL" != https://* ]]; then
  echo "[BLOCK] URL must be a real HTTPS endpoint: $URL" >&2
  exit 1
fi

if [[ "$URL" == *"example.com"* ]]; then
  echo "[BLOCK] Replace placeholder URL before field capture: $URL" >&2
  exit 1
fi

if [[ "$DOMAIN" =~ (\\.loca\\.lt|\\.localtunnel\\.me|\\.ngrok-free\\.app|\\.ngrok\\.io|\\.trycloudflare\\.com)$ ]]; then
  echo "[BLOCK] Temporary tunnel URLs are rehearsal-only; rerun this field capture coordinator on the final production domain: $DOMAIN" >&2
  exit 1
fi

if [[ "$DOMAIN" == "localhost" || "$DOMAIN" == *.localhost || "$DOMAIN" == *.local || "$DOMAIN" == *.lan || "$DOMAIN" == *.test || "$DOMAIN" == *.example || "$DOMAIN" == *.invalid ]]; then
  echo "[BLOCK] Private/local/reserved hosts are rehearsal-only; rerun this field capture coordinator on the final public production domain: $DOMAIN" >&2
  exit 1
fi

if [[ ! "$DOMAIN" =~ [.] && ! "$DOMAIN" =~ : ]]; then
  echo "[BLOCK] Single-label hosts are not public launch domains: $DOMAIN" >&2
  exit 1
fi

if [[ "$DOMAIN" =~ ^([0-9]{1,3}\\.){3}[0-9]{1,3}$ ]]; then
  IFS=. read -r A B C D <<< "$DOMAIN"
  if (( A == 0 || A == 10 || A == 127 || A >= 224 || (A == 169 && B == 254) || (A == 172 && B >= 16 && B <= 31) || (A == 192 && B == 168) || (A == 100 && B >= 64 && B <= 127) || (A == 192 && B == 0) || (A == 198 && (B == 18 || B == 19 || B == 51)) || (A == 203 && B == 0 && C == 113) )); then
    echo "[BLOCK] Private/reserved IP hosts are rehearsal-only; use the final public production domain: $DOMAIN" >&2
    exit 1
  fi
fi

echo "[1/6] Preparing manual E2E fixtures"
npm run prelaunch:manual-e2e-fixtures -- \\
  --db-file server/data/db.json \\
  --apply \\
  --report "docs/prelaunch/manual-e2e-fixtures-$DATE_LABEL.json" \\
  --json

echo "[2/6] Probing manual E2E APIs"
npm run prelaunch:manual-e2e-api-readiness -- \\
  --report "docs/prelaunch/manual-e2e-api-readiness-$DATE_LABEL.json" \\
  --json

echo "[3/6] Capturing browser readiness preflight"
npm run prelaunch:manual-e2e-readiness -- \\
  --url "$URL" \\
  --browser "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \\
  --screenshot-dir "docs/prelaunch/manual-e2e-readiness-artifacts-$DATE_LABEL" \\
  --report "docs/prelaunch/manual-e2e-readiness-$DATE_LABEL.json" \\
  --json

echo "[4/6] Writing formal artifact capture pack"
npm run prelaunch:manual-e2e-artifact-pack -- \\
  --operator "$OPERATOR" \\
  --url "$URL" \\
  --browser "$BROWSER" \\
  --artifact-dir "$ARTIFACT_DIR" \\
  --output-dir docs/prelaunch \\
  --json

echo "[5/6] Writing fail-closed launch readiness template"
npm run prelaunch:manual-e2e-readiness-template -- \\
  --operator "$OPERATOR" \\
  --url "$URL" \\
  --browser "$BROWSER" \\
  --artifact-dir "$ARTIFACT_DIR" \\
  --json

echo "[6/6] Preparing network cutover pack"
npm run prelaunch:network-cutover-pack -- \\
  --operator "$OPERATOR" \\
  --domain "$DOMAIN" \\
  --firewall-evidence "5177 only listens on localhost; 443 open via Caddy/Nginx rule <id>" \\
  --output-dir docs/prelaunch \\
  --json

cat <<NEXT

Field capture prep is complete. This script is not launch evidence.

After the real human Happy Path run and production-domain network capture, run:

npm run prelaunch:network-evidence -- \\
  --url "$URL" \\
  --firewall-mode reverse-proxy \\
  --firewall-evidence "5177 only listens on localhost; 443 open via Caddy/Nginx rule <id>" \\
  --report "docs/prelaunch/network-evidence-$DATE_LABEL.json" \\
  --json

node "docs/prelaunch/manual-e2e-bind-readiness-${args.dateLabel}.mjs"

npm run prelaunch:manual-e2e-evidence -- \\
  --operator "$OPERATOR" \\
  --url "$URL" \\
  --browser "$BROWSER" \\
  --operator-checklist "$CHECKLIST" \\
  --all-pass \\
  --animation-reviewed \\
  --rewards-reviewed \\
  --feel-reviewed \\
  --artifact-dir "$ARTIFACT_DIR" \\
  --require-artifacts \\
  --notes "artifacts: $ARTIFACT_DIR/; launch readiness: manual-e2e-launch-readiness.json" \\
  --report "$FINAL_EVIDENCE" \\
  --json

npm run launch:gate -- --json
NEXT
`;
}

function renderMarkdown(pack) {
  const lines = [
    '# Manual Happy Path Run Pack',
    '',
    `Generated at: ${pack.createdAt}`,
    `Status: ${pack.status.toUpperCase()}`,
    `Run pack JSON: ${pack.reportFile}`,
    `Operator checklist: ${pack.operatorChecklist}`,
    '',
    'This pack is operator guidance only. It does not satisfy launch:gate, does not replace manual evidence, and does not replace human sign-off.',
    '',
    '## Run Info',
    '',
    `- Operator: ${pack.operator || '<fill before run>'}`,
    `- URL: ${pack.url || '<fill before run>'}`,
    `- Browser/device: ${pack.browser || '<fill before run>'}`,
    `- Artifact directory: \`${pack.artifactDir}\``,
    `- Launch readiness file: \`${pack.launchReadinessFile}\``,
    `- Final evidence file: \`${pack.finalEvidenceFile}\``,
    '',
    '## Preflight Evidence',
    '',
    '| Preflight | Status | File | Summary | Boundary |',
    '|---|---|---|---|---|',
    ...pack.preflights.map(item => `| ${item.label} | ${item.ok ? 'PASS' : 'BLOCK'} | ${item.file || '-'} | ${item.summary.replaceAll('|', '/')} | replacesManualEvidence=${item.replacesManualEvidence === false ? 'false' : 'unknown'} |`),
    '',
    '## Execution Order',
    '',
    '1. Confirm backup and release baseline are already verified for the target environment.',
    '2. Apply or verify QA fixtures only on staging/prelaunch data.',
    '3. Run API and browser readiness preflights until all three rows above are PASS.',
    '4. Optionally run `prelaunch:manual-e2e-artifact-pack` to create the formal artifact directory, interactive screenshot helper, and browser candidate artifact command.',
    '5. Optionally run `prelaunch:manual-e2e-review-board` to review all 15 cases, formal/candidate artifacts, and the fail-closed readiness draft in one HTML page.',
    '6. Use the operator checklist to execute all 15 Happy Paths manually.',
    '7. Save one real screenshot or video per Happy Path plus the launch readiness JSON in the artifact directory.',
    '8. Run the final evidence command and only then rerun `launch:gate`.',
    '',
    '## Preflight Commands',
    '',
    ...commandBlock(pack.commands.preflight),
    '',
    '## Field Capture Prep',
    '',
    'Run this helper during the real HTTPS/domain field session. It refuses temporary tunnel, private, local, or reserved hosts; prepares packs and templates only; and does not replace human screenshots, launch readiness JSON, network evidence, or sign-off.',
    '',
    ...commandBlock([
      `bash ${pack.fieldCaptureShell}`,
    ]),
    '',
    '## Formal Evidence Command',
    '',
    ...commandBlock(pack.commands.formalEvidence),
    '',
    '## Final Launch Gate Command',
    '',
    ...commandBlock(pack.commands.launchGate),
    '',
    '## Required Launch Readiness JSON',
    '',
    `Create \`${pack.launchReadinessFile}\` after the human run. The values must match the final evidence command URL and browser/device exactly.`,
    '',
    '```json',
    JSON.stringify(pack.launchReadinessTemplate, null, 2),
    '```',
    '',
  ];

  const blocking = pack.preflights.filter(item => !item.ok);
  if (blocking.length) {
    lines.push('## Blocking Preflight Notes', '');
    for (const item of blocking) {
      lines.push(`### ${item.label}`, '');
      for (const error of item.errors) lines.push(`- ${error}`);
      lines.push('');
    }
  }
  return `${lines.join('\n')}\n`;
}

export async function prepareManualE2eRunPack(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  await mkdir(args.outputDir, { recursive: true });
  const fixtureFile = args.fixtureReport || await latestEvidence('manual-e2e-fixtures-');
  const apiFile = args.apiReadinessReport || await latestEvidence('manual-e2e-api-readiness-');
  const browserFile = args.browserReadinessReport || await latestEvidence('manual-e2e-readiness-');
  const reportFile = path.join(args.outputDir, `manual-e2e-run-pack-${args.dateLabel}.json`);
  const markdownFile = path.join(args.outputDir, `manual-e2e-run-pack-${args.dateLabel}.md`);
  const fieldCaptureShell = path.join(args.outputDir, `manual-e2e-field-capture-${args.dateLabel}.sh`);
  const operatorChecklist = path.join(args.outputDir, `manual-e2e-operator-checklist-${args.dateLabel}.md`);
  const artifactDir = `docs/prelaunch/manual-e2e-artifacts-${args.dateLabel}`;
  const launchReadinessFile = `${artifactDir}/manual-e2e-launch-readiness.json`;
  const finalEvidenceFile = `docs/prelaunch/manual-e2e-evidence-${args.dateLabel}.json`;

  const checklist = await collectManualE2eEvidence([
    '--operator-checklist', operatorChecklist,
    ...(args.operator ? ['--operator', args.operator] : []),
    ...(args.url ? ['--url', args.url] : []),
    ...(args.browser ? ['--browser', args.browser] : []),
  ]);
  const preflights = [
    summarizeFixture(fixtureFile, await readJson(fixtureFile)),
    summarizeApiReadiness(apiFile, await readJson(apiFile)),
    summarizeBrowserReadiness(browserFile, await readJson(browserFile)),
  ];
  const failed = preflights.filter(item => !item.ok);
  const ok = checklist.ok === true && failed.length === 0;
  const launchReadinessTemplate = readinessTemplate({
    operator: args.operator,
    url: args.url,
    browser: args.browser,
  });
  const pack = {
    ok,
    status: ok ? 'ready-for-human-run' : 'preflight-blocked',
    createdAt: new Date().toISOString(),
    reportFile: rel(reportFile),
    markdownFile: rel(markdownFile),
    fieldCaptureShell: rel(fieldCaptureShell),
    notLaunchEvidence: true,
    replacesManualEvidence: false,
    replacesManualSignoff: false,
    requiresManualEvidence: true,
    operator: args.operator || null,
    url: args.url || null,
    browser: args.browser || null,
    operatorChecklist: rel(operatorChecklist),
    operatorChecklistResult: checklist.operatorChecklistResult ? {
      file: rel(checklist.operatorChecklistResult.file),
      written: checklist.operatorChecklistResult.written === true,
      preserved: checklist.operatorChecklistResult.preserved === true,
    } : null,
    artifactManifest: checklist.artifactManifest ? {
      ok: checklist.artifactManifest.ok === true,
      file: rel(checklist.artifactManifest.file),
      requiredCases: checklist.artifactManifest.requiredCases,
      requiredExtensions: checklist.artifactManifest.requiredExtensions,
      errors: checklist.artifactManifest.errors || [],
    } : null,
    requiredHappyPaths: checklist.requiredHappyPaths || REQUIRED_HAPPY_PATHS,
    artifactDir,
    launchReadinessFile,
    finalEvidenceFile,
    preflights,
    preflightSummary: {
      total: preflights.length,
      passed: preflights.filter(item => item.ok).length,
      failed: failed.length,
      failedIds: failed.map(item => item.id),
    },
    launchReadinessTemplate,
    commands: {
      preflight: [
        'npm run prelaunch:manual-e2e-fixtures -- \\',
        '  --db-file server/data/db.json \\',
        `  --report docs/prelaunch/manual-e2e-fixtures-${args.dateLabel}.json \\`,
        '  --json',
        '',
        'npm run prelaunch:manual-e2e-api-readiness -- \\',
        `  --report docs/prelaunch/manual-e2e-api-readiness-${args.dateLabel}.json \\`,
        '  --json',
        '',
        'npm run prelaunch:manual-e2e-readiness -- \\',
        `  --url ${args.url || 'https://qwish.example.com'} \\`,
        '  --browser "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \\',
        `  --screenshot-dir docs/prelaunch/manual-e2e-readiness-artifacts-${args.dateLabel} \\`,
        `  --report docs/prelaunch/manual-e2e-readiness-${args.dateLabel}.json \\`,
        '  --json',
      ],
      formalEvidence: [
        'npm run prelaunch:manual-e2e-artifact-pack -- \\',
        `  --operator "${args.operator || 'NG'}" \\`,
        `  --url ${args.url || 'https://qwish.example.com'} \\`,
        `  --browser "${args.browser || 'Chrome / MacBook Air'}" \\`,
        `  --artifact-dir ${artifactDir} \\`,
        '  --output-dir docs/prelaunch \\',
        '  --json',
        '',
        'npm run prelaunch:manual-e2e-candidate-artifacts -- \\',
        `  --url ${args.url || 'https://qwish.example.com'} \\`,
        '  --timeout-ms 60000 \\',
        `  --artifact-dir ${artifactDir} \\`,
        `  --report docs/prelaunch/manual-e2e-candidate-artifacts-${args.dateLabel}.json \\`,
        '  --json',
        '',
        'npm run prelaunch:manual-e2e-readiness-template -- \\',
        `  --operator "${args.operator || 'NG'}" \\`,
        `  --url ${args.url || 'https://qwish.example.com'} \\`,
        `  --browser "${args.browser || 'Chrome / MacBook Air'}" \\`,
        `  --artifact-dir ${artifactDir} \\`,
        '  --json',
        '',
        'npm run prelaunch:manual-e2e-review-board -- \\',
        `  --operator "${args.operator || 'NG'}" \\`,
        `  --url ${args.url || 'https://qwish.example.com'} \\`,
        `  --browser "${args.browser || 'Chrome / MacBook Air'}" \\`,
        `  --artifact-dir ${artifactDir} \\`,
        `  --candidate-dir docs/prelaunch/manual-e2e-candidate-artifacts-${args.dateLabel} \\`,
        '  --output-dir docs/prelaunch \\',
        '  --json',
        '',
        'npm run prelaunch:manual-e2e-evidence -- \\',
        `  --operator "${args.operator || 'NG'}" \\`,
        `  --url ${args.url || 'https://qwish.example.com'} \\`,
        `  --browser "${args.browser || 'Chrome / MacBook Air'}" \\`,
        `  --operator-checklist ${rel(operatorChecklist)} \\`,
        '  --all-pass \\',
        '  --animation-reviewed \\',
        '  --rewards-reviewed \\',
        '  --feel-reviewed \\',
        `  --artifact-dir ${artifactDir} \\`,
        '  --require-artifacts \\',
        `  --notes "artifacts: ${artifactDir}/; launch readiness: manual-e2e-launch-readiness.json" \\`,
        `  --report ${finalEvidenceFile} \\`,
        '  --json',
      ],
      launchGate: [
        'npm run launch:gate -- \\',
        `  --manual-e2e-evidence ${finalEvidenceFile} \\`,
        '  --json',
      ],
    },
    errors: [
      ...(checklist.errors || []),
      ...failed.flatMap(item => item.errors.map(error => `${item.id}: ${error}`)),
    ],
  };
  await writeFile(reportFile, `${JSON.stringify(pack, null, 2)}\n`);
  await writeFile(markdownFile, renderMarkdown(pack));
  await writeFile(fieldCaptureShell, renderFieldCaptureShell(args, pack));
  await chmod(fieldCaptureShell, 0o755);
  return pack;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const result = await prepareManualE2eRunPack();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(`[${result.status.toUpperCase()}] manual E2E run pack: ${result.preflightSummary.passed}/${result.preflightSummary.total} preflights passed`);
      console.log(`[OK] run pack: ${result.markdownFile}`);
      console.log(`[OK] operator checklist: ${result.operatorChecklist}`);
    }
    if (!result.ok) process.exitCode = 1;
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[manual-e2e-run-pack] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
