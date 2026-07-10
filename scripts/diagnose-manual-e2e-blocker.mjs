#!/usr/bin/env node
import { constants as fsConstants } from 'node:fs';
import { access, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectManualE2eEvidence } from './collect-manual-e2e-evidence.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PRELAUNCH_DIR = path.join(ROOT, 'docs/prelaunch');
const DEFAULT_ARTIFACT_DIR = 'docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD';

function usage() {
  return `Usage: node scripts/diagnose-manual-e2e-blocker.mjs [options]

Collects diagnostics for the manual Happy Path blocker. This command does not
satisfy launch:gate by itself; it helps the operator prepare final-domain human
artifacts and manual-e2e-launch-readiness.json before rerunning
prelaunch:manual-e2e-evidence.

Options:
  --artifact-dir <dir>             formal manual E2E artifact directory
  --manual-e2e-evidence <file>     latest manual E2E evidence, default latest docs/prelaunch/manual-e2e-evidence-*.json
  --url <url>                      final public URL used by the human run
  --browser <text>                 browser/device used by the human run
  --report <file>                  write JSON diagnostics
  --json                           print JSON
  --help                           show this help

Example:
  npm run prelaunch:manual-e2e-diagnostics -- \\
    --artifact-dir docs/prelaunch/manual-e2e-artifacts-2026-06-05 \\
    --manual-e2e-evidence docs/prelaunch/manual-e2e-evidence-2026-06-05.json \\
    --url https://qwish.example.com \\
    --browser "Chrome / MacBook Air" \\
    --report docs/prelaunch/manual-e2e-diagnostics-2026-06-05.json \\
    --json
`;
}

