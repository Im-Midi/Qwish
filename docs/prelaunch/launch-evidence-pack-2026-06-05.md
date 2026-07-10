# Qwish Launch Evidence Pack

Generated at: 2026-06-05T12:54:39.248Z
Status: NO-GO
Gate report: docs/prelaunch/launch-gate-2026-06-05.json
Evidence pack: docs/prelaunch/launch-evidence-pack-2026-06-05.md

Summary: 8/10 gates passed, 2 blockers.

## Gate Results

| Gate | Checklist | Status | Evidence | Summary |
|---|---:|---|---|---|
| production-env | 1, 2, 3, 4 | PASS | docs/prelaunch/production-env-evidence-2026-06-04.json | Production env evidence is present. |
| firewall-https | 5 | BLOCK | docs/prelaunch/network-evidence-2026-06-04.json | Firewall/HTTPS evidence is incomplete or rehearsal-only. |
| external-backup | 6 | PASS | docs/prelaunch/external-backup-evidence-2026-06-05.json | External backup latest pointers match the current rollback backup. |
| daily-backup-schedule | 7 | PASS | docs/prelaunch/daily-backup-schedule-evidence-2026-06-04.json | Daily backup schedule evidence is present. |
| prelaunch-backup-verify | 8, 27, 28 | PASS | ../../../pet-paradise-prelaunch-backups/latest-prelaunch-backup.json | Latest prelaunch backup verifies and restores in rehearsal. |
| test-status-recorded | 11 | PASS | docs/prelaunch/test-status-evidence-2026-06-05.json | Test status evidence records 404 passing npm tests. |
| automated-browser-smoke | 12, 13 | PASS | docs/prelaunch/browser-smoke-2026-06-04.json | Automated browser smoke passed. |
| manual-e2e-happy-path | 12 | BLOCK | - | Missing manual Happy Path evidence for docs/E2E_TEST_PLAN.md. |
| console-f12 | 13 | PASS | docs/prelaunch/console-evidence-2026-06-04.json | Manual/production F12 Console evidence is present. |
| browser-matrix | 14 | PASS | docs/prelaunch/browser-matrix-evidence-2026-06-05.json | Browser matrix evidence is present. |

## Missing Evidence

### firewall-https

Checklist: 5
Reason: Firewall/HTTPS evidence is incomplete or rehearsal-only.

Next command:

```bash
# Optional cutover pack: writes DNS/firewall/reverse-proxy checklist plus Caddy/Nginx templates.
npm run prelaunch:network-cutover-pack -- \
  --operator "NG" \
  --domain qwish.example.com \
  --firewall-evidence "5177 only listens on localhost; 443 open via Caddy/Nginx rule <id>" \
  --output-dir docs/prelaunch \
  --json

# Final evidence after the real production domain is live.
npm run prelaunch:network-evidence -- \
  --url https://qwish.example.com \
  --firewall-mode reverse-proxy \
  --firewall-evidence "5177 only listens on localhost; 443 open via Caddy/Nginx rule <id>" \
  --report docs/prelaunch/network-evidence-YYYY-MM-DD.json \
  --json
```

### manual-e2e-happy-path

Checklist: 12
Reason: Missing manual Happy Path evidence for docs/E2E_TEST_PLAN.md.
Expected file: docs/prelaunch/manual-e2e-evidence-YYYY-MM-DD.json

Next command:

```bash
# Optional run pack: bundles preflights, operator checklist, artifact paths, and the final evidence command.
npm run prelaunch:manual-e2e-run-pack -- \
  --operator "NG" \
  --url https://qwish.example.com \
  --browser "Chrome 126 / MacBook Air" \
  --output-dir docs/prelaunch \
  --json

# Optional fixture dry-run: validate QA accounts and Happy Path prerequisites before touching the DB.
npm run prelaunch:manual-e2e-fixtures -- \
  --db-file server/data/db.json \
  --report docs/prelaunch/manual-e2e-fixtures-YYYY-MM-DD.json \
  --json

# Apply only to the staging/prelaunch JSON DB after backup verification.
npm run prelaunch:manual-e2e-fixtures -- \
  --db-file server/data/db.json \
  --apply \
  --report docs/prelaunch/manual-e2e-fixtures-YYYY-MM-DD.json \
  --json

# Optional API preflight: probe high-risk Happy Path APIs against temp fixtures; still non-gating.
npm run prelaunch:manual-e2e-api-readiness -- \
  --report docs/prelaunch/manual-e2e-api-readiness-YYYY-MM-DD.json \
  --json

# Optional preflight: generate non-gating screenshots before the human Happy Path run.
npm run prelaunch:manual-e2e-readiness -- \
  --url https://qwish.example.com \
  --browser "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --screenshot-dir docs/prelaunch/manual-e2e-readiness-artifacts-YYYY-MM-DD \
  --report docs/prelaunch/manual-e2e-readiness-YYYY-MM-DD.json \
  --json

npm run prelaunch:manual-e2e-evidence -- \
  --operator-checklist docs/prelaunch/manual-e2e-operator-checklist-YYYY-MM-DD.md \
  --json

# Optional formal artifact capture pack: creates manual artifact directory, screencapture helper, and candidate artifact command.
npm run prelaunch:manual-e2e-artifact-pack -- \
  --operator "NG" \
  --url https://qwish.example.com \
  --browser "Chrome 126 / MacBook Air" \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD \
  --output-dir docs/prelaunch \
  --json

# Optional browser-CDP candidate artifacts: pre-fill E2E-PP-HP-01.png..15.png; still requires human readiness.
npm run prelaunch:manual-e2e-candidate-artifacts -- \
  --url https://qwish.example.com \
  --timeout-ms 60000 \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD \
  --report docs/prelaunch/manual-e2e-candidate-artifacts-YYYY-MM-DD.json \
  --json

# Optional candidate artifact validation: verify PNG signatures, dimensions, and duplicate hashes before human review.
npm run prelaunch:manual-e2e-candidate-validate -- \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD \
  --report docs/prelaunch/manual-e2e-candidate-artifacts-validation-YYYY-MM-DD.json \
  --json

npm run prelaunch:manual-e2e-evidence -- \
  --operator "NG" \
  --url https://qwish.example.com \
  --browser "Chrome 126 / MacBook Air" \
  --operator-checklist docs/prelaunch/manual-e2e-operator-checklist-YYYY-MM-DD.md \
  --all-pass \
  --animation-reviewed \
  --rewards-reviewed \
  --feel-reviewed \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD \
  --require-artifacts \
  --notes "artifacts: docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD/" \
  --report docs/prelaunch/manual-e2e-evidence-YYYY-MM-DD.json \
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

