# ADMIN_ONBOARDING.md — 新管理员接手指南

> 作者：陆衡（Tech Lead）
> 日期：2026-05-24
> 适用：第一次接手 pet-paradise 项目的运维 / 系统管理员 / SRE / DevOps
> 目标：从拿到代码到稳定运行第一个 admin 账号，端到端 1 小时跑完。

---

## 1. 首次接手 5 分钟速览

### 1.1 项目是什么

- **名称**：pet-paradise（宠物乐园）
- **类型**：K-12 学习游戏化平台，学生答题养精灵，老师 / 班主任 / 校长 / 教育局多角色 RBAC。
- **当前版本**：**v1.0**（最终上线 Go 评估 96/100，2026-05-24 由 QA 柯林签字），v1.1 留存 + v1.5 战斗适配层已完成代码落地。
- **技术栈**：Node 22+ / Express / 原生 JS 前端 / json 或 MySQL 双存储 / express-session。
- **代码主目录**：`D:\pet-paradise\pet-paradise\`，启动 entry：`server/index.mjs`。

### 1.2 谁是 NG / 决策人

- **NG（产品决策人）**：邮箱 `nanrenne@gmail.com`，最终拍板所有 P0 / 上线 / 资产决策。
- **NG 的工作风格**：不写代码，反馈极精炼（"P0"/"先看 F12"），带 7 虚拟角色团队（PM 张策 / Tech Lead 陆衡 / 后端韩明 / 前端许斌 / 设计叶澜 / 内容沈喆 / QA 柯林）。
- **遇 P0 决策**：必须先回 NG，不要私自上 prod 改库。

### 1.3 关键文档清单（位置一律 `docs/` 下）

| 文档 | 用途 | 何时读 |
|---|---|---|
| **REQUIREMENTS_LOG.md** | 39 条 NG 决策全量沉淀 | 接手第一天通读 |
| **ADR-ARCHITECTURE.md** | 系统架构 + Mermaid 图 | 接手第一天 |
| **API_REFERENCE.md** | 全量 API 速查（180+ 端点） | 日常 |
| **DEPLOYMENT_GUIDE.md** | 部署步骤（dev / Docker / Linux / MySQL） | 首次部署 |
| **OPERATIONS_RUNBOOK.md** | 日常运维 / 备份 / 故障演练 | 长期值守 |
| **SECURITY_REVIEW_2026-05-23.md** | 安全审计结果（H-1 教师升级修复后） | 接手第一周 |
| **LESSONS_LEARNED_WINDOWS_DEV.md** | Windows 四大坑（Write NUL / mount 滞后） | 一旦在 Windows 工作 |
| **V1_FINAL_GO_NOGO_2026-05-24.md** | 上线 96/100 评估 + 风险清单 | 上线前 |
| **USER_GUIDE.md** | 用户视角操作手册 | 客服 / 培训用 |
| **RELEASE_NOTES_v1.0.md** | v1.0 已知限制公示 | 对外沟通 |

### 1.4 应急联系

- **NG**：`nanrenne@gmail.com`（一切 P0 / 上线 / 资产决策的最终签字人）
- **PM 张策**：负责跨角色协调与排期，所有非 P0 单先经 PM 入队
- **Tech Lead 陆衡**：负责架构 + 部署 + 安全；P0 第一响应人
- **值班窗口**：v1.0 上线首周 24h on-call，按 OPERATIONS_RUNBOOK 流程升级

---

## 2. 接手 Day 1 任务清单

按下面顺序执行，**全部完成才能算交接成功**。

### Step 1 — 拿到项目

```bash
# 方式 A：项目 zip
解压到 D:\pet-paradise\

# 方式 B：git clone
cd D:\
git clone <repo-url> pet-paradise
cd pet-paradise\pet-paradise
```

工程根目录应该看到：`server/`、`public/`、`docs/`、`package.json`、`start-server.bat`。

### Step 2 — 装 Node 22+ 和依赖

```powershell
node -v   # 必须 >= v22.0.0
cd D:\pet-paradise\pet-paradise
npm install
```

### Step 3 — 生成 SESSION_SECRET（必须 ≥ 32 字符）

```bash
# Linux / macOS / Git Bash
openssl rand -base64 32

