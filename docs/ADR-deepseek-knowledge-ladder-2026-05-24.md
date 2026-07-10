# ADR — DeepSeek 知识天梯（v1.3.0）

- 日期：2026-05-24
- 作者：柯林（QA）
- 状态：Accepted（框架就绪，真实联调待 v1.4）
- 实施：沈喆（`server/routes/knowledge-ladder.mjs`）+ 柯林（前端 renderKnowledgeLadder）

---

## 1. 背景

NG 提出：「除了固定题库，能不能让 AI 出题？」
v1.3.0 决策：接 DeepSeek API，**每周六开放**一次「知识天梯」高难度挑战，答题奖励异常高（exp 1.5×）+ 装备掉落。

设计目标：
1. 不替代主题库，仅作为周末专属挑战
2. 出题质量可控（response_format 强约束）
3. 成本可控（每天调用上限、缓存复用）
4. 用户体验稳（DeepSeek 失败有 fallback）

---

## 2. 周六开放检查规则

```js
function isLadderOpen(now = new Date()) {
  return now.getDay() === 6;  // 周六，CST 时区
}
function nextSaturday(now = new Date()) {
  const d = new Date(now);
  const day = d.getDay();
  const diff = (6 - day + 7) % 7 || 7;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}
```

返回给前端 `/status`：
```json
{
  "isOpen": false,
  "nextOpenAt": "2026-05-30T00:00:00+08:00",
  "currentProgress": 0,
  "totalQuestions": 10,
  "history": [{ "date": "2026-05-17", "correct": 8, "total": 10, "exp": 1200 }]
}
```

- 非周六：isOpen=false，前端显示倒计时 + 历史
- 周六：isOpen=true，可调 `/next` 取题

---

## 3. DeepSeek API 调用

### 3.1 endpoint

```
POST https://api.deepseek.com/v1/chat/completions
Authorization: Bearer ${DEEPSEEK_API_KEY}
Content-Type: application/json
```

### 3.2 prompt 框架（沈喆）

```js
const systemPrompt = `你是一个为小学 ${grade} 年级学生出题的命题专家。
科目：${subject}（math/chinese/english/science/logic/history/geography 之一）
要求：
1. 输出严格 JSON，符合 schema
2. 难度偏挑战（比日常训练高 1-2 档）
3. 四选一单选题
4. 答案必须从 choices 中选 1 个完整字符串（不要 'A' / 'B'）
5. explanation 50 字以内，讲透为什么
6. 不要出敏感、政治、宗教内容`;

const userPrompt = `请出 1 道 ${subject} 单选题，知识点：${knowledgePoint}`;

const body = {
  model: 'deepseek-chat',
  messages: [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt },
  ],
  response_format: { type: 'json_object' },  // 强 JSON 约束
  temperature: 0.7,
  max_tokens: 500,
};
```

### 3.3 response schema

```json
{
  "prompt": "下列哪个数是质数？",
  "choices": ["4", "6", "7", "9"],
  "answer": "7",
  "explanation": "质数是只能被 1 和自身整除的数...",
  "knowledgePoint": "质数判断"
}
```

校验（沈喆 parse 后做）：
- `choices.length === 4`
- `choices.includes(answer)`
- 任何字段缺失/类型错 → 抛错，触发 fallback

### 3.4 失败 fallback

DeepSeek 超时 / 5xx / parse 失败：
- 立即从 `db.knowledgeLadderQuestions[]` 取一道已缓存历史题
- 若缓存空 → 返回 503 + 提示「本周题库暂不可用，请稍后」

---

## 4. 题目缓存策略

```ts
db.knowledgeLadderQuestions: Array<{
  id: 'kl-{date}-{n}',
  generatedAt: ISO8601,
  subject: string,
  grade: number,
  knowledgePoint: string,
  prompt: string,
  choices: [4],
  answer: string,
  explanation: string,
  servedCount: number,  // 已发给多少用户
}>
```

