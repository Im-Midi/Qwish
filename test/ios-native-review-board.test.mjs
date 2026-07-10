import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const tinyPng = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

async function runReviewBoard(args) {
  const child = spawn(process.execPath, ['scripts/prepare-ios-native-review-board.mjs', ...args], {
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

test('iOS native review board summarizes native launch gaps without replacing evidence', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const checklist = await readFile(path.join(root, 'docs/IOS_LAUNCH_CHECKLIST.md'), 'utf8');
  const releaseNotes = await readFile(path.join(root, 'docs/RELEASE_NOTES_v1.0.md'), 'utf8');
  const runPackScript = await readFile(path.join(root, 'scripts/prepare-ios-native-run-pack.mjs'), 'utf8');
  const queueScript = await readFile(path.join(root, 'scripts/prepare-launch-unblock-queue.mjs'), 'utf8');

  assert.equal(pkg.scripts['ios:native-review-board'], 'node scripts/prepare-ios-native-review-board.mjs');
  assert.match(runbook, /ios:native-review-board/);
  assert.match(checklist, /ios:native-review-board/);
  assert.match(releaseNotes, /ios:native-review-board/);
  assert.match(runPackScript, /ios:native-review-board/);
  assert.match(queueScript, /ios:native-review-board/);

  const help = await runReviewBoard(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /prepare-ios-native-review-board\.mjs/);
  assert.match(help.stdout, /does not satisfy ios:gate/);

  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-ios-native-review-board-'));
  const nativeUiDir = path.join(dir, 'ios-native-ui-screenshots-2026-06-05-test');
  const storekitDir = path.join(dir, 'ios-storekit-review-2026-06-05-test');
  const animationDir = path.join(dir, 'ios-animation-review-2026-06-05-test');
  try {
    await mkdir(nativeUiDir, { recursive: true });
    await mkdir(storekitDir, { recursive: true });
    await mkdir(animationDir, { recursive: true });
    await writeFile(path.join(nativeUiDir, 'ios-native-ui-login.png'), tinyPng);
    await writeFile(path.join(storekitDir, 'ios-storekit-product-fetch.json'), '{"ok":false}\n');
    await writeFile(path.join(animationDir, 'ios-animation-movement.mp4'), Buffer.from('00000018667479706d703432', 'hex'));

    const result = await runReviewBoard([
      '--operator', 'NG',
      '--device', 'iPhone 15 Pro Simulator / iOS 18',
      '--backend-url', 'https://metal-ways-hunt.loca.lt',
      '--native-ui-dir', nativeUiDir,
      '--storekit-dir', storekitDir,
      '--animation-dir', animationDir,
      '--output-dir', dir,
      '--date-label', '2026-06-05-test',
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, true);
    assert.equal(payload.status, 'review-board-ready');
    assert.equal(payload.notLaunchEvidence, true);
    assert.equal(payload.replacesNativeEvidence, false);
    assert.equal(payload.replacesStoreKitEvidence, false);
    assert.equal(payload.replacesAnimationEvidence, false);
    assert.equal(payload.requiresFullXcode, true);
    assert.equal(payload.requiresHumanReview, true);
    assert.equal(payload.requiredArtifacts.total, 29);
    assert.equal(payload.requiredArtifacts.present, 2);
    assert.equal(payload.requiredArtifacts.missing, 27);
    assert.match(payload.htmlFile, /ios-native-review-board-2026-06-05-test\.html$/);
    assert.match(payload.commands.evidence, /ios:native-ui-evidence/);
    assert.match(payload.commands.evidence, /ios:storekit-evidence/);
    assert.match(payload.commands.evidence, /ios:animation-evidence/);
    assert.match(payload.commands.gate, /ios:gate/);
    assert.match(payload.commands.nativeUiCapture, /--ipad-device "iPad Pro 13-inch \(M4\)"/);

    const nativeUi = payload.sections.find(section => section.id === 'ios-native-ui');
    const storekit = payload.sections.find(section => section.id === 'ios-storekit');
    const animation = payload.sections.find(section => section.id === 'ios-native-animation');
    assert.equal(nativeUi.required, 16);
    assert.equal(storekit.required, 8);
    assert.equal(animation.required, 5);
    assert.equal(nativeUi.present, 1);
    assert.equal(storekit.present, 0);
    assert.equal(animation.present, 1);

    const html = await readFile(path.resolve(root, payload.htmlFile), 'utf8');
    assert.match(html, /iOS Native Review Board/);
    assert.match(html, /This page is operator guidance only/);
    assert.match(html, /Native UI/);
    assert.match(html, /StoreKit 2/);
    assert.match(html, /Native Animation/);
    assert.match(html, /ios-native-ui-login\.png/);
    assert.match(html, /ios-native-ui-gacha-single\.png/);
    assert.match(html, /ios-native-ui-shop-starshop\.png/);
    assert.match(html, /ios-native-ui-ipad-home\.png/);
    assert.match(html, /ios-native-ui-ipad-gacha\.png/);
    assert.match(html, /ios-native-ui-ipad-shop\.png/);
    assert.match(html, /ios-storekit-launch-readiness\.json/);
    assert.match(html, /ios-animation-visual-quality\.json/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
