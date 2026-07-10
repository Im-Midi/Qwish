# v1.8 玩家功能批 · 发布说明

> 覆盖 2026-06-01 一整批 NG 指令（v11 交接之后）。作者：PM。
> 本批是**玩家侧功能 + 经济收口 + 协作模式确立**，落点集中在 app.js / index.mjs / star-shop / game-logic / creatures.json。
> ⚠️ 多人协作：本批后期确立「分工写作」铁律——PK / 抓捕 / 商城已有他人接手，PM 只做 additive / 独立模块，不擅改共享系统。

---

## 1. 抽卡系统（替代新手精灵球）
- 新手不再「开精灵球」→ 改**抽卡**；精灵球收服改 **7 种葫芦**（葫芦按品质对应稀有度门控）。
- 星辉商城新增**抽卡界面**，与装备商城**分开**：单抽 + ×10 连抽，翻牌动画按稀有度不同特效/音效。
- 只抽**未进化**精灵，按稀有度加权（越稀有越难，GACHA_RARITY_WEIGHT common:60/uncommon:25/rare:10/epic:4/legendary:1，game-logic.mjs:285）。
- **实时同步仓库**：`/api/gacha/pull` 返回 `user`，前端 `doGachaPull` 更新 `state.user` 免强刷（index.mjs:2930 / app.js doGachaPull）。

## 2. 稀有度单一真相（重要架构决策）
- **rarity 真相源 = `server/data/creatures.json`（物种）**，用户实例**从不存绝对 rarity**，只存 `rarityShift`（delta）。有效稀有度 = `clamp(物种档 + shift)`。
- normalizePet（normalize.mjs:208 白名单）+ 前端 `shiftRarityFront`（app.js:1511）双闸门。
- 命名统一中文：普通/精良/稀有/史诗/传说（common→legendary，传说最稀有）。`CREATURE_RARITY_ZH`（app.js:1505）。
- **修彩鳞蛇 bug**：`/api/pokemon` 列表端点漏传 rarity → 仓库全显「普通」。已在 index.mjs:1896 加 `rarity: merged.rarity`。
- 仓库精灵卡展示稀有度徽章。NG 拍板：精灵目录继续 JSON 不迁库不分页（1000+ 只但稀有度 <10 种，admin 编辑器已分页）。

## 3. 进化稀有度浮动
- 进化时 **1% 升档 / 1% 降档 / 98% 不变**。实例存 `rarityShift` 累加 delta，**物种 rarity 永不改**。
- 后端 `/api/evolve`（index.mjs:2956）roll + normalize.mjs:208 白名单；前端 `shiftRarityFront`。
- 进化形态用**独立 id 自带 rarity** → 进化可换稀有度无需改码。

## 4. 120 只精灵属性
- 按综合属性生成**身高/体重/特性**（脚本 `scripts/gen-creature-attributes.mjs`）。
- **特性带文字说明**，原创命名无任天堂 IP，格式「名称：说明」（中文冒号）。共 **63 个不重复特性**。详情页已展示。

## 5. 63 特性 → 真实战斗逻辑（本批末尾，独立模块）
- 新建 **`server/ability-effects.mjs`**：63 特性 → `ABILITY_EFFECTS` 表 + 7 纯函数 hook（buildAbilityProfile / abilityStartMods / abilityOutgoingMult / abilityIncomingMult / abilityTurnHeal / abilityFatalGuard / petAbilityNames）。node --check + 冒烟测试全过。
- **33 个现在就能完整生效**（增伤/减伤/残血爆发/濒死保命/回血）；**30 个需引擎扩展**（异常/闪避/先制/反伤），带完整 spec + `approx` 不破坏平衡的近似。
- **未改对战核心**（resolveUserBattle/resolveWildBattle 归 PK 的人）。接入指南 → `docs/ABILITY_BATTLE_INTEGRATION.md`，5 处接入点各 1~2 行。**待 PK 负责人接入。**

## 6. 宠物放生（本批末尾，additive 新功能）
- 后端 **`POST /api/pokemon/release`**（index.mjs:2982）：二次确认（body `confirm:true` 兜底）、放生得 = 该宠物等级 的 exp 给出战精灵、`user.releaseCount` 每满 100 奖 1 金币。
- 前端：仓库详情面板底部 🕊️放生按钮 → 两段 confirm 二次弹框 → `coinReward>0` 播 combo 音效。`window.openReleaseDialog`（app.js:1709）。CSS `.btn-release` 默认中性 hover 转红防误触。

## 7. 金币经济收口
- **金币 = 充值，1:1 硬通货**。游戏内**唯一产出 = 知识天梯每答对 100 题给 1 金币**（+combo 音效，knowledge-ladder.mjs:1688）。其他途径全砍。
- 商城**金币售卖**：1 元 1 币，档位 1/10/30/50/100 + 自定义 Number 输入（star-shop.mjs COIN_PRICE_CNY=1）。
- 商城**套装折叠**：400×400 展示卡，点击展开详情。
- **后台发金币**：admin 用户管理加「💰金币」操作 → `/api/admin/users/:id/grant-coins`（±100000，audit）。给 admin 发了 10000（脚本 `scripts/grant-admin-coins.mjs`）。
- 金币道具化（背包可见 + 好友赠送）= **Plan B 推荐但未做**，待 NG 确认。

## 8. 改名卡
- 用户名默认**不可改**，需**改名卡**（10 元/张，星辉商城）。新注册送 1 张（register hook，bag rename-card）。items.json:2263 id=251。

## 9. 杂项
- 删「野外捕捉 v2 新版精灵」勾选框（v1 宝可梦资源已无，现 v2 即 v1）。
- 修错题音效（answers 改回原生 `new Audio` + 首次交互解锁）。
- 删每海岸「47/50」冗余进度显示。
- 前端左侧栏「后台」管理项全删 → 合并进真 `/admin`。
- 精灵管理升级为**完整资源编辑器**：修 types 清数据 bug（前端 18 英文 key 对齐 ALLOWED_TYPES）、加 DELETE、加 4 字段（身高/体重/特性/分类）、进化编辑。
- Logo/icon → `/assets/ui/qiwsh-icon.png`（**注意拼写 qiwsh，i/w 互换，不是 qwish**）。
- poke 命名清理 **A 类**（玩家可见资产）完成；**B 类**（内部标识符/函数名）作技术债保留。

## 验证 & 注意
- 所有改动 Read/Grep 核验落盘；新模块/新函数 node --check 通过。
- **sandbox bash `node --check` 在 mount 滞后时会报假 SyntaxError**（截断在不相关行），Read 工具是权威（第 18 坑）。本批 index.mjs/app.js 多次触发，均为假象。
- app.js 是**高频协作文件**：Edit 报「modified since read」= 别人在同时改 = 协作冲突信号，立即停手记录（仓库稀有度筛选小按钮的 app.js 半边即因此未落，CSS 已落）。
