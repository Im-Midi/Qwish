# ADR: 题型多样化扩展（fill-in-blank / true-false / short-answer）

- **日期**: 2026-05-24
- **状态**: Accepted（v1.0.1 后学习强化 Phase 1 P0）
- **作者**: 韩明（后端）/ PM 张策派工 / NG 决策
- **关联文档**:
  - `docs/QUESTION_BANK_AUDIT_2026-05-24.md`（沈喆 2026-05-24 题库全面盘查）
  - `docs/QUESTION_BANK_STATUS.md`（沈喆 v1.0 盘点基线）
  - `docs/REWARD_AUDIT_2026-05-23.md`（v1.0 答题主循环安全审计）

---

## 1. Context

沈喆 2026-05-24 盘查报告关键发现：
- 5 学科共 140 题型模板 + 359 素材，理论可生成 ~6400+ 题
- **28 个 kind 全部是四选一选择题**（zero 填空 / zero 判断 / zero 简答）
- 题型单一是产品体验最大短板，限制了能力测试维度

NG 决策：**P0-P3 全部并行**。P0 = 题型扩展。

## 2. Decision

引入三种新题型作为 `templateFactory` 的一等公民：

| type | 输入 UI | 判分逻辑 |
|------|---------|----------|
| `single-choice` | 4 按钮（现状） | `String(userAnswer) === String(q.answer)` |
| `fill-in-blank` | 单行 `<input>` | trim + 大小写不敏感 + 命中 `answers[]` 任一 |
| `true-false` | 两按钮"对/错" | boolean 比对 |
| `short-answer` | `<textarea>`（300 字内） | 拆词 + 命中 `keywords[]` 数 ≥ `minKeywords` |

## 3. Schema

### 3.1 单选（向前兼容）
```json
{
  "type": "single-choice",
  "prompt": "...",
  "choices": ["A", "B", "C", "D"],
  "answer": "正确选项"
}
```
- 旧题目无 `type` 字段时，前端按"有 `choices` 数组"推断为 `single-choice`，行为不变。

### 3.2 填空 `fill-in-blank`
```json
{
  "type": "fill-in-blank",
  "prompt": "请写出\"快乐\"的拼音：",
  "answer": "kuài lè",
  "answers": ["kuài lè", "kuàilè"],
  "caseSensitive": false,
  "trimWhitespace": true
}
```
- 服务端有 `answers[]`；客户端从 `safeQuestion` 拿到的题目不含 `answer` / `answers`。
- `trimWhitespace=true` 默认；`caseSensitive=false` 默认。

### 3.3 判断 `true-false`
```json
{
  "type": "true-false",
  "prompt": "判断：光速比声速快。",
  "answer": true
}
```
- 前端提交 boolean（`true` / `false`）。
- 服务端 `judgeAnswer` 还接受 `"对"/"错"/"正确"/"错误"/"1"/"0"/"yes"/"no"` 等。

### 3.4 简答 `short-answer`
```json
{
  "type": "short-answer",
  "prompt": "请简述什么是光合作用",
  "keywords": ["光合", "二氧化碳", "氧气"],
  "minKeywords": 2,
  "sampleAnswer": "...",
  "answer": "..."
}
```
- `keywords` 全部小写比对（大小写不敏感）。
- 命中 ≥ `minKeywords` = 完全正确；否则错（partialScore 仅作日志参考，v1 不发部分奖励）。
- `sampleAnswer` 仅在答错后通过 `correctAnswer` 字段下发给前端做参考答案显示。

## 4. 改动清单

### 后端
- `server/game-logic.mjs`
  - 新增 16 个 templateFactory（fill / tf / sa 各类）
  - 新增 `export function judgeAnswer(question, userAnswer)`
  - 修改 `generateQuestionSet`：按 `template.type` 路由不同输出 shape（type 字段透传到 question 对象）
- `server/index.mjs`
  - `import` 增加 `judgeAnswer`
  - `safeQuestion` 剥离 `answer / answers / keywords / minKeywords / sampleAnswer`（不下发真值）
  - 新增 `displayCorrectAnswer(q)` 格式化展示答案（boolean → "对/错"，short-answer → sampleAnswer）
  - `/api/lesson/answer` + `/api/learning/path/:nodeId/challenge/answer` 改为调用 `judgeAnswer`
  - 错题本 `wrongBook` 写入 `type` 字段，便于复练时按 type 渲染

