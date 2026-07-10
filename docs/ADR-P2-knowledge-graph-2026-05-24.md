# ADR-P2：知识点树（Knowledge Graph）重构

> 状态：**Draft / 待 NG 拍板**
> 提出人：陆衡（Tech Lead）
> 协作：沈喆（题库）/ 林墨（学习路径） / 韩明（题型扩展）
> 日期：2026-05-24
> 关联：`docs/QUESTION_BANK_AUDIT_2026-05-24.md` § 9.2 P2 / `server/data/learning-paths/default.json` / `server/game-logic.mjs` line 599-786
> 决策建议：**Wait（v1.1 起埋字段，v2.0 起强制 + 数据迁移）**

---

## 1. 背景（Why now）

### 1.1 当前模型
游戏的"学习推荐"目前是**学科 (subject) 粒度**：

```
推荐入口 → 选学科 (5 选 1) → generateQuestionSet({subject, difficulty}) → 随机抽 5 题
```

- `templates[].id` 例：`pinyin-g1-base`、`add-g2-carry`
- `templates[].kind` 例：`chinese-pinyin`、`math-add`（共 28 个）
- `learning-paths/default.json` 节点 → 已有 `subject + knowledgePoint`，但 `knowledgePoint` 只是 `template.id` 截短（如 `"add"`、`"vocab-color"`），**无层级、无前置关系**
- `generateQuestionSet` 出题时返回 `knowledgePoint: template.id`（line 782），平铺无树

### 1.2 痛点
1. **错题本无法聚类复习**：错了 5 道 `add-g1-ten` + 3 道 `add-g2-carry`，前端只能各显示一条，看不出"加法整体薄弱"
2. **掌握度只能算学科粒度**：成就/数据看板只显示 "math 75%"，看不到 "math.add 100% / math.fraction 30%"
3. **推荐没有先后顺序**：用户跳过加法直接学分数，系统不警告
4. **一物多用素材跨知识点**：science 一条 word 同时支撑 `animal-class + planet-order + state-change + body-system` 4 个 kind（见 audit § 5.3），导致"知识点"模糊
5. **沈喆 audit § 9.1 弱点 #5**：无知识图谱，扁平 `knowledgePoint = template.id`

---

## 2. 调研结论

### 2.1 28 个 kind 能否复用为知识点 ID？
**部分可以，但需重塑**。28 个 kind 的命名已天然带有"学科-知识点"二层结构：

| 学科 | kind 数 | 现有 kind |
|------|--------|----------|
| chinese | 5 | pinyin / synonym / antonym / classifier / sentence-order |
| math | 10 | add / sub / mul / division / word-apples / word-share / area / perimeter / fraction / average |
| english | 5 | vocab-color / vocab-cn / article / plural / sentence |
| science | 4 | animal-class / planet-order / state-change / body-system |
| logic | 4 | sequence-plus / sequence-double / odd-one / true-false |

**评估**：
- 28 个 kind 直接对标"二级知识点"基本能成立
- 但 **chinese-classifier** 这种粒度太粗（一级名词量词全混在一起），需进一步拆细
- **math-word-apples / math-word-share** 是"应用题载体"不是知识点，应规整为 `math.application.add` / `math.application.divide`
- **science 一物多用** 必须解耦（见 § 2.3）

→ **结论**：kind 是好的起点，但 P2 不止于"重命名"，需补一级（章节）+ 重新拆分二级（部分 kind 要拆/合）

### 2.2 learning-paths/default.json 现有 knowledge_point 字段？
**有，但是"伪字段"**。当前 `nodes[].knowledgePoint` 形如 `"add"`、`"vocab-color"`、`"pinyin"`，仅作为推荐时的 `focusKnowledgePoint` 过滤参数（见 game-logic.mjs:757-758），**没有任何前置关系/层级关系数据结构**。

```jsonc
// 当前
{ "id": "math-add", "subject": "math", "knowledgePoint": "add", "order": 1 }
// 期望 (P2 后)
{ "subject": "math", "knowledgePointId": "math.arithmetic.add",
  "prerequisites": ["math.counting.within-20"], "order": 1 }
```

### 2.3 science / logic 一物多用是知识点树的"反例"
- 一条 word 既是"动物分类素材"又是"行星排序素材"，这违反"一物对一知识点"
- 重构方案：**词库按 kind 拆成多个文件 / 一份 word 只保留对应 kind 的字段**
- 工作量：science 65 条 + logic 61 条 → 约 0.5 人日（沈喆，自动化脚本拆分 + 人工核对）

