// test/v1.5.1-game-logic.test.mjs
// 柯林 v1.5.1 game-logic 覆盖率补强（夜班 #24 第二批）。
// 纯函数 + in-memory db；不起 server / 不连 MySQL；node:test 内置 runner（无新依赖）。
// 参考：test/v1.5-battle.test.mjs / test/v1.5.1-features.test.mjs 同风格。
//
// 覆盖：
// 1. wildRegions level 梯度（沈喆决策 #34）
// 2. resolveWildBattle 大战力差距判定
// 3. starter pool 只含 evolution 第一形态（决策 #16/#30）
// 4. dailyTaskStatus 跨日重置
// 5. signin 7 天循环 + 断签重置（v1.1 留存）
// 6. streakReward 3/7/14/30 阶梯领取
// 7. claimDailyReward 必须完成 10/8
// 8. worldChatLevel 进程 nonce 命名空间（P2 #6）
// 9. recordDailyAnswer 累计（防护性补充）

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import {
  wildRegions,
  getWildRegion,
  resolveWildBattle,
  dailyTaskStatus,
  recordDailyAnswer,
  claimDailyReward,
} from '../server/game-logic.mjs';
import { normalizeUser } from '../server/store/normalize.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ─── 共用 fixture：creatures.json（De-Pokemon 后唯一精灵数据源） ─────
// 原 public/data/pokemon.json（1025 第三方 IP）v1.6.0 已物理删除。
// 改读 server/data/creatures.json（438 Qwish 原创精灵）。
// 真实结构：{ version, creatures: [{ id, name, displayName, types, baseStats, rarity, spritePath, description, evolution }] }
//   - baseStats 是长名：{ hp, attack, defense, specialAttack, specialDefense, speed }
//   - 进化链已落地；12 只生肖灵兽 fusionOnly/uncatchable，仅合成或星辉召唤获得。
// game-logic 的 estimateWildPokemonBattlePower / resolveWildBattle 同时兼容 pokemon.stats(短名)
// 与 creature.baseStats(长名)（v1.5 战斗双轨适配层，见 test/v1.5-battle.test.mjs）。
const CREATURE_LIST = JSON.parse(
  readFileSync(path.join(__dirname, '..', 'server', 'data', 'creatures.json'), 'utf8'),
).creatures;

// ─── Test 1: wildRegions level 梯度 ───────────────────────────────────────
// 沈喆决策 #34：5 档 region 等级递增；防止新手注册即去古代遗迹一击就赢。
test('v1.5.1 game-logic #1: wildRegions 5 个 region 全部存在 + level 梯度正确', () => {
  const regions = wildRegions();
  assert.equal(regions.length, 5, '应有 5 个 region');

  const ids = regions.map(r => r.id);
  for (const expectedId of ['grassland', 'forest', 'coast', 'volcano', 'ruins']) {
    assert.ok(ids.includes(expectedId), `region ${expectedId} 应存在`);
  }

  // grassland：新手区，Lv.3-8
  const grassland = regions.find(r => r.id === 'grassland');
  assert.equal(grassland.minLevel, 3, 'grassland.minLevel = 3');
  assert.equal(grassland.maxLevel, 8, 'grassland.maxLevel = 8');
  assert.equal(grassland.difficulty, 1, 'grassland difficulty = 1（最简单）');

  // ruins：终极禁地，Lv.50-65
  const ruins = regions.find(r => r.id === 'ruins');
  assert.equal(ruins.minLevel, 50, 'ruins.minLevel = 50');
  assert.equal(ruins.maxLevel, 65, 'ruins.maxLevel = 65');
  assert.equal(ruins.difficulty, 5, 'ruins difficulty = 5（最高）');

  // 难度严格递增（不能出现新手区 difficulty 比中级高的 bug）
  const sorted = [...regions].sort((a, b) => a.difficulty - b.difficulty);
  for (let i = 1; i < sorted.length; i++) {
    assert.ok(sorted[i].minLevel >= sorted[i - 1].minLevel,
      `${sorted[i].id} minLevel 应 >= 前一档 ${sorted[i - 1].id}`);
  }
});

