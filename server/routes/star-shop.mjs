// server/routes/star-shop.mjs
// v1.4.9 韩明：星辉商城 — 5 套套装售卖（10/25/50/75/100 元）
// 复用 v1.4.1 orders 表 productType='set' productId=setId
//
// ===== 端点列表 =====
//   GET  /api/star-shop/products              列出 5 套（含 priceCNY / items / setBonus）
//   POST /api/star-shop/purchase              创单（productType=set），返回 orderId
//   POST /api/star-shop/redeem-paid-order     已 paid 订单兑现（mint 套装 items 到 equipmentInventory）
//
// 兑现机制：admin 后台或 stub-auto-pay 把 order.status='paid' 后调本端点
// （stub-auto-pay v1.4.9 新增 'set' 分支会**内联**复用本 mint 逻辑，但前端补救
// 走本端点保证最终一致）。
// 装备 item shape 严格对齐 routes/equipment.mjs 数据模型约定（第 7-17 行注释）。

import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STAR_SHOP_PATH = path.join(__dirname, '..', 'data', 'star-shop-sets.json');

let _starShopCache = null;
async function loadStarShopSets() {
  if (_starShopCache) return _starShopCache;
  try {
    const txt = await fs.readFile(STAR_SHOP_PATH, 'utf-8');
    _starShopCache = JSON.parse(txt);
  } catch (e) {
    console.error('[star-shop] load failed:', e.message);
    _starShopCache = { sets: [] };
  }
  return _starShopCache;
}

// v1.4.9 韩明：暴露给 stub-auto-pay 'set' 分支复用，避免重复实现 mint 逻辑
// 注意调用方必须自己处于 mutateDb 回调内（db 是可写副本），且自己负责标 order.status='paid'
// 本 helper 只负责：找 set → 校验未兑现 → mint 当前套装 items → 标 order.meta.granted
export async function mintSetIntoInventory(db, order) {
  if (!order || order.productType !== 'set') {
    throw Object.assign(new Error('NOT_A_SET'), { status: 400 });
  }
  if (order.meta?.granted) {
    return { alreadyGranted: true, mintedCount: 0, items: [] };
  }
  const u = (db.users || []).find(x => Number(x.id) === Number(order.userId));
  if (!u) throw Object.assign(new Error('USER_NOT_FOUND'), { status: 404 });

  const data = await loadStarShopSets();
  const set = (data.sets || []).find(s => s.setId === order.productId);
  if (!set) throw Object.assign(new Error('SET_NOT_FOUND'), { status: 404 });

  if (!Array.isArray(u.equipmentInventory)) u.equipmentInventory = [];
  const minted = [];
  const now = Date.now();
  for (let i = 0; i < (set.items || []).length; i++) {
    const item = set.items[i];
    const invItem = {
      id: 'inv-' + now + '-' + i + '-' + Math.random().toString(36).slice(2, 7),
      templateId: null,
      name: item.name,
      slot: item.slot,
      rarity: set.rarity,
      baseStats: item.baseStats || {},
      setId: set.setId,
      attachedToPetId: null,
      acquiredAt: new Date(now).toISOString(),
      sourceType: 'star-shop',
      sourceRefId: order.id,
    };
    u.equipmentInventory.push(invItem);
    minted.push(invItem.id);
  }
  order.meta = {
    ...(order.meta || {}),
    granted: true,
    grantedAt: new Date(now).toISOString(),
    mintedItemIds: minted,
  };
  db.audit = Array.isArray(db.audit) ? db.audit : [];
  db.audit.push({
    at: new Date(now).toISOString(),
    type: 'star-shop-redeem',
    userId: u.id,
    orderId: order.id,
    setId: set.setId,
    count: minted.length,
  });
  return { ok: true, mintedCount: minted.length, items: minted };
}

