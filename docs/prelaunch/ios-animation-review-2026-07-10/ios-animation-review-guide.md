# iOS Native Animation Review Guide

This guide is not launch evidence. It names the real native screenshots or
videos that must be recorded from `ios-native/QwishNative.xcodeproj` before
`npm run ios:animation-evidence` can pass.

## Run Metadata

- Operator: NG
- Device: Pending Xcode 26 iPhone simulator
- Renderer: SwiftUI Canvas
- Review directory: `docs/prelaunch/ios-animation-review-2026-07-10`
- Manifest: `ios-native/Animation/QwishAnimationReviewManifest.json`

## Required Native Media

Do not create placeholder media. Each file must be a real native screenshot or
video with valid signature; images below 320x240 and duplicate files reused
across reviews are rejected.
For simulator runs, `ios-animation-recording-2026-07-10.sh` can build,
install, launch, and record the four preferred MP4 files with `xcrun simctl io recordVideo`.

| Review | File basename | Preferred media | Native scene | Focus |
|---|---|---|---|---|
| Movement / idle | ios-animation-movement | mp4 | Warehouse active pet movement stage | Show native sprite-sheet playback, movement trajectory, frame clarity, snapped source rects, nearest-neighbor interpolation, and no GIF fallback. |
| Capture effect | ios-animation-capture | mp4 | Wild page capture animation stage | Show capture timing, seal impact, hit/settle effect, readable result state, and no browser/web preview artifact. |
| PK battle effect | ios-animation-battle | mp4 | Home page PK animation stage | Show battle impact readability, effect layering, stable frame alignment, and no black-line or blur artifact. |
| Gacha reveal effect | ios-animation-gacha | mp4 | Native gacha page reveal stage | Show native gacha reveal animation, controls still visible, sprite scale not oversized, and no retained-ghosting artifact. |

## Required Files

- `docs/prelaunch/ios-animation-review-2026-07-10/ios-animation-movement{.png,.jpg,.jpeg,.mp4,.mov}`
- `docs/prelaunch/ios-animation-review-2026-07-10/ios-animation-capture{.png,.jpg,.jpeg,.mp4,.mov}`
- `docs/prelaunch/ios-animation-review-2026-07-10/ios-animation-battle{.png,.jpg,.jpeg,.mp4,.mov}`
- `docs/prelaunch/ios-animation-review-2026-07-10/ios-animation-gacha{.png,.jpg,.jpeg,.mp4,.mov}`
- `docs/prelaunch/ios-animation-review-2026-07-10/ios-animation-visual-quality.json`

## Visual Defect Rubric

Any blocking defect below must keep `ios-animation-visual-quality.json` fail-closed.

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

## SHA256 Binding Helper

After the native media files are real and reviewed, bind each file to
`ios-animation-visual-quality.json`. The recording helper writes MP4 by
default; if you captured PNG/JPG/MOV instead, the binding helper will discover
the first matching media file for each required review. It only writes
`fileReviews.<review>.sha256`; it does not mark `ok`, `reviewed`,
`checks`, or `defects` as passing.
Before writing, it rejects empty/text placeholder media, invalid PNG/JPEG/MP4/MOV
signatures, images below 320x240, and duplicate media reused across reviews.

The visual quality JSON must also be completed with native capture metadata:
`nativeRunSessionId`, `device`, `renderer`, `reviewDir`,
`appBuild`, `appCommit`, `screenScale`, `captureSource`,
`startedAt`, `completedAt`, `sameNativeRunConfirmed: true`, and
`reducedMotionFallbackReviewed: true`.
Use one session id for all four media files from the same native run.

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

For a first-pass simulator capture, generate the pack with
`--auto-record --record-duration <seconds> --record-warmup <seconds>`, or set
`QWISH_IOS_ANIMATION_AUTO_RECORD=1` before running the generated shell. This
only writes candidate MP4 files faster; the visual-quality JSON stays
fail-closed until a human reviews every clip.
