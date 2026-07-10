# Pet Paradise API 参考手册

> 维护：韩明（Backend）  最后更新：2026-05-24（v1.5）
> 路由源：`server/index.mjs` + `server/routes-teacher.mjs` + `server/routes-school-roles.mjs`
> 鉴权中间件：`requireAuth` / `requireBound` / `requireAdmin` / `requireAdultOrConsent` / `requireGuardianOf` / `requireTeacher` / `requireHomeroomTeacher` / `requirePrincipal` / `requireBureauOfficer`
> 共计：~115 个路由，分 13 组

---

## 1. 健康检查 / CSRF / 静态

### GET /api/csrf
- **鉴权**：无
- **出参 200**：`{ csrfToken: string }`
- **简述**：写操作前先取 CSRF token，写入 Cookie/header。

### GET /api/health
- **鉴权**：无
- **出参 200**：`{ ok: true, status: 'ok', timestamp, version, store, dataStore, remoteRuntimeCalls: false, uptime, memoryUsageMB }`
- **简述**：公开健康探针，运维 ping / 外部 uptime 监控用；不返回用户数、密钥、session 或数据库密码等敏感信息。

### GET /admin
- **鉴权**：无（页面层做前端跳转）
- **出参**：`admin.html` 静态文件
- **简述**：管理后台入口页。

---

## 2. 账户 & 会话（auth）

> 2026-06-04 更新：Web 端继续使用 httpOnly session cookie + CSRF。原生 iOS / 其他 native 客户端可在注册或登录 body 中传 `issueApiToken: true` 或 `client: "ios"` 获取 Bearer token；后续请求使用 `Authorization: Bearer <token>`，不需要浏览器 cookie 或 `x-csrf-token`。token 明文只返回一次，服务端仅保存 sha256 hash；`POST /api/logout` 会撤销当前 Bearer token。

### POST /api/register
- **鉴权**：无（含 `registerRateLimiter`）
- **入参 body**：`{ phone, username?, password, passwordConfirm?, age?, grade?, schoolId?, role?, agentInviteCode?, issueApiToken?, client? }`
- **出参 200**：`{ user: <publicUser>, csrfToken, inviteAccepted, inviteCode, apiToken? }`
- **出参 202**：`{ pendingReview: true, user, inviteCode, message }`（需审核角色）
- **错误**：400 字段非法 / 409 手机号或用户名占用 / 429 限流
- **简述**：注册并自动登录。

### POST /api/login
- **鉴权**：无（含 `loginRateLimiter`）
- **入参 body**：`{ phone? , username?, password, issueApiToken?, client? }`
- **出参 200**：`{ user: <publicUser>, csrfToken, apiToken? }`
- **错误**：401 账号/密码错误 / 403 停用或审核未通过 / 429 限流
- **简述**：Web 登录建立 session；native 登录可同步签发 Bearer token。

### POST /api/logout
- **鉴权**：可无；若带 Bearer token，会撤销当前 token
- **出参 200**：`{ ok: true, revokedApiToken?: true }`
- **简述**：销毁 Web session；native 路径同时撤销当前 Bearer token。

### GET /api/me
- **鉴权**：无（未登录返回 user=null）；Bearer token 可直接返回当前用户
- **出参 200**：`{ user: <publicUser>|null, csrfToken }`
- **简述**：当前用户 + 新 csrfToken。

### Native Bearer Token
- **签发方式**：`POST /api/register` 或 `POST /api/login` 时传 `issueApiToken: true` 或 `client: "ios"`。
- **响应字段**：`apiToken: { token, tokenType: "Bearer", expiresAt, id }`。
- **使用方式**：`Authorization: Bearer <token>`。
- **有效期**：30 天；每个用户最多保留 6 个活跃 token，超出时保留最新 6 个。
- **撤销方式**：带 Bearer 调 `POST /api/logout`。
- **安全要求**：原生 iOS 端必须把 token 存入 Keychain，不写入日志、截图、崩溃上报或普通 UserDefaults。

### GET /api/user/delete-account/status
- **鉴权**：requireAuth；native 可用 Bearer token。
- **出参 200**：`{ ok: true, status, retentionDays: 30, deleteRequestedAt?, deleteScheduledPurgeAt?, deleteReason? }`
- **简述**：查询当前账号删除请求状态，供 Web 会员中心和原生 iOS Profile 页展示。

