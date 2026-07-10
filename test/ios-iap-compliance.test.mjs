import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import express from 'express';
import { registerPaymentCallbackRoutes } from '../server/routes/payment-callbacks.mjs';
import { registerMembershipRoutes } from '../server/routes/membership.mjs';
import { registerStarShopRoutes } from '../server/routes/star-shop.mjs';
import {
  appleIapVerificationConfig,
  verifyAppleSignedTransaction,
} from '../server/store/apple-iap-verifier.mjs';

async function startAppleIapApp(t, db, tokenUsers = {}, verifyAppleTransaction = async () => {
  throw new Error('unexpected Apple verifier call');
}, verifyAppleNotification = async () => {
  throw new Error('unexpected Apple notification verifier call');
}) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.session = {};
    next();
  });
  const requireNativeAuth = (req, res, next) => {
    const match = String(req.get('authorization') || '').match(/^Bearer\s+(.+)$/i);
    const userId = match ? tokenUsers[match[1]] : null;
    if (!userId) return res.status(401).json({ error: 'native bearer required' });
    req.__apiTokenAuth = { userId, tokenId: `token-${userId}` };
    req.session = { userId, __apiToken: true };
    next();
  };
  registerPaymentCallbackRoutes(app, {
    loadDb: async () => db,
    mutateDb: async fn => fn(db),
    requireNativeAuth,
    verifyAppleTransaction,
    verifyAppleNotification,
  });
  app.use((err, _req, res, _next) => {
    res.status(err.status || 500).json({ error: err.message });
  });

  const server = await new Promise(resolve => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

async function startAppleOrderApp(t, db) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.session = { userId: 7 };
    next();
  });
  const requireAuth = (_req, _res, next) => next();
  const deps = {
    loadDb: async () => db,
    mutateDb: async fn => fn(db),
    requireAuth,
  };
  registerMembershipRoutes(app, { ...deps, requireAdmin: requireAuth });
  registerStarShopRoutes(app, deps);
  app.use((err, _req, res, _next) => res.status(err.status || 500).json({ error: err.message }));
  const server = await new Promise(resolve => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

async function postAppleIap(base, body, token = '') {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetch(`${base}/api/payment/callback/apple-iap`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

async function postAppleNotification(base, signedPayload) {
  const response = await fetch(`${base}/api/payment/callback/apple-server-notifications-v2`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ signedPayload }),
  });
  return { status: response.status, body: await response.json() };
}

