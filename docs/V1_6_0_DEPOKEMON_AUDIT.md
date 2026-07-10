# v1.6.0 De-Pokemon Sprint P0 — 全代码库 audit

**作者**：陆衡（架构）
**日期**：2026-05-28
**Sprint**：v1.6.0 NG 版权红线清洗
**决策**：删 `public/data/pokemon.json`（1025 只）+ 115MB sprite/anim/cry 资产；保留 120 只 NG 原创 creatures（`public/assets/creatures/` + `server/data/creatures.json`）作为唯一主数据池。

---

## 1. 引用点全量清单

`Grep pattern: pokemon\.json|pokemonById|loadPokemon|state\.pokedex|sprites\.showdown|sprites\.animated|sprites\.icon|cries\.latest`

### 1.1 服务端代码（必改）

| 文件 | 行 | 类型 | 描述 | 处理方 |
|---|---|---|---|---|
| `server/index.mjs` | 154 | `loadJson('data/pokemon.json')` | 主数据加载 | **陆衡（本任务）** |
| `server/index.mjs` | 156 | `const pokemonById = new Map(pokemon.map(...))` | 全局查询表 | **陆衡（本任务）** |
| `server/index.mjs` | 628 | inline 兼容用 | inline lookup | 陆衡（含本任务） |
| `server/index.mjs` | 1122 | `pokemonById.get(Number(id))` lookup | path-challenge | 陆衡（透明 compat） |
| `server/index.mjs` | 1237 | `pokemonById.get(Number(id))` lookup | learning-path complete | 陆衡（透明 compat） |
| `server/index.mjs` | 1285 | `pokemonById.get(pet.pokemonId)` | path-challenge | 陆衡（透明 compat） |
| `server/index.mjs` | 1297 | `pokemonLookup` 注入 | complete-learning-path-node | 陆衡（透明 compat） |
| `server/index.mjs` | 1521-1522 | 战斗 challenger / opponent meta | wild-battle / friend-battle | 陆衡（透明 compat） |
| `server/index.mjs` | 1551 | `pokemonById.get(a.pokemonId)` | battle aux | 陆衡（透明 compat） |
| `server/index.mjs` | 1587-1601 | `/api/pokemon` list 路由 | dex list | 陆衡（透明，pokemon 数组 = compat） |
| `server/index.mjs` | 1606-1655 | `/api/pokemon/:id` detail 路由 | dex detail | 陆衡（保留路由名，内部走 compat） |
| `server/index.mjs` | 1847, 1915, 1923 | wild encounter / battle meta | wild 路由 | 陆衡（透明 compat） |
| `server/index.mjs` | 1988 | leaderboard `estimatePokemonBattlePower` | leaderboard | 陆衡（透明 compat） |
| `server/index.mjs` | 2157 | evolution status | `/api/evolution/status/:id` | 陆衡（透明 compat） |
| `server/index.mjs` | 2530 | pet eval | evaluation | 陆衡（透明 compat） |
| `server/index.mjs` | 2551, 2555, 2556 | evolution mutate | `/api/evolution/:id` | 陆衡（透明 compat） |
| `server/index.mjs` | 2642 | local `pokemonById` shadow | migrate 脚本 | **保留**（shadow 局部，shadow 后是真 Map） |
| `server/index.mjs` | 3231 | `pokemonLookup` 注入 equipment | register | 陆衡（透明 compat） |
| `server/routes/admin-extra.mjs` | 83-227 | `loadPokemonById`、`POKEMON_JSON`、overrides 合并 | admin 改精灵 modal | **韩明** |
| `server/routes/admin-extra.mjs` | 1087, 1252, 1376, 1456-1457 | merged-creatures 合并 1025 + 120 | admin 列表 | **韩明** |
| `server/game-logic.mjs` | 379, 2925, 2927, 2975 | 注释 + `pokemonById` 参数说明 | 战斗逻辑 | **沈喆**（仅注释更新，代码无需改） |
| `server/store/normalize.mjs` | 130 | 注释 `applyHistoricStarGrandfathering(user, pokemonById)` | normalize 说明 | **陆衡**（注释级，不改实现） |

