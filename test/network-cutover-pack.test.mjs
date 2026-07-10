import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

async function runPack(args) {
  const child = spawn(process.execPath, ['scripts/prepare-network-cutover-pack.mjs', ...args], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', d => { stdout += d; });
  child.stderr.on('data', d => { stderr += d; });
  const code = await new Promise(resolve => child.once('exit', resolve));
  return { code, stdout, stderr };
}

test('network cutover pack prepares final-domain proxy evidence without satisfying launch gate', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const checklist = await readFile(path.join(root, 'docs/LAUNCH_CHECKLIST.md'), 'utf8');
  const evidencePackScript = await readFile(path.join(root, 'scripts/prepare-launch-evidence-pack.mjs'), 'utf8');
  const queueScript = await readFile(path.join(root, 'scripts/prepare-launch-unblock-queue.mjs'), 'utf8');
  assert.equal(pkg.scripts['prelaunch:network-cutover-pack'], 'node scripts/prepare-network-cutover-pack.mjs');
  assert.match(runbook, /prelaunch:network-cutover-pack/);
  assert.match(checklist, /prelaunch:network-cutover-pack/);
  assert.match(evidencePackScript, /prelaunch:network-cutover-pack/);
  assert.match(evidencePackScript, /DNS\/TLS\/firewall/);
  assert.match(queueScript, /prelaunch:network-cutover-pack/);
  assert.match(queueScript, /DNS\/TLS\/firewall/);

  const help = await runPack(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /prepare-network-cutover-pack\.mjs/);
  assert.match(help.stdout, /does not satisfy\s+launch:gate/);
  assert.match(help.stdout, /App Store reviewer backend/);

  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-network-cutover-pack-'));
  try {
    const result = await runPack([
      '--operator', 'NG',
      '--domain', 'launch.qwish.app',
      '--upstream-host', '127.0.0.1',
      '--upstream-port', '5177',
      '--firewall-evidence', '5177 listens on localhost; 443 served by Caddy production rule',
      '--test-account', 'Reviewer account stored in App Store Connect notes',
      '--iap-notes', 'StoreKit sandbox products configured and visible to reviewer',
      '--output-dir', dir,
      '--date-label', '2026-06-05-test',
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, true);
    assert.equal(payload.status, 'ready-for-final-domain-evidence');
    assert.equal(payload.notLaunchEvidence, true);
    assert.equal(payload.requiresFinalNetworkEvidence, true);
    assert.equal(payload.requiresFinalAppStoreReviewerBackendEvidence, true);
    assert.equal(payload.checklist.satisfiedByThisEvidence, false);
    assert.deepEqual(payload.checklist.items, [5, 20, 21, 22, 23, 24, 25]);
    assert.equal(payload.domain.hostname, 'launch.qwish.app');
    assert.equal(payload.domain.url, 'https://launch.qwish.app/');
    assert.equal(payload.domain.healthUrl, 'https://launch.qwish.app/api/health');
    assert.equal(payload.domain.classification, 'public-domain');
    assert.equal(payload.domain.privateOrLocal, false);
    assert.equal(payload.domain.productionReadyCandidate, true);
    assert.match(payload.checks.join('\n'), /TLS certificate/);
    assert.equal(payload.appStoreReviewer.backendUrl, 'https://launch.qwish.app/');
    assert.equal(payload.appStoreReviewer.testAccountProvided, true);
    assert.equal(payload.appStoreReviewer.iapNotesProvided, true);
    assert.match(payload.appStoreReviewer.evidenceFile, /ios-app-store-evidence-2026-06-05-test\.json$/);
    assert.equal(payload.upstream.port, 5177);
    assert.match(payload.commands.finalEvidence.join('\n'), /prelaunch:network-evidence/);
    assert.match(payload.commands.finalEvidence.join('\n'), /--url https:\/\/launch\.qwish\.app\//);
    assert.match(payload.commands.appStoreReviewerEvidence.join('\n'), /ios:app-store-evidence/);
    assert.match(payload.commands.appStoreReviewerEvidence.join('\n'), /--backend-url https:\/\/launch\.qwish\.app\//);
    assert.match(payload.commands.appStoreReviewerEvidence.join('\n'), /ios-app-store-evidence-2026-06-05-test\.json/);
    assert.match(payload.commands.appStoreReviewerEvidence.join('\n'), /--submission-readiness/);
    assert.doesNotMatch(payload.commands.appStoreReviewerEvidence.join('\n'), /--generate-screenshots/);
    assert.match(payload.commands.launchGate.join('\n'), /launch:gate/);
    assert.match(payload.commands.iosGate.join('\n'), /ios:gate/);
    assert.match(payload.commands.iosGate.join('\n'), /ios-app-store-evidence-2026-06-05-test\.json/);
    assert.match(payload.files.caddyfile, /network-cutover-caddy-2026-06-05-test\.Caddyfile$/);
    assert.match(payload.files.nginx, /network-cutover-nginx-2026-06-05-test\.conf$/);

    const markdown = await readFile(path.join(dir, 'network-cutover-pack-2026-06-05-test.md'), 'utf8');
    assert.match(markdown, /Network & App Store Reviewer Cutover Pack/);
    assert.match(markdown, /does not satisfy launch:gate/);
    assert.match(markdown, /does not satisfy launch:gate or ios:gate/);
    assert.match(markdown, /Domain classification: public-domain/);
    assert.match(markdown, /Final Network Evidence/);
    assert.match(markdown, /Final App Store Reviewer Backend Evidence/);
    assert.match(markdown, /Final iOS Gate/);
    assert.match(markdown, /TLS certificate for launch\.qwish\.app is trusted/);
    assert.match(markdown, /GET https:\/\/launch\.qwish\.app\/api\/health/);
    const caddy = await readFile(path.join(dir, 'network-cutover-caddy-2026-06-05-test.Caddyfile'), 'utf8');
    assert.match(caddy, /launch\.qwish\.app/);
    assert.match(caddy, /reverse_proxy 127\.0\.0\.1:5177/);
    const nginx = await readFile(path.join(dir, 'network-cutover-nginx-2026-06-05-test.conf'), 'utf8');
    assert.match(nginx, /server_name launch\.qwish\.app/);
    assert.match(nginx, /proxy_set_header X-Forwarded-Proto https/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('network cutover pack keeps placeholder or tunnel domains as templates', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-network-cutover-template-'));
  try {
    const placeholder = await runPack([
      '--domain', 'qwish.example.com',
      '--output-dir', dir,
      '--date-label', 'placeholder',
      '--json',
    ]);
    assert.equal(placeholder.code, 0, placeholder.stderr);
    const placeholderPayload = JSON.parse(placeholder.stdout);
    assert.equal(placeholderPayload.status, 'template-needs-real-domain');
    assert.equal(placeholderPayload.domain.placeholder, true);
    assert.equal(placeholderPayload.domain.classification, 'example-domain');
    assert.equal(placeholderPayload.domain.productionReadyCandidate, false);
    assert.equal(placeholderPayload.checklist.satisfiedByThisEvidence, false);
    assert.equal(placeholderPayload.appStoreReviewer.testAccountProvided, false);
    assert.equal(placeholderPayload.appStoreReviewer.iapNotesProvided, false);
    assert.match(placeholderPayload.commands.appStoreReviewerEvidence.join('\n'), /<review test account stored in App Store Connect notes>/);

    const tunnel = await runPack([
      '--domain', 'https://demo.loca.lt',
      '--output-dir', dir,
      '--date-label', 'tunnel',
      '--json',
    ]);
    assert.equal(tunnel.code, 0, tunnel.stderr);
    const tunnelPayload = JSON.parse(tunnel.stdout);
    assert.equal(tunnelPayload.status, 'template-needs-real-domain');
    assert.equal(tunnelPayload.domain.temporaryTunnel, true);
    assert.equal(tunnelPayload.domain.classification, 'temporary-tunnel');
    assert.equal(tunnelPayload.domain.productionReadyCandidate, false);
    assert.match(tunnelPayload.domain.errors.join('\n'), /temporary tunnel/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('network cutover pack keeps private and local domains as rehearsal templates', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-network-cutover-private-'));
  try {
    const privateIp = await runPack([
      '--domain', 'https://192.168.1.10',
      '--output-dir', dir,
      '--date-label', 'private-ip',
      '--json',
    ]);
    assert.equal(privateIp.code, 0, privateIp.stderr);
    const privatePayload = JSON.parse(privateIp.stdout);
    assert.equal(privatePayload.status, 'template-needs-real-domain');
    assert.equal(privatePayload.domain.hostname, '192.168.1.10');
    assert.equal(privatePayload.domain.privateOrLocal, true);
    assert.equal(privatePayload.domain.classification, 'private-or-local');
    assert.equal(privatePayload.domain.productionReadyCandidate, false);
    assert.match(privatePayload.domain.errors.join('\n'), /private\/local/);

    const localName = await runPack([
      '--domain', 'qwish-office.local',
      '--output-dir', dir,
      '--date-label', 'local-name',
      '--json',
    ]);
    assert.equal(localName.code, 0, localName.stderr);
    const localPayload = JSON.parse(localName.stdout);
    assert.equal(localPayload.status, 'template-needs-real-domain');
    assert.equal(localPayload.domain.privateOrLocal, true);
    assert.equal(localPayload.domain.classification, 'private-or-local');
    assert.match(localPayload.checks.join('\n'), /not localhost, a private IP/);

    const markdown = await readFile(path.join(dir, 'network-cutover-pack-private-ip.md'), 'utf8');
    assert.match(markdown, /Domain classification: private-or-local/);
    assert.match(markdown, /private\/local domains cannot be used/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
