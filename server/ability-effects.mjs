// server/ability-effects.mjs
// ─────────────────────────────────────────────────────────────────────────────
// 精灵特性 → 真实战斗效果（独立 hook 层）
//
// 背景（NG 2026-06-01 指令「开始做」）：
//   120 只原创精灵共 63 个不重复特性（server/data/creatures.json 的 abilities 字段，
//   格式 "名称：说明"，中文冒号）。本模块把这 63 个特性落成可被对战引擎调用的纯函数效果。
//
// ⚠️ 协作约束（重要，见 memory multi-dev-collaboration）：
//   对战核心 resolveWildBattle / resolveUserBattle 在 game-logic.mjs，归 PK 系统的人负责。
//   本模块**不改对战核心**，只提供「特性效果」的纯数据 + 纯函数。PK 的人在战斗循环里
//   按下面 "接入点" 注释，每处加 1~2 行调用即可生效，互不冲突、可单测、随时可回退。
//
// 设计原则：
//   1. 纯函数、无副作用、无 import 依赖（除本文件常量），便于单测与并发协作。
//   2. 特性效果与「当前 6 回合纯血量引擎」的实际可实现度对齐：
//      - ✅ 现在就能生效：出招增伤 / 受击减伤 / 残血爆发 / 濒死保命 / 每回合回血。
//        （这些直接乘到 pDamage / 加到 HP，零引擎改造。）
//      - 🔶 需要引擎扩展才能完全生效：异常状态(灼烧/中毒/麻痹)、命中/闪避、先制、反伤。
//        本模块仍给出规格(spec)与折算近似(approxAsDamage)，PK 的人扩展引擎时可直接取用；
//        在简单引擎下这些按「等效伤害微调」近似，不破坏平衡。
// ─────────────────────────────────────────────────────────────────────────────

// 取冒号前的名称做 key（creatures.json 里是 "名称：说明"）
export function abilityKey(raw) {
  return String(raw || '').split(/[:：]/)[0].trim();
}

// 从精灵物种(creatures.json entry)取特性名数组。特性挂在物种上，不在用户实例上。
export function petAbilityNames(species = {}) {
  const list = Array.isArray(species?.abilities) ? species.abilities : [];
  return list.map(abilityKey).filter(Boolean);
}

// ── 效果机制枚举 ────────────────────────────────────────────────────────────
export const ABILITY_KIND = {
  REDUCE: 'reduce',            // 受击减伤
  AMP: 'amp',                  // 出招增伤
  STAT_START: 'stat-start',    // 开场改自身六维
  DEBUFF_FOE: 'debuff-foe',    // 开场/命中后削弱对手
  LOWHP_BURST: 'lowhp-burst',  // 残血触发增益
  SURVIVE: 'survive',          // 濒死保命（每场限次）
  HEAL: 'heal',                // 回血
  ACC_EVA: 'acc-eva',          // 命中/闪避（需引擎扩展）
  STATUS: 'status',            // 附加异常（需引擎扩展）
  RECOIL: 'recoil',            // 反伤（需引擎扩展）
  SPECIAL: 'special',          // 特殊（蓄力/层叠/必中）
};

