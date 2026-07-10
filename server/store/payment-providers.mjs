// server/store/payment-providers.mjs
// v1.3.45 支付提供商配置 store（韩明 Agent B-P0-1 / 2026-05-24）
//
// NG 决策：本轮仅落「框架代码」，不接真 SDK。等 NG 提供真凭证（mchId / appId /
// mchKey / 苹果共享密钥）后，只需要换底层 SDK 调用 + 一行 import，路由 / DB / UI
// 全部已就位。
//
// 数据模型：
//   db.paymentProviders[] : [
//     { id: 'wechat'|'alipay'|'apple-iap',
//       type: 'wechat'|'alipay'|'apple-iap',
//       enabled: bool,
//       sandboxMode: bool,
//       displayName: string,
//       config: { appId?, mchId?, mchKey?, ... },      // 任意 provider 自定义键
//       updatedAt: ISO,
//     }
//   ]
//
// 敏感字段（mchKey / privateKey / sharedSecret 等）read 时 mask 为 ****<尾 4>，
// 写入时若值是 mask 占位则保留原值不覆盖。
//
// 本文件**独占**配置项纯逻辑，I/O 全部走传入的 mutateDb / loadDb。

// ============================================================================
// Provider 元数据
// ============================================================================
export const PROVIDER_IDS = ['wechat', 'alipay', 'apple-iap'];

export const PROVIDER_META = {
  wechat: {
    id: 'wechat',
    type: 'wechat',
    displayName: '微信支付',
    // v1.4.32 韩明（NG 真支付对接）：微信 v3 API 真接入字段已对齐
    //   - appId / mchId：商户号 + appid
    //   - apiV3Key（32 位）：AEAD AES-256-GCM 解密回调资源
    //   - certSerialNo（40 位 hex）：商户证书序列号（签名 Authorization 头用）
    //   - privateKeyPath：商户私钥 PEM 文件路径（RSA-SHA256 签名用）
    //   - notifyUrl：HTTPS 回调地址（公网可达）
    requiredFields: ['appId', 'mchId', 'apiV3Key', 'certSerialNo', 'privateKeyPath', 'notifyUrl'],
    sensitiveFields: new Set(['mchKey', 'apiV3Key', 'privateKey', 'certSerialNo', 'privateKeyPath']),
    sdkHint: 'node:crypto + node:https 自实现（v1.4.32 韩明零依赖接入）',
  },
  alipay: {
    id: 'alipay',
    type: 'alipay',
    displayName: '支付宝',
    // v1.4.33 林墨（NG 真支付对接）：支付宝 OpenAPI 真接入字段已对齐
    //   - appId：沙箱 9021000164617578 / 生产真 appId
    //   - pid：商家账号 PID（2088xxx，沙箱已给 2088721101773577）
    //   - privateKey：应用私钥 PEM（RSA2 签名用，NG 在沙箱后台生成下载）
    //   - alipayPublicKey：支付宝公钥 PEM（异步通知验签用，NG 在沙箱后台下载）
    //   - gateway：sandbox / production 网关 URL
    //   - notifyUrl：HTTPS 异步通知回调（公网可达）
    requiredFields: ['appId', 'pid', 'privateKey', 'alipayPublicKey', 'gateway', 'notifyUrl'],
    sensitiveFields: new Set(['privateKey', 'alipayPublicKey']),
    sdkHint: 'node:crypto + node:https 自实现（v1.4.33 林墨零依赖接入）',
  },
  'apple-iap': {
    id: 'apple-iap',
    type: 'apple-iap',
    displayName: 'Apple 内购',
    requiredFields: ['bundleId', 'sharedSecret', 'environment'],
    sensitiveFields: new Set(['sharedSecret']),
    sdkHint: 'apple-receipt-verify / app-store-server-api',
  },
};

