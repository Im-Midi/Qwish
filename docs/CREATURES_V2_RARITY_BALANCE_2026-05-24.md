# 第二版精灵（99-120）四维度重平衡方案

**作者**：沈喆（数据 + 战斗）
**日期**：2026-05-24
**最后更新**：2026-05-24（追加 99/100，NG 换图触发）
**任务来源**：NG 一句话指令
**PM**：张策

> 2026-05-24 追加说明：NG 在 New_pet/creatures/ 暂存换了 99 和 100 的新图（鸭嘴兽 + 海牛幼崽），新图与旧设定（嫩苗牛 grass / 金鳞龙 dragon）完全不符。按 NG"换图=重做"指令，99/100 也并入 v2 稀有度梯度。**1-98 老 pokemon 一概不动**。

---

## NG 原始指令（一字不漏）

> "现在将第二版新宠物的稀有度和属性进行排序，越稀有的宝宝其属性越强悍，也会拥有更强悍的技能。出现的概率也越低，抓捕的概率也越低"

**翻译成四维度联动**：rarity → baseStats → moves → encounterWeight + catchRate。

---

## 一、核心架构变更（重要）

### 改前：rarity 字段不被战斗 / 遭遇系统读取

`server/game-logic.mjs` 中的 `pokemonEncounterTier(pokemon)` 函数原本按 **totalStats** 推断 tier：

| 门槛 | tier |
|---|---|
| ≥660 | legendary |
| ≥580 | epic |
| ≥500 | rare |
| ≥405 | uncommon |
| <405 | common |

而 NG 给的 v2 精灵 baseStats 目标区间是 260-540，**全部低于 405 门槛**，会被误判为 common。

### 改后：rarity 字段为真相源（沈喆 2026-05-24）

`pokemonEncounterTier` 升级判定顺序：

1. `isLegendary / isMythical` flag（最高优先）
2. **`creature.rarity` 字段**（v1.5.1 新增：v2 精灵必走此路径）
3. 老 pokemon 走 totalStats 门槛回落（兼容性保留）

代码位置：`D:\pet-paradise\pet-paradise\server\game-logic.mjs:129-146`

效果：creatures.json 的 `rarity` 字段直接决定 encounterWeight + catchRate（通过 `encounterTierRules` 表）。

### encounterTierRules（未改动，仅在此列出供 NG 验收）

| rarity | weight | baseCatch |
|---|---|---|
| common | 100 | 0.62 |
| uncommon | 45 | 0.48 |
| rare | 16 | 0.32 |
| epic | 5 | 0.18 |
| legendary | 1 | 0.06 |

注：weight 是相对权重（不是绝对概率），各区域再乘 `tierWeights` 倍率（如古代遗迹 legendary×1.1，初心草地 legendary×0.2）。

---

## 二、22 只精灵新分配（按稀有度降序，含 99/100）

### LEGENDARY（3 只，传说级，总和 505-525）

| ID | 名称 | types | 总和 | 主属性 | 设计理由 |
|---|---|---|---|---|---|
| 119 | 蛋白海星 | water + fairy | **525** | spA 125, hp 100, spD 100 | 七色蛋白石+永不停笑，水/妖精双稀有 type，视觉传说级 |
| 101 | 幽光葫灯 | ghost + fire | **510** | spA 115, spD 92, hp 85 | ghost+fire 双稀缺组合，夜光紫鬼火，氛围拉满 |
| 107 | 流沙时漏 | ground + ghost | **505** | spd 110, spA 100, atk 95 | ground+ghost 罕见组合 + 时间操控设定，速攻双攻型 |

### EPIC（5 只，史诗级，总和 460-475）

