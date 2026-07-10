# iOS Native UI Capture Pack

Generated at: 2026-06-13T13:28:22.128Z
Status: BLOCKED-BEFORE-NATIVE-UI-CAPTURE
Capture shell: docs/prelaunch/ios-native-ui-capture-2026-06-13.sh
Capture mode: prompted manual confirmation
Capture directory: docs/prelaunch/ios-native-ui-screenshots-2026-06-13
Operator checklist: docs/prelaunch/ios-native-ui-operator-checklist-2026-06-13.md
Launch readiness file: docs/prelaunch/ios-native-ui-screenshots-2026-06-13/ios-native-ui-launch-readiness.json
Capture session manifest: docs/prelaunch/ios-native-ui-screenshots-2026-06-13/ios-native-ui-capture-session.json
SHA256 binding helper: docs/prelaunch/ios-native-ui-bind-readiness-2026-06-13.mjs

This pack does not satisfy `ios:gate`. It only prepares the exact native screenshot capture workflow for a full-Xcode machine.

## Xcode Probe

- Ready: no
- Developer directory: -
- Version: -
- Project schemes: -
- Matching simulator: no

## Probe Errors

- Xcode probe skipped; capture pack is not launch evidence

## Operator Command

```bash
bash docs/prelaunch/ios-native-ui-capture-2026-06-13.sh
```

Set `QWISH_IOS_AUTO_CAPTURE=1` and optionally `QWISH_IOS_CAPTURE_DELAY=<seconds>` when running the shell to override the generated mode. Auto-capture only writes PNGs faster; the readiness JSON remains fail-closed until human review fills checks, defects, same-run confirmations, and per-screen notes.

## Operator Checklist

- docs/prelaunch/ios-native-ui-operator-checklist-2026-06-13.md

## Required Screenshots

- docs/prelaunch/ios-native-ui-screenshots-2026-06-13/ios-native-ui-login.png
- docs/prelaunch/ios-native-ui-screenshots-2026-06-13/ios-native-ui-home.png
- docs/prelaunch/ios-native-ui-screenshots-2026-06-13/ios-native-ui-warehouse.png
- docs/prelaunch/ios-native-ui-screenshots-2026-06-13/ios-native-ui-wild.png
- docs/prelaunch/ios-native-ui-screenshots-2026-06-13/ios-native-ui-gacha.png
- docs/prelaunch/ios-native-ui-screenshots-2026-06-13/ios-native-ui-gacha-single.png
- docs/prelaunch/ios-native-ui-screenshots-2026-06-13/ios-native-ui-gacha-ten.png
- docs/prelaunch/ios-native-ui-screenshots-2026-06-13/ios-native-ui-shop.png
- docs/prelaunch/ios-native-ui-screenshots-2026-06-13/ios-native-ui-shop-membership.png
- docs/prelaunch/ios-native-ui-screenshots-2026-06-13/ios-native-ui-shop-coins.png
- docs/prelaunch/ios-native-ui-screenshots-2026-06-13/ios-native-ui-shop-starshop.png
- docs/prelaunch/ios-native-ui-screenshots-2026-06-13/ios-native-ui-profile.png
- docs/prelaunch/ios-native-ui-screenshots-2026-06-13/ios-native-ui-ipad-home.png
- docs/prelaunch/ios-native-ui-screenshots-2026-06-13/ios-native-ui-ipad-gacha.png
- docs/prelaunch/ios-native-ui-screenshots-2026-06-13/ios-native-ui-ipad-shop.png
- docs/prelaunch/ios-native-ui-screenshots-2026-06-13/ios-native-ui-launch-readiness.json
- docs/prelaunch/ios-native-ui-screenshots-2026-06-13/ios-native-ui-capture-session.json

## Capture Session Manifest

The shell helper writes `ios-native-ui-capture-session.json` with the native run id, git commit, app build label, backend URL, simulator devices/UDIDs, and capture start/end timestamps. The SHA256 helper uses it to prefill `nativeRun` metadata while keeping `sameNativeRunConfirmed`, `allScreenshotsFromSameRunConfirmed`, `ok`, `checks`, and `defects` fail-closed for human review.

## SHA256 Binding Helper

Run this after the 12 compact native screenshots and 3 iPad regular screenshots are real and reviewed. It refuses empty files, text placeholders, invalid PNG signatures, compact screenshots below 320x568, iPad regular screenshots below 768x1024, and duplicate screenshot content reused across screens before binding SHA256 values. It writes only `screenReviews.<screen>.screenshotSha256` and `ipadScreenReviews.<screen>.screenshotSha256` values, initializes/preserves `nativeRun` metadata, and preserves fail-closed `ok`, `checks`, `defects`, `reviewed`, same-run confirmations, and operator notes until the human review is complete.

```bash
node docs/prelaunch/ios-native-ui-bind-readiness-2026-06-13.mjs
```

## Final Evidence Command

```bash
npm run ios:native-ui-evidence -- \
  --operator "<operator>" \
  --device "<iPhone simulator/device>" \
  --base-url "<backend URL>" \
  --screenshots-dir docs/prelaunch/ios-native-ui-screenshots-2026-06-13 \
  --operator-checklist docs/prelaunch/ios-native-ui-operator-checklist-2026-06-13.md \
  --report docs/prelaunch/ios-native-ui-evidence-2026-06-13.json \
  --json
```

