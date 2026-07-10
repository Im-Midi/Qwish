# Pet Paradise Wave3 product / architecture coordination plan

角色：architect/product
日期：2026-05-22
范围：只更新 Wave3 路线图、验收标准与风险清单；不改业务代码；不 git commit；运行时禁止远程 API；不引入重型框架。

---

## 0. Wave3 总目标

Wave3 不再以“再加几个孤立功能”为目标，而是把 Wave2 已经落地的能力串成 4 条可验收闭环：

```text
1. co-op 副本闭环：邀请 -> 接受/加入 -> 开始 -> 双方各自完成 -> 团队结算 -> 历史/状态可回看。
2. 好友 PK 闭环：发起 PK -> deterministic replay -> 奖励/冷却 -> history 列表 -> 动画化 replay 回看。
3. 用户资产数据闭环：users JSON fallback -> user_inventory_items/user_pokemon/user_pokedex_entries -> runtime 读写 -> consistency check。
4. 后台运营闭环：/admin 独立 dashboard -> MySQL 题库真实 1000 展示 -> 权限/XSS -> 移动端最小可用。
```

Wave3 的架构原则：

- 保持 Express + 原生 ESM + 本地资源，不引入 React/Vue/Next/ORM/WebSocket。
- API response shape 向后兼容，新增字段必须 optional。
- JSON store 继续作为开发/测试 fallback；MySQL store 逐步成为生产态数据源。
- 用户资产写入必须可审计、可回滚、可一致性检查。
- 儿童学习场景中，PK/副本只给正向反馈，不惩罚好友资产。
- UI 紧凑化优先做“信息架构和组件规则”，不要通过堆阴影/动效制造复杂度。

---

## 1. 当前基线

已完成/可依赖：

- 好友 PK：`POST /api/battle/friend`，已包含好友权限、冷却、奖励、history 写入和 audit。
- PK history：`GET /api/battle/history?scope=friend&page=&pageSize=`，返回 battles、summary、pagination。
- 前端好友中心已有 PK history / Replay smoke 通过，QA 记录中无阻塞失败。
- co-op 副本后端已有 `coopDungeonSessions` / `coop_dungeon_sessions` 和 `/api/coop/dungeons/sessions*` 系列接口草案。
- MySQL schema 已有 `battle_history`、`coop_dungeon_sessions`、`user_inventory_items`、`user_pokemon`、`user_pokedex_entries`、question bank 表。
- `/admin` 已有独立 `public/admin.html`、`public/admin.js`、`public/admin.css`，dashboard 会读取 `/api/health`、`/api/admin/summary`、`/api/admin/question-bank/summary`。
- QA Wave2 报告显示：`npm test` 85/85，通过 `npm run mysql:check:questions`，5 科题库均达到 1000 approved/total。

仍需 Wave3 收口：

- co-op 前端体验和“结算闭环”不足：用户需要能在前端发起、接受、开始、提交/完成、查看结算和历史状态。
- PK replay 目前偏只读数据展示，需要更明确的逐回合动画、回放控制和 history 列表体验。
- MySQL runtime 对 `user_pokemon` / `user_pokedex_entries` 的读写正规化仍不够完整，`saveMysqlDb()` 仍有快照式全量重写风险。
- `/admin` 题库 1000 在命令行已验证，但 dashboard 需要在 DATA_STORE=mysql 时真实展示每科 1000，并清楚标注当前数据源。
- UI 仍需继续压缩下拉/卡片高度，统一浅底深字、深底浅字，优化移动端操作密度。

---

## 2. Wave3 模块边界

```text
Browser app: public/app.js + public/styles.css
  ├─ Home：今日目标、伙伴状态、下一步 CTA
  ├─ Learning：训练、学习地图、单人副本、co-op 入口
  ├─ Partner：我的伙伴、图鉴、背包轻入口
  ├─ Explore：野外遭遇、捕捉、野外战斗
  ├─ Social / Me：好友、PK history、私信、co-op 邀请状态
  └─ Admin link：仅 admin 可见，跳转独立 /admin

Admin app: public/admin.html + public/admin.js + public/admin.css
  ├─ session / permission guard
  ├─ system health / counts
  ├─ question bank 1000 readiness
  └─ users/schools/chat/question modules later

Express API: server/index.mjs for now
  ├─ auth/session middleware
  ├─ battle APIs
  ├─ coop dungeon APIs
  ├─ user domain APIs: inventory / pokemon / pokedex
  ├─ learning/question APIs
  └─ admin APIs

Storage
  ├─ JSON store：fallback, tests, local smoke
  └─ MySQL store：question bank + normalized user domain tables + battle/coop history
```

