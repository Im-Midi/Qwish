# iOS Native Animation Review Guide

This guide is not launch evidence. It names the real native screenshots or
videos that must be recorded from `ios-native/QwishNative.xcodeproj` before
`npm run ios:animation-evidence` can pass.

## Run Metadata

- Operator: Codex
- Device: iPhone 15 Pro Simulator / iOS 18
- Renderer: SwiftUI Canvas
- Review directory: `docs/prelaunch/ios-animation-review-2026-06-05`
- Manifest: `ios-native/Animation/QwishAnimationReviewManifest.json`

## Required Native Media

Do not create placeholder media. Each file must be a real native screenshot or
video with valid signature; images below 320x240 and duplicate files reused
across reviews are rejected.
For simulator runs, `ios-animation-recording-2026-06-05.sh` can build,
install, launch, and record the four preferred MP4 files with `xcrun simctl io recordVideo`.

| Review | File basename | Preferred media | Native scene | Focus |
|---|---|---|---|---|
| Movement / idle | ios-animation-movement | mp4 | Warehouse active pet movement stage | Show native sprite-sheet playback, movement trajectory, frame clarity, snapped source rects, nearest-neighbor interpolation, and no GIF fallback. |
| Capture effect | ios-animation-capture | mp4 | Wild page capture animation stage | Show capture timing, seal impact, hit/settle effect, readable result state, and no browser/web preview artifact. |
| PK battle effect | ios-animation-battle | mp4 | Home page PK animation stage | Show battle impact readability, effect layering, stable frame alignment, and no black-line or blur artifact. |
| Gacha reveal effect | ios-animation-gacha | mp4 | Native gacha page reveal stage | Show native gacha reveal animation, controls still visible, sprite scale not oversized, and no retained-ghosting artifact. |

## Required Files

- `docs/prelaunch/ios-animation-review-2026-06-05/ios-animation-movement{.png,.jpg,.jpeg,.mp4,.mov}`
- `docs/prelaunch/ios-animation-review-2026-06-05/ios-animation-capture{.png,.jpg,.jpeg,.mp4,.mov}`
- `docs/prelaunch/ios-animation-review-2026-06-05/ios-animation-battle{.png,.jpg,.jpeg,.mp4,.mov}`
- `docs/prelaunch/ios-animation-review-2026-06-05/ios-animation-gacha{.png,.jpg,.jpeg,.mp4,.mov}`
- `docs/prelaunch/ios-animation-review-2026-06-05/ios-animation-visual-quality.json`

## SHA256 Binding Helper

After the native media files are real and reviewed, bind each file to
`ios-animation-visual-quality.json`. The recording helper writes MP4 by
default; if you captured PNG/JPG/MOV instead, replace the extension in the
command before copying hashes into `fileReviews.<review>.sha256`.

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
