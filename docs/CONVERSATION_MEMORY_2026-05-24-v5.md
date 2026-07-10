# Pet Paradise 会话记忆 — 2026-05-24 v5（第 5 轮）

> 本轮是 v1.3.0 ship 之后的"二次推进"。NG 一口气把 v1.3.0 留下的全部已知降分项分给 6 角色 + PM 闭环。
> 上一轮记忆见 `CONVERSATION_MEMORY_2026-05-24-v4.md`（v1.3.0 ship）。

---

## 1. NG 本轮决策（一句话集）

| 决策 | 内容 |
|---|---|
| D 全推 | "全部角色推进，不挑不选"——所有 6 个 in_progress 都开 |
| `DEEPSEEK_API_KEY` 已填 | `.env` 实配，沈喆联调可以走真链路 |
| 知识天梯立刻开放 | 不等周六，PM hotfix（`isLadderOpen()` line 109 short-circuit）已落地 |
| math G7+ 真初中题面优先 | 柯林独立负责，v1.3.0 题面退化必修 |
| MySQL 迁移设计但不切换 | 陆衡只产出 schema + 脚本，v1.3.1 仍走 JSON store |
| 班级 CRUD 后端 + 前端同时推 | 韩明做后端，叶澜接前端 |

---

## 2. 6 Agent + PM 全推

| Agent | 角色 | 本轮任务 | 状态 |
|---|---|---|---|
| 沈喆 | A1 DeepSeek | 真实联调 + 日志 + 修 bug | in_progress |
| 韩明 | A2 admin 后端 | 45 条装备模板预填 + 班级 CRUD | in_progress |
| 陆衡 | A3 装备/题库 | 题库 MySQL schema + 迁移脚本（不切换） | in_progress |
| 叶澜 | A4 用户端 UI | 排行榜本周/月 + 班级前端 + UI polish | in_progress |
| 许斌 | A5 admin 前端 | lastActiveAt 中间件 + onlineUsers 升级 | in_progress |
| 柯林 | A6 QA + 后端 | math G7+ 真初中题面 + bug 巡查 + 3 文档 | **completed**（本会话） |
| 张策 | PM | 集成 6 Agent + 写 v1.4.0 记忆 | pending（等 5 Agent 收齐） |

---

## 3. PM hotfix（本轮已落地）

| Hotfix | 文件 | 行号 | 内容 |
|---|---|---|---|
| 天梯立刻开放 | `server/routes/knowledge-ladder.mjs` | 109 | `if (process.env.DEEPSEEK_API_KEY && process.env.DEEPSEEK_API_KEY.trim()) return true;` |
| 注：v1.4 ship 前需移除这个 short-circuit，回归"每周六开放" | | | |

---

## 4. 柯林本轮交付（本会话）

### 4.1 game-logic.mjs 修改
- line 1488 之前（templateFactories 结尾）追加 **6 个新 G7+ math kind**：
  - `math-fraction-g7` — 异分母分数加法 + 化最简
  - `math-equation-g7` — 一元一次方程 `ax + b = c`
  - `math-equation-system-g8` — 二元一次方程组
  - `math-pythagoras-g8` — 勾股定理（勾股数表）
  - `math-quadratic-g9` — 一元二次方程因式分解
  - `math-volume-g7` — 体积（长方体/正方体/圆柱三选一）
- 全部用 `ctx.{a, b, c}` 算式生成，不依赖 word 池
- 反向出题保证整数解，干扰项有教育价值

### 4.2 math.json 修改
- 6 条 G7+ template 全部切到新 kind
- 每条补 `knowledgePoint` 字段
- 新增 `equation-system-g8` / `volume-g7-basic` template
- 替换 `geometry-g8-similar` → `geometry-g8-pythagoras`（kind: `math-pythagoras-g8`）

### 4.3 kind-to-knowledge-point.mjs 修改
- 文件尾部 6 条新映射

### 4.4 bug 巡查结果（柯林）
- knowledge-ladder.mjs DEEPSEEK short-circuit（line 109）— **Pass**
- index.mjs register 4 routes（equipment / admin-extra / knowledge-ladder / leaderboard）— **Pass**（line 2840-2844）
- sw.js CACHE_VERSION — **Pass**（v1.3.0 当前，ship 前需 bump 到 v1.3.1）
- 4 个 route 的 export — **Pass**（全部 `registerXxxRoutes` 命名 + default export）
- normalize.mjs db schema 集中初始化 — **Warn**（route 内 lazy init 覆盖了写路径，不阻塞 ship，建议 v1.4 集中加 `db.equipmentItems / knowledgeLadderQuestions / classes`）

### 4.5 3 份文档落盘
- `docs/V1_3_1_GO_NOGO_2026-05-24.md`
- `docs/ADR-math-g7-real-junior-templates-2026-05-24.md`
- `docs/CONVERSATION_MEMORY_2026-05-24-v5.md`（本文件）

---

## 5. v1.3.1 预期评分

| 项 | v1.3.0 | v1.3.1 预期 |
|---|---|---|
| 总分 | 96 / 100 | **98-100 / 100** |
| math G7+ 真初中题面 | 60 | 100 |
| DeepSeek 真实联调 | 70 | 95 |
| 装备模板空 | 70 | 100 |
| 班级前端 | 60 | 100 |
| 排行榜周月维度 | 80 | 100 |

---

## 6. 下个会话交接（v1.4.0 准备）

下一个新 Claude 接手时必读：

### 必读
1. `HANDOFF_NEW_SESSION_v6.md`（仍是权威入口）
2. `docs/V1_3_1_GO_NOGO_2026-05-24.md`（本轮 ship checklist）
3. `docs/ADR-math-g7-real-junior-templates-2026-05-24.md`（math G7+ 改动背景）
4. 本文件（CONVERSATION_MEMORY_2026-05-24-v5.md）

### v1.4 待办（PM 张策已知）
- 取消 `DEEPSEEK_API_KEY` short-circuit，回归"每周六开放"
- 题库 MySQL 切换 + 灰度（陆衡设计已完成）
- normalize.mjs 加 `db.equipmentItems / db.knowledgeLadderQuestions / db.classes` 集中初始化
- 补 `math-trig-g9` / `math-function-g8`
- DeepSeek 联调结果缓存层
- v1.3.1 ship 前 sw.js bump CACHE_VERSION 到 `pp-v1.3.1-2026-05-24-real-junior-math`

### v1.4 候选（NG 待决策）
- 多人对战 PvP
- 家长端 App
- 知识图谱可视化前端（v1.2 完成 Go-Light 只走后端）
- 等级天梯赛季制

---

## 7. 项目状态总览

- **代码体积**：server/game-logic.mjs 现约 1660 行；index.mjs 约 2858 行
- **题库 kind 总数**：v1.2.0 有 65 个 → v1.3.1 加 6 个 = **71 个 templateFactory kind**
- **knowledge-graph 映射**：v1.2.0 有 65 条 → v1.3.1 加 6 条 = **71 条 kindToKnowledgePoint**
- **route 文件**：6 个核心 + 4 个 v1.3.0 新 = **10 个 routes/*.mjs**
- **文档**：截至 v1.3.1 共约 30 份 docs/
