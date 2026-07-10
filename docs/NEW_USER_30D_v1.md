# 宠物乐园 v1 — 新手 30 天体验时间线

作者：沈喆（Game Designer）
版本：v1.0 上线版（无 v1.1 RETENTION 机制）
日期：2026-05-23

---

## 1. 设计原则

v1 是"完整最小可玩"版本，**故意没有**留存机制（连胜阶梯 / 7 天签到 / 周末双倍 EXP / 月度赛季）——这些都放进了 v1.1 backlog。

那么 30 天里用户靠什么不无聊？四条腿：
- **题库**：学科覆盖 + 难度递进（1–6），错题本自动沉淀，每天答题数有上限避免疲劳；
- **收集**：野外遭遇分层（基础形态可直抓、进化形态需先战斗），9 个地区轮换，使图鉴收集本身就是 30 天目标；
- **战斗**：野外 PK + 好友 PK（含失败惩罚 + 每日 3 次重试）形成"操作有代价"的紧张感；
- **社交**：好友、私信、school 频道、coop 副本——把"一个人玩"升级到"被看见地玩"。

设计目标：**前 30 天不依赖签到/连胜外部激励，仅靠核心循环密度足以撑住活跃**。30 天后 v1.1 留存机制接上。

---

## 2. D1 首日

- 注册 → 选模式（kid/adult/school 三选一）→ 开新手球（`POST /api/open-ball`，server 抽一只基础形态 + 一组道具）→ 第一次答题（`POST /api/lesson/start` count=5）→ 第一次野外（`GET /api/wild/encounter?regionId=grassland`）。
- 预期产出：完成 **10–15 题**、抓到 **1–2 只**精灵、正确率 **> 60%**、首次进背包看到 1 个 great-ball + 几个 exp-candy。
- 关键体验：首抓必须 100% 成功（master-ball 保底），让"我玩成功了"在 5 分钟内发生。

## 3. D2–D7 首周

- 解锁学习路径前 2–3 个节点（`/api/learning/path/.../challenge/...`），引导用户接触 path challenge 而不只是 free training。
- 首次野外 PK（基础形态进化态出现时强制走 `/api/battle/wild-challenge`），体验失败惩罚（friendship − / fatigue +）+ 重试机制。
- 加 1–2 个好友（`POST /api/friends/requests`），第一次私信。
- 触发 1 次好友 PK（`POST /api/battle/friend`）。
- 预期产出：5–10 只精灵、至少 1 次 PK（不限胜负）、错题本累计 10–20 条、答题总数 50+。

## 4. D8–D14 第二周

- 进化第一只精灵（`POST /api/evolve`，消耗进化石 / 等级 / friendship 阈值）——"我亲手养成"的高光时刻。
- 完成第一条完整学习路径（path 通关 → `recordLearningPathChallengeAttempt`）。
- school 模式用户：教师 / 家长 dashboard 看到学生答题数据（陆衡 / 韩明 wave 3 已完成）。
- 第一次 coop 副本（`POST /api/coop/dungeons/sessions`）。
- 预期产出：1–2 只进化、1 条完整 path、coop 至少 1 次。

## 5. D15–D30 中期

- 进化大部分基础精灵（30 天典型用户图鉴 25–40 / 总池）。
- 训练上限挑战：daily 答题已熟，挑 difficulty 5–6 题。
- 错题本回练（`POST /api/wrongbook/retry`）开始有意义——错题积累足够多，重练有"补漏"价值。
- 好友 PK 周末场次。
- **预期典型用户在 D20–D25 开始反思"还有什么好玩的"**——这就是 v1.1 留存机制（连胜阶梯 / 周末双倍 / 赛季排名）必须接上的时间点。

## 6. 30 天后的悬崖

如果 v1.1 没在 D30 ± 5 天上线，用户会流失：
- 图鉴收集接近饱和（≥ 40/X）→ 探索动力降低；
- 好友 PK 没有排名 → 赢了没"被看见"的反馈；
- 错题清空之后没有新的"挑战层"；
- 没有签到奖励 → 没有"非来不可"的理由。

v1.0 的设计目标只是"让前 30 天完整"。**D30 是设计上的硬截止**，必须在此之前发布 v1.1 留存包。

## 7. 关键风险点（每 5 天可能的流失诱因）

| 区间 | 流失诱因 | 缓解 |
|---|---|---|
| D1–D5 | 答题难度突然变难（系统从 d2 跳 d4） | 服务端 `buildQuestionSet` 已按 grade/age 调档；前端引导文案 |
| D5–D10 | 第一次野外 PK 失败 + 失败惩罚累加（friendship −）| 每日 3 次重试已加（`/api/battle/wild-retry`）+ `PET_PARADISE_DISABLE_LOSS_PENALTY` 可关惩罚 |
| D10–D15 | 错题堆积没回练 → 重复错 | 错题本 UI 推荐 + 学习路径 challenge 自动复用错题难度 |
| D15–D20 | 好友 PK 总输（对手等级高）| `/api/battle/opponents` 推荐同段位；好友 PK cooldown 防刷 |
| D20–D30 | 进化卡（缺石头）| 道具掉落要在副本/path reward 里覆盖到所有进化石 |

## 8. 数据 KPI 目标

| 节点 | 留存目标 | 行为信号 |
|---|---|---|
| D1 (首日完成度) | 90% 完成新手球 → 第一次答题 | `audit: open-ball` + `lesson-complete` |
| D3 | 60% 留存 | 至少回访 2 次 |
| D7 | 40% 留存 | 至少 1 次 PK + 5 只精灵 |
| D14 | 30% 留存 | 至少 1 次进化 + 1 条 path |
| D30 | 20% 留存 | v1.1 必须接上，否则曲线急转直下 |

---

## 附：实现引用

- 答题主循环：`server/index.mjs:1379` (`/api/lesson/answer`)
- 学习路径：`server/index.mjs:669` (`/api/learning/path/:nodeId/challenge/answer`)
- 野外捕捉：`server/index.mjs:923` (`/api/wild/catch`)
- 好友 PK：`server/index.mjs:816` (`/api/battle/friend`)
- 失败重试：`server/index.mjs:989` (`/api/battle/wild-retry`)
- 错题重练：`server/index.mjs:1164` (`/api/wrongbook/retry`)
- 进化：`server/index.mjs:1404` (`/api/evolve`)
- coop 副本：`server/index.mjs:1266` (`/api/coop/dungeons/sessions/:id/results`)
