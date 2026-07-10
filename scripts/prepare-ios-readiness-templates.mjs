#!/usr/bin/env node
import { constants as fsConstants } from 'node:fs';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NATIVE_UI_SCREENS = ['login', 'home', 'warehouse', 'wild', 'gacha', 'gacha-single', 'gacha-ten', 'shop', 'shop-membership', 'shop-coins', 'shop-starshop', 'profile'];
const NATIVE_UI_IPAD_SCREENS = ['home', 'gacha', 'shop'];
const NATIVE_UI_CHECKS = [
  'nativeSwiftUiConfirmed',
  'noWebViewWrapperConfirmed',
  'safeAreaAndNavigationConfirmed',
  'loginSessionFlowConfirmed',
  'apiBackedDataConfirmed',
  'zodiacWildCaptureRuleVisible',
  'gachaProbabilityDisclosureVisible',
  'shopAppleIapDisclosureVisible',
  'minorPaymentLimitVisible',
  'shopGachaControlsVisible',
  'ipadRegularSidebarConfirmed',
  'screenshotsMatchNativeRun',
];
const NATIVE_UI_RUN_METADATA = [
  'nativeRunSessionId',
  'device',
  'baseUrl',
  'appBuild',
  'appCommit',
  'screenshotSet',
  'startedAt',
  'completedAt',
  'sameNativeRunConfirmed',
  'allScreenshotsFromSameRunConfirmed',
];
const NATIVE_UI_DEFECTS = [
  'webViewOrBrowserPreview',
  'croppedOrOverflowingLayout',
  'missingCommerceDisclosure',
  'missingZodiacRule',
  'brokenImages',
  'blurredWarehouseSprite',
  'thirdPartyPaymentEntry',
  'ipadPhoneScaledLayout',
  'deadNavigationOrBackStack',
];
const LAUNCH_PRODUCT_IDS = [
  'com.qwish.membership.v1',
  'com.qwish.membership.v2',
  'com.qwish.membership.v3',
  'com.qwish.coin_pack.100',
  'com.qwish.starshop.set.common',
  'com.qwish.item.rename_card',
];
const STOREKIT_REVIEW_FILES = {
  productFetch: 'ios-storekit-product-fetch',
  membershipPurchase: 'ios-storekit-membership-purchase',
  coinPackPurchase: 'ios-storekit-coin-pack-purchase',
  starShopPurchase: 'ios-storekit-starshop-purchase',
  renameCardPurchase: 'ios-storekit-rename-card-purchase',
  restorePurchase: 'ios-storekit-restore-purchase',
  backendVerification: 'ios-storekit-backend-verification',
};
const STOREKIT_CHECKS = [
  'appleIapOnlyConfirmed',
  'noThirdPartyPaymentEntry',
  'productFetchAllLaunchIdsConfirmed',
  'membershipV1V2V3Purchased',
  'coinPackDelivered',
  'starShopSetDelivered',
  'renameCardDelivered',
  'restorePurchaseConfirmed',
  'backendReceiptVerified',
  'appStorePriceSourceConfirmed',
  'minorPaymentLimitsVisible',
  'fulfillmentIdempotencyReviewed',
];
const STOREKIT_DEFECTS = [
  'thirdPartyPaymentEntry',
  'walletOrTestPaymentEntry',
  'missingMembershipTierPurchase',
  'missingRestoreEvidence',
  'receiptNotVerified',
  'fulfillmentMismatch',
  'duplicateFulfillment',
  'priceSourceMismatch',
  'missingMinorPaymentDisclosure',
];
const STOREKIT_RUN_METADATA = [
  'storekitRunSessionId',
  'device',
  'backendUrl',
  'reviewDir',
  'sandboxAccount',
  'storekitEnvironment',
  'appBuild',
  'appCommit',
  'backendRunId',
  'startedAt',
  'completedAt',
  'sameStoreKitRunConfirmed',
  'allTransactionsFromSameAccount',
];
const ANIMATION_REVIEWS = ['movement', 'capture', 'battle', 'gacha'];
const ANIMATION_CHECKS = [
  'nativeRendererConfirmed',
  'zeroGifRuntimeConfirmed',
  'spriteSheetTextureAtlasConfirmed',
  'movementFrameClarityConfirmed',
  'captureTimingReadable',
  'battleLayeringReadable',
  'gachaRevealReadable',
  'controlsRemainVisible',
  'reviewFilesMatchNativeRun',
];
const ANIMATION_DEFECTS = [
  'blurOrOverscaledSprite',
  'blackLineArtifacts',
  'retainedGhosting',
  'frameJitter',
  'gifFallback',
  'webPreviewArtifact',
];
const ANIMATION_CAPTURE_METADATA = [
  'nativeRunSessionId',
  'device',
  'renderer',
  'reviewDir',
  'appBuild',
  'appCommit',
  'screenScale',
  'captureSource',
  'startedAt',
  'completedAt',
  'sameNativeRunConfirmed',
  'reducedMotionFallbackReviewed',
];
const APP_STORE_SUBMISSION_METADATA = [
  'submissionRunSessionId',
  'backendUrl',
  'appBuild',
  'appCommit',
  'screenshotSet',
  'privacyLabelsVersion',
  'reviewNotesVersion',
  'startedAt',
  'completedAt',
  'appStoreConnectDraftConfirmed',
  'screenshotsFromSameBuildConfirmed',
  'reviewNotesMatchBackendConfirmed',
  'privacyLabelsReviewedForThisSubmission',
];

