# Pet Paradise continuous roadmap and acceptance

角色：architect/product
日期：2026-05-22
范围：在不大改业务代码、不 git commit、不引入重型框架、运行时不依赖远程 API 的前提下，为下一轮 backend / frontend / QA / product 持续推进提供总控路线图和验收口径。

---

## 0. 当前系统审查结论

当前项目是本地优先的 Express + 原生 ESM 前端 App，已经具备：

- 用户登录/注册、校园、好友、私信、聊天、后台、审计。
- 学习训练、学习路径、每日任务、错题本、学习副本、奖励。
- 野外遭遇、捕捉、野外战斗、伙伴仓库、背包、图鉴。
- 好友 PK MVP：`POST /api/battle/friend`，纯 replay，不修改好友资产。
- PK history MVP：`GET /api/battle/history?scope=friend`，JSON / MySQL 都通过 `battleHistory` / `battle_history` 保留。
- MySQL 已有 `user_inventory_items` / `user_pokemon` / `user_pokedex_entries` 草案表，但运行时仍主要由 `users.* JSON` 快照读写驱动。

核心判断：

```text
现在最缺的不是更多孤立功能，而是三条闭环同时成型：
1. 用户互动闭环：好友 -> PK -> history -> 冷却/奖励/榜单 -> 共同学习副本。
2. 数据可信闭环：legacy JSON -> normalized tables -> repository -> consistency check -> rollback。
3. 产品体验闭环：首页 -> 伙伴中心 -> 学习地图 -> 探索 -> 我的/社交，后台独立。
```

不要继续把所有功能堆进 `server/index.mjs` 和 `public/app.js` 的单体流程。短期仍可保留单体文件，但新增能力必须先写清楚 API / 数据边界 / 验收，再按小切片落地。

---

## 1. 总体模块边界

```text
Browser app
  ├─ Home：今日目标、伙伴状态、推荐下一步
  ├─ Partner Center：我的伙伴、图鉴、背包道具、好友只读伙伴入口
  ├─ Learning Map：学习路径、训练题卡、错题、每日任务、学习副本
  ├─ Explore：地区、遭遇、野外战斗、捕捉奖励
  ├─ Me / Social：好友、私信、聊天广场、PK history、设置
  └─ Admin：独立 /admin shell，不混入儿童主导航

Express API
  ├─ auth/session middleware
  ├─ public user APIs
  ├─ learning / reward APIs
  ├─ pokemon / inventory / pokedex APIs
  ├─ social / battle APIs
  ├─ admin APIs
  └─ repository adapters, progressively extracted

Storage
  ├─ JSON store：开发、测试、无 MySQL fallback
  └─ MySQL store：先保留 users JSON，逐步读取/写入 normalized tables
```

架构约束：

- 不引入 React/Vue/Next/ORM。
- 不改变现有 API response shape，新增字段必须向后兼容。
- 所有会改变用户资产的行为必须可审计。
- 好友相关能力默认保守授权：只能 accepted friends；学校/世界范围能力后置。
- 儿童学习产品中，PK 失败惩罚必须轻，不能损坏好友资产。

---

## 2. 用户互动闭环 roadmap

### 2.1 当前基线

已完成/可依赖：

- 好友搜索、申请、同意/拒绝、删除。
- 好友只读伙伴查看：`GET /api/friends/:userId/pokemon`。
- 好友私信：`GET /api/private/messages/:friendUserId`、`POST /api/private/messages`。
- 好友 PK replay：`POST /api/battle/friend`。
- 好友 PK history：`GET /api/battle/history?scope=friend`。
- MySQL `battle_history` 表已存在，`scope` 暂仅支持 `friend`。

主要缺口：

- 前端好友中心未展示 PK history 列表入口。
- PK 没有 cooldown，容易刷审计和榜单。
- PK 没有奖励/轻量积分/排行榜，因此“战斗后下一步”不明确。
- 共同副本只有单人学习副本，尚无 invite / run / participant / answer 同步模型。

### 2.2 P0：好友 PK history 产品化

目标：让用户在“我的 / 好友中心”看到自己和好友的最近 PK 记录，形成已完成闭环。

API：复用已存在接口。

```http
GET /api/battle/history?scope=friend&limit=20
```

Response 约定：

