import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

async function runIosGate(args) {
  const child = spawn(process.execPath, ['scripts/ios-launch-gate.mjs', ...args], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', d => { stdout += d; });
  child.stderr.on('data', d => { stderr += d; });
  const code = await new Promise(resolve => child.once('exit', resolve));
  return { code, stdout, stderr };
}

test('iOS launch gate documents the native route and defaults to latest evidence', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const checklist = await readFile(path.join(root, 'docs/IOS_LAUNCH_CHECKLIST.md'), 'utf8');
  const adr = await readFile(path.join(root, 'docs/ADR-IOS-NATIVE-APP-2026-06-04.md'), 'utf8');
  const readme = await readFile(path.join(root, 'ios-native/README.md'), 'utf8');
  const script = await readFile(path.join(root, 'scripts/ios-launch-gate.mjs'), 'utf8');

  assert.equal(pkg.scripts['ios:gate'], 'node scripts/ios-launch-gate.mjs');
  assert.match(checklist, /30 条全打勾才能进入 TestFlight/);
  assert.match(checklist, /WebView \/ Capacitor 包壳只能作为临时 QA 预览/);
  assert.match(checklist, /ios-storekit-evidence/);
  assert.match(adr, /npm run ios:gate/);
  assert.match(readme, /Launch readiness/);
  assert.match(script, /import\\s\+WebKit\|WKWebView\|UIWebView\|Capacitor/);
  assert.match(script, /WKNavigationDelegate\|WKUIDelegate\|WKScriptMessageHandler/);
  assert.match(script, /WebViewRepresentable\|WebContainerView/);
  assert.match(script, /WebKit\\.framework\|SafariServices\\.framework/);
  assert.match(script, /forbiddenProject = .*capacitor-ios.*cordova-ios.*CordovaLib/s);
  assert.match(script, /QwishNative\.xcodeproj\/project\.pbxproj/);
  assert.match(script, /StoreKit 2 sandbox purchase/);
  assert.match(script, /ios-swiftui-source/);
  assert.match(script, /QwishNativeCaptureTargetRegistry/);
  assert.match(script, /missingCaptureTargets/);
  assert.match(script, /shop-coins/);
  assert.match(script, /QWISH_CAPTURE_TARGET/);
  assert.match(script, /captureTargetLaunchSupported/);
  assert.match(script, /ios-swiftui-app-entry-source/);
  assert.match(script, /ios-xcode-project-source/);
  assert.match(script, /ios-native-session-source/);
  assert.match(script, /ios-native-game-data-source/);
  assert.match(script, /nativeDeliveryAuditOk/);
  assert.match(script, /nativeDeliveryAudit\.ok === true/);
  assert.match(script, /xcodeDiagnostics/);
  assert.match(script, /summarizeXcodeDiagnostics/);
  assert.match(script, /storekitDiagnostics/);
  assert.match(script, /summarizeStoreKitDiagnostics/);
  assert.match(script, /animationDiagnostics/);
  assert.match(script, /summarizeAnimationDiagnostics/);
  assert.match(script, /ios-swiftpm-smoke-/);
  assert.match(script, /summarizeSwiftPmSmoke/);
  assert.match(script, /replacesXcodeEvidence: false/);
  assert.match(script, /ios-storekit-source/);
  assert.match(script, /ios-native-animation-source/);
  assert.match(script, /QwishAnimationReviewManifest\.json/);
  assert.match(script, /ios-account-deletion-source/);

  const help = await runIosGate(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /ios-launch-gate\.mjs/);
  assert.match(help.stdout, /default latest docs\/prelaunch\/ios-native-ui-evidence/);

  const result = await runIosGate(['--json']);
  assert.notEqual(result.code, 0);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.ok, false);
  assert.equal(payload.status, 'no-go');
  assert.ok(payload.summary.blockerIds.includes('ios-native-ui'));
  assert.ok(payload.summary.blockerIds.includes('ios-storekit'));
  assert.ok(payload.summary.blockerIds.includes('ios-native-animation'));
  assert.ok(payload.summary.blockerIds.includes('ios-app-store-assets'));
  assert.match(payload.evidenceFiles.nativeUiEvidence, /docs\/prelaunch\/ios-native-ui-evidence-\d{4}-\d{2}-\d{2}\.json$/);
  assert.match(payload.evidenceFiles.storekitEvidence, /docs\/prelaunch\/ios-storekit-evidence-\d{4}-\d{2}-\d{2}\.json$/);
  assert.match(payload.evidenceFiles.animationEvidence, /docs\/prelaunch\/ios-animation-evidence-\d{4}-\d{2}-\d{2}\.json$/);
  assert.match(payload.evidenceFiles.appStoreEvidence, /docs\/prelaunch\/ios-app-store-evidence-\d{4}-\d{2}-\d{2}\.json$/);
  assert.match(payload.evidenceFiles.xcodeDiagnostics, /docs\/prelaunch\/ios-xcode-diagnostics-\d{4}-\d{2}-\d{2}\.json$/);
  assert.match(payload.evidenceFiles.storekitDiagnostics, /docs\/prelaunch\/ios-storekit-diagnostics-\d{4}-\d{2}-\d{2}\.json$/);
  assert.match(payload.evidenceFiles.animationDiagnostics, /docs\/prelaunch\/ios-animation-diagnostics-\d{4}-\d{2}-\d{2}\.json$/);
  assert.match(payload.evidenceFiles.appStoreDiagnostics, /docs\/prelaunch\/ios-app-store-diagnostics-\d{4}-\d{2}-\d{2}\.json$/);
  assert.match(payload.evidenceFiles.swiftpmSmoke, /docs\/prelaunch\/ios-swiftpm-smoke-\d{4}-\d{2}-\d{2}\.json$/);
  assert.equal(payload.gates.find(g => g.id === 'ios-native-policy').ok, true);
  assert.equal(payload.gates.find(g => g.id === 'ios-swift-core').ok, true);
  const noWrapperGate = payload.gates.find(g => g.id === 'ios-no-webview-wrapper-source');
  assert.equal(noWrapperGate.ok, true);
  assert.deepEqual(noWrapperGate.details.matches, []);
  assert.ok(noWrapperGate.details.projectFiles.includes('package.json'));
  assert.ok(noWrapperGate.details.projectFiles.includes('ios-native/QwishNative.xcodeproj/project.pbxproj'));
  const swiftUiSourceGate = payload.gates.find(g => g.id === 'ios-swiftui-source');
  assert.equal(swiftUiSourceGate.ok, true);
  assert.deepEqual(swiftUiSourceGate.details.missingScreens, []);
  assert.deepEqual(swiftUiSourceGate.details.missingCaptureTargets, []);
  assert.equal(swiftUiSourceGate.details.captureTargetCount, 12);
  assert.equal(swiftUiSourceGate.details.hasCaptureTargetRouting, true);
  assert.equal(payload.gates.find(g => g.id === 'ios-swiftui-app-entry-source').ok, true);
  assert.equal(payload.gates.find(g => g.id === 'ios-swiftui-app-entry-source').details.captureTargetLaunchSupported, true);
  assert.equal(payload.gates.find(g => g.id === 'ios-xcode-project-source').ok, true);
  assert.equal(payload.gates.find(g => g.id === 'ios-native-session-source').ok, true);
  assert.equal(payload.gates.find(g => g.id === 'ios-native-game-data-source').ok, true);
  assert.equal(payload.gates.find(g => g.id === 'ios-storekit-source').ok, true);
  assert.equal(payload.gates.find(g => g.id === 'ios-native-animation-source').ok, true);
  assert.equal(payload.gates.find(g => g.id === 'ios-account-deletion-source').ok, true);
  const appStoreGate = payload.gates.find(g => g.id === 'ios-app-store-assets');
  assert.equal(appStoreGate.ok, false);
  assert.deepEqual(appStoreGate.details.missingFlags, ['screenshots', 'ipadScreenshots', 'reviewNotes']);
  assert.ok(appStoreGate.details.errors.some(error => /reviewer backend|tunnel|private\/local\/reserved/i.test(error)));
  assert.ok(appStoreGate.details.errors.includes('Review Notes evidence is incomplete'));
  assert.equal(appStoreGate.details.appStoreDiagnostics.available, true);
  assert.equal(appStoreGate.details.appStoreDiagnostics.ok, false);
  assert.equal(appStoreGate.details.appStoreDiagnostics.status, 'blocked');
  assert.equal(appStoreGate.details.appStoreDiagnostics.screenshots.iphone.valid, 0);
  assert.equal(appStoreGate.details.appStoreDiagnostics.screenshots.ipad.valid, 0);
  assert.equal(appStoreGate.details.appStoreDiagnostics.compliance.reviewNotes, false);
  assert.ok(appStoreGate.details.appStoreDiagnostics.recommendationCount >= 1);
  const nativeUiGate = payload.gates.find(g => g.id === 'ios-native-ui');
  assert.equal(nativeUiGate.details.nativeDeliveryAuditOk, true);
  assert.equal(nativeUiGate.details.nativeDeliveryAudit.ok, true);
  assert.equal(nativeUiGate.details.nativeDeliveryAudit.checks.xcodeNativeApplicationTarget, true);
  assert.equal(nativeUiGate.details.nativeDeliveryAudit.forbiddenWrapperMatches.length, 0);
  assert.ok(nativeUiGate.details.nativeDeliveryAudit.scannedFiles.includes('ios-native/QwishNative.xcodeproj/project.pbxproj'));
  assert.equal(nativeUiGate.details.xcodeDiagnostics.available, true);
  assert.equal(nativeUiGate.details.xcodeDiagnostics.ok, false);
  assert.equal(nativeUiGate.details.xcodeDiagnostics.status, 'blocked');
  assert.equal(nativeUiGate.details.xcodeDiagnostics.xcode.activeFullXcode, false);
  assert.equal(nativeUiGate.details.xcodeDiagnostics.screenshots.valid, 0);
  assert.equal(nativeUiGate.details.xcodeDiagnostics.screenshots.total, 15);
  assert.ok(nativeUiGate.details.xcodeDiagnostics.recommendationCount >= 1);
  assert.equal(nativeUiGate.details.swiftPmSmoke.available, true);
  assert.equal(nativeUiGate.details.swiftPmSmoke.ok, true);
  assert.equal(nativeUiGate.details.swiftPmSmoke.replacesXcodeEvidence, false);
  assert.equal(nativeUiGate.details.swiftPmSmoke.productsPassed, 4);
  assert.equal(nativeUiGate.details.swiftPmSmoke.productsTotal, 4);
  assert.equal(nativeUiGate.details.swiftPmSmoke.nativeDeliveryAuditOk, true);
  assert.equal(nativeUiGate.details.swiftPmSmoke.wrapperMatches, 0);
  const storekitGate = payload.gates.find(g => g.id === 'ios-storekit');
  assert.equal(storekitGate.details.swiftPmSmoke.ok, true);
  assert.equal(storekitGate.details.swiftPmSmoke.replacesStoreKitEvidence, false);
  assert.equal(storekitGate.details.storekitDiagnostics.available, true);
  assert.equal(storekitGate.details.storekitDiagnostics.ok, false);
  assert.equal(storekitGate.details.storekitDiagnostics.status, 'blocked');
  assert.equal(storekitGate.details.storekitDiagnostics.catalog.comparisonOk, true);
  assert.equal(storekitGate.details.storekitDiagnostics.reviews.valid, 0);
  assert.equal(storekitGate.details.storekitDiagnostics.reviews.total, 7);
  assert.ok(storekitGate.details.storekitDiagnostics.recommendationCount >= 1);
  const animationGate = payload.gates.find(g => g.id === 'ios-native-animation');
  assert.equal(animationGate.details.swiftPmSmoke.ok, true);
  assert.equal(animationGate.details.swiftPmSmoke.replacesAnimationEvidence, false);
  assert.equal(animationGate.details.animationDiagnostics.available, true);
  assert.equal(animationGate.details.animationDiagnostics.ok, false);
  assert.equal(animationGate.details.animationDiagnostics.status, 'blocked');
  assert.equal(animationGate.details.animationDiagnostics.reviewManifest.ok, true);
  assert.equal(animationGate.details.animationDiagnostics.source.noGifInBundle, true);
  assert.equal(animationGate.details.animationDiagnostics.reviews.valid, 0);
  assert.equal(animationGate.details.animationDiagnostics.reviews.total, 4);
  assert.ok(animationGate.details.animationDiagnostics.recommendationCount >= 1);
});