---

## 3. 提议方案

### 3.1 三层级树形结构
```
学科 (Subject)   →   章节 (Chapter)        →   知识点 (KnowledgePoint)
────────────────────────────────────────────────────────────────────
math              arithmetic               add / sub / mul / div
math              geometry                 area / perimeter
math              fraction-decimal         fraction / average
math              counting (新增)          within-10 / within-20 / within-100
chinese           pinyin                   tone / shengmu / yunmu / mixed
chinese           vocabulary               synonym / antonym / classifier
chinese           grammar                  sentence-order
english           vocabulary               color / fruit / animal / cn↔en
english           grammar                  article / plural / sentence
science           biology                  animal-class / body-system
science           astronomy                planet-order
science           chemistry                state-change
logic             pattern                  sequence-plus / sequence-double
logic             classification           odd-one
logic             reasoning                true-false
```

### 3.2 知识点 ID 命名规范
```
<subject>.<chapter>.<point>[.<variant>]

✓ math.arithmetic.add
✓ math.arithmetic.add.within-10
✓ chinese.pinyin.first-tone
✓ english.vocab.color
✗ math-add (旧)
✗ pinyin (旧)
```

规则：
- 全小写，连字符 `-` 用于多词点名，点号 `.` 分隔层级
- 最多 4 层，第 4 层是变体（如难度/范围）
- 跨学科共享需用前缀别名（如 logic 借数学：`logic.numeric.sequence` 而非 `math.sequence`）
- 与 `templates[].kind` 通过 `kindToKnowledgePoint` 映射表对接，**不强行重命名 kind**（避免破坏现网）

### 3.3 数据模型（新增字段，老字段保留）
**templates[]** 增字段：
```jsonc
{
  "id": "add-g1-ten",
  "kind": "math-add",                              // 保留
  "minGrade": 1,
  "knowledgePoint": "math.arithmetic.add.within-10",  // 新
  "prerequisites": ["math.counting.within-20"]        // 新（可空）
}
```

**learning-paths nodes[]** 增字段：
```jsonc
{
  "id": "math-add",
  "subject": "math",                                // 保留
  "knowledgePoint": "add",                          // 保留旧（兼容 focusKnowledgePoint）
  "knowledgePointId": "math.arithmetic.add",        // 新（树节点 ID）
  "prerequisites": ["math.counting.within-20"]      // 新
}
```

**新文件** `server/data/knowledge-graph.json`（树的真身）：
```jsonc
{
  "version": 1,
  "subjects": {
    "math": {
      "chapters": {
        "arithmetic": {
          "title": "四则运算",
          "points": {
            "add":      { "title": "加法",   "minGrade": 1, "prerequisites": [] },
            "sub":      { "title": "减法",   "minGrade": 1, "prerequisites": ["math.arithmetic.add"] },
            "mul":      { "title": "乘法",   "minGrade": 2, "prerequisites": ["math.arithmetic.add"] },
            "division": { "title": "除法",   "minGrade": 3, "prerequisites": ["math.arithmetic.mul"] }
          }
        }
      }
    }
  }
}
```

### 3.4 错题本 / 掌握度按知识点聚类
- `wrongBook[].knowledgePointId`（存）→ 前端按此聚类
- `userMastery: { "math.arithmetic.add": 0.85, "math.arithmetic.fraction": 0.32 }` (新增表)
- 老 `userMastery: { "math": 0.75 }` 保留（聚合视图用）

---

## 4. 迁移路径

| 阶段 | 时间 | 动作 | 兼容性 |
|------|------|------|--------|
| **v1.1** | 6 月 | 引入 `knowledge-graph.json` 树文件 + `kindToKnowledgePoint` 映射；新字段全部"软可选" | 100% 兼容旧推荐 |
| **v1.2** | 7 月 | learning-paths / templates 全量回填 `knowledgePoint`（脚本生成，沈喆校验） | 旧 `knowledgePoint=template.id` 字段保留作 fallback |
| **v1.3** | 8 月 | 错题本 + 数据看板 UI 切到知识点聚类（双轨：学科视图 + 知识点视图） | 用户可在设置里选旧视图 |
| **v2.0** | 9 月 | 强制要求每个 template 有 `knowledgePoint`，旧字段下线 | **断版升级**，需用户数据迁移脚本 |

---

## 5. 风险与缓解