### POST /api/user/delete-account
- **鉴权**：requireAuth；native 可用 Bearer token。
- **入参 body**：`{ reason?: string }`
- **出参 200**：`{ ok: true, status: "delete_requested", retentionDays: 30, deleteRequestedAt, deleteScheduledPurgeAt, message }`
- **错误**：404 用户不存在 / 409 账号已删除。
- **简述**：App 内发起账号删除请求。账号进入 30 天保留期，期间可撤销；不做立即物理删除。

### POST /api/user/delete-account/cancel
- **鉴权**：requireAuth；native 可用 Bearer token。
- **出参 200**：`{ ok: true, status: "active", hadRequest }`
- **简述**：撤销 30 天保留期内的账号删除请求。

### GET /api/user/feedback/me
- **鉴权**：requireAuth；native 可用 Bearer token。
- **出参 200**：`{ feedbacks: [{ id, content, status, adminReply?, createdAt, repliedAt? }], todayRemaining, dailyLimit }`
- **简述**：查询当前用户最近 50 条站内反馈和今日剩余额度；管理员回复会回显给用户。

### POST /api/user/feedback
- **鉴权**：requireAuth；native 可用 Bearer token。
- **入参 body**：`{ content: string }`
- **出参 200**：`{ ok: true, feedback: { id, content, status, adminReply?, createdAt, repliedAt? }, todayRemaining }`
- **错误**：400 内容为空 / 403 反馈黑名单 / 429 今日额度用完。
- **简述**：提交站内反馈。服务端负责 500 字截断、HTML 清洗、每日 2 条限额、黑名单拦截和状态流转；客户端只展示结果，不自行判定额度真相。

### PATCH /api/me/username
- **鉴权**：requireAuth
- **入参 body**：`{ username: string }`
- **出参 200**：`{ user: <publicUser> }`
- **错误**：400 非法 / 409 占用
- **简述**：改用户名。

### GET /api/schools
- **鉴权**：无
- **出参 200**：`{ schools: <publicSchool>[] }`
- **简述**：注册页拉取启用中的校园列表。

### GET /api/school-invites/:code
- **鉴权**：无
- **出参 200**：`{ school: <publicSchool> }`
- **错误**：404 邀请码无效
- **简述**：根据邀请码反查校园（注册流程用）。

### POST /api/me/bind
- **鉴权**：requireAuth
- **入参 body**：`{ pokemonId | creatureId }`
- **出参 200**：`{ user, instance }`
- **错误**：400 已绑定 / 404 找不到精灵
- **简述**：新用户首次绑定起始精灵。

### GET /api/avatars
- **鉴权**：无
- **出参 200**：`{ avatars: AVATAR_CATALOG }`
- **简述**：头像目录。

---

## 3. 当前用户 / 出战精灵（me）

### POST /api/me/active-pet
- **鉴权**：requireAuth + requireBound
- **入参 body**：`{ instanceId: number }`
- **出参 200**：`{ user: <publicUser> }`
- **错误**：401 未登录 / 403 未绑定 / 400 instanceId 缺失 / 404 找不到该精灵
- **简述**：切换当前出战精灵，全局只能一只 active=true。

### POST /api/play-pulse
- **鉴权**：requireAuth
- **入参 body**：`{ kind?: string }`
- **出参 200**：`{ pulses }`
- **简述**：心跳脉冲（在线时长、抗摸鱼）。

### GET /api/me/coin-transactions
- **鉴权**：requireAuth
- **出参 200**：`{ transactions: [...] }`
- **简述**：本人金币流水。

---

## 4. 学习 / 关卡 / 错题本（learning）

### GET /api/learning/recommendations
- **鉴权**：requireAuth
- **出参 200**：`{ recommendations, achievements }`
- **错误**：401 未登录
- **简述**：个性化推荐 + 成就快照。

### GET /api/learning/path
- **鉴权**：requireAuth
- **出参 200**：`{ nodes, progress }`
- **简述**：当前用户学习路径节点与进度。

### POST /api/learning/path/:nodeId/complete
- **鉴权**：requireAuth
- **入参 path**：`nodeId`
- **出参 200**：`{ progress, rewards }`
- **简述**：手动标记节点完成（无挑战路径）。

### POST /api/learning/path/:nodeId/challenge/start
- **鉴权**：requireAuth
- **入参 path**：`nodeId`
- **出参 200**：`{ challengeId, questions[] }`
- **简述**：开启节点挑战，发题。

### POST /api/learning/path/:nodeId/challenge/answer
- **鉴权**：requireAuth
- **入参 body**：`{ questionId, answer }`
- **出参 200**：`{ correct, rewards?, nextQuestion? }`
- **简述**：提交单题作答。

### GET /api/dungeons
- **鉴权**：requireAuth
- **出参 200**：`{ dungeons: [...] }`
- **简述**：学习副本目录。