// ── 63 特性效果表 ───────────────────────────────────────────────────────────
// 字段说明：
//   kind          机制类别
//   desc          一句话效果（与 creatures.json 文案对齐）
//   reduceMult    受击伤害乘数（<1 减伤）；physOnly=仅物理；typeOnly=仅某属性来袭
//   ampMult       出招伤害乘数（>1 增伤）；moveType=仅该属性招式
//   lowHp         {threshold, ampMult}=血量比例≤threshold 时出招×ampMult
//   survive       {chance, mode:'one-hp'|'heal', healFrac, oncePerBattle}
//   turnHealFrac  每回合回自身最大 HP 的比例
//   firstHitReduce 每场首次受击额外乘数
//   needsEngine   true=当前简单引擎无法完整实现，用 approx 近似
//   approx        简单引擎下的等效近似（增/减伤微调），保证不破坏平衡
export const ABILITY_EFFECTS = {
  // ① 减伤类 ----------------------------------------------------------------
  '厚甲':       { kind: 'reduce', desc: '受到物理伤害-10%', reduceMult: 0.90, physOnly: true },
  '柔水卸力':   { kind: 'reduce', desc: '受到物理伤害-12%', reduceMult: 0.88, physOnly: true },
  '苍龙鳞甲':   { kind: 'reduce', desc: '受到所有伤害-12%', reduceMult: 0.88 },
  '精钢装甲':   { kind: 'reduce', desc: '受到所有伤害-15%', reduceMult: 0.85 },
  '磐岩之躯':   { kind: 'reduce', desc: '受到物理伤害-18%但速度降低', reduceMult: 0.82, physOnly: true, speedDown: 0.10 },
  '霜结甲胄':   { kind: 'reduce', desc: '受物理-12%，有概率冻结接触者', reduceMult: 0.88, physOnly: true, contactStatus: 'freeze', statusChance: 0.20, needsEngine: true },
  '热浪护体':   { kind: 'reduce', desc: '受到水属性伤害-15%', reduceMult: 0.85, typeOnly: 'water' },
  '孢子护盾':   { kind: 'reduce', desc: '每场首次受击-20%', firstHitReduce: 0.80 },
  '神性领域':   { kind: 'reduce', desc: '全队受伤-8%，自身免疫异常', reduceMult: 0.92, immuneStatus: true },
  '星辉庇护':   { kind: 'reduce', desc: '龙属性来袭减半，每回合回血', reduceMult: 1, typeOnly: 'dragon', typeMult: 0.50, turnHealFrac: 1 / 16 },

  // ② 属性加成（开场/条件改六维）----------------------------------------------
  '六合调和':   { kind: 'stat-start', desc: '全六维+6%', statMult: 1.06 },
  '坚韧体魄':   { kind: 'stat-start', desc: 'HP上限+10%', hpMaxMult: 1.10 },
  '春机勃发':   { kind: 'stat-start', desc: '满血时攻/特攻+10%', fullHpAmp: 1.10 },
  '全力以赴':   { kind: 'stat-start', desc: '满血时威力+10%', fullHpAmp: 1.10 },
  '随机应变':   { kind: 'stat-start', desc: '开场随机一项+15%', randomStatMult: 1.15 },
  '万象归一':   { kind: 'stat-start', desc: '每回合随机+12%可叠加', perTurnAmp: 1.12, stackable: true },
  '预知先机':   { kind: 'stat-start', desc: '首回合速度+20%', firstTurnSpeed: 1.20, needsEngine: true },
  // ── 十二生肖灵兽（427-438 传说，NG 2026-06-03）：常驻六维加成，由 effectiveStats 落实，野战/战力/排行全生效 ──
  '生肖祝福':   { kind: 'stat-start', desc: '全六维+15%', statMult: 1.15 },
  '灵兽直觉':   { kind: 'stat-start', desc: '战斗开始时速度提升（实现为常驻速度+12%，先手更快）', speedMult: 1.12 },

  // ③ 登场降对手 -------------------------------------------------------------
  '龙威慑场':   { kind: 'debuff-foe', desc: '对手攻/特攻-8%', foeAmpMult: 0.92, atStart: true },
  '寒气扩散':   { kind: 'debuff-foe', desc: '对手速度-5%', foeSpeedMult: 0.95, atStart: true, needsEngine: true },
  '王者气场':   { kind: 'debuff-foe', desc: '对手首回合命中-12%', foeFirstTurnAcc: 0.88, atStart: true, needsEngine: true },
  '魅惑光环':   { kind: 'debuff-foe', desc: '概率降低对手攻击', foeAmpMult: 0.90, chance: 0.30, atStart: true },
  '猛志凌厉':   { kind: 'debuff-foe', desc: '击倒对手后攻击+15%', onKoSelfAmp: 1.15, needsEngine: true },

  // ④ 残血爆发 --------------------------------------------------------------
  '逆境爆发':   { kind: 'lowhp-burst', desc: 'HP<1/4 攻/特攻/速+25%', lowHp: { threshold: 0.25, ampMult: 1.25 } },
  '逆鳞之怒':   { kind: 'lowhp-burst', desc: 'HP<1/3 攻/特攻+30%', lowHp: { threshold: 1 / 3, ampMult: 1.30 } },
  '怒涛奔腾':   { kind: 'lowhp-burst', desc: 'HP<1/3 水属性招式+30%', lowHp: { threshold: 1 / 3, ampMult: 1.30, moveType: 'water' } },
  '心灵回廊':   { kind: 'lowhp-burst', desc: 'HP<1/2 特攻+20%', lowHp: { threshold: 0.50, ampMult: 1.20 } },
  '烈焰疾驰':   { kind: 'lowhp-burst', desc: 'HP<1/2 速度+20%', lowHp: { threshold: 0.50, ampMult: 1.20, speedOnly: true }, needsEngine: true },
  '羽翼轻盈':   { kind: 'lowhp-burst', desc: 'HP<1/2 速度+25%', lowHp: { threshold: 0.50, ampMult: 1.25, speedOnly: true }, needsEngine: true },
  '暗影潜行':   { kind: 'lowhp-burst', desc: 'HP<1/2 闪避+20%', lowHp: { threshold: 0.50, evasion: 0.20 }, needsEngine: true, approx: { reduceMult: 0.88 } },

  // ⑤ 濒死保命（每场限次）----------------------------------------------------
  '不屈意志':   { kind: 'survive', desc: '濒死25%几率留1血', survive: { chance: 0.25, mode: 'one-hp', oncePerBattle: false } },
  '岩屑护盾':   { kind: 'survive', desc: '每场首次濒死留1血', survive: { chance: 1, mode: 'one-hp', oncePerBattle: true } },
  '天命所归':   { kind: 'survive', desc: '每场首次濒死回1/3', survive: { chance: 1, mode: 'heal', healFrac: 1 / 3, oncePerBattle: true } },
  '蜕变新生':   { kind: 'survive', desc: 'HP<1/3 回1/4每场一次', survive: { chance: 1, mode: 'heal', healFrac: 0.25, threshold: 1 / 3, oncePerBattle: true } },

  // ⑥ 回血类 ---------------------------------------------------------------
  '潮汐回流':   { kind: 'heal', desc: '每隔回合回血(雨天翻倍)', turnHealFrac: 1 / 12, everyOtherTurn: true },
  '光合脉络':   { kind: 'heal', desc: '每回合回复已损失HP的1/16', turnHealFracLost: 1 / 16 },
  '噬影回血':   { kind: 'heal', desc: '击倒对手回1/4', onKoHealFrac: 0.25, needsEngine: true },
  '极地之躯':   { kind: 'heal', desc: '每回合回血+免疫冰冻', turnHealFrac: 1 / 16, immuneStatus: 'freeze' },

  // ⑦ 命中/闪避（多数需引擎扩展，简单引擎用 approx 近似）------------------------
  '迅捷反应':   { kind: 'acc-eva', desc: '速度高于对手时闪避+12%', evasionIfFaster: 0.12, needsEngine: true, approx: { reduceMult: 0.93 } },
  '复眼锁定':   { kind: 'acc-eva', desc: '命中+15%', accuracy: 0.15, needsEngine: true, approx: { ampMult: 1.05 } },
  '高空视野':   { kind: 'acc-eva', desc: '命中+10%', accuracy: 0.10, needsEngine: true, approx: { ampMult: 1.03 } },
  '气流托举':   { kind: 'acc-eva', desc: '每场首次受击30%几率完全闪避', firstHitFullEvade: 0.30, needsEngine: true, approx: { firstHitReduce: 0.85 } },
  '虚影穿梭':   { kind: 'acc-eva', desc: '闪避+15%且无视部分防御', evasion: 0.15, ignoreDef: 0.10, needsEngine: true, approx: { reduceMult: 0.90, ampMult: 1.05 } },
  '沙尘护身':   { kind: 'acc-eva', desc: '扬沙天气闪避+15%', evasion: 0.15, weather: 'sandstorm', needsEngine: true, approx: { reduceMult: 0.95 } },
  '疾风步':     { kind: 'acc-eva', desc: '速度高则先制', priorityIfFaster: true, needsEngine: true },

  // ⑧ 增伤/穿透 -------------------------------------------------------------
  '蛮力贯穿':   { kind: 'amp', desc: '物理招式+12%', ampMult: 1.12, physOnly: true },
  '元能涌动':   { kind: 'amp', desc: '特攻招式+12%', ampMult: 1.12, specOnly: true },
  '电涌穿透':   { kind: 'amp', desc: '无视对手10%防御', ignoreDef: 0.10, approx: { ampMult: 1.08 } },

  // ⑧ 命中后概率减益（需引擎扩展，approx 折成微量增伤代表压制力）------------------
  '夺魄之瞳':   { kind: 'debuff-foe', desc: '命中后概率降对手攻击', onHitFoeAmp: 0.92, chance: 0.30, needsEngine: true, approx: { ampMult: 1.04 } },
  '虫群骚扰':   { kind: 'debuff-foe', desc: '命中后概率降对手命中', onHitFoeAcc: 0.90, chance: 0.30, needsEngine: true, approx: { reduceMult: 0.96 } },
  '震地之力':   { kind: 'debuff-foe', desc: '命中后概率降对手防御', onHitFoeDef: 0.90, chance: 0.30, needsEngine: true, approx: { ampMult: 1.04 } },
  '精神共鸣':   { kind: 'debuff-foe', desc: '命中后概率降对手特防', onHitFoeSpDef: 0.90, chance: 0.30, needsEngine: true, approx: { ampMult: 1.04 } },
  '水幕折光':   { kind: 'debuff-foe', desc: '受特攻时降对手特攻', onHitBySpecFoeAmp: 0.90, needsEngine: true, approx: { reduceMult: 0.96 } },
  '藤蔓缠绕':   { kind: 'debuff-foe', desc: '被物理命中后降对手速度', onHitByPhysFoeSpeed: 0.90, needsEngine: true },

  // ⑧ 状态附加（需异常系统，approx 折成持续伤害近似）---------------------------
  '炽芯燃烧':   { kind: 'status', desc: '命中附加灼烧', status: 'burn', chance: 0.30, needsEngine: true, approx: { ampMult: 1.05 } },
  '毒雾渗透':   { kind: 'status', desc: '命中附加中毒', status: 'poison', chance: 0.30, needsEngine: true, approx: { ampMult: 1.05 } },
  '感电反击':   { kind: 'status', desc: '被接触时麻痹对手', status: 'paralyze', onContact: true, chance: 0.30, needsEngine: true },

  // ⑧ 反伤（需引擎扩展）------------------------------------------------------
  '余烬反扑':   { kind: 'recoil', desc: '受击20%反弹火星伤害', recoilFrac: 0.20, needsEngine: true },
  '碎冰反震':   { kind: 'recoil', desc: '受击20%碎冰反震', recoilFrac: 0.20, needsEngine: true },
  '风化反弹':   { kind: 'recoil', desc: '被接触反弹1/8伤害', recoilFrac: 1 / 8, onContact: true, needsEngine: true },

  // ⑧ 特殊 -----------------------------------------------------------------
  '甲壳硬化':   { kind: 'special', desc: '每受击防御+5%最多3层', stackReducePerHit: 0.05, maxStacks: 3 },
  '坚壳蓄力':   { kind: 'special', desc: '2回合未受伤下次招式+30%', chargeAfterSafeTurns: 2, chargeAmp: 1.30, needsEngine: true },
  '静雷蓄能':   { kind: 'special', desc: '第3回合招式必中', guaranteedHitTurn: 3, needsEngine: true },
  '净化之光':   { kind: 'special', desc: '免疫所有异常状态', immuneStatus: true },
};

