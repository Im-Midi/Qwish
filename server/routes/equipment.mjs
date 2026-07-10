// server/routes/equipment.mjs
// 装备系统真实启用（v1.3.0，陆衡）
// v1.0 是 /api/equipment* → 503 stub（index.mjs:2580-2589），本模块实装。
// 设计契约见 docs/ADR-equipment-system-2026-05-23.md §1-3。
//
// ===== 数据模型约定 =====
// db.users[].equipmentInventory[]: 用户所有装备实例（仓库 + 已穿出）
//   {
//     id: 'eq-xxx',                  // 装备实例 ID（唯一）
//     templateId: 'helmet-iron-t1',  // 装备模板 ID（指向 db.equipmentItems[]，可空）
//     name: '铁盔',
//     slot: 'helmet',                // 9 槽位之一
//     rarity: 'common',              // 凡品 common / 良品 uncommon / 精品 rare / 极品 epic / 紫品 legendary
//     baseStats: { hp:5, atk:0, def:3, spAtk:0, spDef:2, spd:0 },
//     attachedToPetId: null,         // null=仓库；'<instanceId>'=穿在某宠物
//     acquiredAt: '2026-05-24T...'
//   }
// 来源：副本掉落 / 商城购买 / 任务奖励 / admin 发放
//
// db.users[].pokemon[].equipment: 每只精灵的 9 槽位映射（id 或 null）
//   { helmet, armor, greaves, boots, gloves, pauldrons, necklace, ring, mask }
//
// 9 槽位单一来源：EQUIPMENT_SLOTS 在 server/game-logic.mjs 导出。
// v1.4.4 陆衡 + 韩明（NG P0）：加 getEffectiveStatsWithBreakdown 返回六维加成 breakdown
import { EQUIPMENT_SLOTS, getEffectiveStatsWithBreakdown } from '../game-logic.mjs';

function emptySlots() {
  const o = {};
  for (const s of EQUIPMENT_SLOTS) o[s] = null;
  return o;
}

function ensurePetEquipment(pet) {
  // 容错：normalize 已保证 9 字段对象，运行时再兜底一次（防止 admin / 旧数据漏写）
  if (!pet.equipment || typeof pet.equipment !== 'object' || Array.isArray(pet.equipment)) {
    pet.equipment = emptySlots();
    return pet.equipment;
  }
  for (const s of EQUIPMENT_SLOTS) {
    if (!(s in pet.equipment)) pet.equipment[s] = null;
  }
  return pet.equipment;
}

function ensureInventory(user) {
  if (!Array.isArray(user.equipmentInventory)) user.equipmentInventory = [];
  return user.equipmentInventory;
}

// v1.4.11 韩明（NG P0 装备库 vs 装备栏不同步 真根因）：
// 装备库 modal isOnMe = inv.attachedToPetId === petId 永真，但装备栏 9 槽只渲染 pet.equipment[slot] 真值
// → 用户看到："装备库 3 件全显卸下 红按钮 / 装备栏只 1 件 filled"。
//
// 真实数据状态（截图复盘）：
//   pet.equipment = { helmet: 'eq-id-A' }              ← 真单一来源（装备栏走这个）
//   inv 中 eq-id-A:  attachedToPetId = petId           ← 一致（头盔，正常）
//   inv 中 eq-id-B:  attachedToPetId = petId / slot=armor   ← 脏！pet.equipment.armor 是 null
//   inv 中 eq-id-C:  attachedToPetId = petId / slot=greaves ← 脏！pet.equipment.greaves 是 null
//
// 脏数据成因（历史多次复发）：旧版 unequip / 跨宠物切换 / admin 发装备 / 副本掉落 / 老数据迁移
// 任一路径漏清 attachedToPetId 都会留下孤儿。v1.4.4 chain 已治本（line 175 / 183 / 234 + admin-extra
// line 1542 / 1616 都清了），但**老用户的旧脏数据**永远卡着 — 真单一来源是 pet.equipment[slot]，
// inv.attachedToPetId 必须以 pet.equipment 为准做 self-heal。
//
// helper 入口：GET /api/equipment/list + GET /api/equipment/pet/:petId（用户视图必经的两条只读路径），
// 进了就修，下次进就干净；不在 equip/unequip 写路径补 — 那两条已用 mutateDb 写锁，避免重复 mutate。
function repairOrphanedAttachedToPetId(user) {
  if (!user || !Array.isArray(user.equipmentInventory) || !Array.isArray(user.pokemon)) return 0;
  // 建索引：每只宠的 equipment 真单一来源（id → petInstanceId 反查）
  const equippedItemIdToPet = new Map();
  for (const pet of user.pokemon) {
    if (!pet || !pet.equipment || typeof pet.equipment !== 'object') continue;
    for (const slot of EQUIPMENT_SLOTS) {
      const id = pet.equipment[slot];
      if (id) equippedItemIdToPet.set(String(id), String(pet.instanceId));
    }
  }
  let fixed = 0;
  for (const inv of user.equipmentInventory) {
    if (!inv || !inv.attachedToPetId) continue;
    const claimedPet = String(inv.attachedToPetId);
    const truePet = equippedItemIdToPet.get(String(inv.id)) || null;
    if (truePet !== claimedPet) {
      // 该 inv 自称穿在 claimedPet 上，但 claimedPet.equipment 没引用它 → 孤儿
      // truePet 可能是另一只真穿了它的宠（搬家路径），也可能是没人穿（null）
      inv.attachedToPetId = truePet; // null = 真在仓库 / 非 null = 修正到真穿戴者
      fixed += 1;
    }
  }
  return fixed;
}

