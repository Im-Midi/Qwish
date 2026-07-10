# ADR: v2 IP 替换 + v1.1 留存机制实施契约

- **编号**: ADR-2026-05-23
- **状态**: Accepted
- **作者**: 陆衡 (Tech Lead)
- **日期**: 2026-05-23
- **关联**: RETENTION_v1.md (沈喆), creatures.json v2.1 (100 自创精灵)

## Context

宠物乐园 v1.0 已就绪：双模式 + 教师/家长 dashboard + admin 后台。当前数据库 `server/data/db.json` 仍承载 Pokemon Gen-1 数据，存在两大 IP 与留存压力：

1. **IP 合规**：必须用 100 张自创精灵 PNG（`public/assets/creatures/1.png ~ 100.png`）+ `server/data/creatures.json`（11 type 含 dragon）替换旧 Pokemon。
2. **留存断层**：用户首日新鲜感后回访曲线陡降，需要连胜阶梯 / 7 天签到 / 周末双倍三件套补足。

直接全量替换风险过高（已有用户 `user.pokemon[]` 旧实例数据、战斗/PK/教学逻辑全链路耦合 pokemonId）。需要一个低风险渐进方案。

## Decision

### A. v2 IP 替换：双轨制 + v1.5 试点 + v2.0 全量

**不采用**直接替换（高风险，全链路改动一次性发布易出 P0）。
**不采用**完全冻结旧数据（用户体验断裂）。
**采用**双轨并行 + 灰度迁移：

#### v1.5（两周内）
- 新 wild encounter 默认从 `creatures` 池（100 自创精灵）抽取。
- 新 catch 写入 `user.creatures[]`；旧 `user.pokemon[]` 实例**完整保留**，UI 标记为"传统精灵"。
- 战斗 / PK 系统支持跨类型对战（pokemon vs creature），统一 stats 公式确保平衡。
- 仓库 UI 分两个 Tab：「经典图鉴」(pokemon) + 「新版图鉴」(creatures)。

#### v2.0（一个月+）
- Admin 一键迁移工具：`user.pokemon` → `user.creatures`（按 type/rarity 映射表）。
- 旧 Pokemon 数据归档至 `db.archive.json`，保留可回滚。
- `/api/pokemon/*` 路由标记 Deprecated → 下个版本移除。
- 装备系统（`user.equipment`）正式上线 + 真支付通道开启。

#### 数据模型对照

```typescript
// 旧（保留兼容，v1.5 期间共存）
interface PetInstance {
  instanceId: string;
  pokemonId: number;
  level: number; exp: number;
  nickname: string;
  active: boolean;
}

// 新（v1.5 起新捕获走这里）
interface CreatureInstance {
  instanceId: string;
  creatureId: number;       // 对应 creatures.json id (1-100)
  level: number; exp: number;
  nickname: string;
  active: boolean;
  equipment: UserEquipment[]; // v2 装备槽
}
```

#### API 切换清单（v1.5）

| 路由 | 变更 |
|---|---|
| `POST /api/wild/encounter` | 新增 query param `type=creatures\|pokemon`（默认 `creatures`） |
| `POST /api/wild/catch` | 根据 encounter 来源决定写入 `user.creatures` 或 `user.pokemon` |
| `POST /api/lesson/start` | 允许 pet 是 creature 或 pokemon，统一抽象 |
| `POST /api/battle/*` | 按字段类型分发 stats 来源（creatures.json vs pokemon.json） |

### B. v1.1 留存机制实施契约

#### 1. 连胜阶梯
- **Schema**: `user.learning.streak`（已有）+ 新增 `user.learning.streakRewards: { 3: false, 7: false, 14: false, 30: false }`（是否已领）
- **API**: `POST /api/streak/claim/:tier` → 校验 `streak >= tier` 且未领，发奖后置 `true`
- **奖励**: 3 = 1 普通球 + 50 经验糖；7 = 3 超级球 + 100 经验；14 = 1 高级球；30 = 1 大师球 + 大量经验
- **UI**: 首页 streak 进度条 + 高亮可领奖按钮

#### 2. 7 天签到
- **Schema**: `user.signin: { lastDay: 'YYYY-MM-DD'\|null, streak: number, totalSignIns: number, claimed: [false x7] }`
- **API**: `POST /api/signin/today` → 校验今日未签 + 发奖 + 更新 lastDay
- **奖励**: Day 1-5 = 普通球；Day 6 = 超级球；Day 7 = 高级球 + bonus
- **断签**: `lastDay !== yesterday` → `streak` 重置为 1，**保留** `totalSignIns`（lifetime 不清零）
- **UI**: 首页签到卡 + 7 格日历可视化

#### 3. 周末双倍
- **判定**: `new Date(gameDayKey()).getDay() === 0 || === 6`
- **逻辑**: `applyAnswerRewards`（`server/lib/game-logic.mjs`）奖励 × 2
- **适用**: 答题经验 ×2、战斗奖励 ×2；**捕捉成功率不动**（防止破坏养成节奏）
- **UI**: 周末首次进入应用全屏 banner 5 秒

### C. normalize.mjs 兜底字段

```js
u.learning.streakRewards ||= { 3: false, 7: false, 14: false, 30: false };
u.signin ||= { lastDay: null, streak: 0, totalSignIns: 0, claimed: Array(7).fill(false) };
u.creatures ||= [];
u.equipment ||= [];
```

## Consequences

### 正面
- 渐进迁移：v1.5 双轨规避大版本风险，用户旧数据零损失。
- 留存 3 件套覆盖日/周/月维度，互不冲突。
- 留存机制遵循"克制"原则——断签不惩罚 lifetime、连胜断了不扣已得奖励。

### 风险

1. **v1.5 双轨复杂度**：用户同时拥有两套精灵，UI/UX 必须强引导，Tab 切换要丝滑。
2. **战斗平衡**：creature 与 pokemon 的 stats 公式必须**强制对齐**，否则 PK 不公平 → 在 v1.5 启动前先冻结一份统一公式。
3. **数据迁移 ETL**：v2.0 切换脚本要在 v1.5 阶段就编写并 dry-run，避免临阵慌乱。
4. **留存机制成瘾风险**：连胜断了**不弹"今日已断"红字**、签到漏一天**不显示惩罚**——保留正反馈而非负反馈。

### 上线节奏

| 版本 | 时间 | 内容 |
|---|---|---|
| **v1.0** | 已就绪 | 双模式 + 教师/家长 dashboard + admin 后台 |
| **v1.1** | 一周内 | 留存三件套：连胜阶梯 + 7 天签到 + 周末双倍 |
| **v1.5** | 两周内 | v2 IP 切换试点（新 wild 抽 creatures + 双轨并行 + 跨类型战斗） |
| **v2.0** | 一个月+ | 全量 IP 替换 + 装备系统正式上 + 真支付 + 旧数据归档 |

## References
- `D:\pet-paradise\pet-paradise\RETENTION_v1.md`（沈喆 MUST 设计）
- `D:\pet-paradise\pet-paradise\server\data\creatures.json`（v2.1, 100 精灵）
- `D:\pet-paradise\pet-paradise\public\assets\creatures\1.png ~ 100.png`
- `D:\pet-paradise\pet-paradise\server\lib\normalize.mjs`
- `D:\pet-paradise\pet-paradise\server\lib\game-logic.mjs`
