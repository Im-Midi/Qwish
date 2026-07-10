# 校园宠物 - 题库全面盘查报告
> 沈喆 / 2026-05-24 / v1.0.1 后启动学习强化专项 Phase 1
> 数据源：`D:\pet-paradise\pet-paradise\server\data\question-bank\*.json`
> 出题逻辑源码：`D:\pet-paradise\pet-paradise\server\game-logic.mjs` (line 589–776)
> 关联文档：`docs/QUESTION_BANK_STATUS.md`（沈喆 v1.0 盘点，数字与本报告吻合）

---

## 0. TL;DR（NG 一句话看完）

- **题库不是静态题目，是「模板 + 素材词库」运行时动态生成**（RNG seed = userId+date+...）
- **5 学科共 140 个题型模板 + 359 条素材**
- **理论可生成题量 ~6400+**（沿用既有口径），实际**知识点真实覆盖只有 ~400 个不重复条目**
- **最薄弱学科：science（21 模板）+ logic（21 模板），但每条素材一物多用，真实知识点更窄**
- **最薄弱年级：grade 5（每学科只新增 1-3 个高阶模板），grade 6+ 完全空白**
- **结构性最大问题：所有 30 个 `kind` 全是「四选一」选择题，没有填空/简答/判断**

---

## 1. 整体数据

| 学科 | 文件 (`server/data/question-bank/`) | 题型模板数 | 素材词数 | kind 种类 | minGrade 范围 |
|------|-------------------------------------|-----------|---------|----------|--------------|
| 语文 chinese | chinese.json | **25** | 80 | 5 | 1–5 |
| 数学 math | math.json | **51** | 0（纯算式） | 10 | 1–6 |
| 英语 english | english.json | **22** | 153 | 5 | 1–5 |
| 科学 science | science.json | **21** | 65 | 4 | 1–6 |
| 逻辑 logic | logic.json | **21** | 61 | 4 | 1–6 |
| **合计** | — | **140** | **359** | **28** | **1–6** |

> **关键澄清**：JSON 里的 `templates` ≠ 题目；`words` ≠ 题目。
> 真实题面在运行时由 `templateFactories[kind]()` 函数 + 随机 a/b/c 数值 + 随机 word 对象拼出。

---

## 2. 按学科 × 年级矩阵（核心 — 累计可用模板数，含 minGrade ≤ G 的所有题型）

| 学科 \ 年级 | G1 | G2 | G3 | G4 | G5 | G6 | G7+ |
|-------------|----|----|----|----|----|----|-----|
| 语文 chinese | 5  | 11 | 18 | 23 | **25** | 25 | 25 |
| 数学 math    | 7  | 18 | 29 | 41 | 48 | **51** | 51 |
| 英语 english | 4  | 10 | 16 | 21 | **22** | 22 | 22 |
| 科学 science | 2  | 5  | 10 | 15 | 19 | **21** | 21 |
| 逻辑 logic   | 3  | 8  | 13 | 17 | 20 | **21** | 21 |
| **合计**     | **21** | **52** | **86** | **117** | **134** | **140** | **140** |

**单年级新增模板数**（每个年级解锁多少新题型）：

| 学科 \ 年级新增 | G1 | G2 | G3 | G4 | G5 | G6 |
|----------------|----|----|----|----|----|----|
| 语文 chinese | 5 | 6 | 7 | 5 | 2 | 0 |
| 数学 math    | 7 | 11 | 11 | 12 | 7 | 3 |
| 英语 english | 4 | 6 | 6 | 5 | 1 | 0 |
| 科学 science | 2 | 3 | 5 | 5 | 4 | 2 |
| 逻辑 logic   | 3 | 5 | 5 | 4 | 3 | 1 |

**矩阵观察**：
- **G1 薄弱**：science 仅 2 个模板（都是 animal-class），logic 3 个，english 4 个 → 一年级学习副本同质化高
- **G5 断崖**：english 只新增 1 个模板（sentence-g5-extend），chinese 只新增 2 个 → 五年级用户重复感强
- **G6+ 完全停滞**：english/chinese 在 G6 不再新增；初中以上（G7-12）零模板新增 → **v1.x 必须补**

---

## 3. 按 kind（题型）分布

### 3.1 语文 chinese（5 类 × 各 5 个难度级）
| kind | 模板数 | minGrade 范围 |
|------|--------|--------------|
| chinese-pinyin | 5 | 1–4 |
| chinese-synonym | 5 | 2–5 |
| chinese-antonym | 5 | 1–4 |
| chinese-classifier | 5 | 1–4 |
| chinese-sentence-order | 5 | 2–5 |