function publicEquipment(item) {
  if (!item) return null;
  return {
    id: item.id,
    templateId: item.templateId || null,
    name: item.name || '',
    slot: item.slot,
    rarity: item.rarity || 'common',
    baseStats: { ...(item.baseStats || {}) },
    attachedToPetId: item.attachedToPetId || null,
    attachedToSlot: item.attachedToPetId ? item.slot : null,
    acquiredAt: item.acquiredAt || null,
  };
}

function expandPetSlots(user, pet) {
  ensurePetEquipment(pet);
  const inv = ensureInventory(user);
  const byId = new Map(inv.map(i => [i.id, i]));
  const out = {};
  for (const slot of EQUIPMENT_SLOTS) {
    const id = pet.equipment[slot];
    out[slot] = id ? publicEquipment(byId.get(id) || null) : null;
  }
  return out;
}

// v1.4.4 陆衡 + 韩明（NG P0）：把 pet.equipment 9 槽位 id 真展开为含 baseStats 的 item 对象
// getEffectiveStatsWithBreakdown 也接受这种形态作 inflatedEquipment 输入。
function buildInflatedEquipment(user, pet) {
  ensurePetEquipment(pet);
  const inv = ensureInventory(user);
  const byId = new Map(inv.map(i => [i.id, i]));
  const out = {};
  for (const slot of EQUIPMENT_SLOTS) {
    const id = pet.equipment[slot];
    out[slot] = id ? (byId.get(id) || null) : null;
  }
  return out;
}

// v1.4.4 陆衡（NG P0 第 20 坑）：统一 stats breakdown 序列化，所有 equipment 路由响应同源
// 失败兜底返回 null（前端见 null 退化为不显示加成 — 不破坏页面）
function safeStatsBreakdown(pet, user, pokemonLookup) {
  try {
    if (!pokemonLookup) return null;
    const meta = pokemonLookup(Number(pet?.pokemonId)) || null;
    if (!meta) return null;
    // 把 pet.equipment（id 形态）替换为 inflated 形态，让 breakdown 计算拿到 item.baseStats / item.setId
    const inflated = buildInflatedEquipment(user, pet);
    const petForCalc = { ...pet, equipment: inflated };
    return getEffectiveStatsWithBreakdown(petForCalc, user, meta);
  } catch (_e) {
    return null;
  }
}