| 风险 | 等级 | 缓解 |
|------|------|------|
| 老用户错题本字段缺失 → 用户进度归零感 | **高** | 迁移脚本按 `wrongBook[].subject + kind` 反查 `kindToKnowledgePoint` 自动回填；保留"未分类"分桶兜底 |
| science / logic 一物多用导致拆分歧义 | 中 | 单条 word 按"使用频率最高 kind"归属，其它字段在新结构里复用同一 ID 但只在对应 kind 字典里出现 |
| 沈喆产新题时漏填 knowledgePoint | 中 | `validateQuestionBankData` 在 v2.0 加 require check；v1.x 阶段加 warn 日志 |
| 知识点 ID 命名后期反复改 → 引用断裂 | 中 | 引入 `aliases: ["旧名"]` 字段；任何 rename 需双写一个版本 |
| 跨学科前置关系（如逻辑题依赖数学） | 低 | 允许 `prerequisites` 跨学科，UI 提示"该题需先完成 X" |
| 性能：每次出题查图 | 低 | 启动时 cache，`O(1)` 查询 |

---

## 6. 工作量估算

| 任务 | 人 | 人日 |
|------|----|----|
| 知识点 ID 规范文档 + `knowledge-graph.json` 初版（28 节点 → 拆分到 ~50 节点） | 沈喆 | 1.5 |
| `kindToKnowledgePoint` 映射 + game-logic 注入 `knowledgePoint` 到出题结果 | 陆衡 | 0.5 |
| `learning-paths/default.json` 字段回填 + UI 适配章节展示 | 林墨 | 1.0 |
| science / logic 一物多用素材拆解 | 沈喆 | 0.5 |
| 错题本聚类视图（前端） | 林墨 | 1.5 |
| 用户掌握度表结构 + 迁移脚本（旧学科聚合 → 新知识点） | 陆衡 | 2.0 |
| 测试（柯林） | 柯林 | 1.0 |
| **小计（v1.1 + v1.2）** | | **8 人日** |
| v2.0 强制迁移 + 旧字段下线 + 数据迁移上线 | 陆衡+柯林 | +2 |
| **总计（含 v2.0）** | | **~10 人日** |

audit § 9.2 原估 3 人日 → **低估了用户掌握度迁移和 UI 适配**。

---

## 7. 决策建议

> **推荐：Wait（不立刻全量做，但 v1.1 开始埋字段）**

**理由**：
1. **目前最大短板不是知识点粒度，是题型多样性**（28 kind 全四选一，audit § 9.1）→ 知识点树重构对用户感知提升边际收益不如新题型
2. **v1.0 上线才 1 周**，用户进度数据少，迁移成本低 ≈ 越早动越省事；但 **8 人日是一笔大投入**，应等 P0/P1 题型扩展（韩明）落码后做
3. **v1.1 埋新字段是低成本铺路**（0.5 人日），不影响现网，**强烈推荐先做这一步**
4. **v2.0 全量切换**需评估那时用户体量（若 >5K MAU 则迁移脚本必须有 A/B fallback）

**给 NG 的选择**：
- **A. Go-Light**：v1.1 先埋 `knowledgePoint` 字段 + 文件结构（1.5 人日），UI 不动 → 投入小、未来可选
- **B. Go-Full**：v1.1-v1.3 完成全部 8 人日 → 错题本/掌握度立刻获益，但占用 1.5 周开发时间
- **C. NoGo / 推迟到 v2**：等 P0/P1 题型扩展全部落码再说

**陆衡倾向 A**（埋字段不亏，全量切换看 NG 节奏）。

---

## 8. 附：核心代码改动点（仅供 NG 评估范围用，不在本 ADR 内落码）

- `server/game-logic.mjs:782` → `knowledgePoint: template.knowledgePoint || template.id`
- `server/game-logic.mjs:630` (validateQuestionBankData) → v2 起 require knowledgePoint
- `server/data/knowledge-graph.json` → 新文件
- `server/data/question-bank/*.json` → templates[] 增 `knowledgePoint`/`prerequisites`
- `server/data/learning-paths/*.json` → nodes[] 增 `knowledgePointId`/`prerequisites`
- `client/components/WrongBook.*` → 按 knowledgePoint 聚类视图
- `client/components/MasteryDashboard.*` → 树形 drilldown 视图
- DB schema：`user_mastery` 表（user_id, knowledge_point_id, score, updated_at）

---

## 9. 变更记录

| 日期 | 操作 | 操作人 |
|------|------|--------|
| 2026-05-24 | 初版（陆衡调研，待 NG 决策） | 陆衡 |
