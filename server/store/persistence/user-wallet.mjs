// server/store/persistence/user-wallet.mjs
//
// v1.5.0 陆衡（NG 代理系统）：user_wallet 表 hydrate + persist
//
// 背景：每用户最多 1 行钱包。user_id PK。
//   - balance_cny：可消费可提现
//   - pending_cny：7 天保护期
//   - withdrawn_cny：累计已提现（统计）
//   - spent_cny：累计已消费抵扣（统计）
//
// 模式（与 agents 同构）：
//   - registerHydrator：boot 时 SELECT * FROM user_wallet → db.userWallets[]
//   - registerPersister：saveMysqlDb 调用，KEEP-set DELETE + UPSERT 写回
//
// 第 11 坑（缺表 fallback）：MySQL 缺 user_wallet 表 → ER_NO_SUCH_TABLE 降级。
//
// 字段映射（db.userWallets[].* ↔ user_wallet.*）：
//   userId         ↔ user_id        (PK)
//   balanceCny     ↔ balance_cny
//   pendingCny     ↔ pending_cny
//   withdrawnCny   ↔ withdrawn_cny
//   spentCny       ↔ spent_cny
//   updatedAt      ↔ updated_at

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
      `SELECT user_id, balance_cny, pending_cny, withdrawn_cny, spent_cny, updated_at
       FROM user_wallet ORDER BY user_id`
    );
    db.userWallets = rows.map(r => ({
      userId: Number(r.user_id),
      balanceCny: toDecimalNum(r.balance_cny, 0),
      pendingCny: toDecimalNum(r.pending_cny, 0),
      withdrawnCny: toDecimalNum(r.withdrawn_cny, 0),
      spentCny: toDecimalNum(r.spent_cny, 0),
      updatedAt: toIso(r.updated_at),
    }));
  } catch (e) {
    if (e && e.code === 'ER_NO_SUCH_TABLE') { db.userWallets = db.userWallets || []; return; }
    throw e;
  }
});

registerPersister(async (conn, db) => {
  const list = Array.isArray(db.userWallets) ? db.userWallets : [];
  const keepIds = list.map(w => Number(w.userId)).filter(Number.isFinite);
  if (keepIds.length) {
    const placeholders = keepIds.map(() => '?').join(',');
    await conn.query(`DELETE FROM user_wallet WHERE user_id NOT IN (${placeholders})`, keepIds);
  } else {
    await conn.query('DELETE FROM user_wallet');
  }
  for (const w of list) {
    if (!Number.isFinite(Number(w.userId))) continue;
    await conn.execute(
      `INSERT INTO user_wallet (user_id, balance_cny, pending_cny, withdrawn_cny, spent_cny)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         balance_cny=VALUES(balance_cny),
         pending_cny=VALUES(pending_cny),
         withdrawn_cny=VALUES(withdrawn_cny),
         spent_cny=VALUES(spent_cny)`,
      [
        Number(w.userId),
        toDecimalNum(w.balanceCny, 0),
        toDecimalNum(w.pendingCny, 0),
        toDecimalNum(w.withdrawnCny, 0),
        toDecimalNum(w.spentCny, 0),
      ]
    );
  }
});
