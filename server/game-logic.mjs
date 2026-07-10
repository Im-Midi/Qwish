import { mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveKnowledgePoint } from './data/kind-to-knowledge-point.mjs';
// v1.7.2 陆衡（学科细分 B 方案）：学习副本按年级动态生成（小学不出现物理化学副本）。
import { subjectsForGrade, subjectBaseOf, isSubjectAllowedForGrade } from './data/subject-taxonomy.mjs';
// v1.8 NG 2026-06-03：精灵特性常驻六维加成（生肖祝福全属性+15% / 灵兽直觉速度+12% 等）落实到 effectiveStats。
import { abilityPassiveStatMods } from './ability-effects.mjs';
const evolutionItems = ['fire-stone', 'water-stone', 'thunder-stone', 'leaf-stone', 'moon-stone', 'sun-stone', 'shiny-stone', 'dusk-stone', 'dawn-stone', 'ice-stone', 'dragon-scale', 'metal-coat', 'king\'s-rock'];
const rewardItems = [...evolutionItems, 'exp-candy-s', 'exp-candy-m', 'exp-candy-l'];

export function title(s = '') {
  return s.split('-').map(x => x ? x[0].toUpperCase() + x.slice(1) : x).join(' ');
}

const RARITY_SCORE = Object.freeze({ common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4, mythic: 5 });
const TYPE_EVOLUTION_ITEM = Object.freeze({
  fire: 'fire-stone',
  water: 'water-stone',
  electric: 'thunder-stone',
  grass: 'leaf-stone',
  bug: 'leaf-stone',
  poison: 'dusk-stone',
  psychic: 'shiny-stone',
  ghost: 'dusk-stone',
  dark: 'dusk-stone',
  dragon: 'dragon-scale',
  flying: 'shiny-stone',
  fairy: 'shiny-stone',
  ice: 'water-stone',
  rock: 'oval-stone',
  ground: 'oval-stone',
  steel: 'metal-coat',
  normal: 'sun-stone',
  fighting: 'dawn-stone',
});
const HIGH_TIER_EVOLUTION_ITEMS = Object.freeze(['shiny-stone', 'dusk-stone', 'dawn-stone', 'dragon-scale', 'up-grade']);

function mergeRequirementItems(items = []) {
  const merged = new Map();
  for (const item of items) {
    const name = String(item?.name || item?.item || '').trim();
    if (!name) continue;
    const qty = Math.max(1, Math.trunc(Number(item?.qty ?? item?.count ?? 1) || 1));
    merged.set(name, (merged.get(name) || 0) + qty);
  }
  return [...merged.entries()].map(([name, qty]) => ({ name, qty }));
}

export function evolutionRequirementItems(req = {}) {
  const list = [];
  if (Array.isArray(req.items) && req.items.length) list.push(...req.items);
  else if (req.item) list.push({ name: req.item, qty: Number(req.itemQty || req.qty || 1) || 1 });
  return mergeRequirementItems(list);
}

export function resolveEvolutionRequirement(req = {}, targetMeta = null) {
  const out = { ...(req || {}) };
  const baseItems = evolutionRequirementItems(out);
  const extraItems = [];
  if (targetMeta) {
    const total = statTotal(targetMeta);
    const rarityRank = RARITY_SCORE[String(targetMeta.rarity || 'common').toLowerCase()] ?? 0;
    const typeKey = Array.isArray(targetMeta.types) && targetMeta.types.length
      ? String(targetMeta.types[0]).toLowerCase()
      : 'normal';
    const typeItem = TYPE_EVOLUTION_ITEM[typeKey] || 'sun-stone';
    const specialItem = typeKey === 'dragon'
      ? 'dragon-scale'
      : HIGH_TIER_EVOLUTION_ITEMS[(Number(targetMeta.id) || 0) % HIGH_TIER_EVOLUTION_ITEMS.length];

    if (total >= 530 || rarityRank >= RARITY_SCORE.legendary) {
      extraItems.push({ name: typeItem, qty: 2 }, { name: specialItem, qty: 1 }, { name: 'rare-candy', qty: 3 });
    } else if (total >= 500 || rarityRank >= RARITY_SCORE.epic) {
      extraItems.push({ name: typeItem, qty: 1 }, { name: specialItem, qty: 1 }, { name: 'rare-candy', qty: 2 });
    } else if (total >= 450 || rarityRank >= RARITY_SCORE.rare) {
      extraItems.push({ name: typeItem, qty: 1 }, { name: 'rare-candy', qty: 1 });
    }
  }
  const items = mergeRequirementItems([...baseItems, ...extraItems]);
  if (items.length) out.items = items;
  return out;
}

export function hasEvolutionItems(user = {}, req = {}) {
  const bag = Array.isArray(user.bag) ? user.bag : [];
  return evolutionRequirementItems(req).every(need =>
    bag.some(i => i.name === need.name && Number(i.qty || 0) >= need.qty)
  );
}

export function consumeEvolutionItems(user = {}, req = {}) {
  if (!hasEvolutionItems(user, req)) return false;
  for (const need of evolutionRequirementItems(req)) {
    const item = (user.bag || []).find(i => i.name === need.name && Number(i.qty || 0) >= need.qty);
    if (item) item.qty = Number(item.qty || 0) - need.qty;
  }
  user.bag = (user.bag || []).filter(i => Number(i.qty || 0) > 0);
  return true;
}

// v1.5 陆衡：年级标签唯一真相（前后端必须逐字一致，见第 20 坑）。
// 1-6 小学；7-9 初中；10-12 高中；13-16 大学及以上。
// 注意：出题难度对 grade>12 会 clamp 到 12（高中最高难度），但这里的标签按真实年级展示。
export const GRADE_LABELS = {
  1: '一年级', 2: '二年级', 3: '三年级', 4: '四年级', 5: '五年级', 6: '六年级',
  7: '初一', 8: '初二', 9: '初三',
  10: '高一', 11: '高二', 12: '高三',
  13: '大一', 14: '大二', 15: '大三',
  16: '硕博',
};
export function gradeLabel(g) {
  return GRADE_LABELS[Number(g)] || (g + ' 年级');
}

// v1.7.x 陆衡：学生每年自动升一个年级（NG 规格 2026-05-29）。
// 规则：每年 9/1（北京时间 UTC+8）学生 grade +1；封顶 16（硕博）不再升；
// 跨学段照常 +1（高三 12 → 大一 13），不特殊处理。惰性升级（登录/加载时补齐），不依赖 cron。
//
// 算法（学年起点年口径）：
//   - 「当前学年起点年」= now（北京时间）月份 >= 9 ? now.year : now.year - 1。
//     即 2026-09-01 ~ 2027-08-31 这个学年的起点年都是 2026。
//   - 应升级数 = max(0, 当前学年起点年 - lastGradePromotedYear)。
//     每跨过一个 9/1（学年起点）就升一级。
//   - grade = min(16, grade + 应升级数)；并把 lastGradePromotedYear 推进到当前学年起点年。
//   - 已封顶（grade >= 16）只推进 lastGradePromotedYear，不再加 grade。
//
// 北京时间换算：用 UTC 毫秒 + 8h 偏移再取 UTC 的年/月，避免依赖服务器本地时区。
function beijingYearMonth(now) {
  const shifted = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1 }; // month 1-12
}

// 返回 { grade, lastGradePromotedYear, promoted }。
// promoted=true 表示有任何字段需要落库（grade 变化 或 lastGradePromotedYear 推进）。
// 仅对「有合法 grade（1-16）的学生」生效；grade 缺失/非数返回 promoted=false。
export function computeGradePromotion(profile, now = new Date()) {
  const out = { grade: profile?.grade, lastGradePromotedYear: profile?.lastGradePromotedYear, promoted: false };
  if (!profile || typeof profile !== 'object') return out;
  const grade = Number(profile.grade);
  if (!Number.isFinite(grade) || grade < 1 || grade > 16) return out; // 非学生 / grade 缺失：不升
  const { year, month } = beijingYearMonth(now);
  const currentSchoolStartYear = month >= 9 ? year : year - 1;
  // lastGradePromotedYear 初始化兜底：缺失时按当前学年起点年初始化（当年不补升）。
  let lastYear = Number(profile.lastGradePromotedYear);
  if (!Number.isFinite(lastYear)) lastYear = currentSchoolStartYear;
  const steps = Math.max(0, currentSchoolStartYear - lastYear);
  if (steps === 0 && Number.isFinite(Number(profile.lastGradePromotedYear))) return out; // 无需变更
  const newGrade = Math.min(16, grade + steps); // 封顶 16
  out.grade = newGrade;
  out.lastGradePromotedYear = currentSchoolStartYear;
  // 有变化才标记 promoted：grade 变了，或 lastGradePromotedYear 字段需要写入/推进。
  out.promoted = (newGrade !== grade) || (Number(profile.lastGradePromotedYear) !== currentSchoolStartYear);
  return out;
}

// 判定一个用户是否「学生身份」（应参与年级升级）。
// 标准：profile.grade 合法 且 role 不在教师/管理白名单。casual 普通用户有 grade 也算学生。
const NON_STUDENT_ROLES = new Set(['teacher', 'homeroom', 'homeroomTeacher', 'principal', 'edu-official', 'admin']);
export function isPromotableStudent(user) {
  if (!user || typeof user !== 'object') return false;
  const role = String(user.role || '').toLowerCase();
  if (NON_STUDENT_ROLES.has(role) || NON_STUDENT_ROLES.has(user.role)) return false;
  const grade = Number(user.profile?.grade);
  return Number.isFinite(grade) && grade >= 1 && grade <= 16;
}

