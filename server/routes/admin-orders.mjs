// server/routes/admin-orders.mjs
// v1.3.45 订单流水 + 支付配置 admin endpoints（韩明 Agent B-P0-1 / 2026-05-24）
//
// 三块能力：
//   1. 支付提供商配置 CRUD（GET/PATCH /api/admin/payment-providers）
//   2. 订单流水 admin 视图（GET/POST /api/admin/orders/...）
//   3. 退款入口（POST /api/admin/orders/:id/refund）—— 需要真实渠道退款凭证，再写 audit + 回滚用户权益
//   4. 手动标已付入口（POST /api/admin/orders/:id/mark-paid）—— 需要真实渠道付款凭证，再发放权益
//
// 数据模型 db.orders[] : {
//   id, userId, productType: 'membership'|'equipment',
//   productId, amount, currency, paymentProvider,
//   providerOrderId, status: 'pending'|'paid'|'refunded'|'failed',
//   meta: { tier?, months?, paymentEvidence?, refund? }, // 业务参数 + 付款/退款凭证
//   createdAt, paidAt?, refundedAt?, failedAt?,
//   note?, refundReason?,
// }
//
// PM 在 server/index.mjs 末尾 register 块加：
//   import { registerAdminOrdersRoutes } from './routes/admin-orders.mjs';
//   registerAdminOrdersRoutes(app, { requireAdmin, loadDb, mutateDb });
//
// 本文件**独占**，绝不写到 index.mjs / store/ / admin-extra.mjs。

import {
  PROVIDER_IDS,
  PROVIDER_META,
  ensureProvidersSeeded,
  publicProvidersView,
  mergeProviderConfig,
} from '../store/payment-providers.mjs';
// v1.5.0 林墨：退款时冲销已发分佣（顶部 static import 避免 mutateDb 同步回调内 dynamic import 异步性）
import { refundCommissionForOrder } from './commission-engine.mjs';

// ============================================================================
// helpers
// ============================================================================
const VALID_STATUSES = new Set(['pending', 'paid', 'refunded', 'failed']);
const VALID_PRODUCT_TYPES = new Set(['membership', 'equipment']);
const MIN_PROVIDER_ORDER_ID_LENGTH = 6;
const MAX_PROVIDER_ORDER_ID_LENGTH = 128;
const MIN_PAYMENT_EVIDENCE_LENGTH = 12;
const MIN_REFUND_ID_LENGTH = 6;
const MAX_REFUND_ID_LENGTH = 128;
const MIN_REFUND_EVIDENCE_LENGTH = 12;

function findUserById(db, userId) {
  if (!db || !Array.isArray(db.users)) return null;
  return db.users.find(u => String(u.id) === String(userId)) || null;
}

function nextOrderId(db) {
  // 形如 ORD-2026052401-<rand5> —— 易辨识 + 不易碰撞
  const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `ORD-${day}-${rand}`;
}

function publicOrderView(o, userMap) {
  if (!o) return null;
  const u = userMap.get(String(o.userId));
  const refund = o.meta && typeof o.meta === 'object' && o.meta.refund && typeof o.meta.refund === 'object'
    ? o.meta.refund
    : null;
  const paymentEvidence = o.meta && typeof o.meta === 'object' && o.meta.paymentEvidence && typeof o.meta.paymentEvidence === 'object'
    ? o.meta.paymentEvidence
    : null;
  return {
    id: o.id,
    userId: o.userId,
    username: u?.username || u?.displayName || null,
    productType: o.productType,
    productId: o.productId,
    amount: Number(o.amount || 0),
    currency: o.currency || 'CNY',
    paymentProvider: o.paymentProvider || null,
    providerOrderId: o.providerOrderId || null,
    status: o.status || 'pending',
    meta: o.meta || {},
    createdAt: o.createdAt || null,
    paidAt: o.paidAt || null,
    refundedAt: o.refundedAt || null,
    failedAt: o.failedAt || null,
    note: o.note || '',
    refundReason: o.refundReason || '',
    paymentEvidence: paymentEvidence?.evidence || null,
    paymentVerifiedAt: paymentEvidence?.verifiedAt || null,
    providerRefundId: refund?.providerRefundId || null,
    refundEvidence: refund?.evidence || null,
    refundVerifiedAt: refund?.verifiedAt || null,
  };
}

