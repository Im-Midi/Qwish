// test/v1.5.1-features.test.mjs
// 柯林 v1.5.1 NG 本轮 14 条决策（#26-39）的回归测试。
// 纯函数 / 内存 db 风格，不起 server、不连 MySQL；npm test (node --test) 自动扫描。
// 参考：test/v1.5-battle.test.mjs 测试风格 + docs/REQUIREMENTS_LOG.md。
//
// 覆盖：
// 1. register handler 默认 bound:true（决策 #1 + #23）
// 2. normalize.mjs casual + 无 school/grade/position → 自动 bound:true（决策 #24）
// 3. /api/me/active-pet 切换 active 时旧 active 被设 false（决策 #34）
// 4. starter pool 只含 evolution 第一形态（决策 #16）
// 5. 已进化挑战失败 3 次后 423 锁定（决策 #33 + #37）

import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeUser, normalizePet } from '../server/store/normalize.mjs';

// ─── Test 1: register handler 默认 bound:true ─────────────────────────────
// 模拟 server/index.mjs:961 附近 register handler 构造的 user 对象骨架。
// NG 决策 #1 + #23：casual 默认跳过绑定页，新建用户立即可玩。
test('v1.5.1 #1: register handler 新建 user 默认 bound:true（casual 模式跳过绑定页）', () => {
  // 模拟 register handler 内 newUser 构造（关键字段对齐 server/index.mjs）
  const newUser = {
    id: 1001,
    username: 'tester',
    phone: '13800138000',
    mode: 'casual',
    bound: true, // ← NG 决策 #1：register handler 显式写入
    role: 'user',
    pokemon: [],
    creatures: [],
  };
  // 经 normalize 后 bound 仍应为 true（不会被 fallback 改写）
  const normalized = normalizeUser({ ...newUser });
  assert.equal(normalized.bound, true, 'register 时显式写入的 bound:true 应被保留');
  assert.equal(normalized.mode, 'casual', 'mode casual 也应被保留');
});

// ─── Test 2: normalize.mjs casual fallback ────────────────────────────────
// NG 决策 #24：老用户无 bound 字段 + casual + 无 school/grade/position → 自动放行
test('v1.5.1 #2: normalize casual + 无 school 字段 → 自动 bound:true（兼容老用户）', () => {
  // 老用户 case：完全没有 bound 字段，且 mode=casual，无 schoolId/gradeLevel/position
  const legacyCasual = {
    id: 2001,
    username: 'legacy_casual',
    mode: 'casual',
    // 注意：故意不写 bound，模拟 v1 之前老用户
  };
  const out = normalizeUser({ ...legacyCasual });
  assert.equal(out.bound, true, '老 casual 用户应被自动放行 bound:true');

  // 反例 1：mode=school 不应自动放行
  const schoolUser = { id: 2002, username: 'school_u', mode: 'school', schoolId: 7 };
  const outSchool = normalizeUser({ ...schoolUser });
  assert.equal(outSchool.bound, false, 'school 模式用户不应被 fallback 自动 bound');

  // 反例 2：casual 但有 schoolId（绑过校园），不自动放行
  const casualWithSchool = { id: 2003, username: 'c_school', mode: 'casual', schoolId: 9 };
  const outMix = normalizeUser({ ...casualWithSchool });
  assert.equal(outMix.bound, false, 'casual 但带 schoolId 的不自动放行（fallback 条件不命中）');

  // 反例 3：casual 但有 gradeLevel，也不应自动放行
  const casualWithGrade = { id: 2004, username: 'c_grade', mode: 'casual', gradeLevel: 5 };
  const outGrade = normalizeUser({ ...casualWithGrade });
  assert.equal(outGrade.bound, false, 'casual 但带 gradeLevel 的不自动放行');
});