// ─────────────────────────────────────────────────────────────────────────────
// 纯函数 hook —— PK 的人在 game-logic.mjs 战斗循环里调用，每处 1~2 行
// ─────────────────────────────────────────────────────────────────────────────

// 把一只精灵的所有特性预解析成「战斗档案」，循环开始前算一次缓存。
//   abilities: 特性名数组（用 petAbilityNames(species) 得到）
export function buildAbilityProfile(abilities = []) {
  const effs = abilities.map(n => ({ name: n, e: ABILITY_EFFECTS[n] })).filter(x => x.e);
  return {
    abilities,
    effects: effs,
    has(name) { return effs.some(x => x.name === name); },
  };
}

// 开场：返回自身六维乘数 / HP上限乘数 / 给对手的增伤乘数（对手开场被削）。
//   接入点：resolveWildBattle 计算 playerMaxHp / playerAttack 之前。
export function abilityStartMods(profile, { rng = Math.random } = {}) {
  let statMult = 1, hpMaxMult = 1, foeAmpMult = 1;
  for (const { e } of (profile?.effects || [])) {
    if (e.kind !== 'stat-start' && e.kind !== 'debuff-foe') continue;
    if (e.statMult) statMult *= e.statMult;
    if (e.hpMaxMult) hpMaxMult *= e.hpMaxMult;
    if (e.randomStatMult) statMult *= (1 + (e.randomStatMult - 1) / 6); // 随机1项≈六维均摊
    if (e.atStart && e.foeAmpMult) {
      if (!e.chance || rng() < e.chance) foeAmpMult *= e.foeAmpMult;
    }
  }
  return { statMult, hpMaxMult, foeAmpMult };
}

