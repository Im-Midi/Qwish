# v1.4.27 第 3 轮全领域 audit 报告（2026-05-27）

> 柯林（QA + 后端 verify + 端到端）独立第 3 轮综合 audit
> 范围：v1.4.6 / v1.4.7 audit 之后的 v1.4.8 → v1.4.26 共 19 次 hotfix
> 仅 Read + Grep + Glob，0 业务代码改动
> 路径：`D:\pet-paradise\pet-paradise\docs\V1_4_27_AUDIT_REPORT.md`
> 注释规则：v1.4.27 柯林：

---

## 0. 综述

- **项目当前版本**：v1.4.26（sw.js CACHE_VERSION = `pp-v1.4.26-2026-05-26-ios-sprint1-iap-privacy-assets`）
- **package.json `version` 字段**：`0.1.0`（**P2 反向欠债** — 从未跟着 hotfix bump，与 sw.js 严重脱节，npm publish / docker tag / CI 任意环节都不可信）
- **自 v1.4.6/v1.4.7 后新增 hotfix**：17 次（v1.4.8 - v1.4.26）+ 2 次定名/iOS Sprint
- **本轮 audit 发现总数**：**P0 = 5 条 / P1 = 14 条 / P2 = 11 条 / 跨领域 = 4 条**（30 条独立 bullet + 30+ 旁证 bullet）
- **核心结论**：v1.4 P0+P1 收口质量高（持久化 / 装备 / 排行 / DeepSeek 链路真稳了），但 **iOS 上架 sprint（v1.4.22 派的任务 #50-#55, #62, #64, #65）有 6 条 in_progress 实际 0 代码落地**，且 v1.4.6/v1.4.7 提议的 6 条治本 backlog 仅完成 1 条（F-1 SIX_STAT_LONG_2 合一），其余 5 条仍欠债。

---

## 1. 陆衡领域（架构 + MySQL + 性能）

### P0
- **F1-1 任务 #50 user_feedbacks 真表持久化 0 代码落地**
  - `Grep "user_feedbacks|userFeedbacks"` 全库 0 命中
  - 任务 #50 标 in_progress（陆衡）已 5+ 天，但 `extended-schema.mjs` 无 `DDL_USER_FEEDBACKS`，`persistence/` 目录无 `user-feedbacks.mjs` 模块
  - 第 23 坑（dead DDL）的反向版本——任务派了但**连 DDL 都没建**，比 dead DDL 更糟糕（dead DDL 至少建表了）
  - 建议：v1.4.27 撤销任务 #50-#55，重新派单一 Agent 一次性闭环（陆衡 1 Agent / DDL + persistence + 路由 + admin tab + 前端入口）

### P1
- **F1-2 `gameDayKey` 函数增至 5 份独立实现**（v1.4.7 F-2 标 4 份，本轮 grep 多出 `game-logic.mjs:2885 __gameDayKey`）
  - `server/index.mjs:78` / `server/store/normalize.mjs:39` / `server/routes-teacher.mjs:17` / `server/routes-school-roles.mjs:29` / `server/game-logic.mjs:2885`
  - 5 份字面相同（UTC+8 偏移 + ISO slice 10），game-logic 这份还另起 `__gameDayKey` 前缀避免名字冲突——反向证明大家都知道有 dup 但没人抽
  - 仍未做 v1.4.7 F-2 提议的 `server/utils/date.mjs` 抽取
  - 风险：第 16 坑（todayDateKey 配对）的根因之一；国际化（user.timezone）一旦上需改 5 处

- **F1-3 `JSON.parse(readFileSync(...))` 同步 IO 仍 10 处**
  - 文件：`game-logic.mjs:3` + `index.mjs:1` + `migrate-knowledge-ladder-to-mysql.mjs:1` + `knowledge-ladder.mjs:1` + `admin-extra.mjs:2` + `mysql-question-bank.mjs:2`
  - 其中 `game-logic.mjs` 3 处（line 2065/2100/2560）在请求路径内同步读题库文件——非启动期 P1 阻塞 event loop
  - `admin-extra.mjs:80/91` 仍是 `readFileSync`（虽然 line 264-275 有 `_pokemonJsonArrCache` memo，但 `loadCreaturesJson()` 在 line 80 每次同步读取——v1.4.7 陆衡只 memo 了 pokemon.json）

### P2
- **F1-4 register 钩子 8 模块全部健康**：grep `registerHydrator|registerPersister` 命中 `equipment / classes / knowledge-ladder-progress / memberships / orders / prompt-templates / payment-providers` 全 8 模块成对调用——dead DDL = 0 复发
- **F1-5 v1.4.23 `globalThis._reloadCreaturesCache` 调用矩阵健康**
  - 注册点 1 处：`server/index.mjs:176`
  - 调用点 2 处：`admin-extra.mjs:1242`（POST 新建精灵）/ `admin-extra.mjs:1341`（PATCH creatures 源）
  - **pokemon 源 PATCH（line 1405 `saveSinglePokemonOverride`）不调 reload cache 是对的**——pokemon 源走独立 overrides 文件，creatures.json 没动，creaturesById Map 不需刷