test('iOS runtime is fail-closed to Apple IAP instead of third-party payment', async () => {
  const app = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
  const css = await readFile(new URL('../public/styles.css', import.meta.url), 'utf8');
  const starShop = await readFile(new URL('../server/routes/star-shop.mjs', import.meta.url), 'utf8');
  const nativeAdr = await readFile(new URL('../docs/ADR-IOS-NATIVE-APP-2026-06-04.md', import.meta.url), 'utf8');
  const quickstart = await readFile(new URL('../docs/NG_IOS_QUICKSTART_WINDOWS_MAC.md', import.meta.url), 'utf8');

  assert.match(app, /function isCapacitorIosRuntime\(/);
  assert.match(app, /function appleIapProductIdForOrder\(/);
  assert.match(app, /async function startAppleIapPayment\(/);
  assert.match(app, /if \(isCapacitorIosRuntime\(\)\) \{[\s\S]{0,700}await startAppleIapPayment\(orderId, orderInfo, overlay\);[\s\S]{0,80}return;/);
  assert.match(app, /paymentProvider: 'apple-iap'/);
  assert.match(app, /com\.qwish\.membership\.v1/);
  assert.match(app, /com\.qwish\.coin_pack\./);
  assert.match(app, /com\.qwish\.starshop\.set\./);
  assert.match(css, /\.iap-order-summary/);
  assert.match(css, /\.iap-guard-note/);

  const iosBranchStart = app.indexOf('if (isCapacitorIosRuntime()) {');
  const iosBranch = app.slice(iosBranchStart, iosBranchStart + 900);
  assert.doesNotMatch(iosBranch, /data-method="alipay"|data-method="wechat"|paymentStubBtn|stub-auto-pay/);
  assert.doesNotMatch(app, /falling back to stub/);
  assert.match(starShop, /function normalizePaymentProviderFromBody/);
  assert.match(starShop, /VALID_PAYMENT_PROVIDERS = new Set\(\['wechat', 'alipay', 'apple-iap'\]\)/);
  assert.match(nativeAdr, /正式上线版采用 \*\*原生 iOS App\*\*/);
  assert.match(nativeAdr, /SwiftUI \+ StoreKit 2/);
  assert.match(nativeAdr, /Capacitor\/WKWebView 包壳只允许作为短期 QA/);
  assert.match(nativeAdr, /iOS 不上一个换壳的/);
  assert.match(quickstart, /不能再作为正式 App Store 上线路线/);
});

test('Apple signed transaction verifier is fail-closed when production identity is incomplete', async () => {
  const missingProductionId = appleIapVerificationConfig({
    IAP_ENVIRONMENT: 'auto',
    IAP_BUNDLE_ID: 'com.qwish.petparadise',
  });
  assert.equal(missingProductionId.ok, false);
  assert.match(missingProductionId.errors.join(' '), /IAP_APP_APPLE_ID/);

  const sandbox = appleIapVerificationConfig({
    IAP_ENVIRONMENT: 'sandbox',
    IAP_BUNDLE_ID: 'com.qwish.petparadise',
  });
  assert.equal(sandbox.ok, true);
  assert.equal(sandbox.rootCertificateSource, 'apple-bundled-g2-g3');
  await assert.rejects(
    verifyAppleSignedTransaction('not-a-jws', { config: sandbox }),
    error => error?.code === 'APPLE_IAP_JWS_INVALID' && error?.status === 400,
  );
  await assert.rejects(
    verifyAppleSignedTransaction('e30.e30.c2lnbmF0dXJl', { config: sandbox }),
    error => error?.code === 'APPLE_IAP_JWS_INVALID' && error?.status === 400,
  );
});

test('Apple IAP backend maps product ids and fulfills paid digital orders', async () => {
  const callbacks = await readFile(new URL('../server/routes/payment-callbacks.mjs', import.meta.url), 'utf8');
  const verifier = await readFile(new URL('../server/store/apple-iap-verifier.mjs', import.meta.url), 'utf8');
  const index = await readFile(new URL('../server/index.mjs', import.meta.url), 'utf8');
  const { __internal } = await import('../server/routes/payment-callbacks.mjs');

  assert.equal(
    __internal.appleIapProductIdForOrder({ productType: 'membership', productId: 'v2', meta: { tier: 'v2' } }),
    'com.qwish.membership.v2',
  );
  assert.equal(
    __internal.appleIapProductIdForOrder({ productType: 'set', productId: 'star-shop-legendary' }),
    'com.qwish.starshop.set.legendary',
  );
  assert.equal(
    __internal.appleIapProductIdForOrder({ productType: 'rename-card', productId: 'rename-card' }),
    'com.qwish.item.rename_card',
  );
  assert.equal(
    __internal.appleIapProductIdForOrder({ productType: 'coin-topup', amount: 68, meta: { qty: 68 } }),
    'com.qwish.coin_pack.68',
  );

  assert.match(callbacks, /apple product mismatch/);
  assert.match(callbacks, /apple transaction mismatch/);
  assert.match(callbacks, /appleExpectedProductId/);
  assert.match(callbacks, /appleClientTransactionId/);
  assert.match(callbacks, /signedTransactionInfo/);
  assert.match(callbacks, /app\.post\('\/api\/payment\/callback\/apple-iap', requireNativeAuth/);
  assert.match(callbacks, /String\(order\.userId\) !== String\(authenticatedUserId\)/);
  assert.match(callbacks, /order payment provider mismatch/);
  assert.match(callbacks, /apple app account token mismatch/);
  assert.match(callbacks, /appleSignedTransactionSha256/);
  assert.doesNotMatch(callbacks, /verifyReceipt|IAP_SHARED_SECRET|receiptData/);
  assert.match(verifier, /@apple\/app-store-server-library/);
  assert.match(verifier, /verifyAndDecodeTransaction/);
  assert.match(verifier, /AppleRootCA-G2\.cer/);
  assert.match(verifier, /AppleRootCA-G3\.cer/);
  assert.match(index, /function requireNativeAuth\(req, res, next\)/);
  assert.match(index, /!hasBearerAuth\(req\)/);
  assert.match(index, /registerPaymentCallbackRoutes\(app, \{ loadDb, mutateDb, requireNativeAuth \}\)/);

  const metadata = __internal.normalizeAppleIapVerificationMetadata({
    productId: 'com.qwish.coin_pack.68',
    transactionId: 'tx-coin-68',
    originalTransactionId: 'orig-coin-68',
    signedTransactionInfo: 'signed-jws',
  });
  assert.equal(metadata.ok, true);
  assert.equal(metadata.productId, 'com.qwish.coin_pack.68');
  assert.equal(metadata.transactionId, 'tx-coin-68');

  const order = {
    productType: 'coin-topup',
    meta: { qty: 68 },
    appleAppAccountToken: '11111111-1111-4111-8111-111111111111',
  };
  const signedTransaction = {
    productId: 'com.qwish.coin_pack.68',
    transactionId: 'tx-coin-68',
    originalTransactionId: 'orig-coin-68',
    appAccountToken: '11111111-1111-4111-8111-111111111111',
  };
  const selected = __internal.validateAppleSignedTransactionForOrder(signedTransaction, order, metadata);
  assert.equal(selected.ok, true);
  assert.equal(selected.transactionId, 'tx-coin-68');

  const productMismatch = __internal.validateAppleSignedTransactionForOrder(
    { ...signedTransaction, productId: 'com.qwish.membership.v1' },
    order,
    metadata,
  );
  assert.equal(productMismatch.ok, false);
  assert.equal(productMismatch.reason, 'product-mismatch');

  const transactionMismatch = __internal.validateAppleSignedTransactionForOrder(
    { ...signedTransaction, transactionId: 'tx-other' },
    order,
    metadata,
  );
  assert.equal(transactionMismatch.ok, false);
  assert.equal(transactionMismatch.reason, 'transaction-mismatch');

  const tokenMismatch = __internal.validateAppleSignedTransactionForOrder(
    { ...signedTransaction, appAccountToken: '22222222-2222-4222-8222-222222222222' },
    order,
    metadata,
  );
  assert.equal(tokenMismatch.ok, false);
  assert.equal(tokenMismatch.reason, 'app-account-token-mismatch');

  const revoked = __internal.validateAppleSignedTransactionForOrder(
    { ...signedTransaction, revocationDate: 1770000000000 },
    order,
    metadata,
  );
  assert.equal(revoked.ok, false);
  assert.equal(revoked.reason, 'transaction-revoked');

  const db = {
    users: [{ id: 7, coins: 0 }],
    orders: [{
      id: 'ORD-IAP-COIN',
      userId: 7,
      productType: 'coin-topup',
      productId: 'coin-topup',
      amount: 68,
      paymentProvider: 'apple-iap',
      status: 'pending',
      meta: { qty: 68 },
    }],
    audit: [],
  };
  const prevMint = globalThis._coinTopupMint;
  globalThis._coinTopupMint = async (mutableDb, order) => {
    const user = mutableDb.users.find(u => u.id === order.userId);
    user.coins += Number(order.meta.qty);
    order.meta.granted = true;
    return { ok: true };
  };
  try {
    const out = await __internal.fulfillOrderInline(db, 'ORD-IAP-COIN', 'tx-coin-68', 'apple-iap');
    assert.equal(out.ok, true);
    assert.equal(db.orders[0].status, 'paid');
    assert.equal(db.orders[0].providerOrderId, 'tx-coin-68');
    assert.equal(db.orders[0].paymentProvider, 'apple-iap');
    assert.equal(db.users[0].coins, 68);
    assert.equal(db.orders[0].meta.granted, true);
  } finally {
    if (prevMint) globalThis._coinTopupMint = prevMint;
    else delete globalThis._coinTopupMint;
  }
});

test('Apple order creation returns a unique StoreKit app account token', async (t) => {
  const db = {
    users: [{ id: 7, profile: {}, coins: 0 }],
    orders: [],
    audit: [],
  };
  const base = await startAppleOrderApp(t, db);
  const requests = [
    ['/api/membership/purchase', { tier: 'v1', months: 1, paymentProvider: 'apple-iap' }],
    ['/api/star-shop/purchase', { setId: 'star-shop-common', paymentProvider: 'apple-iap' }],
    ['/api/star-shop/buy-rename-card', { paymentProvider: 'apple-iap' }],
    ['/api/star-shop/buy-coins', { qty: 100, paymentProvider: 'apple-iap' }],
  ];
  const tokens = [];
  for (const [path, body] of requests) {
    const response = await fetch(base + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await response.json();
    assert.equal(response.status, 200, JSON.stringify(json));
    assert.match(json.order.appleAppAccountToken, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    tokens.push(json.order.appleAppAccountToken);
  }
  assert.equal(new Set(tokens).size, requests.length);
  assert.deepEqual(db.orders.map(order => order.appleAppAccountToken), tokens);
});

test('Apple IAP verification only fulfills the authenticated native user order', async (t) => {
  const db = {
    users: [
      { id: 7, profile: { membership: { tier: 'free', history: [] } } },
      { id: 8, profile: { membership: { tier: 'free', history: [] } } },
    ],
    orders: [
      {
        id: 'ORD-IAP-OWN', userId: 7, productType: 'membership', productId: 'v1',
        amount: 18, paymentProvider: 'apple-iap', status: 'pending', meta: { tier: 'v1', months: 1 },
        appleAppAccountToken: '11111111-1111-4111-8111-111111111111',
      },
      {
        id: 'ORD-IAP-OTHER', userId: 8, productType: 'membership', productId: 'v1',
        amount: 18, paymentProvider: 'apple-iap', status: 'pending', meta: { tier: 'v1', months: 1 },
        appleAppAccountToken: '22222222-2222-4222-8222-222222222222',
      },
      {
        id: 'ORD-IAP-WRONG-PROVIDER', userId: 7, productType: 'membership', productId: 'v1',
        amount: 18, paymentProvider: 'alipay', status: 'pending', meta: { tier: 'v1', months: 1 },
      },
    ],
    audit: [],
  };
  let verifierCalls = 0;
  const verifyAppleTransaction = async () => {
    verifierCalls += 1;
    return {
      environment: 'Sandbox',
      verificationMode: 'apple-signed-jws',
      transaction: {
        bundleId: 'com.qwish.petparadise',
        environment: 'Sandbox',
        productId: 'com.qwish.membership.v1',
        transactionId: 'apple-tx-owner-1',
        originalTransactionId: 'apple-original-owner-1',
        appAccountToken: '11111111-1111-4111-8111-111111111111',
        purchaseDate: 1770000000000,
        signedDate: 1770000000100,
      },
    };
  };
  const base = await startAppleIapApp(
    t,
    db,
    { owner_token: 7, other_token: 8 },
    verifyAppleTransaction,
  );

  const payload = {
    productId: 'com.qwish.membership.v1',
    transactionId: 'apple-tx-owner-1',
    originalTransactionId: 'apple-original-owner-1',
    signedTransactionInfo: 'header.payload.signature',
  };

  const unauthenticated = await postAppleIap(base, { ...payload, orderId: 'ORD-IAP-OWN' });
  assert.equal(unauthenticated.status, 401);

  const anotherUsersOrder = await postAppleIap(base, { ...payload, orderId: 'ORD-IAP-OTHER' }, 'owner_token');
  assert.equal(anotherUsersOrder.status, 404);
  assert.equal(anotherUsersOrder.body.error, 'order not found');

  const wrongProvider = await postAppleIap(base, { ...payload, orderId: 'ORD-IAP-WRONG-PROVIDER' }, 'owner_token');
  assert.equal(wrongProvider.status, 400);
  assert.equal(wrongProvider.body.error, 'order payment provider mismatch');
  assert.equal(verifierCalls, 0, 'rejected orders must not call the Apple verifier');

  const fulfilled = await postAppleIap(base, { ...payload, orderId: 'ORD-IAP-OWN' }, 'owner_token');
  assert.equal(fulfilled.status, 200, JSON.stringify(fulfilled.body));
  assert.equal(fulfilled.body.order.status, 'paid');
  assert.equal(verifierCalls, 1);
  assert.equal(db.orders[0].status, 'paid');
  assert.equal(db.orders[0].appleTransactionId, 'apple-tx-owner-1');
  assert.match(db.orders[0].appleSignedTransactionSha256, /^[a-f0-9]{64}$/);
  assert.equal(db.orders[0].appleSignedTransactionInfo, undefined);
  assert.equal(db.users[0].profile.membership.tier, 'v1');
  assert.equal(db.users[1].profile.membership.tier, 'free');
  assert.equal(db.orders[1].status, 'pending');
  assert.equal(db.orders[2].status, 'pending');

  const expiresAt = db.users[0].profile.membership.expiresAt;
  const idempotent = await postAppleIap(base, { ...payload, orderId: 'ORD-IAP-OWN' }, 'owner_token');
  assert.equal(idempotent.status, 200, JSON.stringify(idempotent.body));
  assert.equal(idempotent.body.alreadyPaid, true);
  assert.equal(verifierCalls, 2);
  assert.equal(db.users[0].profile.membership.expiresAt, expiresAt);

  const restored = await postAppleIap(base, payload, 'owner_token');
  assert.equal(restored.status, 200, JSON.stringify(restored.body));
  assert.equal(restored.body.alreadyPaid, true);
  assert.equal(restored.body.orderId, 'ORD-IAP-OWN');
  assert.equal(verifierCalls, 3);

  const crossUserRestore = await postAppleIap(base, payload, 'other_token');
  assert.equal(crossUserRestore.status, 404);
  assert.equal(crossUserRestore.body.error, 'order not found');
  assert.equal(verifierCalls, 4);
});

test('Apple Server Notifications V2 refunds and reinstates entitlements idempotently', async (t) => {
  const now = Date.now();
  const originalExpiry = new Date(now + 60 * 24 * 3600 * 1000).toISOString();
  const appAccountToken = '33333333-3333-4333-8333-333333333333';
  const db = {
    users: [{
      id: 7,
      profile: {
        membership: {
          tier: 'v1',
          expiresAt: originalExpiry,
          autoRenew: false,
          history: [{ orderId: 'ORD-IAP-REFUND', tier: 'v1', daysGranted: 30 }],
        },
      },
    }],
    orders: [{
      id: 'ORD-IAP-REFUND',
      userId: 7,
      productType: 'membership',
      productId: 'v1',
      amount: 18,
      paymentProvider: 'apple-iap',
      providerOrderId: 'apple-refund-tx-1',
      appleTransactionId: 'apple-refund-tx-1',
      appleOriginalTransactionId: 'apple-refund-original-1',
      appleAppAccountToken: appAccountToken,
      status: 'paid',
      meta: { tier: 'v1', months: 1 },
    }],
    audit: [],
  };
  let notificationType = 'REFUND';
  let notificationUUID = 'notification-refund-1';
  const verifyAppleNotification = async () => ({
    environment: 'Sandbox',
    notification: {
      notificationType,
      notificationUUID,
      signedDate: now,
      data: { environment: 'Sandbox', signedTransactionInfo: 'inner.header.signature' },
    },
  });
  const verifyAppleTransaction = async () => ({
    environment: 'Sandbox',
    verificationMode: 'apple-signed-jws',
    transaction: {
      productId: 'com.qwish.membership.v1',
      transactionId: 'apple-refund-tx-1',
      originalTransactionId: 'apple-refund-original-1',
      appAccountToken,
      environment: 'Sandbox',
      revocationDate: now,
      revocationReason: 1,
    },
  });
  const base = await startAppleIapApp(
    t,
    db,
    {},
    verifyAppleTransaction,
    verifyAppleNotification,
  );

  const missingPayload = await fetch(`${base}/api/payment/callback/apple-server-notifications-v2`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  });
  assert.equal(missingPayload.status, 400);

  const refunded = await postAppleNotification(base, 'outer.header.signature');
  assert.equal(refunded.status, 200, JSON.stringify(refunded.body));
  assert.equal(refunded.body.action, 'entitlement-refunded');
  assert.equal(db.orders[0].status, 'refunded');
  assert.ok(new Date(db.users[0].profile.membership.expiresAt).getTime() < new Date(originalExpiry).getTime());
  const refundedExpiry = db.users[0].profile.membership.expiresAt;

  const duplicate = await postAppleNotification(base, 'outer.header.signature');
  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.body.duplicate, true);
  assert.equal(db.users[0].profile.membership.expiresAt, refundedExpiry);

  notificationType = 'REFUND_REVERSED';
  notificationUUID = 'notification-refund-reversed-1';
  const reinstated = await postAppleNotification(base, 'outer.reversed.signature');
  assert.equal(reinstated.status, 200, JSON.stringify(reinstated.body));
  assert.equal(reinstated.body.action, 'entitlement-reinstated');
  assert.equal(db.orders[0].status, 'paid');
  assert.equal(db.users[0].profile.membership.expiresAt, originalExpiry);
  assert.equal(db.appleIapNotifications.length, 2);
  assert.equal(db.audit.filter(item => item.type === 'apple-iap-notification-v2').length, 2);
});

test('legacy payment callback notes do not imply active fake-signature production routes', async () => {
  const callbacks = await readFile(new URL('../server/routes/payment-callbacks.mjs', import.meta.url), 'utf8');
  const index = await readFile(new URL('../server/index.mjs', import.meta.url), 'utf8');
  const activeCallbackCode = callbacks
    .split('\n')
    .filter(line => !line.trimStart().startsWith('//'))
    .join('\n');

  assert.doesNotMatch(callbacks.slice(0, 1400), /验签（STUB|TODO 接入对应 SDK|本文件\*\*独占\*\*回调入口/);
  assert.doesNotMatch(activeCallbackCode, /app\.post\('\/api\/payment\/callback\/wechat'/);
  assert.doesNotMatch(activeCallbackCode, /app\.post\('\/api\/payment\/callback\/alipay'/);
  assert.match(activeCallbackCode, /app\.post\('\/api\/payment\/callback\/apple-iap'/);
  assert.doesNotMatch(index, /运维需删 stub|优先命中 payment-callbacks 的 stub|生产启用前运维需删 stub/);
  assert.match(index, /微信同路径假验签 callback[\s\S]{0,80}已退役且不再注册/);
  assert.match(index, /支付宝同路径假验签 callback[\s\S]{0,80}已退役且不再注册/);
});