// v1.7.x NG（改名卡）：星辉商城单道具「改名卡」¥10。复用 orders 表，productType='rename-card'。
// 与套装 mint 不同：改名卡 mint 到 user.bag（{ name:'rename-card', qty } 累加），不是 equipmentInventory。
// 暴露给 stub-auto-pay / 微信 / 支付宝回调的 'rename-card' 分支复用（globalThis._renameCardMint 注入）。
// 调用方必须处于 mutateDb 回调内（db 是可写副本），且自己负责标 order.status='paid'。
export const RENAME_CARD_PRICE_CNY = 10;
export async function mintRenameCardIntoBag(db, order) {
  if (!order || order.productType !== 'rename-card') {
    throw Object.assign(new Error('NOT_A_RENAME_CARD'), { status: 400 });
  }
  if (order.meta?.granted) {
    return { alreadyGranted: true, mintedQty: 0 };
  }
  const u = (db.users || []).find(x => Number(x.id) === Number(order.userId));
  if (!u) throw Object.assign(new Error('USER_NOT_FOUND'), { status: 404 });
  if (!Array.isArray(u.bag)) u.bag = [];
  const qty = Math.max(1, Math.floor(Number(order.meta?.qty || 1)) || 1);
  let card = u.bag.find(i => i && (i.name === 'rename-card' || Number(i.id) === 251));
  if (card) card.qty = Number(card.qty || 0) + qty;
  else u.bag.push({ name: 'rename-card', qty });
  const now = Date.now();
  order.meta = { ...(order.meta || {}), granted: true, grantedAt: new Date(now).toISOString(), mintedQty: qty };
  db.audit = Array.isArray(db.audit) ? db.audit : [];
  db.audit.push({ at: new Date(now).toISOString(), type: 'star-shop-rename-card-redeem', userId: u.id, orderId: order.id, qty });
  return { ok: true, mintedQty: qty };
}

// v1.8 NG（金币售卖）：星辉商城金币充值。1 元 = 1 金币（1:1，与既有充值架构一致）。
// 复用 orders 表，productType='coin-topup'，meta.qty = 购买数量，amount = qty 元。
// 金币直接加到 user.coins 标量（余额真相，绝不存进 bag / inventory）。
// 暴露给 stub-auto-pay / 微信 / 支付宝回调的 'coin-topup' 分支复用（globalThis._coinTopupMint 注入）。
// 调用方必须处于 mutateDb 回调内（db 是可写副本），且自己负责标 order.status='paid'。幂等（granted 防重复发）。
export const COIN_PRICE_CNY = 1;
export async function mintCoinsIntoUser(db, order) {
  if (!order || order.productType !== 'coin-topup') {
    throw Object.assign(new Error('NOT_A_COIN_TOPUP'), { status: 400 });
  }
  if (order.meta?.granted) {
    return { alreadyGranted: true, mintedQty: 0 };
  }
  const u = (db.users || []).find(x => Number(x.id) === Number(order.userId));
  if (!u) throw Object.assign(new Error('USER_NOT_FOUND'), { status: 404 });
  const qty = Math.max(1, Math.floor(Number(order.meta?.qty || 0)) || 0);
  if (qty < 1) throw Object.assign(new Error('BAD_QTY'), { status: 400 });
  // 金币加到 coins 标量余额（与之前充值架构一致，1 元 = 1 币）
  u.coins = Number(u.coins || 0) + qty;
  const now = Date.now();
  order.meta = { ...(order.meta || {}), granted: true, grantedAt: new Date(now).toISOString(), mintedQty: qty };
  db.audit = Array.isArray(db.audit) ? db.audit : [];
  db.audit.push({ at: new Date(now).toISOString(), type: 'coin-topup', userId: u.id, orderId: order.id, qty, coinsAfter: u.coins });
  return { ok: true, mintedQty: qty, coins: u.coins };
}

const VALID_PAYMENT_PROVIDERS = new Set(['wechat', 'alipay', 'apple-iap']);
function normalizePaymentProviderFromBody(body) {
  const requested = String(body?.paymentProvider || '').toLowerCase();
  return VALID_PAYMENT_PROVIDERS.has(requested) ? requested : 'wechat';
}

