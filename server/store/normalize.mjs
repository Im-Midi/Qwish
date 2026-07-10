// server/store/normalize.mjs
// Pure normalization helpers shared by json-store, mysql-store and route handlers.
// Extracted from server/index.mjs Week 1 Store refactor (陆衡 + 韩明).
// No filesystem / DB I/O here -- keep this module side-effect free.
import crypto from 'node:crypto';

// v1.3.0 装备系统（陆衡，ADR-equipment-system-2026-05-23）：
// 9 槽位白名单本地副本（避免 normalize 反向依赖 game-logic.mjs）。
// 必须与 server/game-logic.mjs 的 EQUIPMENT_SLOTS 保持同顺序同内容；
// 调整时两处同步改。server/routes/equipment.mjs 使用 game-logic.mjs 那份做权威校验。
const EQUIPMENT_SLOTS_NORMALIZE = ['helmet', 'armor', 'greaves', 'boots', 'gloves', 'pauldrons', 'necklace', 'ring', 'mask'];

function normalizePetEquipment(raw) {
  // 目标：pet.equipment 永远是 { helmet:null, armor:null, ... } 9 字段对象（id 映射或 null）
  // 兼容：
  //   - undefined / null → 9 字段全 null
  //   - 旧数组（v1.0 stub equipment:[]）→ 9 字段全 null
  //   - 已是对象 → 补齐缺失槽位 + 丢弃白名单外字段；非字符串/null 值收敛为 null
  const out = {};
  for (const slot of EQUIPMENT_SLOTS_NORMALIZE) out[slot] = null;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const slot of EQUIPMENT_SLOTS_NORMALIZE) {
    const v = raw[slot];
    if (v == null) { out[slot] = null; continue; }
    // 接受字符串 id；若是对象（含 id）取 .id；其他类型置 null
    if (typeof v === 'string') out[slot] = v;
    else if (typeof v === 'object' && typeof v.id === 'string') out[slot] = v.id;
    else out[slot] = null;
  }
  return out;
}

// P0-4 fix: 服务器时钟是 UTC，但用户在 UTC+8。
// `new Date().toISOString().slice(0,10)` 会把北京时间 00:00-08:00 误判为
// "昨天"。这里和 server/index.mjs 的 gameDayKey 保持一致 -- 后者负责运行时
// 逻辑（每日任务/野外刷新/世界频道配额），本文件只负责给新用户写入正确的
// 默认 daily.date 初始值。若将来要按用户时区国际化，再把偏移改为 user.timezone。
const TZ_OFFSET_MS = 8 * 3600 * 1000;
function gameDayKey(d = new Date()) {
  return new Date(d.getTime() + TZ_OFFSET_MS).toISOString().slice(0, 10);
}

export function defaultProfile() {
  return { age: 9, grade: 3, goal: '培养学习习惯', dailyTargetMinutes: 20, weakSubjects: [] };
}

export function defaultBattleStats() {
  return { friend: { total: 0, wins: 0, losses: 0, draws: 0, points: 0, lastBattleAt: null } };
}

export function bagEntryName(item = {}) {
  return item.name || item.id;
}