### 3.2 数学 math（10 类，最丰富）
| kind | 模板数 | minGrade 范围 |
|------|--------|--------------|
| math-add | 7 | 1–4 |
| math-sub | 7 | 1–4 |
| math-mul | 5 | 2–5 |
| math-division | 5 | 3–5 |
| math-word-apples | 5 | 1–4 |
| math-word-share | 5 | 2–5 |
| math-area | 5 | 3–6 |
| math-perimeter | 4 | 3–5 |
| math-fraction | 4 | 4–6 |
| math-average | 4 | 4–6 |

### 3.3 英语 english（5 类）
| kind | 模板数 |
|------|--------|
| english-vocab-color | 5 |
| english-vocab-cn | 5 |
| english-article | 4 |
| english-plural | 4 |
| english-sentence | 4 |

### 3.4 科学 science（4 类）
| kind | 模板数 |
|------|--------|
| science-animal-class | 6 |
| science-planet-order | 5 |
| science-state-change | 5 |
| science-body-system | 5 |

### 3.5 逻辑 logic（4 类）
| kind | 模板数 |
|------|--------|
| logic-sequence-plus | 6 |
| logic-sequence-double | 5 |
| logic-odd-one | 5 |
| logic-true-false | 5 |

**结构性发现**：
- **全部 28 个 kind 均为「四选一」选择题**（见 game-logic.mjs:590-617，每个 factory 都返回 `choices` 数组）
- **零填空题、零判断题、零简答题、零拖拽题、零口算题**
- 这是题型**多样性**层面的最大短板（不是数量层面）

---

## 4. 难度分布

模板没有显式 `difficulty` 字段，难度由两种方式确定：
1. **`minGrade`**：年级越高 = 越难
2. **运行时**：`generateQuestionSet({difficulty})` 把 difficulty (1-6) 用于 RNG 数值范围（`max = grade × difficulty × 8`）

按 minGrade 分桶（视为"内在难度"）：

| 学科 \ 内在难度 | 入门(G1-2) | 中等(G3-4) | 进阶(G5-6) | 入门占比 |
|----------------|-----------|-----------|-----------|----------|
| 语文 chinese | 11 (44%) | 12 (48%) | 2 (8%) | **偏简单** |
| 数学 math    | 18 (35%) | 23 (45%) | 10 (20%) | 健康分布 |
| 英语 english | 10 (45%) | 11 (50%) | 1 (5%) | **进阶严重不足** |
| 科学 science | 5 (24%)  | 10 (48%) | 6 (29%)  | 较均衡 |
| 逻辑 logic   | 8 (38%)  | 9 (43%)  | 4 (19%)  | 较均衡 |

**结论**：english 进阶题型严重不足（只有 1 个 G5 模板，且 G6+ 为零）；chinese 同病。

---

## 5. 知识点覆盖（去重后的真实唯一值）

**重要发现**：声明的 "素材条数" ≠ 真实知识点数。science / logic 每条素材**同时填了所有 kind 的字段**（一物多用），导致表面 65/61 条素材实际是"组合套包"。

### 5.1 chinese（80 条素材声明 vs 实际唯一组合）
| kind | 唯一题面 | 占比 |
|------|---------|------|
| chinese-pinyin (text+pinyin) | 65 | 81% |
| chinese-synonym (text+syn) | 66 | 83% |
| chinese-antonym (text+ant) | 65 | 81% |
| chinese-classifier (noun+classifier) | 72 | 90% |
| chinese-sentence-order (sentence) | 73 | 91% |

→ 实际有 **~15 条重复素材**（80 条里有 15 条 pinyin 重复）

### 5.2 english（153 条素材声明）
| 项 | 数量 |
|----|------|
| 唯一 (en, zh) 词对 | **138 / 153**（15 条重复） |
| 含 `plural` 字段 | 87 / 153 (56%) |
| 缺 `plural` 字段 | 66 → 这些走 fallback `${en}s` 规则 |

### 5.3 science（**严重一物多用**）
65 条素材，每条同时填了 9 个字段。真实知识点：
| kind | 真实唯一值 | 备注 |
|------|-----------|------|
| science-animal-class | 54 动物 / 10 类 | 类别天花板（哺乳/鸟/鱼/两栖/爬行...） |
| science-planet-order | 8 / 8 | **天花板：八大行星就 8 个，无法扩展** |
| science-state-change | 18 三态组合 | （汽化/液化/熔化/凝固/升华/凝华 × 各种物质） |
| science-body-system | 14 器官 / 8 系统 | 8 系统已天花板 |

→ **science-planet-order 和 -body-system 真实题目天花板分别是 8 和 8，靠 RNG 重排只是换顺序**

