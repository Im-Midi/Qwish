# 宠物乐园 双模式产品定义 v1（school edition vs casual edition）

> 作者：沈喆（玩法 / 学习设计师）
> 日期：2026-05-23 深夜稿
> 读者：NG（决策）、陆衡（后端 / 数据）、韩明（前端 / UI）
> 关联文档：`docs/BATTLE_SOCIAL_UI_PLAN_2026-05-21.md`、`docs/COMPREHENSIVE_AUDIT_REMEDIATION_2026-05-21.md`
>
> 这份文档是「双模式」产品方向的第一版定义，不含代码改动，只用作 NG 决策与下一轮技术落地的依据。

---

## 0. 为什么要做双模式

宠物乐园目前是单一用户体验，所有用户共享同一套世界聊天、PK 排位、好友、副本、题库。在之前两次审查中（`BATTLE_SOCIAL_UI_PLAN`、`COMPREHENSIVE_AUDIT_REMEDIATION`），我们已经识别到两类用户的功能需求是冲突的：

- 校园里的小学生 / 初中生需要：题目分级、家长 / 教师可监管、聊天可控、不能加陌生人、奖励要可控；
- 社会上的成人自学者 / 家长 / 高中以上学生需要：强游戏化、世界聊天、好友 PK、排位榜、皮肤奖励、内容深度。

继续做成一套体验，两边都不满意。结论：在 v1 阶段就把双模式产品化定义清楚，让 user.mode 成为系统的一等公民，后续所有功能在两条线上分别落地。

---

## 1. 定位与目标用户

### 1.1 school edition（校园版）

- **核心用户**：14 岁以下学生为主，含小学 1–6 年级、初中 1–3 年级。
- **辅助用户**：教师（管理本校学生、布置任务、查报告）、家长（监管本人孩子、收周报）。
- **核心定位**：以校园教学为场景的辅助学习工具，宝可梦是激励皮肤，不是产品主体。
- **关键属性**：
  - 强教育属性：年级对齐、题库分级、副本难度受教师配置；
  - 内容审查：所有 UGC（聊天、昵称、头像）走审查队列，不直接出现；
  - 可监管：教师 / 家长可看到学生在线时长、答题正确率、奖励发放；
  - 默认关闭高刺激：禁用排位榜、禁用陌生人 PK、禁用世界聊天。

### 1.2 casual edition（休闲版）

- **核心用户**：14 岁及以上自学者、高中 / 大学生、成人学习者。
- **辅助用户**：家长陪学（成人账号，监管自己孩子的 school 账号）。
- **核心定位**：以宝可梦养成为载体的休闲学习游戏，学习是游戏化的副产物。
- **关键属性**：
  - 强游戏化：完整 PK 系统、好友对战、排位、世界聊天、小喇叭；
  - 强社交：好友、私信、@、好友宝可梦只读查看；
  - 内容更深：副本难度更高、奖励池更大、可获得进化道具与稀有皮肤；
  - 数据可选：成年用户在隐私协议同意后可参与排行榜与社交搜索。

### 1.3 模式互斥与切换

- 一个 user 同一时刻只在一个 mode 下，由 `user.mode` 字段固化。
- school -> casual 切换需要：年龄 ≥ 14 且家长 / 教师确认 + admin 审核；
- casual -> school 切换需要：admin 操作（例如批量导入校园用户时使用）。
- 模式切换会**清空**世界聊天历史和好友关系（避免未成年人继承陌生人列表）。

---

## 2. 功能差异矩阵（核心）

下表是 v1 范围内已知的功能差异。所有 school 列默认值都倾向保守关闭，需要教师 / 家长授权方可启用部分。

