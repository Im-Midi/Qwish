# Qwish Launch Unblock Queue

Generated at: 2026-07-10T01:43:56.995Z
Status: NO-GO
Queue JSON: docs/prelaunch/launch-unblock-queue-2026-07-10.json
Queue Markdown: docs/prelaunch/launch-unblock-queue-2026-07-10.md

Web: 8/10 gates passed, 2 blockers.
iOS: 11/15 gates passed, 4 blockers.

This queue is only a blocker organizer. It does not replace human Happy Path review, browser screenshots, Xcode/simulator evidence, StoreKit sandbox evidence, or native animation visual review.

## Queue

### 5. WEB / firewall-https

Checklist: 5
Reason: Firewall/HTTPS evidence is incomplete or rehearsal-only.
Evidence: docs/prelaunch/network-evidence-2026-06-04.json

Details:
- Errors:
- temporary tunnel URLs are rehearsal-only; rerun on the final production domain before launch
- healthcheck failed: expected HTTP 200 + status ok, got HTTP 503 + status null

Supporting evidence:
- Network/HTTPS evidence: docs/prelaunch/network-evidence-2026-06-04.json — ok=false, publicUrl=temporary-tunnel, errors=2

Next command:

```bash
# Optional cutover pack: writes DNS/TLS/firewall/reverse-proxy checklist, Caddy/Nginx templates, and the matching iOS App Store reviewer backend evidence command.
npm run prelaunch:network-cutover-pack -- \
  --operator "NG" \
  --domain qwish.example.com \
  --firewall-evidence "5177 only listens on localhost; 443 open via Caddy/Nginx rule <id>" \
  --test-account "<review test account stored in App Store Connect notes>" \
  --iap-notes "<StoreKit sandbox products and reviewer IAP notes>" \
  --output-dir docs/prelaunch \
  --json

# Final evidence after the real production domain is live; requires DNS and TLS certificate probes.
npm run prelaunch:network-evidence -- \
  --url https://qwish.example.com \
  --firewall-mode reverse-proxy \
  --firewall-evidence "5177 only listens on localhost; 443 open via Caddy/Nginx rule <id>" \
  --report docs/prelaunch/network-evidence-YYYY-MM-DD.json \
  --json

# If this is part of the final human field run, the Web field capture coordinator prepares network cutover and E2E packs together.
bash docs/prelaunch/manual-e2e-field-capture-YYYY-MM-DD.sh
```

### 10. WEB / manual-e2e-happy-path

Checklist: 12
Reason: Manual Happy Path evidence is incomplete.
Evidence: docs/prelaunch/manual-e2e-evidence-2026-06-13.json

Details:
- Artifact manifest: docs/E2E_ARTIFACT_MANIFEST.json, ok=true, cases=15, extensions=.png/.jpg/.jpeg/.mp4/.mov
- Readiness preflight: ready (15/15 cases, file: docs/prelaunch/manual-e2e-readiness-2026-06-05.json)
- Readiness replaces manual evidence: no
- Missing artifacts: E2E-PP-HP-01, E2E-PP-HP-02, E2E-PP-HP-03, E2E-PP-HP-04, E2E-PP-HP-05, E2E-PP-HP-06, E2E-PP-HP-07, E2E-PP-HP-08, E2E-PP-HP-09, E2E-PP-HP-10, E2E-PP-HP-11, E2E-PP-HP-12, E2E-PP-HP-13, E2E-PP-HP-14, E2E-PP-HP-15
- Errors:
- temporary tunnel URLs are rehearsal-only; rerun manual Happy Path on the final public production domain before launch
- missing Happy Path artifacts: E2E-PP-HP-01, E2E-PP-HP-02, E2E-PP-HP-03, E2E-PP-HP-04, E2E-PP-HP-05, E2E-PP-HP-06, E2E-PP-HP-07, E2E-PP-HP-08, E2E-PP-HP-09, E2E-PP-HP-10, E2E-PP-HP-11, E2E-PP-HP-12, E2E-PP-HP-13, E2E-PP-HP-14, E2E-PP-HP-15
- launch readiness attestation failed: launch readiness ok must be true; launch readiness reviewedAt must be an ISO timestamp; launch readiness manualRun metadata invalid: manualRun.manualRunSessionId must be a real stable id with at least 8 characters; manualRun.deviceProfile must identify the reviewed device or viewport; manualRun.appCommit must be a real git commit hash for the reviewed build; manualRun.accountPool must list the real QA accounts used in the run; manualRun.startedAt must be an ISO timestamp; manualRun.completedAt must be an ISO timestamp; manualRun.allCasesFromSameRunConfirmed must be true; manualRun.allArtifactsFromSameRunConfirmed must be true; launch readiness checks must be true: zodiacWildCaptureBlocked, wildCaptureUsesUnifiedRules, zeroGifRuntimeConfirmed, webpSheetCssStepsConfirmed, shopGachaMacBookAirFitConfirmed, gachaUiQualityReviewed, assetLinksRendered, animationVisualQualityReviewed, rewardQuotaMathReviewed; launch readiness defects must be false: brokenImages, oversizedShopOrGachaLayout, gachaUiConfusing, gifRuntimeDependency, zodiacWildCaptureAllowed, animationGhostingOrBlackLine, rewardOrQuotaMismatch; launch readiness caseReviews invalid: E2E-PP-HP-01 caseReview.passed must be true; E2E-PP-HP-01 caseReview.artifactReviewed must be true; E2E-PP-HP-01 caseReview.operatorNote must describe the observed pass; E2E-PP-HP-01 artifact sha256 is unavailable for caseReview binding; E2E-PP-HP-02 caseReview.passed must be true; E2E-PP-HP-02 caseReview.artifactReviewed must be true; E2E-PP-HP-02 caseReview.operatorNote must describe the observed pass; E2E-PP-HP-02 artifact sha256 is unavailable for caseReview binding; E2E-PP-HP-03 caseReview.passed must be true; E2E-PP-HP-03 caseReview.artifactReviewed must be true; E2E-PP-HP-03 caseReview.operatorNote must describe the observed pass; E2E-PP-HP-03 artifact sha256 is unavailable for caseReview binding; E2E-PP-HP-04 caseReview.passed must be true; E2E-PP-HP-04 caseReview.artifactReviewed must be true; E2E-PP-HP-04 caseReview.operatorNote must describe the observed pass; E2E-PP-HP-04 artifact sha256 is unavailable for caseReview binding; E2E-PP-HP-05 caseReview.passed must be true; E2E-PP-HP-05 caseReview.artifactReviewed must be true; E2E-PP-HP-05 caseReview.operatorNote must describe the observed pass; E2E-PP-HP-05 artifact sha256 is unavailable for caseReview binding; E2E-PP-HP-06 caseReview.passed must be true; E2E-PP-HP-06 caseReview.artifactReviewed must be true; E2E-PP-HP-06 caseReview.operatorNote must describe the observed pass; E2E-PP-HP-06 artifact sha256 is unavailable for caseReview binding; E2E-PP-HP-07 caseReview.passed must be true; E2E-PP-HP-07 caseReview.artifactReviewed must be true; E2E-PP-HP-07 caseReview.operatorNote must describe the observed pass; E2E-PP-HP-07 artifact sha256 is unavailable for caseReview binding; E2E-PP-HP-08 caseReview.passed must be true; E2E-PP-HP-08 caseReview.artifactReviewed must be true; E2E-PP-HP-08 caseReview.operatorNote must describe the observed pass; E2E-PP-HP-08 artifact sha256 is unavailable for caseReview binding; E2E-PP-HP-09 caseReview.passed must be true; E2E-PP-HP-09 caseReview.artifactReviewed must be true; E2E-PP-HP-09 caseReview.operatorNote must describe the observed pass; E2E-PP-HP-09 artifact sha256 is unavailable for caseReview binding; E2E-PP-HP-10 caseReview.passed must be true; E2E-PP-HP-10 caseReview.artifactReviewed must be true; E2E-PP-HP-10 caseReview.operatorNote must describe the observed pass; E2E-PP-HP-10 artifact sha256 is unavailable for caseReview binding; E2E-PP-HP-11 caseReview.passed must be true; E2E-PP-HP-11 caseReview.artifactReviewed must be true; E2E-PP-HP-11 caseReview.operatorNote must describe the observed pass; E2E-PP-HP-11 artifact sha256 is unavailable for caseReview binding; E2E-PP-HP-12 caseReview.passed must be true; E2E-PP-HP-12 caseReview.artifactReviewed must be true; E2E-PP-HP-12 caseReview.operatorNote must describe the observed pass; E2E-PP-HP-12 artifact sha256 is unavailable for caseReview binding; E2E-PP-HP-13 caseReview.passed must be true; E2E-PP-HP-13 caseReview.artifactReviewed must be true; E2E-PP-HP-13 caseReview.operatorNote must describe the observed pass; E2E-PP-HP-13 artifact sha256 is unavailable for caseReview binding; E2E-PP-HP-14 caseReview.passed must be true; E2E-PP-HP-14 caseReview.artifactReviewed must be true; E2E-PP-HP-14 caseReview.operatorNote must describe the observed pass; E2E-PP-HP-14 artifact sha256 is unavailable for caseReview binding; E2E-PP-HP-15 caseReview.passed must be true; E2E-PP-HP-15 caseReview.artifactReviewed must be true; E2E-PP-HP-15 caseReview.operatorNote must describe the observed pass; E2E-PP-HP-15 artifact sha256 is unavailable for caseReview binding

