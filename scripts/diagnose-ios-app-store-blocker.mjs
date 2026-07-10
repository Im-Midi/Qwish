#!/usr/bin/env node
import { constants as fsConstants } from 'node:fs';
import { access, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectIosAppStoreEvidence } from './collect-ios-app-store-evidence.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PRELAUNCH_DIR = path.join(ROOT, 'docs/prelaunch');
const DEFAULT_SCREENSHOT_DIR = 'docs/prelaunch/ios-app-store-screenshots-YYYY-MM-DD';
const DEFAULT_SUBMISSION_READINESS = 'docs/prelaunch/ios-app-store-review-YYYY-MM-DD/ios-app-store-submission-readiness.json';

function usage() {
  return `Usage: node scripts/diagnose-ios-app-store-blocker.mjs [options]

Collects diagnostics for the iOS App Store submission assets blocker. This
command does not satisfy ios:gate by itself; it helps the operator prepare final
reviewer backend notes, App Store screenshots, privacy labels, and same-run
submission readiness before rerunning ios:app-store-evidence.

Options:
  --screenshot-dir <dir>            App Store screenshot directory
  --submission-readiness <file>     ios-app-store-submission-readiness.json
  --app-store-evidence <file>       latest App Store evidence, default latest docs/prelaunch/ios-app-store-evidence-*.json
  --backend-url <url>               final reviewer backend URL for diagnostics
  --test-account <text>             App Review test account note for diagnostics
  --iap-notes <text>                StoreKit reviewer notes for diagnostics
  --report <file>                  write JSON diagnostics
  --json                           print JSON
  --help                           show this help

Example:
  npm run ios:app-store-diagnostics -- \\
    --screenshot-dir docs/prelaunch/ios-app-store-screenshots-2026-06-05 \\
    --submission-readiness docs/prelaunch/ios-app-store-review-2026-06-05/ios-app-store-submission-readiness.json \\
    --app-store-evidence docs/prelaunch/ios-app-store-evidence-2026-06-05.json \\
    --report docs/prelaunch/ios-app-store-diagnostics-2026-06-05.json \\
    --json
`;
}

