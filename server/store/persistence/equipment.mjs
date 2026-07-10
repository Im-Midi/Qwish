// server/store/persistence/equipment.mjs
// v1.4.0 韩明：equipment 3 表真表 hydrate/persist
//
// 背景（NG 反馈根因）：
//   v1.3.x 装备系统全部 db.equipmentItems[] / db.users[].equipmentInventory[] /
//   db.users[].pokemon[].equipment{} 寄生在 users.meta JSON 列里裸 JSON 跟随，
//   一旦 users.meta 列缺失（第 11 坑）/ store 切换 / Node 重启窗口，装备 100% 蒸发。
//   v1.4 把装备系统 3 表迁到真表，admin / SQL 聚合 / 外键级联齐活。
//
// 本模块职责（被 server/store/persistence/index.mjs barrel 触发 import 即注册）：
//   * equipment_items_templates（全局，db.equipmentItems[]）
//   * user_equipment_inventory（db.users[i].equipmentInventory[]）
//   * pet_equipment_slots（db.users[i].pokemon[j].equipment{helmet:invId|null, ...}）
//
// 表 DDL：已在 server/store/extended-schema.mjs 的 ALL_DDL 数组里，
//        ensureExtendedSchemaOnce 在 loadMysqlDb 首次跑时自动建表，本模块不再重建。
//
// 兼容 / 容错：
//   * 缺表 / 缺列 → 整套 try/catch + ER_NO_SUCH_TABLE 兜底（第 11 坑教训）
//   * base_stats 列存 JSON / string 两种历史形态都收
//   * 老 hydrate 拿到的 acquired_at / created_at 可能是 Date / string，统一收
//
// 真实 DDL 字段名（已 verify extended-schema.mjs line 58-103）：
//   equipment_items_templates : id / name / slot / rarity / base_stats / source / created_at / updated_at
//   user_equipment_inventory  : id(VARCHAR) / user_id / template_id / name / slot / rarity /
//                               base_stats / attached_to_pet_id / acquired_at / updated_at
//   pet_equipment_slots       : user_id / pet_instance_id / slot / equipment_id / updated_at
//                               PRIMARY KEY (pet_instance_id, slot)

import { registerHydrator, registerPersister } from '../mysql-store.mjs';

// 与 server/game-logic.mjs EQUIPMENT_SLOTS 同序同内容（line 211-213）
const EQUIPMENT_SLOTS = ['helmet', 'armor', 'greaves', 'boots', 'gloves', 'pauldrons', 'necklace', 'ring', 'mask'];

function toIsoOrNull(v) {
  if (v == null) return null;
  if (typeof v === 'string') return v;
  if (typeof v?.toISOString === 'function') return v.toISOString();
  return null;
}

function parseJsonObj(raw, fallback) {
  if (raw == null) return fallback;
  if (typeof raw === 'object') return raw;
  if (typeof raw === 'string') {
    try {
      const j = JSON.parse(raw);
      return j == null ? fallback : j;
    } catch { return fallback; }
  }
  return fallback;
}

registerHydrator(async (conn, db) => {
  try {
    // 1) equipment templates（全局，db.equipmentItems[]）
    const [tplRows] = await conn.query(
      'SELECT id, name, slot, rarity, base_stats, source, created_at FROM equipment_items_templates'
    );
    db.equipmentItems = tplRows.map(r => ({
      id: Number(r.id),
      name: r.name,
      slot: r.slot,
      rarity: r.rarity || 'common',
      baseStats: parseJsonObj(r.base_stats, {}),
      source: r.source || 'seed',
      createdAt: toIsoOrNull(r.created_at),
    }));

    // 2) user equipment inventory（db.users[i].equipmentInventory[]）
    const [invRows] = await conn.query(
      'SELECT id, user_id, template_id, name, slot, rarity, base_stats, attached_to_pet_id, acquired_at FROM user_equipment_inventory'
    );
    const invByUser = new Map();
    for (const r of invRows) {
      const arr = invByUser.get(Number(r.user_id)) || [];
      arr.push({
        id: r.id,
        templateId: r.template_id != null ? Number(r.template_id) : null,
        name: r.name,
        slot: r.slot,
        rarity: r.rarity || 'common',
        baseStats: parseJsonObj(r.base_stats, {}),
        attachedToPetId: r.attached_to_pet_id || null,
        acquiredAt: toIsoOrNull(r.acquired_at),
      });
      invByUser.set(Number(r.user_id), arr);
    }
    for (const u of db.users || []) {
      const inv = invByUser.get(Number(u.id));
      if (inv) u.equipmentInventory = inv;
    }

    // 3) pet equipment slots（db.users[i].pokemon[j].equipment{}）
    //   表结构：user_id / pet_instance_id / slot / equipment_id / updated_at
    //   PK (pet_instance_id, slot)
    const [slotRows] = await conn.query(
      'SELECT user_id, pet_instance_id, slot, equipment_id FROM pet_equipment_slots'
    );
    const slotsByPet = new Map();
    for (const r of slotRows) {
      const key = `${Number(r.user_id)}::${r.pet_instance_id}`;
      const slots = slotsByPet.get(key) || {};
      slots[r.slot] = r.equipment_id || null;
      slotsByPet.set(key, slots);
    }
    for (const u of db.users || []) {
      for (const pet of u.pokemon || []) {
        if (!pet || !pet.instanceId) continue;
        const key = `${Number(u.id)}::${pet.instanceId}`;
        const slots = slotsByPet.get(key);
        // 用 hydrate 的 slot 覆盖（DB 权威），缺失槽位填 null（9 槽全展示）
        if (slots) {
          const eq = {};
          for (const s of EQUIPMENT_SLOTS) eq[s] = slots[s] || null;
          pet.equipment = eq;
        }
      }
    }
  } catch (e) {
    // 第 11 坑兜底：缺表/缺列时退化为内存态（admin / battle 自己 fallback）
    if (e && (e.code === 'ER_NO_SUCH_TABLE' || e.code === 'ER_BAD_FIELD_ERROR')) {
      console.warn('[persistence equipment hydrator] degraded:', e.code, e.message);
      return;
    }
    throw e;
  }
});

