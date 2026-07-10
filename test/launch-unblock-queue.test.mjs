import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { repoRelativePath } from '../scripts/prepare-launch-unblock-queue.mjs';

const root = path.resolve(import.meta.dirname, '..');

async function runQueue(args) {
  const child = spawn(process.execPath, ['scripts/prepare-launch-unblock-queue.mjs', ...args], {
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

test('launch unblock queue combines Web and iOS blockers with next commands', async () => {
  assert.equal(
    repoRelativePath('/another-runner/work/Qwish/docs/E2E_ARTIFACT_MANIFEST.json'),
    'docs/E2E_ARTIFACT_MANIFEST.json',
  );
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const releaseNotes = await readFile(path.join(root, 'docs/RELEASE_NOTES_v1.0.md'), 'utf8');
  assert.equal(pkg.scripts['launch:unblock-queue'], 'node scripts/prepare-launch-unblock-queue.mjs');
  assert.match(runbook, /launch:unblock-queue/);
  assert.match(releaseNotes, /launch:unblock-queue/);

  const help = await runQueue(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /prepare-launch-unblock-queue\.mjs/);

  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-launch-unblock-queue-'));
  try {
    const result = await runQueue([
      '--latest', '/definitely/missing/latest-prelaunch-backup.json',
      '--native-ui-evidence', 'docs/prelaunch/ios-native-ui-evidence-2026-06-13.json',
      '--storekit-evidence', 'docs/prelaunch/ios-storekit-evidence-2026-06-13.json',
      '--animation-evidence', 'docs/prelaunch/ios-animation-evidence-2026-06-05.json',
      '--app-store-evidence', 'docs/prelaunch/ios-app-store-evidence-2026-06-05.json',
      '--output-dir', dir,
      '--date-label', '2026-06-05-test',
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.status, 'no-go');
    assert.match(payload.jsonReport, /launch-unblock-queue-2026-06-05-test\.json$/);
    assert.match(payload.markdownReport, /launch-unblock-queue-2026-06-05-test\.md$/);
    assert.ok(payload.blockers.includes('web:firewall-https'));
    assert.ok(payload.blockers.includes('web:manual-e2e-happy-path'));
    assert.equal(payload.blockers.includes('web:browser-matrix'), false);
    assert.ok(payload.blockers.includes('ios:ios-native-ui'));
    assert.ok(payload.blockers.includes('ios:ios-storekit'));
    assert.ok(payload.blockers.includes('ios:ios-native-animation'));

    const queue = JSON.parse(await readFile(payload.jsonReport, 'utf8'));
    assert.equal(queue.summary.totalBlockers, payload.blockers.length);
    assert.equal(queue.items[0].id, 'firewall-https');
    const firewallHttps = queue.items.find(item => item.id === 'firewall-https');
    const manualE2e = queue.items.find(item => item.id === 'manual-e2e-happy-path');
    const browserMatrix = queue.items.find(item => item.id === 'browser-matrix');
    const iosNativeUi = queue.items.find(item => item.id === 'ios-native-ui');
    const iosStorekit = queue.items.find(item => item.id === 'ios-storekit');
    const iosAnimation = queue.items.find(item => item.id === 'ios-native-animation');
    assert.equal(firewallHttps.platform, 'web');
    assert.equal(firewallHttps.details.publicUrl.temporaryTunnel, true);
    assert.match(firewallHttps.nextCommand.join('\n'), /prelaunch:network-evidence/);
    assert.match(firewallHttps.nextCommand.join('\n'), /ios App Store reviewer backend evidence command|App Store reviewer backend/i);
    assert.match(firewallHttps.nextCommand.join('\n'), /--test-account "<review test account stored in App Store Connect notes>"/);
    assert.match(firewallHttps.nextCommand.join('\n'), /--iap-notes "<StoreKit sandbox products and reviewer IAP notes>"/);
    assert.match(firewallHttps.nextCommand.join('\n'), /manual-e2e-field-capture-YYYY-MM-DD\.sh/);
    assert.match(firewallHttps.supportingEvidence.map(item => item.file).join('\n'), /network-evidence-2026-06-04\.json/);
    assert.match(firewallHttps.supportingEvidence.map(item => item.summary || '').join('\n'), /publicUrl=temporary-tunnel/);
    assert.match(manualE2e.details.artifactManifest.file, /docs\/E2E_ARTIFACT_MANIFEST\.json$/);
    assert.equal(manualE2e.details.artifactManifest.ok, true);
    assert.equal(manualE2e.details.artifactManifest.requiredCases, 15);
    assert.ok(manualE2e.details.artifactManifest.requiredExtensions.includes('.png'));
    assert.equal(manualE2e.requiredArtifacts.summary.total, 16);
    assert.match(manualE2e.requiredArtifacts.items.map(item => item.expected).join('\n'), /manual-e2e-artifacts-2026-06-05-test\/E2E-PP-HP-15/);
    assert.match(manualE2e.requiredArtifacts.items.map(item => item.expected).join('\n'), /manual-e2e-artifacts-2026-06-05-test\/manual-e2e-launch-readiness\.json/);
    assert.match(manualE2e.nextCommand.join('\n'), /prelaunch:manual-e2e-run-pack/);
    assert.match(manualE2e.nextCommand.join('\n'), /manual-e2e run pack|manual-e2e-run-pack|bundles preflights/);
    assert.match(manualE2e.nextCommand.join('\n'), /manual-e2e-field-capture-YYYY-MM-DD\.sh/);
    assert.match(manualE2e.nextCommand.join('\n'), /prelaunch:manual-e2e-fixtures/);
    assert.match(manualE2e.nextCommand.join('\n'), /manual-e2e-fixtures-YYYY-MM-DD/);
    assert.match(manualE2e.nextCommand.join('\n'), /prelaunch:manual-e2e-api-readiness/);
    assert.match(manualE2e.nextCommand.join('\n'), /manual-e2e-api-readiness-YYYY-MM-DD/);
    assert.match(manualE2e.nextCommand.join('\n'), /prelaunch:manual-e2e-readiness/);
    assert.match(manualE2e.nextCommand.join('\n'), /manual-e2e-readiness-artifacts-YYYY-MM-DD/);
    assert.match(manualE2e.nextCommand.join('\n'), /prelaunch:manual-e2e-artifact-pack/);
    assert.match(manualE2e.nextCommand.join('\n'), /--timeout-ms 60000/);
    assert.match(manualE2e.nextCommand.join('\n'), /prelaunch:manual-e2e-readiness-template/);
    assert.match(manualE2e.nextCommand.join('\n'), /prelaunch:manual-e2e-diagnostics/);
    assert.match(manualE2e.nextCommand.join('\n'), /prelaunch:manual-e2e-evidence/);
    assert.match(manualE2e.nextCommand.join('\n'), /manual-e2e-launch-readiness\.json/);
    const manualSupportingFiles = manualE2e.supportingEvidence.map(item => item.file).join('\n');
    const manualSupportingSummaries = manualE2e.supportingEvidence.map(item => `${item.label}: ${item.summary || ''}`).join('\n');
    assert.match(manualSupportingFiles, /manual-e2e-run-pack-2026-06-13\.json/);
    assert.match(manualSupportingFiles, /manual-e2e-artifact-pack-2026-06-13\.json/);
    assert.match(manualSupportingFiles, /manual-e2e-candidate-artifacts-2026-06-05-local\.json/);
    assert.match(manualSupportingFiles, /manual-e2e-candidate-artifacts-validation-2026-06-05-local\.json/);
    assert.match(manualSupportingFiles, /manual-e2e-review-board-2026-06-13\.json/);
    assert.match(manualSupportingFiles, /manual-e2e-diagnostics-2026-06-13\.json/);
    assert.match(manualSupportingFiles, /shop-gacha-layout-diagnostics-2026-06-06\.json/);
    assert.match(manualSupportingSummaries, /Manual E2E run pack: ok=true, status=ready-for-human-run/);
    assert.match(manualSupportingSummaries, /preflights=3\/3/);
    assert.match(manualSupportingSummaries, /Manual E2E artifact pack: ok=true, status=ready-for-manual-artifact-capture/);
    assert.match(manualSupportingSummaries, /formalArtifacts=0\/15/);
    assert.match(manualSupportingSummaries, /Manual E2E candidate artifacts: ok=true, candidateArtifacts=15\/15/);
    assert.match(manualSupportingSummaries, /Manual E2E candidate validation: ok=true, validatedArtifacts=15\/15/);
    assert.match(manualSupportingSummaries, /Manual E2E review board: ok=true, status=review-board-ready/);
    assert.match(manualSupportingSummaries, /Shop\/gacha layout diagnostics: ok=true, layoutRuns=4\/4, overflowMax=0, brokenImages=0/);
    assert.equal(browserMatrix, undefined);
    assert.equal(iosStorekit.platform, 'ios');
    assert.match(iosStorekit.nextCommand.join('\n'), /ios-storekit-launch-readiness\.json/);
    const iosNativeUiSupportingFiles = iosNativeUi.supportingEvidence.map(item => item.file).join('\n');
    const iosNativeUiSupportingSummaries = iosNativeUi.supportingEvidence.map(item => `${item.label}: ${item.summary || ''}`).join('\n');
    assert.match(iosNativeUiSupportingFiles, /ios-native-run-pack-\d{4}-\d{2}-\d{2}\.json/);
    assert.match(iosNativeUiSupportingFiles, /ios-native-review-board-\d{4}-\d{2}-\d{2}\.json/);
    assert.match(iosNativeUiSupportingFiles, /ios-native-ui-capture-pack-\d{4}-\d{2}-\d{2}\.json/);
    assert.match(iosNativeUiSupportingFiles, /ios-xcode-diagnostics-\d{4}-\d{2}-\d{2}\.json/);
    assert.match(iosNativeUiSupportingSummaries, /iOS native run pack: ok=true, status=ready-for-ios-evidence-run/);
    assert.match(iosNativeUiSupportingSummaries, /replacesIosGateEvidence=false/);
    assert.match(iosNativeUiSupportingSummaries, /iOS native review board: ok=true, status=review-board-ready/);
    assert.match(iosNativeUiSupportingSummaries, /iOS native UI capture pack: ok=false, status=blocked-before-native-ui-capture/);
    assert.match(iosNativeUiSupportingSummaries, /screens=15/);
    assert.match(iosNativeUiSupportingSummaries, /replacesNativeUiEvidence=false/);
    assert.match(iosNativeUiSupportingSummaries, /requiresLaunchReadiness=true/);
    assert.match(iosNativeUiSupportingSummaries, /iOS Xcode diagnostics: ok=false, status=blocked, recommendations=\d+, screenshots=0\/15/);
    assert.match(iosNativeUiSupportingSummaries, /iOS SwiftPM smoke evidence: ok=true, swift=pass, products=4\/4, nativeDeliveryAudit=pass, wrapperMatches=0/);
    assert.equal(iosNativeUi.details.nativeDeliveryAuditOk, true);
    assert.equal(iosNativeUi.nativeDeliveryAudit.ok, true);
    assert.equal(iosNativeUi.nativeDeliveryAudit.checks.passed, iosNativeUi.nativeDeliveryAudit.checks.total);
    assert.equal(iosNativeUi.nativeDeliveryAudit.wrapperMatches, 0);
    assert.equal(iosNativeUi.nativeDeliveryAudit.errors.length, 0);
    assert.match(iosNativeUi.detailLines.join('\n'), /Native delivery audit: pass/);
    assert.match(iosNativeUi.detailLines.join('\n'), /wrapperMatches=0/);
    assert.equal(iosNativeUi.requiredArtifacts.summary.total, 16);
    assert.match(iosNativeUi.requiredArtifacts.items.map(item => item.expected).join('\n'), /ios-native-ui-screenshots-2026-06-05-test\/ios-native-ui-profile\.png/);
    assert.match(iosNativeUi.requiredArtifacts.items.map(item => item.expected).join('\n'), /ios-native-ui-screenshots-2026-06-05-test\/ios-native-ui-gacha-ten\.png/);
    assert.match(iosNativeUi.requiredArtifacts.items.map(item => item.expected).join('\n'), /ios-native-ui-screenshots-2026-06-05-test\/ios-native-ui-shop-coins\.png/);
    assert.match(iosNativeUi.requiredArtifacts.items.map(item => item.expected).join('\n'), /ios-native-ui-screenshots-2026-06-05-test\/ios-native-ui-ipad-home\.png/);
    assert.match(iosNativeUi.requiredArtifacts.items.map(item => item.expected).join('\n'), /ios-native-ui-screenshots-2026-06-05-test\/ios-native-ui-ipad-gacha\.png/);
    assert.match(iosNativeUi.requiredArtifacts.items.map(item => item.expected).join('\n'), /ios-native-ui-screenshots-2026-06-05-test\/ios-native-ui-ipad-shop\.png/);
    assert.match(iosNativeUi.requiredArtifacts.items.map(item => item.expected).join('\n'), /ios-native-ui-screenshots-2026-06-05-test\/ios-native-ui-launch-readiness\.json/);
    assert.equal(manualE2e.details.readinessPreflight.exists, true);
    assert.equal(manualE2e.details.readinessPreflight.ok, true);
    assert.equal(manualE2e.details.readinessPreflight.replacesManualEvidence, false);
    const iosStorekitSupportingFiles = iosStorekit.supportingEvidence.map(item => item.file).join('\n');
    const iosStorekitSupportingSummaries = iosStorekit.supportingEvidence.map(item => `${item.label}: ${item.summary || ''}`).join('\n');
    assert.match(iosStorekitSupportingFiles, /ios-native-run-pack-\d{4}-\d{2}-\d{2}\.json/);
    assert.match(iosStorekitSupportingFiles, /ios-native-review-board-\d{4}-\d{2}-\d{2}\.json/);
    assert.match(iosStorekitSupportingFiles, /ios-storekit-review-pack-\d{4}-\d{2}-\d{2}\.json/);
    assert.match(iosStorekitSupportingFiles, /ios-storekit-operator-checklist-\d{4}-\d{2}-\d{2}\.md/);
    assert.match(iosStorekitSupportingFiles, /ios-storekit-diagnostics-\d{4}-\d{2}-\d{2}\.json/);
    assert.match(iosStorekitSupportingSummaries, /iOS StoreKit review pack: ok=(?:true|false), status=(?:ready-for-storekit-sandbox-review|blocked-before-storekit-sandbox-review)/);
    assert.match(iosStorekitSupportingSummaries, /replacesStoreKitEvidence=false/);
    assert.match(iosStorekitSupportingSummaries, /iOS StoreKit diagnostics: ok=false, status=blocked/);
    assert.match(iosStorekitSupportingSummaries, /reviewFiles=0\/7/);
    assert.match(iosStorekitSupportingSummaries, /invalidReviewFiles=7/);
    assert.match(iosStorekitSupportingSummaries, /readiness=fail/);
    assert.match(iosStorekitSupportingSummaries, /iOS SwiftPM smoke evidence: ok=true, swift=pass, products=4\/4, nativeDeliveryAudit=pass, wrapperMatches=0/);
    assert.equal(iosStorekit.requiredArtifacts.summary.total, 8);
    assert.match(iosStorekit.requiredArtifacts.items.map(item => item.expected).join('\n'), /ios-storekit-review-2026-06-05-test\/ios-storekit-backend-verification\.json/);
    assert.match(iosStorekit.requiredArtifacts.items.map(item => item.expected).join('\n'), /ios-storekit-review-2026-06-05-test\/ios-storekit-launch-readiness\.json/);
    assert.match(iosNativeUi.nextCommand.join('\n'), /ios:native-run-pack/);
    assert.match(iosNativeUi.nextCommand.join('\n'), /ios-native-field-capture-YYYY-MM-DD\.sh/);
    assert.match(iosNativeUi.nextCommand.join('\n'), /ios:native-review-board/);
    assert.match(iosNativeUi.nextCommand.join('\n'), /ios:native-ui-capture-pack/);
    assert.match(iosNativeUi.nextCommand.join('\n'), /ios:readiness-templates/);
    assert.match(iosStorekit.nextCommand.join('\n'), /ios:native-run-pack/);
    assert.match(iosStorekit.nextCommand.join('\n'), /ios-native-field-capture-YYYY-MM-DD\.sh/);
    assert.match(iosStorekit.nextCommand.join('\n'), /ios:native-review-board/);
    assert.match(iosStorekit.nextCommand.join('\n'), /ios:storekit-review-pack/);
    assert.match(iosStorekit.nextCommand.join('\n'), /ios-storekit-sandbox-capture-YYYY-MM-DD\.sh/);
    assert.match(iosStorekit.nextCommand.join('\n'), /ios:readiness-templates/);
    const iosAnimationSupportingFiles = iosAnimation.supportingEvidence.map(item => item.file).join('\n');
    const iosAnimationSupportingSummaries = iosAnimation.supportingEvidence.map(item => `${item.label}: ${item.summary || ''}`).join('\n');
    assert.match(iosAnimationSupportingFiles, /ios-native-run-pack-\d{4}-\d{2}-\d{2}\.json/);
    assert.match(iosAnimationSupportingFiles, /ios-native-review-board-\d{4}-\d{2}-\d{2}\.json/);
    assert.match(iosAnimationSupportingFiles, /ios-animation-review-pack-\d{4}-\d{2}-\d{2}\.json/);
    assert.match(iosAnimationSupportingFiles, /ios-animation-operator-checklist-\d{4}-\d{2}-\d{2}\.md/);
    assert.match(iosAnimationSupportingFiles, /ios-animation-diagnostics-\d{4}-\d{2}-\d{2}\.json/);
    assert.match(iosAnimationSupportingFiles, /ios-swiftpm-smoke-\d{4}-\d{2}-\d{2}\.json/);
    assert.match(iosAnimationSupportingSummaries, /iOS animation review pack: ok=false, status=blocked-before-native-animation-recording/);
    assert.match(iosAnimationSupportingSummaries, /reviews=4/);
    assert.match(iosAnimationSupportingSummaries, /replacesAnimationEvidence=false/);
    assert.match(iosAnimationSupportingSummaries, /iOS animation diagnostics: ok=false, status=blocked/);
    assert.match(iosAnimationSupportingSummaries, /reviewFiles=0\/4/);
    assert.match(iosAnimationSupportingSummaries, /readiness=fail/);
    assert.match(iosAnimationSupportingSummaries, /iOS SwiftPM smoke evidence: ok=true, swift=pass, products=4\/4, nativeDeliveryAudit=pass, wrapperMatches=0/);
    assert.equal(iosAnimation.requiredArtifacts.summary.total, 4);
    assert.match(iosAnimation.requiredArtifacts.items.map(item => item.expected).join('\n'), /ios-animation-review-2026-06-05-test\/ios-animation-gacha/);
    assert.match(iosAnimation.nextCommand.join('\n'), /ios:native-run-pack/);
    assert.match(iosAnimation.nextCommand.join('\n'), /ios-native-field-capture-YYYY-MM-DD\.sh/);
    assert.match(iosAnimation.nextCommand.join('\n'), /ios:native-review-board/);
    assert.match(iosAnimation.nextCommand.join('\n'), /ios:animation-review-pack/);
    assert.match(iosAnimation.nextCommand.join('\n'), /ios:readiness-templates/);
    assert.match(iosAnimation.nextCommand.join('\n'), /ios:animation-evidence/);

    const markdown = await readFile(payload.markdownReport, 'utf8');
    assert.match(markdown, /Qwish Launch Unblock Queue/);
    assert.match(markdown, /WEB \/ firewall-https/);
    assert.match(markdown, /WEB \/ manual-e2e-happy-path/);
    assert.match(markdown, /npm run prelaunch:network-evidence/);
    assert.match(markdown, /manual-e2e-field-capture-YYYY-MM-DD\.sh/);
    assert.doesNotMatch(markdown, /WEB \/ browser-matrix/);
    assert.match(markdown, /IOS \/ ios-native-ui/);
    assert.match(markdown, /npm run prelaunch:manual-e2e-run-pack/);
    assert.match(markdown, /npm run prelaunch:manual-e2e-fixtures/);
    assert.match(markdown, /npm run prelaunch:manual-e2e-api-readiness/);
    assert.match(markdown, /npm run prelaunch:manual-e2e-readiness/);
    assert.match(markdown, /npm run prelaunch:manual-e2e-artifact-pack/);
    assert.match(markdown, /npm run prelaunch:manual-e2e-readiness-template/);
    assert.match(markdown, /npm run prelaunch:manual-e2e-evidence/);
    assert.doesNotMatch(markdown, /npm run prelaunch:browser-matrix-evidence/);
    assert.doesNotMatch(markdown, /npm run prelaunch:edge-diagnostics/);
    assert.match(markdown, /npm run ios:xcode-diagnostics/);
    assert.match(markdown, /npm run ios:native-run-pack/);
    assert.match(markdown, /ios-native-field-capture-YYYY-MM-DD\.sh/);
    assert.match(markdown, /npm run ios:native-review-board/);
    assert.match(markdown, /npm run ios:native-ui-capture-pack/);
    assert.match(markdown, /npm run ios:readiness-templates/);
    assert.match(markdown, /npm run ios:native-ui-evidence/);
    assert.match(markdown, /npm run ios:storekit-diagnostics/);
    assert.match(markdown, /npm run ios:storekit-review-pack/);
    assert.match(markdown, /ios-storekit-sandbox-capture-YYYY-MM-DD\.sh/);
    assert.match(markdown, /npm run ios:storekit-evidence/);
    assert.match(markdown, /npm run ios:animation-review-pack/);
    assert.match(markdown, /npm run ios:animation-diagnostics/);
    assert.match(markdown, /npm run ios:animation-evidence/);
    assert.match(markdown, /npm run ios:app-store-diagnostics/);
    assert.match(markdown, /Supporting evidence:/);
    assert.match(markdown, /Artifact manifest: docs\/E2E_ARTIFACT_MANIFEST\.json, ok=true, cases=15, extensions=/);
    assert.match(markdown, /Readiness preflight: ready \(15\/15 cases, file: docs\/prelaunch\/manual-e2e-readiness-2026-06-05\.json\)/);
    assert.match(markdown, /Readiness replaces manual evidence: no/);
    assert.match(markdown, /Manual E2E fixture readiness: docs\/prelaunch\/manual-e2e-fixtures-2026-06-05\.json — ok=true, hpReadiness=17\/17/);
    assert.match(markdown, /Manual E2E API readiness: docs\/prelaunch\/manual-e2e-api-readiness-2026-06-05\.json — ok=true, status=ready, apiReadiness=\d+\/\d+/);
    assert.match(markdown, /Manual E2E run pack: docs\/prelaunch\/manual-e2e-run-pack-2026-06-13\.json — ok=true, status=ready-for-human-run/);
    assert.match(markdown, /Manual E2E artifact pack: docs\/prelaunch\/manual-e2e-artifact-pack-2026-06-13\.json — ok=true, status=ready-for-manual-artifact-capture/);
    assert.match(markdown, /Manual E2E candidate artifacts: docs\/prelaunch\/manual-e2e-candidate-artifacts-2026-06-05-local\.json — ok=true, candidateArtifacts=15\/15/);
    assert.match(markdown, /Manual E2E candidate validation: docs\/prelaunch\/manual-e2e-candidate-artifacts-validation-2026-06-05-local\.json — ok=true, validatedArtifacts=15\/15/);
    assert.match(markdown, /Manual E2E review board: docs\/prelaunch\/manual-e2e-review-board-2026-06-13\.json — ok=true, status=review-board-ready/);
    assert.match(markdown, /Shop\/gacha layout diagnostics: docs\/prelaunch\/shop-gacha-layout-diagnostics-2026-06-06\.json — ok=true, layoutRuns=4\/4, overflowMax=0, brokenImages=0/);
    assert.match(markdown, /Native delivery audit: pass \(\d+\/\d+ checks, scannedFiles=\d+, wrapperMatches=0\)/);
    assert.match(markdown, /iOS native run pack: docs\/prelaunch\/ios-native-run-pack-\d{4}-\d{2}-\d{2}\.json — ok=true, status=ready-for-ios-evidence-run/);
    assert.match(markdown, /iOS native review board: docs\/prelaunch\/ios-native-review-board-\d{4}-\d{2}-\d{2}\.json — ok=true, status=review-board-ready/);
    assert.match(markdown, /iOS native UI capture pack: docs\/prelaunch\/ios-native-ui-capture-pack-\d{4}-\d{2}-\d{2}\.json — ok=false, status=blocked-before-native-ui-capture/);
    assert.match(markdown, /iOS StoreKit review pack: docs\/prelaunch\/ios-storekit-review-pack-\d{4}-\d{2}-\d{2}\.json — ok=(?:true|false), status=(?:ready-for-storekit-sandbox-review|blocked-before-storekit-sandbox-review)/);
    assert.match(markdown, /iOS StoreKit operator checklist: docs\/prelaunch\/ios-storekit-operator-checklist-\d{4}-\d{2}-\d{2}\.md/);
    assert.match(markdown, /iOS animation review pack: docs\/prelaunch\/ios-animation-review-pack-\d{4}-\d{2}-\d{2}\.json — ok=false, status=blocked-before-native-animation-recording/);
    assert.match(markdown, /iOS animation operator checklist: docs\/prelaunch\/ios-animation-operator-checklist-\d{4}-\d{2}-\d{2}\.md/);
    assert.match(markdown, /iOS Xcode diagnostics: docs\/prelaunch\/ios-xcode-diagnostics-\d{4}-\d{2}-\d{2}\.json — ok=false, status=blocked, recommendations=\d+, screenshots=0\/15/);
    assert.match(markdown, /iOS StoreKit diagnostics: docs\/prelaunch\/ios-storekit-diagnostics-\d{4}-\d{2}-\d{2}\.json — ok=false, status=blocked/);
    assert.match(markdown, /iOS StoreKit diagnostics: .*reviewFiles=0\/7, invalidReviewFiles=7, readiness=fail/);
    assert.match(markdown, /iOS animation diagnostics: docs\/prelaunch\/ios-animation-diagnostics-\d{4}-\d{2}-\d{2}\.json — ok=false, status=blocked/);
    assert.match(markdown, /iOS animation diagnostics: .*reviewFiles=0\/4, readiness=fail/);
    assert.match(markdown, /iOS SwiftPM smoke evidence: docs\/prelaunch\/ios-swiftpm-smoke-\d{4}-\d{2}-\d{2}\.json — ok=true, swift=pass, products=4\/4, nativeDeliveryAudit=pass, wrapperMatches=0/);
    assert.match(markdown, /Required artifacts: 0\/16 present, 16 missing/);
    assert.match(markdown, /\[missing\] manual-e2e-launch-readiness: docs\/prelaunch\/manual-e2e-artifacts-2026-06-05-test\/manual-e2e-launch-readiness\.json/);
    assert.match(markdown, /\[missing\] ios-native-ui-profile: docs\/prelaunch\/ios-native-ui-screenshots-2026-06-05-test\/ios-native-ui-profile\.png/);
    assert.match(markdown, /\[missing\] ios-native-ui-launch-readiness: docs\/prelaunch\/ios-native-ui-screenshots-2026-06-05-test\/ios-native-ui-launch-readiness\.json/);
    assert.match(markdown, /\[missing\] ios-storekit-backend-verification: docs\/prelaunch\/ios-storekit-review-2026-06-05-test\/ios-storekit-backend-verification/);
    assert.match(markdown, /\[missing\] ios-storekit-launch-readiness: docs\/prelaunch\/ios-storekit-review-2026-06-05-test\/ios-storekit-launch-readiness\.json/);
    assert.match(markdown, /\[missing\] ios-animation-gacha: docs\/prelaunch\/ios-animation-review-2026-06-05-test\/ios-animation-gacha/);
    assert.match(markdown, /Final Verification/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