// 常驻六维加成（无 rng / 无对手交互）：聚合 stat-start 里 statMult / hpMaxMult / speedMult。
//   用于 effectiveStats（战力 / 野战 / 排行通用的"始终生效"层）。条件类（满血/残血/随机/先手需引擎）不在此。
//   生肖祝福(全六维×1.15) / 灵兽直觉(速度×1.12) / 六合调和(×1.06) / 坚韧体魄(HP×1.10) 等常驻特性在此落地。
//   接入点：game-logic.effectiveStats 算完 base+星级+装备+套装后，乘上本结果。
export function abilityPassiveStatMods(speciesOrNames) {
  const names = Array.isArray(speciesOrNames) ? speciesOrNames.map(abilityKey) : petAbilityNames(speciesOrNames);
  let statMult = 1, hpMaxMult = 1, speedMult = 1;
  for (const n of names) {
    const e = ABILITY_EFFECTS[n];
    if (!e || e.kind !== 'stat-start') continue;
    if (e.statMult) statMult *= e.statMult;
    if (e.hpMaxMult) hpMaxMult *= e.hpMaxMult;
    if (e.speedMult) speedMult *= e.speedMult;
  }
  return { statMult, hpMaxMult, speedMult };
}

// 出招：返回攻击方本次伤害乘数（增伤 + 残血爆发 + 满血加成 + 近似项）。
//   接入点：算出 pDamage 后，pDamage = round(pDamage * abilityOutgoingMult(...))
//   参数：moveType 招式属性；isPhysical 物理招；selfHpRatio 攻击方当前血量比；
//         atFullHp 是否满血。
export function abilityOutgoingMult(profile, { moveType = 'normal', isPhysical = true, selfHpRatio = 1, atFullHp = false } = {}) {
  let mult = 1;
  for (const { e } of (profile?.effects || [])) {
    // 直接增伤
    if (e.kind === 'amp' && e.ampMult) {
      if (e.physOnly && !isPhysical) continue;
      if (e.specOnly && isPhysical) continue;
      mult *= e.ampMult;
    }
    // 残血爆发
    if (e.kind === 'lowhp-burst' && e.lowHp && !e.lowHp.speedOnly) {
      if (selfHpRatio <= e.lowHp.threshold) {
        if (e.lowHp.moveType && e.lowHp.moveType !== moveType) continue;
        if (e.lowHp.ampMult) mult *= e.lowHp.ampMult;
      }
    }
    // 满血加成
    if (e.kind === 'stat-start' && e.fullHpAmp && atFullHp) mult *= e.fullHpAmp;
    // 需引擎扩展项的简单引擎近似（增伤侧）
    if (e.needsEngine && e.approx?.ampMult) mult *= e.approx.ampMult;
  }
  return mult;
}

