# 陆衡 R2 复审 + 跨模块深度审查 — 2026-05-23

三天后 v1 上线。R1 audit (`AUDIT_TECH_LEAD_2026-05-23.md`) 提出 4 个 P0，韩明已修。
本文件做两件事：(A) 复审 P0 修复 (B) 走 R1 没覆盖的深度问题。

---

## 任务 A：P0 修复复审

### P0-1 / P0-2 saveMysqlDb 漏改 + 世界频道 race — **彻底**

- `server/index.mjs:1019-1036`：world 分支已用 `mutateDb` 包裹 `spendWorldChatQuota` + `pushWorldChatMessage`，
  user.daily.worldChat 计数 / user.bag 内 small-horn 扣减全部走 mutex 串行化。
- 全仓 grep `saveMysqlDb|saveMysqlDbOrJson` 仅剩注释引用（`server/index.mjs:1016`, `:96` 注释；`server/store/index.mjs` 注释；`server/store/mysql-store.mjs:445` export 定义自身）。**无残留运行时引用。**
- 错误处理：try/catch 在 mutateDb 外层（line 1022），`next(err)` 正确将 5xx 传到全局错误中间件。
- 一个**小遗留**：`pushWorldChatMessage` 操作的是 module-level `worldChatMessages` (server/index.mjs:505) 和 `nextWorldChatId` (line 504)，不属于 db。如果 `mutateDb` 内 `saveDb()` 失败，user 的扣量会回滚（下次 loadDb 时丢失），但 world 频道里这条消息和 nextId++ 已经留在内存了 → 用户看到自己消息但配额没扣，下次发言时配额错位。**频率极低（saveDb 失败需要磁盘/MySQL 故障）但概念上 worldChatMessages 应该在 saveDb 成功后才 push**。建议标记为 P2，v1 不阻塞。

### P0-3 coop 副本 correct/total 服务端校验 — **彻底（策略 B 的承诺范围内）**

- `server/index.mjs:1239-1247`：用 `dungeonLessonConfig(session.dungeonId).count` 作为上界，clamp 到 [1, 50]，
  拒绝 `rawCorrect > rawTotal` / `rawTotal > maxTotal` / `NaN` / 负数 → `POST {correct:999,total:999}` 已堵死。
- ⚠️ 策略 B 已知缺口（注释 line 1232-1238 已明示）：客户端仍可在 maxTotal 上界内任意上报（如某副本 count=5，可上报 5/5 拿满分奖励），服务端没有"用户实际答了多少题"的记录。
- ⚠️ **新发现一个绕过点**：line 1239 `String(session.dungeonId || 'math-forest')`。如果客户端创建 coop session 时传入未知 dungeonId，`dungeonLessonConfig` 会 fallback 到第一个 dungeon（math-forest, count=5）。理论上单人副本的 `maxTotal` 不会被滥用，但要确认 `POST /api/coop/dungeons/sessions` 创建端是否白名单了 dungeonId。
- 单用户多次提交不被禁：line 1227 `assertCoopUsable` 只判 status，line 1252 setStatus='completed' 之后再次 POST 就 409 — OK。
- 评估：策略 B 完成承诺范围。完整方案 (服务端 per-participant lesson state) 留 v2。

### P0-4 UTC 日期 → UTC+8 `gameDayKey()` — **基本彻底，留 1 处低影响残留**