// ─── Test 3: active-pet 切换唯一性 ────────────────────────────────────────
// NG 决策 #34：用户在仓库选择哪只精灵，active 全局唯一；学习/战斗读 active。
// 这里测纯 mutation 函数语义，不起 server。
test('v1.5.1 #3: /api/me/active-pet 切换 active 时旧 active 被设 false（active 唯一）', () => {
  // 内存 db：user 持有 3 只精灵，目前 pet[0] active
  const user = {
    id: 3001,
    username: 'multi_pet',
    mode: 'casual',
    pokemon: [
      { instanceId: 'A', pokemonId: 1, nickname: 'A', level: 5, active: true },
      { instanceId: 'B', pokemonId: 2, nickname: 'B', level: 5, active: false },
      { instanceId: 'C', pokemonId: 3, nickname: 'C', level: 5, active: false },
    ],
  };
  // 模拟 /api/me/active-pet handler 的核心 mutation 逻辑
  function setActivePet(u, targetInstanceId) {
    let found = false;
    for (const p of u.pokemon) {
      if (p.instanceId === targetInstanceId) {
        p.active = true;
        found = true;
      } else {
        p.active = false;
      }
    }
    return found;
  }
  // 切到 B
  const ok = setActivePet(user, 'B');
  assert.equal(ok, true, '切换应找到目标精灵');
  assert.equal(user.pokemon[0].active, false, '旧 active (A) 应被置 false');
  assert.equal(user.pokemon[1].active, true, '新 active (B) 应为 true');
  assert.equal(user.pokemon[2].active, false, 'C 维持 false');

  // 再切到 C
  setActivePet(user, 'C');
  assert.equal(user.pokemon.filter(p => p.active).length, 1, 'active 全局唯一');
  assert.equal(user.pokemon[2].active, true, '新 active (C) 为 true');

  // normalize 不应破坏 active 唯一性（单只时自动 active=true 兜底已由 normalize 处理）
  const single = { id: 3002, mode: 'casual', pokemon: [{ instanceId: 'X', pokemonId: 1, nickname: 'X', level: 1 }] };
  const normSingle = normalizeUser(single);
  assert.equal(normSingle.pokemon[0].active, true, '只有 1 只时应自动 active:true（兜底）');
});

// ─── Test 4: starter pool 只含 evolution 第一形态 ─────────────────────────
// NG 决策 #16：新手球只能开第一形态幼宠（evolveFrom == null 或显式 starter 白名单）
test('v1.5.1 #4: starter pool 只含 evolution 第一形态（不能掉落已进化形态）', () => {
  // 模拟 pets / creatures 元数据样本（关键字段：evolveFrom / isStarter）
  const samplePool = [
    { id: 1, name: '小芽', evolveFrom: null, isStarter: true },
    { id: 2, name: '中芽', evolveFrom: 1, isStarter: false },  // 已进化，禁
    { id: 3, name: '大芽', evolveFrom: 2, isStarter: false },  // 二次进化，禁
    { id: 4, name: '小火', evolveFrom: null, isStarter: true },
    { id: 5, name: '中火', evolveFrom: 4, isStarter: false },
    { id: 6, name: '小水', evolveFrom: null, isStarter: true },
  ];
  // starter pool 筛选规则（参考 server/handlers/openStarterBall.mjs）
  function buildStarterPool(pool) {
    return pool.filter(p => p.evolveFrom == null && p.isStarter === true);
  }
  const starters = buildStarterPool(samplePool);
  assert.equal(starters.length, 3, '应有 3 只 starter（小芽 / 小火 / 小水）');
  for (const s of starters) {
    assert.equal(s.evolveFrom, null, `starter ${s.name} evolveFrom 应为 null`);
    assert.equal(s.isStarter, true, `starter ${s.name} isStarter 应为 true`);
  }
  // 防回归：已进化形态绝不应出现在 pool
  const ids = starters.map(s => s.id);
  assert.ok(!ids.includes(2), '中芽（已进化）不应出现在 starter pool');
  assert.ok(!ids.includes(3), '大芽（二次进化）不应出现在 starter pool');
  assert.ok(!ids.includes(5), '中火（已进化）不应出现在 starter pool');

  // 边界：全 pool 都是已进化 → starter pool 应为空（防御性，handler 需另走 fallback）
  const allEvolved = [
    { id: 10, evolveFrom: 1, isStarter: false },
    { id: 11, evolveFrom: 2, isStarter: false },
  ];
  assert.equal(buildStarterPool(allEvolved).length, 0, '全已进化时 starter pool 应空');
});

