# Manual Happy Path Artifact Pack

Generated at: 2026-06-13T12:08:47.013Z
Status: READY-FOR-MANUAL-ARTIFACT-CAPTURE
Capture shell: docs/prelaunch/manual-e2e-artifact-capture-2026-06-13.sh
SHA256 binding helper: docs/prelaunch/manual-e2e-bind-readiness-2026-06-13.mjs
Artifact guide: docs/prelaunch/manual-e2e-artifacts-2026-06-13/manual-e2e-artifact-guide.md
Artifact directory: docs/prelaunch/manual-e2e-artifacts-2026-06-13
Manual run session manifest: docs/prelaunch/manual-e2e-artifacts-2026-06-13/manual-e2e-run-session.json

This pack is not launch evidence. It does not mark Happy Paths pass, does not
pass `manual-e2e-launch-readiness.json`, and does not replace human sign-off.

## Required Artifacts

- docs/prelaunch/manual-e2e-artifacts-2026-06-13/E2E-PP-HP-01.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-13/E2E-PP-HP-02.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-13/E2E-PP-HP-03.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-13/E2E-PP-HP-04.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-13/E2E-PP-HP-05.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-13/E2E-PP-HP-06.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-13/E2E-PP-HP-07.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-13/E2E-PP-HP-08.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-13/E2E-PP-HP-09.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-13/E2E-PP-HP-10.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-13/E2E-PP-HP-11.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-13/E2E-PP-HP-12.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-13/E2E-PP-HP-13.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-13/E2E-PP-HP-14.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-13/E2E-PP-HP-15.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-13/manual-e2e-launch-readiness.json
- docs/prelaunch/manual-e2e-artifacts-2026-06-13/manual-e2e-run-session.json

## Operator Command

```bash
bash docs/prelaunch/manual-e2e-artifact-capture-2026-06-13.sh
```

## SHA256 Binding Helper

Run this after the real human Happy Path artifacts are captured and reviewed.
It writes only the matching `caseReviews.E2E-PP-HP-xx.artifactSha256` values
and prefills missing `manualRun` fields from `manual-e2e-run-session.json`.
It preserves the fail-closed review flags; it does not mark `ok`, `passed`,
`artifactReviewed`, `checks`, `defects`, or same-run confirmations as passing.

```bash
node docs/prelaunch/manual-e2e-bind-readiness-2026-06-13.mjs
```

## Optional Browser Candidate Artifact Command

```bash
npm run prelaunch:manual-e2e-candidate-artifacts -- --url https://metal-ways-hunt.loca.lt --timeout-ms 60000 --artifact-dir docs/prelaunch/manual-e2e-artifacts-2026-06-13 --report docs/prelaunch/manual-e2e-candidate-artifacts-2026-06-13.json --json
```

## Final Evidence Command

```bash
npm run prelaunch:manual-e2e-evidence -- --operator "Codex" --url https://metal-ways-hunt.loca.lt --browser "Chrome / MacBook Air" --operator-checklist docs/prelaunch/manual-e2e-operator-checklist-2026-06-13.md --all-pass --animation-reviewed --rewards-reviewed --feel-reviewed --artifact-dir docs/prelaunch/manual-e2e-artifacts-2026-06-13 --require-artifacts --notes "artifacts: docs/prelaunch/manual-e2e-artifacts-2026-06-13/; launch readiness: manual-e2e-launch-readiness.json" --report docs/prelaunch/manual-e2e-evidence-2026-06-13.json --json
```
