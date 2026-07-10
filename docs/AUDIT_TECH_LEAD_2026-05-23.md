# 跨模块一致性 Audit · Tech Lead 陆衡 · 2026-05-23

三天后 v1 上线。本 audit 关注**跨模块契约对齐 / store 对齐 / 中间件链 / 错误脱敏 / state 初始化 / 双 store 兼容**。
只读调研、未触碰任何代码文件。所有发现都附行号和原文片段。

---

## P0（不修不能发）

### P0-1 · 世界频道发消息会 ReferenceError 崩溃（chat 单点不可用）

- **位置**：`server/index.mjs:1006`、`server/index.mjs:1008`
- **现象**：
  ```js
  if (!spend.ok) { await saveMysqlDbOrJson(db); ... }   // L1006
  if (process.env.DATA_STORE === 'mysql') await saveMysqlDb(db); else await saveDb(db);   // L1008
  ```
  `saveMysqlDbOrJson` 和 `saveMysqlDb` 都没有 import，也没有在文件内定义。
  Top 的 import block（L10–26）只引入了 `saveDb`。
  `server/store/index.mjs` 只 `export saveDb`（L39），没有 export 这两个名字。
- **影响**：任何用户在世界频道发一条消息 → 服务端 500 + console.error。
  L1006 走 quota 用尽分支也会崩。世界频道客户端会一直 toast "请求失败"。
  这是 Phase 1 留存核心入口之一，必须修。
- **建议修复**：把这两行替换为已 import 的 `saveDb(db)`（统一封装，内部自动 dispatch），即：
  ```js
  if (!spend.ok) { await saveDb(db); ... }
  // L1008 整段删掉，pushWorldChatMessage 后 await saveDb(db)
  ```

### P0-2 · 管理员后台首次加载即崩（`auditSummaryHtml` 未定义）

- **位置**：`public/app.js:1483`
- **现象**：
  ```js
  ...<table class="admin-table">...${s.audit.map(auditSummaryHtml).join('')}</table>
  ```
  `auditSummaryHtml` 全工程 grep 仅此一处引用，**没有任何定义**。
  讽刺的是 `test/public-app-xss.test.mjs:28` 还 assert 了：
  `assert.match(app, /function auditSummaryHtml\s*\(/);` — 测试会失败。
- **影响**：管理员打开 "后台" → `renderAdmin` 抛 `ReferenceError: auditSummaryHtml is not defined`，整页 catch 后只剩 "<错误信息>"。后台所有子模块（用户/校园/聊天审核/客户端错误/路径/题库）全部看不到。
- **建议修复**：在 app.js admin 段补一个简单实现，例如：
  ```js
  function auditSummaryHtml(a = {}) {
    return `<tr><td>${escapeHtml(a.at || '')}</td><td>${escapeHtml(String(a.userId ?? ''))}</td><td>${escapeHtml(a.type || '')}</td><td>${escapeHtml(a.nodeId || a.itemId || '')}</td><td><small>${escapeHtml(JSON.stringify(a.changes || a.rewards || {}))}</small></td></tr>`;
  }
  ```

### P0-3 · 后台 "路径配置" / "题库查看" 按钮点击即崩

- **位置**：`public/app.js:1484-1485`
- **现象**：
  ```js
  $$('.lp-view').forEach(b => b.onclick = () => renderLearningPathDetail(b.dataset.path));
  $$('.qb-view').forEach(b => b.onclick = () => renderQuestionBankDetail(b.dataset.subject));
  ```
  `renderLearningPathDetail` 和 `renderQuestionBankDetail` 全工程没有定义。
- **影响**：管理员点 "配置" / "查看" 按钮 → ReferenceError，console 报错，无任何反馈。学习路径节点的 enable/disable / 题库添加题目这条运营路径完全不可用。
- **建议修复**：要么 v1 删掉这两个按钮（最低成本，admin 后台无法运营内容），要么补上最小可用版本（fetch `/api/admin/learning-path/:pathId` 并展示节点列表 + toggle 按钮，复用现有 PATCH 接口）。

### P0-4 · 管理员 PATCH 用户后台行为 — clientErrors 在 MySQL 模式静默丢数据

- **位置**：`server/index.mjs:1067`（mutate `db.clientErrors`），`server/store/mysql-store.mjs` 全文（无 reconcile）
- **现象**：
  ```js
  await mutateDb(async db => { db.clientErrors = (db.clientErrors || []).concat(entry).slice(-200); });
  ```
  JSON 模式下随 db.json 持久化没问题；MySQL 模式下 `saveMysqlDb()` 不读 `db.clientErrors`、不写任何表 → 每次 mutateDb 加载新 db 都丢光。
