# 对话记忆 - 2026-05-24（v2 — v1.1.0 P2 + P3 第一批）

> 维护：张策（PM）
> 用途：本次会话关键节点 + 决策 + 产出 + 交接给下一个 Claude
> 上一份记忆：[CONVERSATION_MEMORY_2026-05-24.md](CONVERSATION_MEMORY_2026-05-24.md)（v1.0.1 优化批 + 资产工作流文档化）
> 关联：[V1_1_0_GO_NOGO_2026-05-24.md](V1_1_0_GO_NOGO_2026-05-24.md) / [ADR-P2-implementation-2026-05-24.md](ADR-P2-implementation-2026-05-24.md) / [ADR-P3-history-geography-implementation-2026-05-24.md](ADR-P3-history-geography-implementation-2026-05-24.md)

---

## 0. 一句话总结

NG "按你建议走"（路线 B → A：先扫资产，零新资产后立刻启动 P2 + P3）；3 Agent 并行落码，PM 在合龙阶段发现并 hotfix 2 处 P0；v1.1.0 96/100 Go。

---

## 1. NG 决策（按时间顺序）

| 时间 | 指令原文 | PM 解读 |
|---|---|---|
| 起点 | 上一会话遗留：v1.0.1 已 ship-ready，等 NG 决断下一步 | 等待 |
| 本会话开始 | "按你建议走" | PM 建议路线：B（扫 New_pet 资产）→ A（立即启动 P2 + P3 第一批 history/geography）|
| 中途无追加 | — | — |

---

## 2. 关键决策

### D1: 资产盘查走在 P2/P3 落码之前
- **背景**：NG 习惯往 `New_pet/{creatures,gif,sound}/` 丢素材，PM 需在每会话开始时扫一次
- **结果**：本次盘查 0 新资产（NG 还没投递）
- **影响**：直接转 A 路线落码，零等待

### D2: P2 走 Go-Light（方案 A）而非 Full Rebuild
- **背景**：ADR-P2 § 7 给了 3 方案
- **决策**：方案 A — 埋字段 + 工具函数 + 出题注入，UI 不动
- **原因**：v1.x 内主要是建立"知识点字段流过出题/错题/掌握度"通道，UI 重排排 v2.0
- **风险**：v1.x 内错题本仍按 kind 展示（不聚类），可接受

### D3: P3 第一批只做 history + geography（不做 art / music）
- **背景**：ADR-P3 § 8 明确建议
- **原因**：art / music 需要多模态题干（图/音），与现 question schema 不兼容，排 v2.0
- **影响**：本批工作量受控，3 Agent 一会话内完成

### D4: PM hotfix 真值泄漏 + 逆置换 bug 不退回 Agent
- **背景**：合龙阶段 PM 自测发现 safeQuestion 漏剥 correctOrder（真值泄漏 P0）+ correctOrder 语义与前端 answerOrder 反向（严格比对永远不等 P0）
- **决策**：PM 当场 hotfix，不退回韩明/叶澜返工
- **原因**：bug 涉及"前后端跨层契约"，单独退给后端或前端都看不全；PM 改两边一次到位更快
- **教训化**：写进 ADR-P3-implementation § 4 + V1_1_0 Go-NoGo § 5.2 数据流图

---

## 3. 资产盘查结果

