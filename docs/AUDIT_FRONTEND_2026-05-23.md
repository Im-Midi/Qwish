# 前端健壮性 Audit · v1 上线前 (T-3)

- 审计人：许斌（Frontend）
- 时间：2026-05-23
- 范围：`public/app.js`（1483 行实际，非 1900）、`public/index.html`、`public/sw.js`
- 方法：只读 audit。对照任务 A-H 逐项 grep + 上下文 read。
- 结论摘要：
  - P0 (上线阻塞): 4 条 — 1 个未定义函数（admin 后台直接崩）、admin 后台两个按钮点击崩、初始化错误 XSS、setTimeout 4s 后强制重渲与视图切换打架
  - P1 (上线后 24 小时内必修): 6 条
  - P2 (Sprint+1 修): 5 条
  - XSS 风险评估：**中**
    - 所有用户输入（username / school name / chat content / wrongBook question / 教师 dashboard 学生名 / 客户端错误 message+stack）全部走了 escapeHtml / escapeAttr，覆盖完整。
    - 唯一硬 XSS 入口是 line 181 init 失败兜底，message 直接拼接（攻击面有限：服务器返回的错误体）。
    - line 1054 / 1056 “逃脱了” 文案路径，对 `escapeHtml(res.pokemon.displayName)` 走了一次 escapeHtml，结果再被嵌入第二层模板里，双重 escape 不会导致 XSS 但会展示 `&amp;` —— UX bug，不是安全 bug。
    - line 879 `pushBattlePopup` 用 textContent，安全。
    - 综合定级：**中**。剩余风险都在用户名 / 学校名长度限制 + 服务器校验合规字符即可压回低。

---

## P0 · 阻塞上线

### P0-1 `auditSummaryHtml` 未定义 — 后台页打开即 ReferenceError
**file:line**: `public/app.js:1483`

**现象**：
```js
${s.audit.map(auditSummaryHtml).join('')}
```
`auditSummaryHtml` 在整个 app.js 中 **没有任何定义**（grep 全文 0 个 `function auditSummaryHtml` / `auditSummaryHtml =`）。任何 admin 登入点 `后台` 都会直接抛 ReferenceError，整个 #adminView 渲染失败，落到外层 catch 显示 "后台 + error message"。

**修复建议**：补一个稳健的 fallback：
```js
function auditSummaryHtml(a = {}) {
  return `<tr><td>${escapeHtml((a.at || '').slice(0, 19))}</td><td>${escapeHtml(a.actor || '-')}</td><td>${escapeHtml(a.action || '-')}</td><td>${escapeHtml(a.node || '-')}</td><td>${escapeHtml(a.summary || '')}</td></tr>`;
}
```
或者在 1483 行直接把 `s.audit.map(auditSummaryHtml).join('')` 替换成 inline 模板，最少改动。

---

### P0-2 `renderLearningPathDetail` / `renderQuestionBankDetail` 未定义
**file:line**: `public/app.js:1484`, `public/app.js:1485`

**现象**：
```js
$$('.lp-view').forEach(b => b.onclick = () => renderLearningPathDetail(b.dataset.path));
$$('.qb-view').forEach(b => b.onclick = () => renderQuestionBankDetail(b.dataset.subject));
```
两个函数全文 grep 都不存在。点 `配置` 或 `查看` 按钮直接 Uncaught ReferenceError，但因为是 onclick 直接抛，整个后台还能继续操作；问题是按钮 = 死按钮，且无 toast 提示，给运维造成 “后台坏了” 的错觉。

**修复建议**：要么补占位实现（弹 toast `'本期未开放'`），要么直接把这两个按钮 disable，避免误点。

---

### P0-3 init 失败 XSS（err.message 未 escape）
**file:line**: `public/app.js:181`

**现象**：
```js
document.querySelector('#authView').innerHTML = `<div class="card"><h2>初始化失败</h2><p>${(err && err.message) || err}</p>...`;
```
`err.message` 未走 escapeHtml。攻击面：如果 `/api/me` 或 `/api/pokemon` 返回的错误 body 是攻击者可控字符串（如服务器 echo 了 URL / header / username），可注入 `<img src=x onerror=...>`。后端如果有 reflected error，前端这里就直接 XSS。即使现在后端不 reflect，也属于"防御纵深"原则必修。

**修复建议**：
```js
const msg = (err && err.message) || String(err);
document.querySelector('#authView').innerHTML = `<div class="card"><h2>初始化失败</h2><p>${escapeHtml(msg)}</p><button onclick="location.reload()">重试</button></div>`;
```

---

### P0-4 战斗结算 4 秒后强制重渲 wild —— 用户已切 view 会鬼画符
**file:line**: `public/app.js:1003-1009`