function hashString(input) {
  let h = 2166136261;
  for (let i = 0; i < String(input).length; i++) {
    h ^= String(input).charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed) {
  let x = hashString(seed) || 123456789;
  return () => {
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    return ((x >>> 0) / 4294967296);
  };
}

function randInt(random, min, max) {
  return min + Math.floor(random() * (max - min + 1));
}

export const wildBallRules = {
  'poke-ball': { label: '卡牌收服', multiplier: 1 },
  'great-ball': { label: '超级卡牌', multiplier: 1.5 },
  'ultra-ball': { label: '高级卡牌', multiplier: 2 },
  'master-ball': { label: '大师卡牌', multiplier: Infinity },
};

const encounterTierRules = {
  common: { weight: 100, baseCatch: 0.36, label: '常见' },
  uncommon: { weight: 45, baseCatch: 0.26, label: '少见' },
  rare: { weight: 16, baseCatch: 0.16, label: '稀有' },
  epic: { weight: 5, baseCatch: 0.08, label: '史诗' },
  legendary: { weight: 1, baseCatch: 0.025, label: '传说' },
};

// 稀有度档位顺序（陆衡 2026-05-31，进化稀有度浮动）：
// 物种 rarity 真相源永远是 creatures.json；这里只提供「档位计算」工具。
// 进化时这一只精灵会有个体运气偏移量 rarityShift（实例字段，存 delta 非绝对值）。
// 有效稀有度 = clamp(物种rarity档位 + 实例.rarityShift) 在 [0, RARITY_ORDER.length-1]。
export const RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary'];

export function rarityIndex(r) {
  const idx = RARITY_ORDER.indexOf(String(r || '').toLowerCase());
  return idx < 0 ? 0 : idx; // 未知/缺省按 common 处理
}

// shiftRarity(baseRarity, shift) → clamp 后的稀有度字符串。
// 物种 rarity 不变，仅按个体偏移量推算「这一只」的有效稀有度。
export function shiftRarity(baseRarity, shift = 0) {
  const base = rarityIndex(baseRarity);
  const delta = Number.isFinite(Number(shift)) ? Math.trunc(Number(shift)) : 0;
  const clamped = Math.max(0, Math.min(RARITY_ORDER.length - 1, base + delta));
  return RARITY_ORDER[clamped];
}

// 沈喆 + 韩明（2026-05-23）：野外难度梯度调整
// NG 反馈：新手注册即去古代遗迹一击就赢 — 设计意图：difficulty 应随 region 递增
// 5 档梯度：初心草地（新手）/ 森林深处（进阶）/ 海岸边（中级）/ 火山口（高级）/ 古代遗迹（终极）
const wildRegionDefinitions = [
  { id: 'grassland', name: '初心草地', icon: '🌿', description: '新手训练家最熟悉的草地，常见精灵很多，适合消耗普通捕捉卡练习。Lv.3-8 新手友好。', preferredTypes: ['grass', 'normal', 'bug'], rarityHint: 'common 多；草 / 普通 / 虫系倾向', minLevel: 3, maxLevel: 8, difficulty: 1, typeWeights: { grass: 1.9, normal: 1.7, bug: 1.7 }, tierWeights: { common: 1.45, uncommon: 1, rare: 0.72, epic: 0.45, legendary: 0.2 } },
  { id: 'forest', name: '森林深处', icon: '🌲', description: '树影遮蔽的密林，草、虫、毒系活跃，少见精灵比草地更多。Lv.12-22 进阶挑战。', preferredTypes: ['grass', 'bug', 'poison'], rarityHint: 'uncommon 略高；草 / 虫 / 毒系倾向', minLevel: 12, maxLevel: 22, difficulty: 2, typeWeights: { grass: 1.75, bug: 1.75, poison: 1.65 }, tierWeights: { common: 1.05, uncommon: 1.35, rare: 0.9, epic: 0.55, legendary: 0.25 } },
  { id: 'coast', name: '海岸边', icon: '🌊', description: '潮汐拍打礁石的海岸，水系精灵最容易出现，也有少见栖息者。Lv.18-30 中级训练。', preferredTypes: ['water', 'ice', 'flying'], rarityHint: 'common / uncommon；水系强倾向', minLevel: 18, maxLevel: 30, difficulty: 3, typeWeights: { water: 2.35, ice: 1.35, flying: 1.15 }, tierWeights: { common: 1.2, uncommon: 1.25, rare: 0.78, epic: 0.5, legendary: 0.22 } },
  { id: 'volcano', name: '火山口', icon: '🌋', description: '滚烫岩浆环绕的高危区域，火、岩、地面系更常见，稀有个体略有提升。Lv.28-42 高级危险。', preferredTypes: ['fire', 'rock', 'ground'], rarityHint: 'rare 略高；火 / 岩 / 地面倾向', minLevel: 28, maxLevel: 42, difficulty: 4, typeWeights: { fire: 2, rock: 1.75, ground: 1.65 }, tierWeights: { common: 0.88, uncommon: 1.1, rare: 1.35, epic: 0.82, legendary: 0.35 } },
  { id: 'ruins', name: '古代遗迹', icon: '🏛️', description: '充满谜题与远古能量的遗迹，超能、幽灵、龙与传说倾向更明显。Lv.50-65 终极禁地，新手勿入。', preferredTypes: ['psychic', 'ghost', 'dragon'], rarityHint: 'rare / epic / legendary 显著提高', minLevel: 50, maxLevel: 65, difficulty: 5, typeWeights: { psychic: 1.9, ghost: 1.9, dragon: 1.75 }, tierWeights: { common: 0.45, uncommon: 0.85, rare: 1.6, epic: 1.5, legendary: 1.1 } },
];

function safeRegion(region) {
  if (!region) return null;
  return { id: region.id, name: region.name, icon: region.icon, description: region.description, preferredTypes: [...region.preferredTypes], rarityHint: region.rarityHint, minLevel: region.minLevel, maxLevel: region.maxLevel, difficulty: region.difficulty };
}

export function wildRegions() { return wildRegionDefinitions.map(safeRegion); }

export function getWildRegion(id = 'grassland') {
  const region = wildRegionDefinitions.find(r => r.id === String(id || 'grassland'));
  return region ? { ...region, preferredTypes: [...region.preferredTypes], typeWeights: { ...region.typeWeights }, tierWeights: { ...region.tierWeights } } : null;
}

export function wildRegionSummary(id = 'grassland') { return safeRegion(getWildRegion(id)); }

// ===== v1.5 实体适配层（陆衡 ADR-v1.5-battle-creature-alignment）=====
// pokemon 与 creature 同义不同名字段映射表：
//   stats.hp       <-> baseStats.hp
//   stats.atk      <-> baseStats.attack
//   stats.def      <-> baseStats.defense
//   stats.spAtk    <-> baseStats.specialAttack
//   stats.spDef    <-> baseStats.specialDefense
//   stats.spd      <-> baseStats.speed
// 战斗主流程统一调 getEntityStats / getEntityTypes，永不直读 .stats / .baseStats。
export function getEntityType(entity) {
  if (!entity) return 'unknown';
  if (entity.creatureId != null || entity.baseStats) return 'creature';
  if (entity.pokemonId  != null || entity.stats)     return 'pokemon';
  return 'unknown';
}

export function getEntityStats(entity) {
  const kind = getEntityType(entity);
  if (kind === 'creature') {
    const b = entity?.baseStats || {};
    return {
      hp:    Number(b.hp             ?? 0),
      atk:   Number(b.attack         ?? 0),
      def:   Number(b.defense        ?? 0),
      spAtk: Number(b.specialAttack  ?? 0),
      spDef: Number(b.specialDefense ?? 0),
      spd:   Number(b.speed          ?? 0),
    };
  }
  if (kind === 'pokemon') {
    const s = entity?.stats || {};
    return {
      hp:    Number(s.hp    ?? 0),
      atk:   Number(s.atk   ?? 0),
      def:   Number(s.def   ?? 0),
      spAtk: Number(s.spAtk ?? 0),
      spDef: Number(s.spDef ?? 0),
      spd:   Number(s.spd   ?? 0),
    };
  }
  return { hp: 0, atk: 0, def: 0, spAtk: 0, spDef: 0, spd: 0 };
}

export function getEntityTypes(entity) {
  return Array.isArray(entity?.types) ? entity.types : [];
}

function statTotal(entity = {}) {
  if (Number.isFinite(Number(entity.totalStats))) return Number(entity.totalStats);
  // 兼容：老 pokemon.stats 直接累加；creature.baseStats 走适配层（驼峰翻译）
  if (entity && entity.stats && !entity.baseStats) {
    return Object.values(entity.stats || {}).reduce((sum, v) => sum + Number(v || 0), 0);
  }
  const s = getEntityStats(entity);
  return s.hp + s.atk + s.def + s.spAtk + s.spDef + s.spd;
}

export function pokemonEncounterTier(pokemon = {}) {
  const total = statTotal(pokemon);
  const id = Number(pokemon.id || 0);
  const flaggedLegend = pokemon.isLegendary || pokemon.isMythical || pokemon.legendary || pokemon.mythical;
  // v1.5.1（沈喆 2026-05-24）：creature 实体的 rarity 字段为真相源。
  // 设计原因：Qwish 原创精灵按 NG「越稀有越强」规则在 creatures.json 显式标注 rarity，
  // 其 totalStats 区间（260-540）低于老 pokemon 门槛（660/580/500/405），
  // 若仍按 totalStats 推断会全部沦为 common。优先读 rarity 字段，缺省时回落总和门槛。
  const declaredRarity = typeof pokemon.rarity === 'string' ? pokemon.rarity.toLowerCase() : '';
  let tier = 'common';
  let reason = `总能力值 ${total || '未知'}：常见野外精灵`;
  if (flaggedLegend) { tier = 'legendary'; reason = '传说/幻之标记'; }
  else if (declaredRarity && encounterTierRules[declaredRarity]) {
    tier = declaredRarity;
    reason = `creature.rarity=${declaredRarity}（原创精灵显式标注）`;
  }
  else if (total >= 660) { tier = 'legendary'; reason = '总能力值极高'; }
  else if (total >= 580 || id > 1000) { tier = 'epic'; reason = '高总能力值或最新稀有编号'; }
  else if (total >= 500 || id >= 144 && id <= 149) { tier = 'rare'; reason = '较高总能力值或经典稀有编号段'; }
  else if (total >= 405 || id > 720) { tier = 'uncommon'; reason = '中高能力值或较后世代编号'; }
  const rule = encounterTierRules[tier];
  return { tier, label: rule.label, weight: rule.weight, baseCatch: rule.baseCatch, reason, totalStats: total };
}

export function weightedEncounterPool(pokedex = [], seed = '', region = null) {
  const random = rng(`pool:${seed}`);
  const selectedRegion = typeof region === 'string' ? getWildRegion(region) : region;
  return (pokedex || []).filter(p => p && p.id).map(pokemon => {
    const tierInfo = pokemonEncounterTier(pokemon);
    const jitter = 0.92 + random() * 0.16;
    const typeMultiplier = (pokemon.types || []).reduce((best, type) => Math.max(best, Number(selectedRegion?.typeWeights?.[type] || 1)), 1);
    const tierMultiplier = Number(selectedRegion?.tierWeights?.[tierInfo.tier] || 1);
    const zodiacMultiplier = isZodiacSpecialPokemon(pokemon) ? 0.015 : 1;
    return { pokemon, tier: tierInfo.tier, tierLabel: tierInfo.label, weight: Math.max(0.05, Number((tierInfo.weight * typeMultiplier * tierMultiplier * zodiacMultiplier * jitter).toFixed(3))), reason: tierInfo.reason, region: selectedRegion ? safeRegion(selectedRegion) : null };
  }).sort((a, b) => b.weight - a.weight || a.pokemon.id - b.pokemon.id);
}

export function pickWeightedEncounter(pokedex = [], seed = '', region = null) {
  const pool = weightedEncounterPool(pokedex, seed, region);
  if (!pool.length) return null;
  const random = rng(`pick:${seed}`);
  const total = pool.reduce((sum, x) => sum + x.weight, 0);
  let roll = random() * total;
  for (const entry of pool) {
    roll -= entry.weight;
    if (roll <= 0) return entry;
  }
  return pool[pool.length - 1];
}


export function isBaseEvolutionPokemon(pokemon = {}) {
  if (!pokemon?.id) return false;
  const rootId = Number(pokemon.evolutionTree?.id || pokemon.evolution?.[0]?.id || pokemon.id);
  return Number(pokemon.id) === rootId;
}

export function isZodiacSpecialPokemon(pokemon = {}) {
  return pokemon?.specialKind === 'zodiac' || pokemon?.zodiac === true || pokemon?.zodiacAnimal;
}

export function canDirectCatchPokemon(pokemon = {}) {
  if (isZodiacSpecialPokemon(pokemon)) return false;
  return isBaseEvolutionPokemon(pokemon);
}

// ===== 抽卡系统（陆衡 2026-06-01，NG 需求 / PM 货币=金币 user.coins）=====
// 规则：从所有精灵里抽一只，仅限「未进化」基础形态；按 rarity 权重——越稀有权重越低=越难抽。
// 单一真相：精灵的 rarity 走 pokemonEncounterTier(p).tier（读 creatures.json 的 rarity 字段，
//           缺省回落 totalStats 门槛），与野外遭遇 / 装备掉落同口径。
// 注意：抽卡只看「物种 rarity」，不涉及个体 rarityShift（那是用户实例进化后的偏移）。

// 各稀有度档位权重（越稀有越低=越难抽）。NG 日后可在此调比例。
export const GACHA_RARITY_WEIGHT = Object.freeze({
  common: 60,
  uncommon: 25,
  rare: 10,
  epic: 4,
  legendary: 1,
});

// 取某只精灵的物种稀有度档位（common..legendary），单一真相走 pokemonEncounterTier。
function gachaRarityOf(pokemon = {}) {
  const tier = pokemonEncounterTier(pokemon)?.tier;
  return RARITY_ORDER.includes(tier) ? tier : 'common';
}

// gachaPool：从全量精灵里过滤出「未进化」基础形态候选数组（抽卡可抽对象）。
export function gachaPool(allPokemon = []) {
  return (allPokemon || []).filter(p => p && p.id && isBaseEvolutionPokemon(p));
}

// gachaRoll：单抽一次。
// ① 按 rarity 权重 roll 出一个稀有度档位；
// ② 在该档位的未进化精灵里等概率随机一只；
// ③ 若该档位没有任何精灵则降级到「最近的有货档位」（先往低稀有度找，再往高找），避免抽空。
// 用 rng(seed) 保证可测/确定性。返回 { pokemon, rarity }；池子为空返回 null。
export function gachaRoll(allPokemon = [], seed = '') {
  const pool = gachaPool(allPokemon);
  if (!pool.length) return null;

  // 按稀有度分组
  const byRarity = {};
  for (const r of RARITY_ORDER) byRarity[r] = [];
  for (const p of pool) byRarity[gachaRarityOf(p)].push(p);

  const random = rng(`gacha:${seed}`);

  // ① roll 稀有度档位（只在「有货」的档位里按权重抽，天然避免空档）
  const tiers = RARITY_ORDER.filter(r => byRarity[r].length > 0);
  const totalWeight = tiers.reduce((sum, r) => sum + (GACHA_RARITY_WEIGHT[r] || 0), 0);
  let chosenRarity = tiers[0];
  if (totalWeight > 0) {
    let roll = random() * totalWeight;
    for (const r of tiers) {
      roll -= (GACHA_RARITY_WEIGHT[r] || 0);
      if (roll <= 0) { chosenRarity = r; break; }
    }
  }

  // ③ 兜底：理论上 tiers 已只含有货档位，这里再防御一次（先向低、再向高找最近有货档位）
  let bucket = byRarity[chosenRarity];
  if (!bucket || !bucket.length) {
    const idx = RARITY_ORDER.indexOf(chosenRarity);
    for (let d = 1; d < RARITY_ORDER.length && (!bucket || !bucket.length); d++) {
      const lo = byRarity[RARITY_ORDER[idx - d]];
      const hi = byRarity[RARITY_ORDER[idx + d]];
      if (lo && lo.length) { chosenRarity = RARITY_ORDER[idx - d]; bucket = lo; }
      else if (hi && hi.length) { chosenRarity = RARITY_ORDER[idx + d]; bucket = hi; }
    }
    if (!bucket || !bucket.length) { bucket = pool; chosenRarity = gachaRarityOf(pool[0]); }
  }

  // ② 档位内等概率随机一只
  const picked = bucket[randInt(random, 0, bucket.length - 1)];
  return { pokemon: picked, rarity: gachaRarityOf(picked) };
}

// gachaRollMany：连抽 count 次（每次用不同 seed 后缀保证不重复定序）。返回 { pokemon, rarity } 数组。
// 保底：NG 未明确要求，当前不做保底（TODO: 如需「十连保底至少 1 个 rare+」在此聚合后补一只）。
export function gachaRollMany(allPokemon = [], count = 1, seed = '') {
  const n = Math.max(1, Math.floor(Number(count) || 1));
  const out = [];
  for (let i = 0; i < n; i++) {
    const r = gachaRoll(allPokemon, `${seed}:${i}`);
    if (r) out.push(r);
  }
  return out;
}

// ===== 六星系统（ADR-six-star-system-2026-05-24，陆衡 + 许斌）=====
// 设计要点见 docs/ADR-six-star-system-2026-05-24.md。
// 此区块所有助手都是纯函数，不直接动 db；落库由 applyAnswerRewards /
// completeLearningPathNode 在 mutateDb 事务里调用 tryStarUpOnLevelTick 完成。
export function isFinalEvolutionPokemon(pokemon = {}) {
  if (!pokemon?.id) return false;
  const tree = pokemon.evolutionTree;
  if (!tree) {
    const evolution = Array.isArray(pokemon.evolution) ? pokemon.evolution : [];
    if (!evolution.length) return true; // 无进化数据视为不会再进化
    const last = evolution[evolution.length - 1];
    return Number(last?.id) === Number(pokemon.id);
  }
  const node = findEvolutionNode(tree, Number(pokemon.id));
  if (!node) return false;
  return !Array.isArray(node.evolvesTo) || node.evolvesTo.length === 0;
}

// ===== 装备系统（ADR-equipment-system-2026-05-23，陆衡 v1.3.0）=====
// 9 个装备槽单一来源 — server/routes/equipment.mjs 从这里 import，
// 保证白名单和 effectiveStats 累加逻辑共享同一份顺序。
export const EQUIPMENT_SLOTS = Object.freeze([
  'helmet', 'armor', 'greaves', 'boots', 'gloves', 'pauldrons', 'necklace', 'ring', 'mask',
]);

// ===== 套装效果表（v1.3.2 韩明+叶澜，单一来源）=====
// 触发档：3 件小加成 / 6 件中加成 / 9 件满套大加成
// 字段：hp/atk/def/spAtk/spDef/spd（平加） / allPct（按 base 六维百分比加成） / critRate（战斗层用） / specialEffect（文案）
// admin-extra.mjs 从这里 re-export，保证后端唯一真值源。
export const SET_BONUS_TABLE = Object.freeze({
  // ---- common 3 套 ----
  'set-common-cloth':       { 3:{description:'布套·守', allPct:0.03},               6:{description:'布套·安', hp:5, def:3},                                            9:{description:'布套·稳', allPct:0.08, hp:8} },
  'set-common-hemp':        { 3:{description:'麻套·疾', spd:3},                      6:{description:'麻套·影', spd:8, allPct:0.03},                                     9:{description:'麻套·风', spd:18, allPct:0.06} },
  'set-common-grass':       { 3:{description:'草套·锋', atk:3},                      6:{description:'草套·斩', atk:8, allPct:0.03},                                     9:{description:'草套·烈', atk:18, allPct:0.06} },
  // ---- uncommon 3 套 ----
  'set-uncommon-leather':   { 3:{description:'皮套·健', allPct:0.04},               6:{description:'皮套·盾', hp:10, def:6, spDef:4},                                  9:{description:'皮套·勇', allPct:0.10, atk:8, def:8} },
  'set-uncommon-bronze':    { 3:{description:'青铜·墙', def:6, hp:6},               6:{description:'青铜·堡', def:14, hp:12, spDef:6},                                 9:{description:'青铜·城', allPct:0.12, def:18, hp:18} },
  'set-uncommon-silverlink':{ 3:{description:'银链·咒', spAtk:6, spDef:4},          6:{description:'银链·阵', spAtk:14, spDef:10},                                     9:{description:'银链·渊', allPct:0.10, spAtk:20, spDef:14} },
  // ---- rare 3 套 ----
  'set-rare-iron':          { 3:{description:'铁套·甲', def:10, hp:8},              6:{description:'铁套·骨', def:22, hp:18, allPct:0.05},                             9:{description:'铁套·魂', allPct:0.15, def:30, hp:30, specialEffect:'受到致命一击时 1 次免死'} },
  'set-rare-gold':          { 3:{description:'金链·辉', allPct:0.06},               6:{description:'金链·焕', allPct:0.10, atk:8, spAtk:8},                            9:{description:'金链·华', allPct:0.18, hp:20, atk:14, spAtk:14, critRate:0.05} },
  'set-rare-jade':          { 3:{description:'翡翠·灵', spAtk:10, spDef:6},         6:{description:'翡翠·智', spAtk:22, spDef:14, allPct:0.05},                        9:{description:'翡翠·梵', allPct:0.15, spAtk:30, spDef:22, specialEffect:'技能伤害 +15%'} },
  // ---- epic 3 套 ----
  'set-epic-silver':        { 3:{description:'银光·耀', allPct:0.08},               6:{description:'银光·灿', allPct:0.14, hp:20, atk:14, spAtk:14},                   9:{description:'银光·辉', allPct:0.22, hp:30, atk:20, def:20, spAtk:20, spDef:20, spd:14} },
  'set-epic-jade':          { 3:{description:'玉套·灵', spd:10, spAtk:10},          6:{description:'玉套·清', spd:20, spAtk:20, allPct:0.08},                          9:{description:'玉套·空', allPct:0.18, spd:30, spAtk:30, critRate:0.10, specialEffect:'先手 +1 优先级'} },
  'set-epic-firegod':       { 3:{description:'神火·焰', atk:14, critRate:0.04},     6:{description:'神火·燎', atk:30, critRate:0.08, allPct:0.06},                     9:{description:'神火·焚', allPct:0.20, atk:40, critRate:0.15, specialEffect:'暴击伤害 +50%'} },
  // ---- legendary 3 套 ----
  'set-legendary-dragon':   { 3:{description:'龙鳞·爪', atk:15, def:15},            6:{description:'龙鳞·吼', allPct:0.15, critRate:0.10, def:25},                     9:{description:'龙鳞·王', allPct:0.30, critRate:0.20, hp:60, atk:30, def:30, specialEffect:'每场战斗回 30% HP + 受击反伤 20%'} },
  'set-legendary-phoenix':  { 3:{description:'凤翎·掠', spd:18, atk:10},            6:{description:'凤翎·翔', spd:36, allPct:0.12, critRate:0.08},                     9:{description:'凤翎·涅', allPct:0.28, spd:60, critRate:0.20, specialEffect:'濒死时一次复活满血 + 优先级 +2'} },
  'set-legendary-qilin':    { 3:{description:'麒麟·瑞', allPct:0.10},               6:{description:'麒麟·仁', allPct:0.20, hp:30, atk:20, spAtk:20, def:20, spDef:20, spd:15}, 9:{description:'麒麟·圣', allPct:0.35, hp:80, atk:40, def:40, spAtk:40, spDef:40, spd:30, critRate:0.25, specialEffect:'全属性 +35% + 战斗中每回合回 12% HP + 免疫减益'} },
  // ---- star shop 5 套：商城发放的真实 setId，必须参与仓库/战斗结算 ----
  'star-shop-common':       { 3:{description:'新星·启蒙', allPct:0.05},              6:{description:'新星·稳步', hp:10, def:6},                                      9:{description:'新星·全槽位', allPct:0.10, hp:16} },
  'star-shop-uncommon':     { 3:{description:'翠光·专注', allPct:0.06},              6:{description:'翠光·成长', hp:16, def:10, spDef:8},                             9:{description:'翠光·全槽位', allPct:0.13, atk:10, spAtk:10} },
  'star-shop-rare':         { 3:{description:'深海·观察', allPct:0.08},              6:{description:'深海·探究', hp:24, def:16, spDef:12},                             9:{description:'深海·全槽位', allPct:0.17, hp:30, spAtk:18} },
  'star-shop-epic':         { 3:{description:'魔焰·灵感', allPct:0.10},              6:{description:'魔焰·专精', hp:32, atk:20, spAtk:20},                             9:{description:'魔焰·全槽位', allPct:0.22, hp:42, atk:26, spAtk:26, critRate:0.08} },
  'star-shop-legendary':    { 3:{description:'神火·裁决', allPct:0.12},              6:{description:'神火·守护', hp:44, atk:28, def:24, spAtk:28, spDef:24},            9:{description:'神火·全槽位', allPct:0.30, hp:70, atk:36, def:36, spAtk:36, spDef:36, spd:24, critRate:0.15, specialEffect:'学习试炼与战斗中获得星辉守护'} },
});

// 套装计数 helper：扫 9 槽位返回 { setId: count } 映射
function countEquippedSets(eq) {
  const counts = {};
  if (!eq) return counts;
  for (const slot of EQUIPMENT_SLOTS) {
    const item = eq[slot];
    if (!item || typeof item !== 'object') continue;
    const sid = item.setId;
    if (!sid) continue;
    counts[sid] = (counts[sid] || 0) + 1;
  }
  return counts;
}

// 套装加成应用：按 count 选最高档（9>6>3），平加到 out，allPct 按 base 六维加，返回汇总
function applySetBonus(out, base, setCounts) {
  let totalFlat = 0;
  let totalPctAdd = 0;
  const activeBonuses = [];
  for (const [setId, count] of Object.entries(setCounts)) {
    const table = SET_BONUS_TABLE[setId];
    if (!table) continue;
    // 取触发的最高档（3/6/9 都触发，但叶澜规则：高档覆盖低档，只生效最高一档）
    let tier = 0;
    if (count >= 9 && table[9]) tier = 9;
    else if (count >= 6 && table[6]) tier = 6;
    else if (count >= 3 && table[3]) tier = 3;
    if (!tier) continue;
    const bonus = table[tier];
    activeBonuses.push({ setId, tier, description: bonus.description });
    // 平加
    for (const stat of ['hp', 'atk', 'def', 'spAtk', 'spDef', 'spd']) {
      const v = Number(bonus[stat] || 0);
      if (!v) continue;
      out[stat] = (out[stat] || 0) + v;
      totalFlat += v;
    }
    // 百分比加成（按 base 算，避免与平加相乘膨胀）
    const pct = Number(bonus.allPct || 0);
    if (pct > 0) {
      for (const stat of ['hp', 'atk', 'def', 'spAtk', 'spDef', 'spd']) {
        const add = Math.round(Number(base[stat] || 0) * pct);
        out[stat] = (out[stat] || 0) + add;
        totalPctAdd += add;
      }
    }
    // critRate 不入六维，放 out.critRateBonus 累加
    if (bonus.critRate) {
      out.critRateBonus = (out.critRateBonus || 0) + Number(bonus.critRate);
    }
  }
  return { flat: totalFlat, pctAdd: totalPctAdd, active: activeBonuses };
}

// effectiveStats：在 v1.5 战斗适配层 getEntityStats 之上叠加 stars*10 + 装备 bonus
// 不修改 baseStats / stats 元数据，星级与装备加成永远是计算时叠加。
// 装备 bonus（v1.3.0）：遍历 pet.equipment 9 槽位，把每件装备 baseStats 累加到六维。
// pet.equipment 在 v1.3.0 是 9 字段对象 { helmet:{baseStats}|null, ... }，
// 路由层 /api/equipment/pet/:petId 已展开；战斗路径需调用方在调用 effectiveStats 前
// 用 user.equipmentInventory 把 normalize 后的 id 映射展开为带 baseStats 的对象。
// 若 entity.equipment 不是合法对象（旧数组 / 缺字段），equipment bonus 跳过，向后兼容。
export function effectiveStats(entity = {}, meta = null) {
  const base = getEntityStats(meta || entity);
  const stars = Math.max(0, Math.min(6, Number(entity?.stars || 0)));
  const bonus = stars * 10;
  const out = {
    hp: base.hp + bonus,
    atk: base.atk + bonus,
    def: base.def + bonus,
    spAtk: base.spAtk + bonus,
    spDef: base.spDef + bonus,
    spd: base.spd + bonus,
    starBonus: bonus,
  };
  const eq = (entity && entity.equipment && typeof entity.equipment === 'object' && !Array.isArray(entity.equipment)) ? entity.equipment : null;
  let eqBonusTotal = 0;
  if (eq) {
    for (const slot of EQUIPMENT_SLOTS) {
      const item = eq[slot];
      if (!item || typeof item !== 'object' || !item.baseStats) continue;
      for (const stat of ['hp', 'atk', 'def', 'spAtk', 'spDef', 'spd']) {
        const v = Number(item.baseStats[stat] || 0);
        if (!v) continue;
        out[stat] = (out[stat] || 0) + v;
        eqBonusTotal += v;
      }
    }
  }
  out.equipmentBonus = eqBonusTotal;
  // v1.3.2 套装效果：扫 setId 计数 → 触发 3/6/9 档加成（只取最高一档）
  // base 锁定为「未叠装备/星级」前的快照（用于 allPct 百分比加成口径稳定）
  if (eq) {
    const baseSnapshot = {
      hp: base.hp, atk: base.atk, def: base.def,
      spAtk: base.spAtk, spDef: base.spDef, spd: base.spd,
    };
    const setCounts = countEquippedSets(eq);
    if (Object.keys(setCounts).length > 0) {
      const setRes = applySetBonus(out, baseSnapshot, setCounts);
      out.setBonus = setRes.flat + setRes.pctAdd;
      out.setBonusActive = setRes.active;
      out.setCounts = setCounts;
    }
  }
  // v1.8 NG 2026-06-03：精灵常驻特性六维加成（生肖祝福全属性×1.15 / 灵兽直觉速度×1.12 等 stat-start 常驻项）。
  //   在 base+星级+装备+套装之后统一乘上；条件/对战类特性（残血/满血/减伤等）仍由对战循环 hook 处理。
  const am = abilityPassiveStatMods(meta || entity);
  if (am.statMult !== 1 || am.hpMaxMult !== 1 || am.speedMult !== 1) {
    out.hp = Math.round(out.hp * am.statMult * am.hpMaxMult);
    out.atk = Math.round(out.atk * am.statMult);
    out.def = Math.round(out.def * am.statMult);
    out.spAtk = Math.round(out.spAtk * am.statMult);
    out.spDef = Math.round(out.spDef * am.statMult);
    out.spd = Math.round(out.spd * am.statMult * am.speedMult);
    out.abilityStatMult = Number(am.statMult.toFixed(3));
    out.abilitySpeedMult = Number(am.speedMult.toFixed(3));
  }
  return out;
}

// 单次升星：stars+1，等级回到 1 级，经验清零。升星与进化链分离，不再因 Lv100 自动触发。
export function grantStar(pet) {
  if (!pet) return { gained: false, reason: 'no-pet', stars: 0 };
  const cur = Math.max(0, Math.min(6, Number(pet.stars || 0)));
  if (cur >= 6) return { gained: false, reason: 'max-stars', stars: cur };
  pet.stars = cur + 1;
  pet.level = 1;
  pet.exp = 0;
  return { gained: true, stars: pet.stars, isFirstStar: cur === 0, isMaxStar: pet.stars === 6 };
}

// 在 level-up while 循环每一帧之后调用：到顶 + Lv100 只截断溢出，不再自动升星。
export function tryStarUpOnLevelTick(pet, pokemonMeta) {
  if (!pet) return null;
  const maxed = isFinalEvolutionPokemon(pokemonMeta || {});
  pet.evolutionMaxed = !!maxed;
  if (!maxed) return null;
  const stars = Math.max(0, Math.min(6, Number(pet.stars || 0)));
  if (Number(pet.level || 1) >= 100) {
    pet.level = 100;
    pet.exp = 0;
    return { gained: false, capped: true, stars, requiresSynthesis: stars < 6 };
  }
  return null;
}

// 历史用户兼容：在 normalizeUser 之后由 server/index.mjs 调用，注入 pokemonById 查询函数。
// 命中条件：已到顶 + Lv>=100 + stars===0 → 一次性补 1⭐ + level 归 1 + exp 清零。
export function applyHistoricStarGrandfathering(user = {}, pokemonLookup = () => null) {
  const audit = [];
  for (const pet of user?.pokemon || []) {
    const meta = pokemonLookup(Number(pet.pokemonId));
    if (!meta) continue;
    const maxed = isFinalEvolutionPokemon(meta);
    pet.evolutionMaxed = !!maxed;
    if (maxed && Number(pet.level || 1) >= 100 && Number(pet.stars || 0) === 0) {
      pet.stars = 1;
      pet.level = 1;
      pet.exp = 0;
      audit.push({ instanceId: pet.instanceId, pokemonId: pet.pokemonId, granted: 1, reason: 'grandfathering' });
    }
  }
  return audit;
}

export function canSynthesizePokemonStars(target = {}, material = {}) {
  if (!target || !material) return { ok: false, status: 400, reason: '需要选择两只精灵' };
  if (!target.instanceId || !material.instanceId) return { ok: false, status: 400, reason: '精灵实例数据不完整' };
  if (String(target.instanceId) === String(material.instanceId)) return { ok: false, status: 400, reason: '不能用同一只精灵合成' };
  if (Number(target.pokemonId) !== Number(material.pokemonId)) return { ok: false, status: 409, reason: '必须是相同宠物才能合成' };
  const targetStars = Math.max(0, Math.min(6, Number(target.stars || 0)));
  const materialStars = Math.max(0, Math.min(6, Number(material.stars || 0)));
  if (targetStars !== materialStars) return { ok: false, status: 409, reason: '两只精灵必须星级相同才能合成' };
  if (targetStars >= 6) return { ok: false, status: 409, reason: '这只精灵已经是 6 星，不能继续升星' };
  return { ok: true, fromStars: targetStars, toStars: targetStars + 1 };
}

export function synthesizePokemonStars(target = {}, material = {}, { now = new Date().toISOString() } = {}) {
  const check = canSynthesizePokemonStars(target, material);
  if (!check.ok) return check;
  target.stars = check.toStars;
  target.level = 1;
  target.exp = 0;
  target.starHistory = Array.isArray(target.starHistory) ? target.starHistory : [];
  target.starHistory.push({
    from: check.fromStars,
    to: check.toStars,
    materialInstanceId: material.instanceId,
    at: now,
  });
  return { ok: true, fromStars: check.fromStars, toStars: check.toStars, target };
}
// ===== /六星系统 =====

export function estimatePokemonBattlePower(pet = {}, pokemonData = {}) {
  const level = Math.max(1, Number(pet.level || 1));
  const friendship = Math.max(0, Number(pet.friendship || 0));
  const total = statTotal(pokemonData || {});
  const evolutionBonus = (pokemonData?.evolutionTree && Number(pokemonData.evolutionTree.id) !== Number(pokemonData.id)) ? 18 : 0;
  // 六星系统：每颗 ⭐ 给六维全属性 +10 → 60 总和加成。
  // 走与 total*0.22 同口径折算（0.22 系数，60 ≈ +13.2 战力/颗），与 effectiveStats 一致。
  // 不破坏 game-logic.test.mjs 老用例（默认 pet.stars===0 时此项为 0）。
  const stars = Math.max(0, Math.min(6, Number(pet.stars || 0)));
  const starBonus = Math.round(stars * 60 * 0.22);
  const base = Math.round((total * 0.22) + (level * 11) + (friendship * 0.08) + evolutionBonus + starBonus);
  // 疗伤冷却折扣：失败后 10 分钟内同一宠物战力 -20%（沈喆 NG 反馈失败惩罚）
  const healingUntil = pet?.healingUntil ? Date.parse(pet.healingUntil) : 0;
  const healingActive = Number.isFinite(healingUntil) && healingUntil > Date.now();
  const fatigue = Math.max(0, Math.min(50, Number(pet.fatigue || 0)));
  const healingMultiplier = healingActive ? 0.8 : 1;
  const fatigueMultiplier = 1 - Math.min(0.25, fatigue * 0.01);
  return Math.round(base * healingMultiplier * fatigueMultiplier);
}

export function estimateWildPokemonBattlePower(pokemon = {}, wildLevel = 0) {
  const tier = pokemonEncounterTier(pokemon).tier;
  const tierBonus = { common: 0, uncommon: 16, rare: 34, epic: 56, legendary: 88 }[tier] || 0;
  // 沈喆 + 韩明（2026-05-24）：野外难度梯度对 v1 路径生效
  // wildLevel 与 estimatePokemonBattlePower 中的 level*11 对齐，确保古代遗迹 Lv.50+
  // 怪与玩家高级宠物战力对得上；默认 0 = 旧行为（向后兼容 canChallengeCapture / 测试）。
  const lvl = Math.max(0, Number(wildLevel) || 0);
  return Math.round((statTotal(pokemon) * 0.28) + tierBonus + (lvl * 11));
}

export function canChallengeCapture(user = {}, targetPokemon = {}, allPokemon = []) {
  const targetPower = estimateWildPokemonBattlePower(targetPokemon);
  const pets = user?.pokemon || [];
  const candidates = pets.map(pet => {
    const info = (allPokemon || []).find(p => Number(p.id) === Number(pet.pokemonId)) || {};
    return { pet, power: estimatePokemonBattlePower(pet, info) };
  }).sort((a, b) => b.power - a.power);
  const best = candidates[0] || null;
  return { canChallenge: !!best, canWin: !!best && best.power >= targetPower, bestPet: best?.pet || null, bestPower: best?.power || 0, targetPower };
}


export const moveCatalog = {
  tackle: { name: 'tackle', label: '撞击', type: 'normal', power: 40, accuracy: 1, animation: 'impact' },
  quick_attack: { name: 'quick_attack', label: '电光一闪', type: 'normal', power: 40, accuracy: 1, priority: 1, animation: 'dash' },
  ember: { name: 'ember', label: '火花', type: 'fire', power: 40, accuracy: 1, animation: 'fire' },
  water_gun: { name: 'water_gun', label: '水枪', type: 'water', power: 40, accuracy: 1, animation: 'water' },
  vine_whip: { name: 'vine_whip', label: '藤鞭', type: 'grass', power: 45, accuracy: 1, animation: 'slash' },
  thunder_shock: { name: 'thunder_shock', label: '电击', type: 'electric', power: 40, accuracy: 1, animation: 'electric' },
  rock_throw: { name: 'rock_throw', label: '落石', type: 'rock', power: 50, accuracy: 0.95, animation: 'rock' },
  mud_slap: { name: 'mud_slap', label: '掷泥', type: 'ground', power: 35, accuracy: 1, animation: 'ground' },
  gust: { name: 'gust', label: '起风', type: 'flying', power: 40, accuracy: 1, animation: 'wind' },
  confusion: { name: 'confusion', label: '念力', type: 'psychic', power: 50, accuracy: 1, animation: 'psychic' },
};

const typeEffectiveness = {
  fire: { grass: 2, bug: 2, ice: 2, steel: 2, water: 0.5, fire: 0.5, rock: 0.5, dragon: 0.5 },
  water: { fire: 2, rock: 2, ground: 2, water: 0.5, grass: 0.5, dragon: 0.5 },
  grass: { water: 2, rock: 2, ground: 2, fire: 0.5, grass: 0.5, poison: 0.5, flying: 0.5, bug: 0.5, dragon: 0.5, steel: 0.5 },
  electric: { water: 2, flying: 2, grass: 0.5, electric: 0.5, dragon: 0.5, ground: 0 },
  ground: { electric: 2, fire: 2, rock: 2, poison: 2, steel: 2, grass: 0.5, bug: 0.5, flying: 0 },
  rock: { fire: 2, flying: 2, bug: 2, ice: 2, fighting: 0.5, ground: 0.5, steel: 0.5 },
  flying: { grass: 2, fighting: 2, bug: 2, electric: 0.5, rock: 0.5, steel: 0.5 },
  psychic: { fighting: 2, poison: 2, psychic: 0.5, steel: 0.5, dark: 0 },
  normal: { rock: 0.5, steel: 0.5, ghost: 0 },
};

export function battleTypeEffectiveness(moveType = 'normal', defenderTypes = []) {
  const chart = typeEffectiveness[moveType] || {};
  const types = Array.isArray(defenderTypes) && defenderTypes.length ? defenderTypes : ['normal'];
  return Number(types.reduce((m, t) => m * (chart[t] ?? 1), 1).toFixed(2));
}

export function buildPokemonMoveSet(entity = {}, pet = {}) {
  // v1.5：通过适配层取 types，pokemon / creature 共用同一招式映射
  const moves = [moveCatalog.tackle];
  const add = name => { if (moveCatalog[name] && !moves.some(m => m.name === name)) moves.push(moveCatalog[name]); };
  for (const type of getEntityTypes(entity)) {
    if (type === 'fire') add('ember');
    if (type === 'water') add('water_gun');
    if (type === 'grass') add('vine_whip');
    if (type === 'electric') add('thunder_shock');
    if (type === 'rock') add('rock_throw');
    if (type === 'ground') add('mud_slap');
    if (type === 'flying') add('gust');
    if (type === 'psychic') add('confusion');
    if (type === 'normal') add('quick_attack');
  }
  if (Number(pet.level || 1) >= 12) add('quick_attack');
  return moves.slice(0, 4).map(m => ({ ...m }));
}
// v1.5 别名：未来主要按 buildMoveSet 引用；保留 buildPokemonMoveSet 以兼容外部 import。
export const buildMoveSet = buildPokemonMoveSet;

export function petMaxHp(pet = {}, pokemonData = {}) {
  const power = estimatePokemonBattlePower(pet, pokemonData || {});
  return Math.max(30, Math.round(42 + power * 0.35));
}

export function ensurePetHp(pet = {}, pokemonData = {}) {
  const maxHp = petMaxHp(pet, pokemonData || {});
  pet.maxHp = maxHp;
  const current = Number(pet.currentHp);
  if (!Number.isFinite(current)) pet.currentHp = maxHp;
  else pet.currentHp = Math.max(0, Math.min(maxHp, Math.round(current)));
  pet.fainted = pet.currentHp <= 0;
  return { currentHp: pet.currentHp, maxHp: pet.maxHp, fainted: pet.fainted };
}

export function healPetByPercent(pet = {}, pokemonData = {}, percent = 0.05) {
  const before = ensurePetHp(pet, pokemonData || {});
  const pct = Math.max(0, Math.min(1, Number(percent) || 0));
  const amount = Math.max(1, Math.round(before.maxHp * pct));
  pet.currentHp = Math.min(before.maxHp, before.currentHp + amount);
  pet.fainted = pet.currentHp <= 0;
  return { healed: pet.currentHp - before.currentHp, currentHp: pet.currentHp, maxHp: before.maxHp, percent: pct };
}

export function evolvedMasterCatchChance(pokemon = {}) {
  const tier = pokemonEncounterTier(pokemon || {}).tier;
  const table = { common: 0.06, uncommon: 0.05, rare: 0.035, epic: 0.02, legendary: 0.01 };
  return table[tier] || 0.03;
}

function chooseBattleMove(moves = [], defender = {}, random = Math.random) {
  const defTypes = getEntityTypes(defender);
  return [...moves].sort((a, b) => {
    const ae = battleTypeEffectiveness(a.type, defTypes);
    const be = battleTypeEffectiveness(b.type, defTypes);
    return (be * b.power) - (ae * a.power) || random() - 0.5;
  })[0] || moveCatalog.tackle;
}

function battleParticipantSnapshot(user = {}, pet = {}, pokemon = {}) {
  return {
    userId: user.id,
    username: user.username || `user-${user.id || 'unknown'}`,
    pet: { instanceId: pet.instanceId, pokemonId: pet.pokemonId, nickname: pet.nickname, level: Number(pet.level || 1), friendship: Number(pet.friendship || 0), active: !!pet.active },
    pokemon: { id: pokemon.id, name: pokemon.name, displayName: pokemon.displayName, types: pokemon.types || [], sprites: pokemon.sprites || {} },
  };
}

export function resolveWildBattle({ user, pet, petPokemon, targetPokemon, wildLevel = 1, seed = '', now = new Date().toISOString(), maxTurns = 100, startingPlayerHp = null } = {}) {
  if (!user || !pet || !targetPokemon?.id) return { ok: false, status: 400, reason: '战斗参数无效' };
  const petPower = estimatePokemonBattlePower(pet, petPokemon || {});
  const targetPower = estimateWildPokemonBattlePower(targetPokemon, wildLevel);
  const random = rng(`battle:${seed}:${user.id || ''}:${pet.instanceId || ''}:${targetPokemon.id}`);
  const hpState = ensurePetHp(pet, petPokemon || {});
  const playerMaxHp = hpState.maxHp;
  const wildMaxHp = Math.max(30, Math.round(42 + targetPower * 0.35));
  let playerHp = startingPlayerHp === null || startingPlayerHp === undefined
    ? hpState.currentHp
    : Math.max(0, Math.min(playerMaxHp, Math.round(Number(startingPlayerHp) || 0)));
  if (playerHp <= 0) return { ok: false, status: 409, reason: '出战精灵没有体力，请先使用回血道具或答题回血' };
  let wildHp = wildMaxHp;
  const playerMoves = buildPokemonMoveSet(petPokemon || {}, pet);
  const wildMoves = buildPokemonMoveSet(targetPokemon || {}, { level: Math.max(1, Math.round(targetPower / 18)) });
  const turns = [];
  const playerName = pet.nickname || petPokemon?.displayName || '伙伴';
  const wildName = targetPokemon.displayName || title(targetPokemon.name || `pokemon-${targetPokemon.id}`);
  const playerAttack = Math.max(1, petPower);
  const wildAttack = Math.max(1, targetPower);
  // NG 规格：野外对战双方一共 6 回合（与 resolveUserBattle 好友对战一致）。任一方 HP 归零提前结束。
  const turnLimit = Math.max(1, Math.min(250, Math.round(Number(maxTurns) || 100)));
  for (let i = 1; i <= turnLimit && playerHp > 0 && wildHp > 0; i++) {
    const playerMove = chooseBattleMove(playerMoves, targetPokemon, random);
    const pEff = battleTypeEffectiveness(playerMove.type, getEntityTypes(targetPokemon));
    const pDamage = Math.max(1, Math.round(((playerAttack * playerMove.power) / 420) * (0.92 + random() * 0.18) * pEff));
    wildHp = Math.max(0, wildHp - pDamage);
    turns.push({ turn: i, actor: 'player', actorName: playerName, target: 'wild', move: playerMove, damage: pDamage, effectiveness: pEff, targetHp: wildHp, targetMaxHp: wildMaxHp, animation: playerMove.animation, log: `${playerName} 使用${playerMove.label}，造成 ${pDamage} 点伤害${pEff > 1 ? '，效果拔群！' : pEff < 1 ? '，效果一般。' : '。'}` });
    if (wildHp <= 0) break;
    const wildMove = chooseBattleMove(wildMoves, petPokemon || {}, random);
    const wEff = battleTypeEffectiveness(wildMove.type, getEntityTypes(petPokemon || {}));
    const wDamage = Math.max(1, Math.round(((wildAttack * wildMove.power) / 520) * (0.9 + random() * 0.2) * wEff));
    playerHp = Math.max(0, playerHp - wDamage);
    turns.push({ turn: i, actor: 'wild', actorName: wildName, target: 'player', move: wildMove, damage: wDamage, effectiveness: wEff, targetHp: playerHp, targetMaxHp: playerMaxHp, animation: wildMove.animation, log: `${wildName} 使用${wildMove.label}，造成 ${wDamage} 点伤害${wEff > 1 ? '，效果拔群！' : wEff < 1 ? '，效果一般。' : '。'}` });
  }
  const targetFainted = wildHp <= 0;
  // NG 规格：6 回合后血量剩余多的一方获胜（纯血量比例，不掺战力捷径）。
  // 敌方被打死（targetFainted）则本次遭遇不能再抓 → 不算胜。
  // 我方未阵亡（playerHp > 0）且我方剩余血量比例 >= 对手剩余血量比例 = 胜。
  const playerHpRatio = Number((playerHp / playerMaxHp).toFixed(4));
  const wildHpRatio = Number((wildHp / wildMaxHp).toFixed(4));
  const won = playerHp > 0 && targetFainted;
  const outlasted = playerHp > 0 && (won || wildHp < wildMaxHp);
  const expGained = outlasted ? Math.max(10, Math.round(targetPower / 8)) : Math.max(3, Math.round(targetPower / 18));
  pet.exp = Number(pet.exp || 0) + expGained;
  pet.friendship = Number(pet.friendship || 0) + (outlasted ? 3 : 1);
  pet.maxHp = playerMaxHp;
  pet.currentHp = playerHp;
  pet.fainted = playerHp <= 0;
  const log = [
    `${playerName} 出战，对手是 ${wildName}。`,
    ...turns.map(t => t.log),
    `对手剩余 HP ${wildHp}/${wildMaxHp}；我方剩余 HP ${playerHp}/${playerMaxHp}。`,
    targetFainted ? '对手被打倒了，本次遭遇无法再捕捉。' : won ? '挑战胜利！对手体力降低，本次捕捉率提高。' : '挑战失败，对手暂时无法捕捉。',
  ];
  log[log.length - 1] = won ? '挑战胜利！对手被击败，本次可以尝试捕捉。' : '挑战失败，出战精灵体力归零，需要回血后才能继续出战。';
  return { ok: true, won, targetFainted, canCatch: won, petPower, targetPower, petRoll: playerAttack, targetRoll: wildAttack, expGained, log, turns, playerMoves, wildMoves, playerHp, playerMaxHp, wildHp, wildMaxHp, wildHpRatio: Number((wildHp / wildMaxHp).toFixed(4)), playerHpRatio: Number((playerHp / playerMaxHp).toFixed(4)), at: now };
}

/**
 * 失败惩罚（沈喆 NG 反馈：失败要有代价）
 * - friendship -2、fatigue +2、exp -10% cap 到 0
 * - 进入 10 分钟疗伤冷却 healingUntil（estimatePokemonBattlePower 会 -20%）
 * - 给一个"对手弱点提示"（前端展示）
 * - 通过 env PET_PARADISE_DISABLE_LOSS_PENALTY=1 可整体跳过（测试用）
 * 不在 resolveWildBattle 内部直接调用，避免影响 game-logic.test.mjs 的 deterministic 断言；
 * server/index.mjs 在 battle.won === false 时显式调用。
 */
export function applyWildBattleLossPenalty({ pet, targetPokemon, now = new Date().toISOString(), disabled = process.env.PET_PARADISE_DISABLE_LOSS_PENALTY === '1' } = {}) {
  if (!pet || disabled) return { applied: false, reason: disabled ? 'disabled-by-env' : 'no-pet', weaknessHint: null };
  const prevFriendship = Number(pet.friendship || 0);
  const prevExp = Number(pet.exp || 0);
  const prevFatigue = Number(pet.fatigue || 0);
  pet.friendship = Math.max(0, prevFriendship - 2);
  pet.fatigue = Math.min(50, prevFatigue + 2);
  const expLoss = Math.max(0, Math.round(prevExp * 0.1));
  pet.exp = Math.max(0, prevExp - expLoss);
  const tenMinutes = 10 * 60 * 1000;
  const base = Number.isFinite(Date.parse(now)) ? Date.parse(now) : Date.now();
  pet.healingUntil = new Date(base + tenMinutes).toISOString();
  // 弱点提示：对手第一个类型的克制类型，前端做"了解到对手弱点"展示
  let weaknessHint = null;
  const firstType = (targetPokemon?.types || [])[0];
  if (firstType) {
    const attackerTypes = Object.keys(typeEffectiveness).filter(t => Number(typeEffectiveness[t]?.[firstType] || 1) > 1);
    if (attackerTypes.length) weaknessHint = { defenderType: firstType, weakAgainst: attackerTypes };
  }
  return { applied: true, friendshipDelta: pet.friendship - prevFriendship, expDelta: pet.exp - prevExp, fatigueDelta: pet.fatigue - prevFatigue, healingUntil: pet.healingUntil, weaknessHint };
}

export function resolveUserBattle({ challenger, challengerPet, challengerPokemon, opponent, opponentPet, opponentPokemon, seed = '', now = new Date().toISOString() } = {}) {
  if (!challenger?.id || !opponent?.id || !challengerPet?.pokemonId || !opponentPet?.pokemonId) return { ok: false, status: 400, reason: '对战参数无效' };
  if (!challengerPokemon?.id || !opponentPokemon?.id) return { ok: false, status: 400, reason: '出战精灵资料缺失' };
  const random = rng(`user-battle:${seed}:${challenger.id}:${challengerPet.instanceId || ''}:${opponent.id}:${opponentPet.instanceId || ''}`);
  const challengerPower = estimatePokemonBattlePower(challengerPet, challengerPokemon);
  const opponentPower = estimatePokemonBattlePower(opponentPet, opponentPokemon);
  const challengerMaxHp = Math.max(30, Math.round(46 + challengerPower * 0.38));
  const opponentMaxHp = Math.max(30, Math.round(46 + opponentPower * 0.38));
  let challengerHp = challengerMaxHp;
  let opponentHp = opponentMaxHp;
  const challengerMoves = buildPokemonMoveSet(challengerPokemon, challengerPet);
  const opponentMoves = buildPokemonMoveSet(opponentPokemon, opponentPet);
  const challengerName = challengerPet.nickname || challengerPokemon.displayName || title(challengerPokemon.name || `pokemon-${challengerPokemon.id}`);
  const opponentName = opponentPet.nickname || opponentPokemon.displayName || title(opponentPokemon.name || `pokemon-${opponentPokemon.id}`);
  const turns = [];
  for (let turn = 1; turn <= 6 && challengerHp > 0 && opponentHp > 0; turn++) {
    const firstIsChallenger = turn % 2 === 1;
    for (const actor of firstIsChallenger ? ['challenger', 'opponent'] : ['opponent', 'challenger']) {
      if (challengerHp <= 0 || opponentHp <= 0) break;
      const isChallenger = actor === 'challenger';
      const move = chooseBattleMove(isChallenger ? challengerMoves : opponentMoves, isChallenger ? opponentPokemon : challengerPokemon, random);
      const effectiveness = battleTypeEffectiveness(move.type, getEntityTypes(isChallenger ? opponentPokemon : challengerPokemon));
      const attack = Math.max(1, isChallenger ? challengerPower : opponentPower);
      const damage = Math.max(1, Math.round(((attack * move.power) / 500) * (0.9 + random() * 0.2) * effectiveness));
      if (isChallenger) opponentHp = Math.max(0, opponentHp - damage);
      else challengerHp = Math.max(0, challengerHp - damage);
      const actorName = isChallenger ? challengerName : opponentName;
      const targetName = isChallenger ? opponentName : challengerName;
      turns.push({ turn, actor, actorName, target: isChallenger ? 'opponent' : 'challenger', targetName, move, damage, effectiveness, targetHp: isChallenger ? opponentHp : challengerHp, targetMaxHp: isChallenger ? opponentMaxHp : challengerMaxHp, animation: move.animation, log: `${actorName} 使用${move.label}攻击 ${targetName}，造成 ${damage} 点伤害${effectiveness > 1 ? '，效果拔群！' : effectiveness < 1 ? '，效果一般。' : '。'}` });
    }
  }
  const winner = challengerHp === opponentHp ? 'draw' : challengerHp <= 0 ? 'opponent' : opponentHp <= 0 ? 'challenger' : (challengerHp / challengerMaxHp) === (opponentHp / opponentMaxHp) ? 'draw' : (challengerHp / challengerMaxHp) > (opponentHp / opponentMaxHp) ? 'challenger' : 'opponent';
  const log = [
    `${challenger.username || '挑战者'} 向 ${opponent.username || '好友'} 发起好友 PK：${challengerName} vs ${opponentName}。`,
    ...turns.map(t => t.log),
    `终局 HP：${challengerName} ${challengerHp}/${challengerMaxHp}；${opponentName} ${opponentHp}/${opponentMaxHp}。`,
    winner === 'draw' ? '双方势均力敌，PK 以平局结束。' : `${winner === 'challenger' ? challengerName : opponentName} 赢得本次好友 PK。`,
  ];
  return {
    ok: true,
    mode: 'friend-battle',
    winner,
    challengerPower,
    opponentPower,
    challengerHp,
    challengerMaxHp,
    opponentHp,
    opponentMaxHp,
    participants: { challenger: battleParticipantSnapshot(challenger, challengerPet, challengerPokemon), opponent: battleParticipantSnapshot(opponent, opponentPet, opponentPokemon) },
    turns,
    log,
    at: now,
  };
}

export function catchChance({ pokemon, ball = 'poke-ball', hpRatio = null, evolvedAfterBattle = false } = {}) {
  const ballRule = wildBallRules[String(ball || '')];
  if (!ballRule) return 0;
  if (evolvedAfterBattle) return ball === 'master-ball' ? evolvedMasterCatchChance(pokemon || {}) : 0;
  const tierInfo = pokemonEncounterTier(pokemon || {});
  if (ball === 'master-ball') {
    const masterTable = { common: 0.86, uncommon: 0.72, rare: 0.52, epic: 0.32, legendary: 0.16 };
    return masterTable[tierInfo.tier] || 0.45;
  }
  let chance = tierInfo.baseCatch * ballRule.multiplier;
  const ratio = hpRatio === null || hpRatio === undefined ? null : Math.max(0, Math.min(1, Number(hpRatio)));
  if (Number.isFinite(ratio)) {
    const missingHp = 1 - ratio;
    const hpScale = { common: 0.72, uncommon: 0.6, rare: 0.28, epic: 0.16, legendary: 0.08 }[tierInfo.tier] || 0.3;
    chance *= (1 + missingHp * hpScale);
  }
  return Number(Math.max(0.01, Math.min(0.9, chance)).toFixed(4));
}

function pokedexEntry(user, pokemon, now) {
  user.pokedex ||= {};
  const key = String(pokemon.id);
  user.pokedex[key] ||= { pokemonId: pokemon.id, seenCount: 0, caughtCount: 0, firstSeenAt: now, lastSeenAt: now, firstCaughtAt: null, lastCaughtAt: null, regions: [] };
  user.pokedex[key].regions = Array.isArray(user.pokedex[key].regions) ? user.pokedex[key].regions : [];
  return user.pokedex[key];
}

export function recordPokedexSeen(user = {}, pokemon = {}, { now = new Date().toISOString(), regionId = null } = {}) {
  if (!user || !pokemon?.id) return null;
  const entry = pokedexEntry(user, pokemon, now);
  entry.seenCount = Number(entry.seenCount || 0) + 1;
  entry.firstSeenAt ||= now;
  entry.lastSeenAt = now;
  if (regionId && !entry.regions.includes(regionId)) entry.regions.push(regionId);
  return entry;
}

export function recordPokedexCaught(user = {}, pokemon = {}, { now = new Date().toISOString(), regionId = null } = {}) {
  if (!user || !pokemon?.id) return null;
  const entry = pokedexEntry(user, pokemon, now);
  entry.caughtCount = Number(entry.caughtCount || 0) + 1;
  entry.firstCaughtAt ||= now;
  entry.lastCaughtAt = now;
  if (regionId && !entry.regions.includes(regionId)) entry.regions.push(regionId);
  return entry;
}

function safePokedexPokemon(p = {}) {
  return { id: p.id, name: p.name, displayName: p.displayName, types: p.types || [], sprites: p.sprites || {}, totalStats: p.totalStats };
}

export function buildPokedexView(user = {}, allPokemon = []) {
  const pokedex = user.pokedex || {};
  // v1.7.2 许斌（NG P0 "图鉴里还有 Pokemon 232/N°0232 这种默认徽记占位"）：
  // De-Pokemon 后只剩 120 只原创精灵。图鉴里 >120 的老宝可梦 ID 在 creatures 池找不到，
  // 原 fallback 成英文占位 "Pokemon {id}" + 泛徽记图标。NG 要求老宝可梦资产删除后用户图鉴里也不该存在。
  // 过滤掉 id>120（或不在 allPokemon 池）的老条目，只展示真实的 1-120 原创精灵。
  const validIds = new Set((allPokemon || []).map(p => Number(p.id)));
  const entries = Object.values(pokedex)
    .filter(e => Number(e?.pokemonId) && Number(e?.seenCount || 0) > 0)
    .filter(e => validIds.has(Number(e.pokemonId))) // 删老宝可梦占位条目
    .sort((a, b) => Number(a.pokemonId) - Number(b.pokemonId))
    .map(e => {
      const pokemon = allPokemon.find(p => Number(p.id) === Number(e.pokemonId)) || { id: Number(e.pokemonId), name: `pokemon-${e.pokemonId}`, displayName: `精灵 #${e.pokemonId}` };
      const tierInfo = pokemonEncounterTier(pokemon);
      return { pokemon: safePokedexPokemon(pokemon), tier: tierInfo.tier, tierLabel: tierInfo.label, seen: Number(e.seenCount || 0) > 0, caught: Number(e.caughtCount || 0) > 0, seenCount: Number(e.seenCount || 0), caughtCount: Number(e.caughtCount || 0), firstSeenAt: e.firstSeenAt || null, lastSeenAt: e.lastSeenAt || null, firstCaughtAt: e.firstCaughtAt || null, lastCaughtAt: e.lastCaughtAt || null, regions: e.regions || [] };
    });
  return { summary: { seenCount: entries.length, caughtCount: entries.filter(e => e.caught).length, total: allPokemon.length }, entries };
}

function bagEntryName(item = {}) { return item.name || item.id; }

// v1.7.2 许斌（NG P0 "背包有捕捉卡却报没有可用卡牌"）：MySQL 模式下 bag 卡牌经 user_inventory_items
// 往返后，匹配字段可能是 name / 数字 item_id / edu- 前缀 id / item_key。统一容错匹配：
// 只要 item 的 name/id 任一等于 ballId，或去掉 'edu-' 前缀后等于 ballId，即视为同一捕捉卡牌。
export function ballMatches(item = {}, ballId = '') {
  if (!item || !ballId) return false;
  const cands = [item.name, item.id, item.itemKey, item.item_key]
    .filter(v => v != null)
    .map(v => String(v));
  const target = String(ballId);
  return cands.some(c => c === target || c.replace(/^edu-/, '') === target);
}
export function bagBallQty(user = {}, ballId = '') {
  return (user.bag || []).filter(i => ballMatches(i, ballId)).reduce((s, i) => s + Number(i.qty || 0), 0);
}

export function attemptCatch({ user, pokemon, ball = 'poke-ball', seed = '', now = new Date().toISOString(), allowEvolved = false, hpRatio = null, evolvedAfterBattle = false } = {}) {
  if (!user || !pokemon?.id) return { ok: false, status: 400, reason: '捕捉参数无效' };
  if (!wildBallRules[ball]) return { ok: false, status: 400, reason: '不支持的卡牌' };
  if (isZodiacSpecialPokemon(pokemon)) return { ok: false, status: 403, reason: '生肖灵兽无法直接抓捕，只能通过合成或星辉商城抽卡获得' };
  if (!allowEvolved && !canDirectCatchPokemon(pokemon)) return { ok: false, status: 403, reason: '已进化精灵必须先挑战胜利，或由基础形态通过学习进化获得' };
  const isEvolvedTarget = !canDirectCatchPokemon(pokemon);
  const lowChanceEvolvedCapture = evolvedAfterBattle || (allowEvolved && isEvolvedTarget);
  if (lowChanceEvolvedCapture && ball !== 'master-ball') return { ok: false, status: 403, reason: '已进化精灵战胜后也只能使用大师卡牌低概率捕捉' };
  user.bag ||= [];
  user.pokemon ||= [];
  // 容错匹配（MySQL 往返后字段可能是 name/数字id/edu-前缀）
  const item = user.bag.find(i => ballMatches(i, ball) && Number(i.qty || 0) > 0);
  if (!item) return { ok: false, status: 409, reason: '没有可用的卡牌' };
  item.qty -= 1;
  const chance = catchChance({ pokemon, ball, hpRatio, evolvedAfterBattle: lowChanceEvolvedCapture });
  const roll = lowChanceEvolvedCapture ? Number(rng(`catch:${seed}:${user.id || ''}:${pokemon.id}:${ball}:evolved`)().toFixed(4)) : Number(rng(`catch:${seed}:${user.id || ''}:${pokemon.id}:${ball}`)().toFixed(4));
  const success = roll < chance;
  let pet = null;
  if (success) {
    pet = { instanceId: `wild-${pokemon.id}-${hashString(`${seed}:${now}`).toString(16)}`, pokemonId: pokemon.id, nickname: pokemon.displayName || title(pokemon.name || `pokemon-${pokemon.id}`), level: 1, exp: 0, friendship: 0, obtainedAt: now, source: 'wild-catch', active: user.pokemon.length === 0, evolutionHistory: [] };
    user.pokemon.push(pet);
  }
  return { ok: true, success, chance, roll, tier: pokemonEncounterTier(pokemon).tier, ball, pet };
}

export function flattenEvolutionTree(tree) {
  const out = [];
  function walk(node, depth = 0, parentId = null) {
    if (!node) return;
    out.push({ ...node, depth, parentId });
    for (const child of node.evolvesTo || []) walk(child, depth + 1, node.id);
  }
  walk(tree);
  return out;
}

export function findEvolutionNode(tree, pokemonId) {
  if (!tree) return null;
  if (tree.id === pokemonId) return tree;
  for (const child of tree.evolvesTo || []) {
    const found = findEvolutionNode(child, pokemonId);
    if (found) return found;
  }
  return null;
}

export function formatEvolutionRequirement(req = {}) {
  const parts = [];
  if (req.minLevel) parts.push(`Lv.${req.minLevel}`);
  const items = evolutionRequirementItems(req);
  if (items.length) {
    parts.push(...items.map(item => `使用 ${title(item.name)}${item.qty > 1 ? ` x${item.qty}` : ''}`));
  }
  if (req.minHappiness) parts.push(`亲密度 ${req.minHappiness}`);
  if (req.knownMove) parts.push(`学会 ${title(req.knownMove)}`);
  if (req.location) parts.push(`地点 ${title(req.location)}`);
  if (req.timeOfDay) parts.push(req.timeOfDay);
  if (req.gender) parts.push(`性别 ${req.gender}`);
  if (!parts.length && req.trigger) parts.push(title(req.trigger));
  return parts.join(' + ') || '特殊条件';
}

const DEFAULT_QUESTION_BANK_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data/question-bank');
const DEFAULT_LEARNING_PATH_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data/learning-paths');
// P3 第一批（ADR-P3-new-subjects-2026-05-24）：追加 history / geography。
// 在 P3 题库 JSON（沈喆产）落码前，loadQuestionBankSubject 已有 fallback 到 math，
// QUESTION_BANK_SUBJECTS 提前加上让 validateQuestionBankData / learning-path 校验可识别。
const QUESTION_BANK_SUBJECTS = ['math', 'english', 'chinese', 'science', 'logic', 'history', 'geography'];
const subjectNames = { math: '数学', english: '英语', chinese: '语文', science: '科学', logic: '逻辑', history: '历史', geography: '地理' };

export function questionBankDir() {
  return process.env.PET_PARADISE_QUESTION_BANK_DIR || DEFAULT_QUESTION_BANK_DIR;
}

function questionBankPath(subject) {
  return path.join(questionBankDir(), `${subject}.json`);
}

function validationError(message) {
  return Object.assign(new Error(message), { status: 400 });
}

function assertPlainObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw validationError(`${label} 必须是对象`);
}

