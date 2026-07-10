# Browser Matrix Operator Checklist (2026-06-05)

This checklist guides manual browser matrix evidence for launch checklist #14.
It is not launch evidence until `npm run prelaunch:browser-matrix-evidence`
writes JSON with `checklist.satisfiedByThisEvidence=true`.

## Run Metadata

- Operator: Codex
- URL: http://127.0.0.1:5304/
- Screenshot directory: `docs/prelaunch/browser-matrix-screenshots-2026-06-05`
- Evidence report: `/Users/ng/pet-paradise/pet-paradise/pet-paradise/docs/prelaunch/browser-matrix-evidence-2026-06-05.json`

## Required Browsers

| Browser | macOS app path | Required evidence string | Screenshot |
| --- | --- | --- | --- |
| Chrome | /Applications/Google Chrome.app | home, wild, gacha, shop pass note with browser version | docs/prelaunch/browser-matrix-screenshots-2026-06-05/chrome-home.png |
| Firefox | /Applications/Firefox.app | home, wild, gacha, shop pass note with browser version | docs/prelaunch/browser-matrix-screenshots-2026-06-05/firefox-home.png |
| Edge | /Applications/Microsoft Edge.app | home, wild, gacha, shop pass note with browser version | docs/prelaunch/browser-matrix-screenshots-2026-06-05/edge-home.png |

## Operator Steps

1. Open the target URL in Chrome, Firefox, and Edge.
2. In each browser, exercise home, wild capture, gacha, and shop.
3. Capture at least one clear PNG screenshot per browser in the screenshot directory. Empty files, text placeholders, invalid PNG signatures, and screenshots below 640x480 are rejected.
4. Record the browser version, device, tested flows, and pass/fail result in the evidence command.
5. If Edge cannot open, reinstall Edge or clear quarantine/codesign issues with user or system permission, then record the exact remediation in `--notes`.
6. Do not mark Edge pass without a real page screenshot or explicit human sign-off from the operator.
7. Run the evidence command below and keep the Web launch gate NO-GO unless all three browsers pass.

## Evidence Command

```bash
npm run prelaunch:browser-matrix-evidence -- \
  --operator "Codex" \
  --url http://127.0.0.1:5304/ \
  --chrome "Chrome VERSION / MacBook Air / pass: home, wild, gacha, shop; screenshot docs/prelaunch/browser-matrix-screenshots-2026-06-05/chrome-home.png" \
  --firefox "Firefox VERSION / MacBook Air / pass: home, wild, gacha, shop; screenshot docs/prelaunch/browser-matrix-screenshots-2026-06-05/firefox-home.png" \
  --edge "Edge VERSION / MacBook Air / pass: home, wild, gacha, shop; screenshot docs/prelaunch/browser-matrix-screenshots-2026-06-05/edge-home.png" \
  --screenshot-dir docs/prelaunch/browser-matrix-screenshots-2026-06-05 \
  --require-screenshots \
  --probe-installed \
  --require-installed \
  --operator-checklist /Users/ng/pet-paradise/pet-paradise/pet-paradise/docs/prelaunch/browser-matrix-operator-checklist-2026-06-05.md \
  --report /Users/ng/pet-paradise/pet-paradise/pet-paradise/docs/prelaunch/browser-matrix-evidence-2026-06-05.json \
  --json
```