| ID | 名称 | types | 总和 | 主属性 | 设计理由 |
|---|---|---|---|---|---|
| 105 | 炼魂魔釜 | poison + fire | **475** | def 95, spA 95, spD 82 | poison+fire 罕见组合，巫师遗物，特攻坦克型 |
| 103 | 香茗瓷童 | water + steel | **470** | atk 98, hp 85, def 80 | 青花瓷文化质感，水+钢防御物攻型 |
| 120 | 天鹅指猴 | dark + normal | **465** | atk 105, spd 100 | 黑天鹅绒毛 + 长指猴，物攻速攻型 |
| **100** | **星纹海牛幼崽** | **water + fairy** | **465** | **hp 110, spD 100, def 80** | **NG 换图：圆润蓝紫海牛幼崽 + 星点斑纹，妖精质感，高血特防坦克型** |
| 117 | 珍珠海蛞蝓 | water + fairy | **460** | spA 110, spD 95 | 粉紫触手嵌珍珠，特攻型 |

### RARE（7 只，稀有级，总和 395-425）

| ID | 名称 | types | 总和 | 主属性 | 设计理由 |
|---|---|---|---|---|---|
| 110 | 精灵画板 | normal + fairy | **420** | spA 95, spD 78 | 颜料活画特攻型 |
| 111 | 棱镜甲 | rock + fairy | **415** | def 108, spD 80 | 防御特化，蜷成折光蛋 |
| 102 | 秘语书灵 | psychic + dark | **410** | spd 90, spA 88 | 速攻特攻 |
| **99** | **溪川鸭嘴兽** | **water + normal** | **425** | **spd 88, atk 80, hp 70** | **NG 换图：鸭嘴兽（哺乳产卵生物罕见）配蓝斑尾，水栖灵巧，速攻物攻型** |
| 104 | 金摆时灵 | steel + psychic | **405** | hp 92, spD 82, def 75 | 高血+特防 坦克 |
| 112 | 星辰貘 | dark + psychic | **400** | spA 88, spD 78 | 吃噩梦设定，特攻 |
| 116 | 晶羽水熊 | bug + ice | **395** | def 90, spD 82 | 物防+冰晶护甲 |

### UNCOMMON（4 只，少见级，总和 340-365）

| ID | 名称 | types | 总和 | 主属性 | 设计理由 |
|---|---|---|---|---|---|
| 109 | 喜乐小丑 | fairy + fighting | **365** | def 82, atk 72 | 杂耍灵活闪避 |
| 108 | 雪魂水晶 | ice + fairy | **355** | spd 85, spA 68 | 薄霜祝福速攻 |
| 115 | 梦境土豚 | psychic + fairy | **345** | spA 72, spD 68 | 收集梦境 |
| 106 | 棱晶方灵 | rock + ice | **340** | def 70, spD 68 | 立方冰晶 |

### COMMON（3 只，常见级，总和 285-305）

| ID | 名称 | types | 总和 | 主属性 | 设计理由 |
|---|---|---|---|---|---|
| 113 | 余烬尾兽 | fire + normal | **305** | atk 62, spd 64 | 小袋食蚁兽+小火星，新手友好 |
| 114 | 珊瑚蝠鲼 | water + rock | **290** | def 68 | 海岸礁石幼崽 |
| 118 | 翡翠鼹鼠 | ground + grass | **285** | atk 68, def 55 | 黑绒小鼹鼠 |

---

## 三、维度 3（技能强度）现状 + 阻塞

### 现状
- `server/data/creature-moves.json` 库 110 个招式齐全（BP 30-120 + 副效果），按 18 个 type 分组。
- **战斗循环没接此库**：`game-logic.mjs` 的 `moveCatalog` 只硬编码 10 个 BP 40-50 的招式（fire / water / grass / electric / rock / ground / flying / psychic / normal），缺 ghost / dark / poison / ice / fairy / steel / bug / dragon / fighting 八个 type 的招式。

### 实际效果
- 维度 3（"越稀有技能越强"）**通过 baseStats 间接体现**：战斗伤害公式 `attack × move.power / 500`，attack 越高伤害越高 → 高稀有精灵自然更强。
- legendary（spA 100-125）vs common（atk 60-68），同招式下伤害差 ~2 倍。