Wave3 可以继续在 `server/index.mjs` / `public/app.js` 内小步推进，但每个新增函数都要围绕上述边界命名，避免继续扩散隐式全局状态。

---

## 3. Roadmap 与验收

### 3.1 P0：co-op 副本前端体验和结算闭环

目标：把已有 co-op 后端能力产品化，不做实时多人、不做 WebSocket；使用“异步协作副本”模型。

推荐用户流程：

```text
Host:
  学习/副本页 -> 选择副本 -> 邀请好友 -> 等待对方加入 -> 开始 -> 完成自己的题目 -> 等待队友 -> 结算

Partner:
  我的/好友/副本入口看到邀请 -> 接受/加入 -> 完成自己的题目 -> 查看团队结算
```

API 基线：

```http
GET  /api/coop/dungeons/sessions
POST /api/coop/dungeons/sessions
GET  /api/coop/dungeons/sessions/:id
POST /api/coop/dungeons/sessions/:id/join
POST /api/coop/dungeons/sessions/:id/cancel
POST /api/coop/dungeons/sessions/:id/start
POST /api/coop/dungeons/sessions/:id/results
```

前端必须沿用已有 `/api/coop/dungeons/sessions*` 接口族；不要另起一套 `/api/dungeon-runs*` 平行 API。

前端验收：

- 学习/副本页有“和好友一起挑战”区块，显示可邀请好友、进行中、已完成/已过期。
- 只能邀请 accepted friend；没有好友或双方无 active pet 时显示可理解空状态。
- 邀请卡显示：好友名、副本名、状态、剩余时间、主操作按钮。
- Partner 看到邀请后能 join；Host 能 cancel；双方 join 后才能 start。
- 每个参与者只能提交自己的完成结果；不能替好友提交。
- 两人都完成后显示结算：双方正确数/总数、团队评价、各自奖励、完成时间。
- 结算后状态可在 history 中回看，不因刷新丢失。
- 移动端 375px 无横向滚动；主按钮高度 >= 44px；长好友名不撑破卡片。

后端验收：

- 非好友邀请返回 403。
- 邀请过期后 join/start/results 返回 410 或明确错误。
- cancelled/completed session 不能重复 start/results。
- 只有参与者能 GET session。
- 奖励只写当前提交/领取用户自己的账户，不写好友资产。
- JSON store 与 MySQL store 返回同等 session view shape。
- audit 记录 invite/join/cancel/start/results/complete 摘要，不记录完整题目正文或敏感信息。

建议测试：

```bash
node --check server/index.mjs
node --check public/app.js
npm test
```

风险：中高。已有后端基础，但涉及状态机、权限、过期和奖励。必须优先补测试，再做 UI polish。

---

### 3.2 P0：好友 PK replay 动画化与 history 列表体验

目标：让 PK 不只是一次 API 结果，而是能从 history 进入、逐回合回看、理解胜负和奖励的轻量动画体验。

API 基线：

```http
GET /api/battle/history?scope=friend&page=1&pageSize=20
POST /api/battle/friend
```

推荐前端状态：

```js
state.friendBattleHistory = {
  battles: [],
  summary: { total, wins, losses, draws },
  pagination: { page, pageSize, total, pageCount },
  selectedBattleId: null,
  replay: { playing: false, turnIndex: 0, speed: 1 }
}
```

History 列表验收：

- 好友中心或“我的/社交”页展示 PK summary：总场次、胜/负/平、最近一场时间。
- 列表分页或“加载更多”使用 `pagination`，不一次性渲染无限历史。
- 每条 history 显示：时间、对手、胜负/平局、双方出战伙伴、奖励摘要、Replay 按钮。
- 空状态显示“和好友来一场切磋后会出现在这里”。
- 第三方用户无法看到 A/B 的 history。
- 429 cooldown 展示剩余时间和下次可挑战时间，不显示技术错误。

Replay 动画验收：

