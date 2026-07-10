# ADR-P3 实施记录：history + geography 第一批落码

> 状态：**Done（v1.1.0）**
> 落码人：沈喆（题库）/ 韩明（题型 + judgeAnswer）/ 叶澜（前端）/ 张策 PM 2 处 hotfix
> 日期：2026-05-24
> 设计文档：[ADR-P3-new-subjects-2026-05-24.md](ADR-P3-new-subjects-2026-05-24.md)
> 关联：[V1_1_0_GO_NOGO_2026-05-24.md](V1_1_0_GO_NOGO_2026-05-24.md) / [ADR-P2-implementation-2026-05-24.md](ADR-P2-implementation-2026-05-24.md)

---

## 0. 一句话

按 ADR P3 § 8 "Go - 优先 history + geography（v1.x 内）"：本批落地 2 学科 / 8 templateFactory / 339 words / 新题型 `type='order'`。引入新题型时合龙阶段发现 2 个 P0（真值泄漏 / 语义逆置换），PM 当场 hotfix 清零。

---

## 1. 落地范围

### 1.1 新建文件（2 个题库）

| 文件 | 模板数 | 词条数 | 备注 |
|---|---|---|---|
| `server/data/question-bank/history.json` | 4 | 188 | 超 ADR 估算（原估 ~120）|
| `server/data/question-bank/geography.json` | 4 | 151 | 超 ADR 估算（原估 ~100）|
| **合计** | **8 templates** | **339 words** | — |

### 1.2 改动文件

| 文件 | 行 | 改动 |
|---|---|---|
| `server/game-logic.mjs` | 637 | QUESTION_BANK_SUBJECTS 加 `'history', 'geography'` |
| `server/game-logic.mjs` | 638 | subjectNames 加 `历史 / 地理` |
| `server/game-logic.mjs` | 907-1041 | 8 个新 templateFactory |
| `server/game-logic.mjs` | 1063-1075 | judgeAnswer 加 `type='order'` 分支 |
| `server/game-logic.mjs` | 1266-1267 | **PM hotfix**：wordList 按 template.kind 过滤 |
| `server/game-logic.mjs` | 1330-1352 | **PM hotfix**：排序题 correctOrder 语义改为 `sorted.map(name => items.indexOf(name))` |
| `server/index.mjs` | 473-474 | **PM hotfix**：safeQuestion 解构剥 `correctOrder` |
| `server/index.mjs` | 483 | **PM hotfix**：displayCorrectAnswer 加 `type='order'` 分支 |
| `server/store/normalize.mjs` | +6 行注释 | wrongBook 排序题字段说明 |
| `server/data/learning-paths/default.json` | +8 节点 | history × 4 + geography × 4（order 8-15）|
| `public/app.js` | +78 行 | subjectLabel/Emoji 加 2 学科 / lessonForm option / renderQuestion type='order' / bindOrderQuestion / getDragAfterElement |
| `public/styles.css` | +76 行 | `.order-question-list / .order-question-item / .order-index` |
| `public/sw.js` + 服务端 sw.js | 1 行 | CACHE_VERSION → `pp-v1.1.0-2026-05-24-P2P3` |

---

## 2. 8 个 templateFactory

### 2.1 history（4 个）

| kind | 题型 | minGrade | word schema |
|---|---|---|---|
| `history-event-year` | single-choice | 3 | `{ kind, event, year, distractors:[year×3] }` |
| `history-figure-dynasty` | single-choice | 3 | `{ kind, figure, dynasty, distractors:[dynasty×3] }` |
| `history-event-order` | **order** ⭐ 新题型 | 5 | `{ kind, event, year }`（factory 内挑 3 条按 year 排序）|
| `history-figure-deed` | single-choice | 4 | `{ kind, deed, figure, distractors:[figure×3] }` |

### 2.2 geography（4 个）

| kind | 题型 | minGrade | word schema |
|---|---|---|---|
| `geo-country-capital` | single-choice | 3 | `{ kind, country, capital, distractors:[capital×3] }` |
| `geo-china-province` | single-choice | 3 | `{ kind, province, abbr 或 capital, distractors:[×3] }` |
| `geo-landform-locate` | single-choice | 4 | `{ kind, landform, country, distractors:[country×3] }` |
| `geo-climate-zone` | single-choice | 5 | `{ kind, region, zone, distractors:[zone×3] }` |

### 2.3 新题型 `type='order'` schema

```js
// generateQuestionSet 输出
{
  type: 'order',
  prompt: '请按时间先后排序以下历史事件',
  items: ['秦始皇统一六国', '夏朝建立', '商朝建立'],   // 打乱后下发
  correctOrder: [1, 2, 0],                            // ⚠️ 真值，safeQuestion 必须剥离
  knowledgePoint: 'history.ancient.event-order',
  kind: 'history-event-order',
  subject: 'history',
}

// 前端提交
POST {
  answer: undefined,
  answerOrder: [1, 2, 0],   // 按当前 DOM 顺序收集 data-origin-index
}

// judgeAnswer 严格逐位比对
arr.length === correctOrder.length
  && arr.every((v, i) => Number(v) === Number(correctOrder[i]))
```