Supporting evidence:
- Manual E2E operator checklist: docs/prelaunch/manual-e2e-operator-checklist-2026-06-13.md
- Manual E2E run pack: docs/prelaunch/manual-e2e-run-pack-2026-06-13.json — ok=true, status=ready-for-human-run, preflights=3/3, cases=15, replacesManualEvidence=false, replacesManualSignoff=false, notLaunchEvidence=true
- Manual E2E artifact pack: docs/prelaunch/manual-e2e-artifact-pack-2026-06-13.json — ok=true, status=ready-for-manual-artifact-capture, cases=15, formalArtifacts=0/15, replacesManualEvidence=false, replacesManualSignoff=false, notLaunchEvidence=true, requiresLaunchReadiness=true, requiresHumanReview=true
- Manual E2E fixture readiness: docs/prelaunch/manual-e2e-fixtures-2026-06-05.json — ok=true, hpReadiness=17/17
- Manual E2E API readiness: docs/prelaunch/manual-e2e-api-readiness-2026-06-05.json — ok=true, status=ready, apiReadiness=12/12, replacesManualEvidence=false, replacesManualSignoff=false
- Manual E2E readiness preflight: docs/prelaunch/manual-e2e-readiness-2026-06-05.json — ok=true
- Manual E2E candidate artifacts: docs/prelaunch/manual-e2e-candidate-artifacts-2026-06-05-local.json — ok=true, candidateArtifacts=15/15
- Manual E2E candidate validation: docs/prelaunch/manual-e2e-candidate-artifacts-validation-2026-06-05-local.json — ok=true, validatedArtifacts=15/15, replacesManualEvidence=false, replacesManualSignoff=false, notLaunchEvidence=true, requiresHumanReview=true
- Manual E2E review board: docs/prelaunch/manual-e2e-review-board-2026-06-13.json — ok=true, status=review-board-ready, candidateArtifacts=15/15, formalArtifacts=0/15, replacesManualEvidence=false, replacesManualSignoff=false, notLaunchEvidence=true, readinessDraftWritten=false, readinessDraftPreserved=true, requiresLaunchReadiness=true, requiresHumanReview=true
- Manual E2E diagnostics: docs/prelaunch/manual-e2e-diagnostics-2026-06-13.json — ok=false, status=blocked, publicUrl=temporary-tunnel, cases=15, formalArtifacts=0/15, missingArtifacts=15, recommendations=5, readiness=fail
- Shop/gacha layout diagnostics: docs/prelaunch/shop-gacha-layout-diagnostics-2026-06-06.json — ok=true, layoutRuns=4/4, overflowMax=0, brokenImages=0, consoleErrors=0, runtimeExceptions=0, networkFailures=0

Required artifacts: 0/16 present, 16 missing.
- [missing] E2E-PP-HP-01: docs/prelaunch/manual-e2e-artifacts-2026-07-10/E2E-PP-HP-01{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] E2E-PP-HP-02: docs/prelaunch/manual-e2e-artifacts-2026-07-10/E2E-PP-HP-02{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] E2E-PP-HP-03: docs/prelaunch/manual-e2e-artifacts-2026-07-10/E2E-PP-HP-03{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] E2E-PP-HP-04: docs/prelaunch/manual-e2e-artifacts-2026-07-10/E2E-PP-HP-04{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] E2E-PP-HP-05: docs/prelaunch/manual-e2e-artifacts-2026-07-10/E2E-PP-HP-05{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] E2E-PP-HP-06: docs/prelaunch/manual-e2e-artifacts-2026-07-10/E2E-PP-HP-06{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] E2E-PP-HP-07: docs/prelaunch/manual-e2e-artifacts-2026-07-10/E2E-PP-HP-07{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] E2E-PP-HP-08: docs/prelaunch/manual-e2e-artifacts-2026-07-10/E2E-PP-HP-08{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] E2E-PP-HP-09: docs/prelaunch/manual-e2e-artifacts-2026-07-10/E2E-PP-HP-09{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] E2E-PP-HP-10: docs/prelaunch/manual-e2e-artifacts-2026-07-10/E2E-PP-HP-10{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] E2E-PP-HP-11: docs/prelaunch/manual-e2e-artifacts-2026-07-10/E2E-PP-HP-11{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] E2E-PP-HP-12: docs/prelaunch/manual-e2e-artifacts-2026-07-10/E2E-PP-HP-12{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] E2E-PP-HP-13: docs/prelaunch/manual-e2e-artifacts-2026-07-10/E2E-PP-HP-13{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] E2E-PP-HP-14: docs/prelaunch/manual-e2e-artifacts-2026-07-10/E2E-PP-HP-14{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] E2E-PP-HP-15: docs/prelaunch/manual-e2e-artifacts-2026-07-10/E2E-PP-HP-15{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] manual-e2e-launch-readiness: docs/prelaunch/manual-e2e-artifacts-2026-07-10/manual-e2e-launch-readiness.json

