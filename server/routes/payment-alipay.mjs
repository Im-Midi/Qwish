// server/routes/payment-alipay.mjs
// v1.4.33 林墨（NG 真支付对接）：支付宝 OpenAPI 真接入
//
// 范围（仿 v1.4.32 韩明 payment-wechat.mjs 零依赖模式）：
//   - PC 网站支付 alipay.trade.page.pay （桌面浏览器跳支付宝收银台）
//   - 手机网站支付 alipay.trade.wap.pay （H5 浏览器跳手机收银台）
//   - 主动查单 alipay.trade.query（前端创单后轮询/兜底）
//   - 异步通知回调 /api/payment/callback/alipay （RSA2 验签 + mark-paid + 发权益）
//
// 不引入第三方 SDK（与 v1.4.31 HANDOFF v1 "不新增 npm 约束" 对齐）：
//   - 签名 / 验签：node:crypto SHA256withRSA + base64
//   - HTTP：node:https 直接打 openapi.alipay.com（或 sandbox dev 网关）
//
// 防御性设计：
//   - ALIPAY_ENABLED!=true 全部端点 503，避免误调真生产
//   - 同一 trade_no 落 orders.providerTransactionId，重放回调拒绝重复 mint
//   - 同一 orderId 重复回调幂等（status===paid 直接返 success）
//   - 缺密钥时不在启动时崩，而在首个真实请求里 500 提示
//
// .env 字段（NG 在 .env 模板里待填）：
//   ALIPAY_ENABLED             true/false 总开关
//   ALIPAY_APP_ID              沙箱 9021000164617578 / 生产真 appId
//   ALIPAY_PID                 商家账号 PID（2088xxx）
//   ALIPAY_APP_PRIVATE_KEY     应用私钥 PEM（可带 \n / 单行 base64 / 完整 PEM 三种格式）
//   ALIPAY_PUBLIC_KEY          支付宝公钥 PEM（同上三格式兼容）
//   ALIPAY_GATEWAY             https://openapi-sandbox.dl.alipaydev.com/gateway.do (沙箱)
//                              https://openapi.alipay.com/gateway.do                (生产)
//   ALIPAY_NOTIFY_URL          HTTPS 异步通知回调（公网可达）
//   ALIPAY_RETURN_URL          同步跳回前端的 URL（可选，默认 /membership）
//
// 端点（PM 在 server/index.mjs 注册）：
//   POST /api/payment/alipay/create-order  body { orderId, scene: 'pc'|'mobile' }
//        → { ok:true, payUrl, orderId }  前端 document.location = payUrl 即跳收银台
//   POST /api/payment/alipay/query-order   body { orderId }
//        → { ok:true, tradeStatus, tradeNo }
//   POST /api/payment/callback/alipay      支付宝异步通知（无 csrf / 无 auth）
//        → 'success' 文本（支付宝固定要求）
//   GET  /api/payment/alipay/_health       env 配置完备性自检
//
// 本文件**独占**支付宝真接入；微信由韩明独占 payment-wechat.mjs；
// apple-iap 在 payment-callbacks.mjs 已真接。

import crypto from 'node:crypto';
import https from 'node:https';
import querystring from 'node:querystring';

// ============================================================================
// 配置 / 工具
// ============================================================================
const PROVIDER_ORDER_ID_MAX_LENGTH = 128;

function alipayEnabled() {
  return String(process.env.ALIPAY_ENABLED || '').toLowerCase() === 'true';
}

function alipayConfig() {
  return {
    appId: process.env.ALIPAY_APP_ID || '',
    pid: process.env.ALIPAY_PID || '',
    appPrivateKey: process.env.ALIPAY_APP_PRIVATE_KEY || '',
    alipayPublicKey: process.env.ALIPAY_PUBLIC_KEY || '',
    gateway: process.env.ALIPAY_GATEWAY || 'https://openapi.alipay.com/gateway.do',
    notifyUrl: process.env.ALIPAY_NOTIFY_URL || '',
    returnUrl: process.env.ALIPAY_RETURN_URL || '/membership',
  };
}

