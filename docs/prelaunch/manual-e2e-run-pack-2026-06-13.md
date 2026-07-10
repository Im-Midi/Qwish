# Manual Happy Path Run Pack

Generated at: 2026-06-13T11:33:06.267Z
Status: READY-FOR-HUMAN-RUN
Run pack JSON: docs/prelaunch/manual-e2e-run-pack-2026-06-13.json
Operator checklist: docs/prelaunch/manual-e2e-operator-checklist-2026-06-13.md

This pack is operator guidance only. It does not satisfy launch:gate, does not replace manual evidence, and does not replace human sign-off.

## Run Info

- Operator: Codex
- URL: https://metal-ways-hunt.loca.lt
- Browser/device: Chrome / MacBook Air
- Artifact directory: `docs/prelaunch/manual-e2e-artifacts-2026-06-13`
- Launch readiness file: `docs/prelaunch/manual-e2e-artifacts-2026-06-13/manual-e2e-launch-readiness.json`
- Final evidence file: `docs/prelaunch/manual-e2e-evidence-2026-06-13.json`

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
  --report docs/prelaunch/manual-e2e-fixtures-2026-06-13.json \
  --json

npm run prelaunch:manual-e2e-api-readiness -- \
  --report docs/prelaunch/manual-e2e-api-readiness-2026-06-13.json \
  --json

npm run prelaunch:manual-e2e-readiness -- \
  --url https://metal-ways-hunt.loca.lt \
  --browser "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --screenshot-dir docs/prelaunch/manual-e2e-readiness-artifacts-2026-06-13 \
  --report docs/prelaunch/manual-e2e-readiness-2026-06-13.json \
  --json
```

## Field Capture Prep

Run this helper during the real HTTPS/domain field session. It refuses temporary tunnel, private, local, or reserved hosts; prepares packs and templates only; and does not replace human screenshots, launch readiness JSON, network evidence, or sign-off.

```bash
bash docs/prelaunch/manual-e2e-field-capture-2026-06-13.sh
```

## Formal Evidence Command

```bash
npm run prelaunch:manual-e2e-artifact-pack -- \
  --operator "Codex" \
  --url https://metal-ways-hunt.loca.lt \
  --browser "Chrome / MacBook Air" \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-2026-06-13 \
  --output-dir docs/prelaunch \
  --json

npm run prelaunch:manual-e2e-candidate-artifacts -- \
  --url https://metal-ways-hunt.loca.lt \
  --timeout-ms 60000 \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-2026-06-13 \
  --report docs/prelaunch/manual-e2e-candidate-artifacts-2026-06-13.json \
  --json

npm run prelaunch:manual-e2e-readiness-template -- \
  --operator "Codex" \
  --url https://metal-ways-hunt.loca.lt \
  --browser "Chrome / MacBook Air" \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-2026-06-13 \
  --json

npm run prelaunch:manual-e2e-review-board -- \
  --operator "Codex" \
  --url https://metal-ways-hunt.loca.lt \
  --browser "Chrome / MacBook Air" \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-2026-06-13 \
  --candidate-dir docs/prelaunch/manual-e2e-candidate-artifacts-2026-06-13 \
  --output-dir docs/prelaunch \
  --json

npm run prelaunch:manual-e2e-evidence -- \
  --operator "Codex" \
  --url https://metal-ways-hunt.loca.lt \
  --browser "Chrome / MacBook Air" \
  --operator-checklist docs/prelaunch/manual-e2e-operator-checklist-2026-06-13.md \
  --all-pass \
  --animation-reviewed \
  --rewards-reviewed \
  --feel-reviewed \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-2026-06-13 \
  --require-artifacts \
  --notes "artifacts: docs/prelaunch/manual-e2e-artifacts-2026-06-13/; launch readiness: manual-e2e-launch-readiness.json" \
  --report docs/prelaunch/manual-e2e-evidence-2026-06-13.json \
  --json
```

## Final Launch Gate Command

```bash
npm run launch:gate -- \
  --manual-e2e-evidence docs/prelaunch/manual-e2e-evidence-2026-06-13.json \
  --json
