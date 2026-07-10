import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const requiredScreens = [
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
const requiredIpadScreens = ['home', 'gacha', 'shop'];

async function runCapturePack(args) {
  const child = spawn(process.execPath, ['scripts/prepare-ios-native-ui-capture-pack.mjs', ...args], {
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

async function runNodeFile(file) {
  const child = spawn(process.execPath, [file], {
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

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function pngFixture(width = 320, height = 568, salt = 0) {
  const buffer = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buffer, 0);
  buffer.writeUInt32BE(13, 8);
  buffer.write('IHDR', 12, 'ascii');
  buffer.writeUInt32BE(width, 16);
  buffer.writeUInt32BE(height, 20);
  buffer[24] = 8;
  buffer[25] = 6;
  buffer[32] = salt & 0xff;
  return buffer;
}

test('iOS native UI capture pack creates a prompted Xcode screenshot helper without replacing evidence', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const checklist = await readFile(path.join(root, 'docs/IOS_LAUNCH_CHECKLIST.md'), 'utf8');
  const releaseNotes = await readFile(path.join(root, 'docs/RELEASE_NOTES_v1.0.md'), 'utf8');
  const runPackScript = await readFile(path.join(root, 'scripts/prepare-ios-native-run-pack.mjs'), 'utf8');
  const queueScript = await readFile(path.join(root, 'scripts/prepare-launch-unblock-queue.mjs'), 'utf8');

  assert.equal(pkg.scripts['ios:native-ui-capture-pack'], 'node scripts/prepare-ios-native-ui-capture-pack.mjs');
  assert.match(runbook, /ios:native-ui-capture-pack/);
  assert.match(checklist, /ios:native-ui-capture-pack/);
  assert.match(releaseNotes, /ios:native-ui-capture-pack/);
  assert.match(runPackScript, /ios:native-ui-capture-pack/);
  assert.match(queueScript, /ios:native-ui-capture-pack/);

  const help = await runCapturePack(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /prepare-ios-native-ui-capture-pack\.mjs/);
  assert.match(help.stdout, /full Xcode/);
  assert.match(help.stdout, /ios:native-ui-evidence/);
  assert.match(help.stdout, /--auto-capture/);
  assert.match(help.stdout, /--capture-delay/);

  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-ios-ui-capture-pack-'));
  try {
    const result = await runCapturePack([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro',
      '--ipad-device', 'iPad Pro 13-inch (M4)',
      '--backend-url', 'https://metal-ways-hunt.loca.lt',
      '--output-dir', dir,
      '--date-label', '2026-06-05-test',
      '--skip-probe',
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.status, 'blocked-before-native-ui-capture');
    assert.equal(payload.notLaunchEvidence, true);
    assert.equal(payload.replacesNativeUiEvidence, false);
    assert.equal(payload.requiresFullXcode, true);
    assert.equal(payload.requiresHumanNavigation, true);
    assert.equal(payload.requiresHumanReview, true);
    assert.equal(payload.supportsAutomatedScreenshots, true);
    assert.equal(payload.autoCapture, false);
    assert.equal(payload.captureDelaySeconds, 4);
    assert.equal(payload.supportsCaptureTargetLaunch, true);
    assert.equal(payload.requiresLaunchReadiness, true);
    assert.equal(payload.readinessDraftWritten, true);
    assert.equal(payload.readinessDraftPreserved, false);
    assert.match(payload.launchReadinessFile, /ios-native-ui-launch-readiness\.json/);
    assert.match(payload.sessionManifest, /ios-native-ui-capture-session\.json/);
    assert.match(payload.readinessBindingHelper, /ios-native-ui-bind-readiness-2026-06-05-test\.mjs/);
    assert.match(payload.operatorChecklist, /ios-native-ui-operator-checklist-2026-06-05-test\.md/);
    assert.equal(payload.operatorChecklistWritten, true);
    assert.equal(payload.operatorChecklistPreserved, false);
    assert.equal(payload.backendUrlOk, true);
    assert.deepEqual(payload.requiredScreens, requiredScreens);
    assert.deepEqual(payload.requiredIpadScreens, requiredIpadScreens);
    assert.equal(payload.requiredScreenshots, 15);
    assert.equal(payload.ipadDevice, 'iPad Pro 13-inch (M4)');
    assert.match(payload.nextCommands.join('\n'), /ios-native-ui-bind-readiness/);
    assert.match(payload.nextCommands.join('\n'), /ios:native-ui-evidence/);
    assert.match(payload.errors.join('\n'), /Xcode probe skipped/);

    const shellFile = path.resolve(root, payload.captureShell);
    const bindingHelperFile = path.resolve(root, payload.readinessBindingHelper);
    const operatorChecklistFile = path.resolve(root, payload.operatorChecklist);
    const markdownFile = path.resolve(root, payload.markdownFile);
    const reportFile = path.resolve(root, payload.reportFile);
    const mode = (await stat(shellFile)).mode;
    assert.equal(mode & 0o111, 0o111);
    assert.equal((await stat(bindingHelperFile)).mode & 0o111, 0o111);

    const shell = await readFile(shellFile, 'utf8');
    assert.match(shell, /xcodebuild/);
    assert.match(shell, /QWISH_API_BASE_URL/);
    assert.match(shell, /AUTO_CAPTURE="\$\{QWISH_IOS_AUTO_CAPTURE:-0\}"/);
    assert.match(shell, /CAPTURE_DELAY_SECONDS="\$\{QWISH_IOS_CAPTURE_DELAY:-4\}"/);
    assert.match(shell, /ios-native-ui-capture-session\.json/);
    assert.match(shell, /CAPTURE_RUN_ID/);
    assert.match(shell, /git -C "\$ROOT" rev-parse HEAD/);
    assert.match(shell, /CFBundleShortVersionString/);
    assert.match(shell, /screenshotsCaptured/);
    assert.match(shell, /IPAD_DEVICE_NAME/);
    assert.match(shell, /SIMCTL_CHILD_QWISH_API_BASE_URL/);
    assert.match(shell, /SIMCTL_CHILD_QWISH_CAPTURE_TARGET="\$screen"/);
    assert.match(shell, /QWISH_CAPTURE_TARGET=\$screen/);
    assert.match(shell, /Auto-capture mode is enabled/);
    assert.match(shell, /Prompted capture mode is enabled/);
    assert.match(shell, /sleep "\$CAPTURE_DELAY_SECONDS"/);
    assert.match(shell, /"autoCapture": os\.environ\["AUTO_CAPTURE"\] == "1"/);
    assert.match(shell, /"captureDelaySeconds": os\.environ\["CAPTURE_DELAY_SECONDS"\]/);
    assert.match(shell, /launch --terminate-running-process/);
    assert.match(shell, /xcrun simctl boot/);
    assert.match(shell, /xcrun simctl io "\$UDID" screenshot/);
    assert.match(shell, /ios-native-ui-login\.png/);
    assert.match(shell, /ios-native-ui-gacha-single\.png/);
    assert.match(shell, /ios-native-ui-gacha-ten\.png/);
    assert.match(shell, /ios-native-ui-shop-membership\.png/);
    assert.match(shell, /ios-native-ui-shop-coins\.png/);
    assert.match(shell, /ios-native-ui-shop-starshop\.png/);
    assert.match(shell, /ios-native-ui-profile\.png/);
    assert.match(shell, /ios-native-ui-ipad-home\.png/);
    assert.match(shell, /ios-native-ui-ipad-gacha\.png/);
    assert.match(shell, /ios-native-ui-ipad-shop\.png/);
    assert.match(shell, /ios-native-ui-bind-readiness-2026-06-05-test\.mjs/);
    assert.match(shell, /screenReviews\.<screen>/);
    assert.match(shell, /ipadScreenReviews\.<screen>/);
    assert.match(shell, /screenshotSha256/);
    assert.match(shell, /not launch evidence by itself/);

    const bindingHelper = await readFile(bindingHelperFile, 'utf8');
    assert.match(bindingHelper, /notLaunchEvidence: true/);
    assert.match(bindingHelper, /replacesNativeUiEvidence: false/);
    assert.match(bindingHelper, /replacesHumanReview: false/);
    assert.match(bindingHelper, /SESSION_MANIFEST_FILE/);
    assert.match(bindingHelper, /readJsonIfExists/);
    assert.match(bindingHelper, /sessionManifest\?\.captureRunId/);
    assert.match(bindingHelper, /sessionManifest\?\.gitCommit/);
    assert.match(bindingHelper, /readiness\.nativeRun/);
    assert.match(bindingHelper, /MIN_IOS_SCREENSHOT_WIDTH = 320/);
    assert.match(bindingHelper, /MIN_IOS_SCREENSHOT_HEIGHT = 568/);
    assert.match(bindingHelper, /MIN_IPAD_SCREENSHOT_WIDTH = 768/);
    assert.match(bindingHelper, /MIN_IPAD_SCREENSHOT_HEIGHT = 1024/);
    assert.match(bindingHelper, /hasPngSignature/);
    assert.match(bindingHelper, /pngDimensions/);
    assert.match(bindingHelper, /invalid-ios-native-ui-screenshots/);
    assert.match(bindingHelper, /duplicate-ios-native-ui-screenshots/);
    assert.match(bindingHelper, /invalid PNG signature/);
    assert.match(bindingHelper, /screenshot dimensions below \$\{minWidth\}x\$\{minHeight\}/);
    assert.match(bindingHelper, /seenSha256/);
    assert.match(bindingHelper, /IPAD_SCREENSHOT_FILES/);
    assert.match(bindingHelper, /sameNativeRunConfirmed/);
    assert.match(bindingHelper, /allScreenshotsFromSameRunConfirmed/);
    assert.match(bindingHelper, /reviewed: previous\.reviewed === true/);
    assert.match(bindingHelper, /screenshotSha256: state\.sha256/);
    assert.doesNotMatch(bindingHelper, /readiness\.ok\s*=/);
    assert.doesNotMatch(bindingHelper, /readiness\.checks\s*=/);
    assert.doesNotMatch(bindingHelper, /readiness\.defects\s*=/);

    const markdown = await readFile(markdownFile, 'utf8');
    assert.match(markdown, /iOS Native UI Capture Pack/);
    assert.match(markdown, /does not satisfy `ios:gate`/);
    assert.match(markdown, /Capture mode: prompted manual confirmation/);
    assert.match(markdown, /QWISH_IOS_AUTO_CAPTURE=1/);
    assert.match(markdown, /QWISH_IOS_CAPTURE_DELAY=<seconds>/);
    assert.match(markdown, /readiness JSON remains fail-closed/);
    assert.match(markdown, /Operator checklist:/);
    assert.match(markdown, /ios-native-ui-operator-checklist-2026-06-05-test\.md/);
    assert.match(markdown, /Launch readiness file:/);
    assert.match(markdown, /Capture session manifest:/);
    assert.match(markdown, /bash .*ios-native-ui-capture-2026-06-05-test\.sh/);
    assert.match(markdown, /ios-native-ui-launch-readiness\.json/);
    assert.match(markdown, /ios-native-ui-capture-session\.json/);
    assert.match(markdown, /native run id, git commit, app build label/);
    assert.match(markdown, /SHA256 Binding Helper/);
    assert.match(markdown, /ios-native-ui-bind-readiness-2026-06-05-test\.mjs/);
    assert.match(markdown, /refuses empty files, text placeholders, invalid PNG signatures, compact screenshots below 320x568, iPad regular screenshots below 768x1024, and duplicate screenshot content reused across screens/);
    assert.match(markdown, /screenReviews\.<screen>\.screenshotSha256/);
    assert.match(markdown, /ipadScreenReviews\.<screen>\.screenshotSha256/);
    assert.match(markdown, /`nativeRun` metadata/);
    assert.match(markdown, /preserves fail-closed/);
    assert.match(markdown, /npm run ios:native-ui-evidence/);

    const operatorChecklist = await readFile(operatorChecklistFile, 'utf8');
    assert.match(operatorChecklist, /iOS Native UI Operator Checklist \(2026-06-05\)/);
    assert.match(operatorChecklist, /Operator: NG/);
    assert.match(operatorChecklist, /Device \/ channel: iPhone 15 Pro/);
    assert.match(operatorChecklist, /Backend URL: https:\/\/metal-ways-hunt\.loca\.lt/);
    assert.match(operatorChecklist, /ios-native-ui-screenshots-2026-06-05-test/);
    assert.match(operatorChecklist, /ios-native-ui-gacha-single\.png/);
    assert.match(operatorChecklist, /ios-native-ui-shop-starshop\.png/);
    assert.match(operatorChecklist, /ios-native-ui-ipad-home\.png/);
    assert.match(operatorChecklist, /not a web preview or browser capture/);
    assert.match(operatorChecklist, /screenReviews\.<screen>/);
    assert.match(operatorChecklist, /ipadScreenReviews\.<screen>/);
    assert.match(operatorChecklist, /npm run ios:native-ui-evidence/);

    const readinessPath = path.join(dir, 'ios-native-ui-screenshots-2026-06-05-test/ios-native-ui-launch-readiness.json');
    const readiness = JSON.parse(await readFile(readinessPath, 'utf8'));
    assert.equal(readiness.ok, false);
    assert.equal(readiness.template, true);
    assert.equal(readiness.notLaunchEvidence, true);
    assert.equal(readiness.kind, 'ios-native-ui-launch-readiness');
    assert.equal(readiness.device, 'iPhone 15 Pro');
    assert.equal(readiness.baseUrl, 'https://metal-ways-hunt.loca.lt');
    assert.deepEqual(readiness.requiredNativeRunMetadata, [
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
    ]);
    assert.equal(readiness.nativeRun.nativeRunSessionId, '<stable id for this native UI screenshot run>');
    assert.equal(readiness.nativeRun.device, 'iPhone 15 Pro');
    assert.equal(readiness.nativeRun.baseUrl, 'https://metal-ways-hunt.loca.lt');
    assert.equal(readiness.nativeRun.appBuild, '<bundle version/build>');
    assert.equal(readiness.nativeRun.appCommit, '<git commit hash of reviewed native build>');
    assert.equal(readiness.nativeRun.screenshotSet, payload.captureDir);
    assert.equal(readiness.nativeRun.sameNativeRunConfirmed, false);
    assert.equal(readiness.nativeRun.allScreenshotsFromSameRunConfirmed, false);
    assert.equal(readiness.screenshots['gacha-single'], 'ios-native-ui-gacha-single.png');
    assert.equal(readiness.screenshots['shop-starshop'], 'ios-native-ui-shop-starshop.png');
    assert.equal(readiness.ipadScreenshots.home, 'ios-native-ui-ipad-home.png');
    assert.equal(readiness.ipadScreenshots.gacha, 'ios-native-ui-ipad-gacha.png');
    assert.equal(readiness.ipadScreenshots.shop, 'ios-native-ui-ipad-shop.png');
    assert.equal(readiness.checks.nativeSwiftUiConfirmed, false);
    assert.equal(readiness.checks.ipadRegularSidebarConfirmed, false);
    assert.equal(readiness.defects.webViewOrBrowserPreview, null);
    assert.equal(readiness.defects.ipadPhoneScaledLayout, null);
    assert.equal(Object.keys(readiness.screenReviews).length, 12);
    assert.equal(Object.keys(readiness.ipadScreenReviews).length, 3);
    assert.equal(readiness.screenReviews.login.reviewed, false);
    assert.equal(readiness.screenReviews.profile.screenshotSha256, '<sha256 of the reviewed PNG>');
    assert.equal(readiness.ipadScreenReviews.home.screenshotSha256, '<sha256 of the reviewed PNG>');

    const sessionManifestPath = path.join(dir, 'ios-native-ui-screenshots-2026-06-05-test/ios-native-ui-capture-session.json');
    await writeFile(sessionManifestPath, `${JSON.stringify({
      ok: false,
      notLaunchEvidence: true,
      replacesNativeUiEvidence: false,
      captureRunId: 'native-ui-20260605T010203Z-abcdef1',
      startedAt: '2026-06-05T01:02:03Z',
      completedAt: '2026-06-05T01:05:03Z',
      gitCommit: 'abcdef1234567890abcdef1234567890abcdef12',
      appBuild: '1.6.0 (42)',
      backendUrl: 'https://metal-ways-hunt.loca.lt',
      device: 'iPhone 15 Pro',
      deviceUdid: 'iphone-udid',
      ipadDevice: 'iPad Pro 13-inch (M4)',
      ipadDeviceUdid: 'ipad-udid',
      scheme: 'Qwish',
      configuration: 'Debug',
      appPath: '/tmp/Qwish.app',
      requiredScreenshots: 15,
      screenshotsCaptured: 15,
      screenshotFiles: [
        ...requiredScreens.map(screen => `ios-native-ui-${screen}.png`),
        ...requiredIpadScreens.map(screen => `ios-native-ui-ipad-${screen}.png`),
      ],
    }, null, 2)}\n`);
    await Promise.all(requiredScreens.map(screen => (
      writeFile(
        path.join(dir, `ios-native-ui-screenshots-2026-06-05-test/ios-native-ui-${screen}.png`),
        `native screenshot fixture for ${screen}`,
      )
    )));
    await Promise.all(requiredIpadScreens.map(screen => (
      writeFile(
        path.join(dir, `ios-native-ui-screenshots-2026-06-05-test/ios-native-ui-ipad-${screen}.png`),
        `native iPad screenshot fixture for ${screen}`,
      )
    )));
    const placeholderBindingResult = await runNodeFile(bindingHelperFile);
    assert.equal(placeholderBindingResult.code, 1);
    assert.match(placeholderBindingResult.stderr, /invalid-ios-native-ui-screenshots/);
    assert.match(placeholderBindingResult.stderr, /invalid PNG signature/);

    await Promise.all(requiredScreens.map(screen => (
      writeFile(
        path.join(dir, `ios-native-ui-screenshots-2026-06-05-test/ios-native-ui-${screen}.png`),
        pngFixture(320, 568, 1),
      )
    )));
    await Promise.all(requiredIpadScreens.map(screen => (
      writeFile(
        path.join(dir, `ios-native-ui-screenshots-2026-06-05-test/ios-native-ui-ipad-${screen}.png`),
        pngFixture(1024, 1366, 2),
      )
    )));
    const duplicateBindingResult = await runNodeFile(bindingHelperFile);
    assert.equal(duplicateBindingResult.code, 1);
    assert.match(duplicateBindingResult.stderr, /duplicate-ios-native-ui-screenshots/);

    await Promise.all(requiredScreens.map((screen, index) => (
      writeFile(
        path.join(dir, `ios-native-ui-screenshots-2026-06-05-test/ios-native-ui-${screen}.png`),
        pngFixture(320, 568, index + 1),
      )
    )));
    await Promise.all(requiredIpadScreens.map((screen, index) => (
      writeFile(
        path.join(dir, `ios-native-ui-screenshots-2026-06-05-test/ios-native-ui-ipad-${screen}.png`),
        pngFixture(1024, 1366, requiredScreens.length + index + 1),
      )
    )));
    const bindingResult = await runNodeFile(bindingHelperFile);
    assert.equal(bindingResult.code, 0, bindingResult.stderr);
    const bindingPayload = JSON.parse(bindingResult.stdout);
    assert.equal(bindingPayload.ok, true);
    assert.equal(bindingPayload.notLaunchEvidence, true);
    assert.equal(bindingPayload.replacesNativeUiEvidence, false);
    assert.equal(bindingPayload.replacesHumanReview, false);
    assert.equal(bindingPayload.bound.length, 15);
    assert.equal(bindingPayload.bound.every(item => item.width >= 320 && item.height >= 568), true);
    assert.match(bindingPayload.next, /Set nativeRun metadata/);

    const boundReadiness = JSON.parse(await readFile(readinessPath, 'utf8'));
    assert.equal(boundReadiness.ok, false);
    assert.equal(boundReadiness.template, true);
    assert.equal(boundReadiness.nativeRun.nativeRunSessionId, 'native-ui-20260605T010203Z-abcdef1');
    assert.equal(boundReadiness.nativeRun.screenshotSet, payload.captureDir);
    assert.equal(boundReadiness.nativeRun.appBuild, '1.6.0 (42)');
    assert.equal(boundReadiness.nativeRun.appCommit, 'abcdef1234567890abcdef1234567890abcdef12');
    assert.equal(boundReadiness.nativeRun.startedAt, '2026-06-05T01:02:03Z');
    assert.equal(boundReadiness.nativeRun.completedAt, '2026-06-05T01:05:03Z');
    assert.equal(boundReadiness.nativeRun.sameNativeRunConfirmed, false);
    assert.equal(boundReadiness.nativeRun.allScreenshotsFromSameRunConfirmed, false);
    assert.equal(boundReadiness.checks.nativeSwiftUiConfirmed, false);
    assert.equal(boundReadiness.defects.webViewOrBrowserPreview, null);
    assert.equal(boundReadiness.screenReviews.login.reviewed, false);
    assert.equal(boundReadiness.ipadScreenReviews.home.reviewed, false);
    assert.equal(
      boundReadiness.screenReviews.login.screenshotSha256,
      sha256(await readFile(path.join(dir, 'ios-native-ui-screenshots-2026-06-05-test/ios-native-ui-login.png'))),
    );
    assert.equal(boundReadiness.screenReviews.login.operatorNote, '');
    assert.equal(
      boundReadiness.ipadScreenReviews.home.screenshotSha256,
      sha256(await readFile(path.join(dir, 'ios-native-ui-screenshots-2026-06-05-test/ios-native-ui-ipad-home.png'))),
    );
    assert.equal(boundReadiness.ipadScreenReviews.home.operatorNote, '');
    assert.equal(boundReadiness.sha256Binding.notLaunchEvidence, true);
    assert.equal(boundReadiness.sha256Binding.replacesNativeUiEvidence, false);
    assert.equal(boundReadiness.sha256Binding.replacesHumanReview, false);
    assert.match(boundReadiness.sha256Binding.sessionManifest, /ios-native-ui-capture-session\.json/);

    const saved = JSON.parse(await readFile(reportFile, 'utf8'));
    assert.equal(saved.captureShell, payload.captureShell);
    assert.equal(saved.captureDir, payload.captureDir);
    assert.equal(saved.launchReadinessFile, payload.launchReadinessFile);
    assert.equal(saved.sessionManifest, payload.sessionManifest);
    assert.equal(saved.readinessBindingHelper, payload.readinessBindingHelper);
    assert.equal(saved.operatorChecklist, payload.operatorChecklist);
    assert.equal(saved.autoCapture, false);
    assert.equal(saved.captureDelaySeconds, 4);
    assert.equal(saved.xcodeProbe.skipped, true);

    await writeFile(readinessPath, '{"operatorFilled":true}\n');
    await writeFile(operatorChecklistFile, 'operator checklist filled\n');
    const preservedResult = await runCapturePack([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro',
      '--ipad-device', 'iPad Pro 13-inch (M4)',
      '--backend-url', 'https://metal-ways-hunt.loca.lt',
      '--output-dir', dir,
      '--date-label', '2026-06-05-test',
      '--skip-probe',
      '--json',
    ]);
    assert.equal(preservedResult.code, 0, preservedResult.stderr);
    const preserved = JSON.parse(preservedResult.stdout);
    assert.equal(preserved.readinessDraftWritten, false);
    assert.equal(preserved.readinessDraftPreserved, true);
    assert.equal(preserved.operatorChecklistWritten, false);
    assert.equal(preserved.operatorChecklistPreserved, true);
    assert.equal(await readFile(readinessPath, 'utf8'), '{"operatorFilled":true}\n');
    assert.equal(await readFile(operatorChecklistFile, 'utf8'), 'operator checklist filled\n');

    const forcedResult = await runCapturePack([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro',
      '--ipad-device', 'iPad Pro 13-inch (M4)',
      '--backend-url', 'https://metal-ways-hunt.loca.lt',
      '--output-dir', dir,
      '--date-label', '2026-06-05-test',
      '--skip-probe',
      '--force-readiness',
      '--json',
    ]);
    assert.equal(forcedResult.code, 0, forcedResult.stderr);
    assert.equal(JSON.parse(await readFile(readinessPath, 'utf8')).template, true);

    const autoResult = await runCapturePack([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro',
      '--ipad-device', 'iPad Pro 13-inch (M4)',
      '--backend-url', 'https://metal-ways-hunt.loca.lt',
      '--output-dir', dir,
      '--date-label', '2026-06-05-auto-test',
      '--skip-probe',
      '--auto-capture',
      '--capture-delay', '1.5',
      '--json',
    ]);
    assert.equal(autoResult.code, 0, autoResult.stderr);
    const autoPayload = JSON.parse(autoResult.stdout);
    assert.equal(autoPayload.ok, false);
    assert.equal(autoPayload.requiresHumanNavigation, false);
    assert.equal(autoPayload.requiresHumanReview, true);
    assert.equal(autoPayload.supportsAutomatedScreenshots, true);
    assert.equal(autoPayload.autoCapture, true);
    assert.equal(autoPayload.captureDelaySeconds, 1.5);
    const autoShell = await readFile(path.resolve(root, autoPayload.captureShell), 'utf8');
    assert.match(autoShell, /AUTO_CAPTURE="\$\{QWISH_IOS_AUTO_CAPTURE:-1\}"/);
    assert.match(autoShell, /CAPTURE_DELAY_SECONDS="\$\{QWISH_IOS_CAPTURE_DELAY:-1.5\}"/);
    assert.match(autoShell, /Waiting \$CAPTURE_DELAY_SECONDS seconds before auto-capturing ios-native-ui-\$screen\.png/);
    const autoMarkdown = await readFile(path.resolve(root, autoPayload.markdownFile), 'utf8');
    assert.match(autoMarkdown, /Capture mode: auto after 1.5s/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS native UI capture pack refuses placeholder or non-HTTPS backend URLs', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-ios-ui-capture-pack-url-'));
  try {
    const result = await runCapturePack([
      '--backend-url', 'https://qwish.example.com',
      '--output-dir', dir,
      '--date-label', '2026-06-05-test',
      '--skip-probe',
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.backendUrlOk, false);
    assert.match(payload.errors.join('\n'), /backend URL must be a real HTTPS URL/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