### POST /api/dungeons/start
- **鉴权**：requireAuth
- **入参 body**：`{ dungeonId }`
- **出参 200**：`{ sessionId, ... }`
- **简述**：开启单人学习副本。

### POST /api/lesson/start
- **鉴权**：requireAuth
- **入参 body**：`{ subject?, difficulty? }`
- **出参 200**：`{ lessonId, questions[] }`
- **简述**：开启一节课。

### POST /api/lesson/answer
- **鉴权**：requireAuth
- **入参 body**：`{ lessonId, questionId, answer }`
- **出参 200**：`{ correct, score, exp }`
- **简述**：课内提交答题。

### GET /api/wrongbook
- **鉴权**：requireAuth
- **出参 200**：`{ items: [...] }`
- **简述**：错题本列表。

### POST /api/wrongbook/retry
- **鉴权**：requireAuth
- **入参 body**：`{ questionId, answer }`
- **出参 200**：`{ correct, removed }`
- **简述**：重做错题，对则移除。

---

## 5. 联机副本（coop）

### GET /api/coop/dungeons/sessions
- **鉴权**：requireAuth
- **出参 200**：`{ sessions: [...] }`
- **简述**：当前用户参与的共同副本会话列表，包含 `permissions.canJoin/canStart/canCancel/canSubmitResult`。

### POST /api/coop/dungeons/sessions
- **鉴权**：requireAuth
- **入参 body**：`{ friendUserId, dungeonId, expiresInMinutes? }`
- **出参 201**：`{ session }`
- **简述**：邀请已互为好友且双方都有精灵的玩家共同下副本。状态为 `invited`。

### GET /api/coop/dungeons/sessions/:id
- **鉴权**：requireAuth
- **出参 200**：`{ session }`
- **错误**：404 房间不存在
- **简述**：查询当前用户参与的共同副本详情。

### POST /api/coop/dungeons/sessions/:id/join
- **鉴权**：requireAuth
- **出参 200**：`{ session }`
- **错误**：403 非被邀请者或状态不符 / 404 不存在 / 410 已过期
- **简述**：被邀请好友加入共同副本，状态从 `invited` 变为 `ready`。

### POST /api/coop/dungeons/sessions/:id/cancel
- **鉴权**：requireAuth
- **出参 200**：`{ session }`
- **错误**：409 已完成/已取消 / 410 已过期
- **简述**：参与者取消 `invited` / `ready` / `in-progress` 会话。

### POST /api/coop/dungeons/sessions/:id/start
- **鉴权**：requireAuth
- **出参 200**：`{ session }`
- **错误**：403 只有房主可开始 / 409 需要好友加入后才能开始
- **简述**：房主开始已加入的共同副本，状态从 `ready` 变为 `in-progress`。

### POST /api/coop/dungeons/sessions/:id/results
- **鉴权**：requireAuth
- **入参 body**：`{ correct, total, petInstanceId? }`
- **出参 200**：`{ session, reward }`
- **错误**：400 结果超出副本题量或宠物不存在 / 409 尚未开始 / 410 已过期
- **简述**：提交当前用户的共同副本结果并结算当前用户奖励；不会修改伙伴精灵。

---

## 6. 野外探索 & 收服（wild）

### GET /api/pokemon
- **鉴权**：无
- **出参 200**：`Array<{ id, name, displayName, types, sprites }>`
- **简述**：精灵图鉴精简列表。

### GET /api/pokemon/:id
- **鉴权**：无
- **出参 200**：完整 pokemon 数据
- **错误**：404 未找到
- **简述**：单只精灵详情。

### GET /api/creatures
- **鉴权**：无
- **出参 200**：`{ creatures: [...] }`
- **简述**：v1.5 新版精灵图鉴（脱敏版）。

### GET /api/creatures/:id
- **鉴权**：无
- **出参 200**：单只 creature 详情
- **错误**：404
- **简述**：v1.5 单只精灵。

### GET /api/wild/regions
- **鉴权**：requireAuth
- **出参 200**：`{ regions, defaultRegionId: 'grassland' }`
- **简述**：野外区域目录。

### GET /api/pokedex
- **鉴权**：requireAuth
- **出参 200**：`{ entries }`
- **简述**：本人图鉴收集状态。

### GET /api/wild/encounter
- **鉴权**：requireAuth
- **入参 query**：`regionId?`
- **出参 200**：`{ encounter, ballOptions, ... }`
- **错误**：400 区域非法
- **简述**：抽一只野生精灵（带答题/战斗前置）。

