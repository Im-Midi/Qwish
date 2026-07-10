# iOS Native Animation Review Pack

Generated at: 2026-06-05T21:25:46.325Z
Status: BLOCKED-BEFORE-NATIVE-ANIMATION-RECORDING
Recording shell: docs/prelaunch/ios-animation-recording-2026-06-06.sh
Review directory: docs/prelaunch/ios-animation-review-2026-06-06

This pack is not animation evidence. It creates a guide, a simulator recording helper, and fail-closed visual-quality JSON only; real native movement, capture, battle, and gacha screenshots/videos are still required.

## Xcode Probe

- Ready: no
- Developer directory: -
- Version: -
- Project schemes: -
- Matching simulator: no

## Manifest

- Manifest: ios-native/Animation/QwishAnimationReviewManifest.json
- Renderer: SwiftUI Canvas
- Source: ios-native/Sources/QwishAnimation/QwishSpriteSheetAnimation.swift
- UI entry: ios-native/Sources/QwishUI/QwishNativeScreens.swift
- Requires sprite sheet: yes
- Requires zero GIF: yes

## Written Files

- docs/prelaunch/ios-animation-review-2026-06-06/ios-animation-review-guide.md — written
- docs/prelaunch/ios-animation-review-2026-06-06/ios-animation-visual-quality.json — written
- docs/prelaunch/ios-animation-recording-2026-06-06.sh — written
- docs/prelaunch/ios-animation-bind-quality-2026-06-06.mjs — written

## Required Native Media

- docs/prelaunch/ios-animation-review-2026-06-06/ios-animation-movement{.png,.jpg,.jpeg,.mp4,.mov}
- docs/prelaunch/ios-animation-review-2026-06-06/ios-animation-capture{.png,.jpg,.jpeg,.mp4,.mov}
- docs/prelaunch/ios-animation-review-2026-06-06/ios-animation-battle{.png,.jpg,.jpeg,.mp4,.mov}
- docs/prelaunch/ios-animation-review-2026-06-06/ios-animation-gacha{.png,.jpg,.jpeg,.mp4,.mov}

## Operator Rule

- Record from the native Xcode app target, not a browser or WebView preview.
- Use video when timing matters; still images are acceptable only when the native animation state is clear.
- Confirm no blur or overscaled sprite, black-line frame artifact, retained ghosting, frame jitter, GIF fallback, or web preview artifact.
- Fill `ios-animation-visual-quality.json` only after the four real native media files exist and each `fileReviews.<review>.sha256` matches the reviewed file.

## Recording Command

```bash
bash docs/prelaunch/ios-animation-recording-2026-06-06.sh
```

## SHA256 Binding Helper

Run this after recording or capturing the four real native media files. It writes only the matching `fileReviews.<review>.sha256` values and preserves the fail-closed review flags; it does not mark `ok`, `reviewed`, `checks`, or `defects` as passing.

```bash
node docs/prelaunch/ios-animation-bind-quality-2026-06-06.mjs
```

## Evidence Command

```bash
npm run ios:animation-evidence -- \
  --operator "<operator>" \
  --device "<iPhone simulator/device>" \
  --renderer "SwiftUI Canvas" \
  --review-dir docs/prelaunch/ios-animation-review-2026-06-06 \
  --operator-checklist docs/prelaunch/ios-animation-operator-checklist-2026-06-06.md \
  --report docs/prelaunch/ios-animation-evidence-2026-06-06.json \
  --json
```

