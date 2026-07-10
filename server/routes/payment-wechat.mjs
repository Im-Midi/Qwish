// server/routes/payment-wechat.mjs
// v1.4.32 韩明（NG 真支付对接）：微信支付 API v3 真接入
//
// 范围：
//   - Native 扫码（PC，返 code_url 让前端二维码渲染）
//   - H5（手机 Safari，返 mweb_url 整页跳转）
//   - 主动查单（前端创单后轮询）
//   - 异步通知回调（验签 + AEAD AES-256-GCM 解密 + mark-paid + 发权益）
//
// 不引入第三方 SDK（HANDOFF v1 不新增 npm 约束）：
//   - signed by node:crypto + RSA-SHA256 商户私钥
//   - 走 node:https 直接打 api.mch.weixin.qq.com
//   - 回调资源用 AEAD AES-256-GCM (apiV3Key) 解密
//
// 防御性设计：
//   - WECHAT_PAY_ENABLED!=true 全部端点 503，避免误调真生产
//   - 同一 transaction_id 重放只允许同一 orderId 落 paid
//   - 同一 orderId 重复回调幂等（status===paid 直接 SUCCESS）
//   - 验签字段缺失立即 401，缺商户证书时启动直接抛
//
// .env 字段（NG 在 v1.4.32 模板里已对齐）：
//   WECHAT_PAY_ENABLED           true/false 总开关
//   WECHAT_PAY_MCHID             商户号（10 位数字）
//   WECHAT_PAY_APP_ID            公众号/小程序/APP appid
//   WECHAT_PAY_API_V3_KEY        32 位 APIv3 密钥（AEAD 解密用）
//   WECHAT_PAY_CERT_SERIAL_NO    商户证书序列号（40 位 hex）
//   WECHAT_PAY_PRIVATE_KEY_PATH  商户私钥 PEM 路径（绝对路径或相对 cwd）
//   WECHAT_PAY_NOTIFY_URL        回调 URL（必须 HTTPS 公网可达）
//
// 端点（PM 在 server/index.mjs 注册）：
//   POST /api/payment/wechat/create-order   body { orderId, scene: 'native'|'h5' }
//        → { ok:true, code_url } 或 { ok:true, mweb_url }
//   POST /api/payment/wechat/query-order    body { orderId }
//        → { ok:true, tradeState, transactionId }
//   POST /api/payment/callback/wechat       微信异步通知（无 csrf / 无 auth）
//        → { code: 'SUCCESS', message: 'OK' } 或 401/400
//
// 注意：本路由的 callback 与 payment-callbacks.mjs 的 wechat callback 路径相同，
// PM 集成时**只注册本文件**，关掉旧 stub（或先后顺序 last-win）。
// 本文件**独占**微信真接入；alipay 由林墨独占；apple-iap 在 payment-callbacks.mjs 已真接。

import crypto from 'node:crypto';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';

const WX_API_HOST = 'api.mch.weixin.qq.com';
const NATIVE_PATH = '/v3/pay/transactions/native';
const H5_PATH = '/v3/pay/transactions/h5';
const PROVIDER_ORDER_ID_MAX_LENGTH = 128;

function buildQueryPath(outTradeNo, mchid) {
  return `/v3/pay/transactions/out-trade-no/${encodeURIComponent(outTradeNo)}?mchid=${encodeURIComponent(mchid)}`;
}

function wxEnabled() {
  return String(process.env.WECHAT_PAY_ENABLED || '').toLowerCase() === 'true';
}

function wxConfig() {
  return {
    mchid: process.env.WECHAT_PAY_MCHID || '',
    appId: process.env.WECHAT_PAY_APP_ID || '',
    apiV3Key: process.env.WECHAT_PAY_API_V3_KEY || '',
    serialNo: process.env.WECHAT_PAY_CERT_SERIAL_NO || '',
    privateKeyPath: process.env.WECHAT_PAY_PRIVATE_KEY_PATH || '',
    notifyUrl: process.env.WECHAT_PAY_NOTIFY_URL || '',
  };
}

