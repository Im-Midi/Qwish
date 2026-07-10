# Qwish Launch Unblock Queue

Generated at: 2026-06-05T21:36:58.384Z
Status: NO-GO
Queue JSON: docs/prelaunch/launch-unblock-queue-2026-06-06.json
Queue Markdown: docs/prelaunch/launch-unblock-queue-2026-06-06.md

Web: 8/10 gates passed, 2 blockers.
iOS: 12/15 gates passed, 3 blockers.

This queue is only a blocker organizer. It does not replace human Happy Path review, browser screenshots, Xcode/simulator evidence, StoreKit sandbox evidence, or native animation visual review.

## Queue

### 5. WEB / firewall-https

Checklist: 5
Reason: Firewall/HTTPS evidence is incomplete or rehearsal-only.
Evidence: docs/prelaunch/network-evidence-2026-06-04.json

Details:
- Errors:
- temporary tunnel URLs are rehearsal-only; rerun on the final production domain before launch

Supporting evidence:
- Network/HTTPS evidence: docs/prelaunch/network-evidence-2026-06-04.json — ok=false, publicUrl=temporary-tunnel, errors=1

Next command:

```bash
# Optional cutover pack: writes DNS/firewall/reverse-proxy checklist plus Caddy/Nginx templates.
npm run prelaunch:network-cutover-pack -- \
  --operator "NG" \
  --domain qwish.example.com \
  --firewall-evidence "5177 only listens on localhost; 443 open via Caddy/Nginx rule <id>" \
  --output-dir docs/prelaunch \
  --json

# Final evidence after the real production domain is live.
npm run prelaunch:network-evidence -- \
  --url https://qwish.example.com \
  --firewall-mode reverse-proxy \
  --firewall-evidence "5177 only listens on localhost; 443 open via Caddy/Nginx rule <id>" \
  --report docs/prelaunch/network-evidence-YYYY-MM-DD.json \
  --json
```

### 10. WEB / manual-e2e-happy-path

Checklist: 12
Reason: Missing manual Happy Path evidence for docs/E2E_TEST_PLAN.md.

Details:
- Expected file: docs/prelaunch/manual-e2e-evidence-YYYY-MM-DD.json
- Artifact manifest: docs/E2E_ARTIFACT_MANIFEST.json
- Readiness preflight: ready (15/15 cases, file: docs/prelaunch/manual-e2e-readiness-2026-06-05.json)
- Readiness replaces manual evidence: no

Supporting evidence:
- Manual E2E operator checklist: docs/prelaunch/manual-e2e-operator-checklist-2026-06-05.md
- Manual E2E run pack: docs/prelaunch/manual-e2e-run-pack-2026-06-05.json — ok=true, status=ready-for-human-run, preflights=3/3, cases=15, replacesManualEvidence=false, replacesManualSignoff=false, notLaunchEvidence=true
- Manual E2E artifact pack: docs/prelaunch/manual-e2e-artifact-pack-2026-06-05.json — ok=true, status=ready-for-manual-artifact-capture, cases=15, formalArtifacts=0/15, replacesManualEvidence=false, replacesManualSignoff=false, notLaunchEvidence=true, requiresLaunchReadiness=true, requiresHumanReview=true
- Manual E2E fixture readiness: docs/prelaunch/manual-e2e-fixtures-2026-06-05.json — ok=true, hpReadiness=17/17
- Manual E2E API readiness: docs/prelaunch/manual-e2e-api-readiness-2026-06-05.json — ok=true, status=ready, apiReadiness=12/12, replacesManualEvidence=false, replacesManualSignoff=false
- Manual E2E readiness preflight: docs/prelaunch/manual-e2e-readiness-2026-06-05.json — ok=true
- Manual E2E candidate artifacts: docs/prelaunch/manual-e2e-candidate-artifacts-2026-06-05-local.json — ok=true, candidateArtifacts=15/15
- Manual E2E candidate validation: docs/prelaunch/manual-e2e-candidate-artifacts-validation-2026-06-05-local.json — ok=true, validatedArtifacts=15/15, replacesManualEvidence=false, replacesManualSignoff=false, notLaunchEvidence=true, requiresHumanReview=true
- Manual E2E review board: docs/prelaunch/manual-e2e-review-board-2026-06-05.json — ok=true, status=review-board-ready, candidateArtifacts=15/15, formalArtifacts=0/15, replacesManualEvidence=false, replacesManualSignoff=false, notLaunchEvidence=true, readinessDraftWritten=true, readinessDraftPreserved=false, requiresLaunchReadiness=true, requiresHumanReview=true
- Shop/gacha layout diagnostics: docs/prelaunch/shop-gacha-layout-diagnostics-2026-06-06.json — ok=true, layoutRuns=4/4, overflowMax=0, brokenImages=0, consoleErrors=0, runtimeExceptions=0, networkFailures=0

