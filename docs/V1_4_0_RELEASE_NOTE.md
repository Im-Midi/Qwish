# v1.4.0 release · 全数据 MySQL 持久化迁移（2026-05-25）

> NG 一句话：「VIP 会员我刚才设置了，重启了为什么又没了？所有的数据全部需要搬迁到数据库里」。
>
> 真因 30 秒：v1.3.49 陆衡建好 6 张扩展表 DDL，但 mysql-store.mjs 一直从未读写这些表，所有数据走 users.meta JSON 兜底；NG MySQL 若没建 users.meta 列（第 11 坑 fallback 警告）→ 数据完全丢。
>
> v1.4.0 治本：PM 加 register 钩子 + 5 个 persistence 模块 + cron + verify + 手册，6 路真并发 1h 收官。

## CACHE_VERSION

`pp-v1.4.0-2026-05-25-db-migration-7tables-persisted`

---

## 一、6 路真并发派工（第 19 坑铁律实战 · 第 2 次）

| 角色 | 文件互斥 | 落码摘要 |
|---|---|---|
| PM 张策 | `server/store/mysql-store.mjs`（独占） | 加 `EXTRA_SCHEMA_INITS/HYDRATORS/PERSISTERS` + `registerSchemaInit/Hydrator/Persister` export + loadDb 末尾跑 hydrator + saveDb commit 前跑 persister + ensureExtendedSchemaOnce 后跑 schemaInit |
| 陆衡 | `server/store/persistence/memberships.mjs` + `persistence/index.mjs` barrel + `scripts/migrate-meta-to-tables.mjs` + `server/index.mjs` 加 barrel import | user_memberships 真表 hydrate/persist + 一次性迁 meta 到表 + 验证 mutateDb → saveDb 强制调（grant 路由零改动自动接通） |
| 沈喆 | `extended-schema.mjs` 加 `DDL_PROMPT_TEMPLATES` + `persistence/prompt-templates.mjs` + `admin-extra.mjs` line 1670-1965 4 处注释 | prompt_templates 新表 hydrate/persist；4 路由因 mutateDb 已自动接通 SQL，仅加注释；旧 `store/prompt-templates.mjs` 保留（纯无状态 helper） |
| 韩明 | `persistence/equipment.mjs` + `scripts/cron-expire-vip.mjs` + `admin.html` line 98-101 + `admin.js` line ~156 + ~2537 | equipment 3 表 hydrate/persist（real DDL 字段：`attached_to_pet_id` not `source_type` / `equipment_id` not `inventory_id`）+ 到期 cron + VIP 监控 sidebar tab + renderVipMonitor 195 行 |
| 林墨 | `persistence/classes.mjs` + `persistence/knowledge-ladder-progress.mjs` | classes（real DDL `head_teacher_id` / `grade` TINYINT 字段对齐）+ knowledge_ladder_progress（第 16 坑 todayDateKey 配对 + UTC 切片防时区偏） |
| 柯林 | `scripts/verify-v14-persistence.mjs` + `docs/V1_4_0_DB_MIGRATION_GUIDE.md` | 7 表 verify 脚本（缺表不崩 + active VIP 过期提示 + prompt_templates 列表）+ NG 4 步操作手册 |

**第 21 坑文件互斥** OK（6 路 Agent 都动各自独占文件 + admin-extra.mjs 沈喆/韩明动不同行号区段）。

---

## 二、PM register 钩子接通模式

`server/store/mysql-store.mjs` 加 3 个数组 + export 3 个 register 函数：

```js
const EXTRA_SCHEMA_INITS = [];   // 跑在 ensureExtendedSchemaOnce 之后（新表 DDL）
const EXTRA_HYDRATORS    = [];   // 跑在 loadMysqlDb 末尾（SQL → db）
const EXTRA_PERSISTERS   = [];   // 跑在 saveMysqlDb commit 之前（db → SQL）
export function registerSchemaInit(fn) { ... }
export function registerHydrator(fn)   { ... }
export function registerPersister(fn)  { ... }
```

每个 `persistence/<table>.mjs` 模块顶层 import + register。barrel `persistence/index.mjs` 用 dynamic import + try/catch（ERR_MODULE_NOT_FOUND 静默 warn），server/index.mjs 加 `import './store/persistence/index.mjs'` 一行触发。

**优势**：
- 未来加新表只写一个独立 persistence 模块即可，零改动 mysql-store.mjs
- 多 Agent 并发改新表完全文件互斥
- 失败模块 fallback 兜底（缺表/旧 MySQL 5.5）不阻塞 boot

---

## 三、7 张表持久化状态

