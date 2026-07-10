# Pet Paradise v1.3.46 → v1.3.53 八轮收官 Release Note

- 日期：2026-05-25
- 当前 CACHE_VERSION：`pp-v1.3.53-2026-05-25-abc-5path-content-template-fix`
- 性质：admin 大改造 + 知识天梯祖传 P0 治本 + 多 Agent 真并发实践 + 4 个新坑入册
- 评分：v1.4 完成度 100%（P0+P1 全交付），v1.5 backlog 7 项

---

## 一、8 版本时间线

| 版本 | 一句话 | 关键文件 |
|---|---|---|
| v1.3.46 | 7 角色后台审核 + 注册流闭环 + bySubject 已迁稳 | admin-extra / index.mjs register/login |
| v1.3.47 | 编辑精灵真预读（GIF/声音/六维真值）+ 仪表盘 2 KPI（今日答题/注册）+ 在线人数 Math.max(1,real) | admin-extra / admin.js openAdminPetEdit |
| v1.3.48 | 7 角色后台审核流（teacher/homeroom/principal/edu-official pending）+ 知识天梯纳入今日答题统计 | admin-extra 8 endpoint + admin.js 7 tab |
| v1.3.49 | 7 路真并发 audit + 双 boot fix + 重复路由 _v132_disabled + admin 大美化（4 档阴影/7 角色独立色/dark mode 深化）| admin.js boot/admin.css 360 行 |
| v1.3.50 | dedupe id 同步真修（lastDupId 跨循环跟踪，v1.3.40 回归终结） | knowledge-ladder.mjs:1062-1159 |
| v1.3.51 | 沈喆 prompt 模板 store + 5 endpoint + answer 3 道防线（id→fingerprint→HMAC）+ 韩明 admin prompt 编辑器 UI | store/prompt-templates.mjs + admin.js 343 行 |
| v1.3.52 | GET prompt-templates self-heal seed + "题目不存在"文案改"题目状态异常" | admin-extra:1682 |
| v1.3.53 | 5 路真并发：A 前端真发 fingerprint+answerToken / B hidden 410 GONE 双路径 / C 全局模板可编辑+紫粉 GLOBAL badge + 修字段错位 content→template | 跨 5 角色 |

---

## 二、知识天梯祖传 P0 谱系（v1.3.x 第 5 轮治本）

**"题目不存在或已下线"是本路由的 P0 回归之王**：

| 轮次 | 版本 | 触发 | 修法 | 命运 |
|---|---|---|---|---|
| 1 | v1.3.22 | MySQL 模式 /answer 查 JSON bank | 多源查找 (MySQL + JSON) | OK |
| 2 | v1.3.33 | DeepSeek 反复同题 | prompt 加禁重复 + 入库 dedupe | OK |
| 3 | v1.3.35 | dedupe 返 dup.id 但 newRecord.id 没同步 | newRecord.id = dup.id | v1.3.40 回归 |
| 4 | v1.3.40 | 加 retry 循环 continue 时没同步 newRecord.id | 漏写 | v1.3.50 修 |
| 5 | v1.3.50 | retry exit 后 fallback 检测错用 newRecord.id | 引入 lastDupId 跨循环 | OK |
| 6 | **v1.3.51-53 治本** | hidden 题 / 模式切换 / 缓存失效 边界 | fingerprint+HMAC 三道防线 + 410 GONE + 全局模板可编辑 + admin csrf + 字段契约 | **闭环** |

### 防御铁律（v1.3.53 落地 + memory 第 16/19/20 坑）

1. 任何动 /answer 提交必须 grep `fingerprint.*answerToken.*body` 真发
2. 任何动 hidden/status/rejected 必须 410 vs 400 区分 + toast 分支
3. 任何 admin API 字段必须前后端同 schema 常量（禁手抄）
4. server .mjs 改完必须重启（NG 第 5 坑反复触发）
5. 任何 retry/dedupe 必须配套端到端 fingerprint+answerToken 测

