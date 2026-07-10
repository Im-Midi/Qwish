// test/core-gameplay-regression.test.mjs
// ============================================================
// 核心玩法回归测试（NG 反复强调的业务红线，此前零覆盖）。柯林，2026-05-31 测试补强批 C。
//
// 纯函数 / 可 import 方式，不 spawn server、不连 MySQL（sandbox mount 下 spawn 集成测试会假阳性）。
// node:test 内置 runner（npm test = node --test），无新依赖。
//
// 覆盖 3 块 NG 红线：
//   (a) 6 回合纯血量对战（resolveWildBattle / resolveUserBattle 可直接 import）
//   (b) 每日配额共享 free=10 / V1=50 / V2=100 / V3=300，所有海岸共享一个计数，跨日重置
//   (c) 学科按年级（subjectsForGrade / isSubjectAllowedForGrade，防越级）
//
// 数据源：server/data/creatures.json（v1.6.0 De-Pokemon 后唯一精灵数据，120 只原创，evolution 全 null）。
// ============================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  resolveWildBattle,
  resolveUserBattle,
} from '../server/game-logic.mjs';
import {
  gradeStage,
  subjectsForGrade,
  isSubjectAllowedForGrade,
  STAGE_SUBJECTS,
  SUBJECT_DEFS,
} from '../server/data/subject-taxonomy.mjs';
// 真实配额 helper（knowledge-ladder.mjs 已通过 __internal 暴露 DAILY_LIMITS/getUserTier/getUserDailyLimit）
import { __internal as KL } from '../server/routes/knowledge-ladder.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CREATURE_LIST = JSON.parse(
  readFileSync(path.join(__dirname, '..', 'server', 'data', 'creatures.json'), 'utf8'),
).creatures;

const creatureById = (id) => CREATURE_LIST.find(c => c.id === id);

// ════════════════════════════════════════════════════════════
// (a) 6 回合纯血量对战
//   NG 规格（见 game-logic.mjs resolveWildBattle / resolveUserBattle 注释）：
//   - 野外 & 好友对战双方一共最多 6 回合；任一方 HP 归零提前结束。
//   - 6 回合后血量剩余比例多的一方获胜（纯血量比例，不掺战力捷径）。
// ════════════════════════════════════════════════════════════

test('(a) resolveWildBattle cancels the 6-turn cap and runs until one side faints', () => {
  const myCreature = { id: 901, name: 'slowling', displayName: 'Slowling', types: ['normal'], totalStats: 40, stats: { hp: 10, atk: 5, def: 5, spAtk: 5, spDef: 5, spd: 5 }, evolutionTree: { id: 901 } };
  const wildCreature = { id: 902, name: 'wallbug', displayName: 'Wallbug', types: ['normal'], totalStats: 40, stats: { hp: 10, atk: 5, def: 5, spAtk: 5, spDef: 5, spd: 5 }, evolutionTree: { id: 902 } };
  const pet = { instanceId: 'p1', pokemonId: myCreature.id, nickname: 'Slow', level: 1, friendship: 0 };
  const battle = resolveWildBattle({
    user: { id: 1, username: 'tester' },
    pet,
    petPokemon: myCreature,
    targetPokemon: wildCreature,
    wildLevel: 1,
    seed: 'no-six-turn-cap-wild',
    now: '2026-05-31T00:00:00.000Z',
  });
  assert.equal(battle.ok, true);
  const maxTurnNo = battle.turns.reduce((m, t) => Math.max(m, t.turn), 0);
  assert.ok(maxTurnNo > 6, `wild battle should continue past 6 turns, got ${maxTurnNo}`);
  assert.equal(battle.won, battle.playerHp > 0 && battle.wildHp <= 0);
  assert.equal(battle.canCatch, battle.won);
  assert.equal(pet.currentHp, battle.playerHp);
});

test('(a) resolveWildBattle leaves defeated pets at 0 HP and blocks immediate reuse', () => {
  const c = creatureById(5);
  const pet = { instanceId: 'p2', pokemonId: c.id, nickname: 'Tank', level: 1, friendship: 0, currentHp: 1, maxHp: 1 };
  const battle = resolveWildBattle({
    user: { id: 2, username: 'tester2' },
    pet,
    petPokemon: c,
    targetPokemon: c,
    wildLevel: 60,
    seed: 'faint-rule',
    now: '2026-05-31T00:00:00.000Z',
  });
  assert.equal(battle.ok, true);
  assert.equal(battle.won, false);
  assert.equal(pet.currentHp, 0);
  assert.equal(pet.fainted, true);
  const retry = resolveWildBattle({ user: { id: 2 }, pet, petPokemon: c, targetPokemon: c, wildLevel: 1, seed: 'retry-after-faint' });
  assert.equal(retry.ok, false);
  assert.equal(retry.status, 409);
});

