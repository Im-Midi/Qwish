# JSON → MySQL 数据迁移指南

> Pet Paradise v1 默认使用 JSON 文件存储（`server/data/*.json`）。本文档说明何时、如何迁移到 MySQL，以及回滚方法。
>
> 维护者：韩明（Backend）
> 最近更新：v1 上线前

---

## 1. 何时需要切换到 MySQL

JSON store 足以应付 v1 的开机预期容量。但出现以下任一信号时应启动迁移评估：

| 信号 | 阈值 | 说明 |
|------|------|------|
| 注册用户数 | > 100 | JSON 全量加载 + 整文件写入开始出现延迟（>200ms） |
| `server/data/db.json` 体积 | > 20 MB | 文件 IO 成为瓶颈，单写阻塞所有请求 |
| 并发写请求 | 持续 > 5 RPS | `mutateDb` 串行写文件，会形成请求排队 |
| 单次 `mutateDb` 延迟 | p95 > 500ms | 已经影响用户体验 |
| 跨实例部署需求 | 任意 | JSON store 无法支持多实例（无共享状态） |
| 审计/数据分析需要 | 任意 | JSON 不可 SQL 查询，难以做留存/转化报表 |

> 不要在没有明确性能/扩展信号的情况下迁移。MySQL 引入新的运维负担（备份、容灾、版本升级），收益必须明确。

---

## 2. 迁移前准备

1. 通知所有团队成员 **进入维护窗口**，向用户公告（建议夜间低峰）。
2. 准备 MySQL 5.7+ / 8.0 实例，确认：
   - 字符集 `utf8mb4`，排序规则 `utf8mb4_unicode_ci`
   - `max_allowed_packet >= 16M`
   - 已为 `pet_paradise` 用户授予 CREATE / ALTER / INSERT / UPDATE / DELETE / SELECT 权限
3. 准备好 `.env` 中的：
   ```
   DATA_STORE=mysql
   MYSQL_HOST=...
   MYSQL_PORT=3306
   MYSQL_USER=pet_paradise
   MYSQL_PASSWORD=...
   MYSQL_DATABASE=pet_paradise_prod
   ```
4. 在测试环境完整跑一次本文步骤，确认无报错。

---

## 3. 步骤清单

### 步骤 1：停止 server

```bash
# 优雅退出（PID 文件或进程管理工具）
systemctl stop pet-paradise
# 或：kill -TERM <pid>
```

确认没有新请求进入。

### 步骤 2：备份 JSON 数据

```bash
cd D:\pet-paradise\pet-paradise
tar -czf server/data/backup-$(date +%Y%m%d-%H%M%S).tar.gz server/data/*.json
```

> Windows PowerShell 等价：`Compress-Archive -Path server/data/*.json -DestinationPath server/data/backup-yyyyMMdd-HHmmss.zip`

把备份复制到至少一个 **本机以外** 的位置。

### 步骤 3：创建 MySQL database + schema

