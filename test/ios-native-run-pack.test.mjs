import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

async function runPack(args) {
  const child = spawn(process.execPath, ['scripts/prepare-ios-native-run-pack.mjs', ...args], {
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

test('iOS native run pack bundles operator checklists without replacing real evidence', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const checklist = await readFile(path.join(root, 'docs/IOS_LAUNCH_CHECKLIST.md'), 'utf8');
  const releaseNotes = await readFile(path.join(root, 'docs/RELEASE_NOTES_v1.0.md'), 'utf8');
  const queueScript = await readFile(path.join(root, 'scripts/prepare-launch-unblock-queue.mjs'), 'utf8');
  assert.equal(pkg.scripts['ios:native-run-pack'], 'node scripts/prepare-ios-native-run-pack.mjs');
  assert.equal(pkg.scripts['ios:native-review-board'], 'node scripts/prepare-ios-native-review-board.mjs');
  assert.equal(pkg.scripts['ios:native-ui-capture-pack'], 'node scripts/prepare-ios-native-ui-capture-pack.mjs');
  assert.equal(pkg.scripts['ios:storekit-review-pack'], 'node scripts/prepare-ios-storekit-review-pack.mjs');
  assert.equal(pkg.scripts['ios:animation-review-pack'], 'node scripts/prepare-ios-animation-review-pack.mjs');
  assert.match(runbook, /ios:native-run-pack/);
  assert.match(runbook, /ios:native-review-board/);
  assert.match(runbook, /ios:native-ui-capture-pack/);
  assert.match(runbook, /ios:storekit-review-pack/);
  assert.match(runbook, /ios:animation-review-pack/);
  assert.match(checklist, /ios:native-run-pack/);
  assert.match(checklist, /ios:native-review-board/);
  assert.match(checklist, /ios:native-ui-capture-pack/);
  assert.match(checklist, /ios:storekit-review-pack/);
  assert.match(checklist, /ios:animation-review-pack/);
  assert.match(releaseNotes, /ios:native-run-pack/);
  assert.match(releaseNotes, /ios:native-review-board/);
  assert.match(releaseNotes, /ios:native-ui-capture-pack/);
  assert.match(releaseNotes, /ios:storekit-review-pack/);
  assert.match(releaseNotes, /ios:animation-review-pack/);
  assert.match(queueScript, /ios:native-run-pack/);
  assert.match(queueScript, /ios:native-review-board/);
  assert.match(queueScript, /ios:native-ui-capture-pack/);
  assert.match(queueScript, /ios:storekit-review-pack/);
  assert.match(queueScript, /ios:animation-review-pack/);

  const help = await runPack(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /prepare-ios-native-run-pack\.mjs/);
  assert.match(help.stdout, /does not satisfy ios:gate/);

  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-ios-native-run-pack-'));
  try {
    const result = await runPack([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro Simulator / iOS 18',
      '--backend-url', 'https://qwish.example.com',
      '--output-dir', dir,
      '--date-label', '2026-06-05-test',
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, true);
    assert.equal(payload.status, 'ready-for-ios-evidence-run');
    assert.equal(payload.notLaunchEvidence, true);
    assert.equal(payload.replacesIosGateEvidence, false);
    assert.match(payload.fieldCaptureShell, /ios-native-field-capture-2026-06-05-test\.sh/);
    assert.equal(payload.requiresXcodeDeviceEvidence, true);
    assert.equal(payload.requiresStoreKitSandboxEvidence, true);
    assert.equal(payload.requiresNativeAnimationReview, true);
    assert.equal(payload.checklistResults.nativeUi.mode, 'operator-checklist');
    assert.equal(payload.checklistResults.storekit.mode, 'operator-checklist');
    assert.equal(payload.checklistResults.animation.mode, 'operator-checklist');
    assert.equal(payload.checklistResults.nativeUi.readinessCoverageMatrix.length, 21);
    assert.equal(payload.checklistResults.storekit.readinessCoverageMatrix.length, 21);
    assert.equal(payload.checklistResults.animation.readinessCoverageMatrix.length, 15);
    const appStoreEvidence = payload.existingEvidence.find(item => item.id === 'ios-app-store-assets');
    assert.equal(appStoreEvidence.present, true);
    assert.equal(appStoreEvidence.ok, false);
    assert.match(appStoreEvidence.file, /docs\/prelaunch\/ios-app-store-evidence-\d{4}-\d{2}-\d{2}\.json$/);
    assert.ok(appStoreEvidence.errors.length > 0);
    assert.deepEqual(
      payload.checklistResults.nativeUi.readinessCoverageMatrix.find(item => item.key === 'shopGachaControlsVisible').artifacts,
      ['ios-native-ui-shop.png', 'ios-native-ui-shop-membership.png', 'ios-native-ui-shop-coins.png', 'ios-native-ui-shop-starshop.png', 'ios-native-ui-gacha.png', 'ios-native-ui-gacha-single.png', 'ios-native-ui-gacha-ten.png'],
    );
    assert.deepEqual(
      payload.checklistResults.storekit.readinessCoverageMatrix.find(item => item.key === 'backendReceiptVerified').artifacts,
      ['ios-storekit-backend-verification'],
    );
    assert.deepEqual(
      payload.checklistResults.animation.readinessCoverageMatrix.find(item => item.key === 'blackLineArtifacts').artifacts,
      ['ios-animation-movement', 'ios-animation-battle', 'ios-animation-gacha'],
    );
    assert.match(payload.commands.evidence.join('\n'), /ios:native-review-board/);
    assert.match(payload.commands.evidence.join('\n'), /ios:native-ui-capture-pack/);
    assert.match(payload.commands.evidence.join('\n'), /--ipad-device "iPad Pro 13-inch \(M4\)"/);
    assert.match(payload.commands.evidence.join('\n'), /ios:storekit-review-pack/);
    assert.match(payload.commands.evidence.join('\n'), /ios-storekit-sandbox-capture-2026-06-05-test\.sh/);
    assert.match(payload.commands.evidence.join('\n'), /ios:animation-review-pack/);
    assert.match(payload.commands.evidence.join('\n'), /ios:readiness-templates/);
    assert.match(payload.commands.evidence.join('\n'), /ios:native-ui-evidence/);
    assert.match(payload.commands.evidence.join('\n'), /ios:storekit-evidence/);
    assert.match(payload.commands.evidence.join('\n'), /ios:animation-evidence/);
    assert.match(payload.commands.gate.join('\n'), /ios:gate/);
    assert.match(payload.commands.gate.join('\n'), /--app-store-evidence docs\/prelaunch\/ios-app-store-evidence-\d{4}-\d{2}-\d{2}\.json/);
    assert.ok(payload.remainingBlockers.includes('missing real Xcode simulator/device native UI evidence'));
    assert.ok(payload.remainingBlockers.includes('missing real StoreKit sandbox/TestFlight evidence'));
    assert.ok(payload.remainingBlockers.includes('missing real native animation visual review evidence'));
    assert.ok(payload.remainingBlockers.includes('missing final public HTTPS App Store reviewer backend and Review Notes evidence'));

    const nativeUi = payload.sections.find(section => section.id === 'ios-native-ui');
    const storekit = payload.sections.find(section => section.id === 'ios-storekit');
    const animation = payload.sections.find(section => section.id === 'ios-native-animation');
    assert.equal(nativeUi.requiredArtifacts.length, 16);
    assert.match(nativeUi.requiredArtifacts.map(item => item.expected).join('\n'), /ios-native-ui-profile\.png/);
    assert.match(nativeUi.requiredArtifacts.map(item => item.expected).join('\n'), /ios-native-ui-gacha-single\.png/);
    assert.match(nativeUi.requiredArtifacts.map(item => item.expected).join('\n'), /ios-native-ui-shop-starshop\.png/);
    assert.match(nativeUi.requiredArtifacts.map(item => item.expected).join('\n'), /ios-native-ui-ipad-home\.png/);
    assert.match(nativeUi.requiredArtifacts.map(item => item.expected).join('\n'), /ios-native-ui-ipad-gacha\.png/);
    assert.match(nativeUi.requiredArtifacts.map(item => item.expected).join('\n'), /ios-native-ui-ipad-shop\.png/);
    assert.match(nativeUi.requiredArtifacts.map(item => item.expected).join('\n'), /ios-native-ui-launch-readiness\.json/);
    assert.equal(storekit.requiredArtifacts.length, 8);
    assert.match(storekit.requiredArtifacts.map(item => item.expected).join('\n'), /ios-storekit-backend-verification/);
    assert.match(storekit.requiredArtifacts.map(item => item.expected).join('\n'), /ios-storekit-launch-readiness\.json/);
    assert.equal(animation.requiredArtifacts.length, 5);
    assert.match(animation.requiredArtifacts.map(item => item.expected).join('\n'), /ios-animation-gacha/);
    assert.match(animation.requiredArtifacts.map(item => item.expected).join('\n'), /ios-animation-visual-quality\.json/);

    const markdown = await readFile(path.resolve(root, payload.markdownFile), 'utf8');
    assert.match(markdown, /iOS Native Launch Run Pack/);
    assert.match(markdown, /does not satisfy ios:gate/);
    assert.match(markdown, /Field Capture Prep/);
    assert.match(markdown, /ios-native-field-capture-2026-06-05-test\.sh/);
    assert.match(markdown, /Native UI/);
    assert.match(markdown, /StoreKit 2/);
    assert.match(markdown, /Native Animation/);
    assert.match(markdown, /npm run ios:native-ui-evidence/);
    assert.match(markdown, /ios-storekit-sandbox-capture-2026-06-05-test\.sh/);
    assert.match(markdown, /npm run ios:storekit-evidence/);
    assert.match(markdown, /npm run ios:animation-evidence/);

    const fieldShell = await readFile(path.join(dir, 'ios-native-field-capture-2026-06-05-test.sh'), 'utf8');
    assert.match(fieldShell, /Field capture prep is complete/);
    assert.match(fieldShell, /This script is not launch evidence/);
    assert.match(fieldShell, /Temporary tunnel backends are rehearsal-only/);
    assert.match(fieldShell, /final production backend domain/);
    assert.match(fieldShell, /Private\/local\/reserved backend hosts are rehearsal-only/);
    assert.match(fieldShell, /npm run ios:native-ui-capture-pack/);
    assert.match(fieldShell, /npm run ios:storekit-review-pack/);
    assert.match(fieldShell, /npm run ios:animation-review-pack/);
    assert.match(fieldShell, /npm run ios:native-review-board/);
    assert.match(fieldShell, /npm run ios:native-ui-evidence/);
    assert.match(fieldShell, /npm run ios:storekit-evidence/);
    assert.match(fieldShell, /npm run ios:animation-evidence/);
    assert.match(fieldShell, /npm run ios:gate/);
    assert.match(fieldShell, /ios-app-store-evidence-\d{4}-\d{2}-\d{2}\.json/);
    assert.doesNotMatch(fieldShell, /ok=true/);

    const nativeChecklist = await readFile(path.join(dir, 'ios-native-ui-operator-checklist-2026-06-05-test.md'), 'utf8');
    const storekitChecklist = await readFile(path.join(dir, 'ios-storekit-operator-checklist-2026-06-05-test.md'), 'utf8');
    const animationChecklist = await readFile(path.join(dir, 'ios-animation-operator-checklist-2026-06-05-test.md'), 'utf8');
    assert.match(nativeChecklist, /iOS Native UI Operator Checklist/);
    assert.match(nativeChecklist, /Launch Coverage Matrix/);
    assert.match(nativeChecklist, /shopGachaControlsVisible/);
    assert.match(nativeChecklist, /ios-native-ui-shop\.png, ios-native-ui-shop-membership\.png, ios-native-ui-shop-coins\.png, ios-native-ui-shop-starshop\.png, ios-native-ui-gacha\.png, ios-native-ui-gacha-single\.png, ios-native-ui-gacha-ten\.png/);
    assert.match(nativeChecklist, /blurredWarehouseSprite/);
    assert.match(storekitChecklist, /iOS StoreKit Sandbox Operator Checklist/);
    assert.match(storekitChecklist, /Launch Coverage Matrix/);
    assert.match(storekitChecklist, /backendReceiptVerified/);
    assert.match(storekitChecklist, /ios-storekit-backend-verification/);
    assert.match(storekitChecklist, /thirdPartyPaymentEntry/);
    assert.match(animationChecklist, /iOS Native Animation Operator Checklist/);
    assert.match(animationChecklist, /Launch Coverage Matrix/);
    assert.match(animationChecklist, /blackLineArtifacts/);
    assert.match(animationChecklist, /ios-animation-movement, ios-animation-battle, ios-animation-gacha/);
    assert.match(animationChecklist, /gifFallback/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('iOS native field capture shell refuses rehearsal tunnel backends before pack prep', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-ios-native-field-capture-'));
  try {
    const result = await runPack([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro Simulator / iOS 18',
      '--backend-url', 'https://metal-ways-hunt.loca.lt',
      '--output-dir', dir,
      '--date-label', '2026-06-05-tunnel',
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    const shellPath = path.join(dir, 'ios-native-field-capture-2026-06-05-tunnel.sh');
    assert.equal(payload.fieldCaptureShell, path.relative(root, shellPath).split(path.sep).join('/'));

    const shellText = await readFile(shellPath, 'utf8');
    assert.match(shellText, /BACKEND_HOST="metal-ways-hunt\.loca\.lt"/);
    assert.match(shellText, /Temporary tunnel backends are rehearsal-only/);
    assert.match(shellText, /rerun this iOS field capture coordinator on the final production backend domain/);

    const run = spawn('bash', [shellPath], {
      cwd: root,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    run.stdout.on('data', d => { stdout += d; });
    run.stderr.on('data', d => { stderr += d; });
    const code = await new Promise(resolve => run.once('exit', resolve));
    assert.equal(code, 2);
    assert.equal(stdout, '');
    assert.match(stderr, /Temporary tunnel backends are rehearsal-only/);
    assert.doesNotMatch(stderr, /Preparing native UI capture pack/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
