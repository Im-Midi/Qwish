// server/routes/membership.mjs
// v1.3.2 会员系统 + v1.3.45 真支付订单流改造（韩明 / 2026-05-24）
// purchase 不再直接升档 STUB，改创 pending 订单。订单流真值在 db.orders[]。

import { randomUUID } from 'node:crypto';

const PLAN_BY_TIER = {
  free: {
    tier: 'free', name: '体验', price: 0, dailyLadderLimit: 10,
    features: ['AI 智能出题 10 题/日', '免费体验全部学科', '基础精灵收集'],
  },
  v1: {
    tier: 'v1', name: '青铜', price: 10, dailyLadderLimit: 50,
    features: ['AI 智能出题 50 题/日', '无广告', '基础装备掉率提升', 'EXP 加成 +5%'],
  },
  v2: {
    tier: 'v2', name: '白银', price: 20, dailyLadderLimit: 100,
    features: ['AI 智能出题 100 题/日', 'rare 装备掉率提升', '排行榜专属图标', 'EXP 加成 +10%'],
  },
  v3: {
    tier: 'v3', name: '黄金', price: 30, dailyLadderLimit: 300,
    features: ['AI 智能出题 300 题/日', 'epic / legendary 装备掉率提升', '专属黄金徽章', 'EXP 加成 +25%'],
  },
};

const PAID_TIERS = new Set(['v1', 'v2', 'v3']);
const ALL_TIERS = ['free', 'v1', 'v2', 'v3'];
const VALID_PROVIDERS = new Set(['wechat', 'alipay', 'apple-iap']);
const MONTH_MS = 30 * 24 * 3600 * 1000;

function listPlans() {
  return ALL_TIERS.map(t => ({ ...PLAN_BY_TIER[t] }));
}

function ensureMembershipShape(user) {
  if (!user.profile || typeof user.profile !== 'object') user.profile = {};
  let m = user.profile.membership;
  if (!m || typeof m !== 'object') {
    m = (user.membership && typeof user.membership === 'object') ? user.membership : null;
  }
  if (!m || typeof m !== 'object') {
    m = { tier: 'free', expiresAt: null, autoRenew: false, purchasedAt: null, history: [] };
  }
  if (!Array.isArray(m.history)) m.history = [];
  if (!m.tier) m.tier = 'free';
  if (m.expiresAt === undefined) m.expiresAt = null;
  if (m.autoRenew === undefined) m.autoRenew = false;
  if (m.purchasedAt === undefined) m.purchasedAt = null;
  user.profile.membership = m;
  user.membership = m;
  return m;
}

function reconcileMembership(user) {
  const m = ensureMembershipShape(user);
  const now = Date.now();
  let isActive = false;
  let daysRemaining = 0;
  if (PAID_TIERS.has(m.tier)) {
    const exp = m.expiresAt ? new Date(m.expiresAt).getTime() : 0;
    if (Number.isFinite(exp) && exp > now) {
      isActive = true;
      daysRemaining = Math.max(0, Math.ceil((exp - now) / (24 * 3600 * 1000)));
    } else {
      m.tier = 'free';
      m.expiresAt = null;
      m.autoRenew = false;
    }
  }
  return { tier: m.tier, isActive, expiresAt: m.expiresAt, daysRemaining };
}

function buildMeResponse(user) {
  const status = reconcileMembership(user);
  const plan = PLAN_BY_TIER[status.tier] || PLAN_BY_TIER.free;
  return {
    membership: {
      tier: user.membership.tier,
      expiresAt: user.membership.expiresAt,
      autoRenew: user.membership.autoRenew,
      purchasedAt: user.membership.purchasedAt,
      history: user.membership.history.slice(-20),
    },
    isActive: status.isActive,
    daysRemaining: status.daysRemaining,
    dailyLadderLimit: plan.dailyLadderLimit,
    currentPlan: { ...plan },
    plans: listPlans(),
  };
}

