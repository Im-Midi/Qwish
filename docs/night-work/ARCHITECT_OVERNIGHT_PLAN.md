# Pet Paradise Overnight System Completion Roadmap

角色：Architecture
日期：2026-05-22
范围：只做系统拆解与风险清单；不改业务代码；延续本地优先、运行时禁止远程 API、不引入重型框架、保持现有测试通过。

## 0. 当前判断

项目已经从单页静态 MVP 进入“本地动态 Web App + Express + JSON/MySQL 双存储 + 轻量社交/战斗/学习系统”的阶段。下一步不要继续在 `server/index.mjs` 和 `public/app.js` 里堆功能，而要先把边界切清楚：

```text
Browser SPA (public/app.js, public/styles.css)
  ├─ normal user app: home / learning / pokemon / wild / social / bag
  └─ admin app: /admin independent shell, admin-only APIs

Express routes (server/index.mjs)
  ├─ auth/session middleware
  ├─ user-facing APIs
  ├─ admin APIs
  └─ legacy snapshot compatibility layer

Domain services (new lightweight modules, no framework)
  ├─ inventory service
  ├─ pokemon ownership / pokedex service
  ├─ learning progress service
  ├─ battle service
  ├─ social service
  └─ admin service

Repositories / store adapters
  ├─ JSON adapter: current db.json fallback for tests/offline
  └─ MySQL adapter: mysql2/promise + transactions + normalized tables
```

必须优先解决的系统性问题：

1. MySQL 现在仍以 `loadDb() -> mutate in memory -> saveMysqlDb()` 快照方式写入，热点数据继续放在 `users.* JSON`，会造成写放大和并发覆盖。
2. `/admin` 仍混在用户主应用视图里，模块、权限、测试与 UI 信息架构都会越来越难维护。
3. 用户互动系统已经有好友、私信、只读查看、校园/世界频道、野外 PK 雏形，但缺统一的权限矩阵、领域事件与可回滚数据边界。
4. UI 已经过多轮 Apple-like / 16-bit polish，但紧凑化需要变成“组件规则”和 QA checklist，而不是零散修样式。

---

## 1. 数据库正规化下一步

### 1.1 目标

在不破坏现有 API response shape 的前提下，优先拆出：

- `user_inventory_items`：替代 `users.bag`
- `user_pokemon`：替代 `users.pokemon`
- `user_pokedex_entries`：替代 `users.pokedex`
- learning tables：替代 `users.learning`、并逐步覆盖 `users.daily`、`users.path_progress`

保留 JSON fallback，不引入 ORM。短期目标不是“删除 JSON 字段”，而是让 MySQL 下的高频写入可事务化、可查询、可校验、可回滚。

### 1.2 推荐表边界

沿用 `docs/DB_NORMALIZATION_REPOSITORY_PLAN_2026-05-21.md` 的方向，补充优先级如下：

```text
P0 - schema and migration safety
  users.profile_version
  users.normalized_at
  migration_versions

P1 - ownership / inventory hot path
  user_pokemon
  user_inventory_items
  user_pokedex_entries

P2 - learning hot path
  user_learning_stats
  user_learning_sessions
  user_wrong_book_entries
  user_daily_learning
  user_path_progress

P3 - interaction extension, after repo boundary is stable
  user_battle_stats
  user_battle_matches
  dungeon_runs
  dungeon_participants
  message_mentions
  read_only_profile_views / audit_events extension
```

#### `user_inventory_items`

职责：用户拥有的可堆叠道具数量。与本地 `public/data/items.json` master data 对齐。

关键约束：

- 主键：`(user_id, item_id)`。
- `quantity >= 0`。
- 写入只能通过 inventory repository；路由不能直接改 `user.bag`。
- `quantity <= 0` 对外不可见；MySQL 可删除行，JSON fallback 可过滤。

旧 API 映射：

```text
user_inventory_items.item_id          -> bag[].id 或由 item master 映射
user_inventory_items.quantity         -> bag[].qty
item master snapshot / local metadata -> bag[].displayName/category/effect/sprite
```

必须注意：当前前端 `renderBag()` 以 `name` 和 `qty` 使用道具，`POST /api/bag/use` 接收 `itemName`。迁移时不能直接把业务主键改成数字 id；Repository 对外仍要接受/返回 legacy `name`。