Required artifacts: 0/16 present, 16 missing.
- [missing] E2E-PP-HP-01: docs/prelaunch/manual-e2e-artifacts-2026-06-06/E2E-PP-HP-01{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] E2E-PP-HP-02: docs/prelaunch/manual-e2e-artifacts-2026-06-06/E2E-PP-HP-02{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] E2E-PP-HP-03: docs/prelaunch/manual-e2e-artifacts-2026-06-06/E2E-PP-HP-03{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] E2E-PP-HP-04: docs/prelaunch/manual-e2e-artifacts-2026-06-06/E2E-PP-HP-04{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] E2E-PP-HP-05: docs/prelaunch/manual-e2e-artifacts-2026-06-06/E2E-PP-HP-05{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] E2E-PP-HP-06: docs/prelaunch/manual-e2e-artifacts-2026-06-06/E2E-PP-HP-06{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] E2E-PP-HP-07: docs/prelaunch/manual-e2e-artifacts-2026-06-06/E2E-PP-HP-07{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] E2E-PP-HP-08: docs/prelaunch/manual-e2e-artifacts-2026-06-06/E2E-PP-HP-08{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] E2E-PP-HP-09: docs/prelaunch/manual-e2e-artifacts-2026-06-06/E2E-PP-HP-09{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] E2E-PP-HP-10: docs/prelaunch/manual-e2e-artifacts-2026-06-06/E2E-PP-HP-10{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] E2E-PP-HP-11: docs/prelaunch/manual-e2e-artifacts-2026-06-06/E2E-PP-HP-11{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] E2E-PP-HP-12: docs/prelaunch/manual-e2e-artifacts-2026-06-06/E2E-PP-HP-12{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] E2E-PP-HP-13: docs/prelaunch/manual-e2e-artifacts-2026-06-06/E2E-PP-HP-13{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] E2E-PP-HP-14: docs/prelaunch/manual-e2e-artifacts-2026-06-06/E2E-PP-HP-14{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] E2E-PP-HP-15: docs/prelaunch/manual-e2e-artifacts-2026-06-06/E2E-PP-HP-15{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] manual-e2e-launch-readiness: docs/prelaunch/manual-e2e-artifacts-2026-06-06/manual-e2e-launch-readiness.json

Next command:

