#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
ARTIFACT_DIR="$ROOT/docs/prelaunch/manual-e2e-artifacts-2026-06-13"
ARTIFACT_DIR_REL="docs/prelaunch/manual-e2e-artifacts-2026-06-13"
SESSION_MANIFEST="$ARTIFACT_DIR/manual-e2e-run-session.json"
URL="https://metal-ways-hunt.loca.lt"
BROWSER="Chrome / MacBook Air"
OPERATOR="Codex"

if [[ "$URL" == *example* || -z "$URL" ]]; then
  echo "Set a real staging/prelaunch URL before capturing formal artifacts, got: $URL" >&2
  exit 2
fi

mkdir -p "$ARTIFACT_DIR"
CAPTURE_STARTED_AT="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
GIT_COMMIT="$(git -C "$ROOT" rev-parse HEAD)"
MANUAL_RUN_SESSION_ID="manual-e2e-$(date -u +"%Y%m%dT%H%M%SZ")-${GIT_COMMIT:0:7}"

echo "[0/3] Manual Happy Path run metadata"
read -r -p "Reviewed device profile (for example MacBook Air 1440x800): " DEVICE_PROFILE
read -r -p "QA account labels used in this run, comma-separated: " ACCOUNT_POOL_RAW

write_session_manifest() {
  local completed_at="$1"
  local artifacts_json="$2"
  ROOT="$ROOT" ARTIFACT_DIR_REL="$ARTIFACT_DIR_REL" SESSION_MANIFEST="$SESSION_MANIFEST" URL="$URL" BROWSER="$BROWSER" OPERATOR="$OPERATOR" DEVICE_PROFILE="$DEVICE_PROFILE" ACCOUNT_POOL_RAW="$ACCOUNT_POOL_RAW" CAPTURE_STARTED_AT="$CAPTURE_STARTED_AT" CAPTURE_COMPLETED_AT="$completed_at" GIT_COMMIT="$GIT_COMMIT" MANUAL_RUN_SESSION_ID="$MANUAL_RUN_SESSION_ID" ARTIFACTS_JSON="$artifacts_json" node <<'NODE'
const fs = require('node:fs');

function splitList(value) {
  return String(value || '')
    .split(',')
    .map(item => item.trim())
    .filter(Boolean);
}

const manifest = {
  ok: false,
  notLaunchEvidence: true,
  replacesManualEvidence: false,
  replacesManualSignoff: false,
  manualRunSessionId: process.env.MANUAL_RUN_SESSION_ID,
  startedAt: process.env.CAPTURE_STARTED_AT,
  completedAt: process.env.CAPTURE_COMPLETED_AT || null,
  testedUrl: process.env.URL,
  browser: process.env.BROWSER,
  deviceProfile: process.env.DEVICE_PROFILE || null,
  appCommit: process.env.GIT_COMMIT,
  accountPool: splitList(process.env.ACCOUNT_POOL_RAW),
  operator: process.env.OPERATOR || null,
  artifactDir: process.env.ARTIFACT_DIR_REL,
  artifactsExpected: [
  "E2E-PP-HP-01.png",
  "E2E-PP-HP-02.png",
  "E2E-PP-HP-03.png",
  "E2E-PP-HP-04.png",
  "E2E-PP-HP-05.png",
  "E2E-PP-HP-06.png",
  "E2E-PP-HP-07.png",
  "E2E-PP-HP-08.png",
  "E2E-PP-HP-09.png",
  "E2E-PP-HP-10.png",
  "E2E-PP-HP-11.png",
  "E2E-PP-HP-12.png",
  "E2E-PP-HP-13.png",
  "E2E-PP-HP-14.png",
  "E2E-PP-HP-15.png"
],
  artifactsCaptured: JSON.parse(process.env.ARTIFACTS_JSON || '[]'),
};
fs.writeFileSync(process.env.SESSION_MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`wrote ${process.env.SESSION_MANIFEST}`);
NODE
}

write_session_manifest "" "[]"

echo "[1/3] Opening target URL"
open "$URL" || true

