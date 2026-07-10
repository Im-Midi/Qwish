# ADR: Teacher Dashboard (班级面板) — 2026-05-23

- **Status:** Accepted (并行开工契约 / parallel-work contract)
- **Date:** 2026-05-23
- **Author:** 陆衡 (Tech Lead)
- **Stakeholders:** Backend, Frontend, Visual/UX
- **Supersedes / Relates:** docs/PRODUCT_DUAL_MODE_v1.md Phase A (双模式 school / casual)

---

## 1. Context

宠物乐园（pet-paradise）目前已落地：

- **双模式**：`user.mode ∈ {'school', 'casual'}`，school 模式由邀请码 `/school/:code` 注册流程触发（`server/index.mjs:653`）。
- **school schema**：`user.schoolId`（数字 id 或 null）+ `user.schoolRole`（当前实际取值只有 `'member'` 和 `null`，见 `server/store/normalize.mjs:104` 与 `server/data/db.json` 全部样本）。`user.teacherUserId` 字段已存在但目前未被任何路由读写。
- **学习数据**：`user.learning = { totalAnswered, correctAnswered, streak, bestStreak, wrongBook[], sessions: [{ subject, correct, total, at }] }`，其中 `sessions[]` 是按答题会话粒度追加的事实表，是教师视角聚合的唯一可信源。
- **现有 admin API**（`server/index.mjs:980-989`）：`GET /api/admin/schools`、`GET /api/admin/users`、`POST /api/admin/schools/:id/members`、`DELETE .../members/:userId`。Admin 是**全局**身份（`user.role === 'admin'`），通过 `requireAdmin`（line 142-149）守门。
- **publicUser()**（line 138）已把 `schoolId / schoolRole / mode / teacherUserId` 暴露给前端。

需求侧：试点学校老师反馈希望进入 school 模式后能看到本班学生的学习概览（今日有谁练了、谁连错、谁要补哪一科），不要 admin 后台的全局视角。这就是本 ADR 的"教师 Dashboard"。

下游三条并行流（Backend / Frontend / Visual）需要一份固定契约才能各自开工，本文即为契约。

---

## 2. Decision

### 2.1 教师身份判定：复用 `user.schoolRole`

**决策**：教师身份用现有 `user.schoolRole === 'teacher'` 表达，不引入新字段。

`schoolRole` 字段在 schema 上扩展为以下枚举：

| 值          | 含义                                | 来源                                                       |
| ----------- | ----------------------------------- | ---------------------------------------------------------- |
| `null`      | 非 school 模式 / 未绑定校园         | normalize.mjs:104 默认                                      |
| `'member'`  | 学生（school 模式默认）             | 注册 / admin add member 时写入                              |
| `'teacher'` | **新增** — 同校教师，可见本校学生   | 仅由 admin 通过 `PATCH /api/admin/users/:userId` 手动赋予   |

**为什么不是 `user.role === 'teacher'`**：

- `user.role` 是全局权限维度（`'user' | 'admin'`），跨 school 适用；改它会把"教师"概念污染到 casual 模式，并和 admin 守门逻辑交叉。
- `schoolRole` 本身就是为"在某个校园里的角色"设计的，扩成 `member / teacher / (admin 暂不在此体现)` 是最小改动。
- 同一物理人可同时是 `role='admin'` + `schoolRole='teacher'`，两套权限正交。

**约束**：

- `schoolRole='teacher'` 必须 `schoolId !== null` —— 后端 `normalizeUser` 与 admin PATCH 路由都需校验。
- `schoolRole='teacher'` 必须 `user.mode === 'school'` —— 老师不允许在 casual 模式存在。
- 教师**只能**由 admin 通过现有 `PATCH /api/admin/users/:userId`（line 988）配合 body `{ schoolRole: 'teacher' }` 设置；不开放自助升级。

### 2.2 数据模型：教师能看哪些学生？

**决策**：教师 T 能查看的学生集合 = `{ u | u.schoolId === T.schoolId && u !== T && isStudent(u) }`，其中：

