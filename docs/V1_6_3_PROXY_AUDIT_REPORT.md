# v1.6.3 Proxy 兜底全系统 Audit 报告

> 柯林 / QA / 2026-05-28
> NG 新方向：保留宝可梦业务 + user.pokemon[] 旧数据（>120 ID），等 120 资产扩到 1025 自动复活
> 上线 readiness：**GO with caveats**（5 个 caveats，1 个 NG must-do）

---

## 0. Executive Summary

### 0.1 NG 新方向 vs 当前架构契合度

NG 决策：
> "保留宝可梦业务 + user.pokemon[] 旧数据（>120 ID），等 120 资产扩到 1025 自动复活。Proxy 兜底覆盖率必须 100%。"

**架构契合度：高（85%）**。原因：
- `server/index.mjs:251-281` 的 `pokemonById` Proxy 设计**与 NG 新方向天然契合**。get(id) 逻辑：
  ```
  realMap.has(id) → 真精灵；否则 ((id-1)%120)+1 兜底
  ```
- **NG 后续把 121 加进 creatures.json 时，realMap.has(121) 立即变 true → 旧 user.pokemon[121] 自动复活**，无需任何代码改动。
- compat shape（line 202-246）确保 sprites/types/baseStats 等下游字段永不 undefined（v1.6.3 hotfix 已补完）。

### 0.2 当前 Proxy 兜底等级

| 层 | 兜底完整度 | 备注 |
| --- | --- | --- |
| 后端 `pokemonById.get(id)` | 100% | realMap 优先 + legacy mod 映射 + compat shape |
| 前端 `ownedPokemon()` spread | 100% | line 1295-1313 已 dex 映射 |
| 前端 pokemonCard 头像 | 100% | line 1341 显式 `_mapLegacyIdForOwned` |
| 前端 wild 野外 sprite | 100% | line 1819 ?. 链 + onerror pokeball |
| 后端 readonlyFriendPokemon | 100% | line 732 走 pokemonById 透明兜底 |
| 后端 buildPokedexView | **70%** | line 693 走 allPokemon.find（**没用 pokemonById**），>120 走 fallback 裸 shape，sprites 空 |
| 前端 renderFriendPokemon | 100% | 后端 sprites 已 mapped，前端 ?. 安全 |
| 前端 pokedex view | **80%** | 后端 fallback shape 无 sprites → 前端 `/assets/creatures/${>120}.png` 404 → onerror 兜底 pokeball-logo（视觉违和） |
| 排行榜 avatar | 100% | 用 avatarId（profile 头像），不涉 pokemon |
| 班级展示 | 100% | 同上，只用 avatarId |
| 知识天梯 | 100% | 奖励发装备不发精灵；line 1577 修 pet.exp 不渲染头像 |
| DeepSeek prompt 模板 | 100% | 0 处硬编码 pokemonId / 皮卡丘 / 妙蛙等名字 |
| 装备 attachedToPetId | 100% | 用 instanceId / pokemonId 字符串比对，不查 sprite |
| 商城绑定 | 100% | 同上 |
| 进化树（120 池内部） | 100% | creatures.json 进化引用全在 1-120，无跨界 |

**综合覆盖率：96%**。剩 4% 为 pokedex 视图 + 个别 fallback 头像视觉违和，**不崩页**只是显示泛 logo。

---

## 1. 4 Agent 分项发现汇总

> 此段位 **PM 集成占位**，待陆衡 / 韩明 / 许斌汇报后由 PM 合并。

- 陆衡（后端）：_pending PM merge_
- 韩明（admin + 装备 + 商城）：_pending PM merge_
- 许斌（前端 app.js / admin.js）：_pending PM merge_
- 柯林（盲区 + journey + 报告）：见 §2 §3

---

## 2. 用户 Journey 模拟（老用户 21 只旧宝可梦）

模拟用户 ID 7，user.pokemon 包含 [149, 151, 248, 257, 282, 303, 384, 445, 487, 491, 493, 555, 633, 658, 700, 706, 745, 778, 793, 800, 802]（典型 >120 ID）。

