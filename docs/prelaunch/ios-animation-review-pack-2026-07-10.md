# iOS Native Animation Review Pack

Generated at: 2026-07-10T00:49:31.995Z
Status: BLOCKED-BEFORE-NATIVE-ANIMATION-RECORDING
Operator checklist: docs/prelaunch/ios-animation-operator-checklist-2026-07-10.md
Recording shell: docs/prelaunch/ios-animation-recording-2026-07-10.sh
Recording mode: prompted manual start/stop
Review directory: docs/prelaunch/ios-animation-review-2026-07-10
Capture session manifest: docs/prelaunch/ios-animation-review-2026-07-10/ios-animation-capture-session.json

This pack is not animation evidence. It creates a guide, a simulator recording helper, and fail-closed visual-quality JSON only; real native movement, capture, battle, and gacha screenshots/videos are still required.

## Xcode Probe

- Ready: no
- Developer directory: /Library/Developer/CommandLineTools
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

- docs/prelaunch/ios-animation-operator-checklist-2026-07-10.md — preserved existing file
- docs/prelaunch/ios-animation-review-2026-07-10/ios-animation-review-guide.md — written
- docs/prelaunch/ios-animation-review-2026-07-10/ios-animation-visual-quality.json — preserved existing file
- docs/prelaunch/ios-animation-recording-2026-07-10.sh — written
- docs/prelaunch/ios-animation-bind-quality-2026-07-10.mjs — written

## Required Native Media

- docs/prelaunch/ios-animation-review-2026-07-10/ios-animation-movement{.png,.jpg,.jpeg,.mp4,.mov}
- docs/prelaunch/ios-animation-review-2026-07-10/ios-animation-capture{.png,.jpg,.jpeg,.mp4,.mov}
- docs/prelaunch/ios-animation-review-2026-07-10/ios-animation-battle{.png,.jpg,.jpeg,.mp4,.mov}
- docs/prelaunch/ios-animation-review-2026-07-10/ios-animation-gacha{.png,.jpg,.jpeg,.mp4,.mov}
- docs/prelaunch/ios-animation-review-2026-07-10/ios-animation-capture-session.json

## Capture Session Manifest

The recording helper writes `ios-animation-capture-session.json` with the native animation run id, git commit, app build label, backend URL, simulator device/UDID, renderer, capture start/end timestamps, and captured media list. The SHA256 helper uses it to prefill `capture` metadata while keeping `sameNativeRunConfirmed`, `reducedMotionFallbackReviewed`, `ok`, `checks`, and `defects` fail-closed for human review.

## Visual Defect Rubric

Any listed blocking defect must keep the visual-quality JSON fail-closed.

| Review | Check | Required observation | Pass condition | Blocking defect flags |
|---|---|---|---|---|
| movement | spriteClarity | Review walking/path movement at normal speed and after route turns. | Sprite edges remain crisp with no overscaled blur, no eye-line artifacts, and no frame jitter. | blurOrOverscaledSprite, blackLineArtifacts, frameJitter, gifFallback, webPreviewArtifact |
| movement | nativePlayback | Confirm the recording comes from QwishNative.xcodeproj on simulator/device. | Playback uses the native sprite sheet renderer, not a browser preview or GIF fallback. | gifFallback, webPreviewArtifact |
| capture | throwAndResolve | Review the capture card throw, hit feedback, and success/fail resolve. | Timing is readable and previous motion paths do not remain as ghost layers. | retainedGhosting, frameJitter, gifFallback, webPreviewArtifact |
| capture | controlsVisibility | Check that capture controls, HP, and prompts stay visible during effects. | Effects do not hide or cover required native controls. | webPreviewArtifact |
| battle | impactLayering | Review attack, hit, damage, and PK effect layering. | Effects read clearly without black frame lines, retained ghosting, or jitter. | blackLineArtifacts, retainedGhosting, frameJitter, gifFallback, webPreviewArtifact |
| battle | spriteIntegrity | Pause during heavy effects and inspect creature eyes/edges. | No black-line frame artifact appears on eyes or sprite edges. | blackLineArtifacts, blurOrOverscaledSprite |
| gacha | revealClarity | Review card flip, summon reveal, rare glow, and final pet pose. | Reveal is readable, crisp, and does not leave old angle/layer residue. | blurOrOverscaledSprite, blackLineArtifacts, retainedGhosting, gifFallback, webPreviewArtifact |
| gacha | nativeUiFit | Check MacBook Air-sized layout equivalent and iPhone safe-area fit in native UI. | Animation stays inside native bounds and controls remain visible. | webPreviewArtifact |

## Operator Rule

- Record from the native Xcode app target, not a browser or WebView preview.
- Use video when timing matters; still images are acceptable only when the native animation state is clear.
- Confirm no blur or overscaled sprite, black-line frame artifact, retained ghosting, frame jitter, GIF fallback, or web preview artifact.
- Fill `ios-animation-visual-quality.json` only after the four real native media files exist, all files come from the same native run, the reduced-motion fallback has been reviewed, and each `fileReviews.<review>.sha256` matches the reviewed file.

## Recording Command

```bash
bash docs/prelaunch/ios-animation-recording-2026-07-10.sh
```

Set `QWISH_IOS_ANIMATION_AUTO_RECORD=1` and optionally `QWISH_IOS_ANIMATION_RECORD_DURATION=<seconds>` / `QWISH_IOS_ANIMATION_RECORD_WARMUP=<seconds>` when running the shell to override the generated mode. Auto-record only creates candidate MP4 files; the visual-quality JSON remains fail-closed until human review fills capture metadata, checks, defects, same-run confirmation, reduced-motion review, and per-file notes.

## SHA256 Binding Helper

Run this after recording or capturing the four real native media files. It writes only the matching `fileReviews.<review>.sha256` values and preserves the fail-closed review flags; it does not mark `ok`, `reviewed`, `checks`, or `defects` as passing.
Before writing, it rejects empty/text placeholder media, invalid PNG/JPEG/MP4/MOV signatures, images below 320x240, and duplicate media reused across reviews.

```bash
node docs/prelaunch/ios-animation-bind-quality-2026-07-10.mjs
```

## Evidence Command

```bash
npm run ios:animation-evidence -- \
  --operator "<operator>" \
  --device "<iPhone simulator/device>" \
  --renderer "SwiftUI Canvas" \
  --review-dir docs/prelaunch/ios-animation-review-2026-07-10 \
  --operator-checklist docs/prelaunch/ios-animation-operator-checklist-2026-07-10.md \
  --report docs/prelaunch/ios-animation-evidence-2026-07-10.json \
  --json
```

