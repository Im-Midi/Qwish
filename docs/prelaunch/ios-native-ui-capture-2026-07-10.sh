#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
IOS_ROOT="$ROOT/ios-native"
OUTPUT_DIR="$ROOT/docs/prelaunch/ios-native-ui-screenshots-2026-07-10"
SESSION_MANIFEST="$OUTPUT_DIR/ios-native-ui-capture-session.json"
DERIVED_DATA="$OUTPUT_DIR/DerivedData"
SCHEME="Qwish"
CONFIGURATION="Debug"
DEVICE_NAME="iPhone simulator pending Xcode 26"
IPAD_DEVICE_NAME="iPad simulator pending Xcode 26"
BACKEND_URL="https://qwish.example.com"
AUTO_CAPTURE="${QWISH_IOS_AUTO_CAPTURE:-0}"
CAPTURE_DELAY_SECONDS="${QWISH_IOS_CAPTURE_DELAY:-4}"
BUNDLE_ID="com.qwish.petparadise"

if [[ "$BACKEND_URL" == *example* || "$BACKEND_URL" != https://* ]]; then
  echo "QWISH_API_BASE_URL must be a real HTTPS backend URL, got: $BACKEND_URL" >&2
  exit 2
fi

mkdir -p "$OUTPUT_DIR"
CAPTURE_STARTED_AT="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
GIT_COMMIT="$(git -C "$ROOT" rev-parse HEAD)"
CAPTURE_RUN_ID="native-ui-$(date -u +"%Y%m%dT%H%M%SZ")-${GIT_COMMIT:0:7}"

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

echo "[2b/6] Booting iPad simulator: $IPAD_DEVICE_NAME"
IPAD_UDID="$(xcrun simctl list devices available --json | /usr/bin/python3 -c 'import json,sys; data=json.load(sys.stdin); name=sys.argv[1]; matches=[d for ds in data.get("devices",{}).values() for d in ds if d.get("isAvailable", True) and d.get("name")==name]; print(matches[0]["udid"] if matches else "")' "$IPAD_DEVICE_NAME")"
if [[ -z "$IPAD_UDID" ]]; then
  echo "No available iPad simulator named $IPAD_DEVICE_NAME" >&2
  exit 3
fi
xcrun simctl boot "$IPAD_UDID" || true
xcrun simctl bootstatus "$IPAD_UDID" -b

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

export SESSION_MANIFEST CAPTURE_RUN_ID CAPTURE_STARTED_AT GIT_COMMIT APP_BUILD_LABEL DEVICE_NAME IPAD_DEVICE_NAME BACKEND_URL SCHEME CONFIGURATION AUTO_CAPTURE CAPTURE_DELAY_SECONDS UDID IPAD_UDID APP_PATH OUTPUT_DIR
/usr/bin/python3 - <<'PY'
import json
import os
from pathlib import Path

manifest = {
    "ok": False,
    "notLaunchEvidence": True,
    "replacesNativeUiEvidence": False,
    "captureRunId": os.environ["CAPTURE_RUN_ID"],
    "startedAt": os.environ["CAPTURE_STARTED_AT"],
    "completedAt": None,
    "gitCommit": os.environ["GIT_COMMIT"],
    "appBuild": os.environ["APP_BUILD_LABEL"],
    "backendUrl": os.environ["BACKEND_URL"],
    "device": os.environ["DEVICE_NAME"],
    "deviceUdid": os.environ["UDID"],
    "ipadDevice": os.environ["IPAD_DEVICE_NAME"],
    "ipadDeviceUdid": os.environ["IPAD_UDID"],
    "scheme": os.environ["SCHEME"],
    "configuration": os.environ["CONFIGURATION"],
    "autoCapture": os.environ["AUTO_CAPTURE"] == "1",
    "captureDelaySeconds": os.environ["CAPTURE_DELAY_SECONDS"],
    "appPath": os.environ["APP_PATH"],
    "requiredScreenshots": 15,
    "screenshotsCaptured": 0,
    "screenshotFiles": [],
}
Path(os.environ["SESSION_MANIFEST"]).write_text(json.dumps(manifest, indent=2) + "\n")
PY

echo "[4/6] Installing and launching $BUNDLE_ID"
xcrun simctl install "$UDID" "$APP_PATH"
xcrun simctl install "$IPAD_UDID" "$APP_PATH"
open -a Simulator
if [[ "$AUTO_CAPTURE" == "1" ]]; then
  echo "Auto-capture mode is enabled; each target waits $CAPTURE_DELAY_SECONDS seconds before screenshot."
  echo "Human review is still required before ios:native-ui-evidence can pass."
else
  echo "Prompted capture mode is enabled; press Enter after each screen is visually ready."
fi

echo "[5/6] Capture required screens"
SCREENS=(
  "login"
  "home"
  "warehouse"
  "wild"
  "gacha"
  "gacha-single"
  "gacha-ten"
  "shop"
  "shop-membership"
  "shop-coins"
  "shop-starshop"
  "profile"
)

cat <<'EOF'
Expected output files:
  ios-native-ui-login.png
  ios-native-ui-home.png
  ios-native-ui-warehouse.png
  ios-native-ui-wild.png
  ios-native-ui-gacha.png
  ios-native-ui-gacha-single.png
  ios-native-ui-gacha-ten.png
  ios-native-ui-shop.png
  ios-native-ui-shop-membership.png
  ios-native-ui-shop-coins.png
  ios-native-ui-shop-starshop.png
  ios-native-ui-profile.png
  ios-native-ui-ipad-home.png
  ios-native-ui-ipad-gacha.png
  ios-native-ui-ipad-shop.png
EOF

for screen in "${SCREENS[@]}"; do
  case "$screen" in
    "login") echo "login/register screen with native safe-area layout" ;;
    "home") echo "home dashboard with authenticated API-backed data" ;;
    "warehouse") echo "warehouse screen with sharp pet preview and no WebView chrome" ;;
    "wild") echo "wild capture screen showing non-zodiac wild rule context" ;;
    "gacha") echo "gacha screen with probability disclosure and segmented summon mode visible" ;;
    "gacha-single") echo "gacha screen with 单抽 selected, current cost, projected balance, and primary summon button visible" ;;
    "gacha-ten") echo "gacha screen with 十连 selected, discounted cost, projected balance, and primary summon button visible" ;;
    "shop") echo "shop screen with Apple IAP pricing, benefits, and minor payment limit visible" ;;
    "shop-membership") echo "shop screen with 会员 selected and V1/V2/V3 membership purchase rows visible" ;;
    "shop-coins") echo "shop screen with 金币道具 selected and coin pack / rename card Apple IAP rows visible" ;;
    "shop-starshop") echo "shop screen with 套装 selected and star shop set purchase rows visible" ;;
    "profile") echo "profile screen with logout and account deletion entry points" ;;
  esac
  echo ""
  echo "Launching native app with QWISH_CAPTURE_TARGET=$screen"
  SIMCTL_CHILD_QWISH_API_BASE_URL="$BACKEND_URL" \
    SIMCTL_CHILD_QWISH_CAPTURE_TARGET="$screen" \
    xcrun simctl launch --terminate-running-process "$UDID" "$BUNDLE_ID"
  if [[ "$AUTO_CAPTURE" == "1" ]]; then
    echo "Waiting $CAPTURE_DELAY_SECONDS seconds before auto-capturing ios-native-ui-$screen.png"
    sleep "$CAPTURE_DELAY_SECONDS"
  else
    echo "Confirm the native app is showing: $screen"
    echo "If the session is not authenticated yet, log in once, rerun this helper, and continue."
    echo "Review focus above must be visible. Press Enter to capture ios-native-ui-$screen.png"
    read -r _
  fi
  xcrun simctl io "$UDID" screenshot "$OUTPUT_DIR/ios-native-ui-$screen.png"