// v1.7.x 陆衡（De-Pokemon B 方案，NG 2026-05-29）：清理第三方 IP 精灵球。
// 背景：游戏可投球白名单只有 poke/great/ultra/master 4 种标准球（game-logic.wildBallRules）。
// 历史用户背包里却存在 net/dive/nest/repeat/timer/luxury/premier/dusk/heal/quick/cherish/safari
// 等「特殊球」（来自旧 items.json IP 数据），它们不在白名单 → 投不出去且报「没有可用的精灵球」。
// B 方案：不扩白名单（不让 IP 球变可投），而是在 normalize 层把背包里已有的特殊球
// 一次性 1:1 折算并入普通精灵球（poke-ball），让用户的球不浪费、且立即能投。
//
// 折算比例：NG 未明确，陆衡按「用户不亏」原则取 1:1 折入 poke-ball（保数量不保倍率）。
//   —— 若 NG 希望按稀有度折 great/ultra，改 SPECIAL_BALL_FOLD_TARGET 即可，转换框架不变。
// 幂等性：折算后特殊球条目被移除，再次 normalize 时背包里已无特殊球可折 → 不重复转。
//   poke-ball 已存在则累加 qty，不存在则新建一条标准 poke-ball 条目。
// 注意：safari-ball 虽是 standard-balls 分类，但同样不在 wildBallRules 白名单，一并折算。
const SPECIAL_BALL_NAMES = new Set([
  'net-ball', 'dive-ball', 'nest-ball', 'repeat-ball', 'timer-ball', 'luxury-ball',
  'premier-ball', 'dusk-ball', 'heal-ball', 'quick-ball', 'cherish-ball', 'safari-ball',
]);
// 可投白名单 4 球（与 game-logic.wildBallRules 保持一致，本文件不反向 import 避免环依赖）。
const PLAYABLE_BALL_NAMES = new Set(['poke-ball', 'great-ball', 'ultra-ball', 'master-ball']);
const SPECIAL_BALL_FOLD_TARGET = 'poke-ball';
// 标准 poke-ball 条目快照（折算新建条目时用；effect 已中文原创，无 IP 词）。
const POKE_BALL_SNAPSHOT = {
  id: 4, name: 'poke-ball', displayName: '精灵球', category: 'standard-balls',
  cost: 200, effect: '最基础的精灵球，用于野外捕捉精灵。', sprite: '/assets/items/4.png',
};

function isSpecialBallEntry(item = {}) {
  const name = String(item?.name || '').toLowerCase();
  if (SPECIAL_BALL_NAMES.has(name)) return true;
  // 名字缺失时按 id 兜底（旧 IP 特殊球 id 6-16，但排除已是可投白名单的 1-4）。
  const id = Number(item?.id);
  if (!name && Number.isInteger(id) && id >= 5 && id <= 16) return true;
  return false;
}

// 把背包里所有特殊球 1:1 折算并入 poke-ball；返回新的 bag 数组（不可变）。
// 幂等：无特殊球时原样返回（仍是新数组拷贝，调用方可安全替换）。
export function foldSpecialBallsIntoStandard(bag) {
  if (!Array.isArray(bag) || !bag.length) return Array.isArray(bag) ? [...bag] : [];
  let foldedQty = 0;
  const kept = [];
  for (const item of bag) {
    if (item && isSpecialBallEntry(item) && !PLAYABLE_BALL_NAMES.has(String(item.name || '').toLowerCase())) {
      foldedQty += Math.max(0, Number(item.qty || 0));
      continue; // 丢弃特殊球条目
    }
    kept.push(item);
  }
  if (foldedQty <= 0) return kept; // 无折算 → 直接返回过滤后的 bag（可能仅去掉 0 数量特殊球）
  // 折入已有 poke-ball；不存在则新建标准条目。
  const pokeEntry = kept.find(i => String(i?.name || '').toLowerCase() === SPECIAL_BALL_FOLD_TARGET);
  if (pokeEntry) {
    pokeEntry.qty = Math.max(0, Number(pokeEntry.qty || 0)) + foldedQty;
  } else {
    kept.push({ ...POKE_BALL_SNAPSHOT, qty: foldedQty });
  }
  return kept;
}

