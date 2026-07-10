import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const requiredScreens = ['login', 'home', 'warehouse', 'wild', 'gacha', 'gacha-single', 'gacha-ten', 'shop', 'shop-membership', 'shop-coins', 'shop-starshop', 'profile'];
const requiredIpadScreens = ['home', 'gacha', 'shop'];
const appStoreScreenshotFixtureDir = path.join(root, 'test/fixtures/ios-app-store-screenshots');

async function runScript(args) {
  const child = spawn(process.execPath, ['scripts/collect-ios-native-ui-evidence.mjs', ...args], {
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

function tinyPngFixture() {
  return Buffer.from(
    '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6300010000050001a50d0a2d0000000049454e44ae426082',
    'hex',
  );
}

async function validScreenReviews(dir) {
  const entries = await Promise.all(requiredScreens.map(async screen => {
    const screenshotBytes = await readFile(path.join(dir, `ios-native-ui-${screen}.png`));
    return [screen, {
      reviewed: true,
      screenshotSha256: createHash('sha256').update(screenshotBytes).digest('hex'),
      operatorNote: `${screen} native UI screenshot was reviewed for launch readiness.`,
    }];
  }));
  return Object.fromEntries(entries);
}

async function validIpadScreenReviews(dir) {
  const entries = await Promise.all(requiredIpadScreens.map(async screen => {
    const screenshotBytes = await readFile(path.join(dir, `ios-native-ui-ipad-${screen}.png`));
    return [screen, {
      reviewed: true,
      screenshotSha256: createHash('sha256').update(screenshotBytes).digest('hex'),
      operatorNote: `${screen} iPad regular native UI screenshot was reviewed for launch readiness.`,
    }];
  }));
  return Object.fromEntries(entries);
}

async function writeAllScreenshotFixtures(dir, fixtureForScreen) {
  await Promise.all([
    ...requiredScreens.map(async screen => (
      writeFile(path.join(dir, `ios-native-ui-${screen}.png`), await fixtureForScreen('compact', screen))
    )),
    ...requiredIpadScreens.map(async screen => (
      writeFile(path.join(dir, `ios-native-ui-ipad-${screen}.png`), await fixtureForScreen('ipad', screen))
    )),
  ]);
}

async function validNativeUiReadiness(dir, overrides = {}) {
  return {
    ok: true,
    reviewer: 'NG',
    device: 'iPhone 15 Pro Simulator / iOS 18',
    baseUrl: 'https://qwish.example.com',
    reviewedAt: '2026-06-05T04:30:00.000Z',
    requiredNativeRunMetadata: [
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
    ],
    nativeRun: {
      nativeRunSessionId: 'native-ui-run-20260605-0430',
      device: 'iPhone 15 Pro Simulator / iOS 18',
      baseUrl: 'https://qwish.example.com',
      appBuild: '1.0.0 (100)',
      appCommit: 'abcdef1234567890',
      screenshotSet: dir,
      startedAt: '2026-06-05T04:00:00.000Z',
      completedAt: '2026-06-05T04:30:00.000Z',
      sameNativeRunConfirmed: true,
      allScreenshotsFromSameRunConfirmed: true,
    },
    screenshots: Object.fromEntries(requiredScreens.map(screen => [screen, `ios-native-ui-${screen}.png`])),
    ipadScreenshots: Object.fromEntries(requiredIpadScreens.map(screen => [screen, `ios-native-ui-ipad-${screen}.png`])),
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
    screenReviews: await validScreenReviews(dir),
    ipadScreenReviews: await validIpadScreenReviews(dir),
    ...overrides,
  };
}

async function writeNativeUiReadiness(dir, overrides = {}) {
  await writeFile(
    path.join(dir, 'ios-native-ui-launch-readiness.json'),
    `${JSON.stringify(await validNativeUiReadiness(dir, overrides), null, 2)}\n`,
  );
}

test('iOS native UI evidence command documents source checks but refuses missing screenshots', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const checklist = await readFile(path.join(root, 'docs/IOS_LAUNCH_CHECKLIST.md'), 'utf8');
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const releaseNotes = await readFile(path.join(root, 'docs/RELEASE_NOTES_v1.0.md'), 'utf8');
  const script = await readFile(path.join(root, 'scripts/collect-ios-native-ui-evidence.mjs'), 'utf8');

  assert.equal(pkg.scripts['ios:native-ui-evidence'], 'node scripts/collect-ios-native-ui-evidence.mjs');
  assert.match(checklist, /ios:native-ui-evidence/);
  assert.match(checklist, /ios-native-ui-launch-readiness\.json/);
    assert.match(checklist, /screenReviews/);
    assert.match(checklist, /PNG sha256/);
    assert.match(checklist, /nativeRun/);
    assert.match(checklist, /同一个原生设备\/模拟器运行|nativeRun/);
  assert.match(checklist, /12 生肖规则可见/);
  assert.match(runbook, /ios:native-ui-evidence/);
  assert.match(runbook, /ios-native-ui-launch-readiness\.json/);
    assert.match(runbook, /screenReviews/);
    assert.match(runbook, /PNG sha256/);
  assert.match(runbook, /无 WebView\/browser preview/);
  assert.match(releaseNotes, /ios:native-ui-evidence/);
  assert.match(script, /QwishAppSmoke/);
  assert.match(script, /QwishUISmoke/);
  assert.match(script, /xcodebuild/);
  assert.match(script, /screenshotContentUniqueness/);
  assert.match(script, /import\\s\+WebKit\|WKWebView\|UIWebView\|Capacitor/);
  assert.match(script, /WKNavigationDelegate\|WKUIDelegate\|WKScriptMessageHandler/);
  assert.match(script, /WebViewRepresentable\|WebContainerView/);
  assert.match(script, /FORBIDDEN_WRAPPER_DEPENDENCY_MARKERS/);
  assert.match(script, /noWrapperPackageDependencies/);

  const help = await runScript(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /collect-ios-native-ui-evidence\.mjs/);
  assert.match(help.stdout, /--operator-checklist/);
  assert.match(help.stdout, /--skip-xcodebuild/);

  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-native-ui-evidence-'));
  const report = path.join(dir, 'ios-native-ui-evidence.json');
  const operatorChecklist = path.join(dir, 'ios-native-ui-operator-checklist-2026-06-05.md');
  try {
    const checklistResult = await runScript([
      '--operator-checklist', operatorChecklist,
      '--json',
    ]);
    assert.equal(checklistResult.code, 0, checklistResult.stderr);
    const checklistPayload = JSON.parse(checklistResult.stdout);
    assert.equal(checklistPayload.ok, true);
    assert.equal(checklistPayload.mode, 'operator-checklist');
    assert.equal(checklistPayload.requiredScreenshots, 15);
    assert.equal(checklistPayload.requiredCompactScreenshots, 12);
    assert.equal(checklistPayload.requiredIpadScreenshots, 3);
    assert.equal(checklistPayload.operatorChecklist, operatorChecklist);
    assert.equal(checklistPayload.written, true);
    assert.equal(checklistPayload.preserved, false);
    assert.deepEqual(checklistPayload.screens, requiredScreens);

    const checklistText = await readFile(operatorChecklist, 'utf8');
    assert.match(checklistText, /iOS Native UI Operator Checklist \(2026-06-05\)/);
    assert.match(checklistText, /ios-native-ui-login\.png/);
    assert.match(checklistText, /ios-native-ui-shop\.png/);
    assert.match(checklistText, /ios-native-ui-gacha-single\.png/);
    assert.match(checklistText, /ios-native-ui-gacha-ten\.png/);
    assert.match(checklistText, /ios-native-ui-shop-membership\.png/);
    assert.match(checklistText, /ios-native-ui-shop-coins\.png/);
    assert.match(checklistText, /ios-native-ui-shop-starshop\.png/);
    assert.match(checklistText, /ios-native-ui-ipad-home\.png/);
    assert.match(checklistText, /ios-native-ui-ipad-gacha\.png/);
    assert.match(checklistText, /ios-native-ui-ipad-shop\.png/);
    assert.match(checklistText, /ios-native\/QwishNative\.xcodeproj/);
    assert.match(checklistText, /native app scheme `Qwish`/);
    assert.match(checklistText, /not a web preview or browser capture/);
    assert.match(checklistText, /invalid PNG signatures/);
    assert.match(checklistText, /tiny cropped images/);
    assert.match(checklistText, /概率公示/);
    assert.match(checklistText, /\/api\/gacha\/info\.rarityWeight/);
    assert.match(checklistText, /12 zodiac pet rule/);
    assert.match(checklistText, /价格与发货/);
    assert.match(checklistText, /会员权益/);
    assert.match(checklistText, /金币道具/);
    assert.match(checklistText, /套装/);
    assert.match(checklistText, /未成年人充值限制/);
    assert.match(checklistText, /prices come from the App Store/);
    assert.match(checklistText, /backend Apple IAP verification/);
    assert.match(checklistText, /WeChat, Alipay, wallet deduction, or test-payment/);
    assert.match(checklistText, /ios-native-ui-launch-readiness\.json/);
    assert.match(checklistText, /nativeRun/);
    assert.match(checklistText, /same native app run/);
    assert.match(checklistText, /"sameNativeRunConfirmed": false/);
    assert.match(checklistText, /"allScreenshotsFromSameRunConfirmed": false/);

    await writeFile(operatorChecklist, '# Custom native UI checklist\n');
    const preservedChecklistResult = await runScript([
      '--operator-checklist', operatorChecklist,
      '--json',
    ]);
    assert.equal(preservedChecklistResult.code, 0, preservedChecklistResult.stderr);
    const preservedChecklistPayload = JSON.parse(preservedChecklistResult.stdout);
    assert.equal(preservedChecklistPayload.written, false);
    assert.equal(preservedChecklistPayload.preserved, true);
    assert.equal(await readFile(operatorChecklist, 'utf8'), '# Custom native UI checklist\n');
    assert.match(checklistText, /"nativeSwiftUiConfirmed": true/);
    assert.match(checklistText, /"zodiacWildCaptureRuleVisible": true/);
    assert.match(checklistText, /"shopAppleIapDisclosureVisible": true/);
    assert.match(checklistText, /"webViewOrBrowserPreview": false/);
    assert.match(checklistText, /"croppedOrOverflowingLayout": false/);
    assert.match(checklistText, /"thirdPartyPaymentEntry": false/);
    assert.match(checklistText, /"ipadPhoneScaledLayout": false/);
    assert.match(checklistText, /"screenReviews": \{/);
    assert.match(checklistText, /"ipadScreenReviews": \{/);
    assert.match(checklistText, /"login": \{/);
    assert.match(checklistText, /"screenshotSha256": "<sha256 of the reviewed PNG>"/);
    assert.match(checklistText, /screenReviews\.<screen>/);

    const result = await runScript([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro Simulator / iOS 18',
      '--base-url', 'https://qwish.example.com',
      '--screenshots-dir', dir,
      '--operator-checklist', operatorChecklist,
      '--skip-smoke',
      '--report', report,
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.noWebViewWrapper, true);
    assert.equal(payload.nativeDeliveryAudit.ok, true);
    assert.equal(payload.nativeDeliveryAudit.checks.xcodeNativeApplicationTarget, true);
    assert.equal(payload.nativeDeliveryAudit.checks.swiftUiMainEntry, true);
    assert.equal(payload.nativeDeliveryAudit.checks.localSwiftPackageLinked, true);
    assert.equal(payload.nativeDeliveryAudit.checks.nativeBundleConfiguration, true);
    assert.equal(payload.nativeDeliveryAudit.checks.noBundledWebEntry, true);
    assert.equal(payload.nativeDeliveryAudit.checks.noWrapperMarkersInNativeSources, true);
    assert.equal(payload.nativeDeliveryAudit.checks.noWrapperPackageDependencies, true);
    assert.equal(payload.nativeDeliveryAudit.checks.requiredNativeScreensRegistered, true);
    assert.equal(payload.nativeDeliveryAudit.checks.requiredNativeCaptureTargetsRegistered, true);
    assert.equal(payload.nativeDeliveryAudit.checks.nativeCaptureTargetLaunchSupported, true);
    assert.equal(payload.nativeDeliveryAudit.checks.nativeIpadRegularSidebarLayout, true);
    assert.equal(payload.nativeDeliveryAudit.checks.workspacePresent, true);
    assert.deepEqual(payload.nativeDeliveryAudit.forbiddenWrapperMatches, []);
    assert.deepEqual(payload.nativeDeliveryAudit.forbiddenDependencyMatches, []);
    assert.ok(payload.nativeDeliveryAudit.scannedFiles.includes('ios-native/QwishNative.xcodeproj/project.pbxproj'));
    assert.ok(payload.nativeDeliveryAudit.scannedDependencyFiles.includes('package.json'));
    assert.ok(payload.nativeDeliveryAudit.scannedDependencyFiles.includes('package-lock.json'));
    assert.ok(payload.nativeDeliveryAudit.scannedFiles.includes('ios-native/Sources/QwishApp/QwishApp.swift'));
    assert.ok(payload.nativeDeliveryAudit.scannedFiles.includes('ios-native/Sources/QwishUI/QwishNativeScreens.swift'));
    assert.equal(payload.nativeDeliveryAudit.scannedFiles.some(file => file.includes('ios-native/.build/')), false);
    assert.equal(payload.nativeDeliveryAudit.evidenceFiles.project, 'ios-native/QwishNative.xcodeproj/project.pbxproj');
    assert.equal(payload.nativeDeliveryAudit.evidenceFiles.packageJson, 'package.json');
    assert.equal(payload.nativeDeliveryAudit.evidenceFiles.packageLock, 'package-lock.json');
    assert.equal(payload.nativeDeliveryAudit.evidenceFiles.appEntry, 'ios-native/Sources/QwishApp/QwishApp.swift');
    assert.match(script, /nativeDeliveryAudit/);
    assert.match(script, /requiredNativeCaptureTargetsRegistered/);
    assert.match(script, /noBundledWebEntry/);
    assert.match(script, /productType = "com\\\.apple\\\.product-type\\\.application"/);
    assert.deepEqual(Object.keys(payload.screens).sort(), [...requiredScreens].sort());
    assert.equal(Object.values(payload.screens).every(Boolean), true);
    assert.equal(payload.screenshots.length, 15);
    assert.equal(payload.operatorChecklist, operatorChecklist);
    assert.equal(typeof payload.xcodeProject.ok, 'boolean');
    assert.ok(Array.isArray(payload.xcodeProject.schemes));
    assert.ok(Array.isArray(payload.xcodeProject.targets));
    assert.ok(payload.screenshots.every(item => item.file.endsWith(item.fileName)));
    assert.ok(payload.screenshots.every(item => item.present === false && item.validSignature === false));
    assert.equal(payload.screenshotContentUnique, true);
    assert.equal(payload.screenshotContent.checkedFiles, 0);
    assert.equal(payload.nativeUiReadiness.present, false);
    assert.equal(payload.nativeUiReadiness.ok, false);
    assert.equal(payload.appEntry.hasMainApp, true);
    assert.equal(payload.appEntry.hasCaptureTargetEnvironment, true);
    assert.equal(payload.appEntry.hasCaptureTargetRouting, true);
    assert.match(payload.errors.join('\n'), /QwishAppSmoke was skipped|QwishUISmoke was skipped|missing simulator\/device screenshots|native UI readiness attestation failed/);

    const saved = JSON.parse(await readFile(report, 'utf8'));
    assert.equal(saved.checklist.satisfiedByThisEvidence, false);
    assert.equal(saved.operatorChecklist, operatorChecklist);
    assert.equal(saved.appSmoke.skipped, true);
    assert.equal(saved.smoke.skipped, true);
    assert.equal(saved.nativeUiReadiness.ok, false);
    assert.equal(typeof saved.xcodeProject.ok, 'boolean');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS native UI evidence refuses duplicate screenshot content even when readiness hashes match', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-native-ui-duplicate-screenshots-'));
  const report = path.join(dir, 'ios-native-ui-evidence.json');
  try {
    await writeAllScreenshotFixtures(dir, async (kind, screen) => {
      if (kind === 'compact') {
        const index = screen === 'home'
          ? 1
          : (requiredScreens.indexOf(screen) % 5) + 1;
        return readFile(path.join(appStoreScreenshotFixtureDir, `qwish-screenshot-${index}.png`));
      }
      const index = (requiredIpadScreens.indexOf(screen) % 5) + 1;
      return readFile(path.join(appStoreScreenshotFixtureDir, `qwish-ipad-screenshot-${index}.png`));
    });
    await writeNativeUiReadiness(dir);

    const result = await runScript([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro Simulator / iOS 18',
      '--base-url', 'https://qwish.example.com',
      '--screenshots-dir', dir,
      '--skip-smoke',
      '--skip-xcodebuild',
      '--report', report,
      '--json',
    ]);

    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.screenshots.every(item => item.ok === true), true);
    assert.equal(payload.nativeUiReadiness.ok, true);
    assert.equal(payload.screenshotContentUnique, false);
    assert.equal(payload.screenshotContent.ok, false);
    assert.ok(payload.screenshotContent.duplicates.length >= 1);
    assert.equal(payload.screenshotContent.duplicates[0].kind, 'compact');
    assert.match(payload.errors.join('\n'), /duplicate native UI screenshots/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS native UI evidence refuses readiness attestation that reports launch-blocking UI defects', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-native-ui-readiness-defects-'));
  const report = path.join(dir, 'ios-native-ui-evidence.json');
  try {
    await writeAllScreenshotFixtures(dir, () => tinyPngFixture());
    const readiness = await validNativeUiReadiness(dir);
    await writeNativeUiReadiness(dir, {
      checks: {
        ...readiness.checks,
        zodiacWildCaptureRuleVisible: false,
        shopAppleIapDisclosureVisible: false,
      },
      defects: {
        ...readiness.defects,
        missingZodiacRule: true,
        missingCommerceDisclosure: true,
        thirdPartyPaymentEntry: true,
      },
    });

    const result = await runScript([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro Simulator / iOS 18',
      '--base-url', 'https://qwish.example.com',
      '--screenshots-dir', dir,
      '--skip-smoke',
      '--skip-xcodebuild',
      '--report', report,
      '--json',
    ]);

    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.nativeUiReadiness.present, true);
    assert.equal(payload.nativeUiReadiness.ok, false);
    assert.match(payload.nativeUiReadiness.errors.join('\n'), /zodiacWildCaptureRuleVisible/);
    assert.match(payload.nativeUiReadiness.errors.join('\n'), /shopAppleIapDisclosureVisible/);
    assert.match(payload.nativeUiReadiness.errors.join('\n'), /missingZodiacRule/);
    assert.match(payload.nativeUiReadiness.errors.join('\n'), /missingCommerceDisclosure/);
    assert.match(payload.nativeUiReadiness.errors.join('\n'), /thirdPartyPaymentEntry/);
    assert.match(payload.errors.join('\n'), /native UI readiness attestation failed/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS native UI evidence refuses readiness without per-screen artifact-bound review notes', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-native-ui-screen-reviews-'));
  const report = path.join(dir, 'ios-native-ui-evidence.json');
  try {
    await writeAllScreenshotFixtures(dir, (kind, screen) => (
      Buffer.concat([tinyPngFixture(), Buffer.from(`\n${kind}:${screen}\n`)])
    ));
    const readiness = await validNativeUiReadiness(dir);
    delete readiness.screenReviews.home;
    readiness.screenReviews.warehouse.screenshotSha256 = 'not-the-reviewed-screenshot';
    readiness.screenReviews.wild.operatorNote = 'too short';
    readiness.screenReviews.gacha.reviewed = false;
    delete readiness.ipadScreenReviews.shop;
    readiness.ipadScreenReviews.home.screenshotSha256 = 'not-the-reviewed-ipad-screenshot';
    await writeFile(
      path.join(dir, 'ios-native-ui-launch-readiness.json'),
      `${JSON.stringify(readiness, null, 2)}\n`,
    );

    const result = await runScript([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro Simulator / iOS 18',
      '--base-url', 'https://qwish.example.com',
      '--screenshots-dir', dir,
      '--skip-smoke',
      '--skip-xcodebuild',
      '--report', report,
      '--json',
    ]);

    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.nativeUiReadiness.present, true);
    assert.equal(payload.nativeUiReadiness.ok, false);
    assert.match(payload.nativeUiReadiness.errors.join('\n'), /home screenReview is required/);
    assert.match(payload.nativeUiReadiness.errors.join('\n'), /warehouse screenReview\.screenshotSha256 must match/);
    assert.match(payload.nativeUiReadiness.errors.join('\n'), /wild screenReview\.operatorNote/);
    assert.match(payload.nativeUiReadiness.errors.join('\n'), /gacha screenReview\.reviewed must be true/);
    assert.match(payload.nativeUiReadiness.errors.join('\n'), /shop ipadScreenReview is required/);
    assert.match(payload.nativeUiReadiness.errors.join('\n'), /home ipadScreenReview\.screenshotSha256 must match/);
    assert.match(payload.errors.join('\n'), /native UI readiness attestation failed/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS native UI evidence refuses readiness without same-run native metadata', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-native-ui-native-run-'));
  const report = path.join(dir, 'ios-native-ui-evidence.json');
  try {
    await writeAllScreenshotFixtures(dir, (kind, screen) => (
      Buffer.concat([tinyPngFixture(), Buffer.from(`\n${kind}:${screen}\n`)])
    ));
    await writeNativeUiReadiness(dir, {
      requiredNativeRunMetadata: ['nativeRunSessionId'],
      nativeRun: {
        nativeRunSessionId: '<todo>',
        device: 'different device',
        baseUrl: 'https://other.qwish.example.com',
        appBuild: '<build>',
        appCommit: 'not-a-commit',
        screenshotSet: path.join(dir, 'other-screenshots'),
        startedAt: 'not-a-date',
        completedAt: '2026-06-05T03:00:00.000Z',
        sameNativeRunConfirmed: false,
        allScreenshotsFromSameRunConfirmed: false,
      },
    });

    const result = await runScript([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro Simulator / iOS 18',
      '--base-url', 'https://qwish.example.com',
      '--screenshots-dir', dir,
      '--skip-smoke',
      '--skip-xcodebuild',
      '--report', report,
      '--json',
    ]);

    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.nativeUiReadiness.present, true);
    assert.equal(payload.nativeUiReadiness.ok, false);
    assert.match(payload.nativeUiReadiness.errors.join('\n'), /requiredNativeRunMetadata missing/);
    assert.match(payload.nativeUiReadiness.errors.join('\n'), /nativeRun\.nativeRunSessionId/);
    assert.match(payload.nativeUiReadiness.errors.join('\n'), /nativeRun\.device/);
    assert.match(payload.nativeUiReadiness.errors.join('\n'), /nativeRun\.baseUrl/);
    assert.match(payload.nativeUiReadiness.errors.join('\n'), /nativeRun\.appBuild/);
    assert.match(payload.nativeUiReadiness.errors.join('\n'), /nativeRun\.appCommit/);
    assert.match(payload.nativeUiReadiness.errors.join('\n'), /nativeRun\.screenshotSet/);
    assert.match(payload.nativeUiReadiness.errors.join('\n'), /nativeRun\.startedAt/);
    assert.match(payload.nativeUiReadiness.errors.join('\n'), /sameNativeRunConfirmed/);
    assert.match(payload.nativeUiReadiness.errors.join('\n'), /allScreenshotsFromSameRunConfirmed/);
    assert.match(payload.errors.join('\n'), /native UI readiness attestation failed/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS native UI evidence refuses text placeholder screenshots with .png names', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-native-ui-placeholder-'));
  const report = path.join(dir, 'ios-native-ui-evidence.json');
  try {
    await writeAllScreenshotFixtures(dir, (kind, screen) => `placeholder ${kind} ${screen}`);

    const result = await runScript([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro Simulator / iOS 18',
      '--base-url', 'https://qwish.example.com',
      '--screenshots-dir', dir,
      '--skip-smoke',
      '--skip-xcodebuild',
      '--report', report,
      '--json',
    ]);

    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.screenshots.every(item => item.present === true), true);
    assert.equal(payload.screenshots.every(item => item.validSignature === false), true);
    assert.match(payload.screenshots.find(item => item.screen === 'login').error, /invalid PNG signature/);
    assert.match(payload.errors.join('\n'), /invalid simulator\/device screenshots: ios-native-ui-login\.png, ios-native-ui-home\.png, ios-native-ui-warehouse\.png, ios-native-ui-wild\.png, ios-native-ui-gacha\.png, ios-native-ui-gacha-single\.png, ios-native-ui-gacha-ten\.png, ios-native-ui-shop\.png, ios-native-ui-shop-membership\.png, ios-native-ui-shop-coins\.png, ios-native-ui-shop-starshop\.png, ios-native-ui-profile\.png, ios-native-ui-ipad-home\.png, ios-native-ui-ipad-gacha\.png, ios-native-ui-ipad-shop\.png/);
    assert.doesNotMatch(payload.errors.join('\n'), /missing simulator\/device screenshots/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS native UI evidence refuses tiny PNG screenshots below iOS review dimensions', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-native-ui-tiny-'));
  const report = path.join(dir, 'ios-native-ui-evidence.json');
  try {
    await writeAllScreenshotFixtures(dir, () => tinyPngFixture());

    const result = await runScript([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro Simulator / iOS 18',
      '--base-url', 'https://qwish.example.com',
      '--screenshots-dir', dir,
      '--skip-smoke',
      '--skip-xcodebuild',
      '--report', report,
      '--json',
    ]);

    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.screenshots.every(item => item.present === true && item.validSignature === true), true);
    assert.equal(payload.screenshots.every(item => item.width === 1 && item.height === 1), true);
    assert.equal(payload.screenshots.every(item => item.dimensionsOk === false), true);
    assert.match(payload.screenshots.find(item => item.screen === 'shop').error, /dimensions below 320x568/);
    assert.match(payload.errors.join('\n'), /invalid simulator\/device screenshots/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