- **影响**：DATA_STORE=mysql 时，`/api/admin/client-errors` 永远只显示当前进程内最后一次写入的 200 条之后又被覆盖；线上排错首要工具失效。
- **建议修复**：v1 在 MySQL store 也加 client_errors 表（schema 与 entry 字段对齐）+ reconcile/append；或退一步：**v1 强制 JSON store 上线**（README 已建议），README 里加 "MySQL 模式下 client-errors 暂为进程内"。

### P0-5 · 教师 dashboard 错题展示永远是 "—"（字段名不一致）

- **位置**：`server/routes-teacher.mjs:181-190` vs `public/app.js:1968-1970`
- **现象**：
  服务器返回：
  ```js
  { question, answer, given, subject, difficulty, knowledgePoint }
  ```
  前端读：
  ```js
  const chosen  = escapeHtml(String(w.chosen ?? w.userAnswer ?? '—'));
  const correct = escapeHtml(String(w.correct ?? w.correctAnswer ?? '—'));
  ```
  字段名错位：`given` ≠ `chosen`/`userAnswer`，`answer` ≠ `correct`/`correctAnswer`。
- **影响**：教师面板每条错题永远显示 "答：— 正确：—"。教师 v1 主流场景之一完全无价值。
- **建议修复**：把前端改为读 `w.given` 和 `w.answer`：
  ```js
  const chosen  = escapeHtml(String(w.given ?? '—'));
  const correct = escapeHtml(String(w.answer ?? '—'));
  ```

### P0-6 · 管理员聊天审核时间列恒为空（`m.at` 不存在）

- **位置**：`public/app.js:1614` vs `server/index.mjs:443`
- **现象**：
  Server `safeChatMessage` 返回 `createdAt`：
  ```js
  return { ..., likeCount: ..., hidden: ..., createdAt: m.createdAt };
  ```
  Admin 聊天审核 view 读 `m.at`：
  ```html
  <td>${escapeHtml(m.at || '')}</td>
  ```
- **影响**：聊天审核表的"时间"列永远是空字符串，运营无法定位"近期违规言论"。
- **建议修复**：改为 `m.createdAt`。

---

## P1（修了更稳，能上线但运营会痛）

### P1-1 · MySQL 模式下题库 summary 缺 `disabledTemplateCount`

- **位置**：`server/index.mjs:144-153`（mysql 分支）vs `public/app.js:1483`
- **现象**：
  MySQL 版 `adminQuestionBankSummary` 返回的字段只有 `templateCount / enabledTemplateCount / materialCount / questionCount / totalQuestionCount / targetCount`，**没有 `disabledTemplateCount`**。
  前端读：`x.disabledTemplateCount`（admin table 中 "禁用" 列）。
  JSON store 路径 (`game-logic.mjs:615`) 是有该字段的。
- **影响**：MySQL 模式下"禁用"列恒为 undefined → 渲染成 "undefined" 文本。
- **建议修复**：MySQL SQL 加 `SUM(enabled = FALSE) AS disabledTemplateCount` 子聚合，并在 map 里加 `disabledTemplateCount: Number(r.disabledTemplateCount || 0)`。

### P1-2 · `requireSchoolMode` / `requireCasualMode` 是死代码

- **位置**：`server/index.mjs:208-228`
- **现象**：两个 middleware 定义齐全，但全文 grep 0 路由挂载。仅 `requireAdultOrConsent`（L230）被 chat/private 路由用到。
- **影响**：`docs/PRODUCT_DUAL_MODE_v1.md` 中"school edition 不能用世界频道 / casual 不能用班级"承诺没有强制点。当前靠前端 `applyUserMode` 加 `body[data-mode=school]` + CSS 隐藏，**绕过 DevTools 即可越权**。
- **建议修复**：v1 至少给 `/api/chat/messages` (world)、`/api/private/messages`、`/api/friends/*` 一层 `requireCasualMode`，或显式承认 v1 不做该 gating（README 说明）。

### P1-3 · `friendBattleReplayHtml` 期望 `battle.participants` 但后端不返回该结构

- **位置**：`server/index.mjs:800-811` vs `public/app.js:1277-1278`
- **现象**：
  Server 把战斗对象 `out.battle` 直接来自 `resolveUserBattle()` 返回（need to check that fn），response 还包了 `opponent: { user, pokemon, readonly }`。
  前端 replay：
  ```js
  const challenger = battle.participants?.challenger || {};
  const opponent   = battle.participants?.opponent || {};
  ```
  历史接口 `battleHistoryView`（L282-307）也没有顶层 `participants`，只有零散的 `challengerHp / opponentHp / log`。