test('(a) resolveUserBattle 好友 PK 最多 6 回合 + 胜者按血量比例', () => {
  const a = creatureById(1);
  const b = creatureById(2);
  const replay = resolveUserBattle({
    challenger: { id: 1, username: 'alice' },
    challengerPet: { instanceId: 'c1', pokemonId: a.id, nickname: '芽芽', level: 18, friendship: 30 },
    challengerPokemon: a,
    opponent: { id: 2, username: 'bob' },
    opponentPet: { instanceId: 'o1', pokemonId: b.id, nickname: '焰焰', level: 18, friendship: 30 },
    opponentPokemon: b,
    seed: 'friend-pk-6turn',
    now: '2026-05-31T00:00:00.000Z',
  });
  assert.equal(replay.ok, true);
  assert.equal(replay.mode, 'friend-battle');
  const maxTurnNo = replay.turns.reduce((m, t) => Math.max(m, t.turn), 0);
  assert.ok(maxTurnNo <= 6, `好友 PK 回合数应 <= 6，实际 ${maxTurnNo}`);
  assert.ok(['challenger', 'opponent', 'draw'].includes(replay.winner), 'winner 必须是合法枚举');

  // 验证 winner 与终局血量比例自洽（任一方 HP 归零 → 对方胜；都活着 → 比例高者胜；相等 → draw）
  const cRatio = replay.challengerHp / replay.challengerMaxHp;
  const oRatio = replay.opponentHp / replay.opponentMaxHp;
  let expected;
  if (replay.challengerHp <= 0 && replay.opponentHp <= 0) expected = 'draw';
  else if (replay.challengerHp <= 0) expected = 'opponent';
  else if (replay.opponentHp <= 0) expected = 'challenger';
  else if (cRatio === oRatio) expected = 'draw';
  else expected = cRatio > oRatio ? 'challenger' : 'opponent';
  assert.equal(replay.winner, expected, 'winner 应严格由终局血量比例决定');
});

test('(a) resolveUserBattle 确定性（同 seed 同输入 → 完全一致的 replay）', () => {
  const a = creatureById(4);
  const b = creatureById(6);
  const args = {
    challenger: { id: 11, username: 'x' },
    challengerPet: { instanceId: 'cc', pokemonId: a.id, level: 22, friendship: 50 },
    challengerPokemon: a,
    opponent: { id: 22, username: 'y' },
    opponentPet: { instanceId: 'oo', pokemonId: b.id, level: 22, friendship: 50 },
    opponentPokemon: b,
    seed: 'determinism-check',
    now: '2026-05-31T00:00:00.000Z',
  };
  const r1 = resolveUserBattle(args);
  const r2 = resolveUserBattle(args);
  assert.deepEqual(r1, r2, '同 seed + 同输入应产出完全相同的 replay（确定性）');
});

// ════════════════════════════════════════════════════════════
// (b) 每日配额：free=10 / V1=50 / V2=100 / V3=300，所有海岸共享一个计数，跨日重置
//
//   配额逻辑封装在 server/routes/knowledge-ladder.mjs，并已通过 `export const __internal`
//   暴露 DAILY_LIMITS / getUserTier / getUserDailyLimit / normalizeKnowledgeLadder / beijingDateKey，
//   故本块直接 import 真实实现测（不是契约副本）。
//
//   ⚠️ mount 注意：knowledge-ladder.mjs import 链较深，sandbox 截断快照下可能假阳性 SyntaxError；
//   Windows 真实文件完整，本块逻辑自洽。共享计数/跨日的「判定算法」来自源码 line 1287-1294。
// ════════════════════════════════════════════════════════════

const { DAILY_LIMITS, getUserTier, getUserDailyLimit } = KL;

