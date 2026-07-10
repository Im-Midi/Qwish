import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

function paidOrder(id, token) {
  return {
    id,
    userId: 7,
    productType: 'coin-topup',
    productId: 'coin-topup',
    amount: 68,
    paymentProvider: 'apple-iap',
    providerOrderId: token,
    providerTransactionId: token,
    status: 'paid',
    meta: { qty: 68 },
  };
}

function pendingOrder(id) {
  return {
    id,
    userId: 8,
    productType: 'coin-topup',
    productId: 'coin-topup',
    amount: 68,
    paymentProvider: 'wechat',
    providerOrderId: null,
    status: 'pending',
    meta: { qty: 68 },
  };
}

test('orders DDL and bootstrap enforce provider order id uniqueness', async () => {
  const schema = await readFile(new URL('../server/store/extended-schema.mjs', import.meta.url), 'utf8');
  const persistence = await readFile(new URL('../server/store/persistence/orders.mjs', import.meta.url), 'utf8');
  const migrateOrders = await readFile(new URL('../server/scripts/migrate-orders-from-json.mjs', import.meta.url), 'utf8');

  assert.match(schema, /provider_order_id VARCHAR\(128\) NULL/);
  assert.match(schema, /UNIQUE KEY uq_orders_provider_order_id \(provider_order_id\)/);
  assert.match(schema, /async function ensureUniqueIndex/);
  assert.match(schema, /async function ensureVarcharMinLength/);
  assert.match(schema, /ensureVarcharMinLength\(conn, 'orders', 'provider_order_id', 128\)/);
  assert.match(schema, /ensureUniqueIndex\(conn, 'orders', 'uq_orders_provider_order_id', 'provider_order_id'\)/);
  assert.match(persistence, /PROVIDER_ORDER_ID_MAX_LENGTH = 128/);
  assert.match(persistence, /providerOrderIdForSql\(o\.providerOrderId, o\.id\)/);
  assert.doesNotMatch(persistence, /providerOrderId[^\n]+slice\(0,\s*64\)/);
  assert.match(migrateOrders, /PROVIDER_ORDER_ID_MAX_LENGTH = 128/);
  assert.match(migrateOrders, /providerOrderIdForSql\(o\.providerOrderId, o\.id\)/);
});

test('generic Apple IAP fulfillment refuses provider transaction reuse across orders', async () => {
  const { __internal } = await import('../server/routes/payment-callbacks.mjs');
  const db = {
    users: [{ id: 8, coins: 0 }],
    orders: [
      paidOrder('ORD-PAID-1', 'tx-reused-0001'),
      pendingOrder('ORD-PENDING-2'),
    ],
    audit: [],
  };

  const out = await __internal.fulfillOrderInline(db, 'ORD-PENDING-2', 'tx-reused-0001', 'apple-iap');

  assert.equal(out.ok, false);
  assert.equal(out.reason, 'provider-order-id-reused');
  assert.equal(out.existingOrderId, 'ORD-PAID-1');
  assert.equal(db.orders[1].status, 'pending');
  assert.equal(db.users[0].coins, 0);
});

test('wechat and alipay fulfillment persist real provider transaction id as providerOrderId', async () => {
  const { __internal: wechat } = await import('../server/routes/payment-wechat.mjs');
  const { __internal: alipay } = await import('../server/routes/payment-alipay.mjs');

  const wxDb = {
    users: [{ id: 8, coins: 0 }],
    orders: [pendingOrder('ORD-WX-1')],
    audit: [],
  };
  const wxOut = wechat.fulfillOrderInline(wxDb, 'ORD-WX-1', 'WX-TX-20260605-0001');
  assert.equal(wxOut.ok, true);
  assert.equal(wxDb.orders[0].providerOrderId, 'WX-TX-20260605-0001');
  assert.equal(wxDb.orders[0].providerTransactionId, 'WX-TX-20260605-0001');

  const aliDb = {
    users: [{ id: 8, coins: 0 }],
    orders: [pendingOrder('ORD-ALI-1')],
    audit: [],
  };
  const aliOut = alipay.fulfillOrderInline(aliDb, 'ORD-ALI-1', 'ALI-TX-20260605-0001');
  assert.equal(aliOut.ok, true);
  assert.equal(aliDb.orders[0].providerOrderId, 'ALI-TX-20260605-0001');
  assert.equal(aliDb.orders[0].providerTransactionId, 'ALI-TX-20260605-0001');
});

