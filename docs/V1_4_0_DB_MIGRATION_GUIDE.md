# v1.4.0 全数据 MySQL 持久化 — NG 操作手册

> NG 反馈"VIP 设了重启没"+"所有数据搬迁到数据库"。v1.4 真治本：6+ 张新表 persistence 接通。
> 本手册告诉你 4 步操作即可全持久化。

## 改动概览（PM + 4 Agent 并发）

| 角色 | 文件 | 改动 |
|---|---|---|
| PM 张策 | `server/store/mysql-store.mjs` | 加 `registerSchemaInit / registerHydrator / registerPersister` 钩子（line 48-60） |
| 陆衡 | `server/store/persistence/memberships.mjs` + `persistence/index.mjs` + `scripts/migrate-meta-to-tables.mjs` | `user_memberships` 真表 + 一次性 migrate |
| 沈喆 | `extended-schema.mjs DDL_PROMPT_TEMPLATES` + `persistence/prompt-templates.mjs` + `admin-extra.mjs` 4 路由改 SQL | `prompt_templates` 新表 + admin CRUD 走 SQL |
| 韩明 | `persistence/equipment.mjs` + `scripts/cron-expire-vip.mjs` + `admin.html` 加 VIP 监控 tab + `admin.js renderVipMonitor` | equipment 3 表 + 到期 cron + 监控 tab |
| 林墨 | `persistence/classes.mjs` + `persistence/knowledge-ladder-progress.mjs` | `classes` + 知识天梯进度 真表 |
| 柯林 | `scripts/verify-v14-persistence.mjs` + 本手册 | 端到端 verify 工具 |

## NG 操作 4 步

### 步骤 1：确保 MySQL users.meta 列存在（如果之前没建）

```cmd
cd D:\pet-paradise\pet-paradise
node server\scripts\setup-mysql.mjs
```

如果你已经跑过这个脚本可以跳过。脚本幂等。

### 步骤 2：启动 server 一次（触发 ensureExtendedSchema 建 7 张表）

```cmd
npm start
```

Server 启动时 `mysql-store.mjs` 的 `ensureExtendedSchemaOnce` 会跑 DDL 建：

- `user_memberships`
- `user_knowledge_ladder_progress`
- `equipment_items_templates`
- `user_equipment_inventory`
- `pet_equipment_slots`
- `classes`
- `prompt_templates`  ← v1.4 沈喆新加

启动日志应看到 `[mysql-store] ensureExtendedSchema OK` 或同类信息。
如果看到 warn 不阻塞 boot（第 11 坑 fallback），但 verify 脚本会发现缺表。

### 步骤 3：一次性把现有 users.meta JSON 内容拆到独立表

```cmd
node server\scripts\migrate-meta-to-tables.mjs
```

输出形如：

```
[migrate-meta-to-tables] memberships migrated: 12, users skipped (no meta): 0, total: 12
```

幂等可重跑（`ON DUPLICATE KEY UPDATE`）。

### 步骤 4：verify 持久化

```cmd
node server\scripts\verify-v14-persistence.mjs
```

输出（OK 状态）：

```
=== v1.4.0 persistence verify @ 2026-05-25T... ===

-- 表行数 --
    OK       12 rows  user_memberships
    OK        3 rows  user_knowledge_ladder_progress
    OK       45 rows  equipment_items_templates
    OK      156 rows  user_equipment_inventory
    OK       78 rows  pet_equipment_slots
  [WARN]      0 rows  classes
    OK        1 rows  prompt_templates

-- active VIP（user_memberships tier <> "free"）--
  共 2 行非 free
    user_id=1 tier=v2 expires=2026-06-25T... autoRenew=0 updated=... (30d left)
    user_id=5 tier=v3 expires=2026-12-25T... autoRenew=0 updated=... (210d left)

-- prompt_templates 列表 --
  共 1 行
    default-knowledge-ladder-all-all               knowledge-ladder     subj=GLOBAL    age=ALL        v=1 global=1 len=520 updated=...

=== verify done — 0 FAIL, 1 WARN ===
```

7 张表 0 FAIL 即 GO（WARN 是 classes/inventory 还没产生业务数据，admin 建班级或玩家入装后即填）。