```sql
CREATE DATABASE pet_paradise_prod
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_unicode_ci;

USE pet_paradise_prod;

-- 用户表
CREATE TABLE users (
  id INT PRIMARY KEY,
  username VARCHAR(64) NOT NULL UNIQUE,
  password_hash VARCHAR(128) NOT NULL,
  role VARCHAR(32) DEFAULT 'student',
  school_id INT NULL,
  school_role VARCHAR(32) NULL,
  disabled TINYINT(1) DEFAULT 0,
  profile JSON,
  learning JSON,
  battle_stats JSON,
  created_at DATETIME,
  updated_at DATETIME,
  INDEX idx_school (school_id),
  INDEX idx_role (role)
) ENGINE=InnoDB;

-- 宠物（pokemon 实例）
CREATE TABLE pokemon_instances (
  instance_id VARCHAR(64) PRIMARY KEY,
  user_id INT NOT NULL,
  pokemon_id INT NOT NULL,
  data JSON NOT NULL,
  created_at DATETIME,
  INDEX idx_user (user_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 背包
CREATE TABLE inventory (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  item_name VARCHAR(128) NOT NULL,
  count INT DEFAULT 0,
  UNIQUE KEY uk_user_item (user_id, item_name),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 图鉴
CREATE TABLE pokedex (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  pokemon_id INT NOT NULL,
  seen TINYINT(1) DEFAULT 0,
  caught TINYINT(1) DEFAULT 0,
  first_seen_at DATETIME,
  first_caught_at DATETIME,
  UNIQUE KEY uk_user_pokemon (user_id, pokemon_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 校园
CREATE TABLE schools (
  id INT PRIMARY KEY,
  name VARCHAR(60) NOT NULL,
  code VARCHAR(32) NOT NULL UNIQUE,
  invite_code VARCHAR(64) NOT NULL UNIQUE,
  city VARCHAR(40),
  description VARCHAR(200),
  active TINYINT(1) DEFAULT 1,
  created_at DATETIME,
  created_by INT
) ENGINE=InnoDB;

-- 频道消息
CREATE TABLE chat_messages (
  id BIGINT PRIMARY KEY,
  channel VARCHAR(32),
  school_id INT NULL,
  user_id INT NULL,
  content TEXT,
  hidden TINYINT(1) DEFAULT 0,
  created_at DATETIME,
  INDEX idx_channel_school (channel, school_id),
  INDEX idx_created (created_at)
) ENGINE=InnoDB;

-- 私信
CREATE TABLE private_messages (
  id BIGINT PRIMARY KEY,
  from_user_id INT NOT NULL,
  to_user_id INT NOT NULL,
  content TEXT NOT NULL,
  created_at DATETIME,
  INDEX idx_pair (from_user_id, to_user_id, created_at)
) ENGINE=InnoDB;

-- 好友关系
CREATE TABLE friendships (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_a INT NOT NULL,
  user_b INT NOT NULL,
  status VARCHAR(16) DEFAULT 'pending',
  created_at DATETIME,
  UNIQUE KEY uk_pair (user_a, user_b)
) ENGINE=InnoDB;

-- 对战记录
CREATE TABLE battle_history (
  id VARCHAR(64) PRIMARY KEY,
  scope VARCHAR(16),
  challenger_user_id INT,
  opponent_user_id INT NULL,
  winner VARCHAR(16),
  data JSON,
  created_at DATETIME,
  INDEX idx_users (challenger_user_id, opponent_user_id),
  INDEX idx_created (created_at)
) ENGINE=InnoDB;

-- 副本 session
CREATE TABLE coop_dungeon_sessions (
  id VARCHAR(64) PRIMARY KEY,
  data JSON NOT NULL,
  updated_at DATETIME
) ENGINE=InnoDB;

-- 审计日志（追加型）
CREATE TABLE audit_log (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  at DATETIME NOT NULL,
  type VARCHAR(64) NOT NULL,
  user_id INT NULL,
  target_user_id INT NULL,
  payload JSON,
  INDEX idx_at (at),
  INDEX idx_type (type),
  INDEX idx_user (user_id)
) ENGINE=InnoDB;

-- 题库（可选：当前由 question-bank schema 直查）
-- 见 server/store/* 中关于 question-bank 的部分。
```

> 上面是 v1 必需的 11 张表，与 `server/store/mysql.mjs` 的写路径对应。

### 步骤 4：跑 ETL 脚本

```bash
node scripts/migrate-json-to-mysql.mjs
```

**当前状态**：脚本骨架待实现（见 `scripts/migrate-json-to-mysql.mjs`，TODO 标注为"未来实现"）。

骨架伪代码：

```js
// scripts/migrate-json-to-mysql.mjs (未来实现)
import { loadDb } from '../server/store/json.mjs';
import mysql from 'mysql2/promise';

const db = await loadDb();
const conn = await mysql.createConnection({ /* MYSQL_* env */ });

await conn.beginTransaction();
try {
  // 1. 写 schools，再写 users（外键依赖）
  for (const s of db.schools || []) {
    await conn.query('INSERT INTO schools (...) VALUES (?, ...) ON DUPLICATE KEY UPDATE ...', [...]);
  }
  for (const u of db.users || []) { /* upsert user */ }

  // 2. 写每个用户的子表
  for (const u of db.users || []) {
    for (const pet of u.pokemon || []) { /* upsert pokemon_instances */ }
    for (const inv of u.inventory || []) { /* upsert inventory */ }
    for (const pd of u.pokedex || []) { /* upsert pokedex */ }
  }

  // 3. 写关系表
  for (const m of db.chatMessages || []) { /* insert chat_messages */ }
  for (const m of db.privateMessages || []) { /* insert private_messages */ }
  for (const f of db.friendships || []) { /* insert friendships */ }
  for (const b of db.battleHistory || []) { /* insert battle_history */ }
  for (const s of db.coopDungeonSessions || []) { /* insert coop_dungeon_sessions */ }
  for (const a of db.audit || []) { /* insert audit_log */ }

  await conn.commit();
} catch (err) {
  await conn.rollback();
  throw err;
}

console.log('ETL done. Run validation next.');
```