Next command:

```bash
# Optional run pack: bundles preflights, operator checklist, artifact paths, and the final evidence command.
npm run prelaunch:manual-e2e-run-pack -- \
  --operator "NG" \
  --url https://qwish.example.com \
  --browser "Chrome / MacBook Air" \
  --output-dir docs/prelaunch \
  --json

# After the run pack is written, use the Web field capture coordinator during the human Happy Path session.
bash docs/prelaunch/manual-e2e-field-capture-YYYY-MM-DD.sh

# Optional fixture dry-run: validate QA accounts and Happy Path prerequisites before touching the DB.
npm run prelaunch:manual-e2e-fixtures -- \
  --db-file server/data/db.json \
  --report docs/prelaunch/manual-e2e-fixtures-YYYY-MM-DD.json \
  --json

# Apply only to the staging/prelaunch JSON DB after backup verification.
npm run prelaunch:manual-e2e-fixtures -- \
  --db-file server/data/db.json \
  --apply \
  --report docs/prelaunch/manual-e2e-fixtures-YYYY-MM-DD.json \
  --json

# Optional API preflight: probe high-risk Happy Path APIs against temp fixtures; still non-gating.
npm run prelaunch:manual-e2e-api-readiness -- \
  --report docs/prelaunch/manual-e2e-api-readiness-YYYY-MM-DD.json \
  --json

# Optional preflight: generate non-gating screenshots before the human Happy Path run.
npm run prelaunch:manual-e2e-readiness -- \
  --url https://qwish.example.com \
  --browser "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --screenshot-dir docs/prelaunch/manual-e2e-readiness-artifacts-YYYY-MM-DD \
  --report docs/prelaunch/manual-e2e-readiness-YYYY-MM-DD.json \
  --json

npm run prelaunch:manual-e2e-evidence -- \
  --operator-checklist docs/prelaunch/manual-e2e-operator-checklist-YYYY-MM-DD.md \
  --json

# Optional formal artifact capture pack: creates manual artifact directory, screencapture helper, and candidate artifact command.
npm run prelaunch:manual-e2e-artifact-pack -- \
  --operator "NG" \
  --url https://qwish.example.com \
  --browser "Chrome / MacBook Air" \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD \
  --output-dir docs/prelaunch \
  --json

# Optional browser-CDP candidate artifacts: pre-fill E2E-PP-HP-01.png..15.png; still requires human readiness.
npm run prelaunch:manual-e2e-candidate-artifacts -- \
  --url https://qwish.example.com \
  --timeout-ms 60000 \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD \
  --report docs/prelaunch/manual-e2e-candidate-artifacts-YYYY-MM-DD.json \
  --json

# Optional candidate artifact validation: verify PNG signatures, dimensions, and duplicate hashes before human review.
npm run prelaunch:manual-e2e-candidate-validate -- \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD \
  --report docs/prelaunch/manual-e2e-candidate-artifacts-validation-YYYY-MM-DD.json \
  --json

# Optional human review board: show 15 cases, formal/candidate artifacts, and fail-closed readiness draft in one HTML page.
npm run prelaunch:manual-e2e-review-board -- \
  --operator "NG" \
  --url https://qwish.example.com \
  --browser "Chrome / MacBook Air" \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD \
  --candidate-dir docs/prelaunch/manual-e2e-candidate-artifacts-YYYY-MM-DD \
  --output-dir docs/prelaunch \
  --json

# Optional fail-closed launch readiness template for the formal artifact directory.
npm run prelaunch:manual-e2e-readiness-template -- \
  --operator "NG" \
  --url https://qwish.example.com \
  --browser "Chrome / MacBook Air" \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD \
  --json

# If formal artifacts, final URL, or launch readiness are unclear:
npm run prelaunch:manual-e2e-diagnostics -- \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD \
  --manual-e2e-evidence docs/prelaunch/manual-e2e-evidence-YYYY-MM-DD.json \
  --url https://qwish.example.com \
  --browser "Chrome / MacBook Air" \
  --report docs/prelaunch/manual-e2e-diagnostics-YYYY-MM-DD.json \
  --json

# After one human run has covered all 15 Happy Paths, saved artifacts, filled manualRun metadata, and completed manual-e2e-launch-readiness.json:
npm run prelaunch:manual-e2e-evidence -- \
  --operator "NG" \
  --url https://qwish.example.com \
  --browser "Chrome / MacBook Air" \
  --operator-checklist docs/prelaunch/manual-e2e-operator-checklist-YYYY-MM-DD.md \
  --all-pass \
  --animation-reviewed \
  --rewards-reviewed \
  --feel-reviewed \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD \
  --require-artifacts \
  --notes "artifacts: docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD/; launch readiness: manual-e2e-launch-readiness.json" \
  --report docs/prelaunch/manual-e2e-evidence-YYYY-MM-DD.json \
  --json
```

### 30. IOS / ios-native-ui

Checklist: 8, 9, 10, 11, 12
Reason: SwiftUI native screen evidence is incomplete.
Evidence: docs/prelaunch/ios-native-ui-evidence-2026-07-10.json

Details:
- Native delivery audit: pass (12/12 checks, scannedFiles=34, wrapperMatches=0)
- Errors:
- xcodebuild project readiness did not pass: Command failed: xcodebuild -version
xcode-select: error: tool 'xcodebuild' requires Xcode, but active developer directory '/Library/Developer/CommandLineTools' is a command line tools instance

