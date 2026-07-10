# ADR v1.5 — 战斗系统 pokemon ↔ creature 双轨切换与字段对齐

- 状态：Accepted
- 日期：2026-05-23
- 作者：陆衡（Tech Lead）
- 关联：`docs/ADR-v2-ip-and-v1.1-retention-2026-05-23.md`、`docs/CREATURES_V2_v1.md`
- 实施负责人：韩明（代码）/ 柯林（测试）

---

## 1. Context

v1.5 要让自研 IP `creature`（id=1~100，10 种 type，自有相克表）进入战斗系统，与历史 `pokemon` 并存一段时间，**不能让老存档（`user.pokemon[]`）一夜失效**。

**字段名冲突**（同义不同名，必须在战斗层抹平）：

| 含义 | pokemon | creature |
|---|---|---|
| 标识 | `pokemonId` | `creatureId` |
| 属性数值容器 | `stats {hp, atk, def, spAtk, spDef, spd}`（缩写） | `baseStats {hp, attack, defense, specialAttack, specialDefense, speed}`（驼峰全称） |
| 属性类型 | `types[]`（pokemon 类型表） | `types[]`（自研 10 类，相克表见 CREATURES_V2_v1.md） |
| 战力总和缓存 | `totalStats`（部分实例有） | 无（每次现算） |

`server/game-logic.mjs` 当前在 `statTotal`(L69)、`estimatePokemonBattlePower`(L124)、`buildPokemonMoveSet`(L188)、`resolveWildBattle`(L223)、`resolveUserBattle`(L298) 中**硬编码读 pokemon 字段**；`server/index.mjs` 在 `/api/wild/encounter`(L1131)、`/api/wild/catch`(L1185) 已落 v=2 分支，但 `/api/battle/wild-challenge`(L1248) **尚未切换**，是当前最直接的阻塞点。

前置 ADR 已定调："creature 与 pokemon 的 stats 公式必须强制对齐"——本 ADR 落地这一条。

---

## 2. Decision

**采纳方案 A：在 `game-logic.mjs` 内部引入实体适配层**，新增 `getEntityType / getEntityStats / getEntityTypes` 三个纯函数，统一对外暴露 `{hp, atk, def, spAtk, spDef, spd}` 缩写 schema。pokemon 走 `.stats` 直读、creature 走 `.baseStats` 翻译。所有战斗计算函数（statTotal / buildMoveSet / resolveWildBattle / resolveUserBattle）**只调适配层**，不再直接读字段。

### 三方案对比

| 维度 | 方案 A（适配层） | 方案 B（normalize 复制字段） | 方案 C（pokemon 退役） |
|---|---|---|---|
| 老存档兼容 | 完全兼容 | 完全兼容 | 破坏（pokemon 不能战） |
| 代码改动量 | 中（game-logic 集中改） | 小（normalize 加 5 行） | 大（移除战斗入口 + UI） |
| 数据冗余 | 无 | 有（baseStats 与 stats 双写） | 无 |
| 单一数据源 | 是（baseStats 为权威） | 否（双份易不一致） | 是 |
| 迁移到 v3 | 平滑（再加分支） | 越来越脏 | 已锁死 |
| 风险 | 字段翻译漏一项 → 战斗 NaN | 后续改 baseStats 忘同步 stats | 用户投诉老宠物作废 |
| 性能 | 每次战斗多 1 层函数调用（可忽略） | 0 | 0 |

**推荐 A 的核心理由**：兼容 + 单一数据源 + 未来扩展性，三项全占。方案 B 的"零改代码"是假象——下个版本若改 baseStats 公式，双写必出 bug。方案 C 政治不正确，老玩家会跑。

---

## 3. Consequences

### Positive
- 跨阵营 PK（pokemon vs creature）在同一份 stats schema 下计算，公式天然对齐。
- 老存档 `user.pokemon[]` 进战斗零改动，向后兼容。
- v3 引入新实体（如 `monster`）只需在适配层加一个 `kind === 'monster'` 分支，战斗主流程不动。
- 测试边界清晰：适配层单测 + 战斗流程集成测，分离关注点。

### Negative
- 每次伤害计算多 1 层函数调用——对 30 回合内战斗可忽略，但热路径开发者要知道。
- 字段名翻译存在学习成本（`attack ↔ atk`、`specialAttack ↔ spAtk`），需在适配层文件顶部写一张映射表注释。
- 若适配层漏翻译某字段（如 `specialDefense`），下游会拿到 `undefined` 导致伤害公式出 `NaN`——必须有兜底 `?? 0` + 单测覆盖全 6 字段。

---

## 4. 实施清单（韩明 / Task #4）

### 4.1 新增适配层（建议放 `game-logic.mjs` 顶部，第 30 行附近）

```js
// 实体类型探测：creature 有 creatureId / baseStats，pokemon 有 pokemonId / stats
function getEntityType(entity) {
  if (!entity) return 'unknown';
  if (entity.creatureId != null || entity.baseStats) return 'creature';
  if (entity.pokemonId  != null || entity.stats)     return 'pokemon';
  return 'unknown';
}

// 统一 stats schema，对外只暴露缩写：{hp, atk, def, spAtk, spDef, spd}
function getEntityStats(entity) {
  const kind = getEntityType(entity);
  if (kind === 'creature') {
    const b = entity.baseStats || {};
    return {
      hp:    b.hp             ?? 0,
      atk:   b.attack         ?? 0,
      def:   b.defense        ?? 0,
      spAtk: b.specialAttack  ?? 0,
      spDef: b.specialDefense ?? 0,
      spd:   b.speed          ?? 0,
    };
  }
  if (kind === 'pokemon') {
    const s = entity.stats || {};
    return {
      hp: s.hp ?? 0, atk: s.atk ?? 0, def: s.def ?? 0,
      spAtk: s.spAtk ?? 0, spDef: s.spDef ?? 0, spd: s.spd ?? 0,
    };
  }
  return { hp:0, atk:0, def:0, spAtk:0, spDef:0, spd:0 };
}

function getEntityTypes(entity) {
  return Array.isArray(entity?.types) ? entity.types : [];
}
```

