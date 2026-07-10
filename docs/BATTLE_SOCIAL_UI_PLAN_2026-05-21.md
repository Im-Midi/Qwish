# Battle, Social, and Apple-like UI Plan

> 面向编程与设计：本计划把用户最新需求拆成可验收切片。约束：本地优先、运行时禁止远程 API、不要引入重型框架、不要 git commit。

## 用户核心反馈

1. PK 后捕捉按钮点击没作用：先修复当前交互 bug，再深化战斗。
2. PK 要基于属性、技能、动画、扣血、奖惩，不同宝可梦有不同技能。
3. 用户之间可发起作战，输赢有奖惩。
4. 界面太多功能，需要折叠；整体 Apple-like，手机好点、字体清晰、少阴影/无阴影。
5. 社交：加好友、@、私信、好友宝可梦只读查看。
6. 世界频道每人每天 10 条，超额需要“小喇叭”；小喇叭较难获取。

---

## Phase 0 — 已立即修复的 PK 后捕捉问题

### 根因

- `PK 挑战后捕捉` 文案误导：这个按钮实际只发起 PK，不负责捕捉。
- PK 结果先写到 `#wildResult`，随后 `renderWild()` 重绘页面，消息被覆盖。
- 前端出战宠物固定使用第一只，不尊重 active 宝可梦。

### 已修复要求

- 按钮文案改为 `PK 挑战`。
- PK 胜利后显示 `PK 已胜利，请选择精灵球捕捉`。
- PK 胜利/失败消息在重绘后仍保留。
- 出战宠物 active 优先。
- 野外宝可梦 sprite 使用 `animatedBest/showdown` 优先。

验收：

```bash
node --check public/app.js
npm test
npm run check
```

---

## Phase 1 — 战斗系统 MVP：技能 + 属性 + 动画 + 奖惩

### 后端设计

新增纯函数优先放在 `server/game-logic.mjs`：

```js
battleTypeEffectiveness(moveType, defenderTypes)
buildPokemonMoveSet(pokemon, pet)
resolveTurnBasedBattle({ userPet, wildPokemon, seed })
calculateMoveDamage({ attackerStats, defenderStats, move, effectiveness, level })
applyBattleRewards({ user, pet, result })
```

### 技能模型

先本地内置轻量技能表，不联网：

```js
const moveCatalog = {
  tackle: { name:'tackle', label:'撞击', type:'normal', power:40, accuracy:1, animation:'impact' },
  quick_attack: { name:'quick_attack', label:'电光一闪', type:'normal', power:40, accuracy:1, priority:1, animation:'dash' },
  ember: { name:'ember', label:'火花', type:'fire', power:40, accuracy:1, animation:'fire' },
  water_gun: { name:'water_gun', label:'水枪', type:'water', power:40, accuracy:1, animation:'water' },
  vine_whip: { name:'vine_whip', label:'藤鞭', type:'grass', power:45, accuracy:1, animation:'slash' },
  thunder_shock: { name:'thunder_shock', label:'电击', type:'electric', power:40, accuracy:1, animation:'electric' }
}
```

按宝可梦类型分配：

- 所有宝可梦至少有 `tackle`。
- fire -> ember
- water -> water_gun
- grass -> vine_whip
- electric -> thunder_shock
- normal/flying -> quick_attack

### 属性克制

至少覆盖 MVP：

```text
fire > grass/bug/ice
water > fire/rock/ground
grass > water/rock/ground
electric > water/flying
ground > electric/fire/rock
rock > fire/flying/bug/ice
```

返回倍率：`0.5 / 1 / 2`。

### 战斗返回 DTO

```json
{
  "battle": {
    "won": true,
    "turns": [
      {
        "actor": "player",
        "move": {"label":"藤鞭","type":"grass","animation":"slash"},
        "damage": 24,
        "effectiveness": 2,
        "targetHp": 51,
        "log": "Turtwig 使用藤鞭，效果拔群！"
      }
    ],
    "player": {"hp":0,"maxHp":80},
    "wild": {"hp":0,"maxHp":90},
    "rewards": {"exp":25,"items":[]},
    "penalties": {"friendship":0}
  },
  "canCatch": true
}
```

### 奖惩机制

野外 PK：

- 胜利：当前宠物 +EXP、+friendship；已进化野怪获得当前 encounter 捕捉资格。
- 失败：当前宠物 friendship -1；可选消耗少量体力字段（后续）。
- 不扣宝可梦、不删除宠物。

用户对战：

- 胜利：+积分/徽章进度/少量道具概率。
- 失败：不惩罚学习资源，只降低少量 rank 或 friendship cooldown，避免儿童产品挫败。

---

## Phase 2 — 前端战斗动画

### 战斗视图状态

```js
state.battleReplay = { turns, currentTurn, playerHp, wildHp }
```

