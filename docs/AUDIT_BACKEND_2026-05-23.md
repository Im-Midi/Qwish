# Backend Security & Error-Handling Audit · 2026-05-23 · 韩明

视角：server-side 安全 + 错误处理
范围：`server/index.mjs`（1436 行）、`server/routes-teacher.mjs`、`server/store/*`、`server/game-logic.mjs`
v1 上线倒计时：T-3 天

良好基线（不再赘述）：答题判定 server 端 (line 1297, 1297-1300 路径; 1297 lesson)；cookie httpOnly+sameSite='strict'+secure(prod) (line 504)；bcrypt + username 正则 + 长度 ≥6 (line 695-696)；mutateDb mutex (`store/index.mjs` line 71-87)；CSRF 中间件 (line 581-590)；登录限流 5/15min + 30min lockout (line 544-570)；register 限流 3/h (line 572)；JSON store 写采用 tmp+rename 原子写 (`json-store.mjs` line 33-35)；MySQL 全部用 `?` placeholder，仅 `WHERE id IN (${placeholders})` 处 placeholders 由代码生成不来自用户输入（line 137 等，OK）。

---

## P0 · 阻塞发布

### P0-1. 世界频道发消息会 100% ReferenceError —— 功能直接挂

- **位置**: `server/index.mjs:1006`，`server/index.mjs:1008`
- **严重程度**: CRITICAL（功能死链 + 异常被全局 handler 兜成 500，世界频道任何发言都失败）
- **证据**:
  ```js
  // line 1006
  if (!spend.ok) { await saveMysqlDbOrJson(db); ... }
  // line 1008
  if (process.env.DATA_STORE === 'mysql') await saveMysqlDb(db); else await saveDb(db);
  ```
  `saveMysqlDbOrJson` 和 `saveMysqlDb` 都**没有 import**（`server/index.mjs:10-26` 只 import 了 `loadDb / saveDb / mutateDb / loadJson / exists ...`）。Week 1 refactor 时 `saveMysqlDbOrJson` 改名为 `saveDb`，`saveMysqlDb` 留在 store 内部。这两个名字在当前文件作用域里**不存在**。
- **攻击向量 / 用户影响**: 任何已登录用户尝试发世界频道消息（POST /api/chat/messages with channel='world'）都立即 throw `ReferenceError: saveMysqlDbOrJson is not defined` 或 `saveMysqlDb is not defined`。全局 error handler (line 1425) 把它当 500 返回；用户看到"服务器错误"；世界频道完全用不了。如果 quota 还没用完，是 line 1008 路径；用完且没 small-horn 是 line 1006 路径——**两条路径都炸**。
- **推荐修法**: 两行都改 `await saveDb(db);`（store facade 已经会根据 `DATA_STORE` 自动路由 MySQL/JSON）。同时这块逻辑根本不应该跑在 `mutateDb` 外面——`spendWorldChatQuota` 改了 `user.daily.worldChat.count` 和可能消耗了 `small-horn` 道具，存盘必须串行；建议整段塞进 `mutateDb`。

### P0-2. 世界频道发言走 `loadDb → spendWorldChatQuota → saveDb` 而非 `mutateDb`，存在 lost-update

- **位置**: `server/index.mjs:1002-1010`
- **严重程度**: HIGH（即便 P0-1 修了名字也仍是 race condition）
- **证据**:
  ```js
  if (channel === 'world') {
    const db = await loadDb();
    const user = db.users.find(u => u.id === req.session.userId); ...
    const spend = spendWorldChatQuota(user, ...);
    if (!spend.ok) { await saveMysqlDbOrJson(db); return ... }
    const msg = pushWorldChatMessage({...}); // 内存数组，OK
    if (process.env.DATA_STORE === 'mysql') await saveMysqlDb(db); else await saveDb(db);
    return ...;
  }
  ```
  两个并发请求都 `loadDb` 读到同一份 user.daily.worldChat.count = 9，各自 +1 写回 10——**只算了一次**，但前端把两条都展示了。`small-horn` 扣减同理：可能扣 1 个但发出 2 条。`mutateDb` mutex 保护的所有兄弟代码路径完全用不上这把锁。
- **推荐修法**: 把整段 world 分支用 `await mutateDb(async db => {...})` 包起来；`pushWorldChatMessage` 这种纯内存操作可以放外面，但消耗道具+spend quota 必须在锁内。

### P0-3. 全局 error handler 在客户端错误时回显 `err.message` —— 泄漏内部信息