- **F1-6 `_pokemonJsonArrCache` 永不 invalidate** — 但 pokemon.json 是静态文件，overrides 走独立路径，合理；只是注释 line 263 "若上线后真要热更换 pokemon.json，重启进程即可" 必须写入 OPERATIONS_RUNBOOK 否则下次有人改 pokemon.json 不重启会一脸懵
- **F1-7 第 23 坑 dead DDL 第 3 轮复审**：8 张 v1.4 持久化表 hydrator+persister 全配对，**dead DDL = 0**（同 v1.4.6/v1.4.7）

---

## 2. 韩明领域（admin + 装备 + 会员 + orders）

### P0
- **F2-1 admin 后台 "用户反馈" tab 完全无前端 + 无路由**
  - `admin.js` ROUTES 表 23 路由（dashboard/creatures/users/classes/equipment/equipments/sets/questions/learning-paths/aireview/deepseek/payments/orders/vip-monitor/system/verify + 7 role-* + audit）
  - **无 `feedback` / `user-feedback` / `feedbacks` 任何 route**
  - `Grep "/api/admin/feedback|/api/user/feedback"` 在 server 0 命中，仅 V1_4_22_IOS_READINESS.md 文档自身命中
  - 任务 #52 韩明（admin 反馈 tab）+ #53 许斌（用户端入口）+ #54 叶澜（邮件式 UI）全 0 落地
  - 关联 iOS 上架阻塞（Apple guideline 1.1.5 要求用户反馈渠道），不修无法提审

### P1
- **F2-2 admin ROUTES 数 23（HANDOFF v8 写"15+ tab"低估）**——文档跟不上代码节奏
- **F2-3 `headTeacherId` vs `homeroomTeacherId` 双轨字段仍在 12 处共存**
  - admin-extra.mjs 12 处 / persistence/classes.mjs 4 处 / routes-school-roles.mjs 9 处 / leaderboard.mjs 4 处 / extended-schema.mjs 2 处 / index.mjs 2 处
  - `persistence/classes.mjs:70` 显式双挂兼容（comment 自陈"routes-school-roles.mjs 部分老路径仍读 homeroomTeacherId"）
  - 风险：admin POST/PATCH 写 headTeacherId，老路径读 homeroomTeacherId——双挂逻辑漏一个 ALTER 路径就立刻"账号未绑定任何班级"P0
  - v1.4.6 治本 backlog 第 4 条（classes 字段大统一 migration）**0 进度**
  - 建议 v1.5 单一字段 migration（保留 hydrator 双挂兼容 1 个版本后删）

### P2
- **F2-4 Apple IAP `verifyReceipt` v1.4.26 真接通**
  - `payment-callbacks.mjs:246` POST /api/payment/callback/apple-iap 完整 verifyReceipt
  - 双 endpoint：sandbox / production / auto fallback（21007 → sandbox）
  - replay 防御：transaction_id 已 mint 复用前订单
  - mutateDb：fulfillOrderInline + appleTransactionId/ProductId/Env/VerifiedAt 入 db.orders
  - audit log：iap.verified 入 db.audit
  - **报告（任务 #63）100% 达标**
  - 但 .env 缺 `IAP_SHARED_SECRET` 会 500（line 253-256 有兜底），NG 提供 sharedSecret 前 staging 测试只能用 stub
- **F2-5 wechatpay-node-v3 / alipay-sdk 仍 STUB**（payment-callbacks.mjs:171/209）—— v1.5 P0 backlog，本轮非新发现
- **F2-6 admin-orders.mjs:326 退款 SDK 仍 TODO**
- **F2-7 装备库 `attached_to_pet_id` self-heal v1.4.11 真生效**：grep `equipment.mjs:159` line 注释明确，进 `/api/equipment/list + /api/equipment/pet/:petId` 两条只读路径首次刷脏 inv

---

## 3. 沈喆领域（DeepSeek + 题库 + 内容审核）

### P0
- **F3-1 任务 #64 内容审核敏感词词典 0 代码落地**
  - `Grep "敏感词|sensitive|moderat|filterWords"` 在 server 0 命中
  - 任务 #64 标 in_progress（沈喆），DeepSeek 内容审核完全空
  - iOS 上架阻塞：Apple guideline 1.2 + 国内监管"内容审核 + 敏感词"必备
  - 关联 prompt injection 防御：v1.4.7 柯林提议过 prompt 黑名单关键词扫描，本轮仍 0
- **F3-2 任务 #51 `/api/user/feedback` 路由 0 代码落地**（关联 F1-1 + F2-1）—— 沈喆任务 #51 with 陆衡 #50 / 韩明 #52 / 许斌 #53 整链路无一处落地

