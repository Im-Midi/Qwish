# RBAC 测试规划 v1.0

- **作者**: 柯林 (QA)
- **日期**: 2026-05-23
- **范围**: v1.0 多角色绑定后的权限矩阵覆盖
- **关联**: `ADR-multi-role-binding-2026-05-23.md` §5 / §6

---

## 1. 角色清单（8）

| 代号 | schoolRole | 备注 |
|---|---|---|
| A | `admin` | 超管，全权限 |
| B | `bureau-officer` | 教育局，本市范围 |
| P | `principal` | 校长，本校范围 |
| H | `homeroom-teacher` | 班主任，本班范围 |
| T | `teacher` | 任课老师，无管控 |
| S | `student` (position=student) | 学生 |
| G | `parent` (position=parent) | 监护人/家长 |
| U | `adult` (position=adult) | 普通成年用户 |

测试用 fixture：每角色至少 1 个 happy-path 用户 + 1 个跨边界用户（如外校 P / 外市 B / 外班 H / 未绑孩子 G）。

---

## 2. 高敏感操作清单（12）

| # | 操作 | Endpoint |
|---|---|---|
| O01 | 查看本班学生进度 | `GET /api/teacher/students` |
| O02 | 查看任意学生进度详情 | `GET /api/teacher/students/:id/progress` |
| O03 | 发放奖励道具 | `POST /api/admin/users/:id/grant-items` |
| O04 | 处罚 / 改用户字段 | `PATCH /api/admin/users/:id` |
| O05 | 任命班主任 | `POST /api/admin/classes/:id/teacher` |
| O06 | 任命校长 | `POST /api/admin/schools/:id/principal` |
| O07 | 任命教育局人员 | `POST /api/admin/bureaus/:id/officer` |
| O08 | 注册学校 | `POST /api/admin/schools` |
| O09 | 注册班级 | `POST /api/admin/classes` |
| O10 | 监护人转赠金币 | `POST /api/guardian/grant-coins/:childId` |
| O11 | 监护人设限玩游戏时长 | `POST /api/guardian/set-time-limit/:childId` |
| O12 | 监护人绑定孩子 | `POST /api/guardian/bind-dependent` |

---

## 3. 权限矩阵

行=角色，列=操作。每 cell 标 `✅` (200 应通过) / `❌` (403 应拒) / `~` (有范围限制，需 fixture 验证)；尾标 `[v1.0]` = v1.0 必测，`[v1.1]` = 推到下个 sprint。

| Op  | A           | B            | P            | H            | T            | S            | G            | U            |
|-----|-------------|--------------|--------------|--------------|--------------|--------------|--------------|--------------|
| O01 | ✅ [v1.0]   | ~市 [v1.1]   | ~校 [v1.1]   | ~班 [v1.0]   | ❌ [v1.0]    | ❌ [v1.0]    | ~孩子 [v1.1] | ❌ [v1.1]    |
| O02 | ✅ [v1.0]   | ~市 [v1.1]   | ~校 [v1.0]   | ~班 [v1.0]   | ❌ [v1.0]    | ❌ [v1.0]    | ~孩子 [v1.1] | ❌ [v1.1]    |
| O03 | ✅ [v1.0]   | ❌ [v1.1]    | ~校 [v1.1]   | ~班 [v1.1]   | ❌ [v1.0]    | ❌ [v1.0]    | ❌ [v1.0]    | ❌ [v1.1]    |
| O04 | ✅ [v1.0]   | ❌ [v1.0]    | ❌ [v1.1]    | ❌ [v1.1]    | ❌ [v1.0]    | ❌ [v1.0]    | ❌ [v1.0]    | ❌ [v1.1]    |
| O05 | ✅ [v1.0]   | ❌ [v1.1]    | ~校 [v1.1]   | ❌ [v1.1]    | ❌ [v1.1]    | ❌ [v1.1]    | ❌ [v1.1]    | ❌ [v1.1]    |
| O06 | ✅ [v1.0]   | ~市 [v1.1]   | ❌ [v1.1]    | ❌ [v1.1]    | ❌ [v1.1]    | ❌ [v1.1]    | ❌ [v1.1]    | ❌ [v1.1]    |
| O07 | ✅ [v1.0]   | ❌ [v1.1]    | ❌ [v1.1]    | ❌ [v1.1]    | ❌ [v1.1]    | ❌ [v1.1]    | ❌ [v1.1]    | ❌ [v1.1]    |
| O08 | ✅ [v1.0]   | ~市 [v1.1]   | ❌ [v1.1]    | ❌ [v1.1]    | ❌ [v1.0]    | ❌ [v1.0]    | ❌ [v1.0]    | ❌ [v1.1]    |
| O09 | ✅ [v1.0]   | ❌ [v1.1]    | ~校 [v1.1]   | ❌ [v1.1]    | ❌ [v1.1]    | ❌ [v1.1]    | ❌ [v1.1]    | ❌ [v1.1]    |
| O10 | ✅ [v1.0]   | ❌ [v1.1]    | ❌ [v1.1]    | ❌ [v1.1]    | ❌ [v1.1]    | ❌ [v1.0]    | ~孩子 [v1.0] | ❌ [v1.1]    |
| O11 | ✅ [v1.1]   | ❌ [v1.1]    | ❌ [v1.1]    | ❌ [v1.1]    | ❌ [v1.1]    | ❌ [v1.1]    | ~孩子 [v1.1] | ❌ [v1.1]    |
| O12 | ✅ [v1.1]   | ❌ [v1.1]    | ❌ [v1.1]    | ❌ [v1.1]    | ❌ [v1.1]    | ❌ [v1.1]    | ✅16岁下[v1.0]| ❌ [v1.1]    |