| # | 功能 | school edition | casual edition | 备注 |
|---|------|----------------|----------------|------|
| 1 | 注册入口 | 必须通过 `/school/:code` 邀请链接 | `/register`，可选填年龄 | school 邀请码绑定 schoolId |
| 2 | age 字段 | **必填**，需要家长 / 教师代填 | 选填，但触发 PK / 聊天时强制补填 | 14 岁是默认阈值 |
| 3 | 邀请码 | **必填**，由教师后台生成 | 不需要 | 邀请码也决定班级 |
| 4 | 选校园 | 注册时已由邀请码自动绑定 | 默认无校园，可后续手动加入 | casual 也可绑定校园（家长身份） |
| 5 | 世界聊天 | **关闭** | 开启，每人每日 10 条 + 小喇叭 | 见 BATTLE_SOCIAL_UI_PLAN |
| 6 | 私信 | **关闭** | 开启，仅好友之间 | school 即便互相加好友也不可私信 |
| 7 | 小喇叭 | **关闭** | 可通过任务 / 商城获取 | 仅 casual 商城上架 |
| 8 | 好友添加 | 仅同校 + 教师审核通过 | 公开搜索 + 直接添加 | school 不允许公开搜索 |
| 9 | 好友屏蔽 | 开启（基础保护） | 开启 | 两边都要有 |
| 10 | 公开搜索用户 | **关闭** | 开启 | 用 user.mode 拒绝跨模式搜索 |
| 11 | 野外 PK | 开启（剧情副本对战 NPC） | 开启 | school 只对战 NPC，不对战玩家 |
| 12 | 好友 PK | **关闭** | 开启 | school 完全关闭 |
| 13 | 排位 / 排行榜 | **关闭** | 开启 | school 用班级周榜替代 |
| 14 | 学习内容年级 | 1 年级 – 9 年级，按 user.profile.grade 限定 | 全部年级开放 | 题库分级字段：`grade`、`difficulty` |
| 15 | 副本难度 | 教师可锁定难度上限 | 用户自选难度 | school 默认锁在 grade ±1 |
| 16 | 题库分级 | 强制按年级过滤 | 全开 | 题库表新增 `min_grade`、`max_grade` |
| 17 | 教师 dashboard | **必备**（看本班数据） | 不提供 | casual 没有教师概念 |
| 18 | 家长 dashboard | **必备**（看本人孩子数据） | 同上（家长身份成年 user 才能看） | 家长账号本身是 casual |
| 19 | 奖励道具 | 限制为：经验糖果、普通精灵球、学习勋章 | 全套：进化道具、稀有球、皮肤 | school 不发进化道具 |
| 20 | 奖励经验糖果 | 教师 dashboard 可单独发 | 任务 / 副本掉落 | school 教师可补发 |
| 21 | 商城购买 | **关闭**或限制为虚拟点数 | 开启（仍是本地虚拟币，不接支付） | 双模式都不接真钱 |
| 22 | 后台权限粒度 | 教师：本校 read + 班级 write；admin：全权 | 仅 admin | 见第 5 章字段设计 |
| 23 | 昵称 / 头像审核 | 注册即审核，未审核显示「学生 1234」 | 注册后发布即审核 | school 走更严格关键词表 |
| 24 | 数据收集字段 | 仅：age、grade、schoolId、答题记录、登录时长 | 可扩展：昵称、头像、好友、聊天、地理粗粒度 | school 严禁地理 / 设备指纹 |
| 25 | 数据保留期 | 学生在校期间 + 毕业后 12 个月 | 默认 36 个月，账号注销后 30 天清除 | school 优先满足国内未保法 |
| 26 | 数据导出（用户侧） | 由家长 / 教师代为申请 | 用户本人申请 JSON 导出 | 两边都必须支持 |
| 27 | 注销账号 | 家长 / 教师代为申请 | 用户本人申请 | school 注销需要二次确认 |
| 28 | 推送 / 通知 | 仅学习提醒（教师配置） | 全套（PK 邀请、好友上线、世界聊天 @ ） | school 关闭社交类通知 |
| 29 | 客服 / 反馈入口 | 教师代转 + admin 接收 | 用户直接提交 | school 不允许学生直接对接外部 |
| 30 | 内容上报 / 举报 | 教师 + 同学均可举报 | 用户互相举报 | 两边走同一队列，标签不同 |

---

## 3. 未成年人保护策略

### 3.1 法规要求一句话总结

