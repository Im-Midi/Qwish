#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

OPERATOR="Codex"
DEVICE="iPhone 15 Pro / iPad Pro Simulator"
BACKEND_URL="https://metal-ways-hunt.loca.lt"
BACKEND_HOST="metal-ways-hunt.loca.lt"
RENDERER="SwiftUI Canvas"
DATE_LABEL="2026-06-13"
NATIVE_UI_DIR="docs/prelaunch/ios-native-ui-screenshots-2026-06-13"
STOREKIT_DIR="docs/prelaunch/ios-storekit-review-2026-06-13"
ANIMATION_DIR="docs/prelaunch/ios-animation-review-2026-06-13"

if [[ "$BACKEND_URL" == *example* || "$BACKEND_URL" != https://* ]]; then
  echo "BACKEND_URL must be a real HTTPS backend URL, got: $BACKEND_URL" >&2
  exit 2
fi

if [[ "$BACKEND_HOST" =~ (\.loca\.lt|\.localtunnel\.me|\.ngrok-free\.app|\.ngrok\.io|\.trycloudflare\.com)$ ]]; then
  echo "[BLOCK] Temporary tunnel backends are rehearsal-only; rerun this iOS field capture coordinator on the final production backend domain: $BACKEND_HOST" >&2
  exit 2
fi

if [[ "$BACKEND_HOST" == "localhost" || "$BACKEND_HOST" == *.localhost || "$BACKEND_HOST" == *.local || "$BACKEND_HOST" == *.lan || "$BACKEND_HOST" == *.test || "$BACKEND_HOST" == *.example || "$BACKEND_HOST" == *.invalid ]]; then
  echo "[BLOCK] Private/local/reserved backend hosts are rehearsal-only; rerun this iOS field capture coordinator on the final public production backend domain: $BACKEND_HOST" >&2
  exit 2
fi

if [[ ! "$BACKEND_HOST" =~ [.] && ! "$BACKEND_HOST" =~ : ]]; then
  echo "[BLOCK] Single-label backend hosts are not public launch domains: $BACKEND_HOST" >&2
  exit 2
fi

if [[ "$BACKEND_HOST" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]]; then
  IFS=. read -r A B C D <<< "$BACKEND_HOST"
  if (( A == 0 || A == 10 || A == 127 || A >= 224 || (A == 169 && B == 254) || (A == 172 && B >= 16 && B <= 31) || (A == 192 && B == 168) || (A == 100 && B >= 64 && B <= 127) || (A == 192 && B == 0) || (A == 198 && (B == 18 || B == 19 || B == 51)) || (A == 203 && B == 0 && C == 113) )); then
    echo "[BLOCK] Private/reserved backend IP hosts are rehearsal-only; use the final public production backend domain: $BACKEND_HOST" >&2
    exit 2
  fi
fi

echo "[1/4] Preparing native UI capture pack"
npm run ios:native-ui-capture-pack -- \
  --operator "$OPERATOR" \
  --device "$DEVICE" \
  --backend-url "$BACKEND_URL" \
  --output-dir docs/prelaunch \
  --date-label "$DATE_LABEL" \
  --json

echo "[2/4] Preparing StoreKit sandbox review pack"
npm run ios:storekit-review-pack -- \
  --operator "$OPERATOR" \
  --device "$DEVICE" \
  --backend-url "$BACKEND_URL" \
  --review-dir "$STOREKIT_DIR" \
  --output-dir docs/prelaunch \
  --date-label "$DATE_LABEL" \
  --json

echo "[3/4] Preparing native animation review pack"
npm run ios:animation-review-pack -- \
  --operator "$OPERATOR" \
  --device "$DEVICE" \
  --backend-url "$BACKEND_URL" \
  --renderer "$RENDERER" \
  --review-dir "$ANIMATION_DIR" \
  --output-dir docs/prelaunch \
  --date-label "$DATE_LABEL" \
  --json

echo "[4/4] Writing iOS native review board"
npm run ios:native-review-board -- \
  --operator "$OPERATOR" \
  --device "$DEVICE" \
  --backend-url "$BACKEND_URL" \
  --renderer "$RENDERER" \
  --native-ui-dir "$NATIVE_UI_DIR" \
  --storekit-dir "$STOREKIT_DIR" \
  --animation-dir "$ANIMATION_DIR" \
  --output-dir docs/prelaunch \
  --date-label "$DATE_LABEL" \
  --json

cat <<EOF

Field capture prep is complete. This script is not launch evidence.

Now capture/fill the real artifacts:
  - $NATIVE_UI_DIR/*.png plus $NATIVE_UI_DIR/ios-native-ui-launch-readiness.json
  - $STOREKIT_DIR/ios-storekit-*.json or media plus $STOREKIT_DIR/ios-storekit-launch-readiness.json
  - $ANIMATION_DIR/ios-animation-{movement,capture,battle,gacha}.{png,jpg,jpeg,mp4,mov} plus $ANIMATION_DIR/ios-animation-visual-quality.json

Run evidence after the real native artifacts are complete:

npm run ios:native-ui-evidence -- \
  --operator "$OPERATOR" \
  --device "$DEVICE" \
  --base-url "$BACKEND_URL" \
  --screenshots-dir "$NATIVE_UI_DIR" \
  --operator-checklist "docs/prelaunch/ios-native-ui-operator-checklist-2026-06-13.md" \
  --report docs/prelaunch/ios-native-ui-evidence-$DATE_LABEL.json \
  --json

npm run ios:storekit-evidence -- \
  --operator "$OPERATOR" \
  --device "$DEVICE" \
  --backend-url "$BACKEND_URL" \
  --review-dir "$STOREKIT_DIR" \
  --operator-checklist "docs/prelaunch/ios-storekit-operator-checklist-2026-06-13.md" \
  --report docs/prelaunch/ios-storekit-evidence-$DATE_LABEL.json \
  --json

npm run ios:animation-evidence -- \
  --operator "$OPERATOR" \
  --device "$DEVICE" \
  --renderer "$RENDERER" \
  --review-dir "$ANIMATION_DIR" \
  --operator-checklist "docs/prelaunch/ios-animation-operator-checklist-2026-06-13.md" \
  --report docs/prelaunch/ios-animation-evidence-$DATE_LABEL.json \
  --json

npm run ios:gate -- \
  --native-ui-evidence docs/prelaunch/ios-native-ui-evidence-$DATE_LABEL.json \
  --storekit-evidence docs/prelaunch/ios-storekit-evidence-$DATE_LABEL.json \
  --animation-evidence docs/prelaunch/ios-animation-evidence-$DATE_LABEL.json \
  --app-store-evidence docs/prelaunch/ios-app-store-evidence-2026-06-13.json \
  --report docs/prelaunch/ios-launch-gate-$DATE_LABEL.json \
  --json
EOF