> "~XX" = 仅在 XX 范围内允许，跨范围必须 403。`v1.0` 矩阵共 28 单元；v1.0 必测 18 单元（含下面圈出的 10 个核心 smoke）。

---

## 4. v1.0 必测 — NG 手工 smoke 10 组合

按"先验单点 → 再验跨边界 → 最后验家长"次序排：

| 序号 | 角色 | 操作 | 预期 | 说明 |
|---|---|---|---|---|
| **M1** | A (admin)        | O04 PATCH /api/admin/users/:id `{gradeLevel,position,avatarId}` | **200** | admin 改任意用户字段必须通过 |
| **M2** | A (admin)        | O03 POST /api/admin/users/:id/grant-items `{items:[..],coins:100}` | **200** | admin 发道具 + 金币 |
| **M3** | A (admin)        | O08 POST /api/admin/schools `{name,city}` | **200** | admin 注册学校 |
| **M4** | S (student)      | O04 PATCH /api/admin/users/:id | **403** | 学生越权改用户字段必须 403 |
| **M5** | S (student)      | O03 POST /api/admin/users/:id/grant-items | **403** | 学生越权发道具必须 403 |
| **M6** | T (teacher)      | O04 PATCH /api/admin/users/:id | **403** | 普通老师无 admin 权限 |
| **M7** | H (homeroom)     | O02 GET /api/teacher/students/:id/progress (本班学生) | **200** | 班主任看本班 OK |
| **M8** | H (homeroom)     | O02 GET /api/teacher/students/:id/progress (跨班学生) | **404 或 403** | 跨班必须挡 |
| **M9** | G (parent, 已绑孩子) | O10 POST /api/guardian/grant-coins/:childId `{amount:50}` | **200** + 双方 coins 已更新 | 监护人转赠金币 happy path |
| **M10**| G (parent, 余额不足) | O10 POST /api/guardian/grant-coins/:childId `{amount:9999}` | **400 余额不足** | 余额校验必须生效 |

> **NG 上线 smoke 操作脚本**：用 6 个 fixture 账号（A、S、T、H、班主任跨班 H2、G+孩子）从 web UI 各跑一次 M1–M10。任何一项不符预期立刻 P0。

---

## 5. 测试代码映射

- `test/binding.test.mjs` — 已覆盖 M1, M2, M4, M5, M6, M9, M10 的离线 stub 版本（API 就绪后自动 unskip）
- `test/teacher.test.mjs` — 已覆盖 O01 / O02 部分组合（admin/teacher/学生身份）
- 待办（v1.0 测试组）：
  - `test/rbac-admin.test.mjs` — O05/O06/O07/O08/O09 admin 通过 + 非 admin 403 矩阵
  - `test/rbac-homeroom.test.mjs` — M7/M8 跨班 fixtures
- 待办（v1.1 测试组）：
  - `test/rbac-bureau-officer.test.mjs` — 跨市边界
  - `test/rbac-principal.test.mjs` — 跨校边界
  - `test/rbac-guardian-time-limit.test.mjs` — O11 时长设置 enforcement

---

## 6. 风险标注

1. **B / P / H 范围校验**：需在 `requireBureauOfficer` / `requirePrincipal` / `requireHomeroomTeacher` 中间件落地。v1.0 只测 A 全通 + 非 A 全拒，**范围内/范围外** 推到 v1.1。
2. **G (parent) 操作孩子接口**：v1.0 必须在 `requireGuardianOf(childId)` 拒绝非自己绑定的孩子，避免家长串号刷别人孩子的金币。**M9/M10 必须扩一条「家长操作非自己绑定的孩子 → 403」**，列入 v1.0 sub-case。
3. **O04 PATCH 字段白名单**：admin 可改任意字段，但非 admin 通过其它路径（如 `/api/me/profile`）不能改 `coins/schoolRole`。这条 v1.0 上线前必须 grep `req.body.schoolRole` 用法，确保无非 admin 入口能改。
4. **审计**：M1/M2/M3 每条都应写 `db.auditLogs`，v1.1 加 dump 验证。

---

## 7. 上线时序建议

- Day-3 上午：韩明完成 routes-binding.mjs → 跑 `binding.test.mjs` 全绿
- Day-3 中午：柯林补 `rbac-admin.test.mjs` + `rbac-homeroom.test.mjs`
- Day-3 下午：NG 用本文件 §4 的 M1–M10 跑手工 smoke
- Day-3 晚：陆衡确认 §6 风险 1-4 已闭环 → 上线