- `server/index.mjs:34-43`：gameDayKey 定义 + 注释 + TZ_OFFSET_MS 常量化。OK。
- `server/game-logic.mjs:1185-1205`：`__gameDayKey` 私有副本（避开循环依赖），`dailyTaskStatus / recordDailyAnswer / claimDailyReward` 三处默认参数全部改用 `__gameDayKey()`。OK。
- `server/routes-teacher.mjs:14-39`：`gameDayKey` / `todayISO` / `dayKey` / `daysAgoISO` 全部用 UTC+8。OK，且 `dayKey` 还修了 ISO 字符串 → UTC+8 字符串的转换，比 R1 期望的更彻底。
- grep `toISOString().slice(0, 10)` 剩 6 个匹配，逐条分析：
  - `server/game-logic.mjs:678` `generateQuestionSet` 的默认 `date` 参数 — 仅作 question seed，所有 4 个调用方都显式传值（`server/index.mjs:659/1311/1374` 和 routes-teacher），naïve UTC 默认未被命中。**不算 bug**。
  - `server/game-logic.mjs:1190` 是 `__gameDayKey` 自己。OK。
  - `server/index.mjs:42` 是 `gameDayKey` 自己。OK。
  - `server/routes-teacher.mjs:18/38` 是 routes-teacher 内部的 helper 加偏移。OK。
  - **`server/store/normalize.mjs:96`：`u.daily ||= { date: new Date().toISOString().slice(0, 10), ... }`** ← **遗漏**。
    - 一个用户首次加载、`u.daily` 为空时，此处用 naïve UTC 写入 daily.date。
    - 在 Beijing 00:00-08:00 间，这会写一个"前一天"的 date，等到后续 `dailyTaskStatus` 用 UTC+8 比对时 `user.daily.date !== date` 触发 reset。
    - **影响**：daily 任务在该 8h 窗口对新用户/历史用户首次访问会被无谓 reset 一次（answered/correct 清零）；不丢钱、不影响奖励发放（claimed 也清零所以可重领，但因为先重置后才能再答题，实际无作弊空间），但**首次访问时 UI 短时间显示"还没答过"是错的**。
    - **建议 P2 修复**：让 normalize.mjs 依赖注入或 lazy（接收一个 `now` 函数），或直接 inline `new Date(Date.now()+8*3600*1000).toISOString().slice(0,10)`。

**P0 复审结论汇总**：
| P0 | 修复彻底度 | 说明 |
|---|---|---|
| P0-1 saveMysqlDb 漏改 | **彻底** | grep 无残留 |
| P0-2 世界频道 race | **彻底** | mutateDb 包裹完整，但有一个非阻塞副作用见上 |
| P0-3 coop 校验 | **彻底（策略 B 承诺内）** | 完整方案留 v2 |
| P0-4 UTC 日期 | **部分** | `store/normalize.mjs:96` 漏改 → 新 P2 |

---

## 任务 B：跨模块深度审查

### B1. 双 store 切换的数据丢失 — **HIGH RISK**

- `server/store/index.mjs:28-30` 通过 `process.env.DATA_STORE === 'mysql'` 决定 backend。无 migration / sync 工具。
- **场景 1：JSON → MySQL 切换**。运营把 `.env` 改成 `DATA_STORE=mysql` 重启 → `loadDb()` 从 MySQL 读，MySQL 数据库新建只有 schema 没有数据 → **所有用户、宠物、bag、daily 进度全部"消失"**（实际还在 db.json 里，但 server 不读了）。
- **场景 2：MySQL → JSON 回滚**。MySQL 故障，运营切回 JSON → 拿到的是切到 MySQL 之前的快照，**期间所有写入丢失**。
- **场景 3：in-flight write**。切换需重启 server，重启时未完成的请求会被 axios/fetch 客户端重试，但 in-process mutex 不跨进程，新进程起来后没有任何 reconciliation。
- v1 风险评级：**P1**。建议：
  - 写 `scripts/export-json-to-mysql.mjs` 和 `scripts/dump-mysql-to-json.mjs` 互转工具（柯林 / 韩明 任意一人接）。
  - 在 `RELEASE_CHECKLIST_v1.md` 加显式 **"DATA_STORE 在首发后不可在线切换"**。

### B2. session 持久化 — **CRITICAL for ops**

- `server/index.mjs:515`：`session({ secret, resave: false, saveUninitialized: false, cookie: { ... maxAge: 14 天 } })`。
- 未传 `store` 参数 → express-session 用默认 `MemoryStore`。控制台启动时会有 `Warning: connect.session() MemoryStore is not designed for a production environment`。
- **后果**：
  1. **重启 server → 所有用户被踢回登录页**（包括做题中、副本中的会话）。
  2. **多实例 / 滚动部署不可能**（每个进程独立 session map，request 跨进程路由后用户瞬间登出）。
  3. **内存无上限增长**（MemoryStore 不主动 GC 过期 session）。
- v1 是单进程 deploy + 计划只有手动 restart，所以 (2)/(3) 可缓解；但 (1) 在 v1 三天部署窗内必然发生（hotfix 重启 = 全员登出）。
- 评级：**P1**。最小改动接 `session-file-store` 或 `connect-redis`（redis 已不在 v1 stack，建议 file-store，零依赖最少）。`RELEASE_CHECKLIST_v1.md` 也应该有相关 SOP。

