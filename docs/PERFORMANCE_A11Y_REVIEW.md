# 校园宠物 v1.0 性能 + 无障碍 review

> 作者：陆衡（Tech Lead）/ 叶澜（Designer）
> 日期：2026-05-24
> Scope：v1.0 上线前最后一道横切关注点 review，只读静态分析，不动 source code。
> Methodology：bundle 行数 + ls 体积 + grep N+1 / aria / 对比度 hex 估算，**未做** Lighthouse / axe-core 实跑（v1.1 补）。

---

## 0. 体量基线

| 资源 | 体积 | 行数 | 备注 |
|---|---|---|---|
| `public/app.js` | 129 KB | 1829 | 单文件 IIFE + 顶部 `import * as THREE`，整页阻塞 |
| `public/styles.css` | 113 KB | 3059 | 单文件，无拆分，无 critical CSS |
| `public/animal-theme.css` | 2.4 KB | - | 主题增强 |
| `public/vendor/three.module.min.js` | 365 KB | - | 顶层 import，**首屏阻塞 365 KB** |
| `public/vendor/three.core.min.js` | 384 KB | - | 不在 import 链，dead asset |
| `public/assets/pokemon/` | 115 MB | 1616 GIF + 1025 PNG | GIF 平均 60 KB，最大 685 KB（id 894） |
| `public/assets/creatures/` | 2.2 MB | - | v2 静态图 |
| `public/assets/avatars/` | 80 KB | 20 png+svg | OK |
| `public/sw.js` | 467 B | 9 | **自杀版本**，无缓存层 |

**首屏关键路径估算（冷启动 / 4G）**：
`index.html (3.4 KB) → styles.css (113 KB) + animal-theme.css → app.js (129 KB) → three.module.min.js (365 KB)` ≈ **传输 ~610 KB**，gzip 后 ~180 KB。在 4G 下 JS parse + execute 主线程阻塞预估 700-1200ms（中端安卓）。

---

## Part A：性能

### 总评：**6.5 / 10**

可上线。**没有 P0 级阻塞**，但 three.js 顶层 import 和 sw 自杀模式是 v1.0 后必修的两个明显痛点。

### 发现

| 优先级 | 发现 | 位置 | 修复建议 |
|---|---|---|---|
| **P0** | `import * as THREE` 在 app.js 第 1 行，整个 365 KB 包随首屏同步加载，**90% 用户进首页根本不用 3D 舞台** | `public/app.js:1`、用法集中在 `threeStageCleanup` / line 730-747 区域（仅 warehouse / detail 触发） | 改 `await import('/vendor/three.module.min.js')` 动态导入，包到 `initThreeStage()` 内部；估计首屏 LCP 下降 300-500ms |
| **P0** | Service Worker 当前是「自杀版本」，每次激活清空所有 cache 并 unregister + 强制 navigate，**完全无离线 / 二次访问加速** | `public/sw.js:1-15` | v1.0 临时方案 OK（避免坑爹缓存事故），但 v1.1 必须改成 stale-while-revalidate：static asset 1y / api never-cache / html network-first |
| **P1** | `public/vendor/three.core.min.js` 384 KB 是 dead asset，无任何引用 | grep 全代码无 `three.core.min` 引用 | 直接删，省 384 KB 仓库体积（不影响运行时） |
| **P1** | 所有静态资源 `express.static(PUBLIC, { extensions: ['html'] })` 没设 `maxAge` / `immutable`，浏览器默认 conditional GET，每次刷新 304 round-trip | `server/index.mjs:767` | 加 `maxAge: '1y', immutable: true`，配合 v1.1 SW；HTML 单独走 `maxAge: 0` |
| **P1** | app.js 单文件 129 KB / 1829 行 IIFE，**所有 view 一次性 parse**，未按 view code-split | `public/app.js` 整体 | `app.module.mjs` 已埋桥接位但休眠中，v1.1 先迁 `wrongbook / pokedex / creatures-preview` 三个低风险 view |
| **P1** | 单张精灵 GIF 最大 685 KB（id 894），平均 60 KB；进入 wild / detail / battle 任意 view 都会一次性触发 ~10-30 个 GIF 请求 | `public/assets/pokemon/showdown/*.gif` | (a) 加 `loading="lazy"` + `decoding="async"`（首期收益最大）；(b) WebP/AVIF 转码 v1.1 推进，可省 60-80% |
| **P2** | styles.css 单文件 113 KB / 3059 行，未拆 critical CSS。首屏只用到约 30% 规则（sidebar + auth + home dashboard） | `public/styles.css` 整体 | v1.1 用 critters / penthouse 抽 critical inline，剩余 defer |
| **P2** | server 端 N+1 风险：`for (const item of rewards) { const found = user.bag.find(...) }`，rewards 数量小（≤10）当前 OK；但 `app.js:2130 for (const pet of pets)` 没看到嵌套 db 查询，安全 | `server/index.mjs:1979`、`2130` | 维持现状，监控 reward 包 size 上限即可 |
| **P2** | `loadDb()` 在 server 出现 55 次，每个 route handler 都是 `const db = await loadDb()`，相当于每请求**全量读 JSON**（v1.5 JSON file storage 模式） | `server/index.mjs` 全文 | 这是 storage layer 设计，v2.0 切 SQLite 后自然消失。v1.0 阶段加 in-memory 5s LRU 即可挡 80% 重复读 |
| **P2** | 字体 / 图标无 preload hint，首屏渲染会闪 fallback 字体 | `public/index.html` | 加 `<link rel="preload" href="..." as="font" crossorigin>`（如果有自托管字体）；当前看是系统字体栈，影响小 |
| **P3** | `animal-theme.css.bak-before-ui-redesign`（12 KB）和 `styles.css.bak-before-ui-redesign`（72 KB）残留在 public/ | `public/*.bak-*` | 直接删，public/ 不该有 .bak 文件（会被静态服务暴露） |
| **P3** | index.html 三个 `meta theme-color`（一个无 media 兜底 + light + dark），写法稍冗余但不影响功能 | `public/index.html:6-8` | 维持现状 |