- missing simulator/device screenshots: ios-native-ui-login.png, ios-native-ui-home.png, ios-native-ui-warehouse.png, ios-native-ui-wild.png, ios-native-ui-gacha.png, ios-native-ui-gacha-single.png, ios-native-ui-gacha-ten.png, ios-native-ui-shop.png, ios-native-ui-shop-membership.png, ios-native-ui-shop-coins.png, ios-native-ui-shop-starshop.png, ios-native-ui-profile.png, ios-native-ui-ipad-home.png, ios-native-ui-ipad-gacha.png, ios-native-ui-ipad-shop.png
- native UI readiness attestation failed: native UI readiness ok must be true; native UI readiness device must match --device iPhone simulator pending Xcode 26; native UI readiness reviewedAt must be an ISO timestamp; native UI readiness nativeRun metadata invalid: nativeRun.nativeRunSessionId must be a real stable id; nativeRun.device must match --device iPhone simulator pending Xcode 26; nativeRun.appBuild must identify the reviewed native build; nativeRun.appCommit must be a git commit hash; nativeRun.startedAt must be an ISO timestamp; nativeRun.completedAt must be an ISO timestamp; nativeRun.sameNativeRunConfirmed must be true; nativeRun.allScreenshotsFromSameRunConfirmed must be true; native UI readiness checks must be true: nativeSwiftUiConfirmed, noWebViewWrapperConfirmed, safeAreaAndNavigationConfirmed, loginSessionFlowConfirmed, apiBackedDataConfirmed, zodiacWildCaptureRuleVisible, gachaProbabilityDisclosureVisible, shopAppleIapDisclosureVisible, minorPaymentLimitVisible, shopGachaControlsVisible, ipadRegularSidebarConfirmed, screenshotsMatchNativeRun; native UI readiness defects must be false: webViewOrBrowserPreview, croppedOrOverflowingLayout, missingCommerceDisclosure, missingZodiacRule, brokenImages, blurredWarehouseSprite, thirdPartyPaymentEntry, ipadPhoneScaledLayout, deadNavigationOrBackStack; native UI readiness screenReviews invalid: login screenReview.reviewed must be true; login screenshot sha256 is unavailable for screenReview binding; login screenReview.operatorNote must describe the native UI observation; home screenReview.reviewed must be true; home screenshot sha256 is unavailable for screenReview binding; home screenReview.operatorNote must describe the native UI observation; warehouse screenReview.reviewed must be true; warehouse screenshot sha256 is unavailable for screenReview binding; warehouse screenReview.operatorNote must describe the native UI observation; wild screenReview.reviewed must be true; wild screenshot sha256 is unavailable for screenReview binding; wild screenReview.operatorNote must describe the native UI observation; gacha screenReview.reviewed must be true; gacha screenshot sha256 is unavailable for screenReview binding; gacha screenReview.operatorNote must describe the native UI observation; gacha-single screenReview.reviewed must be true; gacha-single screenshot sha256 is unavailable for screenReview binding; gacha-single screenReview.operatorNote must describe the native UI observation; gacha-ten screenReview.reviewed must be true; gacha-ten screenshot sha256 is unavailable for screenReview binding; gacha-ten screenReview.operatorNote must describe the native UI observation; shop screenReview.reviewed must be true; shop screenshot sha256 is unavailable for screenReview binding; shop screenReview.operatorNote must describe the native UI observation; shop-membership screenReview.reviewed must be true; shop-membership screenshot sha256 is unavailable for screenReview binding; shop-membership screenReview.operatorNote must describe the native UI observation; shop-coins screenReview.reviewed must be true; shop-coins screenshot sha256 is unavailable for screenReview binding; shop-coins screenReview.operatorNote must describe the native UI observation; shop-starshop screenReview.reviewed must be true; shop-starshop screenshot sha256 is unavailable for screenReview binding; shop-starshop screenReview.operatorNote must describe the native UI observation; profile screenReview.reviewed must be true; profile screenshot sha256 is unavailable for screenReview binding; profile screenReview.operatorNote must describe the native UI observation; native UI readiness ipadScreenReviews invalid: home ipadScreenReview.reviewed must be true; home iPad screenshot sha256 is unavailable for ipadScreenReview binding; home ipadScreenReview.operatorNote must describe the iPad regular UI observation; gacha ipadScreenReview.reviewed must be true; gacha iPad screenshot sha256 is unavailable for ipadScreenReview binding; gacha ipadScreenReview.operatorNote must describe the iPad regular UI observation; shop ipadScreenReview.reviewed must be true; shop iPad screenshot sha256 is unavailable for ipadScreenReview binding; shop ipadScreenReview.operatorNote must describe the iPad regular UI observation

Supporting evidence:
- iOS native run pack: docs/prelaunch/ios-native-run-pack-2026-07-10.json — ok=true, status=ready-for-ios-evidence-run, replacesIosGateEvidence=false, notLaunchEvidence=true
- iOS native review board: docs/prelaunch/ios-native-review-board-2026-07-10.json — ok=true, status=review-board-ready, replacesStoreKitEvidence=false, replacesAnimationEvidence=false, notLaunchEvidence=true
- iOS native UI capture pack: docs/prelaunch/ios-native-ui-capture-pack-2026-07-10.json — ok=false, status=blocked-before-native-ui-capture, errors=2, screens=15, replacesNativeUiEvidence=false, notLaunchEvidence=true, readinessDraftWritten=false, readinessDraftPreserved=true, requiresLaunchReadiness=true
- iOS native UI operator checklist: docs/prelaunch/ios-native-ui-operator-checklist-2026-07-10.md
- iOS Xcode diagnostics: docs/prelaunch/ios-xcode-diagnostics-2026-07-10.json — ok=false, status=blocked, recommendations=8, screenshots=0/15
- iOS SwiftPM smoke evidence: docs/prelaunch/ios-swiftpm-smoke-2026-07-10.json — ok=true, swift=pass, products=4/4, nativeDeliveryAudit=pass, wrapperMatches=0

Required artifacts: 1/16 present, 15 missing.
- [missing] ios-native-ui-login: docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-login.png
- [missing] ios-native-ui-home: docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-home.png
- [missing] ios-native-ui-warehouse: docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-warehouse.png
- [missing] ios-native-ui-wild: docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-wild.png
- [missing] ios-native-ui-gacha: docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-gacha.png
- [missing] ios-native-ui-gacha-single: docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-gacha-single.png
- [missing] ios-native-ui-gacha-ten: docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-gacha-ten.png
- [missing] ios-native-ui-shop: docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-shop.png
- [missing] ios-native-ui-shop-membership: docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-shop-membership.png
- [missing] ios-native-ui-shop-coins: docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-shop-coins.png
- [missing] ios-native-ui-shop-starshop: docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-shop-starshop.png
- [missing] ios-native-ui-profile: docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-profile.png
- [missing] ios-native-ui-ipad-home: docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-ipad-home.png
- [missing] ios-native-ui-ipad-gacha: docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-ipad-gacha.png
- [missing] ios-native-ui-ipad-shop: docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-ipad-shop.png
- [present] ios-native-ui-launch-readiness: docs/prelaunch/ios-native-ui-screenshots-2026-07-10/ios-native-ui-launch-readiness.json

Next command:

```bash
# Optional native iOS run pack: bundles Native UI, StoreKit 2, and Native Animation operator checklists.
npm run ios:native-run-pack -- \
  --operator "NG" \
  --device "iPhone simulator or real iPhone" \
  --backend-url https://qwish.example.com \
  --output-dir docs/prelaunch \
  --json

# After the run pack is written, use the field capture coordinator on the full-Xcode Mac.
bash docs/prelaunch/ios-native-field-capture-YYYY-MM-DD.sh

# Optional native iOS review board: one HTML page for Native UI, StoreKit 2, and Native Animation gaps.
npm run ios:native-review-board -- \
  --operator "NG" \
  --device "iPhone simulator or real iPhone" \
  --backend-url https://qwish.example.com \
  --native-ui-dir docs/prelaunch/ios-native-ui-screenshots-YYYY-MM-DD \
  --storekit-dir docs/prelaunch/ios-storekit-review-YYYY-MM-DD \
  --animation-dir docs/prelaunch/ios-animation-review-YYYY-MM-DD \
  --output-dir docs/prelaunch \
  --json

# Optional native UI capture pack: writes a prompted Xcode/simulator screenshot helper.
npm run ios:native-ui-capture-pack -- \
  --operator "NG" \
  --device "iPhone 15 Pro" \
  --backend-url https://qwish.example.com \
  --output-dir docs/prelaunch \
  --json

# Optional fail-closed JSON templates: create readiness files to fill after real native review.
npm run ios:readiness-templates -- \
  --operator "NG" \
  --device "iPhone simulator or real iPhone" \
  --backend-url https://qwish.example.com \
  --output-dir docs/prelaunch \
  --json

# If full Xcode or simulator screenshots are missing:
npm run ios:xcode-diagnostics -- \
  --screenshots-dir docs/prelaunch/ios-native-ui-screenshots-YYYY-MM-DD \
  --report docs/prelaunch/ios-xcode-diagnostics-YYYY-MM-DD.json \
  --json

# After full Xcode, simulator/device, native screenshots, same-run nativeRun metadata, and ios-native-ui-launch-readiness.json are ready:
npm run ios:native-ui-evidence -- \
  --operator "NG" \
  --device "iPhone simulator or real iPhone" \
  --base-url https://qwish.example.com \
  --screenshots-dir docs/prelaunch/ios-native-ui-screenshots-YYYY-MM-DD \
  --operator-checklist docs/prelaunch/ios-native-ui-operator-checklist-YYYY-MM-DD.md \
  --report docs/prelaunch/ios-native-ui-evidence-YYYY-MM-DD.json \
  --json
```

### 40. IOS / ios-storekit

Checklist: 13, 14, 15, 16
Reason: StoreKit 2 sandbox purchase evidence is incomplete.
Evidence: docs/prelaunch/ios-storekit-evidence-2026-07-10.json

Details:
- Errors:
- invalid StoreKit review files: ios-storekit-product-fetch: ok must be true; ios-storekit-membership-purchase: ok must be true; membership purchase JSON must include transactionId, originalTransactionId, or orderId; com.qwish.membership.v1 fulfillment must be fulfilled or delivered; com.qwish.membership.v1 idempotencyReviewed or idempotent must be true; com.qwish.membership.v1 fulfillment proof missing transactionId; com.qwish.membership.v1 fulfillment proof missing originalTransactionId; com.qwish.membership.v1 fulfillment proof missing orderId; com.qwish.membership.v1 fulfillment proof missing membershipExpiresAt; com.qwish.membership.v1 fulfillment proof missing signedTransactionInfoCaptured; com.qwish.membership.v2 fulfillment must be fulfilled or delivered; com.qwish.membership.v2 idempotencyReviewed or idempotent must be true; com.qwish.membership.v2 fulfillment proof missing transactionId; com.qwish.membership.v2 fulfillment proof missing originalTransactionId; com.qwish.membership.v2 fulfillment proof missing orderId; com.qwish.membership.v2 fulfillment proof missing membershipExpiresAt; com.qwish.membership.v2 fulfillment proof missing signedTransactionInfoCaptured; com.qwish.membership.v3 fulfillment must be fulfilled or delivered; com.qwish.membership.v3 idempotencyReviewed or idempotent must be true; com.qwish.membership.v3 fulfillment proof missing transactionId; com.qwish.membership.v3 fulfillment proof missing originalTransactionId; com.qwish.membership.v3 fulfillment proof missing orderId; com.qwish.membership.v3 fulfillment proof missing membershipExpiresAt; com.qwish.membership.v3 fulfillment proof missing signedTransactionInfoCaptured; ios-storekit-coin-pack-purchase: ok must be true; coin pack purchase JSON must include transactionId, originalTransactionId, or orderId; com.qwish.coin_pack.100 fulfillment must be fulfilled or delivered; com.qwish.coin_pack.100 idempotencyReviewed or idempotent must be true; com.qwish.coin_pack.100 fulfillment proof missing transactionId; com.qwish.coin_pack.100 fulfillment proof missing originalTransactionId; com.qwish.coin_pack.100 fulfillment proof missing orderId; com.qwish.coin_pack.100 fulfillment proof missing balanceAfter; com.qwish.coin_pack.100 fulfillment proof missing signedTransactionInfoCaptured; ios-storekit-starshop-purchase: ok must be true; star shop purchase JSON must include transactionId, originalTransactionId, or orderId; com.qwish.starshop.set.common fulfillment must be fulfilled or delivered; com.qwish.starshop.set.common idempotencyReviewed or idempotent must be true; com.qwish.starshop.set.common fulfillment proof missing transactionId; com.qwish.starshop.set.common fulfillment proof missing originalTransactionId; com.qwish.starshop.set.common fulfillment proof missing orderId; com.qwish.starshop.set.common fulfillment proof missing inventoryItemIds; com.qwish.starshop.set.common fulfillment proof missing signedTransactionInfoCaptured; ios-storekit-rename-card-purchase: ok must be true; rename card purchase JSON must include transactionId, originalTransactionId, or orderId; com.qwish.item.rename_card fulfillment must be fulfilled or delivered; com.qwish.item.rename_card idempotencyReviewed or idempotent must be true; com.qwish.item.rename_card fulfillment proof missing transactionId; com.qwish.item.rename_card fulfillment proof missing originalTransactionId; com.qwish.item.rename_card fulfillment proof missing orderId; com.qwish.item.rename_card fulfillment proof missing signedTransactionInfoCaptured; ios-storekit-restore-purchase: ok must be true; restore purchase JSON must include restoredProductIds or productIds; ios-storekit-backend-verification: ok must be true; backend verification JSON must include a launch productId; backend verification JSON must include transactionId; backend verification JSON must include originalTransactionId; backend verification JSON must include orderId; backend verification JSON must confirm signedTransactionInfo was submitted; backend verification JSON must confirm productIdMatched=true; backend verification JSON must confirm transactionIdMatched=true; backend verification JSON must confirm originalTransactionIdMatched=true; backend verification JSON must include backendVerified=true, verified=true, or legacy receiptVerified=true; backend verification JSON must include signedTransactionVerified=true; backend verification JSON must include appAccountTokenMatched=true; backend verification JSON must include nativeBearerOwnerMatched=true; backend verification JSON must include serverNotificationsV2Reviewed=true; backend verification JSON must include fulfilled=true or fulfillment="fulfilled"; backend verification JSON must include idempotencyReviewed=true, idempotent=true, alreadyPaid=true, or duplicate=true
- StoreKit readiness attestation failed: StoreKit readiness ok must be true; StoreKit readiness device must match --device iPhone simulator pending Xcode 26; StoreKit readiness reviewedAt must be an ISO timestamp; StoreKit readiness storekitRun metadata invalid: storekitRun.storekitRunSessionId must be a real stable id with at least 8 characters; storekitRun.device must match --device iPhone simulator pending Xcode 26; storekitRun.sandboxAccount must identify the sandbox/TestFlight account used for the run; storekitRun.storekitEnvironment must be one of: local-storekit, sandbox, testflight-sandbox; storekitRun.appBuild must identify the reviewed native build; storekitRun.appCommit must be a real git commit hash for the reviewed native build; storekitRun.backendRunId must identify the backend deployment/run/log set used for verification; storekitRun.startedAt must be an ISO timestamp; storekitRun.completedAt must be an ISO timestamp; storekitRun.sameStoreKitRunConfirmed must be true; storekitRun.allTransactionsFromSameAccount must be true; StoreKit readiness fileReviews invalid: productFetch fileReview.reviewed must be true; productFetch fileReview.sha256 must match; productFetch fileReview.operatorNote must describe the StoreKit observation; membershipPurchase fileReview.reviewed must be true; membershipPurchase fileReview.sha256 must match; membershipPurchase fileReview.operatorNote must describe the StoreKit observation; coinPackPurchase fileReview.reviewed must be true; coinPackPurchase fileReview.sha256 must match; coinPackPurchase fileReview.operatorNote must describe the StoreKit observation; starShopPurchase fileReview.reviewed must be true; starShopPurchase fileReview.sha256 must match; starShopPurchase fileReview.operatorNote must describe the StoreKit observation; renameCardPurchase fileReview.reviewed must be true; renameCardPurchase fileReview.sha256 must match; renameCardPurchase fileReview.operatorNote must describe the StoreKit observation; restorePurchase fileReview.reviewed must be true; restorePurchase fileReview.sha256 must match; restorePurchase fileReview.operatorNote must describe the StoreKit observation; backendVerification fileReview.reviewed must be true; backendVerification fileReview.sha256 must match; backendVerification fileReview.operatorNote must describe the StoreKit observation; StoreKit readiness checks must be true: appleIapOnlyConfirmed, noThirdPartyPaymentEntry, productFetchAllLaunchIdsConfirmed, membershipV1V2V3Purchased, coinPackDelivered, starShopSetDelivered, renameCardDelivered, restorePurchaseConfirmed, backendReceiptVerified, appStorePriceSourceConfirmed, minorPaymentLimitsVisible, fulfillmentIdempotencyReviewed; StoreKit readiness defects must be false: thirdPartyPaymentEntry, walletOrTestPaymentEntry, missingMembershipTierPurchase, missingRestoreEvidence, receiptNotVerified, fulfillmentMismatch, duplicateFulfillment, priceSourceMismatch, missingMinorPaymentDisclosure

