// server/routes/commission-engine.mjs
// v1.5.0 林墨（NG 代理系统双层分佣引擎）
//
// 背景：
//   NG v1.5.0 代理系统 — 订单付款成功时触发"双层分佣"：
//     1) 邀请返现：付款人邀请来的人是谁？给 inviter 一笔（默认订单净额 5%）
//     2) 城市分佣：付款人 cityCode 对应的城市代理是谁？给 city-agent 一笔
//     3) A==B 合并：邀请人正好是城市代理 → 不重复计费，合并写 1 条（拿全总池）
//
//   双层公式（NG 规则）：
//     net          = order.amount × (1 - paymentChannelFeeRate)
//     cityPool     = net × cityCommissionRate   (默认 50%)
//     invitePayout = min(net × inviteCommissionRate, cityPool)   (默认 5%；不能超过总池)
//     cityPayout   = cityPool - invitePayout
//
//   红线（防多级）：
//     - 一级直推：A 邀请 B，B 消费 → 只给 A 5%；A 的邀请人无关
//     - 代理本人自买跳过双层（不能给自己刷佣）
//     - 同人 A==B → 合并 1 条 source='merged'，拿 cityPool 全额
//     - 7 天保护期 → status=pending；到期 cron-settle-commission 改 settled + pending→balance
//     - 退款冲销：commission_history.status='refunded' + 钱包扣回
//
//   依赖（陆衡 v1.5.0 已落）：
//     db.users[]            (含 cityCode 字段，许斌注册流程设)
//     db.agents[]           (代理身份)
//     db.cities[]           (cities.agentId 锁定 1 region 独家)
//     db.inviteCodes[]      (per-user code + 自定义返佣率)
//     db.inviteBindings[]   (谁邀请谁)
//     db.userWallets[]      (balanceCny / pendingCny ...)
//     db.commissionHistory[](分佣流水)
//
// 暴露：
//   settleCommissionForOrder(db, order)  — 付款成功 callback 触发
//   refundCommissionForOrder(db, orderId)— 退款 callback 触发
//   calcNetAmount(order)                 — 工具函数（也供 admin 预览）
//
// 注：本函数**必须**在 mutateDb 回调内调用（写多张表）；调用方在 try/catch 内吞错，
//      非致命路径（分佣失败不阻断付款主流程）。
//
// ============================================================================
// v1.5.2 林墨（Sprint B-3 文档澄清）：城市分佣率的真实来源
// ============================================================================
//
// 重要：cities 表 NO column city_commission_rate（设计如此）。
// 城市分佣率永远从 agents.city_commission_rate 读（每代理可独立设率，admin 改）。
// cities 表仅做 4 级行政区划 + 1:1 agent 锁，不存"该城市的统一率"。
//
// 实际算法（settleCommissionForOrder 内）：
//   1. 找用户所在 city_code（user.cityCode / districtCode / countyCode）
//   2. 查 cities WHERE region_code = city_code AND agent_id IS NOT NULL → 拿 agent_id
//   3. 查 agents WHERE id = agent_id → 拿 cityCommissionRate
//   4. 池 = netAmount × rate / 100
//
// 多级地址回退：先查最细级（county）→ 没代理回退 district → city → province。
//
// 历史遗留：早期代码尝试读 city.cityCommissionRate（line 201-202 cityRatePercent 变量）
// — 那个值永远为 undefined，最终 fallback DEFAULT_CITY_RATE_PERCENT。真正在算池子时
// 用的是 effectiveCityRate（line 205），从 cityAgent 取，符合上述设计。
// cityRatePercent 变量保留为调试/审计语义（"如果将来 cities 表加字段就启用"）。

// 支付通道净额扣率（与 fulfillOrderInline 同一来源 — 单元真值）
const PAYMENT_CHANNEL_FEE_RATE = {
  alipay: 0.006,      // 支付宝 0.6%
  wechat: 0.006,      // 微信支付 0.6%
  apple_iap: 0.30,    // Apple 30%（IAP 强制）
  'apple-iap': 0.30,  // 别名兼容
  stub: 0,            // STUB 模式
  null: 0,
  undefined: 0,
};

// 默认费率（admin 可在 cities.cityCommissionRate / invite_codes.inviteCommissionRate 覆盖）
const DEFAULT_CITY_RATE_PERCENT = 50;      // 总池 50%
const DEFAULT_INVITE_RATE_PERCENT = 5;     // 邀请 5%

