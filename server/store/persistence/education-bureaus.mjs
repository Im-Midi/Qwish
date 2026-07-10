// server/store/persistence/education-bureaus.mjs
// v1.7.x 韩明（NG 教育局/校长归属持久化）：education_bureaus 真表 hydrate/persist
//
// 背景（NG 反馈根因 / 第 23 坑 dead DDL 预防）：
//   db.educationBureaus[] 整张表只在 json-store.mjs 顶层兜底（loadDb/saveDb），
//   DATA_STORE=mysql 模式下既不 SELECT 也不 INSERT，admin 任命教育局官员 / 学校归属
//   一旦切 mysql 全活在内存里，重启即丢。
//   schools.principalUserId / bureauId 两列由 mysql-store.mjs reconcileSchools + loadDb 接管
//   （extended-schema ensureExtendedSchema 加列），不在本模块管。
//
// 本模块职责（被 server/store/persistence/index.mjs barrel 触发 import 即注册）：
//   * registerHydrator：loadDb 时 SELECT education_bureaus → db.educationBureaus[] + nextBureauId
//   * registerPersister：saveMysqlDb 时 UPSERT 全量 db.educationBureaus → 表 + KEEP-set 反删
//
// 字段映射（db.educationBureaus[].* ↔ education_bureaus.*）：
//   id          ↔ id          (INT PK)
//   name        ↔ name
//   city        ↔ city
//   officerIds  ↔ officer_ids (JSON，弱引用 users.id)
//   schoolIds   ↔ school_ids  (JSON，弱引用 schools.id)
//   createdAt   ↔ created_at
//
// 容错：
//   * 缺表 → ER_NO_SUCH_TABLE 安静降级，db.educationBureaus = 现有/空数组，不阻塞 boot（第 11 坑）
//   * officer_ids / school_ids 可能被旧版写成 string，做一道 parse 兜底

import { registerHydrator, registerPersister } from '../mysql-store.mjs';

function parseJsonArray(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const j = JSON.parse(raw);
      return Array.isArray(j) ? j : [];
    } catch { return []; }
  }
  return [];
}

function toIsoOrNull(v) {
  if (v == null) return null;
  if (typeof v === 'string') return v;
  if (typeof v?.toISOString === 'function') return v.toISOString();
  return null;
}

registerHydrator(async (conn, db) => {
  try {
    const [rows] = await conn.query(
      'SELECT id, name, city, officer_ids, school_ids, created_at FROM education_bureaus ORDER BY id'
    );
    const list = [];
    for (const r of rows) {
      list.push({
        id: Number(r.id),
        name: r.name || '',
        city: r.city || '',
        officerIds: parseJsonArray(r.officer_ids),
        schoolIds: parseJsonArray(r.school_ids),
        createdAt: toIsoOrNull(r.created_at),
      });
    }
    db.educationBureaus = list;
    // nextBureauId 与 json-store.mjs 同一算法：max(id)+1
    db.nextBureauId = Math.max(0, ...list.map(b => Number(b.id) || 0)) + 1;
  } catch (e) {
    if (e && e.code === 'ER_NO_SUCH_TABLE') {
      db.educationBureaus = Array.isArray(db.educationBureaus) ? db.educationBureaus : [];
      db.nextBureauId = db.nextBureauId || (Math.max(0, ...(db.educationBureaus || []).map(b => Number(b.id) || 0)) + 1);
      return;
    }
    throw e;
  }
});

registerPersister(async (conn, db) => {
  const list = Array.isArray(db.educationBureaus) ? db.educationBureaus : [];
  const keepIds = [];
  for (const b of list) {
    if (!b || b.id == null) continue;
    const idNum = Number(b.id);
    if (!Number.isFinite(idNum)) continue;
    keepIds.push(idNum);
    await conn.execute(
      `INSERT INTO education_bureaus (id, name, city, officer_ids, school_ids, created_at)
       VALUES (?, ?, ?, CAST(? AS JSON), CAST(? AS JSON), ?)
       ON DUPLICATE KEY UPDATE
         name=VALUES(name),
         city=VALUES(city),
         officer_ids=VALUES(officer_ids),
         school_ids=VALUES(school_ids)`,
      [
        idNum,
        String(b.name || '').slice(0, 120),
        String(b.city || '').slice(0, 60),
        JSON.stringify(Array.isArray(b.officerIds) ? b.officerIds : []),
        JSON.stringify(Array.isArray(b.schoolIds) ? b.schoolIds : []),
        b.createdAt ? new Date(b.createdAt) : new Date(),
      ]
    );
  }
  // 清理已被 admin 删除的教育局行（KEEP-set 反删）
  if (keepIds.length) {
    const placeholders = keepIds.map(() => '?').join(',');
    await conn.query(`DELETE FROM education_bureaus WHERE id NOT IN (${placeholders})`, keepIds);
  } else {
    await conn.query('DELETE FROM education_bureaus');
  }
});
