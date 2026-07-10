import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

function safeProdEnv() {
  return {
    ...process.env,
    NODE_ENV: 'production',
    SESSION_SECRET: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    PET_PARADISE_ADMIN_PASSWORD: 'StrongAdmin_2026!',
    PET_PARADISE_ALLOW_FIRST_ADMIN: '0',
    PET_PARADISE_DISABLE_RATELIMIT: '0',
    PET_PARADISE_DISABLE_CSRF: '0',
    PET_PARADISE_DISABLE_MODE_GATING: '0',
    PET_PARADISE_DISABLE_STORE_LOCK: '0',
    PAYMENT_STUB_AUTO_PAID: 'false',
    KNOWLEDGE_LADDER_FORCE_OPEN: 'false',
    DATA_STORE: 'json',
  };
}

async function runLaunchGate(args, env = safeProdEnv()) {
  const child = spawn(process.execPath, ['scripts/launch-gate.mjs', ...args], {
    cwd: root,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', d => { stdout += d; });
  child.stderr.on('data', d => { stderr += d; });
  const code = await new Promise(resolve => child.once('exit', resolve));
  return { code, stdout, stderr };
}

test('launch gate is scriptable and reports no-go when required production evidence is missing', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const script = await readFile(path.join(root, 'scripts/launch-gate.mjs'), 'utf8');
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8').catch(() => '');
  assert.equal(pkg.scripts['launch:gate'], 'node scripts/launch-gate.mjs');
  assert.match(script, /collectProductionEnvErrors/);
  assert.match(script, /verifyPrelaunchBackup/);
  assert.match(script, /external-backup-evidence-/);
  assert.match(script, /inspectExternalLatest/);
  assert.match(script, /sourceBackupMatchesLatest/);
  assert.match(script, /manual-e2e-evidence-/);
  assert.match(script, /manual-e2e-diagnostics-/);
  assert.match(script, /summarizeManualE2eDiagnostics/);
  assert.match(script, /classifyLaunchPublicUrl\(payload\.url\)/);
  assert.match(script, /shop-gacha-layout-diagnostics-/);
  assert.match(script, /shopGachaLayoutDiagnosticsSummary/);
  assert.match(script, /browser-matrix-evidence-/);
  assert.match(script, /payload\.probes\?\.dns\?\.ok === true/);
  assert.match(script, /payload\.probes\?\.tls\?\.ok === true/);

  const help = await runLaunchGate(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /launch-gate\.mjs/);

  const result = await runLaunchGate([
    '--latest', '/definitely/missing/latest-prelaunch-backup.json',
    '--browser-smoke-report', 'docs/prelaunch/browser-smoke-2026-06-04.json',
    '--json',
  ]);
  assert.notEqual(result.code, 0);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.ok, false);
  assert.equal(payload.status, 'no-go');
  assert.ok(payload.summary.blockerIds.includes('prelaunch-backup-verify'));
  assert.ok(payload.summary.blockerIds.includes('firewall-https'));
  assert.ok(payload.summary.blockerIds.includes('external-backup'));
  assert.ok(payload.summary.blockerIds.includes('manual-e2e-happy-path'));
  assert.equal(payload.summary.blockerIds.includes('browser-matrix'), false);
  const manualE2eGate = payload.gates.find(g => g.id === 'manual-e2e-happy-path');
  assert.match(manualE2eGate.details.artifactManifest.file, /docs\/E2E_ARTIFACT_MANIFEST\.json$/);
  assert.equal(manualE2eGate.details.artifactManifest.ok, true);
  assert.equal(manualE2eGate.details.artifactManifest.requiredCases, 15);
  assert.ok(manualE2eGate.details.artifactManifest.requiredExtensions.includes('.png'));
  assert.equal(manualE2eGate.details.readinessPreflight.exists, true);
  assert.equal(manualE2eGate.details.readinessPreflight.readyForHumanRun, true);
  assert.equal(manualE2eGate.details.readinessPreflight.caseCount, 15);
  assert.equal(manualE2eGate.details.readinessPreflight.replacesManualEvidence, false);
  assert.match(manualE2eGate.details.readinessPreflight.file, /manual-e2e-readiness-2026-06-05\.json$/);
  assert.equal(manualE2eGate.details.shopGachaLayoutDiagnostics.exists, true);
  assert.equal(manualE2eGate.details.shopGachaLayoutDiagnostics.ok, true);
  assert.equal(manualE2eGate.details.shopGachaLayoutDiagnostics.replacesManualEvidence, false);
  assert.equal(manualE2eGate.details.shopGachaLayoutDiagnostics.runsPassed, 4);
  assert.equal(manualE2eGate.details.shopGachaLayoutDiagnostics.runsTotal, 4);
  assert.equal(manualE2eGate.details.shopGachaLayoutDiagnostics.overflowMax, 0);
  assert.equal(manualE2eGate.details.shopGachaLayoutDiagnostics.brokenImages, 0);
  assert.equal(manualE2eGate.details.shopGachaLayoutDiagnostics.consoleErrors, 0);
  assert.match(manualE2eGate.details.shopGachaLayoutDiagnostics.file, /shop-gacha-layout-diagnostics-2026-06-06\.json$/);
  assert.equal(manualE2eGate.details.manualE2eDiagnostics.available, true);
  assert.equal(manualE2eGate.details.manualE2eDiagnostics.ok, false);
  assert.equal(manualE2eGate.details.manualE2eDiagnostics.status, 'blocked');
  assert.equal(manualE2eGate.details.manualE2eDiagnostics.artifacts.valid, 0);
  assert.equal(manualE2eGate.details.manualE2eDiagnostics.artifacts.total, 15);
  assert.equal(manualE2eGate.details.manualE2eDiagnostics.readiness.ok, false);
  assert.equal(manualE2eGate.details.publicUrl.temporaryTunnel, true);
  assert.equal(manualE2eGate.details.publicUrl.productionReady, false);
  assert.match(manualE2eGate.details.errors.join('\n'), /temporary tunnel/);
  assert.equal(payload.gates.find(g => g.id === 'browser-matrix').ok, true);
  assert.equal(payload.gates.find(g => g.id === 'production-env').ok, true);
  const networkGate = payload.gates.find(g => g.id === 'firewall-https');
  assert.equal(networkGate.ok, false);
  assert.equal(networkGate.details.publicUrl.temporaryTunnel, true);
  assert.match(networkGate.details.errors.join('\n'), /temporary tunnel/);
  const externalBackupGate = payload.gates.find(g => g.id === 'external-backup');
  assert.equal(externalBackupGate.ok, false);
  assert.match(externalBackupGate.details.expectedLatest.error, /no such file|ENOENT/i);
  assert.equal(payload.gates.find(g => g.id === 'daily-backup-schedule').ok, true);

  assert.match(runbook, /launch:gate|GO\/NO-GO|no-go/i);
});

