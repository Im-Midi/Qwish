# ADR: math G7+ 真初中级 templateFactory

**日期**：2026-05-24（v1.3.1）
**作者**：柯林（QA + 后端）
**状态**：Accepted（与 v1.3.1 同 ship）
**关联**：
- ADR-v1.2.0-question-bank-expansion-2026-05-24（v1.2.0 题库大扩，本次修复其遗留问题）
- ADR-P2-knowledge-graph-2026-05-24（knowledge-graph 三层级映射）

---

## 1. 背景与问题

v1.2.0 沈喆 Agent 1 给 `server/data/question-bank/math.json` 加了 6 条 G7+ template：

```json
{ "id": "fraction-g7-extend",    "kind": "math-fraction",     "minGrade": 7 },
{ "id": "equation-g7-linear",    "kind": "math-equation-tf",  "minGrade": 7 },
{ "id": "geometry-g8-pythagoras","kind": "math-area",         "minGrade": 8 },
{ "id": "geometry-g8-similar",   "kind": "math-perimeter",    "minGrade": 8 },
{ "id": "quadratic-g9-basic",    "kind": "math-add",          "minGrade": 9 },
{ "id": "average-g7-extend",     "kind": "math-average",      "minGrade": 7 }
```

**问题**：`kind` 全部复用了已有的小学 factory。结果初一/初二/初三学生抽到 G7+ 题，实际看到的是：
- "把 7/9 化成小数，结果最接近？"（小学分数化小数）
- "判断：12 + 8 = 20。"（小学加法判断）
- "一个长方形长 12 厘米，宽 5 厘米，面积是多少平方厘米？"（小学求面积）
- "计算：23 + 17 = ?"（一年级加法）

NG 反馈：**G7+ 题面退化，不及格**。

---

## 2. 决策

新增 6 个真正初中级 `templateFactory` kind，全部用算式 `ctx.{a, b, c}` 生成题面（不依赖 word 数据池），与 `generateQuestionSet` 现有 `randInt` 注入完美对接，**无需改动调用方**。

### 2.1 新 kind 列表

| kind | 年级 | 题型 | 知识点 |
|---|---|---|---|
| `math-fraction-g7` | G7 | 分数加法（异分母通分 + 化最简） | `math.fraction-decimal.fraction` |
| `math-equation-g7` | G7 | 一元一次方程 `ax + b = c` 求 x | `math.algebra.linear-equation` |
| `math-equation-system-g8` | G8 | 二元一次方程组（消元法） | `math.algebra.system-equation` |
| `math-pythagoras-g8` | G8 | 勾股定理（勾股数表，斜边整数） | `math.geometry.pythagoras` |
| `math-quadratic-g9` | G9 | 一元二次方程（因式分解，求较小根） | `math.algebra.quadratic` |
| `math-volume-g7` | G7 | 体积（长方体 / 正方体 / 圆柱三选一） | `math.geometry.volume` |

### 2.2 算式生成（不依赖 word）

每个 factory 内部通过 `(a % N) + offset` 把 ctx 随机数缩到合理出题范围。例：

```js
'math-equation-g7': () => ({
  prompt: ({ a, b, c }) => {
    const A = ((a % 9) + 2);    // 2..10
    const B = ((b % 10) + 1);   // 1..10
    const X = ((c % 9) + 1);    // 1..9   保证 x 是正整数
    const C = A * X + B;
    return `解方程：${A}x + ${B} = ${C}，则 x = ?`;
  },
  answer: ({ c }) => String(((c % 9) + 1)),
  choices: ({ a, b, c }) => {
    const X = ((c % 9) + 1);
    return [String(X), String(X + 1), String(X - 1), String(X + 2)];
  },
}),
```

关键设计点：
1. **反向出题**——先确定根 X（保证整数），再反算系数 → 学生看到的方程一定有整数解
2. **干扰项有教育价值**——例如二元方程组的 `wrong2` 给出 y 的值（验证学生是不是错解了哪个变量）
3. **稀缺资源复用 ctx**——不引入新的随机源，确保 `generateQuestionSet` 的 seedable RNG（`rng(userId:date:...)`）依然 deterministic

### 2.3 与 knowledge-graph 章节对接

`math.json` 6 条 G7+ template 每条都显式声明 `knowledgePoint`：

```json
{
  "id": "fraction-g7-extend",
  "kind": "math-fraction-g7",
  "minGrade": 7,
  "knowledgePoint": "math.fraction-decimal.fraction"
}
```

`generateQuestionSet` 优先级（v1.3.1 与 v1.2.0 一致）：

```
template.knowledgePoint  >  kindToKnowledgePoint[kind]  >  template.kind
```

`kind-to-knowledge-point.mjs` 同步增加 6 条映射作为兜底，这样即使 math.json 漏写 `knowledgePoint`，也能落到正确的章节。

---

## 3. 不变量保证

| 不变量 | 保证方式 |
|---|---|
| 题面 deterministic（同 userId + 同日期 → 同题） | 完全使用 ctx.{a,b,c}，未引入新随机源 |
| `validateQuestionBankData` 通过 | 6 个新 kind 都注册到 `templateFactories`，validate 不再报"未知 kind" |
| 错题本/掌握度按知识点聚类 | 新 kind 映射到与 v1.2.0 同一组 `math.xxx.xxx` 三层级 ID |
| safeQuestion 剥真值 | 全部新 factory 使用 `answer / choices` 标准 shape，前端拿不到答案 |
| 选项 4 选 1 | 每个 `choices` 都返回正好 4 个 string，generateQuestionSet 做去重后保证 ≥ 1 个正确 |

---

## 4. 反向兼容性

- 旧 template id（`fraction-g7-extend`、`equation-g7-linear`、`quadratic-g9-basic`）**保留**，仅切换 kind
- `geometry-g8-similar` 改为 `geometry-g8-pythagoras` 使用 `math-pythagoras-g8`，并新增 `equation-system-g8` / `volume-g7-basic`（替代 g8-similar 的位置）
- `math-fraction` / `math-equation-tf` / `math-area` / `math-perimeter` / `math-add` 等小学 kind **全部保留**，G1-G6 题库不受影响
- 错题本中 v1.3.0 之前抽到的 G7+ 错题（实际是小学题面）仍可正常复习，不会因为 kind 失踪而 500

---

## 5. 验收 case

抽 3 道关键 case（grade=7, difficulty=3, count=1, date=2026-05-24）：

| Kind | Prompt 示例 | Answer | Choices |
|---|---|---|---|
| math-fraction-g7 | "计算（结果化为最简分数）：3/4 + 2/5 = ?" | "23/20" | ["23/20", "24/20", "5/9", "6/20"] |
| math-equation-g7 | "解方程：3x + 5 = 17，则 x = ?" | "4" | ["4", "5", "3", "6"] |
| math-pythagoras-g8 | "直角三角形两直角边为 5 和 12，斜边长是？" | "13" | ["13", "17", "12", "14"] |

---

## 6. 后续工作

- v1.4：补 `math-trig-g9`（三角函数）、`math-function-g8`（一次函数 / 反比例函数）
- v1.4：把 distractor 生成抽成共享 `mathDistractors(answer, type)` helper
- v1.5：接 knowledge-graph 章节"掌握度"做自适应抽题（fraction-g7 学生分数掌握度低 → 多抽这题）