- 点击 Replay 后进入只读 replay 面板，不提供喂养、训练、设 active、修改好友宠物等动作。
- 支持逐回合播放：上一回合、下一回合、自动播放/暂停、重播。
- 每回合展示 actor、move、damage、effectiveness、双方 HP bar 变化和文本 log。
- 如果历史数据 turns 为空或缺字段，仍显示双方初始/最终结果和“本场无逐回合明细”的降级文案，不抛 JS error。
- 遵守 `prefers-reduced-motion`：关闭自动动画或改为即时切换。
- 移动端 replay 面板不横向滚动，HP bar 和日志可读。

后端验收：

- `POST /api/battle/friend` 不修改 opponent pokemon level/exp/friendship/bag。
- cooldown 只影响同一好友 pair，不影响挑战其他好友。
- reward 对 challenger 可见；history 中 reward 只展示摘要。
- `battle.turns` 大 payload 需要有上限或只保存必要 replay 字段，避免 history 无限膨胀。

风险：中。主要风险是历史数据 shape 兼容和动画状态复杂度；不要为了 replay 引入 animation library。

---

### 3.3 P1：user_pokemon / user_pokedex_entries runtime 正规化

目标：让 MySQL 模式下用户伙伴和图鉴不再只是 users JSON 的影子表，而是逐步成为 runtime 可读写来源，同时保留 JSON fallback。

当前表：

```text
user_inventory_items(user_id, item_id, item_key, display_name, category, qty, ...)
user_pokemon(instance_id, user_id, pokemon_id, nickname, level, exp, friendship, active, source, ...)
user_pokedex_entries(user_id, pokemon_id, seen, caught, first_seen_at, first_caught_at, ...)
```

Wave3 推荐顺序：

```text
Step 1：mapper safety
  - legacy user -> inventory/pokemon/pokedex rows
  - rows -> legacy public user shape
  - pure function tests，不访问 DB

Step 2：loadMysqlDb read path
  - users JSON 仍是 core profile/auth source
  - bag 优先由 user_inventory_items 聚合
  - pokemon 优先由 user_pokemon 聚合
  - pokedex 优先由 user_pokedex_entries 聚合
  - 缺表/缺行 fallback users JSON

Step 3：saveMysqlDb write path
  - 不再全量 DELETE 所有 normalized tables 后重插
  - 至少按 user 粒度 upsert
  - qty <= 0 不保留可见 row

Step 4：hot route repository 化
  - open starter ball
  - bag use
  - wild encounter seen
  - wild catch caught + add pokemon + consume ball
  - active pet switch / evolution

Step 5：consistency check
  - 比较 users JSON 与 normalized 聚合 shape
  - 只输出计数和 row id，不输出密码 hash、私信、完整错题正文
```

验收：

- JSON store 下 `publicUser(user).pokemon/bag/pokedex` shape 不变。
- MySQL store 下注册、开球、答题奖励、使用道具、野外 encounter、捕捉、进化后，normalized tables 与 users JSON 一致。
- `user_pokemon.instance_id` 对齐 legacy `pokemon[].instanceId`，允许同一 user 多只同 species。
- 单用户最多一个 active pet；短期用事务内 unset/set，generated unique column 可后做。
- `user_pokedex_entries` seen/caught 只能递增，不因快照覆盖回退。
- 好友只读接口不暴露可交互字段。
- consistency check 能发现：bag qty 不一致、active pet 多于一个、pokedex caught 在 JSON/table 不一致。

建议测试：

```bash
npm test
DATA_STORE=mysql npm run mysql:setup
DATA_STORE=mysql npm test
npm run mysql:smoke
```

风险：高。涉及资产一致性和回滚；禁止一次性删除 users JSON 字段，禁止先改大路由再补 mapper 测试。

---

### 3.4 P0：/admin MySQL 模式 dashboard 真实题库 1000 展示

目标：让管理员打开 `/admin` 时能明确看到当前数据源和 5 科题库 readiness；在 MySQL 模式下真实展示每科 1000 approved/total。

API 基线：

```http
GET /api/health
GET /api/admin/summary
GET /api/admin/question-bank/summary
```

Dashboard 验收：