#### `user_pokemon`

职责：用户拥有的宝可梦实例，不是宝可梦 master data。

关键约束：

- `instance_id` 保持 legacy `pokemon[].instanceId`。
- 允许一个用户有多个相同 `pokemon_id`。
- 单用户最多一个 active pet：优先用事务内“先 unset 再 set”，generated unique column 可后做。
- `evolution_history` 先保留 JSON，避免把进化树一次性过度正规化。

旧 API 映射：

```text
user_pokemon.instance_id -> pokemon[].instanceId
user_pokemon.pokemon_id  -> pokemon[].pokemonId
user_pokemon.nickname    -> pokemon[].nickname
user_pokemon.level/exp/friendship/active/source/evolution_history -> 同名 legacy 字段
```

#### `user_pokedex_entries`

职责：seen/caught 计数与首次/最近时间，服务图鉴、捕捉、只读查看、成就。

关键约束：

- 主键：`(user_id, pokemon_id)`。
- `seen_count`、`caught_count` 只能递增，不能因快照回写丢失。
- region 先用 JSON 数组或对象保留，不做区域维表。

#### learning tables

职责切分：

```text
user_learning_stats       -> 总答题、正确数、streak、bestStreak
user_learning_sessions    -> 每次训练/副本/错题复习结果
user_wrong_book_entries   -> 错题本，可按 question_id 或 prompt_hash 去重
user_daily_learning       -> 每日 answered/correct/claimed
user_path_progress        -> 学习路径节点进度
```

迁移顺序建议：先 `stats/daily`，再 `sessions/wrong_book/path_progress`。原因：奖励、聊天小喇叭掉落、学习副本结算都依赖每日与总览统计；错题与路径数据复杂但频率低。

### 1.3 Repository 合同草案

新增轻量目录，不引入框架：

```text
server/repositories/
  index.mjs
  json-store.mjs
  mysql-store.mjs
  mappers.mjs
  transactions.mjs
```

最小接口：

```js
// server/repositories/index.mjs
createRepositories({ dataStore, mysqlConfig, dbFile, masterData })

// userRepo
findUserById(userId)
findUserByUsername(username)
createUser(input)
updateProfile(userId, patch)
setUserDisabled(userId, disabled)
withTransaction(fn)

// inventoryRepo
listBag(userId)
addItem(userId, itemNameOrId, quantity, context)
consumeItem(userId, itemNameOrId, quantity, context)
setItemQuantity(userId, itemNameOrId, quantity)

// pokemonRepo
listUserPokemon(userId)
addPokemon(userId, petInput, context)
updatePokemon(userId, instanceId, patch)
setActivePokemon(userId, instanceId)
recordPokedexSeen(userId, pokemonId, context)
recordPokedexCaught(userId, pokemonId, context)
getPokedex(userId)

// learningRepo
getLearning(userId)
recordAnswerSession(userId, sessionResult)
recordWrongAnswer(userId, wrongEntry)
resolveWrongBookEntry(userId, entryId)
getDaily(userId, date)
updateDaily(userId, date, patch)
claimDailyReward(userId, date)
```

事务边界必须覆盖：

- `wild/catch`：消耗球、添加 pokemon、更新 pokedex、写 audit。
- `bag/use`：消耗道具、更新 pet exp/level/friendship、写 audit。
- `lesson answer / dungeon complete`：学习统计、daily、奖励道具、pet exp、错题本、audit。
- `set active pet`：取消旧 active、设置新 active。

### 1.4 分阶段实施任务

Backend P0：schema 和 mapper

- 修改：`server/mysql-schema.sql`
- 新增：`test/mysql-user-domain-schema-static.test.mjs`
- 新增：`server/repositories/mappers.mjs`
- 验收：`npm test`，`node --check server/repositories/mappers.mjs`

具体任务：

1. 在 schema 中添加上述正规化表，保留 users JSON 列。
2. 写静态测试确认表名、主键、外键、索引存在。
3. 写 `legacyUserToDomainRows(user)` 和 `domainRowsToLegacyUser(core, rows, masterData)` 纯函数。
4. 给 mapper 写 JSON fixture 单测，覆盖空背包、重复 pokemon、active pet、wrongBook prompt_hash。

Backend P1：回填脚本和校验