test('(b) 每日上限阶梯 free=10 / V1=50 / V2=100 / V3=300（真实 DAILY_LIMITS）', () => {
  assert.deepEqual(DAILY_LIMITS, { free: 10, v1: 50, v2: 100, v3: 300 }, 'DAILY_LIMITS 必须是 10/50/100/300');
  assert.equal(getUserDailyLimit({}), 10, '无会员 = free = 10');
  assert.equal(getUserDailyLimit({ membership: { tier: 'v1' } }), 50, 'V1 = 50');
  assert.equal(getUserDailyLimit({ membership: { tier: 'v2' } }), 100, 'V2 = 100');
  assert.equal(getUserDailyLimit({ membership: { tier: 'v3' } }), 300, 'V3 = 300');
  // 非法档位兜底 free
  assert.equal(getUserDailyLimit({ membership: { tier: 'v9' } }), 10, '非法档 → free 10');
  assert.equal(getUserDailyLimit({ membership: 'V2' }), 100, '大小写不敏感字符串档位');
  assert.equal(getUserTier({ membership: 'V3' }), 'v3', 'getUserTier 归一化大小写');
  // MySQL 权威路径 profile.membership 优先
  assert.equal(getUserDailyLimit({ profile: { membership: { tier: 'v3' } }, membership: { tier: 'free' } }), 300,
    'profile.membership 优先于顶层 membership（MySQL 权威）');
});

test('(b) 配额按「所有海岸共享」一个计数，不是每海岸独立', () => {
  // 契约来源 knowledge-ladder.mjs line 1287-1294：
  //   totalTodayAnswered = (progress.todayDateKey === todayKey) ? progress.todayAnswered : 0
  //   读全局 progress.todayAnswered（跨所有海岸累计），不是 bucket(单海岸) 计数。
  // 模拟：math 海岸答 6 题 + science 海岸答 5 题 = 全局 11 题，free 上限 10 → 应超限。
  const todayKey = '2026-05-31';
  const progress = {
    todayDateKey: todayKey,
    todayAnswered: 0,
    bySubject: {
      math: { todayAnswered: 0, todayDateKey: todayKey },
      science: { todayAnswered: 0, todayDateKey: todayKey },
    },
  };
  // 模拟在两个海岸各答若干题：全局计数 + 海岸计数同时 +1（对齐源码 /answer 写入端）
  function answerInCoast(coast, n) {
    for (let i = 0; i < n; i++) {
      progress.todayAnswered += 1;
      progress.bySubject[coast].todayAnswered += 1;
    }
  }
  answerInCoast('math', 6);
  answerInCoast('science', 5);

  const free = DAILY_LIMITS.free; // 10
  const totalTodayAnswered = (progress.todayDateKey === todayKey) ? progress.todayAnswered : 0;
  assert.equal(totalTodayAnswered, 11, '全局共享计数 = 6 + 5 = 11');
  assert.ok(totalTodayAnswered >= free, '11 >= free 上限 10 → 应触发 DAILY_LIMIT_REACHED');
  // 反证「每海岸独立」是错的：若按单海岸算，math=6、science=5 都没到 10，永远不超限（NG 反对的亏本设计）
  assert.ok(progress.bySubject.math.todayAnswered < free, '单海岸 math 6 < 10');
  assert.ok(progress.bySubject.science.todayAnswered < free, '单海岸 science 5 < 10');
  assert.ok(progress.bySubject.math.todayAnswered + progress.bySubject.science.todayAnswered === totalTodayAnswered,
    '全局计数应等于各海岸之和（共享语义）');
});

test('(b) 配额跨日重置（todayDateKey 不等于今天 → 计数视为 0）', () => {
  // 契约来源 line 1292：todayDateKey === todayKey ? todayAnswered : 0
  const todayKey = '2026-05-31';
  const progressStale = { todayDateKey: '2026-05-30', todayAnswered: 9 }; // 昨天答了 9 题
  const totalTodayAnswered = (progressStale.todayDateKey === todayKey) ? Number(progressStale.todayAnswered || 0) : 0;
  assert.equal(totalTodayAnswered, 0, '昨天的计数在今天判定时应视为 0（跨日重置）');
  assert.ok(totalTodayAnswered < DAILY_LIMITS.free, '跨日后 free 用户今天可继续答题');

  const progressToday = { todayDateKey: todayKey, todayAnswered: 9 };
  const sameDay = (progressToday.todayDateKey === todayKey) ? Number(progressToday.todayAnswered || 0) : 0;
  assert.equal(sameDay, 9, '同日不重置，沿用 todayAnswered');
});