```bash
# Optional run pack: bundles preflights, operator checklist, artifact paths, and the final evidence command.
npm run prelaunch:manual-e2e-run-pack -- \
  --operator "NG" \
  --url https://qwish.example.com \
  --browser "Chrome / MacBook Air" \
  --output-dir docs/prelaunch \
  --json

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

# After a human has run all 15 Happy Paths, saved artifacts, and filled manual-e2e-launch-readiness.json:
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
Evidence: docs/prelaunch/ios-native-ui-evidence-2026-06-06.json

Details:
- Native delivery audit: pass (10/10 checks, scannedFiles=30, wrapperMatches=0)
- Errors:
- xcodebuild project readiness did not pass: xcodebuild project readiness check was skipped
- missing simulator/device screenshots: login, home, warehouse, wild, gacha, gacha-single, gacha-ten, shop, shop-membership, shop-coins, shop-starshop, profile
- native UI readiness attestation failed: native UI readiness ok must be true; native UI readiness reviewedAt must be an ISO timestamp; native UI readiness checks must be true: nativeSwiftUiConfirmed, noWebViewWrapperConfirmed, safeAreaAndNavigationConfirmed, loginSessionFlowConfirmed, apiBackedDataConfirmed, zodiacWildCaptureRuleVisible, gachaProbabilityDisclosureVisible, shopAppleIapDisclosureVisible, minorPaymentLimitVisible, shopGachaControlsVisible, screenshotsMatchNativeRun; native UI readiness defects must be false: webViewOrBrowserPreview, croppedOrOverflowingLayout, missingCommerceDisclosure, missingZodiacRule, brokenImages, blurredWarehouseSprite, thirdPartyPaymentEntry, deadNavigationOrBackStack; native UI readiness screenReviews invalid: login screenReview.reviewed must be true; login screenshot sha256 is unavailable for screenReview binding; login screenReview.operatorNote must describe the native UI observation; home screenReview.reviewed must be true; home screenshot sha256 is unavailable for screenReview binding; home screenReview.operatorNote must describe the native UI observation; warehouse screenReview.reviewed must be true; warehouse screenshot sha256 is unavailable for screenReview binding; warehouse screenReview.operatorNote must describe the native UI observation; wild screenReview.reviewed must be true; wild screenshot sha256 is unavailable for screenReview binding; wild screenReview.operatorNote must describe the native UI observation; gacha screenReview.reviewed must be true; gacha screenshot sha256 is unavailable for screenReview binding; gacha screenReview.operatorNote must describe the native UI observation; gacha-single screenReview.reviewed must be true; gacha-single screenshot sha256 is unavailable for screenReview binding; gacha-single screenReview.operatorNote must describe the native UI observation; gacha-ten screenReview.reviewed must be true; gacha-ten screenshot sha256 is unavailable for screenReview binding; gacha-ten screenReview.operatorNote must describe the native UI observation; shop screenReview.reviewed must be true; shop screenshot sha256 is unavailable for screenReview binding; shop screenReview.operatorNote must describe the native UI observation; shop-membership screenReview.reviewed must be true; shop-membership screenshot sha256 is unavailable for screenReview binding; shop-membership screenReview.operatorNote must describe the native UI observation; shop-coins screenReview.reviewed must be true; shop-coins screenshot sha256 is unavailable for screenReview binding; shop-coins screenReview.operatorNote must describe the native UI observation; shop-starshop screenReview.reviewed must be true; shop-starshop screenshot sha256 is unavailable for screenReview binding; shop-starshop screenReview.operatorNote must describe the native UI observation; profile screenReview.reviewed must be true; profile screenshot sha256 is unavailable for screenReview binding; profile screenReview.operatorNote must describe the native UI observation

Supporting evidence:
- iOS native run pack: docs/prelaunch/ios-native-run-pack-2026-06-05.json — ok=true, status=ready-for-ios-evidence-run, replacesIosGateEvidence=false, notLaunchEvidence=true
- iOS native review board: docs/prelaunch/ios-native-review-board-2026-06-05.json — ok=true, status=review-board-ready, replacesStoreKitEvidence=false, replacesAnimationEvidence=false, notLaunchEvidence=true
- iOS native UI capture pack: docs/prelaunch/ios-native-ui-capture-pack-2026-06-06.json — ok=false, status=blocked-before-native-ui-capture, errors=1, screens=12, replacesNativeUiEvidence=false, notLaunchEvidence=true, readinessDraftWritten=true, readinessDraftPreserved=false, requiresLaunchReadiness=true
- iOS native UI operator checklist: docs/prelaunch/ios-native-ui-operator-checklist-2026-06-06.md
- iOS Xcode diagnostics: docs/prelaunch/ios-xcode-diagnostics-2026-06-05.json — ok=false, status=blocked, recommendations=8, screenshots=0/12
- iOS SwiftPM smoke evidence: docs/prelaunch/ios-swiftpm-smoke-2026-06-06.json — ok=true, swift=pass, products=4/4, nativeDeliveryAudit=pass, wrapperMatches=0

Required artifacts: 1/13 present, 12 missing.
- [missing] ios-native-ui-login: docs/prelaunch/ios-native-ui-screenshots-2026-06-06/ios-native-ui-login.png
- [missing] ios-native-ui-home: docs/prelaunch/ios-native-ui-screenshots-2026-06-06/ios-native-ui-home.png
- [missing] ios-native-ui-warehouse: docs/prelaunch/ios-native-ui-screenshots-2026-06-06/ios-native-ui-warehouse.png
- [missing] ios-native-ui-wild: docs/prelaunch/ios-native-ui-screenshots-2026-06-06/ios-native-ui-wild.png
- [missing] ios-native-ui-gacha: docs/prelaunch/ios-native-ui-screenshots-2026-06-06/ios-native-ui-gacha.png
- [missing] ios-native-ui-gacha-single: docs/prelaunch/ios-native-ui-screenshots-2026-06-06/ios-native-ui-gacha-single.png
- [missing] ios-native-ui-gacha-ten: docs/prelaunch/ios-native-ui-screenshots-2026-06-06/ios-native-ui-gacha-ten.png
- [missing] ios-native-ui-shop: docs/prelaunch/ios-native-ui-screenshots-2026-06-06/ios-native-ui-shop.png
- [missing] ios-native-ui-shop-membership: docs/prelaunch/ios-native-ui-screenshots-2026-06-06/ios-native-ui-shop-membership.png
- [missing] ios-native-ui-shop-coins: docs/prelaunch/ios-native-ui-screenshots-2026-06-06/ios-native-ui-shop-coins.png
- [missing] ios-native-ui-shop-starshop: docs/prelaunch/ios-native-ui-screenshots-2026-06-06/ios-native-ui-shop-starshop.png
- [missing] ios-native-ui-profile: docs/prelaunch/ios-native-ui-screenshots-2026-06-06/ios-native-ui-profile.png
- [present] ios-native-ui-launch-readiness: docs/prelaunch/ios-native-ui-screenshots-2026-06-06/ios-native-ui-launch-readiness.json

Next command:

```bash
# Optional native iOS run pack: bundles Native UI, StoreKit 2, and Native Animation operator checklists.
npm run ios:native-run-pack -- \
  --operator "NG" \
  --device "iPhone simulator or real iPhone" \
  --backend-url https://qwish.example.com \
  --output-dir docs/prelaunch \
  --json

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