function usage() {
  return `Usage: node scripts/prepare-ios-readiness-templates.mjs [options]

Writes fail-closed iOS readiness JSON templates for the remaining native
launch blockers. These files are fillable operator templates only; they do not
satisfy ios:gate until a human changes ok/checks/defects after a real native run.

Options:
  --operator <name>              operator placeholder, default $PET_PARADISE_IOS_OPERATOR
  --device <text>                iPhone simulator/device/TestFlight note
  --backend-url <url>            backend URL, default $PET_PARADISE_IOS_BACKEND_URL
  --renderer <text>              animation renderer, default "SwiftUI Canvas"
  --output-dir <dir>             output directory, default docs/prelaunch
  --date-label <YYYY-MM-DD>      filename label, default Asia/Shanghai today
  --force                        overwrite existing template/readiness files
  --json                         print JSON
  --help                         show this help

Example:
  npm run ios:readiness-templates -- \\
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
    force: false,
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--operator') args.operator = argv[++i];
    else if (arg === '--device') args.device = argv[++i];
    else if (arg === '--backend-url') args.backendUrl = argv[++i];
    else if (arg === '--renderer') args.renderer = argv[++i];
    else if (arg === '--output-dir') args.outputDir = argv[++i];
    else if (arg === '--date-label') args.dateLabel = argv[++i];
    else if (arg === '--force') args.force = true;
    else if (arg === '--json') args.json = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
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

function emptyScreenReviews(screens) {
  return Object.fromEntries(screens.map(screen => [screen, {
    reviewed: false,
    screenshotSha256: '<sha256 of the reviewed PNG>',
    operatorNote: '',
  }]));
}

function emptyAnimationFileReviews(reviews) {
  return Object.fromEntries(reviews.map(review => [review, {
    reviewed: false,
    sha256: '<sha256 of the reviewed media>',
    operatorNote: '',
  }]));
}

function emptyStoreKitFileReviews(files) {
  return Object.fromEntries(Object.keys(files).map(key => [key, {
    reviewed: false,
    sha256: '<sha256 of the reviewed StoreKit file>',
    operatorNote: '',
  }]));
}

function emptyScreenshotReviews() {
  return Object.fromEntries([1, 2, 3, 4, 5].map(index => [String(index), {
    reviewed: false,
    sha256: `<sha256 of qwish-screenshot-${index}.png>`,
    operatorNote: '',
  }]));
}

function emptyIpadScreenshotReviews() {
  return Object.fromEntries([1, 2, 3, 4, 5].map(index => [String(index), {
    reviewed: false,
    sha256: `<sha256 of qwish-ipad-screenshot-${index}.png>`,
    operatorNote: '',
  }]));
}

function templateMeta(args, kind) {
  return {
    ok: false,
    template: true,
    notLaunchEvidence: true,
    kind,
    reviewer: args.operator || '<operator>',
    reviewedAt: null,
    instructions: [
      'Fill this file only after a real native iOS run.',
      'Set ok=true only after every check is true, every defect is false, and required screenshots/review files exist.',
      'This template is intentionally fail-closed and does not satisfy ios:gate.',
    ],
  };
}

export function nativeUiTemplate(args) {
  const date = args.dateLabel || '<YYYY-MM-DD>';
  const screenshotSet = args.nativeUiScreenshotSet || `docs/prelaunch/ios-native-ui-screenshots-${date}`;
  return {
    ...templateMeta(args, 'ios-native-ui-launch-readiness'),
    device: args.device || '<iPhone simulator/device>',
    baseUrl: args.backendUrl || '<backend URL>',
    requiredNativeRunMetadata: NATIVE_UI_RUN_METADATA,
    nativeRun: {
      nativeRunSessionId: '<stable id for this native UI screenshot run>',
      device: args.device || '<iPhone simulator/device>',
      baseUrl: args.backendUrl || '<backend URL>',
      appBuild: '<bundle version/build>',
      appCommit: '<git commit hash of reviewed native build>',
      screenshotSet,
      startedAt: null,
      completedAt: null,
      sameNativeRunConfirmed: false,
      allScreenshotsFromSameRunConfirmed: false,
    },
    screenshots: Object.fromEntries(NATIVE_UI_SCREENS.map(screen => [screen, `ios-native-ui-${screen}.png`])),
    ipadScreenshots: Object.fromEntries(NATIVE_UI_IPAD_SCREENS.map(screen => [screen, `ios-native-ui-ipad-${screen}.png`])),
    checks: falseChecks(NATIVE_UI_CHECKS),
    defects: unknownDefects(NATIVE_UI_DEFECTS),
    screenReviews: emptyScreenReviews(NATIVE_UI_SCREENS),
    ipadScreenReviews: emptyScreenReviews(NATIVE_UI_IPAD_SCREENS),
  };
}

function storeKitTemplate(args, storeKitDir = '') {
  return {
    ...templateMeta(args, 'ios-storekit-launch-readiness'),
    device: args.device || '<iPhone simulator/device/TestFlight sandbox>',
    backendUrl: args.backendUrl || '<backend URL>',
    productIds: LAUNCH_PRODUCT_IDS,
    requiredRunMetadata: STOREKIT_RUN_METADATA,
    storekitRun: {
      storekitRunSessionId: '<stable id for this StoreKit sandbox/TestFlight run>',
      device: args.device || '<iPhone simulator/device/TestFlight sandbox>',
      backendUrl: args.backendUrl || '<backend URL>',
      reviewDir: storeKitDir ? rel(storeKitDir) : `docs/prelaunch/ios-storekit-review-${args.dateLabel}`,
      sandboxAccount: '<sandbox Apple ID or reviewer account label>',
      storekitEnvironment: '<local-storekit | sandbox | testflight-sandbox>',
      appBuild: '<bundle version/build>',
      appCommit: '<git commit hash of reviewed native build>',
      backendRunId: '<backend deployment/run/log id>',
      startedAt: null,
      completedAt: null,
      sameStoreKitRunConfirmed: false,
      allTransactionsFromSameAccount: false,
    },
    reviewedFiles: STOREKIT_REVIEW_FILES,
    fileReviews: emptyStoreKitFileReviews(STOREKIT_REVIEW_FILES),
    checks: falseChecks(STOREKIT_CHECKS),
    defects: unknownDefects(STOREKIT_DEFECTS),
  };
}

function animationTemplate(args, animationDir) {
  return {
    ...templateMeta(args, 'ios-animation-visual-quality'),
    device: args.device || '<iPhone simulator/device>',
    renderer: args.renderer || 'SwiftUI Canvas',
    requiredCaptureMetadata: ANIMATION_CAPTURE_METADATA,
    capture: {
      nativeRunSessionId: '<stable id from this simulator/device recording run>',
      device: args.device || '<iPhone simulator/device>',
      renderer: args.renderer || 'SwiftUI Canvas',
      reviewDir: animationDir ? rel(animationDir) : `docs/prelaunch/ios-animation-review-${args.dateLabel}`,
      appBuild: '<bundle version/build>',
      appCommit: '<git commit hash of reviewed native build>',
      screenScale: null,
      captureSource: args.device ? `Xcode native capture on ${args.device}` : '<Xcode simulator | Xcode device | TestFlight device>',
      startedAt: null,
      completedAt: null,
      sameNativeRunConfirmed: false,
      reducedMotionFallbackReviewed: false,
    },
    reviewedFiles: Object.fromEntries(ANIMATION_REVIEWS.map(review => [review, `ios-animation-${review}`])),
    fileReviews: emptyAnimationFileReviews(ANIMATION_REVIEWS),
    checks: falseChecks(ANIMATION_CHECKS),
    defects: unknownDefects(ANIMATION_DEFECTS),
  };
}

function appStoreSubmissionTemplate(args) {
  const date = args.dateLabel || '<YYYY-MM-DD>';
  return {
    ...templateMeta(args, 'ios-app-store-submission-readiness'),
    backendUrl: args.backendUrl || '<final public HTTPS reviewer backend URL>',
    requiredSubmissionMetadata: APP_STORE_SUBMISSION_METADATA,
    submissionRun: {
      submissionRunSessionId: '<stable id for this App Store submission review run>',
      backendUrl: args.backendUrl || '<final public HTTPS reviewer backend URL>',
      appBuild: '<bundle version/build>',
      appCommit: '<git commit hash of submitted native build>',
      screenshotSet: `docs/prelaunch/ios-app-store-screenshots-${date}`,
      privacyLabelsVersion: 2,
      reviewNotesVersion: '<App Store Connect draft/review notes version>',
      startedAt: null,
      completedAt: null,
      appStoreConnectDraftConfirmed: false,
      screenshotsFromSameBuildConfirmed: false,
      reviewNotesMatchBackendConfirmed: false,
      privacyLabelsReviewedForThisSubmission: false,
    },
    screenshotReviews: emptyScreenshotReviews(),
    ipadScreenshotReviews: emptyIpadScreenshotReviews(),
  };
}

async function writeTemplate(file, payload, force) {
  await mkdir(path.dirname(file), { recursive: true });
  if ((await exists(file)) && !force) {
    return {
      file: rel(file),
      written: false,
      preserved: true,
      reason: 'exists; pass --force to overwrite',
      template: true,
    };
  }
  await writeFile(file, `${JSON.stringify(payload, null, 2)}\n`);
  return {
    file: rel(file),
    written: true,
    preserved: false,
    template: true,
  };
}

export async function prepareIosReadinessTemplates(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  const date = args.dateLabel;
  const nativeUiDir = path.join(args.outputDir, `ios-native-ui-screenshots-${date}`);
  const storeKitDir = path.join(args.outputDir, `ios-storekit-review-${date}`);
  const animationDir = path.join(args.outputDir, `ios-animation-review-${date}`);
  const appStoreDir = path.join(args.outputDir, `ios-app-store-review-${date}`);
  const outputs = [
    await writeTemplate(path.join(nativeUiDir, 'ios-native-ui-launch-readiness.json'), nativeUiTemplate(args), args.force),
    await writeTemplate(path.join(storeKitDir, 'ios-storekit-launch-readiness.json'), storeKitTemplate(args, storeKitDir), args.force),
    await writeTemplate(path.join(animationDir, 'ios-animation-visual-quality.json'), animationTemplate(args, animationDir), args.force),
    await writeTemplate(path.join(appStoreDir, 'ios-app-store-submission-readiness.json'), appStoreSubmissionTemplate(args), args.force),
  ];

  return {
    ok: true,
    status: 'templates-ready',
    createdAt: new Date().toISOString(),
    notLaunchEvidence: true,
    replacesIosGateEvidence: false,
    failClosed: true,
    force: args.force,
    operator: args.operator || null,
    device: args.device || null,
    backendUrl: args.backendUrl || null,
    renderer: args.renderer,
    outputDir: rel(args.outputDir),
    outputs,
    nextCommands: [
      'npm run ios:native-ui-evidence -- --operator "<operator>" --device "<device>" --base-url "<backend URL>" --screenshots-dir docs/prelaunch/ios-native-ui-screenshots-YYYY-MM-DD --operator-checklist docs/prelaunch/ios-native-ui-operator-checklist-YYYY-MM-DD.md --report docs/prelaunch/ios-native-ui-evidence-YYYY-MM-DD.json --json',
      'npm run ios:storekit-evidence -- --operator "<operator>" --device "<device>" --backend-url "<backend URL>" --review-dir docs/prelaunch/ios-storekit-review-YYYY-MM-DD --operator-checklist docs/prelaunch/ios-storekit-operator-checklist-YYYY-MM-DD.md --report docs/prelaunch/ios-storekit-evidence-YYYY-MM-DD.json --json',
      'npm run ios:animation-evidence -- --operator "<operator>" --device "<device>" --renderer "SwiftUI Canvas" --review-dir docs/prelaunch/ios-animation-review-YYYY-MM-DD --operator-checklist docs/prelaunch/ios-animation-operator-checklist-YYYY-MM-DD.md --report docs/prelaunch/ios-animation-evidence-YYYY-MM-DD.json --json',
      'npm run ios:app-store-evidence -- --operator "<operator>" --backend-url "<final HTTPS backend>" --test-account "<reviewer account note>" --iap-notes "<StoreKit sandbox notes>" --submission-readiness docs/prelaunch/ios-app-store-review-YYYY-MM-DD/ios-app-store-submission-readiness.json --screenshot-dir docs/prelaunch/ios-app-store-screenshots-YYYY-MM-DD --operator-checklist docs/prelaunch/ios-app-store-operator-checklist-YYYY-MM-DD.md --report docs/prelaunch/ios-app-store-evidence-YYYY-MM-DD.json --json',
    ],
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const result = await prepareIosReadinessTemplates();
    if (result.help) {
      console.log(result.help);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      const written = result.outputs.filter(item => item.written).length;
      const preserved = result.outputs.filter(item => item.preserved).length;
      console.log(`[${result.status.toUpperCase()}] wrote ${written}, preserved ${preserved} iOS readiness templates`);
    }
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[ios-readiness-templates] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