- 新增：`scripts/backfill-user-domain-tables.mjs`
- 新增：`scripts/check-user-domain-normalization.mjs`
- 验收：
  - `node scripts/backfill-user-domain-tables.mjs --dry-run`
  - `DATA_STORE=mysql npm run mysql:setup`
  - `node scripts/check-user-domain-normalization.mjs`

要求：

- 默认 dry-run，不写库。
- `--apply` 必须幂等。
- 输出用户数、pokemon 数、bag 行数、pokedex 行数、learning session 数、wrongBook 数。
- 不打印密码 hash、私信正文、完整错题内容。

Backend P2：MySQL 读取拆表，路由不动

- 修改：当前 `loadMysqlDb()` 内部实现。
- 保持所有 API response shape 不变。
- 如果 `users.normalized_at IS NULL` 或拆表缺数据，fallback 到 legacy JSON。
- 验收：`DATA_STORE=mysql npm test`，并与 JSON store 的公开 `publicUser()` shape 对比。

Backend P3：热点写入 Repository 化

按顺序替换，不要一口气重写所有路由：

1. `POST /api/bag/use`
2. `POST /api/wild/catch`
3. `POST /api/learning/path/:nodeId/challenge/answer`
4. `POST /api/dungeons/start` 与课程结算路径
5. `POST /api/open-ball`
6. active pet / evolution 相关写入

验收：每替换一个路由，都保留 JSON store 单测和 MySQL store 单测。

### 1.5 风险与规避

- 风险：legacy JSON 与新表双写不一致。
  - 规避：先读拆表、写双写，增加一致性检查脚本；稳定前不要删除 JSON 字段。
- 风险：world chat 目前是 memory/localStorage 语义，不应被正规化任务误迁移。
  - 规避：本阶段只迁 user domain；chat 只维持现状。
- 风险：`itemName` 与 `item_id` 映射不稳定。
  - 规避：Repository 接收 legacy name，内部用 master data 映射；未匹配时拒绝写入并记录审计。
- 风险：session 里的 encounter/battle 状态与 DB 事务割裂。
  - 规避：短期保留 session；关键资产变更必须在事务里写 DB；后续再把 battle/dungeon run 落表。

---

## 2. 独立 `/admin` 页模块边界

### 2.1 目标

把后台从用户主 SPA 的一个 view 拆成独立页面 `/admin`。后台仍复用 Express session 和 `requireAdmin`，但前端入口、状态、组件、样式、API client 与测试独立。

推荐文件：

```text
public/admin/index.html
public/admin/admin.js
public/admin/admin.css
public/admin/modules/
  api.js
  layout.js
  dashboard.js
  users.js
  schools.js
  chat.js
  question-bank.js
  audit.js
server/admin-routes.mjs        // 后续可选；先在 index.mjs 分段也可以
```

不要引入 React/Vue/Next。继续原生 ESM + DOM 渲染。

### 2.2 模块职责

```text
AdminShell
  - session check
  - sidebar / topbar / module routing
  - global toast/error boundary

DashboardModule
  - GET /api/admin/summary
  - read-only metrics, recent audit

UsersModule
  - GET /api/admin/users?search=&schoolId=&disabled=&page=&pageSize=
  - PATCH /api/admin/users/:userId
  - disable/enable, school assignment

SchoolsModule
  - GET /api/admin/schools
  - POST /api/admin/schools
  - PATCH /api/admin/schools/:schoolId
  - POST/DELETE school members

ChatModerationModule
  - GET /api/admin/chat/messages?channel=&schoolId=
  - DELETE /api/admin/chat/messages/:id
  - future: world ephemeral moderation strategy must be explicit

QuestionBankModule
  - GET /api/admin/question-bank/summary
  - GET /api/admin/question-bank/:subject
  - POST /api/admin/question-bank/:subject/items
  - PATCH /api/admin/question-bank/:subject/items/:id

AuditModule
  - read-only audit list from summary now
  - future: GET /api/admin/audit?type=&actor=&page=
```

### 2.3 路由与权限

Browser routes：

```text
GET /admin              -> public/admin/index.html
GET /admin/             -> same
GET /admin/*            -> same shell, client-side module routing
```

API 约定：

- 所有 `/api/admin/*` 必须 `requireAdmin`。
- 普通用户访问 `/admin` 时，页面显示登录/权限不足，不加载敏感数据。
- `admin.js` 不应读取或渲染普通 `state.user` 的完整对象；只保存 admin session summary。

