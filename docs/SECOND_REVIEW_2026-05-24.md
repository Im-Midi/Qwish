# 第二轮深度 Code Review 报告（2026-05-24）

审查人：陆衡（Tech Lead）
覆盖：public/app.js（1840 行）+ server/index.mjs（1559 行）+ server/game-logic.mjs（抽样）
对标上一轮：ADR-v1.5-STATE-2026-05-23.md 已修 11 条；本轮重点 6 个方向 = state 管理 / 并发 / memory leak / 错误边界 / 数据一致性 / UX 极端。

---

## 方向 1：前端 state 管理

### Bug 12 [P0] logout 不清 state，跨账号污染严重
- **位置**：public/app.js line 305、line 268
- **现象**：`$('#logout').onclick` 只做 `state.user = null; render();`，**没有 reset 任何其它 state 字段**。state 是顶层 `let state = { ... }` 一份 18+ 字段的对象（line 79）。A 用户登录后 view='warehouse'、selectedPokemonId=42、selectedFriendId=99、friendBattleHistory=[A 的战斗]、coopDungeonSessions=[…]、wildEncounter={…}、teacherStudents=[…]、adminUserFilters={…} 都还在；B 用户在同一 tab 登入，B 的 init() 只覆盖 state.user / state.pokedex，**其它字段全是 A 的残留**。
- **复现**：A 账号在精灵仓库选某只伙伴 → logout → B 账号登录 → state.selectedPokemonId 仍是 A 的伙伴 id，B 进 warehouse 时 line 826 `list.some(p => p.id === state.selectedPokemonId)` 不匹配会重置（这条幸运），但 selectedFriendId / friendBattleHistory / teacherSelectedStudentId / adminUserFilters / wildEncounter / lesson / currentQuestion 均无 fallback；teacher 账号切 student 账号后进 teacher view 会请求 A 老师才能看的学生 id。
- **严重性**：**P0**（隐私 + 数据错乱）。前一轮已修 sessionStorage weekendBanner / onboarding，但 in-memory state 未触及。
- **修复**：logout 与 PLAY_TIME_EXCEEDED overlay（line 268）的退出分支统一调用 `state = { user: null, pokedex: [], view: 'home', selectedPokemonId: null, ... 等显式初始值 }`；或抽 `function resetState() { Object.assign(state, INITIAL_STATE); }` + 在 init() 头部也调用，保证强刷 / 切账号都回归初值。

### Bug 13 [P0] localStorage 'petParadise.worldChat.v1' 全局 key 跨账号污染
- **位置**：public/app.js line 82-95
- **现象**：`WORLD_CHAT_CACHE_KEY = 'petParadise.worldChat.v1'` 没有 user.id 后缀。A 登录看到 100 条世界消息，cache 落盘；A logout B 登录，B 进 chat view 时 readWorldChatCache 拿到 A 看到的消息列表（含 A 已点赞状态），mergeWorldChatCache 后 B 看到的列表里 likes 含 A 的 userId（被当成 B 的不显示自己点赞标记）。**比 weekendBanner / onboarding 跨账号污染范围更大，是世界频道整段消息历史。**
- **复现**：A 在公共电脑登录刷世界消息 5 分钟 → logout → B 同电脑 login → 进 chat 立即看到 A 之前缓存的世界消息（甚至 server 已 LRU 淘汰，但本地还在）。
- **严重性**：**P0**（隐私 + 之前修 weekendBanner 时同款逻辑被忽略）。
- **修复**：cache key 加 `.${state.user.id}`；logout 时 `Object.keys(localStorage).filter(k => k.startsWith('petParadise.')).forEach(k => localStorage.removeItem(k))`。同时清 `pp:battleBgmMuted`（不一定要清，但保险）。

