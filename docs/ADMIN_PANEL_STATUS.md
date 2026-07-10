# Admin 面板现状与缺口（v1.0 → v1.1）

**日期**：2026-05-24
**负责**：许斌（前端）+ 韩明（后端）
**文件**：`public/admin.html`（91 行）+ `public/admin.js`（156 行，原 127 + 本次 +29）

---

## 一、admin.html 现有功能清单（只读 dashboard）

入口：登录 admin 账号 → 访问 `/admin`。

### 1. 顶栏（admin-shell-header）
- 返回前台链接
- 旧后台入口链接（`/#admin`）
- **刷新** 按钮（id=`refreshDashboard`） — 重新拉所有数据
- **v2 迁移预演** 按钮（id=`migrateV2DryRun`，本次新增） — 调 `/api/admin/migrate-pokemon-to-creatures` dry-run

### 2. 主体（panel-grid，7 个面板，全部只读渲染）
| 面板 | 数据源 | 内容 |
| --- | --- | --- |
| `statusPanel` | `/api/health` | 系统状态卡 |
| `systemMetrics` | `/api/admin/summary` | 系统健康指标 |
| `questionBankStatus` | `/api/admin/question-bank/summary` | 5 科 1000 题达标进度（math/english/chinese/science/logic） |
| `peopleMetrics` | summary | 用户 / 校园数 |
| `socialMetrics` | summary | 聊天 / 好友 数 |
| `battleMetrics` | summary | 好友 PK / 野外 / 捕捉 / 总战斗 |
| `normalizationMetrics` | summary | MySQL 正规化切片 |
| `activityList` | summary.audit | 近期审计前 8 条 |

### 3. JS 总入口
- `loadDashboard()` — `Promise.all` 拉 3 个 API 后渲染
- `refreshDashboard` click → `loadDashboard()`
- **`migrateV2DryRun` click → `runV2MigrateDryRun()`（本次新增）**
- 启动时自动调一次 `loadDashboard()`

---

## 二、本次新增内容

### 1. v2 迁移 dry-run 按钮
**理由**：韩明上轮在 `server/index.mjs:2125` 加了 `POST /api/admin/migrate-pokemon-to-creatures`（默认 dryRun=true，必须显式 `false` 才真跑）。该路由原本只能用 curl/Postman 触发，admin 面板没有入口。本次补一个最小按钮。

**改动位置**：
- `public/admin.html` line 21 — 新增 `<button id="migrateV2DryRun">v2 迁移预演</button>`
- `public/admin.js` line 128-156 — 新增 `runV2MigrateDryRun()` handler 与事件绑定

**行为**：
1. 点击 → confirm 二次确认
2. POST `/api/admin/migrate-pokemon-to-creatures` body `{"dryRun": true}`
3. 在 statusPanel 渲染 `summary` 字段：usersAffected / petsMigrated / creaturesCreated / elapsedMs
4. 期间 button 禁用 + 文字改"预演中…"
5. 完成或出错恢复

**安全**：
- 仅 dry-run（前端硬编码 `dryRun: true`），不会写库
- 后端 `requireAdmin` 中间件保护
- 真跑 migrate 仍需走 API/CLI，不开放给 UI（避免误点）

---

## 三、缺什么（v1.1 排队）

按 NG 优先级，admin 面板下一波迭代清单：

| # | 功能 | 后端路由（已存在） | 优先级 |
| --- | --- | --- | --- |
| 1 | 用户列表 + 搜索 + 角色编辑 | `GET /api/admin/users` / `PATCH /api/admin/users/:id` | P0 |
| 2 | 用户金币代充 | `POST /api/admin/users/:userId/admin-topup` | P0 |
| 3 | 用户金币赠送 | `POST /api/admin/users/:userId/grant-coins` | P1 |
| 4 | 学校列表 + 编辑 | `GET /api/admin/schools` | P1 |
| 5 | 聊天消息审核（隐藏） | `GET /api/admin/chat/messages` / `DELETE /api/admin/chat/messages/:id` | P0 |
| 6 | creatures 单条编辑 | `PATCH /api/admin/creatures/:id` | P1 |
| 7 | creatures 热重载 | `POST /api/admin/creatures/reload` | P2 |
| 8 | 题库新增 / 编辑 | `POST/PATCH /api/admin/question-bank/:subject/items[/id]` | P1 |
| 9 | 学习路径节点 CRUD | `POST/PATCH /api/admin/learning-path/:pathId/...` | P2 |
| 10 | 金币流水查询 | `GET /api/admin/coin-transactions` | P2 |
| 11 | 客户端错误日志 | `GET /api/admin/client-errors` | P2 |
| 12 | v2 migrate 真跑按钮（带四次确认） | `POST .../migrate-pokemon-to-creatures` `{dryRun:false}` | P1 |

**注**：后端路由都已就绪（`server/index.mjs`），缺的全部是前端 UI。v1.1 admin 增强是 NG 标记的重点。

---

## 四、约束与不动结论

- 本次**不动** v1.0 已稳定的 7 个数据面板渲染逻辑
- 本次**不引入** SyntaxError（仅 append-only 加 button + handler）
- 本次**未重启** server（纯前端改动，无 server 路由变化）
- 本次新增代码总量：**30 行**（html 1 + js 29），低于 50 行上限

---

## 五、验收建议（NG 本机）

1. 强刷 `/admin`
2. 顶栏应看到两个按钮："刷新" 和 "v2 迁移预演"
3. 点 "v2 迁移预演" → 弹 confirm → 确认 → statusPanel 显示 dry-run 结果（usersAffected / petsMigrated / creaturesCreated）
4. 数据库未变动（v1 pokemon 仍在，v2 creatures 未追加）