```js
{
  scope: 'friend',
  battles: [{
    id,
    scope,
    createdAt,
    challenger: { id, username, pokemonCount },
    opponent: { id, username, pokemonCount },
    winner: 'challenger' | 'opponent' | 'draw',
    battle: { mode, participants, turns, log, at }
  }]
}
```

Frontend 验收：

- 好友中心或“我的”页有“PK 记录”区块。
- 空状态显示“和好友来一场 PK 后会出现在这里”。
- 每条记录显示：时间、对手、胜负/平局、双方伙伴、可展开 replay 摘要。
- 记录只展示当前用户参与过的 battle，不泄露其他用户 PK。
- 移动端 375px 不横向滚动。

QA 验收：

- 未登录访问 401/重定向到登录态处理。
- A/B 好友 PK 后，A 和 B 都能在 history 看到同一场。
- C 不能看到 A/B 的记录。
- JSON store 与 MySQL store 均返回相同 shape。

风险：低。该切片只消费已存在接口，适合直接做。

### 2.3 P1：PK cooldown 与奖励上限

目标：防止刷 PK，同时给用户正反馈。

推荐规则：

```text
- 同一 challenger -> opponent：5 分钟冷却。
- 每日有效奖励上限：前 5 场 friend PK。
- 失败也给少量参与奖励，胜利给更多，但不影响好友资产。
- 奖励只写挑战者自己：少量 EXP / friendship / item 掉落或 cosmetic badge 进度。
```

最小 API 行为：

```http
POST /api/battle/friend

200 response adds:
{
  battle,
  reward: {
    eligible: true,
    reason: null,
    exp: 6,
    friendship: 1,
    items: [{ name: '小喇叭', qty: 1 }]
  },
  cooldown: { remainingSeconds: 300, nextAvailableAt }
}

429 response:
{
  error: '好友 PK 冷却中',
  cooldown: { remainingSeconds, nextAvailableAt }
}
```

数据策略：

- 短期可从 `battleHistory` / `battle_history` 按 challenger/opponent/time 查询冷却，不急着新增 cooldown 表。
- 奖励写入前必须走同一 `mutateDb`，且只改 challenger。
- 后续 repository 化后，cooldown + reward + battle_history 必须在同一 transaction。

验收：

- 5 分钟内重复挑战同一好友返回 429，并提示剩余时间。
- 挑战不同好友不互相影响。
- 每日前 5 场可得奖励，第 6 场仍可 replay 但 `reward.eligible=false`。
- 好友宠物的 level/exp/friendship 不变化。
- audit 只记录摘要，不记录完整 replay 大 payload 之外的敏感内容。

风险：中。涉及资产奖励和刷量，需要先写测试。

### 2.4 P2：好友 PK leaderboard

目标：让 PK 有长期目标，但避免竞争压力过重。

推荐产品口径：

- 默认只显示“好友榜”或“同校榜”，不做世界榜。
- 排名指标用 `rating` + `weeklyWins`，显示前 10。
- 对儿童用户文案用“本周活跃训练榜”，避免强胜负焦虑。

API 草案：

```http
GET /api/battle/leaderboard?scope=friends|school&period=weekly

{
  scope,
  period,
  rows: [{
    rank,
    user: { id, username, pokemonCount },
    wins,
    losses,
    draws,
    rating,
    lastBattleAt
  }],
  self: { rank, wins, losses, draws, rating }
}
```

数据策略：

- P2a 可由 battle_history 动态聚合，用户少时足够。
- P2b 再加 `user_battle_stats`，避免每次扫描 replay payload。
- 不建议 P0 就做复杂赛季、ELO、跨校榜。

验收：

- 好友榜只包含 accepted friends + self。
- 校园榜只包含同 schoolId 且未 disabled 用户。
- disabled 用户不出现在榜单。
- 如果数据不足，显示鼓励空状态。

风险：中。需要权限与聚合测试。

### 2.5 P3：共同下副本 co-op dungeon

目标：把好友互动与学习主线连接起来，而不是做复杂实时多人。

不建议做实时 WebSocket。推荐异步 co-op：邀请 -> 接受 -> 各自答题 -> 双方完成后结算。

API 草案：

```http
POST /api/coop/dungeons/:dungeonId/invites
{ friendUserId }

POST /api/coop/invites/:inviteId/accept
{}

GET /api/coop/runs/:runId
{}

POST /api/coop/runs/:runId/answer
{ questionId, answer }

POST /api/coop/runs/:runId/complete
{}
```

