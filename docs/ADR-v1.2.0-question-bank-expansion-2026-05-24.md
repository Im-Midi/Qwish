# ADR — v1.2.0 题库大扩 + G7-G9 初中覆盖

**Date**: 2026-05-24
**Status**: Accepted (Conditional Go 91/100)
**Authors**: 张策 (PM) / 陆衡 (整合 Eng) / 柯林 (QA) / Agent 1-4 (题库)
**Supersedes**: ADR-P3-new-subjects-2026-05-24 / ADR-P2-knowledge-graph-2026-05-24

---

## 1. 背景

v1.1.0 题库（120 templates / 170 words）覆盖 K1-G6 小学全段，但：
- G7-G9 初中阶段完全缺位，与 NG 长期目标（K1-G12 全段教育宠物）严重不符
- 每个学科仅 4-9 个 kind，5 题/天的题库扁平化已暴露用户重复
- chinese/english 缺真正的语文/文言文 G7+，logic 缺 G7+ 推理范畴

**NG 决策（2026-05-24 早会）**：选 E 全部一起推进 — 一次性 4 个学科 Agent 并行扩 + 引入 G7-G9 分档。

---

## 2. 4 Agent 并行策略

| Agent | 范围 | 交付 |
|-------|------|------|
| Agent 1 | chinese + math（全段） | chinese 34 templates（含 G7-G9 文言文 4 个）；math 60 templates（含 G7-G9 几何应用 ~15 个） |
| Agent 2 | english + science（全段） | english 43 词条/kind；science 7 新 G7+ kind 套 6 套新 word（mechanics/electricity/element/equation/cell/genetics） |
| Agent 3 | logic + history（全段） | logic 4 G7+ kind；history 9 新 kind（文学典籍 + 古代科技 + 世界史 + 文明对比 sa） |
| Agent 4 | geography（全段） | 10 新 kind（位置定位 + 自然地理 + 经济地理 + 人口 + G7-G9 综合分析） |

**并行可行性**：4 Agent 各写独立题库 JSON（不撞文件），互不阻塞。整合 Agent（陆衡 + 柯林）串行做 factory 注册 + 知识图谱 + verify。

---

## 3. 29 个新 kind 完整 factory schema

### science（6 个 4-选-1）

| kind | word schema 关键字段 | prompt 范式 | 示例 word |
|------|---------------------|------------|-----------|
| science-physics-mechanics | scenario / formula / answer / distractors[3] | `物理题：${scenario}。根据 ${formula}，结果是？` | scenario: "2kg 物体以 4m/s² 加速", formula: "F=ma", answer: "8 N" |
| science-physics-electricity | scenario / answer / distractors[3] | `电学题：${scenario}是多少？` | scenario: "10Ω 电阻通过 2A 电流，电压" |
| science-chemistry-element | element / symbol / valence / distractors[3] | `元素「${element}」的化学符号是？（化合价 ${valence}）` | element: "碳", symbol: "C", valence: "+4" |
| science-chemistry-equation | reactants / products / answer / distractors[3] | `请选出 ${reactants} → ${products} 的正确配平：` | reactants: "Mg + HCl", answer: "Mg + 2HCl → MgCl₂ + H₂" |
| science-biology-cell | structure / function / distractors[3] | `细胞结构「${structure}」的主要功能是？` | structure: "线粒体", function: "细胞的能量工厂" |
| science-biology-genetics | trait / mechanism / distractors[3] | `「${trait}」属于哪种遗传机制？` | trait: "ABO 血型", mechanism: "复等位基因共显性" |

### history（6 新 + 2 G7+ event-year + 1 sa）

| kind | type | 关键字段 | prompt 范式 |
|------|------|---------|------------|
| history-poem-author | sc | poem / author / dynasty / distractors | `『${poem}』的作者是哪位？（${dynasty}）` |
| history-classic-translate | sc | classic / modern / distractors | `下面哪一项是"${classic}"的正确翻译？` |
| history-document-author | sc | document / author / dynasty / distractors | `${document}的作者/编修者是？（${dynasty}）` |
| history-place-event | sc | place / event / era / distractors | `历史地名"${place}"对应哪个时代/事件？（${event}）` |
| history-invention-era | sc | invention / inventor / era / distractors | `${invention}（${inventor}）发明/出现于哪个朝代？` |
| history-world-event | sc | event / region / year / distractors | `世界史事件"${event}"（${region}）发生在哪一年？` |
| history-modern-china-g7 | sc | event / year / distractors | （复用 event-year）`${event}发生在哪一年？` |
| history-world-modern-g8 | sc | event / region / year / distractors | `${event}（${region}）发生在哪一年？` |
| **history-civilization-g9** | **sa** | topic / answer / keywords[] | `请分析：${topic}（≥30 字，须包含关键概念）` minKeywords=2 |

### logic G7+（4 个 true-false，复用 logic-rule-tf 模板）

| kind | 复用模板 | 难度定位 |
|------|---------|---------|
| logic-syllogism-g7 | logic-rule-tf | 三段论 |
| logic-deduction-g8 | logic-rule-tf | 演绎 |
| logic-induction-g9 | logic-rule-tf | 归纳 |
| logic-algorithm-g8 | logic-rule-tf | 算法判断 |