function parseProviderPaymentEvidence(body = {}) {
  const providerOrderId = String(body.providerOrderId || '').trim();
  const evidence = String(body.paymentEvidence || body.providerPaymentEvidence || '').trim().slice(0, 1000);
  const confirmed = body.confirmProviderPaid === true || body.confirmProviderPaid === 'true';
  const operatorNote = String(body.operatorNote || '').trim().slice(0, 300);

  if (!confirmed) {
    throw Object.assign(new Error('必须先确认微信/支付宝/Apple 渠道真实收款成功，并勾选确认后才能把订单标为已支付'), { status: 400 });
  }
  if (providerOrderId.length < MIN_PROVIDER_ORDER_ID_LENGTH) {
    throw Object.assign(new Error('必须填写真实渠道付款单号，长度至少 6 位'), { status: 400 });
  }
  if (providerOrderId.length > MAX_PROVIDER_ORDER_ID_LENGTH) {
    throw Object.assign(new Error(`渠道付款单号过长，最多 ${MAX_PROVIDER_ORDER_ID_LENGTH} 个字符`), { status: 400 });
  }
  if (evidence.length < MIN_PAYMENT_EVIDENCE_LENGTH) {
    throw Object.assign(new Error('必须填写付款凭证说明或截图/工单链接，长度至少 12 位'), { status: 400 });
  }

  return { providerOrderId, evidence, operatorNote };
}