- 页面顶部明确显示 `dataStore: json|mysql`。
- MySQL 模式下 5 科卡片都显示 subject name、approved count、total count、enabled template count/material count。
- 每科达到 1000 时显示 ready 状态；不足时显示 warning 和缺口数量。
- JSON 模式下不要伪装成 MySQL 1000，显示“本地 JSON 题库 / 非 MySQL readiness”。
- `/admin` 未登录或普通用户打开时不加载 summary/question-bank 数据；显示登录/权限不足。
- 所有动态字段 escape：subject display name、错误信息、username、school name、question prompt。
- 375px 移动端 card 单列可读，按钮/链接可点击。

后端验收：

- `/api/admin/question-bank/summary` 必须 requireAdmin。
- DATA_STORE=mysql 时 summary 从 MySQL question tables 统计，不依赖 JSON 文件数量。
- 统计失败时返回明确错误，前端显示“无法读取题库状态”，不白屏。
- 不在 admin summary 中暴露完整题目正文或答案解析。

建议验证：

```bash
npm run mysql:check:questions
DATA_STORE=mysql npm run mysql:smoke
node --check public/admin.js
```

风险：中。主要风险是 JSON/MySQL 环境切换导致 dashboard 文案误导；必须把 dataStore 和统计来源展示清楚。

---

### 3.5 P0：UI 紧凑化继续推进

目标：减少下拉、压缩卡片高度、修复深浅对比、提高移动端操作效率，但不牺牲可读性和点击区域。

全局规则：

```text
- 主导航移动端最多 5 个一级入口。
- 低频入口放页面内 quick actions、details 或二级卡片，不再堆长下拉。
- 卡片内只保留一个 primary CTA；说明文案默认 1-2 行。
- 白底卡片使用深色文字；深底卡片使用浅色文字。
- 移动端按钮/主要点击区 >= 44px，高频选择优先用 chips/segmented control。
- 动效必须支持 prefers-reduced-motion。
```

重点页面验收：

1. 学习/副本页
   - 今日训练、学习地图、单人副本、co-op 副本不互相抢主 CTA。
   - 开始答题 2 次点击内完成。
   - co-op 邀请列表不使用长 select 作为主要入口；好友选择可用紧凑卡片/chips。

2. 好友/PK 页
   - 好友列表、私信、PK、PK history 分区清楚。
   - PK history 列表每条高度可控，Replay 展开后才显示回合详情。
   - cooldown/reward 文案不挤压好友卡主信息。

3. 伙伴/背包/图鉴
   - 伙伴卡移动端一行 2 张或紧凑列表，详情使用 inline panel/bottom sheet。
   - 背包 item card 保留 sprite、名称、qty、主操作；长 effect 放 details/info。
   - 图鉴 seen/caught/unknown 视觉区别明显。

4. Admin
   - dashboard card 高密度但可读，不使用儿童主应用岛屿背景。
   - 表格在移动端变 card list，避免横向滚动。

静态/手动验收：

- 375、390、768、1280 宽度无横向滚动。
- 首页、学习、好友 PK replay、背包、图鉴、/admin 抽查浅底深字/深底浅字。
- 控制台无 JS error。
- 长中文用户名、长题目 prompt、长道具 effect 不撑破布局。

风险：中。UI 紧凑化容易“只缩小不重组”，导致可点击性下降；必须以任务完成路径和 QA checklist 验收。

---

## 4. Backend / Frontend / QA / Product 分工建议

### Backend Wave3-B1：co-op 状态机与测试

文件：`server/index.mjs`、`test/api.test.mjs` 或新增 `test/coop-dungeon.test.mjs`

任务：

1. 固化 co-op session 状态：invited -> joined -> active -> completed / expired / cancelled。
2. 覆盖非好友、过期、重复 start、重复 results、非参与者访问。
3. 结算只奖励当前用户自己的账户；好友资产不变。
4. JSON 与 MySQL store 都能保存和读取 session view。

验收：`npm test`，必要时 `DATA_STORE=mysql npm test`。

### Backend Wave3-B2：normalized pokemon/pokedex runtime

文件：`server/index.mjs`、`scripts/migrate-db-json-mysql.mjs`、`scripts/mysql-smoke.mjs`、可选 `server/repositories/mappers.mjs`

任务：

1. 抽 pure mapper，先测试 legacy -> rows -> legacy。
2. MySQL load path 聚合 `user_pokemon` / `user_pokedex_entries`。
3. MySQL save path 避免全局 DELETE 重插，至少 user 粒度 upsert。
4. smoke 覆盖 open-ball、wild catch、pokedex seen/caught。

