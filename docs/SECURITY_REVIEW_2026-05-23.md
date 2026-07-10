# 校园宠物 v1.0 安全 Review（2026-05-23）

> Reviewer: 陆衡（Tech Lead）+ 韩明（Backend）
> 性质: 上线前只读 review，**不直接改代码**，找漏洞写报告
> 评分依据: OWASP Top 10 2021 + 业务上下文（K-12 教育产品 / 实名手机号 / 监护人 / 金币准货币）
> 复测 commit: 当前 HEAD（v1.0 候选）
> 配套已有审计: `docs/AUDIT_TECH_LEAD_2026-05-23.md`、`docs/AUDIT_FRONTEND_2026-05-23.md`（功能/代码质量视角，不重复）

---

## 总体评分：7.5 / 10

**安全基本盘稳**：
- 全局 `csrfProtect`（line 728）+ `httpOnly` / `sameSite: 'strict'` / 生产 `secure` cookie（line 642）
- 密码用 bcrypt（cost=10，line 983 / 1005），登录失败用统一文案 "账号或密码错误"（防枚举）
- 启动校验 `SESSION_SECRET`，默认占位符直接 `process.exit(1)`（line 638-641）
- 全局 5 项安全 header（X-Frame-Options DENY / X-Content-Type-Options / Referrer-Policy / Permissions-Policy / CSP）+ 生产 HSTS（line 605-630）
- 错误处理只把 stack 写 console，不返前端（line 2650-2658）
- MySQL 路径全部 `?` placeholder（含 `IN (...)` 动态拼接的也是 `?,?,?`，line 137 / 299 / 326 等）
- 注册手机号正则 + 密码 ≥ 6 + 重名兜底 + bcrypt 防 timing 攻击；登录限流 5 次/15 分钟+ 锁 30 分钟（line 681-708）

**主要扣分**：1 个高危（自助升级教师）+ 几个中危的 enumeration / stored XSS 入口。无 fundamentally broken，但**高危 1 必须上线前修**。

---

## 发现清单

### 🚨 高危

#### H-1 `/api/me/bind` 允许任意用户自助升级为教师，读取整校学生数据
**位置**: `server/index.mjs:2203-2233`（具体行 2227）

**现象**:
```js
if (school) { user.schoolId = school.id; user.schoolRole ||= position === 'teacher' ? 'teacher' : 'member'; }
```
`requireBound` 路径上没有任何 "是否真的是老师" 的校验。新注册用户 / 老用户首次绑定时，只要：
1. body `position = 'teacher'`（前端枚举允许，line 316）
2. body 提供有效校园 `inviteCode` 或 `schoolId`（公共邀请码任意学生都能拿到）
3. 当前 `schoolRole` 仍是 falsy（新用户默认 null）

就直接落库 `schoolRole='teacher'`。

**攻击场景**:
- A 同学拿到 B 学校的邀请码（家长群、同学转发、招生页）
- 注册账号 → 调 `POST /api/me/bind { position:'teacher', inviteCode:'...' }`
- 立即拥有 `GET /api/teacher/me`、`/api/teacher/students`、`/api/teacher/students/:userId/progress`（routes-teacher.mjs:115）
- **读取整校学生姓名、年级、错题、最近活跃时间、薄弱科目**
- K-12 教育产品 + 实名手机号场景下，等同于一次学生隐私大泄漏

**为什么 v1.5 没暴**: requireTeacher 中间件刚加；之前没有教师 dashboard，schoolRole 形同虚设。v1.0 上线第一天就会被复现。

**修复建议**（**不要现在改**，等本报告评审通过）：
- 短期：`/api/me/bind` 里 `position==='teacher'` 时强制 `user.schoolRole = 'member'`；教师身份必须由校园校长 / admin 走 `POST /api/admin/schools/:schoolId/principal` 或 `POST /api/admin/classes/:classId/teacher` 单独授权
- 中期：把 `schoolRole` 从用户自助接口中彻底剥离，所有 role 变更走 admin/principal 路径并落 audit
- 验证：补一条测试 `bind position=teacher → schoolRole !== 'teacher'`

---

### ⚠️ 中危

#### M-1 监护人绑定 / 用户搜索可被滥用做枚举（手机号 / 昵称）
**位置**:
- `server/index.mjs:2240-2261`（`/api/guardian/bind-dependent` 按 dependentPhone 精确查 + 不同错误码可区分 "未找到" / "已被绑定" / "年龄不符"）
- `server/index.mjs:1021-1027`（`/api/users/search` 模糊匹配 username）

