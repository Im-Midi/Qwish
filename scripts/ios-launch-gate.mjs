#!/usr/bin/env node
import { constants as fsConstants } from 'node:fs';
import { access, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PRELAUNCH_DIR = path.join(ROOT, 'docs/prelaunch');

function usage() {
  return `Usage: node scripts/ios-launch-gate.mjs [options]

Aggregates iOS native App Store readiness evidence. This gate is intentionally
strict: a WebView/Capacitor shell cannot satisfy the official iOS launch path.

Options:
  --native-ui-evidence <file>        SwiftUI screens + no-WebView evidence, default latest docs/prelaunch/ios-native-ui-evidence-*.json
  --storekit-evidence <file>         StoreKit 2 sandbox purchase evidence, default latest docs/prelaunch/ios-storekit-evidence-*.json
  --animation-evidence <file>        SpriteKit/Canvas sprite-sheet evidence, default latest docs/prelaunch/ios-animation-evidence-*.json
  --app-store-evidence <file>        icon/screenshots/privacy/review notes evidence, default latest docs/prelaunch/ios-app-store-evidence-*.json
  --report <file>                    write this iOS GO/NO-GO JSON report
  --json                             print JSON
  --help                             show this help

Missing latest or explicit evidence is a NO-GO by design.
`;
}

function parseArgs(argv) {
  const args = {
    nativeUiEvidence: '',
    storekitEvidence: '',
    animationEvidence: '',
    appStoreEvidence: '',
    report: '',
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
    else if (arg === '--report') args.report = argv[++i];
    else if (arg === '--json') args.json = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }

  for (const key of ['nativeUiEvidence', 'storekitEvidence', 'animationEvidence', 'appStoreEvidence', 'report']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
    if (args[key]) args[key] = path.resolve(ROOT, args[key]);
  }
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

async function readTextIfExists(file) {
  if (!(await pathExists(file))) return '';
  return readFile(file, 'utf8');
}

async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'));
}

async function readJsonIfExists(file) {
  if (!file || !(await pathExists(file))) return null;
  try {
    return await readJson(file);
  } catch (err) {
    return {
      ok: false,
      status: 'unreadable',
      error: err?.message || String(err),
    };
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

function summarizeXcodeDiagnostics(payload, file) {
  if (!file) {
    return {
      file: null,
      available: false,
      ok: false,
      status: 'missing',
      summary: 'No iOS Xcode diagnostics report found.',
    };
  }
  if (!payload) {
    return {
      file,
      available: false,
      ok: false,
      status: 'missing',
      summary: 'iOS Xcode diagnostics report is missing.',
    };
  }
  const screenshots = payload.screenshots || {};
  const simulators = payload.simulators || {};
  const xcode = payload.xcode || {};
  return {
    file,
    available: true,
    ok: payload.ok === true,
    status: payload.status || (payload.ok === true ? 'pass' : 'blocked'),
    checkedAt: payload.checkedAt || null,
    xcode: {
      appInstalled: xcode.appInstalled === true,
      activeFullXcode: xcode.activeFullXcode === true,
      developerDir: xcode.developerDir?.value || null,
      versionOk: xcode.version?.ok === true,
      version: xcode.version?.value || null,
      versionError: xcode.version?.error || null,
    },
    project: {
      ok: payload.project?.ok === true,
      schemes: payload.project?.schemes || [],
      targets: payload.project?.targets || [],
      error: payload.project?.error || null,
    },
    simulators: {
      ok: simulators.ok === true,
      availableIphones: Array.isArray(simulators.availableIphones) ? simulators.availableIphones.length : 0,
      error: simulators.error || null,
    },
    screenshots: {
      valid: Number(screenshots.valid || 0),
      total: Number(screenshots.total || 0),
      missing: screenshots.missing || [],
      invalid: screenshots.invalid || [],
    },
    recommendationCount: Array.isArray(payload.recommendations) ? payload.recommendations.length : 0,
    recommendations: Array.isArray(payload.recommendations) ? payload.recommendations : [],
    summary: payload.ok === true
      ? 'Full Xcode, simulator, project list, and required native screenshots are ready for native UI evidence.'
      : 'Native UI evidence still needs full Xcode, simulator/device screenshots, or readiness fixes.',
    error: payload.error || null,
  };
}

function summarizeStoreKitDiagnostics(payload, file) {
  if (!file) {
    return {
      file: null,
      available: false,
      ok: false,
      status: 'missing',
      summary: 'No iOS StoreKit diagnostics report found.',
    };
  }
  if (!payload) {
    return {
      file,
      available: false,
      ok: false,
      status: 'missing',
      summary: 'iOS StoreKit diagnostics report is missing.',
    };
  }
  const reviewValidation = payload.reviewValidation || {};
  const readiness = payload.readiness || {};
  const source = payload.source || {};
  return {
    file,
    available: true,
    ok: payload.ok === true,
    status: payload.status || (payload.ok === true ? 'pass' : 'blocked'),
    checkedAt: payload.checkedAt || null,
    catalog: {
      comparisonOk: payload.comparison?.ok === true,
      catalogProductIds: payload.comparison?.catalogProductIds || [],
      localProductIds: payload.comparison?.localProductIds || [],
      missingInLocal: payload.comparison?.missingInLocal || [],
      extraInLocal: payload.comparison?.extraInLocal || [],
      typeMismatches: payload.comparison?.typeMismatches || [],
    },
    source: {
      storeKit2: source.storeKit2 === true,
      appleIapOrderCreation: source.appleIapOrderCreation === true,
      backendAppleIap: source.backendAppleIap === true,
      nativeStoreKitUi: source.nativeStoreKitUi === true,
      fulfillmentContractOk: source.fulfillmentContractOk === true,
      missingProductIds: source.missingProductIds || [],
      errors: source.errors || [],
    },
    reviews: {
      directory: payload.reviews?.directory || null,
      valid: Number(reviewValidation.valid || 0),
      total: Number(reviewValidation.total || 0),
      missing: reviewValidation.missing || [],
      invalidReviewFiles: reviewValidation.invalidReviewFiles || [],
    },
    readiness: {
      ok: readiness.ok === true,
      present: readiness.present === true,
      file: readiness.file || null,
      errors: readiness.errors || [],
    },
    recommendationCount: Array.isArray(payload.recommendations) ? payload.recommendations.length : 0,
    recommendations: Array.isArray(payload.recommendations) ? payload.recommendations : [],
    summary: payload.ok === true
      ? 'StoreKit catalog, source path, sandbox review files, and readiness are prepared for StoreKit evidence.'
      : 'StoreKit evidence still needs sandbox/TestFlight review files, readiness binding, or purchase verification fixes.',
    error: payload.error || null,
  };
}

function summarizeAnimationDiagnostics(payload, file) {
  if (!file) {
    return {
      file: null,
      available: false,
      ok: false,
      status: 'missing',
      summary: 'No iOS animation diagnostics report found.',
    };
  }
  if (!payload) {
    return {
      file,
      available: false,
      ok: false,
      status: 'missing',
      summary: 'iOS animation diagnostics report is missing.',
    };
  }
  const reviewValidation = payload.reviewValidation || {};
  const readiness = payload.readiness || {};
  const source = payload.source || {};
  const reviewManifest = payload.reviewManifest || {};
  return {
    file,
    available: true,
    ok: payload.ok === true,
    status: payload.status || (payload.ok === true ? 'pass' : 'blocked'),
    checkedAt: payload.checkedAt || null,
    reviewManifest: {
      ok: reviewManifest.ok === true,
      renderer: reviewManifest.renderer || null,
      requiresSpriteSheet: reviewManifest.requiresSpriteSheet === true,
      requiresZeroGif: reviewManifest.requiresZeroGif === true,
      renderQualityErrors: reviewManifest.renderQualityErrors || [],
      missingReviewKeys: reviewManifest.missingReviewKeys || [],
      missingFiles: reviewManifest.missingFiles || [],
    },
    source: {
      spriteSheet: source.spriteSheet === true,
      noGifInBundle: source.noGifInBundle === true,
      wiredInUi: source.wiredInUi === true,
      remoteAssetLoader: source.remoteAssetLoader === true,
      dynamicCreatureWiring: source.dynamicCreatureWiring === true,
      nativeAssetQualityOk: source.nativeAssetQualityOk === true,
      gifFiles: source.gifFiles || [],
      errors: source.errors || [],
    },
    reviews: {
      directory: payload.reviews?.directory || null,
      valid: Number(reviewValidation.valid || 0),
      total: Number(reviewValidation.total || 0),
      missing: reviewValidation.missing || [],
      invalidReviewFiles: reviewValidation.invalidReviewFiles || [],
    },
    readiness: {
      ok: readiness.ok === true,
      present: readiness.present === true,
      file: readiness.file || null,
      errors: readiness.errors || [],
    },
    recommendationCount: Array.isArray(payload.recommendations) ? payload.recommendations.length : 0,
    recommendations: Array.isArray(payload.recommendations) ? payload.recommendations : [],
    summary: payload.ok === true
      ? 'Native animation manifest, source wiring, visual review files, and readiness are prepared for animation evidence.'
      : 'Native animation evidence still needs movement/capture/battle/gacha visual files, readiness binding, or visual quality fixes.',
    error: payload.error || null,
  };
}

function summarizeAppStoreDiagnostics(payload, file) {
  if (!file) {
    return {
      file: null,
      available: false,
      ok: false,
      status: 'missing',
      summary: 'No iOS App Store diagnostics report found.',
    };
  }
  if (!payload) {
    return {
      file,
      available: false,
      ok: false,
      status: 'missing',
      summary: 'iOS App Store diagnostics report is missing.',
    };
  }
  const screenshots = payload.screenshots || {};
  const assets = payload.assets || {};
  const compliance = payload.compliance || {};
  const readiness = payload.readiness || {};
  return {
    file,
    available: true,
    ok: payload.ok === true,
    status: payload.status || (payload.ok === true ? 'pass' : 'blocked'),
    checkedAt: payload.checkedAt || null,
    screenshots: {
      directory: payload.screenshotDir || null,
      iphone: {
        valid: Number(screenshots.iphone?.valid || 0),
        total: Number(screenshots.iphone?.total || 0),
        missing: screenshots.iphone?.missing || [],
        invalid: screenshots.iphone?.invalid || [],
      },
      ipad: {
        valid: Number(screenshots.ipad?.valid || 0),
        total: Number(screenshots.ipad?.total || 0),
        missing: screenshots.ipad?.missing || [],
        invalid: screenshots.ipad?.invalid || [],
      },
      contentUnique: screenshots.contentUnique === true,
      duplicates: screenshots.duplicates || [],
    },
    assets: {
      icon1024: assets.icon1024 === true,
      launchScreen: assets.launchScreen === true,
      nativeAssetCatalog: assets.nativeAssetCatalog === true,
      nativeAssetCatalogErrors: assets.nativeAssetCatalogErrors || [],
    },
    compliance: {
      privacyLabels: compliance.privacyLabels === true,
      reviewNotes: compliance.reviewNotes === true,
      reviewerBackendOk: compliance.reviewerBackend?.ok === true,
      reviewerBackendError: compliance.reviewerBackend?.error || null,
      accountDeletion: compliance.accountDeletion === true,
      minorProtection: compliance.minorProtection === true,
    },
    readiness: {
      ok: readiness.ok === true,
      present: readiness.present === true,
      file: readiness.file || null,
      errors: readiness.errors || [],
    },
    recommendationCount: Array.isArray(payload.recommendations) ? payload.recommendations.length : 0,
    recommendations: Array.isArray(payload.recommendations) ? payload.recommendations : [],
    summary: payload.ok === true
      ? 'App Store screenshots, assets, privacy labels, review notes, and readiness are prepared for App Store evidence.'
      : 'App Store evidence still needs final reviewer backend, screenshots, review notes, privacy labels, or same-run submission readiness fixes.',
    error: payload.error || null,
  };
}

function summarizeSwiftPmSmoke(payload, file) {
  if (!file) {
    return {
      file: null,
      available: false,
      ok: false,
      replacesXcodeEvidence: false,
      replacesStoreKitEvidence: false,
      replacesAnimationEvidence: false,
      swiftOk: false,
      productsPassed: 0,
      productsTotal: 0,
      nativeDeliveryAuditOk: false,
      wrapperMatches: null,
      errors: [],
      summary: 'No iOS SwiftPM smoke evidence found.',
    };
  }
  if (!payload) {
    return {
      file,
      available: false,
      ok: false,
      replacesXcodeEvidence: false,
      replacesStoreKitEvidence: false,
      replacesAnimationEvidence: false,
      swiftOk: false,
      productsPassed: 0,
      productsTotal: 0,
      nativeDeliveryAuditOk: false,
      wrapperMatches: null,
      errors: ['iOS SwiftPM smoke evidence is missing.'],
      summary: 'iOS SwiftPM smoke evidence is missing.',
    };
  }
  const products = Array.isArray(payload.products) ? payload.products : [];
  const forbiddenWrapperMatches = Array.isArray(payload.nativeDeliveryAudit?.forbiddenWrapperMatches)
    ? payload.nativeDeliveryAudit.forbiddenWrapperMatches
    : [];
  const errors = [
    ...(Array.isArray(payload.errors) ? payload.errors : []),
    payload.error ? String(payload.error) : '',
  ].filter(Boolean);
  return {
    file,
    available: true,
    ok: payload.ok === true,
    replacesXcodeEvidence: false,
    replacesStoreKitEvidence: false,
    replacesAnimationEvidence: false,
    createdAt: payload.createdAt || null,
    swiftOk: payload.swift?.ok === true,
    productsPassed: products.filter(item => item.ok === true).length,
    productsTotal: products.length,
    products: products.map(item => ({
      product: item.product || null,
      ok: item.ok === true,
      command: item.command || null,
    })),
    nativeDeliveryAuditOk: payload.nativeDeliveryAudit?.ok === true,
    wrapperMatches: forbiddenWrapperMatches.length,
    nativeDeliveryChecks: payload.nativeDeliveryAudit?.checks || {},
    errors,
    summary: payload.ok === true
      ? 'SwiftPM native package smoke passed; this still does not replace Xcode screenshots, StoreKit sandbox, or animation visual reviews.'
      : 'SwiftPM native package smoke is missing or incomplete.',
  };
}

async function listFilesRecursive(dir, predicate = () => true) {
  if (!(await pathExists(dir))) return [];
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...await listFilesRecursive(fullPath, predicate));
    } else if (predicate(fullPath)) {
      files.push(fullPath);
    }
  }
  return files;
}