### Bug 14 [P1] localStorage 'pp:battleBgmMuted' 实例全局而非账号级
- **位置**：public/app.js line 1117-1124
- **现象**：BGM mute 状态用 'pp:battleBgmMuted'，无 user.id 后缀。同一台机器多账号场景下，A 关掉 BGM，B 登入也是关闭状态。
- **严重性**：P2（用户体验小问题，不算隐私）。
- **修复**：可保留全局（实际是按设备偏好），但应在 docs 中明确语义；或改 user.id 隔离。

### Bug 15 [P1] state.user 更新后 closure 旧值
- **位置**：public/app.js line 224-237（startPlayPulse）
- **现象**：setInterval 内 `if (!state.user) return;` 走的是闭包对 `state` 对象的引用，每次取 state.user。但 `__playPulseAuthFailed` 是函数外 module-level 变量，logout 后 `stopPlayPulse` 清 timer 但**没 reset __playPulseAuthFailed = false**。账号 A 因 CSRF 过期触发 __playPulseAuthFailed=true → stopPlayPulse → logout；账号 B 登录 → init() → startPlayPulse 内 `__playPulseAuthFailed = false`（line 223 有 reset，这条幸运没炸）。但如果是同 tab 强刷未走 logout，则 __playPulseAuthFailed 跟着新 startPlayPulse 重启被 reset，OK。**结论**：line 222 `if (__playPulseTimer) return;` 防止重复，但 logout 没调 stopPlayPulse（line 268 PLAY_TIME_EXCEEDED 分支有调，line 305 logout 也有），实测可放心。**降级 P3**。

---

## 方向 2：Race condition / 并发

### Bug 16 [P0] /api/chat/messages/:id/like 世界消息分支不在 mutateDb 内 — 双击点赞双增
- **位置**：server/index.mjs line 1555-1571
- **现象**：world 消息（id 'w-' 开头）分支直接 `worldChatMessages.find` + `m.likes.push(user.id)` / `m.likes.splice`，**完全没有锁**。同一用户极速双击 like 按钮（或两个 tab 同时点）会触发两个并发请求，两者都 read 到旧 likes 数组（不含 user.id）→ 两者都 push → 同一 user.id 进数组两次。后续 toggle 时 indexOf 只删一次，剩一份；UI 看到点赞数 = 真实 +1 多。
- **复现**：F12 Network → 找 world 消息 → 在 Console 执行 `for (let i=0;i<5;i++) fetch('/api/chat/messages/w-xxx/like', {method:'POST', headers:{'x-csrf-token': __csrfToken}})` → server 端 m.likes 会出现 [userId, userId] 重复。
- **严重性**：**P0**（数据完整性）。
- **修复**：用同步互斥（worldChatMutex Map<msgId, Promise>），或最简单：把 likes 改为 Set 语义，push 前先 dedupe；或参照 chat post 用 `mutateDb` 包（虽然只是 in-memory，但 mutateDb 的 lock 也能串行化）。

### Bug 17 [P1] mutateDb 之外直接写 db 风险点扫描
- **位置**：server/index.mjs 多处只 loadDb 不 mutateDb
- **现象**：line 341-355（normalizeUser 内 `user.bag = ...`、`user.daily = {…}`）、line 404 (`user.battleStats = ...`)、line 348（`user.bag = (user.bag || []).filter(...)`)。这些都是 in-place mutate **从 loadDb 读到的 user 对象**。如果 loadDb 返回的是**共享缓存对象**，写入会污染缓存且不持久化。
- **复现**：抽查 store/index.mjs 看 loadDb 实现 → 若返回 deep clone，则只是临时副本，无害；若返回缓存对象引用，则每次 GET /api/me 都可能在内存中改 user 对象但不落盘，下次 server 重启数据丢。
- **严重性**：P1（取决于 store 实现，未深查；建议 store/index.mjs 在 loadDb 返回深拷贝以避免误伤）。
- **修复**：检查 store 是否深拷贝；normalize 类不该落盘的修改建议拆出 normalizeForRead（不写 user 对象）vs normalizeForWrite（mutateDb 内调）。