### POST /api/wild/catch
- **鉴权**：requireAuth
- **入参 body**：`{ encounterId, ballId }`
- **出参 200**：`{ caught, instance?, pokedex }`
- **错误**：400 球不足 / 已逃跑
- **简述**：使用精灵球收服。

### POST /api/battle/wild-challenge
- **鉴权**：requireAuth
- **入参 body**：`{ encounterId, answers[] }`
- **出参 200**：`{ win, damage, encounter }`
- **简述**：野战通过答题输出伤害。

### POST /api/battle/wild-retry
- **鉴权**：requireAuth
- **入参 body**：`{ encounterId }`
- **出参 200**：`{ encounter }`
- **简述**：失败后重试当前野怪。

---

## 7. 战斗（battle）

### POST /api/battle/friend
- **鉴权**：requireAuth
- **入参 body**：`{ friendUserId, ... }`
- **出参 200**：`{ battleId, result }`
- **错误**：400 / 403 非好友
- **简述**：发起好友对战。

### GET /api/battle/history
- **鉴权**：requireAuth
- **出参 200**：`{ records: [...] }`
- **简述**：本人战斗历史。

### GET /api/battle/opponents
- **鉴权**：requireAuth
- **出参 200**：`{ opponents: [...] }`
- **简述**：可选对手列表（同校园/好友）。

### GET /api/evolution/status/:instanceId
- **鉴权**：requireAuth
- **出参 200**：`{ canEvolve, reason?, target? }`
- **简述**：查询某精灵的进化状态。

### POST /api/evolve
- **鉴权**：requireAuth
- **入参 body**：`{ instanceId }`
- **出参 200**：`{ instance }`
- **错误**：400 不满足条件 / 404
- **简述**：执行进化。

### POST /api/open-ball
- **鉴权**：requireAuth
- **入参 body**：`{ ballType }`
- **出参 200**：`{ reward, instance? }`
- **简述**：开蛋/开宝箱式抽奖。

---

## 8. 社交（friends / 私聊）

### GET /api/users/search
- **鉴权**：requireAuth + requireAdultOrConsent
- **入参 query**：`q`
- **出参 200**：`{ users: [...] }`
- **简述**：按用户名搜索。

### GET /api/friends
- **鉴权**：requireAuth
- **出参 200**：`{ friends, requests }`
- **简述**：好友列表 + 待处理请求。

### POST /api/friends/requests
- **鉴权**：requireAuth
- **入参 body**：`{ targetUserId }`
- **出参 200**：`{ request }`
- **错误**：400 已是好友 / 已发送
- **简述**：发好友申请。

### POST /api/friends/requests/:id/accept
- **鉴权**：requireAuth
- **出参 200**：`{ friendship }`
- **简述**：同意请求。

### POST /api/friends/requests/:id/reject
- **鉴权**：requireAuth
- **出参 200**：`{ ok }`
- **简述**：拒绝。

### DELETE /api/friends/:userId
- **鉴权**：requireAuth
- **出参 200**：`{ ok }`
- **简述**：解除好友关系。

### GET /api/friends/:userId/pokemon
- **鉴权**：requireAuth
- **出参 200**：`{ pokemon: [...] }`
- **简述**：看好友精灵列表（脱敏）。

### GET /api/private/messages/:friendUserId
- **鉴权**：requireAuth
- **出参 200**：`{ messages: [...] }`
- **简述**：与某好友的私聊历史。

### POST /api/private/messages
- **鉴权**：requireAuth + requireAdultOrConsent
- **入参 body**：`{ toUserId, content }`
- **出参 200**：`{ message }`
- **错误**：400 内容违规 / 403 非好友
- **简述**：发私信。

---

## 9. 频道聊天（chat）

### GET /api/chat/channels
- **鉴权**：requireAuth
- **出参 200**：`{ channels: [...] }`
- **简述**：可见聊天频道列表（全局/校园）。

### GET /api/chat/messages
- **鉴权**：requireAuth
- **入参 query**：`channel`, `before?`
- **出参 200**：`{ messages: [...] }`
- **简述**：拉取频道历史。

### POST /api/chat/messages
- **鉴权**：requireAuth + requireAdultOrConsent
- **入参 body**：`{ channel, content }`
- **出参 200**：`{ message }`
- **错误**：400 内容违规 / 403 未达年龄
- **简述**：发频道消息。

### POST /api/chat/messages/:id/like
- **鉴权**：requireAuth
- **出参 200**：`{ message }`
- **简述**：点赞消息。

---

## 10. 日常 / 签到 / 周末 / 背包