### 阻塞 → 派给 PM 决策

需要新建任务：**陆衡 / 许斌扩 moveCatalog 接入 creature-moves.json 库**，让 ghost / dark / fairy 等 type 的精灵能用上 80-120 BP 高强招式。否则蛋白海星（spA 125）仍只能用 `tackle` 撞击 / `water_gun`（BP 40）。

技术建议：把 `moveCatalog` 改成"从 creature-moves.json 动态加载"，按 `level` 解锁分级。这是战斗系统重构，超出当前任务范畴。

---

## 四、技术变更清单

### 1. `server/game-logic.mjs`
- 函数 `pokemonEncounterTier` 升级：rarity 字段优先于 totalStats（兼容老 pokemon）

### 2. `server/data/creatures.json`
- 第二版 20 只精灵（101-120）的 `baseStats` + `rarity` 全部按上表重写
- **2026-05-24 追加**：99（嫩苗牛→溪川鸭嘴兽 rare）、100（金鳞龙→星纹海牛幼崽 epic）重写
- 文件总大小约 2468 行，JSON 结构未变
- **1-98 老 pokemon 一概未动**

### 3. `server/data/creature-moves.json`
- **未改动**（库已齐全，等接入战斗循环）

---

## 五、NG 验收方式

### 5.1 直观验收（推荐）
1. NG 重启 server
2. 进**初心草地**野外打 30 次
3. 应该看到：
   - 主要遇到 common（余烬尾兽 / 珊瑚蝠鲼 / 翡翠鼹鼠，~70%）
   - 偶尔 uncommon（梦境土豚 / 雪魂水晶等，~25%）
   - 极少 rare/epic（<5%），legendary 几乎遇不到
4. 进**古代遗迹**打 30 次
5. 应该看到：
   - rare/epic 显著增加（~40%）
   - **legendary** 约 5-10% 出现概率（蛋白海星 / 幽光葫灯 / 流沙时漏）
6. 抓捕：legendary 即使虚弱仍只有 ~6% 基础捕获率（需消耗高级球）

### 5.2 数据验收（让柯林跑）
- 验证 creatures.json JSON parse 不挂
- 验证 `weightedEncounterPool(creatures, seed, 'ruins')` 返回 legendary tier 标注正确
- 验证 weight × tierMultiplier 与 encounterTierRules 表一致

### 5.3 预期回归风险
- v1 精灵（1-100）原本走 totalStats 路径，**不受影响**（无 rarity 字段或 rarity 字段不在 encounterTierRules 内时 fallback 到原逻辑）
- 唯一风险：v1 精灵若已存在 rarity 字段会覆盖老门槛。需要柯林确认（应该没有，creatures.json v1 应该是 PokeAPI 同步过来的，无 rarity 字段）

---

## 六、Sandbox JSON parse 验证（已知坑）

修改完后用 `python3 -c "import json; json.load(open(...))"` 验证 JSON parse 报 `line 2465` 错误。
经 Windows 端 Read 验证：Windows 端文件 2468 行完整闭合（`]` `}` 正常），sandbox mount 仅 2464 行。

**结论**：sandbox mount 滞后（Windows 坑 #4，已记录在 MEMORY），**非真实 JSON 错误**。等 mount 同步后即可。

建议 PM 让柯林在 NG 重启 server 后跑一次 `node -e "require('./server/data/creatures.json')"` 在 Windows 端直接验证（绕过 sandbox）。

---

## 七、PM 后续 action items

1. **立即**：通知 NG 重启 server，按 5.1 验收
2. **本周**：派陆衡/许斌评估 moveCatalog 扩展（让 ghost / dark / fairy / steel 等高稀有 type 用上高 BP 招式）
3. **可选**：柯林写 unit test 锁住 v2 精灵 rarity 配比（3/4/6/4/3）防止后续误改