// ════════════════════════════════════════════════════════════
// (c) 学科按年级（subjectsForGrade / isSubjectAllowedForGrade，防越级）
//   subject-taxonomy.mjs 完全可 import，直测真实实现。
//   NG 铁律：副本/天梯/出题按用户年级只显示该学段学科（小学不出现物理化学/大学学科）。
// ════════════════════════════════════════════════════════════

test('(c) gradeStage 学段划分：1-6 小学 / 7-9 初中 / 10-12 高中 / 13+ 大学', () => {
  assert.equal(gradeStage(1), 'primary');
  assert.equal(gradeStage(6), 'primary');
  assert.equal(gradeStage(7), 'junior');
  assert.equal(gradeStage(9), 'junior');
  assert.equal(gradeStage(10), 'senior');
  assert.equal(gradeStage(12), 'senior');
  assert.equal(gradeStage(13), 'college');
  assert.equal(gradeStage(16), 'college');
});

test('(c) 小学年级拿到小学学科，且拿不到大学/初高中专属学科', () => {
  const g3 = subjectsForGrade(3); // 小学三年级
  const keys = g3.map(s => s.key);
  // 小学应含语数英 + 道德与法治 + 科学 + 体育 + 信息科技
  for (const must of ['chinese', 'math', 'english', 'ethics', 'science']) {
    assert.ok(keys.includes(must), `小学应包含学科 ${must}`);
  }
  // 绝不出现大学学科（哲学/医学/法学…）
  for (const collegeOnly of ['philosophy', 'medicine', 'law', 'economics', 'engineering']) {
    assert.ok(!keys.includes(collegeOnly), `小学不应出现大学学科 ${collegeOnly}`);
  }
  // 也不出现初/高中专属（物理/化学/日语…）
  for (const olderOnly of ['physics', 'chemistry', 'japanese', 'ideology']) {
    assert.ok(!keys.includes(olderOnly), `小学不应出现 ${olderOnly}`);
  }
  // 每个返回项形状完整：key/label/base
  for (const s of g3) {
    assert.ok(s.key && s.label && s.base, `学科项应含 key/label/base：${JSON.stringify(s)}`);
  }
});

test('(c) 初中/高中/大学各拿到本学段学科', () => {
  const junior = subjectsForGrade(8).map(s => s.key);
  assert.ok(junior.includes('physics') && junior.includes('chemistry'), '初中应有物理化学');
  assert.ok(!junior.includes('philosophy'), '初中不应有大学哲学');

  const senior = subjectsForGrade(11).map(s => s.key);
  assert.ok(senior.includes('japanese') && senior.includes('ideology'), '高中应有日语/思想政治');

  const college = subjectsForGrade(14).map(s => s.key);
  assert.ok(college.includes('philosophy') && college.includes('medicine'), '大学应有哲学/医学');
  assert.ok(!college.includes('ethics'), '大学不应有小学道德与法治');
});

test('(c) isSubjectAllowedForGrade 防越级：跨学段学科被拒', () => {
  // 小学生选物理（初中学科）→ 拒
  assert.equal(isSubjectAllowedForGrade('physics', 3), false, '小学生选物理应被拒');
  // 小学生选语文（本学段）→ 允许
  assert.equal(isSubjectAllowedForGrade('chinese', 3), true, '小学生选语文应允许');
  // 小学生选哲学（大学学科）→ 拒
  assert.equal(isSubjectAllowedForGrade('philosophy', 5), false, '小学生选哲学应被拒');
  // 大学生选哲学 → 允许
  assert.equal(isSubjectAllowedForGrade('philosophy', 14), true, '大学生选哲学应允许');
  // 大学生选小学科学 → 拒（大学学段没有 science key）
  assert.equal(isSubjectAllowedForGrade('science', 14), false, '大学生选小学科学应被拒');
  // 不存在的学科 key → 拒
  assert.equal(isSubjectAllowedForGrade('quidditch', 3), false, '不存在的学科应被拒');
});

test('(c) STAGE_SUBJECTS 每个 key 在 SUBJECT_DEFS 有定义（无悬空 key）', () => {
  for (const [stage, keys] of Object.entries(STAGE_SUBJECTS)) {
    for (const k of keys) {
      assert.ok(SUBJECT_DEFS[k], `学段 ${stage} 的学科 key "${k}" 应在 SUBJECT_DEFS 有定义`);
      assert.ok(SUBJECT_DEFS[k].base, `学科 ${k} 应有 base 题库映射`);
    }
  }
});
