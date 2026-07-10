# ADR: 校园宠物 v1.5 项目状态（2026-05-23 夜班）

## 已完成（按时间倒序）
- v2.1 110 个精灵按真实图重新命名 + 类型分类
- 101.gif/101.ogg 资源上线，建立暂存/正式双路径约定
- 新手球只发幼宠 + bound 默认 true 跳过绑定页
- 5 个 wildRegion level 梯度（grassland 3-8 → ruins 50-65），v1+v2 双路径都已支持
- 已进化挑战失败 3 次锁定（含 retry + 3 处按钮全锁）
- 精灵仓库使用按钮（active 切换 API + UI）
- 战斗双方等级显示（wild-pick + battle-foe + friendBattleReplay）
- PK 战斗 BGM（合成版兜底，文件版备用）
- onboarding 删跳过 + 按 user.id 隔离
- 注册年龄/年级 label + 0-120/0-15 范围
- sidebar 齿轮编辑 username（含重名校验 409）
- 撤销 utility-rail，精简 home-dashboard 为 7 张卡
- 图鉴 typeOrder 修复（18 种 type）
- 世界频道 ephemeral 消息点赞 410 错误码 + 前端 disabled

## v1.5 vs v2 双轨现状
- v1 老 pokemon 路径：默认开
- v2 creature 路径：PET_PARADISE_V15_BATTLE=1 + ?v=2 三重门
- 数据：pokemon.json + creatures.json 并存

## 工程纪律已记录
- docs/LESSONS_LEARNED_WINDOWS_DEV.md（4 大坑）
- docs/REQUIREMENTS_LOG.md（39 条 NG 决策）
- docs/CREATURE_ASSETS.md（PNG/GIF/OGG/SVG 双路径约定）

## v2 全量迁移待做
- admin 一键 user.pokemon → user.creatures 脚本（韩明今夜在做）
- 10 type 招式表 creature-moves.json（沈喆今夜在做）

## 待修 bug 清单（优先级）

陆衡 2026-05-23 夜班 code review，抽查 app.js / server/index.mjs / normalize.mjs。

### Bug 1 [P0] CSRF 重试 finally 双调用 __markLoadingEnd
- 文件：public/app.js line 130-153（api 函数）
- 现象：r.status === 403 + CSRF 错误时，line 136 主动调用 __markLoadingEnd 后 return 递归 api()；但外层 try/finally 在 return 之后仍然会执行 line 153 的 __markLoadingEnd()。导致 loading 计数被减两次，可能让全局 loading 指示器永久卡住或提前消失。
- 建议：把 CSRF retry 分支的 __markLoadingEnd() 删掉，让 finally 统一兜底，或者改用计数器 +1/-1 模式避免负数。
- 优先级：P1（loading 指示器只是 UI，不影响功能但 NG 会看到）—— 先标 P1，若实测影响 P0 修

### Bug 2 [P0] /api/wild/encounter 在 v2 分支不写入 wildEncounter，但同时把 wildCreature 留到 session
- 文件：server/index.mjs line 1185-1242（v2 分支）
- 现象：v2 分支只设 req.session.wildCreature，不 delete req.session.wildEncounter。如果用户先 v1 遇怪（残留 wildEncounter），再切 v2 toggle 遇怪，session 里同时存在两个对象。/api/battle/wild-challenge line 1359 三重门检查通过则走 v2，但 /api/wild/catch line 1293 也优先走 v2 wildCreature 分支——结果是用户能用 v1 球去抓 v2 怪。
- 建议：v2 encounter 入口处 delete req.session.wildEncounter；v1 encounter 入口处 delete req.session.wildCreature。
- 优先级：P0（数据混乱 + 可能道具不一致）

### Bug 3 [P1] /api/wild/encounter 误吞 mutateDb 锁
- 文件：server/index.mjs line 1246-1276
- 现象：encounter 整个被 mutateDb 包了，但里面只是写 session，没有持久化业务变更（除非锁定校验也算）。每次野外探索都触发一次完整 db 锁 + 落盘 IO，并发用户多时会成为瓶颈。
- 建议：encounter 路由把 mutateDb 拆成 loadDb()（只读用户做 evolvedChallenge 校验）+ 不落盘；锁定状态本身没有 mutation。
- 优先级：P1（性能问题，明早 NG 验收不一定看出，但上线后会爆）

### Bug 4 [P1] state.user.pokemon 在 ownedPokemon 未做 null 检查
- 文件：public/app.js line 776-778
- 现象：`state.user.pokemon.map(...)`。如果 /api/me 返回的 user 没有 pokemon 字段（早期账号或 normalize 漏字段），第一次进首页就 TypeError，导致 renderHome 整段炸掉、main 空白。
- 建议：`(state.user.pokemon || []).map(...)`。
- 优先级：P1（normalize.mjs 现在保证有 [] 但任何旁路写入都会爆，是上一轮 main 空白同款风险）

### Bug 5 [P0] /api/play-pulse 不走 csrfProtect 而前端走了 csrf header
- 文件：server/index.mjs line 716-725、line 820-839；public/app.js line 206-220
- 现象：play-pulse 是 POST，全局 csrfProtect 会拦它；但 line 737 的 maybeEnforcePlayTimeLimit 把它放白名单。csrf 是另一回事，仍由 line 725 全局生效，所以 line 213 前端补了 csrf header。但如果 csrf token 未就绪（首次会话），后端会 403，前端 .catch(() => {}) 静默吞掉 + 永远不再更新 csrf token。结果：用户长会话后做任何 POST 都被 403。
- 建议：play-pulse 前端用 api() 而非裸 fetch，或者后端为 play-pulse 单独放开 csrf。
- 优先级：P0（隐蔽地把长会话用户卡死）