- **位置**: `server/index.mjs:1431`
- **严重程度**: MEDIUM-HIGH（信息泄漏；status<500 时把 raw err.message 给前端）
- **证据**:
  ```js
  const safeMessage = isClientError ? (err.message || '请求无效') : '服务器错误，请稍后重试';
  res.status(status).json({ error: safeMessage, ...(err && err.code ? { code: err.code } : {}), ... });
  ```
  全代码里大量 `throw Object.assign(new Error(reason), { status: 4xx })`——message 是开发者写的中文，OK。但**任意中间件 / `Number(x.id) === Number(req.params.id)` 之外的代码路径如果 throw 一个 `TypeError`、`RangeError` 或者 mysql 库的错误并被打上 status=400 之类**，就会把 mysql 表名 / SQL fragment / 内部字段名暴露给前端。例：`addQuestionBankItem` 抛 `Error('未知或不支持的题型 kind')` 是 ok 的，但 `JSON.parse(readFileSync(...))` 如果失败抛 `SyntaxError: Unexpected token...` 默认是 500 OK；但 `Number.isInteger(minGrade)` 失败 throw `validationError(...)` 时如果上层把它改写成 4xx，error.message 会出去。
- **风险评估**: 当前代码路径里没有发现明确把内部 stack/字段 leak 出去的点，但 contract 是"error.message 可见"，第三方依赖（mysql2、bcryptjs）抛错时不可控。
- **推荐修法**: 弱依赖修法——把客户端错误 message 也走白名单（要么调用方显式给 `safeMessage` 字段，要么默认 fallback "请求无效"）。短期可接受，但发布前需要在错误对象上加 `{ exposeMessage: true }` 才回显，否则统一 "请求无效"。

---

## P1 · 上线前应修

### P1-1. `/api/wild/encounter` 无限流，可被刷宝可梦图鉴

- **位置**: `server/index.mjs:868`
- **严重程度**: MEDIUM
- **证据**: 路由上只有 `requireAuth`，无 rate limiter。每次调用都会 `mutateDb` 写一条 audit + 一条 pokedex seen。
- **攻击向量**: 单用户脚本秒级刷 encounter，能在几分钟内把 pokedex 刷满 + 撑大 audit + 给 mutex 排长队拖慢所有人。
- **推荐修法**: 加 `createRateLimiter({ windowMs: 60_000, max: 30, key: 'wild-encounter' })`，每用户每分钟 30 次封顶。`req.ip` 可以但用户级更准——可改用 `req.session.userId + req.path` 作 key。

### P1-2. `/api/chat/messages` POST 无限流，可灌水

- **位置**: `server/index.mjs:996`
- **严重程度**: MEDIUM（school 频道写入 DB，世界频道哪怕只在内存也吃 quota 写 small-horn 库存）
- **证据**: 只有 `requireAuth, requireAdultOrConsent`，没有 rate limiter；280 字 + quota 检查不算限流。
- **推荐修法**: `createRateLimiter({ windowMs: 60_000, max: 6, key: 'chat-post' })` —— 一分钟 6 条，常人手速够、机器灌水扛不住。

### P1-3. `/api/private/messages` POST 无限流

- **位置**: `server/index.mjs:772`
- **严重程度**: MEDIUM
- **证据**: 同上，content 1-500 字，但没有频次限制。
- **推荐修法**: `createRateLimiter({ windowMs: 60_000, max: 10, key: 'private-msg' })`。

### P1-4. `JSON store` chatMessages / privateMessages / friendships 无封顶，文件会无限增长

- **位置**: `server/store/json-store.mjs` 整个写路径（saveDb 直接 stringify 完整 db）；`server/index.mjs:1014`（push chatMessages）；`server/index.mjs:779`（push privateMessages）
- **严重程度**: MEDIUM（运行 6 个月后 db.json 可能几十 MB，每次 mutateDb 都全量 read+write，O(n²) 慢；OOM 风险长期存在）
- **证据**: `MySQL` 端 battleHistory / coopDungeonSessions 有 `.slice(-5000)` 截断（`mysql-store.mjs:382, 407`）；audit 限 5000 (`mysql-store.mjs:41`)。**JSON 端**这些表完全没截断——只在加载时计算 `nextChatId` 等。`db.audit.push` 全代码里调用 70+ 次也没截。
- **攻击向量**: 不是攻击，是慢性自杀。`mutateDb` 每次 `JSON.stringify(db, null, 2)` 写完整文件；当 audit/chatMessages 上万行后每次写盘几百 ms，整个服务卡顿。
- **推荐修法**: 在 `json-store.saveDb` 前面做 cap：`db.audit = db.audit.slice(-5000); db.chatMessages = db.chatMessages.slice(-2000); db.privateMessages = db.privateMessages.slice(-5000); db.battleHistory = db.battleHistory.slice(-5000); db.coopDungeonSessions = db.coopDungeonSessions.slice(-5000);`。或在 mutateDb 包装层做。

