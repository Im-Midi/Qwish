# 精灵特性接入对战引擎 — 集成指南（给 PK 系统负责人）

> v1.8 · NG 2026-06-01「开始做」· 作者：PM
> 特性效果已实现为**独立模块** `server/ability-effects.mjs`，**未改动对战核心**。
> 本文说明 PK 负责人如何在 `game-logic.mjs` 的战斗循环里用几行调用接入，互不冲突、可单测、可回退。

## 为什么独立成模块

对战核心 `resolveWildBattle` / `resolveUserBattle` 归 PK 系统负责（见多人协作铁律）。
为避免冲突，63 个特性的效果全部写成**纯函数**放在 `ability-effects.mjs`，不在战斗主循环里直接落码。
你只需在合适的「接入点」加 1~2 行调用即可让特性生效。

## 可用纯函数（全部无副作用，除 fatalGuard 写 usedFlags Set）

```js
import {
  petAbilityNames,      // (species) → ['厚甲','蛮力贯穿',...]  特性挂在物种(creatures.json)上
  buildAbilityProfile,  // (names) → profile  循环开始前算一次缓存
  abilityStartMods,     // (profile,{rng}) → {statMult, hpMaxMult, foeAmpMult}  开场六维/HP上限/削对手
  abilityOutgoingMult,  // (profile,{moveType,isPhysical,selfHpRatio,atFullHp}) → 出招伤害乘数
  abilityIncomingMult,  // (profile,{moveType,isPhysical,firstHit}) → 承伤乘数
  abilityTurnHeal,      // (profile,{maxHp,curHp,turnIndex}) → 本回合回血绝对值
  abilityFatalGuard,    // (profile,{maxHp,curHpBefore,usedFlags,rng}) → {survive,newHp,by} | null
} from './ability-effects.mjs';
```

## 接入点（以 resolveWildBattle 为例，对玩家侧；wild 侧同理可选接）

```js
// ① 循环开始前：预解析双方特性档案 + 开场修正
const playerProfile = buildAbilityProfile(petAbilityNames(petPokemon));
const start = abilityStartMods(playerProfile, { rng: random });
playerMaxHp = Math.round(playerMaxHp * start.hpMaxMult);   // 坚韧体魄 HP+10%
let playerHp = playerMaxHp;
const pAtkMult = start.statMult;                            // 六合调和等开场加成
const usedGuard = new Set();                               // 濒死保命「每场限次」去重

// ② 玩家出招算出 pDamage 后：
const atFullHp = playerHp >= playerMaxHp;
const outMult = abilityOutgoingMult(playerProfile, {
  moveType: playerMove.type, isPhysical: true, selfHpRatio: playerHp / playerMaxHp, atFullHp,
});
pDamage = Math.max(1, Math.round(pDamage * pAtkMult * outMult)); // 蛮力贯穿/残血爆发/满血加成

// ③ 玩家受击算出 wDamage 后（firstHit = 本场该精灵是否首次被命中）：
const inMult = abilityIncomingMult(playerProfile, {
  moveType: wildMove.type, isPhysical: true, firstHit: !playerWasHit,
});
wDamage = Math.max(1, Math.round(wDamage * inMult));        // 厚甲/孢子护盾等减伤
playerWasHit = true;
playerHp = Math.max(0, playerHp - wDamage);

// ④ 致死时濒死保命（hp<=0 后）：
if (playerHp <= 0) {
  const g = abilityFatalGuard(playerProfile, { maxHp: playerMaxHp, curHpBefore: hpBeforeHit, usedFlags: usedGuard, rng: random });
  if (g) playerHp = g.newHp;                                // 不屈意志/岩屑护盾/天命所归
}

// ⑤ 每回合末回血：
const heal = abilityTurnHeal(playerProfile, { maxHp: playerMaxHp, curHp: playerHp, turnIndex: i });
if (heal > 0) playerHp = Math.min(playerMaxHp, playerHp + heal); // 光合脉络/潮汐回流
```

## 当前能完整生效 vs 需引擎扩展

- **✅ 33 个特性现在就能完整生效**（增伤/减伤/残血爆发/濒死保命/回血）——上述接入点直接生效。
- **🔶 30 个特性需要引擎扩展**才能完整实现（异常状态灼烧/中毒/麻痹、命中/闪避、先制、反伤、蓄力层叠）。
  这些在 `ABILITY_EFFECTS` 里带 `needsEngine:true` + 完整 `spec`，并给了 `approx`（等效伤害微调）。
  在你扩展引擎（加状态系统/速度先制/反伤）之前，`abilityOutgoingMult`/`abilityIncomingMult` 已用 `approx` 做了**不破坏平衡的近似**，不会让这些精灵"特性完全没用"。
  用 `abilitiesNeedingEngine(names)` 可列出某只精灵哪些特性还在近似态。

## 平衡注意

- 所有乘数都是温和区间（0.82~1.30），叠加后仍可控；6 回合纯血量引擎下不会出现一击秒杀。
- `random`（rng）请复用战斗里那把种子化 rng，保持战斗可复现（game-logic.test.mjs 的确定性断言不被破坏）。
- 接入后请补一两条 deterministic 单测（固定 seed + 固定特性 → 固定结果）。

## 回退

只要不调用这些函数，对战行为与现在完全一致。模块是纯增量，删调用即回退。