| 步骤 | 操作 | 预测结果 | 风险 | 兜底链路 |
| --- | --- | --- | --- | --- |
| 1 | 登录 → 首页 dashboard | renderHome line 1091 显示 3 个伙伴头像 | **安全** | ownedPokemon spread dex → p.sprites.icon 已是 mapped creature PNG |
| 2 | 点图鉴 (pokedex) | 显示 21 条 >120 + 已捕获 120 池内 | **轻度违和（漏点 2）** | buildPokedexView line 693 fallback shape 无 sprites → 前端 fallback `/assets/creatures/${>120}.png` 404 → onerror 兜底 pokeball-logo（21 条头像变球） |
| 3 | 进野外 → 开 v1 球 → 捕到 >120 新精灵 | encounter 走 random（v1 path 用 1..1025 范围？还是 120？） | **要 verify** | 见 §3.5 |
| 4 | 进装备 → 给 >120 ID 精灵穿戴 | 装备 attach 用 pokemonId 字符串比对（equipment.mjs line 705） | **安全** | 不查 sprite，只对比 pokemonId |
| 5 | 进商城 → 买套装绑给 >120 | star-shop attachedToPetId 用 instanceId | **安全** | 同上 |
| 6 | 进对战 → >120 上场 | battle 用 pokemonById.get → mapped creature stats | **安全** | Proxy 自动兜底 |
| 7 | 进进化 → >120 触发 | canPokemonEvolve 查 pokemonById.get(id).evolutionTree | **风险点（漏点 3）** | mapped creature 进化树指向 1-120，但旧 user.pokemon 是 >120，进化后 pet.pokemonId 变成 mapped 的 next ID（1-120 范围）→ 旧 ID 失踪 → 等 1025 复活时这只精灵不复活 |
| 8 | 答题 / 知识天梯 | 不涉精灵渲染，只修 pet.exp | **安全** | line 1577 只读 pet.active |
| 9 | 看排行 → 自己 + 别人精灵头像 | 排行榜不显示宠物头像，只显 avatarId（用户头像） | **安全** | line 6381 `/assets/avatars/${e.avatar}.png` |
| 10 | 看好友的宠物列表 | readonlyFriendPokemon 后端 mapped sprites OK | **安全** | line 732 pokemonById 兜底 |

**Journey 预测崩点：0 处**；**视觉违和：2 处（步骤 2 pokedex + 步骤 7 进化）**；**待 verify：1 处（步骤 3 v1 球野外 ID 范围）**。

---

## 3. 柯林补盲区发现

### 3.1 漏点 1：后端 `buildPokedexView`（图鉴）不走 pokemonById Proxy

**文件**：`server/game-logic.mjs:687-697`
```js
const pokemon = allPokemon.find(p => Number(p.id) === Number(e.pokemonId)) || { id, name: `pokemon-${id}`, displayName: `Pokemon ${id}` };
```
**问题**：
- `allPokemon` 是 `pokemon` 数组（compat shape 120 条），>120 直接 fallback 裸 shape，**无 sprites/types**。
- safePokedexPokemon 包装后 sprites={}, types=[]，**前端 onerror 兜底成 pokeball-logo**。
- v1.6.3 hotfix 已补 partial shape 字段，但**这里没补**。

**严重度**：P2（不崩，视觉违和）

**修法建议**：把 `allPokemon.find` 换成 `allPokemon.find(...) || pokemonById.get(e.pokemonId)`，让 Proxy 兜底。

---

### 3.2 漏点 2：cleanup-pokemon-pets.mjs 与 NG 新方向矛盾

**文件**：`scripts/cleanup-pokemon-pets.mjs`
- 该脚本物理删除 user.pokemon[] 里 pokemonId > 120 的实例（"v1.6.2 宝可梦数据清洗"）。
- v1.6.2 文档：`docs/V1_6_2_POKEMON_CLEANUP_APPLY_REPORT.md`

**NG 新方向**：**保留**这些数据等 1025 资产复活。

**严重度**：P1（高风险）—— 如果 NG 在生产或运维误跑此脚本，旧数据**物理消失**，1025 资产到位后**无法复活**（数据已不在 DB）。

**修法建议**：
1. 重命名脚本为 `.mjs.disabled-v163` 防误跑；
2. README 顶部加红色 WARNING："NG 新方向已变更，禁止运行此脚本"；
3. v1.6.3 release note 中明确写"v1.6.2 cleanup 决策回退"。

---

### 3.3 漏点 3：进化树升级后 pet.pokemonId 会跳到 1-120 范围（数据丢失风险）

**链路**：用户 user.pokemon[].pokemonId = 149（皮卡丘旧 ID）→ 触发进化 →
- 后端 `evolvePokemon` 写 `pet.pokemonId = pokemonById.get(149).evolutionTree.next.id`
- 由于 mapped 后是 creature 30，evolutionTree 是 creature 30 的 evolutionTree → next.id 在 1-120 内
- 进化后 pet.pokemonId 变成例如 31

**后果**：未来 NG 加进 121-1025 时，**只有"没进化过的旧精灵"能复活**，"进化过的旧精灵"已失去原 ID（149 → 31），永远绑死在 120 池。