// v1.3.2 会员系统（韩明 / 2026-05-24，与 routes/membership.mjs + routes/knowledge-ladder.mjs 对齐）：
// schema：{ tier:'free'|'v1'|'v2'|'v3', expiresAt:ISO|null, autoRenew:bool,
//          purchasedAt:ISO|null, history:[{tier,paidAmount,paidAt,daysGranted}] }
// 过期自动降级到 free（同时清掉 expiresAt / autoRenew）。
// 仅做结构兜底；具体计费 / 续费在 routes/membership.mjs 内做。
const _MEMBERSHIP_TIERS = new Set(['free', 'v1', 'v2', 'v3']);
const _MEMBERSHIP_PAID = new Set(['v1', 'v2', 'v3']);
export function normalizeMembership(raw) {
  const out = {
    tier: 'free',
    expiresAt: null,
    autoRenew: false,
    purchasedAt: null,
    history: [],
  };
  if (!raw || typeof raw !== 'object') return out;
  // 兼容 user.membership 直接是字符串档位（极少老数据）
  if (typeof raw === 'string') {
    const s = String(raw).toLowerCase();
    if (_MEMBERSHIP_TIERS.has(s)) out.tier = s;
    return out;
  }
  const tier = String(raw.tier || 'free').toLowerCase();
  out.tier = _MEMBERSHIP_TIERS.has(tier) ? tier : 'free';
  out.expiresAt = raw.expiresAt || null;
  out.autoRenew = !!raw.autoRenew;
  out.purchasedAt = raw.purchasedAt || null;
  if (Array.isArray(raw.history)) {
    out.history = raw.history
      .filter(h => h && typeof h === 'object')
      .map(h => ({
        tier: _MEMBERSHIP_TIERS.has(String(h.tier || '').toLowerCase()) ? String(h.tier).toLowerCase() : 'free',
        paidAmount: Number(h.paidAmount) || 0,
        paidAt: h.paidAt || null,
        daysGranted: Number(h.daysGranted) || 0,
      }))
      .slice(-50); // 防无界增长
  }
  // 过期自动降级
  if (_MEMBERSHIP_PAID.has(out.tier)) {
    const exp = out.expiresAt ? new Date(out.expiresAt).getTime() : 0;
    if (!Number.isFinite(exp) || exp <= Date.now()) {
      out.tier = 'free';
      out.expiresAt = null;
      out.autoRenew = false;
    }
  } else {
    // free 档不应该有 expiresAt / autoRenew
    out.expiresAt = null;
    out.autoRenew = false;
  }
  return out;
}

export function normalizeBattleStats(stats = {}) {
  const friend = stats.friend || {};
  return {
    ...stats,
    friend: {
      total: Number(friend.total || 0),
      wins: Number(friend.wins || 0),
      losses: Number(friend.losses || 0),
      draws: Number(friend.draws || 0),
      points: Number(friend.points || 0),
      lastBattleAt: friend.lastBattleAt || null,
    },
  };
}

export function normalizePet(pet, index = 0) {
  // 六星系统（ADR-six-star-system-2026-05-24，陆衡 + 许斌）：
  // - stars: 0..6 ⭐ 数；非法值/缺失收敛到 0
  // - evolutionMaxed: 是否已到进化链顶端（性能缓存；正式判断在 game-logic.isFinalEvolutionPokemon）
  // 老用户从未写过这两个字段，默认值不会触发任何加成，与历史行为一致。
  // 真正的「Lv100 已到顶老精灵补 1⭐」由调用方在 normalizeUser 后通过
  // applyHistoricStarGrandfathering(user, pokemonById) 显式执行，避免 normalize 依赖 pokedex 元数据。
  const rawStars = Number(pet.stars);
  const stars = Number.isFinite(rawStars) && rawStars >= 0 && rawStars <= 6 ? Math.floor(rawStars) : 0;
  return {
    instanceId: pet.instanceId || crypto.randomUUID(),
    pokemonId: pet.pokemonId,
    nickname: pet.nickname,
    level: pet.level || 1,
    exp: pet.exp || 0,
    friendship: pet.friendship || 0,
    obtainedAt: pet.obtainedAt || new Date().toISOString(),
    source: pet.source || 'legacy',
    active: pet.active ?? index === 0,
    evolutionHistory: pet.evolutionHistory || [],
    stars,
    starHistory: Array.isArray(pet.starHistory) ? pet.starHistory : [],
    evolutionMaxed: !!pet.evolutionMaxed,
    // 稀有度浮动偏移量（陆衡 2026-05-31，进化稀有度浮动需求）：
    // 这一只精灵的个体运气累加 delta（可正可负，默认 0），不是绝对 rarity。
    // 物种 rarity 真相源永远是 creatures.json；有效稀有度 = clamp(物种档位 + rarityShift)。
    // 必须进白名单，否则 /api/evolve 写的 rarityShift 会被这个字段闸门过滤掉、持久化丢失。
    rarityShift: Number.isFinite(Number(pet.rarityShift)) ? Math.trunc(Number(pet.rarityShift)) : 0,
    // v1.3.0 装备系统：9 槽位映射 { helmet:id|null, ... }
    // 老用户/旧数据/数组 stub 都会被 normalize 成 9 字段全 null 的对象
    equipment: normalizePetEquipment(pet.equipment),
  };
}

