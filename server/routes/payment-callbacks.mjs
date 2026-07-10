// server/routes/payment-callbacks.mjs
// v1.3.45 支付回调框架（韩明 Agent B-P0-1 / 2026-05-24）
// v1.8.x 上线清理：微信/支付宝假验签 callback 已退役且不再注册。
//
// 三个 provider 各一条 payment endpoint：
//   POST /api/payment/callback/wechat     -> payment-wechat.mjs 真实验签独占
//   POST /api/payment/callback/alipay     -> payment-alipay.mjs 真实验签独占
//   POST /api/payment/callback/apple-iap  -> 原生 App Bearer 鉴权 + Apple StoreKit 2 JWS 验签
//
// 通用流程：
//   1. 微信/支付宝接收 provider 通知；Apple 接收已登录原生客户端的签名交易
//   2. 验签 / JWS 校验（生产路径必须 fail-closed，不能用假验签兜底）
//   3. 查 db.orders 找对应订单
//   4. update status='paid' + paidAt + providerOrderId
//   5. 发放用户权益（会员加期 / 装备入库）
//   6. 写 audit log
//   7. 按 provider 协议返回成功响应（微信要 XML / 支付宝要 success 字符串）
//
// PM 在 server/index.mjs 加：
//   import { registerPaymentCallbackRoutes } from './routes/payment-callbacks.mjs';
//   registerPaymentCallbackRoutes(app, { loadDb, mutateDb, requireNativeAuth });
//
// 注意：provider 回调与原生 Bearer 请求均不依赖浏览器 CSRF token；Apple 路径必须
// 始终经过 requireNativeAuth，不能把 CSRF 豁免误当成身份认证。
//
// 本文件只注册 Apple IAP 和健康检查；orders 真值源在 db.orders[]。

import { createHash } from 'node:crypto';
import { getProviderRawConfig } from '../store/payment-providers.mjs';
import {
  appleIapVerificationConfig,
  verifyAppleSignedNotification,
  verifyAppleSignedTransaction,
} from '../store/apple-iap-verifier.mjs';

// ============================================================================
// 退役假验签函数 —— 仅保留为历史回滚/防误用守卫，不注册生产路由
// ============================================================================

/**
 * 微信支付 v3 验签
 * 真实做法：
 *   - header: Wechatpay-Timestamp / Wechatpay-Nonce / Wechatpay-Signature / Wechatpay-Serial
 *   - 用平台证书公钥 RSA-SHA256 验签 timestamp + nonce + body
 *   - SDK: wechatpay-node-v3 .verifySignature()
 *
 * @returns {boolean} STUB 永远返回 true，但若关键字段缺失返回 false（防止
 *   攻击者随便 POST 任意 body 就触发订单完成）。等 NG 提供 mchKey + 平台
 *   证书后接入 wechatpay-node-v3 SDK。
 */
function verifyWechatSignatureStub(headers, body, providerCfg) {
  if (!providerCfg || !providerCfg.enabled) return false;
  // 至少要有 mchId 和 apiV3Key 才允许处理（沙箱也需要）
  if (!providerCfg.config?.mchId) return false;
  // v1.7.x 安全治本（NG 后端 A）：env 互斥守卫 —— 真支付配了 key 时绝不让 STUB 假验签通过。
  //   原 STUB 永远 return true 是安全漏洞：攻击者随便 POST 即可触发订单完成。
  //   env 名以 payment-wechat.mjs 真实现为权威：WECHAT_PAY_ENABLED=true 或配了真 APIv3 密钥
  //   （WECHAT_PAY_API_V3_KEY）即视为已接真实现，此 STUB 必须失效（return false），由真验签独占；
  //   否则两条路径并存会被先匹配的 STUB 短路。
  if (String(process.env.WECHAT_PAY_ENABLED || '').toLowerCase() === 'true' || process.env.WECHAT_PAY_API_V3_KEY) {
    console.error('[payment-callback-wechat] STUB 验签被禁用：检测到真微信支付配置（WECHAT_PAY_ENABLED / WECHAT_PAY_API_V3_KEY），应走真实现 payment-wechat.mjs');
    return false;
  }
  // STUB：真签名校验在 SDK 接入后做（仅 dev/sandbox 未配真 key 时兜底）
  return true;
}

/**
 * 支付宝 RSA2 验签
 * 真实做法：sortBy(key) → urlencode → RSA2 with alipayPublicKey
 * SDK: alipay-sdk .checkNotifySign(params)
 */