echo "[2/3] Capture one real screenshot per Happy Path"
CASES=(
  "E2E-PP-HP-01|新用户注册直接进首页（不绑定）|E2E-PP-HP-01"
  "E2E-PP-HP-02|onboardingPrimary 开新手球|E2E-PP-HP-02"
  "E2E-PP-HP-03|学习训练 10 题 → 升级|E2E-PP-HP-03"
  "E2E-PP-HP-04|答错题 → 错题本复习|E2E-PP-HP-04"
  "E2E-PP-HP-05|学习副本\"语文书院\"自动滚动 + 通关|E2E-PP-HP-05"
  "E2E-PP-HP-06|野外初心草地 → PK 赢 → 捕捉|E2E-PP-HP-06"
  "E2E-PP-HP-07|古代遗迹 → 寻找已进化 → 失败 → 剩余次数|E2E-PP-HP-07"
  "E2E-PP-HP-08|失败 3 次 → 三按钮全锁|E2E-PP-HP-08"
  "E2E-PP-HP-09|仓库切换 active → 学习用新 active|E2E-PP-HP-09"
  "E2E-PP-HP-10|sidebar 改用户名 + 重名 409|E2E-PP-HP-10"
  "E2E-PP-HP-11|图鉴 438 原创精灵 + 18 type 分组|E2E-PP-HP-11"
  "E2E-PP-HP-12|每日签到 + 连胜阶梯|E2E-PP-HP-12"
  "E2E-PP-HP-13|周末双倍 banner|E2E-PP-HP-13"
  "E2E-PP-HP-14|view 切换保持 PC 布局|E2E-PP-HP-14"
  "E2E-PP-HP-15|注销 → 重登 → state 恢复|E2E-PP-HP-15"
)

cat <<'EOF'
Use this helper only during the real human Happy Path run.
Each capture opens macOS interactive screencapture and writes the formal artifact name.
Do not reuse one image across cases. Do not capture placeholder or readiness screenshots.
This helper writes manual-e2e-run-session.json; the binding helper can prefill
manualRun metadata from it, but it will not mark human review as passing.

Expected output files:
  E2E-PP-HP-01.png
  E2E-PP-HP-02.png
  E2E-PP-HP-03.png
  E2E-PP-HP-04.png
  E2E-PP-HP-05.png
  E2E-PP-HP-06.png
  E2E-PP-HP-07.png
  E2E-PP-HP-08.png
  E2E-PP-HP-09.png
  E2E-PP-HP-10.png
  E2E-PP-HP-11.png
  E2E-PP-HP-12.png
  E2E-PP-HP-13.png
  E2E-PP-HP-14.png
  E2E-PP-HP-15.png
EOF

CAPTURED_ARTIFACTS=()
for entry in "${CASES[@]}"; do
  IFS='|' read -r id title basename <<< "$entry"
  target="$ARTIFACT_DIR/$basename.png"
  echo ""
  echo "$id $title"
  echo "Run the Happy Path steps manually. When the required state is visible, press Enter to capture $target"
  read -r _
  rm -f "$target"
  screencapture -i "$target"
  if [[ ! -s "$target" ]]; then
    echo "Capture missing or empty: $target" >&2
    exit 3
  fi
  CAPTURED_ARTIFACTS+=("$basename.png")
done

CAPTURE_COMPLETED_AT="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
ARTIFACTS_JSON="$(printf '%s
' "${CAPTURED_ARTIFACTS[@]}" | /usr/bin/python3 -c 'import json,sys; print(json.dumps([line.strip() for line in sys.stdin if line.strip()]))')"
write_session_manifest "$CAPTURE_COMPLETED_AT" "$ARTIFACTS_JSON"

echo "[3/3] Next steps"
cat <<'EOF'
Bind SHA256 values and manualRun metadata into manual-e2e-launch-readiness.json after reviewing the 15 screenshots:

node docs/prelaunch/manual-e2e-bind-readiness-2026-06-13.mjs

Then fill each caseReviews.E2E-PP-HP-xx with passed=true,
artifactReviewed=true, artifactSha256, and a concrete operatorNote. Then run:

npm run prelaunch:manual-e2e-evidence -- \
  --operator "<operator>" \
  --url "<staging/prelaunch URL>" \
  --browser "<browser/device>" \
  --operator-checklist docs/prelaunch/manual-e2e-operator-checklist-2026-06-13.md \
  --all-pass \
  --animation-reviewed \
  --rewards-reviewed \
  --feel-reviewed \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-2026-06-13 \
  --require-artifacts \
  --notes "artifacts: docs/prelaunch/manual-e2e-artifacts-2026-06-13/; launch readiness: manual-e2e-launch-readiness.json" \
  --report docs/prelaunch/manual-e2e-evidence-2026-06-13.json \
  --json

This capture helper is not launch evidence by itself.
EOF