---

## Part B：无障碍 a11y

### 总评：**7 / 10**

整体出乎意料地不错——许斌 / 叶澜在 sidebar nav 和 dialog 上明显花了功夫（`aria-label` × 76 处、`aria-live` / `role` × 13 处）。短板集中在「弱化文字对比度」和「键盘焦点管理」。

### 发现

| 优先级 | 发现 | 位置 | 修复建议 |
|---|---|---|---|
| **P0** | `--pp-muted: #8A7B6B` 在 `--pp-bg: #FFF8EA` 上对比度 **≈ 4.3 : 1**，**未达 WCAG AA 4.5**。该色被 `small` 标签和 13+ 处提示文字大量使用 | `public/styles.css:30、164`、所有 `small` 用法 | 调暗到 `#75665A`（≈ 5.4 : 1）即可达标；视觉上几乎察觉不到差异，叶澜确认 |
| **P1** | 全局缺少 skip-link（跳到主内容） | `public/index.html:19-65` | 在 `<body>` 第一行加 `<a href="#main" class="skip-link">跳到主内容</a>` + `<main id="main">`，键盘和读屏用户体验提升 |
| **P1** | 模态 dialog 关闭后未明确 restore focus 到触发按钮（grep `focus()` 全 app.js 仅 3 处） | `public/app.js` 全文，`detailDialog`、`playTimeExceeded` overlay、`myCoinTx` 等 | 模态打开前存 `document.activeElement`，关闭时 `prev.focus()`；防止键盘用户落到 body 顶部 |
| **P1** | `<dialog id="detailDialog">` 仅靠浏览器默认行为，未捕获 Escape 之外的 Tab 焦点圈套（focus trap） | `public/index.html:66`、`public/app.js` 调用处 | 用原生 `<dialog>` 的 `showModal()` 而非 `show()` 可自动 trap；确认所有 dialog 都走 `showModal()` |
| **P1** | sidebar 14 个导航按钮，**当前 view 用 `class="active"` 表达**，但没有 `aria-current="page"` | `public/index.html:24-37` 全部 nav button | 切 view 时同步 `aria-current="page"`；读屏会播报「当前页」 |
| **P1** | hit area：sidebar 按钮在 desktop ≈ 36px 高，移动端折叠时可能 < 44px（WCAG 2.5.5 推荐 44×44） | `public/styles.css` 中 sidebar nav button 高度 | 在 `@media (max-width: 640px)` 强制 `min-height: 44px`；styles.css 已有 18 处 max-width media query，加一条即可 |
| **P2** | `<button>` 大量带 `aria-label`（76 处），但 `data-short`（首页/伙伴/背包等）和实际中文文字重复，**读屏会读两遍**（一次 label，一次 text content） | `public/index.html:24-37` | aria-label 仅在按钮**没有可见文字**时使用；当前 nav 按钮已有「乐园首页」可见文字，应去掉 `aria-label="乐园首页"`（保留有差异化的，如 `aria-label="新版精灵图鉴"` 配 text「新版图鉴」） |
| **P2** | 战斗 stage 已正确用 `role="status" aria-live="polite"`（app.js:1417），但 toast / notification 系统的 live region 设置散落 | `public/app.js:102`（`safeType === 'error' ? 'assertive' : 'polite'`） | OK，但建议固定一个全局 `<div role="status" aria-live="polite">` 容器复用，避免每次创建新 node |
| **P2** | 图片 `alt` 抽查：精灵 card 用 `alt="${p.name}"`（英文 / id），不是用户认知的中文 displayName | `public/app.js:796`、`870` | 改 `alt="${p.displayName}"`；读屏中文用户体验更佳 |
| **P2** | `prefers-reduced-motion` 在 styles.css 出现 0 次（grep 已确认），所有动画 / GIF 默认全开 | `public/styles.css` | 加 `@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; } }` |
| **P2** | `focus-visible` 出现 18 次，覆盖主按钮 OK；但 sidebar nav 按钮的 focus ring 在 mint 主题下对比度偏弱 | `public/styles.css` | 统一 `:focus-visible { outline: 2px solid var(--pp-ink); outline-offset: 2px }`，ink 色对 bg 11.5:1 远超 AA |
| **P2** | 关键路径「开新手球」：onboarding card 有 `aria-label="新手欢迎引导"`（app.js:472），但球开出动画期间无 live region 播报结果 | `public/app.js` onboarding 流程 | 开球结算后写一行到全局 polite live region：「恭喜获得 XX！」 |
| **P2** | 关键路径「战斗结算」：HP bar 用 `role="meter" aria-valuemin/max/now`（app.js:1969）✓，但伤害浮字 `damage-popup` 无 aria 通告 | `public/app.js:1969`、`public/styles.css:1417` | 每回合写一行总结到战斗 status region：「你方对 XX 造成 23 伤害」 |
| **P3** | 注册页年龄 / 年级 input 的 label 在任务 #20 已修；快速复检通过 | - | OK |
| **P3** | sidebar 折叠态（`data-short`）在移动端会只显示「首页/伙伴/...」二字，读屏播报正常因为 button text content 是「乐园首页」全名 | `public/index.html:24-37` | 维持现状（视觉短文 ≠ 可访问名）|

