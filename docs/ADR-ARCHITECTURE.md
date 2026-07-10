# ADR-ARCHITECTURE：pet-paradise 整体架构决策记录

> 作者：陆衡（Tech Lead）
> 日期：2026-05-24
> 状态：Accepted（v1.0 上线版定稿）
> 关联文档：见末尾"关联文档"章节

---

## 0. 摘要

pet-paradise 是一个面向校园场景的宠物养成 + 学习激励 Web 应用。本文档锁定 v1.0 上线时刻的整体架构，明确双模式（school / casual）、双轨战斗（pokemon v1 / creature v2）、数据模型、路由矩阵、文件依赖、关键设计决策与未来路线。本 ADR 是后续所有架构变更的基线，任何破坏本文档约束的改动必须新增一份 ADR-XXX 覆盖。

---

## 1. 整体架构

后端单 Express 进程（端口 5177）承担静态资源与 API，前端是单 HTML + 单 app.js 的轻量 SPA，存储层支持 json-store（开发/单机）与 mysql-store（生产可选）双实现，通过 normalize 层统一对外。

```mermaid
graph TD
  Browser[浏览器 / public/index.html + app.js] --> Express[Express 服务 :5177]
  Express --> Static[public/ 静态资源]
  Express --> API[/api/* 路由层]
  API --> Auth[session + csrf 中间件]
  API --> Logic[game-logic.mjs 战斗/进化/经验]
  API --> Store[store/normalize.mjs 抽象层]
  Store --> JSON[store/json-store.mjs → db.json]
  Store --> MySQL[store/mysql-store.mjs → MySQL]
  API --> Teacher[routes-teacher.mjs]
  API --> School[routes-school-roles.mjs]
  API --> Migrate[migrate-v1-to-v2 脚本入口]
```

设计要点：

- **单进程优先**：v1.0 不引入消息队列、不拆服务，所有逻辑落在一个 Express 进程，便于校园侧本地部署。
- **存储双实现 + normalize 隔离**：业务代码只调 `store/normalize.mjs`，底层 json/mysql 自由切换，迁移成本可控。
- **session + csrf 双中间件**：所有写接口必须经过 csrf token 校验，session 走 express-session + 文件存储。
- **静态与 API 同进程**：避免 CORS、便于反向代理一把刀切。

---

## 2. 双模式：school vs casual

pet-paradise 同时服务"严肃校园"和"轻度休闲"两类用户，通过 `mode` 字段在用户与全局配置层双重控制。

| 维度 | school 模式 | casual 模式 |
|---|---|---|
| 登录方式 | 手机号 + 学校绑定 | 手机号 / 游客 |
| `user.bound` 默认 | `false`（需老师审批） | `true`（自动绑定到默认学校） |
| 学习模块 | 必填学习数据驱动经验 | 学习模块隐藏 / 跳过 |
| 战斗惩罚 | 失败需冷却 + 学习兑换 | 失败仅扣体力 |
| 充值/付费 | 关闭 | 开放（v2.0 接入） |
| 默认页 | "今日学习" | "宠物乐园" |

**决策**：v1.0 上线 `mode=casual` 为默认（见 §7 关键决策 1），school 模式作为白名单灰度，由学校后台逐步开通。

### 数据模型差异

- `users.profile.mode`：`'school' | 'casual'`，登录时落字段，全程不允许前端切换，只允许 admin 改。
- `users.learning`：仅 school 模式写入，casual 模式该字段为 `null`，前端 app.js 据此渲染不同首页。
- `users.bound`：school 模式初始 `false`，老师审批后变 `true`；casual 模式注册即 `true`。

---

## 3. 双轨战斗：v1 pokemon / v2 creature

v1.0 上线使用 `pokemon` 体系（兼容已有素材与玩家数据），同时 `creature` 体系作为 v2.0 主轨已在代码层落地，但默认关闭。

```mermaid
graph LR
  User[用户进入战斗] --> Flag1{flags.creatureEnabled?}
  Flag1 -- false --> V1[v1 pokemon 战斗逻辑]
  Flag1 -- true --> Flag2{user.creatures 非空?}
  Flag2 -- false --> V1
  Flag2 -- true --> Flag3{wild.species 在 creature 表?}
  Flag3 -- false --> V1
  Flag3 -- true --> V2[v2 creature 战斗逻辑]
```

**三重门 flag**（见 §7 关键决策 2）：

1. **全局 flag**：`config.flags.creatureEnabled` —— 运维一键开关。
2. **用户数据**：`users.creatures` 数组非空 —— 用户必须先拿到至少一只 creature。
3. **野怪表**：wild 对象 species 必须在 creature 表注册 —— 防止 v1 野怪走 v2 逻辑。