// 受击：返回防御方本次承伤乘数（减伤 + 首击减伤 + 近似项）。
//   接入点：算出 wDamage(对玩家) 后，wDamage = round(wDamage * abilityIncomingMult(...))
//   参数：moveType 来袭属性；isPhysical；firstHit 是否本场对该精灵的首次命中。
export function abilityIncomingMult(profile, { moveType = 'normal', isPhysical = true, firstHit = false } = {}) {
  let mult = 1;
  for (const { e } of (profile?.effects || [])) {
    if (e.kind === 'reduce') {
      if (e.typeOnly) {
        if (e.typeOnly === moveType) mult *= (e.typeMult ?? e.reduceMult ?? 1);
        continue;
      }
      if (e.physOnly && !isPhysical) { /* 物理专属减伤对特攻无效 */ }
      else if (e.reduceMult && e.reduceMult !== 1) mult *= e.reduceMult;
      if (firstHit && e.firstHitReduce) mult *= e.firstHitReduce;
    }
    // 孢子护盾这类只有 firstHitReduce
    if (e.firstHitReduce && e.kind !== 'reduce' && firstHit) mult *= e.firstHitReduce;
    // 近似减伤项
    if (e.needsEngine && e.approx?.reduceMult) mult *= e.approx.reduceMult;
    if (e.needsEngine && e.approx?.firstHitReduce && firstHit) mult *= e.approx.firstHitReduce;
  }
  return mult;
}

