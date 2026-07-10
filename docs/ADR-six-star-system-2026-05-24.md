# ADR — 满进化六星系统（Six-Star System）

- 编号：ADR-six-star-system-2026-05-24
- 状态：Accepted（待 NG 验收）
- 决策人：陆衡（Tech Lead） + 许斌（前端）
- 触发指令：NG 2026-05-24 原话
  > "宝宝进化到最高级以后头上出现⭐代表1星宝宝，进化链没有下一层进化了，
  > 也就是进化到顶了，才出现。出现之后升级到100级，头上出现一个⭐，
  > 然后等级归0，再到100级再加一颗⭐，一共可以进化到6颗⭐，
  > 也就是需要升到100级往返6次，这个时候才是最高级的宝宝，
  > 每次出现⭐的时候，所有属性各加10点。
  > 预留6⭐宝宝可以合成功能，两只相同的6⭐宝宝可以进化为以后做好的更高级宝宝"

---

## 1. 目标

为已经进化到最终形态的宝可梦提供"超进化"后续追求路径：通过 6 次「Lv 1 → Lv 100」往返
循环获得最多 6 颗星，每颗星永久加 +10 全属性。6⭐ 是真正满级，再多经验不再升级。
6⭐ 同 pokemonId 两只可合成（v1 仅占位 API，定义未来再补）。

## 2. 核心规则（不可降级）

| 编号 | 规则 |
| --- | --- |
| R1 | 触发条件：精灵 `evolutionMaxed === true`（其 `evolutionTree` 节点无 `evolvesTo` 子节点） |
| R2 | 第 1⭐：满足 R1 后第一次升到 Lv100 → `stars = 1` + `level = 1` + `exp = 0`，并永久 +10 全属性 |
| R3 | 第 2-6⭐：在 R1 仍成立的前提下，每次再到 Lv100 → `stars += 1` + `level = 1` + `exp = 0`，再 +10 全属性 |
| R4 | 6⭐ 满级：达到 `stars === 6 && level === 100` 后，再获得 exp 一律截断丢弃，不再升级也不再加⭐ |
| R5 | 属性加成：在 effectiveStats 适配层叠加 `+ stars*10`，**baseStats 字段不修改**（保持元数据干净） |
| R6 | 历史兼容：normalize 检测到 `level >= 100 && evolutionMaxed && stars === 0` 时一次性补 1⭐（grandfathering） |
| R7 | 合成预留：`POST /api/pokemon/synthesize` 在 v1 返回 `503 功能开发中`，仅保留 schema |
| R8 | 客户端：精灵卡 / 详情头顶渲染 ⭐⭐⭐（同 `stars`），首次升星时弹 toast |

## 3. 数据模型

精灵实例（user.pokemon[] 元素）新增字段：

```jsonc
{
  "instanceId": "...",
  "pokemonId": 9,
  "level": 1,
  "exp": 0,
  "stars": 0,            // 新增：0..6
  "evolutionMaxed": false // 新增（性能缓存，可由 pokemonById 动态算）
}
```

- `stars`：0..6，整型；非法值在 normalize 中收敛到 0。
- `evolutionMaxed`：bool；可由 `pokemonById.get(pokemonId).evolutionTree` 动态计算
  （`isFinalEvolutionPokemon`），落地一份是为了离线/序列化场景下也能直接读，
  并且让前端不必再 join pokedex 元数据即可决定 UI。

不修改：`baseStats`、`level`、`exp`、`friendship`、`evolutionHistory` 字段语义。

## 4. 实现位置