建议新增：

```text
GET /api/admin/session -> { user: { id, username, role }, ok: true }
```

也可以短期复用 `/api/me`，但独立 session endpoint 更清晰。

### 2.4 API DTO 草案

```js
// GET /api/admin/summary
{
  userCount,
  schoolCount,
  activeSchoolCount,
  messageCount,
  catchCount,
  battleCount,
  pokemonCount,
  itemCount,
  remoteRuntimeCalls: false,
  dataStore,
  audit: [{ at, type, userId, targetUserId, entityType, entityId }]
}

// GET /api/admin/users
{
  users: [{ id, username, role, disabled, schoolId, schoolName, schoolRole, createdAt }],
  pagination: { page, pageSize, total, pageCount },
  filters: { search, schoolId, disabled }
}

// PATCH /api/admin/users/:userId
{ user: { id, username, disabled, schoolId, schoolRole } }
```

### 2.5 Frontend 任务

Frontend P0：入口拆分

1. 新增 `public/admin/index.html`，只加载 admin CSS/JS。
2. 在原 `public/index.html` 或 nav 中，admin 按钮跳转 `/admin`，不再在主 app 内渲染完整后台。
3. 新增 `public/admin/modules/api.js`，统一 `fetch`、JSON parse、错误 toast。
4. 验收：`node --check public/admin/admin.js`，普通用户进入 `/admin` 看不到数据。

Frontend P1：模块化渲染

1. Dashboard、Users、Schools、Chat、QuestionBank 每个模块一个文件。
2. 每个模块只导出 `mount(root, api)`，不共享隐式全局 state。
3. 表单提交后只刷新本模块数据，不全局重绘。
4. 所有动态内容必须 `escapeHtml/escapeAttr`，禁止拼接未转义用户输入。

Frontend P2：移动端后台

1. 桌面：sidebar module nav + content panel。
2. 移动端：module segmented control 或 accordion。
3. 表格在移动端改 card list，不横向滚动。
4. 危险动作 disable/delete 必须二次确认。

### 2.6 QA 任务

- 未登录访问 `/admin`：不返回后台数据。
- 普通用户访问 `/admin`：页面显示权限不足，所有 `/api/admin/*` 为 403。
- admin 可打开 Dashboard/Users/Schools/Chat/QuestionBank。
- 所有 admin 动态字段 XSS 测试：用户名、校园名、聊天内容、题目 prompt。
- 移动端 375px：无横向滚动，按钮可点击区域 >= 44px。

### 2.7 风险与取舍

必须做：独立 admin shell、权限边界、escape、基础模块。
可以后做：`server/admin-routes.mjs` 拆文件、audit 独立分页 API、admin 操作批处理。
不建议做：引入前端框架、把 admin 做成复杂路由系统、在后台直接编辑所有用户 JSON。

---

## 3. 用户互动系统：PK / 副本 / 私信 / 只读查看

### 3.1 权限矩阵

```text
能力                         world user  same school  friend  self  admin
搜索用户 public lite          yes         yes          yes     no    yes
发好友申请                   yes         yes          n/a     no    yes
查看好友宝可梦只读            no          no           yes     yes   yes
私信                         no          no           yes     no    admin moderation only
用户 PK                      later       P1           P1      no    observe/audit
共同下副本                    later       P2           P2      no    observe/audit
校园频道 @                   no          yes          yes     yes   moderation
世界频道 @                   P2 with quota / abuse controls
```

原则：儿童/学习产品中，失败惩罚必须轻，社交权限必须保守，所有互动写 audit。

### 3.2 用户 PK 模块

当前已有：

- `GET /api/battle/opponents`：主要返回野外 evolved sample 和自己的 pets。
- `POST /api/battle/wild-challenge`：野外挑战，胜利后当前 encounter 可捕捉。

下一步新增用户对战：

```text
GET  /api/battle/user-opponents?scope=friends|school
POST /api/battle/users/:targetUserId/challenge { petInstanceId }
GET  /api/battle/matches/:matchId
```

DTO：