let _cachedPrivateKey = null;
function loadPrivateKey() {
  if (_cachedPrivateKey) return _cachedPrivateKey;
  const cfg = wxConfig();
  if (!cfg.privateKeyPath) throw new Error('WECHAT_PAY_PRIVATE_KEY_PATH 未配置');
  const abs = path.isAbsolute(cfg.privateKeyPath)
    ? cfg.privateKeyPath
    : path.resolve(process.cwd(), cfg.privateKeyPath);
  if (!fs.existsSync(abs)) throw new Error(`WECHAT_PAY_PRIVATE_KEY_PATH 文件不存在: ${abs}`);
  _cachedPrivateKey = fs.readFileSync(abs, 'utf8');
  return _cachedPrivateKey;
}

// v1.4.32 韩明：微信 v3 签名（POST/GET 都是 method+url+timestamp+nonce+body）
//   message = method\nurl\ntimestamp\nnonce\nbody\n
//   sign = base64( RSA-SHA256(message, 商户私钥) )
//   Authorization 头：WECHATPAY2-SHA256-RSA2048 mchid=... nonce_str=... timestamp=... serial_no=... signature=...
function buildAuthHeader(method, urlPath, body) {
  const cfg = wxConfig();
  if (!cfg.mchid || !cfg.serialNo) throw new Error('WECHAT_PAY_MCHID / WECHAT_PAY_CERT_SERIAL_NO 未配置');
  const timestamp = Math.floor(Date.now() / 1000);
  const nonce = crypto.randomBytes(16).toString('hex');
  const message = `${method}\n${urlPath}\n${timestamp}\n${nonce}\n${body}\n`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(message);
  const signature = signer.sign(loadPrivateKey(), 'base64');
  return `WECHATPAY2-SHA256-RSA2048 ` +
    `mchid="${cfg.mchid}",` +
    `nonce_str="${nonce}",` +
    `timestamp="${timestamp}",` +
    `serial_no="${cfg.serialNo}",` +
    `signature="${signature}"`;
}

function wxRequest(method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : '';
    const auth = buildAuthHeader(method, urlPath, data);
    const req = https.request({
      host: WX_API_HOST,
      path: urlPath,
      method,
      headers: {
        'Authorization': auth,
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'User-Agent': 'pet-paradise-qwish/v1.4.32 (+wechatpay-v3)',
        ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}),
      },
      timeout: 15000,
    }, (res) => {
      let chunks = '';
      res.on('data', (c) => { chunks += c; });
      res.on('end', () => {
        let parsed = chunks;
        try { parsed = chunks ? JSON.parse(chunks) : {}; } catch (_) { /* keep raw */ }
        resolve({ status: res.statusCode || 0, body: parsed });
      });
    });
    req.on('timeout', () => { req.destroy(new Error('wechat-pay request timeout')); });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

// v1.5.2 韩明（Sprint B-2 P0）：微信平台证书真 verify（去 TRUST_PENDING_PLATFORM_CERT）
//
// 流程：
//   1. GET /v3/certificates 拉所有当前有效平台证书（用商户私钥签 Authorization 头同 buildAuthHeader）
//   2. 用 apiV3Key + nonce + associated_data + ciphertext+authTag AEAD AES-256-GCM 解密 encrypt_certificate
//   3. 模块级 cache：serial → { publicKey, effectiveTime, expireTime }
//      - 首次同步拉取
//      - 后续懒触发；若 cache 任一证书剩余有效期 < 1h 则刷新（实际有效期 12 月，但保险刷新窗口）
//      - 单飞 _certFetchPromise 防并发重复请求
//   4. verifyCallback：取 wechatpay-serial 命中 cache → crypto.createVerify('RSA-SHA256') 真校验
//      - 5min 时间窗防回放
//      - serial miss 强制刷新一次再 retry（应对刚轮换的新证书）
const _platformCertCache = new Map(); // serial → { publicKey, effectiveTime, expireTime }
let _certFetchPromise = null;

