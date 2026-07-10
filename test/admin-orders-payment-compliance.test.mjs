import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import express from 'express';
import { registerAdminOrdersRoutes } from '../server/routes/admin-orders.mjs';

async function startAdminOrdersApp(t, db) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.session = { userId: 1, role: 'admin' };
    next();
  });
  registerAdminOrdersRoutes(app, {
    requireAdmin: (_req, _res, next) => next(),
    loadDb: async () => db,
    mutateDb: async (fn) => fn(db),
  });
  app.use((err, _req, res, _next) => {
    res.status(err.status || 500).json({ error: err.message });
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const { port } = server.address();
  return `http://127.0.0.1:${port}`;
}

async function postJson(base, path, body) {
  const res = await fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  return { status: res.status, json };
}

function paymentFixture() {
  return {
    users: [{
      id: 7,
      username: 'payment-user',
      profile: {
        membership: {
          tier: 'free',
          expiresAt: null,
          autoRenew: false,
          history: [],
        },
      },
    }],
    orders: [{
      id: 'ORD-MARK-PAID-1',
      userId: 7,
      productType: 'membership',
      productId: 'v2',
      amount: 68,
      currency: 'CNY',
      paymentProvider: 'alipay',
      providerOrderId: null,
      status: 'pending',
      meta: { tier: 'v2', months: 1 },
      createdAt: '2026-06-05T00:00:00.000Z',
    }],
    audit: [],
    paymentProviders: [],
    commissionHistory: [],
    commissionWallets: [],
  };
}

test('admin mark-paid route refuses to grant entitlements without provider payment evidence', async (t) => {
  const db = paymentFixture();
  const base = await startAdminOrdersApp(t, db);

  const res = await postJson(base, '/api/admin/orders/ORD-MARK-PAID-1/mark-paid', {});

  assert.equal(res.status, 400);
  assert.match(res.json.error, /真实收款|确认/);
  assert.equal(db.orders[0].status, 'pending');
  assert.equal(db.orders[0].paidAt, undefined);
  assert.equal(db.users[0].profile.membership.tier, 'free');
  assert.equal(db.audit.some(a => a.type === 'admin-order-mark-paid'), false);
});

test('admin mark-paid route records provider payment evidence before granting membership', async (t) => {
  const db = paymentFixture();
  const base = await startAdminOrdersApp(t, db);

  const res = await postJson(base, '/api/admin/orders/ORD-MARK-PAID-1/mark-paid', {
    providerOrderId: 'ALI-TRADE-20260605-0001',
    paymentEvidence: 'merchant dashboard payment receipt captured by ops ticket OPS-8801',
    operatorNote: 'callback missed, finance verified paid',
    confirmProviderPaid: true,
  });

  assert.equal(res.status, 200);
  assert.equal(res.json.paymentProcessed, true);
  assert.equal(res.json.order.status, 'paid');
  assert.equal(res.json.order.providerOrderId, 'ALI-TRADE-20260605-0001');
  assert.match(res.json.order.paymentEvidence, /merchant dashboard/);
  assert.equal(db.orders[0].status, 'paid');
  assert.equal(db.orders[0].providerOrderId, 'ALI-TRADE-20260605-0001');
  assert.equal(db.orders[0].meta.paymentEvidence.mode, 'provider-payment-evidence');
  assert.equal(db.users[0].profile.membership.tier, 'v2');
  assert.equal(db.audit.find(a => a.type === 'admin-order-mark-paid')?.mode, 'provider-payment-evidence');
});

test('admin mark-paid route refuses reused provider payment order ids', async (t) => {
  const db = paymentFixture();
  db.orders.push({
    id: 'ORD-ALREADY-PAID-2',
    userId: 7,
    productType: 'membership',
    productId: 'v2',
    amount: 68,
    currency: 'CNY',
    paymentProvider: 'alipay',
    providerOrderId: 'ALI-TRADE-REUSED-0001',
    providerTransactionId: 'ALI-TRADE-REUSED-0001',
    status: 'paid',
    meta: { tier: 'v2', months: 1 },
    paidAt: '2026-06-05T00:10:00.000Z',
    createdAt: '2026-06-05T00:00:00.000Z',
  });
  const base = await startAdminOrdersApp(t, db);

  const res = await postJson(base, '/api/admin/orders/ORD-MARK-PAID-1/mark-paid', {
    providerOrderId: 'ALI-TRADE-REUSED-0001',
    paymentEvidence: 'merchant dashboard shows this trade already belongs to another paid order',
    confirmProviderPaid: true,
  });

  assert.equal(res.status, 409);
  assert.match(res.json.error, /已绑定其他订单/);
  assert.equal(db.orders[0].status, 'pending');
  assert.equal(db.orders[0].paidAt, undefined);
  assert.equal(db.users[0].profile.membership.tier, 'free');
  assert.equal(db.audit.some(a => a.type === 'admin-order-mark-paid' && a.orderId === 'ORD-MARK-PAID-1'), false);
});

test('admin mark-paid route refuses overlong provider payment order ids instead of truncating', async (t) => {
  const db = paymentFixture();
  const base = await startAdminOrdersApp(t, db);

  const res = await postJson(base, '/api/admin/orders/ORD-MARK-PAID-1/mark-paid', {
    providerOrderId: 'A'.repeat(129),
    paymentEvidence: 'merchant dashboard payment receipt captured by ops ticket OPS-8802',
    confirmProviderPaid: true,
  });

  assert.equal(res.status, 400);
  assert.match(res.json.error, /过长|128/);
  assert.equal(db.orders[0].status, 'pending');
  assert.equal(db.orders[0].providerOrderId, null);
  assert.equal(db.users[0].profile.membership.tier, 'free');
  assert.equal(db.audit.some(a => a.type === 'admin-order-mark-paid'), false);
});

test('admin order mark-paid UI no longer uses confirm-only entitlement grant flow', async () => {
  const adminJs = await readFile(new URL('../public/admin.js', import.meta.url), 'utf8');
  assert.match(adminJs, /function openMarkPaidEvidenceModal\(o\)/);
  assert.match(adminJs, /providerOrderId/);
  assert.match(adminJs, /name="providerOrderId"[^>]+maxlength="128"/);
  assert.match(adminJs, /paymentEvidence/);
  assert.match(adminJs, /confirmProviderPaid/);
  assert.doesNotMatch(adminJs, /确认手动标记订单/);
  assert.doesNotMatch(adminJs, /mark-paid`, \{ method: 'POST', body: \{\} \}/);
});
