# 校园宠物 - 精灵资源约定（PNG / WebP Sheet / OGG / SVG）

> 维护：许斌（前端） / 叶澜（设计） / 陆衡（Tech Lead）
> 最近更新：2026-06-04（App / iOS 包不保留 GIF，运行时统一 WebP sprite sheet + CSS/JS steps）

本文档约定 Qwish 原创精灵视觉/音频资源的目录结构、命名、回退顺序、生成来源和上线流程。

---

## 2026-06-04 当前结论

### 运行时动画格式

- App / iOS 上线包 **不保留 GIF**。GIF 只作为离线源素材，用于本地转换，不进入 `public/`、`dist/`、iOS bundle。
- 运行时主动画使用 `public/assets/creatures/sheets/{id}.webp` + `public/data/creature-animations.json`。
- Web 前端用 CSS/JS steps 播放 WebP sprite sheet。iOS 原生端用 ImageIO 解码同一静态 WebP sheet，再由 SwiftUI Canvas 按 manifest 帧坐标绘制；Canvas 只负责纹理取帧、运动与特效，不重新绘制宠物造型。
- sprite sheet 生成时帧间保留透明 gutter，默认 `--padding 2`，避免缩放时串到相邻帧，造成眼睛黑线/残影涂层。
- 野外捕捉、仓库详情、图鉴详情、PK、抽卡等动态展示都应走 WebP sheet 播放器，不再引用 GIF。

### 捕捉与生肖规则

- 捕捉规则只有一套：项目已删除旧侵权资源，不再按历史轨道或资源来源区分。
- 野外遭遇池只使用原创 creatures。
- 12 生肖灵兽（427-438）不进入野外捕捉池，也不允许 `/api/wild/catch` 抓捕。
- 12 生肖灵兽只能通过指定终极 6 星宠物合成，或星辉商城/抽卡获得。

---

## 正式资源路径

| 类型 | 路径 | 必需性 | 用途 |
|---|---|---|---|
| PNG | `public/assets/creatures/{id}.png` | 必需 | 图鉴列表卡片、静态兜底、加载失败兜底 |
| WebP sprite sheet | `public/assets/creatures/sheets/{id}.webp` | 推荐 | 精灵详情、仓库、野外、PK、抽卡的运行时循环动画 |
| 动画 manifest | `public/data/creature-animations.json` | 推荐 | 记录 sheet、帧宽高、帧数、fps、padding、sheet 尺寸 |
| OGG | `public/assets/creatures/cry/{id}.ogg` | 可选 | 精灵详情“播放叫声”按钮 |
| SVG | `public/assets/creatures/{id}.svg` | 可选 | 历史兜底或少量手绘矢量兜底 |

上线包禁止新增这些运行时路径：

```text
public/assets/creatures/anim/
public/assets/creatures/gif/
public/assets/creatures/mp3/
```

---

## 离线素材与重建命令

离线 GIF 源当前保存在 Mac 本机：

```text
/Users/ng/qwish-offline-assets/creature-gif-source-20260604/anim
```

重建全部 WebP sheet：

```bash
node scripts/build-creature-animation-sheets.mjs \
  --input /Users/ng/qwish-offline-assets/creature-gif-source-20260604/anim \
  --all --force --padding 2
```

生成器要求：

- 输入可为离线 GIF 源目录，输出只写 `public/assets/creatures/sheets/{id}.webp` 和 manifest。
- manifest 必须包含 `padding`、`frameWidth`、`frameHeight`、`frames`、`fps`、`sheetWidth`、`sheetHeight`。
- 如果视觉出现边缘黑线、眼睛串帧、残影涂层，优先增大 `--padding` 并重建，而不是回退到 GIF。

---

## 前端回退顺序

优先顺序：

```text
WebP sprite sheet
  ↓ manifest 缺失或 sheet 加载失败
PNG (/assets/creatures/{id}.png)
  ↓ 加载失败
SVG (/assets/creatures/{id}.svg)
  ↓ 加载失败
内联占位 SVG
```

相关代码：

- `public/app.js`：`creatureSpritePlayerHtml`、`registerCreatureSpritePlayer`、`tickCreatureSpritePlayers`
- `public/app.js`：`window.creatureImgFallback`
- `public/styles.css`：`.creature-sprite-player`、`.detail-sprite.compact-sprite`

---

## 新资产生成优先级

1. **SpriteCook**：优先用于批量生成/动画化 2D sprite、sprite sheet、道具和像素风素材。参考入口：`https://www.spritecook.ai/examples`。
2. **imagegen**：如果 SpriteCook 不可用、生成质量不稳定、授权记录不完整，优先使用 Codex 的 `imagegen` skill 生成自有位图，再整理成项目 sprite sheet。
3. **人工修图/后处理**：用于统一帧尺寸、透明背景、边缘清理、gutter、压缩和 iOS 包体优化。

### SpriteCook 使用边界

SpriteCook examples 页面可作为 recipe/style 起点；项目不得把 examples 样例图直接批量下载进仓库。SpriteCook Terms 当前说明生成输出可按条款使用、复制和分发，同时提示输出可能不唯一，项目方需要自行评估原创性、适用性和潜在侵权风险。

每批 SpriteCook 资产必须记录：

- 生成日期
- prompt / recipe
- 导出文件名
- 用途
- 是否人工修改
- 官网条款核验日期

无法留下上述记录时，优先改用 `imagegen` 生成自有替代图。

---

## 新增素材流程

1. 产出 `{id}.png`、可选 `{id}.ogg`、可选离线 GIF/动画源。
2. PNG 放入 `public/assets/creatures/{id}.png`。
3. OGG 放入 `public/assets/creatures/cry/{id}.ogg`。
4. 动画源放入离线素材区，不进入 `public/`。
5. 运行重建命令生成 WebP sheet 和 manifest。
6. 浏览器验证仓库详情、野外遭遇、抽卡、PK 中的动画没有残影、黑线、拉伸或模糊。

---

## 已废弃的历史规则

以下旧规则只作为历史背景，不再作为实现依据：

- 精灵详情主图优先 GIF。
- `public/assets/creatures/anim/{id}.gif` 作为正式运行时路径。
- `public/assets/creatures/gif/` 或 `mp3/` 作为暂存/正式路径。
- 野外捕捉按旧资源/原创 creatures 两套轨道分流。

---

## 变更历史

| 日期 | 变更 | 负责人 |
|---|---|---|
| 2026-05-23 | 初版：新增 GIF 详情主图约定，fallback 由三段式扩为四段式 | 许斌 / 叶澜 / 陆衡 |
| 2026-05-24 | v1.0.1：暂存路径迁到 `New_pet/`，弃用 public 下 gif/mp3 暂存路径 | 张策（PM） + NG |
| 2026-06-04 | 当前规范：App / iOS 包不保留 GIF；运行时统一 WebP sprite sheet + CSS/JS steps；12 生肖不进野外捕捉池；SpriteCook/imagegen 来源规则入档 | Codex |