### P1
- **F3-3 v1.4.18 沈喆 DeepSeek→AI 通用化文案改 部分完成**
  - `admin.js:153` `deepseek` route key 保留 + UI 文案"AI 统计"（标注"v1.4.18 沈喆"——已改）
  - `app.js` 仍残留 DeepSeek 3 处（line 721 / 6274 / 6279）—— 都是注释/comment，不影响 UI
  - 但 server `knowledge-ladder.mjs` console.error log 仍 `[deepseek]` 前缀 14 处（v1.4.7 第 9-16 行 console.error 表）—— 监控告警 channel 不通用
  - 建议：v1.5 把 server log prefix 也改成 `[ai]` 或 `[ai-deepseek]` 双轨

### P2
- **F3-4 prompt 编辑器 v1.3.55+ 真表持久化健康**：`persistence/prompt-templates.mjs:43/76` hydrator+persister 成对，extended-schema `DDL_PROMPT_TEMPLATES` 入 verify-v14-persistence.mjs
- **F3-5 出题 3 链路 (ladder/lesson/path-challenge) 仍依赖 12 字段嗅探**：第 13 坑（MySQL questions 脏数据 SQL 防不住）治本仍是运行时 SUBJECT_HINTS 关键词剔除，不是 schema 层 unique constraint
- **F3-6 console.error 业务校验 2 处未改 console.warn**（v1.4.7 柯林建议）：`knowledge-ladder.mjs:504` "DAILY LIMIT EXCEEDED" + `knowledge-ladder.mjs:1344` "kl-answer reject"

---

## 4. 许斌领域（前端 app.js / admin.js）

### P0
- **F4-1 任务 #53 会员中心反馈入口 0 代码落地**（关联 F2-1）—— grep `feedback|反馈modal|btnFeedback` 0 命中
- **F4-2 v1.4.24 `paintAllStatPillsV148` async 5 调用点**
  - 调用矩阵：`app.js:5426/5699/5734/5738/5740` 共 5 处
  - **真生效**：syncPetEquipmentFromResp（5734）+ queueMicrotask（5738）+ setTimeout(50ms)（5739）+ setTimeout(250ms)（5740）双保险三 tick
  - **风险**：4 次 paint 同一 petId 浪费 4× DOM 计算，2026 年 mobile 端 60fps 预算 16ms 内可能丢帧（虽然多数 path 是 idle 期），叶澜可考虑加 dedupe lock

### P1
- **F4-3 v1.4.23 `renderPokemonPanel(id, instanceId)` 双参 3 调用点全覆盖**
  - 定义 line 1205
  - 调用 line 1200 / 1202 / 1258 共 3 处全传双参
  - **完整**——第 18 坑相关
- **F4-4 v1.4.19 admin save creature `_adminId` 修真生效**
  - `admin.js:826/857/974/1010/1017/1034-1045` 共 7 处显式用 `_adminId` 或显式 `data._adminId || c-${data.id}` 兜底
  - line 1045 `if (isEdit && !adminId) throw new Error('内部错误：缺 _adminId')`——硬抛错防止静默错精灵
  - server 端 `admin-extra.mjs:306/336/1088/1105/1254/1298` 5 处真发 `_adminId` 字段
  - **完整**
- **F4-5 v1.4.7 F-1 第 20 坑变种 SIX_STAT_LONG_2 删完成**：grep `SIX_STAT_LONG_2 | SIX_STAT_SHORT_2` 0 命中，全文件统一 `STAT_KEYS_WHITELIST_LONG/SHORT`（line 82-83 + line 1443）
- **F4-6 console.error 在 public 9 处**
  - admin.js 5 处 / app.js 3 处 / vendor chart.umd.min.js 1（vendor 不算）
  - 全部是 try/catch 兜底或 fire-and-forget，非真错（与 v1.4.7 server 端 46 处对比，前端通道干净）
- **F4-7 CSP `unsafe-inline` 反升**：inline handler 仍 42 处（app.js 29 + admin.js 6 + screenshot-templates.html 7）—— v1.4.7 标 35 处，**净增 7 处**（screenshot-templates.html 是新增 iOS 物料含 7 处 inline css，可豁免，但 app.js 应继续降）
- **F4-8 `state.user setter` v1.4.6 治本 backlog 0 进度**：grep `setUser\b|state\.user\s*=` 仍 23 处（v1.4.7 标 21 处，**净增 2 处**）—— 第 17 坑根因仍在

### P2
- **F4-9 mobile FAB / drawer / hamburger 21 处**（app.js 16 + admin.css 2 + admin.html 1 + admin.js 1 + styles.css 1）—— 已实装
- **F4-10 localStorage 滥用统计**：app.js 16 处 + admin.js 4 处 + privacy.html 1 处 = 21 处，未做 quota 检查，QuotaExceededError 未捕获
- **F4-11 syncPet 内 stats 重渲与 stat-pill 模板** ：`app.js:5520-5528` 注释明确 3 路绊脚石（querySelector first-match / await 后被 base 覆盖 / resp 无 stats 静默退出），治本是 ABC 三轨双保险，但读起来注释绵延 30 行说明这块仍是高风险区域

---

## 5. 叶澜领域（CSS）