### GET /api/daily
- **鉴权**：requireAuth
- **出参 200**：`{ tasks: [...] }`
- **简述**：今日任务进度。

### POST /api/daily/claim
- **鉴权**：requireAuth
- **入参 body**：`{ taskId }`
- **出参 200**：`{ rewards }`
- **简述**：领取日常奖励。

### GET /api/streak/status
- **鉴权**：requireAuth
- **出参 200**：`{ current, claimedTiers, tiers }`
- **简述**：连胜/连续学习状态。

### POST /api/streak/claim/:tier
- **鉴权**：requireAuth
- **出参 200**：`{ rewards }`
- **错误**：400 未达层级 / 已领
- **简述**：领取连续奖励的某档位。

### GET /api/signin/status
- **鉴权**：requireAuth
- **出参 200**：`{ today, streak, calendar }`
- **简述**：签到状态。

### POST /api/signin/today
- **鉴权**：requireAuth
- **出参 200**：`{ rewards, streak }`
- **错误**：400 今日已签
- **简述**：每日签到。

### GET /api/weekend/status
- **鉴权**：requireAuth
- **出参 200**：`{ isWeekend, bonus }`
- **简述**：周末加成状态。

### POST /api/bag/use
- **鉴权**：requireAuth
- **入参 body**：`{ itemId, targetInstanceId? }`
- **出参 200**：`{ user, instance? }`
- **错误**：400 数量不足 / 404 道具不存在
- **简述**：使用背包道具。

---

## 11. 商城 / 装备 / 充值

### GET /api/shop
- **鉴权**：requireAuth
- **出参 200**：`{ catalog }`
- **简述**：商城分类目录。

### GET /api/shop/items
- **鉴权**：requireAuth
- **出参 200**：`{ items: [...] }`
- **简述**：商品列表。

### POST /api/shop/buy
- **鉴权**：requireAuth
- **入参 body**：`{ itemId, count? }`
- **出参 200**：`{ user, inventory }`
- **错误**：400 金币不足 / 库存不足
- **简述**：购买商品。

### GET /api/equipment
- **鉴权**：requireAuth
- **出参 200**：`{ equipment, slots }`
- **简述**：装备背包与当前装配。

### POST /api/equipment/equip
- **鉴权**：requireAuth
- **入参 body**：`{ instanceId, equipmentId, slot }`
- **出参 200**：`{ instance }`
- **简述**：给精灵换装。

### GET /api/topup/methods
- **鉴权**：requireAuth
- **出参 200**：`{ methods: [...] }`
- **简述**：可用充值通道。

### POST /api/topup/recharge
- **鉴权**：requireAuth
- **入参 body**：`{ methodId, amount }`
- **出参 200**：`{ orderId, coins }`
- **简述**：发起充值（mock）。

---

## 12. 监护人 / 时长（guardian）

### POST /api/guardian/bind-dependent
- **鉴权**：requireAuth
- **入参 body**：`{ childUsername, code }`
- **出参 200**：`{ relationship }`
- **错误**：400 / 404
- **简述**：监护人绑定子女账号。

### POST /api/guardian/grant-coins/:childId
- **鉴权**：requireAuth + requireGuardianOf('childId')
- **入参 body**：`{ amount, reason? }`
- **出参 200**：`{ child, transaction }`
- **简述**：监护人给娃打金币。

### POST /api/guardian/set-time-limit/:childId
- **鉴权**：requireAuth + requireGuardianOf('childId')
- **入参 body**：`{ dailyMinutes, weekendMinutes? }`
- **出参 200**：`{ child }`
- **简述**：设置子女每日时长上限。

---

## 13. 客户端错误回传

### POST /api/client-errors
- **鉴权**：无；CSRF 豁免，仅用于遥测，不改变用户态；native 可带 Bearer token 关联用户
- **限流**：匿名按 IP 3 条/分钟；登录态按 userId 60 条/分钟；命中返回 429 `{ code: "CLIENT_ERROR_RATE_LIMITED" }`
- **入参 body**：`{ message, stack, url, userAgent, source, ts }`
- **出参 200**：`{ ok }`
- **存储**：全局保留最近 200 条，admin 页面展示最近 100 条
- **简述**：前端 window.onerror / unhandledrejection 上报；iOS 原生端用 `source: "ios-native-profile"` / `userAgent: "QwishNative/iOS SwiftUI"` 复用同一运营排障入口。该接口可覆盖首屏、未登录、CSRF token 尚未初始化时的异常。

---

## 14. 老师 / 班主任 / 校长 / 教育局（school-roles）