### 动画类

```css
.battle-arena
.battle-sprite.player.attacking
.battle-sprite.enemy.hit
.hp-bar .hp-fill
.move-fx.fire
.move-fx.water
.move-fx.electric
.move-fx.slash
.move-fx.impact
```

### 动画要求

- 每回合显示：技能名、属性、效果倍率、伤害。
- 技能动画：
  - fire：橙红粒子/火花
  - water：蓝色水线
  - electric：黄色闪电
  - grass/slash：绿色斩击
  - impact：轻微冲撞
- 扣血动画：HP bar 平滑下降，目标 sprite `hit` 抖动。
- `prefers-reduced-motion`：关闭复杂动画，只更新文本和 HP。

---

## Phase 3 — 用户间作战

新增数据：

```js
user.battleStats = { wins, losses, rating }
```

API：

```text
GET  /api/battle/opponents?scope=friends|school|world
POST /api/battle/users/:userId/challenge { petInstanceId }
```

规则：

- 好友/同校优先开放。
- 不能挑战 disabled 用户。
- 对方使用 active pet。
- 只返回安全 battle replay，不允许修改对方宝可梦。
- 奖惩写 audit。

---

## Phase 4 — UI 信息架构改造

### 全局原则

- 去掉明显阴影和 text-shadow。
- 中文正文 16px+，line-height 1.5+。
- 常规字重 400-650，避免满屏 800/900。
- 移动端按钮 48px+。
- 功能折叠：主操作常驻，低频功能进 `details` 或 More。

### 移动端主导航

保留 5 个：

```text
首页 / 学习 / 精灵 / 捕捉 / 更多
```

更多里放：

```text
背包 / 图鉴 / 错题本 / 每日任务 / 学习副本 / 聊天 / 后台
```

### 优先改造页面

1. 野外捕捉：分步流程，PK/球种折叠，战斗 arena 独立。
2. 聊天：频道、好友、私信用 segmented control。
3. 学习页：课程地图/成就/建议默认折叠。
4. 后台：移动端按模块 accordion。

---

## Phase 5 — 社交与聊天治理

### 数据

```js
db.friendships = []
db.privateMessages = []
db.nextFriendshipId = 1
db.nextPrivateMessageId = 1
```

### API

```text
GET    /api/users/search?q=&scope=all|school|friends
GET    /api/friends
POST   /api/friends/requests { targetUserId }
POST   /api/friends/requests/:id/accept
POST   /api/friends/requests/:id/reject
DELETE /api/friends/:userId
GET    /api/friends/:userId/pokemon
GET    /api/private/conversations
GET    /api/private/messages/:friendUserId
POST   /api/private/messages { toUserId, content }
```

好友宝可梦只读：

- 不返回 cries。
- 不显示播放声音。
- 不显示进化/喂食/互动按钮。

### @ 功能

- 后端解析 `@username`。
- 消息 DTO 返回 mentions。
- 前端高亮 mentions。
- 校园频道只允许 @ 同校。

### 世界频道每日限制

- 每人每天世界频道免费 10 条。
- 第 11 条需要 `small-horn`。
- 小喇叭消耗后发送成功。

API：

```text
GET /api/chat/quota
POST /api/chat/messages { channel, content, useSmallHorn }
```

### 小喇叭获取

本地道具：

```js
small-horn: {
  displayName: '小喇叭',
  category: 'chat',
  effect: '世界频道每日免费发言超过 10 条后，消耗 1 个继续发言。'
}
```

获取方式：

- D5/D6 学习副本满分，10% 掉落 1 个。
- 不放新手礼包。
- 不放普通每日稳定奖励。

---

## 测试清单

### 战斗

- 属性克制倍率。
- 不同类型宝可梦生成不同技能。
- 回合制 battle replay 稳定可复现。
- PK 胜利后捕捉按钮可用，消息不被重绘覆盖。
- PK 失败不解锁捕捉。
- 用户对战不允许修改对方宠物。

### UI

- 首页/野外/聊天移动端无横向滚动。
- 主要按钮 48px+。
- 无明显 box-shadow/text-shadow。
- 折叠区默认收起低频内容。

### 社交

- 好友申请、接受、拒绝、删除。
- 私信仅好友可发。
- @ 解析与高亮。
- 世界频道 10 条限制。
- 小喇叭获取与消耗。
- 好友宝可梦只读且无声音/互动。

---

## 执行建议

当前立即执行顺序：

1. Phase 0 bugfix 已做。
2. Phase 1：先写 pure tests，再实现技能/属性/回合制 replay。
3. Phase 2：接前端 battle arena 动画。
4. Phase 5：先做好友/私信数据与 API，再做聊天限额和小喇叭。
5. Phase 4：贯穿式 UI 减法，每做一页都跑浏览器 smoke。