| 表 | DDL 位置 | hydrator | persister | 迁移 | 状态 |
|---|---|---|---|---|---|
| user_memberships | extended-schema line 30-40 | memberships.mjs | memberships.mjs | migrate-meta-to-tables.mjs | ✅ |
| user_knowledge_ladder_progress | extended-schema line 43-55 | knowledge-ladder-progress.mjs | knowledge-ladder-progress.mjs | -（新表无历史） | ✅ |
| equipment_items_templates | extended-schema line 58-69 | equipment.mjs | equipment.mjs | seed 已有 | ✅ |
| user_equipment_inventory | extended-schema line 74-91 | equipment.mjs | equipment.mjs | -（v1.3.x 已用） | ✅ |
| pet_equipment_slots | extended-schema line 94-105 | equipment.mjs | equipment.mjs | -（v1.3.x 已用） | ✅ |
| classes | extended-schema line 107+ | classes.mjs | classes.mjs | -（meta 几乎没用过） | ✅ |
| prompt_templates | **v1.4 沈喆新加** extended-schema line 121-135 | prompt-templates.mjs | prompt-templates.mjs | seed 自愈 | ✅ |

---

## 四、NG 4 步操作（详 `docs/V1_4_0_DB_MIGRATION_GUIDE.md`）

```cmd
cd D:\pet-paradise\pet-paradise

# 1. 确保 MySQL users.meta 列存在（之前没跑就跑一次，幂等）
node server\scripts\setup-mysql.mjs

# 2. 启动 server 一次（触发 ensureExtendedSchema 建 7 张表 + barrel 注册）
npm start

# 3. 一次性把 users.meta.membership 灌进 user_memberships 表（幂等可重跑）
node server\scripts\migrate-meta-to-tables.mjs

# 4. verify 持久化
node server\scripts\verify-v14-persistence.mjs
```

**关键验收**：
- VIP 设了 → 重启 server → 仍在 ✅
- VIP 过期时间改成"昨天" → `node server\scripts\cron-expire-vip.mjs` → admin 看 VIP 已变 free ✅
- DeepSeek prompt 编辑保存 → 重启 server → 编辑内容仍在 ✅

---

## 五、第 23 坑入册：dead DDL 模式

**"DDL 已建表但 load/save 不读写"** — v1.3.49 陆衡建好 6 张表，但 mysql-store.mjs 从未读写，业务全走 users.meta JSON。

**判定标准**：grep `DDL_FOO` 看到 export const，再 grep mysql-store.mjs 看 hydrator/persister 是否有对应表 — 没有就是 dead DDL。

**v1.4 治本**：任何新表上线必备 4 件：
1. DDL（建表）
2. hydrator（load 时 SQL → db）
3. persister（save 时 db → SQL）
4. migrate 脚本（一次性灌历史数据）

缺 1 件就是 dead DDL，重启数据丢。register 钩子模式让 4 件由 1 个 persistence/*.mjs 模块封装。

---

## 六、遗留 P1（v1.5）

- **ladder cron 嵌入 server 进程**（用 setInterval，免外部 crontab）— 韩明
- **admin VIP 监控 tab 后端聚合 API** `/api/admin/vip-monitor`（目前韩明用前端 filter 兜底）— 陆衡
- **第 20 坑字段契约第 3 次复发预防**：admin.js 顶部加 `PROMPT_FIELD='template'` 常量 + linter 禁裸 `.content`
- **MySQL 5.5 fallback**：DATETIME(3) 不支持时降级 DATETIME(0) 自动重 DDL
- **OAuth 第三方登录**（v1.5 P0 沈喆）
- **真支付 SDK 接入**（v1.5 P0 韩明，等 NG 凭证）

---

## 七、22 坑 → 23 坑表

详见 `docs/LESSONS_LEARNED_WINDOWS_DEV.md`。

| # | 坑 | 标准修法 |
|---|---|---|
| 1-10 | v7 时代（Write NUL / mount 滞后 / cat>> 污染 / AskUserQuestion 弹窗等） | 详 v7 |
| 11 | MySQL users.meta 列缺失 | ER_BAD_FIELD_ERROR try/catch + flag |
| 12 | 出题 3 链路修 1 漏 2 | buildQuestionSet 层 |
| 13 | MySQL questions 脏数据 | SUBJECT_HINTS 嗅探剔除 |
| 14 | 前端引用未定义 SUBJECTS | Agent 必 grep verify 大写常量 |
| 15 | admin.js csrf 漏配 | ensureCsrfToken + 403 重试 |
| 16 | todayDateKey 配对漏写 | 任何 todayXxx 必配 dateKey |
| 17 | 配额提升前端不刷 | mutate 必触 state.user 重渲 |
| 18 | mount vs Windows 真实 | 信 Read 不信 bash |
| 19 | 7 Agent 并发派工 | 跨多角色必真按角色拆派 |
| 20 | 字段名契约错位 content/template | 前后端必同 schema 常量 |
| 21 | 并发 Agent 假覆盖同一文件 | 文件互斥派工 + 信 Read |
| 22 | npm 约束 vs sandbox vendor 下载 | Agent 只改引用 / NG PowerShell 落盘 |
| **23** | **dead DDL：建表但不读写** | **DDL + hydrator + persister + migrate 4 件齐才算持久化** |

---

PM 张策 v1.4.0 收官。NG 走 4 步即 GO。