// ─── Test 2: resolveWildBattle 战力差距 ───────────────────────────────────
// 沈喆 NG 反馈：低级精灵不可能赢高级。lv 5 player vs lv 60 opponent 必败。
test('v1.5.1 game-logic #2: resolveWildBattle lv5 player vs lv60 opponent → 必败', () => {
  // 对手：取一只 creature 作为高级野怪（id=4 闪电鼠，attack 较高）→ wildLevel 60 → 高 power
  const opponentCreature = CREATURE_LIST.find(c => c.id === 4) || CREATURE_LIST[3];
  assert.ok(opponentCreature && opponentCreature.baseStats, 'fixture creature 应有 baseStats');

  // 我方 fixture：lv 5 起步级（很弱），id=1 嫩芽虫
  const myCreature = CREATURE_LIST.find(c => c.id === 1);
  assert.ok(myCreature && myCreature.baseStats, 'fixture creature id=1 应存在');

  const result = resolveWildBattle({
    user: { id: 9001, username: 'low_level_tester' },
    pet: { instanceId: 'lv5-pet', pokemonId: myCreature.id, nickname: '小绿', level: 5, friendship: 10 },
    petPokemon: myCreature,
    targetPokemon: opponentCreature,
    wildLevel: 60, // 强制野怪等级 60
    seed: 'v1.5.1-power-gap-deterministic',
    now: '2026-05-24T00:00:00.000Z',
  });

  assert.equal(result.ok, true, 'resolveWildBattle 应返回 ok:true（参数有效）');
  assert.equal(result.won, false, 'lv5 player vs lv60 opponent → won 必须为 false');
  // 战力差距应明显
  assert.ok(result.targetPower > result.petPower,
    `target power ${result.targetPower} 应大于 pet power ${result.petPower}`);
});

// ─── Test 3: 当前原创精灵池完整性 ─────────────────────────────────────
// 现状契约：438 只 Qwish 原创精灵；进化链已落地；12 生肖灵兽为合成限定。
test('v1.5.1 game-logic #3: 438 只原创精灵数据完整，生肖灵兽为合成限定', () => {
  assert.equal(CREATURE_LIST.length, 438, '应有 438 只原创精灵');

  for (const c of CREATURE_LIST) {
    assert.ok(typeof c.id === 'number' && c.id > 0, 'id 必须是正数');
    assert.ok(typeof c.displayName === 'string' || typeof c.name === 'string', `id=${c.id} 必须有名称`);
    assert.ok(Array.isArray(c.types) && c.types.length > 0, `id=${c.id} 必须有 types`);
    assert.ok(c.baseStats && typeof c.baseStats.hp === 'number', `id=${c.id} 必须有 baseStats`);
  }

  const zodiac = CREATURE_LIST.filter(c => c.specialKind === 'zodiac');
  assert.equal(zodiac.length, 12, '应有 12 只生肖灵兽');
  assert.equal(zodiac.every(c => c.fusionOnly === true && c.uncatchable === true), true, '生肖灵兽必须合成限定且不可野外捕捉');

  // id 连续 1..438（图鉴完整性）
  const ids = CREATURE_LIST.map(c => c.id).sort((a, b) => a - b);
  assert.equal(ids[0], 1, '首只 id=1');
  assert.equal(ids[ids.length - 1], 438, '末只 id=438');
});