三个条件全部为真才进入 v2 战斗，否则一律回退到 v1。回退路径在 `game-logic.mjs::resolveBattle()` 收口。

### 数据并存

- `users.pokemon`：v1 战斗对象数组，v1.0 上线主用。
- `users.creatures`：v2 战斗对象数组，结构带 `traits / evolutionLineId / boundUser`。
- 迁移脚本：韩明已写好 `migrate-v1-to-v2.mjs`，v2.0 切换日批量执行。

---

## 4. 数据模型

核心实体关系如下：

```mermaid
erDiagram
  USERS ||--o{ POKEMON : owns
  USERS ||--o{ CREATURES : owns
  USERS ||--o{ CHATMESSAGES : sends
  USERS }o--|| SCHOOLS : belongs_to
  USERS ||--o{ AUDIT : produces
  SCHOOLS ||--o{ USERS : has

  USERS {
    string id PK
    string username
    string phone
    string role "student|teacher|admin"
    object profile "mode/avatar/grade"
    object learning "school模式独占"
    array pokemon "v1战斗对象"
    array creatures "v2战斗对象"
    object bag "道具背包"
    object equipment "装备槽"
    bool bound "school模式审批位"
    string schoolId FK
  }
  SCHOOLS {
    string id PK
    string name
    array teacherIds
    object config
  }
  POKEMON {
    string id PK
    string species
    int level
    int exp
    object stats
  }
  CREATURES {
    string id PK
    string species
    int level
    object traits
    string evolutionLineId
    string boundUser FK
  }
  CHATMESSAGES {
    string id PK
    string fromUserId FK
    string toUserId FK
    string content
    int ts
  }
  AUDIT {
    string id PK
    string userId FK
    string action
    object payload
    int ts
  }
```

存储实现：`db.json` 是一个大对象，每个实体是顶层数组；mysql-store 用同名表，字段映射在 `store/mysql-store.mjs` 的 schema 段。

---

## 5. 关键路由矩阵

按业务功能分组，所有路由前缀 `/api`。

| 分组 | 路由 | 方法 | 说明 |
|---|---|---|---|
| **auth** | `/auth/login` | POST | 手机号 + 验证码登录 |
| auth | `/auth/logout` | POST | 退出 |
| auth | `/auth/me` | GET | 当前用户 + csrf token |
| auth | `/auth/register` | POST | 注册（casual 默认 bound:true） |
| **wild** | `/wild/list` | GET | 当前可遭遇野怪列表 |
| wild | `/wild/encounter` | POST | 触发一次遭遇 |
| wild | `/wild/capture` | POST | 捕获（消耗道具） |
| **battle** | `/battle/start` | POST | 开战（三重门判断 v1/v2） |
| battle | `/battle/action` | POST | 单回合动作 |
| battle | `/battle/end` | POST | 结算 + 经验/锁定逻辑 |
| **training** | `/training/start` | POST | 训练开始 |
| training | `/training/claim` | POST | 领取训练成果 |
| training | `/training/evolve` | POST | 进化（已进化挑战失败 3 次锁定） |
| **chat** | `/chat/list` | GET | 会话列表 |
| chat | `/chat/send` | POST | 发消息 |
| chat | `/chat/read` | POST | 标记已读 |
| **admin** | `/admin/users` | GET | 用户列表（admin only） |
| admin | `/admin/approve` | POST | 老师审批 bound |
| admin | `/admin/flags` | POST | 切 creatureEnabled 等 flag |
| **migrate** | `/migrate/v1-to-v2/dry-run` | POST | 迁移预演 |
| migrate | `/migrate/v1-to-v2/execute` | POST | 真实迁移（admin only） |

老师专属路由集中在 `routes-teacher.mjs`，学校角色管理在 `routes-school-roles.mjs`，便于权限边界审查。

---

## 6. 文件依赖关系

### 后端

- `server/index.mjs`（主入口，启动 Express + 装配中间件）
  ├─ `game-logic.mjs`（战斗/进化/经验纯函数）
  ├─ `store/normalize.mjs`（存储抽象）
  │   ├─ `store/json-store.mjs`（→ `db.json`）
  │   └─ `store/mysql-store.mjs`（→ MySQL）
  ├─ `routes-teacher.mjs`
  └─ `routes-school-roles.mjs`

### 前端

- `public/index.html`（单 HTML 入口，所有路由前端切换）
- `public/app.js`（主前端约 4500 行，含路由、视图、API 调用、状态管理）
- `public/styles.css`（全局样式）
- `public/assets/`（pokemon + creature 图片与音效）