> 路由源在 `server/routes-teacher.mjs` 与 `server/routes-school-roles.mjs`，在 `index.mjs` 中通过 `registerTeacherRoutes(app, deps)` / `registerSchoolRoleRoutes(app, deps)` 挂载，不直接搜 `app.get` 在 `index.mjs` 内可见——这是文档需要特别交代的"暗路由"。

### GET /api/teacher/me
- **鉴权**：requireAuth + requireTeacher
- **出参 200**：`{ school: { id, name }, teacher: { id, username, schoolId, schoolRole }, students: <studentOverview>[] }`
- **错误**：401 未登录 / 403 非教师或账号停用
- **简述**：当前教师身份、自身校园元数据，以及同校未停用学生概览。

### GET /api/teacher/students
- **鉴权**：requireAuth + requireTeacher
- **出参 200**：`{ students: [...] }`
- **字段**：每个学生含 `id, username, lastActiveAt, sessionsToday, accuracy7d, streak, schoolRole, disabled`
- **错误**：401 未登录 / 403 非教师或账号停用
- **简述**：同校未停用学生名单；教师本人和外校学生不会返回。

### GET /api/teacher/students/:userId/progress
- **鉴权**：requireAuth + requireTeacher
- **出参 200**：`{ user, subjects, last7d, wrongBook }`
- **错误**：401 未登录 / 403 非教师或账号停用 / 404 学生不存在或不在该教师校园
- **简述**：单个同校学生的科目聚合、最近 7 天答题趋势和最近 20 条错题。

### GET /api/teacher/school/summary
- **鉴权**：requireAuth + requireTeacher
- **出参 200**：`{ totalStudents, activeToday, avgAccuracy, weakestSubject }`
- **错误**：401 未登录 / 403 非教师或账号停用
- **简述**：该教师校园内学生的轻量汇总统计。

### GET /api/homeroom/me
- **鉴权**：requireAuth + requireHomeroomTeacher
- **出参 200**：`{ class, students }`
- **简述**：班主任本班概览。

### GET /api/homeroom/students/:userId/detail
- **鉴权**：requireAuth + requireHomeroomTeacher
- **出参 200**：`{ student, profile, notes }`
- **简述**：班主任查看本班单学生明细。

### POST /api/homeroom/students/:userId/grant-items
- **鉴权**：requireAuth + requireHomeroomTeacher
- **入参 body**：`{ itemId, count, reason? }`
- **出参 200**：`{ student }`
- **错误**：400 超出额度
- **简述**：班主任发奖品。

### POST /api/homeroom/students/:userId/note
- **鉴权**：requireAuth + requireHomeroomTeacher
- **入参 body**：`{ content, kind? }`
- **出参 200**：`{ note }`
- **简述**：写学生评语/备注。

### GET /api/homeroom/students/:userId/notes
- **鉴权**：requireAuth + requireHomeroomTeacher
- **出参 200**：`{ notes: [...] }`
- **简述**：该学生评语历史。

### GET /api/principal/me
- **鉴权**：requireAuth + requirePrincipal
- **出参 200**：`{ school, classes, teachers }`
- **简述**：校长本校概览。

### GET /api/principal/classes/:classId
- **鉴权**：requireAuth + requirePrincipal
- **出参 200**：`{ class, students, teachers }`
- **简述**：班级详情。

### POST /api/principal/teachers/:userId/appoint
- **鉴权**：requireAuth + requirePrincipal
- **入参 body**：`{ classId?, role: 'teacher'|'homeroom' }`
- **出参 200**：`{ user }`
- **简述**：任命老师 / 班主任。

### POST /api/principal/teachers/:userId/dismiss
- **鉴权**：requireAuth + requirePrincipal
- **出参 200**：`{ user }`
- **简述**：解除任命。

### GET /api/principal/audit
- **鉴权**：requireAuth + requirePrincipal
- **出参 200**：`{ entries: [...] }`
- **简述**：本校审计日志。

### POST /api/principal/classes
- **鉴权**：requireAuth + requirePrincipal
- **入参 body**：`{ name, grade, homeroomUserId? }`
- **出参 200**：`{ class }`
- **错误**：400
- **简述**：校长创建班级。

### GET /api/bureau/me
- **鉴权**：requireAuth + requireBureauOfficer
- **出参 200**：`{ bureau, schools }`
- **简述**：教育局官员本辖区概览。

### GET /api/bureau/schools/:schoolId
- **鉴权**：requireAuth + requireBureauOfficer
- **出参 200**：`{ school, principals, stats }`
- **简述**：查辖区单校详情。

