# v1.4.8 PC + mobile 响应式 audit（2026-05-26）

> 柯林（QA + 端到端）出品。本文不动业务代码，只 grep verify + 多设备 checklist。
> 范围：`public/styles.css`（用户端）+ `public/admin.css`（admin）+ `public/index.html`/`admin.html`（viewport meta）。

---

## 一、grep 全代码 media query 覆盖率

### styles.css（用户端）

| 类型 | 数值 | 出现次数 | 备注 |
|---|---|---|---|
| `@media (min-width)` | 1024 | 1 | v1.4.8 新增（桌面小屏） |
| `@media (min-width)` | 1280 | 1 | v1.4.8 新增（PC 大屏中央化） |
| `@media (max-width)` | 480 | 7 | v1.4.8 新增 1 + 老 6（按钮触摸/字号放大） |
| `@media (max-width)` | 600 | 2 | 老断点（chip/card） |
| `@media (max-width)` | 640 | 14 | 老断点（最密；nav/card/详情页） |
| `@media (max-width)` | 720 | 2 | 老断点（极少数 layout） |
| `@media (max-width)` | 767 | 1 | v1.4.8 新增（大手机/小平板，2 列 + iOS 16px） |
| `@media (max-width)` | 768 | 1 | 老断点（旧 mobile cut） |
| `@media (max-width)` | 820 | 3 | 老断点（小笔电） |
| `@media (max-width)` | 1023 | 1 | v1.4.8 新增（平板 2 列） |
| `@media (max-width)` | 1100 | 1 | 老断点（笔电中宽） |
| `@media (max-height) + landscape` | 480 | 1 | v1.4.8 新增（横屏 modal 95vh） |
| `prefers-reduced-motion` | reduce | 17 | 全断点覆盖 |
| `prefers-color-scheme` | dark | 0 | **缺失**（项目走 `body[data-theme="dark"]` 手动开关，非系统跟随） |

**v1.4.8 叶澜新增 5 断点位置**：line 6985-7049（用户端响应式重做块）
- 1280 min-width: line 6992
- 1024-1279 min-width+max-width: line 6999
- 1023 max-width: line 7005
- 767 max-width: line 7012
- 480 max-width: line 7029
- landscape (max-height:480) + (orientation:landscape): line 7045

verify: **5 个标准断点 + landscape 全部落实**。

### admin.css

| 类型 | 数值 | 出现次数 | 备注 |
|---|---|---|---|
| `@media (min-width)` | 1024 | 1 | v1.4.8 新增 |
| `@media (min-width)` | 1280 | 1 | v1.4.8 新增（中央化 1600px） |
| `@media (max-width)` | 480 | 2 | v1.4.8 新增 + 老 1 |
| `@media (max-width)` | 767 | 2 | v1.4.8 新增（抽屉 + sticky 首列） |
| `@media (max-width)` | 768 | 3 | 老断点 |
| `@media (max-width)` | 900 | 1 | 老断点 |
| `@media (max-width)` | 980 | 1 | 老断点 |
| `@media (max-width)` | 1023 | 2 | v1.4.8 新增（icon-only sidebar） |
| `@media (max-width)` | 1100 | 1 | 老断点 |
| `prefers-reduced-motion` | reduce | 11 | 全覆盖 |
| `prefers-color-scheme` | dark | 0 | **缺失**（同上，走 data-theme） |

**v1.4.8 叶澜新增位置**：line 2639-2754（admin 响应式重做块）
- 1280 min-width 中央化 1600px: line 2645
- 1024-1279: line 2654
- 1023 平板 icon-only 60px sidebar: line 2661
- 767 大手机抽屉 + hamburger: line 2680（许斌 HTML hook：`.admin-sidebar-mask` / `.admin-mobile-toggle` / `.is-open`）
- 480 极致压缩 + 触摸 ≥44px: line 2734
- 767 sticky 首列防横滑丢上下文: line 2745

verify: **5 个标准断点全部落实，hamburger CSS 完成，许斌的 HTML hook 已对接（line 2641 注释明示）**。

---

## 二、viewport meta verify

### `public/index.html`（用户端）
```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
```
- viewport-fit=cover **OK**（line 5）
- **缺 maximum-scale=1**（iOS 双击仍可放大；许斌 v1.4.8 已修 admin，未推用户端）

### `public/admin.html`（admin）
```html
<!-- v1.4.8 许斌（PC+mobile 适配）：补 maximum-scale 防 iOS 双击放大 + viewport-fit cover 配合 env(safe-area-inset-*) -->
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover">
```
- viewport-fit=cover **OK**（line 6）
- maximum-scale=1 **OK**（line 6，v1.4.8 许斌已修）

**柯林 P1 建议**：用户端 index.html 也补 `maximum-scale=1` 与 admin 对齐（许斌待补）。

---

## 三、触摸目标 < 44px 疑似清单（只标记，叶澜独占修）

grep `min-width:\s*\d+px` + `min-height:\s*\d+px` 在 styles.css 命中后人工筛 button / a / clickable：

| 文件:line | 选择器 | 当前值 | 判定 |
|---|---|---|---|
| styles.css:591 | `.stat-pill > b` | `min-width:42px` | < 44，但仅显示数字，非可点击 — **PASS** |
| styles.css:731 | `.starter-pill` | `min-width:118px` | 长按钮 — **OK** |
| styles.css:838 | `.bag-toolbar .btn` | `min-width:120px` | **OK** |
| styles.css:959 | `.tab-pill` | `min-width:80px` | 高度未指定，需 verify 实测高度 ≥44 — **疑似** |
| styles.css:973 | `.next-stage` | `min-width:160px` | **OK** |
| styles.css:1866 | `.starter-open` | `min-width:min(100%,240px)` | **OK** |
| styles.css:2012 | `.evo button` | `min-width:104px max-width:148px` | 高度未指定 — **疑似** |
| styles.css:4853 | `.equipment-action-btn` | `min-width:140px` | **OK** |
| styles.css:5124 | `.lb-tab` | `min-width:200px` | **OK** |
| styles.css:6606 | `.kl-quest-action` | `min-width:96px` | **OK** |