核心表草案，等 repository 边界稳定后再落：

```sql
coop_invites(id, dungeon_id, inviter_user_id, invitee_user_id, status, expires_at, created_at, updated_at)
coop_runs(id, dungeon_id, status, seed, reward_payload, created_at, completed_at)
coop_run_participants(run_id, user_id, role, status, answered, correct, reward_claimed, payload)
coop_run_answers(id, run_id, user_id, question_key, correct, answered_at, payload)
```

验收：

- 只能邀请 accepted friend。
- invite 过期后不能 accept。
- 每个参与者只能提交自己的答案。
- 奖励只写自己账户，不能替好友领取。
- 两人都完成后 run 才进入 completed。
- JSON fallback 与 MySQL adapter 都有同等行为；如果 MySQL 表未准备好，不开始实现。

风险：高。必须先设计/测试，再开发。

---

## 3. 数据库正规化 roadmap

### 3.1 当前状态

`server/mysql-schema.sql` 已存在：

- `migration_versions`
- `users`，但 `learning` / `daily` / `path_progress` / `pokedex` / `pokemon` / `bag` 仍是 JSON。
- `battle_history`
- `user_inventory_items`
- `user_pokemon`
- `user_pokedex_entries`

缺口：

- `users.profile_version` / `users.normalized_at` 尚未出现在 schema。
- runtime `loadMysqlDb()` 仍从 `users.* JSON` 组装用户；`saveMysqlDb()` 仍快照式删除/插入。
- 已有 normalized tables 尚未成为 runtime read/write source。
- learning 相关表尚未落 schema。
- mapper / repository 层未独立。

### 3.2 迁移顺序

必须按“先可观测、再回填、再读、再写、最后替换路由”的顺序，不要一次性重写。

```text
Phase 0：Schema + mapper safety
  0.1 users 增加 profile_version / normalized_at
  0.2 校准 user_inventory_items / user_pokemon / user_pokedex_entries 字段与 legacy mapper
  0.3 增加 learning runtime tables 草案
  0.4 新增纯函数 mapper + static tests

Phase 1：Dry-run / backfill / consistency check
  1.1 dry-run 统计每个用户将迁移的 rows
  1.2 --apply 幂等 upsert
  1.3 check 脚本比较 users JSON 与 normalized tables 聚合 shape

Phase 2：MySQL runtime 读 normalized，JSON fallback
  2.1 loadMysqlDb() 对 normalized_at 非空用户优先读拆表
  2.2 缺表/缺行 fallback users JSON
  2.3 publicUser shape 与 JSON store 对齐测试

Phase 3：MySQL runtime 双写
  3.1 saveMysqlDb() 保留 users JSON，同时按 user 粒度 upsert 拆表
  3.2 不再对 normalized tables 全量 DELETE
  3.3 加一致性告警但不阻断正常 fallback

Phase 4：Repository 替换热点写路径
  4.1 bag use / reward
  4.2 wild catch / pokedex
  4.3 learning answer / dungeon complete
  4.4 active pet / evolution
  4.5 friend battle reward / cooldown

Phase 5：降低 legacy JSON 角色
  5.1 只保留备份 snapshot 或 nullable fallback
  5.2 删除前必须连续通过 consistency check
```

### 3.3 Inventory 验收

表/mapper 要求：

- 主键为 `(user_id, item_id)`。
- 运行时继续接受 legacy `itemName` / `name`，内部映射到 item master data。
- 对外仍返回 `bag[].name` / `bag[].qty` / display fields。
- `qty <= 0` 对外不可见。

必须测试：

- 空背包。
- 同一物品多次奖励后数量累加。
- 使用道具后数量减少到 0 时不返回。
- 未知物品拒绝写入，不生成脏 row。
- MySQL 与 JSON store 的 `publicUser(user).bag` shape 一致。

### 3.4 Pokemon 验收

表/mapper 要求：

- `instance_id` 对齐 legacy `pokemon[].instanceId`。
- 允许同一用户多个相同 `pokemon_id`。
- 单用户最多一个 active pet，由事务内“先 unset 后 set”保证；generated unique column 可后做。
- `evolution_history` 继续保留 JSON，不展开成多表。

必须测试：

