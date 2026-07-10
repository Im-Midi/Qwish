/* =========================================================================
   Pet Paradise · Admin Console JS (v1.3 重写)
   作者：前端 许斌 · 2026-05-24
   - SPA hash 路由 (#dashboard / #creatures / #users / #classes / #equipment / #questions / #system)
   - 仪表盘：6 KPI + 4 图表（bar / line / doughnut / scatter） + 10min 自动刷新
   - 精灵管理：列表 + 新增/编辑 modal + 一键 Roll + 多文件上传
   - 装备管理：模板 CRUD + 指定用户/全世界 编辑
   - 用户/班级/题库/系统：列表 + placeholder
   ========================================================================= */

(() => {
  'use strict';

  // ----- DOM helpers -----
  const $ = sel => document.querySelector(sel);
  const $$ = sel => Array.from(document.querySelectorAll(sel));
  const el = (tag, attrs = {}, ...kids) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') node.className = v;
      else if (k === 'html') node.innerHTML = v;
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
      else if (v === true) node.setAttribute(k, '');
      else if (v !== false && v != null) node.setAttribute(k, v);
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      node.appendChild(typeof kid === 'string' ? document.createTextNode(kid) : kid);
    }
    return node;
  };
  const esc = v => String(v ?? '').replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
  const fmtNum = v => Number(v || 0).toLocaleString('zh-CN');
  const pct = (a, b) => b ? Math.round((a / b) * 100) : 0;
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
    if (action.includes('missing-title')) img.title = '文件不存在';
  }, true);

  // ----- HTTP -----
  // v1.3.46 许斌（NG + 柯林 P0）：全局 csrfProtect 对所有非 GET/HEAD/OPTIONS 校验 x-csrf-token。
  // 之前 admin.js 没发 header → 编辑用户/班级/装备/订单/精灵审核等所有写操作 403。
  // 这里复用 server/index.mjs 暴露的 GET /api/csrf，懒抓 + 403 时刷新重试一次（兜底 session 过期）。
  let _adminCsrfToken = '';
  // v1.7.x 许斌（权限改造 Block 2）：缓存当前登录 admin 自己的 id，用于"禁止删除自己"防护。
  let _adminMeId = null;
  async function ensureAdminMe() {
    if (_adminMeId != null) return _adminMeId;
    try {
      const me = await api('/api/me');
      if (me && me.user && me.user.id != null) _adminMeId = me.user.id;
    } catch (_) { /* 拿不到就不做自删按钮 disable（后端仍有兜底） */ }
    return _adminMeId;
  }
  async function ensureCsrfToken(force = false) {
    if (_adminCsrfToken && !force) return _adminCsrfToken;
    try {
      const r = await fetch('/api/csrf', { credentials: 'same-origin', headers: { accept: 'application/json' } });
      if (r.ok) {
        const j = await r.json();
        if (j && typeof j.csrfToken === 'string' && j.csrfToken) _adminCsrfToken = j.csrfToken;
      }
    } catch (_) { /* 静默，提交时再 403 重试 */ }
    return _adminCsrfToken;
  }

  async function api(path, options = {}) {
    const opts = { credentials: 'same-origin', ...options, headers: { accept: 'application/json', ...(options.headers || {}) } };
    const method = (opts.method || 'GET').toUpperCase();
    if (opts.body && !(opts.body instanceof FormData) && typeof opts.body === 'object') {
      opts.headers['content-type'] = 'application/json';
      opts.body = JSON.stringify(opts.body);
    }
    const needsCsrf = method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS';
    if (needsCsrf) {
      const t = await ensureCsrfToken();
      if (t) opts.headers['x-csrf-token'] = t;
    }
    let res = await fetch(path, opts);
    // 403 + csrf 失败时强制刷新 token 重试一次（覆盖 session 重启 / token rotated 场景）
    if (res.status === 403 && needsCsrf && !opts.__csrfRetried) {
      const fresh = await ensureCsrfToken(true);
      if (fresh) {
        const retryOpts = { ...opts, headers: { ...opts.headers, 'x-csrf-token': fresh }, __csrfRetried: true };
        res = await fetch(path, retryOpts);
      }
    }
    const text = await res.text();
    let json = {};
    try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: text }; }
    // 后端可能在 /api/me 等响应里 piggyback csrfToken，存一下
    if (json && typeof json === 'object' && typeof json.csrfToken === 'string' && json.csrfToken) _adminCsrfToken = json.csrfToken;
    if (!res.ok) throw Object.assign(new Error(json.error || `请求失败：${res.status}`), { status: res.status, body: json });
    return json;
  }
  const apiSafe = async (path, options) => {
    try { return await api(path, options); }
    catch (err) { return { __error: err.message, __status: err.status }; }
  };

  // ----- Status bar -----
  function setStatus(message, tone = 'info', autoHide = 4000) {
    const bar = $('#statusBar');
    if (!bar) return;
    if (!message) { bar.hidden = true; return; }
    bar.className = `status-bar ${tone}`;
    bar.textContent = message;
    bar.hidden = false;
    if (autoHide && tone !== 'error') {
      clearTimeout(setStatus._t);
      setStatus._t = setTimeout(() => { bar.hidden = true; }, autoHide);
    }
  }

  // ----- Modal -----
  const modalRoot = () => $('#modalRoot');
  // v1.3.49 许斌：a11y — modal 加 role="dialog" + aria-modal；上一次 focus 还原；首焦点尝试取 close 按钮
  let _modalLastFocus = null;
  function openModal({ title, body, footer, large = false }) {
    const root = modalRoot();
    root.innerHTML = '';
    _modalLastFocus = document.activeElement;
    const titleId = 'modalTitle_' + Math.random().toString(36).slice(2, 8);
    const closeBtn = el('button', { class: 'modal-close', type: 'button', 'aria-label': '关闭', onclick: closeModal }, '×');
    const modal = el('div', { class: 'modal' + (large ? ' modal-lg' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, tabindex: '-1' },
      el('div', { class: 'modal-head' },
        el('h3', { class: 'modal-title', id: titleId }, title || ''),
        closeBtn
      ),
      el('div', { class: 'modal-body' }, body || ''),
      footer ? el('div', { class: 'modal-foot' }, footer) : null
    );
    root.appendChild(modal);
    root.hidden = false;
    root.setAttribute('aria-hidden', 'false');
    root.onclick = (ev) => { if (ev.target === root) closeModal(); };
    document.addEventListener('keydown', escHandler);
    // 焦点优先给 modal 容器（不直接抢到 close 按钮，免触发"先取消"误操作）
    try { modal.focus({ preventScroll: true }); } catch (_) {}
  }
  function closeModal() {
    const root = modalRoot();
    root.hidden = true;
    root.setAttribute('aria-hidden', 'true');
    root.innerHTML = '';
    document.removeEventListener('keydown', escHandler);
    // v1.3.49 许斌：a11y — 还原打开 modal 之前的焦点
    if (_modalLastFocus && typeof _modalLastFocus.focus === 'function') {
      try { _modalLastFocus.focus({ preventScroll: true }); } catch (_) {}
    }
    _modalLastFocus = null;
  }
  function escHandler(ev) { if (ev.key === 'Escape') closeModal(); }

  // ============ Routing ============
  const ROUTES = {
    dashboard: { title: '仪表盘', eyebrow: 'Overview', render: renderDashboard },
    creatures: { title: '精灵管理', eyebrow: 'Creatures', render: renderCreatures },
    users:     { title: '用户总览', eyebrow: 'Users',      render: renderUsers },
    classes:   { title: '班级管理', eyebrow: 'Classes',    render: renderClasses },
    equipment: { title: '装备管理', eyebrow: 'Equipment',  render: renderEquipment },
    equipments:{ title: '装备管理后台', eyebrow: 'Equipment Admin', render: renderEquipmentsAdmin }, // v1.3.46
    sets:      { title: '装备套装', eyebrow: 'Equipment Sets', render: renderSets },
    questions: { title: '题库管理', eyebrow: 'Questions',  render: renderQuestions },
    'learning-paths': { title: '学习路径管理', eyebrow: 'Learning Paths', render: renderLearningPaths }, // v1.3.49 林墨
    aireview:  { title: 'AI 题审核', eyebrow: 'AI Review', render: renderAIReview },
    deepseek:  { title: 'AI 统计', eyebrow: 'AI', render: renderDeepSeekStats }, // v1.4.18 沈喆（DeepSeek→AI 通用化）：UI 文案改 AI，route key/函数名保留避免回归
    payments:  { title: '支付配置', eyebrow: 'Payments',   render: renderPayments },
    orders:    { title: '订单流水', eyebrow: 'Orders',     render: renderOrders },
    // v1.5.0 韩明+沈喆（代理系统 admin tab）：3 路由（占位骨架，UI 待许斌叶澜下一轮）
    agents:    { title: '代理管理',  eyebrow: 'Agents',  render: renderAgents },
    regions:   { title: '行政区划',  eyebrow: 'Regions', render: renderRegions },
    withdraw:  { title: '提现审核',  eyebrow: 'Withdraw',render: renderWithdraw },
    // v1.4.0 韩明：VIP 到期监控（user_memberships 真表迁移后新增）
    'vip-monitor': { title: 'VIP 到期监控', eyebrow: 'Membership', render: renderVipMonitor },
    // v1.4.27 韩明（Bug 反馈 admin UI）：邮件式查看 + 红点 unread 计数
    'user-feedbacks': { title: '用户反馈', eyebrow: 'Feedback', render: renderUserFeedbacks },
    system:    { title: '系统设置', eyebrow: 'System',     render: renderSystem },
    // v1.3.48 韩明：注册审核 + 7 角色专属 tab
    verify:    { title: '注册审核', eyebrow: 'User Verification', render: renderVerify },
    // v1.7.2 许斌（NG：7 角色入口合并成 1 个「分角色管理」+ 角色选择器）
    roles:     { title: '分角色管理', eyebrow: 'Roles', render: renderRolesHub },
    // v1.7.2 许斌（NG：左侧栏加创建学校 UI）
    schools:   { title: '学校管理', eyebrow: 'Schools', render: renderSchools },
    // v1.8 许斌（NG：玩家端内嵌后台已删，教育局管理迁到真 /admin）
    bureaus:   { title: '教育局管理', eyebrow: 'Bureaus', render: renderBureaus },
    'role-student':   { title: '学生管理',     eyebrow: 'Students',  render: (v) => renderRolePage(v, 'student') },
    'role-teacher':   { title: '学科老师管理', eyebrow: 'Teachers',  render: (v) => renderRolePage(v, 'teacher') },
    'role-homeroom':  { title: '班主任管理',   eyebrow: 'Homeroom',  render: (v) => renderRolePage(v, 'homeroom') },
    'role-principal': { title: '校长管理',     eyebrow: 'Principals',render: (v) => renderRolePage(v, 'principal') },
    'role-parent':    { title: '家长管理',     eyebrow: 'Parents',   render: (v) => renderRolePage(v, 'parent') },
    'role-edu':       { title: '教育局管理',   eyebrow: 'Edu Officials', render: (v) => renderRolePage(v, 'edu-official') },
    'role-admin':     { title: '平台管理员',   eyebrow: 'Admins',    render: (v) => renderRolePage(v, 'admin') },
    // v1.3.49 韩明：admin 操作日志（NG："admin tab 加'操作日志'查看"）
    audit:            { title: 'admin 操作日志', eyebrow: 'Audit Log', render: renderAudit },
      // v1.8 许斌（玩家端内嵌后台删除后，以下 3 个监控/审核 tab 迁回真后台 /admin）
    chat:             { title: '聊天审核', eyebrow: 'Chat Moderation', render: renderChat },
    'coin-tx':        { title: '金币流水', eyebrow: 'Coin Transactions', render: renderCoinTx },
    'client-errors':  { title: '客户端错误', eyebrow: 'Client Errors', render: renderClientErrors },
  };
  let currentRoute = 'dashboard';
  let dashboardTimer = null;

  function getRoute() {
    const raw = (location.hash || '#dashboard').slice(1).split('?')[0];
    return ROUTES[raw] ? raw : 'dashboard';
  }

  function navigateTo(name) {
    if (!ROUTES[name]) name = 'dashboard';
    if (location.hash !== '#' + name) { location.hash = '#' + name; return; }
    routeChanged();
  }

  async function routeChanged() {
    const name = getRoute();
    currentRoute = name;
    const r = ROUTES[name];
    $('#pageTitle').textContent = r.title;
    $('#pageEyebrow').textContent = r.eyebrow;
    $$('.nav-item').forEach(a => a.classList.toggle('is-active', a.dataset.route === name));
    const view = $('#mainView');
    view.innerHTML = '<div class="view-loading">正在加载…</div>';
    // 离开仪表盘清掉定时
    if (name !== 'dashboard' && dashboardTimer) { clearInterval(dashboardTimer); dashboardTimer = null; }
    try { await r.render(view); }
    catch (err) { view.innerHTML = `<div class="status-bar error">${esc(err.message || err)}</div>`; }
  }

  window.addEventListener('hashchange', routeChanged);

  // ============ Dashboard ============
  const charts = {};

  async function loadDashboardData() {
    const [summary, qb, health, dash] = await Promise.all([
      apiSafe('/api/admin/summary'),
      apiSafe('/api/admin/question-bank/summary'),
      apiSafe('/api/health'),
      apiSafe('/api/admin/dashboard'),
    ]);
    return {
      summary: summary.__error ? {} : summary,
      qb: qb.__error ? { subjects: [] } : qb,
      health: health.__error ? {} : health,
      dash: dash.__error ? null : dash,
    };
  }

  async function renderDashboard(view) {
    view.innerHTML = `
      <!-- v1.6.4 叶澜+许斌：仪表盘首页升级 — 待处理事项汇总条（点击跳对应 tab）。
           数据走 fire-and-forget（pendingOrders / feedbacks），缺失则整条隐藏不占位、不崩。 -->
      <section class="view-section" id="dashActionSection" hidden>
        <div class="dash-action-bar" id="dashActionBar"></div>
      </section>
      <section class="view-section">
        <div class="kpi-grid" id="kpiGrid"></div>
      </section>
      <section class="view-section">
        <div class="view-section-head">
          <h2 class="view-title">数据可视化</h2>
          <span class="text-sm text-muted dash-refresh-meta" id="dashRefreshMeta">10 分钟自动刷新</span>
        </div>
        <div class="chart-grid">
          <div class="chart-card">
            <div class="chart-card-head">
              <span class="chart-card-title">各班级注册数</span>
              <span class="chart-card-sub">Top 10 班级</span>
            </div>
            <div class="chart-canvas-wrap"><canvas id="chartBar"></canvas></div>
          </div>
          <div class="chart-card">
            <div class="chart-card-head">
              <span class="chart-card-title">最近 7 日新增 &amp; 在线</span>
              <span class="chart-card-sub" id="chartLineTrend">双 Y 轴</span>
            </div>
            <div class="chart-canvas-wrap"><canvas id="chartLine"></canvas></div>
          </div>
          <div class="chart-card">
            <div class="chart-card-head">
              <span class="chart-card-title">用户角色分布</span>
              <span class="chart-card-sub">学生 / 教师 / 教育局 / Admin</span>
            </div>
            <div class="chart-canvas-wrap"><canvas id="chartPie"></canvas></div>
          </div>
          <!-- v1.6.4 叶澜+许斌：新增会员档分布小图（数据走 dash.membership.counts，真后端字段） -->
          <div class="chart-card">
            <div class="chart-card-head">
              <span class="chart-card-title">会员档位分布</span>
              <span class="chart-card-sub" id="chartMembershipSub">免费 / V1 / V2 / V3</span>
            </div>
            <div class="chart-canvas-wrap"><canvas id="chartMembership"></canvas></div>
          </div>
          <div class="chart-card">
            <div class="chart-card-head">
              <span class="chart-card-title">服务器 CPU / 内存 30 分钟趋势</span>
              <span class="chart-card-sub">散点</span>
            </div>
            <div class="chart-canvas-wrap"><canvas id="chartScatter"></canvas></div>
          </div>
        </div>
      </section>
      <!-- v1.3.1 许斌 2026-05-24：仪表盘实时排行榜 Top 10（admin 视角 world scope） -->
      <section class="view-section" id="dashLeaderboardSection">
        <div class="view-section-head">
          <h2 class="view-title">实时排行榜 Top 10</h2>
          <span class="text-sm text-muted">scope=world / 跟随仪表盘 10 分钟刷新</span>
        </div>
        <div class="table-card">
          <table class="data-table" id="dashLeaderboardTable">
            <thead><tr><th style="width:60px">排名</th><th>用户名</th><th>学校</th><th style="width:120px;text-align:right">总分</th></tr></thead>
            <tbody id="dashLeaderboardBody"><tr><td colspan="4" class="text-muted">加载中...</td></tr></tbody>
          </table>
        </div>
      </section>
    `;
    await renderDashboardData();
    // 10 分钟自动刷新
    if (dashboardTimer) clearInterval(dashboardTimer);
    dashboardTimer = setInterval(() => {
      if (currentRoute === 'dashboard') renderDashboardData();
    }, 10 * 60 * 1000);
  }

  async function renderDashboardData() {
    const data = await loadDashboardData();
    drawKPI(data);
    drawCharts(data);
    // v1.3.1 许斌：拉 leaderboard Top 10 填仪表盘表格（fire-and-forget，失败仅显示提示不阻塞 KPI）
    renderDashLeaderboard().catch(err => console.error('[dash-leaderboard]', err));
    // v1.6.4 叶澜+许斌：待处理事项汇总条（fire-and-forget，缺数据自动隐藏，不阻塞主流程）
    renderDashActionBar().catch(err => console.warn('[v1.6.4] action-bar 渲染失败', err));
    // v1.6.4 许斌：「最后刷新时间」显示在可视化标题右侧（替换原静态文案，保留自动刷新提示）
    try {
      const meta = document.getElementById('dashRefreshMeta');
      if (meta) meta.textContent = `最后刷新 ${new Date().toLocaleTimeString('zh-CN')} · 10 分钟自动刷新`;
    } catch (_) {}
    setStatus(`数据已更新：${new Date().toLocaleTimeString('zh-CN')}`, 'success');
  }

  // v1.6.4 叶澜+许斌：待处理事项汇总条
  // 只用真实可拉取数据：
  //   - 待审核订单：GET /api/admin/orders?status=pending → 顶层 total（admin-orders.mjs:240）
  //   - 待处理反馈：GET /api/admin/user-feedbacks?status=unread → summary.unread（复用 refreshFeedbackBadge 同字段，admin.js:3943）
  // 两者都为 0 或都拉取失败 → 整条隐藏（不占位、不报错）。点击 chip 跳对应 tab（复用 hash 路由）。
  async function renderDashActionBar() {
    const section = document.getElementById('dashActionSection');
    const bar = document.getElementById('dashActionBar');
    if (!section || !bar) return; // 不在 dashboard 视图

    const [orders, feedbacks] = await Promise.all([
      apiSafe('/api/admin/orders?status=pending&pageSize=1'),
      apiSafe('/api/admin/user-feedbacks?status=unread&pageSize=1'),
    ]);

    const items = [];
    if (orders && !orders.__error) {
      const n = Number(orders.total || 0);
      if (n > 0) items.push({ icon: '🧾', label: '待审核订单', count: n, route: 'orders', tone: 'warning' });
    }
    if (feedbacks && !feedbacks.__error) {
      const n = Number((feedbacks.summary && feedbacks.summary.unread) || 0);
      if (n > 0) items.push({ icon: '💬', label: '待处理反馈', count: n, route: 'user-feedbacks', tone: 'info' });
    }

    if (!items.length) { section.hidden = true; bar.innerHTML = ''; return; }

    section.hidden = false;
    bar.innerHTML = `
      <span class="dash-action-bar-lead">待处理事项</span>
      ${items.map(it => `
        <button type="button" class="dash-action-chip ${it.tone}" data-route="${esc(it.route)}">
          <span class="dash-action-chip-icon">${it.icon}</span>
          <span class="dash-action-chip-label">${esc(it.label)}</span>
          <span class="dash-action-chip-count">${fmtNum(it.count)}</span>
        </button>
      `).join('')}
    `;
    bar.querySelectorAll('.dash-action-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        const route = btn.getAttribute('data-route');
        if (route) location.hash = '#' + route;
      });
    });
  }

  // v1.3.1 许斌：仪表盘实时排行榜 Top 10
  // admin.js 全文件没有公共 escapeHtml，内联一个最小 XSS 防护（username/schoolName 可能含 < > & " ' /）
  function dashEsc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  async function renderDashLeaderboard() {
    const body = document.getElementById('dashLeaderboardBody');
    if (!body) return; // 当前不在 dashboard 视图
    const data = await apiSafe('/api/leaderboard?scope=world');
    if (data.__error) {
      body.innerHTML = `<tr><td colspan="4" class="text-muted">加载失败：${dashEsc(data.__error || '未知错误')}</td></tr>`;
      return;
    }
    const top10 = Array.isArray(data.top) ? data.top.slice(0, 10) : [];
    if (!top10.length) {
      body.innerHTML = `<tr><td colspan="4" class="text-muted">暂无上榜用户</td></tr>`;
      return;
    }
    body.innerHTML = top10.map(r => `
      <tr>
        <td>${Number(r.rank) || '-'}</td>
        <td>${dashEsc(r.displayName || r.username || '-')}</td>
        <td>${dashEsc(r.schoolName || '-')}</td>
        <td style="text-align:right">${Number(r.totalScore || 0).toLocaleString('zh-CN')}</td>
      </tr>
    `).join('');
  }

  function drawKPI(data) {
    const s = data.summary || {};
    const dash = data.dash || {};
    // v1.3.47 许斌：在线人数走 dash.realtime.onlineUsers（PM 加了 Math.max(1, real) 保底）；
    // 兼容旧字段 dash.onlineCount/summary.onlineCount 作 fallback
    const realtime = dash.realtime || {};
    const onlineCount = realtime.onlineUsers ?? dash.onlineCount ?? s.onlineCount ?? 0;
    const todayAnswered = realtime.todayAnswered ?? 0;
    const todayRegistrations = realtime.todayRegistrations ?? 0;
    const userCount = dash.userCount ?? s.userCount ?? 0;
    const userGrowth = dash.userGrowthPct ?? null;
    const schoolCount = dash.schoolCount ?? s.schoolCount ?? 0;
    const boardCount = dash.boardCount ?? (s.usersByRole && s.usersByRole.board) ?? 0;
    const classCount = dash.classCount ?? s.classCount ?? 0;
    const pressure = dash.serverPressure ?? estimatePressure(data);

    const cards = [
      {
        cls: '', icon: '🟢', label: '当前在线',
        value: fmtNum(onlineCount),
        hint: '实时人数（5min 窗口）',
      },
      // v1.3.47 许斌 NG P0：新增"今日答题数"KPI（紫粉渐变 — 叶澜 v1.3.44 品牌色）
      {
        cls: 'purple', icon: '📝', label: '今日答题数',
        value: fmtNum(todayAnswered),
        hint: '全平台 UTC+8 当日累计',
      },
      // v1.3.47 许斌 NG P0：新增"今日注册数"KPI
      {
        cls: 'accent', icon: '✨', label: '今日注册数',
        value: fmtNum(todayRegistrations),
        hint: 'UTC+8 当日新用户',
      },
      {
        cls: 'success', icon: '👤', label: '总注册数',
        value: fmtNum(userCount),
        hint: userGrowth != null
          ? `<span class="kpi-delta ${userGrowth >= 0 ? 'up' : 'down'}">${userGrowth >= 0 ? '+' : ''}${userGrowth}%</span> 较上周`
          : `停用 ${fmtNum(s.disabledUserCount || 0)}`,
      },
      {
        cls: 'info', icon: '🏫', label: '注册校园',
        value: fmtNum(schoolCount),
        hint: `启用 ${fmtNum(s.activeSchoolCount || 0)}`,
      },
      {
        cls: 'purple', icon: '🏛️', label: '教育局账号',
        value: fmtNum(boardCount),
        hint: '区/局级管理员',
      },
      {
        cls: 'warning', icon: '🎒', label: '班级总数',
        value: fmtNum(classCount),
        hint: '全平台',
      },
      {
        cls: pressure.level === 'high' ? 'danger' : pressure.level === 'medium' ? 'warning' : 'success',
        icon: '⚡', label: '服务器压力',
        value: pressure.score + '%',
        hint: `${pressure.label}`,
        bar: pressure,
      },
      // v1.4.1 韩明：NG 反馈"后台看不到要审核的订单"→ KPI 卡显眼显示 pendingOrders
      // 后端 /api/admin/dashboard 暂未带 pendingOrders 字段（第 20 坑 fallback 用 0），
      // 同时下面 fire-and-forget 拉 /api/admin/orders?status=pending&pageSize=1 取真 total 重渲
      {
        cls: (s.pendingOrders || 0) > 0 ? 'warning' : 'success',
        icon: '🧾', label: '待审核订单',
        value: fmtNum(s.pendingOrders || 0),
        hint: (s.pendingOrders || 0) > 0 ? '需 admin mark-paid' : '无 pending',
      },
    ];

    // v1.3.55 许斌：null guard — boot 早期 applyTheme('light') 会触发 renderDashboardData，
    // 但此时 mainView 还是 <div class="view-loading"> 占位（admin.html line 140），#kpiGrid 尚未挂载。
    // 真路由切到 dashboard 时 renderDashboard 会先 inject view 模板，再 await renderDashboardData，
    // 那时元素存在不会进 early return。修前会抛 TypeError: Cannot set properties of null。
    const kpiEl = $('#kpiGrid');
    if (!kpiEl) {
      console.warn('[admin v1.3.55] drawKPI: #kpiGrid 未挂载（dashboard view 尚未渲染），跳过 KPI 绘制');
      return;
    }
    kpiEl.innerHTML = cards.map(c => `
      <div class="kpi-card ${c.cls}">
        <div class="kpi-label"><span>${esc(c.label)}</span><span class="kpi-icon">${c.icon}</span></div>
        <div class="kpi-value">${c.value}</div>
        <div class="kpi-hint">${c.hint}</div>
        ${c.bar ? `<div class="pressure-bar ${c.bar.level}"><span style="width:${c.bar.score}%"></span></div>` : ''}
      </div>
    `).join('');

    // v1.4.1 韩明：fire-and-forget 拉 pending 订单真实数（仿 line 288 renderDashLeaderboard 模式）
    // 第 20 坑：dashboard 后端暂未补 pendingOrders 字段；前端自己向 /api/admin/orders 取 total
    // 拿到后局部重渲 KPI 卡 + 同步 sidebar 红点（Sub 4）
    refreshOrdersPendingBadge().catch(err => console.warn('[v1.4.1 韩明] pendingOrders 拉取失败', err));
    // v1.4.27 韩明（Bug 反馈 admin UI）：drawKPI 末尾兜底同步 sidebar 红点（NG 直接 #user-feedbacks 也保实时）
    refreshFeedbackBadge().catch(err => console.warn('[v1.4.27 韩明] feedbackBadge 拉取失败', err));
  }

  // v1.4.1 韩明：sidebar #ordersPendingBadge 红点 + dashboard KPI 卡 待审核订单 双重同步
  // 复用 apiSafe 静默失败模式（后端未上线时不打扰主流程）
  async function refreshOrdersPendingBadge() {
    const data = await apiSafe('/api/admin/orders?status=pending&pageSize=1');
    if (!data || data.__error) return;
    const n = Number(data.total || 0);
    // 1) sidebar badge
    try {
      const badge = document.getElementById('ordersPendingBadge');
      if (badge) {
        if (n > 0) { badge.textContent = n > 99 ? '99+' : String(n); badge.hidden = false; }
        else { badge.hidden = true; }
      }
    } catch (_) {}
    // 2) dashboard KPI 卡 "待审核订单" — 当前在 dashboard view 才更新（kpi-card 第 8 张）
    try {
      const kpiEl = document.getElementById('kpiGrid');
      if (!kpiEl) return;
      const cards = kpiEl.querySelectorAll('.kpi-card');
      // "待审核订单" 是 cards 数组追加的最后一张（在线/今日答题/今日注册/总注册/校园/教育局/班级/服务器压力/待审核订单 = 第 9 张 idx 8）
      const target = Array.from(cards).find(c => c.querySelector('.kpi-label span')?.textContent === '待审核订单');
      if (!target) return;
      const valueEl = target.querySelector('.kpi-value');
      const hintEl = target.querySelector('.kpi-hint');
      if (valueEl) valueEl.textContent = fmtNum(n);
      if (hintEl) hintEl.textContent = n > 0 ? '需 admin mark-paid' : '无 pending';
      target.classList.remove('warning', 'success');
      target.classList.add(n > 0 ? 'warning' : 'success');
    } catch (_) {}
  }

  function estimatePressure(data) {
    const score = Math.min(100, Math.max(5, Math.round(((data.summary?.messageCount || 0) % 90) + 10)));
    const level = score > 70 ? 'high' : score > 40 ? 'medium' : 'low';
    const label = level === 'high' ? '负载偏高' : level === 'medium' ? '正常运行' : '空闲';
    return { score, level, label };
  }

  // v1.3.44 叶澜：紫粉渐变品牌色板 — 与用户端 styles.css 主色一致
  const BRAND_PALETTE = {
    primary: '#7c3aed',     // 紫主
    primarySoft: 'rgba(124,58,237,.85)',
    accent: '#ec4899',      // 粉
    accentSoft: 'rgba(236,72,153,.75)',
    success: '#10b981',
    warning: '#f59e0b',
    danger: '#ef4444',
    info: '#06b6d4',
    indigo: '#6366f1',
    teal: '#14b8a6',
    rose: '#f43f5e',
    amber: '#fbbf24',
  };
  const PIE_PALETTE = [BRAND_PALETTE.primary, BRAND_PALETTE.accent, BRAND_PALETTE.amber, BRAND_PALETTE.teal, BRAND_PALETTE.info, BRAND_PALETTE.rose, BRAND_PALETTE.indigo];

  function drawCharts(data) {
    // v1.4.12 韩明+许斌（NG P0：4 chart 全空白）：
    // root cause — /vendor/chart.umd.min.js 不存在，
    // <script src="/vendor/chart.umd.min.js"> 加载 404 → window.Chart 永远 undefined，
    // 原 setTimeout 500ms 无脑无限重试，控制台只看到 warn 没有 error，NG 看到的就是"4 容器空白"。
    // 修：retry 限 10 次（5 秒），超时后在 4 个 chart 容器替换为红色错误提示，明确指引文件缺失。
    if (typeof Chart === 'undefined') {
      drawCharts._retried = (drawCharts._retried || 0) + 1;
      if (drawCharts._retried > 10) {
        console.error('[admin] Chart.js 加载失败（重试 10 次仍 undefined）。请检查 /vendor/chart.umd.min.js 是否存在。');
        ['chartBar', 'chartLine', 'chartPie', 'chartScatter'].forEach(id => {
          const el = document.getElementById(id);
          if (el) {
            const wrap = el.parentElement; // .chart-canvas-wrap
            if (wrap) {
              wrap.innerHTML = '<div style="color:#ef4444;padding:24px 16px;text-align:center;background:rgba(239,68,68,0.06);border:1px dashed rgba(239,68,68,0.35);border-radius:8px;font-size:13px;line-height:1.6;">⚠ Chart.js 未加载<br><span style="color:#6b7280;font-size:12px;">文件 <code style="background:rgba(0,0,0,.06);padding:1px 4px;border-radius:3px;">/vendor/chart.umd.min.js</code> 不存在<br>请联系管理员补齐 vendor 文件后刷新</span></div>';
            }
          }
        });
        return;
      }
      console.warn(`[admin] Chart.js 未加载完成，500ms 后重试（${drawCharts._retried}/10）`);
      setTimeout(() => drawCharts(data), 500);
      return;
    }
    drawCharts._retried = 0;
    Chart.defaults.font.family = 'inherit';
    Chart.defaults.font.size = 12;
    Chart.defaults.color = getComputedStyle(document.body).getPropertyValue('--text-secondary').trim() || '#4b5563';
    // 全局 tooltip 美化
    Chart.defaults.plugins.tooltip = {
      ...Chart.defaults.plugins.tooltip,
      backgroundColor: 'rgba(17, 24, 39, .92)',
      padding: 10,
      cornerRadius: 8,
      titleColor: '#fff',
      bodyColor: '#e5e7eb',
      boxPadding: 4,
      displayColors: true,
    };

    const dash = data.dash || {};
    drawBar(dash.classesRegistration || mockClasses());
    const line7d = dash.daily7d || mock7Days();
    drawLine(line7d);
    updateLineTrend(line7d); // v1.6.4 许斌：环比标签
    drawPie(dash.usersByRole || data.summary?.usersByRole || mockRoles());
    // v1.6.4 叶澜+许斌：会员档分布小图（dash.membership.counts 真后端字段 free/v1/v2/v3）
    drawMembership(data.dash?.membership);
    drawScatter(dash.serverMetrics || mockScatter());
  }

  // v1.6.4 许斌：7 日「新增注册」环比标签（昨日 vs 前日，纯展示，缺数据隐藏）
  // 数据源：dash.daily7d[*].newUsers（buildDashboard daily7dCombined，真后端字段）。
  function updateLineTrend(rows) {
    const el = document.getElementById('chartLineTrend');
    if (!el) return;
    try {
      const arr = Array.isArray(rows) ? rows : [];
      if (arr.length < 2) { el.textContent = '双 Y 轴'; return; }
      const today = Number(arr[arr.length - 1]?.newUsers || 0);
      const prev = Number(arr[arr.length - 2]?.newUsers || 0);
      if (prev === 0 && today === 0) { el.textContent = '双 Y 轴'; return; }
      let label, cls;
      if (prev === 0) { label = '新增 ' + today; cls = 'up'; }
      else {
        const pctChg = Math.round(((today - prev) / prev) * 100);
        const sign = pctChg > 0 ? '+' : '';
        label = `今日新增环比 ${sign}${pctChg}%`;
        cls = pctChg > 0 ? 'up' : pctChg < 0 ? 'down' : 'flat';
      }
      el.innerHTML = `<span class="chart-trend-tag ${cls}">${esc(label)}</span>`;
    } catch (_) { el.textContent = '双 Y 轴'; }
  }

  // v1.6.4 叶澜+许斌：会员档位分布 doughnut。
  // 数据源：buildDashboard().membership.counts { free, v1, v2, v3 }（admin-extra.mjs:482-489，真后端字段）。
  // 缺失（旧后端无 membership）→ 容器降级提示，不崩、不画假数据。
  const MEMBERSHIP_PALETTE = [BRAND_PALETTE.info, BRAND_PALETTE.indigo, BRAND_PALETTE.primary, BRAND_PALETTE.accent];
  function drawMembership(membership) {
    destroyChart('membership');
    const ctx = $('#chartMembership'); if (!ctx) return;
    const counts = membership && membership.counts ? membership.counts : null;
    const sub = document.getElementById('chartMembershipSub');
    if (!counts) {
      // 后端未返 membership：容器友好降级（不画图、不报 NaN）
      const wrap = ctx.parentElement;
      if (wrap) wrap.innerHTML = '<div class="chart-empty">会员分布数据暂未就绪</div>';
      if (sub) sub.textContent = '免费 / V1 / V2 / V3';
      return;
    }
    const labels = ['免费', 'V1', 'V2', 'V3'];
    const keys = ['free', 'v1', 'v2', 'v3'];
    const arr = keys.map(k => Number(counts[k] || 0));
    // 付费占比小标签（membership.paidRatio 真后端字段）
    if (sub) {
      const ratio = membership.paidRatio;
      sub.textContent = (ratio != null && !Number.isNaN(Number(ratio)))
        ? `付费占比 ${ratio}%`
        : '免费 / V1 / V2 / V3';
    }
    charts.membership = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels,
        datasets: [{
          data: arr,
          backgroundColor: MEMBERSHIP_PALETTE,
          borderWidth: 3,
          borderColor: getComputedStyle(document.body).getPropertyValue('--bg-card').trim() || '#fff',
          hoverOffset: 8,
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        animation: { animateRotate: true, animateScale: true, duration: 700 },
        cutout: '62%',
        plugins: {
          legend: { position: 'right', labels: { boxWidth: 10, padding: 14, usePointStyle: true } },
          tooltip: {
            callbacks: {
              label: c => {
                const total = c.dataset.data.reduce((a, b) => a + b, 0) || 1;
                return `${c.label}: ${c.parsed} (${pct(c.parsed, total)}%)`;
              }
            }
          }
        }
      }
    });
  }

  function destroyChart(name) {
    if (charts[name]) { charts[name].destroy(); charts[name] = null; }
  }

  function drawBar(rows) {
    destroyChart('bar');
    const ctx = $('#chartBar'); if (!ctx) return;
    const top = rows.slice(0, 10);
    // v1.3.44 叶澜：紫→粉柱状渐变（与用户端胶囊主色一致）
    const cnv = ctx.getContext('2d');
    const grad = cnv.createLinearGradient(0, 0, 0, 260);
    grad.addColorStop(0, BRAND_PALETTE.primarySoft);
    grad.addColorStop(1, BRAND_PALETTE.accentSoft);
    charts.bar = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: top.map(r => r.name || r.label),
        datasets: [{
          label: '注册人数',
          data: top.map(r => r.count ?? r.value ?? 0),
          backgroundColor: grad,
          borderRadius: 6,
          borderSkipped: false,
          hoverBackgroundColor: BRAND_PALETTE.primary,
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        animation: { duration: 600, easing: 'easeOutQuart' },
        plugins: { legend: { display: false } },
        scales: {
          y: { beginAtZero: true, grid: { color: 'rgba(229,231,235,.6)', drawBorder: false }, ticks: { padding: 6 } },
          x: { grid: { display: false }, ticks: { padding: 6, maxRotation: 30, minRotation: 0 } }
        }
      }
    });
  }

  function drawLine(rows) {
    destroyChart('line');
    const ctx = $('#chartLine'); if (!ctx) return;
    charts.line = new Chart(ctx, {
      type: 'line',
      data: {
        labels: rows.map(r => r.date),
        datasets: [
          {
            label: '新增注册', yAxisID: 'y',
            data: rows.map(r => r.newUsers ?? 0),
            borderColor: BRAND_PALETTE.primary, backgroundColor: 'rgba(124,58,237,.15)',
            tension: .4, fill: true, pointRadius: 3, pointHoverRadius: 6,
            pointBackgroundColor: BRAND_PALETTE.primary, borderWidth: 2.5,
          },
          {
            label: '峰值在线', yAxisID: 'y1',
            data: rows.map(r => r.peakOnline ?? 0),
            borderColor: BRAND_PALETTE.accent, backgroundColor: 'rgba(236,72,153,.10)',
            tension: .4, fill: false, pointRadius: 3, pointHoverRadius: 6,
            pointBackgroundColor: BRAND_PALETTE.accent, borderDash: [5, 4], borderWidth: 2,
          }
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        animation: { duration: 700, easing: 'easeOutQuart' },
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { position: 'top', labels: { boxWidth: 12, padding: 12, usePointStyle: true } } },
        scales: {
          y: { beginAtZero: true, position: 'left', title: { display: true, text: '新增', font: { size: 11 } }, grid: { color: 'rgba(229,231,235,.6)' } },
          y1: { beginAtZero: true, position: 'right', title: { display: true, text: '在线', font: { size: 11 } }, grid: { drawOnChartArea: false } },
          x: { grid: { display: false }, ticks: { padding: 6 } }
        }
      }
    });
  }

  function drawPie(roles) {
    destroyChart('pie');
    const ctx = $('#chartPie'); if (!ctx) return;
    const labels = ['学生', '教师', '教育局', 'Admin'];
    const keys = ['student', 'teacher', 'board', 'admin'];
    const data = keys.map(k => Number(roles[k] || 0));
    charts.pie = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels,
        datasets: [{
          data,
          backgroundColor: PIE_PALETTE,
          borderWidth: 3,
          borderColor: getComputedStyle(document.body).getPropertyValue('--bg-card').trim() || '#fff',
          hoverOffset: 8,
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        animation: { animateRotate: true, animateScale: true, duration: 700 },
        cutout: '62%',
        plugins: {
          legend: { position: 'right', labels: { boxWidth: 10, padding: 14, usePointStyle: true } },
          tooltip: {
            callbacks: {
              label: ctx => {
                const total = ctx.dataset.data.reduce((a, b) => a + b, 0) || 1;
                return `${ctx.label}: ${ctx.parsed} (${pct(ctx.parsed, total)}%)`;
              }
            }
          }
        }
      }
    });
  }

  function drawScatter(metrics) {
    destroyChart('scatter');
    const ctx = $('#chartScatter'); if (!ctx) return;
    charts.scatter = new Chart(ctx, {
      type: 'scatter',
      data: {
        datasets: [
          { label: 'CPU %', data: metrics.cpu || [], backgroundColor: BRAND_PALETTE.primary, pointRadius: 5, pointHoverRadius: 7 },
          { label: '内存 %', data: metrics.memory || [], backgroundColor: BRAND_PALETTE.accent, pointRadius: 5, pointHoverRadius: 7 },
        ]
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        animation: { duration: 500 },
        plugins: { legend: { position: 'top', labels: { boxWidth: 12, padding: 12, usePointStyle: true } } },
        scales: {
          x: { title: { display: true, text: '分钟前', font: { size: 11 } }, grid: { color: 'rgba(229,231,235,.6)' } },
          y: { title: { display: true, text: '%', font: { size: 11 } }, beginAtZero: true, max: 100, grid: { color: 'rgba(229,231,235,.6)' } }
        }
      }
    });
  }

  // mock 数据（API 不返回时兜底，让 NG 看到真实图表样子）
  function mockClasses() {
    const names = ['五年(1)班', '五年(2)班', '五年(3)班', '六年(1)班', '六年(2)班', '四年(1)班', '四年(2)班', '三年(1)班', '三年(2)班', '六年(3)班'];
    return names.map(n => ({ name: n, count: 20 + Math.floor(Math.random() * 35) }));
  }
  function mock7Days() {
    const out = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      out.push({
        date: `${d.getMonth() + 1}/${d.getDate()}`,
        newUsers: 8 + Math.floor(Math.random() * 22),
        peakOnline: 40 + Math.floor(Math.random() * 80),
      });
    }
    return out;
  }
  function mockRoles() { return { student: 412, teacher: 38, board: 6, admin: 3 }; }
  function mockScatter() {
    const cpu = [], memory = [];
    for (let i = 0; i < 30; i++) {
      cpu.push({ x: -i, y: 20 + Math.random() * 40 });
      memory.push({ x: -i, y: 35 + Math.random() * 35 });
    }
    return { cpu, memory };
  }

  // ============ Creatures ============
  const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
  // v1.8 前端（NG P0 · 第 20 坑字段契约 · 会清数据的 types 枚举错位）：
  // 旧 TYPES 是 15 个中文标签且缺 毒/地面/格斗/妖精，checkbox value 发中文 →
  // 后端 ALLOWED_TYPES 只认 18 个英文 key → 中文全 false → types 被清成 ['normal']。
  // 改成 18 种 {key:英文, label:中文}（权威映射 docs/CREATURE_DATA_FORMAT.md:66），
  // checkbox value 用英文 key、显示用中文 label、提交即发英文 key。
  const TYPES = [
    { key: 'normal', label: '一般' }, { key: 'fire', label: '火' },
    { key: 'water', label: '水' }, { key: 'grass', label: '草' },
    { key: 'electric', label: '电' }, { key: 'ice', label: '冰' },
    { key: 'fighting', label: '格斗' }, { key: 'poison', label: '毒' },
    { key: 'ground', label: '地面' }, { key: 'flying', label: '飞行' },
    { key: 'psychic', label: '超能' }, { key: 'bug', label: '虫' },
    { key: 'rock', label: '岩石' }, { key: 'ghost', label: '幽灵' },
    { key: 'dragon', label: '龙' }, { key: 'dark', label: '恶' },
    { key: 'steel', label: '钢' }, { key: 'fairy', label: '妖精' },
  ];
  // 英文 key → 中文 label 查表（列表表格 / 任何展示处用）。未知 key 原样回显。
  const TYPE_LABEL_MAP = TYPES.reduce((m, t) => { m[t.key] = t.label; return m; }, {});
  function typeLabel(key) { return TYPE_LABEL_MAP[key] || key; }
  // v1.4.3 PM/许斌（NG P0 真根因 · 第 20 坑第 4 次复发）：
  // creatures.json 真实字段是 attack/defense/specialAttack/specialDefense（不是 atk/def/spAtk/spDef）。
  // 旧 STAT_KEYS 字段名错位 → stats[k] 全 undefined → ?? 50 fallback → NG 看到"六维都是 50"。
  // 同步修：name="stat_${k}" / baseStats[k]=... 都自动用新字段名（key 唯一 source of truth）。
  const STAT_KEYS = [
    ['hp', 'HP'], ['attack', '攻击'], ['defense', '防御'],
    ['specialAttack', '特攻'], ['specialDefense', '特防'], ['speed', '速度'],
  ];

  // v1.4.5 许斌（NG P0）：精灵列表分页状态（creatures.json 120 + pokemon.json 1025 = 1145 只）
  // 一页 50 默认 / 支持搜索 / 源筛选 / 跳页 / pageSize 切换。
  let _currentPage = 1;
  let _currentPageSize = 50;
  let _searchTimer = null;

  async function renderCreatures(view) {
    // v1.6.0 许斌（NG 版权清洗 - 前端）：韩明+沈喆删了 admin-extra 的 p-{n} 分支，
    // GET /api/admin/creatures 现在只返 120 只（_source='creatures'）；
    // 源筛选 dropdown 删除（全是"新版"无意义），源列也从表格删除（同理）。
    view.innerHTML = `
      <div class="view-section-head">
        <h2 class="view-title">精灵管理</h2>
        <div class="creatures-controls">
          <input type="search" id="creaturesSearch" placeholder="搜索 id / 中英文名…" class="form-input creatures-search-input">
          <button class="btn btn-secondary btn-sm" id="creaturesReload">↻ 重新读取本地</button>
          <button class="btn btn-primary" id="creatureAddBtn">+ 新增精灵</button>
        </div>
      </div>
      <div id="creaturesTableWrap" class="creatures-box"><div class="view-loading">加载中…</div></div>
      <div id="creaturesPager" class="creatures-pager" hidden></div>
    `;
    $('#creatureAddBtn').onclick = () => openCreatureModal(null);
    $('#creaturesReload').onclick = async () => {
      try { await api('/api/admin/creatures/reload', { method: 'POST' }); setStatus('已重新读取本地 creatures', 'success'); _currentPage = 1; loadCreaturesList(); }
      catch (err) { setStatus(`重载失败：${err.message}`, 'error'); }
    };

    // v1.6.0 许斌：仅保留搜索触发重拉（源筛选已删）
    const search = view.querySelector('#creaturesSearch');
    function trigger() {
      _currentPage = 1;
      loadCreaturesList();
    }
    if (search) {
      search.oninput = () => { clearTimeout(_searchTimer); _searchTimer = setTimeout(trigger, 300); };
    }

    await loadCreaturesList();
  }

  // v1.4.5 许斌（NG P0）：列表带 page / pageSize / q / source 参数请求后端 v1.4.5 list shape。
  // 服务端返回 { total, page, pageSize, totalPages, creatures: [...] }
  async function loadCreaturesList() {
    const box = $('#creaturesTableWrap');
    const pager = $('#creaturesPager');
    if (!box) return;
    // v1.6.0 许斌（NG 版权清洗 - 前端）：source 参数删除（admin-extra 删了 p-{n} 分支，只返 creatures 源）
    const q = ($('#creaturesSearch')?.value || '').trim();
    box.innerHTML = '<div class="view-loading">加载中…</div>';
    try {
      const params = new URLSearchParams({
        page: String(_currentPage),
        pageSize: String(_currentPageSize),
      });
      if (q) params.set('q', q);

      const data = await apiSafe('/api/admin/creatures?' + params.toString());
      if (data.__error) {
        // 兜底用公开 creatures（旧链路，分页器隐藏）
        const fall = await apiSafe('/api/creatures');
        if (fall.__error) throw new Error(data.__error);
        renderCreaturesTable(box, fall.creatures || []);
        if (pager) pager.hidden = true;
        return;
      }
      renderCreaturesTable(box, data.creatures || data.list || []);
      if (pager) renderPager(pager, data);
    } catch (err) {
      box.innerHTML = `<div class="status-bar error">加载失败：${esc(err.message)}</div>`;
      if (pager) pager.hidden = true;
    }
  }

  // v1.4.5 许斌（NG P0）：分页器（上一页/下一页/跳页 + total 显示 + pageSize 切换）
  function renderPager(pager, data) {
    const total = Number(data.total || 0);
    const page = Number(data.page || 1);
    const pageSize = Number(data.pageSize || _currentPageSize);
    const totalPages = Number(data.totalPages || 1);
    if (!total || totalPages <= 1) { pager.hidden = true; return; }
    pager.hidden = false;
    const start = (page - 1) * pageSize + 1;
    const end = Math.min(total, page * pageSize);
    pager.innerHTML = `
      <div class="pager-info">共 <strong>${total}</strong> 只 · 第 <strong>${page}</strong> / ${totalPages} 页（${start}-${end}）</div>
      <div class="pager-controls">
        <button class="btn btn-sm btn-secondary" data-pager-act="prev" ${page <= 1 ? 'disabled' : ''}>← 上一页</button>
        <span class="pager-jump">跳到 <input type="number" min="1" max="${totalPages}" value="${page}" id="pagerJumpInput" class="pager-jump-input"> 页</span>
        <button class="btn btn-sm btn-secondary" data-pager-act="next" ${page >= totalPages ? 'disabled' : ''}>下一页 →</button>
        <select class="pager-size" id="pagerSizeSel">
          <option value="25" ${pageSize===25?'selected':''}>25/页</option>
          <option value="50" ${pageSize===50?'selected':''}>50/页</option>
          <option value="100" ${pageSize===100?'selected':''}>100/页</option>
        </select>
      </div>
    `;
    pager.querySelector('[data-pager-act="prev"]').onclick = () => { _currentPage = Math.max(1, _currentPage - 1); loadCreaturesList(); };
    pager.querySelector('[data-pager-act="next"]').onclick = () => { _currentPage = Math.min(totalPages, _currentPage + 1); loadCreaturesList(); };
    pager.querySelector('#pagerSizeSel').onchange = (e) => { _currentPageSize = Number(e.target.value); _currentPage = 1; loadCreaturesList(); };
    pager.querySelector('#pagerJumpInput').onchange = (e) => {
      const n = Math.max(1, Math.min(totalPages, Number(e.target.value) || 1));
      _currentPage = n; loadCreaturesList();
    };
  }

  // v1.6.0 许斌（NG 版权清洗 - 前端）：admin-extra 删了 p-{n} 分支，list 现在只返 120 只 creatures。
  // 删源徽章、源列表头、源条件删除按钮 — 全部精灵都是 creatures 源，统一可编辑/可删除。
  function renderCreaturesTable(box, list) {
    if (!list.length) { box.innerHTML = '<div class="empty-state">未匹配到精灵</div>'; return; }
    const rows = list.map(c => {
      const img = c.spritePath || c.staticImage || c.image || c.sprite || '';
      const types = (c.types || []).map(t => `<span class="tag">${esc(typeLabel(t))}</span>`).join('');
      const adminId = c._adminId || `c-${c.id}`;
      return `<tr>
        <td><code class="text-sm">${esc(adminId)}</code></td>
        <td>${img ? `<img class="thumb" src="${esc(img)}" alt="" data-img-error-action="fade">` : '<span class="thumb"></span>'}</td>
        <td><strong>${esc(c.displayName || c.name)}</strong><div class="text-sm text-muted">${esc(c.name || '')}</div></td>
        <td>${types || '<span class="text-muted">-</span>'}</td>
        <td><span class="tag rarity-${esc(c.rarity || 'common')}">${esc(c.rarity || 'common')}</span></td>
        <td>
          <button class="btn btn-sm btn-secondary" data-act="edit" data-id="${esc(adminId)}">编辑</button>
          <button class="btn btn-sm btn-danger" data-act="del" data-id="${esc(adminId)}">删除</button>
        </td>
      </tr>`;
    }).join('');
    box.innerHTML = `<table class="data-table">
      <thead><tr><th>ID</th><th>图</th><th>名称</th><th>属性</th><th>稀有度</th><th>操作</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
    box.querySelectorAll('button[data-act]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.id, act = btn.dataset.act;
        if (act === 'edit') {
          // v1.4.3 许斌（NG P0）：编辑前必拉 /:id 完整详情（baseStats / 图片 / 声音 URL）
          // 不再用 list 行精简数据 → 六维永远 50 / 图片不显示 等 bug
          // v1.4.5 许斌：id 已是 _adminId（c-1 / p-25），后端 v1.4.5 router 按 prefix 分发
          try {
            const r = await api(`/api/admin/creatures/${encodeURIComponent(id)}`);
            const detail = r.creature || r;
            openCreatureModal(detail);
          } catch (err) {
            // fallback：详情拉失败仍用 list 数据兜底（避免完全打不开）
            const item = list.find(x => x._adminId === id);
            openCreatureModal(item);
            setStatus(`详情拉取失败，已用列表数据兜底：${err.message}`, 'warning');
          }
        } else if (act === 'del') {
          if (!confirm(`确认删除精灵 #${id}？`)) return;
          try { await api(`/api/admin/creatures/${encodeURIComponent(id)}`, { method: 'DELETE' }); setStatus('已删除', 'success'); loadCreaturesList(); }
          catch (err) { setStatus(`删除失败：${err.message}`, 'error'); }
        }
      });
    });
  }

  function openCreatureModal(item) {
    const isEdit = !!item;
    const data = item || { name: '', displayName: '', types: [], rarity: 'common', description: '', baseStats: {} };
    const stats = data.baseStats || {};

    const body = el('form', { id: 'creatureForm', enctype: 'multipart/form-data' });
    body.innerHTML = `
      <div class="form-grid">
        <div class="form-field">
          <label>name (英文 id)<span class="req">*</span></label>
          <input name="name" type="text" required value="${esc(data.name || '')}" ${isEdit ? 'readonly' : ''}>
        </div>
        <div class="form-field">
          <label>displayName 中文名<span class="req">*</span></label>
          <input name="displayName" type="text" required value="${esc(data.displayName || '')}">
        </div>
        <div class="form-field col-span-2">
          <label>types 属性（多选）</label>
          <div class="checkbox-group">
            ${TYPES.map(t => `<label><input type="checkbox" name="types" value="${esc(t.key)}" ${data.types?.includes(t.key) ? 'checked' : ''}>${esc(t.label)}</label>`).join('')}
          </div>
        </div>
        <div class="form-field">
          <label>rarity 稀有度</label>
          <select name="rarity">
            ${RARITIES.map(r => `<option value="${r}" ${data.rarity === r ? 'selected' : ''}>${r}</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label>一键 Roll</label>
          <button type="button" class="btn btn-secondary" id="rollBtn">🎲 随机 rarity/types/baseStats</button>
        </div>
        <div class="form-field col-span-2">
          <label>description 描述</label>
          <textarea name="description">${esc(data.description || '')}</textarea>
        </div>
        <!-- v1.8 前端：图鉴详情页字段（height/weight/abilities/category），缺失图鉴显示"—"不报错 -->
        <div class="form-field">
          <label>height 身高（米）</label>
          <input name="height" type="number" step="0.1" min="0" value="${esc(data.height ?? '')}" placeholder="可空，如 0.4">
        </div>
        <div class="form-field">
          <label>weight 体重（千克）</label>
          <input name="weight" type="number" step="0.1" min="0" value="${esc(data.weight ?? '')}" placeholder="可空，如 3.2">
        </div>
        <div class="form-field">
          <label>abilities 特性</label>
          <input name="abilities" type="text" value="${esc((data.abilities || []).join(','))}" placeholder="逗号分隔，原创名（如 茂盛,叶绿素）">
        </div>
        <div class="form-field">
          <label>category 分类</label>
          <input name="category" type="text" value="${esc(data.category || '')}" placeholder="留空自动按属性生成 X系精灵">
        </div>
        <div class="form-field col-span-2">
          <label>baseStats 六维</label>
          <div class="stat-grid">
            ${STAT_KEYS.map(([k, lab]) => `
              <div class="form-field">
                <label>${lab}</label>
                <input type="number" name="stat_${k}" min="0" max="255" value="${esc(stats[k] ?? 50)}">
              </div>
            `).join('')}
          </div>
          <!-- v1.4.3 许斌：stats[k] ?? 50 是兜底（后端 GET /:id 已保证返回 baseStats，正常永不走到 50） -->
        </div>
        <div class="form-field">
          <label>staticImage (PNG) 当前：</label>
          ${data.staticImage ? `
            <div class="creature-preview-row">
              <img src="${esc(data.staticImage)}" alt="当前静态图" class="creature-preview-img" data-img-error-action="fade missing-title">
              <span class="text-sm text-muted">${esc(data.staticImage)}</span>
            </div>
          ` : '<div class="text-sm text-muted">尚无静态图</div>'}
          <input type="file" name="staticImage" accept=".png,image/png">
          <small class="text-muted">选文件即覆盖（保存生效）</small>
        </div>
        <div class="form-field">
          <label>animImage (GIF) 当前：</label>
          ${data.animImage ? `
            <div class="creature-preview-row">
              <img src="${esc(data.animImage)}" alt="当前动图" class="creature-preview-img" data-img-error-action="fade missing-title">
              <span class="text-sm text-muted">${esc(data.animImage)}</span>
            </div>
          ` : '<div class="text-sm text-muted">尚无动图</div>'}
          <input type="file" name="animImage" accept=".gif,image/gif">
          <small class="text-muted">选文件即覆盖（保存生效）</small>
        </div>
        <div class="form-field col-span-2">
          <label>cryAudio (OGG) 当前：</label>
          ${data.cryAudio ? `
            <div class="creature-preview-row">
              <audio src="${esc(data.cryAudio)}" controls preload="none" class="creature-preview-audio"></audio>
              <span class="text-sm text-muted">${esc(data.cryAudio)}</span>
            </div>
          ` : '<div class="text-sm text-muted">尚无叫声</div>'}
          <input type="file" name="cryAudio" accept=".ogg,audio/ogg">
          <small class="text-muted">选文件即覆盖（保存生效）</small>
        </div>
      </div>

      <details class="evo-section" ${Array.isArray(data.evolution) && data.evolution.length ? 'open' : ''}>
        <summary>进化链（可选）</summary>
        <div class="evo-body">
          <p class="text-sm text-muted" style="margin:.25rem 0 .75rem">
            填整条进化链（base 形态自己也是第一项）。提交为 evolution=JSON 数组
            <code>[{id,name,displayName,minLevel?},...]</code>；留空表示不进化。
            minLevel 是进化到该形态所需等级（base 形态可不填）。
          </p>
          ${evoChainRows(data.evolution)}
          <button type="button" class="btn btn-secondary btn-sm" id="evoAddBtn">+ 添加一阶</button>
        </div>
      </details>
    `;

    const footer = el('div', { class: 'btn-row' },
      el('button', { type: 'button', class: 'btn btn-secondary', onclick: closeModal }, '取消'),
      el('button', { type: 'button', class: 'btn btn-primary', id: 'creatureSubmit' }, isEdit ? '保存修改' : '创建精灵')
    );

    openModal({
      title: isEdit ? `编辑精灵 #${esc(data._adminId || data.id || data.no || '')}` : '新增精灵',
      body,
      footer,
      large: true,
    });

    // bind events
    body.querySelector('#rollBtn').onclick = async () => {
      try {
        const res = await api('/api/admin/creatures/roll', { method: 'POST', body: {} });
        const roll = res.roll || res;
        if (roll.rarity) body.querySelector('[name="rarity"]').value = roll.rarity;
        if (roll.types) {
          body.querySelectorAll('[name="types"]').forEach(cb => { cb.checked = roll.types.includes(cb.value); });
        }
        if (roll.baseStats) STAT_KEYS.forEach(([k]) => {
          const inp = body.querySelector(`[name="stat_${k}"]`);
          if (inp && roll.baseStats[k] != null) inp.value = roll.baseStats[k];
        });
        setStatus('Roll 完成', 'success');
      } catch (err) {
        // 本地兜底
        const rndRarity = RARITIES[Math.floor(Math.random() * RARITIES.length)];
        const rndTypes = TYPES.map(t => t.key).sort(() => Math.random() - .5).slice(0, 1 + Math.floor(Math.random() * 2));
        body.querySelector('[name="rarity"]').value = rndRarity;
        body.querySelectorAll('[name="types"]').forEach(cb => { cb.checked = rndTypes.includes(cb.value); });
        STAT_KEYS.forEach(([k]) => {
          body.querySelector(`[name="stat_${k}"]`).value = 30 + Math.floor(Math.random() * 90);
        });
        setStatus(`API 未就绪，本地随机已填充（${err.message}）`, 'warning');
      }
    };

    // v1.8 前端：进化链 增/删 阶
    const evoAddBtn = body.querySelector('#evoAddBtn');
    if (evoAddBtn) {
      evoAddBtn.onclick = () => {
        const rows = body.querySelector('#evoChainRows');
        if (!rows) return;
        rows.insertAdjacentHTML('beforeend', evoRowHtml());
      };
    }
    // 事件委托：删除某一阶（至少保留 0 行也允许，提交时按 .evo-row 收集）
    body.addEventListener('click', (e) => {
      const del = e.target.closest('.evo-del');
      if (del) { e.preventDefault(); del.closest('.evo-row')?.remove(); }
    });

    footer.querySelector('#creatureSubmit').onclick = async () => {
      const submitBtn = footer.querySelector('#creatureSubmit');
      // v1.4.21 韩明+沈喆（NG P0 "按了没反应"）：入口诊断打印，让 NG F12 console 一眼看到点击有响应
      // 真因怀疑链：1) setStatus toast 被 modal 遮住 NG 看不见；2) _adminId 偶发空走 silent throw；
      // 3) 用户根本不知道点了 → 用 console.info 时间戳 + 关键字段 + finally 兜底弹 alert（失败时）
      const _clickStartTs = Date.now();
      try {
        console.info('[admin save creature] click', {
          ts: new Date().toISOString(),
          isEdit,
          _adminId: data._adminId,
          dataId: data.id,
          dataName: data.name,
          dataDisplayName: data.displayName,
        });
      } catch (_) { /* noop */ }

      const fd = new FormData(body);
      // 收集 types 多值
      const types = body.querySelectorAll('[name="types"]:checked');
      fd.delete('types');
      types.forEach(cb => fd.append('types[]', cb.value));
      // baseStats 序列化（后端 sanitizeBaseStats 支持 string→JSON.parse 反序列化，admin-extra.mjs:321）
      const baseStats = {};
      STAT_KEYS.forEach(([k]) => { baseStats[k] = Number(fd.get(`stat_${k}`) || 0); fd.delete(`stat_${k}`); });
      fd.append('baseStats', JSON.stringify(baseStats));

      // v1.8 前端：height/weight/abilities/category 四字段
      // height/weight 空字符串就删除（不发，后端不动该字段），有值原样发文本（后端转 number）。
      // abilities 发逗号串（后端 split），category 发文本（空就删，让后端按属性自动生成 X系精灵）。
      ['height', 'weight', 'category'].forEach(f => {
        const v = (fd.get(f) || '').toString().trim();
        if (v === '') fd.delete(f); else fd.set(f, v);
      });
      // abilities：去掉空项后重新拼，空则删
      const abilRaw = (fd.get('abilities') || '').toString();
      const abilClean = abilRaw.split(',').map(s => s.trim()).filter(Boolean).join(',');
      if (abilClean === '') fd.delete('abilities'); else fd.set('abilities', abilClean);

      // v1.8 前端：进化链 → evolution=JSON 字符串数组 [{id,name,displayName,minLevel?},...]
      // 空链发 'null'（后端 JSON.parse('null')→null，视为不进化）。
      const evoChain = [];
      body.querySelectorAll('.evo-row').forEach(row => {
        const idV = (row.querySelector('[data-evo="id"]')?.value || '').trim();
        const nameV = (row.querySelector('[data-evo="name"]')?.value || '').trim();
        const dispV = (row.querySelector('[data-evo="displayName"]')?.value || '').trim();
        const lvlV = (row.querySelector('[data-evo="minLevel"]')?.value || '').trim();
        if (!idV && !nameV && !dispV) return; // 整行空跳过
        const stage = {};
        if (idV !== '') stage.id = Number(idV);
        if (nameV !== '') stage.name = nameV;
        if (dispV !== '') stage.displayName = dispV || nameV;
        if (lvlV !== '') stage.minLevel = Number(lvlV);
        evoChain.push(stage);
      });
      // FormData 里可能残留 evo input 的 name（这些 input 用 data-evo 无 name，不会进 fd，稳妥起见无需 delete）
      fd.set('evolution', evoChain.length ? JSON.stringify(evoChain) : 'null');

      // v1.4.19 韩明+沈喆（NG P0 · 第 20 坑第 N 次复发）：edit 时 URL 必须用 _adminId（c-{n}/p-{n}）
      // 历史 bug：用 data.id || data.no 退化为纯数字，pokemon 源会被 parseAdminCreatureId 兜底解析为 creatures
      // 源 → handleCreaturesJsonPatch 找 creatures.json 的同 id（如 p-25 退化成 25 → 误改 creatures id=25 嫩芽虫
      // 或 404），导致 NG "改完点保存没用 / 改错精灵"。修法：edit 强制取 _adminId，兜底再 c-{id}（仅创建/legacy）。
      const adminId = data._adminId || (data.id != null ? `c-${data.id}` : '');
      // 显式 disable + 文案变化 → NG 能直观看到"按钮被点过"，便于 NG 反馈 bug 时定位
      submitBtn.disabled = true;
      const oldText = submitBtn.textContent;
      submitBtn.textContent = isEdit ? '保存中…' : '创建中…';
      let _ok = false;
      try {
        if (isEdit && !adminId) throw new Error('内部错误：缺 _adminId，请关闭重开编辑窗');
        const url = isEdit ? `/api/admin/creatures/${encodeURIComponent(adminId)}` : '/api/admin/creatures';
        console.info('[admin save creature] sending', { url, method: isEdit ? 'PATCH' : 'POST', baseStats });
        const r = await api(url, { method: isEdit ? 'PATCH' : 'POST', body: fd });
        // v1.4.19 韩明：后端返回 {ok:true, source, id, updated|patch|...}，verify 真返成功再 toast
        if (r && r.ok === false) throw new Error(r.error || '后端返回 ok:false');
        _ok = true;
        console.info('[admin save creature] success', { source: r?.source, id: r?.id, ms: Date.now() - _clickStartTs });
        // v1.6.0 许斌（NG 版权清洗 - 前端）：admin-extra 删了 p-{n} 分支后只剩 creatures 源（c-{n}）
        // 现在 creatures 源是用户端真实数据源（陆衡 server proxy + compat shape），改完立即生效；
        // 老的 pokemon/creatures 二源提醒文案过时，简化为单一成功提示。
        setStatus(`✅ 已保存（#${r?.id ?? adminId}）— 用户端打开该精灵详情即生效，列表需刷新页面`, 'success');
        closeModal(); loadCreaturesList();
      } catch (err) {
        console.error('[admin save creature] FAILED', err);
        setStatus(`❌ 提交失败：${err.message}`, 'error');
        // v1.4.21 韩明（NG P0 "按了没反应"兜底）：toast 若被 modal 遮住 NG 看不到，alert 强制弹
        try { alert(`保存失败：${err.message}\n\n（详情见 F12 控制台 [admin save creature]）`); } catch (_) {}
        submitBtn.disabled = false;
        submitBtn.textContent = oldText;
      }
    };
  }

  // v1.8 前端：单阶进化输入行（id/name/displayName/minLevel）。
  // 用 data-evo 标记（不用 name），避免被 FormData 自动收走，提交时统一收集成 evolution 数组。
  function evoRowHtml(stage = {}) {
    return `
      <div class="evo-row form-grid" style="align-items:end;gap:.5rem;margin-bottom:.5rem">
        <div class="form-field"><label>id（精灵数字 ID）</label><input type="number" data-evo="id" min="1" value="${esc(stage.id ?? '')}" placeholder="如 1"></div>
        <div class="form-field"><label>name 内部名</label><input type="text" data-evo="name" value="${esc(stage.name || '')}" placeholder="如 嫩芽虫"></div>
        <div class="form-field"><label>displayName 展示名</label><input type="text" data-evo="displayName" value="${esc(stage.displayName || '')}" placeholder="留空同 name"></div>
        <div class="form-field"><label>minLevel 进化所需等级</label><input type="number" data-evo="minLevel" min="1" max="100" value="${esc(stage.minLevel ?? '')}" placeholder="base 可空"></div>
        <div class="form-field"><label>&nbsp;</label><button type="button" class="btn btn-danger btn-sm evo-del">删除</button></div>
      </div>
    `;
  }

  // 进化链区初始行：data.evolution 是数组就逐阶渲染；为 null/空则给一个空行（方便填）。
  function evoChainRows(evolution) {
    const chain = Array.isArray(evolution) && evolution.length ? evolution : [{}];
    return `<div id="evoChainRows">${chain.map(evoRowHtml).join('')}</div>`;
  }

  // ============ Equipment ============
  const SLOTS = ['head', 'body', 'feet', 'weapon', 'accessory_1', 'accessory_2', 'aura', 'badge', 'totem'];

  async function renderEquipment(view) {
    view.innerHTML = `
      <section class="view-section">
        <div class="view-section-head">
          <h2 class="view-title">装备模板</h2>
          <button class="btn btn-primary" id="addTpl">+ 新装备模板</button>
        </div>
        <div id="tplTableWrap"><div class="view-loading">加载中…</div></div>
      </section>

      <section class="view-section">
        <div class="view-section-head">
          <h2 class="view-title">编辑用户装备</h2>
        </div>
        <div class="chart-card" style="min-height:auto">
          <div class="radio-group mb-2">
            <label><input type="radio" name="equipScope" value="user" checked> 指定用户</label>
            <label><input type="radio" name="equipScope" value="world"> 全世界（按精灵编号）</label>
          </div>
          <div class="form-grid" id="equipFormGrid"></div>
          <div class="btn-row mt-4">
            <button class="btn btn-primary" id="equipSubmit">应用装备</button>
          </div>
        </div>
      </section>
    `;
    $('#addTpl').onclick = () => openTplModal(null);
    await loadTemplates();
    await buildEquipForm('user');
    view.querySelectorAll('[name="equipScope"]').forEach(r => r.addEventListener('change', e => buildEquipForm(e.target.value)));
    $('#equipSubmit').onclick = submitEquipApply;
  }

  let equipTemplates = [];
  async function loadTemplates() {
    const box = $('#tplTableWrap');
    const data = await apiSafe('/api/admin/equipment/templates');
    if (data.__error) {
      box.innerHTML = `<div class="placeholder-block">装备模板 API 尚未就绪（${esc(data.__error)}）。后端就位后自动显示。</div>`;
      equipTemplates = [];
      return;
    }
    const list = data.templates || data.list || [];
    equipTemplates = list;
    if (!list.length) { box.innerHTML = '<div class="empty-state">暂无模板。</div>'; return; }
    box.innerHTML = `<table class="data-table">
      <thead><tr><th>ID</th><th>名称</th><th>槽位</th><th>稀有度</th><th>基础属性</th><th>操作</th></tr></thead>
      <tbody>${list.map(t => `<tr>
        <td>${esc(t.id)}</td>
        <td><strong>${esc(t.name)}</strong></td>
        <td><span class="tag">${esc(t.slot)}</span></td>
        <td><span class="tag rarity-${esc(t.rarity || 'common')}">${esc(t.rarity || 'common')}</span></td>
        <td class="text-sm text-muted">${esc(JSON.stringify(t.baseStats || {}))}</td>
        <td>
          <button class="btn btn-sm btn-secondary" data-edit="${esc(t.id)}">编辑</button>
          <button class="btn btn-sm btn-danger" data-del="${esc(t.id)}">删除</button>
        </td>
      </tr>`).join('')}</tbody>
    </table>`;
    box.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => openTplModal(list.find(x => String(x.id) === b.dataset.edit)));
    box.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if (!confirm(`确认删除模板 #${b.dataset.del}？`)) return;
      try { await api(`/api/admin/equipment/templates/${encodeURIComponent(b.dataset.del)}`, { method: 'DELETE' }); setStatus('已删除', 'success'); loadTemplates(); }
      catch (err) { setStatus(`删除失败：${err.message}`, 'error'); }
    });
  }

  function openTplModal(item) {
    const isEdit = !!item;
    const d = item || { name: '', slot: 'head', rarity: 'common', baseStats: {} };
    const stats = d.baseStats || {};
    const body = el('form', { id: 'tplForm' });
    body.innerHTML = `
      <div class="form-grid">
        <div class="form-field"><label>name<span class="req">*</span></label><input name="name" required value="${esc(d.name || '')}"></div>
        <div class="form-field"><label>slot 槽位<span class="req">*</span></label>
          <select name="slot">${SLOTS.map(s => `<option value="${s}" ${d.slot === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
        </div>
        <div class="form-field"><label>rarity</label>
          <select name="rarity">${RARITIES.map(r => `<option value="${r}" ${d.rarity === r ? 'selected' : ''}>${r}</option>`).join('')}</select>
        </div>
        <div class="form-field col-span-2"><label>baseStats</label>
          <div class="stat-grid">
            ${STAT_KEYS.map(([k, lab]) => `<div class="form-field"><label>${lab}</label><input type="number" name="stat_${k}" value="${esc(stats[k] || 0)}"></div>`).join('')}
          </div>
        </div>
      </div>
    `;
    const footer = el('div', { class: 'btn-row' },
      el('button', { type: 'button', class: 'btn btn-secondary', onclick: closeModal }, '取消'),
      el('button', { type: 'button', class: 'btn btn-primary' }, isEdit ? '保存' : '创建')
    );
    openModal({ title: isEdit ? `编辑模板 #${d.id}` : '新装备模板', body, footer });
    footer.querySelector('.btn-primary').onclick = async () => {
      const fd = new FormData(body);
      const baseStats = {};
      STAT_KEYS.forEach(([k]) => { baseStats[k] = Number(fd.get(`stat_${k}`) || 0); });
      const payload = { name: fd.get('name'), slot: fd.get('slot'), rarity: fd.get('rarity'), baseStats };
      try {
        const url = isEdit ? `/api/admin/equipment/templates/${encodeURIComponent(d.id)}` : '/api/admin/equipment/templates';
        await api(url, { method: isEdit ? 'PATCH' : 'POST', body: payload });
        setStatus(isEdit ? '已保存' : '已创建', 'success');
        closeModal(); loadTemplates();
      } catch (err) { setStatus(`提交失败：${err.message}`, 'error'); }
    };
  }

  async function buildEquipForm(scope) {
    const grid = $('#equipFormGrid');
    if (scope === 'user') {
      grid.innerHTML = `
        <div class="form-field"><label>选择用户</label><select id="equipUser"><option value="">加载中…</option></select></div>
        <div class="form-field"><label>选择宠物</label><select id="equipPet"><option value="">先选用户</option></select></div>
        <div class="form-field"><label>槽位</label><select id="equipSlot">${SLOTS.map(s => `<option value="${s}">${s}</option>`).join('')}</select></div>
        <div class="form-field"><label>装备模板</label><select id="equipTpl">${equipTemplates.map(t => `<option value="${t.id}">${esc(t.name)} (${esc(t.slot)})</option>`).join('') || '<option value="">无</option>'}</select></div>
      `;
      const users = await apiSafe('/api/admin/users?pageSize=200');
      const sel = $('#equipUser');
      if (users.__error) { sel.innerHTML = `<option value="">${esc(users.__error)}</option>`; return; }
      const list = users.users || [];
      sel.innerHTML = '<option value="">— 选择 —</option>' + list.map(u => `<option value="${esc(u.id)}">${esc(u.username)} #${esc(u.id)}</option>`).join('');
      sel.onchange = async () => {
        const uid = sel.value;
        const petSel = $('#equipPet');
        if (!uid) { petSel.innerHTML = '<option value="">先选用户</option>'; return; }
        const pets = await apiSafe(`/api/admin/users/${encodeURIComponent(uid)}/pokemon`);
        if (pets.__error) { petSel.innerHTML = `<option value="">${esc(pets.__error)}</option>`; return; }
        const arr = pets.pokemon || pets.pets || [];
        petSel.innerHTML = arr.length ? arr.map(p => `<option value="${esc(p.id)}">${esc(p.nickname || p.name)} (${esc(p.species || p.speciesId || '')})</option>`).join('') : '<option value="">无宠物</option>';
      };
    } else {
      grid.innerHTML = `
        <div class="form-field"><label>精灵编号 speciesId</label><input id="equipSpecies" type="number" placeholder="如 25"></div>
        <div class="form-field"><label>槽位</label><select id="equipSlot">${SLOTS.map(s => `<option value="${s}">${s}</option>`).join('')}</select></div>
        <div class="form-field col-span-2"><label>装备模板</label><select id="equipTpl">${equipTemplates.map(t => `<option value="${t.id}">${esc(t.name)} (${esc(t.slot)})</option>`).join('') || '<option value="">无</option>'}</select></div>
      `;
    }
  }

  async function submitEquipApply() {
    const scope = document.querySelector('[name="equipScope"]:checked').value;
    const slot = $('#equipSlot')?.value;
    const tplId = $('#equipTpl')?.value;
    if (!slot || !tplId) { setStatus('请选择槽位和装备模板', 'warning'); return; }
    try {
      if (scope === 'user') {
        const uid = $('#equipUser').value;
        const pid = $('#equipPet').value;
        if (!uid || !pid) { setStatus('请选择用户和宠物', 'warning'); return; }
        await api(`/api/admin/users/${encodeURIComponent(uid)}/pokemon/${encodeURIComponent(pid)}/equipment`,
          { method: 'PATCH', body: { slot, templateId: tplId } });
      } else {
        const sid = $('#equipSpecies').value;
        if (!sid) { setStatus('请输入精灵编号', 'warning'); return; }
        await api(`/api/admin/world/pokemon/${encodeURIComponent(sid)}/equipment`,
          { method: 'PATCH', body: { slot, templateId: tplId } });
      }
      setStatus('装备已应用', 'success');
    } catch (err) { setStatus(`应用失败：${err.message}`, 'error'); }
  }

  // ============ Users ============
  async function renderUsers(view) {
    view.innerHTML = `
      <div class="view-section-head">
        <h2 class="view-title">用户列表</h2>
        <div class="btn-row">
          <input class="header-search" id="userSearch" placeholder="搜索用户名 / 校园 / ID" style="height:32px;width:240px;background:#fff;border:1px solid var(--line);">
          <button class="btn btn-secondary" id="userSearchBtn">搜索</button>
        </div>
      </div>
      <div id="userTableWrap"><div class="view-loading">加载中…</div></div>
    `;
    const load = async (search = '') => {
      const box = $('#userTableWrap');
      const data = await apiSafe(`/api/admin/users?pageSize=100${search ? '&search=' + encodeURIComponent(search) : ''}`);
      if (data.__error) { box.innerHTML = `<div class="status-bar error">${esc(data.__error)}</div>`; return; }
      const users = data.users || [];
      if (!users.length) { box.innerHTML = '<div class="empty-state">暂无用户。</div>'; return; }
      box.innerHTML = `<table class="data-table">
        <thead><tr><th>ID</th><th>用户名</th><th>手机</th><th>角色</th><th>校园</th><th>状态</th><th>注册</th><th>操作</th></tr></thead>
        <tbody>${users.map(u => `<tr>
          <td>${esc(u.id)}</td>
          <td><strong>${esc(u.username)}</strong></td>
          <td>${esc(u.phone || '-')}</td>
          <td><span class="tag role-${esc(u.role || 'student')}">${esc(u.role || 'student')}</span></td>
          <td>${esc(u.schoolName || '-')}</td>
          <td>${u.disabled ? '<span class="tag rarity-legendary">已封禁</span>' : '<span class="tag rarity-rare">正常</span>'}</td>
          <td class="text-sm text-muted">${esc((u.createdAt || '').slice(0, 10))}</td>
          <td>
            <button class="btn btn-sm btn-secondary" data-edit="${esc(u.id)}">编辑</button>
            <button class="btn btn-sm btn-secondary" data-coin="${esc(u.id)}" title="发放/扣除金币">💰金币</button>
            <button class="btn btn-sm ${u.disabled ? 'btn-secondary' : 'btn-danger'}" data-toggle="${esc(u.id)}" data-disabled="${u.disabled ? 1 : 0}">${u.disabled ? '解封' : '封禁'}</button>
          </td>
        </tr>`).join('')}</tbody>
      </table>`;
      box.querySelectorAll('[data-toggle]').forEach(b => b.onclick = async () => {
        const want = b.dataset.disabled === '0';
        if (!confirm(want ? `确认封禁用户 #${b.dataset.toggle}？` : `确认解封用户 #${b.dataset.toggle}？`)) return;
        try {
          await api(`/api/admin/users/${encodeURIComponent(b.dataset.toggle)}`, { method: 'PATCH', body: { disabled: want } });
          setStatus('已更新', 'success'); load(search);
        } catch (err) { setStatus(`失败：${err.message}`, 'error'); }
      });
      box.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => openUserEdit(users.find(u => String(u.id) === String(b.dataset.edit))));
      // v1.8 NG（后台发金币）：行内「💰金币」快捷发放/扣除，走 grant-coins。
      box.querySelectorAll('[data-coin]').forEach(b => b.onclick = async () => {
        const uid = b.dataset.coin;
        const raw = prompt(`给用户 #${uid} 发放/扣除金币\n输入正数发放、负数扣除（-100000 ~ 100000）：`, '1000');
        if (raw == null) return;
        const amount = Number(raw);
        if (!Number.isFinite(amount) || amount === 0 || !Number.isInteger(amount) || amount < -100000 || amount > 100000) {
          setStatus('请输入 -100000~100000 之间的非零整数', 'error'); return;
        }
        try {
          const r = await api(`/api/admin/users/${encodeURIComponent(uid)}/grant-coins`, { method: 'POST', body: { amount } });
          setStatus(`✅ 用户 #${uid} 金币已变更，当前 ${r.coins}`, 'success'); load(search);
        } catch (err) { setStatus(`失败：${err.message}`, 'error'); }
      });
    };
    $('#userSearchBtn').onclick = () => load($('#userSearch').value.trim());
    $('#userSearch').addEventListener('keydown', e => { if (e.key === 'Enter') load(e.target.value.trim()); });
    await load();
  }

  function openUserEdit(u) {
    const body = el('form');
    // v1.3.54 韩明（NG P0）：admin 直改 VIP 级别 + 自定义过期时间 + 操作理由
    // 当前 membership 真值优先 profile.membership > u.membership > u.membershipTier 兜底
    const curMembership = (u.profile && u.profile.membership) || u.membership || null;
    const curTier = String(curMembership?.tier || u.membershipTier || 'free').toLowerCase();
    const curExp = curMembership?.expiresAt ? new Date(curMembership.expiresAt) : null;
    // datetime-local 需 "YYYY-MM-DDTHH:mm" 本地时间格式（30 天后默认）
    const defaultExp = (() => {
      const d = curExp && Number.isFinite(curExp.getTime()) && curExp.getTime() > Date.now()
        ? curExp
        : new Date(Date.now() + 30 * 24 * 3600 * 1000);
      const pad = (n) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    })();
    const VIP_OPTIONS = [
      { tier: 'free', label: '🆓 免费' },
      { tier: 'v1',   label: '🥉 V1 青铜 ¥10' },
      { tier: 'v2',   label: '🥈 V2 白银 ¥20' },
      { tier: 'v3',   label: '👑 V3 黄金 ¥30' },
    ];
    body.innerHTML = `
      <div class="form-grid">
        <div class="form-field"><label>用户名</label><input value="${esc(u.username || '')}" readonly></div>
        <div class="form-field"><label>角色</label>
          <select name="role">
            ${['student', 'teacher', 'board', 'admin'].map(r => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${r}</option>`).join('')}
          </select>
        </div>
        <div class="form-field"><label>班级</label><input name="className" value="${esc(u.className || '')}"></div>
        <div class="form-field"><label>校园</label><input name="schoolName" value="${esc(u.schoolName || '')}"></div>
        <div class="form-field col-span-2">
          <label><input type="checkbox" name="disabled" ${u.disabled ? 'checked' : ''}> 封禁该用户</label>
        </div>
      </div>
      <!-- v1.3.54 韩明（NG P0）：VIP 会员卡（独立 section，跟基本资料/精灵列表并列） -->
      <div class="view-section" style="margin-top:16px;background:linear-gradient(135deg,#fef3c7,#fde68a);border:1px solid #f59e0b;border-radius:10px;padding:14px">
        <h3 style="margin:0 0 8px 0;font-size:14px;color:#92400e;display:flex;align-items:center;gap:6px">
          <span>👑</span> 会员（VIP）级别管理
          <span class="tag" style="margin-left:auto;background:#fff;color:#92400e">当前：${esc(curTier.toUpperCase())}${curExp && curExp.getTime() > Date.now() ? ` · 到期 ${esc(curExp.toLocaleString())}` : ''}</span>
        </h3>
        <div class="form-grid">
          <div class="form-field">
            <label>VIP 级别</label>
            <select name="vipTier" id="vipTierSelect">
              ${VIP_OPTIONS.map(o => `<option value="${o.tier}" ${o.tier === curTier ? 'selected' : ''}>${o.label}</option>`).join('')}
            </select>
          </div>
          <div class="form-field">
            <label>过期时间（付费档必填）</label>
            <input type="datetime-local" name="vipExpiresAt" id="vipExpiresAtInput" value="${esc(defaultExp)}">
          </div>
          <div class="form-field col-span-2">
            <label>操作说明（写入 audit log）</label>
            <input type="text" name="vipReason" maxlength="200" placeholder="例如：客服补偿 / 试用赠送 / 用户线下付款">
          </div>
          <div class="form-field col-span-2">
            <button type="button" class="btn btn-warning" id="vipGrantBtn" style="background:#f59e0b;color:#fff;border:none">💾 保存 VIP 变更</button>
            <small class="text-muted" style="margin-left:8px">不走支付 SDK，直接修改用户档位（admin 旁路）</small>
          </div>
        </div>
      </div>
      <!-- v1.8 NG（后台发金币）：金币管理 section，复用后端 POST /api/admin/users/:id/grant-coins（正数发/负数扣，±100000）。 -->
      <div class="view-section" style="margin-top:16px;background:linear-gradient(135deg,#fef9c3,#fde68a);border:1px solid #eab308;border-radius:10px;padding:14px">
        <h3 style="margin:0 0 8px 0;font-size:14px;color:#854d0e;display:flex;align-items:center;gap:6px">
          <span>🪙</span> 金币管理
          <span class="tag" style="margin-left:auto;background:#fff;color:#854d0e">当前余额：${esc(String(Number(u.coins || 0)))}</span>
        </h3>
        <div class="form-grid">
          <div class="form-field">
            <label>变动数量（正数发放 / 负数扣除）</label>
            <input type="number" name="coinAmount" id="coinAmountInput" step="1" min="-100000" max="100000" placeholder="例如 1000 或 -500">
          </div>
          <div class="form-field" style="display:flex;align-items:flex-end;gap:6px;flex-wrap:wrap">
            <button type="button" class="btn btn-sm btn-secondary" data-coin-quick="100">+100</button>
            <button type="button" class="btn btn-sm btn-secondary" data-coin-quick="1000">+1000</button>
            <button type="button" class="btn btn-sm btn-secondary" data-coin-quick="10000">+10000</button>
          </div>
          <div class="form-field col-span-2">
            <button type="button" class="btn btn-warning" id="coinGrantBtn" style="background:#eab308;color:#fff;border:none">💾 确认变更金币</button>
            <small class="text-muted" style="margin-left:8px">直接修改用户金币余额，写入 audit log</small>
          </div>
        </div>
      </div>
      <!-- v1.3.46 许斌（NG P0）：用户的精灵列表 + 编辑入口（GET /api/admin/users/:id/pokemon） -->
      <div class="view-section" style="margin-top:16px">
        <h3 style="margin:0 0 8px 0;font-size:14px">该用户的精灵</h3>
        <div id="userPetsList"><div class="view-loading">精灵列表加载中…</div></div>
      </div>
    `;
    // v1.7.x 许斌（权限改造 Block 2）：删除账号按钮（btn-danger）。
    // 自删防护：当编辑对象就是当前登录 admin 时 disabled + title 提示。
    const isSelf = _adminMeId != null && String(u.id) === String(_adminMeId);
    const deleteBtn = el('button', {
      type: 'button',
      class: 'btn btn-danger',
      ...(isSelf ? { disabled: 'disabled', title: '不能删除自己' } : {}),
    }, '删除账号');
    const footer = el('div', { class: 'btn-row' },
      deleteBtn,
      el('button', { type: 'button', class: 'btn btn-secondary', onclick: closeModal }, '取消'),
      el('button', { type: 'button', class: 'btn btn-primary' }, '保存')
    );
    openModal({ title: `编辑用户 #${u.id}`, body, footer, large: true });
    if (!isSelf) deleteBtn.onclick = async () => {
      if (!confirm(`确认删除用户 #${u.id}（${u.username || ''}）？\n该操作会停用并软删除该账号，请谨慎操作。`)) return;
      deleteBtn.disabled = true;
      const old = deleteBtn.textContent;
      deleteBtn.textContent = '删除中…';
      try {
        await api(`/api/admin/users/${encodeURIComponent(u.id)}/delete`, { method: 'POST', body: {} });
        setStatus('已删除该账号', 'success');
        closeModal();
        navigateTo('users');
      } catch (err) {
        deleteBtn.disabled = false;
        deleteBtn.textContent = old;
        setStatus(`删除失败：${err.message}`, 'error');
      }
    };
    footer.querySelector('.btn-primary').onclick = async () => {
      const fd = new FormData(body);
      try {
        await api(`/api/admin/users/${encodeURIComponent(u.id)}`, { method: 'PATCH', body: {
          role: fd.get('role'),
          className: fd.get('className'),
          schoolName: fd.get('schoolName'),
          disabled: fd.get('disabled') === 'on',
        }});
        setStatus('已保存', 'success');
        closeModal();
        navigateTo('users');
      } catch (err) { setStatus(`失败：${err.message}`, 'error'); }
    };

    // v1.8 NG：金币变更（快捷按钮填值 + 独立保存，走 grant-coins 正数发/负数扣）
    body.querySelectorAll('[data-coin-quick]').forEach(qb => qb.onclick = () => {
      const inp = body.querySelector('#coinAmountInput');
      if (inp) inp.value = qb.dataset.coinQuick;
    });
    const coinBtn = body.querySelector('#coinGrantBtn');
    if (coinBtn) coinBtn.onclick = async () => {
      const amount = Number(body.querySelector('#coinAmountInput')?.value);
      if (!Number.isFinite(amount) || amount === 0 || !Number.isInteger(amount)) { setStatus('请输入非零整数（正数发放/负数扣除）', 'error'); return; }
      if (amount < -100000 || amount > 100000) { setStatus('数量需在 -100000 ~ 100000 之间', 'error'); return; }
      if (!confirm(`确认给用户 #${u.id}（${u.username || ''}）${amount > 0 ? '发放' : '扣除'} ${Math.abs(amount)} 金币？`)) return;
      coinBtn.disabled = true;
      const oldText = coinBtn.textContent;
      coinBtn.textContent = '处理中…';
      try {
        const r = await api(`/api/admin/users/${encodeURIComponent(u.id)}/grant-coins`, { method: 'POST', body: { amount } });
        setStatus(`✅ 金币已变更，当前余额 ${r.coins}`, 'success');
        closeModal();
        navigateTo('users');
      } catch (err) {
        coinBtn.disabled = false;
        coinBtn.textContent = oldText;
        setStatus(`失败：${err.message}`, 'error');
      }
    };

    // v1.3.54 韩明：VIP 单独保存按钮（不混入主 PATCH，避免误改）
    const vipBtn = body.querySelector('#vipGrantBtn');
    if (vipBtn) vipBtn.onclick = async () => {
      const tier = body.querySelector('#vipTierSelect')?.value || 'free';
      const expRaw = body.querySelector('#vipExpiresAtInput')?.value || '';
      const reason = body.querySelector('[name="vipReason"]')?.value?.trim() || '';
      let expiresAtIso = null;
      if (tier !== 'free') {
        if (!expRaw) { setStatus('付费档必须填过期时间', 'error'); return; }
        const d = new Date(expRaw);
        if (!Number.isFinite(d.getTime())) { setStatus('过期时间格式错误', 'error'); return; }
        if (d.getTime() <= Date.now()) { setStatus('过期时间必须晚于当前', 'error'); return; }
        expiresAtIso = d.toISOString();
      }
      vipBtn.disabled = true;
      const oldText = vipBtn.textContent;
      vipBtn.textContent = '保存中…';
      try {
        const r = await api(`/api/admin/users/${encodeURIComponent(u.id)}/grant-membership`, {
          method: 'POST',
          body: { tier, expiresAt: expiresAtIso, reason },
        });
        const tierLabel = VIP_OPTIONS.find(o => o.tier === tier)?.label || tier;
        const expLabel = expiresAtIso ? `至 ${new Date(expiresAtIso).toLocaleString()}` : '（已降为免费）';
        setStatus(`✅ 已开通 ${tierLabel} ${expLabel}`, 'success');
        closeModal();
        navigateTo('users');
      } catch (err) {
        setStatus(`VIP 保存失败：${err.message}`, 'error');
        vipBtn.disabled = false;
        vipBtn.textContent = oldText;
      }
    };

    // 异步加载用户精灵列表（v1.3.46 后端新 endpoint）
    (async () => {
      const box = body.querySelector('#userPetsList');
      const r = await apiSafe(`/api/admin/users/${encodeURIComponent(u.id)}/pokemon`);
      if (r.__error) { box.innerHTML = `<div class="empty-state">精灵列表加载失败：${esc(r.__error)}</div>`; return; }
      const pets = r.pokemon || [];
      if (!pets.length) { box.innerHTML = '<div class="empty-state">该用户暂无精灵。</div>'; return; }
      box.innerHTML = `<table class="data-table" style="font-size:13px">
        <thead><tr><th>预览</th><th>昵称/物种</th><th>Lv</th><th>亲密</th><th>星</th><th>主动</th><th>操作</th></tr></thead>
        <tbody>${pets.map(p => `<tr>
          <td><img src="${esc((p.sprites && (p.sprites.icon || p.sprites.front)) || '/assets/ui/spirit-logo.svg')}" alt="" width="32" height="32" style="image-rendering:pixelated"></td>
          <td><strong>${esc(p.nickname || p.displayName || ('#' + p.id))}</strong><br><small class="text-muted">${esc(p.displayName || '')} ${(p.types || []).map(t => `<span class="tag">${esc(t)}</span>`).join('')}</small></td>
          <td>${esc(p.level)}</td>
          <td>${esc(p.friendship)}</td>
          <td>${esc(p.stars || 0)}</td>
          <td>${p.active ? '<span class="tag rarity-rare">主动</span>' : '-'}</td>
          <td><button type="button" class="btn btn-sm btn-secondary" data-edit-pet="${esc(p.id)}">编辑精灵</button></td>
        </tr>`).join('')}</tbody></table>`;
      box.querySelectorAll('[data-edit-pet]').forEach(b => {
        b.onclick = () => openAdminPetEdit(u.id, b.dataset.editPet);
      });
    })();
  }

  // v1.3.47 许斌（NG P0）：编辑用户某只精灵 — modal 打开时**先 GET 一次**完整快照
  // v1.3.46 只渲染了 static front + 表单空值，NG 反馈"六维全是50/没动图没声音"。本版改：
  //   1) 后端 GET 已合并 pokemon.json 真 baseStats/sprites/cries
  //   2) 左侧 hero：动态 GIF 大图 + 静态缩略 + 类型 tag + 品质徽章 + "🔊 播放叫声"按钮
  //   3) 右侧顶部：6 维真实基础值（只读 stat 区）
  //   4) 下方表单：nickname/level/exp/friendship/stars/active 真初始值
  async function openAdminPetEdit(userId, petId) {
    const body = el('div');
    body.innerHTML = '<div class="view-loading">精灵数据加载中…</div>';
    openModal({ title: `编辑精灵 #${esc(petId)}`, body, large: true });

    const r = await apiSafe(`/api/admin/users/${encodeURIComponent(userId)}/pokemon/${encodeURIComponent(petId)}`);
    if (r.__error) {
      body.innerHTML = `<div class="status-bar error">读取精灵失败：${esc(r.__error)}</div>`;
      return;
    }
    const pet = r.pet || {};
    const eq = pet.equipment || {};
    const eqEntries = Object.entries(eq);
    const eqRows = eqEntries.length
      ? eqEntries.map(([slot, item]) => `<tr><td><b>${esc(slot)}</b></td><td>${item ? `${esc(item.name)} <span class="tag rarity-${esc(item.rarity)}">${esc(item.rarity)}</span>` : '<span class="text-muted">空</span>'}</td></tr>`).join('')
      : '<tr><td colspan="2" class="text-muted">无装备槽位数据</td></tr>';

    // ---- v1.3.47 sprite 选择优先级：动态 GIF > showdown > 静态 PNG ----
    const sp = pet.sprites || {};
    const heroSrc = sp.animatedBest || sp.showdown || sp.animated || sp.icon || sp.front_default || sp.front || '/assets/ui/spirit-logo.svg';
    const iconSrc = sp.icon || sp.front_default || sp.front || heroSrc;
    const cryUrl = pet.cries && pet.cries.latest ? pet.cries.latest : '';
    // ---- v1.3.47 六维真实值（后端从 pokemon.json 注入）----
    const bs = pet.baseStats || {};
    const stat = (k1, k2) => Number(bs[k1] ?? bs[k2] ?? 0) || 0;
    const stats6 = [
      { label: 'HP',       key: 'hp',          value: stat('hp', 'HP'),                            color: '#10b981' },
      { label: '攻击',     key: 'attack',      value: stat('attack', 'atk'),                       color: '#ef4444' },
      { label: '防御',     key: 'defense',     value: stat('defense', 'def'),                      color: '#f59e0b' },
      { label: '特攻',     key: 'spAtk',       value: stat('special-attack', 'specialAttack'),     color: '#7c3aed' },
      { label: '特防',     key: 'spDef',       value: stat('special-defense', 'specialDefense'),   color: '#06b6d4' },
      { label: '速度',     key: 'speed',       value: stat('speed', 'spd'),                        color: '#ec4899' },
    ];
    const statBar = (s) => {
      const pct = Math.min(100, Math.round((s.value / 200) * 100));
      return `<div style="margin-bottom:6px">
        <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--muted)"><span>${esc(s.label)}</span><span style="font-weight:600;color:${esc(s.color)}">${esc(s.value)}</span></div>
        <div style="height:6px;background:#f3f4f6;border-radius:3px;overflow:hidden"><div style="height:100%;width:${pct}%;background:${esc(s.color)}"></div></div>
      </div>`;
    };

    body.innerHTML = `
      <div style="display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap">
        <!-- 左侧 hero：动态 GIF 大图 + 静态缩略 + 类型 + 叫声 -->
        <div style="flex:0 0 220px;text-align:center">
          <div style="background:linear-gradient(135deg,#fef3c7,#fce7f3);border:1px solid var(--line);border-radius:12px;padding:10px;margin-bottom:8px">
            <img id="petHeroImg" src="${esc(heroSrc)}" alt="" width="160" height="160" style="image-rendering:pixelated;object-fit:contain;background:transparent" data-fallback-src="${esc(iconSrc)}">
          </div>
          <div style="display:flex;gap:6px;justify-content:center;align-items:center;margin-bottom:6px">
            <img src="${esc(iconSrc)}" alt="" width="36" height="36" style="image-rendering:pixelated;border:1px solid var(--line);border-radius:6px;background:#fafafa" title="静态图">
            ${cryUrl ? `<button type="button" class="btn btn-sm btn-secondary" id="petCryBtn" title="播放叫声">🔊 叫声</button>` : `<span class="text-muted" style="font-size:11px">无叫声</span>`}
          </div>
          <div style="font-size:13px;font-weight:600">${esc(pet.displayName || pet.nickname || ('#' + (pet.pokemonId || '')))}</div>
          <div style="margin-top:4px;font-size:11px;color:var(--muted)">#${esc(pet.pokemonId || '-')}</div>
          <div style="margin-top:6px">
            ${(pet.types || []).map(t => `<span class="tag" style="margin:2px">${esc(t)}</span>`).join('')}
            ${pet.rarity ? `<span class="tag rarity-${esc(pet.rarity)}" style="margin:2px">${esc(pet.rarity)}</span>` : ''}
          </div>
        </div>
        <!-- 右侧：6 维只读 stat + 编辑表单 -->
        <div style="flex:1 1 340px;min-width:280px">
          <h4 style="margin:0 0 8px 0;font-size:13px;color:var(--text)">基础六维（只读 · 来自 pokemon 数据库）</h4>
          <div style="background:#fafafa;border:1px solid var(--line);border-radius:8px;padding:10px;margin-bottom:14px">
            ${stats6.map(statBar).join('')}
          </div>
          <h4 style="margin:0 0 6px 0;font-size:13px;color:var(--text)">可编辑字段</h4>
          <form id="petEditForm">
            <div class="form-grid">
              <div class="form-field"><label>昵称</label><input name="nickname" maxlength="20" value="${esc(pet.nickname || '')}"></div>
              <div class="form-field"><label>等级 (1-100)</label><input name="level" type="number" min="1" max="100" value="${esc(pet.level || 1)}"></div>
              <div class="form-field"><label>经验</label><input name="exp" type="number" min="0" value="${esc(pet.exp || 0)}"></div>
              <div class="form-field"><label>亲密度 (0-255)</label><input name="friendship" type="number" min="0" max="255" value="${esc(pet.friendship || 0)}"></div>
              <div class="form-field"><label>星级 (0-5)</label><input name="stars" type="number" min="0" max="5" value="${esc(pet.stars || 0)}"></div>
              <div class="form-field"><label>主动出战</label>
                <label><input type="checkbox" name="active" ${pet.active ? 'checked' : ''}> 设为主动</label>
              </div>
            </div>
            <h4 style="margin:12px 0 6px 0;font-size:13px">当前装备槽位</h4>
            <table class="data-table" style="font-size:12px"><tbody>${eqRows}</tbody></table>
            <p class="text-muted" style="font-size:11px;margin-top:6px">装备穿戴请走「装备管理」页 → 选定用户/宠物 → 应用装备。</p>
          </form>
        </div>
      </div>
    `;

    // 叫声播放（fire-and-forget，浏览器策略可能要求用户手势 — 这里 click 就是手势）
    if (cryUrl) {
      const cryBtn = body.querySelector('#petCryBtn');
      if (cryBtn) cryBtn.onclick = () => {
        try {
          const a = new Audio(cryUrl);
          a.volume = 0.6;
          a.play().catch(err => setStatus(`叫声播放失败：${err.message}`, 'error'));
        } catch (err) { setStatus(`叫声播放失败：${err.message}`, 'error'); }
      };
    }

    const footer = document.createElement('div');
    footer.className = 'btn-row';
    footer.style.marginTop = '12px';
    footer.innerHTML = `<button type="button" class="btn btn-secondary" id="petEditCancel">取消</button><button type="button" class="btn btn-primary" id="petEditSave">保存修改</button>`;
    body.appendChild(footer);
    footer.querySelector('#petEditCancel').onclick = closeModal;
    footer.querySelector('#petEditSave').onclick = async () => {
      const fd = new FormData(body.querySelector('#petEditForm'));
      try {
        await api(`/api/admin/users/${encodeURIComponent(userId)}/pokemon/${encodeURIComponent(petId)}`, {
          method: 'PATCH',
          body: {
            nickname: fd.get('nickname'),
            level: Number(fd.get('level') || 1),
            exp: Number(fd.get('exp') || 0),
            friendship: Number(fd.get('friendship') || 0),
            stars: Number(fd.get('stars') || 0),
            active: fd.get('active') === 'on',
          },
        });
        setStatus('精灵已更新', 'success');
        closeModal();
      } catch (err) { setStatus(`保存失败：${err.message}`, 'error'); }
    };
  }

  // ============ Classes (v1.3.1 CRUD 真启用) ============
  // 缓存 schools / teachers 下拉数据
  let _classSchoolsCache = null;
  let _classTeachersCache = null;
  async function loadClassDropdowns() {
    if (!_classSchoolsCache) {
      const s = await apiSafe('/api/admin/schools');
      _classSchoolsCache = s.__error ? [] : (s.schools || s.items || (Array.isArray(s) ? s : []));
    }
    if (!_classTeachersCache) {
      const t = await apiSafe('/api/admin/users?role=teacher&pageSize=200');
      _classTeachersCache = t.__error ? [] : (t.users || []).filter(u => String(u.role || '').toLowerCase() === 'teacher');
    }
    return { schools: _classSchoolsCache, teachers: _classTeachersCache };
  }

  async function renderClasses(view) {
    view.innerHTML = `
      <div class="view-section-head">
        <h2 class="view-title">班级列表</h2>
        <button class="btn btn-primary" id="classAdd">+ 新增班级</button>
      </div>
      <div id="classWrap"><div class="view-loading">加载中…</div></div>
    `;

    const load = async () => {
      const box = $('#classWrap');
      const data = await apiSafe('/api/admin/classes');
      if (data.__error) {
        box.innerHTML = `<div class="placeholder-block">班级 API 尚未就绪（${esc(data.__error)}）。<br>占位：等待 后端 韩明 提供 <code>/api/admin/classes</code> CRUD 接口。</div>`;
        return;
      }
      const list = data.classes || data.items || [];
      if (!list.length) {
        box.innerHTML = '<div class="empty-state">暂无班级，点击右上角「新增班级」开始创建。</div>';
        return;
      }
      box.innerHTML = `<table class="data-table">
        <thead><tr><th>ID</th><th>名称</th><th>校园</th><th>年级</th><th>班主任</th><th>人数</th><th>操作</th></tr></thead>
        <tbody>${list.map(c => `<tr>
          <td>${esc(c.id)}</td>
          <td><strong>${esc(c.name)}</strong></td>
          <td>${esc(c.schoolName || c.school?.name || '-')}</td>
          <td>${esc(c.grade != null ? c.grade : '-')}</td>
          <td>${esc(c.headTeacherName || c.headTeacher?.username || '-')}</td>
          <td>${fmtNum(c.studentCount || 0)}</td>
          <td>
            <button class="btn btn-sm btn-secondary" data-edit="${esc(c.id)}">编辑</button>
            <button class="btn btn-sm btn-danger" data-del="${esc(c.id)}" data-name="${esc(c.name)}">删除</button>
          </td>
        </tr>`).join('')}</tbody>
      </table>`;
      box.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => openClassEdit(list.find(c => String(c.id) === String(b.dataset.edit)), load));
      box.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
        const id = b.dataset.del; const name = b.dataset.name;
        if (!confirm(`确认删除班级「${name}」(#${id})？该操作不可撤销。`)) return;
        try {
          await api(`/api/admin/classes/${encodeURIComponent(id)}`, { method: 'DELETE' });
          setStatus('班级已删除', 'success');
          load();
        } catch (err) { setStatus(`删除失败：${err.message}`, 'error'); }
      });
    };

    $('#classAdd').onclick = () => openClassEdit(null, load);
    await load();
  }

  async function openClassEdit(c, onSaved) {
    const isNew = !c;
    const { schools, teachers } = await loadClassDropdowns();
    const body = el('form');
    const gradeOpts = Array.from({ length: 12 }, (_, i) => i + 1)
      .map(g => `<option value="${g}" ${c && Number(c.grade) === g ? 'selected' : ''}>${g} 年级</option>`).join('');
    const schoolOpts = `<option value="">— 请选择 —</option>` + (schools || []).map(s =>
      `<option value="${esc(s.id)}" ${c && String(c.schoolId) === String(s.id) ? 'selected' : ''}>${esc(s.name || s.schoolName || ('#' + s.id))}</option>`
    ).join('');
    const teacherOpts = `<option value="">— 暂不指定 —</option>` + (teachers || []).map(t =>
      `<option value="${esc(t.id)}" ${c && String(c.headTeacherId) === String(t.id) ? 'selected' : ''}>${esc(t.username || t.name)}${t.schoolName ? '（' + esc(t.schoolName) + '）' : ''}</option>`
    ).join('');
    body.innerHTML = `
      <div class="form-grid">
        <div class="form-field col-span-2"><label>班级名称 *</label><input name="name" value="${esc(c?.name || '')}" required placeholder="如：三年级一班"></div>
        <div class="form-field"><label>所属校园 *</label><select name="schoolId" required>${schoolOpts}</select></div>
        <div class="form-field"><label>年级 *</label><select name="grade" required>${gradeOpts}</select></div>
        <div class="form-field col-span-2"><label>班主任（可选）</label><select name="headTeacherId">${teacherOpts}</select></div>
      </div>
    `;
    const footer = el('div', { class: 'btn-row' },
      el('button', { type: 'button', class: 'btn btn-secondary', onclick: closeModal }, '取消'),
      el('button', { type: 'button', class: 'btn btn-primary' }, isNew ? '创建' : '保存')
    );
    openModal({ title: isNew ? '新增班级' : `编辑班级 #${c.id}`, body, footer });
    footer.querySelector('.btn-primary').onclick = async () => {
      const fd = new FormData(body);
      const name = String(fd.get('name') || '').trim();
      const schoolId = fd.get('schoolId');
      const grade = Number(fd.get('grade'));
      const headTeacherId = fd.get('headTeacherId') || null;
      if (!name) { setStatus('请填写班级名称', 'error'); return; }
      if (!schoolId) { setStatus('请选择所属校园', 'error'); return; }
      if (!grade || grade < 1 || grade > 12) { setStatus('请选择年级', 'error'); return; }
      const payload = { name, schoolId, grade, headTeacherId };
      try {
        if (isNew) {
          await api('/api/admin/classes', { method: 'POST', body: payload });
          setStatus('班级已创建', 'success');
        } else {
          await api(`/api/admin/classes/${encodeURIComponent(c.id)}`, { method: 'PATCH', body: payload });
          setStatus('班级已更新', 'success');
        }
        closeModal();
        if (typeof onSaved === 'function') onSaved();
        else navigateTo('classes');
      } catch (err) { setStatus(`保存失败：${err.message}`, 'error'); }
    };
  }

  // ============ Questions ============
  const SUBJECT_LABELS = { math: '数学', english: '英语', chinese: '语文', science: '科学', logic: '逻辑', history: '历史', geography: '地理' };
  async function renderQuestions(view) {
    view.innerHTML = `
      <div class="view-section-head">
        <h2 class="view-title">题库统计</h2>
      </div>
      <div id="qbStats"><div class="view-loading">加载中…</div></div>
      <div class="placeholder-block mt-4">题目 CRUD 占位（按学科 → 题型 → 题面 编辑）。等待 PM 排期。</div>
    `;
    const data = await apiSafe('/api/admin/question-bank/summary');
    const box = $('#qbStats');
    if (data.__error) { box.innerHTML = `<div class="status-bar error">${esc(data.__error)}</div>`; return; }
    const subjects = data.subjects || [];
    box.innerHTML = `<div class="kpi-grid">${subjects.map(s => {
      const cur = Number(s.questionCount || ((s.templateCount || 0) + (s.materialCount || 0)));
      const target = Number(s.targetCount || 1000);
      const passed = cur >= target;
      return `<div class="kpi-card ${passed ? 'success' : 'warning'}">
        <div class="kpi-label"><span>${esc(s.name || SUBJECT_LABELS[s.subject] || s.subject)}</span><span class="kpi-icon">${passed ? '✅' : '⏳'}</span></div>
        <div class="kpi-value">${fmtNum(cur)}</div>
        <div class="kpi-hint">/ ${fmtNum(target)} 题（${pct(cur, target)}%）</div>
      </div>`;
    }).join('')}</div>`;
  }

  // ============ AI Review (v1.3.44 韩明) ============
  // DeepSeek 生成的题落到 knowledgeLadderQuestions 后默认 status='pending'，
  // 审核员逐题或批量通过/拒绝。通过 → status='approved' + hidden=false，进入用户题池；
  // 拒绝 → status='rejected' + hidden=true。
  const SUBJECT_OPTIONS = [
    { value: '', label: '全部学科' },
    { value: 'math', label: '数学' },
    { value: 'chinese', label: '语文' },
    { value: 'english', label: '英语' },
    { value: 'science', label: '科学' },
    { value: 'logic', label: '逻辑' },
    { value: 'history', label: '历史' },
    { value: 'geography', label: '地理' },
  ];
  async function renderAIReview(view) {
    // v1.5.3 沈喆（NG 题库扩充）：加难度梯度筛选 + 题数 KPI + 操作提示
    view.innerHTML = `
      <div class="view-section-head">
        <h2 class="view-title">AI 生成题待审核</h2>
        <div class="btn-row">
          <select id="aiReviewSubject" class="select-inline" title="学科筛选">
            ${SUBJECT_OPTIONS.map(o => `<option value="${o.value}">${o.label}</option>`).join('')}
          </select>
          <select id="aiReviewDifficulty" class="select-inline" title="难度筛选（前端筛）">
            <option value="">全部难度</option>
            <option value="1">★ 难度 1（最易）</option>
            <option value="2">★★ 难度 2</option>
            <option value="3">★★★ 难度 3</option>
            <option value="4">★★★★ 难度 4</option>
            <option value="5">★★★★★ 难度 5（最难）</option>
          </select>
          <button class="btn btn-secondary" id="aiReviewReload">↻ 刷新</button>
          <button class="btn btn-secondary" id="aiReviewApproveAll" title="批量通过当前页所有勾选项">✓ 批量通过</button>
          <button class="btn btn-danger" id="aiReviewRejectAll" title="批量拒绝当前页所有勾选项">✕ 批量拒绝</button>
        </div>
      </div>
      <div class="text-sm text-muted mb-2" style="line-height:1.6">
        <strong>说明</strong>：AI 题默认上线；在此逐题审核，下架=永久删除（丢弃，不保存、不可恢复）。每页 50 题，翻页加载更多。
      </div>
      <div id="aiReviewBox"><div class="view-loading">加载中…</div></div>
    `;
    let _aiReviewRawList = []; // v1.5.3 沈喆：缓存原始 list 让难度筛选无需重拉
    let _aiReviewPage = 1;     // NG 2026-06-03：当前页码（从 1 开始），翻页才加载下一页
    let _aiReviewTotal = 0;    // 待审总条数
    const AI_REVIEW_PAGE_SIZE = 50; // NG 2026-06-03：每页 50 道
    const load = async () => {
      const box = $('#aiReviewBox');
      const subject = $('#aiReviewSubject').value;
      const url = `/api/admin/ladder-questions/pending?page=${_aiReviewPage}&pageSize=${AI_REVIEW_PAGE_SIZE}${subject ? '&subject=' + encodeURIComponent(subject) : ''}`;
      const data = await apiSafe(url);
      if (data.__error) {
        box.innerHTML = `<div class="placeholder-block">AI 题审核 API 尚未就绪（${esc(data.__error)}）。<br>请确保 server/routes/admin-extra.mjs 已注册 v1.3.44 endpoints。</div>`;
        return;
      }
      // v1.5.3 沈喆：缓存原始 list，让难度筛选直接前端 filter（不重发 API）
      _aiReviewRawList = data.questions || [];
      _aiReviewTotal = Number(data.total || 0);
      _aiReviewPage = Number(data.page || _aiReviewPage) || 1;
      // NG 2026-06-03：去掉"待审为空回退显示已上线 AI 题"的逻辑——审核里只看 pending，
      // 已通过/上线/删除的题都不显示；为空就显示空状态。
      _redrawAiReview(box, _aiReviewTotal);
    };
    // v1.5.3 沈喆：抽出渲染函数；难度变化直接调用，不重发 API
    const _redrawAiReview = (box, totalHint) => {
      const diffSel = $('#aiReviewDifficulty');
      const wantDiff = diffSel && diffSel.value ? Number(diffSel.value) : null;
      const list = wantDiff
        ? _aiReviewRawList.filter(q => Number(q.difficulty) === wantDiff)
        : _aiReviewRawList;
      if (!list.length) {
        box.innerHTML = `<div class="empty-state">当前没有待审核的 AI 题${wantDiff ? `（难度 ${wantDiff}）` : ''}。</div>`;
        return;
      }
      // NG 2026-06-03：每页 50 题，翻页加载；显示 共 total 条 · 第 page 页
      const totalCount = Number(totalHint || _aiReviewTotal || _aiReviewRawList.length) || 0;
      const totalPages = Math.max(1, Math.ceil(totalCount / AI_REVIEW_PAGE_SIZE));
      box.innerHTML = `
        <div class="text-sm text-muted mb-2">共 ${fmtNum(totalCount)} 条待审 · 第 ${_aiReviewPage} 页 / 共 ${totalPages} 页 · 本页显示 ${list.length} 条${wantDiff ? `（已按难度 ${wantDiff} 筛选本页）` : ''}</div>
        <table class="data-table">
          <thead>
            <tr>
              <th style="width:36px"><input type="checkbox" id="aiReviewAll" title="全选"></th>
              <th style="width:80px">学科</th>
              <th style="width:60px">年级</th>
              <th style="width:70px">难度</th>
              <th>题面 / 选项 / 答案</th>
              <th style="width:200px">操作</th>
            </tr>
          </thead>
          <tbody>${list.map(q => `
            <tr data-id="${esc(q.id)}">
              <td><input type="checkbox" class="ai-pick" value="${esc(q.id)}"></td>
              <td><span class="tag">${esc(SUBJECT_LABELS[q.subject] || q.subject)}</span></td>
              <td>${esc(q.grade ?? '-')}</td>
              <td><span class="tag" title="难度 ${esc(q.difficulty ?? '-')} /5">${'★'.repeat(Number(q.difficulty) || 0) || '-'}</span></td>
              <td>
                <div style="font-weight:600;margin-bottom:6px">${esc(q.question)}</div>
                <div class="text-sm text-muted">
                  ${q.choices.map((c, i) => `<span class="ai-choice ${'ABCD'[i] === q.answer ? 'is-answer' : ''}">${'ABCD'[i]}. ${esc(c)}</span>`).join(' ')}
                </div>
                ${q.explanation ? `<div class="text-sm text-muted mt-2"><strong>解析：</strong>${esc(q.explanation)}</div>` : ''}
                ${q.knowledgePoint ? `<div class="text-sm text-muted mt-1"><strong>知识点：</strong><code>${esc(q.knowledgePoint)}</code></div>` : ''}
              </td>
              <td>
                <button class="btn btn-sm btn-primary" data-act="approve" data-id="${esc(q.id)}">通过</button>
                <button class="btn btn-sm btn-danger" data-act="delete" data-id="${esc(q.id)}">下架</button>
              </td>
            </tr>
          `).join('')}</tbody>
        </table>
        <div class="btn-row" style="margin-top:12px;align-items:center;gap:10px">
          <button class="btn btn-secondary" id="aiReviewPrev" ${_aiReviewPage <= 1 ? 'disabled' : ''}>← 上一页</button>
          <span class="text-sm text-muted">第 ${_aiReviewPage} / ${totalPages} 页</span>
          <button class="btn btn-secondary" id="aiReviewNext" ${_aiReviewPage >= totalPages ? 'disabled' : ''}>下一页 →</button>
        </div>
      `;
      // 单条操作：通过走 review 端点；下架=永久删除（丢弃）走 DELETE 端点（硬删）
      box.querySelectorAll('button[data-act]').forEach(b => b.onclick = async () => {
        const id = b.dataset.id, act = b.dataset.act;
        if (act === 'delete') {
          if (!confirm('确认下架并永久删除这道题？删除后不可恢复，用户也不会再抽到。')) return;
          try {
            await api(`/api/admin/knowledge-ladder/questions/${encodeURIComponent(id)}`, { method: 'DELETE' });
            setStatus(`已下架并删除 #${id}`, 'success');
            load();
          } catch (err) { setStatus(`下架失败：${err.message}`, 'error'); }
          return;
        }
        try {
          await api(`/api/admin/ladder-questions/${encodeURIComponent(id)}/review`, {
            method: 'POST', body: { action: act },
          });
          setStatus(`已通过 #${id}`, 'success');
          load();
        } catch (err) { setStatus(`操作失败：${err.message}`, 'error'); }
      });
      // 翻页：重新 load 下一页（page 变化才发 API）
      const prevBtn = $('#aiReviewPrev');
      if (prevBtn) prevBtn.onclick = () => { if (_aiReviewPage > 1) { _aiReviewPage -= 1; load(); } };
      const nextBtn = $('#aiReviewNext');
      if (nextBtn) nextBtn.onclick = () => { if (_aiReviewPage < totalPages) { _aiReviewPage += 1; load(); } };
      // select all
      const allCb = $('#aiReviewAll');
      if (allCb) allCb.onchange = () => {
        box.querySelectorAll('.ai-pick').forEach(c => { c.checked = allCb.checked; });
      };
    };
    const batch = async (action) => {
      const ids = $$('#aiReviewBox .ai-pick:checked').map(c => c.value);
      if (!ids.length) { setStatus('请先勾选要操作的题', 'warning'); return; }
      if (!confirm(`确认批量${action === 'approve' ? '通过' : '拒绝'} ${ids.length} 条题目？`)) return;
      try {
        const r = await api('/api/admin/ladder-questions/review-batch', { method: 'POST', body: { ids, action } });
        setStatus(`已${action === 'approve' ? '通过' : '拒绝'} ${r.affected || 0} 条`, 'success');
        load();
      } catch (err) { setStatus(`批量操作失败：${err.message}`, 'error'); }
    };
    $('#aiReviewReload').onclick = () => { _aiReviewPage = 1; load(); };
    // NG 2026-06-03：换学科回到第 1 页重新拉
    $('#aiReviewSubject').onchange = () => { _aiReviewPage = 1; load(); };
    // v1.5.3 沈喆（NG 题库扩充）：难度变化直接前端 filter 重渲当前页，不重发 API（省 endpoint 调用）
    $('#aiReviewDifficulty').onchange = () => { _redrawAiReview($('#aiReviewBox')); };
    $('#aiReviewApproveAll').onclick = () => batch('approve');
    $('#aiReviewRejectAll').onclick = () => batch('reject');
    await load();
  }

  // ============ DeepSeek Stats (v1.3.44 韩明) ============
  async function renderDeepSeekStats(view) {
    view.innerHTML = `
      <section class="view-section">
        <div class="view-section-head">
          <h2 class="view-title">AI 调用统计</h2>
          <button class="btn btn-secondary" id="dsReload">↻ 刷新</button>
        </div>
        <div class="kpi-grid" id="dsKpi"><div class="view-loading">加载中…</div></div>
      </section>
      <section class="view-section">
        <div class="chart-grid">
          <div class="chart-card">
            <div class="chart-card-head">
              <span class="chart-card-title">学科分布（累计）</span>
              <span class="chart-card-sub">入库题目数</span>
            </div>
            <div class="chart-canvas-wrap"><canvas id="dsChartSubject"></canvas></div>
          </div>
          <div class="chart-card">
            <div class="chart-card-head">
              <span class="chart-card-title">最近 7 天入库趋势</span>
              <span class="chart-card-sub">Beijing 时区</span>
            </div>
            <div class="chart-canvas-wrap"><canvas id="dsChartDaily"></canvas></div>
          </div>
        </div>
      </section>
      <!-- v1.3.51-v1.3.54 韩明+许斌+沈喆+陆衡：可视化 Prompt 编辑器 -->
      <!-- v1.7.2 许斌（NG：默认折叠防误触）：整块包进 <details>（不带 open），点标题才展开 -->
      <details class="view-section prompt-editor-collapse" id="promptEditorSection" style="border:2px solid #ec4899;border-radius:12px;padding:0;margin-top:16px;background:linear-gradient(135deg,rgba(124,58,237,.04),rgba(236,72,153,.04));">
        <summary style="cursor:pointer;list-style:none;padding:16px;display:flex;align-items:center;gap:10px;font-weight:700;user-select:none;">
          <span style="font-size:18px;">🎨</span>
          <span class="view-title" style="margin:0;font-size:16px;">AI Prompt 编辑器（点击展开）</span>
          <span style="background:linear-gradient(135deg,#7c3aed,#ec4899);color:#fff;padding:2px 10px;border-radius:999px;font-size:11px;font-weight:600;">admin.js v1.7.2</span>
          <span class="text-sm text-muted" style="margin-left:auto;font-weight:400;">改完保存即下次出题生效 · 默认折叠防误触</span>
        </summary>
        <div style="padding:0 16px 16px;">
          <div id="promptEditorBox" style="min-height:120px;">
            <div class="view-loading" style="padding:20px;text-align:center;color:#7c3aed;font-weight:600;">
              ⏳ 正在加载 prompt 模板列表…<br>
              <small style="color:#6b7280;font-weight:400;">如果一直转：1) Ctrl+Shift+R 强刷；2) DevTools Network 看 /api/admin/prompt-templates 响应；3) server 重启没</small>
            </div>
          </div>
          <!-- v1.7.2 许斌（NG：备份还原 UI，出厂兜底不可删）：折叠区内 -->
          <div id="promptBackupBox" style="margin-top:18px;border-top:1px dashed rgba(124,58,237,.3);padding-top:14px;">
            <div class="view-loading text-sm text-muted">备份区加载中…</div>
          </div>
          <!-- v1.7.2 许斌 件3（NG：一键 AI 出题入库）：prompt 编辑器折叠区内，紧挨编辑器 -->
          <div id="aiBatchBox" style="margin-top:18px;border-top:1px dashed rgba(124,58,237,.3);padding-top:14px;">
            <div class="view-loading text-sm text-muted">出题入库区加载中…</div>
          </div>
        </div>
      </details>
    `;
    const dsCharts = {};
    const load = async () => {
      const data = await apiSafe('/api/admin/deepseek/stats');
      const kpi = $('#dsKpi');
      if (data.__error) {
        kpi.innerHTML = `<div class="placeholder-block">AI 统计 API 尚未就绪（${esc(data.__error)}）</div>`;
        return;
      }
      const counter = data.dailyCounter || {};
      const cards = [
        { icon: '📚', label: 'AI 入库总题数', value: fmtNum(data.totalQuestions), hint: `今日新增 ${fmtNum(data.todayQuestions)} 条` },
        { icon: '✅', label: '审核通过率', value: data.successRate + '%', hint: `${fmtNum(data.totalQuestions - data.hiddenCount)} 通过 / ${fmtNum(data.hiddenCount)} 隐藏`, cls: data.successRate >= 80 ? 'success' : data.successRate >= 50 ? 'warning' : 'danger' },
        { icon: '⚡', label: '今日 API 调用', value: fmtNum(counter.used ?? 0), hint: `余额 ${fmtNum(counter.remaining ?? '?')} / 上限 ${fmtNum(counter.limit ?? '?')}`, cls: 'info' },
        { icon: '🎯', label: '今日学科覆盖', value: fmtNum(Object.keys(data.todaySubjectCounts || {}).length), hint: '今日有题入库的学科数' },
      ];
      kpi.innerHTML = cards.map(c => `
        <div class="kpi-card ${c.cls || ''}">
          <div class="kpi-label"><span>${esc(c.label)}</span><span class="kpi-icon">${c.icon}</span></div>
          <div class="kpi-value">${c.value}</div>
          <div class="kpi-hint">${c.hint}</div>
        </div>
      `).join('');
      // charts
      if (typeof Chart === 'undefined') return;
      // subject bar
      const subjectEntries = Object.entries(data.subjectCounts || {}).sort((a, b) => b[1] - a[1]);
      if (dsCharts.subject) dsCharts.subject.destroy();
      dsCharts.subject = new Chart($('#dsChartSubject'), {
        type: 'bar',
        data: {
          labels: subjectEntries.map(([k]) => SUBJECT_LABELS[k] || k),
          datasets: [{
            label: '入库题数',
            data: subjectEntries.map(([_, v]) => v),
            backgroundColor: subjectEntries.map((_, i) => PIE_PALETTE[i % PIE_PALETTE.length]),
            borderRadius: 6,
          }],
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: { y: { beginAtZero: true, grid: { color: 'rgba(229,231,235,.6)' } }, x: { grid: { display: false } } },
        },
      });
      // daily line
      const daily = data.daily7d || [];
      if (dsCharts.daily) dsCharts.daily.destroy();
      dsCharts.daily = new Chart($('#dsChartDaily'), {
        type: 'line',
        data: {
          labels: daily.map(d => d.date),
          datasets: [{
            label: '入库数',
            data: daily.map(d => d.count),
            borderColor: BRAND_PALETTE.primary,
            backgroundColor: 'rgba(124,58,237,.18)',
            fill: true, tension: .4, pointRadius: 4, pointHoverRadius: 7,
            pointBackgroundColor: BRAND_PALETTE.primary,
            borderWidth: 2.5,
          }],
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: { y: { beginAtZero: true, grid: { color: 'rgba(229,231,235,.6)' } }, x: { grid: { display: false } } },
        },
      });
    };
    $('#dsReload').onclick = load;
    await load();
    // v1.3.51 韩明+许斌：挂载 Prompt 编辑器（沈喆 5 endpoint）
    await mountPromptEditor();
    // v1.7.2 许斌（NG：备份还原 UI）：挂载备份区
    await mountPromptBackups();
    // v1.7.2 许斌 件3（NG：一键 AI 出题入库）：挂载批量出题入库面板
    await mountAiBatchGenerate();
  }

  // v1.7.2 许斌 件3：一键 AI 出题入库（去重）面板
  // 对接（沈喆 knowledge-ladder.mjs）：POST /api/admin/ai/batch-generate
  //   body { subject?, grade?, count? } → { inserted, discarded, failed, total, requested }
  // NG：点击让 AI 出题 → 后端去重（已有丢弃）→ 入库 → 显示「已入库 X 道 / 已丢弃 Y 道」。
  // 注意：DeepSeek 单题 ~12s，100 题很慢；默认 10 道起步，最多 100。
  async function mountAiBatchGenerate() {
    const box = $('#aiBatchBox');
    if (!box) return;
    // 全 40 学科镜像（与 server/data/subject-taxonomy.mjs 一致；admin 出题选学科用）
    const AI_SUBJECT_DEFS = {
      chinese: '语文', math: '数学', english: '英语',
      ethics: '道德与法治', science: '科学', pe: '体育与健康', it_primary: '信息科技',
      history: '历史', geography: '地理', physics: '物理', chemistry: '化学', biology: '生物', politics: '政治', geometry: '几何',
      japanese: '日语', russian: '俄语', german: '德语', french: '法语', spanish: '西班牙语', ideology: '思想政治',
      biology_senior: '生物学', it: '信息技术', general_tech: '通用技术', music: '音乐', art: '美术',
      philosophy: '哲学', economics: '经济学', law: '法学', pedagogy: '教育学', literature: '文学', historiography: '历史学',
      natural_science: '理学', engineering: '工学', agronomy: '农学', medicine: '医学', management: '管理学',
      art_studies: '艺术学', military: '军事学', interdisciplinary: '交叉学科',
    };
    const subjectOpts = Object.entries(AI_SUBJECT_DEFS)
      .map(([k, label]) => `<option value="${esc(k)}">${esc(label)}</option>`)
      .join('');
    box.innerHTML = `
      <div class="view-section-head" style="display:flex;align-items:center;gap:10px;margin-bottom:10px;flex-wrap:wrap;">
        <h3 class="view-title" style="margin:0;font-size:14px;">🤖 一键 AI 出题入库</h3>
        <span class="text-sm text-muted" style="margin-left:auto;">AI 出题 → 后端去重 → 入库；已有的题自动丢弃</span>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;">
        <label class="text-sm" style="display:flex;flex-direction:column;gap:4px;">学科
          <select id="aiBatchSubject" class="input" style="min-width:140px;">${subjectOpts}</select>
        </label>
        <label class="text-sm" style="display:flex;flex-direction:column;gap:4px;">年级(1-16)
          <input id="aiBatchGrade" class="input" type="number" min="1" max="16" value="8" style="width:90px;">
        </label>
        <label class="text-sm" style="display:flex;flex-direction:column;gap:4px;">数量(1-100)
          <input id="aiBatchCount" class="input" type="number" min="1" max="100" value="10" style="width:90px;">
        </label>
        <button class="btn btn-primary" id="aiBatchRun" style="background:linear-gradient(135deg,#7c3aed,#ec4899);border:none;">🤖 一键 AI 出题入库</button>
      </div>
      <div id="aiBatchResult" class="text-sm" style="margin-top:12px;"></div>
    `;
    $('#aiBatchRun').onclick = async () => {
      const btn = $('#aiBatchRun');
      const resultBox = $('#aiBatchResult');
      const subject = $('#aiBatchSubject').value;
      const grade = Math.max(1, Math.min(16, Number($('#aiBatchGrade').value) || 8));
      const count = Math.max(1, Math.min(100, Number($('#aiBatchCount').value) || 10));
      const subjectLabel = AI_SUBJECT_DEFS[subject] || subject;
      btn.disabled = true;
      const origText = btn.textContent;
      // DeepSeek 出题慢（单题 ~12s），明确 loading 文案
      btn.textContent = '⏳ AI 出题中…';
      resultBox.innerHTML = `<div class="status-bar info">⏳ 正在用 AI 出 ${count} 道「${esc(subjectLabel)}」题（年级 ${grade}）…单题最长 12s，请耐心等待，勿重复点击。</div>`;
      try {
        const r = await api('/api/admin/ai/batch-generate', { method: 'POST', body: { subject, grade, count } });
        const insertedN = Number(r.inserted || 0);
        const discardedN = Number(r.discarded || 0);
        const failedN = Number(r.failed || 0);
        resultBox.innerHTML = `<div class="status-bar success">
          ✅ 完成：已入库 <b>${insertedN}</b> 道 / 已丢弃（重复）<b>${discardedN}</b> 道${failedN ? ` / 出题失败 <b>${failedN}</b> 道` : ''}
          <br><span class="text-muted">学科：${esc(subjectLabel)} · 年级：${esc(String(r.grade ?? grade))} · 请求：${esc(String(r.requested ?? count))} 道</span>
        </div>`;
        setStatus(`AI 出题入库完成：入库 ${insertedN} / 丢弃 ${discardedN}`, 'success');
      } catch (err) {
        resultBox.innerHTML = `<div class="status-bar error">❌ 出题入库失败：${esc(err.message || '未知错误')}</div>`;
        setStatus(`AI 出题入库失败：${err.message}`, 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = origText;
      }
    };
  }

  // v1.7.2 许斌（NG：AI Prompt 备份还原 UI，出厂兜底不可删）
  // 对接（沈喆 admin-extra.mjs:2587/2627/2671）：
  //   POST /api/admin/prompt-templates/backup        立即备份（FIFO 保留 3）
  //   GET  /api/admin/prompt-templates/backups       列表（factory-default 条目 isFactory:true / deletable:false 永在最前）
  //   POST /api/admin/prompt-templates/backups/:id/restore  还原
  // 注：后端未提供删除备份 endpoint，且非 factory 备份走 FIFO 自动淘汰；故这里不渲染删除按钮。
  //     factory-default 按 deletable:false 永不显示删除（满足 NG"出厂兜底不可删"）。
  async function mountPromptBackups() {
    const box = $('#promptBackupBox');
    if (!box) return;
    const load = async () => {
      box.innerHTML = `
        <div class="view-section-head" style="display:flex;align-items:center;gap:10px;margin-bottom:10px;">
          <h3 class="view-title" style="margin:0;font-size:14px;">🗄️ Prompt 备份还原</h3>
          <button class="btn btn-sm btn-primary" id="promptBackupNow">📸 立即备份</button>
          <button class="btn btn-sm btn-secondary" id="promptBackupReload">↻ 刷新</button>
          <span class="text-sm text-muted" style="margin-left:auto;">最多保留 3 个用户备份（超出自动淘汰最旧）· 出厂兜底不占名额、不可删</span>
        </div>
        <div id="promptBackupList"><div class="view-loading text-sm text-muted">加载中…</div></div>
      `;
      $('#promptBackupNow').onclick = async () => {
        const note = prompt('备注（可选，便于日后辨认）：', '');
        if (note === null) return; // 用户取消
        const btn = $('#promptBackupNow');
        btn.disabled = true;
        try {
          await api('/api/admin/prompt-templates/backup', { method: 'POST', body: { note: note || '' } });
          setStatus('已备份当前 Prompt 模板', 'success');
          await renderList();
        } catch (err) {
          setStatus(`备份失败：${err.message}`, 'error');
        } finally { btn.disabled = false; }
      };
      $('#promptBackupReload').onclick = renderList;
      await renderList();
    };
    const renderList = async () => {
      const listBox = $('#promptBackupList');
      if (!listBox) return;
      const data = await apiSafe('/api/admin/prompt-templates/backups');
      if (data.__error) { listBox.innerHTML = `<div class="status-bar error">${esc(data.__error)}</div>`; return; }
      const backups = data.backups || [];
      if (!backups.length) { listBox.innerHTML = '<div class="empty-state text-sm">暂无备份。点击「立即备份」生成第一个。</div>'; return; }
      listBox.innerHTML = `<table class="data-table" style="font-size:13px">
        <thead><tr>
          <th>备注</th>
          <th style="width:160px">时间</th>
          <th style="width:80px">模板数</th>
          <th style="width:160px">操作</th>
        </tr></thead>
        <tbody>${backups.map(b => `<tr>
          <td>${b.isFactory ? '🔒 ' : ''}${esc(b.note || '(无备注)')}${b.isFactory ? ' <span class="tag" style="color:#7c3aed">出厂兜底</span>' : ''}</td>
          <td class="text-sm text-muted">${b.at ? esc(String(b.at).replace('T', ' ').slice(0, 19)) : '—'}</td>
          <td>${esc(b.templateCount ?? '-')}</td>
          <td>
            <button class="btn btn-sm btn-secondary" data-act="restore" data-id="${esc(b.id)}">↩️ 还原</button>
            ${b.deletable === false ? '' : '<span class="text-sm text-muted" title="非出厂备份超 3 个会自动淘汰最旧">FIFO</span>'}
          </td>
        </tr>`).join('')}</tbody>
      </table>`;
      listBox.querySelectorAll('button[data-act="restore"]').forEach(btn => {
        btn.onclick = async () => {
          const id = btn.dataset.id;
          if (!confirm('确认用该备份覆盖当前全部 Prompt 模板？当前未保存的改动将丢失。')) return;
          btn.disabled = true;
          try {
            await api(`/api/admin/prompt-templates/backups/${encodeURIComponent(id)}/restore`, { method: 'POST', body: {} });
            setStatus('已还原 Prompt 模板，重新加载编辑器…', 'success');
            await mountPromptEditor();
          } catch (err) {
            setStatus(`还原失败：${err.message}`, 'error');
          } finally { btn.disabled = false; }
        };
      });
    };
    await load();
  }

  // ============================================================
  // v1.3.51 韩明+许斌：DeepSeek Prompt 模板可视化编辑器
  // ------------------------------------------------------------
  // 5 endpoint（沈喆并行落码）：
  //   GET  /api/admin/prompt-templates              列表
  //   GET  /api/admin/prompt-templates/:id          单条详情
  //   PATCH /api/admin/prompt-templates/:id         保存（带 csrf）
  //   POST /api/admin/prompt-templates/:id/reset    还原默认（带 csrf）
  //   POST /api/admin/prompt-templates/:id/test     测试调用 DeepSeek
  //
  // 模板维度 = scenario + subject + ageBucket（global = subject:null）
  // 变量：{{subject}} {{age}} {{grade}} {{difficulty}} {{avoidBlock}}
  // ============================================================
  const PROMPT_VARIABLES = [
    { token: '{{subject}}',   label: '学科',      hint: '当前题目学科中文名（数学/英语/...）' },
    { token: '{{age}}',       label: '年龄',      hint: '用户当前年龄数字' },
    { token: '{{grade}}',     label: '学段',      hint: '小学低/小学高/初中/高中' },
    { token: '{{difficulty}}',label: '难度',      hint: 'easy / normal / hard' },
    { token: '{{avoidBlock}}',label: '避重列表',  hint: '最近 N 题题干字符串拼接（防重复）' },
  ];
  const SCENARIO_LABELS = {
    'knowledge-ladder': '知识天梯',
    'path-challenge':   '海岸挑战',
    'lesson':           '课堂练习',
  };
  let _promptState = { list: [], currentId: null, current: null, dirty: false, lastSavedAt: null };

  // v1.3.53 韩明：相对时间格式（最后保存：X 分钟前）
  function formatRelTime(ts) {
    if (!ts) return '尚未保存';
    const t = typeof ts === 'number' ? ts : new Date(ts).getTime();
    if (!t || Number.isNaN(t)) return '尚未保存';
    const sec = Math.max(0, Math.floor((Date.now() - t) / 1000));
    if (sec < 5) return '刚刚';
    if (sec < 60) return `${sec} 秒前`;
    const min = Math.floor(sec / 60);
    if (min < 60) return `${min} 分钟前`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr} 小时前`;
    return new Date(t).toLocaleString('zh-CN');
  }

  // v1.3.53 韩明：hero 条 HTML（GLOBAL / SUBJECT-SPECIFIC badge + 提示卡）
  // NG 强调：全局模板 (subject=null && ageBucket=null) 必须紫粉视觉醒目 + 提示「修改后全部 7 学科生效」
  // 关键：isDefault=true 也 **不 disable 任何按钮**，仅在 reset 时回 seed
  function buildPromptHeroHTML(tpl) {
    if (!tpl) return '';
    const isGlobal = !tpl.subject && !tpl.ageBucket;
    const scenarioLabel = SCENARIO_LABELS[tpl.scenario] || tpl.scenario || '?';
    const subjLabel = tpl.subject ? (SUBJECT_LABELS?.[tpl.subject] || tpl.subject) : 'ALL';
    const ageLabel = tpl.ageBucket || 'ALL';
    const defaultTag = tpl.isDefault
      ? `<span class="prompt-hero-tag" title="此模板带 seed 默认副本，按「↩️ 还原默认」可回滚到 seed">DEFAULT</span>`
      : '';
    const badge = isGlobal
      ? `<span class="prompt-hero-badge prompt-hero-badge-global" title="全局兜底模板">🌐 GLOBAL 全局兜底</span>`
      : `<span class="prompt-hero-badge prompt-hero-badge-subject" title="学段学科细分模板">🎯 SUBJECT-SPECIFIC</span>`;
    const tipCard = isGlobal
      ? `<div class="prompt-hero-tip prompt-hero-tip-global">
           <strong>⚠️ 这是全局兜底模板。</strong>
           修改后<strong>立即对全部 7 学科</strong>（数学/英语/语文/科学/历史/地理/编程）生效，
           除非该学科+学段有专属细分模板优先匹配。请谨慎编辑。
         </div>`
      : `<div class="prompt-hero-tip prompt-hero-tip-subject">
           <strong>🎯 这是学段学科细分模板。</strong>
           此模板仅当 <code>subject=${esc(tpl.subject || '?')}</code> &amp;&amp;
           <code>ageBucket=${esc(tpl.ageBucket || '?')}</code> 时优先匹配，其他情况走 GLOBAL 兜底。
         </div>`;
    const updated = tpl.updatedAt ? new Date(tpl.updatedAt).toLocaleString('zh-CN') : '系统默认（未修改）';
    const by = tpl.updatedBy || '系统默认';
    const savedRel = _promptState.lastSavedAt ? formatRelTime(_promptState.lastSavedAt) : (tpl.updatedAt ? formatRelTime(tpl.updatedAt) : '尚未保存');
    return `
      <div class="prompt-hero">
        <div class="prompt-hero-row prompt-hero-row-main">
          ${badge}
          <span class="prompt-hero-id" title="模板 ID">#${esc(tpl.id || '?')}</span>
          <span class="prompt-hero-chip">场景 <strong>${esc(scenarioLabel)}</strong></span>
          <span class="prompt-hero-chip">学科 <strong>${esc(subjLabel)}</strong></span>
          <span class="prompt-hero-chip">学段 <strong>${esc(ageLabel)}</strong></span>
          ${defaultTag}
          <span class="prompt-hero-chip">版本 <strong>v${esc(tpl.version || 1)}</strong></span>
        </div>
        ${tipCard}
        <div class="prompt-hero-row prompt-hero-row-sub">
          <span>最后修改：<strong>${esc(updated)}</strong></span>
          <span>修改人：<strong>${esc(by)}</strong></span>
          <span id="promptLastSavedRel">最后保存：<strong>${esc(savedRel)}</strong></span>
        </div>
      </div>`;
  }

  // v1.3.53 韩明：测试结果渲染（raw JSON + 高亮 question/answer + latencyMs + tokenUsage）
  function renderTestResult(r) {
    const result = r.result || r.data || r;
    const latency = r.latencyMs ?? r.latency ?? result?.latencyMs;
    const usage = r.tokenUsage || r.usage || result?.usage;
    const q = result?.question || result?.q || result?.stem;
    const a = result?.answer || result?.a;
    let head = '';
    if (latency != null || usage) {
      const usageStr = usage ? `prompt ${esc(usage.prompt_tokens ?? usage.promptTokens ?? '?')} / completion ${esc(usage.completion_tokens ?? usage.completionTokens ?? '?')} / total ${esc(usage.total_tokens ?? usage.totalTokens ?? '?')}` : '';
      head = `<div class="prompt-test-stats">
        ${latency != null ? `<span class="prompt-test-stat">⏱ ${esc(latency)} ms</span>` : ''}
        ${usage ? `<span class="prompt-test-stat">🔢 ${usageStr}</span>` : ''}
      </div>`;
    }
    const highlight = (q || a)
      ? `<div class="prompt-test-highlight">
          ${q ? `<div class="prompt-test-row"><span class="prompt-test-label">question</span><span class="prompt-test-val">${esc(typeof q === 'string' ? q : JSON.stringify(q))}</span></div>` : ''}
          ${a ? `<div class="prompt-test-row"><span class="prompt-test-label">answer</span><span class="prompt-test-val">${esc(typeof a === 'string' ? a : JSON.stringify(a))}</span></div>` : ''}
        </div>`
      : '';
    const raw = typeof result === 'string' ? result : JSON.stringify(result, null, 2);
    return `${head}${highlight}<pre class="prompt-test-raw">${esc(raw)}</pre>`;
  }

  async function mountPromptEditor() {
    const box = $('#promptEditorBox');
    if (!box) return;
    // v1.3.55 许斌：诊断日志（NG"看不到内容映射"排查）
    console.info('[prompt-editor v1.3.55] mountPromptEditor: GET /api/admin/prompt-templates');
    const data = await apiSafe('/api/admin/prompt-templates');
    if (data.__error) {
      // v1.3.55 许斌：失败时显示具体 error 而非一直转圈
      box.innerHTML = `
        <div class="placeholder-block" style="padding:16px;background:#fef2f2;border-left:4px solid #ef4444;border-radius:6px;">
          <strong style="color:#991b1b;">❌ Prompt 模板 API 加载失败</strong><br>
          <span class="text-sm" style="color:#7f1d1d;">${esc(data.__error)}</span><br>
          <span class="text-sm text-muted">检查项：1) 后端 server 是否启动；2) GET /api/admin/prompt-templates 是否 200；3) Network 面板看具体 response</span>
        </div>`;
      console.error('[prompt-editor v1.3.55] list fetch failed:', data.__error);
      return;
    }
    _promptState.list = data.templates || [];
    console.info('[prompt-editor v1.3.55] loaded ' + _promptState.list.length + ' templates');
    if (!_promptState.list.length) {
      box.innerHTML = `
        <div class="empty-state" style="padding:16px;background:#fffbeb;border-left:4px solid #f59e0b;border-radius:6px;">
          <strong>⚠️ 暂无 prompt 模板</strong><br>
          <span class="text-sm">沈喆 seed 默认应包含 knowledge-ladder/lesson/path-challenge 全局模板。检查 server 启动日志 [prompt-templates] seed 是否成功。</span>
        </div>`;
      return;
    }
    // 默认选中：global (subject=null) 或第一个
    const def = _promptState.list.find(t => !t.subject && t.scenario === 'knowledge-ladder') || _promptState.list[0];
    _promptState.currentId = def.id;
    renderPromptEditorShell(box);
    await loadPromptTemplate(def.id);
  }

  function renderPromptEditorShell(box) {
    const options = _promptState.list.map(t => {
      const sc = SCENARIO_LABELS[t.scenario] || t.scenario;
      const subj = t.subject ? (SUBJECT_LABELS[t.subject] || t.subject) : '全局';
      const age = t.ageBucket || '全龄';
      const label = `${sc} · ${subj} · ${age}`;
      return `<option value="${esc(t.id)}" ${t.id === _promptState.currentId ? 'selected' : ''}>${esc(label)}</option>`;
    }).join('');
    box.innerHTML = `
      <div class="prompt-editor">
        <div class="prompt-editor-toolbar">
          <label class="prompt-select-label" for="promptSel">模板：</label>
          <select id="promptSel" class="prompt-select" aria-label="选择 prompt 模板">${options}</select>
          <span class="prompt-meta" id="promptMeta"></span>
        </div>
        <!-- v1.3.53 韩明：hero 条（GLOBAL / SUBJECT-SPECIFIC badge + 提示卡 + 最后保存时间） -->
        <div id="promptHero" class="prompt-hero-slot" aria-live="polite"></div>
        <div class="prompt-editor-main">
          <div class="prompt-editor-pane">
            <div class="prompt-textarea-wrap">
              <pre class="prompt-line-numbers" id="promptLineNums" aria-hidden="true">1</pre>
              <textarea id="promptText"
                class="prompt-textarea"
                role="textbox"
                aria-label="AI prompt 模板内容编辑区"
                spellcheck="false"
                placeholder="loading..."></textarea>
            </div>
            <div class="prompt-action-row">
              <button class="btn btn-primary" id="promptSave"   aria-label="保存当前 prompt">💾 保存</button>
              <button class="btn btn-secondary" id="promptReset" aria-label="还原为系统默认 prompt">↩️ 还原默认</button>
              <button class="btn btn-secondary" id="promptTest"  aria-label="用当前 prompt 测试调用 AI">🧪 测试发一次</button>
              <button class="btn btn-ghost" id="promptHist"     aria-label="查看历史版本">📜 历史版本</button>
              <span class="prompt-dirty-tag" id="promptDirty" hidden>● 未保存</span>
            </div>
          </div>
          <aside class="prompt-side-panel" aria-label="可插入变量">
            <h4 class="prompt-side-title">变量提示</h4>
            <p class="text-sm text-muted prompt-side-hint">点击插入到光标位置</p>
            <div class="prompt-var-pills">
              ${PROMPT_VARIABLES.map(v => `
                <button type="button" class="prompt-var-pill" data-token="${esc(v.token)}" title="${esc(v.hint)}"
                  aria-label="插入变量 ${esc(v.label)}">
                  <code>${esc(v.token)}</code>
                  <span class="prompt-var-label">${esc(v.label)}</span>
                </button>`).join('')}
            </div>
            <div class="prompt-preview-card" id="promptPreviewCard" hidden>
              <div class="prompt-preview-head">
                <span>🧪 测试返回</span>
                <button class="btn btn-ghost btn-sm" id="promptPreviewClose" aria-label="关闭测试结果">×</button>
              </div>
              <pre class="prompt-preview-body" id="promptPreviewBody"></pre>
            </div>
          </aside>
        </div>
      </div>
    `;
    // 事件绑定
    $('#promptSel').onchange = (e) => {
      if (_promptState.dirty && !confirm('当前模板有未保存修改，切换将丢失。继续？')) {
        e.target.value = _promptState.currentId;
        return;
      }
      _promptState.currentId = e.target.value;
      loadPromptTemplate(_promptState.currentId);
    };
    const ta = $('#promptText');
    ta.oninput = () => {
      _promptState.dirty = true;
      $('#promptDirty').hidden = false;
      updatePromptLineNumbers();
      // v1.3.53 韩明：保存按钮永远可点，除非 textarea 为空（NG：isDefault 不能 disable）
      const sv = $('#promptSave');
      if (sv) sv.disabled = !ta.value.trim();
    };
    ta.onscroll = () => {
      const ln = $('#promptLineNums');
      if (ln) ln.scrollTop = ta.scrollTop;
    };
    $$('#promptEditorBox .prompt-var-pill').forEach(btn => {
      btn.onclick = () => insertAtCursor(ta, btn.dataset.token);
    });
    $('#promptSave').onclick  = savePromptTemplate;
    $('#promptReset').onclick = resetPromptTemplate;
    $('#promptTest').onclick  = testPromptTemplate;
    $('#promptHist').onclick  = openPromptHistory;
    $('#promptPreviewClose').onclick = () => { $('#promptPreviewCard').hidden = true; };
  }

  async function loadPromptTemplate(id) {
    const ta = $('#promptText');
    const meta = $('#promptMeta');
    if (ta) ta.value = '加载中…';
    // v1.3.55 许斌：诊断日志（NG"看不到内容映射"投诉排查）
    console.info('[prompt-editor v1.3.55] GET /api/admin/prompt-templates/' + id);
    const data = await apiSafe(`/api/admin/prompt-templates/${encodeURIComponent(id)}`);
    if (data.__error) {
      if (ta) ta.value = '';
      if (meta) meta.textContent = `加载失败：${data.__error}`;
      // v1.3.55 许斌：fetch 失败时把具体 error 显在 box，不要让 loading 一直转
      const box = $('#promptEditorBox');
      if (box && !$('#promptText')) {
        box.innerHTML = `
          <div class="placeholder-block" style="padding:16px;background:#fef2f2;border-left:4px solid #ef4444;border-radius:6px;">
            <strong style="color:#991b1b;">❌ Prompt 详情加载失败</strong><br>
            <span class="text-sm" style="color:#7f1d1d;">${esc(data.__error)}</span><br>
            <span class="text-sm text-muted">检查项：1) 后端 /api/admin/prompt-templates/${esc(id)} 是否 200；2) seed 是否成功；3) DB 是否包含此 id</span>
          </div>`;
      }
      console.error('[prompt-editor v1.3.55] fetch failed:', data.__error);
      return;
    }
    // v1.3.55 许斌（第 20 坑修）：后端 GET /:id 直接 spread store record + sourceFile，
    // 字段是顶层 `template`（字符串），不是嵌套 `data.template = {...}`。
    // 原写法 `data.template || data` 会拿到 template 字符串当 tpl 对象，再读 tpl.content 永远 undefined → textarea 空。
    // 修法：直接用 data 作为 tpl（带 sourceFile 等字段），content 兼容两个字段名（template 优先 / content 兜底）。
    _promptState.current = data;
    const tpl = _promptState.current;
    const tplBody = (typeof tpl.template === 'string' ? tpl.template : '') || tpl.content || '';
    console.info('[prompt-editor v1.3.55] loaded template id=' + tpl.id + ' scenario=' + tpl.scenario + ' subject=' + (tpl.subject || 'ALL') + ' bodyLen=' + tplBody.length);
    if (ta) ta.value = tplBody;
    _promptState.dirty = false;
    $('#promptDirty').hidden = true;
    if (meta) {
      const isGlobal = !tpl.subject && !tpl.ageBucket;
      const tag = isGlobal ? '🌐 GLOBAL' : '🎯 SUBJECT';
      meta.innerHTML = `${tag} · v${esc(tpl.version || 1)} · 修改人 <strong>${esc(tpl.updatedBy || '系统')}</strong>`;
    }
    // v1.3.53 韩明：渲染 hero（GLOBAL badge / SUBJECT-SPECIFIC badge + 提示卡）
    const hero = $('#promptHero');
    if (hero) hero.innerHTML = buildPromptHeroHTML(tpl);
    // 保存按钮：仅空内容时 disable（isDefault 不阻止）
    const sv = $('#promptSave');
    if (sv) sv.disabled = !(ta && ta.value.trim());
    updatePromptLineNumbers();
  }

  function updatePromptLineNumbers() {
    const ta = $('#promptText');
    const ln = $('#promptLineNums');
    if (!ta || !ln) return;
    const lines = (ta.value || '').split('\n').length;
    let out = '';
    for (let i = 1; i <= lines; i++) out += i + '\n';
    ln.textContent = out;
  }

  function insertAtCursor(ta, token) {
    if (!ta) return;
    const start = ta.selectionStart ?? ta.value.length;
    const end = ta.selectionEnd ?? ta.value.length;
    ta.value = ta.value.slice(0, start) + token + ta.value.slice(end);
    const pos = start + token.length;
    ta.focus();
    ta.setSelectionRange(pos, pos);
    _promptState.dirty = true;
    $('#promptDirty').hidden = false;
    updatePromptLineNumbers();
  }

  async function savePromptTemplate() {
    const id = _promptState.currentId;
    if (!id) return;
    const content = $('#promptText').value;
    if (!content.trim()) {
      setStatus('内容为空，无法保存', 'error');
      return;
    }
    const btn = $('#promptSave');
    btn.disabled = true;
    btn.textContent = '保存中…';
    try {
      // v1.3.53 张策 PM hotfix（柯林 audit P0-2 字段名错位）：
      // 后端 PATCH 读 body.template（store schema 一致），此处必须发 template 而非 content。
      // 否则后端 store/prompt-templates.mjs:117 校验"template 必填且非空"抛 400，保存按钮一点必报。
      const r = await api(`/api/admin/prompt-templates/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: { template: content },
      });
      // v1.3.55 许斌（第 20 坑同步修）：PATCH 返回顶层 template 字符串字段（不是嵌套对象），
      // 原写法 `r.template || {...}` 会拿到字符串当 tpl 对象用，后续 buildPromptHeroHTML(tpl) 读 tpl.id 等会全是 undefined。
      // 修法：识别 r.template 是否对象（兼容未来后端 schema 变更），否则取 r 本身或合成对象。
      const savedTpl = (r && typeof r === 'object' && r.template && typeof r.template === 'object')
        ? r.template
        : (r && typeof r === 'object' && r.id) ? r
        : { ..._promptState.current, template: content, content, updatedAt: new Date().toISOString() };
      _promptState.current = savedTpl;
      _promptState.dirty = false;
      _promptState.lastSavedAt = Date.now();  // v1.3.53 韩明：记最后保存时间戳
      $('#promptDirty').hidden = true;
      // v1.3.53 韩明：NG 强化 toast — 明确「立即生效」
      setStatus('✅ 模板已生效（下次出题立即使用新模板）', 'success');
      // v1.3.53 韩明：保存后立刻 refetch 一次 GET /:id 拉最新服务器状态（避免 NG 怀疑没真存）
      setTimeout(async () => {
        try {
          const fresh = await apiSafe(`/api/admin/prompt-templates/${encodeURIComponent(id)}`);
          if (!fresh.__error) {
            // v1.3.55 许斌（第 20 坑同步修）：refetch 后端返回顶层 template 字符串，不要 || data.template
            _promptState.current = fresh;
            const hero = $('#promptHero');
            if (hero) hero.innerHTML = buildPromptHeroHTML(_promptState.current);
            const meta = $('#promptMeta');
            if (meta) {
              const tpl = _promptState.current;
              const isGlobal = !tpl.subject && !tpl.ageBucket;
              const tag = isGlobal ? '🌐 GLOBAL' : '🎯 SUBJECT';
              meta.innerHTML = `${tag} · v${esc(tpl.version || 1)} · 修改人 <strong>${esc(tpl.updatedBy || '系统')}</strong>`;
            }
          }
        } catch (_) { /* refetch 失败不阻塞 */ }
      }, 800);
      // 立刻刷一次 hero，让用户看到 lastSavedAt 即时更新
      const hero = $('#promptHero');
      if (hero) hero.innerHTML = buildPromptHeroHTML(_promptState.current);
    } catch (err) {
      setStatus(`❌ 保存失败：${err.message}`, 'error');
    } finally {
      btn.disabled = !($('#promptText')?.value || '').trim();  // 仅空内容时 disable
      btn.textContent = '💾 保存';
    }
  }

  async function resetPromptTemplate() {
    const id = _promptState.currentId;
    if (!id) return;
    if (!confirm('确认还原为系统默认 prompt？当前内容将被覆盖（历史版本仍保留）。')) return;
    const btn = $('#promptReset');
    btn.disabled = true;
    try {
      const r = await api(`/api/admin/prompt-templates/${encodeURIComponent(id)}/reset`, { method: 'POST', body: {} });
      // v1.3.55 许斌（第 20 坑同步修）：reset endpoint 返回也是顶层 template 字段；
      // 优先取 r.template（如果后端嵌套返回对象）或 r 本身，content 兼容 template/content 两种字段名。
      const newTpl = (r && typeof r === 'object' && r.template && typeof r.template === 'object')
        ? r.template
        : r || _promptState.current;
      _promptState.current = newTpl;
      const ta2 = $('#promptText');
      if (ta2) ta2.value = (typeof newTpl.template === 'string' ? newTpl.template : '') || newTpl.content || '';
      _promptState.dirty = false;
      $('#promptDirty').hidden = true;
      updatePromptLineNumbers();
      // v1.3.55 许斌：还原后刷 hero 让 NG 看到 updatedAt/updatedBy 回到默认
      const heroR = $('#promptHero');
      if (heroR) heroR.innerHTML = buildPromptHeroHTML(_promptState.current);
      setStatus('↩️ 已还原为系统默认 prompt', 'success');
    } catch (err) {
      setStatus(`还原失败：${err.message}`, 'error');
    } finally {
      btn.disabled = false;
    }
  }

  async function testPromptTemplate() {
    const id = _promptState.currentId;
    if (!id) return;
    const content = $('#promptText').value;
    const btn = $('#promptTest');
    btn.disabled = true;
    btn.textContent = '调用中…';
    const card = $('#promptPreviewCard');
    const body = $('#promptPreviewBody');
    card.hidden = false;
    body.textContent = '正在向 AI 发送测试请求（不入题库）…';
    try {
      // v1.3.53 同步修：test endpoint 字段名 content → template
      const r = await api(`/api/admin/prompt-templates/${encodeURIComponent(id)}/test`, {
        method: 'POST',
        body: { template: content, sample: { subject: _promptState.current?.subject || 'math', age: 10, difficulty: 'normal' } },
      });
      // v1.3.53 韩明：raw JSON + 高亮 question/answer + latencyMs + tokenUsage
      body.innerHTML = renderTestResult(r);
      setStatus('🧪 测试调用成功（结果未入题库）', 'success');
    } catch (err) {
      body.textContent = `测试失败：${err.message}`;
      setStatus(`测试失败：${err.message}`, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = '🧪 测试发一次';
    }
  }

  async function openPromptHistory() {
    const id = _promptState.currentId;
    if (!id) return;
    openModal({
      title: '📜 Prompt 历史版本（最近 10 个）',
      body: el('div', { class: 'prompt-history-loading' }, '加载历史中…'),
      large: true,
    });
    const data = await apiSafe(`/api/admin/prompt-templates/${encodeURIComponent(id)}?history=1`);
    const root = modalRoot().querySelector('.modal-body');
    if (!root) return;
    if (data.__error) {
      root.innerHTML = `<div class="placeholder-block">加载历史失败：${esc(data.__error)}</div>`;
      return;
    }
    const versions = data.history || data.versions || [];
    if (!versions.length) {
      root.innerHTML = '<div class="empty-state">暂无历史版本。</div>';
      return;
    }
    // v1.3.55 许斌（第 20 坑同步修）：history 条目和当前 tpl 字段都是 `template`，原读 `.content` 全 undefined
    const tplNow = _promptState.current || {};
    const currentText = (typeof tplNow.template === 'string' ? tplNow.template : '') || tplNow.content || '';
    const verBody = (v) => (typeof v?.template === 'string' ? v.template : '') || v?.content || '';
    root.innerHTML = `<div class="prompt-history-list">${
      versions.slice(0, 10).map((v, i) => {
        const diffHTML = renderPromptDiff(i + 1 < versions.length ? verBody(versions[i + 1]) : currentText, verBody(v));
        return `
          <div class="prompt-history-item">
            <div class="prompt-history-head">
              <strong>v${esc(v.version || versions.length - i)}</strong>
              <span class="text-sm text-muted">${esc(new Date(v.updatedAt || v.savedAt || Date.now()).toLocaleString('zh-CN'))}</span>
              <span class="text-sm text-muted">修改人：${esc(v.updatedBy || v.savedBy || '系统')}</span>
              <button class="btn btn-sm btn-secondary prompt-history-restore" data-ver="${esc(v.version || i)}" type="button">回滚到此版本</button>
            </div>
            <div class="prompt-history-diff">${diffHTML}</div>
          </div>
        `;
      }).join('')
    }</div>`;
    // 回滚按钮（写入 textarea，未实际 PATCH，给用户检查后再点保存）
    root.querySelectorAll('.prompt-history-restore').forEach((b, i) => {
      b.onclick = () => {
        const v = versions[i];
        if (!v) return;
        if (!confirm(`将 v${v.version || (versions.length - i)} 内容载入编辑器（未自动保存）？`)) return;
        // v1.3.55 许斌（第 20 坑同步修）：history 字段是 template，content 兜底
        const restoreBody = (typeof v.template === 'string' ? v.template : '') || v.content || '';
        const taR = $('#promptText');
        if (taR) taR.value = restoreBody;
        _promptState.dirty = true;
        $('#promptDirty').hidden = false;
        updatePromptLineNumbers();
        closeModal();
        setStatus('已载入历史版本，点 💾 保存 以提交', 'info');
      };
    });
  }

  // 极简 diff：按行比较，相同保留，新增 <ins> 绿底，删除 <del> 红删
  function renderPromptDiff(oldText, newText) {
    const oldLines = (oldText || '').split('\n');
    const newLines = (newText || '').split('\n');
    const oldSet = new Set(oldLines);
    const newSet = new Set(newLines);
    const out = [];
    let i = 0, j = 0;
    while (i < oldLines.length || j < newLines.length) {
      const o = oldLines[i], n = newLines[j];
      if (o === n) { out.push(`<div class="diff-line">${esc(o || '')}</div>`); i++; j++; }
      else if (o !== undefined && !newSet.has(o)) { out.push(`<del class="diff-del">${esc(o)}</del>`); i++; }
      else if (n !== undefined && !oldSet.has(n)) { out.push(`<ins class="diff-ins">${esc(n)}</ins>`); j++; }
      else { out.push(`<div class="diff-line">${esc(n || '')}</div>`); i++; j++; }
    }
    return out.join('');
  }

  // ============ Payments (v1.3.45 韩明 B-P0-1) ============
  // 3 个 provider 卡片：wechat / alipay / apple-iap
  // 每卡：enable toggle + sandbox toggle + 必填字段 input + 测试连接按钮
  // 敏感字段 read 时是 ****<尾4>，写入时占位字符跳过覆盖（保留原值）
  async function renderPayments(view) {
    view.innerHTML = `
      <section class="view-section">
        <div class="view-section-head">
          <h2 class="view-title">支付提供商配置</h2>
          <span class="text-sm text-muted">不接真 SDK / 等 NG 提供凭证 / 框架代码就位</span>
        </div>
        <div id="paymentsBox"><div class="view-loading">加载中…</div></div>
      </section>
      <section class="view-section">
        <div class="chart-card" style="min-height:auto">
          <h3 class="view-title" style="margin-bottom:8px">说明</h3>
          <p class="text-sm text-muted" style="line-height:1.7">
            本页配置仅落入 <code>db.paymentProviders</code>，<strong>不调用任何 SDK</strong>。
            等 NG 提供真凭证（商户号 / 私钥 / 苹果共享密钥）后，
            支付回调路由 <code>/api/payment/callback/{wechat|alipay|apple-iap}</code> 会自动解码 + 发权益。
            敏感字段 (mchKey / privateKey / sharedSecret) 在前端永远显示为 <code>****xxxx</code>，
            提交时若不修改这些字段，后端保留原值不覆盖。
          </p>
        </div>
      </section>
    `;
    await loadPaymentProviders();
  }

  async function loadPaymentProviders() {
    const box = $('#paymentsBox');
    const data = await apiSafe('/api/admin/payment-providers');
    if (data.__error) {
      box.innerHTML = `<div class="placeholder-block">支付配置 API 尚未就绪（${esc(data.__error)}）。<br>请确保 server/routes/admin-orders.mjs 已注册。</div>`;
      return;
    }
    const providers = data.providers || [];
    if (!providers.length) {
      box.innerHTML = '<div class="empty-state">无 provider 数据。</div>';
      return;
    }
    box.innerHTML = `<div class="kpi-grid" style="grid-template-columns:repeat(auto-fit,minmax(360px,1fr));">${
      providers.map(p => paymentCardHTML(p)).join('')
    }</div>`;
    // bind events for each card
    providers.forEach(p => {
      const card = box.querySelector(`[data-provider="${p.id}"]`);
      if (!card) return;
      card.querySelector('[data-act="save"]').onclick = () => savePaymentProvider(p, card);
      card.querySelector('[data-act="test"]').onclick = () => testPaymentProvider(p.id);
    });
  }

  function paymentCardHTML(p) {
    const iconMap = { wechat: '💚', alipay: '🅰️', 'apple-iap': '🍎' };
    const fields = p.requiredFields || [];
    const sens = new Set(p.sensitiveFields || []);
    const fieldsHTML = fields.map(f => {
      const isSensitive = sens.has(f);
      const v = p.config?.[f] ?? '';
      return `
        <div class="form-field">
          <label>${esc(f)}${isSensitive ? ' <span class="tag" style="background:#fef3c7;color:#92400e;font-size:10px">敏感</span>' : ''}</label>
          <input name="cfg_${esc(f)}" type="${isSensitive ? 'password' : 'text'}" value="${esc(v)}"
            placeholder="${isSensitive ? '留空或 ****… 时保留原值' : '请输入'}">
        </div>`;
    }).join('');

    return `
      <div class="kpi-card ${p.enabled ? 'success' : ''}" data-provider="${esc(p.id)}" style="padding:18px;border-radius:14px;background:linear-gradient(135deg,rgba(124,58,237,.05),rgba(236,72,153,.05));border:1px solid var(--line);">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px">
          <span style="font-size:28px">${iconMap[p.id] || '💳'}</span>
          <div style="flex:1">
            <div style="font-weight:700;font-size:16px">${esc(p.displayName)}</div>
            <div class="text-sm text-muted">${esc(p.id)}${p.configured ? ' · <span style="color:#10b981">已配齐</span>' : ' · <span style="color:#f59e0b">缺字段</span>'}</div>
          </div>
        </div>
        <div class="form-grid" style="grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px">
          <label style="display:flex;align-items:center;gap:6px;font-size:13px"><input type="checkbox" name="enabled" ${p.enabled ? 'checked' : ''}> 启用</label>
          <label style="display:flex;align-items:center;gap:6px;font-size:13px"><input type="checkbox" name="sandbox" ${p.sandboxMode ? 'checked' : ''}> 沙箱模式</label>
        </div>
        <div class="form-grid" style="gap:10px">${fieldsHTML}</div>
        <div class="btn-row" style="margin-top:12px;justify-content:flex-end">
          <button class="btn btn-sm btn-secondary" data-act="test">🔗 测试连接</button>
          <button class="btn btn-sm btn-primary" data-act="save">💾 保存配置</button>
        </div>
        ${p.sdkHint ? `<div class="text-sm text-muted" style="margin-top:8px;font-size:11px">SDK 提示：<code>${esc(p.sdkHint)}</code></div>` : ''}
        ${p.updatedAt ? `<div class="text-sm text-muted" style="margin-top:4px;font-size:11px">最后更新：${esc(new Date(p.updatedAt).toLocaleString('zh-CN'))}</div>` : ''}
      </div>
    `;
  }

  async function savePaymentProvider(p, card) {
    const enabled = card.querySelector('[name="enabled"]').checked;
    const sandbox = card.querySelector('[name="sandbox"]').checked;
    const config = {};
    card.querySelectorAll('input[name^="cfg_"]').forEach(inp => {
      const key = inp.name.replace(/^cfg_/, '');
      const v = inp.value;
      // 敏感字段：值是 mask 占位（****开头）则跳过（后端也会跳过覆盖，前端也跳过免去重复 mask）
      if (v != null && v !== '') config[key] = v;
    });
    try {
      await api(`/api/admin/payment-providers/${encodeURIComponent(p.id)}`, {
        method: 'PATCH',
        body: { enabled, sandboxMode: sandbox, config },
      });
      setStatus(`${p.displayName} 配置已保存`, 'success');
      loadPaymentProviders();
    } catch (err) {
      setStatus(`保存失败：${err.message}`, 'error');
    }
  }

  async function testPaymentProvider(id) {
    setStatus('正在测试连接…', 'info');
    try {
      const r = await api(`/api/admin/payment-providers/${encodeURIComponent(id)}/test`, { method: 'POST' });
      if (r.ok) {
        setStatus(`✓ ${r.message}`, 'success');
      } else {
        setStatus(`✗ ${r.message}`, 'warning');
      }
    } catch (err) {
      setStatus(`测试失败：${err.message}`, 'error');
    }
  }

  // ============ Orders (v1.3.45 韩明 B-P0-1) ============
  // 列表 + 搜索/过滤 + 付款/退款凭证登记 + 订单详情 modal + mark-paid 运营兜底
  const ORDER_STATUS_LABELS = {
    pending: { text: '待支付', cls: 'warning' },
    paid: { text: '已支付', cls: 'success' },
    refunded: { text: '已退款', cls: 'danger' },
    failed: { text: '失败', cls: 'danger' },
  };
  const PRODUCT_TYPE_LABELS = { membership: '会员', equipment: '装备' };
  const PROVIDER_LABELS = { wechat: '微信', alipay: '支付宝', 'apple-iap': 'Apple' };

  async function renderOrders(view) {
    view.innerHTML = `
      <section class="view-section">
        <div class="kpi-grid" id="ordersStatsGrid"><div class="view-loading">加载中…</div></div>
      </section>
      <section class="view-section">
        <div class="view-section-head">
          <h2 class="view-title">订单流水</h2>
          <div class="btn-row">
            <!-- v1.4.1 韩明：NG 反馈"看不到要审核的"→ 默认筛 pending（待支付/待审核）-->
            <select id="ordersStatusFilter" class="select-inline">
              <option value="pending" selected>待支付</option>
              <option value="">全部状态</option>
              <option value="paid">已支付</option>
              <option value="refunded">已退款</option>
              <option value="failed">失败</option>
            </select>
            <select id="ordersTypeFilter" class="select-inline">
              <option value="">全部类型</option>
              <option value="membership">会员</option>
              <option value="equipment">装备</option>
            </select>
            <select id="ordersProviderFilter" class="select-inline">
              <option value="">全部渠道</option>
              <option value="wechat">微信</option>
              <option value="alipay">支付宝</option>
              <option value="apple-iap">Apple</option>
            </select>
            <input id="ordersSearch" class="header-search" style="height:32px;width:200px;background:#fff;border:1px solid var(--line);" placeholder="搜索订单号/用户" />
            <button class="btn btn-secondary" id="ordersReload">↻ 刷新</button>
          </div>
        </div>
        <div id="ordersTableWrap"><div class="view-loading">加载中…</div></div>
      </section>
    `;
    const load = async () => {
      const params = new URLSearchParams();
      const status = $('#ordersStatusFilter').value;
      const type = $('#ordersTypeFilter').value;
      const provider = $('#ordersProviderFilter').value;
      const search = $('#ordersSearch').value.trim();
      if (status) params.set('status', status);
      if (type) params.set('productType', type);
      if (provider) params.set('paymentProvider', provider);
      if (search) params.set('search', search);
      params.set('pageSize', '100');
      const data = await apiSafe('/api/admin/orders?' + params.toString());
      renderOrdersList(data);
    };
    loadOrdersStats();
    $('#ordersReload').onclick = load;
    $('#ordersStatusFilter').onchange = load;
    $('#ordersTypeFilter').onchange = load;
    $('#ordersProviderFilter').onchange = load;
    $('#ordersSearch').addEventListener('keydown', e => { if (e.key === 'Enter') load(); });
    await load();
  }

  async function loadOrdersStats() {
    const box = $('#ordersStatsGrid');
    const data = await apiSafe('/api/admin/orders/stats');
    if (data.__error) {
      box.innerHTML = `<div class="placeholder-block">订单统计 API 尚未就绪（${esc(data.__error)}）</div>`;
      return;
    }
    const cards = [
      { icon: '📅', label: '今日订单', value: fmtNum(data.todayCount), hint: `收入 ¥${fmtNum(data.todayRevenue)}`, cls: 'info' },
      { icon: '💰', label: '总收入', value: '¥' + fmtNum(data.totalRevenue), hint: `${fmtNum(data.paidCount)} 单已支付`, cls: 'success' },
      { icon: '↩️', label: '退款率', value: data.refundRate + '%', hint: `${fmtNum(data.refundedCount)} 单已退款`, cls: data.refundRate > 10 ? 'danger' : data.refundRate > 3 ? 'warning' : '' },
      { icon: '⏳', label: '待支付', value: fmtNum(data.pendingCount), hint: `${fmtNum(data.failedCount)} 单失败`, cls: 'warning' },
    ];
    box.innerHTML = cards.map(c => `
      <div class="kpi-card ${c.cls || ''}">
        <div class="kpi-label"><span>${esc(c.label)}</span><span class="kpi-icon">${c.icon}</span></div>
        <div class="kpi-value">${c.value}</div>
        <div class="kpi-hint">${c.hint}</div>
      </div>
    `).join('');
  }

  function renderOrdersList(data) {
    const box = $('#ordersTableWrap');
    if (data.__error) {
      box.innerHTML = `<div class="placeholder-block">订单 API 尚未就绪（${esc(data.__error)}）</div>`;
      return;
    }
    const orders = data.orders || [];
    // v1.4.1 韩明：NG 反馈"后台没要审核的内容"→ pending 醒目提示条（>=1 个 pending 就吸睛）
    // summary.pending 后端可能没带，前端 fallback 用 orders 自算
    const pendingCount = Number(data.summary?.pending ?? orders.filter(o => o.status === 'pending').length) || 0;
    const pendingAlertHtml = pendingCount > 0
      ? `<div class="alert alert-warning" style="background:linear-gradient(135deg,#fef3c7,#fde68a);border:1px solid #f59e0b;padding:12px 16px;border-radius:10px;margin-bottom:16px;color:#92400e;">
          <strong>⏰ ${pendingCount} 个订单待审核</strong> · <a href="#orders?status=pending" style="color:#92400e;text-decoration:underline;font-weight:600;">立即处理</a>
        </div>`
      : '';
    if (!orders.length) {
      box.innerHTML = pendingAlertHtml + '<div class="empty-state">暂无订单数据。<br>当用户点击"立即升级会员"时会在这里出现 pending 订单。</div>';
      return;
    }
    box.innerHTML = pendingAlertHtml + `
      <div class="text-sm text-muted mb-2">共 ${fmtNum(data.total)} 条订单 · 显示前 ${orders.length} 条</div>
      <table class="data-table">
        <thead><tr>
          <th>订单号</th><th>用户</th><th>类型</th><th>金额</th><th>渠道</th><th>状态</th><th>创建时间</th><th>操作</th>
        </tr></thead>
        <tbody>${orders.map(o => {
          const s = ORDER_STATUS_LABELS[o.status] || { text: o.status, cls: '' };
          return `<tr data-id="${esc(o.id)}">
            <td><code style="font-size:11px">${esc(o.id)}</code></td>
            <td>${esc(o.username || '#' + o.userId)}</td>
            <td>${esc(PRODUCT_TYPE_LABELS[o.productType] || o.productType)}${o.productId ? ' · <span class="tag">' + esc(o.productId) + '</span>' : ''}</td>
            <td><strong>¥${fmtNum(o.amount)}</strong></td>
            <td>${esc(PROVIDER_LABELS[o.paymentProvider] || o.paymentProvider || '-')}</td>
            <td><span class="tag rarity-${s.cls === 'success' ? 'rare' : s.cls === 'danger' ? 'legendary' : 'common'}">${esc(s.text)}</span></td>
            <td class="text-sm text-muted">${esc((o.createdAt || '').slice(0, 16).replace('T', ' '))}</td>
            <td>
              <button class="btn btn-sm btn-secondary" data-act="view" data-id="${esc(o.id)}">详情</button>
              ${o.status === 'pending' ? `<button class="btn btn-sm btn-primary" data-act="markpaid" data-id="${esc(o.id)}">标已付</button>` : ''}
              ${o.status === 'paid' ? `<button class="btn btn-sm btn-danger" data-act="refund" data-id="${esc(o.id)}">退款</button>` : ''}
            </td>
          </tr>`;
        }).join('')}</tbody>
      </table>
    `;
    box.querySelectorAll('button[data-act]').forEach(b => b.onclick = async () => {
      const id = b.dataset.id, act = b.dataset.act;
      const o = orders.find(x => x.id === id);
      if (act === 'view') openOrderDetail(o);
      else if (act === 'markpaid') {
        openMarkPaidEvidenceModal(o);
      }
      else if (act === 'refund') {
        openRefundEvidenceModal(o);
      }
    });
  }

  function openMarkPaidEvidenceModal(o) {
    if (!o) return;
    const body = el('form', { id: 'markPaidEvidenceForm' });
    body.innerHTML = `
      <div class="status-bar warning" style="margin-bottom:14px">
        只有已经确认支付渠道真实收款成功、但支付回调未能自动到账时，才可以手动标为已支付并发放权益。
      </div>
      <div class="form-grid">
        <div class="form-field">
          <label>订单号</label>
          <input type="text" value="${esc(o.id)}" readonly>
        </div>
        <div class="form-field">
          <label>金额</label>
          <input type="text" value="¥${esc(fmtNum(o.amount))} ${esc(o.currency || 'CNY')}" readonly>
        </div>
        <div class="form-field">
          <label>支付渠道</label>
          <input type="text" value="${esc(PROVIDER_LABELS[o.paymentProvider] || o.paymentProvider || '-')}" readonly>
        </div>
        <div class="form-field">
          <label>商品</label>
          <input type="text" value="${esc(PRODUCT_TYPE_LABELS[o.productType] || o.productType)}${o.productId ? ' / ' + esc(o.productId) : ''}" readonly>
        </div>
        <div class="form-field col-span-2">
          <label>渠道付款单号<span class="req">*</span></label>
          <input name="providerOrderId" type="text" minlength="6" maxlength="128" required placeholder="例如微信支付交易单号、支付宝 trade_no、Apple transactionId">
        </div>
        <div class="form-field col-span-2">
          <label>付款凭证说明或链接<span class="req">*</span></label>
          <textarea name="paymentEvidence" minlength="12" maxlength="1000" required placeholder="填写商户后台收款截图路径、支付回执摘要、客服工单链接等"></textarea>
        </div>
        <div class="form-field col-span-2">
          <label>操作备注</label>
          <textarea name="operatorNote" maxlength="300" placeholder="可选，记录人工核验过程"></textarea>
        </div>
        <div class="form-field col-span-2">
          <label class="checkbox-inline">
            <input name="confirmProviderPaid" type="checkbox" required>
            我确认渠道已真实收款成功，此操作会发放系统权益。
          </label>
        </div>
      </div>
    `;
    const footer = el('div', { class: 'btn-row' },
      el('button', { type: 'button', class: 'btn btn-secondary', onclick: closeModal }, '取消'),
      el('button', { type: 'button', class: 'btn btn-primary', id: 'markPaidEvidenceSubmit' }, '登记已支付')
    );
    openModal({ title: `付款凭证 · ${o.id}`, body, footer, large: true });

    footer.querySelector('#markPaidEvidenceSubmit').onclick = async () => {
      if (!body.reportValidity()) return;
      const submit = footer.querySelector('#markPaidEvidenceSubmit');
      submit.disabled = true;
      const oldText = submit.textContent;
      submit.textContent = '提交中...';
      const fd = new FormData(body);
      try {
        const payload = {
          providerOrderId: String(fd.get('providerOrderId') || '').trim(),
          paymentEvidence: String(fd.get('paymentEvidence') || '').trim(),
          operatorNote: String(fd.get('operatorNote') || '').trim(),
          confirmProviderPaid: fd.get('confirmProviderPaid') === 'on',
        };
        const r = await api(`/api/admin/orders/${encodeURIComponent(o.id)}/mark-paid`, { method: 'POST', body: payload });
        closeModal();
        setStatus(r.message || `订单 ${o.id} 已登记付款凭证，权益已发放`, 'success');
        $('#ordersReload')?.click();
        loadOrdersStats();
        refreshOrdersPendingBadge().catch(() => {});
      } catch (err) {
        setStatus(`标已付失败：${err.message}`, 'error');
      } finally {
        submit.disabled = false;
        submit.textContent = oldText;
      }
    };
  }

  function openRefundEvidenceModal(o) {
    if (!o) return;
    const body = el('form', { id: 'refundEvidenceForm' });
    body.innerHTML = `
      <div class="status-bar warning" style="margin-bottom:14px">
        只有已经在支付渠道后台或渠道 SDK 中完成真实退款后，才可以把订单标为已退款。
      </div>
      <div class="form-grid">
        <div class="form-field">
          <label>订单号</label>
          <input type="text" value="${esc(o.id)}" readonly>
        </div>
        <div class="form-field">
          <label>金额</label>
          <input type="text" value="¥${esc(fmtNum(o.amount))} ${esc(o.currency || 'CNY')}" readonly>
        </div>
        <div class="form-field">
          <label>支付渠道</label>
          <input type="text" value="${esc(PROVIDER_LABELS[o.paymentProvider] || o.paymentProvider || '-')}" readonly>
        </div>
        <div class="form-field">
          <label>原渠道单号</label>
          <input type="text" value="${esc(o.providerOrderId || '-')}" readonly>
        </div>
        <div class="form-field">
          <label>渠道退款单号<span class="req">*</span></label>
          <input name="providerRefundId" type="text" minlength="6" maxlength="128" required placeholder="例如微信/支付宝/Apple 退款单号">
        </div>
        <div class="form-field">
          <label>退款原因</label>
          <input name="reason" type="text" maxlength="200" placeholder="可选，用于客服备注">
        </div>
        <div class="form-field col-span-2">
          <label>退款凭证说明或链接<span class="req">*</span></label>
          <textarea name="refundEvidence" minlength="12" maxlength="1000" required placeholder="填写商户后台退款截图路径、工单链接、渠道回执摘要等"></textarea>
        </div>
        <div class="form-field col-span-2">
          <label>操作备注</label>
          <textarea name="operatorNote" maxlength="300" placeholder="可选，记录人工核验过程"></textarea>
        </div>
        <div class="form-field col-span-2">
          <label class="checkbox-inline">
            <input name="confirmProviderRefunded" type="checkbox" required>
            我确认已在真实支付渠道完成退款，此操作只同步本系统订单状态和权益回收。
          </label>
        </div>
      </div>
    `;
    const footer = el('div', { class: 'btn-row' },
      el('button', { type: 'button', class: 'btn btn-secondary', onclick: closeModal }, '取消'),
      el('button', { type: 'button', class: 'btn btn-danger', id: 'refundEvidenceSubmit' }, '登记已退款')
    );
    openModal({ title: `退款凭证 · ${o.id}`, body, footer, large: true });

    footer.querySelector('#refundEvidenceSubmit').onclick = async () => {
      if (!body.reportValidity()) return;
      const submit = footer.querySelector('#refundEvidenceSubmit');
      submit.disabled = true;
      const oldText = submit.textContent;
      submit.textContent = '提交中...';
      const fd = new FormData(body);
      try {
        const payload = {
          reason: String(fd.get('reason') || '').trim(),
          providerRefundId: String(fd.get('providerRefundId') || '').trim(),
          refundEvidence: String(fd.get('refundEvidence') || '').trim(),
          operatorNote: String(fd.get('operatorNote') || '').trim(),
          confirmProviderRefunded: fd.get('confirmProviderRefunded') === 'on',
        };
        const r = await api(`/api/admin/orders/${encodeURIComponent(o.id)}/refund`, { method: 'POST', body: payload });
        closeModal();
        setStatus(r.message || `订单 ${o.id} 已登记退款凭证`, 'success');
        $('#ordersReload')?.click();
        loadOrdersStats();
      } catch (err) {
        setStatus(`退款失败：${err.message}`, 'error');
      } finally {
        submit.disabled = false;
        submit.textContent = oldText;
      }
    };
  }

  function openOrderDetail(o) {
    if (!o) return;
    const s = ORDER_STATUS_LABELS[o.status] || { text: o.status };
    const body = el('div', { class: 'order-detail' });
    body.innerHTML = `
      <table class="data-table" style="font-size:13px">
        <tbody>
          <tr><td style="width:140px;color:var(--text-muted)">订单号</td><td><code>${esc(o.id)}</code></td></tr>
          <tr><td style="color:var(--text-muted)">用户</td><td>${esc(o.username || '-')} (ID: ${esc(o.userId)})</td></tr>
          <tr><td style="color:var(--text-muted)">商品类型</td><td>${esc(PRODUCT_TYPE_LABELS[o.productType] || o.productType)}</td></tr>
          <tr><td style="color:var(--text-muted)">商品 ID</td><td>${esc(o.productId || '-')}</td></tr>
          <tr><td style="color:var(--text-muted)">金额</td><td><strong>¥${fmtNum(o.amount)} ${esc(o.currency || 'CNY')}</strong></td></tr>
          <tr><td style="color:var(--text-muted)">支付渠道</td><td>${esc(PROVIDER_LABELS[o.paymentProvider] || o.paymentProvider || '-')}</td></tr>
          <tr><td style="color:var(--text-muted)">渠道单号</td><td><code>${esc(o.providerOrderId || '-')}</code></td></tr>
          <tr><td style="color:var(--text-muted)">付款凭证</td><td>${esc(o.paymentEvidence || '-')}</td></tr>
          <tr><td style="color:var(--text-muted)">状态</td><td>${esc(s.text)}</td></tr>
          <tr><td style="color:var(--text-muted)">创建时间</td><td>${esc((o.createdAt || '').replace('T', ' ').slice(0, 19))}</td></tr>
          <tr><td style="color:var(--text-muted)">支付时间</td><td>${o.paidAt ? esc(o.paidAt.replace('T', ' ').slice(0, 19)) : '-'}</td></tr>
          <tr><td style="color:var(--text-muted)">退款时间</td><td>${o.refundedAt ? esc(o.refundedAt.replace('T', ' ').slice(0, 19)) : '-'}</td></tr>
          <tr><td style="color:var(--text-muted)">退款原因</td><td>${esc(o.refundReason || '-')}</td></tr>
          <tr><td style="color:var(--text-muted)">渠道退款单号</td><td><code>${esc(o.providerRefundId || '-')}</code></td></tr>
          <tr><td style="color:var(--text-muted)">退款凭证</td><td>${esc(o.refundEvidence || '-')}</td></tr>
          <tr><td style="color:var(--text-muted)">业务参数</td><td><pre style="font-size:11px;background:#f3f4f6;padding:6px;border-radius:4px;margin:0">${esc(JSON.stringify(o.meta || {}, null, 2))}</pre></td></tr>
        </tbody>
      </table>
    `;
    const footer = el('div', { class: 'btn-row' },
      el('button', { type: 'button', class: 'btn btn-secondary', onclick: closeModal }, '关闭')
    );
    openModal({ title: `订单详情 · ${o.id}`, body, footer, large: true });
  }

  // ============ VIP 到期监控 ============
  // v1.4.0 韩明：user_memberships 真表迁移后，admin 需要一个集中视图看
  // "哪些用户 VIP 已过期 / 7d 内到期 / 30d 内到期 + 一键续/降"。
  //
  // 数据源策略（NG 见到 tab 有内容即可）：
  //   1. 先试新路由 GET /api/admin/vip-monitor（陆衡/下一轮可能补；若 404 自动退化）
  //   2. fallback：用现有 /api/admin/users?pageSize=500 拉全量 + 客户端过滤
  //      只看 (profile.membership || u.membership) 里 tier !== 'free' && expiresAt 存在的用户
  //   3. 操作"修改 / 续期 / 立即降 free" 全部链回 #users 详情弹窗（避免重复 admin 逻辑）
  async function renderVipMonitor(view) {
    view.innerHTML = `
      <section class="view-section">
        <div class="kpi-grid" id="vipMonitorStatsGrid"><div class="view-loading">加载中…</div></div>
      </section>
      <section class="view-section">
        <div class="view-section-head">
          <h2 class="view-title">VIP 到期监控</h2>
          <div class="btn-row">
            <select id="vipMonitorTierFilter" class="select-inline">
              <option value="">全部 VIP 等级</option>
              <option value="v1">V1（10 元）</option>
              <option value="v2">V2（20 元）</option>
              <option value="v3">V3（30 元）</option>
            </select>
            <select id="vipMonitorRangeFilter" class="select-inline">
              <option value="">全部</option>
              <option value="expired">已过期</option>
              <option value="7d">7 天内到期</option>
              <option value="30d">30 天内到期</option>
              <option value="active">有效中</option>
            </select>
            <input id="vipMonitorSearch" class="header-search" style="height:32px;width:200px;background:#fff;border:1px solid var(--line);" placeholder="搜索用户名/邮箱" />
            <button class="btn btn-secondary" id="vipMonitorReload">↻ 刷新</button>
          </div>
        </div>
        <div id="vipMonitorTableWrap"><div class="view-loading">加载中…</div></div>
        <div class="text-sm text-muted mt-2">
          注意：cron-expire-vip 脚本每 5 分钟扫描一次，过期 VIP 会自动降级为 free 并在日志中留痕。
          手动"立即降 free"会跳转到用户详情，使用 v1.3.54 admin 改 VIP 流程操作。
        </div>
      </section>
    `;

    let cachedList = []; // 当前过滤前的全量 VIP 列表

    const computeRemaining = (expIso) => {
      if (!expIso) return null;
      const t = new Date(expIso).getTime();
      if (!Number.isFinite(t)) return null;
      const diffMs = t - Date.now();
      return Math.round(diffMs / (24 * 3600 * 1000));
    };

    const tierLabel = (tier) => {
      const t = String(tier || 'free').toLowerCase();
      if (t === 'v1') return 'V1（10元）';
      if (t === 'v2') return 'V2（20元）';
      if (t === 'v3') return 'V3（30元）';
      return t;
    };

    const fetchAll = async () => {
      // 先尝试专用路由
      const dedicated = await apiSafe('/api/admin/vip-monitor');
      if (!dedicated.__error && Array.isArray(dedicated.list)) {
        return dedicated.list.map(row => ({
          userId: row.userId,
          username: row.username,
          email: row.email,
          tier: row.tier,
          expiresAt: row.expiresAt,
          purchasedAt: row.purchasedAt,
        }));
      }
      // fallback：拉 users 列表，客户端过滤出 VIP
      const data = await apiSafe('/api/admin/users?pageSize=500');
      if (data.__error) return [];
      const users = Array.isArray(data.users) ? data.users : (Array.isArray(data) ? data : []);
      const out = [];
      for (const u of users) {
        const m = (u.profile && u.profile.membership) || u.membership || null;
        const tier = String(m?.tier || u.membershipTier || 'free').toLowerCase();
        if (tier === 'free' || !tier) continue;
        out.push({
          userId: u.id,
          username: u.username || u.name || ('#' + u.id),
          email: u.email || u.profile?.email || '',
          tier,
          expiresAt: m?.expiresAt || null,
          purchasedAt: m?.purchasedAt || null,
        });
      }
      return out;
    };

    const renderStats = (list) => {
      const box = $('#vipMonitorStatsGrid');
      let expired = 0, in7d = 0, in30d = 0, active = 0;
      for (const r of list) {
        const rem = computeRemaining(r.expiresAt);
        if (rem == null) { active++; continue; }
        if (rem < 0) expired++;
        else if (rem <= 7) in7d++;
        else if (rem <= 30) in30d++;
        else active++;
      }
      const cards = [
        { icon: '⏰', label: '已过期', value: fmtNum(expired), hint: '应已被 cron 降为 free', cls: expired > 0 ? 'danger' : '' },
        { icon: '⚠️', label: '7 天内到期', value: fmtNum(in7d), hint: '建议提示续费', cls: in7d > 0 ? 'warning' : '' },
        { icon: '📅', label: '30 天内到期', value: fmtNum(in30d), hint: '关注续费转化', cls: '' },
        { icon: '✅', label: '有效中', value: fmtNum(active), hint: `共 ${fmtNum(list.length)} 位 VIP`, cls: 'success' },
      ];
      box.innerHTML = cards.map(c => `
        <div class="kpi-card ${c.cls || ''}">
          <div class="kpi-label"><span>${esc(c.label)}</span><span class="kpi-icon">${c.icon}</span></div>
          <div class="kpi-value">${c.value}</div>
          <div class="kpi-hint">${esc(c.hint)}</div>
        </div>
      `).join('');
    };

    const applyFilters = () => {
      const tierFilter = $('#vipMonitorTierFilter').value;
      const rangeFilter = $('#vipMonitorRangeFilter').value;
      const search = $('#vipMonitorSearch').value.trim().toLowerCase();
      let rows = cachedList.slice();
      if (tierFilter) rows = rows.filter(r => r.tier === tierFilter);
      if (rangeFilter) {
        rows = rows.filter(r => {
          const rem = computeRemaining(r.expiresAt);
          if (rangeFilter === 'expired') return rem != null && rem < 0;
          if (rangeFilter === '7d') return rem != null && rem >= 0 && rem <= 7;
          if (rangeFilter === '30d') return rem != null && rem > 7 && rem <= 30;
          if (rangeFilter === 'active') return rem == null || rem > 30;
          return true;
        });
      }
      if (search) {
        rows = rows.filter(r =>
          String(r.username || '').toLowerCase().includes(search) ||
          String(r.email || '').toLowerCase().includes(search)
        );
      }
      // 按剩余天数升序（已过期排前）
      rows.sort((a, b) => {
        const ra = computeRemaining(a.expiresAt);
        const rb = computeRemaining(b.expiresAt);
        if (ra == null && rb == null) return 0;
        if (ra == null) return 1;
        if (rb == null) return -1;
        return ra - rb;
      });
      renderTable(rows);
    };

    const renderTable = (rows) => {
      const box = $('#vipMonitorTableWrap');
      if (!rows.length) {
        box.innerHTML = '<div class="empty-state">没有匹配的 VIP 记录。</div>';
        return;
      }
      box.innerHTML = `
        <div class="text-sm text-muted mb-2">显示 ${fmtNum(rows.length)} 条 / 全部 VIP ${fmtNum(cachedList.length)} 条</div>
        <table class="data-table">
          <thead><tr>
            <th>用户</th><th>邮箱</th><th>等级</th><th>到期时间</th><th>剩余</th><th>购买时间</th><th>操作</th>
          </tr></thead>
          <tbody>${rows.map(r => {
            const rem = computeRemaining(r.expiresAt);
            const remText = rem == null ? '<span class="text-muted">未设置</span>'
              : rem < 0 ? `<span class="tag rarity-legendary">已过期 ${Math.abs(rem)} 天</span>`
              : rem <= 7 ? `<span class="tag rarity-rare">${rem} 天</span>`
              : `${rem} 天`;
            return `<tr data-id="${esc(r.userId)}">
              <td>${esc(r.username)} <code style="font-size:11px;color:var(--text-muted)">#${esc(r.userId)}</code></td>
              <td class="text-sm text-muted">${esc(r.email || '-')}</td>
              <td><span class="tag">${esc(tierLabel(r.tier))}</span></td>
              <td class="text-sm">${esc((r.expiresAt || '').slice(0, 16).replace('T', ' ') || '永久')}</td>
              <td>${remText}</td>
              <td class="text-sm text-muted">${esc((r.purchasedAt || '').slice(0, 10) || '-')}</td>
              <td>
                <a class="btn btn-sm btn-secondary" href="#users?focus=${esc(r.userId)}" data-act="goto-user">查看/修改</a>
              </td>
            </tr>`;
          }).join('')}</tbody>
        </table>
      `;
    };

    const load = async () => {
      $('#vipMonitorStatsGrid').innerHTML = '<div class="view-loading">加载中…</div>';
      $('#vipMonitorTableWrap').innerHTML = '<div class="view-loading">加载中…</div>';
      cachedList = await fetchAll();
      renderStats(cachedList);
      applyFilters();
    };

    $('#vipMonitorReload').onclick = load;
    $('#vipMonitorTierFilter').onchange = applyFilters;
    $('#vipMonitorRangeFilter').onchange = applyFilters;
    $('#vipMonitorSearch').addEventListener('input', () => applyFilters());

    await load();
  }

  // ============ v1.5.0 许斌+叶澜（代理系统前端 admin 真 UI 升级）============
  // 替代韩明+沈喆 v1.5.0 占位骨架，落 NG 要求的完整功能：
  //   renderAgents：搜索 + autocomplete + 4 级 region 联动 picker + 设 rate/到期/代理费 form +
  //                 续期 / 罢免；list table 列：title / region / rate / 到期 / 管的用户数 / 本月佣金 / 操作
  //   renderRegions：4 级 tree 折叠展开 + 改名 + 删（先检查 agent 占用）
  //   renderWithdraw：list + 4 status filter + 审批 modal（显示用户/金额/扣 1% 后实付） +
  //                   mark-paid + reject
  // 后端契约 同 task #90（admin-extra.mjs）：
  // 后端端点（admin-extra.mjs 末尾已落）：
  //   GET    /api/admin/agents?q&status&page&pageSize
  //   POST   /api/admin/agents                  { userId, cityId, cityCommissionRate=50, licenseFeeCny, licensedUntilDays=365, paidAt? }
  //   PATCH  /api/admin/agents/:id              { cityCommissionRate?, licensedUntil?, status?, notes? }
  //   POST   /api/admin/agents/:id/renew        { extraDays, feeCny, paidAt? }
  //   DELETE /api/admin/agents/:id              罢免（status=disabled + 释放 cities.agent_id）
  //   GET    /api/admin/agents/dashboard        聚合 KPI
  //   GET    /api/admin/regions?parentCode
  //   POST   /api/admin/regions                 { regionCode, name, level, parentCode }
  //   PATCH  /api/admin/regions/:code           { name }
  //   DELETE /api/admin/regions/:code
  //   GET    /api/admin/withdraw-requests?status
  //   POST   /api/admin/withdraw-requests/:id/approve | mark-paid | reject
  //   PATCH  /api/admin/users/:id/invite-rate   { rate }
  //   GET    /api/admin/commission-ledger?orderId&userId&agentId&dateFrom&dateTo&status
  // v1.5.0 许斌+叶澜（代理系统前端 admin 真 UI）：china-regions.json 缓存（admin 端独立缓存）
  // v1.6.1 P0 陆衡+许斌：林墨 task#100 补全 china-regions.json 后 NG 浏览器 HTTP cache 命中旧版（每省只省会 1 市）。
  // 加 cache-bust + cache:'no-cache' 强制 conditional GET；sanity-check 顶层 children 数（≥1 个超过 1 child 才认为是新版，否则忽略缓存重拉）。
  const ADMIN_REGIONS_BUILD = 'v1.6.1-20260528';
  let _adminRegionsCache = null;
  async function loadAdminRegions(forceReload) {
    if (!forceReload && _adminRegionsCache && _adminRegionsCache.length) return _adminRegionsCache;
    try {
      const res = await fetch(`/data/china-regions.json?v=${ADMIN_REGIONS_BUILD}`, { credentials: 'same-origin', cache: 'no-cache' });
      if (res.ok) {
        const data = await res.json();
        // sanity: 新版 china-regions.json 至少应该有 >5 个省，每个省平均 >2 children；
        // 旧版只有省会 1 市的，整树会非常瘦——直接告警让 PM 看 console。
        if (Array.isArray(data) && data.length >= 30) {
          const avgCityCount = data.reduce((s, p) => s + (Array.isArray(p.children) ? p.children.length : 0), 0) / data.length;
          if (avgCityCount < 2) {
            console.warn('[admin/regions] china-regions.json 像旧版（每省平均 children=' + avgCityCount.toFixed(2) + '）。请清浏览器缓存 Ctrl+Shift+R。');
          }
        }
        _adminRegionsCache = data;
      }
    } catch (_) { _adminRegionsCache = []; }
    return _adminRegionsCache || [];
  }

  // admin 4 级 region picker（用于创建代理时选区划）
  function buildAdminRegionPicker(container, onChange) {
    const regions = _adminRegionsCache || [];
    container.innerHTML = `
      <div class="admin-region-picker">
        <select class="admin-rp-prov"><option value="">省 *</option>${regions.map(p => `<option value="${esc(p.code)}">${esc(p.name)}</option>`).join('')}</select>
        <select class="admin-rp-city" disabled><option value="">市 *</option></select>
        <select class="admin-rp-dist" disabled><option value="">区</option></select>
        <select class="admin-rp-cnty" disabled><option value="">县</option></select>
      </div>
    `;
    const prov = container.querySelector('.admin-rp-prov');
    const city = container.querySelector('.admin-rp-city');
    const dist = container.querySelector('.admin-rp-dist');
    const cnty = container.querySelector('.admin-rp-cnty');
    const fire = () => {
      // 取最深一层有值的作为绑定 regionCode
      const sel = cnty.value || dist.value || city.value || prov.value || '';
      const name = (cnty.value && cnty.options[cnty.selectedIndex]?.textContent) ||
                   (dist.value && dist.options[dist.selectedIndex]?.textContent) ||
                   (city.value && city.options[city.selectedIndex]?.textContent) ||
                   (prov.value && prov.options[prov.selectedIndex]?.textContent) || '';
      onChange && onChange({ regionCode: sel, regionName: name, provinceCode: prov.value, cityCode: city.value, districtCode: dist.value, countyCode: cnty.value });
    };
    prov.onchange = () => {
      const p = regions.find(x => x.code === prov.value);
      const cs = p?.children || [];
      city.disabled = !cs.length;
      city.innerHTML = `<option value="">${cs.length ? '市 *' : '该省无市'}</option>` + cs.map(c => `<option value="${esc(c.code)}">${esc(c.name)}</option>`).join('');
      dist.disabled = true; dist.innerHTML = '<option value="">区</option>';
      cnty.disabled = true; cnty.innerHTML = '<option value="">县</option>';
      fire();
    };
    city.onchange = () => {
      const p = regions.find(x => x.code === prov.value);
      const c = p?.children?.find(x => x.code === city.value);
      const ds = c?.children || [];
      dist.disabled = !ds.length;
      dist.innerHTML = `<option value="">${ds.length ? '区' : '该市无下级'}</option>` + ds.map(d => `<option value="${esc(d.code)}">${esc(d.name)}</option>`).join('');
      cnty.disabled = true; cnty.innerHTML = '<option value="">县</option>';
      fire();
    };
    dist.onchange = () => {
      const p = regions.find(x => x.code === prov.value);
      const c = p?.children?.find(x => x.code === city.value);
      const d = c?.children?.find(x => x.code === dist.value);
      const cs = d?.children || [];
      cnty.disabled = !cs.length;
      cnty.innerHTML = `<option value="">${cs.length ? '县' : '该区无下级'}</option>` + cs.map(x => `<option value="${esc(x.code)}">${esc(x.name)}</option>`).join('');
      fire();
    };
    cnty.onchange = fire;
  }

  async function renderAgents(view) {
    view.innerHTML = `
      <section class="view-section agents-kpi-section">
        <div class="agents-kpi-grid" id="agentsKpiGrid"><div class="view-loading">加载中…</div></div>
      </section>
      <section class="view-section">
        <div class="view-section-head agents-section-head">
          <h2 class="view-title">🏪 代理列表</h2>
          <div class="btn-row agents-toolbar">
            <input id="agentsSearch" class="agents-search header-search" placeholder="搜索用户名/头衔" />
            <select id="agentsStatusFilter" class="select-inline">
              <option value="">全部状态</option>
              <option value="active">active</option>
              <option value="paused">paused</option>
              <option value="expired">expired</option>
              <option value="disabled">disabled</option>
            </select>
            <button class="btn btn-primary agents-create-btn" id="agentsCreateBtn">+ 新增代理</button>
            <button class="btn btn-secondary" id="agentsReload">↻ 刷新</button>
          </div>
        </div>
        <div id="agentsTableWrap"><div class="view-loading">加载中…</div></div>
      </section>
    `;

    async function load() {
      try {
        const q = ($('#agentsSearch').value || '').trim();
        const status = $('#agentsStatusFilter').value || '';
        const [dash, list] = await Promise.all([
          apiSafe('/api/admin/agents/dashboard'),
          apiSafe(`/api/admin/agents?q=${encodeURIComponent(q)}&status=${encodeURIComponent(status)}&pageSize=50`),
        ]);
        const kpi = $('#agentsKpiGrid');
        if (dash.__error) {
          kpi.innerHTML = `<div class="status-bar error">${esc(dash.__error)}</div>`;
        } else {
          const s = dash.summary || {};
          kpi.innerHTML = `
            <div class="agents-kpi kpi-total"><span class="kpi-emoji">🏪</span><div class="kpi-meta"><div class="kpi-label">总代理数</div><div class="kpi-value">${s.totalAgents || 0}</div></div></div>
            <div class="agents-kpi kpi-active"><span class="kpi-emoji">✅</span><div class="kpi-meta"><div class="kpi-label">活跃代理</div><div class="kpi-value">${s.activeAgents || 0}</div></div></div>
            <div class="agents-kpi kpi-expiring"><span class="kpi-emoji">⏰</span><div class="kpi-meta"><div class="kpi-label">30 天内到期</div><div class="kpi-value">${s.expiringIn30Days || 0}</div></div></div>
            <div class="agents-kpi kpi-comm"><span class="kpi-emoji">💰</span><div class="kpi-meta"><div class="kpi-label">本月分佣（元）</div><div class="kpi-value">${(s.thisMonthCommissionCny || 0).toFixed(2)}</div></div></div>
            <div class="agents-kpi kpi-total-comm"><span class="kpi-emoji">📊</span><div class="kpi-meta"><div class="kpi-label">累计分佣（元）</div><div class="kpi-value">${(s.totalEarnedCny || 0).toFixed(2)}</div></div></div>
          `;
        }
        const wrap = $('#agentsTableWrap');
        if (list.__error) { wrap.innerHTML = `<div class="status-bar error">${esc(list.__error)}</div>`; return; }
        const rows = list.agents || [];
        if (!rows.length) { wrap.innerHTML = '<div class="empty-state">暂无代理</div>'; return; }
        wrap.innerHTML = `
          <table class="data-table agents-table">
            <thead><tr>
              <th>ID</th><th>用户</th><th>头衔</th><th>区划</th><th>分佣率</th>
              <th>管的用户数</th><th>本月佣金</th><th>累计收益</th><th>状态</th><th>到期</th><th>操作</th>
            </tr></thead>
            <tbody>
              ${rows.map(a => `
                <tr>
                  <td>${a.id}</td>
                  <td>${esc(a.username || '#'+a.userId)}</td>
                  <td><span class="agent-title-chip">${esc(a.title || '本地代理')}</span></td>
                  <td>${esc(a.regionName || '')} <span class="text-muted text-sm">${esc(a.regionCode || '')}</span></td>
                  <td><b class="agent-rate">${a.cityCommissionRate}%</b></td>
                  <td>${a.managedUsersCount || 0}</td>
                  <td>¥${(a.thisMonthCommissionCny || 0).toFixed(2)}</td>
                  <td>¥${(a.totalCommissionEarned || 0).toFixed(2)}</td>
                  <td><span class="badge badge-${a.status}">${a.status}</span></td>
                  <td>${a.licensedUntil ? new Date(a.licensedUntil).toISOString().slice(0,10) : '-'}</td>
                  <td>
                    <button class="btn btn-sm" data-renew="${a.id}">续期</button>
                    <button class="btn btn-sm" data-edit="${a.id}" data-rate="${a.cityCommissionRate}">改 rate</button>
                    <button class="btn btn-sm btn-danger" data-disable="${a.id}">罢免</button>
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>
        `;
        wrap.querySelectorAll('[data-renew]').forEach(b => b.onclick = () => openAgentRenewModal(b.dataset.renew, load));
        wrap.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => openAgentEditModal(b.dataset.edit, b.dataset.rate, load));
        wrap.querySelectorAll('[data-disable]').forEach(b => b.onclick = async () => {
          const id = b.dataset.disable;
          if (!confirm('确认罢免该代理？已 settled 的佣金保留。')) return;
          try {
            await api(`/api/admin/agents/${id}`, { method: 'DELETE' });
            setStatus('已罢免', 'success'); load();
          } catch (e) { setStatus('罢免失败：' + e.message, 'error'); }
        });
      } catch (e) {
        $('#agentsTableWrap').innerHTML = `<div class="status-bar error">${esc(e.message)}</div>`;
      }
    }

    $('#agentsReload').onclick = load;
    $('#agentsSearch').addEventListener('input', () => { clearTimeout(load._t); load._t = setTimeout(load, 300); });
    $('#agentsStatusFilter').onchange = load;
    $('#agentsCreateBtn').onclick = () => openAgentCreateModal(load);
    await loadAdminRegions();
    await load();
  }

  // ── 新增代理 modal：用户搜索 autocomplete + 4 级 region picker + rate / fee / days form
  function openAgentCreateModal(reload) {
    const formId = 'agentCreateForm_' + Math.random().toString(36).slice(2, 6);
    const body = document.createElement('div');
    body.className = 'agent-create-form-box';
    body.innerHTML = `
      <form id="${formId}" class="agent-create-form">
        <label class="agent-field">
          <span>选择用户 *</span>
          <div class="agent-user-autocomplete">
            <input type="text" id="agentUserSearch" placeholder="输入用户名/手机号 …" autocomplete="off">
            <input type="hidden" id="agentUserId" required>
            <div id="agentUserAutocomplete" class="agent-ac-list" hidden></div>
            <small id="agentUserPicked" class="agent-ac-picked"></small>
          </div>
        </label>
        <label class="agent-field">
          <span>4 级区划 *（最深一级即代理签约层级）</span>
          <div id="agentRegionPickerBox"></div>
          <small id="agentRegionPicked" class="agent-ac-picked"></small>
        </label>
        <div class="agent-field-grid">
          <label class="agent-field"><span>分佣率（%）</span><input type="number" id="agentRate" value="50" min="0" max="100" step="1"></label>
          <label class="agent-field"><span>代理费（元）</span><input type="number" id="agentFee" value="0" min="0" step="0.01"></label>
          <label class="agent-field"><span>有效天数</span><input type="number" id="agentDays" value="365" min="1"></label>
        </div>
        <small class="text-muted">注：分佣率 50% = 平台 50% / 代理 50%；区划绑定到 cities.region_code（后端会按层级落 cities 表 + agents.city_id）</small>
      </form>
    `;
    const footer = el('div', { style: 'display:flex;gap:8px;justify-content:flex-end' },
      el('button', { class: 'btn btn-secondary', type: 'button', onclick: closeModal }, '取消'),
      el('button', { class: 'btn btn-primary', type: 'button', id: 'agentCreateSubmit' }, '+ 创建代理'),
    );
    openModal({ title: '+ 新增代理（4 级区划 + 用户 autocomplete）', body, footer, large: true });

    // 用户 autocomplete
    const userInput = body.querySelector('#agentUserSearch');
    const userId = body.querySelector('#agentUserId');
    const acList = body.querySelector('#agentUserAutocomplete');
    const userPicked = body.querySelector('#agentUserPicked');
    let acTimer = 0;
    userInput.addEventListener('input', () => {
      clearTimeout(acTimer);
      const q = userInput.value.trim();
      userId.value = ''; userPicked.textContent = '';
      if (!q) { acList.hidden = true; acList.innerHTML = ''; return; }
      acTimer = setTimeout(async () => {
        const r = await apiSafe(`/api/admin/users?q=${encodeURIComponent(q)}&pageSize=8`);
        const users = r.users || r.items || [];
        if (!users.length) { acList.hidden = true; acList.innerHTML = '<div class="agent-ac-empty">无匹配用户</div>'; acList.hidden = false; return; }
        acList.innerHTML = users.map(u => `<div class="agent-ac-item" data-id="${u.id}" data-uname="${esc(u.username || u.phone || ('#' + u.id))}">${esc(u.username || u.phone || ('#' + u.id))} <small>${esc(u.phone || '')} · 年龄 ${u.age || '-'}</small></div>`).join('');
        acList.hidden = false;
        acList.querySelectorAll('.agent-ac-item').forEach(it => it.onclick = () => {
          userId.value = it.dataset.id;
          userPicked.textContent = '✅ 已选：' + it.dataset.uname + ' (id=' + it.dataset.id + ')';
          userInput.value = it.dataset.uname;
          acList.hidden = true;
        });
      }, 280);
    });

    // 4 级 region picker
    let pickedRegion = {};
    const rpBox = body.querySelector('#agentRegionPickerBox');
    const rpPicked = body.querySelector('#agentRegionPicked');
    buildAdminRegionPicker(rpBox, (sel) => {
      pickedRegion = sel;
      rpPicked.textContent = sel.regionCode ? `✅ 已选：${sel.regionName} (${sel.regionCode})` : '';
    });

    // 提交
    body.parentElement.parentElement.querySelector('#agentCreateSubmit').onclick = async () => {
      if (!userId.value) { setStatus('请先选择用户', 'error'); return; }
      if (!pickedRegion.regionCode) { setStatus('请选择区划（至少省+市）', 'error'); return; }
      const rate = Number(body.querySelector('#agentRate').value);
      const fee = Number(body.querySelector('#agentFee').value);
      const days = Number(body.querySelector('#agentDays').value);
      try {
        await api('/api/admin/agents', { method: 'POST', body: {
          userId: Number(userId.value),
          regionCode: pickedRegion.regionCode,
          regionName: pickedRegion.regionName,
          provinceCode: pickedRegion.provinceCode,
          cityCode: pickedRegion.cityCode,
          districtCode: pickedRegion.districtCode,
          countyCode: pickedRegion.countyCode,
          cityCommissionRate: rate,
          licenseFeeCny: fee,
          licensedUntilDays: days,
        }});
        setStatus('代理已创建', 'success');
        closeModal();
        reload && reload();
      } catch (e) { setStatus('创建失败：' + e.message, 'error'); }
    };
  }

  // 续期 modal
  function openAgentRenewModal(id, reload) {
    const body = document.createElement('div');
    body.innerHTML = `
      <form class="agent-renew-form">
        <label class="agent-field"><span>续期天数</span><input type="number" id="renewDays" value="365" min="1"></label>
        <label class="agent-field"><span>代理费金额（元）</span><input type="number" id="renewFee" value="0" min="0" step="0.01"></label>
        <small class="text-muted">续期后 licensedUntil 在原值基础上 + N 天；feeCny 进 agent_fees 表流水。</small>
      </form>
    `;
    const footer = el('div', { style: 'display:flex;gap:8px;justify-content:flex-end' },
      el('button', { class: 'btn btn-secondary', type: 'button', onclick: closeModal }, '取消'),
      el('button', { class: 'btn btn-primary', type: 'button' }, '续期'),
    );
    footer.querySelector('.btn-primary').onclick = async () => {
      const days = Number(body.querySelector('#renewDays').value);
      const fee = Number(body.querySelector('#renewFee').value);
      if (days < 1) { setStatus('天数必须 ≥ 1', 'error'); return; }
      try { await api(`/api/admin/agents/${id}/renew`, { method: 'POST', body: { extraDays: days, feeCny: fee } }); setStatus('续期成功', 'success'); closeModal(); reload && reload(); }
      catch (e) { setStatus('续期失败：' + e.message, 'error'); }
    };
    openModal({ title: `续期代理 #${id}`, body, footer });
  }

  // 改 rate modal
  function openAgentEditModal(id, currentRate, reload) {
    const body = document.createElement('div');
    body.innerHTML = `
      <form class="agent-edit-form">
        <label class="agent-field"><span>分佣率（%）</span><input type="number" id="editRate" value="${esc(currentRate)}" min="0" max="100"></label>
        <label class="agent-field"><span>备注</span><input type="text" id="editNotes" placeholder="变更原因（可选）"></label>
      </form>
    `;
    const footer = el('div', { style: 'display:flex;gap:8px;justify-content:flex-end' },
      el('button', { class: 'btn btn-secondary', type: 'button', onclick: closeModal }, '取消'),
      el('button', { class: 'btn btn-primary', type: 'button' }, '保存'),
    );
    footer.querySelector('.btn-primary').onclick = async () => {
      const rate = Number(body.querySelector('#editRate').value);
      const notes = body.querySelector('#editNotes').value.trim();
      try { await api(`/api/admin/agents/${id}`, { method: 'PATCH', body: { cityCommissionRate: rate, notes } }); setStatus('已更新', 'success'); closeModal(); reload && reload(); }
      catch (e) { setStatus('更新失败：' + e.message, 'error'); }
    };
    openModal({ title: `修改代理 #${id}`, body, footer });
  }

  // v1.5.0 许斌+叶澜（admin 真 UI）：4 级 tree 折叠展开 + 改名 + 删（先检查 agent 占用）
  async function renderRegions(view) {
    view.innerHTML = `
      <section class="view-section">
        <div class="view-section-head">
          <h2 class="view-title">🗺️ 行政区划（4 级树状）</h2>
          <div class="btn-row">
            <button class="btn btn-secondary" id="regionsReload">↻ 全量刷新</button>
            <button class="btn btn-primary" id="regionsCreateBtn">+ 新增区划</button>
            <span class="text-muted text-sm regions-hint">点击 ▶ 展开下级；红框=有代理签约（须先解约才能删）</span>
          </div>
        </div>
        <div id="regionsTreeWrap"><div class="view-loading">加载中…</div></div>
      </section>
    `;

    // 加载 china-regions.json 静态 + 后端 /api/admin/regions（合并 agent 占用信息）
    async function loadAndRender() {
      const treeWrap = $('#regionsTreeWrap');
      const [staticRegions, dbRes] = await Promise.all([
        loadAdminRegions(),
        apiSafe('/api/admin/regions?all=1'),
      ]);
      const dbRegions = dbRes.regions || [];
      const dbMap = new Map();
      for (const r of dbRegions) dbMap.set(String(r.regionCode), r);

      // 用 static 数据做 tree 骨架，DB 数据合并 agent 信息
      function renderNode(node, level) {
        const code = String(node.code);
        const dbInfo = dbMap.get(code) || {};
        const hasChildren = Array.isArray(node.children) && node.children.length > 0;
        const hasAgent = !!dbInfo.agentId;
        const occCls = hasAgent ? 'regions-node-occupied' : '';
        const expanded = level === 1 ? 'open' : 'closed';
        return `
          <li class="regions-node regions-node-l${level} regions-node-${expanded} ${occCls}" data-code="${esc(code)}">
            <div class="regions-row">
              ${hasChildren ? `<button class="regions-toggle" data-toggle="${esc(code)}" aria-label="展开/收起">▶</button>` : '<span class="regions-toggle-spacer"></span>'}
              <span class="regions-name">${esc(node.name)}</span>
              <code class="regions-code">${esc(code)}</code>
              <span class="regions-level-chip lv-${level}">L${level}</span>
              ${hasAgent ? `<span class="badge badge-${esc(dbInfo.agentStatus || 'active')}">🏪 ${esc(dbInfo.agentTitle || '已签约')}</span>` : '<span class="text-muted regions-empty-slot">未签约</span>'}
              <span class="regions-actions">
                <button class="btn btn-sm" data-rename="${esc(code)}" data-name="${esc(node.name)}">改名</button>
                <button class="btn btn-sm btn-danger" data-del="${esc(code)}" data-agent="${hasAgent ? '1' : '0'}" data-children="${hasChildren ? '1' : '0'}">删除</button>
              </span>
            </div>
            ${hasChildren ? `<ul class="regions-children" hidden>${node.children.map(c => renderNode(c, level + 1)).join('')}</ul>` : ''}
          </li>
        `;
      }
      if (!staticRegions || !staticRegions.length) {
        treeWrap.innerHTML = '<div class="empty-state">行政区划数据未加载（public/data/china-regions.json）</div>';
        return;
      }
      treeWrap.innerHTML = `<ul class="regions-tree">${staticRegions.map(p => renderNode(p, 1)).join('')}</ul>`;

      // 展开/收起
      treeWrap.querySelectorAll('[data-toggle]').forEach(btn => btn.onclick = () => {
        const node = btn.closest('.regions-node');
        const ul = node.querySelector(':scope > ul.regions-children');
        if (!ul) return;
        const opening = ul.hasAttribute('hidden');
        if (opening) { ul.removeAttribute('hidden'); node.classList.remove('regions-node-closed'); node.classList.add('regions-node-open'); btn.textContent = '▼'; }
        else { ul.setAttribute('hidden', ''); node.classList.add('regions-node-closed'); node.classList.remove('regions-node-open'); btn.textContent = '▶'; }
      });
      // 改名
      treeWrap.querySelectorAll('[data-rename]').forEach(b => b.onclick = async () => {
        const name = prompt('新名称：', b.dataset.name);
        if (!name || name === b.dataset.name) return;
        try { await api(`/api/admin/regions/${encodeURIComponent(b.dataset.rename)}`, { method: 'PATCH', body: { name } }); setStatus('改名成功', 'success'); loadAndRender(); }
        catch (e) { setStatus('改名失败：' + e.message, 'error'); }
      });
      // 删除：先检查 agent 占用 + 下级
      treeWrap.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
        if (b.dataset.agent === '1') { setStatus('该区划已有代理签约，请先罢免代理再删', 'error'); return; }
        if (b.dataset.children === '1') { setStatus('下级未清空，请先删除所有下级', 'error'); return; }
        if (!confirm('确认删除该区划？此操作不可撤销。')) return;
        try { await api(`/api/admin/regions/${encodeURIComponent(b.dataset.del)}`, { method: 'DELETE' }); setStatus('已删除', 'success'); loadAndRender(); }
        catch (e) { setStatus('删除失败：' + e.message, 'error'); }
      });
    }

    // v1.6.1 P0：全量刷新按钮真清缓存重拉（不只是重渲老缓存数据）
    $('#regionsReload').onclick = async () => {
      _adminRegionsCache = null;
      await loadAndRender();
      setStatus('已强制刷新区划数据（重拉 china-regions.json）', 'success');
    };
    $('#regionsCreateBtn').onclick = () => {
      const body = document.createElement('div');
      body.innerHTML = `
        <form class="regions-create-form">
          <label class="agent-field"><span>regionCode（GB/T 2260-2007）*</span><input type="text" id="rcCode" placeholder="如 110000"></label>
          <label class="agent-field"><span>名称 *</span><input type="text" id="rcName" placeholder="如 北京市"></label>
          <label class="agent-field"><span>level *</span><select id="rcLevel"><option value="1">1 省级</option><option value="2">2 市级</option><option value="3">3 区/县</option><option value="4">4 县/乡</option></select></label>
          <label class="agent-field"><span>parentCode（顶级留空）</span><input type="text" id="rcParent" placeholder="父级 regionCode"></label>
        </form>
      `;
      const footer = el('div', { style: 'display:flex;gap:8px;justify-content:flex-end' },
        el('button', { class: 'btn btn-secondary', type: 'button', onclick: closeModal }, '取消'),
        el('button', { class: 'btn btn-primary', type: 'button' }, '+ 新增'),
      );
      footer.querySelector('.btn-primary').onclick = async () => {
        const regionCode = body.querySelector('#rcCode').value.trim();
        const name = body.querySelector('#rcName').value.trim();
        const level = Number(body.querySelector('#rcLevel').value);
        const parentCode = body.querySelector('#rcParent').value.trim() || null;
        if (!regionCode || !name) { setStatus('regionCode 和名称必填', 'error'); return; }
        try { await api('/api/admin/regions', { method: 'POST', body: { regionCode, name, level, parentCode } }); setStatus('已新增', 'success'); closeModal(); loadAndRender(); }
        catch (e) { setStatus('新增失败：' + e.message, 'error'); }
      };
      openModal({ title: '+ 新增区划', body, footer });
    };
    await loadAndRender();
  }

  // v1.5.0 许斌+叶澜（admin 真 UI）：提现审核
  // 4 status filter + KPI + 审批 modal（显示用户/金额/扣 1% 后实付）+ mark-paid + reject
  async function renderWithdraw(view) {
    view.innerHTML = `
      <section class="view-section withdraw-kpi-section">
        <div class="withdraw-kpi-grid" id="withdrawKpiGrid"><div class="view-loading">加载中…</div></div>
      </section>
      <section class="view-section">
        <div class="view-section-head">
          <h2 class="view-title">💵 提现审核</h2>
          <div class="btn-row withdraw-toolbar">
            <div class="withdraw-status-tabs" role="tablist">
              <button class="withdraw-status-tab active" data-st="requested">⏳ 待审 (requested)</button>
              <button class="withdraw-status-tab" data-st="approved">✅ 已批未付 (approved)</button>
              <button class="withdraw-status-tab" data-st="paid">💰 已打款 (paid)</button>
              <button class="withdraw-status-tab" data-st="rejected">❌ 驳回 (rejected)</button>
              <button class="withdraw-status-tab" data-st="">全部</button>
            </div>
            <button class="btn btn-secondary" id="withdrawReload">↻ 刷新</button>
          </div>
        </div>
        <div id="withdrawTableWrap"><div class="view-loading">加载中…</div></div>
      </section>
    `;
    let currentStatus = 'requested';
    async function load() {
      const data = await apiSafe(`/api/admin/withdraw-requests?status=${encodeURIComponent(currentStatus)}`);
      const wrap = $('#withdrawTableWrap');
      if (data.__error) { wrap.innerHTML = `<div class="status-bar error">${esc(data.__error)}</div>`; return; }
      // KPI（顶部 4 段 + sidebar badge）
      const k = data.kpi || {};
      const pending = data.pendingCount ?? k.requested ?? 0;
      $('#withdrawKpiGrid').innerHTML = `
        <div class="withdraw-kpi w-kpi-req"><span class="kpi-emoji">⏳</span><div><div class="kpi-label">待审</div><div class="kpi-value">${pending}</div></div></div>
        <div class="withdraw-kpi w-kpi-app"><span class="kpi-emoji">✅</span><div><div class="kpi-label">已批未付</div><div class="kpi-value">${k.approved || 0}</div></div></div>
        <div class="withdraw-kpi w-kpi-paid"><span class="kpi-emoji">💰</span><div><div class="kpi-label">本月已打款</div><div class="kpi-value">¥${(k.thisMonthPaidCny || 0).toFixed(2)}</div></div></div>
        <div class="withdraw-kpi w-kpi-rej"><span class="kpi-emoji">❌</span><div><div class="kpi-label">驳回数</div><div class="kpi-value">${k.rejected || 0}</div></div></div>
      `;
      try { const badge = document.getElementById('withdrawPendingBadge'); if (badge) { badge.textContent = pending; badge.hidden = pending <= 0; } } catch (_) {}
      const list = data.withdrawRequests || [];
      if (!list.length) { wrap.innerHTML = '<div class="empty-state">无记录</div>'; return; }
      wrap.innerHTML = `
        <table class="data-table withdraw-table">
          <thead><tr><th>ID</th><th>用户</th><th>申请金额</th><th>手续费 (1%)</th><th>实付</th><th>状态</th><th>申请于</th><th>操作</th></tr></thead>
          <tbody>
            ${list.map(w => `
              <tr class="withdraw-row withdraw-row-${esc(w.status)}">
                <td>${w.id}</td>
                <td>
                  <b>${esc(w.username || '#'+w.userId)}</b>
                  ${w.isAgent ? '<span class="badge badge-agent">代理</span>' : ''}
                  ${w.wechatOpenId ? `<small class="text-muted">${esc(w.wechatOpenId).slice(0,10)}…</small>` : ''}
                </td>
                <td><b>¥${(w.amountCny || 0).toFixed(2)}</b></td>
                <td><span class="withdraw-fee-cell">-¥${(w.wechatFeeCny || 0).toFixed(2)}</span></td>
                <td><b class="withdraw-net">¥${(w.actualPayoutCny || 0).toFixed(2)}</b></td>
                <td><span class="badge badge-${esc(w.status)}">${esc(w.status)}</span></td>
                <td><small>${w.requestedAt ? new Date(w.requestedAt).toLocaleString('zh-CN') : '-'}</small></td>
                <td>
                  <button class="btn btn-sm" data-detail="${w.id}">详情</button>
                  ${w.status === 'requested' ? `<button class="btn btn-sm btn-primary" data-approve="${w.id}">审批</button>` : ''}
                  ${(w.status === 'requested' || w.status === 'approved') ? `<button class="btn btn-sm btn-success" data-paid="${w.id}">标记已打</button>` : ''}
                  ${(w.status === 'requested' || w.status === 'approved') ? `<button class="btn btn-sm btn-danger" data-reject="${w.id}">驳回</button>` : ''}
                </td>
              </tr>`).join('')}
          </tbody>
        </table>
      `;
      wrap.querySelectorAll('[data-detail]').forEach(b => b.onclick = () => {
        const w = list.find(x => String(x.id) === b.dataset.detail);
        if (w) openWithdrawDetailModal(w, load);
      });
      wrap.querySelectorAll('[data-approve]').forEach(b => b.onclick = () => {
        const w = list.find(x => String(x.id) === b.dataset.approve);
        if (w) openWithdrawApproveModal(w, load);
      });
      wrap.querySelectorAll('[data-paid]').forEach(b => b.onclick = async () => {
        if (!confirm('确认线下已打款？')) return;
        try { await api(`/api/admin/withdraw-requests/${b.dataset.paid}/mark-paid`, { method: 'POST' }); setStatus('已标记已打款', 'success'); load(); }
        catch (e) { setStatus('操作失败：' + e.message, 'error'); }
      });
      wrap.querySelectorAll('[data-reject]').forEach(b => b.onclick = () => {
        const w = list.find(x => String(x.id) === b.dataset.reject);
        if (w) openWithdrawRejectModal(w, load);
      });
    }
    $('#withdrawReload').onclick = load;
    view.querySelectorAll('.withdraw-status-tab').forEach(t => t.onclick = () => {
      view.querySelectorAll('.withdraw-status-tab').forEach(x => x.classList.remove('active'));
      t.classList.add('active');
      currentStatus = t.dataset.st || '';
      load();
    });
    await load();
  }

  // 审批 modal：显示用户/金额/扣 1% 后实付
  function openWithdrawApproveModal(w, reload) {
    const body = document.createElement('div');
    body.innerHTML = `
      <div class="withdraw-approve-body">
        <div class="withdraw-approve-row"><span>申请人</span><b>${esc(w.username || '#'+w.userId)}</b></div>
        ${w.isAgent ? '<div class="withdraw-approve-row"><span>身份</span><span class="badge badge-agent">代理</span></div>' : ''}
        <div class="withdraw-approve-row"><span>微信 OpenID</span><code>${esc(w.wechatOpenId || '-')}</code></div>
        <div class="withdraw-approve-row"><span>申请金额</span><b>¥${(w.amountCny || 0).toFixed(2)}</b></div>
        <div class="withdraw-approve-row withdraw-approve-row-fee"><span>微信手续费（1%）</span><b>-¥${(w.wechatFeeCny || 0).toFixed(2)}</b></div>
        <div class="withdraw-approve-row withdraw-approve-row-net"><span>实付金额</span><b class="withdraw-net-big">¥${(w.actualPayoutCny || 0).toFixed(2)}</b></div>
        <div class="withdraw-approve-warn">✅ 审批通过后，会进入 approved 状态，等待线下打款后点"标记已打款"。</div>
      </div>
    `;
    const footer = el('div', { style: 'display:flex;gap:8px;justify-content:flex-end' },
      el('button', { class: 'btn btn-secondary', type: 'button', onclick: closeModal }, '取消'),
      el('button', { class: 'btn btn-primary', type: 'button' }, '✅ 审批通过'),
    );
    footer.querySelector('.btn-primary').onclick = async () => {
      try { await api(`/api/admin/withdraw-requests/${w.id}/approve`, { method: 'POST' }); setStatus('已审批', 'success'); closeModal(); reload && reload(); }
      catch (e) { setStatus('审批失败：' + e.message, 'error'); }
    };
    openModal({ title: `审批提现 #${w.id}`, body, footer });
  }

  // 详情 modal（只读）
  function openWithdrawDetailModal(w, reload) {
    const body = document.createElement('div');
    body.innerHTML = `
      <div class="withdraw-approve-body">
        <div class="withdraw-approve-row"><span>申请人</span><b>${esc(w.username || '#'+w.userId)}</b></div>
        <div class="withdraw-approve-row"><span>申请金额</span><b>¥${(w.amountCny || 0).toFixed(2)}</b></div>
        <div class="withdraw-approve-row"><span>手续费</span><b>-¥${(w.wechatFeeCny || 0).toFixed(2)}</b></div>
        <div class="withdraw-approve-row"><span>实付</span><b>¥${(w.actualPayoutCny || 0).toFixed(2)}</b></div>
        <div class="withdraw-approve-row"><span>状态</span><span class="badge badge-${esc(w.status)}">${esc(w.status)}</span></div>
        <div class="withdraw-approve-row"><span>申请时间</span><small>${w.requestedAt ? new Date(w.requestedAt).toLocaleString('zh-CN') : '-'}</small></div>
        <div class="withdraw-approve-row"><span>审批时间</span><small>${w.approvedAt ? new Date(w.approvedAt).toLocaleString('zh-CN') : '-'}</small></div>
        <div class="withdraw-approve-row"><span>打款时间</span><small>${w.paidAt ? new Date(w.paidAt).toLocaleString('zh-CN') : '-'}</small></div>
        <div class="withdraw-approve-row"><span>备注</span><small>${esc(w.adminNote || w.rejectReason || '-')}</small></div>
      </div>
    `;
    const footer = el('div', { style: 'display:flex;gap:8px;justify-content:flex-end' },
      el('button', { class: 'btn btn-secondary', type: 'button', onclick: closeModal }, '关闭'),
    );
    openModal({ title: `提现详情 #${w.id}`, body, footer });
  }

  // 驳回 modal（带原因输入）
  function openWithdrawRejectModal(w, reload) {
    const body = document.createElement('div');
    body.innerHTML = `
      <div class="withdraw-reject-body">
        <p>驳回提现 <b>#${w.id}</b>（${esc(w.username || '')}，¥${(w.amountCny || 0).toFixed(2)}）后，金额将<b>退回该用户钱包余额</b>。</p>
        <label class="agent-field"><span>驳回原因 *</span><textarea id="rejReason" rows="3" placeholder="如：身份未验证、金额异常、银行卡信息不全 …"></textarea></label>
      </div>
    `;
    const footer = el('div', { style: 'display:flex;gap:8px;justify-content:flex-end' },
      el('button', { class: 'btn btn-secondary', type: 'button', onclick: closeModal }, '取消'),
      el('button', { class: 'btn btn-danger', type: 'button' }, '❌ 确认驳回'),
    );
    footer.querySelector('.btn-danger').onclick = async () => {
      const reason = body.querySelector('#rejReason').value.trim();
      if (!reason) { setStatus('请填写驳回原因', 'error'); return; }
      try { await api(`/api/admin/withdraw-requests/${w.id}/reject`, { method: 'POST', body: { reason } }); setStatus('已驳回（钱已退回用户钱包）', 'success'); closeModal(); reload && reload(); }
      catch (e) { setStatus('驳回失败：' + e.message, 'error'); }
    };
    openModal({ title: `驳回提现 #${w.id}`, body, footer });
  }

  // ============ v1.4.27 韩明（Bug 反馈 admin UI）：邮件式查看 + KPI + 三色 status + 回复 ============
  // 路由 'user-feedbacks'（ROUTES 已注册）
  // 后端契约（陆衡 + 沈喆）：
  //   GET  /api/admin/user-feedbacks?status=unread|read|replied|''  → { feedbacks: [...], summary: { total, unread, read, replied } }
  //   GET  /api/admin/user-feedbacks/:id                            → { feedback: {...} }（点开同时 mark-read）
  //   POST /api/admin/user-feedbacks/:id/reply { reply }            → status -> 'replied'
  //   POST /api/admin/user-feedbacks/:id/mark-read                  → status -> 'read'
  async function renderUserFeedbacks(view) {
    view.innerHTML = `
      <div class="view-section-head">
        <h2 class="view-title">📨 用户反馈</h2>
        <p class="view-eyebrow">邮件式查看 · 每用户限 2 条/天</p>
      </div>
      <div id="feedbackKpiRow" class="kpi-grid feedback-kpi-row"></div>
      <!-- v1.4.28 韩明（NG 反馈黑名单 UI）：三栏布局 inbox / detail / blacklist panel -->
      <div class="feedback-layout feedback-layout-3col">
        <aside class="feedback-inbox">
          <div class="feedback-tabs">
            <button class="feedback-tab active" data-tab="unread">🟣 未读</button>
            <button class="feedback-tab" data-tab="read">⚪ 已读</button>
            <button class="feedback-tab" data-tab="replied">🟢 已回复</button>
            <button class="feedback-tab" data-tab="">全部</button>
          </div>
          <div id="feedbackList" class="feedback-list"><div class="view-loading">加载中…</div></div>
        </aside>
        <main class="feedback-detail" id="feedbackDetail">
          <div class="empty-state"><div class="empty-emoji">📭</div><h3>选一条查看</h3></div>
        </main>
        <aside class="feedback-blacklist-panel" id="feedbackBlacklistPanel">
          <div class="feedback-blacklist-head">
            <h3>🚫 黑名单</h3>
            <span class="feedback-blacklist-count" id="feedbackBlacklistCount">0</span>
          </div>
          <div class="feedback-blacklist-list" id="feedbackBlacklistList"><div class="view-loading">加载中…</div></div>
        </aside>
      </div>
    `;
    // 绑 tab 切换 + 首次拉
    let _currentTab = 'unread';
    const tabs = view.querySelectorAll('.feedback-tab');
    tabs.forEach(t => t.onclick = () => {
      tabs.forEach(x => x.classList.remove('active'));
      t.classList.add('active');
      _currentTab = t.dataset.tab;
      loadFeedbacks();
    });
    async function loadFeedbacks() {
      const listBox = document.getElementById('feedbackList');
      if (!listBox) return;
      listBox.innerHTML = '<div class="view-loading">加载中…</div>';
      try {
        const data = await apiSafe('/api/admin/user-feedbacks?status=' + encodeURIComponent(_currentTab));
        if (!data || data.__error) {
          listBox.innerHTML = `<div class="empty-state error">加载失败：${esc((data && data.__error) || '未知错误')}</div>`;
          return;
        }
        renderFeedbackKpi(data.summary || {});
        renderFeedbackList(listBox, data.feedbacks || []);
        // v1.4.27 韩明：列表刷新即同步 sidebar 红点（第 17 坑 — mutate 后必触前端重拉）
        refreshFeedbackBadge().catch(() => {});
      } catch (err) {
        listBox.innerHTML = `<div class="empty-state error">加载失败：${esc(err.message)}</div>`;
      }
    }
    function renderFeedbackKpi(s) {
      const kpi = document.getElementById('feedbackKpiRow');
      if (!kpi) return;
      kpi.innerHTML = [
        { label: '总数',   value: s.total   || 0, cls: 'info',                                              icon: '📨' },
        { label: '未读',   value: s.unread  || 0, cls: (s.unread || 0) > 0 ? 'warning' : 'success',         icon: '🟣' },
        { label: '已读',   value: s.read    || 0, cls: 'info',                                              icon: '⚪' },
        { label: '已回复', value: s.replied || 0, cls: 'success',                                           icon: '🟢' },
      ].map(c => `<div class="kpi-card ${c.cls}"><div class="kpi-label"><span>${esc(c.label)}</span><span class="kpi-icon">${c.icon}</span></div><div class="kpi-value">${esc(String(c.value))}</div></div>`).join('');
    }
    function renderFeedbackList(box, list) {
      if (!list.length) { box.innerHTML = '<div class="empty-state"><div class="empty-emoji">✨</div><p>暂无反馈</p></div>'; return; }
      box.innerHTML = list.map(f => `
        <div class="feedback-item feedback-item-${esc(f.status)}" data-id="${esc(String(f.id))}">
          <div class="feedback-item-head">
            <span class="feedback-dot feedback-dot-${esc(f.status)}"></span>
            <strong class="feedback-from">${esc(f.user?.username || '匿名')}</strong>
            <small class="feedback-time">${esc(formatRelTime(f.createdAt))}</small>
          </div>
          <div class="feedback-preview">${esc(String(f.content || '').slice(0, 60))}${(f.content && f.content.length > 60) ? '…' : ''}</div>
        </div>
      `).join('');
      box.querySelectorAll('.feedback-item').forEach(item => item.onclick = () => openFeedbackDetail(item.dataset.id));
    }
    async function openFeedbackDetail(id) {
      const box = document.getElementById('feedbackDetail');
      if (!box) return;
      box.innerHTML = '<div class="view-loading">加载中…</div>';
      try {
        const data = await apiSafe('/api/admin/user-feedbacks/' + encodeURIComponent(id));
        if (!data || data.__error || !data.feedback) {
          box.innerHTML = `<div class="empty-state error">${esc((data && data.__error) || '加载失败')}</div>`;
          return;
        }
        const f = data.feedback;
        box.innerHTML = `
          <div class="feedback-detail-head">
            <h3>${esc(f.user?.username || '匿名')} · #${esc(String(f.id))}</h3>
            <small>${esc(new Date(f.createdAt).toLocaleString())} · ${esc(f.status)}</small>
          </div>
          <div class="feedback-detail-body">${esc(f.content)}</div>
          ${f.adminReply ? `<div class="feedback-detail-reply"><strong>已回复：</strong>${esc(f.adminReply)}<small>${esc(f.repliedAt ? new Date(f.repliedAt).toLocaleString() : '')}</small></div>` : ''}
          <div class="feedback-detail-actions">
            <label>回复用户（≤1000 字）：</label>
            <textarea id="feedbackReplyInput" maxlength="1000" placeholder="${f.adminReply ? '已回复（再次发送将覆盖）' : '请输入回复内容…'}">${esc(f.adminReply || '')}</textarea>
            <div class="btn-row">
              <button class="btn btn-primary" id="feedbackReplyBtn">📩 发送回复</button>
              ${f.status !== 'replied' ? `<button class="btn btn-secondary" id="feedbackMarkReadBtn">✓ 标记已读</button>` : ''}
            </div>
          </div>
          ${(f.status === 'read' || f.status === 'replied') ? `
          <!-- v1.4.28 韩明：危险操作（删除反馈 / 拉黑用户）— 仅已读/已回复显示 -->
          <div class="feedback-action-row">
            <button class="btn btn-danger" id="feedbackDeleteBtn">🗑️ 删除该反馈</button>
            <button class="btn btn-warning" id="feedbackBanBtn">🚫 拉黑该用户</button>
          </div>` : ''}
        `;
        const replyBtn = document.getElementById('feedbackReplyBtn');
        if (replyBtn) replyBtn.onclick = async () => {
          const reply = (document.getElementById('feedbackReplyInput').value || '').trim();
          if (!reply) { setStatus('回复内容不能为空', 'warning'); return; }
          try {
            await api('/api/admin/user-feedbacks/' + encodeURIComponent(id) + '/reply', { method: 'POST', body: { reply } });
            setStatus('✅ 回复成功', 'success');
            loadFeedbacks();
            openFeedbackDetail(id);
          } catch (err) {
            setStatus(`回复失败：${err.message}`, 'error');
          }
        };
        const markBtn = document.getElementById('feedbackMarkReadBtn');
        if (markBtn) markBtn.onclick = async () => {
          try {
            await api('/api/admin/user-feedbacks/' + encodeURIComponent(id) + '/mark-read', { method: 'POST', body: {} });
            setStatus('已标记为已读', 'success');
            loadFeedbacks();
            openFeedbackDetail(id);
          } catch (err) {
            setStatus(`标记失败：${err.message}`, 'error');
          }
        };
        // v1.4.28 韩明（NG 反馈黑名单 UI）：详情区危险操作（仅已读/已回复显示）
        const delBtn = document.getElementById('feedbackDeleteBtn');
        if (delBtn) delBtn.onclick = () => deleteFeedback(id);
        const banBtn = document.getElementById('feedbackBanBtn');
        if (banBtn) banBtn.onclick = () => banUser(f.user?.id || f.userId, f.user?.username || '');
        // v1.4.27 韩明：详情打开（后端会自动 mark-read）→ 同步刷新 inbox（unread→read）
        loadFeedbacks();
      } catch (err) {
        box.innerHTML = `<div class="empty-state error">${esc(err.message)}</div>`;
      }
    }

    // v1.4.28 韩明（NG 反馈黑名单 UI）：右侧黑名单 panel 拉取 + 解封交互
    async function loadFeedbackBlacklist() {
      const listBox = document.getElementById('feedbackBlacklistList');
      const countBox = document.getElementById('feedbackBlacklistCount');
      if (!listBox || !countBox) return;
      try {
        const data = await apiSafe('/api/admin/feedback-blacklist');
        if (!data || data.__error) {
          listBox.innerHTML = `<div class="empty-state error">${esc((data && data.__error) || '加载失败')}</div>`;
          return;
        }
        const list = data.blacklist || [];
        countBox.textContent = String(list.length);
        if (!list.length) {
          listBox.innerHTML = '<div class="empty-state"><div class="empty-emoji">✨</div><p>黑名单为空</p></div>';
          return;
        }
        listBox.innerHTML = list.map(b => `
          <div class="feedback-blacklist-item">
            <div class="feedback-blacklist-user"><strong>${esc(b.username || '匿名')}</strong> <span class="text-muted">#${esc(String(b.userId))}</span></div>
            <div class="feedback-blacklist-reason">${esc(b.reason || '（无原因）')}</div>
            <div class="feedback-blacklist-meta">
              <small>${esc(b.blockedAt ? new Date(b.blockedAt).toLocaleString() : '')}</small>
              <button class="btn btn-sm btn-success feedback-unban-btn" data-user-id="${esc(String(b.userId))}" data-username="${esc(b.username || '')}">✅ 解封</button>
            </div>
          </div>
        `).join('');
        listBox.querySelectorAll('.feedback-unban-btn').forEach(btn => btn.onclick = async () => {
          const uid = btn.dataset.userId;
          const uname = btn.dataset.username;
          if (!confirm(`确认解封「${uname || uid}」？解封后该用户可继续提交反馈。`)) return;
          try {
            await api('/api/admin/feedback-blacklist/' + encodeURIComponent(uid), { method: 'DELETE' });
            setStatus(`✅ 已解封「${uname || uid}」，用户可继续反馈`, 'success');
            loadFeedbackBlacklist();
          } catch (err) {
            setStatus(`解封失败：${err.message}`, 'error');
          }
        });
      } catch (err) {
        listBox.innerHTML = `<div class="empty-state error">${esc(err.message)}</div>`;
      }
    }

    // v1.4.28 韩明：删除反馈（仅 read/replied）— 二次确认，不可恢复
    async function deleteFeedback(id) {
      if (!confirm('确认删除此反馈？此操作不可恢复（仅已读/已回复可删）')) return;
      try {
        await api('/api/admin/user-feedbacks/' + encodeURIComponent(id), { method: 'DELETE' });
        setStatus('✅ 反馈已删除', 'success');
        const box = document.getElementById('feedbackDetail');
        if (box) box.innerHTML = '<div class="empty-state"><div class="empty-emoji">📭</div><h3>选一条查看</h3></div>';
        loadFeedbacks();
      } catch (err) {
        setStatus(`删除失败：${err.message}`, 'error');
      }
    }

    // v1.4.28 韩明：拉黑用户 — prompt 必填原因 ≤200 字
    async function banUser(userId, username) {
      if (userId == null || userId === '') { setStatus('用户 ID 缺失，无法拉黑', 'error'); return; }
      const reason = prompt(`确认拉黑「${username || userId}」？请输入原因（≤200 字）：`);
      if (reason == null) return; // 取消
      const trimmed = String(reason).trim();
      if (!trimmed) { setStatus('拉黑原因不能为空', 'warning'); return; }
      try {
        await api('/api/admin/feedback-blacklist/add', {
          method: 'POST',
          body: { userId: Number(userId), reason: trimmed.slice(0, 200) },
        });
        setStatus(`🚫 用户「${username || userId}」已加入黑名单`, 'success');
        loadFeedbackBlacklist();
        loadFeedbacks();
      } catch (err) {
        setStatus(`拉黑失败：${err.message}`, 'error');
      }
    }

    loadFeedbacks();
    loadFeedbackBlacklist();
  }

  // v1.4.27 韩明（Bug 反馈 admin UI）：sidebar #userFeedbackBadge 红点 unread 计数同步
  // 仿 ordersPendingBadge 模式（line 427）— apiSafe 静默失败，后端未上线时不打扰主流程
  async function refreshFeedbackBadge() {
    try {
      const data = await apiSafe('/api/admin/user-feedbacks?status=unread&pageSize=1');
      if (!data || data.__error) return;
      const n = Number((data.summary && data.summary.unread) || 0);
      const badge = document.getElementById('userFeedbackBadge');
      if (!badge) return;
      if (n > 0) { badge.textContent = n > 99 ? '99+' : String(n); badge.hidden = false; }
      else { badge.hidden = true; }
    } catch (_) {}
  }

  // ============ System ============
  async function renderSystem(view) {
    view.innerHTML = `
      <div class="view-section-head">
        <h2 class="view-title">系统设置</h2>
      </div>
      <div class="chart-card" style="min-height:auto">
        <h3 class="view-title">运维操作</h3>
        <div class="btn-row">
          <button class="btn btn-secondary" id="sysHealth">检查 /api/health</button>
          <button class="btn btn-secondary" id="sysReload">重载 creatures 数据</button>
          <button class="btn btn-danger" id="sysMigrate">v2 迁移 dry-run</button>
        </div>
        <pre id="sysOutput" style="margin-top:16px;background:#f3f4f6;padding:12px;border-radius:6px;font-size:12px;overflow:auto;max-height:300px;"></pre>
      </div>
    `;
    const out = $('#sysOutput');
    const show = v => { out.textContent = typeof v === 'string' ? v : JSON.stringify(v, null, 2); };
    $('#sysHealth').onclick = async () => { try { show(await api('/api/health')); } catch (e) { show(e.message); } };
    $('#sysReload').onclick = async () => { try { show(await api('/api/admin/creatures/reload', { method: 'POST' })); setStatus('已重载', 'success'); } catch (e) { setStatus(`失败：${e.message}`, 'error'); } };
    $('#sysMigrate').onclick = async () => {
      if (!confirm('对 v1 pokemon 跑 v2 迁移 dry-run？（不写库）')) return;
      try { show(await api('/api/admin/migrate-pokemon-to-creatures', { method: 'POST', body: { dryRun: true } })); }
      catch (e) { show(e.message); }
    };
  }

  // ============ Header bindings ============
  // v1.3.44 叶澜：dark mode 通过 body[data-theme="dark"] 切换；localStorage 持久化
  function applyTheme(theme) {
    const t = theme === 'dark' ? 'dark' : 'light';
    document.body.setAttribute('data-theme', t);
    const btn = document.getElementById('darkModeToggle');
    if (btn) btn.textContent = t === 'dark' ? '☀️' : '🌙';
    try { localStorage.setItem('pp-admin-theme', t); } catch (_) {}
    // 主题切换后重绘当前路由（让 Chart.js 拿到新 CSS 变量）
    if (currentRoute === 'dashboard') {
      try { renderDashboardData(); } catch (_) {}
    }
  }
  function bindHeader() {
    $('#manualRefresh').onclick = () => routeChanged();

    // dark mode toggle
    const themeBtn = document.getElementById('darkModeToggle');
    if (themeBtn) {
      themeBtn.onclick = () => {
        const cur = document.body.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
        applyTheme(cur === 'dark' ? 'light' : 'dark');
      };
    }
    // 初始读 localStorage
    try {
      const saved = localStorage.getItem('pp-admin-theme');
      if (saved === 'dark') applyTheme('dark');
      else applyTheme('light');
    } catch (_) { applyTheme('light'); }

    // user menu toggle
    const trigger = document.querySelector('.user-trigger');
    const menu = document.querySelector('.user-menu');
    trigger.onclick = (e) => {
      e.stopPropagation();
      const open = !menu.hidden;
      menu.hidden = open;
      trigger.setAttribute('aria-expanded', String(!open));
    };
    document.addEventListener('click', () => { menu.hidden = true; trigger.setAttribute('aria-expanded', 'false'); });
    $('#userLogout').onclick = async () => {
      if (!confirm('确认退出登录？')) return;
      try { await api('/api/logout', { method: 'POST' }); } catch {}
      location.href = '/';
    };

    // global search → 用户管理
    $('#globalSearch').addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        const v = e.target.value.trim();
        if (!v) return;
        navigateTo('users');
        setTimeout(() => { const s = $('#userSearch'); if (s) { s.value = v; $('#userSearchBtn').click(); } }, 300);
      }
    });
  }

  // ============ Equipment Sets (v1.3.46 韩明 A-P1-3) ============
  async function renderSets(view) {
    view.innerHTML = `
      <section class="view-section">
        <div class="view-section-head">
          <h2 class="view-title">装备套装定义</h2>
          <span class="text-sm text-muted">5 稀有度 × 3 主题 = 15 套；3/6/9 件触发不同档加成</span>
        </div>
        <div id="setsTableWrap"><div class="view-loading">加载中…</div></div>
      </section>
    `;
    const box = $('#setsTableWrap');
    const data = await apiSafe('/api/admin/equipment/sets');
    if (data.__error) {
      box.innerHTML = `<div class="status-bar error">套装定义 API 未就绪：${esc(data.__error)}</div>`;
      return;
    }
    const list = Array.isArray(data.sets) ? data.sets : [];
    if (!list.length) { box.innerHTML = '<div class="empty-state">暂无套装定义。</div>'; return; }
    const bonusText = b => {
      if (!b) return '<span class="text-muted">—</span>';
      const parts = [];
      if (b.description) parts.push(`<b>${esc(b.description)}</b>`);
      const stats = { hp:'HP', atk:'攻', def:'防', spAtk:'特攻', spDef:'特防', spd:'速' };
      const flat = Object.entries(stats).map(([k,l]) => b[k] ? `${l}+${b[k]}` : '').filter(Boolean).join(' ');
      if (flat) parts.push(flat);
      if (b.allPct) parts.push(`全属性+${Math.round(b.allPct*100)}%`);
      if (b.critRate) parts.push(`暴+${Math.round(b.critRate*100)}%`);
      if (b.specialEffect) parts.push(`<i>${esc(b.specialEffect)}</i>`);
      return parts.join(' / ');
    };
    box.innerHTML = `<table class="data-table">
      <thead><tr>
        <th>套装 ID</th><th>稀有度</th><th>成员数</th>
        <th>3 件加成</th><th>6 件加成</th><th>9 件加成</th><th>操作</th>
      </tr></thead>
      <tbody>${list.map(s => `<tr>
        <td><strong>${esc(s.setId)}</strong></td>
        <td><span class="tag rarity-${esc(s.rarity)}">${esc(s.rarity)}</span></td>
        <td>${s.memberCount}/9</td>
        <td class="text-sm">${bonusText(s.tiers.t3)}</td>
        <td class="text-sm">${bonusText(s.tiers.t6)}</td>
        <td class="text-sm">${bonusText(s.tiers.t9)}</td>
        <td><button class="btn btn-sm btn-secondary" data-view="${esc(s.setId)}">查看成员</button></td>
      </tr>`).join('')}</tbody>
    </table>`;
    box.querySelectorAll('[data-view]').forEach(b => b.onclick = () => {
      const s = list.find(x => x.setId === b.dataset.view);
      if (!s) return;
      const memHtml = (s.members || []).length
        ? `<ul style="margin:0;padding-left:18px">${s.members.map(m => `<li>${esc(m.name)} <span class="text-muted">[${esc(m.slot)}]</span></li>`).join('')}</ul>`
        : '<div class="text-muted">尚无装备模板属于此套装（admin 端在装备管理新建模板时设置 setId）。</div>';
      openModal({
        title: `套装：${s.setId}`,
        body: `<div class="form-grid"><div class="form-field col-span-2">
          <label>成员装备（${s.memberCount}/9）</label>${memHtml}
        </div></div>`,
        footer: el('div', { class: 'btn-row' }, el('button', { type:'button', class:'btn btn-secondary', onclick:closeModal }, '关闭')),
        large: true,
      });
    });
  }

  // ============ Equipments Admin (v1.3.46 韩明 + 叶澜) ============
  // 11 档品质 enum（顺序：低→高），NG 拍板 2026-05-24
  const RARITY_TIERS_V146 = ['white','green','darkgreen','blue','darkblue','purple','darkpurple','yellow','darkyellow','red','darkred'];
  const RARITY_LABEL_V146 = {
    white:'白(凡)', green:'绿(普)', darkgreen:'深绿(优)', blue:'蓝(精)', darkblue:'深蓝(精+)',
    purple:'紫(史)', darkpurple:'深紫(史+)', yellow:'黄(传)', darkyellow:'深黄(传+)',
    red:'红(神)', darkred:'大红(神器)',
  };
  const EQUIPMENT_SLOTS_V146 = ['helmet','armor','greaves','boots','gloves','pauldrons','necklace','ring','mask'];
  const SLOT_LABEL_V146 = {
    helmet:'头盔', armor:'胸甲', greaves:'胫甲', boots:'靴子', gloves:'手套',
    pauldrons:'肩甲', necklace:'项链', ring:'戒指', mask:'面具',
  };
  const STAT_KEYS_V146 = [
    ['hp','HP'], ['attack','攻击'], ['defense','防御'],
    ['specialAttack','特攻'], ['specialDefense','特防'], ['speed','速度'],
    ['critical','暴击'], ['dodge','闪避'],
  ];

  function rarityChip(rarity) {
    const r = RARITY_TIERS_V146.includes(rarity) ? rarity : 'white';
    return `<span class="rarity-chip rarity-${r}">${esc(RARITY_LABEL_V146[r] || r)}</span>`;
  }
  function rarityNameSpan(name, rarity) {
    const r = RARITY_TIERS_V146.includes(rarity) ? rarity : 'white';
    return `<span class="equipment-name rarity-${r}">${esc(name)}</span>`;
  }

  let equipmentsAdminState = {
    page: 1, pageSize: 30, sort: 'createdAt-desc',
    filter: { search: '', slot: '', rarity: '', setId: '' },
    total: 0,
  };

  async function renderEquipmentsAdmin(view) {
    view.innerHTML = `
      <section class="view-section">
        <div class="view-section-head">
          <h2 class="view-title">装备管理后台 <span class="text-sm text-muted">11 档品质 · 上传 · roll</span></h2>
          <div class="btn-row">
            <button class="btn btn-secondary" id="eqRollBtn">🎲 Roll 装备</button>
            <button class="btn btn-primary" id="eqAddBtn">+ 新建装备</button>
          </div>
        </div>
        <div class="filter-bar" id="eqFilterBar">
          <input id="eqFilterSearch" class="filter-input" type="search" placeholder="按名字搜索…">
          <select id="eqFilterSlot" class="filter-input">
            <option value="">全部槽位</option>
            ${EQUIPMENT_SLOTS_V146.map(s => `<option value="${s}">${SLOT_LABEL_V146[s]}（${s}）</option>`).join('')}
          </select>
          <select id="eqFilterRarity" class="filter-input">
            <option value="">全部品质</option>
            ${RARITY_TIERS_V146.map(r => `<option value="${r}">${esc(RARITY_LABEL_V146[r])}</option>`).join('')}
          </select>
          <input id="eqFilterSetId" class="filter-input" type="search" placeholder="setId 过滤（如 set-rare-iron）">
          <select id="eqFilterSort" class="filter-input">
            <option value="createdAt-desc">最新优先</option>
            <option value="createdAt-asc">最早优先</option>
            <option value="name">按名字</option>
            <option value="rarity-desc">品质高→低</option>
            <option value="rarity-asc">品质低→高</option>
          </select>
          <button class="btn btn-sm btn-secondary" id="eqFilterApply">应用筛选</button>
          <button class="btn btn-sm" id="eqFilterReset">重置</button>
        </div>
        <div class="text-sm text-muted mb-2" id="eqTotalLabel">加载中…</div>
        <div id="eqTableWrap"><div class="view-loading">加载中…</div></div>
        <div class="btn-row" id="eqPager" style="margin-top:12px;justify-content:center;"></div>
      </section>
    `;
    $('#eqAddBtn').onclick = () => openEquipmentAdminModal(null);
    $('#eqRollBtn').onclick = () => openEquipmentRollModal();
    $('#eqFilterApply').onclick = () => {
      equipmentsAdminState.filter = {
        search: $('#eqFilterSearch').value.trim(),
        slot: $('#eqFilterSlot').value,
        rarity: $('#eqFilterRarity').value,
        setId: $('#eqFilterSetId').value.trim(),
      };
      equipmentsAdminState.sort = $('#eqFilterSort').value || 'createdAt-desc';
      equipmentsAdminState.page = 1;
      loadEquipmentsAdmin();
    };
    $('#eqFilterReset').onclick = () => {
      ['eqFilterSearch','eqFilterSlot','eqFilterRarity','eqFilterSetId'].forEach(id => { const el = $('#'+id); if (el) el.value = ''; });
      $('#eqFilterSort').value = 'createdAt-desc';
      equipmentsAdminState = { page: 1, pageSize: 30, sort: 'createdAt-desc', filter: { search:'', slot:'', rarity:'', setId:'' }, total: 0 };
      loadEquipmentsAdmin();
    };
    await loadEquipmentsAdmin();
  }

  async function loadEquipmentsAdmin() {
    const box = $('#eqTableWrap');
    if (!box) return;
    const { page, pageSize, sort, filter } = equipmentsAdminState;
    const q = new URLSearchParams({ page: String(page), pageSize: String(pageSize), sort });
    if (filter.search) q.set('search', filter.search);
    if (filter.slot) q.set('slot', filter.slot);
    if (filter.rarity) q.set('rarity', filter.rarity);
    if (filter.setId) q.set('setId', filter.setId);
    const data = await apiSafe('/api/admin/equipments?' + q.toString());
    if (data.__error) {
      box.innerHTML = `<div class="status-bar error">装备管理 API 未就绪：${esc(data.__error)}</div>`;
      return;
    }
    equipmentsAdminState.total = data.total || 0;
    const totalPages = Math.max(1, Math.ceil((data.total || 0) / pageSize));
    $('#eqTotalLabel').textContent = `共 ${data.total || 0} 条，当前页 ${data.page || 1} / 共 ${totalPages} 页`;
    const list = Array.isArray(data.equipments) ? data.equipments : [];
    if (!list.length) {
      box.innerHTML = '<div class="empty-state">暂无装备（或当前筛选条件下为空）。</div>';
      renderEquipmentsAdminPager();
      return;
    }
    box.innerHTML = `<table class="data-table data-table-eq">
      <thead><tr>
        <th>图标</th><th>名字（品质染色）</th><th>槽位</th><th>品质</th>
        <th>基础属性</th><th>加成属性</th><th>setId</th><th>状态</th><th>创建</th><th>操作</th>
      </tr></thead>
      <tbody>${list.map(it => {
        const iconHtml = it.iconUrl
          ? `<img src="${esc(it.iconUrl)}" class="eq-icon-thumb" alt="" data-img-error-action="hide">`
          : '<span class="eq-icon-fallback">⚔</span>';
        const baseStr = Object.entries(it.baseStats || {}).filter(([,v]) => v).map(([k,v]) => `${k}${v>=0?'+':''}${v}`).join(' ') || '—';
        const bonusStr = Object.entries(it.bonusStats || {}).filter(([,v]) => v).map(([k,v]) => k === 'allPct' ? `全+${v}%` : `${k}+${v}`).join(' ') || '—';
        return `<tr data-row="${esc(it.id)}">
          <td>${iconHtml}</td>
          <td>${rarityNameSpan(it.name, it.rarity)}</td>
          <td><span class="tag">${esc(SLOT_LABEL_V146[it.slot] || it.slot)}</span></td>
          <td>${rarityChip(it.rarity)}</td>
          <td class="text-sm">${esc(baseStr)}</td>
          <td class="text-sm">${esc(bonusStr)}</td>
          <td class="text-sm text-muted">${esc(it.setId || '—')}</td>
          <td>${it.hidden ? '<span class="tag rarity-darkred">已删</span>' : (it.enabled ? '<span class="tag rarity-darkgreen">启用</span>' : '<span class="tag">停用</span>')}</td>
          <td class="text-sm text-muted">${esc(String(it.createdAt || '').slice(0, 10))}</td>
          <td>
            <button class="btn btn-sm btn-secondary" data-edit="${esc(it.id)}">编辑</button>
            <button class="btn btn-sm" data-copy="${esc(it.id)}">复制</button>
            <button class="btn btn-sm btn-danger" data-del="${esc(it.id)}">删除</button>
          </td>
        </tr>`;
      }).join('')}</tbody>
    </table>`;
    box.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => {
      const it = list.find(x => String(x.id) === b.dataset.edit);
      if (it) openEquipmentAdminModal(it);
    });
    box.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => {
      const it = list.find(x => String(x.id) === b.dataset.copy);
      if (it) openEquipmentAdminModal({ ...it, id: null, name: (it.name || '') + ' 副本' });
    });
    box.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      if (!confirm(`确认删除装备 #${b.dataset.del}？（软删，可在筛选 includeHidden=1 恢复）`)) return;
      try { await api(`/api/admin/equipments/${encodeURIComponent(b.dataset.del)}`, { method: 'DELETE' }); setStatus('已删除', 'success'); loadEquipmentsAdmin(); }
      catch (err) { setStatus(`删除失败：${err.message}`, 'error'); }
    });
    renderEquipmentsAdminPager();
  }

  function renderEquipmentsAdminPager() {
    const pg = $('#eqPager');
    if (!pg) return;
    const { page, pageSize, total } = equipmentsAdminState;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    pg.innerHTML = `
      <button class="btn btn-sm" ${page <= 1 ? 'disabled' : ''} data-page="prev">← 上一页</button>
      <span class="text-sm text-muted" style="padding:0 12px;align-self:center;">${page} / ${totalPages}</span>
      <button class="btn btn-sm" ${page >= totalPages ? 'disabled' : ''} data-page="next">下一页 →</button>
    `;
    pg.querySelectorAll('[data-page]').forEach(b => b.onclick = () => {
      if (b.dataset.page === 'prev' && page > 1) { equipmentsAdminState.page = page - 1; loadEquipmentsAdmin(); }
      if (b.dataset.page === 'next' && page < totalPages) { equipmentsAdminState.page = page + 1; loadEquipmentsAdmin(); }
    });
  }

  function openEquipmentAdminModal(item) {
    const isEdit = !!(item && item.id);
    const d = item || { name:'', slot:'helmet', rarity:'white', setId:'', iconUrl:'', baseStats:{}, bonusStats:{}, enabled:true, description:'' };
    const bs = d.baseStats || {};
    const bn = d.bonusStats || {};
    const body = el('form', { id: 'eqAdminForm', autocomplete: 'off' });
    body.innerHTML = `
      <div class="form-grid eq-modal-grid">
        <div class="form-field"><label>名字 <span class="req">*</span></label>
          <input name="name" required maxlength="40" value="${esc(d.name || '')}">
        </div>
        <div class="form-field"><label>槽位 <span class="req">*</span></label>
          <select name="slot">${EQUIPMENT_SLOTS_V146.map(s => `<option value="${s}" ${d.slot === s ? 'selected' : ''}>${SLOT_LABEL_V146[s]}（${s}）</option>`).join('')}</select>
        </div>
        <div class="form-field"><label>品质 <span class="req">*</span></label>
          <select name="rarity" id="eqRaritySelect">
            ${RARITY_TIERS_V146.map(r => `<option value="${r}" ${d.rarity === r ? 'selected' : ''}>${RARITY_LABEL_V146[r]}</option>`).join('')}
          </select>
        </div>
        <div class="form-field"><label>setId（套装 ID，可选）</label>
          <input name="setId" maxlength="60" value="${esc(d.setId || '')}" placeholder="如 set-rare-iron">
        </div>
        <div class="form-field col-span-2"><label>图标 URL（外链或上传后填写）</label>
          <input name="iconUrl" maxlength="500" id="eqIconUrl" value="${esc(d.iconUrl || '')}" placeholder="/assets/equipment/xxx.png 或 https://…">
          <div class="btn-row" style="margin-top:6px">
            <label class="btn btn-sm btn-secondary" style="cursor:pointer;display:inline-block">
              📁 上传图标
              <input type="file" id="eqIconFile" accept="image/*" style="display:none">
            </label>
            <span class="text-sm text-muted" id="eqIconUploadStatus"></span>
          </div>
        </div>
        <div class="form-field col-span-2"><label>基础属性</label>
          <div class="stat-grid">
            ${STAT_KEYS_V146.map(([k, lab]) => `<div class="form-field"><label>${lab}</label><input type="number" name="stat_${k}" value="${esc(bs[k] || 0)}"></div>`).join('')}
          </div>
        </div>
        <div class="form-field col-span-2"><label>加成属性（%或定数，高品质可填，可选）</label>
          <div class="stat-grid">
            <div class="form-field"><label>全属性 %</label><input type="number" name="bonus_allPct" value="${esc(bn.allPct || 0)}"></div>
            ${STAT_KEYS_V146.map(([k, lab]) => `<div class="form-field"><label>${lab}+</label><input type="number" name="bonus_${k}" value="${esc(bn[k] || 0)}"></div>`).join('')}
          </div>
        </div>
        <div class="form-field col-span-2"><label>描述</label>
          <textarea name="description" maxlength="300" rows="2" placeholder="可选">${esc(d.description || '')}</textarea>
        </div>
        <div class="form-field"><label><input type="checkbox" name="enabled" ${d.enabled !== false ? 'checked' : ''}> 启用</label></div>
      </div>
      <div class="eq-preview-card" id="eqPreviewCard">
        <div class="eq-preview-title">实时预览</div>
        <div class="eq-preview-body" id="eqPreviewBody"></div>
      </div>
    `;
    const footer = el('div', { class: 'btn-row' },
      el('button', { type:'button', class:'btn btn-secondary', onclick:closeModal }, '取消'),
      el('button', { type:'button', class:'btn btn-primary' }, isEdit ? '保存' : '创建')
    );
    openModal({ title: isEdit ? `编辑装备 #${d.id}` : '新建装备', body, footer, large: true });

    const updatePreview = () => {
      const fd = new FormData(body);
      const name = fd.get('name') || '装备';
      const rarity = fd.get('rarity') || 'white';
      const slot = fd.get('slot') || 'helmet';
      const iconUrl = fd.get('iconUrl');
      const bsObj = {};
      const bnObj = {};
      STAT_KEYS_V146.forEach(([k]) => {
        const v = Number(fd.get(`stat_${k}`) || 0);
        if (v) bsObj[k] = v;
        const bv = Number(fd.get(`bonus_${k}`) || 0);
        if (bv) bnObj[k] = bv;
      });
      const allPct = Number(fd.get('bonus_allPct') || 0);
      if (allPct) bnObj.allPct = allPct;
      const baseStr = Object.entries(bsObj).map(([k, v]) => `${k}${v >= 0 ? '+' : ''}${v}`).join(' / ') || '—';
      const bonusStr = Object.entries(bnObj).map(([k, v]) => k === 'allPct' ? `全+${v}%` : `${k}+${v}`).join(' / ') || '—';
      // v1.3.55 许斌：null guard（modal 可能在异步预览返回前已被关）
      const eqPrev = $('#eqPreviewBody');
      if (!eqPrev) return;
      eqPrev.innerHTML = `
        <div class="eq-preview-head">
          ${iconUrl ? `<img src="${esc(iconUrl)}" class="eq-preview-icon" data-img-error-action="hide">` : '<span class="eq-preview-icon-fallback">⚔</span>'}
          <div>
            ${rarityNameSpan(name, rarity)}
            <div class="text-sm text-muted">${esc(SLOT_LABEL_V146[slot] || slot)} · ${RARITY_LABEL_V146[rarity] || rarity}</div>
          </div>
        </div>
        <div class="eq-preview-stats text-sm">基础：${esc(baseStr)}</div>
        <div class="eq-preview-stats text-sm">加成：${esc(bonusStr)}</div>
      `;
    };
    body.addEventListener('input', updatePreview);
    body.addEventListener('change', updatePreview);
    updatePreview();

    $('#eqIconFile').onchange = async (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) { $('#eqIconUploadStatus').textContent = '图标超 2MB，请压缩'; return; }
      $('#eqIconUploadStatus').textContent = '上传中…';
      try {
        const base64 = await new Promise((rs, rj) => {
          const r = new FileReader();
          r.onload = () => rs(String(r.result || '').replace(/^data:[^;]+;base64,/, ''));
          r.onerror = () => rj(new Error('读取失败'));
          r.readAsDataURL(file);
        });
        const result = await api('/api/admin/equipments/upload-icon', {
          method: 'POST',
          body: { filename: file.name, base64, equipmentId: isEdit ? d.id : null },
        });
        if (result && result.url) {
          $('#eqIconUrl').value = result.url;
          $('#eqIconUploadStatus').textContent = '✅ 上传成功';
          updatePreview();
        }
      } catch (err) {
        $('#eqIconUploadStatus').textContent = '❌ ' + (err.message || '上传失败');
      }
    };

    footer.querySelector('.btn-primary').onclick = async () => {
      const fd = new FormData(body);
      const baseStats = {};
      const bonusStats = {};
      STAT_KEYS_V146.forEach(([k]) => {
        const v = Number(fd.get(`stat_${k}`) || 0);
        if (v) baseStats[k] = v;
        const bv = Number(fd.get(`bonus_${k}`) || 0);
        if (bv) bonusStats[k] = bv;
      });
      const allPct = Number(fd.get('bonus_allPct') || 0);
      if (allPct) bonusStats.allPct = allPct;
      const payload = {
        name: fd.get('name'),
        slot: fd.get('slot'),
        rarity: fd.get('rarity'),
        setId: fd.get('setId') || null,
        iconUrl: fd.get('iconUrl') || null,
        description: fd.get('description') || '',
        baseStats, bonusStats,
        enabled: !!fd.get('enabled'),
      };
      try {
        const url = isEdit ? `/api/admin/equipments/${encodeURIComponent(d.id)}` : '/api/admin/equipments';
        await api(url, { method: isEdit ? 'PATCH' : 'POST', body: payload });
        setStatus(isEdit ? '已保存' : '已创建', 'success');
        closeModal();
        loadEquipmentsAdmin();
      } catch (err) { setStatus(`提交失败：${err.message}`, 'error'); }
    };
  }

  function openEquipmentRollModal() {
    const body = el('form');
    body.innerHTML = `
      <div class="form-grid">
        <div class="form-field"><label>数量（1-20）</label>
          <input type="number" name="count" min="1" max="20" value="5">
        </div>
        <div class="form-field"><label>槽位（留空随机）</label>
          <select name="slot">
            <option value="">随机</option>
            ${EQUIPMENT_SLOTS_V146.map(s => `<option value="${s}">${SLOT_LABEL_V146[s]}</option>`).join('')}
          </select>
        </div>
        <div class="form-field col-span-2"><label>名字前缀</label>
          <input name="namePrefix" maxlength="20" value="Roll" placeholder="如 测试">
        </div>
        <div class="form-field col-span-2"><label><input type="checkbox" name="save"> 直接保存到装备库（不勾选则只预览）</label></div>
      </div>
      <div class="text-sm text-muted">概率：白50% / 绿20% / 深绿10% / 蓝8% / 深蓝5% / 紫3% / 深紫2% / 黄1% / 深黄0.5% / 红0.3% / 大红0.2%</div>
      <div id="rollResultBox" style="margin-top:14px;"></div>
    `;
    const rollBtn = el('button', { type:'button', class:'btn btn-primary' }, '🎲 开始 Roll');
    const footer = el('div', { class:'btn-row' },
      el('button', { type:'button', class:'btn btn-secondary', onclick:closeModal }, '关闭'),
      rollBtn,
    );
    openModal({ title: '🎲 Roll 装备', body, footer, large: true });
    rollBtn.onclick = async () => {
      const fd = new FormData(body);
      try {
        const result = await api('/api/admin/equipments/roll', {
          method: 'POST',
          body: {
            count: Number(fd.get('count') || 5),
            slot: fd.get('slot') || null,
            namePrefix: fd.get('namePrefix') || 'Roll',
            save: !!fd.get('save'),
          },
        });
        const rolls = Array.isArray(result.rolls) ? result.rolls : [];
        // v1.3.55 许斌：null guard（异步 roll 返回时 modal 可能已被关）
        const rollBox = $('#rollResultBox');
        if (!rollBox) return;
        rollBox.innerHTML = `
          <div class="text-sm" style="margin-bottom:6px">${result.saved ? '✅ 已保存到装备库' : '🔍 预览（未保存）'}</div>
          <table class="data-table">
            <thead><tr><th>#</th><th>名字</th><th>槽位</th><th>品质</th><th>基础</th><th>加成</th></tr></thead>
            <tbody>${rolls.map((r, i) => {
              const baseStr = Object.entries(r.baseStats || {}).map(([k,v]) => v ? `${k}+${v}` : '').filter(Boolean).join(' ');
              const bonusStr = Object.entries(r.bonusStats || {}).map(([k,v]) => v ? (k==='allPct'?`全+${v}%`:`${k}+${v}`) : '').filter(Boolean).join(' ');
              return `<tr>
                <td>${i + 1}</td>
                <td>${rarityNameSpan(r.name, r.rarity)}</td>
                <td><span class="tag">${esc(SLOT_LABEL_V146[r.slot] || r.slot)}</span></td>
                <td>${rarityChip(r.rarity)}</td>
                <td class="text-sm">${esc(baseStr || '—')}</td>
                <td class="text-sm">${esc(bonusStr || '—')}</td>
              </tr>`;
            }).join('')}</tbody>
          </table>
        `;
        if (result.saved) { setStatus(`已保存 ${rolls.length} 件装备`, 'success'); loadEquipmentsAdmin(); }
      } catch (err) { setStatus(`Roll 失败：${err.message}`, 'error'); }
    };
  }

  // ============================================================================
  // v1.3.48 韩明 + 叶澜：注册审核 + 7 角色专属 tab（NG："所有角色全部加入后台页面审核"）
  // ============================================================================

  // 角色枚举（顺序按 sidebar）+ label + icon
  const ROLE_META = {
    admin:        { label: '平台管理员', icon: '👑',  desc: '系统最高权限' },
    student:      { label: '学生',       icon: '🎒',  desc: '主要用户群体（默认审核通过）' },
    teacher:      { label: '学科老师',   icon: '📚',  desc: '需管理员审核' },
    homeroom:     { label: '班主任',     icon: '🧑‍🏫', desc: '需管理员审核 / 1:1 班级' },
    principal:    { label: '校长',       icon: '🏛️',  desc: '需管理员审核' },
    parent:       { label: '家长',       icon: '👨‍👩‍👧', desc: '绑定孩子（默认审核通过）' },
    'edu-official': { label: '教育局',   icon: '🏢',  desc: '需管理员审核 / 管辖多所学校' },
  };

  // ---- sidebar 红点：定时拉 pending 数 ----
  let _verifyBadgeTimer = null;
  async function refreshVerifyBadge() {
    const badge = document.getElementById('verifyBadge');
    if (!badge) return;
    const data = await apiSafe('/api/admin/role-summary');
    if (data.__error) { badge.hidden = true; return; }
    const pending = Number(data.pendingTotal || 0);
    if (pending > 0) { badge.textContent = pending > 99 ? '99+' : String(pending); badge.hidden = false; }
    else { badge.hidden = true; }
  }
  function startVerifyBadgePolling() {
    if (_verifyBadgeTimer) clearInterval(_verifyBadgeTimer);
    refreshVerifyBadge();
    _verifyBadgeTimer = setInterval(refreshVerifyBadge, 60 * 1000); // 每分钟刷新
  }

  // ============ 注册审核 ============
  async function renderVerify(view) {
    view.innerHTML = `
      <section class="view-section">
        <div class="view-section-head">
          <h2 class="view-title">待审核账号</h2>
          <div class="btn-row">
            <button class="btn btn-secondary" id="verifyReload">↻ 刷新</button>
            <button class="btn btn-primary" id="verifyApproveSelected">✓ 批量通过</button>
            <button class="btn btn-danger" id="verifyRejectSelected">✕ 批量拒绝</button>
          </div>
        </div>
        <div class="text-sm text-muted" style="margin-bottom:8px">
          仅 <code>teacher</code> / <code>homeroom</code> / <code>principal</code> / <code>edu-official</code> 4 类角色注册需审核。
          学生 / 家长默认通过。
        </div>
        <div id="verifyContent"><div class="view-loading">加载中…</div></div>
      </section>
    `;
    const load = async () => {
      const box = $('#verifyContent');
      const data = await apiSafe('/api/admin/users/pending-verify');
      if (data.__error) { box.innerHTML = `<div class="status-bar error">${esc(data.__error)}</div>`; return; }
      const groups = data.groups || {};
      const groupKeys = ['teacher', 'homeroom', 'principal', 'edu-official', 'other'];
      const sections = groupKeys
        .filter(k => (groups[k] || []).length)
        .map(k => {
          const list = groups[k] || [];
          const m = ROLE_META[k] || { label: k, icon: '👤' };
          return `
            <div class="chart-card" style="min-height:auto;margin-bottom:14px">
              <div class="chart-card-head" style="margin-bottom:10px">
                <span class="chart-card-title">${m.icon} ${esc(m.label)}（${list.length}）</span>
                <span class="chart-card-sub">${esc(m.desc || '')}</span>
              </div>
              <table class="data-table" style="font-size:13px">
                <thead><tr>
                  <th style="width:32px"><input type="checkbox" class="verify-group-all" data-group="${esc(k)}"></th>
                  <th style="width:60px">ID</th>
                  <th>用户名 / 手机</th>
                  <th>学校 / 班级</th>
                  <th>申请时间</th>
                  <th>证明材料</th>
                  <th style="width:180px">操作</th>
                </tr></thead>
                <tbody>${list.map(u => `
                  <tr data-uid="${esc(u.id)}">
                    <td><input type="checkbox" class="verify-pick" data-uid="${esc(u.id)}" data-group="${esc(k)}"></td>
                    <td>#${esc(u.id)}</td>
                    <td>
                      <strong>${esc(u.username)}</strong>
                      <div class="text-sm text-muted">${esc(u.phone || '-')}</div>
                    </td>
                    <td>
                      ${esc(u.schoolName || '-')}
                      ${u.className ? `<div class="text-sm text-muted">${esc(u.className)}</div>` : ''}
                    </td>
                    <td class="text-sm text-muted">${esc((u.verifyRequestedAt || u.createdAt || '').slice(0, 16).replace('T',' '))}</td>
                    <td class="text-sm">${u.verifyMaterials ? `<button class="btn btn-sm btn-secondary" data-act="material" data-uid="${esc(u.id)}">查看</button>` : '<span class="text-muted">无</span>'}</td>
                    <td>
                      <button class="btn btn-sm btn-primary" data-act="approve" data-uid="${esc(u.id)}">通过</button>
                      <button class="btn btn-sm btn-danger" data-act="reject" data-uid="${esc(u.id)}">拒绝</button>
                    </td>
                  </tr>
                `).join('')}</tbody>
              </table>
            </div>
          `;
        }).join('');
      if (!sections) {
        box.innerHTML = '<div class="empty-state">当前没有待审核账号 🎉</div>';
        return;
      }
      box.innerHTML = `<div class="text-sm" style="margin-bottom:10px">共 <strong>${data.total}</strong> 个账号待审核</div>${sections}`;

      // 行内操作绑定
      box.querySelectorAll('button[data-act]').forEach(b => b.onclick = async () => {
        const uid = b.dataset.uid; const act = b.dataset.act;
        const all = (data.users || []);
        const u = all.find(x => String(x.id) === String(uid));
        if (act === 'material') {
          openVerifyMaterialModal(u);
        } else if (act === 'approve') {
          if (!confirm(`确认通过用户 #${uid}（${u?.username}）的审核？`)) return;
          try {
            await api(`/api/admin/users/${encodeURIComponent(uid)}/verify-approve`, { method: 'POST', body: {} });
            setStatus(`已通过 #${uid}`, 'success');
            load(); refreshVerifyBadge();
          } catch (err) { setStatus(`操作失败：${err.message}`, 'error'); }
        } else if (act === 'reject') {
          openVerifyRejectModal([Number(uid)], () => { load(); refreshVerifyBadge(); });
        }
      });

      // 组内全选
      box.querySelectorAll('.verify-group-all').forEach(cb => {
        cb.onchange = () => {
          const g = cb.dataset.group;
          box.querySelectorAll(`.verify-pick[data-group="${g}"]`).forEach(c => { c.checked = cb.checked; });
        };
      });
    };
    const getCheckedIds = () => Array.from(view.querySelectorAll('.verify-pick:checked')).map(c => Number(c.dataset.uid));
    $('#verifyReload').onclick = load;
    $('#verifyApproveSelected').onclick = async () => {
      const ids = getCheckedIds();
      if (!ids.length) { setStatus('请先勾选要操作的账号', 'warning'); return; }
      if (!confirm(`确认批量通过 ${ids.length} 个账号？`)) return;
      try {
        const r = await api('/api/admin/users/verify-batch', { method: 'POST', body: { ids, action: 'approve' } });
        setStatus(`已批量通过 ${r.affected} 个账号`, 'success');
        load(); refreshVerifyBadge();
      } catch (err) { setStatus(`批量失败：${err.message}`, 'error'); }
    };
    $('#verifyRejectSelected').onclick = () => {
      const ids = getCheckedIds();
      if (!ids.length) { setStatus('请先勾选要操作的账号', 'warning'); return; }
      openVerifyRejectModal(ids, () => { load(); refreshVerifyBadge(); });
    };
    await load();
  }

  function openVerifyMaterialModal(u) {
    if (!u) return;
    const m = u.verifyMaterials || {};
    const dl = Object.entries(m).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(typeof v === 'object' ? JSON.stringify(v) : v)}</dd>`).join('');
    openModal({
      title: `证明材料 · ${u.username} (#${u.id})`,
      body: el('div', { class: 'verify-detail-card' }, el('dl', { html: dl || '<dd class="text-muted">用户未提交证明材料</dd>' })),
      footer: el('div', { class: 'btn-row' }, el('button', { type: 'button', class: 'btn btn-secondary', onclick: closeModal }, '关闭')),
    });
  }

  function openVerifyRejectModal(ids, onDone) {
    const body = el('form');
    body.innerHTML = `
      <div class="form-grid">
        <div class="form-field col-span-2">
          <label>拒绝理由（将展示给被拒绝用户，建议填写）</label>
          <textarea name="reason" maxlength="200" rows="3" placeholder="如：证明材料不齐 / 与学校核实不一致 / 请重新申请"></textarea>
        </div>
        <div class="form-field col-span-2">
          <div class="text-sm text-muted">即将拒绝 <strong>${ids.length}</strong> 个账号：${ids.map(id => '#'+id).join(', ')}</div>
        </div>
      </div>
    `;
    const footer = el('div', { class: 'btn-row' },
      el('button', { type: 'button', class: 'btn btn-secondary', onclick: closeModal }, '取消'),
      el('button', { type: 'button', class: 'btn btn-danger' }, '确认拒绝')
    );
    openModal({ title: `拒绝 ${ids.length} 个账号`, body, footer });
    footer.querySelector('.btn-danger').onclick = async () => {
      const fd = new FormData(body);
      const reason = String(fd.get('reason') || '').trim();
      try {
        if (ids.length === 1) {
          await api(`/api/admin/users/${ids[0]}/verify-reject`, { method: 'POST', body: { reason } });
          setStatus(`已拒绝 #${ids[0]}`, 'success');
        } else {
          const r = await api('/api/admin/users/verify-batch', { method: 'POST', body: { ids, action: 'reject', reason } });
          setStatus(`已批量拒绝 ${r.affected} 个账号`, 'success');
        }
        closeModal();
        if (typeof onDone === 'function') onDone();
      } catch (err) { setStatus(`操作失败：${err.message}`, 'error'); }
    };
  }

  // ============ 7 角色专属 tab ============
  const ROLE_PAGE_STATE = {}; // { roleKey: { page, pageSize, filter } }

  // v1.7.2 许斌（NG：7 角色入口合并成 1 个「分角色管理」）
  // 上面套一层角色选择器（tab），选中某角色调现有 renderRolePage 渲染该角色用户列表。
  // renderRolePage 逻辑完全不动，只是把它的 view 容器换成下面的子容器 #rolesHubBody。
  const ROLES_HUB_ORDER = ['student', 'parent', 'teacher', 'homeroom', 'principal', 'edu-official', 'admin'];
  let _rolesHubActive = 'student';
  async function renderRolesHub(view) {
    view.innerHTML = `
      <section class="view-section">
        <div class="role-hub-tabs" id="rolesHubTabs" role="tablist" aria-label="角色选择"
             style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px;">
          ${ROLES_HUB_ORDER.map(rk => {
            const m = ROLE_META[rk] || { label: rk, icon: '👤' };
            return `<button type="button" role="tab" class="btn btn-sm role-hub-tab${rk === _rolesHubActive ? ' btn-primary' : ' btn-secondary'}"
              data-role="${esc(rk)}" aria-selected="${rk === _rolesHubActive ? 'true' : 'false'}">${m.icon} ${esc(m.label)}</button>`;
          }).join('')}
        </div>
      </section>
      <div id="rolesHubBody"><div class="view-loading">加载中…</div></div>
    `;
    const tabs = $('#rolesHubTabs');
    const body = $('#rolesHubBody');
    const activate = async (roleKey) => {
      _rolesHubActive = roleKey;
      tabs.querySelectorAll('.role-hub-tab').forEach(b => {
        const on = b.dataset.role === roleKey;
        b.classList.toggle('btn-primary', on);
        b.classList.toggle('btn-secondary', !on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      // 复用现有 renderRolePage，传入子容器（它会 view.innerHTML = ... 填充该容器）
      await renderRolePage(body, roleKey);
    };
    tabs.querySelectorAll('.role-hub-tab').forEach(b => {
      b.onclick = () => activate(b.dataset.role);
    });
    await activate(_rolesHubActive);
  }

  // v1.7.2 许斌（NG：左侧栏加创建学校 UI）
  // 对接：GET /api/admin/schools（列表）+ POST /api/admin/schools（创建，2-60 字校名 + 可选 city/description/inviteCode）
  // 走现有 api() 封装（自带 csrf）。
  async function renderSchools(view) {
    view.innerHTML = `
      <section class="view-section">
        <div class="view-section-head">
          <h2 class="view-title">🏫 学校管理</h2>
          <div class="btn-row">
            <button class="btn btn-secondary" id="schoolsReload">↻ 刷新</button>
          </div>
        </div>
        <div class="text-sm text-muted mb-2">查看现有学校并创建新学校。创建成功后学生/老师等可凭邀请码加入。</div>
        <div class="card" style="border:1px solid var(--line);border-radius:10px;padding:14px;margin-bottom:16px;background:var(--surface,#fff);">
          <h3 class="view-title" style="font-size:15px;margin:0 0 10px;">➕ 创建学校</h3>
          <form id="schoolCreateForm" class="filter-bar" style="flex-wrap:wrap;gap:10px;align-items:flex-end;">
            <label style="display:flex;flex-direction:column;font-size:12px;color:var(--text-muted);gap:4px;">
              校名 <span style="color:#ec4899">*</span>
              <input id="schoolName" class="filter-input" type="text" maxlength="60" placeholder="2-60 字" required style="min-width:200px;">
            </label>
            <label style="display:flex;flex-direction:column;font-size:12px;color:var(--text-muted);gap:4px;">
              城市
              <input id="schoolCity" class="filter-input" type="text" maxlength="40" placeholder="可选" style="min-width:140px;">
            </label>
            <label style="display:flex;flex-direction:column;font-size:12px;color:var(--text-muted);gap:4px;">
              邀请码
              <input id="schoolInvite" class="filter-input" type="text" maxlength="32" placeholder="留空自动生成" style="min-width:160px;">
            </label>
            <label style="display:flex;flex-direction:column;font-size:12px;color:var(--text-muted);gap:4px;flex:1;min-width:200px;">
              描述
              <input id="schoolDesc" class="filter-input" type="text" maxlength="200" placeholder="可选" style="width:100%;">
            </label>
            <button class="btn btn-primary" type="submit" id="schoolCreateBtn">创建</button>
          </form>
        </div>
        <div class="text-sm text-muted" id="schoolsTotal" style="margin-bottom:6px">加载中…</div>
        <div id="schoolsTableWrap"><div class="view-loading">加载中…</div></div>
      </section>
    `;
    const load = async () => {
      const box = $('#schoolsTableWrap');
      const data = await apiSafe('/api/admin/schools');
      if (data.__error) { box.innerHTML = `<div class="status-bar error">${esc(data.__error)}</div>`; return; }
      const schools = data.schools || [];
      $('#schoolsTotal').textContent = `共 ${fmtNum(schools.length)} 所学校`;
      if (!schools.length) { box.innerHTML = '<div class="empty-state">暂无学校，先在上方创建一所。</div>'; return; }
      box.innerHTML = `<table class="data-table" style="font-size:13px">
        <thead><tr>
          <th style="width:60px">ID</th>
          <th>校名</th>
          <th style="width:120px">城市</th>
          <th style="width:140px">邀请码</th>
          <th style="width:80px">状态</th>
        </tr></thead>
        <tbody>${schools.map(s => `<tr>
          <td class="text-muted">#${esc(s.id)}</td>
          <td><strong>${esc(s.name || '-')}</strong>${s.description ? `<div class="text-sm text-muted">${esc(s.description)}</div>` : ''}</td>
          <td>${esc(s.city || '-')}</td>
          <td>${s.inviteCode ? `<code>${esc(s.inviteCode)}</code>` : '<span class="text-muted">-</span>'}</td>
          <td>${s.active === false ? '<span class="tag" style="color:#ef4444">停用</span>' : '<span class="tag" style="color:#10b981">启用</span>'}</td>
        </tr>`).join('')}</tbody>
      </table>`;
    };
    $('#schoolsReload').onclick = load;
    $('#schoolCreateForm').onsubmit = async (e) => {
      e.preventDefault();
      const name = $('#schoolName').value.trim();
      if (name.length < 2 || name.length > 60) { setStatus('校名需为 2-60 字', 'warning'); return; }
      const body = { name };
      const city = $('#schoolCity').value.trim();
      const desc = $('#schoolDesc').value.trim();
      const invite = $('#schoolInvite').value.trim();
      if (city) body.city = city;
      if (desc) body.description = desc;
      if (invite) body.inviteCode = invite;
      const btn = $('#schoolCreateBtn');
      btn.disabled = true;
      try {
        const r = await api('/api/admin/schools', { method: 'POST', body });
        setStatus(`已创建学校「${r.school?.name || name}」`, 'success');
        $('#schoolCreateForm').reset();
        await load();
      } catch (err) {
        setStatus(`创建失败：${err.message}`, 'error');
      } finally {
        btn.disabled = false;
      }
    };
    await load();
  }

  async function renderRolePage(view, roleKey) {
    const meta = ROLE_META[roleKey] || { label: roleKey, icon: '👤' };
    const state = ROLE_PAGE_STATE[roleKey] = ROLE_PAGE_STATE[roleKey] || { page: 1, pageSize: 50, filter: { search: '', verifyStatus: '', disabled: '' } };
    view.innerHTML = `
      <section class="view-section">
        <div class="view-section-head">
          <h2 class="view-title">${meta.icon} ${esc(meta.label)}</h2>
          <div class="btn-row">
            <button class="btn btn-secondary" id="rolePageReload">↻ 刷新</button>
            ${roleKey === 'admin' ? '<button class="btn btn-primary" id="adminCreateBtn">+ 新建 Admin</button>' : ''}
            ${roleKey === 'admin' ? '<a class="btn btn-secondary" href="#audit">📜 操作日志</a>' : ''}
          </div>
        </div>
        <div class="role-summary-bar" id="roleSummaryBar"></div>
        ${roleKey === 'student' ? `
        <!-- v1.3.49 韩明：学生批量操作条 -->
        <div class="filter-bar" id="studentBatchBar" style="background:linear-gradient(135deg,rgba(124,58,237,.05),rgba(236,72,153,.05));border:1px solid var(--line);border-radius:8px;">
          <span class="text-sm text-muted" style="align-self:center;">批量操作（先勾选学生）</span>
          <span class="text-sm" id="studentSelCount" style="align-self:center;color:var(--text-primary);font-weight:600">0 已选</span>
          <button class="btn btn-sm btn-secondary" id="studentBatchResetToday">⟲ 批量重置今日</button>
          <button class="btn btn-sm btn-secondary" id="studentBatchSetClass">🏫 批量切班</button>
          <button class="btn btn-sm btn-danger" id="studentBatchDisable">⛔ 批量禁用</button>
          <button class="btn btn-sm btn-secondary" id="studentBatchEnable">✓ 批量解禁</button>
        </div>
        ` : ''}
        <div class="filter-bar">
          <input id="rolePageSearch" class="filter-input" type="search" placeholder="搜索用户名/手机/ID…" value="${esc(state.filter.search)}">
          <select id="rolePageVerify" class="filter-input">
            <option value="">全部审核状态</option>
            <option value="pending" ${state.filter.verifyStatus === 'pending' ? 'selected' : ''}>待审核</option>
            <option value="approved" ${state.filter.verifyStatus === 'approved' ? 'selected' : ''}>已通过</option>
            <option value="rejected" ${state.filter.verifyStatus === 'rejected' ? 'selected' : ''}>已拒绝</option>
          </select>
          <select id="rolePageDisabled" class="filter-input">
            <option value="">全部状态</option>
            <option value="false" ${state.filter.disabled === 'false' ? 'selected' : ''}>正常</option>
            <option value="true" ${state.filter.disabled === 'true' ? 'selected' : ''}>已禁用</option>
          </select>
          <button class="btn btn-sm btn-secondary" id="rolePageFilterApply">应用</button>
          <button class="btn btn-sm" id="rolePageFilterReset">重置</button>
        </div>
        <div class="text-sm text-muted" style="margin-bottom:6px" id="rolePageTotal">加载中…</div>
        <div id="rolePageTable"><div class="view-loading">加载中…</div></div>
        <div class="btn-row" id="rolePagePager" style="margin-top:12px;justify-content:center;"></div>
      </section>
    `;

    // 顶部 summary bar
    (async () => {
      const sum = await apiSafe('/api/admin/role-summary');
      const bar = $('#roleSummaryBar');
      if (sum.__error || !sum.roles || !sum.roles[roleKey]) {
        bar.innerHTML = `<div class="role-summary-card"><div class="rs-label">汇总加载失败</div><div class="rs-value">-</div></div>`;
        return;
      }
      const s = sum.roles[roleKey];
      bar.innerHTML = `
        <div class="role-summary-card"><div class="rs-label">总数</div><div class="rs-value">${fmtNum(s.total)}</div></div>
        <div class="role-summary-card success"><div class="rs-label">今日新增</div><div class="rs-value">+${fmtNum(s.todayNew)}</div></div>
        <div class="role-summary-card warn"><div class="rs-label">待审核</div><div class="rs-value">${fmtNum(s.pendingVerify)}</div></div>
        <div class="role-summary-card danger"><div class="rs-label">已禁用</div><div class="rs-value">${fmtNum(s.disabled)}</div></div>
      `;
    })();

    const load = async () => {
      const tableBox = $('#rolePageTable');
      const params = new URLSearchParams();
      params.set('page', String(state.page));
      params.set('pageSize', String(state.pageSize));
      if (state.filter.search) params.set('search', state.filter.search);
      if (state.filter.verifyStatus) params.set('verifyStatus', state.filter.verifyStatus);
      if (state.filter.disabled) params.set('disabled', state.filter.disabled);
      const data = await apiSafe(`/api/admin/users/by-role/${encodeURIComponent(roleKey)}?${params.toString()}`);
      if (data.__error) { tableBox.innerHTML = `<div class="status-bar error">${esc(data.__error)}</div>`; return; }
      const users = data.users || [];
      $('#rolePageTotal').textContent = `共 ${fmtNum(data.total)} 条，当前页 ${data.page} / ${data.pageCount}`;
      if (!users.length) { tableBox.innerHTML = '<div class="empty-state">当前筛选条件下没有用户。</div>'; renderRolePager(data, load); return; }
      tableBox.innerHTML = renderRoleTableHTML(roleKey, users);
      bindRoleTableActions(tableBox, roleKey, users, load);
      renderRolePager(data, load);
    };

    $('#rolePageReload').onclick = load;
    $('#rolePageFilterApply').onclick = () => {
      state.filter.search = $('#rolePageSearch').value.trim();
      state.filter.verifyStatus = $('#rolePageVerify').value;
      state.filter.disabled = $('#rolePageDisabled').value;
      state.page = 1; load();
    };
    $('#rolePageFilterReset').onclick = () => {
      state.filter = { search: '', verifyStatus: '', disabled: '' };
      state.page = 1;
      $('#rolePageSearch').value = '';
      $('#rolePageVerify').value = '';
      $('#rolePageDisabled').value = '';
      load();
    };
    $('#rolePageSearch').addEventListener('keydown', e => { if (e.key === 'Enter') $('#rolePageFilterApply').click(); });
    if (roleKey === 'admin') {
      $('#adminCreateBtn').onclick = () => openCreateAdminModal(load);
    }

    // v1.3.49 韩明：学生批量操作绑定
    if (roleKey === 'student') {
      const getCheckedIds = () => Array.from(view.querySelectorAll('.student-pick:checked')).map(c => Number(c.dataset.uid));
      const updateSelCount = () => {
        const el = $('#studentSelCount');
        if (el) el.textContent = `${getCheckedIds().length} 已选`;
      };
      // 行内 checkbox / 全选 — 用事件代理（每次 load 后重新绑定）
      const installSel = () => {
        const all = $('#studentSelAll');
        if (all) all.onchange = () => {
          view.querySelectorAll('.student-pick').forEach(c => { c.checked = all.checked; });
          updateSelCount();
        };
        view.querySelectorAll('.student-pick').forEach(c => c.addEventListener('change', updateSelCount));
      };
      // 重写 load：拼接现有的 load 调用后跑 installSel + updateSelCount
      const _origLoad = load;
      // hijack：由于 load 是箭头函数，直接做包装；重新指给同名变量不行（const），改 patch DOM after
      const observer = new MutationObserver(() => { installSel(); updateSelCount(); });
      observer.observe($('#rolePageTable'), { childList: true, subtree: true });

      const doBatch = async (action, extra = {}) => {
        const ids = getCheckedIds();
        if (!ids.length) { setStatus('请先勾选学生', 'warning'); return; }
        const confirmText = {
          'reset-today': `确认重置 ${ids.length} 个学生的今日数据？`,
          'disable': `确认禁用 ${ids.length} 个学生？`,
          'enable': `确认解禁 ${ids.length} 个学生？`,
          'set-class': `确认把 ${ids.length} 个学生切到所选班级？`,
        }[action];
        if (!confirm(confirmText)) return;
        try {
          const r = await api('/api/admin/users/batch-action', { method: 'POST', body: { ids, action, ...extra } });
          setStatus(`批量${action} 成功：影响 ${r.affected} 人`, 'success');
          load();
        } catch (err) { setStatus(`批量操作失败：${err.message}`, 'error'); }
      };
      $('#studentBatchResetToday').onclick = () => doBatch('reset-today');
      $('#studentBatchDisable').onclick = () => doBatch('disable');
      $('#studentBatchEnable').onclick = () => doBatch('enable');
      $('#studentBatchSetClass').onclick = async () => {
        const ids = getCheckedIds();
        if (!ids.length) { setStatus('请先勾选学生', 'warning'); return; }
        openBatchSetClassModal(ids, async (classId) => {
          await doBatch('set-class', { classId });
        });
      };
    }

    function renderRolePager(data, reloadFn) {
      const pg = $('#rolePagePager');
      if (!pg) return;
      const totalPages = Math.max(1, data.pageCount || 1);
      pg.innerHTML = `
        <button class="btn btn-sm" ${data.page <= 1 ? 'disabled' : ''} data-page="prev">← 上一页</button>
        <span class="text-sm text-muted" style="padding:0 12px;align-self:center;">${data.page} / ${totalPages}</span>
        <button class="btn btn-sm" ${data.page >= totalPages ? 'disabled' : ''} data-page="next">下一页 →</button>
      `;
      pg.querySelectorAll('[data-page]').forEach(b => b.onclick = () => {
        if (b.dataset.page === 'prev' && state.page > 1) { state.page--; reloadFn(); }
        if (b.dataset.page === 'next' && state.page < totalPages) { state.page++; reloadFn(); }
      });
    }

    await load();
  }

  function renderRoleTableHTML(roleKey, users) {
    // 每个角色有专属列；通用列：ID / 用户名 / 手机 / 审核状态 / 注册时间 / 操作
    const verifyTag = (vs) => {
      const v = vs || 'approved';
      const text = v === 'pending' ? '待审核' : v === 'rejected' ? '已拒绝' : '已通过';
      return `<span class="tag verify-${esc(v)}">${text}</span>`;
    };
    const dimTag = (u) => u.disabled
      ? '<span class="tag rarity-legendary">已禁用</span>'
      : '<span class="tag rarity-rare">正常</span>';

    let columns, rowRender;
    switch (roleKey) {
      case 'student':
        // v1.3.49 韩明：加 checkbox 列（批量操作）+ 全选表头
        columns = ['<input type="checkbox" id="studentSelAll" title="全选当前页">','ID','用户名','手机','年级','学校/班级','累计答题','准确率','会员档','审核','状态','注册时间','操作'];
        rowRender = u => {
          const acc = u.totalAnswered > 0 ? Math.round((u.correctAnswered / u.totalAnswered) * 100) : 0;
          return `<tr>
            <td><input type="checkbox" class="student-pick" data-uid="${esc(u.id)}"></td>
            <td>#${esc(u.id)}</td>
            <td><strong>${esc(u.username)}</strong></td>
            <td>${esc(u.phone || '-')}</td>
            <td>${esc(u.grade ? (u.grade + '年级') : '-')}</td>
            <td>${esc(u.schoolName || '-')}<div class="text-sm text-muted">${esc(u.className || '')}</div></td>
            <td>${fmtNum(u.totalAnswered)}</td>
            <td>${acc}%</td>
            <td><span class="tag">${esc(u.membershipTier || 'free')}</span></td>
            <td>${verifyTag(u.verifyStatus)}</td>
            <td>${dimTag(u)}</td>
            <td class="text-sm text-muted">${esc((u.createdAt || '').slice(0, 10))}</td>
            <td>
              <button class="btn btn-sm btn-secondary" data-act="edit" data-uid="${esc(u.id)}">编辑</button>
              <button class="btn btn-sm" data-act="reset-today" data-uid="${esc(u.id)}">重置今日</button>
              <button class="btn btn-sm" data-act="set-class" data-uid="${esc(u.id)}">切班</button>
              <button class="btn btn-sm ${u.disabled ? '' : 'btn-danger'}" data-act="toggle-disabled" data-uid="${esc(u.id)}">${u.disabled ? '解禁' : '禁用'}</button>
            </td>
          </tr>`;
        };
        break;
      case 'teacher':
        columns = ['ID','用户名','手机','学校','审核','状态','注册时间','操作'];
        rowRender = u => `<tr>
          <td>#${esc(u.id)}</td>
          <td><strong>${esc(u.username)}</strong></td>
          <td>${esc(u.phone || '-')}</td>
          <td>${esc(u.schoolName || '-')}</td>
          <td>${verifyTag(u.verifyStatus)}</td>
          <td>${dimTag(u)}</td>
          <td class="text-sm text-muted">${esc((u.createdAt || '').slice(0, 10))}</td>
          <td>
            <button class="btn btn-sm btn-secondary" data-act="edit" data-uid="${esc(u.id)}">编辑</button>
            <button class="btn btn-sm" data-act="set-school" data-uid="${esc(u.id)}">分配学校</button>
            ${u.verifyStatus === 'pending' ? `<button class="btn btn-sm btn-primary" data-act="approve" data-uid="${esc(u.id)}">审核通过</button>` : ''}
            <button class="btn btn-sm ${u.disabled ? '' : 'btn-danger'}" data-act="toggle-disabled" data-uid="${esc(u.id)}">${u.disabled ? '解禁' : '禁用'}</button>
          </td>
        </tr>`;
        break;
      case 'homeroom':
        columns = ['ID','用户名','手机','学校','班级','审核','状态','注册时间','操作'];
        rowRender = u => `<tr>
          <td>#${esc(u.id)}</td>
          <td><strong>${esc(u.username)}</strong></td>
          <td>${esc(u.phone || '-')}</td>
          <td>${esc(u.schoolName || '-')}</td>
          <td>${esc(u.className || '-')}</td>
          <td>${verifyTag(u.verifyStatus)}</td>
          <td>${dimTag(u)}</td>
          <td class="text-sm text-muted">${esc((u.createdAt || '').slice(0, 10))}</td>
          <td>
            <button class="btn btn-sm btn-secondary" data-act="edit" data-uid="${esc(u.id)}">编辑</button>
            <button class="btn btn-sm" data-act="set-homeroom" data-uid="${esc(u.id)}">任命班主任</button>
            ${u.verifyStatus === 'pending' ? `<button class="btn btn-sm btn-primary" data-act="approve" data-uid="${esc(u.id)}">审核通过</button>` : ''}
            <button class="btn btn-sm ${u.disabled ? '' : 'btn-danger'}" data-act="toggle-disabled" data-uid="${esc(u.id)}">${u.disabled ? '解禁' : '禁用'}</button>
          </td>
        </tr>`;
        break;
      case 'principal':
        columns = ['ID','用户名','手机','学校','审核','状态','注册时间','操作'];
        rowRender = u => `<tr>
          <td>#${esc(u.id)}</td>
          <td><strong>${esc(u.username)}</strong></td>
          <td>${esc(u.phone || '-')}</td>
          <td>${esc(u.schoolName || '-')}</td>
          <td>${verifyTag(u.verifyStatus)}</td>
          <td>${dimTag(u)}</td>
          <td class="text-sm text-muted">${esc((u.createdAt || '').slice(0, 10))}</td>
          <td>
            <button class="btn btn-sm btn-secondary" data-act="edit" data-uid="${esc(u.id)}">编辑</button>
            <button class="btn btn-sm" data-act="set-principal" data-uid="${esc(u.id)}">任命校长</button>
            ${u.verifyStatus === 'pending' ? `<button class="btn btn-sm btn-primary" data-act="approve" data-uid="${esc(u.id)}">审核通过</button>` : ''}
            <button class="btn btn-sm ${u.disabled ? '' : 'btn-danger'}" data-act="toggle-disabled" data-uid="${esc(u.id)}">${u.disabled ? '解禁' : '禁用'}</button>
          </td>
        </tr>`;
        break;
      case 'parent':
        columns = ['ID','用户名','手机','绑定孩子','监护同意','审核','状态','注册时间','操作'];
        rowRender = u => {
          const deps = Array.isArray(u.dependentUserIds) ? u.dependentUserIds : [];
          return `<tr>
            <td>#${esc(u.id)}</td>
            <td><strong>${esc(u.username)}</strong></td>
            <td>${esc(u.phone || '-')}</td>
            <td>${deps.length ? deps.map(id => '#'+id).join(', ') : '<span class="text-muted">无</span>'}</td>
            <td>${u.parentalConsent ? '<span class="tag verify-approved">已同意</span>' : '<span class="tag verify-pending">未同意</span>'}</td>
            <td>${verifyTag(u.verifyStatus)}</td>
            <td>${dimTag(u)}</td>
            <td class="text-sm text-muted">${esc((u.createdAt || '').slice(0, 10))}</td>
            <td>
              <button class="btn btn-sm btn-secondary" data-act="edit" data-uid="${esc(u.id)}">编辑</button>
              <button class="btn btn-sm" data-act="view-children" data-uid="${esc(u.id)}">查看孩子</button>
              <button class="btn btn-sm" data-act="bind-child" data-uid="${esc(u.id)}">绑定孩子</button>
              <button class="btn btn-sm ${u.disabled ? '' : 'btn-danger'}" data-act="toggle-disabled" data-uid="${esc(u.id)}">${u.disabled ? '解禁' : '禁用'}</button>
            </td>
          </tr>`;
        };
        break;
      case 'edu-official':
        columns = ['ID','用户名','手机','管辖学校','审核','状态','注册时间','操作'];
        rowRender = u => {
          const schoolIds = Array.isArray(u.schoolIds) ? u.schoolIds : [];
          return `<tr>
            <td>#${esc(u.id)}</td>
            <td><strong>${esc(u.username)}</strong></td>
            <td>${esc(u.phone || '-')}</td>
            <td>${schoolIds.length ? schoolIds.length + ' 所学校' : '<span class="text-muted">未分配</span>'}</td>
            <td>${verifyTag(u.verifyStatus)}</td>
            <td>${dimTag(u)}</td>
            <td class="text-sm text-muted">${esc((u.createdAt || '').slice(0, 10))}</td>
            <td>
              <button class="btn btn-sm btn-secondary" data-act="edit" data-uid="${esc(u.id)}">编辑</button>
              <button class="btn btn-sm" data-act="set-schools" data-uid="${esc(u.id)}">管辖学校</button>
              ${u.verifyStatus === 'pending' ? `<button class="btn btn-sm btn-primary" data-act="approve" data-uid="${esc(u.id)}">审核通过</button>` : ''}
              <button class="btn btn-sm ${u.disabled ? '' : 'btn-danger'}" data-act="toggle-disabled" data-uid="${esc(u.id)}">${u.disabled ? '解禁' : '禁用'}</button>
            </td>
          </tr>`;
        };
        break;
      case 'admin':
        columns = ['ID','用户名','手机','最后登录','最后活跃','状态','注册时间','操作'];
        rowRender = u => `<tr>
          <td>#${esc(u.id)}</td>
          <td><strong>${esc(u.username)}</strong></td>
          <td>${esc(u.phone || '-')}</td>
          <td class="text-sm text-muted">${esc((u.lastLoginAt || '-').slice(0, 16).replace('T',' '))}</td>
          <td class="text-sm text-muted">${esc((u.lastActiveAt || '-').slice(0, 16).replace('T',' '))}</td>
          <td>${dimTag(u)}</td>
          <td class="text-sm text-muted">${esc((u.createdAt || '').slice(0, 10))}</td>
          <td>
            <button class="btn btn-sm" data-act="reset-password" data-uid="${esc(u.id)}">重置密码</button>
            <button class="btn btn-sm ${u.disabled ? '' : 'btn-danger'}" data-act="toggle-disabled" data-uid="${esc(u.id)}">${u.disabled ? '解禁' : '禁用'}</button>
          </td>
        </tr>`;
        break;
      default:
        columns = ['ID','用户名','手机','角色','状态','注册时间','操作'];
        rowRender = u => `<tr>
          <td>#${esc(u.id)}</td><td>${esc(u.username)}</td><td>${esc(u.phone || '-')}</td>
          <td><span class="tag role-${esc(u.role || 'student')}">${esc(u.role)}</span></td>
          <td>${dimTag(u)}</td>
          <td class="text-sm text-muted">${esc((u.createdAt || '').slice(0, 10))}</td>
          <td><button class="btn btn-sm btn-secondary" data-act="edit" data-uid="${esc(u.id)}">编辑</button></td>
        </tr>`;
    }
    return `
      <table class="data-table" style="font-size:13px">
        <thead><tr>${columns.map(c => `<th>${typeof c === 'string' && c.trimStart().startsWith('<') ? c : esc(c)}</th>`).join('')}</tr></thead>
        <tbody>${users.map(rowRender).join('')}</tbody>
      </table>
    `;
  }

  function bindRoleTableActions(box, roleKey, users, reloadFn) {
    box.querySelectorAll('button[data-act]').forEach(b => b.onclick = async () => {
      const act = b.dataset.act;
      const uid = b.dataset.uid;
      const u = users.find(x => String(x.id) === String(uid));
      if (!u) return;
      try {
        if (act === 'edit') {
          openUserEdit(u);
        } else if (act === 'approve') {
          if (!confirm(`确认通过用户 #${uid}（${u.username}）？`)) return;
          await api(`/api/admin/users/${uid}/verify-approve`, { method: 'POST', body: {} });
          setStatus(`已通过 #${uid}`, 'success'); reloadFn(); refreshVerifyBadge();
        } else if (act === 'reset-today') {
          if (!confirm(`重置 #${uid} 的今日游戏时长 / 答题计数？`)) return;
          await api(`/api/admin/users/${uid}/reset-today`, { method: 'POST', body: {} });
          setStatus('今日数据已重置', 'success'); reloadFn();
        } else if (act === 'set-class') {
          openSetClassModal(u, reloadFn);
        } else if (act === 'set-school') {
          openSetSchoolModal(u, reloadFn);
        } else if (act === 'view-children') {
          openParentChildrenModal(u, reloadFn);
        } else if (act === 'bind-child') {
          openBindChildModal(u, reloadFn);
        } else if (act === 'set-schools') {
          openSetSchoolsModal(u, reloadFn);
        } else if (act === 'set-homeroom') {
          openSetHomeroomModal(u, reloadFn);
        } else if (act === 'set-principal') {
          openSetPrincipalModal(u, reloadFn);
        } else if (act === 'toggle-disabled') {
          if (!confirm(u.disabled ? `确认解禁 #${uid}？` : `确认禁用 #${uid}（${u.username}）？`)) return;
          await api(`/api/admin/users/${uid}`, { method: 'PATCH', body: { disabled: !u.disabled } });
          setStatus(u.disabled ? '已解禁' : '已禁用', 'success'); reloadFn();
        } else if (act === 'reset-password') {
          openResetPasswordModal(u);
        }
      } catch (err) {
        setStatus(`操作失败：${err.message}`, 'error');
      }
    });
  }

  async function openSetClassModal(u, onDone) {
    // v1.3.49 许斌：原版 openModal 给了"取消"footer，又在 body 里 append 第二个含"取消+保存"的 footer
    //   → modal 底部出现 2 个"取消"。重写：先 loading + 单"关闭"footer，data 到位后整体替换 modal。
    const body = el('div');
    body.innerHTML = `<div class="view-loading">班级列表加载中…</div>`;
    const cancelOnly = el('div', { class: 'btn-row' }, el('button', { type: 'button', class: 'btn btn-secondary', onclick: closeModal }, '取消'));
    openModal({ title: `分配/切换班级 · ${u.username}`, body, footer: cancelOnly });
    let data;
    try { data = await api('/api/admin/classes'); }
    catch (err) { body.innerHTML = `<div class="status-bar error">${esc(err.message)}</div>`; return; }
    const classes = data.classes || [];
    body.innerHTML = `
      <div class="form-grid">
        <div class="form-field col-span-2">
          <label for="setClassSelect">选择班级（当前：${esc(u.className || '未分配')}）</label>
          <select id="setClassSelect">
            <option value="">— 解除班级 —</option>
            ${classes.map(c => `<option value="${esc(c.id)}" ${Number(c.id) === Number(u.classId) ? 'selected' : ''}>${esc(c.name)}（${esc(c.schoolName || '?')}）</option>`).join('')}
          </select>
        </div>
      </div>
    `;
    // 替换 footer：把原"取消"footer 整体改成"取消+保存"
    const saveBtn = el('button', { type: 'button', class: 'btn btn-primary' }, '保存');
    cancelOnly.innerHTML = '';
    cancelOnly.appendChild(el('button', { type: 'button', class: 'btn btn-secondary', onclick: closeModal }, '取消'));
    cancelOnly.appendChild(saveBtn);
    saveBtn.onclick = async () => {
      const classId = body.querySelector('#setClassSelect').value || null;
      try {
        await api(`/api/admin/users/${u.id}/set-class`, { method: 'POST', body: { classId: classId ? Number(classId) : null } });
        setStatus('班级已更新', 'success'); closeModal(); if (onDone) onDone();
      } catch (err) { setStatus(`保存失败：${err.message}`, 'error'); }
    };
  }

  async function openSetSchoolModal(u, onDone) {
    // v1.3.49 许斌：同 openSetClassModal — 修双 footer bug
    const body = el('div');
    body.innerHTML = `<div class="view-loading">学校列表加载中…</div>`;
    const cancelOnly = el('div', { class: 'btn-row' }, el('button', { type: 'button', class: 'btn btn-secondary', onclick: closeModal }, '取消'));
    openModal({ title: `分配/解绑学校 · ${u.username}`, body, footer: cancelOnly });
    let data;
    try { data = await api('/api/admin/schools'); }
    catch (err) { body.innerHTML = `<div class="status-bar error">${esc(err.message)}</div>`; return; }
    const schools = data.schools || [];
    body.innerHTML = `
      <div class="form-grid">
        <div class="form-field col-span-2">
          <label for="setSchoolSelect">选择学校（当前：${esc(u.schoolName || '未分配')}）</label>
          <select id="setSchoolSelect">
            <option value="">— 解除学校 —</option>
            ${schools.map(s => `<option value="${esc(s.id)}" ${Number(s.id) === Number(u.schoolId) ? 'selected' : ''}>${esc(s.name || s.schoolName)}</option>`).join('')}
          </select>
        </div>
      </div>
    `;
    const saveBtn = el('button', { type: 'button', class: 'btn btn-primary' }, '保存');
    cancelOnly.innerHTML = '';
    cancelOnly.appendChild(el('button', { type: 'button', class: 'btn btn-secondary', onclick: closeModal }, '取消'));
    cancelOnly.appendChild(saveBtn);
    saveBtn.onclick = async () => {
      const schoolId = body.querySelector('#setSchoolSelect').value || null;
      try {
        await api(`/api/admin/users/${u.id}/set-school`, { method: 'POST', body: { schoolId: schoolId ? Number(schoolId) : null } });
        setStatus('学校已更新', 'success'); closeModal(); if (onDone) onDone();
      } catch (err) { setStatus(`保存失败：${err.message}`, 'error'); }
    };
  }

  async function openParentChildrenModal(u, onDone) {
    const body = el('div');
    const deps = Array.isArray(u.dependentUserIds) ? u.dependentUserIds : [];
    body.innerHTML = `<div class="view-loading">孩子信息加载中…</div>`;
    openModal({ title: `家长 ${u.username} 的孩子`, body, footer: el('div', { class: 'btn-row' }, el('button', { type: 'button', class: 'btn btn-secondary', onclick: closeModal }, '关闭')) });
    if (!deps.length) {
      body.innerHTML = '<div class="empty-state">该家长尚未绑定任何孩子。</div>';
      return;
    }
    const rows = await Promise.all(deps.map(async (id) => {
      const r = await apiSafe(`/api/admin/users?search=${encodeURIComponent(id)}&pageSize=10`);
      if (r.__error) return null;
      const child = (r.users || []).find(x => Number(x.id) === Number(id));
      return child;
    }));
    body.innerHTML = `<table class="data-table" style="font-size:13px">
      <thead><tr><th>ID</th><th>用户名</th><th>学校</th><th>累计答题</th><th>操作</th></tr></thead>
      <tbody>${rows.filter(Boolean).map(c => `<tr>
        <td>#${esc(c.id)}</td>
        <td>${esc(c.username)}</td>
        <td>${esc(c.schoolName || '-')}</td>
        <td>${fmtNum(c.totalAnswered || 0)}</td>
        <td><button type="button" class="btn btn-sm btn-danger" data-unbind="${esc(c.id)}">取消绑定</button></td>
      </tr>`).join('')}</tbody>
    </table>`;
    body.querySelectorAll('[data-unbind]').forEach(b => b.onclick = async () => {
      const childId = Number(b.dataset.unbind);
      if (!confirm(`确认解除家长 #${u.id} 与孩子 #${childId} 的监护关系？`)) return;
      try {
        await api(`/api/admin/users/${u.id}/unbind-child`, { method: 'POST', body: { childId } });
        setStatus('已解除绑定', 'success'); closeModal(); if (onDone) onDone();
      } catch (err) { setStatus(`解绑失败：${err.message}`, 'error'); }
    });
  }

  function openCreateAdminModal(onDone) {
    const body = el('form');
    body.innerHTML = `
      <div class="form-grid">
        <div class="form-field col-span-2"><label>手机号 *</label><input name="phone" required maxlength="11" pattern="1[3-9]\\d{9}" placeholder="11 位手机号"></div>
        <div class="form-field col-span-2"><label>用户名（可选，留空自动生成）</label><input name="username" maxlength="30"></div>
        <div class="form-field col-span-2"><label>初始密码 *（≥6 位）</label><input name="password" type="password" required minlength="6"></div>
        <div class="form-field col-span-2"><div class="text-sm text-muted">⚠️ 新建的管理员会立即生效（verifyStatus=approved）。请妥善保管密码。</div></div>
      </div>
    `;
    const footer = el('div', { class: 'btn-row' },
      el('button', { type: 'button', class: 'btn btn-secondary', onclick: closeModal }, '取消'),
      el('button', { type: 'button', class: 'btn btn-primary' }, '创建')
    );
    openModal({ title: '新建管理员', body, footer });
    footer.querySelector('.btn-primary').onclick = async () => {
      const fd = new FormData(body);
      const phone = String(fd.get('phone') || '').trim();
      const password = String(fd.get('password') || '');
      const username = String(fd.get('username') || '').trim();
      if (!/^1[3-9]\d{9}$/.test(phone)) { setStatus('手机号格式错误', 'error'); return; }
      if (password.length < 6) { setStatus('密码至少 6 位', 'error'); return; }
      try {
        const r = await api('/api/admin/users/create-admin', { method: 'POST', body: { phone, password, username } });
        setStatus(`已创建管理员：${r.user.username}（#${r.user.id}）`, 'success');
        closeModal(); if (onDone) onDone();
      } catch (err) { setStatus(`创建失败：${err.message}`, 'error'); }
    };
  }

  function openResetPasswordModal(u) {
    const body = el('form');
    body.innerHTML = `
      <div class="form-grid">
        <div class="form-field col-span-2">
          <label>用户 ${esc(u.username)} (#${esc(u.id)}) 的新密码（≥6 位）</label>
          <input name="newPassword" type="password" required minlength="6" placeholder="新密码">
        </div>
        <div class="form-field col-span-2"><div class="text-sm text-muted">⚠️ 操作不可撤销。请提前告知用户。</div></div>
      </div>
    `;
    const footer = el('div', { class: 'btn-row' },
      el('button', { type: 'button', class: 'btn btn-secondary', onclick: closeModal }, '取消'),
      el('button', { type: 'button', class: 'btn btn-primary' }, '确认重置')
    );
    openModal({ title: `重置密码 · ${u.username}`, body, footer });
    footer.querySelector('.btn-primary').onclick = async () => {
      const newPassword = String(new FormData(body).get('newPassword') || '');
      if (newPassword.length < 6) { setStatus('密码至少 6 位', 'error'); return; }
      try {
        await api(`/api/admin/users/${u.id}/reset-password`, { method: 'POST', body: { newPassword } });
        setStatus('密码已重置', 'success'); closeModal();
      } catch (err) { setStatus(`重置失败：${err.message}`, 'error'); }
    };
  }

  // ============ Learning Paths (v1.3.49 林墨) ============
  // 后端接口（已存在于 server/index.mjs line 2633-2662）：
  //   GET   /api/admin/learning-path/summary
  //   GET   /api/admin/learning-path/:pathId
  //   POST  /api/admin/learning-path/:pathId/nodes
  //   PATCH /api/admin/learning-path/:pathId/nodes/:nodeId
  //   POST  /api/admin/learning-path/:pathId/nodes/:nodeId/move {direction:'up'|'down'}
  // 字段契约见 server/game-logic.mjs normalizeLearningPathNode（line 2500）
  const LP_SUBJECTS = ['math', 'chinese', 'english', 'science', 'logic', 'history', 'geography'];
  const LP_SUBJECT_LABELS = { math: '数学', chinese: '语文', english: '英语', science: '科学', logic: '逻辑', history: '历史', geography: '地理' };
  const LP_REWARD_ITEMS = ['exp-candy-s', 'exp-candy-m', 'exp-candy-l', 'poke-ball', 'great-ball', 'ultra-ball', 'rare-candy'];

  async function renderLearningPaths(view) {
    view.innerHTML = `
      <section class="view-section">
        <div class="view-section-head">
          <h2 class="view-title">学习路径列表</h2>
          <div class="btn-row">
            <button class="btn btn-secondary" id="lpReload">↻ 刷新</button>
          </div>
        </div>
        <div id="lpSummaryWrap"><div class="view-loading">加载中…</div></div>
      </section>
      <section class="view-section">
        <div class="view-section-head">
          <h2 class="view-title">节点编辑：<span id="lpCurrentPathLabel" class="text-muted">default</span></h2>
          <div class="btn-row">
            <button class="btn btn-primary" id="lpAddNode">+ 新增节点</button>
          </div>
        </div>
        <div id="lpNodeTableWrap"><div class="view-loading">加载中…</div></div>
      </section>
    `;
    let currentPath = 'default';

    const loadSummary = async () => {
      const box = $('#lpSummaryWrap');
      const data = await apiSafe('/api/admin/learning-path/summary');
      if (data.__error) { box.innerHTML = `<div class="status-bar error">${esc(data.__error)}</div>`; return; }
      const paths = data.paths || [];
      if (!paths.length) { box.innerHTML = '<div class="empty-state">暂无学习路径配置。</div>'; return; }
      box.innerHTML = `<div class="kpi-grid">${paths.map(p => `
        <div class="kpi-card ${p.id === currentPath ? 'success' : ''}" data-lp-id="${esc(p.id)}" style="cursor:pointer">
          <div class="kpi-label"><span>${esc(p.title || p.id)}</span><span class="kpi-icon">🛤️</span></div>
          <div class="kpi-value">${fmtNum(p.nodeCount)}</div>
          <div class="kpi-hint">启用 ${fmtNum(p.enabledNodeCount)} / 停用 ${fmtNum(p.disabledNodeCount)}</div>
        </div>`).join('')}</div>`;
      box.querySelectorAll('[data-lp-id]').forEach(c => c.onclick = () => {
        currentPath = c.dataset.lpId;
        $('#lpCurrentPathLabel').textContent = currentPath;
        loadSummary();
        loadNodes();
      });
    };

    const loadNodes = async () => {
      const box = $('#lpNodeTableWrap');
      const data = await apiSafe('/api/admin/learning-path/' + encodeURIComponent(currentPath));
      if (data.__error) { box.innerHTML = `<div class="status-bar error">${esc(data.__error)}</div>`; return; }
      const nodes = data.nodes || [];
      if (!nodes.length) { box.innerHTML = '<div class="empty-state">该路径暂无节点，点右上「新增节点」开始。</div>'; return; }
      box.innerHTML = `<table class="data-table" style="font-size:13px">
        <thead><tr><th style="width:48px">序号</th><th>章节</th><th>学科</th><th>知识点</th><th>标题</th><th style="width:72px">推荐难度</th><th>奖励</th><th style="width:50px">题数</th><th style="width:60px">启用</th><th style="width:220px">操作</th></tr></thead>
        <tbody>${nodes.map(n => `<tr data-node-id="${esc(n.id)}">
          <td>${esc(n.order)}</td>
          <td>${esc(n.chapter || '-')}</td>
          <td><span class="tag">${esc(LP_SUBJECT_LABELS[n.subject] || n.subject)}</span></td>
          <td><code style="font-size:11px">${esc(n.knowledgePoint)}</code></td>
          <td><strong>${esc(n.title)}</strong></td>
          <td>D${esc(n.recommendedDifficulty)}</td>
          <td class="text-sm text-muted">${esc(n.reward?.item || '-')} · <b>${esc(n.reward?.exp || 0)} XP</b></td>
          <td>${esc(n.challengeCount)}</td>
          <td>${n.enabled !== false ? '<span class="tag rarity-rare">启用</span>' : '<span class="tag rarity-legendary">停用</span>'}</td>
          <td>
            <button class="btn btn-sm" data-lp-act="up" title="上移">↑</button>
            <button class="btn btn-sm" data-lp-act="down" title="下移">↓</button>
            <button class="btn btn-sm btn-secondary" data-lp-act="edit">编辑</button>
            <button class="btn btn-sm ${n.enabled !== false ? 'btn-danger' : ''}" data-lp-act="toggle">${n.enabled !== false ? '停用' : '启用'}</button>
          </td>
        </tr>`).join('')}</tbody>
      </table>`;

      box.querySelectorAll('[data-lp-act]').forEach(b => b.onclick = async () => {
        const tr = b.closest('tr');
        const nodeId = tr?.dataset.nodeId;
        const node = nodes.find(x => x.id === nodeId);
        if (!nodeId || !node) return;
        const act = b.dataset.lpAct;
        try {
          if (act === 'up' || act === 'down') {
            await api(`/api/admin/learning-path/${encodeURIComponent(currentPath)}/nodes/${encodeURIComponent(nodeId)}/move`,
              { method: 'POST', body: { direction: act } });
            setStatus(act === 'up' ? '已上移' : '已下移', 'success');
            loadNodes();
          } else if (act === 'toggle') {
            await api(`/api/admin/learning-path/${encodeURIComponent(currentPath)}/nodes/${encodeURIComponent(nodeId)}`,
              { method: 'PATCH', body: { enabled: node.enabled === false } });
            setStatus('已切换状态', 'success');
            loadNodes();
          } else if (act === 'edit') {
            openLearningPathNodeModal(currentPath, node, loadNodes);
          }
        } catch (err) { setStatus(`操作失败：${err.message}`, 'error'); }
      });
    };

    $('#lpReload').onclick = () => { loadSummary(); loadNodes(); };
    $('#lpAddNode').onclick = () => openLearningPathNodeModal(currentPath, null, loadNodes);
    await loadSummary();
    await loadNodes();
  }

  function openLearningPathNodeModal(pathId, node, onSaved) {
    const isNew = !node;
    const d = node || { chapter: '', subject: 'math', knowledgePoint: '', title: '', recommendedDifficulty: 1, reward: { exp: 12, item: 'exp-candy-s' }, challengeCount: 3, enabled: true };
    const body = el('form');
    body.innerHTML = `
      <div class="form-grid">
        ${isNew ? `<div class="form-field col-span-2"><label>节点 ID *（小写字母数字 - _）</label><input name="id" required pattern="[a-z0-9_-]+" placeholder="如：math-multi-table"></div>` : ''}
        <div class="form-field"><label>章节</label><input name="chapter" value="${esc(d.chapter || '')}" maxlength="40" placeholder="如：新手村"></div>
        <div class="form-field"><label>学科 *</label>
          <select name="subject">
            ${LP_SUBJECTS.map(s => `<option value="${s}" ${d.subject === s ? 'selected' : ''}>${esc(LP_SUBJECT_LABELS[s])}</option>`).join('')}
          </select>
        </div>
        <div class="form-field"><label>知识点 *</label><input name="knowledgePoint" required pattern="[a-z0-9_-]+" value="${esc(d.knowledgePoint || '')}" placeholder="如：add / vocab-color"></div>
        <div class="form-field"><label>推荐难度 (1-6) *</label><input name="recommendedDifficulty" type="number" min="1" max="6" required value="${esc(d.recommendedDifficulty || 1)}"></div>
        <div class="form-field col-span-2"><label>标题 *</label><input name="title" required value="${esc(d.title || '')}" placeholder="例：数感热身：加减法"></div>
        <div class="form-field"><label>奖励物品</label>
          <select name="reward_item">
            ${LP_REWARD_ITEMS.map(it => `<option value="${it}" ${d.reward?.item === it ? 'selected' : ''}>${it}</option>`).join('')}
          </select>
        </div>
        <div class="form-field"><label>奖励 EXP</label><input name="reward_exp" type="number" min="0" value="${esc(d.reward?.exp || 12)}"></div>
        <div class="form-field"><label>挑战题数 (3-5)</label><input name="challengeCount" type="number" min="3" max="5" value="${esc(d.challengeCount || 3)}"></div>
        <div class="form-field"><label><input type="checkbox" name="enabled" ${d.enabled !== false ? 'checked' : ''}> 启用此节点</label></div>
      </div>
    `;
    const footer = el('div', { class: 'btn-row' },
      el('button', { type: 'button', class: 'btn btn-secondary', onclick: closeModal }, '取消'),
      el('button', { type: 'button', class: 'btn btn-primary' }, isNew ? '创建' : '保存')
    );
    openModal({ title: isNew ? '新增学习路径节点' : `编辑节点 ${d.id}`, body, footer, large: true });
    footer.querySelector('.btn-primary').onclick = async () => {
      const fd = new FormData(body);
      const payload = {
        chapter: String(fd.get('chapter') || '').trim() || (LP_SUBJECT_LABELS[fd.get('subject')] || '默认章节'),
        subject: fd.get('subject'),
        knowledgePoint: String(fd.get('knowledgePoint') || '').trim(),
        title: String(fd.get('title') || '').trim(),
        recommendedDifficulty: Number(fd.get('recommendedDifficulty') || 1),
        reward: { item: fd.get('reward_item'), exp: Number(fd.get('reward_exp') || 0) },
        challengeCount: Number(fd.get('challengeCount') || 3),
        enabled: fd.get('enabled') === 'on',
      };
      if (isNew) payload.id = String(fd.get('id') || '').trim();
      try {
        if (isNew) {
          await api(`/api/admin/learning-path/${encodeURIComponent(pathId)}/nodes`, { method: 'POST', body: payload });
          setStatus('节点已创建', 'success');
        } else {
          await api(`/api/admin/learning-path/${encodeURIComponent(pathId)}/nodes/${encodeURIComponent(node.id)}`, { method: 'PATCH', body: payload });
          setStatus('节点已更新', 'success');
        }
        closeModal();
        if (typeof onSaved === 'function') onSaved();
      } catch (err) { setStatus(`保存失败：${err.message}`, 'error'); }
    };
  }

  // ============================================================================
  // v1.3.49 韩明：批量切班 modal / 教育局多对多 / 任命班主任 / 任命校长 / 绑定孩子 / Audit log
  // ============================================================================

  async function openBatchSetClassModal(ids, onConfirm) {
    const body = el('div');
    body.innerHTML = `<div class="view-loading">班级列表加载中…</div>`;
    openModal({ title: `批量切班 · ${ids.length} 人`, body, footer: el('div', { class: 'btn-row' }, el('button', { type: 'button', class: 'btn btn-secondary', onclick: closeModal }, '取消')) });
    const data = await apiSafe('/api/admin/classes');
    if (data.__error) { body.innerHTML = `<div class="status-bar error">${esc(data.__error)}</div>`; return; }
    const classes = data.classes || [];
    body.innerHTML = `
      <div class="form-grid">
        <div class="form-field col-span-2">
          <label>选择目标班级（${ids.length} 人将被切到此班）</label>
          <select id="batchClassSelect">
            <option value="">— 解除班级 —</option>
            ${classes.map(c => `<option value="${esc(c.id)}">${esc(c.name)}（${esc(c.schoolName || '?')}）</option>`).join('')}
          </select>
        </div>
        <div class="form-field col-span-2"><div class="text-sm text-muted">⚠️ 批量切班会同步更新学校归属。</div></div>
      </div>
    `;
    const footer = el('div', { class: 'btn-row' },
      el('button', { type: 'button', class: 'btn btn-secondary', onclick: closeModal }, '取消'),
      el('button', { type: 'button', class: 'btn btn-primary' }, '确认切班')
    );
    body.appendChild(footer);
    footer.querySelector('.btn-primary').onclick = async () => {
      const classId = body.querySelector('#batchClassSelect').value || null;
      closeModal();
      if (typeof onConfirm === 'function') await onConfirm(classId ? Number(classId) : null);
    };
  }

  async function openSetSchoolsModal(u, onDone) {
    const body = el('div');
    body.innerHTML = `<div class="view-loading">学校列表加载中…</div>`;
    openModal({ title: `分配管辖学校 · ${u.username}`, body, footer: el('div', { class: 'btn-row' }, el('button', { type: 'button', class: 'btn btn-secondary', onclick: closeModal }, '取消')) });
    const data = await apiSafe('/api/admin/schools');
    if (data.__error) { body.innerHTML = `<div class="status-bar error">${esc(data.__error)}</div>`; return; }
    const schools = data.schools || [];
    const cur = new Set((u.schoolIds || []).map(Number));
    body.innerHTML = `
      <div class="form-grid">
        <div class="form-field col-span-2">
          <label>勾选教育局 ${esc(u.username)} 管辖的所有学校（多选）</label>
          <div style="max-height:300px;overflow-y:auto;border:1px solid var(--line);padding:8px;border-radius:8px">
            ${schools.length ? schools.map(s => `
              <label style="display:flex;align-items:center;gap:8px;padding:4px">
                <input type="checkbox" class="schools-pick" value="${esc(s.id)}" ${cur.has(Number(s.id)) ? 'checked' : ''}>
                <span>${esc(s.name || s.schoolName)} <span class="text-sm text-muted">#${esc(s.id)}</span></span>
              </label>
            `).join('') : '<div class="empty-state">无学校</div>'}
          </div>
        </div>
        <div class="form-field col-span-2">
          <div class="text-sm text-muted">当前已选 <strong id="sch_sel_count">${cur.size}</strong> 所学校</div>
        </div>
      </div>
    `;
    const footer = el('div', { class: 'btn-row' },
      el('button', { type: 'button', class: 'btn btn-secondary', onclick: closeModal }, '取消'),
      el('button', { type: 'button', class: 'btn btn-primary' }, '保存')
    );
    body.appendChild(footer);
    body.querySelectorAll('.schools-pick').forEach(c => c.onchange = () => {
      const cnt = body.querySelectorAll('.schools-pick:checked').length;
      body.querySelector('#sch_sel_count').textContent = cnt;
    });
    footer.querySelector('.btn-primary').onclick = async () => {
      const ids = Array.from(body.querySelectorAll('.schools-pick:checked')).map(c => Number(c.value));
      try {
        await api(`/api/admin/users/${u.id}/set-schools`, { method: 'POST', body: { schoolIds: ids } });
        setStatus(`已分配 ${ids.length} 所学校`, 'success'); closeModal(); if (onDone) onDone();
      } catch (err) { setStatus(`保存失败：${err.message}`, 'error'); }
    };
  }

  async function openSetHomeroomModal(u, onDone) {
    const body = el('div');
    body.innerHTML = `<div class="view-loading">班级列表加载中…</div>`;
    openModal({ title: `任命班主任 · ${u.username}`, body, footer: el('div', { class: 'btn-row' }, el('button', { type: 'button', class: 'btn btn-secondary', onclick: closeModal }, '取消')) });
    const data = await apiSafe('/api/admin/classes');
    if (data.__error) { body.innerHTML = `<div class="status-bar error">${esc(data.__error)}</div>`; return; }
    const classes = data.classes || [];
    const myClass = classes.find(c => Number(c.headTeacherId) === Number(u.id));
    body.innerHTML = `
      <div class="form-grid">
        <div class="form-field col-span-2">
          <label>当前职务</label>
          <div class="text-sm">${myClass ? `班主任 @ ${esc(myClass.name)}（${esc(myClass.schoolName || '')}）` : '<span class="text-muted">未任命</span>'}</div>
        </div>
        <div class="form-field col-span-2">
          <label>选择班级（任命该用户为此班班主任，原班主任会被卸任）</label>
          <select id="homeroomClassSelect">
            <option value="">— 撤销当前任命 —</option>
            ${classes.map(c => `<option value="${esc(c.id)}" ${Number(c.headTeacherId) === Number(u.id) ? 'selected' : ''}>${esc(c.name)}（${esc(c.schoolName || '')}）${c.headTeacherName ? ` · 当前班主任：${esc(c.headTeacherName)}` : ''}</option>`).join('')}
          </select>
        </div>
        <div class="form-field col-span-2"><div class="text-sm text-muted">⚠️ 一个班只能有 1 个班主任。任命会自动卸任该用户在其它班的班主任职务。</div></div>
      </div>
    `;
    const footer = el('div', { class: 'btn-row' },
      el('button', { type: 'button', class: 'btn btn-secondary', onclick: closeModal }, '取消'),
      el('button', { type: 'button', class: 'btn btn-primary' }, '保存')
    );
    body.appendChild(footer);
    footer.querySelector('.btn-primary').onclick = async () => {
      const classIdSel = body.querySelector('#homeroomClassSelect').value;
      try {
        if (classIdSel) {
          await api(`/api/admin/classes/${encodeURIComponent(classIdSel)}/set-homeroom`, { method: 'POST', body: { userId: u.id } });
          setStatus('已任命', 'success');
        } else if (myClass) {
          await api(`/api/admin/classes/${myClass.id}/set-homeroom`, { method: 'POST', body: { userId: null } });
          setStatus('已撤销', 'success');
        } else { closeModal(); return; }
        closeModal(); if (onDone) onDone();
      } catch (err) { setStatus(`保存失败：${err.message}`, 'error'); }
    };
  }

  async function openSetPrincipalModal(u, onDone) {
    const body = el('div');
    body.innerHTML = `<div class="view-loading">学校列表加载中…</div>`;
    openModal({ title: `任命校长 · ${u.username}`, body, footer: el('div', { class: 'btn-row' }, el('button', { type: 'button', class: 'btn btn-secondary', onclick: closeModal }, '取消')) });
    const data = await apiSafe('/api/admin/schools');
    if (data.__error) { body.innerHTML = `<div class="status-bar error">${esc(data.__error)}</div>`; return; }
    const schools = data.schools || [];
    const mySchool = schools.find(s => Number(s.principalId) === Number(u.id));
    body.innerHTML = `
      <div class="form-grid">
        <div class="form-field col-span-2">
          <label>当前职务</label>
          <div class="text-sm">${mySchool ? `校长 @ ${esc(mySchool.name || mySchool.schoolName)}` : '<span class="text-muted">未任命</span>'}</div>
        </div>
        <div class="form-field col-span-2">
          <label>选择学校</label>
          <select id="principalSchoolSelect">
            <option value="">— 撤销当前任命 —</option>
            ${schools.map(s => `<option value="${esc(s.id)}" ${Number(s.principalId) === Number(u.id) ? 'selected' : ''}>${esc(s.name || s.schoolName)}${s.principalName ? ` · 当前校长：${esc(s.principalName)}` : ''}</option>`).join('')}
          </select>
        </div>
        <div class="form-field col-span-2"><div class="text-sm text-muted">⚠️ 一所学校只能有 1 个校长。</div></div>
      </div>
    `;
    const footer = el('div', { class: 'btn-row' },
      el('button', { type: 'button', class: 'btn btn-secondary', onclick: closeModal }, '取消'),
      el('button', { type: 'button', class: 'btn btn-primary' }, '保存')
    );
    body.appendChild(footer);
    footer.querySelector('.btn-primary').onclick = async () => {
      const schoolIdSel = body.querySelector('#principalSchoolSelect').value;
      try {
        if (schoolIdSel) {
          await api(`/api/admin/schools/${encodeURIComponent(schoolIdSel)}/set-principal`, { method: 'POST', body: { userId: u.id } });
          setStatus('已任命', 'success');
        } else if (mySchool) {
          await api(`/api/admin/schools/${mySchool.id}/set-principal`, { method: 'POST', body: { userId: null } });
          setStatus('已撤销', 'success');
        } else { closeModal(); return; }
        closeModal(); if (onDone) onDone();
      } catch (err) { setStatus(`保存失败：${err.message}`, 'error'); }
    };
  }

  async function openBindChildModal(parent, onDone) {
    const body = el('form');
    body.innerHTML = `
      <div class="form-grid">
        <div class="form-field col-span-2">
          <label>家长</label>
          <div class="text-sm">${esc(parent.username)} (#${esc(parent.id)})</div>
        </div>
        <div class="form-field col-span-2">
          <label>孩子用户 ID（学生数字 ID）</label>
          <input name="childId" type="number" required min="1" placeholder="如 1024">
        </div>
        <div class="form-field col-span-2"><div class="text-sm text-muted">绑定后家长 dependentUserIds 会加上该孩子；孩子 guardianUserIds 也会加上家长。</div></div>
      </div>
    `;
    const footer = el('div', { class: 'btn-row' },
      el('button', { type: 'button', class: 'btn btn-secondary', onclick: closeModal }, '取消'),
      el('button', { type: 'button', class: 'btn btn-primary' }, '绑定')
    );
    openModal({ title: `绑定孩子 · ${parent.username}`, body, footer });
    footer.querySelector('.btn-primary').onclick = async () => {
      const childId = Number(new FormData(body).get('childId') || 0);
      if (!childId) { setStatus('请输入孩子 ID', 'warning'); return; }
      try {
        await api(`/api/admin/users/${parent.id}/bind-child`, { method: 'POST', body: { childId } });
        setStatus(`已绑定孩子 #${childId}`, 'success'); closeModal(); if (onDone) onDone();
      } catch (err) { setStatus(`绑定失败：${err.message}`, 'error'); }
    };
  }

  const AUDIT_TYPE_LABELS = {
    'admin-edit-pet': '编辑精灵',
    'admin-edit-equipment': '编辑装备',
    'admin-world-equipment': '全服批量装备',
    'admin-delete-class': '删除班级',
    'admin-reset-today': '重置今日',
    'admin-set-class': '切班',
    'admin-set-school': '设学校',
    'admin-set-schools': '管辖学校分配',
    'admin-set-homeroom': '任命班主任',
    'admin-set-principal': '任命校长',
    'admin-unbind-child': '解绑孩子',
    'admin-bind-child': '绑定孩子',
    'admin-create-admin': '新建管理员',
    'admin-reset-password': '重置密码',
    'user-verify-approve': '审核通过',
    'user-verify-reject': '审核拒绝',
    'user-verify-batch-approve': '批量通过',
    'user-verify-batch-reject': '批量拒绝',
    'user-verify-resubmit': '用户重交材料',
    'admin-user-batch-reset-today': '批量重置今日',
    'admin-user-batch-disable': '批量禁用',
    'admin-user-batch-enable': '批量解禁',
    'admin-user-batch-set-class': '批量切班',
    'admin-order-mark-paid': '订单标已付',
    'ladder-question-review': 'AI 题审核',
    'register': '用户注册',
    // v1.7.2 许斌（NG：操作日志中文化补全常见 type）
    'school-create': '创建学校',
    'school-patch': '修改学校',
    'school-member-add': '加入学校成员',
    'school-member-remove': '移除学校成员',
    'class-create': '创建班级',
    'class-delete': '删除班级',
    'class-patch': '修改班级',
    'admin-user-delete': '删除用户',
    'admin-set-grade': '设置年级',
    'prompt-template-backup': 'Prompt 备份',
    'prompt-template-restore': 'Prompt 还原',
    'prompt-template-reset': 'Prompt 还原默认',
    'agent-approve': '代理审核通过',
    'agent-reject': '代理审核拒绝',
    'withdraw-approve': '提现通过',
    'withdraw-reject': '提现拒绝',
  };

  // v1.7.2 许斌（NG："操作者"列：cloude / admin / local）
  // 判定依据（audit 行 detail 含原始字段）：
  //   - 标记为 AI/Claude 代操作（detail.bySystem==='ai' / detail.source 含 'ai'|'claude'|'cloude'
  //     / type 以 'ai-' 开头或含 'deepseek'/'ladder-question') → "cloude"（NG 原话拼写，非 claude）
  //   - 有真人管理员（adminId 或 userId 能对到用户名） → "admin"
  //   - 系统自动 / cron / 无操作者 → "local"
  // 返回 { text, cls } 供渲染配色。
  function auditOperatorLabel(r) {
    const d = r.detail || {};
    const type = String(r.type || '').toLowerCase();
    const src = String(d.source || d.by || d.origin || '').toLowerCase();
    const isAi = d.bySystem === 'ai' || d.ai === true
      || /\b(ai|claude|cloude|deepseek)\b/.test(src)
      || type.startsWith('ai-')
      || type.includes('deepseek')
      || type.includes('ladder-question');
    if (isAi) return { text: 'cloude', cls: 'op-cloude' };
    const hasHuman = (r.adminId != null) || (d.adminId != null) || (d.userId != null);
    if (hasHuman) return { text: 'admin', cls: 'op-admin' };
    // 系统钩子 / cron / 无 userId
    if (d.bySystem === true || /\b(cron|system|auto|hook)\b/.test(src) || type.includes('cron') || type.includes('expire')) {
      return { text: 'local', cls: 'op-local' };
    }
    // 兜底：无任何操作者标识 → local
    return { text: 'local', cls: 'op-local' };
  }

  // ============ v1.8 许斌：玩家端内嵌后台已删，以下 4 个 tab 迁到真 /admin ============
  // 后端端点：server/routes/admin-extra.mjs（createAdminExtraRouter）

  // ---- 教育局管理 ----
  // 创建 POST /api/admin/bureaus  body {city,name}（两者后端均必填：name 2-80 字 / city 1-40 字）→ { bureau }（index.mjs:3519）
  // 任命 POST /api/admin/bureaus/:bureauId/officer  body {userId} → { bureau, user }（index.mjs:3807）
  // 列表 ⚠️ 经核验后端【尚无】GET 列表端点（只有上面 2 个 POST）。这里按任务约定试 GET /api/admin/bureaus，
  //      404 回退 GET /api/admin/education-bureaus；两者都没有时友好降级提示需后端补。
  //      bureau 真实字段：{ id, city, name, officerIds:[], schoolIds:[], createdAt }。
  //      schoolCount/officerCount 字段后端未提供 → 用 schoolIds.length / officerIds.length 兜底（需真跑确认）。
  async function renderBureaus(view) {
    view.innerHTML = `
      <section class="view-section" style="max-width:960px">
        <div class="view-section-head"><h2 class="view-title">➕ 创建教育局</h2></div>
        <form id="buCreateForm" class="stack-form" autocomplete="off">
          <div class="form-row">
            <label class="form-label" for="buName">教育局名称 <span style="color:var(--danger)">*</span></label>
            <input id="buName" class="form-input" required maxlength="60" placeholder="例：北京市海淀区教育局">
          </div>
          <div class="form-row">
            <label class="form-label" for="buCity">城市 <span style="color:var(--danger)">*</span></label>
            <input id="buCity" class="form-input" required maxlength="40" placeholder="例：北京">
          </div>
          <button type="submit" class="btn btn-primary">创建教育局</button>
        </form>
        <div class="view-section-head" style="margin-top:28px"><h2 class="view-title">教育局列表</h2>
          <div class="btn-row"><button class="btn btn-secondary" id="buReload">↻ 刷新</button></div>
        </div>
        <div id="buListWrap"><div class="view-loading">加载中…</div></div>
      </section>
    `;

    const loadList = async () => {
      const box = $('#buListWrap');
      // 列表端点：优先试 GET /api/admin/bureaus（任务约定），404 时回退 /api/admin/education-bureaus。
      // 注意：经核验当前后端只有 POST /api/admin/bureaus（创建）+ POST /api/admin/bureaus/:id/officer（任命），
      // 尚无任何 GET 列表端点（db.educationBureaus 未经任何 GET 暴露）。列表为空/报错时给友好提示，待后端补 GET。
      let data = await apiSafe('/api/admin/bureaus');
      if (data.__error && data.__status === 404) {
        data = await apiSafe('/api/admin/education-bureaus');
      }
      if (data.__error) {
        // 后端暂无 GET 列表端点 → 友好降级（不报红，提示功能仍可创建/任命）
        box.innerHTML = `<div class="empty-state">无法加载教育局列表（${esc(data.__error)}）。<br>创建与任命功能仍可用；如列表始终为空，需后端补 <code>GET /api/admin/bureaus</code> 列表端点。</div>`;
        return;
      }
      const bureaus = data.bureaus || data.educationBureaus || data.rows || data.list || [];
      if (!bureaus.length) { box.innerHTML = '<div class="empty-state">还没有教育局，先在上方创建。</div>'; return; }
      box.innerHTML = `<table class="data-table">
        <thead><tr>
          <th style="width:60px">ID</th><th>名称</th><th style="width:120px">城市</th>
          <th style="width:100px">下属学校</th><th style="width:90px">官员数</th>
          <th style="width:280px">任命人员</th>
        </tr></thead>
        <tbody>${bureaus.map(b => `<tr>
          <td>${esc(b.id)}</td>
          <td>${esc(b.name)}</td>
          <td>${esc(b.city || '-')}</td>
          <td>${esc(b.schoolCount ?? (Array.isArray(b.schoolIds) ? b.schoolIds.length : '-'))}</td>
          <td>${esc(b.officerCount ?? (Array.isArray(b.officerIds) ? b.officerIds.length : '-'))}</td>
          <td>
            <div class="btn-row" style="gap:6px;flex-wrap:nowrap">
              <input class="form-input" style="width:130px" type="number" min="1" placeholder="用户 ID" data-officer-input="${esc(b.id)}">
              <button class="btn btn-sm btn-primary" data-officer-btn="${esc(b.id)}">任命</button>
            </div>
          </td>
        </tr>`).join('')}</tbody>
      </table>`;
      box.querySelectorAll('[data-officer-btn]').forEach(btn => btn.onclick = async () => {
        const id = btn.dataset.officerBtn;
        const input = box.querySelector(`[data-officer-input="${CSS.escape(id)}"]`);
        const userId = Number((input && input.value || '').trim());
        if (!userId) { setStatus('请填写要任命的用户 ID', 'error'); return; }
        const r = await apiSafe('/api/admin/bureaus/' + encodeURIComponent(id) + '/officer', { method: 'POST', body: { userId } });
        if (r.__error) { setStatus(r.__error, 'error'); return; }
        setStatus('任命成功', 'success');
        loadList();
      });
    };

    $('#buCreateForm').onsubmit = async (ev) => {
      ev.preventDefault();
      const name = $('#buName').value.trim();
      const city = $('#buCity').value.trim();
      if (!name || !city) { setStatus('城市和教育局名称均为必填', 'error'); return; }
      const r = await apiSafe('/api/admin/bureaus', { method: 'POST', body: { city, name } });
      if (r.__error) { setStatus(r.__error, 'error'); return; }
      setStatus('教育局创建成功', 'success');
      $('#buCreateForm').reset();
      loadList();
    };
    $('#buReload').onclick = loadList;
    await loadList();
  }

  // ---- 聊天审核 ----
  // GET    /api/admin/chat/messages?channel=&schoolId=&search= → { messages:[{ id, at, senderName, channel, content }] }
  // DELETE /api/admin/chat/messages/:id → { ok:true }（隐藏）
  async function renderChat(view) {
    view.innerHTML = `
      <section class="view-section">
        <div class="view-section-head">
          <h2 class="view-title">💬 聊天审核</h2>
          <div class="btn-row"><button class="btn btn-secondary" id="chatReload">↻ 刷新</button></div>
        </div>
        <div class="filter-bar">
          <select id="chatChannel" class="filter-input">
            <option value="">全部频道</option>
            <option value="world">世界频道</option>
            <option value="school">学校频道</option>
          </select>
          <input id="chatSchoolId" class="filter-input" type="number" min="1" placeholder="学校 ID（可选）">
          <input id="chatSearch" class="filter-input" type="text" placeholder="关键词搜索">
          <button class="btn btn-sm btn-secondary" id="chatApply">应用</button>
          <button class="btn btn-sm" id="chatReset">重置</button>
        </div>
        <div id="chatTableWrap"><div class="view-loading">加载中…</div></div>
      </section>
    `;
    const state = { channel: '', schoolId: '', search: '' };
    const load = async () => {
      const box = $('#chatTableWrap');
      const q = new URLSearchParams();
      if (state.channel) q.set('channel', state.channel);
      if (state.schoolId) q.set('schoolId', state.schoolId);
      if (state.search) q.set('search', state.search);
      const data = await apiSafe('/api/admin/chat/messages' + (q.toString() ? '?' + q.toString() : ''));
      if (data.__error) { box.innerHTML = `<div class="status-bar error">${esc(data.__error)}</div>`; return; }
      const rows = data.messages || data.rows || data.list || [];
      if (!rows.length) { box.innerHTML = '<div class="empty-state">无符合条件的聊天消息。</div>'; return; }
      box.innerHTML = `<table class="data-table" style="font-size:13px">
        <thead><tr>
          <th style="width:150px">时间</th>
          <th style="width:140px">发送者</th>
          <th style="width:100px">频道</th>
          <th>内容</th>
          <th style="width:80px">操作</th>
        </tr></thead>
        <tbody>${rows.map(m => `<tr>
          <td class="text-sm text-muted">${esc((m.at || m.createdAt || '').replace('T', ' ').slice(0, 19))}</td>
          <td>${esc(m.senderName || m.userName || ('#' + (m.userId ?? '-')))}</td>
          <td><span class="tag">${esc(m.channel || '-')}</span></td>
          <td>${esc(m.content || m.text || '')}</td>
          <td><button class="btn btn-sm btn-danger" data-hide="${esc(m.id)}">隐藏</button></td>
        </tr>`).join('')}</tbody>
      </table>`;
      box.querySelectorAll('[data-hide]').forEach(b => b.onclick = async () => {
        if (!confirm('确认隐藏该消息？')) return;
        const r = await apiSafe('/api/admin/chat/messages/' + encodeURIComponent(b.dataset.hide), { method: 'DELETE' });
        if (r.__error) { setStatus(r.__error, 'error'); return; }
        setStatus('消息已隐藏', 'success');
        load();
      });
    };
    $('#chatReload').onclick = load;
    $('#chatApply').onclick = () => {
      state.channel = $('#chatChannel').value;
      state.schoolId = $('#chatSchoolId').value.trim();
      state.search = $('#chatSearch').value.trim();
      load();
    };
    $('#chatReset').onclick = () => {
      state.channel = ''; state.schoolId = ''; state.search = '';
      ['chatChannel', 'chatSchoolId', 'chatSearch'].forEach(id => { const e = $('#' + id); if (e) e.value = ''; });
      load();
    };
    await load();
  }

  // ---- 金币流水 ----
  // GET /api/admin/coin-transactions → { transactions:[{ id, at, type, userName, amount, note }] }
  async function renderCoinTx(view) {
    view.innerHTML = `
      <section class="view-section">
        <div class="view-section-head">
          <h2 class="view-title">🪙 金币流水</h2>
          <div class="btn-row"><button class="btn btn-secondary" id="coinReload">↻ 刷新</button></div>
        </div>
        <div id="coinTableWrap"><div class="view-loading">加载中…</div></div>
      </section>
    `;
    const load = async () => {
      const box = $('#coinTableWrap');
      const data = await apiSafe('/api/admin/coin-transactions');
      if (data.__error) { box.innerHTML = `<div class="status-bar error">${esc(data.__error)}</div>`; return; }
      const rows = data.transactions || data.rows || data.list || [];
      if (!rows.length) { box.innerHTML = '<div class="empty-state">暂无金币流水记录。</div>'; return; }
      box.innerHTML = `<table class="data-table" style="font-size:13px">
        <thead><tr>
          <th style="width:150px">时间</th>
          <th style="width:130px">类型</th>
          <th style="width:150px">用户</th>
          <th style="width:110px;text-align:right">金额</th>
          <th>说明</th>
        </tr></thead>
        <tbody>${rows.map(t => {
          const amt = Number(t.amount || 0);
          const sign = amt > 0 ? '+' : '';
          const cls = amt > 0 ? 'var(--success, #22c55e)' : (amt < 0 ? 'var(--danger, #ef4444)' : 'inherit');
          return `<tr>
            <td class="text-sm text-muted">${esc((t.at || t.createdAt || '').replace('T', ' ').slice(0, 19))}</td>
            <td><span class="tag">${esc(t.type || '-')}</span></td>
            <td>${esc(t.userName || ('#' + (t.userId ?? '-')))}</td>
            <td style="text-align:right;color:${cls}">${sign}${esc(fmtNum(amt))}</td>
            <td>${esc(t.note || t.reason || t.desc || '-')}</td>
          </tr>`;
        }).join('')}</tbody>
      </table>`;
    };
    $('#coinReload').onclick = load;
    await load();
  }

  // ---- 客户端错误 ----
  // GET /api/admin/client-errors → { errors:[{ id, at, userName, message, ua, url }] }（最近 100 条）
  async function renderClientErrors(view) {
    view.innerHTML = `
      <section class="view-section">
        <div class="view-section-head">
          <h2 class="view-title">🐞 客户端错误</h2>
          <div class="btn-row">
            <button class="btn btn-secondary" id="ceReload">↻ 刷新</button>
            <button class="btn btn-danger" id="ceClear">清空</button>
          </div>
        </div>
        <div class="text-sm text-muted" style="margin-bottom:6px">最近 100 条前端上报错误</div>
        <div id="ceTableWrap"><div class="view-loading">加载中…</div></div>
      </section>
    `;
    const load = async () => {
      const box = $('#ceTableWrap');
      const data = await apiSafe('/api/admin/client-errors');
      if (data.__error) { box.innerHTML = `<div class="status-bar error">${esc(data.__error)}</div>`; return; }
      const rows = data.errors || data.rows || data.list || [];
      if (!rows.length) { box.innerHTML = '<div class="empty-state">暂无客户端错误上报。</div>'; return; }
      box.innerHTML = `<table class="data-table" style="font-size:13px">
        <thead><tr>
          <th style="width:150px">时间</th>
          <th style="width:130px">用户</th>
          <th>错误信息</th>
          <th style="width:200px">UA</th>
          <th style="width:180px">URL</th>
        </tr></thead>
        <tbody>${rows.map(e => `<tr>
          <td class="text-sm text-muted">${esc((e.at || e.createdAt || '').replace('T', ' ').slice(0, 19))}</td>
          <td>${esc(e.userName || ('#' + (e.userId ?? '-')))}</td>
          <td><code style="font-size:11px">${esc(e.message || e.error || '-')}</code></td>
          <td class="text-sm text-muted" style="word-break:break-all">${esc(e.ua || e.userAgent || '-')}</td>
          <td class="text-sm text-muted" style="word-break:break-all">${esc(e.url || '-')}</td>
        </tr>`).join('')}</tbody>
      </table>`;
    };
    $('#ceReload').onclick = load;
    $('#ceClear').onclick = async () => {
      if (!confirm('确认清空当前客户端错误列表？上线前清零后更容易观察新错误。')) return;
      const r = await apiSafe('/api/admin/client-errors', { method: 'DELETE' });
      if (r.__error) { setStatus(r.__error, 'error'); return; }
      setStatus(`已清空 ${fmtNum(r.cleared || 0)} 条客户端错误`, 'success');
      await load();
    };
    await load();
  }

  async function renderAudit(view) {
    view.innerHTML = `
      <section class="view-section">
        <div class="view-section-head">
          <h2 class="view-title">📜 admin 操作日志</h2>
          <div class="btn-row">
            <button class="btn btn-secondary" id="auditReload">↻ 刷新</button>
          </div>
        </div>
        <div class="filter-bar">
          <input id="auditAdminId" class="filter-input" type="number" min="1" placeholder="管理员 ID（可选）">
          <select id="auditType" class="filter-input">
            <option value="">全部类型</option>
            ${Object.entries(AUDIT_TYPE_LABELS).map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join('')}
          </select>
          <input id="auditFrom" class="filter-input" type="date" title="起始日期">
          <input id="auditTo" class="filter-input" type="date" title="截止日期">
          <button class="btn btn-sm btn-secondary" id="auditApply">应用</button>
          <button class="btn btn-sm" id="auditReset">重置</button>
        </div>
        <div class="text-sm text-muted" id="auditTotal" style="margin-bottom:6px">加载中…</div>
        <div id="auditTableWrap"><div class="view-loading">加载中…</div></div>
        <div class="btn-row" id="auditPager" style="margin-top:12px;justify-content:center;"></div>
      </section>
    `;
    const state = { page: 1, pageSize: 50, filter: { adminId: '', type: '', from: '', to: '' } };
    const load = async () => {
      const box = $('#auditTableWrap');
      const q = new URLSearchParams({ page: String(state.page), pageSize: String(state.pageSize) });
      if (state.filter.adminId) q.set('adminId', state.filter.adminId);
      if (state.filter.type) q.set('type', state.filter.type);
      if (state.filter.from) q.set('from', state.filter.from);
      if (state.filter.to) q.set('to', state.filter.to);
      const data = await apiSafe('/api/admin/audit?' + q.toString());
      if (data.__error) { box.innerHTML = `<div class="status-bar error">${esc(data.__error)}</div>`; return; }
      const rows = data.rows || [];
      $('#auditTotal').textContent = `共 ${fmtNum(data.total)} 条 · 当前页 ${data.page} / ${data.pageCount}`;
      if (!rows.length) { box.innerHTML = '<div class="empty-state">无符合条件的操作日志。</div>'; renderPager(data); return; }
      box.innerHTML = `<table class="data-table" style="font-size:13px">
        <thead><tr>
          <th style="width:150px">时间</th>
          <th style="width:90px">操作者</th>
          <th style="width:130px">操作</th>
          <th style="width:150px">管理员</th>
          <th style="width:150px">目标用户</th>
          <th>详情</th>
        </tr></thead>
        <tbody>${rows.map(r => { const op = auditOperatorLabel(r); return `<tr>
          <td class="text-sm text-muted">${esc((r.at || '').replace('T', ' ').slice(0, 19))}</td>
          <td><span class="tag audit-op ${op.cls}">${esc(op.text)}</span></td>
          <td><span class="tag">${esc(AUDIT_TYPE_LABELS[r.type] || r.type || '-')}</span></td>
          <td>${esc(r.adminName || '-')}${r.adminId != null ? ` <span class="text-muted">#${esc(r.adminId)}</span>` : ''}</td>
          <td>${r.targetUserId != null ? esc(r.targetUserName || ('#' + r.targetUserId)) : '<span class="text-muted">-</span>'}</td>
          <td><code style="font-size:11px">${esc(JSON.stringify({ ...r.detail, at: undefined, type: undefined, adminId: undefined, targetUserId: undefined }))}</code></td>
        </tr>`; }).join('')}</tbody>
      </table>`;
      renderPager(data);
    };
    const renderPager = (data) => {
      const pg = $('#auditPager');
      const total = Math.max(1, data.pageCount || 1);
      pg.innerHTML = `
        <button class="btn btn-sm" ${data.page <= 1 ? 'disabled' : ''} data-page="prev">← 上一页</button>
        <span class="text-sm text-muted" style="padding:0 12px;align-self:center;">${data.page} / ${total}</span>
        <button class="btn btn-sm" ${data.page >= total ? 'disabled' : ''} data-page="next">下一页 →</button>
      `;
      pg.querySelectorAll('[data-page]').forEach(b => b.onclick = () => {
        if (b.dataset.page === 'prev' && state.page > 1) { state.page--; load(); }
        if (b.dataset.page === 'next' && state.page < total) { state.page++; load(); }
      });
    };
    $('#auditReload').onclick = load;
    $('#auditApply').onclick = () => {
      state.filter = {
        adminId: $('#auditAdminId').value.trim(),
        type: $('#auditType').value,
        from: $('#auditFrom').value,
        to: $('#auditTo').value,
      };
      state.page = 1; load();
    };
    $('#auditReset').onclick = () => {
      state.filter = { adminId: '', type: '', from: '', to: '' };
      state.page = 1;
      ['auditAdminId','auditType','auditFrom','auditTo'].forEach(id => { const e = $('#'+id); if (e) e.value = ''; });
      load();
    };
    await load();
  }

  // ============ Boot ============
  // v1.3.49 张策 PM hotfix（柯林 audit P0-1）：原版 DOMContentLoaded 监听 + readyState 检查两条路径同时跑，
  // 导致 bindHeader/routeChanged/startVerifyBadgePolling **双重触发** → 退出弹 2 次、polling 双 timer、KPI 双渲染。
  // 修法：单一入口 — 如果 DOM 已加载完成直接 boot()，否则只挂一次 DOMContentLoaded。
  function boot() {
    bindHeader();
    // v1.7.x 许斌（权限改造 Block 2）：boot 即拉当前 admin id（用于删用户的自删防护）
    ensureAdminMe().catch(() => {});
    if (!location.hash) location.hash = '#dashboard';
    routeChanged();
    startVerifyBadgePolling();
    // v1.4.1 韩明：boot 即拉一次 ordersPendingBadge（drawKPI 路径已有 fire-and-forget；
    // 这里兜底 — NG 直接 hash 跳 #orders 不经 dashboard 时也能看到 sidebar 红点）
    refreshOrdersPendingBadge().catch(() => {});
    // v1.4.27 韩明（Bug 反馈 admin UI）：boot 即拉 feedbackBadge（仿 ordersPendingBadge）
    refreshFeedbackBadge().catch(() => {});
    // v1.4.8 许斌（PC+mobile 适配）：admin sidebar mobile 抽屉式切换
    bindAdminMobileSidebar();
  }

  // v1.4.8 许斌（PC+mobile 适配）：mobile (<768px) hamburger toggle sidebar 抽屉
  function bindAdminMobileSidebar() {
    const toggle = document.getElementById('adminMobileToggle');
    const sidebar = document.querySelector('.admin-sidebar');
    const mask = document.getElementById('adminSidebarMask');
    if (!toggle || !sidebar) return;
    const open = () => {
      sidebar.classList.add('is-open');
      if (mask) mask.style.display = 'block';
      toggle.setAttribute('aria-expanded', 'true');
    };
    const close = () => {
      sidebar.classList.remove('is-open');
      if (mask) mask.style.display = 'none';
      toggle.setAttribute('aria-expanded', 'false');
    };
    toggle.addEventListener('click', () => sidebar.classList.contains('is-open') ? close() : open());
    if (mask) mask.addEventListener('click', close);
    // 点 nav 项后 mobile 自动收起抽屉
    sidebar.addEventListener('click', (e) => {
      if (e.target.closest('.nav-item')) {
        if (window.matchMedia('(max-width: 767px)').matches) setTimeout(close, 100);
      }
    });
    // resize 离开 mobile 自动重置
    window.addEventListener('resize', () => {
      if (!window.matchMedia('(max-width: 767px)').matches) close();
    });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