前端坚持"零打包"原则（见 §7 关键决策 5），任何引入 webpack/vite 的提议必须新写 ADR。

---

## 7. 关键设计决策（节选 REQUIREMENTS_LOG 39 条最重要 6 条）

### 决策 1：casual + bound:true 作为默认

**背景**：早期 school 模式 bound:false 导致大量用户卡在审批环节，体验断崖。
**决定**：v1.0 注册默认 `mode=casual` + `bound=true`，school 模式由学校后台白名单开通。
**影响**：放弃"全员校园化"愿景，换取上线可用性。

### 决策 2：v1/v2 双轨 + 三重门 flag

**背景**：creature 体系开发周期长，v1.0 必须上线但 v2 不能丢。
**决定**：双数据并存、三重门判断、回退在 `resolveBattle()` 收口。
**影响**：代码体积膨胀约 20%，但获得了零风险灰度能力。

### 决策 3：onboarding/dismiss 按 user.id 隔离

**背景**：早期 onboarding 状态存 localStorage，导致多账号共享一台机器时新手引导永远不弹。
**决定**：dismiss 状态写 `users[id].profile.onboarding`，服务端持久化。
**影响**：增加一次 API 调用，换取多账号正确性。

### 决策 4：creature 资源暂存/正式双路径

**背景**：creature 美术资源会持续替换，但已发放给用户的不能突然换图。
**决定**：`assets/creature/staging/` 暂存 + `assets/creature/release/` 正式，前端只读 release 路径，admin 推送时复制 staging → release。
**影响**：资源管理复杂度上升，但获得线上稳定性。详见 `CREATURE_ASSETS.md`。

### 决策 5：前端零打包

**背景**：团队无前端工程化精力，校园侧部署机器普遍羸弱。
**决定**：原生 ES Module + 单 app.js，不引入构建工具。
**影响**：app.js 单文件约 4500 行，需依赖 IDE 折叠与分区注释维持可读性。

### 决策 6：已进化挑战失败 3 次锁定

**背景**：玩家反复挑战已进化形态会形成挫败循环。
**决定**：连续失败 3 次后该形态锁定 24 小时，期间引导玩家去训练。
**影响**：游戏节奏更健康，但需前端清晰提示锁定原因，避免用户以为是 bug。

---

## 8. 上线 v1.0 vs 未来 v2.0 路线

### v1.0（2026-05-24 上线版）

- **主轨**：pokemon 战斗体系
- **副轨**：creature 全代码就位 + flag 关闭
- **模式**：casual 默认开放、school 白名单灰度
- **存储**：json-store 主用（单校园规模够用）
- **目标**：稳定运行 4 周，无 P0 事故

### v2.0（预计 2026-Q3）

- **主轨切换**：creature 全量上线，pokemon 仅保留只读查看
- **迁移执行**：admin 触发 `migrate-v1-to-v2.mjs`（韩明已完成开发与 dry-run 验证）
- **移除 v1 兼容**：清理 `users.pokemon`、删除 v1 战斗分支代码
- **存储升级**：单校园 > 500 用户时切 mysql-store
- **付费接入**：casual 模式接入虚拟道具付费

### 决策门

v1 → v2 切换需要同时满足：

1. v1.0 连续 4 周无 P0
2. creature 美术全量验收
3. 迁移脚本 dry-run 零差异
4. 学校侧书面同意

---

## 9. 关联文档

- [LESSONS_LEARNED_WINDOWS_DEV.md](./LESSONS_LEARNED_WINDOWS_DEV.md) —— Windows 开发环境四大坑与解法
- [REQUIREMENTS_LOG.md](./REQUIREMENTS_LOG.md) —— 全部 39 条设计决策完整记录
- [CREATURE_ASSETS.md](./CREATURE_ASSETS.md) —— creature 资源管理规范
- [DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md) —— 部署步骤
- [OPERATIONS_RUNBOOK.md](./OPERATIONS_RUNBOOK.md) —— 运维手册
- [V1_FINAL_GO_NOGO_2026-05-24.md](./V1_FINAL_GO_NOGO_2026-05-24.md) —— v1.0 上线最终 Go/No-Go 决议
- [NIGHT_SHIFT_LOG_2026-05-23.md](./NIGHT_SHIFT_LOG_2026-05-23.md) —— 上线前夜班排错记录

---

## 变更记录

| 日期 | 变更 | 作者 |
|---|---|---|
| 2026-05-24 | 初版定稿，锁定 v1.0 架构基线 | 陆衡 |