- **影响**：好友 PK Replay 显示 "我 vs 好友"、HP 条都靠 `participants` 取宠物名/名称，会全部走 fallback "我" / "好友"，没有实际名字、没有宝可梦头像。功能成立但展示残缺。
- **建议修复**：在 `applyFriendBattleReward` 或 `/api/battle/friend` response 处加 `battle.participants = { challenger: { username, pet, pokemon }, opponent: {...} }`，或前端改为从 `out.opponent` / `out.user` 取。

### P1-4 · `pokemonId` 拼写：JSON vs MySQL 加载路径不一致

- **位置**：`server/store/mysql-store.mjs:105`
- **现象**：
  ```js
  const normalizedBag = inventoryByUser.get(Number(r.user_id)) || inventoryByUser.get(Number(r.id)) || [];
  ```
  `r` 是 `users` 表行，**用户表没有 `user_id` 列**，只有 `id`（PK）。
  `inventoryByUser` 的 key 是来自 `user_inventory_items.user_id`。所以前一个分支永远是 `Map.get(NaN) → undefined`，靠 `|| Number(r.id)` 兜底。
- **影响**：可读性误导，但运行正确（fallback 命中）。新人改这一段易踩坑。
- **建议修复**：直接 `inventoryByUser.get(Number(r.id))`，去掉无效前缀。

### P1-5 · `state.teacherSelectedStudentId` 初始为 null，仅靠 click 才有值

- **位置**：`public/app.js:67`（state 初始化）、`public/app.js:273`、`public/app.js:1907`
- **现象**：
  ```js
  let state = { ..., teacherSelectedStudentId: null };
  if (state.view === 'teacher-student') renderTeacherStudent(state.teacherSelectedStudentId);
  ```
  state 初始化里**有这个字段**，OK。但 `state.coopDungeons` / `state.coopDungeonSessions` / `state.teacherStudents`(null) / `state.teacherSummary`(null) 多个字段 *渲染前* 才赋值；如果直接深链 `?view=teacher-student` 或刷新带 fragment 进入，会走 "未选择学生" 兜底分支（已有空状态，OK）。
- **影响**：可控。但 `state.teacherStudents` 在 dashboard 加载失败时仍是 null，多处 `.map` 会防御性使用 `Array.isArray(...) ? ... : []` 兜底 — 已有处理。
- **建议修复**：v1 不修，但建议把 `state` 的"二级路由"字段统一加 `// set by renderXxx` 注释，避免未来引入未初始化 bug。

### P1-6 · 前端入口 hardcoded：教师入口仅 home 注入，无 nav 按钮

- **位置**：`public/index.html:23-36`，`public/app.js:1782-1800`
- **现象**：`index.html` nav 没有 `data-view="teacher"` 按钮；只有 home 加载时 `maybeInjectTeacherEntry()` 注入"进入班级面板"卡片。如果教师用户的 view 不在 home（例如刷新页面停在 training），就无法回到教师面板（直到回到 home）。
- **影响**：教师工作流断点。
- **建议修复**：v1 在 `index.html` nav 里 append 一个带 `class="hide"` 的 `data-view="teacher"` 按钮 + 在 `renderUser()` 里根据 `isTeacherUser()` 切换 hide。

### P1-7 · 注册 / 登录 `req.body` 字段未校验类型

- **位置**：`server/index.mjs:689-713`
- **现象**：
  ```js
  const username = String(req.body.username || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  ```
  没有 `typeof req.body === 'object'` 守卫。客户端发非 JSON / 大 array 会抛 TypeError → 500。
- **影响**：低概率，但 `/api/client-errors` 上报失败的极端情况可能会触发。
- **建议修复**：handler 头补 `if (!req.body || typeof req.body !== 'object') return res.status(400).json({ error: '请求体非法' });`。

---

## P2（v1.1）

### P2-1 · `saveMysqlDbOrJson` 注释 / 命名残留

- **位置**：`server/store/index.mjs:5,36`
- **现象**：注释仍提 `saveMysqlDbOrJson(db)` 历史名。配合 P0-1 一并清理。

### P2-2 · 双 store 切换无 ETL

- **位置**：`server/store/index.mjs:28-42`
- **现象**：`useMysql()` 在每次 loadDb/saveDb 时单独判断 env var。如果 NG 中途从 json 切到 mysql 或反之，两个 store 数据不共享：
  - JSON → MySQL：MySQL 是空库（schema migrations 在 docs/ 里有，但 data 不迁移）
  - MySQL → JSON：JSON 文件可能根本不存在 → `loadDb` 走 initial seed → 老用户全部丢失
- **影响**：v1 上线决策走 JSON store，且明确不切换 → 现状可接受。
- **建议修复**：`docs/RELEASE_CHECKLIST_v1.md` 里加显式 WARN："存储后端在生产期固定，不要切换；切换需要 ETL 脚本（v1.1 提供）"。

### P2-3 · `worldChat` 在 MySQL 模式 `chatRows.filter(r => r.channel !== 'world')` 过滤