---

## 3. 排序题真值数据流图（**核心 — 最易踩坑**）

```
┌──────────────────────────────────────────────────────────────────┐
│ 服务端 generateQuestionSet (game-logic.mjs line 1316-1352)        │
│                                                                  │
│   pickedEvents = [{event:'秦始皇统一六国', year:-221},            │
│                   {event:'夏朝建立',       year:-2070},           │
│                   {event:'商朝建立',       year:-1600}]           │
│                                                                  │
│   sorted = pickedEvents.sort(by year)                            │
│          = ['夏朝建立', '商朝建立', '秦始皇统一六国']    ← 真值序  │
│            （不下发）                                             │
│                                                                  │
│   items  = sorted.slice().sort(random)                           │
│          = ['秦始皇统一六国', '夏朝建立', '商朝建立']  ← 打乱     │
│            （下发到前端，作为可拖卡片）                            │
│                                                                  │
│   correctOrder = sorted.map(name => items.indexOf(name))         │
│                                                                  │
│   推导：                                                          │
│     真值第 0 位 = '夏朝建立'        → items.indexOf('夏朝建立')=1 │
│     真值第 1 位 = '商朝建立'        → items.indexOf('商朝建立')=2 │
│     真值第 2 位 = '秦始皇统一六国'  → items.indexOf(...)        =0│
│   ∴ correctOrder = [1, 2, 0]                                     │
│            ⚠️ 真值，必须被 safeQuestion 剥离                       │
└──────────────────────────────────────────────────────────────────┘
                          │
                          ▼
┌──────────────────────────────────────────────────────────────────┐
│ 服务端 safeQuestion (index.mjs line 473-474) — PM hotfix          │
│                                                                  │
│   const { answer, answers, keywords, minKeywords, sampleAnswer,  │
│           correctOrder, ...safe } = q;                           │
│            ↑ 加这行剥 correctOrder，否则前端可作弊                │
│                                                                  │
│   下发给前端：{ type, prompt, items, knowledgePoint, kind, ... }  │
└──────────────────────────────────────────────────────────────────┘
                          │
                          ▼
┌──────────────────────────────────────────────────────────────────┐
│ 前端 renderQuestion + bindOrderQuestion (app.js line 2034-2107)   │
│                                                                  │
│   渲染：                                                          │
│     items.map((txt, i) => <li draggable                          │
│       data-origin-index={i}                                      │
│       tabindex="0" role="listitem" aria-grabbed="false"          │
│       aria-label="第 i+1 项：txt，可拖动或用上下箭头键调换位置">    │
│                                                                  │
│   用户操作（双模式）：                                             │
│     a) 拖拽：dragover + getDragAfterElement(y) 插入               │
│     b) 键盘：focus 卡 → ↑/↓ 与上/下兄弟节点 swap                  │
│                                                                  │
│   提交：                                                          │
│     answerOrder = [...list.children].map(c =>                    │
│       Number(c.dataset.originIndex))                             │
│       ↑ 按当前 DOM 顺序收集的 origin-index 数组                   │
└──────────────────────────────────────────────────────────────────┘
                          │
                          ▼
┌──────────────────────────────────────────────────────────────────┐
│ 服务端 judgeAnswer (game-logic.mjs line 1063-1075)                │
│                                                                  │
│   if (q.type === 'order') {                                      │
│     const arr = body.answerOrder;                                │
│     if (!Array.isArray(arr) || !Array.isArray(q.correctOrder))   │
│       return { correct: false };                                 │
│     if (arr.length !== q.correctOrder.length)                    │
│       return { correct: false };                                 │
│     for (let i = 0; i < q.correctOrder.length; i++) {            │
│       if (Number(arr[i]) !== Number(q.correctOrder[i]))          │
│         return { correct: false };                               │
│     }                                                            │
│     return { correct: true };                                    │
│   }                                                              │
│                                                                  │
│   ∴ 用户拖对 → DOM 顺序 [夏, 商, 秦] → 收集 origin-index          │
│     = [items.indexOf('夏'), items.indexOf('商'), items.indexOf('秦')]│
│     = [1, 2, 0] === correctOrder ✅                              │
└──────────────────────────────────────────────────────────────────┘
                          │
                          ▼ 错误时
┌──────────────────────────────────────────────────────────────────┐
│ 服务端 displayCorrectAnswer (index.mjs line 483) — PM hotfix      │
│                                                                  │
│   if (q.type === 'order') {                                      │
│     return q.correctOrder.map(idx => q.items[idx]).join(' → ');  │
│     // → "夏朝建立 → 商朝建立 → 秦始皇统一六国"                    │
│   }                                                              │
└──────────────────────────────────────────────────────────────────┘
```

---

## 4. PM 4 处 hotfix 详述

### 4.1 hotfix #1：safeQuestion 漏剥 correctOrder（**P0 — 真值泄漏可作弊**）