```
isStudent(u) := u.disabled !== true
             && u.role !== 'admin'
             && (u.schoolRole === 'member' || u.schoolRole === null)
             && u.schoolId !== null
```

`schoolRole === null && schoolId !== null` 这一支是兼容兜底（历史数据里 schoolId 已绑、schoolRole 漏写的情况，db.json 里确有 `member` 缺失的样本——稳妥起见纳入视野，并在 normalize 时补成 `'member'`）。

**不跨校**：教师只能看自己 `schoolId` 的学生。任何 `:userId` 路径参数都必须在 handler 内部二次校验 `targetUser.schoolId === req.teacher.schoolId`，越权返回 404（不是 403，避免暴露存在性）。

**`teacherUserId` 字段**：暂不作为分班依据，作为未来"小班/导师制"的预留挂钩。本期所有 API 都按 schoolId 维度过滤；如果未来需要分组，再加 `GET /api/teacher/students?groupBy=teacherUserId` 这种 query。

### 2.3 API 契约

所有路由都挂在 `/api/teacher/*` 前缀下，通过 `requireTeacher` 中间件（见 2.4）守门。统一返回 JSON，错误格式沿用现有 `{ error: '...' }`。

#### 2.3.1 `GET /api/teacher/me`

教师身份自检 + 自己校园的元数据。前端首次进入"班级"Tab 时调用。

```jsonc
{
  "teacher": {
    "id": 42,
    "username": "ms-liu",
    "schoolId": 3,
    "schoolRole": "teacher"
  },
  "school": {
    "id": 3,
    "name": "实验三小",
    "code": "shiyan-3",
    "city": "杭州"
  },
  "classmates": [
    { "id": 7, "username": "student-a", "schoolRole": "teacher" },
    { "id": 9, "username": "ms-zhang", "schoolRole": "teacher" }
  ]
}
```

- `classmates` = 同校其他教师（用于"教研组"展示，不包含学生，不含自己）。
- 学生列表走 2.3.2，独立分页/刷新。

#### 2.3.2 `GET /api/teacher/students`

班级学生概览，一次性返回全部学生（试点期班级规模 ≤ 60，不分页；后续 > 100 再加 `?limit&offset`）。

```jsonc
{
  "students": [
    {
      "id": 17,
      "username": "xiaoming",
      "schoolRole": "member",
      "lastActiveAt": "2026-05-23T08:31:00.000Z",  // 最后一次 sessions[].at
      "sessionsToday": 3,                          // 今天（按服务器本地日）的 session 数
      "accuracy7d": 0.82,                          // 近 7 天 sum(correct)/sum(total)，null 表示 7 天内无数据
      "streak": 5,                                 // user.learning.streak
      "totalAnswered": 412                         // user.learning.totalAnswered
    }
  ]
}
```

- 字段最小集，专为列表卡片；详情走 2.3.3。
- `accuracy7d` 是 0–1 区间小数，前端自己 toFixed/百分比。
- 排序由前端做（默认建议：`lastActiveAt desc`，可切"准确率升序" / "streak 降序"）。

#### 2.3.3 `GET /api/teacher/students/:userId/progress`

单个学生学习详情。点列表卡片或学生姓名时拉取。

```jsonc
{
  "user": {
    "id": 17,
    "username": "xiaoming",
    "profile": { "age": 9, "grade": 3, "goal": "..." },
    "streak": 5,
    "bestStreak": 12
  },
  "subjects": [
    { "key": "math",    "name": "数学", "total": 240, "correct": 198, "rate": 0.825 },
    { "key": "chinese", "name": "语文", "total": 112, "correct": 90,  "rate": 0.803 }
  ],
  "last7d": [
    { "date": "2026-05-17", "total": 12, "correct": 10 },
    { "date": "2026-05-18", "total": 0,  "correct": 0  },
    // ... 7 行，日期升序，无数据的日子也补 0（前端画曲线方便）
  ],
  "wrongBook": [
    { "id": "...", "subject": "math", "question": "...", "userAnswer": "...", "correctAnswer": "...", "at": "..." }
    // 最近 20 条，从 user.learning.wrongBook 末尾倒序截取
  ]
}
```

