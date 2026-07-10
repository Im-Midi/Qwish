import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

async function runScript(args) {
  const child = spawn(process.execPath, ['scripts/collect-network-evidence.mjs', ...args], {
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

async function startHealthServer() {
  const server = http.createServer((req, res) => {
    if (req.url === '/api/health') {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ status: 'ok', dataStore: 'json' }));
      return;
    }
    res.statusCode = 404;
    res.end('not found');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  return {
    base: `http://127.0.0.1:${port}`,
    close: () => new Promise(resolve => server.close(resolve)),
  };
}

test('network evidence is scriptable and refuses healthy HTTP as launch-ready', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const checklist = await readFile(path.join(root, 'docs/LAUNCH_CHECKLIST.md'), 'utf8');
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const launchGate = await readFile(path.join(root, 'scripts/launch-gate.mjs'), 'utf8');
  assert.equal(pkg.scripts['prelaunch:network-evidence'], 'node scripts/collect-network-evidence.mjs');
  assert.match(checklist, /prelaunch:network-evidence/);
  assert.match(runbook, /prelaunch:network-evidence/);
  assert.match(launchGate, /payload\.firewall\?\.ok === true/);
  assert.match(launchGate, /payload\.probes\?\.dns\?\.ok === true/);
  assert.match(launchGate, /payload\.probes\?\.tls\?\.ok === true/);
  assert.match(launchGate, /temporaryTunnel/);
  assert.match(launchGate, /privateOrLocal/);
  const script = await readFile(path.join(root, 'scripts/collect-network-evidence.mjs'), 'utf8');
  assert.match(script, /probeDns/);
  assert.match(script, /probeTls/);
  assert.match(script, /tls\.connect/);

  const help = await runScript(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /collect-network-evidence\.mjs/);

  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-network-evidence-'));
  const report = path.join(tempDir, 'network-evidence.json');
  const server = await startHealthServer();
  try {
    const result = await runScript([
      '--url', server.base,
      '--firewall-mode', 'reverse-proxy',
      '--firewall-evidence', 'local test records 5177 behind reverse proxy',
      '--report', report,
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.https, false);
    assert.equal(payload.publicUrl.privateOrLocal, true);
    assert.equal(payload.publicUrl.classification, 'private-or-local');
    assert.equal(payload.healthcheck, true);
    assert.equal(payload.dns, false);
    assert.equal(payload.tls, false);
    assert.equal(payload.probes.dns.skipped, true);
    assert.equal(payload.probes.tls.skipped, true);
    assert.equal(payload.firewall.ok, true);
    assert.equal(payload.checklist.satisfiedByThisEvidence, false);
    assert.match(payload.errors.join('\n'), /https/);

    const saved = JSON.parse(await readFile(report, 'utf8'));
    assert.equal(saved.healthcheck, true);
    assert.equal(saved.https, false);
    assert.equal(saved.probes.dns.skipped, true);
    assert.equal(saved.probes.tls.skipped, true);
  } finally {
    await server.close();
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('network evidence treats temporary tunnel hosts as rehearsal-only', async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-network-tunnel-evidence-'));
  const report = path.join(tempDir, 'network-evidence.json');
  const server = await startHealthServer();
  try {
    const result = await runScript([
      '--url', 'https://demo.loca.lt',
      '--health-url', `${server.base}/api/health`,
      '--firewall-mode', 'reverse-proxy',
      '--firewall-evidence', 'temporary localtunnel rehearsal for firewall proof',
      '--report', report,
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.https, true);
    assert.equal(payload.healthcheck, true);
    assert.equal(payload.firewall.ok, true);
    assert.equal(payload.publicUrl.hostname, 'demo.loca.lt');
    assert.equal(payload.publicUrl.temporaryTunnel, true);
    assert.equal(payload.publicUrl.privateOrLocal, false);
    assert.equal(payload.publicUrl.classification, 'temporary-tunnel');
    assert.equal(payload.publicUrl.productionReady, false);
    assert.equal(payload.dns, false);
    assert.equal(payload.tls, false);
    assert.equal(payload.probes.dns.skipped, true);
    assert.equal(payload.probes.tls.skipped, true);
    assert.equal(payload.checklist.satisfiedByThisEvidence, false);
    assert.match(payload.errors.join('\n'), /temporary tunnel/);

    const saved = JSON.parse(await readFile(report, 'utf8'));
    assert.equal(saved.publicUrl.temporaryTunnel, true);
    assert.equal(saved.probes.dns.skipped, true);
    assert.equal(saved.probes.tls.skipped, true);
  } finally {
    await server.close();
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('network evidence refuses private HTTPS URLs even when healthcheck and firewall pass', async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-network-private-evidence-'));
  const report = path.join(tempDir, 'network-evidence.json');
  const server = await startHealthServer();
  try {
    const result = await runScript([
      '--url', 'https://192.168.1.10',
      '--health-url', `${server.base}/api/health`,
      '--firewall-mode', 'reverse-proxy',
      '--firewall-evidence', 'private lab reverse proxy proof is not final launch evidence',
      '--report', report,
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.https, true);
    assert.equal(payload.healthcheck, true);
    assert.equal(payload.firewall.ok, true);
    assert.equal(payload.publicUrl.hostname, '192.168.1.10');
    assert.equal(payload.publicUrl.temporaryTunnel, false);
    assert.equal(payload.publicUrl.privateOrLocal, true);
    assert.equal(payload.publicUrl.classification, 'private-or-local');
    assert.equal(payload.publicUrl.productionReady, false);
    assert.equal(payload.dns, false);
    assert.equal(payload.tls, false);
    assert.equal(payload.probes.dns.skipped, true);
    assert.equal(payload.probes.tls.skipped, true);
    assert.equal(payload.checklist.satisfiedByThisEvidence, false);
    assert.match(payload.errors.join('\n'), /private\/local URLs/);

    const saved = JSON.parse(await readFile(report, 'utf8'));
    assert.equal(saved.publicUrl.privateOrLocal, true);
    assert.equal(saved.publicUrl.classification, 'private-or-local');
    assert.equal(saved.probes.dns.skipped, true);
    assert.equal(saved.probes.tls.skipped, true);
  } finally {
    await server.close();
    await rm(tempDir, { recursive: true, force: true });
  }
});
