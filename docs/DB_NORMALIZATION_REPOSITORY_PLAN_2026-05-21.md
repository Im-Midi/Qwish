# Pet Paradise 下一阶段数据库正规化与 Repository 层落地方案

日期：2026-05-21
角色：Architecture 方案文档
范围：替代当前 `DATA_STORE=mysql` 下的 MySQL snapshot store；优先拆分 `users.pokemon` / `users.bag` / `users.pokedex` / `users.learning`；继续兼容 JSON fallback；不破坏现有 API；不引入重型框架。

## 1. 当前状态与问题

### 1.1 已有能力

当前 MySQL schema 已具备以下基础表：

- `users`：用户核心信息，但仍把 `profile`、`learning`、`daily`、`path_progress`、`pokedex`、`pokemon`、`bag` 存为 JSON。
- `schools`
- `chat_messages`：当前 load 时过滤 `world`，世界频道仍不入库。
- `friendships`
- `private_messages`
- `audit_events`
- `app_state`
- 题库相关表：`question_subjects` / `question_templates` / `question_materials` / `questions` / `question_generation_jobs` / `question_audit_logs`

题库当前状态：每学科已有 1000 approved；好友/私信 API 与前端入口已完成；世界频道不入库。

### 1.2 当前 MySQL store 的核心问题

`server/index.mjs` 当前采用快照式读写：

- `loadDb()`：`DATA_STORE=mysql` 时读取多张表，组装成内存中的 `db` 对象。
- `mutateDb(fn)`：先全量 `loadDb()`，业务代码修改内存对象，再 `saveMysqlDb(db)`。
- `saveMysqlDb(db)`：对部分表执行 `DELETE FROM ...` 后全量重新插入。

问题：

1. **写放大与并发风险**：单个背包数量变化会触发用户、学校、聊天、审计等快照重写；并发请求可能互相覆盖。
2. **难以查询与约束**：`users.pokemon` / `users.bag` / `users.pokedex` / `users.learning` 存在 JSON 中，无法可靠建立唯一约束、索引、排行榜或增量统计。
3. **Repository 边界缺失**：业务路由直接依赖 `db.users.find(...)` 和可变对象，切换存储实现成本高。
4. **迁移风险集中**：一次性替换 `loadDb/saveDb` 会影响注册、学习、捕捉、背包、校园、好友、私信、审计等全部 API。

## 2. 目标与非目标

### 2.1 目标

1. 在不破坏现有 API response shape 的前提下，把高频、核心、可查询的数据从用户 JSON 中拆表。
2. 建立轻量 Repository 层，做到业务逻辑调用“领域方法”，而不是直接操作快照。
3. 保留 JSON fallback：测试、离线开发、无 MySQL 环境仍可用 `server/data/db.json`。
4. 迁移支持双读/双写或回填校验，保证可回滚。
5. 不引入 ORM、Prisma、TypeORM 等重型框架；继续使用 `mysql2/promise`。

### 2.2 非目标

- 本阶段不重构全部 `server/index.mjs` 路由。
- 不改变前端 API 协议和字段名。
- 不把世界频道落库。
- 不迁移静态资源数据：`public/data/pokemon.json`、`public/data/items.json` 仍作为图鉴/物品 master data。
- 不改题库表结构，题库仅保持既有 MySQL 化成果。

## 3. 目标架构

### 3.1 分层

```text
Express routes / game flow
  ↓
Domain services（轻量函数：catch、reward、answer、profile update）
  ↓
Repositories（UserRepository / InventoryRepository / PokemonRepository / LearningRepository）
  ↓
Store adapters
  ├─ MySQL adapter：mysql2 + transaction
  └─ JSON adapter：读写 db.json，保持 fallback
```

### 3.2 Repository 设计原则