```

## Required Launch Readiness JSON

Create `docs/prelaunch/manual-e2e-artifacts-2026-06-13/manual-e2e-launch-readiness.json` after the human run. The values must match the final evidence command URL and browser/device exactly.

```json
{
  "ok": false,
  "template": true,
  "notLaunchEvidence": true,
  "replacesManualEvidence": false,
  "reviewer": "Codex",
  "url": "https://metal-ways-hunt.loca.lt",
  "browser": "Chrome / MacBook Air",
  "reviewedAt": null,
  "requiredManualRunMetadata": [
    "manualRunSessionId",
    "testedUrl",
    "browser",
    "deviceProfile",
    "appCommit",
    "accountPool",
    "startedAt",
    "completedAt",
    "allCasesFromSameRunConfirmed",
    "allArtifactsFromSameRunConfirmed"
  ],
  "manualRun": {
    "manualRunSessionId": "<stable id for this manual Happy Path run>",
    "testedUrl": "https://metal-ways-hunt.loca.lt",
    "browser": "Chrome / MacBook Air",
    "deviceProfile": "<MacBook Air 1440x800 or reviewed device>",
    "appCommit": "<git commit hash of reviewed build>",
    "accountPool": [
      "<QA account labels used in this run>"
    ],
    "startedAt": null,
    "completedAt": null,
    "allCasesFromSameRunConfirmed": false,
    "allArtifactsFromSameRunConfirmed": false
  },
  "instructions": [
    "Fill this file only after a human has run all 15 Happy Paths from docs/E2E_TEST_PLAN.md.",
    "Use one manualRun.manualRunSessionId for the whole Happy Path run and bind it to the tested URL, browser/device, app commit, QA accounts, and formal artifacts.",
    "Set ok=true only after every required formal artifact exists, every check is true, and every defect is false.",
    "This template is intentionally fail-closed and does not satisfy launch:gate."
  ],
  "checks": {
    "zodiacWildCaptureBlocked": false,
    "wildCaptureUsesUnifiedRules": false,
    "zeroGifRuntimeConfirmed": false,
    "webpSheetCssStepsConfirmed": false,
    "shopGachaMacBookAirFitConfirmed": false,
    "gachaUiQualityReviewed": false,
    "assetLinksRendered": false,
    "animationVisualQualityReviewed": false,
    "rewardQuotaMathReviewed": false
  },
  "defects": {
    "brokenImages": null,
    "oversizedShopOrGachaLayout": null,
    "gachaUiConfusing": null,
    "gifRuntimeDependency": null,
    "zodiacWildCaptureAllowed": null,
    "animationGhostingOrBlackLine": null,
    "rewardOrQuotaMismatch": null
  },
  "caseReviews": {
    "E2E-PP-HP-01": {
      "passed": false,
      "artifactReviewed": false,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": ""
    },
    "E2E-PP-HP-02": {
      "passed": false,
      "artifactReviewed": false,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": ""
    },
    "E2E-PP-HP-03": {
      "passed": false,
      "artifactReviewed": false,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": ""
    },
    "E2E-PP-HP-04": {
      "passed": false,
      "artifactReviewed": false,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": ""
    },
    "E2E-PP-HP-05": {
      "passed": false,
      "artifactReviewed": false,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": ""
    },
    "E2E-PP-HP-06": {
      "passed": false,
      "artifactReviewed": false,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": ""
    },
    "E2E-PP-HP-07": {
      "passed": false,
      "artifactReviewed": false,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": ""
    },
    "E2E-PP-HP-08": {
      "passed": false,
      "artifactReviewed": false,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": ""
    },
    "E2E-PP-HP-09": {
      "passed": false,
      "artifactReviewed": false,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": ""
    },
    "E2E-PP-HP-10": {
      "passed": false,
      "artifactReviewed": false,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": ""
    },
    "E2E-PP-HP-11": {
      "passed": false,
      "artifactReviewed": false,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": ""
    },
    "E2E-PP-HP-12": {
      "passed": false,
      "artifactReviewed": false,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": ""
    },
    "E2E-PP-HP-13": {
      "passed": false,
      "artifactReviewed": false,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": ""
    },
    "E2E-PP-HP-14": {
      "passed": false,
      "artifactReviewed": false,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": ""
    },
    "E2E-PP-HP-15": {
      "passed": false,
      "artifactReviewed": false,
      "artifactSha256": "<sha256 of the reviewed artifact>",
      "operatorNote": ""
    }
  }
}
```

