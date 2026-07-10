# DeepSeek 知识天梯 真实联调测试报告

- 日期：2026-05-24
- 作者：沈喆（后端）
- 范围：`server/routes/knowledge-ladder.mjs` v1.3.0 → v1.3.1 真实联调验证
- 前置：NG 已在 `.env` 配置 `DEEPSEEK_API_KEY`，张策 PM 已下 hotfix 即配置即开放天梯

---

## 1. 本轮改动摘要

| 项 | 改动 | 行号 |
|---|---|---|
| 调用日志 | 入口 / 成功 / 失败 / 超时 4 段 console 日志 | fetchDeepSeekQuestion 函数体 |
| Prompt 优化 | 教师身份 + 4 选项 ABCD + 迷惑选项 + 字数解析约束 | 优化后 prompt 块 |
| 响应解析容错 | JSON.parse → markdown fence 提取 → `{...}` 贪婪截取，三级 fallback | extractJsonFromMarkdown |
| answer 容错 | 大小写 / `'A选项'` 取首字符 / 选项内容反查 index | normalizeAnswerLetter |
| choices 容错 | 多于 4 截断，少于 4 补 X/Y/Z | choices padding 块 |
| 成本控制 | DAILY_CALL_LIMIT=200/天，超出 503 | 文件顶部常量区 |
| Admin 配额接口 | `GET /api/admin/knowledge-ladder/quota` | admin 路由块新增 |
| 前后端字段对齐 | publicQuestion 双发 `prompt`/`question` + `knowledgePoint`；answer 路由双发 `rewards.{exp,equipment}`；status 路由补 `currentProgress`/`totalQuestions`/`history` | publicQuestion + /status + /answer |

---

## 2. 测试 Case 1：标准成功流（NG 联调首选）

**请求**
```
POST /api/knowledge-ladder/next
Cookie: <login session>
Content-Type: application/json

{ "subject": "math", "grade": 3, "difficulty": 2 }
```

**预期 200 返回（示例）**
```json
{
  "id": "kl-1716567890123-a3f9c2",
  "question": "小明有 12 个苹果，分给 4 个同学，每人分得几个？",
  "prompt": "小明有 12 个苹果，分给 4 个同学，每人分得几个？",
  "knowledgePoint": "math",
  "choices": ["2", "3", "4", "6"],
  "subject": "math",
  "grade": 3,
  "difficulty": 2,
  "source": "deepseek"
}
```

**预期服务端日志**
```
[deepseek] calling DeepSeek API: { subject: 'math', grade: 3, difficulty: 2, hasKey: true }
[deepseek] response OK: {
  questionPreview: '小明有 12 个苹果，分给 4 个同学...',
  tokenUsage: { prompt_tokens: 158, completion_tokens: 92, total_tokens: 250 },
  latencyMs: 1820,
  quotaUsed: 1,
  quotaRemaining: 199
}
```

**注意：answer/explanation 字段不返回前端**（脱敏在 publicQuestion）

---

## 3. 测试 Case 2：DeepSeek 超时（20s）

**触发方式**：DeepSeek 服务慢 / 网络抖动 / 大流量。

**预期行为**：
- 20 秒后 AbortController 触发 abort
- catch 把 AbortError 包成 `{ status: 504, message: 'DeepSeek 请求超时（20s）' }`
- /next 路由捕获后返回 `504 { error: 'DeepSeek 出题失败：DeepSeek 请求超时（20s）', code: 'DEEPSEEK_FAIL' }`

**预期日志**
```
[deepseek] calling DeepSeek API: { ... }
[deepseek] TIMEOUT after 20s
```

**前端处理**：app.js `loadKnowledgeLadderNext` catch 块会显示 `取题失败：DeepSeek 出题失败...`，NG 自己点"开始答题"重试即可。

