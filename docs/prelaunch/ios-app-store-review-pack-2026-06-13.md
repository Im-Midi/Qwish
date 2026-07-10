# iOS App Store Review Pack (2026-06-13)

> This pack is operator guidance only. It prepares App Store submission evidence files but does not satisfy `ios:gate` until `npm run ios:app-store-evidence` returns `ok: true` with real screenshots, final public HTTPS backend, Review Notes, privacy labels, and filled submission readiness.

## Files

- Operator checklist: `docs/prelaunch/ios-app-store-operator-checklist-2026-06-13.md`
- Submission readiness: `docs/prelaunch/ios-app-store-review-2026-06-13/ios-app-store-submission-readiness.json`
- Submission session manifest: `docs/prelaunch/ios-app-store-review-2026-06-13/ios-app-store-submission-session.json`
- Screenshot helper: `docs/prelaunch/ios-app-store-screenshot-capture-2026-06-13.sh`
- Readiness SHA binder: `docs/prelaunch/ios-app-store-bind-readiness-2026-06-13.mjs`
- Screenshot directory: `docs/prelaunch/ios-app-store-screenshots-2026-06-13`

## Required Human Review

- Final public HTTPS reviewer backend must be the same URL in App Store Connect Review Notes and `submissionRun.backendUrl`.
- Five iPhone screenshots and five iPad screenshots must be visually reviewed from the submitted native build.
- `ios-app-store-submission-readiness.json` must bind every PNG SHA256 and include App Store Connect draft version, app build, git commit, timestamps, privacy label version, and human notes. The screenshot helper writes `ios-app-store-submission-session.json` so the binder can prefill run metadata without marking the submission as reviewed. The binder rejects empty files, text placeholders, invalid PNG signatures, iPhone screenshots that are not 1290x2796, iPad screenshots that are not 2064x2752, and duplicate screenshot content reused across iPhone/iPad slots before it writes SHA256 values.
- Temporary tunnels, placeholders, stale screenshots, mismatched backend URLs, or missing iPad screenshots keep the gate blocked.

## Commands

```bash
bash docs/prelaunch/ios-app-store-screenshot-capture-2026-06-13.sh
node docs/prelaunch/ios-app-store-bind-readiness-2026-06-13.mjs

npm run ios:app-store-evidence -- \
  --operator "Codex" \
  --backend-url "https://metal-ways-hunt.loca.lt" \
  --test-account "App Store reviewer account note pending final ASC entry" \
  --iap-notes "StoreKit sandbox products configured; TestFlight/sandbox evidence still required" \
  --submission-readiness docs/prelaunch/ios-app-store-review-2026-06-13/ios-app-store-submission-readiness.json \
  --screenshot-dir docs/prelaunch/ios-app-store-screenshots-2026-06-13 \
  --operator-checklist docs/prelaunch/ios-app-store-operator-checklist-2026-06-13.md \
  --report docs/prelaunch/ios-app-store-evidence-2026-06-13.json \
  --json

npm run ios:gate -- \
  --app-store-evidence docs/prelaunch/ios-app-store-evidence-2026-06-13.json \
  --json
```