- starter ball 后生成一只 active pet。
- 捕捉重复物种生成不同 instance。
- 切换 active 后旧 active 为 false。
- 进化后实例保留，species / history 正确。
- 好友只读查看不暴露可互动字段。

### 3.5 Pokedex runtime 验收

表/mapper 要求：

- 主键为 `(user_id, pokemon_id)`。
- seen/caught 信息只能递增，不因快照覆盖回退。
- 对外继续返回 `pokedex[String(pokemonId)]` 与 `pokedexSummary`。

必须测试：

- wild encounter 记录 seen。
- catch success 记录 caught。
- 多次 seen/caught 不丢 first/last 信息。
- 图鉴页能区分 seen / caught / unknown。
- consistency check 能发现 JSON 和 normalized table 不一致。

### 3.6 Learning runtime 表建议

建议在 inventory / pokemon / pokedex 读写稳定后落地：

```text
user_learning_stats(user_id, total_answered, correct_answered, streak, best_streak, updated_at)
user_daily_learning(user_id, learning_date, answered, correct, claimed, updated_at)
user_learning_sessions(id, user_id, subject, difficulty, total, correct, reward, source, completed_at, payload)
user_wrong_book_entries(id, user_id, question_id, subject, prompt_hash, prompt, answer, user_answer, explanation, wrong_count, last_wrong_at, resolved_at, payload)
user_path_progress(user_id, path_key, node_key, status, progress, payload, updated_at)
```

迁移顺序：

1. `user_learning_stats`
2. `user_daily_learning`
3. `user_learning_sessions`
4. `user_wrong_book_entries`
5. `user_path_progress`

原因：每日任务、奖励、PK 奖励上限和副本结算都依赖 stats/daily；错题和 path progress 复杂但频率较低。

---

## 4. UI redesign roadmap

### 4.1 产品信息架构

目标五个主入口：

```text
首页 Home
伙伴 Partner Center
学习 Learning Map
探索 Explore
我的 Me
```

映射：

| 当前功能 | 新归属 | 说明 |
| --- | --- | --- |
| 精灵仓库 | 伙伴 | 改成伙伴中心：列表、详情、设为出战、进化 |
| 图鉴 | 伙伴 | 伙伴中心 Tab：我的伙伴 / 图鉴 |
| 背包 | 伙伴或我的 | 伙伴详情内可直接用经验/亲密度道具；完整背包放我的 |
| 学习训练 | 学习 | 保留快速训练，但视觉上并入学习地图 |
| 错题本 | 学习 | 学习页二级入口 |
| 每日任务 | 首页/学习 | 首页只展示今日目标，学习页显示明细 |
| 学习副本 | 学习 | 作为地图关卡，而非独立主导航 |
| 野外捕捉 | 探索 | 地区、遭遇、战斗、捕捉 |
| 好友/私信/PK history | 我的 | 我的页社交中心 |
| 聊天 | 我的二级入口 | 不抢主导航 |
| 后台 | 独立 /admin | admin-only，不混入儿童主应用 |

### 4.2 伙伴中心

目标：把“精灵仓库”升级为情感中心。

页面结构：

- Header：当前出战伙伴 + Lv/EXP/亲密度 + 快速 CTA。
- Tabs：我的伙伴 / 图鉴 / 道具。
- Partner grid：sprite、昵称、属性、等级、active 标记。
- Detail drawer：大图、成长条、进化路径、可用道具、设为出战。
- Friend readonly section：从好友卡进入，只读展示，不允许喂养/播放叫声/训练。

验收：

- 移动端一行 2 张伙伴卡，详情用 bottom sheet。
- 桌面端 grid + 右侧详情。
- 当前出战一眼可见。
- 道具操作失败时有明确原因。
- 不把好友只读伙伴混入自己的可操作列表。

可直接做：页面布局与入口归并。
必须先测：道具使用、active pet、进化相关操作。

### 4.3 学习地图

目标：学习体验从“表单答题”转为“地图闯关”。

页面结构：

- 今日学习目标：answered/correct/streak。
- 推荐地图：数学森林、英语海岸、语文书院、科学实验室、逻辑洞窟。
- Node cards：章节、知识点、推荐难度、完成状态、奖励。
- Challenge card：题目、选项、伙伴鼓励、奖励预览。
- Result feedback：正确/错误、解释、EXP、掉落、错题入口。

验收：