**Fallback 说明**：当前 NOT 自动降级到 stub 题；若需要更稳建议 v1.4 加 cache fallback：捕获 502/504 后从 `db.knowledgeLadderQuestions` 随机抽一题（不命中 answered set）。

---

## 4. 测试 Case 3：DeepSeek 返回非严格 JSON（已知偶发）

**场景**：即使 `response_format: { type: 'json_object' }`，DeepSeek 偶尔会返回 markdown fence 包裹的 JSON，或多余前缀文字。

**容错三级**：
1. 直接 `JSON.parse(raw)` — 大多数情况
2. 失败 → `extractJsonFromMarkdown` 解析 ```` ```json ... ``` ```` fence
3. 都失败 → 找第一个 `{` 到最后一个 `}` 贪婪 substring → JSON.parse

**预期日志**（第 2 路径触发）
```
[deepseek] WARN: extracted JSON from markdown fence (model violated json_object contract)
[deepseek] response OK: { ... }
```

**answer 字段容错示例**
- 模型回 `"answer": "B."` → 取首字符 `B` ✓
- 模型回 `"answer": "北京"`，choices=["上海","北京","广州","深圳"] → 反查 index=1 → `B` ✓
- 模型回 `"answer": "选项 A 内容"`，模糊匹配 choices[0] 包含/被包含 → `A` ✓
- 模型回 `"answer": "无法判断"` → 抛 502 "answer 无法识别"

---

## 5. NG 调试 checklist（浏览器 F12 + 后端 console）

1. 登录普通账号 → 切到「🏆 知识天梯」tab
2. 点"开始答题" → F12 Network 面板看 `POST /api/knowledge-ladder/next`
   - **status 200**：正常出题，看 Response 里有 `id`/`question`/`prompt`/`choices`
   - **status 502**：DeepSeek 调用失败，看 server console `[deepseek] FAIL:` 的 status + body
   - **status 503**：今日 200 次配额满了（重启 server 进程即清零）
   - **status 504**：超时，可能 NG 网络/DeepSeek 服务慢
3. server console 应能看到：
   ```
   [deepseek] calling DeepSeek API: { subject: ..., hasKey: true }
   [deepseek] response OK: { questionPreview, tokenUsage, latencyMs, quotaRemaining }
   ```
4. 选个答案 → 看 `POST /api/knowledge-ladder/answer` → 200 含 `{ correct, rewards: { exp, equipment } }`
5. **每 10 题**：装备掉落，弹 toast；admin 进 `/admin` 查 `equipmentInventory`
6. 配额查看（admin 账号）：`GET /api/admin/knowledge-ladder/quota` → `{ limit:200, dailyCallCount, remaining, dateKey }`
7. 如要重置配额（联调时反复测）：重启 `node server/index.mjs` 即可（计数在 process memory 中）

---

## 6. 留给 v1.4 的事

- 把 dailyCallCount 持久化到 db / Redis，多 worker / 重启不丢
- 失败自动 fallback 到题库缓存（不直接 502 把 NG 拒之门外）
- 把 prompt 里 `subject` enum 强制白名单（防注入，目前路由层已 enum 兜底）
- 把 NG 配的 key 配额迁到 DeepSeek 企业账号，提高 5000/天 限流上限
- 预生成下周题库（周五凌晨批量打）

---

## 7. 已知前后端契约不一致已修补（双发 alias）

| 端点 | 前端用字段 | 后端原字段 | 现在做法 |
|---|---|---|---|
| GET /status | currentProgress, totalQuestions, history | userProgress.todayAnswered 等 | 同时发两套 |
| POST /next（response） | question.prompt, question.knowledgePoint | question.question | publicQuestion 双发 prompt+question + knowledgePoint(fallback subject) |
| POST /answer（response） | rewards.exp, rewards.equipment | expGained, equipmentReward | 同时发 rewards + 原字段 |

未来 v1.4 由柯林统一文档后，前端可清理只用 rewards.* / prompt，后端再去掉旧字段。