复用规则：
1. 同周内（周六 00:00 - 周日 23:59）生成的题，全部用户共享
2. 同一用户在同周内不重复发同题（按 userId + qid 去重）
3. 用户答完返回 `correct/incorrect` 后 `servedCount++`
4. 周一凌晨脚本归档（移到 `db.knowledgeLadderQuestionsArchive[]`，主表清空）

理由：
- DeepSeek 单题调用约 2K tokens ≈ 0.001 USD，1000 学生独立题 = 1 USD/周，可接受
- 共享题降到 1/100，但失去个性化 → 折中：**每知识点缓存 10 题，用户从中随机抽**
- 答题进度独立（同题对 A 显示「下一题」，对 B 也算从 1 开始）

---

## 5. 装备奖励抽奖概率

每答对 10 题掉一件装备（10/20/30... 题数节点）：

| rarity | 概率 | 备注 |
|---|---|---|
| common 凡品 | 60% | 主流，6 项 baseStats 各 +1-5 |
| uncommon 良品 | 25% | 各 +3-8 |
| rare 精品 | 10% | 各 +5-12 |
| epic 极品 | 4% | 各 +8-18 |
| legendary 紫品 | 1% | 各 +12-25 |

实现（沈喆）：
```js
function rollEquipment(seed) {
  const r = Math.random();
  let rarity = 'common';
  if (r < 0.01) rarity = 'legendary';
  else if (r < 0.05) rarity = 'epic';
  else if (r < 0.15) rarity = 'rare';
  else if (r < 0.40) rarity = 'uncommon';
  // 随机槽位 + 随机模板（从 db.equipmentItems[] 同稀有度池中抽）
  return generateEquipmentInstance(rarity);
}
```

防刷：
- 一周内同用户最多掉 5 件 legendary（极小概率仍要 cap）
- 答错不掉装备
- 同题不重复奖励（防刷题脚本）

---

## 6. 答题 exp 奖励倍率 1.5×

公式：
```js
exp = applyAnswerRewards.baseExp * 1.5
```

理由：天梯题难度高 + 仅周末，应有显著奖励。
不叠加：天梯题不计入 streak（避免周日掉连胜）、不进错题本（独立挑战）。

---

## 7. 5 个 endpoint（沈喆）

| Method | Path | 说明 |
|---|---|---|
| GET | `/api/knowledge-ladder/status` | isOpen / countdown / progress / history |
| POST | `/api/knowledge-ladder/next` | 取下一道题（缓存优先，否则调 DeepSeek） |
| POST | `/api/knowledge-ladder/answer` | body `{ questionId, choice }` → 判对错 + 发奖 |
| GET | `/api/knowledge-ladder/history` | 当前用户历史成绩列表 |
| GET | `/api/admin/knowledge-ladder/stats` | admin：本周题目调用次数、成本估算、平均正确率 |

---

## 8. 留事项（v1.4）

### 8.1 成本控制

- **每日调用上限**：单 API key 每天 5000 次（DeepSeek 限流），超过转 fallback
- **预算告警**：日成本 > 5 USD 时给 admin 推送告警（webhook 到飞书/邮件）
- **预生成**：周五凌晨脚本批量生成下周题（错峰，避免周六瞬时高峰）

### 8.2 prompt 防注入

- userPrompt 中拼接的 `subject` / `knowledgePoint` / `grade` 走白名单（hardcoded enum）
- 不允许用户自定义字段进 prompt
- response parse 失败 → 直接 fallback，**不**把原文回显给前端（防越狱回显）

### 8.3 答案校验加强

- DeepSeek 偶尔会返回 `answer: 'B'`（违反 prompt），sanitize 后映射到 choices[1]
- explanation 中含「答案是 X」泄露 → 后端 strip 后再返回

### 8.4 真实联调

v1.3.0 框架就绪但**未**接真实 key（沈喆仅 mock + fallback 路径打通）。
v1.4 启动条件：
1. NG 申请 DeepSeek 企业账号
2. 配置 `DEEPSEEK_API_KEY` 到 prod env
3. 灰度 5% 用户验证 1 周
4. 全量开放