export function registerStarShopRoutes(app, { mutateDb, loadDb, requireAuth }) {
  // ---- 1. GET /api/star-shop/products — 列出 5 套 ----
  app.get('/api/star-shop/products', async (req, res, next) => {
    try {
      const data = await loadStarShopSets();
      res.json({ version: data.version || null, sets: data.sets || [] });
    } catch (err) { next(err); }
  });

  // ---- 2. POST /api/star-shop/purchase  body { setId } ----
  // 创建 pending 订单（productType=set）。真支付走 payment-callbacks；开发模式
  // 前端拿到 orderId 后立刻调 /api/membership/stub-auto-pay（PAYMENT_STUB_AUTO_PAID=1）
  // 闭环 → 触发 stub-auto-pay 'set' 分支 mint 当前套装 items。
  app.post('/api/star-shop/purchase', requireAuth, async (req, res, next) => {
    try {
      const setId = String(req.body?.setId || '');
      if (!setId) return res.status(400).json({ error: 'setId required' });
      const paymentProvider = normalizePaymentProviderFromBody(req.body);
      const data = await loadStarShopSets();
      const set = (data.sets || []).find(s => s.setId === setId);
      if (!set) return res.status(404).json({ error: 'SET_NOT_FOUND' });

      const order = await mutateDb(async (db) => {
        const u = (db.users || []).find(x => Number(x.id) === Number(req.session.userId));
        if (!u) throw Object.assign(new Error('NOT_LOGGED_IN'), { status: 401 });
        if (!Array.isArray(db.orders)) db.orders = [];
        const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
        const orderId = 'ORD-' + day + '-' + rand;
        const orderRecord = {
          id: orderId,
          userId: u.id,
          productType: 'set',
          productId: setId,
          amount: set.priceCNY,
          currency: 'CNY',
          paymentProvider,
          appleAppAccountToken: paymentProvider === 'apple-iap' ? randomUUID() : null,
          providerOrderId: null,
          status: 'pending',
          meta: {
            setId,
            setName: set.name,
            rarity: set.rarity,
            itemCount: (set.items || []).length,
          },
          createdAt: new Date().toISOString(),
        };
        db.orders.push(orderRecord);
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: orderRecord.createdAt,
          type: 'star-shop-purchase-create',
          userId: u.id,
          orderId,
          setId,
          amount: set.priceCNY,
          paymentProvider,
        });
        return orderRecord;
      });

      res.json({
        ok: true,
        order: {
          id: order.id,
          status: order.status,
          amount: order.amount,
          appleAppAccountToken: order.appleAppAccountToken,
        },
        paymentProvider: order.paymentProvider,
        message: '订单已创建，等待支付（或开发模式 stub-auto-pay 自动闭环）',
      });
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // ---- 3. POST /api/star-shop/redeem-paid-order body { orderId } ----
  // 已 paid 订单的兑现兜底入口（前端 stub-auto-pay 闭环后通常 set 已 mint，但
  // 真支付回调如果没走 stub-auto-pay 'set' 分支，前端可手动调本端点补救）
  app.post('/api/star-shop/redeem-paid-order', requireAuth, async (req, res, next) => {
    try {
      const orderId = String(req.body?.orderId || '');
      if (!orderId) return res.status(400).json({ error: 'orderId required' });
      const result = await mutateDb(async (db) => {
        const order = (db.orders || []).find(o =>
          o.id === orderId && Number(o.userId) === Number(req.session.userId)
        );
        if (!order) throw Object.assign(new Error('ORDER_NOT_FOUND'), { status: 404 });
        if (order.status !== 'paid') throw Object.assign(new Error('ORDER_NOT_PAID'), { status: 400 });
        if (order.productType !== 'set') throw Object.assign(new Error('NOT_A_SET'), { status: 400 });
        return await mintSetIntoInventory(db, order);
      });
      res.json(result);
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // ---- 4. POST /api/star-shop/buy-rename-card ----（v1.7.x NG 改名卡）
  // 创建 pending 订单（productType='rename-card'，¥10）。前端拿 orderId 走 openPaymentMethodModal
  // （kind='rename-card'）选 支付宝/微信/STUB；paid 后由各支付分支调 mintRenameCardIntoBag 发货 1 张到 user.bag。
  app.post('/api/star-shop/buy-rename-card', requireAuth, async (req, res, next) => {
    try {
      const paymentProvider = normalizePaymentProviderFromBody(req.body);
      const order = await mutateDb(async (db) => {
        const u = (db.users || []).find(x => Number(x.id) === Number(req.session.userId));
        if (!u) throw Object.assign(new Error('NOT_LOGGED_IN'), { status: 401 });
        if (!Array.isArray(db.orders)) db.orders = [];
        const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
        const orderId = 'ORD-' + day + '-' + rand;
        const orderRecord = {
          id: orderId,
          userId: u.id,
          productType: 'rename-card',
          productId: 'rename-card',
          amount: RENAME_CARD_PRICE_CNY,
          currency: 'CNY',
          paymentProvider,
          appleAppAccountToken: paymentProvider === 'apple-iap' ? randomUUID() : null,
          providerOrderId: null,
          status: 'pending',
          meta: { itemName: 'rename-card', displayName: '改名卡', qty: 1 },
          createdAt: new Date().toISOString(),
        };
        db.orders.push(orderRecord);
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({ at: orderRecord.createdAt, type: 'star-shop-rename-card-create', userId: u.id, orderId, amount: RENAME_CARD_PRICE_CNY, paymentProvider });
        return orderRecord;
      });
      res.json({
        ok: true,
        order: {
          id: order.id,
          status: order.status,
          amount: order.amount,
          appleAppAccountToken: order.appleAppAccountToken,
        },
        paymentProvider: order.paymentProvider,
        message: '订单已创建，等待支付（或开发模式 stub-auto-pay 自动闭环）',
      });
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // ---- 5. POST /api/star-shop/redeem-rename-card body { orderId } ----（兑现兜底）
  app.post('/api/star-shop/redeem-rename-card', requireAuth, async (req, res, next) => {
    try {
      const orderId = String(req.body?.orderId || '');
      if (!orderId) return res.status(400).json({ error: 'orderId required' });
      const result = await mutateDb(async (db) => {
        const order = (db.orders || []).find(o =>
          o.id === orderId && Number(o.userId) === Number(req.session.userId)
        );
        if (!order) throw Object.assign(new Error('ORDER_NOT_FOUND'), { status: 404 });
        if (order.status !== 'paid') throw Object.assign(new Error('ORDER_NOT_PAID'), { status: 400 });
        if (order.productType !== 'rename-card') throw Object.assign(new Error('NOT_A_RENAME_CARD'), { status: 400 });
        return await mintRenameCardIntoBag(db, order);
      });
      res.json(result);
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // ---- 6. POST /api/star-shop/buy-coins body { qty } ----（v1.8 NG 金币充值）
  // 创建 pending 订单（productType='coin-topup'，amount=qty 元，1 元 = 1 币）。
  // 前端拿 orderId 走 openPaymentMethodModal（kind='coin-topup'）选 支付宝/微信/STUB；
  // paid 后由各支付分支调 mintCoinsIntoUser 把 qty 金币加到 user.coins 标量。
  app.post('/api/star-shop/buy-coins', requireAuth, async (req, res, next) => {
    try {
      const qty = Math.floor(Number(req.body?.qty));
      if (!Number.isInteger(qty) || qty < 1 || qty > 100000) {
        return res.status(400).json({ error: '数量必须为 1~100000 的正整数' });
      }
      const paymentProvider = normalizePaymentProviderFromBody(req.body);
      const order = await mutateDb(async (db) => {
        const u = (db.users || []).find(x => Number(x.id) === Number(req.session.userId));
        if (!u) throw Object.assign(new Error('NOT_LOGGED_IN'), { status: 401 });
        if (!Array.isArray(db.orders)) db.orders = [];
        const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
        const orderId = 'ORD-' + day + '-' + rand;
        const amount = qty * COIN_PRICE_CNY; // 1 元 = 1 币
        const orderRecord = {
          id: orderId,
          userId: u.id,
          productType: 'coin-topup',
          productId: 'coin-topup',
          amount,
          currency: 'CNY',
          paymentProvider,
          appleAppAccountToken: paymentProvider === 'apple-iap' ? randomUUID() : null,
          providerOrderId: null,
          status: 'pending',
          meta: { itemName: 'coin-topup', displayName: '金币充值', qty },
          createdAt: new Date().toISOString(),
        };
        db.orders.push(orderRecord);
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({ at: orderRecord.createdAt, type: 'coin-topup-create', userId: u.id, orderId, qty, amount, paymentProvider });
        return orderRecord;
      });
      res.json({
        ok: true,
        order: {
          id: order.id,
          status: order.status,
          amount: order.amount,
          appleAppAccountToken: order.appleAppAccountToken,
        },
        paymentProvider: order.paymentProvider,
        message: '订单已创建，等待支付（或开发模式 stub-auto-pay 自动闭环）',
      });
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // ---- 7. POST /api/star-shop/redeem-coins body { orderId } ----（金币到账兜底）
  app.post('/api/star-shop/redeem-coins', requireAuth, async (req, res, next) => {
    try {
      const orderId = String(req.body?.orderId || '');
      if (!orderId) return res.status(400).json({ error: 'orderId required' });
      const result = await mutateDb(async (db) => {
        const order = (db.orders || []).find(o =>
          o.id === orderId && Number(o.userId) === Number(req.session.userId)
        );
        if (!order) throw Object.assign(new Error('ORDER_NOT_FOUND'), { status: 404 });
        if (order.status !== 'paid') throw Object.assign(new Error('ORDER_NOT_PAID'), { status: 400 });
        if (order.productType !== 'coin-topup') throw Object.assign(new Error('NOT_A_COIN_TOPUP'), { status: 400 });
        return await mintCoinsIntoUser(db, order);
      });
      res.json(result);
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });
}