- `subjects[]` 由 `user.learning.sessions` 按 `subject` group by 聚合（全量历史）。
- `last7d` 日期边界用服务器本地时区（`new Date().toISOString().slice(0,10)`，与现有 `daily` 字段一致），不做用户时区处理。
- `wrongBook` 含正确答案——只对教师可见，**和 `publicUser({ redactWrongBook: true })` 的逻辑分开**。后端要给 wrongBook 增加单独的 `teacherWrongBookView()` 序列化（不脱敏）。

#### 2.3.4 `GET /api/teacher/school/summary`

班级聚合卡片（dashboard 顶部条）。

```jsonc
{
  "totalStudents": 47,
  "activeToday": 19,            // 今天 sessionsToday > 0 的学生数
  "avgAccuracy": 0.78,           // 全班学生 accuracy7d 的算术平均，null 学生不计入分母
  "weakestSubject": {
    "key": "english",
    "name": "英语",
    "rate": 0.61                 // 全班该科 sum(correct)/sum(total)，近 7 天
  }
}
```

- 该接口的所有数字必须与 2.3.2 / 2.3.3 用**同一份**计算函数（见 2.5），不允许在路由里重复实现。
- `weakestSubject` 可能为 `null`（全班 7 天内零数据）。

### 2.4 中间件 `requireTeacher`

签名与现有 `requireAdmin`（index.mjs:142-149）对齐：

```
function requireTeacher(req, res, next)
  →  async load db
  →  user = db.users.find(u.id === req.session.userId)
  →  reject 401 if !req.session.userId
  →  reject 403 if !user || user.disabled
  →  reject 403 if user.schoolRole !== 'teacher'
  →  reject 403 if !user.schoolId
  →  attach req.teacher = { id, schoolId, username }
  →  next()
```

要求：

- 错误文案：未登录 `'未登录'`、停用 `'账号已停用'`、非教师 `'需要教师权限'`。
- 不复用 `requireAdmin`——admin 不自动是 teacher（admin 走 `/api/admin/*`，本身就跨校全局）。
- `req.teacher.schoolId` 必须在每个 handler 里用，避免 handler 重新去 db.users 找一次。

### 2.5 指标计算：新建纯函数模块

**决策**：新建 `server/teacher-metrics.mjs`，纯函数 / 无 I/O，所有教师 API 都通过它取数。

模块导出（命名是契约，签名是契约）：

```
listStudentsOfSchool(db, schoolId) → User[]
  // 应用 2.2 的 isStudent + schoolId 过滤

studentOverview(user, { now = Date.now() }) →
  { id, username, schoolRole, lastActiveAt, sessionsToday, accuracy7d, streak, totalAnswered }

studentProgress(user) →
  { user, subjects[], last7d[], wrongBook[] }   // 2.3.3 的整块

schoolSummary(db, schoolId, { now = Date.now() }) →
  { totalStudents, activeToday, avgAccuracy, weakestSubject }
```

**为什么单独成文件**：

- `server/index.mjs` 已 1241 行，再塞 4 个聚合函数会更难维护。
- 纯函数易测：单测可以直接 mock 一个 db 对象传进去，不用起 Express。
- 前端字段 / 列表 / 概览 / 详情都从同一份计算逻辑出，避免"列表说 80%，详情说 78%"的不一致。
- 未来若学习数据迁出 sessions[]（例如挪到独立表），只需替换这个模块。

**禁止**：handler 内部直接对 `user.learning.sessions` 做 reduce。所有学习数据进出都通过本模块。

### 2.6 前端集成