// ============================================================================
// 默认（首次启动 seed）
// ============================================================================
function defaultProviderRecord(id) {
  const meta = PROVIDER_META[id];
  return {
    id,
    type: meta.type,
    enabled: false,
    sandboxMode: true,
    displayName: meta.displayName,
    config: {},
    updatedAt: new Date().toISOString(),
  };
}

export function ensureProvidersSeeded(db) {
  if (!db) return;
  if (!Array.isArray(db.paymentProviders)) db.paymentProviders = [];
  const have = new Set(db.paymentProviders.map(p => p.id));
  for (const id of PROVIDER_IDS) {
    if (!have.has(id)) db.paymentProviders.push(defaultProviderRecord(id));
  }
}

// ============================================================================
// mask / unmask helpers
// ============================================================================
function maskValue(v) {
  if (v == null) return null;
  const s = String(v);
  if (s.length <= 4) return '****';
  return '****' + s.slice(-4);
}

// 视为「占位 mask」的值：admin 编辑表单回填后用户未改的字段，写入时跳过覆盖
function isMaskedPlaceholder(v) {
  if (typeof v !== 'string') return false;
  return /^\*{2,}/.test(v);
}

/**
 * 返回脱敏后的 provider 列表（敏感字段被 mask）。
 * admin 前端列表展示用。
 */
export function publicProvidersView(providers) {
  const list = Array.isArray(providers) ? providers : [];
  return list.map(p => {
    const meta = PROVIDER_META[p.id] || {};
    const sens = meta.sensitiveFields || new Set();
    const cfg = {};
    for (const [k, v] of Object.entries(p.config || {})) {
      cfg[k] = sens.has(k) ? maskValue(v) : v;
    }
    return {
      id: p.id,
      type: p.type,
      displayName: p.displayName,
      enabled: !!p.enabled,
      sandboxMode: !!p.sandboxMode,
      config: cfg,
      requiredFields: meta.requiredFields || [],
      sensitiveFields: Array.from(sens),
      sdkHint: meta.sdkHint || '',
      updatedAt: p.updatedAt || null,
      // 一目了然的「是否配齐必填」（注意：mask 也算已配，因为底层存了真值）
      configured: (meta.requiredFields || []).every(f =>
        p.config && p.config[f] != null && String(p.config[f]).length > 0),
    };
  });
}

/**
 * 把 admin 提交的 config patch merge 到 provider 上：
 * - 敏感字段若值是 mask 占位（****xxxx）则跳过，保留原值
 * - 其他字段直接覆盖
 */
export function mergeProviderConfig(provider, patch) {
  const meta = PROVIDER_META[provider.id] || {};
  const sens = meta.sensitiveFields || new Set();
  if (!provider.config || typeof provider.config !== 'object') provider.config = {};
  if (!patch || typeof patch !== 'object') return provider;
  for (const [k, v] of Object.entries(patch)) {
    if (sens.has(k) && isMaskedPlaceholder(v)) continue;
    if (v === '' || v == null) {
      // 显式清空（非敏感字段才允许）
      if (!sens.has(k)) delete provider.config[k];
      continue;
    }
    provider.config[k] = String(v).slice(0, 2000); // 防注入超长
  }
  return provider;
}

/**
 * 给底层 SDK 真用的「解密后 config」—— 不脱敏。
 * 仅在服务端回调/创建支付链接的内部使用，永远不要发回前端。
 */
export function getProviderRawConfig(db, id) {
  if (!db || !Array.isArray(db.paymentProviders)) return null;
  const p = db.paymentProviders.find(x => x.id === id);
  if (!p) return null;
  return {
    id: p.id,
    type: p.type,
    enabled: !!p.enabled,
    sandboxMode: !!p.sandboxMode,
    config: { ...(p.config || {}) },
  };
}

export default {
  PROVIDER_IDS,
  PROVIDER_META,
  ensureProvidersSeeded,
  publicProvidersView,
  mergeProviderConfig,
  getProviderRawConfig,
};