async function fetchPlatformCertificates() {
  const cfg = wxConfig();
  if (!cfg.apiV3Key || cfg.apiV3Key.length !== 32) {
    throw new Error('WECHAT_PAY_API_V3_KEY 必须为 32 字符（平台证书解密需要）');
  }
  const { status, body: resp } = await wxRequest('GET', '/v3/certificates', null);
  if (status !== 200) {
    throw new Error(`fetch platform cert failed: ${status} ${JSON.stringify(resp)}`);
  }
  const data = (resp && Array.isArray(resp.data)) ? resp.data : [];
  let okCount = 0;
  for (const cert of data) {
    try {
      const ec = cert.encrypt_certificate || {};
      const pem = aesGcmDecrypt(ec.ciphertext, ec.nonce, ec.associated_data, cfg.apiV3Key);
      _platformCertCache.set(cert.serial_no, {
        publicKey: extractPublicKeyFromCert(pem),
        effectiveTime: cert.effective_time,
        expireTime: cert.expire_time,
      });
      okCount += 1;
    } catch (e) {
      console.warn('[wechat platform cert] decrypt failed for serial', cert.serial_no, e.message);
    }
  }
  console.log(`[wechat] platform certs cached: ${okCount}/${data.length} total=${_platformCertCache.size}`);
}

function aesGcmDecrypt(ciphertextB64, nonce, associatedData, key) {
  const buf = Buffer.from(ciphertextB64, 'base64');
  if (buf.length < 17) throw new Error('ciphertext too short');
  const authTag = buf.slice(buf.length - 16);
  const ciphertext = buf.slice(0, buf.length - 16);
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    Buffer.from(key, 'utf8'),
    Buffer.from(nonce, 'utf8'),
  );
  decipher.setAuthTag(authTag);
  if (associatedData) decipher.setAAD(Buffer.from(associatedData, 'utf8'));
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

function extractPublicKeyFromCert(pemCert) {
  // 用 crypto.X509Certificate (Node 16+) 解析 cert 提公钥
  const x509 = new crypto.X509Certificate(pemCert);
  return x509.publicKey.export({ type: 'spki', format: 'pem' });
}

async function ensurePlatformCerts() {
  if (_platformCertCache.size > 0) {
    // 任一证书剩余有效期 > 1h 视为新鲜
    const any = _platformCertCache.values().next().value;
    if (any && any.expireTime &&
        new Date(any.expireTime).getTime() > Date.now() + 60 * 60 * 1000) {
      return;
    }
  }
  if (_certFetchPromise) return _certFetchPromise;
  _certFetchPromise = fetchPlatformCertificates()
    .finally(() => { _certFetchPromise = null; });
  return _certFetchPromise;
}

async function verifyCallback(headers, rawBody) {
  const ts = headers['wechatpay-timestamp'];
  const nonce = headers['wechatpay-nonce'];
  const signature = headers['wechatpay-signature'];
  const serial = headers['wechatpay-serial'];
  if (!ts || !nonce || !signature || !serial) {
    return { ok: false, reason: 'missing signature headers' };
  }
  const tsNum = Number(ts);
  if (!Number.isFinite(tsNum)) return { ok: false, reason: 'bad timestamp' };
  if (Math.abs(Date.now() / 1000 - tsNum) > 300) {
    return { ok: false, reason: 'timestamp drift > 5min (replay protection)' };
  }

  try {
    await ensurePlatformCerts();
  } catch (e) {
    return { ok: false, reason: `fetch platform cert failed: ${e.message}` };
  }

  let cert = _platformCertCache.get(serial);
  if (!cert) {
    // serial miss → 可能新证书未缓存，强制刷新一次
    _platformCertCache.clear();
    try {
      await ensurePlatformCerts();
    } catch (e) {
      return { ok: false, reason: `force refresh platform cert failed: ${e.message}` };
    }
    cert = _platformCertCache.get(serial);
    if (!cert) return { ok: false, reason: `platform cert not found for serial ${serial}` };
  }

  const message = `${ts}\n${nonce}\n${rawBody}\n`;
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(message);
  const verified = verifier.verify(cert.publicKey, signature, 'base64');
  if (!verified) return { ok: false, reason: 'signature verify failed' };
  return { ok: true, mode: 'platform-cert-verified', serial };
}