function parseArgs(argv) {
  const args = {
    screenshotDir: DEFAULT_SCREENSHOT_DIR,
    submissionReadiness: DEFAULT_SUBMISSION_READINESS,
    appStoreEvidence: '',
    backendUrl: process.env.PET_PARADISE_IOS_BACKEND_URL || 'https://qwish.example.com',
    testAccount: 'diagnostic App Review test account note',
    iapNotes: 'diagnostic StoreKit sandbox reviewer notes',
    report: '',
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--screenshot-dir') args.screenshotDir = argv[++i];
    else if (arg === '--submission-readiness') args.submissionReadiness = argv[++i];
    else if (arg === '--app-store-evidence') args.appStoreEvidence = argv[++i];
    else if (arg === '--backend-url') args.backendUrl = argv[++i];
    else if (arg === '--test-account') args.testAccount = argv[++i];
    else if (arg === '--iap-notes') args.iapNotes = argv[++i];
    else if (arg === '--report') args.report = argv[++i];
    else if (arg === '--json') args.json = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  for (const key of ['screenshotDir', 'submissionReadiness', 'appStoreEvidence', 'backendUrl', 'testAccount', 'iapNotes', 'report']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  args.screenshotDir = path.resolve(ROOT, args.screenshotDir);
  args.submissionReadiness = path.resolve(ROOT, args.submissionReadiness);
  if (args.appStoreEvidence) args.appStoreEvidence = path.resolve(ROOT, args.appStoreEvidence);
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

function screenshotSummary(items = []) {
  const invalid = items
    .filter(item => item.ok !== true)
    .map(item => ({
      index: item.index,
      file: item.file || null,
      error: item.error || null,
      width: item.width || 0,
      height: item.height || 0,
    }));
  return {
    ok: items.length === 5 && invalid.length === 0,
    valid: items.filter(item => item.ok === true).length,
    total: 5,
    invalid,
    missing: items.filter(item => item.present === false).map(item => item.index),
  };
}

function recommendationLines({ source, evidence }) {
  const lines = [];
  if (source.nativeAssetCatalog !== true || source.icon1024 !== true || source.launchScreen !== true) {
    lines.push('Fix native App Store assets: 1024 icon, Launch Screen, and Xcode Assets.xcassets must all pass.');
  }
  if (source.screenshots !== true || source.ipadScreenshots !== true || source.screenshotContentUnique !== true) {
    lines.push('Replace App Store screenshots with five valid 1290x2796 iPhone PNGs and five valid 2064x2752 iPad PNGs from the reviewed native build, with unique content per slot.');
  }
  if (source.privacyLabels !== true) {
    lines.push('Complete privacy policy, terms, IOS_APP_PRIVACY_LABELS.json, and App Privacy Labels copy before App Store evidence.');
  }
  if (source.reviewNotes !== true) {
    lines.push('Update App Store Review Notes so the final public HTTPS backend, test account, and StoreKit reviewer notes match this submission.');
  }
  if (source.submissionReadiness !== true) {
    lines.push('Fill ios-app-store-submission-readiness.json after human App Store Connect review, including same-run backend, build, commit, timestamps, confirmations, and screenshot sha256 bindings.');
  }
  if (source.compliance?.reviewerBackend?.ok !== true) {
    lines.push('Use a final public HTTPS reviewer backend; localhost, example domains, and temporary tunnels remain rehearsal-only.');
  }
  if (evidence?.errors?.length) {
    lines.push(`Latest App Store evidence errors: ${evidence.errors.join('; ')}`);
  }
  lines.push('After final App Store materials are saved, rerun ios:app-store-evidence and then ios:gate.');
  return [...new Set(lines)];
}

export async function diagnoseIosAppStoreBlocker(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  const appStoreEvidenceFile = args.appStoreEvidence || await latestEvidence('ios-app-store-evidence-');
  const [appStoreEvidence, source] = await Promise.all([
    readJson(appStoreEvidenceFile),
    collectIosAppStoreEvidence([
      '--operator', 'diagnostic',
      '--backend-url', args.backendUrl,
      '--test-account', args.testAccount,
      '--iap-notes', args.iapNotes,
      '--submission-readiness', args.submissionReadiness,
      '--screenshot-dir', args.screenshotDir,
    ]),
  ]);
  const iphoneScreenshots = screenshotSummary(source.assets?.screenshots || []);
  const ipadScreenshots = screenshotSummary(source.assets?.ipadScreenshots || []);
  const readiness = {
    ok: source.compliance?.submissionReadiness?.ok === true,
    file: source.compliance?.submissionReadiness?.file || args.submissionReadiness,
    present: source.compliance?.submissionReadiness?.present === true,
    errors: source.compliance?.submissionReadiness?.errors || ['missing ios-app-store-submission-readiness.json'],
  };
  const readyForAppStoreEvidence = source.nativeAssetCatalog === true
    && source.icon1024 === true
    && source.launchScreen === true
    && source.screenshots === true
    && source.ipadScreenshots === true
    && source.screenshotContentUnique === true
    && source.privacyLabels === true
    && source.reviewNotes === true
    && source.submissionReadiness === true
    && source.accountDeletion === true
    && source.minorProtection === true;
  const recommendations = recommendationLines({ source, evidence: appStoreEvidence });
  const result = {
    ok: readyForAppStoreEvidence,
    status: readyForAppStoreEvidence ? 'pass' : 'blocked',
    checkedAt: new Date().toISOString(),
    screenshotDir: args.screenshotDir,
    screenshots: {
      iphone: iphoneScreenshots,
      ipad: ipadScreenshots,
      contentUnique: source.screenshotContentUnique === true,
      duplicates: source.assets?.screenshotContent?.duplicates || [],
    },
    assets: {
      icon1024: source.icon1024 === true,
      launchScreen: source.launchScreen === true,
      nativeAssetCatalog: source.nativeAssetCatalog === true,
      nativeAssetCatalogErrors: source.assets?.nativeAssetCatalog?.errors || [],
    },
    compliance: {
      privacyLabels: source.privacyLabels === true,
      reviewNotes: source.reviewNotes === true,
      reviewerBackend: source.compliance?.reviewerBackend || null,
      accountDeletion: source.accountDeletion === true,
      minorProtection: source.minorProtection === true,
    },
    readiness,
    appStoreEvidence: appStoreEvidenceFile || null,
    appStoreEvidenceErrors: appStoreEvidence?.errors || [],
    sourceErrors: source.errors || [],
    recommendations,
    nextCommand: [
      'npm run ios:app-store-evidence -- \\',
      '  --operator "NG" \\',
      `  --backend-url ${args.backendUrl || 'https://qwish.example.com'} \\`,
      '  --test-account "<review test account>" \\',
      '  --iap-notes "<StoreKit sandbox notes>" \\',
      `  --submission-readiness ${path.relative(ROOT, args.submissionReadiness).split(path.sep).join('/') || DEFAULT_SUBMISSION_READINESS} \\`,
      `  --screenshot-dir ${path.relative(ROOT, args.screenshotDir).split(path.sep).join('/') || DEFAULT_SCREENSHOT_DIR} \\`,
      '  --operator-checklist docs/prelaunch/ios-app-store-operator-checklist-YYYY-MM-DD.md \\',
      '  --report docs/prelaunch/ios-app-store-evidence-YYYY-MM-DD.json \\',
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
    const result = await diagnoseIosAppStoreBlocker();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else if (result.ok) {
      console.log(`[OK] iOS App Store diagnostics: ready to rerun App Store evidence from ${result.screenshotDir}`);
    } else {
      console.error(`[NO-GO] iOS App Store blocker remains: ${result.recommendations.join('; ')}`);
      if (result.report) console.error(`[OK] report: ${result.report}`);
    }
    if (!result.ok) process.exitCode = 1;
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[ios-app-store-diagnostics] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
