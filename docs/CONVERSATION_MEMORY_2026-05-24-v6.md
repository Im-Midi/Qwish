# Pet Paradise 会话记忆 — 2026-05-24 v6（第 6-35+ 轮，v1.3.0 → v1.3.35）

> 本轮是史上最长的一次对话：v1.3.0 ship 后 NG 边测边反馈，PM 一路推到 v1.3.35。
> 上一轮记忆见 `CONVERSATION_MEMORY_2026-05-24-v5.md`（v1.3.1 时写）。本文件接 v5 之后所有内容。

---

## 1. NG 本轮关键决策（按时间）

| 时间点 | 决策 | 影响 |
|---|---|---|
| v1.3.2 启动 | "全部并行推进，3 bug + 5 新需求一起干" | 韩明+沈喆+叶澜 3 路并发 |
| v1.3.3 | "天梯还是不开放" → PM 翻代码 → 找到根因缺 dotenv | feedback-dotenv-not-loaded 落档 |
| v1.3.6 | "ladder 还是关着" → 双保险 DEEPSEEK_API_KEY 配置即开 | v1.4 ship 前要回归周六规则 |
| v1.3.11 | "DeepSeek 出题不分年龄段" | prompt 拆 4 学段 |
| v1.3.14 | "MySQL 我装好了" → NG 切到 MySQL 模式 | DATA_STORE=mysql in .env |
| v1.3.19 | "路径报 D:\D:\..." | Windows 路径规范化坑 |
| v1.3.24 | "天梯刷新进度没了" → MySQL 模式 user.knowledgeLadder 顶层不持久化 | 嵌 learning.knowledgeLadder 兜底 |
| v1.3.28 | "做一次全项目 audit" | 7 角色并行 audit + 柯林收官 98/100 |
| v1.3.30 | "陆衡列的 12 漏失字段必须解决" → v1.4 P0 启动 | users.meta JSON 列收 19 字段 |
| v1.3.32 | "启动报 Unknown column meta" | 第 11 坑：fallback try/catch + flag |
| v1.3.33 | "天梯题目老重复" | prompt 禁重复 + 入库 dedupe |
| v1.3.35 | "刷新天梯报题目不存在" | dedupe id 同步规则修 |

---

## 2. PM hotfix 全清单（第 1-35 轮）

按 #N 编号 ↔ 任务列表对照（具体每轮 grep 证据见 `docs/V1_3_28_AUDIT_REPORT_2026-05-24.md` §1）：