**现象**:
1. guardian-bind 给三种区分回复（404 未找到 / 409 已绑定 / 400 年龄不符），可让攻击者拿手机号字典批量探测哪些手机号注册过、是否未成年
2. `/api/users/search` 没有专项限流，可分页爆破整库 username

**攻击场景**: 黑产撞库 / 标签 K-12 用户做后续社工。

**修复建议**:
- guardian-bind 改成统一 404 文案（不区分 "已绑定" 和 "未找到"）；加和 register 等量级的 IP 限流（每小时 < 10 次）
- `/api/users/search` 加 `requireAuth` 上的限流（每分钟 ≤ 30 次）；考虑只在加好友页面接受 ≥ 3 字符
- 写入 audit `guardian-bind-fail` + alarm 监控

---

#### M-2 PATCH `/api/admin/creatures/:id` 接受任意 HTML 字符串入字段，前端 innerHTML 渲染（stored XSS）
**位置**:
- `server/index.mjs:2072-2083`（admin 改 `displayName` / `description` / `name`，仅 `.slice(0, N)` 截断）
- `public/app.js:897 / 904 / 549-551`（`pokemonDetailHtml` 把 `displayName` / `description` 走 escapeHtml，**但 `name` 直接 escapeAttr 进 src/alt 是 OK 的**；问题主要是新版图鉴 `creature.description` 走多处模板字符串）

**现象**: admin 是受信角色，但 v1.0 后台无 2FA + 默认管理员名宽松 + audit 不阻断；admin 被钓鱼 / 内鬼 / token 泄漏即可种 stored XSS payload，所有打开图鉴的儿童都被打。

**攻击场景**: admin 把 creature.description 设成包含 `<img src=x onerror=fetch('/api/admin/users/1/grant-coins',{method:'POST',headers:{'x-csrf-token':...}})>` —— 但本仓库前端基本都 escapeHtml 了 description（line 897 已 escape），主要剩 server 端这条 "不校验内容" 的入口。

**修复建议**:
- 服务端在 PATCH /api/admin/creatures 落库前 strip HTML（white-list 中文/英文/数字/常见标点）
- 前端再加一层 dompurify 或保持当前 escapeHtml 路径，禁止任何场景 innerHTML 直拼 `creature.description`（grep 复检）

---

#### M-3 CSP `script-src 'unsafe-inline'` 让 CSP 形同虚设
**位置**: `server/index.mjs:617-619`

**现象**:
```js
"script-src 'self' 'unsafe-inline'"
```
代码里**自己留了 TODO**（line 615-616 + line 600-602）：因为 line 181 `<button onclick="location.reload()">` 还在，必须 `unsafe-inline`。

**攻击场景**: 一旦上面任何 stored XSS 漏过 escapeHtml（v1.0 已知 line 614 home 卡片中有 `${path.grade}`、`n.recommendedDifficulty`、`n.reward.exp` 等未 escape 的数字字段，虽然非 user-controlled，但若学习路径后台 CRUD 被绕过即变 sink），CSP 应该挡一手；现在 'unsafe-inline' 直接放行。

**修复建议**:
- v1.0 上线接受；v1.1 必须**移除 inline onclick**（仅 `public/app.js:181` 一处）→ 去掉 'unsafe-inline'
- 同时去掉 `style-src 'unsafe-inline'` 要看是否还有 inline `style=...`，初步看 home 卡片大量 `style="width:${pct}%"`，那条短期保留无所谓

---

#### M-4 客户端错误上报接口未鉴权，可注入审计噪声 / 误导后台
**位置**: `server/index.mjs:1599-1620`

**现象**: `/api/client-errors` 故意 **不要求登录**（理由：未登录页面也可能抛错）+ 限流 20 条/分钟/IP。攻击者：
- 用代理池每 IP 19 条，分钟级灌入 stack 信息伪造
- 后台 `/api/admin/client-errors` 渲染时已 escapeHtml，**不引发 XSS**
- 但可塞满最近 100/200 条，掩盖真实告警（log poisoning）

**修复建议**:
- 限流加严：未登录 IP 每分钟 ≤ 3 条；登录态用 userId 替代 IP 做限流 key
- 后台展示加 "上报来源 = anon/uid"，匿名上报独立 tab，不污染主告警

---

### ℹ️ 低危

#### L-1 username 允许中文/下划线，部分模板字符串未 escapeHtml（虽然现在覆盖率 ≈ 95%）
**位置**: `public/app.js:182`（compactAchievementBadgesHtml 内 `${a.unlocked ? '已解锁' : ...}`）+ 多处 `${path.grade}` / `${n.recommendedDifficulty}` / `${n.reward.exp}` 数字字段（line 1738 / 1743）

