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

function refundFixture() {
  return {
    users: [{
      id: 7,
      username: 'refund-user',
      profile: {
        membership: {
          tier: 'v1',
          expiresAt: '2026-07-01T00:00:00.000Z',
          autoRenew: true,
          history: [],
        },
      },
    }],
    orders: [{
      id: 'ORD-REFUND-1',
      userId: 7,
      productType: 'membership',
      productId: 'v1',
      amount: 18,
      currency: 'CNY',
      paymentProvider: 'wechat',
      providerOrderId: 'WX-ORDER-123456',
      status: 'paid',
      meta: { tier: 'v1', months: 1 },
      createdAt: '2026-06-05T00:00:00.000Z',
      paidAt: '2026-06-05T00:01:00.000Z',
    }],
    audit: [],
    paymentProviders: [],
    commissionHistory: [],
    commissionWallets: [],
  };
}

test('admin refund route refuses to mark refunded without provider evidence', async (t) => {
  const db = refundFixture();
  const base = await startAdminOrdersApp(t, db);

  const res = await postJson(base, '/api/admin/orders/ORD-REFUND-1/refund', {
    reason: 'guardian request',
  });

  assert.equal(res.status, 400);
  assert.match(res.json.error, /真实退款|确认/);
  assert.equal(db.orders[0].status, 'paid');
  assert.equal(db.orders[0].refundedAt, undefined);
  assert.equal(db.users[0].profile.membership.tier, 'v1');
  assert.equal(db.audit.some(a => a.type === 'admin-order-refund'), false);
});

test('admin refund route records provider refund evidence before changing order status', async (t) => {
  const db = refundFixture();
  const base = await startAdminOrdersApp(t, db);

  const res = await postJson(base, '/api/admin/orders/ORD-REFUND-1/refund', {
    reason: 'guardian request',
    providerRefundId: 'WX-REFUND-20260605-0001',
    refundEvidence: 'merchant dashboard refund receipt captured by ops ticket OPS-7788',
    operatorNote: 'verified by finance',
    confirmProviderRefunded: true,
  });

  assert.equal(res.status, 200);
  assert.equal(res.json.refundProcessed, true);
  assert.equal(res.json.order.status, 'refunded');
  assert.equal(res.json.order.providerRefundId, 'WX-REFUND-20260605-0001');
  assert.match(res.json.order.refundEvidence, /merchant dashboard/);
  assert.equal(db.orders[0].status, 'refunded');
  assert.equal(db.orders[0].meta.refund.mode, 'provider-refund-evidence');
  assert.equal(db.orders[0].meta.refund.providerRefundId, 'WX-REFUND-20260605-0001');
  assert.equal(db.users[0].profile.membership.tier, 'free');
  assert.equal(db.audit.find(a => a.type === 'admin-order-refund')?.mode, 'provider-refund-evidence');
});

test('admin refund route rejects reused provider refund ids before changing state', async (t) => {
  const db = refundFixture();
  db.orders.push({
    id: 'ORD-REFUND-2',
    userId: 7,
    productType: 'membership',
    productId: 'v1',
    amount: 18,
    currency: 'CNY',
    paymentProvider: 'wechat',
    providerOrderId: 'WX-ORDER-654321',
    status: 'refunded',
    meta: {
      tier: 'v1',
      months: 1,
      refund: {
        providerRefundId: 'WX-REFUND-REUSED-0001',
        evidence: 'merchant refund receipt for a different order',
        verifiedAt: '2026-06-05T01:00:00.000Z',
        mode: 'provider-refund-evidence',
      },
    },
    createdAt: '2026-06-05T00:00:00.000Z',
    paidAt: '2026-06-05T00:01:00.000Z',
    refundedAt: '2026-06-05T01:00:00.000Z',
  });
  const base = await startAdminOrdersApp(t, db);

  const res = await postJson(base, '/api/admin/orders/ORD-REFUND-1/refund', {
    reason: 'guardian request',
    providerRefundId: 'WX-REFUND-REUSED-0001',
    refundEvidence: 'merchant dashboard refund receipt captured by ops ticket OPS-8899',
    confirmProviderRefunded: true,
  });

  assert.equal(res.status, 409);
  assert.match(res.json.error, /已绑定其他订单：ORD-REFUND-2/);
  assert.equal(db.orders[0].status, 'paid');
  assert.equal(db.orders[0].refundedAt, undefined);
  assert.equal(db.orders[0].meta.refund, undefined);
  assert.equal(db.users[0].profile.membership.tier, 'v1');
  assert.equal(db.audit.some(a => a.type === 'admin-order-refund' && a.orderId === 'ORD-REFUND-1'), false);
});

test('admin refund route rejects overlong provider refund ids without truncation', async (t) => {
  const db = refundFixture();
  const base = await startAdminOrdersApp(t, db);

  const res = await postJson(base, '/api/admin/orders/ORD-REFUND-1/refund', {
    reason: 'guardian request',
    providerRefundId: 'R'.repeat(129),
    refundEvidence: 'merchant dashboard refund receipt captured by ops ticket OPS-9900',
    confirmProviderRefunded: true,
  });

  assert.equal(res.status, 400);
  assert.match(res.json.error, /渠道退款单号过长，最多 128 个字符/);
  assert.equal(db.orders[0].status, 'paid');
  assert.equal(db.orders[0].refundedAt, undefined);
  assert.equal(db.orders[0].meta.refund, undefined);
  assert.equal(db.users[0].profile.membership.tier, 'v1');
  assert.equal(db.audit.some(a => a.type === 'admin-order-refund'), false);
});

test('admin order refund UI no longer uses prompt-only fake refund flow', async () => {
  const adminJs = await readFile(new URL('../public/admin.js', import.meta.url), 'utf8');
  assert.match(adminJs, /function openRefundEvidenceModal\(o\)/);
  assert.match(adminJs, /providerRefundId/);
  assert.match(adminJs, /name="providerRefundId"[^>]+maxlength="128"/);
  assert.match(adminJs, /refundEvidence/);
  assert.match(adminJs, /confirmProviderRefunded/);
  assert.doesNotMatch(adminJs, /prompt\(`确认退款订单/);
});
