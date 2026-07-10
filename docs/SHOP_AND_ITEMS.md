# 校园宠物 - 商城与道具体系

> 作者：沈喆（Game Designer）
> 版本：v1.0（基于 v1.0 已实装 + v1.1/v2 设计意图）
> 最后更新：2026-05-24

## 〇、前言：v1.0 实装现状

**严肃说明 — 商城在 v1.0 没有上线。** `/api/shop`、`/api/shop/items`、`/api/shop/buy` 三个端点目前都返回 503（`server/index.mjs` line 2412-2432），文案是「商城即将上线，请期待 v1.1」。装备系统 `/api/equipment` 同样是 503 占位（line 2435-2444），v2 才会落地。

所以本文档分两层：
- **【已实装】** 标识：v1.0 真实跑在用户手里的道具，通过签到 / 连胜 / 副本 / 学习答题 / 新手包发放。
- **【设计意图】** 标识：商城价格、稀缺度策略、装备槽位等 v1.1 / v2 才上线的内容，本文是给韩明 + 陆衡接 API 时的设计稿。

数据底层文件：`public/data/items.json`（共 **250 个道具**，沿用宝可梦原版数据，有 cost 字段但 v1.0 未消费）+ `server/index.mjs` line 191-196 的 `localItemMeta`（**校园宠物自有道具元数据**，覆盖经验糖三件套 + 小喇叭）。

---

## 一、精灵球家族【已实装：捕获率 + 阶梯奖励 / 商城价为设计意图】

| 道具 | 中文 | 捕获倍率 | 商城价（设计） | items.json 原价 | 获取途径（v1.0 实际） |
|---|---|---|---|---|---|
| poke-ball | 精灵球 | ×1 | 200 | 200 | 新手包 5 个 / 连胜 3 奖励 1 / 签到 D1 (2) D2 (3) D4 (5) |
| great-ball | 超级球 | ×1.5 | 600 | 600 | 连胜 7 奖励 3 / 签到 D5 (1) D6 (2) / 学习副本「英语海岸」 |
| ultra-ball | 高级球 | ×2 | 800 | 800 | 连胜 14 奖励 1 / 签到 D7 (1) |
| master-ball | 大师球 | ×∞ (必中) | 10000（设计） | 0 | 连胜 30 奖励 1 / **不在 v1.0 商城** |

代码出处：
- 倍率定义：`server/game-logic.mjs` line 32-37 `wildBallRules`
- 捕获判定：`game-logic.mjs` line 416-427 `catchChance`（master-ball 直接返回 1，roll < chance 才算成功）
- 阶梯奖励：`index.mjs` line 1845-1850 `STREAK_TIERS`
- 签到奖励：`index.mjs` line 1907-1915 `SIGNIN_REWARDS`
- 新手包：`index.mjs` line 342 `starterBagRewards()` — 固定追加 `ballItem('poke-ball', 5)`

**与原始预期偏差**：
1. ultra-ball items.json 实际 cost = **800**，本文档原推荐 1200，按数据落地为 800。
2. master-ball items.json cost = **0**（宝可梦原版无价），v1.1 商城上线时按「10000 金币 / 稀缺货架」设计；目前唯一获取路径是连胜 30。
3. items.json 里还有 11 个 **special-balls**（net / dive / nest / repeat / timer / luxury / premier / dusk / quick / heal / cherish），cost 集中在 1000，v1.0 **全部不在 wildBallRules**，玩家拿到也用不了。v1.1 上线商城前需要沈喆决策：a) 把它们接入 `wildBallRules` 做差异化倍率，或 b) 暂时下架不卖。

---

## 二、经验糖家族【已实装：经验值 + 副本奖励】

| 道具 | 中文 | 实际经验 | 商城价（设计） | 推荐用法 | v1.0 获取途径 |
|---|---|---|---|---|---|
| exp-candy-s | 经验糖 S | **+30** | 300 | 早期 Lv 1-15 续命 | 副本「数学森林 / 语文书院 / 科学实验室」/ 签到 D3 / 连胜 3 / 答题随机掉 |
| exp-candy-m | 经验糖 M | **+100** | 800 | 中期 Lv 15-30 冲进化 | 副本「逻辑洞窟」/ 签到 D7 / 连胜 7 / 每日 claim |
| exp-candy-l | 经验糖 L | **+250** | 2500 | 中后期 Lv 30+ 推等级 | 连胜 14 (1) / 连胜 30 (3) — 别处暂无掉落 |

代码出处：`server/index.mjs` line 192-194 `localItemMeta`：
```js
'exp-candy-s': { ..., exp: 30 },
'exp-candy-m': { ..., exp: 100 },
'exp-candy-l': { ..., exp: 250 },
```

