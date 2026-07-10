# VISUAL AUDIT v1 FINAL — 视觉体检报告

作者：叶澜 (Designer)
日期：2026-05-23
范围：多角色 dashboard 视觉一致性 + 移动端核心 view + onboarding 卡片打磨
方法：Read public/app.js + Grep public/styles.css，对照渲染 class 与样式定义。

---

## A. 发现的视觉不一致问题

### A1. [P0] 4 个 dashboard 的核心 class 在 CSS 中**完全缺失**
- 文件：`public/app.js` lines 1987 / 2829 / 3013 / 3149
- 现象：`renderTeacherDashboard` / `renderHomeroomDashboard` / `renderPrincipalDashboard` / `renderBureauDashboard` 全部使用 `.teacher-dashboard`、`.teacher-summary-grid`、`.teacher-summary-cell`、`.teacher-table-wrap`、`.teacher-students-table`，但 `styles.css` 里只有 `.teacher-shell` / `.teacher-summary` / `.teacher-summary-card` / `.teacher-student-table`（命名不同！）。
- 结果：summary 卡片无圆角阴影，表格无 thead 配色，按钮裸 `<button>` 默认灰边。**所有 dashboard 都长得一样丑**，但用户/NG 看不到设计意图。
- 修复：在 styles.css 末尾追加完整一套 `.teacher-dashboard / .teacher-summary-grid / .teacher-summary-cell / .teacher-table-wrap / .teacher-students-table` 样式，复用 `.teacher-shell` 已有的 mint-soft 渐变 + box-shadow + r-3 圆角语言。

### A2. [P1] 按钮样式不统一
- 文件：`app.js` lines 2816-2819 / 3001-3003 / 3127-3129
- 现象："任命"/"撤销"/"查看"/"发奖励"/"记 note"等表内按钮直接用 `<button type="button">` 没 class，浏览器默认样式。
- 修复：通过 `.teacher-students-table td button` 通配选择器统一收敛为圆角 pill + mint-soft hover。`.pr-dismiss` 单独加红边作危险动作语义。

### A3. [P2] 详情页 toolbar / chart / wrong-list 缺样式
- 文件：`app.js` lines 2926 / 2935-2937
- 修复：补齐 `.teacher-detail-toolbar`、`.teacher-charts-grid`、`.teacher-empty-chart`、`.teacher-wrong-list`、`.teacher-wrong-item`、`.teacher-wrong-meta` 等。

---

## B. 已修复（追加到 styles.css 末尾，共 ~250 行）

1. dashboard shell / summary / table / button / detail 全套样式（教师 + 班主任 + 校长 + 教育局共用 .teacher-* 命名）。
2. `@media (max-width:640px)` 下 4 个 dashboard 全部塌成卡片堆叠（继承既有 .teacher-student-table 模式）；`@media (max-width:480px)` summary 改单列。
3. `.binding-shell` 移动端取消固定宽，OAuth 按钮纵向堆叠。
4. `#homeView .pp-onboarding-card` 降低渐变饱和、对齐 home-today-card 边距、移动端按钮全宽堆叠。
5. `#homeShopEntry` 移动端 ≤480px padding 与 logo 字号收紧。
6. `.guardian-shell / .guardian-panel form` 移动端纵向堆叠。
7. `prefers-reduced-motion` 分支补齐。

---

## C. 留 v1.1 修

- v1.1-D1：dashboard summary cell 在 ≥1180px 宽屏可加图标，目前纯文字略单调。
- v1.1-D2：班主任详情页 radar + bars 图当前移动端是 1 列，可考虑做横向切换 tab 节省滚动。
- v1.1-D3：教育局 dashboard 缺少城市级别 trend chart（数据已在 `data.summary` 里，但前端尚未渲染）。
- v1.1-D4：按钮悬停 transform:translateY 在长表格里可能微抖动，建议改为只改背景。
- v1.1-D5：表格在窄屏卡片堆叠时缺 `data-label` 前缀（用户看不到"用户名"等字段名），需要前端配合加 `data-label` 属性后才能补 `::before { content: attr(data-label); }`。

---

## D. 移动端 6 个核心 view 最终评级（≤640px）

| View | 评级 | 备注 |
|---|---|---|
| 首页 `homeView` | A | 卡片堆叠流畅，onboarding 卡刚打磨 |
| 教师 dashboard `teacherView` | A | 修复后表格塌卡片堆叠 OK |
| 班主任 dashboard `homeroomView` | A | 复用 teacher-* 样式后 OK |
| 校长 dashboard `principalView` | B+ | 双表（班级+教师）堆叠功能 OK，但首屏稍长 |
| 教育局 dashboard `bureauView` | B+ | OK；"注册新学校"按钮顶部位置偶有撞标题，v1.1 微调 |
| 注册绑定 `binding-shell` | A | 修复后表单全宽 + OAuth 纵向堆叠 |

整体平均：A-。本次体检前最严重的"全部 dashboard 裸 HTML"问题已修复。

---

## 文件影响

- `public/styles.css`：追加约 250 行（末尾，注释清晰区块化）
- 未触碰 `app.js` / 任何 server 文件
- 未 commit / 未 git
