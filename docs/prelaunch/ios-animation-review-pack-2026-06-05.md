# iOS Native Animation Review Pack

Generated at: 2026-06-05T16:54:18.914Z
Status: BLOCKED-BEFORE-NATIVE-ANIMATION-RECORDING
Recording shell: docs/prelaunch/ios-animation-recording-2026-06-05.sh
Review directory: docs/prelaunch/ios-animation-review-2026-06-05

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

- docs/prelaunch/ios-animation-review-2026-06-05/ios-animation-review-guide.md — written
- docs/prelaunch/ios-animation-review-2026-06-05/ios-animation-visual-quality.json — written
- docs/prelaunch/ios-animation-recording-2026-06-05.sh — written

## Required Native Media

- docs/prelaunch/ios-animation-review-2026-06-05/ios-animation-movement{.png,.jpg,.jpeg,.mp4,.mov}
- docs/prelaunch/ios-animation-review-2026-06-05/ios-animation-capture{.png,.jpg,.jpeg,.mp4,.mov}
- docs/prelaunch/ios-animation-review-2026-06-05/ios-animation-battle{.png,.jpg,.jpeg,.mp4,.mov}
- docs/prelaunch/ios-animation-review-2026-06-05/ios-animation-gacha{.png,.jpg,.jpeg,.mp4,.mov}

## Operator Rule

- Record from the native Xcode app target, not a browser or WebView preview.
- Use video when timing matters; still images are acceptable only when the native animation state is clear.
- Confirm no blur or overscaled sprite, black-line frame artifact, retained ghosting, frame jitter, GIF fallback, or web preview artifact.
- Fill `ios-animation-visual-quality.json` only after the four real native media files exist and each `fileReviews.<review>.sha256` matches the reviewed file.

## Recording Command

```bash
bash docs/prelaunch/ios-animation-recording-2026-06-05.sh
```

## SHA256 Binding Helper

Run this after recording or capturing the four real native media files, then paste the hashes into the matching `fileReviews.<review>.sha256` fields in `ios-animation-visual-quality.json`. The generated recording helper writes MP4; replace extensions if you captured PNG/JPG/MOV instead.

```bash
for f in \
  ios-animation-movement.mp4 \
  ios-animation-capture.mp4 \
  ios-animation-battle.mp4 \
  ios-animation-gacha.mp4
do
  shasum -a 256 "docs/prelaunch/ios-animation-review-2026-06-05/$f"
done
```

## Evidence Command

```bash
npm run ios:animation-evidence -- \
  --operator "<operator>" \
  --device "<iPhone simulator/device>" \
  --renderer "SwiftUI Canvas" \
  --review-dir docs/prelaunch/ios-animation-review-2026-06-05 \
  --operator-checklist docs/prelaunch/ios-animation-operator-checklist-2026-06-05.md \
  --report docs/prelaunch/ios-animation-evidence-2026-06-05.json \
  --json
```