test('wechat and alipay fulfillment refuse reused provider transaction ids', async () => {
  const { __internal: wechat } = await import('../server/routes/payment-wechat.mjs');
  const { __internal: alipay } = await import('../server/routes/payment-alipay.mjs');

  const wxDb = {
    users: [{ id: 8, coins: 0 }],
    orders: [paidOrder('ORD-WX-PAID', 'WX-REUSED-0001'), pendingOrder('ORD-WX-PENDING')],
    audit: [],
  };
  const wxOut = wechat.fulfillOrderInline(wxDb, 'ORD-WX-PENDING', 'WX-REUSED-0001');
  assert.equal(wxOut.ok, false);
  assert.equal(wxOut.reason, 'provider-order-id-reused');
  assert.equal(wxDb.orders[1].status, 'pending');

  const aliDb = {
    users: [{ id: 8, coins: 0 }],
    orders: [paidOrder('ORD-ALI-PAID', 'ALI-REUSED-0001'), pendingOrder('ORD-ALI-PENDING')],
    audit: [],
  };
  const aliOut = alipay.fulfillOrderInline(aliDb, 'ORD-ALI-PENDING', 'ALI-REUSED-0001');
  assert.equal(aliOut.ok, false);
  assert.equal(aliOut.reason, 'provider-order-id-reused');
  assert.equal(aliDb.orders[1].status, 'pending');
});

test('payment fulfillment refuses overlong provider order ids instead of truncating', async () => {
  const { __internal: callbacks } = await import('../server/routes/payment-callbacks.mjs');
  const { __internal: wechat } = await import('../server/routes/payment-wechat.mjs');
  const { __internal: alipay } = await import('../server/routes/payment-alipay.mjs');
  const overlong = 'T'.repeat(129);

  const iapDb = {
    users: [{ id: 8, coins: 0 }],
    orders: [pendingOrder('ORD-IAP-LONG')],
    audit: [],
  };
  const iapOut = await callbacks.fulfillOrderInline(iapDb, 'ORD-IAP-LONG', overlong, 'apple-iap');
  assert.equal(iapOut.ok, false);
  assert.equal(iapOut.reason, 'provider-order-id-too-long');
  assert.equal(iapDb.orders[0].status, 'pending');
  assert.equal(iapDb.orders[0].providerOrderId, null);

  const wxDb = {
    users: [{ id: 8, coins: 0 }],
    orders: [pendingOrder('ORD-WX-LONG')],
    audit: [],
  };
  const wxOut = wechat.fulfillOrderInline(wxDb, 'ORD-WX-LONG', overlong);
  assert.equal(wxOut.ok, false);
  assert.equal(wxOut.reason, 'provider-order-id-too-long');
  assert.equal(wxDb.orders[0].status, 'pending');
  assert.equal(wxDb.orders[0].providerOrderId, null);

  const aliDb = {
    users: [{ id: 8, coins: 0 }],
    orders: [pendingOrder('ORD-ALI-LONG')],
    audit: [],
  };
  const aliOut = alipay.fulfillOrderInline(aliDb, 'ORD-ALI-LONG', overlong);
  assert.equal(aliOut.ok, false);
  assert.equal(aliOut.reason, 'provider-order-id-too-long');
  assert.equal(aliDb.orders[0].status, 'pending');
  assert.equal(aliDb.orders[0].providerOrderId, null);
});