验收：`npm test`、`DATA_STORE=mysql npm run mysql:smoke`。

### Backend Wave3-B3：admin question bank readiness

文件：`server/index.mjs`、`public/admin.js`、`test/api.test.mjs`

任务：

1. 确认 `/api/admin/question-bank/summary` 在 MySQL 模式读取真实 question tables。
2. 返回每科 approved/total/readiness/dataStore。
3. 普通用户/未登录 401/403。
4. 错误时不泄露 SQL 细节。

验收：`npm run mysql:check:questions`，admin API permission tests。

### Frontend Wave3-F1：co-op UI

文件：`public/app.js`、`public/styles.css`

任务：

1. 在学习/副本页新增 co-op panel。
2. 渲染 invited/joined/active/completed/expired/cancelled 状态。
3. 支持邀请好友、join、cancel、start、results/complete。
4. 结算卡展示双方结果和各自奖励。

验收：`node --check public/app.js`，移动端 375px 手动 smoke。

### Frontend Wave3-F2：PK history + replay animation

文件：`public/app.js`、`public/styles.css`

任务：

1. 把 history summary/list 做成稳定组件。
2. Replay 面板支持逐回合 controls。
3. 缺 turns 时降级展示结果。
4. respect `prefers-reduced-motion`。

验收：好友 PK 后双方都能看到 history；Replay 无 JS error；非参与者无记录。

### Frontend Wave3-F3：admin dashboard + compact UI

文件：`public/admin.js`、`public/admin.css`、`public/styles.css`

任务：

1. Admin dashboard 明确展示 dataStore 和 5 科 readiness。
2. JSON/MySQL 文案区分。
3. 修复浅底/深底 token 继承。
4. 背包、好友、学习卡片继续压缩高度。

验收：/admin、首页、学习、好友、背包 375px smoke。

### QA Wave3-Q1：co-op 回归矩阵

场景：

- A/B 好友，C 非好友。
- A 邀请 B，B join，A start，双方完成，结算可回看。
- A 邀请 C 返回 403。
- 过期 invite 不能 join。
- 非参与者 C 不能 GET session。
- JSON/MySQL store shape 对齐。

### QA Wave3-Q2：PK replay 矩阵

场景：

- A/B 好友 PK 后双方 history 可见。
- C 不可见 A/B history。
- cooldown 触发 429 且前端显示剩余时间。
- Replay turns 正常时逐回合播放；turns 为空时降级不报错。
- 对方 pet 资产不变。

### QA Wave3-Q3：admin MySQL 1000 矩阵

场景：

- `npm run mysql:check:questions` 通过。
- DATA_STORE=mysql 打开 `/admin`，5 科均显示 1000 readiness。
- DATA_STORE=json 打开 `/admin`，明确显示 JSON/local，不误报 MySQL readiness。
- 未登录/普通用户 `/admin` 无敏感数据。
- XSS 字段按文本显示。

### QA Wave3-Q4：UI 紧凑/可访问矩阵

设备宽度：375、390、768、1280。

检查：

- 无横向滚动。
- 主操作按钮 >= 44px。
- 浅底深字、深底浅字。
- 长中文文本不溢出。
- `prefers-reduced-motion` 下 replay/co-op 结果不过度动画。

### Product Wave3-P1：文案与规则确认

需要产品确认：

- co-op 结算奖励：EXP、friendship、道具、徽章进度各给多少。
- co-op 过期时间默认 60 分钟是否合适。
- PK cooldown 当前 60 秒是否继续，还是调整到 5 分钟。
- PK reward 是否每日上限，history 中如何展示“今日已达上限”。
- `/admin` 题库 readiness 是否以 approved=1000 为 ready，还是 total=1000 即 ready。

---

## 5. 风险清单