function verifyAlipaySignatureStub(body, providerCfg) {
  if (!providerCfg || !providerCfg.enabled) return false;
  if (!providerCfg.config?.appId) return false;
  // v1.7.x 安全治本（NG 后端 A）：env 互斥守卫 —— 配了支付宝真配置时禁用 STUB 假验签。
  //   env 名以 payment-alipay.mjs 真实现为权威：ALIPAY_ENABLED=true 或配了真应用私钥
  //   （ALIPAY_APP_PRIVATE_KEY）即视为已接真实现，STUB 必须失效。
  if (String(process.env.ALIPAY_ENABLED || '').toLowerCase() === 'true' || process.env.ALIPAY_APP_PRIVATE_KEY) {
    console.error('[payment-callback-alipay] STUB 验签被禁用：检测到真支付宝配置（ALIPAY_ENABLED / ALIPAY_APP_PRIVATE_KEY），应走真实现 payment-alipay.mjs');
    return false;
  }
  return true;
}

// ============================================================================
// 业务侧通用：标 order 为 paid + 发权益
// ============================================================================

function findUserById(db, userId) {
  if (!db || !Array.isArray(db.users)) return null;
  return db.users.find(u => String(u.id) === String(userId)) || null;
}

const APPLE_IAP_PRODUCT_IDS = {
  membership: {
    v1: 'com.qwish.membership.v1',
    v2: 'com.qwish.membership.v2',
    v3: 'com.qwish.membership.v3',
  },
  renameCard: 'com.qwish.item.rename_card',
  coinPackPrefix: 'com.qwish.coin_pack.',
  starSetPrefix: 'com.qwish.starshop.set.',
};
const PROVIDER_ORDER_ID_MAX_LENGTH = 128;
const APPLE_IAP_SIGNED_TRANSACTION_MAX_LENGTH = 20000;

function appleIapProductIdForOrder(order) {
  if (!order || typeof order !== 'object') return '';
  const type = String(order.productType || '').toLowerCase();
  if (type === 'membership') {
    const tier = String(order.meta?.tier || order.productId || '').toLowerCase();
    return APPLE_IAP_PRODUCT_IDS.membership[tier] || '';
  }
  if (type === 'rename-card') return APPLE_IAP_PRODUCT_IDS.renameCard;
  if (type === 'coin-topup') {
    const qty = Math.floor(Number(order.meta?.qty || order.amount || 0));
    return qty > 0 ? `${APPLE_IAP_PRODUCT_IDS.coinPackPrefix}${qty}` : '';
  }
  if (type === 'set') {
    const setId = String(order.productId || order.meta?.setId || '').toLowerCase();
    const suffix = setId.replace(/^star-shop-/, '').replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '');
    return suffix ? `${APPLE_IAP_PRODUCT_IDS.starSetPrefix}${suffix}` : '';
  }
  return '';
}

function orderProviderToken(o) {
  return [
    o?.providerOrderId,
    o?.providerTransactionId,
    o?.appleTransactionId,
  ].map(v => String(v || '').trim()).filter(Boolean);
}

function findProviderOrderReuse(db, providerOrderId, currentOrderId) {
  const token = String(providerOrderId || '').trim();
  if (!token || !Array.isArray(db?.orders)) return null;
  return db.orders.find(o =>
    String(o.id) !== String(currentOrderId) &&
    orderProviderToken(o).includes(token)
  ) || null;
}

function normalizeProviderOrderId(providerOrderId) {
  const normalized = String(providerOrderId || '').trim();
  if (!normalized) return '';
  if (normalized.length > PROVIDER_ORDER_ID_MAX_LENGTH) return null;
  return normalized;
}

function normalizeAppleIapVerificationMetadata(body = {}) {
  const productId = String(body.productId || '').trim();
  const transactionId = String(body.transactionId || '').trim();
  const originalTransactionId = String(body.originalTransactionId || '').trim();
  const signedTransactionInfo = String(body.signedTransactionInfo || '').trim();
  const errors = [
    !productId ? 'productId required' : '',
    !transactionId ? 'transactionId required' : '',
    !originalTransactionId ? 'originalTransactionId required' : '',
    !signedTransactionInfo ? 'signedTransactionInfo required' : '',
    productId.length > PROVIDER_ORDER_ID_MAX_LENGTH ? 'productId too long' : '',
    transactionId.length > PROVIDER_ORDER_ID_MAX_LENGTH ? 'transactionId too long' : '',
    originalTransactionId.length > PROVIDER_ORDER_ID_MAX_LENGTH ? 'originalTransactionId too long' : '',
    signedTransactionInfo.length > APPLE_IAP_SIGNED_TRANSACTION_MAX_LENGTH ? 'signedTransactionInfo too long' : '',
  ].filter(Boolean);
  return {
    ok: errors.length === 0,
    productId,
    transactionId,
    originalTransactionId,
    signedTransactionInfo,
    errors,
  };
}

