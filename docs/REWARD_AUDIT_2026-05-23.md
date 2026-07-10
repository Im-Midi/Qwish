# Reward 路径终审 — 2026-05-23

审稿：沈喆（Game Designer）
背景：韩明刚用策略 B（服务端 correct/total 上界校验）修了 coop 副本防作弊。本次终审检查 v1 里**所有其他 reward 路径**，确认没有遗漏的"前端报数 → 服务端发奖"漏洞。

---

## 逐路径结论

### 1. `POST /api/lesson/answer` — server/index.mjs:1379
- **关键字段**：`correct = answer === String(q.answer)`（line 1381），`q` 来自 `req.session.lesson.questions[lesson.index]`（line 1380），由 `/api/lesson/start` 时服务端生成并存 session（line 1374）。
- **reward 计算**：`applyAnswerRewards(...)` 在 server 内（line 1388） → `game-logic.mjs:1126`。
- **判定**：✅ 安全。客户端只能 POST `answer`，对错由服务端比对 session 中题目算。

### 2. `POST /api/lesson/answer`（done=true 时的 completion reward）— server/index.mjs:1394
- **关键字段**：`lesson.correct`（server 累加）, `lesson.questions.length`（server 决定）。
- **判定**：✅ 安全。`applyDungeonCompletionReward(user, lesson.dungeon, lesson.correct, lesson.questions.length, ...)` 全部用 session 内累计的服务端状态。

### 3. `POST /api/wild/catch` — server/index.mjs:923
- **关键字段**：`caught.success`、`caught.chance` 由 `attemptCatch({user, pokemon: target, ball, seed: '${encounter.encounterId}:${req.sessionID}', ...})` 服务端骰子算（line 939）。encounter / pokemonId / battleCaptureAllowed 全部读自 `req.session.wildEncounter`。
- **判定**：✅ 安全。客户端只传 `encounterId` + `ball`，能不能抓、抓到没抓到全部 server 算。

### 4. `POST /api/battle/wild-challenge` — server/index.mjs:951
- **关键字段**：`battle.won`、`battle.canCatch` 由 `resolveWildBattle({user, pet, petPokemon, targetPokemon, seed: ...})` 服务端算（line 966）。
- **判定**：✅ 安全。客户端只传 `encounterId` + `petInstanceId`，战斗结果纯 server replay。

### 5. `POST /api/battle/wild-retry` — server/index.mjs:989
- **关键字段**：仅扣 retry 次数，无 reward 字段。`used >= 3` 服务端 enforce（line 997）。
- **判定**：✅ 安全。

### 6. `POST /api/battle/friend` — server/index.mjs:816
- **关键字段**：`battle.winner` 由 `resolveUserBattle({challenger, opponent, ...})` 服务端算（line 831）。reward 由 `applyFriendBattleReward(...)` 服务端算（line 833，定义在 index.mjs:330）。
- **判定**：✅ 安全。客户端只传 `targetUserId` + `petInstanceId`，战斗 + 奖励 + cooldown + 好友关系校验全 server。

### 7. `POST /api/daily/claim` — server/index.mjs:1349
- **关键字段**：`claimDailyReward(user, gameDayKey())`（game-logic.mjs:1207）。日期 key 由 server 决定，奖励内容 server 算。
- **判定**：✅ 安全。客户端无任何输入参与计算。

### 8. `POST /api/evolve` — server/index.mjs:1404
- **不是 reward，是消耗**。`canPokemonEvolve(...)` 服务端校验条件；`evo.requirement.item` 在 server bag 里扣（line 1408）。
- **判定**：✅ 安全。客户端只传 `instanceId`，进化目标与道具消耗 server 决定。

### 9. `POST /api/wrongbook/retry` — server/index.mjs:1164
- **关键字段**：仅创建一个新的 lesson session（不发奖）；后续答题走 `/api/lesson/answer` 路径，复用其安全实现。
- **判定**：✅ 安全。

### 10. `POST /api/bag/use` — server/index.mjs:1321
- **关键字段**：`meta.exp`（server 道具表读）、`levelsGained` 服务端循环算（line 1338）。客户端只传 `itemName` + `instanceId`。
- **判定**：✅ 安全。

### 11. `POST /api/learning/path/:nodeId/challenge/answer` — server/index.mjs:669
- **关键字段**：`correct = answer === String(q.answer)`，q 来自 `req.session.pathChallenge.questions[index]`。`challenge.correct >= challenge.passCorrect` 决定是否通关（line 706）。
- **判定**：✅ 安全。模式与 `/api/lesson/answer` 完全一致，server 持有题目 + 累计正确数。

### 12. `POST /api/coop/dungeons/sessions/:id/results` — server/index.mjs:1266
- **关键字段**：`rawCorrect` / `rawTotal` 客户端报，但 server 用策略 B（line 1287–1291）：cap 在 `dungeonLessonConfig(session.dungeonId).count`，强制 `0 ≤ correct ≤ total ≤ maxTotal`。
- **判定**：⚠️ **已用策略 B 兜底**。可防"POST {correct:999,total:999}"，但不能防"POST {correct:5,total:5}"（用户实际没答对 5 道）。已在代码注释里标注为已知限制（line 1276–1282）。**v1.1 应升级到策略 A**（per-participant server-side lesson state）。

### 13. `POST /api/open-ball` — server/index.mjs:1354
- **关键字段**：`openedStarterBall` flag server enforce 一次性。pokemon 由 `randomPick(pokemon)` server 算。
- **判定**：✅ 安全。

---

## 总评

**v1 防作弊安全级别：A−（接近 A，但 coop 仅策略 B 兜底）**

- **没有发现新的 P0 防作弊缺口**。所有 reward 路径（answer / catch / battle / daily / evolve / bag / path / friend-PK）都是 server-authoritative。
- **唯一已知减分项**：`/api/coop/.../results` 仍接受客户端报数（已用 cap 兜底，不会无限发奖，但仍可在合法范围内虚报）。已记入 v1.1 backlog。
- **建议 v1.1**：把 coop 改成与 `/api/lesson/answer` 一样的"per-question session state + server 累加 correct"模式，升级到 A 级。

## 与三天前 AUDIT_BACKEND_2026-05-23 的对照

- `AUDIT_BACKEND_2026-05-23.md:139` 提出的 P0-3 coop 防作弊缺口 → 韩明已用策略 B 兜底，本次终审确认 cap 生效（line 1287–1291）。
- `AUDIT_BACKEND_2026-05-23.md:64` 提到的 `/api/wild/encounter` 无限流问题 → 不属于 reward 路径，是图鉴刷取问题，留 v1.1。
