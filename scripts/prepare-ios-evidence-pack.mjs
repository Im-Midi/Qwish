#!/usr/bin/env node
import { access, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectIosLaunchGate } from './ios-launch-gate.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PRELAUNCH_DIR = path.join(ROOT, 'docs/prelaunch');
const SWIFTPM_SMOKE_PRODUCTS = [
  'QwishCoreSmoke',
  'QwishUISmoke',
  'QwishAppSmoke',
  'QwishAnimationSmoke',
];
const IOS_NATIVE_UI_SCREENS = ['login', 'home', 'warehouse', 'wild', 'gacha', 'gacha-single', 'gacha-ten', 'shop', 'shop-membership', 'shop-coins', 'shop-starshop', 'profile'];
const IOS_NATIVE_UI_READINESS_CHECKS = [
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
  'screenshotsMatchNativeRun',
];
const IOS_NATIVE_UI_DEFECT_FLAGS = [
  'webViewOrBrowserPreview',
  'croppedOrOverflowingLayout',
  'missingCommerceDisclosure',
  'missingZodiacRule',
  'brokenImages',
  'blurredWarehouseSprite',
  'thirdPartyPaymentEntry',
  'deadNavigationOrBackStack',
];
const IOS_STOREKIT_PRODUCT_IDS = [
  'com.qwish.membership.v1',
  'com.qwish.membership.v2',
  'com.qwish.membership.v3',
  'com.qwish.coin_pack.100',
  'com.qwish.starshop.set.common',
  'com.qwish.item.rename_card',
];
const IOS_STOREKIT_REVIEWS = [
  'productFetch',
  'membershipPurchase',
  'coinPackPurchase',
  'starShopPurchase',
  'renameCardPurchase',
  'restorePurchase',
  'backendVerification',
];
const IOS_STOREKIT_READINESS_CHECKS = [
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
const IOS_STOREKIT_DEFECT_FLAGS = [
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
const IOS_ANIMATION_REVIEWS = ['movement', 'capture', 'battle', 'gacha'];
const IOS_ANIMATION_QUALITY_CHECKS = [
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
const IOS_ANIMATION_DEFECT_FLAGS = [
  'blurOrOverscaledSprite',
  'blackLineArtifacts',
  'retainedGhosting',
  'frameJitter',
  'gifFallback',
  'webPreviewArtifact',
];

function trueMap(items) {
  return Object.fromEntries(items.map(item => [item, true]));
}

function falseMap(items) {
  return Object.fromEntries(items.map(item => [item, false]));
}

const EVIDENCE_TEMPLATES = {
  'ios-native-ui': {
    title: 'SwiftUI Native UI Evidence',
    file: 'docs/prelaunch/ios-native-ui-evidence-YYYY-MM-DD.json',
    command: [
      'npm run ios:native-ui-evidence -- \\',
      '  --operator "NG" \\',
      '  --device "iPhone simulator/device name" \\',
      '  --base-url https://qwish.example.com \\',
      '  --screenshots-dir docs/prelaunch/ios-native-ui-screenshots-YYYY-MM-DD \\',
      '  --operator-checklist docs/prelaunch/ios-native-ui-operator-checklist-YYYY-MM-DD.md \\',
      '  --report docs/prelaunch/ios-native-ui-evidence-YYYY-MM-DD.json \\',
      '  --json',
    ],
    notes: [
      'Only create this after an Xcode native app, not a WebView shell, has run on simulator or device.',
      'xcodebuild -version and xcodebuild -list must run through a full Xcode developer directory, not only Command Line Tools.',
      'Screens must be SwiftUI/UIKit screens with real API data flow for the listed core routes and the required gacha/shop segmented states.',
      'The readiness JSON must reject browser previews, cropped MacBook layouts, broken images, blurred warehouse sprites, and missing zodiac / commerce disclosure text.',
    ],
    json: {
      ok: true,
      noWebViewWrapper: true,
      xcodeProject: {
        ok: true,
        schemes: ['Qwish'],
      },
      screens: trueMap(IOS_NATIVE_UI_SCREENS),
      nativeUiReadiness: {
        ok: true,
        reviewer: 'NG',
        device: 'iPhone simulator/device name',
        baseUrl: 'https://qwish.example.com',
        reviewedAt: 'YYYY-MM-DDTHH:mm:ss.sssZ',
        file: 'docs/prelaunch/ios-native-ui-screenshots-YYYY-MM-DD/ios-native-ui-launch-readiness.json',
        screenshots: Object.fromEntries(IOS_NATIVE_UI_SCREENS.map(screen => [screen, `ios-native-ui-${screen}.png`])),
        checks: trueMap(IOS_NATIVE_UI_READINESS_CHECKS),
        defects: falseMap(IOS_NATIVE_UI_DEFECT_FLAGS),
      },
    },
  },
  'ios-storekit': {
    title: 'StoreKit 2 Sandbox Purchase Evidence',
    file: 'docs/prelaunch/ios-storekit-evidence-YYYY-MM-DD.json',
    command: [
      'npm run ios:storekit-evidence -- \\',
      '  --operator "NG" \\',
      '  --device "iPhone simulator/device/TestFlight sandbox" \\',
      '  --backend-url https://qwish.example.com \\',
      '  --review-dir docs/prelaunch/ios-storekit-review-YYYY-MM-DD \\',
      '  --operator-checklist docs/prelaunch/ios-storekit-operator-checklist-YYYY-MM-DD.md \\',
      '  --report docs/prelaunch/ios-storekit-evidence-YYYY-MM-DD.json \\',
      '  --json',
    ],
    notes: [
      'Only create this after StoreKit 2 product fetch, sandbox purchase, restore, and backend Apple IAP verification pass.',
      'The product IDs must match the native ADR and App Store Connect configuration.',
      'The product IDs must also match ios-native/StoreKit/QwishStoreKitProductCatalog.json and ios-native/StoreKit/QwishLaunchLocalStoreKit.json.',
      'Membership sandbox evidence must include all three launch tiers: v1, v2, and v3.',
      'The readiness JSON must confirm Apple-IAP-only payment, App Store price source, restore, backend signed JWS/appAccountToken verification, Notifications V2, idempotent fulfillment, and minor-payment disclosures.',
    ],
    json: {
      ok: true,
      storeKit2: true,
      sandboxPurchase: true,
      restorePurchase: true,
      backendVerified: true,
      productIds: IOS_STOREKIT_PRODUCT_IDS,
      reviewed: trueMap(IOS_STOREKIT_REVIEWS),
      source: {
        productCatalog: {
          ok: true,
        },
        localStoreKitConfig: {
          ok: true,
        },
      },
      storeKitReadiness: {
        ok: true,
        reviewer: 'NG',
        device: 'iPhone simulator/device/TestFlight sandbox',
        backendUrl: 'https://qwish.example.com',
        reviewedAt: 'YYYY-MM-DDTHH:mm:ss.sssZ',
        file: 'docs/prelaunch/ios-storekit-review-YYYY-MM-DD/ios-storekit-launch-readiness.json',
        productIds: IOS_STOREKIT_PRODUCT_IDS,
        reviewedFiles: {
          productFetch: 'ios-storekit-product-fetch',
          membershipPurchase: 'ios-storekit-membership-purchase',
          coinPackPurchase: 'ios-storekit-coin-pack-purchase',
          starShopPurchase: 'ios-storekit-starshop-purchase',
          renameCardPurchase: 'ios-storekit-rename-card-purchase',
          restorePurchase: 'ios-storekit-restore-purchase',
          backendVerification: 'ios-storekit-backend-verification',
        },
        fileReviews: {
          productFetch: {
            reviewed: true,
            sha256: '<sha256 of ios-storekit-product-fetch review file>',
            operatorNote: 'Product fetch material reviewed against StoreKit launch requirements.',
          },
          membershipPurchase: {
            reviewed: true,
            sha256: '<sha256 of ios-storekit-membership-purchase review file>',
            operatorNote: 'Membership purchase material reviewed against StoreKit launch requirements.',
          },
          coinPackPurchase: {
            reviewed: true,
            sha256: '<sha256 of ios-storekit-coin-pack-purchase review file>',
            operatorNote: 'Coin pack purchase material reviewed against StoreKit launch requirements.',
          },
          starShopPurchase: {
            reviewed: true,
            sha256: '<sha256 of ios-storekit-starshop-purchase review file>',
            operatorNote: 'Star shop purchase material reviewed against StoreKit launch requirements.',
          },
          renameCardPurchase: {
            reviewed: true,
            sha256: '<sha256 of ios-storekit-rename-card-purchase review file>',
            operatorNote: 'Rename card purchase material reviewed against StoreKit launch requirements.',
          },
          restorePurchase: {
            reviewed: true,
            sha256: '<sha256 of ios-storekit-restore-purchase review file>',
            operatorNote: 'Restore purchase material reviewed against StoreKit launch requirements.',
          },
          backendVerification: {
            reviewed: true,
            sha256: '<sha256 of ios-storekit-backend-verification review file>',
            operatorNote: 'Backend verification material reviewed against StoreKit launch requirements.',
          },
        },
        checks: trueMap(IOS_STOREKIT_READINESS_CHECKS),
        defects: falseMap(IOS_STOREKIT_DEFECT_FLAGS),
      },
    },
  },
  'ios-native-animation': {
    title: 'Native Sprite Sheet Animation Evidence',
    file: 'docs/prelaunch/ios-animation-evidence-YYYY-MM-DD.json',
    command: [
      'npm run ios:animation-evidence -- \\',
      '  --operator "NG" \\',
      '  --device "iPhone simulator/device name" \\',
      '  --renderer "SwiftUI Canvas" \\',
      '  --review-dir docs/prelaunch/ios-animation-review-YYYY-MM-DD \\',
      '  --operator-checklist docs/prelaunch/ios-animation-operator-checklist-YYYY-MM-DD.md \\',
      '  --report docs/prelaunch/ios-animation-evidence-YYYY-MM-DD.json \\',
      '  --json',
    ],
    notes: [
      'Only create this after movement, capture, battle, and gacha animation reviews pass on iOS.',
      'The review files must match ios-native/Animation/QwishAnimationReviewManifest.json.',
      'The iOS bundle must contain no GIF runtime assets.',
      'Use the native SwiftUI Canvas sprite-sheet path for launch review unless a later ADR explicitly switches to SpriteKit or Metal.',
      'The visual quality attestation must reject WebP/GIF ghosting, black-line artifacts, overscaled warehouse sprites, jitter, and web-preview artifacts.',
    ],
    json: {
      ok: true,
      renderer: 'SwiftUI Canvas',
      reviewManifest: {
        ok: true,
        renderer: 'SwiftUI Canvas',
        visualQualityAttestationFile: 'ios-animation-visual-quality.json',
      },
      spriteSheet: true,
      noGifInBundle: true,
      reviewed: trueMap(IOS_ANIMATION_REVIEWS),
      visualQuality: {
        ok: true,
        reviewer: 'NG',
        device: 'iPhone simulator/device name',
        file: 'docs/prelaunch/ios-animation-review-YYYY-MM-DD/ios-animation-visual-quality.json',
        renderer: 'SwiftUI Canvas',
        reviewedAt: 'YYYY-MM-DDTHH:mm:ss.sssZ',
        reviewedFiles: Object.fromEntries(IOS_ANIMATION_REVIEWS.map(review => [review, `ios-animation-${review}`])),
        fileReviews: Object.fromEntries(IOS_ANIMATION_REVIEWS.map(review => [review, {
          reviewed: true,
          sha256: `<sha256 of ios-animation-${review} media>`,
          operatorNote: `${review} native animation media reviewed for launch visual quality.`,
        }])),
        checks: trueMap(IOS_ANIMATION_QUALITY_CHECKS),
        defects: falseMap(IOS_ANIMATION_DEFECT_FLAGS),
      },
    },
  },
  'ios-app-store-assets': {
    title: 'App Store Asset And Compliance Evidence',
    file: 'docs/prelaunch/ios-app-store-evidence-YYYY-MM-DD.json',
    notes: [
      'Only create this after App Store assets, privacy labels, review notes, account deletion, minor protection text, and ios-app-store-submission-readiness.json are complete.',
      'Review notes must include a test account, backend URL, IAP sandbox notes, and core gameplay entry points.',
      'Submission readiness must bind the same final backend, native build, git commit, App Store Connect draft, privacy label version, and screenshot sha256 values.',
    ],
    json: {
      ok: true,
      icon1024: true,
      launchScreen: true,
      screenshots: true,
      privacyLabels: true,
      reviewNotes: true,
      submissionReadiness: true,
      accountDeletion: true,
      minorProtection: true,
    },
  },
};

function usage() {
  return `Usage: node scripts/prepare-ios-evidence-pack.mjs [options]

Runs ios:gate, writes the JSON report, and writes a Markdown iOS evidence pack
with every App Store blocker and the exact evidence shape required to unblock it.

Options:
  --native-ui-evidence <file>        SwiftUI screens + no-WebView evidence
  --storekit-evidence <file>         StoreKit 2 sandbox purchase evidence
  --animation-evidence <file>        native sprite-sheet animation evidence
  --app-store-evidence <file>        App Store assets/compliance evidence
  --swiftpm-smoke-evidence <file>    supporting SwiftPM smoke evidence, default latest docs/prelaunch/ios-swiftpm-smoke-*.json
  --output-dir <dir>                 output directory, default docs/prelaunch
  --date-label <YYYY-MM-DD>          filename label, default Asia/Shanghai today
  --json                             print JSON
  --help                             show this help

Example:
  npm run ios:evidence-pack -- \\
    --output-dir docs/prelaunch \\
    --json
`;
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
    nativeUiEvidence: '',
    storekitEvidence: '',
    animationEvidence: '',
    appStoreEvidence: '',
    swiftpmSmokeEvidence: '',
    outputDir: 'docs/prelaunch',
    dateLabel: shanghaiDateLabel(),
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--native-ui-evidence') args.nativeUiEvidence = argv[++i];
    else if (arg === '--storekit-evidence') args.storekitEvidence = argv[++i];
    else if (arg === '--animation-evidence') args.animationEvidence = argv[++i];
    else if (arg === '--app-store-evidence') args.appStoreEvidence = argv[++i];
    else if (arg === '--swiftpm-smoke-evidence') args.swiftpmSmokeEvidence = argv[++i];
    else if (arg === '--output-dir') args.outputDir = argv[++i];
    else if (arg === '--date-label') args.dateLabel = argv[++i];
    else if (arg === '--json') args.json = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }

  for (const key of ['outputDir', 'dateLabel']) {
    if (!args[key] || String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  for (const key of ['nativeUiEvidence', 'storekitEvidence', 'animationEvidence', 'appStoreEvidence', 'swiftpmSmokeEvidence']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }

  for (const key of ['nativeUiEvidence', 'storekitEvidence', 'animationEvidence', 'appStoreEvidence', 'swiftpmSmokeEvidence', 'outputDir']) {
    if (args[key]) args[key] = path.resolve(ROOT, args[key]);
  }
  return args;
}

async function pathExists(file) {
  try {
    await access(file);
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

function renderJsonBlock(value) {
  return JSON.stringify(value, null, 2);
}

function renderTemplate(item) {
  const template = EVIDENCE_TEMPLATES[item.id];
  if (!template) return [
    'No local template is registered for this gate. See docs/IOS_LAUNCH_CHECKLIST.md.',
  ];

  return [
    `${template.title}:`,
    '',
    ...template.notes.map(note => `- ${note}`),
    '',
    ...(template.command ? [
      'Evidence command:',
      '',
      '```bash',
      ...template.command,
      '```',
      '',
    ] : []),
    `Evidence file: ${template.file}`,
    '',
    '```json',
    renderJsonBlock(template.json),
    '```',
  ];
}

function renderSwiftPmSmokeSection(swiftpmSmoke) {
  const file = swiftpmSmoke.file ? path.relative(ROOT, swiftpmSmoke.file) : '-';
  const status = swiftpmSmoke.ok ? 'PASS' : swiftpmSmoke.file ? 'FAIL' : 'MISSING';
  const products = swiftpmSmoke.products.length
    ? swiftpmSmoke.products.map(item => `${item.product}:${item.ok ? 'pass' : 'fail'}`).join(', ')
    : '-';
  const audit = swiftpmSmoke.nativeDeliveryAudit
    ? `nativeDeliveryAudit:${swiftpmSmoke.nativeDeliveryAudit.ok ? 'pass' : 'fail'}, wrapperMatches:${swiftpmSmoke.nativeDeliveryAudit.wrapperMatches}`
    : 'nativeDeliveryAudit:missing';
  const details = [products, audit].filter(Boolean).join(', ');
  const lines = [
    '## Supporting Native Compile Evidence',
    '',
    'This section proves native Swift Package compile/runtime smoke only. It does not satisfy Xcode simulator/device screenshots, StoreKit sandbox purchase reviews, or native animation visual review files.',
    '',
    '| Evidence | Status | File | Details |',
    '|---|---|---|---|',
    `| SwiftPM smoke | ${status} | ${file} | ${details.replaceAll('|', '/')} |`,
    '',
  ];
  if (!swiftpmSmoke.ok) {
    lines.push(
      'Next command:',
      '',
      '```bash',
      'npm run ios:swiftpm-smoke -- \\',
      '  --report docs/prelaunch/ios-swiftpm-smoke-YYYY-MM-DD.json \\',
      '  --json',
      '```',
      '',
    );
  }
  return lines;
}

function renderMarkdown({ gate, jsonReport, markdownReport, swiftpmSmoke }) {
  const lines = [
    '# Qwish iOS Native Evidence Pack',
    '',
    `Generated at: ${gate.generatedAt}`,
    `Status: ${gate.status.toUpperCase()}`,
    `Gate report: ${path.relative(ROOT, jsonReport)}`,
    `Evidence pack: ${path.relative(ROOT, markdownReport)}`,
    '',
    'Formal iOS launch must be native. WebView / Capacitor packages are allowed only for temporary QA previews and cannot satisfy this pack.',
    '',
    `Summary: ${gate.summary.passed}/${gate.summary.totalGates} gates passed, ${gate.summary.blockers} blockers.`,
    '',
    ...renderSwiftPmSmokeSection(swiftpmSmoke),
    '## Gate Results',
    '',
    '| Gate | Checklist | Status | Evidence | Summary |',
    '|---|---:|---|---|---|',
    ...gate.gates.map(item => {
      const evidence = item.evidence ? path.relative(ROOT, item.evidence) : '-';
      return `| ${item.id} | ${item.checklist.join(', ')} | ${item.ok ? 'PASS' : 'BLOCK'} | ${evidence} | ${item.summary.replace(/\|/g, '/')} |`;
    }),
    '',
  ];

  const blockers = gate.gates.filter(item => item.blocker);
  if (blockers.length) {
    lines.push('## Missing Native Evidence', '');
    for (const item of blockers) {
      lines.push(`### ${item.id}`, '');
      lines.push(`Checklist: ${item.checklist.join(', ')}`);
      lines.push(`Reason: ${item.summary}`);
      if (Array.isArray(item.details?.required)) {
        lines.push('', 'Required:', ...item.details.required.map(value => `- ${value}`));
      }
      if (Array.isArray(item.details?.missingFlags) && item.details.missingFlags.length) {
        lines.push('', 'Missing flags:', ...item.details.missingFlags.map(value => `- ${value}`));
      }
      if (Array.isArray(item.details?.errors) && item.details.errors.length) {
        lines.push('', 'Evidence errors:', ...item.details.errors.map(value => `- ${value}`));
      }
      lines.push('', ...renderTemplate(item), '');
    }
  } else {
    lines.push('## Ready', '', 'All iOS launch gates are green. Preserve this pack with TestFlight/App Store release artifacts.', '');
  }

  lines.push('## Final iOS Gate Command', '', '```bash');
  lines.push('npm run ios:gate -- \\');
  lines.push('  --native-ui-evidence docs/prelaunch/ios-native-ui-evidence-YYYY-MM-DD.json \\');
  lines.push('  --storekit-evidence docs/prelaunch/ios-storekit-evidence-YYYY-MM-DD.json \\');
  lines.push('  --animation-evidence docs/prelaunch/ios-animation-evidence-YYYY-MM-DD.json \\');
  lines.push('  --app-store-evidence docs/prelaunch/ios-app-store-evidence-YYYY-MM-DD.json \\');
  lines.push('  --report docs/prelaunch/ios-launch-gate-YYYY-MM-DD.json \\');
  lines.push('  --json');
  lines.push('```', '');
  return `${lines.join('\n')}\n`;
}

function summarizeSwiftPmSmoke(file, payload) {
  if (!file || !payload) {
    return {
      ok: false,
      file: file || null,
      swift: null,
      products: [],
      errors: ['missing ios-swiftpm-smoke evidence'],
    };
  }
  const payloadProducts = Array.isArray(payload.products) ? payload.products : [];
  const products = SWIFTPM_SMOKE_PRODUCTS.map(product => {
    const item = payloadProducts.find(candidate => candidate.product === product) || null;
    return {
      product,
      ok: item?.ok === true,
      command: item?.command || `swift run ${product}`,
    };
  });
  const missingProducts = products.filter(item => item.ok !== true).map(item => item.product);
  const errors = [
    payload.ok === true ? '' : 'ios-swiftpm-smoke evidence ok flag is not true',
    payload.swift?.ok === true ? '' : 'swift --version did not pass',
    missingProducts.length ? `missing or failed smoke products: ${missingProducts.join(', ')}` : '',
    payload.nativeDeliveryAudit?.ok === true ? '' : 'native delivery audit did not pass in ios-swiftpm-smoke evidence',
    ...(Array.isArray(payload.errors) ? payload.errors : []),
  ].filter(Boolean);
  return {
    ok: errors.length === 0,
    file,
    swift: {
      ok: payload.swift?.ok === true,
      command: payload.swift?.command || 'swift --version',
      version: payload.swift?.stdout || null,
    },
    products,
    nativeDeliveryAudit: payload.nativeDeliveryAudit ? {
      ok: payload.nativeDeliveryAudit.ok === true,
      checks: payload.nativeDeliveryAudit.checks || {},
      scannedFiles: Array.isArray(payload.nativeDeliveryAudit.scannedFiles) ? payload.nativeDeliveryAudit.scannedFiles : [],
      wrapperMatches: (Array.isArray(payload.nativeDeliveryAudit.forbiddenWrapperMatches)
        ? payload.nativeDeliveryAudit.forbiddenWrapperMatches.length
        : 0) + (Array.isArray(payload.nativeDeliveryAudit.forbiddenDependencyMatches)
        ? payload.nativeDeliveryAudit.forbiddenDependencyMatches.length
        : 0),
      dependencyMatches: Array.isArray(payload.nativeDeliveryAudit.forbiddenDependencyMatches)
        ? payload.nativeDeliveryAudit.forbiddenDependencyMatches.length
        : 0,
      errors: Array.isArray(payload.nativeDeliveryAudit.errors) ? payload.nativeDeliveryAudit.errors : [],
    } : null,
    errors,
  };
}

export async function prepareIosEvidencePack(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  await mkdir(args.outputDir, { recursive: true });
  const jsonReport = path.join(args.outputDir, `ios-launch-gate-${args.dateLabel}.json`);
  const markdownReport = path.join(args.outputDir, `ios-evidence-pack-${args.dateLabel}.md`);
  const swiftpmSmokeEvidenceFile = args.swiftpmSmokeEvidence || await latestEvidence('ios-swiftpm-smoke-');
  const swiftpmSmoke = summarizeSwiftPmSmoke(swiftpmSmokeEvidenceFile, await readJson(swiftpmSmokeEvidenceFile));

  const gate = await collectIosLaunchGate({
    nativeUiEvidence: args.nativeUiEvidence,
    storekitEvidence: args.storekitEvidence,
    animationEvidence: args.animationEvidence,
    appStoreEvidence: args.appStoreEvidence,
    report: jsonReport,
  });
  const markdown = renderMarkdown({ gate, jsonReport, markdownReport, swiftpmSmoke });
  await writeFile(markdownReport, markdown);

  return {
    ok: gate.ok,
    status: gate.status,
    summary: gate.summary,
    jsonReport,
    markdownReport,
    swiftpmSmokeEvidence: swiftpmSmoke,
    blockers: gate.summary.blockerIds,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const result = await prepareIosEvidencePack();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(`[${result.status.toUpperCase()}] iOS evidence pack: ${result.summary.passed}/${result.summary.totalGates} passed, blockers=${result.summary.blockers}`);
      console.log(`[OK] gate report: ${result.jsonReport}`);
      console.log(`[OK] evidence pack: ${result.markdownReport}`);
    }
    if (!result.ok) process.exitCode = 1;
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[ios-evidence-pack] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