registerPersister(async (conn, db) => {
  // 1) equipment templates: per-row UPSERT（全局模板）
  for (const t of db.equipmentItems || []) {
    if (!t || !Number.isFinite(Number(t.id))) continue;
    await conn.execute(
      `INSERT INTO equipment_items_templates (id, name, slot, rarity, base_stats, source, created_at, updated_at)
       VALUES (?, ?, ?, ?, CAST(? AS JSON), ?, ?, CURRENT_TIMESTAMP(3))
       ON DUPLICATE KEY UPDATE
         name=VALUES(name),
         slot=VALUES(slot),
         rarity=VALUES(rarity),
         base_stats=VALUES(base_stats),
         source=VALUES(source),
         updated_at=CURRENT_TIMESTAMP(3)`,
      [
        Number(t.id),
        String(t.name || '').slice(0, 64),
        String(t.slot || '').slice(0, 16),
        String(t.rarity || 'common').slice(0, 16),
        JSON.stringify(t.baseStats || {}),
        String(t.source || 'seed').slice(0, 16),
        t.createdAt ? new Date(t.createdAt) : new Date(),
      ]
    );
  }

  // 2) user inventory: per-row UPSERT + 全表 KEEP-set 清理（避免泄漏老条目）
  //    收集本次写回的全部 inventory id，最后 DELETE WHERE id NOT IN (keep)
  const keepInvIds = [];
  for (const u of db.users || []) {
    const inv = Array.isArray(u.equipmentInventory) ? u.equipmentInventory : [];
    for (const it of inv) {
      if (!it || !it.id) continue;
      const id = String(it.id);
      keepInvIds.push(id);
      await conn.execute(
        `INSERT INTO user_equipment_inventory
           (id, user_id, template_id, name, slot, rarity, base_stats, attached_to_pet_id, acquired_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, CAST(? AS JSON), ?, ?, CURRENT_TIMESTAMP(3))
         ON DUPLICATE KEY UPDATE
           template_id=VALUES(template_id),
           name=VALUES(name),
           slot=VALUES(slot),
           rarity=VALUES(rarity),
           base_stats=VALUES(base_stats),
           attached_to_pet_id=VALUES(attached_to_pet_id),
           updated_at=CURRENT_TIMESTAMP(3)`,
        [
          id,
          Number(u.id),
          Number.isFinite(Number(it.templateId)) ? Number(it.templateId) : null,
          String(it.name || '').slice(0, 64),
          String(it.slot || '').slice(0, 16),
          String(it.rarity || 'common').slice(0, 16),
          JSON.stringify(it.baseStats || {}),
          it.attachedToPetId ? String(it.attachedToPetId).slice(0, 64) : null,
          it.acquiredAt ? new Date(it.acquiredAt) : new Date(),
        ]
      );
    }
  }
  if (keepInvIds.length) {
    // 批量 DELETE 老条目（KEEP-set 外的全清）
    // MySQL 占位符上限 65535，单批 keep 远低于此；但为稳保留分批兜底
    const BATCH = 1000;
    if (keepInvIds.length <= BATCH) {
      const placeholders = keepInvIds.map(() => '?').join(',');
      await conn.query(`DELETE FROM user_equipment_inventory WHERE id NOT IN (${placeholders})`, keepInvIds);
    } else {
      // 走临时表方案：用 NOT EXISTS 子查询匹配，分段 INSERT 一张内存临时表
      await conn.query('CREATE TEMPORARY TABLE IF NOT EXISTS _uei_keep (id VARCHAR(64) PRIMARY KEY) ENGINE=Memory');
      await conn.query('DELETE FROM _uei_keep');
      for (let i = 0; i < keepInvIds.length; i += BATCH) {
        const chunk = keepInvIds.slice(i, i + BATCH);
        const placeholders = chunk.map(() => '(?)').join(',');
        await conn.query(`INSERT IGNORE INTO _uei_keep (id) VALUES ${placeholders}`, chunk);
      }
      await conn.query(
        'DELETE u FROM user_equipment_inventory u LEFT JOIN _uei_keep k ON u.id=k.id WHERE k.id IS NULL'
      );
      await conn.query('DROP TEMPORARY TABLE IF EXISTS _uei_keep');
    }
  } else {
    // 没有任何 inventory 持有 → 全清（避免一行不写但表里还残留老条目）
    await conn.query('DELETE FROM user_equipment_inventory');
  }

  // 3) pet equipment slots: full DELETE + INSERT（数据量小，简单稳）
  //    表的 PK (pet_instance_id, slot) 不允许重复，全清后顺序 INSERT
  await conn.query('DELETE FROM pet_equipment_slots');
  for (const u of db.users || []) {
    for (const pet of u.pokemon || []) {
      if (!pet || !pet.instanceId) continue;
      const eq = pet.equipment || {};
      for (const slot of EQUIPMENT_SLOTS) {
        const invId = eq[slot];
        if (!invId) continue; // 空槽不入表（admin 9 槽 UI 自己默认 null）
        await conn.execute(
          `INSERT INTO pet_equipment_slots (user_id, pet_instance_id, slot, equipment_id, updated_at)
           VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP(3))`,
          [
            Number(u.id),
            String(pet.instanceId).slice(0, 64),
            String(slot).slice(0, 16),
            String(invId).slice(0, 64),
          ]
        );
      }
    }
  }
});
