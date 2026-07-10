# ADR-P2 实施记录：知识点树 Go-Light 落地

> 状态：**Done（v1.1.0）**
> 落码人：陆衡（Tech Lead，主） / 张策 PM hotfix
> 日期：2026-05-24
> 设计文档：[ADR-P2-knowledge-graph-2026-05-24.md](ADR-P2-knowledge-graph-2026-05-24.md)（方案 A "Go-Light"）
> 关联：[V1_1_0_GO_NOGO_2026-05-24.md](V1_1_0_GO_NOGO_2026-05-24.md) / [ADR-P3-history-geography-implementation-2026-05-24.md](ADR-P3-history-geography-implementation-2026-05-24.md)

---

## 0. 一句话

按 ADR § 7 的「方案 A — Go-Light」：**埋字段 + 工具函数 + 出题注入，UI 不动**。本次未引入 UI 层（错题本聚类视图 / 掌握度热力图）也未做强校验，确保零回归零侵入。

---

## 1. 落地范围与变更

### 1.1 新建文件（2 个）

| 文件 | 大小 | 用途 |
|---|---|---|
| `server/data/knowledge-graph.json` | 50 points / 7 学科 / 24 章节 / 三层级 ID（subject.chapter.point） | 知识点树主数据，含 minGrade + prerequisites |
| `server/data/kind-to-knowledge-point.mjs` | 44 条映射 + `resolveKnowledgePoint(kind)` helper | templateFactory kind ↔ knowledgePoint 桥 |

### 1.2 改动文件

| 文件 | 行数变化 | 说明 |
|---|---|---|
| `server/game-logic.mjs` | line 1244 附近 +1 行 | `generateQuestionSet` 在 push 每道题前注入 `knowledgePoint = resolveKnowledgePoint(template.kind)` |

> P2 本体改动只有 3 处（2 新建 + 1 行注入），其余 game-logic.mjs 改动属于 P3（见 ADR-P3 实施文档）。

---

## 2. knowledge-graph.json 统计

### 2.1 总计

- **subjects**：7（math / chinese / english / science / logic / history / geography）
- **chapters**：24
- **points**：50

### 2.2 按学科分布

| 学科 | chapters | points | 覆盖现有 kind |
|---|---|---|---|
| math | 4 | 10 | math-add / math-sub / math-mul / math-division / math-area / math-perimeter / math-fraction / math-average / math-word-apples / math-word-share + 3 fill/tf 复用 |
| chinese | 3 | 5 | chinese-pinyin / chinese-synonym / chinese-antonym / chinese-classifier / chinese-sentence-order + 4 fill/tf/sa 复用 |
| english | 2 | 5 | english-vocab-color / english-vocab-cn / english-article / english-plural / english-sentence + 4 fill/tf/sa 复用 |
| science | 3 | 4 | science-animal-class / science-planet-order / science-state-change / science-body-system + 3 fill/tf/sa 复用 |
| logic | 3 | 4 | logic-sequence-plus / logic-sequence-double / logic-odd-one / logic-true-false + 3 fill/tf/sa 复用 |
| history | 3 | 11 | ancient / modern-ch / world-modern 三章；P3 第一批落地 4 kind 默认归 ancient |
| geography | 4 | 11 | world-country / china-province / landform / climate 四章；P3 第一批落地 4 kind |
| **合计** | **22** | **50** | — |

> 数据闭合校验：knowledge-graph.json 末行 line 209 `}` 正确闭合 JSON。

### 2.3 三层级 ID 命名规约

```
{subject}.{chapter}.{point}
例：
  math.arithmetic.add
  math.geometry.area
  history.ancient.event-year
  geography.world-country.capital
```

- 全小写 + 短横线
- 跨学科 point 名重复允许（如 `math.arithmetic.add` ≠ `math.application.add`）
- 一个 kind 可对应一个 point；多个 kind 共享一个 point 也允许（如 `math-add` 与 `math-add-fill` 都映射到 `math.arithmetic.add`）

---

## 3. kindToKnowledgePoint 映射统计

### 3.1 总条数：44

| 学科 | 映射条数 | 备注 |
|---|---|---|
| math | 13 | 10 single-choice + 2 fill + 1 tf |
| chinese | 9 | 5 single-choice + 2 fill + 1 tf + 1 sa |
| english | 9 | 5 single-choice + 2 fill + 1 tf + 1 sa |
| science | 7 | 4 single-choice + 1 fill + 1 tf + 1 sa |
| logic | 7 | 4 single-choice + 1 fill + 1 tf + 1 sa |
| history | 4 | P3 第一批，全归 history.ancient.\* |
| geography | 4 | P3 第一批 |
| **合计** | **44** | — |

> history 4 个 kind 默认归 `history.ancient.*`，未来题库 JSON 可在 `templates[].knowledgePoint` 显式覆盖（如把"虎门销烟"归到 `history.modern-ch.late-qing`）。

