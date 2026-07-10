#!/usr/bin/env node
import { constants as fsConstants } from 'node:fs';
import { access, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LAUNCH_READINESS_FILE = 'manual-e2e-launch-readiness.json';
const REQUIRED_READINESS_CHECKS = [
  'zodiacWildCaptureBlocked',
  'wildCaptureUsesUnifiedRules',
  'zeroGifRuntimeConfirmed',
  'webpSheetCssStepsConfirmed',
  'shopGachaMacBookAirFitConfirmed',
  'gachaUiQualityReviewed',
  'assetLinksRendered',
  'animationVisualQualityReviewed',
  'rewardQuotaMathReviewed',
];
const REQUIRED_READINESS_DEFECT_FLAGS = [
  'brokenImages',
  'oversizedShopOrGachaLayout',
  'gachaUiConfusing',
  'gifRuntimeDependency',
  'zodiacWildCaptureAllowed',
  'animationGhostingOrBlackLine',
  'rewardOrQuotaMismatch',
];
const REQUIRED_MANUAL_RUN_METADATA = [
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
const HAPPY_PATH_CASE_IDS = Array.from({ length: 15 }, (_, index) => `E2E-PP-HP-${String(index + 1).padStart(2, '0')}`);

function usage() {
  return `Usage: node scripts/prepare-manual-e2e-readiness-template.mjs [options]

Writes a fail-closed manual E2E launch readiness JSON template for checklist
#12. This file is operator guidance only; it does not satisfy launch:gate until
the human Happy Path run, all formal artifacts, and all readiness checks are complete.

Options:
  --operator <name>              operator placeholder, default $PET_PARADISE_E2E_OPERATOR
  --url <url>                    tested URL, default $PET_PARADISE_E2E_URL
  --browser <text>               browser/device, default $PET_PARADISE_E2E_BROWSER
  --artifact-dir <dir>           formal artifact dir, default docs/prelaunch/manual-e2e-artifacts-<date-label>
  --date-label <YYYY-MM-DD>      filename label, default Asia/Shanghai today
  --force                        overwrite an existing readiness JSON
  --json                         print JSON
  --help                         show this help

Example:
  npm run prelaunch:manual-e2e-readiness-template -- \\
    --operator "NG" \\
    --url https://qwish.example.com \\
    --browser "Chrome / MacBook Air" \\
    --date-label 2026-06-05 \\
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
    dateLabel: shanghaiDateLabel(),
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
    else if (arg === '--date-label') args.dateLabel = argv[++i];
    else if (arg === '--force') args.force = true;
    else if (arg === '--json') args.json = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }

  for (const key of ['operator', 'url', 'browser', 'artifactDir', 'dateLabel']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  if (!args.artifactDir) args.artifactDir = `docs/prelaunch/manual-e2e-artifacts-${args.dateLabel}`;
  args.artifactDir = path.resolve(ROOT, args.artifactDir);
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

function falseChecks(names) {
  return Object.fromEntries(names.map(name => [name, false]));
}

function unknownDefects(names) {
  return Object.fromEntries(names.map(name => [name, null]));
}

function emptyCaseReviews(caseIds) {
  return Object.fromEntries(caseIds.map(id => [id, {
    passed: false,
    artifactReviewed: false,
    artifactSha256: '<sha256 of the reviewed artifact>',
    operatorNote: '',
  }]));
}

export function readinessTemplate(args) {
  return {
    ok: false,
    template: true,
    notLaunchEvidence: true,
    replacesManualEvidence: false,
    reviewer: args.operator || '<operator>',
    url: args.url || '<production or staging URL>',
    browser: args.browser || '<browser / device>',
    reviewedAt: null,
    requiredManualRunMetadata: REQUIRED_MANUAL_RUN_METADATA,
    manualRun: {
      manualRunSessionId: '<stable id for this manual Happy Path run>',
      testedUrl: args.url || '<production or staging URL>',
      browser: args.browser || '<browser / device>',
      deviceProfile: '<MacBook Air 1440x800 or reviewed device>',
      appCommit: '<git commit hash of reviewed build>',
      accountPool: ['<QA account labels used in this run>'],
      startedAt: null,
      completedAt: null,
      allCasesFromSameRunConfirmed: false,
      allArtifactsFromSameRunConfirmed: false,
    },
    instructions: [
      'Fill this file only after a human has run all 15 Happy Paths from docs/E2E_TEST_PLAN.md.',
      'Use one manualRun.manualRunSessionId for the whole Happy Path run and bind it to the tested URL, browser/device, app commit, QA accounts, and formal artifacts.',
      'Set ok=true only after every required formal artifact exists, every check is true, and every defect is false.',
      'This template is intentionally fail-closed and does not satisfy launch:gate.',
    ],
    checks: falseChecks(REQUIRED_READINESS_CHECKS),
    defects: unknownDefects(REQUIRED_READINESS_DEFECT_FLAGS),
    caseReviews: emptyCaseReviews(HAPPY_PATH_CASE_IDS),
  };
}

export async function prepareManualE2eReadinessTemplate(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  const readinessFile = path.join(args.artifactDir, LAUNCH_READINESS_FILE);
  await mkdir(args.artifactDir, { recursive: true });

  let written = false;
  let preserved = false;
  let reason = null;
  if ((await exists(readinessFile)) && !args.force) {
    preserved = true;
    reason = 'exists; pass --force to overwrite';
  } else {
    await writeFile(readinessFile, `${JSON.stringify(readinessTemplate(args), null, 2)}\n`);
    written = true;
  }

  return {
    ok: true,
    status: 'template-ready',
    createdAt: new Date().toISOString(),
    notLaunchEvidence: true,
    replacesManualEvidence: false,
    failClosed: true,
    force: args.force,
    operator: args.operator || null,
    url: args.url || null,
    browser: args.browser || null,
    artifactDir: rel(args.artifactDir),
    readinessFile: rel(readinessFile),
    written,
    preserved,
    reason,
    nextCommand: 'npm run prelaunch:manual-e2e-evidence -- --operator "<operator>" --url "<URL>" --browser "<browser/device>" --all-pass --animation-reviewed --rewards-reviewed --feel-reviewed --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD --require-artifacts --notes "artifacts: docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD/; launch readiness: manual-e2e-launch-readiness.json" --report docs/prelaunch/manual-e2e-evidence-YYYY-MM-DD.json --json',
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const result = await prepareManualE2eReadinessTemplate();
    if (result.help) {
      console.log(result.help);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(`[${result.status.toUpperCase()}] ${result.written ? 'wrote' : 'preserved'} ${result.readinessFile}`);
    }
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[manual-e2e-readiness-template] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