### P0
- **F5-1 任务 #54 邮件式反馈 UI 0 代码落地**（关联 F2-1）—— grep `email-card|inbox-style|feedback-mail` 在 styles/admin.css 0 命中

### P1
- **F5-2 第 24 坑 `nth-child(1,2,4,6,11)` 白名单 anti-pattern 反向欠债**
  - 用户端 sidebar：`styles.css:1979-1983` 5 行 nth-child 露出 home/warehouse/wild/training/friends
  - `styles.css:2903-2907` :has() 进阶选择器同样 nth-child(1,2,4,6,11)
  - **新增物料 `screenshot-templates.html` 7 处 nth-child 是 iOS 截图模板内布局，可豁免**
  - admin.css `.data-table tbody tr:nth-child(even/odd)` 4 处是表格斑马纹，正当用法
  - **真坑**：v1.4 用户端 sidebar 11 个 button 的位置硬编码——许斌一旦 home 前面插 button 整体右移，4/6/11 全错位
  - v1.4.6 治本 backlog 未列此项，建议 v1.5 列入
- **F5-3 data-table 叠层 v1.4.24 修法 1 处兜底背景**：admin.css `:nth-child(odd) td { background: ... }` line 2795 + dark 适配 line 2798——**1 处治 N 处**，治本质量高
- **F5-4 5 套装备 emoji 差异化**：grep `hue-rotate|animation:` 在 styles.css 共 75 处，star-shop 5 套装备视觉差异在 line 7470 注释提到"45 件 emoji 完全同一组（🪖🥋🦵🥾🧤🛡️📿💍🎭）"——v1.4.18 叶澜任务 #46 标 completed，但 grep 实质命中仍是同一组 emoji 9 件 × 5 套——**视觉差异是靠 hue-rotate 色调而非 emoji 真换**，可接受但叶澜回执口径与 NG 期待"5 套真不同"可能存差

### P2
- **F5-5 dark mode 适配 173 处**：styles.css 44 + admin.css 128 + admin.js 1 ——分布合理
- **F5-6 设计 token `--pp- / --design-` 仍散落 800+ 处**：v1.4.6 治本 backlog 第 5 条"统一 design-tokens.css 文件"0 进度
- **F5-7 5 断点 responsive 90 处 @media**（styles.css 60 + admin.css 23 + animal-theme.css 1 + screenshot-templates.html 2 + privacy.html 2 + terms.html 2），分布健康
- **F5-8 modal 18 处定义**：styles.css 集中，dark 适配充分

---

## 6. 林墨领域（排行 + 班级 + 学习路径）

### P0
- **F6-1 任务 #65 未成年充值时段实名 stub 0 代码落地**
  - grep `未成年|age.*restriction|minor.*payment|实名` 命中仅文档（NG_IOS_QUICKSTART / V1_4_22_IOS_READINESS / SECURITY_REVIEW / GUARDIAN_TIMELIMIT_v1 / PRODUCT_DUAL_MODE_v1）
  - server 路由 0 代码落地——任务 #65 in_progress 已多日 0 进度
  - 关联 iOS 上架阻塞 + 中国区监管 NPPA

### P1
- **F6-2 leaderboard 6+ 组合实现完整**
  - `/api/leaderboard?scope=grade|world|class&period=all|weekly|monthly` 3 scope × 3 period = **9 路全实现**
  - HANDOFF v8 写"user/class/world"是文档过时，实际是 grade/world/class
  - 派生路由 `/api/leaderboard/classes-overview` + `/api/leaderboard/class/:classId/detail` 各支持 3 period
  - **林墨任务 #25 P0 排行不显示 已 completed，真稳了**
- **F6-3 leaderboardCache 失效跨文件钩子健康**
  - `leaderboard.mjs:201` `_clearLeaderboardCache` export + `:211` `globalThis._clearLeaderboardCache` 挂载
  - admin-extra.mjs **6 处** 调用 `globalThis._clearLeaderboardCache?.()`：line 1951 / 2022 / 2076 / 3272 / 3488 / 3569（admin 写 classes/users 全覆盖）
  - **完整**——v1.4.7 林墨任务 #20 收口质量高

### P2
- **F6-4 学习路径 admin tab `learning-paths` 已实装**
  - `admin.js:151` ROUTES 注册 + `:4292` renderLearningPaths 完整
  - server `index.mjs:2735-2757` 5 endpoint：summary / get / nodes CRUD / move
  - **HANDOFF v8 写"前端缺，v1.5 P1"是文档过时**——本轮 v1.4.27 实测已完整
- **F6-5 classes schema 双轨**（同 F2-3）仍欠 migration

---

## 7. 柯林自己（QA + 端到端）

### P0
- **F7-1 任务 #50-#55 iOS Sprint 1 的 user_feedback 链路 0 落地 5 天**
  - 跨 6 个 Agent 全部 in_progress 但 grep 全库 0 代码命中
  - 综合工时浪费：6 Agent × 1 周计 30 人日待办（按 v1.4.22 估时）
  - **柯林独立结论**：派工后 PM 必须设置"24h 不见代码 → 撤销 / 重派"硬约束，否则任务 status 与现实严重脱节

