# 暗色模式可行性评估（v1）

作者：UI 叶澜 · 2026-05-23
结论：**v1 不上，v2 评估**。

## 一、现状盘点

`public/styles.css` `:root` 内已声明 **85 个 CSS 变量 token**，其中色彩相关约 30 个（品牌色 12 + 语义色 8 + 学科色 5 + 卡片/线条/遮罩 5），其余为间距 / 字号 / 圆角 / 阴影 / 字体。

色彩 token 化做得相对彻底，绝大多数组件直接引用 `var(--pp-card)` / `var(--pp-line)` / `var(--pp-body)`，已具备主题切换的基本骨架。但部分模块（home hero、reward-pop、starter-showcase、像素动画）使用 `linear-gradient(... #fff ...)` 等硬编码白色，没走 token。

## 二、实现暗色需要的新增工作

1. **新增 token**：至少需要 26 个暗色对应值
   - 背景层 4：`--pp-bg/--pp-bg-soft/--pp-card/--pp-card-2`
   - 文字层 4：`--pp-ink/--pp-ink-strong/--pp-body/--pp-muted`
   - 描边层 2：`--pp-line/--pp-line-strong`
   - 语义柔色 8：`*-soft` 系列（暗色不能直接套浅色 soft）
   - 阴影层 4：暗色下应改 `rgba(0,0,0,.4+)` 而非茶色阴影
   - 遮罩层 + 学科色明度调整 4

2. **媒体查询**：包一层 `@media (prefers-color-scheme: dark)` 重写 `:root`，并保留手动切换钩子（`[data-theme="dark"]`）。

3. **硬编码扫描**：grep 出 styles.css 中所有 `#fff` / `#FFF8EA` / `rgba(255,...)` 字面量约 40+ 处，全部 token 化。

## 三、关键风险

- **Pokemon 卡片底图**：`assets/pokemon/icons/*.png` 与 `animated/*.gif` 是浅色透明背景，暗色下精灵看起来"漂浮无壳"，需统一加 `box-shadow inset` 或半透明卡底。
- **答题界面对比度**：`.quiz-focus` 在暗色下要满足 WCAG AA（≥4.5:1），选项激活态、正确/错误反馈色都要重调。
- **PWA theme-color**：`index.html` 已有 `prefers-color-scheme: dark → #111827`，manifest 的 `theme_color: #67D7C4` 是固定值，PWA 安装态切暗色时启动闪屏会偏亮。
- **gradient 背景**：home/training/wild 多处 `linear-gradient(... #fff ...)`，暗色下必须重写而非简单反色。

## 四、推荐

- **v1 不上**：硬编码白色 40+ 处、卡片底图、PWA 启动色三处都是隐藏成本，仓促上线对比度不达标反伤体验。
- **v2 评估**：先把硬编码白色 100% token 化（属于代码健康度任务），再开 1-2 个迭代评估视觉。预估工时 3-4 人日（含 QA）。
- **临时兜底**：保持现状暖白主题，`prefers-color-scheme: dark` 仅切 `<meta name="theme-color">`（已就位），系统级深色用户仍获得正确状态栏色，不引入 UI 切换。
