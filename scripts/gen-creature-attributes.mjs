// gen-creature-attributes.mjs
// 一次性脚本：为 server/data/creatures.json 的每只精灵按综合属性生成
//   height(身高,米) / weight(体重,千克) / abilities(特性,字符串数组 "名称：说明")
// 规则全部原创，禁止任天堂/宝可梦原版特性名。
// 保留所有原有字段，原子写回（tmp + rename）。
//
// 运行: node scripts/gen-creature-attributes.mjs
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_PATH = join(__dirname, '..', 'server', 'data', 'creatures.json');

const raw = readFileSync(DATA_PATH, 'utf8');
const data = JSON.parse(raw);

// ---------------------------------------------------------------------------
// 1. height 身高公式（米）
//    体型 ≈ f(hp, defense, totalStats)。高 HP/防御 → 更大只；总和影响整体规模。
//    基础 0.3 + 加权映射；speed 高(敏捷)的精灵略微缩小。范围钳到 0.2~5.0。
// ---------------------------------------------------------------------------
function calcHeight(s) {
  const total = s.hp + s.attack + s.defense + s.specialAttack + s.specialDefense + s.speed;
  // 体型分：HP 与 防御 为主，总和为辅，速度为负向（越快越小巧）
  const bulk = s.hp * 0.9 + s.defense * 0.7 + total * 0.18 - s.speed * 0.35;
  // bulk 经验范围约 40~260，映射到 0.3~5.0
  let h = 0.3 + ((bulk - 40) / (260 - 40)) * (5.0 - 0.3);
  if (h < 0.2) h = 0.2;
  if (h > 5.0) h = 5.0;
  return Math.round(h * 10) / 10;
}

// ---------------------------------------------------------------------------
// 2. weight 体重公式（千克）
//    weight ≈ f(height, hp, defense) * 类型密度系数。
//    岩石/钢/地面 更重；飞行/虫/妖精/幽灵 更轻。范围 0.5~300。
// ---------------------------------------------------------------------------
const DENSITY = {
  rock: 1.9, steel: 2.1, ground: 1.6, dragon: 1.45, water: 1.2,
  fire: 1.0, normal: 1.05, electric: 0.95, ice: 1.15, grass: 0.9,
  psychic: 0.85, dark: 0.95, poison: 1.0, fighting: 1.25, fairy: 0.7,
  bug: 0.55, flying: 0.6, ghost: 0.5,
};
function calcWeight(height, s, types) {
  // 密度系数取所有类型平均
  let dsum = 0;
  for (const t of types) dsum += (DENSITY[t] ?? 1.0);
  const density = dsum / types.length;
  // 基础质量 ~ height^2.6（近似立方但偏瘦）× 物理厚度(hp+defense) × 密度
  const stoutness = (s.hp + s.defense) / 130; // 约 0.4~1.6
  let w = Math.pow(height, 2.6) * 7 * stoutness * density;
  if (w < 0.5) w = 0.5;
  if (w > 300) w = 300;
  return Math.round(w * 10) / 10;
}

