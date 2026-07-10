// server/store/persistence/withdraw-requests.mjs
//
// v1.5.0 陆衡（NG 代理系统）：withdraw_requests 表 hydrate + persist
//
// 背景：提现申请。
//   wechat_fee_cny = round(amount × 1%, 2)（微信商家提现固定费率）
//   actual_payout_cny = amount - wechat_fee
//   status: requested → approved（admin 审）→ paid（admin 线下打款回写）/ rejected。
//
// 模式（与 orders / commission-history 同构 — AUTO_INCREMENT PK + KEEP-set DELETE + UPSERT）：
//   - registerHydrator：boot 时 SELECT * FROM withdraw_requests → db.withdrawRequests[]
//   - registerPersister：saveMysqlDb 调用，KEEP-set DELETE + UPSERT 写回
//
// 第 11 坑（缺表 fallback）：MySQL 缺 withdraw_requests 表 → ER_NO_SUCH_TABLE 降级。
//
// 字段映射（db.withdrawRequests[].* ↔ withdraw_requests.*）：
//   id                  ↔ id                    (AUTO_INCREMENT PK)
//   userId              ↔ user_id
//   amountCny           ↔ amount_cny
//   wechatFeeCny        ↔ wechat_fee_cny
//   actualPayoutCny     ↔ actual_payout_cny
//   status              ↔ status                ('requested' / 'approved' / 'paid' / 'rejected')
//   rejectReason        ↔ reject_reason
//   requestedAt         ↔ requested_at
//   paidAt              ↔ paid_at
//   paidByAdminId       ↔ paid_by_admin_id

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
      `SELECT id, user_id, amount_cny, wechat_fee_cny, actual_payout_cny,
              status, reject_reason, requested_at, paid_at, paid_by_admin_id
       FROM withdraw_requests ORDER BY id`
    );
    db.withdrawRequests = rows.map(r => ({
      id: Number(r.id),
      userId: Number(r.user_id),
      amountCny: toDecimalNum(r.amount_cny, 0),
      wechatFeeCny: toDecimalNum(r.wechat_fee_cny, 0),
      actualPayoutCny: toDecimalNum(r.actual_payout_cny, 0),
      status: r.status || 'requested',
      rejectReason: r.reject_reason || null,
      requestedAt: toIso(r.requested_at),
      paidAt: toIso(r.paid_at),
      paidByAdminId: toNum(r.paid_by_admin_id),
    }));
    db.nextWithdrawRequestId = (db.withdrawRequests || []).reduce(
      (m, w) => Math.max(m, Number(w.id) || 0), 0
    ) + 1;
  } catch (e) {
    if (e && e.code === 'ER_NO_SUCH_TABLE') { db.withdrawRequests = db.withdrawRequests || []; return; }
    throw e;
  }
});

registerPersister(async (conn, db) => {
  const list = Array.isArray(db.withdrawRequests) ? db.withdrawRequests : [];
  const keepIds = list.map(w => Number(w.id)).filter(Number.isFinite);
  if (keepIds.length) {
    const placeholders = keepIds.map(() => '?').join(',');
    await conn.query(`DELETE FROM withdraw_requests WHERE id NOT IN (${placeholders})`, keepIds);
  } else {
    await conn.query('DELETE FROM withdraw_requests');
  }
  for (const w of list) {
    if (!Number.isFinite(Number(w.id)) || !Number.isFinite(Number(w.userId))) continue;
    await conn.execute(
      `INSERT INTO withdraw_requests (id, user_id, amount_cny, wechat_fee_cny, actual_payout_cny,
                                      status, reject_reason, requested_at, paid_at, paid_by_admin_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         user_id=VALUES(user_id),
         amount_cny=VALUES(amount_cny),
         wechat_fee_cny=VALUES(wechat_fee_cny),
         actual_payout_cny=VALUES(actual_payout_cny),
         status=VALUES(status),
         reject_reason=VALUES(reject_reason),
         requested_at=VALUES(requested_at),
         paid_at=VALUES(paid_at),
         paid_by_admin_id=VALUES(paid_by_admin_id)`,
      [
        Number(w.id),
        Number(w.userId),
        toDecimalNum(w.amountCny, 0),
        toDecimalNum(w.wechatFeeCny, 0),
        toDecimalNum(w.actualPayoutCny, 0),
        String(w.status || 'requested').slice(0, 16),
        w.rejectReason ? String(w.rejectReason).slice(0, 200) : null,
        w.requestedAt ? new Date(w.requestedAt) : new Date(),
        w.paidAt ? new Date(w.paidAt) : null,
        toNum(w.paidByAdminId),
      ]
    );
  }
});