### P1-5. `/api/admin/question-bank/:subject/items` POST 接受 `req.body.material` 整对象，无字段白名单

- **位置**: `server/index.mjs:1370-1378`，`game-logic.mjs:642-650`
- **严重程度**: LOW-MEDIUM（仅 admin 可触发——但 admin 也可能误操作或被 XSS 借身份）
- **证据**:
  ```js
  // index.mjs
  const item = req.body?.type === 'material'
    ? addQuestionBankMaterial(req.params.subject, req.body.material || {})
    : addQuestionBankItem(req.params.subject, req.body || {});
  // game-logic.mjs:645
  const entry = { ...material, id: String(material.id || `material-${Date.now()}`) };
  ```
  把任意 admin 提交的对象整个 spread 进存储，没有 length 限制、没有字段 allow-list，最终通过 `atomicWriteJson` 持久化。
- **攻击向量**: 拿到 admin 凭据后可往题库写任意大小 payload（撑爆磁盘）、注入字段污染 schema、嵌入 prototype pollution payload（`__proto__` 字段经 JSON.parse 路径相对安全但视 Node 版本不同有歧义）。
- **推荐修法**: 在 `addQuestionBankMaterial` 内 pick 明确字段；payload 总长度 `JSON.stringify(entry).length < 4096`。

### P1-6. `req.body.goal` (注册时) 无 length/字符过滤直接存库

- **位置**: `server/index.mjs:706`
- **严重程度**: LOW（前端有自己的 sanitize 但不能依赖；DB 撑大风险）
- **证据**: `profile.goal = req.body.goal || '快乐学习'`，没 String() / trim() / 截长。
- **攻击向量**: 注册时传 1MB string；register 限流 3/h 缓解了刷量但单条仍是 1MB（受 express.json `limit: '1mb'` 限）。
- **推荐修法**: `goal: String(req.body.goal || '快乐学习').trim().slice(0, 60)`。

### P1-7. `req.body.targetUserId` 等 ID 字段 Number 强转但允许 NaN

- **位置**: `server/index.mjs:740`（friends/requests）、`774`（private/messages toUserId）、`787`（battle/friend）、`1117`（coop dungeons friendUserId）等
- **严重程度**: LOW
- **证据**: `const targetUserId = Number(req.body?.targetUserId);` —— 如果传字符串、object、空，结果是 NaN 或 0；后续 `db.users.find(u => u.id === targetUserId)` 找不到，走 404 路径——**功能上不出 bug，但**:
  - `if (!target || target.id === me.id)` —— 当 me.id 为 NaN？不可能（来自 session）。OK。
  - 暴露给 mutateDb 的写入字段 `friendshipId, addresseeId` 等可能存了 NaN（line 746）：实测 `Number({})` → NaN；如果 target lookup 失败则 throw 404 不写——但 `me.id` 是 session.userId（已校验），所以路径安全。
- **结论**: 形式上可疑但实际有 short-circuit 防护。**保留为 P1 提示，建议显式 `Number.isFinite` 检查再 lookup**，避免未来重构出 bug。

### P1-8. `/api/coop/dungeons/sessions` POST `expiresInMinutes` clamp 在 5-180，但 `total / correct` 来自客户端自报

- **位置**: `server/index.mjs:1195-1218`
- **严重程度**: MEDIUM（防作弊）
- **证据**:
  ```js
  const total = Math.max(1, Math.min(50, Number(req.body?.total || 1)));
  const correct = Math.max(0, Math.min(total, Number(req.body?.correct || 0)));
  ```
  客户端可以直接 POST `total=50, correct=50` 拿满奖励——副本里实际答没答对、有没有真的开始过，全由前端说了算。
- **攻击向量**: 任何登录用户脚本刷 coop 副本满分，无视 in-progress 状态校验，因为状态 OK 后就直接信 body。
- **推荐修法**: 服务端持有 question set（像 `/api/lesson/answer` 那样），用 `req.session.coopLesson` 或在 session 表里追踪 in-progress 答题进度；客户端只回答题目，server 算正确数。当前实现等于直接放过——属于 v1 防作弊缺口。

