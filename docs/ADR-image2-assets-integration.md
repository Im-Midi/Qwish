# ADR: image2 PNG 资产接入与 SVG 平滑共存

> 作者：Tech Lead 陆衡
> 日期：2026-05-23
> 状态：Accepted（v1.0 范围内）
> 关联：`IMAGE2_ASSETS_REQUEST_v1.md`、`RELEASE_CHECKLIST_v1_FINAL.md`

---

## 1. 背景

v1.0 上线时，10 精灵 + 20 头像 + 商城 LOGO + 金币图标暂由自制 SVG 占位。
image2 团队产出的 PNG 资产将分批到位，需要在不阻塞发布的前提下平滑替换。

核心目标：
- PNG 缺失时走 SVG fallback，可独立发布
- PNG 到位后无需改代码，仅放文件 + 适当 cache 控制
- 不引入打包流水线变更

---

## 2. 决策

### 2.1 资产文件命名与目录约定

| 类别 | PNG 路径 | SVG 路径（fallback） |
|------|----------|-----------------------|
| 头像 | `assets/avatars/<N>.png`（N = 1..20） | `assets/avatars/<N>.svg` |
| 精灵 | `assets/creatures/<N>.png`（N = 1..10） | `assets/creatures/<N>.svg` |
| 商城 LOGO | `assets/ui/shop_logo.png` | `assets/ui/shop_logo.svg` |
| 金币图标 | `assets/ui/coin_icon.png` | `assets/ui/coin_icon.svg` |

约束：
- N 编号一一对应（avatar 1 的 PNG 与 SVG 必须是同一形象）
- 文件名小写、无空格、ASCII

### 2.2 前端 fallback 策略（许斌实现）

优先尝试 PNG，PNG 404 → `onerror` 切 SVG：

```html
<img
  src="/assets/avatars/3.png"
  onerror="this.onerror=null; this.src='/assets/avatars/3.svg';"
  alt="avatar 3"
  loading="lazy"
/>
```

要点：
- `this.onerror=null` 防 SVG 也 404 时无限循环
- 列表批量场景可抽函数 `withFallback(srcPng, srcSvg)`，统一行为
- `loading="lazy"` 减首屏请求

### 2.3 服务器静态资源与缓存

`express.static('/assets', ...)` 已配置。新增缓存策略：

- `assets/*.png`：`Cache-Control: public, max-age=31536000, immutable`（1 年）
- `assets/*.svg`：`Cache-Control: public, max-age=86400`（1 天，SVG 占位阶段可能改）
- 替换 PNG 时走文件名 versioning（见 §2.6），不依赖 server 主动失效

### 2.4 GIF 动画策略（v1.5，本版不上）

- v1.5 引入 idle 动画：用 GIF 或 APNG 覆盖 PNG 静态图，同名加 `_idle` 后缀，例如
  `creatures/3_idle.gif`，前端在精灵详情/战斗页选用动画版本，列表页仍用 PNG
- 战斗动画：v1.5 加帧序列动画（PNG sprite sheet + 元数据 JSON）
- v1.0 显式不上，避免拖发布

### 2.5 国际化 / 多区域（v2 评估，本版不上）

- v2 评估方案：`avatars/zh/<N>.png` / `avatars/en/<N>.png` 文化适配
- 路径选择由 i18n locale 决定，fallback 链：locale PNG → 默认 PNG → SVG
- v1.0 不引入 locale 分目录，所有资产走默认路径

### 2.6 资产版本管理

v1.0 采用最简方案：
- **直接覆盖文件 + 浏览器自然刷新**
- 由 §2.3 的 SVG 短 cache 兜底过渡期

未来升级路径（任一即可，v1.5 选定）：
- **方案 A**：文件名加版本，如 `avatars/1-v2.png` 替换 `avatars/1.png`，前端引用同步改
- **方案 B**：querystring 版本，如 `?v=2`，前端集中维护版本 map

v1.0 不实现 A/B，保持 server 与前端引用简单。

---

## 3. 不做的事（明确划线）

- 不引入构建期资产打包 / 哈希注入（v1.0 范围外）
- 不做 CDN 切换（沿用现有 express.static）
- 不上 WebP / AVIF（v1.5 评估）
- 不做服务端图片转码

---

## 4. 风险与缓解

| 风险 | 缓解 |
|------|------|
| PNG 部分到位、部分缺失 → 视觉风格混杂 | 按批次替换（先头像全套，再精灵全套），fallback 兜底不崩 |
| 1 年 immutable cache + 直接覆盖 → 老用户看旧图 | 接受；如必须强刷新走方案 B querystring |
| onerror 循环 | `this.onerror=null` 强约束，code review 必查 |
| SVG / PNG 形象不一致 | image2 交付时对照表强制核对，N 编号一一映射 |

---

## 5. 验收

- [ ] PNG 缺失时页面正常渲染 SVG（手工测：把 `assets/avatars/1.png` 暂改名）
- [ ] PNG 到位时优先加载 PNG（DevTools Network 看 200，无 SVG 请求）
- [ ] PNG response header 含 `Cache-Control: ..., immutable`
- [ ] 替换文件后强刷（Ctrl+F5）能看到新图
- [ ] 移动端 5 Tab 内涉及头像 / 精灵 / 商城 LOGO / 金币图标 的位置无破图

---

## 6. 责任人

- 资产产出：image2 团队
- 前端 fallback：许斌
- 静态资源缓存配置：后端组
- ADR 维护：陆衡