export function registerEquipmentRoutes(app, { requireAuth, loadDb, mutateDb, pokemonLookup }) {
  if (!app || !requireAuth || !loadDb || !mutateDb) {
    throw new Error('registerEquipmentRoutes: missing deps {requireAuth, loadDb, mutateDb}');
  }
  // v1.4.4 陆衡 + 韩明：pokemonLookup 可空（向后兼容老测试）。空时 stats 返回 null，前端降级。

  // GET /api/equipment/list — 当前用户所有装备 + 槽位白名单
  app.get('/api/equipment/list', requireAuth, async (req, res, next) => {
    try {
      // v1.4.11 韩明（NG P0 装备库 vs 装备栏不同步）：入口 self-heal 孤儿 attachedToPetId
      // 先 loadDb 探测有没有脏数据，有就走 mutateDb 持久化；没就走快速只读路径（零写开销）
      const probeDb = await loadDb();
      const probeUser = probeDb.users.find(u => u.id === req.session.userId);
      if (!probeUser) return res.status(404).json({ error: '用户不存在' });
      ensureInventory(probeUser);
      // 干修一次（不持久化）看看有几条脏
      const dirtyCount = repairOrphanedAttachedToPetId(JSON.parse(JSON.stringify({
        equipmentInventory: probeUser.equipmentInventory,
        pokemon: probeUser.pokemon,
      })));
      let user = probeUser;
      if (dirtyCount > 0) {
        // 真有脏 → mutateDb 持久化修
        await mutateDb(async db => {
          const u = db.users.find(x => x.id === req.session.userId);
          if (!u) return;
          ensureInventory(u);
          repairOrphanedAttachedToPetId(u);
        });
        // 重拉拿最新
        const freshDb = await loadDb();
        user = freshDb.users.find(u => u.id === req.session.userId) || probeUser;
      }
      const inv = ensureInventory(user);
      res.json({
        equipment: inv.map(publicEquipment),
        slots: [...EQUIPMENT_SLOTS],
      });
    } catch (err) { next(err); }
  });

  // GET /api/equipment/pet/:petId — 某宠物 9 槽位当前装备
  app.get('/api/equipment/pet/:petId', requireAuth, async (req, res, next) => {
    try {
      // v1.4.11 韩明（NG P0）：同 /list 入口 self-heal（详情页第一刷也补脏 inv）
      const probeDb = await loadDb();
      const probeUser = probeDb.users.find(u => u.id === req.session.userId);
      if (!probeUser) return res.status(404).json({ error: '用户不存在' });
      const dirtyCount = repairOrphanedAttachedToPetId(JSON.parse(JSON.stringify({
        equipmentInventory: probeUser.equipmentInventory || [],
        pokemon: probeUser.pokemon || [],
      })));
      let user = probeUser;
      if (dirtyCount > 0) {
        await mutateDb(async db => {
          const u = db.users.find(x => x.id === req.session.userId);
          if (!u) return;
          ensureInventory(u);
          repairOrphanedAttachedToPetId(u);
        });
        const freshDb = await loadDb();
        user = freshDb.users.find(u => u.id === req.session.userId) || probeUser;
      }
      const petId = String(req.params.petId || '');
      // v1.4.11-rev2 韩明（NG P0 404 真修）：图鉴 modal 等历史调用点会传 pokemonId（小整数）
      // 而非 instanceId（'inst-xxx' 字符串）。严匹配 instanceId 会全 404 → 装备栏永远空。
      // 宽容 find：instanceId 命中优先，否则按 pokemonId 取该用户拥有的第一只该 pokemon。
      // 不允许把 pokemonId 当作 instanceId 写回（写路径仍严匹配，见 equip/unequip）。
      let pet = (user.pokemon || []).find(p => String(p.instanceId) === petId);
      if (!pet) {
        const asNum = Number(petId);
        if (Number.isFinite(asNum)) {
          pet = (user.pokemon || []).find(p =>
            String(p.id) === petId || Number(p.pokemonId) === asNum
          );
        }
      }
      if (!pet) return res.status(404).json({ error: 'PET_NOT_FOUND', petId });
      // v1.4.4 陆衡 + 韩明（NG P0 "装备/升星/进化加成都没显示在六维里"）：
      // 返回 stats breakdown 让前端 stat-pill 直接渲染绿色↑ — 第 20 坑契约 base/equipBonus/setBonus/starBonus/evolBonus/final/totalBonus
      res.json({
        petId: pet.instanceId,
        slots: expandPetSlots(user, pet),
        stats: safeStatsBreakdown(pet, user, pokemonLookup),
      });
    } catch (err) { next(err); }
  });

  // POST /api/equipment/equip — body: { petId, equipmentId, slot }
  // 把装备穿到精灵上；若同槽位已有装备则旧装备回仓库（attachedToPetId = null）
  app.post('/api/equipment/equip', requireAuth, async (req, res, next) => {
    try {
      const { petId, equipmentId, slot } = req.body || {};
      if (!petId || !equipmentId || !slot) {
        return res.status(400).json({ error: 'petId / equipmentId / slot 必填' });
      }
      if (!EQUIPMENT_SLOTS.includes(String(slot))) {
        return res.status(400).json({ error: `非法槽位：${slot}`, validSlots: [...EQUIPMENT_SLOTS] });
      }
      const result = await mutateDb(async db => {
        const user = db.users.find(u => u.id === req.session.userId);
        if (!user) throw Object.assign(new Error('用户不存在'), { status: 404 });
        const inv = ensureInventory(user);
        const pet = (user.pokemon || []).find(p => String(p.instanceId) === String(petId));
        if (!pet) throw Object.assign(new Error('精灵不存在或不属于当前用户'), { status: 404 });
        const item = inv.find(i => String(i.id) === String(equipmentId));
        if (!item) throw Object.assign(new Error('装备不存在或不属于当前用户'), { status: 404 });
        if (item.slot !== slot) {
          throw Object.assign(new Error(`装备槽位不匹配：装备是 ${item.slot}，请求 ${slot}`), { status: 400 });
        }
        ensurePetEquipment(pet);

        // 若该装备当前已穿在另一只精灵的同槽，先从对方身上脱下
        if (item.attachedToPetId && String(item.attachedToPetId) !== String(pet.instanceId)) {
          const prevPet = (user.pokemon || []).find(p => String(p.instanceId) === String(item.attachedToPetId));
          if (prevPet) {
            ensurePetEquipment(prevPet);
            if (prevPet.equipment[item.slot] === item.id) prevPet.equipment[item.slot] = null;
          }
        }

        // 同槽旧装备回仓库
        const oldId = pet.equipment[slot];
        if (oldId && oldId !== item.id) {
          const oldItem = inv.find(i => String(i.id) === String(oldId));
          if (oldItem) oldItem.attachedToPetId = null;
        }

        pet.equipment[slot] = item.id;
        item.attachedToPetId = pet.instanceId;

        // v1.4.4 陆衡 + 韩明（NG P0）：穿上后立刻返回新 stats breakdown，前端不用二次拉
        return {
          petId: pet.instanceId,
          slot,
          equipped: publicEquipment(item),
          slots: expandPetSlots(user, pet),
          stats: safeStatsBreakdown(pet, user, pokemonLookup),
        };
      });
      res.json(result);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // POST /api/equipment/unequip — body: { petId, slot }
  // 脱下装备到仓库
  app.post('/api/equipment/unequip', requireAuth, async (req, res, next) => {
    try {
      const { petId, slot } = req.body || {};
      if (!petId || !slot) return res.status(400).json({ error: 'petId / slot 必填' });
      if (!EQUIPMENT_SLOTS.includes(String(slot))) {
        return res.status(400).json({ error: `非法槽位：${slot}`, validSlots: [...EQUIPMENT_SLOTS] });
      }
      const result = await mutateDb(async db => {
        const user = db.users.find(u => u.id === req.session.userId);
        if (!user) throw Object.assign(new Error('用户不存在'), { status: 404 });
        const inv = ensureInventory(user);
        const pet = (user.pokemon || []).find(p => String(p.instanceId) === String(petId));
        if (!pet) throw Object.assign(new Error('精灵不存在或不属于当前用户'), { status: 404 });
        ensurePetEquipment(pet);
        const oldId = pet.equipment[slot];
        if (!oldId) {
          // v1.4.4 陆衡 + 韩明（NG P0 bug2 "卸下了以后点进去还是只有卸下"）：
          // 即使该槽本就空，也返回最新 slots + stats，让前端 state 始终与后端 mirror
          return {
            petId: pet.instanceId,
            slot,
            unequipped: null,
            slots: expandPetSlots(user, pet),
            stats: safeStatsBreakdown(pet, user, pokemonLookup),
          };
        }
        const oldItem = inv.find(i => String(i.id) === String(oldId));
        if (oldItem) oldItem.attachedToPetId = null;
        pet.equipment[slot] = null;
        // v1.4.4 陆衡 + 韩明（NG P0）：卸下后 slots[slot] = null 真返回，stats 重算
        return {
          petId: pet.instanceId,
          slot,
          unequipped: publicEquipment(oldItem || { id: oldId, slot }),
          slots: expandPetSlots(user, pet),
          stats: safeStatsBreakdown(pet, user, pokemonLookup),
        };
      });
      res.json(result);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });
}

export default registerEquipmentRoutes;