Supporting evidence:
- iOS native run pack: docs/prelaunch/ios-native-run-pack-2026-07-10.json — ok=true, status=ready-for-ios-evidence-run, replacesIosGateEvidence=false, notLaunchEvidence=true
- iOS native review board: docs/prelaunch/ios-native-review-board-2026-07-10.json — ok=true, status=review-board-ready, replacesStoreKitEvidence=false, replacesAnimationEvidence=false, notLaunchEvidence=true
- iOS StoreKit review pack: docs/prelaunch/ios-storekit-review-pack-2026-07-10.json — ok=false, status=blocked-before-storekit-sandbox-review, errors=1, replacesStoreKitEvidence=false, notLaunchEvidence=true
- iOS StoreKit operator checklist: docs/prelaunch/ios-storekit-operator-checklist-2026-07-10.md
- iOS StoreKit diagnostics: docs/prelaunch/ios-storekit-diagnostics-2026-07-10.json — ok=false, status=blocked, recommendations=4, reviewFiles=0/7, invalidReviewFiles=7, readiness=fail
- iOS SwiftPM smoke evidence: docs/prelaunch/ios-swiftpm-smoke-2026-07-10.json — ok=true, swift=pass, products=4/4, nativeDeliveryAudit=pass, wrapperMatches=0

Required artifacts: 8/8 present, 0 missing.
- [present] ios-storekit-product-fetch: docs/prelaunch/ios-storekit-review-2026-07-10/ios-storekit-product-fetch.json
- [present] ios-storekit-membership-purchase: docs/prelaunch/ios-storekit-review-2026-07-10/ios-storekit-membership-purchase.json
- [present] ios-storekit-coin-pack-purchase: docs/prelaunch/ios-storekit-review-2026-07-10/ios-storekit-coin-pack-purchase.json
- [present] ios-storekit-starshop-purchase: docs/prelaunch/ios-storekit-review-2026-07-10/ios-storekit-starshop-purchase.json
- [present] ios-storekit-rename-card-purchase: docs/prelaunch/ios-storekit-review-2026-07-10/ios-storekit-rename-card-purchase.json
- [present] ios-storekit-restore-purchase: docs/prelaunch/ios-storekit-review-2026-07-10/ios-storekit-restore-purchase.json
- [present] ios-storekit-backend-verification: docs/prelaunch/ios-storekit-review-2026-07-10/ios-storekit-backend-verification.json
- [present] ios-storekit-launch-readiness: docs/prelaunch/ios-storekit-review-2026-07-10/ios-storekit-launch-readiness.json

Next command:

```bash
# Optional native iOS run pack: bundles Native UI, StoreKit 2, and Native Animation operator checklists.
npm run ios:native-run-pack -- \
  --operator "NG" \
  --device "iPhone simulator or TestFlight sandbox" \
  --backend-url https://qwish.example.com \
  --output-dir docs/prelaunch \
  --json

# After the run pack is written, use the field capture coordinator on the full-Xcode Mac.
bash docs/prelaunch/ios-native-field-capture-YYYY-MM-DD.sh

# Optional native iOS review board: one HTML page for Native UI, StoreKit 2, and Native Animation gaps.
npm run ios:native-review-board -- \
  --operator "NG" \
  --device "iPhone simulator or TestFlight sandbox" \
  --backend-url https://qwish.example.com \
  --native-ui-dir docs/prelaunch/ios-native-ui-screenshots-YYYY-MM-DD \
  --storekit-dir docs/prelaunch/ios-storekit-review-YYYY-MM-DD \
  --animation-dir docs/prelaunch/ios-animation-review-YYYY-MM-DD \
  --output-dir docs/prelaunch \
  --json

# Optional StoreKit review pack: writes fail-closed JSON templates and a sandbox capture helper.
npm run ios:storekit-review-pack -- \
  --operator "NG" \
  --device "iPhone simulator or TestFlight sandbox" \
  --backend-url https://qwish.example.com \
  --review-dir docs/prelaunch/ios-storekit-review-YYYY-MM-DD \
  --output-dir docs/prelaunch \
  --json

# During the real StoreKit sandbox/TestFlight run, record transaction/order/restore/backend fields.
bash docs/prelaunch/ios-storekit-sandbox-capture-YYYY-MM-DD.sh

# Optional fail-closed JSON templates: create readiness files to fill after real StoreKit review.
npm run ios:readiness-templates -- \
  --operator "NG" \
  --device "iPhone simulator or TestFlight sandbox" \
  --backend-url https://qwish.example.com \
  --output-dir docs/prelaunch \
  --json

# If StoreKit product catalog, local manifest, or review files are unclear:
npm run ios:storekit-diagnostics -- \
  --review-dir docs/prelaunch/ios-storekit-review-YYYY-MM-DD \
  --storekit-evidence docs/prelaunch/ios-storekit-evidence-YYYY-MM-DD.json \
  --report docs/prelaunch/ios-storekit-diagnostics-YYYY-MM-DD.json \
  --json

# After App Store Connect/local StoreKit, sandbox review files, same-run storekitRun metadata, and ios-storekit-launch-readiness.json are ready:
npm run ios:storekit-evidence -- \
  --operator "NG" \
  --device "iPhone simulator or TestFlight sandbox" \
  --backend-url https://qwish.example.com \
  --review-dir docs/prelaunch/ios-storekit-review-YYYY-MM-DD \
  --operator-checklist docs/prelaunch/ios-storekit-operator-checklist-YYYY-MM-DD.md \
  --report docs/prelaunch/ios-storekit-evidence-YYYY-MM-DD.json \
  --json
```