function atomicWriteJson(file, data) {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  renameSync(tmp, file);
}

function safeChoices(items, pick, key) {
  // Goal: always emit 4 unique (by stringified value) options so the
  // downstream `new Set([...].map(String))` + `slice(0,4)` always lands on 4.
  // Strategy: keep pick[key] first, then walk the full items pool (already
  // deterministically shuffled upstream) collecting distinct stringified
  // values. Fall back to __pad-N only when the pool genuinely has <4 values.
  const out = [pick[key]];
  const seen = new Set([String(pick[key])]);
  const list = Array.isArray(items) ? items : [];
  for (const w of list) {
    if (out.length >= 4) break;
    if (!w || typeof w !== 'object') continue;
    const v = w[key];
    if (v === undefined || v === null || v === '') continue;
    const s = String(v);
    if (seen.has(s)) continue;
    seen.add(s);
    out.push(v);
  }
  let padIdx = 1;
  while (out.length < 4) {
    const pad = `__pad-${padIdx++}`;
    if (!seen.has(pad)) {
      seen.add(pad);
      out.push(pad);
    }
  }
  return out;
}

const templateFactories = {
  'math-add': () => ({ prompt: ({ a, b }) => `计算：${a} + ${b} = ?`, answer: ({ a, b }) => a + b, choices: ({ a, b }) => [a + b, a + b + 1, a + b - 1, a + b + 3] }),
  'math-sub': () => ({ prompt: ({ a, b }) => `计算：${a} - ${b} = ?`, answer: ({ a, b }) => a - b, choices: ({ a, b }) => [a - b, a - b + 2, a - b - 2, a + b] }),
  'math-mul': () => ({ prompt: ({ a, b }) => `计算：${a} × ${b} = ?`, answer: ({ a, b }) => a * b, choices: ({ a, b }) => [a * b, a * b + a, a * b - b, a + b] }),
  'math-division': () => ({ prompt: ({ a, b }) => `计算：${a * b} ÷ ${b} = ?`, answer: ({ a }) => a, choices: ({ a, b }) => [a, a + 1, Math.max(1, a - 1), b] }),
  'math-word-apples': () => ({ prompt: ({ a, b }) => `小明有 ${a} 个苹果，又买了 ${b} 个，一共有多少个？`, answer: ({ a, b }) => a + b, choices: ({ a, b }) => [a + b, a + b - 1, a + b + 2, Math.max(0, a - b)] }),
  'math-word-share': () => ({ prompt: ({ a, b }) => `${a * b} 颗糖平均分给 ${b} 个小朋友，每人几颗？`, answer: ({ a }) => a, choices: ({ a, b }) => [a, b, a + b, Math.max(1, a - b)] }),
  'math-area': () => ({ prompt: ({ a, b }) => `一个长方形长 ${a} 厘米，宽 ${b} 厘米，面积是多少平方厘米？`, answer: ({ a, b }) => a * b, choices: ({ a, b }) => [a * b, 2 * (a + b), a + b, a * b + a] }),
  'math-perimeter': () => ({ prompt: ({ a, b }) => `一个长方形长 ${a} 厘米，宽 ${b} 厘米，周长是多少厘米？`, answer: ({ a, b }) => 2 * (a + b), choices: ({ a, b }) => [2 * (a + b), a * b, a + b, 2 * a + b] }),
  'math-fraction': () => ({ prompt: ({ a, b }) => `把 ${a}/${b} 化成小数，结果最接近？`, answer: ({ a, b }) => Number((a / b).toFixed(2)), choices: ({ a, b }) => [Number((a / b).toFixed(2)), Number(((a + 1) / b).toFixed(2)), Number((a / (b + 1)).toFixed(2)), Number((b / a).toFixed(2))] }),
  'math-average': () => ({ prompt: ({ a, b, c }) => `${a}、${b}、${c} 三个数的平均数是多少？`, answer: ({ a, b, c }) => Number(((a + b + c) / 3).toFixed(1)), choices: ({ a, b, c }) => [Number(((a + b + c) / 3).toFixed(1)), a + b + c, Math.max(a, b, c), Math.min(a, b, c)] }),
  'english-vocab-color': () => ({ prompt: ({ word }) => `英文单词 “${word.en}” 的中文意思是？`, answer: ({ word }) => word.zh, choices: ({ words, word }) => safeChoices(words, word, 'zh') }),
  'english-vocab-cn': () => ({ prompt: ({ word }) => `“${word.zh}” 的英文是？`, answer: ({ word }) => word.en, choices: ({ words, word }) => safeChoices(words, word, 'en') }),
  'english-article': () => ({ prompt: ({ word }) => `选择正确短语：___ ${word.en}`, answer: ({ word }) => /^[aeiou]/i.test(word.en) ? `an ${word.en}` : `a ${word.en}`, choices: ({ word }) => [/^[aeiou]/i.test(word.en) ? `an ${word.en}` : `a ${word.en}`, `the ${word.en}s`, `${word.en}ing`, `many ${word.en}`] }),
  'english-plural': () => ({ prompt: ({ word }) => `“${word.en}” 的复数形式最可能是？`, answer: ({ word }) => word.plural || `${word.en}s`, choices: ({ word }) => [word.plural || `${word.en}s`, `${word.en}ed`, `${word.en}ing`, word.en] }),
  'english-sentence': () => ({ prompt: ({ word }) => `选出包含 “${word.en}” 的正确句子。`, answer: ({ word }) => `I like the ${word.en}.`, choices: ({ word }) => [`I like the ${word.en}.`, `I likes ${word.en}.`, `${word.en} are a.`, `Me ${word.en} like.`] }),
  'chinese-pinyin': () => ({ prompt: ({ word }) => `词语“${word.text}”的拼音是？`, answer: ({ word }) => word.pinyin, choices: ({ words, word }) => safeChoices(words, word, 'pinyin') }),
  'chinese-synonym': () => ({ prompt: ({ word }) => `“${word.text}”的近义词是？`, answer: ({ word }) => word.syn, choices: ({ words, word }) => safeChoices(words, word, 'syn') }),
  'chinese-antonym': () => ({ prompt: ({ word }) => `“${word.text}”的反义词是？`, answer: ({ word }) => word.ant, choices: ({ words, word }) => safeChoices(words, word, 'ant') }),
  'chinese-classifier': () => ({ prompt: ({ word }) => `选择合适的量词：一（ ）${word.noun}`, answer: ({ word }) => word.classifier, choices: ({ words, word }) => safeChoices(words, word, 'classifier') }),
  'chinese-sentence-order': () => ({ prompt: ({ word }) => `把词语连成通顺句子：${word.words.join(' / ')}`, answer: ({ word }) => word.sentence, choices: ({ words, word }) => safeChoices(words, word, 'sentence') }),
  'science-animal-class': () => ({ prompt: ({ word }) => `${word.animal} 属于哪一类动物？`, answer: ({ word }) => word.class, choices: ({ words, word }) => safeChoices(words, word, 'class') }),
  'science-planet-order': () => ({ prompt: ({ word }) => `太阳系中第 ${word.order} 颗行星是？`, answer: ({ word }) => word.planet, choices: ({ words, word }) => safeChoices(words, word, 'planet') }),
  // v1.7.2 陆衡（NG 学习副本科学题"undefined 变成 undefined"）：
  // science.json 里有两种素材 shape：
  //   A) 旧/未打 kind 的 word：含 from/to/change（change=答案，如"凝固"）
  //   B) 打了 kind="science-state-change" 的 word：只有 change(=过程描述如"水变成冰")+name(=答案如"凝固")，无 from/to
  // 严格 kind 过滤命中 B 时，word.from/word.to 为 undefined → prompt 出"undefined 变成 undefined"。
  // 修：prompt 优先用 from/to；缺失时回落到 change 描述本身；answer 优先 name(B)，否则 change(A)；choices 同步取真值字段。
  'science-state-change': () => ({
    prompt: ({ word }) => (word.from && word.to) ? `${word.from} 变成 ${word.to} 的过程叫做？` : `“${word.change || word.desc || '物质状态变化'}”这个过程叫做？`,
    answer: ({ word }) => word.name || word.change,
    choices: ({ words, word }) => safeChoices(words, word, word.name != null ? 'name' : 'change'),
  }),
  'science-body-system': () => ({ prompt: ({ word }) => `${word.organ} 主要属于人体哪个系统？`, answer: ({ word }) => word.system, choices: ({ words, word }) => safeChoices(words, word, 'system') }),
  'logic-sequence-plus': () => ({ prompt: ({ a, b }) => `找规律：${a}, ${a + b}, ${a + 2 * b}, ?`, answer: ({ a, b }) => a + 3 * b, choices: ({ a, b }) => [a + 3 * b, a + 2 * b + 1, a + 4 * b, a + b] }),
  'logic-sequence-double': () => ({ prompt: ({ b }) => `找规律：${b}, ${b * 2}, ${b * 4}, ?`, answer: ({ b }) => b * 8, choices: ({ b }) => [b * 8, b * 6, b * 4 + 2, b * 10] }),
  'logic-odd-one': () => ({ prompt: ({ word }) => `找出不同类的一项：${word.items.join('、')}`, answer: ({ word }) => word.oddAnswer, choices: ({ word }) => word.items }),
  'logic-true-false': () => ({ prompt: ({ word }) => `如果“${word.rule}”，那么 ${word.caseText}？`, answer: ({ word }) => word.answer, choices: () => ['一定正确', '一定错误', '无法确定', '与规则无关'] }),
  // ============================================================
  // P0 题型扩展（韩明 / 2026-05-24） — 详见 docs/ADR-question-types-expansion-2026-05-24.md
  // type:'fill-in-blank'      → 单文本输入，answers[] 任一命中即对
  // type:'true-false'         → 两按钮 对/错，answer = boolean
  // type:'short-answer'       → textarea，命中 ≥ minKeywords 个 keywords 即对
  // 注意：generateQuestionSet 会把 question 的 type 字段透传到前端；
  // safeQuestion 仍只剥掉 answer/answers/keywords 等真值字段。
  // ============================================================
  // --- 填空（chinese / english / math） ---
  'chinese-pinyin-fill': () => ({
    type: 'fill-in-blank',
    prompt: ({ word }) => `请写出"${word.text}"的拼音（拼音之间空格分隔）：`,
    answer: ({ word }) => word.pinyin,
    answers: ({ word }) => [word.pinyin, String(word.pinyin || '').replace(/\s+/g, ''), String(word.pinyin || '').toLowerCase()],
    caseSensitive: () => false,
    trimWhitespace: () => true,
  }),
  'chinese-synonym-fill': () => ({
    type: 'fill-in-blank',
    prompt: ({ word }) => `请写出"${word.text}"的近义词（一个即可）：`,
    answer: ({ word }) => word.syn,
    answers: ({ word }) => [word.syn],
    caseSensitive: () => false,
    trimWhitespace: () => true,
  }),
  'english-vocab-fill': () => ({
    type: 'fill-in-blank',
    prompt: ({ word }) => `请写出"${word.zh}"的英文：`,
    answer: ({ word }) => word.en,
    answers: ({ word }) => [word.en, String(word.en || '').toLowerCase()],
    caseSensitive: () => false,
    trimWhitespace: () => true,
  }),
  'english-plural-fill': () => ({
    type: 'fill-in-blank',
    prompt: ({ word }) => `请写出"${word.en}"的复数形式：`,
    answer: ({ word }) => word.plural || `${word.en}s`,
    answers: ({ word }) => [word.plural || `${word.en}s`, `${word.en}s`],
    caseSensitive: () => false,
    trimWhitespace: () => true,
  }),
  'math-add-fill': () => ({
    type: 'fill-in-blank',
    prompt: ({ a, b }) => `请填空：${a} + ${b} = ___`,
    answer: ({ a, b }) => a + b,
    answers: ({ a, b }) => [String(a + b)],
    caseSensitive: () => false,
    trimWhitespace: () => true,
  }),
  'math-mul-fill': () => ({
    type: 'fill-in-blank',
    prompt: ({ a, b }) => `请填空：${a} × ${b} = ___`,
    answer: ({ a, b }) => a * b,
    answers: ({ a, b }) => [String(a * b)],
    caseSensitive: () => false,
    trimWhitespace: () => true,
  }),
  'science-animal-fill': () => ({
    type: 'fill-in-blank',
    prompt: ({ word }) => `${word.animal} 属于哪一类动物？请填空：___`,
    answer: ({ word }) => word.class,
    answers: ({ word }) => [word.class],
    caseSensitive: () => false,
    trimWhitespace: () => true,
  }),
  'logic-sequence-fill': () => ({
    type: 'fill-in-blank',
    prompt: ({ a, b }) => `找规律填空：${a}, ${a + b}, ${a + 2 * b}, ___`,
    answer: ({ a, b }) => a + 3 * b,
    answers: ({ a, b }) => [String(a + 3 * b)],
    caseSensitive: () => false,
    trimWhitespace: () => true,
  }),
  // --- 判断（true-false） ---
  'chinese-pinyin-tf': () => ({
    type: 'true-false',
    prompt: ({ word, words }) => {
      const other = (words || []).find(w => w && w.pinyin && w.pinyin !== word.pinyin) || word;
      const useRight = (String(word.text || '').length + String(word.pinyin || '').length) % 2 === 0;
      const shown = useRight ? word.pinyin : other.pinyin;
      return `判断：词语"${word.text}"的拼音是"${shown}"。`;
    },
    answer: ({ word, words }) => {
      const useRight = (String(word.text || '').length + String(word.pinyin || '').length) % 2 === 0;
      return useRight;
    },
    answers: () => [],
    caseSensitive: () => false,
    trimWhitespace: () => true,
  }),
  'english-vocab-tf': () => ({
    type: 'true-false',
    prompt: ({ word, words }) => {
      const other = (words || []).find(w => w && w.zh && w.zh !== word.zh) || word;
      const useRight = (String(word.en || '').length) % 2 === 0;
      const shown = useRight ? word.zh : other.zh;
      return `判断："${word.en}" 的中文意思是 "${shown}"。`;
    },
    answer: ({ word }) => (String(word.en || '').length) % 2 === 0,
    answers: () => [],
    caseSensitive: () => false,
    trimWhitespace: () => true,
  }),
  'math-equation-tf': () => ({
    type: 'true-false',
    prompt: ({ a, b, c }) => {
      const showRight = c % 2 === 0;
      const shown = showRight ? (a + b) : (a + b + 1);
      return `判断：${a} + ${b} = ${shown}。`;
    },
    answer: ({ c }) => c % 2 === 0,
    answers: () => [],
    caseSensitive: () => false,
    trimWhitespace: () => true,
  }),
  'science-planet-tf': () => ({
    type: 'true-false',
    // v1.7.2 陆衡（NG 学习副本科学题"判断：太阳系中第 undefined 颗行星是 undefined"）：
    // 打了 kind="science-planet-tf" 的素材是 {statement, answer:"正确"/"错误"}，并没有 order/planet 字段，
    // 旧 prompt 直接拼 word.order/word.planet → 出 undefined。改为：素材带 statement 时直接用 statement 作判断句；
    // 仅在退化到旧 order/planet 形态素材时才回落老拼法。
    prompt: ({ word, words }) => {
      if (word && word.statement) return `判断：${word.statement}。`;
      const other = (words || []).find(w => w && w.planet && w.planet !== word.planet) || word;
      const useRight = (Number(word.order || 1)) % 2 === 1;
      const shown = useRight ? word.planet : (other.planet || word.planet);
      return `判断：太阳系中第 ${word.order || 1} 颗行星是 ${shown || '地球'}。`;
    },
    answer: ({ word }) => (word && word.statement)
      ? String(word.answer || '').includes('正确')
      : (Number(word.order || 1)) % 2 === 1,
    answers: () => [],
    caseSensitive: () => false,
    trimWhitespace: () => true,
  }),
  'logic-rule-tf': () => ({
    type: 'true-false',
    prompt: ({ word }) => `判断推理：规则"${word.rule}"，已知"${word.caseText}"，那么这是"一定正确"。`,
    answer: ({ word }) => String(word.answer || '').includes('正确'),
    answers: () => [],
    caseSensitive: () => false,
    trimWhitespace: () => true,
  }),
  // --- 简答（short-answer，关键词命中算分） ---
  'chinese-sentence-sa': () => ({
    type: 'short-answer',
    prompt: ({ word }) => `请用"${word.text}"造一个完整的句子（不少于 5 个字）：`,
    answer: ({ word }) => word.sentence || `我${word.text}地学习。`,
    keywords: ({ word }) => [String(word.text || '')].filter(Boolean),
    minKeywords: () => 1,
    sampleAnswer: ({ word }) => word.sentence || `我${word.text}地学习。`,
    caseSensitive: () => false,
    trimWhitespace: () => true,
  }),
  'english-sentence-sa': () => ({
    type: 'short-answer',
    prompt: ({ word }) => `请用英文单词 "${word.en}" 造一个简单的英文句子（≥ 3 个英文单词）：`,
    answer: ({ word }) => `I like the ${word.en}.`,
    keywords: ({ word }) => [String(word.en || '').toLowerCase()].filter(Boolean),
    minKeywords: () => 1,
    sampleAnswer: ({ word }) => `I like the ${word.en}.`,
    caseSensitive: () => false,
    trimWhitespace: () => true,
  }),
  'science-explain-sa': () => ({
    type: 'short-answer',
    prompt: ({ word }) => `请简要说一说 ${word.from} 变成 ${word.to} 的过程（提示：物态变化）。`,
    answer: ({ word }) => `${word.from} 变成 ${word.to} 的过程叫做${word.change}。`,
    keywords: ({ word }) => [String(word.change || ''), String(word.from || ''), String(word.to || '')].filter(Boolean),
    minKeywords: () => 2,
    sampleAnswer: ({ word }) => `${word.from} 变成 ${word.to} 的过程叫做${word.change}。`,
    caseSensitive: () => false,
    trimWhitespace: () => true,
  }),
  'logic-explain-sa': () => ({
    type: 'short-answer',
    prompt: ({ word }) => `下列项中："${(word.items || []).join('、')}"，找出不同类的并简要说明理由。`,
    answer: ({ word }) => `不同类的是 ${word.oddAnswer}，因为它与其他不属于同一类别。`,
    keywords: ({ word }) => [String(word.oddAnswer || '')].filter(Boolean),
    minKeywords: () => 1,
    sampleAnswer: ({ word }) => `不同类的是 ${word.oddAnswer}，因为它与其他不属于同一类别。`,
    caseSensitive: () => false,
    trimWhitespace: () => true,
  }),
  // ============================================================
  // P3 第一批 history / geography（韩明 / 2026-05-24）
  // 详见 docs/ADR-P3-new-subjects-2026-05-24.md § 4。
  // history-event-order 引入新题型 type:'order'（排序题），输出 shape:
  //   { type:'order', prompt, items:[name...], correctOrder:[idx...], knowledgePoint, kind }
  // 用户提交 answerOrder 为索引数组，judgeAnswer 与 question.correctOrder 严格逐位比对。
  // ============================================================
  // --- history（4 个 kind）---
  'history-event-year': () => ({
    prompt: ({ word }) => `${word.event}发生在哪一年？`,
    answer: ({ word }) => String(word.year),
    choices: ({ word }) => {
      const out = [String(word.year)];
      for (const d of Array.isArray(word.distractors) ? word.distractors : []) {
        const s = String(d);
        if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  'history-figure-dynasty': () => ({
    prompt: ({ word }) => `${word.figure}是哪个朝代的人？`,
    answer: ({ word }) => String(word.dynasty),
    choices: ({ word }) => {
      const out = [String(word.dynasty)];
      for (const d of Array.isArray(word.distractors) ? word.distractors : []) {
        const s = String(d);
        if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  // 排序题（新题型）— factory 返回 type:'order'，
  // generateQuestionSet 会按 type 走专用分支生成 items / correctOrder。
  // 工厂这里输出 sortedEvents（按 year 升序的事件 name 数组），
  // generateQuestionSet 内打乱后存为 items，correctOrder 是 items 中各项在 sortedEvents 中的索引。
  'history-event-order': () => ({
    type: 'order',
    prompt: ({ word }) => `按时间从早到晚排序${word?.topic ? `（${word.topic}）` : ''}：`,
    // sortedEvents: 按 year 升序排好的 name 列表（真值；generateQuestionSet 会打乱）
    sortedEvents: ({ word }) => {
      const events = Array.isArray(word?.events) ? word.events.slice() : [];
      events.sort((a, b) => Number(a?.year || 0) - Number(b?.year || 0));
      return events.map(e => String(e?.name ?? ''));
    },
    answer: ({ word }) => {
      const events = Array.isArray(word?.events) ? word.events.slice() : [];
      events.sort((a, b) => Number(a?.year || 0) - Number(b?.year || 0));
      return events.map(e => String(e?.name ?? '')).join(' → ');
    },
  }),
  'history-figure-deed': () => ({
    prompt: ({ word }) => `谁做了"${word.deed}"这件事？`,
    answer: ({ word }) => String(word.figure),
    choices: ({ word }) => {
      const out = [String(word.figure)];
      for (const d of Array.isArray(word.distractors) ? word.distractors : []) {
        const s = String(d);
        if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  // --- geography（4 个 kind，全部四选一）---
  'geo-country-capital': () => ({
    prompt: ({ word }) => `${word.country}的首都是？`,
    answer: ({ word }) => String(word.capital),
    choices: ({ word }) => {
      const out = [String(word.capital)];
      for (const d of Array.isArray(word.distractors) ? word.distractors : []) {
        const s = String(d);
        if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  'geo-china-province': () => ({
    // 题库 word 可同时带 abbr / capital；factory 按 word.askField 决定问简称还是省会，
    // 缺省问简称。distractors 应为同型答案的 3 个干扰项。
    prompt: ({ word }) => {
      const askCapital = String(word?.askField || 'abbr') === 'capital';
      return askCapital ? `${word.province}的省会是？` : `${word.province}的简称是？`;
    },
    answer: ({ word }) => {
      const askCapital = String(word?.askField || 'abbr') === 'capital';
      return String(askCapital ? word.capital : word.abbr);
    },
    choices: ({ word }) => {
      const askCapital = String(word?.askField || 'abbr') === 'capital';
      const right = String(askCapital ? word.capital : word.abbr);
      const out = [right];
      for (const d of Array.isArray(word.distractors) ? word.distractors : []) {
        const s = String(d);
        if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  'geo-landform-locate': () => ({
    prompt: ({ word }) => `${word.landform}发源于（或位于）哪个省/地区？`,
    answer: ({ word }) => String(word.location),
    choices: ({ word }) => {
      const out = [String(word.location)];
      for (const d of Array.isArray(word.distractors) ? word.distractors : []) {
        const s = String(d);
        if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  'geo-climate-zone': () => ({
    prompt: ({ word }) => `${word.region}属于哪种气候？`,
    answer: ({ word }) => String(word.zone),
    choices: ({ word }) => {
      const out = [String(word.zone)];
      for (const d of Array.isArray(word.distractors) ? word.distractors : []) {
        const s = String(d);
        if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  // ============================================================
  // v1.2.0 题库大扩（4 Agent 并行 / 2026-05-24） — 新增 27 个 kind
  // 详见 docs/ADR-v1.2.0-question-bank-expansion-2026-05-24.md
  // 通用 4-选-1 模式（answer + distractors[3]）：
  //   choices = [answer, ...distractors].map(String).slice(0,4) — 不足由 safe pad 补齐
  // ============================================================
  // --- science G7+（物理/化学/生物，6 个 kind）---
  'science-physics-mechanics': () => ({
    prompt: ({ word }) => `物理题：${word?.scenario || '（题目准备中）'}。根据 ${word?.formula || ''}，结果是？`,
    answer: ({ word }) => String(word?.answer ?? ''),
    choices: ({ word }) => {
      const right = String(word?.answer ?? '');
      const out = [right];
      for (const d of Array.isArray(word?.distractors) ? word.distractors : []) {
        const s = String(d); if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  'science-physics-electricity': () => ({
    prompt: ({ word }) => `电学题：${word?.scenario || '（题目准备中）'}是多少？`,
    answer: ({ word }) => String(word?.answer ?? ''),
    choices: ({ word }) => {
      const right = String(word?.answer ?? '');
      const out = [right];
      for (const d of Array.isArray(word?.distractors) ? word.distractors : []) {
        const s = String(d); if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  'science-chemistry-element': () => ({
    prompt: ({ word }) => `元素「${word?.element || ''}」的化学符号是？（化合价 ${word?.valence || ''}）`,
    answer: ({ word }) => String(word?.symbol ?? ''),
    choices: ({ word }) => {
      const right = String(word?.symbol ?? '');
      const out = [right];
      for (const d of Array.isArray(word?.distractors) ? word.distractors : []) {
        const s = String(d); if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  'science-chemistry-equation': () => ({
    prompt: ({ word }) => `请选出 ${word?.reactants || ''} → ${word?.products || ''} 的正确配平：`,
    answer: ({ word }) => String(word?.answer ?? ''),
    choices: ({ word }) => {
      const right = String(word?.answer ?? '');
      const out = [right];
      for (const d of Array.isArray(word?.distractors) ? word.distractors : []) {
        const s = String(d); if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  'science-biology-cell': () => ({
    prompt: ({ word }) => `细胞结构「${word?.structure || ''}」的主要功能是？`,
    answer: ({ word }) => String(word?.function ?? ''),
    choices: ({ word }) => {
      const right = String(word?.function ?? '');
      const out = [right];
      for (const d of Array.isArray(word?.distractors) ? word.distractors : []) {
        const s = String(d); if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  'science-biology-genetics': () => ({
    prompt: ({ word }) => `「${word?.trait || ''}」属于哪种遗传机制？`,
    answer: ({ word }) => String(word?.mechanism ?? ''),
    choices: ({ word }) => {
      const right = String(word?.mechanism ?? '');
      const out = [right];
      for (const d of Array.isArray(word?.distractors) ? word.distractors : []) {
        const s = String(d); if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  // --- history（文学/外典/世界史，6 个 kind + 1 sa + 2 G7+ 复用 event-year schema）---
  'history-poem-author': () => ({
    prompt: ({ word }) => `『${word?.poem || ''}』的作者是哪位？（${word?.dynasty || ''}）`,
    answer: ({ word }) => String(word?.author ?? ''),
    choices: ({ word }) => {
      const right = String(word?.author ?? '');
      const out = [right];
      for (const d of Array.isArray(word?.distractors) ? word.distractors : []) {
        const s = String(d); if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  'history-classic-translate': () => ({
    prompt: ({ word }) => `下面哪一项是"${word?.classic || ''}"的正确翻译？`,
    answer: ({ word }) => String(word?.modern ?? ''),
    choices: ({ word }) => {
      const right = String(word?.modern ?? '');
      const out = [right];
      for (const d of Array.isArray(word?.distractors) ? word.distractors : []) {
        const s = String(d); if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  'history-document-author': () => ({
    prompt: ({ word }) => `${word?.document || ''}的作者/编修者是？（${word?.dynasty || ''}）`,
    answer: ({ word }) => String(word?.author ?? ''),
    choices: ({ word }) => {
      const right = String(word?.author ?? '');
      const out = [right];
      for (const d of Array.isArray(word?.distractors) ? word.distractors : []) {
        const s = String(d); if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  'history-place-event': () => ({
    prompt: ({ word }) => `历史地名"${word?.place || ''}"对应哪个时代/事件？（${word?.event || ''}）`,
    answer: ({ word }) => String(word?.era ?? ''),
    choices: ({ word }) => {
      const right = String(word?.era ?? '');
      const out = [right];
      for (const d of Array.isArray(word?.distractors) ? word.distractors : []) {
        const s = String(d); if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  'history-invention-era': () => ({
    prompt: ({ word }) => `${word?.invention || ''}（${word?.inventor || ''}）发明/出现于哪个朝代？`,
    answer: ({ word }) => String(word?.era ?? ''),
    choices: ({ word }) => {
      const right = String(word?.era ?? '');
      const out = [right];
      for (const d of Array.isArray(word?.distractors) ? word.distractors : []) {
        const s = String(d); if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  'history-world-event': () => ({
    prompt: ({ word }) => `世界史事件"${word?.event || ''}"（${word?.region || ''}）发生在哪一年？`,
    answer: ({ word }) => String(word?.year ?? ''),
    choices: ({ word }) => {
      const right = String(word?.year ?? '');
      const out = [right];
      for (const d of Array.isArray(word?.distractors) ? word.distractors : []) {
        const s = String(d); if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  // history G7+：modern-china-g7 / world-modern-g8 复用 event-year 同 schema（event+year+distractors）
  'history-modern-china-g7': () => ({
    prompt: ({ word }) => `${word?.event || ''}发生在哪一年？`,
    answer: ({ word }) => String(word?.year ?? ''),
    choices: ({ word }) => {
      const right = String(word?.year ?? '');
      const out = [right];
      for (const d of Array.isArray(word?.distractors) ? word.distractors : []) {
        const s = String(d); if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  'history-world-modern-g8': () => ({
    prompt: ({ word }) => `${word?.event || ''}（${word?.region || ''}）发生在哪一年？`,
    answer: ({ word }) => String(word?.year ?? ''),
    choices: ({ word }) => {
      const right = String(word?.year ?? '');
      const out = [right];
      for (const d of Array.isArray(word?.distractors) ? word.distractors : []) {
        const s = String(d); if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  // history sa（G9 文明对比，关键词命中算分）
  'history-civilization-g9': () => ({
    type: 'short-answer',
    prompt: ({ word }) => `请分析：${word?.topic || ''}（≥30 字，须包含关键概念）`,
    answer: ({ word }) => String(word?.answer || word?.sampleAnswer || ''),
    sampleAnswer: ({ word }) => String(word?.answer || word?.sampleAnswer || ''),
    keywords: ({ word }) => Array.isArray(word?.keywords) ? word.keywords : [],
    minKeywords: () => 2,
    caseSensitive: () => false,
    trimWhitespace: () => true,
  }),
  // --- logic G7+（4 个 kind，复用 logic-rule-tf 模板 type:true-false）---
  'logic-syllogism-g7': () => ({
    type: 'true-false',
    prompt: ({ word }) => `判断推理：规则"${word?.rule || ''}"，已知"${word?.caseText || ''}"，那么这是"一定正确"。`,
    answer: ({ word }) => String(word?.answer || '').includes('正确'),
    answers: () => [],
    caseSensitive: () => false,
    trimWhitespace: () => true,
  }),
  'logic-deduction-g8': () => ({
    type: 'true-false',
    prompt: ({ word }) => `判断推理：规则"${word?.rule || ''}"，已知"${word?.caseText || ''}"，那么这是"一定正确"。`,
    answer: ({ word }) => String(word?.answer || '').includes('正确'),
    answers: () => [],
    caseSensitive: () => false,
    trimWhitespace: () => true,
  }),
  'logic-induction-g9': () => ({
    type: 'true-false',
    prompt: ({ word }) => `判断推理：规则"${word?.rule || ''}"，已知"${word?.caseText || ''}"，那么这是"一定正确"。`,
    answer: ({ word }) => String(word?.answer || '').includes('正确'),
    answers: () => [],
    caseSensitive: () => false,
    trimWhitespace: () => true,
  }),
  'logic-algorithm-g8': () => ({
    type: 'true-false',
    prompt: ({ word }) => `判断推理：规则"${word?.rule || ''}"，已知"${word?.caseText || ''}"，那么这是"一定正确"。`,
    answer: ({ word }) => String(word?.answer || '').includes('正确'),
    answers: () => [],
    caseSensitive: () => false,
    trimWhitespace: () => true,
  }),
  // --- geography（6 个新 kind + 3 G7+ + 1 sa）---
  'geo-coordinates': () => ({
    prompt: ({ word }) => `坐标 ${word?.lat || ''} ${word?.lng || ''} 是哪座城市？`,
    answer: ({ word }) => String(word?.city ?? ''),
    choices: ({ word }) => {
      const right = String(word?.city ?? '');
      const out = [right];
      for (const d of Array.isArray(word?.distractors) ? word.distractors : []) {
        const s = String(d); if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  'geo-river-flow': () => ({
    prompt: ({ word }) => `${word?.river || ''}最终注入哪片海/洋？`,
    answer: ({ word }) => String(word?.mouth ?? ''),
    choices: ({ word }) => {
      const right = String(word?.mouth ?? '');
      const out = [right];
      for (const d of Array.isArray(word?.distractors) ? word.distractors : []) {
        const s = String(d); if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  'geo-resource-distribution': () => ({
    prompt: ({ word }) => `${word?.resource || ''}的主要产地（地区）是？`,
    answer: ({ word }) => String(word?.region ?? ''),
    choices: ({ word }) => {
      const right = String(word?.region ?? '');
      const out = [right];
      for (const d of Array.isArray(word?.distractors) ? word.distractors : []) {
        const s = String(d); if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  'geo-population-rank': () => ({
    prompt: ({ word }) => {
      const labelMap = { population: '人口', area: '面积', area_smallest: '面积最小', population_smallest: '人口最少', density_highest: '人口密度最大' };
      const lbl = labelMap[word?.metric] || '人口';
      if (word?.metric && (String(word.metric).endsWith('_smallest') || String(word.metric).endsWith('_highest'))) {
        return `世界${lbl}的国家是？`;
      }
      return `世界${lbl}排名第 ${word?.rank ?? ''} 的国家是？`;
    },
    answer: ({ word }) => String(word?.country ?? ''),
    choices: ({ word }) => {
      const right = String(word?.country ?? '');
      const out = [right];
      for (const d of Array.isArray(word?.distractors) ? word.distractors : []) {
        const s = String(d); if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  'geo-timezone': () => ({
    prompt: ({ word }) => `${word?.city || ''}处于哪个时区？`,
    answer: ({ word }) => String(word?.utc_offset ?? ''),
    choices: ({ word }) => {
      const right = String(word?.utc_offset ?? '');
      const out = [right];
      for (const d of Array.isArray(word?.distractors) ? word.distractors : []) {
        const s = String(d); if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  'geo-map-region': () => ({
    prompt: ({ word }) => `下列哪个国家属于"${word?.region || ''}"？`,
    answer: ({ word }) => String(Array.isArray(word?.countries) ? word.countries[0] : (word?.countries || '')),
    choices: ({ word }) => {
      const right = String(Array.isArray(word?.countries) ? word.countries[0] : (word?.countries || ''));
      const out = [right];
      for (const d of Array.isArray(word?.distractors) ? word.distractors : []) {
        const s = String(d); if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  // geography G7+
  'geo-coordinates-g7': () => ({
    prompt: ({ word }) => `坐标 ${word?.lat || ''} ${word?.lng || ''} 是哪座城市？`,
    answer: ({ word }) => String(word?.city ?? ''),
    choices: ({ word }) => {
      const right = String(word?.city ?? '');
      const out = [right];
      for (const d of Array.isArray(word?.distractors) ? word.distractors : []) {
        const s = String(d); if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  'geo-tectonic-g8': () => ({
    prompt: ({ word }) => `${word?.feature || ''}主要由哪些板块作用形成？`,
    answer: ({ word }) => Array.isArray(word?.plates) ? word.plates.join('、') : String(word?.plates ?? ''),
    choices: ({ word }) => {
      const right = Array.isArray(word?.plates) ? word.plates.join('、') : String(word?.plates ?? '');
      const out = [right];
      for (const d of Array.isArray(word?.distractors) ? word.distractors : []) {
        const s = String(d); if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  'geo-economy-g8': () => ({
    prompt: ({ word }) => `${word?.region || ''}所在国家的主导产业是？`,
    answer: ({ word }) => Array.isArray(word?.industries) ? word.industries.join('、') : String(word?.industries ?? ''),
    choices: ({ word }) => {
      const right = Array.isArray(word?.industries) ? word.industries.join('、') : String(word?.industries ?? '');
      const out = [right];
      for (const d of Array.isArray(word?.distractors) ? word.distractors : []) {
        const s = String(d); if (!out.includes(s)) out.push(s);
        if (out.length >= 4) break;
      }
      let padIdx = 1;
      while (out.length < 4) { const pad = `__pad-${padIdx++}`; if (!out.includes(pad)) out.push(pad); }
      return out;
    },
  }),
  // geography sa（G9 气候综合分析）
  'geo-climate-g9': () => ({
    type: 'short-answer',
    prompt: ({ word }) => `请分析：${word?.topic || ''}（≥30 字，须包含关键概念）`,
    answer: ({ word }) => String(word?.answer || word?.sampleAnswer || ''),
    sampleAnswer: ({ word }) => String(word?.answer || word?.sampleAnswer || ''),
    keywords: ({ word }) => Array.isArray(word?.keywords) ? word.keywords : [],
    minKeywords: () => 2,
    caseSensitive: () => false,
    trimWhitespace: () => true,
  }),
  // ============================================================
  // v1.3.1 真初中级 math factory（柯林 / 2026-05-24）
  // 详见 docs/ADR-math-g7-real-junior-templates-2026-05-24.md
  //
  // 背景：v1.2.0 沈喆 G7+ template 复用了 math-fraction / math-equation-tf / math-add
  // 等小学算式 kind，导致题面退化（fraction-g7 实际还是"3/5 化小数"的小学题）。
  // 本次新增 6 个真正初中级 kind，全部用算式 a/b/c 注入生成（不依赖 word），
  // 与 generateQuestionSet 的 randInt(ctx) 完美对接，无需改动调用方。
  //
  // 取值范围（grade=7 difficulty=3 时 ctx.a ≈ 4..168, b ≈ 1..84, c ≈ 4..168）
  // 在每个 factory 内部用 normalize 把 a, b 缩到合理范围，避免出现 91x² + 80x - 153 = 0 这种过分硬核题。
  // ============================================================
  // 1) 分数加减 — 真正的分数运算（不是化小数）
  'math-fraction-g7': () => ({
    prompt: ({ a, b, c }) => {
      const num1 = ((a % 8) + 1);          // 1..8
      const den1 = ((b % 7) + 2);          // 2..8
      const num2 = ((c % 7) + 1);          // 1..7
      const den2 = ((a % 6) + 3);          // 3..8
      return `计算（结果化为最简分数）：${num1}/${den1} + ${num2}/${den2} = ?`;
    },
    answer: ({ a, b, c }) => {
      const num1 = ((a % 8) + 1);
      const den1 = ((b % 7) + 2);
      const num2 = ((c % 7) + 1);
      const den2 = ((a % 6) + 3);
      const num = num1 * den2 + num2 * den1;
      const den = den1 * den2;
      const g = (function gcd(x, y) { x = Math.abs(x); y = Math.abs(y); while (y) { [x, y] = [y, x % y]; } return x || 1; })(num, den);
      const sn = num / g, sd = den / g;
      return sd === 1 ? String(sn) : `${sn}/${sd}`;
    },
    choices: ({ a, b, c }) => {
      const num1 = ((a % 8) + 1);
      const den1 = ((b % 7) + 2);
      const num2 = ((c % 7) + 1);
      const den2 = ((a % 6) + 3);
      const num = num1 * den2 + num2 * den1;
      const den = den1 * den2;
      const g = (function gcd(x, y) { x = Math.abs(x); y = Math.abs(y); while (y) { [x, y] = [y, x % y]; } return x || 1; })(num, den);
      const correct = (den / g === 1) ? `${num / g}` : `${num / g}/${den / g}`;
      // 3 个干扰：分子加一 / 分母通分错 / 直接分子分母分别相加（典型错法）
      const wrong1 = `${(num + 1) / g | 0}/${den / g | 0}`;
      const wrong2 = `${num1 + num2}/${den1 + den2}`;           // 错法：分子分母分别加
      const wrong3 = `${num1 * num2}/${den1 * den2}`;           // 错法：乘起来
      return [correct, wrong1, wrong2, wrong3];
    },
  }),

  // 2) 一元一次方程 ax + b = c
  'math-equation-g7': () => ({
    prompt: ({ a, b, c }) => {
      const A = ((a % 9) + 2);    // 2..10
      const B = ((b % 10) + 1);   // 1..10
      const X = ((c % 9) + 1);    // 1..9   保证 x 是正整数
      const C = A * X + B;
      return `解方程：${A}x + ${B} = ${C}，则 x = ?`;
    },
    answer: ({ c }) => String(((c % 9) + 1)),
    choices: ({ a, b, c }) => {
      const X = ((c % 9) + 1);
      return [String(X), String(X + 1), String(X - 1), String(X + 2)];
    },
  }),

  // 3) 二元一次方程组 — 给定整数解 (x, y)，反推系数
  'math-equation-system-g8': () => ({
    prompt: ({ a, b, c }) => {
      const X = ((a % 6) + 1);    // x = 1..6
      const Y = ((b % 5) + 1);    // y = 1..5
      // 方程组：x + y = X+Y;  2x - y = 2X - Y
      const s1 = X + Y;
      const s2 = 2 * X - Y;
      return `解方程组：x + y = ${s1}，2x - y = ${s2}，求 x = ?`;
    },
    answer: ({ a }) => String(((a % 6) + 1)),
    choices: ({ a, b }) => {
      const X = ((a % 6) + 1);
      const Y = ((b % 5) + 1);
      return [String(X), String(Y), String(X + Y), String(X - 1)];
    },
  }),

  // 4) 勾股定理 — 选直角三角形勾股数（保证结果是整数）
  'math-pythagoras-g8': () => ({
    prompt: ({ a, b }) => {
      // 取一组勾股数：(3,4,5) (5,12,13) (8,15,17) (7,24,25) (6,8,10) (9,12,15)
      const triples = [[3, 4, 5], [5, 12, 13], [8, 15, 17], [7, 24, 25], [6, 8, 10], [9, 12, 15]];
      const t = triples[(a + b) % triples.length];
      return `直角三角形两直角边为 ${t[0]} 和 ${t[1]}，斜边长是？`;
    },
    answer: ({ a, b }) => {
      const triples = [[3, 4, 5], [5, 12, 13], [8, 15, 17], [7, 24, 25], [6, 8, 10], [9, 12, 15]];
      return String(triples[(a + b) % triples.length][2]);
    },
    choices: ({ a, b }) => {
      const triples = [[3, 4, 5], [5, 12, 13], [8, 15, 17], [7, 24, 25], [6, 8, 10], [9, 12, 15]];
      const t = triples[(a + b) % triples.length];
      return [String(t[2]), String(t[0] + t[1]), String(t[2] - 1), String(t[2] + 1)];
    },
  }),

  // 5) 一元二次方程 ax² + bx + c = 0 — 选可因式分解（两根为整数）的题
  'math-quadratic-g9': () => ({
    prompt: ({ a, b }) => {
      // x² + (p+q)x + pq = 0 ⇒ 根为 -p, -q
      const p = ((a % 6) + 1);    // 1..6
      const q = ((b % 5) + 2);    // 2..6
      // 这样 x² - (p+q)x + pq = 0 ⇒ 根为 p, q
      const B = -(p + q);
      const C = p * q;
      // 题面写法：x² + Bx + C = 0（B 可能为负，用减号呈现）
      const bSign = B >= 0 ? `+ ${B}` : `- ${-B}`;
      const cSign = C >= 0 ? `+ ${C}` : `- ${-C}`;
      return `解方程：x² ${bSign}x ${cSign} = 0，方程的较小根是？`;
    },
    answer: ({ a, b }) => {
      const p = ((a % 6) + 1);
      const q = ((b % 5) + 2);
      return String(Math.min(p, q));
    },
    choices: ({ a, b }) => {
      const p = ((a % 6) + 1);
      const q = ((b % 5) + 2);
      const min = Math.min(p, q);
      const max = Math.max(p, q);
      return [String(min), String(max), String(-min), String(p + q)];
    },
  }),

  // 6) 体积计算 — 长方体 / 正方体 / 圆柱（用 π ≈ 3.14）
  'math-volume-g7': () => ({
    prompt: ({ a, b, c }) => {
      const shape = (a + b + c) % 3;
      const L = ((a % 8) + 2);   // 2..9
      const W = ((b % 7) + 2);   // 2..8
      const H = ((c % 6) + 3);   // 3..8
      if (shape === 0) return `长方体长 ${L} cm，宽 ${W} cm，高 ${H} cm，体积是多少立方厘米？`;
      if (shape === 1) return `正方体棱长 ${L} cm，体积是多少立方厘米？`;
      return `圆柱底面半径 ${W} cm，高 ${H} cm，体积约为多少立方厘米？（π ≈ 3.14）`;
    },
    answer: ({ a, b, c }) => {
      const shape = (a + b + c) % 3;
      const L = ((a % 8) + 2);
      const W = ((b % 7) + 2);
      const H = ((c % 6) + 3);
      if (shape === 0) return String(L * W * H);
      if (shape === 1) return String(L * L * L);
      return String(Number((3.14 * W * W * H).toFixed(2)));
    },
    choices: ({ a, b, c }) => {
      const shape = (a + b + c) % 3;
      const L = ((a % 8) + 2);
      const W = ((b % 7) + 2);
      const H = ((c % 6) + 3);
      if (shape === 0) return [String(L * W * H), String(2 * (L * W + L * H + W * H)), String(L + W + H), String(L * W)];
      if (shape === 1) return [String(L * L * L), String(6 * L * L), String(L * L), String(12 * L)];
      const v = Number((3.14 * W * W * H).toFixed(2));
      return [String(v), String(Number((3.14 * W * H).toFixed(2))), String(Number((2 * 3.14 * W * H).toFixed(2))), String(W * W * H)];
    },
  }),

  // ============================================================
  // v1.3.38 沈喆补齐 English G7-G9 factory（4 个 kind）
  // 详见 docs/HANDOFF_NEW_SESSION_v8.md / v1.3.38 patch
  //
  // 背景：english.json templates 列了 4 个 G7+ kind 但 v1.3.37 前未注册 factory，
  // 整库加载 throw → 英语海岸 500 空白。v1.3.38 PM 已加跳过容错（warn + skip），
  // 本轮真正补齐 factory，让 G7+ 英语题真能出。
  //
  // 设计：内部维护小型 G7+ 词表/句模板（不强依赖 selectedBank.words——
  // 英语 words 池子是普通名词，对动词时态/翻译题不够），从 ctx.a/b/c 取模做 deterministic 选项轮换。
  // ============================================================
  // 1) 初一英语词汇 — 高阶单词翻译选择题（含原小学池里没有的词）
  'english-vocab-g7': () => ({
    prompt: ({ a, b, c }) => {
      const pool = [
        { en: 'environment', zh: '环境' }, { en: 'technology', zh: '科技' },
        { en: 'pollution', zh: '污染' }, { en: 'culture', zh: '文化' },
        { en: 'experience', zh: '经验' }, { en: 'communicate', zh: '交流' },
        { en: 'develop', zh: '发展' }, { en: 'discover', zh: '发现' },
        { en: 'invention', zh: '发明' }, { en: 'achievement', zh: '成就' },
        { en: 'opportunity', zh: '机会' }, { en: 'knowledge', zh: '知识' },
      ];
      const w = pool[(a + b + c) % pool.length];
      return `选出英文单词 "${w.en}" 的中文意思：`;
    },
    answer: ({ a, b, c }) => {
      const pool = [
        { en: 'environment', zh: '环境' }, { en: 'technology', zh: '科技' },
        { en: 'pollution', zh: '污染' }, { en: 'culture', zh: '文化' },
        { en: 'experience', zh: '经验' }, { en: 'communicate', zh: '交流' },
        { en: 'develop', zh: '发展' }, { en: 'discover', zh: '发现' },
        { en: 'invention', zh: '发明' }, { en: 'achievement', zh: '成就' },
        { en: 'opportunity', zh: '机会' }, { en: 'knowledge', zh: '知识' },
      ];
      return pool[(a + b + c) % pool.length].zh;
    },
    choices: ({ a, b, c }) => {
      const pool = [
        { en: 'environment', zh: '环境' }, { en: 'technology', zh: '科技' },
        { en: 'pollution', zh: '污染' }, { en: 'culture', zh: '文化' },
        { en: 'experience', zh: '经验' }, { en: 'communicate', zh: '交流' },
        { en: 'develop', zh: '发展' }, { en: 'discover', zh: '发现' },
        { en: 'invention', zh: '发明' }, { en: 'achievement', zh: '成就' },
        { en: 'opportunity', zh: '机会' }, { en: 'knowledge', zh: '知识' },
      ];
      const idx = (a + b + c) % pool.length;
      const correct = pool[idx].zh;
      const wrong = [];
      for (let k = 1; k < pool.length && wrong.length < 3; k++) {
        const w = pool[(idx + k) % pool.length].zh;
        if (w !== correct && !wrong.includes(w)) wrong.push(w);
      }
      return [correct, ...wrong].slice(0, 4);
    },
  }),

  // 2) 初一时态题 — 过去时/现在进行时/将来时四选一（动词形式辨析）
  'english-tense-g7': () => ({
    prompt: ({ a, b, c }) => {
      const items = [
        { sentence: 'She _____ to school yesterday.', forms: ['went', 'go', 'gone', 'going'], correct: 'went' },
        { sentence: 'They _____ football now.', forms: ['are playing', 'play', 'played', 'plays'], correct: 'are playing' },
        { sentence: 'I _____ my homework tomorrow.', forms: ['will do', 'did', 'do', 'doing'], correct: 'will do' },
        { sentence: 'He _____ a book every night.', forms: ['reads', 'read', 'reading', 'is read'], correct: 'reads' },
        { sentence: 'We _____ TV when she called.', forms: ['were watching', 'watch', 'watched', 'watches'], correct: 'were watching' },
        { sentence: 'The cat _____ on the sofa now.', forms: ['is sleeping', 'sleeps', 'slept', 'sleep'], correct: 'is sleeping' },
        { sentence: 'She has _____ in Beijing for 5 years.', forms: ['lived', 'live', 'living', 'lives'], correct: 'lived' },
        { sentence: 'If it rains, we _____ at home.', forms: ['will stay', 'stayed', 'stay', 'are staying'], correct: 'will stay' },
      ];
      return items[(a + b + c) % items.length].sentence;
    },
    answer: ({ a, b, c }) => {
      const items = [
        { sentence: 'She _____ to school yesterday.', forms: ['went', 'go', 'gone', 'going'], correct: 'went' },
        { sentence: 'They _____ football now.', forms: ['are playing', 'play', 'played', 'plays'], correct: 'are playing' },
        { sentence: 'I _____ my homework tomorrow.', forms: ['will do', 'did', 'do', 'doing'], correct: 'will do' },
        { sentence: 'He _____ a book every night.', forms: ['reads', 'read', 'reading', 'is read'], correct: 'reads' },
        { sentence: 'We _____ TV when she called.', forms: ['were watching', 'watch', 'watched', 'watches'], correct: 'were watching' },
        { sentence: 'The cat _____ on the sofa now.', forms: ['is sleeping', 'sleeps', 'slept', 'sleep'], correct: 'is sleeping' },
        { sentence: 'She has _____ in Beijing for 5 years.', forms: ['lived', 'live', 'living', 'lives'], correct: 'lived' },
        { sentence: 'If it rains, we _____ at home.', forms: ['will stay', 'stayed', 'stay', 'are staying'], correct: 'will stay' },
      ];
      return items[(a + b + c) % items.length].correct;
    },
    choices: ({ a, b, c }) => {
      const items = [
        { sentence: 'She _____ to school yesterday.', forms: ['went', 'go', 'gone', 'going'], correct: 'went' },
        { sentence: 'They _____ football now.', forms: ['are playing', 'play', 'played', 'plays'], correct: 'are playing' },
        { sentence: 'I _____ my homework tomorrow.', forms: ['will do', 'did', 'do', 'doing'], correct: 'will do' },
        { sentence: 'He _____ a book every night.', forms: ['reads', 'read', 'reading', 'is read'], correct: 'reads' },
        { sentence: 'We _____ TV when she called.', forms: ['were watching', 'watch', 'watched', 'watches'], correct: 'were watching' },
        { sentence: 'The cat _____ on the sofa now.', forms: ['is sleeping', 'sleeps', 'slept', 'sleep'], correct: 'is sleeping' },
        { sentence: 'She has _____ in Beijing for 5 years.', forms: ['lived', 'live', 'living', 'lives'], correct: 'lived' },
        { sentence: 'If it rains, we _____ at home.', forms: ['will stay', 'stayed', 'stay', 'are staying'], correct: 'will stay' },
      ];
      return items[(a + b + c) % items.length].forms.slice(0, 4);
    },
  }),

  // 3) 初二完形填空 — 一句挖空，4 选项考词汇/搭配
  'english-cloze-g8': () => ({
    prompt: ({ a, b, c }) => {
      const items = [
        { sentence: 'I am interested _____ playing the piano.', options: ['in', 'on', 'at', 'for'], correct: 'in' },
        { sentence: 'She is good _____ math.', options: ['at', 'in', 'with', 'on'], correct: 'at' },
        { sentence: 'Thank you _____ your help.', options: ['for', 'to', 'about', 'on'], correct: 'for' },
        { sentence: 'My father is afraid _____ snakes.', options: ['of', 'about', 'with', 'in'], correct: 'of' },
        { sentence: 'We arrived _____ Beijing at noon.', options: ['in', 'at', 'on', 'to'], correct: 'in' },
        { sentence: 'Listen _____ me carefully, please.', options: ['to', 'at', 'on', 'with'], correct: 'to' },
        { sentence: 'He is famous _____ his songs.', options: ['for', 'as', 'with', 'about'], correct: 'for' },
        { sentence: "It's important _____ us to learn English.", options: ['for', 'of', 'with', 'about'], correct: 'for' },
        { sentence: 'She prefers tea _____ coffee.', options: ['to', 'than', 'over', 'against'], correct: 'to' },
      ];
      const it = items[(a + b + c) % items.length];
      return `完形填空：${it.sentence}`;
    },
    answer: ({ a, b, c }) => {
      const items = [
        { sentence: 'I am interested _____ playing the piano.', options: ['in', 'on', 'at', 'for'], correct: 'in' },
        { sentence: 'She is good _____ math.', options: ['at', 'in', 'with', 'on'], correct: 'at' },
        { sentence: 'Thank you _____ your help.', options: ['for', 'to', 'about', 'on'], correct: 'for' },
        { sentence: 'My father is afraid _____ snakes.', options: ['of', 'about', 'with', 'in'], correct: 'of' },
        { sentence: 'We arrived _____ Beijing at noon.', options: ['in', 'at', 'on', 'to'], correct: 'in' },
        { sentence: 'Listen _____ me carefully, please.', options: ['to', 'at', 'on', 'with'], correct: 'to' },
        { sentence: 'He is famous _____ his songs.', options: ['for', 'as', 'with', 'about'], correct: 'for' },
        { sentence: "It's important _____ us to learn English.", options: ['for', 'of', 'with', 'about'], correct: 'for' },
        { sentence: 'She prefers tea _____ coffee.', options: ['to', 'than', 'over', 'against'], correct: 'to' },
      ];
      return items[(a + b + c) % items.length].correct;
    },
    choices: ({ a, b, c }) => {
      const items = [
        { sentence: 'I am interested _____ playing the piano.', options: ['in', 'on', 'at', 'for'], correct: 'in' },
        { sentence: 'She is good _____ math.', options: ['at', 'in', 'with', 'on'], correct: 'at' },
        { sentence: 'Thank you _____ your help.', options: ['for', 'to', 'about', 'on'], correct: 'for' },
        { sentence: 'My father is afraid _____ snakes.', options: ['of', 'about', 'with', 'in'], correct: 'of' },
        { sentence: 'We arrived _____ Beijing at noon.', options: ['in', 'at', 'on', 'to'], correct: 'in' },
        { sentence: 'Listen _____ me carefully, please.', options: ['to', 'at', 'on', 'with'], correct: 'to' },
        { sentence: 'He is famous _____ his songs.', options: ['for', 'as', 'with', 'about'], correct: 'for' },
        { sentence: "It's important _____ us to learn English.", options: ['for', 'of', 'with', 'about'], correct: 'for' },
        { sentence: 'She prefers tea _____ coffee.', options: ['to', 'than', 'over', 'against'], correct: 'to' },
      ];
      return items[(a + b + c) % items.length].options.slice(0, 4);
    },
  }),

  // 4) 初三汉译英 — 短句翻译四选一
  'english-translation-g9': () => ({
    prompt: ({ a, b, c }) => {
      const items = [
        { zh: '我每天去学校。', options: ['I go to school every day.', 'I goes school every day.', 'I am go to school every day.', 'I went school every day.'], correct: 'I go to school every day.' },
        { zh: '她正在读一本书。', options: ['She is reading a book.', 'She reading a book.', 'She read a book now.', 'She reads book now.'], correct: 'She is reading a book.' },
        { zh: '他们昨天踢了足球。', options: ['They played football yesterday.', 'They play football yesterday.', 'They are playing football yesterday.', 'They will play football yesterday.'], correct: 'They played football yesterday.' },
        { zh: '我已经吃过晚饭了。', options: ['I have had dinner.', 'I had have dinner.', 'I have dinner already.', 'I am had dinner.'], correct: 'I have had dinner.' },
        { zh: '如果明天下雨，我就待在家里。', options: ['If it rains tomorrow, I will stay at home.', 'If it will rain tomorrow, I stay at home.', 'If it rained tomorrow, I stayed at home.', 'If it rain tomorrow, I am staying at home.'], correct: 'If it rains tomorrow, I will stay at home.' },
        { zh: '这本书比那本更有趣。', options: ['This book is more interesting than that one.', 'This book is interestinger than that one.', 'This book is the most interesting than that.', 'This book interesting more than that.'], correct: 'This book is more interesting than that one.' },
        { zh: '英语对我们很重要。', options: ['English is very important to us.', 'English very important to us.', 'English are important for we.', 'English is very importance to us.'], correct: 'English is very important to us.' },
        { zh: '我希望能去北京。', options: ['I hope to go to Beijing.', 'I hope go to Beijing.', 'I am hope to go Beijing.', 'I hope going Beijing.'], correct: 'I hope to go to Beijing.' },
      ];
      const it = items[(a + b + c) % items.length];
      return `请选出"${it.zh}"的正确英文翻译：`;
    },
    answer: ({ a, b, c }) => {
      const items = [
        { zh: '我每天去学校。', options: ['I go to school every day.', 'I goes school every day.', 'I am go to school every day.', 'I went school every day.'], correct: 'I go to school every day.' },
        { zh: '她正在读一本书。', options: ['She is reading a book.', 'She reading a book.', 'She read a book now.', 'She reads book now.'], correct: 'She is reading a book.' },
        { zh: '他们昨天踢了足球。', options: ['They played football yesterday.', 'They play football yesterday.', 'They are playing football yesterday.', 'They will play football yesterday.'], correct: 'They played football yesterday.' },
        { zh: '我已经吃过晚饭了。', options: ['I have had dinner.', 'I had have dinner.', 'I have dinner already.', 'I am had dinner.'], correct: 'I have had dinner.' },
        { zh: '如果明天下雨，我就待在家里。', options: ['If it rains tomorrow, I will stay at home.', 'If it will rain tomorrow, I stay at home.', 'If it rained tomorrow, I stayed at home.', 'If it rain tomorrow, I am staying at home.'], correct: 'If it rains tomorrow, I will stay at home.' },
        { zh: '这本书比那本更有趣。', options: ['This book is more interesting than that one.', 'This book is interestinger than that one.', 'This book is the most interesting than that.', 'This book interesting more than that.'], correct: 'This book is more interesting than that one.' },
        { zh: '英语对我们很重要。', options: ['English is very important to us.', 'English very important to us.', 'English are important for we.', 'English is very importance to us.'], correct: 'English is very important to us.' },
        { zh: '我希望能去北京。', options: ['I hope to go to Beijing.', 'I hope go to Beijing.', 'I am hope to go Beijing.', 'I hope going Beijing.'], correct: 'I hope to go to Beijing.' },
      ];
      return items[(a + b + c) % items.length].correct;
    },
    choices: ({ a, b, c }) => {
      const items = [
        { zh: '我每天去学校。', options: ['I go to school every day.', 'I goes school every day.', 'I am go to school every day.', 'I went school every day.'], correct: 'I go to school every day.' },
        { zh: '她正在读一本书。', options: ['She is reading a book.', 'She reading a book.', 'She read a book now.', 'She reads book now.'], correct: 'She is reading a book.' },
        { zh: '他们昨天踢了足球。', options: ['They played football yesterday.', 'They play football yesterday.', 'They are playing football yesterday.', 'They will play football yesterday.'], correct: 'They played football yesterday.' },
        { zh: '我已经吃过晚饭了。', options: ['I have had dinner.', 'I had have dinner.', 'I have dinner already.', 'I am had dinner.'], correct: 'I have had dinner.' },
        { zh: '如果明天下雨，我就待在家里。', options: ['If it rains tomorrow, I will stay at home.', 'If it will rain tomorrow, I stay at home.', 'If it rained tomorrow, I stayed at home.', 'If it rain tomorrow, I am staying at home.'], correct: 'If it rains tomorrow, I will stay at home.' },
        { zh: '这本书比那本更有趣。', options: ['This book is more interesting than that one.', 'This book is interestinger than that one.', 'This book is the most interesting than that.', 'This book interesting more than that.'], correct: 'This book is more interesting than that one.' },
        { zh: '英语对我们很重要。', options: ['English is very important to us.', 'English very important to us.', 'English are important for we.', 'English is very importance to us.'], correct: 'English is very important to us.' },
        { zh: '我希望能去北京。', options: ['I hope to go to Beijing.', 'I hope go to Beijing.', 'I am hope to go Beijing.', 'I hope going Beijing.'], correct: 'I hope to go to Beijing.' },
      ];
      return items[(a + b + c) % items.length].options.slice(0, 4);
    },
  }),
};

/**
 * judgeAnswer — P0 题型扩展（韩明 / 2026-05-24）
 *
 * 统一判分入口。支持 4 种 type：
 *   - 'single-choice'   严格相等（兼容历史无 type 字段题目）
 *   - 'fill-in-blank'   trim + 大小写不敏感（默认）+ 命中 answers[] 任一
 *   - 'true-false'      boolean 比对（接受 'true'/'对'/'1' 等中英表达）
 *   - 'short-answer'    分词 → 命中 keywords 数 ≥ minKeywords 算对
 *
 * @param {object} question - 题目（题目里必须带服务端真值字段：answer/answers/keywords/minKeywords...）
 * @param {string} userAnswer - 用户输入（POST body.answer）
 * @returns {{ correct: boolean, partialScore?: number, matchedKeywords?: string[] }}
 */
export function judgeAnswer(question, userAnswer) {
  const q = question || {};
  const type = q.type || 'single-choice';
  // P3 排序题（韩明 / 2026-05-24）：type:'order'
  // userAnswer 期望是索引数组（前端 sort 后的 items 顺序），可直接传 array，
  // 也兼容 JSON 字符串（路由层有时把 array 序列化）。
  // 与 question.correctOrder 数组等长 + 每位严格相等才算对。
  if (type === 'order') {
    let arr = userAnswer;
    if (typeof arr === 'string') {
      try { arr = JSON.parse(arr); } catch { arr = null; }
    }
    if (!Array.isArray(arr) || !Array.isArray(q.correctOrder)) return { correct: false };
    if (arr.length !== q.correctOrder.length) return { correct: false };
    for (let i = 0; i < q.correctOrder.length; i++) {
      if (Number(arr[i]) !== Number(q.correctOrder[i])) return { correct: false };
    }
    return { correct: true };
  }
  const raw = userAnswer == null ? '' : String(userAnswer);
  if (type === 'true-false') {
    const truthy = ['true', '1', 'yes', '对', '正确', '是', 'T'];
    const falsy = ['false', '0', 'no', '错', '错误', '否', 'F'];
    const v = raw.trim();
    let bool = null;
    if (truthy.includes(v) || v === 'true') bool = true;
    else if (falsy.includes(v) || v === 'false') bool = false;
    return { correct: bool === !!q.answer };
  }
  if (type === 'fill-in-blank') {
    const trim = q.trimWhitespace !== false;
    const cs = !!q.caseSensitive;
    const norm = (s) => {
      let v = String(s ?? '');
      if (trim) v = v.trim();
      if (!cs) v = v.toLowerCase();
      return v;
    };
    const candidates = Array.isArray(q.answers) && q.answers.length ? q.answers : (q.answer != null ? [q.answer] : []);
    const user = norm(raw);
    if (!user) return { correct: false };
    const correct = candidates.some(a => norm(a) === user);
    return { correct };
  }
  if (type === 'short-answer') {
    const minK = Number.isFinite(Number(q.minKeywords)) ? Number(q.minKeywords) : 1;
    const kws = (q.keywords || []).map(k => String(k || '').toLowerCase()).filter(Boolean);
    if (!kws.length) return { correct: false, partialScore: 0, matchedKeywords: [] };
    const user = String(raw).toLowerCase();
    const matched = kws.filter(k => user.includes(k));
    const partialScore = Number((matched.length / kws.length).toFixed(2));
    return { correct: matched.length >= minK, partialScore, matchedKeywords: matched };
  }
  // single-choice + fallback
  return { correct: raw === String(q.answer ?? '') };
}

export function validateQuestionBankData(subject, raw) {
  if (!QUESTION_BANK_SUBJECTS.includes(subject)) throw Object.assign(new Error('未知科目'), { status: 404 });
  assertPlainObject(raw, '题库');
  if (raw.subject !== subject) throw validationError(`题库 subject 必须是 ${subject}`);
  if (!Array.isArray(raw.templates)) throw validationError('题库 templates 必须是数组');
  if (!Array.isArray(raw.words)) throw validationError('题库 words 必须是数组');
  if (!raw.templates.length) throw validationError('题库 templates 不能为空');
  const ids = new Set();
  for (const [index, t] of raw.templates.entries()) {
    assertPlainObject(t, `templates[${index}]`);
    if (!/^[a-z0-9_-]+$/i.test(String(t.id || ''))) throw validationError(`templates[${index}].id 必须是非空字母数字/_/-`);
    if (ids.has(t.id)) throw validationError(`题型 id 重复: ${t.id}`);
    ids.add(t.id);
    // v1.3.38 张策 PM hotfix（NG 英语海岸啥也没了根因暴露）：
    // 原 throw 会让 english.json 因 english-vocab-g7/english-tense-g7/english-cloze-g8/english-translation-g9
    // 4 个未注册 kind 整库加载失败 → 英语海岸 500 → 页面空白。
    // 改为容错：未注册 factory 的 template 走 warn + 跳过（normalizeQuestionBank 同步过滤），
    // 让 G1-G6 已注册的英语题型先可用，G7+ 留 v1.4 补 factory（沈喆 backlog）。
    if (!templateFactories[t.kind]) {
      console.warn(`[question-bank] ${subject}/templates[${index}] kind=${t.kind} 未在 templateFactories 注册，已跳过（v1.4 补 factory）`);
      continue;
    }
    if (!Number.isInteger(Number(t.minGrade)) || Number(t.minGrade) < 1 || Number(t.minGrade) > 12) throw validationError(`templates[${index}].minGrade 必须是 1-12 的整数`);
    if ('enabled' in t && typeof t.enabled !== 'boolean') throw validationError(`templates[${index}].enabled 必须是布尔值`);
    // P2 Go-Light（陆衡 ADR-P2 § 7 方案 A）：v1.x 不强 require knowledgePoint，
    // 但 import 时若 kind 无映射、template 又没有显式 knowledgePoint 字段，打 console.warn
    // 提示维护方在 kind-to-knowledge-point.mjs 补登记。v2.0 起改成 throw。
    if (!t.knowledgePoint) {
      const mapped = resolveKnowledgePoint(t.kind);
      if (!mapped || mapped === t.kind) {
        console.warn(`[knowledge-graph] templates[${index}] kind=${t.kind} 未在 kind-to-knowledge-point.mjs 登记，将回落为扁平 ID（v2.0 起会拦截）`);
      }
    }
  }
  for (const [index, w] of raw.words.entries()) {
    assertPlainObject(w, `words[${index}]`);
    if ('id' in w && !String(w.id).trim()) throw validationError(`words[${index}].id 不能为空`);
    if (!Object.keys(w).some(k => k !== 'id' && String(w[k] ?? '').trim() !== '')) throw validationError(`words[${index}] 素材内容不能为空`);
  }
  return true;
}

function normalizeQuestionBank(subject, raw) {
  validateQuestionBankData(subject, raw);
  // v1.3.38 PM hotfix：缺 factory 的 template 跳过（validateQuestionBankData 已 warn 并未阻塞），
  // 确保 G1-G6 已注册题型先可用；缺失的 G7+ 题型留 v1.4 补 factory。
  const templates = [];
  for (const t of (raw.templates || [])) {
    const factory = templateFactories[t.kind];
    if (!factory) continue; // 已在 validateQuestionBankData 里 warn 过
    templates.push({ ...t, ...factory(t) });
  }
  if (!templates.length) throw new Error(`题库 ${subject} 没有可用题型（所有 kind 缺 factory，请补 templateFactories 注册）`);
  // v1.7.2 陆衡（NG 学习副本英语题"英文单词 undefined 的中文意思是？"）：
  // 题库 JSON 里夹了维护标记型素材（如 {_meta_v153_shenze:"..."}），它只有 _meta 前缀键、无任何业务字段。
  // factory 拿到它后 word.en/word.zh 均 undefined → prompt 出 undefined。
  // 这里在装载层剔除"仅含 _meta 前缀键 / 仅含 id 键"的伪素材，保证进入题型工厂的 word 都是真业务素材。
  const words = (raw.words || []).filter(w => {
    const realKeys = Object.keys(w || {}).filter(k => k !== 'id' && !k.startsWith('_meta') && !k.startsWith('_'));
    return realKeys.some(k => String(w[k] ?? '').trim() !== '');
  });
  return { subject, templates, words };
}

function loadQuestionBankSubject(subject) {
  try {
    const raw = JSON.parse(readFileSync(questionBankPath(subject), 'utf8'));
    return normalizeQuestionBank(subject, raw);
  } catch (err) {
    // v1.3.36 沈喆 P0 hotfix（NG 英语海岸出数学题）：
    // 原代码 subject !== 'math' 时静默 fallback 到 math 题库，导致串档隐藏极深。
    // 改为直接 throw，让 loadQuestionBank() 早爆早暴露，上层 catch 后给用户友好提示。
    throw new Error(`无法加载本地题库 ${subject}: ${err.message}`);
  }
}

// v1.3.46 陆衡 A-P1-1 降级说明（题库 MySQL cutover）：
// 生产环境优先走 MySQL question_templates/question_materials（详见 server/index.mjs
// loadMysqlQuestionBank + mysqlQuestionBankGenerate），本函数仅在以下场景兜底：
//   - DATA_STORE=json（本地开发/小流量回滚）
//   - MySQL 题库 cutover 未跑（question_templates 为空）
//   - MySQL 模板 normalize 全失败（factory 缺失）
// 因此 question-bank/*.json 不再要求与 MySQL 强同步，仅作开发 fallback 与历史 audit 源。
export function loadQuestionBank() {
  return Object.fromEntries(QUESTION_BANK_SUBJECTS.map(subject => [subject, loadQuestionBankSubject(subject)]));
}

export function questionBankSummary() {
  const bank = loadQuestionBank();
  return QUESTION_BANK_SUBJECTS.map(subject => ({
    subject,
    name: subjectNames[subject] || subject,
    templateCount: bank[subject].templates.length,
    materialCount: bank[subject].words.length,
    enabledTemplateCount: bank[subject].templates.filter(t => t.enabled !== false).length,
    disabledTemplateCount: bank[subject].templates.filter(t => t.enabled === false).length,
  }));
}

export function getQuestionBankSubject(subject) {
  if (!QUESTION_BANK_SUBJECTS.includes(subject)) throw Object.assign(new Error('未知科目'), { status: 404 });
  const raw = JSON.parse(readFileSync(questionBankPath(subject), 'utf8'));
  validateQuestionBankData(subject, raw);
  return { subject, name: subjectNames[subject] || subject, ...raw };
}

export function addQuestionBankItem(subject, item) {
  const raw = getQuestionBankSubject(subject);
  const kind = String(item.kind || '').trim();
  if (!templateFactories[kind]) throw Object.assign(new Error('未知或不支持的题型 kind'), { status: 400 });
  const id = String(item.id || `${kind}-${Date.now()}`).trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-');
  if (!id) throw validationError('题型 id 不能为空');
  if ((raw.templates || []).some(t => t.id === id)) throw Object.assign(new Error('题型 id 已存在'), { status: 409 });
  const minGrade = item.minGrade === undefined || item.minGrade === '' ? 1 : Number(item.minGrade);
  if (!Number.isInteger(minGrade) || minGrade < 1 || minGrade > 12) throw validationError('minGrade 必须是 1-12 的整数');
  const entry = { id, minGrade, kind, enabled: item.enabled !== false };
  const next = { subject, templates: [...(raw.templates || []), entry], words: raw.words || [] };
  validateQuestionBankData(subject, next);
  atomicWriteJson(questionBankPath(subject), next);
  return entry;
}

export function addQuestionBankMaterial(subject, material = {}) {
  const raw = getQuestionBankSubject(subject);
  const words = raw.words || [];
  const entry = { ...material, id: String(material.id || `material-${Date.now()}`) };
  if (!Object.keys(entry).some(k => k !== 'id')) throw Object.assign(new Error('素材内容不能为空'), { status: 400 });
  const next = { subject, templates: raw.templates || [], words: [...words, entry] };
  validateQuestionBankData(subject, next);
  atomicWriteJson(questionBankPath(subject), next);
  return entry;
}

export function patchQuestionBankItem(subject, id, patch = {}) {
  const raw = getQuestionBankSubject(subject);
  const item = (raw.templates || []).find(t => t.id === id);
  if (!item) throw Object.assign(new Error('题型不存在'), { status: 404 });
  if ('enabled' in patch) item.enabled = !!patch.enabled;
  if ('minGrade' in patch) {
    const minGrade = Number(patch.minGrade);
    if (!Number.isInteger(minGrade) || minGrade < 1 || minGrade > 12) throw validationError('minGrade 必须是 1-12 的整数');
    item.minGrade = minGrade;
  }
  const next = { subject, templates: raw.templates || [], words: raw.words || [] };
  validateQuestionBankData(subject, next);
  atomicWriteJson(questionBankPath(subject), next);
  return item;
}

function shuffle(arr, random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// v1.3.46 陆衡 A-P1-1（题库 MySQL cutover）：
// 暴露 normalizeQuestionBank，让 server/index.mjs 的 mysqlQuestionBankGenerate 能把
// MySQL question_templates/question_materials 行集拼成等价 bank 对象后复用同一套 factory 生成逻辑。
export { normalizeQuestionBank };

export function generateQuestionSet({ userId, grade = 3, age = 9, subject = 'math', difficulty = 2, count = 5, date = new Date().toISOString().slice(0, 10), focusKnowledgePoint = null, bank: injectedBank = null }) {
  // v1.3.46 陆衡：injectedBank 由 mysqlQuestionBankGenerate 注入（来自 MySQL question_templates/materials），
  // 不传时回落 loadQuestionBank()（JSON 路径，dev fallback）。
  const bank = injectedBank || loadQuestionBank();
  // v1.3.36 沈喆 P0 hotfix（NG 英语海岸出数学题）：
  // 原代码 bank[subject] 缺失时静默 fallback 到 'math'，无任何告警，串档隐藏极深。
  // 改为显式 throw（status=503），由上层调用方 catch 后给用户友好提示。
  if (!bank[subject] || !Array.isArray(bank[subject].templates) || bank[subject].templates.length === 0) {
    throw Object.assign(
      new Error(`题库 ${subject} 未配置，请先 npm run mysql:setup 或检查 server/data/question-bank/${subject}.json`),
      { status: 503 }
    );
  }
  const selectedBank = bank[subject];
  const random = rng(`${userId}:${grade}:${age}:${subject}:${difficulty}:${count}:${date}:${focusKnowledgePoint || 'mixed'}`);
  const allAvailable = shuffle(selectedBank.templates.filter(t => t.enabled !== false && grade >= t.minGrade), random);
  const focusKey = String(focusKnowledgePoint || '').trim();
  const focused = focusKey ? allAvailable.filter(t => t.id === focusKey || t.id === `${subject}-${focusKey}` || t.id.endsWith(`-${focusKey}`)) : [];
  const available = focused.length ? focused : allAvailable;
  if (!available.length) {
    // 张策 PM 第 20 轮 hotfix（NG mysql:migrate:questions 报 geography 当前年级无题型）：
    // 原来 throw 会让 migrate 脚本整个挂掉。geography/history 等新学科 minGrade ≥ 3，
    // script 用 grade=1..6 循环时 grade=1,2 必然无可用题型 → throw 阻塞。
    // 改成"无题型时返回空数组"，让调用方（script / 运行时）按需处理：
    //   - script 跳过这次 attempt 继续下一个 grade
    //   - 运行时 /api/learn/generate 上层会回 fallback "题库没准备好"提示
    return [];
  }
  const result = [];
  for (let i = 0; i < count; i++) {
    const template = available[i % available.length];
    const max = Math.max(10, grade * difficulty * 8);
    const a = randInt(random, difficulty + 1, max);
    const b = randInt(random, 1, Math.max(2, Math.floor(max / 2)));
    const c = randInt(random, difficulty + 1, max);
    const fallbackWords = bank.english?.words || [];
    // P3 word.kind 过滤（张策 PM hotfix / 2026-05-24，v1.2.0 加强 / 2026-05-24）：
    // 沈喆给 history/geography 每个 word 加了 kind 字段标记字段归属，factory 必须按 template.kind 过滤可用素材。
    // v1.2.0 强化：科学题 G7+ 新 word（mechanics/element/cell/genetics 等）缺 kind 字段但与旧 word 同池，
    // 老逻辑 `!w?.kind || w.kind === template.kind` 会让旧 animal/planet word 通过 → 新 factory 拿到 undefined。
    // 加强：若池子里存在任意一条 word.kind === template.kind，则严格只用 kind 严格匹配的；否则才回落到"无 kind 通用"。
    const strictMatched = selectedBank.words.filter(w => w?.kind && w.kind === template.kind);
    const kindFiltered = strictMatched.length
      ? strictMatched
      : selectedBank.words.filter(w => !w?.kind || w.kind === template.kind);
    const wordPool = kindFiltered.length ? kindFiltered : (selectedBank.words.length ? selectedBank.words : fallbackWords);
    const wordList = shuffle(wordPool, random);
    const ctx = { a: Math.max(a, b), b: Math.min(a, b), c, word: wordList[0] || {}, words: wordList };
    const answer = template.answer(ctx);
    // P0 题型扩展（韩明 / 2026-05-24）：根据 factory.type 路由不同输出 shape。
    const type = template.type || 'single-choice';
    // 张策 PM 第 19 轮 hotfix（NG mysql:migrate:questions 报 items?.join is not a function）：
    // 某些 word.items 不是数组（v1.2.0 后新学科 word.kind 异构），需要类型守卫
    const w0 = wordList[0] || {};
    const itemsKey = Array.isArray(w0.items) ? w0.items.join(',') : (typeof w0.items === 'string' ? w0.items : '');
    const baseId = `${subject}-${template.id}-${hashString(`${userId}:${date}:${i}:${a}:${b}:${w0.en || w0.text || w0.animal || itemsKey || w0.event || w0.country || w0.figure || ''}`)}`;
    // P2 Go-Light（陆衡 ADR-P2 § 7 方案 A，2026-05-24）：
    // 注入 knowledgePoint —— 优先用 template.knowledgePoint（题库 JSON 显式覆盖，
    // 如 history-event-year 在 modern-ch 章节可以覆写为 history.modern-ch.event-year），
    // 否则用 kindToKnowledgePoint 映射；都没有就回落 template.kind（保持兼容）。
    const knowledgePoint = template.knowledgePoint || resolveKnowledgePoint(template.kind) || template.id;
    if (type === 'fill-in-blank') {
      const answers = (typeof template.answers === 'function' ? template.answers(ctx) : []).map(v => String(v ?? '')).filter(Boolean);
      result.push({
        id: baseId, subject: subject, difficulty, grade,
        type, prompt: template.prompt(ctx),
        answer: String(answer),
        answers: answers.length ? answers : [String(answer)],
        caseSensitive: typeof template.caseSensitive === 'function' ? !!template.caseSensitive(ctx) : false,
        trimWhitespace: typeof template.trimWhitespace === 'function' ? !!template.trimWhitespace(ctx) : true,
        knowledgePoint,
        kind: template.kind,
      });
    } else if (type === 'true-false') {
      result.push({
        id: baseId, subject: subject, difficulty, grade,
        type, prompt: template.prompt(ctx),
        answer: !!answer,
        knowledgePoint,
        kind: template.kind,
      });
    } else if (type === 'short-answer') {
      const keywords = (typeof template.keywords === 'function' ? template.keywords(ctx) : []).map(v => String(v ?? '')).filter(Boolean);
      const minKeywords = typeof template.minKeywords === 'function' ? Number(template.minKeywords(ctx)) : 1;
      const sampleAnswer = typeof template.sampleAnswer === 'function' ? template.sampleAnswer(ctx) : String(answer ?? '');
      result.push({
        id: baseId, subject: subject, difficulty, grade,
        type, prompt: template.prompt(ctx),
        answer: String(sampleAnswer),
        keywords,
        minKeywords: Number.isFinite(minKeywords) && minKeywords > 0 ? minKeywords : 1,
        sampleAnswer: String(sampleAnswer),
        knowledgePoint,
        kind: template.kind,
      });
    } else if (type === 'order') {
      // P3 排序题（韩明 / 2026-05-24）：
      // factory.sortedEvents(ctx) 返回按 year 升序的 name 数组（真值顺序）。
      // 这里 deterministic 打乱（用 random）作为前端 items；correctOrder 是
      // items 中每一项在 sortedEvents 中的索引，用户按时间从早到晚拖完后，
      // 提交的 answerOrder 应等于 [0,1,2,...,N-1]。前端无需知道真相，只需
      // 把当前 items 顺序里每个元素在 sortedEvents 中的原始索引按当前顺序拼数组提交。
      // 但 sortedEvents 不下发到前端，所以更简单约定：前端把 items 拖排好后，
      // 提交"按当前顺序，每张卡片在初始 items 数组里的下标"。
      // 服务端 correctOrder 就是「初始 items 数组下标」按真值顺序排列。
      const sorted = (typeof template.sortedEvents === 'function' ? template.sortedEvents(ctx) : []).map(v => String(v ?? '')).filter(Boolean);
      // 至少 3 个事件才有意义；少于 3 个回落 single-choice 兜底，避免线上挂掉
      if (sorted.length < 3) {
        result.push({
          id: baseId, subject: subject, difficulty, grade,
          type: 'single-choice',
          prompt: template.prompt(ctx),
          choices: shuffle([...new Set([String(answer || ''), ...sorted])], random).slice(0, 4),
          answer: String(answer || ''),
          knowledgePoint,
          kind: template.kind,
        });
      } else {
        // P3 排序题（张策 PM hotfix 2026-05-24）：correctOrder 语义统一为"按真值顺序，每一位应该
        // 来自初始 items 数组的哪个下标"，与前端提交的 answerOrder 同构（前端把卡片拖好后，按
        // 当前 DOM 顺序收集 data-origin-index 即可），避免逆置换导致永远判错。
        //   sorted        = [e0,e1,e2,...] 按 year 升序（真相，不下发）
        //   items         = shuffle(sorted)  （前端看到的卡片顺序，下发）
        //   correctOrder  = sorted.map(name => items.indexOf(name))
        //                 = 真值顺序里每一位在初始 items 中的下标，下发但 safeQuestion 已剥离
        //   用户拖正确后提交 answerOrder = correctOrder（严格逐位相等）
        const items = shuffle(sorted, random);
        const correctOrder = sorted.map(name => items.indexOf(name));
        result.push({
          id: baseId, subject: subject, difficulty, grade,
          type: 'order',
          prompt: template.prompt(ctx),
          items,
          correctOrder,
          answer: sorted.join(' → '),
          knowledgePoint,
          kind: template.kind,
        });
      }
    } else {
      const choices = shuffle([...new Set(template.choices(ctx).map(String))], random).slice(0, 4);
      if (!choices.includes(String(answer))) choices[0] = String(answer);
      result.push({
        id: baseId, subject: subject, difficulty, grade,
        type: 'single-choice',
        prompt: template.prompt(ctx),
        choices: shuffle(choices, random),
        answer: String(answer),
        knowledgePoint,
        kind: template.kind,
      });
    }
  }
  // v1.3.36 沈喆 P0 安全网（NG 英语海岸出数学题）：
  // 即便上面 fallback 已废，依旧加一道 assert 兜底，防止任何意外串档。
  if (!result.every(q => q.subject === subject)) {
    throw new Error(`internal: generateQuestionSet produced wrong-subject questions for ${subject}`);
  }
  return result;
}

export function generateWrongBookReviewSet({ wrong, userId, grade = 3, age = 9, count = 3, date = new Date().toISOString() }) {
  const subject = wrong?.subject || 'math';
  const difficulty = Math.max(1, Math.min(6, Number(wrong?.difficulty || 2)));
  return generateQuestionSet({
    userId,
    grade,
    age,
    subject,
    difficulty,
    count,
    date: `wrongbook:${date}:${wrong?.knowledgePoint || 'mixed'}:${wrong?.question || ''}`,
    focusKnowledgePoint: wrong?.knowledgePoint || null,
  }).map(q => ({ ...q, reviewOf: wrong?.question || '' }));
}

// v2 (林墨, 2026-05-24)：
//  1) 弱点学科按 sessions 错误率排序（错误数 / 总数），过滤小样本 total<5；
//     避免 wrongBook 数量绝对值导致 math 一向赢的偏差。
//  2) 难度按 age 真生效（ageEff = max(age, grade+6)），G7+ → D4，G9+ → D5。
//  3) 兼容字段保留：recommendedSubject / subjectName / accuracy / reasons / nextActions
//     新增字段：nextSubject / nextDifficulty / rationale / ageEff / grade
//     weakSubjects 仍为对象数组 [{subject,name,wrongCount,errorRate}]，避免破坏 app.js 渲染。
export function buildLearningRecommendations(user = {}) {
  const profile = user.profile || {};
  const learning = user.learning || {};
  const wrongBook = learning.wrongBook || [];
  const sessions = learning.sessions || [];
  const total = Number(learning.totalAnswered || 0);
  const correct = Number(learning.correctAnswered || 0);
  const accuracy = total ? correct / total : 0;

  // 错题本按学科计数（仅用于 UI 展示 wrongCount，不再主导弱点选择）
  const wrongCounts = wrongBook.reduce((acc, w) => {
    const subject = w.subject || 'math';
    acc[subject] = (acc[subject] || 0) + 1;
    return acc;
  }, {});

  // 1. v2 sessions 学科级正确/错误/总数（过滤小样本）
  const subjectStats = {}; // {subject: {correct, wrong, total}}
  for (const s of sessions) {
    const sub = s.subject || 'math';
    if (!subjectStats[sub]) subjectStats[sub] = { correct: 0, wrong: 0, total: 0 };
    const sCorrect = Number(s.correct || 0);
    const sTotal = Number(s.total || 0);
    subjectStats[sub].correct += sCorrect;
    subjectStats[sub].wrong += Math.max(0, sTotal - sCorrect);
    subjectStats[sub].total += sTotal;
  }
  // 弱点学科：错误率 desc，过滤 total < 5（小样本不可信）
  const weakRanked = Object.entries(subjectStats)
    .filter(([, st]) => st.total >= 5)
    .map(([sub, st]) => ({ subject: sub, errorRate: st.wrong / st.total, total: st.total }))
    .sort((a, b) => b.errorRate - a.errorRate);

  const profileWeak = (profile.weakSubjects || []).find(s => subjectNames[s]);
  const topWeak = weakRanked[0]?.subject;
  // 优先级：v2 错误率弱点 > profile.weakSubjects > 默认（>=4 年级 logic，否则 math）
  const recommendedSubject = topWeak || profileWeak || (Number(profile.grade || 3) >= 4 ? 'logic' : 'math');

  // 2. 难度按 age 真生效（age 字段不再被 grade 吞掉）
  const grade = Number(profile.grade) || 3;
  const age = Number(profile.age) || (grade + 6);
  const ageEff = Math.max(age, grade + 6); // 防御：grade 高但 age 漏填时按 grade 兜底
  let difficulty;
  if (ageEff >= 15) difficulty = 5;       // G9+ 高一以上
  else if (ageEff >= 13) difficulty = 4;  // G7-G8 初中
  else if (ageEff >= 10) difficulty = 3;  // G4-G6 高小
  else difficulty = 2;                    // G1-G3 低年级

  const reasons = [];
  if (!total) {
    difficulty = Math.min(2, difficulty);
    reasons.push('还没有训练记录，先从低压力热身题开始建立学习基线。');
  } else if (accuracy < 0.6) {
    difficulty = Math.max(1, difficulty - 1);
    reasons.push(`当前正确率约 ${Math.round(accuracy * 100)}%，建议先降一档巩固基础。`);
  } else if (accuracy >= 0.85 && Number(learning.streak || 0) >= 5) {
    difficulty = Math.min(6, difficulty + 1);
    reasons.push(`正确率约 ${Math.round(accuracy * 100)}% 且当前连胜 ${learning.streak}，可以挑战更高难度。`);
  } else {
    reasons.push(`当前正确率约 ${Math.round(accuracy * 100)}%，适合保持当前节奏。`);
  }
  if (topWeak) reasons.push(`${subjectNames[topWeak] || topWeak} 错误率最高（${(weakRanked[0].errorRate * 100).toFixed(0)}%，样本 ${weakRanked[0].total} 题），优先安排同类练习。`);
  else if (wrongCounts[recommendedSubject]) reasons.push(`错题本中 ${subjectNames[recommendedSubject] || recommendedSubject} 仍有 ${wrongCounts[recommendedSubject]} 道未消化。`);
  if (profileWeak && profileWeak !== recommendedSubject) reasons.push(`学习档案标记了 ${subjectNames[profileWeak] || profileWeak} 为薄弱科目。`);
  if (Number(learning.streak || 0) === 0 && total) reasons.push('当前连胜中断，建议做 3-5 题基础题找回手感。');
  if (wrongBook.length >= 5) reasons.push(`错题本已有 ${wrongBook.length} 题，建议穿插错题重练。`);
  reasons.push(`年龄 ${age} / 年级 G${grade}（有效学龄 ${ageEff}），难度档位 D${difficulty}。`);

  const nextActions = [
    `开始 ${subjectNames[recommendedSubject] || recommendedSubject} D${difficulty} 的 5 题训练`,
    wrongBook.length ? '完成 1 组错题本同类重练' : '训练后回看答错题并记录知识点',
    Number(learning.streak || 0) >= 5 ? '保持连胜，尝试学习副本获取奖励' : '先把目标设为连续答对 3 题',
  ];

  const rationale = weakRanked.length
    ? `按 sessions 错误率 ${(weakRanked[0].errorRate * 100).toFixed(0)}% 推荐 ${subjectNames[recommendedSubject] || recommendedSubject}（样本 ${weakRanked[0].total} 题）`
    : `样本不足（<5 题/学科），按年龄 ${age}/年级 G${grade} 默认推荐 ${subjectNames[recommendedSubject] || recommendedSubject}`;

  // weakSubjects 仍为对象数组（兼容前端 app.js 渲染 subject 字段），追加 errorRate
  const weakSubjects = weakRanked.length
    ? weakRanked.slice(0, 3).map(w => ({
        subject: w.subject,
        name: subjectNames[w.subject] || w.subject,
        wrongCount: wrongCounts[w.subject] || 0,
        errorRate: Number((w.errorRate * 100).toFixed(1)),
        sampleTotal: w.total,
      }))
    : Object.entries(wrongCounts).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([subject, count]) => ({
        subject, name: subjectNames[subject] || subject, wrongCount: count, errorRate: null, sampleTotal: 0,
      }));

  return {
    // 兼容字段（旧 v1）
    recommendedSubject,
    subjectName: subjectNames[recommendedSubject] || recommendedSubject,
    difficulty,
    accuracy: Number((accuracy * 100).toFixed(1)),
    weakSubjects,
    reasons,
    nextActions,
    // v2 新字段
    nextSubject: recommendedSubject,
    nextDifficulty: difficulty,
    rationale,
    ageEff,
    grade,
    algoVersion: 'v2',
  };
}

function achievementProgress(id, stats) {
  const pct = (value, target) => Math.min(100, Math.round(value / target * 100));
  if (id === 'first-steps') return pct(stats.total, 1);
  if (id === 'answer-10') return pct(stats.total, 10);
  if (id === 'answer-50') return pct(stats.total, 50);
  if (id === 'accuracy-80') return stats.total < 10 ? pct(stats.total, 10) : Math.min(100, Math.round(stats.accuracy / 0.8 * 100));
  if (id === 'streak-5') return pct(stats.bestStreak, 5);
  if (id === 'streak-10') return pct(stats.bestStreak, 10);
  if (id === 'pet-lv10') return pct(stats.maxLevel, 10);
  if (id === 'first-evolution') return pct(stats.evolutionCount, 1);
  return 0;
}

export function evaluateAchievements(user = {}) {
  const learning = user.learning || {};
  const total = Number(learning.totalAnswered || 0);
  const correct = Number(learning.correctAnswered || 0);
  const accuracy = total ? correct / total : 0;
  const bestStreak = Number(learning.bestStreak || learning.streak || 0);
  const pets = user.pokemon || [];
  const maxLevel = Math.max(0, ...pets.map(p => Number(p.level || 0)));
  const evolutionCount = pets.reduce((sum, p) => sum + (p.evolutionHistory || []).length, 0);
  const defs = [
    { id: 'first-steps', name: '初次训练', icon: '🌱', unlocked: total >= 1, description: '完成第 1 道训练题' },
    { id: 'answer-10', name: '十题勇者', icon: '🔟', unlocked: total >= 10, description: '累计答题 10 道' },
    { id: 'answer-50', name: '练习达人', icon: '📚', unlocked: total >= 50, description: '累计答题 50 道' },
    { id: 'accuracy-80', name: '精准出击', icon: '🎯', unlocked: total >= 10 && accuracy >= 0.8, description: '答题不少于 10 道且正确率达到 80%' },
    { id: 'streak-5', name: '连胜新星', icon: '🔥', unlocked: bestStreak >= 5, description: '最佳连胜达到 5' },
    { id: 'streak-10', name: '连胜大师', icon: '⚡', unlocked: bestStreak >= 10, description: '最佳连胜达到 10' },
    { id: 'pet-lv10', name: '伙伴成长', icon: '⭐', unlocked: maxLevel >= 10, description: '任意宠物达到 Lv.10' },
    { id: 'first-evolution', name: '进化见证者', icon: '🧬', unlocked: evolutionCount >= 1, description: '完成 1 次宠物进化' },
  ];
  return defs.map(a => ({ ...a, unlockedAt: a.unlocked ? '已解锁' : null, progress: achievementProgress(a.id, { total, accuracy, bestStreak, maxLevel, evolutionCount }) }));
}

export function learningPathDir() {
  return process.env.PET_PARADISE_LEARNING_PATH_DIR || DEFAULT_LEARNING_PATH_DIR;
}

function learningPathFile(pathId = 'default') {
  const safe = String(pathId || 'default').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-');
  if (!safe) throw validationError('学习路径 id 不能为空');
  return path.join(learningPathDir(), `${safe}.json`);
}

function normalizeLearningPathNode(node, index = 0) {
  assertPlainObject(node, `nodes[${index}]`);
  const subject = String(node.subject || '').trim();
  const knowledgePoint = String(node.knowledgePoint || '').trim();
  const id = String(node.id || `${subject}-${knowledgePoint}`).trim();
  const order = Number(node.order);
  const recommendedDifficulty = Number(node.recommendedDifficulty ?? node.difficulty);
  const reward = node.reward || {};
  if (!/^[a-z0-9_-]+$/i.test(id)) throw validationError(`nodes[${index}].id 必须是非空字母数字/_/-`);
  if (!Number.isInteger(order) || order < 1) throw validationError(`nodes[${index}].order 必须是正整数`);
  if (!QUESTION_BANK_SUBJECTS.includes(subject)) throw validationError(`nodes[${index}].subject 未知或不支持`);
  if (!/^[a-z0-9_-]+$/i.test(knowledgePoint)) throw validationError(`nodes[${index}].knowledgePoint 必须是非空字母数字/_/-`);
  if (!String(node.title || '').trim()) throw validationError(`nodes[${index}].title 不能为空`);
  if (!Number.isInteger(recommendedDifficulty) || recommendedDifficulty < 1 || recommendedDifficulty > 6) throw validationError(`nodes[${index}].recommendedDifficulty 必须是 1-6 的整数`);
  assertPlainObject(reward, `nodes[${index}].reward`);
  if (!Number.isFinite(Number(reward.exp)) || Number(reward.exp) < 0) throw validationError(`nodes[${index}].reward.exp 必须是非负数`);
  if (!String(reward.item || '').trim()) throw validationError(`nodes[${index}].reward.item 不能为空`);
  if ('enabled' in node && typeof node.enabled !== 'boolean') throw validationError(`nodes[${index}].enabled 必须是布尔值`);
  const challengeCount = node.challengeCount === undefined ? 3 : Number(node.challengeCount);
  if (node.challengeCount === null || node.challengeCount === '' || !Number.isInteger(challengeCount) || challengeCount < 3 || challengeCount > 5) {
    throw validationError(`nodes[${index}].challengeCount 必须是 3-5 的整数`);
  }
  const fallbackChapter = subjectNames[subject] || '默认章节';
  let chapter = fallbackChapter;
  if ('chapter' in node) {
    if (typeof node.chapter !== 'string') throw validationError(`nodes[${index}].chapter 必须是非空字符串`);
    chapter = node.chapter.trim();
    if (!chapter || chapter.length > 40) throw validationError(`nodes[${index}].chapter 必须是 1-40 个字符`);
  }
  return {
    id,
    order,
    chapter,
    subject,
    knowledgePoint,
    title: String(node.title).trim(),
    recommendedDifficulty,
    reward: { exp: Number(reward.exp), item: String(reward.item).trim() },
    challengeCount,
    enabled: node.enabled !== false,
  };
}

export function validateLearningPathConfig(raw) {
  assertPlainObject(raw, '学习路径');
  if (!/^[a-z0-9_-]+$/i.test(String(raw.id || ''))) throw validationError('学习路径 id 必须是非空字母数字/_/-');
  if (!Array.isArray(raw.nodes)) throw validationError('学习路径 nodes 必须是数组');
  if (!raw.nodes.length) throw validationError('学习路径 nodes 不能为空');
  const ids = new Set();
  const orders = new Set();
  raw.nodes.map(normalizeLearningPathNode).forEach(node => {
    if (ids.has(node.id)) throw validationError(`学习路径节点 id 重复: ${node.id}`);
    if (orders.has(node.order)) throw validationError(`学习路径节点 order 重复: ${node.order}`);
    ids.add(node.id); orders.add(node.order);
  });
  return true;
}

export function getLearningPathConfig(pathId = 'default') {
  const file = learningPathFile(pathId);
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  validateLearningPathConfig(raw);
  return {
    id: raw.id,
    title: raw.title || raw.id,
    nodes: raw.nodes.map(normalizeLearningPathNode).sort((a, b) => a.order - b.order),
  };
}

export function learningPathSummary() {
  let files = [];
  try { files = readdirSync(learningPathDir()).filter(f => f.endsWith('.json')); } catch { files = ['default.json']; }
  return files.map(file => {
    const id = path.basename(file, '.json');
    const cfg = getLearningPathConfig(id);
    return { id: cfg.id, title: cfg.title, nodeCount: cfg.nodes.length, enabledNodeCount: cfg.nodes.filter(n => n.enabled !== false).length, disabledNodeCount: cfg.nodes.filter(n => n.enabled === false).length };
  });
}

export function addLearningPathNode(pathId = 'default', payload = {}) {
  const cfg = getLearningPathConfig(pathId);
  const entry = normalizeLearningPathNode({ ...payload, order: payload.order ?? (Math.max(0, ...cfg.nodes.map(n => n.order)) + 1) }, cfg.nodes.length);
  if (cfg.nodes.some(n => n.id === entry.id)) throw Object.assign(new Error('学习路径节点 id 已存在'), { status: 409 });
  const nodes = normalizeLearningPathOrder(cfg.nodes);
  const insertAt = Math.max(0, Math.min(entry.order - 1, nodes.length));
  const ordered = assignLearningPathOrder([...nodes.slice(0, insertAt), entry, ...nodes.slice(insertAt)]);
  const next = { id: cfg.id, title: cfg.title, nodes: ordered };
  validateLearningPathConfig(next);
  atomicWriteJson(learningPathFile(pathId), next);
  return ordered.find(n => n.id === entry.id);
}

export function patchLearningPathNode(pathId = 'default', nodeId, patch = {}) {
  const cfg = getLearningPathConfig(pathId);
  const idx = cfg.nodes.findIndex(n => n.id === nodeId);
  if (idx < 0) throw Object.assign(new Error('学习路径节点不存在'), { status: 404 });
  const allowed = ['order', 'chapter', 'subject', 'knowledgePoint', 'title', 'recommendedDifficulty', 'reward', 'challengeCount', 'enabled'];
  const updated = { ...cfg.nodes[idx] };
  for (const key of allowed) if (key in patch) updated[key] = patch[key];
  updated.id = cfg.nodes[idx].id;
  const normalized = normalizeLearningPathNode(updated, idx);
  let ordered;
  if ('order' in patch) {
    const others = normalizeLearningPathOrder(cfg.nodes.filter(n => n.id !== nodeId));
    const insertAt = Math.max(0, Math.min(normalized.order - 1, others.length));
    ordered = assignLearningPathOrder([...others.slice(0, insertAt), normalized, ...others.slice(insertAt)]);
  } else {
    ordered = assignLearningPathOrder(normalizeLearningPathOrder(cfg.nodes).map(n => n.id === nodeId ? normalized : n));
  }
  const next = { id: cfg.id, title: cfg.title, nodes: ordered };
  validateLearningPathConfig(next);
  atomicWriteJson(learningPathFile(pathId), next);
  return ordered.find(n => n.id === nodeId);
}

function normalizeLearningPathOrder(nodes = []) {
  return assignLearningPathOrder([...nodes].sort((a, b) => a.order - b.order));
}

function assignLearningPathOrder(nodes = []) {
  return nodes.map((node, index) => ({ ...node, order: index + 1 }));
}

export function moveLearningPathNode(pathId = 'default', nodeId, direction = 'up') {
  if (!['up', 'down'].includes(direction)) throw validationError('direction 必须是 up 或 down');
  const cfg = getLearningPathConfig(pathId);
  const nodes = normalizeLearningPathOrder(cfg.nodes);
  const idx = nodes.findIndex(n => n.id === nodeId);
  if (idx < 0) throw Object.assign(new Error('学习路径节点不存在'), { status: 404 });
  const target = direction === 'up' ? idx - 1 : idx + 1;
  if (target >= 0 && target < nodes.length) [nodes[idx], nodes[target]] = [nodes[target], nodes[idx]];
  const ordered = nodes.map((node, index) => ({ ...node, order: index + 1 }));
  const next = { id: cfg.id, title: cfg.title, nodes: ordered };
  validateLearningPathConfig(next);
  atomicWriteJson(learningPathFile(pathId), next);
  const finalNode = ordered.find(n => n.id === nodeId);
  return { node: finalNode, path: getLearningPathConfig(pathId) };
}

function activeLearningPathNodes() {
  return getLearningPathConfig('default').nodes.filter(n => n.enabled !== false);
}

export function learningPathChallengeConfig(user = {}, nodeId) {
  const path = buildLearningPath(user);
  const node = path.nodes.find(n => n.id === nodeId);
  if (!node) return { ok: false, reason: '学习路径节点不存在', status: 404, path };
  if (node.status === 'locked') return { ok: false, reason: '学习路径节点尚未解锁', status: 409, node, path };
  const count = node.challengeCount;
  return {
    ok: true,
    node,
    path,
    subject: node.subject,
    difficulty: node.recommendedDifficulty,
    count,
    passCorrect: Math.ceil(count * 0.6),
    focusKnowledgePoint: node.knowledgePoint,
  };
}

export function buildLearningPath(user = {}) {
  // v1.5 陆衡：grade 放宽 1-16（大学/硕博）。这里返回真实年级用于展示；
  // 出题难度走 node.recommendedDifficulty（已 clamp 1-6），与 grade 数值无直接数组索引关系，故无需再 clamp。
  const grade = Math.max(1, Math.min(16, Number(user.profile?.grade || 3)));
  const pathNodes = activeLearningPathNodes();
  const completedSubjects = new Set((user.learning?.sessions || []).filter(s => Number(s.correct || 0) >= Math.ceil(Number(s.total || 0) * 0.6)).map(s => s.subject));
  const answered = Number(user.learning?.totalAnswered || 0);
  const progress = user.pathProgress || {};
  const completedByIndex = pathNodes.map((node, index) => {
    const id = node.id;
    const stored = progress[id];
    const explicitlyCompleted = stored?.status === 'completed' || stored?.claimed === true;
    const derivedCompleted = completedSubjects.has(node.subject) && answered >= (index + 1) * 2;
    return explicitlyCompleted || derivedCompleted;
  });
  const firstIncompleteIndex = completedByIndex.findIndex(completed => !completed);
  const nodes = pathNodes.map((node, index) => {
    const recommendedDifficulty = Math.max(1, Math.min(6, Number(node.recommendedDifficulty || 1)));
    const id = node.id;
    const stored = progress[id];
    const completed = completedByIndex[index];
    const unlocked = !completed && index === firstIncompleteIndex;
    return {
      id,
      order: index + 1,
      chapter: node.chapter || subjectNames[node.subject] || '默认章节',
      subject: node.subject,
      subjectName: subjectNames[node.subject] || node.subject,
      knowledgePoint: node.knowledgePoint,
      title: node.title,
      recommendedDifficulty,
      status: completed ? 'completed' : unlocked ? 'available' : 'locked',
      completedAt: stored?.completedAt || null,
      claimed: !!stored?.claimed,
      reward: node.reward,
      challengeCount: node.challengeCount || 3,
    };
  });
  return { grade, nextNode: nodes.find(n => n.status === 'available') || nodes.find(n => n.status === 'locked') || nodes[nodes.length - 1], nodes };
}

export function recordLearningPathChallengeAttempt(user = {}, nodeId, attempt = {}) {
  user.pathProgress ||= {};
  const existing = user.pathProgress[nodeId] || {};
  const attempts = [...(existing.attempts || [])];
  const idx = attempts.findIndex(a => a.attemptId === attempt.attemptId);
  const entry = { ...attempt };
  if (idx >= 0) attempts[idx] = { ...attempts[idx], ...entry };
  else attempts.push(entry);
  user.pathProgress[nodeId] = { ...existing, attempts };
  return user.pathProgress[nodeId];
}

function activeLearningPet(user) {
  return (user.pokemon || []).find(p => p.active) || (user.pokemon || [])[0] || null;
}

export function completeLearningPathNode(user = {}, nodeId, { now = new Date().toISOString(), pokemonLookup = null } = {}) {
  const path = buildLearningPath(user);
  const node = path.nodes.find(n => n.id === nodeId);
  if (!node) return { ok: false, reason: '学习路径节点不存在', status: 404 };
  if (node.status === 'locked') return { ok: false, reason: '学习路径节点尚未解锁', status: 409, node };
  user.pathProgress ||= {};
  const existing = user.pathProgress[nodeId];
  if (existing?.status === 'completed' && existing.claimed) return { ok: true, alreadyCompleted: true, node, rewards: existing.rewards || node.reward };
  const pet = activeLearningPet(user);
  const rewards = { ...node.reward };
  const starGains = [];
  if (pet && rewards.exp) {
    pet.level ||= 1;
    pet.exp ||= 0;
    pet.friendship ||= 0;
    pet.exp += Number(rewards.exp || 0);
    pet.friendship += 1;
    const petMeta = typeof pokemonLookup === 'function' ? pokemonLookup(Number(pet.pokemonId)) : null;
    let safety = 0;
    while (pet.exp >= expForLevel(pet.level) && safety++ < 200) {
      pet.exp -= expForLevel(pet.level);
      pet.level += 1;
      // 六星：每帧升级后判断是否触发⭐（到顶 + Lv100）。petMeta 为 null 时不会触发，保持兼容。
      if (petMeta) {
        const tick = tryStarUpOnLevelTick(pet, petMeta);
        if (tick?.gained) { starGains.push(tick); break; } // grantStar 内部把 level 归 1、exp 清零 → 跳出 while
        if (tick?.capped) break;
      }
    }
  }
  if (rewards.item) addBagItem(user, rewards.item, 1);
  user.pathProgress[nodeId] = { ...existing, status: 'completed', completedAt: existing?.completedAt || now, claimed: true, rewards, attempts: existing?.attempts || [] };
  return { ok: true, alreadyCompleted: false, node: buildLearningPath(user).nodes.find(n => n.id === nodeId), rewards, pet, starGains };
}

const typeBoostRules = [
  { type: 'electric', subjects: ['logic', 'science'], multiplier: 1.08, label: '电系专注：逻辑/科学 EXP +8%' },
  { type: 'grass', subjects: ['chinese'], multiplier: 1.08, label: '草系记忆：语文 EXP +8%' },
  { type: 'water', subjects: ['english'], multiplier: 1.08, minStreak: 3, label: '水系连贯：英语且连胜≥3 EXP +8%' },
  { type: 'fire', subjects: ['math', 'logic', 'science', 'english', 'chinese'], multiplier: 1.10, minDifficulty: 5, label: '火系挑战：高难题 EXP +10%' },
];

export function getLearningBoosts({ types = [], subject = 'math', difficulty = 1, streak = 0 } = {}) {
  return typeBoostRules
    .filter(rule => types.includes(rule.type) && rule.subjects.includes(subject) && difficulty >= (rule.minDifficulty || 1) && streak >= (rule.minStreak || 0))
    .map(rule => ({ type: rule.type, label: rule.label, multiplier: rule.multiplier }));
}

// v1.7.2 陆衡（学科细分 B 方案）：基础学科保留趣味命名（数学森林/英语海洋/...）。
// key 用细分学科 key（与 subject-taxonomy 对齐）。新学科副本用「{label}秘境」生成。
// 每条预设含 difficulty/count/rewardItem/description；新学科按 base 给默认配置。
const DUNGEON_PRESETS = Object.freeze({
  math:      { id: 'math-forest',      name: '数学森林',   difficulty: 3, count: 6, rewardItem: 'exp-candy-s', description: '练习计算、应用题和面积，通关后获得经验糖果。' },
  english:   { id: 'english-coast',    name: '英语海洋',   difficulty: 2, count: 5, rewardItem: 'great-ball', description: '复习核心词汇，中等难度，适合每日热身。' },
  chinese:   { id: 'chinese-academy',  name: '语文书院',   difficulty: 2, count: 5, rewardItem: 'exp-candy-s', description: '练习拼音、近义词和基础语文知识。' },
  science:   { id: 'science-lab',      name: '科学实验室', difficulty: 3, count: 6, rewardItem: 'exp-candy-s', description: '练习动物分类、天文和物态变化。' },
  logic:     { id: 'logic-cave',       name: '逻辑洞窟',   difficulty: 5, count: 8, rewardItem: 'exp-candy-m', description: '高难逻辑挑战，更容易获得培养资源。' },
});

// 单条副本组装：fine-grained subject key + label + base 引擎 subject。
// 关键：dungeon.subject 存 base 引擎学科（math/english/...），保证 buildQuestionSet/generateQuestionSet 一定有题库；
//       dungeon.displaySubject 存细分 key（physics/...），dungeon.subjectLabel 存中文名，前端展示 + 越级校验用。
function buildDungeonEntry(key, label, base) {
  const preset = DUNGEON_PRESETS[key];
  if (preset) {
    return {
      ...preset,
      subject: base,            // 出题引擎（base 7 之一）
      displaySubject: key,      // 细分学科 key
      subjectLabel: label,      // 中文名
    };
  }
  // 新学科：「{label}秘境」，难度/题量按 base 给中等默认
  const defaults = {
    math:      { difficulty: 3, count: 6, rewardItem: 'exp-candy-s' },
    english:   { difficulty: 2, count: 5, rewardItem: 'exp-candy-s' },
    chinese:   { difficulty: 2, count: 5, rewardItem: 'exp-candy-s' },
    science:   { difficulty: 3, count: 6, rewardItem: 'exp-candy-s' },
    logic:     { difficulty: 4, count: 6, rewardItem: 'exp-candy-m' },
    history:   { difficulty: 3, count: 6, rewardItem: 'exp-candy-s' },
    geography: { difficulty: 3, count: 6, rewardItem: 'exp-candy-s' },
  };
  const d = defaults[base] || defaults.math;
  return {
    id: `subj-${key}`,
    name: `${label}秘境`,
    subject: base,
    displaySubject: key,
    subjectLabel: label,
    difficulty: d.difficulty,
    count: d.count,
    rewardItem: d.rewardItem,
    description: `挑战「${label}」专题，按你的年级难度出题，通关获得培养资源。`,
  };
}

// v1.7.2 陆衡：按年级动态生成副本列表（每个该年级开放的学科一个副本）。
export function learningDungeonsForGrade(grade) {
  const subjects = subjectsForGrade(grade); // [{key,label,base}]
  return subjects.map(s => buildDungeonEntry(s.key, s.label, s.base || subjectBaseOf(s.key)));
}

// 向后兼容：无参 learningDungeons() 仍返回原 5 个基础副本（任何老调用方不变）。
export function learningDungeons() {
  return [
    buildDungeonEntry('math', '数学', 'math'),
    buildDungeonEntry('english', '英语', 'english'),
    buildDungeonEntry('chinese', '语文', 'chinese'),
    buildDungeonEntry('science', '科学', 'science'),
    buildDungeonEntry('logic', '逻辑', 'logic'),
  ];
}

// v1.7.2 陆衡：dungeonLessonConfig 支持可选 grade 参数。
//   传 grade → 在该年级的动态副本列表里找（含细分学科秘境）；找不到回落基础 5 副本里找；再不济第一个。
//   不传 grade → 仅基础 5 副本（向后兼容老调用方）。
export function dungeonLessonConfig(id, grade = null) {
  const list = grade != null ? learningDungeonsForGrade(grade) : learningDungeons();
  const dungeon = list.find(d => d.id === id)
    || learningDungeons().find(d => d.id === id)
    || list[0]
    || learningDungeons()[0];
  return { ...dungeon };
}

export function applyDungeonCompletionReward(user, dungeon, correct, total, { seed = '' } = {}) {
  if (!dungeon || correct < Math.ceil(total * 0.6)) return { item: null, reason: '正确率未达到 60%', bonus: null };
  addBagItem(user, dungeon.rewardItem, 1);
  const result = { item: dungeon.rewardItem, reason: '副本通关奖励', bonus: null };
  const perfect = correct === total;
  const hard = Number(dungeon.difficulty || 1) >= 5;
  if (perfect && hard && hashString(`${seed}:${dungeon.id}:small-horn`) % 10 === 0) {
    addBagItem(user, 'small-horn', 1);
    result.bonus = 'small-horn';
    result.reason += '，额外获得小喇叭';
  }
  return result;
}

export function expForLevel(level) {
  return 80 + level * 20;
}

function addBagItem(user, name, qty = 1) {
  const found = user.bag.find(i => i.name === name);
  if (found) found.qty += qty;
  else user.bag.push({ id: `edu-${name}`, name, displayName: title(name), category: name.includes('stone') || name.includes('scale') || name.includes('coat') ? 'evolution' : 'learning-reward', qty, sprite: null, effect: '学习挑战奖励' });
}

export function applyAnswerRewards({ user, pet, correct, difficulty = 1, subject = 'math', streak = 0, seed = '', types = [], petMeta = null }) {
  if (!pet.level) pet.level = 1;
  if (!pet.exp) pet.exp = 0;
  if (!pet.friendship) pet.friendship = 0;
  const result = { expGained: 0, leveledUp: false, item: null, boosts: [], starGains: [] };
  if (!correct) {
    pet.friendship = Math.max(0, pet.friendship - 1);
    return result;
  }
  const streakBonus = streak >= 10 ? 1.4 : streak >= 5 ? 1.2 : streak >= 3 ? 1.1 : 1;
  const boosts = getLearningBoosts({ types, subject, difficulty, streak });
  const typeBonus = boosts.reduce((factor, boost) => factor * boost.multiplier, 1);
  let exp = Math.round((5 + difficulty * 8) * streakBonus * typeBonus);
  // v1.1 留存：周末双倍经验（韩明 + 沈喆）。UTC+8 周六/周日触发；
  // 用偏移后的 Date 的 getUTCDay()，跟 gameDayKey() 同口径，避免凌晨判错。
  const __TZ_OFFSET_MS = 8 * 3600 * 1000;
  const __nowBeijing = new Date(Date.now() + __TZ_OFFSET_MS);
  const __weekday = __nowBeijing.getUTCDay();
  const __isWeekend = __weekday === 0 || __weekday === 6;
  if (__isWeekend) {
    exp = Math.floor(exp * 2);
    result.weekendDouble = true;
  }
  result.expGained = exp;
  result.boosts = boosts;
  pet.exp += exp;
  pet.friendship += 1 + Math.floor(difficulty / 2);
  let safety = 0;
  while (pet.exp >= expForLevel(pet.level) && safety++ < 200) {
    pet.exp -= expForLevel(pet.level);
    pet.level += 1;
    result.leveledUp = true;
    // 六星系统：每次升一级后检测是否到 Lv100 + 到顶 → 升星归 1。
    // petMeta 缺省（老调用方）时直接跳过，行为与改前一致。
    if (petMeta) {
      const tick = tryStarUpOnLevelTick(pet, petMeta);
      if (tick?.gained) { result.starGains.push(tick); break; }
      if (tick?.capped) { result.starCapped = true; break; }
    }
  }
  if (difficulty >= 5) {
    const r = rng(`${seed}:${subject}:${difficulty}`);
    const item = rewardItems[Math.floor(r() * rewardItems.length)];
    addBagItem(user, item, 1);
    result.item = item;
  } else if (difficulty >= 3 && hashString(`${seed}:${subject}`) % 3 === 0) {
    addBagItem(user, 'exp-candy-s', 1);
    result.item = 'exp-candy-s';
  }
  return result;
}

export function canPokemonEvolve({ pet, user, tree, pokemonLookup = null }) {
  const node = findEvolutionNode(tree, pet.pokemonId);
  const candidates = node?.evolvesTo || [];
  for (const evo of candidates) {
    const targetMeta = typeof pokemonLookup === 'function' ? pokemonLookup(Number(evo.id)) : null;
    const req = resolveEvolutionRequirement(evo.requirement || {}, targetMeta);
    const levelOk = !req.minLevel || pet.level >= req.minLevel;
    const happyOk = !req.minHappiness || (pet.friendship || 0) >= req.minHappiness;
    const itemOk = hasEvolutionItems(user, req);
    if (levelOk && happyOk && itemOk) return { canEvolve: true, target: evo, requirement: req };
  }
  const first = candidates[0];
  const firstMeta = first && typeof pokemonLookup === 'function' ? pokemonLookup(Number(first.id)) : null;
  return { canEvolve: false, target: first || null, requirement: first ? resolveEvolutionRequirement(first.requirement || {}, firstMeta) : {} };
}

export function evolutionStatus({ pet, user, tree, pokemonLookup = null }) {
  const node = findEvolutionNode(tree, pet.pokemonId);
  const candidates = node?.evolvesTo || [];
  return candidates.map(evo => {
    const targetMeta = typeof pokemonLookup === 'function' ? pokemonLookup(Number(evo.id)) : null;
    const req = resolveEvolutionRequirement(evo.requirement || {}, targetMeta);
    const missing = [];
    if (req.minLevel && pet.level < req.minLevel) missing.push(`等级需要 Lv.${req.minLevel}`);
    if (req.minHappiness && (pet.friendship || 0) < req.minHappiness) missing.push(`亲密度需要 ${req.minHappiness}`);
    for (const need of evolutionRequirementItems(req)) {
      const have = (user.bag || []).find(i => i.name === need.name);
      const qty = Number(have?.qty || 0);
      if (qty < need.qty) missing.push(`缺少 ${title(need.name)} x${need.qty - qty}`);
    }
    return { target: evo, requirement: req, canEvolve: missing.length === 0, missing, requirementText: formatEvolutionRequirement(req) };
  });
}


// 中国大陆固定 UTC+8 — 与 server/index.mjs:gameDayKey 保持一致。
// 调用方未传 date 时使用 UTC+8 的"今天"，避免北京 0-8 点被算成昨天。
function __gameDayKey() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

export function dailyTaskStatus(user, date = __gameDayKey()) {
  user.daily ||= { date, answered: 0, correct: 0, claimed: false };
  if (user.daily.date !== date) user.daily = { date, answered: 0, correct: 0, claimed: false };
  const goals = { answered: 10, correct: 8 };
  return { ...user.daily, goals, complete: user.daily.answered >= goals.answered && user.daily.correct >= goals.correct };
}

export function recordDailyAnswer(user, correct, date = __gameDayKey()) {
  const status = dailyTaskStatus(user, date);
  user.daily.answered += 1;
  if (correct) user.daily.correct += 1;
  return dailyTaskStatus(user, date);
}

export function claimDailyReward(user, date = __gameDayKey()) {
  const status = dailyTaskStatus(user, date);
  if (!status.complete) return { ok: false, reason: '今日任务未完成（需答 10 题且答对 8 题）' };
  if (user.daily.claimed) return { ok: false, reason: '今日奖励已领取' };
  user.daily.claimed = true;
  const rewards = { items: [
    { name: 'exp-candy-m', qty: 1 },
    { name: 'great-ball', qty: 1 },
  ] };
  user.bag = user.bag || [];
  for (const it of rewards.items) {
    const existing = user.bag.find(b => b.name === it.name);
    if (existing) existing.qty = (existing.qty || 0) + it.qty;
    else user.bag.push({ name: it.name, qty: it.qty });
  }
  return { ok: true, rewards };
}

// ===== v1.4.4 陆衡 + 韩明（NG P0 "装备/升星/进化加成都没显示在六维里"）=====
// 六维加成统一计算 — 返回 5 分项 + final + totalBonus
// 复用 effectiveStats（line 303）已有的「stars*10 平加 + 装备 baseStats 平加 + 套装 3/6/9 档触发」逻辑，
// 重新整理成「前端 stat-pill 友好」的长名 schema：
//   - 字段名与 pokemon.json stats 同源 → hp / attack / defense / special-attack / special-defense / speed
//   - 让前端 `for ([k,v] of Object.entries(pokemon.stats))` 拿到 base[k]，再读 totalBonus[k] 判 boosted（>0 绿色↑）
//   - 进化加成（evolBonus）默认为 0：进化形态已通过 pokemon.json 的 baseStats 真值体现，不再重复叠加
//     （estimatePokemonBattlePower line 403 的 +18 evolutionBonus 是战力公式标识，不入六维分项）
//   - starBonus 是标量：stars * 10，前端给每维加同值（等价 effectiveStats line 306 的 bonus 平加）
//
// 第 20 坑契约（前后端字段名锁死）：
//   {
//     base:           { hp, attack, defense, 'special-attack', 'special-defense', speed }, // 物种基础
//     equipBonus:     { hp, attack, defense, 'special-attack', 'special-defense', speed }, // 9 槽位累加
//     setBonus:       { hp, attack, defense, 'special-attack', 'special-defense', speed }, // 套装 3/6/9 触发（平加 + allPct 已展开按 base 算）
//     starBonus:      number,                                                              // 标量：stars * 10，每维同值
//     evolBonus:      number,                                                              // 标量：v1.4.4 暂定 0（baseStats 已含进化）
//     final:          { hp, attack, defense, 'special-attack', 'special-defense', speed }, // base + 各 bonus 之和（按维聚合）
//     totalBonus:     { hp, attack, defense, 'special-attack', 'special-defense', speed }, // final[k] - base[k]，前端判 boosted 用
//     totalBonusSum:  number,                                                              // 六维 totalBonus 之和（前端 "总和" pill 显示用）
//     setBonusActive: [{ setId, tier, description }],                                      // 套装触发档（前端 tooltip 用）
//   }
//
// 调用方：server/routes/equipment.mjs GET /api/equipment/pet/:petId 末尾返回。
// 不影响 effectiveStats（短名 schema）的现有 callers — 这是一个并行接口而非替换。
const STAT_LONG_KEYS = Object.freeze(['hp', 'attack', 'defense', 'special-attack', 'special-defense', 'speed']);
const STAT_SHORT_TO_LONG = Object.freeze({
  hp:    'hp',
  atk:   'attack',
  def:   'defense',
  spAtk: 'special-attack',
  spDef: 'special-defense',
  spd:   'speed',
});

function emptyStatBlock() {
  return { hp: 0, attack: 0, defense: 0, 'special-attack': 0, 'special-defense': 0, speed: 0 };
}

function pokemonBaseStats(meta = {}) {
  const s = meta?.stats || {};
  return {
    hp:                Number(s.hp || 0),
    attack:            Number(s.attack || 0),
    defense:           Number(s.defense || 0),
    'special-attack':  Number(s['special-attack'] || 0),
    'special-defense': Number(s['special-defense'] || 0),
    speed:             Number(s.speed || 0),
  };
}

// v1.4.4 陆衡（NG P0）：六维加成 breakdown — 路由层返回给前端 stat-pill 用
// @param pet   {object}  user.pokemon[i]（含 stars / equipment 9 槽）
// @param owner {object}  user 对象（提供 equipmentInventory 用于 id→item 展开）
// @param meta  {object}  pokemonById.get(pet.pokemonId)（含 baseStats），可空
// @returns 见上面字段契约
export function getEffectiveStatsWithBreakdown(pet = {}, owner = {}, meta = null) {
  const base = pokemonBaseStats(meta || {});

  // 把 pet.equipment 9 槽位从 id 展开为带 baseStats 的 item 对象（effectiveStats 要求这种形态）
  // pet.equipment 在 routes/equipment.mjs ensurePetEquipment 后是 { helmet: id|null, ... }
  // owner.equipmentInventory 提供 id → 完整 item 的查找
  const inv = Array.isArray(owner?.equipmentInventory) ? owner.equipmentInventory : [];
  const byId = new Map(inv.map(i => [i.id, i]));
  const inflatedEquipment = {};
  for (const slot of EQUIPMENT_SLOTS) {
    const ref = pet?.equipment?.[slot];
    if (!ref) { inflatedEquipment[slot] = null; continue; }
    // 兼容两种形态：纯 id 字符串 / 已展开的 item 对象（路由层有时直接传 expandPetSlots 后的）
    if (typeof ref === 'object' && ref.baseStats) { inflatedEquipment[slot] = ref; continue; }
    const item = byId.get(String(ref));
    inflatedEquipment[slot] = item || null;
  }

  // 借用现有 effectiveStats 算 stars*10 + equipBonus + setBonus（短名 schema）
  // 给 effectiveStats 一个临时实体：types/baseStats 走 meta 走 getEntityStats 路径
  const tempEntity = { stars: Number(pet?.stars || 0), equipment: inflatedEquipment, baseStats: { hp: base.hp, attack: base.attack, defense: base.defense, specialAttack: base['special-attack'], specialDefense: base['special-defense'], speed: base.speed } };
  const eff = effectiveStats(tempEntity);
  // eff 现在是短名 schema：{ hp, atk, def, spAtk, spDef, spd, starBonus, equipmentBonus(总和), setBonus(总和), setBonusActive }

  // ---- 单独算 equipBonus 分项（每维分别累加 9 槽 baseStats）----
  // v1.4.15 PM/陆衡（NG P0 第 20 坑第 N 次复发）：
  // 真因 — equipment 来源多元化后 baseStats schema 不统一：
  //   - 老 admin 装备模板：短名（atk/def/spAtk/spDef/spd）
  //   - 星辉商城 set.json：长名 camelCase（attack/defense/specialAttack/specialDefense/speed）
  //   - dex 输出契约：长名 kebab（special-attack/special-defense）
  // 老 code 只读短名 → 商城套装永远 0 加成 → NG 反馈"穿卸都不变"
  // 修：3 形态同时尝试 b[short] || b[longCamel] || b[longKebab]，equipBonus key 仍为 kebab 输出
  const STAT_TRIPLE = [
    { short: 'hp',    longCamel: 'hp',              longKebab: 'hp' },
    { short: 'atk',   longCamel: 'attack',          longKebab: 'attack' },
    { short: 'def',   longCamel: 'defense',         longKebab: 'defense' },
    { short: 'spAtk', longCamel: 'specialAttack',   longKebab: 'special-attack' },
    { short: 'spDef', longCamel: 'specialDefense',  longKebab: 'special-defense' },
    { short: 'spd',   longCamel: 'speed',           longKebab: 'speed' },
  ];
  const equipBonus = emptyStatBlock();
  for (const slot of EQUIPMENT_SLOTS) {
    const item = inflatedEquipment[slot];
    if (!item || !item.baseStats) continue;
    const b = item.baseStats || {};
    for (const { short, longCamel, longKebab } of STAT_TRIPLE) {
      const v = Number(b[short] || b[longCamel] || b[longKebab] || 0);
      if (v) equipBonus[longKebab] += v;
    }
  }

  // ---- 单独算 setBonus 分项（套装平加 + allPct 按 base 展开）----
  const setBonus = emptyStatBlock();
  const setCounts = {};
  for (const slot of EQUIPMENT_SLOTS) {
    const item = inflatedEquipment[slot];
    if (!item || !item.setId) continue;
    setCounts[item.setId] = (setCounts[item.setId] || 0) + 1;
  }
  const setBonusActive = [];
  for (const [setId, count] of Object.entries(setCounts)) {
    const table = SET_BONUS_TABLE[setId];
    if (!table) continue;
    let tier = 0;
    if (count >= 9 && table[9]) tier = 9;
    else if (count >= 6 && table[6]) tier = 6;
    else if (count >= 3 && table[3]) tier = 3;
    if (!tier) continue;
    const bonus = table[tier];
    setBonusActive.push({ setId, tier, description: bonus.description });
    // v1.4.15 PM/陆衡（NG P0 第 20 坑同根因）：setBonus 平加同样 3 形态兼容
    // 防 star-shop-sets.json 的 setBonus 用长名 camelCase 时（如 {hp:10, attack:5}）累加失败
    for (const { short, longCamel, longKebab } of STAT_TRIPLE) {
      const v = Number(bonus[short] || bonus[longCamel] || bonus[longKebab] || 0);
      if (v) setBonus[longKebab] += v;
    }
    // 百分比 — 按 base 长名算
    const pct = Number(bonus.allPct || 0);
    if (pct > 0) {
      for (const k of STAT_LONG_KEYS) {
        setBonus[k] += Math.round(Number(base[k] || 0) * pct);
      }
    }
  }

  // ---- starBonus（标量） + evolBonus（标量）----
  const stars = Math.max(0, Math.min(6, Number(pet?.stars || 0)));
  const starBonus = stars * 10;
  const evolBonus = 0; // 进化已内嵌于 baseStats，不重复叠加（与 estimatePokemonBattlePower 战力公式的 +18 分离）

  // ---- final 与 totalBonus（按维聚合）----
  const final = emptyStatBlock();
  const totalBonus = emptyStatBlock();
  let totalBonusSum = 0;
  for (const k of STAT_LONG_KEYS) {
    const f = Number(base[k] || 0) + Number(equipBonus[k] || 0) + Number(setBonus[k] || 0) + starBonus + evolBonus;
    final[k] = f;
    const diff = f - Number(base[k] || 0);
    totalBonus[k] = diff;
    totalBonusSum += diff;
  }

  return { base, equipBonus, setBonus, starBonus, evolBonus, final, totalBonus, totalBonusSum, setBonusActive };
}