# After full Xcode, simulator/device, native screenshots, and ios-native-ui-launch-readiness.json are ready:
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
Evidence: docs/prelaunch/ios-storekit-evidence-2026-06-06.json

Details:
- Errors:
- invalid StoreKit review files: ios-storekit-product-fetch: ok must be true; ios-storekit-membership-purchase: ok must be true; membership purchase JSON must include transactionId or orderId; com.qwish.membership.v1 fulfillment must be fulfilled or delivered; com.qwish.membership.v1 idempotencyReviewed or idempotent must be true; com.qwish.membership.v1 fulfillment proof missing transactionId; com.qwish.membership.v1 fulfillment proof missing orderId; com.qwish.membership.v1 fulfillment proof missing membershipExpiresAt; com.qwish.membership.v2 fulfillment must be fulfilled or delivered; com.qwish.membership.v2 idempotencyReviewed or idempotent must be true; com.qwish.membership.v2 fulfillment proof missing transactionId; com.qwish.membership.v2 fulfillment proof missing orderId; com.qwish.membership.v2 fulfillment proof missing membershipExpiresAt; com.qwish.membership.v3 fulfillment must be fulfilled or delivered; com.qwish.membership.v3 idempotencyReviewed or idempotent must be true; com.qwish.membership.v3 fulfillment proof missing transactionId; com.qwish.membership.v3 fulfillment proof missing orderId; com.qwish.membership.v3 fulfillment proof missing membershipExpiresAt; ios-storekit-coin-pack-purchase: ok must be true; coin pack purchase JSON must include transactionId or orderId; com.qwish.coin_pack.100 fulfillment must be fulfilled or delivered; com.qwish.coin_pack.100 idempotencyReviewed or idempotent must be true; com.qwish.coin_pack.100 fulfillment proof missing transactionId; com.qwish.coin_pack.100 fulfillment proof missing orderId; com.qwish.coin_pack.100 fulfillment proof missing balanceAfter; ios-storekit-starshop-purchase: ok must be true; star shop purchase JSON must include transactionId or orderId; com.qwish.starshop.set.common fulfillment must be fulfilled or delivered; com.qwish.starshop.set.common idempotencyReviewed or idempotent must be true; com.qwish.starshop.set.common fulfillment proof missing transactionId; com.qwish.starshop.set.common fulfillment proof missing orderId; com.qwish.starshop.set.common fulfillment proof missing inventoryItemIds; ios-storekit-rename-card-purchase: ok must be true; rename card purchase JSON must include transactionId or orderId; com.qwish.item.rename_card fulfillment must be fulfilled or delivered; com.qwish.item.rename_card idempotencyReviewed or idempotent must be true; com.qwish.item.rename_card fulfillment proof missing transactionId; com.qwish.item.rename_card fulfillment proof missing orderId; ios-storekit-restore-purchase: ok must be true; restore purchase JSON must include restoredProductIds or productIds; ios-storekit-backend-verification: ok must be true; backend verification JSON must include a launch productId; backend verification JSON must include transactionId; backend verification JSON must include orderId; backend verification JSON must include backendVerified=true, verified=true, or receiptVerified=true; backend verification JSON must include fulfilled=true or fulfillment="fulfilled"; backend verification JSON must include idempotencyReviewed=true, idempotent=true, alreadyPaid=true, or duplicate=true
- StoreKit readiness attestation failed: StoreKit readiness ok must be true; StoreKit readiness reviewedAt must be an ISO timestamp; StoreKit readiness fileReviews invalid: productFetch fileReview.reviewed must be true; productFetch fileReview.sha256 must match; productFetch fileReview.operatorNote must describe the StoreKit observation; membershipPurchase fileReview.reviewed must be true; membershipPurchase fileReview.sha256 must match; membershipPurchase fileReview.operatorNote must describe the StoreKit observation; coinPackPurchase fileReview.reviewed must be true; coinPackPurchase fileReview.sha256 must match; coinPackPurchase fileReview.operatorNote must describe the StoreKit observation; starShopPurchase fileReview.reviewed must be true; starShopPurchase fileReview.sha256 must match; starShopPurchase fileReview.operatorNote must describe the StoreKit observation; renameCardPurchase fileReview.reviewed must be true; renameCardPurchase fileReview.sha256 must match; renameCardPurchase fileReview.operatorNote must describe the StoreKit observation; restorePurchase fileReview.reviewed must be true; restorePurchase fileReview.sha256 must match; restorePurchase fileReview.operatorNote must describe the StoreKit observation; backendVerification fileReview.reviewed must be true; backendVerification fileReview.sha256 must match; backendVerification fileReview.operatorNote must describe the StoreKit observation; StoreKit readiness checks must be true: appleIapOnlyConfirmed, noThirdPartyPaymentEntry, productFetchAllLaunchIdsConfirmed, membershipV1V2V3Purchased, coinPackDelivered, starShopSetDelivered, renameCardDelivered, restorePurchaseConfirmed, backendReceiptVerified, appStorePriceSourceConfirmed, minorPaymentLimitsVisible, fulfillmentIdempotencyReviewed; StoreKit readiness defects must be false: thirdPartyPaymentEntry, walletOrTestPaymentEntry, missingMembershipTierPurchase, missingRestoreEvidence, receiptNotVerified, fulfillmentMismatch, duplicateFulfillment, priceSourceMismatch, missingMinorPaymentDisclosure