### 50. IOS / ios-native-animation

Checklist: 17, 18, 19
Reason: native animation evidence is incomplete.
Evidence: docs/prelaunch/ios-animation-evidence-2026-07-10.json

Details:
- Missing reviews: movement, capture, battle, gacha
- Errors:
- missing visual review files: movement, capture, battle, gacha
- visual quality attestation failed: visual quality attestation ok must be true; visual quality reviewedAt must be an ISO timestamp; visual quality capture metadata invalid: capture.nativeRunSessionId must be a real stable id with at least 8 characters; capture.device must match --device iPhone simulator pending Xcode 26; capture.appBuild must identify the reviewed native build; capture.appCommit must be the git commit hash of the reviewed native build; capture.screenScale must be a number from 2 to 4; capture.startedAt must be an ISO timestamp; capture.completedAt must be an ISO timestamp; capture.sameNativeRunConfirmed must be true; capture.reducedMotionFallbackReviewed must be true; visual quality fileReviews invalid: movement fileReview.reviewed must be true; movement review file sha256 is unavailable for fileReview binding; movement fileReview.operatorNote must describe the native animation observation; capture fileReview.reviewed must be true; capture review file sha256 is unavailable for fileReview binding; capture fileReview.operatorNote must describe the native animation observation; battle fileReview.reviewed must be true; battle review file sha256 is unavailable for fileReview binding; battle fileReview.operatorNote must describe the native animation observation; gacha fileReview.reviewed must be true; gacha review file sha256 is unavailable for fileReview binding; gacha fileReview.operatorNote must describe the native animation observation; visual quality checks must be true: nativeRendererConfirmed, zeroGifRuntimeConfirmed, spriteSheetTextureAtlasConfirmed, movementFrameClarityConfirmed, captureTimingReadable, battleLayeringReadable, gachaRevealReadable, controlsRemainVisible, reviewFilesMatchNativeRun; visual quality defects must be false: blurOrOverscaledSprite, blackLineArtifacts, retainedGhosting, frameJitter, gifFallback, webPreviewArtifact

Supporting evidence:
- iOS native run pack: docs/prelaunch/ios-native-run-pack-2026-07-10.json — ok=true, status=ready-for-ios-evidence-run, replacesIosGateEvidence=false, notLaunchEvidence=true
- iOS native review board: docs/prelaunch/ios-native-review-board-2026-07-10.json — ok=true, status=review-board-ready, replacesStoreKitEvidence=false, replacesAnimationEvidence=false, notLaunchEvidence=true
- iOS animation review pack: docs/prelaunch/ios-animation-review-pack-2026-07-10.json — ok=false, status=blocked-before-native-animation-recording, errors=5, reviews=4, replacesAnimationEvidence=false, notLaunchEvidence=true
- iOS animation operator checklist: docs/prelaunch/ios-animation-operator-checklist-2026-07-10.md
- iOS animation diagnostics: docs/prelaunch/ios-animation-diagnostics-2026-07-10.json — ok=false, status=blocked, recommendations=4, missing=4, reviewFiles=0/4, readiness=fail
- iOS SwiftPM smoke evidence: docs/prelaunch/ios-swiftpm-smoke-2026-07-10.json — ok=true, swift=pass, products=4/4, nativeDeliveryAudit=pass, wrapperMatches=0

Required artifacts: 0/4 present, 4 missing.
- [missing] ios-animation-movement: docs/prelaunch/ios-animation-review-2026-07-10/ios-animation-movement{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] ios-animation-capture: docs/prelaunch/ios-animation-review-2026-07-10/ios-animation-capture{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] ios-animation-battle: docs/prelaunch/ios-animation-review-2026-07-10/ios-animation-battle{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] ios-animation-gacha: docs/prelaunch/ios-animation-review-2026-07-10/ios-animation-gacha{.png,.jpg,.jpeg,.mp4,.mov}

Next command:

```bash
# Optional native iOS run pack: bundles Native UI, StoreKit 2, and Native Animation operator checklists.
npm run ios:native-run-pack -- \
  --operator "NG" \
  --device "iPhone simulator or real iPhone" \
  --backend-url https://qwish.example.com \
  --output-dir docs/prelaunch \
  --json

# After the run pack is written, use the field capture coordinator on the full-Xcode Mac.
bash docs/prelaunch/ios-native-field-capture-YYYY-MM-DD.sh

# Optional native iOS review board: one HTML page for Native UI, StoreKit 2, and Native Animation gaps.
npm run ios:native-review-board -- \
  --operator "NG" \
  --device "iPhone simulator or real iPhone" \
  --backend-url https://qwish.example.com \
  --native-ui-dir docs/prelaunch/ios-native-ui-screenshots-YYYY-MM-DD \
  --storekit-dir docs/prelaunch/ios-storekit-review-YYYY-MM-DD \
  --animation-dir docs/prelaunch/ios-animation-review-YYYY-MM-DD \
  --output-dir docs/prelaunch \
  --json

# Optional animation review pack: writes native media guide and fail-closed visual-quality template.
npm run ios:animation-review-pack -- \
  --operator "NG" \
  --device "iPhone simulator or real iPhone" \
  --backend-url https://qwish.example.com \
  --renderer "SwiftUI Canvas" \
  --review-dir docs/prelaunch/ios-animation-review-YYYY-MM-DD \
  --output-dir docs/prelaunch \
  --json

# Optional fail-closed JSON templates: create visual-quality attestation to fill after real native review.
npm run ios:readiness-templates -- \
  --operator "NG" \
  --device "iPhone simulator or real iPhone" \
  --backend-url https://qwish.example.com \
  --output-dir docs/prelaunch \
  --json

# If native visual review files are missing or unclear:
npm run ios:animation-diagnostics -- \
  --review-dir docs/prelaunch/ios-animation-review-YYYY-MM-DD \
  --animation-evidence docs/prelaunch/ios-animation-evidence-YYYY-MM-DD.json \
  --report docs/prelaunch/ios-animation-diagnostics-YYYY-MM-DD.json \
  --json

# After movement / capture / battle / gacha native visual files, same-run capture metadata, and reduced-motion review are ready:
npm run ios:animation-evidence -- \
  --operator "NG" \
  --device "iPhone simulator or real iPhone" \
  --renderer "SwiftUI Canvas" \
  --review-dir docs/prelaunch/ios-animation-review-YYYY-MM-DD \
  --operator-checklist docs/prelaunch/ios-animation-operator-checklist-YYYY-MM-DD.md \
  --report docs/prelaunch/ios-animation-evidence-YYYY-MM-DD.json \
  --json
```

