// server/store/persistence/invite-codes.mjs
//
// v1.5.0 陆衡（NG 代理系统）：invite_codes 表 hydrate + persist
//
// 背景：每用户最多 1 个 6 位邀请码。user_id PK + code UNIQUE。
// invite_commission_rate 默认 5%，admin 可单独覆盖（"明星 KOL 8%"等）。
//
// 模式（与 agents / cities 同构）：
//   - registerHydrator：boot 时 SELECT * FROM invite_codes → db.inviteCodes[]
//   - registerPersister：saveMysqlDb 调用，KEEP-set DELETE + UPSERT 写回
//
// 第 11 坑（缺表 fallback）：MySQL 缺 invite_codes 表 → ER_NO_SUCH_TABLE 降级。
//
// 字段映射（db.inviteCodes[].* ↔ invite_codes.*）：
//   userId                  ↔ user_id                  (PK)
//   code                    ↔ code                     (UNIQUE，6 位 base36)
//   inviteCommissionRate    ↔ invite_commission_rate   (默认 5.00)
//   createdAt               ↔ created_at

import { registerHydrator, registerPersister } from '../mysql-store.mjs';

function toDecimalNum(v, fallback = 0) {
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
      `SELECT user_id, code, invite_commission_rate, created_at FROM invite_codes ORDER BY user_id`
    );
    db.inviteCodes = rows.map(r => ({
      userId: Number(r.user_id),
      code: r.code,
      inviteCommissionRate: toDecimalNum(r.invite_commission_rate, 5),
      createdAt: toIso(r.created_at),
    }));
  } catch (e) {
    if (e && e.code === 'ER_NO_SUCH_TABLE') { db.inviteCodes = db.inviteCodes || []; return; }
    throw e;
  }
});

registerPersister(async (conn, db) => {
  const list = Array.isArray(db.inviteCodes) ? db.inviteCodes : [];
  const keepUserIds = list.map(c => Number(c.userId)).filter(Number.isFinite);
  if (keepUserIds.length) {
    const placeholders = keepUserIds.map(() => '?').join(',');
    await conn.query(`DELETE FROM invite_codes WHERE user_id NOT IN (${placeholders})`, keepUserIds);
  } else {
    await conn.query('DELETE FROM invite_codes');
  }
  for (const c of list) {
    if (!Number.isFinite(Number(c.userId)) || !c.code) continue;
    await conn.execute(
      `INSERT INTO invite_codes (user_id, code, invite_commission_rate, created_at)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         code=VALUES(code),
         invite_commission_rate=VALUES(invite_commission_rate)`,
      [
        Number(c.userId),
        String(c.code).slice(0, 8),
        toDecimalNum(c.inviteCommissionRate, 5),
        c.createdAt ? new Date(c.createdAt) : new Date(),
      ]
    );
  }
});
