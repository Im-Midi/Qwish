#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
IOS_ROOT="$ROOT/ios-native"
OUTPUT_DIR="$ROOT/docs/prelaunch/ios-animation-review-2026-06-05"
DERIVED_DATA="$OUTPUT_DIR/DerivedData"
SCHEME="Qwish"
CONFIGURATION="Debug"
DEVICE_NAME="iPhone 15 Pro Simulator / iOS 18"
BACKEND_URL="https://metal-ways-hunt.loca.lt"
BUNDLE_ID="com.qwish.petparadise"

if [[ "$BACKEND_URL" == *example* || "$BACKEND_URL" != https://* ]]; then
  echo "QWISH_API_BASE_URL must be a real HTTPS backend URL, got: $BACKEND_URL" >&2
  exit 2
fi

mkdir -p "$OUTPUT_DIR"

echo "[1/6] Checking full Xcode"
xcode-select -p
xcodebuild -version
xcodebuild -list -project "$IOS_ROOT/QwishNative.xcodeproj"

echo "[2/6] Booting simulator: $DEVICE_NAME"
UDID="$(xcrun simctl list devices available --json | /usr/bin/python3 -c 'import json,sys; data=json.load(sys.stdin); name=sys.argv[1]; matches=[d for ds in data.get("devices",{}).values() for d in ds if d.get("isAvailable", True) and d.get("name")==name]; print(matches[0]["udid"] if matches else "")' "$DEVICE_NAME")"
if [[ -z "$UDID" ]]; then
  echo "No available simulator named $DEVICE_NAME" >&2
  exit 3
fi
xcrun simctl boot "$UDID" || true
xcrun simctl bootstatus "$UDID" -b

echo "[3/6] Building native SwiftUI app"
xcodebuild \
  -project "$IOS_ROOT/QwishNative.xcodeproj" \
  -scheme "$SCHEME" \
  -configuration "$CONFIGURATION" \
  -destination "platform=iOS Simulator,id=$UDID" \
  -derivedDataPath "$DERIVED_DATA" \
  QWISH_API_BASE_URL="$BACKEND_URL" \
  build

APP_PATH="$DERIVED_DATA/Build/Products/$CONFIGURATION-iphonesimulator/Qwish.app"
if [[ ! -d "$APP_PATH" ]]; then
  echo "Built app not found: $APP_PATH" >&2
  exit 4
fi

echo "[4/6] Installing and launching $BUNDLE_ID"
xcrun simctl install "$UDID" "$APP_PATH"
SIMCTL_CHILD_QWISH_API_BASE_URL="$BACKEND_URL" xcrun simctl launch --terminate-running-process "$UDID" "$BUNDLE_ID"
open -a Simulator

echo "[5/6] Record required native animation reviews"
REVIEWS=(
  "movement"
  "capture"
  "battle"
  "gacha"
)

cat <<'EOF'
Expected output files:
  ios-animation-movement.mp4
  ios-animation-capture.mp4
  ios-animation-battle.mp4
  ios-animation-gacha.mp4
EOF

for review in "${REVIEWS[@]}"; do
  case "$review" in
    "movement") echo "Scene: Warehouse active pet movement stage"; echo "Focus: Show native sprite-sheet playback, movement trajectory, frame clarity, snapped source rects, nearest-neighbor interpolation, and no GIF fallback." ;;
    "capture") echo "Scene: Wild page capture animation stage"; echo "Focus: Show capture timing, seal impact, hit/settle effect, readable result state, and no browser/web preview artifact." ;;
    "battle") echo "Scene: Home page PK animation stage"; echo "Focus: Show battle impact readability, effect layering, stable frame alignment, and no black-line or blur artifact." ;;
    "gacha") echo "Scene: Native gacha page reveal stage"; echo "Focus: Show native gacha reveal animation, controls still visible, sprite scale not oversized, and no retained-ghosting artifact." ;;
  esac
  MEDIA="$OUTPUT_DIR/ios-animation-$review.mp4"
  echo ""
  echo "Navigate the native app to the review scene above."
  echo "Press Enter to start recording $MEDIA"
  read -r _
  rm -f "$MEDIA"
  xcrun simctl io "$UDID" recordVideo "$MEDIA" &
  REC_PID=$!
  echo "Recording. Exercise the animation clearly, then press Enter to stop."
  read -r _
  kill -INT "$REC_PID" || true
  wait "$REC_PID" || true
  if [[ ! -s "$MEDIA" ]]; then
    echo "Recording did not produce a non-empty file: $MEDIA" >&2
    exit 5
  fi
done

echo "[6/6] Next steps"
cat <<'EOF'
Bind SHA256 values into ios-animation-visual-quality.json after reviewing the four videos:

for f in \
  ios-animation-movement.mp4 \
  ios-animation-capture.mp4 \
  ios-animation-battle.mp4 \
  ios-animation-gacha.mp4
do
  shasum -a 256 "docs/prelaunch/ios-animation-review-2026-06-05/$f"
done

Then fill reviewed=true and operatorNote for each fileReviews entry, then run:

npm run ios:animation-evidence -- \
  --operator "<operator>" \
  --device "<iPhone simulator/device>" \
  --renderer "SwiftUI Canvas" \
  --review-dir docs/prelaunch/ios-animation-review-2026-06-05 \
  --operator-checklist docs/prelaunch/ios-animation-operator-checklist-2026-06-05.md \
  --report docs/prelaunch/ios-animation-evidence-2026-06-05.json \
  --json

This recording script is not launch evidence by itself.
EOF
