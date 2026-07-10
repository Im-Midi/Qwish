# v1.6.0 → v1.6.3 Release Note（2026-05-28）

## Overview

**De-Pokemon Sprint** 一日收官：删 115MB 第三方 IP 资产（1025 → 120 NG 原创），Proxy 透明兜底层让所有旧 ID 数据无缝过渡。配合 7 个 P0 hotfix。

## 改动汇总

### v1.6.0 De-Pokemon Sprint

- **后端**（陆衡 task#102）：`pokemonById` 改成 Proxy Map + `pokemonToCompatShape` partial shape + `_mapLegacyPokemonIdToCreatureId` 映射函数
- **admin/题库**（韩明+沈喆 task#103）：清 admin-extra.mjs 14 处 POKEMON 引用，`getPokemonOverridesCached`/`mergePokemonWithOverride` 退化 no-op
- **前端**（许斌 task#104）：app.js 8 处硬编码 `/assets/pokemon/` 改 `/assets/creatures/`，admin.js 删 source 列 + creaturesSourceFilter
- **资产删除**（NG PowerShell）：`Remove-Item -Recurse public/assets/pokemon` + `pokemon.json`
- **git baseline**：root-commit cb00d7e，打 tag `v1.6.0`

### v1.6.1 hotfix 集

- **删"新版图鉴" tab**（许斌+叶澜）：index.html/app.js/styles.css 3 文件 10 处，删 140 行 v2 渲染器，老路由 `#creatures-preview` 自动 fallback 到 `pokedex`
- **4 级地图浏览器缓存 P0**（陆衡+许斌）：`loadAdminRegions` 加 cache-bust `?v=v1.6.1-20260528` + `cache:'no-cache'` + sanity-check console.warn

### v1.6.2 cleanup 脚本（已永久冻结）

- 写了 `scripts/cleanup-pokemon-pets.mjs`（DRY-RUN: 13 用户 / 21 实例 / 13 补球）
- **NG 转向**：保留所有旧 ID 数据等扩资产复活，cleanup 脚本顶部加 throw 守卫永久冻结

### v1.6.3 audit + hotfix 集

- **全系统 audit**（4 Agent 并发）：陆衡后端 23 处 / 韩明 admin+装备+商城 17 处 / 许斌前端 .map+filter 42 处 / 柯林 user journey 综合 → 覆盖率 96%
- **仓库 .map of undefined P0**（许斌+陆衡）：
  - 后端 `pokemonToCompatShape` 补全 9 字段（abilities/moves/types/evolution/height/weight/description/displayName/name）
  - 前端 4 处 Array.isArray 防御 + iconSrc 主动映射 + legacy id fallback
- **装备穿卸属性死 P0**（第 20 坑 5 次复发，真治本）：
  - `readPetBaseStatsV148` 加 `_mapLegacyIdForOwned` 兜底，dex 永远查得到
  - `paintAllStatPillsV148` 去 "base 全 0 skip" safety，改成 "也画 + console.warn"
- **野外捕捉 500 P0**（陆衡+沈喆）：
  - root cause：120 全 base form，`canDirectCatchPokemon` 全 true → battle pool 空 → 503
  - 临时方案：`wantBattle` 时按 rarity 筛 uncommon/rare/epic/legendary（65 池）
  - NG 明天挂进化路线后，**不用回滚**会自动恢复正确语义

## 文件级改动

| 文件 | 改动 |
|---|---|
| `server/index.mjs` | Proxy + compat shape + battle pool rarity 筛 + 9 字段补全 |
| `server/routes/admin-extra.mjs` | 删 POKEMON 引用，no-op overrides |
| `public/app.js` | 8 处资产路径 + dex 查找 legacy fallback + Array.isArray 防御 |
| `public/admin.js` | 删 source 列 + cache-bust regions JSON + sanity warn |
| `public/admin.html` | logo-sub bump v1.6.0 |
| `public/index.html` | 删"新版图鉴" tab |
| `public/styles.css` | 删 v2 精灵图鉴预览 CSS 48 行 |
| `public/sw.js` | CACHE_VERSION `pp-v1.6.0-2026-05-28-depokemon-cleanup` |
| `package.json` | 1.6.0 + 4 cleanup npm script（已冻结） |
| `scripts/cleanup-pokemon-pets.mjs` | 顶部 throw 永久冻结 |

## 新坑入册（第 26-28）

- **第 26 坑** partial shape stat 字段缺失（装备 stat-pill 第 20 坑根因外延）
- **第 27 坑** 5xx 文案吞噬（业务级 503 被错误中间件吞，无法透传具体原因）
- **第 28 坑** 清洗 vs 兜底产品决策（NG 选保留旧数据等扩资产复活）

详见 memory `feedback_partial_shape_stat_missing.md` / `feedback_5xx_message_swallow.md` / `feedback_copyright_alt_keep_data.md`。

## NG 验证清单（已 PASS）

- ✅ npm start 起服无报错
- ✅ 浏览器 Ctrl+F5 仓库精灵列表渲染（不再 .map of undefined）
- ✅ 穿卸装备 stat-pill 数字实时变化
- ✅ admin 区域管理：陕西省 ▼ 显示 10 市 / 西安市 ▼ 显示 13 区
- ✅ 野外探索（普通）出精灵
- ✅ 野外"挑战已进化" 出 uncommon+ rarity 精灵（临时方案）

## NG 明天（v1.7 sprint）

详见 `docs/V1_7_BACKLOG.md`。
