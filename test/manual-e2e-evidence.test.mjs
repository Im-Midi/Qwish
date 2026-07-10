import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const validReviewPng = path.join(root, 'docs/prelaunch/browser-matrix-screenshots-2026-06-05/chrome-home.png');

async function runScript(args) {
  const child = spawn(process.execPath, ['scripts/collect-manual-e2e-evidence.mjs', ...args], {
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

function tinyPngFixture() {
  return Buffer.from(
    '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6300010000050001a50d0a2d0000000049454e44ae426082',
    'hex',
  );
}

async function validCaseReviews(artifactDir) {
  const entries = await Promise.all(Array.from({ length: 15 }, async (_, index) => {
    const id = `E2E-PP-HP-${String(index + 1).padStart(2, '0')}`;
    const artifactBytes = await readFile(path.join(artifactDir, `${id}.png`));
    return [id, {
      passed: true,
      artifactReviewed: true,
      artifactSha256: createHash('sha256').update(artifactBytes).digest('hex'),
      operatorNote: `${id} was manually reviewed and matched the expected Happy Path result.`,
    }];
  }));
  return Object.fromEntries(entries);
}

async function validLaunchReadiness(artifactDir, overrides = {}) {
  return {
    ok: true,
    reviewer: 'NG',
    url: 'https://qwish.example.com',
    browser: 'Chrome 126 / MacBook Air',
    reviewedAt: '2026-06-05T04:20:00.000Z',
    manualRun: {
      manualRunSessionId: 'manual-run-20260605-0420',
      testedUrl: 'https://qwish.example.com',
      browser: 'Chrome 126 / MacBook Air',
      deviceProfile: 'MacBook Air 1440x800',
      appCommit: 'abcdef1234567890',
      accountPool: ['qa-bound-001', 'qa-endgame-001', 'qa-new-user-phone'],
      startedAt: '2026-06-05T04:00:00.000Z',
      completedAt: '2026-06-05T04:20:00.000Z',
      allCasesFromSameRunConfirmed: true,
      allArtifactsFromSameRunConfirmed: true,
    },
    checks: {
      zodiacWildCaptureBlocked: true,
      wildCaptureUsesUnifiedRules: true,
      zeroGifRuntimeConfirmed: true,
      webpSheetCssStepsConfirmed: true,
      shopGachaMacBookAirFitConfirmed: true,
      gachaUiQualityReviewed: true,
      assetLinksRendered: true,
      animationVisualQualityReviewed: true,
      rewardQuotaMathReviewed: true,
    },
    defects: {
      brokenImages: false,
      oversizedShopOrGachaLayout: false,
      gachaUiConfusing: false,
      gifRuntimeDependency: false,
      zodiacWildCaptureAllowed: false,
      animationGhostingOrBlackLine: false,
      rewardOrQuotaMismatch: false,
    },
    caseReviews: await validCaseReviews(artifactDir),
    ...overrides,
  };
}

async function writeLaunchReadiness(artifactDir, overrides = {}) {
  await writeFile(
    path.join(artifactDir, 'manual-e2e-launch-readiness.json'),
    `${JSON.stringify(await validLaunchReadiness(artifactDir, overrides), null, 2)}\n`,
  );
}

test('manual E2E evidence records all 15 Happy Paths and required human review flags', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const checklist = await readFile(path.join(root, 'docs/LAUNCH_CHECKLIST.md'), 'utf8');
  const e2ePlan = await readFile(path.join(root, 'docs/E2E_TEST_PLAN.md'), 'utf8');
  const artifactManifest = JSON.parse(await readFile(path.join(root, 'docs/E2E_ARTIFACT_MANIFEST.json'), 'utf8'));
  const creatures = JSON.parse(await readFile(path.join(root, 'server/data/creatures.json'), 'utf8'));
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const manualEvidenceScript = await readFile(path.join(root, 'scripts/collect-manual-e2e-evidence.mjs'), 'utf8');
  const launchGate = await readFile(path.join(root, 'scripts/launch-gate.mjs'), 'utf8');
  assert.equal(pkg.scripts['prelaunch:manual-e2e-evidence'], 'node scripts/collect-manual-e2e-evidence.mjs');
  assert.equal(creatures.creatures.length, 438);
  assert.match(e2ePlan, /图鉴 438 原创精灵/);
  assert.match(e2ePlan, /WebP sprite sheet \/ animation manifest/);
  assert.match(e2ePlan, /MacBook Air 1440×800 下商城和抽卡首屏关键操作不被裁切/);
  assert.doesNotMatch(e2ePlan, /110 精灵|110 个精灵|110 格子|GIF 播放|110 个 GIF/);
  assert.equal(artifactManifest.version, 1);
  assert.equal(artifactManifest.planFile, 'docs/E2E_TEST_PLAN.md');
  assert.equal(artifactManifest.cases.length, 15);
  assert.deepEqual(artifactManifest.requiredExtensions, ['.png', '.jpg', '.jpeg', '.mp4', '.mov']);
  assert.equal(artifactManifest.cases[0].artifactBasename, 'E2E-PP-HP-01');
  assert.equal(artifactManifest.cases[14].artifactBasename, 'E2E-PP-HP-15');
  assert.match(checklist, /operator-checklist/);
  assert.match(checklist, /manual-e2e-launch-readiness\.json/);
  assert.match(checklist, /12 生肖野外不可捕/);
  assert.match(checklist, /WebP Sheet \+ CSS Steps/);
  assert.match(runbook, /prelaunch:manual-e2e-evidence/);
  assert.match(runbook, /manual-e2e-launch-readiness\.json/);
  assert.match(runbook, /caseReviews/);
  assert.match(runbook, /artifact sha256/);
  assert.match(runbook, /生肖野外可捕/);
  assert.match(runbook, /最终公网生产域名/);
  assert.match(manualEvidenceScript, /classifyManualTestUrl/);
  assert.match(manualEvidenceScript, /temporaryTunnel/);
  assert.match(launchGate, /review\.animationReviewed === true/);
  assert.match(launchGate, /launchReadiness\.ok === true/);
  assert.match(launchGate, /artifactManifest\.ok === true/);
  assert.match(launchGate, /classifyLaunchPublicUrl\(payload\.url\)/);

  const help = await runScript(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /collect-manual-e2e-evidence\.mjs/);
  assert.match(help.stdout, /--operator-checklist/);

  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-manual-e2e-evidence-'));
  const report = path.join(dir, 'manual-e2e-evidence.json');
  const operatorChecklist = path.join(dir, 'manual-e2e-operator-checklist-2026-06-05.md');
  const artifactDir = path.join(dir, 'manual-e2e-artifacts-2026-06-05');
  try {
    await mkdir(artifactDir, { recursive: true });
    const reviewPngFixture = await readFile(validReviewPng);
    await Promise.all(Array.from({ length: 15 }, (_, index) => {
      const id = `E2E-PP-HP-${String(index + 1).padStart(2, '0')}`;
      return writeFile(path.join(artifactDir, `${id}.png`), Buffer.concat([reviewPngFixture, Buffer.from(`\ncase:${id}\n`)]));
    }));
    await writeLaunchReadiness(artifactDir);

    const checklistOnly = await runScript([
      '--operator-checklist', operatorChecklist,
      '--json',
    ]);
    assert.equal(checklistOnly.code, 0, checklistOnly.stderr);
    const checklistPayload = JSON.parse(checklistOnly.stdout);
    assert.equal(checklistPayload.ok, true);
    assert.equal(checklistPayload.mode, 'operator-checklist');
    assert.equal(checklistPayload.requiredHappyPaths, 15);
    assert.equal(checklistPayload.artifactManifest.ok, true);
    assert.equal(checklistPayload.operatorChecklistResult.written, true);
    assert.equal(checklistPayload.operatorChecklistResult.preserved, false);
    const checklistMd = await readFile(operatorChecklist, 'utf8');
    assert.match(checklistMd, /Manual Happy Path Operator Checklist \(2026-06-05\)/);
    assert.match(checklistMd, /Artifact manifest: `docs\/E2E_ARTIFACT_MANIFEST\.json`/);
    assert.match(checklistMd, /E2E-PP-HP-01/);
    assert.match(checklistMd, /E2E-PP-HP-15/);
    assert.match(checklistMd, /图鉴 438 原创精灵/);
    assert.doesNotMatch(checklistMd, /图鉴 110 精灵|GIF 播放/);
    assert.match(checklistMd, /Artifact directory/);
    assert.match(checklistMd, /Required artifact naming/);
    assert.match(checklistMd, /valid file signature/);
    assert.match(checklistMd, /320x240/);
    assert.match(checklistMd, /duplicate artifact files/);
    assert.match(checklistMd, /manual-e2e-launch-readiness\.json/);
    assert.match(checklistMd, /Launch Readiness Coverage Matrix/);
    assert.match(checklistMd, /shopGachaMacBookAirFitConfirmed/);
    assert.match(checklistMd, /E2E-PP-HP-14/);
    assert.match(checklistMd, /MacBook Air 1440x800/);
    assert.match(checklistMd, /animationGhostingOrBlackLine/);
    assert.match(checklistMd, /zodiac capture rule/);
    assert.match(checklistMd, /WebP Sheet \+ CSS Steps animation/);
    assert.match(checklistMd, /manualRun\.manualRunSessionId/);
    assert.match(checklistMd, /allArtifactsFromSameRunConfirmed/);
    assert.match(checklistMd, /"zodiacWildCaptureBlocked": true/);
    assert.match(checklistMd, /"zeroGifRuntimeConfirmed": true/);
    assert.match(checklistMd, /"oversizedShopOrGachaLayout": false/);
    assert.match(checklistMd, /"animationGhostingOrBlackLine": false/);
    assert.match(checklistMd, /"caseReviews": \{/);
    assert.match(checklistMd, /"E2E-PP-HP-01": \{/);
    assert.match(checklistMd, /"artifactSha256": "<sha256 of the reviewed artifact>"/);
    assert.match(checklistMd, /Launch readiness caseReview note/);
    assert.match(checklistMd, /Required artifact basename: `E2E-PP-HP-01`/);
    assert.match(checklistMd, /#### Plan Checkpoints/);
    assert.match(checklistMd, /\*\*前置\*\*/);
    assert.match(checklistMd, /手机号 13800000001 不存在于 DB/);
    assert.match(checklistMd, /\*\*步骤\*\*/);
    assert.match(checklistMd, /访问 `\/register`/);
    assert.match(checklistMd, /\*\*期望\*\*/);
    assert.match(checklistMd, /路由跳到 `\/home`/);
    assert.match(checklistMd, /\*\*回归断言\*\*/);
    assert.match(checklistMd, /注册不应顺带写入 user_pets/);
    assert.match(checklistMd, /#### Operator Sign-Off/);
    assert.match(checklistMd, /animation-reviewed/);
    assert.match(checklistMd, /require-artifacts/);
    assert.equal(checklistPayload.readinessReviewMatrix.length, 16);
    assert.deepEqual(
      checklistPayload.readinessReviewMatrix.find(item => item.key === 'animationGhostingOrBlackLine').cases,
      ['E2E-PP-HP-02', 'E2E-PP-HP-06', 'E2E-PP-HP-09', 'E2E-PP-HP-11', 'E2E-PP-HP-14'],
    );
    await writeFile(operatorChecklist, '# Custom manual checklist\n\nOperator filled notes stay here.\n');

    const result = await runScript([
      '--operator', 'NG',
      '--url', 'https://qwish.example.com',
      '--browser', 'Chrome 126 / MacBook Air',
      '--operator-checklist', operatorChecklist,
      '--all-pass',
      '--animation-reviewed',
      '--rewards-reviewed',
      '--feel-reviewed',
      '--artifact-dir', artifactDir,
      '--require-artifacts',
      '--notes', 'manual launch pass',
      '--report', report,
      '--json',
    ]);
    assert.equal(result.code, 0, result.stderr);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, true);
    assert.equal(payload.happyPathPassed, 15);
    assert.equal(payload.happyPathFailed, 0);
    assert.equal(payload.happyPathMissing, 0);
    assert.equal(payload.manualReview.animationReviewed, true);
    assert.equal(payload.manualReview.rewardsReviewed, true);
    assert.equal(payload.manualReview.feelReviewed, true);
    assert.equal(payload.publicUrl.hostname, 'qwish.example.com');
    assert.equal(payload.publicUrl.classification, 'public-domain');
    assert.equal(payload.publicUrl.productionReady, true);
    assert.equal(payload.artifactsSatisfied, true);
    assert.equal(payload.launchReadiness.ok, true);
    assert.equal(payload.launchReadiness.manualRun.manualRunSessionId, 'manual-run-20260605-0420');
    assert.equal(payload.launchReadiness.manualRun.appCommit, 'abcdef1234567890');
    assert.equal(payload.launchReadiness.manualRun.allCasesFromSameRunConfirmed, true);
    assert.equal(payload.launchReadiness.manualRun.allArtifactsFromSameRunConfirmed, true);
    assert.equal(payload.readinessReviewMatrix.length, 16);
    assert.deepEqual(
      payload.readinessReviewMatrix.find(item => item.key === 'shopGachaMacBookAirFitConfirmed').cases,
      ['E2E-PP-HP-14'],
    );
    assert.equal(payload.launchReadiness.checks.zodiacWildCaptureBlocked, true);
    assert.equal(payload.launchReadiness.checks.webpSheetCssStepsConfirmed, true);
    assert.equal(payload.launchReadiness.defects.animationGhostingOrBlackLine, false);
    assert.equal(payload.launchReadiness.caseReviews['E2E-PP-HP-01'].passed, true);
    assert.equal(payload.launchReadiness.caseReviews['E2E-PP-HP-01'].artifactReviewed, true);
    assert.equal(
      payload.launchReadiness.caseReviews['E2E-PP-HP-01'].artifactSha256,
      payload.artifacts['E2E-PP-HP-01'].sha256,
    );
    assert.match(payload.launchReadiness.caseReviews['E2E-PP-HP-01'].operatorNote, /manually reviewed/);
    assert.equal(payload.requireArtifacts, true);
    assert.equal(payload.missingArtifacts.length, 0);
    assert.equal(payload.invalidArtifacts.length, 0);
    assert.equal(payload.duplicateArtifacts.length, 0);
    assert.equal(payload.artifactManifest.ok, true);
    assert.equal(payload.artifactManifest.requiredCases, 15);
    assert.equal(payload.artifacts['E2E-PP-HP-01'].exists, true);
    assert.equal(payload.artifacts['E2E-PP-HP-01'].valid, true);
    assert.equal(payload.artifacts['E2E-PP-HP-01'].checkedCandidates[0].extension, '.png');
    assert.equal(payload.artifacts['E2E-PP-HP-01'].checkedCandidates[0].mediaType, 'image');
    assert.equal(payload.artifacts['E2E-PP-HP-01'].checkedCandidates[0].dimensionsOk, true);
    assert.equal(payload.artifacts['E2E-PP-HP-01'].checkedCandidates[0].width >= 320, true);
    assert.equal(payload.artifacts['E2E-PP-HP-01'].checkedCandidates[0].height >= 240, true);
    assert.equal(payload.artifacts['E2E-PP-HP-01'].bytes > 0, true);
    assert.equal(payload.artifacts['E2E-PP-HP-01'].expectedBasename, 'E2E-PP-HP-01');
    assert.equal(payload.checklist.satisfiedByThisEvidence, true);
    assert.equal(payload.cases.length, 15);
    assert.equal(payload.cases[0].id, 'E2E-PP-HP-01');
    assert.equal(payload.operatorChecklist, operatorChecklist);
    assert.equal(payload.operatorChecklistResult.written, false);
    assert.equal(payload.operatorChecklistResult.preserved, true);
    assert.equal(
      await readFile(operatorChecklist, 'utf8'),
      '# Custom manual checklist\n\nOperator filled notes stay here.\n',
    );

    const saved = JSON.parse(await readFile(report, 'utf8'));
    assert.equal(saved.ok, true);
    assert.equal(saved.artifactManifest.ok, true);
    assert.equal(saved.artifactsSatisfied, true);
    assert.equal(saved.publicUrl.productionReady, true);
    assert.equal(saved.launchReadiness.ok, true);
    assert.equal(saved.cases.length, 15);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('manual E2E evidence refuses temporary tunnel URLs even with valid artifacts and readiness', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-manual-e2e-temporary-url-'));
  const artifactDir = path.join(dir, 'manual-e2e-artifacts-2026-06-05');
  try {
    await mkdir(artifactDir, { recursive: true });
    const reviewPngFixture = await readFile(validReviewPng);
    await Promise.all(Array.from({ length: 15 }, (_, index) => {
      const id = `E2E-PP-HP-${String(index + 1).padStart(2, '0')}`;
      return writeFile(path.join(artifactDir, `${id}.png`), Buffer.concat([reviewPngFixture, Buffer.from(`\ncase:${id}\n`)]));
    }));
    const readiness = await validLaunchReadiness(artifactDir);
    readiness.url = 'https://demo.loca.lt';
    readiness.manualRun.testedUrl = 'https://demo.loca.lt';
    await writeFile(
      path.join(artifactDir, 'manual-e2e-launch-readiness.json'),
      `${JSON.stringify(readiness, null, 2)}\n`,
    );

    const result = await runScript([
      '--operator', 'NG',
      '--url', 'https://demo.loca.lt',
      '--browser', 'Chrome 126 / MacBook Air',
      '--all-pass',
      '--animation-reviewed',
      '--rewards-reviewed',
      '--feel-reviewed',
      '--artifact-dir', artifactDir,
      '--require-artifacts',
      '--json',
    ]);

    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.checklist.satisfiedByThisEvidence, false);
    assert.equal(payload.artifactsSatisfied, true);
    assert.equal(payload.launchReadiness.ok, true);
    assert.equal(payload.publicUrl.hostname, 'demo.loca.lt');
    assert.equal(payload.publicUrl.temporaryTunnel, true);
    assert.equal(payload.publicUrl.classification, 'temporary-tunnel');
    assert.equal(payload.publicUrl.productionReady, false);
    assert.match(payload.errors.join('\n'), /temporary tunnel/);
    assert.match(payload.errors.join('\n'), /final public production domain/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('manual E2E evidence refuses launch readiness without same-run manual metadata', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-manual-e2e-run-metadata-'));
  const artifactDir = path.join(dir, 'manual-e2e-artifacts-2026-06-05');
  try {
    await mkdir(artifactDir, { recursive: true });
    const reviewPngFixture = await readFile(validReviewPng);
    await Promise.all(Array.from({ length: 15 }, (_, index) => {
      const id = `E2E-PP-HP-${String(index + 1).padStart(2, '0')}`;
      return writeFile(path.join(artifactDir, `${id}.png`), Buffer.concat([reviewPngFixture, Buffer.from(`\ncase:${id}\n`)]));
    }));
    await writeLaunchReadiness(artifactDir, {
      manualRun: {
        manualRunSessionId: '<fill later>',
        testedUrl: 'https://other.example.test',
        browser: 'Chrome 126 / Other Device',
        deviceProfile: 'todo',
        appCommit: '<git commit hash>',
        accountPool: ['sample'],
        startedAt: 'not a date',
        completedAt: '2026-06-05T03:00:00.000Z',
        allCasesFromSameRunConfirmed: false,
        allArtifactsFromSameRunConfirmed: false,
      },
    });

    const result = await runScript([
      '--operator', 'NG',
      '--url', 'https://qwish.example.com',
      '--browser', 'Chrome 126 / MacBook Air',
      '--all-pass',
      '--animation-reviewed',
      '--rewards-reviewed',
      '--feel-reviewed',
      '--artifact-dir', artifactDir,
      '--require-artifacts',
      '--json',
    ]);

    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.artifactsSatisfied, true);
    assert.equal(payload.launchReadiness.present, true);
    assert.equal(payload.launchReadiness.ok, false);
    assert.match(payload.launchReadiness.errors.join('\n'), /manualRun\.manualRunSessionId/);
    assert.match(payload.launchReadiness.errors.join('\n'), /manualRun\.testedUrl/);
    assert.match(payload.launchReadiness.errors.join('\n'), /manualRun\.browser/);
    assert.match(payload.launchReadiness.errors.join('\n'), /manualRun\.deviceProfile/);
    assert.match(payload.launchReadiness.errors.join('\n'), /manualRun\.appCommit/);
    assert.match(payload.launchReadiness.errors.join('\n'), /manualRun\.accountPool/);
    assert.match(payload.launchReadiness.errors.join('\n'), /manualRun\.startedAt/);
    assert.match(payload.launchReadiness.errors.join('\n'), /manualRun\.allCasesFromSameRunConfirmed/);
    assert.match(payload.launchReadiness.errors.join('\n'), /manualRun\.allArtifactsFromSameRunConfirmed/);
    assert.match(payload.errors.join('\n'), /launch readiness attestation failed/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('manual E2E evidence refuses reused artifact files with duplicate hashes across cases', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-manual-e2e-duplicate-artifacts-'));
  const artifactDir = path.join(dir, 'manual-e2e-artifacts-2026-06-05');
  try {
    await mkdir(artifactDir, { recursive: true });
    const reviewPngFixture = await readFile(validReviewPng);
    await Promise.all(Array.from({ length: 15 }, (_, index) => {
      const id = `E2E-PP-HP-${String(index + 1).padStart(2, '0')}`;
      return writeFile(path.join(artifactDir, `${id}.png`), reviewPngFixture);
    }));
    const result = await runScript([
      '--operator', 'NG',
      '--url', 'https://qwish.example.com',
      '--browser', 'Chrome 126',
      '--all-pass',
      '--animation-reviewed',
      '--rewards-reviewed',
      '--feel-reviewed',
      '--artifact-dir', artifactDir,
      '--require-artifacts',
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.artifactsSatisfied, false);
    assert.equal(payload.missingArtifacts.length, 0);
    assert.equal(payload.invalidArtifacts.length, 0);
    assert.equal(payload.duplicateArtifacts.length, 1);
    assert.equal(payload.duplicateArtifacts[0].length, 15);
    assert.match(payload.artifacts['E2E-PP-HP-01'].sha256, /^[a-f0-9]{64}$/);
    assert.match(payload.errors.join('\n'), /duplicate Happy Path artifacts/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('manual E2E evidence refuses launch readiness attestation that reports launch-blocking gameplay defects', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-manual-e2e-readiness-defects-'));
  const artifactDir = path.join(dir, 'manual-e2e-artifacts-2026-06-05');
  try {
    await mkdir(artifactDir, { recursive: true });
    const reviewPngFixture = await readFile(validReviewPng);
    await Promise.all(Array.from({ length: 15 }, (_, index) => {
      const id = `E2E-PP-HP-${String(index + 1).padStart(2, '0')}`;
      return writeFile(path.join(artifactDir, `${id}.png`), Buffer.concat([reviewPngFixture, Buffer.from(`\ncase:${id}\n`)]));
    }));
    const readiness = await validLaunchReadiness(artifactDir);
    await writeLaunchReadiness(artifactDir, {
      checks: {
        ...readiness.checks,
        zodiacWildCaptureBlocked: false,
        webpSheetCssStepsConfirmed: false,
      },
      defects: {
        ...readiness.defects,
        zodiacWildCaptureAllowed: true,
        gifRuntimeDependency: true,
        animationGhostingOrBlackLine: true,
      },
    });

    const result = await runScript([
      '--operator', 'NG',
      '--url', 'https://qwish.example.com',
      '--browser', 'Chrome 126 / MacBook Air',
      '--all-pass',
      '--animation-reviewed',
      '--rewards-reviewed',
      '--feel-reviewed',
      '--artifact-dir', artifactDir,
      '--require-artifacts',
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.artifactsSatisfied, true);
    assert.equal(payload.launchReadiness.present, true);
    assert.equal(payload.launchReadiness.ok, false);
    assert.match(payload.launchReadiness.errors.join('\n'), /zodiacWildCaptureBlocked/);
    assert.match(payload.launchReadiness.errors.join('\n'), /webpSheetCssStepsConfirmed/);
    assert.match(payload.launchReadiness.errors.join('\n'), /zodiacWildCaptureAllowed/);
    assert.match(payload.launchReadiness.errors.join('\n'), /gifRuntimeDependency/);
    assert.match(payload.launchReadiness.errors.join('\n'), /animationGhostingOrBlackLine/);
    assert.match(payload.errors.join('\n'), /launch readiness attestation failed/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('manual E2E evidence refuses launch readiness without per-case artifact-bound review notes', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-manual-e2e-case-reviews-'));
  const artifactDir = path.join(dir, 'manual-e2e-artifacts-2026-06-05');
  try {
    await mkdir(artifactDir, { recursive: true });
    const reviewPngFixture = await readFile(validReviewPng);
    await Promise.all(Array.from({ length: 15 }, (_, index) => {
      const id = `E2E-PP-HP-${String(index + 1).padStart(2, '0')}`;
      return writeFile(path.join(artifactDir, `${id}.png`), Buffer.concat([reviewPngFixture, Buffer.from(`\ncase:${id}\n`)]));
    }));
    const readiness = await validLaunchReadiness(artifactDir);
    delete readiness.caseReviews['E2E-PP-HP-02'];
    readiness.caseReviews['E2E-PP-HP-03'].artifactSha256 = 'not-the-reviewed-artifact';
    readiness.caseReviews['E2E-PP-HP-04'].operatorNote = 'too short';
    readiness.caseReviews['E2E-PP-HP-05'].artifactReviewed = false;
    await writeFile(
      path.join(artifactDir, 'manual-e2e-launch-readiness.json'),
      `${JSON.stringify(readiness, null, 2)}\n`,
    );

    const result = await runScript([
      '--operator', 'NG',
      '--url', 'https://qwish.example.com',
      '--browser', 'Chrome 126 / MacBook Air',
      '--all-pass',
      '--animation-reviewed',
      '--rewards-reviewed',
      '--feel-reviewed',
      '--artifact-dir', artifactDir,
      '--require-artifacts',
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.artifactsSatisfied, true);
    assert.equal(payload.launchReadiness.ok, false);
    assert.match(payload.launchReadiness.errors.join('\n'), /E2E-PP-HP-02 caseReview is required/);
    assert.match(payload.launchReadiness.errors.join('\n'), /E2E-PP-HP-03 caseReview\.artifactSha256 must match/);
    assert.match(payload.launchReadiness.errors.join('\n'), /E2E-PP-HP-04 caseReview\.operatorNote/);
    assert.match(payload.launchReadiness.errors.join('\n'), /E2E-PP-HP-05 caseReview\.artifactReviewed must be true/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('manual E2E evidence refuses placeholder artifact files without image or video signatures', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-manual-e2e-placeholder-artifacts-'));
  const artifactDir = path.join(dir, 'manual-e2e-artifacts-2026-06-05');
  try {
    await mkdir(artifactDir, { recursive: true });
    await Promise.all(Array.from({ length: 15 }, (_, index) => {
      const id = `E2E-PP-HP-${String(index + 1).padStart(2, '0')}`;
      return writeFile(path.join(artifactDir, `${id}.png`), 'artifact placeholder');
    }));
    const result = await runScript([
      '--operator', 'NG',
      '--url', 'https://qwish.example.com',
      '--browser', 'Chrome 126',
      '--all-pass',
      '--animation-reviewed',
      '--rewards-reviewed',
      '--feel-reviewed',
      '--artifact-dir', artifactDir,
      '--require-artifacts',
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.artifactsSatisfied, false);
    assert.equal(payload.missingArtifacts.length, 0);
    assert.equal(payload.invalidArtifacts.length, 15);
    assert.equal(payload.artifacts['E2E-PP-HP-01'].exists, true);
    assert.equal(payload.artifacts['E2E-PP-HP-01'].valid, false);
    assert.match(payload.artifacts['E2E-PP-HP-01'].error, /PNG signature/);
    assert.match(payload.errors.join('\n'), /invalid Happy Path artifacts/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('manual E2E evidence refuses tiny image artifacts that cannot be visually reviewed', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-manual-e2e-tiny-artifacts-'));
  const artifactDir = path.join(dir, 'manual-e2e-artifacts-2026-06-05');
  try {
    await mkdir(artifactDir, { recursive: true });
    await Promise.all(Array.from({ length: 15 }, (_, index) => {
      const id = `E2E-PP-HP-${String(index + 1).padStart(2, '0')}`;
      return writeFile(path.join(artifactDir, `${id}.png`), tinyPngFixture());
    }));
    const result = await runScript([
      '--operator', 'NG',
      '--url', 'https://qwish.example.com',
      '--browser', 'Chrome 126',
      '--all-pass',
      '--animation-reviewed',
      '--rewards-reviewed',
      '--feel-reviewed',
      '--artifact-dir', artifactDir,
      '--require-artifacts',
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.artifactsSatisfied, false);
    assert.equal(payload.missingArtifacts.length, 0);
    assert.equal(payload.invalidArtifacts.length, 15);
    assert.equal(payload.artifacts['E2E-PP-HP-01'].exists, true);
    assert.equal(payload.artifacts['E2E-PP-HP-01'].valid, false);
    assert.equal(payload.artifacts['E2E-PP-HP-01'].mediaType, 'image');
    assert.equal(payload.artifacts['E2E-PP-HP-01'].width, 1);
    assert.equal(payload.artifacts['E2E-PP-HP-01'].height, 1);
    assert.equal(payload.artifacts['E2E-PP-HP-01'].dimensionsOk, false);
    assert.match(payload.artifacts['E2E-PP-HP-01'].error, /too small/);
    assert.match(payload.errors.join('\n'), /invalid Happy Path artifacts/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('manual E2E evidence refuses all-pass when required artifacts are missing', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-manual-e2e-missing-artifacts-'));
  try {
    const result = await runScript([
      '--operator', 'NG',
      '--url', 'https://qwish.example.com',
      '--browser', 'Chrome 126',
      '--all-pass',
      '--animation-reviewed',
      '--rewards-reviewed',
      '--feel-reviewed',
      '--artifact-dir', dir,
      '--require-artifacts',
      '--json',
    ]);
    assert.notEqual(result.code, 0);
    const payload = JSON.parse(result.stdout);
    assert.equal(payload.ok, false);
    assert.equal(payload.artifactsSatisfied, false);
    assert.equal(payload.missingArtifacts.length, 15);
    assert.match(payload.errors.join('\n'), /missing Happy Path artifacts/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('manual E2E evidence refuses all-pass without animation/reward/feel review', async () => {
  const result = await runScript([
    '--operator', 'NG',
    '--url', 'https://qwish.example.com',
    '--browser', 'Chrome 126',
    '--all-pass',
    '--json',
  ]);
  assert.notEqual(result.code, 0);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.ok, false);
  assert.equal(payload.happyPathPassed, 15);
  assert.equal(payload.checklist.satisfiedByThisEvidence, false);
  assert.match(payload.errors.join('\n'), /animation/);
  assert.match(payload.errors.join('\n'), /reward/);
  assert.match(payload.errors.join('\n'), /feel/);
});