done

echo ""
echo "[5b/6] Capture required iPad regular screens"
IPAD_SCREENS=(
  "home"
  "gacha"
  "shop"
)

for screen in "${IPAD_SCREENS[@]}"; do
  case "$screen" in
    "home") echo "iPad regular home screen with NavigationSplitView sidebar visible, not a stretched iPhone TabView" ;;
    "gacha") echo "iPad regular gacha screen with sidebar, probability disclosure, and summon controls visible" ;;
    "shop") echo "iPad regular shop screen with sidebar, StoreKit disclosure, and category controls visible" ;;
  esac
  echo ""
  echo "Launching native iPad app with QWISH_CAPTURE_TARGET=$screen"
  SIMCTL_CHILD_QWISH_API_BASE_URL="$BACKEND_URL" \
    SIMCTL_CHILD_QWISH_CAPTURE_TARGET="$screen" \
    xcrun simctl launch --terminate-running-process "$IPAD_UDID" "$BUNDLE_ID"
  if [[ "$AUTO_CAPTURE" == "1" ]]; then
    echo "Waiting $CAPTURE_DELAY_SECONDS seconds before auto-capturing ios-native-ui-ipad-$screen.png"
    sleep "$CAPTURE_DELAY_SECONDS"
  else
    echo "Confirm the iPad regular layout is showing: $screen"
    echo "The sidebar must be visible; this must not be a phone-scaled bottom-tab layout."
    echo "Press Enter to capture ios-native-ui-ipad-$screen.png"
    read -r _
  fi
  xcrun simctl io "$IPAD_UDID" screenshot "$OUTPUT_DIR/ios-native-ui-ipad-$screen.png"
done

echo "[6/6] Next steps"
/usr/bin/python3 - <<'PY'
import json
import os
from pathlib import Path

manifest_path = Path(os.environ["SESSION_MANIFEST"])
manifest = json.loads(manifest_path.read_text())
manifest["completedAt"] = os.popen('date -u +"%Y-%m-%dT%H:%M:%SZ"').read().strip()
files = sorted(p.name for p in Path(os.environ["OUTPUT_DIR"]).glob("ios-native-ui-*.png"))
manifest["screenshotsCaptured"] = len(files)
manifest["screenshotFiles"] = files
manifest_path.write_text(json.dumps(manifest, indent=2) + "\n")
PY
cat <<'EOF'
Bind SHA256 values into ios-native-ui-launch-readiness.json after reviewing the 12 compact screenshots and 3 iPad regular screenshots:

node docs/prelaunch/ios-native-ui-bind-readiness-2026-07-10.mjs

Then fill nativeRun metadata for the same native screenshot run, and fill each
screenReviews.<screen> / ipadScreenReviews.<screen> with reviewed=true,
screenshotSha256, and a concrete operatorNote. Then run:

npm run ios:native-ui-evidence -- \
  --operator "<operator>" \
  --device "<iPhone simulator/device>" \
  --base-url "<backend URL>" \
  --screenshots-dir docs/prelaunch/ios-native-ui-screenshots-2026-07-10 \
  --operator-checklist docs/prelaunch/ios-native-ui-operator-checklist-2026-07-10.md \
  --report docs/prelaunch/ios-native-ui-evidence-2026-07-10.json \
  --json

This capture script is not launch evidence by itself.
EOF
