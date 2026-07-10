// server/store/persistence/agents.mjs
//
// v1.5.0 陆衡（NG 代理系统）：agents 表 hydrate + persist
//
// 背景：NG v1.5.0 代理系统 7 表之一。代理 = users 表里的某些用户被 admin 线下签约后
// 在 agents 表里建一行（user_id 唯一）。一个用户最多 1 个 agent 身份。
//
// 模式（与 orders / payment-providers / user-feedback 同构）：
//   - registerHydrator：boot 时 SELECT * FROM agents → db.agents[]
//   - registerPersister：saveMysqlDb 调用，KEEP-set DELETE + UPSERT 写回
//
// 第 11 坑（缺表 fallback）：MySQL 缺 agents 表 → ER_NO_SUCH_TABLE 安静降级，db.agents=[]。
// 第 23 坑（dead DDL 防）：DDL+hydrator+persister+register 4 件齐。
//
// 字段映射（db.agents[].* ↔ agents.*）：
//   id                     ↔ id                      (AUTO_INCREMENT PK)
//   userId                 ↔ user_id                 (UNIQUE)
//   title                  ↔ title                   (xx市代理 / xx区代理 / xx县代理)
//   cityId                 ↔ city_id                 (弱引用 cities.id)
//   cityCommissionRate     ↔ city_commission_rate    (默认 50.00)
//   licenseFeePaidCny      ↔ license_fee_paid_cny    (代理费线下签约金额)
//   licensedAt             ↔ licensed_at
//   licensedUntil          ↔ licensed_until          (默认 +1 年)
//   status                 ↔ status                  (active / expired / paused / disabled)
//   contractedByAdminId    ↔ contracted_by_admin_id
//   createdAt / updatedAt  ↔ created_at / updated_at

import { registerHydrator, registerPersister } from '../mysql-store.mjs';

function toNum(v) {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function toDecimalNum(v, fallback = 0) {
  // DECIMAL 列 mysql2 返回字符串，强制 parseFloat
  if (v == null) return fallback;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
}

function toIso(v) {
  if (!v) return null;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'string') return v;
  if (v.toISOString) return v.toISOString();
  return null;
}

registerHydrator(async (conn, db) => {
  try {
    const [rows] = await conn.query(
      `SELECT id, user_id, title, city_id, city_commission_rate, license_fee_paid_cny,
              licensed_at, licensed_until, status, contracted_by_admin_id, created_at, updated_at
       FROM agents ORDER BY id`
    );
    db.agents = rows.map(r => ({
      id: Number(r.id),
      userId: Number(r.user_id),
      title: r.title || '',
      cityId: toNum(r.city_id),
      cityCommissionRate: toDecimalNum(r.city_commission_rate, 50),
      licenseFeePaidCny: toDecimalNum(r.license_fee_paid_cny, 0),
      licensedAt: toIso(r.licensed_at),
      licensedUntil: toIso(r.licensed_until),
      status: r.status || 'active',
      contractedByAdminId: toNum(r.contracted_by_admin_id),
      createdAt: toIso(r.created_at),
      updatedAt: toIso(r.updated_at),
    }));
    db.nextAgentId = (db.agents || []).reduce((m, a) => Math.max(m, Number(a.id) || 0), 0) + 1;
  } catch (e) {
    if (e && e.code === 'ER_NO_SUCH_TABLE') { db.agents = db.agents || []; return; }
    throw e;
  }
});

registerPersister(async (conn, db) => {
  const list = Array.isArray(db.agents) ? db.agents : [];
  const keepIds = list.map(a => Number(a.id)).filter(Number.isFinite);
  // KEEP-set DELETE（admin 撤销代理身份要真删行）
  if (keepIds.length) {
    const placeholders = keepIds.map(() => '?').join(',');
    await conn.query(`DELETE FROM agents WHERE id NOT IN (${placeholders})`, keepIds);
  } else {
    await conn.query('DELETE FROM agents');
  }
  for (const a of list) {
    if (!Number.isFinite(Number(a.id)) || !Number.isFinite(Number(a.userId))) continue;
    await conn.execute(
      `INSERT INTO agents (id, user_id, title, city_id, city_commission_rate, license_fee_paid_cny,
                          licensed_at, licensed_until, status, contracted_by_admin_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         title=VALUES(title),
         city_id=VALUES(city_id),
         city_commission_rate=VALUES(city_commission_rate),
         license_fee_paid_cny=VALUES(license_fee_paid_cny),
         licensed_at=VALUES(licensed_at),
         licensed_until=VALUES(licensed_until),
         status=VALUES(status),
         contracted_by_admin_id=VALUES(contracted_by_admin_id)`,
      [
        Number(a.id),
        Number(a.userId),
        String(a.title || '').slice(0, 60),
        toNum(a.cityId),
        toDecimalNum(a.cityCommissionRate, 50),
        toDecimalNum(a.licenseFeePaidCny, 0),
        a.licensedAt ? new Date(a.licensedAt) : null,
        a.licensedUntil ? new Date(a.licensedUntil) : null,
        String(a.status || 'active').slice(0, 16),
        toNum(a.contractedByAdminId),
        a.createdAt ? new Date(a.createdAt) : new Date(),
      ]
    );
  }
});