# Windows PowerShell 等价命令
[Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Maximum 256 }))
```

把输出整段记下来，下一步要用。**这条 secret 一旦泄露，所有 session 都要重置；务必只存进环境变量 / KMS / Vault，不要进 git。**

### Step 4 — 设 PET_PARADISE_ADMIN_PASSWORD 环境变量

```powershell
# Windows 当前会话
$env:SESSION_SECRET = "<上一步生成的 32+ 字符串>"
$env:PET_PARADISE_ADMIN_PASSWORD = "<你给 admin 账号的强密码 16+>"

# Linux 等价
export SESSION_SECRET=...
export PET_PARADISE_ADMIN_PASSWORD=...
```

强密码要求：≥ 16 字符，大小写 + 数字 + 符号至少各 1，不要复用任何其他系统。

### Step 5 — 首次启动开启 ALLOW_FIRST_ADMIN

只有第一次启动需要这个开关，作用是允许"全库 0 用户时 POST /api/register 创建的第一个账号自动获 admin 角色"。

```powershell
$env:PET_PARADISE_ALLOW_FIRST_ADMIN = "1"
npm start
```

服务起来后看到 `[server] listening on http://localhost:3000`。

### Step 6 — 注册第一个 admin 账号

打开浏览器 `http://localhost:3000/register`，填手机号 / 用户名 / **Step 4 设置的 ADMIN_PASSWORD** / 年龄 / 年级，提交。

服务端会做：`db.users.length === 0 && PET_PARADISE_ALLOW_FIRST_ADMIN === '1'` ⇒ `role = 'admin'`。

**验证**：登录后访问 `/admin`，能看到管理后台 = 成功。

### Step 7 — 立刻关掉 ALLOW_FIRST_ADMIN（**关键安全操作**）

按 `Ctrl+C` 停服务，去掉环境变量：

```powershell
$env:PET_PARADISE_ALLOW_FIRST_ADMIN = "0"
# 或永久从 .env / systemd Environment / Dockerfile 删除
```

然后 `npm start` 重启。**这步不做，后续任何人随便注册都成 admin，是 P0 安全事故。**

### Step 8 — 验证 /api/health

```powershell
curl http://localhost:3000/api/health
# 期望返回 {"ok":true,"now":"2026-05-24T..."}
```

并发跑一遍：登录 admin → GET `/api/admin/summary` 应返回 `{ users, schools, learning, economy }` 四个键。

### Step 9 — 设置 daily 备份 cron

Linux（生产推荐）：

```cron
15 3 * * *  /opt/pet-paradise/scripts/backup-daily.sh >> /var/log/pet-paradise/backup.log 2>&1
```

Windows 任务计划（开发机或小规模部署）：

```powershell
# scripts\backup-daily.ps1
$dest = "D:\pet-paradise-backups\db-$(Get-Date -Format yyyyMMdd-HHmm).json"
Copy-Item "D:\pet-paradise\pet-paradise\server\data\db.json" $dest
Get-ChildItem "D:\pet-paradise-backups" -Filter "db-*.json" |
  Sort-Object LastWriteTime -Descending |
  Select-Object -Skip 14 |
  Remove-Item
```

用 `schtasks /create /sc daily /st 03:15 ...` 注册。详细见 OPERATIONS_RUNBOOK §3。

---

## 3. 学校 + 邀请码 setup

```text
admin 建学校 → 学校生成邀请码 → 用户注册 + 邀请码绑定学校 → admin 在后台升级身份
```

### 3.1 创建学校

```http
POST /api/admin/schools
Cookie: <admin session>
X-CSRF-Token: <从 GET /api/csrf 拿>
Content-Type: application/json

{
  "name": "宠物乐园第一小学",
  "code": "pp-school-001",
  "inviteCode": "PP-2026-001",
  "city": "北京",
  "description": "试点学校",
  "active": true
}
```

