# v1.7.0 说明（2026-05-29，已修正）

> ⚠️ 本文件早前版本记录了一批**已被回退**的改动（误把现有 120 只配成进化链 + 遭遇池改 evolution-based），那些内容**不准确，已删除**。以下是当前真实状态。

## 进化路线：未做（等 NG 设计进化形态精灵）

现有 120 只**全是未进化基础形态**（`creatures.json` v2.1，`evolution: null`）。进化后的形态 NG 仍在设计，将来作为**新增高 ID 精灵**加入，届时让基础形态指向它们——**不是**现有 120 只互相配对。今天的误配已全部回退。

遭遇逻辑保持原样且正常：随机 + 按副本(region)等级与稀有度门控（越高级越稀有、几率越低）。

## 本次真正落地：野外对战 / 抓捕规格对齐 NG（2026-05-29）

NG 规格："遇到进化过的宠物需要打赢才能抓捕；精灵球有抓捕成功率，越高级的球成功率越高；对战双方一共 6 回合；敌方被打死则不能抓捕；6 回合后血量剩余多的一方获胜；用户获胜则可以抓捕。"

经柯林审计后，`resolveWildBattle`（`server/game-logic.mjs`）改两处：

| 规格 | 改动 |
|---|---|
| 对战 6 回合 | 回合循环上限 `4 → 6`（line 527），与好友对战 `resolveUserBattle` 一致 |
| 6 回合后血量多者胜 | 删去 `petPower >= targetPower` 战力捷径，改**纯血量比例**：`won = playerHp>0 && !targetFainted && playerHpRatio >= wildHpRatio`（line 544 区域） |

前端 `public/app.js` 战报 turn 列表截断上限 `slice(0,6) → slice(0,12)`（6 回合 ×2 出招），避免战报显示不全。

已符合、未改动的规格：进化形态须打赢才抓（`attemptCatch` allowEvolved gate）、基础形态可直接抓、球分级成功率递增（poke<great<ultra<master）、敌方阵亡不可抓（双重 gate）、胜利才可抓（`canCatch=won` → `battleCaptureAllowed`）。

## 验证

- `won` 判定 5 用例全 PASS：我方血少判输 / 我方血多判赢 / 敌方阵亡不可抓 / 平局归我方 / 我方阵亡判输。
- game-logic.mjs Windows 权威读完整（line 3087 正常收尾）；sandbox `node --check` 的截断报错是 mount 滞后幻影。

## 待 NG 拍板（审计发现，尚未动）

1. **抓捕成功率两套公式并存**：主路径 `catchChance`（稀有度 baseCatch × 球倍率 × 残血加成）vs v2 `?v=2` 分支固定值（poke60/great80/ultra95/master100，不看稀有度/血量）。建议统一到主公式，待 NG 定。
2. **battle 模式"每日 3 次挑战锁"误伤**：进化形态没做出来前，battle 模式拿高稀有度基础形态顶替对手且消耗每日额度，3 次即锁。建议进化形态上线前不计数。
3. **`BATTLE_RARITIES` 临时池 vs 未来 evolution 池**：二选一，待进化形态做出来后定。

## 待清理（sandbox 权限删不掉，NG 在 Windows 手动 del）

`server\_gl_full_check.mjs`、`scripts\apply-evolution-chains.mjs`、`scripts\apply-evolution-chains.mjs.b64`、`scripts\_*.txt`、`scripts\_qa_evo_verify.mjs` —— 均为本会话验证残留，无 import、不影响运行。

## 版本

未 bump（进化主功能未做）：`package.json` 1.6.0 / `sw.js` pp-v1.6.0。对战规格修正属 v1.6.x hotfix 级。
