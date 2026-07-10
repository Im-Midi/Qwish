#!/usr/bin/env node
import { constants as fsConstants } from 'node:fs';
import { access, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectIosStoreKitEvidence } from './collect-ios-storekit-evidence.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PRELAUNCH_DIR = path.join(ROOT, 'docs/prelaunch');
const PRODUCT_CATALOG = path.join(ROOT, 'ios-native/StoreKit/QwishStoreKitProductCatalog.json');
const LOCAL_STOREKIT = path.join(ROOT, 'ios-native/StoreKit/QwishLaunchLocalStoreKit.json');
const DEFAULT_REVIEW_DIR = 'docs/prelaunch/ios-storekit-review-YYYY-MM-DD';
const REVIEW_EXTENSIONS = ['.json', '.png', '.jpg', '.jpeg', '.mp4', '.mov'];

function usage() {
  return `Usage: node scripts/diagnose-ios-storekit-blocker.mjs [options]

Collects diagnostics for the iOS StoreKit blocker. This command does not
satisfy ios:gate by itself; it helps the operator prepare App Store Connect or
local StoreKit products and the required sandbox/TestFlight review files before
rerunning ios:storekit-evidence.

Options:
  --review-dir <dir>               StoreKit sandbox review directory
  --storekit-evidence <file>       latest StoreKit evidence, default latest docs/prelaunch/ios-storekit-evidence-*.json
  --device <text>                  simulator/device/TestFlight note used by readiness diagnostics
  --backend-url <url>              backend URL to use for diagnostic source aggregation
  --report <file>                  write JSON diagnostics
  --json                           print JSON
  --help                           show this help

Example:
  npm run ios:storekit-diagnostics -- \\
    --review-dir docs/prelaunch/ios-storekit-review-2026-06-05 \\
    --storekit-evidence docs/prelaunch/ios-storekit-evidence-2026-06-05.json \\
    --report docs/prelaunch/ios-storekit-diagnostics-2026-06-05.json \\
    --json
`;
}

