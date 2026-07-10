# ADR: 自制精灵 + 装备系统数据模型与接口契约

- **编号**：ADR-2026-05-23
- **状态**：Accepted
- **作者**：陆衡（Tech Lead）
- **对齐**：沈喆（数值）、叶澜（前端）、NG（产品）
- **日期**：2026-05-23

## 背景

NG 在 v2 路线图中明确两点诉求：(1) 出于版权风险考虑，全量替换 Pokemon IP 为自制精灵；(2) 引入装备系统作为 PK 与养成的核心循环。本 ADR 锁定数据模型、接口契约、版本拆分、迁移策略。

## 决策

### 1. 装备数据模型

```typescript
interface EquipmentItem {
  id: number;
  slot: 'helmet' | 'armor' | 'greaves' | 'boots' | 'gauntlets'
      | 'pauldrons' | 'necklace' | 'ring' | 'mask';
  rarity: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;
  name: string;
  baseStats: {
    hp?: number;
    attack?: number;
    defense?: number;
    speed?: number;
    specialAttack?: number;
    specialDefense?: number;
  };
  // 实际生效值 = baseStats * rarityMultiplier[rarity]
}

interface UserEquipment {
  itemId: number;
  rarity: number;
  attachedToCreatureId: number | null;  // null = 仓库
  slot: string;
  obtainedAt: string;
}

interface User {
  // 已有字段 ...
  equipment: UserEquipment[];
}
```

共 9 个装备槽：头盔、铠甲、护胫、靴子、护手、护肩、项链、戒指、面具。每个精灵同槽仅 1 件，替换时旧装备回仓库（`attachedToCreatureId = null`）。

### 2. 稀有度倍率（与沈喆对齐）

| 稀有度 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 |
|--------|---|---|---|---|---|---|---|---|---|----|----|
| 倍率   | ×1.0 | ×1.15 | ×1.3 | ×1.5 | ×1.8 | ×2.2 | ×2.7 | ×3.3 | ×4.0 | ×5.0 | ×7.0 |

倍率作用于 `baseStats` 全字段。11 级 ×7 是 PK 顶配，需配合产出曲线严格控量（见风险 §2）。

### 3. API 契约

```
POST /api/equipment/equip
body: { equipmentId, creatureId, slot }
- 验证用户拥有该装备（user.equipment 包含 equipmentId）
- 验证 EquipmentItem.slot === body.slot
- 替换该精灵该槽位已装备（旧装备 attachedToCreatureId = null）
- 200 { equipment: UserEquipment[] }

POST /api/equipment/unequip
body: { creatureId, slot }
- 移除该精灵该槽位装备（attachedToCreatureId = null）
- 200 { equipment: UserEquipment[] }

GET /api/shop                          -- v1 占位
- 503 { error: '商城即将上线' }

POST /api/shop/buy                     -- v2
body: { itemId, quantity, currency: 'coins' | 'gems' }
- v1.0 / v1.5 不实现，v2.0 上线
```

### 4. 稀有度 CSS 与 i18n

叶澜已在 `client/styles/rarity.css` 加 `.rarity-1` ~ `.rarity-11` 类，UI 上稀有度文字带颜色（白 → 绿 → 蓝 → 紫 → 橙 → 红 → 渐变）。i18n key：`rarity.1` ~ `rarity.11`，中英双语。

### 5. v2 IP 替换策略

NG 担心 Pokemon 版权，v2 全量替换为自制精灵。

- **后端数据**：`server/data/pokemon.json` 保留（v1 兼容）；新增 `server/data/creatures.json`（首发 10 只 + 后续追加）。
- **API path**：`/api/pokemon/*`（v1）→ `/api/creatures/*`（v2），v2.0 上线后 v1 path 返 410 Gone。
- **DB schema**：`user.pokemon[]` → `user.creatures[]`，由迁移脚本一次性切换。
- **资源**：`public/assets/pokemon/N.gif` 替换为 `public/assets/creatures/N.svg`，SVG 体积更小、可缩放。

### 6. 装备 + 精灵交互

- 精灵详情页 UI 加 9 个装备槽（圆形头像 + 稀有度边框色），点击打开仓库面板。
- 战斗结算时：`effectiveStats = creature.baseStats + sum(equipment.effectiveStats)`；`equipment.effectiveStats = baseStats * rarityMultiplier[rarity]`。
- 装备特殊效果（暴击、闪避、反伤等）放到 v2.5+，本 ADR 不锁定，避免阻塞 v2.0 主线。

### 7. 版本拆分

| 版本 | 范围 |
|------|------|
| **v1.0** | 装备数据模型 stub（schema 落库但不暴露），UI 不显示装备槽，`/api/equipment/*` 返 503；`/api/shop` 返 503。 |
| **v1.5** | 10 只新精灵作为新内容**并行**展示（不替换 Pokemon，用户可同时拥有两套），验证美术与玩家接受度。 |
| **v2.0** | 装备系统正式开放（equip / unequip / shop 全部上线）；Pokemon 全量替换为 creatures（迁移脚本执行）；i18n、CSS、SVG 资产到位。 |

## 风险

1. **数据迁移**：现有用户 `user.pokemon[]` 如何映射到 `user.creatures[]`？v1.5 期间 10 只 creature 并行存在，v2.0 上线时执行迁移脚本（按等级 / 种族对照表一对一替换，缺失映射回退到通用 creature_001）。脚本需 dry-run + 备份 + 灰度。
2. **经济崩盘**：稀有度 11 ×7 倍 power 若产出过宽会破坏 PK 平衡。沈喆需出爆率曲线（建议 11 级爆率 < 0.1%，且 PK 段位赛限制最高 9 级）。
3. **资源体积**：9 槽 × 11 级 = 99 个装备 SVG，加上 10 只 creature × 多形态，初版资产清单需美术评估工时。SVG 体积可控（单文件 < 10KB），但需建立命名规范 `equipment/{slot}_{rarity}.svg`、`creatures/{id}_{form}.svg`。

## 后续

- 沈喆出爆率与经济模型文档（截止 v1.5 启动前）。
- 叶澜实现装备槽 UI 组件（v1.0 隐藏、v2.0 启用）。
- 后端在 v1.0 完成 schema 落库 + 迁移脚本骨架。