function gate({ id, checklist = [], ok, status = ok ? 'pass' : 'missing', summary, evidence = null, details = {}, blocker = true }) {
  return {
    id,
    checklist,
    ok: !!ok,
    status: ok ? 'pass' : status,
    blocker: !ok && blocker,
    summary,
    evidence,
    details,
  };
}

async function nativePolicyGate() {
  const adrPath = path.join(ROOT, 'docs/ADR-IOS-NATIVE-APP-2026-06-04.md');
  const checklistPath = path.join(ROOT, 'docs/IOS_LAUNCH_CHECKLIST.md');
  const adr = await readTextIfExists(adrPath);
  const checklist = await readTextIfExists(checklistPath);
  const ok = /状态\*\*：Accepted/.test(adr)
    && /不把 `public\/` 静态站点直接塞进 WKWebView\/Capacitor/.test(adr)
    && /iOS 正式上线版采用 \*\*原生 iOS App\*\*/.test(adr)
    && /30 条全打勾才能进入 TestFlight/.test(checklist);
  return gate({
    id: 'ios-native-policy',
    checklist: [1, 2, 3],
    ok,
    status: ok ? 'pass' : 'fail',
    blocker: false,
    summary: ok ? 'Accepted ADR and iOS checklist reject the WebView wrapper path.' : 'Missing accepted iOS native policy.',
    evidence: adrPath,
    details: {
      checklist: checklistPath,
      acceptedAdr: /状态\*\*：Accepted/.test(adr),
      noWebViewWrapperPolicy: /WKWebView\/Capacitor/.test(adr),
    },
  });
}

