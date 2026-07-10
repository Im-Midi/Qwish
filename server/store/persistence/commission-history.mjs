// server/store/persistence/commission-history.mjs
//
// v1.5.0 陆衡（NG 代理系统）：commission_history 表 hydrate + persist
//
// 背景：分佣流水。每笔订单可能产生 0/1/2 行：
//   - 邀请返现：source='invite', beneficiary=inviter
//   - 城市分佣：source='city',   beneficiary=city_agent_user_id
// 净额公式（林墨实现）：
//   net = order_amount - payment_fee
//   city_pool = net × city_commission_rate
//   invite_payout = min(order_amount × invite_commission_rate, city_pool)
//   city_payout   = city_pool - invite_payout
// status: pending（7 天保护）/ settled / refunded
//
// 模式（与 orders 同构 — AUTO_INCREMENT PK + KEEP-set DELETE + UPSERT）：
//   - registerHydrator：boot 时 SELECT * FROM commission_history → db.commissionHistory[]
//   - registerPersister：saveMysqlDb 调用，KEEP-set DELETE + UPSERT 写回
//
// 第 11 坑（缺表 fallback）：MySQL 缺 commission_history 表 → ER_NO_SUCH_TABLE 降级。
//
// 字段映射（db.commissionHistory[].* ↔ commission_history.*）：
//   id                    ↔ id                       (AUTO_INCREMENT PK)
//   beneficiaryUserId     ↔ beneficiary_user_id
//   source                ↔ source                   ('invite' / 'city')
//   orderId               ↔ order_id
//   payerUserId           ↔ payer_user_id
//   orderAmountCny        ↔ order_amount_cny
//   netAmountCny          ↔ net_amount_cny
//   ratePercent           ↔ rate_percent
//   commissionCny         ↔ commission_cny
//   status                ↔ status                   ('pending' / 'settled' / 'refunded')
//   settledAt             ↔ settled_at
//   refundedAt            ↔ refunded_at
//   notes                 ↔ notes
//   createdAt             ↔ created_at

import { registerHydrator, registerPersister } from '../mysql-store.mjs';

function toNum(v) {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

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
      `SELECT id, beneficiary_user_id, source, order_id, payer_user_id,
              order_amount_cny, net_amount_cny, rate_percent, commission_cny,
              status, settled_at, refunded_at, notes, created_at
       FROM commission_history ORDER BY id`
    );
    db.commissionHistory = rows.map(r => ({
      id: Number(r.id),
      beneficiaryUserId: Number(r.beneficiary_user_id),
      source: r.source || 'invite',
      orderId: r.order_id,
      payerUserId: Number(r.payer_user_id),
      orderAmountCny: toDecimalNum(r.order_amount_cny, 0),
      netAmountCny: toDecimalNum(r.net_amount_cny, 0),
      ratePercent: toDecimalNum(r.rate_percent, 0),
      commissionCny: toDecimalNum(r.commission_cny, 0),
      status: r.status || 'pending',
      settledAt: toIso(r.settled_at),
      refundedAt: toIso(r.refunded_at),
      notes: r.notes || '',
      createdAt: toIso(r.created_at),
    }));
    db.nextCommissionHistoryId = (db.commissionHistory || []).reduce(
      (m, c) => Math.max(m, Number(c.id) || 0), 0
    ) + 1;
  } catch (e) {
    if (e && e.code === 'ER_NO_SUCH_TABLE') { db.commissionHistory = db.commissionHistory || []; return; }
    throw e;
  }
});

registerPersister(async (conn, db) => {
  const list = Array.isArray(db.commissionHistory) ? db.commissionHistory : [];
  const keepIds = list.map(c => Number(c.id)).filter(Number.isFinite);
  if (keepIds.length) {
    const placeholders = keepIds.map(() => '?').join(',');
    await conn.query(`DELETE FROM commission_history WHERE id NOT IN (${placeholders})`, keepIds);
  } else {
    await conn.query('DELETE FROM commission_history');
  }
  for (const c of list) {
    if (!Number.isFinite(Number(c.id))) continue;
    await conn.execute(
      `INSERT INTO commission_history (id, beneficiary_user_id, source, order_id, payer_user_id,
                                       order_amount_cny, net_amount_cny, rate_percent, commission_cny,
                                       status, settled_at, refunded_at, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         beneficiary_user_id=VALUES(beneficiary_user_id),
         source=VALUES(source),
         order_id=VALUES(order_id),
         payer_user_id=VALUES(payer_user_id),
         order_amount_cny=VALUES(order_amount_cny),
         net_amount_cny=VALUES(net_amount_cny),
         rate_percent=VALUES(rate_percent),
         commission_cny=VALUES(commission_cny),
         status=VALUES(status),
         settled_at=VALUES(settled_at),
         refunded_at=VALUES(refunded_at),
         notes=VALUES(notes)`,
      [
        Number(c.id),
        Number(c.beneficiaryUserId),
        String(c.source || 'invite').slice(0, 16),
        String(c.orderId || '').slice(0, 64),
        Number(c.payerUserId),
        toDecimalNum(c.orderAmountCny, 0),
        toDecimalNum(c.netAmountCny, 0),
        toDecimalNum(c.ratePercent, 0),
        toDecimalNum(c.commissionCny, 0),
        String(c.status || 'pending').slice(0, 16),
        c.settledAt ? new Date(c.settledAt) : null,
        c.refundedAt ? new Date(c.refundedAt) : null,
        String(c.notes || '').slice(0, 200),
        c.createdAt ? new Date(c.createdAt) : new Date(),
      ]
    );
  }
});