- **API 不破坏**：Repository 对外返回的 user 仍包含 `pokemon`、`bag`、`pokedex`、`learning`、`daily`、`pathProgress` 等字段。
- **内部可正规化**：MySQL adapter 从拆表读取后组装旧 shape；JSON adapter 直接读写旧 shape。
- **小步替换**：先实现 Repository，再逐个路由替换 `mutateDb` 中相关逻辑。
- **事务边界清晰**：捕捉、答题奖励、背包消耗等跨表写入必须放入同一个 transaction。
- **保留 legacy JSON 字段短期兼容**：迁移初期 `users.pokemon/bag/pokedex/learning` 可作为 mirror 或 fallback；稳定后再降级为 nullable/废弃字段。

## 4. 推荐表设计

以下 DDL 为方案草案，建议新增 migration 文件，例如：

- `server/migrations/2026-05-21-002-user-domain-normalization.sql`

也可以先追加到 `server/mysql-schema.sql`，但长期建议从单体 schema 走向版本化 migrations。

### 4.1 用户核心表调整

短期保留现有 JSON 列，避免硬切：

```sql
ALTER TABLE users
  ADD COLUMN profile_version INT NOT NULL DEFAULT 1,
  ADD COLUMN normalized_at DATETIME(3) NULL;
```

暂不删除：

- `learning JSON`
- `daily JSON`
- `path_progress JSON`
- `pokedex JSON`
- `pokemon JSON`
- `bag JSON`

### 4.2 Pokémon 实例表：替代 `users.pokemon`

```sql
CREATE TABLE IF NOT EXISTS user_pokemon (
  instance_id CHAR(36) PRIMARY KEY,
  user_id INT NOT NULL,
  pokemon_id INT NOT NULL,
  nickname VARCHAR(80) NULL,
  level INT NOT NULL DEFAULT 1,
  exp INT NOT NULL DEFAULT 0,
  friendship INT NOT NULL DEFAULT 0,
  source VARCHAR(40) NOT NULL DEFAULT 'legacy',
  active BOOLEAN NOT NULL DEFAULT FALSE,
  evolution_history JSON NOT NULL,
  obtained_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  INDEX idx_user_pokemon_user (user_id),
  INDEX idx_user_pokemon_user_active (user_id, active),
  INDEX idx_user_pokemon_pokemon (pokemon_id),
  CONSTRAINT fk_user_pokemon_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

约束策略：

- 允许一个用户拥有多个相同 `pokemon_id`。
- `active` 需要业务保证单用户最多一个；MySQL 不能用简单唯一索引表达“active=true only”时，可以增加生成列：

```sql
ALTER TABLE user_pokemon
  ADD COLUMN active_user_id INT GENERATED ALWAYS AS (CASE WHEN active THEN user_id ELSE NULL END) STORED,
  ADD UNIQUE KEY uq_user_one_active_pokemon (active_user_id);