| 改动点 | 文件 | 说明 |
| --- | --- | --- |
| 数据 normalize + 历史补⭐ | `server/store/normalize.mjs` | `normalizePet` 加 `stars`/`evolutionMaxed`，并在 `normalizeUser` 里跑 `applyHistoricStarGrandfathering(pokemonById)` 钩子（钩子函数由调用方注入，避免 normalize 直依赖 pokedex 数据）|
| 升级路径星⭐处理 | `server/game-logic.mjs` | 在 `applyAnswerRewards`、`completeLearningPathNode` 内 level-up while 循环里加 `applyStarGain(pet)`；新增 `isFinalEvolutionPokemon(pokemon)`、`effectiveStats(pet, pokemon)`、`grantStar(pet)`、`tryStarUpOnLevelTick(pet, pokemonMeta)` 助手 |
| API stub | `server/index.mjs` | 新增 `POST /api/pokemon/synthesize`，返回 503 |
| 前端 UI | `public/app.js` | `pokemonCard` 渲染头顶⭐，`pokemonDetailHtml` 详情区显示星级 + 属性总和叠加；level-up 接口返回 `starGain` 字段时弹 toast |
| 样式 | `public/styles.css` | `.pp-star-row` / `.pp-star` 样式（金色，定位卡片左上） |

## 5. 边界情况（决策表）

| # | 情景 | 处理 |
| --- | --- | --- |
| E1 | Lv100 但未进化到顶 | 不触发⭐；level 卡在 100 直到完成进化 |
| E2 | 已到顶但 Lv < 100 | 等升到 100 才触发，期间继续吃 exp |
| E3 | 历史用户 Lv100 + 已进化到顶 + stars=0 | normalize 一次性补 stars=1, level=1, exp=0；写 audit |
| E4 | 进化后 baseStats 跳变 | ⭐ 加成永远基于「最新形态 baseStats + stars*10」，不锁定 |
| E5 | 6⭐ + Lv100 后获得 exp | 截断丢弃；reward.expGained 仍按原计算返回（前端可显示"已满级"提示）|
| E6 | 因 evo 退回某只非顶级（不应发生，但防御性）| level-up 时再次校验 `isFinalEvolutionPokemon`，若 false 则不⭐ |
| E7 | 单次 applyAnswerRewards 拿到巨量 exp 一次性跨多颗星 | while 循环允许同回合连升 N⭐（不限制频率），上限受 stars<=6 钳制 |
| E8 | 合成接口 v1 调用 | 503 + `{ error: '六星合成功能开发中，等待 NG 给出"更高级宝宝"定义后开放' }` |

## 6. effectiveStats 适配层

不替换 `getEntityStats`（v1.5 战斗适配层），而是叠加：

```js
export function effectiveStats(entity, meta) {
  const base = getEntityStats(meta || entity);
  const stars = Number(entity?.stars || 0);
  const bonus = stars * 10;
  return {
    hp:    base.hp    + bonus,
    atk:   base.atk   + bonus,
    def:   base.def   + bonus,
    spAtk: base.spAtk + bonus,
    spDef: base.spDef + bonus,
    spd:   base.spd   + bonus,
  };
}
```

战斗主流程在 v1.5 已统一走 `getEntityStats(meta)`；本 ADR 在战斗调用点再叠加
`stars*10`。**为不破坏 game-logic.test.mjs 的 deterministic 断言**，
`estimatePokemonBattlePower` 内部不直接换成 effectiveStats，
而是用 `pet.stars * 60` 作为线性加成（与 6⭐ +60 全属性、统计参数 0.22 一致估算）。

## 7. 回滚

整套机制由 env flag `PET_PARADISE_STAR_SYSTEM=0` 关闭：
- normalize 仍写入字段（默认 0）但不补历史；
- applyAnswerRewards 检测 flag=0 时不调用 grantStar；
- API stub 仍返回 503（这是契约的一部分，不受 flag 影响）。

## 8. 验收脚本（NG 复现路径）

1. 任意有"已进化到顶 + 老用户"的精灵：DB 直接改 `level=99, evolutionMaxed=true`；
2. 进战斗或答 1 题 → server log `pet.level` 跑到 100 → `applyStarGain` → stars=1, level=1, exp=0；
3. 前端 toast「恭喜进化到顶级形态！获得 1 颗⭐」；
4. 精灵卡 / 详情 / 仓库都看到 ⭐；
5. 重复 6 次到 6⭐；再加经验 stars 不变、level 卡 100。

## 9. 后续（不在本 ADR 范围）

- 6⭐ 合成产出新精灵的 schema / 元数据（等 NG 给）。
- 战斗里 ⭐ 加成的视觉表现（粒子、descriptor）。
- 6⭐ 排行榜 / 公会勋章。