- **COPPA（美国 13 岁以下）**：禁止在未获得可验证父母同意（VPC）前收集个人信息；
- **中国《未成年人保护法》网络保护章节 + 《个人信息保护法》第 31 条**：处理未满 14 周岁未成年人个人信息须取得监护人同意；网络游戏、网络直播、网络社交、网络音视频四类应建立未成年人模式；
- **GDPR-K（欧盟）**：默认 16 岁，成员国可下调到 13 岁，需父母同意。

我们采用**最严标准的并集**：默认 14 岁以下走 school 模式 + 监护人同意 + 不收集任何非必要字段。

### 3.2 14 岁以下用户默认禁用的功能清单

以下功能在 `user.mode === 'school'` 或 `user.profile.age < 14` 时**前端隐藏 + 后端 403**：

- 世界聊天 `POST /api/chat/world`
- 私信 `POST /api/chat/dm`
- 小喇叭购买与使用 `POST /api/shop/megaphone`
- 公开用户搜索 `GET /api/users/search`
- 好友 PK 邀请 `POST /api/battle/friend`
- 排位榜查询与上榜 `GET /api/ranking`、`POST /api/ranking/submit`
- 进化道具掉落（在掉落表里按 mode 过滤）
- 商城真实付费入口（v1 没有，但占位拒绝）
- 个人主页公开（school 用户主页仅本班可见）

### 3.3 双校验实现细节

为了不依赖单一字段（任一字段被前端绕过都不能让保护失效），采用**两道校验**：

1. **user.mode 校验**：所有受限 API 在中间件里检查 `req.user.mode`，school 模式直接 403；
2. **user.profile.age 校验**：即便 user.mode 是 casual，只要 age < 14 仍走未成年人保护分支。

```text
allowAdultFeature(req) := req.user.mode === 'casual' && req.user.profile.age >= 14 && req.user.parentalConsent !== false
```

前端层面：根据 `state.user.mode` 与 `state.user.profile.age` 计算 `state.featureFlags`，所有按钮、入口在渲染时统一查 featureFlags，避免散落判断。

### 3.4 教师 / 家长授权机制

部分功能允许教师 / 家长**在校园内**有限度启用，列入白名单：

- 班级内部好友（仅同 schoolId + 同 classId） —— 教师可批量开启；
- 班级内 PK 锦标赛（仅同 schoolId，活动期限制时段） —— 教师按活动开启；
- 周末加长学习时段（突破默认 30 分钟 / 日上限） —— 家长在家长端开启。

授权关系存在 `user.teacherUserId`（学生指向其教师）与 `user.guardianUserIds[]`（学生指向其家长，可多人），授权状态存在 `user.permissionsGranted: { ... }`，每次启用都要写 audit。

---

## 4. 注册流程差异

### 4.1 school 模式注册

- 入口：`/school/:code`，code 由教师在教师后台生成（一次性 or 班级长期，由教师选择）；
- 自动绑定 schoolId 与 classId，强制 user.mode = 'school'；
- 必填字段：真实姓名（教师可见，世界不可见）、年级 grade、年龄 age；
- 监护人确认：注册完成后给监护人手机 / 邮箱发同意请求（v1 先走教师代确认）；
- 在监护人确认前账号是 `pendingGuardianConsent` 状态，不能进入游戏主体。

```mermaid
flowchart TD
  A[学生打开 /school/:code] --> B{邀请码有效?}
  B -- 否 --> X[提示无效, 引导联系教师]
  B -- 是 --> C[展示学校 / 班级信息]
  C --> D[填写真实姓名 / 年级 / 年龄]
  D --> E[创建 user, mode=school, status=pendingGuardianConsent]
  E --> F[发送监护人确认请求]
  F --> G{监护人确认?}
  G -- 否 / 超时 --> H[账号挂起, 仅教师可见]
  G -- 是 --> I[激活账号, 进入学习副本]
  I --> J[首次登录引导: 选首发宝可梦 + 教师配置的入门关]
```

### 4.2 casual 模式注册

- 入口：默认 `/register`；
- 字段：邮箱 / 手机、密码、昵称（审核后生效）、age（选填但触发社交时强制补填）；
- 不绑定校园；如选填 age < 14，则**强制重定向**到 school 注册流程并要求监护人介入（拒绝在 casual 创建未成年人账号）。