### 5.4 logic（61 条素材声明）
| kind | 真实唯一题 |
|------|-----------|
| logic-odd-one (items+oddAnswer) | 53 |
| logic-true-false (rule+caseText+answer) | 56 |

### 5.5 math（无素材）
全部靠 RNG 生成 a/b/c 数值组合，理论题面无上限，但题型本身只 10 种。

---

## 6. 数据质量问题

| 问题 | 数量 | 严重度 | 说明 |
|------|------|--------|------|
| 字段缺失 | **0** | — | validateQuestionBankData (game-logic.mjs:620) 已强制全字段，启动时跑 |
| 答案为空 | **0** | — | 同上 |
| 选项异常（< 4 个） | **0** | — | safeChoices 函数会自动 padding |
| chinese 素材有 `id` 字段 | 11/80 | 低 | 仅 7-17 号有 id（注释为 chinese-material-N），其余无 id |
| english 素材有 `id` 字段 | 15/153 | 低 | 同上 |
| science / logic 素材有 `id` 字段 | 8/65, 8/61 | 低 | 同上 |
| science.json 一条素材跨 4 个不相关 kind | 65/65 | **中** | 每条 word 同时承载 animal+planet+state-change+body 字段，**真实知识点远少于素材数** |
| logic.json 同上 | 61/61 | **中** | 一条素材同时是 odd-one 题 + true-false 题 |
| 全部题型都是「四选一」 | 28/28 kind | **高** | 题型多样性短板，无法测填空/判断/排序等能力 |
| english.plural 缺失率 44% | 66/153 | 低 | 走 fallback `${en}s`，可能生成错误复数（如 child→childs） |
| science-planet-order 天花板 8 | — | **中** | 八大行星就 8 个，G6 用户做几遍就穷尽 |
| science-body-system 天花板 8 | — | **中** | 8 大系统已饱和 |

---

## 7. 样本题（每学科 1 道动态生成的实际题面）

> 用 `userId='audit', grade=4, difficulty=2` seed 生成。

**语文 chinese**（kind: chinese-pinyin）：
```json
{
  "prompt": "词语\"快乐\"的拼音是？",
  "choices": ["kuài lè", "měi lì", "rèn zhēn", "lì kè"],
  "answer": "kuài lè",
  "knowledgePoint": "pinyin"
}
```

**数学 math**（kind: math-mul, a=14, b=3）：
```json
{
  "prompt": "计算：14 × 3 = ?",
  "choices": ["42", "56", "39", "17"],
  "answer": "42",
  "knowledgePoint": "mul"
}
```

**英语 english**（kind: english-vocab-cn, word={en:'red',zh:'红色'}）：
```json
{
  "prompt": "\"红色\" 的英文是？",
  "choices": ["red", "blue", "green", "yellow"],
  "answer": "red",
  "knowledgePoint": "vocab-en-zh-g1"
}
```

**科学 science**（kind: science-animal-class, word={animal:'青蛙', class:'两栖动物'}）：
```json
{
  "prompt": "青蛙 属于哪一类动物？",
  "choices": ["两栖动物", "鸟类", "鱼类", "哺乳动物"],
  "answer": "两栖动物",
  "knowledgePoint": "animal-class-g1-base"
}
```

**逻辑 logic**（kind: logic-odd-one, items=['苹果','香蕉','铅笔','梨']）：
```json
{
  "prompt": "找出不同类的一项：苹果、香蕉、铅笔、梨",
  "choices": ["苹果", "香蕉", "铅笔", "梨"],
  "answer": "铅笔",
  "knowledgePoint": "odd-one-g3-base"
}
```

---

## 8. 与现有文档对照（QUESTION_BANK_STATUS.md）

| 项 | QUESTION_BANK_STATUS.md (v1.0 沈喆盘点) | 本报告 (v1.0.1 后实测) | 一致？ |
|----|------------------------------------------|----------------------|--------|
| 总模板数 | 140 (51+22+25+21+21) | 140 ✓ | ✓ |
| 总素材数 | 359 (0+153+80+65+61) | 359 ✓ | ✓ |
| 理论题量 | ~6400+ | ~6400+（沿用同口径） | ✓ |
| math G1-G6 | 7/11/11/12/7/3 | 7/11/11/12/7/3 ✓ | ✓ |
| english G1-G5 | 4/6/6/5/1 | 4/6/6/5/1 ✓ | ✓ |
| chinese G1-G5 | 5/6/7/5/2 | 5/6/7/5/2 ✓ | ✓ |
| logic G1-G6 | 3/5/5/4/3/1 | 3/5/5/4/3/1 ✓ | ✓ |
| science G1-G6 | 2/3/5/5/4/2 | 2/3/5/5/4/2 ✓ | ✓ |
| science G1 评价 | "偏薄（仅 animal-class 2 个）" | 同 | ✓ |
| english G5 评价 | "偏薄（仅 sentence-g5-extend 1 个）" | 同 | ✓ |

