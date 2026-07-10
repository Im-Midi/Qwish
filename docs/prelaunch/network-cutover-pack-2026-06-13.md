# Network & App Store Reviewer Cutover Pack

Generated at: 2026-06-13T08:47:14.661Z
Status: TEMPLATE-NEEDS-REAL-DOMAIN
Domain: qwish.example.com
Public URL: https://qwish.example.com/
Upstream: 127.0.0.1:5177

This pack does not satisfy launch:gate or ios:gate. Checklist #5 is complete only after the final production domain writes a passing network-evidence JSON. The iOS App Store reviewer backend is complete only after ios:app-store-evidence writes a passing JSON using the same final public HTTPS backend.
Domain classification: example-domain
App Store reviewer backend: https://qwish.example.com/

## Files

- JSON: docs/prelaunch/network-cutover-pack-2026-06-13.json
- Markdown: docs/prelaunch/network-cutover-pack-2026-06-13.md
- Caddy template: docs/prelaunch/network-cutover-caddy-2026-06-13.Caddyfile
- Nginx template: docs/prelaunch/network-cutover-nginx-2026-06-13.conf

## Cutover Checklist

- [ ] DNS resolves qwish.example.com to the production host before evidence collection.
- [ ] TLS certificate for qwish.example.com is trusted, hostname-valid, and not expired before evidence collection.
- [ ] Public entry uses https://qwish.example.com/ and is not a temporary tunnel.
- [ ] qwish.example.com is a real public DNS name, not localhost, a private IP, link-local host, .local/.lan/.test/.example, or an internal single-label hostname.
- [ ] 127.0.0.1:5177 is reachable only as intended by the reverse proxy/firewall policy.
- [ ] Port 443 is open to users; raw app port is not unintentionally exposed.
- [ ] Reverse proxy forwards Host and X-Forwarded-Proto=https so production secure cookies work.
- [ ] GET https://qwish.example.com/api/health returns HTTP 200 and JSON status ok.
- [ ] Run prelaunch:network-evidence and keep only a passing final-domain JSON for checklist #5.
- [ ] Run ios:app-store-evidence with the same final HTTPS backend before entering App Store Connect Review Notes.
- [ ] Confirm App Store Connect Review Notes, privacy URLs, terms URL, reviewer account, and IAP notes all match this final backend.

## Caddy Validation

```bash
caddy fmt --overwrite docs/prelaunch/network-cutover-caddy-2026-06-13.Caddyfile
caddy validate --config docs/prelaunch/network-cutover-caddy-2026-06-13.Caddyfile
```

## Nginx Validation

```bash
sudo cp docs/prelaunch/network-cutover-nginx-2026-06-13.conf /etc/nginx/sites-available/qwish.conf
sudo nginx -t
sudo systemctl reload nginx
```

## Final Network Evidence

```bash
npm run prelaunch:network-evidence -- \
  --url https://qwish.example.com/ \
  --firewall-mode reverse-proxy \
  --firewall-evidence "5177 only listens on localhost; 443 open via Caddy/Nginx rule <id>" \
  --report docs/prelaunch/network-evidence-2026-06-13.json \
  --json
```

## Final App Store Reviewer Backend Evidence

```bash
npm run ios:app-store-evidence -- \
  --operator "NG" \
  --backend-url https://qwish.example.com/ \
  --test-account "reviewer account stored in App Store Connect notes" \
  --iap-notes "StoreKit sandbox products configured and visible to reviewer" \
  --generate-screenshots \
  --screenshot-dir docs/prelaunch/ios-app-store-screenshots-2026-06-13 \
  --operator-checklist docs/prelaunch/ios-app-store-operator-checklist-2026-06-13.md \
  --report docs/prelaunch/ios-app-store-evidence-2026-06-13.json \
  --json
```

## Final Gate

```bash
npm run launch:gate -- \
  --latest /Users/ng/pet-paradise-prelaunch-backups/latest-prelaunch-backup.json \
  --network-evidence docs/prelaunch/network-evidence-2026-06-13.json \
  --report docs/prelaunch/launch-gate-2026-06-13.json \
  --json
```

## Final iOS Gate

```bash
npm run ios:gate -- \
  --native-ui-evidence docs/prelaunch/ios-native-ui-evidence-YYYY-MM-DD.json \
  --storekit-evidence docs/prelaunch/ios-storekit-evidence-YYYY-MM-DD.json \
  --animation-evidence docs/prelaunch/ios-animation-evidence-YYYY-MM-DD.json \
  --app-store-evidence docs/prelaunch/ios-app-store-evidence-2026-06-13.json \
  --report docs/prelaunch/ios-launch-gate-2026-06-13.json \
  --json
```

## Domain Warnings

- example domains are templates only; replace with the real production domain before launch