返回 `{ school: { id, name, inviteCode, ... } }`。

### 3.2 学校生成 / 改邀请码

邀请码就是 school 上的 `inviteCode` 字段，改它就是 PATCH school：

```http
PATCH /api/admin/schools/:schoolId
{ "inviteCode": "PP-2026-002" }
```

学生只要在注册或绑定流程中填这个 invite code，会自动归入对应学校。

### 3.3 老师 / 班主任 / 校长 / 教育局官员注册流程

**重点**：H-1 修复后，**任何角色不能自助升级**，必须 admin / 上级在后台分配。

| 角色 | 流程 |
|---|---|
| **学生 student** | 用户 register → 选 `position=student` → 填邀请码 → 自动进对应学校 |
| **老师 teacher** | 1. 用户先以 student 注册并加入学校；<br>2. admin 在后台 `PATCH /api/admin/users/:userId` 带 `{ schoolRole: 'teacher' }`；<br>3. 用户重登生效。 |
| **班主任 homeroom-teacher** | admin 创建班级 `POST /api/admin/classes` 并指定 `homeroomUserId`；或 `POST /api/admin/classes/:classId/teacher { userId, role: 'homeroom' }` |
| **校长 principal** | admin 任命：`POST /api/admin/schools/:schoolId/principal { userId }` |
| **教育局官员 bureau-officer** | admin 先 `POST /api/admin/bureaus { name, region }` 建局；再 `POST /api/admin/bureaus/:bureauId/officer { userId }` 任命 |

> 注意：所有任命接口都要 admin session + CSRF Token。

---

## 4. 关键 admin 路由速查

从 `API_REFERENCE.md §15` 抽 15 个最常用，完整字段见原文。

### 4.1 学校管理

| Method | Path | 用途 |
|---|---|---|
| GET | `/api/admin/schools` | 所有学校 + 成员列表 |
| POST | `/api/admin/schools` | 建校（body: `{name, code, inviteCode, city, ...}`） |
| PATCH | `/api/admin/schools/:schoolId` | 改校信息 / 改邀请码 / 软删（`active: false`） |
| POST | `/api/admin/schools/:schoolId/members` | 手动加成员 |
| DELETE | `/api/admin/schools/:schoolId/members/:userId` | 踢人 |

### 4.2 用户管理

| Method | Path | 用途 |
|---|---|---|
| GET | `/api/admin/users` | 分页列表（`?q=&schoolId=&role=`） |
| GET | `/api/admin/users/search?q=` | 模糊搜 |
| PATCH | `/api/admin/users/:userId` | **改角色 / 改学校 / 禁用**（封禁就是 `disabled: true`） |
| PATCH | `/api/admin/users/:userId/profile` | 改档案（真实姓名 / 年级） |

### 4.3 聊天审核

| Method | Path | 用途 |
|---|---|---|
| GET | `/api/admin/chat/messages?channel=&schoolId=` | 最近 200 条聊天 |
| DELETE | `/api/admin/chat/messages/:id` | 隐藏违规消息（软删，前端 410） |

### 4.4 内容编辑（creatures + 题库）

| Method | Path | 用途 |
|---|---|---|
| POST | `/api/admin/creatures/reload` | **热加载** creatures.json（改完不用重启） |
| PATCH | `/api/admin/creatures/:id` | 单只改字段（baseStats / description / cry 路径） |
| GET | `/api/admin/question-bank/summary` | 各学科题量统计 |
| GET | `/api/admin/question-bank/:subject` | 单学科题列表 |
| POST | `/api/admin/question-bank/:subject/items` | 新增题目 |
| PATCH | `/api/admin/question-bank/:subject/items/:id` | 改题目 |

### 4.5 经济 / 道具