### B3. 静态资源 caching — **P1**

- `server/index.mjs:606`：`app.use(express.static(PUBLIC, { extensions: ['html'] }))` — **没传 maxAge / setHeaders / etag/lastModified 选项**。
- express.static 默认行为：
  - `etag: true`（OK，能强一致）
  - `maxAge: 0`（**每次都回源**，浪费带宽，但好处是上线即生效）
  - 不区分 index.html 和 /assets/*.{js,css,png}
- **真实后果**：
  - 上线后改静态资源，用户能拿到新版本（无强缓存）— 这点好。
  - 但 app.js / vendor/three.module.min.js（数百 KB）每次刷新都重新下载，移动端流量被打到天。
- 建议：
  - `app.use('/vendor', express.static(path.join(PUBLIC,'vendor'), { maxAge: '7d', immutable: true }))` — vendor 是哈希过的不会变
  - 给 `*.js / *.css` 加 `maxAge: '1h'`（短缓存），让多页面跳转时不重复下载
  - 给 `*.html` `Cache-Control: no-cache`（仍走 etag）
  - 评级：**P2**（v1 不阻塞功能，只是带宽贵 + 移动端慢）

### B4. PWA Service Worker — **P1，有遗漏**

- `public/sw.js` 是 noop 自卸载版（OK，HANDOFF #19 已说明）。
- 但 **`public/app.js:3-7` 还在 `navigator.serviceWorker.register('/sw.js')`** — 每次访问都注册一次 noop SW，浏览器立即 activate → 卸载自己 → reload 全部 client。
- **真实表现**（老用户）：
  1. 访问站点 → 旧 SW 已在 → 没事
  2. 访问站点 → app.js 触发 register('/sw.js') → 旧 SW 被新版 sw.js (noop) 替换 → activate 清缓存 + unregister + `clients.forEach(c => c.navigate(c.url))` **强制 reload 整页**
  3. 下次访问 → app.js 又 register noop sw → 浏览器看到 sw.js 字节没变 → 不触发 install/activate → 但首次访问仍会再次 register → 静默无影响
- **结果**：
  - 老用户第一次访问会经历一次强制 reload，不太友好但能接受。
  - **新用户也会注册 noop sw**（虽然只是 noop），未来 v1 要再上 PWA 时就需要先卸再装，多一次 reload。
- 评级：**P1** — 应该把 app.js:3-7 这段也去掉，只让 sw.js 自卸载做完它的工作。或者只对"曾经注册过 sw"的浏览器（`navigator.serviceWorker.getRegistration().then(reg => reg && reg.update())`）触发 update。
- 还有：注释里说 sw.js 是 "DEV NOOP"，但生产也部署。要么改注释要么改文件名。

### B5. 客户端错误上报循环 — **健壮，无问题**

- `public/app.js:12-59`：`setupClientErrorReporter`。
- 用 `fetch(...).catch(()=>{})` 而非 `api()`，避免触发 toast/loading 计数器。
- 内层 try/catch 包裹 `JSON.stringify(reason)` —— 如果 reason 是 circular reference，fallback 到 `String(reason)`。
- 60s dedup 用 `recent: Map`，key = `message|stack.slice(0,200)` — 同错误 60s 内不重复发。
- **唯一隐患**：unhandledrejection 里 `reportClientError` 内部 fetch 失败 `.catch(()=>{})`。OK，吞掉。如果 fetch 在拼 body 之前就 throw（极少），外层 `try {} catch {}` 兜住。**所以没有循环风险，确实不调用 api()**。
- recent.size > 50 时删最老一个，**不限制总写入次数** — 攻击者打开 console 反复 throw 不同 message 能让客户端持续 POST /api/client-errors。但 server 应该已经对该 endpoint 做 rate-limit（这是另一个检查项 — 见下）。
- 评级：**P2**（验证 /api/client-errors 已挂 createRateLimiter）

### B6. CSP / X-Frame-Options / Referrer-Policy / Helmet — **CRITICAL**

- 全仓 grep `helmet|Content-Security-Policy|X-Frame-Options|Referrer-Policy` → **只有一处命中且是 `express.static` 一行，无任何安全 header 设置**。
- `package.json` 是否依赖 helmet？根据 grep 没引用 → **未引入 helmet**。
- **后果**：
  - **无 X-Frame-Options** → 任何站点可以 iframe pet-paradise → clickjacking
  - **无 CSP** → R1 / 许斌 P1 修的前端 XSS 一旦回归就是任意 JS 执行（无防御纵深）
  - **无 Referrer-Policy** → 用户从其他网站点链接进来，referer 默认 `strict-origin-when-cross-origin`（现代浏览器），勉强 OK
  - **无 X-Content-Type-Options: nosniff** → 上传的图片/JSON 能被 sniff 当 HTML 执行（v1 没用户上传，但教师 dashboard / question bank 有富文本）
  - **HSTS 缺失** — 假设上线走 HTTPS，应强制
- 评级：**P0-NEW**。三天上线前必须挂 helmet 默认配置，至少：
  ```js
  import helmet from 'helmet';
  app.use(helmet({
    contentSecurityPolicy: { directives: { 'default-src': ["'self'"], 'script-src': ["'self'", "'unsafe-inline'"], 'img-src': ["'self'", 'data:', 'https:'], 'connect-src': ["'self'"] }},
    crossOriginEmbedderPolicy: false, // three.js / module imports 可能撞这个
  }));
  ```
- 临时方案（不引入 helmet）：手写 5 行 setHeader 中间件，至少补 X-Frame-Options=DENY 和 X-Content-Type-Options=nosniff。

---

## 新发现 P0 / P1 / P2 汇总

| 等级 | 编号 | 问题 | 位置 | 责任 |
|---|---|---|---|---|
| **P0-NEW** | N1 | 无任何安全 header（CSP/XFO/CTO/HSTS）— v1 上线高危 | `server/index.mjs:502+` | 韩明 |
| **P1-NEW** | N2 | express-session 用 MemoryStore，重启全员登出 + 不能多实例 | `server/index.mjs:515` | 韩明 |
| **P1-NEW** | N3 | sw.js noop 但 app.js 仍 register → 每次访问触发卸载 reload | `public/app.js:3-7` | 许斌 |
| **P1-NEW** | N4 | DATA_STORE 切换无 migration 工具，切换=数据"消失" | `server/store/index.mjs:28-30` | 韩明 / 柯林 |
| **P2-NEW** | N5 | `store/normalize.mjs:96` user.daily.date 仍用 naïve UTC（P0-4 漏） | `server/store/normalize.mjs:96` | 韩明 |
| **P2-NEW** | N6 | express.static 无 cache-control 分层，移动端流量浪费 | `server/index.mjs:606` | 韩明 |
| **P2-NEW** | N7 | worldChatMessages module-level array 在 saveDb 失败时与 db 不一致 | `server/index.mjs:1019-1031` | 韩明（v2） |
| **P2-NEW** | N8 | 客户端 /api/client-errors 需确认已挂 rate limiter | `server/index.mjs:?` | 柯林验证 |
| **P2-NEW** | N9 | coop dungeonId fallback 到 math-forest，建议白名单校验 | `server/index.mjs:1239` | 韩明 |

---

## 给 NG / PM 的 3 个最值得关注的深度问题

1. **N1 安全 header 全缺失** — 三天上线前必修。helmet 一行 import 一行 use，cost 极低，风险极高。
2. **N2 session MemoryStore** — 上线后任何 hotfix 重启 = 全员登出。哪怕做题做到一半也是。接 `session-file-store` 半小时搞定，否则上线日 NG 会被用户骂"为什么我刚做题做一半就被踢出去了"。
3. **N4 DATA_STORE 切换无 migration** — 这不是"修代码"问题而是 ops SOP 问题：必须在 RELEASE_CHECKLIST 里写死"上线后 DATA_STORE 不可在线切换"，并准备 export/dump 脚本作为兜底。

---

## 总结

- P0 修复 4 个里 3 个**彻底**、1 个**部分**（P0-4 漏 normalize.mjs）。
- 深度审查新增 **1 个 P0 + 3 个 P1 + 5 个 P2**。
- 三天上线必须先修 **N1**；强烈建议同时修 **N2 / N3**（都是 30 分钟级改动）。
- N4 必须有 SOP 文档兜底（即使代码不动）。
- 其余 P2 进 v1.1 backlog。
