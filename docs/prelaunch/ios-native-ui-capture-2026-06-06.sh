#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
IOS_ROOT="$ROOT/ios-native"
OUTPUT_DIR="$ROOT/docs/prelaunch/ios-native-ui-screenshots-2026-06-06"
DERIVED_DATA="$OUTPUT_DIR/DerivedData"
SCHEME="Qwish"
CONFIGURATION="Debug"
DEVICE_NAME="iPhone 15 Pro"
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
open -a Simulator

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
  echo "Confirm the native app is showing: $screen"
  echo "If the session is not authenticated yet, log in once, rerun this helper, and continue."
  echo "Review focus above must be visible. Press Enter to capture ios-native-ui-$screen.png"
  read -r _
  xcrun simctl io "$UDID" screenshot "$OUTPUT_DIR/ios-native-ui-$screen.png"
done

echo "[6/6] Next steps"
cat <<'EOF'
Bind SHA256 values into ios-native-ui-launch-readiness.json after reviewing the 12 screenshots:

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
  shasum -a 256 "docs/prelaunch/ios-native-ui-screenshots-2026-06-06/$f"
done

Then fill each screenReviews.<screen> with reviewed=true,
screenshotSha256, and a concrete operatorNote. Then run:

npm run ios:native-ui-evidence -- \
  --operator "<operator>" \
  --device "<iPhone simulator/device>" \
  --base-url "<backend URL>" \
  --screenshots-dir docs/prelaunch/ios-native-ui-screenshots-2026-06-06 \
  --operator-checklist docs/prelaunch/ios-native-ui-operator-checklist-2026-06-06.md \
  --report docs/prelaunch/ios-native-ui-evidence-2026-06-06.json \
  --json

This capture script is not launch evidence by itself.
EOF