| Method | Path | 用途 |
|---|---|---|
| POST | `/api/admin/users/:userId/grant-coins` | 发金币（body: `{ amount, reason }`） |
| POST | `/api/admin/users/:userId/grant-items` | 发道具（body: `{ itemId, count, reason }`） |
| POST | `/api/admin/users/:userId/admin-topup` | 手动补单 |
| GET | `/api/admin/coin-transactions?userId=` | 流水审计 |

### 4.6 学习路径

| Method | Path | 用途 |
|---|---|---|
| GET | `/api/admin/learning-path/summary` | 路径总览 |
| POST | `/api/admin/learning-path/:pathId/nodes` | 加节点 |
| PATCH | `/api/admin/learning-path/:pathId/nodes/:nodeId` | 改节点 |

---

## 5. 监控配置

### 5.1 日志文件位置

| 文件 | 内容 |
|---|---|
| `server/data/db.json` | 主数据（json 模式） |
| `server/data/db.json.bak.<timestamp>` | mutateDb 自动滚动备份 |
| stdout（systemd 接走 / Docker logs） | request log + error log |
| `/var/log/pet-paradise/backup.log` | 每日备份日志 |

生产建议接 journald + logrotate，30 天滚存。

### 5.2 客户端错误监控

```http
GET /api/admin/client-errors
```

返回最近 200 条前端上报错误。**每日早上看一遍**，关注：

- 同一 user 短时间内 ≥ 5 条 → 可能账号 / 设备问题
- 同一 stack trace ≥ 10 个用户 → 真 bug，立即建 issue
- 上报量突增 2x → 报警（按 OPERATIONS_30D_v1.md 阈值）

### 5.3 备份验证

每日早上手动 / 脚本检查：

```powershell
# 1. 文件存在
Test-Path "D:\pet-paradise-backups\db-$(Get-Date -Format yyyyMMdd)*.json"

# 2. 大小合理（应 ≥ 上一日 90%）
$today = (Get-ChildItem "D:\pet-paradise-backups" -Filter "db-$(Get-Date -Format yyyyMMdd)*.json").Length
$yesterday = (Get-ChildItem "D:\pet-paradise-backups" -Filter "db-$(Get-Date -Format yyyyMMdd -Date (Get-Date).AddDays(-1))*.json").Length
if ($today -lt $yesterday * 0.9) { Write-Warning "Backup shrunk > 10%, investigate" }
```

如果连续 2 天无备份 → P1 告警。

---

## 6. 上线检查清单（pre-launch 20 条）

抽自 `V1_FINAL_GO_NOGO_2026-05-24.md`，上线前逐条画勾，全勾才能切流量。

### 环境 / 配置

- [ ] 1. `SESSION_SECRET` ≥ 32 字符随机串，已进 env，不在 git
- [ ] 2. `PET_PARADISE_ADMIN_PASSWORD` 已设强密码 ≥ 16 字符
- [ ] 3. `PET_PARADISE_ALLOW_FIRST_ADMIN=0`（已 seed 后必须关闭）
- [ ] 4. `DATA_STORE` / `DATABASE_URL` 按目标存储确认（json / mysql）
- [ ] 5. `PET_PARADISE_V15_BATTLE=1`（按 ADR-v1.5 启用战斗双轨适配）
- [ ] 6. 所有 `PET_PARADISE_DISABLE_*` 调试开关一律 unset

### 测试 / 验证

- [ ] 7. `npm test` 全套通过，P0 fail = 0，总 fail ≤ 3
- [ ] 8. fresh clone 矩阵 5 分钟端到端（注册→开新手球→选 active→学习一题→野外捕捉→老师任命→金币赠送）全 happy path
- [ ] 9. 手动 smoke：连续故意挫败 3 次进化挑战，验证 423 Locked + 跨日重置
- [ ] 10. `/api/health` 200 OK
- [ ] 11. `/admin` 后台首屏 4 个数据卡渲染正常

### 数据 / 备份