// v1.4.33 林墨：PEM 格式归一化
// NG 在 .env 中填私钥/公钥时常见 3 种格式：
//   1. 完整 PEM（含 BEGIN/END 头尾 + 换行）
//   2. 单行 \n 转义（如 "-----BEGIN...\\n...-----END..."）
//   3. 纯 base64 无头尾（沙箱后台下载的 .txt 直接复制粘贴）
// 都归一化为标准 PEM，避免 NG 配置失误导致签名失败。
function normalizePem(key, type) {
  let k = String(key || '').replace(/\\n/g, '\n').trim();
  if (!k) return '';
  if (!k.includes('-----BEGIN')) {
    // 纯 base64 → 加头尾 + 64 字符一行
    const head = type === 'PRIVATE'
      ? '-----BEGIN RSA PRIVATE KEY-----'
      : '-----BEGIN PUBLIC KEY-----';
    const tail = type === 'PRIVATE'
      ? '-----END RSA PRIVATE KEY-----'
      : '-----END PUBLIC KEY-----';
    // 清洗白空白后按 64 切行
    const compact = k.replace(/\s+/g, '');
    k = head + '\n' + (compact.match(/.{1,64}/g) || []).join('\n') + '\n' + tail;
  }
  return k;
}

// v1.4.33 林墨：构 biz_content + 公共参数
// 支付宝时区文档要求北京时间 YYYY-MM-DD HH:mm:ss
function buildBizParams(method, bizContent) {
  const cfg = alipayConfig();
  const now = new Date();
  const beijing = new Date(now.getTime() + 8 * 3600 * 1000);
  const ts = beijing.toISOString().slice(0, 19).replace('T', ' ');
  return {
    app_id: cfg.appId,
    method,
    format: 'JSON',
    charset: 'utf-8',
    sign_type: 'RSA2',
    timestamp: ts,
    version: '1.0',
    notify_url: cfg.notifyUrl,
    biz_content: JSON.stringify(bizContent),
  };
}

// v1.4.33 林墨：排序 + 拼 raw（k=v&k=v）+ RSA-SHA256 签名 + base64
// 注意：用于「拼 raw 签名」时 value 不做 url-encode；
// 用于「最后拼 URL」时 querystring.stringify 自动 encode。
function sortAndSign(params) {
  const cfg = alipayConfig();
  if (!cfg.appPrivateKey) throw new Error('ALIPAY_APP_PRIVATE_KEY 未配置');
  const sorted = Object.keys(params)
    .filter(k => params[k] != null && params[k] !== '')
    .sort();
  const raw = sorted.map(k => `${k}=${params[k]}`).join('&');
  const privateKey = normalizePem(cfg.appPrivateKey, 'PRIVATE');
  const sign = crypto.createSign('RSA-SHA256').update(raw, 'utf8').sign(privateKey, 'base64');
  return { ...params, sign };
}

// v1.4.33 林墨：PC 网页/手机网页支付 URL 构造
// 返回完整 GET URL，前端 location.href = payUrl 即跳支付宝收银台
function buildPayUrl(scene, order) {
  const cfg = alipayConfig();
  const method = scene === 'mobile' ? 'alipay.trade.wap.pay' : 'alipay.trade.page.pay';
  const productCode = scene === 'mobile' ? 'QUICK_WAP_WAY' : 'FAST_INSTANT_TRADE_PAY';
  const subject = `Qwish ${order.meta?.planName || order.productType || '会员/装备'}`;
  const bizContent = {
    out_trade_no: String(order.id),
    total_amount: Number(order.amount).toFixed(2),
    subject: subject.slice(0, 256), // 支付宝限制
    product_code: productCode,
  };
  const params = buildBizParams(method, bizContent);
  if (cfg.returnUrl) params.return_url = cfg.returnUrl;
  const signed = sortAndSign(params);
  const qs = querystring.stringify(signed);
  return `${cfg.gateway}?${qs}`;
}