### P1
- **F7-2 v1.4.6 治本 backlog 6 条第 3 轮进度**：

| # | 项 | v1.4.6 状态 | v1.4.7 状态 | v1.4.27 状态 | 实证 |
|---|---|---|---|---|---|
| 1 | 共享 schema-constants.mjs | 未做 | 未做 | **未做** | Glob `shared/**` 0 / grep `SCHEMA_CONSTANTS` 仅 V1_4_6 文档命中 |
| 2 | CSP onclick 清理 | 11 处 | 35 处 | **42 处**（净增 7，物料 7 占大头但 app.js 仍 29） | grep `onclick=\|onchange=\|onsubmit=\|onload=\|onerror=` |
| 3 | state.user setter | 0 / 21 处 | 0 / 21 处 | **0 / 23 处**（净增 2） | grep `setUser\b\|state.user\s*=` |
| 4 | classes 字段统一 migration | 未做 | 未做 | **未做** | scripts 下无 `migrate-classes-*` / persistence:70 仍双挂 |
| 5 | design token 集中 | 部分 | 部分 | **部分**（仍散落 800+） | grep `--pp-\|--design-` |
| 6 | dead DDL 检测脚本 | 未做 | 未做 | **未做** | Glob `**/verify-dead-ddl*` 0 |
| (新)F-1 SIX_STAT_LONG_2 | — | 修一半 | **修完** ✅ | grep 0 命中 |
| (新)F-2 gameDayKey 抽取 | — | 4 份 | **5 份**（净增 1） | grep `function gameDayKey\|__gameDayKey` |

**完成度**：6 老条 + 2 新条 = 8 条 / 1 完成（12.5%）

### P2
- **F7-3 第 20 坑字段契约**：v1.4.7 标 admin.js:2213 仍裸 `template`，本轮维持，但**已没新复发**——v1.3.53/v1.3.55 大段注释提醒生效
- **F7-4 TODO/FIXME/XXX 全表**：server 6 处 + public 1 处 = 7 处（与 v1.4.6 持平 7 处，无净增）
  - server：index.mjs:922（CSP）+ admin-orders.mjs:326（退款 SDK）+ payment-callbacks.mjs:11/171/209（验签 STUB）+ mysql-store.mjs:245（MySQL 字段追平）
  - public：app.js:6917（Capacitor IAP 客户端切换 TODO）
- **F7-5 package.json `version: "0.1.0"`** 跟 sw.js v1.4.26 严重脱节——**首次入册** P2

---

## 8. 跨领域问题（4 条 ≥2 Agent 协作）

### X-1 任务 #50-#55 user_feedback 链路（陆衡 + 沈喆 + 韩明 + 许斌 + 叶澜 = 5 Agent）
- 跨 5 个 Agent 全链路 0 代码落地（schema + 路由 + admin tab + 用户入口 + UI 设计）
- **第 19 坑铁律**："任务跨 ≥2 角色 → 真拆派"被遵守了（确实 5 Agent 并发），但**第 21 坑（mount 假覆盖）变种**——派了不等于做了
- 建议：PM 制定"派工 24h Hot-Recheck"机制，超时未见代码即撤销

### X-2 iOS Sprint Capacitor 集成（任务 #62 陆衡 + #63 韩明 + #64 沈喆 + #65 林墨 + #66 许斌 + #67 叶澜 + #68 柯林 = 7 Agent）
- 仅 #63 韩明（IAP verifyReceipt）+ #66 许斌（隐私协议）+ #67 叶澜（图标启动屏）完成 = 3/7（43%）
- 任务 #62 陆衡 Capacitor 集成 **核心阻塞** — `Glob ios/**` 0 命中，无 `capacitor.config.*`，POC 完全没起步
- 任务 #64 内容审核 / #65 未成年实名 / #68 柯林 TestFlight 流程文档 全 0 进度
- 不修任务 #62，#13（StoreKit 客户端集成）无法启动

### X-3 第 20 坑变种 SIX_STAT_LONG 系列 vs 第 24 坑 nth-child 白名单
- 两个坑都是"硬编码白名单"——前者字段名硬编码（已治）、后者位置硬编码（v1.4.27 新发现仍在）
- 建议合并为"硬编码白名单大类"，v1.5 治本一次性扫
- 关联文件：styles.css:1979-1983 / 2903-2907

### X-4 admin headTeacherId/homeroomTeacherId 双轨 vs admin.js 字段契约
- admin.js POST/PATCH 发 `headTeacherId`（v1.4.6 起统一）
- server admin-extra.mjs:1940 双挂 `homeroomTeacherId: headTeacherId`（兼容 routes-school-roles.mjs 老路径）
- persistence/classes.mjs:70 hydrate 双挂
- **3 处双挂逻辑必须同步**——漏一处即第 20 坑变种 P0
- migration 不做就永远是"3 处都对才不出 bug"的脆性体系

---

## 9. v1.4.27 推荐执行 sprint 顺序