- **文件**：`server/index.mjs` line 473-474
- **症状**：原 safeQuestion 只剥 `answer / answers / keywords / minKeywords / sampleAnswer`，新加的 `correctOrder` 字段直接下发到前端
- **风险**：前端可读 `question.correctOrder` 然后调换 DOM 顺序作弊
- **fix**：解构里加 `correctOrder`
  ```js
  const { answer, answers, keywords, minKeywords, sampleAnswer,
          correctOrder, ...safe } = q || {};
  ```

### 4.2 hotfix #2：correctOrder 语义逆置换（**P0 — 严格比对永远不等**）

- **文件**：`server/game-logic.mjs` line 1330-1352
- **症状**：原实现 `correctOrder = items.map((_, i) => sorted.indexOf(items[i]))`，含义是「打乱后第 i 位在真值序中是第几位」
- **冲突**：前端 answerOrder 是「按当前 DOM 顺序收集的 origin-index」，两者方向相反，judgeAnswer 严格逐位比对永远 false
- **fix**：改为 `correctOrder = sorted.map(name => items.indexOf(name))`，含义统一为「真值第 i 位应该来自 items 的哪个原始下标」，与前端 answerOrder 同构（用户拖对时 DOM 顺序 = 真值序，收集的 origin-index 自然等于 correctOrder）

### 4.3 hotfix #3：wordList 跨 kind 串用（P1 — 拿错 schema 出题崩）

- **文件**：`server/game-logic.mjs` line 1266-1267
- **症状**：题库 JSON 一个文件含多 kind 的 words 数组（schema 各异），原 generateQuestionSet 没按 template.kind 过滤，拿 `figure-deed` 的 word 喂给 `event-year` 的 factory 会读 undefined.year 崩
- **fix**：
  ```js
  const kindFiltered = selectedBank.words.filter(w => !w?.kind || w.kind === template.kind);
  const wordPool = kindFiltered.length ? kindFiltered : (selectedBank.words.length ? selectedBank.words : fallbackWords);
  ```
  无 kind 字段的旧 word（其它学科）保持兼容

### 4.4 hotfix #4：displayCorrectAnswer 未覆盖 type='order'

- **文件**：`server/index.mjs` line 483
- **症状**：错题展示「正确答案」只覆盖 single-choice / fill / tf / sa，新 type='order' 落空显示 ""
- **fix**：加分支，把 correctOrder 反查 items 拼接成 `事件 A → 事件 B → 事件 C`

---

## 5. 前端 a11y 实现（拖拽 + 键盘双模式）

### 5.1 HTML5 drag-drop（鼠标用户）
- 每个 `<li draggable="true">` 监听 dragstart / dragover / drop
- `getDragAfterElement(list, y)` 找当前光标 Y 坐标后的第一个兄弟节点，作为插入锚
- dragstart 设 `aria-grabbed="true"`，dragend 复位

### 5.2 键盘（键盘 / 屏幕阅读器用户）
- 卡片 `tabindex="0"` 进入焦点流
- focus 后按 ↑：与上一个兄弟节点 swap；按 ↓：与下一个兄弟节点 swap
- aria-label 含「第 N 项：内容，可拖动或用上下箭头键调换位置」明示交互方式
- role="listitem" + 外层 `<ul role="list">` 保留语义层级

### 5.3 视觉反馈
- `.order-question-item` 含 hover / focus-visible / .dragging 三种状态样式
- `.order-index` 数字徽章随 DOM 顺序更新（与 origin-index 解耦，纯视觉序号）

---

## 6. v1.1.1 backlog（不阻塞 ship）

| # | 项 | 工作量 | 备注 |
|---|---|---|---|
| 1 | wrongBook order 题 `given` 字段反查 items 可读化 | 0.5 人日 | 当前序列化为 `"1,0,2"`，需展示为「事件 A → 事件 B」|
| 2 | type='order' 路径 4 case unit test 补齐 | 0.5 人日 | order generate / order judge correct / order judge wrong / safeQuestion 剥 correctOrder |
| 3 | history 题库扩展（modern-ch / world-modern 两章节再补 100+ words）| 持续 | 当前 ancient 章节最厚实 |
| 4 | geography 题库扩展（landform / climate 再补）| 持续 | 同上 |

---

## 7. 与 P2 / 后续 P3 的关系

- **与 P2**：自动适配。题库 JSON 内 word 不带 knowledgePoint，靠 templateFactory.kind → resolveKnowledgePoint 注入。详见 [ADR-P2-implementation-2026-05-24.md](ADR-P2-implementation-2026-05-24.md) § 4
- **P3 第二批 art / music（多模态）**：v2.0 排队。需要先扩 question schema 支持图片/音频题干（与现在的纯文本 prompt 不兼容），UI 也要新组件，不适合在 v1.x 内做

---

## 8. 验收（Read/Grep 静态对齐）

11 项 Grep/Read verify 全 pass，详见 [V1_1_0_GO_NOGO_2026-05-24.md](V1_1_0_GO_NOGO_2026-05-24.md) § 1。

NG 待执行的人工 E2E（重点是排序题 3 case，见 V1_1_0 Go-NoGo § 6）。

---

**END** — P3 第一批 history + geography 完结，v1.1.1 起补可读化 + 自动化测试。
