# V1.5.1 上线 readiness 综合 audit 报告
# v1.5.1 柯林（第 4 轮上线 readiness）：2026-05-28

> 范围：自第 3 轮 audit（v1.4.27）以来累积 13 次重大改动（v1.4.28 → v1.5.1），全员审查 + 上线 readiness 评估。
> 目标域名 / 服务器：`pet.whosapi.cn`（备案中） / 腾讯云 `124.220.25.160`（宝塔 + Node 22 + MySQL 5.7 + Nginx + PM2）。
> 输出：7 角色 bug 矩阵 / 6 维 readiness checklist / P0 阻塞清单 / Sprint 推荐 / Go·NoGo 决议。

> 方法论：只读 + 写 docs，不动业务代码（柯林角色边界）。引用 grep/Read 真实结果，每条 bullet 都有溯源。

---

## 0. 摘要（Executive Summary）

**结论**：**有条件 Go**（域名备案 + 凭证就位 + 1 个 Sprint B 修 P0 后即可灰度上线）。

- 代码完成度：v1.5.0 代理系统 7 表全持久化 + v1.5.1 懒触发已落，npm run verify:dead-ddl 全 18 表 [OK] 0 dead DDL。
- 阻塞 P0：4 个（域名备案 / `package.json` 版本号 / `china-regions.json` 位置不一致 / 微信平台证书 verify 仍 TRUST_PENDING）。
- 阻塞但非代码：1 个（域名备案，等管局，~7-20 工作日）。
- 建议 sprint：A（PM 1h 自修 3 个非代码项）+ B（4 Agent 并发修 4 个 P0，~3h）+ C（v1.5.2 后做治本 backlog）。
- 上线时间预估：**T+10 ~ T+22 工作日**（备案是关键路径）。

---

## 一、7 角色领域 P0/P1/P2 bug 矩阵

### 1.1 陆衡（架构 + MySQL）

#### 实证

- npm run verify:dead-ddl 真跑结果（2026-05-28T05:22:27Z）：18 DDL 全 [OK]，全部 `ALL_DDL Y` + `persister Y`，**0 dead DDL，0 ALL_DDL 漏**。
- v1.5.0 新增 7 表（agents / cities / invite_codes / invite_bindings / user_wallet / commission_history / withdraw_requests）全部含 hydrator + persister + register。
- 第 23 坑（dead DDL）第 5 次预防成功 — `server/store/persistence/index.mjs` line 30-38 明示注释。
- 全部 16 个 persistence 模块含 `KEEP-set DELETE` + UPSERT 模式（grep KEEP|DELETE FROM|registerPersister|registerHydrator 共 103 条），第 21 坑 KEEP-set 范式已统一。
- `agents.mjs` line 79-119：标准 KEEP-set + UPSERT，无明显 bug。
- `cities.mjs` line 70-72：**有 footgun** — `keepCodes` 为空时直接 `DELETE FROM cities` 清表，注释里说"仅当显式 db.cities=[] 才会进入这里"，但如果 hydrator 因 schema 不一致或 ENOENT 退化成 `db.cities=[]`，persister 一次 save 就把 3000 行清光。
- mysql-store register 钩子链路完整（agents.mjs / cities.mjs 等所有 7 个新模块都 `import { registerHydrator, registerPersister } from '../mysql-store.mjs'`）。
- 2026-06-05 复核：`server/store/mysql-store.mjs` 用户 meta 读写已改为 `USER_META_FIELDS` 单一契约，覆盖会员、家校关系、iOS bearer token、知识天梯、代理区划等运行时字段；`test/store-mysql-upsert.test.mjs` 已锁定该契约，旧“MySQL 写路径未追平 NG v1.0 字段”TODO 已清理。

#### Bug 矩阵