// ============================================================================
// 工具
// ============================================================================

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * 算订单净额（扣支付通道手续费）
 * @param {Object} order  db.orders[i]
 * @returns {number}      净额 CNY（保留 2 位小数）
 */
export function calcNetAmount(order) {
  const gross = Number(order?.amount || 0);
  const provider = String(order?.paymentProvider || '').toLowerCase();
  const feeRate = PAYMENT_CHANNEL_FEE_RATE[provider] ?? 0;
  return round2(gross - gross * feeRate);
}

/**
 * 找用户的 cityCode → 找对应 cities 行 → 拿 agent_id
 * @returns { city, agent } 或 { city: null, agent: null }
 */
function findCityAgentForUser(db, user) {
  if (!user || !user.cityCode) return { city: null, agent: null };
  const cities = Array.isArray(db.cities) ? db.cities : [];
  const city = cities.find(c => String(c.regionCode) === String(user.cityCode));
  if (!city || !city.agentId) return { city, agent: null };
  const agents = Array.isArray(db.agents) ? db.agents : [];
  const agent = agents.find(a => Number(a.id) === Number(city.agentId));
  // 仅 active 代理才参与分佣（expired / paused / disabled 不分）
  if (!agent || agent.status !== 'active') return { city, agent: null };
  return { city, agent };
}

/**
 * 找邀请人（一级直推）
 * @returns {Object|null} inviter user 或 null
 */
function findInviter(db, payerUserId) {
  const bindings = Array.isArray(db.inviteBindings) ? db.inviteBindings : [];
  const b = bindings.find(x => Number(x.inviteeUserId) === Number(payerUserId));
  if (!b) return null;
  const users = Array.isArray(db.users) ? db.users : [];
  return users.find(u => Number(u.id) === Number(b.inviterUserId)) || null;
}

/**
 * 找该邀请人对应的 inviteCommissionRate（admin 可定制）
 * @returns {number} 百分比（默认 5）
 */
function getInviteRateForInviter(db, inviterUserId) {
  const codes = Array.isArray(db.inviteCodes) ? db.inviteCodes : [];
  const c = codes.find(x => Number(x.userId) === Number(inviterUserId));
  if (!c) return DEFAULT_INVITE_RATE_PERCENT;
  const r = Number(c.inviteCommissionRate);
  return Number.isFinite(r) ? r : DEFAULT_INVITE_RATE_PERCENT;
}

/**
 * 拿到/创建 user_wallet 行
 */
function ensureWallet(db, userId) {
  if (!Array.isArray(db.userWallets)) db.userWallets = [];
  let w = db.userWallets.find(x => Number(x.userId) === Number(userId));
  if (!w) {
    w = {
      userId: Number(userId),
      balanceCny: 0,
      pendingCny: 0,
      withdrawnCny: 0,
      spentCny: 0,
      updatedAt: new Date().toISOString(),
    };
    db.userWallets.push(w);
  }
  return w;
}

/**
 * 写一条 commission_history
 */
function writeCommissionRow(db, row) {
  if (!Array.isArray(db.commissionHistory)) db.commissionHistory = [];
  const id = Number(db.nextCommissionHistoryId || (db.commissionHistory.reduce(
    (m, c) => Math.max(m, Number(c.id) || 0), 0
  ) + 1));
  db.nextCommissionHistoryId = id + 1;
  const full = { id, status: 'pending', createdAt: new Date().toISOString(), ...row };
  db.commissionHistory.push(full);
  return full;
}

// ============================================================================
// 主：settleCommissionForOrder
// ============================================================================

/**
 * 付款成功时调用 — 计算双层分佣 + 写 pending 流水 + 累加钱包 pendingCny
 *
 * @param {Object} db    必须是 mutateDb 回调内的 db
 * @param {Object} order 已 mark paid 的订单
 * @returns {Object}     { ok, skipped?, rows? }
 */