| # | 版本 | 一句话 | 文件证据 |
|---|---|---|---|
| 1-6 | v1.3.0 | 6 Agent 装备/admin/天梯/排行/UI/QA 并行 | game-logic.mjs / admin-extra.mjs / knowledge-ladder.mjs |
| 7-12 | v1.3.1 | 7 角色全推：DeepSeek 真联调 / 装备 45 模板 / MySQL schema / 周月排行 / lastActiveAt / G7+ 真题面 | 6 个 ADR 文件 |
| 13-15 | v1.3.2 | 野外 PK target / 仓库装备栏挂载 / 会员 V1V2V3 / 天梯按年龄 / 装备折叠 ⚔ | membership.mjs 落码 |
| 16 | v1.3.3 | **缺 dotenv**（package.json + index.mjs line 5） | feedback-dotenv-not-loaded |
| 17 | v1.3.4 | 野外 PK guardTimer 8s | app.js playBattleTurns |
| 18 | v1.3.5 | 会员卡片文案 + dotenv 提示 | membership.mjs plans |
| 19 | v1.3.6 | 天梯双保险开放 | isLadderOpen line 109 |
| 20 | v1.3.7 | DeepSeek URL/model 修 + 前端解构 | knowledge-ladder.mjs DEEPSEEK_API_URL |
| 21 | v1.3.8 | 天梯选项字母 ABCD + 卡片样式 | app.js 天梯 render |
| 22 | v1.3.9 | deepseek-chat 回滚 + tier 徽章 | model: 'deepseek-chat' |
| 23 | v1.3.10 | response_format json_object 严格 schema | knowledge-ladder.mjs |
| 24 | v1.3.11 | prompt 4 学段 + 120 OGG 全量 | public/assets/creatures/cry/*.ogg |
| 25 | v1.3.12 | knowledge_ladder MySQL 专门表 | server/store/knowledge-ladder-mysql.mjs |
| 26 | v1.3.13 | 装备 toggle 状态 + 属性应用 | game-logic.mjs equipment bonus |
| 27 | v1.3.14 | MySQL 本地搭建指南 | docs/ETL_JSON_TO_MYSQL.md |
| 28 | v1.3.15 | stat-pill bonus +N | app.js line 1055 |
| 29 | v1.3.16 | tooltip 翻转 + 角标 bonus | app.js line 4603 |
| 30 | v1.3.17 | 99/100 png cache buster + .env.example | sw.js CACHE_VERSION bump |
| 31 | v1.3.18 | npm script Windows 兼容 | package.json scripts cross-env |
| 32 | v1.3.19 | **D:\D:\ 路径双前缀 bug** | scripts/setup-mysql.mjs path.normalize |
| 33 | v1.3.20 | generateQuestionSet items.join + 无题型返空 | server/store JSON store |
| 34 | v1.3.21 | MySQL 模式登录密码错 | scripts/reset-mysql-password.mjs |
| 35 | v1.3.22 | reset-password 工具 + 天梯 answer 404 容错 | knowledge-ladder.mjs answer |
| 36 | v1.3.23 | 能力值空圆球 bug | app.js stat-base |
| 37 | v1.3.24 | **MySQL 天梯进度不持久化 → 嵌 learning** | knowledge-ladder.mjs line 196 |
| 38 | v1.3.25 | /status 读 learning 嵌套 + loading + 重试 | knowledge-ladder.mjs line 554/607 |
| 39 | v1.3.26 | GIF 全量重映射 120 张 | public/assets/creatures/anim/ |
| 40 | v1.3.27 | 已进化挑战遭遇即消耗 | index.mjs line 1430-1432 |
| 41 | v1.3.28 | 会员 MySQL 持久化（嵌 profile） + 7 角色 audit + 柯林 98/100 | membership.mjs line 100 + V1_3_28_AUDIT_REPORT.md |
| 42 | v1.3.29 | 天梯按钮渐变闪烁动画 | styles.css btn-ladder shimmer |
| 43 | v1.3.30 | **v1.4 P0**：users.meta JSON 19 字段 + admin C1/C2/C3 + 装备 CSS + insertQuestion 明细 + 推荐/排行 v2 | mysql-store.mjs line 108-145 + setup-mysql.mjs ensureColumn meta |
| 44 | v1.3.31 | 排行榜 fallback + 诊断 | leaderboard.mjs |
| 45 | v1.3.32 | **meta 列缺失 fallback（第 11 坑）** + DeepSeek prompt 升级 | mysql-store.mjs line 226-250 |
| 46 | v1.3.33 | prompt 禁重复 + 入库 dedupe + 清理脚本 | knowledge-ladder.mjs prompt + scripts/cleanup-duplicate-ladder.mjs |
| 47 | v1.3.34 | 装备库智能按钮 + 查学习副本 | app.js |
| 48 | v1.3.35 | 修题目不存在（dedupe id 不一致） + CACHE_VERSION bump | knowledge-ladder.mjs + sw.js |

---

## 3. 本会话 NG 反馈中发现的 bug 总清单

| Bug | 现象 | 根因 | 修复轮 |
|---|---|---|---|
| 天梯永远不开放 | 前端显示 "未开放" | package.json 没 dotenv + index.mjs 没 import → DEEPSEEK_API_KEY 是 undefined | v1.3.3 |
| 野外 PK 卡死 | target is not defined | playBattleTurns 签名缺 target | v1.3.2 |
| 仓库点精灵无装备栏 | UI 缺 mount | renderWarehouse 没挂 equipment-mount | v1.3.2 |
| DeepSeek 调用 404 | URL/model 错 | 旧 SDK url | v1.3.7 |
| 选项不是 ABCD | 字母乱 | 前端字典 key | v1.3.8 |
| DeepSeek JSON 解析失败 | 偶尔返自然语言 | response_format 没设 | v1.3.10 |
| 出题不分年龄 | 6 岁出微积分 | prompt 没 age 分段 | v1.3.2 + v1.3.11 |
| MySQL 装好启动失败 | npm script 不兼容 Windows | scripts 没用 cross-env | v1.3.18 |
| D:\D:\ 双前缀 | path 拼接 bug | setup-mysql.mjs path.join + 绝对路径 | v1.3.19 |
| generateQuestionSet 报错 | items 是空数组 .join 报 | 无题型时未守护 | v1.3.20 |
| MySQL 模式登录失败 | 密码 hash 不对 | password_hash 字段写入差异 | v1.3.21 |
| 能力值显示空圆球 | UI 渲染 0 | stat-base CSS 默认值 | v1.3.23 |
| **天梯进度刷新没了** | MySQL 模式重启数据丢 | user.knowledgeLadder 顶层不在 mysql 列里 | v1.3.24 嵌 learning |
| 天梯 /status 仍读旧 | status 读顶层 | 读取路径未同步 | v1.3.25 |
| 已进化挑战可无限刷 | 没消耗计数 | 遭遇时不 +1 | v1.3.27 |
| 会员升级 MySQL 不持久化 | 同样顶层字段坑 | 嵌 profile.membership | v1.3.28 |
| **MySQL 启动 Unknown column meta** | 没跑 setup | mysql-store INSERT 默认带 meta | **v1.3.32 fallback（第 11 坑）** |
| DeepSeek 题目重复 | 缓存 hit 同 id | prompt 没禁重复 + 没入库 dedupe | v1.3.33 |
| 天梯报题目不存在 | dedupe 后 id 不一致 | id 同步规则修 | v1.3.35 |

---

## 4. v1.4 backlog（35 轮收尾时的剩余）

### P0（v1.4 必做）
1. admin 商城真支付接入（韩明）— 当前全 STUB
2. DeepSeek dailyCallCount 迁 Redis（沈喆）— 当前内存 Map 重启清零
3. 题库 dedupe 全量重扫（沈喆）— 历史脏数据
4. 排行榜本周/月真算法（林墨）— 当前粗算

### P1
- 题库 MySQL 切换 cutover（陆衡 schema 已就绪 v1.3.1）
- admin 题目人工审核流（DeepSeek 题目上下架）
- 装备套装 set bonus（v1.3.14 设计未启）
- 排行榜班级维度（叶澜）
- classes / educationBureaus 建表

### P2
- 站内信 / 系统公告
- 装备强化 / 重铸 / 分解
- 学习路径推荐算法升级
- 移除 isLadderOpen DEEPSEEK_API_KEY short-circuit，回归"每周六开放"

---

## 5. 评分变迁

| 版本 | 总分 | 大事 |
|---|---|---|
| v1.3.0 | 96/100 | 6 Agent 大集成 |
| v1.3.1 | 98/100 | 7 角色全推 |
| v1.3.2 | 98/100 | 3 bug + 5 需求 |
| v1.3.3-27 | 98/100 | 25 轮密集小修 |
| v1.3.28 | **98/100 Go**（柯林 AUDIT 权威） | 7 角色 audit + 5 路径串测 PASS |
| v1.3.29-35 | 维持 98/100 | v1.4 P0 80% 落码 + 第 11 坑 fallback |

---

## 6. 给下个 Claude 的话

- 必读 `HANDOFF_NEW_SESSION_v7.md`（v6 留作 v1.0.1 历史背景）
- 必读 `docs/V1_3_28_AUDIT_REPORT_2026-05-24.md`（98/100 评分依据 + v1.4 backlog 一手）
- 必懂第 11 坑：MySQL 加列时永远写 fallback + flag 缓存（详 `LESSONS_LEARNED_WINDOWS_DEV.md`）
- 必懂数据双轨：NG 已切 MySQL，但 JSON store 保留作回退（`DATA_STORE` 环境变量切换）
- 必懂 DeepSeek：deepseek-chat / max_tokens 2000 / json_object / 4 学段 prompt / 禁重复 + 入库 dedupe
- 不要 AskUserQuestion 弹窗（v6 第 9 坑），用 markdown A/B/C/D
- 任何 .env 变量改动前先 `grep dotenv package.json` 确认 dotenv 已加载

---

PM 张策 v6 记忆收笔。下个会话凭 HANDOFF v7 + 本文件 + AUDIT REPORT 即可秒接手。