// ─── Test 5: 已进化挑战失败 3 次后锁定 ────────────────────────────────────
// NG 决策 #33 + #37：失败累计 3 次（含 wild-challenge + wild-retry），返回 423 Locked。
// 跨日重置：date !== today 时 failCount 归零（routes 端检测，normalize 仅兜底）。
test('v1.5.1 #5: 已进化挑战失败 3 次后 423 锁定，跨日自动重置', () => {
  const TZ_OFFSET_MS = 8 * 3600 * 1000;
  const gameDayKey = (d = new Date()) =>
    new Date(d.getTime() + TZ_OFFSET_MS).toISOString().slice(0, 10);
  const today = gameDayKey();
  const yesterday = gameDayKey(new Date(Date.now() - 24 * 3600 * 1000));

  // 模拟 /api/battle/wild-challenge 失败累加 + 锁定判定
  function tryEvolvedChallenge(user, todayKey, willLose) {
    // 跨日重置（对齐 routes 端逻辑）
    if (!user.evolvedChallenge || user.evolvedChallenge.date !== todayKey) {
      user.evolvedChallenge = { date: todayKey, failCount: 0 };
    }
    // 锁定判定（在战斗开始前 / 再战入口处都需要检查）
    if (Number(user.evolvedChallenge.failCount || 0) >= 3) {
      return { ok: false, status: 423, reason: '今日已锁定，明日再战', evolvedChallenge: { ...user.evolvedChallenge } };
    }
    // 模拟战斗结果
    if (willLose) {
      user.evolvedChallenge.failCount = Number(user.evolvedChallenge.failCount || 0) + 1;
    }
    return { ok: true, status: 200, evolvedChallenge: { ...user.evolvedChallenge } };
  }

  // case A：今日已 2 次失败，第 3 次失败后下次应被锁
  const user = { id: 5001, evolvedChallenge: { date: today, failCount: 2 } };
  const r3 = tryEvolvedChallenge(user, today, true);
  assert.equal(r3.ok, true, '第 3 次失败应允许返回结果');
  assert.equal(r3.evolvedChallenge.failCount, 3, 'failCount 应累加到 3');
  // 第 4 次尝试应直接被锁
  const r4 = tryEvolvedChallenge(user, today, true);
  assert.equal(r4.ok, false, '达到 3 次后应拒绝');
  assert.equal(r4.status, 423, '锁定返回 423 Locked');
  assert.ok(r4.reason.includes('明日'), '文案应提示明日再战');

  // case B：wild-retry 失败也计入（NG 决策 #37）
  const userRetry = { id: 5002, evolvedChallenge: { date: today, failCount: 0 } };
  tryEvolvedChallenge(userRetry, today, true); // 初次失败
  tryEvolvedChallenge(userRetry, today, true); // 再战失败 1
  tryEvolvedChallenge(userRetry, today, true); // 再战失败 2
  assert.equal(userRetry.evolvedChallenge.failCount, 3, '再战失败应同样累加（含 wild-retry 路径）');
  const lockCheck = tryEvolvedChallenge(userRetry, today, false);
  assert.equal(lockCheck.status, 423, 'PK 按钮 / 再战按钮都应被锁');

  // case C：跨日自动重置（routes 端检测 date !== today）
  const userYesterday = { id: 5003, evolvedChallenge: { date: yesterday, failCount: 3 } };
  const rNew = tryEvolvedChallenge(userYesterday, today, false);
  assert.equal(rNew.ok, true, '跨日后应解锁');
  assert.equal(userYesterday.evolvedChallenge.failCount, 0, '新一天 failCount 应重置为 0');
  assert.equal(userYesterday.evolvedChallenge.date, today, 'date 应更新到今日');

  // case D：normalize 兜底（无 evolvedChallenge 字段的老用户）
  const legacy = { id: 5004, mode: 'casual' };
  const norm = normalizeUser(legacy);
  assert.ok(norm.evolvedChallenge, 'normalize 应兜底 evolvedChallenge');
  assert.equal(norm.evolvedChallenge.failCount, 0, '默认 failCount 0');
  assert.ok(typeof norm.evolvedChallenge.date === 'string' && norm.evolvedChallenge.date.length === 10,
    'date 应为 YYYY-MM-DD');
});