```mermaid
flowchart TD
  A[用户打开 /register] --> B[填写邮箱 / 密码 / 昵称]
  B --> C{age 是否填写?}
  C -- 未填 --> D[创建 user, mode=casual, age=null]
  C -- 已填 --> E{age >= 14?}
  E -- 否 --> F[阻断, 引导 school 注册]
  E -- 是 --> G[创建 user, mode=casual, age=填写值]
  D --> H[进入主页]
  G --> H
  H --> I{首次尝试社交 / PK?}
  I -- 是 --> J{age 是否已填?}
  J -- 否 --> K[强制补填 age]
  K --> L{age >= 14?}
  L -- 否 --> F
  L -- 是 --> M[开启社交功能]
  J -- 是 --> M
```

---

## 5. 技术落地建议

> 详细 schema 与迁移脚本由陆衡完成，本节给出产品侧约束与字段语义。

### 5.1 user 表新增字段

| 字段 | 类型 | 默认 | 说明 |
|------|------|------|------|
| `mode` | enum('school','casual') | 'casual' | 模式，决定中间件分支 |
| `parentalConsent` | boolean | false | 监护人是否已确认，school 模式必为 true 才能登录 |
| `teacherUserId` | FK users.id | null | 学生指向其主教师；casual 始终 null |
| `guardianUserIds` | JSON array of FK | [] | 学生指向其家长 user，可多人；casual 始终 [] |
| `schoolId` | FK schools.id | null | school 必填；casual 可选 |
| `classId` | FK classes.id | null | school 必填；casual 始终 null |
| `permissionsGranted` | JSON | {} | 授权白名单，例 `{ classFriend: true, weekendExtra: false }` |
| `consentRecordedAt` | datetime | null | 监护人同意时间，用于审计 |
| `consentSource` | string | null | 'teacher_proxy' / 'sms' / 'email' |

同时 `user.profile` 嵌套保留：

- `age: number | null`
- `grade: number | null`（仅 school 必填）
- `realName: string | null`（仅 school 必填，前端默认隐藏）

### 5.2 API 中间件

在 `server/middleware/` 新增三个中间件：

- `requireSchoolMode(req, res, next)`：要求 `req.user.mode === 'school'`，否则 403；
- `requireCasualMode(req, res, next)`：要求 `req.user.mode === 'casual'`，否则 403；
- `requireAdultOrConsent(req, res, next)`：要求 `mode === 'casual' && profile.age >= 14 && parentalConsent !== false`，否则 403。

挂载示例：

```text
POST /api/chat/world         -> requireAdultOrConsent
POST /api/chat/dm            -> requireAdultOrConsent
POST /api/battle/friend      -> requireAdultOrConsent
GET  /api/ranking            -> requireAdultOrConsent
POST /api/teacher/*          -> requireSchoolMode + requireTeacherRole
GET  /api/parent/report      -> requireSchoolMode（学生方）/ requireGuardian（家长方）
```

### 5.3 前端 view 切换

- 全局 `state.user.mode` 与 `state.featureFlags` 由 `/api/me` 返回；
- 顶部导航：school 模式隐藏「世界」「排行榜」「商城（小喇叭）」「好友 PK」入口；
- 个人主页：school 模式隐藏「公开主页链接」「添加好友按钮（同班除外）」；
- 商城页：school 模式直接展示「教师配置的奖励列表」，不展示进化道具与皮肤；
- 错误回执：被 403 拒绝时，文案统一为「该功能未对当前账号开放」，不暴露内部 mode 字段。

### 5.4 数据迁移

现有 16 个用户（截至最新统计：users=10，加上当晚新增）全部默认 `mode = 'casual'`、`parentalConsent = false`、`age = null`、`schoolId = null`。

迁移脚本要点：

- 写一个一次性脚本 `scripts/migrate-user-mode.mjs`，遍历 `db.json.users`，补齐上述字段；
- 不删除任何已有字段；
- admin 后台新增「切换用户模式」按钮，挑出真实校园用户手动改 mode = 'school' 并补 schoolId / classId / teacherUserId；
- 迁移完成后写 audit `migration.user.mode.v1`。

---