### POST /api/bureau/schools/:schoolId/principal
- **鉴权**：requireAuth + requireBureauOfficer
- **入参 body**：`{ userId }`
- **出参 200**：`{ user, school }`
- **简述**：教育局任命校长。

### POST /api/bureau/schools
- **鉴权**：requireAuth + requireBureauOfficer
- **入参 body**：`{ name, code?, city?, inviteCode? }`
- **出参 200**：`{ school }`
- **错误**：409 邀请码冲突
- **简述**：教育局新建校园。

---

## 15. 管理员（admin）

### GET /api/admin/summary
- **鉴权**：requireAdmin
- **出参 200**：`{ users, schools, learning, economy }`
- **简述**：后台首屏聚合数据。

### GET /api/admin/schools
- **鉴权**：requireAdmin
- **出参 200**：`{ schools, users }`
- **简述**：所有校园 + 用户管理视图。

### POST /api/admin/schools
- **鉴权**：requireAdmin
- **入参 body**：`{ name, code?, inviteCode?, city?, description?, active? }`
- **出参 201**：`{ school }`
- **错误**：400 名称非法 / 409 邀请码已存在
- **简述**：建校园。

### PATCH /api/admin/schools/:schoolId
- **鉴权**：requireAdmin
- **入参 body**：`{ name?, code?, city?, description?, inviteCode?, active? }`
- **出参 200**：`{ school }`
- **错误**：404 不存在 / 409 邀请码冲突
- **简述**：改校园字段。

### POST /api/admin/schools/:schoolId/members
- **鉴权**：requireAdmin
- **入参 body**：`{ userId }`
- **出参 200**：`{ school, user }`
- **错误**：404
- **简述**：把用户加入校园。

### DELETE /api/admin/schools/:schoolId/members/:userId
- **鉴权**：requireAdmin
- **出参 200**：`{ user }`
- **错误**：404
- **简述**：踢出校园成员。

### GET /api/admin/chat/messages
- **鉴权**：requireAdmin
- **入参 query**：`channel?`, `schoolId?`
- **出参 200**：`{ messages: [...] }`
- **简述**：聊天后台审查最近 200 条。

### DELETE /api/admin/chat/messages/:id
- **鉴权**：requireAdmin
- **出参 200**：`{ ok }`
- **错误**：404
- **简述**：隐藏违规聊天消息。

### GET /api/admin/users
- **鉴权**：requireAdmin
- **入参 query**：`q?`, `schoolId?`, `role?`, ...
- **出参 200**：`{ users, total }`
- **简述**：用户列表（分页 + 搜索）。

### GET /api/admin/users/search
- **鉴权**：requireAdmin
- **入参 query**：`q`
- **出参 200**：`{ users: [...] }`
- **简述**：模糊搜用户。

### PATCH /api/admin/users/:userId
- **鉴权**：requireAdmin
- **入参 body**：`{ schoolId?, schoolRole?, disabled? }`
- **出参 200**：`{ user }`
- **错误**：400 角色非法 / 404
- **简述**：改用户校园/角色/禁用。

### PATCH /api/admin/users/:userId/profile
- **鉴权**：requireAdmin
- **入参 body**：`{ realName?, ageGroup?, ... }`
- **出参 200**：`{ user }`
- **简述**：改用户档案。

### POST /api/admin/users/:userId/grant-coins
- **鉴权**：requireAdmin
- **入参 body**：`{ amount, reason? }`
- **出参 200**：`{ user, transaction }`
- **简述**：管理员发金币。

### POST /api/admin/users/:userId/admin-topup
- **鉴权**：requireAdmin
- **入参 body**：`{ amount, source? }`
- **出参 200**：`{ user, order }`
- **简述**：补单/手动充值。

### POST /api/admin/users/:userId/grant-items
- **鉴权**：requireAdmin
- **入参 body**：`{ itemId, count, reason? }`
- **出参 200**：`{ user, inventory }`
- **简述**：发道具。

### GET /api/admin/coin-transactions
- **鉴权**：requireAdmin
- **入参 query**：`userId?`, `kind?`
- **出参 200**：`{ transactions: [...] }`
- **简述**：金币流水审计。

### GET /api/admin/client-errors
- **鉴权**：requireAdmin
- **出参 200**：`{ errors: [...] }`
- **简述**：客户端错误最近 100 条。

### DELETE /api/admin/client-errors
- **鉴权**：requireAdmin
- **出参 200**：`{ ok: true, cleared }`
- **简述**：清空客户端错误列表，用于上线前归零监控噪声。
- **上线脚本**：`npm run client-errors:check -- --url https://pet.example.com --token <admin Bearer> --max 0 --clear`，清空后会复查为 0 条。