// v1.4.32 韩明：AEAD AES-256-GCM 解密 resource.ciphertext
// 微信 v3 回调资源加密：
//   key = apiV3Key (32 bytes utf8)
//   nonce = resource.nonce (12 bytes utf8)
//   aad = resource.associated_data (utf8)
//   ciphertext = base64(actualCipher || authTag(16))
function decryptResource(resource) {
  if (!resource || !resource.ciphertext) return null;
  const cfg = wxConfig();
  if (!cfg.apiV3Key || cfg.apiV3Key.length !== 32) {
    throw new Error('WECHAT_PAY_API_V3_KEY 必须为 32 字符');
  }
  const buf = Buffer.from(resource.ciphertext, 'base64');
  if (buf.length < 17) throw new Error('ciphertext too short');
  const authTag = buf.slice(buf.length - 16);
  const ciphertext = buf.slice(0, buf.length - 16);
  const decipher = crypto.createDecipheriv('aes-256-gcm', Buffer.from(cfg.apiV3Key, 'utf8'), Buffer.from(resource.nonce, 'utf8'));
  decipher.setAuthTag(authTag);
  if (resource.associated_data) decipher.setAAD(Buffer.from(resource.associated_data, 'utf8'));
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return JSON.parse(plain.toString('utf8'));
}

// v1.4.32 韩明：发权益（与 payment-callbacks.mjs 的 fulfillOrderInline 等价
// —— 但本文件独立维护，避免微信路由强依赖 callbacks 模块顺序）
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

function fulfillOrderInline(db, orderId, providerOrderId) {
  if (!Array.isArray(db.orders)) db.orders = [];
  const normalizedProviderOrderId = normalizeProviderOrderId(providerOrderId);
  if (normalizedProviderOrderId === null) {
    return { ok: false, reason: 'provider-order-id-too-long' };
  }
  const o = db.orders.find(x => String(x.id) === String(orderId));
  if (!o) return { ok: false, reason: 'order-not-found' };
  if (o.status === 'paid') return { ok: true, status: 'already-paid', orderId: o.id };
  if (o.status === 'refunded') return { ok: false, reason: 'order-refunded' };
  const reused = findProviderOrderReuse(db, normalizedProviderOrderId, orderId);
  if (reused) {
    return { ok: false, reason: 'provider-order-id-reused', existingOrderId: reused.id };
  }

  o.status = 'paid';
  o.paidAt = new Date().toISOString();
  if (normalizedProviderOrderId) {
    o.providerTransactionId = normalizedProviderOrderId;
    o.providerOrderId = normalizedProviderOrderId;
  }
  o.paymentProvider = 'wechat';

  // 会员加期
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
          orderId: o.id, provider: 'wechat',
        });
        if (m.history.length > 50) m.history = m.history.slice(-50);
        u.profile.membership = m;
        u.membership = m;
      }
    }
  }

  // 星辉商城 set 套装 mint —— 走 globalThis 注入（避免循环依赖）
  if (o.productType === 'rename-card' && typeof globalThis._renameCardMint === 'function') {
    try { globalThis._renameCardMint(db, o); }
    catch (e) { console.error('[payment-wechat] rename-card mint failed:', e?.message || e); }
  }
  if (o.productType === 'set' && typeof globalThis._starShopMintSet === 'function') {
    try { globalThis._starShopMintSet(db, o); }
    catch (e) { console.error('[wechat-pay] mintSet failed:', e?.message); }
  }
  // v1.8 NG（金币充值）：coin-topup → 把 qty 金币加到 user.coins 标量
  if (o.productType === 'coin-topup' && typeof globalThis._coinTopupMint === 'function') {
    try { globalThis._coinTopupMint(db, o); }
    catch (e) { console.error('[payment-wechat] coin-topup mint failed:', e?.message || e); }
  }

  db.audit = Array.isArray(db.audit) ? db.audit : [];
  db.audit.push({
    at: o.paidAt,
    type: 'payment.wechat.paid',
    orderId: o.id,
    userId: o.userId,
    amount: o.amount,
    providerTransactionId: normalizedProviderOrderId || null,
    productType: o.productType,
  });

  return { ok: true, status: 'paid', orderId: o.id };
}