function parseProviderRefundEvidence(body = {}) {
  const providerRefundId = String(body.providerRefundId || '').trim();
  const evidence = String(body.refundEvidence || body.providerRefundEvidence || '').trim().slice(0, 1000);
  const confirmed = body.confirmProviderRefunded === true || body.confirmProviderRefunded === 'true';
  const operatorNote = String(body.operatorNote || '').trim().slice(0, 300);

  if (!confirmed) {
    throw Object.assign(new Error('必须先在微信/支付宝/Apple 后台完成真实退款，并勾选确认后才能把订单标为已退款'), { status: 400 });
  }
  if (providerRefundId.length < MIN_REFUND_ID_LENGTH) {
    throw Object.assign(new Error('必须填写真实渠道退款单号，长度至少 6 位'), { status: 400 });
  }
  if (providerRefundId.length > MAX_REFUND_ID_LENGTH) {
    throw Object.assign(new Error(`渠道退款单号过长，最多 ${MAX_REFUND_ID_LENGTH} 个字符`), { status: 400 });
  }
  if (evidence.length < MIN_REFUND_EVIDENCE_LENGTH) {
    throw Object.assign(new Error('必须填写退款凭证说明或截图/工单链接，长度至少 12 位'), { status: 400 });
  }

  return { providerRefundId, evidence, operatorNote };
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

function orderRefundToken(o) {
  const refund = o?.meta && typeof o.meta === 'object' && o.meta.refund && typeof o.meta.refund === 'object'
    ? o.meta.refund
    : null;
  return String(refund?.providerRefundId || '').trim();
}

function findProviderRefundReuse(db, providerRefundId, currentOrderId) {
  const token = String(providerRefundId || '').trim();
  if (!token || !Array.isArray(db?.orders)) return null;
  return db.orders.find(o =>
    String(o.id) !== String(currentOrderId) &&
    orderRefundToken(o) === token
  ) || null;
}

// 会员降级（refund 时回滚用户权益）
function downgradeUserMembership(user, orderMeta) {
  // 退款一笔会员订单后：清空 expiresAt / 降回 free（保留 history 用于审计）
  // 注：若用户后续还买过更高档位，这里**不**复杂判断，admin 介入时通常即刻收回所有权益
  if (!user) return;
  if (!user.profile || typeof user.profile !== 'object') user.profile = {};
  const m = user.profile.membership || user.membership;
  if (!m) return;
  m.tier = 'free';
  m.expiresAt = null;
  m.autoRenew = false;
  user.profile.membership = m;
  user.membership = m;
  // 在 history 标退款 marker
  if (!Array.isArray(m.history)) m.history = [];
  m.history.push({
    tier: 'refund',
    paidAmount: -Number(orderMeta?.amount || 0),
    paidAt: new Date().toISOString(),
    daysGranted: 0,
    note: 'admin-refund',
  });
}

// ============================================================================
// 主注册函数
// ============================================================================
export function registerAdminOrdersRoutes(app, deps = {}) {
  const { requireAdmin, loadDb, mutateDb } = deps;
  if (!requireAdmin || !loadDb || !mutateDb) {
    throw new Error('[admin-orders] registerAdminOrdersRoutes 需要 { requireAdmin, loadDb, mutateDb }');
  }

  // 首次注册时 seed 3 个 provider（已存在则跳过）
  mutateDb(async db => { ensureProvidersSeeded(db); })
    .catch(err => console.error('[seed-payment-providers]', err));

  // ============================================================================
  // 1. 支付提供商配置（GET / PATCH）
  // ============================================================================

  app.get('/api/admin/payment-providers', requireAdmin, async (req, res, next) => {
    try {
      const db = await loadDb();
      const arr = Array.isArray(db.paymentProviders) ? db.paymentProviders : [];
      res.json({
        providers: publicProvidersView(arr),
        providerIds: PROVIDER_IDS,
      });
    } catch (err) { next(err); }
  });

  // PATCH /api/admin/payment-providers/:id  body { enabled?, sandboxMode?, displayName?, config? }
  app.patch('/api/admin/payment-providers/:id', requireAdmin, async (req, res, next) => {
    try {
      const id = String(req.params.id || '').toLowerCase();
      if (!PROVIDER_IDS.includes(id)) return res.status(400).json({ error: '未知 provider id' });
      const body = req.body || {};

      const updated = await mutateDb(async (db) => {
        ensureProvidersSeeded(db);
        const p = db.paymentProviders.find(x => x.id === id);
        if (!p) throw Object.assign(new Error('provider 不存在'), { status: 404 });

        if (body.enabled !== undefined) p.enabled = !!body.enabled;
        if (body.sandboxMode !== undefined) p.sandboxMode = !!body.sandboxMode;
        if (typeof body.displayName === 'string' && body.displayName.trim()) {
          p.displayName = body.displayName.trim().slice(0, 60);
        }
        if (body.config && typeof body.config === 'object') {
          mergeProviderConfig(p, body.config);
        }
        p.updatedAt = new Date().toISOString();

        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: p.updatedAt,
          type: 'admin-payment-provider-update',
          adminId: req.session?.userId,
          providerId: id,
          enabled: p.enabled,
          sandboxMode: p.sandboxMode,
        });

        return p;
      });

      // 返回脱敏后的视图
      res.json({ ok: true, provider: publicProvidersView([updated])[0] });
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // POST /api/admin/payment-providers/:id/test  —— 测试连接（STUB）
  // 等 SDK 接入时换成「真去 ping provider 沙箱 endpoint」
  app.post('/api/admin/payment-providers/:id/test', requireAdmin, async (req, res, next) => {
    try {
      const id = String(req.params.id || '').toLowerCase();
      if (!PROVIDER_IDS.includes(id)) return res.status(400).json({ error: '未知 provider id' });
      const db = await loadDb();
      const p = (db.paymentProviders || []).find(x => x.id === id);
      if (!p) return res.status(404).json({ error: 'provider 不存在' });
      const meta = PROVIDER_META[id] || {};
      const missing = (meta.requiredFields || []).filter(f =>
        !p.config || !p.config[f] || String(p.config[f]).length === 0);
      res.json({
        ok: missing.length === 0,
        mode: 'stub',
        message: missing.length === 0
          ? `[STUB] ${meta.displayName} 必填字段已配齐，待 NG 提供真凭证后接入 SDK 才能真测试。`
          : `必填字段缺失：${missing.join(', ')}`,
        missingFields: missing,
        sdkHint: meta.sdkHint || '',
      });
    } catch (err) { next(err); }
  });

  // ============================================================================
  // 2. 订单流水 admin 视图
  // ============================================================================

  // GET /api/admin/orders?status=&userId=&productType=&page=&pageSize=
  app.get('/api/admin/orders', requireAdmin, async (req, res, next) => {
    try {
      const page = Math.max(1, Number(req.query.page) || 1);
      const pageSize = Math.max(1, Math.min(200, Number(req.query.pageSize) || 50));
      const statusFilter = req.query.status ? String(req.query.status).toLowerCase() : null;
      const userIdFilter = req.query.userId ? String(req.query.userId) : null;
      const productTypeFilter = req.query.productType ? String(req.query.productType).toLowerCase() : null;
      const providerFilter = req.query.paymentProvider ? String(req.query.paymentProvider).toLowerCase() : null;
      const searchQ = req.query.search ? String(req.query.search).trim().toLowerCase() : null;

      const db = await loadDb();
      const orders = Array.isArray(db.orders) ? db.orders : [];
      const users = Array.isArray(db.users) ? db.users : [];
      const userMap = new Map(users.map(u => [String(u.id), u]));

      let rows = orders.slice();
      if (statusFilter) rows = rows.filter(o => String(o.status || '').toLowerCase() === statusFilter);
      if (userIdFilter) rows = rows.filter(o => String(o.userId) === userIdFilter);
      if (productTypeFilter) rows = rows.filter(o => String(o.productType || '').toLowerCase() === productTypeFilter);
      if (providerFilter) rows = rows.filter(o => String(o.paymentProvider || '').toLowerCase() === providerFilter);
      if (searchQ) {
        rows = rows.filter(o => {
          const u = userMap.get(String(o.userId));
          const haystack = [
            o.id, o.providerOrderId, o.productId,
            u?.username, u?.displayName,
          ].filter(Boolean).join('|').toLowerCase();
          return haystack.includes(searchQ);
        });
      }

      // 最新优先
      rows.sort((a, b) => {
        const ta = new Date(a.createdAt || 0).getTime();
        const tb = new Date(b.createdAt || 0).getTime();
        return tb - ta;
      });

      const total = rows.length;
      const slice = rows.slice((page - 1) * pageSize, page * pageSize);
      res.json({
        total, page, pageSize,
        orders: slice.map(o => publicOrderView(o, userMap)),
      });
    } catch (err) { next(err); }
  });

  // GET /api/admin/orders/stats —— 今日订单 / 总收入 / 退款率
  app.get('/api/admin/orders/stats', requireAdmin, async (req, res, next) => {
    try {
      const db = await loadDb();
      const orders = Array.isArray(db.orders) ? db.orders : [];
      const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
      const fmtBJ = iso => new Date(new Date(iso || 0).getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);

      let todayCount = 0;
      let todayRevenue = 0;
      let totalRevenue = 0;
      let paidCount = 0;
      let refundedCount = 0;
      let pendingCount = 0;
      let failedCount = 0;
      const byProvider = {};
      const byProductType = {};

      for (const o of orders) {
        const status = String(o.status || '').toLowerCase();
        const amt = Number(o.amount || 0);
        if (status === 'paid') {
          paidCount++;
          totalRevenue += amt;
          if (fmtBJ(o.paidAt || o.createdAt) === today) {
            todayCount++;
            todayRevenue += amt;
          }
          const p = o.paymentProvider || 'unknown';
          byProvider[p] = (byProvider[p] || 0) + amt;
          const pt = o.productType || 'unknown';
          byProductType[pt] = (byProductType[pt] || 0) + 1;
        } else if (status === 'refunded') {
          refundedCount++;
        } else if (status === 'pending') {
          pendingCount++;
        } else if (status === 'failed') {
          failedCount++;
        }
      }

      const refundRate = paidCount + refundedCount > 0
        ? Number((refundedCount / (paidCount + refundedCount) * 100).toFixed(2))
        : 0;

      res.json({
        todayCount,
        todayRevenue,
        totalRevenue,
        paidCount,
        refundedCount,
        pendingCount,
        failedCount,
        totalOrders: orders.length,
        refundRate,
        revenueByProvider: byProvider,
        countByProductType: byProductType,
        generatedAt: new Date().toISOString(),
      });
    } catch (err) { next(err); }
  });

  // POST /api/admin/orders/:id/refund
  // body { reason?, providerRefundId, refundEvidence, confirmProviderRefunded }
  // 退款必须先由渠道 SDK 或商户后台真实完成；本接口只接受退款凭证后同步系统权益/订单状态。
  app.post('/api/admin/orders/:id/refund', requireAdmin, async (req, res, next) => {
    try {
      const id = String(req.params.id || '');
      const reason = String(req.body?.reason || '').slice(0, 200);
      const refundEvidence = parseProviderRefundEvidence(req.body || {});

      const result = await mutateDb(async (db) => {
        if (!Array.isArray(db.orders)) db.orders = [];
        const o = db.orders.find(x => String(x.id) === id);
        if (!o) throw Object.assign(new Error('订单不存在'), { status: 404 });
        if (o.status === 'refunded') {
          throw Object.assign(new Error('订单已退款，不可重复操作'), { status: 400 });
        }
        if (o.status !== 'paid') {
          throw Object.assign(new Error(`订单状态 ${o.status} 不支持退款（仅 paid 可退）`), { status: 400 });
        }
        const reusedRefund = findProviderRefundReuse(db, refundEvidence.providerRefundId, id);
        if (reusedRefund) {
          throw Object.assign(new Error(`渠道退款单号已绑定其他订单：${reusedRefund.id}`), { status: 409 });
        }

        const refundedAt = new Date().toISOString();
        o.status = 'refunded';
        o.refundedAt = refundedAt;
        if (reason) o.refundReason = reason;
        if (!o.meta || typeof o.meta !== 'object') o.meta = {};
        o.meta.refund = {
          providerRefundId: refundEvidence.providerRefundId,
          evidence: refundEvidence.evidence,
          operatorNote: refundEvidence.operatorNote || null,
          confirmedByAdminId: req.session?.userId || null,
          verifiedAt: refundedAt,
          mode: 'provider-refund-evidence',
        };

        // 回滚用户权益
        if (o.productType === 'membership') {
          const u = findUserById(db, o.userId);
          downgradeUserMembership(u, { amount: o.amount });
        }
        // equipment 退款回滚（占位：等装备订单上线后补）
        // 如果是 equipment 类型，理论上要从 user.equipmentInventory 移除对应 templateId 的实例

        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: o.refundedAt,
          type: 'admin-order-refund',
          adminId: req.session?.userId,
          orderId: o.id,
          userId: o.userId,
          amount: o.amount,
          productType: o.productType,
          reason: reason || null,
          providerRefundId: refundEvidence.providerRefundId,
          refundEvidence: refundEvidence.evidence,
          mode: 'provider-refund-evidence',
        });

        // v1.5.0 林墨：退款冲销已发分佣（NG 代理系统）— 同 mutateDb 内执行保证原子
        try {
          refundCommissionForOrder(db, o.id);
        } catch (e) {
          console.error('[admin-orders refund] commission-engine refund failed:', e.message);
        }

        return o;
      });

      const db2 = await loadDb();
      const userMap = new Map((db2.users || []).map(u => [String(u.id), u]));
      res.json({
        ok: true,
        refundProcessed: true,
        order: publicOrderView(result, userMap),
        message: '已记录真实渠道退款凭证，并同步回收系统权益。',
      });
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // POST /api/admin/orders/:id/mark-paid
  // body { providerOrderId, paymentEvidence, confirmProviderPaid }
  // 仅用于真实渠道已收款但回调失败的运营兜底；缺渠道付款凭证时 fail-closed。
  app.post('/api/admin/orders/:id/mark-paid', requireAdmin, async (req, res, next) => {
    try {
      const id = String(req.params.id || '');
      const paymentEvidence = parseProviderPaymentEvidence(req.body || {});

      const result = await mutateDb(async (db) => {
        if (!Array.isArray(db.orders)) db.orders = [];
        const o = db.orders.find(x => String(x.id) === id);
        if (!o) throw Object.assign(new Error('订单不存在'), { status: 404 });
        if (o.status === 'paid') {
          throw Object.assign(new Error('订单已支付'), { status: 400 });
        }
        if (o.status === 'refunded') {
          throw Object.assign(new Error('订单已退款，不可改回已支付'), { status: 400 });
        }
        const reused = findProviderOrderReuse(db, paymentEvidence.providerOrderId, id);
        if (reused) {
          throw Object.assign(new Error(`渠道付款单号已绑定其他订单：${reused.id}`), { status: 409 });
        }

        const paidAt = new Date().toISOString();
        o.status = 'paid';
        o.paidAt = paidAt;
        o.providerOrderId = paymentEvidence.providerOrderId;
        if (!o.meta || typeof o.meta !== 'object') o.meta = {};
        o.meta.paymentEvidence = {
          evidence: paymentEvidence.evidence,
          operatorNote: paymentEvidence.operatorNote || null,
          confirmedByAdminId: req.session?.userId || null,
          verifiedAt: paidAt,
          mode: 'provider-payment-evidence',
        };

        // 发放权益：会员
        if (o.productType === 'membership') {
          const u = findUserById(db, o.userId);
          if (u) {
            // 复用 membership.mjs 的 purchaseInternal 逻辑 —— 避免代码重复且保持过期叠加正确
            // 这里 inline 一份精简版以避免循环依赖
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
        }
        // 装备订单（等装备付费上线再实现）

        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: o.paidAt,
          type: 'admin-order-mark-paid',
          adminId: req.session?.userId,
          orderId: o.id,
          userId: o.userId,
          amount: o.amount,
          productType: o.productType,
          providerOrderId: paymentEvidence.providerOrderId,
          paymentEvidence: paymentEvidence.evidence,
          mode: 'provider-payment-evidence',
        });

        return o;
      });

      const db2 = await loadDb();
      const userMap = new Map((db2.users || []).map(u => [String(u.id), u]));
      res.json({
        ok: true,
        paymentProcessed: true,
        order: publicOrderView(result, userMap),
        message: '已记录真实渠道付款凭证，并同步发放系统权益。',
      });
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // 健康自检
  app.get('/api/admin/orders/_health', requireAdmin, (req, res) => {
    res.json({
      ok: true,
      module: 'admin-orders',
      version: '1.3.45',
      providerIds: PROVIDER_IDS,
      endpoints: {
        listProviders: 'GET /api/admin/payment-providers',
        patchProvider: 'PATCH /api/admin/payment-providers/:id',
        testProvider: 'POST /api/admin/payment-providers/:id/test',
        listOrders: 'GET /api/admin/orders',
        orderStats: 'GET /api/admin/orders/stats',
        refundOrder: 'POST /api/admin/orders/:id/refund',
        markPaid: 'POST /api/admin/orders/:id/mark-paid',
      },
      registeredAt: new Date().toISOString(),
    });
  });
}

// 内部供 payment-callbacks.mjs 创建订单时复用
export const __internal = {
  nextOrderId,
  VALID_STATUSES,
  VALID_PRODUCT_TYPES,
  MAX_PROVIDER_ORDER_ID_LENGTH,
  MAX_REFUND_ID_LENGTH,
  publicOrderView,
  findProviderOrderReuse,
  findProviderRefundReuse,
};

export default registerAdminOrdersRoutes;