- 首页 CTA “开始今日学习”落到推荐节点。
- 学习页能在 2 次点击内开始答题。
- 错题本入口清晰，不再作为主导航拥挤项。
- 题卡移动端单列，按钮高 >= 48px。
- 错误反馈给“重练同类题”的下一步。

可直接做：UI 归并、文案、地图卡视觉。
必须先测：学习路径 challenge/answer 对 daily、learning、reward、wrongBook 的写入。

### 4.4 探索流程

目标：把野外捕捉作为学习后的奖励冒险。

页面结构：

- Region map：地区卡、可能属性、稀有度、推荐伙伴等级。
- Encounter stage：背景 + 野生 Pokémon + HP / catch chance 简化提示。
- Actions：先战斗削弱 / 选择球捕捉。
- Result：捕捉成功/失败、图鉴更新、道具消耗。

验收：

- 无球时引导去学习/背包获得球。
- 捕捉失败仍显示下一步，而不是死状态。
- catch 后 `pokemon` / `pokedex` / `bag` 同步更新。
- Pokémon sprite 仍使用本地资源，无远程加载。

可直接做：地区卡和结果文案 polish。
必须先测：catch 事务边界，尤其 MySQL normalized 后的 bag/pokemon/pokedex 一致性。

### 4.5 我的页

目标：账号、资产、社交、设置集中管理。

页面结构：

- Profile card：用户名、年级、目标、今日进度。
- Assets summary：背包、图鉴、伙伴数量。
- Social cards：好友、私信、PK history、聊天广场。
- Settings：退出、隐私提示。
- Admin entry：仅 admin 显示“进入管理后台”。

验收：

- 好友、私信、PK history 在一个社交中心内。
- 普通用户看不到后台入口。
- 世界/校园聊天是二级入口，不占主导航。
- 移动端无横向滚动。

可直接做：页面重组和入口整理。
必须先测：好友/私信/PK history 权限。

### 4.6 后台独立页

目标：把当前 `adminView` 从主 SPA 中拆到 `/admin`。

推荐文件：

```text
public/admin/index.html
public/admin/admin.css
public/admin/admin.js
public/admin/modules/api.js
public/admin/modules/dashboard.js
public/admin/modules/users.js
public/admin/modules/schools.js
public/admin/modules/chat.js
public/admin/modules/question-bank.js
public/admin/modules/learning-path.js
server/admin-routes.mjs   # 可后做，短期仍可在 index.mjs 分段
```

路由：

```http
GET /admin
GET /admin/*
GET /api/admin/session
```

验收：

- 未登录/普通用户打开 `/admin` 不加载敏感数据。
- 所有 `/api/admin/*` 仍由 `requireAdmin` 保护。
- 前台主导航不再显示“后台”作为儿童主功能。
- Admin UI 使用中性色和高密度布局，不使用岛屿背景。
- 所有动态字段 escape：用户名、校园名、聊天内容、题目 prompt。

可直接做：静态入口拆分、admin CSS/JS shell。
必须先测：权限、XSS、移动端最小可用性。

---

## 5. 风险优先级

### 5.1 可以直接做，低风险

- 新增 PK history 前端区块，消费已有 `GET /api/battle/history`。
- 我的页/好友中心入口整理和空状态文案。
- 首页、伙伴、学习、探索的视觉 token 收敛。
- 后台入口从主导航弱化为 admin-only link。
- 文档、测试计划、静态 UI 验收清单。

验收重点：不要改变 API shape；不要破坏移动端；所有用户输入 escape。

### 5.2 必须先设计/测试，中风险

- PK cooldown、奖励上限、轻量排名。
- Inventory / Pokémon / Pokédex normalized runtime 读写。
- `saveMysqlDb()` 从全量 DELETE 改为按 user 粒度 upsert。
- 学习答题奖励与 daily/stats 的 repository 化。
- `/admin` 独立页权限边界。

原因：这些会影响资产、一致性、权限或回滚。

最低测试门槛：

```bash
npm test
node --check server/index.mjs
node --check public/app.js
```

如果新增模块：

```bash
node --check public/admin/admin.js
node --check server/repositories/*.mjs
```

### 5.3 必须先做完整设计，不建议直接开工，高风险

