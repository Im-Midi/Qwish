import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

async function runPack(args) {
  const child = spawn(process.execPath, ['scripts/prepare-manual-e2e-run-pack.mjs', ...args], {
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

test('manual E2E run pack bundles preflights without replacing formal evidence', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const checklist = await readFile(path.join(root, 'docs/LAUNCH_CHECKLIST.md'), 'utf8');
  const evidencePackScript = await readFile(path.join(root, 'scripts/prepare-launch-evidence-pack.mjs'), 'utf8');
  const queueScript = await readFile(path.join(root, 'scripts/prepare-launch-unblock-queue.mjs'), 'utf8');
  assert.equal(pkg.scripts['prelaunch:manual-e2e-run-pack'], 'node scripts/prepare-manual-e2e-run-pack.mjs');
  assert.equal(pkg.scripts['prelaunch:manual-e2e-artifact-pack'], 'node scripts/prepare-manual-e2e-artifact-pack.mjs');
  assert.match(runbook, /prelaunch:manual-e2e-run-pack/);
  assert.match(runbook, /prelaunch:manual-e2e-artifact-pack/);
  assert.match(checklist, /manual-e2e-run-pack/);
  assert.match(checklist, /manual-e2e-artifact-pack/);
  assert.match(evidencePackScript, /prelaunch:manual-e2e-run-pack/);
  assert.match(queueScript, /prelaunch:manual-e2e-run-pack/);
  assert.match(queueScript, /prelaunch:manual-e2e-artifact-pack/);

  const help = await runPack(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /prepare-manual-e2e-run-pack\.mjs/);
  assert.match(help.stdout, /does not satisfy launch:gate/);

  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-manual-e2e-run-pack-'));
  try {
    const result = await runPack([
      '--operator', 'NG',
      '--url', 'https://qwish.example.com',
      '--browser', 'Chrome 126 / MacBook Air',
      '--fixture-report', 'docs/prelaunch/manual-e2e-fixtures-2026-06-05.json',
      '--api-readiness-report', 'docs/prelaunch/manual-e2e-api-readiness-2026-06-05.json',
      '--browser-readiness-report', 'docs/prelaunch/manual-e2e-readiness-2026-06-05.json',
      '--output-dir', dir,
      '--date-label', '2026-06-05-test',
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, true);
    assert.equal(payload.status, 'ready-for-human-run');
    assert.equal(payload.notLaunchEvidence, true);
    assert.equal(payload.replacesManualEvidence, false);
    assert.equal(payload.replacesManualSignoff, false);
    assert.equal(payload.requiresManualEvidence, true);
    assert.equal(payload.preflightSummary.total, 3);
    assert.equal(payload.preflightSummary.passed, 3);
    assert.equal(payload.preflightSummary.failed, 0);
    assert.equal(payload.artifactManifest.ok, true);
    assert.equal(payload.artifactManifest.requiredCases, 15);
    assert.equal(payload.requiredHappyPaths, 15);
    assert.match(payload.operatorChecklist, /manual-e2e-operator-checklist-2026-06-05-test\.md$/);
    assert.match(payload.fieldCaptureShell, /manual-e2e-field-capture-2026-06-05-test\.sh$/);
    assert.equal(payload.operatorChecklistResult.written, true);
    assert.equal(payload.operatorChecklistResult.preserved, false);
    assert.match(payload.artifactDir, /manual-e2e-artifacts-2026-06-05-test$/);
    assert.match(payload.launchReadinessFile, /manual-e2e-launch-readiness\.json$/);
    assert.match(payload.finalEvidenceFile, /manual-e2e-evidence-2026-06-05-test\.json$/);
    assert.match(payload.commands.formalEvidence.join('\n'), /--all-pass/);
    assert.match(payload.commands.formalEvidence.join('\n'), /--require-artifacts/);
    assert.match(payload.commands.formalEvidence.join('\n'), /prelaunch:manual-e2e-artifact-pack/);
    assert.match(payload.commands.formalEvidence.join('\n'), /--timeout-ms 60000/);
    assert.match(payload.commands.formalEvidence.join('\n'), /prelaunch:manual-e2e-readiness-template/);
    assert.match(payload.commands.formalEvidence.join('\n'), /manual-e2e-launch-readiness\.json/);
    assert.match(payload.commands.launchGate.join('\n'), /launch:gate/);
    assert.equal(payload.launchReadinessTemplate.ok, false);
    assert.equal(payload.launchReadinessTemplate.template, true);
    assert.equal(payload.launchReadinessTemplate.notLaunchEvidence, true);
    assert.equal(payload.launchReadinessTemplate.replacesManualEvidence, false);
    assert.equal(payload.launchReadinessTemplate.manualRun.testedUrl, 'https://qwish.example.com');
    assert.equal(payload.launchReadinessTemplate.manualRun.browser, 'Chrome 126 / MacBook Air');
    assert.equal(payload.launchReadinessTemplate.manualRun.allCasesFromSameRunConfirmed, false);
    assert.equal(payload.launchReadinessTemplate.manualRun.allArtifactsFromSameRunConfirmed, false);
    assert.equal(payload.launchReadinessTemplate.checks.zodiacWildCaptureBlocked, false);
    assert.equal(payload.launchReadinessTemplate.checks.zeroGifRuntimeConfirmed, false);
    assert.equal(payload.launchReadinessTemplate.defects.animationGhostingOrBlackLine, null);
    assert.equal(Object.keys(payload.launchReadinessTemplate.caseReviews).length, 15);

    const fixture = payload.preflights.find(item => item.id === 'fixture-readiness');
    const api = payload.preflights.find(item => item.id === 'api-readiness');
    const browser = payload.preflights.find(item => item.id === 'browser-readiness');
    assert.equal(fixture.ok, true);
    assert.equal(fixture.replacesManualEvidence, false);
    assert.equal(fixture.replacesManualSignoff, false);
    assert.match(fixture.summary, /hpReadiness=17\/17/);
    assert.equal(api.ok, true);
    assert.equal(api.replacesManualEvidence, false);
    assert.equal(api.replacesManualSignoff, false);
    assert.match(api.summary, /apiReadiness=12\/12/);
    assert.equal(browser.ok, true);
    assert.equal(browser.replacesManualEvidence, false);
    assert.match(browser.summary, /readyCases=15\/15/);

    const markdown = await readFile(payload.markdownFile, 'utf8');
    assert.match(markdown, /Manual Happy Path Run Pack/);
    assert.match(markdown, /does not satisfy launch:gate/);
    assert.match(markdown, /does not replace manual evidence/);
    assert.match(markdown, /Field Capture Prep/);
    assert.match(markdown, /manual-e2e-field-capture-2026-06-05-test\.sh/);
    assert.match(markdown, /Manual E2E fixture readiness \| PASS/);
    assert.match(markdown, /Manual E2E API readiness \| PASS/);
    assert.match(markdown, /Manual E2E browser readiness \| PASS/);
    assert.match(markdown, /npm run prelaunch:manual-e2e-fixtures/);
    assert.match(markdown, /npm run prelaunch:manual-e2e-api-readiness/);
    assert.match(markdown, /npm run prelaunch:manual-e2e-readiness/);
    assert.match(markdown, /npm run prelaunch:manual-e2e-artifact-pack/);
    assert.match(markdown, /npm run prelaunch:manual-e2e-readiness-template/);
    assert.match(markdown, /npm run prelaunch:manual-e2e-evidence/);
    assert.match(markdown, /"template": true/);
    assert.match(markdown, /"manualRun"/);
    assert.match(markdown, /"caseReviews"/);
    assert.match(markdown, /"zodiacWildCaptureBlocked": false/);
    assert.match(markdown, /"zeroGifRuntimeConfirmed": false/);
    assert.match(markdown, /"animationGhostingOrBlackLine": null/);

    const fieldCaptureShell = await readFile(path.join(root, payload.fieldCaptureShell), 'utf8').catch(async () => readFile(path.join(dir, 'manual-e2e-field-capture-2026-06-05-test.sh'), 'utf8'));
    assert.match(fieldCaptureShell, /Field capture prep is complete/);
    assert.match(fieldCaptureShell, /This script is not launch evidence/);
    assert.match(fieldCaptureShell, /Temporary tunnel URLs are rehearsal-only/);
    assert.match(fieldCaptureShell, /final production domain/);
    assert.match(fieldCaptureShell, /Private\/local\/reserved hosts are rehearsal-only/);
    assert.match(fieldCaptureShell, /prelaunch:manual-e2e-fixtures/);
    assert.match(fieldCaptureShell, /prelaunch:manual-e2e-api-readiness/);
    assert.match(fieldCaptureShell, /prelaunch:manual-e2e-readiness/);
    assert.match(fieldCaptureShell, /prelaunch:manual-e2e-artifact-pack/);
    assert.match(fieldCaptureShell, /prelaunch:manual-e2e-readiness-template/);
    assert.match(fieldCaptureShell, /prelaunch:network-cutover-pack/);
    assert.match(fieldCaptureShell, /prelaunch:network-evidence/);
    assert.match(fieldCaptureShell, /manual-e2e-bind-readiness-2026-06-05-test\.mjs/);
    assert.match(fieldCaptureShell, /prelaunch:manual-e2e-evidence/);
    assert.match(fieldCaptureShell, /launch:gate/);
    assert.doesNotMatch(fieldCaptureShell, /ok=true/);

    const operatorChecklist = await readFile(path.join(root, payload.operatorChecklist), 'utf8').catch(async () => readFile(path.join(dir, 'manual-e2e-operator-checklist-2026-06-05-test.md'), 'utf8'));
    assert.match(operatorChecklist, /Manual Happy Path Operator Checklist/);
    assert.match(operatorChecklist, /E2E-PP-HP-15/);
    await writeFile(path.join(dir, 'manual-e2e-operator-checklist-2026-06-05-test.md'), '# Custom manual run checklist\n');
    const preservedResult = await runPack([
      '--operator', 'NG',
      '--url', 'https://qwish.example.com',
      '--browser', 'Chrome 126 / MacBook Air',
      '--fixture-report', 'docs/prelaunch/manual-e2e-fixtures-2026-06-05.json',
      '--api-readiness-report', 'docs/prelaunch/manual-e2e-api-readiness-2026-06-05.json',
      '--browser-readiness-report', 'docs/prelaunch/manual-e2e-readiness-2026-06-05.json',
      '--output-dir', dir,
      '--date-label', '2026-06-05-test',
      '--json',
    ]);
    assert.equal(preservedResult.code, 0, preservedResult.stderr);
    const preservedPayload = JSON.parse(preservedResult.stdout);
    assert.equal(preservedPayload.operatorChecklistResult.written, false);
    assert.equal(preservedPayload.operatorChecklistResult.preserved, true);
    assert.equal(await readFile(path.join(dir, 'manual-e2e-operator-checklist-2026-06-05-test.md'), 'utf8'), '# Custom manual run checklist\n');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('manual E2E field capture shell refuses rehearsal tunnel hosts before prep commands', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-manual-e2e-field-capture-'));
  try {
    const result = await runPack([
      '--operator', 'NG',
      '--url', 'https://metal-ways-hunt.loca.lt',
      '--browser', 'Chrome 126 / MacBook Air',
      '--fixture-report', 'docs/prelaunch/manual-e2e-fixtures-2026-06-05.json',
      '--api-readiness-report', 'docs/prelaunch/manual-e2e-api-readiness-2026-06-05.json',
      '--browser-readiness-report', 'docs/prelaunch/manual-e2e-readiness-2026-06-05.json',
      '--output-dir', dir,
      '--date-label', '2026-06-05-tunnel',
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    const shellPath = path.join(dir, 'manual-e2e-field-capture-2026-06-05-tunnel.sh');
    assert.equal(payload.fieldCaptureShell, path.relative(root, shellPath).split(path.sep).join('/'));

    const shellText = await readFile(shellPath, 'utf8');
    assert.match(shellText, /DOMAIN='metal-ways-hunt\.loca\.lt'/);
    assert.match(shellText, /Temporary tunnel URLs are rehearsal-only/);
    assert.match(shellText, /rerun this field capture coordinator on the final production domain/);

    const run = spawn('bash', [shellPath], {
      cwd: root,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    run.stdout.on('data', d => { stdout += d; });
    run.stderr.on('data', d => { stderr += d; });
    const code = await new Promise(resolve => run.once('exit', resolve));
    assert.equal(code, 1);
    assert.equal(stdout, '');
    assert.match(stderr, /Temporary tunnel URLs are rehearsal-only/);
    assert.doesNotMatch(stderr, /Preparing manual E2E fixtures/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
