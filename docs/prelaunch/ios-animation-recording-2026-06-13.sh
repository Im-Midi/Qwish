#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
IOS_ROOT="$ROOT/ios-native"
OUTPUT_DIR="$ROOT/docs/prelaunch/ios-animation-review-2026-06-13"
SESSION_MANIFEST="$OUTPUT_DIR/ios-animation-capture-session.json"
DERIVED_DATA="$OUTPUT_DIR/DerivedData"
SCHEME="Qwish"
CONFIGURATION="Debug"
DEVICE_NAME="iPhone 15 Pro / Xcode native simulator"
BACKEND_URL="https://metal-ways-hunt.loca.lt"
AUTO_RECORD="${QWISH_IOS_ANIMATION_AUTO_RECORD:-0}"
RECORD_DURATION_SECONDS="${QWISH_IOS_ANIMATION_RECORD_DURATION:-8}"
RECORD_WARMUP_SECONDS="${QWISH_IOS_ANIMATION_RECORD_WARMUP:-3}"
BUNDLE_ID="com.qwish.petparadise"

if [[ "$BACKEND_URL" == *example* || "$BACKEND_URL" != https://* ]]; then
  echo "QWISH_API_BASE_URL must be a real HTTPS backend URL, got: $BACKEND_URL" >&2
  exit 2
fi

mkdir -p "$OUTPUT_DIR"
CAPTURE_STARTED_AT="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
GIT_COMMIT="$(git -C "$ROOT" rev-parse HEAD)"
CAPTURE_RUN_ID="animation-$(date -u +"%Y%m%dT%H%M%SZ")-${GIT_COMMIT:0:7}"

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
APP_VERSION="$(/usr/libexec/PlistBuddy -c "Print :CFBundleShortVersionString" "$APP_PATH/Info.plist" 2>/dev/null || true)"
APP_BUILD_NUMBER="$(/usr/libexec/PlistBuddy -c "Print :CFBundleVersion" "$APP_PATH/Info.plist" 2>/dev/null || true)"
if [[ -n "$APP_VERSION" && -n "$APP_BUILD_NUMBER" ]]; then
  APP_BUILD_LABEL="$APP_VERSION ($APP_BUILD_NUMBER)"
else
  APP_BUILD_LABEL="Debug simulator build"
fi

export SESSION_MANIFEST CAPTURE_RUN_ID CAPTURE_STARTED_AT GIT_COMMIT APP_BUILD_LABEL DEVICE_NAME BACKEND_URL SCHEME CONFIGURATION AUTO_RECORD RECORD_DURATION_SECONDS RECORD_WARMUP_SECONDS UDID APP_PATH OUTPUT_DIR
/usr/bin/python3 - <<'PY'
import json
import os
from pathlib import Path

manifest = {
    "ok": False,
    "notLaunchEvidence": True,
    "replacesAnimationEvidence": False,
    "captureRunId": os.environ["CAPTURE_RUN_ID"],
    "startedAt": os.environ["CAPTURE_STARTED_AT"],
    "completedAt": None,
    "gitCommit": os.environ["GIT_COMMIT"],
    "appBuild": os.environ["APP_BUILD_LABEL"],
    "backendUrl": os.environ["BACKEND_URL"],
    "device": os.environ["DEVICE_NAME"],
    "deviceUdid": os.environ["UDID"],
    "renderer": "SwiftUI Canvas",
    "captureSource": "Xcode native animation recording on " + os.environ["DEVICE_NAME"],
    "scheme": os.environ["SCHEME"],
    "configuration": os.environ["CONFIGURATION"],
    "autoRecord": os.environ["AUTO_RECORD"] == "1",
    "recordDurationSeconds": os.environ["RECORD_DURATION_SECONDS"],
    "recordWarmupSeconds": os.environ["RECORD_WARMUP_SECONDS"],
    "appPath": os.environ["APP_PATH"],
    "requiredReviews": ["movement","capture","battle","gacha"],
    "mediaCaptured": 0,
    "mediaFiles": [],
}
Path(os.environ["SESSION_MANIFEST"]).write_text(json.dumps(manifest, indent=2) + "\n")
PY

echo "[4/6] Installing and launching $BUNDLE_ID"
xcrun simctl install "$UDID" "$APP_PATH"
SIMCTL_CHILD_QWISH_API_BASE_URL="$BACKEND_URL" xcrun simctl launch --terminate-running-process "$UDID" "$BUNDLE_ID"
open -a Simulator
if [[ "$AUTO_RECORD" == "1" ]]; then
  echo "Auto-record mode is enabled; each target warms up $RECORD_WARMUP_SECONDS seconds and records $RECORD_DURATION_SECONDS seconds."
  echo "Human visual review is still required before ios:animation-evidence can pass."
else
  echo "Prompted recording mode is enabled; press Enter to start and stop each recording."
fi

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
  CAPTURE_TARGET=""
  case "$review" in
    "movement") CAPTURE_TARGET="warehouse" ;;
    "capture") CAPTURE_TARGET="wild" ;;
    "battle") CAPTURE_TARGET="home" ;;
    "gacha") CAPTURE_TARGET="gacha" ;;
  esac
  case "$review" in
    "movement") echo "Scene: Warehouse active pet movement stage"; echo "Focus: Show native sprite-sheet playback, movement trajectory, frame clarity, snapped source rects, nearest-neighbor interpolation, and no GIF fallback." ;;
    "capture") echo "Scene: Wild page capture animation stage"; echo "Focus: Show capture timing, seal impact, hit/settle effect, readable result state, and no browser/web preview artifact." ;;
    "battle") echo "Scene: Home page PK animation stage"; echo "Focus: Show battle impact readability, effect layering, stable frame alignment, and no black-line or blur artifact." ;;
    "gacha") echo "Scene: Native gacha page reveal stage"; echo "Focus: Show native gacha reveal animation, controls still visible, sprite scale not oversized, and no retained-ghosting artifact." ;;
  esac
  MEDIA="$OUTPUT_DIR/ios-animation-$review.mp4"
  echo ""
  echo "Launching native app with QWISH_CAPTURE_TARGET=$CAPTURE_TARGET"
  SIMCTL_CHILD_QWISH_API_BASE_URL="$BACKEND_URL" \
    SIMCTL_CHILD_QWISH_CAPTURE_TARGET="$CAPTURE_TARGET" \
    xcrun simctl launch --terminate-running-process "$UDID" "$BUNDLE_ID"
  if [[ "$AUTO_RECORD" == "1" ]]; then
    echo "Waiting $RECORD_WARMUP_SECONDS seconds before auto-recording $MEDIA"
    sleep "$RECORD_WARMUP_SECONDS"
  else
    echo "Navigate the native app to the review scene above and trigger the animation."
    echo "Press Enter to start recording $MEDIA"
    read -r _
  fi
  rm -f "$MEDIA"
  xcrun simctl io "$UDID" recordVideo "$MEDIA" &
  REC_PID=$!
  if [[ "$AUTO_RECORD" == "1" ]]; then
    echo "Recording for $RECORD_DURATION_SECONDS seconds. Candidate media still needs human review."
    sleep "$RECORD_DURATION_SECONDS"
  else
    echo "Recording. Exercise the animation clearly, then press Enter to stop."
    read -r _
  fi
  kill -INT "$REC_PID" || true
  wait "$REC_PID" || true
  if [[ ! -s "$MEDIA" ]]; then
    echo "Recording did not produce a non-empty file: $MEDIA" >&2
    exit 5
  fi