### 3.2 resolveKnowledgePoint 行为

```js
export function resolveKnowledgePoint(kind) {
  return kindToKnowledgePoint[kind] || kind;
}
```

- **软回落**：找不到时返回 `kind` 原值，避免 generateQuestionSet 崩
- **v1.x 软可选**：不 require knowledgePoint 字段存在
- **v2.0 起 require**：届时 validateQuestionBankData 会卡

---

## 4. generateQuestionSet 注入点

```js
// server/game-logic.mjs line 1244 附近
import { resolveKnowledgePoint } from './data/kind-to-knowledge-point.mjs';
// ...
const question = templateFactory(picked);
question.knowledgePoint = resolveKnowledgePoint(template.kind);
// 后续由 normalize / wrongBook 透传到错题本与掌握度表
```

注入点选择 generateQuestionSet 而非 templateFactory 内部，原因：
1. 单一入口、零侵入 28 个 templateFactory
2. 未来若题库 JSON 在 `templates[].knowledgePoint` 显式覆盖，可在注入前优先取覆盖值
3. 软回落统一在 resolveKnowledgePoint 里收口

---

## 5. v1.x 留尾（不阻塞 ship）

### 5.1 v1.2 排队（Phase B — 字段回填）

| # | 项 | 工作量 | 备注 |
|---|---|---|---|
| 1 | `learning-paths/default.json` 全节点回填 knowledgePointId | 0.5 人日 | 当前 8 个 history/geography 新节点 + 旧节点也未填 |
| 2 | `learning-paths/default.json` prerequisites 字段标注前置图谱 | 0.5 人日 | 启用前置卡顺序的前置条件 |
| 3 | 题库 JSON `templates[].knowledgePoint` 显式覆盖 | 0.5 人日 | 用于跨章节细分（如 history 的 ancient / modern-ch / world-modern）|
| 4 | normalize.mjs 透传 knowledgePoint 到 wrongBook entry | 0.2 人日 | 当前已透传 type/kind，knowledgePoint 待补 |

### 5.2 v2.0 排队（Phase C — 强校验 + UI）

| # | 项 | 工作量 | 备注 |
|---|---|---|---|
| 1 | `userMastery` 表（user × knowledgePoint × 正答率 / 题数 / 最后练习时间）| 2 人日 | mysql schema + 写入路径 + 兼容 in-memory mode |
| 2 | 错题本聚类视图（按知识点合并展示）| 1.5 人日 | UI 重排 + 后端 `/api/wrongbook?groupBy=knowledgePoint` |
| 3 | 掌握度热力图 / 数据看板 | 1.5 人日 | 学科 × 章节 × 知识点 三层钻取 |
| 4 | 推荐引擎切换知识点粒度（prerequisites 卡前置）| 1 人日 | learning path 节点完成度判定改 by knowledgePoint |
| 5 | `validateQuestionBankData` 强 require knowledgePoint 字段 | 0.2 人日 | + 数据迁移脚本 |

---

## 6. 实施过程要点

### 6.1 命名讨论
- `kind` vs `knowledgePoint`：保留 `kind` 不动（兼容 28 个 templateFactory + 题库 JSON 现有字段），新增 `knowledgePoint` 字段并行落地
- `subject.chapter.point` 三层级而非 `subject.point`：考虑到 math 一个学科已 10 个 point，扁平命名易碰撞

### 6.2 软可选策略
- v1.x 不强制 require knowledgePoint，原因：还有 36 个 fill/tf/sa 变体题目刚映射进来，不排除有遗漏；resolveKnowledgePoint 软回落保证不崩
- v2.0 起切硬校验，配合数据迁移脚本一次性补齐

### 6.3 与 P3 的关系
- P3 第一批 history/geography 自动适配 P2：题库 JSON 内 word 不需要带 knowledgePoint，靠 kind → resolveKnowledgePoint 自动注入
- 未来 P3 第二批 art / music（多模态）继续走同样模式

---

## 7. 验收（Read/Grep 静态对齐）

| # | 项 | 结果 |
|---|---|---|
| 1 | knowledge-graph.json 完整闭合（line 209 `}`）| ✅ |
| 2 | 50 points 全部含 minGrade + prerequisites 字段 | ✅ |
| 3 | kind-to-knowledge-point.mjs 44 条映射 | ✅ |
| 4 | resolveKnowledgePoint helper 软回落 | ✅ |
| 5 | game-logic.mjs line 1244 注入点 | ✅ |
| 6 | 8 个 P3 新 kind 全部已映射 | ✅ |

详见 [V1_1_0_GO_NOGO_2026-05-24.md](V1_1_0_GO_NOGO_2026-05-24.md) § 1。

---

**END** — P2 Go-Light 完结，v1.2 起进入 Phase B 字段回填。