### 60. IOS / ios-app-store-assets

Checklist: 20, 21, 22, 23, 24, 25
Reason: App Store submission asset evidence is incomplete.
Evidence: docs/prelaunch/ios-app-store-evidence-2026-07-10.json

Details:
- Errors:
- 5 generated 1290x2796 screenshot PNGs are missing
- 5 generated 2064x2752 iPad screenshot PNGs are missing
- private/local/reserved reviewer backend hosts are not App Store review evidence
- Review Notes evidence is incomplete
- App Store submission readiness is incomplete: submission readiness ok must be true; submission readiness template must be filled by a human; submission readiness reviewedAt must be an ISO timestamp; submissionRun.submissionRunSessionId must be a real stable id; submissionRun.backendUrl must match the reviewer backend URL and be final public HTTPS; submissionRun.appBuild must be the reviewed native build; submissionRun.appCommit must be a git commit hash; submissionRun.reviewNotesVersion must identify the reviewed App Store submission notes; submissionRun.startedAt must be an ISO timestamp; submissionRun.completedAt must be an ISO timestamp; submissionRun.appStoreConnectDraftConfirmed must be true; submissionRun.screenshotsFromSameBuildConfirmed must be true; submissionRun.reviewNotesMatchBackendConfirmed must be true; submissionRun.privacyLabelsReviewedForThisSubmission must be true; screenshotReviews.1.reviewed must be true; screenshotReviews.1.operatorNote must describe the reviewed screenshot; screenshotReviews.1 cannot pass because the screenshot file is invalid; screenshotReviews.2.reviewed must be true; screenshotReviews.2.operatorNote must describe the reviewed screenshot; screenshotReviews.2 cannot pass because the screenshot file is invalid; screenshotReviews.3.reviewed must be true; screenshotReviews.3.operatorNote must describe the reviewed screenshot; screenshotReviews.3 cannot pass because the screenshot file is invalid; screenshotReviews.4.reviewed must be true; screenshotReviews.4.operatorNote must describe the reviewed screenshot; screenshotReviews.4 cannot pass because the screenshot file is invalid; screenshotReviews.5.reviewed must be true; screenshotReviews.5.operatorNote must describe the reviewed screenshot; screenshotReviews.5 cannot pass because the screenshot file is invalid; ipadScreenshotReviews.1.reviewed must be true; ipadScreenshotReviews.1.operatorNote must describe the reviewed iPad screenshot; ipadScreenshotReviews.1 cannot pass because the iPad screenshot file is invalid; ipadScreenshotReviews.2.reviewed must be true; ipadScreenshotReviews.2.operatorNote must describe the reviewed iPad screenshot; ipadScreenshotReviews.2 cannot pass because the iPad screenshot file is invalid; ipadScreenshotReviews.3.reviewed must be true; ipadScreenshotReviews.3.operatorNote must describe the reviewed iPad screenshot; ipadScreenshotReviews.3 cannot pass because the iPad screenshot file is invalid; ipadScreenshotReviews.4.reviewed must be true; ipadScreenshotReviews.4.operatorNote must describe the reviewed iPad screenshot; ipadScreenshotReviews.4 cannot pass because the iPad screenshot file is invalid; ipadScreenshotReviews.5.reviewed must be true; ipadScreenshotReviews.5.operatorNote must describe the reviewed iPad screenshot; ipadScreenshotReviews.5 cannot pass because the iPad screenshot file is invalid

Next command:

```bash
# If the blocker is the reviewer backend, generate the coordinated final-domain cutover pack first so Web HTTPS and App Store Review Notes use the same public backend.
npm run prelaunch:network-cutover-pack -- \
  --operator "NG" \
  --domain qwish.example.com \
  --firewall-evidence "5177 only listens on localhost; 443 open via Caddy/Nginx rule <id>" \
  --test-account "<review test account stored in App Store Connect notes>" \
  --iap-notes "<StoreKit sandbox products and reviewer IAP notes>" \
  --output-dir docs/prelaunch \
  --json

npm run ios:app-store-review-pack -- \
  --operator "NG" \
  --backend-url https://qwish.example.com \
  --test-account "<review test account stored in App Store Connect notes>" \
  --iap-notes "<StoreKit sandbox notes>" \
  --output-dir docs/prelaunch \
  --json

# After the pack is generated, run its screenshot helper and SHA binder, then fill ios-app-store-submission-readiness.json by hand.
bash docs/prelaunch/ios-app-store-screenshot-capture-YYYY-MM-DD.sh
node docs/prelaunch/ios-app-store-bind-readiness-YYYY-MM-DD.mjs

# If App Store screenshots, reviewer backend notes, or submission readiness are unclear:
npm run ios:app-store-diagnostics -- \
  --screenshot-dir docs/prelaunch/ios-app-store-screenshots-YYYY-MM-DD \
  --submission-readiness docs/prelaunch/ios-app-store-review-YYYY-MM-DD/ios-app-store-submission-readiness.json \
  --app-store-evidence docs/prelaunch/ios-app-store-evidence-YYYY-MM-DD.json \
  --report docs/prelaunch/ios-app-store-diagnostics-YYYY-MM-DD.json \
  --json

npm run ios:app-store-evidence -- \
  --operator "NG" \
  --backend-url https://qwish.example.com \
  --test-account "<review test account>" \
  --iap-notes "<StoreKit sandbox notes>" \
  --submission-readiness docs/prelaunch/ios-app-store-review-YYYY-MM-DD/ios-app-store-submission-readiness.json \
  --screenshot-dir docs/prelaunch/ios-app-store-screenshots-YYYY-MM-DD \
  --operator-checklist docs/prelaunch/ios-app-store-operator-checklist-YYYY-MM-DD.md \
  --report docs/prelaunch/ios-app-store-evidence-YYYY-MM-DD.json \
  --json
```

## Final Verification

```bash
npm run launch:gate -- --latest /Users/ng/pet-paradise-prelaunch-backups/latest-prelaunch-backup.json --json
npm run ios:gate -- \
  --native-ui-evidence docs/prelaunch/ios-native-ui-evidence-YYYY-MM-DD.json \
  --storekit-evidence docs/prelaunch/ios-storekit-evidence-YYYY-MM-DD.json \
  --animation-evidence docs/prelaunch/ios-animation-evidence-YYYY-MM-DD.json \
  --app-store-evidence docs/prelaunch/ios-app-store-evidence-YYYY-MM-DD.json \
  --json
```

