# Manual Happy Path Artifact Pack

Generated at: 2026-06-05T17:06:07.671Z
Status: READY-FOR-MANUAL-ARTIFACT-CAPTURE
Capture shell: docs/prelaunch/manual-e2e-artifact-capture-2026-06-05.sh
Artifact guide: docs/prelaunch/manual-e2e-artifacts-2026-06-05/manual-e2e-artifact-guide.md
Artifact directory: docs/prelaunch/manual-e2e-artifacts-2026-06-05

This pack is not launch evidence. It does not mark Happy Paths pass, does not
pass `manual-e2e-launch-readiness.json`, and does not replace human sign-off.

## Required Artifacts

- docs/prelaunch/manual-e2e-artifacts-2026-06-05/E2E-PP-HP-01.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-05/E2E-PP-HP-02.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-05/E2E-PP-HP-03.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-05/E2E-PP-HP-04.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-05/E2E-PP-HP-05.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-05/E2E-PP-HP-06.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-05/E2E-PP-HP-07.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-05/E2E-PP-HP-08.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-05/E2E-PP-HP-09.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-05/E2E-PP-HP-10.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-05/E2E-PP-HP-11.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-05/E2E-PP-HP-12.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-05/E2E-PP-HP-13.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-05/E2E-PP-HP-14.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-05/E2E-PP-HP-15.png
- docs/prelaunch/manual-e2e-artifacts-2026-06-05/manual-e2e-launch-readiness.json

## Operator Command

```bash
bash docs/prelaunch/manual-e2e-artifact-capture-2026-06-05.sh
```

## SHA256 Binding Helper

Run this after the real human Happy Path artifacts are captured and reviewed,
then paste the hashes into `manual-e2e-launch-readiness.json` under the matching
`caseReviews.E2E-PP-HP-xx.artifactSha256` fields.

```bash
for f in \
  E2E-PP-HP-01.png \
  E2E-PP-HP-02.png \
  E2E-PP-HP-03.png \
  E2E-PP-HP-04.png \
  E2E-PP-HP-05.png \
  E2E-PP-HP-06.png \
  E2E-PP-HP-07.png \
  E2E-PP-HP-08.png \
  E2E-PP-HP-09.png \
  E2E-PP-HP-10.png \
  E2E-PP-HP-11.png \
  E2E-PP-HP-12.png \
  E2E-PP-HP-13.png \
  E2E-PP-HP-14.png \
  E2E-PP-HP-15.png
do
  shasum -a 256 "docs/prelaunch/manual-e2e-artifacts-2026-06-05/$f"
done
```

## Optional Browser Candidate Artifact Command

```bash
npm run prelaunch:manual-e2e-candidate-artifacts -- --url https://metal-ways-hunt.loca.lt --timeout-ms 60000 --artifact-dir docs/prelaunch/manual-e2e-artifacts-2026-06-05 --report docs/prelaunch/manual-e2e-candidate-artifacts-2026-06-05.json --json
```

## Final Evidence Command

```bash
npm run prelaunch:manual-e2e-evidence -- --operator "Codex" --url https://metal-ways-hunt.loca.lt --browser "Chrome headless / MacBook Air candidate" --operator-checklist docs/prelaunch/manual-e2e-operator-checklist-2026-06-05.md --all-pass --animation-reviewed --rewards-reviewed --feel-reviewed --artifact-dir docs/prelaunch/manual-e2e-artifacts-2026-06-05 --require-artifacts --notes "artifacts: docs/prelaunch/manual-e2e-artifacts-2026-06-05/; launch readiness: manual-e2e-launch-readiness.json" --report docs/prelaunch/manual-e2e-evidence-2026-06-05.json --json
```