export function normalizeCreature(creature, index = 0) {
  return {
    instanceId: creature.instanceId || crypto.randomUUID(),
    creatureId: creature.creatureId,
    nickname: creature.nickname || '',
    level: Number(creature.level) || 1,
    exp: Number(creature.exp) || 0,
    friendship: Number(creature.friendship) || 0,
    obtainedAt: creature.obtainedAt || new Date().toISOString(),
    source: creature.source || 'wild',
    active: creature.active ?? index === 0,
    equipment: Array.isArray(creature.equipment) ? creature.equipment : [],
  };
}

export function normalizedRuntimeInventoryItems(user = {}) {
  const byItemId = new Map();
  for (const item of user.bag || []) {
    const itemId = Number(item.id);
    if (!Number.isInteger(itemId)) continue;
    if (Number(item.qty || 0) <= 0) continue;
    const current = byItemId.get(itemId);
    byItemId.set(itemId, { ...current, ...item, id: itemId, qty: Number(current?.qty || 0) + Number(item.qty || 0) });
  }
  return Array.from(byItemId.values());
}

export function normalizedRuntimePokemon(user = {}) {
  return (user.pokemon || [])
    .map((pet, index) => normalizePet(pet, index))
    .filter(pet => pet.instanceId && Number.isInteger(Number(pet.pokemonId)));
}

export function normalizedRuntimePokedexEntries(user = {}) {
  const pokedex = user.pokedex || {};
  const entries = Array.isArray(pokedex)
    ? pokedex.map(entry => [entry.pokemonId ?? entry.id, entry])
    : Object.entries(pokedex);
  const normalizedEntries = entries
    .map(([pokemonId, entry]) => {
      const value = entry === true
        ? { pokemonId: Number(pokemonId), seenCount: 1, caughtCount: 1 }
        : { ...(entry || {}), pokemonId: Number(entry?.pokemonId ?? pokemonId) };
      return { pokemonId: Number(pokemonId), entry: value };
    })
    .filter(({ pokemonId }) => Number.isInteger(pokemonId));
  const legacyPokedex = Object.fromEntries(normalizedEntries.map(({ pokemonId, entry }) => [String(pokemonId), entry]));
  return { entries: normalizedEntries, legacyPokedex };
}