```js
// POST /api/battle/users/:targetUserId/challenge
{
  match: {
    id,
    mode: 'user-vs-user',
    challengerUserId,
    defenderUserId,
    challengerPetInstanceId,
    defenderPetInstanceId,
    won,
    ratingDelta,
    rewards,
    penalties,
    createdAt
  },
  battle: {
    turns: [{ actor, move, damage, effectiveness, targetHp, log }],
    player: { hp, maxHp },
    opponent: { hp, maxHp }
  },
  user: publicUser
}
```

数据表可后置，但 MySQL 正规化后建议：

```text
user_battle_stats(user_id, wins, losses, rating, updated_at)
user_battle_matches(id, challenger_user_id, defender_user_id, winner_user_id, battle_payload JSON, reward_payload JSON, created_at)
```

约束：

- 只能挑战好友或同校用户；world scope 后做。
- 对方使用 active pet；不得修改对方 pet 资产。
- 奖励只写挑战者；防刷加 cooldown 或 daily cap。
- 输方不扣学习资源，不删除宠物。

Backend 任务：

1. 把 `resolveWildBattle` 的核心回合计算抽到 pure `resolveTurnBasedBattle()`。
2. 新增 user battle 的权限检查 `canChallengeUser({ me, target, scope })`。
3. 新增 `battleStats` legacy 字段或正规化表。
4. 单测覆盖：非好友不可挑战、disabled 用户不可挑战、不能挑战自己、对方 pet 不变、battle replay deterministic。

Frontend 任务：

1. 在好友详情/校园用户列表加“PK”入口。
2. 复用野外 battle arena，但文案区分“好友切磋”。
3. 显示奖励/积分变化，不显示对方敏感数据。

### 3.3 共同下副本

不要立刻做实时多人。推荐先做“异步协作副本”：用户发起，好友加入，系统按参与者完成学习任务进度结算。

API 草案：

```text
GET  /api/dungeon-runs?status=open|active|completed
POST /api/dungeon-runs { dungeonId, visibility: 'friends'|'school', maxParticipants }
POST /api/dungeon-runs/:runId/join
POST /api/dungeon-runs/:runId/complete-my-part { sessionId }
GET  /api/dungeon-runs/:runId
```

数据表：

```text
dungeon_runs(id, dungeon_id, owner_user_id, visibility, status, max_participants, reward_payload JSON, created_at, completed_at)
dungeon_participants(run_id, user_id, status, score, completed_at, reward_claimed, PRIMARY KEY(run_id,user_id))
```

MVP 规则：

- 只允许好友/同校加入。
- 每人完成自己的题目；不需要 websocket。
- 全员完成或超时后结算团队奖励。
- 奖励小而正向：经验、少量道具、小概率小喇叭。

风险：同步实时会引入复杂状态、断线重连、作弊问题；本阶段不建议做。

### 3.4 好友私信

当前已有：

```text
GET /api/private/messages/:friendUserId
POST /api/private/messages { toUserId, content }
```

下一步补齐：

```text
GET /api/private/conversations
PATCH /api/private/messages/:messageId/read
DELETE /api/private/messages/:messageId   // soft delete own side, later
```

DTO：

```js
// GET /api/private/conversations
{
  conversations: [{
    friend: { id, username, schoolId },
    lastMessage: { id, fromUserId, preview, createdAt },
    unreadCount
  }]
}
```

数据扩展：

- `private_messages` 增加 `read_at`、`hidden_by_sender`、`hidden_by_recipient` 可后做。
- 不要在 admin summary 中暴露私信正文；只能做数量和审计。

安全要求：

- 只允许 accepted friends 私信。
- content 长度继续 1-500。
- 前端所有内容转义。
- 后台默认不读取私信正文，除非未来明确做治理流程。

### 3.5 只读查看

当前已有：

```text
GET /api/friends/:userId/pokemon
```

边界规则：

- 只读 DTO 不返回声音播放所需敏感/额外字段，不显示进化、喂食、使用道具、设 active。
- 不允许通过 query 参数切换为完整 pokemon object。
- 只返回好友关系可见；校园用户的公开资料另设 endpoint。

建议新增：

```text
GET /api/users/:userId/public-profile
```

返回：用户名、校园、成就摘要、active pet 摘要、battleStats 摘要。不返回完整背包、学习错题、私信、passwordHash、session 信息。

---

## 4. UI 紧凑化原则

### 4.1 全局设计规则

必须做：

