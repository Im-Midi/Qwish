#!/usr/bin/env node
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateCandidateArtifacts } from './prelaunch-browser-smoke.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_MANIFEST = path.join(ROOT, 'docs/E2E_ARTIFACT_MANIFEST.json');

function shanghaiDateLabel() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function usage() {
  return `Usage: node scripts/validate-manual-e2e-candidate-artifacts.mjs [options]

Validates browser-CDP manual E2E candidate PNG artifacts without launching a
browser. This is a preflight only: it never replaces the human Happy Path run,
manual-e2e-launch-readiness.json, or final manual-e2e-evidence.

Options:
  --artifact-dir <dir>     candidate artifact directory, default docs/prelaunch/manual-e2e-candidate-artifacts-YYYY-MM-DD
  --manifest <file>        artifact manifest, default docs/E2E_ARTIFACT_MANIFEST.json
  --operator <name>        operator name
  --report <file>          JSON report path, default docs/prelaunch/manual-e2e-candidate-artifacts-validation-YYYY-MM-DD.json
  --json                   print JSON
  --help                   show this help

Example:
  npm run prelaunch:manual-e2e-candidate-validate -- \\
    --artifact-dir docs/prelaunch/manual-e2e-candidate-artifacts-2026-06-05-local \\
    --report docs/prelaunch/manual-e2e-candidate-artifacts-validation-2026-06-05-local.json \\
    --json`;
}

function parseArgs(argv) {
  const dateLabel = shanghaiDateLabel();
  const args = {
    artifactDir: `docs/prelaunch/manual-e2e-candidate-artifacts-${dateLabel}`,
    manifest: DEFAULT_MANIFEST,
    operator: '',
    report: `docs/prelaunch/manual-e2e-candidate-artifacts-validation-${dateLabel}.json`,
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--artifact-dir') args.artifactDir = argv[++i];
    else if (arg === '--manifest') args.manifest = argv[++i];
    else if (arg === '--operator') args.operator = argv[++i];
    else if (arg === '--report') args.report = argv[++i];
    else if (arg === '--json') args.json = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else throw new Error(`unknown argument: ${arg}`);
  }
  for (const key of ['artifactDir', 'manifest', 'operator', 'report']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  args.artifactDir = path.resolve(ROOT, args.artifactDir);
  args.manifest = path.resolve(ROOT, args.manifest);
  args.report = path.resolve(ROOT, args.report);
  return args;
}

function rel(file) {
  return file ? path.relative(ROOT, file).split(path.sep).join('/') : null;
}

async function readManifest(file) {
  const payload = JSON.parse(await readFile(file, 'utf8'));
  const cases = Array.isArray(payload.cases) ? payload.cases : [];
  const errors = [
    payload.version === 1 ? '' : 'artifact manifest version must be 1',
    cases.length === 15 ? '' : `artifact manifest must list 15 cases, found ${cases.length}`,
  ].filter(Boolean);
  return {
    ok: errors.length === 0,
    file,
    version: payload.version ?? null,
    requiredCases: cases.length,
    cases: cases.map(item => ({
      id: String(item.id || ''),
      title: String(item.title || ''),
      artifactBasename: String(item.artifactBasename || item.id || ''),
    })),
    errors,
  };
}

export async function validateManualE2eCandidateArtifacts(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  const manifest = await readManifest(args.manifest);
  const records = manifest.cases.map(item => ({
    id: item.id,
    title: item.title,
    artifact: path.join(args.artifactDir, `${item.artifactBasename || item.id}.png`),
  }));
  const validation = manifest.ok
    ? await validateCandidateArtifacts(records, 15)
    : {
        ok: false,
        requiredHappyPaths: 15,
        caseCount: records.length,
        checked: [],
        invalid: [],
        duplicateHashes: [],
        errors: manifest.errors,
      };
  const result = {
    ok: manifest.ok && validation.ok,
    createdAt: new Date().toISOString(),
    operator: args.operator || null,
    checklist: {
      items: [12],
      satisfiedByThisEvidence: false,
    },
    notLaunchEvidence: true,
    replacesManualEvidence: false,
    replacesManualSignoff: false,
    requiresHumanReadiness: true,
    artifactDir: rel(args.artifactDir),
    manifest: {
      ...manifest,
      file: rel(manifest.file),
    },
    validation: {
      ...validation,
      checked: validation.checked.map(item => ({
        ...item,
        artifact: rel(item.artifact),
      })),
      invalid: validation.invalid.map(item => ({
        ...item,
        artifact: rel(item.artifact),
      })),
    },
    nextCommand: [
      'npm run prelaunch:manual-e2e-evidence -- \\',
      '  --operator "<测试人>" \\',
      '  --url "<正式或预发 URL>" \\',
      '  --browser "<浏览器 / 设备>" \\',
      '  --all-pass \\',
      '  --animation-reviewed \\',
      '  --rewards-reviewed \\',
      '  --feel-reviewed \\',
      '  --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD \\',
      '  --require-artifacts \\',
      '  --report docs/prelaunch/manual-e2e-evidence-YYYY-MM-DD.json \\',
      '  --json',
    ],
    errors: [
      ...manifest.errors,
      ...validation.errors,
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
    const result = await validateManualE2eCandidateArtifacts();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    }
    if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else if (result.ok) {
      console.log(`[OK] manual E2E candidate artifact validation: ${result.validation.caseCount}/${result.validation.requiredHappyPaths}`);
    } else {
      console.error(`[NO-GO] manual E2E candidate artifact validation failed: ${result.errors.join('; ')}`);
    }
    if (!result.ok) process.exitCode = 1;
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[manual-e2e-candidate-validate] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