function validateAppleSignedTransactionForOrder(transaction, order, clientMetadata, options = {}) {
  const expectedProductId = appleIapProductIdForOrder(order);
  const productId = String(transaction?.productId || '').trim();
  const transactionId = String(transaction?.transactionId || '').trim();
  const originalTransactionId = String(transaction?.originalTransactionId || '').trim();
  const signedAccountToken = String(transaction?.appAccountToken || '').trim().toLowerCase();
  const orderAccountToken = String(order?.appleAppAccountToken || '').trim().toLowerCase();

  if (!expectedProductId) return { ok: false, reason: 'product-not-configured' };
  if (!transactionId || normalizeProviderOrderId(transactionId) === null) {
    return { ok: false, reason: 'transaction-id-invalid' };
  }
  if (transaction?.revocationDate != null && options.allowRevoked !== true) {
    return { ok: false, reason: 'transaction-revoked' };
  }
  if (productId !== expectedProductId || clientMetadata.productId !== productId) {
    return { ok: false, reason: 'product-mismatch', expectedProductId, productId };
  }
  if (clientMetadata.transactionId !== transactionId
      || clientMetadata.originalTransactionId !== originalTransactionId) {
    return {
      ok: false,
      reason: 'transaction-mismatch',
      transactionId,
      originalTransactionId,
    };
  }
  if (!orderAccountToken || signedAccountToken !== orderAccountToken) {
    return { ok: false, reason: 'app-account-token-mismatch' };
  }
  return {
    ok: true,
    expectedProductId,
    productId,
    transactionId,
    originalTransactionId,
    appAccountToken: signedAccountToken,
  };
}

/**
 * 真实把订单标 paid 并发权益。本函数必须在 mutateDb 回调内调用。
 * @returns { ok: bool, status: string, orderId?: string }
 */
async function fulfillOrderInline(db, orderId, providerOrderId, providerId) {
  if (!Array.isArray(db.orders)) db.orders = [];
  const normalizedProviderOrderId = normalizeProviderOrderId(providerOrderId);
  if (normalizedProviderOrderId === null) {
    return { ok: false, reason: 'provider-order-id-too-long' };
  }
  const o = db.orders.find(x => String(x.id) === String(orderId));
  if (!o) return { ok: false, reason: 'order-not-found' };
  if (o.status === 'paid') return { ok: true, status: 'already-paid', orderId: o.id };
  if (o.status === 'refunded') return { ok: false, reason: 'order-already-refunded' };
  const reused = findProviderOrderReuse(db, normalizedProviderOrderId, orderId);
  if (reused) {
    return { ok: false, reason: 'provider-order-id-reused', existingOrderId: reused.id };
  }

  o.status = 'paid';
  o.paidAt = new Date().toISOString();
  if (normalizedProviderOrderId) o.providerOrderId = normalizedProviderOrderId;
  if (providerId) o.paymentProvider = providerId;

  if (o.productType === 'membership') {
    const u = findUserById(db, o.userId);
    if (u) {
      if (!u.profile || typeof u.profile !== 'object') u.profile = {};
      let m = u.profile.membership || u.membership;
      if (!m || typeof m !== 'object') {
        m = { tier: 'free', expiresAt: null, autoRenew: false, purchasedAt: null, history: [] };
      }
      if (!Array.isArray(m.history)) m.history = [];
      const tier = String(o.meta?.tier || '').toLowerCase();
      const months = Math.floor(Number(o.meta?.months || 1)) || 1;
      if (['v1', 'v2', 'v3'].includes(tier)) {
        const now = Date.now();
        const currentExp = m.expiresAt ? new Date(m.expiresAt).getTime() : 0;
        const isPaidActive = ['v1', 'v2', 'v3'].includes(m.tier) && currentExp > now;
        const base = isPaidActive ? currentExp : now;
        const MONTH_MS = 30 * 24 * 3600 * 1000;
        m.tier = tier;
        m.expiresAt = new Date(base + months * MONTH_MS).toISOString();
        m.purchasedAt = new Date(now).toISOString();
        m.history.push({
          tier, paidAmount: Number(o.amount || 0),
          paidAt: m.purchasedAt, daysGranted: months * 30,
          orderId: o.id,
        });
        if (m.history.length > 50) m.history = m.history.slice(-50);
        u.profile.membership = m;
        u.membership = m;
      }
    }
  } else if (o.productType === 'set') {
    const mintFn = globalThis._starShopMintSet;
    if (typeof mintFn === 'function') {
      await mintFn(db, o);
    }
  } else if (o.productType === 'rename-card') {
    const mintFn = globalThis._renameCardMint;
    if (typeof mintFn === 'function') {
      await mintFn(db, o);
    }
  } else if (o.productType === 'coin-topup') {
    const mintFn = globalThis._coinTopupMint;
    if (typeof mintFn === 'function') {
      await mintFn(db, o);
    }
  }

  db.audit = Array.isArray(db.audit) ? db.audit : [];
  db.audit.push({
    at: o.paidAt,
    type: 'payment-callback-fulfill',
    orderId: o.id,
    userId: o.userId,
    amount: o.amount,
    paymentProvider: o.paymentProvider,
    providerOrderId: o.providerOrderId,
    productType: o.productType,
    mode: 'provider-verified',
  });

  return { ok: true, status: 'paid', orderId: o.id };
}

