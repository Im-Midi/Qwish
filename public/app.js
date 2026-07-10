// v1.5 许斌：年级标签映射（前端独立常量，值必须与后端 game-logic.mjs 的 GRADE_LABELS 逐字一致，见第 20 坑）。
// 1-6 小学 / 7-9 初中 / 10-12 高中 / 13-16 大学及以上。
const GRADE_LABELS = {
  1: '一年级', 2: '二年级', 3: '三年级', 4: '四年级', 5: '五年级', 6: '六年级',
  7: '初一', 8: '初二', 9: '初三',
  10: '高一', 11: '高二', 12: '高三',
  13: '大一', 14: '大二', 15: '大三',
  16: '硕博',
};
function gradeLabel(g) {
  return GRADE_LABELS[Number(g)] || (g != null && g !== '' ? `${g} 年级` : '-');
}

// ===== 答题音效（来源：句乐部 julebu.co，NG 授权复制）=====
// 答对 correct / 答错 error / 通关 combo。覆盖普通训练 + 知识天梯 + 节点挑战所有答题路径。
const PP_SFX = {
  correct: '/assets/audio/julebu-correct.mp3',
  error: '/assets/audio/julebu-error.mp3',
  combo: '/assets/audio/julebu-combo.mp3',
};
// v1.7.2 许斌（NG：答错 error 始终没声，答对 correct/通关 combo 正常）：
//   根因——上一版用 Web Audio decodeAudioData 预解码。error.mp3 只有 3.8KB（很短的小文件），
//   Web Audio 解码器比浏览器原生 MP3 解码器严格，对这个小文件解码失败/解成静音 → error 无声；
//   而 correct(9.6KB)/combo(17KB) 较大、解码正常 → 有声。
//   方案：放弃 Web Audio，改回浏览器原生 <audio> new Audio().play()——原生 MP3 解码器更宽容，
//   error.mp3 能正常播。每次播放新建独立实例（三种音效互不干扰、不叠播），音量 1.0。
//   浏览器 autoplay 限制：用户答题前必有点击/按键交互，此时 new Audio().play() 已被允许。
try { for (const k of Object.keys(PP_SFX)) { const a = new Audio(PP_SFX[k]); a.preload = 'none'; } } catch (_) { /* 预热失败忽略 */ }
// v1.7.2 许斌（NG：第一次答错没声，之后正常）：浏览器 autoplay 策略——页面刚载入、用户还没"真正交互"前，
//   第一次 play() 被拦。这里在首次 pointerdown/keydown/touchstart 时静音播一遍三个音效"解锁"播放权限，
//   之后（含第一次答错）都能正常出声。once:true 只跑一次，静音播放无感知。
let _ppSfxUnlocked = false;
function _ppUnlockSfx() {
  if (_ppSfxUnlocked) return;
  _ppSfxUnlocked = true;
  for (const k of Object.keys(PP_SFX)) {
    try {
      const a = new Audio(PP_SFX[k]);
      a.volume = 0; // 静音解锁，用户听不到
      const p = a.play();
      if (p && typeof p.then === 'function') p.then(() => { try { a.pause(); a.currentTime = 0; } catch (_) {} }).catch(() => {});
    } catch (_) { /* ignore */ }
  }
}
try {
  window.addEventListener('pointerdown', _ppUnlockSfx, { once: true, capture: true });
  window.addEventListener('keydown', _ppUnlockSfx, { once: true, capture: true });
  window.addEventListener('touchstart', _ppUnlockSfx, { once: true, capture: true });
} catch (_) { /* SSR/无 window 忽略 */ }
function playSfx(kind) {
  try {
    if (!PP_SFX[kind]) return;
    // v1.8 许斌（NG：答错反复没声回归）：playSfx 内补一次解锁兜底——
    //   若首次 pointerdown/keydown/touchstart 监听因某种原因没触发（如答案用代码路径提交、
    //   监听被竞态移除），_ppSfxUnlocked 仍为 false，这里强行跑一遍静音解锁，保证本次真声能出。
    //   （新版用户解锁监听通常已先跑，这里只是兜底，不影响正常路径。）
    if (!_ppSfxUnlocked) { try { _ppUnlockSfx(); } catch (_) {} }
    const a = new Audio(PP_SFX[kind]);
    a.volume = 1.0;
    const p = a.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        // 第一次被 autoplay 拦：极短延迟后重试一次（此时多半已有交互手势，error 也能出声）。
        try {
          setTimeout(() => {
            try { const b = new Audio(PP_SFX[kind]); b.volume = 1.0; const p2 = b.play(); if (p2 && typeof p2.catch === 'function') p2.catch(() => {}); } catch (_) {}
          }, 60);
        } catch (_) {}
      });
    }
  } catch (_) { /* 音效永不阻断答题 */ }
}

// Lightweight HiDPI Canvas animation helpers. Three.js was removed from the
// runtime path for iOS/package-size safety; these preserve the lively shop
// effects without shipping a large WebGL library.
function setupHiDpiCanvas(canvas, host, { fixedHeight = null, maxDpr = 1.75 } = {}) {
  if (!canvas || !host) return { ctx: null, width: 0, height: 0, dpr: 1 };
  const rect = host.getBoundingClientRect();
  const cssWidth = Math.max(1, Math.floor(rect.width || host.clientWidth || 320));
  const cssHeight = Math.max(1, Math.floor(fixedHeight || rect.height || host.clientHeight || 180));
  const dpr = Math.max(1, Math.min(maxDpr, Number(window.devicePixelRatio || 1)));
  canvas.width = Math.max(1, Math.round(cssWidth * dpr));
  canvas.height = Math.max(1, Math.round(cssHeight * dpr));
  canvas.style.width = `${cssWidth}px`;
  canvas.style.height = `${cssHeight}px`;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssWidth, cssHeight);
  }
  return { ctx, width: cssWidth, height: cssHeight, dpr };
}

function drawCanvasStar(ctx, x, y, radius, points = 5, rotation = -Math.PI / 2) {
  if (!ctx) return;
  ctx.beginPath();
  const inner = radius * 0.46;
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? radius : inner;
    const a = rotation + (Math.PI * i) / points;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

// Local QR helper for iOS/offline safety. Payment and invite QR codes must not
// depend on a third-party image endpoint at runtime.
let _qrModulePromise = null;
async function ensureQrCodeGenerator() {
  if (!_qrModulePromise) {
    _qrModulePromise = import('/vendor/qrcode-generator.mjs').catch(err => {
      console.warn('[qr] local QR generator failed:', err);
      _qrModulePromise = null;
      return null;
    });
  }
  return _qrModulePromise;
}

async function renderLocalQrCode(container, value, opts = {}) {
  if (!container) return false;
  const payload = String(value || '').trim();
  if (!payload) {
    container.innerHTML = '<div class="qr-error">二维码内容为空</div>';
    return false;
  }
  try {
    const mod = await ensureQrCodeGenerator();
    if (!mod || typeof mod.qrcode !== 'function') throw new Error('QR generator unavailable');
    const qr = mod.qrcode(0, opts.errorCorrectionLevel || 'M');
    qr.addData(payload, 'Byte');
    qr.make();
    const targetSize = Number(opts.size || 220);
    const quietModules = Number(opts.quietModules || 4);
    const cellSize = Math.max(2, Math.floor(targetSize / (qr.getModuleCount() + quietModules * 2)));
    const margin = cellSize * quietModules;
    const svg = qr.createSvgTag({
      cellSize,
      margin,
      scalable: true,
      title: opts.title || 'Qwish 二维码',
      alt: opts.alt || '二维码',
    });
    const wrapper = document.createElement('div');
    wrapper.className = 'local-qr-code';
    wrapper.style.width = `${targetSize}px`;
    wrapper.style.height = `${targetSize}px`;
    wrapper.innerHTML = svg;
    const svgEl = wrapper.querySelector('svg');
    if (svgEl) {
      svgEl.setAttribute('width', '100%');
      svgEl.setAttribute('height', '100%');
      svgEl.style.display = 'block';
    }
    container.replaceChildren(wrapper);
    return true;
  } catch (err) {
    try { console.warn('[qr] render failed:', err); } catch {}
    container.innerHTML = '<div class="qr-error">二维码生成失败，请刷新后重试</div>';
    return false;
  }
}

const APPLE_IAP_PRODUCT_IDS = Object.freeze({
  membership: Object.freeze({
    v1: 'com.qwish.membership.v1',
    v2: 'com.qwish.membership.v2',
    v3: 'com.qwish.membership.v3',
  }),
  renameCard: 'com.qwish.item.rename_card',
  coinPackPrefix: 'com.qwish.coin_pack.',
  starSetPrefix: 'com.qwish.starshop.set.',
});

function isCapacitorIosRuntime() {
  try {
    return !!(window.Capacitor
      && typeof window.Capacitor.getPlatform === 'function'
      && window.Capacitor.getPlatform() === 'ios');
  } catch {
    return false;
  }
}

function appleIapProductIdForOrder(orderInfo = {}) {
  const kind = String(orderInfo.kind || '').toLowerCase();
  if (kind === 'membership') {
    const tier = String(orderInfo.tier || '').toLowerCase();
    return APPLE_IAP_PRODUCT_IDS.membership[tier] || '';
  }
  if (kind === 'rename-card') return APPLE_IAP_PRODUCT_IDS.renameCard;
  if (kind === 'coin-topup') {
    const qty = Math.floor(Number(orderInfo.qty || orderInfo.amount || 0));
    if (!COIN_TOPUP_PRESETS.includes(qty)) return '';
    return `${APPLE_IAP_PRODUCT_IDS.coinPackPrefix}${qty}`;
  }
  if (kind === 'star-shop') {
    const setId = String(orderInfo.setId || '').toLowerCase();
    const suffix = setId.replace(/^star-shop-/, '').replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '');
    return suffix ? `${APPLE_IAP_PRODUCT_IDS.starSetPrefix}${suffix}` : '';
  }
  return '';
}

function appleIapPurchaseBridge() {
  try {
    const plugins = window.Capacitor?.Plugins || {};
    const candidates = [
      window.QwishIAP,
      window.PetParadiseIAP,
      plugins.QwishIAP,
      plugins.AppleIAP,
      plugins.InAppPurchase,
    ];
    return candidates.find(p => p && typeof p.purchase === 'function') || null;
  } catch {
    return null;
  }
}

function appleIapReceiptFromResult(result) {
  if (!result || typeof result !== 'object') return '';
  return String(result.receiptData || result.transactionReceipt || result.receipt || result.appStoreReceipt || '');
}

async function redeemPaidOrderByKind(orderId, orderInfo = {}) {
  const kind = String(orderInfo.kind || '').toLowerCase();
  if (kind === 'star-shop') {
    await api('/api/star-shop/redeem-paid-order', { method: 'POST', body: JSON.stringify({ orderId }), __silent: true });
  } else if (kind === 'rename-card') {
    await api('/api/star-shop/redeem-rename-card', { method: 'POST', body: JSON.stringify({ orderId }), __silent: true });
    try { renderRenameCardEntry(); } catch {}
  } else if (kind === 'coin-topup') {
    await api('/api/star-shop/redeem-coins', { method: 'POST', body: JSON.stringify({ orderId }), __silent: true });
    try { renderCoinTopupEntry(); } catch {}
  }
}

async function refreshAfterPaidOrder(orderInfo = {}) {
  try {
    const me = await api('/api/me', { __silent: true });
    if (me && me.user) state.user = me.user;
  } catch {}
  try { renderUser(); } catch {}
  if (String(orderInfo.kind || '').toLowerCase() === 'coin-topup') {
    try { renderCoinTopupEntry(); } catch {}
  }
}

async function startAppleIapPayment(orderId, orderInfo, overlay) {
  const productId = appleIapProductIdForOrder(orderInfo);
  const bridge = appleIapPurchaseBridge();
  const title = productId ? 'Apple App 内购买' : 'Apple 内购商品未配置';
  const disabledReason = !productId
    ? '该商品还没有配置 Apple 内购产品 ID。'
    : (!bridge ? '当前 iOS 预览壳未安装 Apple IAP bridge，不能进入第三方支付。' : '');
  overlay.querySelector('.modal-content').innerHTML = `
    <button class="modal-close" type="button" data-modal-close="1">×</button>
    <h2 style="margin-top:0">${escapeHtml(title)}</h2>
    <div class="iap-order-summary">
      <div><span>订单号</span><b>${escapeHtml(orderId)}</b></div>
      <div><span>商品</span><b>${escapeHtml(orderInfo.description || productId || '-')}</b></div>
      <div><span>金额</span><b>¥${escapeHtml(String(orderInfo.amount || ''))}</b></div>
      <div><span>Apple Product ID</span><b>${escapeHtml(productId || '-')}</b></div>
    </div>
    ${disabledReason ? `<div class="iap-guard-note">${escapeHtml(disabledReason)}</div>` : '<div class="iap-guard-note iap-guard-ready">iOS 数字商品将通过 Apple IAP 完成，不显示微信、支付宝或测试支付。</div>'}
    <button type="button" class="primary apple-iap-buy-btn" id="appleIapBuyBtn" ${(!productId || !bridge) ? 'disabled' : ''}>使用 Apple 内购支付</button>
  `;
  const btn = overlay.querySelector('#appleIapBuyBtn');
  if (!btn || !productId || !bridge) return;
  btn.onclick = async () => {
    btn.disabled = true;
    const oldLabel = btn.textContent;
    btn.textContent = '正在唤起 Apple 内购...';
    try {
      const purchaseResult = await bridge.purchase({
        productId,
        orderId,
        amount: Number(orderInfo.amount || 0),
        description: orderInfo.description || '',
      });
      const receiptData = appleIapReceiptFromResult(purchaseResult);
      if (!receiptData) throw new Error('Apple IAP 插件未返回 receiptData');
      const verified = await api('/api/payment/callback/apple-iap', {
        method: 'POST',
        body: JSON.stringify({ orderId, receiptData }),
        __silent: true,
      });
      if (!verified || !verified.ok) throw new Error(verified?.error || 'Apple 收据验证失败');
      await redeemPaidOrderByKind(orderId, orderInfo);
      await refreshAfterPaidOrder(orderInfo);
      try { window.ppToast('Apple 内购支付成功', 'success'); } catch {}
      overlay.remove();
    } catch (err) {
      try { window.ppToast(`Apple 内购失败：${err.message || '请稍后重试'}`, 'error'); } catch {}
      btn.disabled = false;
      btn.textContent = oldLabel;
    }
  };
}

if ('serviceWorker' in navigator) {
  // v1.8 NG 2026-06-02：根治"改了代码必须手动强刷"。新版 SW 接管(controllerchange)时自动重载一次，
  //   让新 app.js/样式即时生效。守卫：__swRefreshing 防重载循环；仅在"原本已有 SW"被替换时重载，
  //   首次安装(原本无 controller)的 clients.claim 不触发重载，避免首访白闪。
  let __swRefreshing = false;
  const __swHadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (__swRefreshing || !__swHadController) return;
    __swRefreshing = true;
    try { location.reload(); } catch {}
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then(reg => {
      try { reg.update(); } catch {}
      // 标签页重新可见时再查一次更新，尽快发现后台部署的新版
      try {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') { try { reg.update(); } catch {} }
        });
      } catch {}
    }).catch(err => console.warn('SW register failed:', err));
  });
}

// ===== 全局错误上报（线上排查必备 / 许斌 任务 A） =====
// 注意：上报本身失败必须静默 catch 吞掉，绝不能再触发 window.error；不要走 api()（会循环 toast）。
// 简易节流：同一会话同一 message+stack 60 秒内只发一次，避免相同错误刷屏后端。
(function setupClientErrorReporter() {
  const recent = new Map(); // key -> ts
  function reportClientError(payload) {
    try {
      const key = String(payload.message || '') + '|' + String(payload.stack || '').slice(0, 200);
      const now = Date.now();
      const last = recent.get(key) || 0;
      if (now - last < 60_000) return;
      recent.set(key, now);
      if (recent.size > 50) {
        const oldest = [...recent.entries()].sort((a, b) => a[1] - b[1])[0]?.[0];
        if (oldest) recent.delete(oldest);
      }
      fetch('/api/client-errors', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(() => {});
    } catch {} // 二次失败也吞掉
  }
  window.addEventListener('error', e => {
    try {
      reportClientError({
        source: 'error',
        message: String(e?.message || ''),
        stack: String(e?.error?.stack || ''),
        url: String(e?.filename || location.href),
        userAgent: navigator.userAgent.slice(0, 200),
        ts: new Date().toISOString(),
      });
    } catch {}
  });
  window.addEventListener('unhandledrejection', e => {
    try {
      const reason = e?.reason;
      const message = reason instanceof Error ? reason.message : (typeof reason === 'string' ? reason : (() => { try { return JSON.stringify(reason); } catch { return String(reason); } })());
      reportClientError({
        source: 'unhandledrejection',
        message: String(message || 'unhandledrejection'),
        stack: String(reason?.stack || ''),
        url: location.href,
        userAgent: navigator.userAgent.slice(0, 200),
        ts: new Date().toISOString(),
      });
    } catch {}
  });
})();

const typeColors = { normal:'#BCBCAC', fighting:'#BC5442', flying:'#669AFF', poison:'#AB549A', ground:'#DEBC54', rock:'#BCAC66', bug:'#ABBC1C', ghost:'#6666BC', steel:'#ABACBC', fire:'#FF421C', water:'#2F9AFF', grass:'#78CD54', electric:'#FFCD30', psychic:'#FF549A', ice:'#78DEFF', dragon:'#7866EF', dark:'#785442', fairy:'#FFACFF' };
const typeZh = { normal:'一般', fighting:'格斗', flying:'飞行', poison:'毒', ground:'地面', rock:'岩石', bug:'虫', ghost:'幽灵', steel:'钢', fire:'火', water:'水', grass:'草', electric:'电', psychic:'超能力', ice:'冰', dragon:'龙', dark:'恶', fairy:'妖精' };
const abilityZh = { pickup:'捡拾', 'cheek-pouch':'颊囊', 'huge-power':'大力士', overgrow:'茂盛', blaze:'猛火', torrent:'激流', swarm:'虫之预感', 'chlorophyll':'叶绿素', 'run-away':'逃跑', 'quick-feet':'飞毛腿', 'shield-dust':'鳞粉', 'shed-skin':'蜕皮', 'compound-eyes':'复眼', 'keen-eye':'锐利目光', 'tangled-feet':'蹒跚', 'big-pecks':'健壮胸肌', intimidate:'威吓', static:'静电', 'lightning-rod':'避雷针' };
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));

// v1.4.7 许斌（柯林 F-4 dedupe / 第 20 坑根治）：六维 stat 白名单单一来源
// 原 SIX_STAT_LONG / SIX_STAT_SHORT 在 line 1214（pokemonCard）和 line 5040（loadAndRenderEquipmentPanel）
// 各定义一份，过去 5+ 次回归都因「只改一处忘改另一处」。统一抽到 module 顶部，调用方共用。
const STAT_KEYS_WHITELIST_LONG = ['hp', 'attack', 'defense', 'special-attack', 'special-defense', 'speed'];
const STAT_KEYS_WHITELIST_SHORT = ['hp', 'atk', 'def', 'spAtk', 'spDef', 'spd', 'speed'];
// 陆衡 2026-05-24（Bug 30 时区错位）：服务端 daily.date 用北京时区 (UTC+8)
// 算的（server/index.mjs gameDayKey）。前端原先 toISOString().slice(0,10)
// 是 UTC，北京凌晨 0-8 点会比 server 日期慢一天，导致用户感觉"明明新一天
// 进度却没重置"。统一前端日期算法 = 服务端 = 北京时区。
function gameDayKey(d) {
  const t = (d instanceof Date ? d : new Date()).getTime() + 8 * 3600 * 1000;
  return new Date(t).toISOString().slice(0, 10);
}

// 陆衡 2026-05-24（Bug 12）：抽出初始 state 工厂，logout / 切账号统一用 resetState 重置，
// 避免 A 用户的 selectedPokemonId / teacherStudents / adminUserFilters / wildEncounter 等
// 18+ 私人字段残留到 B 用户。公共电脑跨账号隐私事故。
function getInitialState() {
  // v1.5.0 许斌（代理系统前端）：新增 regionsCache/agentMe/wallet*/invite* 缓存字段
  return { user: null, pokedex: [], creatureAnimations: {}, view: 'home', selectedPokemonId: null, selectedInstanceId: null, selectedFriendId: null, friendBattleHistory: [], coopDungeonSessions: [], coopDungeons: [], currentQuestion: null, lesson: null, wildEncounter: null, wildRegions: [], wildMap: null, wildProgress: null, wildExploreEvent: null, selectedRegionId: 'grassland', selectedWildNodeId: 'grassland-meadow', schools: [], schoolInvite: null, chatChannel: 'world', adminSchools: [], adminUserFilters: { search: '', schoolId: 'all', disabled: 'all', page: 1, pageSize: 10 }, battleStreak: 0, lastSkillName: '', teacherSummary: null, teacherStudents: null, teacherSelectedStudentId: null, klCurrentSubject: null, regionsCache: null, agentMe: null, walletSummary: null, inviteInfo: null, shopTab: 'menu', gachaInfo: null, gachaBusy: false, itemNames: null };
}
let state = getInitialState();
function resetState() {
  // 用 Object.assign 而非重新赋值，保留对外暴露的 state 引用（闭包内继续可用）
  const fresh = getInitialState();
  const creatureAnimations = state.creatureAnimations || {};
  const itemNames = state.itemNames || null;
  const pokedex = Array.isArray(state.pokedex) ? state.pokedex : [];
  // 先删除现有所有字段，再写入初始字段，确保不在 INITIAL 中的未来扩展字段也被清掉
  for (const k of Object.keys(state)) { delete state[k]; }
  Object.assign(state, fresh);
  state.creatureAnimations = creatureAnimations;
  state.itemNames = itemNames;
  state.pokedex = pokedex;
}
let canvasPetStageCleanup = null;
let equipmentShopArmoryCleanup = null;
let equipmentShopFxCleanup = null;

// 陆衡 2026-05-24（Bug 13）：worldChat cache 必须按 user.id 隔离，否则 A 看到的世界消息
// 缓存在 B 同电脑登录后会被读出来（含 A 的点赞状态），跨账号隐私事故。参考之前 weekendBanner /
// onboarding 的修复模式：key 加 .${user.id} 后缀；未登录时返回兜底 key（实际不会被读，因为
// readWorldChatCache 入口已经在登录后调用）。
const WORLD_CHAT_CACHE_PREFIX = 'petParadise.worldChat.v1';
const WORLD_CHAT_CACHE_MAX = 1024 * 1024;
function worldChatCacheKey() {
  const uid = state && state.user && state.user.id != null ? String(state.user.id) : 'anon';
  return `${WORLD_CHAT_CACHE_PREFIX}.${uid}`;
}
function readWorldChatCache() { try { const data = JSON.parse(localStorage.getItem(worldChatCacheKey()) || '[]'); return Array.isArray(data) ? data : []; } catch { return []; } }
function writeWorldChatCache(messages = []) {
  let list = [...messages];
  const key = worldChatCacheKey();
  try {
    while (list.length) {
      const payload = JSON.stringify(list.slice(-120));
      if (payload.length <= WORLD_CHAT_CACHE_MAX) { localStorage.setItem(key, payload); return list.slice(-120); }
      list.shift();
    }
    localStorage.removeItem(key);
  } catch { /* iOS 隐私模式 / quota exceeded：忽略缓存写入失败 */ }
  return list.length ? list.slice(-120) : [];
}
// logout 时清掉所有 petParadise.* localStorage（含旧版本无 user.id 后缀的脏数据）
function clearAllPetParadiseLocal() {
  try {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('petParadise.')) keys.push(k);
    }
    keys.forEach(k => { try { localStorage.removeItem(k); } catch {} });
  } catch {}
}
function mergeWorldChatCache(remote = []) {
  const map = new Map();
  [...readWorldChatCache(), ...remote].forEach(m => { if (m?.id) map.set(String(m.id), m); });
  const merged = [...map.values()].sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || ''))).slice(-120);
  return writeWorldChatCache(merged);
}

// ===== Wave 3-C: 全局 toast 工具 =====
// 用法：ppToast('保存成功', 'success')
// type: info | success | warn | error，默认 info
// 自动 3 秒后移除（CSS 动画在 2.65s 起开始 fade out，3s 结束）
window.ppToast = function ppToast(text, type = 'info') {
  if (!text) return;
  const safeType = ['info', 'success', 'warn', 'error'].includes(type) ? type : 'info';
  const node = document.createElement('div');
  node.className = `pp-toast pp-toast-${safeType}`;
  node.setAttribute('role', safeType === 'error' ? 'alert' : 'status');
  node.setAttribute('aria-live', safeType === 'error' ? 'assertive' : 'polite');
  node.textContent = String(text);
  document.body.appendChild(node);
  setTimeout(() => { node.remove(); }, 3000);
};

// 全局 loading 计数器：多个并发请求时仍只在归零后移除标记
let __pendingApiCalls = 0;
function __markLoadingStart() {
  __pendingApiCalls += 1;
  if (__pendingApiCalls === 1) document.body.setAttribute('data-loading', '1');
}
function __markLoadingEnd() {
  __pendingApiCalls = Math.max(0, __pendingApiCalls - 1);
  if (__pendingApiCalls === 0) document.body.removeAttribute('data-loading');
}

let __csrfToken = '';
// 陆衡 2026-05-24（Bug 34 api 无 timeout）：fetch 默认无 timeout，慢网 / 服务端僵死
// 时 __pendingApiCalls 永不归零 → body[data-loading] 一直转 → UI 看似冻结。
// 加 15s AbortController，超时抛 'NetworkTimeout'，外层 finally 仍正确减 loading。
const API_TIMEOUT_MS = 15000;
const api = async (url, opt = {}) => {
  const method = String(opt.method || 'GET').toUpperCase();
  const needsCsrf = method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS';
  const baseHeaders = { 'content-type': 'application/json', ...(needsCsrf && __csrfToken ? { 'x-csrf-token': __csrfToken } : {}) };
  const headers = { ...baseHeaders, ...(opt.headers || {}) };
  __markLoadingStart();
  const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch {} }, opt.__timeoutMs || API_TIMEOUT_MS) : null;
  try {
    const fetchOpt = { credentials: 'same-origin', ...opt, headers };
    if (ctrl && !opt.signal) fetchOpt.signal = ctrl.signal;
    let r;
    try { r = await fetch(url, fetchOpt); }
    catch (netErr) {
      if (netErr && netErr.name === 'AbortError') {
        if (!opt.__silent) { try { window.ppToast('网络较慢，请稍后重试', 'warn'); } catch {} }
        throw new Error('NetworkTimeout');
      }
      throw netErr;
    }
    const j = await r.json();
    if (j && typeof j === 'object' && typeof j.csrfToken === 'string' && j.csrfToken) __csrfToken = j.csrfToken;
    if (!r.ok) {
      // If we hit a CSRF failure (e.g. token absent on first POST after refresh), refresh token and retry once.
      if (r.status === 403 && j && typeof j.error === 'string' && j.error.includes('CSRF') && !opt.__csrfRetried) {
        try {
          const tokenRes = await fetch('/api/csrf', { credentials: 'same-origin' });
          const tokenJson = await tokenRes.json();
          // 陆衡 + 韩明 2026-05-24：retry 分支不再主动 __markLoadingEnd，
          // 让外层 finally（line 153）统一兜底，避免与 finally 双减导致 loading 计数错位。
          if (tokenJson && tokenJson.csrfToken) { __csrfToken = tokenJson.csrfToken; return api(url, { ...opt, __csrfRetried: true }); }
        } catch {}
      }
      // 时长 enforcement：后端返回 429 + PLAY_TIME_EXCEEDED 表示今日学习时间已用完。
      // 显示遮罩页（不再走 ppToast，避免被关掉），按钮唯一选项是退出登录。
      if (r.status === 429 && j && j.code === 'PLAY_TIME_EXCEEDED') {
        try { showPlayTimeExceededOverlay(j); } catch (err) { console.warn('[play-time-overlay] failed:', err); }
        throw new Error(j.error || '今日学习时间已用完');
      }
      const errMsg = j.error || '请求失败';
      // Wave 3-C：统一错误 toast，调用方仍可 try/catch（兼容）
      // 不对 __silent 标记的调用弹（如轮询）
      if (!opt.__silent) { try { window.ppToast(errMsg, 'error'); } catch {} }
      // v1.3.53 许斌（治本闭环 A）：把 status+code 挂到 err 上，让调用方能区分错误码做 friendly toast
      // （如 knowledge-ladder/answer 区分 400 UNVERIFIABLE / 410 HIDDEN / 503 EXHAUSTED）。
      // 仅扩展挂字段，不改 throw 类型 → 现有 catch(err){ err.message } 调用方完全兼容。
      throw Object.assign(new Error(errMsg), { status: r.status, code: (j && typeof j.code === 'string') ? j.code : '', body: j });
    }
    return j;
  } finally {
    if (timer) clearTimeout(timer);
    __markLoadingEnd();
  }
};
const fmt = s => (s || '').split('-').map(x => x ? x[0].toUpperCase() + x.slice(1) : x).join(' ');
// ============================================================
// 沈喆/许斌 v18：道具名中文化单一来源（治本 PM 实测的「poke-ball ×1 / Exp Candy S」内部 slug）。
// itemZh(slug)：先查 boot 时从 /data/items.json 建好的 state.itemNames（displayName 真相源），
// 再查内置兜底映射（防 items.json 没收录或还没加载完），最后才回退英文 fmt（绝不报错）。
// 收服卡牌统一叫法见 ITEM_ZH_FALLBACK，与投卡按钮/items.json displayName 同源。
// ============================================================
const ITEM_ZH_FALLBACK = {
  'master-ball': '大师卡牌', 'ultra-ball': '高级卡牌', 'great-ball': '超级卡牌',
  'poke-ball': '卡牌收服', 'safari-ball': '狩猎卡牌',
  'exp-candy-s': '经验糖果S', 'exp-candy-m': '经验糖果M', 'exp-candy-l': '经验糖果L',
  'small-horn': '小喇叭', 'rename-card': '改名卡',
};
function itemZh(slug) {
  const key = String(slug == null ? '' : slug);
  if (!key) return '';
  return (state.itemNames && state.itemNames[key]) || ITEM_ZH_FALLBACK[key] || fmt(key);
}
// boot 时拉一次 items.json 建 slug→displayName 缓存；失败保持 null（itemZh 回退兜底/fmt，不影响渲染）。
async function loadItemNames() {
  try {
    const res = await fetch('/data/items.json', { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error('items.json ' + res.status);
    const arr = await res.json();
    const map = {};
    (Array.isArray(arr) ? arr : []).forEach(it => {
      if (it && it.name && it.displayName) map[String(it.name)] = it.displayName;
    });
    state.itemNames = map;
  } catch (err) {
    console.warn('[itemZh] load items.json failed (回退内置兜底/fmt):', err);
  }
}
async function loadCreatureAnimations() {
  try {
    const res = await fetch('/data/creature-animations.json', {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error('creature-animations.json ' + res.status);
    const data = await res.json();
    state.creatureAnimations = (data && data.animations && typeof data.animations === 'object') ? data.animations : {};
  } catch (err) {
    state.creatureAnimations = {};
    console.warn('[creature-animation] load manifest failed (fallback to static PNG):', err);
  }
  return state.creatureAnimations || {};
}
let runtimeDataPromise = null;
async function hydrateRuntimeData({ rerender = false } = {}) {
  if (!state.user) return false;
  if (!runtimeDataPromise) {
    runtimeDataPromise = Promise.all([
      api('/api/pokemon', { __silent: true }).catch(e => { console.warn('[runtime-data] /api/pokemon failed:', e); return []; }),
      state.itemNames ? Promise.resolve(state.itemNames) : loadItemNames(),
      Object.keys(state.creatureAnimations || {}).length ? Promise.resolve(state.creatureAnimations) : loadCreatureAnimations(),
    ]).then(([pokedex]) => {
      state.pokedex = Array.isArray(pokedex) ? pokedex : [];
      installCreatureSpriteObserver();
      return true;
    }).catch(err => {
      console.warn('[runtime-data] hydrate failed:', err);
      runtimeDataPromise = null;
      return false;
    });
  }
  const ok = await runtimeDataPromise;
  if (ok && rerender && state.user) {
    try { renderUser(); renderViews(); } catch (err) { console.warn('[runtime-data] rerender failed:', err); }
  }
  return ok;
}
// v1.3.43 张策 PM hotfix（NG console 报 SUBJECTS is not defined）：
// 叶澜 v1.3.36 写 7 海岸 grid 时直接引用 SUBJECTS 但忘了在前端定义（只在后端 knowledge-ladder.mjs 定义）。
// 加全局常量，与后端 SUBJECTS 严格一致，避免任何函数引用时崩。
// 保留：老 SUBjects 7 学科常量（别处旧代码可能引用，勿删）。新代码改用 subjectsForGrade。
const SUBJECTS = ['math', 'english', 'chinese', 'science', 'logic', 'history', 'geography'];

// ============================================================
// v1.7.2 许斌 件1：前端学科 taxonomy 镜像（与 server/data/subject-taxonomy.mjs 逐字一致 / 防第 20 坑）
// 后端权威源在 subject-taxonomy.mjs；这里逐字镜像 SUBJECT_DEFS / STAGE_SUBJECTS（key + label 必须一致），
// emoji 为前端独有展示字段（后端不存）。任何后端学科增删都要同步改这里。
// ============================================================
const SUBJECT_DEFS = Object.freeze({
  // ---- 通用基础（多学段共用）----
  chinese:        { label: '语文',      emoji: '📖' },
  math:           { label: '数学',      emoji: '🧮' },
  english:        { label: '英语',      emoji: '🔤' },
  // ---- 小学专属 ----
  ethics:         { label: '道德与法治', emoji: '⚖️' },
  science:        { label: '科学',      emoji: '🔬' },
  pe:             { label: '体育与健康', emoji: '🏃' },
  it_primary:     { label: '信息科技',   emoji: '💻' },
  // ---- 初中 ----
  history:        { label: '历史',      emoji: '📜' },
  geography:      { label: '地理',      emoji: '🌍' },
  physics:        { label: '物理',      emoji: '⚛️' },
  chemistry:      { label: '化学',      emoji: '🧪' },
  biology:        { label: '生物',      emoji: '🧬' },
  politics:       { label: '政治',      emoji: '🏛️' },
  geometry:       { label: '几何',      emoji: '📐' },
  // ---- 高中专属（语数英历地物化生与初中共用 key）----
  japanese:       { label: '日语',      emoji: '🗾' },
  russian:        { label: '俄语',      emoji: '🪆' },
  german:         { label: '德语',      emoji: '🍺' },
  french:         { label: '法语',      emoji: '🥐' },
  spanish:        { label: '西班牙语',   emoji: '💃' },
  ideology:       { label: '思想政治',   emoji: '🏛️' },
  biology_senior: { label: '生物学',    emoji: '🧬' },
  it:             { label: '信息技术',   emoji: '💻' },
  general_tech:   { label: '通用技术',   emoji: '🛠️' },
  music:          { label: '音乐',      emoji: '🎵' },
  art:            { label: '美术',      emoji: '🎨' },
  // ---- 大学 ----
  philosophy:     { label: '哲学',      emoji: '🤔' },
  economics:      { label: '经济学',    emoji: '💰' },
  law:            { label: '法学',      emoji: '⚖️' },
  pedagogy:       { label: '教育学',    emoji: '🎓' },
  literature:     { label: '文学',      emoji: '✍️' },
  historiography: { label: '历史学',    emoji: '🏺' },
  natural_science:{ label: '理学',      emoji: '🔭' },
  engineering:    { label: '工学',      emoji: '⚙️' },
  agronomy:       { label: '农学',      emoji: '🌾' },
  medicine:       { label: '医学',      emoji: '⚕️' },
  management:     { label: '管理学',    emoji: '📊' },
  art_studies:    { label: '艺术学',    emoji: '🎭' },
  military:       { label: '军事学',    emoji: '🎖️' },
  interdisciplinary:{ label: '交叉学科', emoji: '🔗' },
});

// 各学段开放的学科 key（顺序即展示顺序，与后端 STAGE_SUBJECTS 逐字一致）
const STAGE_SUBJECTS = Object.freeze({
  primary: ['chinese', 'math', 'english', 'ethics', 'science', 'pe', 'it_primary'],
  junior:  ['chinese', 'math', 'english', 'history', 'geography', 'physics', 'chemistry', 'biology', 'politics', 'geometry'],
  senior:  ['chinese', 'math', 'english', 'japanese', 'russian', 'german', 'french', 'spanish', 'ideology', 'history', 'geography', 'physics', 'chemistry', 'biology_senior', 'it', 'general_tech', 'music', 'art'],
  college: ['philosophy', 'economics', 'law', 'pedagogy', 'literature', 'historiography', 'natural_science', 'engineering', 'agronomy', 'medicine', 'management', 'art_studies', 'military', 'interdisciplinary'],
});

// grade 1-6 小学 / 7-9 初中 / 10-12 高中 / 13-16 大学（与后端 gradeStage 一致）
function gradeStage(grade) {
  const g = Number(grade) || 1;
  if (g <= 6) return 'primary';
  if (g <= 9) return 'junior';
  if (g <= 12) return 'senior';
  return 'college';
}

// 按用户年级返回该学段开放的学科列表 [{ key, label, emoji }]
function subjectsForGrade(grade) {
  const stage = gradeStage(grade);
  return (STAGE_SUBJECTS[stage] || STAGE_SUBJECTS.primary).map(key => ({
    key,
    label: SUBJECT_DEFS[key]?.label || key,
    emoji: SUBJECT_DEFS[key]?.emoji || '📚',
  }));
}

// 学科 key → 中文 label。先查全 40 学科镜像；兼容老 7 学科里 logic='逻辑'（taxonomy 无此 key）。
const subjectLabel = s => SUBJECT_DEFS[s]?.label || ({ logic:'逻辑' }[s]) || fmt(s);
// P3 第一批（ADR-P3-new-subjects-2026-05-24）：学科 emoji 字典；扩展成读 SUBJECT_DEFS（覆盖 40 学科），兼容老 logic。
const subjectEmoji = s => SUBJECT_DEFS[s]?.emoji || ({ logic:'🧠' }[s]) || '📚';
function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch]));
}
function escapeAttr(value = '') {
  return escapeHtml(value);
}
const DEFAULT_IMAGE_FALLBACK = '/assets/ui/spirit-logo.svg';
function fallbackImgAttrs(fallback = DEFAULT_IMAGE_FALLBACK) {
  return `data-fallback-src="${escapeAttr(fallback)}"`;
}
document.addEventListener('error', e => {
  const img = e.target;
  if (!img || img.tagName !== 'IMG') return;
  if (img.dataset?.fallbackSrc && img.dataset.fallbackApplied !== '1') {
    img.dataset.fallbackApplied = '1';
    img.src = img.dataset.fallbackSrc;
    return;
  }
  const action = img.dataset?.imgErrorAction || '';
  if (action.includes('hide')) img.style.display = 'none';
  if (action.includes('fade')) img.style.opacity = '0.2';
}, true);
document.addEventListener('click', e => {
  const btn = e.target?.closest?.('[data-modal-close]');
  if (btn) {
    btn.closest('.modal-overlay')?.remove();
    return;
  }
  const actionEl = e.target?.closest?.('[data-app-action]');
  if (!actionEl) return;
  const action = actionEl.dataset.appAction;
  if (action === 'reload') {
    location.reload();
  } else if (action === 'equipment-toggle') {
    toggleEquipmentPanel(actionEl);
  } else if (action === 'synthesize-pokemon') {
    window.synthesizePokemon?.(actionEl.dataset.synthesisA || '', actionEl.dataset.synthesisB || '');
  } else if (action === 'release-pokemon') {
    window.openReleaseDialog?.(actionEl.dataset.releaseInstance || '', actionEl.dataset.releaseName || '');
  } else if (action === 'open-membership') {
    openMembershipModal();
  } else if (action === 'kl-back') {
    klBackToCoastMap();
  } else if (action === 'kl-next') {
    loadKnowledgeLadderNext();
  }
});
// ===== PNG fallback 工具（许斌 任务 A / image2 资产接入）=====
// 策略：先请求 PNG，浏览器找不到（404）由全局 error 委托读取 data-fallback-src 回落到 SVG。
// 注意：调用方需要保证 id 已通过 escapeAttr 转义（避免拼接到 src 时出现引号注入）。
function avatarSrc(id) { return `/assets/avatars/${id}.png`; }
function creatureSrc(id) { return `/assets/creatures/${id}.png`; }
// 头像/精灵 PNG → SVG 回落也统一走 data-fallback-src，避免 inline onerror。
function creatureEntityId(entity = {}) {
  const raw = entity?.id ?? entity?.pokemonId ?? entity?.creatureId ?? entity?.speciesId ?? 0;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
}
function creatureEntityName(entity = {}) {
  return entity?.nickname || entity?.displayName || entity?.name || (creatureEntityId(entity) ? `伙伴 #${creatureEntityId(entity)}` : '伙伴');
}
function creatureFallbackSrc(entity = {}, id = creatureEntityId(entity), fallback = '') {
  return fallback || entity?.sprites?.icon || (id ? creatureSrc(encodeURIComponent(id)) : '/assets/ui/spirit-logo.svg');
}
function creatureStaticImgHtml(entity = {}, opts = {}) {
  const id = opts.id || creatureEntityId(entity);
  const name = opts.alt || creatureEntityName(entity);
  const src = opts.src || creatureFallbackSrc(entity, id, opts.fallback);
  const classAttr = opts.className ? ` class="${escapeAttr(opts.className)}"` : '';
  return `<img${classAttr} src="${escapeAttr(src)}" alt="${escapeAttr(name)}" loading="${escapeAttr(opts.loading || 'lazy')}" decoding="async" ${fallbackImgAttrs()}>`;
}
function creatureAnimationMeta(id) {
  const key = String(Number(id) || id || '');
  return (state.creatureAnimations && state.creatureAnimations[key]) || null;
}
function creatureSpritePlayerHtml(entity = {}, opts = {}) {
  const id = opts.id || creatureEntityId(entity);
  const name = opts.alt || creatureEntityName(entity);
  const fallback = creatureFallbackSrc(entity, id, opts.fallback);
  const meta = opts.static ? null : creatureAnimationMeta(id);
  const className = opts.className || '';
  if (!meta || !meta.src || !Number(meta.frames)) {
    return creatureStaticImgHtml(entity, { id, alt: name, fallback, className, loading: opts.loading });
  }
  const frameWidth = Number(meta.frameWidth || 400);
  const frameHeight = Number(meta.frameHeight || 400);
  const frames = Math.max(1, Number(meta.frames || 1));
  const columns = Math.max(1, Number(meta.columns || frames));
  const rows = Math.max(1, Number(meta.rows || Math.ceil(frames / columns)));
  const padding = Math.max(0, Number(meta.padding || 0));
  const sheetWidth = Math.max(1, Number(meta.sheetWidth || (frameWidth * columns + padding * Math.max(0, columns - 1))));
  const sheetHeight = Math.max(1, Number(meta.sheetHeight || (frameHeight * rows + padding * Math.max(0, rows - 1))));
  const durationMs = Math.max(300, Number(meta.durationMs || Math.round((frames / Math.max(1, Number(meta.fps || 12))) * 1000)));
  const style = `--sprite-aspect:${frameWidth} / ${frameHeight};--sprite-natural-width:${frameWidth}px;--sprite-natural-height:${frameHeight}px;${opts.style || ''}`;
  return `<span class="creature-sprite-player ${escapeAttr(className)}"
    role="img"
    aria-label="${escapeAttr(name)}"
    title="${escapeAttr(name)}"
    data-creature-sheet="1"
    data-sheet-src="${escapeAttr(meta.src)}"
    data-fallback-src="${escapeAttr(fallback)}"
    data-alt="${escapeAttr(name)}"
    data-frames="${escapeAttr(String(frames))}"
    data-columns="${escapeAttr(String(columns))}"
    data-rows="${escapeAttr(String(rows))}"
    data-frame-width="${escapeAttr(String(frameWidth))}"
    data-frame-height="${escapeAttr(String(frameHeight))}"
    data-padding="${escapeAttr(String(padding))}"
    data-sheet-width="${escapeAttr(String(sheetWidth))}"
    data-sheet-height="${escapeAttr(String(sheetHeight))}"
    data-duration-ms="${escapeAttr(String(durationMs))}"
    style="${escapeAttr(style)}"></span>`;
}

const creatureSpritePlayers = new Map();
let creatureSpriteRaf = 0;
let creatureSpriteObserver = null;
const creatureSpriteReducedMotion = (() => {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)'); } catch { return { matches: false }; }
})();
function snapSpriteCssPx(value) {
  const dpr = Math.max(1, Number(window.devicePixelRatio || 1));
  return Math.round(Number(value || 0) * dpr) / dpr;
}
function creatureCssUrl(src) {
  return `url("${String(src || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"')}")`;
}
function fallbackCreatureSpritePlayer(el) {
  if (!el || el.classList.contains('is-fallback')) return;
  const fallback = el.dataset.fallbackSrc || '/assets/ui/spirit-logo.svg';
  const alt = el.dataset.alt || el.getAttribute('aria-label') || '伙伴';
  el.classList.add('is-fallback');
  el.style.backgroundImage = 'none';
  el.innerHTML = `<img src="${escapeAttr(fallback)}" alt="${escapeAttr(alt)}" loading="lazy" decoding="async" ${fallbackImgAttrs()}>`;
}
function registerCreatureSpritePlayer(el) {
  if (!el || creatureSpritePlayers.has(el)) return;
  const src = el.dataset.sheetSrc || '';
  const frames = Math.max(1, Number(el.dataset.frames || 1));
  const columns = Math.max(1, Number(el.dataset.columns || frames));
  const rows = Math.max(1, Number(el.dataset.rows || Math.ceil(frames / columns)));
  const frameWidth = Math.max(1, Number(el.dataset.frameWidth || 1));
  const frameHeight = Math.max(1, Number(el.dataset.frameHeight || 1));
  const padding = Math.max(0, Number(el.dataset.padding || 0));
  const sheetWidth = Math.max(1, Number(el.dataset.sheetWidth || (frameWidth * columns + padding * Math.max(0, columns - 1))));
  const sheetHeight = Math.max(1, Number(el.dataset.sheetHeight || (frameHeight * rows + padding * Math.max(0, rows - 1))));
  const durationMs = Math.max(300, Number(el.dataset.durationMs || 1200));
  if (!src) { fallbackCreatureSpritePlayer(el); return; }
  el.style.backgroundImage = creatureCssUrl(src);
  el.style.backgroundRepeat = 'no-repeat';
  const preload = new Image();
  preload.onerror = () => fallbackCreatureSpritePlayer(el);
  preload.src = src;
  creatureSpritePlayers.set(el, {
    frames,
    columns,
    rows,
    frameWidth,
    frameHeight,
    padding,
    sheetWidth,
    sheetHeight,
    durationMs,
    startedAt: performance.now(),
    width: 0,
    height: 0,
  });
  if (!creatureSpriteRaf) creatureSpriteRaf = requestAnimationFrame(tickCreatureSpritePlayers);
}
function scanCreatureSpritePlayers(root = document) {
  try {
    if (root?.matches?.('[data-creature-sheet]')) registerCreatureSpritePlayer(root);
    root?.querySelectorAll?.('[data-creature-sheet]')?.forEach(registerCreatureSpritePlayer);
  } catch (err) {
    console.warn('[creature-animation] scan failed:', err);
  }
}
function installCreatureSpriteObserver() {
  if (creatureSpriteObserver) return;
  scanCreatureSpritePlayers(document);
  creatureSpriteObserver = new MutationObserver(mutations => {
    for (const mutation of mutations) {
      mutation.addedNodes.forEach(node => {
        if (node && node.nodeType === 1) scanCreatureSpritePlayers(node);
      });
    }
  });
  creatureSpriteObserver.observe(document.body, { childList: true, subtree: true });
}
function tickCreatureSpritePlayers(now) {
  creatureSpriteRaf = 0;
  for (const [el, rec] of creatureSpritePlayers) {
    if (!el.isConnected || el.classList.contains('is-fallback')) {
      creatureSpritePlayers.delete(el);
      continue;
    }
    const rect = el.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    if (rec.width !== width || rec.height !== height) {
      rec.width = width;
      rec.height = height;
      const scaleX = width / Math.max(1, rec.frameWidth);
      const scaleY = height / Math.max(1, rec.frameHeight);
      el.style.backgroundSize = `${snapSpriteCssPx(rec.sheetWidth * scaleX)}px ${snapSpriteCssPx(rec.sheetHeight * scaleY)}px`;
    }
    const frame = creatureSpriteReducedMotion.matches
      ? 0
      : Math.floor(((now - rec.startedAt) % rec.durationMs) / (rec.durationMs / rec.frames));
    const col = frame % rec.columns;
    const row = Math.floor(frame / rec.columns);
    const gapX = rec.padding * (width / Math.max(1, rec.frameWidth));
    const gapY = rec.padding * (height / Math.max(1, rec.frameHeight));
    el.style.backgroundPosition = `-${snapSpriteCssPx(col * (width + gapX))}px -${snapSpriteCssPx(row * (height + gapY))}px`;
  }
  if (creatureSpritePlayers.size) creatureSpriteRaf = requestAnimationFrame(tickCreatureSpritePlayers);
}
const typeBoostText = types => {
  const rules = { electric:'电系：逻辑/科学 EXP +8%', grass:'草系：语文 EXP +8%', water:'水系：英语连胜≥3 EXP +8%', fire:'火系：D5+ 高难题 EXP +10%' };
  return (types || []).map(t => rules[t]).filter(Boolean);
};
const recommendationsHtml = rec => rec ? `<div class="learning-panel"><h3>个性化建议</h3><p><b>${escapeHtml(rec.subjectName || subjectLabel(rec.recommendedSubject))}</b> · D${escapeHtml(rec.difficulty || '')} · 当前正确率 ${escapeHtml(rec.accuracy || 0)}%</p><ul>${(rec.reasons || []).map(r => `<li>${escapeHtml(r)}</li>`).join('')}</ul><h4>下一步</h4><ol>${(rec.nextActions || []).map(a => `<li>${escapeHtml(a)}</li>`).join('')}</ol></div>` : '<div class="learning-panel"><h3>个性化建议</h3><p>完成训练后生成建议。</p></div>';
const compactAchievementBadgesHtml = (achievements = [], limit = 6) => {
  const list = (achievements || []).slice(0, limit);
  if (!list.length) return '<div class="achievement-strip empty-strip">暂无徽章</div>';
  return `<div class="achievement-strip" aria-label="紧凑成就徽章">${list.map(a => `<details class="mini-badge ${a.unlocked ? 'unlocked' : 'locked'}"><summary title="${escapeAttr(a.name)}"><span aria-hidden="true">${escapeHtml(a.icon || '🏅')}</span><b>${escapeHtml(a.name)}</b></summary><small>${a.unlocked ? '已解锁' : `${escapeHtml(String(a.progress || 0))}%`} · ${escapeHtml(a.description || '')}</small></details>`).join('')}</div>`;
};
const achievementsHtml = achievements => `<div class="achievement-panel"><h3>成就徽章</h3>${compactAchievementBadgesHtml(achievements, 12)}</div>`;
const dex = n => String(n).padStart(4, '0');
// v1.6.3 许斌 hotfix（NG P0 "仓库 .map of undefined"）：
// 老 user.pokemon[] 里 21 条 >120 旧 ID，ownedPokemon() 用 state.pokedex.find 找不到（pokedex 只 1..120），
// 合并后对象缺 types → typeTags(undefined) 直接 .map() 崩。加 Array.isArray 防御。
const typeTags = types => `<div class="types">${(Array.isArray(types) ? types : []).map(t => `<span class="type" style="background:${escapeAttr(typeColors[t] || '#64748b')}">${escapeHtml(typeZh[t] || fmt(t))}</span>`).join('')}</div>`;

async function init() {
  // 首屏性能：启动只取 /api/me。图鉴、道具名、动图 manifest 都属于登录后玩法数据，
  // 不能阻塞未登录页或首屏渲染；登录后由 hydrateRuntimeData 后台补齐。
  installCreatureSpriteObserver();
  $$('nav button').forEach(b => b.onclick = () => { state.view = b.dataset.view; if (b.dataset.view === 'shop') state.shopTab = 'menu'; renderViews(); });
  const optimisticAuth = location.pathname !== '/school';
  if (optimisticAuth) {
    applyUserMode();
    renderUser();
    renderAuth('login');
  }
  const me = await api('/api/me').catch(e => { console.warn('[init] /api/me failed:', e); return null; });
  state.user = (me && me.user) ? me.user : null;
  if (state.user || !optimisticAuth) render();
  else renderUser();
  if (state.user) hydrateRuntimeData({ rerender: true });
  // 已登录会话恢复时立即启动心跳，避免错过第一分钟统计
  if (state.user) { try { startPlayPulse(); } catch (err) { console.warn('[play-pulse] start failed:', err); } }
  // 许斌 v1.1：登录成功后展示周末双倍 banner（接口失败保持静默）
  if (state.user) { try { showWeekendBannerIfApplicable(); } catch (err) { console.warn('[weekend-banner] failed:', err); } }
  // v1.4.10 许斌（NG P0 mobile 知识天梯/星辉商城/其余 9 view 不显示 真根因兜底）：
  // styles.css @media(max-width:820px) 把 .sidebar nav button 全 display:none，
  // 只用 :nth-child(1,2,4,6,11) 露出 home/warehouse/wild/training/friends 5 个 tab，
  // 导致 bag/pokedex/wrongbook/daily/dungeon/chat/creatures-preview/
  //     knowledge-ladder/shop 共 9 个 view 在 mobile 上点不到入口。
  // 真治本要叶澜在 styles.css 改（见报叶澜 todo）；本兜底用纯 JS+inline <style>
  //   注入「⋯ 更多」浮层 + 抽屉，列出全部 mobile 隐藏 view，绕过 styles.css。
  // 仅在 mobile (window.innerWidth <= 820) 上启用；PC 端不渲染、不挂监听。
  try { installMobileMoreDrawer(); } catch (err) { console.warn('[mobile-more] failed:', err); }
  // 首屏性能：4 级行政区划只在打开注册页时加载，登录页不预取。
  // 登录后顺手抓 agent.me（判定是否显示代理后台 banner）
  if (state.user) {
    try {
      const me = await api('/api/agent/me', { __silent: true }).catch(() => null);
      if (me && me.isAgent) state.agentMe = me;
    } catch (_) { /* 静默 */ }
  }
}

// v1.5.0 许斌（代理系统前端）：4 级行政区划缓存
// china-regions.json 嵌套树（省→市→区→县），boot 后一次抓 + 挂 state.regionsCache。
// 4 级 select 联动 + admin 4 级 picker 复用同一份数据，禁止每次注册重抓。
async function prefetchRegions() {
  if (state.regionsCache) return state.regionsCache;
  try {
    const res = await fetch('/data/china-regions.json', { credentials: 'same-origin' });
    if (res.ok) {
      const data = await res.json();
      state.regionsCache = Array.isArray(data) ? data : [];
    }
  } catch (err) {
    console.warn('[regions] fetch failed:', err);
    state.regionsCache = [];
  }
  return state.regionsCache || [];
}
try { window.prefetchRegions = prefetchRegions; } catch {}

// v1.5.0 许斌：4 级行政区划联动 select 工厂
// 用法：buildRegionPicker(container, { onChange, required, includeCounty })
// 行为：渲染 4 个 <select>（省 必选 / 市 必选 / 区 可选 / 县 可选），自动联动 + 触发 onChange
function buildRegionPicker(container, opts = {}) {
  const { onChange, required = true, includeCounty = true } = opts;
  if (!container) return null;
  const regions = state.regionsCache || [];
  container.innerHTML = `
    <div class="region-picker" aria-label="所在地区">
      <label class="region-field"><span>省份${required ? ' *' : ''}</span>
        <select class="region-prov" ${required ? 'required' : ''} name="provinceCode"><option value="">请选择省份</option>${regions.map(p => `<option value="${escapeAttr(p.code)}">${escapeHtml(p.name)}</option>`).join('')}</select>
      </label>
      <label class="region-field"><span>城市${required ? ' *' : ''}</span>
        <select class="region-city" ${required ? 'required' : ''} name="cityCode" disabled><option value="">请先选择省份</option></select>
      </label>
      <label class="region-field"><span>区</span>
        <select class="region-dist" name="districtCode" disabled><option value="">可不选</option></select>
      </label>
      ${includeCounty ? `<label class="region-field"><span>县</span>
        <select class="region-cnty" name="countyCode" disabled><option value="">可不选</option></select>
      </label>` : ''}
    </div>
  `;
  const provSel = container.querySelector('.region-prov');
  const citySel = container.querySelector('.region-city');
  const distSel = container.querySelector('.region-dist');
  const cntySel = container.querySelector('.region-cnty');
  const fire = () => {
    const sel = {
      provinceCode: provSel.value || '',
      provinceName: provSel.options[provSel.selectedIndex]?.textContent || '',
      cityCode: citySel.value || '',
      cityName: citySel.options[citySel.selectedIndex]?.textContent || '',
      districtCode: distSel ? (distSel.value || '') : '',
      districtName: distSel ? (distSel.options[distSel.selectedIndex]?.textContent || '') : '',
      countyCode: cntySel ? (cntySel.value || '') : '',
      countyName: cntySel ? (cntySel.options[cntySel.selectedIndex]?.textContent || '') : '',
    };
    try { onChange && onChange(sel); } catch (_) {}
  };
  provSel.onchange = () => {
    const prov = regions.find(p => p.code === provSel.value);
    const cities = prov?.children || [];
    citySel.disabled = !cities.length;
    citySel.innerHTML = `<option value="">${cities.length ? '请选择城市' : '该省暂无城市'}</option>` + cities.map(c => `<option value="${escapeAttr(c.code)}">${escapeHtml(c.name)}</option>`).join('');
    distSel.disabled = true; distSel.innerHTML = '<option value="">请先选择城市</option>';
    if (cntySel) { cntySel.disabled = true; cntySel.innerHTML = '<option value="">请先选择区</option>'; }
    fire();
  };
  citySel.onchange = () => {
    const prov = regions.find(p => p.code === provSel.value);
    const city = prov?.children?.find(c => c.code === citySel.value);
    const dists = city?.children || [];
    distSel.disabled = !dists.length;
    distSel.innerHTML = `<option value="">${dists.length ? '请选择区/县（可不选）' : '该市暂无下级'}</option>` + dists.map(d => `<option value="${escapeAttr(d.code)}">${escapeHtml(d.name)}</option>`).join('');
    if (cntySel) { cntySel.disabled = true; cntySel.innerHTML = '<option value="">请先选择区</option>'; }
    fire();
  };
  distSel.onchange = () => {
    if (!cntySel) { fire(); return; }
    const prov = regions.find(p => p.code === provSel.value);
    const city = prov?.children?.find(c => c.code === citySel.value);
    const dist = city?.children?.find(d => d.code === distSel.value);
    const cntys = dist?.children || [];
    cntySel.disabled = !cntys.length;
    cntySel.innerHTML = `<option value="">${cntys.length ? '可不选' : '该区暂无下级'}</option>` + cntys.map(c => `<option value="${escapeAttr(c.code)}">${escapeHtml(c.name)}</option>`).join('');
    fire();
  };
  if (cntySel) cntySel.onchange = fire;
  return { provSel, citySel, distSel, cntySel, getValue: () => ({
    provinceCode: provSel.value || '',
    cityCode: citySel.value || '',
    districtCode: distSel ? (distSel.value || '') : '',
    countyCode: cntySel ? (cntySel.value || '') : '',
  }) };
}
try { window.buildRegionPicker = buildRegionPicker; } catch {}

// v1.4.10 许斌：mobile 「更多」抽屉
// 触发条件：matchMedia('(max-width: 820px)') 命中
// 行为：右下浮动按钮 ⋯，点开抽屉列 mobile 隐藏的 9 view + admin（管理员可见）
// CSS 全 inline（不动 styles.css，叶澜领地）
function installMobileMoreDrawer() {
  if (document.getElementById('ppMobileMoreFab')) return;  // 防重复
  const mq = window.matchMedia('(max-width: 820px)');
  const STYLE_ID = 'ppMobileMoreStyle';
  // 注入一次 inline 样式（带 .pp-mobile-only 包裹，PC 自动不渲染）
  if (!document.getElementById(STYLE_ID)) {
    const s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = `
      #ppMobileMoreFab{ display:none; }
      #ppMobileMoreDrawer{ display:none; }
      @media (max-width: 820px){
        #ppMobileMoreFab{
          display:flex; align-items:center; justify-content:center;
          position:fixed; right:14px; bottom:calc(74px + env(safe-area-inset-bottom,0px));
          width:52px; height:52px; border-radius:50%;
          background:linear-gradient(135deg,#67D7C4,#4FB39E);
          color:#fff; border:none; font-size:22px; font-weight:800;
          box-shadow:0 8px 24px rgba(79,179,158,0.42); z-index:55;
          cursor:pointer;
        }
        #ppMobileMoreFab:active{ transform:scale(.94); }
        #ppMobileMoreBackdrop{
          position:fixed; inset:0; background:rgba(15,23,42,0.45);
          z-index:60; opacity:0; pointer-events:none; transition:opacity .18s;
        }
        #ppMobileMoreBackdrop.open{ opacity:1; pointer-events:auto; }
        #ppMobileMoreDrawer{
          display:block; position:fixed; left:0; right:0; bottom:0;
          background:#fff; border-radius:18px 18px 0 0;
          padding:14px 16px calc(16px + env(safe-area-inset-bottom,0px));
          z-index:61; transform:translateY(110%); transition:transform .22s ease-out;
          box-shadow:0 -12px 32px rgba(15,23,42,0.18);
          max-height:72vh; overflow-y:auto;
        }
        #ppMobileMoreDrawer.open{ transform:translateY(0); }
        #ppMobileMoreDrawer .pp-mm-head{
          display:flex; align-items:center; justify-content:space-between;
          margin-bottom:12px; padding-bottom:10px;
          border-bottom:1px solid rgba(15,23,42,0.08);
        }
        #ppMobileMoreDrawer h3{ margin:0; font-size:16px; }
        #ppMobileMoreDrawer .pp-mm-close{
          background:transparent; border:none; font-size:20px;
          color:#64748b; cursor:pointer; padding:4px 8px;
        }
        #ppMobileMoreDrawer .pp-mm-grid{
          display:grid; grid-template-columns:repeat(3, 1fr); gap:10px;
        }
        #ppMobileMoreDrawer .pp-mm-item{
          display:flex; flex-direction:column; align-items:center; justify-content:center;
          gap:6px; padding:14px 6px; min-height:78px;
          background:#f8fafc; border:1px solid rgba(15,23,42,0.06);
          border-radius:12px; cursor:pointer; text-align:center;
          color:#0f172a; font-size:12px; font-weight:600;
        }
        #ppMobileMoreDrawer .pp-mm-item:active{ background:#eef2f7; }
        #ppMobileMoreDrawer .pp-mm-emoji{ font-size:22px; line-height:1; }
        #ppMobileMoreDrawer .pp-mm-item.pp-mm-shop{
          background:linear-gradient(135deg,#fef3c7,#fde68a);
          border-color:#fbbf24; color:#92400e;
        }
        #ppMobileMoreDrawer .pp-mm-item.pp-mm-ladder{
          background:linear-gradient(135deg,#ede9fe,#ddd6fe);
          border-color:#a78bfa; color:#5b21b6;
        }
        /* 答题专注模式时，FAB 不要挡 */
        body:has(.view:not(.hide) .question-card) #ppMobileMoreFab,
        body:has(.view:not(.hide) .question-card) #ppMobileMoreDrawer,
        body:has(.view:not(.hide) .question-card) #ppMobileMoreBackdrop{ display:none !important; }
      }
    `;
    document.head.appendChild(s);
  }
  // 抽屉条目顺序：先「热门 mobile 被 hide」（shop / knowledge-ladder 强调样式），再其它
  // 这些 view 的 data-view 必须与 index.html 一致
  const items = [
    { view: 'knowledge-ladder', emoji: '🏆', label: '知识天梯', cls: 'pp-mm-ladder' },
    { view: 'shop',             emoji: '✦',  label: '星辉商城', cls: 'pp-mm-shop' },
    { view: 'bag',              emoji: '🎒', label: '背包' },
    { view: 'pokedex',          emoji: '📖', label: '图鉴' },
    { view: 'wrongbook',        emoji: '❌', label: '错题本' },
    { view: 'daily',            emoji: '📅', label: '每日任务' },
    { view: 'dungeon',          emoji: '🏰', label: '学习副本' },
    { view: 'chat',             emoji: '💬', label: '聊天' },
    // v1.6.1 删除 creatures-preview（NG 指令，合并入 pokedex）
  ];
  // FAB
  const fab = document.createElement('button');
  fab.id = 'ppMobileMoreFab';
  fab.type = 'button';
  fab.setAttribute('aria-label', '更多功能（含知识天梯、星辉商城）');
  fab.textContent = '⋯';
  // 背景
  const backdrop = document.createElement('div');
  backdrop.id = 'ppMobileMoreBackdrop';
  // 抽屉
  const drawer = document.createElement('aside');
  drawer.id = 'ppMobileMoreDrawer';
  drawer.setAttribute('role', 'dialog');
  drawer.setAttribute('aria-label', '更多功能');
  drawer.setAttribute('aria-hidden', 'true');
  const itemsHtml = items.map(it => `
    <button type="button" class="pp-mm-item ${it.cls || ''}" data-view="${it.view}">
      <span class="pp-mm-emoji" aria-hidden="true">${it.emoji}</span>
      <span>${it.label}</span>
    </button>`).join('');
  drawer.innerHTML = `
    <div class="pp-mm-head">
      <h3>更多功能</h3>
      <button type="button" class="pp-mm-close" aria-label="关闭">×</button>
    </div>
    <div class="pp-mm-grid">${itemsHtml}</div>
  `;
  document.body.appendChild(backdrop);
  document.body.appendChild(drawer);
  document.body.appendChild(fab);
  const open = () => {
    drawer.classList.add('open'); backdrop.classList.add('open');
    drawer.setAttribute('aria-hidden', 'false');
  };
  const close = () => {
    drawer.classList.remove('open'); backdrop.classList.remove('open');
    drawer.setAttribute('aria-hidden', 'true');
  };
  fab.addEventListener('click', open);
  backdrop.addEventListener('click', close);
  drawer.querySelector('.pp-mm-close').addEventListener('click', close);
  // ESC 关
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && drawer.classList.contains('open')) close();
  });
  // 抽屉条目点击 → 切 view（复用 init 同款 state.view 赋值 + renderViews）
  drawer.querySelectorAll('.pp-mm-item').forEach(b => {
    b.addEventListener('click', () => {
      state.view = b.dataset.view;
      if (b.dataset.view === 'shop') state.shopTab = 'menu';
      try { renderViews(); } catch (err) { console.warn('[mobile-more] renderViews fail:', err); }
      close();
    });
  });
  // mq 变化（旋屏 / 缩放窗口）时无需额外做事 — CSS 自动决定 display
}

// ===== 时长统计心跳（许斌 任务 B / 韩明 POST /api/play-pulse）=====
// 登录后每 60 秒 ping 一次，登出时停止。走 api() 自带 csrf header + 自动刷新重试。
// __silent 让 api 不触发全局 ppToast（轮询失败不该刷屏）；403 由本函数自己处理。
let __playPulseTimer = null;
let __playPulseAuthFailed = false; // 只 toast 一次，避免每 60s 刷屏
function startPlayPulse() {
  if (__playPulseTimer) return;
  __playPulseAuthFailed = false;
  __playPulseTimer = setInterval(() => {
    if (!state.user) return;
    api('/api/play-pulse', { method: 'POST', __silent: true })
      .catch(err => {
        // api() 已对 CSRF 做过一次刷新重试；仍失败说明会话/CSRF 真的过期了
        const msg = err && err.message ? String(err.message) : '';
        if (/CSRF|未登录|401|403/i.test(msg)) {
          if (!__playPulseAuthFailed) {
            __playPulseAuthFailed = true;
            try { window.ppToast('会话已过期，请刷新页面重新登录', 'warning'); } catch {}
          }
          stopPlayPulse();
        }
      });
  }, 60 * 1000);
}
function stopPlayPulse() {
  if (__playPulseTimer) { clearInterval(__playPulseTimer); __playPulseTimer = null; }
}

// ===== 时长超限遮罩（许斌 任务 C）=====
// 触发：api() 命中 429 + code=PLAY_TIME_EXCEEDED。全屏 modal，按钮唯一选项 logout。
// info 期望字段：playedMinutes / limitMinutes（容错：缺字段时显示 -）。
function showPlayTimeExceededOverlay(info = {}) {
  if (document.getElementById('playTimeExceededOverlay')) return; // 防止重复弹出
  const played = Number(info.playedMinutes ?? info.played ?? 0);
  const limit = Number(info.limitMinutes ?? info.limit ?? 0);
  const overlay = document.createElement('div');
  overlay.id = 'playTimeExceededOverlay';
  overlay.setAttribute('role', 'alertdialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'playTimeExceededTitle');
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.78);z-index:99999;display:flex;align-items:center;justify-content:center;padding:24px;';
  overlay.innerHTML = `<div class="card" style="max-width:420px;width:100%;text-align:center;">
    <h2 id="playTimeExceededTitle" style="margin-top:0">今日学习时间已用完</h2>
    <p>已学习 <b>${escapeHtml(String(played))}</b> / <b>${escapeHtml(String(limit || '-'))}</b> 分钟</p>
    <p style="color:var(--muted)">为了保护视力和身心健康，请明天再继续。</p>
    <button class="primary" id="playTimeExceededOk" style="margin-top:12px;width:100%">我知道了</button>
  </div>`;
  installModalA11y(overlay);
  document.body.appendChild(overlay);
  // 首焦点放在唯一可点按钮，alertdialog 不该让 Tab 流向 body
  queueMicrotask(() => { try { overlay.querySelector('#playTimeExceededOk')?.focus(); } catch {} });
  const ok = overlay.querySelector('#playTimeExceededOk');
  if (ok) ok.onclick = async () => {
    // 陆衡 2026-05-24（Bug 12 + Bug 13）：PlayTimeExceeded overlay 退出与 #logout 同样
    // 必须重置 state 全部字段 + 清 petParadise.* localStorage，避免下一个用户看到残留。
    try { stopPlayPulse(); } catch {}
    try { await fetch('/api/logout', { method: 'POST', credentials: 'same-origin', headers: __csrfToken ? { 'x-csrf-token': __csrfToken } : {} }); } catch {}
    try { resetState(); } catch { state.user = null; }
    try { clearAllPetParadiseLocal(); } catch {}
    overlay.remove();
    try { render(); } catch {}
  };
}

// 启动入口 — 之前被某个 Agent 误删，导致 app.js 加载后什么也不发生
init().catch(err => {
  console.error('[init] 初始化失败:', err);
  document.querySelector('#authView').innerHTML = `<div class="card"><h2>初始化失败</h2><p>${escapeHtml((err && err.message) || String(err || ''))}</p><button type="button" data-app-action="reload">重试</button></div>`;
  document.querySelector('#authView').classList.remove('hide');
});

function render() {
  applyUserMode();
  renderUser();
  state.user ? ($('#authView').classList.add('hide'), renderViews()) : renderAuth('login');
}

// Dual-mode (Phase A): mirror state.user.mode onto <body data-mode="..."> so CSS can hide
// chat / world channel / private message entries without touching every renderer.
// See docs/PRODUCT_DUAL_MODE_v1.md section 5.3.
function applyUserMode() {
  const mode = state.user?.mode === 'school' ? 'school' : (state.user ? 'casual' : '');
  if (mode) document.body.setAttribute('data-mode', mode);
  else document.body.removeAttribute('data-mode');
  // School-mode users land on a safe default view -- never on chat (which is now hidden).
  if (mode === 'school' && state.view === 'chat') state.view = 'home';
}

function renderUser() {
  const box = $('#userbox');
  if (!state.user) { box.innerHTML = '未登录'; return; }
  const modeBadge = state.user.mode === 'school'
    ? '<div class="mode-chip mode-chip-school" aria-label="校园版账号">校园版 · school edition</div>'
    : '<div class="mode-chip mode-chip-casual" aria-label="休闲版账号">休闲版 · casual</div>';
  // v1.3.2 (2026-05-24)：在 userbox 加"会员中心"入口（叶澜）
  // v1.4.2 许斌（第 17 坑第 2 次复发 / 第 20 坑兜底）：
  //   1) tier 字段读 fallback：membership.tier || membershipTier（防 res.user 结构不一致）
  //   2) label 映射对齐真实 tier 体系：free / v1 / v2 / v3（旧表 bronze/silver/gold 完全错位 → V3 升档后显示"v3"或回退"体验"）
  const memberTier = String(state.user.membership?.tier || state.user.membershipTier || 'free').toLowerCase();
  const memberLabel = { free:'免费', v1:'V1 青铜', v2:'V2 白银', v3:'V3 黄金' }[memberTier] || memberTier.toUpperCase();
  // v1.7.x 许斌（权限改造 Block 4）：展示用户自己的 ID（用于老师邀请入班），带复制按钮。
  const myId = state.user.id != null ? String(state.user.id) : '';
  const myIdRow = myId
    ? `<div class="userbox-myid" style="margin-top:8px;padding:8px 10px;background:#f5f3ff;border:1px solid #ede9fe;border-radius:8px;font-size:13px">我的 ID：<b id="myIdVal">${escapeHtml(myId)}</b> <button type="button" id="copyMyIdBtn" title="复制 ID" style="border:none;background:#ede9fe;color:#6d28d9;border-radius:6px;padding:2px 8px;font-size:12px;cursor:pointer;vertical-align:middle">复制</button><br><span style="font-size:11px;color:var(--pp-muted)">用于老师邀请你加入班级</span></div>`
    : '';
  box.innerHTML = `${modeBadge}<button class="userbox-gear" id="editProfileBtn" type="button" title="编辑资料" aria-label="编辑资料"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg></button><div>当前用户：<b>${escapeHtml(state.user.username)}</b><br>角色：${escapeHtml(state.user.role)}<br>校园：${escapeHtml(state.user.schoolId || '未加入')}<br>年龄/年级：${state.user.profile?.age || '-'} 岁 / ${escapeHtml(gradeLabel(state.user.profile?.grade))}<br>答题：${state.user.learning?.correctAnswered || 0}/${state.user.learning?.totalAnswered || 0}<br>会员：<b>${escapeHtml(memberLabel)}</b></div>${myIdRow}<button type="button" id="openMembershipBtn" class="btn-membership-entry" style="margin-top:10px;width:100%"><span class="icon" aria-hidden="true">👑</span><span>会员中心</span></button><button style="margin-top:6px;width:100%" id="logout">退出</button>`;
  // 复制我的 ID
  const copyIdBtn = $('#copyMyIdBtn');
  if (copyIdBtn) copyIdBtn.onclick = async () => {
    try { await navigator.clipboard.writeText(myId); window.ppToast('已复制 ID', 'success'); }
    catch { try { window.ppToast('复制失败，请手动选择', 'error'); } catch {} }
  };
  $('#logout').onclick = async () => {
    // 陆衡 2026-05-24（Bug 12 + Bug 13）：注销必须清掉 in-memory state（18+ 私人字段）
    // 和 localStorage 里所有 petParadise.* 数据，否则下一个用户登录会看到上一个用户的痕迹。
    try { stopPlayPulse(); } catch {}
    try { await api('/api/logout', { method: 'POST' }); } catch {}
    try { resetState(); } catch { state.user = null; }
    try { clearAllPetParadiseLocal(); } catch {}
    render();
  };
  const editBtn = $('#editProfileBtn'); if (editBtn) editBtn.onclick = () => { try { openEditProfileModal(); } catch (e) { console.warn('[edit-profile] open failed:', e); } };
  const memberBtn = $('#openMembershipBtn'); if (memberBtn) memberBtn.onclick = () => { try { openMembershipModal(); } catch (e) { console.warn('[membership-modal] open failed:', e); } };
  // v1.8 NG：前端内嵌后台已移除，管理统一走独立 /admin。adminBtn 不再存在，此处空操作。
}

async function renderAuth(mode) {
  const schoolMode = location.pathname === '/school';
  if (schoolMode && mode === 'login') mode = 'register';
  $('#authView').classList.remove('hide');
  $$('.view').forEach(v => v.classList.add('hide'));
  if (schoolMode && mode === 'register') {
    state.schools = (await api('/api/schools').catch(() => ({ schools: [] }))).schools || [];
    const inviteCode = new URLSearchParams(location.search).get('code') || '';
    state.schoolInvite = inviteCode ? await api('/api/school-invites/' + encodeURIComponent(inviteCode)).catch(err => ({ error: err.message, inviteCode })) : null;
    if (state.schoolInvite?.school && !state.schools.some(s => Number(s.id) === Number(state.schoolInvite.school.id))) state.schools.unshift(state.schoolInvite.school);
  }
  const invitedSchoolId = state.schoolInvite?.school?.id || '';
  const inviteNote = state.schoolInvite?.school ? `<div class="locked-note">邀请码已识别：${escapeHtml(state.schoolInvite.school.name)}</div>` : (state.schoolInvite?.error ? `<div class="locked-note">邀请码不可用：${escapeHtml(state.schoolInvite.error)}</div>` : '');
  const schoolOptions = schoolMode && mode === 'register'
    ? (state.schools.length ? `${inviteNote}<label>选择校园<select name="schoolId" required><option value="">请选择管理员创建的校园</option>${state.schools.map(s => `<option value="${escapeAttr(s.id)}" ${String(s.id) === String(invitedSchoolId) ? 'selected' : ''}>${escapeHtml(s.name)}${s.city ? ' · ' + escapeHtml(s.city) : ''}</option>`).join('')}</select></label>${state.schoolInvite?.inviteCode ? `<input type="hidden" name="inviteCode" value="${escapeAttr(state.schoolInvite.inviteCode)}">` : ''}` : '<div class="locked-note">暂无可加入校园，请联系管理员</div>')
    : '';
  // NG v1: 注册改为 手机号 + 密码×2 + 年龄/年级 + 可选邀请码（红字警告手机号不可乱填）
  // 登录改为 手机号 + 密码。username 降级为昵称（后端默认生成，可在个人资料修改）。
  // v1.5.0 许斌+叶澜（代理系统前端）：新增 4 级行政区划联动 select + 代理邀请码 input
  //   - 省级必选 / 市级必选 / 区+县可不选（直辖市只省+市）
  //   - 来源 china-regions.json（boot 时 prefetchRegions 缓存到 state.regionsCache）
  //   - 代理邀请码字段名 agentInviteCode（与原"校园邀请码 inviteCode"区分，错填只 toast 不拦截）
  //   - v1.7.2 陆衡：提交统一走 /api/register（已并入 username + 返佣绑定，register-with-invite 已删）
  const registerFields = mode === 'register' ? `
      <label>手机号<input name="phone" type="tel" required pattern="1[3-9][0-9]{9}" maxlength="11" inputmode="numeric" placeholder="11 位手机号" autocomplete="username"></label>
      <label>用户名<input name="username" type="text" required minlength="2" maxlength="20" placeholder="2-20 位，中英文/数字/下划线" autocomplete="off"></label>
      <label>密码<input name="password" type="password" required minlength="6" maxlength="64" placeholder="密码（至少 6 位）" autocomplete="new-password"></label>
      <label>再次输入密码<input name="passwordConfirm" type="password" required minlength="6" maxlength="64" placeholder="再次输入密码" autocomplete="new-password"></label>
      <div class="form-row"><label>年龄<input name="age" type="number" min="0" max="120" value="9" placeholder="0-120 岁"></label><label>年级<select name="grade">${Object.keys(GRADE_LABELS).map(v => `<option value="${v}"${Number(v) === 3 ? ' selected' : ''}>${GRADE_LABELS[v]}</option>`).join('')}</select></label></div>
      <input name="goal" placeholder="学习目标，例如：提高数学应用题">
      <fieldset class="region-fieldset"><legend>所在地区（用于推荐本地代理与服务）</legend><div id="authRegionPicker"><div class="region-loading">行政区划加载中…</div></div></fieldset>
      <label class="agent-invite-field"><span>🎁 邀请码（可选 · 填写后，邀请人将获得你消费金额 5% 的返佣）</span><input name="agentInviteCode" maxlength="32" placeholder="填写好友/代理的邀请码" autocomplete="off" style="text-transform:uppercase"></label>
      ${schoolOptions}
      <!-- v1.7.x 许斌（权限改造）：删校园邀请码 input（后端注册不再消费 inviteCode）。agentInviteCode 返佣码保留。 -->
      <p class="reg-warning">⚠️ 手机号码用于以后认证及账号找回，请勿乱填</p>
      <!-- v1.4.26 许斌（iOS 合规 P0）：注册必须明示勾选协议同意 —— Apple App Store 与 GDPR 通用要求。
           复选框未勾时禁止提交；勾选状态在 onsubmit 时再校验一遍（双保险）。 -->
      <label class="reg-agreement" style="display:flex;align-items:flex-start;gap:8px;font-size:13px;color:var(--pp-muted);margin-top:4px;line-height:1.5;cursor:pointer">
        <input type="checkbox" name="agreement" required style="margin-top:3px;flex:none;width:16px;height:16px;cursor:pointer">
        <span>我已阅读并同意
          <a href="/terms" target="_blank" rel="noopener noreferrer" style="color:var(--pp-brand-2,#ec4899);text-decoration:underline">《用户协议》</a>
          与
          <a href="/privacy" target="_blank" rel="noopener noreferrer" style="color:var(--pp-brand-2,#ec4899);text-decoration:underline">《隐私政策》</a>
          ；若我未满 14 周岁，已获得监护人同意。
        </span>
      </label>` : '';
  const loginFields = mode === 'login' ? `
      <label>手机号<input name="phone" type="tel" required pattern="1[3-9][0-9]{9}" maxlength="11" inputmode="numeric" placeholder="11 位手机号" autocomplete="username"></label>
      <label>密码<input name="password" type="password" required placeholder="密码" autocomplete="current-password"></label>` : '';
  $('#authView').innerHTML = `<div class="auth-shell">
    <div class="auth-hero">
      <img src="/assets/ui/spirit-logo.svg" alt="Qwish 精灵徽记" class="auth-logo">
      <span class="eyebrow">Local-first · 16-bit companion</span>
      <h1>${schoolMode ? '校园注册/加入校园' : (mode === 'login' ? '欢迎回到校园宠物-Qwish' : '创建你的训练师档案')}</h1>
      <p>${schoolMode ? '仅校园用户在此选择已启用校园加入；普通社会用户请回到首页注册。' : '干净、轻量、像 iOS App 一样顺手；普通注册不会要求选择校园。校园用户请访问 /school。'}</p>
    </div>
    <form id="authForm" class="auth-form">${loginFields}${registerFields}<button class="primary" ${schoolMode && mode === 'register' && !state.schools.length ? 'disabled' : ''}>${mode === 'login' ? '登录乐园' : (schoolMode ? '加入校园并开始冒险' : '开始冒险')}</button><button type="button" class="switch" id="switchMode">${schoolMode ? '返回普通入口' : (mode === 'login' ? '没有账号？注册' : '已有账号？登录')}</button>${mode === 'login' ? `<div class="oauth-buttons" style="margin-top:16px"><button type="button" disabled title="v1.1 上线"><span>QQ 登录</span><small>即将上线</small></button><button type="button" disabled title="v1.1 上线"><span>微信登录</span><small>即将上线</small></button></div>` : ''}<div id="authError" class="auth-error" role="status" aria-live="polite"></div></form>
  </div>`;
  $('#switchMode').onclick = () => { if (schoolMode) location.href = '/'; else renderAuth(mode === 'login' ? 'register' : 'login'); };

  // v1.5.0 许斌+叶澜（代理系统前端）：注册页挂 4 级联动 picker
  // 异步加载 china-regions.json（boot 时已预热到 state.regionsCache）。失败保留 UI 但不强制（fieldset 仅在 mode=register 渲染）。
  if (mode === 'register') {
    (async () => {
      try {
        await prefetchRegions();
        const pickerBox = document.getElementById('authRegionPicker');
        if (pickerBox && state.regionsCache && state.regionsCache.length) {
          state._authRegionSel = {};
          buildRegionPicker(pickerBox, { required: true, includeCounty: true, onChange: sel => { state._authRegionSel = sel; } });
        } else if (pickerBox) {
          pickerBox.innerHTML = '<div class="region-loading">行政区划加载失败，注册时可暂时跳过；登录后可在个人中心补填。</div>';
        }
      } catch (err) { console.warn('[auth-region-picker] failed:', err); }
    })();
  }

  $('#authForm').onsubmit = async e => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    // 前端校验：手机号格式（11 位中国大陆手机号）
    if (!/^1[3-9]\d{9}$/.test(data.phone || '')) {
      const msg = '请输入正确的 11 位手机号';
      try { window.ppToast(msg, 'error'); } catch {}
      $('#authError').textContent = msg;
      return;
    }
    if (mode === 'register') {
      // 前端校验：两次密码一致
      if (data.password !== data.passwordConfirm) {
        const msg = '两次密码不一致';
        try { window.ppToast(msg, 'error'); } catch {}
        $('#authError').textContent = msg;
        return;
      }
      // v1.7.2 陆衡（合并注册接口）：用户名 2-20 位，仅中英文/数字/下划线（与后端 /api/register 规则一致）
      const unameVal = (data.username || '').trim();
      if (!/^[A-Za-z0-9_一-龥]{2,20}$/.test(unameVal)) {
        const msg = '用户名需 2-20 位，仅限中英文/数字/下划线';
        try { window.ppToast(msg, 'error'); } catch {}
        $('#authError').textContent = msg;
        return;
      }
      // v1.4.26 许斌（iOS 合规 P0）：协议勾选双保险（required 已挡一次，这里再 JS 校验防绕过）
      if (!data.agreement) {
        const msg = '请阅读并勾选同意《用户协议》《隐私政策》';
        try { window.ppToast(msg, 'error'); } catch {}
        $('#authError').textContent = msg;
        return;
      }
      // v1.5.0 许斌+叶澜（代理系统前端）：注册必填省+市，区/县可选（直辖市可只省+市）
      const rsel = state._authRegionSel || {};
      if (!rsel.provinceCode) {
        const msg = '请选择所在省份';
        try { window.ppToast(msg, 'error'); } catch {}
        $('#authError').textContent = msg;
        return;
      }
      if (!rsel.cityCode) {
        const msg = '请选择所在城市';
        try { window.ppToast(msg, 'error'); } catch {}
        $('#authError').textContent = msg;
        return;
      }
      try {
        const registerBody = {
          phone: data.phone,
          username: unameVal,
          password: data.password,
          passwordConfirm: data.passwordConfirm,
          age: Number(data.age) || 9,
          grade: Number(data.grade) || 3,
          goal: data.goal || undefined,
          // v1.7.x 许斌（权限改造）：删 inviteCode 组装（后端注册不再消费）。
          // v1.5.0：4 级行政区划 + 代理邀请码
          provinceCode: rsel.provinceCode || undefined,
          provinceName: rsel.provinceName || undefined,
          cityCode: rsel.cityCode || undefined,
          cityName: rsel.cityName || undefined,
          districtCode: rsel.districtCode || undefined,
          districtName: rsel.districtName || undefined,
          countyCode: rsel.countyCode || undefined,
          countyName: rsel.countyName || undefined,
          agentInviteCode: (data.agentInviteCode || '').trim().toUpperCase() || undefined,
        };
        if (schoolMode && data.schoolId) registerBody.schoolId = data.schoolId;
        // v1.7.2 陆衡（合并注册接口）：统一走 /api/register（已并入 username + 返佣绑定，原 register-with-invite 已删）。
        // 沈喆后端契约：邀请码校验失败时仍允许注册，仅 toast 提示；后端回 inviteAccepted:false。
        const reg = await api('/api/register', { method: 'POST', body: JSON.stringify(registerBody) });
        if (reg && reg.inviteAccepted === false && registerBody.agentInviteCode) {
          try { window.ppToast('邀请码无效，已忽略（仍可继续注册）', 'warning'); } catch {}
        } else if (reg && reg.inviteAccepted === true) {
          try { window.ppToast('🎁 邀请码已绑定，首单将获返现', 'success'); } catch {}
        }
        try { window.ppToast('注册成功，正在登录', 'success'); } catch {}
        // 注册后自动登录 + 跳首页（render() 会根据 state.user 切到 home）
        const res = await api('/api/login', { method: 'POST', body: JSON.stringify({ phone: data.phone, password: data.password }) });
        state.user = res.user;
        state.view = 'home';
        try { startPlayPulse(); } catch {}
        render();
        hydrateRuntimeData({ rerender: true });
      } catch (err) { $('#authError').textContent = err.message; }
    } else {
      try {
        const res = await api('/api/login', { method: 'POST', body: JSON.stringify({ phone: data.phone, password: data.password }) });
        state.user = res.user;
        try { startPlayPulse(); } catch {}
        render();
        hydrateRuntimeData({ rerender: true });
      } catch (err) { $('#authError').textContent = err.message; }
    }
  };
}

function renderViews() {
  if (!state.user) return renderAuth('login');
  // 注册后未完成绑定 → 强制进入绑定流程（NG v1 多角色扩展）
  if (state.user.bound === false && state.view !== 'binding') {
    state.view = 'binding';
  }
  // Bug 27：切走 wild view 时取消 4s 延迟 re-render，防止 timer fire 时把别的 view 误改。
  if (state.view !== 'wild') { try { clearBattleResultTimer(); } catch {} }
  if (state.view !== 'shop' || state.shopTab !== 'equipment') {
    try { if (equipmentShopArmoryCleanup) equipmentShopArmoryCleanup(); } catch {}
    equipmentShopArmoryCleanup = null;
    try { if (equipmentShopFxCleanup) equipmentShopFxCleanup(); } catch {}
    equipmentShopFxCleanup = null;
  }
  applyUserMode();
  $('#authView').classList.add('hide');
  $$('nav button').forEach(b => {
    const isActive = b.dataset.view === state.view;
    b.classList.toggle('active', isActive);
    if (isActive) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  $$('.view').forEach(v => v.classList.add('hide'));
  // 陆衡 v1.5 修复（2026-05-23）：state.view='creatures-preview' 时直接拼接会找
  // #creatures-previewView，但实际 DOM id 是 #creaturesPreviewView（camelCase）。
  // 先尝试 camelCase，再回退原拼接（兼容 teacher-studentView 这种直拼 id）。
  const viewIdCamel = state.view.replace(/-([a-z])/g, (_, c) => c.toUpperCase()) + 'View';
  const targetView = $('#' + viewIdCamel) || $('#' + state.view + 'View');
  if (targetView) targetView.classList.remove('hide');
  renderUser();
  // 陆衡 2026-05-24（Bug 26）：renderXxx 内 innerHTML 巨模板字符串若任一字段炸（如
  // state.user.daily 结构异常），直接异常上抛会让整个 renderViews 后续不执行；用户
  // 看到 main 黑屏 + 侧栏点击无反应。统一 try wrap，单 view 失败只影响自己。
  const safeRender = (fn, label) => {
    const showErr = (e) => {
      console.warn('[render] ' + label + ' failed:', e);
      const v = targetView;
      if (v) v.innerHTML = `<div class="card"><div class="locked-note">视图渲染失败：${escapeHtml(e.message || String(e))}</div></div>`;
    };
    try {
      const ret = fn();
      // async 视图（renderDungeon/renderChat/renderFriends 等）返回 promise，同步 try 抓不到其 reject，
      // 否则 await 出错时视图静默留白、要强刷才好（NG 2026-06-02 学习副本）。挂 .catch 兜底显式报错。
      if (ret && typeof ret.then === 'function') ret.catch(showErr);
    } catch (e) { showErr(e); }
  };
  if (state.view === 'binding') safeRender(renderBinding, 'binding');
  if (state.view === 'guardian') safeRender(renderGuardian, 'guardian');
  if (state.view === 'home') safeRender(renderHome, 'home');
  if (state.view === 'warehouse') safeRender(renderWarehouse, 'warehouse');
  if (state.view === 'bag') safeRender(renderBag, 'bag');
  if (state.view === 'wild') safeRender(renderWild, 'wild');
  if (state.view === 'pokedex') safeRender(renderPokedex, 'pokedex');
  if (state.view === 'training') safeRender(renderTraining, 'training');
  if (state.view === 'wrongbook') safeRender(renderWrongbook, 'wrongbook');
  if (state.view === 'daily') safeRender(renderDaily, 'daily');
  if (state.view === 'dungeon') safeRender(renderDungeon, 'dungeon');
  if (state.view === 'chat') safeRender(renderChat, 'chat');
  if (state.view === 'friends') safeRender(renderFriends, 'friends');
  if (state.view === 'shop') safeRender(renderShop, 'shop');
  // 陆衡 v1.5 防御（2026-05-23）：renderCreaturesPreview 历史上有 state.creatures
  // undefined / api 失败导致 main 空白的回归，外层 try/catch 兜底 + 友好提示。
  // v1.4.9 林墨（NG P0 排行榜不显示 真根因修）：删除 state.view='leaderboard' 分支。
  // 排行榜从 v1.3.2 起已挪进 #knowledgeLadderView 子 tab，nav 没 data-view="leaderboard"，
  // 这条分支永远进不来；留着只会让 renderLeaderboard 写进同 id 的死 section（见 index.html 注释）。
  // 柯林 v1.3.0：DeepSeek 知识天梯前端入口（仅周六开放，平日显示倒计时）
  if (state.view === 'knowledge-ladder') safeRender(renderKnowledgeLadder, 'knowledge-ladder');
  // v1.5.0 许斌+叶澜（代理系统前端）：钱包/邀请/代理后台 3 个 view
  if (state.view === 'wallet') safeRender(renderWalletView, 'wallet');
  if (state.view === 'invite') safeRender(renderInviteView, 'invite');
  if (state.view === 'agent-dash') safeRender(renderAgentDashView, 'agent-dash');
  // v1.6.1 许斌（NG 指令）：creatures-preview tab 已删，老 hash/书签 fallback 到 pokedex，避免空白页/报错。
  if (state.view === 'creatures-preview') {
    state.view = 'pokedex';
    safeRender(renderPokedex, 'pokedex');
  }
  if (state.view === 'teacher') renderTeacherDashboard();
  if (state.view === 'teacher-student') renderTeacherStudent(state.teacherSelectedStudentId);
  if (state.view === 'homeroom') renderHomeroomDashboard();
  if (state.view === 'homeroom-student') renderHomeroomStudent(state.homeroomSelectedStudentId);
  if (state.view === 'principal') renderPrincipalDashboard();
  if (state.view === 'bureau') renderBureauDashboard();
  // 许斌 防御性兜底：老 db.json 缺字段（如 creatures）会让 maybeInject 抛错，
  // 不包 try/catch 的话整个 renderHome 后续都被堵死，main 区空白 + 侧栏点击没反应。
  if (state.view === 'home') { try { maybeInjectTeacherEntry(); } catch (e) { console.warn('[maybeInject] failed:', e); } }
  if (state.view === 'home') { try { maybeInjectGuardianEntry(); } catch (e) { console.warn('[maybeInject] failed:', e); } }
  if (state.view === 'home') { try { maybeInjectSchoolRoleStub(); } catch (e) { console.warn('[maybeInject] failed:', e); } }
  if (state.view === 'home') { try { maybeInjectShopEntry(); } catch (e) { console.warn('[maybeInject] failed:', e); } }
  if (state.view === 'home') { try { maybeInjectStudentJoinClass(); } catch (e) { console.warn('[maybeInject] failed:', e); } }
  // v1.6.1 许斌（NG 删 tab 指令）：maybeInjectCreaturesPreviewEntry 已整段删除，对应首页入口卡片不再注入。
  bindViewLinks();
}

function bindViewLinks(root = document) {
  root.querySelectorAll('[data-go-view]').forEach(b => b.onclick = () => { state.view = b.dataset.goView; renderViews(); });
}

// ===== 新用户欢迎卡（许斌 任务 B - 简化版本） =====
// 决策：先用首页顶部欢迎卡兜底，避免在 ~1900 行 app.js 中再加 modal overlay 控制流，降低上线风险。
// 触发条件：state.user.createdAt 在 24 小时内 + 用户未点过"我已了解"（写入 localStorage）。
// Phase B 可演化为多步 overlay（state.onboardingStep / openStarterBall 引导 / 学习入口高亮）。
function shouldShowOnboardingCard() {
  try {
    if (!state.user || !state.user.createdAt) return false;
    // NG 2026-05-23：按 user.id 隔离，避免一个账号 dismiss 后所有账号都不显示
    if (localStorage.getItem('petParadise.onboarding.dismissed.v1.' + state.user.id) === '1') return false;
    const created = new Date(state.user.createdAt).getTime();
    if (!Number.isFinite(created)) return false;
    return Date.now() - created < 24 * 60 * 60 * 1000;
  } catch { return false; }
}
function onboardingCardHtml() {
  if (!shouldShowOnboardingCard()) return '';
  const canOpen = !state.user.openedStarterBall;
  const step1 = canOpen
    ? '点击 <b>开启新手召唤胶囊</b>，领取第一只伙伴 + 背包道具。'
    : '<s>新手召唤胶囊</s> 已完成 ✓';
  // NG 2026-05-23：删跳过按钮；开启后主按钮变 "去精灵仓库"
  const primaryText = canOpen ? '开启新手召唤胶囊' : '去精灵仓库';
  const primaryView = canOpen ? '' : 'warehouse';  // canOpen 时不走 data-go-view，由 onclick 调 openStarterBallNow
  return `<section class="card pp-onboarding-card" aria-label="新手欢迎引导">
    <div class="pp-onboarding-head">
      <span class="eyebrow">Welcome aboard</span>
      <h2>欢迎来到校园宠物-Qwish，${escapeHtml(state.user.username)}！</h2>
    </div>
    <ol class="pp-onboarding-steps">
      <li>${step1}</li>
      <li>到 <b>学习训练</b> 完成今日 10 题，让伙伴升级。</li>
      <li>累计正确 8 题，解锁<b>每日奖励</b>（经验糖 + 超级捕捉卡）。</li>
    </ol>
    <div class="pp-onboarding-actions">
      <button type="button" class="primary" ${primaryView ? `data-go-view="${primaryView}"` : ''} id="onboardingPrimary">${primaryText}</button>
    </div>
  </section>`;
}
// 沈喆 2026-05-23：图鉴 fallback。v1.8.1 起详情主图优先 WebP sheet + OGG 叫声，GIF 只作离线源素材。
// 资源路径约定（见 docs/CREATURE_ASSETS.md）：
//   /assets/creatures/{id}.png          列表卡片用（必需）
//   /assets/creatures/sheets/{id}.webp  详情/战斗主图（由 /data/creature-animations.json 索引）
//   /assets/creatures/cry/{id}.ogg      详情叫声（正式路径，可选）
// 四段式 fallback（data-fb 状态机，兼容历史 anim/gif 源但当前运行时不再主动引用）：
//   初始 src（调用方设置，通常是 png）
//   → 若历史 src 是 gif/anim/，onerror 第 1 次：fallback 到 png
//   → onerror 第 2 次：fallback 到 svg
//   → onerror 第 3 次：内联占位 SVG（含 #编号 + "图标加载中"）
// 列表卡片和详情均以 WebP sheet / PNG 为主；GIF 只作离线源。
window.creatureImgFallback = function (img) {
  if (!img) return;
  const cid = img.dataset.cid || '';
  const step = img.dataset.fb || '';
  if (!step) {
    // 初次失败：判断当前 src 是 gif/anim 还是 png，决定下一段
    const src = img.getAttribute('src') || '';
    if (/\/(?:anim|gif)\//.test(src) || /\.gif(\?|$)/i.test(src)) {
      img.dataset.fb = 'png';
      img.src = '/assets/creatures/' + encodeURIComponent(cid) + '.png';
      return;
    }
    // 初始就是 png（列表卡片），直接进 svg 段
    img.dataset.fb = 'svg';
    img.src = '/assets/creatures/' + encodeURIComponent(cid) + '.svg';
    return;
  }
  if (step === 'png') {
    img.dataset.fb = 'svg';
    img.src = '/assets/creatures/' + encodeURIComponent(cid) + '.svg';
    return;
  }
  if (step === 'svg') {
    img.dataset.fb = 'placeholder';
    const safeId = String(cid).replace(/[<>"'&]/g, '');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
      + '<rect width="64" height="64" rx="6" fill="#ececec"/>'
      + '<text x="32" y="28" text-anchor="middle" font-size="11" font-family="sans-serif" fill="#888">#' + safeId + '</text>'
      + '<text x="32" y="44" text-anchor="middle" font-size="7" font-family="sans-serif" fill="#aaa">图标加载中</text>'
      + '</svg>';
    img.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
    return;
  }
  img.onerror = null;
};

// 许斌 2026-05-23：抽顶层 helper，让 onboardingPrimary 和 #openBall 共享同一段开球逻辑，
// 避免 onboardingPrimary 走 ball.click() 代理时因 #openBall 不存在/未渲染而失效。
// 叶澜 a11y P1（2026-05-24）：全局 polite live region，开球结算 / 重要 toast 复用。
// 避免每次新建 node 让屏阅器丢失 announcement 上下文。
function ensureGlobalLiveRegion() {
  let el = document.getElementById('ppGlobalLive');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'ppGlobalLive';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.setAttribute('aria-atomic', 'true');
  el.style.cssText = 'position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0;';
  document.body.appendChild(el);
  return el;
}
function ppAnnounce(text) {
  try {
    const el = ensureGlobalLiveRegion();
    // 同字符串连发不触发屏阅器，先清空再写入
    el.textContent = '';
    setTimeout(() => { try { el.textContent = String(text || ''); } catch {} }, 30);
  } catch {}
}

async function openStarterBallNow() {
  const btn = document.getElementById('openBall');
  const ball = document.getElementById('starterBallSprite');
  const card = document.getElementById('starterBallCard');
  const resultEl = document.getElementById('openResult');
  const can = !state.user.openedStarterBall;
  try {
    if (btn) { btn.disabled = true; btn.textContent = '开球中…'; }
    card?.classList.add('opening');
    ball?.classList.add('opening');
    if (resultEl) resultEl.innerHTML = '<div class="toast rpg-toast pending">召唤胶囊开始发光……</div>';
    const r = await api('/api/open-ball', { method: 'POST' });
    state.user = r.user;
    if (btn) btn.textContent = '新手召唤胶囊已开启';
    // v1.6.0 许斌（NG 版权清洗 - 前端）：fallback /assets/pokemon/* → /assets/creatures/{id}.png（陆衡 compat shape 提供 sprites.icon=/assets/creatures/{id}.png）
    // v1.6.3 许斌（NG P0 Proxy 兜底 audit）：r.pokemon 防 partial shape（>120 老 ID 旧路径）
    const newName = r.pokemon?.displayName || r.pokemon?.name || '新伙伴';
    const newRewardCount = Array.isArray(r.rewards) ? r.rewards.length : 0;
    const rewardSprite = creatureSpritePlayerHtml(r.pokemon || {}, { alt: newName, className: 'reward-creature-animation' });
    if (resultEl) resultEl.innerHTML = `<div class="toast rpg-toast reward-pop"><small>PARTNER GET!</small><h2>获得 ${escapeHtml(newName)}！</h2>${rewardSprite}<p>同时获得 <b>${escapeHtml(String(newRewardCount))}</b> 种背包资产。</p><button class="primary" id="goWarehouse">查看伙伴</button></div>`;
    // 叶澜 a11y P1：开球结算播报到全局 polite live region，屏幕阅读器可即时获知结果。
    ppAnnounce(`恭喜获得${newName}！同时获得 ${newRewardCount} 种背包道具。`);
    const goBtn = document.getElementById('goWarehouse');
    if (goBtn) goBtn.onclick = () => { state.view = 'warehouse'; renderViews(); };
  } catch (e) {
    if (btn) {
      btn.disabled = !can;
      btn.textContent = can ? '开启新手召唤胶囊' : '新手召唤胶囊已开启';
    }
    if (resultEl) resultEl.innerHTML = `<div class="toast error-note">${escapeHtml(e.message)}</div>`;
  } finally {
    card?.classList.remove('opening');
    ball?.classList.remove('opening');
  }
}

function bindOnboardingCard() {
  // NG 2026-05-23：跳过按钮已删；onboardingPrimary 两种状态：
  //   canOpen=true (未开球) → onclick 调 openStarterBallNow 直接开球
  //   canOpen=false (已开球) → data-go-view="warehouse"，由 bindViewLinks 自动跳仓库
  const primary = document.getElementById('onboardingPrimary');
  if (primary && !state.user.openedStarterBall) {
    primary.onclick = (ev) => {
      ev.preventDefault();
      const ball = document.getElementById('openBall');
      if (ball) ball.scrollIntoView({ behavior: 'smooth', block: 'center' });
      openStarterBallNow();
    };
  }
}

function renderHome() {
  const can = !state.user.openedStarterBall;
  const partners = ownedPokemon();
  const activePartner = partners.find(p => p.active) || partners[0];
  const displayPartners = partners.slice(0, 3);
  const partnerSprites = displayPartners.length
    // v1.6.0 许斌（NG 版权清洗 - 前端）：fallback /assets/pokemon/* → /assets/creatures/{id}.png + 全 img 加 onerror 兜底 spirit-logo.svg
    ? displayPartners.map(p => creatureSpritePlayerHtml(p, { className: 'home-showcase-creature' })).join('')
    : '<img id="starterBallSprite" class="pokeball-big home-stage-ball" src="/assets/ui/spirit-logo.svg" alt="等待开启的新手召唤胶囊">';
  const weatherOptions = [
    { key: 'sunny', icon: '☀️', text: '晴朗' },
    { key: 'cloudy', icon: '☁️', text: '多云' },
    { key: 'rainy', icon: '🌧️', text: '小雨' },
  ];
  const weather = weatherOptions[(new Date().getDate() + Number(state.user.id || 0)) % weatherOptions.length];
  const today = gameDayKey();
  const rawDaily = state.user.daily || {};
  const daily = rawDaily.date === today ? rawDaily : { date: today, answered: 0, correct: 0, claimed: false };
  const dailyGoals = { answered: 10, correct: 8 };
  const answeredPct = Math.min(100, Math.round((daily.answered || 0) / dailyGoals.answered * 100));
  const correctPct = Math.min(100, Math.round((daily.correct || 0) / dailyGoals.correct * 100));
  const learning = state.user.learning || {};
  const accuracy = learning.totalAnswered ? Math.round((learning.correctAnswered || 0) / learning.totalAnswered * 100) : 0;
  const rec = state.user.learningRecommendations;
  const nextSubject = rec?.subjectName || subjectLabel(rec?.recommendedSubject || 'math');
  const nextAction = rec?.nextActions?.[0] || '完成 5 题训练，让伙伴获得经验';
  const goal = state.user.profile?.goal || '培养学习习惯';
  const bagCount = (state.user.bag || []).reduce((sum, item) => sum + Number(item.qty || 0), 0);
  const achievements = state.user.achievements || [];
  const unlockedAchievements = achievements.filter(a => a.unlocked);
  const partnerName = activePartner ? (activePartner.displayName || activePartner.nickname || activePartner.name || '伙伴') : '等待开启的伙伴';
  const partnerLevel = activePartner ? `Lv.${escapeHtml(activePartner.level || 1)}` : '未加入';
  const partnerTypes = activePartner?.types?.length ? typeTags(activePartner.types) : '<div class="types"><span class="type">伙伴岛</span></div>';
  const partnerBoosts = activePartner ? typeBoostText(activePartner.types || []) : [];
  $('#homeView').innerHTML = `${onboardingCardHtml()}<div class="home-dashboard" aria-label="今日冒险仪表盘"><section class="card home-today-card"><span class="eyebrow">Today Adventure</span><h1>${escapeHtml(state.user.username)}，今天和伙伴上岛</h1><p>今日目标：${escapeHtml(goal)}。先完成学习，再去草地区域探索和捕捉。</p><div class="home-metrics"><div><span>答题目标</span><b>${escapeHtml(String(daily.answered || 0))}/${dailyGoals.answered}</b><i><em style="width:${answeredPct}%"></em></i></div><div><span>正确目标</span><b>${escapeHtml(String(daily.correct || 0))}/${dailyGoals.correct}</b><i><em style="width:${correctPct}%"></em></i></div><div><span>正确率</span><b>${escapeHtml(String(accuracy))}%</b><small>${escapeHtml(String(learning.correctAnswered || 0))}/${escapeHtml(String(learning.totalAnswered || 0))} 题</small></div></div><div class="home-primary-actions" aria-label="今日核心入口"><button type="button" class="primary" data-go-view="training">继续学习</button><button type="button" data-go-view="wild">探索/捕捉</button><button type="button" data-go-view="warehouse">查看伙伴</button><button id="openBall" type="button" class="starter-open" ${can ? '' : 'disabled'} aria-describedby="openResult">${can ? '开启新手召唤胶囊' : '新手召唤胶囊已开启'}</button></div></section><section class="card home-companion-card ball-card" id="starterBallCard"><div class="starter-showcase weather-${escapeAttr(weather.key)}" aria-label="${escapeAttr(weather.text)}像素伙伴舞台"><span class="weather-badge">${escapeHtml(weather.icon)} ${escapeHtml(weather.text)}</span><div class="showcase-weather"></div><div class="showcase-partners">${partnerSprites}</div><div class="showcase-ground"></div></div><div class="home-partner-copy"><span class="eyebrow">当前伙伴</span><h2>${escapeHtml(partnerName)} <small>${partnerLevel}</small></h2>${partnerTypes}<p>${activePartner ? `亲密度 ${escapeHtml(String(activePartner.friendship || 0))} · 经验 ${escapeHtml(String(activePartner.exp || 0))}` : '开启后会自动加入伙伴，并保留原有新手奖励流程。'}</p>${partnerBoosts.length ? `<small>${partnerBoosts.map(b => escapeHtml(b)).join('；')}</small>` : '<small>伙伴类型会影响学习训练加成。</small>'}</div><div class="partner-mini-nav" aria-label="伙伴中心快速入口"><button type="button" data-go-view="warehouse">仓库<small>伙伴详情</small></button><button type="button" data-go-view="bag">背包<small>道具同排</small></button><button type="button" data-go-view="pokedex">图鉴<small>能力/徽章</small></button></div><div id="openResult" role="status" aria-live="polite"></div></section><section class="card home-explore-card"><span class="eyebrow">探索 / 捕捉</span><h2>去岛上找新伙伴</h2><p>使用现有本地精灵图鉴与野外遭遇系统，不新增后端。</p><div class="home-feature-grid"><button type="button" class="home-feature-tile" data-go-view="wild"><b>进入草地</b><small>PK 后选择捕捉卡牌</small></button><button type="button" class="home-feature-tile" data-go-view="pokedex"><b>查看图鉴</b><small>已载入 ${escapeHtml(String(state.pokedex.length))} 只本地精灵</small></button></div></section><section class="card home-rewards-card"><span class="eyebrow">奖励</span><h2>${daily.claimed ? '今日奖励已领取' : '今日奖励待完成'}</h2><p>完成 ${dailyGoals.answered} 题且答对 ${dailyGoals.correct} 题，可领取经验糖果M + 超级捕捉卡。</p><div class="home-mini-stats"><span>背包 <b>${escapeHtml(String(bagCount))}</b></span><span>徽章 <b>${escapeHtml(String(unlockedAchievements.length))}</b></span><span>伙伴 <b>${escapeHtml(String(partners.length))}</b></span></div>${compactAchievementBadgesHtml(achievements, 5)}<div class="home-primary-actions"><button type="button" data-go-view="daily">每日任务</button><button type="button" data-go-view="bag">背包奖励</button><button type="button" id="openMyCoinTx">金币明细</button></div></section><section class="card streak-tier-card" aria-label="连胜阶梯"><span class="eyebrow">Streak Challenge</span><h3>连胜挑战</h3><div class="streak-current">当前连胜：<b id="streakNum">${escapeHtml(String(learning.streak || 0))}</b> · 最佳 <b>${escapeHtml(String(learning.bestStreak || 0))}</b></div><div class="streak-tiers" id="streakTiers"><div class="locked-note">加载中…</div></div></section><section class="card signin-card" aria-label="每日签到"><span class="eyebrow">Daily Sign-in</span><h3>每日签到</h3><div class="signin-streak">连续签到：<b id="signinStreak">0</b> 天</div><div class="signin-days" id="signinDays"></div><button id="signinTodayBtn" class="primary" style="margin-top:12px" disabled>加载中…</button></section><section class="card home-progress-card" id="homeProgressCard" aria-label="学习进度可视化"><span class="eyebrow">Progress Visual</span><h2>学习进度速览</h2><div id="homeProgressInner" class="home-progress-inner"></div></section></div>`;
  $('#openBall').onclick = openStarterBallNow;
  try { renderHomeProgress(); } catch (err) { console.warn('[home-progress] render failed:', err); }
  try { bindOnboardingCard(); } catch (err) { console.warn('[onboarding-card] bind failed:', err); }
  // 许斌 v1.1：连胜阶梯 + 每日签到（韩明 /api/streak /api/signin）
  try { renderStreakTiers(); } catch (err) { console.warn('[streak-tiers] render failed:', err); }
  try { renderSigninCard(); } catch (err) { console.warn('[signin-card] render failed:', err); }
  const myCoinTxBtn = $('#openMyCoinTx');
  if (myCoinTxBtn) myCoinTxBtn.onclick = () => { renderMyCoinTransactions(); };
}

// 许斌 v1.1：连胜阶梯 UI（韩明 GET /api/streak/status · POST /api/streak/claim/:tier）
async function renderStreakTiers() {
  const box = $('#streakTiers');
  if (!box) return;
  try {
    const r = await api('/api/streak/status');
    const numEl = $('#streakNum');
    if (numEl) numEl.textContent = String(r.streak ?? 0);
    const tiers = Array.isArray(r.tiers) ? r.tiers : [];
    if (!tiers.length) {
      box.innerHTML = '<div class="locked-note">暂无连胜阶梯</div>';
      return;
    }
    box.innerHTML = tiers.map(t => {
      const items = Array.isArray(t.reward?.items) ? t.reward.items : [];
      const rewardText = items.map(i => `${itemZh(i.name)} × ${i.qty}`).join('、');
      const cls = t.claimed ? 'claimed' : (t.canClaim ? 'available' : 'locked');
      const btnText = t.claimed ? '已领取' : (t.canClaim ? '领取' : '加油');
      const disabled = (t.canClaim && !t.claimed) ? '' : 'disabled';
      return `<div class="streak-tier ${cls}">
        <div class="streak-tier-num">${escapeHtml(String(t.tier))} 连胜</div>
        <div class="streak-tier-reward">${escapeHtml(rewardText)}</div>
        <button class="streak-claim-btn" data-tier="${escapeAttr(String(t.tier))}" ${disabled}>${escapeHtml(btnText)}</button>
      </div>`;
    }).join('');
    $$('.streak-claim-btn').forEach(b => b.onclick = async () => {
      try {
        await api('/api/streak/claim/' + encodeURIComponent(b.dataset.tier), { method: 'POST' });
        window.ppToast(`${b.dataset.tier} 连胜奖励已领取！`, 'success');
        renderStreakTiers();
      } catch { /* api 已 toast */ }
    });
  } catch (err) {
    box.innerHTML = `<div class="locked-note">${escapeHtml(err.message || '加载失败')}</div>`;
  }
}

// 许斌 v1.1：7 天签到 UI（韩明 GET /api/signin/status · POST /api/signin/today）
async function renderSigninCard() {
  const daysBox = $('#signinDays');
  if (!daysBox) return;
  try {
    const r = await api('/api/signin/status');
    const streakEl = $('#signinStreak');
    if (streakEl) streakEl.textContent = String(r.streak ?? 0);
    const rewards = Array.isArray(r.rewards) ? r.rewards : [];
    const claimed = Array.isArray(r.claimed) ? r.claimed : [];
    daysBox.innerHTML = rewards.map((rw, i) => {
      const day = i + 1;
      const isClaimed = !!claimed[i];
      const isCurrent = day === Number(r.streak);
      const dayCls = isClaimed ? 'signin-day-claimed' : (isCurrent ? 'signin-day-current' : 'signin-day-future');
      const items = Array.isArray(rw?.items) ? rw.items : [];
      const itemTxt = items.map(it => `${itemZh(it.name)}×${it.qty}`).join(' ');
      return `<div class="signin-day ${dayCls}">
        <div class="signin-day-num">日 ${escapeHtml(String(day))}</div>
        <div class="signin-day-reward">${escapeHtml(itemTxt)}</div>
        ${isClaimed ? '<span class="signin-day-check">✓</span>' : ''}
      </div>`;
    }).join('');
    const btn = $('#signinTodayBtn');
    if (!btn) return;
    if (!r.canSignToday) {
      btn.textContent = '今日已签到';
      btn.disabled = true;
      btn.onclick = null;
    } else {
      btn.textContent = '立即签到';
      btn.disabled = false;
      btn.onclick = async () => {
        try {
          const out = await api('/api/signin/today', { method: 'POST' });
          window.ppToast(`签到成功！第 ${out.dayClaimed} 天奖励已发放`, 'success');
          renderSigninCard();
        } catch { /* toast */ }
      };
    }
  } catch (err) {
    // silent: 签到接口未就绪时不打扰用户
    const btn = $('#signinTodayBtn');
    if (btn) { btn.textContent = '签到暂不可用'; btn.disabled = true; }
    daysBox.innerHTML = `<div class="locked-note">${escapeHtml(err.message || '加载失败')}</div>`;
  }
}

// 许斌 v1.1：周末双倍 banner（韩明 GET /api/weekend/status）
async function showWeekendBannerIfApplicable() {
  try {
    const r = await api('/api/weekend/status');
    if (!r || !r.isWeekend) return;
    const bannerKey = `weekendBannerShown.${state.user?.id || 'anon'}`;
    let shown = false;
    try { shown = sessionStorage.getItem(bannerKey) === '1'; } catch {}
    if (shown) return;
    try { sessionStorage.setItem(bannerKey, '1'); } catch {}
    const banner = document.createElement('div');
    banner.className = 'weekend-banner';
    banner.setAttribute('role', 'status');
    banner.innerHTML = `🌟 ${escapeHtml(r.message || '周末双倍活动进行中')} <small>所有答题/战斗经验 × ${escapeHtml(String(r.multiplier || 2))}</small>`;
    document.body.appendChild(banner);
    setTimeout(() => { try { banner.remove(); } catch {} }, 5000);
  } catch { /* silent */ }
}

async function mountCanvasPetStage(root) {
  if (canvasPetStageCleanup) { canvasPetStageCleanup(); canvasPetStageCleanup = null; }
  if (!root || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  root.replaceChildren(canvas);
  let metrics = setupHiDpiCanvas(canvas, root, { fixedHeight: 180, maxDpr: 1.75 });
  if (!metrics.ctx) return;
  const sparks = Array.from({ length: 26 }, (_, i) => ({
    x: Math.random(),
    y: Math.random(),
    size: 2 + Math.random() * 3,
    speed: 0.26 + Math.random() * 0.42,
    color: ['#facc15', '#38bdf8', '#f472b6', '#67d7c4'][i % 4],
  }));
  let frame = 0;
  const startedAt = performance.now();
  const animate = now => {
    const { ctx, width, height } = metrics;
    if (!ctx) return;
    const t = (now - startedAt) / 1000;
    ctx.clearRect(0, 0, width, height);

    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, 'rgba(103,215,196,.16)');
    sky.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);

    for (const s of sparks) {
      const x = (s.x * width + Math.sin(t * s.speed + s.y * 8) * 18) % width;
      const y = ((s.y * height - t * s.speed * 32) % height + height) % height;
      ctx.globalAlpha = 0.38 + Math.sin(t * 2 + s.x * 10) * 0.18;
      ctx.fillStyle = s.color;
      drawCanvasStar(ctx, x, y, s.size, 4, t * 0.8);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const cx = width / 2;
    const cy = height * 0.54 + Math.sin(t * 2.2) * 8;
    const shadow = ctx.createRadialGradient(cx, height * 0.78, 8, cx, height * 0.78, width * 0.24);
    shadow.addColorStop(0, 'rgba(34,92,64,.28)');
    shadow.addColorStop(1, 'rgba(34,92,64,0)');
    ctx.fillStyle = shadow;
    ctx.beginPath();
    ctx.ellipse(cx, height * 0.78, width * 0.24, 18, 0, 0, Math.PI * 2);
    ctx.fill();

    const radius = Math.min(46, width * 0.13);
    const wobble = Math.sin(t * 1.4) * 0.07;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(wobble);
    const ballGrad = ctx.createRadialGradient(-radius * 0.32, -radius * 0.42, radius * 0.1, 0, 0, radius);
    ballGrad.addColorStop(0, '#ffffff');
    ballGrad.addColorStop(0.55, '#f8fafc');
    ballGrad.addColorStop(1, '#dbeafe');
    ctx.fillStyle = ballGrad;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(0, 0, radius, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#111827';
    ctx.fillRect(-radius, -3, radius * 2, 6);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    frame = requestAnimationFrame(animate);
  };
  frame = requestAnimationFrame(animate);
  const onResize = () => {
    metrics = setupHiDpiCanvas(canvas, root, { fixedHeight: 180, maxDpr: 1.75 });
  };
  window.addEventListener('resize', onResize, { passive: true });
  canvasPetStageCleanup = () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', onResize);
    root.replaceChildren();
  };
}

// v1.6.3 许斌+陆衡 hotfix（NG P0 "幽灵宝可梦 + .map of undefined"）：
// user.pokemon[] 老数据残留 21 条 >120 旧 pokemonId（v1.5 cleanup 还没真跑），
// state.pokedex 只有 1..120，find 返回 undefined → ...undefined 不报错但合并对象缺
// types/sprites/displayName，下游 typeTags(undefined).map 直接炸 + 卡片只剩宝可梦球图标。
// 与后端 _mapLegacyPokemonIdToCreatureId 对齐：((n-1)%120)+1 兜底到 creatures 池。
// 即便未来 cleanup 跑过，偶尔残留也能渲染出合理样子（共生映射），永不崩。
function _mapLegacyIdForOwned(id) {
  const n = Number(id);
  if (!Number.isFinite(n) || n <= 0) return 1;
  if (n >= 1 && n <= 120) return n;
  return ((n - 1) % 120) + 1;
}
function ownedPokemon() {
  const list = state.user?.pokemon;
  return (Array.isArray(list) ? list : []).map(o => {
    const wantId = Number(o.pokemonId);
    let dex = state.pokedex.find(p => p.id === wantId);
    if (!dex && wantId > 120) {
      // 老 ID 兜底：找映射后的 creature dex 行（保证 types/sprites/displayName 等都有）
      const mappedId = _mapLegacyIdForOwned(wantId);
      dex = state.pokedex.find(p => p.id === mappedId);
    }
    // v1.8 NG（仓库稀有度显示 common 但实际 rare）：rarity 以 creature/dex 真值为准。
    //   原 {...dex, ...o} 让用户实例 o 的旧 rarity 覆盖 dex 的真实稀有度 → 全显示 common。
    //   creature 的 rarity 是设计真相源（creatures.json / admin 编辑），优先用 dex.rarity。
    const merged = { ...(dex || {}), ...o };
    const badQuestionName = v => typeof v === 'string' && /^\?{2,}$/.test(v.trim());
    if (dex && badQuestionName(merged.displayName)) merged.displayName = dex.displayName || dex.name || merged.displayName;
    if (dex && badQuestionName(merged.name)) merged.name = dex.name || dex.displayName || merged.name;
    if (badQuestionName(merged.nickname)) merged.nickname = '';
    if (dex && dex.rarity) merged.rarity = dex.rarity;
    return merged;
  }).filter(p => p.id || p.pokemonId);
}

function expNeed(level){ return 80 + (level || 1) * 20; }
function expBar(p){ const pct = Math.min(100, Math.round((p.exp || 0) / expNeed(p.level || 1) * 100)); return `<div class="pet-progress"><span>Lv.${p.level || 1}</span><div class="bar"><i style="width:${pct}%"></i></div><small>${p.exp || 0}/${expNeed(p.level || 1)}</small></div>`; }

// v1.8 NG：精灵稀有度中文映射单一真相（普通/精良/稀有/史诗/传说，对应 common-legendary，传说最稀有）。
const CREATURE_RARITY_ZH = { common: '普通', uncommon: '精良', rare: '稀有', epic: '史诗', legendary: '传说', mythic: '神话' };
function creatureRarityLabel(r) { return CREATURE_RARITY_ZH[String(r || 'common').toLowerCase()] || String(r || 'common'); }
// 进化稀有度浮动（陆衡 2026-05-31，NG 需求）：前端有效稀有度计算（与后端 game-logic.shiftRarity 同逻辑）。
// 物种 rarity 是真相源（creatures.json）；用户实例携带 rarityShift（个体运气累加 delta）。
// 有效稀有度 = clamp(物种档位 + rarityShift) 在 [0, RARITY_ORDER_FRONT.length-1]，common 保底、legendary 封顶。
const RARITY_ORDER_FRONT = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
function shiftRarityFront(base, shift) {
  const i = RARITY_ORDER_FRONT.indexOf(String(base || 'common').toLowerCase());
  const baseIdx = i < 0 ? 0 : i;
  const delta = Number.isFinite(Number(shift)) ? Math.trunc(Number(shift)) : 0;
  const clamped = Math.max(0, Math.min(RARITY_ORDER_FRONT.length - 1, baseIdx + delta));
  return RARITY_ORDER_FRONT[clamped];
}

// 六星系统（ADR-six-star-system-2026-05-24，许斌）：
// stars 字段由 server 写入 pet 对象；这里只负责渲染。
// 0 颗时返回空串，保证未到顶 / 老用户视觉不被打扰。
function starRow(p) {
  const stars = Math.max(0, Math.min(6, Number(p?.stars || 0)));
  if (!stars) return '';
  const filled = '★'.repeat(stars);
  const max6 = stars === 6 ? ' is-max' : '';
  const ariaLabel = `${stars} 颗满进化星${stars === 6 ? '（满级）' : ''}`;
  return `<div class="pp-star-row${max6}" aria-label="${escapeAttr(ariaLabel)}" title="${escapeAttr(ariaLabel)}"><span class="pp-star-inner">${filled}</span></div>`;
}

function pokemonCard(p) {
  const isActive = !!p.active;
  const useBtn = p.instanceId
    ? `<button type="button" class="pp-use-btn ${isActive ? 'is-used' : 'primary'}" data-use-instance="${escapeAttr(p.instanceId)}" ${isActive ? 'disabled' : ''}>${isActive ? '已出战' : '出战'}</button>`
    : '';
  // v1.3.44 张策 PM hotfix（NG："仓库经常 Cannot read properties of undefined (reading 'icon')"）：
  // p.sprites 偶尔为 undefined（API 慢 / 进化变身瞬间 / 数据残缺），加可选链 + fallback icon 路径。
  // v1.6.0 许斌（NG 版权清洗 - 前端）：fallback /assets/pokemon/icons/ → /assets/creatures/{id}.png（陆衡 compat shape 已透明兜底）
  // v1.6.3 许斌（NG P0 "图标换成宝可梦球"）：>120 老 pokemonId 直查 /assets/creatures/{id}.png 必 404 → 走 onerror 兜底成宝可梦球。
  // 主动映射到 creature 池（((n-1)%120)+1），让 fallback 是合理的 creature 头像而不是泛 logo。
  const rawId = Number(p.id || p.pokemonId || 0);
  const iconId = rawId > 120 ? _mapLegacyIdForOwned(rawId) : rawId;
  const iconSrc = p.sprites?.icon || `/assets/creatures/${iconId || 0}.png`;
  // v1.4.23 韩明+陆衡（NG P0 1200/800 切换）：data-instance 标识真实实例 id，
  // 多只同 pokemonId 精灵的卡片可区分；selected 判定 + 点击 dispatch 都走 instanceId 才不会串档。
  const instAttr = p.instanceId ? ` data-instance="${escapeAttr(p.instanceId)}"` : '';
  const selectedMatch = state.selectedInstanceId
    ? state.selectedInstanceId === p.instanceId
    : state.selectedPokemonId === p.id;
  // v1.8 NG：仓库卡片展示稀有度徽章（rarity 来自 creatures 元数据；缺失兜底 common）。
  // 进化浮动（陆衡 2026-05-31）：拥有的实例携带 rarityShift（后端 normalizePet camelCase；MySQL hydrate 同名）。
  // 有效稀有度 = clamp(物种 rarity + rarityShift)，仓库是 owned 实例所以应用 shift；野外是物种遭遇不带 shift。
  const _rk = shiftRarityFront(p.rarity, Number(p.rarityShift ?? p.rarity_shift) || 0);
  const rarityBadge = `<span class="rarity-badge rarity-${escapeAttr(_rk)}">${escapeHtml(creatureRarityLabel(_rk))}</span>`;
  return `<div class="pokemon-card-wrap"><button type="button" class="card pokemon-card rarity-${escapeAttr(_rk)} ${selectedMatch ? 'selected' : ''} ${isActive ? 'is-active-pet' : ''}" data-id="${escapeAttr(p.id)}"${instAttr} aria-label="查看 ${escapeAttr(p.displayName)} 详情">${starRow(p)}<img src="${escapeAttr(iconSrc)}" alt="${escapeAttr(p.displayName || p.name || '伙伴')}" loading="lazy" decoding="async" data-fallback-src="/assets/ui/spirit-logo.svg"><div class="dexno">N° ${dex(p.id)}</div><h3>${escapeHtml(p.displayName || p.name || '未知伙伴')}</h3>${rarityBadge}${typeTags(p.types || [])}${expBar(p)}</button>${useBtn}</div>`;
}

function petSpeciesKey(p = {}) {
  return String(Number(p.pokemonId || p.id || 0));
}

function petStarLevel(p = {}) {
  return Math.max(0, Math.min(6, Math.trunc(Number(p.stars || 0))));
}

function synthesisCandidatesFor(p = {}) {
  const key = petSpeciesKey(p);
  const stars = petStarLevel(p);
  if (!p.instanceId || !key || stars >= 6) return [];
  return ownedPokemon().filter(candidate =>
    candidate.instanceId &&
    candidate.instanceId !== p.instanceId &&
    !candidate.active &&
    petSpeciesKey(candidate) === key &&
    petStarLevel(candidate) === stars
  );
}

function renderSynthesisSection(ownedRec = {}) {
  if (!ownedRec?.instanceId) return '';
  const stars = petStarLevel(ownedRec);
  const nextStars = Math.min(6, stars + 1);
  const candidates = synthesisCandidatesFor(ownedRec);
  const candidate = candidates[0] || null;
  const disabled = !candidate || stars >= 6;
  const title = stars >= 6 ? '已达 6 星上限' : `同宠升星：${stars}星 + ${stars}星 = ${nextStars}星`;
  const hint = stars >= 6
    ? '这只精灵已经满星。'
    : candidate
      ? `将消耗 1 只同种 ${stars} 星精灵，升星后回到 1 级，全属性加成提升到 +${nextStars * 10}。`
      : `需要另一只同种 ${stars} 星且未出战的精灵作为材料。`;
  return `
    <section class="synthesis-section" aria-label="升星合成">
      <div class="synthesis-copy">
        <b>${escapeHtml(title)}</b>
        <small>${escapeHtml(hint)}</small>
      </div>
      <button type="button" class="btn-synthesis" ${disabled ? 'disabled' : ''} data-app-action="synthesize-pokemon" data-synthesis-a="${escapeAttr(String(ownedRec.instanceId))}" data-synthesis-b="${escapeAttr(String(candidate?.instanceId || ''))}">
        <span class="icon" aria-hidden="true">★</span><span class="label">合成</span>
      </button>
    </section>`;
}

const ZODIAC_POKEMON_IDS_FRONT = [427, 428, 429, 430, 431, 432, 433, 434, 435, 436, 437, 438];
const ZODIAC_FUSION_REQUIRED_FRONT = [309, 351, 255, 387, 129, 189, 258, 339, 159, 168];

function renderZodiacFusionPanel(list = []) {
  const ownedReady = new Map();
  for (const requiredId of ZODIAC_FUSION_REQUIRED_FRONT) {
    const pet = list.find(p => Number(p.pokemonId || p.id) === requiredId && petStarLevel(p) >= 6 && !p.active);
    if (pet) ownedReady.set(requiredId, pet);
  }
  const ready = ownedReady.size === ZODIAC_FUSION_REQUIRED_FRONT.length;
  const missing = ZODIAC_FUSION_REQUIRED_FRONT
    .filter(id => !ownedReady.has(id))
    .map(id => state.pokedex.find(p => Number(p.id) === Number(id))?.displayName || `#${id}`);
  const options = ZODIAC_POKEMON_IDS_FRONT.map(id => {
    const p = state.pokedex.find(x => Number(x.id) === Number(id));
    return `<option value="${id}">${escapeHtml(p?.displayName || `生肖灵兽 #${id}`)}</option>`;
  }).join('');
  return `
    <section class="zodiac-fusion-panel" aria-label="生肖灵兽合成">
      <div class="zodiac-fusion-copy">
        <b>生肖灵兽合成</b>
        <small>${ready ? '已集齐 10 只指定终极 6 星精灵，可选择 1 只生肖灵兽合成。' : `还缺 ${missing.length} 只材料：${escapeHtml(missing.slice(0, 4).join('、'))}${missing.length > 4 ? '…' : ''}`}</small>
      </div>
      <div class="zodiac-fusion-controls">
        <select id="zodiacFusionSelect" ${ready ? '' : 'disabled'}>${options}</select>
        <button type="button" class="btn-zodiac-fusion" id="zodiacFusionBtn" ${ready ? '' : 'disabled'}>合成生肖</button>
      </div>
    </section>`;
}

function renderWarehouse() {
  const list = ownedPokemon();
  if (!list.length) {
    state.selectedPokemonId = null;
    state.selectedInstanceId = null;
    $('#warehouseView').innerHTML = `<div class="card"><h1>精灵伙伴仓库</h1><div class="pp-empty-state"><div class="pp-empty-icon" aria-hidden="true">🥚</div><div class="pp-empty-title">还没有伙伴在仓库里</div><div class="pp-empty-text">去首页开启新手召唤胶囊，第一只伙伴就会出现在这里。</div><button type="button" class="pp-empty-cta" data-go-view="home">回到首页</button></div></div>`;
    bindViewLinks($('#warehouseView'));
    return;
  }
  // v1.4.23 韩明+陆衡（NG P0 1200/800 切换）：selectedInstanceId 是真实唯一身份，
  // 多只同 pokemonId 共享 pokemonId 但 instanceId 唯一；优先用 instanceId 校验当前选中。
  const stillSelected = state.selectedInstanceId
    ? list.some(p => p.instanceId === state.selectedInstanceId)
    : (state.selectedPokemonId && list.some(p => p.id === state.selectedPokemonId));
  if (!stillSelected) {
    state.selectedPokemonId = list[0].id;
    state.selectedInstanceId = list[0].instanceId || null;
  }
  // v1.8 NG：仓库按稀有度筛选小按钮（CSS .wh-rarity-filters/.wh-rarity-filter 叶澜已落）。
  //   有效稀有度 = shiftRarityFront(物种 rarity + 实例 rarityShift)，与卡片右上角徽章同源（line 1553）。
  //   只渲染用户实际拥有的稀有度档（全部 + 有数量的档），点按 show/hide 卡片不整页重渲（保留右侧详情）。
  const _whRarityKey = (p) => shiftRarityFront(p.rarity, Number(p.rarityShift ?? p.rarity_shift) || 0);
  const _whRarityCounts = list.reduce((m, p) => { const k = _whRarityKey(p); m[k] = (m[k] || 0) + 1; return m; }, {});
  let _whFilter = state.warehouseRarityFilter || 'all';
  if (_whFilter !== 'all' && !_whRarityCounts[_whFilter]) _whFilter = 'all';   // 持久档已无对应精灵 → 退回全部
  state.warehouseRarityFilter = _whFilter;
  const _whFilterDefs = [['all', '全部', list.length], ...RARITY_ORDER_FRONT.filter(r => _whRarityCounts[r]).map(r => [r, creatureRarityLabel(r), _whRarityCounts[r]])];
  const rarityFilterBarHtml = _whFilterDefs.length > 1
    ? `<div class="wh-rarity-filters" role="group" aria-label="按稀有度筛选精灵">${_whFilterDefs.map(([key, label, count]) => `<button type="button" class="wh-rarity-filter ${key !== 'all' ? 'rarity-' + escapeAttr(key) : ''} ${_whFilter === key ? 'is-active' : ''}" data-rarity-filter="${escapeAttr(key)}" aria-pressed="${_whFilter === key ? 'true' : 'false'}">${escapeHtml(label)} <small>${count}</small></button>`).join('')}</div>`
    : '';
  $('#warehouseView').innerHTML = `<div class="warehouse-layout">
    <section class="card warehouse-list"><div class="searchbar"><div><h1>精灵仓库</h1><p style="color:var(--muted)">点击左侧/下方任意精灵，右侧像图鉴一样更新详情；不会弹出遮挡全屏的大窗口，适合以后展示很多只精灵。</p><div class="wh-merge-bar" style="margin-top:8px"><button type="button" class="btn" id="whMergeStarsBtn">⭐ 一键合并升星</button><p style="color:var(--muted);font-size:12px;margin:6px 0 0">一键合并升星：自动把仓库里【相同名称、相同星级】的伙伴两两合成升星（0★+0★→1★，依次到 5★+5★→6★）。只有完全相同的精灵能合成；出战中的伙伴不会被当作材料消耗。升星后该伙伴六维属性提升，但等级回到 1 级。</p></div></div></div>${renderZodiacFusionPanel(list)}${rarityFilterBarHtml}<div class="grid compact-grid" id="ownedGrid">${list.map(pokemonCard).join('')}</div></section>
    <aside class="pokedex-panel" id="pokedexPanel"><div class="empty">正在加载详情...</div></aside>
  </div>`;
  const zodiacBtn = $('#zodiacFusionBtn');
  if (zodiacBtn) {
    zodiacBtn.onclick = async () => {
      const select = $('#zodiacFusionSelect');
      const zodiacPokemonId = Number(select?.value || 0);
      if (!zodiacPokemonId) return;
      const zodiacName = state.pokedex.find(p => Number(p.id) === zodiacPokemonId)?.displayName || '生肖灵兽';
      if (!window.confirm(`确定合成「${zodiacName}」吗？\n将消耗 10 只指定终极 6 星精灵，且不可撤销。`)) return;
      zodiacBtn.disabled = true;
      try {
        const r = await api('/api/pokemon/zodiac-synthesize', { method: 'POST', body: JSON.stringify({ zodiacPokemonId }) });
        state.user = r.user;
        state.selectedPokemonId = r.pet?.pokemonId || zodiacPokemonId;
        state.selectedInstanceId = r.pet?.instanceId || null;
        try { renderUser(); } catch (_) {}
        try { playSfx('combo'); } catch (_) {}
        window.ppToast(`合成成功！获得 ${r.pokemon?.displayName || zodiacName}`, 'success');
        renderWarehouse();
      } catch (_) { zodiacBtn.disabled = false; }
    };
  }
  const whMergeBtn = $('#whMergeStarsBtn');
  if (whMergeBtn) whMergeBtn.onclick = () => autoMergeStars(whMergeBtn);
  $('#ownedGrid').addEventListener('click', async e => {
    const useBtn = e.target.closest('[data-use-instance]');
    if (useBtn) {
      e.stopPropagation();
      if (useBtn.disabled) return;
      const instanceId = useBtn.dataset.useInstance;
      useBtn.disabled = true;
      try {
        const r = await api('/api/me/active-pet', { method: 'POST', body: JSON.stringify({ instanceId }) });
        state.user = r.user;
        window.ppToast(`已切换出战伙伴：${r.pet.nickname || r.pet.displayName || ''}`, 'success');
        renderWarehouse();
      } catch (_) { useBtn.disabled = false; /* api() 已 toast 错误 */ }
      return;
    }
    const card = e.target.closest('.pokemon-card');
    if (!card) return;
    // v1.4.23 韩明+陆衡（NG P0 1200/800 切换）：记录被点击精灵的真实 instanceId，
    // 多只同 pokemonId 共享 data-id（pokemonId）但 data-instance（instanceId）唯一；
    // 选中态、selected 高亮、renderPokemonPanel 都走 instanceId 才不会串到第一只。
    state.selectedPokemonId = Number(card.dataset.id);
    state.selectedInstanceId = card.dataset.instance || null;
    $$('.pokemon-card').forEach(el => {
      const matched = state.selectedInstanceId
        ? el.dataset.instance === state.selectedInstanceId
        : Number(el.dataset.id) === state.selectedPokemonId;
      el.classList.toggle('selected', matched);
    });
    renderPokemonPanel(state.selectedPokemonId, state.selectedInstanceId);
  });
  // v1.8 NG：稀有度筛选 — 点按 show/hide 卡片，不整页重渲（保留右侧详情面板与选中态）。
  const applyWhRarityFilter = (key) => {
    state.warehouseRarityFilter = key;
    $$('#warehouseView .wh-rarity-filter').forEach(b => {
      const on = b.dataset.rarityFilter === key;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    $$('#ownedGrid .pokemon-card-wrap').forEach(wrap => {
      const c = wrap.querySelector('.pokemon-card');
      const matched = key === 'all' || (c && c.classList.contains('rarity-' + key));
      wrap.style.display = matched ? '' : 'none';
    });
  };
  $$('#warehouseView .wh-rarity-filter').forEach(b => b.onclick = () => applyWhRarityFilter(b.dataset.rarityFilter));
  applyWhRarityFilter(_whFilter);
  renderPokemonPanel(state.selectedPokemonId, state.selectedInstanceId);
}

async function renderPokemonPanel(id, instanceId) {
  const panel = $('#pokedexPanel');
  if (!panel) return;
  panel.innerHTML = `<div class="empty">加载 N° ${dex(id)}...</div>`;
  try {
    // v1.4.4 陆衡（最后一公里 / NG P0）：若该 pokemonId 是当前用户拥有的精灵，
    // 必须把 petInstanceId 透传给 /api/pokemon/:id，后端才能注入 stats.final / totalBonus / base 等加成 breakdown。
    // 不带 instanceId 时后端退化为公开图鉴行为（与 v1.4.3 兼容）。
    //
    // v1.4.23 韩明+陆衡（NG P0 1200/800 切换）：当用户有多只同 pokemonId 精灵（如 2 只 Donphan），
    // 旧 find 永远拿"第一只"，导致点第二只看到的是第一只的 stats（没穿装备 = 800）。
    // 修：调用方传入明确的 instanceId（仓库 list 点击时取卡片 data-instance），优先于 find。
    // instanceId 缺省（图鉴预览/进化预览/老调用）则 fallback 旧 find 逻辑，保持兼容。
    const ownedForFetch = instanceId
      ? ownedPokemon().find(x => x.instanceId === instanceId)
      : ownedPokemon().find(x => x.id === id || x.pokemonId === id);
    const instanceForFetch = instanceId || ownedForFetch?.instanceId || ownedForFetch?.id || null;
    const fetchUrl = instanceForFetch
      ? ('/api/pokemon/' + id + '?petInstanceId=' + encodeURIComponent(instanceForFetch))
      : ('/api/pokemon/' + id);
    const p = await api(fetchUrl);
    // 叶澜 v1.3.2 (2026-05-24)：仓库右侧详情挂装备栏（默认折叠，需点炫酷按钮展开）
    // 用 owned 的 instanceId 当 mountId（装备绑实例，不是 pokemonId），无 instance（图鉴预览）则不挂
    //
    // v1.4.23 韩明+陆衡：mountId 也要走指定的 instanceId，否则装备栏显示的是"第一只"的装备，
    // 与右侧详情 stats 错位（详情 1200 但装备栏 0 件）。
    const ownedRec = instanceId
      ? ownedPokemon().find(x => x.instanceId === instanceId)
      : ownedPokemon().find(x => x.id === p.id);
    const mountId = ownedRec?.instanceId || ownedRec?.id || p.id;
    const equipmentSection = ownedRec ? `
      <div data-equip-bonus-slot="${escapeAttr(String(mountId))}"></div>
      <section class="equipment-section" aria-label="装备栏">
        <button type="button" class="btn-equipment-toggle" aria-expanded="false" data-app-action="equipment-toggle">
          <span class="icon" aria-hidden="true">⚔</span><span class="label">装备栏</span>
        </button>
        <div class="equipment-mount-wrap equipment-collapsible" data-equipment-mount="${escapeAttr(String(mountId))}" style="display:none"></div>
      </section>` : '';
    // v1.8 NG（2026-06-01「宠物可以放生」）：owned 实例的详情面板底部挂放生入口。
    //   只对拥有的实例显示（ownedRec 有 instanceId）；图鉴/进化预览不显示。
    //   点击走 data-app-action="release-pokemon" → 二次弹框确认 → POST /api/pokemon/release。
    const releaseSection = ownedRec ? `
      <section class="release-section" aria-label="放生">
        <button type="button" class="btn-release" data-app-action="release-pokemon" data-release-instance="${escapeAttr(String(ownedRec.instanceId || ''))}" data-release-name="${escapeAttr(String(p.displayName || p.name || '这只精灵'))}">
          <span class="icon" aria-hidden="true">🕊️</span><span class="label">放生</span>
        </button>
        <small class="release-hint">放生后永久离开，无法找回；出战精灵将获得等量经验。</small>
      </section>` : '';
    const synthesisSection = ownedRec ? renderSynthesisSection(ownedRec) : '';
    panel.innerHTML = pokemonDetailHtml(p, false) + equipmentSection + synthesisSection + releaseSection;
    panel.querySelectorAll('[data-evoid]').forEach(b => b.onclick = () => {
      const evoId = Number(b.dataset.evoid);
      // v1.4.23 韩明+陆衡：进化预览跳转到该 pokemonId 拥有的某只实例时，
      // 也选定一个具体 instanceId（取第一只持有该 evoId 的实例），避免再次串档。
      const evoInstance = ownedPokemon().find(x => (x.id === evoId || x.pokemonId === evoId));
      if (evoInstance) {
        state.selectedPokemonId = evoId;
        state.selectedInstanceId = evoInstance.instanceId || null;
        $$('.pokemon-card').forEach(el => {
          const matched = state.selectedInstanceId
            ? el.dataset.instance === state.selectedInstanceId
            : Number(el.dataset.id) === evoId;
          el.classList.toggle('selected', matched);
        });
        renderPokemonPanel(evoId, state.selectedInstanceId);
      } else {
        renderEvolutionPreview(evoId);
      }
    });
    panel.querySelectorAll('[data-cry]').forEach(b => b.onclick = () => new Audio(b.dataset.cry).play());
    renderEvolutionActions();
    // 装备栏：默认折叠，预拉一次数据但 panel 保持 hidden，点击按钮才展开
    if (ownedRec) {
      try { if (typeof loadAndRenderEquipmentPanel === 'function') loadAndRenderEquipmentPanel(mountId); } catch (e) { console.warn('[equipment-panel] mount failed:', e); }
    }
  } catch (e) { panel.innerHTML = `<div class="empty" style="color:#fca5a5">${escapeHtml(e.message)}</div>`; }
}

// ============================================================================
// v1.3.46 韩明 + 叶澜：装备栏 + 套装进度条（A-P1-3）
// ============================================================================
// 全局函数（旧外部调试入口保留）：折叠/展开装备栏
window.toggleEquipmentPanel = function (btn) {
  if (!btn) return;
  const section = btn.closest('.equipment-section');
  if (!section) return;
  const wrap = section.querySelector('.equipment-mount-wrap');
  if (!wrap) return;
  const expanded = btn.getAttribute('aria-expanded') === 'true';
  btn.setAttribute('aria-expanded', String(!expanded));
  wrap.style.display = expanded ? 'none' : 'block';
  btn.classList.toggle('is-open', !expanded);
};

// v1.8 NG（2026-06-01「宠物可以放生」）：二次弹框确认 → 放生。
//   放生得 = 该宠物等级 的 exp（给出战精灵）；累计每 100 只奖励 1 金币并播 combo 音效。
//   用两段 confirm 实现「二次弹框确认」，可靠且无需依赖自定义弹窗组件。
window.openReleaseDialog = async function (instanceId, name) {
  if (!instanceId) return;
  const who = name || '这只精灵';
  // 第一次确认
  if (!window.confirm(`确定要放生「${who}」吗？\n放生后它将永久离开，无法找回。`)) return;
  // 第二次确认（二次弹框）
  if (!window.confirm(`再次确认：放生「${who}」？\n你的出战精灵会获得与它等级相同的经验。`)) return;
  try {
    const r = await api('/api/pokemon/release', { method: 'POST', body: JSON.stringify({ instanceId, confirm: true }) });
    if (r && r.user) { state.user = r.user; try { renderUser(); } catch (_) {} }
    // 累计放生满 100 只得 1 金币 → 播 combo 音效（与知识天梯金币奖励一致）
    if (r && r.coinReward > 0) {
      try { playSfx('combo'); } catch (_) {}
      window.ppToast(`放生成功！累计放生 ${r.releaseCount} 只，获得 1 金币 🪙`, 'success');
    } else {
      const expMsg = r && r.expGained ? `，出战精灵 +${r.expGained} 经验` : '';
      const lvMsg = r && r.levelsGained > 0 ? `（升 ${r.levelsGained} 级）` : '';
      window.ppToast(`已放生「${r?.releasedName || who}」${expMsg}${lvMsg}`, 'success');
    }
    // 选中态失效，重渲仓库
    state.selectedInstanceId = null;
    state.selectedPokemonId = null;
    try { renderWarehouse(); } catch (_) {}
  } catch (_) { /* api() 已 toast 错误 */ }
};

window.synthesizePokemon = async function (aInstanceId, bInstanceId) {
  if (!aInstanceId || !bInstanceId) return;
  const current = ownedPokemon().find(p => p.instanceId === aInstanceId);
  const material = ownedPokemon().find(p => p.instanceId === bInstanceId);
  const currentName = current?.displayName || current?.nickname || '这只精灵';
  const materialName = material?.displayName || material?.nickname || '材料精灵';
  const stars = petStarLevel(current);
  if (!window.confirm(`确定合成「${currentName}」吗？\n将消耗 1 只同种 ${stars} 星精灵「${materialName}」，保留当前精灵并升到 ${stars + 1} 星，等级回到 1 级。`)) return;
  try {
    const r = await api('/api/pokemon/synthesize', { method: 'POST', body: JSON.stringify({ aInstanceId, bInstanceId }) });
    if (r && r.user) {
      state.user = r.user;
      state.selectedPokemonId = r.pet?.pokemonId || current?.pokemonId || current?.id || state.selectedPokemonId;
      state.selectedInstanceId = r.pet?.instanceId || aInstanceId;
      try { renderUser(); } catch (_) {}
    }
    try { playSfx('combo'); } catch (_) {}
    window.ppToast(`合成成功！${currentName} 升到 ${r?.synthesis?.toStars ?? stars + 1} 星`, 'success');
    renderWarehouse();
  } catch (_) { /* api() 已 toast 错误 */ }
};

// v1.8 NG：仓库「一键合并升星」——自动把相同物种、相同星级的伙伴两两合成升星（级联到 6 星上限）。
// 客户端只算"计划数"用于二次确认；真正的级联合并由后端 POST /api/pokemon/auto-merge-stars 原子完成
// （在服务器自身 pokemon 上反复合成，不依赖客户端 instanceId，免疫状态漂移 → 修"精灵不存在/只升一点"）。
// 出战中(active)精灵只会被升级、绝不当材料消耗。
async function autoMergeStars(btn) {
  // a. 模拟合成计划：按物种(pokemonId)分组，再按星级计数；从 0→5 级联累加合成次数。
  const groups = new Map();   // speciesKey -> { 0:n, 1:n, ... }
  ownedPokemon().forEach(p => {
    const key = petSpeciesKey(p);
    const s = petStarLevel(p);
    if (!key) return;
    const counts = groups.get(key) || {};
    counts[s] = (counts[s] || 0) + 1;
    groups.set(key, counts);
  });
  let merges = 0;
  groups.forEach(counts => {
    for (let s = 0; s < 6; s++) {
      const pairs = Math.floor((counts[s] || 0) / 2);
      if (pairs > 0) {
        merges += pairs;
        counts[s + 1] = (counts[s + 1] || 0) + pairs;   // 级联：产出的升星精灵参与下一档配对
      }
    }
  });
  // b. 没有可合并对 → 提示并退出。
  if (merges === 0) { window.ppToast('仓库里没有可以合并升星的相同精灵', 'info'); return; }
  // c. 二次确认。
  if (!window.confirm(`一键合并升星\n将自动进行 ${merges} 次合成，消耗 ${merges} 只重复精灵，让相同名称、相同星级的伙伴逐级升星。\n出战中的伙伴不会被消耗。\n确定继续吗？`)) return;
  // d. 一次性调后端批量级联端点（后端用服务器自身 pokemon 对象原子级联，不依赖客户端 instanceId，
  //    彻底避免"逐次调用 + 客户端状态漂移 → 精灵不存在 / 只升一点"的问题）。
  if (btn) btn.disabled = true;
  try {
    const r = await api('/api/pokemon/auto-merge-stars', { method: 'POST', body: JSON.stringify({}) });
    if (r && r.user) state.user = r.user;
    const mergedCount = Number(r && r.merges) || 0;
    if (mergedCount > 0) { try { playSfx('combo'); } catch (_) {} }
    try { renderUser(); } catch (_) {}
    window.ppToast(mergedCount > 0 ? `合并完成：成功升星 ${mergedCount} 次` : '当前没有可以合并升星的精灵', mergedCount > 0 ? 'success' : 'info');
  } catch (_) {
    /* api() 已 toast 错误 */
    try { renderUser(); } catch (_) {}
  }
  renderWarehouse();
}

// 全局函数：HTML / 历史外部调用统一转发到后面的仓库装备渲染实现。
window.loadAndRenderEquipmentPanel = async function (mountId) {
  return loadAndRenderEquipmentPanel(mountId);
};

// setId → 中文名映射（与 server/game-logic.mjs SET_BONUS_TABLE 同步）
function setIdToZh(setId) {
  const map = {
    'set-common-cloth':'布套·守', 'set-common-hemp':'麻套·疾', 'set-common-grass':'草套·锋',
    'set-uncommon-leather':'皮套·健', 'set-uncommon-bronze':'青铜·墙', 'set-uncommon-silverlink':'银链·咒',
    'set-rare-iron':'铁套·甲', 'set-rare-gold':'金链·辉', 'set-rare-jade':'翡翠·灵',
    'set-epic-silver':'银光·耀', 'set-epic-jade':'玉套·灵', 'set-epic-firegod':'神火·焰',
    'set-legendary-dragon':'龙鳞·爪', 'set-legendary-phoenix':'凤翎·掠', 'set-legendary-qilin':'麒麟·瑞',
    'star-shop-common':'新星·普通套', 'star-shop-uncommon':'翠光·优品套', 'star-shop-rare':'深海·稀有套',
    'star-shop-epic':'魔焰·史诗套', 'star-shop-legendary':'神火·传说套',
  };
  return map[setId] || setId;
}

// 将 bonus 对象渲染成中文描述
function setBonusText(b) {
  if (!b) return '';
  const parts = [];
  if (b.description) parts.push(b.description);
  const statLabels = { hp:'HP', atk:'攻击', def:'防御', spAtk:'特攻', spDef:'特防', spd:'速度' };
  const flat = Object.entries(statLabels).map(([k, lab]) => b[k] ? `${lab}+${b[k]}` : '').filter(Boolean).join(' ');
  if (flat) parts.push(flat);
  if (b.allPct) parts.push(`全属性+${Math.round(b.allPct * 100)}%`);
  if (b.critRate) parts.push(`暴击+${Math.round(b.critRate * 100)}%`);
  if (b.specialEffect) parts.push(b.specialEffect);
  return parts.filter(Boolean).join(' / ');
}

// v1.4.6 许斌（全员 debug）：updateStatPillsWithSetBonus 完全删除（v1.4.4 退役，唯一调用点已清）。
// stat-pill 重渲由 loadAndRenderEquipmentPanel → 重拉 /api/pokemon/:id 后整块替换 .detail-stats 区触发。

async function renderEvolutionPreview(id) {
  const panel = $('#pokedexPanel');
  const p = await api('/api/pokemon/' + id);
  panel.innerHTML = pokemonDetailHtml(p, false) + `<p class="locked-note">这只是进化路线预览；该精灵尚未加入你的仓库。</p>`;
  panel.querySelectorAll('[data-cry]').forEach(b => b.onclick = () => new Audio(b.dataset.cry).play());
}

function reqText(req = {}) { const bits=[]; if(req.minLevel) bits.push(`${req.minLevel}级`); if(req.item) bits.push(`道具：${itemZh(req.item)}`); if(req.minHappiness) bits.push(`亲密度${req.minHappiness}`); if(req.timeOfDay) bits.push(req.timeOfDay); if(req.knownMove) bits.push(`学会${fmt(req.knownMove)}`); if(!bits.length && req.trigger) bits.push(fmt(req.trigger)); return bits.join(' · ') || ''; }
function zhRequirementText(text = '') { return String(text || '').replace(/Lv\.?\s*(\d+)/gi, '$1级').replace(/使用\s*/g, '道具：'); }
function evoNodeButton(node, requirement = '') {
  const label = escapeHtml(node.displayName || fmt(node.name));
  // v1.6.0 许斌（NG 版权清洗 - 前端）：evo 节点旧用 /assets/pokemon/icons/{id}.png → 改 /assets/creatures/{id}.png + onerror 兜底 spirit-logo
  return `<button type="button" class="evo-sprite-node" data-evoid="${escapeAttr(node.id)}" aria-label="查看 ${escapeAttr(node.displayName || node.name)}"><img src="/assets/creatures/${escapeAttr(node.id)}.png" alt="${escapeAttr(node.displayName || node.name)}" loading="lazy" decoding="async" data-fallback-src="/assets/ui/spirit-logo.svg"><span>${label}</span>${requirement ? `<small>${escapeHtml(requirement)}</small>` : ''}</button>`;
}
function evolutionTreeHtml(node, requirement = '') {
  if(!node) return '';
  const current = evoNodeButton(node, requirement);
  const children = node.evolvesTo || [];
  if (!children.length) return current;
  if (children.length === 1) {
    const child = children[0];
    return `${current}<span class="evo-arrow" aria-hidden="true">→</span>${evolutionTreeHtml(child, reqText(child.requirement || {}))}`;
  }
  return `${current}<div class="evo-branches">${children.map(child => `<div class="evo-branch"><span class="evo-arrow" aria-hidden="true">→</span>${evolutionTreeHtml(child, reqText(child.requirement || {}))}</div>`).join('')}</div>`;
}
function pokemonDetailHtml(p, withClose) {
  const owned = ownedPokemon().find(x => x.pokemonId === p.id || x.id === p.id);
  const statMeta = {
    hp: ['生命', 'hp'], attack: ['攻击', 'atk'], defense: ['防御', 'def'],
    'special-attack': ['特攻', 'spa'], 'special-defense': ['特防', 'spd'], speed: ['速度', 'spe']
  };
  // v1.4.4 许斌+叶澜（NG P0）：stat-pill 加成视觉重做 — 删旧 +号 / 改绿色↑ 箭头
  // 字段契约（陆衡+韩明 v1.4.4 后端扩展）：p.stats.final / p.stats.totalBonus / p.stats.base
  //   p.stats.final[key]    — 已含装备+套装+升星+进化的最终值（直接显示这个）
  //   p.stats.totalBonus[k] — 加成数（>0 时数值变绿 + 显示↑）
  //   p.stats.base[key]     — 原始 base（备用）
  // 兜底：后端没传新字段时（v1.4.3 老 API） fallback 用 p.stats[key]（短长名兼容）原始值，不显示 boosted
  const keyToShort = { hp:'hp', attack:'atk', defense:'def', 'special-attack':'spAtk', 'special-defense':'spDef', speed:'spd' };
  const hasFinal = !!(p.stats && p.stats.final && typeof p.stats.final === 'object');
  const hasBonus = !!(p.stats && p.stats.totalBonus && typeof p.stats.totalBonus === 'object');
  const statPill = ([k, v]) => {
    const [label, cls] = statMeta[k] || [fmt(k).slice(0, 3).toUpperCase(), 'misc'];
    const shortKey = keyToShort[k] || k;
    // base 值优先 final[shortKey]（已含全部加成），否则用原始 v
    const finalVal = hasFinal ? (p.stats.final[shortKey] != null ? p.stats.final[shortKey] : (p.stats.final[k] != null ? p.stats.final[k] : v)) : v;
    const bonus = hasBonus ? Number((p.stats.totalBonus[shortKey] != null ? p.stats.totalBonus[shortKey] : p.stats.totalBonus[k]) || 0) : 0;
    const isBoost = bonus > 0;
    return `<div class="stat-pill ${escapeAttr(cls)}${isBoost ? ' boosted' : ''}" data-stat-key="${escapeAttr(shortKey)}" data-stat-bonus-value="${escapeAttr(String(bonus))}"><span>${escapeHtml(label)}</span><b class="stat-base">${escapeHtml(String(finalVal))}</b>${isBoost ? '<span class="stat-arrow" aria-label="有加成">↑</span>' : ''}</div>`;
  };
  // 总和 pill：finalSum = sum(final)，bonusSum = sum(totalBonus)
  let totalFinal = p.totalStats;
  let totalBonus = 0;
  if (hasFinal) {
    try { totalFinal = Object.values(p.stats.final).reduce((a, b) => Number(a) + Number(b || 0), 0); } catch (e) { totalFinal = p.totalStats; }
  }
  if (hasBonus) {
    try { totalBonus = Object.values(p.stats.totalBonus).reduce((a, b) => Number(a) + Number(b || 0), 0); } catch (e) { totalBonus = 0; }
  }
  const isTotalBoost = totalBonus > 0;
  // v1.4.5 许斌+陆衡（NG P0 第 20 坑第 6 次复发 / hotfix）：filter 从黑名单改严格白名单
  // 旧黑名单只挡了 final/totalBonus/base 三个，漏掉 v1.4.4 陆衡 breakdown 新增的 7 个非维度字段：
  //   equipBonus/setBonus（对象）→ statPill toString 渲染成 [object Object]
  //   starBonus/evolBonus/totalBonusSum（标量）→ 渲染成多余 stat-pill
  //   setBonusActive（数组）→ 渲染成 [object Object]
  // 真 6 维只能是后端 STAT_LONG_KEYS（hp/attack/defense/special-attack/special-defense/speed），
  // 兼容 dex API 短名（hp/atk/def/spAtk/spDef/spd）以备调用方 schema 不同；其余键一律拒绝。
  // v1.4.7 许斌（柯林 F-4 dedupe）：用 module 级 STAT_KEYS_WHITELIST_LONG/SHORT 单一来源，
  // 避免与 loadAndRenderEquipmentPanel 内副本不同步导致黑/白名单回归。
  // v1.6.3 许斌（NG P0 Proxy 兜底 audit）：p.stats partial shape 兜底（>120 老 ID compat shape 可能无 stats）
  const stats = Object.entries(p.stats || {})
    .filter(([k]) => STAT_KEYS_WHITELIST_LONG.includes(k) || STAT_KEYS_WHITELIST_SHORT.includes(k))
    .map(statPill).join('')
    + `<div class="stat-pill total${isTotalBoost ? ' boosted' : ''}" data-stat-key="total" data-stat-bonus-value="${escapeAttr(String(totalBonus))}"><span>总和</span><b class="stat-base">${escapeHtml(String(totalFinal))}</b>${isTotalBoost ? '<span class="stat-arrow" aria-label="总和有加成">↑</span>' : ''}</div>`;
  // v1.6.0 许斌（NG 版权清洗 - 前端）：evo-stage fallback /assets/pokemon/icons/ → /assets/creatures/{id}.png + onerror 兜底
  const evo = p.evolutionTree ? evolutionTreeHtml(p.evolutionTree) : (p.evolution || []).map(e => `<button type="button" class="evo-stage" data-evoid="${escapeAttr(e.id)}"><img src="/assets/creatures/${escapeAttr(e.id)}.png" alt="${escapeAttr(e.displayName || e.name)}" loading="lazy" decoding="async" data-fallback-src="/assets/ui/spirit-logo.svg"><span class="evo-name">${escapeHtml(e.displayName)}</span>${e.minLevelToNext ? `<small class="evo-req">→ Lv.${escapeHtml(e.minLevelToNext)}</small>` : ''}</button>`).join('<span class="evo-arrow">→</span>');
  const boostList = typeBoostText(p.types);
  // v1.6.3 许斌 hotfix（NG P0 "仓库 .map of undefined"）：
  // creatures.json 无 abilities 字段 → partial shape 后端虽已补 []，前端再加保险一道。
  const abilityText = (Array.isArray(p.abilities) ? p.abilities : []).map(a => `${escapeHtml(abilityZh[(a && a.name) || a] || (a && a.displayName) || fmt((a && a.name) || a))}${a && a.hidden ? '（隐藏）' : ''}`).join(' / ') || '—';
  // v1.7.2 许斌（迎接新精灵）：身高/体重缺失显示"—"，绝不显示 undefined。新精灵填了 height/weight 即展示真值。
  const heightText = (p.height != null && p.height !== '') ? `${p.height} m` : '—';
  const weightText = (p.weight != null && p.weight !== '') ? `${p.weight} kg` : '—';
  const flavorText = p.description ? `${escapeHtml(p.displayName)} 的本地图鉴资料已收录；更多中文图鉴说明将在后续资料包中补齐。` : '';
  // v1.3.44 张策 PM hotfix（与 pokemonCard 同源 .sprites undefined 防御）：
  // v1.6.0 许斌（NG 版权清洗 - 前端）：detail sprite fallback /assets/pokemon/icons/ → /assets/creatures/{id}.png
  const sprite = p.sprites?.icon || `/assets/creatures/${p.id}.png`;
  const spriteHtml = creatureSpritePlayerHtml(p, {
    fallback: sprite,
    className: 'detail-creature-animation',
  });
  // 六星系统：detail 区也展示星 row + 加成提示（仅当玩家拥有此精灵且 stars>0）
  const ownedStars = Math.max(0, Math.min(6, Number(owned?.stars || 0)));
  const starBadge = owned && ownedStars > 0
    ? `<div class="pp-star-detail">${starRow(owned)}<small class="pp-star-bonus">满进化加成：全属性 +${ownedStars * 10}${ownedStars === 6 ? '（满级 6⭐，可合成）' : ''}</small></div>`
    : '';
  return `<div class="detail inline-detail dex-detail-card">
    <div class="dex-card-hero">
      ${withClose ? '<button id="closeDetail" class="dex-close">关闭</button>' : ''}
      <div class="detail-sprite compact-sprite">${spriteHtml}</div>
      <div class="dexno">N° ${dex(p.id)}</div>
      <h1 class="pokemon-title">${escapeHtml(p.displayName)}</h1>
      <div class="dex-type-row">${typeTags(p.types)}</div>
      ${starBadge}
      ${p.cries?.latest ? `<button class="sound-btn" data-cry="${escapeAttr(p.cries.latest)}">播放叫声</button>` : ''}
      ${owned ? `<div class="dex-owned-progress">${expBar(owned)}</div>` : ''}
    </div>
    <div class="dex-info-grid">
      <div><span>分类</span><b>${escapeHtml(p.category || (p.types && p.types.length ? (typeZh[p.types[0]] || p.types[0]) + '系精灵' : '精灵'))}</b></div>
      <div><span>身高</span><b>${escapeHtml(heightText)}</b></div>
      <div><span>体重</span><b>${escapeHtml(weightText)}</b></div>
      <div><span>特性</span><b>${abilityText}</b></div>
    </div>
    ${flavorText ? `<p class="dex-flavor">${flavorText}</p>` : ''}
    ${boostList.length ? `<section class="detail-section detail-boost"><h3>学习加成</h3><ul>${boostList.map(x => `<li>${x}</li>`).join('')}</ul></section>` : ''}
    <div id="evolutionActions"></div>
    <section class="detail-section detail-stats"><h2>能力值</h2><div class="stats compact-stats" aria-label="基础能力值">${stats}</div></section>
    <section class="detail-section detail-evolution"><h2>完整进化树</h2><div class="evo tree">${evo || '无进化'}</div></section>
  </div>`;
}

async function renderEvolutionActions() {
  const box = $('#evolutionActions');
  const owned = ownedPokemon().find(p => p.id === state.selectedPokemonId);
  if (!box || !owned?.instanceId) return;
  try {
    const s = await api('/api/evolution/status/' + owned.instanceId);
    if (!s.options.length) { box.innerHTML = `<div class="evo-status compact-evo-status">当前形态暂无可继续进化路线。</div>`; return; }
    box.innerHTML = `<div class="evo-status compact-evo-status" role="region" aria-label="进化状态"><h3>进化状态</h3><div class="evo-options">${s.options.map(o => `<div class="evo-option ${o.canEvolve ? 'ready' : 'locked'}"><div class="evo-option-head"><b>${escapeHtml(o.target.displayName || fmt(o.target.name))}</b><span>${o.canEvolve ? '可进化' : '未满足'}</span></div><p class="evo-condition"><small>条件：${escapeHtml(zhRequirementText(o.requirementText || '特殊条件'))}</small></p>${o.canEvolve ? `<button class="primary evolve-btn" data-instance="${escapeAttr(owned.instanceId)}">进化</button>` : `<span class="locked-note">缺失：${escapeHtml(zhRequirementText(o.missing.join('，') || '条件未满足'))}</span>`}</div>`).join('')}</div></div>`;
    box.querySelectorAll('.evolve-btn').forEach(b => b.onclick = async () => { try { const r = await api('/api/evolve', { method:'POST', body: JSON.stringify({ instanceId: b.dataset.instance }) }); state.user = r.user; state.selectedPokemonId = r.pet.pokemonId; state.selectedInstanceId = r.pet.instanceId || b.dataset.instance || null; /* v1.4.23 韩明+陆衡：进化后保留 instanceId 防止跳回第一只同 pokemonId 精灵 */ window.ppToast(`进化成功！${r.pet.nickname || r.pet.displayName || r.pet.name || '伙伴'} 已完成进化`, 'success'); /* 进化稀有度浮动（陆衡 2026-05-31，NG 1% 升 / 1% 降）：后端返回 rarityShifted +1/-1/0 */ const _shift = Number(r.rarityShifted) || 0; if (_shift > 0) window.ppToast('✨ 稀有度提升！这只精灵进化时品质上升了一档！', 'success'); else if (_shift < 0) window.ppToast('稀有度下降了…这只精灵进化时品质降了一档。', 'warning'); renderWarehouse(); } catch(_) { /* api() 已 toast 错误 */ } });
  } catch(e) { box.innerHTML = `<div class="locked-note">${escapeHtml(e.message)}</div>`; }
}

function renderBag() {
  const bag = state.user.bag || [];
  const owned = ownedPokemon();
  const active = owned.find(p => p.active) || owned[0];
  const coinAmount = Math.max(0, Math.floor(Number(state.user?.coins || 0)));
  const coinSprite = amount => amount > 1000 ? '/assets/coin-logo/coin-chest.png' : amount > 100 ? '/assets/coin-logo/coin-pile.png' : '/assets/coin-logo/coin.png';
  const coinEntry = coinAmount > 0 ? {
    name: 'coin-balance',
    displayName: '金币',
    category: '货币',
    qty: coinAmount,
    sprite: coinSprite(coinAmount),
    effect: '充值货币余额，可用于星辉商城、抽卡和装备购买。',
    useAction: 'coin-balance',
  } : null;
  const visibleBag = coinEntry ? [coinEntry, ...bag] : bag;
  const usageHint = i => i.useAction === 'coin-balance' ? '用途：商城消费，不可在背包内直接使用。' : (i.name === 'rename-card' || Number(i.id) === 251) ? '用途：修改用户名（消耗 1 张）' : i.useAction === 'give-exp' ? `给 ${escapeHtml(active?.displayName || active?.nickname || '伙伴')} +${escapeHtml(String(i.exp || 0))} EXP` : i.useAction === 'wild-catch' ? '用途：野外捕捉时投出' : i.useAction === 'evolution' ? '用途：满足进化路线要求时自动消耗' : '用途：收藏/被动生效';
  const card = i => `<div class="card bag-item compact-bag-item ${i.useAction === 'coin-balance' ? 'coin-bag-item' : ''}"><img src="${escapeAttr(i.sprite || '/assets/ui/qiwsh-icon.png')}" alt="${escapeAttr(i.displayName || i.name)}" loading="lazy" decoding="async"><div class="bag-card-copy"><div class="bag-card-top"><b>${escapeHtml(i.displayName || fmt(i.name))}</b><small class="bag-qty">${escapeHtml(i.category)} × ${escapeHtml(String(i.qty))}</small></div><div class="bag-card-line"><p class="bag-effect" title="${escapeAttr(i.effect || '')}">${escapeHtml(i.effect || '')}</p><p class="bag-use-hint">${usageHint(i)}</p>${i.useAction === 'give-exp' ? `<button class="bag-use-btn primary" data-item="${escapeAttr(i.name)}" ${active ? '' : 'disabled'}>使用</button>` : ''}${(i.name === 'rename-card' || Number(i.id) === 251) ? `<button class="bag-rename-btn primary" type="button">使用（改名）</button>` : ''}</div></div></div>`;
  $('#bagView').innerHTML = `<div class="card bag-shell"><h1>背包</h1><p class="bag-intro">卡牌用于捕捉；经验糖果可喂给当前伙伴；进化道具会在进化条件满足时自动消耗。</p><div id="bagMsg" role="status"></div>${visibleBag.length ? `<div class="grid bag-grid">${visibleBag.map(card).join('')}</div>` : '<div class="pp-empty-state"><div class="pp-empty-icon" aria-hidden="true">🎒</div><div class="pp-empty-title">背包是空的</div><div class="pp-empty-text">去野外抓只精灵带回来，卡牌与道具会自动入袋。</div><button type="button" class="pp-empty-cta" data-go-view="wild">前往野外</button></div>'}</div>`;
  bindViewLinks($('#bagView'));
  $$('.bag-use-btn').forEach(b => b.onclick = async () => {
    b.disabled = true;
    try {
      const r = await api('/api/bag/use', { method:'POST', body: JSON.stringify({ itemName: b.dataset.item, instanceId: active?.instanceId }) });
      state.user = r.user;
      // v1.4.6 许斌（全员 debug · 第 17 坑 audit）：bag/use 后用 state.user mutate 了金币/经验糖等配额，
      // 必须 renderUser() 刷新 hero 区域顶部用户卡片（之前漏调，hero badge 数字落后一拍）。
      try { renderUser(); } catch (_) {}
      window.ppToast(`${r.item.displayName} 已使用 +${r.result.expGained} EXP`, 'success');
      $('#bagMsg').innerHTML = `<div class="toast success-note">${escapeHtml(r.item.displayName)} 已使用：${escapeHtml(r.pet.nickname || active?.displayName || '伙伴')} +${escapeHtml(String(r.result.expGained))} EXP${r.result.levelsGained ? `，提升 ${escapeHtml(String(r.result.levelsGained))} 级` : ''}。</div>`;
      setTimeout(renderBag, 450);
    } catch (err) {
      b.disabled = false;
      /* api() 已 toast 错误 */
    }
  });
  // v1.8 NG 2026-06-02：改名卡在背包点「使用」→ 打开编辑资料弹窗改用户名（弹窗已含改名卡检测/解锁/消耗/同步）。
  $$('.bag-rename-btn').forEach(b => b.onclick = () => { try { openEditProfileModal(); } catch (e) { console.warn('[bag-rename] open failed:', e); } });
}

const wildBalls = [
  // v1.8 NG 2026-06-01：去版权 —— 野外捕捉按钮统一改"卡牌"系列文案（id 内部契约不变，仅展示 label 变）。
  { id: 'poke-ball', label: '卡牌收服' },
  { id: 'great-ball', label: '超级卡牌' },
  { id: 'ultra-ball', label: '高级卡牌' },
  { id: 'master-ball', label: '大师卡牌' },
];
const WILD_BALL_ITEM_IDS = { 'master-ball': 1, 'ultra-ball': 2, 'great-ball': 3, 'poke-ball': 4 };
function wildCaptureCardSprite(card) {
  const itemId = WILD_BALL_ITEM_IDS[card] || WILD_BALL_ITEM_IDS['poke-ball'];
  return `/assets/items/${itemId}.png?v=wild-card-20260603`;
}
function bagQty(name) {
  const wantedId = WILD_BALL_ITEM_IDS[name];
  const item = (state.user?.bag || []).find(i => i?.name === name || i?.id === name || (wantedId != null && Number(i?.id) === wantedId));
  return Number(item?.qty || 0);
}

// 韩明 + 许斌 2026-05-24 (NG 反馈 #46)：统一判断"已进化挑战是否当日锁定"。
// 老用户 evolvedChallenge undefined / 旧 date 都按 0 算（不锁），所有发起战斗的按钮共用此 helper。
function isEvolvedChallengeLocked() {
  const ec = state.evolvedChallenge || state.wildEncounter?.evolvedChallenge || state.user?.evolvedChallenge;
  if (!ec) return false;
  // remaining 优先（server 给的），否则按 failCount 推
  if (ec.remaining != null) return Number(ec.remaining) <= 0;
  return Number(ec.failCount || 0) >= 3;
}

async function ensureWildMap() {
  if (state.wildMap) return state.wildMap;
  const res = await fetch('/data/wild-map.json', { cache: 'no-store' });
  if (!res.ok) throw new Error('野外地图加载失败');
  state.wildMap = await res.json();
  return state.wildMap;
}

function syncWildProgress(progress) {
  if (!progress) return;
  state.wildProgress = progress;
  state.selectedRegionId = progress.currentRegionId || state.selectedRegionId || 'grassland';
  state.selectedWildNodeId = progress.currentNodeId || state.selectedWildNodeId || 'grassland-meadow';
}

async function ensureWildState(force = false) {
  if (!force && state.wildProgress && state.wildRegions.length) return state.wildProgress;
  const r = await api('/api/wild/state', { __silent: !force });
  state.wildRegions = r.regions || state.wildRegions || [];
  syncWildProgress(r.progress);
  if (!state.selectedRegionId) state.selectedRegionId = r.defaultRegionId || 'grassland';
  return state.wildProgress;
}

function wildActivePetView() {
  const pets = ownedPokemon();
  return pets.find(p => p.active) || pets[0] || null;
}

function petHpSummary(pet) {
  const maxHp = Math.max(1, Number(pet?.maxHp || 100));
  const currentHp = pet?.currentHp == null ? maxHp : Math.max(0, Math.min(maxHp, Number(pet.currentHp) || 0));
  const pct = Math.round((currentHp / maxHp) * 100);
  return { currentHp, maxHp, pct, fainted: currentHp <= 0 };
}

function wildPetSprite(pet) {
  if (!pet) return '/assets/ui/spirit-logo.svg';
  return pet.sprites?.icon || `/assets/creatures/${encodeURIComponent(pet.id || pet.pokemonId || 0)}.png`;
}

function wildRegionProgress(regionId) {
  return state.wildProgress?.regionProgress?.[regionId] || null;
}

function wildNodeUnlocked(node) {
  if (!node) return false;
  const rp = wildRegionProgress(node.regionId);
  return !!node.unlockedByDefault || !!rp?.unlockedNodeIds?.includes(node.id);
}

function wildTaskRewardText(reward = {}) {
  const parts = [];
  for (const item of reward.items || []) {
    const label = item.name ? itemZh(item.name) : item.displayName || `道具 #${item.id}`;
    parts.push(`${label} x${Number(item.qty || 0)}`);
  }
  return parts.join(' / ') || '奖励';
}

function renderWildTaskPanel() {
  const daily = state.wildProgress?.dailyTasks;
  const tasks = Array.isArray(daily?.tasks) ? daily.tasks : [];
  const claimed = new Set(Array.isArray(daily?.claimedTaskIds) ? daily.claimedTaskIds : []);
  if (!tasks.length) return '<section class="wild-task-board"><h2>今日委托</h2><p>任务正在刷新。</p></section>';
  return `<section class="wild-task-board">
    <div class="wild-board-head"><span>今日委托</span><b>${escapeHtml(daily?.date || '')}</b></div>
    ${tasks.map(task => {
      const target = Math.max(1, Number(task.target || 1));
      const progress = Math.max(0, Math.min(target, Number(task.progress || 0)));
      const done = !!task.completed || progress >= target;
      const isClaimed = claimed.has(task.id);
      const pct = Math.round((progress / target) * 100);
      return `<div class="wild-task ${done ? 'is-done' : ''} ${isClaimed ? 'is-claimed' : ''}">
        <div><b>${escapeHtml(task.label || '野外任务')}</b><small>${escapeHtml(wildTaskRewardText(task.reward))}</small></div>
        <div class="wild-task-progress"><span><i style="width:${escapeAttr(String(pct))}%"></i></span><em>${escapeHtml(String(progress))}/${escapeHtml(String(target))}</em></div>
        <button class="wild-claim-task" data-task-id="${escapeAttr(task.id)}" ${done && !isClaimed ? '' : 'disabled'}>${isClaimed ? '已领取' : '领取'}</button>
      </div>`;
    }).join('')}
  </section>`;
}

function wildExploreEventMeta(event = {}) {
  const type = event.type || 'idle';
  const rewardItem = event.rewardItem || event.reward;
  const rewardLabel = rewardItem ? `${rewardItem.displayName || itemZh(rewardItem.name) || '道具'} x${Number(rewardItem.qty || 1)}` : '一份野外补给';
  const meta = {
    idle: { title: '选择探索点', text: '点击地图上的发光节点，触发遭遇、寻宝、线索或学习回复事件。', tone: 'idle', cta: '' },
    searching: { title: '正在探索', text: '伙伴正在靠近目标区域。', tone: 'searching', cta: '' },
    'wild-encounter': { title: '草丛有动静', text: '附近出现了野生精灵，可以进入遭遇。', tone: 'encounter', cta: '进入遭遇' },
    'empty-step': { title: '脚印消失', text: '没有发现目标，但连续空走会被系统保护，不会一直落空。', tone: 'quiet', cta: '继续探索' },
    'item-find': { title: '发现补给', text: `你找到 ${rewardLabel}，已经放入背包。`, tone: 'loot', cta: '继续探索' },
    'knowledge-spark': { title: '知识星火', text: '发现学习能量。后续答题正确时，出战伙伴可回复 1-10% 生命。', tone: 'spark', cta: '继续探索' },
    'rare-trace': { title: '稀有踪迹', text: '稀有气息正在聚集，本区域后续更容易遇到高价值目标。', tone: 'rare', cta: '继续探索' },
    'elite-warning': { title: '强敌警戒', text: '附近出现强敌信号。已进化精灵必须先 PK 胜利，且只有大师卡牌有低概率收服。', tone: 'elite', cta: '寻找已进化挑战' },
  };
  return meta[type] || meta.idle;
}

function renderWildExploreEventPanel() {
  const event = state.wildExploreEvent || { type: 'idle' };
  const meta = wildExploreEventMeta(event);
  const region = state.wildRegions.find(r => r.id === (event.regionId || state.selectedRegionId));
  const node = (state.wildMap?.nodes || []).find(n => n.id === (event.nodeId || state.selectedWildNodeId));
  const cta = event.type === 'searching'
    ? '<button disabled>探索中</button>'
    : event.type === 'wild-encounter'
    ? `<button class="primary" id="wildEnterEncounter">进入遭遇</button>`
    : event.type === 'elite-warning'
      ? `<button class="primary danger" id="wildEnterBattleEncounter">寻找已进化挑战</button>`
      : `<button id="wildExploreSelected">继续探索</button>`;
  const actionHtml = event.type === 'idle' ? `<button id="wildExploreSelected">开始探索</button>` : cta;
  return `<section class="wild-event-panel wild-event-${escapeAttr(meta.tone)}">
    <div class="wild-event-sigil" aria-hidden="true"></div>
    <div class="wild-event-copy">
      <small>${escapeHtml(region?.name || '野外')} · ${escapeHtml(node?.name || '探索点')}</small>
      <h1>${escapeHtml(meta.title)}</h1>
      <p>${escapeHtml(meta.text)}</p>
    </div>
    <div class="wild-event-actions">${actionHtml}</div>
  </section>`;
}

function renderWildMapPanel(regionCards) {
  const map = state.wildMap;
  const active = wildActivePetView();
  const hp = petHpSummary(active);
  const zones = (map?.zones || []).map(zone => {
    const rect = zone.rect || {};
    const selected = state.selectedRegionId === zone.regionId;
    const style = `left:${(rect.x || 0) * 100}%;top:${(rect.y || 0) * 100}%;width:${(rect.w || 0.2) * 100}%;height:${(rect.h || 0.2) * 100}%`;
    return `<button class="wild-map-zone ${escapeAttr(zone.className || '')} ${selected ? 'is-selected' : ''}" data-region-id="${escapeAttr(zone.regionId)}" style="${escapeAttr(style)}"><b>${escapeHtml(zone.name)}</b><small>${escapeHtml((zone.types || []).map(fmt).join(' / '))}</small></button>`;
  }).join('');
  const nodes = (map?.nodes || []).map(node => {
    const unlocked = wildNodeUnlocked(node);
    const selected = state.selectedWildNodeId === node.id;
    const style = `left:${(node.x || 0.5) * 100}%;top:${(node.y || 0.5) * 100}%`;
    return `<button class="wild-map-node ${selected ? 'is-selected' : ''} ${unlocked ? '' : 'is-locked'}" data-node-id="${escapeAttr(node.id)}" data-region-id="${escapeAttr(node.regionId)}" style="${escapeAttr(style)}" ${unlocked ? '' : 'disabled'}><span></span><b>${escapeHtml(node.name || '探索点')}</b></button>`;
  }).join('');
  const activeNode = (map?.nodes || []).find(n => n.id === state.selectedWildNodeId);
  const activeZone = (map?.zones || []).find(z => z.regionId === (activeNode?.regionId || state.selectedRegionId)) || (map?.zones || [])[0];
  const spawn = activeNode || activeZone?.spawn || map?.playerStart || { x: 0.23, y: 0.72 };
  const playerStyle = `left:${spawn.x * 100}%;top:${spawn.y * 100}%`;
  const background = map?.image ? ` style="background-image:url('${escapeAttr(map.image)}')"` : '';
  const hpClass = hp.fainted ? 'is-fainted' : hp.pct <= 25 ? 'is-low' : '';
  const petName = active ? (active.nickname || active.displayName || active.name || `#${active.pokemonId}`) : '暂无出战精灵';
  const chain = state.wildProgress?.chain || {};
  const currentChain = Math.max(0, Number(chain.count || 0));
  const bestChain = Math.max(0, Number(chain.best || 0));
  return `<aside class="card wild-map wild-game-panel">
    <div class="wild-map-title"><h2>星辉野外保护区</h2><button id="openPokedexFromWild" type="button">图鉴</button></div>
    <div class="wild-game-map"${background}>
      <div class="wild-map-scan"></div>
      ${zones || `<div class="region-grid wild-region-fallback">${regionCards}</div>`}
      ${nodes}
      <span class="wild-player-token" style="${escapeAttr(playerStyle)}"><img src="${escapeAttr(wildPetSprite(active))}" alt="${escapeAttr(petName)}" data-fallback-src="/assets/ui/spirit-logo.svg"></span>
    </div>
    <div class="wild-chain-hud"><span>连续捕捉 <b>${escapeHtml(String(currentChain))}</b></span><span>最佳纪录 <b>${escapeHtml(String(bestChain))}</b></span></div>
    <div class="wild-party-hud ${hpClass}">
      <img src="${escapeAttr(wildPetSprite(active))}" alt="${escapeAttr(petName)}" data-fallback-src="/assets/ui/spirit-logo.svg">
      <div><b>${escapeHtml(petName)}</b><small>${hp.fainted ? '已战败，需要回血道具或答题回血' : `HP ${hp.currentHp}/${hp.maxHp}`}</small><span><i style="width:${escapeAttr(String(hp.pct))}%"></i></span></div>
    </div>
  </aside>`;
}

async function renderWild() {
  if (!state.wildProgress || !state.wildRegions.length) {
    try { await ensureWildState(); }
    catch (e) { $('#wildView').innerHTML = `<div class="card"><h1>野外捕捉</h1><div class="locked-note">${escapeHtml(e.message)}</div></div>`; return; }
  }
  try { await ensureWildMap(); } catch (e) { console.warn('[wild-map]', e); }
  const regionCards = state.wildRegions.map(region => `<button class="region-card ${state.selectedRegionId === region.id ? 'selected' : ''}" data-region-id="${escapeAttr(region.id)}"><span class="region-icon">${escapeHtml(region.icon || '🗺️')}</span><b>${escapeHtml(region.name)}</b><small>${escapeHtml(region.description)}</small><em>${escapeHtml((region.preferredTypes || []).map(fmt).join(' / '))}</em><span>${escapeHtml(region.rarityHint)}</span><strong>探索此区域</strong></button>`).join('');
  // 野外捕捉已统一为原创精灵池，不再提供旧资源/新资源切换。
  const regionMap = renderWildMapPanel(regionCards);
  if (!state.wildEncounter) {
    $('#wildView').innerHTML = `<div class="wild-layout region-layout wild-game-layout">${regionMap}<section class="card wild-scene wild-explore-stage">
      ${renderWildExploreEventPanel()}
      ${renderWildTaskPanel()}
    </section></div>`;
    bindRegionActions();
    bindV2Toggle();
    return;
  }
  // 后端统一返回原创精灵遭遇；保留 mode=creature 只是响应兼容标记。
  if (state.wildEncounter.mode === 'creature' && state.wildEncounter.creature) {
    const c = state.wildEncounter.creature;
    const ratesC = state.wildEncounter.catchRates || {};
    const ballBtnsC = wildBalls.map(ball => {
      const qty = bagQty(ball.id);
      const disabled = qty <= 0 ? 'disabled' : '';
      const rate = Math.round((ratesC[ball.id] || 0) * 100);
      return `<button class="wild-catch-btn" data-ball="${escapeAttr(ball.id)}" ${disabled}>投出${escapeHtml(ball.label)}<small>成功率 ${rate}% · 剩余 ${escapeHtml(String(qty))}</small></button>`;
    }).join('');
    const typesHtml = (c.types || []).length ? typeTags(c.types) : '';
    const lvl = state.wildEncounter.level != null ? `Lv.${escapeHtml(String(state.wildEncounter.level))}` : '';
    const spriteSrc = c.spritePath || `/assets/creatures/${c.id}.png`;
    const wildCreatureSprite = creatureSpritePlayerHtml(c, {
      fallback: spriteSrc,
      className: 'wild-pokemon wild-creature-main wild-creature-animation',
    });
    $('#wildView').innerHTML = `<div class="wild-layout region-layout">${regionMap}<section class="card wild-scene wild-scene-creature"><h1>野外捕捉</h1><p style="color:var(--muted)">捕获精灵后将记入图鉴。生肖灵兽不会进入野外捕捉池。</p><div class="grass-scene wild-encounter-arena"><div class="grass-pixels"></div>${wildCreatureSprite}<img class="throw-card" src="${escapeAttr(wildCaptureCardSprite('poke-ball'))}" alt="卡牌"></div><div class="wild-info"><h2>${escapeHtml(c.displayName || c.name || c.id)} <small>${lvl}</small></h2>${typesHtml}<span class="rarity-badge rarity-${escapeAttr(String(c.rarity || 'common').toLowerCase())}">${escapeHtml(creatureRarityLabel(c.rarity))}</span><p>${escapeHtml(c.description || '一只原创精灵。')}</p></div><div class="wild-actions"><button id="newEncounter">寻找新的草丛</button>${ballBtnsC}</div><div id="wildResult" role="status" aria-live="polite"></div></section></div>`;
    bindRegionActions();
    bindV2Toggle();
    $('#newEncounter').onclick = () => { state.wildEncounter = null; renderWild(); };
    $$('.wild-catch-btn').forEach(b => b.onclick = () => catchWildPokemon(b.dataset.ball));
    return;
  }
  const rates = state.wildEncounter.catchRates || {};
  const needsBattle = !!state.wildEncounter.requiresBattle;
  const battle = state.wildEncounter.battle || null;
  const targetFainted = !!battle?.targetFainted && !battle?.canCatch;
  const hpBar = (label, hp, max) => `<div class="battle-hp"><span>${escapeHtml(label)}</span><div class="hp-track"><i style="width:${escapeAttr(String(Math.max(0, Math.min(100, Math.round((Number(hp || 0) / Math.max(1, Number(max || 1))) * 100)))))}%"></i></div><b>${escapeHtml(String(hp || 0))}/${escapeHtml(String(max || 0))}</b></div>`;
  const turnRows = battle?.turns?.length ? `<div class="battle-turns">${battle.turns.slice(0, 12).map(t => `<div class="battle-turn move-${escapeAttr(t.animation || 'impact')} ${t.actor === 'player' ? 'player-turn' : 'wild-turn'}"><span>${escapeHtml(t.move?.label || '技能')}</span><b>-${escapeHtml(String(t.damage || 0))} HP</b><small>${escapeHtml(t.effectiveness > 1 ? '效果拔群' : t.effectiveness < 1 ? '效果一般' : '正常命中')}</small></div>`).join('')}</div>` : '';
  const battlePanel = battle ? `<div class="wild-battle-panel" aria-label="PK 血量结果">${hpBar('我方', battle.playerHp, battle.playerMaxHp)}${hpBar('野怪', battle.wildHp, battle.wildMaxHp)}${turnRows}<small>${battle.canCatch ? '战胜目标后可捕捉；已进化精灵只能用大师卡牌低概率捕捉。' : '挑战失败，出战精灵已无体力，请先回血。'}</small></div>` : '';
  const ballButtons = wildBalls.map(ball => {
    const qty = bagQty(ball.id);
    const rateValue = Number(rates[ball.id] || 0);
    const disabled = qty <= 0 || needsBattle || targetFainted || (battle?.canCatch && rateValue <= 0) ? 'disabled' : '';
    const rate = Math.round(rateValue * 100);
    return `<button class="wild-catch-btn" data-ball="${escapeAttr(ball.id)}" ${disabled}>投出${escapeHtml(ball.label)}<small>成功率 ${rate}% · 剩余 ${escapeHtml(String(qty))}</small></button>`;
  }).join('');
  // 沈喆 + 许斌：野外精灵显示等级（NG 反馈 2026-05-23）。老 pokemon 模式优先用 server 返回 level，否则按 rarity tier 给等级兜底。
  const tierLevelFallback = { common: 5, uncommon: 8, rare: 12, epic: 18, legendary: 25 }[String(state.wildEncounter.tier || 'common').toLowerCase()] || 5;
  const wildLvl = state.wildEncounter.level != null ? state.wildEncounter.level : tierLevelFallback;
  // 韩明 + 沈喆 2026-05-23：已进化挑战每日失败 3 次锁定（NG 反馈）。
  // 韩明 + 许斌 2026-05-24 (NG 反馈 #46)：锁定不仅要挡"寻找已进化挑战"，也要挡 PK 挑战按钮，否则用户仍可点击发起战斗。
  const ec = state.evolvedChallenge || state.wildEncounter?.evolvedChallenge || { remaining: 3, max: 3, failCount: 0 };
  const ecRemaining = Number(ec.remaining ?? Math.max(0, 3 - Number(ec.failCount || 0)));
  const ecMax = Number(ec.max || 3);
  const ecLocked = isEvolvedChallengeLocked();
  const battleAction = targetFainted
    ? '<span class="battle-ready-note failed">野怪已倒下，等待下次再遇见</span>'
    : state.wildEncounter.requiresBattle
      ? (ecLocked
          ? '<button id="battleEncounter" class="primary evolved-locked" disabled title="今日已进化挑战失败 3 次，明日再战">PK 挑战（今日已锁定，明日再战）</button>'
          : '<button id="battleEncounter" class="primary">PK 挑战</button>')
      : '<span class="battle-ready-note">PK 已胜利，请选择卡牌收服</span>';
  const findEvolvedBtn = ecLocked
    ? `<button id="findBattleEncounter" class="evolved-locked" disabled title="今日已失败 3 次">寻找已进化挑战（今日已锁定，明日再战）</button>`
    : `<button id="findBattleEncounter">寻找已进化挑战（今日剩余 ${ecRemaining}/${ecMax}）</button>`;
  const newEncounterButton = needsBattle && !battle
    ? '<button id="newEncounter" disabled title="已进化精灵必须先完成 PK">必须先 PK，不能换草丛</button>'
    : '<button id="newEncounter">寻找新的草丛</button>';
  // v1.6.3 许斌（NG P0 Proxy 兜底 audit）：sprites 链原写裸 .animatedBest 无可选链，
  // >120 老 pokemonId partial shape 偶尔无 sprites 字段时直接 TypeError 崩页。补 ?. + creatures 兜底。
  const wildPk = state.wildEncounter.pokemon || {};
  state.wildEncounter.pokemon.sprites = state.wildEncounter.pokemon.sprites || {};
  const wildSpriteSrc = state.wildEncounter.pokemon.sprites.icon || `/assets/creatures/${wildPk.id || 0}.png`;
  const wildNameHtml = state.wildEncounter.pokemon.displayName ? escapeHtml(state.wildEncounter.pokemon.displayName) : escapeHtml(wildPk.name || '野生精灵');
  const wildSpriteHtml = creatureSpritePlayerHtml(wildPk, {
    fallback: wildSpriteSrc,
    className: 'wild-pokemon wild-creature-animation',
    alt: wildPk.displayName || wildPk.name || '野怪',
  });
  $('#wildView').innerHTML = `<div class="wild-layout region-layout">${regionMap}<section class="card wild-scene"><h1>野外捕捉</h1><p style="color:var(--muted)">卡牌很宝贵：每次投卡都会消耗 1 个，失败也不会返还；越高级的卡牌倍率越高，越稀有的精灵越难遇见、越难抓。</p><div class="current-region">当前区域：<b>${escapeHtml(state.wildEncounter.region?.name || '未知区域')}</b> · ${escapeHtml(state.wildEncounter.region?.rarityHint || '')}</div><div class="grass-scene wild-encounter-arena"><div class="grass-pixels"></div>${wildSpriteHtml}<img class="throw-card" src="${escapeAttr(wildCaptureCardSprite('poke-ball'))}" alt="卡牌"></div><div class="wild-info"><div class="dexno">N° ${dex(wildPk.id || 0)}</div><h2>${wildNameHtml} <small>Lv.${escapeHtml(String(wildLvl))}</small></h2><span class="rarity-badge">${escapeHtml(state.wildEncounter.tierLabel || '')} / ${escapeHtml(state.wildEncounter.tier || '')}</span><p>${escapeHtml(state.wildEncounter.reason || '')}</p>${battlePanel}</div><div class="wild-actions">${newEncounterButton}${battleAction}${ballButtons}${findEvolvedBtn}</div><div id="wildResult" role="status" aria-live="polite"></div></section></div>`;
  bindRegionActions();
  bindV2Toggle();
  if ($('#newEncounter') && !$('#newEncounter').disabled) $('#newEncounter').onclick = () => { state.wildEncounter = null; renderWild(); };
  $('#findBattleEncounter').onclick = () => findWildEncounter(state.selectedRegionId, 'battle');
  const battleBtn = $('#battleEncounter');
  if (battleBtn) battleBtn.onclick = () => challengeWildEncounter();
  $$('.wild-catch-btn').forEach(b => b.onclick = () => catchWildPokemon(b.dataset.ball));
}

function bindV2Toggle() {
  // 旧切换控件已移除；保留空函数兼容历史调用点。
}

function bindRegionActions() {
  $$('.region-card').forEach(b => b.onclick = () => {
    state.selectedRegionId = b.dataset.regionId;
    const node = (state.wildMap?.nodes || []).find(n => n.regionId === state.selectedRegionId && wildNodeUnlocked(n));
    if (node) state.selectedWildNodeId = node.id;
    state.wildExploreEvent = null;
    renderWild();
  });
  $$('.wild-map-zone').forEach(b => b.onclick = () => {
    state.selectedRegionId = b.dataset.regionId;
    const node = (state.wildMap?.nodes || []).find(n => n.regionId === state.selectedRegionId && wildNodeUnlocked(n));
    if (node) state.selectedWildNodeId = node.id;
    state.wildExploreEvent = null;
    renderWild();
  });
  $$('.wild-map-node').forEach(b => b.onclick = () => exploreWildNode(b.dataset.nodeId));
  const exploreBtn = $('#wildExploreSelected');
  if (exploreBtn) exploreBtn.onclick = () => exploreWildNode(state.selectedWildNodeId);
  const enterBtn = $('#wildEnterEncounter');
  if (enterBtn) enterBtn.onclick = () => findWildEncounter(state.wildExploreEvent?.regionId || state.selectedRegionId);
  const battleEnterBtn = $('#wildEnterBattleEncounter');
  if (battleEnterBtn) battleEnterBtn.onclick = () => findWildEncounter(state.wildExploreEvent?.regionId || state.selectedRegionId, 'battle');
  $$('.wild-claim-task').forEach(b => b.onclick = () => claimWildTask(b.dataset.taskId));
  const dexBtn = $('#openPokedexFromWild');
  if (dexBtn) dexBtn.onclick = () => { state.view = 'pokedex'; renderViews(); };
}

async function exploreWildNode(nodeId = state.selectedWildNodeId) {
  const node = (state.wildMap?.nodes || []).find(n => n.id === nodeId);
  if (!node || !wildNodeUnlocked(node)) return;
  state.selectedWildNodeId = node.id;
  state.selectedRegionId = node.regionId;
  state.wildEncounter = null;
  state.wildExploreEvent = { type: 'searching', nodeId: node.id, regionId: node.regionId };
  await renderWild();
  try {
    const res = await api('/api/wild/explore', { method: 'POST', body: JSON.stringify({ nodeId: node.id }) });
    if (res.user) { state.user = res.user; renderUser(); }
    syncWildProgress(res.progress);
    state.wildExploreEvent = { ...(res.event || {}), healPrompt: !!res.healPrompt };
    if (res.event?.type === 'item-find') {
      const item = res.event.rewardItem || res.event.reward;
      const label = item ? `${item.displayName || itemZh(item.name) || '道具'} x${Number(item.qty || 1)}` : '野外补给';
      window.ppToast?.(`发现 ${label}，已放入背包`, 'success');
    }
    renderWild();
  } catch (e) {
    state.wildExploreEvent = { type: 'idle', nodeId: node.id, regionId: node.regionId };
    $('#wildView').insertAdjacentHTML('beforeend', `<div class="locked-note">${escapeHtml(e.message)}</div>`);
  }
}

async function claimWildTask(taskId) {
  try {
    const res = await api('/api/wild/tasks/claim', { method: 'POST', body: JSON.stringify({ taskId }) });
    if (res.user) { state.user = res.user; renderUser(); }
    syncWildProgress(res.progress);
    window.ppToast?.(`领取成功：${wildTaskRewardText(res.reward)}`, 'success');
    renderWild();
  } catch (e) {
    window.ppToast?.(e.message || '领取失败', 'warning');
    if (e.body?.progress) syncWildProgress(e.body.progress);
    renderWild();
  }
}

async function findWildEncounter(regionId = state.selectedRegionId || 'grassland', mode = '') {
  state.selectedRegionId = regionId;
  $('#wildView').innerHTML = `<div class="card wild-scene"><h1>野外捕捉</h1><div class="grass-scene searching"><div class="grass-pixels"></div></div><p>草丛沙沙作响……捕捉卡牌很宝贵，请谨慎选择。</p></div>`;
  try {
    state.wildEncounter = await api(`/api/wild/encounter?regionId=${encodeURIComponent(regionId)}${mode ? '&mode=' + encodeURIComponent(mode) : ''}`);
    syncWildProgress(state.wildEncounter?.progress);
    // 韩明 2026-05-23：缓存"已进化挑战"今日状态（NG 反馈：失败 3 次当日锁定）
    if (state.wildEncounter && state.wildEncounter.evolvedChallenge) state.evolvedChallenge = state.wildEncounter.evolvedChallenge;
    renderWild();
  } catch (e) {
    if (e && /必须先完成 PK/.test(String(e.message || ''))) {
      window.ppToast?.(e.message || '已进化精灵必须先完成 PK', 'warning');
      renderWild();
      return;
    }
    // 已进化挑战锁定（HTTP 423）友好提示并退回普通寻找
    if (e && (e.status === 423 || /已进化挑战失败 3 次/.test(String(e.message || '')))) {
      state.evolvedChallenge = { date: '', failCount: 3, max: 3, remaining: 0 };
      window.ppToast?.(e.message || '今日已进化挑战失败 3 次，明日再战', 'warning');
      try {
        state.wildEncounter = await api(`/api/wild/encounter?regionId=${encodeURIComponent(regionId)}`);
        syncWildProgress(state.wildEncounter?.progress);
        if (state.wildEncounter && state.wildEncounter.evolvedChallenge) state.evolvedChallenge = state.wildEncounter.evolvedChallenge;
        renderWild();
        return;
      } catch (_) { /* fall through 显示原错误 */ }
    }
    $('#wildView').innerHTML = `<div class="card"><h1>野外捕捉</h1><div class="locked-note">${escapeHtml(e.message)}</div></div>`;
  }
}


// ===== 战斗 BGM（叶澜 + 许斌, NG 决策 32：PK 战斗激烈纯音乐）=====
// 优先用 /assets/audio/battle-bgm.mp3（若 NG 后续投放），否则用 Web Audio API
// 合成一段 BPM 140 激烈风格 loop（4/4 鼓 + 下行 minor synth）。
// 提供顶层 helper：playBattleBgm() / stopBattleBgm()，含 1s fadeIn / fadeOut。
// mute 状态用 localStorage key 'pp:battleBgmMuted' 记忆，默认 false。
const __battleBgmState = { ctx:null, master:null, htmlAudio:null, schedTimer:null, started:false, fadeRaf:null };
// 陆衡 2026-05-24（Bug 14）：mute 状态原用全局 key 'pp:battleBgmMuted'，多账号公共电脑场景下 A 关掉 BGM 后 B 登入也是关闭状态。
// 改为按 user.id 后缀（参考 worldChatCacheKey 模式）；未登录时回退到全局 anon key（默认 false 不影响新用户体验）。
function battleBgmMuteKey() {
  const uid = state && state.user && state.user.id != null ? String(state.user.id) : 'anon';
  return `pp:battleBgmMuted.${uid}`;
}
function isBattleBgmMuted() {
  try { return localStorage.getItem(battleBgmMuteKey()) === '1'; } catch { return false; }
}
function setBattleBgmMuted(muted) {
  try { localStorage.setItem(battleBgmMuteKey(), muted ? '1' : '0'); } catch {}
  const btn = document.getElementById('battleBgmToggle');
  if (btn) { btn.textContent = muted ? '♪ 音乐：关' : '♪ 音乐：开'; btn.setAttribute('aria-pressed', muted ? 'true' : 'false'); }
  if (muted) stopBattleBgm();
}
function __cancelBgmFade() {
  if (__battleBgmState.fadeRaf) {
    cancelAnimationFrame(__battleBgmState.fadeRaf);
    __battleBgmState.fadeRaf = null;
  }
}
function __fadeMasterGain(from, to, durationMs, onDone) {
  __cancelBgmFade();
  const master = __battleBgmState.master;
  if (!master || !__battleBgmState.ctx) { onDone && onDone(); return; }
  const start = performance.now();
  const tick = (now) => {
    const t = Math.min(1, (now - start) / Math.max(1, durationMs));
    const v = from + (to - from) * t;
    try { master.gain.setValueAtTime(Math.max(0, Math.min(1, v)), __battleBgmState.ctx.currentTime); } catch {}
    if (t < 1) {
      __battleBgmState.fadeRaf = requestAnimationFrame(tick);
    } else {
      __battleBgmState.fadeRaf = null;
      onDone && onDone();
    }
  };
  __battleBgmState.fadeRaf = requestAnimationFrame(tick);
}
function __scheduleKick(ctx, dest, t) {
  const o = ctx.createOscillator(); const g = ctx.createGain();
  o.frequency.setValueAtTime(140, t);
  o.frequency.exponentialRampToValueAtTime(50, t + 0.12);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.55, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
  o.connect(g); g.connect(dest);
  o.start(t); o.stop(t + 0.18);
}
function __scheduleHat(ctx, dest, t) {
  const bufSize = Math.floor(ctx.sampleRate * 0.05);
  const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufSize, 2);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 6000;
  const g = ctx.createGain(); g.gain.value = 0.18;
  src.connect(hp); hp.connect(g); g.connect(dest);
  src.start(t);
}
function __scheduleSynth(ctx, dest, t, freq, duration) {
  const o = ctx.createOscillator(); o.type = 'sawtooth';
  o.frequency.setValueAtTime(freq, t);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
  lp.frequency.setValueAtTime(900, t);
  lp.frequency.exponentialRampToValueAtTime(2400, t + 0.08);
  lp.Q.value = 6;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.06, t + duration * 0.6);
  g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  o.connect(lp); lp.connect(g); g.connect(dest);
  o.start(t); o.stop(t + duration + 0.02);
}
function __startSynthBattleBgm() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return false;
  if (!__battleBgmState.ctx) {
    __battleBgmState.ctx = new Ctx();
    __battleBgmState.master = __battleBgmState.ctx.createGain();
    __battleBgmState.master.gain.value = 0;
    __battleBgmState.master.connect(__battleBgmState.ctx.destination);
  }
  const ctx = __battleBgmState.ctx;
  if (ctx.state === 'suspended') { try { ctx.resume(); } catch {} }
  const beatSec = 60 / 140 / 2; // 1/8 拍 ≈ 0.214s
  const riffNotes = [110.00, 82.41, 65.41, 98.00]; // A2 E2 C2 G2
  const scheduleBar = (barStart) => {
    const kickAt = [0, 2, 4, 5];
    const hatAt = [1, 3, 5, 7];
    kickAt.forEach(b => __scheduleKick(ctx, __battleBgmState.master, barStart + b * beatSec));
    hatAt.forEach(b => __scheduleHat(ctx, __battleBgmState.master, barStart + b * beatSec));
    const baseIdx = Math.floor(barStart / (beatSec * 8)) % riffNotes.length;
    __scheduleSynth(ctx, __battleBgmState.master, barStart + 0 * beatSec, riffNotes[baseIdx], beatSec * 4);
    __scheduleSynth(ctx, __battleBgmState.master, barStart + 4 * beatSec, riffNotes[(baseIdx + 1) % riffNotes.length], beatSec * 4);
  };
  const barLen = beatSec * 8;
  let nextBar = ctx.currentTime + 0.05;
  scheduleBar(nextBar); nextBar += barLen;
  scheduleBar(nextBar); nextBar += barLen;
  if (__battleBgmState.schedTimer) clearInterval(__battleBgmState.schedTimer);
  __battleBgmState.schedTimer = setInterval(() => {
    if (!__battleBgmState.started) return;
    while (nextBar - ctx.currentTime < barLen * 1.5) {
      scheduleBar(nextBar);
      nextBar += barLen;
    }
  }, 200);
  return true;
}
function playBattleBgm() {
  if (isBattleBgmMuted()) return;
  if (__battleBgmState.started) return;
  __battleBgmState.started = true;
  // 优先尝试 mp3 文件；若 404 / 解码失败则退回到合成
  const tryFile = () => new Promise(resolve => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const a = new Audio('/assets/audio/battle-bgm.mp3');
    a.loop = true;
    a.volume = 0;
    a.addEventListener('error', () => finish(false), { once: true });
    a.addEventListener('canplaythrough', () => finish(a), { once: true });
    setTimeout(() => finish(false), 1200);
    a.play().catch(() => finish(false));
  });
  tryFile().then(audio => {
    if (!__battleBgmState.started) return;
    if (audio && typeof audio.play === 'function') {
      __battleBgmState.htmlAudio = audio;
      const myAudio = audio;
      const start = performance.now();
      const tick = (now) => {
        // 陆衡 2026-05-24（Bug 23）：tick 内同时校验自身 audio 仍是当前实例，
        // 防止 stopBattleBgm 把 htmlAudio 置 null 后这里仍写 volume 抛 NPE。
        if (!__battleBgmState.htmlAudio || __battleBgmState.htmlAudio !== myAudio) return;
        const t = Math.min(1, (now - start) / 1000);
        try { __battleBgmState.htmlAudio.volume = 0.5 * t; } catch {}
        if (t < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    } else {
      const ok = __startSynthBattleBgm();
      if (ok) __fadeMasterGain(0, 0.5, 1000);
      else __battleBgmState.started = false;
    }
  }).catch(err => { console.warn('[battle-bgm]', err); __battleBgmState.started = false; });
}
function stopBattleBgm() {
  if (!__battleBgmState.started) return;
  __battleBgmState.started = false;
  if (__battleBgmState.htmlAudio) {
    const a = __battleBgmState.htmlAudio;
    const startVol = a.volume;
    const t0 = performance.now();
    // 陆衡 2026-05-24（Bug 21）：fadeout 期间用户若再次触发 playBattleBgm 会新建 audio
    // 实例并赋给 __battleBgmState.htmlAudio。原实现 fadeout 结束时无条件把 htmlAudio
    // 置 null，会把新音轨引用也清掉（新音轨仍在播放，但失去全局引用导致下次 stop
    // 不到、且旧实例的状态校验失效）。改：fade tick 仅操作捕获到的本地 a 引用，
    // 结束时只 pause 自己；只有当 __battleBgmState.htmlAudio 仍是 a 时才置 null。
    const tick = (now) => {
      const t = Math.min(1, (now - t0) / 1000);
      try { a.volume = Math.max(0, startVol * (1 - t)); } catch {}
      if (t < 1) requestAnimationFrame(tick);
      else {
        try { a.pause(); } catch {}
        if (__battleBgmState.htmlAudio === a) __battleBgmState.htmlAudio = null;
      }
    };
    requestAnimationFrame(tick);
    return;
  }
  __fadeMasterGain(__battleBgmState.master?.gain?.value || 0.5, 0, 1000, () => {
    if (__battleBgmState.schedTimer) { clearInterval(__battleBgmState.schedTimer); __battleBgmState.schedTimer = null; }
  });
}
function renderBattleBgmToggle() {
  const muted = isBattleBgmMuted();
  return `<button type="button" id="battleBgmToggle" class="battle-bgm-toggle" aria-pressed="${muted ? 'true' : 'false'}" title="切换 PK 战斗音乐">${muted ? '♪ 音乐：关' : '♪ 音乐：开'}</button>`;
}
function bindBattleBgmToggle() {
  const btn = document.getElementById('battleBgmToggle');
  if (!btn) return;
  btn.onclick = () => {
    const next = !isBattleBgmMuted();
    setBattleBgmMuted(next);
    if (!next) playBattleBgm();
  };
}

// ===== 战斗体验升级（沈喆 + 叶澜 + 许斌）=====
// 1. 出战选择：列出我方所有宠物 + 战力比 + 胜率预估
// 2. 战斗动画：HP 条 + stagger turn log + 伤害浮起 + 克制闪屏
// 3. 失败/胜利结算 + 失败"再战一次"按钮
function estimatePetPower(pet) {
  // 前端粗略估算，与 server estimatePokemonBattlePower 同公式
  const level = Math.max(1, Number(pet.level || 1));
  const friendship = Math.max(0, Number(pet.friendship || 0));
  const total = Number(pet.pokemon?.totalStats || pet.totalStats || 320);
  return Math.round((total * 0.22) + (level * 11) + (friendship * 0.08));
}
function estimateWinRate(myPower, targetPower) {
  if (!targetPower) return 0.5;
  const ratio = myPower / Math.max(1, targetPower);
  return Math.max(0.05, Math.min(0.95, 0.5 + (ratio - 1) * 0.55));
}

async function challengeWildEncounter() {
  const box = $('#wildResult');
  // 韩明 + 许斌 2026-05-24 (NG #46)：client-side 锁定守卫，避免点 PK 后才被 server 423 挡。
  if (isEvolvedChallengeLocked()) {
    window.ppToast?.('今日已进化挑战失败 3 次，明日再战', 'warning');
    if (box) box.innerHTML = `<div class="locked-note">今日已进化挑战失败 3 次，明日再战</div>`;
    return;
  }
  // v1.7.2 许斌（NG P0 "PK 出战伙伴图标全默认徽记 + 名字不对"）：
  // 原用裸 state.user.pokemon（无 displayName/sprites/types 富化，>120 老 ID 图标 404 → 兜底徽记）。
  // 改走 ownedPokemon()，与仓库卡片同源：自动补 dex 元数据 + _mapLegacyIdForOwned 映射，图标/名字才正确。
  const pets = ownedPokemon();
  if (!pets.length) { box.innerHTML = `<div class="locked-note">请先拥有一只精灵。</div>`; return; }
  const target = state.wildEncounter.pokemon;
  // 后端 estimateWildPokemonBattlePower 同公式（粗估）
  const tierBonus = { common: 0, uncommon: 16, rare: 34, epic: 56, legendary: 88 }[String(state.wildEncounter.tier || 'common').toLowerCase()] || 0;
  const targetPower = Math.round((Number(target.totalStats || target.stats ? Object.values(target.stats || {}).reduce((s, v) => s + Number(v || 0), 0) : 300) * 0.28) + tierBonus);
  // 弹出出战选择面板
  const pickHtml = `
    <div class="wild-pick-overlay" role="dialog" aria-label="出战选择">
      <div class="wild-pick-modal">
        <div class="wild-pick-head">
          <h3>选择出战伙伴</h3>
          <small>对手：${escapeHtml(target.displayName || target.name)} <b>Lv.${escapeHtml(String(state.wildEncounter.level != null ? state.wildEncounter.level : (target.level || 1)))}</b> · 战力约 <b>${escapeHtml(String(targetPower))}</b></small>
        </div>
        <div class="wild-pick-list">
          ${pets.map(pet => {
            const myPower = estimatePetPower(pet);
            const win = Math.round(estimateWinRate(myPower, targetPower) * 100);
            const winCls = win >= 60 ? 'good' : win >= 40 ? 'fair' : 'bad';
            const healing = pet.healingUntil && Date.parse(pet.healingUntil) > Date.now();
            const fatigue = Number(pet.fatigue || 0);
            const hp = petHpSummary(pet);
            return `<button class="wild-pick-pet ${pet.active ? 'is-active' : ''} ${hp.fainted ? 'is-fainted' : ''}" data-pet-id="${escapeAttr(pet.instanceId)}" ${hp.fainted ? 'disabled' : ''}>
              <img src="${escapeAttr(pet.sprites?.icon || `/assets/creatures/${encodeURIComponent(pet.id > 120 ? _mapLegacyIdForOwned(pet.id) : (pet.id || pet.pokemonId))}.png`)}" alt="${escapeAttr(pet.nickname || pet.displayName || pet.name || '')}" loading="lazy" decoding="async" data-fallback-src="/assets/ui/spirit-logo.svg">
              <div class="wild-pick-meta">
                <b>${escapeHtml(pet.nickname || pet.displayName || pet.name || `#${pet.pokemonId}`)}</b>
                <small>Lv.${escapeHtml(String(pet.level || 1))} · 战力 ${escapeHtml(String(myPower))} · HP ${escapeHtml(String(hp.currentHp))}/${escapeHtml(String(hp.maxHp))}</small>
                <div class="wild-pick-chips">
                  <span class="chip-winrate ${winCls}">${hp.fainted ? '需要回血' : `胜率约 ${win}%`}</span>
                  ${healing ? '<span class="chip-cooldown">疗伤中</span>' : ''}
                  ${fatigue > 0 ? `<span class="chip-fatigue">疲劳 ${fatigue}</span>` : ''}
                </div>
              </div>
            </button>`;
          }).join('')}
        </div>
        <div class="wild-pick-actions">
          <button class="ghost" id="wildPickCancel">取消</button>
        </div>
      </div>
    </div>`;
  const tmp = document.createElement('div');
  tmp.innerHTML = pickHtml;
  const overlayEl = tmp.firstElementChild;
  // 叶澜 a11y P1：手撸 overlay 也要 restore focus + focus trap + ESC 关闭。
  overlayEl.setAttribute('aria-modal', 'true');
  installModalA11y(overlayEl);
  document.body.appendChild(overlayEl);
  const overlay = overlayEl;
  const cleanup = () => overlay?.remove();
  $('#wildPickCancel').onclick = cleanup;
  overlay.addEventListener('click', e => { if (e.target === overlay) cleanup(); });
  queueMicrotask(() => { try { overlay.querySelector('.wild-pick-pet')?.focus(); } catch {} });
  $$('.wild-pick-pet').forEach(btn => btn.onclick = () => {
    const pet = pets.find(p => String(p.instanceId) === String(btn.dataset.petId));
    cleanup();
    if (pet) runWildBattleAnimation(pet, target, targetPower);
  });
}

// 技能选择装饰按钮：根据宝可梦类型推荐 4 个技能名 (Wave 3-A)
const SKILL_LIBRARY = {
  grass: [{ name:'藤鞭', hint:'稳定输出' }, { name:'寄生种子', hint:'吸血' }, { name:'飞叶快刀', hint:'高暴击' }, { name:'阳光烈焰', hint:'蓄力' }],
  fire: [{ name:'火花', hint:'灼烧' }, { name:'喷射火焰', hint:'高伤害' }, { name:'烈焰冲击', hint:'冲撞' }, { name:'热风', hint:'范围' }],
  water: [{ name:'水枪', hint:'稳定' }, { name:'水流喷射', hint:'先制' }, { name:'冲浪', hint:'范围' }, { name:'冰冻光线', hint:'减速' }],
  electric: [{ name:'电击', hint:'麻痹' }, { name:'十万伏特', hint:'高伤' }, { name:'电光一闪', hint:'先制' }, { name:'打雷', hint:'暴击' }],
  bug: [{ name:'吸取', hint:'吸血' }, { name:'毒针', hint:'中毒' }, { name:'飞弹针', hint:'连击' }, { name:'银色旋风', hint:'范围' }],
  flying: [{ name:'啄', hint:'快速' }, { name:'空气利刃', hint:'高暴击' }, { name:'燕返', hint:'必中' }, { name:'勇鸟猛攻', hint:'高伤' }],
  poison: [{ name:'酸液', hint:'削防' }, { name:'毒粉', hint:'中毒' }, { name:'污泥攻击', hint:'稳定' }, { name:'破坏死光', hint:'蓄力' }],
  normal: [{ name:'撞击', hint:'稳定' }, { name:'体当', hint:'冲撞' }, { name:'踢飞', hint:'范围' }, { name:'剧烈撞击', hint:'高伤' }],
  rock: [{ name:'落石', hint:'稳定' }, { name:'岩崩', hint:'畏缩' }, { name:'尖石攻击', hint:'破阵' }, { name:'岩石爆破', hint:'高伤' }],
  ground: [{ name:'踢沙', hint:'减命中' }, { name:'磁震', hint:'必中' }, { name:'地震', hint:'范围' }, { name:'地裂', hint:'一击' }],
  fighting: [{ name:'踢击', hint:'稳定' }, { name:'空手劈', hint:'暴击' }, { name:'十字劈', hint:'范围' }, { name:'真气拳', hint:'蓄力' }],
  psychic: [{ name:'念力', hint:'稳定' }, { name:'瞬间移动', hint:'撤退' }, { name:'幻象', hint:'减命中' }, { name:'精神干扰', hint:'高伤' }],
  ice: [{ name:'冰冻之风', hint:'减速' }, { name:'冰冻光线', hint:'冻结' }, { name:'极寒之风', hint:'范围' }, { name:'暴风雪', hint:'必中天气' }],
  dragon: [{ name:'龙息', hint:'灼烧' }, { name:'龙之怒', hint:'固定伤害' }, { name:'龙之爪', hint:'稳定' }, { name:'逆鳞', hint:'连击' }],
  ghost: [{ name:'舌舔', hint:'麻痹' }, { name:'阴影球', hint:'稳定' }, { name:'恶梦', hint:'减 HP' }, { name:'催眠术', hint:'睡眠' }],
  dark: [{ name:'咬住', hint:'畏缩' }, { name:'恶之波动', hint:'稳定' }, { name:'欺诈', hint:'借力' }, { name:'神通力', hint:'反击' }],
  steel: [{ name:'金属爪', hint:'升攻' }, { name:'铁尾', hint:'削防' }, { name:'子弹拳', hint:'先制' }, { name:'彗星拳', hint:'高伤' }],
  fairy: [{ name:'魅惑之声', hint:'必中' }, { name:'妖精之风', hint:'稳定' }, { name:'冲击之星', hint:'蓄力' }, { name:'月亮之力', hint:'削特攻' }],
};

function skillsForPet(pet = {}) {
  const types = pet?.pokemon?.types || pet?.types || [];
  const primary = (types[0] || 'normal').toLowerCase();
  const secondary = (types[1] || '').toLowerCase();
  const primaryList = SKILL_LIBRARY[primary] || SKILL_LIBRARY.normal;
  const secondaryList = secondary && SKILL_LIBRARY[secondary] ? SKILL_LIBRARY[secondary] : [];
  const combined = secondaryList.length
    ? [...primaryList.slice(0, 3), { ...secondaryList[0], type: secondary }]
    : primaryList.slice(0, 4);
  return combined.map(s => ({ ...s, type: s.type || primary }));
}

function renderBattleSkillButtons(pet) {
  const skills = skillsForPet(pet);
  return `<div class="battle-skill-buttons" role="group" aria-label="技能选择">
    ${skills.map((s, i) => `<button type="button" class="battle-skill-btn" data-skill-name="${escapeAttr(s.name)}" data-skill-type="${escapeAttr(s.type)}" data-skill-index="${i}"><span class="skill-name">${escapeHtml(s.name)}</span><span class="skill-type" style="background:${typeColors[s.type] || '#999'}">${escapeHtml(typeZh[s.type] || s.type)}</span><span class="skill-hint">${escapeHtml(s.hint || '')}</span></button>`).join('')}
  </div>`;
}

function bindBattleSkillButtons() {
  const stream = $('#battleLogStream');
  $$('.battle-skill-btn').forEach(btn => btn.onclick = () => {
    $$('.battle-skill-btn').forEach(b => b.classList.remove('is-selected'));
    btn.classList.add('is-selected');
    const name = btn.dataset.skillName || '';
    state.lastSkillName = name;
    if (stream) {
      const row = document.createElement('div');
      row.className = 'battle-log-row mine move-impact';
      row.innerHTML = `<span class="battle-log-actor">你</span><span class="battle-log-move">${escapeHtml('使用了 ' + name + '！')}</span><b class="battle-log-dmg">·</b><small class="battle-log-eff">技能预备</small>`;
      stream.appendChild(row);
      stream.scrollTop = stream.scrollHeight;
    }
    const status = $('#battleStatus');
    if (status) status.textContent = `指令：${name}（结算仍按系统配置进行）`;
  });
}

async function runWildBattleAnimation(pet, target, targetPower) {
  const myPower = estimatePetPower(pet);
  const mineAvatar = creatureSpritePlayerHtml(pet, {
    className: 'battle-avatar battle-creature-animation',
    fallback: pet.sprites?.icon || `/assets/creatures/${pet.id > 120 ? _mapLegacyIdForOwned(pet.id) : (pet.id || pet.pokemonId)}.png`,
    alt: pet.nickname || pet.displayName || '',
  });
  const foeAvatar = creatureSpritePlayerHtml(target, {
    className: 'battle-avatar battle-creature-animation',
    fallback: target.sprites?.icon || `/assets/creatures/${target.id}.png`,
    alt: target.displayName || target.name || '',
  });
  // 战斗舞台 HTML，注入到 wildResult
  const stage = `
    <div class="battle-stage" role="status" aria-live="polite">
      <div class="battle-side battle-mine" data-side="mine">
        ${mineAvatar}
        <div class="battle-name">${escapeHtml(pet.nickname || pet.displayName || pet.name || `#${pet.pokemonId}`)}</div>
        <div class="battle-chips"><span class="chip-level">Lv.${escapeHtml(String(pet.level || 1))}</span><span class="chip-power">战力 ${escapeHtml(String(myPower))}</span></div>
        <div class="battle-hpwrap"><div class="battle-hp-track"><i class="battle-hp-fill mine-hp" style="width:100%"></i></div><b class="mine-hp-text">100%</b></div>
        <div class="battle-popups mine-popups"></div>
      </div>
      <div class="battle-vs">
        <span>VS</span>
        <div class="battle-flash"></div>
      </div>
      <div class="battle-side battle-foe" data-side="foe">
        ${foeAvatar}
        <div class="battle-name">${escapeHtml(target.displayName || target.name)}</div>
        <div class="battle-chips"><span class="chip-level">Lv.${escapeHtml(String(state.wildEncounter?.level != null ? state.wildEncounter.level : (target.level || 1)))}</span>${(target.types || []).map(t => `<span class="chip-type" style="background:${typeColors[t] || '#999'}">${escapeHtml(typeZh[t] || t)}</span>`).join('')}<span class="chip-power">战力 ${escapeHtml(String(targetPower))}</span></div>
        <div class="battle-hpwrap"><div class="battle-hp-track"><i class="battle-hp-fill foe-hp" style="width:100%"></i></div><b class="foe-hp-text">100%</b></div>
        <div class="battle-popups foe-popups"></div>
      </div>
    </div>
    <div class="battle-controls">
      <button class="battle-cheer" id="battleCheer">为它加油 <small>(剩 <b id="cheerLeft">2</b>)</small></button>
      ${renderBattleBgmToggle()}
      <small class="battle-status" id="battleStatus">战斗准备中…</small>
    </div>
    ${renderBattleSkillButtons(pet)}
    <div class="battle-log-stream" id="battleLogStream"></div>
    <!-- 叶澜 a11y P1：战斗回合屏幕阅读器播报，与可视 log 平行；视觉隐藏 -->
    <div id="battleAnnouncer" role="status" aria-live="polite" aria-atomic="true" class="sr-only" style="position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0;"></div>`;
  $('#wildResult').innerHTML = stage;
  // 加油按钮 (装饰)
  let cheers = 2;
  let cheerBoostNext = false;
  $('#battleCheer').onclick = () => {
    if (cheers <= 0) return;
    cheers -= 1;
    cheerBoostNext = true;
    $('#cheerLeft').textContent = cheers;
    if (cheers <= 0) $('#battleCheer').disabled = true;
    // 加油动画
    const mineSide = document.querySelector('.battle-mine');
    if (mineSide) {
      mineSide.classList.add('battle-cheering');
      setTimeout(() => mineSide?.classList?.remove('battle-cheering'), 700);
    }
    const status = $('#battleStatus');
    if (status) status.textContent = '士气提升！下一回合命中率 +5%';
  };

  bindBattleBgmToggle();
  playBattleBgm();

  try {
    $('#battleStatus').textContent = '战斗开始！';
    const res = await api('/api/battle/wild-challenge', { method:'POST', body: JSON.stringify({ encounterId: state.wildEncounter.encounterId, petInstanceId: pet.instanceId }) });
    // 异步播放回合动画
    // 张策 PM hotfix 2026-05-24 (NG Bug)：playBattleTurns 内部 line 1749 引用 target.displayName 但函数签名没有 target 参数 → ReferenceError "target is not defined"。改成显式传 target（来自 state.wildEncounter.pokemon）。
    const wildTarget = (state.wildEncounter && state.wildEncounter.pokemon) || {};
    await playBattleTurns(res.battle, wildTarget, { cheerBoostNext });
    // 应用 user / encounter 状态
    state.user = res.user;
    state.wildEncounter.battle = res.battle;
    if (res.catchRates) state.wildEncounter.catchRates = res.catchRates;
    if (res.canCatch) state.wildEncounter.requiresBattle = false;
    // 韩明 + 沈喆 2026-05-23：同步"已进化挑战"今日状态 + 失败 toast。
    if (res.evolvedChallenge) {
      state.evolvedChallenge = res.evolvedChallenge;
      state.wildEncounter.evolvedChallenge = res.evolvedChallenge;
      if (!res.battle?.won) {
        const remaining = Number(res.evolvedChallenge.remaining || 0);
        if (remaining > 0) {
          window.ppToast?.(`挑战失败，今日已进化挑战剩余 ${remaining}/${res.evolvedChallenge.max || 3} 次`, 'warning');
        } else {
          window.ppToast?.('今日已进化挑战失败 3 次，明日再战', 'warning');
        }
      }
    }
    renderUser();
    // 结算（胜利金币雨 / 失败灰化 + 再战）
    await showBattleResult(res);
    stopBattleBgm();
  } catch (e) {
    stopBattleBgm();
    $('#wildResult').innerHTML += `<div class="locked-note">${escapeHtml(e.message)}</div>`;
  }
}

function pushBattlePopup(side, damage, effectiveness) {
  const container = document.querySelector(side === 'player' ? '.mine-popups' : '.foe-popups');
  if (!container) return;
  const el = document.createElement('span');
  el.className = `damage-popup ${effectiveness > 1 ? 'super' : effectiveness < 1 ? 'weak' : ''}`;
  el.textContent = `-${damage}`;
  container.appendChild(el);
  setTimeout(() => el?.remove?.(), 1400);
}

function flashStage(kind) {
  const stage = document.querySelector('.battle-stage');
  if (!stage) return;
  stage.classList.remove('flash-super', 'flash-weak', 'flash-crit');
  void stage.offsetWidth; // restart
  stage.classList.add(kind === 'super' ? 'flash-super' : kind === 'weak' ? 'flash-weak' : 'flash-crit');
  setTimeout(() => stage?.classList?.remove('flash-super', 'flash-weak', 'flash-crit'), 500);
}

// 张策 PM hotfix 2026-05-24 (NG Bug "target is not defined")：原签名缺 target，内部 line 1749 报 ReferenceError。
function playBattleTurns(battle, target, opts = {}) {
  // 兼容老调用 playBattleTurns(battle, opts)（target 漏传时把 opts 当 target，且 target 兜底空对象）
  if (target && typeof target === 'object' && !Array.isArray(target) && (target.cheerBoostNext !== undefined && !target.displayName && !target.name)) {
    opts = target;
    target = {};
  }
  target = target || {};
  return new Promise(resolve => {
    const turns = battle?.turns || [];
    const stream = $('#battleLogStream');
    const mineFill = document.querySelector('.mine-hp');
    const foeFill = document.querySelector('.foe-hp');
    const mineText = document.querySelector('.mine-hp-text');
    const foeText = document.querySelector('.foe-hp-text');
    const status = $('#battleStatus');
    // 张策 PM hotfix 2026-05-24 (NG Bug 野外PK卡住)：兜底超时，万一某个 step 内部 throw 卡住，
    // 8 秒后强制 resolve 进入结算，避免用户看到"打一下就不动"。
    const guardTimer = setTimeout(() => { console.warn('[battle] playBattleTurns guard timeout (8s), force resolve'); resolve(); }, 8000);
    const safeResolve = () => { clearTimeout(guardTimer); resolve(); };
    if (!turns.length) {
      // turns 为空也走结算，让用户看到结果（可能后端只判定胜负无回合详情）
      if (status) status.textContent = '战斗结束，结算中…';
      return setTimeout(safeResolve, 300);
    }
    let i = 0;
    const step = () => {
      if (i >= turns.length) {
        if (status) status.textContent = '战斗结束，结算中…';
        return setTimeout(safeResolve, 500);
      }
      // 包一层 try/catch，单回合 throw 不卡死整场战斗
      try {
      const t = turns[i];
      const hpRatio = Math.max(0, Math.round((Number(t.targetHp || 0) / Math.max(1, Number(t.targetMaxHp || 1))) * 100));
      // 攻击动画
      const attackerSel = t.actor === 'player' ? '.battle-mine' : '.battle-foe';
      const defenderSel = t.target === 'wild' ? '.battle-foe' : '.battle-mine';
      const attacker = document.querySelector(attackerSel);
      const defender = document.querySelector(defenderSel);
      attacker?.classList.add('is-attacking');
      defender?.classList.add('is-hit');
      setTimeout(() => attacker?.classList.remove('is-attacking'), 380);
      setTimeout(() => defender?.classList.remove('is-hit'), 480);
      // 伤害浮起
      pushBattlePopup(t.target === 'wild' ? 'wild' : 'player', t.damage, t.effectiveness);
      // 克制闪屏
      if (t.effectiveness > 1) flashStage('super');
      else if (t.effectiveness < 1) flashStage('weak');
      // 更新 HP 条
      if (t.target === 'wild') {
        if (foeFill) foeFill.style.width = hpRatio + '%';
        if (foeText) foeText.textContent = hpRatio + '%';
      } else {
        if (mineFill) mineFill.style.width = hpRatio + '%';
        if (mineText) mineText.textContent = hpRatio + '%';
      }
      // 加 log 行
      if (stream) {
        const row = document.createElement('div');
        row.className = `battle-log-row ${t.actor === 'player' ? 'mine' : 'foe'} move-${escapeAttr(t.animation || 'impact')}`;
        row.innerHTML = `<span class="battle-log-actor">${escapeHtml(t.actorName || (t.actor === 'player' ? '我方' : '对手'))}</span><span class="battle-log-move">${escapeHtml(t.move?.label || '技能')}</span><b class="battle-log-dmg">-${escapeHtml(String(t.damage || 0))}</b><small class="battle-log-eff">${t.effectiveness > 1 ? '效果拔群！' : t.effectiveness < 1 ? '效果一般' : '正常命中'}</small>`;
        stream.appendChild(row);
        stream.scrollTop = stream.scrollHeight;
      }
      if (status) status.textContent = `回合 ${t.turn} · ${t.actor === 'player' ? '我方出招' : '对手反击'}`;
      // 叶澜 a11y P1：每回合一行总结播报，伤害浮字本身是装饰元素无 aria 通告。
      // 示例："你方对 XX 造成 23 伤害（效果拔群）" / "对手对你造成 12 伤害"。
      const announcer = document.getElementById('battleAnnouncer');
      if (announcer) {
        const targetName = (t.actor === 'player')
          ? (target.displayName || target.name || '对手')
          : (pet.nickname || pet.name || '我方');
        const subject = t.actor === 'player' ? '你方' : '对手';
        const effLabel = t.effectiveness > 1 ? '，效果拔群' : t.effectiveness < 1 ? '，效果一般' : '';
        announcer.textContent = `${subject}对${targetName}造成 ${Number(t.damage || 0)} 点伤害${effLabel}`;
      }
      } catch (err) {
        // 张策 PM hotfix 2026-05-24：单回合 throw 不卡死，继续下一回合
        console.error('[battle] step throw, continue next turn:', err);
      }
      i += 1;
      setTimeout(step, 720);
    };
    step();
  });
}

async function showBattleResult(res) {
  const box = $('#wildResult');
  if (!box) return;
  const battle = res.battle || {};
  const won = !!battle.won;
  const fainted = !!battle.targetFainted;
  const canCatch = !!res.canCatch;
  const stage = document.querySelector('.battle-stage');
  let resultPanel;
  if (won || fainted) {
    if (stage) stage.classList.add('battle-victory');
    // 胜利：金币雨 + 题卡式结算
    resultPanel = `
      <div class="battle-result win">
        <div class="coin-rain" aria-hidden="true">${Array.from({length:14}).map((_,i)=>`<span style="--i:${i}"></span>`).join('')}</div>
        <h3>${fainted ? '野怪倒下！' : 'PK 胜利！'}</h3>
        <div class="battle-reward-grid">
          <div class="reward-card"><b>XP</b><span>+${escapeHtml(String(battle.expGained || 0))}</span></div>
          <div class="reward-card"><b>友爱度</b><span>+${escapeHtml(String(won ? 3 : 1))}</span></div>
          <div class="reward-card"><b>剩余 HP</b><span>${escapeHtml(String(Math.round((battle.playerHp || 0) / Math.max(1, battle.playerMaxHp || 1) * 100)))}%</span></div>
        </div>
        <small>${fainted ? '直接打倒后本次无法捕捉。' : '已获得本次捕捉资格，对方 HP 越低捕捉率越高。'}</small>
      </div>`;
  } else {
    if (stage) stage.classList.add('battle-defeat');
    // 失败：灰化 + X + 惩罚清单
    const penalty = res.penalty || {};
    const retry = res.retryStatus || { remaining: 0, max: 3 };
    const weakness = penalty.weaknessHint;
    resultPanel = `
      <div class="battle-result loss">
        <div class="defeat-cross" aria-hidden="true"><span>✕</span></div>
        <h3>挑战失败</h3>
        <ul class="penalty-list">
          ${penalty.applied ? `
            <li>友爱度 ${escapeHtml(String(penalty.friendshipDelta || -2))}</li>
            <li>经验 ${escapeHtml(String(penalty.expDelta || 0))}（损失约 10%）</li>
            <li>疲劳 +${escapeHtml(String(penalty.fatigueDelta || 2))}</li>
            <li>疗伤冷却 10 分钟（期间战力 -20%）</li>
          ` : '<li>本次没有触发惩罚（开发模式）</li>'}
        </ul>
        ${weakness ? `<div class="weakness-hint"><b>侦察情报</b><small>对手「${escapeHtml(typeZh[weakness.defenderType] || weakness.defenderType)}」属性，可用 ${weakness.weakAgainst.map(t => escapeHtml(typeZh[t] || t)).join('、')} 类技能克制</small></div>` : ''}
        <div class="battle-retry-row">
          <button class="primary" id="battleRetry" ${(retry.remaining > 0 && !isEvolvedChallengeLocked()) ? '' : 'disabled'} title="${isEvolvedChallengeLocked() ? '今日已进化挑战失败 3 次，明日再战' : ''}">${isEvolvedChallengeLocked() ? '再战一次（今日已锁定，明日再战）' : `再战一次（今日剩 ${escapeHtml(String(retry.remaining || 0))} / ${escapeHtml(String(retry.max || 3))} 次）`}</button>
          <button class="ghost" id="battleGiveUp">放弃，换只</button>
        </div>
      </div>`;
  }
  // 在战斗 stage 下方显示结算面板
  const wrap = document.createElement('div');
  wrap.innerHTML = resultPanel;
  box.appendChild(wrap.firstElementChild);
  // 重渲 wild scene 以同步捕捉卡牌 / 区域 / 状态 chip
  // 但保留当前结算面板：用 setTimeout 让用户看 4 秒后再 re-render
  // 陆衡 + 许斌 2026-05-24（Bug 27）：用户在 4 秒内点"再战一次"会触发新战斗，但旧的
  // 4 秒 setTimeout 仍在排队 — fire 时会把正在战斗的 stage 冲掉。修复：把 timer id
  // 存到 module-level __battleResultTimer，retry / give-up / view 变化时 clearTimeout 取消。
  clearBattleResultTimer();
  __battleResultTimer = setTimeout(() => {
    __battleResultTimer = null;
    try {
      if (state.view !== 'wild') return; // 用户已切走，跳过 re-render
      // 用户已进入新战斗（wildEncounter 已重新 setup），不要冲掉新 stage
      if (document.querySelector('.battle-stage')?.classList.contains('battle-active')) return;
      const savedResult = $('.battle-result')?.outerHTML || '';
      renderWild();
      if (savedResult && $('#wildResult')) $('#wildResult').innerHTML = savedResult;
      // 重新绑定 retry 按钮（因为 DOM 重渲了）
      bindBattleResultActions();
    } catch {}
  }, 4000);
  bindBattleResultActions();
}

// 陆衡 + 许斌 2026-05-24（Bug 27）：战斗结束后 4s 延迟 re-render 的 timer 引用，
// 任何会让结算面板失效的操作（retry / give-up / view 切换 / 新挑战开始）都应该 clear 它。
let __battleResultTimer = null;
function clearBattleResultTimer() {
  if (__battleResultTimer) { clearTimeout(__battleResultTimer); __battleResultTimer = null; }
}

function bindBattleResultActions() {
  const retryBtn = document.getElementById('battleRetry');
  if (retryBtn) retryBtn.onclick = async () => {
    // 韩明 + 许斌 2026-05-24 (NG #46)：再战前先 client-side 判一道 evolvedChallenge 锁定，避免发起后又被 423 挡。
    if (isEvolvedChallengeLocked()) {
      window.ppToast?.('今日已进化挑战失败 3 次，明日再战', 'warning');
      retryBtn.disabled = true;
      return;
    }
    // 陆衡 + 许斌 2026-05-24（Bug 27）：retry 之前必须取消 4s setTimeout，否则 3 秒后 renderWild
    // 会把正在 fadein 的新战斗 stage 冲掉，UI 闪现一下就跳回野外列表。
    clearBattleResultTimer();
    retryBtn.disabled = true;
    try {
      const r = await api('/api/battle/wild-retry', { method:'POST' });
      // 韩明 + 许斌 2026-05-24 (NG #46)：retry response 现在带 evolvedChallenge / user，及时同步给前端，
      // 让 PK 按钮 / 寻找已进化按钮的 disabled 状态在重打前就是最新值。
      if (r && r.evolvedChallenge) {
        state.evolvedChallenge = r.evolvedChallenge;
        if (state.wildEncounter) state.wildEncounter.evolvedChallenge = r.evolvedChallenge;
      }
      if (r && r.user) state.user = r.user;
      // 重新打开出战选择
      challengeWildEncounter();
    } catch (e) {
      retryBtn.disabled = false;
      const box = $('#wildResult');
      if (box) box.insertAdjacentHTML('beforeend', `<div class="locked-note">${escapeHtml(e.message)}</div>`);
      // 423 锁定：刷一下 state.evolvedChallenge 防止按钮还误开
      if (e && e.status === 423) {
        state.evolvedChallenge = { date: '', failCount: 3, max: 3, remaining: 0 };
      }
    }
  };
  const giveUp = document.getElementById('battleGiveUp');
  if (giveUp) giveUp.onclick = () => {
    // Bug 27：放弃后用户可能立刻切 view 或继续别的操作，
    // 4s 后的 renderWild 没必要发生，主动取消。
    clearBattleResultTimer();
    stopBattleBgm();
    $('#wildResult').innerHTML = '';
  };
}

async function renderPokedex() {
  try {
    const r = await api('/api/pokedex');
    const entries = r.entries || [];
    // v1.6.0 许斌（NG 版权清洗 - 前端）：dex-entry fallback /assets/pokemon/icons/ → /assets/creatures/{id}.png + 加 onerror 兜底
    // v1.6.3 许斌（NG P0 Proxy 兜底 audit）：entry.pokemon partial shape 兜底（>120 老 ID 遇见过的情况）
    const rows = entries.map(entry => {
      entry.pokemon = entry.pokemon || {};
      const ep = entry.pokemon || {};
      const entryNameHtml = entry.pokemon.displayName ? escapeHtml(entry.pokemon.displayName) : escapeHtml(ep.displayName || fmt(ep.name || ''));
      return `<div class="card dex-entry ${entry.caught ? 'caught' : 'seen'}"><img src="${escapeAttr(ep.sprites?.icon || `/assets/creatures/${ep.id || 0}.png`)}" alt="${escapeAttr(ep.displayName || ep.name || '精灵')}" loading="lazy" decoding="async" data-fallback-src="/assets/ui/spirit-logo.svg"><div><div class="dexno">N° ${dex(ep.id || 0)}</div><h3>${entryNameHtml}</h3>${typeTags(ep.types || [])}<p><b>${entry.caught ? '已捕获' : '已遇见'}</b> · ${escapeHtml(entry.tierLabel || '')} / ${escapeHtml(entry.tier || '')}</p><small>遇见 ${escapeHtml(String(entry.seenCount || 0))} 次 · 捕获 ${escapeHtml(String(entry.caughtCount || 0))} 次 · 首遇 ${escapeHtml((entry.firstSeenAt || '').slice(0, 10))}${entry.firstCaughtAt ? ` · 首捕 ${escapeHtml(entry.firstCaughtAt.slice(0, 10))}` : ''}</small></div></div>`;
    }).join('');
    const dexEmptyHtml = '<div class="pp-empty-state"><div class="pp-empty-icon" aria-hidden="true">🔍</div><div class="pp-empty-title">图鉴等着你来填满 — 去野外探索吧！</div><div class="pp-empty-text">每捕捉一只精灵都会在这里留下条目。</div><button type="button" class="pp-empty-cta" data-go-view="wild">前往野外</button></div>';
    $('#pokedexView').innerHTML = `<div class="card"><h1>捕捉图鉴</h1><p style="color:var(--muted)">只展示已遇见精灵；遭遇即 seen，捕获成功才 caught。</p><div class="dex-summary"><span>Seen <b>${escapeHtml(String(r.summary.seenCount))}</b></span><span>Caught <b>${escapeHtml(String(r.summary.caughtCount))}</b></span><span>Total <b>${escapeHtml(String(r.summary.total))}</b></span></div>${entries.length ? `<div class="pokedex-grid">${rows}</div>` : dexEmptyHtml}</div>`;
    bindViewLinks($('#pokedexView'));
  } catch(e) {
    $('#pokedexView').innerHTML = `<div class="card"><h1>捕捉图鉴</h1><div class="locked-note">${escapeHtml(e.message)}</div></div>`;
  }
}

async function catchWildPokemon(ball) {
  const box = $('#wildResult');
  $$('.wild-catch-btn').forEach(b => b.disabled = true);
  const throwCard = $('.throw-card');
  if (throwCard) {
    throwCard.src = wildCaptureCardSprite(ball);
    throwCard.alt = itemZh(ball);
    throwCard.classList.remove('catch-throw');
    void throwCard.offsetWidth;
    throwCard.classList.add('catch-throw');
  }
  box.innerHTML = `<div class="toast rpg-toast pending">${escapeHtml(itemZh(ball))} 飞出去了……</div>`;
  try {
    const res = await api('/api/wild/catch', { method:'POST', body: JSON.stringify({ encounterId: state.wildEncounter.encounterId, ball }) });
    if (res.user) { state.user = res.user; renderUser(); }
    syncWildProgress(res.progress);
    if (res.mode === 'creature') {
      const name = res.creature?.displayName || res.creature?.name || res.creature?.id || '原创精灵';
      if (res.success) window.ppToast(`捕获 ${name}！已记入图鉴`, 'success');
      else window.ppToast(`${name} 逃脱了`, 'warn');
      const msg = res.success ? `捕获 ${escapeHtml(name)}！已记入图鉴。` : `${escapeHtml(name)} 逃脱了，再试一次需要新的遭遇。`;
      box.innerHTML = `<div class="toast ${res.success ? 'success-note' : 'error-note'} reward-pop"><b>${res.success ? '捕获成功' : '逃脱了'}</b><p>${msg}</p><small>成功率 ${Math.round((res.chance || 0) * 100)}%</small></div><button class="primary" id="wildAgain">继续探索</button><button id="wildGoCreatures">查看图鉴</button>`;
      state.wildEncounter = null;
      state.wildExploreEvent = null;
      $('#wildAgain').onclick = () => renderWild();
      const goBtn = $('#wildGoCreatures');
      if (goBtn) goBtn.onclick = () => { state.view = 'pokedex'; renderViews(); };
      return;
    }
    // v1.6.3 许斌（NG P0 Proxy 兜底 audit）：res.pokemon partial shape 兜底（>120 老 ID 旧路径）
    const caughtName = res.pokemon?.displayName || res.pokemon?.name || '伙伴';
    if (res.success) window.ppToast(`捕获成功！${caughtName} 加入仓库`, 'success');
    else window.ppToast(`${caughtName} 逃脱了`, 'warn');
    const message = res.success ? `捕获成功！${escapeHtml(caughtName)} 加入精灵仓库。` : `${escapeHtml(caughtName)} 逃脱了，再试一次需要新的遭遇。`;
    box.innerHTML = `<div class="toast ${res.success ? 'success-note' : 'error-note'} reward-pop"><b>${res.success ? '捕获成功' : '逃脱了'}</b><p>${message}</p><small>成功率 ${Math.round((res.chance || 0) * 100)}%</small></div><button class="primary" id="wildAgain">继续探索</button>`;
    state.wildEncounter = null;
    state.wildExploreEvent = null;
    $('#wildAgain').onclick = () => renderWild();
  } catch(e) {
    box.innerHTML = `<div class="locked-note">${escapeHtml(e.message)}</div>`;
    $$('.wild-catch-btn').forEach(b => b.disabled = bagQty(b.dataset.ball) <= 0);
  } finally {
    $('.throw-card')?.classList.remove('catch-throw');
  }
}

function renderPathPanel(path) {
  if (!path?.nodes) return '<div class="learning-panel"><h3>课程地图</h3><p>课程地图加载中。</p></div>';
  // Wave 3-C：当所有节点都还锁着时，给一个友好的引导卡（而不是冷冰冰一排 🔒）
  const allLocked = path.nodes.length > 0 && path.nodes.every(n => n.status === 'locked');
  if (allLocked) {
    return `<div class="learning-panel"><h3>课程地图 / 学习路径</h3><div class="pp-empty-state"><div class="pp-empty-icon" aria-hidden="true">🌟</div><div class="pp-empty-title">完成首日任务即可解锁第一关</div><div class="pp-empty-text">先去“每日任务”做几题，路径就会亮起来。</div><button type="button" class="pp-empty-cta" data-go-view="daily">查看每日任务</button></div></div>`;
  }
  const statusIcon = n => n.status === 'completed' ? '✓' : n.status === 'available' ? '▶' : '🔒';
  const groups = path.nodes.reduce((acc, n) => {
    const key = n.chapter || n.subjectName || subjectLabel(n.subject) || '默认章节';
    (acc[key] ||= []).push(n);
    return acc;
  }, {});
  const nodeHtml = n => `<div class="road-node ${n.status} ${path.nextNode?.id === n.id ? 'current' : ''}"><div class="road-marker"><span class="road-index">${escapeHtml(String(n.order))}</span><span class="road-icon">${statusIcon(n)}</span></div><div class="road-card"><b>${escapeHtml(n.title)}</b><small>${escapeHtml(n.chapter || '')} · ${escapeHtml(n.subjectName || subjectLabel(n.subject))} · ${escapeHtml(n.knowledgePoint)} · D${n.recommendedDifficulty}</small><span>${n.status === 'completed' ? `已完成${n.completedAt ? ' · ' + escapeHtml(n.completedAt.slice(0, 10)) : ''}` : n.status === 'available' ? '当前可挑战关卡' : '前置关卡完成后解锁'} · 奖励 ${n.reward.exp} EXP / ${escapeHtml(itemZh(n.reward.item))}</span>${n.status === 'available' ? `<button class="primary path-challenge" data-node-id="${escapeAttr(n.id)}">开始挑战</button>` : n.status === 'completed' ? `<button class="path-challenge" data-node-id="${escapeAttr(n.id)}">复习挑战</button>` : '<button disabled>锁定</button>'}</div></div>`;
  const chapterHtml = ([chapter, nodes]) => {
    const completed = nodes.filter(n => n.status === 'completed').length;
    return `<section class="road-group"><h4>${escapeHtml(chapter)} <small>${completed}/${nodes.length} 已完成</small></h4>${nodes.map(nodeHtml).join('')}</section>`;
  };
  return `<div class="learning-panel path-panel"><h3>课程地图 / 学习路径</h3><p>当前年级：${escapeHtml(gradeLabel(path.grade))} · 下一关：<b>${escapeHtml(path.nextNode?.title || '-')}</b></p><div class="roadmap">${Object.entries(groups).map(chapterHtml).join('')}</div><div id="pathMsg"></div></div>`;
}

function renderLearningMapOverview(path, daily, accuracy, nextAction) {
  const nextNode = path?.nextNode;
  const focusNodes = path?.nodes ? path.nodes.slice(0, 6) : [];
  const statusText = n => n.status === 'completed' ? '已完成' : n.status === 'available' ? '可挑战' : '待解锁';
  const nodeStrip = focusNodes.length ? focusNodes.map(n => `<span class="learning-node-focus ${escapeAttr(n.status)} ${nextNode?.id === n.id ? 'current' : ''}"><b>${escapeHtml(String(n.order))}</b><small>${escapeHtml(n.title)}</small><em>${escapeHtml(statusText(n))}</em></span>`).join('') : '<span class="learning-node-focus empty"><b>?</b><small>课程地图加载中</small><em>稍后再试</em></span>';
  return `<section class="learning-map-hero" aria-label="学习地图"><span class="eyebrow">Learning Map</span><h1>学习地图</h1><p>把训练、每日任务、错题和副本压到同一张地图：先看今日训练，再冲下一节点。</p><div class="learning-map-stats"><span><b>${escapeHtml(String(daily.answered || 0))}</b><small>今日训练</small></span><span><b>${escapeHtml(String(daily.correct || 0))}</b><small>今日答对</small></span><span><b>${escapeHtml(String(accuracy))}%</b><small>总正确率</small></span></div><div class="learning-map-actions" aria-label="学习地图关键入口"><button type="button" class="primary learning-map-action learning-map-focus-lesson">今日训练<small>${escapeHtml(nextAction)}</small></button><button type="button" class="learning-map-action" data-node-id="${escapeAttr(nextNode?.id || '')}" ${nextNode?.id ? '' : 'disabled'}>下一节点<small>${escapeHtml(path?.nextNode?.title || '暂无可挑战节点')}</small></button><button type="button" class="learning-map-action" data-go-view="wrongbook">错题复习<small>重练薄弱点</small></button><button type="button" class="learning-map-action" data-go-view="dungeon">副本入口<small>主题连战</small></button></div><div class="learning-node-strip" aria-label="学习路径前六个节点">${nodeStrip}</div></section>`;
}

async function completePathNode(nodeId) {
  try {
    const res = await api('/api/learning/path/' + nodeId + '/complete', { method:'POST' });
    state.user = res.user;
    window.ppToast('学习路径节点已保存', 'success');
    renderUser();
    await renderTraining();
  } catch(e) {
    const box = $('#pathMsg');
    if (box) box.innerHTML = `<div class="locked-note">${escapeHtml(e.message)}</div>`;
  }
}

async function renderTraining() {
  const pets = ownedPokemon();
  if (!pets.length) { $('#trainingView').innerHTML = `<div class="card"><h1>学习训练</h1><div class="pp-empty-state"><div class="pp-empty-icon" aria-hidden="true">📚</div><div class="pp-empty-title">还没有训练伙伴</div><div class="pp-empty-text">先去首页开启新手召唤胶囊，伙伴一到位就能开始练题。</div><button type="button" class="pp-empty-cta" data-go-view="home">回到首页</button></div></div>`; bindViewLinks($('#trainingView')); return; }
  const active = pets.find(p => p.active) || pets[0];
  const pathData = await api('/api/learning/path').catch(() => ({ path: null }));
  const today = gameDayKey();
  const rawDaily = state.user.daily || {};
  const daily = rawDaily.date === today ? rawDaily : { date: today, answered: 0, correct: 0 };
  const learning = state.user.learning || {};
  const accuracy = learning.totalAnswered ? Math.round((learning.correctAnswered || 0) / learning.totalAnswered * 100) : 0;
  const rec = state.user.learningRecommendations;
  const nextAction = rec?.nextActions?.[0] || '完成 5 题训练';
  // v1.7.2 许斌 件2：科目下拉按用户年级动态生成（小学不出现物理化学，大学出哲学/医学等）。
  const trainGrade = Number(state.user.profile?.grade) || 1;
  const subjectOptionsHtml = subjectsForGrade(trainGrade)
    .map(sub => `<option value="${escapeAttr(sub.key)}">${sub.emoji} ${escapeHtml(sub.label)}</option>`)
    .join('');
  $('#trainingView').innerHTML = `<div class="training-layout learning-map-shell"><section class="card learning-map-main">${renderLearningMapOverview(pathData.path, daily, accuracy, nextAction)}<div class="learning-quick-train"><h2>今日训练</h2><p style="color:var(--muted)">按年龄和年级生成题目；同年级不同用户会得到不同参数、题型顺序和选项。答对后当前训练宠物获得经验，高难度题有机会掉落进化道具。</p><form id="lessonForm" class="lesson-form"><label>训练宠物<select name="instanceId">${pets.map(p => `<option value="${escapeAttr(p.instanceId)}" ${p.instanceId===active.instanceId?'selected':''}>${escapeHtml(p.displayName)} Lv.${escapeHtml(p.level||1)}</option>`).join('')}</select></label><label>科目<select name="subject">${subjectOptionsHtml}</select></label><label>难度<select name="difficulty"><option value="1">D1 入门</option><option value="2">D2 基础</option><option value="3">D3 标准</option><option value="4">D4 提高</option><option value="5">D5 挑战（进化道具）</option><option value="6">D6 拓展（稀有奖励）</option></select></label><button class="primary">开始 5 题训练</button></form><div id="questionBox"></div></div>${renderPathPanel(pathData.path)}</section><aside class="card learning-map-side"><h2>学习档案</h2><p>年龄：${state.user.profile?.age} · 年级：${state.user.profile?.grade}</p><p>目标：${escapeHtml(state.user.profile?.goal || '快乐学习')}</p><p>正确率：${accuracy}%</p><p>当前连胜：${state.user.learning?.streak || 0} · 最佳连胜：${state.user.learning?.bestStreak || 0}</p>${recommendationsHtml(state.user.learningRecommendations)}${achievementsHtml(state.user.achievements)}<h3>训练伙伴</h3>${pets.map(p => `<div class="mini-pet"><img src="${escapeAttr(p.sprites?.icon || `/assets/creatures/${p.id || p.pokemonId || 0}.png`)}" alt="${escapeAttr(p.displayName || p.name || '')}" loading="lazy" decoding="async" data-fallback-src="/assets/ui/spirit-logo.svg"><div><b>${escapeHtml(p.displayName)}</b>${expBar(p)}${typeBoostText(p.types || []).length ? `<small>${typeBoostText(p.types || []).map(t => escapeHtml(t)).join('；')}</small>` : ''}</div></div>`).join('')}</aside></div>`;
  $('#lessonForm').onsubmit = startLesson;
  bindViewLinks($('#trainingView'));
  $$('.learning-map-action[data-node-id]').forEach(b => b.onclick = () => startPathChallenge(b.dataset.nodeId));
  $$('.path-challenge').forEach(b => b.onclick = () => startPathChallenge(b.dataset.nodeId));
  // NG 反馈修：「今日训练」按钮原绑 data-go-view=training，已在 training 视图点了没反应。
  // 改为滚动并聚焦 #lessonForm，让 NG 立即看到表单并可一键开始 5 题训练。
  $$('.learning-map-focus-lesson').forEach(b => b.onclick = () => {
    const form = $('#lessonForm');
    if (!form) return;
    try { form.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch { form.scrollIntoView(); }
    const submitBtn = form.querySelector('button.primary');
    if (submitBtn) { try { submitBtn.focus({ preventScroll: true }); } catch { submitBtn.focus(); } }
  });
}

async function startPathChallenge(nodeId) {
  try {
    const res = await api('/api/learning/path/' + nodeId + '/challenge/start', { method:'POST', body: JSON.stringify({ instanceId: $('#lessonForm [name="instanceId"]')?.value }) });
    state.lesson = res; state.currentQuestion = res.question;
    $('#questionBox').innerHTML = `<div class="question-card challenge-shell"><h2>${escapeHtml(res.node.title)}</h2><p style="color:var(--muted)">节点挑战：答对 ${res.passCorrect}/${res.progress.count} 题即可通过。通过后自动完成节点并发放节点奖励；复习不会重复领取节点奖励。</p><div id="pathChallengeQuestion"></div></div>`;
    renderQuestion(res.question, res.progress, '#pathChallengeQuestion');
  } catch(e) {
    const box = $('#pathMsg');
    if (box) box.innerHTML = `<div class="locked-note">${escapeHtml(e.message)}</div>`;
  }
}

async function startLesson(e) {
  e.preventDefault();
  const body = JSON.stringify(Object.fromEntries(new FormData(e.target)));
  try {
    const res = await api('/api/lesson/start', { method:'POST', body });
    state.lesson = res; state.currentQuestion = res.question; renderQuestion(res.question, res.progress);
  } catch (err) {
    // v1.7.2 许斌 件2：越级学科友好提示（后端 SUBJECT_NOT_ALLOWED_FOR_GRADE）。api() 已 toast 原始文案，这里覆盖成友好文案。
    if (err.code === 'SUBJECT_NOT_ALLOWED_FOR_GRADE' || err.code === 'DUNGEON_SUBJECT_NOT_ALLOWED_FOR_GRADE') {
      try { window.ppToast('该学科未对你的年级开放', 'warn'); } catch {}
      const box = $('#questionBox');
      if (box) box.innerHTML = `<div class="locked-note">该学科未对你的年级开放，请换一个科目。</div>`;
      return;
    }
    const box = $('#questionBox');
    if (box) box.innerHTML = `<div class="locked-note">${escapeHtml(err.message)}</div>`;
  }
}

// v1.8 NG 2026-06-02（"进副本只显示通关奖励、不出题"真因 = 重复 id）：训练/错题本/副本都建 id="questionBox"，
//   HTML id 重复时 querySelector('#questionBox') 只命中 DOM 里第一个（通常是训练视图的隐藏 #questionBox），
//   于是逛过训练后再进副本，题目被塞进别的隐藏视图，副本里就空了。默认改成"当前可见视图内的 #questionBox"，
//   保证题目永远渲染进正在显示的那个视图（训练/副本/错题本通用）。
function renderQuestion(q, progress, target = '.view:not(.hide) #questionBox') {
  const pct = Math.max(0, Math.min(100, Math.round((progress.index) / progress.count * 100)));
  // P0 题型扩展（韩明 / 2026-05-24）：按 q.type 路由不同 UI；缺省/历史题目按 single-choice 走，与原 4 按钮一致。
  const type = q.type || (Array.isArray(q.choices) ? 'single-choice' : 'single-choice');
  const headerHtml = `<div class="question-progress"><div><b>第 ${progress.index + 1} / ${progress.count} 题</b><small>${state.lesson?.mode === 'path-challenge' ? '关卡挑战' : '学习训练'}</small></div><div class="bar"><i style="width:${pct}%"></i></div></div><p class="question-prompt">${escapeHtml(q.prompt)}</p>`;
  let bodyHtml = '';
  if (type === 'fill-in-blank') {
    bodyHtml = `<div class="answer-input-wrap"><input type="text" class="answer-input fill-in-blank-input" maxlength="80" autocomplete="off" placeholder="在此输入答案" aria-label="填空答案"/><button class="primary submit-answer-btn">提交</button></div>`;
  } else if (type === 'true-false') {
    bodyHtml = `<div class="choices tf-choices"><button class="tf-btn tf-true" data-answer="true">对</button><button class="tf-btn tf-false" data-answer="false">错</button></div>`;
  } else if (type === 'short-answer') {
    const need = Number(q.minKeywords || 1);
    bodyHtml = `<div class="answer-input-wrap"><textarea class="answer-input short-answer-input" maxlength="300" rows="4" placeholder="简要写出你的回答（300 字内）" aria-label="简答答案"></textarea><div class="answer-hint"><small>提示：至少命中 ${need} 个关键词即算正确。</small></div><button class="primary submit-answer-btn">提交</button></div>`;
  } else if (type === 'order') {
    // P3 新题型：排序题（ADR-P3-new-subjects-2026-05-24，叶澜 / 2026-05-24）
    // - items[] 已由服务端打乱；用户拖动 / 键盘 ↑↓ 调换位置后提交 answerOrder（与 correctOrder 等长的原索引数组）。
    // - 每张卡片 data-origin-index = items 原索引，DOM 顺序即作答顺序。
    // - 同时保留 a11y：每项 tabindex=0，可 Tab 聚焦，ArrowUp/ArrowDown 互换。
    const items = Array.isArray(q.items) ? q.items : [];
    const itemsHtml = items.map((txt, i) => `<li class="order-question-item" draggable="true" tabindex="0" role="listitem" aria-grabbed="false" data-origin-index="${escapeAttr(i)}" aria-label="第 ${i + 1} 项：${escapeAttr(txt)}，可拖动或用上下箭头键调换位置"><span class="order-index" aria-hidden="true">${i + 1}</span><span class="order-item-text">${escapeHtml(txt)}</span></li>`).join('');
    bodyHtml = `<div class="answer-input-wrap"><div class="answer-hint"><small>拖动卡片或用 Tab 聚焦后按 ↑/↓ 键调整顺序，确认后点提交。</small></div><ol class="order-question-list" role="list" aria-label="可排序题项">${itemsHtml}</ol><button class="primary submit-answer-btn order-submit-btn" type="button">提交排序</button></div>`;
  } else {
    bodyHtml = `<div class="choices">${(q.choices || []).map(c => `<button data-answer="${escapeAttr(c)}">${escapeHtml(c)}</button>`).join('')}</div>`;
  }
  $(target).innerHTML = `<div class="question-card" data-q-type="${escapeAttr(type)}">${headerHtml}${bodyHtml}<div id="answerResult"></div></div>`;
  // 事件绑定
  if (type === 'fill-in-blank' || type === 'short-answer') {
    const input = $(`${target} .answer-input`);
    const btn = $(`${target} .submit-answer-btn`);
    const submit = () => {
      const v = (input?.value || '').trim();
      if (!v) { window.ppToast && window.ppToast('请填写答案', 'warn'); return; }
      btn.disabled = true; input.disabled = true;
      submitAnswer(v);
    };
    if (btn) btn.onclick = submit;
    if (input && type === 'fill-in-blank') {
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
      try { input.focus(); } catch {}
    }
  } else if (type === 'true-false') {
    $$(`${target} [data-answer]`).forEach(b => b.onclick = () => {
      $$(`${target} [data-answer]`).forEach(x => { x.disabled = true; x.classList.toggle('chosen', x.dataset.answer === b.dataset.answer); });
      submitAnswer(b.dataset.answer === 'true');
    });
  } else if (type === 'order') {
    bindOrderQuestion(target);
  } else {
    $$(`${target} [data-answer]`).forEach(b => b.onclick = () => submitAnswer(b.dataset.answer));
  }
}

// P3 排序题（ADR-P3-new-subjects-2026-05-24，叶澜 / 2026-05-24）
// 绑定拖拽 + 键盘 a11y + 提交逻辑。
// - HTML5 drag-drop：dragstart/dragover/drop 调用 swapOrderItems 或在 drop 时按 Y 坐标重排。
// - 键盘：每个 li 可 Tab focus，按 ArrowUp/ArrowDown 与前后项交换并重新聚焦自己。
// - 提交：把 DOM 顺序的 data-origin-index 收集成数组 answerOrder。
function bindOrderQuestion(target) {
  const list = $(`${target} .order-question-list`);
  if (!list) return;
  const items = () => Array.from(list.querySelectorAll('.order-question-item'));
  const refreshIndexes = () => {
    items().forEach((el, i) => {
      const idxEl = el.querySelector('.order-index');
      if (idxEl) idxEl.textContent = String(i + 1);
    });
  };
  let dragEl = null;
  list.addEventListener('dragstart', (e) => {
    const el = e.target.closest('.order-question-item');
    if (!el) return;
    dragEl = el;
    el.classList.add('dragging');
    el.setAttribute('aria-grabbed', 'true');
    try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', el.dataset.originIndex || ''); } catch {}
  });
  list.addEventListener('dragend', () => {
    if (!dragEl) return;
    dragEl.classList.remove('dragging');
    dragEl.setAttribute('aria-grabbed', 'false');
    dragEl = null;
    refreshIndexes();
  });
  list.addEventListener('dragover', (e) => {
    if (!dragEl) return;
    e.preventDefault();
    const after = getDragAfterElement(list, e.clientY);
    if (after == null) list.appendChild(dragEl);
    else list.insertBefore(dragEl, after);
  });
  list.addEventListener('drop', (e) => { e.preventDefault(); refreshIndexes(); });
  // 键盘 a11y
  list.addEventListener('keydown', (e) => {
    const el = e.target.closest('.order-question-item');
    if (!el) return;
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    if (e.key === 'ArrowUp' && el.previousElementSibling) {
      list.insertBefore(el, el.previousElementSibling);
    } else if (e.key === 'ArrowDown' && el.nextElementSibling) {
      list.insertBefore(el.nextElementSibling, el);
    }
    refreshIndexes();
    try { el.focus(); } catch {}
  });
  const submitBtn = $(`${target} .order-submit-btn`);
  if (submitBtn) {
    submitBtn.onclick = () => {
      const answerOrder = items().map(el => Number(el.dataset.originIndex));
      // 锁 UI（禁拖、禁键盘、按钮置灰），等 submitAnswer 走完。
      items().forEach(el => { el.setAttribute('draggable', 'false'); el.setAttribute('tabindex', '-1'); el.classList.add('locked'); });
      submitBtn.disabled = true;
      submitAnswer({ answerOrder });
    };
  }
}
function getDragAfterElement(list, y) {
  const els = Array.from(list.querySelectorAll('.order-question-item:not(.dragging)'));
  let closest = null;
  let closestOffset = Number.NEGATIVE_INFINITY;
  for (const el of els) {
    const box = el.getBoundingClientRect();
    const offset = y - box.top - box.height / 2;
    if (offset < 0 && offset > closestOffset) {
      closestOffset = offset;
      closest = el;
    }
  }
  return closest;
}

function challengeSettlementHtml(res) {
  if (!res.done || !res.challenge) return '';
  const accuracy = Math.round((res.challenge.accuracy || 0) * 100);
  const passed = res.challenge.passed;
  const completion = res.challenge.completion;
  const reward = completion?.rewards || {};
  const next = res.path?.nextNode || {};
  const currentNodeId = escapeAttr(state.lesson?.node?.id || res.challenge.nodeId || '');
  const nextTitle = escapeHtml(next.title) || '-';
  const nextChapter = escapeHtml(next.chapter || next?.subjectName || '');
  return `<div class="settlement ${passed ? 'passed' : 'failed'} reward-pop"><div class="settle-banner"><span>${passed ? 'CLEAR!' : 'TRY AGAIN'}</span><h3>${passed ? '挑战通过 🎉' : '挑战未通过 💪'}</h3></div><div class="settle-grid"><span>结果 <b>${passed ? '通过' : '未通过'}</b></span><span>正确数 <b>${res.challenge.score}/${res.challenge.total}</b></span><span>正确率 <b>${accuracy}%</b></span><span class="reward-highlight">宠物经验 <b>+${res.reward?.expGained || 0} EXP</b></span><span class="reward-highlight">节点奖励 <b>${passed ? (completion?.alreadyCompleted ? '复习不重复领取' : `+${reward.exp || 0} EXP / ${escapeHtml(fmt(reward.item))}`) : '未通过暂不发放'}</b></span><span>下一节点解锁 <b>${passed && next?.status === 'available' ? `${nextChapter} / ${nextTitle}` : '暂无'}</b></span></div><p>${passed ? `下一节点：${next?.status === 'available' ? `已解锁「${nextTitle}」` : '路径已全部完成或等待刷新'}` : '复习错题后可再次挑战本节点。'}</p><div class="review-actions settlement-actions">${passed && next?.status === 'available' ? `<button class="primary continue-next-path next-stage" data-node-id="${escapeAttr(next.id)}">继续下一关 ▶</button>` : ''}${!passed ? `<button class="primary retry-path-challenge next-stage" data-node-id="${currentNodeId}">再挑战一次 ▶</button>` : ''}<button class="refresh-training">返回课程地图</button></div></div>`;
}

async function submitAnswer(answer) {
  const answerUrl = state.lesson?.answerUrl || '/api/lesson/answer';
  // P0 题型扩展（韩明 / 2026-05-24）：兼容新题型 — 仅 single-choice 用 .chosen 高亮；填空/简答 input 已在 renderQuestion 内 disable。
  $$('.choices [data-answer]').forEach(b => { b.disabled = true; if (typeof answer === 'string') b.classList.toggle('chosen', b.dataset.answer === answer); });
  const res = await api(answerUrl, { method:'POST', body: JSON.stringify({ answer }) });
  state.user = res.user;
  renderUser();
  // 六星系统（ADR-six-star-system-2026-05-24）：reward.starGains 为 server 升星记录数组。
  // 每条 { gained: true, stars: 1..6, isFirstStar, isMaxStar }。每条弹一次 toast。
  const starGains = Array.isArray(res?.reward?.starGains) ? res.reward.starGains : [];
  for (const sg of starGains) {
    if (!sg?.gained) continue;
    const petName = escapeHtml(res?.pet?.nickname || res?.pet?.displayName || '伙伴');
    const stars = Math.max(1, Math.min(6, Number(sg.stars || 1)));
    const starGlyphs = '★'.repeat(stars);
    const msg = sg.isFirstStar
      ? `恭喜进化到顶级形态！${petName} 获得 1 颗 ⭐（${starGlyphs}），所有属性永久 +10！`
      : sg.isMaxStar
        ? `${petName} 已达成 6⭐ 满级形态！${starGlyphs} 现在可以进入 6⭐ 合成（功能待开放）。`
        : `${petName} 升星啦！现在是 ${stars} 颗 ⭐（${starGlyphs}），所有属性永久 +10。`;
    window.ppToast(msg, 'success');
  }
  if (res?.reward?.starCapped) {
    window.ppToast('已达成 6⭐ 满级，经验封顶。等待 NG 开放 6⭐ 合成。', 'info');
  }
  const isPathChallenge = state.lesson?.mode === 'path-challenge';
  const rewardText = res.completionReward?.item ? ` 通关奖励：${escapeHtml(itemZh(res.completionReward.item))}。` : '';
  const pathRewardItem = escapeHtml(itemZh(res.challenge?.completion?.rewards?.item));
  const pathText = res.done && res.challenge ? (res.challenge.passed ? ` 节点挑战通过！正确率 ${Math.round(res.challenge.accuracy * 100)}%，节点奖励：${res.challenge.completion?.alreadyCompleted ? '已领取过，本次为复习' : `${res.challenge.completion?.rewards?.exp || 0} EXP / ${pathRewardItem}`}。` : ` 节点挑战未通过，正确率 ${Math.round(res.challenge.accuracy * 100)}%，可重试。`) : '';
  const boostText = res.reward.boosts?.length ? `（${res.reward.boosts.map(b => escapeHtml(b.label)).join('；')}）` : '';
  const correctAnswer = escapeHtml(res.correctAnswer);
  const wrongText = res.correctAnswer ? `，正确答案是：${correctAnswer}` : '';
  const msg = res.correct ? `答对了！${escapeHtml(res.pet.displayName || res.pet.nickname || '宠物')} 获得 ${res.reward.expGained} EXP${boostText}${res.reward.item ? `，并获得 ${escapeHtml(itemZh(res.reward.item))}` : ''}${res.done ? rewardText + pathText : ''}` : `答错了${wrongText}${res.done ? rewardText + pathText : ''}`;
  // 答题音效（句乐部）：通关（整组完成且节点挑战通过；普通训练 done 视为通关）→ combo；
  // 否则单题答对 → correct，答错 → error。最后一题答错即使 done 也播 error（未通关）。
  const passedAll = res.done && res.correct && (res.challenge ? res.challenge.passed : true);
  playSfx(passedAll ? 'combo' : (res.correct ? 'correct' : 'error'));
  $('#answerResult').innerHTML = `<div class="toast ${res.correct?'success-note':'error-note'}"><b>${res.correct ? '正确' : '错误'}</b> · ${msg}</div>${challengeSettlementHtml(res)}`;
  if (res.done && isPathChallenge) {
    const finishedNodeId = state.lesson?.node?.id;
    state.lesson = null; state.currentQuestion = null;
    $$('.retry-path-challenge').forEach(b => b.onclick = () => startPathChallenge(b.dataset.nodeId || finishedNodeId));
    $$('.continue-next-path').forEach(b => b.onclick = () => startPathChallenge(b.dataset.nodeId));
    $$('.refresh-training').forEach(b => b.onclick = () => renderTraining());
    return;
  }
  if (res.done && !isPathChallenge) {
    // NG 反馈：原 '?' 占位让用户看到 "?/6"。改为 0 兜底（res 一般会带 progress；缺失时显示 0/N 不出问号）。
    const total = res.progress?.count ?? res.progress?.total ?? 0;
    const correct = res.progress?.correct ?? res.progress?.totalCorrect ?? 0;
    window.ppToast(`本节训练已完成（正确 ${correct}/${total}）`, 'success');
  }
  setTimeout(() => {
    try {
      if (res.done) { state.lesson = null; state.currentQuestion = null; renderViews(); }
      else { state.currentQuestion = res.nextQuestion; renderQuestion(res.nextQuestion, res.progress, isPathChallenge ? '#pathChallengeQuestion' : '.view:not(.hide) #questionBox'); }
    } catch {}
  }, 900);
}

async function renderWrongbook() {
  const r = await api('/api/wrongbook');
  const emptyHtml = '<div class="pp-empty-state"><div class="pp-empty-icon" aria-hidden="true">🌱</div><div class="pp-empty-title">还没有错题，做对每一道题真棒！</div><div class="pp-empty-text">继续训练，错题会出现在这里供你复练。</div><button type="button" class="pp-empty-cta" data-go-view="training">开始训练</button></div>';
  $('#wrongbookView').innerHTML = `<div class="card"><h1>错题本</h1><p style="color:var(--muted)">答错的题会进入这里。点击“重练同类题”会生成同知识点的新参数题，不是简单重复原题。</p>${r.wrongBook.length ? `<div class="wrong-list">${r.wrongBook.map((w, i) => `<div class="card"><b>${escapeHtml(w.subject)} / ${escapeHtml(w.knowledgePoint)}</b><p>${escapeHtml(w.question)}</p><p>你的答案：${escapeHtml(w.given || '空')}　正确答案：<b>${escapeHtml(w.answer)}</b></p><small>${escapeHtml(w.at)}</small><div class="review-actions"><button class="primary retry-wrong" data-id="${escapeAttr(w.id || '')}" data-index="${escapeAttr(i)}">重练同类题</button></div></div>`).join('')}</div>` : emptyHtml}<div id="wrongRetryBox"></div></div>`;
  bindViewLinks($('#wrongbookView'));
  $$('.retry-wrong').forEach(b => b.onclick = () => startWrongbookRetry(b.dataset.id, Number(b.dataset.index)));
}

async function startWrongbookRetry(id, index) {
  try {
    const res = await api('/api/wrongbook/retry', { method:'POST', body: JSON.stringify({ id, index }) });
    state.lesson = res; state.currentQuestion = res.question;
    $('#wrongRetryBox').innerHTML = `<div class="question-card"><h2>错题重练</h2><p style="color:var(--muted)">原题：${escapeHtml(res.reviewOf.question)}</p><div id="questionBox"></div></div>`;
    renderQuestion(res.question, res.progress);
  } catch(e) {
    $('#wrongRetryBox').innerHTML = `<div class="locked-note">${escapeHtml(e.message)}</div>`;
  }
}

async function renderDaily() {
  const r = await api('/api/daily'); const d = r.daily;
  $('#dailyView').innerHTML = `<div class="card"><h1>每日任务</h1><p>今日目标：完成 ${d.goals.answered} 题，答对 ${d.goals.correct} 题。</p><div class="daily-grid"><div class="card"><h2>${d.answered}/${d.goals.answered}</h2><p>已答题</p></div><div class="card"><h2>${d.correct}/${d.goals.correct}</h2><p>已答对</p></div><div class="card"><h2>${d.complete ? '已完成' : '进行中'}</h2><p>${d.claimed ? '奖励已领取' : '奖励：经验糖果M + 超级捕捉卡'}</p></div></div><button id="claimDaily" class="primary" ${d.complete && !d.claimed ? '' : 'disabled'}>领取今日奖励</button><div id="dailyMsg"></div></div>`;
  $('#claimDaily').onclick = async () => { try{ const out = await api('/api/daily/claim', { method:'POST' }); state.user = out.user; window.ppToast('每日奖励已领取', 'success'); $('#dailyMsg').innerHTML = `<div class="toast">获得：${out.claim.rewards.map(x => escapeHtml(itemZh(x))).join('、')}</div>`; renderUser(); setTimeout(renderDaily, 600); }catch(e){ /* api() 已 toast */ } };
}

async function renderDungeon() {
  const pets = ownedPokemon();
  if (!pets.length) { $('#dungeonView').innerHTML = `<div class="card"><h1>学习副本</h1><div class="pp-empty-state"><div class="pp-empty-icon" aria-hidden="true">🏰</div><div class="pp-empty-title">还没有可下副本的伙伴</div><div class="pp-empty-text">先去首页开启新手召唤胶囊，再来挑战主题副本。</div><button type="button" class="pp-empty-cta" data-go-view="home">回到首页</button></div></div>`; bindViewLinks($('#dungeonView')); return; }
  let r;
  // NG 2026-06-02（学习副本需强刷）：API 失败时 async 异常会被 safeRender 漏掉 → 视图静默留白。
  // 就地兜底：失败给明确文案 + 重试按钮，不再空白。
  try {
    r = await api('/api/dungeons');
  } catch (e) {
    $('#dungeonView').innerHTML = `<div class="card"><h1>学习副本</h1><div class="locked-note">副本加载失败：${escapeHtml(e.message || String(e))}，请稍后重试。</div><button type="button" class="pp-empty-cta" id="dungeonRetry">重试</button></div>`;
    const rb = $('#dungeonRetry'); if (rb) rb.onclick = () => renderDungeon();
    return;
  }
  const active = pets.find(p => p.active) || pets[0];
  // 柯林 QA（死代码+bug审计）：r.dungeons 兜底 —— 后端异常/空返回时 .map 会抛 undefined.map 崩整页，
  // 与本文件其它 dungeons 调用点（如 3330/3258）一致加 Array.isArray 守卫。
  const dungeonList = Array.isArray(r?.dungeons) ? r.dungeons : [];
  $('#dungeonView').innerHTML = `<div class="card"><h1>学习副本</h1><p style="color:var(--muted)">选择主题副本开始一组训练题。副本会绑定科目、难度、题数和通关奖励；文字区域都使用自适应布局，避免遮挡。</p><label>出战宠物<select id="dungeonPet">${pets.map(p => `<option value="${escapeAttr(p.instanceId)}" ${p.instanceId===active.instanceId?'selected':''}>${escapeHtml(p.displayName)} Lv.${escapeHtml(p.level||1)}</option>`).join('')}</select></label><div class="dungeon-grid">${dungeonList.length ? dungeonList.map(d => `<div class="card dungeon-card"><h2>${escapeHtml(d.name)}</h2><p>${escapeHtml(d.description)}</p><p><b>${escapeHtml(d.subjectLabel || subjectLabel(d.displaySubject || d.subject))}</b> · D${escapeHtml(d.difficulty)} · ${escapeHtml(d.count)} 题</p><small>通关奖励：${escapeHtml(itemZh(d.rewardItem))}</small><button class="primary start-dungeon" data-id="${escapeAttr(d.id)}">进入副本</button></div>`).join('') : '<div class="pp-empty-state"><div class="pp-empty-icon" aria-hidden="true">🏰</div><div class="pp-empty-title">暂无可挑战的副本</div><div class="pp-empty-text">稍后再来看看，或先去知识天梯练习。</div></div>'}</div><div id="dungeonQuestionBox"></div></div>`;
  $$('.start-dungeon').forEach(b => b.onclick = () => startDungeon(b.dataset.id));
}

async function startDungeon(dungeonId) {
  try {
    const res = await api('/api/dungeons/start', { method:'POST', body: JSON.stringify({ dungeonId, instanceId: $('#dungeonPet')?.value }) });
    state.lesson = res; state.currentQuestion = res.question;
    $('#dungeonQuestionBox').innerHTML = `<div class="question-card"><h2>${escapeHtml(res.dungeon.name)}</h2><p style="color:var(--muted)">通关奖励：${escapeHtml(itemZh(res.dungeon.rewardItem))}</p><div id="questionBox"></div></div>`;
    // v1.7.2 许斌（NG "副本进去只显示通关奖励没题目"）：空题防护——明确提示而非静默空白。
    // v1.7.2 陆衡：补「单选题但无选项」死卡防护——renderQuestion 对缺省/single-choice 渲染 choices 按钮，
    // 若题干在但 choices 为空，会出"有题干、零按钮"的不可作答卡，与"没题目"观感一致。这类同样兜成明确提示。
    const q0 = res.question;
    const t0 = q0?.type || 'single-choice';
    const unanswerableSingle = (t0 === 'single-choice') && !(Array.isArray(q0?.choices) && q0.choices.filter(c => String(c ?? '').trim() !== '').length >= 2);
    if (!q0 || !q0.prompt || unanswerableSingle) {
      console.warn('[startDungeon] 后端未返回可作答题目', { dungeonId, res });
      $('.view:not(.hide) #questionBox').innerHTML = `<div class="locked-note">该副本暂时取不到题目（科目：${escapeHtml(res.dungeon.subjectLabel || subjectLabel(res.dungeon.displaySubject || res.dungeon.subject))}）。请稍后再试或换一个副本。</div>`;
      return;
    }
    renderQuestion(res.question, res.progress);
    // v1.8 NG 2026-06-02（"进副本只显示通关奖励、不出题"真因之一）：聚焦模式原本只靠 styles.css 的
    //   body:has(.question-card) 隐藏副本标题/说明/出战/卡片网格。但 :has() 在旧版浏览器 / 部分 webview
    //   不支持 → 列表不隐藏，题目渲染在 7 张副本卡下方被埋住，用户只看到「通关奖励」头部以为没出题。
    //   这里用 JS 直接隐藏副本卡内除题目区(#dungeonQuestionBox)外的所有直接子元素，不依赖 :has()；
    //   返回 / 重新进入时 renderDungeon 重渲会恢复完整列表。
    try {
      const card = $('#dungeonView .card');
      if (card) Array.from(card.children).forEach(el => { if (el.id !== 'dungeonQuestionBox') el.style.display = 'none'; });
    } catch (_) {}
    // 题目区滚到视口顶部（瞬时 block:start 比 smooth-center 可靠，避免被挤到折叠线下看不到）。
    const box = $('#dungeonQuestionBox');
    if (box) { try { box.scrollIntoView({ block: 'start' }); } catch { try { box.scrollIntoView(); } catch {} } }
  } catch(e) {
    // v1.7.2 许斌 件2：越级 403 友好提示（后端 DUNGEON_SUBJECT_NOT_ALLOWED_FOR_GRADE / SUBJECT_NOT_ALLOWED_FOR_GRADE）。
    if (e.code === 'DUNGEON_SUBJECT_NOT_ALLOWED_FOR_GRADE' || e.code === 'SUBJECT_NOT_ALLOWED_FOR_GRADE') {
      try { window.ppToast('该学科未对你的年级开放', 'warn'); } catch {}
      $('#dungeonQuestionBox').innerHTML = `<div class="locked-note">该学科未对你的年级开放，换一个副本试试。</div>`;
      return;
    }
    $('#dungeonQuestionBox').innerHTML = `<div class="locked-note">${escapeHtml(e.message)}</div>`;
  }
}


async function renderChat() {
  try {
    const channels = await api('/api/chat/channels');
    const channel = state.chatChannel === 'school' && !(channels.channels || []).some(c => c.channel === 'school') ? 'world' : state.chatChannel;
    state.chatChannel = channel;
    const r = await api('/api/chat/messages?channel=' + encodeURIComponent(channel));
    const visibleMessages = channel === 'world' ? mergeWorldChatCache(r.messages || []) : (r.messages || []);
    const tabs = (channels.channels || []).map(c => `<button class="chat-tab ${channel === c.channel ? 'active' : ''}" data-channel="${escapeAttr(c.channel)}">${escapeHtml(c.name)}</button>`).join('');
    // P0 fix (NG v1.5): world 频道是 ephemeral 内存存储，server 重启后旧消息丢失，
    // 但 localStorage 还会渲染缓存的"幽灵消息"。这些消息点赞会 410 "消息已过期"。
    // 后端在 GET /api/chat/messages 给每条活消息打 live:true 标记；POST 返回的
    // 新消息也带 live:true。缺 live 的消息 = 仅本地缓存 → 禁用点赞按钮 + 提示。
    const rows = visibleMessages.map(m => {
      const isWorld = channel === 'world';
      const isGhost = isWorld && !m.live;
      const likeAttrs = isGhost
        ? `class="chat-like" data-id="${escapeAttr(m.id)}" disabled title="服务器已重启，该历史消息无法点赞"`
        : `class="chat-like" data-id="${escapeAttr(m.id)}"`;
      const ghostTag = isGhost ? '<small style="color:var(--muted)"> · 本地缓存</small>' : '';
      return `<div class="card chat-message"><b>${escapeHtml(m.username)}</b><small>${escapeHtml(m.createdAt)}</small>${ghostTag}<p>${escapeHtml(m.content)}</p><button ${likeAttrs}>♥ ${escapeHtml(String(m.likeCount || 0))}</button></div>`;
    }).join('');
    const quota = channel === 'world' ? (channels.channels || []).find(c => c.channel === 'world')?.quota : null;
    const worldNote = channel === 'world' ? `世界频道只保留当前运行期消息；本机最多缓存 1MB。今日免费 ${quota?.remainingFree ?? 10}/${quota?.freeLimit ?? 10} 条，小喇叭 ${quota?.smallHornCount ?? 0} 个。` : '校园频道仅同校可见/发言，并保存到数据库用于校园治理。';
    const hornToggle = channel === 'world' ? '<label class="horn-toggle"><input type="checkbox" name="useSmallHorn"> 超过免费额度时消耗小喇叭</label>' : '';
    $('#chatView').innerHTML = `<div class="chat-shell"><section class="card"><span class="eyebrow">Local chat</span><h1>聊天</h1><p style="color:var(--muted)">${escapeHtml(worldNote)}</p><div class="review-actions">${tabs}</div><div class="chat-list">${rows || '<div class="pp-empty-state"><div class="pp-empty-icon" aria-hidden="true">💬</div><div class="pp-empty-title">还没有人开口</div><div class="pp-empty-text">在右侧发出第一条消息，开启今天的频道气氛。</div></div>'}</div></section><aside class="card chat-composer"><h2>发送消息</h2><p class="social-kicker">世界频道偏临时公告与轻互动；好友私信请到“好友”页。</p><form id="chatForm" class="social-panel"><input name="content" maxlength="280" required placeholder="输入 1-280 字消息">${hornToggle}<button class="primary">发送</button></form><div id="chatMsg"></div></aside></div>`;
    $$('.chat-tab').forEach(b => b.onclick = () => { state.chatChannel = b.dataset.channel; renderChat(); });
    $$('.chat-like').forEach(b => b.onclick = async () => { if (b.disabled) return; await api('/api/chat/messages/' + b.dataset.id + '/like', { method:'POST' }); renderChat(); });
    $('#chatForm').onsubmit = async e => { e.preventDefault(); try { const data = Object.fromEntries(new FormData(e.target)); const rr = await api('/api/chat/messages', { method:'POST', body: JSON.stringify({ channel: state.chatChannel, content: data.content, useSmallHorn: data.useSmallHorn === 'on' }) }); if (state.chatChannel === 'world' && rr.message) mergeWorldChatCache([rr.message]); window.ppToast('消息已发送', 'success'); e.target.reset(); renderChat(); } catch(err) { /* api() 已 toast 错误 */ $('#chatMsg').innerHTML = `<div class="locked-note">${escapeHtml(err.message)}</div>`; } };
  } catch(e) { $('#chatView').innerHTML = `<div class="card"><h1>聊天</h1><div class="locked-note">${escapeHtml(e.message)}</div></div>`; }
}

// v1.8 NG 决策（2026-06-01）：玩家之间的 PK 对战暂时关闭、功能不允许开放、对战入口不可见。
//   单一开关：false = 隐藏所有「挑战好友」入口 + 好友 PK history/replay 面板，并停止绑定挑战点击。
//   仅隐藏入口，不删除对战逻辑（challengeFriend / POST /api/battle/friend / resolveUserBattle 由 PK 负责人维护，§1 协作铁律）。
//   将来重开：改回 true 即可恢复全部入口。
const PK_BATTLE_ENABLED = false;
function friendCardHtml(f) {
  const u = f.user || {};
  const label = escapeHtml(u.username || 'unknown');
  return `<div class="friend-card ${Number(state.selectedFriendId) === Number(u.id) ? 'selected' : ''}" data-user-id="${escapeAttr(u.id || '')}"><div class="friend-card-head"><div class="friend-meta"><span class="friend-avatar">${label.slice(0, 1).toUpperCase()}</span><div><b>${label}</b><br><small>伙伴 ${escapeHtml(String(u.pokemonCount || 0))} · ${u.schoolId ? `校园 ${escapeHtml(String(u.schoolId))}` : '普通用户'}</small></div></div><span class="friend-status">已成为好友</span></div><div class="friend-actions"><button class="friend-view" data-user-id="${escapeAttr(u.id || '')}">查看伙伴</button>${PK_BATTLE_ENABLED ? `<button class="friend-battle primary" data-user-id="${escapeAttr(u.id || '')}">挑战好友</button>` : ''}<button class="friend-coop primary" data-coop-invite="${escapeAttr(u.id || '')}">邀请好友一起下副本</button><button class="friend-message" data-user-id="${escapeAttr(u.id || '')}">私信</button><button class="friend-delete" data-user-id="${escapeAttr(u.id || '')}">移除</button></div></div>`;
}

function friendBattleEffectClass(effectiveness = 1) {
  const value = Number(effectiveness || 1);
  return value > 1 ? 'effect-super' : value < 1 ? 'effect-resist' : 'effect-normal';
}

function friendBattleReplayHtml(battle = {}) {
  const challenger = battle.participants?.challenger || {};
  const opponent = battle.participants?.opponent || {};
  const petName = side => side.pet?.nickname || side.pokemon?.displayName || side.username || '伙伴';
  const hpPct = (hp, max) => Math.max(0, Math.min(100, Math.round((Number(hp || 0) / Math.max(1, Number(max || 1))) * 100)));
  const hpBar = (label, hp, max) => {
    const pct = hpPct(hp, max);
    const tone = pct <= 25 ? 'danger' : pct <= 55 ? 'warn' : 'safe';
    return `<div class="friend-pk-hp ${escapeAttr(tone)}"><div class="friend-pk-hp-label"><span>${escapeHtml(label)}</span><b>${escapeHtml(String(hp || 0))}/${escapeHtml(String(max || 0))}</b></div><div class="friend-pk-hp-track" role="meter" aria-valuemin="0" aria-valuemax="${escapeAttr(String(Math.max(1, Number(max || 1))))}" aria-valuenow="${escapeAttr(String(Math.max(0, Number(hp || 0))))}" aria-label="${escapeAttr(label)} HP"><i style="width:${escapeAttr(String(pct))}%"></i></div></div>`;
  };
  const resultClass = battle.winner === 'challenger' ? 'win' : battle.winner === 'opponent' ? 'loss' : battle.winner === 'draw' ? 'draw' : 'pending';
  const winnerText = battle.winner === 'draw' ? '平局' : battle.winner === 'challenger' ? `${petName(challenger)} 获胜` : battle.winner === 'opponent' ? `${petName(opponent)} 获胜` : '结果待定';
  const turns = battle.turns || [];
  const turnRows = turns.slice(0, 8).map((t, index) => `<div class="friend-pk-turn move-${escapeAttr(t.animation || 'impact')}" style="--turn-index:${escapeAttr(String(index))}"><span>R${escapeHtml(String(t.turn || index + 1))} · ${escapeHtml(t.actorName || (t.actor === 'challenger' ? petName(challenger) : petName(opponent)))}</span><b>${escapeHtml(t.move?.label || t.move?.name || '技能')}</b><small class="friend-pk-turn-effect ${escapeAttr(friendBattleEffectClass(t.effectiveness))}">-${escapeHtml(String(t.damage || 0))} HP · ${escapeHtml(t.effectiveness > 1 ? '效果拔群' : t.effectiveness < 1 ? '效果一般' : '正常命中')}</small></div>`).join('');
  const emptyTurns = '<div class="empty friend-pk-empty"><b>0 回合 replay</b><span>回合数据为空：可能是早期历史记录，或战斗在结算前中断；血条和胜负徽章仍按最终结果展示。</span></div>';
  const petLevel = side => Number(side.pet?.level ?? side.level ?? side.pokemon?.level ?? 1);
  return `<div class="friend-pk-replay" aria-label="好友 PK replay"><div class="friend-pk-head"><span class="eyebrow">Friend PK Replay</span><b>${escapeHtml(challenger.username || '我')} vs ${escapeHtml(opponent.username || '好友')}</b><strong class="friend-pk-badge ${escapeAttr(resultClass)}">${escapeHtml(winnerText)}</strong></div><div class="friend-pk-sides"><div><small>我方</small><h3>${escapeHtml(petName(challenger))} <small>Lv.${escapeHtml(String(petLevel(challenger)))}</small></h3>${hpBar(challenger.username || '我方', battle.challengerHp, battle.challengerMaxHp)}</div><div><small>好友</small><h3>${escapeHtml(petName(opponent))} <small>Lv.${escapeHtml(String(petLevel(opponent)))}</small></h3>${hpBar(opponent.username || '好友', battle.opponentHp, battle.opponentMaxHp)}</div></div><div class="friend-pk-turns" aria-label="技能回合 replay">${turnRows || emptyTurns}</div><p class="social-kicker">好友 PK 仅展示 replay：不会播放好友精灵声音，也不会提供喂养、训练或互动入口。</p></div>`;
}

function friendBattleHistoryHtml(item = {}) {
  const battle = item.battle || {};
  const challenger = item.challenger || battle.participants?.challenger || {};
  const opponent = item.opponent || battle.participants?.opponent || {};
  const winnerText = item.winner === 'draw' || battle.winner === 'draw' ? '平局' : (item.winner || battle.winner) === 'challenger' ? '我方胜' : (item.winner || battle.winner) === 'opponent' ? '好友胜' : '待定';
  const createdAt = item.createdAt || battle.at || '';
  return `<div class="friend-pk-history-row"><div><b>${escapeHtml(challenger.username || '我')} vs ${escapeHtml(opponent.username || '好友')}</b><small>${escapeHtml(createdAt)} · ${escapeHtml(String((battle.turns || []).length))} 回合 · ${escapeHtml(winnerText)}</small></div><button type="button" class="friend-history-replay" data-battle-id="${escapeAttr(item.id || '')}">Replay</button></div>`;
}

function compactFriendBattleHistoryHtml(battles = []) {
  const list = (battles || []).slice(0, 8);
  return `<section class="friend-pk-history" aria-label="好友 PK history"><div class="friend-pk-history-head"><h2>好友 PK history</h2><small>最近 ${escapeHtml(String(list.length))} 场 · replay 只读</small></div>${list.length ? list.map(friendBattleHistoryHtml).join('') : '<div class="pp-empty-state"><div class="pp-empty-icon" aria-hidden="true">⚔️</div><div class="pp-empty-title">还没有好友 PK 记录</div><div class="pp-empty-text">挑战一位好友，replay 入口就会出现在这里。</div></div>'}</section>`;
}


function coopStatusText(status = '') {
  return ({ invited:'已邀请', ready:'好友已加入', 'in-progress':'进行中', completed:'已完成', cancelled:'已取消', expired:'已过期' }[status] || status || '未知');
}

function coopSessionCardHtml(session = {}) {
  const hostName = escapeHtml(session.host?.username || '房主');
  const partnerName = escapeHtml(session.partner?.username || '好友');
  const dungeonName = escapeHtml(session.dungeon?.name || session.dungeonId || '共同副本');
  const status = escapeHtml(session.status || 'unknown');
  const statusText = escapeHtml(coopStatusText(session.status));
  const expiresAt = escapeHtml(session.expiresAt || '');
  const result = session.result?.summary;
  const resultText = result ? `<span>结果 <b>${escapeHtml(String(result.totalCorrect || 0))}/${escapeHtml(String(result.totalQuestions || 0))}</b></span><span>正确率 <b>${escapeHtml(String(Math.round(Number(result.accuracy || 0) * 100)))}%</b></span>` : '<span>结果 <b>待提交</b></span>';
  const actions = [
    session.permissions?.canJoin ? `<button type="button" class="coop-join primary" data-session-id="${escapeAttr(session.id || '')}">加入组队</button>` : '',
    session.permissions?.canStart ? `<button type="button" class="coop-start primary" data-session-id="${escapeAttr(session.id || '')}">开始共同副本</button>` : '',
    session.permissions?.canCancel ? `<button type="button" class="coop-cancel" data-session-id="${escapeAttr(session.id || '')}">取消</button>` : '',
    `<button type="button" class="coop-refresh" data-session-id="${escapeAttr(session.id || '')}">查看状态</button>`
  ].filter(Boolean).join('');
  const pets = ownedPokemon();
  const submitForm = session.permissions?.canSubmitResult ? `<form class="coop-result-form" data-session-id="${escapeAttr(session.id || '')}"><select name="petInstanceId" aria-label="提交共同副本宠物">${pets.map(p => `<option value="${escapeAttr(p.instanceId)}">${escapeHtml(p.displayName)} Lv.${escapeHtml(String(p.level || 1))}</option>`).join('')}</select><input name="correct" type="number" min="0" max="50" value="3" aria-label="正确题数"><input name="total" type="number" min="1" max="50" value="5" aria-label="总题数"><button class="primary">提交结果</button></form>` : '';
  return `<article class="coop-session-card ${escapeAttr(session.status || '')}"><div class="coop-session-head"><span class="coop-status-pill ${escapeAttr(status)}">${statusText}</span><b>${dungeonName}</b></div><div class="coop-team-row"><span>房主 <b>${hostName}</b></span><span>好友 <b>${partnerName}</b></span></div><div class="coop-session-meta"><span>过期 <b>${expiresAt}</b></span>${resultText}</div><div class="coop-actions">${actions}</div>${submitForm}</article>`;
}

function renderCoopDungeonHub(friends = [], dungeons = [], sessions = []) {
  const acceptedFriends = (friends || []).map(f => f.user || {}).filter(u => u.id);
  const friendOptions = acceptedFriends.map(u => `<option value="${escapeAttr(u.id || '')}">${escapeHtml(u.username || '好友')} · 伙伴 ${escapeHtml(String(u.pokemonCount || 0))}</option>`).join('');
  const dungeonOptions = (dungeons || []).map(d => `<option value="${escapeAttr(d.id || '')}">${escapeHtml(d.name || d.id)} · ${escapeHtml(subjectLabel(d.subject))} D${escapeHtml(String(d.difficulty || ''))}</option>`).join('');
  const sessionRows = (sessions || []).slice(0, 6).map(coopSessionCardHtml).join('') || '<div class="pp-empty-state"><div class="pp-empty-icon" aria-hidden="true">🤝</div><div class="pp-empty-title">还没有共同副本组队</div><div class="pp-empty-text">先在上面挑一位已通过好友，发起一次邀请试试看。</div></div>';
  return `<section class="coop-dungeon-hub" aria-label="邀请好友一起下副本"><div class="coop-invite-panel"><span class="eyebrow">Co-op Dungeon</span><h2>邀请好友一起下副本</h2><p>创建、加入、查看状态、开始和提交结果都走本地 co-op dungeon API；不会修改好友宠物，也不会播放好友声音。</p><form id="coopDungeonInviteForm" class="coop-invite-form"><label>好友<select name="friendUserId" required>${friendOptions || '<option value="">暂无已通过好友</option>'}</select></label><label>副本<select name="dungeonId" required>${dungeonOptions || '<option value="math-forest">数学森林</option>'}</select></label><button class="primary" ${friendOptions ? '' : 'disabled'}>发起邀请</button></form><div id="coopDungeonMsg" role="status"></div></div><div class="coop-session-list" aria-label="共同副本组队状态">${sessionRows}</div></section>`;
}

function primeCoopInvite(userId) {
  const select = $('#coopDungeonInviteForm [name="friendUserId"]');
  if (select) select.value = String(userId || '');
  const hub = $('.coop-dungeon-hub');
  if (hub) hub.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function createCoopDungeonSession(e) {
  e.preventDefault();
  const box = $('#coopDungeonMsg');
  try {
    const data = Object.fromEntries(new FormData(e.target));
    await api('/api/coop/dungeons/sessions', { method:'POST', body: JSON.stringify(data) });
    window.ppToast('共同副本邀请已发送', 'success');
    if (box) box.innerHTML = '<div class="toast success-note">共同副本邀请已发送。</div>';
    await renderFriends();
  } catch (err) {
    /* api() 已 toast 错误 */
  }
}

async function refreshCoopSession(sessionId) {
  try {
    const out = await api('/api/coop/dungeons/sessions/' + encodeURIComponent(sessionId));
    state.coopDungeonSessions = [out.session].concat((state.coopDungeonSessions || []).filter(s => String(s.id) !== String(sessionId)));
    await renderFriends();
  } catch (err) {
    const box = $('#coopDungeonMsg');
    if (box) box.innerHTML = `<div class="locked-note">${escapeHtml(err.message)}</div>`;
  }
}

async function joinCoopSession(sessionId) { await api('/api/coop/dungeons/sessions/' + encodeURIComponent(sessionId) + '/join', { method:'POST' }); await refreshCoopSession(sessionId); }
async function startCoopSession(sessionId) { await api('/api/coop/dungeons/sessions/' + encodeURIComponent(sessionId) + '/start', { method:'POST' }); await refreshCoopSession(sessionId); }
async function cancelCoopSession(sessionId) { await api('/api/coop/dungeons/sessions/' + encodeURIComponent(sessionId) + '/cancel', { method:'POST' }); await refreshCoopSession(sessionId); }
async function submitCoopResult(e) {
  e.preventDefault();
  const sessionId = e.target.dataset.sessionId;
  const data = Object.fromEntries(new FormData(e.target));
  const out = await api('/api/coop/dungeons/sessions/' + encodeURIComponent(sessionId) + '/results', { method:'POST', body: JSON.stringify(data) });
  if (out.reward && state.user) await init();
  else await refreshCoopSession(sessionId);
}

function bindCoopDungeonActions() {
  const form = $('#coopDungeonInviteForm');
  if (form) form.onsubmit = createCoopDungeonSession;
  $$('.coop-refresh').forEach(b => b.onclick = () => refreshCoopSession(b.dataset.sessionId));
  $$('.coop-join').forEach(b => b.onclick = () => joinCoopSession(b.dataset.sessionId));
  $$('.coop-start').forEach(b => b.onclick = () => startCoopSession(b.dataset.sessionId));
  $$('.coop-cancel').forEach(b => b.onclick = () => cancelCoopSession(b.dataset.sessionId));
  $$('.coop-result-form').forEach(f => f.onsubmit = submitCoopResult);
}

function replayFriendBattleFromHistory(battleId) {
  const item = (state.friendBattleHistory || []).find(x => String(x.id) === String(battleId));
  const box = $('#friendDetail');
  if (!box || !item) return;
  box.innerHTML = `<h2>历史 Replay</h2>${friendBattleReplayHtml(item.battle || {})}`;
}

async function renderFriends() {
  try {
    const [r, history, dungeons, coop] = await Promise.all([api('/api/friends'), api('/api/battle/history?scope=friend&limit=8').catch(() => ({ battles: [] })), api('/api/dungeons').catch(() => ({ dungeons: [] })), api('/api/coop/dungeons/sessions').catch(() => ({ sessions: [] }))]);
    const friends = r.friends || [];
    const pending = r.pending || [];
    state.friendBattleHistory = history.battles || [];
    state.coopDungeons = dungeons.dungeons || [];
    state.coopDungeonSessions = coop.sessions || [];
    const friendRows = friends.map(friendCardHtml).join('') || '<div class="pp-empty-state"><div class="pp-empty-icon" aria-hidden="true">👋</div><div class="pp-empty-title">去搜索用户名添加你的第一个朋友</div><div class="pp-empty-text">在上方搜索框输入对方的用户名，发送好友申请即可。</div></div>';
    const pendingRows = pending.map(f => {
      const u = f.user || {};
      const incoming = f.direction === 'incoming';
      return `<div class="friend-card"><div class="friend-card-head"><div class="friend-meta"><span class="friend-avatar">${escapeHtml(u.username || '?').slice(0, 1).toUpperCase()}</span><div><b>${escapeHtml(u.username || 'unknown')}</b><br><small>${incoming ? '向你发送了好友申请' : '等待对方同意'} · ${escapeHtml(f.updatedAt || f.createdAt || '')}</small></div></div><span class="friend-status">${incoming ? '待处理' : '已发送'}</span></div>${incoming ? `<div class="friend-actions"><button class="friend-accept primary" data-id="${escapeAttr(f.id)}">同意</button><button class="friend-reject" data-id="${escapeAttr(f.id)}">拒绝</button></div>` : ''}</div>`;
    }).join('') || '<div class="pp-empty-state"><div class="pp-empty-icon" aria-hidden="true">📭</div><div class="pp-empty-title">没有待处理的好友申请</div><div class="pp-empty-text">收到新申请时会出现在这里，可以一键同意或拒绝。</div></div>';
    // v1.5.0 许斌+叶澜（代理系统前端）：在我的（好友中心）顶部加 3 个新入口
    //   💰 我的钱包 / 🎁 邀请好友 / 🏪 代理后台（仅 state.agentMe.isAgent=true 时显示 banner）
    const agentBanner = state.agentMe && state.agentMe.isAgent ? `
      <div class="agent-entry-banner" role="region" aria-label="代理后台入口">
        <div class="agent-banner-left">
          <span class="agent-banner-emoji" aria-hidden="true">🏪</span>
          <div>
            <b class="agent-banner-title">${escapeHtml(state.agentMe.title || '本地代理')}</b>
            <small>${escapeHtml(state.agentMe.regionName || '')} · 分佣率 ${escapeHtml(String(state.agentMe.cityCommissionRate || 0))}%</small>
          </div>
        </div>
        <button type="button" class="primary agent-banner-btn" data-go-view="agent-dash">进入代理后台 →</button>
      </div>` : '';
    $('#friendsView').innerHTML = `<div class="social-grid compact-social-grid"><section class="card social-panel compact-friend-center"><span class="eyebrow">Mine</span><h1>我的 · 好友中心</h1>${agentBanner}<p>好友功能已接入本地 API：搜索、申请、${PK_BATTLE_ENABLED ? '好友 PK history/replay、' : ''}只读伙伴与私信集中在“我的”。</p><div class="friend-quick-actions me-entry-row" aria-label="我的常用入口"><button type="button" class="me-entry me-entry-wallet" data-go-view="wallet"><span class="me-entry-emoji">💰</span><span class="me-entry-name">我的钱包</span></button><button type="button" class="me-entry me-entry-invite" data-go-view="invite"><span class="me-entry-emoji">🎁</span><span class="me-entry-name">邀请好友</span></button><button type="button" data-go-view="chat">聊天广场</button><button type="button" data-go-view="dungeon">共同副本</button><button type="button" data-go-view="bag">我的背包</button><button type="button" data-go-view="pokedex">图鉴</button></div><form id="friendSearchForm" class="friend-search-form"><label>搜索用户名<input name="q" maxlength="40" required placeholder="输入用户名关键词"></label><button class="primary">搜索</button></form><div id="friendSearchMsg" role="status"></div><div class="friend-search-results" id="friendSearchResults"></div><h2>我的好友</h2><div class="friend-list">${friendRows}</div>${renderCoopDungeonHub(friends, state.coopDungeons, state.coopDungeonSessions)}</section><aside class="card social-panel compact-friend-side"><h2>申请与私信</h2>${pendingRows}${PK_BATTLE_ENABLED ? compactFriendBattleHistoryHtml(state.friendBattleHistory) : ''}<div id="friendDetail" class="friend-detail-empty">${PK_BATTLE_ENABLED ? '<p class="social-kicker">点好友卡片上的“挑战好友”会生成 replay；点 history 的 Replay 可回看最近对战。</p>' : '<p class="social-kicker">好友中心：查看伙伴、私信、邀请好友、共同副本都在这里。</p>'}</div></aside></div>`;
    bindViewLinks($('#friendsView'));
    // v1.3.46 许斌（NG P0）：好友搜索 30s 频控 — 按钮禁用 + 倒计时文案；后端 429 时按 retryAfterSec 同步前端 cooldown
    const FRIEND_SEARCH_COOLDOWN_MS = 30 * 1000;
    const submitBtn = $('#friendSearchForm').querySelector('button.primary, button[type="submit"], button:not([type="button"])');
    const restoreBtn = () => { if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = '搜索'; } };
    const startCooldown = (ms) => {
      if (!submitBtn) return;
      const until = Date.now() + ms;
      submitBtn.disabled = true;
      const tick = () => {
        const left = until - Date.now();
        if (left <= 0) { restoreBtn(); return; }
        submitBtn.textContent = `${Math.ceil(left / 1000)}s 后可再搜`;
        setTimeout(tick, 250);
      };
      tick();
    };
    // 跨视图复用：把上次搜索时间记在 state（state.friendSearchLastAt），重渲后仍能续上倒计时
    state.friendSearchLastAt = state.friendSearchLastAt || 0;
    const sinceLast = Date.now() - state.friendSearchLastAt;
    if (sinceLast < FRIEND_SEARCH_COOLDOWN_MS) startCooldown(FRIEND_SEARCH_COOLDOWN_MS - sinceLast);

    $('#friendSearchForm').onsubmit = async e => {
      e.preventDefault();
      if (submitBtn && submitBtn.disabled) return;
      const q = String(new FormData(e.target).get('q') || '').trim();
      if (!q) return;
      state.friendSearchLastAt = Date.now();
      startCooldown(FRIEND_SEARCH_COOLDOWN_MS);
      try {
        const out = await api('/api/users/search?q=' + encodeURIComponent(q));
        $('#friendSearchResults').innerHTML = (out.users || []).map(u => `<div class="friend-result"><div class="friend-meta"><span class="friend-avatar">${escapeHtml(u.username || '?').slice(0, 1).toUpperCase()}</span><div><b>${escapeHtml(u.username)}</b><br><small>伙伴 ${escapeHtml(String(u.pokemonCount || 0))}</small></div></div><button class="friend-request primary" data-user-id="${escapeAttr(u.id)}">发送申请</button></div>`).join('') || '<div class="pp-empty-state"><div class="pp-empty-icon" aria-hidden="true">🔎</div><div class="pp-empty-title">没有匹配的用户</div><div class="pp-empty-text">换个关键词，或让对方在自己的资料里检查用户名拼写。</div></div>';
        $$('.friend-request').forEach(b => b.onclick = () => requestFriend(b.dataset.userId));
      } catch (err) {
        // 后端 429 → 用真实 retryAfter 续倒计时
        const ra = Number(err?.body?.retryAfterMs || (err?.body?.retryAfterSec ? err.body.retryAfterSec * 1000 : 0));
        if (err?.status === 429 && ra > 0) {
          state.friendSearchLastAt = Date.now() - (FRIEND_SEARCH_COOLDOWN_MS - ra);
          startCooldown(ra);
        }
        $('#friendSearchMsg').innerHTML = `<div class="toast">${escapeHtml(err?.message || '搜索失败')}</div>`;
      }
    };
    $$('.friend-accept').forEach(b => b.onclick = () => acceptFriendRequest(b.dataset.id));
    $$('.friend-reject').forEach(b => b.onclick = () => rejectFriendRequest(b.dataset.id));
    $$('.friend-delete').forEach(b => b.onclick = () => deleteFriend(b.dataset.userId));
    $$('.friend-view').forEach(b => b.onclick = () => renderFriendPokemon(b.dataset.userId));
    if (PK_BATTLE_ENABLED) $$('.friend-battle').forEach(b => b.onclick = () => challengeFriend(b.dataset.userId));
    $$('.friend-coop').forEach(b => b.onclick = () => primeCoopInvite(b.dataset.coopInvite));
    bindCoopDungeonActions();
    $$('.friend-history-replay').forEach(b => b.onclick = () => replayFriendBattleFromHistory(b.dataset.battleId));
    $$('.friend-message').forEach(b => b.onclick = () => renderPrivateMessages(b.dataset.userId));
  } catch(e) { $('#friendsView').innerHTML = `<div class="card"><h1>好友</h1><div class="locked-note">${escapeHtml(e.message)}</div></div>`; }
}

async function requestFriend(userId) {
  try { await api('/api/friends/requests', { method:'POST', body: JSON.stringify({ targetUserId: userId }) }); window.ppToast('好友申请已发送', 'success'); $('#friendSearchMsg').innerHTML = '<div class="toast success-note">好友申请已发送。</div>'; renderFriends(); }
  catch(e) { /* api() 已 toast 错误 */ }
}
async function acceptFriendRequest(id) { try { await api('/api/friends/requests/' + id + '/accept', { method:'POST' }); window.ppToast('已通过好友申请', 'success'); renderFriends(); } catch(e) {} }
async function rejectFriendRequest(id) { try { await api('/api/friends/requests/' + id + '/reject', { method:'POST' }); window.ppToast('已拒绝好友申请', 'info'); renderFriends(); } catch(e) {} }
async function deleteFriend(userId) { try { await api('/api/friends/' + encodeURIComponent(userId), { method:'DELETE' }); window.ppToast('已移除好友', 'info'); state.selectedFriendId = null; renderFriends(); } catch(e) {} }

async function renderFriendPokemon(userId) {
  state.selectedFriendId = Number(userId);
  const box = $('#friendDetail');
  box.innerHTML = '<div class="empty">正在加载好友伙伴...</div>';
  try {
    const r = await api('/api/friends/' + encodeURIComponent(userId) + '/pokemon');
    // v1.6.0 许斌（NG 版权清洗 - 前端）：friend-card fallback /assets/pokemon/icons/ → /assets/creatures/{id}.png + 加 onerror 兜底
    const rows = (r.pokemon || []).map(p => `<div class="friend-card"><div class="friend-meta"><img src="${escapeAttr(p.sprites?.icon || `/assets/creatures/${p.pokemonId}.png`)}" alt="${escapeAttr(p.displayName || p.nickname || 'pokemon')}" width="42" height="42" loading="lazy" decoding="async" data-fallback-src="/assets/ui/spirit-logo.svg"><div><b>${escapeHtml(p.nickname || p.displayName || '伙伴')}</b><br><small>Lv.${escapeHtml(String(p.level || 1))} · ${escapeHtml((p.types || []).map(t => typeZh[t] || fmt(t)).join(' / '))}</small></div></div></div>`).join('') || '<div class="empty">好友还没有伙伴。</div>';
    box.innerHTML = `<h2>${escapeHtml(r.user?.username || '好友')} 的伙伴</h2><p class="social-kicker">只读展示：不能喂养、训练或播放叫声。</p>${rows}`;
  } catch(e) { box.innerHTML = `<div class="locked-note">${escapeHtml(e.message)}</div>`; }
}

async function challengeFriend(userId) {
  state.selectedFriendId = Number(userId);
  const box = $('#friendDetail');
  box.innerHTML = '<div class="empty">好友 PK replay 生成中...</div>';
  playBattleBgm();
  try {
    const r = await api('/api/battle/friend', { method:'POST', body: JSON.stringify({ targetUserId: userId }) });
    if (r.user) { state.user = r.user; renderUser(); }
    box.innerHTML = `<h2>挑战好友</h2>${friendBattleReplayHtml(r.battle)}${r.opponent?.readonly ? '<p class="social-kicker">对方伙伴数据为只读，禁止好友精灵声音和互动。</p>' : ''}`;
    // 好友 PK replay 是静态 HTML，约 6s 后淡出
    setTimeout(stopBattleBgm, 6000);
  } catch(e) { stopBattleBgm(); box.innerHTML = `<div class="locked-note">${escapeHtml(e.message)}</div>`; }
}

async function renderPrivateMessages(userId) {
  state.selectedFriendId = Number(userId);
  const box = $('#friendDetail');
  box.innerHTML = '<div class="empty">正在加载私信...</div>';
  try {
    const r = await api('/api/private/messages/' + encodeURIComponent(userId));
    const rows = (r.messages || []).map(m => `<div class="private-message ${Number(m.fromUserId) === Number(state.user.id) ? 'mine' : 'theirs'}"><small>${escapeHtml(m.fromUsername)} · ${escapeHtml(m.createdAt || '')}</small><p>${escapeHtml(m.content)}</p></div>`).join('') || '<div class="pp-empty-state"><div class="pp-empty-icon" aria-hidden="true">✉️</div><div class="pp-empty-title">还没有私信</div><div class="pp-empty-text">下方输入一句问候，开启你们的对话。</div></div>';
    box.innerHTML = `<h2>好友私信</h2><div class="private-message-list">${rows}</div><form id="privateMessageForm" class="friend-search-form"><input name="content" maxlength="500" required placeholder="输入 1-500 字私信"><button class="primary">发送</button></form><div id="privateMsgStatus"></div>`;
    $('#privateMessageForm').onsubmit = async e => { e.preventDefault(); try { const content = new FormData(e.target).get('content'); await api('/api/private/messages', { method:'POST', body: JSON.stringify({ toUserId: userId, content }) }); window.ppToast('私信已发送', 'success'); renderPrivateMessages(userId); } catch(err) { /* api() 已 toast 错误 */ $('#privateMsgStatus').innerHTML = `<div class="locked-note">${escapeHtml(err.message)}</div>`; } };
  } catch(e) { box.innerHTML = `<div class="locked-note">${escapeHtml(e.message)}</div>`; }
}

// ===== DEAD-CODE-REMOVED: renderAdmin / auditSummaryHtml / auditOperatorName / ADMIN_AUDIT_LABELS / renderAdminCoinTransactions
// 前端内嵌后台入口（index.html "后台"按钮 + #adminView 分发）已删，管理功能全部迁至独立 /admin（public/admin.js）。=====

// ===== 个人金币明细（许斌 任务 D）=====
// 通过首页"查看明细"按钮触发的 modal（沿用 showPlayTimeExceededOverlay 的轻量遮罩模式，
// 但允许 ESC/背景点击关闭）。数据来源 /api/coin-transactions（同名，免开新端点）。
async function renderMyCoinTransactions() {
  if (document.getElementById('myCoinTxOverlay')) return;
  const overlay = document.createElement('div');
  overlay.id = 'myCoinTxOverlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.6);z-index:99998;display:flex;align-items:center;justify-content:center;padding:24px;';
  overlay.innerHTML = `<div class="card" style="max-width:560px;width:100%;max-height:80vh;overflow:auto;">
    <div style="display:flex;justify-content:space-between;align-items:center;"><h2 style="margin:0">金币明细</h2><button id="myCoinTxClose" aria-label="关闭">关闭</button></div>
    <div id="myCoinTxBody" style="margin-top:12px"><p style="color:var(--muted)">加载中…</p></div>
  </div>`;
  installModalA11y(overlay);
  document.body.appendChild(overlay);
  const close = () => overlay.remove();
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
  overlay.querySelector('#myCoinTxClose').onclick = close;
  queueMicrotask(() => { try { overlay.querySelector('#myCoinTxClose')?.focus(); } catch {} });
  try {
    const r = await api('/api/coin-transactions');
    const body = overlay.querySelector('#myCoinTxBody');
    if (!body) return;
    if (!r.transactions?.length) { body.innerHTML = '<p style="color:var(--muted)">暂无金币流水</p>'; return; }
    const rows = r.transactions.map(t => `<tr>
      <td>${escapeHtml(String(t.at || '').slice(0, 19))}</td>
      <td>${escapeHtml(t.type || '-')}</td>
      <td>${escapeHtml(String(t.amount || 0))}</td>
      <td>${escapeHtml(String(t.newBalance ?? '-'))}</td>
      <td>${escapeHtml(t.reason || '')}</td>
    </tr>`).join('');
    body.innerHTML = `<table class="admin-table"><thead><tr><th>时间</th><th>类型</th><th>金额</th><th>余额</th><th>备注</th></tr></thead><tbody>${rows}</tbody></table>`;
  } catch (err) {
    const body = overlay.querySelector('#myCoinTxBody');
    if (body) body.innerHTML = `<div class="locked-note">${escapeHtml(err.message || '加载失败')}</div>`;
  }
}

// ===== DEAD-CODE-REMOVED: renderClientErrors / renderAdminUsers / renderAdminSchools / renderAdminChat
// 前端内嵌后台入口已删，这些后台渲染函数全部迁至独立 /admin（public/admin.js）。=====

// ===== Wave 学习进度可视化 (inline SVG, no external lib) =====
// 数据来源：state.user.learning.sessions [{ subject, correct, total, at }]
// streak / bestStreak 来自 state.user.learning
function buildLast7DaysFromSessions(sessions) {
  const buckets = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today.getTime() - i * 24 * 3600 * 1000);
    const key = d.toISOString().slice(0, 10);
    const label = `${d.getMonth() + 1}/${d.getDate()}`;
    buckets.push({ key, label, total: 0, correct: 0 });
  }
  const index = new Map(buckets.map(b => [b.key, b]));
  (sessions || []).forEach(s => {
    if (!s || !s.at) return;
    const key = String(s.at).slice(0, 10);
    const b = index.get(key);
    if (!b) return;
    b.total += Number(s.total || 0);
    b.correct += Number(s.correct || 0);
  });
  return buckets;
}

function buildSubjectAccuracy(sessions) {
  const subjects = ['math', 'english', 'chinese', 'science', 'logic'];
  const acc = Object.fromEntries(subjects.map(s => [s, { total: 0, correct: 0 }]));
  (sessions || []).forEach(s => {
    if (!s || !s.subject || !acc[s.subject]) return;
    acc[s.subject].total += Number(s.total || 0);
    acc[s.subject].correct += Number(s.correct || 0);
  });
  return subjects.map(key => ({
    key,
    name: subjectLabel(key),
    total: acc[key].total,
    correct: acc[key].correct,
    rate: acc[key].total ? acc[key].correct / acc[key].total : 0,
  }));
}

function renderStreakBlockSvg(learning, sessions) {
  const streak = Number(learning?.streak || 0);
  const best = Number(learning?.bestStreak || 0);
  const recent = (sessions || []).slice(-12);
  let spark = '';
  if (recent.length >= 2) {
    const w = 160, h = 38, pad = 2;
    const xs = recent.map((_, i) => pad + (w - 2 * pad) * (i / (recent.length - 1)));
    const ys = recent.map(s => {
      const t = Number(s.total || 0);
      const c = Number(s.correct || 0);
      const r = t ? c / t : 0;
      return h - pad - (h - 2 * pad) * r;
    });
    const d = xs.map((x, i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${ys[i].toFixed(1)}`).join(' ');
    const lastX = xs[xs.length - 1];
    const lastY = ys[ys.length - 1];
    spark = `<svg class="home-progress-spark" viewBox="0 0 ${w} ${h}" role="img" aria-label="最近答题正确率走势"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${lastX.toFixed(1)}" cy="${lastY.toFixed(1)}" r="2.6" fill="currentColor"/></svg>`;
  } else {
    spark = '<small class="home-progress-spark-empty">完成 2 次以上训练后显示趋势</small>';
  }
  return `<div class="home-progress-streak"><span class="eyebrow">连胜</span><div class="home-progress-streak-row"><b class="home-progress-streak-num">${escapeHtml(String(streak))}</b><div class="home-progress-streak-meta"><small>最佳 ${escapeHtml(String(best))} 连胜</small>${spark}</div></div></div>`;
}

function renderRadarSvg(subjectStats) {
  const size = 180;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 64;
  const n = subjectStats.length;
  if (!n) return '';
  const angleFor = i => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const rings = [0.33, 0.66, 1].map(scale => {
    const pts = subjectStats.map((_, i) => {
      const a = angleFor(i);
      return `${(cx + Math.cos(a) * radius * scale).toFixed(1)},${(cy + Math.sin(a) * radius * scale).toFixed(1)}`;
    }).join(' ');
    return `<polygon points="${pts}" fill="none" stroke="currentColor" stroke-opacity="0.18" stroke-width="1"/>`;
  }).join('');
  const axes = subjectStats.map((_, i) => {
    const a = angleFor(i);
    const x = (cx + Math.cos(a) * radius).toFixed(1);
    const y = (cy + Math.sin(a) * radius).toFixed(1);
    return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="currentColor" stroke-opacity="0.18" stroke-width="1"/>`;
  }).join('');
  const dataPts = subjectStats.map((s, i) => {
    const a = angleFor(i);
    const r = radius * Math.max(0.04, Math.min(1, s.rate));
    return `${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`;
  }).join(' ');
  const dataPoly = `<polygon points="${dataPts}" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>`;
  const dots = subjectStats.map((s, i) => {
    const a = angleFor(i);
    const r = radius * Math.max(0.04, Math.min(1, s.rate));
    const x = (cx + Math.cos(a) * r).toFixed(1);
    const y = (cy + Math.sin(a) * r).toFixed(1);
    return `<circle cx="${x}" cy="${y}" r="2.4" fill="currentColor"/>`;
  }).join('');
  const labels = subjectStats.map((s, i) => {
    const a = angleFor(i);
    const lx = cx + Math.cos(a) * (radius + 14);
    const ly = cy + Math.sin(a) * (radius + 14);
    const pct = s.total ? Math.round(s.rate * 100) : 0;
    const text = `${s.name} ${pct}%`;
    // v1.3.40 张策 PM hotfix（NG："逻"字被遮）：
    // text-anchor 按角度动态选边，避免左侧 label 中心超出 viewBox 被裁。
    // cos(a) > 0.3 → 右侧用 start（左对齐到锚点）；< -0.3 → 左侧用 end（右对齐到锚点）；中间用 middle
    const cosA = Math.cos(a);
    const anchor = cosA > 0.3 ? 'start' : (cosA < -0.3 ? 'end' : 'middle');
    return `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${anchor}" dominant-baseline="middle" font-size="10" fill="currentColor">${escapeHtml(text)}</text>`;
  }).join('');
  // v1.3.40 viewBox 左右各加 32px padding，给 label 文字留出空间，不被裁切。
  const padX = 32;
  return `<div class="home-progress-radar"><span class="eyebrow">5 科正确率</span><svg viewBox="${-padX} 0 ${size + padX * 2} ${size}" role="img" aria-label="5 科正确率雷达图">${rings}${axes}${dataPoly}${dots}${labels}</svg></div>`;
}

function renderBarsSvg(days) {
  const totals = days.map(d => d.total);
  const maxTotal = Math.max(1, ...totals);
  const hasAny = totals.some(t => t > 0);
  const w = 240, h = 110, padTop = 6, padBottom = 22, padLeft = 4, padRight = 4;
  const inner = w - padLeft - padRight;
  const barW = inner / days.length - 4;
  const bars = days.map((d, i) => {
    const x = padLeft + i * (inner / days.length) + 2;
    const barH = hasAny ? (h - padTop - padBottom) * (d.total / maxTotal) : 0;
    const y = h - padBottom - barH;
    const rate = d.total ? Math.round((d.correct / d.total) * 100) : 0;
    return `<g><rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="2" ry="2" fill="currentColor" fill-opacity="${d.total ? 0.85 : 0.15}"><title>${escapeHtml(d.label)} · ${d.total} 题 · 正确率 ${rate}%</title></rect><text x="${(x + barW / 2).toFixed(1)}" y="${(h - padBottom + 12).toFixed(1)}" text-anchor="middle" font-size="9" fill="currentColor" fill-opacity="0.7">${escapeHtml(d.label)}</text></g>`;
  }).join('');
  const empty = hasAny ? '' : `<text x="${(w / 2).toFixed(1)}" y="${(h - padBottom) / 2 + 4}" text-anchor="middle" font-size="10" fill="currentColor" fill-opacity="0.55">最近 7 日还没有训练记录</text>`;
  return `<div class="home-progress-bars"><span class="eyebrow">最近 7 日答题量</span><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="最近 7 日答题量柱状图">${bars}${empty}</svg></div>`;
}

function renderHomeProgress() {
  const root = document.getElementById('homeProgressInner');
  if (!root) return;
  const learning = state.user?.learning || {};
  const sessions = Array.isArray(learning.sessions) ? learning.sessions : [];
  const hasAnyAt = sessions.some(s => s && s.at);
  const streakBlock = renderStreakBlockSvg(learning, sessions);
  const subjectStats = buildSubjectAccuracy(sessions);
  const hasSubjectData = subjectStats.some(s => s.total > 0);
  const radarBlock = hasSubjectData ? renderRadarSvg(subjectStats) : '';
  const barsBlock = hasAnyAt ? renderBarsSvg(buildLast7DaysFromSessions(sessions)) : '';
  root.innerHTML = `${streakBlock}${radarBlock}${barsBlock}${!hasSubjectData && !hasAnyAt ? '<p class="home-progress-empty">完成第一次学习训练后，这里会出现 5 科雷达图和 7 日趋势。</p>' : ''}`;
}

// ===== Wave 3-D: 教师 Dashboard 前端视图（许斌） =====
// 本段全部 append 到文件末尾，避免与并发的后端/设计师改动产生冲突。
// 复用：renderRadarSvg / renderBarsSvg / subjectLabel / escapeHtml / escapeAttr / api / ppToast / bindViewLinks / .pp-empty-state

function isTeacherUser() {
  return !!(state.user && state.user.mode === 'school' && state.user.schoolRole === 'teacher');
}

function maybeInjectTeacherEntry() {
  // 当当前用户为教师时，在 home 顶部插入一个明显的"教师入口"按钮（兜底策略：底部 5 Tab 暂未在 app.js 中渲染）。
  if (!isTeacherUser()) return;
  const homeView = document.getElementById('homeView');
  if (!homeView) return;
  if (homeView.querySelector('#teacherEntryCard')) return;
  const entry = document.createElement('section');
  entry.id = 'teacherEntryCard';
  entry.className = 'card teacher-entry-card';
  entry.innerHTML = `
    <span class="eyebrow">教师工作台</span>
    <h2>班级仪表盘</h2>
    <p>查看班级整体训练进度、学生 7 日数据与最近错题。</p>
    <div class="home-primary-actions">
      <button type="button" class="primary" data-go-view="teacher">进入班级面板</button>
    </div>`;
  homeView.insertBefore(entry, homeView.firstChild);
  // 绑定一次按钮即可：bindViewLinks 在 renderViews 结尾会统一处理 data-go-view
}

// v1.7.x 许斌（权限改造 Block 5）：学生「申请加入班级」入口。
// 仅对校园版、非教职角色、且尚未加入班级（无 classId）的学生展示。
// 学生填班级 ID → POST /api/class/join-request {classId} → pending 等老师批准。
function isSchoolStudent() {
  if (!state.user || state.user.mode !== 'school') return false;
  const staffRoles = ['teacher', 'homeroom-teacher', 'principal', 'admin', 'bureau-officer'];
  if (staffRoles.includes(state.user.schoolRole)) return false;
  if (state.user.role === 'admin') return false;
  return true;
}

function maybeInjectStudentJoinClass() {
  if (!isSchoolStudent()) return;
  if (state.user.classId) return; // 已在班级，不再展示申请入口
  const homeView = document.getElementById('homeView');
  if (!homeView) return;
  if (homeView.querySelector('#studentJoinClassCard')) return;
  const entry = document.createElement('section');
  entry.id = 'studentJoinClassCard';
  entry.className = 'card';
  entry.innerHTML = `
    <span class="eyebrow">加入班级</span>
    <h2>申请加入班级</h2>
    <p>输入老师提供的班级 ID 提交申请，老师批准后即可加入班级。</p>
    <div class="form-row" style="display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap">
      <label style="flex:1;min-width:160px">班级 ID<input type="text" id="joinClassIdInput" maxlength="40" placeholder="向老师索取班级 ID" autocomplete="off"></label>
      <button type="button" class="primary" id="joinClassSubmitBtn" style="white-space:nowrap">申请加入</button>
    </div>`;
  homeView.insertBefore(entry, homeView.firstChild);
  const submitBtn = entry.querySelector('#joinClassSubmitBtn');
  const idInput = entry.querySelector('#joinClassIdInput');
  if (submitBtn) submitBtn.onclick = async () => {
    const classId = (idInput.value || '').trim();
    if (!classId) { try { window.ppToast('请输入班级 ID', 'error'); } catch {} return; }
    submitBtn.disabled = true;
    const old = submitBtn.textContent;
    submitBtn.textContent = '提交中...';
    try {
      await api('/api/class/join-request', { method: 'POST', body: JSON.stringify({ classId }) });
      try { window.ppToast('申请已提交，等待老师批准', 'success'); } catch {}
      idInput.value = '';
    } catch (err) {
      try { window.ppToast(err.message || '申请失败，请稍后重试', 'error'); } catch {}
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = old;
    }
  };
}

function teacherEmptyState(icon, title, text, ctaHtml = '') {
  return `<div class="pp-empty-state"><div class="pp-empty-icon">${escapeHtml(icon)}</div><div class="pp-empty-title">${escapeHtml(title)}</div><div class="pp-empty-text">${escapeHtml(text)}</div>${ctaHtml ? `<div class="pp-empty-cta">${ctaHtml}</div>` : ''}</div>`;
}

function teacherFormatRelative(ts) {
  if (!ts) return '从未';
  const t = new Date(ts).getTime();
  if (!Number.isFinite(t)) return '从未';
  const diff = Date.now() - t;
  if (diff < 60_000) return '刚刚';
  if (diff < 3600_000) return Math.floor(diff / 60_000) + ' 分钟前';
  if (diff < 86400_000) return Math.floor(diff / 3600_000) + ' 小时前';
  const d = Math.floor(diff / 86400_000);
  if (d < 7) return d + ' 天前';
  return new Date(ts).toISOString().slice(0, 10);
}

async function fetchTeacherDashboardData() {
  // 后端可能尚未接通，404/500 时返回 null，渲染层走空状态。
  try {
    const [meRes, summaryRes] = await Promise.all([
      api('/api/teacher/me').catch(() => null),
      api('/api/teacher/school/summary').catch(() => null),
    ]);
    return {
      school: meRes?.school || null,
      students: Array.isArray(meRes?.students) ? meRes.students : [],
      summary: summaryRes || null,
      ok: !!(meRes || summaryRes),
    };
  } catch (err) {
    return { school: null, students: [], summary: null, ok: false, error: err };
  }
}

async function renderTeacherDashboard() {
  const root = document.getElementById('teacherView');
  if (!root) return;
  if (!isTeacherUser()) {
    root.innerHTML = teacherEmptyState('🔒', '仅教师可见', '当前账号无教师权限，无法查看班级面板。', '<button type="button" data-go-view="home">返回首页</button>');
    bindViewLinks(root);
    return;
  }
  root.innerHTML = `<div class="teacher-dashboard"><section class="card teacher-loading"><span class="eyebrow">Teacher</span><h1>班级面板</h1><p>正在加载班级数据……</p></section></div>`;

  const data = await fetchTeacherDashboardData();
  if (!data.ok) {
    ppToast('教师模块即将上线', 'info');
    root.innerHTML = `<div class="teacher-dashboard">${teacherEmptyState('🏫', '教师模块即将上线', '后台接口正在准备中，稍后再来查看班级数据。', '<button type="button" data-go-view="home">返回首页</button>')}</div>`;
    bindViewLinks(root);
    return;
  }

  state.teacherSummary = data.summary;
  state.teacherStudents = data.students;

  const summary = data.summary || {};
  const totalStudents = Number(summary.totalStudents ?? data.students.length ?? 0);
  const activeToday = Number(summary.activeToday ?? 0);
  const avgAccuracyPct = Math.round(Number(summary.avgAccuracy ?? 0) * 100);
  const weakest = summary.weakestSubject ? subjectLabel(summary.weakestSubject) : '—';
  const schoolName = data.school?.name || state.user?.schoolId || '我的班级';

  const summaryHtml = `
    <section class="card teacher-summary-card">
      <span class="eyebrow">${escapeHtml(schoolName)}</span>
      <h1>班级面板</h1>
      <div class="teacher-summary-grid">
        <div class="teacher-summary-cell"><small>班级人数</small><b>${escapeHtml(String(totalStudents))}</b></div>
        <div class="teacher-summary-cell"><small>今日活跃</small><b>${escapeHtml(String(activeToday))}</b></div>
        <div class="teacher-summary-cell"><small>班级平均正确率</small><b>${escapeHtml(String(avgAccuracyPct))}%</b></div>
        <div class="teacher-summary-cell"><small>最弱科目</small><b>${escapeHtml(weakest)}</b></div>
      </div>
    </section>`;

  let listHtml;
  if (!data.students.length) {
    listHtml = `<section class="card teacher-students-card">${teacherEmptyState('🏫', '班里还没有学生', '邀请学生加入校园后，这里会出现他们的训练进度。')}</section>`;
  } else {
    const rows = data.students.filter(s => s && s.id != null).map(s => {
      const id = escapeAttr(String(s.id));
      const username = escapeHtml(s.username || '匿名学生');
      const last = escapeHtml(teacherFormatRelative(s.lastActiveAt));
      const today = escapeHtml(String(s.sessionsToday ?? 0));
      const acc = Math.round(Number(s.accuracy7d ?? 0) * 100);
      const streak = escapeHtml(String(s.streak ?? 0));
      const disabledTag = s.disabled ? ' <small class="teacher-row-disabled">已停用</small>' : '';
      return `<tr><td>${username}${disabledTag}</td><td>${last}</td><td>${today}</td><td>${acc}%</td><td>${streak}</td><td><button type="button" class="teacher-view-student" data-user-id="${id}">查看</button></td></tr>`;
    }).join('');
    listHtml = `
      <section class="card teacher-students-card">
        <span class="eyebrow">学生列表</span>
        <h2>共 ${escapeHtml(String(data.students.length))} 名学生</h2>
        <div class="teacher-table-wrap">
          <table class="teacher-students-table">
            <thead><tr><th>用户名</th><th>最近活跃</th><th>今日训练量</th><th>7 日正确率</th><th>连胜</th><th>操作</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </section>`;
  }

  // v1.7.x 许斌（权限改造 Block 6）：待处理入班申请 + 按用户 ID 邀请入班 两块卡片。
  const requestsHtml = `
    <section class="card teacher-join-requests-card" id="teacherJoinRequestsCard">
      <span class="eyebrow">入班申请</span>
      <h2>待处理入班申请</h2>
      <div id="teacherJoinRequestsList"><div class="locked-note">加载中…</div></div>
    </section>`;
  const inviteHtml = `
    <section class="card teacher-invite-card" id="teacherInviteCard">
      <span class="eyebrow">邀请入班</span>
      <h2>按用户 ID 邀请入班</h2>
      <p>学生可在「我的」资料卡查看自己的 ID。输入该 ID 并选择班级即可直接将其加入。</p>
      <div class="form-row" style="display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap">
        <label style="flex:1;min-width:140px">用户 ID<input type="text" id="inviteUserIdInput" maxlength="40" placeholder="学生的用户 ID" autocomplete="off"></label>
        <label style="flex:1;min-width:160px">班级<select id="inviteClassSelect"><option value="">加载中…</option></select></label>
        <button type="button" class="primary" id="inviteSubmitBtn" style="white-space:nowrap">邀请</button>
      </div>
    </section>`;

  root.innerHTML = `<div class="teacher-dashboard">${summaryHtml}${requestsHtml}${inviteHtml}${listHtml}</div>`;
  root.querySelectorAll('.teacher-view-student').forEach(btn => {
    btn.onclick = () => {
      state.teacherSelectedStudentId = btn.dataset.userId;
      state.view = 'teacher-student';
      renderViews();
    };
  });
  bindViewLinks(root);
  try { loadTeacherJoinRequests(); } catch (e) { console.warn('[teacher-join-requests] failed:', e); }
  try { loadTeacherInviteClasses(); } catch (e) { console.warn('[teacher-invite-classes] failed:', e); }
}

// v1.7.x 许斌（权限改造 Block 6）：拉取并渲染待处理入班申请列表。
// GET /api/class/join-requests → { requests:[{ id, username, className, ... }] }（字段名按后端实际兜底）
async function loadTeacherJoinRequests() {
  const box = document.getElementById('teacherJoinRequestsList');
  if (!box) return;
  let list = [];
  try {
    const r = await api('/api/class/join-requests', { __silent: true });
    list = Array.isArray(r?.requests) ? r.requests : (Array.isArray(r) ? r : []);
  } catch (err) {
    box.innerHTML = `<div class="locked-note">申请列表加载失败：${escapeHtml(err.message || '')}</div>`;
    return;
  }
  if (!list.length) {
    box.innerHTML = '<div class="locked-note">暂无待处理的入班申请</div>';
    return;
  }
  box.innerHTML = list.map(req => {
    const id = escapeAttr(String(req.id));
    const uname = escapeHtml(req.username || ('用户 ' + (req.userId ?? '')));
    const cname = escapeHtml(req.className || ('班级 ' + (req.classId ?? '')));
    return `<div class="teacher-join-request-row" data-req-id="${id}" style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid var(--pp-border,#ede9fe)">
      <div><b>${uname}</b> <small style="color:var(--pp-muted)">申请加入 ${cname}</small></div>
      <div style="display:flex;gap:6px">
        <button type="button" class="primary join-req-approve" data-req-id="${id}" style="padding:4px 12px">批准</button>
        <button type="button" class="ghost join-req-reject" data-req-id="${id}" style="padding:4px 12px">拒绝</button>
      </div>
    </div>`;
  }).join('');
  const handle = async (id, action, btn) => {
    btn.disabled = true;
    try {
      await api(`/api/class/join-request/${encodeURIComponent(id)}/${action}`, { method: 'POST' });
      try { window.ppToast(action === 'approve' ? '已批准入班' : '已拒绝申请', 'success'); } catch {}
      loadTeacherJoinRequests(); // 刷新列表
    } catch (err) {
      btn.disabled = false;
      try { window.ppToast(err.message || '操作失败，请重试', 'error'); } catch {}
    }
  };
  box.querySelectorAll('.join-req-approve').forEach(b => { b.onclick = () => handle(b.dataset.reqId, 'approve', b); });
  box.querySelectorAll('.join-req-reject').forEach(b => { b.onclick = () => handle(b.dataset.reqId, 'reject', b); });
}

// v1.7.x 许斌（权限改造 Block 6）：填充邀请班级下拉 + 绑定邀请按钮。
// 班级列表复用 /api/leaderboard/classes-overview（返回老师管辖班级 classId/className/memberCount）。
async function loadTeacherInviteClasses() {
  const select = document.getElementById('inviteClassSelect');
  const btn = document.getElementById('inviteSubmitBtn');
  const idInput = document.getElementById('inviteUserIdInput');
  if (!select || !btn || !idInput) return;
  try {
    const r = await api('/api/leaderboard/classes-overview?period=all', { __silent: true });
    const classes = Array.isArray(r?.classes) ? r.classes : [];
    if (!classes.length) {
      select.innerHTML = '<option value="">（暂无可选班级）</option>';
    } else {
      select.innerHTML = '<option value="">— 请选择班级 —</option>' + classes.map(c =>
        `<option value="${escapeAttr(String(c.classId))}">${escapeHtml(c.className || ('班级 ' + c.classId))}${c.memberCount != null ? '（' + c.memberCount + ' 人）' : ''}</option>`
      ).join('');
    }
  } catch (err) {
    select.innerHTML = '<option value="">班级加载失败</option>';
  }
  btn.onclick = async () => {
    const userId = (idInput.value || '').trim();
    const classId = select.value;
    if (!userId) { try { window.ppToast('请输入用户 ID', 'error'); } catch {} return; }
    if (!classId) { try { window.ppToast('请选择班级', 'error'); } catch {} return; }
    btn.disabled = true;
    const old = btn.textContent;
    btn.textContent = '邀请中...';
    try {
      await api('/api/class/invite', { method: 'POST', body: JSON.stringify({ classId, userId }) });
      try { window.ppToast('已将该用户加入班级', 'success'); } catch {}
      idInput.value = '';
    } catch (err) {
      try { window.ppToast(err.message || '邀请失败，请重试', 'error'); } catch {}
    } finally {
      btn.disabled = false;
      btn.textContent = old;
    }
  };
}

async function renderTeacherStudent(userId) {
  const root = document.getElementById('teacher-studentView');
  if (!root) return;
  if (!isTeacherUser()) {
    root.innerHTML = teacherEmptyState('🔒', '仅教师可见', '当前账号无教师权限。', '<button type="button" data-go-view="home">返回首页</button>');
    bindViewLinks(root);
    return;
  }
  if (!userId) {
    root.innerHTML = teacherEmptyState('🧭', '未选择学生', '请从班级列表中选择一名学生查看详情。', '<button type="button" data-go-view="teacher">返回班级面板</button>');
    bindViewLinks(root);
    return;
  }

  root.innerHTML = `<div class="teacher-student-detail"><section class="card"><span class="eyebrow">Teacher</span><h1>学生详情</h1><p>正在加载……</p></section></div>`;

  let detail = null;
  try {
    detail = await api(`/api/teacher/students/${encodeURIComponent(userId)}/progress`);
  } catch (err) {
    ppToast('教师模块即将上线', 'info');
    root.innerHTML = `<div class="teacher-student-detail"><div class="teacher-detail-toolbar"><button type="button" id="teacherBackBtn">← 返回</button></div>${teacherEmptyState('📊', '暂无学生数据', '该学生进度暂未生成或后端接口尚未接通。')}</div>`;
    const backBtn = root.querySelector('#teacherBackBtn');
    if (backBtn) backBtn.onclick = () => { state.view = 'teacher'; renderViews(); };
    bindViewLinks(root);
    return;
  }

  const user = detail?.user || {};
  const subjects = Array.isArray(detail?.subjects) ? detail.subjects : [];
  const last7d = Array.isArray(detail?.last7d) ? detail.last7d : [];
  const wrongBook = Array.isArray(detail?.wrongBook) ? detail.wrongBook.slice(0, 20) : [];
  const schoolName = state.teacherSummary?.school?.name || state.user?.schoolId || '校园';

  // 给雷达图喂数据：复用 renderRadarSvg(subjectStats) — 需要 {name, rate, total} 数组
  const subjectStats = subjects.length
    ? subjects.map(s => ({ key: s.key, name: s.name || subjectLabel(s.key), rate: Number(s.rate) || 0, total: Number(s.total) || 0, correct: Number(s.correct) || 0 }))
    : ['math', 'chinese', 'english', 'science', 'general'].map(k => ({ key: k, name: subjectLabel(k), rate: 0, total: 0, correct: 0 }));
  const hasSubjectData = subjectStats.some(s => s.total > 0);
  const radarBlock = hasSubjectData ? renderRadarSvg(subjectStats) : '<div class="teacher-empty-chart">还没有 5 科训练数据</div>';

  // 7 日柱状图：renderBarsSvg(days) 期望 {label, total, correct}
  const barsDays = last7d.length
    ? last7d.map(d => ({ label: (d.date || '').slice(5), total: Number(d.total) || 0, correct: Number(d.correct) || 0 }))
    : [];
  const barsBlock = barsDays.length ? renderBarsSvg(barsDays) : '<div class="teacher-empty-chart">最近 7 日还没有训练记录</div>';

  let wrongHtml;
  if (!wrongBook.length) {
    wrongHtml = teacherEmptyState('🎉', '没有错题', '该学生最近没有错题记录。');
  } else {
    const items = wrongBook.map(w => {
      const subj = escapeHtml(w.subjectName || subjectLabel(w.subject || ''));
      const q = escapeHtml(w.question || w.prompt || '题目');
      const chosen = escapeHtml(String(w.chosen ?? w.userAnswer ?? '—'));
      const correct = escapeHtml(String(w.correct ?? w.correctAnswer ?? '—'));
      return `<li class="teacher-wrong-item"><div class="teacher-wrong-meta"><span class="teacher-wrong-subj">${subj}</span></div><div class="teacher-wrong-q">${q}</div><div class="teacher-wrong-ans"><span>答：${chosen}</span><span>正确：${correct}</span></div></li>`;
    }).join('');
    wrongHtml = `<ul class="teacher-wrong-list">${items}</ul>`;
  }

  root.innerHTML = `
    <div class="teacher-student-detail">
      <section class="card teacher-detail-header">
        <div class="teacher-detail-toolbar">
          <button type="button" id="teacherBackBtn">← 返回班级面板</button>
        </div>
        <span class="eyebrow">${escapeHtml(schoolName)}</span>
        <h1>${escapeHtml(user.username || '学生')}</h1>
        <p>连胜 ${escapeHtml(String(user.streak ?? 0))} · 最近活跃 ${escapeHtml(teacherFormatRelative(user.lastActiveAt))}</p>
      </section>
      <section class="card teacher-detail-charts">
        <span class="eyebrow">学习概览</span>
        <div class="teacher-charts-grid">${radarBlock}${barsBlock}</div>
      </section>
      <section class="card teacher-detail-wrongbook">
        <span class="eyebrow">最近错题</span>
        <h2>最近 ${escapeHtml(String(wrongBook.length))} 条</h2>
        ${wrongHtml}
      </section>
    </div>`;

  const backBtn = root.querySelector('#teacherBackBtn');
  if (backBtn) backBtn.onclick = () => { state.view = 'teacher'; renderViews(); };
  bindViewLinks(root);
}

// ============================================================
// NG v1 多角色扩展：绑定流程 / 监护人 / admin 强化 / 入口
// Author: 许斌（与韩明 API 契约 v1.0 对接）
// ============================================================

// ----- A. 注册后绑定流程页 -----
const BINDING_POSITIONS = [
  { key: 'student', label: '学生', icon: '🎒' },
  { key: 'parent', label: '家长', icon: '👨‍👩‍👧' },
  { key: 'teacher', label: '教师', icon: '🧑‍🏫' },
  { key: 'adult', label: '其他成人', icon: '🧑' },
];
const BINDING_GRADES = [
  { value: 'kindergarten', label: '幼儿园' },
  { value: 'g1', label: '小学一年级' },
  { value: 'g2', label: '小学二年级' },
  { value: 'g3', label: '小学三年级' },
  { value: 'g4', label: '小学四年级' },
  { value: 'g5', label: '小学五年级' },
  { value: 'g6', label: '小学六年级' },
  { value: 'mg1', label: '初中一年级' },
  { value: 'mg2', label: '初中二年级' },
  { value: 'mg3', label: '初中三年级' },
  { value: 'hg1', label: '高中一年级' },
  { value: 'hg2', label: '高中二年级' },
  { value: 'hg3', label: '高中三年级' },
  { value: 'college', label: '大学' },
  { value: 'master', label: '硕士研究生' },
  { value: 'phd', label: '博士研究生' },
];

state.binding = state.binding || { step: 1, position: '', gradeLevel: '', avatarId: null, age: '', inviteCode: '', avatars: null };

async function renderBinding() {
  const root = $('#bindingView');
  if (!root) return;
  const b = state.binding;
  const totalSteps = 4;
  const adult = b.position === 'parent' || b.position === 'adult' || b.position === 'teacher';
  const progressPct = Math.round((b.step / totalSteps) * 100);

  // 预拉头像列表（步骤 3 用），缓存在 state.binding.avatars
  if (b.step === 3 && !b.avatars) {
    try { const r = await api('/api/avatars'); b.avatars = r.avatars || []; }
    catch (err) { b.avatars = []; }
  }

  let stepHtml = '';
  if (b.step === 1) {
    stepHtml = `
      <h2>第一步：你的身份</h2>
      <p style="color:var(--muted)">选择最贴近你身份的一项，之后还能在个人资料里调整。</p>
      <div class="binding-position-grid">
        ${BINDING_POSITIONS.map(p => `<button type="button" class="binding-position-btn ${b.position === p.key ? 'is-selected' : ''}" data-position="${escapeAttr(p.key)}"><span class="binding-position-icon" aria-hidden="true">${p.icon}</span><b>${escapeHtml(p.label)}</b></button>`).join('')}
      </div>`;
  } else if (b.step === 2) {
    const optional = adult;
    stepHtml = `
      <h2>第二步：${optional ? '年级（选填）' : '我的年级'}</h2>
      <p style="color:var(--muted)">${optional ? '成人用户可不填，系统按通用难度推送。' : '年级用于推送对应难度的题目和学习路径。'}</p>
      <label>当前年级
        <select id="bindingGradeSelect">
          <option value="">${optional ? '不填' : '请选择'}</option>
          ${BINDING_GRADES.map(g => `<option value="${escapeAttr(g.value)}" ${b.gradeLevel === g.value ? 'selected' : ''}>${escapeHtml(g.label)}</option>`).join('')}
        </select>
      </label>
      <label>年龄（选填）<input type="number" id="bindingAgeInput" min="3" max="120" value="${escapeAttr(String(b.age || ''))}" placeholder="例如 9"></label>
      <label>校园邀请码（选填）<input type="text" id="bindingInviteInput" maxlength="24" value="${escapeAttr(b.inviteCode || '')}" placeholder="如有校园邀请码可填写"></label>`;
  } else if (b.step === 3) {
    const avatars = b.avatars || [];
    const grid = avatars.length
      ? `<div class="binding-avatar-grid">${avatars.map(a => `<button type="button" class="binding-avatar-btn ${b.avatarId === a.id ? 'is-selected' : ''}" data-avatar-id="${escapeAttr(a.id)}" title="${escapeAttr(a.name || ('头像 ' + a.id))}"><img src="${avatarSrc(escapeAttr(a.id))}" alt="${escapeAttr(a.name || ('头像 ' + a.id))}" width="80" height="80" loading="lazy" decoding="async" data-fallback-src="/assets/avatars/${escapeAttr(a.id)}.svg"><small>${escapeHtml(a.name || ('#' + a.id))}</small></button>`).join('')}</div>`
      : `<div class="pp-empty-state"><div class="pp-empty-icon">🎭</div><div class="pp-empty-title">头像加载中或不可用</div><div class="pp-empty-text">可稍后在个人资料中再选。</div></div>`;
    stepHtml = `
      <h2>第三步：选择头像</h2>
      <p style="color:var(--muted)">挑一个像素风格头像作为你的训练师形象（共 ${escapeHtml(String(avatars.length))} 个）。</p>
      ${grid}`;
  } else if (b.step === 4) {
    const posLabel = BINDING_POSITIONS.find(p => p.key === b.position)?.label || '-';
    const gradeLabel = BINDING_GRADES.find(g => g.value === b.gradeLevel)?.label || (adult ? '（成人，可不填）' : '-');
    stepHtml = `
      <h2>第四步：确认资料</h2>
      <p style="color:var(--muted)">检查无误后点击"完成"，即可进入乐园。</p>
      <ul class="binding-confirm-list">
        <li><span>身份</span><b>${escapeHtml(posLabel)}</b></li>
        <li><span>年级</span><b>${escapeHtml(gradeLabel)}</b></li>
        <li><span>年龄</span><b>${escapeHtml(String(b.age || '-'))}</b></li>
        <li><span>头像</span><b>${b.avatarId ? '#' + escapeHtml(String(b.avatarId)) : '未选择'}</b></li>
        <li><span>邀请码</span><b>${escapeHtml(b.inviteCode || '无')}</b></li>
      </ul>`;
  }

  const nextLabel = b.step === totalSteps ? '完成绑定' : '下一步';
  const canProceed = (() => {
    if (b.step === 1) return !!b.position;
    if (b.step === 2) return adult || !!b.gradeLevel;
    if (b.step === 3) return !!b.avatarId || (b.avatars && b.avatars.length === 0);
    return true;
  })();

  root.innerHTML = `
    <div class="binding-shell">
      <div class="card binding-card">
        <div class="binding-progress" aria-label="绑定进度">
          <span class="eyebrow">完善资料 · ${b.step}/${totalSteps}</span>
          <div class="binding-progress-bar"><i style="width:${progressPct}%"></i></div>
        </div>
        <div class="binding-step-body">${stepHtml}</div>
        <div class="binding-actions">
          <button type="button" id="bindingPrev" ${b.step <= 1 ? 'disabled' : ''}>上一步</button>
          <button type="button" id="bindingNext" class="primary" ${canProceed ? '' : 'disabled'}>${nextLabel}</button>
        </div>
        <div id="bindingMsg" role="status" aria-live="polite"></div>
      </div>
    </div>`;

  // 步骤 1：身份选择
  root.querySelectorAll('.binding-position-btn').forEach(btn => btn.onclick = () => {
    b.position = btn.dataset.position;
    renderBinding();
  });
  // 步骤 2：年级 / 年龄 / 邀请码
  const gradeSel = root.querySelector('#bindingGradeSelect');
  if (gradeSel) gradeSel.onchange = () => { b.gradeLevel = gradeSel.value; };
  const ageInput = root.querySelector('#bindingAgeInput');
  if (ageInput) ageInput.oninput = () => { b.age = ageInput.value; };
  const inviteInput = root.querySelector('#bindingInviteInput');
  if (inviteInput) inviteInput.oninput = () => { b.inviteCode = inviteInput.value; };
  // 步骤 3：头像
  root.querySelectorAll('.binding-avatar-btn').forEach(btn => btn.onclick = () => {
    b.avatarId = Number(btn.dataset.avatarId);
    root.querySelectorAll('.binding-avatar-btn').forEach(x => x.classList.toggle('is-selected', Number(x.dataset.avatarId) === b.avatarId));
    const nextBtn = root.querySelector('#bindingNext');
    if (nextBtn) nextBtn.disabled = false;
  });
  // 上一步
  root.querySelector('#bindingPrev').onclick = () => {
    if (b.step > 1) { b.step -= 1; renderBinding(); }
  };
  // 下一步 / 完成
  root.querySelector('#bindingNext').onclick = async () => {
    if (b.step < totalSteps) { b.step += 1; renderBinding(); return; }
    // 最终提交
    const body = { gradeLevel: b.gradeLevel || undefined, position: b.position, avatarId: b.avatarId || undefined };
    if (b.age) body.age = Number(b.age);
    if (b.inviteCode) body.inviteCode = b.inviteCode;
    try {
      const r = await api('/api/me/bind', { method: 'POST', body: JSON.stringify(body) });
      if (r && r.user) state.user = r.user;
      else state.user = { ...state.user, bound: true, position: b.position, gradeLevel: b.gradeLevel, avatarId: b.avatarId };
      try { window.ppToast('资料已完善，欢迎来到校园宠物-Qwish！', 'success'); } catch {}
      state.binding = { step: 1, position: '', gradeLevel: '', avatarId: null, age: '', inviteCode: '', avatars: null };
      state.view = 'home';
      renderViews();
    } catch (err) {
      const box = root.querySelector('#bindingMsg');
      if (box) box.innerHTML = `<div class="locked-note">${escapeHtml(err.message || '绑定失败')}</div>`;
    }
  };
}

// ----- C. 监护人面板 -----
async function renderGuardian() {
  const root = $('#guardianView');
  if (!root) return;
  if (state.user.position !== 'parent') {
    root.innerHTML = `<div class="card"><h1>监护人面板</h1><div class="pp-empty-state"><div class="pp-empty-icon">🔒</div><div class="pp-empty-title">仅家长可用</div><div class="pp-empty-text">当前账号不是家长身份，可在个人资料中修改。</div><button type="button" class="pp-empty-cta" data-go-view="home">返回首页</button></div></div>`;
    bindViewLinks(root);
    return;
  }
  let dependents = [];
  try {
    const r = await api('/api/guardian/dependents').catch(() => null);
    if (r && Array.isArray(r.dependents)) dependents = r.dependents;
    else if (Array.isArray(state.user.dependents)) dependents = state.user.dependents;
  } catch {
    dependents = Array.isArray(state.user.dependents) ? state.user.dependents : [];
  }
  const childRow = c => `
    <div class="card guardian-child-card" data-child-id="${escapeAttr(c.id)}">
      <div class="guardian-child-head">
        <b>${escapeHtml(c.username || c.nickname || ('#' + c.id))}</b>
        <small>今日已玩 ${escapeHtml(String(c.playedMinutesToday || 0))} 分钟 · 上限 ${escapeHtml(String(c.timeLimitMinutes || '未设'))}</small>
      </div>
      <form class="guardian-grant-coins" data-child="${escapeAttr(c.id)}">
        <label>转赠金币<input name="amount" type="number" min="1" max="9999" required placeholder="数量"></label>
        <button class="primary">发放</button>
        <p style="color: #c92a2a; font-size: 12px; margin-top: 8px;">
          ⚠️ 金币等同于充值货币，转赠相当于家庭内部余额转账，请勿误操作
        </p>
      </form>
      <form class="guardian-time-limit" data-child="${escapeAttr(c.id)}">
        <label>每日时长（分钟）<input name="minutes" type="number" min="0" max="1440" required value="${escapeAttr(String(c.timeLimitMinutes || 60))}"></label>
        <button>更新时长</button>
      </form>
    </div>`;
  const childList = dependents.length
    ? `<div class="guardian-children">${dependents.map(childRow).join('')}</div>`
    : `<div class="pp-empty-state"><div class="pp-empty-icon">👨‍👧</div><div class="pp-empty-title">还没绑定孩子</div><div class="pp-empty-text">输入孩子的手机号即可建立监护关系。</div></div>`;
  root.innerHTML = `
    <div class="card">
      <h1>监护人面板</h1>
      <p style="color:var(--muted)">在这里绑定孩子账号、查看他们的游戏时长，并可发放金币或调整每日时长上限。</p>
      <section class="guardian-bind">
        <h3>绑定孩子</h3>
        <form id="guardianBindForm" class="lesson-form">
          <label>孩子的手机号<input name="dependentPhone" type="tel" required pattern="1[3-9][0-9]{9}" maxlength="11" placeholder="11 位手机号"></label>
          <button class="primary">建立监护关系</button>
        </form>
      </section>
      <section class="guardian-list"><h3>已绑定孩子</h3>${childList}</section>
      <div id="guardianMsg" role="status" aria-live="polite"></div>
    </div>`;
  bindViewLinks(root);
  root.querySelector('#guardianBindForm').onsubmit = async e => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target));
    if (!/^1[3-9]\d{9}$/.test(data.dependentPhone || '')) {
      try { window.ppToast('请输入正确的 11 位手机号', 'error'); } catch {}
      return;
    }
    try {
      await api('/api/guardian/bind-dependent', { method: 'POST', body: JSON.stringify({ dependentPhone: data.dependentPhone }) });
      try { window.ppToast('已绑定孩子账号', 'success'); } catch {}
      renderGuardian();
    } catch {} // api() 已 toast
  };
  root.querySelectorAll('.guardian-grant-coins').forEach(form => form.onsubmit = async e => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    const amount = Number(data.amount);
    if (!amount || amount <= 0) return;
    try {
      await api('/api/guardian/grant-coins/' + form.dataset.child, { method: 'POST', body: JSON.stringify({ amount }) });
      try { window.ppToast('金币已转赠', 'success'); } catch {}
      renderGuardian();
    } catch {}
  });
  root.querySelectorAll('.guardian-time-limit').forEach(form => form.onsubmit = async e => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    const minutes = Number(data.minutes);
    if (!Number.isFinite(minutes) || minutes < 0) return;
    try {
      await api('/api/guardian/set-time-limit/' + form.dataset.child, { method: 'POST', body: JSON.stringify({ minutes }) });
      try { window.ppToast('每日时长已更新', 'success'); } catch {}
      renderGuardian();
    } catch {}
  });
}

// ----- E. home 入口注入 -----
function maybeInjectGuardianEntry() {
  if (state.user?.position !== 'parent') return;
  const homeView = document.getElementById('homeView');
  if (!homeView || homeView.querySelector('#guardianEntryCard')) return;
  const entry = document.createElement('section');
  entry.id = 'guardianEntryCard';
  entry.className = 'card guardian-entry-card';
  entry.innerHTML = `
    <span class="eyebrow">监护人</span>
    <h2>家长监护面板</h2>
    <p>查看孩子的游戏时长、发放金币、设置每日时长上限。</p>
    <div class="home-primary-actions">
      <button type="button" class="primary" data-go-view="guardian">进入监护面板</button>
    </div>`;
  homeView.insertBefore(entry, homeView.firstChild);
}

function maybeInjectSchoolRoleStub() {
  const role = state.user?.schoolRole;
  if (!role || !['principal', 'homeroom-teacher', 'bureau-officer'].includes(role)) return;
  const homeView = document.getElementById('homeView');
  if (!homeView || homeView.querySelector('#schoolRoleStubCard')) return;
  const roleMeta = {
    'homeroom-teacher': { label: '班主任', title: '我的班级', view: 'homeroom', desc: '查看本班学生训练进度、错题与笔记，发放奖励道具。' },
    'principal':         { label: '校长',   title: '我的学校', view: 'principal', desc: '查看本校班级与教师，任命班主任、查看学生总览。' },
    'bureau-officer':    { label: '教育局', title: '本市学校', view: 'bureau',    desc: '查看辖区内学校与校长，注册新学校、任命校长。' },
  };
  const meta = roleMeta[role];
  const entry = document.createElement('section');
  entry.id = 'schoolRoleStubCard';
  entry.className = 'card school-role-stub-card';
  entry.innerHTML = `
    <span class="eyebrow">${escapeHtml(meta.label)}</span>
    <h2>${escapeHtml(meta.title)}</h2>
    <p>${escapeHtml(meta.desc)}</p>
    <div class="home-primary-actions"><button type="button" class="primary" data-go-view="${escapeAttr(meta.view)}">进入${escapeHtml(meta.title)}</button></div>`;
  homeView.insertBefore(entry, homeView.firstChild);
}

// ===== DEAD-CODE-REMOVED: admin 扩展面板挂钩 bootstrapAdminExtensions / injectAdminExtraPanels / attachAdminUserRowEnhancements / openAdminEditUserModal / openAdminGrantItemsModal / 5 个 renderAdmin*Panel / openClassDetailModal（前端内嵌后台入口已删，迁至独立 /admin）=====

// ===== 商城（星辉商城）真渲染 =====
// v1.4.9 许斌：renderShop 由 placeholder 改为真渲染 5 套套装售卖列表。
// 后端契约（陆衡 + 韩明）：
//   GET  /api/star-shop/products             → { sets: [...] }
//   POST /api/star-shop/purchase             body { setId }     → { order: { id, status } }
//   POST /api/star-shop/redeem-paid-order    body { orderId }   → mint 套装 items 入库
// 闭环：purchase → stub-auto-pay → redeem-paid-order → /api/me → renderUser()
// 儿童保护逻辑（≤g6）保留不动。
const SHOP_CHILD_GRADES = ['kindergarten', 'g1', 'g2', 'g3', 'g4', 'g5', 'g6'];
function isChildUser(u) {
  return !!(u && SHOP_CHILD_GRADES.includes(u.gradeLevel));
}

async function renderShop() {
  const root = $('#shopView');
  if (!root) return;
  // 儿童（gradeLevel 在 kindergarten..g6 范围）不应看到商城
  if (isChildUser(state.user)) {
    root.innerHTML = `
      <div class="card">
        <h1>商城</h1>
        <div class="pp-empty-state">
          <div class="pp-empty-icon">🔒</div>
          <div class="pp-empty-title">儿童保护</div>
          <div class="pp-empty-text">未满 12 岁不显示商城。如需购买道具请告知监护人。</div>
        </div>
      </div>`;
    bindViewLinks(root);
    return;
  }

  // v1.8 NG（抽卡）：商城进去先显示两按钮入口（装备 / 抽卡），用 state.shopTab 切换子视图。
  const tab = state.shopTab || 'menu';
  if (tab === 'equipment') { await renderShopEquipment(root); return; }
  if (tab === 'gacha') { await renderGachaView(root); return; }
  // 默认 menu：两个大按钮
  root.innerHTML = `
    <header class="pp-hero">
      <h1>✨ 星辉商城</h1>
      <p>选择要前往的区域</p>
    </header>
    <section class="shop-menu">
      <button type="button" class="shop-menu-btn shop-menu-equipment" id="shopMenuEquipBtn">
        <span class="shop-menu-icon">🛡️</span>
        <span class="shop-menu-title">装备商城</span>
        <span class="shop-menu-desc">5 套装备从低到高 · 套装羁绊 · 功能道具</span>
      </button>
      <button type="button" class="shop-menu-btn shop-menu-gacha" id="shopMenuGachaBtn">
        <span class="shop-menu-icon">🎴</span>
        <span class="shop-menu-title">抽卡</span>
        <span class="shop-menu-desc">消耗金币召唤精灵 · 单抽 / 十连 · 越稀有越炫</span>
      </button>
    </section>
  `;
  const eb = root.querySelector('#shopMenuEquipBtn');
  const gb = root.querySelector('#shopMenuGachaBtn');
  if (eb) eb.onclick = () => { state.shopTab = 'equipment'; renderShop(); };
  if (gb) gb.onclick = () => { state.shopTab = 'gacha'; renderShop(); };
  bindViewLinks(root);
}

const EQUIPMENT_SHOP_DISPLAY_SLOTS = ['helmet', 'armor', 'greaves', 'boots', 'gloves', 'pauldrons', 'necklace', 'ring', 'mask'];
const EQUIPMENT_SHOP_SLOT_FALLBACK = {
  helmet:'头盔', armor:'铠甲', gloves:'武器', weapon:'武器',
  boots:'靴子', necklace:'吊坠', ring:'戒指',
  mask:'面具', pauldrons:'护肩', greaves:'护胫'
};
const EQUIPMENT_SHOP_ASSET_BASE = '/assets/star-shop/';
const EQUIPMENT_SHOP_PET_FALLBACK = '/assets/ui/no-pokemon-selected-image.png';
const EQUIPMENT_SHOP_SLOT_ART = {
  helmet: 'items/item-legendary-helmet.png',
  armor: 'items/item-legendary-armor.png',
  gloves: 'items/item-legendary-weapon.png',
  weapon: 'items/item-legendary-weapon.png',
  boots: 'items/item-legendary-boots.png',
  necklace: 'items/item-legendary-necklace.png',
  ring: 'items/item-legendary-ring.png',
  mask: 'items/item-legendary-helmet.png',
  pauldrons: 'items/item-legendary-armor.png',
  greaves: 'items/item-legendary-boots.png',
};
const EQUIPMENT_SHOP_SET_ART = {
  common: 'set-common-training.png',
  uncommon: 'set-rare-nature.png',
  rare: 'set-rare-void.png',
  epic: 'set-epic-blood.png',
  legendary: 'set-legendary-gold.png',
};
const EQUIPMENT_SHOP_ITEM_SLOT_ART = {
  helmet: 'helmet',
  armor: 'armor',
  gloves: 'weapon',
  weapon: 'weapon',
  boots: 'boots',
  necklace: 'necklace',
  ring: 'ring',
  mask: 'helmet',
  pauldrons: 'armor',
  greaves: 'boots',
};
const EQUIPMENT_SHOP_SET_ORDER = { legendary: 0, epic: 1, rare: 2, uncommon: 3, common: 4 };
const EQUIPMENT_SHOP_RARITY_ALIAS = {
  1: 'common', 2: 'common', 3: 'uncommon', 4: 'uncommon', 5: 'rare', 6: 'rare',
  7: 'epic', 8: 'epic', 9: 'legendary', 10: 'legendary', 11: 'legendary',
  white: 'common', green: 'uncommon', darkgreen: 'uncommon',
  blue: 'rare', darkblue: 'rare', purple: 'epic', darkpurple: 'epic',
  yellow: 'epic', darkyellow: 'epic', red: 'legendary', darkred: 'legendary',
};
const EQUIPMENT_SHOP_RARITY_COLORS = {
  common: '#9ca3af',
  uncommon: '#34d399',
  rare: '#38bdf8',
  epic: '#ef4444',
  legendary: '#f59e0b',
};

function equipmentShopDisplayItems(items = []) {
  const bySlot = new Map((Array.isArray(items) ? items : []).map(item => [item.slot, item]));
  const picked = EQUIPMENT_SHOP_DISPLAY_SLOTS.map(slot => bySlot.get(slot)).filter(Boolean);
  return picked.length ? picked : (Array.isArray(items) ? items.slice(0, EQUIPMENT_SHOP_DISPLAY_SLOTS.length) : []);
}

function equipmentShopSetKey(setOrRarity) {
  const raw = (typeof setOrRarity === 'string' || typeof setOrRarity === 'number')
    ? setOrRarity
    : setOrRarity?.rarity;
  const key = String(raw || 'common').toLowerCase();
  const mapped = EQUIPMENT_SHOP_RARITY_ALIAS[key] || key;
  return EQUIPMENT_SHOP_SET_ART[mapped] ? mapped : 'common';
}

function equipmentShopSlotLabel(slot) {
  return EQUIPMENT_SHOP_SLOT_FALLBACK[slot] ||
    ((typeof EQUIP_SLOT_LABELS !== 'undefined') ? EQUIP_SLOT_LABELS[slot] : '') ||
    slot;
}

function equipmentShopItemAsset(set, slot) {
  const rarity = equipmentShopSetKey(set);
  const artSlot = EQUIPMENT_SHOP_ITEM_SLOT_ART[slot] || 'helmet';
  return `${EQUIPMENT_SHOP_ASSET_BASE}items/item-${rarity}-${artSlot}.png`;
}

function equipmentShopRarityColor(setOrRarity) {
  return EQUIPMENT_SHOP_RARITY_COLORS[equipmentShopSetKey(setOrRarity)] || EQUIPMENT_SHOP_RARITY_COLORS.common;
}

function renderEquipmentArmorySlots() {
  const slots = EQUIPMENT_SHOP_DISPLAY_SLOTS;
  return slots.map((slot, i) => {
    const angle = -90 + (360 / slots.length) * i;
    const slotNo = i + 1;
    const iconSrc = equipmentShopSlotAsset(slot);
    const label = equipmentShopSlotLabel(slot);
    return `
      <span class="equipment-slot-chip equipment-slot-${escapeAttr(slot)}" style="--slot-angle:${angle}deg; --slot-angle-reverse:${-angle}deg">
        <span class="equipment-slot-frame" aria-hidden="true">
          <span class="equipment-slot-mark"><img class="equipment-slot-art" src="${escapeAttr(iconSrc)}" alt="" loading="lazy" decoding="async"></span>
        </span>
        <span class="equipment-slot-caption"><b>${escapeHtml(String(slotNo))}</b>${escapeHtml(label)}</span>
      </span>`;
  }).join('');
}

function equipmentShopActivePartner() {
  try {
    const partners = typeof ownedPokemon === 'function' ? ownedPokemon() : [];
    return partners.find(p => p && p.active) || partners[0] || null;
  } catch (_) {
    return null;
  }
}

function renderEquipmentPetCore() {
  const pet = equipmentShopActivePartner();
  const name = pet ? (pet.displayName || pet.nickname || pet.name || '伙伴') : '伙伴';
  const id = pet ? (pet.id || pet.pokemonId || pet.creatureId || 1) : 1;
  const imgSrc = pet
    ? (pet.sprites?.icon || `/assets/creatures/${id}.png`)
    : EQUIPMENT_SHOP_PET_FALLBACK;
  const petSprite = pet
    ? creatureSpritePlayerHtml(pet, { fallback: imgSrc, className: 'equipment-core-creature', alt: name })
    : `<img src="${escapeAttr(imgSrc)}" alt="${escapeAttr(name)}" loading="lazy" decoding="async" data-fallback-src="${escapeAttr(EQUIPMENT_SHOP_PET_FALLBACK)}">`;
  return `
    <div class="equipment-pet-core" aria-label="${escapeAttr(name)}装备展示核心">
      ${petSprite}
      <span class="equipment-pet-shadow"></span>
      </div>`;
}

async function initEquipmentShopFxScene() {
  try { if (equipmentShopFxCleanup) equipmentShopFxCleanup(); } catch {}
  equipmentShopFxCleanup = null;
  const canvas = document.getElementById('equipmentShopFxCanvas');
  const host = document.querySelector('.equipment-shop-page');
  if (!canvas || !host || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  let disposed = false;
  let frame = 0;
  let resizeObserver = null;
  try {
    let metrics = setupHiDpiCanvas(canvas, host, { maxDpr: 1.5 });
    if (!metrics.ctx || disposed || !document.body.contains(canvas)) return;
    const particles = Array.from({ length: 220 }, (_, i) => {
      const sideBias = Math.random();
      return {
        x: sideBias < 0.38 ? Math.random() * 0.22 : sideBias > 0.62 ? 0.78 + Math.random() * 0.22 : 0.25 + Math.random() * 0.5,
        y: Math.random(),
        size: 1.1 + Math.random() * 2.8,
        speed: 0.018 + Math.random() * 0.035,
        drift: (Math.random() - 0.5) * 26,
        hue: i % 5,
      };
    });
    const embers = Array.from({ length: 72 }, (_, i) => ({
      x: 0.12 + Math.random() * 0.76,
      y: 0.72 + Math.random() * 0.18,
      size: 1 + Math.random() * 1.8,
      speed: 0.012 + Math.random() * 0.026,
      hue: i % 3,
    }));

    const resize = () => {
      metrics = setupHiDpiCanvas(canvas, host, { maxDpr: 1.5 });
    };
    resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    if (resizeObserver) resizeObserver.observe(host);

    const animate = (time) => {
      if (disposed) return;
      const t = time * 0.001;
      const { ctx, width, height } = metrics;
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = 'lighter';
      const glow = ctx.createRadialGradient(width * 0.5, height * 0.42, 10, width * 0.5, height * 0.42, Math.max(width, height) * 0.42);
      glow.addColorStop(0, 'rgba(255,203,98,.14)');
      glow.addColorStop(0.55, 'rgba(55,227,255,.05)');
      glow.addColorStop(1, 'rgba(255,203,98,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);
      for (const p of particles) {
        const y = ((p.y - t * p.speed) % 1 + 1) % 1;
        const x = p.x * width + Math.sin(t * 0.8 + p.y * 10) * p.drift;
        const alpha = 0.18 + 0.34 * (1 - y);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = ['#ffc95d', '#ffedb0', '#37e3ff', '#ff8bd2', '#8dff77'][p.hue];
        ctx.beginPath();
        ctx.arc(x, y * height, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const e of embers) {
        const y = ((e.y - t * e.speed) % 1 + 1) % 1;
        const x = e.x * width + Math.sin(t * 1.6 + e.x * 7) * 18;
        ctx.globalAlpha = 0.24 + Math.sin(t * 1.6 + e.x * 6) * 0.12;
        ctx.fillStyle = ['#37e3ff', '#ffe79a', '#8dff77'][e.hue];
        ctx.fillRect(x, y * height, e.size * 3, e.size);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    equipmentShopFxCleanup = () => {
      disposed = true;
      if (frame) cancelAnimationFrame(frame);
      if (resizeObserver) resizeObserver.disconnect();
      try { canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height); } catch {}
    };
  } catch (err) {
    host.classList.add('equipment-fx-fallback');
    try { console.warn('[equipment-shop] fx scene failed:', err); } catch {}
  }
}

function renderEquipmentShopHud() {
  const coins = Number(state.user?.coins || 0);
  const pet = equipmentShopActivePartner();
  const petName = pet ? (pet.displayName || pet.nickname || pet.name || '伙伴') : '伙伴';
  const petLevel = Number(pet?.level || 1);
  const petExp = Number(pet?.exp || 0);
  const petNeed = typeof expNeed === 'function' ? expNeed(petLevel) : (100 + petLevel * 20);
  const petPct = Math.max(6, Math.min(100, Math.round((petExp / Math.max(1, petNeed)) * 100)));
  const petId = pet ? (pet.id || pet.pokemonId || pet.creatureId || 1) : 1;
  const petImg = pet
    ? (pet.sprites?.icon || `/assets/creatures/${petId}.png`)
    : EQUIPMENT_SHOP_PET_FALLBACK;
  return `
    <header class="equipment-game-hud" aria-label="星辉装备库导航">
      <button type="button" class="shop-back-btn equipment-hud-back" id="shopBackFromEquip">返回</button>
      <div class="equipment-hud-brand">
        <div class="equipment-hud-emblem" aria-hidden="true"><img src="${escapeAttr(EQUIPMENT_SHOP_ASSET_BASE + 'star-compass-emblem-v2.png')}" alt="" loading="lazy" decoding="async"></div>
        <div><h1>星辉装备库</h1></div>
      </div>
      <nav class="equipment-hud-tabs" aria-label="装备商城分页">
        <button type="button" class="is-active">装备商城</button>
      </nav>
      <div class="equipment-hud-wallet" aria-label="资产余额">
        <span><i class="coin-icon" aria-hidden="true">🪙</i><b>${escapeHtml(coins.toLocaleString('zh-CN'))}</b></span>
      </div>
      <div class="equipment-hud-profile">
        <img src="${escapeAttr(petImg)}" alt="${escapeAttr(petName)}" loading="lazy" decoding="async" data-fallback-src="${escapeAttr(EQUIPMENT_SHOP_PET_FALLBACK)}">
        <div><b>等级 ${escapeHtml(String(petLevel))}</b><span><i style="width:${petPct}%"></i></span><small>${escapeHtml(String(petPct))}%</small></div>
      </div>
    </header>`;
}

async function initEquipmentArmoryScene() {
  try { if (equipmentShopArmoryCleanup) equipmentShopArmoryCleanup(); } catch {}
  equipmentShopArmoryCleanup = null;
  const canvas = document.getElementById('equipmentArmoryCanvas');
  const host = document.querySelector('.equipment-armory-showcase');
  if (!canvas || !host) return;
  let disposed = false;
  let frame = 0;
  let resizeObserver = null;
  try {
    let metrics = setupHiDpiCanvas(canvas, host, { maxDpr: 1.6 });
    if (!metrics.ctx || disposed || !document.body.contains(canvas)) return;
    const particles = Array.from({ length: 130 }, () => ({
      angle: Math.random() * Math.PI * 2,
      radius: 0.28 + Math.random() * 0.62,
      speed: 0.12 + Math.random() * 0.32,
      size: 1 + Math.random() * 2.2,
    }));

    const resize = () => {
      metrics = setupHiDpiCanvas(canvas, host, { maxDpr: 1.6 });
    };
    resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    if (resizeObserver) resizeObserver.observe(host);

    const animate = (time) => {
      if (disposed) return;
      const t = time * 0.001;
      const { ctx, width, height } = metrics;
      if (!ctx) return;
      const cx = width / 2;
      const cy = height / 2 + Math.sin(t * 0.7) * 5;
      const base = Math.min(width, height) * 0.34;
      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = 'lighter';

      const coreGlow = ctx.createRadialGradient(cx, cy, 6, cx, cy, base * 1.1);
      coreGlow.addColorStop(0, 'rgba(255,229,160,.26)');
      coreGlow.addColorStop(0.42, 'rgba(255,201,93,.10)');
      coreGlow.addColorStop(1, 'rgba(255,201,93,0)');
      ctx.fillStyle = coreGlow;
      ctx.fillRect(0, 0, width, height);

      for (let i = 0; i < 3; i++) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate((i % 2 ? -1 : 1) * t * (0.18 + i * 0.08) + i * 0.7);
        ctx.scale(1, 0.52 + i * 0.06);
        ctx.strokeStyle = i === 1 ? 'rgba(55,227,255,.32)' : 'rgba(255,201,93,.42)';
        ctx.lineWidth = 1.2 + i * 0.45;
        ctx.beginPath();
        ctx.ellipse(0, 0, base * (0.72 + i * 0.2), base * (0.72 + i * 0.2), 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (let i = 0; i < 6; i++) {
        const a = t * 0.34 + i * Math.PI / 3;
        const x = cx + Math.cos(a) * base * 0.96;
        const y = cy + Math.sin(a) * base * 0.52;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(a + t);
        ctx.globalAlpha = 0.38;
        ctx.strokeStyle = '#ffe5a0';
        ctx.lineWidth = 1;
        drawCanvasStar(ctx, 0, 0, 9, 4, 0);
        ctx.stroke();
        ctx.restore();
      }

      ctx.fillStyle = '#ffe79a';
      for (const p of particles) {
        const a = p.angle + t * p.speed;
        const r = base * p.radius;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r * 0.58;
        ctx.globalAlpha = 0.2 + Math.sin(t * 1.8 + p.angle) * 0.16;
        ctx.beginPath();
        ctx.arc(x, y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    equipmentShopArmoryCleanup = () => {
      disposed = true;
      if (frame) cancelAnimationFrame(frame);
      if (resizeObserver) resizeObserver.disconnect();
      try { canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height); } catch {}
    };
  } catch (err) {
    host.classList.add('equipment-canvas-fallback', 'equipment-armory-fallback');
    try { console.warn('[equipment-shop] canvas scene failed:', err); } catch {}
  }
}

// v1.8 NG（抽卡）：装备商城子视图——5 套套装 grid + 改名卡/金币功能道具，
// 顶部加「← 返回商城」回到两按钮菜单。
async function renderShopEquipment(root) {
  root = root || $('#shopView');
  if (!root) return;
  root.innerHTML = `
    <div class="equipment-shop-page">
    <canvas id="equipmentShopFxCanvas" class="equipment-shop-fx-canvas" aria-hidden="true"></canvas>
    ${renderEquipmentShopHud()}
    <section class="equipment-shop-shell equipment-showcase-xinghai equipment-rpg-screen" aria-label="装备商城">
      <aside class="equipment-armory-panel">
        <div class="equipment-panel-head">
          <div>
            <span class="equipment-kicker">LOADOUT</span>
            <h2>装备部位 <small><b>${EQUIPMENT_SHOP_DISPLAY_SLOTS.length}</b>部件</small></h2>
          </div>
        </div>
        <div class="equipment-armory-showcase" aria-label="装备部位预览">
          <canvas id="equipmentArmoryCanvas" class="equipment-armory-canvas" aria-hidden="true"></canvas>
          <div class="equipment-holo-grid" aria-hidden="true"></div>
          <div class="equipment-armory-bg" aria-hidden="true"></div>
          <div class="equipment-energy-ring" aria-hidden="true"></div>
          ${renderEquipmentPetCore()}
          <div class="equipment-platform" aria-hidden="true"></div>
          <div class="equipment-slot-cloud">
            ${renderEquipmentArmorySlots()}
          </div>
        </div>
        <div class="equipment-total-panel">
          <div class="equipment-total-title"><span>装备总加成</span><button type="button">详情</button></div>
          <div class="equipment-total-grid">
            <span>⚔ 攻击 <b>+1,256</b></span>
            <span>🛡 防御 <b>+982</b></span>
            <span>❤ 生命 <b>+4,350</b></span>
            <span>✦ 暴击 <b>+12.5%</b></span>
            <span>🍃 闪避 <b>+8.7%</b></span>
            <span>➤ 速度 <b>+15</b></span>
          </div>
        </div>
      </aside>
      <main class="equipment-market-panel">
        <div class="equipment-section-head">
          <div>
            <span class="equipment-kicker">SET MARKET</span>
            <h2>套装</h2>
          </div>
          <p>购买后发放完整 ${EQUIPMENT_SHOP_DISPLAY_SLOTS.length} 件核心套装。</p>
        </div>
        <div class="equipment-market-toolbar" aria-label="套装筛选">
          <button type="button" class="is-active">全部</button>
          <button type="button">稀有度⌄</button>
          <button type="button">职业⌄</button>
          <label><input type="checkbox"> 仅显示未拥有</label>
        </div>
        <div id="starShopGrid" class="star-shop-grid equipment-set-grid">
          <div class="view-loading equipment-loading">加载中…</div>
        </div>
        <div class="equipment-market-note">ⓘ 收集齐 ${EQUIPMENT_SHOP_DISPLAY_SLOTS.length} 件套装可激活完整套装效果</div>
      </main>
      <section class="equipment-tool-panel">
        <div class="equipment-section-head">
          <div>
            <span class="equipment-kicker">SUPPLY</span>
            <h2>金币充值</h2>
          </div>
          <p>充值货币为金币，可用于购买装备和改名卡。</p>
        </div>
        <div class="equipment-utility-grid">
          <div id="renameCardCard" class="equipment-utility-slot"></div>
          <div id="coinTopupCard" class="equipment-utility-slot"></div>
        </div>
      </section>
    </section>
    </div>
  `;
  const back = root.querySelector('#shopBackFromEquip');
  if (back) back.onclick = () => { state.shopTab = 'menu'; renderShop(); };
  await loadStarShopProducts();
  renderRenameCardEntry();
  renderCoinTopupEntry();
  initEquipmentShopFxScene();
  initEquipmentArmoryScene();
  bindViewLinks(root);
}

// ============================================================
// v1.8 NG（抽卡前端）：独立抽卡界面 + 炫酷翻牌动画 + 按稀有度特效/音效分级
// 后端契约：GET /api/gacha/info → {coins,singleCost,tenCost,rarityWeight,...}
//           POST /api/gacha/pull {count:1|10} → {ok,coins,results:[{pokemon,rarity}]}（402 金币不足）
// 素材：精灵图复用 /assets/creatures/{id}.png，onerror 兜底 spirit-logo.svg。
//       葫芦/专属抽卡特效素材 NG 后补时可换皮（CSS class 已留好钩子）。
// ============================================================
const GACHA_RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
const GACHA_RARITY_META = Object.freeze({
  common: {
    label: '普通',
    kind: 'correct',
    volume: 0.35,
    stageClass: 'gacha-stage-rarity-common',
    screenClass: 'gacha-screen-common',
    headline: '星辉回响',
  },
  uncommon: {
    label: '精良',
    kind: 'correct',
    volume: 0.5,
    stageClass: 'gacha-stage-rarity-uncommon',
    screenClass: 'gacha-screen-uncommon',
    headline: '翠星跃迁',
  },
  rare: {
    label: '稀有',
    kind: 'correct',
    volume: 0.7,
    stageClass: 'gacha-stage-rarity-rare',
    screenClass: 'gacha-screen-rare',
    headline: '蓝曜裂隙',
  },
  epic: {
    label: '史诗',
    kind: 'combo',
    volume: 0.88,
    stageClass: 'gacha-stage-rarity-epic',
    screenClass: 'gacha-screen-epic',
    headline: '紫焰星爆',
  },
  legendary: {
    label: '传说',
    kind: 'combo',
    volume: 1,
    stageClass: 'gacha-stage-rarity-legendary',
    screenClass: 'gacha-screen-legendary',
    headline: '金辉降临',
  },
});
function gachaRarityMeta(rarity) {
  return GACHA_RARITY_META[String(rarity || 'common').toLowerCase()] || GACHA_RARITY_META.common;
}
function playGachaSfx(rarity) {
  const m = gachaRarityMeta(rarity);
  try {
    if (typeof PP_SFX !== 'undefined' && PP_SFX[m.kind]) {
      if (typeof _ppSfxUnlocked !== 'undefined' && !_ppSfxUnlocked) { try { _ppUnlockSfx(); } catch (_) {} }
      const a = new Audio(PP_SFX[m.kind]);
      a.volume = m.volume;
      const p = a.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  } catch (_) { /* 音效永不阻断抽卡 */ }
}
function highestRarity(results) {
  let best = 0;
  for (const r of (results || [])) {
    const i = GACHA_RARITY_ORDER.indexOf(String(r.rarity || (r.pokemon && r.pokemon.rarity) || 'common').toLowerCase());
    if (i > best) best = i;
  }
  return GACHA_RARITY_ORDER[best] || 'common';
}
function clearGachaEffectClasses(el) {
  if (!el) return;
  el.classList.remove('gacha-stage-charging');
  for (const rarity of GACHA_RARITY_ORDER) {
    const meta = gachaRarityMeta(rarity);
    el.classList.remove(meta.stageClass);
    el.classList.remove(meta.screenClass);
  }
}
function gachaDelay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
function renderGachaOdds(info) {
  const weights = info?.rarityWeight || {};
  const total = GACHA_RARITY_ORDER.reduce((sum, r) => sum + Number(weights[r] || 0), 0) || 1;
  return GACHA_RARITY_ORDER.map(r => {
    const weight = Number(weights[r] || 0);
    const pct = Math.round((weight / total) * 1000) / 10;
    const meta = gachaRarityMeta(r);
    return `<span class="gacha-odds-pill rarity-${escapeAttr(r)}"><b>${escapeHtml(meta.label)}</b>${escapeHtml(String(pct))}%</span>`;
  }).join('');
}

function renderGachaPosterSprites() {
  const ids = [1, 4, 7, 25, 39, 52, 120];
  return ids.map((id, i) => `
    <span class="gacha-feature-sprite sprite-${i + 1}" style="--sprite-delay:${i}">
      <img src="/assets/creatures/${encodeURIComponent(id)}.png" alt="" loading="eager" decoding="async" fetchpriority="low" data-fallback-src="/assets/ui/spirit-logo.svg">
    </span>`).join('');
}

function renderGachaSilhouetteWall(poolCount = 24) {
  const count = Math.max(12, Math.min(24, Number(poolCount) || 18));
  return Array.from({ length: count }, (_, i) => {
    const id = i + 1;
    return `
      <span class="gacha-silhouette-slot" style="--slot-delay:${i}" title="Base form #${id}">
        <img src="/assets/creatures/${encodeURIComponent(id)}.png" alt="" loading="eager" decoding="async" fetchpriority="low" data-fallback-src="/assets/ui/spirit-logo.svg">
      </span>`;
  }).join('');
}

async function renderGachaView(root) {
  root = root || $('#shopView');
  if (!root) return;
  root.innerHTML = `
    <header class="pp-hero gacha-hero gacha-hero-xinghai">
      <button type="button" class="shop-back-btn" id="shopBackFromGacha">← 返回商城</button>
      <span class="gacha-hero-kicker">STARLIGHT WISH</span>
      <h1>星辉召唤台</h1>
      <p>用金币召唤基础形态伙伴。生肖灵兽不会进入野外捕捉池，只能通过合成或星辉召唤获得。</p>
    </header>
    <section class="gacha-shell-xinghai">
      <aside class="gacha-pool-poster" aria-label="星辉召唤卡池">
        <div class="gacha-poster-art" aria-hidden="true">
          <div class="gacha-poster-skyline"></div>
          <div class="gacha-feature-ring"></div>
          <div class="gacha-feature-sprites">${renderGachaPosterSprites()}</div>
        </div>
        <div class="gacha-poster-copy">
          <span class="gacha-poster-label">STAR POOL</span>
          <h2>候选池</h2>
          <p>稀有度越高概率越低；抽到的伙伴会直接进入精灵仓库。</p>
          <div class="gacha-poster-stats">
            <span><b id="gachaPoolCount">--</b><small>基础形态池</small></span>
            <span><b>5</b><small>稀有度</small></span>
            <span><b>10</b><small>连续翻牌</small></span>
          </div>
        </div>
        <div class="gacha-silhouette-wall" id="gachaSilhouetteWall" aria-label="未进化精灵剪影墙">
          ${renderGachaSilhouetteWall(24)}
        </div>
      </aside>
      <div class="gacha-terminal-panel">
        <div class="gacha-terminal-head">
          <div>
            <span class="gacha-terminal-eyebrow">SUMMON TERMINAL</span>
            <h2>召唤台</h2>
          </div>
          <div class="gacha-coins"><span class="gacha-coin-icon">金币</span><b id="gachaCoinNum">--</b></div>
        </div>
        <div class="gacha-cost-hint" id="gachaCostHint">召唤一次 <b>1</b> · 十连 <b>9</b></div>
        <div class="gacha-stage" id="gachaStage">
          <div class="gacha-stage-bg" aria-hidden="true"></div>
          <div class="gacha-cinematic-layer" aria-hidden="true">
            <span class="gacha-scan-line line-a"></span>
            <span class="gacha-scan-line line-b"></span>
            <span class="gacha-comet s1"></span>
            <span class="gacha-comet s2"></span>
            <span class="gacha-comet s3"></span>
          </div>
          <div class="gacha-stage-idle" id="gachaStageIdle">
            <div class="gacha-idle-mark">READY</div>
            <h2>选择召唤次数</h2>
            <p>翻牌会按稀有度播放不同光效和音效。</p>
          </div>
          <div class="gacha-result-banner" id="gachaResultBanner" hidden></div>
          <div class="gacha-cards gacha-result-deck" id="gachaCards" hidden></div>
        </div>
        <div class="gacha-actions">
          <button type="button" class="btn gacha-btn gacha-btn-single" id="gachaSingleBtn" disabled><span>召唤一次</span><small>单次翻牌</small></button>
          <button type="button" class="btn gacha-btn gacha-btn-ten" id="gachaTenBtn" disabled><em>十连九折</em><span>十连召唤</span><small>连续翻牌</small></button>
        </div>
        <div class="gacha-odds-row" id="gachaOddsRow" aria-label="稀有度概率"></div>
        <p class="gacha-foot-note">如果你还没有伙伴，本批第一只会自动设为出战。</p>
      </div>
    </section>
  `;
  const back = root.querySelector('#shopBackFromGacha');
  if (back) back.onclick = () => { state.shopTab = 'menu'; renderShop(); };
  bindViewLinks(root);
  await loadGachaInfo();
}

async function loadGachaInfo() {
  const numEl = document.getElementById('gachaCoinNum');
  try {
    const info = await api('/api/gacha/info', { __silent: true });
    state.gachaInfo = info || {};
    const coins = Number(info && info.coins) || 0;
    if (numEl) numEl.textContent = String(coins);
    const singleCost = Number(info?.singleCost) || 1;
    const tenCost = Number(info?.tenCost) || 9;
    const costHint = document.getElementById('gachaCostHint');
    if (costHint) costHint.innerHTML = `召唤一次 <b>${escapeHtml(String(singleCost))}</b> · 十连 <b>${escapeHtml(String(tenCost))}</b>`;
    const poolCount = document.getElementById('gachaPoolCount');
    const poolTotal = Number(info?.pool) || 0;
    if (poolCount) poolCount.textContent = String(poolTotal);
    const wall = document.getElementById('gachaSilhouetteWall');
    if (wall) wall.innerHTML = renderGachaSilhouetteWall(poolTotal);
    const odds = document.getElementById('gachaOddsRow');
    if (odds) odds.innerHTML = renderGachaOdds(info);
    updateGachaButtons(coins);
  } catch (err) {
    if (numEl) numEl.textContent = '—';
    try { window.ppToast(`抽卡信息加载失败：${err.message || '请稍后重试'}`, 'error'); } catch {}
  }
}

function updateGachaButtons(coins) {
  const single = document.getElementById('gachaSingleBtn');
  const ten = document.getElementById('gachaTenBtn');
  const singleCost = Number((state.gachaInfo && state.gachaInfo.singleCost)) || 1;
  const tenCost = Number((state.gachaInfo && state.gachaInfo.tenCost)) || 9;
  const busy = !!state.gachaBusy;
  if (single) {
    const ok = !busy && coins >= singleCost;
    single.disabled = !ok;
    single.title = coins < singleCost ? '金币不足' : '';
    single.innerHTML = `<span>召唤一次</span><small>${escapeHtml(String(singleCost))} 金币 · 单次翻牌</small>`;
    single.onclick = ok ? () => doGachaPull(1) : null;
  }
  if (ten) {
    const ok = !busy && coins >= tenCost;
    ten.disabled = !ok;
    ten.title = coins < tenCost ? '金币不足' : '';
    ten.innerHTML = `<em>十连九折</em><span>十连召唤</span><small>${escapeHtml(String(tenCost))} 金币 · 连续翻牌</small>`;
    ten.onclick = ok ? () => doGachaPull(10) : null;
  }
}

async function doGachaPull(count) {
  if (state.gachaBusy) return;
  state.gachaBusy = true;
  updateGachaButtons(Number((state.gachaInfo && state.gachaInfo.coins)) || 0);
  const stage = document.getElementById('gachaStage');
  const idle = document.getElementById('gachaStageIdle');
  const cardsBox = document.getElementById('gachaCards');
  const banner = document.getElementById('gachaResultBanner');
  if (stage) {
    clearGachaEffectClasses(stage);
    stage.classList.add('gacha-stage-charging');
  }
  if (cardsBox) {
    cardsBox.hidden = true;
    cardsBox.innerHTML = '';
    cardsBox.className = 'gacha-cards gacha-result-deck';
  }
  if (banner) banner.hidden = true;
  if (idle) {
    idle.hidden = false;
    idle.innerHTML = `<div class="gacha-idle-mark">CHARGING</div><h2>星辉聚能中</h2><p>召唤终端正在锁定未进化基础形态精灵。</p>`;
  }
  try {
    const [r] = await Promise.all([
      api('/api/gacha/pull', { method: 'POST', body: JSON.stringify({ count }), __silent: true }),
      gachaDelay(count === 10 ? 950 : 720),
    ]);
    const results = (r && r.results) || [];
    if (state.gachaInfo) state.gachaInfo.coins = Number(r && r.coins);
    // v1.8 NG（抽卡精灵实时同步仓库）：后端返回最新 user，更新 state.user 让仓库/精灵列表立即出现新精灵，不用强刷。
    if (r && r.user) { state.user = r.user; try { renderUser(); } catch {} }
    const numEl = document.getElementById('gachaCoinNum');
    if (numEl && r && typeof r.coins !== 'undefined') numEl.textContent = String(Number(r.coins) || 0);
    await playGachaReveal(results, idle, cardsBox);
    try { window.ppToast(`召唤成功！${results.length} 只精灵已加入仓库`, 'success'); } catch {}
  } catch (err) {
    if (idle) {
      idle.hidden = false;
      idle.innerHTML = `<div class="gacha-idle-mark">READY</div><h2>选择召唤次数</h2><p>卡池仅包含未进化宠物。翻牌时会按稀有度播放不同光效和音效。</p>`;
    }
    if (banner) banner.hidden = true;
    if (cardsBox) cardsBox.hidden = true;
    if (err && err.status === 402) {
      try { window.ppToast(err.message || '金币不足', 'warn'); } catch {}
    } else {
      try { window.ppToast(`抽卡失败：${err.message || '请稍后重试'}`, 'error'); } catch {}
    }
  } finally {
    if (stage) stage.classList.remove('gacha-stage-charging');
    state.gachaBusy = false;
    updateGachaButtons(Number((state.gachaInfo && state.gachaInfo.coins)) || 0);
  }
}

// 炫酷翻牌动画：先全部背面 → 逐张 stagger 翻开 → 高稀有度卡触发对应特效 keyframes。
// 单抽 1 张居中翻；十连 grid（桌面 5×2 / 移动 2×5）依次翻。最高稀有度播一次高潮音效。
function playGachaReveal(results, idle, cardsBox) {
  return new Promise((resolve) => {
    if (!cardsBox) { resolve(); return; }
    const stage = document.getElementById('gachaStage');
    const banner = document.getElementById('gachaResultBanner');
    const top = highestRarity(results);
    const topMeta = gachaRarityMeta(top);
    if (stage) {
      clearGachaEffectClasses(stage);
      stage.classList.add(topMeta.stageClass);
    }
    if (banner) {
      banner.hidden = false;
      banner.className = `gacha-result-banner rarity-${escapeAttr(top)}`;
      banner.innerHTML = `<span>${escapeHtml(topMeta.headline)}</span><b>${escapeHtml(topMeta.label)}</b>`;
    }
    if (idle) idle.hidden = true;
    cardsBox.hidden = false;
    const isTen = results.length > 1;
    cardsBox.className = 'gacha-cards gacha-result-deck' + (isTen ? ' gacha-cards-ten' : ' gacha-cards-single');
    cardsBox.innerHTML = results.map((res, i) => {
      const p = res.pokemon || {};
      const rarity = String(res.rarity || p.rarity || 'common').toLowerCase();
      const id = p.id != null ? p.id : (p.pokemonId != null ? p.pokemonId : '');
      const name = p.displayName || p.name || '精灵';
      const sprite = (p.sprites && p.sprites.icon) || `/assets/creatures/${encodeURIComponent(id)}.png`;
      const spriteHtml = creatureSpritePlayerHtml(p, {
        id,
        fallback: sprite,
        alt: name,
        className: 'gacha-creature-animation',
      });
      return `
        <div class="gacha-card gacha-card-cutscene rarity-${escapeAttr(rarity)}" data-rarity="${escapeAttr(rarity)}" data-idx="${i}">
          <div class="gacha-card-inner">
            <div class="gacha-card-back" aria-hidden="true">
              <span class="gacha-card-back-rune"></span>
              <span class="gacha-card-back-mark">STAR</span>
            </div>
            <div class="gacha-card-front">
              <div class="gacha-card-glow" aria-hidden="true"></div>
              <div class="gacha-card-shards" aria-hidden="true"><span></span><span></span><span></span></div>
              <div class="gacha-card-sprite">${spriteHtml}</div>
              <div class="gacha-card-name">${escapeHtml(name)}</div>
              <span class="rarity-badge rarity-${escapeAttr(rarity)} gacha-card-rarity">${escapeHtml(creatureRarityLabel(rarity))}</span>
            </div>
          </div>
        </div>`;
    }).join('');

    const cards = Array.from(cardsBox.querySelectorAll('.gacha-card'));
    cardsBox.classList.add(topMeta.screenClass);
    const stagger = isTen ? 220 : 0;
    let done = 0;
    cards.forEach((card, i) => {
      setTimeout(() => {
        card.classList.add('flipped');
        const rarity = card.dataset.rarity || 'common';
        // 逐张翻开时按该张稀有度出声（音量分级）
        playGachaSfx(rarity);
        done++;
        if (done === cards.length) {
          // 最后一张翻完，按全场最高稀有度再补一记高潮音效
          setTimeout(() => { playGachaSfx(top); resolve(); }, 650);
        }
      }, i * stagger);
    });
    if (!cards.length) resolve();
  });
}

// v1.7.x NG（改名卡）：星辉商城功能道具区块 — 改名卡 ¥10。
// 购买链路复用套装那套：buy-rename-card 创单 → openPaymentMethodModal(kind='rename-card')
// → paid 后各支付分支自动 mint 1 张到 user.bag。
function renderRenameCardEntry() {
  const box = document.getElementById('renameCardCard');
  if (!box) return;
  const qty = getRenameCardQty(state.user);
  box.innerHTML = `
    <div class="star-shop-set-card equipment-tool-card equipment-rename-card" data-set-id="rename-card" style="--set-color:#14b8a6; --set-gradient:linear-gradient(135deg,#14b8a6,#f59e0b)">
      <div class="equipment-tool-art" aria-hidden="true">
        <img class="equipment-rename-img" src="${escapeAttr(EQUIPMENT_SHOP_ASSET_BASE + 'rename-book.png')}" alt="" loading="lazy" decoding="async">
      </div>
      <div class="equipment-tool-copy">
        <div class="set-card-header">
          <h3 class="set-card-title">改名卡</h3>
          <span class="set-card-rarity-badge">道具</span>
        </div>
        <p class="set-card-desc">使用后可修改用户名。当前背包剩 <b>${qty}</b> 张。</p>
        <div class="set-card-footer">
          <div class="set-card-price"><span class="price-symbol">¥</span><span class="price-num">10</span></div>
          <button class="btn btn-primary" id="buyRenameCardBtn">购买</button>
        </div>
      </div>
    </div>`;
  const btn = box.querySelector('#buyRenameCardBtn');
  if (btn) {
    btn.onclick = async () => {
      if (!confirm('确认购买「改名卡」1 张，价格 ¥10？')) return;
      btn.disabled = true;
      const oldLabel = btn.textContent;
      btn.textContent = '处理中…';
      try {
        const r = await api('/api/star-shop/buy-rename-card', {
          method: 'POST',
          body: JSON.stringify({
            ...(isCapacitorIosRuntime() ? { paymentProvider: 'apple-iap' } : {}),
          }),
          __silent: true,
        });
        const orderId = r?.order?.id || '';
        if (!orderId) throw new Error('订单创建失败');
        // kind:'rename-card' 让支付分支 paid 后自动触发 redeem-rename-card mint 1 张
        try {
          await openPaymentMethodModal(orderId, {
            amount: 10,
            description: '改名卡 ×1',
            kind: 'rename-card',
          });
        } catch (e) {
          try { window.ppToast('支付窗口打开失败，订单已保留', 'warning'); } catch {}
        }
      } catch (err) {
        try { window.ppToast(`购买失败：${err.message || '请稍后重试'}`, 'error'); } catch {}
      } finally {
        btn.disabled = false;
        btn.textContent = oldLabel;
        try { renderRenameCardEntry(); } catch {}
      }
    };
  }
}

// ============================================================
// v1.8 NG（金币售卖）：星辉商城金币充值区块。1 元 = 1 金币（1:1）。
// 数量快捷 1/10/30/50/100 + 「其他」自定义 Number 输入（仅正整数）。
// 购买：POST /api/star-shop/buy-coins {qty} → openPaymentMethodModal(kind='coin-topup')
// paid 后后端 hook 把 qty 加到 user.coins 标量（余额真相）。
// ============================================================
const COIN_TOPUP_PRESETS = [6, 30, 68, 128, 288];
const COIN_TOPUP_ASSETS = {
  6: 'coins-small-pile.png',
  30: 'coins-sack.png',
  68: 'coins-small-chest.png',
  128: 'coins-large-chest.png',
  288: 'coins-mountain.png',
};
let _coinTopupQty = 288; // 默认选中参考图里的最大金币包
let _coinTopupCustom = false; // 保留旧状态变量，当前 UI 不展示自定义入口

function renderCoinTopupEntry() {
  const box = document.getElementById('coinTopupCard');
  if (!box) return;
  const coins = Number((state.user && state.user.coins) || 0);
  const qty = Math.max(1, Math.floor(Number(_coinTopupQty) || 1));
  const presetBtns = COIN_TOPUP_PRESETS.map(n => {
    const active = (!_coinTopupCustom && n === qty) ? ' is-active' : '';
    const asset = EQUIPMENT_SHOP_ASSET_BASE + (COIN_TOPUP_ASSETS[n] || COIN_TOPUP_ASSETS[6]);
    const best = n === 288 ? '<em>最划算</em>' : '';
    return `<button type="button" class="coin-qty-btn coin-pack${active}" data-qty="${n}">
      ${best}
      <img class="coin-pack-img" src="${escapeAttr(asset)}" alt="" loading="lazy" decoding="async">
      <b>${escapeHtml(n.toLocaleString('zh-CN'))}</b>
      <small>¥${escapeHtml(String(n))}</small>
      <span class="coin-pack-bonus">首充双倍 +${escapeHtml(n.toLocaleString('zh-CN'))}</span>
    </button>`;
  }).join('');
  box.innerHTML = `
    <div class="coin-topup-card equipment-tool-card equipment-coin-card">
      <div class="coin-topup-head">
        <div class="coin-topup-hero" aria-hidden="true"><img src="${escapeAttr(EQUIPMENT_SHOP_ASSET_BASE + 'coins-hero-chest.png')}" alt="" loading="lazy" decoding="async"></div>
        <div class="coin-topup-title">金币充值</div>
        <div class="coin-topup-balance">当前余额 <span class="coin-icon">🪙</span><b id="coinTopupBalance">${coins}</b></div>
      </div>
      <div class="coin-qty-row equipment-coin-packages">
        ${presetBtns}
      </div>
      <button type="button" class="btn btn-primary coin-buy-btn" id="coinBuyBtn">购买 ${qty} 个金币（¥${qty}）</button>
      <div class="coin-topup-footnote">充值货币为金币，可用于购买装备、改名卡等道具</div>
    </div>`;

  const buyBtn = box.querySelector('#coinBuyBtn');

  function syncBuyLabel() {
    const q = Math.max(1, Math.floor(Number(_coinTopupQty) || 1));
    if (buyBtn) buyBtn.textContent = `购买 ${q} 个金币（¥${q}）`;
  }

  // 快捷数量按钮
  box.querySelectorAll('.coin-qty-btn[data-qty]').forEach(b => {
    b.onclick = () => {
      _coinTopupCustom = false;
      _coinTopupQty = Number(b.dataset.qty) || 1;
      box.querySelectorAll('.coin-qty-btn').forEach(x => x.classList.remove('is-active'));
      b.classList.add('is-active');
      syncBuyLabel();
    };
  });

  if (buyBtn) {
    buyBtn.onclick = async () => {
      const q = Math.max(1, Math.floor(Number(_coinTopupQty) || 1));
      if (q < 1 || q > 100000) { try { window.ppToast('数量需为 1~100000 的正整数', 'warning'); } catch {} return; }
      if (!confirm(`确认充值 ${q} 个金币，需支付 ¥${q}？`)) return;
      buyBtn.disabled = true;
      const oldLabel = buyBtn.textContent;
      buyBtn.textContent = '处理中…';
      try {
        const r = await api('/api/star-shop/buy-coins', {
          method: 'POST',
          body: JSON.stringify({
            qty: q,
            ...(isCapacitorIosRuntime() ? { paymentProvider: 'apple-iap' } : {}),
          }),
          __silent: true,
        });
        const orderId = r?.order?.id || '';
        if (!orderId) throw new Error('订单创建失败');
        // kind:'coin-topup' 让支付分支 paid 后自动触发 redeem-coins，把 q 金币加到 user.coins
        try {
          await openPaymentMethodModal(orderId, {
            amount: q, // 1 元 = 1 币
            qty: q,
            description: `金币充值 ×${q}`,
            kind: 'coin-topup',
          });
        } catch (e) {
          try { window.ppToast('支付窗口打开失败，订单已保留', 'warning'); } catch {}
        }
      } catch (err) {
        try { window.ppToast(`购买失败：${err.message || '请稍后重试'}`, 'error'); } catch {}
      } finally {
        buyBtn.disabled = false;
        buyBtn.textContent = oldLabel;
      }
    };
  }
}

// v1.4.9 许斌：拉取 5 套套装商品并渲染
async function loadStarShopProducts() {
  const grid = document.getElementById('starShopGrid');
  if (!grid) return;
  try {
    const r = await api('/api/star-shop/products', { __silent: true });
    const sets = (r?.sets || []).slice().sort((a, b) => {
      const ar = EQUIPMENT_SHOP_SET_ORDER[String(a?.rarity || 'common').toLowerCase()] ?? 99;
      const br = EQUIPMENT_SHOP_SET_ORDER[String(b?.rarity || 'common').toLowerCase()] ?? 99;
      return ar - br;
    });
    if (!sets.length) {
      grid.innerHTML = '<div class="pp-empty-state"><div class="empty-emoji">🛒</div><h3>暂未上架</h3><p>商城套装即将上线</p></div>';
      return;
    }
    grid.innerHTML = sets.map(renderStarShopSetCard).join('');
    bindStarShopBuyButtons(grid, sets);
    bindStarShopDetailToggles(grid);
  } catch (err) {
    grid.innerHTML = `<div class="pp-empty-state error"><h3>加载失败</h3><p>${escapeHtml(err.message || '请稍后重试')}</p></div>`;
  }
}

// v1.4.9 许斌：单套套装卡片渲染（9 件 pill + 套装羁绊 details + 购买按钮）
// v1.4.14 PM（NG P0 商城无图无属性）：每件 pill 加 emoji 图标 + 中文 slot 名 + 每件属性详情
const STAR_SHOP_STAT_LABEL_CN = {
  hp: '生命', attack: '攻击', defense: '防御',
  specialAttack: '特攻', specialDefense: '特防', speed: '速度',
};
function renderStarShopItemStats(baseStats) {
  if (!baseStats || typeof baseStats !== 'object') return '';
  const parts = Object.entries(baseStats)
    .filter(([, v]) => Number(v) > 0)
    .map(([k, v]) => `${STAR_SHOP_STAT_LABEL_CN[k] || k}+${v}`);
  if (!parts.length) return '';
  return `<span class="set-item-stats">${escapeHtml(parts.join(' · '))}</span>`;
}
function normalizeEquipmentSetCopy(text = '') {
  return String(text || '').replace(/6\s*件套/g, `${EQUIPMENT_SHOP_DISPLAY_SLOTS.length} 件套`).replace(/核心部位/g, '全槽位');
}

function equipmentShopRarityLabel(rarity) {
  const key = String(rarity || 'common').toLowerCase();
  return { common: '普通', uncommon: '良品', rare: '稀有', epic: '史诗', legendary: '传说' }[key] || key.toUpperCase();
}

function equipmentShopSetAsset(set) {
  const key = equipmentShopSetKey(set);
  return EQUIPMENT_SHOP_ASSET_BASE + (EQUIPMENT_SHOP_SET_ART[key] || EQUIPMENT_SHOP_SET_ART.common);
}

function equipmentShopSlotAsset(slot) {
  return EQUIPMENT_SHOP_ASSET_BASE + (EQUIPMENT_SHOP_SLOT_ART[slot] || EQUIPMENT_SHOP_SLOT_ART.helmet);
}

function equipmentShopSetStars(rarity) {
  const key = String(rarity || 'common').toLowerCase();
  const count = { common: 4, uncommon: 5, rare: 5, epic: 6, legendary: 6 }[key] || 4;
  return '★'.repeat(count);
}

function equipmentShopStatSummary(items = []) {
  const totals = {};
  for (const item of items) {
    const stats = item?.baseStats || {};
    for (const [key, value] of Object.entries(stats)) {
      totals[key] = (totals[key] || 0) + Number(value || 0);
    }
  }
  const preferred = ['attack', 'defense', 'hp', 'speed', 'specialAttack', 'specialDefense'];
  return preferred
    .filter(k => Number(totals[k] || 0) > 0)
    .slice(0, 4)
    .map(k => `<span>${escapeHtml(STAR_SHOP_STAT_LABEL_CN[k] || k)} <b>+${escapeHtml(String(totals[k]))}</b></span>`)
    .join('');
}

function renderStarShopSetCard(set) {
  const items = set.items || [];
  const displayItems = equipmentShopDisplayItems(items);
  const rarityText = equipmentShopRarityLabel(set.rarity);
  const displayCount = displayItems.length || EQUIPMENT_SHOP_DISPLAY_SLOTS.length;
  const setArtSrc = equipmentShopSetAsset(set);
  const itemShowcase = displayItems.map((it, idx) => {
    const slotCN = equipmentShopSlotLabel(it.slot);
    const iconSrc = equipmentShopItemAsset(set, it.slot);
    return `
      <span class="equipment-item-orb equipment-item-${escapeAttr(it.slot)}" style="--item-index:${idx}" title="${escapeAttr(it.name)}（${escapeAttr(slotCN)}）">
        <img class="equipment-item-img" src="${escapeAttr(iconSrc)}" alt="" loading="lazy" decoding="async">
      </span>
    `;
  }).join('');
  const itemsPreview = displayItems.map((it, idx) => {
    const slotCN = equipmentShopSlotLabel(it.slot);
    const iconSrc = equipmentShopItemAsset(set, it.slot);
    const statsHtml = renderStarShopItemStats(it.baseStats);
    return `
    <div class="set-item-pill" title="${escapeAttr(it.name)}（${escapeAttr(slotCN)}）">
      <span class="set-item-icon" aria-hidden="true" style="--item-index:${idx}"><img class="equipment-item-img" src="${escapeAttr(iconSrc)}" alt="" loading="lazy" decoding="async"></span>
      <span class="set-item-slot">${escapeHtml(slotCN)}</span>
      <span class="set-item-name">${escapeHtml(it.name)}</span>
      ${statsHtml}
    </div>
  `;
  }).join('');
  const setBonusList = Object.entries(set.setBonus || {}).filter(([n]) => Number(n) <= EQUIPMENT_SHOP_DISPLAY_SLOTS.length).map(([n, b]) => `
    <li>${escapeHtml(n)} 件：${escapeHtml(normalizeEquipmentSetCopy(b.description || ''))}</li>
  `).join('');
  const statSummary = equipmentShopStatSummary(displayItems);
  return `
    <div class="star-shop-set-card equipment-set-card" data-rarity="${escapeAttr(set.rarity)}" data-set-id="${escapeAttr(set.setId)}" style="--set-color: ${escapeAttr(set.color)}; --set-gradient: ${escapeAttr(set.colorGradient)};">
      <span class="equipment-card-corner equipment-rarity-corner">${escapeHtml(rarityText)}</span>
      <div class="set-card-header">
        <h3 class="set-card-title">${escapeHtml(set.name)}</h3>
        <span class="equipment-card-count">(${escapeHtml(String(displayCount))}/${escapeHtml(String(displayCount))})</span>
      </div>
      <div class="equipment-set-art" aria-hidden="true">
        <span class="equipment-set-aura"></span>
        <span class="equipment-set-line"></span>
        <img class="equipment-set-image equipment-set-image-bg" src="${escapeAttr(setArtSrc)}" alt="" loading="lazy" decoding="async">
        <div class="equipment-item-grid">${itemShowcase}</div>
      </div>
      <div class="equipment-set-stars" aria-label="${escapeAttr(rarityText)}星级">${escapeHtml(equipmentShopSetStars(set.rarity))}</div>
      <p class="set-card-desc">${escapeHtml(normalizeEquipmentSetCopy(set.description || ''))}</p>
      <div class="equipment-set-meta">
        ${statSummary || '<span>属性加成 <b>待解锁</b></span>'}
      </div>
      <div class="set-card-detail" hidden>
        <div class="set-card-items">${itemsPreview}</div>
        <div class="set-card-bonus">
          <h4 class="set-card-bonus-title">套装羁绊</h4>
          <ul>${setBonusList}</ul>
        </div>
      </div>
      <div class="set-card-footer">
        <div class="set-card-price"><span class="price-symbol">🪙</span><span class="price-num">${escapeHtml(Number(set.priceCNY || 0).toLocaleString('zh-CN'))}</span></div>
        <button class="btn btn-primary star-shop-buy-btn" data-set-id="${escapeAttr(set.setId)}" data-price="${escapeAttr(String(set.priceCNY))}">购买</button>
      </div>
      <button type="button" class="set-card-detail-toggle" data-set-id="${escapeAttr(set.setId)}" aria-expanded="false">套装详情⌄</button>
    </div>
  `;
}

// v1.8 NG（折叠化）：绑定每张套装卡的「查看详情 ▾」toggle，纯前端展开/收起，不发请求。
function bindStarShopDetailToggles(grid) {
  grid.querySelectorAll('.set-card-detail-toggle').forEach(btn => {
    btn.onclick = () => {
      const card = btn.closest('.star-shop-set-card');
      if (!card) return;
      const detail = card.querySelector('.set-card-detail');
      if (!detail) return;
      const open = detail.hasAttribute('hidden');
      if (open) {
        detail.removeAttribute('hidden');
        card.classList.add('is-expanded');
        btn.setAttribute('aria-expanded', 'true');
        btn.textContent = '收起 ▴';
      } else {
        detail.setAttribute('hidden', '');
        card.classList.remove('is-expanded');
        btn.setAttribute('aria-expanded', 'false');
        btn.textContent = '查看详情 ▾';
      }
    };
  });
}

// v1.4.9 许斌：绑定购买按钮 — purchase → stub-auto-pay → redeem → /api/me → renderUser
function bindStarShopBuyButtons(grid, sets) {
  grid.querySelectorAll('.star-shop-buy-btn').forEach(btn => {
    btn.onclick = async () => {
      const setId = btn.dataset.setId;
      const set = sets.find(s => s.setId === setId);
      if (!set) return;
      const itemCount = equipmentShopDisplayItems(set.items || []).length || EQUIPMENT_SHOP_DISPLAY_SLOTS.length;
      if (!confirm(`确认购买「${set.name}」共 ${itemCount} 件套，价格 ¥${set.priceCNY}？`)) return;
      btn.disabled = true;
      const oldLabel = btn.textContent;
      btn.textContent = '处理中…';
      try {
        const r = await api('/api/star-shop/purchase', {
          method: 'POST',
          body: JSON.stringify({
            setId,
            ...(isCapacitorIosRuntime() ? { paymentProvider: 'apple-iap' } : {}),
          }),
          __silent: true,
        });
        const orderId = r?.order?.id || '';
        if (!orderId) throw new Error('订单创建失败');
        // v1.4.34 许斌（NG 真支付前端 UI）：不再立刻 stub-auto-pay + redeem 闭环，
        // 改弹 openPaymentMethodModal 让用户选 支付宝 / 微信 / STUB。
        // kind:'star-shop' 让 STUB 分支在 paid 后自动触发 /api/star-shop/redeem-paid-order mint 套装。
        // 微信/支付宝真支付：后端 notify_url 回调时已自动触发 redeem（韩明/林墨 SDK 链路含此 hook）。
        try {
          await openPaymentMethodModal(orderId, {
            amount: set.priceCNY,
            description: `「${set.name}」${itemCount} 件套`,
            kind: 'star-shop',
            setId,
          });
        } catch (e) {
          try { window.ppToast('支付窗口打开失败，订单已保留', 'warning'); } catch {}
        }
      } catch (err) {
        try { window.ppToast(`购买失败：${err.message || '请稍后重试'}`, 'error'); } catch {}
      } finally {
        btn.disabled = false;
        btn.textContent = oldLabel;
      }
    };
  });
}

// 在首页顶部注入商城入口卡（非儿童才显示）
function maybeInjectShopEntry() {
  // 商城入口已移至左侧导航栏底部（index.html #shopNavBtn），home 不再注入卡片以避免重复
  return;
  /* legacy code preserved below for v1.1 if needed */
  if (isChildUser(state.user)) return;
  const homeView = document.getElementById('homeView');
  if (!homeView) return;
  if (homeView.querySelector('#homeShopEntry')) return;
  const card = document.createElement('div');
  card.id = 'homeShopEntry';
  card.className = 'card';
  card.style.marginBottom = '16px';
  card.innerHTML = `
    <div class="shop-logo">星辉商城</div>
    <p style="color: var(--muted); margin-top: 8px;">捕捉卡牌 · 道具 · 装备 · 经验糖果</p>
    <button data-go-view="shop" class="primary" style="margin-top: 8px;">进入商城</button>`;
  // 优先放在 home-dashboard 之前
  const dashboard = homeView.querySelector('.home-dashboard');
  if (dashboard && dashboard.parentNode) {
    dashboard.parentNode.insertBefore(card, dashboard);
  } else {
    homeView.insertBefore(card, homeView.firstChild);
  }
  bindViewLinks(card);
}

// ============================================================
// 校园角色 dashboard：班主任 / 校长 / 教育局
// Author: 许斌 (与 韩明 v1.0 API 契约对接)
// 风格：PC admin 风格 — 朴素表格 + 按钮，不带 fancy 动画
// 依赖：复用 renderRadarSvg / renderBarsSvg / ppToast / escapeHtml / api
// ============================================================

// ---------- 工具：通用 modal ----------
// 叶澜 a11y P1（2026-05-24）：所有手撸 overlay 共用此 helper，提供：
// 1) restore focus —— 打开前存 document.activeElement，overlay.remove() 时 prev.focus()
// 2) ESC 关闭 —— 防止键盘用户被困
// 3) 简易 focus trap —— Tab/Shift+Tab 在 overlay 内循环
function ppOpenModal(title, innerHtml) {
  const overlay = document.createElement('div');
  overlay.className = 'wild-pick-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', title);
  overlay.innerHTML = `
    <div class="wild-pick-modal" style="max-width:480px">
      <div class="wild-pick-head"><h3>${escapeHtml(title)}</h3></div>
      <div class="pp-modal-body" style="display:grid;gap:8px">${innerHtml}</div>
    </div>`;
  installModalA11y(overlay);
  document.body.appendChild(overlay);
  overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
  // 首焦点：modal 内第一个可聚焦元素，让键盘用户立刻进 modal 上下文
  queueMicrotask(() => {
    const first = overlay.querySelector('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    if (first && typeof first.focus === 'function') { try { first.focus(); } catch {} }
  });
  return overlay;
}

// 通用 a11y 装置，可被其他手撸 overlay（admin / wild-pick / playTimeExceeded / myCoinTx 等）复用。
// 在 overlay 被插入 DOM 前调用即可（installModalA11y 自身只挂监听 + 监控 remove）。
function installModalA11y(overlay) {
  if (!overlay || overlay.__a11yInstalled) return;
  overlay.__a11yInstalled = true;
  const prevFocus = document.activeElement;
  const focusables = () => Array.from(overlay.querySelectorAll(
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )).filter(el => el.offsetParent !== null || el === document.activeElement);
  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      try { overlay.remove(); } catch {}
      return;
    }
    if (e.key !== 'Tab') return;
    const list = focusables();
    if (!list.length) return;
    const first = list[0];
    const last = list[list.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && active === first) { e.preventDefault(); try { last.focus(); } catch {} }
    else if (!e.shiftKey && active === last) { e.preventDefault(); try { first.focus(); } catch {} }
  };
  document.addEventListener('keydown', onKey, true);
  // MutationObserver 监听 overlay 被 remove：清理监听 + restore focus
  const cleanup = () => {
    document.removeEventListener('keydown', onKey, true);
    try { if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus(); } catch {}
  };
  // 包一层 overlay.remove 让所有现有 remove() 调用都走 cleanup
  const origRemove = overlay.remove.bind(overlay);
  overlay.remove = () => { cleanup(); origRemove(); };
  // 兜底：若 overlay 被父节点 removeChild 而非 .remove() 移除，用 MutationObserver 监听
  const mo = new MutationObserver(() => {
    if (!document.body.contains(overlay)) {
      mo.disconnect();
      cleanup();
    }
  });
  mo.observe(document.body, { childList: true, subtree: true });
}

function ppEmptyHtml(icon, title, text, ctaHtml = '') {
  return `<div class="pp-empty-state"><div class="pp-empty-icon" aria-hidden="true">${escapeHtml(icon)}</div><div class="pp-empty-title">${escapeHtml(title)}</div><div class="pp-empty-text">${escapeHtml(text)}</div>${ctaHtml}</div>`;
}

// ============================================================
// D. 班主任 dashboard
// ============================================================
async function renderHomeroomDashboard() {
  const root = document.getElementById('homeroomView');
  if (!root) return;
  if (state.user?.schoolRole !== 'homeroom-teacher' && state.user?.schoolRole !== 'admin') {
    root.innerHTML = ppEmptyHtml('🔒', '仅班主任可见', '当前账号没有班主任权限。', '<button type="button" class="pp-empty-cta" data-go-view="home">返回首页</button>');
    bindViewLinks(root);
    return;
  }
  root.innerHTML = `<div class="card"><span class="eyebrow">Homeroom</span><h1>我的班级</h1><p>正在加载班级数据……</p></div>`;
  let data;
  try {
    data = await api('/api/homeroom/me');
  } catch {
    root.innerHTML = `<div class="card"><h1>我的班级</h1>${ppEmptyHtml('🏫', '班主任模块即将上线', '后端接口正在准备中，稍后再来查看。', '<button type="button" class="pp-empty-cta" data-go-view="home">返回首页</button>')}</div>`;
    bindViewLinks(root);
    return;
  }
  state.homeroomData = data;
  const klass = data.class || {};
  const students = Array.isArray(data.students) ? data.students : [];
  const className = klass.name || klass.id || '我的班级';
  const activeToday = students.filter(s => Number(s.sessionsToday || 0) > 0).length;

  const summaryHtml = `
    <section class="card">
      <span class="eyebrow">${escapeHtml(klass.schoolName || state.user?.schoolId || '校园')}</span>
      <h1>${escapeHtml(className)}</h1>
      <div class="teacher-summary-grid">
        <div class="teacher-summary-cell"><small>班级人数</small><b>${escapeHtml(String(students.length))}</b></div>
        <div class="teacher-summary-cell"><small>今日活跃</small><b>${escapeHtml(String(activeToday))}</b></div>
        <div class="teacher-summary-cell"><small>班级 ID</small><b>${escapeHtml(String(klass.id || '—'))}</b></div>
      </div>
    </section>`;

  let tableHtml;
  if (!students.length) {
    tableHtml = `<section class="card">${ppEmptyHtml('👨‍🎓', '班里还没有学生', '邀请学生加入班级后，这里会出现训练进度。')}</section>`;
  } else {
    const rows = students.map(s => {
      const id = escapeAttr(String(s.id ?? s.userId ?? ''));
      const name = escapeHtml(s.username || '匿名学生');
      const today = escapeHtml(String(s.sessionsToday ?? 0));
      const acc = Math.round(Number(s.accuracy ?? s.accuracy7d ?? 0) * 100);
      const streak = escapeHtml(String(s.streak ?? 0));
      const coins = escapeHtml(String(s.coins ?? 0));
      return `<tr>
        <td>${name}</td>
        <td>${today}</td>
        <td>${acc}%</td>
        <td>${streak}</td>
        <td>${coins}</td>
        <td>
          <button type="button" class="hr-view" data-uid="${id}">查看详情</button>
          <button type="button" class="hr-grant" data-uid="${id}">发奖励</button>
          <button type="button" class="hr-note" data-uid="${id}">记 note</button>
        </td>
      </tr>`;
    }).join('');
    tableHtml = `
      <section class="card">
        <span class="eyebrow">学生列表</span>
        <h2>共 ${escapeHtml(String(students.length))} 名学生</h2>
        <div class="teacher-table-wrap">
          <table class="teacher-students-table">
            <thead><tr><th>用户名</th><th>今日训练</th><th>正确率</th><th>连胜</th><th>金币</th><th>操作</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </section>`;
  }

  root.innerHTML = `<div class="teacher-dashboard">${summaryHtml}${tableHtml}</div>`;
  root.querySelectorAll('.hr-view').forEach(b => b.onclick = () => {
    state.homeroomSelectedStudentId = b.dataset.uid;
    state.view = 'homeroom-student';
    renderViews();
  });
  root.querySelectorAll('.hr-grant').forEach(b => b.onclick = () => openHomeroomGrantModal(b.dataset.uid));
  root.querySelectorAll('.hr-note').forEach(b => b.onclick = () => openHomeroomNoteModal(b.dataset.uid));
  bindViewLinks(root);
}

function openHomeroomGrantModal(userId) {
  const overlay = ppOpenModal('发放奖励', `
    <form id="hrGrantForm" class="lesson-form" style="display:grid;gap:8px">
      <label>道具名 itemName<input name="itemName" required maxlength="40" placeholder="例如 poke-ball / rare-candy"></label>
      <label>数量 qty<input name="qty" type="number" min="1" max="999" required value="1"></label>
      <div class="wild-pick-actions"><button type="button" class="ghost" id="hrGrantCancel">取消</button><button class="primary">发放</button></div>
    </form>`);
  overlay.querySelector('#hrGrantCancel').onclick = () => overlay.remove();
  overlay.querySelector('#hrGrantForm').onsubmit = async e => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    try {
      await api(`/api/homeroom/students/${encodeURIComponent(userId)}/grant-items`, { method: 'POST', body: JSON.stringify({ itemName: fd.itemName, qty: Number(fd.qty) }) });
      try { window.ppToast('已发放奖励', 'success'); } catch {}
      overlay.remove();
    } catch {}
  };
}

function openHomeroomNoteModal(userId) {
  const overlay = ppOpenModal('记录笔记', `
    <form id="hrNoteForm" class="lesson-form" style="display:grid;gap:8px">
      <label>内容 content<textarea name="content" required maxlength="2000" rows="4" placeholder="对这名学生的观察、建议、家长沟通记录……"></textarea></label>
      <div class="wild-pick-actions"><button type="button" class="ghost" id="hrNoteCancel">取消</button><button class="primary">保存</button></div>
    </form>`);
  overlay.querySelector('#hrNoteCancel').onclick = () => overlay.remove();
  overlay.querySelector('#hrNoteForm').onsubmit = async e => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    try {
      await api(`/api/homeroom/students/${encodeURIComponent(userId)}/note`, { method: 'POST', body: JSON.stringify({ content: fd.content }) });
      try { window.ppToast('笔记已保存', 'success'); } catch {}
      overlay.remove();
    } catch {}
  };
}

async function renderHomeroomStudent(userId) {
  const root = document.getElementById('homeroomView');
  if (!root) return;
  if (!userId) {
    root.innerHTML = ppEmptyHtml('🧭', '未选择学生', '请从班级列表中选择一名学生查看详情。', '<button type="button" class="pp-empty-cta" data-go-view="homeroom">返回班级</button>');
    bindViewLinks(root);
    return;
  }
  root.innerHTML = `<div class="card"><span class="eyebrow">Homeroom</span><h1>学生详情</h1><p>正在加载……</p></div>`;
  let detail;
  try {
    detail = await api(`/api/homeroom/students/${encodeURIComponent(userId)}/detail`);
  } catch {
    root.innerHTML = `<div class="teacher-student-detail"><div class="teacher-detail-toolbar"><button type="button" id="hrBackBtn">← 返回班级</button></div>${ppEmptyHtml('📊', '暂无数据', '后端接口尚未接通或该学生暂无数据。')}</div>`;
    const back = root.querySelector('#hrBackBtn');
    if (back) back.onclick = () => { state.view = 'homeroom'; renderViews(); };
    return;
  }
  const user = detail.user || {};
  const subjects = Array.isArray(detail.subjects) ? detail.subjects : [];
  const last7d = Array.isArray(detail.last7d) ? detail.last7d : [];
  const wrongBook = Array.isArray(detail.wrongBook) ? detail.wrongBook.slice(0, 20) : [];
  const notes = Array.isArray(detail.notes) ? detail.notes : [];

  const subjectStats = subjects.length
    ? subjects.map(s => ({ key: s.key, name: s.name || subjectLabel(s.key), rate: Number(s.rate) || 0, total: Number(s.total) || 0, correct: Number(s.correct) || 0 }))
    : ['math', 'chinese', 'english', 'science', 'general'].map(k => ({ key: k, name: subjectLabel(k), rate: 0, total: 0, correct: 0 }));
  const hasSubj = subjectStats.some(s => s.total > 0);
  const radarBlock = hasSubj ? renderRadarSvg(subjectStats) : '<div class="teacher-empty-chart">还没有训练数据</div>';
  const barsDays = last7d.length ? last7d.map(d => ({ label: (d.date || '').slice(5), total: Number(d.total) || 0, correct: Number(d.correct) || 0 })) : [];
  const barsBlock = barsDays.length ? renderBarsSvg(barsDays) : '<div class="teacher-empty-chart">最近 7 日还没有训练记录</div>';

  const wrongHtml = !wrongBook.length
    ? ppEmptyHtml('🎉', '没有错题', '该学生最近没有错题记录。')
    : `<ul class="teacher-wrong-list">${wrongBook.map(w => `<li class="teacher-wrong-item"><div class="teacher-wrong-meta"><span class="teacher-wrong-subj">${escapeHtml(w.subjectName || subjectLabel(w.subject || ''))}</span></div><div class="teacher-wrong-q">${escapeHtml(w.question || w.prompt || '题目')}</div><div class="teacher-wrong-ans"><span>答：${escapeHtml(String(w.chosen ?? w.userAnswer ?? '—'))}</span><span>正确：${escapeHtml(String(w.correct ?? w.correctAnswer ?? '—'))}</span></div></li>`).join('')}</ul>`;

  const notesHtml = !notes.length
    ? ppEmptyHtml('📝', '还没有笔记', '点"记 note"为该学生留下第一条观察。')
    : `<ul class="teacher-wrong-list">${notes.map(n => `<li class="teacher-wrong-item"><div class="teacher-wrong-meta"><span class="teacher-wrong-subj">${escapeHtml((n.createdAt || '').slice(0, 19).replace('T', ' '))}</span></div><div class="teacher-wrong-q">${escapeHtml(n.content || '')}</div></li>`).join('')}</ul>`;

  root.innerHTML = `
    <div class="teacher-student-detail">
      <section class="card teacher-detail-header">
        <div class="teacher-detail-toolbar"><button type="button" id="hrBackBtn">← 返回班级</button></div>
        <span class="eyebrow">${escapeHtml(state.homeroomData?.class?.name || '我的班级')}</span>
        <h1>${escapeHtml(user.username || '学生')}</h1>
        <p>连胜 ${escapeHtml(String(user.streak ?? 0))} · 金币 ${escapeHtml(String(user.coins ?? 0))}</p>
        <div class="home-primary-actions">
          <button type="button" id="hrGrantBtn">发奖励</button>
          <button type="button" id="hrNoteBtn">记 note</button>
        </div>
      </section>
      <section class="card teacher-detail-charts"><span class="eyebrow">学习概览</span><div class="teacher-charts-grid">${radarBlock}${barsBlock}</div></section>
      <section class="card teacher-detail-wrongbook"><span class="eyebrow">最近错题</span><h2>共 ${escapeHtml(String(wrongBook.length))} 条</h2>${wrongHtml}</section>
      <section class="card teacher-detail-wrongbook"><span class="eyebrow">老师笔记</span><h2>共 ${escapeHtml(String(notes.length))} 条</h2>${notesHtml}</section>
    </div>`;
  root.querySelector('#hrBackBtn').onclick = () => { state.view = 'homeroom'; renderViews(); };
  root.querySelector('#hrGrantBtn').onclick = () => openHomeroomGrantModal(userId);
  root.querySelector('#hrNoteBtn').onclick = () => openHomeroomNoteModal(userId);
}

// ============================================================
// E. 校长 dashboard
// ============================================================
async function renderPrincipalDashboard() {
  const root = document.getElementById('principalView');
  if (!root) return;
  if (state.user?.schoolRole !== 'principal' && state.user?.schoolRole !== 'admin') {
    root.innerHTML = ppEmptyHtml('🔒', '仅校长可见', '当前账号没有校长权限。', '<button type="button" class="pp-empty-cta" data-go-view="home">返回首页</button>');
    bindViewLinks(root);
    return;
  }
  root.innerHTML = `<div class="card"><span class="eyebrow">Principal</span><h1>我的学校</h1><p>正在加载……</p></div>`;
  let data;
  try {
    data = await api('/api/principal/me');
  } catch {
    root.innerHTML = `<div class="card"><h1>我的学校</h1>${ppEmptyHtml('🏫', '校长模块即将上线', '后端接口正在准备中，稍后再来查看。', '<button type="button" class="pp-empty-cta" data-go-view="home">返回首页</button>')}</div>`;
    bindViewLinks(root);
    return;
  }
  state.principalData = data;
  const school = data.school || {};
  const classes = Array.isArray(data.classes) ? data.classes : [];
  const teachers = Array.isArray(data.teachers) ? data.teachers : [];
  const studentCount = Number(data.studentCount ?? 0);
  const activeToday = Number(data.activeToday ?? 0);

  const summaryHtml = `
    <section class="card">
      <span class="eyebrow">${escapeHtml(school.city || '本校')}</span>
      <h1>${escapeHtml(school.name || '我的学校')}</h1>
      <div class="teacher-summary-grid">
        <div class="teacher-summary-cell"><small>班级数</small><b>${escapeHtml(String(classes.length))}</b></div>
        <div class="teacher-summary-cell"><small>教师数</small><b>${escapeHtml(String(teachers.length))}</b></div>
        <div class="teacher-summary-cell"><small>学生总数</small><b>${escapeHtml(String(studentCount))}</b></div>
        <div class="teacher-summary-cell"><small>今日活跃</small><b>${escapeHtml(String(activeToday))}</b></div>
      </div>
    </section>`;

  const classRows = classes.length ? classes.map(c => {
    const cid = escapeAttr(String(c.id ?? ''));
    return `<tr><td>${escapeHtml(c.name || '未命名')}</td><td>${escapeHtml(c.homeroomTeacherName || '—')}</td><td>${escapeHtml(String(c.studentCount ?? 0))}</td><td><button type="button" class="pr-view-class" data-cid="${cid}">查看</button></td></tr>`;
  }).join('') : '';
  const classesHtml = `
    <section class="card">
      <span class="eyebrow">班级列表</span>
      <h2>共 ${escapeHtml(String(classes.length))} 个班级</h2>
      ${classes.length ? `<div class="teacher-table-wrap"><table class="teacher-students-table"><thead><tr><th>班级名</th><th>班主任</th><th>学生数</th><th>操作</th></tr></thead><tbody>${classRows}</tbody></table></div>` : ppEmptyHtml('📚', '还没有班级', '联系教育局或在后台添加班级。')}
    </section>`;

  const teacherRows = teachers.length ? teachers.map(t => {
    const tid = escapeAttr(String(t.id ?? t.userId ?? ''));
    const isHr = t.schoolRole === 'homeroom-teacher';
    return `<tr>
      <td>${escapeHtml(t.username || '匿名教师')}</td>
      <td>${escapeHtml(t.className || '—')}</td>
      <td>
        <button type="button" class="pr-appoint" data-tid="${tid}">任命为班主任</button>
        ${isHr ? `<button type="button" class="pr-dismiss" data-tid="${tid}">撤销</button>` : ''}
      </td>
    </tr>`;
  }).join('') : '';
  const teachersHtml = `
    <section class="card">
      <span class="eyebrow">教师列表</span>
      <h2>共 ${escapeHtml(String(teachers.length))} 名教师</h2>
      ${teachers.length ? `<div class="teacher-table-wrap"><table class="teacher-students-table"><thead><tr><th>教师名</th><th>当前班级</th><th>操作</th></tr></thead><tbody>${teacherRows}</tbody></table></div>` : ppEmptyHtml('🧑‍🏫', '还没有教师', '联系教育局或在后台添加教师。')}
    </section>`;

  root.innerHTML = `<div class="teacher-dashboard">${summaryHtml}${classesHtml}${teachersHtml}</div>`;
  root.querySelectorAll('.pr-view-class').forEach(b => b.onclick = () => openPrincipalClassModal(b.dataset.cid));
  root.querySelectorAll('.pr-appoint').forEach(b => b.onclick = () => openPrincipalAppointModal(b.dataset.tid, classes));
  root.querySelectorAll('.pr-dismiss').forEach(b => b.onclick = () => openPrincipalDismissModal(b.dataset.tid));
  bindViewLinks(root);
}

async function openPrincipalClassModal(classId) {
  if (!classId) return;
  const overlay = ppOpenModal('班级详情', `<p>正在加载……</p>`);
  const body = overlay.querySelector('.pp-modal-body');
  try {
    const r = await api(`/api/principal/classes/${encodeURIComponent(classId)}`);
    const c = r.class || {};
    const hr = r.homeroomTeacher || {};
    const ss = Array.isArray(r.students) ? r.students : [];
    body.innerHTML = `
      <div><b>${escapeHtml(c.name || '班级')}</b> · 班主任：${escapeHtml(hr.username || '—')}</div>
      <div>学生数：${escapeHtml(String(ss.length))}</div>
      ${ss.length ? `<div class="teacher-table-wrap"><table class="teacher-students-table"><thead><tr><th>用户名</th><th>今日训练</th><th>正确率</th></tr></thead><tbody>${ss.map(s => `<tr><td>${escapeHtml(s.username || '')}</td><td>${escapeHtml(String(s.sessionsToday ?? 0))}</td><td>${Math.round(Number(s.accuracy ?? 0) * 100)}%</td></tr>`).join('')}</tbody></table></div>` : ppEmptyHtml('👨‍🎓', '班里还没有学生', '')}
      <div class="wild-pick-actions"><button type="button" class="primary" id="prClassClose">关闭</button></div>`;
    body.querySelector('#prClassClose').onclick = () => overlay.remove();
  } catch {
    body.innerHTML = `${ppEmptyHtml('📊', '加载失败', '请稍后再试。')}<div class="wild-pick-actions"><button type="button" class="primary" id="prClassClose">关闭</button></div>`;
    body.querySelector('#prClassClose').onclick = () => overlay.remove();
  }
}

function openPrincipalAppointModal(userId, classes) {
  const options = (classes || []).map(c => `<option value="${escapeAttr(String(c.id ?? ''))}">${escapeHtml(c.name || '')}</option>`).join('');
  const overlay = ppOpenModal('任命为班主任', `
    <form id="prAppointForm" class="lesson-form" style="display:grid;gap:8px">
      <label>选择班级 classId<select name="classId" required>${options || '<option value="">（无可选班级）</option>'}</select></label>
      <div class="wild-pick-actions"><button type="button" class="ghost" id="prAppointCancel">取消</button><button class="primary">任命</button></div>
    </form>`);
  overlay.querySelector('#prAppointCancel').onclick = () => overlay.remove();
  overlay.querySelector('#prAppointForm').onsubmit = async e => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    if (!fd.classId) return;
    try {
      await api(`/api/principal/teachers/${encodeURIComponent(userId)}/appoint`, { method: 'POST', body: JSON.stringify({ classId: fd.classId }) });
      try { window.ppToast('已任命为班主任', 'success'); } catch {}
      overlay.remove();
      renderPrincipalDashboard();
    } catch {}
  };
}

function openPrincipalDismissModal(userId) {
  const overlay = ppOpenModal('撤销班主任', `
    <form id="prDismissForm" class="lesson-form" style="display:grid;gap:8px">
      <p>确认撤销该教师的班主任职务？</p>
      <label>原因（可选）<input name="reason" maxlength="120" placeholder="例如：调整班级安排"></label>
      <div class="wild-pick-actions"><button type="button" class="ghost" id="prDismissCancel">取消</button><button class="primary">撤销</button></div>
    </form>`);
  overlay.querySelector('#prDismissCancel').onclick = () => overlay.remove();
  overlay.querySelector('#prDismissForm').onsubmit = async e => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    try {
      await api(`/api/principal/teachers/${encodeURIComponent(userId)}/dismiss`, { method: 'POST', body: JSON.stringify({ reason: fd.reason || undefined }) });
      try { window.ppToast('已撤销班主任', 'success'); } catch {}
      overlay.remove();
      renderPrincipalDashboard();
    } catch {}
  };
}

// ============================================================
// F. 教育局 dashboard
// ============================================================
async function renderBureauDashboard() {
  const root = document.getElementById('bureauView');
  if (!root) return;
  if (state.user?.schoolRole !== 'bureau-officer' && state.user?.schoolRole !== 'admin') {
    root.innerHTML = ppEmptyHtml('🔒', '仅教育局可见', '当前账号没有教育局权限。', '<button type="button" class="pp-empty-cta" data-go-view="home">返回首页</button>');
    bindViewLinks(root);
    return;
  }
  root.innerHTML = `<div class="card"><span class="eyebrow">Bureau</span><h1>本市学校</h1><p>正在加载……</p></div>`;
  let data;
  try {
    data = await api('/api/bureau/me');
  } catch {
    root.innerHTML = `<div class="card"><h1>本市学校</h1>${ppEmptyHtml('🏛️', '教育局模块即将上线', '后端接口正在准备中，稍后再来查看。', '<button type="button" class="pp-empty-cta" data-go-view="home">返回首页</button>')}</div>`;
    bindViewLinks(root);
    return;
  }
  state.bureauData = data;
  const bureau = data.bureau || {};
  const schools = Array.isArray(data.schools) ? data.schools : [];
  const summary = data.summary || {};

  const summaryHtml = `
    <section class="card">
      <span class="eyebrow">${escapeHtml(bureau.city || '教育局')}</span>
      <h1>${escapeHtml(bureau.name || '本市教育局')}</h1>
      <div class="teacher-summary-grid">
        <div class="teacher-summary-cell"><small>城市</small><b>${escapeHtml(bureau.city || '—')}</b></div>
        <div class="teacher-summary-cell"><small>学校数</small><b>${escapeHtml(String(schools.length))}</b></div>
        <div class="teacher-summary-cell"><small>总学生数</small><b>${escapeHtml(String(summary.studentCount ?? 0))}</b></div>
        <div class="teacher-summary-cell"><small>今日活跃</small><b>${escapeHtml(String(summary.activeToday ?? 0))}</b></div>
      </div>
      <div class="home-primary-actions"><button type="button" class="primary" id="bureauRegSchool">注册新学校</button></div>
    </section>`;

  const rows = schools.length ? schools.map(s => {
    const sid = escapeAttr(String(s.id ?? ''));
    return `<tr>
      <td>${escapeHtml(s.name || '未命名')}</td>
      <td>${escapeHtml(s.principalName || '—')}</td>
      <td>${escapeHtml(String(s.studentCount ?? 0))}</td>
      <td>
        <button type="button" class="bu-view" data-sid="${sid}">查看</button>
        <button type="button" class="bu-appoint" data-sid="${sid}">任命校长</button>
      </td>
    </tr>`;
  }).join('') : '';
  const listHtml = `
    <section class="card">
      <span class="eyebrow">学校列表</span>
      <h2>共 ${escapeHtml(String(schools.length))} 所学校</h2>
      ${schools.length ? `<div class="teacher-table-wrap"><table class="teacher-students-table"><thead><tr><th>学校名</th><th>校长</th><th>学生数</th><th>操作</th></tr></thead><tbody>${rows}</tbody></table></div>` : ppEmptyHtml('🏫', '还没有学校', '点上方"注册新学校"添加第一所。')}
    </section>`;

  root.innerHTML = `<div class="teacher-dashboard">${summaryHtml}${listHtml}</div>`;
  root.querySelector('#bureauRegSchool').onclick = () => openBureauRegisterSchoolModal();
  root.querySelectorAll('.bu-view').forEach(b => b.onclick = () => openBureauSchoolModal(b.dataset.sid));
  root.querySelectorAll('.bu-appoint').forEach(b => b.onclick = () => openBureauAppointPrincipalModal(b.dataset.sid));
  bindViewLinks(root);
}

async function openBureauSchoolModal(schoolId) {
  if (!schoolId) return;
  const overlay = ppOpenModal('学校详情', `<p>正在加载……</p>`);
  const body = overlay.querySelector('.pp-modal-body');
  try {
    const r = await api(`/api/bureau/schools/${encodeURIComponent(schoolId)}`);
    const s = r.school || {};
    const p = r.principal || {};
    const cs = Array.isArray(r.classes) ? r.classes : [];
    body.innerHTML = `
      <div><b>${escapeHtml(s.name || '学校')}</b> · 校长：${escapeHtml(p.username || '—')}</div>
      <div>班级数：${escapeHtml(String(cs.length))} · 教师数：${escapeHtml(String(r.teacherCount ?? 0))} · 学生数：${escapeHtml(String(r.studentCount ?? 0))}</div>
      ${cs.length ? `<div class="teacher-table-wrap"><table class="teacher-students-table"><thead><tr><th>班级名</th><th>班主任</th><th>学生数</th></tr></thead><tbody>${cs.map(c => `<tr><td>${escapeHtml(c.name || '')}</td><td>${escapeHtml(c.homeroomTeacherName || '—')}</td><td>${escapeHtml(String(c.studentCount ?? 0))}</td></tr>`).join('')}</tbody></table></div>` : ''}
      <div class="wild-pick-actions"><button type="button" class="primary" id="buSchoolClose">关闭</button></div>`;
    body.querySelector('#buSchoolClose').onclick = () => overlay.remove();
  } catch {
    body.innerHTML = `${ppEmptyHtml('📊', '加载失败', '请稍后再试。')}<div class="wild-pick-actions"><button type="button" class="primary" id="buSchoolClose">关闭</button></div>`;
    body.querySelector('#buSchoolClose').onclick = () => overlay.remove();
  }
}

function openBureauAppointPrincipalModal(schoolId) {
  const overlay = ppOpenModal('任命校长', `
    <form id="buAppointForm" class="lesson-form" style="display:grid;gap:8px">
      <label>用户 ID userId<input name="userId" type="number" min="1" required placeholder="本市候选 user ID"></label>
      <small>提示：先在后台确认该 user 已绑定本市教育局所属城市。</small>
      <div class="wild-pick-actions"><button type="button" class="ghost" id="buAppointCancel">取消</button><button class="primary">任命</button></div>
    </form>`);
  overlay.querySelector('#buAppointCancel').onclick = () => overlay.remove();
  overlay.querySelector('#buAppointForm').onsubmit = async e => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    try {
      await api(`/api/bureau/schools/${encodeURIComponent(schoolId)}/principal`, { method: 'POST', body: JSON.stringify({ userId: Number(fd.userId) }) });
      try { window.ppToast('已任命校长', 'success'); } catch {}
      overlay.remove();
      renderBureauDashboard();
    } catch {}
  };
}

function openBureauRegisterSchoolModal() {
  const overlay = ppOpenModal('注册新学校', `
    <form id="buRegForm" class="lesson-form" style="display:grid;gap:8px">
      <label>学校名 name<input name="name" required maxlength="60" placeholder="例如 北山小学"></label>
      <label>城市 city<input name="city" required maxlength="40" placeholder="例如 北山市"></label>
      <label>学校代码 code<input name="code" required maxlength="40" placeholder="唯一字符串，例如 BS001"></label>
      <label>校长 user ID（可选）<input name="principalUserId" type="number" min="1" placeholder="留空可稍后任命"></label>
      <div class="wild-pick-actions"><button type="button" class="ghost" id="buRegCancel">取消</button><button class="primary">注册</button></div>
    </form>`);
  overlay.querySelector('#buRegCancel').onclick = () => overlay.remove();
  overlay.querySelector('#buRegForm').onsubmit = async e => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    const body = { name: fd.name, city: fd.city, code: fd.code };
    if (fd.principalUserId) body.principalUserId = Number(fd.principalUserId);
    try {
      await api('/api/bureau/schools', { method: 'POST', body: JSON.stringify(body) });
      try { window.ppToast('学校已注册', 'success'); } catch {}
      overlay.remove();
      renderBureauDashboard();
    } catch {}
  };
}

// ============================================================
// v1.6.1 许斌+叶澜（NG 删 tab 指令 2026-05-28）：
// 整段删除独立精灵图鉴预览页（maybeInjectCreaturesPreviewEntry + renderCreaturesPreview）。
// 理由：v1.6.0 De-Pokemon Sprint 后，老 pokedex 已自然展示遇见的 120 NG 原创精灵，
//      NG 觉得 v2 通晒全 120 削弱孩子探索动力（一眼看光等于剧透），合并废弃。
// openCreatureDetailModal 保留：pokedex 详情弹窗仍依赖它。
// ============================================================
async function openCreatureDetailModal(id) {
  const trigger = document.activeElement; // a11y：modal 关闭后焦点回弹
  try {
    const r = await api('/api/creatures/' + id);
    const c = r.creature;
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.addEventListener('remove-modal', () => { try { trigger?.focus?.(); } catch {} });
    const _origRemove = overlay.remove.bind(overlay);
    overlay.remove = () => { _origRemove(); try { trigger?.focus?.(); } catch {} };
    const modalSprite = creatureSpritePlayerHtml(c, {
      fallback: c.spritePath || `/assets/creatures/${c.id}.png`,
      className: 'modal-creature-animation',
      alt: c.displayName || c.name || '伙伴',
    });
    overlay.innerHTML = `
      <div class="modal-content" style="max-width:480px;text-align:center">
        <button class="modal-close" data-modal-close="1">×</button>
        ${modalSprite}
        <h2>${escapeHtml(c.displayName || c.name)} <small>#${escapeHtml(String(c.id))}</small></h2>
        <button type="button" class="cry-play" data-creature-cry="${escapeAttr(c.id)}" style="margin:8px auto;display:inline-flex;align-items:center;gap:6px;padding:6px 14px;border-radius:999px;border:1px solid var(--pp-line);background:#fff;cursor:pointer">🔊 听叫声</button>
        <p>${escapeHtml(c.description || '')}</p>
        <div><b>类型：</b>${escapeHtml((c.types || []).join('、') || '-')}</div>
        <div><b>稀有度：</b><span class="rarity-badge rarity-${escapeAttr(String(c.rarity || 'common').toLowerCase())}">${escapeHtml(creatureRarityLabel(c.rarity))}</span></div>
        <h3>基础属性</h3>
        <table style="margin:0 auto"><tr>
          <td>HP</td><td>${escapeHtml(String(c.baseStats?.hp || 0))}</td>
          <td>攻击</td><td>${escapeHtml(String(c.baseStats?.attack || 0))}</td>
        </tr><tr>
          <td>防御</td><td>${escapeHtml(String(c.baseStats?.defense || 0))}</td>
          <td>特攻</td><td>${escapeHtml(String(c.baseStats?.specialAttack || 0))}</td>
        </tr><tr>
          <td>特防</td><td>${escapeHtml(String(c.baseStats?.specialDefense || 0))}</td>
          <td>速度</td><td>${escapeHtml(String(c.baseStats?.speed || 0))}</td>
        </tr></table>
        ${(() => {
          // v1.4.11-rev2 韩明（NG P0 404 真修 / 前端兜底）：
          // 图鉴弹窗的 c.id 是 pokemonId（pokedex 编号 49/36/68/...），不是 instanceId。
          // 旧实现直接挂装备栏 + 调 loadAndRenderEquipmentPanel(c.id)
          //   → GET /api/equipment/pet/49 用 instanceId 严匹配必 404（控制台一片红）。
          // 真修：图鉴 modal 是公开预览，用户可能根本没拥有该精灵；
          // 仅当当前用户拥有该 pokemonId 时，取其 instanceId 挂装备栏，否则完全不挂。
          let ownInst = null;
          try {
            const owned = (typeof ownedPokemon === 'function') ? ownedPokemon() : [];
            const rec = owned.find(p => Number(p.pokemonId) === Number(c.id) || Number(p.id) === Number(c.id));
            ownInst = rec?.instanceId || null;
          } catch (_) { /* state 未就绪：静默不挂 */ }
          if (!ownInst) return '';
          return `<div data-equip-bonus-slot="${escapeAttr(String(ownInst))}"></div>
        <section class="equipment-section" aria-label="装备栏">
          <button type="button" class="btn-equipment-toggle" aria-expanded="false" data-app-action="equipment-toggle">
            <span class="icon" aria-hidden="true">⚔</span><span class="label">装备栏</span>
          </button>
          <div class="equipment-mount-wrap equipment-collapsible" data-equipment-mount="${escapeAttr(String(ownInst))}" style="display:none"></div>
        </section>`;
        })()}
      </div>`;
    document.body.appendChild(overlay);
    // v1.4.11-rev2 韩明：仅当真挂了装备栏 mount（用户拥有此精灵）才触发加载，避免 404 噪音
    try {
      const _mounted = overlay.querySelector('[data-equipment-mount]');
      if (_mounted && typeof loadAndRenderEquipmentPanel === 'function') {
        loadAndRenderEquipmentPanel(_mounted.getAttribute('data-equipment-mount'));
      }
    } catch (e) { console.warn('[equipment-panel] mount failed:', e); }
    overlay.onclick = e => { if (e.target === overlay) overlay.remove(); };
    // 决策 39：精灵叫声按钮，从 /assets/creatures/cry/{id}.ogg 播放
    const cryBtn = overlay.querySelector('[data-creature-cry]');
    if (cryBtn) cryBtn.onclick = () => {
      try {
        const a = new Audio('/assets/creatures/cry/' + encodeURIComponent(cryBtn.dataset.creatureCry) + '.ogg');
        a.volume = 0.6;
        a.play().catch(() => { try { window.ppToast('该精灵叫声制作中', 'info'); } catch {} });
      } catch (e) { console.warn('[cry] play failed:', e); }
    };
  } catch (err) { try { window.ppToast(err.message, 'error'); } catch {} }
}

// NG v1.5：sidebar 用户模块齿轮 → 编辑资料模态框
// 只允许改 username；其它字段（id/role/schoolId/age/grade）只读展示
// v1.7.x NG（改名卡）：用户名默认不可改，必须消耗 1 张改名卡才能改名。
// 读背包里 rename-card 数量；有卡(≥1)显示「使用改名卡改名」解锁 input；无卡禁改 + 跳商城购买。
function getRenameCardQty(u) {
  const bag = (u && Array.isArray(u.bag)) ? u.bag : [];
  const card = bag.find(i => i && (i.name === 'rename-card' || Number(i.id) === 251));
  return card ? Math.max(0, Number(card.qty) || 0) : 0;
}
function openEditProfileModal() {
  if (!state.user) return;
  const u = state.user;
  const cardQty = getRenameCardQty(u);
  const hasCard = cardQty >= 1;
  const trigger = document.activeElement; // a11y：modal 关闭后焦点回弹
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay edit-profile-overlay';
  overlay.innerHTML = `
    <div class="modal-content edit-profile-modal" style="max-width:420px">
      <button class="modal-close" type="button" aria-label="关闭">×</button>
      <h2 style="margin-top:0">编辑资料</h2>
      <form id="editProfileForm" class="edit-profile-form">
        <label class="ep-field"><span>用户唯一 ID</span><input type="text" value="${escapeAttr(String(u.id ?? ''))}" disabled readonly></label>
        <label class="ep-field"><span>角色</span><input type="text" value="${escapeAttr(u.role || '')}" disabled readonly></label>
        <label class="ep-field"><span>校园</span><input type="text" value="${escapeAttr(u.schoolId || '未加入')}" disabled readonly></label>
        <label class="ep-field"><span>年龄</span><input type="text" value="${escapeAttr(String(u.profile?.age ?? '-'))}" disabled readonly></label>
        <label class="ep-field"><span>年级</span><input type="text" value="${escapeAttr(gradeLabel(u.profile?.grade))}" disabled readonly></label>
        <label class="ep-field ep-editable"><span>用户名</span><input name="username" type="text" required maxlength="20" minlength="2" placeholder="2-20 字符，中英文/数字/下划线" value="${escapeAttr(u.username || '')}" autocomplete="off" disabled></label>
        <div class="ep-rename-hint" style="font-size:12px;color:var(--muted);margin:-4px 0 4px">🔒 改名需消耗改名卡（背包剩 <b id="epCardQty">${cardQty}</b> 张）</div>
        <div class="ep-rename-actions" style="margin-bottom:8px">
          ${hasCard
            ? `<button type="button" id="epUnlockBtn" class="primary" style="font-size:13px">使用改名卡改名（剩 ${cardQty} 张）</button>`
            : `<button type="button" id="epGoShopBtn" style="font-size:13px">前往星辉商城购买改名卡（¥10）</button>`}
        </div>
        <div id="editProfileError" class="ep-error" role="alert" aria-live="polite"></div>
        <div class="ep-actions"><button type="button" class="ep-cancel">取消</button><button type="submit" class="primary" id="epSaveBtn" ${hasCard ? '' : 'disabled'}>保存</button></div>
      </form>
    </div>`;
  document.body.appendChild(overlay);
  const close = () => { overlay.remove(); try { trigger?.focus?.(); } catch {} };
  overlay.querySelector('.modal-close').onclick = close;
  overlay.querySelector('.ep-cancel').onclick = close;
  overlay.onclick = e => { if (e.target === overlay) close(); };
  const errBox = overlay.querySelector('#editProfileError');
  const usernameInput = overlay.querySelector('input[name="username"]');
  // 有卡：点「使用改名卡改名」解锁 input（真正消耗在后端改名成功时发生，仅解锁不扣卡）
  const unlockBtn = overlay.querySelector('#epUnlockBtn');
  if (unlockBtn) {
    unlockBtn.onclick = () => {
      usernameInput.disabled = false;
      unlockBtn.style.display = 'none';
      try { usernameInput.focus(); } catch {}
    };
  }
  // 无卡：跳商城
  const goShopBtn = overlay.querySelector('#epGoShopBtn');
  if (goShopBtn) {
    goShopBtn.onclick = () => {
      close();
      // 跳星辉商城：优先点左侧导航的 #shopNavBtn（index.html 内置入口），兜底切 state.view + 重渲
      try {
        const navBtn = document.getElementById('shopNavBtn');
        if (navBtn) { navBtn.click(); return; }
      } catch {}
      try { state.view = 'shop'; safeRender(renderShop, 'shop'); } catch { try { location.hash = '#shop'; } catch {} }
    };
  }
  overlay.querySelector('#editProfileForm').onsubmit = async e => {
    e.preventDefault();
    errBox.textContent = '';
    if (usernameInput.disabled) { errBox.textContent = '请先使用改名卡解锁改名'; return; }
    const username = (new FormData(e.target).get('username') || '').toString().trim();
    if (!/^[\w一-龥]{2,20}$/.test(username)) { errBox.textContent = '用户名需 2-20 位，仅限中英文/数字/下划线'; return; }
    if (username === u.username) { close(); return; }
    try {
      const res = await api('/api/me/username', { method: 'PATCH', body: JSON.stringify({ username }), __silent: true });
      if (res && res.user) state.user = res.user;
      // 第 17 坑：改名消耗 1 张改名卡，mutate 后重拉 user 保证卡数/背包同步
      try { const me = await api('/api/me', { __silent: true }); if (me && me.user) state.user = me.user; } catch {}
      close();
      try { window.ppToast('用户名已更新（已消耗 1 张改名卡）', 'success'); } catch {}
      try { renderUser(); } catch {}
    } catch (err) {
      // 后端 403 NEED_RENAME_CARD / 409 重名 / 400 不合规：err.message 即后端 error 文案
      errBox.textContent = err.message || '更新失败，请稍后重试';
    }
  };
}

// =========================================================================
// v1.3.0 装备系统 UI + 排行榜（叶澜 / 2026-05-24）
// ADR-equipment-system-2026-05-23 § 49（9 槽位）
// 后端契约：陆衡（GET /api/equipment/pet/:petId / list / POST equip / unequip）
//          柯林（GET /api/leaderboard?scope=grade|world）
// v1.3.2 (2026-05-24)：装备栏默认折叠 + 炫酷 toggle 按钮 + 仓库挂载 + 会员入口
// =========================================================================

// v1.3.2 装备栏折叠 toggle（仓库 / openCreatureDetailModal 共用）
// 通过 closest('.equipment-section') 找到 panel mount 容器，display 切换 + 按钮文案/aria
function toggleEquipmentPanel(btn) {
  const section = btn.closest('.equipment-section');
  if (!section) return;
  const wrap = section.querySelector('.equipment-collapsible') || section.querySelector('.equipment-mount-wrap');
  if (!wrap) return;
  const expanded = btn.getAttribute('aria-expanded') === 'true';
  wrap.style.display = expanded ? 'none' : '';
  btn.setAttribute('aria-expanded', String(!expanded));
  const labelEl = btn.querySelector('.label');
  if (labelEl) labelEl.textContent = expanded ? '装备栏' : '收起';
}
// 保留 window 调试入口；HTML 模板触发已改为 data-app-action 委托。
try { window.toggleEquipmentPanel = toggleEquipmentPanel; } catch {}

// v1.8 NG 2026-06-02：宠物装备恢复 9 格（与后端 game-logic EQUIPMENT_SLOTS + 套装 3/6/9 档对齐）。
// 商城陈列区和宠物详情格都使用 9 槽装备契约，避免出现两套装备映射。
const EQUIP_SLOTS = [...EQUIPMENT_SHOP_DISPLAY_SLOTS];
const EQUIP_SLOT_LABELS = { ...EQUIPMENT_SHOP_SLOT_FALLBACK };
// v1.4.11 韩明（NG P0 Lvcommon bug）：rarity 后端实际是字符串 enum（common/uncommon/rare/epic/legendary，
// 见 server/routes/equipment.mjs line 13 + line 57 默认值），但本表只有数字键 → 查表 undefined → 兜底
// 拼接 'Lv' + 'common' = "Lvcommon"。补全 5 legacy 字符串 + 11 档英文 enum 的中文名，
// 让 EQUIP_RARITY_LABEL[rarity] 永远命中真名而非走兜底拼接。
const EQUIP_RARITY_LABEL = {
  1:'普通', 2:'普通+', 3:'优良', 4:'优良+', 5:'稀有', 6:'稀有+', 7:'史诗', 8:'史诗+', 9:'传说', 10:'传说+', 11:'神话',
  // legacy 5 档字符串 enum（后端 default + 旧数据）
  common:'普通', uncommon:'良品', rare:'稀有', epic:'史诗', legendary:'传说',
  // v1.3.46 11 档字符串 enum（admin / star-shop mint 用）
  white:'普通', green:'良品', darkgreen:'良品+', blue:'优秀', darkblue:'优秀+',
  purple:'稀有', darkpurple:'稀有+', yellow:'史诗', darkyellow:'史诗+', red:'传说', darkred:'神话'
};
// 统一兜底：任意 rarity → 中文名（不再 'Lv' 拼接，第 14 坑前端未定义常量同源 — 字符串 enum 落进数字键表）
function equipRarityLabel(r) {
  if (r == null || r === '') return '普通';
  if (EQUIP_RARITY_LABEL[r]) return EQUIP_RARITY_LABEL[r];
  const s = String(r).toLowerCase().trim();
  if (EQUIP_RARITY_LABEL[s]) return EQUIP_RARITY_LABEL[s];
  const n = Number(s);
  if (Number.isFinite(n) && EQUIP_RARITY_LABEL[n]) return EQUIP_RARITY_LABEL[n];
  return s.toUpperCase();
}

// v1.3.46 韩明 + 叶澜：11 档字符串 enum（NG 拍板 2026-05-24）
// 顺序（低→高）：white/green/darkgreen/blue/darkblue/purple/darkpurple/yellow/darkyellow/red/darkred
const EQUIP_RARITY_TIERS_V146 = ['white','green','darkgreen','blue','darkblue','purple','darkpurple','yellow','darkyellow','red','darkred'];
const EQUIP_LEGACY_RARITY_MAP = { common:'white', uncommon:'green', rare:'blue', epic:'purple', legendary:'red' };
const EQUIP_NUMERIC_RARITY_MAP = { 1:'white', 2:'green', 3:'darkgreen', 4:'blue', 5:'darkblue', 6:'purple', 7:'darkpurple', 8:'yellow', 9:'darkyellow', 10:'red', 11:'darkred' };

// 任意 rarity → 11 档字符串 enum（前端用于名字染色）
function normalizeRarityV146(r) {
  if (r == null || r === '') return 'white';
  if (typeof r === 'number' && EQUIP_NUMERIC_RARITY_MAP[r]) return EQUIP_NUMERIC_RARITY_MAP[r];
  const s = String(r).toLowerCase().trim();
  if (EQUIP_RARITY_TIERS_V146.includes(s)) return s;
  if (EQUIP_LEGACY_RARITY_MAP[s]) return EQUIP_LEGACY_RARITY_MAP[s];
  const n = Number(s);
  if (Number.isFinite(n) && EQUIP_NUMERIC_RARITY_MAP[n]) return EQUIP_NUMERIC_RARITY_MAP[n];
  return 'white';
}

// 把任意 rarity 映射到 CSS data 类（common/rare/epic/legendary，保留旧 .eq-rarity-* 兼容）
// v1.3.46：字符串 enum 优先，回退数字
function equipRarityClass(r) {
  if (typeof r === 'string' && (EQUIP_RARITY_TIERS_V146.includes(r.toLowerCase()) || EQUIP_LEGACY_RARITY_MAP[r.toLowerCase()])) {
    const norm = normalizeRarityV146(r);
    if (['red','darkred'].includes(norm)) return 'legendary';
    if (['yellow','darkyellow','darkpurple'].includes(norm)) return 'epic';
    if (['purple','darkblue'].includes(norm)) return 'rare';
    if (['blue','darkgreen'].includes(norm)) return 'uncommon';
    return 'common';
  }
  const n = Number(r) || 1;
  if (n >= 9) return 'legendary';
  if (n >= 7) return 'epic';
  if (n >= 5) return 'rare';
  if (n >= 3) return 'uncommon';
  return 'common';
}

function equipStatsText(stats = {}) {
  // v1.3.10 叶澜：兼容陆衡后端短字段 {hp,atk,def,spd,spAtk,spDef} 与精灵 meta 长字段
  const map = { hp:'生命', attack:'攻击', atk:'攻击', defense:'防御', def:'防御', speed:'速度', spd:'速度', specialAttack:'特攻', spAtk:'特攻', specialDefense:'特防', spDef:'特防' };
  return Object.entries(stats)
    .filter(([, v]) => Number(v) !== 0)
    .map(([k, v]) => `${map[k] || k} ${v > 0 ? '+' : ''}${v}`)
    .join(' · ');
}

// v1.3.10 叶澜：把装备 baseStats 累加成 {hp,atk,def,spAtk,spDef,spd} 六维聚合
function aggregateEquipBonus(equipped = []) {
  const sum = { hp:0, atk:0, def:0, spAtk:0, spDef:0, spd:0 };
  // 短->短 / 长->短 字段映射，后端实际是短字段（陆衡 game-logic effectiveStats 一致）
  const alias = { hp:'hp', attack:'atk', atk:'atk', defense:'def', def:'def', speed:'spd', spd:'spd', specialAttack:'spAtk', spAtk:'spAtk', specialDefense:'spDef', spDef:'spDef' };
  for (const e of (equipped || [])) {
    const bs = e?.baseStats || e?.stats || {};
    for (const [k, v] of Object.entries(bs)) {
      const key = alias[k]; if (!key) continue;
      const n = Number(v) || 0; if (!n) continue;
      sum[key] += n;
    }
  }
  return sum;
}

// 张策 PM 第 16 轮 hotfix（NG："不要额外展示一行，直接在数字右上角"）：
// 不再渲染独立装备加成行；v1.4.4 后 stat-pill 数字本身（绿色 + ↑ 箭头）即为视觉表达。
// 保留 function 签名兼容老调用（loadAndRenderEquipmentPanel line 5013），返回空串即可。
function equipBonusRowHtml(bonus) {
  return ''; // NG 要求：装备加成只在 stat-pill 数字右上角显示，不再单独一行
}

// 渲染 9 槽位装备栏（围绕精灵图，grid 3 列）
// 返回 HTML 字符串；调用方注入容器后再调 bindEquipmentSlots(container, petId)
function equipmentSlotsHtml(petId, equipped = []) {
  // equipped: [{ slot, itemId, rarity, name?, icon?, baseStats? }, ...]
  const bySlot = {};
  for (const e of (equipped || [])) bySlot[e.slot] = e;
  // v1.3.1：取最强装备 rarity 给精灵图加光晕
  let topRarityClass = '';
  let topRarityNum = 0;
  for (const e of equipped || []) {
    const n = Number(e.rarity) || 0;
    if (n > topRarityNum) { topRarityNum = n; topRarityClass = equipRarityClass(n); }
  }
  // 统一使用 9 槽位与 /assets/star-shop/items 映射，避免仓库与商城两套装备图。
  const cells = EQUIP_SLOTS.map(slot => {
    const e = bySlot[slot];
    const label = equipmentShopSlotLabel(slot);
    const index = EQUIP_SLOTS.indexOf(slot);
    if (!e) {
      const emptySrc = equipmentShopSlotAsset(slot);
      return `<button type="button" class="equipment-slot xinghai-equipment-slot empty" data-slot="${escapeAttr(slot)}" data-slot-label="${escapeAttr(label)}" data-equipment-state="empty" aria-label="${escapeAttr(label)}（空槽位，点击穿戴）" title="${escapeAttr(label)}（空槽位）" style="--item-index:${index};--set-color:${escapeAttr(equipmentShopRarityColor('legendary'))}">
        <span class="xinghai-equipment-frame" aria-hidden="true">
          <span class="xinghai-equipment-mark"><img class="equipment-slot-art xinghai-equipment-art" src="${escapeAttr(emptySrc)}" alt="" loading="lazy" decoding="async"></span>
        </span>
        <span class="xinghai-equipment-caption"><b>${escapeHtml(String(index + 1))}</b>${escapeHtml(label)}</span>
        <span class="xinghai-equipment-name xinghai-empty-name">未装备</span>
        <span class="equipment-slot-name-tip" aria-hidden="true">${escapeHtml(label)}空槽</span>
      </button>`;
    }
    const rClass = equipRarityClass(e.rarity);
    // v1.4.11 韩明（NG P0 Lvcommon bug）：走统一 helper，杜绝 'Lv' + 'common' = "Lvcommon"
    const rLabel = equipRarityLabel(e.rarity);
    const eName = e.name || label;
    const iconSrc = equipmentShopItemAsset(e, slot);
    const rarityColor = equipmentShopRarityColor(e);
    // v1.4.4 许斌+叶澜（NG bug 1）：data-equipment-state="filled" + data-rarity 让叶澜 CSS 按品质上色
    return `<button type="button" class="equipment-slot xinghai-equipment-slot filled" data-slot="${escapeAttr(slot)}" data-equipment-state="filled" data-rarity="${rClass}" data-rarity-num="${escapeAttr(String(e.rarity || 1))}" data-item-id="${escapeAttr(String(e.itemId || e.id || ''))}" aria-label="${escapeAttr(eName)}（${escapeHtml(rLabel)}），点击查看或脱下" title="${escapeAttr(eName)}（${escapeAttr(rLabel)}）" style="--item-index:${index};--set-color:${escapeAttr(rarityColor)}">
      <span class="xinghai-equipment-frame" aria-hidden="true">
        <span class="xinghai-equipment-mark"><img class="equipment-slot-art xinghai-equipment-art" src="${escapeAttr(iconSrc)}" alt="" loading="lazy" decoding="async"></span>
      </span>
      <span class="equipment-rarity-dot equipment-rarity-dot-${rClass}" aria-hidden="true"></span>
      <span class="xinghai-equipment-caption"><b>${escapeHtml(String(index + 1))}</b>${escapeHtml(label)}</span>
      <span class="xinghai-equipment-name">${escapeHtml(eName)}</span>
      <span class="equipment-slot-name-tip" aria-hidden="true">${escapeHtml(eName)}</span>
    </button>`;
  });
  const auraAttr = topRarityClass ? ` data-pet-aura="${topRarityClass}"` : '';
  return `<div class="equipment-panel xinghai-equipment-panel" data-pet-id="${escapeAttr(String(petId))}"${auraAttr}>
    <div class="equipment-panel-title xinghai-equipment-title">装备栏 <small>点击空槽穿戴 · 点击已穿查看/脱下</small></div>
    <div class="equipment-grid xinghai-equipment-grid">
      ${cells.join('')}
    </div>
  </div>`;
}

// v1.3.10 叶澜：normalize 后端 /api/equipment/pet/:petId 返回结构
// 后端真实返回 { petId, slots: {helmet:{...}|null, armor:..., ...} }（陆衡 routes/equipment.mjs）
// 老桩可能返回 { equipment:[...] } / { equipped:[...] } / 直接数组
function normalizeEquippedPayload(r) {
  if (Array.isArray(r)) return r.filter(Boolean);
  if (Array.isArray(r?.equipment)) return r.equipment.filter(Boolean);
  if (Array.isArray(r?.equipped)) return r.equipped.filter(Boolean);
  if (r?.slots && typeof r.slots === 'object' && !Array.isArray(r.slots)) {
    return Object.entries(r.slots)
      .filter(([, v]) => v && typeof v === 'object')
      .map(([slot, v]) => ({ slot, itemId: v.id, ...v }));
  }
  return [];
}

// 拉取并把装备栏注入指定容器（容器需有 [data-equipment-mount="<petId>"]）
async function loadAndRenderEquipmentPanel(petId) {
  // v1.4.5 韩明（NG P0 bug B2：卸下后按钮还是"卸下" / 视觉仍 .filled）：
  // 1) 先关掉任何残留的 .equipment-tooltip，避免脏弹窗误导用户点击的是已删除节点
  // 2) 不再短路 mount 为 null — 若 mount 不存在直接 return，但残留 tooltip 必须清
  try { document.querySelectorAll('.equipment-tooltip').forEach(el => el.remove()); } catch (_) {}
  const mount = document.querySelector(`[data-equipment-mount="${CSS && CSS.escape ? CSS.escape(String(petId)) : String(petId)}"]`);
  if (!mount) return;
  mount.innerHTML = `<div class="equipment-panel-loading">装备栏加载中...</div>`;
  let equipped = [];
  try {
    // v1.4.5 韩明：cache:'no-store' 防止 service worker / 浏览器缓存喂回旧 slots，导致 panel 卸下后仍 .filled
    const r = await api('/api/equipment/pet/' + encodeURIComponent(petId), { __silent: true, cache: 'no-store' });
    equipped = normalizeEquippedPayload(r);
    // v1.4.11 许斌（NG 截图：装备库 3 件已穿，装备栏只显头盔）：
    // 渲染前嗅探 pet.equipment slots 数 vs inventory.attachedToPetId 数，不一致即 console.warn，
    // 让韩明后端 repair 触发后这条警告消失；不阻塞渲染（视觉对 backend）。
    try {
      const inv = Array.isArray(state.user?.equipmentInventory) ? state.user.equipmentInventory : [];
      const attachedCount = inv.filter(it => String(it.attachedToPetId || '') === String(petId)).length;
      const slotsCount = (equipped || []).filter(e => e && e.slot).length;
      if (attachedCount !== slotsCount) {
        console.warn('[equipment data inconsistency] petId=' + petId
          + ' attachedToPetId count=' + attachedCount
          + ' but /api/equipment/pet/:id slots count=' + slotsCount
          + ' → backend mirror not in sync, please repair attachedToPetId',
          { attachedItems: inv.filter(it => String(it.attachedToPetId || '') === String(petId)).map(it => ({ id: it.id, slot: it.slot, name: it.name })),
            slotItems: (equipped || []).map(e => ({ id: e.id || e.itemId, slot: e.slot, name: e.name })) });
      }
    } catch (_) { /* 静默：嗅探失败不阻塞渲染 */ }
    mount.innerHTML = equipmentSlotsHtml(petId, equipped);
    bindEquipmentSlots(mount, petId, equipped);
  } catch (err) {
    // 后端尚未上线 / 该精灵不归属当前用户 → 静默降级为空栏
    mount.innerHTML = equipmentSlotsHtml(petId, []);
    bindEquipmentSlots(mount, petId, []);
  }
  // v1.3.10 叶澜 Bug2 修复：穿/脱后刷新精灵详情面板的"装备加成"行 + v1.3.15 PM 强化：直接在六维 stat-pill 上显示 +N
  try {
    const bonus = aggregateEquipBonus(equipped);
    const root = mount.closest('.modal-content') || mount.closest('#pokedexPanel') || document;
    const slot = root.querySelector(`[data-equip-bonus-slot="${CSS && CSS.escape ? CSS.escape(String(petId)) : String(petId)}"]`);
    if (slot) slot.innerHTML = equipBonusRowHtml(bonus);
    // v1.4.6 许斌（全员 debug）：updateStatPillsWithBonus 已 no-op（v1.4.4 退役），
    // stat-pill 重渲由下一个 try 块（line 5021+）通过重拉 /api/pokemon/:id 整块替换 .detail-stats 触发。
  } catch (e) { /* 静默：装备栏可独立工作 */ }
  // v1.4.18 许斌+韩明（NG P0 真治本 / 替换 v1.4.4 老链路 重拉 /api/pokemon/:id）：
  // 旧链路重拉 fresh.stats 重渲 → 后端 breakdown 任何一环异常（meta 缺/key 错位/null）
  // 都会用 base 覆盖 syncPet 刚写好的 final → NG 看不到 +18。
  // 治本：统一走 paintAllStatPillsV148 — 前端完全自算（state.user.pokemon.equipment +
  // equipmentInventory），与后端 breakdown 解耦，杜绝双方竞争，querySelectorAll 多 view 全覆盖。
  try {
    paintAllStatPillsV148(petId, null);
  } catch (e) { /* 静默：stat-pill 重渲失败不影响装备栏本身 */ }
}

// v1.4.6 许斌（全员 debug）：updateStatPillsWithBonus 完全删除（v1.4.4 退役，唯一调用点已清）。
// 装备穿/卸后 stat-pill 刷新由 loadAndRenderEquipmentPanel 下一个 try 块（重拉 /api/pokemon/:id）触发。

function bindEquipmentSlots(container, petId, equipped = []) {
  if (!container) return;
  const bySlot = {}; for (const e of (equipped || [])) bySlot[e.slot] = e;
  container.querySelectorAll('.equipment-slot').forEach(btn => {
    btn.onclick = () => {
      const slot = btn.dataset.slot;
      // v1.4.5 韩明（NG P0 bug B3：点空槽弹"卸下"modal）：
      // 旧链路只看 .filled class，class 可能因 re-render race 残留。
      // 改用 data-equipment-state（v1.4.4 渲染层权威）+ bySlot 真实数据双 guard：
      // 1) state==='filled' 且 bySlot[slot] 真存在 → 打开"已穿戴" tooltip（含卸下按钮）
      // 2) 任一为 empty / null → 打开装备库 modal（穿戴）
      const state = btn.dataset.equipmentState;
      const realItem = bySlot[slot];
      if (state === 'filled' && realItem) {
        openEquippedTooltip(btn, petId, slot, realItem);
      } else {
        openEquipmentLibraryModal(petId, slot);
      }
    };
  });
}

function openEquippedTooltip(anchorBtn, petId, slot, item) {
  // 关掉已存在的
  document.querySelectorAll('.equipment-tooltip').forEach(el => el.remove());
  if (!item) return;
  const tip = document.createElement('div');
  tip.className = 'equipment-tooltip';
  tip.setAttribute('role', 'dialog');
  const stats = equipStatsText(item.baseStats || item.stats || {});
  tip.innerHTML = `
    <div class="equipment-tooltip-head">
      <b class="rarity-${normalizeRarityV146(item.rarity)}">${escapeHtml(item.name || equipmentShopSlotLabel(slot))}</b>
      <span class="equipment-rarity-badge equipment-rarity-${equipRarityClass(item.rarity)}">${escapeHtml(equipRarityLabel(item.rarity))}</span><!-- v1.4.11 韩明（NG P0 Lvcommon bug）：兜底改走统一 helper -->
    </div>
    <div class="equipment-tooltip-slot">${escapeHtml(equipmentShopSlotLabel(slot))}</div>
    ${stats ? `<div class="equipment-tooltip-stats">${escapeHtml(stats)}</div>` : ''}
    <div class="equipment-tooltip-actions">
      <button type="button" class="equipment-unequip-btn">脱下</button>
      <button type="button" class="equipment-tooltip-close">关闭</button>
    </div>`;
  document.body.appendChild(tip);
  // 张策 PM 第 16 轮 hotfix（NG bug "肩甲在下面点击看不到脱下"）：tooltip 智能定位 — 检测下方空间不够时翻转到上方，并保证不超过视口。
  const rect = anchorBtn.getBoundingClientRect();
  tip.style.position = 'fixed';
  tip.style.left = Math.max(8, Math.min(window.innerWidth - tip.offsetWidth - 8, rect.left + rect.width / 2 - tip.offsetWidth / 2)) + 'px';
  const tipHeight = tip.offsetHeight || 180;
  const spaceBelow = window.innerHeight - rect.bottom;
  const spaceAbove = rect.top;
  if (spaceBelow < tipHeight + 16 && spaceAbove > tipHeight + 16) {
    // 下方放不下 + 上方够 → 弹到上方
    tip.style.top = Math.max(8, rect.top - tipHeight - 8) + 'px';
    tip.classList.add('equipment-tooltip-above');
  } else {
    tip.style.top = (rect.bottom + 8) + 'px';
  }
  tip.style.zIndex = '1000';
  const close = () => tip.remove();
  tip.querySelector('.equipment-tooltip-close').onclick = close;
  setTimeout(() => {
    const offClick = e => { if (!tip.contains(e.target) && e.target !== anchorBtn) { close(); document.removeEventListener('mousedown', offClick); } };
    document.addEventListener('mousedown', offClick);
  }, 0);
  tip.querySelector('.equipment-unequip-btn').onclick = async () => {
    try {
      // v1.4.7 许斌（NG P0 装备永远卸下 真根因 / 陆衡韩明指认）：
      // 必须接住 response，把 resp.slots inflated 形态 flatten 回 state.user.pokemon[].equipment 扁平 id，
      // 并同步刷 state.user.equipmentInventory[].attachedToPetId，
      // 否则 isOnMe 判定永真，按钮永远"卸下"。
      const resp = await api('/api/equipment/unequip', { method:'POST', body: JSON.stringify({ creatureId: petId, petId, slot }) });
      syncPetEquipmentFromResp(petId, resp);
      // v1.3.10 叶澜：脱下也显示具体属性变化（取反数）
      const bs = item.baseStats || item.stats || {};
      const lossTxt = Object.entries(bs).filter(([, v]) => Number(v) !== 0)
        .map(([k, v]) => { const lab = { hp:'生命', attack:'攻击', atk:'攻击', defense:'防御', def:'防御', speed:'速度', spd:'速度', specialAttack:'特攻', spAtk:'特攻', specialDefense:'特防', spDef:'特防' }[k] || k; return `${lab} -${Math.abs(Number(v))}`; })
        .join(' · ');
      try { window.ppToast(`已脱下 ${item.name || '装备'}${lossTxt ? '，' + lossTxt : ''}`, 'success'); } catch {}
      close();
      await loadAndRenderEquipmentPanel(petId);
    } catch (e) { /* api 已 toast */ }
  };
}

// v1.4.18 许斌+韩明（NG P0 第 N 次复发 "神火·传说面 特防 18 穿上卸下都没反应" 真治本）：
// 历史 v1.4.7→v1.4.17 6 轮修都没真彻底，根因复盘：
//   ① syncPet 内 `document.querySelector('.detail-stats .stats')` 只命中第一个 view，
//      装备库 modal 同时 + 仓库 + 全屏精灵详情可能多个 .detail-stats 同时存在 → 漏画。
//   ② syncPet 写完 stat-pill 后，调用方紧接着 `await loadAndRenderEquipmentPanel(petId)`，
//      该函数会重拉 `/api/pokemon/:id` 并**整块覆盖** statsHost.innerHTML（line 5395-5399），
//      若该返回值因任何理由（meta 缺、breakdown null、stats key 错位）→ 用 base 覆盖回去 → 看似无变化。
//   ③ resp 无 slots / 无 stats（接口异常）→ 整个 syncPet 静默退出 → state.user.equipmentInventory
//      可能已被前端按钮乐观更新，但 stat-pill 永远不刷。
// 治本三板斧：
//   A. computePetStatPillsHtml(pet) helper（前端自算 / 与后端解耦 / 与 state 自洽）— 唯一来源
//   B. paintAllStatPills(petId) 用 querySelectorAll 遍历所有 .detail-stats .stats 全部重画
//   C. syncPet 在 await loadAndRenderEquipmentPanel **之后**再 microtask 重画一次（双保险）
// 入口：equip/unequip 成功后调 syncPetEquipmentFromResp(petId, resp)
// 它会：先 flatten resp.slots → pet.equipment / equipmentInventory，再 paintAllStatPills(petId)。
// loadAndRenderEquipmentPanel 内仍会自己刷一次 stat-pill — 那条路径已改为同一 computePetStatPillsHtml
// 单一来源（见下方），双方不再竞争。
//
// 6 维白名单单一来源（修改时只改这里）：
const SIX_STAT_META_V148 = [
  { long: 'hp',              short: 'hp',    label: '生命', cls: 'hp'  },
  { long: 'attack',          short: 'atk',   label: '攻击', cls: 'atk' },
  { long: 'defense',         short: 'def',   label: '防御', cls: 'def' },
  { long: 'special-attack',  short: 'spAtk', label: '特攻', cls: 'spa' },
  { long: 'special-defense', short: 'spDef', label: '特防', cls: 'spd' },
  { long: 'speed',           short: 'spd',   label: '速度', cls: 'spe' },
];

// 全 6 维 base 读取（兼容 long-kebab / long-camel / short / array 4 形态）
// v1.6.4 许斌+陆衡（NG P0 "穿卸装备属性不更新" 第 20 坑第 4 复发 真治本）：
//   v1.6.0 删 pokemon.json 后 state.pokedex 只有 120 行（id 1..120），
//   但老 user.pokemon[] 残留 21 条 >120 旧 pokemonId（如 500），
//   .find(p=>Number(p.id)===500) 返 undefined → baseObj={} → base 全 0 →
//   paintAllStatPillsV148 阶段 1/2 safety check baseSum>0 都 false → skip paint →
//   穿/卸装备界面 stat-pill 死。
//   治本：加 _mapLegacyIdForOwned((n-1)%120+1) 兜底（跟 ownedPokemon line 1308 同一映射），
//   保证 dex 永远找得到，base 永远非全 0，safety check 永远不 skip。
function readPetBaseStatsV148(pet) {
  if (!pet) return { hp: 0, attack: 0, defense: 0, 'special-attack': 0, 'special-defense': 0, speed: 0 };
  const wantId = Number(pet.pokemonId);
  let dex = (state.pokedex || []).find(p => Number(p.id) === wantId);
  if (!dex && wantId > 120) {
    // v1.6.4 legacy id 兜底：跟 ownedPokemon / iconId 同一映射，避免 base 全 0
    const mappedId = (typeof _mapLegacyIdForOwned === 'function')
      ? _mapLegacyIdForOwned(wantId)
      : (((wantId - 1) % 120) + 1);
    dex = (state.pokedex || []).find(p => Number(p.id) === Number(mappedId));
  }
  const dexStats = dex?.stats || {};
  let baseObj = {};
  if (Array.isArray(dexStats)) {
    for (const s of dexStats) {
      const k = s?.stat?.name; if (k) baseObj[k] = Number(s.base_stat || 0);
    }
  } else {
    baseObj = dexStats;
  }
  const out = {};
  for (const { long, short } of SIX_STAT_META_V148) {
    const longCamel = long.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    out[long] = Number(baseObj[long] ?? baseObj[longCamel] ?? baseObj[short] ?? 0);
  }
  return out;
}

// 全 6 维 equipBonus 累加（3 形态兼容：short / longCamel / longKebab）
// inflated 可以是：① resp.slots（对象 {slot:item|null}）② pet.equipment + state.user.equipmentInventory（id→inv 查表）
function computeEquipBonusV148(petId, respSlots) {
  const equipB = { hp: 0, attack: 0, defense: 0, 'special-attack': 0, 'special-defense': 0, speed: 0 };
  const addOne = (b) => {
    if (!b) return;
    equipB.hp                  += Number(b.hp || 0);
    equipB.attack              += Number(b.attack || b.atk || 0);
    equipB.defense             += Number(b.defense || b.def || 0);
    equipB['special-attack']   += Number(b['special-attack'] || b.specialAttack || b.spAtk || 0);
    equipB['special-defense']  += Number(b['special-defense'] || b.specialDefense || b.spDef || 0);
    equipB.speed               += Number(b.speed || b.spd || 0);
  };
  // ① 优先 resp.slots（接口刚返回的最新形态）
  if (respSlots && typeof respSlots === 'object') {
    for (const slotKey of Object.keys(respSlots)) {
      const item = respSlots[slotKey];
      if (!item) continue;
      addOne(item.baseStats || item.stats);
    }
    return equipB;
  }
  // ② fallback：state.user.pokemon[].equipment 9 槽 id → state.user.equipmentInventory 查表
  const pet = (state.user?.pokemon || []).find(p =>
    String(p.instanceId) === String(petId) || String(p.id) === String(petId)
  );
  if (!pet || !pet.equipment) return equipB;
  const inv = Array.isArray(state.user?.equipmentInventory) ? state.user.equipmentInventory : [];
  const byId = new Map(inv.map(i => [String(i.id), i]));
  for (const slotKey of Object.keys(pet.equipment)) {
    const id = pet.equipment[slotKey];
    if (!id) continue;
    const item = byId.get(String(id));
    if (!item) continue;
    addOne(item.baseStats || item.stats);
  }
  return equipB;
}

// 生成 6 维 stat-pill HTML（含总和），完全前端自洽
function computePetStatPillsHtmlV148(petId, respSlots) {
  const pet = (state.user?.pokemon || []).find(p =>
    String(p.instanceId) === String(petId) || String(p.id) === String(petId)
  );
  if (!pet) return null;
  const base = readPetBaseStatsV148(pet);
  const equipB = computeEquipBonusV148(petId, respSlots);
  const stars = Math.max(0, Math.min(6, Number(pet.stars || 0)));
  const starBonus = stars * 10;
  let totalFinal = 0, totalBonusV = 0;
  const pills = SIX_STAT_META_V148.map(({ long, short, label, cls }) => {
    const b = Number(base[long] || 0);
    const eq = Number(equipB[long] || 0);
    const finalV = b + eq + starBonus;
    const bonusV = eq + starBonus;
    totalFinal += finalV;
    totalBonusV += bonusV;
    const isBoost = bonusV > 0;
    return `<div class="stat-pill ${cls}${isBoost ? ' boosted' : ''}" data-stat-key="${short}" data-stat-bonus-value="${bonusV}"><span>${label}</span><b class="stat-base">${finalV}</b>${isBoost ? '<span class="stat-arrow" aria-label="有加成">↑</span>' : ''}</div>`;
  }).join('');
  const isTotalBoost = totalBonusV > 0;
  const totalPill = `<div class="stat-pill total${isTotalBoost ? ' boosted' : ''}" data-stat-key="total" data-stat-bonus-value="${totalBonusV}"><span>总和</span><b class="stat-base">${totalFinal}</b>${isTotalBoost ? '<span class="stat-arrow" aria-label="总和有加成">↑</span>' : ''}</div>`;
  return { html: pills + totalPill, debug: { pet: pet.instanceId, stars, starBonus, equipB, base, totalFinal } };
}

// 多 view 重画：遍历所有 .detail-stats .stats / .stats.compact-stats
// 关键：querySelectorAll，不是 querySelector — 装备 modal + 仓库 + 全屏精灵详情可能多处同时存在
// v1.4.24 许斌（NG P0：装备栏 9 件 filled 但总和 800 缺 equipBonus / 头盔空槽反而 1018 更高）：
//   真因 — state.user.pokemon[].equipment 是 boot /api/me cache，部分跨视图操作未 patch state →
//   stat-pill 走 state 自算 vs 装备栏视觉走 /api/equipment/pet/:petId 后端权威，两个数据源 drift。
//   修法 — 改 async 两阶段：阶段 1 用 state 即时 paint（视觉立即响应），
//   阶段 2 拉 /api/equipment/pet/:petId 拿后端权威 slots 顺手同步 state.user.pokemon[].equipment
//   并以后端真 slots 二次 paint 校准（彻底治 drift 根因）。
//   调用方传了 respSlots（如 syncPetEquipmentFromResp）则跳过阶段 2 — slots 已是后端最新。
async function paintAllStatPillsV148(petId, respSlots) {
  try {
    // === 阶段 1：用 state（或调用方传入的 respSlots）即时 paint ===
    const stage1 = computePetStatPillsHtmlV148(petId, respSlots);
    if (stage1) {
      // v1.6.4 许斌+陆衡（NG P0 "穿卸装备属性不更新" 第 20 坑第 4 复发）：
      //   老 safety "base 全 0 skip" 是元凶 — readPetBaseStatsV148 legacy fallback 修后 base 不该再全 0；
      //   但万一未来又有边缘 case 让 base 全 0，skip 等于 stat-pill 死。
      //   改：base 全 0 时**也画**（画成 0+equipBonus+starBonus），让用户至少看到装备加成 +X，
      //   并 console.warn 告警 — 防止"装备点了但 UI 没反应"假象，治本第 2 道防线。
      const baseValues = Object.values(stage1.debug?.base || {});
      const baseSum = baseValues.reduce((a, b) => Number(a) + Number(b || 0), 0);
      const hosts = document.querySelectorAll('.detail-stats .stats, .stats.compact-stats');
      let n = 0;
      hosts.forEach(h => { h.innerHTML = stage1.html; n += 1; });
      if (baseSum > 0) {
        console.info('[stat-pill v1.6.4 阶段1 state paint]', { petId, painted: n, ...stage1.debug });
      } else {
        console.warn('[stat-pill v1.6.4 阶段1 base=0 但仍画]（含 equipBonus+starBonus，避免装备无响应）', { petId, painted: n, ...stage1.debug });
      }
    }
    // === 阶段 2：如未提供 respSlots → 拉后端权威 slots 校准 + 顺手同步 state ===
    if (!respSlots && petId) {
      try {
        const fresh = await api(`/api/equipment/pet/${encodeURIComponent(petId)}`, { __silent: true, cache: 'no-store' });
        if (fresh && fresh.slots) {
          // ① 同步 state.user.pokemon[].equipment 扁平形态（修 drift 根因）
          const pet = (state.user?.pokemon || []).find(p =>
            String(p.instanceId) === String(petId) || String(p.id) === String(petId)
          );
          if (pet) {
            const flat = {};
            for (const [slotKey, item] of Object.entries(fresh.slots)) {
              flat[slotKey] = (item && item.id != null) ? item.id : null;
            }
            pet.equipment = flat;
          }
          // ② 用后端真 slots 二次 paint 校准
          const stage2 = computePetStatPillsHtmlV148(petId, fresh.slots);
          if (stage2) {
            // v1.6.4 同阶段 1：base 全 0 也画，避免穿卸装备 UI 无响应
            const baseValues = Object.values(stage2.debug?.base || {});
            const baseSum = baseValues.reduce((a, b) => Number(a) + Number(b || 0), 0);
            const hosts = document.querySelectorAll('.detail-stats .stats, .stats.compact-stats');
            let n = 0;
            hosts.forEach(h => { h.innerHTML = stage2.html; n += 1; });
            if (baseSum > 0) {
              console.info('[stat-pill v1.6.4 阶段2 后端权威 paint]', { petId, painted: n, ...stage2.debug });
            } else {
              console.warn('[stat-pill v1.6.4 阶段2 base=0 但仍画]', { petId, painted: n, ...stage2.debug });
            }
          }
        }
      } catch (e) { /* silent：网络失败不影响阶段 1 即时 paint */ }
    }
  } catch (e) {
    console.warn('[stat-pill v1.4.24 paint failed]', e);
  }
}

// v1.4.7 许斌（NG P0 装备永远卸下 真根因修）+ v1.4.18 许斌+韩明（特防 18 真治本）：
// 后端 equip/unequip response 的 slots 是 inflated 形态 {helmet:{id,name,baseStats,...}, armor:null}，
// 但 state.user.pokemon[].equipment 是扁平 {helmet:'eq-id', armor:null}。
// 此 helper 由 equip/unequip 两条路径成功后立即调用。
function syncPetEquipmentFromResp(petId, resp) {
  if (!resp || typeof resp !== 'object') {
    // resp 无效也强刷一次 — 用 state 自算 fallback（即使接口异常，前端 state 已乐观更新可看）
    paintAllStatPillsV148(petId, null);
    return;
  }
  try {
    // ① flatten resp.slots → pet.equipment（扁平 id 形态）
    if (resp.slots && typeof resp.slots === 'object') {
      const pet = (state.user?.pokemon || []).find(p =>
        String(p.instanceId) === String(petId) || String(p.id) === String(petId)
      );
      if (pet) {
        const flat = {};
        for (const [slotKey, item] of Object.entries(resp.slots)) {
          flat[slotKey] = (item && (item.id != null)) ? item.id : null;
        }
        pet.equipment = flat;
      }
    }
    // ② 刷 state.user.equipmentInventory：优先 resp 整段；否则手动按 resp.slots 推
    if (Array.isArray(resp.equipmentInventory)) {
      state.user.equipmentInventory = resp.equipmentInventory;
    } else if (resp.slots && typeof resp.slots === 'object' && Array.isArray(state.user?.equipmentInventory)) {
      const slotItemIds = new Set();
      for (const slotKey of Object.keys(resp.slots)) {
        const item = resp.slots[slotKey];
        if (item && item.id != null) slotItemIds.add(String(item.id));
      }
      for (const inv of state.user.equipmentInventory) {
        if (slotItemIds.has(String(inv.id))) {
          inv.attachedToPetId = petId;
        } else if (String(inv.attachedToPetId || '') === String(petId)) {
          inv.attachedToPetId = null;
        }
      }
    }
    // ③ v1.4.18 治本：用 resp.slots 立刻重画一次（多 view 全覆盖）
    paintAllStatPillsV148(petId, resp.slots || null);
    // ④ v1.4.18 治本：调用方紧接着会 await loadAndRenderEquipmentPanel，
    //    该函数内重拉 /api/pokemon/:id 后会**整块覆盖** statsHost。
    //    用 microtask + setTimeout 双延时再画一次，保证最终视觉以前端自算为准（与后端 breakdown 解耦）。
    queueMicrotask(() => paintAllStatPillsV148(petId, resp.slots || null));
    setTimeout(() => paintAllStatPillsV148(petId, resp.slots || null), 50);
    setTimeout(() => paintAllStatPillsV148(petId, resp.slots || null), 250);
  } catch (e) { console.warn('[equipment-sync v1.4.18] flatten failed:', e); }
}

// 装备库 modal（modal-overlay，按 slot tab 过滤）
async function openEquipmentLibraryModal(petId, prefilterSlot) {
  const trigger = document.activeElement;
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay equipment-library-overlay';
  overlay.innerHTML = `
    <div class="modal-content equipment-library-modal" style="max-width:760px;width:100%">
      <button class="modal-close" type="button" aria-label="关闭" data-modal-close="1">×</button>
      <h2 style="margin-top:0">装备库</h2>
      <div class="equipment-tabs" id="equipmentTabs"></div>
      <div class="equipment-library-list" id="equipmentLibraryList"><div class="empty">加载中...</div></div>
    </div>`;
  overlay.onclick = e => { if (e.target === overlay) { overlay.remove(); try { trigger?.focus?.(); } catch {} } };
  document.body.appendChild(overlay);

  let all = [];
  try {
    const r = await api('/api/equipment/list', { __silent: true });
    all = Array.isArray(r?.items) ? r.items : (Array.isArray(r?.equipment) ? r.equipment : (Array.isArray(r) ? r : []));
  } catch (e) {
    overlay.querySelector('#equipmentLibraryList').innerHTML = `<div class="empty">装备库暂未上线或加载失败：${escapeHtml(e.message || '')}</div>`;
    return;
  }

  const tabs = overlay.querySelector('#equipmentTabs');
  const tabOpts = [['all','全部'], ...EQUIP_SLOTS.map(s => [s, equipmentShopSlotLabel(s)])];
  let activeTab = prefilterSlot && EQUIP_SLOTS.includes(prefilterSlot) ? prefilterSlot : 'all';
  tabs.innerHTML = tabOpts.map(([k, lab]) => `<button type="button" class="equipment-tab${k === activeTab ? ' active' : ''}" data-tab="${k}">${escapeHtml(lab)}</button>`).join('');

  const listEl = overlay.querySelector('#equipmentLibraryList');
  const renderList = () => {
    let filtered = activeTab === 'all' ? all.slice() : all.filter(it => it.slot === activeTab);
    filtered.sort((a, b) => {
      const ar = EQUIPMENT_SHOP_SET_ORDER[equipmentShopSetKey(a)] ?? 99;
      const br = EQUIPMENT_SHOP_SET_ORDER[equipmentShopSetKey(b)] ?? 99;
      return ar - br;
    });
    if (!filtered.length) {
      const tabLabel = activeTab === 'all' ? '' : equipmentShopSlotLabel(activeTab);
      listEl.innerHTML = `<div class="empty equipment-library-empty">
        <div class="equipment-library-empty-icon" aria-hidden="true">🎒</div>
        <div class="equipment-library-empty-title">${tabLabel ? '该槽位（' + escapeHtml(tabLabel) + '）暂无装备' : '暂无装备'}</div>
        <div class="equipment-library-empty-sub">去答题或副本获得吧～</div>
      </div>`;
      return;
    }
    listEl.innerHTML = filtered.map(it => {
      const rClass = equipRarityClass(it.rarity);
      const stats = equipStatsText(it.baseStats || it.stats || {});
      const slotLabel = equipmentShopSlotLabel(it.slot);
      const iconSrc = equipmentShopItemAsset(it, it.slot);
      const iconHtml = `<span class="equipment-card-icon xinghai-equipment-card-icon" aria-hidden="true"><img class="equipment-item-img" src="${escapeAttr(iconSrc)}" alt="" loading="lazy" decoding="async"></span>`;
      return `<div class="equipment-card xinghai-equipment-card" data-rarity="${rClass}" style="--set-color:${escapeAttr(equipmentShopRarityColor(it))}">
        <div class="equipment-card-head">
          ${iconHtml}
          <div class="equipment-card-meta">
            <b class="rarity-${normalizeRarityV146(it.rarity)}">${escapeHtml(it.name || slotLabel)}</b>
            <small>${escapeHtml(slotLabel)} · <span class="equipment-rarity-badge equipment-rarity-${rClass}">${escapeHtml(equipRarityLabel(it.rarity))}</span></small><!-- v1.4.11 韩明（NG P0 Lvcommon bug）：装备库 modal item 卡走统一 helper -->
          </div>
        </div>
        ${stats ? `<div class="equipment-card-stats">${escapeHtml(stats)}</div>` : ''}
        ${(() => {
          // 张策 PM 第 34 轮（NG bug: 装备库全部 tab 已穿的还显示穿戴）：
          // 按 attachedToPetId 智能切换按钮
          const isOnMe = String(it.attachedToPetId || '') === String(petId);
          const isOnOther = it.attachedToPetId && !isOnMe;
          // v1.4.11 许斌（装备库脏数据兼容 / NG 截图：装备库说 3 件已穿但装备栏只显头盔）：
          // attachedToPetId 指向我，但 pet.equipment 里此 slot 真无此 itemId → 脏数据。
          // 把按钮换成醒目"修复"，调 /api/equipment/unequip 清掉漂浮的 attachedToPetId，
          // 让用户不被"已穿戴"假象误导（真实状态以 pet.equipment[slot] 为准）。
          const petInState = (state.user?.pokemon || []).find(p =>
            String(p.instanceId) === String(petId) || String(p.id) === String(petId)
          );
          const slotItemId = petInState?.equipment?.[it.slot];
          const trulyOnMe = isOnMe && String(slotItemId || '') === String(it.id);
          const isDirty = isOnMe && !trulyOnMe;
          if (trulyOnMe) {
            return `<button type="button" class="equipment-equip-btn" style="background:#ef4444;color:#fff" data-item-id="${escapeAttr(String(it.id))}" data-slot="${escapeAttr(it.slot)}" data-action="unequip">卸下</button>`;
          } else if (isDirty) {
            return `<button type="button" class="equipment-equip-btn" style="background:#f59e0b;color:#fff" data-item-id="${escapeAttr(String(it.id))}" data-slot="${escapeAttr(it.slot)}" data-action="repair" title="装备库显示已穿戴，但精灵的此槽位实际为空（数据漂浮）。点击解除关联以恢复一致。">修复（解除）</button>`;
          } else if (isOnOther) {
            return `<button type="button" class="equipment-equip-btn primary" data-item-id="${escapeAttr(String(it.id))}" data-slot="${escapeAttr(it.slot)}" data-action="equip" title="从其它精灵卸下并装备到这只">换装到此</button>`;
          } else {
            return `<button type="button" class="equipment-equip-btn primary" data-item-id="${escapeAttr(String(it.id))}" data-slot="${escapeAttr(it.slot)}" data-action="equip">穿戴</button>`;
          }
        })()}
      </div>`;
    }).join('');
    listEl.querySelectorAll('.equipment-equip-btn').forEach(b => b.onclick = async () => {
      const itemId = b.dataset.itemId;
      const slot = b.dataset.slot;
      const action = b.dataset.action || 'equip';
      b.disabled = true;
      try {
        // v1.4.11 许斌（装备库脏数据兼容）：repair 复用 /api/equipment/unequip 路径
        // （后端 unequip 实现里就会清掉 attachedToPetId，无需新 API）。把 repair 归一到 unequip 网络层，
        // 但 toast 文案用"修复"以保持用户语义清晰。
        const isRepair = action === 'repair';
        const netAction = (action === 'unequip' || isRepair) ? 'unequip' : 'equip';
        const url = netAction === 'unequip' ? '/api/equipment/unequip' : '/api/equipment/equip';
        const body = netAction === 'unequip'
          ? JSON.stringify({ petId, creatureId: petId, slot, equipmentId: Number(itemId) || itemId, itemId: Number(itemId) || itemId })
          : JSON.stringify({ petId, creatureId: petId, equipmentId: Number(itemId) || itemId, itemId: Number(itemId) || itemId, slot });
        // v1.4.7 许斌（NG P0 装备永远卸下 真根因 / 陆衡韩明指认）：
        // 接住 resp 并 flatten 写回 state.user.pokemon[].equipment + 刷 equipmentInventory.attachedToPetId，
        // 否则装备库重开/重渲后 isOnMe 永真，按钮永远显示"卸下"。
        const resp = await api(url, { method:'POST', body });
        syncPetEquipmentFromResp(petId, resp);
        // v1.4.10 韩明（NG P0 装备库按钮永远不切换 真根因）：
        // 旧链路 line 5424 操作成功后 overlay.remove() 直接关闭 modal —— 看似规避了重渲，
        // 但 NG 真实操作是：modal 内连续点不同装备 / 切 tab 看不同槽位，按钮文案都不切换。
        // 原因：成功后只在闭包 all[] 里手工 patch attachedToPetId，但 patch 时机/字段名/缓存
        // 任一处差错都会让 isOnMe 判定挂掉（历史已修过 3 次复发）。
        // 治本：成功后【不关 modal】，立刻重拉 /api/equipment/list（后端 mutateDb 已持久化最新
        // attachedToPetId），用 splice 替换闭包 all 引用（不能赋值，闭包持引），再调 renderList()
        // 整列重渲。这样按钮文案 100% 与后端 mirror，没有手工 patch 的字段漂移风险。
        // close 按钮（× / 点 overlay）保留用户手动关闭权。背后精灵 stat-pill 同步仍调
        // loadAndRenderEquipmentPanel —— overlay 是覆盖层，detail 卡 stat-pill 容器仍在 DOM，
        // 重渲后单次操作即时可见六维变化（不必等关 modal）。
        try {
          const freshList = await api('/api/equipment/list', { __silent: true });
          const freshItems = Array.isArray(freshList?.items)
            ? freshList.items
            : (Array.isArray(freshList?.equipment) ? freshList.equipment : (Array.isArray(freshList) ? freshList : null));
          if (Array.isArray(freshItems)) {
            all.length = 0;
            all.push(...freshItems);
          } else if (resp && resp.slots && typeof resp.slots === 'object') {
            // 兜底：拉失败时退回 v1.4.7 手工 patch（不破坏旧能力）
            const slotItemIds = new Set();
            for (const sk of Object.keys(resp.slots)) {
              const it = resp.slots[sk];
              if (it && it.id != null) slotItemIds.add(String(it.id));
            }
            for (const inv of all) {
              if (slotItemIds.has(String(inv.id))) inv.attachedToPetId = petId;
              else if (String(inv.attachedToPetId || '') === String(petId)) inv.attachedToPetId = null;
            }
          }
        } catch (_) { /* 静默兜底：拉失败也不卡 toast / 重渲 */ }
        const item = all.find(x => String(x.id) === String(itemId));
        // v1.4.5 韩明（NG P0 bug B1：卸下 toast 显示 "+加成" 是反的，卸下应减加成）：
        // 卸下分支单独走"取反"文案，明确告诉 NG 哪一项减了多少；穿戴分支保持 "+" 加成。
        let statsTxt = '';
        if (item) {
          const bs = item.baseStats || item.stats || {};
          if (netAction === 'unequip') {
            statsTxt = Object.entries(bs).filter(([, v]) => Number(v) !== 0)
              .map(([k, v]) => {
                const lab = { hp:'生命', attack:'攻击', atk:'攻击', defense:'防御', def:'防御', speed:'速度', spd:'速度', specialAttack:'特攻', spAtk:'特攻', specialDefense:'特防', spDef:'特防' }[k] || k;
                return `${lab} -${Math.abs(Number(v))}`;
              })
              .join(' · ');
          } else {
            statsTxt = equipStatsText(bs);
          }
        }
        // v1.4.11 许斌：repair 独立 toast 文案，区分用户意图（不是用户主动卸下，是修脏数据）
        const verb = isRepair ? '已修复（脏数据已清除）' : (action === 'unequip' ? '卸下' : '穿戴');
        const toastMsg = isRepair
          ? `装备数据${verb}${statsTxt ? '，' + statsTxt : ''}`
          : `装备${verb}成功${statsTxt ? '，' + statsTxt : ''}`;
        try { window.ppToast(toastMsg, isRepair ? 'info' : 'success'); } catch {}
        // v1.4.10 韩明：不再 overlay.remove() —— modal 留在原地，按钮文案立即反映新状态。
        // 同步刷背后精灵详情面板的 stat-pill（boosted ↑ / 数字 / 总和），用户即时看到属性变化。
        await loadAndRenderEquipmentPanel(petId);
        // v1.4.10 韩明：重渲后 b 已被 innerHTML 替换为新 DOM，无需手工 b.disabled = false。
        // renderList 在 try 块外调一次，保证哪怕 loadAndRenderEquipmentPanel 失败也重渲 modal。
        renderList();
      } catch (e) {
        b.disabled = false; /* api 已 toast */
      }
    });
  };
  tabs.querySelectorAll('.equipment-tab').forEach(t => t.onclick = () => {
    activeTab = t.dataset.tab;
    tabs.querySelectorAll('.equipment-tab').forEach(x => x.classList.toggle('active', x === t));
    renderList();
  });
  renderList();
}

// ----- 排行榜 ----------------------------------------------------------
// v1.3.1：本周/本月 tab 启用 + 进度指示
// 后端 period 参数 v1.3.1 后端未交付（韩明排期 v1.4），前端先 toast 占位
function _lbPeriodInfo(period) {
  const now = new Date();
  if (period === 'week') {
    // ISO 周（周一起算）
    const day = (now.getDay() + 6) % 7; // 0=Mon ... 6=Sun
    const dayNumOfWeek = day + 1;
    const remain = 7 - dayNumOfWeek;
    return { icon: '📅', text: `第 ${dayNumOfWeek} 天 / 7 天 · 还剩 ${remain} 天结算` };
  }
  if (period === 'month') {
    const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const today = now.getDate();
    const remain = days - today;
    return { icon: '🗓️', text: `${today} 日 / ${days} 日 · 本月还剩 ${remain} 天` };
  }
  return { icon: '🏆', text: '历史累计总分 · 实时刷新' };
}

// v1.4.9 林墨（NG P0 排行榜不显示 真根因修）：
// 1) 接受 rootSelector 入参，知识天梯子 tab 显式传 '#leaderboardViewSub' 避免和 index.html
//    遗留的同 id <section> 撞 id（querySelector 只返回第一个匹配，会把 600 行 innerHTML
//    写进 hidden section）。
// 2) 默认值兼容老调用方（v1.4.9 已没有别处直调，仅留兜底）。
async function renderLeaderboard(rootSelector) {
  const root = $(rootSelector || '#leaderboardViewSub') || $('#leaderboardView');
  if (!root) return;
  // 默认根据 state.user.role 判断 scope（已有 user 直接用，无需多调一次 /api/me）
  const role = state.user?.role || '';
  const isStudent = role === 'student';
  const isStaff = (role === 'teacher' || role === 'admin' || role === 'principal');
  const grade = state.user?.profile?.grade || '';
  const myClassId = state.user?.classId || null;

  // v1.3.46 叶澜：scope 维度（world|grade|class），用 state._lbScope 记忆
  if (!state._lbScope) state._lbScope = isStudent ? 'grade' : 'world';
  // 学生没班级时禁用 class tab；scope=class 时学生强制 myClassId
  let curScope = state._lbScope;
  if (curScope === 'class' && isStudent && !myClassId) {
    curScope = 'grade'; state._lbScope = 'grade';
  }
  // 教职选班 dropdown 选中值
  if (state._lbStaffClassId == null) state._lbStaffClassId = '';

  // 记忆当前 period（默认 total）
  if (!state._lbPeriod) state._lbPeriod = 'total';
  let curPeriod = state._lbPeriod;

  // scope tab 标签
  const scopeTabsHtml = `
    <div class="leaderboard-scope-tabs" role="tablist" aria-label="排行榜维度">
      ${isStudent ? '' : `<button type="button" class="lb-scope-tab${curScope==='world'?' active':''}" data-scope="world" aria-selected="${curScope==='world'}">🌍 世界</button>`}
      <button type="button" class="lb-scope-tab${curScope==='grade'?' active':''}" data-scope="grade" aria-selected="${curScope==='grade'}">🎓 年级</button>
      <button type="button" class="lb-scope-tab${curScope==='class'?' active':''}" data-scope="class" aria-selected="${curScope==='class'}"${isStudent && !myClassId ? ' disabled title="尚未加入班级"' : ''}>🏫 班级</button>
    </div>`;

  // 标题动态由 scope 决定（在 loadData 内根据 classMeta 重写）
  const titleText = isStudent
    ? (curScope === 'class' ? '本班排行榜' : `${grade ? grade + ' ' : ''}年级排行榜`)
    : (curScope === 'class' ? '班级排行榜' : (curScope === 'grade' ? '年级排行榜' : '世界排行榜'));
  const subtitleText = isStudent ? '与同学一较高下 · Top 100' : '玩家总分总览 · Top 100';

  root.innerHTML = `<div class="card leaderboard-card">
    <header class="leaderboard-header">
      <div>
        <h1 class="leaderboard-title" id="leaderboardTitle">${escapeHtml(titleText)}</h1>
        <p class="leaderboard-subtitle" id="leaderboardSubtitle">${escapeHtml(subtitleText)}</p>
      </div>
      <div class="leaderboard-tabs-wrap">
        ${scopeTabsHtml}
        <div class="leaderboard-period-tabs" role="tablist" aria-label="排行榜周期">
          <button type="button" class="lb-period-tab${curPeriod==='total'?' active':''}" data-period="total" aria-selected="${curPeriod==='total'}">总分</button>
          <button type="button" class="lb-period-tab${curPeriod==='week'?' active':''}" data-period="week" aria-selected="${curPeriod==='week'}">本周</button>
          <button type="button" class="lb-period-tab${curPeriod==='month'?' active':''}" data-period="month" aria-selected="${curPeriod==='month'}">本月</button>
        </div>
      </div>
    </header>
    <div id="leaderboardClassPicker" class="leaderboard-class-picker" style="display:none"></div>
    <div id="leaderboardClassHero" class="leaderboard-class-hero" style="display:none"></div>
    <div class="leaderboard-period-info" id="leaderboardPeriodInfo"></div>
    <div id="leaderboardMyRank" class="leaderboard-my-card empty">加载中...</div>
    <ol id="leaderboardList" class="leaderboard-list" aria-label="排行榜列表"><li class="empty">加载中...</li></ol>
  </div>`;

  // v1.4.9 林墨（NG P0 真根因修）：所有子查询都用 root.querySelector 而非全文档 $()，
  // 防御性避免任何同 id 撞车（document.querySelector 只返第一个匹配元素，DOM 里若再有
  // 一份同 id 的死副本，写入就会跑到隐藏元素里，肉眼看到的还是 loading）。
  const $r = (sel) => root.querySelector(sel);
  const periodInfoEl = $r('#leaderboardPeriodInfo');
  const updatePeriodInfo = () => {
    const info = _lbPeriodInfo(curPeriod);
    periodInfoEl.innerHTML = `<span class="lb-period-icon" aria-hidden="true">${info.icon}</span><span class="lb-period-text">${escapeHtml(info.text)}</span>`;
  };

  // v1.3.46 教职选班 dropdown：scope=class 且 isStaff 时显示
  const renderClassPicker = async () => {
    const picker = $r('#leaderboardClassPicker');
    if (!picker) return;
    if (curScope !== 'class' || !isStaff) {
      picker.style.display = 'none'; picker.innerHTML = ''; return;
    }
    try {
      const r = await api('/api/leaderboard/classes-overview?period=' + encodeURIComponent(curPeriod === 'total' ? 'all' : (curPeriod === 'week' ? 'weekly' : 'monthly')), { __silent: true });
      const classes = Array.isArray(r?.classes) ? r.classes : [];
      if (!classes.length) {
        picker.style.display = 'block';
        picker.innerHTML = `<div class="lb-class-empty">暂无可查看的班级</div>`;
        return;
      }
      const opts = classes.map(c =>
        `<option value="${escapeAttr(String(c.classId))}"${String(state._lbStaffClassId) === String(c.classId) ? ' selected' : ''}>${escapeHtml(c.className)}${c.schoolName ? ' · ' + escapeHtml(c.schoolName) : ''}（${c.memberCount} 人）</option>`
      ).join('');
      picker.style.display = 'block';
      picker.innerHTML = `<label class="lb-class-picker-label">选择班级
        <select id="leaderboardClassSelect" class="lb-class-select">
          <option value="">— 请选择 —</option>${opts}
        </select>
      </label>`;
      const sel = $r('#leaderboardClassSelect');
      if (sel) sel.onchange = () => {
        state._lbStaffClassId = sel.value;
        loadData();
      };
    } catch (err) {
      picker.style.display = 'block';
      picker.innerHTML = `<div class="lb-class-empty" style="color:var(--pp-danger)">班级列表加载失败：${escapeHtml(err.message || '')}</div>`;
    }
  };

  const renderClassHero = (classMeta, myEntry) => {
    const hero = $r('#leaderboardClassHero');
    if (!hero) return;
    if (curScope !== 'class' || !classMeta) {
      hero.style.display = 'none'; hero.innerHTML = ''; return;
    }
    const top3Html = (classMeta.top3 || []).map((t, i) => {
      const medal = ['🥇', '🥈', '🥉'][i] || '';
      return `<div class="lb-class-top3-item">
        <span class="lb-class-top3-medal">${medal}</span>
        <span class="lb-class-top3-name">${escapeHtml(t.displayName || t.username || '匿名')}</span>
        <span class="lb-class-top3-score">${escapeHtml(String(t.totalScore ?? 0))} 分</span>
      </div>`;
    }).join('');
    // 班均分 vs 你的分对比
    const myScore = Number(myEntry?.totalScore || 0);
    const avg = Number(classMeta.avgScore || 0);
    const max = Math.max(myScore, avg, 1);
    const myPct = Math.round(myScore * 100 / max);
    const avgPct = Math.round(avg * 100 / max);
    hero.style.display = 'block';
    hero.innerHTML = `<div class="lb-class-hero-inner">
      <div class="lb-class-hero-title">
        <span class="lb-class-hero-name">🏫 ${escapeHtml(classMeta.className || '班级')}</span>
        ${classMeta.schoolName ? `<span class="lb-class-hero-school">${escapeHtml(classMeta.schoolName)}</span>` : ''}
      </div>
      <div class="lb-class-hero-stats">
        <div class="lb-class-stat"><b>${classMeta.avgScore || 0}</b><small>班均分</small></div>
        <div class="lb-class-stat"><b>${classMeta.participatedCount || 0}/${classMeta.memberCount || 0}</b><small>参与人数</small></div>
        <div class="lb-class-stat"><b>${myScore}</b><small>你的分</small></div>
      </div>
      <div class="lb-class-compare">
        <div class="lb-class-compare-row">
          <span class="lb-class-compare-label">你 ${myScore}</span>
          <div class="lb-class-compare-bar"><div class="lb-class-compare-fill mine" style="width:${myPct}%"></div></div>
        </div>
        <div class="lb-class-compare-row">
          <span class="lb-class-compare-label">班均 ${avg}</span>
          <div class="lb-class-compare-bar"><div class="lb-class-compare-fill avg" style="width:${avgPct}%"></div></div>
        </div>
      </div>
      ${top3Html ? `<div class="lb-class-top3">${top3Html}</div>` : ''}
    </div>`;
  };

  const loadData = async () => {
    const myRankEl = $r('#leaderboardMyRank');
    const list = $r('#leaderboardList');
    myRankEl.classList.add('empty'); myRankEl.textContent = '加载中...';
    list.innerHTML = `<li class="empty">加载中...</li>`;
    updatePeriodInfo();
    await renderClassPicker();
    try {
      // v1.3.46：scope=class 时附 classId（教职选了下拉则用 _lbStaffClassId）
      let url = `/api/leaderboard?scope=${encodeURIComponent(curScope)}&period=${encodeURIComponent(curPeriod)}`;
      if (curScope === 'class' && isStaff && state._lbStaffClassId) {
        url += `&classId=${encodeURIComponent(state._lbStaffClassId)}`;
      }
      const r = await api(url, { __silent: true });
      // 张策 PM 第 31 轮 hotfix（NG: 排行榜不显示）：加 console 详细日志 + 多 fallback
      console.log('[leaderboard]', { url, response: r });
      const entries = Array.isArray(r?.entries) ? r.entries : (Array.isArray(r?.list) ? r.list : (Array.isArray(r?.items) ? r.items : (Array.isArray(r) ? r : [])));
      let me = r?.me || r?.currentUserEntry || entries.find(e => String(e.userId || e.id) === String(state.user?.id));
      const totalCandidates = Number(r?.totalCandidates || entries.length || 0);
      const myRank = r?.currentUserRank || (me?.rank) || null;
      // v1.3.42 张策 PM hotfix（NG："排行榜没显示自己，没人也得显自己"）：
      // 后端 me=null 或 entries 不含自己时，前端从 state.user 强制构造一行"自己"，
      // 用 user.learning.* 当前真实数据，rank 标 '--'，让 NG 永远能看到自己。
      if (!me && state.user) {
        const u = state.user;
        const learning = u.learning || {};
        const totalAnswered = Number(learning.totalAnswered || 0);
        const correctAnswered = Number(learning.correctAnswered || 0);
        const accuracy = totalAnswered > 0 ? Math.round(correctAnswered / totalAnswered * 100) : 0;
        me = {
          userId: u.id,
          name: u.profile?.displayName || u.username || '我',
          avatarId: u.profile?.avatarId,
          totalScore: correctAnswered * 10 + Number(learning.bestStreak || 0) * 5 + accuracy,
          correctAnswered,
          totalAnswered,
          accuracy,
          bestStreak: Number(learning.bestStreak || 0),
          rank: '--',
          _fromState: true,
        };
      }
      myRankEl.classList.remove('empty');
      myRankEl.innerHTML = me ? leaderboardRowHtml(me, true) : `<div class="leaderboard-my-fallback">登录后才能上榜</div>`;
      // v1.3.46 班级 hero（scope=class 时）+ 更新标题
      const classMeta = r?.classMeta || null;
      renderClassHero(classMeta, me);
      const titleEl = $r('#leaderboardTitle');
      if (titleEl) {
        if (curScope === 'class' && classMeta) titleEl.textContent = `${classMeta.className} · 班级排行`;
        else if (curScope === 'world') titleEl.textContent = '世界排行榜';
        else titleEl.textContent = isStudent ? `${grade ? grade + ' ' : ''}年级排行榜` : '年级排行榜';
      }
      // 张策 PM 第 31 轮：如果 entries 空但有 currentUserEntry 也渲染（至少能看到自己一行）
      // v1.3.42 加强：me 来自 state 兜底时也填入 displayEntries，列表永不空
      let displayEntries = entries;
      if (!displayEntries.length && me) displayEntries = [me];
      if (!displayEntries.length) {
        // v1.4.9 林墨（NG empty-state 美化）：把技术性诊断文案藏进 <details>，正常用户只看到鼓励文案 + CTA
        const tipText = totalCandidates === 0
          ? '榜单还空空荡荡，做第一个上榜的人吧！'
          : '其他人还没开始答题，等你冲到第一！';
        list.innerHTML = `<li class="empty pp-empty-state" style="list-style:none;padding:36px 20px;text-align:center">
          <div class="empty-emoji" style="font-size:56px;line-height:1;margin-bottom:12px" aria-hidden="true">🏆</div>
          <h3 style="margin:0 0 8px 0;font-size:18px;color:var(--pp-text,#1f2937)">暂无排行数据</h3>
          <p style="margin:0 0 18px 0;font-size:13px;color:#6b7280">${escapeHtml(tipText)}<br>去回答几道题，你的名字就会出现在这里！</p>
          <button type="button" class="btn btn-primary" id="lbEmptyGoQuiz" style="padding:10px 22px;font-size:14px">🚀 立即去答题</button>
          <details style="margin-top:18px;font-size:11px;color:#9ca3af">
            <summary style="cursor:pointer;user-select:none">诊断信息</summary>
            <div style="margin-top:6px">候选用户数：${totalCandidates} | 你的排名：${myRank || 'N/A'}</div>
          </details>
        </li>`;
        const goBtn = $r('#lbEmptyGoQuiz');
        if (goBtn) goBtn.onclick = () => {
          // 优先去知识天梯答题 tab；若已在天梯则切到 quiz sub-tab
          try {
            if (state.view === 'knowledge-ladder') {
              state._klTab = 'quiz';
              _klRenderTabContent('quiz');
              // 顺手把按钮 active 切回 quiz
              document.querySelectorAll('.knowledge-ladder-tab').forEach(b => {
                const on = b.dataset.klTab === 'quiz';
                b.classList.toggle('active', on);
                b.setAttribute('aria-selected', String(on));
              });
            } else {
              state.view = 'training';
              renderViews();
            }
          } catch (_) { /* noop */ }
        };
      } else {
        list.innerHTML = displayEntries.slice(0, 100).map((e, idx) => {
          const rank = e.rank || idx + 1;
          const isMe = String(e.userId || e.id) === String(state.user?.id);
          return `<li class="leaderboard-row${isMe ? ' is-me' : ''}">${leaderboardRowHtml({ ...e, rank }, false)}</li>`;
        }).join('');
      }
    } catch (err) {
      // v1.4.9 林墨：root-scoped 取节点防止同 id 撞车
      const myRankElErr = $r('#leaderboardMyRank');
      const listErr = $r('#leaderboardList');
      if (myRankElErr) myRankElErr.innerHTML = '';
      if (listErr) listErr.innerHTML = `<li class="empty" style="color:var(--pp-danger)">排行榜加载失败：${escapeHtml(err.message || '')}</li>`;
    }
  };

  root.querySelectorAll('.lb-period-tab').forEach(t => {
    t.onclick = () => {
      const p = t.dataset.period;
      if (p === curPeriod) return;
      curPeriod = p; state._lbPeriod = p;
      root.querySelectorAll('.lb-period-tab').forEach(b => {
        const on = b.dataset.period === p;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', String(on));
      });
      loadData();
    };
  });

  // v1.3.46 叶澜：scope tab 切换
  root.querySelectorAll('.lb-scope-tab').forEach(t => {
    t.onclick = () => {
      if (t.hasAttribute('disabled')) return;
      const s = t.dataset.scope;
      if (s === curScope) return;
      if (s === 'class' && isStudent && !myClassId) {
        try { window.ppToast('你尚未加入任何班级', 'warn'); } catch {}
        return;
      }
      curScope = s; state._lbScope = s;
      root.querySelectorAll('.lb-scope-tab').forEach(b => {
        const on = b.dataset.scope === s;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', String(on));
      });
      loadData();
    };
  });

  await loadData();
}

function leaderboardRowHtml(e, isFloating) {
  const rank = Number(e.rank) || 0;
  const rankCls = rank === 1 ? 'rank-gold' : rank === 2 ? 'rank-silver' : rank === 3 ? 'rank-bronze' : '';
  // v1.4.9 林墨（第 20 坑字段名契约）：后端 leaderboard pickEntry 返回 avatar 是 numeric id
  //   （safeNumber(user.avatarId, 1)），不是 URL；老代码当字符串 URL 用，导致 <img src="1">
  //   404 后 onerror 隐藏，看上去没头像。统一：是数字 → 拼 /assets/avatars/<id>.png；是字符串
  //   且包含 '/' → 当 URL 用；否则回退到 e.avatarId 拼路径。
  let avatarSrc = '';
  if (typeof e.avatar === 'string' && e.avatar.includes('/')) avatarSrc = e.avatar;
  else if (e.avatar != null && e.avatar !== '') avatarSrc = `/assets/avatars/${e.avatar}.png`;
  else if (e.avatarId) avatarSrc = `/assets/avatars/${e.avatarId}.png`;
  const meta = [e.schoolName || e.school, e.grade, e.className].filter(Boolean).join(' · ') || '-';
  // v1.4.9 林墨（第 20 坑）：后端返 totalAnswered（累计答题数），前端老 code 找 questionsAnswered/
  //   answered 都是 undefined，永远显 "0 题"。补 totalAnswered / correctAnswered。
  const answered = e.totalAnswered ?? e.questionsAnswered ?? e.answered ?? e.correctAnswered ?? 0;
  const displayName = e.displayName || e.name || e.username || '匿名学员';
  return `<div class="leaderboard-row-inner${isFloating ? ' floating' : ''}">
    <div class="leaderboard-rank ${rankCls}">${rank ? '#' + rank : '—'}</div>
    <div class="leaderboard-avatar">${avatarSrc ? `<img src="${escapeAttr(avatarSrc)}" alt="" data-img-error-action="hide">` : '<span aria-hidden="true">👤</span>'}</div>
    <div class="leaderboard-user">
      <b>${escapeHtml(displayName)}${isFloating ? '（你）' : ''}</b>
      <small>${escapeHtml(meta)}</small>
    </div>
    <div class="leaderboard-score">
      <b>${escapeHtml(String(e.totalScore ?? e.score ?? 0))}</b>
      <small>${escapeHtml(String(answered))} 题</small>
    </div>
  </div>`;
}

// =========================================================================
// v1.3.0 DeepSeek 知识天梯前端（柯林 / 2026-05-24）
// 后端契约：沈喆 (server/routes/knowledge-ladder.mjs)
//   GET  /api/knowledge-ladder/status  → { isOpen, nextOpenAt, currentProgress, totalQuestions, history }
//   POST /api/knowledge-ladder/next    → { question:{ id, prompt, choices[4], knowledgePoint } }
//   POST /api/knowledge-ladder/answer  → { correct, explanation, rewards:{ exp, equipment? } }
// 业务规则见 docs/ADR-deepseek-knowledge-ladder-2026-05-24.md
// 范围声明：本块仅涉及 #knowledgeLadderView，不修改叶澜的装备栏 / 排行榜代码。
// =========================================================================

// 倒计时缓存（避免每秒 reflow 整个 view，仅更新 #klCountdown）
let _klCountdownTimer = null;
function _klClearCountdown() {
  if (_klCountdownTimer) { try { clearInterval(_klCountdownTimer); } catch {} _klCountdownTimer = null; }
}

function _klFormatCountdown(targetMs) {
  const ms = Math.max(0, targetMs - Date.now());
  const days = Math.floor(ms / 86400000);
  const hours = Math.floor((ms % 86400000) / 3600000);
  const minutes = Math.floor((ms % 3600000) / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  if (days > 0) return `距下次开放还有 ${days} 天 ${hours} 小时`;
  if (hours > 0) return `距下次开放还有 ${hours} 小时 ${minutes} 分`;
  return `距下次开放还有 ${minutes} 分 ${seconds} 秒`;
}

async function renderKnowledgeLadder() {
  const root = $('#knowledgeLadderView');
  if (!root) return;
  _klClearCountdown();
  // v1.3.2 (2026-05-24)：知识天梯整合 tabs（答题/排行榜/我的记录），排行榜从独立入口挪进来
  if (!state._klTab) state._klTab = 'quiz';
  const curTab = state._klTab;
  root.innerHTML = `<div class="card knowledge-ladder-card">
    <header class="kl-header">
      <div>
        <h1 class="kl-title">🏆 知识天梯</h1>
        <p class="kl-subtitle">每周六开放 · AI 智能命题 · 答对掉落稀有装备</p>
      </div>
      <button type="button" class="btn-membership-entry" data-app-action="open-membership" title="开通会员解锁更多每日答题">
        <span class="icon" aria-hidden="true">👑</span><span>会员中心</span>
      </button>
    </header>
    <nav class="knowledge-ladder-tabs" role="tablist" aria-label="天梯子页">
      <button type="button" class="knowledge-ladder-tab${curTab==='quiz'?' active':''}" data-kl-tab="quiz" role="tab" aria-selected="${curTab==='quiz'}">📝 答题</button>
      <button type="button" class="knowledge-ladder-tab${curTab==='leaderboard'?' active':''}" data-kl-tab="leaderboard" role="tab" aria-selected="${curTab==='leaderboard'}">🏅 排行榜</button>
      <button type="button" class="knowledge-ladder-tab${curTab==='history'?' active':''}" data-kl-tab="history" role="tab" aria-selected="${curTab==='history'}">📜 我的记录</button>
    </nav>
    <div id="klTabContent" class="kl-tab-content"><div class="kl-loading">加载中...</div></div>
  </div>`;

  // tab 切换：仅切 content，不重渲整 view（保留按钮状态/已加载数据）
  root.querySelectorAll('.knowledge-ladder-tab').forEach(t => {
    t.onclick = () => {
      const tab = t.dataset.klTab;
      if (tab === state._klTab) return;
      state._klTab = tab;
      root.querySelectorAll('.knowledge-ladder-tab').forEach(b => {
        const on = b.dataset.klTab === tab;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', String(on));
      });
      _klClearCountdown();
      _klRenderTabContent(tab);
    };
  });

  await _klRenderTabContent(curTab);
}

// v1.3.2：天梯 tab 内容渲染（答题/排行榜/我的记录）
async function _klRenderTabContent(tab) {
  const content = $('#klTabContent');
  if (!content) return;

  if (tab === 'leaderboard') {
    // v1.4.9 林墨（NG P0 排行榜不显示 真根因修）：sub-tab 容器换成 #leaderboardViewSub，
    // 避免和 index.html 的同 id 死副本撞车（querySelector 只返第一个）。
    content.innerHTML = `<div id="leaderboardViewSub" class="kl-sub-leaderboard"></div>`;
    try { await renderLeaderboard('#leaderboardViewSub'); } catch (e) { content.innerHTML = `<div class="kl-error">排行榜加载失败：${escapeHtml(e.message || '')}</div>`; }
    return;
  }

  if (tab === 'history') {
    // 我的记录：复用 /status 的 history
    content.innerHTML = `<div class="kl-loading">记录加载中...</div>`;
    try {
      const status = await api('/api/knowledge-ladder/status', { __silent: true });
      const history = Array.isArray(status.history) ? status.history : [];
      const total = Number(status.totalQuestions) || 10;
      content.innerHTML = `<div class="kl-history-card">
        <h2 class="kl-history-title">我的天梯记录</h2>
        ${history.length ? `<ul class="kl-history-list">
          ${history.slice(0, 30).map(h => `<li class="kl-history-item">
            <span class="kl-history-date">${escapeHtml(h.date || h.at || '')}</span>
            <span class="kl-history-score">${escapeHtml(String(h.correct ?? 0))} / ${escapeHtml(String(h.total ?? total))} 题</span>
            <span class="kl-history-exp">+${escapeHtml(String(h.exp ?? 0))} EXP</span>
          </li>`).join('')}
        </ul>` : '<p class="kl-history-empty">还没有挑战记录，等周六首战。</p>'}
      </div>`;
    } catch (err) {
      content.innerHTML = `<div class="kl-error" style="color:var(--pp-danger)">记录加载失败：${escapeHtml(err.message || '')}</div>`;
    }
    return;
  }

  // tab === 'quiz'：默认答题入口（原 status + start 流程）
  content.innerHTML = `<div id="klStatusBox" class="kl-status-box"><div class="kl-loading">加载中...</div></div>`;
  let status;
  try {
    status = await api('/api/knowledge-ladder/status', { __silent: true });
    // v1.7.1 许斌：每次拉到 status 即写回全局缓存（单一真相），答题/返回海岸图共用同一份。
    if (status && typeof status === 'object') state.klStatusCache = status;
  } catch (err) {
    $('#klStatusBox').innerHTML = `<div class="kl-error" style="color:var(--pp-danger)">天梯模块暂未上线或加载失败：${escapeHtml(err.message || '')}</div>`;
    return;
  }
  _klRenderQuizStatus(status);
}

// 答题 tab 的 status 渲染（抽出来给 _klRenderTabContent 调）
function _klRenderQuizStatus(status) {

  const isOpen = !!status.isOpen;
  const nextOpenMs = status.nextOpenAt ? new Date(status.nextOpenAt).getTime() : 0;
  const history = Array.isArray(status.history) ? status.history : [];
  const progress = Number(status.currentProgress) || 0;
  const total = Number(status.totalQuestions) || 10;

  if (!isOpen) {
    // 平日：倒计时 + 历史成绩
    const countdownText = nextOpenMs ? _klFormatCountdown(nextOpenMs) : '下次开放时间未定';
    $('#klStatusBox').innerHTML = `
      <div class="kl-closed">
        <div class="kl-countdown-row">
          <span class="kl-icon" aria-hidden="true">⏳</span>
          <span id="klCountdown" class="kl-countdown">${escapeHtml(countdownText)}</span>
        </div>
        <p class="kl-tip">天梯仅在每周六开放，认真训练随时准备出征。</p>
        ${history.length ? `
          <h3 class="kl-history-title">历史成绩</h3>
          <ul class="kl-history-list">
            ${history.slice(0, 10).map(h => `<li class="kl-history-item">
              <span class="kl-history-date">${escapeHtml(h.date || h.at || '')}</span>
              <span class="kl-history-score">${escapeHtml(String(h.correct ?? 0))} / ${escapeHtml(String(h.total ?? total))} 题</span>
              <span class="kl-history-exp">+${escapeHtml(String(h.exp ?? 0))} EXP</span>
            </li>`).join('')}
          </ul>` : '<p class="kl-history-empty">还没有历史成绩，等周六首战。</p>'}
      </div>`;
    // 每秒刷倒计时（仅当目标时间有效时）
    if (nextOpenMs) {
      _klCountdownTimer = setInterval(() => {
        const el = $('#klCountdown');
        if (!el || state.view !== 'knowledge-ladder') { _klClearCountdown(); return; }
        el.textContent = _klFormatCountdown(nextOpenMs);
        if (Date.now() >= nextOpenMs) { _klClearCountdown(); renderKnowledgeLadder(); }
      }, 1000);
    }
    return;
  }

  // 周六：B 方案 7 海岸卡片入口（叶澜+许斌 / 2026-05-24 v1.3.36）
  // NG 拍板：math/english/chinese/science/logic/history/geography 各自独立海岸，
  // 独立进度 50 题 / 独立掉落条 / 独立答题入口。后端 bySubject 字段由沈喆+林墨落码。
  // v1.3.40 (NG 反馈)：状态机 klMode = 'coast-map' | 'in-quest'
  //   coast-map：渲染 7 海岸 grid（默认）；in-quest：隐藏 grid，渲染答题专注模式 + 返回按钮
  //   不点返回 = 7 海岸 grid 隐藏 → 用户只能继续答下一题（天然实现「不返回就继续下一题」）
  if (!state.klMode) state.klMode = 'coast-map';
  const bySubject = (status && typeof status.bySubject === 'object' && status.bySubject) ? status.bySubject : {};
  const COAST_TOTAL = 50;
  const DROP_EVERY = 10;
  const tierBadge = `<span class="kl-tier-badge kl-tier-${escapeAttr(status.tier || 'free')}" title="会员等级">${status.tier === 'v3' ? '👑 V3' : status.tier === 'v2' ? '🥈 V2' : status.tier === 'v1' ? '🥉 V1' : '🆓 免费'}</span>`;
  const dailyInfo = (Number.isFinite(Number(status.dailyLimit)) && Number.isFinite(Number(status.dailyUsed)))
    ? `<span class="kl-daily-usage" title="所有海岸共享的每日答题额度">今日 ${escapeHtml(String(status.dailyUsed))} / ${escapeHtml(String(status.dailyLimit))} 题（所有海岸共享）</span>`
    : '';

  // v1.3.40：in-quest 模式 → 不渲染 7 海岸 grid，只渲染答题专注模式
  // 答题界面渲染 + #klQuestionBox 由 loadKnowledgeLadderNext / renderKnowledgeLadderQuestion 填充
  if (state.klMode === 'in-quest' && state.klCurrentSubject) {
    // v1.8 许斌（NG：海岸详情顶部"47 / 50"是误导）：原 in-quest hero 渲染过一个单海岸进度条，
    //   total 写死 COAST_TOTAL=50，既不跟会员档、也和"所有海岸共享每日额度"的真规则冲突。
    //   已删除该单海岸进度条；进度统一由下方 ${dailyInfo}「今日 X / 上限 N（所有海岸共享）」表达
    //   （唯一口径）。因此这里不再需要 bySubject / prog / t / pct。
    const subj = state.klCurrentSubject;
    const subjLabel = subjectLabel(subj);
    const subjEmoji = subjectEmoji(subj);
    $('#klStatusBox').innerHTML = `
      <div class="kl-quest-mode">
        <div class="kl-quest-hero">
          <button type="button" class="kl-coast-back-btn kl-quest-back" data-app-action="kl-back" title="返回海岸地图">← 返回海岸地图</button>
          <div class="kl-quest-hero-main">
            <span class="kl-quest-emoji" aria-hidden="true">${subjEmoji}</span>
            <div class="kl-quest-hero-text">
              <h2 class="kl-quest-title">${escapeHtml(subjLabel)}海岸</h2>
            </div>
            ${tierBadge}
          </div>
          ${dailyInfo}
        </div>
        <div id="klQuestionBox" class="kl-question-box kl-question-box-focus"></div>
      </div>`;
    return;
  }

  // coast-map 模式（默认）：渲染 7 海岸 grid
  state.klCurrentSubject = null;  // 回到海岸地图清掉「已选海岸」

  // v1.7.2 许斌 件2：海岸卡片用后端按年级返回的 coasts:[{key,label}]，不再写死 SUBJECTS。
  // 后端已按 status.grade 过滤（小学不出现物理化学）。兜底：coasts 缺失时回落老 7 学科。
  const coasts = (Array.isArray(status.coasts) && status.coasts.length)
    ? status.coasts
    : SUBJECTS.map(k => ({ key: k, label: subjectLabel(k) }));
  const coastKeys = coasts.map(c => c.key);
  const coastCardsHtml = coasts.map(coast => {
    const subj = coast.key;
    const s = bySubject[subj] || {};
    const prog = Math.max(0, Number(s.progress) || 0);
    const t = Number(s.total) || COAST_TOTAL;
    const todayAns = Math.max(0, Number(s.todayAnswered) || 0);
    const drop = Math.max(0, Number(s.dropCounter) || 0);
    const dropRemain = Math.max(0, DROP_EVERY - (drop % DROP_EVERY));
    const cleared = prog >= t;
    const pct = Math.min(100, Math.round(prog / Math.max(1, t) * 100));
    const label = coast.label || subjectLabel(subj);
    const emoji = subjectEmoji(subj);
    return `<button type="button" class="kl-coast-card${cleared ? ' kl-coast-cleared' : ''}" data-coast-subject="${escapeAttr(subj)}" title="${escapeAttr(label + '海岸')}">
      <div class="kl-coast-head">
        <span class="kl-coast-emoji" aria-hidden="true">${emoji}</span>
        <span class="kl-coast-name">${escapeHtml(label)}海岸</span>
        ${cleared ? '<span class="kl-coast-cleared-badge" aria-label="已通关">✅ 通关</span>' : ''}
      </div>
      <div class="kl-coast-meta">
        <span class="kl-coast-today">本海岸累计答 <b>${prog}</b> 题</span>
      </div>
      <div class="kl-coast-drop">⚔️ 距下次掉落 <b>${dropRemain}</b> 题</div>
      <div class="kl-coast-cta">${cleared ? '✅ 已通关 · 仍可继续作答 →' : '每日答题额度所有海岸共享 · 进入 →'}</div>
    </button>`;
  }).join('');

  $('#klStatusBox').innerHTML = `
    <div class="kl-open kl-coast-map">
      <div class="kl-coast-header-row">
        <h2 class="kl-coast-title">🌊 选择一座海岸启航</h2>
        ${tierBadge}
        ${dailyInfo}
      </div>
      <p class="kl-tip-sub">所有海岸共享每日答题额度（按会员档：免费 10 / V1 50 / V2 100 / V3 300 题），随意选择海岸作答 · 每 10 题掉落一件装备（普通 60% / 良品 25% / 稀有 10% / 史诗 4% / 传说 1%）</p>
      <div class="kl-coast-grid">${coastCardsHtml}</div>
    </div>
    <div id="klQuestionBox" class="kl-question-box"></div>`;

  // 绑定 7 张海岸卡片点击 → 切到 in-quest 模式 → 重渲染（隐藏 grid + 显示答题专注）→ 拉题
  // v1.3.40：klMode='in-quest' 三步连贯（setMode → renderKnowledgeLadder → loadKnowledgeLadderNext）
  $('#klStatusBox').querySelectorAll('.kl-coast-card').forEach(card => {
    card.onclick = async () => {
      const subj = card.dataset.coastSubject;
      if (!coastKeys.includes(subj)) return;
      // v1.3.42 张策 PM hotfix（NG："启航后还显示海岸，为什么不做"）：
      // 加双保险 — 立刻 display:none 隐藏 grid + 提示"启航中"，
      // 即使后续 renderKnowledgeLadder / loadNext 异步链断掉，grid 也已物理隐藏。
      const gridEl = $('.kl-coast-grid');
      const mapEl = $('.kl-coast-map');
      if (gridEl) gridEl.style.display = 'none';
      if (mapEl) mapEl.style.display = 'none';
      // 同时给 #klStatusBox 加一个 loading hero 占位，避免视觉空白
      const statusBox = $('#klStatusBox');
      if (statusBox) statusBox.innerHTML = `<div class="kl-quest-mode"><div class="kl-quest-hero"><div class="kl-quest-hero-main"><span class="kl-quest-emoji">${subjectEmoji(subj)}</span><h2 class="kl-quest-title">${escapeHtml(subjectLabel(subj))}海岸 · 启航中…</h2></div></div><div id="klQuestionBox" class="kl-question-box kl-question-box-focus"><div class="kl-loading">出题中…</div></div></div>`;
      state.klCurrentSubject = subj;
      state.klMode = 'in-quest';
      try {
        await renderKnowledgeLadder();  // 重渲染整段 → 渲染答题 hero（含"返回海岸地图"按钮）
      } catch (e) {
        console.error('[kl-coast-launch] renderKnowledgeLadder fail:', e);
      }
      loadKnowledgeLadderNext();
    };
  });
}

// v1.3.40：从答题专注模式返回海岸地图（NG 反馈核心功能）
async function klBackToCoastMap() {
  state.klMode = 'coast-map';
  state.klCurrentSubject = null;
  await renderKnowledgeLadder();
}
try { window.klBackToCoastMap = klBackToCoastMap; } catch {}

// v1.3.40：仅刷新 in-quest hero 进度条（不重建 #klQuestionBox，避免冲掉反馈/下一题按钮）
// v1.7.1 许斌（NG：答题后进度数字要立即 +1，返回海岸图也要是新值）：
//   1) 拉一次 /status 写回 state.klStatusCache（全局缓存，单一真相），不只是改 DOM；
//   2) 同步更新当前可见的 in-quest hero 进度条 DOM；
//   3) coast-map 海岸卡片渲染优先吃 state.klStatusCache → 返回海岸图即时是新值，不等下一次 fetch。
async function _klRefreshQuestProgress() {
  // 即使不在 in-quest（例如用户已点返回的边界竞态），也要把最新 status 写回缓存，
  // 这样 renderKnowledgeLadder 渲染海岸卡片时拿到的是最新进度。
  try {
    const status = await api('/api/knowledge-ladder/status', { __silent: true });
    if (status && typeof status === 'object') state.klStatusCache = status;
    // v1.7.2 许斌（NG："今日 X/300"答题后不实时更新）：刷新所有"今日已答额度"badge。
    // 这是所有海岸共享的每日总额，答题后立即同步。
    if (status && Number.isFinite(Number(status.dailyUsed)) && Number.isFinite(Number(status.dailyLimit))) {
      document.querySelectorAll('.kl-daily-usage').forEach(el => {
        el.textContent = `今日 ${status.dailyUsed} / ${status.dailyLimit} 题（所有海岸共享）`;
      });
    }
    // v1.8 许斌：单海岸进度条已删（见 _klRenderQuizStatus in-quest 分支）。进度唯一口径是上面的
    //   .kl-daily-usage 全局共享额度 badge，已在本函数顶部刷新。不再更新任何 .kl-quest-progress-* DOM。
  } catch (e) { /* 静默失败 */ }
}

async function loadKnowledgeLadderNext() {
  const box = $('#klQuestionBox');
  if (!box) return;
  // B 方案（v1.3.36）：subject 必传，缺失提示用户回海岸地图重选
  const subject = state.klCurrentSubject;
  // v1.7.2 许斌（NG P0 学科细分：体育与健康等新学科海岸进去报"请先选择海岸"）：
  // 原白名单写死老 7 学科，新学科 key（pe/physics/philosophy...）不在内被误拦。
  // 改用 taxonomy 单一真相 SUBJECT_DEFS 校验——所有已定义学科 key 都合法。
  const isValidSubject = subject && (SUBJECT_DEFS[subject] || ['math','english','chinese','science','logic','history','geography'].includes(subject));
  if (!isValidSubject) {
    box.innerHTML = `<div class="kl-error" style="background:#fef2f2;border:1px solid #fecaca;padding:20px;border-radius:10px;text-align:center">
      <div style="font-size:28px;margin-bottom:8px">🌊</div>
      <div style="font-weight:700;color:#dc2626;margin-bottom:6px">请先选择一座海岸</div>
      <div style="color:#7f1d1d;font-size:13px;margin-bottom:14px">还没选海岸就开始答题，请先回到海岸地图选 1 个学科。</div>
      <button type="button" class="primary" data-app-action="kl-back" style="padding:8px 20px">返回海岸地图</button>
    </div>`;
    if (window.ppToast) window.ppToast('请先选择一座海岸', 'warn');
    return;
  }
  // 张策 PM 第 29 轮（NG: 下一题点完后"开始答题"按钮要禁用 + 渐变闪烁提醒等待）：
  // 防重复点击 + 强视觉反馈
  const startBtn = $('#klStartBtn');
  const nextBtn = $('#klNextBtn');
  if (startBtn) {
    startBtn.disabled = true;
    startBtn.classList.add('kl-btn-waiting');  // 加渐变闪烁动画
    startBtn.textContent = '⏳ AI 出题中，请稍候...';
  }
  if (nextBtn) {
    nextBtn.disabled = true;
    nextBtn.classList.add('kl-btn-waiting');
    nextBtn.textContent = '⏳ 出题中...';
  }
  const subjLabelText = subjectLabel(subject);
  // v1.3.40：面包屑/海岸标题已在 _klRenderQuizStatus 的 in-quest hero 区显示，这里只渲 loading
  box.innerHTML = `
    <div class="kl-loading" style="text-align:center;padding:40px 20px;background:linear-gradient(135deg,#f0f9ff,#dbeafe,#fef3c7,#dbeafe);background-size:300% 300%;animation:klGradient 2s ease infinite;border-radius:12px;font-size:15px;color:#1e40af;">
      <div style="font-size:32px;margin-bottom:12px;animation:klSpin 1.2s linear infinite;display:inline-block">⏳</div>
      <div style="font-weight:700;margin-bottom:6px">AI 正在出题（${escapeHtml(subjLabelText)}）...</div>
      <div style="font-size:13px;color:#6b7280">大约需要 3-10 秒，请耐心等待，不要重复点击</div>
    </div>`;
  try {
    const r = await api('/api/knowledge-ladder/next', { method: 'POST', body: JSON.stringify({ subject }) });
    // 张策 PM hotfix 2026-05-24：后端 publicQuestion 返回顶层平铺 {id, question, prompt, choices, ...}
    // 原代码 const q = r?.question || r 会取到 r.question = 题面字符串 → q.choices=undefined → 走"本周完成"假告警。
    // 正确：优先用 r 整体（含 choices）；兼容嵌套 {question: {...}} 旧契约。
    const q = (r && Array.isArray(r.choices)) ? r : (r?.question && Array.isArray(r.question.choices) ? r.question : r);
    if (!q || !Array.isArray(q.choices) || q.choices.length < 2) {
      box.innerHTML = `<div class="kl-end">⚠️ 服务端返回的题目格式不完整（缺 choices）：<br><code style="font-size:11px;color:#999;display:block;margin-top:6px;word-break:break-all">${escapeHtml(JSON.stringify(r).slice(0, 300))}</code></div>`;
      return;
    }
    // v1.3.53 许斌（治本闭环 A）：把后端沈喆 v1.3.51 返回的 fingerprint+answerToken 三件套缓存到
    // state（而非 DOM 属性 → 防 XSS / 防 admin 通过 inspector 看到 token），/answer 提交时一并回传，
    // 让沈喆的防线 2（fingerprint 反查）+ 防线 3（HMAC stateless）真正可达。
    // 老题（fingerprint 列未回填）后端会缺这两个字段 → 不存，自然 fallback 防线 1，向后兼容。
    state.klCurrentQuestion = {
      id: q.id,
      fingerprint: q.fingerprint || null,
      answerToken: q.answerToken || null
    };
    renderKnowledgeLadderQuestion(q);
  } catch (err) {
    // v1.3.2：日上限/会员限制 → 提示升级会员
    const msg = String(err.message || '');
    const isLimit = /上限|limit|额度|quota|membership|会员/i.test(msg);
    if (isLimit) {
      box.innerHTML = `<div class="kl-membership-cta">
        <div class="kl-membership-icon" aria-hidden="true">👑</div>
        <h3>今日答题已达上限</h3>
        <p style="color:var(--pp-muted)">${escapeHtml(msg)}</p>
        <p>开通会员可解锁更多每日题目 + 专属装备 + 更高 EXP 加成。</p>
        <button type="button" class="primary btn-membership-upgrade" data-app-action="open-membership">立即升级会员</button>
      </div>`;
    } else {
      // 张策 PM 第 25 轮：出题失败给重试按钮，不要让用户卡死
      box.innerHTML = `<div class="kl-error" style="background:#fef2f2;border:1px solid #fecaca;padding:20px;border-radius:10px;text-align:center">
        <div style="font-size:28px;margin-bottom:8px">⚠️</div>
        <div style="font-weight:700;color:#dc2626;margin-bottom:6px">出题失败</div>
        <div style="color:#7f1d1d;font-size:13px;margin-bottom:14px">${escapeHtml(msg)}</div>
        <button type="button" class="primary" data-app-action="kl-next" style="padding:8px 20px">重试</button>
      </div>`;
    }
  } finally {
    // 张策 PM 第 29 轮：恢复按钮状态 + 取消渐变闪烁动画
    const sb = $('#klStartBtn');
    if (sb) {
      sb.disabled = false;
      sb.classList.remove('kl-btn-waiting');
      sb.textContent = '开始答题';
    }
    const nb = $('#klNextBtn');
    if (nb) {
      nb.disabled = false;
      nb.classList.remove('kl-btn-waiting');
      nb.textContent = '下一题';
    }
  }
}

function renderKnowledgeLadderQuestion(q) {
  const box = $('#klQuestionBox');
  if (!box) return;
  // v1.3.40：hero (海岸标题+进度条+返回按钮) 已在 _klRenderQuizStatus 的 in-quest 分支渲染，
  // 这里只渲题目卡片本体（不再重复面包屑），保持答题专注模式视觉极简。
  const curSubj = state.klCurrentSubject || q.subject || '';
  const subjLabelText = curSubj ? subjectLabel(curSubj) : (q.subject || '综合');
  // 张策 PM hotfix 2026-05-24：data-choice 必须是 'A'|'B'|'C'|'D' 字母（后端 judgeAnswer 严格校验），
  // 原代码写成了选项内容字符串 → 后端 400 "questionId / choice 必填且 choice ∈ {A,B,C,D}"。
  box.innerHTML = `
    <div class="kl-question-card" data-qid="${escapeAttr(String(q.id || ''))}">
      <div class="kl-question-meta">
        <span class="kl-question-subject">${escapeHtml(subjLabelText)}</span>
        ${q.difficulty ? `<span class="kl-question-difficulty">难度 ${escapeHtml(String(q.difficulty))}/5</span>` : ''}
        ${q.grade ? `<span class="kl-question-grade">G${escapeHtml(String(q.grade))}</span>` : ''}
      </div>
      <h3 class="kl-q-prompt">${escapeHtml(q.prompt || q.question || '')}</h3>
      <div class="kl-q-choices" role="radiogroup">
        ${q.choices.map((c, i) => {
          const letter = String.fromCharCode(65 + i);
          return `<button type="button" class="kl-q-choice" data-idx="${i}" data-choice="${letter}">
            <span class="kl-q-choice-letter">${letter}</span>
            <span class="kl-q-choice-text">${escapeHtml(String(c))}</span>
          </button>`;
        }).join('')}
      </div>
      <div id="klFeedback" class="kl-feedback hide"></div>
    </div>`;
  box.querySelectorAll('.kl-q-choice').forEach(b => {
    b.onclick = () => submitKnowledgeLadderAnswer(q, b.dataset.choice, b);
  });
}

async function submitKnowledgeLadderAnswer(q, choice, clickedBtn) {
  const box = $('#klQuestionBox');
  if (!box) return;
  // 张策 PM 2026-05-24 第 12 轮：debug — 如果 q.id 缺，直接 toast 告知（不要让用户看到含糊错误）
  console.log('[kl-submit]', { qid: q?.id, choice, qKeys: Object.keys(q || {}) });
  if (!q?.id) {
    box.querySelectorAll('.kl-q-choice').forEach(b => { b.disabled = false; });
    if (window.ppToast) window.ppToast(`前端 bug：题目缺 id 字段（q keys: ${Object.keys(q || {}).join(',')}），请截图给开发`, 'error', 5000);
    return;
  }
  if (!['A','B','C','D'].includes(String(choice).toUpperCase())) {
    box.querySelectorAll('.kl-q-choice').forEach(b => { b.disabled = false; });
    if (window.ppToast) window.ppToast(`前端 bug：choice 不是 A/B/C/D（实际 "${choice}"），请截图给开发`, 'error', 5000);
    return;
  }
  // disable all
  box.querySelectorAll('.kl-q-choice').forEach(b => { b.disabled = true; });
  if (clickedBtn) clickedBtn.classList.add('kl-q-choice-selected');
  try {
    // v1.3.53 许斌（治本闭环 A）：补传 fingerprint+answerToken 三件套 → 沈喆 v1.3.51 防线 2/3 可达。
    // 优先取 state.klCurrentQuestion（loadKnowledgeLadderNext 缓存），缺则降级到 q（兜底，旧题/老路径）。
    const cur = state.klCurrentQuestion || {};
    const fingerprint = cur.fingerprint || q.fingerprint || null;
    const answerToken = cur.answerToken || q.answerToken || null;
    const body = { questionId: q.id, choice: String(choice).toUpperCase() };
    if (fingerprint) body.fingerprint = fingerprint;
    if (answerToken) body.answerToken = answerToken;
    const r = await api('/api/knowledge-ladder/answer', { method: 'POST', body: JSON.stringify(body), __silent: true });
    const correct = !!r.correct;
    // v1.8 NG：天梯答对满 100 题奖 1 金币时，播 combo 音效（比普通答对更隆重）；否则正常 correct/error。
    const gotCoin = Number(r.coinReward) > 0;
    playSfx(gotCoin ? 'combo' : (correct ? 'correct' : 'error')); // 知识天梯答题音效（句乐部）
    if (gotCoin) { try { window.ppToast('🪙 答对满 100 题，获得 1 金币！', 'success'); } catch {} }
    const explanation = r.explanation || '';
    const rewards = r.rewards || {};
    const fb = $('#klFeedback');
    fb.classList.remove('hide');
    fb.classList.add(correct ? 'kl-fb-correct' : 'kl-fb-wrong');
    fb.innerHTML = `
      <div class="kl-fb-head">${correct ? '✅ 答对了！' : '❌ 答错了'}</div>
      ${explanation ? `<div class="kl-fb-explain">${escapeHtml(explanation)}</div>` : ''}
      ${rewards.exp ? `<div class="kl-fb-reward">+${escapeHtml(String(rewards.exp))} EXP（1.5× 加成）</div>` : ''}
      ${gotCoin ? `<div class="kl-fb-reward" style="color:#b45309;font-weight:700">🪙 答对满 100 题 +1 金币（共 ${escapeHtml(String(r.coins ?? ''))}）</div>` : ''}
      <div class="kl-fb-actions">
        <button type="button" id="klNextBtn" class="primary">下一题 →</button>
        <button type="button" id="klBackBtn" class="kl-coast-back-btn">← 返回海岸地图</button>
      </div>`;
    // 装备掉落动画（每 10 题或后端返回 equipment 时弹）
    if (rewards.equipment) {
      try { showKnowledgeLadderEquipmentToast(rewards.equipment); } catch (e) { console.warn('[kl-equipment-toast] failed:', e); }
    }
    // v1.3.40：答题后只刷 hero 区进度条（不再 renderKnowledgeLadder() 整段重渲，避免把答题界面冲掉）
    // klMode='in-quest' 状态下 1.5s 后重渲会重建 #klQuestionBox 把反馈/下一题按钮清空 → 用户失去操作入口。
    // 改成：拉一次 status 单独更新 hero 进度条。
    // v1.7.1 许斌（NG：答题后不论对错进度立即 +1，返回海岸图也即时新值）：
    //   ① 先乐观本地 +1 把可见 hero 数字立刻顶上去（不等网络），用户瞬间看到进度变化；
    //   ② 立即（不再等 800ms）拉 /status 写回 state.klStatusCache 校准为后端真值（后端不论对错都 +1）；
    //   ③ 缓存被更新后，klBackToCoastMap → renderKnowledgeLadder 渲染海岸卡片即吃到最新进度。
    // v1.8 许斌：单海岸 hero 进度条已删（见 _klRenderQuizStatus in-quest 分支），
    //   原"乐观本地 +1"操作的 .kl-quest-progress-* DOM 已不存在，整段移除。
    //   进度唯一口径 = 全局共享每日额度 badge，由 _klRefreshQuestProgress() 拉 /status 后立即刷新。
    _klRefreshQuestProgress();
    $('#klNextBtn').onclick = () => loadKnowledgeLadderNext();
    $('#klBackBtn').onclick = () => klBackToCoastMap();
    // v1.3.53 许斌（治本闭环 A）：答题成功（200）后清 state.klCurrentQuestion，避免下一题串数据
    // （上一题的 fingerprint/answerToken 漏带到下一题会被后端 HMAC 验签拒掉）。
    state.klCurrentQuestion = null;
  } catch (err) {
    // v1.3.53 许斌（治本闭环 A）：把后端 v1.3.51/v1.3.53 防线错误码翻译成用户能看懂的中文 toast。
    // 颜色区分由 ppToast type 控制（叶澜 v1.3.53 改 CSS），这里只管发对 type。
    const status = err?.status || err?.code;
    const code = err?.code || '';
    const msg = String(err?.message || '');
    let toastText = '';
    let toastType = 'error';
    if (code === 'LADDER_QUESTION_UNVERIFIABLE' || status === 400) {
      toastText = '题目状态异常，请刷新页面重试';
      toastType = 'warn';
    } else if (code === 'QUESTION_HIDDEN' || status === 410) {
      toastText = '这道题已被管理员下架，请点下一题';
      toastType = 'warn';
    } else if (code === 'LADDER_BANK_EXHAUSTED' || status === 503) {
      toastText = '题库已掏空，请切换其他海岸';
      toastType = 'warn';
    }
    if (toastText && window.ppToast) {
      try { window.ppToast(toastText, toastType, 4000); } catch {}
    }
    const fb = $('#klFeedback');
    fb.classList.remove('hide');
    fb.innerHTML = `<div class="kl-fb-head" style="color:var(--pp-danger)">${escapeHtml(toastText || ('提交失败：' + msg))}</div>
      <div class="kl-fb-actions">
        <button type="button" id="klRetryBtn" class="primary">${(code === 'QUESTION_HIDDEN' || status === 410 || code === 'LADDER_BANK_EXHAUSTED' || status === 503) ? '下一题 →' : '重试'}</button>
        <button type="button" id="klBackBtn2" class="kl-coast-back-btn">← 返回海岸地图</button>
      </div>`;
    // 410/503 一律走「下一题」（重试无意义，题没了/被下架了）；其余走重试。
    if (code === 'QUESTION_HIDDEN' || status === 410 || code === 'LADDER_BANK_EXHAUSTED' || status === 503) {
      $('#klRetryBtn').onclick = () => { state.klCurrentQuestion = null; loadKnowledgeLadderNext(); };
    } else {
      $('#klRetryBtn').onclick = () => submitKnowledgeLadderAnswer(q, choice, clickedBtn);
    }
    const bk = $('#klBackBtn2');
    if (bk) bk.onclick = () => klBackToCoastMap();
  }
}

// =========================================================================
// v1.3.2 会员入口（叶澜 / 2026-05-24）
// 后端契约：韩明 GET /api/membership/plans / POST /api/membership/purchase
// 入口位置：① 知识天梯 header"会员中心"按钮 ② 知识天梯达上限提示页 ③ 用户菜单"会员中心"项
// =========================================================================
async function openMembershipModal() {
  const trigger = document.activeElement;
  // v1.4.2 许斌（第 17 坑第 2 次复发治本）：modal 打开前先 refetch /api/me 同步 state.user，
  // 不依赖最近一次 stub-auto-pay 的副作用——避免某次 mutate 后 state.user 被别处覆盖（line 2056/3494/4789
  // 多处 = res.user，若那条 API 不带 membership 字段就会丢档）导致 currentTier 错乱。
  try {
    const me = await api('/api/me', { __silent: true });
    if (me && me.user) state.user = me.user;
  } catch (_) { /* /api/me 失败保留 state.user，仍以 fallback 兜底 */ }
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay membership-overlay';
  overlay.innerHTML = `
    <div class="modal-content membership-modal" style="max-width:760px;width:100%">
      <button class="modal-close" type="button" aria-label="关闭" data-modal-close="1">×</button>
      <h2 style="margin-top:0;display:flex;align-items:center;gap:8px">
        <span aria-hidden="true">👑</span>会员中心
      </h2>
      <p class="membership-intro" style="color:var(--pp-muted)">会员核心权益 = <b style="color:#f59e0b">AI 智能出题每日上限</b>（知识天梯按档限流）。订单创建后进入支付流程；正式 iOS 端只使用 Apple IAP。</p>
      <div id="membershipPlansList" class="membership-plans"><div class="empty">套餐加载中...</div></div>
      <!-- v1.4.27 许斌（Bug 反馈用户端 UI）：会员中心内嵌"意见反馈"入口。
           NG 明确要求：放在个人详情/会员中心里，让用户能像邮件一样给 admin 留言（每日 2 条）。
           点击打开独立 openFeedbackModal()，内含表单 + 历史时间轴 + 字数计数。 -->
      <section class="membership-feedback-section" style="margin-top:18px;padding:14px 16px;border:1px solid var(--pp-border,#ede9fe);border-radius:12px;background:linear-gradient(180deg,#faf5ff,#fff)">
        <h3 style="margin:0 0 6px;font-size:15px;display:flex;align-items:center;gap:6px"><span aria-hidden="true">💬</span>意见反馈</h3>
        <p class="text-muted text-sm" style="margin:0 0 10px;font-size:12px;color:var(--pp-muted)">向开发团队留言（每日限 2 条）</p>
        <button type="button" class="btn btn-primary primary" id="openFeedbackBtn" style="padding:8px 16px;border-radius:8px;font-size:13px;font-weight:600;cursor:pointer">📝 留言反馈</button>
      </section>
      <!-- v1.8.x iOS 合规：恢复 App 内发起账号删除请求，30 天保留期内可撤销。 -->
      <div class="membership-legal" style="margin-top:18px;padding-top:14px;border-top:1px solid var(--pp-border,#ede9fe);font-size:12px;color:var(--pp-muted);text-align:center">
        <a href="/terms" target="_blank" rel="noopener noreferrer" style="color:var(--pp-brand-2,#ec4899);text-decoration:underline;margin:0 6px">用户协议</a>
        ·
        <a href="/privacy" target="_blank" rel="noopener noreferrer" style="color:var(--pp-brand-2,#ec4899);text-decoration:underline;margin:0 6px">隐私政策</a>
      </div>
      <div class="membership-danger-zone" style="margin-top:14px;padding:12px 14px;border:1px solid #fecaca;border-radius:10px;background:#fef2f2">
        <div style="font-size:13px;color:#991b1b;font-weight:600;margin-bottom:6px">账号管理</div>
        <div id="deleteAccountStatusText" style="font-size:12px;color:#7f1d1d;margin-bottom:10px">删除请求会进入 30 天保留期，期间可撤销。</div>
        <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">
          <button type="button" class="btn btn-secondary" id="requestDeleteAccountBtn" style="font-size:12px;padding:7px 12px;border-color:#fecaca;color:#991b1b;background:#fff">申请删除账号</button>
          <button type="button" class="btn btn-secondary" id="cancelDeleteAccountBtn" style="font-size:12px;padding:7px 12px;border-color:#e5e7eb;background:#fff" disabled>撤销删除请求</button>
        </div>
      </div>
    </div>`;
  overlay.onclick = e => { if (e.target === overlay) { overlay.remove(); try { trigger?.focus?.(); } catch {} } };
  document.body.appendChild(overlay);

  // 韩明 v1.3.36 (NG 2026-05-24)：会员真差异化卖点 = AI 出题每日上限。
  // features[0] 必须是「AI 智能出题 X 题/日」（前端 card 上方大字黄底高亮）；其余功能性卖点保留；"皮肤"一律删除。
  const fallbackPlans = [
    { tier: 'free', name: '免费体验',    price: 0,  dailyLadderLimit: 10,  features: ['AI 智能出题 10 题/日', '免费体验全部学科', '基础装备掉落', '世界排行可见'] },
    { tier: 'v1',   name: 'V1 青铜会员', price: 10, dailyLadderLimit: 50,  features: ['AI 智能出题 50 题/日', '无广告', '良品装备掉率 +10%', 'EXP 加成 +5%'] },
    { tier: 'v2',   name: 'V2 白银会员', price: 20, dailyLadderLimit: 100, features: ['AI 智能出题 100 题/日', '精品装备掉率 +10%', '排行榜专属图标', 'EXP 加成 +10%'] },
    { tier: 'v3',   name: 'V3 黄金会员', price: 30, dailyLadderLimit: 300, features: ['AI 智能出题 300 题/日', '史诗/传说装备掉率提升', '专属黄金徽章', 'EXP 加成 +25%'] },
  ];

  let plans = fallbackPlans;
  try {
    const r = await api('/api/membership/plans', { __silent: true });
    if (Array.isArray(r?.plans) && r.plans.length) plans = r.plans;
    else if (Array.isArray(r) && r.length) plans = r;
  } catch { /* 用 fallback */ }

  // v1.3.46 许斌（NG P0）：当前用户档位 → 已购档按钮置灰 + 文案改"当前会员档"；低档同样置灰
  // 升级成功后必须刷新 state.user + 天梯进度，否则用户达上限想买 V1，买完按钮还显示上限/次数不刷新。
  // v1.4.2 许斌（第 20 坑兜底）：tier 字段读 fallback membership.tier || membershipTier，
  // 防 res.user 结构不一致导致 currentTier 永远 free / V3 按钮永远 enabled。
  const TIER_ORDER = { free: 0, v1: 1, v2: 2, v3: 3 };
  const currentTier = String(state.user?.membership?.tier || state.user?.membershipTier || 'free').toLowerCase();
  const currentTierRank = TIER_ORDER[currentTier] ?? 0;

  const listEl = overlay.querySelector('#membershipPlansList');
  listEl.innerHTML = plans.map(p => {
    // 字段名兼容：features / perks，dailyLadderLimit / dailyQuiz / daily
    const perksAll = Array.isArray(p.features) && p.features.length ? p.features : (Array.isArray(p.perks) ? p.perks : []);
    const dailyN = Number(p.dailyLadderLimit || p.dailyQuiz || p.daily || 0);
    const priceN = Number(p.price || 0);
    const tierKey = String(p.tier || 'free').toLowerCase();
    const isFree = priceN === 0 || tierKey === 'free';
    const tierRank = TIER_ORDER[tierKey] ?? 0;
    const isCurrent = tierKey === currentTier;
    const isLowerThanCurrent = tierRank < currentTierRank;
    const disabled = isFree || isCurrent || isLowerThanCurrent;
    let btnLabel;
    if (isCurrent && !isFree) btnLabel = '当前会员档';
    else if (isCurrent && isFree) btnLabel = '当前等级';
    else if (isFree) btnLabel = '当前等级';
    else if (isLowerThanCurrent) btnLabel = '低于当前档';
    else btnLabel = `立即开通 ¥${priceN}/月`;
    // 韩明 v1.3.36：AI 出题量是核心卖点，做成黄底大字 hero bar；列表里把同义首条剔掉防止重复
    const perks = perksAll.filter(x => !/AI\s*智能出题|每日.*题.*知识天梯|知识天梯每日.*题/i.test(String(x)));
    return `<div class="membership-card membership-tier-${escapeAttr(tierKey)}${isCurrent ? ' membership-tier-current' : ''}">
      <div class="membership-card-head">
        <h3>${escapeHtml(p.name || p.tier || '套餐')}${isCurrent ? ' <span style="background:#10b981;color:#fff;font-size:11px;padding:2px 6px;border-radius:6px;vertical-align:middle">当前</span>' : ''}</h3>
        <div class="membership-price">${isFree ? '<b style="color:#10b981">免费</b>' : `<b>¥${escapeHtml(String(priceN))}</b><small>/月</small>`}</div>
      </div>
      <div class="membership-ai-hero" style="background:linear-gradient(90deg,#fef3c7,#fde68a);border:1px solid #f59e0b;border-radius:10px;padding:10px 12px;margin:8px 0;text-align:center;box-shadow:0 1px 3px rgba(245,158,11,.25)">
        <div style="font-size:11px;color:#92400e;letter-spacing:1px;margin-bottom:2px">AI 智能出题</div>
        <div style="font-size:22px;font-weight:800;color:#b45309;line-height:1.1"><span style="font-size:30px">${escapeHtml(String(dailyN))}</span> 题<span style="font-size:14px;color:#92400e">/日</span></div>
      </div>
      <ul class="membership-perks">${perks.map(x => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
      <button type="button" class="primary membership-buy-btn" data-tier="${escapeAttr(tierKey)}" ${disabled ? 'disabled' : ''}>${escapeHtml(btnLabel)}</button>
    </div>`;
  }).join('');

  listEl.querySelectorAll('.membership-buy-btn').forEach(b => b.onclick = async () => {
    const tier = b.dataset.tier;
    if (b.disabled) return;
    b.disabled = true;
    const oldLabel = b.textContent;
    b.textContent = '处理中...';
    try {
      const purchaseResp = await api('/api/membership/purchase', {
        method: 'POST',
        body: JSON.stringify({
          tier,
          months: 1,
          ...(isCapacitorIosRuntime() ? { paymentProvider: 'apple-iap' } : {}),
        }),
        __silent: true,
      });
      // v1.3.45+：purchase 走订单 pending 流，需 admin/支付回调标 paid 才升档。
      // v1.8.4 iOS 合规：临时 WebView/Capacitor 预览若运行在 iOS，也必须 fail-closed 到 Apple IAP；
      // 正式 iOS 是原生 SwiftUI + StoreKit，不把本 Web 支付 UI 当上架 App。
      // Web/Android 仍显示支付宝 / 微信 / STUB。
      // 真支付回调（微信/支付宝 notify_url）打 paid 后前端轮询自动刷 state。
      const orderId = purchaseResp?.order?.id || '';
      if (!orderId) throw new Error('订单创建失败');
      // 关 membership modal + 弹支付方式选择
      overlay.remove();
      try { trigger?.focus?.(); } catch {}
      // 找当前 plan name + 价格透传给支付 modal
      const planObj = plans.find(p => String(p.tier || '').toLowerCase() === tier) || {};
      const planName = planObj.name || `${tier.toUpperCase()} 会员`;
      const planPrice = Number(planObj.price || 0);
      try {
        await openPaymentMethodModal(orderId, {
          amount: planPrice,
          description: `${planName} · 1 个月`,
          kind: 'membership',
          tier,
        });
      } catch (e) {
        try { window.ppToast('支付窗口打开失败，订单已保留', 'warning'); } catch {}
      }
      // 注：支付完成后轮询会自动 /api/me + renderUser，
      // 若在知识天梯达上限页，重渲让 CTA 区域消失（轮询关 modal 之前不会触发）。
      // 这里不再立刻 renderKnowledgeLadder，等用户付完后 ppToast 成功 + 轮询里 renderUser。
    } catch (err) {
      // 真失败：恢复按钮，弹错
      b.disabled = false;
      b.textContent = oldLabel;
      try { window.ppToast(`开通失败：${err.message || '请稍后重试'}`, 'error'); } catch {}
    }
  });

  // v1.4.27 许斌（Bug 反馈用户端 UI）：意见反馈按钮 → 打开 openFeedbackModal()
  // 入口落在套餐列表与危险区之间；点击后开独立 modal（含表单 + 历史 + 每日剩余配额）。
  try {
    const fbBtn = overlay.querySelector('#openFeedbackBtn');
    if (fbBtn) fbBtn.onclick = () => { try { openFeedbackModal(); } catch (e) { try { window.ppToast('反馈窗口打开失败', 'error'); } catch {} } };
  } catch (_) { /* 入口缺失不影响会员中心其他功能 */ }

  try {
    const statusText = overlay.querySelector('#deleteAccountStatusText');
    const requestBtn = overlay.querySelector('#requestDeleteAccountBtn');
    const cancelBtn = overlay.querySelector('#cancelDeleteAccountBtn');
    const refreshDeleteStatus = async () => {
      const status = await api('/api/user/delete-account/status', { __silent: true });
      const requested = status?.status === 'delete_requested' || !!status?.deleteRequestedAt;
      if (statusText) {
        statusText.textContent = requested
          ? `账号删除请求已提交，预计清除时间：${status.deleteScheduledPurgeAt || '30 天保留期结束后'}。`
          : '删除请求会进入 30 天保留期，期间可撤销。';
      }
      if (requestBtn) requestBtn.disabled = requested;
      if (cancelBtn) cancelBtn.disabled = !requested;
    };
    await refreshDeleteStatus();
    if (requestBtn) requestBtn.onclick = async () => {
      if (!window.confirm('确认申请删除账号？提交后将进入 30 天保留期，期间可撤销。')) return;
      try {
        await api('/api/user/delete-account', {
          method: 'POST',
          body: JSON.stringify({ reason: 'web membership center account deletion' }),
          __silent: true,
        });
        try { window.ppToast('账号删除请求已提交，可在 30 天内撤销', 'success'); } catch {}
        await refreshDeleteStatus();
      } catch (err) {
        try { window.ppToast(`提交失败：${err.message || '请稍后重试'}`, 'error'); } catch {}
      }
    };
    if (cancelBtn) cancelBtn.onclick = async () => {
      try {
        await api('/api/user/delete-account/cancel', { method: 'POST', __silent: true });
        try { window.ppToast('已撤销账号删除请求', 'success'); } catch {}
        await refreshDeleteStatus();
      } catch (err) {
        try { window.ppToast(`撤销失败：${err.message || '请稍后重试'}`, 'error'); } catch {}
      }
    };
  } catch (_) { /* 删除状态失败不影响会员中心其它能力 */ }
}
try { window.openMembershipModal = openMembershipModal; } catch {}

// v1.4.27 许斌（Bug 反馈用户端 UI）：意见反馈 modal
// ─────────────────────────────────────────────────────────────────────────────
// 流程：
//   ① 先 GET /api/user/feedback/me 拿 myHistory + todayRemaining（沈喆 endpoint）
//   ② 渲染 modal：hero（配额）+ 表单（content textarea + 字数计数）+ 历史时间轴
//   ③ 字数实时 0-500；超 500 maxlength 自动截断；todayRemaining ≤ 0 时 submit 灰
//   ④ submit POST /api/user/feedback；429 单独 toast "今日上限"，其他 toast err.message
//   ⑤ 成功 toast + remove overlay；不重拉历史避免重复请求（用户再开 modal 会重新拉）
// 与陆衡 user_feedbacks 表 + 沈喆 api 字段契约（避免第 20 坑）：
//   - 提交字段：{ content: string }
//   - 历史项：{ content, status: 'unread'|'read'|'replied', createdAt, adminReply?, repliedAt? }
//   - 返回包：{ feedbacks: [], todayRemaining: number(0-2) }
async function openFeedbackModal() {
  // 先拉历史 + 今日剩余
  let myHistory = [];
  let todayRemaining = 2;
  try {
    const data = await api('/api/user/feedback/me', { __silent: true });
    myHistory = data?.feedbacks || [];
    todayRemaining = Number(data?.todayRemaining ?? 2);
  } catch (_) { /* 拉历史失败不阻断提交（用户仍可发新反馈，配额由后端兜底） */ }

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay feedback-modal-overlay';
  overlay.innerHTML = `
    <div class="modal-content feedback-modal" style="max-width:600px;width:100%">
      <button class="modal-close" type="button" aria-label="关闭" data-modal-close="1">×</button>
      <header class="feedback-modal-hero">
        <h2>💬 意见反馈</h2>
        <p>向开发团队留言，admin 会像邮件一样回复你</p>
        <div class="feedback-quota">今日剩余：<strong>${todayRemaining}</strong> / 2 条</div>
      </header>
      <form id="feedbackSubmitForm" class="feedback-form">
        <label>留言内容（最多 500 字）：</label>
        <textarea name="content" required maxlength="500" rows="6" placeholder="请描述你的反馈、bug 或建议…"></textarea>
        <div class="feedback-char-count">
          <span id="feedbackCharNow">0</span> / 500
        </div>
        <div class="btn-row">
          <button type="button" class="btn btn-secondary" data-modal-close="1">取消</button>
          <button type="submit" class="btn btn-primary" id="feedbackSubmitBtn" ${todayRemaining <= 0 ? 'disabled' : ''}>
            ${todayRemaining <= 0 ? '今日已用完' : '📩 发送反馈'}
          </button>
        </div>
      </form>
      ${myHistory.length ? `
      <section class="feedback-history">
        <h3>历史反馈（${myHistory.length}）</h3>
        <ul class="feedback-history-list">
          ${myHistory.slice(0, 10).map(f => `
            <li class="feedback-history-item feedback-history-${escapeAttr(f.status || 'unread')}">
              <div class="feedback-history-head">
                <span class="feedback-history-status">${f.status === 'replied' ? '🟢 已回复' : (f.status === 'read' ? '⚪ 已读' : '🟣 未读')}</span>
                <small>${escapeHtml(new Date(f.createdAt).toLocaleString('zh-CN'))}</small>
              </div>
              <div class="feedback-history-content">${escapeHtml(f.content || '')}</div>
              ${f.adminReply ? `<div class="feedback-history-reply"><strong>管理员回复：</strong>${escapeHtml(f.adminReply)}<small>${escapeHtml(new Date(f.repliedAt).toLocaleString('zh-CN'))}</small></div>` : ''}
            </li>
          `).join('')}
        </ul>
      </section>` : ''}
    </div>
  `;
  document.body.appendChild(overlay);
  overlay.onclick = e => { if (e.target === overlay) overlay.remove(); };

  // 字数实时
  const ta = overlay.querySelector('textarea[name="content"]');
  const charNow = overlay.querySelector('#feedbackCharNow');
  ta?.addEventListener('input', () => { charNow.textContent = String(ta.value.length); });

  // 提交
  overlay.querySelector('#feedbackSubmitForm').onsubmit = async (e) => {
    e.preventDefault();
    const content = ta.value.trim();
    if (!content) { window.ppToast('请输入反馈内容', 'warning'); return; }
    const btn = overlay.querySelector('#feedbackSubmitBtn');
    btn.disabled = true;
    btn.textContent = '发送中…';
    try {
      const r = await api('/api/user/feedback', { method: 'POST', body: JSON.stringify({ content }), __silent: true });
      window.ppToast('✅ 反馈已发送，admin 会回复你', 'success');
      overlay.remove();
    } catch (err) {
      if (err.status === 429 || /429|今日反馈/.test(err.message || '')) {
        window.ppToast('今日反馈条数已达上限（2 条/天）', 'warning');
      } else {
        window.ppToast(`发送失败：${err.message || '请稍后重试'}`, 'error');
      }
      btn.disabled = false;
      btn.textContent = '📩 发送反馈';
    }
  };
}

try { window.openFeedbackModal = openFeedbackModal; } catch (_) {}

function showKnowledgeLadderEquipmentToast(equipment) {
  const rarity = equipment.rarity || 'common';
  // v1.8 NG：与装备主系统 EQUIP_RARITY_LABEL 命名统一，清晰递增（传说=最稀有最高级，不再"极品>紫品"乱序）。
  const rarityLabel = equipRarityLabel(rarity);
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay kl-drop-overlay';
  overlay.innerHTML = `
    <div class="modal-content kl-drop-modal" style="max-width:380px;text-align:center" data-rarity="${escapeAttr(rarity)}">
      <button class="modal-close" type="button" aria-label="关闭" data-modal-close="1">×</button>
      <div class="kl-drop-anim">🎁</div>
      <h2 class="kl-drop-title">装备掉落！</h2>
      <div class="kl-drop-rarity kl-drop-rarity-${escapeAttr(rarity)}">${escapeHtml(rarityLabel)}</div>
      <div class="kl-drop-name">${escapeHtml(equipment.name || '神秘装备')}</div>
      <div class="kl-drop-slot">${escapeHtml(equipment.slot || '')}</div>
      ${equipment.baseStats ? `<div class="kl-drop-stats">${escapeHtml(Object.entries(equipment.baseStats).filter(([,v]) => Number(v) !== 0).map(([k,v]) => `${k} ${v > 0 ? '+' : ''}${v}`).join(' · '))}</div>` : ''}
      <button type="button" class="primary" data-modal-close="1">收下</button>
    </div>`;
  overlay.onclick = e => { if (e.target === overlay) overlay.remove(); };
  document.body.appendChild(overlay);
}

// ─────────────────────────────────────────────────────────────────────────────
// v1.4.34 许斌（NG 真支付前端 UI）：openPaymentMethodModal —— 支付方式选择 modal
// ─────────────────────────────────────────────────────────────────────────────
// 取代旧的"purchase → stub-auto-pay 立即闭环"链路。
// 流程：
//   1) 用户点会员开通 / 星辉商城购买 → 后端 /api/membership/purchase 或 /api/star-shop/purchase
//      创建 pending 订单
//   2) 拿 orderId + orderInfo{amount, description} 调本函数 → 弹"选支付方式" modal
//   3) 用户选支付宝 → 调 /api/payment/alipay/create-order → 新 tab 跳沙箱 + 启动轮询
//      用户选微信  → 调 /api/payment/wechat/create-order  → PC 显二维码 / H5 直跳 + 轮询
//      用户选 STUB → 调 /api/membership/stub-auto-pay（仅 PAYMENT_STUB_AUTO_PAID=1 启用）
//   4) 轮询 /api/payment/{provider}/query-order，paid 即 toast + 拉 /api/me + 关 modal
// 后端契约（v1.4.32 韩明 微信 / v1.4.33 林墨 支付宝）：
//   POST /api/payment/wechat/create-order  {orderId, scene:'native'|'h5'} → {code_url}|{mweb_url}
//   POST /api/payment/wechat/query-order   {orderId} → {tradeState:'SUCCESS'|...}
//   POST /api/payment/alipay/create-order  {orderId, scene:'pc'|'mobile'} → {payUrl}
//   POST /api/payment/alipay/query-order   {orderId} → {tradeStatus:'TRADE_SUCCESS'|...}
async function openPaymentMethodModal(orderId, orderInfo) {
  orderInfo = orderInfo || {};
  if (isCapacitorIosRuntime()) {
    // 临时 iOS 包壳/预览兜底：只允许 Apple IAP bridge。正式 iOS 客户端不走这里。
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay payment-method-overlay payment-method-ios-iap';
    overlay.innerHTML = `
      <div class="modal-content payment-method-modal" style="max-width:480px">
        <button class="modal-close" type="button" data-modal-close="1">×</button>
        <h2 style="margin-top:0">Apple App 内购买</h2>
        <div class="pp-loading">正在准备 Apple 内购...</div>
      </div>
    `;
    document.body.appendChild(overlay);
    overlay.onclick = e => { if (e.target === overlay) overlay.remove(); };
    await startAppleIapPayment(orderId, orderInfo, overlay);
    return;
  }
  // v1.5.0 许斌+叶澜（代理系统前端 Sub 4）：钱包优先抵扣
  // 用户选支付方式前先查 balance；
  //   - balance >= 总额 → 渲染顶部"钱包全额抵扣"按钮（点击直接走 deduct-on-order 闭环）
  //   - balance > 0 但 < 总额 → 顶部 checkbox 默认勾选，显示"抵扣 ¥X + 待支付 ¥Y"，付剩余
  //   - balance = 0 → 不显示钱包区
  const orderAmt = Number(orderInfo.amount || 0);
  const balance = await fetchWalletBalanceForPayment();
  const canFullDeduct = balance >= orderAmt && orderAmt > 0;
  const canPartialDeduct = balance > 0 && balance < orderAmt;
  const deductAmt = Math.min(balance, orderAmt);
  const remaining = Math.max(0, orderAmt - balance);
  const walletBlock = (canFullDeduct || canPartialDeduct) ? `
    <div class="payment-wallet-block ${canFullDeduct ? 'wallet-full' : 'wallet-partial'}" id="paymentWalletBlock">
      <label class="payment-wallet-toggle">
        <input type="checkbox" id="useWalletCb" ${(canFullDeduct || canPartialDeduct) ? 'checked' : ''}>
        <span class="payment-wallet-emoji">💰</span>
        <span class="payment-wallet-text">钱包优先抵扣 <small>余额 ¥${escapeHtml(balance.toFixed(2))}</small></span>
      </label>
      <div class="payment-wallet-detail" id="paymentWalletDetail">
        ${canFullDeduct
          ? `<div class="wallet-deduct-line"><span>钱包抵扣</span><b>-¥${escapeHtml(orderAmt.toFixed(2))}</b></div><div class="wallet-deduct-line wallet-deduct-total"><span>实付</span><b>¥0.00</b></div>`
          : `<div class="wallet-deduct-line"><span>钱包抵扣</span><b>-¥${escapeHtml(deductAmt.toFixed(2))}</b></div><div class="wallet-deduct-line wallet-deduct-remaining"><span>待支付</span><b>¥${escapeHtml(remaining.toFixed(2))}</b></div>`
        }
      </div>
      ${canFullDeduct ? '<button type="button" class="primary wallet-full-pay-btn" id="walletFullPayBtn">💰 用钱包全额支付（¥' + escapeHtml(orderAmt.toFixed(2)) + '）</button>' : ''}
    </div>` : '';
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay payment-method-overlay';
  overlay.innerHTML = `
    <div class="modal-content payment-method-modal" style="max-width:480px">
      <button class="modal-close" type="button" data-modal-close="1">×</button>
      <h2 style="margin-top:0">选择支付方式</h2>
      <div style="background:linear-gradient(135deg,rgba(124,58,237,.08),rgba(236,72,153,.08));padding:12px 16px;border-radius:10px;margin-bottom:16px">
        <div style="font-size:13px;color:#6b7280">订单号：${escapeHtml(orderId)}</div>
        <div style="font-size:18px;font-weight:700;color:#7c3aed;margin-top:4px">¥${escapeHtml(String(orderInfo.amount || ''))}</div>
        ${orderInfo.description ? `<div style="font-size:12px;color:#6b7280;margin-top:4px">${escapeHtml(orderInfo.description)}</div>` : ''}
      </div>
      ${walletBlock}
      <div class="payment-method-list">
        <button class="payment-method-btn" data-method="alipay">
          <span class="payment-method-icon" style="color:#1677ff">💙</span>
          <span class="payment-method-name">支付宝</span>
          <small>跳转支付宝完成支付</small>
        </button>
        <button class="payment-method-btn" data-method="wechat">
          <span class="payment-method-icon" style="color:#07c160">💚</span>
          <span class="payment-method-name">微信支付</span>
          <small>扫码 / H5 完成支付</small>
        </button>
        <button class="payment-method-btn" data-method="stub" id="paymentStubBtn" style="opacity:0.6">
          <span class="payment-method-icon">🧪</span>
          <span class="payment-method-name">STUB 测试支付</span>
          <small>开发模式立即闭环（需 PAYMENT_STUB_AUTO_PAID=1）</small>
        </button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  overlay.onclick = e => { if (e.target === overlay) overlay.remove(); };

  // v1.5.0 许斌+叶澜（钱包抵扣 hooks）
  const fullPayBtn = overlay.querySelector('#walletFullPayBtn');
  if (fullPayBtn) {
    fullPayBtn.onclick = async () => {
      fullPayBtn.disabled = true; fullPayBtn.textContent = '处理中…';
      try {
        const r = await deductWalletOnOrder(orderId, orderAmt);
        if (r && (r.ok || r.success || (r.order && r.order.status === 'paid'))) {
          try { window.ppToast('💰 钱包全额抵扣成功！', 'success'); } catch {}
          // 第 17 坑：mutate 后必拉 /api/me + 触发 redeem（星辉商城）
          try { const me = await api('/api/me', { __silent: true }); if (me && me.user) state.user = me.user; } catch {}
          try {
            if (orderInfo && orderInfo.kind === 'star-shop') {
              await api('/api/star-shop/redeem-paid-order', { method: 'POST', body: JSON.stringify({ orderId }), __silent: true });
              try { const me2 = await api('/api/me', { __silent: true }); if (me2 && me2.user) state.user = me2.user; } catch {}
            } else if (orderInfo && orderInfo.kind === 'rename-card') {
              await api('/api/star-shop/redeem-rename-card', { method: 'POST', body: JSON.stringify({ orderId }), __silent: true });
              try { const me2 = await api('/api/me', { __silent: true }); if (me2 && me2.user) state.user = me2.user; } catch {}
              try { renderRenameCardEntry(); } catch {}
            } else if (orderInfo && orderInfo.kind === 'coin-topup') {
              await api('/api/star-shop/redeem-coins', { method: 'POST', body: JSON.stringify({ orderId }), __silent: true });
              try { const me2 = await api('/api/me', { __silent: true }); if (me2 && me2.user) state.user = me2.user; } catch {}
              try { renderCoinTopupEntry(); } catch {}
            }
          } catch {}
          try { renderUser(); } catch {}
          overlay.remove();
        } else {
          throw new Error((r && r.error) || '钱包抵扣失败');
        }
      } catch (err) {
        try { window.ppToast(`钱包抵扣失败：${err.message}`, 'error'); } catch {}
        fullPayBtn.disabled = false; fullPayBtn.textContent = '💰 用钱包全额支付（¥' + orderAmt.toFixed(2) + '）';
      }
    };
  }
  // 部分抵扣：用户选支付方式时先做 deduct，再用剩余金额走原 alipay/wechat
  let partialDeductDone = false;
  let effectiveOrderAmt = orderAmt;
  const cb = overlay.querySelector('#useWalletCb');
  if (cb && canPartialDeduct) {
    const detail = overlay.querySelector('#paymentWalletDetail');
    cb.onchange = () => {
      if (!detail) return;
      detail.style.opacity = cb.checked ? '1' : '0.45';
    };
  }

  overlay.querySelectorAll('.payment-method-btn').forEach(btn => {
    btn.onclick = async () => {
      const method = btn.dataset.method;
      btn.disabled = true;
      const oldLabel = btn.innerHTML;
      btn.innerHTML = '<span>处理中…</span>';
      try {
        // v1.5.0 许斌（钱包部分抵扣 hooks）：选支付方式前先扣钱包，再付剩余
        if (canPartialDeduct && cb && cb.checked && !partialDeductDone) {
          try {
            const dr = await deductWalletOnOrder(orderId, deductAmt);
            if (dr && (dr.ok || dr.success || dr.deductedCny)) {
              partialDeductDone = true;
              effectiveOrderAmt = Math.max(0, orderAmt - (Number(dr.deductedCny) || deductAmt));
              try { window.ppToast(`钱包已抵扣 ¥${deductAmt.toFixed(2)}，待支付 ¥${effectiveOrderAmt.toFixed(2)}`, 'info'); } catch {}
              // 用户钱包变化后刷新 state.user
              try { const me = await api('/api/me', { __silent: true }); if (me && me.user) state.user = me.user; } catch {}
            }
          } catch (dedErr) { console.warn('[wallet-deduct-partial] failed:', dedErr); }
        }
        if (method === 'alipay') {
          // 移动端 mobile / 桌面 pc 自动判
          const isMobile = window.matchMedia('(max-width: 767px)').matches;
          const r = await api('/api/payment/alipay/create-order', {
            method: 'POST',
            body: JSON.stringify({ orderId, scene: isMobile ? 'mobile' : 'pc' }),
            __silent: true,
          });
          if (r && r.payUrl) {
            try { window.ppToast('跳转支付宝...', 'info'); } catch {}
            // 新开 tab 跳支付宝
            const w = window.open(r.payUrl, '_blank');
            if (!w) { location.href = r.payUrl; }
            // 同时启动轮询查单
            startPollOrder(orderId, 'alipay', overlay);
          } else {
            throw new Error((r && r.error) || '支付宝接口未启用');
          }
        } else if (method === 'wechat') {
          const isMobile = window.matchMedia('(max-width: 767px)').matches;
          const r = await api('/api/payment/wechat/create-order', {
            method: 'POST',
            body: JSON.stringify({ orderId, scene: isMobile ? 'h5' : 'native' }),
            __silent: true,
          });
          if (r && r.code_url) {
            // PC：显示二维码 modal
            overlay.querySelector('.modal-content').innerHTML = `
              <button class="modal-close" type="button" data-modal-close="1">×</button>
              <h2 style="margin-top:0;text-align:center">微信扫码支付</h2>
              <div style="text-align:center;padding:20px">
                <div id="wechatQrBox" style="display:inline-block;padding:20px;background:#fff;border-radius:12px;box-shadow:0 4px 16px rgba(0,0,0,0.08)"></div>
                <div style="margin-top:16px;font-size:14px;color:#6b7280">订单 ¥${escapeHtml(String(orderInfo.amount || ''))} · 扫码后等待支付</div>
                <div id="wechatPollStatus" style="margin-top:8px;font-size:12px;color:#7c3aed">等待支付...</div>
              </div>
            `;
            // 用本地 QR 生成器渲染，避免 iOS/离线环境依赖第三方图片服务。
            const qrBox = document.getElementById('wechatQrBox');
            await renderLocalQrCode(qrBox, r.code_url, {
              size: 200,
              title: '微信支付二维码',
              alt: '微信支付二维码',
            });
            startPollOrder(orderId, 'wechat', overlay);
          } else if (r && r.mweb_url) {
            // H5：跳转
            location.href = r.mweb_url;
          } else {
            throw new Error((r && r.error) || '微信支付接口未启用');
          }
        } else if (method === 'stub') {
          // STUB 闭环（仅开发环境 .env PAYMENT_STUB_AUTO_PAID=1）
          const r = await api('/api/membership/stub-auto-pay', { method: 'POST', body: JSON.stringify({ orderId }), __silent: true });
          if (r && r.order && r.order.status === 'paid') {
            try { window.ppToast('🧪 STUB 支付成功', 'success'); } catch {}
            overlay.remove();
            // 刷 state（第 17 坑：配额/库存 mutate 后必拉 /api/me）
            try { const me = await api('/api/me', { __silent: true }); if (me && me.user) state.user = me.user; } catch {}
            try { renderUser(); } catch {}
            // 星辉套装订单需触发 redeem 入库
            try {
              if (orderInfo && orderInfo.kind === 'star-shop') {
                await api('/api/star-shop/redeem-paid-order', { method: 'POST', body: JSON.stringify({ orderId }), __silent: true });
                try { const me2 = await api('/api/me', { __silent: true }); if (me2 && me2.user) state.user = me2.user; } catch {}
                try { renderUser(); } catch {}
              } else if (orderInfo && orderInfo.kind === 'rename-card') {
                await api('/api/star-shop/redeem-rename-card', { method: 'POST', body: JSON.stringify({ orderId }), __silent: true });
                try { const me2 = await api('/api/me', { __silent: true }); if (me2 && me2.user) state.user = me2.user; } catch {}
                try { renderUser(); } catch {}
                try { renderRenameCardEntry(); } catch {}
              } else if (orderInfo && orderInfo.kind === 'coin-topup') {
                await api('/api/star-shop/redeem-coins', { method: 'POST', body: JSON.stringify({ orderId }), __silent: true });
                try { const me2 = await api('/api/me', { __silent: true }); if (me2 && me2.user) state.user = me2.user; } catch {}
                try { renderUser(); } catch {}
                try { renderCoinTopupEntry(); } catch {}
              }
            } catch (_) {}
          } else {
            throw new Error('STUB 未开启（.env PAYMENT_STUB_AUTO_PAID=1）');
          }
        }
      } catch (err) {
        try { window.ppToast(`支付启动失败：${err.message}`, 'error'); } catch {}
        btn.disabled = false;
        btn.innerHTML = oldLabel;
      }
    };
  });
}

// v1.4.34 许斌：轮询订单状态（5 分钟内每 3s 查一次，paid 即关 modal + 刷 state）
async function startPollOrder(orderId, provider, overlay) {
  let elapsed = 0;
  const maxMs = 5 * 60 * 1000; // 5 分钟
  const intervalMs = 3000;
  const statusEl = document.getElementById('wechatPollStatus');
  const timer = setInterval(async () => {
    elapsed += intervalMs;
    if (elapsed > maxMs) {
      clearInterval(timer);
      if (statusEl) statusEl.textContent = '⏰ 等待超时，请关闭重试';
      return;
    }
    try {
      const url = provider === 'wechat' ? '/api/payment/wechat/query-order' : '/api/payment/alipay/query-order';
      const r = await api(url, { method: 'POST', body: JSON.stringify({ orderId }), __silent: true });
      const isPaid = (provider === 'wechat' && r && r.tradeState === 'SUCCESS') ||
                     (provider === 'alipay' && r && (r.tradeStatus === 'TRADE_SUCCESS' || r.tradeStatus === 'TRADE_FINISHED'));
      if (isPaid) {
        clearInterval(timer);
        if (statusEl) statusEl.textContent = '✅ 支付成功！';
        try { window.ppToast('🎉 支付成功！', 'success'); } catch {}
        // 刷 state + 关 modal（第 17 坑：mutate 后必拉 /api/me）
        try { const me = await api('/api/me', { __silent: true }); if (me && me.user) state.user = me.user; } catch {}
        try { renderUser(); } catch {}
        // v1.8 NG：金币充值订单真支付到账后刷新金币区块余额（best-effort，不在该视图则无副作用）
        try { if (document.getElementById('coinTopupCard')) renderCoinTopupEntry(); } catch {}
        setTimeout(() => { try { overlay.remove(); } catch {} }, 1500);
      }
    } catch (_) {}
  }, intervalMs);
  // overlay 关闭时停轮询（MutationObserver 兜底）
  try {
    const mo = new MutationObserver(() => {
      if (!document.body.contains(overlay)) { clearInterval(timer); mo.disconnect(); }
    });
    mo.observe(document.body, { childList: true, subtree: false });
  } catch (_) {}
}

try { window.openPaymentMethodModal = openPaymentMethodModal; } catch {}
try { window.startPollOrder = startPollOrder; } catch {}

// ═════════════════════════════════════════════════════════════════════════════
// v1.5.0 许斌+叶澜（代理系统前端 完整 UI）：钱包 / 邀请 / 代理后台 / 钱包抵扣
// ═════════════════════════════════════════════════════════════════════════════
// 后端契约（陆衡 7 表 + 林墨 commission-engine + 韩明沈喆 admin/agent 端点）：
//   GET  /api/wallet                          → { balance, pendingBalance, totalWithdrawnCny, transactions:[] }
//   POST /api/wallet/withdraw                 { amountCny } → 申请提现（≥¥100，扣 1% 手续费）
//   POST /api/wallet/deduct-on-order          { orderId, amountCny } → 钱包抵扣订单
//   GET  /api/invite/code                     → { code, totalInvited, totalCashbackCny, invitedUsers:[] }
//   POST /api/invite/code/generate            → { code } 首次生成
//   邀请二维码由前端本地 SVG 生成，不依赖第三方图片接口
//   GET  /api/agent/me                        → { isAgent, title, regionName, regionCode, cityCommissionRate, licensedUntil, ... }
//   GET  /api/agent/users?cityCode            → { users:[] }
//   GET  /api/agent/commission?from&to        → { rows:[], summary:{thisMonth, totalEarned} }
//   POST /api/agent/withdraw                  { amountCny } → 代理提现申请

// ─── Sub 2a: 钱包 view ───────────────────────────────────────────────────────
async function renderWalletView() {
  const root = $('#walletView'); if (!root) return;
  root.innerHTML = '<div class="card wallet-loading"><div class="pp-loading">💰 钱包加载中…</div></div>';
  try {
    const r = await api('/api/wallet').catch(() => ({ balance: 0, pendingBalance: 0, totalWithdrawnCny: 0, transactions: [] }));
    state.walletSummary = r;
    const balance = Number(r.balance || 0);
    const pending = Number(r.pendingBalance || 0);
    const withdrawn = Number(r.totalWithdrawnCny || 0);
    const canWithdraw = balance >= 100;
    const tx = Array.isArray(r.transactions) ? r.transactions : [];
    // 合流时间倒序（commission + withdraw 同集合，后端已合）
    tx.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    const rowsHtml = tx.length ? tx.map(t => {
      const isIncome = (t.amountCny || 0) > 0;
      const cls = isIncome ? 'wallet-tx-in' : 'wallet-tx-out';
      const sign = isIncome ? '+' : '';
      const label = t.kind === 'commission' ? '💰 佣金返现' :
                    t.kind === 'invite_cashback' ? '🎁 邀请返现' :
                    t.kind === 'withdraw' ? '💳 提现' :
                    t.kind === 'wallet_deduct' ? '🛒 钱包抵扣' :
                    t.kind === 'refund' ? '↩️ 退款' : (t.kind || '账户变动');
      return `<div class="wallet-tx-row ${cls}">
        <div class="wallet-tx-main"><b>${escapeHtml(label)}</b><small>${escapeHtml(t.note || '')}</small></div>
        <div class="wallet-tx-amount">${sign}¥${escapeHtml(Number(t.amountCny || 0).toFixed(2))}</div>
        <div class="wallet-tx-meta"><small>${escapeHtml(String(t.createdAt || '').slice(0, 19))}</small><small class="status-${escapeAttr(t.status || 'done')}">${escapeHtml(t.status || 'done')}</small></div>
      </div>`;
    }).join('') : '<div class="pp-empty-state"><div class="pp-empty-icon">📭</div><div class="pp-empty-title">还没有账户流水</div><div class="pp-empty-text">推荐好友注册下单后，佣金会自动入账。</div></div>';

    root.innerHTML = `
      <div class="card wallet-card">
        <button type="button" class="btn-back" data-go-view="friends" aria-label="返回我的">← 返回我的</button>
        <span class="eyebrow">My Wallet</span>
        <h1>💰 我的钱包</h1>
        <div class="wallet-hero" aria-label="账户三段">
          <div class="wallet-hero-seg wallet-hero-balance">
            <small>可提现余额</small>
            <b>¥${escapeHtml(balance.toFixed(2))}</b>
          </div>
          <div class="wallet-hero-seg wallet-hero-pending">
            <small>待结算（pending）</small>
            <b>¥${escapeHtml(pending.toFixed(2))}</b>
          </div>
          <div class="wallet-hero-seg wallet-hero-withdrawn">
            <small>累计已提现</small>
            <b>¥${escapeHtml(withdrawn.toFixed(2))}</b>
          </div>
        </div>
        <div class="wallet-actions">
          <button type="button" class="primary wallet-withdraw-btn" id="walletWithdrawBtn" ${canWithdraw ? '' : 'disabled'}>
            ${canWithdraw ? '💳 申请提现' : `💳 申请提现（满 ¥100 可申请，当前 ¥${balance.toFixed(2)}）`}
          </button>
          <button type="button" class="ghost" data-go-view="invite">🎁 邀请好友赚返现</button>
        </div>
        <h2 class="wallet-tx-title">账户流水</h2>
        <div class="wallet-tx-list">${rowsHtml}</div>
      </div>
    `;
    bindViewLinks(root);
    const wBtn = document.getElementById('walletWithdrawBtn');
    if (wBtn && canWithdraw) wBtn.onclick = () => openWithdrawModal(balance, '/api/wallet/withdraw');
  } catch (err) {
    root.innerHTML = `<div class="card"><h1>💰 我的钱包</h1><div class="locked-note">${escapeHtml(err.message || '加载失败')}</div></div>`;
  }
}

// 提现 modal — 输入金额 + 显示 1% 手续费 + 实付明细
function openWithdrawModal(balance, endpoint) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay withdraw-overlay';
  overlay.innerHTML = `
    <div class="modal-content withdraw-modal" style="max-width:420px">
      <button class="modal-close" type="button" aria-label="关闭" data-modal-close="1">×</button>
      <h2 style="margin-top:0">💳 申请提现</h2>
      <p class="text-muted" style="font-size:13px">微信支付提现，单次最低 ¥100，扣除 1% 微信费率</p>
      <label class="withdraw-amount-field">
        <span>提现金额（元）</span>
        <input id="withdrawAmountInput" type="number" min="100" max="${escapeAttr(String(Math.floor(balance * 100) / 100))}" step="0.01" value="100" inputmode="decimal" placeholder="≥ 100">
      </label>
      <div class="withdraw-summary" id="withdrawSummary">
        <div class="withdraw-row"><span>申请金额</span><b id="wsApply">¥100.00</b></div>
        <div class="withdraw-row withdraw-row-fee"><span>微信手续费（1%）</span><b id="wsFee">-¥1.00</b></div>
        <div class="withdraw-row withdraw-row-net"><span>实到账</span><b id="wsNet">¥99.00</b></div>
      </div>
      <div class="withdraw-warning">⚠️ 提现申请后金额冻结，admin 审批通过后线下微信转账打款。</div>
      <div class="withdraw-actions">
        <button class="ghost" type="button" data-modal-close="1">取消</button>
        <button class="primary" type="button" id="withdrawSubmitBtn">提交申请</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  overlay.onclick = e => { if (e.target === overlay) overlay.remove(); };
  const amtInput = overlay.querySelector('#withdrawAmountInput');
  const recalc = () => {
    const v = Math.max(0, Number(amtInput.value) || 0);
    const fee = Math.round(v * 0.01 * 100) / 100;
    const net = Math.round((v - fee) * 100) / 100;
    overlay.querySelector('#wsApply').textContent = '¥' + v.toFixed(2);
    overlay.querySelector('#wsFee').textContent = '-¥' + fee.toFixed(2);
    overlay.querySelector('#wsNet').textContent = '¥' + net.toFixed(2);
  };
  amtInput.oninput = recalc; recalc();
  overlay.querySelector('#withdrawSubmitBtn').onclick = async () => {
    const amountCny = Math.max(0, Number(amtInput.value) || 0);
    if (amountCny < 100) { try { window.ppToast('单次提现最低 ¥100', 'error'); } catch {} return; }
    if (amountCny > balance) { try { window.ppToast('超出可提现余额', 'error'); } catch {} return; }
    try {
      await api(endpoint, { method: 'POST', body: JSON.stringify({ amountCny }) });
      try { window.ppToast('💳 提现申请已提交，等待审批', 'success'); } catch {}
      overlay.remove();
      // 第 17 坑：mutate 后必须重拉钱包
      if (state.view === 'wallet') renderWalletView();
      else if (state.view === 'agent-dash') renderAgentDashView();
    } catch (err) { /* api() 已 toast */ }
  };
}
try { window.openWithdrawModal = openWithdrawModal; } catch {}

// ─── Sub 2b: 邀请 view ───────────────────────────────────────────────────────
async function renderInviteView() {
  const root = $('#inviteView'); if (!root) return;
  root.innerHTML = '<div class="card invite-loading"><div class="pp-loading">🎁 邀请数据加载中…</div></div>';
  try {
    let info = await api('/api/invite/code').catch(() => null);
    // 老用户可能没邀请码 — 自动生成一次
    if (!info || !info.code) {
      try { info = await api('/api/invite/code/generate', { method: 'POST' }); } catch (_) {}
    }
    info = info || {};
    state.inviteInfo = info;
    const code = info.code || '';
    const invitedList = Array.isArray(info.invitedUsers) ? info.invitedUsers : [];
    const totalInvited = Number(info.totalInvited || invitedList.length || 0);
    const totalCashback = Number(info.totalCashbackCny || 0);
    const inviteLink = code ? `${location.origin}/?invite=${encodeURIComponent(code)}` : '';
    const usersRows = invitedList.length ? invitedList.map(u => `
      <div class="invite-user-row">
        <div class="invite-user-meta">
          <span class="invite-user-avatar">${escapeHtml(String(u.username || u.phone || '?').slice(0, 1).toUpperCase())}</span>
          <div><b>${escapeHtml(u.username || u.phone || '匿名用户')}</b><small>注册于 ${escapeHtml(String(u.invitedAt || '').slice(0, 10))}</small></div>
        </div>
        <div class="invite-user-cashback">+¥${escapeHtml(Number(u.cashbackCny || 0).toFixed(2))}</div>
      </div>`).join('') : '<div class="pp-empty-state"><div class="pp-empty-icon">👥</div><div class="pp-empty-title">还没有邀请的好友</div><div class="pp-empty-text">点上面按钮复制链接或保存二维码，发给好友吧。</div></div>';

    root.innerHTML = `
      <div class="card invite-card">
        <button type="button" class="btn-back" data-go-view="friends" aria-label="返回我的">← 返回我的</button>
        <span class="eyebrow">Invite Friends</span>
        <h1>🎁 邀请好友赚返现</h1>
        <p class="invite-intro">把你的邀请码分享给好友。好友注册后，<b>他每次消费你都永久享受 5% 返佣</b>，自动入账到你的钱包。</p>
        <div class="invite-code-hero">
          <div class="invite-code-block">
            <small>我的邀请码</small>
            <b class="invite-code-text" id="myInviteCodeText">${escapeHtml(code || '生成中…')}</b>
            <small class="invite-rule-note">📢 邀请他人注册，消费永享 5% 返佣</small>
          </div>
          <div class="invite-stats">
            <div><small>累计邀请</small><b>${escapeHtml(String(totalInvited))} 人</b></div>
            <div><small>累计返现</small><b>¥${escapeHtml(totalCashback.toFixed(2))}</b></div>
          </div>
        </div>
        <div class="invite-actions">
          <button type="button" class="primary" id="copyInviteCodeBtn">📋 复制邀请码</button>
          <button type="button" class="ghost" id="copyInviteLinkBtn">🔗 复制邀请链接</button>
          <button type="button" class="ghost" id="showQrBtn">🖼️ 查看二维码</button>
        </div>
        <h2 class="invite-users-title">我邀请的好友</h2>
        <div class="invite-users-list">${usersRows}</div>
      </div>
    `;
    bindViewLinks(root);
    const doCopy = async (text, label) => {
      try { await navigator.clipboard.writeText(text); window.ppToast(`已复制${label}`, 'success'); }
      catch { window.ppToast(`复制失败，请手动选中：${text}`, 'error'); }
    };
    const codeBtn = document.getElementById('copyInviteCodeBtn');
    const linkBtn = document.getElementById('copyInviteLinkBtn');
    const qrBtn = document.getElementById('showQrBtn');
    if (codeBtn) codeBtn.onclick = () => doCopy(code, '邀请码');
    if (linkBtn) linkBtn.onclick = () => doCopy(inviteLink, '邀请链接');
    if (qrBtn) qrBtn.onclick = () => openInviteQrModal(code, inviteLink);
  } catch (err) {
    root.innerHTML = `<div class="card"><h1>🎁 邀请好友</h1><div class="locked-note">${escapeHtml(err.message || '加载失败')}</div></div>`;
  }
}

// 邀请二维码 modal
async function openInviteQrModal(code, link) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay invite-qr-overlay';
  overlay.innerHTML = `
    <div class="modal-content invite-qr-modal" style="max-width:380px">
      <button class="modal-close" type="button" aria-label="关闭" data-modal-close="1">×</button>
      <h2 style="margin-top:0;text-align:center">🎁 我的邀请二维码</h2>
      <div class="invite-qr-img" id="inviteQrImg"><div class="pp-loading">生成中…</div></div>
      <div class="invite-qr-code-text">邀请码：<b>${escapeHtml(code || '')}</b></div>
      <div class="invite-qr-link" title="${escapeAttr(link || '')}">${escapeHtml(link || '')}</div>
      <div class="invite-qr-actions">
        <button class="ghost" type="button" id="qrCopyCodeBtn">📋 复制邀请码</button>
        <button class="primary" type="button" id="qrCopyLinkBtn">🔗 复制链接</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  overlay.onclick = e => { if (e.target === overlay) overlay.remove(); };

  // 本地生成邀请二维码，避免 iOS 上线和离线分享依赖第三方图片接口。
  const imgBox = overlay.querySelector('#inviteQrImg');
  await renderLocalQrCode(imgBox, link || code, {
    size: 220,
    title: '邀请二维码',
    alt: '邀请二维码',
  });
  const doCopy = async (text, label) => {
    try { await navigator.clipboard.writeText(text); window.ppToast(`已复制${label}`, 'success'); }
    catch { window.ppToast(`复制失败：${text}`, 'error'); }
  };
  overlay.querySelector('#qrCopyCodeBtn').onclick = () => doCopy(code, '邀请码');
  overlay.querySelector('#qrCopyLinkBtn').onclick = () => doCopy(link, '邀请链接');
}
try { window.openInviteQrModal = openInviteQrModal; } catch {}

// ─── Sub 3: 代理后台 view（仅 user.isAgent=true 可见） ───────────────────────
async function renderAgentDashView() {
  const root = $('#agentDashView'); if (!root) return;
  root.innerHTML = '<div class="card agent-dash-loading"><div class="pp-loading">🏪 代理后台加载中…</div></div>';
  try {
    // refresh agent.me 防过期
    const me = await api('/api/agent/me').catch(() => null);
    if (!me || !me.isAgent) {
      root.innerHTML = `<div class="card"><h1>🏪 代理后台</h1><div class="locked-note">您还不是代理。如需申请代理资格，请联系平台 admin。</div><button class="ghost" data-go-view="friends">← 返回我的</button></div>`;
      bindViewLinks(root);
      return;
    }
    state.agentMe = me;
    // dashboard 数据：本月佣金 / 总收益 / 管的用户数 / 到期剩余天数 / 用户列表 / 佣金流水 / 提现历史
    const [usersRes, commRes, withdrawRes] = await Promise.all([
      api('/api/agent/users').catch(() => ({ users: [] })),
      api('/api/agent/commission').catch(() => ({ rows: [], summary: {} })),
      api('/api/agent/withdraw-requests').catch(() => ({ withdrawRequests: [] })),
    ]);
    const users = usersRes.users || [];
    const commRows = commRes.rows || [];
    const summary = commRes.summary || {};
    const withdraws = withdrawRes.withdrawRequests || [];

    const daysLeft = (() => {
      if (!me.licensedUntil) return '—';
      const ms = new Date(me.licensedUntil).getTime() - Date.now();
      return ms > 0 ? Math.ceil(ms / 86400000) : 0;
    })();
    const userRows = users.length ? users.map(u => `
      <tr>
        <td><span class="agent-user-avatar">${escapeHtml(String(u.username || u.phone || '?').slice(0, 1).toUpperCase())}</span> ${escapeHtml(u.username || u.phone || '#' + u.id)}</td>
        <td>${escapeHtml(u.cityName || u.regionName || '-')}</td>
        <td>${escapeHtml(u.membershipTier || 'free')}</td>
        <td>¥${escapeHtml(Number(u.totalSpentCny || 0).toFixed(2))}</td>
        <td><small>${escapeHtml(String(u.registeredAt || '').slice(0, 10))}</small></td>
      </tr>`).join('') : '<tr><td colspan="5" class="text-muted">暂无管辖用户</td></tr>';
    const commTxRows = commRows.length ? commRows.map(c => `
      <tr>
        <td><small>${escapeHtml(String(c.createdAt || '').slice(0, 19))}</small></td>
        <td>${escapeHtml(c.source === 'city_agent' ? '城市分佣' : c.source === 'invite_l1' ? '邀请一层' : (c.source || '其他'))}</td>
        <td>${escapeHtml(c.fromUsername || '#' + (c.fromUserId || ''))}</td>
        <td>¥${escapeHtml(Number(c.orderAmountCny || 0).toFixed(2))}</td>
        <td class="agent-comm-amount">+¥${escapeHtml(Number(c.commissionCny || 0).toFixed(2))}</td>
        <td><span class="badge badge-${escapeAttr(c.status || 'settled')}">${escapeHtml(c.status || 'settled')}</span></td>
      </tr>`).join('') : '<tr><td colspan="6" class="text-muted">暂无佣金记录</td></tr>';
    const withdrawRows = withdraws.length ? withdraws.map(w => `
      <tr>
        <td><small>${escapeHtml(String(w.requestedAt || '').slice(0, 19))}</small></td>
        <td>¥${escapeHtml(Number(w.amountCny || 0).toFixed(2))}</td>
        <td>-¥${escapeHtml(Number(w.wechatFeeCny || 0).toFixed(2))}</td>
        <td>¥${escapeHtml(Number(w.actualPayoutCny || 0).toFixed(2))}</td>
        <td><span class="badge badge-${escapeAttr(w.status || 'requested')}">${escapeHtml(w.status || 'requested')}</span></td>
        <td><small>${escapeHtml(w.adminNote || '')}</small></td>
      </tr>`).join('') : '<tr><td colspan="6" class="text-muted">暂无提现记录</td></tr>';

    root.innerHTML = `
      <div class="agent-dash-wrap">
        <div class="card agent-dash-hero">
          <button type="button" class="btn-back" data-go-view="friends" aria-label="返回我的">← 返回我的</button>
          <span class="eyebrow">Agent Dashboard</span>
          <h1>🏪 ${escapeHtml(me.title || '本地代理')} <span class="agent-region-chip">${escapeHtml(me.regionName || '')}</span></h1>
          <p class="agent-meta">分佣率 ${escapeHtml(String(me.cityCommissionRate || 0))}% · 状态 ${escapeHtml(me.status || 'active')} · 到期 ${escapeHtml(String(me.licensedUntil || '—').slice(0, 10))}</p>
          <div class="agent-kpi-grid">
            <div class="agent-kpi"><small>本月佣金</small><b>¥${escapeHtml(Number(summary.thisMonthCny || 0).toFixed(2))}</b></div>
            <div class="agent-kpi"><small>累计总收益</small><b>¥${escapeHtml(Number(summary.totalEarnedCny || 0).toFixed(2))}</b></div>
            <div class="agent-kpi"><small>管的用户数</small><b>${escapeHtml(String(users.length))}</b></div>
            <div class="agent-kpi"><small>剩余天数</small><b>${escapeHtml(String(daysLeft))} 天</b></div>
          </div>
          <div class="agent-actions">
            <button type="button" class="primary" id="agentWithdrawBtn">💳 申请提现</button>
            <button type="button" class="ghost" data-go-view="wallet">💰 查看钱包</button>
          </div>
        </div>

        <div class="card agent-section">
          <h2>👥 我管的城市用户（${escapeHtml(String(users.length))}）</h2>
          <div class="agent-table-wrap">
            <table class="agent-table">
              <thead><tr><th>用户</th><th>城市</th><th>会员</th><th>累计消费</th><th>注册时间</th></tr></thead>
              <tbody>${userRows}</tbody>
            </table>
          </div>
        </div>

        <div class="card agent-section">
          <h2>💰 佣金流水（双层 source 区分）</h2>
          <div class="agent-table-wrap">
            <table class="agent-table">
              <thead><tr><th>时间</th><th>来源</th><th>来自用户</th><th>订单金额</th><th>佣金</th><th>状态</th></tr></thead>
              <tbody>${commTxRows}</tbody>
            </table>
          </div>
        </div>

        <div class="card agent-section">
          <h2>💳 提现申请历史</h2>
          <div class="agent-table-wrap">
            <table class="agent-table">
              <thead><tr><th>申请时间</th><th>金额</th><th>手续费</th><th>实付</th><th>状态</th><th>备注</th></tr></thead>
              <tbody>${withdrawRows}</tbody>
            </table>
          </div>
        </div>
      </div>
    `;
    bindViewLinks(root);
    const wBtn = document.getElementById('agentWithdrawBtn');
    if (wBtn) wBtn.onclick = async () => {
      // 用 agent 端的 balance 走 /api/agent/withdraw
      const balance = Number(summary.withdrawableCny || me.withdrawableCny || 0);
      if (balance < 100) { try { window.ppToast(`可提现余额 ¥${balance.toFixed(2)}，不足 ¥100`, 'warning'); } catch {} return; }
      openWithdrawModal(balance, '/api/agent/withdraw');
    };
  } catch (err) {
    root.innerHTML = `<div class="card"><h1>🏪 代理后台</h1><div class="locked-note">${escapeHtml(err.message || '加载失败')}</div></div>`;
  }
}

// ─── Sub 4: 钱包抵扣订单 helper ──────────────────────────────────────────────
// openPaymentMethodModal 顶部加"钱包优先抵扣"checkbox；订单总额 ≤ balance 直接全额抵扣
// 余额不足时显示"抵扣 ¥X + 待支付 ¥Y"
async function fetchWalletBalanceForPayment() {
  try {
    const r = await api('/api/wallet', { __silent: true });
    return Number(r?.balance || 0);
  } catch { return 0; }
}
try { window.fetchWalletBalanceForPayment = fetchWalletBalanceForPayment; } catch {}

async function deductWalletOnOrder(orderId, amountCny) {
  return api('/api/wallet/deduct-on-order', { method: 'POST', body: JSON.stringify({ orderId, amountCny }), __silent: true });
}
try { window.deductWalletOnOrder = deductWalletOnOrder; } catch {}
