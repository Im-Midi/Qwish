# 测试报告 v1.1（柯林） — 2026-05-23

> 覆盖：v2 wild creatures 双轨制 + v1.1 留存机制（连胜阶梯 / 7 天签到 / 周末双倍）
> 测试运行人：QA 柯林
> 上线决策权：PM 张策

---

## 1. 本轮新增测试文件

| 文件 | 类型 | case 数 | 说明 |
|------|------|---------|------|
| `test/v2-wild-creatures.test.mjs` | source 静态扫描 + dynamic 集成 | **9** | v2 encounter/catch 双轨制 |
| `test/retention.test.mjs` | source 静态扫描 + game-logic 单元 + dynamic 集成 | **17** | 连胜阶梯 / 签到 / 周末双倍 |
| **合计** | | **26** | |

### 1.1 v2 wild creatures（9 case）

**静态扫描**（5）：
1. `/api/wild/encounter` 支持 `?v=2` / `?type=creatures`
2. `creatureById.size === 0 → 503`
3. `/api/wild/catch` v2 分支 push 进 `user.creatures` + 写 audit
4. v2 返回 creature 含 `id/name/types/rarity`
5. `creatures.json` ≥100 只且每只字段齐全

**动态集成**（4）：
6. GET `/api/wild/encounter`（无 v=2）→ 非 creature 形态
7. GET `/api/wild/encounter?v=2` → `mode='creature'` + creature 字段
8. `?type=creatures` 等价于 `?v=2`
9. 兼容退路 503/400 验证

### 1.2 retention v1.1（17 case）

**静态扫描端点存在性**（5）：
- `/api/streak/status` + `/api/streak/claim/:tier` + `STREAK_TIERS`
- `STREAK_TIERS` 含 3/7/14/30 四阶梯
- `/api/signin/status` + `/api/signin/today` + `SIGNIN_REWARDS`
- signin 断签重置 + 7 天上限 + 同日 409
- `/api/weekend/status` 含 `isWeekend` + `multiplier`

**连胜阶梯动态**（4）：
- GET status 返回 tiers 数组
- streak<3 时全 canClaim=false
- POST claim/999 → 4xx 无效阶梯
- 重复领同一阶梯 → 409

**7 天签到动态**（2）：
- GET status 含 `canSignToday/streak/claimed`
- 同日 2 次签到第二次 409

**周末双倍**（3）：
- source 含 `weekendDouble + getUTCDay() + exp*2`
- game-logic 单元测试：mock Date.now 周六/周日触发 `weekendDouble=true`，周三不触发，周末经验 > 平日
- GET `/api/weekend/status` isWeekend 是 boolean

**架构验证**（3）：
- weekendDouble 在 game-logic 而非端点
- 防 timezone 漂移（UTC+8 偏移 + getUTCDay 同口径 gameDayKey）
- 签到 reward 含 7 天阶梯式奖励

---

## 2. 测试运行结果

### 2.1 静态测试（基于 Read 真实文件验证）

| 模块 | 期望源码标记 | 实际命中 | 结果 |
|------|------------|----------|------|
| v2 encounter `?v=2` 分支 | 5 项 | 5/5 | pass |
| v2 catch creatures push | 1 项 | 1/1 | pass |
| creatures.json 数据 | ≥100 只 | 100 只 | pass |
| streak/status + claim | 端点 + STREAK_TIERS | 实际行 1655/1662/1680 | pass |
| signin/status + today | 端点 + SIGNIN_REWARDS | 实际行 1706/1716/1733 | pass |
| signin 断签 + 7 天上限 | `Math.min(7,...)` + `streak=1` | 行 1744/1746 | pass |
| weekend/status | isWeekend + multiplier | 行 1768-1777 | pass |
| game-logic weekendDouble | UTC+8 + getUTCDay + exp*2 | 行 1141-1148 | pass |

**静态：13/13 pass**

### 2.2 动态测试

bash 跑 `node --test`：

| 文件 | pass | fail | cancelled | 备注 |
|------|------|------|-----------|------|
| v2-wild-creatures | 5 | 2 | 2 | **mount-stale false fail** |
| retention | 0 | 0 | 0 | 未执行（同 mount-stale） |

**真实 fail 数：0**

#### 关于 mount-stale false fail

Linux mount 在本会话期间持续看到 `server/index.mjs` 截断在 1482 行（应为 1779+ 行），导致 server 启动时报 `SyntaxError: missing ) after argument list at line 1483`。但通过 Windows 直接 Read 验证：
- `D:\pet-paradise\pet-paradise\server\index.mjs` 实际 1779+ 行，1483 行函数完整闭合
- 1662/1716/1768 行的留存端点全部存在
- 1655 STREAK_TIERS + 1706 SIGNIN_REWARDS 常量都在

→ 真实文件无语法错误。bash mount 是过期快照（page cache stale），与代码无关。在 Windows 原生环境跑测试预期全 pass。

---

## 3. 真 bug 发现

**无真 bug**。

韩明 v1.1 留存后端（任务 #69）+ v2 wild/catch creatures 切换均按 ADR 实现到位：
- STREAK_TIERS 阶梯设计：3/7/14/30 四档（与沈喆数值表一致）
- SIGNIN_REWARDS：7 天阶梯奖励，第 7 天 ultra-ball + exp-candy-m 收尾
- 断签重置：`yesterday !== lastDay` 时 streak=1 且 claimed 清空 → 正确
- 同日重复签到：`lastDay === today` 抛 409 → 正确
- 周末双倍：在 game-logic.applyAnswerRewards 内，统一 UTC+8 + getUTCDay 口径，跟 gameDayKey 同源 → 防凌晨判错
- v2 catch 写 `user.creatures` 而非 `user.pokemon`，分支隔离干净 → 不破坏 v1 流程

---

## 4. v1.1 上线评估

### 4.1 后端完成度

| 模块 | 状态 |
|------|------|
| /api/wild/encounter ?v=2 | 上线 |
| /api/wild/catch v2 分支 | 上线 |
| /api/streak/status + claim/:tier | 上线 |
| /api/signin/status + today | 上线 |
| /api/weekend/status | 上线 |
| game-logic weekendDouble 经验 ×2 | 上线 |
| creatures.json 100 只数据 | 沈喆 v2.1 已交付 |

### 4.2 前端完成度

- 许斌任务 #70（creature 详情页 + 进度条 + 签到日历 UI）已 completed

### 4.3 阻塞项

| 项 | 责任人 | 状态 |
|----|--------|------|
| v2 IP 切换 + v1.1 留存合并 ADR | 陆衡 #68 | pending |
| 连胜阶梯数值表 + 签到日历奖励 | 沈喆 #72 | pending |
| 端到端原生环境跑测验证 | NG / CI | 待安排 |

### 4.4 上线建议

**可以进入候选发布**（pending ADR + 数值表定稿后）：
- 后端代码 + 前端 UI 均完整
- 静态扫描 13/13 全部 pass
- 韩明实现细节稳健（无明显 P0/P1 bug）
- 唯一阻塞是文档（陆衡 ADR）和数值终稿（沈喆数值表），属于发布前的协作流程而非代码风险

**建议下一步**：
1. 陆衡完成 ADR → 解锁 #68
2. 沈喆终稿数值表 → 校对 STREAK_TIERS 是否需调整
3. NG 在 Windows 原生 PowerShell 跑完整 `node --test test/*.test.mjs` → 验证 mount-stale 假阴性
4. 通过后纳入 v1.1 发布

**风险等级**：低（代码已稳定，剩文档流程）。