// v1.4.33 林墨：server-to-server 调用（query / refund / close）
// POST application/x-www-form-urlencoded；body 是签名后参数 url-encoded
function alipayCall(method, bizContent) {
  return new Promise((resolve, reject) => {
    const cfg = alipayConfig();
    if (!cfg.gateway) return reject(new Error('ALIPAY_GATEWAY 未配置'));
    let signed;
    try {
      signed = sortAndSign(buildBizParams(method, bizContent));
    } catch (err) { return reject(err); }
    const data = querystring.stringify(signed);
    const u = new URL(cfg.gateway);
    const req = https.request({
      host: u.host,
      path: u.pathname + (u.search || ''),
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8',
        'Content-Length': Buffer.byteLength(data),
        'User-Agent': 'pet-paradise-qwish/v1.4.33 (+alipay-openapi)',
      },
      timeout: 15000,
    }, (res) => {
      let chunks = '';
      res.on('data', c => chunks += c);
      res.on('end', () => {
        try { resolve(JSON.parse(chunks)); }
        catch (e) { resolve({ raw: chunks, _parseError: e.message }); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('alipay request timeout')));
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

// v1.4.33 林墨：异步通知验签
// 支付宝官方算法：取出 sign / sign_type，其余字段按字典序排序后 k=v&k=v
// 用支付宝公钥 RSA-SHA256 verify base64(sign)
function verifyNotify(formBody) {
  const cfg = alipayConfig();
  if (!cfg.alipayPublicKey) return false;
  const { sign, sign_type, ...rest } = formBody || {};
  if (!sign) return false;
  const sorted = Object.keys(rest)
    .filter(k => rest[k] != null && rest[k] !== '')
    .sort();
  const raw = sorted.map(k => `${k}=${rest[k]}`).join('&');
  try {
    const publicKey = normalizePem(cfg.alipayPublicKey, 'PUBLIC');
    return crypto.createVerify('RSA-SHA256').update(raw, 'utf8').verify(publicKey, sign, 'base64');
  } catch (err) {
    console.error('[alipay verifyNotify]', err.message);
    return false;
  }
}

// v1.4.33 林墨：fulfill 与微信路由对齐
// 会员加期 + 星辉商城 set mint（通过 globalThis 注入避免循环依赖）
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

function fulfillOrderInline(db, orderId, tradeNo) {
  if (!Array.isArray(db.orders)) db.orders = [];
  const normalizedTradeNo = normalizeProviderOrderId(tradeNo);
  if (normalizedTradeNo === null) {
    return { ok: false, reason: 'provider-order-id-too-long' };
  }
  const o = db.orders.find(x => String(x.id) === String(orderId));
  if (!o) return { ok: false, reason: 'order-not-found' };
  if (o.status === 'paid') return { ok: true, status: 'already-paid', orderId: o.id };
  if (o.status === 'refunded') return { ok: false, reason: 'order-refunded' };
  const reused = findProviderOrderReuse(db, normalizedTradeNo, orderId);
  if (reused) {
    return { ok: false, reason: 'provider-order-id-reused', existingOrderId: reused.id };
  }

  o.status = 'paid';
  o.paidAt = new Date().toISOString();
  if (normalizedTradeNo) {
    o.providerTransactionId = normalizedTradeNo;
    o.providerOrderId = normalizedTradeNo;
  }
  o.paymentProvider = 'alipay';

  // 会员加期（与 wechat fulfill 同算法）
  if (o.productType === 'membership') {
    const u = (db.users || []).find(x => String(x.id) === String(o.userId));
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
          orderId: o.id, provider: 'alipay',
        });
        if (m.history.length > 50) m.history = m.history.slice(-50);
        u.profile.membership = m;
        u.membership = m;
      }
    }
  }

  // 星辉商城 set 套装 mint
  if (o.productType === 'rename-card' && typeof globalThis._renameCardMint === 'function') {
    try { globalThis._renameCardMint(db, o); }
    catch (e) { console.error('[payment-alipay] rename-card mint failed:', e?.message || e); }
  }
  if (o.productType === 'set' && typeof globalThis._starShopMintSet === 'function') {
    try { globalThis._starShopMintSet(db, o); }
    catch (e) { console.error('[alipay] mintSet failed:', e?.message); }
  }
  // v1.8 NG（金币充值）：coin-topup → 把 qty 金币加到 user.coins 标量
  if (o.productType === 'coin-topup' && typeof globalThis._coinTopupMint === 'function') {
    try { globalThis._coinTopupMint(db, o); }
    catch (e) { console.error('[payment-alipay] coin-topup mint failed:', e?.message || e); }
  }

  db.audit = Array.isArray(db.audit) ? db.audit : [];
  db.audit.push({
    at: o.paidAt,
    type: 'payment.alipay.paid',
    orderId: o.id,
    userId: o.userId,
    amount: o.amount,
    providerTransactionId: normalizedTradeNo || null,
    productType: o.productType,
  });

  return { ok: true, status: 'paid', orderId: o.id };
}

// ============================================================================
// 主注册函数
// ============================================================================
export function registerAlipayRoutes(app, deps = {}) {
  const { loadDb, mutateDb, requireAuth } = deps;
  if (!loadDb || !mutateDb || !requireAuth) {
    throw new Error('[payment-alipay] registerAlipayRoutes 需要 { loadDb, mutateDb, requireAuth }');
  }

  // ---------- 1. 创建支付订单 ----------
  app.post('/api/payment/alipay/create-order', requireAuth, async (req, res, next) => {
    if (!alipayEnabled()) {
      return res.status(503).json({ error: 'ALIPAY_ENABLED=false，请联系管理员在 .env 启用' });
    }
    try {
      const { orderId, scene } = req.body || {};
      if (!orderId) return res.status(400).json({ error: 'orderId 必填' });
      const sceneNormalized = String(scene || 'pc').toLowerCase() === 'mobile' ? 'mobile' : 'pc';

      const db = await loadDb();
      const order = (db.orders || []).find(o => String(o.id) === String(orderId));
      if (!order) return res.status(404).json({ error: '订单不存在' });
      if (String(order.userId) !== String(req.session?.userId)) {
        return res.status(403).json({ error: '订单非本人' });
      }
      if (order.status !== 'pending') {
        return res.status(400).json({ error: `订单状态 ${order.status}，无法继续支付` });
      }

      const cfg = alipayConfig();
      if (!cfg.appId || !cfg.appPrivateKey || !cfg.notifyUrl) {
        return res.status(500).json({
          error: 'ALIPAY_APP_ID / ALIPAY_APP_PRIVATE_KEY / ALIPAY_NOTIFY_URL 未配置',
        });
      }

      let payUrl;
      try {
        payUrl = buildPayUrl(sceneNormalized, order);
      } catch (err) {
        console.error('[alipay create-order buildPayUrl]', err);
        return res.status(500).json({ error: '支付链接生成失败', detail: err.message });
      }

      await mutateDb(async (d) => {
        const o = (d.orders || []).find(x => String(x.id) === String(orderId));
        if (o) {
          o.paymentProvider = 'alipay';
          o.payAttemptedAt = new Date().toISOString();
          o.scene = sceneNormalized;
        }
      });

      res.json({ ok: true, orderId: String(order.id), scene: sceneNormalized, payUrl });
    } catch (err) { next(err); }
  });

  // ---------- 2. 查支付状态（前端轮询 / 兜底）----------
  app.post('/api/payment/alipay/query-order', requireAuth, async (req, res, next) => {
    if (!alipayEnabled()) return res.status(503).json({ error: 'ALIPAY_ENABLED=false' });
    try {
      const { orderId } = req.body || {};
      if (!orderId) return res.status(400).json({ error: 'orderId 必填' });

      const db = await loadDb();
      const order = (db.orders || []).find(o => String(o.id) === String(orderId));
      if (!order) return res.status(404).json({ error: '订单不存在' });
      if (String(order.userId) !== String(req.session?.userId)) {
        return res.status(403).json({ error: '订单非本人' });
      }

      // 已 paid（callback 已落库）直接短路
      if (order.status === 'paid') {
        return res.json({
          ok: true,
          tradeStatus: 'TRADE_SUCCESS',
          tradeNo: order.providerTransactionId || null,
          shortCircuit: true,
        });
      }

      let data;
      try {
        data = await alipayCall('alipay.trade.query', { out_trade_no: String(orderId) });
      } catch (err) {
        console.error('[alipay query-order]', err);
        return res.status(502).json({ error: '支付宝查询失败', detail: err.message });
      }
      const resp = data?.alipay_trade_query_response || {};
      const tradeStatus = resp.trade_status || null;
      const tradeNo = resp.trade_no || null;

      // 兜底：若支付宝侧已 SUCCESS 但本地仍 pending（callback 丢失），主动 fulfill
      if ((tradeStatus === 'TRADE_SUCCESS' || tradeStatus === 'TRADE_FINISHED') &&
          order.status === 'pending') {
        await mutateDb(async (d) => fulfillOrderInline(d, order.id, tradeNo));
        // v1.5.0 林墨：query-order 兜底路径也触发分佣
        try {
          const mod = await import('./commission-engine.mjs');
          await mutateDb(async (d) => {
            const o = (d.orders || []).find(x => String(x.id) === String(order.id));
            if (o) mod.settleCommissionForOrder(d, o);
          });
        } catch (e) {
          console.warn('[commission-engine] settle (alipay query fallback) failed:', e.message);
        }
      }

      res.json({
        ok: true,
        tradeStatus,
        tradeNo,
        msg: resp.msg || null,
        subCode: resp.sub_code || null,
      });
    } catch (err) { next(err); }
  });

  // ---------- 3. 回调（支付宝异步通知） ----------
  // 支付宝以 application/x-www-form-urlencoded POST，body 已由 express.urlencoded 解析
  // 必须返回纯文本 'success' / 'fail'（不能 JSON），否则支付宝会无限重试
  app.post('/api/payment/callback/alipay', async (req, res) => {
    if (!alipayEnabled()) {
      // 注意：disabled 也回 'success' 避免支付宝重试洪水；运维需在 admin 看到 503/audit
      res.type('text/plain');
      return res.status(200).send('fail');
    }
    try {
      const formBody = req.body || {};
      const ok = verifyNotify(formBody);
      if (!ok) {
        console.error('[alipay callback] verify failed', { outTradeNo: formBody.out_trade_no });
        res.type('text/plain');
        return res.status(401).send('fail');
      }

      const outTradeNo = formBody.out_trade_no;
      const tradeStatus = formBody.trade_status;
      const tradeNo = formBody.trade_no;
      if (!outTradeNo) {
        res.type('text/plain');
        return res.status(400).send('fail');
      }

      // 仅 SUCCESS/FINISHED 触发 fulfill；其他状态记 audit 仍返 success（避免重试洪水）
      if (tradeStatus !== 'TRADE_SUCCESS' && tradeStatus !== 'TRADE_FINISHED') {
        await mutateDb(async (d) => {
          d.audit = Array.isArray(d.audit) ? d.audit : [];
          d.audit.push({
            at: new Date().toISOString(),
            type: 'payment.alipay.callback.non-success',
            orderId: outTradeNo, tradeStatus, tradeNo,
          });
        });
        res.type('text/plain');
        return res.send('success');
      }

      // 重放防御：tradeNo 已绑定到其它 orderId 拒绝
      const result = await mutateDb(async (d) => {
        if (!Array.isArray(d.orders)) d.orders = [];
        const replayed = d.orders.find(o =>
          o.providerTransactionId === tradeNo &&
          String(o.id) !== String(outTradeNo)
        );
        if (replayed) {
          d.audit = Array.isArray(d.audit) ? d.audit : [];
          d.audit.push({
            at: new Date().toISOString(),
            type: 'payment.alipay.callback.replay-blocked',
            tradeNo, attemptedOrderId: outTradeNo, originalOrderId: replayed.id,
          });
          return { replay: true };
        }
        return fulfillOrderInline(d, outTradeNo, tradeNo);
      });

      res.type('text/plain');
      if (result.replay) return res.send('success'); // 已记 audit，避免重试
      if (result.reason === 'provider-order-id-reused') {
        await mutateDb(async (d) => {
          d.audit = Array.isArray(d.audit) ? d.audit : [];
          d.audit.push({
            at: new Date().toISOString(),
            type: 'payment.alipay.callback.replay-blocked',
            tradeNo, attemptedOrderId: outTradeNo, originalOrderId: result.existingOrderId,
          });
        });
        return res.send('success');
      }
      if (!result.ok) {
        console.error('[alipay callback fulfill]', result.reason);
        return res.send('fail');
      }

      // v1.5.0 林墨：触发双层分佣（NG 代理系统）— 非致命路径，吞错不阻断 success
      try {
        const mod = await import('./commission-engine.mjs');
        await mutateDb(async (d) => {
          const o = (d.orders || []).find(x => String(x.id) === String(outTradeNo));
          if (o) mod.settleCommissionForOrder(d, o);
        });
      } catch (e) {
        console.warn('[commission-engine] settle failed (non-fatal):', e.message);
      }

      res.send('success');
    } catch (err) {
      console.error('[alipay callback]', err);
      res.type('text/plain');
      res.status(500).send('fail');
    }
  });

  // ---------- 4. health 自检 ----------
  app.get('/api/payment/alipay/_health', (req, res) => {
    const cfg = alipayConfig();
    res.json({
      ok: true,
      module: 'payment-alipay',
      version: 'v1.4.33',
      enabled: alipayEnabled(),
      configured: {
        appId: cfg.appId ? (cfg.appId.slice(0, 4) + '...' + cfg.appId.slice(-4)) : null,
        pid: cfg.pid ? (cfg.pid.slice(0, 4) + '...' + cfg.pid.slice(-4)) : null,
        gateway: cfg.gateway,
        hasPrivateKey: !!cfg.appPrivateKey,
        hasPublicKey: !!cfg.alipayPublicKey,
        hasNotifyUrl: !!cfg.notifyUrl,
        hasReturnUrl: !!cfg.returnUrl,
        sandboxMode: /sandbox/i.test(cfg.gateway),
      },
      endpoints: [
        'POST /api/payment/alipay/create-order',
        'POST /api/payment/alipay/query-order',
        'POST /api/payment/callback/alipay',
      ],
      // v1.4.35 PM：pendingNote 改为动态判断，已配齐就给 ready 提示
      pendingNote: (cfg.appPrivateKey && cfg.alipayPublicKey && cfg.appId)
        ? '✅ 沙箱配置就绪，可在前端 /membership 选支付宝真测试'
        : '⏳ 待配：' + [
            !cfg.appId ? 'ALIPAY_APP_ID' : null,
            !cfg.appPrivateKey ? 'ALIPAY_APP_PRIVATE_KEY' : null,
            !cfg.alipayPublicKey ? 'ALIPAY_PUBLIC_KEY' : null,
          ].filter(Boolean).join(' / '),
    });
  });
}

export default registerAlipayRoutes;
export const __internal = {
  normalizePem,
  buildBizParams,
  sortAndSign,
  buildPayUrl,
  verifyNotify,
  fulfillOrderInline,
  findProviderOrderReuse,
  normalizeProviderOrderId,
};