async function swiftCoreGate() {
  const packagePath = path.join(ROOT, 'ios-native/Package.swift');
  const readmePath = path.join(ROOT, 'ios-native/README.md');
  const pkg = await readTextIfExists(packagePath);
  const readme = await readTextIfExists(readmePath);
  const sourceFiles = [
    'ios-native/Sources/QwishCore/QwishAPIClient.swift',
    'ios-native/Sources/QwishCore/QwishAuthService.swift',
    'ios-native/Sources/QwishCore/QwishKeychainTokenStore.swift',
    'ios-native/Sources/QwishCore/QwishModels.swift',
  ];
  const sources = await Promise.all(sourceFiles.map(file => readTextIfExists(path.join(ROOT, file))));
  const joined = sources.join('\n');
  const ok = /name: "QwishNative"/.test(pkg)
    && /\.iOS\(\.v16\)/.test(pkg)
    && /\.library\(name: "QwishCore"/.test(pkg)
    && /This is not a WebView wrapper/.test(readme)
    && /Authorization: Bearer <token>/.test(readme)
    && /request\.setValue\("Bearer \\\(bearerToken\)"/.test(joined)
    && /kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly/.test(joined);
  return gate({
    id: 'ios-swift-core',
    checklist: [4, 5, 6],
    ok,
    status: ok ? 'pass' : 'fail',
    blocker: false,
    summary: ok ? 'Swift Package core exists with Bearer auth and Keychain token storage.' : 'Swift Package native core is incomplete.',
    evidence: packagePath,
    details: {
      readme: readmePath,
      packageName: /name: "QwishNative"/.test(pkg),
      ios16: /\.iOS\(\.v16\)/.test(pkg),
      bearerAuth: /request\.setValue\("Bearer \\\(bearerToken\)"/.test(joined),
      keychain: /kSecClassGenericPassword/.test(joined),
    },
  });
}

async function noWrapperSourceGate() {
  const sourceRoot = path.join(ROOT, 'ios-native');
  const sourceFiles = [
    path.join(sourceRoot, 'Package.swift'),
    path.join(sourceRoot, 'README.md'),
    ...await listFilesRecursive(path.join(sourceRoot, 'Sources'), file => file.endsWith('.swift')),
  ];
  const projectFiles = [
    path.join(ROOT, 'package.json'),
    path.join(sourceRoot, 'Package.swift'),
    path.join(sourceRoot, 'QwishNative.xcodeproj/project.pbxproj'),
    path.join(sourceRoot, 'QwishNative.xcodeproj/project.xcworkspace/contents.xcworkspacedata'),
    path.join(sourceRoot, 'Xcode/QwishApp/Info.plist'),
    path.join(sourceRoot, 'Xcode/QwishApp/QwishApp.entitlements'),
    path.join(sourceRoot, 'Xcode/Config/Debug.xcconfig'),
    path.join(sourceRoot, 'Xcode/Config/Release.xcconfig'),
  ];
  const files = [...new Set([...sourceFiles, ...projectFiles])];
  const contents = await Promise.all(files.map(async file => ({ file: path.relative(ROOT, file), text: await readTextIfExists(file) })));
  const forbiddenSource = /\b(import\s+WebKit|WKWebView|UIWebView|Capacitor|SFSafariViewController|WKNavigationDelegate|WKUIDelegate|WKScriptMessageHandler|loadRequest\(|public\/index\.html|WebViewRepresentable|WebContainerView)\b/;
  const forbiddenProject = /(@capacitor\/|capacitor-ios|cordova-ios|CordovaLib|Cordova\.framework|Capacitor\.framework|WebKit\.framework|SafariServices\.framework|Ionic|ReactNative|WKWebView|UIWebView|SFSafariViewController|public\/index\.html|www\/index\.html)/i;
  const sourceSet = new Set(sourceFiles.map(file => path.relative(ROOT, file)));
  const matches = contents
    .map(({ file, text }) => {
      const matched = sourceSet.has(file) ? text.match(forbiddenSource)?.[0] || '' : text.match(forbiddenProject)?.[0] || '';
      return { file, matched };
    })
    .filter(item => item.matched);
  const ok = matches.length === 0;
  return gate({
    id: 'ios-no-webview-wrapper-source',
    checklist: [7],
    ok,
    status: ok ? 'pass' : 'fail',
    blocker: false,
    summary: ok ? 'ios-native source and project manifests have no WebView wrapper markers.' : 'ios-native source or project manifests contain WebView wrapper markers.',
    evidence: path.join(ROOT, 'ios-native'),
    details: {
      matches,
      scannedFiles: contents.map(item => item.file),
      sourceFiles: sourceFiles.map(file => path.relative(ROOT, file)),
      projectFiles: projectFiles.map(file => path.relative(ROOT, file)),
    },
  });
}

async function swiftUiSourceGate() {
  const packagePath = path.join(ROOT, 'ios-native/Package.swift');
  const uiPath = path.join(ROOT, 'ios-native/Sources/QwishUI/QwishNativeScreens.swift');
  const smokePath = path.join(ROOT, 'ios-native/Sources/QwishUISmoke/main.swift');
  const pkg = await readTextIfExists(packagePath);
  const ui = await readTextIfExists(uiPath);
  const smoke = await readTextIfExists(smokePath);
  const requiredScreens = ['login', 'home', 'warehouse', 'wild', 'gacha', 'shop', 'profile'];
  const requiredCaptureTargets = [
    'login',
    'home',
    'warehouse',
    'wild',
    'gacha',
    'gacha-single',
    'gacha-ten',
    'shop',
    'shop-membership',
    'shop-coins',
    'shop-starshop',
    'profile',
  ];
  const missingScreens = requiredScreens.filter(screen => !new RegExp(`case ${screen}\\b`).test(ui));
  const missingCaptureTargets = requiredCaptureTargets.filter(target => {
    return !new RegExp(`"${target}"`).test(ui) || !new RegExp(`ios-native-ui-${target}\\.png`).test(ui);
  });
  const ok = /\.library\(name: "QwishUI"/.test(pkg)
    && /\.executable\(name: "QwishUISmoke"/.test(pkg)
    && /import SwiftUI/.test(ui)
    && /public struct QwishRootView: View/.test(ui)
    && /TabView/.test(ui)
    && /NavigationStack/.test(ui)
    && /QwishNativeScreenRegistry/.test(ui)
    && /QwishNativeCaptureTarget/.test(ui)
    && /QwishNativeCaptureTargetRegistry/.test(ui)
    && /TabView\(selection: \$selectedScreen\)/.test(ui)
    && /initialCaptureTarget: captureTarget/.test(ui)
    && /QwishUISmoke passed/.test(smoke)
    && /QwishNativeCaptureTargetRegistry\.hasRequiredTargets/.test(smoke)
    && missingScreens.length === 0
    && missingCaptureTargets.length === 0;
  return gate({
    id: 'ios-swiftui-source',
    checklist: [8, 10, 11],
    ok,
    status: ok ? 'pass' : 'fail',
    blocker: false,
    summary: ok ? 'SwiftUI native screen and capture target source exists for the core iOS app shell.' : 'SwiftUI native screen or capture target source is incomplete.',
    evidence: uiPath,
    details: {
      package: packagePath,
      smoke: smokePath,
      missingScreens,
      missingCaptureTargets,
      captureTargetCount: requiredCaptureTargets.length,
      hasRootView: /public struct QwishRootView: View/.test(ui),
      hasTabView: /TabView/.test(ui),
      hasNavigationStack: /NavigationStack/.test(ui),
      hasCaptureTargetRouting: /TabView\(selection: \$selectedScreen\)/.test(ui) && /initialCaptureTarget: captureTarget/.test(ui),
    },
  });
}

async function swiftUiAppEntrySourceGate() {
  const packagePath = path.join(ROOT, 'ios-native/Package.swift');
  const appPath = path.join(ROOT, 'ios-native/Sources/QwishApp/QwishApp.swift');
  const supportPath = path.join(ROOT, 'ios-native/Sources/QwishAppSupport/QwishAppLaunchConfiguration.swift');
  const smokePath = path.join(ROOT, 'ios-native/Sources/QwishAppSmoke/main.swift');
  const pkg = await readTextIfExists(packagePath);
  const app = await readTextIfExists(appPath);
  const support = await readTextIfExists(supportPath);
  const smoke = await readTextIfExists(smokePath);
  const supportHasConfiguredBaseURL = /apiBaseURLInfoPlistKey = "QWISH_API_BASE_URL"/.test(support)
    && /apiBaseURLEnvironmentKey = "QWISH_API_BASE_URL"/.test(support)
    && /validatedBaseURL/.test(support)
    && /placeholderAPIBaseURL/.test(support)
    && !/api\.qwish\.example/.test(support)
    && !/defaultProductionBaseURL/.test(support);
  const captureTargetLaunchSupported = /captureTargetEnvironmentKey = "QWISH_CAPTURE_TARGET"/.test(support)
    && /captureTargetID/.test(support)
    && /launchConfiguration\.captureTargetID/.test(app);
  const ok = /\.library\(name: "QwishAppSupport"/.test(pkg)
    && /\.executable\(name: "QwishApp"/.test(pkg)
    && /\.executable\(name: "QwishAppSmoke"/.test(pkg)
    && /@main/.test(app)
    && /struct QwishApp: App/.test(app)
    && /WindowGroup/.test(app)
    && /QwishRootView\(/.test(app)
    && /apiConfiguration: launchConfiguration\.apiConfiguration/.test(app)
    && captureTargetLaunchSupported
    && /QwishAppLaunchConfiguration\.production/.test(app)
    && /bundleIdentifier = "com\.qwish\.petparadise"/.test(support)
    && supportHasConfiguredBaseURL
    && /QwishAppSmoke passed/.test(smoke)
    && /placeholder base url is rejected/.test(smoke)
    && /insecure base url is rejected/.test(smoke)
    && /QwishNativeScreenRegistry\.hasRequiredScreens/.test(smoke);
  return gate({
    id: 'ios-swiftui-app-entry-source',
    checklist: [4, 8, 10, 11],
    ok,
    status: ok ? 'pass' : 'fail',
    blocker: false,
    summary: ok ? 'SwiftUI @main app entry source exists for the native iOS app target.' : 'SwiftUI @main app entry source is incomplete.',
    evidence: appPath,
    details: {
      package: packagePath,
      support: supportPath,
      smoke: smokePath,
      hasMainApp: /struct QwishApp: App/.test(app),
      hasWindowGroup: /WindowGroup/.test(app),
      bundleIdentifier: /bundleIdentifier = "com\.qwish\.petparadise"/.test(support) ? 'com.qwish.petparadise' : null,
      configuredBaseURL: supportHasConfiguredBaseURL,
      captureTargetLaunchSupported,
      appSmoke: /QwishAppSmoke passed/.test(smoke),
    },
  });
}

async function xcodeProjectSourceGate() {
  const projectPath = path.join(ROOT, 'ios-native/QwishNative.xcodeproj/project.pbxproj');
  const workspacePath = path.join(ROOT, 'ios-native/QwishNative.xcodeproj/project.xcworkspace/contents.xcworkspacedata');
  const infoPath = path.join(ROOT, 'ios-native/Xcode/QwishApp/Info.plist');
  const entitlementsPath = path.join(ROOT, 'ios-native/Xcode/QwishApp/QwishApp.entitlements');
  const debugConfigPath = path.join(ROOT, 'ios-native/Xcode/Config/Debug.xcconfig');
  const releaseConfigPath = path.join(ROOT, 'ios-native/Xcode/Config/Release.xcconfig');
  const [project, workspace, info, entitlements, debugConfig, releaseConfig] = await Promise.all([
    readTextIfExists(projectPath),
    readTextIfExists(workspacePath),
    readTextIfExists(infoPath),
    readTextIfExists(entitlementsPath),
    readTextIfExists(debugConfigPath),
    readTextIfExists(releaseConfigPath),
  ]);
  const ok = /PBXNativeTarget/.test(project)
    && /productType = "com\.apple\.product-type\.application"/.test(project)
    && /path = Sources\/QwishApp\/QwishApp\.swift/.test(project)
    && /XCLocalSwiftPackageReference/.test(project)
    && /relativePath = "\."/.test(project)
    && /productName = QwishAppSupport/.test(project)
    && /productName = QwishUI/.test(project)
    && /INFOPLIST_FILE = Xcode\/QwishApp\/Info\.plist/.test(project)
    && /CODE_SIGN_ENTITLEMENTS = Xcode\/QwishApp\/QwishApp\.entitlements/.test(project)
    && /SUPPORTED_PLATFORMS = "iphoneos iphonesimulator"/.test(project)
    && /TARGETED_DEVICE_FAMILY = "1,2"/.test(project)
    && /<Workspace/.test(workspace)
    && /<string>Qwish<\/string>/.test(info)
    && /<string>\$\(PRODUCT_BUNDLE_IDENTIFIER\)<\/string>/.test(info)
    && /<key>LSRequiresIPhoneOS<\/key>\s*<true\/>/s.test(info)
    && /<dict\/>/.test(entitlements)
    && /PRODUCT_BUNDLE_IDENTIFIER = com\.qwish\.petparadise/.test(debugConfig)
    && /PRODUCT_BUNDLE_IDENTIFIER = com\.qwish\.petparadise/.test(releaseConfig)
    && /IPHONEOS_DEPLOYMENT_TARGET = 16\.0/.test(debugConfig)
    && /IPHONEOS_DEPLOYMENT_TARGET = 16\.0/.test(releaseConfig);
  return gate({
    id: 'ios-xcode-project-source',
    checklist: [4, 8],
    ok,
    status: ok ? 'pass' : 'fail',
    blocker: false,
    summary: ok ? 'Xcode iOS application project source exists for the native SwiftUI app target.' : 'Xcode iOS application project source is incomplete.',
    evidence: projectPath,
    details: {
      workspace: workspacePath,
      infoPlist: infoPath,
      entitlements: entitlementsPath,
      debugConfig: debugConfigPath,
      releaseConfig: releaseConfigPath,
      hasApplicationTarget: /productType = "com\.apple\.product-type\.application"/.test(project),
      hasLocalSwiftPackage: /XCLocalSwiftPackageReference/.test(project) && /relativePath = "\."/.test(project),
      hasNativeAppSource: /path = Sources\/QwishApp\/QwishApp\.swift/.test(project),
      packageProducts: {
        appSupport: /productName = QwishAppSupport/.test(project),
        ui: /productName = QwishUI/.test(project),
      },
      bundleIdentifier: /PRODUCT_BUNDLE_IDENTIFIER = com\.qwish\.petparadise/.test(debugConfig) ? 'com.qwish.petparadise' : null,
    },
  });
}

async function nativeSessionSourceGate() {
  const sessionPath = path.join(ROOT, 'ios-native/Sources/QwishUI/QwishSessionViewModel.swift');
  const screensPath = path.join(ROOT, 'ios-native/Sources/QwishUI/QwishNativeScreens.swift');
  const smokePath = path.join(ROOT, 'ios-native/Sources/QwishUISmoke/main.swift');
  const session = await readTextIfExists(sessionPath);
  const screens = await readTextIfExists(screensPath);
  const smoke = await readTextIfExists(smokePath);
  const ok = /QwishSessionViewModel: ObservableObject/.test(session)
    && /QwishAuthService/.test(session)
    && /authService\.login/.test(session)
    && /authService\.register/.test(session)
    && /authService\.currentUser/.test(session)
    && /authService\.logout/.test(session)
    && /@StateObject private var session/.test(screens)
    && /QwishLoginView\(session: session(?:,|\))/.test(screens)
    && /await session\.refreshCurrentUser/.test(screens)
    && /await session\.login/.test(screens)
    && /await session\.register/.test(screens)
    && /await session\.logout/.test(screens)
    && /QwishInMemoryTokenStore/.test(smoke);
  return gate({
    id: 'ios-native-session-source',
    checklist: [9, 10, 11],
    ok,
    status: ok ? 'pass' : 'fail',
    blocker: false,
    summary: ok ? 'SwiftUI session source wires login/register/current-user/logout through QwishAuthService.' : 'SwiftUI session source is incomplete.',
    evidence: sessionPath,
    details: {
      screens: screensPath,
      smoke: smokePath,
      hasLogin: /authService\.login/.test(session) && /await session\.login/.test(screens),
      hasRegister: /authService\.register/.test(session) && /await session\.register/.test(screens),
      hasCurrentUser: /authService\.currentUser/.test(session) && /await session\.refreshCurrentUser/.test(screens),
      hasLogout: /authService\.logout/.test(session) && /await session\.logout/.test(screens),
    },
  });
}

async function nativeAnimationSourceGate() {
  const packagePath = path.join(ROOT, 'ios-native/Package.swift');
  const animationPath = path.join(ROOT, 'ios-native/Sources/QwishAnimation/QwishSpriteSheetAnimation.swift');
  const smokePath = path.join(ROOT, 'ios-native/Sources/QwishAnimationSmoke/main.swift');
  const uiPath = path.join(ROOT, 'ios-native/Sources/QwishUI/QwishNativeScreens.swift');
  const reviewManifestPath = path.join(ROOT, 'ios-native/Animation/QwishAnimationReviewManifest.json');
  const nativeSheetsPath = path.join(ROOT, 'ios-native/Sources/QwishAnimation/Resources/CreatureSheets/QwishNativeCreatureSheets.json');
  const pkg = await readTextIfExists(packagePath);
  const animation = await readTextIfExists(animationPath);
  const smoke = await readTextIfExists(smokePath);
  const ui = await readTextIfExists(uiPath);
  const reviewManifest = await readTextIfExists(reviewManifestPath);
  const nativeSheetsText = await readTextIfExists(nativeSheetsPath);
  let nativeSheets = null;
  try {
    nativeSheets = nativeSheetsText ? JSON.parse(nativeSheetsText) : null;
  } catch {
    nativeSheets = null;
  }
  const availableCreatureIds = Array.isArray(nativeSheets?.availableCreatureIds) ? nativeSheets.availableCreatureIds : [];
  const nativeAnimationIds = nativeSheets?.animations && typeof nativeSheets.animations === 'object'
    ? Object.keys(nativeSheets.animations)
    : [];
  const fullCreatureCoverage = availableCreatureIds.length === 438
    && nativeAnimationIds.length === 438
    && Array.from({ length: 438 }, (_, index) => index + 1)
      .every(id => availableCreatureIds.includes(id) && nativeSheets.animations[String(id)]?.creatureId === id);
  const ok = /\.library\(name: "QwishAnimation"/.test(pkg)
    && /\.executable\(name: "QwishAnimationSmoke"/.test(pkg)
    && /QwishSpriteSheetManifest: Codable/.test(animation)
    && /QwishSpriteSheetAnimator/.test(animation)
    && /QwishSpriteSheetView: View/.test(animation)
    && /QwishNativeAnimationScene/.test(animation)
    && /QwishNativeAnimationStageView: View/.test(animation)
    && /TimelineView\(\.animation\)/.test(animation)
    && /Canvas/.test(animation)
    && /frameSourceRect/.test(animation)
    && /padding/.test(animation)
    && /QwishAnimationRenderContract/.test(animation)
    && /maxSpritePointSize:\s*CGFloat\s*=\s*112/.test(animation)
    && /maxSpriteScale:\s*CGFloat\s*=\s*1\.12/.test(animation)
    && /interpolation\(\.none\)/.test(animation)
    && /snapToDevicePixel/.test(animation)
    && /snappedFrameSourceRect/.test(animation)
    && /@Environment\(\\\.displayScale\)/.test(animation)
    && /reducedMotion/.test(animation)
    && /QwishRemoteSpriteSheetLoader/.test(animation)
    && /import ImageIO/.test(animation)
    && /diskCacheBytes = 192 \* 1024 \* 1024/.test(animation)
    && /maximumAssetBytes = 8 \* 1024 \* 1024/.test(animation)
    && /baseURL\.scheme\?\.lowercased\(\) == "https"/.test(animation)
    && fullCreatureCoverage
    && /QwishAnimationSmoke passed/.test(smoke)
    && /render contract max sprite scale/.test(smoke)
    && /QwishNativeAnimationStageView\(\s*scene: \.movement/.test(ui)
    && /QwishNativeAnimationStageView\(\s*scene: \.capture/.test(ui)
    && /QwishNativeAnimationStageView\(\s*scene: \.battle/.test(ui)
    && /QwishNativeAnimationStageView\(\s*scene: \.gacha/.test(ui)
    && /primaryCreatureId: gameData\.dashboard\?\.activePet\?\.pokemonId/.test(ui)
    && /primaryCreatureId: currentWildCreatureId/.test(ui)
    && /primaryCreatureId: gameData\.lastGachaResults\.first\?\.pokemon\.id/.test(ui)
    && /remoteAssetBaseURL: apiConfiguration\.baseURL/.test(ui)
    && /"bundleIdentifier": "com\.qwish\.petparadise"/.test(reviewManifest)
    && /"renderer": "SwiftUI Canvas"/.test(reviewManifest)
    && /"requiresSpriteSheet": true/.test(reviewManifest)
    && /"requiresZeroGif": true/.test(reviewManifest)
    && /"renderQualityContract"/.test(reviewManifest)
    && /"maxSpritePointSize": 112/.test(reviewManifest)
    && /"maxSpriteScale": 1\.12/.test(reviewManifest)
    && /"nearestNeighborInterpolation": true/.test(reviewManifest)
    && /"canvasClearsEveryFrame": true/.test(reviewManifest)
    && /"ios-animation-movement"/.test(reviewManifest)
    && /"ios-animation-capture"/.test(reviewManifest)
    && /"ios-animation-battle"/.test(reviewManifest)
    && /"ios-animation-gacha"/.test(reviewManifest);
  return gate({
    id: 'ios-native-animation-source',
    checklist: [17, 18, 19],
    ok,
    status: ok ? 'pass' : 'fail',
    blocker: false,
    summary: ok ? 'Native SwiftUI Canvas sprite-sheet animation source exists and is smoke-tested.' : 'Native sprite-sheet animation source is incomplete.',
    evidence: animationPath,
    details: {
      package: packagePath,
      smoke: smokePath,
      ui: uiPath,
      reviewManifest: reviewManifestPath,
      nativeSheetsManifest: nativeSheetsPath,
      hasManifest: /QwishSpriteSheetManifest: Codable/.test(animation),
      hasCanvas: /Canvas/.test(animation),
      hasTimeline: /TimelineView\(\.animation\)/.test(animation),
      hasPadding: /padding/.test(animation),
      hasRenderContract: /QwishAnimationRenderContract/.test(animation)
        && /maxSpritePointSize:\s*CGFloat\s*=\s*112/.test(animation)
        && /maxSpriteScale:\s*CGFloat\s*=\s*1\.12/.test(animation),
      hasPixelSnapAndNearest: /interpolation\(\.none\)/.test(animation)
        && /snapToDevicePixel/.test(animation)
        && /snappedFrameSourceRect/.test(animation)
        && /@Environment\(\\\.displayScale\)/.test(animation),
      hasReducedMotion: /reducedMotion/.test(animation),
      hasRemoteAssetLoader: /QwishRemoteSpriteSheetLoader/.test(animation),
      fullCreatureCoverage,
      availableCreatureCount: availableCreatureIds.length,
      nativeAnimationCount: nativeAnimationIds.length,
      hasReviewManifest: /"bundleIdentifier": "com\.qwish\.petparadise"/.test(reviewManifest)
        && /"renderQualityContract"/.test(reviewManifest)
        && /"maxSpritePointSize": 112/.test(reviewManifest)
        && /"maxSpriteScale": 1\.12/.test(reviewManifest)
        && /"ios-animation-gacha"/.test(reviewManifest),
    },
  });
}

async function nativeGameDataSourceGate() {
  const servicePath = path.join(ROOT, 'ios-native/Sources/QwishCore/QwishGameService.swift');
  const modelsPath = path.join(ROOT, 'ios-native/Sources/QwishCore/QwishModels.swift');
  const viewModelPath = path.join(ROOT, 'ios-native/Sources/QwishUI/QwishGameDashboardViewModel.swift');
  const uiPath = path.join(ROOT, 'ios-native/Sources/QwishUI/QwishNativeScreens.swift');
  const smokePath = path.join(ROOT, 'ios-native/Sources/QwishUISmoke/main.swift');
  const service = await readTextIfExists(servicePath);
  const models = await readTextIfExists(modelsPath);
  const viewModel = await readTextIfExists(viewModelPath);
  const ui = await readTextIfExists(uiPath);
  const smoke = await readTextIfExists(smokePath);
  const endpoints = ['/api/pokemon', '/api/wild/state', '/api/gacha/info', '/api/star-shop/products'];
  const missingEndpoints = endpoints.filter(endpoint => !service.includes(endpoint));
  const ok = /QwishGameService/.test(service)
    && /QwishGameDashboard/.test(service)
    && /apiClient\.currentUser/.test(service)
    && /QwishOwnedPet: Codable/.test(models)
    && /QwishWildStateResponse: Codable/.test(models)
    && /QwishGachaInfoResponse: Codable/.test(models)
    && /QwishStarShopProductsResponse: Codable/.test(models)
    && /QwishGameDashboardViewModel: ObservableObject/.test(viewModel)
    && /refreshAll\(\) async/.test(viewModel)
    && /@StateObject private var gameData/.test(ui)
    && /QwishHomeView\(\s*gameData: gameData,/.test(ui)
    && /QwishWarehouseView\(\s*gameData: gameData,/.test(ui)
    && /QwishWildView\(\s*gameData: gameData,/.test(ui)
    && /QwishGachaView\(\s*gameData: gameData,/.test(ui)
    && /QwishShopView\(gameData: gameData, storeKit: storeKit/.test(ui)
    && /QwishGameDashboardViewModel/.test(smoke)
    && missingEndpoints.length === 0;
  return gate({
    id: 'ios-native-game-data-source',
    checklist: [8, 9, 10, 11, 12],
    ok,
    status: ok ? 'pass' : 'fail',
    blocker: false,
    summary: ok ? 'SwiftUI native screens have game API service/view-model data flow source.' : 'SwiftUI native game data flow source is incomplete.',
    evidence: servicePath,
    details: {
      models: modelsPath,
      viewModel: viewModelPath,
      ui: uiPath,
      smoke: smokePath,
      missingEndpoints,
    },
  });
}

async function storeKitSourceGate() {
  const storeKitPath = path.join(ROOT, 'ios-native/Sources/QwishCore/QwishStoreKitService.swift');
  const storeKitViewModelPath = path.join(ROOT, 'ios-native/Sources/QwishUI/QwishStoreKitViewModel.swift');
  const uiPath = path.join(ROOT, 'ios-native/Sources/QwishUI/QwishNativeScreens.swift');
  const smokePath = path.join(ROOT, 'ios-native/Sources/QwishCoreSmoke/main.swift');
  const uiSmokePath = path.join(ROOT, 'ios-native/Sources/QwishUISmoke/main.swift');
  const readmePath = path.join(ROOT, 'ios-native/README.md');
  const backendPath = path.join(ROOT, 'server/routes/payment-callbacks.mjs');
  const verifierPath = path.join(ROOT, 'server/store/apple-iap-verifier.mjs');
  const source = await readTextIfExists(storeKitPath);
  const viewModel = await readTextIfExists(storeKitViewModelPath);
  const ui = await readTextIfExists(uiPath);
  const smoke = await readTextIfExists(smokePath);
  const uiSmoke = await readTextIfExists(uiSmokePath);
  const readme = await readTextIfExists(readmePath);
  const backend = await readTextIfExists(backendPath);
  const verifier = await readTextIfExists(verifierPath);
  const productIds = [
    'com.qwish.membership.v1',
    'com.qwish.membership.v2',
    'com.qwish.membership.v3',
    'com.qwish.coin_pack.',
    'com.qwish.starshop.set.',
    'com.qwish.item.rename_card',
  ];
  const missingProducts = productIds.filter(id => !source.includes(id));
  const ok = /import StoreKit/.test(source)
    && /QwishStoreKitService/.test(source)
    && /Product\.products/.test(source)
    && /purchaseAndVerify/.test(source)
    && /Transaction\.currentEntitlements/.test(source)
    && /Transaction\.updates/.test(source)
    && /verification\.jwsRepresentation/.test(source)
    && /\.appAccountToken\(appAccountToken\)/.test(source)
    && /guard let backend = try await verifyWithBackend\(orderId: orderId, transaction: verified\), backend\.ok else/.test(source)
    && /verifyAppleIAP/.test(source)
    && /QwishAppleIAPOrderKind/.test(source)
    && /createAppleIAPOrder/.test(source)
    && /createMembershipAppleIAPOrder/.test(source)
    && /createCoinPackAppleIAPOrder/.test(source)
    && /createStarShopSetAppleIAPOrder/.test(source)
    && /createRenameCardAppleIAPOrder/.test(source)
    && /paymentProvider: String = "apple-iap"/.test(source)
    && /purchase\(_ product: Product, for kind: QwishAppleIAPOrderKind\)/.test(source)
    && /QwishStoreKitViewModel/.test(viewModel)
    && /loadProducts/.test(viewModel)
    && /restorePurchases/.test(viewModel)
    && /startTransactionListener/.test(viewModel)
    && /confirmTransactionWithBackend/.test(viewModel)
    && /storeKitService\.purchase\(product, for: kind\)/.test(viewModel)
    && /storeKit\.startTransactionListener\(\)/.test(ui)
    && /QwishStoreKitProductsSection/.test(ui)
    && /QwishIAPActionRow/.test(ui)
    && /\.membership\(tier:/.test(ui)
    && /\.coinPack\(quantity:/.test(ui)
    && /QwishAppleIAPOrderKind\.starShopSet|\.starShopSet\(setId:/.test(ui)
    && /\.renameCard/.test(ui)
    && /\/api\/payment\/callback\/apple-iap/.test(source)
    && /verifyAppleSignedTransaction/.test(backend)
    && /appleAppAccountToken/.test(backend)
    && !/verifyReceipt|IAP_SHARED_SECRET|receiptData/.test(backend)
    && /@apple\/app-store-server-library/.test(verifier)
    && /verifyAndDecodeTransaction/.test(verifier)
    && /testAppleIAPVerificationRequest/.test(smoke)
    && /testIapProductCatalog/.test(smoke)
    && /QwishStoreKitViewModel/.test(uiSmoke)
    && /star-shop-common.*com\.qwish\.starshop\.set\.common/s.test(uiSmoke)
    && /StoreKit 2 product/.test(readme)
    && missingProducts.length === 0;
  return gate({
    id: 'ios-storekit-source',
    checklist: [13, 14, 15, 16],
    ok,
    status: ok ? 'pass' : 'fail',
    blocker: false,
    summary: ok ? 'StoreKit 2 product/purchase/restore/backend verification source exists.' : 'StoreKit 2 native source is incomplete.',
    evidence: storeKitPath,
    details: {
      smoke: smokePath,
      uiSmoke: uiSmokePath,
      viewModel: storeKitViewModelPath,
      ui: uiPath,
      readme: readmePath,
      backend: backendPath,
      verifier: verifierPath,
      hasProductFetch: /Product\.products/.test(source),
      hasPurchase: /purchaseAndVerify/.test(source),
      hasNativePurchaseFlow: /QwishAppleIAPOrderKind/.test(source) && /createAppleIAPOrder/.test(source) && /purchase\(_ product: Product, for kind: QwishAppleIAPOrderKind\)/.test(source),
      hasAppleIAPOnlyOrderCreation: /paymentProvider: String = "apple-iap"/.test(source),
      hasStoreKitViewModel: /QwishStoreKitViewModel/.test(viewModel),
      hasStoreKitShopUi: /QwishStoreKitProductsSection/.test(ui) && /QwishIAPActionRow/.test(ui),
      hasEntitlements: /Transaction\.currentEntitlements/.test(source),
      hasTransactionUpdates: /Transaction\.updates/.test(source),
      transactionFinishRequiresBackend: /guard let backend = try await verifyWithBackend\(orderId: orderId, transaction: verified\), backend\.ok else/.test(source),
      transactionListenerWired: /startTransactionListener/.test(viewModel) && /storeKit\.startTransactionListener\(\)/.test(ui),
      hasBackendVerification: /\/api\/payment\/callback\/apple-iap/.test(source)
        && /verifyAppleSignedTransaction/.test(backend)
        && /verifyAndDecodeTransaction/.test(verifier),
      missingProducts,
    },
  });
}

async function accountDeletionSourceGate() {
  const routePath = path.join(ROOT, 'server/routes/routes-account.mjs');
  const apiPath = path.join(ROOT, 'ios-native/Sources/QwishCore/QwishAPIClient.swift');
  const authPath = path.join(ROOT, 'ios-native/Sources/QwishCore/QwishAuthService.swift');
  const modelsPath = path.join(ROOT, 'ios-native/Sources/QwishCore/QwishModels.swift');
  const sessionPath = path.join(ROOT, 'ios-native/Sources/QwishUI/QwishSessionViewModel.swift');
  const uiPath = path.join(ROOT, 'ios-native/Sources/QwishUI/QwishNativeScreens.swift');
  const smokePath = path.join(ROOT, 'ios-native/Sources/QwishCoreSmoke/main.swift');
  const route = await readTextIfExists(routePath);
  const api = await readTextIfExists(apiPath);
  const auth = await readTextIfExists(authPath);
  const models = await readTextIfExists(modelsPath);
  const session = await readTextIfExists(sessionPath);
  const ui = await readTextIfExists(uiPath);
  const smoke = await readTextIfExists(smokePath);
  const ok = /DELETE_RETENTION_DAYS = 30/.test(route)
    && /user-delete-account-request/.test(route)
    && /user-delete-account-cancel/.test(route)
    && /\/api\/user\/delete-account/.test(api)
    && /\/api\/user\/delete-account\/status/.test(api)
    && /\/api\/user\/delete-account\/cancel/.test(api)
    && /requestDeleteAccount/.test(auth)
    && /cancelDeleteAccount/.test(auth)
    && /deleteAccountStatus/.test(auth)
    && /QwishDeleteAccountResponse: Codable/.test(models)
    && /QwishDeleteAccountStatusResponse: Codable/.test(models)
    && /deleteAccountStatus/.test(session)
    && /requestDeleteAccount/.test(session)
    && /cancelDeleteAccount/.test(session)
    && /申请删除账号/.test(ui)
    && /撤销删除请求/.test(ui)
    && /testAccountDeletionRequests/.test(smoke);
  return gate({
    id: 'ios-account-deletion-source',
    checklist: [21, 24, 25],
    ok,
    status: ok ? 'pass' : 'fail',
    blocker: false,
    summary: ok ? 'In-app account deletion request/cancel source exists for iOS review.' : 'In-app account deletion source is incomplete.',
    evidence: routePath,
    details: {
      api: apiPath,
      auth: authPath,
      models: modelsPath,
      session: sessionPath,
      ui: uiPath,
      smoke: smokePath,
      retentionDays: /DELETE_RETENTION_DAYS = 30/.test(route) ? 30 : null,
    },
  });
}

async function evidenceGate({ id, checklist, file, label, required, validate }) {
  if (!file) {
    return gate({
      id,
      checklist,
      ok: false,
      summary: `Missing ${label} evidence.`,
      details: { required },
    });
  }
  try {
    const payload = await readJson(file);
    const result = validate(payload);
    return gate({
      id,
      checklist,
      ok: result.ok,
      status: result.ok ? 'pass' : 'fail',
      summary: result.ok ? `${label} evidence is present.` : `${label} evidence is incomplete.`,
      evidence: file,
      details: { ...result.details, errors: payload.errors || [] },
    });
  } catch (err) {
    return gate({
      id,
      checklist,
      ok: false,
      status: 'fail',
      summary: `${label} evidence could not be parsed.`,
      evidence: file,
      details: { error: err.message },
    });
  }
}

async function collectIosLaunchGate(args = {}) {
  const evidenceFiles = {
    nativeUiEvidence: args.nativeUiEvidence || await latestEvidence('ios-native-ui-evidence-'),
    storekitEvidence: args.storekitEvidence || await latestEvidence('ios-storekit-evidence-'),
    animationEvidence: args.animationEvidence || await latestEvidence('ios-animation-evidence-'),
    appStoreEvidence: args.appStoreEvidence || await latestEvidence('ios-app-store-evidence-'),
    swiftpmSmoke: await latestEvidence('ios-swiftpm-smoke-'),
    xcodeDiagnostics: await latestEvidence('ios-xcode-diagnostics-'),
    storekitDiagnostics: await latestEvidence('ios-storekit-diagnostics-'),
    animationDiagnostics: await latestEvidence('ios-animation-diagnostics-'),
    appStoreDiagnostics: await latestEvidence('ios-app-store-diagnostics-'),
  };
  const swiftPmSmokeSummary = summarizeSwiftPmSmoke(
    await readJsonIfExists(evidenceFiles.swiftpmSmoke),
    evidenceFiles.swiftpmSmoke,
  );
  const xcodeDiagnosticsSummary = summarizeXcodeDiagnostics(
    await readJsonIfExists(evidenceFiles.xcodeDiagnostics),
    evidenceFiles.xcodeDiagnostics,
  );
  const storekitDiagnosticsSummary = summarizeStoreKitDiagnostics(
    await readJsonIfExists(evidenceFiles.storekitDiagnostics),
    evidenceFiles.storekitDiagnostics,
  );
  const animationDiagnosticsSummary = summarizeAnimationDiagnostics(
    await readJsonIfExists(evidenceFiles.animationDiagnostics),
    evidenceFiles.animationDiagnostics,
  );
  const appStoreDiagnosticsSummary = summarizeAppStoreDiagnostics(
    await readJsonIfExists(evidenceFiles.appStoreDiagnostics),
    evidenceFiles.appStoreDiagnostics,
  );
  const gates = [
    await nativePolicyGate(),
    await swiftCoreGate(),
    await noWrapperSourceGate(),
    await swiftUiSourceGate(),
    await swiftUiAppEntrySourceGate(),
    await xcodeProjectSourceGate(),
    await nativeSessionSourceGate(),
    await nativeGameDataSourceGate(),
    await storeKitSourceGate(),
    await nativeAnimationSourceGate(),
    await accountDeletionSourceGate(),
    await evidenceGate({
      id: 'ios-native-ui',
      checklist: [8, 9, 10, 11, 12],
      file: evidenceFiles.nativeUiEvidence,
      label: 'SwiftUI native screen',
      required: ['SwiftUI app shell', 'login/register', 'home', 'warehouse', 'wild', 'gacha', 'shop', 'profile', 'no WebView main shell'],
      validate(payload) {
        const screens = payload.screens || {};
        const requiredScreens = ['login', 'home', 'warehouse', 'wild', 'gacha', 'shop', 'profile'];
        const missingScreens = requiredScreens.filter(name => screens[name] !== true);
        const xcodeProjectOk = payload.xcodeProject?.ok === true;
        const nativeUiReadiness = payload.nativeUiReadiness || {};
        const nativeDeliveryAudit = payload.nativeDeliveryAudit || {};
        const nativeDeliveryAuditOk = nativeDeliveryAudit.ok === true;
        const ok = payload.ok === true
          && payload.noWebViewWrapper === true
          && nativeDeliveryAuditOk
          && xcodeProjectOk
          && missingScreens.length === 0
          && nativeUiReadiness.ok === true;
        return {
          ok,
          details: {
            noWebViewWrapper: payload.noWebViewWrapper === true,
            nativeDeliveryAuditOk,
            nativeDeliveryAudit: {
              ok: nativeDeliveryAuditOk,
              checks: nativeDeliveryAudit.checks || {},
              scannedFiles: nativeDeliveryAudit.scannedFiles || [],
              scannedDependencyFiles: nativeDeliveryAudit.scannedDependencyFiles || [],
              forbiddenWrapperMatches: nativeDeliveryAudit.forbiddenWrapperMatches || [],
              forbiddenDependencyMatches: nativeDeliveryAudit.forbiddenDependencyMatches || [],
              evidenceFiles: nativeDeliveryAudit.evidenceFiles || {},
              errors: nativeDeliveryAudit.errors || [],
            },
            xcodeProjectOk,
            xcodeProject: payload.xcodeProject || null,
            swiftPmSmoke: swiftPmSmokeSummary,
            xcodeDiagnostics: xcodeDiagnosticsSummary,
            missingScreens,
            nativeUiReadiness: {
              file: nativeUiReadiness.file || null,
              ok: nativeUiReadiness.ok === true,
              checks: nativeUiReadiness.checks || {},
              defects: nativeUiReadiness.defects || {},
              errors: nativeUiReadiness.errors || [],
            },
          },
        };
      },
    }),
    await evidenceGate({
      id: 'ios-storekit',
      checklist: [13, 14, 15, 16],
      file: evidenceFiles.storekitEvidence,
      label: 'StoreKit 2 sandbox purchase',
      required: ['StoreKit 2 product fetch', 'membership purchase', 'coin pack purchase', 'star shop purchase', 'restore purchases', 'backend Apple IAP verification', 'StoreKit launch readiness attestation'],
      validate(payload) {
        const requiredProducts = [
          'com.qwish.membership.v1',
          'com.qwish.coin_pack',
          'com.qwish.starshop.set',
          'com.qwish.item.rename_card',
        ];
        const productIds = Array.isArray(payload.productIds) ? payload.productIds : [];
        const missingProducts = requiredProducts.filter(prefix => !productIds.some(id => String(id).startsWith(prefix)));
        const productCatalogOk = payload.source?.productCatalog?.ok === true;
        const localStoreKitConfigOk = payload.source?.localStoreKitConfig?.ok === true;
        const storeKitReadiness = payload.storeKitReadiness || {};
        const ok = payload.ok === true
          && payload.storeKit2 === true
          && productCatalogOk
          && localStoreKitConfigOk
          && payload.sandboxPurchase === true
          && payload.restorePurchase === true
          && payload.backendVerified === true
          && storeKitReadiness.ok === true
          && missingProducts.length === 0;
        return {
          ok,
          details: {
            storeKit2: payload.storeKit2 === true,
            productCatalogOk,
            localStoreKitConfigOk,
            localStoreKitConfig: payload.source?.localStoreKitConfig || null,
            sandboxPurchase: payload.sandboxPurchase === true,
            restorePurchase: payload.restorePurchase === true,
            backendVerified: payload.backendVerified === true,
            storeKitReadiness: {
              file: storeKitReadiness.file || null,
              ok: storeKitReadiness.ok === true,
              checks: storeKitReadiness.checks || {},
              defects: storeKitReadiness.defects || {},
              errors: storeKitReadiness.errors || [],
            },
            swiftPmSmoke: swiftPmSmokeSummary,
            storekitDiagnostics: storekitDiagnosticsSummary,
            missingProducts,
          },
        };
      },
    }),
    await evidenceGate({
      id: 'ios-native-animation',
      checklist: [17, 18, 19],
      file: evidenceFiles.animationEvidence,
      label: 'native animation',
      required: ['SpriteKit or SwiftUI Canvas renderer', 'sprite sheet manifest', '0 GIF in iOS bundle', 'movement/capture/PK/gacha visual review'],
      validate(payload) {
        const reviewed = payload.reviewed || {};
        const requiredReviews = ['movement', 'capture', 'battle', 'gacha'];
        const missingReviews = requiredReviews.filter(name => reviewed[name] !== true);
        const reviewManifestOk = payload.reviewManifest?.ok === true;
        const ok = payload.ok === true
          && ['SpriteKit', 'SwiftUI Canvas', 'Metal'].includes(payload.renderer)
          && reviewManifestOk
          && payload.spriteSheet === true
          && payload.noGifInBundle === true
          && missingReviews.length === 0;
        return {
          ok,
          details: {
            renderer: payload.renderer || null,
            reviewManifestOk,
            reviewManifest: payload.reviewManifest || null,
            spriteSheet: payload.spriteSheet === true,
            noGifInBundle: payload.noGifInBundle === true,
            missingReviews,
            swiftPmSmoke: swiftPmSmokeSummary,
            animationDiagnostics: animationDiagnosticsSummary,
          },
        };
      },
    }),
    await evidenceGate({
      id: 'ios-app-store-assets',
      checklist: [20, 21, 22, 23, 24, 25],
      file: evidenceFiles.appStoreEvidence,
      label: 'App Store submission asset',
      required: ['1024 icon', 'launch screen', 'native Xcode asset catalog', 'iPhone screenshots', 'iPad screenshots', 'privacy labels', 'review notes', 'account deletion', 'minor protection disclosures'],
      validate(payload) {
        const requiredFlags = ['icon1024', 'launchScreen', 'nativeAssetCatalog', 'screenshots', 'ipadScreenshots', 'privacyLabels', 'reviewNotes', 'accountDeletion', 'minorProtection'];
        const missingFlags = requiredFlags.filter(name => payload[name] !== true);
        const ok = payload.ok === true && missingFlags.length === 0;
        return { ok, details: { missingFlags, appStoreDiagnostics: appStoreDiagnosticsSummary } };
      },
    }),
  ];
  const blockers = gates.filter(item => item.blocker);
  const report = {
    ok: blockers.length === 0,
    status: blockers.length === 0 ? 'go' : 'no-go',
    generatedAt: new Date().toISOString(),
    summary: {
      totalGates: gates.length,
      passed: gates.filter(item => item.ok).length,
      blockers: blockers.length,
      blockerIds: blockers.map(item => item.id),
    },
    evidenceFiles,
    gates,
  };
  if (args.report) {
    await mkdir(path.dirname(args.report), { recursive: true });
    await writeFile(args.report, `${JSON.stringify(report, null, 2)}\n`);
  }
  return report;
}

export { collectIosLaunchGate };

if (import.meta.url === `file://${process.argv[1]}`) {
  (async () => {
    try {
      const args = parseArgs(process.argv.slice(2));
      if (args.help) {
        console.log(usage());
        return;
      }
      const report = await collectIosLaunchGate(args);
      if (args.json) console.log(JSON.stringify(report, null, 2));
      else {
        console.log(`[${report.status.toUpperCase()}] iOS launch gate: ${report.summary.passed}/${report.summary.totalGates} passed`);
        if (report.summary.blockerIds.length) console.log(`Blockers: ${report.summary.blockerIds.join(', ')}`);
      }
      process.exitCode = report.ok ? 0 : 1;
    } catch (err) {
      console.error(`[ios-launch-gate] ${err?.message || err}`);
      process.exitCode = 1;
    }
  })();
}