// ---------------------------------------------------------------------------
// 3. abilities 特性池（全原创，名称：说明）
//    每个 type 备 3-4 个候选。再按 倾向(攻/防/速/特攻/均衡) 挑专属增益。
// ---------------------------------------------------------------------------
const TYPE_ABILITIES = {
  grass: [
    '光合脉络：在我方回合开始时，按已损失生命的 1/16 缓慢回复体力',
    '藤蔓缠绕：被近身物理攻击命中后，有 30% 概率降低对手速度',
    '孢子护盾：每场战斗首次受到攻击时，伤害减少 20%',
    '春机勃发：处于满血状态时，自身攻击与特攻提升 10%',
  ],
  fire: [
    '炽芯燃烧：自身攻击命中后，有 25% 概率附加灼烧，每回合扣除对手少量体力',
    '热浪护体：受到水属性攻击时，伤害降低 15% 而非加成',
    '余烬反扑：受到物理攻击时，有 20% 概率反弹火星灼伤对手',
    '烈焰疾驰：体力低于一半时，自身速度提升 20%',
  ],
  water: [
    '潮汐回流：每隔一回合自动回复少量体力，雨天回复翻倍',
    '柔水卸力：受到的物理伤害减少 12%',
    '怒涛奔腾：体力低于 1/3 时，水属性技能威力提升 30%',
    '水幕折光：受到特攻攻击时，有 20% 概率降低对手特攻',
  ],
  electric: [
    '静雷蓄能：每回合积累雷荷，第三回合释放时技能必定命中',
    '感电反击：被接触类技能命中时，有 30% 概率使对手陷入麻痹',
    '导体增速：登场时若我方先手，自身速度额外提升 15%',
    '电涌穿透：技能可无视对手 10% 的防御',
  ],
  ice: [
    '霜结甲胄：受到的物理伤害减少 12%，并有概率冻结接触者',
    '寒气扩散：登场时降低全场对手 5% 速度',
    '极地之躯：冰雪天气下回复体力并免疫冰冻',
    '碎冰反震：被攻击命中后，有 20% 概率以碎冰削减对手少量体力',
  ],
  rock: [
    '磐岩之躯：受到的物理伤害减少 18%，但速度略有下降',
    '风化反弹：被接触类技能命中时，反弹 1/8 的伤害',
    '坚壳蓄力：连续两回合未受伤害后，下次攻击威力提升 30%',
    '岩屑护盾：每场战斗首次濒死时，保留 1 点体力存活一次',
  ],
  ground: [
    '地脉感应：站立地面时每回合回复少量体力，免疫麻痹',
    '震地之力：自身物理技能有 20% 概率降低对手防御',
    '沙尘护身：扬沙环境下闪避率提升 15%',
  ],
  steel: [
    '精钢装甲：受到的所有伤害减少 15%',
    '磁极牵引：登场时降低对手 10% 速度',
    '金属反射：受到特攻攻击时，有 25% 概率反射 1/8 伤害',
    '不屈合金：体力高于一半时免疫异常状态',
  ],
  flying: [
    '疾风步：速度高于对手时，先制出手概率提升',
    '气流托举：每场战斗首次受到攻击时，有 30% 概率完全闪避',
    '高空视野：自身技能命中率提升 10%',
    '羽翼轻盈：体力低于一半时速度提升 25%',
  ],
  bug: [
    '甲壳硬化：每受到一次攻击，自身防御永久提升 5%（每场最多 3 层）',
    '复眼锁定：自身技能命中率提升 15%',
    '虫群骚扰：攻击命中后有 25% 概率降低对手命中率',
    '蜕变新生：体力低于 1/3 时一次性回复 1/4 体力（每场一次）',
  ],
  poison: [
    '毒雾渗透：攻击命中后有 30% 概率使对手中毒，每回合损失体力',
    '免疫毒素：自身免疫中毒，并将受到的毒伤转化为回复',
    '腐蚀之触：技能可无视对手 15% 的防御',
  ],
  fighting: [
    '猛志凌厉：每击倒一名对手，自身攻击提升 15%',
    '钢筋铁骨：受到的物理伤害减少 12%',
    '破势连击：攻击命中后有 20% 概率追加一次轻击',
  ],
  psychic: [
    '念力护罩：每场战斗首次受到特攻攻击时，伤害减少 30%',
    '预知先机：开场首回合速度提升 20%',
    '精神共鸣：自身特攻技能有 25% 概率降低对手特防',
    '心灵回廊：体力低于一半时，特攻提升 20%',
  ],
  dark: [
    '暗影潜行：体力低于一半时闪避率提升 20%',
    '暗算突袭：先手出招时技能威力提升 25%',
    '夺魄之瞳：攻击命中后有 25% 概率降低对手攻击',
    '噬影回血：击倒对手时回复 1/4 体力',
  ],
  ghost: [
    '幽冥之体：每场战斗首次受到物理攻击时完全无效',
    '怨念缠身：被击倒时，使击倒者下回合无法行动的概率为 30%',
    '虚影穿梭：闪避率提升 15%，并可无视部分防御',
  ],
  fairy: [
    '星辉庇护：每回合回复少量体力，对龙属性技能伤害减半',
    '魅惑光环：登场时有概率降低对手攻击',
    '净化之光：自身免疫异常状态',
    '梦幻反击：受到攻击时有 20% 概率反射 1/8 伤害',
  ],
  dragon: [
    '龙威慑场：登场时降低全场对手 8% 攻击与特攻',
    '逆鳞之怒：体力低于 1/3 时，攻击与特攻同时提升 30%',
    '苍龙鳞甲：受到的所有伤害减少 12%',
    '御风翔空：速度高于对手时技能优先出手',
  ],
  normal: [
    '坚韧体魄：体力上限提升 10%',
    '随机应变：每场战斗开始时随机提升一项能力 15%',
    '全力以赴：体力满时所有技能威力提升 10%',
    '不屈意志：濒死时有 25% 概率保留 1 点体力',
  ],
};