done

echo "[6/6] Next steps"
/usr/bin/python3 - <<'PY'
import json
import os
from pathlib import Path

manifest_path = Path(os.environ["SESSION_MANIFEST"])
manifest = json.loads(manifest_path.read_text())
manifest["completedAt"] = os.popen('date -u +"%Y-%m-%dT%H:%M:%SZ"').read().strip()
extensions = {".mp4", ".mov", ".png", ".jpg", ".jpeg"}
files = sorted(p.name for p in Path(os.environ["OUTPUT_DIR"]).iterdir() if p.name.startswith("ios-animation-") and p.suffix.lower() in extensions)
manifest["mediaCaptured"] = len(files)
manifest["mediaFiles"] = files
manifest_path.write_text(json.dumps(manifest, indent=2) + "\n")
PY
cat <<'EOF'
Bind SHA256 values into ios-animation-visual-quality.json after reviewing the four videos:

node docs/prelaunch/ios-animation-bind-quality-2026-06-13.mjs

Then fill capture.nativeRunSessionId, capture.device, capture.renderer,
capture.reviewDir, capture.appBuild, capture.appCommit, capture.screenScale,
capture.captureSource, capture.startedAt, capture.completedAt,
capture.sameNativeRunConfirmed=true, capture.reducedMotionFallbackReviewed=true,
reviewed=true, and operatorNote for each fileReviews entry, then run:

npm run ios:animation-evidence -- \
  --operator "<operator>" \
  --device "<iPhone simulator/device>" \
  --renderer "SwiftUI Canvas" \
  --review-dir docs/prelaunch/ios-animation-review-2026-06-13 \
  --operator-checklist docs/prelaunch/ios-animation-operator-checklist-2026-06-13.md \
  --report docs/prelaunch/ios-animation-evidence-2026-06-13.json \
  --json

This recording script is not launch evidence by itself.
EOF