### GET /api/admin/question-bank/summary
- **鉴权**：requireAdmin
- **出参 200**：`{ subjects: [...] }`
- **简述**：题库各学科统计（mysql 模式下走 adminQuestionBankSummary）。

### GET /api/admin/question-bank/:subject
- **鉴权**：requireAdmin
- **出参 200**：`{ subject, items }`
- **简述**：单学科题目。

### POST /api/admin/question-bank/:subject/items
- **鉴权**：requireAdmin
- **入参 body**：`{ id, stem, options, answer, ... }`
- **出参 200**：`{ item }`
- **简述**：新增题目。

### PATCH /api/admin/question-bank/:subject/items/:id
- **鉴权**：requireAdmin
- **入参 body**：题目字段
- **出参 200**：`{ item }`
- **错误**：404
- **简述**：改题目。

### GET /api/admin/learning-path/summary
- **鉴权**：requireAdmin
- **出参 200**：`{ paths: [...] }`
- **简述**：学习路径总览。

### GET /api/admin/learning-path/:pathId
- **鉴权**：requireAdmin
- **出参 200**：完整 path 配置
- **简述**：单条路径详情。

### POST /api/admin/learning-path/:pathId/nodes
- **鉴权**：requireAdmin
- **入参 body**：`{ id, title, kind, ... }`
- **出参 200**：`{ node }`
- **简述**：新增节点。

### PATCH /api/admin/learning-path/:pathId/nodes/:nodeId
- **鉴权**：requireAdmin
- **入参 body**：节点字段
- **出参 200**：`{ node }`
- **简述**：改节点。

### POST /api/admin/learning-path/:pathId/nodes/:nodeId/move
- **鉴权**：requireAdmin
- **入参 body**：`{ direction: 'up'|'down' } | { index }`
- **出参 200**：`{ path }`
- **简述**：调节点顺序。

### POST /api/admin/creatures/reload
- **鉴权**：requireAdmin
- **出参 200**：`{ count }`
- **简述**：热加载 creatures 配置。

### PATCH /api/admin/creatures/:id
- **鉴权**：requireAdmin
- **入参 body**：creature 字段
- **出参 200**：`{ creature }`
- **错误**：404
- **简述**：改单只精灵。

### POST /api/admin/migrate-pokemon-to-creatures
- **鉴权**：requireAdmin
- **出参 200**：`{ migrated, skipped }`
- **简述**：一次性迁移老数据到 creatures。

### POST /api/admin/bureaus
- **鉴权**：requireAdmin
- **入参 body**：`{ name, region }`
- **出参 200**：`{ bureau }`
- **简述**：新建教育局。

### POST /api/admin/bureaus/:bureauId/officer
- **鉴权**：requireAdmin
- **入参 body**：`{ userId }`
- **出参 200**：`{ user, bureau }`
- **简述**：任命教育局官员。

### POST /api/admin/schools/:schoolId/principal
- **鉴权**：requireAdmin
- **入参 body**：`{ userId }`
- **出参 200**：`{ user, school }`
- **简述**：管理员任命校长。

### POST /api/admin/classes
- **鉴权**：requireAuth（内部按角色二次校验）
- **入参 body**：`{ schoolId, name, grade, homeroomUserId? }`
- **出参 200**：`{ class }`
- **简述**：创建班级（admin/principal 复用）。

### POST /api/admin/classes/:classId/teacher
- **鉴权**：requireAuth（内部按角色二次校验）
- **入参 body**：`{ userId, role? }`
- **出参 200**：`{ class, user }`
- **简述**：班级挂老师。

---

## 16. 占位 / 第三方登录

### GET /api/auth/qq
- **出参 503**：`{ error: 'coming-soon', message: 'QQ 登录将在 v1.1 接入' }`

### GET /api/auth/wechat
- **出参 503**：`{ error: 'coming-soon', message: '微信登录将在 v1.1 接入' }`

---

## 附：通用错误规范

| 状态 | 含义 |
| --- | --- |
| 400 | 入参非法 / 业务校验失败 |
| 401 | 未登录（requireAuth 触发） |
| 403 | 鉴权通过但权限不足（requireBound / requireGuardianOf / requireAdmin / requireTeacher 等） |
| 404 | 资源不存在 |
| 409 | 唯一性冲突（用户名 / 邀请码） |
| 429 | 限流（注册 / 登录 / 客户端上报） |
| 500 | 服务端异常（兜底 next(err)） |

所有错误响应统一形如：`{ error: string, code?: string }`。
