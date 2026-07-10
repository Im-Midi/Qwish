# V1.6.2 宝可梦数据清洗 DRY-RUN 报告

- 执行时间：2026-05-28T14:07:00.967Z
- 模式：DRY-RUN（仅扫描，未修改数据）
- 后端：json（开发环境 server/data/db.json）
- 旧宝可梦识别规则：`pokemonId > 120` 一律视为旧宝可梦（NG 原创精灵池 1-120）
- 补发道具：itemId=4（`poke-ball` / Poke Ball） × 1 / 用户
- 幂等守卫字段：`user.meta.v162PokemonCleanedAt`（已存在则跳过，不重复补球）

## 汇总

- 扫描用户总数：21
- 受影响用户数：13
- 待删精灵实例数：21
- 待补发精灵球数：13（每用户 1 个）
- 精灵球 itemId：4（Poke Ball）
- 跳过用户数：8

## 受影响用户清单

| userId | username | 待删精灵数 | 待删 pokemonId 列表（前 10） |
|---|---|---|---|
| 1 | tester615051 | 1 | [680] |
| 2 | demo123 | 1 | [441] |
| 3 | admin | 4 | [659, 232, 387, 191] |
| 4 | fixdemo | 1 | [1009] |
| 5 | edu370470 | 1 | [344] |
| 7 | learnui | 1 | [190] |
| 10 | uiuser519 | 1 | [940] |
| 12 | ui_polish_291 | 1 | [949] |
| 14 | frontend_ui_2248 | 1 | [458] |
| 15 | frontend_ui_410818 | 1 | [281] |
| 22 | 开发者 | 6 | [257, 975, 320, 981, 449, 235] |
| 23 | NG | 1 | [718] |
| 24 | 用户_9999 | 1 | [451] |

## 跳过用户清单（前 100）

| userId | username | 跳过原因 |
|---|---|---|
| 6 | edu989876 | no-old-pokemon |
| 8 | flow520827 | no-old-pokemon |
| 9 | showui | no-old-pokemon |
| 11 | mysql_smoke2_1779368487 | no-old-pokemon |
| 13 | frontend_ui_qa_0522 | no-old-pokemon |
| 16 | ui_review_522 | no-old-pokemon |
| 25 | 用户_8888 | no-old-pokemon |
| 26 | 用户_7777 | no-old-pokemon |

## 下一步

本次仅 DRY-RUN，未修改任何数据。

- NG 看完上表确认无误后，执行真改：

```
# JSON 模式（默认）
npm run cleanup:pokemon:apply

# MySQL 模式（生产环境）
DATA_STORE=mysql npm run cleanup:pokemon:apply
```

- 真改报告会写到 `docs/V1_6_2_POKEMON_CLEANUP_APPLY_REPORT.md`。
- 已处理用户会打 `user.meta.v162PokemonCleanedAt` 时间戳标志，重复跑不会再补球（幂等）。