Supporting evidence:
- iOS native run pack: docs/prelaunch/ios-native-run-pack-2026-06-05.json — ok=true, status=ready-for-ios-evidence-run, replacesIosGateEvidence=false, notLaunchEvidence=true
- iOS native review board: docs/prelaunch/ios-native-review-board-2026-06-05.json — ok=true, status=review-board-ready, replacesStoreKitEvidence=false, replacesAnimationEvidence=false, notLaunchEvidence=true
- iOS StoreKit review pack: docs/prelaunch/ios-storekit-review-pack-2026-06-06.json — ok=true, status=ready-for-storekit-sandbox-review, replacesStoreKitEvidence=false, notLaunchEvidence=true
- iOS StoreKit operator checklist: docs/prelaunch/ios-storekit-operator-checklist-2026-06-06.md
- iOS StoreKit diagnostics: docs/prelaunch/ios-storekit-diagnostics-2026-06-06.json — ok=false, status=blocked, recommendations=4, reviewFiles=0/7, invalidReviewFiles=7, readiness=fail
- iOS SwiftPM smoke evidence: docs/prelaunch/ios-swiftpm-smoke-2026-06-06.json — ok=true, swift=pass, products=4/4, nativeDeliveryAudit=pass, wrapperMatches=0

Required artifacts: 8/8 present, 0 missing.
- [present] ios-storekit-product-fetch: docs/prelaunch/ios-storekit-review-2026-06-06/ios-storekit-product-fetch.json
- [present] ios-storekit-membership-purchase: docs/prelaunch/ios-storekit-review-2026-06-06/ios-storekit-membership-purchase.json
- [present] ios-storekit-coin-pack-purchase: docs/prelaunch/ios-storekit-review-2026-06-06/ios-storekit-coin-pack-purchase.json
- [present] ios-storekit-starshop-purchase: docs/prelaunch/ios-storekit-review-2026-06-06/ios-storekit-starshop-purchase.json
- [present] ios-storekit-rename-card-purchase: docs/prelaunch/ios-storekit-review-2026-06-06/ios-storekit-rename-card-purchase.json
- [present] ios-storekit-restore-purchase: docs/prelaunch/ios-storekit-review-2026-06-06/ios-storekit-restore-purchase.json
- [present] ios-storekit-backend-verification: docs/prelaunch/ios-storekit-review-2026-06-06/ios-storekit-backend-verification.json
- [present] ios-storekit-launch-readiness: docs/prelaunch/ios-storekit-review-2026-06-06/ios-storekit-launch-readiness.json

