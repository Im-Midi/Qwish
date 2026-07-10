# iOS Native UI Capture Pack

Generated at: 2026-06-05T17:15:01.613Z
Status: BLOCKED-BEFORE-NATIVE-UI-CAPTURE
Capture shell: docs/prelaunch/ios-native-ui-capture-2026-06-05.sh
Capture directory: docs/prelaunch/ios-native-ui-screenshots-2026-06-05
Launch readiness file: docs/prelaunch/ios-native-ui-screenshots-2026-06-05/ios-native-ui-launch-readiness.json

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
bash docs/prelaunch/ios-native-ui-capture-2026-06-05.sh
```

## Required Screenshots

- docs/prelaunch/ios-native-ui-screenshots-2026-06-05/ios-native-ui-login.png
- docs/prelaunch/ios-native-ui-screenshots-2026-06-05/ios-native-ui-home.png
- docs/prelaunch/ios-native-ui-screenshots-2026-06-05/ios-native-ui-warehouse.png
- docs/prelaunch/ios-native-ui-screenshots-2026-06-05/ios-native-ui-wild.png
- docs/prelaunch/ios-native-ui-screenshots-2026-06-05/ios-native-ui-gacha.png
- docs/prelaunch/ios-native-ui-screenshots-2026-06-05/ios-native-ui-gacha-single.png
- docs/prelaunch/ios-native-ui-screenshots-2026-06-05/ios-native-ui-gacha-ten.png
- docs/prelaunch/ios-native-ui-screenshots-2026-06-05/ios-native-ui-shop.png
- docs/prelaunch/ios-native-ui-screenshots-2026-06-05/ios-native-ui-shop-membership.png
- docs/prelaunch/ios-native-ui-screenshots-2026-06-05/ios-native-ui-shop-coins.png
- docs/prelaunch/ios-native-ui-screenshots-2026-06-05/ios-native-ui-shop-starshop.png
- docs/prelaunch/ios-native-ui-screenshots-2026-06-05/ios-native-ui-profile.png
- docs/prelaunch/ios-native-ui-screenshots-2026-06-05/ios-native-ui-launch-readiness.json

## SHA256 Binding Helper

Run this after the 12 native screenshots are real and reviewed, then paste the hashes into the matching `screenReviews.<screen>.screenshotSha256` fields in `ios-native-ui-launch-readiness.json`.

```bash
for f in \
  ios-native-ui-login.png \
  ios-native-ui-home.png \
  ios-native-ui-warehouse.png \
  ios-native-ui-wild.png \
  ios-native-ui-gacha.png \
  ios-native-ui-gacha-single.png \
  ios-native-ui-gacha-ten.png \
  ios-native-ui-shop.png \
  ios-native-ui-shop-membership.png \
  ios-native-ui-shop-coins.png \
  ios-native-ui-shop-starshop.png \
  ios-native-ui-profile.png
do
  shasum -a 256 "docs/prelaunch/ios-native-ui-screenshots-2026-06-05/$f"
done
```

## Final Evidence Command

```bash
npm run ios:native-ui-evidence -- \
  --operator "<operator>" \
  --device "<iPhone simulator/device>" \
  --base-url "<backend URL>" \
  --screenshots-dir docs/prelaunch/ios-native-ui-screenshots-2026-06-05 \
  --operator-checklist docs/prelaunch/ios-native-ui-operator-checklist-2026-06-05.md \
  --report docs/prelaunch/ios-native-ui-evidence-2026-06-05.json \
  --json
```