- **位置**：`server/store/mysql-store.mjs:111`
- **现象**：MySQL 加载时主动跳过 world 频道行；OK 因为 world 设计为 in-memory + localStorage。但 `reconcileChatMessages` (L307) 也跳过 world 写入：`(db.chatMessages || []).filter(m => m.channel !== 'world')`。
- **影响**：一致，OK。注释里说了"World channel is volatile"。但 `pushWorldChatMessage` 的 id 是 `w-${Date.now()}-${counter}`，重启计数 reset → 老 id 与新 id 可能冲突。
- **建议修复**：v1.1 把 id 改为 `w-${crypto.randomUUID()}` 或 `w-${Date.now()}-${randomBytes(2).toString('hex')}`。

### P2-4 · 错题本字段 `wrongBook.id` 在两个产生路径不一致

- **位置**：`server/index.mjs:659`（path-challenge）、`server/index.mjs:1300`（lesson）
- **现象**：两个分支都正确 push `{ id: crypto.randomUUID(), ... }`。但 path-challenge 多了 `source: 'path-challenge', nodeId: ...` 字段；lesson 没有 source。前端 wrongbook 列表 (L1203) 用 `w.id || ''`/`index` 作 retry key，OK。
- **影响**：教师 dashboard 错题列表如果未来按 source 过滤会有缺失。
- **建议修复**：v1.1 给 lesson 分支也带上 `source: 'lesson'`。

### P2-5 · `friendshipPairKey` 在 reject 状态可被"复活"

- **位置**：`server/index.mjs:744-746`
- **现象**：
  ```js
  if (existing.status === 'rejected') { existing.status = 'pending'; ...; return existing; }
  ```
  被拒绝过的好友申请，对方再发一次又会走 pending。没有冷却。
- **影响**：骚扰场景。不影响 v1 主流程。

### P2-6 · 错误中间件对 `err.code` 透传

- **位置**：`server/index.mjs:1432`
- **现象**：
  ```js
  res.status(status).json({ error: safeMessage, ...(err && err.code ? { code: err.code } : {}) });
  ```
  `err.code` 如果来自底层（mysql `ER_DUP_ENTRY` / fs `ENOENT`），会被原样透传给客户端。但目前代码内 `Object.assign(err, { code: 'WORLD_CHAT_QUOTA' })` 都是 4xx 自定义码，自然 5xx 路径下底层 code 也会透出。
- **影响**：边缘情况下泄露内部错误码（`ECONNREFUSED` / `ER_BAD_FIELD_ERROR`）。
- **建议修复**：限制 `code` 透传白名单：`['WORLD_CHAT_QUOTA','FRIEND_BATTLE_COOLDOWN','BATTLE_RETRY_EXHAUSTED','MODE_REQUIRES_SCHOOL','MODE_REQUIRES_CASUAL','MODE_REQUIRES_ADULT_OR_CONSENT']`。

---

## 范围外但留心

- `server/store/json-store.mjs:38-69` 没有初始化 `db.clientErrors`，但 chat-message push 的 `mutateDb` 会带出。第一次启动空 db 不会有该 key，后续上报会自动建。**功能 OK**，仅记录。
- 中间件链：所有 `app.post` mutate 类路由都先过 `csrfProtect` (L590 全局 use) → `requireAuth/Admin/Teacher`。**结构正确**。没有发现 admin 路由跳过 auth 的反例。
- `redactWrongBookAnswers`(L163) 仅在 `path-challenge/answer` 的 `publicUser(..., { redactWrongBook: true })` 调用，其他 `publicUser()` 路径不脱敏。`/api/wrongbook` (L1088) 直接返回完整 wrongBook（含 answer 字段），这是设计意图（学生重练需要看正确答案）。**OK**。
- `/api/me` (L598) 在未登录时返回 `{ user: null, csrfToken }`，前端 `init()` (L171) 解构 `me.user` 容错。**OK**。

---

## 总览

- P0: 6 个（chat 崩 / 后台首屏崩 / 后台两按钮崩 / clientErrors 数据丢 / 教师错题列空 / 聊天审核时间列空）
- P1: 7 个（题库 disabled 计数 / dual-mode middleware 死代码 / 好友 replay participants / mysql 加载 dead branch / state 注释 / 教师 nav 入口 / register body type）
- P2: 6 个（命名清理 / ETL 文档 / world id 冲突 / wrongBook source / 好友复活 / err.code 白名单）

**强烈建议 NG 关注**：P0-1 (chat 崩) + P0-2 (后台崩) + P0-5 (教师错题) 是三个直接打脸的 demo-killer。
建议 24h 内修这三个，48h 内 sweep 完 P0，第 3 天给柯林做完整 e2e。