function parseArgs(argv) {
  const args = {
    artifactDir: '',
    manualE2eEvidence: '',
    url: process.env.PET_PARADISE_E2E_URL || '',
    browser: process.env.PET_PARADISE_E2E_BROWSER || '',
    report: '',
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--artifact-dir') args.artifactDir = argv[++i];
    else if (arg === '--manual-e2e-evidence') args.manualE2eEvidence = argv[++i];
    else if (arg === '--url') args.url = argv[++i];
    else if (arg === '--browser') args.browser = argv[++i];
    else if (arg === '--report') args.report = argv[++i];
    else if (arg === '--json') args.json = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  for (const key of ['artifactDir', 'manualE2eEvidence', 'url', 'browser', 'report']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  if (args.manualE2eEvidence) args.manualE2eEvidence = path.resolve(ROOT, args.manualE2eEvidence);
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

function artifactValidationSummary(source) {
  const artifacts = source.artifacts && typeof source.artifacts === 'object' ? source.artifacts : {};
  const items = Object.entries(artifacts).map(([id, item]) => ({
    id,
    file: item.file || null,
    exists: item.exists === true,
    valid: item.valid === true,
    mediaType: item.mediaType || null,
    sha256: item.sha256 || null,
    error: item.error || null,
  }));
  return {
    ok: source.artifactsSatisfied === true,
    valid: items.filter(item => item.valid === true).length,
    total: Number(source.requiredHappyPaths || 15),
    missing: source.missingArtifacts || [],
    invalid: source.invalidArtifacts || [],
    duplicateGroups: source.duplicateArtifacts || [],
    items,
  };
}

function recommendationLines({ source, evidence }) {
  const lines = [];
  if (source.publicUrl?.productionReady !== true) {
    lines.push('Rerun the manual Happy Path on the final public HTTPS production domain; temporary tunnels and private/local URLs remain rehearsal-only.');
  }
  if (source.artifactsSatisfied !== true) {
    lines.push('Create one valid formal PNG/JPEG/MP4/MOV artifact for each of the 15 Happy Path cases in the manual-e2e-artifacts directory, with no duplicate file content.');
  }
  if (source.launchReadiness?.ok !== true) {
    lines.push('Fill manual-e2e-launch-readiness.json after the human run, including manualRun metadata, readiness checks, defect flags, and artifact-bound caseReviews.');
  }
  if (evidence?.errors?.length) {
    lines.push(`Latest manual E2E evidence errors: ${evidence.errors.join('; ')}`);
  }
  lines.push('After the final-domain human run, formal artifacts, and readiness attestation are saved, rerun prelaunch:manual-e2e-evidence and then launch:gate.');
  return [...new Set(lines)];
}

export async function diagnoseManualE2eBlocker(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  const manualE2eEvidenceFile = args.manualE2eEvidence || await latestEvidence('manual-e2e-evidence-');
  const evidence = await readJson(manualE2eEvidenceFile);
  const artifactDir = path.resolve(ROOT, args.artifactDir || evidence?.artifactDir || DEFAULT_ARTIFACT_DIR);
  const url = args.url || evidence?.url || 'https://qwish.example.com';
  const browser = args.browser || evidence?.browser || 'Chrome / MacBook Air';
  const source = await collectManualE2eEvidence([
    '--operator', 'diagnostic',
    '--url', url,
    '--browser', browser,
    '--all-pass',
    '--animation-reviewed',
    '--rewards-reviewed',
    '--feel-reviewed',
    '--artifact-dir', artifactDir,
    '--require-artifacts',
  ]);
  const artifactValidation = artifactValidationSummary(source);
  const readiness = {
    ok: source.launchReadiness?.ok === true,
    file: source.launchReadiness?.file || path.join(artifactDir, 'manual-e2e-launch-readiness.json'),
    present: source.launchReadiness?.present === true,
    errors: source.launchReadiness?.errors || ['missing manual-e2e-launch-readiness.json'],
  };
  const readyForManualE2eEvidence = source.publicUrl?.productionReady === true
    && artifactValidation.ok === true
    && readiness.ok === true;
  const recommendations = recommendationLines({ source, evidence });
  const result = {
    ok: readyForManualE2eEvidence,
    status: readyForManualE2eEvidence ? 'pass' : 'blocked',
    checkedAt: new Date().toISOString(),
    manualE2eEvidence: manualE2eEvidenceFile || null,
    url,
    publicUrl: source.publicUrl || null,
    browser,
    artifactDir,
    requiredHappyPaths: Number(source.requiredHappyPaths || 15),
    cases: {
      passedAssumedForDiagnostics: Number(source.happyPathPassed || 0),
      failed: Number(source.happyPathFailed || 0),
      missing: Number(source.happyPathMissing || 0),
    },
    artifactManifest: {
      file: source.artifactManifest?.file || null,
      ok: source.artifactManifest?.ok === true,
      requiredCases: Number(source.artifactManifest?.requiredCases || 0),
      requiredExtensions: source.artifactManifest?.requiredExtensions || [],
      errors: source.artifactManifest?.errors || [],
    },
    artifactValidation,
    readiness,
    manualE2eEvidenceErrors: evidence?.errors || [],
    sourceErrors: source.errors || [],
    recommendations,
    nextCommand: [
      'npm run prelaunch:manual-e2e-evidence -- \\',
      '  --operator "NG" \\',
      `  --url ${url || 'https://qwish.example.com'} \\`,
      `  --browser "${browser || 'Chrome / MacBook Air'}" \\`,
      '  --all-pass \\',
      '  --animation-reviewed \\',
      '  --rewards-reviewed \\',
      '  --feel-reviewed \\',
      `  --artifact-dir ${path.relative(ROOT, artifactDir).split(path.sep).join('/') || DEFAULT_ARTIFACT_DIR} \\`,
      '  --require-artifacts \\',
      '  --operator-checklist docs/prelaunch/manual-e2e-operator-checklist-YYYY-MM-DD.md \\',
      '  --notes "final-domain human run; artifacts and launch readiness attached" \\',
      '  --report docs/prelaunch/manual-e2e-evidence-YYYY-MM-DD.json \\',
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
    const result = await diagnoseManualE2eBlocker();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else if (result.ok) {
      console.log(`[OK] manual E2E diagnostics: ready to rerun manual E2E evidence from ${result.artifactDir}`);
    } else {
      console.error(`[NO-GO] manual E2E blocker remains: ${result.recommendations.join('; ')}`);
      if (result.report) console.error(`[OK] report: ${result.report}`);
    }
    if (!result.ok) process.exitCode = 1;
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[manual-e2e-diagnostics] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