function findUserById(db, userId) {
  if (!db || !Array.isArray(db.users)) return null;
  return db.users.find(u => String(u.id) === String(userId)) || null;
}

function purchaseInternal(user, tier, months) {
  ensureMembershipShape(user);
  const now = Date.now();
  const currentExp = user.membership.expiresAt
    ? new Date(user.membership.expiresAt).getTime()
    : 0;
  const base = (PAID_TIERS.has(user.membership.tier) && currentExp > now)
    ? currentExp
    : now;
  const newExp = new Date(base + months * MONTH_MS).toISOString();
  const plan = PLAN_BY_TIER[tier];
  const paidAmount = plan.price * months;
  const purchasedAt = new Date(now).toISOString();
  user.membership.tier = tier;
  user.membership.expiresAt = newExp;
  user.membership.purchasedAt = purchasedAt;
  user.membership.history.push({ tier, paidAmount, paidAt: purchasedAt, daysGranted: months * 30 });
  if (user.membership.history.length > 50) {
    user.membership.history = user.membership.history.slice(-50);
  }
  return user.membership;
}

export function registerMembershipRoutes(app, deps = {}) {
  const { requireAuth, requireAdmin, loadDb, mutateDb } = deps;
  if (!requireAuth || !requireAdmin || !loadDb || !mutateDb) {
    throw new Error('[membership] registerMembershipRoutes requires { requireAuth, requireAdmin, loadDb, mutateDb }');
  }

  // v1.4.6 韩明（全员 debug）：/plans 带 currentTier + isActive
  // 前端 plan 卡片 disabled 判定原仅 fallback state.user.membership.tier，登录后两路真值不一致时会闪
  // 已登录用户返回真值，未登录返回 null（前端按 free 处理）
  app.get('/api/membership/plans', async (req, res, next) => {
    try {
      const plans = listPlans();
      let currentTier = null;
      let isActive = false;
      const uid = req.session?.userId;
      if (uid != null) {
        try {
          const db = await loadDb();
          const u = findUserById(db, uid);
          if (u) {
            const status = reconcileMembership(u);
            currentTier = status.tier;
            isActive = status.isActive;
          }
        } catch (_e) { /* 不阻塞 /plans 公开访问 */ }
      }
      res.json({ plans, currentTier, isActive });
    } catch (err) { next(err); }
  });

  app.get('/api/membership/me', requireAuth, async (req, res, next) => {
    try {
      const dbRead = await loadDb();
      const userRead = findUserById(dbRead, req.session?.userId);
      if (!userRead) return res.status(401).json({ error: 'NOT_LOGGED_IN' });
      const before = JSON.stringify(userRead.membership || null);
      reconcileMembership(userRead);
      const after = JSON.stringify(userRead.membership);
      if (before !== after) {
        await mutateDb(async (db) => {
          const u = findUserById(db, req.session?.userId);
          if (u) reconcileMembership(u);
        });
        const dbAfter = await loadDb();
        const userAfter = findUserById(dbAfter, req.session?.userId);
        return res.json(buildMeResponse(userAfter || userRead));
      }
      res.json(buildMeResponse(userRead));
    } catch (err) { next(err); }
  });

  // v1.3.45: 创 pending 订单，等支付回调或 admin mark-paid 后才发权益
  app.post('/api/membership/purchase', requireAuth, async (req, res, next) => {
    try {
      const body = req.body || {};
      const tier = String(body.tier || '').toLowerCase();
      if (!PAID_TIERS.has(tier)) {
        return res.status(400).json({ error: 'tier must be v1/v2/v3' });
      }
      const months = Math.floor(Number(body.months || 1));
      if (!Number.isFinite(months) || months < 1 || months > 12) {
        return res.status(400).json({ error: 'months must be 1..12' });
      }
      const requested = String(body.paymentProvider || '').toLowerCase();
      const paymentProvider = VALID_PROVIDERS.has(requested) ? requested : 'wechat';

      const order = await mutateDb(async (db) => {
        const u = findUserById(db, req.session?.userId);
        if (!u) throw Object.assign(new Error('NOT_LOGGED_IN'), { status: 401 });
        reconcileMembership(u);
        if (!Array.isArray(db.orders)) db.orders = [];
        const plan = PLAN_BY_TIER[tier];
        const amount = plan.price * months;
        const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
        const orderId = 'ORD-' + day + '-' + rand;
        const orderRecord = {
          id: orderId,
          userId: u.id,
          productType: 'membership',
          productId: tier,
          amount,
          currency: 'CNY',
          paymentProvider,
          appleAppAccountToken: paymentProvider === 'apple-iap' ? randomUUID() : null,
          providerOrderId: null,
          status: 'pending',
          meta: { tier, months, planName: plan.name },
          createdAt: new Date().toISOString(),
        };
        db.orders.push(orderRecord);
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: orderRecord.createdAt,
          type: 'membership-purchase-create-order',
          userId: u.id, orderId, tier, months, amount, paymentProvider,
        });
        return orderRecord;
      });

      res.json({
        ok: true,
        order: {
          id: order.id,
          status: order.status,
          amount: order.amount,
          currency: order.currency,
          paymentProvider: order.paymentProvider,
          appleAppAccountToken: order.appleAppAccountToken,
          createdAt: order.createdAt,
        },
        paymentUrl: null,
        qrCodeUrl: null,
        message: '[STUB] order created. waiting for payment callback or admin mark-paid.',
      });
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  app.get('/api/membership/order/:id', requireAuth, async (req, res, next) => {
    try {
      const id = String(req.params.id || '');
      const db = await loadDb();
      const orders = Array.isArray(db.orders) ? db.orders : [];
      const o = orders.find(x => String(x.id) === id);
      if (!o) return res.status(404).json({ error: 'ORDER_NOT_FOUND' });
      if (String(o.userId) !== String(req.session?.userId)) {
        return res.status(403).json({ error: 'FORBIDDEN' });
      }
      res.json({
        order: {
          id: o.id,
          status: o.status,
          amount: o.amount,
          currency: o.currency,
          paymentProvider: o.paymentProvider,
          appleAppAccountToken: o.appleAppAccountToken || null,
          productType: o.productType,
          productId: o.productId,
          meta: o.meta || {},
          createdAt: o.createdAt,
          paidAt: o.paidAt || null,
          refundedAt: o.refundedAt || null,
        },
      });
    } catch (err) { next(err); }
  });

  app.post('/api/admin/membership/grant', requireAdmin, async (req, res, next) => {
    try {
      const body = req.body || {};
      const userId = body.userId;
      if (userId == null || userId === '') {
        return res.status(400).json({ error: 'userId required' });
      }
      const tier = String(body.tier || '').toLowerCase();
      if (!PAID_TIERS.has(tier)) {
        return res.status(400).json({ error: 'tier must be v1/v2/v3' });
      }
      const months = Math.floor(Number(body.months || 1));
      if (!Number.isFinite(months) || months < 1 || months > 12) {
        return res.status(400).json({ error: 'months must be 1..12' });
      }
      const result = await mutateDb(async (db) => {
        const u = findUserById(db, userId);
        if (!u) throw Object.assign(new Error('USER_NOT_FOUND'), { status: 404 });
        reconcileMembership(u);
        const m = purchaseInternal(u, tier, months);
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: 'admin-membership-grant',
          adminId: req.session?.userId,
          targetUserId: u.id,
          tier, months, expiresAt: m.expiresAt,
        });
        return { membership: m, userId: u.id };
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  app.get('/api/membership/_health', (req, res) => {
    res.json({
      ok: true,
      module: 'membership',
      version: '1.3.45',
      tiers: ALL_TIERS,
      validProviders: Array.from(VALID_PROVIDERS),
      dailyLimits: Object.fromEntries(ALL_TIERS.map(t => [t, PLAN_BY_TIER[t].dailyLadderLimit])),
    });
  });
}

export default registerMembershipRoutes;