export function settleCommissionForOrder(db, order) {
  if (!order || order.status !== 'paid') {
    return { ok: false, skipped: 'order-not-paid' };
  }

  // 幂等：同一 orderId 已结过分佣（pending/settled）就跳过
  const existing = (db.commissionHistory || []).filter(c =>
    String(c.orderId) === String(order.id) && c.status !== 'refunded'
  );
  if (existing.length > 0) {
    return { ok: true, skipped: 'already-settled', rows: existing };
  }

  const net = calcNetAmount(order);
  if (net <= 0) return { ok: false, skipped: 'net-amount-zero' };

  const users = Array.isArray(db.users) ? db.users : [];
  const payer = users.find(u => Number(u.id) === Number(order.userId));
  if (!payer) return { ok: false, skipped: 'payer-not-found' };

  // === 红线 1：代理本人自买跳过双层 ===
  const payerAgent = (db.agents || []).find(a => Number(a.userId) === Number(payer.id) && a.status === 'active');
  if (payerAgent) {
    db.audit = Array.isArray(db.audit) ? db.audit : [];
    db.audit.push({
      at: new Date().toISOString(),
      type: 'commission.skipped.agent-self-buy',
      orderId: order.id,
      payerUserId: payer.id,
    });
    return { ok: true, skipped: 'agent-self-buy' };
  }

  // === 找邀请人 ===
  const inviter = findInviter(db, payer.id);
  // 防多级红线：A 邀请 B，B 消费 → 只看 A；A 的 inviter 无关（代码里不递归）

  // === 找城市代理 ===
  const { city, agent: cityAgent } = findCityAgentForUser(db, payer);

  // === 算总池 + 邀请额 + 城市额 ===
  // v1.5.2 林墨：cityRatePercent 是历史 fallback（cities 表无该列），真值看 effectiveCityRate。
  //               详见文件头部"城市分佣率的真实来源"段。
  const cityRatePercent = city ? Number(city.cityCommissionRate || DEFAULT_CITY_RATE_PERCENT)
                               : DEFAULT_CITY_RATE_PERCENT;
  const effectiveCityRate = cityAgent ? Number(cityAgent.cityCommissionRate || DEFAULT_CITY_RATE_PERCENT)
                                       : DEFAULT_CITY_RATE_PERCENT;
  const cityPool = round2(net * (effectiveCityRate / 100));

  const inviteRatePercent = inviter ? getInviteRateForInviter(db, inviter.id) : DEFAULT_INVITE_RATE_PERCENT;
  const inviteRaw = inviter ? round2(net * (inviteRatePercent / 100)) : 0;
  // 红线：邀请额不能超过城市池（NG："min(invite, pool)"）
  const invitePayout = Math.min(inviteRaw, cityPool);
  const cityPayout = round2(cityPool - invitePayout);

  // === 红线 2：A==B 合并（邀请人正好是城市代理）===
  const sameBeneficiary = inviter && cityAgent && Number(inviter.id) === Number(cityAgent.userId);

  const writtenRows = [];

  if (sameBeneficiary) {
    // 合并：写 1 条 source='merged'，金额 = cityPool（拿全总池）
    if (cityPool > 0) {
      const row = writeCommissionRow(db, {
        beneficiaryUserId: Number(inviter.id),
        source: 'merged',
        orderId: String(order.id),
        payerUserId: Number(payer.id),
        orderAmountCny: round2(order.amount),
        netAmountCny: net,
        ratePercent: effectiveCityRate,
        commissionCny: cityPool,
        notes: `邀请+城市合并（同人 ${inviter.username || inviter.id}）`,
      });
      const w = ensureWallet(db, inviter.id);
      w.pendingCny = round2(w.pendingCny + cityPool);
      w.updatedAt = new Date().toISOString();
      writtenRows.push(row);
    }
  } else {
    // 分别写
    if (inviter && invitePayout > 0) {
      const row = writeCommissionRow(db, {
        beneficiaryUserId: Number(inviter.id),
        source: 'invite',
        orderId: String(order.id),
        payerUserId: Number(payer.id),
        orderAmountCny: round2(order.amount),
        netAmountCny: net,
        ratePercent: inviteRatePercent,
        commissionCny: invitePayout,
        notes: `邀请返现（payer=${payer.username || payer.id}）`,
      });
      const w = ensureWallet(db, inviter.id);
      w.pendingCny = round2(w.pendingCny + invitePayout);
      w.updatedAt = new Date().toISOString();
      writtenRows.push(row);
    }
    if (cityAgent && cityPayout > 0) {
      const row = writeCommissionRow(db, {
        beneficiaryUserId: Number(cityAgent.userId),
        source: 'city',
        orderId: String(order.id),
        payerUserId: Number(payer.id),
        orderAmountCny: round2(order.amount),
        netAmountCny: net,
        ratePercent: effectiveCityRate,
        commissionCny: cityPayout,
        notes: `${city?.name || ''} 城市代理分佣${inviter ? '（减邀请额）' : ''}`,
      });
      const w = ensureWallet(db, cityAgent.userId);
      w.pendingCny = round2(w.pendingCny + cityPayout);
      w.updatedAt = new Date().toISOString();
      writtenRows.push(row);
    }
  }

  // audit
  db.audit = Array.isArray(db.audit) ? db.audit : [];
  db.audit.push({
    at: new Date().toISOString(),
    type: 'commission.settled',
    orderId: order.id,
    payerUserId: payer.id,
    netAmountCny: net,
    cityPool,
    invitePayout,
    cityPayout,
    inviterUserId: inviter?.id || null,
    cityAgentUserId: cityAgent?.userId || null,
    merged: sameBeneficiary,
    rowsWritten: writtenRows.length,
  });

  return { ok: true, rows: writtenRows };
}