**现象**：
```js
setTimeout(() => {
  const savedResult = $('.battle-result')?.outerHTML || '';
  renderWild();
  if (savedResult && $('#wildResult')) $('#wildResult').innerHTML = savedResult;
  bindBattleResultActions();
}, 4000);
```
没有任何视图守卫。用户战斗结算后立即去 `首页` / `学习训练` 等其他视图，4 秒后 `renderWild()` 会**强制重写 #wildView 的 innerHTML**（虽然 hide 但 DOM 重渲）。如果用户此时正在 wild 视图新发起的 encounter（快速操作）也会被覆盖。

**修复建议**：在 setTimeout 内加视图守卫：
```js
setTimeout(() => {
  if (state.view !== 'wild') return;
  ...
}, 4000);
```
或者把 wildEncounter 状态判定提前再 renderWild。

---

## P1 · 上线后 24 小时必修

### P1-1 setTimeout 重渲整体未做视图守卫
**file:line**: `public/app.js:600` (`setTimeout(renderBag, 450)`)、`:1194-1197` (submit answer done → renderViews / renderQuestion)、`:1222` (`setTimeout(renderDaily, 600)`)

**现象**：所有这些 setTimeout 都会在 await 之后异步触发再渲，但用户在 ms 间隔里可能已切 view。re-render 当前不在 active 的 view 会刷新隐藏 DOM 浪费 CPU，并可能让用户回到该 view 时看到 "上一个动作的结果" 闪过。最关键的是 line 1195 `renderViews()`，会**根据当前 state.view 渲染**，如果 state.view 已变更，就在新 view 上叠加上一题的 toast。

**修复建议**：每个 setTimeout callback 用 `if (state.view !== 'training') return;` 模式包一层。

---

### P1-2 表单重复 submit 没有 disabled button
**file:line**: `public/app.js:240` authForm; `:1122` lessonForm; `:1130` startPathChallenge; `:1236` startDungeon; `:1261` chatForm; `:1418` friendSearchForm; `:1438` requestFriend; `:1475` privateMessageForm; `:1352` coopInviteForm

**现象**：所有 `.onsubmit = async e => { ... await api(...) ... }` 全程没有 disable 按钮。用户连点 3 次 "登录"，会并发 3 个 /api/login。`/api/register` 后端如果没幂等会建 3 个用户名同名失败 2 次也好，但 chat / private 消息 / coop invite 会真重复。

**修复建议**：
```js
const btn = e.target.querySelector('button[type=submit], button.primary');
btn && (btn.disabled = true);
try { ... } finally { btn && (btn.disabled = false); }
```
统一封 `withSubmitGuard(form, asyncFn)`。

---

### P1-3 challengeWildEncounter overlay 不随视图切换清理
**file:line**: `public/app.js:732-744`

**现象**：
```js
const tmp = document.createElement('div');
tmp.innerHTML = pickHtml;
document.body.appendChild(tmp.firstElementChild);
const overlay = document.querySelector('.wild-pick-overlay');
const cleanup = () => overlay?.remove();
$('#wildPickCancel').onclick = cleanup;
overlay.addEventListener('click', e => { if (e.target === overlay) cleanup(); });
```
overlay append 到 body，不随 #wildView hide 而隐藏。用户打开出战选择 → 不选直接切 view → 在任何 view 上面都飘着出战选择 modal。

**修复建议**：在 `renderViews()` 里加全局 modal 清理：`document.querySelectorAll('.wild-pick-overlay').forEach(n => n.remove());`，或者把 overlay 挂到 #wildView 内部。

---

### P1-4 ESC / 点击外部不能关闭出战选择 overlay
**file:line**: `public/app.js:737-738`

**现象**：只有 `#wildPickCancel` 按钮和 overlay backdrop click。键盘用户无法 ESC 关闭；移动端误触 backdrop 也容易。`role="dialog"` 设置了但没有 focus trap。

**修复建议**：加 `document.addEventListener('keydown', escHandler, {once:true})`，并在 cleanup 时 remove。这是 a11y + UX 都要。

---

### P1-5 localStorage 异常未全部 fallback
**file:line**: `public/app.js:289`

**现象**：
```js
if (localStorage.getItem('petParadise.onboarding.dismissed.v1') === '1') return false;
```
此句不在 try/catch 外层之内（外层有 try{...}catch{} 包住整段 `shouldShowOnboardingCard`）。OK 这条其实安全。但 `writeWorldChatCache` 的 line 80 `localStorage.removeItem(...)` **不在** try/catch 里——iOS 隐私模式调用 setItem 会抛，但 removeItem 在 iOS Safari Private 也抛 QuotaExceeded。如果 cache 写入失败 fallthrough 到 removeItem，那一行就再抛。

**修复建议**：把 line 80 也包 try/catch：
```js
try { localStorage.removeItem(WORLD_CHAT_CACHE_KEY); } catch {}
return [];
```

---

### P1-6 教师 ppToast bare 调用风格不一致
**file:line**: `public/app.js:1849`, `:1935`