export function optionalMysqlDate(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function normalizeUser(u) {
  u.profile ||= defaultProfile();
  if (u.profile.age == null || Number.isNaN(Number(u.profile.age))) {
    u.profile.age = defaultProfile().age;
  }
  u.learning ||= { totalAnswered: 0, correctAnswered: 0, streak: 0, bestStreak: 0, wrongBook: [], sessions: [] };
  // P3 排序题（韩明 / 2026-05-24）：wrongBook 条目目前不做字段级 normalize，
  // 路由层 index.mjs 写入时已含 { type, knowledgePoint, question, answer, given... }。
  // 排序题 (type:'order') 的 given 是 String(answerOrder)（如 "0,2,1"），
  // answer 是 displayCorrectAnswer(q) 拼接的 "事件A → 事件B → 事件C"。
  // 历史条目无 type 字段时按 single-choice 兜底（与 ADR-question-types § 5 一致），
  // 此处无需补 default；保留注释提醒维护方未来按知识点聚类时按 type 分桶渲染。
  // v1.1 留存：连胜阶梯领奖记录（韩明 + 沈喆）。已领过的阶梯不能重复领；
  // 老用户首次 normalize 时全部为 false。
  u.learning.streakRewards ||= { 3: false, 7: false, 14: false, 30: false };
  // v1.1 留存：7 天签到状态。lastDay 是 gameDayKey()（UTC+8 YYYY-MM-DD），
  // streak 为本轮签到天数（1-7，断签重置），totalSignIns 是历史总次数，
  // claimed 是本轮 7 天的领奖标记数组（断签时一并清零）。
  u.signin ||= { lastDay: null, streak: 0, totalSignIns: 0, claimed: Array(7).fill(false) };
  u.daily ||= { date: gameDayKey(), answered: 0, correct: 0, claimed: false };
  // 韩明 + 沈喆 2026-05-23：已进化挑战每日失败 3 次锁定（NG 反馈）。
  // date 为 UTC+8 gameDayKey，failCount 累计当日 /api/battle/wild-challenge 失败次数；
  // 跨日时由 routes 端检测 date !== today 自动重置（normalize 仅兜底默认结构）。
  if (!u.evolvedChallenge || typeof u.evolvedChallenge !== 'object') {
    u.evolvedChallenge = { date: gameDayKey(), failCount: 0 };
  } else {
    u.evolvedChallenge.date ||= gameDayKey();
    u.evolvedChallenge.failCount = Number(u.evolvedChallenge.failCount) || 0;
  }
  u.pokemon = (u.pokemon || []).map(normalizePet);
  if (u.pokemon.length && !u.pokemon.some(p => p.active)) u.pokemon[0].active = true;
  u.bag ||= [];
  // v1.7.x De-Pokemon B 方案（陆衡，NG 2026-05-29）：把背包里旧 IP 特殊球
  // 1:1 折算并入普通精灵球（poke-ball），让其能投、不报「没有可用的精灵球」。
  // 幂等：折算后特殊球被移除，再次 normalize 无可折项。
  u.bag = foldSpecialBallsIntoStandard(u.bag);
  u.creatures = (u.creatures || []).map(normalizeCreature);  // v2 自创精灵数组 [{ instanceId, creatureId, level, exp, nickname, equipment }]
  u.pathProgress ||= {};
  u.pokedex ||= {};
  u.battleStats = normalizeBattleStats(u.battleStats || defaultBattleStats());
  u.schoolId ||= null;
  u.schoolRole ||= u.schoolId ? 'member' : null;
  if (!Array.isArray(u.teacherNotes)) u.teacherNotes = [];
  u.disabled = !!u.disabled;
  // NG v1: 新注册路径用手机号；老用户没有 phone 字段（16 个测试用户走 username 注册）。
  // 此处 ||= null 保持向后兼容，让老用户在登录/查询时不会因为 phone 字段缺失炸掉。
  if (u.phone == null) u.phone = null;
  // Dual-mode (Phase A) -- school edition vs casual edition.
  // See docs/PRODUCT_DUAL_MODE_v1.md Phase A and section 5.1.
  if (u.mode !== 'school' && u.mode !== 'casual') u.mode = 'casual';
  u.parentalConsent = !!u.parentalConsent;
  if (!Array.isArray(u.guardianUserIds)) u.guardianUserIds = [];
  else u.guardianUserIds = u.guardianUserIds.map(Number).filter(Number.isFinite);
  if (u.teacherUserId == null) u.teacherUserId = null;
  else {
    const tid = Number(u.teacherUserId);
    u.teacherUserId = Number.isFinite(tid) ? tid : null;
  }
  // NG v1.0 多角色 + 监护人扩展（陆衡 ADR + 韩明实现）。
  // gradeLevel / position / avatarId 通过 /api/me/bind 收集；老用户保持默认值
  // 直到他们走绑定页补全。dailyPlayTimeLimitMin / todayPlayTimeMin 在 v1.0
  // 只是数据落库，时长 enforcement 推迟到 v1.1（沈喆 reward 设计 + 许斌前端弹窗）。
  u.gradeLevel ||= null;
  u.position ||= null;
  if (u.avatarId == null) u.avatarId = 1;
  else {
    const aid = Number(u.avatarId);
    u.avatarId = Number.isInteger(aid) && aid >= 1 && aid <= 20 ? aid : 1;
  }
  if (u.guardianUserId == null) u.guardianUserId = null;
  else {
    const gid = Number(u.guardianUserId);
    u.guardianUserId = Number.isFinite(gid) ? gid : null;
  }
  if (!Array.isArray(u.dependentUserIds)) u.dependentUserIds = [];
  else u.dependentUserIds = u.dependentUserIds.map(Number).filter(Number.isFinite);
  if (u.dailyPlayTimeLimitMin == null) u.dailyPlayTimeLimitMin = null;
  else {
    const lim = Number(u.dailyPlayTimeLimitMin);
    u.dailyPlayTimeLimitMin = Number.isFinite(lim) && lim >= 0 ? lim : null;
  }
  u.todayPlayTimeMin = Number(u.todayPlayTimeMin) || 0;
  u.todayPlayDate ||= null;
  // NG 决策：金币 = 实付货币等价，不能凭空赠送。新用户初始 0 金币。
  // 老用户已经有 100 金币的不动（既得利益不收回）—— 用 ?? 而非 ||= 因为 0 是有效值。
  if (u.coins == null) u.coins = 0;
  else {
    const c = Number(u.coins);
    u.coins = Number.isFinite(c) ? c : 0;
  }
  if (!Array.isArray(u.apiTokens)) {
    u.apiTokens = [];
  } else {
    u.apiTokens = u.apiTokens
      .filter(t => t && typeof t === 'object' && typeof t.tokenHash === 'string' && t.tokenHash)
      .map(t => ({
        id: String(t.id || ''),
        tokenHash: String(t.tokenHash || ''),
        label: String(t.label || 'native-app'),
        platform: String(t.platform || 'native'),
        createdAt: t.createdAt || null,
        expiresAt: t.expiresAt || null,
        revokedAt: t.revokedAt || null,
        lastUsedAt: t.lastUsedAt || null,
      }))
      .slice(-10);
  }
  // v1.3.2 会员系统（韩明 / 2026-05-24）：每次 normalize 都会 reconcile，
  // 过期月卡会自动降级到 free（不需要等用户主动调 /api/membership/me）。
  u.membership = normalizeMembership(u.membership);
  u.equipment ||= [];  // 旧 v2 stub 占位数组（保留向后兼容，不再使用）
  // v1.3.0 装备系统真实启用（陆衡 ADR-equipment-system-2026-05-23）：
  // 用户全部装备实例 { id, templateId, name, slot, rarity, baseStats, attachedToPetId, acquiredAt }
  // 仓库与已穿出的统一存这里，用 attachedToPetId 区分。来源：副本掉落 / 商城 / 任务 / admin 发放。
  if (!Array.isArray(u.equipmentInventory)) u.equipmentInventory = [];
  // NG v1：casual 模式下，老用户 bound=false 但没填学校字段的，自动放行不卡绑定页
  if (!u.bound && u.mode === 'casual' && !u.schoolId && !u.gradeLevel && !u.position) {
    u.bound = true;
  } else {
    u.bound = !!u.bound;
  }
  return u;
}
