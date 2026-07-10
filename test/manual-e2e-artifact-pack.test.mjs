import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

async function runArtifactPack(args) {
  const child = spawn(process.execPath, ['scripts/prepare-manual-e2e-artifact-pack.mjs', ...args], {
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

async function runNodeFile(file) {
  const child = spawn(process.execPath, [file], {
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

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

async function fileExists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

test('manual E2E artifact pack creates formal screenshot helper without replacing evidence', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const checklist = await readFile(path.join(root, 'docs/LAUNCH_CHECKLIST.md'), 'utf8');
  const runPackScript = await readFile(path.join(root, 'scripts/prepare-manual-e2e-run-pack.mjs'), 'utf8');
  const queueScript = await readFile(path.join(root, 'scripts/prepare-launch-unblock-queue.mjs'), 'utf8');

  assert.equal(pkg.scripts['prelaunch:manual-e2e-artifact-pack'], 'node scripts/prepare-manual-e2e-artifact-pack.mjs');
  assert.match(runbook, /manual-e2e-artifact-pack/);
  assert.match(checklist, /manual-e2e-artifact-pack/);
  assert.match(runPackScript, /manual-e2e-artifact-pack/);
  assert.match(queueScript, /manual-e2e-artifact-pack/);

  const help = await runArtifactPack(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /prepare-manual-e2e-artifact-pack\.mjs/);
  assert.match(help.stdout, /does not mark cases pass/);

  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-manual-e2e-artifact-pack-'));
  const artifactDir = path.join(dir, 'manual-e2e-artifacts-2026-06-05-test');
  try {
    const result = await runArtifactPack([
      '--operator', 'NG',
      '--url', 'https://metal-ways-hunt.loca.lt',
      '--browser', 'Chrome / MacBook Air',
      '--artifact-dir', artifactDir,
      '--output-dir', dir,
      '--date-label', '2026-06-05-test',
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, true);
    assert.equal(payload.status, 'ready-for-manual-artifact-capture');
    assert.equal(payload.notLaunchEvidence, true);
    assert.equal(payload.replacesManualEvidence, false);
    assert.equal(payload.replacesManualSignoff, false);
    assert.equal(payload.requiresHumanRun, true);
    assert.equal(payload.requiresLaunchReadiness, true);
    assert.match(payload.launchReadinessFile, /manual-e2e-launch-readiness\.json/);
    assert.match(payload.sessionManifest, /manual-e2e-run-session\.json/);
    assert.match(payload.readinessBindingHelper, /manual-e2e-bind-readiness-2026-06-05-test\.mjs/);
    assert.equal(payload.urlOk, true);
    assert.equal(payload.artifactManifest.ok, true);
    assert.equal(payload.artifactManifest.requiredCases, 15);
    assert.equal(payload.requiredArtifacts.length, 15);
    assert.match(payload.captureShell, /manual-e2e-artifact-capture-2026-06-05-test\.sh/);
    assert.match(payload.nextCommands.join('\n'), /manual-e2e-bind-readiness-2026-06-05-test\.mjs/);
    assert.match(payload.nextCommands.join('\n'), /prelaunch:manual-e2e-candidate-artifacts/);
    assert.match(payload.nextCommands.join('\n'), /--timeout-ms 60000/);
    assert.match(payload.nextCommands.join('\n'), /manual-e2e-candidate-artifacts-2026-06-05-test\.json/);
    assert.match(payload.nextCommands.join('\n'), /prelaunch:manual-e2e-evidence/);
    assert.match(payload.nextCommands.join('\n'), /--require-artifacts/);

    const shell = await readFile(path.join(dir, 'manual-e2e-artifact-capture-2026-06-05-test.sh'), 'utf8');
    assert.match(shell, /screencapture -i/);
    assert.match(shell, /E2E-PP-HP-01\.png/);
    assert.match(shell, /E2E-PP-HP-15\.png/);
    assert.match(shell, /manual-e2e-launch-readiness\.json/);
    assert.match(shell, /manual-e2e-run-session\.json/);
    assert.match(shell, /MANUAL_RUN_SESSION_ID/);
    assert.match(shell, /Reviewed device profile/);
    assert.match(shell, /QA account labels used in this run/);
    assert.match(shell, /manual-e2e-bind-readiness-2026-06-05-test\.mjs/);
    assert.match(shell, /caseReviews\.E2E-PP-HP-xx/);
    assert.match(shell, /artifactSha256/);

    const guide = await readFile(path.join(artifactDir, 'manual-e2e-artifact-guide.md'), 'utf8');
    assert.match(guide, /Manual Happy Path Artifact Capture Guide/);
    assert.match(guide, /E2E-PP-HP-01/);
    assert.match(guide, /E2E-PP-HP-15/);
    assert.match(guide, /Optional Browser Candidate Artifacts/);
    assert.match(guide, /prelaunch:manual-e2e-candidate-artifacts/);
    assert.match(guide, /--timeout-ms 60000/);
    assert.match(guide, /SHA256 Binding Helper/);
    assert.match(guide, /manual-e2e-bind-readiness-2026-06-05-test\.mjs/);
    assert.match(guide, /manual-e2e-run-session\.json/);
    assert.match(guide, /caseReviews\.E2E-PP-HP-xx\.artifactSha256/);
    assert.match(guide, /does not mark `ok`, `passed`/);
    assert.match(guide, /Final Evidence Command/);

    const bindHelperPath = path.resolve(root, payload.readinessBindingHelper);
    const bindHelper = await readFile(bindHelperPath, 'utf8');
    assert.match(bindHelper, /notLaunchEvidence: true/);
    assert.match(bindHelper, /replacesManualEvidence: false/);
    assert.match(bindHelper, /replacesManualSignoff: false/);
    assert.match(bindHelper, /readiness\.manualRun/);
    assert.match(bindHelper, /sessionManifest\?\.manualRunSessionId/);
    assert.match(bindHelper, /sessionManifest\?\.appCommit/);
    assert.match(bindHelper, /allCasesFromSameRunConfirmed !== true/);
    assert.match(bindHelper, /allArtifactsFromSameRunConfirmed !== true/);
    assert.match(bindHelper, /passed: previous\.passed === true/);
    assert.match(bindHelper, /artifactReviewed: previous\.artifactReviewed === true/);
    assert.doesNotMatch(bindHelper, /readiness\.ok\s*=/);
    assert.doesNotMatch(bindHelper, /readiness\.checks\s*=/);
    assert.doesNotMatch(bindHelper, /readiness\.defects\s*=/);

    assert.equal(await fileExists(path.join(artifactDir, 'E2E-PP-HP-01.png')), false);
    assert.equal(await fileExists(path.join(artifactDir, 'manual-e2e-launch-readiness.json')), true);
    const readiness = JSON.parse(await readFile(path.join(artifactDir, 'manual-e2e-launch-readiness.json'), 'utf8'));
    assert.equal(readiness.ok, false);
    assert.equal(readiness.template, true);
    assert.equal(readiness.notLaunchEvidence, true);
    assert.equal(readiness.reviewer, 'NG');
    assert.equal(readiness.url, 'https://metal-ways-hunt.loca.lt');
    assert.equal(readiness.browser, 'Chrome / MacBook Air');
    assert.equal(readiness.manualRun.manualRunSessionId, '<stable id for this manual Happy Path run>');
    assert.equal(readiness.manualRun.testedUrl, 'https://metal-ways-hunt.loca.lt');
    assert.equal(readiness.manualRun.browser, 'Chrome / MacBook Air');
    assert.equal(readiness.manualRun.allCasesFromSameRunConfirmed, false);
    assert.equal(readiness.manualRun.allArtifactsFromSameRunConfirmed, false);
    assert.equal(readiness.checks.zodiacWildCaptureBlocked, false);
    assert.equal(readiness.checks.shopGachaMacBookAirFitConfirmed, false);
    assert.equal(readiness.defects.animationGhostingOrBlackLine, null);
    assert.equal(Object.keys(readiness.caseReviews).length, 15);
    assert.equal(readiness.caseReviews['E2E-PP-HP-15'].artifactReviewed, false);

    const artifactBuffers = new Map();
    for (const artifact of payload.requiredArtifacts) {
      const buffer = Buffer.from(`manual-e2e-artifact-${artifact.id}`);
      artifactBuffers.set(artifact.id, buffer);
      await writeFile(path.join(artifactDir, `${artifact.id}.png`), buffer);
    }
    await writeFile(path.join(artifactDir, 'manual-e2e-run-session.json'), `${JSON.stringify({
      ok: false,
      notLaunchEvidence: true,
      replacesManualEvidence: false,
      replacesManualSignoff: false,
      manualRunSessionId: 'manual-e2e-20260605T010203Z-abc1234',
      startedAt: '2026-06-05T01:02:03Z',
      completedAt: '2026-06-05T01:42:03Z',
      testedUrl: 'https://metal-ways-hunt.loca.lt',
      browser: 'Chrome / MacBook Air',
      deviceProfile: 'MacBook Air 1440x800',
      appCommit: 'abcdef1234567890',
      accountPool: ['qa-student', 'qa-parent', 'qa-admin'],
      operator: 'NG',
      artifactDir: path.relative(root, artifactDir).split(path.sep).join('/'),
      artifactsExpected: payload.requiredArtifacts.map(artifact => `${artifact.id}.png`),
      artifactsCaptured: payload.requiredArtifacts.map(artifact => `${artifact.id}.png`),
    }, null, 2)}\n`);
    const boundResult = await runNodeFile(bindHelperPath);
    assert.equal(boundResult.code, 0, boundResult.stderr);
    const boundPayload = JSON.parse(boundResult.stdout);
    assert.equal(boundPayload.ok, true);
    assert.equal(boundPayload.notLaunchEvidence, true);
    assert.equal(boundPayload.replacesManualEvidence, false);
    assert.equal(boundPayload.replacesManualSignoff, false);
    assert.equal(boundPayload.bound.length, 15);
    assert.match(boundPayload.next, /Set manualRun metadata/);
    const boundReadiness = JSON.parse(await readFile(path.join(artifactDir, 'manual-e2e-launch-readiness.json'), 'utf8'));
    assert.equal(boundReadiness.ok, false);
    assert.equal(boundReadiness.template, true);
    assert.equal(boundReadiness.checks.zodiacWildCaptureBlocked, false);
    assert.equal(boundReadiness.defects.animationGhostingOrBlackLine, null);
    assert.equal(boundReadiness.manualRun.manualRunSessionId, 'manual-e2e-20260605T010203Z-abc1234');
    assert.equal(boundReadiness.manualRun.testedUrl, 'https://metal-ways-hunt.loca.lt');
    assert.equal(boundReadiness.manualRun.browser, 'Chrome / MacBook Air');
    assert.equal(boundReadiness.manualRun.deviceProfile, 'MacBook Air 1440x800');
    assert.equal(boundReadiness.manualRun.appCommit, 'abcdef1234567890');
    assert.deepEqual(boundReadiness.manualRun.accountPool, ['qa-student', 'qa-parent', 'qa-admin']);
    assert.equal(boundReadiness.manualRun.startedAt, '2026-06-05T01:02:03Z');
    assert.equal(boundReadiness.manualRun.completedAt, '2026-06-05T01:42:03Z');
    assert.equal(boundReadiness.manualRun.allCasesFromSameRunConfirmed, false);
    assert.equal(boundReadiness.manualRun.allArtifactsFromSameRunConfirmed, false);
    assert.equal(boundReadiness.caseReviews['E2E-PP-HP-01'].passed, false);
    assert.equal(boundReadiness.caseReviews['E2E-PP-HP-01'].artifactReviewed, false);
    assert.equal(boundReadiness.caseReviews['E2E-PP-HP-01'].artifactSha256, sha256(artifactBuffers.get('E2E-PP-HP-01')));
    assert.equal(boundReadiness.caseReviews['E2E-PP-HP-15'].artifactSha256, sha256(artifactBuffers.get('E2E-PP-HP-15')));
    assert.equal(boundReadiness.caseReviews['E2E-PP-HP-15'].operatorNote, '');
    assert.equal(boundReadiness.sha256Binding.notLaunchEvidence, true);
    assert.equal(boundReadiness.sha256Binding.replacesManualEvidence, false);
    assert.equal(boundReadiness.sha256Binding.replacesManualSignoff, false);
    assert.match(boundReadiness.sha256Binding.sessionManifest, /manual-e2e-run-session\.json/);

    const markdown = await readFile(path.resolve(root, payload.markdownFile), 'utf8');
    assert.match(markdown, /not launch evidence/);
    assert.match(markdown, /does not mark Happy Paths pass/);
    assert.match(markdown, /SHA256 binding helper:/);
    assert.match(markdown, /SHA256 Binding Helper/);
    assert.match(markdown, /Manual run session manifest/);
    assert.match(markdown, /manual-e2e-bind-readiness-2026-06-05-test\.mjs/);
    assert.match(markdown, /preserves the fail-closed review flags/);
    assert.match(markdown, /same-run confirmations/);
    assert.match(markdown, /Optional Browser Candidate Artifact Command/);
    assert.match(markdown, /prelaunch:manual-e2e-candidate-artifacts/);
    assert.match(markdown, /Final Evidence Command/);
    assert.match(markdown, /prelaunch:manual-e2e-evidence/);

    await writeFile(path.join(artifactDir, 'manual-e2e-artifact-guide.md'), 'preserve me\n');
    await writeFile(path.join(artifactDir, 'manual-e2e-launch-readiness.json'), '{"operatorFilled":true}\n');
    const preservedResult = await runArtifactPack([
      '--operator', 'NG',
      '--url', 'https://metal-ways-hunt.loca.lt',
      '--browser', 'Chrome / MacBook Air',
      '--artifact-dir', artifactDir,
      '--output-dir', dir,
      '--date-label', '2026-06-05-test',
      '--json',
    ]);
    assert.equal(preservedResult.code, 0, preservedResult.stderr);
    const preserved = JSON.parse(preservedResult.stdout);
    assert.ok(preserved.outputs.some(item => item.file.endsWith('manual-e2e-artifact-capture-2026-06-05-test.sh') && item.written && item.generated));
    assert.ok(preserved.outputs.some(item => item.file.endsWith('manual-e2e-bind-readiness-2026-06-05-test.mjs') && item.written && item.generated));
    assert.ok(preserved.outputs.some(item => item.file.endsWith('manual-e2e-artifact-guide.md') && item.preserved));
    assert.ok(preserved.outputs.some(item => item.file.endsWith('manual-e2e-launch-readiness.json') && item.preserved));
    assert.equal(await readFile(path.join(artifactDir, 'manual-e2e-artifact-guide.md'), 'utf8'), 'preserve me\n');
    assert.equal(await readFile(path.join(artifactDir, 'manual-e2e-launch-readiness.json'), 'utf8'), '{"operatorFilled":true}\n');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('manual E2E artifact pack rejects placeholder URLs while staying fail-closed', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-manual-e2e-artifact-pack-url-'));
  try {
    const result = await runArtifactPack([
      '--url', 'https://qwish.example.com',
      '--artifact-dir', path.join(dir, 'manual-e2e-artifacts-2026-06-05-test'),
      '--output-dir', dir,
      '--date-label', '2026-06-05-test',
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.status, 'blocked-before-manual-artifact-capture');
    assert.equal(payload.urlOk, false);
    assert.match(payload.errors.join('\n'), /URL must be a real staging\/prelaunch URL/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