function parseArgs(argv) {
  const args = {
    reviewDir: DEFAULT_REVIEW_DIR,
    storekitEvidence: '',
    device: 'diagnostic sandbox',
    backendUrl: process.env.PET_PARADISE_IOS_BACKEND_URL || 'https://qwish.example.com',
    report: '',
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--review-dir') args.reviewDir = argv[++i];
    else if (arg === '--storekit-evidence') args.storekitEvidence = argv[++i];
    else if (arg === '--device') args.device = argv[++i];
    else if (arg === '--backend-url') args.backendUrl = argv[++i];
    else if (arg === '--report') args.report = argv[++i];
    else if (arg === '--json') args.json = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  for (const key of ['reviewDir', 'storekitEvidence', 'device', 'backendUrl', 'report']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  args.reviewDir = path.resolve(ROOT, args.reviewDir);
  if (args.storekitEvidence) args.storekitEvidence = path.resolve(ROOT, args.storekitEvidence);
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

async function collectReviewFiles(reviewDir, requiredReviewFiles) {
  const dirExists = await pathExists(reviewDir);
  const entries = dirExists ? await readdir(reviewDir) : [];
  const items = requiredReviewFiles.map(baseName => {
    const found = entries.find(name => {
      const ext = path.extname(name).toLowerCase();
      return REVIEW_EXTENSIONS.includes(ext) && path.basename(name, ext) === baseName;
    });
    return {
      baseName,
      expectedJson: path.join(reviewDir, `${baseName}.json`),
      file: found ? path.join(reviewDir, found) : null,
      exists: Boolean(found),
    };
  });
  return {
    directory: reviewDir,
    directoryExists: dirExists,
    required: requiredReviewFiles,
    missing: items.filter(item => !item.exists).map(item => item.baseName),
    items,
  };
}

function catalogComparison(productCatalog, localStoreKit) {
  const launchProducts = (productCatalog?.products || []).filter(product => product.requiredForLaunch);
  const localProducts = (localStoreKit?.products || []).filter(product => product.requiredForLaunch);
  const catalogIds = launchProducts.map(product => String(product.productId));
  const localIds = localProducts.map(product => String(product.productId));
  const missingInLocal = catalogIds.filter(id => !localIds.includes(id));
  const extraInLocal = localIds.filter(id => !catalogIds.includes(id));
  const typeMismatches = launchProducts
    .map(product => {
      const local = localProducts.find(item => item.productId === product.productId);
      if (!local) return null;
      const mismatches = [
        local.appleProductType === product.appleProductType ? '' : 'appleProductType',
        local.backendEndpoint === product.backendEndpoint ? '' : 'backendEndpoint',
        local.reviewFile === product.reviewFile ? '' : 'reviewFile',
        JSON.stringify(local.fulfillment || null) === JSON.stringify(product.fulfillment || null) ? '' : 'fulfillment',
      ].filter(Boolean);
      return mismatches.length ? { productId: product.productId, mismatches } : null;
    })
    .filter(Boolean);
  return {
    ok: productCatalog?.bundleIdentifier === 'com.qwish.petparadise'
      && localStoreKit?.bundleIdentifier === 'com.qwish.petparadise'
      && localStoreKit?.backendVerificationEndpoint === '/api/payment/callback/apple-iap'
      && catalogIds.length >= 6
      && missingInLocal.length === 0
      && extraInLocal.length === 0
      && typeMismatches.length === 0,
    catalogProductIds: catalogIds,
    localProductIds: localIds,
    missingInLocal,
    extraInLocal,
    typeMismatches,
    backendVerificationEndpoint: localStoreKit?.backendVerificationEndpoint || null,
  };
}

function recommendationLines({ comparison, reviews, source, evidence }) {
  const lines = [];
  if (!comparison.ok) {
    lines.push('Fix ios-native/StoreKit product catalog and local StoreKit manifest so launch Product IDs, backend endpoints, and review files match exactly.');
  }
  if (reviews.missing.length) {
    lines.push(`Create missing StoreKit review files in ${path.relative(ROOT, reviews.directory)}: ${reviews.missing.join(', ')}`);
  }
  if (source?.reviewValidation?.invalidReviewFiles?.length) {
    lines.push(`Replace invalid StoreKit review files: ${source.reviewValidation.invalidReviewFiles.map(item => `${item.baseName}: ${item.error}`).join('; ')}`);
  }
  if (source?.readiness?.ok === false) {
    lines.push(`Fix ${path.basename(source.readiness.file || 'ios-storekit-launch-readiness.json')}: ${source.readiness.errors.join('; ')}`);
  }
  if (source?.storeKit2 !== true || source?.source?.appleIapOrderCreation !== true || source?.source?.backendAppleIap !== true) {
    lines.push('Review native StoreKit source and backend Apple IAP verification source; diagnostic source aggregation found an incomplete path.');
  }
  if (evidence?.errors?.length) {
    lines.push(`Latest StoreKit evidence errors: ${evidence.errors.join('; ')}`);
  }
  lines.push('After sandbox/TestFlight materials are saved, rerun ios:storekit-evidence and then ios:gate.');
  return [...new Set(lines)];
}

export async function diagnoseIosStoreKitBlocker(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  const storekitEvidenceFile = args.storekitEvidence || await latestEvidence('ios-storekit-evidence-');
  const [productCatalog, localStoreKit, storekitEvidence] = await Promise.all([
    readJson(PRODUCT_CATALOG),
    readJson(LOCAL_STOREKIT),
    readJson(storekitEvidenceFile),
  ]);
  const requiredReviewFiles = productCatalog?.requiredReviewFiles?.length
    ? productCatalog.requiredReviewFiles
    : [
      'ios-storekit-product-fetch',
      'ios-storekit-membership-purchase',
      'ios-storekit-coin-pack-purchase',
      'ios-storekit-starshop-purchase',
      'ios-storekit-rename-card-purchase',
      'ios-storekit-restore-purchase',
      'ios-storekit-backend-verification',
    ];
  const [reviews, source] = await Promise.all([
    collectReviewFiles(args.reviewDir, requiredReviewFiles),
    collectIosStoreKitEvidence([
      '--operator', 'diagnostic',
      '--device', args.device,
      '--backend-url', args.backendUrl,
      '--review-dir', args.reviewDir,
      '--skip-smoke',
    ]),
  ]);
  const comparison = catalogComparison(productCatalog, localStoreKit);
  const invalidReviewFiles = (source.reviewFiles || [])
    .filter(item => item.present === true && item.ok !== true)
    .map(item => ({
      review: item.review,
      baseName: path.basename(item.file || '', path.extname(item.file || '')) || item.review,
      file: item.file || null,
      error: item.error || 'invalid review file',
    }));
  const validReviewFiles = (source.reviewFiles || []).filter(item => item.present === true && item.ok === true).length;
  const reviewValidation = {
    ok: reviews.missing.length === 0 && invalidReviewFiles.length === 0,
    valid: validReviewFiles,
    total: requiredReviewFiles.length,
    missing: reviews.missing,
    invalidReviewFiles,
  };
  const readiness = {
    ok: source.storeKitReadiness?.ok === true,
    file: source.storeKitReadiness?.file || path.join(args.reviewDir, 'ios-storekit-launch-readiness.json'),
    present: source.storeKitReadiness?.present === true,
    errors: source.storeKitReadiness?.errors || ['missing ios-storekit-launch-readiness.json'],
  };
  const readyForStoreKitEvidence = comparison.ok
    && source.storeKit2 === true
    && source.source?.appleIapOrderCreation === true
    && source.source?.backendAppleIap === true
    && source.source?.nativeStoreKitUi === true
    && source.source?.fulfillmentContract?.ok === true
    && reviewValidation.ok === true
    && readiness.ok === true;
  const recommendations = recommendationLines({
    comparison,
    reviews,
    source: {
      ...source,
      reviewValidation,
      readiness,
    },
    evidence: storekitEvidence,
  });
  const result = {
    ok: readyForStoreKitEvidence,
    status: readyForStoreKitEvidence ? 'pass' : 'blocked',
    checkedAt: new Date().toISOString(),
    productCatalog: {
      file: PRODUCT_CATALOG,
      exists: Boolean(productCatalog),
      bundleIdentifier: productCatalog?.bundleIdentifier || null,
      requiredReviewFiles,
    },
    localStoreKit: {
      file: LOCAL_STOREKIT,
      exists: Boolean(localStoreKit),
      bundleIdentifier: localStoreKit?.bundleIdentifier || null,
      backendVerificationEndpoint: localStoreKit?.backendVerificationEndpoint || null,
    },
    comparison,
    source: {
      storeKit2: source.storeKit2,
      appleIapOrderCreation: source.source?.appleIapOrderCreation === true,
      backendAppleIap: source.source?.backendAppleIap === true,
      nativeStoreKitUi: source.source?.nativeStoreKitUi === true,
      productCatalogOk: source.source?.productCatalog?.ok === true,
      localStoreKitConfigOk: source.source?.localStoreKitConfig?.ok === true,
      fulfillmentContractOk: source.source?.fulfillmentContract?.ok === true,
      fulfillmentContractErrors: source.source?.fulfillmentContract?.errors || [],
      missingProductIds: source.missingProductIds || [],
      errors: source.errors || [],
    },
    reviewValidation,
    readiness,
    reviews,
    storekitEvidence: storekitEvidenceFile || null,
    storekitEvidenceErrors: storekitEvidence?.errors || [],
    recommendations,
    nextCommand: [
      'npm run ios:storekit-evidence -- \\',
      '  --operator "NG" \\',
      `  --device "${args.device || 'iPhone simulator or TestFlight sandbox'}" \\`,
      `  --backend-url ${args.backendUrl || 'https://qwish.example.com'} \\`,
      `  --review-dir ${path.relative(ROOT, args.reviewDir).split(path.sep).join('/') || DEFAULT_REVIEW_DIR} \\`,
      '  --operator-checklist docs/prelaunch/ios-storekit-operator-checklist-YYYY-MM-DD.md \\',
      '  --report docs/prelaunch/ios-storekit-evidence-YYYY-MM-DD.json \\',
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
    const result = await diagnoseIosStoreKitBlocker();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else if (result.ok) {
      console.log(`[OK] iOS StoreKit diagnostics: ready to rerun StoreKit evidence from ${result.reviews.directory}`);
    } else {
      console.error(`[NO-GO] iOS StoreKit blocker remains: ${result.recommendations.join('; ')}`);
      if (result.report) console.error(`[OK] report: ${result.report}`);
    }
    if (!result.ok) process.exitCode = 1;
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[ios-storekit-diagnostics] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