// 倾向专属增益（按主属性倾向附加，可作为第二条特性）
const TENDENCY_ABILITIES = {
  attack:        '蛮力贯穿：物理技能威力额外提升 12%',
  defense:       '厚甲：受到的物理伤害额外降低 10%',
  speed:         '迅捷反应：速度高于对手时闪避率提升 12%',
  specialAttack: '元能涌动：特攻技能威力额外提升 12%',
  balance:       '六合调和：所有六维能力在战斗中各提升 6%',
};

// 高稀有度专属强力特性（epic / legendary 追加一条独特特性）
const RARITY_SIGNATURE = {
  epic: [
    '王者气场：登场时压制全场对手，使其首回合命中率下降 12%',
    '逆境爆发：体力低于 1/4 时，攻击、特攻、速度全部提升 25%',
    '坚不可摧：每场战斗可抵挡一次致命伤害并保留 1 点体力',
  ],
  legendary: [
    '神性领域：在场时全队受到的伤害减少 8%，自身免疫一切异常状态',
    '天命所归：每场战斗首次濒死时完全回复 1/3 体力（仅一次）',
    '万象归一：每回合随机强化一项六维能力 12%，效果可叠加至战斗结束',
  ],
};

function tendency(s) {
  const map = {
    attack: s.attack,
    defense: (s.defense + s.specialDefense) / 2,
    speed: s.speed,
    specialAttack: s.specialAttack,
  };
  let best = 'attack', bestVal = -1;
  for (const k in map) { if (map[k] > bestVal) { bestVal = map[k]; best = k; } }
  // 判断是否均衡：最高与平均差距很小
  const vals = [s.attack, s.defense, s.specialAttack, s.specialDefense, s.speed];
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  const max = Math.max(...vals);
  if ((max - avg) / avg < 0.18) return 'balance';
  return best;
}

// 确定性挑选（按 id 取模，保证同属性精灵特性分散且可复现）
function pick(arr, seed) {
  return arr[seed % arr.length];
}

function genAbilities(c) {
  const s = c.baseStats;
  const types = c.types;
  const primary = types[0];
  const secondary = types[1] || null;
  const tend = tendency(s);
  const out = [];

  // 第一条：主属性特性（按 id 选）
  const primaryPool = TYPE_ABILITIES[primary] || TYPE_ABILITIES.normal;
  out.push(pick(primaryPool, c.id));

  // 第二条：高稀有度给签名特性；否则按 第二属性 / 倾向 给
  if (c.rarity === 'legendary') {
    out.push(pick(RARITY_SIGNATURE.legendary, c.id));
  } else if (c.rarity === 'epic') {
    out.push(pick(RARITY_SIGNATURE.epic, c.id));
  } else if (secondary && TYPE_ABILITIES[secondary]) {
    // 双属性：给第二属性一条（用不同偏移避免和第一条同池重名）
    const secPool = TYPE_ABILITIES[secondary];
    let cand = pick(secPool, c.id + 2);
    if (cand === out[0]) cand = pick(secPool, c.id + 3);
    out.push(cand);
  } else {
    // 单属性普通/罕见/稀有：按倾向给一条
    out.push(TENDENCY_ABILITIES[tend]);
  }

  // 去重保险
  return [...new Set(out)];
}

// ---------------------------------------------------------------------------
// 应用到 120 只
// ---------------------------------------------------------------------------
let count = 0;
for (const c of data.creatures) {
  const height = calcHeight(c.baseStats);
  const weight = calcWeight(height, c.baseStats, c.types);
  const abilities = genAbilities(c);
  c.height = height;
  c.weight = weight;
  c.abilities = abilities;
  count++;
}

// 原子写回：写 tmp 再 rename，2 空格缩进保持原风格
const out = JSON.stringify(data, null, 2) + '\n';
const tmp = DATA_PATH + '.tmp';
writeFileSync(tmp, out, 'utf8');
renameSync(tmp, DATA_PATH);

console.log(`done: ${count} creatures updated.`);
console.log('sample id1:', JSON.stringify({ height: data.creatures[0].height, weight: data.creatures[0].weight, abilities: data.creatures[0].abilities }, null, 1));
