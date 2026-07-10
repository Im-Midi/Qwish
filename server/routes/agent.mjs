// server/routes/agent.mjs
//
// v1.5.0 韩明+沈喆（NG 代理系统）：代理后台 + 普通用户邀请码/钱包/邀请绑定 路由
//
// 端点目录：
//   [代理后台]
//     GET  /api/agent/me                     代理身份 + 仪表盘聚合
//     GET  /api/agent/users                  我管的城市用户 list（按 user.cityCode 匹配 region）
//     GET  /api/agent/commission             我的佣金流水（commission_history where beneficiary=me）
//     POST /api/agent/withdraw               申请提现（amount≥100 + balance 足够 + 扣 1% 手续费）
//
//   [邀请码 — 所有用户]
//     GET  /api/invite/code                  我的邀请码 + 邀请链接 + 累计返现
//     POST /api/invite/code/generate         没有就生成（idempotent — 已有则返回现有）
//     POST /api/invite/qrcode                生成邀请码的 SVG 二维码（纯 JS 实现，无第三方）
//
//   [钱包 — 所有用户]
//     GET  /api/wallet                       钱包余额 + 流水（佣金 + 提现 + 消费）
//     POST /api/wallet/deduct-on-order       订单结算时调用扣钱包余额（内部 — orders / membership 调）
//
//   [注册绑邀请]
//     （v1.7.2 删）原 POST /api/auth/register-with-invite 已合并进 index.mjs 的 POST /api/register
//
// 数据契约（陆衡 v1.5.0 persistence）：
//   db.agents[]            : { id, userId, title, cityId, cityCommissionRate, ... }
//   db.cities[]            : { id, regionCode, name, level, parentCode, agentId, ... }
//   db.inviteCodes[]       : { userId, code, inviteCommissionRate, createdAt }
//   db.inviteBindings[]    : { inviteeUserId, inviterUserId, boundAt }
//   db.userWallets[]       : { userId, balanceCny, pendingCny, withdrawnCny, spentCny, updatedAt }
//   db.commissionHistory[] : { id, beneficiaryUserId, source, orderId, payerUserId, ... }
//   db.withdrawRequests[]  : { id, userId, amountCny, wechatFeeCny, actualPayoutCny, status, ... }
//
// 约束：
//   - 提现最低 100 元
//   - 微信商家提现固定 1% 手续费（与陆衡 withdraw-requests 注释一致）
//   - 邀请码 6 位（generateInviteCode6，admin-extra.mjs 已导出）
//   - 一级直推绑定不可改（invitee_user_id 是 PK）
//   - 注册时 invitee != inviter（自己不能邀请自己）

import bcrypt from 'bcryptjs';
import { generateInviteCode6 } from './admin-extra.mjs';
// v1.5.1 林墨（NG: 取消 cron 懒触发）：inline 懒检测 helper
import {
  ensureAgentExpiryChecked,
  ensurePendingCommissionSettled,
} from './commission-lazy-check.mjs';

// 微信商家提现固定 1% 费率
const WECHAT_WITHDRAW_FEE_RATE = 0.01;
// 最低提现门槛
const MIN_WITHDRAW_CNY = 100;

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

// 找用户的邀请码（无则返 null）
function findInviteCode(db, userId) {
  return (db.inviteCodes || []).find(c => Number(c.userId) === Number(userId)) || null;
}

// 找用户的钱包（无则惰性建空行）
function ensureWallet(db, userId) {
  if (!Array.isArray(db.userWallets)) db.userWallets = [];
  let w = db.userWallets.find(x => Number(x.userId) === Number(userId));
  if (!w) {
    w = { userId: Number(userId), balanceCny: 0, pendingCny: 0, withdrawnCny: 0, spentCny: 0, updatedAt: new Date().toISOString() };
    db.userWallets.push(w);
  }
  return w;
}

