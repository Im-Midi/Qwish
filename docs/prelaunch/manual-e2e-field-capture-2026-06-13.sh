#!/usr/bin/env bash
set -euo pipefail

OPERATOR='Codex'
URL='https://metal-ways-hunt.loca.lt'
BROWSER='Chrome / MacBook Air'
DATE_LABEL='2026-06-13'
DOMAIN='metal-ways-hunt.loca.lt'
ARTIFACT_DIR='docs/prelaunch/manual-e2e-artifacts-2026-06-13'
FINAL_EVIDENCE='docs/prelaunch/manual-e2e-evidence-2026-06-13.json'
CHECKLIST='docs/prelaunch/manual-e2e-operator-checklist-2026-06-13.md'

if [[ "$URL" != https://* ]]; then
  echo "[BLOCK] URL must be a real HTTPS endpoint: $URL" >&2
  exit 1
fi

if [[ "$URL" == *"example.com"* ]]; then
  echo "[BLOCK] Replace placeholder URL before field capture: $URL" >&2
  exit 1
fi

if [[ "$DOMAIN" =~ (\.loca\.lt|\.localtunnel\.me|\.ngrok-free\.app|\.ngrok\.io|\.trycloudflare\.com)$ ]]; then
  echo "[BLOCK] Temporary tunnel URLs are rehearsal-only; rerun this field capture coordinator on the final production domain: $DOMAIN" >&2
  exit 1
fi

if [[ "$DOMAIN" == "localhost" || "$DOMAIN" == *.localhost || "$DOMAIN" == *.local || "$DOMAIN" == *.lan || "$DOMAIN" == *.test || "$DOMAIN" == *.example || "$DOMAIN" == *.invalid ]]; then
  echo "[BLOCK] Private/local/reserved hosts are rehearsal-only; rerun this field capture coordinator on the final public production domain: $DOMAIN" >&2
  exit 1
fi

if [[ ! "$DOMAIN" =~ [.] && ! "$DOMAIN" =~ : ]]; then
  echo "[BLOCK] Single-label hosts are not public launch domains: $DOMAIN" >&2
  exit 1
fi

if [[ "$DOMAIN" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]]; then
  IFS=. read -r A B C D <<< "$DOMAIN"
  if (( A == 0 || A == 10 || A == 127 || A >= 224 || (A == 169 && B == 254) || (A == 172 && B >= 16 && B <= 31) || (A == 192 && B == 168) || (A == 100 && B >= 64 && B <= 127) || (A == 192 && B == 0) || (A == 198 && (B == 18 || B == 19 || B == 51)) || (A == 203 && B == 0 && C == 113) )); then
    echo "[BLOCK] Private/reserved IP hosts are rehearsal-only; use the final public production domain: $DOMAIN" >&2
    exit 1
  fi
fi

echo "[1/6] Preparing manual E2E fixtures"
npm run prelaunch:manual-e2e-fixtures -- \
  --db-file server/data/db.json \
  --apply \
  --report "docs/prelaunch/manual-e2e-fixtures-$DATE_LABEL.json" \
  --json

echo "[2/6] Probing manual E2E APIs"
npm run prelaunch:manual-e2e-api-readiness -- \
  --report "docs/prelaunch/manual-e2e-api-readiness-$DATE_LABEL.json" \
  --json

echo "[3/6] Capturing browser readiness preflight"
npm run prelaunch:manual-e2e-readiness -- \
  --url "$URL" \
  --browser "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --screenshot-dir "docs/prelaunch/manual-e2e-readiness-artifacts-$DATE_LABEL" \
  --report "docs/prelaunch/manual-e2e-readiness-$DATE_LABEL.json" \
  --json

echo "[4/6] Writing formal artifact capture pack"
npm run prelaunch:manual-e2e-artifact-pack -- \
  --operator "$OPERATOR" \
  --url "$URL" \
  --browser "$BROWSER" \
  --artifact-dir "$ARTIFACT_DIR" \
  --output-dir docs/prelaunch \
  --json

echo "[5/6] Writing fail-closed launch readiness template"
npm run prelaunch:manual-e2e-readiness-template -- \
  --operator "$OPERATOR" \
  --url "$URL" \
  --browser "$BROWSER" \
  --artifact-dir "$ARTIFACT_DIR" \
  --json

echo "[6/6] Preparing network cutover pack"
npm run prelaunch:network-cutover-pack -- \
  --operator "$OPERATOR" \
  --domain "$DOMAIN" \
  --firewall-evidence "5177 only listens on localhost; 443 open via Caddy/Nginx rule <id>" \
  --output-dir docs/prelaunch \
  --json

cat <<NEXT

Field capture prep is complete. This script is not launch evidence.

After the real human Happy Path run and production-domain network capture, run:

npm run prelaunch:network-evidence -- \
  --url "$URL" \
  --firewall-mode reverse-proxy \
  --firewall-evidence "5177 only listens on localhost; 443 open via Caddy/Nginx rule <id>" \
  --report "docs/prelaunch/network-evidence-$DATE_LABEL.json" \
  --json

node "docs/prelaunch/manual-e2e-bind-readiness-2026-06-13.mjs"

npm run prelaunch:manual-e2e-evidence -- \
  --operator "$OPERATOR" \
  --url "$URL" \
  --browser "$BROWSER" \
  --operator-checklist "$CHECKLIST" \
  --all-pass \
  --animation-reviewed \
  --rewards-reviewed \
  --feel-reviewed \
  --artifact-dir "$ARTIFACT_DIR" \
  --require-artifacts \
  --notes "artifacts: $ARTIFACT_DIR/; launch readiness: manual-e2e-launch-readiness.json" \
  --report "$FINAL_EVIDENCE" \
  --json

npm run launch:gate -- --json
NEXT
