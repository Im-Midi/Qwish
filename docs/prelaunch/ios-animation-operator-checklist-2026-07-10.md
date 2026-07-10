# iOS Native Animation Operator Checklist (2026-07-10)

> This checklist is operator guidance only. It is not launch evidence until the visual review files below exist and `npm run ios:animation-evidence` returns GO.

## Run Metadata

- Operator: NG
- Device / channel: Pending Xcode 26 iPhone and iPad simulators
- Renderer: SwiftUI Canvas
- Review directory: `docs/prelaunch/ios-animation-review-2026-07-10`
- Native project: `ios-native/QwishNative.xcodeproj`
- Animation source: `ios-native/Sources/QwishAnimation/QwishSpriteSheetAnimation.swift`
- Review manifest: `ios-native/Animation/QwishAnimationReviewManifest.json`

## Required Visual Reviews

Each review file may be `.png`, `.jpg`, `.jpeg`, `.mp4`, or `.mov`. Video is preferred for motion timing; still images are acceptable only when they clearly show the native animation state.
Evidence files must be real screenshots or videos with a valid file signature; empty files, text placeholders, images below 320x240, and duplicate files reused across reviews are rejected by `ios:animation-evidence`.
The review directory must also include `ios-animation-visual-quality.json` with structured operator confirmation that the native run has no oversized blur, black-line frame artifacts, retained ghosting, frame jitter, GIF fallback, or browser/web preview artifact. Its `fileReviews.<review>.sha256` values must match the actual movement / capture / battle / gacha media files, so the quality attestation is bound to the reviewed native artifacts.
The same attestation must include capture metadata for the native run: `nativeRunSessionId`, `device`, `renderer`, `reviewDir`, `appBuild`, `appCommit`, `screenScale`, `captureSource`, `startedAt`, `completedAt`, `sameNativeRunConfirmed: true`, and `reducedMotionFallbackReviewed: true`. This prevents mixing files from different simulator/device runs and keeps the reduced-motion native path launch-reviewed.
The native source and `ios-native/Animation/QwishAnimationReviewManifest.json` must keep the render quality contract: 2px frame padding, displayScale device-pixel snapping, nearest-neighbor interpolation, per-frame Canvas redraw, max sprite size 112pt, max scene scale 1.12, texture-bleed guard, and reduced-motion support.

| Review | File basename | Expected path | Review focus | Done |
| --- | --- | --- | --- | --- |
| Movement / idle | ios-animation-movement | docs/prelaunch/ios-animation-review-2026-07-10/ios-animation-movement.{png,jpg,jpeg,mp4,mov} | Show warehouse active-pet sprite-sheet playback, movement trajectory, frame clarity, snapped source rects, nearest-neighbor interpolation, and no GIF fallback. | [ ] |
| Capture effect | ios-animation-capture | docs/prelaunch/ios-animation-review-2026-07-10/ios-animation-capture.{png,jpg,jpeg,mp4,mov} | Show wild-page capture animation timing, hit/settle effect, and no browser/web preview artifact. | [ ] |
| PK battle effect | ios-animation-battle | docs/prelaunch/ios-animation-review-2026-07-10/ios-animation-battle.{png,jpg,jpeg,mp4,mov} | Show home-page PK battle impact/readability, effect layering, and stable frame alignment. | [ ] |
| Gacha reveal effect | ios-animation-gacha | docs/prelaunch/ios-animation-review-2026-07-10/ios-animation-gacha.{png,jpg,jpeg,mp4,mov} | Show native gacha-page reveal animation with visible controls and no oversized/blurred sprite frame. | [ ] |

## Launch Coverage Matrix

Each `ios-animation-visual-quality.json` field must be backed by matching native animation screenshots/videos, matching file sha256 values, and operator notes.

| Field | Type | Required artifact coverage | Evidence note |
| --- | --- | --- | --- |
| nativeRendererConfirmed | check | ios-animation-movement, ios-animation-capture, ios-animation-battle, ios-animation-gacha | All media must be captured from the native SwiftUI Canvas/SpriteKit/Metal renderer, not browser or WebView preview. |
| zeroGifRuntimeConfirmed | check | ios-animation-movement, ios-animation-capture, ios-animation-battle, ios-animation-gacha | Visible animation paths must use sprite sheet/texture atlas runtime with no GIF fallback. |
| spriteSheetTextureAtlasConfirmed | check | ios-animation-movement, ios-animation-capture, ios-animation-battle, ios-animation-gacha | Review media must show frame-stepped sprite sheet or texture atlas playback from native assets. |
| movementFrameClarityConfirmed | check | ios-animation-movement | Movement/idle review must show crisp frames, stable trajectory, and no blurry oversized warehouse sprite. |
| captureTimingReadable | check | ios-animation-capture | Capture review must show timing, hit/settle effect, and readable outcome state. |
| battleLayeringReadable | check | ios-animation-battle | PK battle review must show readable effect layering, impact timing, and aligned sprite frames. |
| gachaRevealReadable | check | ios-animation-gacha | Gacha reveal review must show result reveal clearly while primary controls stay visible. |
| controlsRemainVisible | check | ios-animation-capture, ios-animation-battle, ios-animation-gacha | Animation must not cover or push out key action controls and result text. |
| reviewFilesMatchNativeRun | check | ios-animation-movement, ios-animation-capture, ios-animation-battle, ios-animation-gacha | All four media files must come from the same native run/device/channel and declared renderer. |
| blurOrOverscaledSprite | defect | ios-animation-movement, ios-animation-gacha | Must remain false; sprite previews cannot be enlarged into blurry native frames. |
| blackLineArtifacts | defect | ios-animation-movement, ios-animation-battle, ios-animation-gacha | Must remain false; no black-line frame edge, eye line, or texture-bleed artifact may appear. |
| retainedGhosting | defect | ios-animation-capture, ios-animation-battle, ios-animation-gacha | Must remain false; previous frames/effect trails cannot remain as unwanted ghost layers. |
| frameJitter | defect | ios-animation-movement, ios-animation-battle | Must remain false; sprite frame positions must not jitter during movement or battle. |
| gifFallback | defect | ios-animation-movement, ios-animation-capture, ios-animation-battle, ios-animation-gacha | Must remain false; iOS bundle/runtime must not use GIF for pet or battle animation. |
| webPreviewArtifact | defect | ios-animation-movement, ios-animation-capture, ios-animation-battle, ios-animation-gacha | Must remain false; media cannot be captured from web preview or WebView wrapper. |