```

如果 MySQL 版本或迁移复杂度不适合 generated column，则先用事务内 `UPDATE user_pokemon SET active = false WHERE user_id = ?` + 单元测试保证。

### 4.3 背包表：替代 `users.bag`

```sql
CREATE TABLE IF NOT EXISTS user_inventory_items (
  user_id INT NOT NULL,
  item_id INT NOT NULL,
  item_name VARCHAR(120) NOT NULL,
  quantity INT NOT NULL DEFAULT 0,
  item_snapshot JSON NULL,
  acquired_at DATETIME(3) NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, item_id),
  INDEX idx_inventory_item_name (item_name),
  CONSTRAINT fk_inventory_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_inventory_quantity_non_negative CHECK (quantity >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

设计说明：

- `item_id` 与 `public/data/items.json` 对齐。
- `item_snapshot` 用于兼容旧 API 返回中的 `displayName/category/cost/effect/sprite`，但读取时应优先用本地 master data 补全。
- 数量为 0 的物品可删除，也可保留；建议 Repository 对外过滤 `quantity <= 0`。

### 4.4 图鉴表：替代 `users.pokedex`

```sql
CREATE TABLE IF NOT EXISTS user_pokedex_entries (
  user_id INT NOT NULL,
  pokemon_id INT NOT NULL,
  seen_count INT NOT NULL DEFAULT 0,
  caught_count INT NOT NULL DEFAULT 0,
  first_seen_at DATETIME(3) NULL,
  last_seen_at DATETIME(3) NULL,
  first_caught_at DATETIME(3) NULL,
  last_caught_at DATETIME(3) NULL,
  regions JSON NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, pokemon_id),
  INDEX idx_pokedex_pokemon (pokemon_id),
  INDEX idx_pokedex_seen (user_id, seen_count),
  INDEX idx_pokedex_caught (user_id, caught_count),
  CONSTRAINT fk_pokedex_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

### 4.5 学习总览表：拆 `users.learning` 的计数部分

```sql
CREATE TABLE IF NOT EXISTS user_learning_stats (
  user_id INT PRIMARY KEY,
  total_answered INT NOT NULL DEFAULT 0,
  correct_answered INT NOT NULL DEFAULT 0,
  streak INT NOT NULL DEFAULT 0,
  best_streak INT NOT NULL DEFAULT 0,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_learning_stats_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

### 4.6 学习 session 表：拆 `users.learning.sessions`

```sql
CREATE TABLE IF NOT EXISTS user_learning_sessions (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  subject VARCHAR(32) NOT NULL,
  difficulty TINYINT NULL,
  total INT NOT NULL DEFAULT 0,
  correct INT NOT NULL DEFAULT 0,
  reward JSON NULL,
  source VARCHAR(40) NOT NULL DEFAULT 'api',
  started_at DATETIME(3) NULL,
  completed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  payload JSON NULL,
  INDEX idx_learning_sessions_user_completed (user_id, completed_at),
  INDEX idx_learning_sessions_subject_completed (subject, completed_at),
  CONSTRAINT fk_learning_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

### 4.7 错题本表：拆 `users.learning.wrongBook`

```sql
CREATE TABLE IF NOT EXISTS user_wrong_book_entries (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  question_id BIGINT NULL,
  subject VARCHAR(32) NOT NULL,
  prompt_hash CHAR(64) NULL,
  prompt TEXT NOT NULL,
  answer TEXT NULL,
  user_answer TEXT NULL,
  explanation TEXT NULL,
  wrong_count INT NOT NULL DEFAULT 1,
  last_wrong_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  resolved_at DATETIME(3) NULL,
  payload JSON NULL,
  INDEX idx_wrong_book_user_last (user_id, last_wrong_at),
  INDEX idx_wrong_book_subject (subject),
  UNIQUE KEY uq_wrong_book_user_prompt_hash (user_id, prompt_hash),
  CONSTRAINT fk_wrong_book_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

说明：

- 如果题目来自 MySQL `questions`，填 `question_id`。
- 如果来自 JSON fallback 或临时生成，填 `prompt_hash` 与 payload。

### 4.8 每日学习表：后续替代 `users.daily`

虽然本任务重点是 `learning`，但答题逻辑通常同时更新 daily，建议同批迁移：

```sql
CREATE TABLE IF NOT EXISTS user_daily_learning (
  user_id INT NOT NULL,
  learning_date DATE NOT NULL,
  answered INT NOT NULL DEFAULT 0,
  correct INT NOT NULL DEFAULT 0,
  claimed BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, learning_date),
  CONSTRAINT fk_daily_learning_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

### 4.9 学习路径进度：后续替代 `users.path_progress`

```sql
CREATE TABLE IF NOT EXISTS user_path_progress (
  user_id INT NOT NULL,
  path_key VARCHAR(120) NOT NULL,
  node_key VARCHAR(120) NOT NULL,
  status ENUM('locked','available','completed') NOT NULL DEFAULT 'available',
  progress INT NOT NULL DEFAULT 0,
  payload JSON NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, path_key, node_key),
  CONSTRAINT fk_path_progress_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

## 5. Repository 接口建议

建议新增目录：

```text
server/repositories/
  index.mjs
  json-store.mjs
  mysql-store.mjs
  mappers.mjs
```

### 5.1 Store factory

```js
// server/repositories/index.mjs
export function createRepositories({ dataStore = process.env.DATA_STORE, mysqlConfig, dbFile, masterData }) {
  return dataStore === 'mysql'
    ? createMysqlRepositories({ mysqlConfig, masterData })
    : createJsonRepositories({ dbFile, masterData });
}
```

### 5.2 UserRepository

```js
userRepo.findById(userId)                 // 返回旧 API shape 的 user
userRepo.findByUsername(username)
userRepo.createUser(input)
userRepo.updateProfile(userId, patch)
userRepo.setDisabled(userId, disabled)
userRepo.withTransaction(fn)
```

### 5.3 PokemonRepository

```js
pokemonRepo.listUserPokemon(userId)
pokemonRepo.addPokemon(userId, pet)
pokemonRepo.setActivePokemon(userId, instanceId)
pokemonRepo.updatePokemon(userId, instanceId, patch)
pokemonRepo.recordPokedexSeen(userId, pokemonId, { regionId, at })
pokemonRepo.recordPokedexCaught(userId, pokemonId, { regionId, at })
pokemonRepo.getPokedex(userId)            // 返回旧 shape：{ [pokemonId]: entry }
```

### 5.4 InventoryRepository

```js
inventoryRepo.listBag(userId)             // 返回旧 shape：[{ id, name, displayName, ..., qty }]
inventoryRepo.addItem(userId, item, qty)
inventoryRepo.consumeItem(userId, itemId, qty)
inventoryRepo.setQuantity(userId, itemId, qty)
```

### 5.5 LearningRepository

```js
learningRepo.getLearning(userId)          // 返回旧 shape：{ totalAnswered, correctAnswered, streak, bestStreak, wrongBook, sessions }
learningRepo.recordAnswerSession(userId, result)
learningRepo.addWrongBookEntry(userId, entry)
learningRepo.resolveWrongBookEntry(userId, entryId)
learningRepo.getDaily(userId, date)
learningRepo.updateDaily(userId, date, patch)
learningRepo.claimDailyReward(userId, date)
```

### 5.6 兼容聚合方法

为了最小侵入替换当前 `loadDb()` 模式，可先提供：

```js
userRepo.hydrateUser(userCore)
userRepo.toLegacyDbSnapshot()             // 仅测试/迁移脚本使用，不建议路由长期依赖
```

这样第一阶段可以把 `loadMysqlDb()` 内部读取拆表并组装旧 `db`，不立刻改所有业务路由。

## 6. 迁移顺序

### Phase 0：准备与观测（低风险）

1. 新增 migration SQL，创建拆分表，不改现有路由。
2. 新增 mappers：
   - `legacyUserToRows(user)`
   - `rowsToLegacyUser(core, rows)`
3. 新增静态测试，确认 schema 包含必要表、主键、索引、外键。
4. 新增 dry-run 脚本：读取 `users` JSON 字段，打印将迁移的 pokemon/bag/pokedex/learning 数量，不写库。

验收：

```bash
npm test
DATA_STORE=mysql npm run mysql:setup
```

### Phase 1：一次性回填（仍保留 snapshot store）

新增脚本：

```bash
node scripts/backfill-user-domain-tables.mjs --dry-run
node scripts/backfill-user-domain-tables.mjs --apply
```

回填顺序：

1. `user_learning_stats`
2. `user_daily_learning`
3. `user_pokemon`
4. `user_inventory_items`
5. `user_pokedex_entries`
6. `user_learning_sessions`
7. `user_wrong_book_entries`
8. 更新 `users.normalized_at`

幂等规则：

- `user_pokemon.instance_id` 用 legacy `instanceId`；缺失时生成 UUID，但必须回写 legacy JSON 或记录 mapping，避免重复。
- `user_inventory_items` 使用 `ON DUPLICATE KEY UPDATE quantity = VALUES(quantity)`。
- `user_pokedex_entries` 使用 `(user_id, pokemon_id)` upsert。
- `wrong_book` 如有 `prompt_hash` 用唯一键去重；没有 hash 时允许重复，但迁移脚本应生成 hash。

### Phase 2：MySQL 读拆表，JSON 仍 fallback

改造 `loadMysqlDb()`：

- 从 `users` 读取核心字段。
- 优先从新表读取 `pokemon/bag/pokedex/learning/daily/pathProgress` 并组装 legacy user。
- 如果某个用户 `normalized_at IS NULL` 或拆表为空，则 fallback 到 `users.* JSON`。

此阶段不改变路由业务代码，只替代 MySQL snapshot 的“读来源”。

### Phase 3：MySQL 写双写，降低回滚风险

改造 `saveMysqlDb(db)`：

- 保留 legacy JSON 写入。
- 同时 upsert 新拆分表。
- 避免对新表全量 `DELETE`；按 user 粒度同步：
  - `user_pokemon`：按 `instance_id` upsert，删除当前 user 下 legacy 中不存在的 instance。
  - `user_inventory_items`：按 `(user_id, item_id)` upsert，数量 <= 0 删除。
  - `user_pokedex_entries`：upsert。
  - `user_learning_stats/daily/sessions/wrong_book`：upsert/append。

此阶段 API 行为不变，但 MySQL 数据已经可查询。

### Phase 4：Repository 渐进替换热点路由

优先替换写频高、并发覆盖风险高的路由：

1. 背包消耗/奖励：`inventoryRepo.addItem/consumeItem`
2. 捕捉/伙伴更新：`pokemonRepo.addPokemon/recordPokedex*`
3. 答题提交：`learningRepo.recordAnswerSession` + `inventoryRepo.addItem` 奖励事务
4. 设置 active Pokémon
5. 注册/开局 starter ball

替换后，相关路由不再调用全量 `mutateDb()`；MySQL adapter 用事务，JSON adapter 继续用文件级读写。

### Phase 5：停止 MySQL legacy JSON 写入（可选，稳定后）

条件：

- 线上/本地 MySQL 拆表数据连续一段时间校验通过。
- 所有热点路由已通过 Repository 写拆表。
- `DATA_STORE=json` 测试仍通过。

动作：

- MySQL 下不再更新 `users.pokemon/bag/pokedex/learning` JSON，或仅保留定期 snapshot 用于备份。
- schema 中 JSON 列标记为 deprecated，不立即删除。

## 7. API 不破坏策略

### 7.1 Response shape 保持

所有现有 API 继续返回旧字段：

```js
{
  id,
  username,
  role,
  profile,
  learning: {
    totalAnswered,
    correctAnswered,
    streak,
    bestStreak,
    wrongBook,
    sessions
  },
  daily,
  pathProgress,
  pokedex,
  pokemon,
  bag,
  openedStarterBall,
  schoolId,
  schoolRole,
  disabled
}
```

字段映射要求：

- `user_pokemon.instance_id` → `pokemon[].instanceId`
- `user_pokemon.pokemon_id` → `pokemon[].pokemonId`
- `user_inventory_items.quantity` → `bag[].qty`
- `user_pokedex_entries` → `pokedex[String(pokemon_id)]`
- `user_learning_stats + sessions + wrong_book` → `learning`

### 7.2 Request 行为保持

现有前端不需要知道数据已拆表：

- 捕捉成功仍看到 `pokemon` 增加、`pokedex` 更新、球消耗。
- 答题提交仍看到 `learning/daily/bag` 更新。
- 领取奖励仍看到 `daily.claimed` 与 `bag` 更新。
- 好友、私信、校园 API 不受影响。

### 7.3 Feature flag

建议增加环境变量：

```bash
DATA_STORE=json|mysql
MYSQL_USER_DOMAIN_TABLES=off|read|dualwrite|repo
```

含义：

- `off`：当前行为，完全依赖 users JSON。
- `read`：MySQL 读新表，缺失 fallback 到 users JSON。
- `dualwrite`：MySQL 写 legacy JSON + 新表。
- `repo`：热点路由使用 Repository 直接写新表。

默认：

- 本地测试：`DATA_STORE=json`
- MySQL 开发：`DATA_STORE=mysql MYSQL_USER_DOMAIN_TABLES=read`，稳定后切 `dualwrite/repo`

## 8. JSON fallback 策略

JSON fallback 不是临时 hack，而是正式 adapter：

1. `DATA_STORE=json` 时不需要 MySQL，不执行 MySQL migration。
2. JSON adapter 暴露与 MySQL adapter 相同 Repository 方法。
3. JSON adapter 内部仍使用 `db.users[].pokemon/bag/pokedex/learning`。
4. 所有 Repository contract tests 必须同时跑 JSON adapter；MySQL adapter 在有本地 MySQL 时跑 integration tests。
5. 避免在业务层写 `if DATA_STORE === 'mysql'`；分支集中在 store factory。

## 9. 测试策略

### 9.1 静态 schema 测试

新增/扩展测试：

- `test/mysql-user-domain-schema-static.test.mjs`

检查点：

- DDL 中存在：`user_pokemon`、`user_inventory_items`、`user_pokedex_entries`、`user_learning_stats`、`user_learning_sessions`、`user_wrong_book_entries`、`user_daily_learning`。
- 每张表有主键/唯一键。
- 高频查询字段有索引：`user_id`、`pokemon_id`、`item_name`、`completed_at`。
- 外键指向 `users(id)`。
- 仍保留 `users` JSON 列，确保兼容阶段 API 不破坏。

### 9.2 Mapper 单元测试

新增：

- `test/user-domain-mappers.test.mjs`

覆盖：

- legacy user → rows → legacy user 等价。
- bag 数量 0 被过滤。
- pokedex key 字符串化。
- learning 空字段补默认值。
- Pokémon active 缺失时首个 active 的 normalize 行为保持。

### 9.3 Repository contract tests

新增：

- `test/repositories-json-contract.test.mjs`
- `test/repositories-mysql-contract.test.mjs`（本地 MySQL 可用时运行；CI 可跳过或用服务容器）

同一组 contract：

1. 创建用户。
2. 添加 Pokémon，设置 active。
3. 添加/消耗背包物品。
4. record seen/caught pokedex。
5. 提交答题 session，更新 stats/wrongBook/daily。
6. 重新读取用户，确认 legacy shape 与当前 API 预期一致。

### 9.4 API 回归测试

扩展现有 `test/api.test.mjs`：

- `DATA_STORE=json` 跑全量。
- `DATA_STORE=mysql MYSQL_USER_DOMAIN_TABLES=read/dualwrite/repo` 在本地跑关键路径：注册、starter ball、答题、奖励、捕捉、好友、私信。

### 9.5 迁移校验脚本

新增脚本：

```bash
node scripts/verify-user-domain-backfill.mjs
```

校验：

- 每个用户 legacy JSON 的 pokemon 数量 = `user_pokemon` 数量。
- bag 中 `qty > 0` 的数量与 `user_inventory_items.quantity > 0` 一致。
- pokedex entry 数量一致。
- learning stats 数值一致。
- sessions/wrongBook 数量一致或符合去重规则。

## 10. 事务与并发策略

### 10.1 捕捉事务

捕捉成功应在单事务内完成：

1. 锁定用户背包相关球记录：`SELECT ... FOR UPDATE`。
2. 消耗球：`UPDATE user_inventory_items SET quantity = quantity - 1 ... WHERE quantity >= 1`。
3. 插入 `user_pokemon`。
4. upsert `user_pokedex_entries` 的 seen/caught。
5. 写 `audit_events`。
6. commit。

### 10.2 答题奖励事务

1. upsert `user_learning_stats`。
2. 插入 `user_learning_sessions`。
3. upsert `user_daily_learning`。
4. 对错题 upsert/append `user_wrong_book_entries`。
5. 奖励写 `user_inventory_items` 或 `user_pokemon`。
6. 写 `audit_events`。

### 10.3 active Pokémon

```sql
UPDATE user_pokemon SET active = FALSE WHERE user_id = ?;
UPDATE user_pokemon SET active = TRUE WHERE user_id = ? AND instance_id = ?;
```

这两步必须在同一 transaction 中执行。

## 11. 推荐落地任务拆分

### Backend A：Schema + migration

- 新增 migration SQL。
- 扩展 `setup-mysql.mjs` 或 migration runner。
- 新增 static schema tests。

### Backend B：Mapper + backfill

- 新增 mappers。
- 新增 backfill dry-run/apply 脚本。
- 新增 verify 脚本。

### Backend C：Repository adapter

- 新增 Repository interfaces。
- 实现 JSON adapter。
- 实现 MySQL adapter 的 read + dualwrite。
- Contract tests。

### Backend D：热点路由替换

按顺序替换：

1. inventory reward/consume
2. catch/pokedex/pokemon
3. learning submit/daily reward
4. active Pokémon / starter ball

### QA

- 维护 API regression matrix。
- 对比 JSON 与 MySQL mode 的响应 shape。
- 验证无远程 API / 无 CDN 回归。

## 12. 验收清单

### 阶段性验收：schema + backfill

- [ ] `npm test` 通过。
- [ ] `npm run mysql:setup` 通过。
- [ ] backfill dry-run 输出合理数量。
- [ ] apply 后 verify 通过。
- [ ] 旧 API response shape 不变。

### 阶段性验收：Repository dualwrite

- [ ] `DATA_STORE=json npm test` 通过。
- [ ] `DATA_STORE=mysql MYSQL_USER_DOMAIN_TABLES=dualwrite npm test` 本地通过。
- [ ] 多次重复执行 backfill/dualwrite 不产生重复 Pokémon/错题/session。
- [ ] 捕捉、答题奖励、背包消耗在并发请求下无负库存。

### 最终验收：repo mode

- [ ] 热点路由不再全量 `DELETE FROM users` 后重插。
- [ ] MySQL 下 `saveMysqlDb` 不再作为常规请求写路径。
- [ ] JSON fallback 仍能完整运行测试。
- [ ] 文档更新迁移状态与回滚方式。

## 13. 回滚方案

任何阶段失败都应能回滚：

1. `MYSQL_USER_DOMAIN_TABLES=off`：回到当前 users JSON 行为。
2. 保留 `users.* JSON` mirror，短期不删除。
3. 拆分表只追加/更新，不作为唯一数据源，直到 Phase 5。
4. backfill 脚本幂等；错误数据可按 `user_id` 删除拆表后重跑。
5. API 未改 shape，前端无需回滚。

## 14. 推荐下一步

最小可交付顺序：

1. 新增 migration SQL + static schema test。
2. 新增 mapper + mapper unit tests。
3. 新增 backfill dry-run/apply + verify。
4. 改造 `loadMysqlDb()`：读拆表，缺失 fallback JSON。
5. 改造 `saveMysqlDb()`：dualwrite 新表，但仍保留 JSON mirror。
6. 再逐步引入 Repository 到捕捉/背包/学习热点路由。

这样可以在不大改业务代码的前提下，先把 MySQL 数据结构正规化落地，并给 PM 可调度的分工与验收标准。