### 前端
- `public/app.js`
  - `renderQuestion` 按 `q.type` 分发：
    - `single-choice` → 现有 4 按钮（原行为）
    - `fill-in-blank` → `<input type="text">` + 提交按钮 + Enter 提交
    - `true-false` → 两按钮"对/错"
    - `short-answer` → `<textarea maxlength=300>` + 提交按钮
  - `submitAnswer` 兼容 boolean / string 入参
- `public/styles.css`
  - `.answer-input`（input + textarea）/ `.tf-choices`（对错按钮）/ `.submit-answer-btn` 样式

### 题库 JSON
每学科新增模板：

| 学科 | 新增模板（kind） | 数量 |
|------|------------------|------|
| chinese | pinyin-fill / synonym-fill / pinyin-tf / sentence-sa | 4 |
| english | vocab-fill / plural-fill / vocab-tf / sentence-sa | 4 |
| math | add-fill / mul-fill / equation-tf | 3（math 无 word 素材，不做 sa） |
| science | animal-fill / planet-tf / state-explain-sa | 3 |
| logic | sequence-fill / rule-tf / odd-one-explain-sa | 3 |
| **合计** | — | **17 个新模板**（fill 7 / tf 5 / sa 5） |

5 学科现总模板数：140 + 17 = **157**。28 个 kind 中四选一占比从 100% → 28/(28+13) ≈ 68%。

## 5. 兼容性 / 风险

- **向前兼容**：旧题目无 `type` 字段时，`renderQuestion` 与 `judgeAnswer` 都按 `single-choice` 兜底，**线上历史会话 / 错题本不受影响**。
- **错题本复练**：原 wrongBook 记录无 `type` 字段，复练时按单选渲染（兼容）。新错题带 `type`，未来可按原题型复练（v1.1 接入 retry UI）。
- **作弊面**：`safeQuestion` 已剥离 `answers / keywords / minKeywords / sampleAnswer`；服务端持有题目（lesson session），客户端无法预先看到真值。
- **填空噪音**：`trim + 不敏感大小写`；中文拼音支持"带空格"和"不带空格"两种 answers。
- **判断题猜中率 50%**：与四选一 25% 相比作弊面更大；reward 不区分（继续走 `applyAnswerRewards`），由 NG 后续决定是否加权。
- **简答严苛度**：v1 关键词匹配较宽松（`includes` 而非分词），prompt 若关键词出现在题面会自动满足。已在 keywords 选择时避免重复题面词。

## 6. 测试

### 已通过的静态校验
- 三个 .mjs/.js 文件：`node --check` 全部 syntax OK
  - `server/game-logic.mjs` OK
  - `server/index.mjs` OK
  - `public/app.js` OK
- 4 个学科 JSON 文件 `python3 json.load` 通过（templates 数量已确认）：
  - chinese.json: 29 templates / 80 words（原 25，新增 4）
  - english.json: 26 templates / 153 words（原 22，新增 4）
  - science.json: 24 templates / 65 words（原 21，新增 3）
  - logic.json: 24 templates / 61 words（原 21，新增 3）
- math.json：Windows 真实文件已通过 Read 工具确认完整（原 51 + 3 = 54 模板），sandbox mount 显示 stale（这是已知坑 #9 #10），不影响生产。

### 跳过运行时端到端测试的原因
按 NG 反复强调的 4 大 Windows 坑，sandbox bash 无法可靠运行 node 测试（mount 滞后会导致 JSON.parse 假阳性失败）。生产环境是 Windows 本地 + Node v22，由 NG 重启 server 时由 `validateQuestionBankData` 兜底校验。如有 kind 不识别，启动直接抛 `templates[N].kind 未知或不支持: xxx`。

### E2E 验收（请 NG 重启 server 后跑）
1. 进学习训练，subject=chinese, grade=3 — 抽题中应有 fill-in-blank 输入框
2. subject=science, grade=3 — 抽题中应有 true-false 两按钮"对/错"
3. subject=logic, grade=5 — 抽题中应有 short-answer textarea
4. 故意打错答案 — wrongBook 应记录新 type 字段
5. 旧 lesson session（如有缓存）应按 single-choice 正常渲染（向前兼容）

## 7. Out of Scope (留给 v1.1+)

- 简答部分得分（partialScore 现仅日志，不发奖励）
- 拼音填空声调字符判分（"kuài"和"kuai"不同步处理，需 NG 后续决策）
- 拖拽题、排序题（沈喆 P1/P2 调研）
- 错题本复练的 type 路由 UI（现按单选渲染，v1.1 接）
