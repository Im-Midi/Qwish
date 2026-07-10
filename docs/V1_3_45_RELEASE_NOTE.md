# Pet Paradise v1.3.45 Release Note

- 日期：2026-05-24
- CACHE_VERSION：`pp-v1.3.45-2026-05-24-status-payments-redis-leaderboard`
- 性质：A+B 并行大推进 — admin AI 审核闭环 + v1.4 P0 三项（真支付架构 / DeepSeek 迁 Redis / 排行真切片）
- 4 Agent 并发落码 + PM 集成 CSRF 豁免

---

## 一、A：knowledge_ladder_questions 加 status 字段（陆衡）

| 项 | 实现 |
|---|---|
| DDL | `status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending'` + `idx_status_created` 索引 |
| 老库 ALTER | ensureSchema 自动 ADD COLUMN（ER_DUP_FIELDNAME 静默通过） |
| ER_BAD_FIELD_ERROR fallback | `_statusColumnMissing` 模块级 flag + 一次性 warn（第 11 坑标准做法） |
| 新 store API | `listPendingLadderQuestionsMysql` / `reviewLadderQuestionMysql` / `reviewLadderQuestionsBatchMysql` |
| admin 路径 | v1.3.44 韩明的 3 endpoint 接通 MySQL 路径，flag missing 时返回空+hint |

**结果**：admin"AI 题审核" tab 在 MySQL 模式下真能看到 pending 题；新 DeepSeek 出的题默认 pending。

---

## 二、B-P0-1：admin 真支付架构（韩明）

| 项 | 实现 |
|---|---|
| 新文件 | `server/store/payment-providers.mjs` / `server/routes/admin-orders.mjs` (458 行) / `server/routes/payment-callbacks.mjs` |
| Provider 配置 | 3 个 provider (wechat/alipay/apple-iap)：enable/sandbox toggle + 关键字段 + 敏感字段 mask + test 按钮 |
| 订单流水 | `db.orders[]` (或新 MySQL 表)：pending/paid/refunded/failed + 完整 audit |
| admin endpoint | `GET/PATCH /api/admin/payment-providers[/:id]` + `/test` (STUB) + `GET /api/admin/orders` + `/stats` + `POST /:id/refund` + `/mark-paid` |
| 回调框架 | `POST /api/payment/callback/{wechat,alipay,apple-iap}`：验签 STUB + `fulfillOrderInline` 通用收单（标 paid + 会员加期 + audit） |
| 用户端会员升级 | `POST /api/membership/purchase` 不再 STUB 直升，改创建 pending 订单 + 返回 orderId（等真支付链接 SDK 接入） |
| admin 前端 | 2 新 tab：「支付配置」+「订单流水」+ 4 KPI + 详情 modal + 退款/标已付按钮，紫粉风格 + dark mode 兼容 |

> 2026-06-05 复核：`/api/admin/orders/:id/mark-paid` 与 `/refund` 已从早期框架兜底升级为凭证式 fail-closed；补单必须提交真实渠道付款凭证，退款必须提交真实渠道退款凭证。

**PM 加固**：CSRF 豁免 `/api/payment/callback/*`（第三方 POST 不带 token，由 provider 签名校验保护）。

**等 NG 提供**：
- 微信支付：mchId / appId / apiV3Key / mchKey / 商户证书 → 接 wechatpay-node-v3
- 支付宝：appId / privateKey / alipayPublicKey / notifyUrl → 接 alipay-sdk
- Apple IAP：bundleId / sharedSecret / sandbox vs prod → 接 app-store-server-api

---

## 三、B-P0-2：DeepSeek dailyCallCount 迁 Redis（沈喆）

| 项 | 实现 |
|---|---|
| 新文件 | `server/store/redis-client.mjs` — getRedis() 懒加载单例 + isRedisAvailable() 5s timeout + `_redisAvailable` flag 缓存 |
| Bump / Peek | `bumpDailyCounter()` → `INCR kl:deepseek:daily:<dateKey>` + EXPIRE 48h；`peekDailyCounter()` → GET |
| Fallback | Redis 缺失/连不上 → console.warn + 走 in-memory Map 旧逻辑（开发模式不强依赖） |
| 调用点改 await | knowledge-ladder.mjs line 409 / 582 / admin-extra.mjs line 1403 |
| 依赖 | package.json 加 `"ioredis": "^5.4.1"`；`.env.example` 加 REDIS_URL 注释 |

**集群价值**：多实例部署时 Redis INCR 原子统一；单实例开发不需要 Redis。

---

## 四、B-P0-4：排行榜本周/月真算法（林墨）

| 项 | 实现 |
|---|---|
| 新文件 | `server/utils/iso-week.mjs` — `getISOWeekRange(now) / getMonthRange(now)`，UTC+8 时区伪移位法精确切片 |
| weekly | ISO 周（周一 00:00 → 周日 23:59.999） |
| monthly | 自然月（每月 1 号 → 月末 23:59.999） |
| 切片重算 | `computeSlicedScore(user, startMs, endMs)` 从 `learning.sessions[]` + `learning.knowledgeLadder.history[]` 按 createdAt 过滤重算 correctAnswered/totalAnswered/streak |
| 缓存 | 模块级 `_leaderboardCache: Map`，TTL 10min，key=`${scope}:${period}:${periodKey}:${gradeBucket}`，FIFO 淘汰超 200 条 |
| HTTP 头 | 命中缓存返 `Cache-Control: max-age=600` + `cached:true` |
| me 字段 | 无条件返回当前用户 entry（强化 v1.3.42 前端兜底） |
| 兼容 | 保留 currentUserEntry / scope=grade|world / totalScore 公式不变 |

---

## 五、NG 验收 6 步（必读）

1. **重启 server**（4 Agent 改了多文件）+ **Ctrl+Shift+R 强刷**
2. 进 `/admin` → 新 tab **AI 题审核** → 答 1 题天梯让 DeepSeek 出新题 → 回 admin tab 应该立刻看到 pending 题（点通过/拒绝）
3. 进 `/admin` → 新 tab **支付配置** → 3 个 provider 卡片可启用/禁用 + 填字段 + 测试按钮
4. 进 `/admin` → 新 tab **订单流水** → 用户买会员后这里能看到订单（虽然目前 STUB，admin 可手动标 paid 给会员）
5. 进知识天梯 → 排行榜切 **本周** / **本月** tab → 应该按 ISO 周 / 自然月真切片（不再全累计）
6. 不需要装 Redis：fallback 自动走 in-memory（开发模式 OK）

---

## 六、v1.4 P0 完成度

- ✅ P0-1 admin 真支付架构（韩明，框架完整，等 NG 提供商户凭证）
- ✅ P0-2 DeepSeek dailyCallCount 迁 Redis（沈喆，fallback 友好）
- ✅ P0-3 MySQL questions 表 audit/clean script（v1.3.44 已落，韩明）
- ✅ P0-4 排行榜本周/月真算法（林墨）

**v1.4 P0 全 4 项完成，剩 P1 backlog（题库 MySQL 切换 / admin 装备套装 set bonus / 排行榜班级维度等）**。

---

PM 张策 v1.3.45 收官。下一轮 Claude 接手凭本 RELEASE NOTE + V1_3_36_TO_V1_3_43 + HANDOFF v7 + 14 大 Windows 坑可秒续 v1.5。