- **Tab 出现条件**：`user.mode === 'school' && user.schoolRole === 'teacher'`。两个条件任一不满足，"班级" Tab **完全不渲染**（不是 disabled）。
- **Tab 位置**：底部 Tab 栏，紧挨现有 "好友/校园" Tab 右侧，文案 `班级`，icon 复用 `pokeball-icon.png` 系或新增（视觉确认）。
- **View 标识**：`view = 'teacher'`（与现有 `view = 'school' / 'friends' / 'home'` 平级）。
- **页面布局**（视觉细节由 designer 落）：
  - 顶部：`schoolSummary` 卡片条（4 个数字）。
  - 中部：学生列表卡片（来自 `/api/teacher/students`），每卡显示 username + lastActiveAt 相对时间 + accuracy7d 圈 + streak。
  - 点卡 → 抽屉/路由到详情页（`/api/teacher/students/:userId/progress`），画 last7d 折线 + subjects 柱图 + wrongBook 列表。
- **不混用 admin 视图**：本期不在教师 Tab 提供任何"添加学生 / 修改 schoolRole"功能。学生分配是 admin 的活。

### 2.7 与 admin 的边界

| 维度       | Admin (`role='admin'`)                        | Teacher (`schoolRole='teacher'`)               |
| ---------- | --------------------------------------------- | ---------------------------------------------- |
| 数据范围   | 全平台所有 school + 所有 user                 | 仅自己 `schoolId` 的学生                       |
| 入口       | `/admin` 路由 + `/api/admin/*`                | 底部 Tab "班级" + `/api/teacher/*`             |
| 写操作     | 创建校园、增删成员、改 schoolRole、停用账号   | **无**（本期纯只读）                           |
| 见 wrongBook 正确答案 | 是（adminUserView）                  | 是（仅本校学生）                               |
| 守门中间件 | `requireAdmin`                                | `requireTeacher`                               |
| 互不覆盖   | 不读 `/api/teacher/*`，也不会被它取代         | 不读 `/api/admin/*`                            |

如果一个用户同时是 admin + teacher（试点期可能就是这种部署），两个 Tab 同时出现，互不干涉。

---

## 3. Consequences

### 3.1 正向

- Schema 改动极小：只新增 `schoolRole='teacher'` 一个枚举值；不动 user.role；不动 publicUser 字段。
- 计算逻辑集中在 `teacher-metrics.mjs`，未来切数据源（如 sessions 进 MySQL 表）只换一处。
- Backend / Frontend / Visual 拿到本 ADR 即可平行开工：后端写 5 路由 + 1 中间件 + 1 metrics 模块；前端写 1 Tab + 1 列表 + 1 详情；视觉做 dashboard、列表卡、详情图三张稿。

### 3.2 风险与缓解

- **风险 A：admin PATCH 接口当前会把 `schoolRole` 强写成 `'member'`**（index.mjs:988 看 `user.schoolRole = 'member'`）。本 ADR 决策要求后端实现时**扩展该路由**接受 body 里的 `schoolRole`，并校验枚举值。Backend 工单需独立列出该子任务。
- **风险 B：normalize.mjs:104** `u.schoolRole ||= u.schoolId ? 'member' : null` 会在用户登录/落盘时把已有 `'teacher'` 保住（`||=` 只在 falsy 时赋值），所以无需改。但要写单测覆盖。
- **风险 C：性能**。`/api/teacher/students` 在 60 人班里要对每个 user 算 `accuracy7d`，每 user `sessions[]` 最多几百条，估算 60 × 数百 = 数万次 reduce，单机 < 50ms。试点期不上缓存；若未来班级 > 200 或 sessions 进 DB，加内存 LRU。
- **风险 D：泄露**。教师视野放开了 wrongBook 正确答案——必须用单独的 `teacherWrongBookView()` 序列化，**不能**复用 `publicUser({ redactWrongBook: false })` 路径，避免误用到学生侧 API。Code review 重点项。
- **风险 E：教师本人也是 school 用户**，自己的 `user.learning` 也会有 sessions。当前定义 `listStudentsOfSchool` 已用 `schoolRole === 'member' || null` 排除 teacher，但 normalize 兜底要确保 teacher 用户不被错归入 member 视图。单测覆盖。