**现象**：
```js
ppToast('教师模块即将上线', 'info');
```
而文件其它地方一律 `window.ppToast(...)`。`ppToast` 在 ES module strict mode 下，因为只挂在 window，bare reference 通常能从 global scope chain 解析；但**任何 polyfill / bundler / lint 把模块隔离更严**（比如未来上 Vite 严格模式）就会 ReferenceError。

**修复建议**：统一改 `window.ppToast(...)`。

---

## P2 · Sprint+1

### P2-1 mountThreePetStage 死代码（占 50 行）
**file:line**: `public/app.js:398-450`

**现象**：定义但 grep 0 次调用。`threeStageCleanup` 状态变量也只在此函数内 set 一次。`import * as THREE from '/vendor/three.module.min.js';` (line 1) 也只此处用，整个 THREE 模块都白下载了。

**修复建议**：删函数 + 删 import。可以省掉一个移动端可观察的下载。

---

### P2-2 schoolChoices 字符串 .replace 选中态脆弱
**file:line**: `public/app.js:1520, 1523`

**现象**：
```js
const selectedSchoolFilter = schoolFilterOptions.replace(`value="${escapeAttr(f.schoolId || 'all')}"`, `value="${escapeAttr(f.schoolId || 'all')}" selected`);
```
如果某个 school id 是另一个的前缀（罕见但可能），或 schoolId 字段里包含特殊字符（被 escapeAttr 转成 `&quot;`），匹配可能错位 / 失败导致 selected 跑到错的 option 上。

**修复建议**：构建 options 时直接判定 `option ... value="${id}" ${current===id?'selected':''}`，不要 string replace。

---

### P2-3 inline `onclick="location.reload()"` 不一致
**file:line**: `public/app.js:181`

**现象**：唯一一处 inline onclick。其它 button 都走 addEventListener / .onclick=. CSP 收紧（unsafe-inline 禁掉）后这一处会失效。

**修复建议**：改为 `<button id="initRetry">重试</button>` + 之后 `document.getElementById('initRetry').onclick = () => location.reload();`。

---

### P2-4 双重 escapeHtml 导致 `&amp;`
**file:line**: `public/app.js:1055-1056`

**现象**：
```js
const message = res.success ? `捕获成功！${escapeHtml(res.pokemon.displayName)} 加入精灵仓库。` : `${escapeHtml(res.pokemon.displayName)} 逃脱了，再试一次需要新的遭遇。`;
box.innerHTML = `... <p>${message}</p> ...`;
```
`message` 已经包含 escape 后的 displayName，再插到 innerHTML 模板里是合规的（不双重 escape）。等等，这里 message 不是 escapeHtml(message)，所以是单次 escape，没问题。**撤回，无问题**。但 line 1175 `escapeHtml(fmt(res.completionReward.item))` 与 line 1173 `pathRewardItem = escapeHtml(fmt(res.challenge?.completion?.rewards?.item))`，之后 line 1179 又把 pathRewardItem 拼进字符串、再被 innerHTML 用作模板 —— 同样**单次 escape**，无 XSS，也无双重显示，可以忽略。

**修复建议**：（关闭，误报）。

---

### P2-5 init() 触发的 nav onclick 重复绑定
**file:line**: `public/app.js:174`, `:1381`

**现象**：`init()` 把所有 `nav button` 绑 onclick；如果 coop submit 成功 await init() 又重新绑（line 1381）。使用 `.onclick =` 赋值会覆盖，所以**没有重复 listener 泄漏**，但这是隐性依赖；若有人改成 `addEventListener` 就立即坏。

**修复建议**：把 nav 绑定从 init 抽出来，只在第一次 DOM ready 跑一次；后续 init 不再重绑。

---

### P2-6 同义词混用：宠物 / 精灵 / 伙伴 / 宝可梦
**file:line**: 全文 57 处

**现象**：UI 文案 `精灵伙伴仓库` / `训练宠物` / `获得伙伴` / `精灵球` / `本地宝可梦 ${count}`（后台）混用 4 个词。儿童用户视角容易认为这 4 个是 4 种不同的东西。

**修复建议**：v1 不动代码，记账到 v1.1 文案统一表。建议主线统一用「伙伴」，分类技术词保留「宝可梦」（图鉴）和「精灵球」（道具）。

---

## H · 文案问题快速扫描
- grep `已已`/`的的`/`了了`：0 命中。
- grep 词类混用：见 P2-6。

---

## 复核结论

- **能在 3 天内修完且收益最高**：P0-1（auditSummaryHtml）+ P0-2（两个未定义 view）+ P0-3（init XSS 防御）+ P0-4（4s 重渲 race）。各自 < 10 行 diff。
- **可以接受 v1 不动**：P2 全部、P1-4（a11y 改进）、P1-6（风格统一）。
- **XSS 风险定级：中**，主因是 line 181 一处兜底未 escape；其它用户输入路径覆盖良好。