1. 中文正文 16px 左右，次要说明 12-14px；不要靠 text-shadow 提高可读性。
2. 移动端主导航固定 5 个以内：`首页 / 学习 / 精灵 / 捕捉 / 更多`。
3. 低频入口放“更多”或 `details`：背包、图鉴、错题本、每日任务、副本、聊天、后台。
4. 所有白底卡片文字使用深色 token；所有深底卡片文字使用浅色 token。
5. 功能卡优先压缩空白和重复说明，不牺牲点击区。
6. 动效遵守 `prefers-reduced-motion`。

可以后做：

- 设计 token 文件化。
- Storybook/视觉快照。
- 主题切换。

不建议做：

- 用阴影堆层级。
- 同一页放多个同等重量 CTA。
- 为每个页面独立发明颜色/间距。

### 4.2 徽章 logo 点击说明

需求：徽章/成就 logo 可点击说明。

前端任务：

1. 在成就/徽章渲染中，把 `.badge` 改为 button 或加内层 `button.badge-info-btn`。
2. 点击后打开轻量 dialog：名称、解锁条件、当前进度、奖励/学习意义。
3. 键盘可达：Enter/Space 打开，Esc 关闭。
4. 屏幕阅读器：`aria-label="查看徽章说明：{name}"`。

不要做：hover-only tooltip，移动端不可用。

验收：

- 成就未解锁也可查看说明。
- 文案不会撑破卡片。
- XSS：徽章名/说明转义。

### 4.3 能力值居中

当前 detail 区已有 `.compact-stats` 与 `.stat-pill`。下一步规则：

1. 能力值区标题、数值、总和居中；label 可短，避免一行塞太多中文。
2. 桌面 3 或 4 列；移动端 3 列或 2 列，不能横向滚动。
3. 总和 `total` 视觉上突出但不使用过重阴影。
4. 数值对齐以数字为主，避免 label 长度导致跳动。

QA：查看至少 3 个长中文名宝可梦、不同属性、多能力值组合；375px 无横向滚动。

### 4.4 背包紧凑

当前 `renderBag()` 一张卡里有说明、grid、item card，item card 又有 effect 和 hint，信息偏重。

建议：

```text
背包页首
  - 标题 + 3 个 filter chips: 全部 / 可使用 / 捕捉
  - 简短说明 1 行

Item compact card
  - sprite 40-48px
  - displayName
  - qty badge
  - category small
  - primary action only when usable
  - effect/hint 放 details 或 info icon
```

前端任务：

1. 添加 bag filter state：`all|usable|catch|evolution`。
2. `.bag-item` 改成紧凑 two-column：icon + text/action。
3. 长 effect 默认折叠。
4. 使用按钮文案统一：`使用`、`捕捉时选择`、`进化时自动消耗`。

验收：

- 10 个道具时首屏能看到更多 item。
- 移动端 item card 不超过必要高度。
- 使用经验糖果后 toast 不导致布局大跳动。

### 4.5 白底/深底文字对比

风险点：`public/styles.css` 同时保留早期 16-bit 深色 token 和后续 Apple-like token，某些 `.card`、`.detail`、`.learning-panel`、`.pokedex-panel` 继承链容易出现白底浅字或深底深字。

Frontend 任务：

1. 明确 token：

```css
--surface-light: rgba(255,255,255,.92);
--surface-dark: rgba(17,24,39,.90);
--text-on-light: #101828;
--text-on-light-muted: #475467;
--text-on-dark: #fff7df;
--text-on-dark-muted: #d0d5dd;
```

2. 给关键容器标注语义 class：`.surface-light`、`.surface-dark`。
3. 禁止在新代码里直接写 `color: var(--muted)`，必须根据 surface 选择。
4. 写静态 CSS smoke：搜索明显危险组合，例如 light background + `color: var(--muted)` 的新增规则。

QA：

- 首页卡片、图鉴详情、背包、聊天、admin 页面分别在白底和深底上截图检查。
- Lighthouse/浏览器 accessibility contrast 手动抽查核心文字。

---

## 5. Backend 可执行任务清单

### Backend B1：正规化 schema 静态落地

文件：

- `server/mysql-schema.sql`
- `test/mysql-user-domain-schema-static.test.mjs`

步骤：