| 风险 | 等级 | 触发点 | 规避 |
| --- | --- | --- | --- |
| co-op 状态机不严谨 | 高 | 重复 start/results、过期 join、非参与者访问 | 先补状态机单测；状态变更集中在少量 helper 内 |
| 好友资产被误改 | 高 | PK/co-op 奖励结算同时读写双方用户 | 明确只奖励当前用户；测试 opponent/partner 资产不变 |
| MySQL normalized 与 users JSON 不一致 | 高 | saveMysqlDb 全量删除重插、并发写覆盖 | 保留 fallback；user 粒度 upsert；consistency check |
| Replay payload 膨胀 | 中 | 每场保存完整 turns/log，大量 history | 限制 replay 字段和 history pageSize；summary 与 detail 分层 |
| Admin dashboard 误导 | 中 | JSON 模式显示本地题库，却被认为 MySQL 1000 ready | UI 明确 dataStore；readiness 标注统计来源 |
| XSS | 高 | admin/question/friend/chat 动态内容拼 HTML | 所有动态字段 escape；QA 注入测试 |
| UI 过度压缩 | 中 | 卡片高度降低但按钮太小、信息难懂 | 保持 44px 点击区；按任务路径验收，不只看截图 |
| 远程 API 误引入 | 中 | 题库/素材/动画想临时拉外部资源 | 继续使用本地 question bank / 本地 Pokémon assets |
| 过度工程化 | 中 | 为 co-op 引入 WebSocket、状态库、ORM | Wave3 明确不用；异步 co-op 足够 |

---

## 6. 必须做 / 可以后做 / 不建议做

### 必须做

- co-op 前端完整闭环：邀请、加入、开始、提交、结算、历史状态。
- 好友 PK history 列表和 replay 动画化；turns 缺失时优雅降级。
- `user_pokemon` / `user_pokedex_entries` MySQL runtime 正规化读写计划先测后改。
- `/admin` dashboard 明确展示 DATA_STORE 和 MySQL 题库 1000 readiness。
- UI 紧凑化继续推进，并纳入 375px / contrast / no horizontal scroll 验收。
- 所有新增/改动保持 JSON fallback、无远程 API、无重型框架。

### 可以后做

- co-op 多人超过 2 人。
- co-op 实时进度同步和在线状态。
- PK 好友榜/同校榜、赛季、ELO。
- admin question bank 编辑器、批量审核、复杂筛选。
- 删除 users JSON legacy 字段。
- generated unique column 强约束 active pet 唯一。
- 视觉快照自动化和 Storybook 类工具。

### 不建议做

- 为 Wave3 引入 WebSocket 实时副本。
- 一次性重写 `server/index.mjs` 或 `public/app.js`。
- 引入 ORM、前端框架、重型 UI 组件库。
- 在 admin summary 暴露私信正文、完整题目答案解析或敏感 SQL 错误。
- 世界范围 PK/世界榜，儿童安全和滥用治理不足。
- 删除 JSON fallback 后再补一致性校验。

---

## 7. 推荐执行顺序

```text
Day 1:
  Backend: co-op 状态机测试 + API shape 固化
  Frontend: co-op panel skeleton + session list
  QA: co-op 权限/过期 smoke

Day 2:
  Backend: co-op results/complete 结算 + audit
  Frontend: co-op join/start/results/settlement UI
  QA: A/B/C co-op 完整矩阵

Day 3:
  Frontend: PK history summary/list + replay controls
  Backend: history/replay payload 兼容测试
  QA: PK replay/cooldown/third-party visibility

Day 4:
  Backend: pokemon/pokedex mapper + MySQL load path
  QA: JSON/MySQL public user shape 对比

Day 5:
  Backend/Admin: question-bank readiness source 标注
  Frontend: /admin MySQL 1000 dashboard polish
  QA: DATA_STORE=mysql / DATA_STORE=json admin smoke

Parallel:
  UI compact pass: 学习、好友、背包、图鉴、admin 的 375px 和 contrast 清单
```

---

## 8. Definition of Done

Wave3 可认为达到可交付状态，需要满足：

- co-op 副本能从前端完整跑完邀请到结算，并可回看状态。
- 好友 PK replay 可以从 history 列表进入，支持逐回合或降级 replay，控制台无错误。
- MySQL 模式下用户 pokemon/pokedex/bag 的 normalized tables 与 legacy public shape 有一致性保障。
- `/admin` 在 MySQL 模式真实展示 5 科题库 1000 readiness，在 JSON 模式不误导。
- UI 在 375px、390px、768px、1280px 核心页面无横向滚动，文字对比可读。
- `npm test` 通过；涉及 MySQL 的切片额外通过 `npm run mysql:check:questions` 和 `npm run mysql:smoke`。
- 没有 git commit，没有远程 API 运行时依赖，没有新增重型框架。

本文件是 Wave3 协调文档；具体业务代码改动应由 backend/frontend/QA 分卡执行。