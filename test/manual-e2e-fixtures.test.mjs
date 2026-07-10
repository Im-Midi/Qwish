import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';

const root = path.resolve(import.meta.dirname, '..');

async function runFixtures(args) {
  const child = spawn(process.execPath, ['scripts/prepare-manual-e2e-fixtures.mjs', ...args], {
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

function minimalDb() {
  return {
    users: [
      {
        id: 1,
        username: 'existing_user',
        passwordHash: '$2a$10$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        role: 'student',
        phone: '13900000000',
        pokemon: [],
        bag: [],
        createdAt: '2026-06-05T00:00:00.000Z',
      },
    ],
  };
}

test('manual E2E fixtures script prepares QA accounts without replacing manual evidence', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const runbook = await readFile(path.join(root, 'docs/OPERATIONS_RUNBOOK.md'), 'utf8');
  const checklist = await readFile(path.join(root, 'docs/LAUNCH_CHECKLIST.md'), 'utf8');
  const queueScript = await readFile(path.join(root, 'scripts/prepare-launch-unblock-queue.mjs'), 'utf8');
  const evidencePackScript = await readFile(path.join(root, 'scripts/prepare-launch-evidence-pack.mjs'), 'utf8');

  assert.equal(pkg.scripts['prelaunch:manual-e2e-fixtures'], 'node scripts/prepare-manual-e2e-fixtures.mjs');
  assert.match(runbook, /prelaunch:manual-e2e-fixtures/);
  assert.match(runbook, /13800000001/);
  assert.match(runbook, /12 生肖 `fusionOnly` 宠物/);
  assert.match(runbook, /hpReadinessSummary/);
  assert.match(runbook, /17\/17 通过/);
  assert.match(checklist, /manual-e2e-fixtures/);
  assert.match(checklist, /hpReadinessSummary/);
  assert.match(queueScript, /manual-e2e-fixtures/);
  assert.match(queueScript, /Manual E2E fixture readiness/);
  assert.match(evidencePackScript, /manual-e2e-fixtures/);

  const help = await runFixtures(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /prepare-manual-e2e-fixtures\.mjs/);
  assert.match(help.stdout, /--apply/);

  const dir = await mkdtemp(path.join(os.tmpdir(), 'pet-paradise-manual-e2e-fixtures-'));
  const dbFile = path.join(dir, 'db.json');
  const dryReport = path.join(dir, 'dry-run-report.json');
  const applyReport = path.join(dir, 'apply-report.json');
  try {
    const before = `${JSON.stringify(minimalDb(), null, 2)}\n`;
    await writeFile(dbFile, before);

    const dryRun = await runFixtures([
      '--db-file', dbFile,
      '--report', dryReport,
      '--json',
    ]);
    assert.equal(dryRun.code, 0, dryRun.stderr);
    const dryPayload = JSON.parse(dryRun.stdout);
    assert.equal(dryPayload.ok, true);
    assert.equal(dryPayload.mode, 'dry-run');
    assert.equal(dryPayload.writesDb, false);
    assert.equal(dryPayload.reservedNewUserPhoneAbsentAfterPrepare, true);
    assert.equal(dryPayload.invariants.replacesManualEvidence, false);
    assert.equal(dryPayload.invariants.replacesManualSignoff, false);
    assert.equal(dryPayload.invariants.zodiacPetsInFixtures, 0);
    assert.equal(dryPayload.hpCoverage.length, 15);
    assert.equal(dryPayload.hpReadinessSummary.failed, 0);
    assert.equal(dryPayload.hpReadinessSummary.passed, dryPayload.hpReadinessSummary.total);
    assert.equal(dryPayload.hpReadinessChecks.filter(check => /^E2E-PP-HP-\d{2}$/.test(check.id)).length, 15);
    assert.equal(dryPayload.hpReadinessChecks.find(check => check.id === 'E2E-PP-HP-01').ok, true);
    assert.equal(dryPayload.hpReadinessChecks.find(check => check.id === 'E2E-PP-HP-03').details.activePet.level, 1);
    assert.equal(dryPayload.hpReadinessChecks.find(check => check.id === 'E2E-PP-HP-04').details.wrongBookCount, 3);
    assert.equal(dryPayload.hpReadinessChecks.find(check => check.id === 'E2E-PP-HP-10').details.collisionUsername, '小明');
    assert.equal(dryPayload.hpReadinessChecks.find(check => check.id === 'E2E-PP-HP-11').details.creatureTotal, 438);
    assert.equal(dryPayload.hpReadinessChecks.find(check => check.id === 'cross-cutting-zodiac').details.violations.length, 0);
    assert.equal(dryPayload.changes.find(change => change.username === 'qa_bound_001').pokemonCount, 5);
    assert.equal(await readFile(dbFile, 'utf8'), before);
    const dryReportPayload = JSON.parse(await readFile(dryReport, 'utf8'));
    assert.equal(dryReportPayload.ok, true);
    assert.doesNotMatch(await readFile(dryReport, 'utf8'), /"password"\s*:\s*"Test123!"/);

    const applied = await runFixtures([
      '--db-file', dbFile,
      '--apply',
      '--report', applyReport,
      '--json',
    ]);
    assert.equal(applied.code, 0, applied.stderr);
    const appliedPayload = JSON.parse(applied.stdout);
    assert.equal(appliedPayload.ok, true);
    assert.equal(appliedPayload.mode, 'apply');
    assert.equal(appliedPayload.writesDb, true);
    assert.equal(appliedPayload.usersAfter, 6);
    assert.equal(appliedPayload.nextUserIdAfter, 7);
    assert.equal(appliedPayload.hpReadinessSummary.failed, 0);

    const db = JSON.parse(await readFile(dbFile, 'utf8'));
    const usersByName = new Map(db.users.map(user => [user.username, user]));
    assert.equal(usersByName.has('qa_new_001'), true);
    assert.equal(usersByName.has('qa_bound_001'), true);
    assert.equal(usersByName.has('qa_endgame_001'), true);
    assert.equal(usersByName.has('qa_teacher_001'), true);
    assert.equal(usersByName.has('小明'), true);
    assert.equal(db.users.some(user => user.phone === '13800000001'), false);
    assert.equal(db.nextUserId, 7);

    const bound = usersByName.get('qa_bound_001');
    const endgame = usersByName.get('qa_endgame_001');
    const teacher = usersByName.get('qa_teacher_001');
    assert.equal(bound.phone, '13800000002');
    assert.equal(bound.pokemon.length, 5);
    assert.equal(bound.pokemon.filter(pet => pet.active).length, 1);
    assert.equal(bound.pokemon.find(pet => pet.active).level, 1);
    assert.equal(bound.pokemon.find(pet => pet.active).exp, 0);
    assert.equal(bound.learning.wrongBook.length, 3);
    assert.equal(bound.bag.some(item => item.name === 'poke-ball' && item.qty >= 1), true);
    assert.equal(Object.keys(bound.pokedex).length >= 5, true);
    assert.equal(endgame.pokemon.find(pet => pet.active).level >= 50, true);
    assert.equal(endgame.evolvedChallenge.failCount, 0);
    assert.equal(endgame.pathProgress.ruins.unlocked, true);
    assert.equal(teacher.position, 'teacher');
    assert.equal(await bcrypt.compare('Test123!', bound.passwordHash), true);
    assert.notEqual(bound.passwordHash, 'Test123!');

    const zodiacIds = new Set((JSON.parse(await readFile(path.join(root, 'server/data/creatures.json'), 'utf8')).creatures || [])
      .filter(creature => creature.fusionOnly || creature.isZodiacSpecial || creature.zodiac)
      .map(creature => Number(creature.id)));
    for (const user of [bound, endgame, teacher, usersByName.get('小明')]) {
      for (const pet of user.pokemon || []) {
        assert.equal(zodiacIds.has(Number(pet.pokemonId)), false, `${user.username} should not receive zodiac/fusion-only pet ${pet.pokemonId}`);
      }
    }

    const applyReportText = await readFile(applyReport, 'utf8');
    const applyReportPayload = JSON.parse(applyReportText);
    assert.equal(applyReportPayload.invariants.creatureTotal, 438);
    assert.equal(applyReportPayload.hpReadinessSummary.total >= 17, true);
    assert.equal(applyReportPayload.hpReadinessChecks.find(check => check.id === 'E2E-PP-HP-12').details.signin.streak, 0);
    assert.equal(applyReportPayload.qaPasswordRedacted, true);
    assert.match(applyReportPayload.changes.map(change => change.username).join('\n'), /qa_bound_001/);
    assert.doesNotMatch(applyReportText, /"passwordHash"/);
    assert.doesNotMatch(applyReportText, /"Test123!"/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
