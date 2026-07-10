# Pet Paradise v1.3.36 → v1.3.43 8 轮连环 hotfix Release Note

- 日期：2026-05-24（一天内连推 8 轮）
- 当前 CACHE_VERSION：`pp-v1.3.43-2026-05-24-subjects-defined`
- 性质：玩法重塑（B 方案 7 海岸）+ 出题链路 3 处隐式 fallback 拔根 + MySQL 脏数据嗅探 + UX 答题流闭环 + 多处回归修复
- 重要新坑入册：第 12 坑（出题 3 链路）/ 第 13 坑（MySQL questions 脏数据）/ 第 14 坑（前端引用未定义常量 SUBJECTS）

---

## 一、本轮 8 版本时间线

| 版本 | 一句话 | 关键文件 |
|---|---|---|
| v1.3.36 | 知识天梯 B 方案 7 海岸：bySubject 分桶 + 7 学科卡片 grid + 会员 hero 改 AI 出题量删皮肤承诺 | knowledge-ladder.mjs / app.js / styles.css / membership.mjs |
| v1.3.37 | 拔 generateQuestionSet line 1949 + loadQuestionBankSubject line 1867 隐式 fallback math + mysqlQuestionSet rows>0 即用（让 bug 暴露而非串档） | game-logic.mjs / index.mjs |
| v1.3.38 | normalizeQuestionBank 容错跳过缺 factory 的 kind + 沈喆补齐 english G7+ 4 个 factory（vocab-g7 / tense-g7 / cloze-g8 / translation-g9）+ english.json 加 32 个 G7+ 词 | game-logic.mjs / english.json |
| v1.3.39 | mysqlQuestionSet 加 SUBJECT_HINTS 7 学科关键词嗅探层，剔除 MySQL questions 表跨学科错位脏行 | index.mjs |
| v1.3.40 | 雷达图 viewBox padding+text-anchor 动态 / DeepSeek 用户级避重+dedupe retry / 天梯答题流 UX 状态机（启航后隐藏海岸 grid） | app.js / styles.css / knowledge-ladder.mjs |
| v1.3.41 | retry 3→1 + timeout 20s→12s（解 loading 卡顿）+ history/leaderboard 写入双补（/answer 双写 user.learning.* + push progress.history） | knowledge-ladder.mjs |
| v1.3.42 | 排行榜 me=null 时前端从 state.user 强制构造自己一行（永不缺席）+ 海岸点击立即 display:none 物理隐藏 grid 保险 | app.js |
| v1.3.43 | 全局补 `const SUBJECTS = ['math','english','chinese','science','logic','history','geography']`（叶澜 v1.3.36 忘定义，v1.3.42 触发崩） | app.js |

---

## 二、本轮 NG 反馈链（按时间顺序）

1. **"英语海岸给我数学题"** → 触发链 v1.3.37→v1.3.39 三轮拔根
2. **"会员中心醒目提示应该是 AI 出题量，专属皮肤不送的"** → v1.3.36 韩明删虚承诺
3. **"首页雷达图逻字被遮"** → v1.3.40 PM viewBox padding+anchor 动态
4. **"英语海岸每次都同一道 dangling modifier"** → v1.3.40 沈喆 DeepSeek prompt 避重 + dedupe retry
5. **"启航后应隐藏所有海岸，只剩返回 + 下一题"** → v1.3.40 叶澜 UX 状态机
6. **"答题一直加载中 / 排行榜空 / 我的记录空"** → v1.3.41 PM 减 retry+timeout + history/leaderboard 写入
7. **"排行榜没显示我自己 / 海岸隐藏没生效"** → v1.3.42 PM 自己兜底+物理 hide 双保险
8. **"答题和排行都没内容了"（SUBJECTS 未定义 console 红字）** → v1.3.43 PM 补全局常量

---

## 三、3 个新入册的 Windows/数据/前端坑

### 第 12 坑：出题 3 链路独立，修 1 漏 2
3 条独立出题入口：
- `/api/lesson/start`（学习训练 5 题）
- `/api/learning/path/:nodeId/challenge/start`（学习地图节点挑战）← NG 测的"英语海岸"出数学就是这条
- `/api/knowledge-ladder/next`（知识天梯 7 海岸）
前两条共用 `buildQuestionSet` → `mysqlQuestionSet || generateQuestionSet`；天梯用 DeepSeek + 专门表。修一条不代表全修，必须穿透到 `buildQuestionSet` 层。

### 第 13 坑：MySQL questions 脏数据，SQL 防不住
SQL `WHERE subject='english'` 能查到题，不代表 prompt 真是英语 — 历史 migrate / 旧 fallback 入库时 subject 字段可能写错位。修法：运行时 `SUBJECT_HINTS` 7 学科关键词正则嗅探，剔除 prompt 命中其他学科特征的行。

### 第 14 坑：前端引用未定义常量靠运气没触发
叶澜 v1.3.36 写 7 海岸 grid 时引用 `SUBJECTS` 数组，但忘在 app.js 定义（只后端有）。v1.3.36~v1.3.41 都没触发崩，说明渲染路径恰好没走到那条代码。v1.3.42 加"立即注入 hero" 触发 → ReferenceError → 答题 + 排行全空白。**教训：任何 Agent 新写的前端代码，必须 grep verify 用到的所有 const/function 是否真定义**。