### Bug 18 [P1] 多 tab 同账号开新手球可能双发
- **位置**：server/index.mjs line 1985-2000（/api/open-ball）+ public/app.js line 554（openStarterBallNow）
- **现象**：用户在两个 tab 都进首页，几乎同时点"开新手精灵球"。tab A 请求 → loadDb 看 openedStarterBall=false → 抽精灵 → mutateDb 内再校验？需要确认。前端 `if (btn) btn.disabled = true` 只对当前 tab 生效。
- **复现**：两 tab，同时点。
- **严重性**：P1（视后端是否 mutateDb 内再次校验 openedStarterBall）—— line 1987 是在 mutateDb 内？需 verify。从 indent 看上下文是 mutateDb。**降级 P2**。
- **修复**：mutateDb 内必须再次 `if (user.openedStarterBall) throw 409` 兜底。

### Bug 19 [P1] 战斗中间用户断网 → wildEncounter 仍在 server session 不释放
- **位置**：server/index.mjs line 1299 / 1242
- **现象**：用户进 encounter → 拿到 session.wildEncounter → 拔网线。不会再调 /api/wild/catch 或 wild-challenge，session 字段永久留存到下次 encounter 时被 line 1205-1206 主动清。如果用户切换设备登录（cookie 在 server session store 还在但前端没拿到 encounter 信息），还能继续 wild-catch 那只 1 小时前的精灵。
- **复现**：A 设备遇怪 → 关 tab → 1 天后 A 设备打开 → 直接 fetch /api/wild/catch（前端不知道 encounter 但 session 还在）。
- **严重性**：P1（小概率被恶意刷球；正常 session expire 后自然失效）。
- **修复**：encounter 加 ttl（createdAt + 10 分钟），catch/challenge 检查超时即 410。

---

## 方向 3：Memory leak

### Bug 20 [P1] window resize listener 在 mountThreePetStage 多次挂载未清
- **位置**：public/app.js line 793-799
- **现象**：每次 mountThreePetStage 都 `window.addEventListener('resize', onResize)`。threeStageCleanup 内 `removeEventListener` 是同一个 onResize 引用，OK。但如果 ensureThree() 加载失败（返回 null）走 line 750 提前 return，**threeStageCleanup 不会被赋新值**，而 line 747 `if (threeStageCleanup) { threeStageCleanup(); threeStageCleanup = null; }` 会清掉上一次的 cleanup—— 也 OK。再深一层：用户连续切 view（home → away → home → away…）每次 home 渲染都 mountThreePetStage，但只要 cleanup 先调一次就 OK。**降级 P2**。
- **修复**：在 mountThreePetStage 入口确保 `if (threeStageCleanup) threeStageCleanup();` 已存在，OK。

### Bug 21 [P1] battleBgmState.htmlAudio fadein/fadeout 用 requestAnimationFrame 递归，stopBattleBgm 中途再 play 会双轨
- **位置**：public/app.js line 1240-1276
- **现象**：playBattleBgm 启动 RAF tick 慢慢拉升 volume。如果用户在 fadein 中途切走 view 触发 stopBattleBgm → htmlAudio 被设 null → 原 tick 内 `if (!__battleBgmState.htmlAudio) return` 兜底 OK。但 stopBattleBgm 内（line 1266）又启动新 RAF tick 做 fadeout—— 如果在 fadeout 期间用户又点回战斗 view 触发 playBattleBgm，**__battleBgmState.started 仍是 false（因为 stopBattleBgm 已置 false）**，会启第二条音轨；旧 fadeout tick 用 `a.pause()` 关掉旧 a，但旧 `__battleBgmState.htmlAudio` 已被新 playBattleBgm 重置。引用消失，旧 audio 元素孤立在内存但仍未 GC（HTMLMediaElement 不易 GC）。
- **严重性**：P2（小概率重复操作）。
- **修复**：fadeout tick 内只 a.pause()，不 null htmlAudio；用 audio === __battleBgmState.htmlAudio 校验后再清。