### 4.2 改造 `statTotal`（L69）

```js
// 旧：function statTotal(pokemon) { return pokemon.totalStats || Object.values(pokemon.stats||{}).reduce(...); }
function statTotal(entity) {
  if (entity?.totalStats) return entity.totalStats;       // 老缓存仍有效
  const s = getEntityStats(entity);
  return s.hp + s.atk + s.def + s.spAtk + s.spDef + s.spd;
}
```

### 4.3 `estimatePokemonBattlePower`（L124）

- 函数名保留以避免外部 import 断链，**内部全部改走 `getEntityStats(entity)`**。
- 参数 `pokemon` 重命名为 `entity`（在函数体内一致使用）。

### 4.4 `buildPokemonMoveSet`（L188）→ `buildMoveSet`

- 重命名导出 `buildMoveSet`，**保留 `buildPokemonMoveSet = buildMoveSet` 别名**（向后兼容外部引用）。
- 内部 `pokemon.types` → `getEntityTypes(entity)`。
- 招式表查询：若 `getEntityType(entity) === 'creature'`，走 creature 招式表（待韩明在 data 下新增 `creature-moves.json`，本 ADR 不展开）。

### 4.5 伤害公式保持不变

`((atk * move.power) / 420) * (0.92 + rand*0.18) * effectiveness`（玩家）/ 520（野生）——分母不动，确保数值平衡延续。`effectiveness` 改走 `getEntityTypes` + creature 相克表（`docs/CREATURES_V2_v1.md`）。

### 4.6 `/api/battle/wild-challenge`（`server/index.mjs` L1248）加 v=2 分支

```js
// 模板（对照 L1131 /api/wild/encounter 的 v=2 写法）
const v = Number(req.query.v || req.body?.v || 1);
if (v === 2 && session.wildCreature) {
  const playerEntity = pickEntityFromUser(user); // 优先 creatures[]，回退 pokemon[]
  const result = resolveWildBattle(playerEntity, session.wildCreature);
  return res.json({ ok: true, v: 2, result });
}
// 老路径不变（v=1 / 缺省）
```

### 4.7 `normalize.mjs` 不动

`user.pokemon[]` 与 `user.creatures[]` 两个数组并存，战斗时由前端按当前队伍选 entity 传入。**不在 normalize 阶段做字段复制**（拒绝方案 B）。

---

## 5. 测试要求（柯林 / Task #5）

必跑 5 个用例（缺一不可签收）：

1. **pokemon vs pokemon（回归）**：老存档 user1 用 `user.pokemon[0]` 打 user2 的 `user.pokemon[0]`，伤害公式输出与 v1.4 一致（误差 < 1%，因 rand 项）。
2. **creature vs wild creature（v=2 主路径）**：`POST /api/battle/wild-challenge?v=2`，session 已有 wildCreature，玩家用 `user.creatures[0]`，返回 `result.winner` 非空，回合数 1~30。
3. **跨类型相克（grass vs water）**：creature `types: ['grass']` 攻击 `types: ['water']`，effectiveness 应为 2.0；伤害较 1.0 基线提升 95%~105%。
4. **数值平衡（legendary creature vs common pokemon）**：单体满级 legendary creature vs 同级 common pokemon，**不应一回合 KO**（要求战斗回合数 ≥ 3）。若一边倒，需上调 pokemon stats 或下调 creature baseStats，本 ADR 不预设修正幅度。
5. **向后兼容（老存档进战斗）**：用 v1.4 时期生成的存档（`user.creatures` 不存在或为 `[]`），调 `/api/battle/wild-challenge`（不带 v=2 或 v=1），返回与 v1.4 同结构，无 500、无 NaN。

补充单测（适配层）：`getEntityStats(creature).spAtk === creature.baseStats.specialAttack`（全 6 字段都要测），`getEntityStats(null)` 返回全 0 不抛错。

---

## 6. Rollout

- 引入环境变量 `PET_PARADISE_V15_BATTLE`（`0` = 关，`1` = 开），默认 `0`。
- `0` 时：`/api/battle/wild-challenge` 即便收到 `v=2` 也走老路径（保险丝）。
- `1` 时：按本 ADR 行为，v=2 走新路径，v=1 / 缺省仍走老路径。
- 灰度：先内测环境 `=1` 跑齐 5 个测试，再生产开。生产开后保留 1 个版本周期的回滚窗口（改回 `=0` 即可）。
- 回滚触发：测试 #1 或 #5 失败 / 生产 wild-challenge 500 率 > 0.5% / 玩家投诉老宠物不能战。

---

## 7. 未决事项（不阻塞本 ADR 落地）

- creature 招式表 `data/creature-moves.json` 由韩明本周补，本 ADR 仅约定接口（`buildMoveSet(entity) → Move[]`）。
- 跨阵营 PK（pokemon vs creature）的相克表合并规则：当前先用 creature 相克表，pokemon 类型映射到 `'normal'` 走 1.0 兜底，下个 ADR 再细化。
- `totalStats` 缓存策略：creature 是否预计算并写回实例，本期不做（每次现算性能足够）。