### 步骤 5（可选）：定时跑 cron 自动到期降 VIP

Windows 计划任务每 5 分钟跑一次：

```cmd
schtasks /create /tn "pet-paradise-vip-expire" /tr "cmd /c cd /d D:\pet-paradise\pet-paradise && node server\scripts\cron-expire-vip.mjs >> logs\cron-vip.log 2>&1" /sc minute /mo 5
```

Linux crontab：

```
*/5 * * * * cd /path/to/pet-paradise && node server/scripts/cron-expire-vip.mjs >> logs/cron-vip.log 2>&1
```

或者 NG 手动跑一次试试：

```cmd
node server\scripts\cron-expire-vip.mjs
```

## 验收测试用例（"VIP 设了重启不丢"复现）

1. admin → 用户详情 → VIP 级别选 V2 + 到期 30 天后 + 保存
2. `node server\scripts\verify-v14-persistence.mjs` 应看到 `user_memberships` 新行 `tier=v2 expires=30 天后`
3. **重启 server**（npm start 重跑）
4. admin → 用户详情打开 → VIP 仍是 V2 / 30 天后到期 ✅
5. 把过期时间手动改成"昨天" + 保存
6. `node server\scripts\cron-expire-vip.mjs`
7. admin → 用户详情打开 → VIP 已变 free ✅

## 22 大 Windows 坑 → 现在第 23 坑

第 23 坑：**"DDL 已建表但 load/save 不读写" — dead DDL 模式**

v1.3.49 陆衡建了 6 张扩展表 DDL，但 `mysql-store.mjs` 一直只走 `users.meta` JSON 兜底，6 张表实际从未被读写。
任何 admin 加新表/字段必须配套：

- **DDL**（建表，extended-schema.mjs）
- **hydrator**（load 时读，挂到 db.users[i].xxx 等）
- **persister**（save 时写）
- **migrate**（一次性灌历史 JSON 数据到表）

4 件齐才算"真持久化"。v1.4 用 `register{SchemaInit,Hydrator,Persister}` 钩子模式让 4 件分别由 1 个 persistence 模块完成，
barrel `server/store/persistence/index.mjs` 启动 import 时全部注册到位。

## 遗留 P1（v1.5）

- ladder cron 嵌入 server 进程（不用外部 crontab）
- admin VIP 监控 tab 后端聚合 API（目前韩明用前端 filter）
- audit_events 也接 persister（目前 mysql-store 自己有 append-only 逻辑，不冲突）

## 出问题 troubleshooting

| 现象 | 原因 | 修复 |
|---|---|---|
| verify 报 `TABLE NOT EXISTS` | server 没启动过 / extended-schema 没跑 | 先 `npm start` 一次再 verify |
| verify 报 `ECONNREFUSED` | MySQL 没在跑 | `net start MySQL80`（Windows）或 `systemctl start mysql`（Linux） |
| verify 报 `ER_BAD_DB_ERROR` | 库不存在 | 跑 `node server\scripts\setup-mysql.mjs` |
| migrate 后 verify 仍 0 行 | users.meta 为空（fresh DB） | 正常，先在 admin grant 几个 VIP 再 verify |
| 重启后 VIP 还是丢 | persistence/memberships.mjs 没 import | grep `server/index.mjs` 是否 `import './store/persistence/index.mjs'` |
| admin prompt 编辑器看不到内容 | sched 没落表 / 沈喆模块没装 | 看 verify 输出 prompt_templates 行数；0 行就是没 seed |

## 关联文档

- `docs/V1_3_55_HOTFIX_NOTE.md` — v1.3.55 临时三层兜底，v1.4 治本接 prompt_templates 表
- `docs/DEVELOPMENT_GUIDE.md` — 新 Claude 入门级总览
- `HANDOFF_NEW_SESSION_v8.md` — 上轮交接（v1.3.0-v1.3.55 背景）
- 内存 `feedback_mysql_meta_column_fallback.md` — 第 11 坑（缺列 fallback）
- 内存 `feedback_field_name_contract.md` — 第 20 坑（前后端字段名契约）

—— 柯林 2026-05-25