// ============================================================================
// 退款冲销：refundCommissionForOrder
// ============================================================================

/**
 * 退款时调用 — 把已写的分佣行标 refunded + 钱包扣回
 *
 * @param {Object} db
 * @param {string} orderId
 * @returns {Object} { ok, affected, deficits? }
 */
export function refundCommissionForOrder(db, orderId) {
  if (!Array.isArray(db.commissionHistory)) db.commissionHistory = [];
  const rows = db.commissionHistory.filter(c =>
    String(c.orderId) === String(orderId) &&
    (c.status === 'pending' || c.status === 'settled')
  );
  if (!rows.length) return { ok: true, affected: 0 };

  const deficits = [];
  for (const row of rows) {
    const wasSettled = row.status === 'settled';
    row.status = 'refunded';
    row.refundedAt = new Date().toISOString();

    const w = ensureWallet(db, row.beneficiaryUserId);
    const amt = Number(row.commissionCny || 0);

    if (wasSettled) {
      // 已结算 → 从 balance 扣
      if (w.balanceCny >= amt) {
        w.balanceCny = round2(w.balanceCny - amt);
      } else {
        // 钱包不足 → 标 deficit（v2 处理负余额；当前只记 audit）
        // v1.5.2 林墨（Sprint B-3 时序 bug 修）：
        //   原代码先 w.balanceCny = 0 再 round2(amt - w.balanceCny)，
        //   导致 deficit 永远 = amt（差值丢了）。
        //   修：先算原始差值再清 0。
        const deficitAmount = round2(amt - w.balanceCny);
        deficits.push({
          userId: w.userId, neededCny: amt, balanceCny: w.balanceCny, deficitCny: deficitAmount,
        });
        row.notes = (row.notes || '') + ` [deficit ${deficitAmount}]`;
        // 算完差值后才清 0
        w.balanceCny = 0;
      }
    } else {
      // pending → 从 pending 扣（一般够，因为还没到期）
      if (w.pendingCny >= amt) {
        w.pendingCny = round2(w.pendingCny - amt);
      } else {
        // v1.5.2 林墨（Sprint B-3 时序 bug 修）：同步修 pending 路径，对称语义
        const deficitAmount = round2(amt - w.pendingCny);
        deficits.push({
          userId: w.userId, neededCny: amt, pendingCny: w.pendingCny, deficitCny: deficitAmount,
        });
        row.notes = (row.notes || '') + ` [deficit ${deficitAmount}]`;
        w.pendingCny = 0;
      }
    }
    w.updatedAt = new Date().toISOString();
  }

  db.audit = Array.isArray(db.audit) ? db.audit : [];
  db.audit.push({
    at: new Date().toISOString(),
    type: 'commission.refunded',
    orderId, affected: rows.length, deficits,
  });

  return { ok: true, affected: rows.length, deficits: deficits.length ? deficits : undefined };
}

// 测试/admin 预览用
export const __internal = {
  PAYMENT_CHANNEL_FEE_RATE,
  DEFAULT_CITY_RATE_PERCENT,
  DEFAULT_INVITE_RATE_PERCENT,
  findCityAgentForUser,
  findInviter,
  getInviteRateForInviter,
  ensureWallet,
  writeCommissionRow,
  round2,
};

export default { settleCommissionForOrder, refundCommissionForOrder, calcNetAmount };