### 1.2 前端代码（许斌负责）

| 文件 | 行 | 类型 | 描述 |
|---|---|---|---|
| `public/app.js` | 281 | `state.pokedex = ...` | pokedex 缓存 |
| `public/app.js` | 1116 | sprites/cries 直读 | 详情渲染 |
| `public/app.js` | 1289 | `state.pokedex.find(p => p.id === o.pokemonId)` | 合并 |
| `public/app.js` | 1639 | `p.cries?.latest` 播放叫声按钮 | 详情按钮 |
| `public/app.js` | 1779 | sprites 渲染 | 卡片 |
| `public/app.js` | 5727 | `state.pokedex.find(... pet.pokemonId)` | 装备页 |
| `public/admin.js` | 709, 1062, 1445, 1461, 1486-1487 | 列表 / 编辑 / 详情 | admin UI |

### 1.3 脚本（资产下载，本 Sprint 删除）

| 文件 | 描述 | 处理 |
|---|---|---|
| `scripts/check-local-assets.mjs` | 校验 1025 张 sprite 落地 | **柯林**：v1.6.0 删除 |
| `scripts/download-showdown-animated.mjs` | 下载 anim/cry | **柯林**：v1.6.0 删除 |
| `scripts/download-assets.mjs` | 下载 sprite | **柯林**：v1.6.0 删除 |

### 1.4 测试与文档（参考性，不必改）

历史 audit / ADR 文档：`docs/V1_5_1_PRELAUNCH_AUDIT.md` / `docs/ADR-six-star-system-2026-05-24.md` / `docs/V1_4_27_AUDIT_REPORT.md` 等 — 历史只读，可后续清理。
测试：`test/v1.5.1-game-logic.test.mjs` / `test/v1.5-battle.test.mjs` / `test/v2-wild-creatures.test.mjs` — 走 mock 数据，预计 still pass，柯林 verify。

---

## 2. 影响模块清单（汇总）

| 模块 | 涉及文件数 | 影响范围 | 风险 |
|---|---|---|---|
| 后端主数据加载 | 1（`server/index.mjs`） | 全局 pokemonById / pokemon 数组 | **极高 → 本任务真根治** |
| 后端 admin 精灵管理 | 1（`routes/admin-extra.mjs`） | admin merged-creatures + overrides | 高（韩明独占） |
| 后端装备/天梯/星辉商城/支付 | 4（`routes/equipment.mjs` 等） | 走 `pokemonLookup` 注入，依赖 compat shape | 中（透明，0 改动） |
| 前端用户端 | 1（`public/app.js`） | dex / 卡片 / 详情 / 装备页 | 高（许斌独占） |
| 前端 admin | 1（`public/admin.js`） | 列表 / 编辑 / 详情 modal | 高（许斌独占） |
| 数据迁移 | normalize.mjs / migrate 脚本 | user.pokemon[].pokemonId 映射 | 中（透明 fallback） |
| 资产 | `public/assets/pokemon/`（待删） | 115MB | 中（柯林删） |

---

## 3. 陆衡本任务真改动（server/index.mjs）

### 3.1 删除老 `loadJson('data/pokemon.json')`

旧代码：

```js
const pokemon = await loadJson(path.join(PUBLIC, 'data/pokemon.json'), []);
const items = await loadJson(path.join(PUBLIC, 'data/items.json'), []);
const pokemonById = new Map(pokemon.map(p => [p.id, p]));
```

新代码（核心）：

