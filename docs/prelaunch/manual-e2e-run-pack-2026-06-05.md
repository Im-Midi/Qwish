# Manual Happy Path Run Pack

Generated at: 2026-06-05T10:13:42.135Z
Status: READY-FOR-HUMAN-RUN
Run pack JSON: docs/prelaunch/manual-e2e-run-pack-2026-06-05.json
Operator checklist: docs/prelaunch/manual-e2e-operator-checklist-2026-06-05.md

This pack is operator guidance only. It does not satisfy launch:gate, does not replace manual evidence, and does not replace human sign-off.

## Run Info

- Operator: Codex
- URL: https://metal-ways-hunt.loca.lt
- Browser/device: Chrome headless / MacBook Air candidate
- Artifact directory: `docs/prelaunch/manual-e2e-artifacts-2026-06-05`
- Launch readiness file: `docs/prelaunch/manual-e2e-artifacts-2026-06-05/manual-e2e-launch-readiness.json`
- Final evidence file: `docs/prelaunch/manual-e2e-evidence-2026-06-05.json`

## Preflight Evidence

| Preflight | Status | File | Summary | Boundary |
|---|---|---|---|---|
| Manual E2E fixture readiness | PASS | docs/prelaunch/manual-e2e-fixtures-2026-06-05.json | hpReadiness=17/17 | replacesManualEvidence=false |
| Manual E2E API readiness | PASS | docs/prelaunch/manual-e2e-api-readiness-2026-06-05.json | apiReadiness=12/12 | replacesManualEvidence=false |
| Manual E2E browser readiness | PASS | docs/prelaunch/manual-e2e-readiness-2026-06-05.json | readyCases=15/15 | replacesManualEvidence=false |

## Execution Order

1. Confirm backup and release baseline are already verified for the target environment.
2. Apply or verify QA fixtures only on staging/prelaunch data.
3. Run API and browser readiness preflights until all three rows above are PASS.
4. Optionally run `prelaunch:manual-e2e-artifact-pack` to create the formal artifact directory, interactive screenshot helper, and browser candidate artifact command.
5. Optionally run `prelaunch:manual-e2e-review-board` to review all 15 cases, formal/candidate artifacts, and the fail-closed readiness draft in one HTML page.
6. Use the operator checklist to execute all 15 Happy Paths manually.
7. Save one real screenshot or video per Happy Path plus the launch readiness JSON in the artifact directory.
8. Run the final evidence command and only then rerun `launch:gate`.

## Preflight Commands

```bash
npm run prelaunch:manual-e2e-fixtures -- \
  --db-file server/data/db.json \
  --report docs/prelaunch/manual-e2e-fixtures-2026-06-05.json \
  --json

npm run prelaunch:manual-e2e-api-readiness -- \
  --report docs/prelaunch/manual-e2e-api-readiness-2026-06-05.json \
  --json

npm run prelaunch:manual-e2e-readiness -- \
  --url https://metal-ways-hunt.loca.lt \
  --browser "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --screenshot-dir docs/prelaunch/manual-e2e-readiness-artifacts-2026-06-05 \
  --report docs/prelaunch/manual-e2e-readiness-2026-06-05.json \
  --json
```

## Formal Evidence Command

```bash
npm run prelaunch:manual-e2e-artifact-pack -- \
  --operator "Codex" \
  --url https://metal-ways-hunt.loca.lt \
  --browser "Chrome headless / MacBook Air candidate" \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-2026-06-05 \
  --output-dir docs/prelaunch \
  --json

npm run prelaunch:manual-e2e-candidate-artifacts -- \
  --url https://metal-ways-hunt.loca.lt \
  --timeout-ms 60000 \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-2026-06-05 \
  --report docs/prelaunch/manual-e2e-candidate-artifacts-2026-06-05.json \
  --json

npm run prelaunch:manual-e2e-readiness-template -- \
  --operator "Codex" \
  --url https://metal-ways-hunt.loca.lt \
  --browser "Chrome headless / MacBook Air candidate" \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-2026-06-05 \
  --json

npm run prelaunch:manual-e2e-review-board -- \
  --operator "Codex" \
  --url https://metal-ways-hunt.loca.lt \
  --browser "Chrome headless / MacBook Air candidate" \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-2026-06-05 \
  --candidate-dir docs/prelaunch/manual-e2e-candidate-artifacts-2026-06-05 \
  --output-dir docs/prelaunch \
  --json

npm run prelaunch:manual-e2e-evidence -- \
  --operator "Codex" \
  --url https://metal-ways-hunt.loca.lt \
  --browser "Chrome headless / MacBook Air candidate" \
  --operator-checklist docs/prelaunch/manual-e2e-operator-checklist-2026-06-05.md \
  --all-pass \
  --animation-reviewed \
  --rewards-reviewed \
  --feel-reviewed \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-2026-06-05 \
  --require-artifacts \
  --notes "artifacts: docs/prelaunch/manual-e2e-artifacts-2026-06-05/; launch readiness: manual-e2e-launch-readiness.json" \
  --report docs/prelaunch/manual-e2e-evidence-2026-06-05.json \
  --json
```

## Final Launch Gate Command

```bash
npm run launch:gate -- \
  --manual-e2e-evidence docs/prelaunch/manual-e2e-evidence-2026-06-05.json \
  --json
```

## Required Launch Readiness JSON

Create `docs/prelaunch/manual-e2e-artifacts-2026-06-05/manual-e2e-launch-readiness.json` after the human run. The values must match the final evidence command URL and browser/device exactly.

```json
{
  "ok": true,
  "reviewer": "Codex",
  "url": "https://metal-ways-hunt.loca.lt",
  "browser": "Chrome headless / MacBook Air candidate",
  "reviewedAt": "YYYY-MM-DDTHH:mm:ss.sssZ",
  "checks": {
    "zodiacWildCaptureBlocked": true,
    "wildCaptureUsesUnifiedRules": true,
    "zeroGifRuntimeConfirmed": true,
    "webpSheetCssStepsConfirmed": true,
    "shopGachaMacBookAirFitConfirmed": true,
    "gachaUiQualityReviewed": true,
    "assetLinksRendered": true,
    "animationVisualQualityReviewed": true,
    "rewardQuotaMathReviewed": true
  },
  "defects": {
    "brokenImages": false,
    "oversizedShopOrGachaLayout": false,
    "gachaUiConfusing": false,
    "gifRuntimeDependency": false,
    "zodiacWildCaptureAllowed": false,
    "animationGhostingOrBlackLine": false,
    "rewardOrQuotaMismatch": false
  }
}
```