### 3.3 不做（本期 out of scope）

- 教师**写**学生数据（留言、布置作业、推送复习包）——下一期。
- 跨校教师 / 教研组协作。
- 家长视图（`guardianUserIds` 已留字段，下一期再用）。
- Push 通知 / 邮件周报。
- 班级分组 / 小班制（`teacherUserId` 字段保留不动）。

---

## 4. Alternatives Considered

### 4.1 新建顶级字段 `user.role = 'teacher'`

- **优点**：守门最简单，`requireTeacher` 只看一个字段。
- **缺点**：把 school 维度的角色塞进全局 role 枚举，污染 casual 模式；admin 当前用同一个字段做权限，混在一起后续难维护；schema 迁移成本大（normalize、publicUser、register 全要改）。
- **结论**：拒绝。

### 4.2 教师权限通过 `user.schoolId === student.schoolId` 隐式判定，不引入新角色

- 即"凡是同校就互相可见"，由前端控制谁是老师。
- **缺点**：完全无权限，任何学生都能拉同校所有人的 wrongBook 正确答案；前端控不住后端边界。
- **结论**：拒绝。

### 4.3 用 `teacherUserId` 反向索引（学生指向自己的老师）

- 即 `students = db.users.filter(u => u.teacherUserId === teacher.id)`。
- **优点**：天然支持小班 / 一对多导师制。
- **缺点**：要先有"绑定老师"的流程（admin 还没做），试点期 db.json 里 `teacherUserId` 全是 null，开了 API 也返回空。
- **结论**：本期不做，字段保留给下一期"分组"用。

### 4.4 教师 Dashboard 直接挂到 `/api/admin/*` 路径下

- 即让 admin 路由按 `schoolId` 过滤就是教师视图。
- **缺点**：`requireAdmin` 中间件强检 `role==='admin'`，教师过不了门；要么放弃 admin 守门（不能），要么在 admin 路径下再加一层教师分支（混乱）。两种 dashboard UI/字段诉求也不同。
- **结论**：拒绝。明确独立前缀 `/api/teacher/*`。

---

## 5. Implementation Checklist (派单依据)

**Backend (1.5–2 天)**

- [ ] `server/teacher-metrics.mjs` 新文件 + 单测
- [ ] `server/index.mjs`：注册 `requireTeacher`，挂 4 条 `/api/teacher/*` 路由
- [ ] `server/index.mjs`：扩展 `PATCH /api/admin/users/:userId` 接受 `schoolRole: 'teacher'|'member'`，校验枚举
- [ ] `server/store/normalize.mjs`：允许 `schoolRole === 'teacher'`（当前 `||=` 已兼容，加防御 if 也行）
- [ ] 新增 `teacherWrongBookView()` 序列化（不脱敏，仅本路由调用）

**Frontend (1–1.5 天)**

- [ ] 底部 Tab 增加 "班级"（条件渲染）
- [ ] `view='teacher'` 主页（顶 summary + 中列表）
- [ ] 学生详情抽屉/页（subjects 柱 + last7d 折线 + wrongBook）
- [ ] 接 4 个 API，错误态 / 空态（如 activeToday=0）

**Visual / UX (1 天)**

- [ ] Dashboard 顶部 4 卡（totalStudents / activeToday / avgAccuracy / weakestSubject）配色 + icon
- [ ] 学生列表卡片：username + 相对时间 + 准确率环 + streak 火苗
- [ ] 详情页图表配色与现有 home 学习曲线一致
- [ ] "班级" Tab icon

---

## 6. Open Questions (本 ADR 不堵塞)

1. 教师对**自己**的学习数据要不要单独显示？目前定义 teacher 也可练题但不进自己 dashboard 列表。前端按需展示（建议右上角小卡，本期不强求）。
2. 班级人数硬上限？暂不设；2.5 风险 C 说明监控阈值。
3. 多校教师（一人多校）？schema 不支持（schoolId 是标量），本期不做。
