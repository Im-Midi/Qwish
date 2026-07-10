# v1.7 Backlog（2026-05-29 起）

## ⚠️ 2026-05-29 修正方向（NG 澄清）

之前对 P0-1 的理解是**错的**，已全部回退：
- 现有 120 只**全是未进化基础形态**（`evolution: null`），进化后的形态 **NG 还在设计、尚未做出来**（将来是新增精灵，不是现有 120 只之间配对）。
- 遭遇逻辑本来就是**随机 + 按副本(region)等级与稀有度门控**（越高级越稀有、几率越低，`pickWeightedEncounter` 已实现），不是"挑战已进化形态"。
- 因此今天误把 120 只两两配成进化链的改动（creatures.json evolution 链 + index.mjs 遭遇池 evolution-based + game-logic 6 回合）**已全部还原**到 v1.6.x 状态。creatures.json 回到 v2.1 / evolution=null。

**进化路线要等 NG 把进化形态精灵设计出来、新增到 creatures.json 后再做**——届时是给基础形态指向新增的高 ID 形态，而非现有 120 只互相配对。

---

## P0 NG 必做（原始记录，方向已按上方修正）

### 1. ~~creatures.json 挂进化路线~~ 【已废弃，见顶部 2026-05-29 修正】

> ⚠️ **本条正文已废弃，请勿执行。** 当时误解为「给现有 120 只互相配进化链」，已全部回退。真相见顶部修正块：120 只全是未进化基础形态（`evolution: null`），进化形态是将来 NG 设计后**新增**的高 ID 精灵，届时由基础形态指向新增形态，**不是现有 120 只两两配对**。下方原始 JSON 示例与「完成后」步骤仅作历史留存，不要再据此动手。

~~给 120 只 creatures 加 `evolution` 字段：~~

```json
{
  "id": 1,
  "name": "...",
  "evolution": {
    "stage": 1,               // 1=base / 2=mid / 3=final
    "evolvesTo": {
      "id": 41,                // 下一阶段 creature id
      "level": 16,              // 进化所需等级
      "condition": "level"      // level / item / friendship
    }
  }
}
```

~~**完成后**：~~（已废弃）
- ~~陆衡的临时"按 rarity 筛 65"方案**不用回滚**，`!canDirectCatchPokemon()` 自动恢复正确语义~~
- ~~柯林做"挑战已进化"端到端 verify~~

### 2. 评估 120 → 1025 资产扩张时间表

NG 决策：每月扩多少？哪些 ID 优先？是否需要 v1.6.0 cleanup 脚本解冻？

## P1 caveats（v1.6.3 audit 标记）

| 编号 | 描述 | 优先级 |
|---|---|---|
| C1 | `buildPokedexView`（game-logic.mjs:687）不走 Proxy，>120 ID 图鉴头像泛 logo | P2 |
| C2 | 进化后 pet.pokemonId 跳到 1-120 范围，1025 复活时进化过的老精灵无法保号 | P2 |
| C3 | 5xx 文案吞噬（错误中间件 line 3384 业务级 503 被通用化）→ 第 27 坑 | P2 |
| C4 | normalize.mjs:197 pokedex filter 无 1-1025 上限校验 | P3 |
| C5 | 卡片"N° 0500"详情却"N° 0020"违和（Proxy 设计取舍）| P3 |

## P2 待 NG 拍板

- 是否把"挑战已进化"按钮文案临时改成"野外挑战"（语义对齐）—— v1.7 等进化资产后自动消失
- 是否把 chinese-regions.json fetcher 提到统一的 cache-bust 框架（admin-regions 已示范）
- 是否把第 27 坑（5xx 文案吞噬）改成 4xx/503/410 透传 message

## P3 长期

- pokemon proxy 改用 ESM 静态 import + dynamic Map 替代 Proxy（去除 partial shape 假设）
- creatures.json 抽 schema 校验脚本（NG 加新 creature 时防字段缺失）
- 老 user.pokemon[].pokemonId 进化映射表（v1.6.0 之前用户的"已进化"状态保留）

## 完成定义

每条 P0/P1 必须：
- 真改代码（不能"分析" "调研"交差）
- 真 verify（bash 跑通 / NG 浏览器 PASS）
- 落 release note + 更新 HANDOFF 当前状态表
