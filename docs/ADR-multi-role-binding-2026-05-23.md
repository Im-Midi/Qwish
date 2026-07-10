# ADR: 多角色绑定 / 监护人 / 多级管理体系扩展

- **状态**: Proposed → Approved for v1.0
- **日期**: 2026-05-23
- **作者**: 陆衡 (Tech Lead)
- **范围**: 用户注册绑定流程、监护人体系、多级学校管理 (班主任/校长/教育局)、admin 强化、第三方登录占位
- **关联文档**: `ADR-teacher-dashboard-2026-05-23.md`、`HANDOFF_NEW_SESSION.md`

---

## 1. 背景与决策

NG (产品) 提出超大需求包：注册后强制绑定（年级 + 定位 + 头像）、监护人绑定孩子、QQ/微信登录入口、admin 强化、班主任/校长/教育局三级管理。三天后 v1 上线。

决策：**v1.0 只交付数据模型 + 接口契约 + 占位 UI**，把 dashboard / 强制 enforcement / 真支付 / 真 OAuth 推到 v1.1 与 v2。这样既能让前端先接通绑定流程不卡 NG 上线，又能保留后续 sprint 的实施空间。

---

## 2. 用户数据模型扩展

```typescript
interface User {
  // ===== 已有字段（保持不变）=====
  id: number;
  phone: string | null;          // 手机号登录凭证；老用户可能为 null
  username: string;              // 昵称（可改）
  passwordHash: string;
  createdAt: string;
  lastLoginAt: string | null;

  // ===== 新增（v1.0）=====
  gradeLevel: GradeLevel | null;                 // 16 个枚举
  position: 'student' | 'parent' | 'teacher' | 'adult' | null;
  avatarId: number;                              // 1..20，默认 1
  guardianUserId: number | null;                 // 自己的监护人
  dependentUserIds: number[];                    // 自己监护的孩子
  dailyPlayTimeLimitMin: number | null;          // null = 不限制
  todayPlayTimeMin: number;                      // 当日已玩分钟数
  todayPlayDate: string;                         // gameDayKey() 形式，跨日重置
  coins: number;                                 // 初始 100（待沈喆确认）
  bound: boolean;                                // 是否完成绑定流程
  schoolId: number | null;
  classId: number | null;

  // ===== 角色枚举扩展 =====
  schoolRole:
    | 'admin'
    | 'bureau-officer'
    | 'principal'
    | 'homeroom-teacher'
    | 'teacher'
    | 'student'
    | 'member'
    | null;
}

type GradeLevel =
  | 'kindergarten'
  | 'g1' | 'g2' | 'g3' | 'g4' | 'g5' | 'g6'
  | 'mg1' | 'mg2' | 'mg3'
  | 'hg1' | 'hg2' | 'hg3'
  | 'college' | 'master' | 'phd';  // 共 16 项
```

**新增字段总数：13 个**（gradeLevel / position / avatarId / guardianUserId / dependentUserIds / dailyPlayTimeLimitMin / todayPlayTimeMin / todayPlayDate / coins / bound / schoolId / classId，schoolRole 是枚举扩展不计新增）。

---

## 3. 新数据表 / 字段

```typescript
db.classes: Array<{
  id: number;
  schoolId: number;
  name: string;                  // 如 "三年级二班"
  homeroomTeacherId: number | null;
  studentIds: number[];
  createdAt: string;
}>;

db.educationBureaus: Array<{
  id: number;
  city: string;                  // 与 school.city 匹配
  name: string;                  // 如 "杭州市教育局"
  officerIds: number[];
  schoolIds: number[];           // 冗余索引，与 school.bureauId 双向
  createdAt: string;
}>;

// 已有 db.schools 表增加：
school.principalUserId: number | null;
school.bureauId: number | null;
school.city: string;             // 若已有则复用
```

迁移策略：脚本扫描 `db.users`，对没有 `bound` 字段的老记录写入 `bound=false`、`avatarId=1`、`coins=100`、`position=null`；首次登录强制跳绑定页。

---

## 4. API 契约清单

### v1.0 必做

| Method | Path | Body | Response |
|---|---|---|---|
| POST | `/api/me/bind` | `{ gradeLevel, position, avatarId, username? }` | `{ user }` |
| GET  | `/api/avatars` | – | `{ avatars: [{id, svg}] }` (20 个) |
| POST | `/api/guardian/bind-dependent` | `{ childPhone, childPassword }` | `{ child }` |
| POST | `/api/guardian/grant-coins/:childId` | `{ amount }` | `{ self, child }` |
| POST | `/api/guardian/set-time-limit/:childId` | `{ limitMin \| null }` | `{ child }` |
| GET  | `/api/admin/users/search` | query `?q=` (匹配 phone/username/id) | `{ users }` |
| PATCH | `/api/admin/users/:id` | 任意 User 字段子集 | `{ user }` |
| POST | `/api/admin/users/:id/grant-items` | `{ items: [{id, count}], coins? }` | `{ user }` |
| POST | `/api/admin/bureaus` | `{ city, name, officerIds? }` | `{ bureau }` |
| POST | `/api/admin/classes` | `{ schoolId, name, homeroomTeacherId? }` | `{ class }` |
| POST | `/api/admin/schools/:id/principal` | `{ userId }` | `{ school }` |
| POST | `/api/admin/classes/:id/teacher` | `{ userId }` | `{ class }` |
| POST | `/api/admin/bureaus/:id/officer` | `{ userId }` | `{ bureau }` |
| GET  | `/api/auth/qq` / `/api/auth/wechat` | – | `503 { error: 'coming-soon' }` |