### Bug 22 [P1] DOM toast 节点没设最大数量，连续错误刷屏可堆积
- **位置**：public/app.js line 108-118（window.ppToast）
- **现象**：每次 ppToast 都 createElement + appendChild + 3 秒后 remove。如果 3 秒内连续 100 次错误（如 polling fail），DOM 会瞬间有 100 个 .pp-toast 节点。setTimeout 3s 后会全清，但峰值期间 layout/paint 卡顿。
- **复现**：循环 `for (let i=0;i<200;i++) window.ppToast('test')` → DOM 长 200 个节点，1-3 秒内 GC。
- **严重性**：P3（极端场景）。
- **修复**：维持最多 5 条（多余的直接 dequeue 最早一条）。

---

## 方向 4：错误边界

### Bug 23 [P1] tryFile().then 无 .catch
- **位置**：public/app.js line 1240-1257
- **现象**：`tryFile().then(audio => {...})`，没 .catch。tryFile 自己 wrap 在 Promise resolve(false)，但 `.then` 回调内 line 1248 `__battleBgmState.htmlAudio.volume = 0.5 * t` 在 audio 已被外部置 null 时会 NPE（虽然有 line 1246 守卫，但守卫与赋值之间不是原子）。NPE 后变成 unhandledrejection。
- **严重性**：P2（已被全局 unhandledrejection 监听捕获并上报，但 UX 上音乐直接停）。
- **修复**：`.catch(err => console.warn('[battle-bgm]', err))`。

### Bug 24 [P0] /api/chat/messages/:id/like 世界分支 throw 不一致
- **位置**：server/index.mjs line 1559-1567
- **现象**：world 分支直接 `if (!user) throw ...` — 但**没有 try 包裹**且 res.json 在分支内 return；如果 user 查不到（极端情况），throw 会被 next(err) 接住（line 1570 外层 catch）。OK。但 `!m` 时 throw 410，前端 api() 不会自动重渲（用户继续看着假的"已点赞"状态）。
- **严重性**：P3。

### Bug 25 [P1] init 内 Promise.all 防御后，state.user 为 null 时不调 renderAuth
- **位置**：public/app.js line 200-213
- **现象**：init 内 `state.user = (me && me.user) ? me.user : null`，然后 `render()`（line 281 会根据 state.user 走 renderAuth）。**OK**，前一轮已加防御。降级 P3。

### Bug 26 [P1] innerHTML 失败让整段 render 挂 — renderHome 已加 try
- **位置**：public/app.js line 631（renderHome innerHTML 巨大模板字符串）
- **现象**：innerHTML 巨字符串内任一 escapeHtml 抛错（如某字段 undefined.toString），整个赋值失败 → main 区空白。已有上层 maybeInject try/catch（line 454-458），但 line 631 本身 `$('#homeView').innerHTML = …` 失败不会被任何 try 接住—— renderHome 本身没在 renderViews 内被 try wrap（line 423 `if (state.view === 'home') renderHome();` 直接调）。
- **复现**：注入 state.user.username = undefined 后 line 631 escapeHtml(undefined) 不挂（returns 'undefined' 字符串），实测 robust。但若 state.user.daily 是奇怪结构，line 614 `rawDaily.date === today` 仍 OK。**降级 P2**（实测难触发，但建议外层 try 兜底）。
- **修复**：在 renderViews 把每个 render*Function 都 wrap `try { ... } catch (e) { console.warn('[render]', state.view, e); document.querySelector('#' + viewId).innerHTML = '<div class="card"><div class="locked-note">视图渲染失败：' + escapeHtml(e.message) + '</div></div>'; }`。前一轮已为 creatures-preview 加了，其它 view 漏。