---

## P2 · 后续优化

### P2-1. `__rlClientKey` 用 `req.ip` 在反向代理后会全打到一个 IP

- **位置**: `server/index.mjs:509-512`
- **严重程度**: LOW
- **证据**: 注释承认"honor X-Forwarded-For only when behind a trusted proxy in future"。生产部署如果用 Nginx/Cloudflare，所有请求 `req.ip` 都是代理 IP，限流变成"全站每 15min 5 次登录失败"——会误伤所有人。
- **推荐修法**: 配置 `app.set('trust proxy', 1)`，express 会自动解析 X-Forwarded-For。或者在 `__rlClientKey` 显式读 `req.headers['x-forwarded-for']?.split(',')[0].trim()`。

### P2-2. `/api/client-errors` 限流采用本地 Map 没和主限流共享，但行为正确

- **位置**: `server/index.mjs:1047-1074`
- **严重程度**: INFO（注释里说 20/min/IP，代码里 `bucket.length >= 20` 在 60_000ms 窗口正确）。无 bug，**仅提示**：`__clientErrorRate` 没有 LRU eviction，如果攻击者轮换 IP 上报，Map 会无限增长。
- **推荐修法**: 加 size cap（>10k 时清空老条目）。

### P2-3. `validateEnv()` 在 `app.listen()` 之前才调用，但实际上 line 500-502 已经在 SESSION_SECRET 不合规时强制 process.exit(1)

- **位置**: `server/index.mjs:1434` vs `499-502`
- **严重程度**: INFO（行为 OK——重复保护）
- **观察**: `validateEnv()` 的 warnings 不会触发退出，纯日志，OK。

### P2-4. `friendshipBetween` 用排序后 pair key 但 `db.friendships.find` 是 O(n)；累计大量好友关系后慢

- **位置**: `server/index.mjs:277`
- **严重程度**: INFO
- **建议**: v1 后期可加 indexed Map cache；v1 上线不必管。

### P2-5. `/api/chat/messages/:id/like` 世界频道分支（line 1023-1028）直接修改 `worldChatMessages` 内存数组但没 mutex 保护

- **位置**: `server/index.mjs:1023-1028`
- **严重程度**: LOW（同一用户对同一消息 like/unlike 在同一进程内 race 会出现 likes 数组里同一 user.id 出现两次，或都不出现一次。）
- **推荐修法**: 该分支不动 DB，不在 mutateDb 锁内是合理的；但 array 操作需要原子性——可以用一个轻量 `Promise.resolve().then(...)` 队列或干脆把 worldChatMessages 也走 mutex（开销可忽略）。

### P2-6. `/api/admin/users` PATCH 接受 `req.body.disabled` 直接 `!!` 转 boolean 但允许 admin 把自己 disable

- **位置**: `server/index.mjs:1040`
- **严重程度**: LOW（运维风险，不是安全漏洞）
- **建议**: 加 `if (Number(req.params.userId) === req.session.userId && req.body.disabled) throw ...`，避免 admin 误锁自己。

### P2-7. JSON store 启动时 race：`loadDb` 在文件不存在时 `saveDb(initial)`，多进程同时启动可能写花

- **位置**: `server/store/json-store.mjs:58-69`
- **严重程度**: INFO（单进程部署不会触发）
- **建议**: v1 是单进程，不修。MySQL 模式不受影响。

---

## 总览

| 等级 | 数量 |
|------|------|
| P0   | 3    |
| P1   | 8    |
| P2   | 7    |

**发布阻塞**: P0-1（世界频道发言 100% 报错）必修，5 分钟改两行的事，但**不修上线后世界频道直接死**。P0-2 强建议同步修。P0-3 是 contract 层面的，发布前最好统一收紧但不阻塞。

**最严重 3 个**：
1. `server/index.mjs:1006,1008` —— `saveMysqlDbOrJson` / `saveMysqlDb` 未导入，世界频道发言必崩。
2. `server/index.mjs:1002-1010` —— 世界频道 quota + small-horn 消耗未走 `mutateDb`，lost-update race。
3. `server/index.mjs:1195-1218` —— coop dungeon results 完全信客户端自报 `correct/total`，刷分通道。

**审计员**：韩明
**下一步**：把 P0-1 推到当晚 hotfix；P0-2、P1-1/2/3/4/8 进上线前 sprint；P1-5/6/7、P2-* 进 v1.1 backlog。