1. 添加 `users.profile_version`、`users.normalized_at`。
2. 添加 `user_inventory_items`、`user_pokemon`、`user_pokedex_entries`。
3. 添加 `user_learning_stats`、`user_learning_sessions`、`user_wrong_book_entries`、`user_daily_learning`、`user_path_progress`。
4. 静态测试确认表、主键、外键、索引、CHECK/unique 存在。
5. 运行：`node --check server/index.mjs && npm test`。

验收：不改变现有 API；JSON store 测试通过。

### Backend B2：Repository mapper 纯函数

文件：

- `server/repositories/mappers.mjs`
- `test/user-domain-mappers.test.mjs`

步骤：

1. 实现 legacy user -> normalized row objects。
2. 实现 normalized rows -> legacy user。
3. 覆盖空值、重复 pokemon、active、bag qty 0、wrongBook hash。
4. 运行：`node --check server/repositories/mappers.mjs && npm test`。

验收：mapper 不访问 DB，不读写文件，可单测。

### Backend B3：回填与一致性检查脚本

文件：

- `scripts/backfill-user-domain-tables.mjs`
- `scripts/check-user-domain-normalization.mjs`

步骤：

1. dry-run 默认输出计数。
2. `--apply` 幂等 upsert。
3. check 脚本对比 legacy JSON 和拆表聚合计数。
4. 不输出敏感字段。

验收：本地 MySQL 可执行，失败时 exit code 非 0。

### Backend B4：用户 PK MVP

文件：

- `server/game-logic.mjs`
- `server/index.mjs` 或后续 `server/battle-routes.mjs`
- `test/game-logic.test.mjs`
- `test/api.test.mjs`

步骤：

1. 抽 `resolveTurnBasedBattle()` pure function。
2. 新增 `GET /api/battle/user-opponents?scope=friends|school`。
3. 新增 `POST /api/battle/users/:targetUserId/challenge`。
4. 奖励只影响发起者；对方只读。
5. 写 audit。

验收：非好友/非同校禁止；disabled 禁止；不能挑战自己；battle replay deterministic。

### Backend B5：异步共同副本 MVP

先等 B1-B3 完成后做。

文件：

- schema 添加 `dungeon_runs` / `dungeon_participants`
- routes 添加 `/api/dungeon-runs*`
- tests 覆盖权限、join、complete-my-part、结算

验收：无 websocket，无远程 API，JSON fallback 可用。

---

## 6. Frontend 可执行任务清单

### Frontend F1：独立 admin shell

文件：

- `public/admin/index.html`
- `public/admin/admin.js`
- `public/admin/admin.css`
- `public/admin/modules/api.js`
- `public/app.js` 中 admin 入口改为跳转

步骤：

1. 新建 admin html/css/js。
2. Admin shell 加 session check、module nav、toast。
3. 先接 Dashboard 和 Users 两个模块。
4. 原主 app 不再渲染完整 admin view，仅保留入口。
5. 运行：`node --check public/admin/admin.js && node --check public/app.js`。

验收：普通用户不能看到 admin 数据；admin 能看到 summary/users。

### Frontend F2：admin modules 补齐

文件：

- `public/admin/modules/schools.js`
- `public/admin/modules/chat.js`
- `public/admin/modules/question-bank.js`
- `public/admin/modules/audit.js`

步骤：

1. 每个 module 导出 `mount(root, api)`。
2. 所有动态 HTML 转义。
3. 危险动作二次确认。
4. 移动端表格转 card list。

验收：375px 无横向滚动；403/500 显示可理解错误。

### Frontend F3：徽章说明与能力值居中

文件：

- `public/app.js`
- `public/styles.css`

步骤：

1. 成就徽章点击打开 dialog。
2. `.compact-stats` 居中规则统一。
3. 增加键盘可达性。
4. 运行：`node --check public/app.js`。

验收：鼠标、键盘、移动端都能查看徽章说明。

### Frontend F4：背包紧凑化

文件：

- `public/app.js`
- `public/styles.css`

步骤：

1. 添加 filter chips。
2. item card 紧凑布局。
3. effect/hint 折叠。
4. 使用后局部刷新并保持 toast 稳定。

验收：10 个 item 时移动端首屏信息密度明显提升，无文本重叠。

### Frontend F5：白底/深底对比修复

文件：

- `public/styles.css`
- 可选新增 `test/public-css-contrast-static.test.mjs`