## Visual Quality Attestation

Create `docs/prelaunch/ios-animation-review-2026-07-10/ios-animation-visual-quality.json` after reviewing the four native screenshots/videos:

```json
{
  "ok": true,
  "reviewer": "<operator>",
  "device": "<iPhone simulator/device>",
  "renderer": "SwiftUI Canvas",
  "reviewedAt": "2026-07-10T00:48:59.443Z",
  "capture": {
    "nativeRunSessionId": "<stable id from this simulator/device recording run>",
    "device": "<iPhone simulator/device>",
    "renderer": "SwiftUI Canvas",
    "reviewDir": "docs/prelaunch/ios-animation-review-2026-07-10",
    "appBuild": "<bundle version/build>",
    "appCommit": "<git commit hash of reviewed native build>",
    "screenScale": 3,
    "captureSource": "<Xcode simulator | Xcode device | TestFlight device>",
    "startedAt": "2026-07-10T00:48:59.443Z",
    "completedAt": "2026-07-10T00:48:59.443Z",
    "sameNativeRunConfirmed": true,
    "reducedMotionFallbackReviewed": true
  },
  "reviewedFiles": {
    "movement": "ios-animation-movement",
    "capture": "ios-animation-capture",
    "battle": "ios-animation-battle",
    "gacha": "ios-animation-gacha"
  },
  "fileReviews": {
    "movement": {
      "reviewed": true,
      "sha256": "<sha256 of ios-animation-movement media>",
      "operatorNote": "Movement native animation media reviewed for frame clarity and trajectory."
    },
    "capture": {
      "reviewed": true,
      "sha256": "<sha256 of ios-animation-capture media>",
      "operatorNote": "Capture native animation media reviewed for timing and no retained ghosting."
    },
    "battle": {
      "reviewed": true,
      "sha256": "<sha256 of ios-animation-battle media>",
      "operatorNote": "Battle native animation media reviewed for readable layering and no black-line artifacts."
    },
    "gacha": {
      "reviewed": true,
      "sha256": "<sha256 of ios-animation-gacha media>",
      "operatorNote": "Gacha native animation media reviewed for reveal clarity and stable controls."
    }
  },
  "checks": {
    "nativeRendererConfirmed": true,
    "zeroGifRuntimeConfirmed": true,
    "spriteSheetTextureAtlasConfirmed": true,
    "movementFrameClarityConfirmed": true,
    "captureTimingReadable": true,
    "battleLayeringReadable": true,
    "gachaRevealReadable": true,
    "controlsRemainVisible": true,
    "reviewFilesMatchNativeRun": true
  },
  "defects": {
    "blurOrOverscaledSprite": false,
    "blackLineArtifacts": false,
    "retainedGhosting": false,
    "frameJitter": false,
    "gifFallback": false,
    "webPreviewArtifact": false
  }
}
```

## Operator Steps

- [ ] Open `ios-native/QwishNative.xcodeproj` in full Xcode and run the native app target.
- [ ] Confirm the animation renderer is native `SwiftUI Canvas`, `SpriteKit`, or `Metal`.
- [ ] Use `ios-native/Animation/QwishAnimationReviewManifest.json` as the source of truth for required review files and visual focus.
- [ ] Confirm playback uses sprite sheet / texture atlas assets and not GIF runtime files.
- [ ] Record movement / idle animation from the warehouse active-pet stage. Save `ios-animation-movement`.
- [ ] Record capture effect from the wild-page capture stage. Save `ios-animation-capture`.
- [ ] Record PK battle effect from the home-page PK stage. Save `ios-animation-battle`.
- [ ] Record gacha reveal effect from the gacha-page reveal stage. Save `ios-animation-gacha`.
- [ ] Check sprite previews for blur, oversized scaling, frame jitter, black-line artifacts, and retained ghosting.
- [ ] Record a stable `nativeRunSessionId`, device, renderer, review directory, app build, git commit, and capture start/end timestamps for this simulator/device capture session and use it for all four animation reviews.
- [ ] Confirm the reduced-motion native fallback was reviewed in the same build and does not leave stale frames or oversized sprites.
- [ ] Fill `ios-animation-visual-quality.json` only after confirming native renderer, zero GIF runtime, sprite-sheet / texture-atlas playback, readable controls, no browser/web preview artifact, and `fileReviews.<review>.sha256` matches each recorded media file.
- [ ] Run the evidence command below and confirm `ok: true` before marking checklist items 17, 18, and 19 complete.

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

## Gate Command

```bash
npm run ios:gate -- \
  --animation-evidence docs/prelaunch/ios-animation-evidence-2026-07-10.json \
  --json
```