## 6. 上线节奏建议

> 强调：v1 先把字段、中间件、前端拒绝逻辑做出来。教师后台与家长报告分阶段交付，避免一次性把范围放太大。

### Phase A（1 周）—— 字段 + 拒绝逻辑

- user 表新增字段（5.1）；
- 三个中间件（5.2）挂载到现有受限 API；
- 前端读取 mode 并隐藏入口（5.3）；
- 数据迁移脚本跑一次（5.4），所有现有用户落为 casual + age 未填；
- 验收：以 mode=school 的测试账号尝试发世界聊天，前端无入口，后端直接 403。

### Phase B（1 周）—— school 邀请链接 + 教师 dashboard MVP

- 邀请码生成 / 失效 / 班级绑定；
- `/school/:code` 注册页；
- 教师 dashboard MVP：本班学生列表、答题统计、奖励发放按钮；
- 监护人确认流程 v0：教师代为确认 + audit；
- 验收：完整跑一次「教师生成邀请码 -> 学生注册 -> 教师确认 -> 学生进入学习副本」。

### Phase C（2 周）—— 内容审查队列 + 家长报告

- 昵称 / 头像 / 聊天关键词审查队列；
- 家长 dashboard：本人孩子周报、答题正确率、在线时长、待补题；
- 家长端在线开启 / 关闭 permissionsGranted；
- 家长 / 教师可代为发起数据导出与注销；
- 验收：审查队列阻断一条违规昵称，家长在家长端看到孩子本周报告。

---

## 7. 已知 unknown（需要 NG 后续决策）

1. **监护人同意验证强度**：v1 用「教师代确认」是否被监管接受？是否需要在 Phase C 升级为短信 / 实名验证？需要法务输入。
2. **schoolId 来源**：是手动入库的学校列表，还是允许教师自助创建学校？后者会带来「假学校」风险，前者运营成本高。
3. **跨模式好友**：成年家长（casual）能否跟自己孩子（school）互加好友、互相看宝可梦？产品逻辑上需要，但跨模式破坏了默认隔离原则，需要 NG 拍板边界。
4. **排位榜在 school 的替代品**：班级周榜是 opt-in 还是默认开启？默认开启可能造成同班攀比压力，opt-in 又可能没人用。需要教育顾问输入。
5. **数据保留期落地细节**：「毕业后 12 个月清除」如何识别毕业事件？目前没有学籍接口，可能只能用 `gradeUpdatedAt` 推断，准确性不足。
6. **付费入口与税务**：casual 商城后期是否引入真钱？引入则触发支付合规、未成年人付费防沉迷 / 退款等一长串问题。v1 明确不接，但 NG 需要在路线图上表态。
7. **教师身份验证**：教师注册如何防伪？是仅 admin 邀请，还是允许工号 / 教师证上传？前者扩张慢，后者需要人工审核。
8. **多孩子家庭**：一个家长 casual 账号绑定多个 school 孩子的 UI 如何收纳？切换器 vs 全局视图？需要韩明出方案。
9. **离线 / 弱网**：school 部署在校园局域网，casual 在家庭宽带，是否需要差异化的离线策略？目前两端都本地优先，但 school 可能要支持完全离线一天。
10. **AI 出题与未成年人**：现在题库是 JSON 静态的，未来若引入 AI 生成题，school 端的过滤策略是否要更严？这点必须在引入 AI 题之前先定。

---

## 附：与已有文档的关系

- `BATTLE_SOCIAL_UI_PLAN_2026-05-21.md` 描述的 PK / 世界聊天 / 好友 / 私信 / 小喇叭，全部归属 **casual edition**；school 不开放或仅同班降级版。
- `COMPREHENSIVE_AUDIT_REMEDIATION_2026-05-21.md` 指出的 MySQL 迁移与题库分级，是本文档 Phase A / B 能落地的前提；建议数据层整改与本方案 Phase A 并行进行。
- 下一份待写文档：`TEACHER_DASHBOARD_SPEC_v1.md`、`CONTENT_MODERATION_QUEUE_v1.md`，由我和韩明分别起草。

—— 沈喆 / 2026-05-23 深夜
