// server/store/persistence/orders.mjs
// v1.4.1 陆衡：orders 真表 hydrate/persist（dead DDL 修补 — 之前完全无表无 load/save）
//
// 背景：NG 现场反馈"前台购买会员，弹出审核中，后台没有要审核的内容"。
//   真因：membership.mjs / admin-orders.mjs 都只读写 db.orders[] 内存数组，
//   mysql-store.mjs 既不 SELECT 也不 INSERT orders 表（之前根本无表）。重启即丢。
//
// 本模块通过 PM 张策在 v1.4 留下的 register 钩子，把 orders 表正式接进 store load/save 循环：
//   - registerHydrator：loadDb 时 SELECT orders → db.orders[]
//   - registerPersister：saveMysqlDb 时 UPSERT 全量 db.orders → orders 表 + KEEP-set 反删
//
// 第 11 坑（缺表/缺列）：MySQL 缺 orders 表时 ER_NO_SUCH_TABLE 兜底 db.orders=[]，不阻塞 boot。
//   ensureExtendedSchema 跑过后这种情况不应发生，但安全网保留。
// 第 13 坑（脏数据）：本表 PK 是业务订单号，无跨学科跨用户混淆风险，不需要嗅探。

import { registerHydrator, registerPersister } from '../mysql-store.mjs';

const PROVIDER_ORDER_ID_MAX_LENGTH = 128;

function providerOrderIdForSql(value, orderId) {
  if (!value) return null;
  const normalized = String(value).trim();
  if (!normalized) return null;
  if (normalized.length > PROVIDER_ORDER_ID_MAX_LENGTH) {
    throw new Error(`orders.providerOrderId exceeds ${PROVIDER_ORDER_ID_MAX_LENGTH} characters for order ${orderId}`);
  }
  return normalized;
}

registerHydrator(async (conn, db) => {
  try {
    const [rows] = await conn.query(
      `SELECT id, user_id, product_type, product_id, amount, currency, payment_provider,
              provider_order_id, status, meta, refund_reason, paid_at, refunded_at, created_at, updated_at
       FROM orders ORDER BY created_at`
    );
    db.orders = rows.map(r => {
      let meta = r.meta;
      if (typeof meta === 'string') { try { meta = JSON.parse(meta); } catch { meta = {}; } }
      return {
        id: r.id,
        userId: Number(r.user_id),
        productType: r.product_type,
        productId: r.product_id,
        amount: Number(r.amount || 0),
        currency: r.currency || 'CNY',
        paymentProvider: r.payment_provider || 'wechat',
        providerOrderId: r.provider_order_id || null,
        status: r.status || 'pending',
        meta: meta || {},
        refundReason: r.refund_reason || null,
        paidAt: r.paid_at?.toISOString?.() || r.paid_at || null,
        refundedAt: r.refunded_at?.toISOString?.() || r.refunded_at || null,
        createdAt: r.created_at?.toISOString?.() || r.created_at || null,
        updatedAt: r.updated_at?.toISOString?.() || r.updated_at || null,
      };
    });
  } catch (e) {
    if (e.code === 'ER_NO_SUCH_TABLE') { db.orders = db.orders || []; return; }
    throw e;
  }
});

registerPersister(async (conn, db) => {
  const list = Array.isArray(db.orders) ? db.orders : [];
  const keepIds = [];
  for (const o of list) {
    if (!o || !o.id) continue;
    keepIds.push(String(o.id));
    await conn.execute(
      `INSERT INTO orders (id, user_id, product_type, product_id, amount, currency, payment_provider,
                          provider_order_id, status, meta, refund_reason, paid_at, refunded_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS JSON), ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         user_id=VALUES(user_id),
         product_type=VALUES(product_type),
         product_id=VALUES(product_id),
         amount=VALUES(amount),
         currency=VALUES(currency),
         payment_provider=VALUES(payment_provider),
         provider_order_id=VALUES(provider_order_id),
         status=VALUES(status),
         meta=VALUES(meta),
         refund_reason=VALUES(refund_reason),
         paid_at=VALUES(paid_at),
         refunded_at=VALUES(refunded_at)`,
      [
        String(o.id),
        Number(o.userId),
        String(o.productType || 'membership'),
        String(o.productId || ''),
        Number(o.amount || 0),
        String(o.currency || 'CNY'),
        String(o.paymentProvider || 'wechat'),
        providerOrderIdForSql(o.providerOrderId, o.id),
        String(o.status || 'pending'),
        JSON.stringify(o.meta || {}),
        o.refundReason || null,
        o.paidAt ? new Date(o.paidAt) : null,
        o.refundedAt ? new Date(o.refundedAt) : null,
        o.createdAt ? new Date(o.createdAt) : new Date(),
      ]
    );
  }
  // KEEP-set 反删（admin 删除订单流程，目前无；保留兜底）
  if (keepIds.length) {
    const placeholders = keepIds.map(() => '?').join(',');
    await conn.query(`DELETE FROM orders WHERE id NOT IN (${placeholders})`, keepIds);
  }
});
