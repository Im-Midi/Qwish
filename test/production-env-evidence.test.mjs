import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const safeSecret = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const safeAdminPassword = 'StrongAdmin_2026!';

function safeProdEnv(overrides = {}) {
  return {
    ...process.env,
    NODE_ENV: 'production',
    SESSION_SECRET: safeSecret,
    PET_PARADISE_ADMIN_PASSWORD: safeAdminPassword,
    PET_PARADISE_ALLOW_FIRST_ADMIN: '0',
    PET_PARADISE_DISABLE_RATELIMIT: '0',
    PET_PARADISE_DISABLE_CSRF: '0',
    PET_PARADISE_DISABLE_MODE_GATING: '0',
    PET_PARADISE_DISABLE_STORE_LOCK: '0',
    PAYMENT_STUB_AUTO_PAID: 'false',
    KNOWLEDGE_LADDER_FORCE_OPEN: 'false',
    DATA_STORE: 'json',
    ...overrides,
  };
}

async function runScript(args, env = safeProdEnv()) {
  const child = spawn(process.execPath, ['scripts/collect-production-env-evidence.mjs', ...args], {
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

async function runLaunchGate(args, env = safeProdEnv({ SESSION_SECRET: '', PET_PARADISE_ADMIN_PASSWORD: '' })) {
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

test('production env evidence records redacted checklist #1-#4 proof', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const checklist = await readFile(path.join(root, 'docs/LAUNCH_CHECKLIST.md'), 'utf8');
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const launchGate = await readFile(path.join(root, 'scripts/launch-gate.mjs'), 'utf8');
  assert.equal(pkg.scripts['prelaunch:production-env-evidence'], 'node scripts/collect-production-env-evidence.mjs');
  assert.match(checklist, /prelaunch:production-env-evidence/);
  assert.match(runbook, /prelaunch:production-env-evidence/);
  assert.match(launchGate, /production-env-evidence-/);

  const help = await runScript(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /collect-production-env-evidence\.mjs/);

  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-production-env-evidence-'));
  const report = path.join(dir, 'production-env-evidence.json');
  try {
    const result = await runScript([
      '--operator', 'NG',
      '--notes', 'production env ready',
      '--report', report,
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    assert.equal(result.stdout.includes(safeSecret), false);
    assert.equal(result.stdout.includes(safeAdminPassword), false);

    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, true);
    assert.equal(payload.environment.nodeEnv, 'production');
    assert.equal(payload.redacted.sessionSecret.strong, true);
    assert.equal(payload.redacted.adminPassword.strong, true);
    assert.equal(payload.redacted.dangerousFlags.every(item => item.enabled === false), true);
    assert.equal(payload.checklist.satisfiedByThisEvidence, true);

    const saved = await readFile(report, 'utf8');
    assert.equal(saved.includes(safeSecret), false);
    assert.equal(saved.includes(safeAdminPassword), false);
    assert.equal(JSON.parse(saved).ok, true);

    const gate = await runLaunchGate([
      '--latest', '/definitely/missing/latest-prelaunch-backup.json',
      '--production-env-evidence', report,
      '--browser-smoke-report', 'docs/prelaunch/browser-smoke-2026-06-04.json',
      '--json',
    ]);
    assert.notEqual(gate.code, 0);
    const gatePayload = JSON.parse(gate.stdout);
    const envGate = gatePayload.gates.find(item => item.id === 'production-env');
    assert.equal(envGate.ok, true);
    assert.equal(envGate.evidence, report);
    assert.equal(gatePayload.summary.blockerIds.includes('production-env'), false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('production env evidence refuses non-production or unsafe flags without leaking secrets', async () => {
  const result = await runScript([
    '--operator', 'NG',
    '--json',
  ], safeProdEnv({
    NODE_ENV: 'development',
    PAYMENT_STUB_AUTO_PAID: 'true',
  }));
  assert.notEqual(result.code, 0);
  assert.equal(result.stdout.includes(safeSecret), false);
  assert.equal(result.stdout.includes(safeAdminPassword), false);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.ok, false);
  assert.equal(payload.checklist.satisfiedByThisEvidence, false);
  assert.match(payload.errors.join('\n'), /NODE_ENV/);
});