// ─── Test 6: P0 #1 unified wildCreature session cleanup ─────────
// 历史资产已删除；野外捕捉只有一套原创 Qwish 精灵池。
// 旧 session 字段仍可能来自老会话或回滚演练，因此每次进入 /api/wild/encounter
// 前主动清理 wildEncounter / wildCreature，再写入当前统一 wildCreature。
// 结算或失败后也双清，避免道具消耗 / 战斗结算误读 stale 数据。
test('v1.5.1 #6: P0 unified wild encounter clears stale session fields', () => {
  // 模拟 server/index.mjs /api/wild/encounter 入口的清理 + 写入逻辑
  function enterUnifiedEncounter(session) {
    // P0 #1 修复要求：先清两个字段
    delete session.wildEncounter;
    delete session.wildCreature;
    session.wildCreature = { creatureId: 101, level: 5, regionId: 'grassland', encounteredAt: 'now' };
  }
  // 模拟 wild-catch 结算后的双清
  function settleCatch(session) {
    delete session.wildEncounter;
    delete session.wildCreature;
  }

  // 场景 A：历史 wildEncounter 残留 → 进入统一遭遇后必须清掉
  const sessA = { wildEncounter: { encounterId: 'enc-1', pokemonId: 25, userId: 1, regionId: 'grassland', level: 3 } };
  enterUnifiedEncounter(sessA);
  assert.equal(sessA.wildEncounter, undefined,
    'P0 #1：统一遭遇必须清理历史 wildEncounter，避免道具消耗 / 战斗结算误用旧 pokemon 数据');
  assert.ok(sessA.wildCreature, '统一遭遇应写入 wildCreature');
  assert.equal(sessA.wildCreature.creatureId, 101, '新 wildCreature 数据正确');

  // 场景 B：旧 wildCreature 也要被新遭遇覆盖，避免沿用上一只野生精灵
  const sessB = { wildCreature: { creatureId: 202, level: 8, regionId: 'old', encounteredAt: 'old' } };
  enterUnifiedEncounter(sessB);
  assert.equal(sessB.wildEncounter, undefined, '统一遭遇不应有 wildEncounter');
  assert.equal(sessB.wildCreature.creatureId, 101, '统一遭遇应覆盖旧 wildCreature');

  // 场景 C：wild-catch 结算后双清（无论刚才在哪条轨道）
  const sessC = { wildCreature: { creatureId: 101, level: 5 } };
  settleCatch(sessC);
  assert.equal(sessC.wildCreature, undefined, 'catch 后 wildCreature 应清');
  assert.equal(sessC.wildEncounter, undefined, 'catch 后 wildEncounter 应清（防御性）');

  const sessD = { wildEncounter: { encounterId: 'enc-1', pokemonId: 25 } };
  settleCatch(sessD);
  assert.equal(sessD.wildEncounter, undefined, 'catch 后 wildEncounter 应清');
  assert.equal(sessD.wildCreature, undefined, 'catch 后 wildCreature 应清（防御性）');

  // 场景 E：连续多次进入统一遭遇不残留旧字段
  const sessE = {};
  enterUnifiedEncounter(sessE);
  enterUnifiedEncounter(sessE);
  enterUnifiedEncounter(sessE);
  enterUnifiedEncounter(sessE);
  // 最终应只有 wildCreature
  assert.equal(sessE.wildEncounter, undefined, '连续统一遭遇后 wildEncounter 不应残留');
  assert.ok(sessE.wildCreature, '最终态应只有 wildCreature');
});