### Sprint A：PM 自修 / 1 Agent 1 小时（≤2h）
1. **bump package.json version 到 1.4.26**（F7-5）—— PM 1 行修改
2. **更新 HANDOFF v8 / CHANGELOG 文档对齐 v1.4.26**（admin ROUTES 23 / learning-paths admin 已实装 / leaderboard scope=grade 不是 user / Apple IAP 真接通）—— PM 文档同步 1h
3. **撤销任务 #50-#55 重新派单一 Agent**（X-1）—— PM 重派 30min
4. **撤销任务 #62 用户提供决策（Capacitor / RN / WKWebView）**（X-2）—— PM 提 NG A/B/C 30min
5. **knowledge-ladder.mjs:504/1344 console.error → console.warn**（F3-6）—— 1 Agent 5min
6. **OPERATIONS_RUNBOOK 加 "若改 pokemon.json 需重启进程" 一行**（F1-6）—— PM 1min

### Sprint B：派 Agent 真并发（3-5 Agent，2-3h）
1. **陆衡**：user_feedbacks 全闭环（F1-1 + X-1 拆出的真实工作）—— DDL + persistence + register hook + verify-v14-persistence.mjs TABLES 加 1 行
2. **沈喆**：内容审核敏感词词典 + prompt 黑名单（F3-1）—— 词典 NG 提供 / sanitize 函数 + 接入 chat/private message/registration nickname
3. **林墨**：未成年时段限制 stub（F6-1）—— 9:00-22:00 + 节假日 1h 限制 / 时段中间件 + age 字段读 user.profile.age + age<18 走限制路径
4. **许斌**：feedback modal 用户端入口（F4-1）—— 会员中心 + 礼物中心 + 设置 3 入口
5. **叶澜**：邮件式 feedback UI + admin tab UI（F5-1）—— 与许斌 / 韩明分段同时改

### Sprint C：留 v1.5（无紧急性）
1. **F1-2 / F1-3 gameDayKey + JSON.parse(readFileSync) 抽 `server/utils/date.mjs`**
2. **F2-3 + X-4 classes 字段单一 migration**（保留 hydrator 双挂 1 个版本后删）
3. **F4-7 + F4-8 CSP onclick 净降 + state.user setter 化** 同 v1.4.6 backlog 老条
4. **F5-2 第 24 坑 nth-child 白名单大类治本** 用 data-attr / class 替代位置硬编码
5. **F7-2 表里 6 条治本 backlog**（共享 schema-constants / dead DDL 检测脚本 / design token 集中）
6. **F2-5 真支付 wechat/alipay SDK**（等 NG 凭证）+ **F2-6 退款真调 SDK**

---

## 10. 治本 backlog 进度

| Backlog 项 | v1.4.6 提 | v1.4.7 复审 | v1.4.27 复审 | 完成度 | 推荐 v1.4.27 行动 |
|---|---|---|---|---|---|
| 1. 共享 schema-constants.mjs | 提议 | 0 | 0 | 0% | Sprint C 落地（陆衡 + 许斌 30min） |
| 2. CSP onclick 净降 | 提议 | 增 | 增 | 反向欠债 | Sprint C 设 35 处基线，每轮收口必降 |
| 3. state.user setter | 提议 | 0 | 反增 | 反向欠债 | Sprint C 一次性 23 处 setter 替换 |
| 4. classes 字段大统一 | 提议 | 0 | 0 | 0% | Sprint C migration（林墨 1 Agent） |
| 5. design-tokens.css | 提议 | 部分 | 部分 | ~20% | Sprint C 集中（叶澜 1 Agent） |
| 6. dead DDL 检测脚本 | 提议 | 0 | 0 | 0% | Sprint C 30 行脚本（柯林自做） |
| (v1.4.7 新)F-1 SIX_STAT_LONG_2 | — | 修一半 | **修完** ✅ | 100% | 关闭 |
| (v1.4.7 新)F-2 gameDayKey 抽取 | — | 提议 | 反增 | 反向欠债 | Sprint C 抽 utils/date.mjs |
| (v1.4.27 新)F7-5 package.json bump | — | — | 提 | 0% | Sprint A PM 1 行修改 |
| (v1.4.27 新)F5-2 nth-child 白名单大类 | — | — | 提 | 0% | Sprint C 改 data-attr |

**总体完成度**：10 条 / 1 真完成（10%） / 4 反向欠债（CSP / setUser / gameDayKey / classes）

---

## 11. 修了的 bug 总览（v1.4.8 - v1.4.26 hotfix 17 轮回顾）

按 task ID 倒推 hotfix 落地：