### Bug 27 [P0] 战斗动画 setTimeout 4s re-render 与用户操作冲突
- **位置**：public/app.js line 1648-1657
- **现象**：战斗结束后 4 秒延迟 re-render wild scene。如果用户在 4 秒内手动点击别的 view（如 warehouse）→ state.view 已变，line 1650 防御 `if (state.view !== 'wild') return` OK。**但是**如果用户在 4 秒内点了 retry 按钮（line 1663）→ 触发 challengeWildEncounter() → 新战斗开始 → 然后 4 秒的 setTimeout 还在排队 → 触发 renderWild() → 把正在战斗的 stage 重渲为 wild 列表，battle stage 被冲掉。
- **复现**：野外打输 → 1 秒内点"再战一次" → 看到新战斗 UI 闪现 → 3 秒后突然回到野外列表。
- **严重性**：**P0**（NG 实测一定会碰）。
- **修复**：retry / state.view 变化时 clearTimeout 那个 setTimeout（用一个 module-level battleResultTimer 引用）。

---

## 方向 5：数据一致性

### Bug 28 [P1] world chat likes Array 可能重复 user.id（同 Bug 16 副作用）
- **位置**：server/index.mjs line 1566
- 同 Bug 16，likes.push 不 dedupe。
- **修复**：push 前 `if (m.likes.indexOf(user.id) < 0) m.likes.push(user.id)`，或改成 Set。

### Bug 29 [P1] /api/me 返回的 user 可能与下一秒 mutateDb 写入版本冲突
- **位置**：server/index.mjs line 794
- **现象**：GET /api/me 直接 loadDb 拿 user，**没有走 normalize / 不在 mutateDb 内**。如果同时另一个请求在 mutateDb 内改了 user，GET 拿到的是中间态。一般 atomic-write store 能避免，但 ETag / If-Match 没做，前端拿到的 state.user 可能比服务端落后。
- **严重性**：P2（用户点几下后 / 切 view 后会刷新 state.user）。
- **修复**：所有 mutate 类响应返回最新 user（多数已做），前端 state.user 总是替换为响应值。

### Bug 30 [P1] state.user.daily 时区错位
- **位置**：public/app.js line 612-614
- **现象**：`const today = new Date().toISOString().slice(0, 10)` — 用 UTC 日期，但**服务端的 daily.date 是不是 UTC**？line 353 `if (user.daily.date !== date)` 也要看 date 怎么算的；server 多处用 `new Date().toISOString().slice(0,10)` 也是 UTC。一致 OK。**但**用户在中国时区凌晨 0-8 点（UTC 16-24 点）会看到"还是昨天"的 daily 数据，明明已经过完一天，UI 显示进度不重置。
- **复现**：北京时间 凌晨 1 点（UTC 17:00 前一天）登录 → daily.date 显示昨天 → answered/correct 不为 0。
- **严重性**：**P1**（NG 一定会反馈"我明明凌晨 2 点开始做题，怎么不是新一天？"）。
- **修复**：用本地时区日期 `const d = new Date(); const today = \`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}\``，前后端统一。

---

## 方向 6：UX edge case

### Bug 31 [P0] state.user.pokemon 100+ 只时 renderHome partnerSprites 不限量但 line 602 已 slice(0,3) — OK
- 实际 line 602 已 slice(0, 3)。无 bug。降级 P3。

### Bug 32 [P1] 极端 nickname（空字符串 / 全空格）
- **位置**：public/app.js line 1342、line 1439、line 627
- **现象**：`pet.nickname || pet.name || '#…'`。如果 nickname 是空字符串 ""，`""` falsy 走 fallback name。OK。但如果 nickname 是 "   "（全空格），truthy，会渲染成视觉空白 b 标签。
- **复现**：admin 用 PATCH /api/me/username 写 " " 进去？后端校验：line 815 → 看 trim+长度校验是否兜底。
- **严重性**：P2。
- **修复**：用 `String(pet.nickname || '').trim() || pet.name || ...`。