**叶澜 v1.4.8 已在 ≤480 加全局 `.btn { min-height:44px }`**（styles.css:7038，admin.css:2741）— 兜底 OK。

**柯林标记给叶澜（不动）**：
1. `.tab-pill` (styles.css:959) — 显式补 `min-height:44px` 防 < 44。
2. `.evo button` (styles.css:2012) — 同上。

---

## 四、5 断点 design system（v1.4.8 标准）

| 断点 | 设备 | 主要适配 |
|---|---|---|
| ≥ 1280px | 桌面大屏 | 中央化 1280-1600px + 4-5 列 |
| 1024-1279px | 桌面小屏 | 3-4 列 |
| 768-1023px | 平板 | 2-3 列 + admin sidebar 缩 60px icon-only |
| 481-767px | 大手机/小平板 | 1-2 列 + admin sidebar 抽屉式 + hamburger |
| ≤ 480px | 手机 | 1 列 + 字号放大 + 按钮 ≥44px |

---

## 五、NG 多设备 verify checklist

### 桌面 1920x1080 / 1440x900
- [ ] admin 内容居中 1600px 最大宽度（`.admin-layout { max-width:1600px }`）
- [ ] dashboard KPI 5 列
- [ ] users table 不横滑
- [ ] 用户端 main 居中 1280px

### 平板 iPad 1024x768
- [ ] admin sidebar 缩为 60px icon-only（nav 文字隐藏只剩 emoji）
- [ ] admin KPI 3 列
- [ ] 用户端仓库 2-3 列
- [ ] modal 90vw / 90vh

### 手机 iPhone 14 Pro Max 430x932
- [ ] admin 顶部 ☰ hamburger 按钮可见（许斌 HTML 已加 `.admin-mobile-toggle`）
- [ ] 点 ☰ → sidebar 抽屉滑入 + 半透蒙层 `.admin-sidebar-mask`
- [ ] 点蒙层 / nav 项 → 自动收起（许斌 JS hook 验证）
- [ ] form input 自动 16px（iOS 不缩放）— styles.css:7023 / admin.css:2724 已落
- [ ] modal 全屏 + 圆角 0（≤480 时）
- [ ] 按钮 ≥44px 触摸目标
- [ ] 数据表首列 sticky（admin.css:2745，防横滑丢上下文）

### 手机 iPhone SE 375x667（最小）
- [ ] 字号不溢出（body 14px / h1 20px / h2 17px）
- [ ] 6 维 stat-pill 2 列 + total 跨整行（styles.css:7034）
- [ ] 装备 grid 3 列不挤
- [ ] admin KPI 1 列

### 横屏 landscape 414x896
- [ ] modal 95vh 可滚（styles.css:7045-7048）
- [ ] hero padding 压缩 8px 12px

---

## 六、自检矩阵

| 项 | 状态 | 位置 / 备注 |
|---|---|---|
| viewport-fit=cover | **PASS**（双端） | index.html:5 / admin.html:6 |
| maximum-scale=1 | **半 PASS** | admin OK；index.html 未补，柯林 P1 标 |
| safe-area-inset 适配 | **PASS** | styles.css 7 处（bottom-nav / pp-hero / sf-nav） |
| 触摸 ≥44px | **PASS（兜底）** | 全局 ≤480 `.btn min-height:44px`；2 处显式补强建议 |
| dark mode 全断点 | **半 PASS** | data-theme 手动开关 OK；`prefers-color-scheme` 系统跟随 **缺**（v1.5 候选） |
| prefers-reduced-motion 全断点 | **PASS** | styles 17 处 / admin 11 处 |
| 1280/1024/767/480/landscape 5 断点 | **PASS** | 用户端 styles 6985-7049 / admin 2639-2754 |
| iOS 表单 16px 防缩放 | **PASS** | styles.css:7023 / admin.css:2724 |
| admin sidebar 抽屉 + 蒙层 | **PASS** | admin.css:2680-2727；许斌 HTML hook 完成 |
| 数据表横滑 sticky 首列 | **PASS** | admin.css:2745-2752 |

---

## 七、柯林 P1 收尾建议（递叶澜/许斌 v1.4.9 候选）

1. **index.html viewport 补 maximum-scale=1**（许斌）— 与 admin 对齐。
2. **`.tab-pill` / `.evo button` 显式 min-height:44px**（叶澜）— 兜底之外的精确触控保障。
3. **prefers-color-scheme: dark 系统跟随**（叶澜 v1.5）— 当前只手动开关，系统级跟随缺失。
4. **`@media (max-width: 600/640/720/768/820/1100)` 老断点 24 处**（叶澜）— 与 v1.4.8 新 5 断点并存，cascading override 工作但散乱；v1.5 整合到 5 断点 design system。

---

## 八、签字

- **柯林（QA+端到端）**：grep verify 全过；5 断点 + hamburger + safe-area + iOS 16px 全落；递 4 项 P1 给叶澜/许斌。
- **v1.4.8 响应式重做**：用户端 + admin 双端 **Go**。
- **签发时间**：2026-05-26