```js
let pokemonById; // 暴露给下游的"伪 pokemon 查询表"，内部走 creatures 池 + compat shape
let pokemon;    // 暴露给下游的"伪 pokemon 数组"，用于 /api/pokemon list 等场景
function _rebuildPokemonByIdFromCreatures() {
  const arr = creaturesData.creatures || [];
  const realMap = new Map(arr.map(c => [Number(c.id), pokemonToCompatShape(c)]));
  pokemonById = {
    get(id) {
      const n = Number(id);
      if (realMap.has(n)) return realMap.get(n);
      const mapped = _mapLegacyPokemonIdToCreatureId(n);
      return realMap.get(mapped) || null;
    },
    has(id) { return !!this.get(id); },
    get size() { return realMap.size; },
    values() { return realMap.values(); },
    keys() { return realMap.keys(); },
    entries() { return realMap.entries(); },
    [Symbol.iterator]() { return realMap[Symbol.iterator](); },
  };
  pokemon = arr.map(c => pokemonToCompatShape(c));
}
_rebuildPokemonByIdFromCreatures();
```

### 3.2 新增 `pokemonToCompatShape(c)` helper

详见 `server/index.mjs` 新增段。把 creatures schema:
```
{ id, name, displayName, types, baseStats, rarity, spritePath, description, evolution }
```
适配成老 pokemon schema：
```
{ ..., stats: {hp/attack/defense/...}, sprites: {icon/animated/showdown/...}, cries: {latest}, totalStats, baseStats, evolutionTree }
```

**关键映射规则**：

| 老字段 | 新数据源 | 兜底 |
|---|---|---|
| `sprites.icon` | `c.spritePath` | `/assets/creatures/{id}.png` |
| `sprites.animated/showdown/animatedBest` | — | `/assets/creatures/anim/{id}.gif`（资产可缺，前端 img 容错） |
| `cries.latest` | — | `/assets/creatures/cry/{id}.ogg`（资产可缺，audio play 静默 fail） |
| `stats.hp/attack/defense/...` | `c.baseStats.hp/attack/defense/...` | 0 |
| `stats['special-attack']` / `stats['special-defense']` | `c.baseStats.specialAttack` / `specialDefense` | 0 |
| `stats.specialAttack` / `stats.specialDefense` | 同上（前端 v1.4.20+ paintAllStatPillsV148 用） | 0 |
| `totalStats` | `Object.values(baseStats).reduce(+)` | 0 |
| `evolutionTree` | `c.evolutionTree || c.evolution` | null |

### 3.3 `pokemonById.get(id)` 透明 fallback

老 user.pokemon[].pokemonId 范围 1..1025（pokemon.json 时代），通过 `_mapLegacyPokemonIdToCreatureId(id)` 安全映射：

```js
function _mapLegacyPokemonIdToCreatureId(id) {
  const n = Number(id);
  if (!Number.isFinite(n) || n <= 0) return 1;
  if (n >= 1 && n <= 120) return n;
  return ((n - 1) % 120) + 1;
}
```

调用方完全无感：
- `pokemonById.get(25)` → creature id 25 的 compat shape
- `pokemonById.get(150)` → creature id `((150-1) % 120) + 1 = 30` 的 compat shape
- `pokemonById.get(1025)` → creature id `((1025-1) % 120) + 1 = 65` 的 compat shape

### 3.4 热更新 reload 适配

```js
globalThis._reloadCreaturesCache = () => {
  loadCreatures();
  _rebuildPokemonByIdFromCreatures(); // v1.6.0 同步刷 pokemonById/pokemon
};
```

admin 改精灵后调 `_reloadCreaturesCache()` 即时刷新 compat shape 缓存，无需重启。

### 3.5 老 `/api/pokemon/:id` 路由（line 1606）保持兼容

**未改动签名/路由名**。内部：
- `pokemonById.get(Number(req.params.id))` 现在返回 compat shape
- `getPokemonOverridesCached()` + `mergePokemonWithOverride` 老逻辑保留（admin overrides 仍可叠加到 compat shape 上）
- `getEffectiveStatsWithBreakdown(pet, user, p)` 第三参 `p` 是 compat shape，含 `baseStats` / `stats` 双形态，game-logic 内 `pokemonBaseStats(p)` 读 baseStats 正常