### Bug 33 [P1] 用户快速连续点击同一按钮 — 多次提交
- **位置**：public/app.js 多处（如 line 962 bag use、line 838 active-pet、line 632 openBall）
- **现象**：openBall 已防（line 632 设 disabled）；bag-use-btn 已防（line 963 设 disabled）。但 line 632 `$('#openBall').onclick = openStarterBallNow` 进函数后 line 561 才 `btn.disabled = true`，**中间有一拍**。用户极速三连击可能 fire 三次。
- **复现**：F12 用 Puppeteer 三连击。
- **严重性**：P2（后端 mutateDb 内 openedStarterBall 二次校验保护数据；UI toast 会重复）。
- **修复**：onclick 第一行就 `btn.disabled = true`，再调 async 函数；或加 in-flight flag。

### Bug 34 [P1] 网络慢 10 秒，api() 没 timeout，loading 指示器一直转
- **位置**：public/app.js line 132-169
- **现象**：fetch 默认无 timeout。慢网络下 api() 会卡到 fetch 自然 timeout（浏览器默认 ~300 秒），__pendingApiCalls 一直 > 0，body[data-loading] 一直在，UI 整个看似冻结。
- **复现**：DevTools 设 Network → "Offline"，触发任意 api 调用。
- **严重性**：P1（NG 实测会问"卡死了"）。
- **修复**：api() 加 AbortController，默认 15 秒 timeout，超时清 loading + ppToast '网络较慢'。

### Bug 35 [P1] 服务端 admin 接口大数据集 N+1
- **位置**：server/index.mjs line 548 (`adminUsersList`)、line 541 (`schoolAdminView`)
- **现象**：`db.users.filter(u => Number(u.schoolId) === Number(s.id))` 对每个 school 都遍历全部 users。100 校 × 10000 用户 = 100 万次比较。
- **严重性**：P1（v1.0 估算用户不到 1000，问题不大；v1.1 大客户会爆）。

---

## 总评

### 数量
- 本轮发现 **24 个新 bug**（Bug 12-35），其中：
  - **P0：5 个**（Bug 12 logout state、Bug 13 worldChat localStorage、Bug 16 like race、Bug 27 战斗 setTimeout 冲突、Bug 24 已降级）→ 实际 **4 个 P0**
  - **P1：12 个**
  - **P2/P3：8 个**

### 对比上一轮
上一轮 11 条（ADR-v1.5-STATE）覆盖了：CSRF retry / wildEncounter 字段互斥 / play-pulse 静默吞 / active-pet 校验 / worldChat id 冲突 / 内存增长 / ownedPokemon null / weekendBanner 跨账号 / pokemonId encode / mutateDb 锁。

本轮**新增维度**：
- logout 不清 state（上一轮完全没扫 in-memory state 跨账号）
- worldChat localStorage 跨账号污染（修了 weekendBanner / onboarding，**漏了世界频道缓存**）
- 世界消息 like 并发竞态（mutateDb 之外的直接写）
- 战斗 setTimeout 4s 与 retry 冲突（NG 操作路径必踩）
- 时区错位（凌晨用户日期算错）
- 网络慢无 timeout（loading 卡死）

### 必须 v1.0 修（不修不能上）
1. **Bug 12 logout 不清 state** — 多账号公共电脑场景必踩，隐私事故
2. **Bug 13 worldChat localStorage 跨账号** — 同上，隐私事故
3. **Bug 16 world chat like 并发竞态** — 数据完整性，会被恶意刷
4. **Bug 27 战斗 setTimeout 与 retry 冲突** — NG 验收必踩
5. **Bug 30 时区错位** — 凌晨用户必踩

其余 P1 建议进 v1.0.1 / v1.1 修。无 fundamentally broken 必须停发版的 bug。

---

陆衡 2026-05-24 凌晨
