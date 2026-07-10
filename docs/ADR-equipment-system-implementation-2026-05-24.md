# ADR — 装备系统真实落码（v1.3.0 实装）

- 日期：2026-05-24
- 作者：柯林（QA/后端）
- 状态：Accepted
- 前置 ADR：`docs/ADR-equipment-system-2026-05-23.md`（设计契约）

---

## 1. 背景与目标

v1.0 阶段 `/api/equipment*` 全部是 503 stub（`server/index.mjs:2580-2589`）。
v1.3.0 装备系统正式启用，三个改动点：

1. 后端：新增 `server/routes/equipment.mjs`（陆衡），实现 4 个 endpoint
2. 数据：`server/game-logic.mjs` 暴露 9 槽位常量 `EQUIPMENT_SLOTS`、`effectiveStats(pet, user)` 计算穿戴加成
3. admin：管理员可在 admin 后台为「用户精灵」或「世界精灵模板」编辑装备槽

本 ADR 记录**真实落码范围**与算法约定，是 v1.0 设计 ADR 的实施篇。

---

## 2. 9 槽位单一来源

```js
export const EQUIPMENT_SLOTS = Object.freeze([
  'helmet',     // 头盔
  'mask',       // 面具
  'necklace',   // 项链
  'armor',      // 铠甲
  'ring',       // 戒指
  'gloves',     // 护手
  'pauldrons',  // 护肩
  'greaves',    // 护胫
  'boots',      // 靴子
]);
```

约束：
- 任何对槽位的判断必须 `import { EQUIPMENT_SLOTS }`，禁止字面量数组
- 槽位顺序对应 UI 3×3 grid（叶澜的 `equipmentSlotsHtml()`）
- 不允许扩到 10 槽，若 v2 要加新槽位需走 ADR 升级

---

## 3. 数据模型

### 3.1 用户级仓库

```ts
db.users[].equipmentInventory: Array<{
  id: string,              // 'eq-xxx'，唯一实例 ID
  templateId?: string,     // 指向 db.equipmentItems[]（可空，admin 直接发放可不绑模板）
  name: string,            // '铁盔'
  slot: EquipmentSlot,
  rarity: 'common'|'uncommon'|'rare'|'epic'|'legendary',
  baseStats: { hp, atk, def, spAtk, spDef, spd },  // 默认值 0
  attachedToPetId: string | null,  // null = 在仓库；非空 = 穿在某精灵
  acquiredAt: ISO8601,
}>
```

### 3.2 精灵级槽位映射

```ts
db.users[].pokemon[].equipment: {
  helmet:    string | null,  // equipmentInventory[].id
  armor:     string | null,
  ...（9 字段全有，默认 null）
}
```

### 3.3 不变式（陆衡 + 柯林约定）

- `attachedToPetId !== null` ↔ 存在某 pet.equipment[slot] === item.id
- 单装备只能穿在一只精灵的一个槽位（穿戴时自动从原位置撤下）
- `normalizePet()` 启动时兜底 9 字段对象，防止 admin 旧数据漏写

---

## 4. effectiveStats 算法

```js
export function effectiveStats(pet, user) {
  const base = pet.baseStats || {};
  const inv = (user && user.equipmentInventory) || [];
  const byId = new Map(inv.map(i => [i.id, i]));
  const out = { ...base };
  for (const slot of EQUIPMENT_SLOTS) {
    const id = pet.equipment && pet.equipment[slot];
    const it = id ? byId.get(id) : null;
    if (!it || !it.baseStats) continue;
    for (const k of Object.keys(it.baseStats)) {
      out[k] = (out[k] || 0) + Number(it.baseStats[k] || 0);
    }
  }
  return out;
}
```

调用点：
- 战斗 `applyAnswerRewards` → 用 effectiveStats 替代 pet.baseStats
- 前端「精灵详情」面板 → 显示穿戴后的最终面板
- 副本掉落难度计算 → 取最大值

边界：
- 空装备数组 → 返回 base 原样
- 装备实例 id 失效（已删）→ 静默跳过（不抛错），下一次 `loadDb` 修正
- `baseStats` 中负数允许（诅咒装备 v1.4 预留）

---

## 5. 4 个后端 endpoint

| Method | Path | 说明 |
|---|---|---|
| GET | `/api/equipment/list` | 当前用户全部装备 + 9 槽位白名单 |
| GET | `/api/equipment/pet/:petId` | 某精灵当前 9 槽位详情 |
| POST | `/api/equipment/equip` | body `{ petId, equipmentId, slot }`，旧装备自动回仓库 |
| POST | `/api/equipment/unequip` | body `{ petId, slot }`，脱下到仓库 |

防御：
- 槽位非白名单 → 400 + validSlots 提示
- `pet.userId !== req.session.userId` → 404 不存在或不属于当前用户（不区分以防探嗅）
- 同 itemId 重复 equip 同槽位 → 幂等（再次成功）

---

## 6. admin 编辑入口（韩明 + 许斌）

两条独立路径：

### 6.1 用户精灵装备

- 后台「用户管理 → 详情 → 精灵列表 → 装备」
- 调用 `PATCH /api/admin/users/:userId/pokemon/:petInstanceId/equipment`
- body：`{ slot, equipmentId | null }`（null 表示脱下）
- 写入 inventory 若 admin 「发放」: `POST /api/admin/users/:userId/equipment` body `{ slot, name, rarity, baseStats }`

### 6.2 世界精灵模板装备（图鉴）

- 「图鉴管理 → 精灵详情 → 默认装备组」
- 用于野生捕获/掉落时，新精灵自带的初始装备模板
- 不影响已有玩家库存

---

## 7. 与战斗适配层的耦合

v1.5 战斗适配层（已落码）：
- 入口处 `normalizePet(pet, user)` 调用 `effectiveStats`
- 装备脱下/穿戴后**不**需要重启战斗，下一回合自动取最新值

---

## 8. v1.4 留事项

1. 装备模板内容填充（目前 templateId 大多为 null，需运营批 100+ 模板）
2. 强化/重铸（rarity 升阶、词条洗练）
3. 套装效果（如「铁盔 + 铁甲」额外 +10 def）
4. 装备分解 → 材料系统
5. 交易/赠送（v2.0，需配合反作弊）