**现象**: 当前数字字段都来自服务端 learning-paths/*.json 配置，非 user input；理论无 XSS。但 defensive coding 缺失。

**修复建议**: v1.1 把所有 innerHTML 模板字符串里所有 `${...}` 强制走 escapeHtml/escapeAttr（lint 规则 / 测试覆盖）。

---

#### L-2 register 默认昵称暴露手机号末 4 位 + 用户列表对登录用户半开放
**位置**: `server/index.mjs:966`、`/api/users/search`

**现象**: 默认昵称 `用户_xxxx`（手机号后 4 位）。注册后未改昵称的用户被搜出来等于暴露半截手机号。

**修复建议**: 默认昵称改为随机字母（如 `User-9c3a`）；老数据 v1.1 引导用户改昵称。

---

#### L-3 `/admin` 静态资源无 auth gate（API 层做了 admin 校验，但 admin.html / admin.js 任意人可访问）
**位置**: `server/index.mjs:766`

**现象**: `app.get('/admin', (req, res) => res.sendFile(...))` 不做登录检查。普通用户能拿到 admin.html / admin.js 源码，了解后台结构 + API 名单。

**修复建议**: 加 `requireAdmin` 中间件 redirect 到 /；或保持现状（侦察价值有限，API 层已防）。

---

#### L-4 `/api/health` 暴露 `memoryUsageMB` / `uptime`
**位置**: `server/index.mjs:772-782`

**现象**: 公开 endpoint 返回内存使用、版本号、store 类型。版本号 + store 类型可帮助攻击者快速选择 exploit。

**修复建议**: 生产环境屏蔽 `memoryUsageMB` / `version`，只回 `{ status: 'ok', timestamp }`。或把详细字段挪到 `requireAdmin` 的 `/api/admin/health`。

---

#### L-5 `/api/me/bind` `position` 校验后 `gradeLevel` 校验缺乏交叉一致性
**位置**: `server/index.mjs:2209-2215`

**现象**: 一个 50 岁用户可以 `position='student' + gradeLevel='g1'`，反之老师可以选 `g6`。不影响安全（仅资料展示），但可能被滥用绕过监护人时长 / 教师 dashboard 的过滤。

**修复建议**: v1.1 加交叉校验（teacher 必须 gradeLevel 在小初高范围内 / parent 必须成年）。

---

## 上线前必修（H + 高优 M）

| ID | 内容 | 估时 | 负责人 |
|----|------|------|--------|
| H-1 | `/api/me/bind` 砍掉自助 teacher 升级 | 2h（含测试）| 韩明 |
| M-1 | guardian-bind 错误码统一 + 加限流 | 1.5h | 韩明 |
| M-4 | client-errors 限流加严 + 匿名/登录态分桶 | 1h | 韩明 |

**最低门槛**：仅 H-1 必须上线前合入；M-1 / M-4 推荐合入，可接受灰度后 24h 内补。

---

## 上线后监控

1. **教师 dashboard 异常访问告警**: `/api/teacher/*` 路径 + 同一 IP 1 小时内 ≥ 3 个不同 schoolId 的访问 → 报警（侦测 H-1 残留风险）
2. **guardian-bind 失败聚合**: 每 5 分钟同一 IP 失败 ≥ 5 次 → 钉钉告警（侦测 M-1 枚举）
3. **client-errors 来源画像**: 后台增加 "匿名上报 vs 登录上报" 占比，匿名占比 > 70% 时报警
4. **admin 操作 audit 完整性**: 每日 0 点跑 cron 对账 `audit_events.event_type='admin-*'` 数 + 实际 grant-coins 总额，对不上报警
5. **CSP violation report**: v1.1 部署 `Content-Security-Policy-Report-Only` 收集潜在 inline script 注入尝试

---

## 复测建议

- v1.0 上线第 7 天 + 第 30 天各跑一次 review
- 引入自动化：`npm run security:check` 跑 grep regex 套件（escapeHtml 覆盖率 / requireAuth 覆盖率 / 字符串拼接 SQL）
- v1.1 跑专业渗透（外包 / 内部红队），重点：会话固定、JWT 替换 cookie 时的 CSRF 迁移、文件上传（v1.1 头像上传开放）

---

**Sign-off**:
- 陆衡（Tech Lead）: 接受 v1.0 上线，前提是 **H-1 必须合入并 e2e 验证通过**
- 韩明（Backend）: 同意。M-1 / M-4 我今晚顺手补，不阻塞上线
- 待 NG 决策: H-1 修复范围（是否同时迁移老 schoolRole=teacher 用户做 re-verify）