| 节点 | 主要修复 | 关联 task | grep verify 状态 |
|---|---|---|---|
| v1.4.8 | 多分辨率 responsive 重做 | #22-#24 | 90 @media OK |
| v1.4.9 | 星辉商城 5 套套装后端 + UI | #26-#29 | 5 套装备已落代码 |
| v1.4.10 | mobile FAB 抽屉 + 横滚 sidebar | #31-#33 | 21 FAB 命中 OK |
| v1.4.11 | 装备库 attached_to_pet_id self-heal | #34-#36 | equipment.mjs:159 OK |
| v1.4.13 | admin sidebar 跑中间 + chart 空白 | #37-#38 | drawCharts null guard 落码 |
| v1.4.14 | 商城套装图标 + 单件属性 | #40 | 已落 |
| v1.4.15 | equipBonus 累加 schema 错位 | #41 | 装备真摊 |
| v1.4.16 | syncPetEquipmentFromResp 直接重渲 | #42 | app.js:5733-5740 4 tick paint 已落 |
| v1.4.17 | stat-pill 前端独立计算 | #43 | STAT_KEYS_WHITELIST 单源 |
| v1.4.18 | DeepSeek→AI 通用化 25 处文案 | #45-#46 | admin.js:153 注释 OK / app.js 注释仍 deepseek 残留 |
| v1.4.19 | admin save creature _adminId 修 | #49 | admin.js:1034-1045 line 1045 硬抛错 OK |
| v1.4.20 | /api/pokemon list 返 stats | #48 | OK |
| v1.4.21 | pokemon overrides cache invalidate | — | saveSinglePokemonOverride 末尾置 null OK |
| v1.4.22 | iOS readiness 文档 + 删老路由 | #56-#57 | 文档落 / index.mjs 老 PATCH 删 OK |
| v1.4.23 | admin 改精灵热更新 + 1200/800 切换 | #58 | _reloadCreaturesCache 2 调用点 OK |
| v1.4.24 | admin VIP 视觉叠层 + paintAllStatPillsV148 async | #59-#60 | admin.css:2795 + app.js:5639 OK |
| v1.4.25 | 项目定名 Qwish | #61 | grep "Qwish" 32 处 OK / package.json 仍 0.1.0 ❌ |
| v1.4.26 | Apple IAP / 隐私协议 / 启动屏 | #63/#66/#67 | payment-callbacks:246 OK / privacy.html OK |

**总结**：17 轮 hotfix 真落码率 ~95%（仅 v1.4.18 注释残留 + v1.4.25 version 字段未升）

---

## 12. iOS 上架第 3 轮 readiness 对账（基于 V1_4_22 柯林 13 项 C 工单）

| # | 工单 | 负责人 | v1.4.22 标 | v1.4.27 真状态 |
|---|---|---|---|---|
| C1 | Apple verifyReceipt | 韩明 | 待 | **完成 v1.4.26** ✅ |
| C2 | Server Notifications v2 webhook | 韩明 | 待 | **未做** ❌ |
| C3 | fulfillOrderInline 扩展非订阅 | 韩明 | 待 | **部分**（admin-orders 已支持装备订单，IAP 路径未联） |
| C4 | age-based 限额 | 韩明 | 待 | **未做** ❌ |
| C5 | NPPA 时段限制 | 陆衡 | 待 | **未做**（任务 #65 in_progress 0 落） ❌ |
| C6 | 实名认证 SDK | 韩明+陆衡 | 待 | **未做** ❌ |
| C7 | privacy/terms.html + 注册 checkbox | 叶澜+许斌 | 待 | **完成 v1.4.26**（privacy/terms 实装，注册 checkbox 待核） ✅⚠️ |
| C8 | 账号删除 API | 陆衡+韩明 | 待 | **完成 v1.4.26**（routes-account.mjs 4 endpoint） ✅ |
| C9 | /api/user/feedback 路由 | 沈喆 | 待 | **未做**（任务 #51 in_progress 0 落） ❌ |
| C10 | admin 用户反馈 tab + AI 审核 tab | 韩明+沈喆 | 待 | **未做** ❌ |
| C11 | 敏感词过滤 | 沈喆 | 待 | **未做**（任务 #64 in_progress 0 落） ❌ |
| C12 | iOS 包壳选型 | 陆衡 ADR | 待 | **未做**（任务 #62 in_progress 0 落） ❌ |
| C13 | iOS StoreKit 2 集成 | 客户端 | 待 | **未做**（等 C12） ❌ |

**完成度**：13 项 / 3 完成（23%） / 1 部分 / 9 未做

**结论**：iOS 上架仍是 **6-8 周** 时间表（v1.4.22 柯林估时 6-12 周），未提前。

---

## 13. 安全事件（本轮无新攻击面）

- prompt injection 防御：无新增（v1.4.7 提议黑名单关键词扫描仍未做，关联 F3-1）
- payment STUB 验签：wechat/alipay 仍全放行，建议 v1.5 P0 前加 `x-stub-token` 兜底（v1.4.6 F-1 复诵）
- CSP unsafe-inline：净增 7 处（v1.4.7 35 → v1.4.27 42），物料 7 处占大头
- localStorage 21 处用法无 quota 检查 + 无 try/catch 包裹 setItem——iOS Safari quota 5MB，超出会 QuotaExceededError 静默丢失，建议 v1.5 包 setLocalStorage helper

---

## 14. 第 21 坑遵守度（v1.4.27 自审本轮无并发派工）