步骤：

1. 增加 surface token。
2. 给主要容器明确 light/dark surface。
3. 修复 `.learning-panel`、`.pokedex-panel`、`.detail-section`、`.bag-item`、admin cards 的文字颜色继承。
4. 静态测试限制新增危险组合。

验收：核心页面浅底深字、深底浅字；不依赖 text-shadow 可读。

---

## 7. QA 可执行任务清单

### QA Q1：数据正规化回归

命令：

```bash
npm test
npm run check
node --check server/index.mjs
node --check server/game-logic.mjs
DATA_STORE=mysql npm run mysql:setup
```

场景：

1. 注册、登录、开初始球。
2. 学习答题获得奖励。
3. 背包使用经验糖果。
4. 野外 encounter、基础形态捕捉、进化形态 PK 后捕捉。
5. 图鉴 seen/caught 更新。
6. JSON store 与 MySQL store response shape 对比。

### QA Q2：admin 权限与 XSS

场景：

1. 未登录 `/admin`。
2. 普通用户 `/admin`。
3. admin dashboard/users/schools/chat/question-bank。
4. 用户名、校园名、聊天内容、题目 prompt 注入 `<img onerror=...>` 时必须作为文本显示。
5. 所有 `/api/admin/*` 非 admin 403。

### QA Q3：互动系统

场景：

1. 好友申请、接受、拒绝、删除。
2. 私信仅好友可发；非好友 403。
3. 好友宝可梦只读：无声音、无喂食、无进化、无设 active。
4. 用户 PK：不能挑战自己、disabled、非好友/非同校；对方 pet 不被修改。
5. 共同副本：加入权限、个人完成、团队结算、重复领奖防护。

### QA Q4：UI 紧凑与可访问

设备宽度：375、390、768、1280。

检查：

1. 主导航移动端 5 个以内，更多入口可达。
2. 徽章说明可点击/键盘打开。
3. 能力值居中且不横向滚动。
4. 背包 item 密度提升，无文本重叠。
5. 白底/深底对比可读。
6. `prefers-reduced-motion` 下战斗/Three 舞台不造成眩晕。

---

## 8. 必须做 / 可以后做 / 不建议做

### 必须做

- 先做正规化 schema、mapper、回填 dry-run、校验脚本，再替换热点写入。
- `/admin` 独立页面和 admin-only API 权限边界。
- 用户 PK 和共同副本必须先定义权限矩阵和只读/写入边界。
- UI 紧凑化必须落到组件规则与 QA checklist。
- 每一步保留 JSON fallback 和现有 API shape。

### 可以后做

- 删除或废弃 users JSON 字段。
- generated unique column 保证 active pet 唯一。
- 实时共同副本、websocket、在线状态。
- admin audit 独立分页和复杂筛选。
- 视觉快照自动化。

### 不建议做

- 一次性重写 `server/index.mjs` 或 `public/app.js`。
- 引入 ORM、前端框架、状态管理库或重型 UI 组件库。
- 把私信正文暴露给 admin summary。
- 在 world chat 上贸然做无限持久化和公开 @，先做配额与治理。
- 为共同副本做实时同步，当前阶段异步协作足够。

---

## 9. 推荐执行顺序

```text
Day 1 backend:
  B1 schema static + B2 mapper pure tests

Day 1 frontend:
  F1 admin shell with Dashboard/Users

Day 1 QA:
  Q2 admin permission smoke + Q4 nav/contrast smoke

Day 2 backend:
  B3 backfill/check scripts + MySQL read from normalized tables

Day 2 frontend:
  F3 badge dialog / centered stats + F4 compact bag

Day 2 QA:
  Q1 JSON/MySQL shape comparison + bag/pokedex/catch regression

Day 3 backend:
  B4 user PK MVP

Day 3 frontend:
  PK entry from friends/school + battle replay UI reuse

Day 3 QA:
  Q3 user PK and readonly profile matrix

Later:
  async dungeon runs, message conversations/read state, admin audit pagination
```

结论：下一阶段的成败不在于增加多少功能，而在于把“用户资产、学习进度、后台权限、互动写入”从全局快照和单文件 UI 中拆出稳定边界。上述顺序能在不破坏现有本地优先约束的前提下，逐步提升并发安全、可测试性和后续扩展能力。