### 步骤 5：启动 server 并连接 MySQL

```bash
export DATA_STORE=mysql
export MYSQL_HOST=...
export MYSQL_PORT=3306
export MYSQL_USER=pet_paradise
export MYSQL_PASSWORD=...
export MYSQL_DATABASE=pet_paradise_prod
node server/index.mjs
```

或在 Windows PowerShell：

```powershell
$env:DATA_STORE = "mysql"
$env:MYSQL_HOST = "..."
# ...
node server/index.mjs
```

### 步骤 6：校验数据数量一致

```sql
-- 在 MySQL 中
SELECT 'users' AS table_name, COUNT(*) AS n FROM users
UNION ALL SELECT 'pokemon_instances', COUNT(*) FROM pokemon_instances
UNION ALL SELECT 'inventory', COUNT(*) FROM inventory
UNION ALL SELECT 'pokedex', COUNT(*) FROM pokedex
UNION ALL SELECT 'schools', COUNT(*) FROM schools
UNION ALL SELECT 'chat_messages', COUNT(*) FROM chat_messages
UNION ALL SELECT 'private_messages', COUNT(*) FROM private_messages
UNION ALL SELECT 'friendships', COUNT(*) FROM friendships
UNION ALL SELECT 'battle_history', COUNT(*) FROM battle_history
UNION ALL SELECT 'coop_dungeon_sessions', COUNT(*) FROM coop_dungeon_sessions
UNION ALL SELECT 'audit_log', COUNT(*) FROM audit_log;
```

和 JSON 中对应字段的 `.length` 进行比对（脚本可以打印 expected）。

附加 smoke 测试：
1. 用一个真实账号登录 — `/api/me` 应返回正确数据。
2. 抽 5 个用户检查 pokemon / inventory / pokedex 数量与 JSON 一致。
3. 发一条私信 / 聊天消息，检查写入 MySQL 成功。
4. `GET /api/health` 应返回 `"store": "mysql"`。

---

## 4. 回滚方式

如校验失败或 MySQL 出现异常：

1. 停 server：`systemctl stop pet-paradise`
2. 还原环境变量：
   ```
   DATA_STORE=json
   ```
   （或移除 `DATA_STORE`，默认值是 `json`）
3. 确认 `server/data/*.json` 文件还在原位（步骤 2 的备份未动）。如已被覆盖，从备份 tar.gz 还原：
   ```bash
   tar -xzf server/data/backup-YYYYMMDD-HHMMSS.tar.gz -C /
   ```
4. 启动 server：`node server/index.mjs`
5. 用 `GET /api/health` 确认 `"store": "json"`。
6. 复盘失败原因 — 大多数情况下是 MySQL schema 与 ETL 脚本字段不匹配，修脚本后重试。

> 双写过渡（同时写 JSON 和 MySQL）目前未实现 — v2 再考虑。v1 切换需走完整停机窗口。

---

## 5. 已知限制

- 当前 MySQL store 仅覆盖核心 6 表 upsert 写路径（v1 Wave 2 完成），细粒度索引和分表策略留待 v2。
- 题库（question bank）使用独立 schema，迁移不涉及。
- `clientErrors` 仍存 JSON — 量小，转 MySQL 价值低。
- 大对象（如 `learning` 嵌套 JSON）目前整列存 `JSON` 类型，未做拆表。如要分析单字段，使用 `JSON_EXTRACT`。

---

## 附录：联系人

- 数据问题：韩明（Backend）
- Schema / 索引设计：陆衡（Architect）
- 部署 / 运维：陆衡 + 张策