function reverseAppleIapEntitlement(db, order, reversedAt) {
  const user = findUserById(db, order.userId);
  const result = { kind: order.productType, removed: 0, unrecovered: 0 };
  if (!user) return { ...result, error: 'user-not-found' };

  if (order.productType === 'membership') {
    const membership = user.profile?.membership || user.membership;
    const months = Math.max(1, Math.floor(Number(order.meta?.months || 1)) || 1);
    const durationMs = months * 30 * 24 * 3600 * 1000;
    const currentExpiry = new Date(membership?.expiresAt || 0).getTime();
    if (membership && Number.isFinite(currentExpiry) && currentExpiry > 0) {
      const reducedExpiry = currentExpiry - durationMs;
      if (reducedExpiry <= Date.now()) {
        membership.tier = 'free';
        membership.expiresAt = null;
        membership.autoRenew = false;
      } else {
        membership.expiresAt = new Date(reducedExpiry).toISOString();
      }
      const history = Array.isArray(membership.history) ? membership.history : [];
      const entry = history.find(item => String(item?.orderId || '') === String(order.id));
      if (entry) {
        entry.refundedAt = reversedAt;
        entry.refunded = true;
      }
      user.membership = membership;
      if (user.profile) user.profile.membership = membership;
      result.removed = months * 30;
    }
  } else if (order.productType === 'coin-topup') {
    const quantity = Math.max(1, Math.floor(Number(order.meta?.mintedQty || order.meta?.qty || 0)) || 1);
    const available = Math.max(0, Number(user.coins || 0));
    const removed = Math.min(available, quantity);
    user.coins = available - removed;
    result.removed = removed;
    result.unrecovered = quantity - removed;
    order.meta = { ...(order.meta || {}), granted: false };
  } else if (order.productType === 'rename-card') {
    const quantity = Math.max(1, Math.floor(Number(order.meta?.mintedQty || order.meta?.qty || 1)) || 1);
    const bag = Array.isArray(user.bag) ? user.bag : [];
    const isRenameCard = item => item && (item.name === 'rename-card' || Number(item.id) === 251);
    const card = bag.find(isRenameCard);
    const available = Math.max(0, Number(card?.qty || 0));
    const removed = Math.min(available, quantity);
    if (card) card.qty = available - removed;
    user.bag = bag.filter(item => !(isRenameCard(item) && Number(item.qty || 0) <= 0));
    result.removed = removed;
    result.unrecovered = quantity - removed;
    order.meta = { ...(order.meta || {}), granted: false };
  } else if (order.productType === 'set') {
    const inventory = Array.isArray(user.equipmentInventory) ? user.equipmentInventory : [];
    const retained = inventory.filter(item => String(item?.sourceRefId || '') !== String(order.id));
    result.removed = inventory.length - retained.length;
    user.equipmentInventory = retained;
    order.meta = { ...(order.meta || {}), granted: false, mintedItemIds: [] };
  }

  order.meta = {
    ...(order.meta || {}),
    appleEntitlementReversedAt: reversedAt,
    appleEntitlementReversal: result,
  };
  return result;
}