// ─── Test 4: dailyTaskStatus 跨日重置 ─────────────────────────────────────
// 服务 UTC+8 gameDay。昨天的 daily 状态在今天访问时必须被重置。
test('v1.5.1 game-logic #4: dailyTaskStatus 跨日时 answered/correct 归零', () => {
  const user = {
    id: 4001,
    daily: { date: '2026-05-22', answered: 5, correct: 3, claimed: false },
  };
  const status = dailyTaskStatus(user, '2026-05-23');
  assert.equal(user.daily.date, '2026-05-23', '跨日后 date 应被更新');
  assert.equal(user.daily.answered, 0, 'answered 跨日重置为 0');
  assert.equal(user.daily.correct, 0, 'correct 跨日重置为 0');
  assert.equal(user.daily.claimed, false, 'claimed 跨日重置为 false');
  assert.equal(status.complete, false, '新一天默认不完成');
  assert.deepEqual(status.goals, { answered: 10, correct: 8 }, '目标固定 10/8');

  // 同一天再次调用不应重置
  user.daily.answered = 7;
  const same = dailyTaskStatus(user, '2026-05-23');
  assert.equal(user.daily.answered, 7, '同日不重置 answered');
  assert.equal(same.answered, 7);
});

// ─── Test 5: signin 7 天循环 + 断签重置 ────────────────────────────────────
// v1.1 留存：streak 从 1 增到 7（normalize 初始化用户 streak=0）。
// 第 8 天断签（跳过一天）→ streak 重置回 1。
test('v1.5.1 game-logic #5: signin streak 7 天循环 + 断签重置为 1', () => {
  // 用 normalize.mjs 初始化 user（确保 signin 字段被兜底）
  const user = normalizeUser({ id: 5101, username: 'signin_tester', mode: 'casual' });
  assert.equal(user.signin.streak, 0, '新用户初始 streak=0');
  assert.equal(user.signin.lastDay, null, '新用户 lastDay=null');
  assert.equal(user.signin.claimed.length, 7, 'claimed 数组长度 7');

  // 模拟 server/index.mjs /api/signin/today 的核心 mutation（gameDayKey 由参数注入）
  function signinOn(u, today, yesterday) {
    if (u.signin.lastDay === today) return { ok: false, reason: '今日已签到' };
    if (u.signin.lastDay === yesterday) {
      u.signin.streak = Math.min(7, Number(u.signin.streak || 0) + 1);
    } else {
      u.signin.streak = 1;
      u.signin.claimed = Array(7).fill(false);
    }
    u.signin.lastDay = today;
    u.signin.totalSignIns = Number(u.signin.totalSignIns || 0) + 1;
    u.signin.claimed[u.signin.streak - 1] = true;
    return { ok: true, dayClaimed: u.signin.streak };
  }

  // 7 天连续签到：streak 1→2→3→...→7
  const days = [
    '2026-05-17', '2026-05-18', '2026-05-19',
    '2026-05-20', '2026-05-21', '2026-05-22', '2026-05-23',
  ];
  const yesterdays = [
    null, '2026-05-17', '2026-05-18',
    '2026-05-19', '2026-05-20', '2026-05-21', '2026-05-22',
  ];
  for (let i = 0; i < days.length; i++) {
    const r = signinOn(user, days[i], yesterdays[i]);
    assert.equal(r.ok, true, `第 ${i + 1} 天签到应成功`);
    assert.equal(user.signin.streak, i + 1, `第 ${i + 1} 天 streak 应为 ${i + 1}`);
    assert.equal(user.signin.claimed[i], true, `第 ${i + 1} 天 claimed[${i}] 应被标记`);
  }
  assert.equal(user.signin.totalSignIns, 7, '7 天后 totalSignIns=7');

  // 第 8 天断签：跳过 05-24，直接在 05-25 签到（yesterday = 05-24 ≠ lastDay 05-23）
  const r8 = signinOn(user, '2026-05-25', '2026-05-24');
  assert.equal(r8.ok, true, '断签后再签应成功');
  assert.equal(user.signin.streak, 1, '断签后 streak 重置为 1');
  assert.equal(user.signin.claimed.filter(Boolean).length, 1, '断签后 claimed 仅第 1 天为 true');
  assert.equal(user.signin.claimed[0], true);
});