### v1.1 必做

- `GET /api/homeroom/dashboard`、`GET /api/principal/dashboard`、`GET /api/bureau/dashboard`
- 时长强制 enforcement（gate 进入游戏的接口 + 前端心跳）
- `POST /api/topup/payment` 接入真支付

### v2 远期

- `/api/auth/qq/callback`、`/api/auth/wechat/callback` 真 OAuth
- 校际竞赛、跨校排行、教育局年度报表

**v1.0 新接口数：14 个（含两个占位 503）。**

---

## 5. 角色权限矩阵

| 操作 | admin | bureau-officer | principal | homeroom-teacher | teacher | student | parent | adult |
|---|---|---|---|---|---|---|---|---|
| 查看本班学生 | 全部 | 本市 | 本校 | 本班 | – | – | 仅孩子 | – |
| 发放奖励 | 全部 | – | 本校 | 本班 | – | – | – | – |
| 给学生处罚 | 全部 | – | 本校 | 本班 | – | – | – | – |
| 任命班主任 | 全部 | – | 本校 | – | – | – | – | – |
| 任命校长 | 全部 | 本市 | – | – | – | – | – | – |
| 任命教育局人员 | 全部 | – | – | – | – | – | – | – |
| 注册学校 | 全部 | 本市 | – | – | – | – | – | – |
| 注册班级 | 全部 | – | 本校 | – | – | – | – | – |
| 改用户全字段 | 全部 | – | – | – | – | – | – | – |
| 充值/转赠金币 | 全部 | – | – | – | – | – | 给孩子 | – |

"本市/本校/本班/孩子" 由对应中间件做范围校验，不在路由层散落 if/else。

---

## 6. 中间件清单

新增：
- `requireBound`：`req.user.bound === true`，否则 `403 { redirect: '/bind' }`
- `requireGuardianOf(childId)`：校验 `child.guardianUserId === req.user.id`
- `requireHomeroomTeacher`：`schoolRole === 'homeroom-teacher'` 且 `class.homeroomTeacherId === req.user.id`
- `requirePrincipal`：`schoolRole === 'principal'` 且 `school.principalUserId === req.user.id`
- `requireBureauOfficer`：`schoolRole === 'bureau-officer'` 且 `bureau.officerIds.includes(req.user.id)`

复用：`requireAuth` / `requireAdmin` / `requireTeacher`（已存在）。

---

## 7. v1.0 / v1.1 / v2 拆分

- **v1.0（三天内）**：User 模型 13 个新字段 + bind 流程 + 20 个 SVG 头像静态资源 + 监护人绑定/转赠/限时 + admin 搜索/PATCH/发道具 + 教育局/学校/班级数据层 + QQ/微信占位按钮（disabled "敬请期待"）。**不做** dashboard、不做时长强制 gate、不做真支付、不做真 OAuth。
- **v1.1（一周内）**：班主任 / 校长 / 教育局三套 dashboard + 时长强制 enforcement（心跳 + gate） + 真支付集成（`/api/topup/payment`）。
- **v2（远期）**：真 QQ/微信 OAuth、跨校排行、教育局报表导出。

---

## 8. 注意事项与风险

1. **老用户兼容**：迁移时 `bound=false`、`position=null`；首次登录拦截到 `/bind`；保留 phone 为空的老账号能继续登录（不要在 phone 唯一索引上 NOT NULL）。
2. **初始金币**：每个新用户 100 金币，需沈喆 (Product) 在 v1.0 上线前书面确认。
3. **监护人转赠**：必须先 `bind-dependent`、转赠从自己余额扣除、不能超额、单笔 ≤ 1000 防误操作；交易原子化（同一锁内扣 self + 加 child）。
4. **教育局范围**：基于 `school.city === bureau.city` 严格匹配；改 school.city 需走 admin 审计。
5. **avatarId**：20 个 16-bit SVG 走 `/public/avatars/{1..20}.svg` 静态资源，`GET /api/avatars` 只返回元数据列表。
6. **schoolRole 单值**：一个用户同时只能有一个学校角色，若被任命新角色则覆盖旧角色，admin 强制改字段除外。
7. **第三方登录占位**：UI 灰色按钮 + tooltip "敬请期待"；后端 `503 coming-soon` 避免前端误以为接口不存在。
8. **审计**：admin PATCH / 任命 / 注册学校等敏感操作需写 `db.auditLogs`，v1.0 至少落本地 JSON。

---

## 9. 验收标准（v1.0）

- 新用户注册后必须经过绑定页才能进游戏
- 老用户首登跳绑定页
- 监护人能成功转赠金币给已绑定孩子，且超额报错
- admin 能搜到任意用户、改任意字段、发放道具
- QQ/微信按钮可见但 disabled
- 角色矩阵中标 "–" 的操作返回 `403 forbidden`