// ============================================================================
// 主注册函数
// ============================================================================
export function registerPaymentCallbackRoutes(app, deps = {}) {
  const {
    loadDb,
    mutateDb,
    requireNativeAuth,
    verifyAppleTransaction = verifyAppleSignedTransaction,
    verifyAppleNotification = verifyAppleSignedNotification,
  } = deps;
  if (!loadDb || !mutateDb || !requireNativeAuth) {
    throw new Error('[payment-callbacks] registerPaymentCallbackRoutes 需要 { loadDb, mutateDb, requireNativeAuth }');
  }

  // ============================================================================
  // v1.5.2 韩明（Sprint B-2 P0）：生产已接 payment-wechat.mjs / payment-alipay.mjs 真实现
  // 下面两条 stub callback 路由退役（保留代码以便回滚 dev/sandbox 调试场景）
  // ============================================================================
  //
  // 微信支付回调 —— STUB（已退役，真实现在 server/routes/payment-wechat.mjs）
  // app.post('/api/payment/callback/wechat', async (req, res) => {
  //   try {
  //     const db = await loadDb();
  //     const providerCfg = getProviderRawConfig(db, 'wechat');
  //     if (!verifyWechatSignatureStub(req.headers, req.body, providerCfg)) {
  //       return res.status(401).json({ code: 'FAIL', message: 'sign verify failed' });
  //     }
  //     const body = req.body || {};
  //     const orderId = body.out_trade_no || body.orderId;
  //     const providerOrderId = body.transaction_id || body.providerOrderId || null;
  //     if (!orderId) {
  //       return res.status(400).json({ code: 'FAIL', message: 'missing out_trade_no' });
  //     }
  //     const result = await mutateDb(async (d) =>
  //       fulfillOrderInline(d, orderId, providerOrderId, 'wechat'));
  //     if (!result.ok) {
  //       return res.status(404).json({ code: 'FAIL', message: result.reason || 'fulfill failed' });
  //     }
  //     res.json({ code: 'SUCCESS', message: 'OK', orderId: result.orderId });
  //   } catch (err) {
  //     console.error('[payment-callback-wechat]', err);
  //     res.status(500).json({ code: 'FAIL', message: err.message });
  //   }
  // });
  //
  // 支付宝回调 —— STUB（已退役，真实现在 server/routes/payment-alipay.mjs，林墨独占）
  // app.post('/api/payment/callback/alipay', async (req, res) => {
  //   try {
  //     const db = await loadDb();
  //     const providerCfg = getProviderRawConfig(db, 'alipay');
  //     if (!verifyAlipaySignatureStub(req.body, providerCfg)) {
  //       return res.status(401).send('fail');
  //     }
  //     const body = req.body || {};
  //     const orderId = body.out_trade_no || body.orderId;
  //     const providerOrderId = body.trade_no || body.providerOrderId || null;
  //     const tradeStatus = body.trade_status || 'TRADE_SUCCESS';
  //     if (!orderId) return res.status(400).send('fail');
  //     if (tradeStatus !== 'TRADE_SUCCESS' && tradeStatus !== 'TRADE_FINISHED') {
  //       return res.send('success');
  //     }
  //     const result = await mutateDb(async (d) =>
  //       fulfillOrderInline(d, orderId, providerOrderId, 'alipay'));
  //     if (!result.ok) return res.status(404).send('fail');
  //     res.send('success');
  //   } catch (err) {
  //     console.error('[payment-callback-alipay]', err);
  //     res.status(500).send('fail');
  //   }
  // });

  // ============================================================================
  // Apple IAP StoreKit 2 JWS 验证
  // ============================================================================
  // Apple 官方 App Store Server Library 校验证书链、Bundle ID 与 StoreKit 环境。
  // 每个 Apple 订单还带 appAccountToken UUID，并由 Apple 写入签名交易，防止跨订单兑换。
  //
  // 客户端 POST body:
  //   {
  //     orderId?: <db.orders[].id; omitted when reconciling an unfinished/restored transaction>,
  //     productId: <StoreKit 2 Transaction.productID>,
  //     transactionId: <StoreKit 2 Transaction.id>,
  //     originalTransactionId: <StoreKit 2 Transaction.originalID>,
  //     signedTransactionInfo: <StoreKit 2 VerificationResult.jwsRepresentation>
  //   }
  app.post('/api/payment/callback/apple-iap', requireNativeAuth, async (req, res) => {
    try {
      const requestedOrderId = String(req.body?.orderId || '').trim();
      const clientMetadata = normalizeAppleIapVerificationMetadata(req.body || {});
      if (!clientMetadata.ok) {
        return res.status(400).json({
          ok: false,
          error: 'apple transaction metadata invalid',
          errors: clientMetadata.errors,
        });
      }

      const authenticatedUserId = req.__apiTokenAuth?.userId;
      let currentOrder = null;
      if (requestedOrderId) {
        const currentDb = await loadDb();
        currentOrder = Array.isArray(currentDb?.orders)
          ? currentDb.orders.find(x => String(x.id) === requestedOrderId)
          : null;
        // Return the same 404 for a missing order and another user's order to avoid enumeration.
        if (!currentOrder || String(currentOrder.userId) !== String(authenticatedUserId)) {
          return res.status(404).json({ ok: false, error: 'order not found' });
        }
        if (String(currentOrder.paymentProvider || '') !== 'apple-iap') {
          return res.status(400).json({ ok: false, error: 'order payment provider mismatch' });
        }
        if (!currentOrder.appleAppAccountToken) {
          return res.status(409).json({ ok: false, error: 'apple order must be recreated' });
        }
      }

      const verified = await verifyAppleTransaction(clientMetadata.signedTransactionInfo);
      if (!currentOrder) {
        const signedAccountToken = String(verified.transaction?.appAccountToken || '').trim().toLowerCase();
        const currentDb = await loadDb();
        currentOrder = Array.isArray(currentDb?.orders)
          ? currentDb.orders.find(order =>
            String(order.userId) === String(authenticatedUserId)
            && String(order.paymentProvider || '') === 'apple-iap'
            && String(order.appleAppAccountToken || '').trim().toLowerCase() === signedAccountToken
          )
          : null;
        if (!signedAccountToken || !currentOrder) {
          return res.status(404).json({ ok: false, error: 'order not found' });
        }
      }
      const resolvedOrderId = String(currentOrder.id);
      const transactionCheck = validateAppleSignedTransactionForOrder(
        verified.transaction,
        currentOrder,
        clientMetadata,
      );
      if (!transactionCheck.ok) {
        const errorByReason = {
          'product-not-configured': 'apple product id not configured for order',
          'transaction-id-invalid': 'apple transaction id invalid',
          'transaction-revoked': 'apple transaction revoked',
          'product-mismatch': 'apple product mismatch',
          'transaction-mismatch': 'apple transaction mismatch',
          'app-account-token-mismatch': 'apple app account token mismatch',
        };
        return res.status(400).json({
          ok: false,
          error: errorByReason[transactionCheck.reason] || 'apple transaction mismatch',
          expectedProductId: transactionCheck.expectedProductId,
          productId: transactionCheck.productId,
        });
      }
      const usedEnv = String(verified.environment || '').toLowerCase();

      // Recheck ownership and order binding inside the mutation before granting entitlements.
      const out = await mutateDb(async (db) => {
        if (!Array.isArray(db.orders)) db.orders = [];
        const order = db.orders.find(x => String(x.id) === resolvedOrderId);
        if (!order || String(order.userId) !== String(authenticatedUserId)) {
          throw Object.assign(new Error('order-not-found'), { status: 404 });
        }
        if (String(order.paymentProvider || '') !== 'apple-iap') {
          throw Object.assign(new Error('order payment provider mismatch'), { status: 400 });
        }
        if (String(order.appleAppAccountToken || '').toLowerCase() !== transactionCheck.appAccountToken
            || appleIapProductIdForOrder(order) !== transactionCheck.expectedProductId) {
          throw Object.assign(new Error('apple order changed during verification'), { status: 409 });
        }
        if (order.status === 'paid') {
          if (String(order.appleTransactionId || '') === transactionCheck.transactionId) {
            return { alreadyPaid: true, orderId: order.id, ...transactionCheck };
          }
          return { paidWithDifferentTransaction: true };
        }
        const { transactionId, productId, originalTransactionId, expectedProductId } = transactionCheck;
        const replayed = db.orders.find(o => String(o.appleTransactionId || '') === transactionId);
        if (replayed && String(replayed.id) !== resolvedOrderId) {
          return { duplicate: true };
        }
        const fulfilled = await fulfillOrderInline(db, resolvedOrderId, transactionId, 'apple-iap');
        if (!fulfilled.ok) {
          if (fulfilled.reason === 'provider-order-id-reused') {
            return { duplicate: true };
          }
          throw Object.assign(new Error(fulfilled.reason || 'fulfill failed'), { status: 404 });
        }
        order.appleTransactionId = transactionId;
        order.appleOriginalTransactionId = originalTransactionId;
        order.appleProductId = productId;
        order.appleExpectedProductId = expectedProductId;
        order.appleClientProductId = clientMetadata.productId;
        order.appleClientTransactionId = clientMetadata.transactionId;
        order.appleSignedTransactionSha256 = createHash('sha256')
          .update(clientMetadata.signedTransactionInfo)
          .digest('hex');
        order.appleEnv = usedEnv;
        order.appleVerificationMode = verified.verificationMode || 'apple-signed-jws';
        order.appleSignedDate = verified.transaction?.signedDate || null;
        order.applePurchaseDate = verified.transaction?.purchaseDate || null;
        order.appleVerifiedAt = new Date().toISOString();
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: 'iap.verified',
          orderId: resolvedOrderId, transactionId, productId, env: usedEnv,
          verificationMode: order.appleVerificationMode,
          alreadyPaid: fulfilled.status === 'already-paid',
        });
        return {
          alreadyPaid: fulfilled.status === 'already-paid',
          orderId: fulfilled.orderId,
          transactionId, productId,
        };
      });

      if (out.duplicate) {
        return res.status(409).json({ ok: false, error: 'apple transaction already fulfilled' });
      }
      if (out.paidWithDifferentTransaction) {
        return res.status(409).json({ ok: false, error: 'order already paid with another transaction' });
      }
      if (out.alreadyPaid) {
        return res.json({
          ok: true, alreadyPaid: true,
          orderId: out.orderId, transactionId: out.transactionId, env: usedEnv,
        });
      }
      res.json({
        ok: true,
        order: { id: out.orderId, status: 'paid' },
        transactionId: out.transactionId,
        productId: out.productId,
        env: usedEnv,
      });
    } catch (err) {
      console.error('[payment-callback-apple-iap]', {
        message: err?.message,
        code: err?.code,
        attempts: err?.attempts,
      });
      const status = Number(err?.status) || 500;
      const error = status >= 500 ? 'Apple IAP verification unavailable' : err.message;
      return res.status(status).json({ ok: false, error, ...(err?.code ? { code: err.code } : {}) });
    }
  });

  // App Store Server Notifications V2. This endpoint is server-to-server and
  // intentionally has no user auth; the Apple JWS certificate chain is mandatory.
  app.post('/api/payment/callback/apple-server-notifications-v2', async (req, res) => {
    try {
      const signedPayload = String(req.body?.signedPayload || '').trim();
      if (!signedPayload) return res.status(400).json({ ok: false, error: 'signedPayload required' });
      if (signedPayload.length > 100000) {
        return res.status(400).json({ ok: false, error: 'signedPayload too long' });
      }

      const verifiedEnvelope = await verifyAppleNotification(signedPayload);
      const notification = verifiedEnvelope.notification || {};
      const notificationType = String(notification.notificationType || 'UNKNOWN');
      const notificationUUID = String(notification.notificationUUID || '').trim()
        || createHash('sha256').update(signedPayload).digest('hex');
      const signedTransactionInfo = String(notification.data?.signedTransactionInfo || '').trim();
      let verifiedTransaction = null;
      if (signedTransactionInfo) {
        verifiedTransaction = await verifyAppleTransaction(signedTransactionInfo);
        const envelopeEnvironment = String(verifiedEnvelope.environment || '').toLowerCase();
        const transactionEnvironment = String(verifiedTransaction.environment || '').toLowerCase();
        if (envelopeEnvironment && transactionEnvironment && envelopeEnvironment !== transactionEnvironment) {
          throw Object.assign(new Error('Apple notification environment mismatch'), { status: 400 });
        }
      }

      const result = await mutateDb(async (db) => {
        if (!Array.isArray(db.orders)) db.orders = [];
        if (!Array.isArray(db.appleIapNotifications)) db.appleIapNotifications = [];
        const prior = db.appleIapNotifications.find(item => item.notificationUUID === notificationUUID);
        if (prior) return { duplicate: true, action: prior.action || 'recorded' };

        const transaction = verifiedTransaction?.transaction || null;
        const transactionId = String(transaction?.transactionId || '').trim();
        const originalTransactionId = String(transaction?.originalTransactionId || '').trim();
        const order = transaction
          ? db.orders.find(candidate => {
            const ids = [
              candidate.appleTransactionId,
              candidate.appleOriginalTransactionId,
              candidate.providerOrderId,
            ].map(value => String(value || '').trim());
            return ids.includes(transactionId) || ids.includes(originalTransactionId);
          })
          : null;

        let action = 'recorded';
        let reversal = null;
        if (order && transaction) {
          const metadata = normalizeAppleIapVerificationMetadata({
            productId: transaction.productId,
            transactionId,
            originalTransactionId,
            signedTransactionInfo,
          });
          const transactionCheck = validateAppleSignedTransactionForOrder(
            transaction,
            order,
            metadata,
            { allowRevoked: ['REFUND', 'REVOKE', 'REFUND_REVERSED'].includes(notificationType) },
          );
          if (!metadata.ok || !transactionCheck.ok) {
            throw Object.assign(new Error('Apple notification transaction does not match order'), { status: 400 });
          }

          if (notificationType === 'REFUND' || notificationType === 'REVOKE') {
            if (order.status === 'refunded') {
              action = 'already-refunded';
            } else {
              const reversedAt = new Date(Number(transaction.revocationDate || notification.signedDate || Date.now())).toISOString();
              reversal = reverseAppleIapEntitlement(db, order, reversedAt);
              order.status = 'refunded';
              order.refundedAt = reversedAt;
              order.appleRevocationReason = transaction.revocationReason ?? null;
              order.appleRevocationType = transaction.revocationType ?? null;
              order.appleRefundNotificationUUID = notificationUUID;
              action = notificationType === 'REFUND' ? 'entitlement-refunded' : 'entitlement-revoked';
            }
          } else if (notificationType === 'REFUND_REVERSED') {
            if (order.status !== 'refunded') {
              action = 'refund-reversal-already-applied';
            } else {
              order.status = 'pending';
              order.refundedAt = null;
              order.meta = { ...(order.meta || {}), granted: false };
              const fulfilled = await fulfillOrderInline(db, order.id, transactionId, 'apple-iap');
              if (!fulfilled.ok) {
                throw Object.assign(new Error(fulfilled.reason || 'refund reversal fulfill failed'), { status: 500 });
              }
              order.appleRefundReversedAt = new Date(notification.signedDate || Date.now()).toISOString();
              order.appleRefundReversedNotificationUUID = notificationUUID;
              action = 'entitlement-reinstated';
            }
          }
        } else if (signedTransactionInfo) {
          action = 'unmatched-transaction';
        } else if (notificationType === 'TEST') {
          action = 'test-acknowledged';
        }

        const record = {
          notificationUUID,
          notificationType,
          subtype: notification.subtype || null,
          environment: verifiedEnvelope.environment || null,
          transactionId: transactionId || null,
          originalTransactionId: originalTransactionId || null,
          orderId: order?.id || null,
          action,
          reversal,
          signedPayloadSha256: createHash('sha256').update(signedPayload).digest('hex'),
          receivedAt: new Date().toISOString(),
        };
        db.appleIapNotifications.push(record);
        if (db.appleIapNotifications.length > 1000) {
          db.appleIapNotifications = db.appleIapNotifications.slice(-1000);
        }
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({ at: record.receivedAt, type: 'apple-iap-notification-v2', ...record });
        return { duplicate: false, action, orderId: order?.id || null };
      });

      return res.status(200).json({
        ok: true,
        notificationType,
        duplicate: result.duplicate,
        action: result.action,
        orderId: result.orderId || null,
      });
    } catch (err) {
      console.error('[apple-server-notifications-v2]', {
        message: err?.message,
        code: err?.code,
        attempts: err?.attempts,
      });
      const status = Number(err?.status) || 500;
      return res.status(status).json({
        ok: false,
        error: status >= 500 ? 'Apple notification verification unavailable' : err.message,
        ...(err?.code ? { code: err.code } : {}),
      });
    }
  });

  // 健康自检（无 auth —— provider 探测用）
  app.get('/api/payment/callback/_health', (req, res) => {
    const iapConfig = appleIapVerificationConfig();
    res.json({
      ok: true,
      module: 'payment-callbacks',
      version: '2.0.0',
      mode: 'mixed',
      providers: ['wechat', 'alipay', 'apple-iap'],
      providerStatus: {
        wechat: 'retired-see-payment-wechat.mjs',
        alipay: 'retired-see-payment-alipay.mjs',
        'apple-iap': iapConfig.ok ? 'live' : 'unconfigured',
      },
      appleIap: {
        verificationMode: 'apple-signed-jws',
        environment: iapConfig.environment,
        bundleId: iapConfig.bundleId,
        appAppleIdConfigured: Boolean(iapConfig.appAppleId),
        rootCertificateSource: iapConfig.rootCertificateSource,
        onlineChecks: iapConfig.enableOnlineChecks,
        errors: iapConfig.errors,
        serverNotificationsV2Path: '/api/payment/callback/apple-server-notifications-v2',
      },
      note: 'wechat/alipay use independent signed callbacks; apple-iap uses Apple StoreKit 2 signed JWS verification',
      registeredAt: new Date().toISOString(),
    });
  });
}

// 导出供其他模块调用
export const __internal = {
  fulfillOrderInline,
  appleIapProductIdForOrder,
  normalizeAppleIapVerificationMetadata,
  validateAppleSignedTransactionForOrder,
  reverseAppleIapEntitlement,
  findProviderOrderReuse,
  normalizeProviderOrderId,
};

export default registerPaymentCallbackRoutes;