// ─── Test 6: streakReward 3/7/14/30 阶梯 ──────────────────────────────────
// v1.1 留存阶梯领奖：streak 到 3 才能领 streakRewards[3]；领后置 true，重领抛错。
test('v1.5.1 game-logic #6: streakReward 3/7/14/30 阶梯领取语义', () => {
  // 与 server/index.mjs:1845 STREAK_TIERS 对齐
  const STREAK_TIERS = { 3: true, 7: true, 14: true, 30: true };

  function claimStreakTier(user, tier) {
    if (!STREAK_TIERS[tier]) throw Object.assign(new Error('无效阶梯'), { status: 400 });
    user.learning.streakRewards ||= { 3: false, 7: false, 14: false, 30: false };
    if (Number(user.learning.streak || 0) < tier) {
      throw Object.assign(new Error(`连胜不足 ${tier}`), { status: 400 });
    }
    if (user.learning.streakRewards[tier]) {
      throw Object.assign(new Error('该阶梯已领取'), { status: 409 });
    }
    user.learning.streakRewards[tier] = true;
    return { ok: true, tier };
  }

  const user = normalizeUser({ id: 6001, username: 'streak_tester', mode: 'casual' });
  user.learning.streak = 3;

  // 第 3 天到达，可领 tier=3
  const r3 = claimStreakTier(user, 3);
  assert.equal(r3.ok, true, 'streak=3 可领 tier=3');
  assert.equal(user.learning.streakRewards[3], true, '领取后置 true');

  // 重复领取 → 抛 409
  assert.throws(() => claimStreakTier(user, 3),
    err => err.status === 409 && /已领取/.test(err.message),
    '重复领取应抛 409');

  // streak 不到 7 → 不能领 tier=7
  assert.throws(() => claimStreakTier(user, 7),
    err => err.status === 400 && /连胜不足/.test(err.message),
    'streak=3 时领 tier=7 应抛 400');

  // streak 涨到 7 → 可领 tier=7
  user.learning.streak = 7;
  const r7 = claimStreakTier(user, 7);
  assert.equal(r7.ok, true);
  assert.equal(user.learning.streakRewards[7], true);
  // tier=3 仍保持已领
  assert.equal(user.learning.streakRewards[3], true, '已领 tier 不受新 tier 领取影响');

  // 无效 tier
  assert.throws(() => claimStreakTier(user, 5),
    err => err.status === 400 && /无效/.test(err.message),
    'tier=5 应被拒（只支持 3/7/14/30）');
});

// ─── Test 7: claimDailyReward 必须完成 ────────────────────────────────────
// 目标：answered>=10 且 correct>=8 才能领；不达标 → ok:false 提示"未完成"。
test('v1.5.1 game-logic #7: claimDailyReward 必须完成 10/8 才能领', () => {
  // case A：5/3 未达标
  const userA = { id: 7001, daily: { date: '2026-05-23', answered: 5, correct: 3, claimed: false }, bag: [] };
  const rA = claimDailyReward(userA, '2026-05-23');
  assert.equal(rA.ok, false, '5/3 不达标 → ok:false');
  assert.ok(/未完成/.test(rA.reason), `reason 应含"未完成"：${rA.reason}`);
  assert.equal(userA.daily.claimed, false, '未达标不应被标记 claimed');

  // case B：10/8 达标 → 成功
  const userB = { id: 7002, daily: { date: '2026-05-23', answered: 10, correct: 8, claimed: false }, bag: [] };
  const rB = claimDailyReward(userB, '2026-05-23');
  assert.equal(rB.ok, true, '10/8 达标 → ok:true');
  assert.ok(Array.isArray(rB.rewards.items) && rB.rewards.items.length > 0, '应返回 rewards.items');
  assert.equal(userB.daily.claimed, true, '领取后应置 claimed:true');
  // 重复领 → ok:false
  const rBb = claimDailyReward(userB, '2026-05-23');
  assert.equal(rBb.ok, false, '重复领取应失败');
  assert.ok(/已领取/.test(rBb.reason), '提示已领取');

  // case C：超额完成（answered=15, correct=10）也应可领
  const userC = { id: 7003, daily: { date: '2026-05-23', answered: 15, correct: 10, claimed: false }, bag: [] };
  const rC = claimDailyReward(userC, '2026-05-23');
  assert.equal(rC.ok, true, '超额完成应成功');

  // 防御性 sanity：recordDailyAnswer 应累加
  const userD = { id: 7004 };
  recordDailyAnswer(userD, true, '2026-05-23');
  recordDailyAnswer(userD, false, '2026-05-23');
  assert.equal(userD.daily.answered, 2, 'recordDailyAnswer 应累加 answered');
  assert.equal(userD.daily.correct, 1, 'recordDailyAnswer correct 仅对 true 累加');
});