---

## 三、admin 大改造产出

### 7 角色后台
- 学生 / 学科老师 / 班主任 / 校长 / 家长 / 教育局 / 平台管理员 — 7 独立 tab + 7 不同主题色（青蓝/紫/浅蓝/金/翠/深紫/红）
- 4 类身份角色（teacher/homeroom/principal/edu-official）注册 → verifyStatus='pending' → admin 审核流（单/批量通过/拒绝 + 填理由）
- pending 用户登录 403 + 友好提示
- audit 操作日志 tab

### 装备管理 11 档品质
- white→green→darkgreen→blue→darkblue→purple→darkpurple→yellow→darkyellow→red→darkred
- 7 endpoint + admin 「🗡️ 装备管理后台」+ 实时预览 + roll 工具（概率梯度 50%→0.2%）+ base64 图标上传
- 旧 5 档 lazy 映射兼容、用户端装备名按品质染色
- "管理员后台上传即迭代"框架成熟

### 真支付架构（v1.3.45 → 完整）
- 3 provider (wechat/alipay/apple-iap) 配置 + 沙箱/生产 toggle + 敏感字段 mask
- 订单 audit 完整（pending/paid/refunded/failed）+ 退款 + 标已付
- 3 callback STUB 框架（CSRF 已豁免 `/api/payment/callback/*`）
- 等 NG 提供凭证接 SDK

### admin 美化（叶澜 v1.3.49+53）
- 4 档阴影（subtle/soft/medium/strong）
- 4 档圆角（input 8 / card 12 / modal 20 / pill 999）
- 双微动曲线（ease-out + ease-spring）
- 二级配色 4 套（青蓝学习 / 金黄成就 / 翠绿健康 / 粉橘提醒）
- 7 角色独立视觉身份（[data-role] 选择器）
- KPI 卡 v2（mono nums / sparkline / 进度环 / hover translateY）
- 表格 sticky head / modal scale 入场 / 红点 pulse / dark mode 深化
- 紫粉 GLOBAL badge / 翠绿 SUBJECT-SPECIFIC badge / 橙黄 warning-orange toast

### Prompt 模板编辑器（NG 核心新需求）
- store/prompt-templates.mjs CRUD + 历史 30 版本 + 4 层匹配优先级 (subject+bucket→subject→bucket→兜底)
- 5 endpoint：列表/详情/PATCH/reset/test
- 全局模板 (scenario=knowledge-ladder, subject=null, ageBucket=null) seed 默认 + GET self-heal seed 双保险
- admin 编辑器：hero 条 + 🌐 GLOBAL/🎯 SUBJECT 双 badge + textarea 行号 + 5 变量 pill 一键插入 + 历史 modal + diff + 测试发一次 + 保存 toast + 800ms 自动 refetch

---

## 四、4 个新坑入册（v1.3.46-53 跨期）

### 第 15 坑 — admin.js csrf 漏配
v1.3.46 暴露：admin.js api() 不发 x-csrf-token → admin 所有写 403。修法 ensureCsrfToken + 自动注入 + 403 重试。

### 第 16 坑 — todayDateKey 配对
v1.3.46 暴露：天梯今日 0/10 永远不变。修法 写入端同步 progress.todayDateKey = todayKey。**任何 todayXxx 字段必配套 dateKey**。

### 第 17 坑 — 配额提升前端不刷
v1.3.46：会员升级后不刷次数 + 已购档按钮不灰。修法 升级后 await /api/me + _klRefreshQuestProgress + 重渲染卡片。**任何 mutate 配额必触发上下文重渲**。

### 第 18 坑 — mount 滞后 vs Windows 真实
反复触发：sandbox bash `wc -l` 看到旧版本，Read/Edit 走 Windows 是真权威。**Agent trust Read/Edit，不信 bash node --check 报截断**。

### 第 19 坑 — 7 Agent 并发派工
v1.3.48：NG 批评 PM 把 7 角色任务合并成 1 Agent。规则：**任务跨 ≥2 角色 → 真拆派；跨"后端+前端+CSS+QA" → 至少 3 Agent 并发**。

