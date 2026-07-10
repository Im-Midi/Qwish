import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const appStoreScreenshotFixture = path.join(
  root,
  'test/fixtures/ios-app-store-screenshots/qwish-screenshot-1.png',
);
const appStoreScreenshotFixtureDir = path.join(root, 'test/fixtures/ios-app-store-screenshots');
const legalPlaceholderPattern = /\[NG 待填|待填|qwish\.example\.com|xxICP备|admin 邮箱占位|REPLACE BEFORE SUBMISSION|NG 主体|邮箱占位/;
const requiredPrivacyLinkedKeys = ['contactInfo', 'identifiers', 'purchases', 'userContent', 'usageData', 'diagnostics'];
const requiredNotCollectedKeys = ['preciseLocation', 'contacts', 'microphone', 'paymentCardCredentials'];
const requiredPrivacyManifestDataTypes = [
  'NSPrivacyCollectedDataTypeName',
  'NSPrivacyCollectedDataTypeEmailAddress',
  'NSPrivacyCollectedDataTypePhoneNumber',
  'NSPrivacyCollectedDataTypeUserID',
  'NSPrivacyCollectedDataTypePurchaseHistory',
  'NSPrivacyCollectedDataTypeGameplayContent',
  'NSPrivacyCollectedDataTypeCustomerSupport',
  'NSPrivacyCollectedDataTypeOtherUserContent',
  'NSPrivacyCollectedDataTypeProductInteraction',
  'NSPrivacyCollectedDataTypeOtherUsageData',
  'NSPrivacyCollectedDataTypeOtherDiagnosticData',
];

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function execFilePromise(command, args) {
  return new Promise((resolve, reject) => {
    execFile(command, args, (error, stdout, stderr) => {
      if (error) {
        error.stdout = stdout;
        error.stderr = stderr;
        reject(error);
      } else {
        resolve({ stdout, stderr });
      }
    });
  });
}

async function writeIpadScreenshotFixture(sourceFile, outputFile) {
  await execFilePromise('sips', ['-z', '2752', '2064', sourceFile, '--out', outputFile]);
}

async function writeValidSubmissionReadiness(file, {
  backendUrl,
  screenshotDir,
  screenshotSha,
  ipadScreenshotSha,
  screenshotShas = null,
  ipadScreenshotShas = null,
}) {
  const iphoneShaFor = index => screenshotShas?.[String(index)] || screenshotShas?.[index] || screenshotSha;
  const ipadShaFor = index => ipadScreenshotShas?.[String(index)] || ipadScreenshotShas?.[index] || ipadScreenshotSha;
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify({
    ok: true,
    template: false,
    notLaunchEvidence: false,
    kind: 'ios-app-store-submission-readiness',
    reviewer: 'NG',
    reviewedAt: '2026-06-05T04:30:00.000Z',
    requiredSubmissionMetadata: [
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
    ],
    submissionRun: {
      submissionRunSessionId: 'app-store-run-20260605-0430',
      backendUrl,
      appBuild: '1.0.0 (100)',
      appCommit: 'abcdef1234567890',
      screenshotSet: screenshotDir,
      privacyLabelsVersion: 2,
      reviewNotesVersion: 'app-store-connect-draft-20260605',
      startedAt: '2026-06-05T04:30:00.000Z',
      completedAt: '2026-06-05T04:45:00.000Z',
      appStoreConnectDraftConfirmed: true,
      screenshotsFromSameBuildConfirmed: true,
      reviewNotesMatchBackendConfirmed: true,
      privacyLabelsReviewedForThisSubmission: true,
    },
    screenshotReviews: Object.fromEntries([1, 2, 3, 4, 5].map(index => [String(index), {
      reviewed: true,
      sha256: iphoneShaFor(index),
      operatorNote: `Screenshot ${index} reviewed from the same native App Store submission build.`,
    }])),
    ipadScreenshotReviews: Object.fromEntries([1, 2, 3, 4, 5].map(index => [String(index), {
      reviewed: true,
      sha256: ipadShaFor(index),
      operatorNote: `iPad screenshot ${index} reviewed from the same native App Store submission build.`,
    }])),
  }, null, 2)}\n`);
}

async function runScript(args) {
  const child = spawn(process.execPath, ['scripts/collect-ios-app-store-evidence.mjs', ...args], {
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

test('iOS App Store evidence command is documented and refuses incomplete screenshot data', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const checklist = await readFile(path.join(root, 'docs/IOS_LAUNCH_CHECKLIST.md'), 'utf8');
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const releaseNotes = await readFile(path.join(root, 'docs/RELEASE_NOTES_v1.0.md'), 'utf8');
  const submission = await readFile(path.join(root, 'docs/IOS_APP_STORE_SUBMISSION.md'), 'utf8');
  const privacyLabels = JSON.parse(await readFile(path.join(root, 'docs/IOS_APP_PRIVACY_LABELS.json'), 'utf8'));
  const template = await readFile(path.join(root, 'public/assets/ios/screenshot-templates.html'), 'utf8');
  const xcodeProject = await readFile(path.join(root, 'ios-native/QwishNative.xcodeproj/project.pbxproj'), 'utf8');
  const infoPlist = await readFile(path.join(root, 'ios-native/Xcode/QwishApp/Info.plist'), 'utf8');
  const privacyManifest = await readFile(path.join(root, 'ios-native/Xcode/QwishApp/PrivacyInfo.xcprivacy'), 'utf8');
  const assetCatalogRoot = path.join(root, 'ios-native/Xcode/QwishApp/Assets.xcassets');
  const appIconContents = JSON.parse(await readFile(path.join(assetCatalogRoot, 'AppIcon.appiconset/Contents.json'), 'utf8'));
  const launchBackground = JSON.parse(await readFile(path.join(assetCatalogRoot, 'LaunchBackground.colorset/Contents.json'), 'utf8'));

  assert.equal(pkg.scripts['ios:app-store-evidence'], 'node scripts/collect-ios-app-store-evidence.mjs');
  assert.match(checklist, /ios:app-store-evidence/);
  assert.match(runbook, /ios:app-store-evidence/);
  assert.match(releaseNotes, /ios:app-store-evidence/);
  assert.match(submission, /App Privacy Labels/);
  assert.match(submission, /IOS_APP_PRIVACY_LABELS\.json/);
  assert.equal(privacyLabels.appleSourceUrl, 'https://developer.apple.com/app-store/app-privacy-details/');
  assert.equal(privacyLabels.version, 2);
  assert.equal(privacyLabels.privacyManifestFile, 'ios-native/Xcode/QwishApp/PrivacyInfo.xcprivacy');
  assert.deepEqual(privacyLabels.privacyManifestDataTypes, requiredPrivacyManifestDataTypes);
  assert.equal(privacyLabels.tracking, false);
  assert.deepEqual(privacyLabels.dataLinkedToUser.map(item => item.key).sort(), [...requiredPrivacyLinkedKeys].sort());
  assert.deepEqual(privacyLabels.dataNotCollected.map(item => item.key).sort(), [...requiredNotCollectedKeys].sort());
  assert.ok(privacyLabels.dataLinkedToUser.every(item => item.collected === true && item.linkedToUser === true && item.tracking === false));
  assert.ok(privacyLabels.dataLinkedToUser.every(item => item.purposes.length > 0 && item.examples.length > 0 && item.sourceEvidence.length > 0));
  assert.match(submission, /Review Notes/);
  assert.match(template, /screen=1&solo=1/);
  assert.match(xcodeProject, /Assets\.xcassets in Resources/);
  assert.match(xcodeProject, /PrivacyInfo\.xcprivacy in Resources/);
  assert.match(xcodeProject, /ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon/);
  assert.match(xcodeProject, /ASSETCATALOG_COMPILER_GLOBAL_ACCENT_COLOR_NAME = AccentColor/);
  assert.match(infoPlist, /<key>UILaunchScreen<\/key>/);
  assert.match(infoPlist, /<string>LaunchBackground<\/string>/);
  assert.match(privacyManifest, /<key>NSPrivacyTracking<\/key>\s*<false\/>/);
  assert.match(privacyManifest, /<key>NSPrivacyTrackingDomains<\/key>\s*<array\/>/);
  assert.match(privacyManifest, /<key>NSPrivacyAccessedAPITypes<\/key>\s*<array\/>/);
  for (const dataType of requiredPrivacyManifestDataTypes) assert.match(privacyManifest, new RegExp(dataType));
  assert.equal(appIconContents.images.length, 18);
  assert.ok(appIconContents.images.some(item => item.idiom === 'ios-marketing' && item.size === '1024x1024' && item.filename === 'qwish-app-icon-1024.png'));
  assert.ok(appIconContents.images.some(item => item.idiom === 'iphone' && item.size === '60x60' && item.scale === '3x'));
  assert.ok(appIconContents.images.some(item => item.idiom === 'ipad' && item.size === '83.5x83.5' && item.scale === '2x'));
  assert.equal(launchBackground.colors[0].color['color-space'], 'srgb');
  for (const filename of new Set(appIconContents.images.map(item => item.filename).filter(Boolean))) {
    const buffer = await readFile(path.join(assetCatalogRoot, 'AppIcon.appiconset', filename));
    assert.deepEqual([...buffer.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  }

  const help = await runScript(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /collect-ios-app-store-evidence\.mjs/);
  assert.match(help.stdout, /--operator-checklist/);

  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-app-store-evidence-'));
  const report = path.join(dir, 'ios-app-store-evidence.json');
  const operatorChecklist = path.join(dir, 'ios-app-store-operator-checklist-2026-06-05.md');
  try {
    const checklistResult = await runScript([
      '--operator-checklist', operatorChecklist,
      '--json',
    ]);
    assert.equal(checklistResult.code, 0, checklistResult.stderr);
    const checklistPayload = JSON.parse(checklistResult.stdout);
    assert.equal(checklistPayload.ok, true);
    assert.equal(checklistPayload.mode, 'operator-checklist');
    assert.equal(checklistPayload.requiredScreenshots, 10);
    assert.equal(checklistPayload.requiredIphoneScreenshots, 5);
    assert.equal(checklistPayload.requiredIpadScreenshots, 5);
    assert.equal(checklistPayload.operatorChecklist, operatorChecklist);
    assert.ok(checklistPayload.requiredItems.includes('nativeAssetCatalog'));
    assert.ok(checklistPayload.requiredItems.includes('ipadScreenshots'));
    assert.ok(checklistPayload.requiredItems.includes('privacyLabels'));
    assert.ok(checklistPayload.requiredItems.includes('privacyManifest'));
    assert.ok(checklistPayload.requiredItems.includes('reviewNotes'));

    const checklistText = await readFile(operatorChecklist, 'utf8');
    assert.match(checklistText, /iOS App Store Asset Operator Checklist \(2026-06-05\)/);
    assert.match(checklistText, /qwish-screenshot-1\.png/);
    assert.match(checklistText, /qwish-ipad-screenshot-1\.png/);
    assert.match(checklistText, /valid signatures/);
    assert.doesNotMatch(checklistText, /--generate-screenshots/);
    assert.match(checklistText, /text placeholders/);
    assert.match(checklistText, /duplicate screenshot content/);
    assert.match(checklistText, /1290x2796/);
    assert.match(checklistText, /2064x2752/);
    assert.match(checklistText, /App Privacy Labels/);
    assert.match(checklistText, /PrivacyInfo\.xcprivacy/);
    assert.match(checklistText, /IOS_APP_PRIVACY_LABELS\.json/);
    assert.match(checklistText, /linked-to-user data covers contact info/);
    assert.match(checklistText, /StoreKit sandbox notes/);
    assert.match(checklistText, /account deletion request\/cancel/);
    assert.match(checklistText, /Submission readiness/);
    assert.match(checklistText, /submissionRun\.appStoreConnectDraftConfirmed=true/);
    assert.match(checklistText, /shasum -a 256/);

    const result = await runScript([
      '--operator', 'NG',
      '--backend-url', 'https://reviewer.qwish.app',
      '--test-account', 'reviewer account note',
      '--iap-notes', 'StoreKit sandbox products visible',
      '--screenshot-dir', dir,
      '--operator-checklist', operatorChecklist,
      '--report', report,
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.icon1024, true);
    assert.equal(payload.launchScreen, true);
    assert.equal(payload.nativeAssetCatalog, true);
    assert.equal(payload.screenshots, false);
    assert.equal(payload.ipadScreenshots, false);
    assert.equal(payload.accountDeletion, true);
    assert.equal(payload.minorProtection, true);
    assert.equal(payload.privacyLabels, true);
    assert.equal(payload.privacyManifest, true);
    assert.equal(payload.reviewNotes, true);
    assert.equal(payload.submissionReadiness, false);
    assert.equal(payload.assets.nativeAssetCatalog.ok, true);
    assert.equal(payload.assets.icon.hasAlpha, false);
    assert.ok(payload.assets.nativeAssetCatalog.appIconImages.every(item => item.hasAlpha === false));
    assert.equal(payload.assets.nativeAssetCatalog.projectResourcesPhase, true);
    assert.equal(payload.assets.nativeAssetCatalog.projectAppIconSetting, true);
    assert.equal(payload.assets.nativeAssetCatalog.projectAccentColorSetting, true);
    assert.equal(payload.assets.nativeAssetCatalog.infoLaunchBackground, true);
    assert.equal(payload.assets.nativeAssetCatalog.appIconImages.length, 18);
    assert.deepEqual(payload.assets.nativeAssetCatalog.invalidIconFiles, []);
    assert.equal(payload.compliance.privacyLabels.ok, true);
    assert.equal(payload.compliance.privacyManifest.ok, true);
    assert.equal(payload.compliance.privacyManifest.projectResourcesPhase, true);
    assert.deepEqual(payload.compliance.privacyManifest.missingDataTypes, []);
    assert.equal(payload.compliance.privacyLabels.tracking, false);
    assert.deepEqual(payload.compliance.privacyLabels.requiredLinkedKeys, requiredPrivacyLinkedKeys);
    assert.equal(payload.operatorChecklist, operatorChecklist);
    assert.match(payload.errors.join('\n'), /screenshot/i);
    assert.match(payload.errors.join('\n'), /iPad screenshot/i);
    assert.match(payload.errors.join('\n'), /submission readiness/i);

    const saved = JSON.parse(await readFile(report, 'utf8'));
    assert.equal(saved.checklist.satisfiedByThisEvidence, false);
    assert.equal(saved.operatorChecklist, operatorChecklist);
    assert.equal(saved.nativeAssetCatalog, true);
    assert.equal(saved.assets.nativeAssetCatalog.ok, true);
    assert.equal(saved.assets.screenshots.length, 5);
    assert.equal(saved.assets.ipadScreenshots.length, 5);
    assert.ok(saved.assets.screenshots.every(item => item.present === false && item.validSignature === false));
    assert.ok(saved.assets.ipadScreenshots.every(item => item.present === false && item.validSignature === false));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS App Store legal pages and submission copy do not contain legacy placeholders', async () => {
  const checklist = await readFile(path.join(root, 'docs/IOS_LAUNCH_CHECKLIST.md'), 'utf8');
  const privacy = await readFile(path.join(root, 'public/privacy.html'), 'utf8');
  const terms = await readFile(path.join(root, 'public/terms.html'), 'utf8');
  const submission = await readFile(path.join(root, 'docs/IOS_APP_STORE_SUBMISSION.md'), 'utf8');
  const privacyLabels = await readFile(path.join(root, 'docs/IOS_APP_PRIVACY_LABELS.json'), 'utf8');
  const script = await readFile(path.join(root, 'scripts/collect-ios-app-store-evidence.mjs'), 'utf8');
  const nativeScreens = await readFile(path.join(root, 'ios-native/Sources/QwishUI/QwishNativeScreens.swift'), 'utf8');

  assert.doesNotMatch(privacy, legalPlaceholderPattern);
  assert.doesNotMatch(terms, legalPlaceholderPattern);
  assert.doesNotMatch(submission, legalPlaceholderPattern);
  assert.doesNotMatch(privacyLabels, legalPlaceholderPattern);
  assert.doesNotMatch(checklist, /仍有 NG 主体|仍有.*邮箱.*占位|仍有.*备案占位/);
  assert.match(checklist, /已删除旧 `\[NG 待填\]`/);
  assert.match(checklist, /正式提交前仍需用最终 backend/);
  assert.match(script, /\[NG 待填/);
  assert.match(script, /admin 邮箱占位/);
  assert.match(script, /REQUIRED_LINKED_PRIVACY_KEYS/);
  assert.match(script, /tracking must be false/);
  assert.doesNotMatch(terms, /(?:不可退款|不予退款|Apple App Store 与 Google Play 的标准条款)/);
  assert.doesNotMatch(terms, /10 \/ 20 \/ 30 元\/月|微信支付 \/ 支付宝/);
  assert.match(privacy, /Web \/ Android 版仅在对应支付入口正式启用时/);
  assert.match(privacy, /iOS 数字商品不使用这些通道/);
  assert.match(terms, /退款申请由实际购买平台依其规则和适用法律处理/);
  assert.match(terms, /当前 V1 \/ V2 \/ V3 会员均按非续期商品提供/);
  assert.match(privacy, /按实际购买平台流程申请退款/);
  assert.match(privacy, /Apple 签名订单信息用于验签、发货、恢复购买与退款权益同步/);
  assert.match(privacy, /最后更新：2026 年 7 月 10 日/);
  assert.match(terms, /最后更新：2026 年 7 月 10 日/);
  assert.match(nativeScreens, /退款申请由 Apple 按平台规则和适用法律处理/);
  assert.doesNotMatch(nativeScreens, /不可退款/);
});

test('iOS App Store evidence refuses placeholder screenshot files without PNG signatures', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-app-store-placeholder-'));
  const screenshotDir = path.join(dir, 'screenshots');
  const report = path.join(dir, 'ios-app-store-evidence.json');
  try {
    await mkdir(screenshotDir, { recursive: true });
    for (let index = 1; index <= 5; index += 1) {
      await writeFile(path.join(screenshotDir, `qwish-screenshot-${index}.png`), `placeholder screenshot ${index}`);
    }

    const result = await runScript([
      '--operator', 'NG',
      '--backend-url', 'https://reviewer.qwish.app',
      '--test-account', 'reviewer account note',
      '--iap-notes', 'StoreKit sandbox products visible',
      '--screenshot-dir', screenshotDir,
      '--report', report,
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.screenshots, false);
    assert.ok(payload.assets.screenshots.every(item => item.present === true));
    assert.ok(payload.assets.screenshots.every(item => item.validSignature === false));
    assert.ok(payload.assets.screenshots.every(item => item.error === 'invalid PNG signature'));
    assert.match(payload.errors.join('\n'), /screenshot/i);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS App Store evidence refuses local or temporary reviewer backend URLs', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-app-store-backend-'));
  const screenshotDir = path.join(dir, 'screenshots');
  const report = path.join(dir, 'ios-app-store-evidence.json');
  try {
    await mkdir(screenshotDir, { recursive: true });
    const fixture = await readFile(appStoreScreenshotFixture);
    for (let index = 1; index <= 5; index += 1) {
      await writeFile(path.join(screenshotDir, `qwish-screenshot-${index}.png`), fixture);
    }

    for (const backendUrl of ['http://127.0.0.1:5177', 'https://metal-ways-hunt.loca.lt', 'https://qwish.example.com']) {
      const result = await runScript([
        '--operator', 'NG',
        '--backend-url', backendUrl,
        '--test-account', 'reviewer account note',
        '--iap-notes', 'StoreKit sandbox products visible',
        '--screenshot-dir', screenshotDir,
        '--report', report,
        '--json',
      ]);
      assert.notEqual(result.code, 0);
      const payload = JSON.parse(result.stdout);
      assert.equal(payload.ok, false);
      assert.equal(payload.screenshots, true);
      assert.equal(payload.reviewNotes, false);
      assert.equal(payload.screenshotContentUnique, false);
      assert.equal(payload.compliance.reviewerBackend.ok, false);
      assert.equal(payload.compliance.reviewerBackend.url, backendUrl);
      assert.match(payload.errors.join('\n'), /reviewer backend|temporary tunnel|HTTPS|private\/local\/reserved/);
      assert.equal(payload.checklist.satisfiedByThisEvidence, false);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS App Store evidence refuses placeholder or mismatched submission readiness', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-app-store-submission-readiness-'));
  const screenshotDir = path.join(dir, 'screenshots');
  const report = path.join(dir, 'ios-app-store-evidence.json');
  const submissionReadiness = path.join(dir, 'ios-app-store-submission-readiness.json');
  try {
    await mkdir(screenshotDir, { recursive: true });
    const fixture = await readFile(appStoreScreenshotFixture);
    for (let index = 1; index <= 5; index += 1) {
      await writeFile(path.join(screenshotDir, `qwish-screenshot-${index}.png`), fixture);
    }
    await writeFile(submissionReadiness, `${JSON.stringify({
      ok: true,
      template: true,
      notLaunchEvidence: true,
      kind: 'ios-app-store-submission-readiness',
      requiredSubmissionMetadata: ['submissionRunSessionId'],
      submissionRun: {
        submissionRunSessionId: '<todo>',
        backendUrl: 'https://other.qwish.app',
        appBuild: '<build>',
        appCommit: 'not-a-commit',
        screenshotSet: path.join(dir, 'other-screenshots'),
        privacyLabelsVersion: 999,
        reviewNotesVersion: '<draft>',
        startedAt: '2026-06-05T05:00:00.000Z',
        completedAt: '2026-06-05T04:00:00.000Z',
        appStoreConnectDraftConfirmed: false,
        screenshotsFromSameBuildConfirmed: false,
        reviewNotesMatchBackendConfirmed: false,
        privacyLabelsReviewedForThisSubmission: false,
      },
      screenshotReviews: {
        1: { reviewed: false, sha256: 'bad', operatorNote: '<todo>' },
        2: { reviewed: false, sha256: 'bad', operatorNote: '<todo>' },
        3: { reviewed: false, sha256: 'bad', operatorNote: '<todo>' },
        4: { reviewed: false, sha256: 'bad', operatorNote: '<todo>' },
        5: { reviewed: false, sha256: 'bad', operatorNote: '<todo>' },
      },
    }, null, 2)}\n`);

    const result = await runScript([
      '--operator', 'NG',
      '--backend-url', 'https://reviewer.qwish.app',
      '--test-account', 'reviewer account note',
      '--iap-notes', 'StoreKit sandbox products visible',
      '--submission-readiness', submissionReadiness,
      '--screenshot-dir', screenshotDir,
      '--report', report,
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.screenshots, true);
    assert.equal(payload.reviewNotes, true);
    assert.equal(payload.submissionReadiness, false);
    assert.equal(payload.compliance.submissionReadiness.present, true);
    assert.match(payload.errors.join('\n'), /requiredSubmissionMetadata missing/);
    assert.match(payload.errors.join('\n'), /template must be filled/);
    assert.match(payload.errors.join('\n'), /submissionRun\.backendUrl/);
    assert.match(payload.errors.join('\n'), /submissionRun\.appCommit/);
    assert.match(payload.errors.join('\n'), /submissionRun\.completedAt/);
    assert.match(payload.errors.join('\n'), /screenshotReviews\.1\.sha256/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS App Store evidence refuses duplicate screenshot content even when readiness hashes match', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-app-store-duplicate-screenshots-'));
  const screenshotDir = path.join(dir, 'screenshots');
  const report = path.join(dir, 'ios-app-store-evidence.json');
  const submissionReadiness = path.join(dir, 'ios-app-store-submission-readiness.json');
  try {
    await mkdir(screenshotDir, { recursive: true });
    const screenshotShas = {};
    const ipadScreenshotShas = {};
    for (let index = 1; index <= 5; index += 1) {
      const iphoneSourceIndex = index === 2 ? 1 : index;
      const iphoneBuffer = await readFile(path.join(appStoreScreenshotFixtureDir, `qwish-screenshot-${iphoneSourceIndex}.png`));
      await writeFile(path.join(screenshotDir, `qwish-screenshot-${index}.png`), iphoneBuffer);
      screenshotShas[String(index)] = sha256(iphoneBuffer);

      const ipadBuffer = await readFile(path.join(appStoreScreenshotFixtureDir, `qwish-ipad-screenshot-${index}.png`));
      await writeFile(path.join(screenshotDir, `qwish-ipad-screenshot-${index}.png`), ipadBuffer);
      ipadScreenshotShas[String(index)] = sha256(ipadBuffer);
    }
    await writeValidSubmissionReadiness(submissionReadiness, {
      backendUrl: 'https://reviewer.qwish.app',
      screenshotDir,
      screenshotShas,
      ipadScreenshotShas,
    });

    const result = await runScript([
      '--operator', 'NG',
      '--backend-url', 'https://reviewer.qwish.app',
      '--test-account', 'reviewer account note',
      '--iap-notes', 'StoreKit sandbox products visible',
      '--submission-readiness', submissionReadiness,
      '--screenshot-dir', screenshotDir,
      '--report', report,
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.screenshots, true);
    assert.equal(payload.ipadScreenshots, true);
    assert.equal(payload.submissionReadiness, true);
    assert.equal(payload.screenshotContentUnique, false);
    assert.equal(payload.assets.screenshotContent.ok, false);
    assert.equal(payload.assets.screenshotContent.duplicates.length, 1);
    assert.equal(payload.assets.screenshotContent.duplicates[0].device, 'iphone');
    assert.equal(payload.assets.screenshotContent.duplicates[0].index, 2);
    assert.match(payload.errors.join('\n'), /screenshot content must be unique/i);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS App Store evidence accepts real PNG screenshot signatures and dimensions', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-ios-app-store-real-'));
  const screenshotDir = path.join(dir, 'screenshots');
  const report = path.join(dir, 'ios-app-store-evidence.json');
  const submissionReadiness = path.join(dir, 'ios-app-store-submission-readiness.json');
  try {
    await mkdir(screenshotDir, { recursive: true });
    const screenshotShas = {};
    const ipadScreenshotShas = {};
    for (let index = 1; index <= 5; index += 1) {
      const iphoneBuffer = await readFile(path.join(appStoreScreenshotFixtureDir, `qwish-screenshot-${index}.png`));
      await writeFile(path.join(screenshotDir, `qwish-screenshot-${index}.png`), iphoneBuffer);
      screenshotShas[String(index)] = sha256(iphoneBuffer);

      const ipadBuffer = await readFile(path.join(appStoreScreenshotFixtureDir, `qwish-ipad-screenshot-${index}.png`));
      await writeFile(path.join(screenshotDir, `qwish-ipad-screenshot-${index}.png`), ipadBuffer);
      ipadScreenshotShas[String(index)] = sha256(ipadBuffer);
    }
    await writeValidSubmissionReadiness(submissionReadiness, {
      backendUrl: 'https://reviewer.qwish.app',
      screenshotDir,
      screenshotShas,
      ipadScreenshotShas,
    });

    const result = await runScript([
      '--operator', 'NG',
      '--backend-url', 'https://reviewer.qwish.app',
      '--test-account', 'reviewer account note',
      '--iap-notes', 'StoreKit sandbox products visible',
      '--submission-readiness', submissionReadiness,
      '--screenshot-dir', screenshotDir,
      '--report', report,
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, true);
    assert.equal(payload.nativeAssetCatalog, true);
    assert.equal(payload.screenshots, true);
    assert.equal(payload.ipadScreenshots, true);
    assert.equal(payload.screenshotContentUnique, true);
    assert.equal(payload.submissionReadiness, true);
    assert.equal(payload.checklist.satisfiedByThisEvidence, true);
    assert.equal(payload.compliance.submissionReadiness.ok, true);
    assert.equal(payload.compliance.submissionReadiness.submissionRun.backendUrl, 'https://reviewer.qwish.app');
    assert.equal(payload.compliance.submissionReadiness.submissionRun.startedAt, '2026-06-05T04:30:00.000Z');
    assert.equal(payload.compliance.submissionReadiness.submissionRun.completedAt, '2026-06-05T04:45:00.000Z');
    assert.ok(payload.assets.screenshots.every(item => item.ok === true));
    assert.ok(payload.assets.screenshots.every(item => /^[a-f0-9]{64}$/.test(item.sha256)));
    assert.ok(payload.assets.screenshots.every(item => item.validSignature === true));
    assert.ok(payload.assets.screenshots.every(item => item.dimensionsOk === true));
    assert.ok(payload.assets.screenshots.every(item => item.width === 1290 && item.height === 2796));
    assert.ok(payload.assets.ipadScreenshots.every(item => item.ok === true));
    assert.ok(payload.assets.ipadScreenshots.every(item => /^[a-f0-9]{64}$/.test(item.sha256)));
    assert.ok(payload.assets.ipadScreenshots.every(item => item.validSignature === true));
    assert.ok(payload.assets.ipadScreenshots.every(item => item.dimensionsOk === true));
    assert.ok(payload.assets.ipadScreenshots.every(item => item.width === 2064 && item.height === 2752));
    assert.equal(payload.assets.screenshotContent.checkedFiles, 10);
    assert.deepEqual(payload.assets.screenshotContent.duplicates, []);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