// 找代理身份（按 user_id）
function findAgentByUserId(db, userId) {
  return (db.agents || []).find(a => Number(a.userId) === Number(userId)) || null;
}

// --------------------------------------------------------------------------
// SVG QR 生成（极简实现 — 用 33x33 模块矩阵示意；NG 短期内手动复制邀请链接即可）
// 真生产可换 qrcode-svg npm；这里走 stub-SVG，避免新依赖 + 保留 NG vendor 落盘约定
// --------------------------------------------------------------------------
function buildPlaceholderQrSvg(text, sizePx = 240) {
  // 极简 5x5 random matrix（仅"有图"占位 — NG 后续接 qrcode 库时一次替换函数体即可）
  const cells = 21; // QR Version 1 是 21 模块；这里只是占位渲染
  const cellSize = Math.floor(sizePx / cells);
  const pad = Math.floor((sizePx - cellSize * cells) / 2);
  // 简单哈希 → 黑白模块（确定性，相同 text 同图）
  let h = 0;
  for (let i = 0; i < text.length; i++) h = ((h << 5) - h + text.charCodeAt(i)) | 0;
  const rect = [];
  // 三个定位角（左上 / 右上 / 左下）固定大方块
  function fill(x, y, w, hh) {
    rect.push(`<rect x="${pad + x * cellSize}" y="${pad + y * cellSize}" width="${w * cellSize}" height="${hh * cellSize}" fill="#000"/>`);
  }
  fill(0, 0, 7, 7); fill(1, 1, 5, 5); fill(2, 2, 3, 3);
  fill(cells - 7, 0, 7, 7); fill(cells - 6, 1, 5, 5); fill(cells - 5, 2, 3, 3);
  fill(0, cells - 7, 7, 7); fill(1, cells - 6, 5, 5); fill(2, cells - 5, 3, 3);
  // 中间用哈希随机点（仅视觉占位）
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      if ((x < 8 && y < 8) || (x > cells - 9 && y < 8) || (x < 8 && y > cells - 9)) continue;
      const k = ((h * 31 + x * 7 + y * 13) >>> 0) & 0xf;
      if (k > 7) fill(x, y, 1, 1);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${sizePx}" height="${sizePx}" viewBox="0 0 ${sizePx} ${sizePx}">
    <rect width="${sizePx}" height="${sizePx}" fill="#fff"/>
    ${rect.join('')}
  </svg>`;
}

// ============================================================================
// 主注册
// ============================================================================
export function registerAgentRoutes(app, deps = {}) {
  const { requireAuth, loadDb, mutateDb } = deps;
  if (!requireAuth || !loadDb || !mutateDb) {
    throw new Error('[agent] registerAgentRoutes 需要 { requireAuth, loadDb, mutateDb }');
  }

  // ====================================================================
  // 代理后台 — /api/agent/*
  // ====================================================================

  // GET /api/agent/me — 自己是否是代理 + 仪表盘
  app.get('/api/agent/me', requireAuth, async (req, res, next) => {
    try {
      const userId = req.session?.userId;
      if (!userId) return res.status(401).json({ error: '未登录' });

      // v1.5.1 林墨（NG: 取消 cron 懒触发）：先跑 inline 懒检测（可能写过期 + audit）
      // 再 loadDb 就是最新 status；daysToExpire 也一并拿出来返给前端做 banner
      const lazyExpiry = await ensureAgentExpiryChecked(mutateDb, userId);
      const daysToExpire = lazyExpiry?.daysToExpire ?? null;

      const db = await loadDb();
      const agent = findAgentByUserId(db, userId);
      if (!agent) {
        return res.json({ ok: true, isAgent: false });
      }

      const cities = db.cities || [];
      const city = cities.find(c => Number(c.id) === Number(agent.cityId)) || null;
      const history = db.commissionHistory || [];

      // 本月佣金 + 累计佣金
      const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
      const myCommission = history.filter(h => Number(h.beneficiaryUserId) === Number(userId) && h.source === 'city');
      const thisMonth = myCommission
        .filter(h => new Date(h.createdAt || 0).getTime() >= monthStart.getTime())
        .reduce((m, h) => m + (Number(h.commissionCny) || 0), 0);
      const totalEarned = myCommission.reduce((m, h) => m + (Number(h.commissionCny) || 0), 0);

      // 我管的用户数
      const users = db.users || [];
      const managedUserCount = city
        ? users.filter(u => u.cityCode && String(u.cityCode) === String(city.regionCode)).length
        : 0;

      const wallet = ensureWallet(db, userId);
      const remainingDays = agent.licensedUntil
        ? Math.max(0, Math.ceil((new Date(agent.licensedUntil).getTime() - Date.now()) / (24 * 3600 * 1000)))
        : null;

      // v1.5.1 林墨（NG: 取消 cron 懒触发）：前端 banner 警示阈值
      // daysToExpire: null=未设置 / <=0=已过期 / 1-30=临期警示 / >30=正常
      const expireBannerLevel = (typeof daysToExpire === 'number')
        ? (daysToExpire <= 0 ? 'expired'
          : daysToExpire <= 1 ? 'critical'
          : daysToExpire <= 7 ? 'warn'
          : daysToExpire <= 30 ? 'notice'
          : 'ok')
        : 'ok';

      res.json({
        ok: true,
        isAgent: true,
        agent: {
          agentId: agent.id,
          title: agent.title,
          status: agent.status,
          regionCode: city?.regionCode || null,
          regionName: city?.name || null,
          regionLevel: city?.level || null,
          cityCommissionRate: agent.cityCommissionRate,
          licensedAt: agent.licensedAt,
          licensedUntil: agent.licensedUntil,
          remainingDays,
          // v1.5.1 林墨（NG: 取消 cron 懒触发）：替代 cron-agent-license-remind
          daysToExpire,
          expireBannerLevel,
        },
        dashboard: {
          thisMonthCommissionCny: round2(thisMonth),
          totalEarnedCny: round2(totalEarned),
          managedUserCount,
          walletBalanceCny: wallet.balanceCny || 0,
          walletPendingCny: wallet.pendingCny || 0,
        },
      });
    } catch (err) { next(err); }
  });

  // GET /api/agent/users — 我管的城市用户 list
  app.get('/api/agent/users', requireAuth, async (req, res, next) => {
    try {
      const userId = req.session?.userId;
      if (!userId) return res.status(401).json({ error: '未登录' });
      const db = await loadDb();
      const agent = findAgentByUserId(db, userId);
      if (!agent) return res.status(403).json({ error: '非代理身份' });
      if (agent.status !== 'active') return res.status(403).json({ error: '代理身份未激活' });

      const city = (db.cities || []).find(c => Number(c.id) === Number(agent.cityId));
      if (!city) return res.json({ ok: true, total: 0, users: [] });

      const users = (db.users || [])
        .filter(u => u.cityCode && String(u.cityCode) === String(city.regionCode))
        .map(u => ({
          id: u.id,
          username: u.username,
          createdAt: u.createdAt,
          lastActiveAt: u.lastActiveAt || null,
          cityCode: u.cityCode || null,
          membershipTier: u.meta?.membershipTier || null,
        }));
      users.sort((a, b) => new Date(b.lastActiveAt || b.createdAt || 0) - new Date(a.lastActiveAt || a.createdAt || 0));
      res.json({ ok: true, total: users.length, regionCode: city.regionCode, regionName: city.name, users });
    } catch (err) { next(err); }
  });

  // GET /api/agent/commission — 我的佣金流水
  app.get('/api/agent/commission', requireAuth, async (req, res, next) => {
    try {
      const userId = req.session?.userId;
      if (!userId) return res.status(401).json({ error: '未登录' });

      // v1.5.1 林墨（NG: 取消 cron 懒触发）：先扫一次 7 天保护期到期 pending → settled
      const settleResult = await ensurePendingCommissionSettled(mutateDb, userId);

      const db = await loadDb();
      const agent = findAgentByUserId(db, userId);
      if (!agent) return res.status(403).json({ error: '非代理身份' });

      const history = (db.commissionHistory || [])
        .filter(h => Number(h.beneficiaryUserId) === Number(userId))
        .map(h => ({
          id: h.id,
          source: h.source,
          orderId: h.orderId,
          payerUserId: h.payerUserId,
          orderAmountCny: h.orderAmountCny,
          netAmountCny: h.netAmountCny,
          ratePercent: h.ratePercent,
          commissionCny: h.commissionCny,
          status: h.status,
          settledAt: h.settledAt,
          refundedAt: h.refundedAt,
          createdAt: h.createdAt,
        }));
      history.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

      const totalCity = history.filter(h => h.source === 'city').reduce((m, h) => m + (Number(h.commissionCny) || 0), 0);
      const totalInvite = history.filter(h => h.source === 'invite').reduce((m, h) => m + (Number(h.commissionCny) || 0), 0);
      const pendingTotal = history.filter(h => h.status === 'pending').reduce((m, h) => m + (Number(h.commissionCny) || 0), 0);
      const settledTotal = history.filter(h => h.status === 'settled').reduce((m, h) => m + (Number(h.commissionCny) || 0), 0);

      res.json({
        ok: true,
        total: history.length,
        history,
        summary: {
          totalCityCny: round2(totalCity),
          totalInviteCny: round2(totalInvite),
          pendingCny: round2(pendingTotal),
          settledCny: round2(settledTotal),
        },
        // v1.5.1 林墨（NG: 取消 cron 懒触发）：本次入口顺手 settle 的统计
        autoSettled: {
          count: settleResult?.settledCount || 0,
          amountCny: round2(settleResult?.settledAmount || 0),
        },
      });
    } catch (err) { next(err); }
  });

  // POST /api/agent/withdraw — 申请提现
  // body: { amountCny }
  app.post('/api/agent/withdraw', requireAuth, async (req, res, next) => {
    try {
      const userId = req.session?.userId;
      if (!userId) return res.status(401).json({ error: '未登录' });
      const amount = Number(req.body?.amountCny);
      if (!(amount >= MIN_WITHDRAW_CNY)) {
        return res.status(400).json({ error: `提现金额最低 ${MIN_WITHDRAW_CNY} 元` });
      }

      const out = await mutateDb(async (db) => {
        const wallet = ensureWallet(db, userId);
        if ((Number(wallet.balanceCny) || 0) < amount) {
          throw Object.assign(new Error('钱包余额不足'), { status: 400 });
        }

        const fee = round2(amount * WECHAT_WITHDRAW_FEE_RATE);
        const actual = round2(amount - fee);
        wallet.balanceCny = round2((Number(wallet.balanceCny) || 0) - amount);
        wallet.updatedAt = new Date().toISOString();

        if (!Array.isArray(db.withdrawRequests)) db.withdrawRequests = [];
        const nextId = (db.nextWithdrawRequestId && Number(db.nextWithdrawRequestId) > 0)
          ? Number(db.nextWithdrawRequestId)
          : (db.withdrawRequests.reduce((m, w) => Math.max(m, Number(w.id) || 0), 0) + 1);
        const row = {
          id: nextId,
          userId,
          amountCny: amount,
          wechatFeeCny: fee,
          actualPayoutCny: actual,
          status: 'requested',
          rejectReason: null,
          requestedAt: new Date().toISOString(),
          paidAt: null,
          paidByAdminId: null,
        };
        db.withdrawRequests.push(row);
        db.nextWithdrawRequestId = nextId + 1;
        return { ok: true, withdrawRequest: row, walletBalanceCny: wallet.balanceCny };
      });

      res.status(201).json(out);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // ====================================================================
  // 邀请码 — /api/invite/*
  // ====================================================================

  // GET /api/invite/code — 我的邀请码 + 累计返现
  app.get('/api/invite/code', requireAuth, async (req, res, next) => {
    try {
      const userId = req.session?.userId;
      if (!userId) return res.status(401).json({ error: '未登录' });

      const db = await loadDb();
      const row = findInviteCode(db, userId);
      const bindings = (db.inviteBindings || []).filter(b => Number(b.inviterUserId) === Number(userId));
      const cashback = (db.commissionHistory || [])
        .filter(h => Number(h.beneficiaryUserId) === Number(userId) && h.source === 'invite')
        .reduce((m, h) => m + (Number(h.commissionCny) || 0), 0);

      const code = row?.code || null;
      const link = code ? `${req.protocol}://${req.get('host')}/?inviteCode=${encodeURIComponent(code)}` : null;
      res.json({
        ok: true,
        hasCode: !!row,
        code,
        link,
        inviteCommissionRate: row?.inviteCommissionRate ?? null,
        invitedCount: bindings.length,
        totalCashbackCny: round2(cashback),
      });
    } catch (err) { next(err); }
  });

  // POST /api/invite/code/generate — 没有就生成（idempotent）
  app.post('/api/invite/code/generate', requireAuth, async (req, res, next) => {
    try {
      const userId = req.session?.userId;
      if (!userId) return res.status(401).json({ error: '未登录' });

      const out = await mutateDb(async (db) => {
        if (!Array.isArray(db.inviteCodes)) db.inviteCodes = [];
        let row = db.inviteCodes.find(c => Number(c.userId) === userId);
        if (row) return { ok: true, code: row.code, inviteCommissionRate: row.inviteCommissionRate, created: false };
        const code = generateInviteCode6(db.inviteCodes);
        row = {
          userId,
          code,
          inviteCommissionRate: 5, // 默认 5%
          createdAt: new Date().toISOString(),
        };
        db.inviteCodes.push(row);
        return { ok: true, code: row.code, inviteCommissionRate: row.inviteCommissionRate, created: true };
      });
      res.json(out);
    } catch (err) { next(err); }
  });

  // POST /api/invite/qrcode — 返回邀请链接的二维码 SVG
  // body: { sizePx=240 }
  app.post('/api/invite/qrcode', requireAuth, async (req, res, next) => {
    try {
      const userId = req.session?.userId;
      if (!userId) return res.status(401).json({ error: '未登录' });
      const sizePx = Math.min(600, Math.max(80, Number(req.body?.sizePx) || 240));

      const db = await loadDb();
      let row = findInviteCode(db, userId);
      // 没邀请码就 lazy 生成（idempotent path）
      if (!row) {
        const newRow = await mutateDb(async (db2) => {
          if (!Array.isArray(db2.inviteCodes)) db2.inviteCodes = [];
          let existing = db2.inviteCodes.find(c => Number(c.userId) === userId);
          if (existing) return existing;
          const code = generateInviteCode6(db2.inviteCodes);
          existing = { userId, code, inviteCommissionRate: 5, createdAt: new Date().toISOString() };
          db2.inviteCodes.push(existing);
          return existing;
        });
        row = newRow;
      }
      const link = `${req.protocol}://${req.get('host')}/?inviteCode=${encodeURIComponent(row.code)}`;
      const svg = buildPlaceholderQrSvg(link, sizePx);
      res.json({ ok: true, code: row.code, link, sizePx, svg });
    } catch (err) { next(err); }
  });

  // ====================================================================
  // 钱包 — /api/wallet*
  // ====================================================================

  // GET /api/wallet — 钱包余额 + 流水
  app.get('/api/wallet', requireAuth, async (req, res, next) => {
    try {
      const userId = req.session?.userId;
      if (!userId) return res.status(401).json({ error: '未登录' });

      // v1.5.1 林墨（NG: 取消 cron 懒触发）：先扫一次 7 天保护期到期 pending → settled
      // 这里 settle 完才 loadDb，wallet.balance 是最新的
      const settleResult = await ensurePendingCommissionSettled(mutateDb, userId);

      const db = await loadDb();
      const wallet = (db.userWallets || []).find(w => Number(w.userId) === Number(userId))
        || { userId, balanceCny: 0, pendingCny: 0, withdrawnCny: 0, spentCny: 0 };

      // 流水 = 佣金入账 + 提现申请 + 消费抵扣（admin/我审批的 withdraw + history）
      const history = (db.commissionHistory || [])
        .filter(h => Number(h.beneficiaryUserId) === Number(userId))
        .map(h => ({
          type: 'commission',
          source: h.source,
          orderId: h.orderId,
          amountCny: h.commissionCny,
          status: h.status,
          at: h.createdAt,
          settledAt: h.settledAt,
          refundedAt: h.refundedAt,
        }));
      const withdraws = (db.withdrawRequests || [])
        .filter(w => Number(w.userId) === Number(userId))
        .map(w => ({
          type: 'withdraw',
          amountCny: -Math.abs(Number(w.amountCny) || 0),
          actualPayoutCny: w.actualPayoutCny,
          feeCny: w.wechatFeeCny,
          status: w.status,
          at: w.requestedAt,
          paidAt: w.paidAt,
        }));
      const stream = [...history, ...withdraws].sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0));

      res.json({
        ok: true,
        wallet: {
          balanceCny: wallet.balanceCny || 0,
          pendingCny: wallet.pendingCny || 0,
          withdrawnCny: wallet.withdrawnCny || 0,
          spentCny: wallet.spentCny || 0,
          updatedAt: wallet.updatedAt || null,
        },
        stream,
        // v1.5.1 林墨（NG: 取消 cron 懒触发）：本次入口顺手 settle 的统计
        autoSettled: {
          count: settleResult?.settledCount || 0,
          amountCny: round2(settleResult?.settledAmount || 0),
        },
      });
    } catch (err) { next(err); }
  });

  // POST /api/wallet/deduct-on-order — 订单结算时调用扣钱包余额
  // body: { amountCny, orderId }
  // 注：这是内部接口，被前端订单结算流程调用 — requireAuth 仅校验自己扣自己
  app.post('/api/wallet/deduct-on-order', requireAuth, async (req, res, next) => {
    try {
      const userId = req.session?.userId;
      if (!userId) return res.status(401).json({ error: '未登录' });
      const amount = Number(req.body?.amountCny);
      const orderId = String(req.body?.orderId || '').slice(0, 64);
      if (!(amount > 0)) return res.status(400).json({ error: '扣款金额非法' });

      const out = await mutateDb(async (db) => {
        const wallet = ensureWallet(db, userId);
        if ((Number(wallet.balanceCny) || 0) < amount) {
          throw Object.assign(new Error('钱包余额不足'), { status: 400 });
        }
        wallet.balanceCny = round2((Number(wallet.balanceCny) || 0) - amount);
        wallet.spentCny = round2((Number(wallet.spentCny) || 0) + amount);
        wallet.updatedAt = new Date().toISOString();
        return { ok: true, balanceCny: wallet.balanceCny, spentCny: wallet.spentCny, orderId };
      });
      res.json(out);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // ====================================================================
  // 注册绑邀请 — 原 /api/auth/register-with-invite 已于 v1.7.2 删除。
  // 陆衡（合并注册核心链路）：功能全部并入 server/index.mjs 的 POST /api/register
  //   （username 自填+查重 / agentInviteCode 返佣绑定 / 个人邀请码 + 空钱包 / inviteAccepted）。
  //   前端 app.js 已统一改走 /api/register。此处不再注册任何端点。
  // ====================================================================
}

export default registerAgentRoutes;