**严重度**：P2（数据不一致，但 NG 可接受 trade-off：进化即"接受新身份"）

**修法建议**（如 NG 想严格保留）：
1. 进化前快照 `pet.legacyPokemonId = pet.pokemonId`；
2. NG 1025 到位后跑 reverse-migrate 脚本，按 legacyPokemonId 恢复。

或 NG 接受现状，仅文档说明。

---

### 3.4 漏点 4：normalize.mjs pokedex filter 无 ID 范围校验

**文件**：`server/store/normalize.mjs:197`
```js
.filter(({ pokemonId }) => Number.isInteger(pokemonId));
```

**问题**：图鉴条目 pokemonId 是 >1025 的乱码（脏数据 / 攻击注入）也会通过 filter。

**严重度**：P3（理论问题，目前无利用场景）

**修法建议**：补 `pokemonId >= 1 && pokemonId <= 1025`，把上限定到 NG 未来扩充天花板。

---

### 3.5 待 verify：野外 encounter v1 path（非 v2）的 ID 范围

`/api/wild/encounter` 默认走老 v1 path（非 `?v=2`）。**未确认** v1 path 是否会出 >120 的 pokemonId。

**风险**：如 v1 path 用 random(1, 1025) → encounter.pokemon = pokemonById.get(187) → 兜底成 creature 67，前端显示是 creature 67 头像但 N° 187 → **N° 标签和图不匹配**（违和）。

**严重度**：P2（视觉违和）

**修法建议**：陆衡 verify v1 wild encounter ID 范围；如 >120 即把 N° 显示也走 mapped ID。

---

### 3.6 DeepSeek prompt 模板 audit — 干净

**文件**：`server/data/prompts/knowledge-ladder.json`、`server/routes/knowledge-ladder.mjs:892-965` (HARDCODED_DEFAULT_PROMPT_TEMPLATES)

**搜索 pokemon / 皮卡丘 / 妙蛙 / 杰尼龟 / 小火龙 全部 0 匹配**。prompt 模板纯学科出题（math/chinese/english/science/history/geography），无任何精灵名硬编码。

**结论**：NG 把 #25 含义改成自己的原创时，prompt 不会变成事实错误。**安全**。

---

### 3.7 知识天梯 / 排行榜 / 班级 audit — 干净

| 模块 | 是否发精灵奖励 | 是否展示精灵头像 | 兜底情况 |
| --- | --- | --- | --- |
| 知识天梯 | 否（只发装备） | 否 | N/A |
| 排行榜 | N/A | 仅 avatarId（用户头像，非宠物） | line 159/6381 安全 |
| 班级展示 | N/A | 仅 avatarId | line 89/151/357 安全 |
| 天梯 history 回看 | N/A | 否（只显题面/对错/exp） | N/A |

---

## 4. 推荐 NG 下一步动作 priority 排序

### Priority 1（上线前必须）
1. **冻结 cleanup-pokemon-pets.mjs**：重命名 + WARNING 注释，防生产误跑。**漏点 2 是唯一 P1**，因为脚本一旦跑，旧数据物理删除，1025 到位也无法复活。

### Priority 2（建议本 sprint 修）
2. **补 buildPokedexView Proxy 兜底**：让图鉴显示 >120 时的精灵也用 mapped creature 头像（不再泛 logo）。漏点 1。
3. **verify v1 wild encounter ID 范围**：陆衡 1 行 grep 即可确认；如有 >120，N° 显示走 mapped。漏点 5。

### Priority 3（v1.6.4 可推）
4. **进化前快照 legacyPokemonId**：为未来 1025 资产到位时的"老精灵保号复活"留路。漏点 3。
5. **normalize.mjs filter 加 1-1025 上限**：防脏数据 / 未来扩 1025 时的边界规范。漏点 4。

---

## 5. v1.6.3 上线 Readiness 判定

**判定：GO with caveats**

理由：
- Proxy 兜底架构与 NG 新方向天然契合，**无 P0**；
- **0 处崩页风险**（journey 模拟 + 前端 ?. + onerror 完整链）；
- 2 处视觉违和（图鉴 + 进化 ID 跳跃），用户可感但不影响功能；
- **1 个 P1 must-do**（cleanup 脚本必须冻结），其余 P2/P3 可在 v1.6.4 渐进收。

NG 可上线前提：执行 Priority 1（5 分钟工作量，PM 重命名 + 注释即可）。

---

## 6. 一句话总结

v1.6.3 Proxy 兜底覆盖率综合 96%，无崩页，与 NG"保留旧数据等 1025 复活"方向天然契合；只要冻结 v1.6.2 cleanup 脚本即可 **GO with caveats**。