### Bug 6 [P1] world chat 消息 ID 用 Date.now() + nextWorldChatId++，重启后 ID 重置
- 文件：server/index.mjs line 1511
- 现象：`id: 'w-' + Date.now() + '-' + nextWorldChatId++`。nextWorldChatId 是进程内变量，server 重启后从 0 开始。加上 Date.now()，重启后秒级冲突概率极低但非零。前端 localStorage 缓存可能拿到一条 id 冲突的"旧"消息覆盖新消息。
- 建议：用 crypto.randomUUID() 或加进程启动 nonce。
- 优先级：P2（理论问题）

### Bug 7 [P0] /api/me/active-pet 缺 evolvedChallenge / bound 校验
- 文件：server/index.mjs line 842-857
- 现象：未做 user.bound 检查，未走 requireBound 中间件。未绑定用户也可以调用此接口切 active pet。
- 建议：加 requireBound 中间件（或在 mutateDb 内手动检查）。同时 instanceId 没限制长度，理论上可以传 1MB 的字符串浪费 CPU。
- 优先级：P1（NG v1.0 多角色场景下应该挡，但实际数据写入仍受 pokemon 数组校验保护）

### Bug 8 [P1] /api/battle/wild-challenge v2 分支吞掉 next 错误
- 文件：server/index.mjs line 1387 `} catch (err) { return next(err); }`
- 现象：v2 分支独立的 try/catch 内部已经在 mutateDb 失败时 throw，外层 catch 直接 return next(err)。但 outer try（line 1352-...）的 catch 在 line 1436 也是 next(err)。如果错误是 status: 400 的 user-facing 错（如"没有可参战的精灵"），全局 errorHandler 接到的是带 status 的，response 正常；但 audit 不会落盘也不会 log。建议在 v2 路径失败时也写一条 audit。
- 优先级：P2（监控盲点而非功能 bug）

### Bug 9 [P1] worldChatMessages 数组无上限，长跑导致内存增长
- 文件：server/index.mjs（沿用早期 ephemeral 实现）
- 现象：line 1534 `worldChatMessages.find(...)`；line 1538 注释"80 条 LRU"，但抽查未见 LRU 实际裁切逻辑，需进一步搜 pushWorldChatMessage。如未裁切，server 跑一天可能内存炸。
- 建议：确认 pushWorldChatMessage 内有 splice(0, length - 80) 保护；缺则补。
- 优先级：P1（v1.0 上线前必须确认）

### Bug 10 [P2] state.user?.pokemon 在 challengeWildEncounter 假定一定有 sprites
- 文件：public/app.js line 1313 `pet.sprites?.icon || /assets/pokemon/icons/${pet.pokemonId}.png`
- 现象：fallback 用模板字符串拼 pokemonId，没 encodeURIComponent，理论上 pokemonId 可能是字符串污染（NG 不会写但 admin 一键迁移脚本 user.pokemon→creatures 时可能写错）。
- 建议：encodeURIComponent(pet.pokemonId)。
- 优先级：P2

### Bug 11 [P1] sessionStorage 'weekendBannerShown' 永不清理
- 文件：public/app.js line 705-720
- 现象：sessionStorage 同 tab 持久。多账号切换登录后，B 用户拿 A 用户的 'weekendBannerShown' 状态，看不到周末 banner。
- 建议：key 加 user.id，或 logout 时 sessionStorage.removeItem('weekendBannerShown')。
- 优先级：P1（NG 反馈过类似 onboarding 跨账号问题）

### Bug 12 [P0] normalizeUser 在 u.pokemon 长度为 0 时不写 active，但 ownedPokemon 假设至少一只 active
- 文件：server/store/normalize.mjs line 138-139
- 现象：`if (u.pokemon.length && !u.pokemon.some(p => p.active)) u.pokemon[0].active = true;` — 空数组不进 if 分支没问题。但新手用户开球前 pokemon=[]，前端 ownedPokemon 返回 []，renderHome line 578 `partners.find(p => p.active) || partners[0]` 返回 undefined，line 604 `activePartner ? ... : '等待开启的伙伴'` 兜住了。这条没问题，但 renderTraining line 1762 `pets.find(p => p.active) || pets[0]` 没兜，line 1761 已经 early return，OK。综合看是 OK 的。撤回这条。
- 优先级：撤回（误报）

### 总览
- P0: 3 个（#2 v2/v1 wildCreature/wildEncounter 共存、#5 play-pulse CSRF 403 静默吞、#7 active-pet 未走 requireBound）
- P1: 6 个（#1 loading 双减、#3 mutateDb 锁性能、#4 user.pokemon null 检查、#8 v2 分支无 audit、#9 worldChatMessages 内存、#11 sessionStorage 跨账号）
- P2: 2 个（#6 ID 冲突、#10 encodeURIComponent）

### 不确定点
- Bug 5 需联调测：play-pulse 的 csrf header 是不是真的会因 token 未就绪而 403 — 也可能 init() 已经先取到 token。
- Bug 9 需搜 pushWorldChatMessage 确认 LRU 是否真存在（夜班时间紧，先标 P1 让韩明二审）。
- Bug 2 (v2/v1 session) 需要 e2e 实测确认能否复现（前端 toggle 切换后是否前端先 reset state）。