// 每回合结束：返回该精灵本回合应回复的 HP 绝对值（向下取整）。
//   接入点：每回合末，hp = min(maxHp, hp + abilityTurnHeal(...))
//   参数：maxHp 最大血；curHp 当前血；turnIndex 第几回合(1起)。
export function abilityTurnHeal(profile, { maxHp = 0, curHp = 0, turnIndex = 1 } = {}) {
  if (curHp <= 0 || curHp >= maxHp) return 0;
  let heal = 0;
  for (const { e } of (profile?.effects || [])) {
    if (e.turnHealFrac) {
      if (e.everyOtherTurn && turnIndex % 2 === 1) continue; // 每隔回合
      heal += maxHp * e.turnHealFrac;
    }
    if (e.turnHealFracLost) heal += (maxHp - curHp) * e.turnHealFracLost;
  }
  return Math.floor(heal);
}

// 濒死保命：当一次伤害会致死时调用，返回 {survive, newHp} 或 null（不触发）。
//   接入点：hp -= dmg 之后，若 hp<=0：
//     const s = abilityFatalGuard(profile, {maxHp, usedFlags, rng}); if(s){ hp = s.newHp; }
//   usedFlags：调用方维护的 Set，用于「每场限次」去重（传该精灵的 used set）。
export function abilityFatalGuard(profile, { maxHp = 0, curHpBefore = 0, usedFlags = new Set(), rng = Math.random } = {}) {
  for (const { name, e } of (profile?.effects || [])) {
    if (e.kind !== 'survive' || !e.survive) continue;
    const s = e.survive;
    if (s.threshold && (curHpBefore / Math.max(1, maxHp)) > s.threshold) continue; // 蜕变新生需先到阈值
    if (s.oncePerBattle && usedFlags.has(name)) continue;
    if (s.chance < 1 && rng() >= s.chance) continue;
    if (s.oncePerBattle) usedFlags.add(name);
    if (s.mode === 'one-hp') return { survive: true, newHp: 1, by: name };
    if (s.mode === 'heal') return { survive: true, newHp: Math.max(1, Math.floor(maxHp * (s.healFrac || 0.25))), by: name };
  }
  return null;
}

// 工具：判断某特性是否需要引擎扩展才能完整生效（用于文档/调试）。
export function abilitiesNeedingEngine(abilities = []) {
  return abilities.filter(n => ABILITY_EFFECTS[n]?.needsEngine).map(n => ({ name: n, desc: ABILITY_EFFECTS[n].desc }));
}

export default {
  ABILITY_EFFECTS, ABILITY_KIND, abilityKey, petAbilityNames,
  buildAbilityProfile, abilityStartMods, abilityOutgoingMult,
  abilityIncomingMult, abilityTurnHeal, abilityFatalGuard, abilitiesNeedingEngine,
};