**前端 / dex / 装备页等调用方完全透明**，不必改一行。

---

## 4. user.pokemon[].pokemonId 映射策略

**采用「路由层运行时透明 fallback」+「迁移脚本可选 batch 改写」双轨**：

### 双轨细节

1. **运行时 fallback（已实施 / 本任务）**
   - `pokemonById.get(id)` 内部自动走 `_mapLegacyPokemonIdToCreatureId`
   - 老 user.pokemon[].pokemonId = 25（皮卡丘）→ 自动拿到 creature id 25 的 compat shape
   - 老 user.pokemon[].pokemonId = 200（残蹊）→ 自动拿到 creature id 80 的 compat shape
   - **零迁移成本，零数据风险，0 downtime**

2. **batch 迁移脚本（已存在，line 2723 `/api/admin/migrate-pokemon-to-creatures`）**
   - admin 一键触发，dry-run 默认 true
   - 用 type 交集匹配优先 + (id-1) % poolSize + 1 兜底
   - 写到 `user.creatures[]`（新字段），保留老 `user.pokemon[]` 不删
   - **可选**：本 Sprint 不强制跑，老 user.pokemon 仍可用（透明 fallback）

### 推荐路径

**P0**：仅启用运行时 fallback（已落码）→ 用户登录立即看到 creatures 池数据 + 老 pet 仍可正常战斗 / 装备 / 进化
**P1**（v1.6.1+）：admin 跑一次 dry-run migrate 看影响面 → 真跑迁移 → 删 user.pokemon 字段

---

## 5. 已知遗留 / 风险

| 项 | 说明 | 处置 |
|---|---|---|
| `admin-extra.mjs` 仍引用 `pokemon.json` | 韩明独占文件，本任务不动 | 韩明本 Sprint 处理 |
| `app.js` / `admin.js` 前端 cries 按钮 | `p.cries?.latest` 在 compat shape 总有值，但 .ogg 资源可能 404 | 许斌：cries 按钮可考虑直接隐藏（v1.6.0 暂无音效资产） |
| `evolutionTree` 字段在 creatures.json 中是 null | 进化路径丢失 → `canPokemonEvolve` 永远 false | **可接受**：v1.6.0 暂无进化系统，creatures 池单形态；后续 v1.7 沈喆补 evolution chain |
| 测试 mock 数据 | `test/v1.5.1-game-logic.test.mjs` 用 mock pet/pokemon 对象 | 柯林 verify：mock 应仍 pass（不依赖真实 pokemon.json） |
| migrate 路由 line 2723 `pokemon.map(...)` | `pokemon` 已是 compat shape 数组，逻辑兼容 | OK |

---

## 6. 验收清单（柯林独占）

- [ ] 启动日志 `[creatures] loaded 120 creatures from creatures.json`
- [ ] **NO** 启动日志 `loadJson failed: data/pokemon.json` 或 ENOENT
- [ ] `GET /api/pokemon` 返 120 条
- [ ] `GET /api/pokemon/25` 返 compat shape（含 sprites.icon = `/assets/creatures/25.png`）
- [ ] `GET /api/pokemon/150` 返 compat shape（fallback 到 creature id 30）
- [ ] 老用户登录后 `user.pokemon[]` 旧 id 1..1025 → 详情页正常渲染（自动映射）
- [ ] 装备 9 槽 / 星辉商城 / 知识天梯 / 学习路径 战斗端到端 0 报错
- [ ] admin 列表 / 编辑 modal 正常显示（韩明改完后）
- [ ] 前端 dex / pet 卡片 / 详情 0 错误（许斌改完后）

---

**文档落点**：`docs/V1_6_0_DEPOKEMON_AUDIT.md`
**关联**：`HANDOFF_NEW_SESSION_v8.md` / 任务 #102 #103 #104 #105