test('launch gate reclassifies legacy network evidence and refuses private launch URLs', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-launch-gate-private-network-'));
  const networkEvidence = path.join(dir, 'network-evidence-private.json');
  try {
    await writeFile(networkEvidence, `${JSON.stringify({
      ok: true,
      checklist: {
        items: [5],
        satisfiedByThisEvidence: true,
      },
      url: 'https://127.0.0.1',
      healthUrl: 'https://127.0.0.1/api/health',
      https: true,
      publicUrl: {
        hostname: '127.0.0.1',
        temporaryTunnel: false,
        productionReady: true,
      },
      healthcheck: true,
      firewall: {
        ok: true,
        port: 5177,
        mode: 'reverse-proxy',
        evidence: 'legacy private HTTPS proof should not pass final launch gate',
      },
      errors: [],
    }, null, 2)}\n`);

    const result = await runLaunchGate([
      '--latest', '/definitely/missing/latest-prelaunch-backup.json',
      '--network-evidence', networkEvidence,
      '--browser-smoke-report', 'docs/prelaunch/browser-smoke-2026-06-04.json',
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    const networkGate = payload.gates.find(g => g.id === 'firewall-https');
    assert.equal(networkGate.ok, false);
    assert.equal(networkGate.details.publicUrl.hostname, '127.0.0.1');
    assert.equal(networkGate.details.publicUrl.privateOrLocal, true);
    assert.equal(networkGate.details.publicUrl.classification, 'private-or-local');
    assert.equal(networkGate.details.publicUrl.productionReady, false);
    assert.equal(networkGate.details.dns, null);
    assert.equal(networkGate.details.tls, null);
    assert.match(networkGate.details.errors.join('\n'), /private\/local URLs/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('launch gate requires DNS and TLS probes for final public network evidence', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-launch-gate-public-network-'));
  const networkEvidence = path.join(dir, 'network-evidence-public-no-probes.json');
  try {
    await writeFile(networkEvidence, `${JSON.stringify({
      ok: true,
      checklist: {
        items: [5],
        satisfiedByThisEvidence: true,
      },
      url: 'https://qwish-prod.com',
      healthUrl: 'https://qwish-prod.com/api/health',
      https: true,
      publicUrl: {
        hostname: 'qwish-prod.com',
        temporaryTunnel: false,
        productionReady: true,
      },
      healthcheck: true,
      firewall: {
        ok: true,
        port: 5177,
        mode: 'reverse-proxy',
        evidence: 'legacy public HTTPS proof missing DNS and TLS probes',
      },
      errors: [],
    }, null, 2)}\n`);

    const result = await runLaunchGate([
      '--latest', '/definitely/missing/latest-prelaunch-backup.json',
      '--network-evidence', networkEvidence,
      '--browser-smoke-report', 'docs/prelaunch/browser-smoke-2026-06-04.json',
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    const networkGate = payload.gates.find(g => g.id === 'firewall-https');
    assert.equal(networkGate.ok, false);
    assert.equal(networkGate.details.publicUrl.hostname, 'qwish-prod.com');
    assert.equal(networkGate.details.publicUrl.classification, 'public-domain');
    assert.equal(networkGate.details.publicUrl.productionReady, true);
    assert.equal(networkGate.details.dns, null);
    assert.equal(networkGate.details.tls, null);
    assert.match(networkGate.details.errors.join('\n'), /DNS probe evidence is required/);
    assert.match(networkGate.details.errors.join('\n'), /TLS certificate evidence is required/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
