# Network Cutover Pack

Generated at: 2026-06-05T11:53:27.301Z
Status: TEMPLATE-NEEDS-REAL-DOMAIN
Domain: qwish.example.com
Public URL: https://qwish.example.com/
Upstream: 127.0.0.1:5177

This pack does not satisfy launch:gate. Checklist #5 is complete only after the final production domain writes a passing network-evidence JSON.

## Files

- JSON: docs/prelaunch/network-cutover-pack-2026-06-05.json
- Markdown: docs/prelaunch/network-cutover-pack-2026-06-05.md
- Caddy template: docs/prelaunch/network-cutover-caddy-2026-06-05.Caddyfile
- Nginx template: docs/prelaunch/network-cutover-nginx-2026-06-05.conf

## Cutover Checklist

- [ ] DNS resolves qwish.example.com to the production host before evidence collection.
- [ ] Public entry uses https://qwish.example.com/ and is not a temporary tunnel.
- [ ] 127.0.0.1:5177 is reachable only as intended by the reverse proxy/firewall policy.
- [ ] Port 443 is open to users; raw app port is not unintentionally exposed.
- [ ] Reverse proxy forwards Host and X-Forwarded-Proto=https so production secure cookies work.
- [ ] GET https://qwish.example.com/api/health returns HTTP 200 and JSON status ok.
- [ ] Run prelaunch:network-evidence and keep only a passing final-domain JSON for checklist #5.

## Caddy Validation

```bash
caddy fmt --overwrite docs/prelaunch/network-cutover-caddy-2026-06-05.Caddyfile
caddy validate --config docs/prelaunch/network-cutover-caddy-2026-06-05.Caddyfile
```

## Nginx Validation

```bash
sudo cp docs/prelaunch/network-cutover-nginx-2026-06-05.conf /etc/nginx/sites-available/qwish.conf
sudo nginx -t
sudo systemctl reload nginx
```

## Final Network Evidence

```bash
npm run prelaunch:network-evidence -- \
  --url https://qwish.example.com/ \
  --firewall-mode reverse-proxy \
  --firewall-evidence "5177 only listens on localhost; 443 open via Caddy/Nginx final production rule" \
  --report docs/prelaunch/network-evidence-2026-06-05.json \
  --json
```

## Final Gate

```bash
npm run launch:gate -- \
  --latest /Users/ng/pet-paradise-prelaunch-backups/latest-prelaunch-backup.json \
  --network-evidence docs/prelaunch/network-evidence-2026-06-05.json \
  --report docs/prelaunch/launch-gate-2026-06-05.json \
  --json
```

## Domain Warnings

- example domains are templates only; replace with the real production domain before launch
