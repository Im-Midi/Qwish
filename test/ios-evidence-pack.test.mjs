import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

async function runPack(args) {
  const child = spawn(process.execPath, ['scripts/prepare-ios-evidence-pack.mjs', ...args], {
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

test('iOS evidence pack writes no-go gate JSON and native evidence templates', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const releaseNotes = await readFile(path.join(root, 'docs/RELEASE_NOTES_v1.0.md'), 'utf8');
  assert.equal(pkg.scripts['ios:evidence-pack'], 'node scripts/prepare-ios-evidence-pack.mjs');
  assert.match(runbook, /ios:evidence-pack/);
  assert.match(releaseNotes, /ios:evidence-pack/);

  const help = await runPack(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /prepare-ios-evidence-pack\.mjs/);

  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-ios-evidence-pack-'));
  try {
    const result = await runPack([
      '--output-dir', dir,
      '--date-label', '2026-06-04-test',
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.status, 'no-go');
    assert.match(payload.jsonReport, /ios-launch-gate-2026-06-04-test\.json$/);
    assert.match(payload.markdownReport, /ios-evidence-pack-2026-06-04-test\.md$/);
    assert.equal(payload.swiftpmSmokeEvidence.ok, true);
    assert.match(payload.swiftpmSmokeEvidence.file, /docs\/prelaunch\/ios-swiftpm-smoke-\d{4}-\d{2}-\d{2}\.json$/);
    assert.equal(payload.swiftpmSmokeEvidence.nativeDeliveryAudit.ok, true);
    assert.equal(payload.swiftpmSmokeEvidence.nativeDeliveryAudit.wrapperMatches, 0);
    assert.equal(payload.swiftpmSmokeEvidence.nativeDeliveryAudit.dependencyMatches, 0);
    assert.equal(payload.swiftpmSmokeEvidence.nativeDeliveryAudit.checks.noWrapperPackageDependencies, true);
    assert.ok(payload.swiftpmSmokeEvidence.nativeDeliveryAudit.scannedFiles.includes('ios-native/QwishNative.xcodeproj/project.pbxproj'));
    assert.deepEqual(payload.blockers, [
      'ios-native-ui',
      'ios-storekit',
      'ios-native-animation',
      'ios-app-store-assets',
    ]);

    const gate = JSON.parse(await readFile(payload.jsonReport, 'utf8'));
    assert.equal(gate.ok, false);
    assert.equal(gate.summary.totalGates, 15);
    assert.equal(gate.summary.passed, 11);
    assert.equal(gate.summary.blockers, 4);
    assert.match(gate.evidenceFiles.appStoreEvidence, /docs\/prelaunch\/ios-app-store-evidence-\d{4}-\d{2}-\d{2}\.json$/);
    assert.equal(gate.gates.find(item => item.id === 'ios-app-store-assets').ok, false);

    const markdown = await readFile(payload.markdownReport, 'utf8');
    assert.match(markdown, /Qwish iOS Native Evidence Pack/);
    assert.match(markdown, /Status: NO-GO/);
    assert.match(markdown, /WebView \/ Capacitor packages are allowed only for temporary QA previews/);
    assert.match(markdown, /Supporting Native Compile Evidence/);
    assert.match(markdown, /SwiftPM smoke \| PASS \| docs\/prelaunch\/ios-swiftpm-smoke-\d{4}-\d{2}-\d{2}\.json/);
    assert.match(markdown, /nativeDeliveryAudit:pass, wrapperMatches:0/);
    assert.match(markdown, /does not satisfy Xcode simulator\/device screenshots, StoreKit sandbox purchase reviews, or native animation visual review files/);
    assert.match(markdown, /ios-swiftui-source/);
    assert.match(markdown, /ios-swiftui-app-entry-source/);
    assert.match(markdown, /ios-xcode-project-source/);
    assert.match(markdown, /ios-native-session-source/);
    assert.match(markdown, /ios-native-game-data-source/);
    assert.match(markdown, /ios-storekit-source/);
    assert.match(markdown, /ios-native-animation-source/);
    assert.match(markdown, /ios-account-deletion-source/);
    assert.match(markdown, /SwiftUI Native UI Evidence/);
    assert.match(markdown, /npm run ios:native-ui-evidence/);
    assert.match(markdown, /ios-native-ui-launch-readiness\.json/);
    assert.match(markdown, /nativeUiReadiness/);
    assert.match(markdown, /"screenshots": \{/);
    assert.match(markdown, /"baseUrl": "https:\/\/qwish\.example\.com"/);
    assert.match(markdown, /"gachaProbabilityDisclosureVisible": true/);
    assert.match(markdown, /"shopAppleIapDisclosureVisible": true/);
    assert.match(markdown, /"webViewOrBrowserPreview": false/);
    assert.match(markdown, /"blurredWarehouseSprite": false/);
    assert.match(markdown, /StoreKit 2 Sandbox Purchase Evidence/);
    assert.match(markdown, /npm run ios:storekit-evidence/);
    assert.match(markdown, /com\.qwish\.membership\.v1/);
    assert.match(markdown, /com\.qwish\.membership\.v2/);
    assert.match(markdown, /com\.qwish\.membership\.v3/);
    assert.match(markdown, /storeKitReadiness/);
    assert.match(markdown, /"backendUrl": "https:\/\/qwish\.example\.com"/);
    assert.match(markdown, /"membershipV1V2V3Purchased": true/);
    assert.match(markdown, /"walletOrTestPaymentEntry": false/);
    assert.match(markdown, /Native Sprite Sheet Animation Evidence/);
    assert.match(markdown, /npm run ios:animation-evidence/);
    assert.match(markdown, /SwiftUI Canvas/);
    assert.match(markdown, /ios-animation-visual-quality\.json/);
    assert.match(markdown, /"reviewedAt": "YYYY-MM-DDTHH:mm:ss.sssZ"/);
    assert.match(markdown, /"zeroGifRuntimeConfirmed": true/);
    assert.match(markdown, /"blackLineArtifacts": false/);
    assert.match(markdown, /"retainedGhosting": false/);
    assert.match(markdown, /\| ios-app-store-assets \| 20, 21, 22, 23, 24, 25 \| BLOCK \| docs\/prelaunch\/ios-app-store-evidence-\d{4}-\d{2}-\d{2}\.json \| App Store submission asset evidence is incomplete\. \|/);
    assert.match(markdown, /Final iOS Gate Command/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