test('iOS launch gate can aggregate complete native launch evidence', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-ios-gate-'));
  const nativeUi = path.join(dir, 'ios-native-ui-evidence.json');
  const storekit = path.join(dir, 'ios-storekit-evidence.json');
  const animation = path.join(dir, 'ios-animation-evidence.json');
  const appStore = path.join(dir, 'ios-app-store-evidence.json');
  try {
    await writeFile(nativeUi, JSON.stringify({
      ok: true,
      noWebViewWrapper: true,
      nativeDeliveryAudit: {
        ok: true,
        checks: {
          xcodeNativeApplicationTarget: true,
          swiftUiMainEntry: true,
          localSwiftPackageLinked: true,
          nativeBundleConfiguration: true,
          noBundledWebEntry: true,
          noWrapperMarkersInNativeSources: true,
          requiredNativeScreensRegistered: true,
          requiredNativeCaptureTargetsRegistered: true,
          nativeCaptureTargetLaunchSupported: true,
          nativeIpadRegularSidebarLayout: true,
          workspacePresent: true,
        },
        scannedFiles: [
          'ios-native/QwishNative.xcodeproj/project.pbxproj',
          'ios-native/Sources/QwishApp/QwishApp.swift',
          'ios-native/Sources/QwishUI/QwishNativeScreens.swift',
        ],
        forbiddenWrapperMatches: [],
        evidenceFiles: {
          project: 'ios-native/QwishNative.xcodeproj/project.pbxproj',
          appEntry: 'ios-native/Sources/QwishApp/QwishApp.swift',
          uiScreens: 'ios-native/Sources/QwishUI/QwishNativeScreens.swift',
        },
        errors: [],
      },
      xcodeProject: {
        ok: true,
        schemes: ['Qwish'],
        targets: ['Qwish'],
      },
      screens: {
        login: true,
        home: true,
        warehouse: true,
        wild: true,
        gacha: true,
        shop: true,
        profile: true,
      },
      nativeUiReadiness: {
        ok: true,
        checks: {
          nativeSwiftUiConfirmed: true,
          noWebViewWrapperConfirmed: true,
          safeAreaAndNavigationConfirmed: true,
          loginSessionFlowConfirmed: true,
          apiBackedDataConfirmed: true,
          zodiacWildCaptureRuleVisible: true,
          gachaProbabilityDisclosureVisible: true,
          shopAppleIapDisclosureVisible: true,
          minorPaymentLimitVisible: true,
          shopGachaControlsVisible: true,
          ipadRegularSidebarConfirmed: true,
          screenshotsMatchNativeRun: true,
        },
        defects: {
          webViewOrBrowserPreview: false,
          croppedOrOverflowingLayout: false,
          missingCommerceDisclosure: false,
          missingZodiacRule: false,
          brokenImages: false,
          blurredWarehouseSprite: false,
          thirdPartyPaymentEntry: false,
          ipadPhoneScaledLayout: false,
          deadNavigationOrBackStack: false,
        },
      },
    }));
    await writeFile(storekit, JSON.stringify({
      ok: true,
      storeKit2: true,
      sandboxPurchase: true,
      restorePurchase: true,
      backendVerified: true,
      productIds: [
        'com.qwish.membership.v1',
        'com.qwish.membership.v2',
        'com.qwish.membership.v3',
        'com.qwish.coin_pack.100',
        'com.qwish.starshop.set.common',
        'com.qwish.item.rename_card',
      ],
      storeKitReadiness: {
        ok: true,
        checks: {
          appleIapOnlyConfirmed: true,
          noThirdPartyPaymentEntry: true,
          productFetchAllLaunchIdsConfirmed: true,
          membershipV1V2V3Purchased: true,
          coinPackDelivered: true,
          starShopSetDelivered: true,
          renameCardDelivered: true,
          restorePurchaseConfirmed: true,
          backendReceiptVerified: true,
          appStorePriceSourceConfirmed: true,
          minorPaymentLimitsVisible: true,
          fulfillmentIdempotencyReviewed: true,
        },
        defects: {
          thirdPartyPaymentEntry: false,
          walletOrTestPaymentEntry: false,
          missingMembershipTierPurchase: false,
          missingRestoreEvidence: false,
          receiptNotVerified: false,
          fulfillmentMismatch: false,
          duplicateFulfillment: false,
          priceSourceMismatch: false,
          missingMinorPaymentDisclosure: false,
        },
      },
      source: {
        productCatalog: { ok: true },
        localStoreKitConfig: { ok: true },
      },
    }));
    await writeFile(animation, JSON.stringify({
      ok: true,
      renderer: 'SpriteKit',
      reviewManifest: { ok: true },
      spriteSheet: true,
      noGifInBundle: true,
      reviewed: {
        movement: true,
        capture: true,
        battle: true,
        gacha: true,
      },
    }));
    await writeFile(appStore, JSON.stringify({
      ok: true,
      icon1024: true,
      launchScreen: true,
      nativeAssetCatalog: true,
      screenshots: true,
      ipadScreenshots: true,
      privacyLabels: true,
      reviewNotes: true,
      accountDeletion: true,
      minorProtection: true,
    }));

    const result = await runIosGate([
      '--native-ui-evidence', nativeUi,
      '--storekit-evidence', storekit,
      '--animation-evidence', animation,
      '--app-store-evidence', appStore,
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, true);
    assert.equal(payload.status, 'go');
    assert.equal(payload.summary.blockers, 0);
    assert.equal(payload.gates.every(g => g.ok), true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS launch gate refuses legacy native UI evidence without native delivery audit', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-ios-gate-legacy-native-ui-'));
  const nativeUi = path.join(dir, 'ios-native-ui-evidence.json');
  const storekit = path.join(dir, 'ios-storekit-evidence.json');
  const animation = path.join(dir, 'ios-animation-evidence.json');
  const appStore = path.join(dir, 'ios-app-store-evidence.json');
  try {
    await writeFile(nativeUi, JSON.stringify({
      ok: true,
      noWebViewWrapper: true,
      xcodeProject: {
        ok: true,
        schemes: ['Qwish'],
        targets: ['Qwish'],
      },
      screens: {
        login: true,
        home: true,
        warehouse: true,
        wild: true,
        gacha: true,
        shop: true,
        profile: true,
      },
      nativeUiReadiness: {
        ok: true,
        checks: {
          nativeSwiftUiConfirmed: true,
          noWebViewWrapperConfirmed: true,
          safeAreaAndNavigationConfirmed: true,
          loginSessionFlowConfirmed: true,
          apiBackedDataConfirmed: true,
          zodiacWildCaptureRuleVisible: true,
          gachaProbabilityDisclosureVisible: true,
          shopAppleIapDisclosureVisible: true,
          minorPaymentLimitVisible: true,
          shopGachaControlsVisible: true,
          ipadRegularSidebarConfirmed: true,
          screenshotsMatchNativeRun: true,
        },
        defects: {
          webViewOrBrowserPreview: false,
          croppedOrOverflowingLayout: false,
          missingCommerceDisclosure: false,
          missingZodiacRule: false,
          brokenImages: false,
          blurredWarehouseSprite: false,
          thirdPartyPaymentEntry: false,
          ipadPhoneScaledLayout: false,
          deadNavigationOrBackStack: false,
        },
      },
    }));
    await writeFile(storekit, JSON.stringify({
      ok: true,
      storeKit2: true,
      sandboxPurchase: true,
      restorePurchase: true,
      backendVerified: true,
      productIds: [
        'com.qwish.membership.v1',
        'com.qwish.membership.v2',
        'com.qwish.membership.v3',
        'com.qwish.coin_pack.100',
        'com.qwish.starshop.set.common',
        'com.qwish.item.rename_card',
      ],
      storeKitReadiness: {
        ok: true,
        checks: {
          appleIapOnlyConfirmed: true,
          noThirdPartyPaymentEntry: true,
          productFetchAllLaunchIdsConfirmed: true,
          membershipV1V2V3Purchased: true,
          coinPackDelivered: true,
          starShopSetDelivered: true,
          renameCardDelivered: true,
          restorePurchaseConfirmed: true,
          backendReceiptVerified: true,
          appStorePriceSourceConfirmed: true,
          minorPaymentLimitsVisible: true,
          fulfillmentIdempotencyReviewed: true,
        },
        defects: {
          thirdPartyPaymentEntry: false,
          walletOrTestPaymentEntry: false,
          missingMembershipTierPurchase: false,
          missingRestoreEvidence: false,
          receiptNotVerified: false,
          fulfillmentMismatch: false,
          duplicateFulfillment: false,
          priceSourceMismatch: false,
          missingMinorPaymentDisclosure: false,
        },
      },
      source: {
        productCatalog: { ok: true },
        localStoreKitConfig: { ok: true },
      },
    }));
    await writeFile(animation, JSON.stringify({
      ok: true,
      renderer: 'SpriteKit',
      reviewManifest: { ok: true },
      spriteSheet: true,
      noGifInBundle: true,
      reviewed: {
        movement: true,
        capture: true,
        battle: true,
        gacha: true,
      },
    }));
    await writeFile(appStore, JSON.stringify({
      ok: true,
      icon1024: true,
      launchScreen: true,
      nativeAssetCatalog: true,
      screenshots: true,
      ipadScreenshots: true,
      privacyLabels: true,
      reviewNotes: true,
      accountDeletion: true,
      minorProtection: true,
    }));

    const result = await runIosGate([
      '--native-ui-evidence', nativeUi,
      '--storekit-evidence', storekit,
      '--animation-evidence', animation,
      '--app-store-evidence', appStore,
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.deepEqual(payload.summary.blockerIds, ['ios-native-ui']);
    const nativeUiGate = payload.gates.find(g => g.id === 'ios-native-ui');
    assert.equal(nativeUiGate.ok, false);
    assert.equal(nativeUiGate.details.nativeDeliveryAuditOk, false);
    assert.deepEqual(nativeUiGate.details.nativeDeliveryAudit.checks, {});
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
