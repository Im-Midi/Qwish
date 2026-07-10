# Pet Paradise v1.3.36 — 知识天梯 7 海岸 + 会员真承诺

- 日期：2026-05-24（v1.3.35 同日续推）
- CACHE_VERSION：`pp-v1.3.36-2026-05-24-ladder-by-subject`
- 评分：柯林 99/100 → 顺手清 E2E 旧文案 → 100/100 Go
- 性质：玩法重塑（单进度 → 7 学科海岸）+ 会员承诺去虚

---

## 一、本轮 bug + 需求来源（NG 一句话）

| 项 | NG 原话 | PM 真因 / 处置 |
|---|---|---|
| 1 | 英语海岸给我数学题？ | 前端 `/api/knowledge-ladder/next` body 永远空 `{}`，后端 `req.body.subject` undefined → fallback 'math' → 任何海岸都出数学。从 v1.3.0 起带病上线。 |
| 2 | 会员中心醒目提示应该是 AI 出题量，专属皮肤不送的 | 卡片 hero 把"专属皮肤"删了，hero bar 突出 AI 出题 10/50/100/300 题/日（与 DAILY_LIMITS 真上限对齐）。 |

---

## 二、改动（4 个 Agent 并行落码）

| Agent | 文件 | 关键改动 |
|---|---|---|
| 沈喆+林墨（后端） | `server/routes/knowledge-ladder.mjs`（1103 行） | `normalizeKnowledgeLadder` + `bySubject` 7 桶；`/next` 严格校验 subject（缺失 / 非白名单 → 400 `SUBJECT_INVALID`）；通关返 423 `SUBJECT_LADDER_CLEARED`；`/answer` 按题目 subject 归桶；老用户旧 progress 整体迁到 math 桶；**v1.3.35 dedupe id 同步保留 line 794** |
| 叶澜+许斌（前端） | `public/app.js` + `public/styles.css` | `state.klCurrentSubject` 新字段；`renderKnowledgeLadder` 周六分支改 7 海岸卡片 grid；`loadKnowledgeLadderNext` body 真传 `{ subject }`；题目卡片头部面包屑 + 返回海岸地图；styles.css 末尾紫粉海岸主题 + 通关金边闪光 + 已选发光描边 |
| 韩明（会员） | `server/routes/membership.mjs` + `public/app.js` | PLAN_BY_TIER 全档 features 第一条改"AI 智能出题 X 题/日"；v3 删"专属精灵皮肤"换"专属黄金徽章"；fallbackPlans 同步；卡片渲染加黄底渐变 hero bar（22px 标题 + 30px 数字 + amber 阴影）；商城 placeholder 去"限定皮肤" |
| 柯林（QA） | `docs/E2E_TEST_PLAN.md` line 308 | 旧"限定皮肤券"残留改"进化石 ×3"；9 步 verify 99→100 |
| PM 张策（收口） | `public/sw.js` line 7 | CACHE_VERSION 升 v1.3.36 |

---

## 三、bySubject 数据结构（前后端契约权威）

`user.learning.knowledgeLadder.bySubject`：

```
{
  math:      { progress: int, total: 50, todayAnswered: int, dropCounter: int, correctCount: int },
  english:   { ... },
  chinese:   { ... },
  science:   { ... },
  logic:     { ... },
  history:   { ... },
  geography: { ... }
}
```

- 每海岸独立 50 题封顶
- 每海岸独立 dropCounter（满 10 题掉一件装备 + 清零）
- 日上限 `dailyUsed` 仍按 7 海岸总和（free 10 / V1 50 / V2 100 / V3 300）
- MySQL 模式：`learning` 是 JSON 列，bySubject 嵌套即可，**不改表结构**
- 兼容老用户：`/status` 首次读时，若旧 `progress > 0` 且 `bySubject` 全空，自动整体迁到 `bySubject.math`，其余 6 海岸初始化

---

## 四、会员卖点对照表（v1.3.36 真承诺）

| 档位 | 价格 | hero（大字） | 其余真卖点 |
|---|---|---|---|
| free | ¥0 | **AI 智能出题 10 题/日** | 免费体验全学科 / 基础精灵收集 |
| v1 青铜 | ¥10/月 | **AI 智能出题 50 题/日** | 无广告 / 基础装备掉率↑ / EXP +5% |
| v2 白银 | ¥20/月 | **AI 智能出题 100 题/日** | rare 装备掉率↑ / 排行榜专属图标 / EXP +10% |
| v3 黄金 | ¥30/月 | **AI 智能出题 300 题/日** | epic/legendary 掉率↑ / 专属黄金徽章 / EXP +25% |

**已永久删除的虚承诺**：专属精灵皮肤、限定皮肤、限定皮肤券、青铜标识、白银头像框、金色称号。全项目 `exclusiveSkin|skinId|avatarFrame` 0 命中。

---

## 五、NG 验收 checklist（v1.3.36 上线前）

请 NG 浏览器 Ctrl+F5 逐条验：

- [ ] DevTools Application > Service Workers 看 CACHE_VERSION = `pp-v1.3.36-2026-05-24-ladder-by-subject`
- [ ] 进知识天梯页 → 看到 7 张海岸卡片（数学/英语/语文/科学/逻辑/历史/地理）+ 每张独立进度条
- [ ] 点"英语海岸" → 出英语题（不再是数学题）✅
- [ ] 点"语文海岸" → 出语文题
- [ ] 提交答案 → 看面包屑「← 返回海岸地图」可回 → 英语海岸进度 +1，其余海岸不变
- [ ] 老账号兼容：登录后看 `bySubject.math.progress` 应该等于旧 `progress`（数学海岸继承旧进度）
- [ ] 会员中心 → 4 档卡片顶部黄底渐变 hero「AI 智能出题 X 题/日」醒目；完全没有"皮肤"字样
- [ ] 任一海岸答 10 题 → 装备掉落 1 件；同一海岸独立计数（不串桶）

**若 8 项全过 → v1.3.36 Go ship。任一不过 → 直接反馈，PM 起 v1.3.37 hotfix。**

---

## 六、v1.4 backlog 不变

详见 `HANDOFF_NEW_SESSION_v7.md` § 八。本轮 v1.3.36 不动 v1.4 P0 队列。