// ============================================================================
// 主注册函数
// ============================================================================
export function registerWechatPayRoutes(app, deps = {}) {
  const { loadDb, mutateDb, requireAuth } = deps;
  if (!loadDb || !mutateDb || !requireAuth) {
    throw new Error('[payment-wechat] registerWechatPayRoutes 需要 { loadDb, mutateDb, requireAuth }');
  }

  // ---------- 1. 创建支付订单 ----------
  app.post('/api/payment/wechat/create-order', requireAuth, async (req, res, next) => {
    if (!wxEnabled()) {
      return res.status(503).json({ error: 'WECHAT_PAY_ENABLED=false，请联系管理员在 .env 启用' });
    }
    try {
      const { orderId, scene } = req.body || {};
      if (!orderId) return res.status(400).json({ error: 'orderId 必填' });
      const sceneNormalized = String(scene || 'native').toLowerCase();
      if (!['native', 'h5'].includes(sceneNormalized)) {
        return res.status(400).json({ error: 'scene 必须为 native 或 h5' });
      }

      const db = await loadDb();
      const order = (db.orders || []).find(o => String(o.id) === String(orderId));
      if (!order) return res.status(404).json({ error: '订单不存在' });
      if (String(order.userId) !== String(req.session?.userId)) {
        return res.status(403).json({ error: '订单非本人' });
      }
      if (order.status !== 'pending') {
        return res.status(400).json({ error: `订单状态 ${order.status}，无法继续支付` });
      }

      const cfg = wxConfig();
      if (!cfg.appId || !cfg.notifyUrl) {
        return res.status(500).json({ error: 'WECHAT_PAY_APP_ID / WECHAT_PAY_NOTIFY_URL 未配置' });
      }

      const urlPath = sceneNormalized === 'h5' ? H5_PATH : NATIVE_PATH;
      const reqBody = {
        appid: cfg.appId,
        mchid: cfg.mchid,
        description: `Qwish ${order.meta?.planName || order.productType || '会员/装备'}`,
        out_trade_no: String(order.id),
        notify_url: cfg.notifyUrl,
        amount: {
          total: Math.round(Number(order.amount) * 100), // 分
          currency: 'CNY',
        },
        ...(sceneNormalized === 'h5'
          ? {
              scene_info: {
                payer_client_ip: (req.ip || req.headers['x-forwarded-for'] || '127.0.0.1').toString().split(',')[0].trim(),
                h5_info: { type: 'Wap' },
              },
            }
          : {
              scene_info: { payer_client_ip: (req.ip || '127.0.0.1').toString() },
            }),
      };

      let wxResp;
      try {
        wxResp = await wxRequest('POST', urlPath, reqBody);
      } catch (err) {
        console.error('[wechat-pay create-order]', err);
        return res.status(502).json({ error: 'wechat-pay 请求失败', detail: err.message });
      }
      if (wxResp.status !== 200 || !wxResp.body) {
        console.error('[wechat-pay create-order] non-200:', wxResp.status, wxResp.body);
        return res.status(502).json({ error: 'wechat-pay API 失败', status: wxResp.status, detail: wxResp.body });
      }

      const result = sceneNormalized === 'h5'
        ? { mweb_url: wxResp.body.h5_url }
        : { code_url: wxResp.body.code_url };

      // 更新订单 attempt 标记
      await mutateDb(async (d) => {
        const o = (d.orders || []).find(x => String(x.id) === String(orderId));
        if (o) {
          o.paymentProvider = 'wechat';
          o.payAttemptedAt = new Date().toISOString();
          o.scene = sceneNormalized;
        }
      });

      res.json({ ok: true, orderId: String(order.id), scene: sceneNormalized, ...result });
    } catch (err) { next(err); }
  });

  // ---------- 2. 查支付状态（前端轮询） ----------
  app.post('/api/payment/wechat/query-order', requireAuth, async (req, res, next) => {
    if (!wxEnabled()) return res.status(503).json({ error: 'WECHAT_PAY_ENABLED=false' });
    try {
      const { orderId } = req.body || {};
      if (!orderId) return res.status(400).json({ error: 'orderId 必填' });

      const db = await loadDb();
      const order = (db.orders || []).find(o => String(o.id) === String(orderId));
      if (!order) return res.status(404).json({ error: '订单不存在' });
      if (String(order.userId) !== String(req.session?.userId)) {
        return res.status(403).json({ error: '订单非本人' });
      }

      // 已 paid（已被 callback 落库）直接短路返回
      if (order.status === 'paid') {
        return res.json({
          ok: true, tradeState: 'SUCCESS',
          transactionId: order.providerTransactionId || null,
          shortCircuit: true,
        });
      }

      const cfg = wxConfig();
      const urlPath = buildQueryPath(String(order.id), cfg.mchid);
      let wxResp;
      try {
        wxResp = await wxRequest('GET', urlPath, null);
      } catch (err) {
        console.error('[wechat-pay query-order]', err);
        return res.status(502).json({ error: 'wechat-pay 查询失败', detail: err.message });
      }
      if (wxResp.status !== 200 || !wxResp.body) {
        return res.status(502).json({ error: 'wechat-pay query 非 200', status: wxResp.status, detail: wxResp.body });
      }

      const body = wxResp.body || {};
      const tradeState = body.trade_state || 'UNKNOWN';
      const transactionId = body.transaction_id || null;

      // 若微信侧已 SUCCESS 但本地仍 pending（callback 延迟/丢失），主动 fulfill 兜底
      if (tradeState === 'SUCCESS' && order.status === 'pending') {
        await mutateDb(async (d) => fulfillOrderInline(d, order.id, transactionId));
        // v1.5.0 林墨：query-order 兜底路径也触发分佣
        try {
          const mod = await import('./commission-engine.mjs');
          await mutateDb(async (d) => {
            const o = (d.orders || []).find(x => String(x.id) === String(order.id));
            if (o) mod.settleCommissionForOrder(d, o);
          });
        } catch (e) {
          console.warn('[commission-engine] settle (query fallback) failed:', e.message);
        }
      }

      res.json({ ok: true, tradeState, transactionId, tradeStateDesc: body.trade_state_desc || null });
    } catch (err) { next(err); }
  });

  // ---------- 3. 回调（微信异步通知） ----------
  // 路径与 payment-callbacks.mjs stub 一致；后注册的 win（Express last-route-wins 不成立，
  // 但 Express 实际是 first-match-wins）—— PM 集成时需删 stub 那条或 reorder。
  app.post('/api/payment/callback/wechat', async (req, res) => {
    if (!wxEnabled()) return res.status(503).json({ code: 'FAIL', message: 'wechat-pay disabled' });
    try {
      const rawBody = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
      const ver = await verifyCallback(req.headers, rawBody);
      if (!ver.ok) {
        return res.status(401).json({ code: 'FAIL', message: `verify failed: ${ver.reason}` });
      }

      // 解密资源
      let decrypted;
      try {
        decrypted = decryptResource(req.body?.resource);
      } catch (err) {
        console.error('[wechat-pay callback decrypt]', err);
        return res.status(400).json({ code: 'FAIL', message: `decrypt failed: ${err.message}` });
      }
      if (!decrypted) return res.status(400).json({ code: 'FAIL', message: 'empty resource' });

      const outTradeNo = decrypted.out_trade_no;
      const tradeState = decrypted.trade_state;
      const transactionId = decrypted.transaction_id;
      if (!outTradeNo) return res.status(400).json({ code: 'FAIL', message: 'missing out_trade_no' });

      // 仅 SUCCESS 触发 fulfill；其他状态记 audit 即返回 SUCCESS（避免微信重试洪水）
      if (tradeState !== 'SUCCESS') {
        await mutateDb(async (d) => {
          d.audit = Array.isArray(d.audit) ? d.audit : [];
          d.audit.push({
            at: new Date().toISOString(),
            type: 'payment.wechat.callback.non-success',
            orderId: outTradeNo, tradeState, transactionId,
          });
        });
        return res.json({ code: 'SUCCESS', message: 'OK' });
      }

      // 重放防御：transaction_id 已绑定到其它 orderId 拒绝
      const result = await mutateDb(async (d) => {
        if (!Array.isArray(d.orders)) d.orders = [];
        const replayed = d.orders.find(o =>
          o.providerTransactionId === transactionId &&
          String(o.id) !== String(outTradeNo)
        );
        if (replayed) {
          d.audit = Array.isArray(d.audit) ? d.audit : [];
          d.audit.push({
            at: new Date().toISOString(),
            type: 'payment.wechat.callback.replay-blocked',
            transactionId, attemptedOrderId: outTradeNo, originalOrderId: replayed.id,
          });
          return { replay: true };
        }
        return fulfillOrderInline(d, outTradeNo, transactionId);
      });

      if (result.replay) {
        // 仍返 SUCCESS（避免微信无限重试），但日志已记
        return res.json({ code: 'SUCCESS', message: 'OK' });
      }
      if (result.reason === 'provider-order-id-reused') {
        await mutateDb(async (d) => {
          d.audit = Array.isArray(d.audit) ? d.audit : [];
          d.audit.push({
            at: new Date().toISOString(),
            type: 'payment.wechat.callback.replay-blocked',
            transactionId, attemptedOrderId: outTradeNo, originalOrderId: result.existingOrderId,
          });
        });
        return res.json({ code: 'SUCCESS', message: 'OK' });
      }
      if (!result.ok) {
        console.error('[wechat-pay callback fulfill]', result.reason);
        return res.status(404).json({ code: 'FAIL', message: result.reason || 'fulfill failed' });
      }

      // v1.5.0 林墨：触发双层分佣（NG 代理系统）— 非致命路径，吞错不阻断 SUCCESS
      try {
        const mod = await import('./commission-engine.mjs');
        await mutateDb(async (d) => {
          const o = (d.orders || []).find(x => String(x.id) === String(outTradeNo));
          if (o) mod.settleCommissionForOrder(d, o);
        });
      } catch (e) {
        console.warn('[commission-engine] settle failed (non-fatal):', e.message);
      }

      res.json({ code: 'SUCCESS', message: 'OK' });
    } catch (err) {
      console.error('[wechat-pay callback]', err);
      res.status(500).json({ code: 'FAIL', message: err.message });
    }
  });

  // ---------- 健康自检 ----------
  app.get('/api/payment/wechat/_health', (req, res) => {
    const cfg = wxConfig();
    res.json({
      ok: true,
      module: 'payment-wechat',
      version: 'v1.5.2',
      enabled: wxEnabled(),
      configured: {
        mchid: !!cfg.mchid,
        appId: !!cfg.appId,
        apiV3Key: !!cfg.apiV3Key && cfg.apiV3Key.length === 32,
        serialNo: !!cfg.serialNo,
        privateKeyPath: !!cfg.privateKeyPath && fs.existsSync(
          path.isAbsolute(cfg.privateKeyPath) ? cfg.privateKeyPath : path.resolve(process.cwd(), cfg.privateKeyPath)
        ),
        notifyUrl: !!cfg.notifyUrl,
      },
      endpoints: [
        'POST /api/payment/wechat/create-order',
        'POST /api/payment/wechat/query-order',
        'POST /api/payment/callback/wechat',
      ],
      platformCertCacheSize: _platformCertCache.size,
      verifyMode: 'platform-cert-verified',
    });
  });
}

export default registerWechatPayRoutes;
export const __internal = {
  fulfillOrderInline,
  findProviderOrderReuse,
  normalizeProviderOrderId,
  verifyCallback,
  decryptResource,
  buildAuthHeader,
  // v1.5.2 韩明（Sprint B-2 P0）：暴露平台证书相关给测试 / admin 自检
  ensurePlatformCerts,
  fetchPlatformCertificates,
  _platformCertCache,
};
