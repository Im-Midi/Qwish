#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SCREENSHOT_DIR="$ROOT/docs/prelaunch/ios-app-store-screenshots-2026-07-10"
REVIEW_DIR="$ROOT/docs/prelaunch/ios-app-store-review-2026-07-10"
SESSION_MANIFEST="$REVIEW_DIR/ios-app-store-submission-session.json"
BACKEND_URL="https://qwish.example.com"
BUNDLE_ID="${BUNDLE_ID:-com.qwish.petparadise}"
IPHONE_UDID="${IPHONE_UDID:-}"
IPAD_UDID="${IPAD_UDID:-}"
CAPTURE_DELAY="${CAPTURE_DELAY:-2}"

if ! command -v xcrun >/dev/null 2>&1 || ! command -v xcodebuild >/dev/null 2>&1; then
  echo "Full Xcode 26+ is required for native App Store screenshots." >&2
  exit 2
fi

XCODE_MAJOR="$(xcodebuild -version | awk '/^Xcode / { split($2, v, "."); print v[1] }')"
if [[ -z "$XCODE_MAJOR" || "$XCODE_MAJOR" -lt 26 ]]; then
  echo "App Store uploads require Xcode 26 or later with the iOS 26 SDK." >&2
  exit 2
fi

if [[ -z "$IPHONE_UDID" || -z "$IPAD_UDID" ]]; then
  cat >&2 <<'EOF'
Set IPHONE_UDID and IPAD_UDID to booted Xcode simulators that produce accepted
App Store screenshot dimensions. Install the same Qwish build on both devices.
EOF
  exit 2
fi

mkdir -p "$SCREENSHOT_DIR" "$REVIEW_DIR"
CAPTURE_STARTED_AT="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
GIT_COMMIT="$(git -C "$ROOT" rev-parse HEAD)"
SUBMISSION_RUN_SESSION_ID="appstore-$(date -u +"%Y%m%dT%H%M%SZ")-${GIT_COMMIT:0:7}"
PRIVACY_LABELS_VERSION="$(node -e "const fs=require('fs'); const p='$ROOT/docs/IOS_APP_PRIVACY_LABELS.json'; const j=JSON.parse(fs.readFileSync(p,'utf8')); console.log(j.version ?? 1)")"

echo "[1/3] Capturing native App Store screenshot PNGs into $SCREENSHOT_DIR"

CAPTURE_TARGETS=(home warehouse wild gacha shop)
for offset in "${!CAPTURE_TARGETS[@]}"; do
  index=$((offset + 1))
  target="${CAPTURE_TARGETS[$offset]}"

  echo "Capturing iPhone target: $target"
  SIMCTL_CHILD_QWISH_CAPTURE_TARGET="$target" \
    xcrun simctl launch --terminate-running-process "$IPHONE_UDID" "$BUNDLE_ID" >/dev/null
  sleep "$CAPTURE_DELAY"
  xcrun simctl io "$IPHONE_UDID" screenshot "$SCREENSHOT_DIR/qwish-screenshot-$index.png"

  echo "Capturing iPad target: $target"
  SIMCTL_CHILD_QWISH_CAPTURE_TARGET="$target" \
    xcrun simctl launch --terminate-running-process "$IPAD_UDID" "$BUNDLE_ID" >/dev/null
  sleep "$CAPTURE_DELAY"
  xcrun simctl io "$IPAD_UDID" screenshot "$SCREENSHOT_DIR/qwish-ipad-screenshot-$index.png"
done

echo ""
read -r -p "Submitted native app bundle version/build: " APP_BUILD
read -r -p "App Store Connect Review Notes version/draft id: " REVIEW_NOTES_VERSION
read -r -p "App Store Connect draft/account note label: " APP_STORE_CONNECT_DRAFT

CAPTURE_COMPLETED_AT="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
export ROOT SCREENSHOT_DIR REVIEW_DIR SESSION_MANIFEST BACKEND_URL CAPTURE_STARTED_AT CAPTURE_COMPLETED_AT GIT_COMMIT SUBMISSION_RUN_SESSION_ID PRIVACY_LABELS_VERSION APP_BUILD REVIEW_NOTES_VERSION APP_STORE_CONNECT_DRAFT
node <<'NODE'
const fs = require('node:fs');
const path = require('node:path');

const root = process.env.ROOT;
const screenshotDir = process.env.SCREENSHOT_DIR;
const screenshotDirRel = path.relative(root, screenshotDir).split(path.sep).join('/');
const reviewDir = process.env.REVIEW_DIR;
const reviewDirRel = path.relative(root, reviewDir).split(path.sep).join('/');
const files = [];
for (let index = 1; index <= 5; index += 1) {
  files.push(`qwish-screenshot-${index}.png`);
  files.push(`qwish-ipad-screenshot-${index}.png`);
}
const manifest = {
  ok: false,
  notLaunchEvidence: true,
  replacesAppStoreEvidence: false,
  submissionRunSessionId: process.env.SUBMISSION_RUN_SESSION_ID,
  startedAt: process.env.CAPTURE_STARTED_AT,
  completedAt: process.env.CAPTURE_COMPLETED_AT,
  backendUrl: process.env.BACKEND_URL,
  appBuild: process.env.APP_BUILD || null,
  appCommit: process.env.GIT_COMMIT,
  screenshotSet: screenshotDirRel,
  privacyLabelsVersion: Number(process.env.PRIVACY_LABELS_VERSION || 1),
  reviewNotesVersion: process.env.REVIEW_NOTES_VERSION || null,
  appStoreConnectDraft: process.env.APP_STORE_CONNECT_DRAFT || null,
  reviewDir: reviewDirRel,
  screenshotFiles: files,
};
fs.writeFileSync(process.env.SESSION_MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`wrote ${process.env.SESSION_MANIFEST}`);
NODE

echo "[2/3] Screenshot SHA256 values"
shasum -a 256 "$SCREENSHOT_DIR"/qwish-screenshot-*.png "$SCREENSHOT_DIR"/qwish-ipad-screenshot-*.png

cat <<'EOF'
[3/3] Next steps
- Open and visually review every native simulator PNG. Replace screenshots that
  contain test overlays, private student data, loading states, or errors.
- Run ios-app-store-bind-readiness-YYYY-MM-DD.mjs to copy SHA256 values into
  ios-app-store-submission-readiness.json and prefill submissionRun metadata
  from ios-app-store-submission-session.json.
- Fill reviewed=true, operatorNote, App Store Connect draft metadata, final
  backend URL, confirmations, privacy labels, and timestamps by hand.
- Then run ios:app-store-evidence. The helper does not replace human review.
EOF
