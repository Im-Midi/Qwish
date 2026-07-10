# animal-island-ui 风格迁入风险审查

目标仓库：https://github.com/guokaigdg/animal-island-ui

审查时间：2026-05-21

## 结论

**不建议直接把 animal-island-ui 作为运行时依赖整体接入当前项目。**

建议采用：

> 参考其视觉语言、色板、圆角、字体策略和交互规范，先在当前静态前端里实现一套 `animal-island-inspired` 主题层；暂不引入 React 组件库本体。

原因：当前项目是 Express + 静态前端，且有“不要引入重型框架”的约束。`animal-island-ui` 是 React + TypeScript + Vite + Less 组件库，直接迁入会引入 React 技术栈和构建系统，成本高、风险大。

---

## 仓库基本信息

GitHub API 审查结果：

- 仓库：`guokaigdg/animal-island-ui`
- 描述：Animal 风格的 React 组件库，灵感来源于《集合啦！动物森友会》
- 主语言：TypeScript
- 仓库大小：约 110MB
- GitHub API license：`null`
- README 声明：MIT，但同时写有“仅限学习使用、禁止商业使用”等限制性描述
- NPM 包：`animal-island-ui@0.9.3`
- NPM license：MIT
- NPM unpackedSize：约 8.5MB

---

## 技术栈风险

`animal-island-ui` 依赖：

```json
{
  "react": ">=17.0.0",
  "react-dom": ">=17.0.0",
  "@fontsource/noto-sans-sc": "^5.2.9",
  "@fontsource/nunito": "^5.2.7",
  "@fontsource/zen-maru-gothic": "^5.2.8",
  "classnames": "^2.5.1"
}
```

开发构建：

- Vite
- TypeScript
- Less
- React
- vite-plugin-dts

当前项目：

- Express
- 原生静态 HTML/CSS/JS
- 无 React/Vite runtime

直接接入风险：

1. 需要引入 React 与 ReactDOM。
2. 需要改构建流程。
3. 当前 `public/app.js` 需要重构为 React 组件或建立 React island。
4. 测试与部署方式会变化。
5. 与当前“不引入重型框架”的历史约束冲突。

建议：**不要直接安装并使用 React 组件。**

---

## 授权与法律风险

风险点：

1. GitHub API 未识别 license，根目录 contents 列表中没有看到 `LICENSE` 文件。
2. README 显示 MIT badge，并写 “License MIT”。
3. 但 README 同时写：
   - “仅用于个人学习、研究与非商业展示”
   - “禁止任何形式的商业使用、二次售卖或盈利行为”
4. 这与标准 MIT 的开放商业使用条款存在冲突。
5. 项目明确表示灵感来源于任天堂《集合啦！动物森友会》，虽然 README 声明未使用官方素材，但商业/公开产品仍可能有风格近似争议。

结论：

- 如果只是学习/内部测试，风险较低。
- 如果未来商业化或公开运营，不能直接复制其源码、组件、插图、素材、品牌表达。
- 只能“参考视觉原则”，避免使用其图片素材、名称、完整组件源码和过于接近任天堂的表达。

---

## 资源与性能风险

- GitHub 仓库约 110MB。
- NPM 包约 8.5MB unpacked。
- 字体包包含 Noto Sans SC 中文字体，体积可能明显增加。
- 当前项目已经有大量 Pokémon 资源，再加入大字体/素材会增加首屏负担。

建议：

1. 不整包引入字体。
2. 使用系统字体优先：

```css
font-family: Nunito, 'Noto Sans SC', -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif;
```

3. 如需字体，后续只自托管必要字重。
4. 禁止 Google Fonts 运行时远程加载，符合当前“运行时禁止远程 API/CDN”约束。

---

## 视觉风格适配风险

animal-island-ui 风格关键词：

- 暖纸色背景
- 胶囊按钮
- 圆润中文字体
- 动森风卡片
- 3D bottom shadow
- 高亲和、儿童友好

与当前用户偏好冲突点：

用户之前明确说：

- 不要太多阴影
- Apple-like 简洁
- 手机端不要太多框
- 字体要清晰、轻松

animal-island-ui 默认有：

- button bottom 3D shadow
- 卡片 hover/阴影
- 厚边框
- 游戏化视觉

因此迁入时不能照搬，需要做“轻量版”：

- 保留暖色、圆角、胶囊按钮、可爱感。
- 减少厚阴影。
- 减少大边框。
- 保持 Apple-like 信息层级。
- Pokémon/动森风只作为点缀，不喧宾夺主。

---

## 建议采用方式

### 不建议

```bash
npm install animal-island-ui react react-dom
```

然后直接改项目为 React。

### 建议

建立本地主题层：

```text
public/styles/animal-theme.css
```

只迁入视觉 token：

```css
:root {
  --animal-bg: #f8f8f0;
  --animal-surface: rgb(247, 243, 223);
  --animal-text: #794f27;
  --animal-muted: #9f927d;
  --animal-primary: #19c8b9;
  --animal-warning: #f5c31c;
  --animal-radius-card: 20px;
  --animal-radius-pill: 999px;
}
```

然后逐步替换现有 CSS：

- button
- input
- card
- tabs
- modal
- table
- bottom nav
- Pokémon detail card
- learning card
- admin shell

不复制组件源码，不复制图片素材。

---

## 迁移分阶段方案

### Phase A：主题 token 和基础控件

目标：不动业务 JS，只改视觉基础。

改造：

- body 背景为暖纸色。
- 字体改为圆润但清晰的系统栈。
- 按钮改为胶囊形。
- 输入框改为胶囊形。
- 卡片改为低边框/低阴影/暖白色。
- 去掉大面积 text-shadow。

验收：

- `npm test` 通过。
- 375px 手机宽度无横向溢出。
- 首屏不变慢。
- 不新增 React。

### Phase B：主导航与页面布局

目标：让界面更像游戏手机 app，而不是后台系统。

移动端主导航改为：

```text
首页 / 伙伴 / 学习 / 探索 / 我的
```

低频功能进入二级页。

### Phase C：核心页面重绘

优先页面：

1. 首页
2. 精灵仓库
3. 学习训练
4. 野外捕捉/PK
5. 背包

### Phase D：独立后台页面

后台不采用动森风，采用更清爽的管理台风格。

新增：

```text
public/admin.html
public/admin.js
public/admin.css
```

前台使用 animal-inspired；后台使用 neutral admin。

---

## 风险评级

| 风险 | 等级 | 说明 |
|---|---|---|
| 授权冲突 | 高 | README “MIT” 与“禁止商业使用”冲突，GitHub API license 为 null |
| 技术栈迁移 | 高 | React/Vite/TS 与当前静态前端不匹配 |
| 视觉过度游戏化 | 中 | 与 Apple-like/低阴影偏好可能冲突 |
| 字体体积 | 中 | 中文 fontsource 体积可能影响性能 |
| 运行时远程资源 | 低 | NPM 字体可本地化，但 DESIGN_PROMPT 提到 Google Fonts，不能照抄 |
| 与 Pokémon 主题冲突 | 中 | 动森风 + Pokémon 风需统一为“学习伙伴岛”而不是直接拼贴 |

---

## 最终建议

采用：**Animal Island Inspired Theme**

不采用：**animal-island-ui React 组件库运行时依赖**

落地策略：

1. 先创建本地 CSS token 和组件样式。
2. 保持当前原生 JS 架构。
3. 禁止复制其图片素材和完整组件源码。
4. 不使用 Google Fonts 远程加载。
5. 后续如果要真正切 React，应另开大重构阶段，不和数据库迁移并行。