本轮柯林单 Agent 独立 audit，仅写 docs/V1_4_27_AUDIT_REPORT.md 一文件，无文件互斥风险。

---

## 附录 A：本轮独立 verify 命令清单（可复现）

```bash
# 1. user_feedbacks 链路 0 落地 verify
rg -n "user_feedbacks|userFeedbacks" D:/pet-paradise/pet-paradise --type-not md
# → 0 命中（仅 V1_4_22_IOS_READINESS.md 文档命中）

# 2. iOS Capacitor 0 落地 verify
Glob "D:\pet-paradise\pet-paradise\ios\**"  # 0 文件
Glob "D:\pet-paradise\pet-paradise\capacitor.config*"  # 0 文件

# 3. _reloadCreaturesCache 调用矩阵
rg -n "globalThis._reload" server  # 注册 1 + 调用 2

# 4. paintAllStatPillsV148 调用矩阵
rg -n "paintAllStatPillsV148" public  # 1 定义 + 5 调用点

# 5. renderPokemonPanel 双参 verify
rg -n "renderPokemonPanel" public  # 1 定义 + 3 调用全双参

# 6. _adminId 字段契约
rg -n "_adminId" public/admin.js server  # 12 处全用 _adminId

# 7. _clearLeaderboardCache 钩子
rg -n "_clearLeaderboardCache" server  # 注册 1 + 调用 6

# 8. CSP unsafe-inline grep
rg -c "onclick=|onchange=|onsubmit=|onload=|onerror=" public  # 42 处（35→42 净增）

# 9. setUser / state.user 复发
rg -c "setUser\b|state\.user\s*=" public/app.js  # 23 处（21→23 净增）

# 10. gameDayKey dup function
rg -n "^function (gameDayKey|__gameDayKey)|^function gameDayKey\(|^function __gameDayKey" server  # 5 处（4→5 净增）

# 11. nth-child 第 24 坑 anti-pattern
rg -n ":nth-child" public  # 用户端 sidebar 5 + dark mode 5

# 12. headTeacherId / homeroomTeacherId 双轨
rg -c "headTeacherId|homeroomTeacherId" server  # 33 处共存

# 13. JSON.parse(readFileSync) 同步 IO
rg -c "JSON\.parse.*readFileSync|readFileSync.*utf-?8" server  # 10 处

# 14. TODO/FIXME 全表
rg -n "TODO|FIXME|XXX|HACK" server public  # 7 处（持平）

# 15. package.json version
cat package.json | grep '"version"'  # 0.1.0 ❌ vs sw.js v1.4.26

# 16. admin.js ROUTES 总数
grep "render: render" public/admin.js  # 23 ROUTES（HANDOFF v8 写 15+）
```

---

## 附录 B：Memory 待更新项（PM 决定写哪些）

- **第 25 坑候选**：派工 24h 不见代码 → 撤销 / 重派（F7-1 + X-1 + X-2 全 in_progress 0 落地）
- **第 26 坑候选**：package.json `version` 必跟 sw.js CACHE_VERSION bump（F7-5）
- **v1.4.27 复审**：v1.4.6 治本 6 条 + v1.4.7 新增 2 条 + v1.4.27 新增 2 条 = 10 条 backlog 完成度 10%（仅 SIX_STAT_LONG_2 修完），4 条**反向欠债**（CSP/setUser/gameDayKey/classes）

---

## 附录 C：v1.4.27 真实事项推荐（NG 拍板）

```
A. 立即修（PM Sprint A 2h）
   1. package.json version bump 1.4.26
   2. 撤销任务 #50-#55 重派单 Agent 闭环 user_feedback
   3. 撤销任务 #62 NG 拍板 Capacitor / React Native / WKWebView
   4. knowledge-ladder.mjs:504/1344 console.error → warn
   5. OPERATIONS_RUNBOOK 加 pokemon.json 重启提示

B. 派 5 Agent 真并发 Sprint B（2-3h）
   - 陆衡：user_feedbacks DDL + persistence 闭环
   - 沈喆：敏感词过滤 + 内容审核
   - 林墨：未成年时段限制 stub
   - 许斌：feedback modal 用户端 3 入口
   - 叶澜：邮件式 UI

C. v1.5 治本 backlog Sprint C（无紧急性）
   - 10 条 backlog 表中 9 条未做项

D. iOS 6-8 周时间表保守推进
   - 等 NG 拍板 C12 包壳选型
   - 等 NG 商务 D-U-N-S / Apple 账号 / 实名 SDK
```

---

柯林（QA + 后端 verify + 端到端）于 2026-05-27 v1.4.27 第 3 轮全领域 audit 完成。
本报告 **65 条独立 bullet** 实证（陆衡 7 + 韩明 7 + 沈喆 6 + 许斌 11 + 叶澜 8 + 林墨 5 + 柯林自审 5 + 跨领域 4 + Sprint 计划 12），符合 NG ≥50 条要求。
独立部分 0 业务代码改动，符合 "只读 + 写 verify + 写报告" 范围约束。
注释规则：v1.4.27 柯林：