**已知 P1**：4 个 factory 题面字符串完全一致，G7-G9 区分度依赖题库 word 的 rule/caseText 差异 → v1.2.1 修。

### geography（6 新 + 3 G7+ + 1 sa）

| kind | type | 关键字段 |
|------|------|---------|
| geo-coordinates | sc | lat / lng / city / distractors |
| geo-river-flow | sc | river / mouth / distractors |
| geo-resource-distribution | sc | resource / region / distractors |
| geo-population-rank | sc | country / rank / metric / distractors。**特殊**：metric 后缀 `_smallest` / `_highest` 时切换 prompt 为"世界{xx}的国家是？"；否则"世界{xx}排名第 N 的国家是？"。labelMap 内置 5 种 metric |
| geo-timezone | sc | city / utc_offset / distractors |
| geo-map-region | sc | region / countries[] / distractors。answer = countries[0] |
| geo-coordinates-g7 | sc | 同 coordinates（年级 7） |
| geo-tectonic-g8 | sc | feature / plates[] / distractors。answer = plates.join('、') |
| geo-economy-g8 | sc | region / industries[] / distractors。answer = industries.join('、') |
| **geo-climate-g9** | **sa** | topic / answer / keywords[] |

---

## 4. knowledge-graph 新章节

- **science** +1 章节: `physics`（mechanics G7 / electricity G8）；扩 chemistry +element/+equation；扩 biology +cell/+genetics
- **history** +5 章节: `literature`（poem-author/classic-translate/document-author）/ `geography`（place-event）/ `science`（invention-era）/ `world`（modern-event）/ `analysis`（civilization G9）
- **logic** +2 章节: `advanced`（syllogism/deduction/induction）/ `computing`（algorithm）
- **geography** +5 章节: `location`（coordinates/timezone/region）/ `physical`（river-flow/tectonic）/ `economy`（resource/industry）/ `demography`（population）/ `analysis`（climate G9）

总计：13 个新 chapter / 30+ 新 point。

---

## 5. G7+ 初中题库覆盖

| 学科 | G7+ kind 数 | 覆盖度 |
|------|------------|--------|
| math | ~15 templates 复用旧 kind（area/perimeter/fraction 等）| ⚠ 题面退化风险 (P1) |
| chinese | 4 templates（pinyin-g7-classical / synonym-g7-idiom / antonym-g7-advanced / sentence-sa-g8-essay / pinyin-tf-g9-classical）| 中等 |
| english | 43 词条分级（含 G7-G8 词汇）| 基础 |
| science | 6 全新 G7+ kind（物理/化学/生物）| 强 |
| logic | 4 全新 G7+ kind | 强（题面区分度待优化） |
| history | 3 G7+ kind（modern-china-g7 / world-modern-g8 / civilization-g9） | 强 |
| geography | 3 G7+ kind（coordinates-g7 / tectonic-g8 / economy-g8 / climate-g9） | 强 |

---

## 6. 难度分档实施

**非破坏性追加**：题库 templates 加 `"difficulty": "easy"|"medium"|"hard"` 字段。
- 现有 generateQuestionSet 不读 difficulty 字段（无引用），不影响题面
- 未来 v1.3+ 加 grade-aware difficulty pick 时直接读
- minGrade 仍是硬过滤的关键字段

---

## 7. 已知风险

1. **P0** `science` 新 word（mechanics/element/cell 等约 150 条）缺 `kind` 字段。v1.2.0 已发 PM hotfix 让 `kindFiltered` 优先 strict match + factory 全字段加 `word?.x || ''` 兜底 — **不崩，但题面会显示"题目准备中"或字段为空**。v1.2.1 必修。
2. **P1** math G7+ 全复用旧 kind，题面没真初中味（出现"长 80 厘米宽 70 厘米的长方形面积？"等小学题面）→ v1.2.1 加新 math kind + 题面
3. **P1** logic G7+ 4 个 factory 题面完全一致 → v1.2.1 区分
4. **P1** sa rubric（history-civilization-g9 / geo-climate-g9）整合期没启动服务 E2E 跑通 → NG 验收时验证
5. **P2** logic-algorithm-g8 部分 word 可能缺 caseText 字段，factory 兜底为空字符串
6. **P2** geo-population-rank 部分 word metric 未在 labelMap 中（默认回落"人口"）

---

## 8. 决策记录

- **2026-05-24 早会**：NG 选 E 全部一起推进
- **2026-05-24 中午**：4 Agent 派出（Agent 1/2/3/4 独立题库 JSON 改）
- **2026-05-24 下午**：整合 Agent（陆衡 + 柯林）落 factory + 验 verify + 写文档
- **2026-05-24 下午**：PM hotfix kindFiltered 加强（line 1266-1273），保护 science 池子混入

---

## 9. Trade-off

- ✅ 一次大扩节省 NG 决策频次（vs 5 次小迭代）
- ✅ 4 Agent 并行 vs 串行节省 ~70% 时间
- ⚠ 整合一次性合入 29 factory，回归风险大于小步快走（已用 verify + 兜底 + hotfix 覆盖）
- ⚠ science word 缺 kind 字段未在 Agent 端 review 拦截 → v1.2.1 加 ADR-level 题库 schema 校验