**与原始预期偏差（重要）**：
- 原文档建议经验值 50 / 200 / 1000，**实际是 30 / 100 / 250**。
- 沈喆设计意图：v1.0 期望玩家通过答题学习赚经验，不让糖果替代学习成长。所以糖果数值刻意调低。
- v1.1 装备 / 进化推出后，如果玩家反馈 250 EXP 太鸡肋，可考虑提升 L 糖到 500 但加价。

**用糖效率参考**（伙伴等级越高升级需求越大，糖果性价比随等级降低）：
- Lv 5 → 6 大约 100 EXP，1 个 M 糖即可
- Lv 20 → 21 大约 500 EXP，2 个 L 糖
- Lv 40 → 41 大约 2000 EXP，需要 8 个 L 糖 — 鼓励答题积累

---

## 三、进化道具【已实装：12 个进化石】

`game-logic.mjs` line 4 定义了 13 个 `evolutionItems`：

`fire-stone / water-stone / thunder-stone / leaf-stone / moon-stone / sun-stone / shiny-stone / dusk-stone / dawn-stone / ice-stone / dragon-scale / metal-coat / king's-rock`

v1.0 实际获取：
- 学习答题难度 ≥ 3，1/3 概率掉 `exp-candy-s` 之外，少量掉进化石（`game-logic.mjs` line 1218-1230 `rewardItems` 池）
- 不在商城卖（设计意图：避免氪金 P2W 进化）

效果：满足 `pet.evolution.requirement.item == 道具名` 时在进化面板消费。

---

## 四、装备系统【设计意图 — v2 上线，v1.0 仅占位】

`/api/equipment` 和 `/api/equipment/equip` 当前 503（`index.mjs` line 2435-2444）。设计稿如下，给韩明做接入参考。

### 4.1 9 个装备槽

| 槽位 | 中文 | 加成方向 |
|---|---|---|
| head | 头部 | HP / 防御 |
| body | 身体 | 防御 / 抗性 |
| hand | 手部 | 攻击 / 暴击 |
| foot | 脚部 | 速度 / 闪避 |
| neck | 颈部 | 特攻 / 特防 |
| ring-l | 左戒 | 暴击 |
| ring-r | 右戒 | 暴击伤害 |
| accessory | 饰品 | 综合 |
| charm | 护符 | 命中 / 抗异常 |

### 4.2 11 级稀有度

- T1 普通（白） → T11 神器（彩虹）
- 同槽位高级压低级，玩家通过副本掉装 + 商城精炼石升阶

### 4.3 典型装备示例（设计稿，伪 ID）

| 装备 ID | 槽位 | 稀有度 | 加成 | 获取 |
|---|---|---|---|---|
| eq-cap-novice | head | T1 | HP +5 | 新手副本 |
| eq-collar-amber | neck | T3 | 特攻 +8 / 命中 +3% | 学习路径通关 |
| eq-ring-thunder | ring-l | T5 | 暴击 +5% / 雷属性招式 +10% | 雷石副本 |
| eq-charm-aurora | charm | T7 | 抗烧 / 抗冻 / 抗麻 各 +20% | 限时活动 |
| eq-cloak-divine | body | T10 | 全属性 +15 / 受击反伤 5% | 终极副本 |
| eq-relic-genesis | accessory | T11 | 所有属性 +30 / 战斗复活 1 次 | 赛季奖励 |

---

## 五、获取金币的方式【已实装】

v1.0 玩家积累金币的渠道（`coins` 字段，`publicUser` 返回）：

| 来源 | 金币产出 | 代码位置 |
|---|---|---|
| 学习答题 - 答对一道 | +1（普通） / +3（难度 ≥ 3） | `game-logic.mjs` line 1193-1230 `applyAnswerRewards` |
| 连胜阶梯领取 | 当前 STREAK_TIERS coins = 0（**全 0**，可加） | `index.mjs` line 1846-1849 |
| 签到 7 天 | 全 0（道具为主） | `index.mjs` line 1907-1915 |
| 副本通关 | 主要发道具不发金币 | `game-logic.mjs` line 1166-1170 |
| PK 战斗胜利 | v1.5 战斗适配层会补 | `battleStats` 字段 |
| 监护人转账 | guardian-grant-coins ±100000 / 次 | `index.mjs` line 2293-2310 |
| 客服充值 | admin-topup（正数无上限） | `index.mjs` line 2361-2386 |

**与原始预期偏差**：连胜 + 签到的 `coins: 0` — 沈喆 v1.0 故意把金币产出锁死在答题，避免连胜「白送钱」。v1.1 商城开后再决策是否补连胜金币。