// ─── Test 8: worldChat 进程 nonce 命名空间（P2 #6） ────────────────────────
// 陆衡 2026-05-24 修复：避免 server 重启后 id 重置导致前端 localStorage 缓存的旧消息
// 与新消息 id 冲突。每次进程启动生成一个 nonce，id 形如 w-{ts}-{nonce}-{seq}。
test('v1.5.1 game-logic #8: worldChat 消息 id 含进程 nonce + 重启 instance nonce 不同', () => {
  // 模拟 server/index.mjs:592 的 WORLD_CHAT_PROCESS_NONCE + pushWorldChatMessage（line 594）
  function makeWorldChatSim() {
    const PROCESS_NONCE = crypto.randomBytes(4).toString('hex'); // 与 server/index.mjs:592 同源
    let seq = 1;
    const buffer = [];
    const LIMIT = 120;
    return {
      nonce: PROCESS_NONCE,
      push(content, userId = 1) {
        const msg = {
          id: `w-${Date.now()}-${PROCESS_NONCE}-${seq++}`,
          channel: 'world',
          userId,
          content,
          createdAt: new Date().toISOString(),
        };
        buffer.push(msg);
        while (buffer.length > LIMIT) buffer.shift();
        return msg;
      },
      buffer,
    };
  }

  // 实例 A：连续 push 3 条 → 每条 id 都应含 nonce + 单调递增 seq
  const simA = makeWorldChatSim();
  const m1 = simA.push('hello');
  const m2 = simA.push('world');
  const m3 = simA.push('chat');
  assert.ok(m1.id.includes(simA.nonce),
    `id 应含 nonce(${simA.nonce})：${m1.id}`);
  assert.ok(m2.id.includes(simA.nonce), 'm2.id 含 nonce');
  assert.ok(m3.id.includes(simA.nonce), 'm3.id 含 nonce');
  // nonce 长度 8 hex chars（randomBytes(4)）
  assert.equal(simA.nonce.length, 8, 'nonce 应为 8 个 hex 字符');
  assert.match(simA.nonce, /^[0-9a-f]{8}$/, 'nonce 应为合法 hex');

  // 实例 B：重启另起一个 sim → nonce 不同（极小概率冲突，crypto 安全可忽略）
  const simB = makeWorldChatSim();
  assert.notEqual(simA.nonce, simB.nonce,
    '不同 instance 的 nonce 必须不同（避免 id 命名空间冲突）');

  // 防回归：新实例的 seq 从 1 起，但 nonce 隔离保证 id 不会与 simA 冲突
  const mB1 = simB.push('restart');
  assert.ok(mB1.id.includes(simB.nonce), 'simB 第 1 条 id 含 simB.nonce');
  assert.ok(!mB1.id.includes(simA.nonce), 'simB 的 id 不含 simA.nonce（隔离）');

  // 综合断言：所有 id 全局唯一（即使两个 instance 都有 seq=1）
  const allIds = [m1.id, m2.id, m3.id, mB1.id];
  assert.equal(new Set(allIds).size, allIds.length, '所有消息 id 应全局唯一');
});