- [ ] 12. db.json 已备份一份在工程外（off-site）
- [ ] 13. daily backup cron 已注册并跑过至少一次
- [ ] 14. 恢复演练：拿一份 .bak 在 staging 还原成功

### 安全

- [ ] 15. SECURITY_REVIEW_2026-05-23 中所有 H/M 级已修（H-1 教师身份自助升级已闭环）
- [ ] 16. RBAC 8 角色测试通过（`rbac.test.mjs` ~37 case）
- [ ] 17. CSRF / XSS / 安全头三件套已配（helmet / sameSite / CSP）

### 运营

- [ ] 18. 资产暂存清理：`assets/creatures/gif/` 与 `assets/creatures/mp3/` 按决策 #39 决定保留 / 清除
- [ ] 19. RELEASES.md / RELEASE_NOTES_v1.0.md 已公示 v1.0 已知限制（QQ/微信占位 / 商城占位 / 装备 v2 / PNG 部分 fallback）
- [ ] 20. PM 张策 + Tech Lead 陆衡 + QA 柯林三签字到位

---

## 7. 常见 admin 操作 cheatsheet

### 7.1 封禁用户

```http
PATCH /api/admin/users/:userId
{ "disabled": true }
```

用户下次请求 401，session 会被清。解封改 `false`。

### 7.2 删除聊天消息

```http
DELETE /api/admin/chat/messages/:id
```

软删；前端取该消息会返回 410（决策 #22），不会 404 误导。

### 7.3 重置用户密码（**没有 API，手动改库**）

> 没设计 reset API 是有意为之：防中间人。出了就只能人工。

**json 模式**：

```powershell
# 1. 停服务
# 2. 备份 db.json
Copy-Item server\data\db.json server\data\db.json.before-reset
# 3. 用 Node 单行算 bcrypt
node -e "console.log(require('bcryptjs').hashSync('NewStrongP@ss', 10))"
# 4. 手改 db.json：找到目标 user.passwordHash，粘贴上一步输出
# 5. 启服务，让用户用新密码登录后强制改一次
```

**MySQL 模式**：

```sql
UPDATE users SET password_hash='<bcrypt hash>' WHERE id=<userId>;
```

操作完通过站外渠道（电话 / 邮件）通知用户新密码。

### 7.4 给用户加道具 / 金币

```http
POST /api/admin/users/:userId/grant-coins
{ "amount": 500, "reason": "客服补偿-工单 #1234" }

POST /api/admin/users/:userId/grant-items
{ "itemId": "starter-ball", "count": 1, "reason": "新手球丢失补发" }
```

reason 字段会落到 coinTransactions 审计流，**永远要填**。

### 7.5 creatures 数据热更新

改 `server/data/creatures.json`（或 image2 资产）后：

```http
POST /api/admin/creatures/reload
```

服务进程不重启，前端下次拉 `/api/creatures` 就拿到新数据。**比改 prod 重启安全得多。**

### 7.6 紧急回滚（救场用）

```bash
# 1. 停服务
systemctl stop pet-paradise

# 2. 拷最近一份 .bak 回 db.json
cp server/data/db.json.bak.<timestamp> server/data/db.json

# 3. 重启
systemctl start pet-paradise
```

如果 .bak 也坏了，用 §5.3 的每日备份。**故障窗口内的用户进度会丢，提前在客服群沟通。**

---

## 附：第一周必读三件套

1. **REQUIREMENTS_LOG.md** — 知道为什么有些功能"看起来奇怪"（NG 39 条决策有上下文）
2. **LESSONS_LEARNED_WINDOWS_DEV.md** — Windows 四大坑（Write NUL / mount 滞后 / 不能 unlink / 不能 sandbox bash 写文件）
3. **OPERATIONS_RUNBOOK.md** — 备份恢复 / 故障演练 / 监控阈值

读完这三份 + 跑完本指南 Day 1 任务 = 算正式交接完成。有任何 P0 直接联系 NG，非 P0 走 PM 张策。

— 陆衡 / 2026-05-24