Next command:

```bash
# Optional native iOS run pack: bundles Native UI, StoreKit 2, and Native Animation operator checklists.
npm run ios:native-run-pack -- \
  --operator "NG" \
  --device "iPhone simulator or TestFlight sandbox" \
  --backend-url https://qwish.example.com \
  --output-dir docs/prelaunch \
  --json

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

# After App Store Connect/local StoreKit, sandbox review files, and ios-storekit-launch-readiness.json are ready:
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
Evidence: docs/prelaunch/ios-animation-evidence-2026-06-06.json

Details:
- Missing reviews: movement, capture, battle, gacha
- Errors:
- missing visual review files: movement, capture, battle, gacha
- visual quality attestation failed: visual quality attestation ok must be true; visual quality reviewedAt must be an ISO timestamp; visual quality fileReviews invalid: movement fileReview.reviewed must be true; movement review file sha256 is unavailable for fileReview binding; movement fileReview.operatorNote must describe the native animation observation; capture fileReview.reviewed must be true; capture review file sha256 is unavailable for fileReview binding; capture fileReview.operatorNote must describe the native animation observation; battle fileReview.reviewed must be true; battle review file sha256 is unavailable for fileReview binding; battle fileReview.operatorNote must describe the native animation observation; gacha fileReview.reviewed must be true; gacha review file sha256 is unavailable for fileReview binding; gacha fileReview.operatorNote must describe the native animation observation; visual quality checks must be true: nativeRendererConfirmed, zeroGifRuntimeConfirmed, spriteSheetTextureAtlasConfirmed, movementFrameClarityConfirmed, captureTimingReadable, battleLayeringReadable, gachaRevealReadable, controlsRemainVisible, reviewFilesMatchNativeRun; visual quality defects must be false: blurOrOverscaledSprite, blackLineArtifacts, retainedGhosting, frameJitter, gifFallback, webPreviewArtifact

Supporting evidence:
- iOS native run pack: docs/prelaunch/ios-native-run-pack-2026-06-05.json — ok=true, status=ready-for-ios-evidence-run, replacesIosGateEvidence=false, notLaunchEvidence=true
- iOS native review board: docs/prelaunch/ios-native-review-board-2026-06-05.json — ok=true, status=review-board-ready, replacesStoreKitEvidence=false, replacesAnimationEvidence=false, notLaunchEvidence=true
- iOS animation review pack: docs/prelaunch/ios-animation-review-pack-2026-06-06.json — ok=false, status=blocked-before-native-animation-recording, errors=1, reviews=4, replacesAnimationEvidence=false, notLaunchEvidence=true
- iOS animation operator checklist: docs/prelaunch/ios-animation-operator-checklist-2026-06-06.md
- iOS animation diagnostics: docs/prelaunch/ios-animation-diagnostics-2026-06-06.json — ok=false, status=blocked, recommendations=4, missing=4, reviewFiles=0/4, readiness=fail
- iOS SwiftPM smoke evidence: docs/prelaunch/ios-swiftpm-smoke-2026-06-06.json — ok=true, swift=pass, products=4/4, nativeDeliveryAudit=pass, wrapperMatches=0

Required artifacts: 0/4 present, 4 missing.
- [missing] ios-animation-movement: docs/prelaunch/ios-animation-review-2026-06-06/ios-animation-movement{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] ios-animation-capture: docs/prelaunch/ios-animation-review-2026-06-06/ios-animation-capture{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] ios-animation-battle: docs/prelaunch/ios-animation-review-2026-06-06/ios-animation-battle{.png,.jpg,.jpeg,.mp4,.mov}
- [missing] ios-animation-gacha: docs/prelaunch/ios-animation-review-2026-06-06/ios-animation-gacha{.png,.jpg,.jpeg,.mp4,.mov}

Next command:

```bash
# Optional native iOS run pack: bundles Native UI, StoreKit 2, and Native Animation operator checklists.
npm run ios:native-run-pack -- \
  --operator "NG" \
  --device "iPhone simulator or real iPhone" \
  --backend-url https://qwish.example.com \
  --output-dir docs/prelaunch \
  --json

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

# After movement / capture / battle / gacha native visual files are ready:
npm run ios:animation-evidence -- \
  --operator "NG" \
  --device "iPhone simulator or real iPhone" \
  --renderer "SwiftUI Canvas" \
  --review-dir docs/prelaunch/ios-animation-review-YYYY-MM-DD \
  --operator-checklist docs/prelaunch/ios-animation-operator-checklist-YYYY-MM-DD.md \
  --report docs/prelaunch/ios-animation-evidence-YYYY-MM-DD.json \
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