**全部主数据吻合**。本报告补充了 STATUS.md **未提及**的内容：
1. **真实知识点天花板分析**（science-planet 仅 8、body-system 仅 8）
2. **一物多用素材问题**（science/logic 每条 word 跨 4 kind）
3. **G6+ 完全空白**（v1.0 文档只看到 G1-G6，未提初中以上）
4. **全题型都是四选一**这一结构性短板
5. **重复素材统计**（chinese 80→65 唯一拼音；english 153→138 唯一词对）

---

## 9. 结论 + 建议（给 NG 决策用）

### 9.1 题库现状强弱
**强**：
- math 题型最丰富（10 类 × 各难度），完全够用到 G6
- english/chinese 词库素材丰富（>80 条），低年级可流畅生成
- 校验机制完备（启动时 validateQuestionBankData 兜底）
- RNG seed 化保证每用户每天题面唯一但可重现，**架构是好的**

**弱**：
- **题型单一性是最大问题**：28 种 kind 全部 = 四选一。这从根本限制了能力测试维度
- **G5 进阶段陡崖**：english/chinese 在 G5 只新增 1-2 模板，G6+ 完全停滞
- **science 知识点天花板低**：八大行星、八大系统已饱和；高年级科学严重缺料
- **一物多用素材**导致真实知识点 ≈ 素材数 / 4（science/logic）
- 无知识图谱 / 知识点树（knowledgePoint 字段=template.id，无层级）

### 9.2 学习强化专项 Phase 1 建议优先级

| 优先级 | 项目 | 工作量预估 | NG 决策点 |
|--------|------|-----------|----------|
| **P0** | 引入"填空题"题型（math+chinese+english 各 1 kind 试点） | 2 人日（沈喆 + 陆衡） | 是否加新题型？ |
| **P0** | 引入"判断题"题型（science+logic 各 1 kind 试点） | 1 人日 | 同 |
| **P1** | 补 english/chinese G5-G6 模板（各 5 个） | 1 人日（沈喆） | 暂不需要 |
| **P1** | 补 science 高年级题型：化学/物理/生物常识各 1 kind | 2 人日 | 是否补新 kind？ |
| **P2** | 引入知识点树（替换扁平 knowledgePoint=template.id） | 3 人日（沈喆 + 林墨） | 是否做精准学习路径？ |
| **P2** | 解耦 science/logic 一物多用素材为独立列表 | 0.5 人日（数据迁移） | 暂不需要 |
| **P3** | 补 G7-G12（初中以上）模板 + 词库 | 5 人日 | 用户群是否覆盖初中？ |
| **P3** | 补 history / geography / art 新学科 | 每学科 3 人日 | 学科边界扩到哪？ |

### 9.3 是否需要清洗低质题？
- **不需要清洗**：现有 140 模板 + 359 素材**没有低质条目**（validator 卡住了）
- **可优化**：chinese 80 条里 15 条拼音重复（同 text+pinyin），可去重压缩到 65 条独立词
- **可优化**：english 缺 plural 字段的 66 条建议手动补全（避免 fallback `${en}s` 生成 `childs` 之类错误）

---

## 10. 附录：本盘查使用的命令与统计逻辑

数据源（**只读**，未修改）：
- `D:\pet-paradise\pet-paradise\server\data\question-bank\chinese.json`
- `D:\pet-paradise\pet-paradise\server\data\question-bank\math.json`
- `D:\pet-paradise\pet-paradise\server\data\question-bank\english.json`
- `D:\pet-paradise\pet-paradise\server\data\question-bank\science.json`
- `D:\pet-paradise\pet-paradise\server\data\question-bank\logic.json`

出题引擎源码：
- `D:\pet-paradise\pet-paradise\server\game-logic.mjs` line 589-776
  - `templateFactories`：28 个 kind 的 prompt/answer/choices 生成函数
  - `generateQuestionSet`：核心调度（seed → shuffle → 填参 → 出题）
  - `validateQuestionBankData`：JSON schema 校验

统计方法：python3 标准库 json + collections.Counter，全部用 sandbox bash 读取（Linux mnt）+ Read 工具验证（Windows 真实）。

---

## 11. 变更记录

| 日期 | 操作 | 操作人 |
|------|------|--------|
| 2026-05-24 | 创建本盘查报告（v1.0.1 后基线） | 沈喆 |