---

## 六、推荐购买顺序（玩家攻略 — 给 v1.1 商城落地后用）

| 阶段 | 伙伴等级 | 优先购买 | 理由 |
|---|---|---|---|
| 新手 | Lv 1-10 | 精灵球 ×5 + 经验糖 S ×3 | 多抓样本，糖糖渡过升级慢区 |
| 进阶 | Lv 10-30 | 超级球 ×3 + 经验糖 M ×3 | 捕获率 ×1.5 应对中级野外，M 糖冲进化线 |
| 后期 | Lv 30-50 | 高级球 + 经验糖 L + 装备 T3-T5 | 高难副本必备 |
| 终局 | Lv 50+ | 大师球（稀缺）+ T7+ 装备 + 精炼石 | 古代遗迹 / 传说捕获 |

---

## 七、待补 / v1.1 排队（设计 backlog）

1. **special-balls 决策**：11 个特殊球（dive/nest/timer/quick 等）是否接入 wildBallRules 做差异化？沈喆 v1.1 W1 决策。
2. **商城货架分类**：常驻 / 限时 / 稀缺 / 礼包。需要陆衡设计 UI。
3. **金币产出曲线**：连胜 + 签到补金币 vs 维持仅答题产出，待 v1.0 上线一周后看数据。
4. **小喇叭定价**：`small-horn` 已在 `localItemMeta`（line 195），世界频道日额超过 10 条后消耗 1 个。建议商城 50 金币 / 个。
5. **vitamins / stat-boosts 类**：items.json 里有 8-9 个 vitamins，效果未在 server 实装，v2 战斗系统配合上线。
6. **装备系统全量**：v2 主线，含 9 槽 / 11 稀有 / 精炼 / 强化 / 套装。

---

## 八、关联代码

| 文件 | 行号 | 内容 |
|---|---|---|
| `server/index.mjs` | 101 | `items = await loadJson('public/data/items.json')` |
| `server/index.mjs` | 191-196 | `localItemMeta` — 校园宠物自有道具元数据（含经验糖 + 小喇叭） |
| `server/index.mjs` | 204-224 | `itemView()` — 道具视图归一化（贴 sprite / effect / usable） |
| `server/index.mjs` | 342 | `starterBagRewards()` — 新手包 5 个精灵球 + 2-4 个随机非球道具 |
| `server/index.mjs` | 343 | `ballItem()` — 球类道具兜底 |
| `server/index.mjs` | 1845-1850 | `STREAK_TIERS` — 连胜阶梯奖励 |
| `server/index.mjs` | 1907-1915 | `SIGNIN_REWARDS` — 7 天签到奖励 |
| `server/index.mjs` | 2412-2432 | `/api/shop*` — v1.0 占位 503 |
| `server/index.mjs` | 2435-2444 | `/api/equipment*` — v2 占位 503 |
| `server/game-logic.mjs` | 4-5 | `evolutionItems / rewardItems` |
| `server/game-logic.mjs` | 32-37 | `wildBallRules` — 4 种球倍率 |
| `server/game-logic.mjs` | 416-427 | `catchChance()` — 捕获率计算 |
| `server/game-logic.mjs` | 477-510 | `attemptCatch()` — 捕捉判定主路径 |
| `server/game-logic.mjs` | 1150-1158 | `learningDungeons()` — 5 个学习副本 + rewardItem |
| `server/game-logic.mjs` | 1166-1170 | 副本通关奖励 |
| `server/game-logic.mjs` | 1193-1230 | `applyAnswerRewards()` — 答题奖励 |
| `public/data/items.json` | - | 250 个道具底库，含 cost 字段 |

---

## 九、本次校对结论（沈喆 + items.json 实际数据）

实际道具盘点：
- **精灵球**：standard-balls 5 个（poke / great / ultra / master / safari），special-balls 11 个 → 共 **16 种**，但 wildBallRules 只接入前 4 种
- **经验糖**：3 种（S / M / L），实际经验 30 / 100 / 250（**非** 50 / 200 / 1000）
- **进化石**：13 种（含 king's-rock，本是握持物，复用为进化触发）
- **装备**：0 件实装（v2 才上线）
- **其他**：v0 道具池约 230 件（vitamins / healing / held-items / 邮件 / 收藏品等宝可梦原版数据，v1.0 没用）

**结论**：v1.0 真正"在跑"的道具体系 = 4 球 + 3 糖 + 13 进化石 + 1 小喇叭（被引用未实装消耗）≈ **21 件核心 SKU**。商城和装备都是 v1.1/v2 排期。