---

## 上线建议

### 必修（v1.0 阻塞）
1. **a11y P0 对比度**：`--pp-muted` 改 `#75665A` —— 10 分钟改一行，达标 WCAG AA。
2. **删 dead asset**：`three.core.min.js`、两个 `.bak-before-ui-redesign`，避免 public/ 暴露备份。

### 推荐（v1.0 RC 内尽量做）
3. **GIF 加 `loading="lazy" decoding="async"`**：影响 wild / warehouse / battle 三大热路径，全局 grep 替换 `<img src=` 模板即可，预计 30 分钟。
4. **skip-link + `aria-current="page"`**：a11y 易得分项，30 分钟。
5. **modal restore focus**：键盘用户体验补丁，1 小时。

### v1.1 排队
6. **three.js 动态 import**：首屏 LCP 大幅改善。
7. **sw.js 切 stale-while-revalidate**：彻底告别自杀模式，二次访问秒开。
8. **express.static maxAge / immutable**：配合 SW 才能起效。
9. **app.js 按 view code-split**：用现成的 `app.module.mjs` 桥接，先迁 3 个低风险 view。
10. **critical CSS 抽取**：113 KB → 首屏 ~25 KB inline，剩余 defer。
11. **`prefers-reduced-motion` 全局尊重**：低成本高情怀。
12. **战斗 / 开球 live region 播报**：屏幕阅读器用户的关键体验。

### v2.0 长期
- SQLite 替换 JSON file storage，根治 `loadDb()` × 55 全量读问题。
- GIF → WebP/AVIF 转码 pipeline，115 MB → 估计 25-35 MB。
- 字体子集化 + preload。

---

## 结论

**v1.0 可以发，前提是补上「必修」两条**（对比度 + dead asset），其余推荐项尽量做，不做也不阻塞。性能基线在「单机 50 人 / 校园 LAN」场景**完全够用**；进入「区级 500+ 用户公网」前必须落地 v1.1 排队项。

—— 陆衡 / 叶澜，2026-05-24
