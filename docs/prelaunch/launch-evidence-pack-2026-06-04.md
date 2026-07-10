# Qwish Launch Evidence Pack

Generated at: 2026-06-04T16:36:33.339Z
Status: NO-GO
Gate report: docs/prelaunch/launch-gate-2026-06-04.json
Evidence pack: docs/prelaunch/launch-evidence-pack-2026-06-04.md

Summary: 8/10 gates passed, 2 blockers.

## Gate Results

| Gate | Checklist | Status | Evidence | Summary |
|---|---:|---|---|---|
| production-env | 1, 2, 3, 4 | PASS | docs/prelaunch/production-env-evidence-2026-06-04.json | Production env evidence is present. |
| firewall-https | 5 | PASS | docs/prelaunch/network-evidence-2026-06-04.json | Firewall/HTTPS evidence is present. |
| external-backup | 6 | PASS | docs/prelaunch/external-backup-evidence-2026-06-04.json | External backup evidence satisfies checklist #6. |
| daily-backup-schedule | 7 | PASS | docs/prelaunch/daily-backup-schedule-evidence-2026-06-04.json | Daily backup schedule evidence is present. |
| prelaunch-backup-verify | 8, 27, 28 | PASS | ../../../pet-paradise-prelaunch-backups/latest-prelaunch-backup.json | Latest prelaunch backup verifies and restores in rehearsal. |
| test-status-recorded | 11 | PASS | docs/LAUNCH_CHECKLIST.md | Checklist records 335 passing tests. |
| automated-browser-smoke | 12, 13 | PASS | docs/prelaunch/browser-smoke-2026-06-04.json | Automated browser smoke passed. |
| manual-e2e-happy-path | 12 | BLOCK | - | Missing manual Happy Path evidence for docs/E2E_TEST_PLAN.md. |
| console-f12 | 13 | PASS | docs/prelaunch/console-evidence-2026-06-04.json | Manual/production F12 Console evidence is present. |
| browser-matrix | 14 | BLOCK | docs/prelaunch/browser-matrix-evidence-2026-06-04.json | Browser matrix evidence is incomplete. |

## Missing Evidence

### manual-e2e-happy-path

Checklist: 12
Reason: Missing manual Happy Path evidence for docs/E2E_TEST_PLAN.md.
Expected file: docs/prelaunch/manual-e2e-evidence-YYYY-MM-DD.json

Next command:

```bash
npm run prelaunch:manual-e2e-evidence -- \
  --operator "NG" \
  --url https://qwish.example.com \
  --browser "Chrome 126 / MacBook Air" \
  --all-pass \
  --animation-reviewed \
  --rewards-reviewed \
  --feel-reviewed \
  --report docs/prelaunch/manual-e2e-evidence-YYYY-MM-DD.json \
  --json
```

### browser-matrix

Checklist: 14
Reason: Browser matrix evidence is incomplete.

Next command:

```bash
npm run prelaunch:browser-matrix-evidence -- \
  --operator "NG" \
  --url https://qwish.example.com \
  --chrome "Chrome 126 / MacBook Air / pass: home, wild, gacha, shop" \
  --firefox "Firefox 127 / MacBook Air / pass: home, wild, gacha, shop" \
  --edge "Edge 126 / MacBook Air / pass: home, wild, gacha, shop" \
  --probe-installed \
  --require-installed \
  --report docs/prelaunch/browser-matrix-evidence-YYYY-MM-DD.json \
  --json
```

## Final Gate Command

```bash
npm run launch:gate -- \
  --latest ../../../pet-paradise-prelaunch-backups/latest-prelaunch-backup.json \
  --production-env-evidence docs/prelaunch/production-env-evidence-YYYY-MM-DD.json \
  --external-evidence docs/prelaunch/external-backup-evidence-YYYY-MM-DD.json \
  --browser-smoke-report docs/prelaunch/browser-smoke-2026-06-04.json \
  --daily-schedule-evidence docs/prelaunch/daily-backup-schedule-evidence-YYYY-MM-DD.json \
  --manual-e2e-evidence docs/prelaunch/manual-e2e-evidence-YYYY-MM-DD.json \
  --console-evidence docs/prelaunch/console-evidence-YYYY-MM-DD.json \
  --browser-matrix-evidence docs/prelaunch/browser-matrix-evidence-YYYY-MM-DD.json \
  --network-evidence docs/prelaunch/network-evidence-YYYY-MM-DD.json \
  --report docs/prelaunch/launch-gate-YYYY-MM-DD.json \
  --json
```

