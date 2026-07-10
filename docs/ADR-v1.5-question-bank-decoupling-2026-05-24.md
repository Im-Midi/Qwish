# ADR v1.5 题库异构 word 解耦方案

- 状态：Proposed（v1.5 实施）
- 作者：沈喆（题库专家）
- 日期：2026-05-24
- 关联：ADR-v1.4-question-bank-mysql-migration、PM 第 21 轮 hotfix（subjectNames）、PM hotfix v1.1.0（kindFiltered）

---

## 1. 背景

v1.4 MySQL 迁移脚本（`scripts/migrate-question-bank-mysql.mjs`）首跑日志显示：
- 全学科生成 ~14k 题，其中 **477 invalid 题被静默丢弃**（原 `return { inserted: false, invalid: true }` 无 reason）。
- science 学科 invalid 占比最高（粗估 >60% 集中在 science）。

v1.4 P0 已落地 invalid 明细化（详见 commit），下一步必须解决根因 —— science.json 的 word schema 异构。

---

## 2. 现状诊断

### 2.1 science 的 word 是"九字段并集"

`server/data/question-bank/science.json` line 227+ 每条 word 对象同时含 9 个不同维度字段：

```json
{
  "animal": "青蛙", "class": "两栖动物",
  "planet": "水星", "order": 1,
  "from": "水", "to": "水蒸气", "change": "汽化",
  "organ": "心脏", "system": "循环系统"
}
```

这一条 word **同时供 4 个独立模板使用**：

| 模板 kind | 用到的字段 | factory（game-logic.mjs:838-841） |
|-----------|-----------|----------------------------------|
| `science-animal-class` | animal, class | `${word.animal} 属于哪一类动物？` → `word.class` |
| `science-planet-order` | planet, order | `太阳系中第 ${word.order} 颗行星是？` → `word.planet` |
| `science-state-change` | from, to, change | `${word.from} 变成 ${word.to} 的过程叫做？` → `word.change` |
| `science-body-system` | organ, system | `${word.organ} 主要属于人体哪个系统？` → `word.system` |

### 2.2 kindFiltered 失效

v1.1.0 PM hotfix 在 `game-logic.mjs:1976-1982` 加了 `kindFiltered` —— 若 word 池里有 `word.kind === template.kind` 严格匹配的，就只用严格匹配的。

但 **science word 全部没有 kind 字段** → `strictMatched.length === 0` → 落回通用池 → 每个模板都用同一个"九字段并集" word。

### 2.3 invalid 是怎么产生的

举例 `science-body-system` 模板 + word `{ animal: "青蛙", organ: "心脏", system: "循环系统", ... }`：
- prompt: "心脏 主要属于人体哪个系统？" → answer "循环系统" ✅
- 但 `safeChoices(words, word, 'system')` 从池里抽 distinct `system` 值。若池子里 6 条 word 的 system 字段刚好都是同一个（如某次 shuffle 后头部全是"消化系统"），choices.length < 2 → invalid `too-few-choices`。
- 更糟：某些后加 word（line 283+ 带 `id` 字段那批，但仍无 kind）字段缺失或重复，会触发 `answer-not-in-choices`。

PM hotfix v1.3.x 给"新加 word 批量加 kind"只覆盖了部分，老的 5 条 word（line 227-282）和九字段并集结构没动。

---

## 3. 拆分方案（v1.5 实施）

### 3.1 word 池按 kind 拆为 4 个独立池

将 science.json 的 `words: []` 拆为：

```json
{
  "subject": "science",
  "templates": [...],
  "wordsByKind": {
    "science-animal-class": [
      { "kind": "science-animal-class", "animal": "青蛙", "class": "两栖动物" },
      { "kind": "science-animal-class", "animal": "麻雀", "class": "鸟类" },
      ...
    ],
    "science-planet-order": [
      { "kind": "science-planet-order", "planet": "水星", "order": 1 },
      { "kind": "science-planet-order", "planet": "金星", "order": 2 },
      ...
    ],
    "science-state-change": [
      { "kind": "science-state-change", "from": "水", "to": "水蒸气", "change": "汽化" },
      ...
    ],
    "science-body-system": [
      { "kind": "science-body-system", "organ": "心脏", "system": "循环系统" },
      ...
    ]
  },
  "words": []  // 保留空数组兼容老代码读取
}
```

### 3.2 game-logic.mjs 读取兼容层

在 `kindFiltered` 之前加一层：

```js
const kindBucket = selectedBank.wordsByKind?.[template.kind];
const wordsSource = kindBucket?.length ? kindBucket : selectedBank.words;
const strictMatched = wordsSource.filter(w => w?.kind && w.kind === template.kind);
```

老学科（chinese/math/english/logic/history/geography）不带 wordsByKind 字段，走老逻辑零回归。

### 3.3 迁移规模

- science 当前 word 数 ~30+ 条（含 PM hotfix 第 15 轮加的批次）
- 拆完 4 个池预计每池 8-15 条
- factory choices 抽样从池子大小 N 中抽 4，N >= 4 即可保证 `too-few-choices` 不发生

### 3.4 验证指标

v1.5 上线后重跑 `npm run mysql:migrate:questions`，**science 的 invalidReasons 应 < 10 条/千题**（v1.4 实测 >300/千题）。

---

## 4. 为什么 v1.4 不直接改 science.json

1. **风险大**：科学题库已 200+ 行，多人维护，直接拆容易撞合并冲突；
2. **链路联动**：拆完要同步改 game-logic.mjs 的 wordPool 选择 + admin 后台的 material 列表渲染；
3. **v1.4 范围**：P0 是"看到 invalid 是什么"，看清楚再动结构；
4. **沙盒约束**：v1.4 本轮沙盒明确禁止改 game-logic.mjs。

---

## 5. v1.5 执行步骤

1. 韩明：在 admin 后台加"按 kind 维护 material"页面（先支撑数据录入）；
2. 沈喆：写脚本把现有 science.words 自动拆分到 wordsByKind（含去重）；
3. 陆衡：MySQL question_materials 表加 `template_kind` 列，迁移脚本同步；
4. 柯林：写 e2e 用例覆盖 4 个 science kind，断言 invalid < 1%；
5. PM 整合 + 灰度上线。

---

## 6. 影响面

- **不影响**：现有 v1.4 已生成入库的 question 数据（已 approved 即可用）；
- **重新生成**：v1.5 上线后建议清空 science 的 generated 状态题，重跑迁移；
- **回滚**：保留 `words: []` 字段 → game-logic 兼容层短路 → 一行回滚。

---

## 7. 决策

✅ 接受。v1.4 只落 invalid 明细化；word 池拆分留 v1.5。