---

## 四、bySubject 数据结构（前后端契约权威）

`user.learning.knowledgeLadder.bySubject`：

```
{
  math:      { progress, total: 50, todayAnswered, dropCounter, correctCount },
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
- 日上限按 7 海岸总和（free 10 / V1 50 / V2 100 / V3 300）
- 兼容老用户：/status 首次读时若旧 progress > 0 且 bySubject 全空，自动整体迁到 bySubject.math
- v1.3.41 双写：天梯 /answer 同步累加 `user.learning.totalAnswered/correctAnswered`，让 leaderboard 公式能算
- v1.3.41 history：天梯 /answer push 到 `progress.history`（限 100 条），/status 返回最近 30 条倒序

---

## 五、会员卖点对照表（v1.3.36 落，v1.3.43 不变）

| 档位 | 价格 | hero（大字） | 其余真卖点 |
|---|---|---|---|
| free | ¥0 | **AI 智能出题 10 题/日** | 免费体验全学科 / 基础精灵收集 |
| v1 青铜 | ¥10/月 | **AI 智能出题 50 题/日** | 无广告 / 基础装备掉率↑ / EXP +5% |
| v2 白银 | ¥20/月 | **AI 智能出题 100 题/日** | rare 装备掉率↑ / 排行榜专属图标 / EXP +10% |
| v3 黄金 | ¥30/月 | **AI 智能出题 300 题/日** | epic/legendary 掉率↑ / 专属黄金徽章 / EXP +25% |

**已永久删除的虚承诺**：专属精灵皮肤 / 限定皮肤 / 限定皮肤券 / 青铜标识 / 白银头像框 / 金色称号。全项目 `exclusiveSkin|skinId|avatarFrame` 0 命中。

---

## 六、v1.3.43 NG 验收 checklist（必读，浏览器 Ctrl+Shift+R 强刷 + 重启 server）

1. DevTools > Application > Service Workers 看 CACHE_VERSION = `pp-v1.3.43-2026-05-24-subjects-defined`
2. Console **无红字 ReferenceError**（SUBJECTS is not defined 已修）
3. 进知识天梯 → 切答题 tab → **7 海岸卡片正常渲染**
4. 点 **英语海岸** → 海岸 grid 瞬间消失 + hero「英语海岸 · 启航中…」+ DeepSeek loading ≤12s + 真出英语题（不再 dangling modifier 循环）
5. 答 3 题英语 → 题面互不相同
6. 答题中点「← 返回海岸地图」→ 7 海岸 grid 重新出现 + 英语海岸进度 +3
7. 不点返回 → 反馈区只有「下一题 →」+「← 返回海岸地图」，物理上无法回到 grid（grid 不在 DOM）
8. 切到 🏅 排行榜 tab → **至少看到自己一行**（rank='--' 或真排名，永不空）
9. 切到 📜 我的记录 tab → 看到刚答的 3 题（date / subject / 对错 / EXP）
10. 首页底部 5 科正确率雷达图 → "逻辑 X%" 完整可见，不再缺字
11. 会员中心 4 档卡片 → hero bar 黄底渐变「AI 智能出题 X 题/日」醒目；无"皮肤"字样

**11 项全过 → v1.3.43 Go ship。**

---

## 七、v1.4 backlog（不变，等 v1.3.43 验收通过启动）

| 优先级 | 项 | 负责人 | 说明 |
|---|---|---|---|
| P0-1 | admin 商城真支付接入 | 韩明 | 当前会员升级/装备购买全 STUB → 接微信/支付宝/苹果内购 |
| P0-2 | DeepSeek `dailyCallCount` 迁 Redis | 沈喆 | 当前内存 Map 重启清零，多实例不同步 |
| P0-3 | MySQL questions 表 audit/clean script | 沈喆 | v1.3.39 嗅探层运行时丢弃脏行，下一步永久清掉 + 减少 sniffer warn 刷屏 |
| P0-4 | 排行榜本周/月真算法（ISO 周+自然月真切片+缓存） | 林墨 | 当前粗算 v2 |
| P1-1 | 题库 MySQL 切换（陆衡 schema 已就绪 v1.3.1） | 陆衡 | cutover 待执行 |
| P1-2 | admin 题目人工审核流 | 沈喆 | DeepSeek 题目上下架 |
| P1-3 | 装备套装 set bonus | 韩明 | v1.3.14 设计未启用 |
| P1-4 | 排行榜班级维度 | 叶澜 | classes 表 v1.3.1 已设计 |

---

## 八、本轮产出密度

- **8 轮 hotfix**（v1.3.36 → v1.3.43）
- **新增文档**：本 RELEASE NOTE + V1_3_36_RELEASE_NOTE.md（v1.3.36 当时落）
- **新机制**：知识天梯 7 海岸真玩法 / DeepSeek 用户级避重 / mysql 脏数据嗅探 / 题库 factory 容错跳过 / 答题流状态机
- **3 个新坑入册** memory 持久化：出题 3 链路 / mysql 脏数据 / SUBJECTS 未定义
- **0 文件污染 / grep verify 通过率 100%**

---

PM 张策本轮收官。下一轮 Claude PM 接手凭本 RELEASE NOTE + HANDOFF v7 + 14 大 Windows 坑可秒续接 v1.4 P0。