### 第 20 坑 — 前后端字段名契约
v1.3.53：admin.js 发 `body: { content }`，后端读 `body.template` → 保存全断。修法 前后端必须同 schema 常量，禁手抄。

### 第 21 坑 — 并发 Agent 读写同一文件 mount 假覆盖
v1.3.49：林墨 Agent 报告 admin.js 被覆盖到 230 行，实际是 mount 滞后假象。规则：**并发 Agent 读同一文件时优先信 Read 工具，不信 bash wc -l**。

---

## 五、v1.5 backlog

| 优先级 | 项 | 责任人 |
|---|---|---|
| P0 | 真支付 SDK 接入（需 NG 提供凭证）| 韩明 |
| P0 | OAuth 第三方登录（微信/支付宝/苹果） | 沈喆 |
| P1 | 班主任/校长/教育局**专属 dashboard**（多班对比/多校对比/落后预警） | 林墨+叶澜 |
| P1 | 学习路径 admin tab 真实现（后端 CRUD 早落，前端只缺） | 林墨 |
| P1 | teacher 教授班级多对多管理 | 韩明 |
| P1 | 用户端"待审核/已拒绝"页面（后端 verify-lookup/resubmit 已 ready，前端缺） | 许斌 |
| P2 | sidebar 补 4 tab：schools/education-bureaus/membership/ladder-questions | 韩明 |
| P2 | 装备强化/重铸/分解 | 陆衡 |
| P2 | 站内信/系统公告（v1.0 邮局已有路由） | — |

---

## 六、NG 验收总 checklist（v1.3.53 上线前）

1. 重启 server + Ctrl+Shift+R
2. 前台首页 → console 无 SyntaxError，所有 view 正常
3. admin 任一写操作 → 不再 403
4. admin → 「🗡️ 装备管理后台」→ 11 档品质新增/编辑/roll
5. admin → 编辑用户精灵 → 真显示动态 GIF + 静态图 + 🔊 叫声 + 六维真值
6. admin → 仪表盘 → 在线用户 ≥ 1 + 今日答题 + 今日注册 KPI
7. admin → 「DeepSeek 统计」→ 看到全局 prompt 模板（🌐 GLOBAL badge）→ 改文本 → 保存 → toast "✅ 已生效"
8. admin → 「AI 题审核」→ DeepSeek 新出题 status='pending' 立刻显示 → 通过/拒绝
9. admin → 注册审核 tab → pending 用户单/批量审 + 红点 pulse + 操作日志记
10. 7 角色 tab → 各独立色彩身份 + 批量操作 / 任命班主任 / 校长 / 绑定孩子
11. 知识天梯 → 答题不再"题目不存在"，hidden 题 → 橙黄 toast "已被管理员下架"
12. 排行榜 → 切班级/年级/世界 + 本周/月/总 → 至少自己一行
13. 首页雷达图 → "逻辑 X%" 完整可见
14. dark mode toggle → 切换记忆 + 图表重绘配色

**14 项全过 → v1.3.53 Go ship。v1.4 完整收官，进入 v1.5。**

---

## 七、本会话产出密度

- **19 轮 hotfix**（v1.3.35 → v1.3.53）
- **2 次大并发**（5 路 + 7 路 + 5 路）
- **4 个新坑入册**（第 15-21 坑，跨 8 版本）
- **7 个新文件**（store/prompt-templates / payment-providers / redis-client / iso-week / admin-equipment / admin-orders / payment-callbacks）
- **15+ admin tab**（dashboard + users + verify + 7 角色 + classes + schools + edu-bureau + equipment + sets + 11档装备 + aireview + deepseek + payments + orders + membership + audit）
- **3 release note + HANDOFF v8**

下一轮 Claude 接手凭本文档 + HANDOFF v8 + 21 坑全表可秒续 v1.5。

PM 张策本会话收官。