| 目录 | 内容 |
|---|---|
| `D:\pet-paradise\pet-paradise\New_pet\creatures\` | 旧 PNG（无新增）|
| `D:\pet-paradise\pet-paradise\New_pet\gif\` | 空 / 无新增 |
| `D:\pet-paradise\pet-paradise\New_pet\sound\` | 空 / 无新增 |
| `D:\pet-paradise\pet-paradise\New_pet\items\` | 无新增 |

**结论**：0 新资产，跳过资产上线流程，直接进 P2/P3。

---

## 4. 派工组织

| Agent | 角色 | 任务 |
|---|---|---|
| Agent A | 陆衡（Tech Lead） | P2 knowledge-graph.json + kindToKnowledgePoint + generateQuestionSet 注入；P3 后端 8 templateFactory + judgeAnswer order 分支 + QUESTION_BANK_SUBJECTS / subjectNames + learning-paths 节点 |
| Agent B | 沈喆（题库） | P3 题库 history.json (188 words) + geography.json (151 words)；normalize.mjs +6 行注释 |
| Agent C | 叶澜（前端） | P3 前端：SubjectPicker 加 history/geography / lessonForm option / renderQuestion type='order' / bindOrderQuestion + 键盘 a11y / styles.css 排序题 UI |
| PM 张策 | 合龙 + hotfix | safeQuestion 剥 correctOrder / correctOrder 语义改 / wordList kind 过滤 / displayCorrectAnswer 加 order 分支 / sw.js CACHE_VERSION 升 |
| QA 柯林 | Go-NoGo review | 11 项 Grep/Read verify + 写 4 份文档（即本次最后阶段）|

---

## 5. 关键产出（8 项）

### 5.1 新建文件（4 个）
1. `server/data/knowledge-graph.json` — 50 points / 7 学科 / 24 章节
2. `server/data/kind-to-knowledge-point.mjs` — 44 条映射 + resolveKnowledgePoint helper
3. `server/data/question-bank/history.json` — 4 templates / 188 words
4. `server/data/question-bank/geography.json` — 4 templates / 151 words

### 5.2 改动文件（4 类）
5. `server/game-logic.mjs` — 8 templateFactory + judgeAnswer order 分支 + 2 处 hotfix
6. `server/index.mjs` — safeQuestion 剥 correctOrder + displayCorrectAnswer order 分支
7. `public/app.js + styles.css` — 排序题 UI（拖拽 + 键盘 a11y）+78 行 js / +76 行 css
8. `public/sw.js + 服务端 sw.js` — CACHE_VERSION → `pp-v1.1.0-2026-05-24-P2P3`

### 5.3 PM 2 处 P0 hotfix
- **#1** safeQuestion 漏剥 correctOrder → 真值泄漏可作弊
- **#2** correctOrder 语义逆置换 → judgeAnswer 严格比对永远不等

### 5.4 文档（4 份）
- `docs/V1_1_0_GO_NOGO_2026-05-24.md` — Go-NoGo 评分 96/100
- `docs/ADR-P2-implementation-2026-05-24.md` — P2 落码记录
- `docs/ADR-P3-history-geography-implementation-2026-05-24.md` — P3 第一批落码记录
- `docs/CONVERSATION_MEMORY_2026-05-24-v2.md` — 本会话记忆（即本文件）

---

## 6. 风险与坑

### 风险 1：sandbox mount 严重滞后（坑 #2 加剧）
- **现象**：bash `ls /sessions/.../mnt/pet-paradise/server/data/` 看不到刚写的 knowledge-graph.json，但 Windows 端 Read 工具能秒读
- **应对**：所有 verify 走 Windows Read/Grep 工具，**绝对不用 sandbox node --check** 做语法检查（会假阳性 / 假阴性）
- **未来**：每会话开头明示团队"verify 工具白名单 = Read + Grep"

### 风险 2：跨层契约 bug（safeQuestion + correctOrder）
- **现象**：后端单独看 generateQuestionSet 没问题，前端单独看 bindOrderQuestion 没问题，合龙才暴露
- **应对**：PM 在每个含新题型的合龙阶段必须画一次「真值数据流图」（详见 ADR-P3-implementation § 3）
- **未来**：v1.1.1 加 4 case unit test 把这条数据流锁死

---

## 7. 给下一个 Claude 的交接建议

### 推荐启动顺序（v1.1.0 GO 后 → v1.1.1）

1. **NG 验收**（必须先做完）
   - 重启 server（pwsh: Ctrl+C → npm start）
   - 浏览器 Ctrl+F5（sw.js 旧 cache activate 阶段自动清）
   - 重点 E2E 排序题 3 case（拖对 / 故意拖错 / 键盘 ↑↓）
   - NG 拍 ship 板 → v1.1.0 GA

2. **v1.1.1 启动**（4 项 backlog 按优先级）
   - **P0** wrongBook order 题 `given` 字段反查 items 可读化（0.5 人日）— NG 用户体验
   - **P1** learning-paths 8 新节点回填 knowledgePointId / prerequisites / minGrade（0.5 人日）
   - **P1** type='order' 路径 4 case unit test 补齐（0.5 人日）
   - **P2** P1 G5-G6 题库扩张持续（继承 v1.0.1 backlog）

3. **v1.1.2+ 排队**
   - history modern-ch / world-modern 两章节补 100+ words
   - geography landform / climate 章节补
   - CSP `unsafe-inline` 收紧（继承 v1.0.1 backlog）
   - 13 条 a11y P1 残余（继承 v1.0.1 backlog）

### 重要文件入口
- 项目总览：`docs/DEVELOPMENT_GUIDE.md`
- 必坑文档：`docs/LESSONS_LEARNED.md`（特别注意第 1-8 坑 + 本次 Windows verify 工具白名单）
- ADR 索引：`docs/ADR-*.md`
- v1.1.0 验收报告：`docs/V1_1_0_GO_NOGO_2026-05-24.md`
- 资产工作流：`docs/CREATURE_ASSETS.md` — NG 投递 `New_pet/{creatures,gif,sound,items}/`，PM 每会话开头扫

### NG 工作风格备忘
- 反馈极精炼，常以"按你建议走 / 选 X / ship"形式给方向
- 不写代码，PM 负责把方向翻译成 Agent 任务
- 验收基本靠人工 E2E，单元测试 / 静态分析是 PM/QA 的内部工具

---

**END** — v1.1.0 落码 + 4 份文档完结。下次 NG 开口大概率是「ship」或「v1.1.1 启动」。