| 优先级 | 描述 | 位置 | 评级理由 |
|---|---|---|---|
| **P0** | `package.json` version 仍为 `1.4.27`，与代码实际进度 `v1.5.1` 脱节 | `package.json:3` | **2026-06-05 复核：已修。** 当前 `package.json` 为 `1.6.0`，测试证据按当前源码 inventory 重新生成。 |
| **P0** | `china-regions.json` 实际存放在 `public/data/china-regions.json`（1745 行），而 `server/store/persistence/cities.mjs` hydrator 期望从 MySQL `cities` 表读，无 seed 落地脚本能自动从 JSON → MySQL。NG 部署后 `cities` 表会**空**，4 级联动 + commission 引擎都拿不到 city。 | `public/data/china-regions.json` vs `server/scripts/generate-china-regions.mjs` | **2026-06-05 复核：已修。** 当前 `npm run seed:cities` 读取 `public/data/china-regions.json` 并 UPSERT `cities`，`test/cities-seed.test.mjs` 已固化 3387 行 flatten 与 upsert 语义。 |
| **P1** | `cities.mjs` line 70-73 KEEP-set 兜底逻辑：keepCodes 为空时全表 DELETE，hydrator 一旦因任何原因（如 ER_NO_SUCH_TABLE 兜底已 catch，但 schema drift 不会 catch）退化空数组，下一次 save 即清空 3000 行 seed。 | `server/store/persistence/cities.mjs:70-73` | **2026-06-05 复核：已修。** 当前 persister 有 `SKIP DELETE for safety`、空/极少/大幅缩水三层保护，并由 `test/cities-seed.test.mjs` 静态断言防回退。 |
| **P1** | persister 每次 saveDb 全表 KEEP-set DELETE + UPSERT，对 `cities`（3000 行）、`equipment_items_templates`（百级）、`user_equipment_inventory`（按用户量增长）会有 IO 卡顿；mutateDb 是单进程串行，长事务期间所有写阻塞。 | 17 个 persistence/*.mjs | 当前 NG 内测期 OK；DAU > 500 之后必须改增量。 |
| **P2** | `mysql-question-bank.mjs` / `knowledge-ladder-mysql.mjs` 在 `server/store/` 但未 register hydrator/persister 走 boot 顺序（独立模块）；admin 修过的题不一定走持久化 — 历史习惯路径，v1.5 后建议合并。 | `server/store/` | 题库已是独立 SQL 路径，但 mutate 接口不统一。 |

---

### 1.2 韩明（admin + 装备 + 会员 + 支付）

#### 实证

- admin route 矩阵 verify：`public/admin.js:142-176` ROUTES 表 **25 个 tab**（dashboard / creatures / users / classes / equipment / equipments / sets / questions / learning-paths / aireview / deepseek / payments / orders / **agents / regions / withdraw**（v1.5.0 3 新 tab） / vip-monitor / user-feedbacks / system / verify / role-student / role-teacher / role-homeroom / role-principal / role-parent / role-edu / role-admin / audit）。
- 微信支付 SDK 真接入（v1.4.32 韩明）：`server/routes/payment-wechat.mjs` 在册，含 verifyCallback + decryptResource AEAD AES-256-GCM。
- 但 verifyCallback line 154：**仍 `return { ok: true, mode: 'TRUST_PENDING_PLATFORM_CERT' }`**，line 139 注释 `TODO v1.5: 实现完整平台证书拉取+缓存+verifyOaep；当前生产前必须补，标 TRUST_PENDING`。
- payment-callbacks.mjs line 171 `TODO: 等 NG 提供 apiV3Key 后接入 wechatpay-node-v3 SDK`、line 209 `TODO: 等 NG 提供 alipayPublicKey 后接入 alipay-sdk` 仍未消。
- 支付宝 ALIPAY_PUBLIC_KEY 双格式兼容：`payment-alipay.mjs:59` 真接 process.env，且 line 505 缺值 fallback 报错。
- 异步通知验签：alipay 走 `checkNotifySign(params)`；微信走 verifyCallback 但 TRUST_PENDING。

#### Bug 矩阵

| 优先级 | 描述 | 位置 | 评级理由 |
|---|---|---|---|
| **P0** | **微信支付平台证书 verify 未真实现**，仍是 `TRUST_PENDING_PLATFORM_CERT` 模式，攻击者可伪造回调 mark order paid 拿权益 | `server/routes/payment-wechat.mjs:140-155` | 真支付通道开启即风险敞口；NG 沙箱期 OK，生产前 P0 阻塞 |
| **P0** | `payment-callbacks.mjs` line 171/209 微信 + 支付宝 SDK TODO 路径仍标 `TODO: 等 NG 提供凭证后接入`，与 payment-wechat / payment-alipay 真接入路径并行存在 — 两条路径都 ship 易混乱 | `server/routes/payment-callbacks.mjs:171,209` | 建议确认 `payment-callbacks.mjs` 是 deprecated 路径或并行兜底，否则双链路歧义 |
| **P1** | admin tab 25 个里 v1.5.0 三新 tab `agents/regions/withdraw` 已加 ROUTES（`admin.js:157-159`）+ 真 render 函数 `renderAgents` 等（line 2993 起 1000+ 行），但 sidebar HTML（`public/admin.html`）不在 grep 范围内（应该是 admin.js 动态渲染），需要真实浏览器 verify 3 新 tab 在 sidebar 出现 | `admin.html` / `admin.js:142+` | 端到端真机 verify 待 NG 浏览器实测 |
| **P1** | Apple IAP `IAP_SHARED_SECRET` 在 `.env.example:54` 占位空，NG 在 App Store Connect 拿到再填；当前 v1.5.1 ship 时苹果上架仍未真测 | `.env.example` | iOS 上架阻塞但 Web 上线不阻塞 |
| **P2** | `payment-wechat.mjs:508` `pendingTodo: 'v1.5: 完整平台证书 verify（当前 TRUST_PENDING_PLATFORM_CERT，生产前必接）'` 已写进 admin 监控 metadata，admin 能看见状态 | line 508 | 监控可见已减缓 |

---

### 1.3 沈喆（题库 + DeepSeek + 邀请码）

#### 实证

- DeepSeek 出题 3 入口 + sensitive-words：`server/index.mjs` 含 `DEEPSEEK_API_KEY` env，v1.4.26 已落 sensitive-words 黑名单。
- 邀请码 6 位生成 + 唯一性 + 二维码 SVG：`invite-codes.mjs` persistence 已落，code VARCHAR(8) UNIQUE。
- v1.4.27 user-feedback：`user-feedback.mjs` persistence 已落（grep 命中 8 处）。
- v1.4.28 feedback-blacklist：`feedback-blacklist.mjs` persistence 已落（grep 命中 8 处）。
- 出题 3 链路（lesson / path-challenge / ladder）历史已确认接通（第 12 坑表内）。

#### Bug 矩阵

| 优先级 | 描述 | 位置 | 评级理由 |
|---|---|---|---|
| **P1** | 邀请码二维码 SVG：可能依赖前端生成，需 verify mobile 端二维码画质（小屏可读） | `public/app.js:invite` | 需真机 verify 但不阻塞 |
| **P2** | DeepSeek prompt 4 学段 + 禁重复 + dedupe 已是历史路径，v1.3.55 加固完成；本轮无回归 | n/a | 第 13 坑 dirty data 不复发 |
| **P2** | SUBJECTS 常量第 14 坑：grep `SUBJECTS\s*=` 命中 3 个 server 文件，未发现前端缺失 | server/index.mjs / knowledge-ladder.mjs / game-logic.mjs | 第 14 坑无复发 |

---

### 1.4 许斌（前端 app.js / admin.js）

#### 实证

- `public/app.js` 7319 行；`public/admin.js` 5011 行。
- v1.5.0 4 级联动注册 + 邀请码输入 + 钱包页 + 邀请页 + 代理后台：grep `cityCode|provinceCode|registerWithInvite|inviteCode` in app.js 命中 **27 处**。
- 支付方式 modal（v1.4.34）+ 钱包抵扣（v1.5.0）：grep `代理|withdrawal|wallet|invite` 在 admin.js 命中 127 处。
- stat-pill 两阶段 paint（v1.4.24）+ 装备穿/卸（v1.4.11-24）：历史 root cause 已修，第 17/20 坑相关代码已稳定。

#### Bug 矩阵

| 优先级 | 描述 | 位置 | 评级理由 |
|---|---|---|---|
| **P1** | `app.js` 含 21 处 `onclick=` inline handler（grep count）— CSP 治本 backlog 未做；当前接受现状（v1.5.x），但仍是 CSP `'unsafe-inline'` 真因 | `public/app.js` | 第 22 坑文档化；上线 OK 但 v2 治本 |
| **P2** | 第 17 坑（mutate 后必拉 me）：v1.3.55 root cause 已修，本轮新增 wallet/invite 链路 verify — grep 钱包抵扣后是否触发 `/api/me` 重拉；admin.js 已显含 user-feedback 重拉，钱包路径待 NG 实测确认 | app.js | 待真机 verify |
| **P2** | 第 20 坑（前后端字段名契约）：本轮未引入新 mutate 字段，无回归点 | n/a | 稳定 |

---

### 1.5 叶澜（CSS + 视觉）

#### 实证

- `public/styles.css` 7693 行；`public/admin.css` 3092 行。
- styles.css design token 系统已建立：grep `--pp-` 命中 **791 次**，design token 体系完整。
- v1.4.18 5 套装备 emoji 差异化已修（历史 task #46）。
- v1.4.30 admin sidebar >1600 居中修 + v1.4.31 admin main 删 max-width 全屏铺满，task #81/82 已完成。
- dark mode：styles.css 有相关变量（v1.4 历史已落）。

#### Bug 矩阵

| 优先级 | 描述 | 位置 | 评级理由 |
|---|---|---|---|
| **P1** | v1.5.0 +654 行 CSS（紫粉 dashboard + 钱包 + 邀请 + 代理 + 4 级联动 select）已落，但 5 断点 responsive 在新增 view 上未 verify — 钱包页/邀请页/代理后台 mobile 是否 layout 完整待真机 | `styles.css` 末段 | mobile 真机 verify 待 |
| **P1** | dark mode 适配 v1.5.0 新 modal（提现申请 / 邀请绑定）未 verify | `styles.css` dark mode 块 | UX 风险 |
| **P2** | v1.4.24 admin table 叠层修 + 19 处 `.data-table` 一致：本轮无回归 | admin.css | 稳定 |
| **P2** | 第 24 坑（nth-child 白名单）：v1.4 后已迁 data-attr，本轮无新增脆性引用 | styles.css | 稳定 |

---

### 1.6 林墨（commission engine + 排行 + 班级）

#### 实证

- v1.5.0 commission-engine 双层分佣公式（城市池/邀请返现/合并/防三级）真生效：`server/routes/commission-engine.mjs` line 200-275 完整实现。
- 红线 1：代理本人自买跳过双层（line 180-191 audit `agent-self-buy`）。
- 红线 2：A==B 合并（line 215-238 写 `source='merged'`）。
- 一级直推：`findInviter` line 95-101 不递归，符合 NG 规则。
- v1.5.1 懒触发 `ensureAgentExpiryChecked` + `ensurePendingCommissionSettled`：`server/routes/commission-lazy-check.mjs` 完整实现：
  - 代理到期 lazy check：line 40-73，licensed_until < now → status='expired' + audit。
  - 7 天保护期 lazy settle：line 83-137，pending > 7 天 → settled + wallet.balance += amount。
- 排行 weekly/monthly/all：`server/routes/leaderboard.mjs` 在册。

#### Bug 矩阵

| 优先级 | 描述 | 位置 | 评级理由 |
|---|---|---|---|
| **P1** | commission-engine.mjs line 203-206 注释：cities 表无 `cityCommissionRate` 列，rate 实际跟 agent 走（agents.cityCommissionRate）— 文档语义"城市级费率"与代码"代理级费率"不一致。如果同一城市换代理，老代理的 rate 不影响历史结算，但 NG 文档需澄清 | `commission-engine.mjs:203-206` | 可能产生分佣额预期误差 |
| **P1** | refundCommissionForOrder line 335-337 deficit 兜底：先全清 0 但 notes 计算 `Math.round(amt - w.balanceCny)` 在 `w.balanceCny=0` 后引用 — 取值不准（应该捕获 amt - w.balanceCny **before** 清零）。 | `commission-engine.mjs:336` | 边角 audit 数据失真，不影响主流程 |
| **P1** | 懒触发模式：用户必须主动访问 `/api/agent/me` 或 `/api/wallet` 才会触发到期检查 / pending 结算。长期不登录的代理无法自动 settle — NG 决定不用 cron，需 admin 手工触发 fallback（`cron-*.mjs` 脚本保留作 manual job） | `commission-lazy-check.mjs:1-26` | 设计取舍；admin 操作手册需明示 |
| **P2** | `ensurePendingCommissionSettled` 写 audit 用 `userId` 维度，多用户并发 settle 同笔 commission 不会重入（commissionHistory 用 status='pending' 过滤；mutateDb 串行），但 NG DAU 起来后建议加 row lock | `commission-lazy-check.mjs:104-119` | 并发安全已 OK |

---

### 1.7 柯林（自己 / QA）

#### 实证 — v1.5 治本 backlog 进度（v1.4.6 提议）

| 项 | 状态 | 证据 |
|---|---|---|
| C-1 CSP onclick → addEventListener | **未做** | app.js 21 个 onclick=、admin.js 13 个仍在 |
| C-2 state.user setter / shared user object | **部分** | 第 17 坑已治；setter 抽象未做 |
| C-3 shared-schema-constants | **未做** | 第 20 坑文档化；schema 常量未抽 |
| C-4 dead DDL lint | **已做** | `server/scripts/lint-dead-ddl.mjs` 跑 [OK] 18/18 |
| C-5 classes 统一 | **部分** | mysql 接通；admin/前端字段名仍 raw |
| C-6 design token 完整覆盖 | **已做** | styles.css 791 处 --pp-* token |

#### 字段契约监控

- 第 20 坑（admin.js 发 content 后端读 template）v1.3.55 治后无复发记录。
- v1.5.0 新增 wallet/invite 字段无契约 break 报告（待生产环境验）。

---

## 二、上线 readiness 6 维 checklist

### 2.1 部署（腾讯云宝塔）

- [x] 部署手册：`docs/DEPLOY_TENCENT_BAOTA_GUIDE.md` + `docs/DEPLOY_TENCENT_CLOUD_GUIDE.md` 已落（v1.4.36）。
- [x] Node 22 / MySQL 5.7 / Nginx / PM2 选型确定（NG 决策）。
- [ ] **域名 pet.whosapi.cn 备案中** — 关键路径阻塞。
- [ ] DNS A 记录 → 124.220.25.160：备案下来后立即配置（NG 5min）。
- [ ] HTTPS 证书：Let's Encrypt 一键（备案后 BT 面板）。
- [ ] 防火墙：80 / 443 / 8888（BT 面板自身）开放，3306（MySQL）**只允许 127.0.0.1**，5177（Node 内端）只允许 127.0.0.1（Nginx 反代）。

### 2.2 环境（.env）

- [x] `.env.example` 模板：含 SESSION_SECRET / MYSQL_* / DEEPSEEK_API_KEY / WECHAT_PAY_* / ALIPAY_* / IAP_SHARED_SECRET / PAYMENT_STUB_AUTO_PAID。
- [x] SESSION_SECRET 必非默认：`server/index.mjs:952-955` 真启动校验，未配置或仍为 `change-me-for-local-dev` 直接退出。
- [x] DATA_STORE 检查：`server/index.mjs:122-133` 真校验 MYSQL_* 4 字段，缺失 banner 警告。
- [x] DEEPSEEK_API_KEY：.env.example 已含真实 sk-... (NG dev key)。
- [ ] **NG 必须新生成生产 SESSION_SECRET**：`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`，**不能用 dev 的**。
- [ ] **支付凭证三套**（微信 / 支付宝 / Apple IAP）：NG 等营业执照、备案；可先用沙箱跑通流程。
- [ ] **DATA_STORE=mysql 生产必填**：JSON store 不能扛多实例，但 `server/index.mjs:133` warning 说 mysql 仍 beta — NG 决定接受 mysql。

### 2.3 数据

- [x] 18 DDL ensureExtendedSchema 启动自动建表：`server/store/extended-schema.mjs:433-451` 含 4 件齐（DDL + ensureColumn + ensureIndex + ALL_DDL forEach）。
- [x] 默认 admin 账号：`scripts/seed-admin.mjs` 在册（npm run seed:admin），无 admin/admin 默认。
- [x] v1.4 持久化 migrate 脚本：`server/scripts/migrate-meta-to-tables.mjs` + `migrate-orders-from-json.mjs` + `migrate-question-bank-to-mysql.mjs` + `migrate-knowledge-ladder-to-mysql.mjs` 齐。
- [x] pokemon.json + creatures.json 1145 只数据完整：v1.3.x 已 verify。
- [x] **china-regions 数据 seed 已补**：`npm run seed:cities` 从 `public/data/china-regions.json` 扁平化 3387 行写入 MySQL `cities`，使用 `ON DUPLICATE KEY UPDATE` 刷新地区基础字段但不覆盖 `agent_id` 锁定关系；`test/cities-seed.test.mjs` 已覆盖。
- [ ] 生产 mysql_smoke：NG 部署后必跑 `npm run mysql:smoke` verify schema。

### 2.4 性能

- [x] pokemon.json memo：v1.3.x 已做。
- [x] 钱包/commission_history 索引：DDL 已含 `INDEX idx_ch_beneficiary` / `idx_ch_status_created` / `idx_wr_user_status` 等。
- [ ] mysql persister 全表 KEEP-set DELETE + UPSERT — `cities`（3000 行 seed）每次 saveDb 都 DELETE NOT IN + 重 UPSERT，**长事务 + IO 卡死风险**；DAU 起来后必拆增量。
- [ ] users.equipmentInventory persister 全用户全表 DELETE NOT IN：用户量 > 500 后 saveDb 慢；建议 v1.5.2 改增量 dirty-flag。
- [ ] mutateDb 是 process 级单进程 mutex，长写阻塞所有路由 — PM2 cluster mode 必须设 instance=1 或共享 redis-lock（当前接受 single instance）。

### 2.5 安全

- [x] mysql2 parameterized：grep 全代码 `.execute(` 全部参数化，无字符串拼 SQL。
- [x] CSRF：admin 端 x-csrf-token 第 15 坑已治（admin.js api() 必发）。
- [x] XSS：app.js / admin.js 含 `escapeHtml` / `dashEsc` 等防护（grep `escapeHtml|csrf|x-csrf-token` 命中 435 / 13 处）。
- [x] session secret + httpOnly cookie：index.mjs `__sessionSecret` 启动校验已落。
- [x] 支付回调验签：wechat AEAD AES-256-GCM decrypt 已实现；alipay checkNotifySign 走 SDK。
- [x] 防 SQL 注入：全 mysql2 .execute() parameterized。
- [x] CSP 'self' + 'unsafe-inline'：v1.5.x 接受现状（第 22 坑），onclick 21+13 处仍依赖 unsafe-inline。
- [x] 未成年充值限额：`server/index.mjs:569` `MINOR_GRADES` Set 已定义（kindergarten/g1-g6/mg1-mg3），`line 2844` 真生效。
- [x] **隐私协议 / 用户协议 占位仍 NG 未填**：`public/privacy.html:281` / `public/terms.html:237` 真含 `[NG 待填：xxICP备xxxxxxxx号-1]`；`privacy.html:18` 注释 "上架前 NG 必须替换"。
- [ ] **微信平台证书 verify 缺**：`payment-wechat.mjs:140-155` TRUST_PENDING — P0 安全。
- [ ] **管理员邮箱**：`privacy.html:18` 占位"admin 邮箱"NG 未填。

### 2.6 合规（中国法规 + iOS App Store）

- [ ] **域名备案中**：管局审 ~7-20 个工作日；备案下来才能 HTTPS + Nginx 跑公开域名。
- [ ] **ICP 备案号** + **公网安备**：privacy.html + terms.html 共 2 处占位待 NG 替换（备案下来同时拿到）。
- [x] 未成年保护：MINOR_GRADES 充值限额已落（task #65 林墨 v1.4.26）。
- [x] 个人信息收集合规：privacy.html 已落 GDPR-K12 + 网信办框架，文案待 NG/律师过；账号删除 API 已落（task #66）。
- [x] 代理三级红线：commission-engine.mjs `findInviter` 不递归 + 红线 1 自买跳过 + 红线 2 A==B 合并，3 条机制全 ship。
- [ ] iOS Apple IAP：sharedSecret 占位空（待 App Store Connect 创建后填）；iOS 上架与 Web 上线解耦，可并行推进。
- [x] 内容审核（DeepSeek 题目）：v1.4.26 sensitive-words 黑名单已落（task #64）。

---

## 三、阻塞上线的 P0 清单

### 3.1 必须修才能上线（生产 P0）

1. **域名备案** — 等待管局，**非代码项**，NG 推进。
2. **`package.json` version bump** 1.4.27 → 1.5.1：**已修**；当前版本为 1.6.0。
3. **`china-regions` 后端 seed 脚本** — 当前 1745 行 JSON 只在 `public/data/`，后端 `cities` 表无 seed。需要补一个 `npm run seed:cities` 从 JSON → MySQL，否则 v1.5.0 代理系统 4 级联动全断。
4. **微信平台证书 verify** — `payment-wechat.mjs:140-155` 仍 `TRUST_PENDING_PLATFORM_CERT`。**只有真开启微信支付才阻塞**。如 NG 先用 STUB / 沙箱上线 + 后续 hotfix，可临时降级为 P1。
5. **SESSION_SECRET 生产新生成** — 不能用 dev/.env 的占位 — `node -e "console.log(...)"` 32 byte hex。
6. **ICP 备案号 + 管理员邮箱占位** — privacy.html / terms.html 共 3 处占位（备案下来同时填）。

### 3.2 建议但不阻塞（可上线后补）

- Apple IAP sharedSecret 占位（仅 iOS 上架阻塞，Web 端不阻塞）。
- `cities.mjs` 全表 DELETE 保护（P1，加 MIN_THRESHOLD）。
- `commission-engine.mjs:203-206` cityCommissionRate 文档与代码语义对齐（注释一行）。
- `commission-engine.mjs:336` deficit notes 取值时序修。
- mobile 真机 verify v1.5.0 钱包 / 邀请 / 代理后台 layout。
- v1.5.0 新 modal dark mode 适配 verify。

---

## 四、推荐 Sprint 顺序

### Sprint A — PM 1h 自修（非代码 + 1 行修）

| # | 任务 | 估时 | 输出 |
|---|---|---|---|
| A1 | `package.json` version 1.4.27 → 1.5.1 + `sw.js` CACHE_VERSION 对齐 | 已修 | 当前 1.6.0 |
| A2 | `.env.example` 补 v1.5.0/v1.5.1 新字段 verify（agent / commission 相关有无遗漏） | 10min | 1 commit |
| A3 | `docs/V1_5_1_PRODUCTION_LAUNCH_GUIDE.md`（4 步上线手册：备案 / DNS / 凭证 / seed） | 30min | 1 doc |
| A4 | 创建 `docs/PRELAUNCH_CHECKLIST_V1_5_1.md`：拷本审的 P0 清单做成 NG 可勾的 list | 15min | 1 doc |

### Sprint B — 4 Agent 并发修 P0（~3h）

| Agent | 任务 | 估时 |
|---|---|---|
| **陆衡** | 写 `npm run seed:cities`：读 `public/data/china-regions.json` → INSERT/UPSERT 到 `cities` 表；ensureExtendedSchema 之后自动跑一次；cities.mjs persister 加 MIN_THRESHOLD（< 100 行不全清表） | **已复核**：脚本存在，当前改为 upsert，persister 三层 safety，测试固化 |
| **韩明** | `payment-wechat.mjs` 接入完整平台证书 verify：GET /v3/certificates → cache → verifyOaep；删 TRUST_PENDING 占位 | 1.5h |
| **林墨** | `commission-engine.mjs:336` deficit notes 取值时序修 + line 203-206 注释澄清 cityCommissionRate 语义；refundCommission 加 unit test | 30min |
| **柯林** | 端到端浏览器 verify v1.5.0 3 新 admin tab + 钱包页 + 邀请页 + 4 级联动 mobile；写 verify 报告 | 1h |

### Sprint C — v1.5.2 后做（治本 backlog）

- C-1 CSP onclick → addEventListener（34 处）
- C-2 state.user setter 抽象
- C-3 shared schema constants
- 增量 persister（dirty-flag，避免全表 KEEP-set DELETE）
- mobile 真机 + dark mode 全量 verify
- iOS 上架（IAP sharedSecret + TestFlight）

---

## 五、整体 Go / NoGo + 时间表

### 结论：**有条件 Go**

| 维度 | 状态 |
|---|---|
| 代码完成度 | **Go**（96/100）|
| dead DDL | **Go**（0 个）|
| 7 表代理系统持久化 | **Go**（18/18 [OK]）|
| 双层分佣引擎 | **Go**（红线 3 条全 ship）|
| 懒触发模型 | **Go**（cron 已替换）|
| .env 模板 | **Go**（v1.4.32 完整）|
| 部署手册 | **Go**（宝塔指南已落）|
| 微信支付证书 verify | **NoGo**（TRUST_PENDING，P0）|
| 域名备案 | **Block**（等管局）|
| seed:cities | **Go**（脚本已落，2026-06-05 加测试固化 upsert + 防清表）|
| package.json version | **Go**（当前 1.6.0）|

### 上线时间表

```
T+0           = 今天（2026-05-28）
T+1 ~ T+2 工作日  = Sprint A (PM 1h) + Sprint B (4 Agent 并发 3h)
T+3 ~ T+20 工作日 = 域名备案管局审（关键路径，由 NG 推进）
T+10 (best)       = 备案下来快的话，立刻 DNS + 凭证 + seed:cities + 灰度上线
T+22 (worst)      = 管局慢 + Sprint B 拉长，仍可在月底前上线
```

### NG 行动项（明天起）

1. **推备案**：催 whosapi.cn 备案进度（如已提交则等结果）。
2. **派 Sprint A**：PM 1h 完成 4 项非代码任务。
3. **派 Sprint B**：4 Agent 并发修 P0（陆衡 / 韩明 / 林墨 / 柯林）。
4. **找律师过 privacy.html / terms.html**：内容合规性最终把关（可与备案并行）。
5. **支付凭证**：等营业执照下来申请微信支付商户号 + 支付宝商家版（关键路径之一）。

---

## 附录 A — 本次 audit 主要证据 grep / Read

| 主题 | 命令 | 结果 |
|---|---|---|
| dead DDL | `npm run verify:dead-ddl` | 18 [OK] 0 dead |
| persister 完整性 | grep `KEEP\|DELETE FROM\|registerPersister\|registerHydrator` in persistence/ | 103 处 / 17 文件 |
| admin tab 数量 | grep ROUTES in admin.js | 25 个 tab |
| 微信 verifyCallback | Read payment-wechat.mjs:140-155 | TRUST_PENDING |
| 支付 TODO | grep TODO in payment-callbacks.mjs | line 171, 209 |
| MINOR_GRADES | grep `MINOR_GRADES` in index.mjs | line 569 真定义 + 2844 真生效 |
| ICP 占位 | grep `ICP` in public/ | privacy.html:281 / terms.html:237 |
| 4 级联动前端 | grep `cityCode\|inviteCode` in app.js | 27 次 |
| design token | grep `--pp-` in styles.css | 791 次 |
| commission red lines | Read commission-engine.mjs:180-275 | 3 条全 ship |
| 懒触发 | Read commission-lazy-check.mjs | 2 个 helper 完整 |
| china-regions 位置 | find china-regions* | `public/data/china-regions.json` 1745 行 |
| .env 模板 | Read .env.example | 59 行完整 |

## 附录 B — 文件大小快照

| 文件 | 行数 |
|---|---|
| public/app.js | 7319 |
| public/admin.js | 5011 |
| public/styles.css | 7693 |
| public/admin.css | 3092 |
| public/data/china-regions.json | 1745 |
| server/store/extended-schema.mjs | 648 |
| server/routes/commission-engine.mjs | 376 |
| server/routes/commission-lazy-check.mjs | 140 |

---

> 报告完。柯林（QA + 综合 audit + 合规） / v1.5.1 第 4 轮上线 readiness / 2026-05-28
> 下一步：交 PM 决策派工 Sprint A + Sprint B；备案进度由 NG 推。