- 共同下副本 co-op：涉及 invite、run、participant、answer、reward、权限、过期。
- 世界范围 PK / 世界榜：涉及儿童安全、滥用、刷榜。
- 删除 legacy JSON 字段：回滚成本高。
- 引入实时 WebSocket 多人同步：复杂度高，当前产品不需要。
- 引入前端框架或 ORM：迁移成本超过收益。

---

## 6. 下一轮任务建议

### Backend 下一轮

1. PK history API 固化测试
   - 文件：`test/api.test.mjs` 或新增 `test/battle-history.test.mjs`。
   - 覆盖：好友 PK 后双方可见、第三方不可见、limit 生效、MySQL schema 包含 battle_history。
   - 验收：`npm test`。

2. PK cooldown / reward plan-first implementation
   - 先写测试：重复挑战同一好友 5 分钟内 429；每日第 6 场 reward ineligible。
   - 只奖励 challenger；不改 opponent pet。
   - audit 只记录 summary。

3. Normalized inventory/pokemon/pokedex mapper
   - 新增 `server/repositories/mappers.mjs`。
   - 新增 mapper 单测，覆盖 legacy user -> rows -> legacy user。
   - 不先改路由。

4. Backfill/check scripts
   - 新增 `scripts/backfill-user-domain-tables.mjs`，默认 `--dry-run`。
   - 新增 `scripts/check-user-domain-normalization.mjs`。
   - 不打印密码 hash、私信正文、完整错题内容。

### Frontend 下一轮

1. 好友中心加入 PK history
   - 消费 `GET /api/battle/history?scope=friend&limit=20`。
   - 在 `friendsView` 或新的 `meView` 中展示最近记录。
   - 空状态、loading、error 都要有。

2. 主导航 IA 收敛试点
   - 先不删除旧 view，先把入口包装为：首页 / 伙伴 / 学习 / 探索 / 我的。
   - 二级入口通过页面内 quick actions 跳转。
   - 移动端只展示 5 个主 tab。

3. 伙伴中心 redesign
   - 将 warehouse + pokedex + bag 部分入口合并为 Partner Center 的 tabs/sections。
   - 保留旧函数可分阶段迁移，不要一次重写全部 DOM。

4. Admin shell spike
   - 新增 `public/admin/index.html` / `admin.js` / `admin.css`。
   - 首屏只做 session check + summary + users link。
   - 前台 admin button 改为跳转 `/admin`。

### QA 下一轮

1. 社交/PK 权限矩阵
   - A/B 好友，C 非好友，admin 四角色场景。
   - 覆盖好友伙伴只读、私信、PK、PK history。

2. 数据一致性矩阵
   - JSON store 与 MySQL store 都跑：注册、开球、答题奖励、使用道具、野外捕捉、PK。
   - 对比公开 user shape，不比对密码/私信正文。

3. UI 关键路径
   - 375px 移动端：登录 -> 首页 -> 学习 -> 奖励 -> 探索 -> 好友。
   - 验收无横向滚动、按钮可点、错误提示可理解。

4. Admin 安全
   - 未登录、普通用户、disabled admin、正常 admin。
   - XSS 字段：用户名、校园名、聊天内容、题目 prompt。

### Product / Design 下一轮

1. 确认 PK 奖励口径
   - 是否给 EXP、friendship、道具、badge 进度。
   - 每日上限和失败参与奖文案。

2. 确认排行榜口径
   - 只做好友榜/同校榜，不做世界榜。
   - 是否命名为“本周训练榜”降低竞争压力。

3. 确认 co-op dungeon MVP
   - 异步邀请制，不做实时多人。
   - 双方完成后各自领取自己的奖励。

4. UI 文案和导航命名
   - 精灵仓库 -> 伙伴。
   - 野外捕捉 -> 探索。
   - 好友/聊天/PK history -> 我的。
   - 后台 -> 管理后台，独立页。

---

## 7. Definition of Done

本路线图被认为可执行，必须满足：

- 每个 feature 都有 API / 数据 / UI / QA 验收口径。
- 明确哪些可以直接做，哪些必须先设计/测试。
- 不要求大改业务代码即可开始下一轮切片。
- 保持本地优先、无运行时远程 API、无重型框架。
- backend / frontend / QA / product 都能从本文件拿到下一轮任务。

本轮文档变更不需要运行完整业务测试；若后续修改代码，至少执行：

```bash
npm test
node --check server/index.mjs
node --check public/app.js
```
