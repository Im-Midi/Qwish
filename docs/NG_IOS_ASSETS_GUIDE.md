# NG iOS 上架视觉素材操作手册

> v1.4.26 叶澜（视觉设计师）出品
> 适用：Qwish iOS App Store 上架
> NG 工作机：Windows（设计源文件）+ MacBook Air（Xcode 打包）

---

## 一、素材交付清单

| 文件 | 路径 | 用途 |
|---|---|---|
| App 母版图标 | `public\assets\ios\app-icon-1024.png` | 1024×1024 不透明 PNG，直接生成 Xcode AppIcon 尺寸 |
| 启动屏 | `public\assets\ios\launch-screen.svg` | iPhone 14 Pro 基准（1170×2532） |
| 截图模板 | `public\assets\ios\screenshot-templates.html` | 5 张 6.7" 屏，Chrome 截图 |

---

## 二、Sub 1：把 1024 SVG 转 12 档 PNG（Xcode Asset Catalog 自动）

### 2.1 先把 SVG 转 1024×1024 PNG（NG 自己做）

#### 方案 A（推荐）：用浏览器转

1. Windows 打开 Chrome
2. 地址栏粘贴：`file:///D:/pet-paradise/pet-paradise/public/assets/ios/app-icon-1024.png`
3. 按 `F12` 打开 DevTools
4. `Cmd+Shift+M`（Mac）/ `Ctrl+Shift+M`（Win）→ 设备模式
5. 自定义尺寸：宽 1024 / 高 1024 / DPR=1
6. 右键页面 → `截图` → `节点截图` → 选 `<svg>` → PNG 下载
7. **重要**：用图片编辑器（macOS Preview 或 Windows Paint）打开 PNG，**导出时去掉 alpha 通道**（macOS Preview 导出时勾选 `Alpha: No`）

#### 方案 B：用在线工具 svgtopng.com

1. 上传 `app-icon-1024.png`
2. 选输出尺寸 1024×1024
3. 选 `Remove transparency` → 背景填 `#7c3aed`（紫色，反正满铺渐变会覆盖）
4. 下载 `app-icon-1024.png`

#### 方案 C（Mac 上）：用命令行

```bash
# 在 MacBook Air Terminal 运行
brew install librsvg  # 一次性安装
sips -z 1024 1024 app-icon-1024.png --out qwish-app-icon-1024.png
# 去 alpha
sips -s format png -s formatOptions normal app-icon-1024.png --out app-icon-1024-final.png
```

#### 验证 PNG 无 alpha（关键）

```bash
# MacBook Air Terminal
sips -g hasAlpha app-icon-1024.png
# 应输出：hasAlpha: no
```

如果是 `yes`，再跑一次：

```bash
sips -s format png -s formatOptions normal app-icon-1024.png --out app-icon-1024.png
```

### 2.2 Xcode 自动生成 12 档

1. MacBook Air 打开 Xcode → 你的 Qwish 项目
2. 左侧目录找到 `Assets.xcassets` → 双击
3. 找到 `AppIcon` 条目（如果没有，右键 → `New iOS App Icon`）
4. 选中 `AppIcon` → 看右上角属性面板
5. 把 `app-icon-1024.png` **拖到 1024pt 那格**
6. Xcode 14+：勾选 `Single Size` → 它会自动从 1024 缩放生成所有 12 档；旧版 Xcode 需要每档单独拖
7. **快捷方式**：选中 1024 那格 → `Cmd+Shift+A` 不行的话，用插件 `IconKit`（App Store 免费）：把 1024 PNG 拖入 → 一键导出 .appiconset

### 2.3 12 档尺寸对照表（验证用）

| 档位 | 尺寸 | 用途 |
|---|---|---|
| 20pt @2x | 40×40 | 通知 iPhone |
| 20pt @3x | 60×60 | 通知 iPhone Plus |
| 29pt @2x | 58×58 | 设置 iPhone |
| 29pt @3x | 87×87 | 设置 iPhone Plus |
| 40pt @2x | 80×80 | Spotlight iPhone |
| 40pt @3x | 120×120 | Spotlight Plus |
| 60pt @2x | 120×120 | App iPhone |
| 60pt @3x | 180×180 | App Plus |
| 76pt @1x | 76×76 | App iPad |
| 76pt @2x | 152×152 | App iPad Retina |
| 83.5pt @2x | 167×167 | App iPad Pro |
| 1024×1024 | 1024×1024 | App Store 母版 |

---

## 三、Sub 2：启动屏 Launch Screen 接入

### 3.1 把 SVG 转 PNG（3 档）

iPhone 14 Pro：1170×2532
iPhone 11 Pro Max：1242×2688
iPhone 8 Plus：1242×2208

用 Chrome 同样方法，DevTools 改 DPR=1，分别截图 3 张 PNG：
- `launch-1170x2532.png`
- `launch-1242x2688.png`
- `launch-1242x2208.png`

### 3.2 Xcode 接入

**方案 A（推荐）**：用 Storyboard
1. Xcode → `LaunchScreen.storyboard`
2. 拖一个 `UIImageView` 铺满整屏
3. Image 选 `LaunchImage`
4. 在 `Assets.xcassets` 新建 Image Set `LaunchImage`，把 3 张 PNG 按 1x/2x/3x 拖入

**方案 B（更简单）**：用 SwiftUI 直接画
- 不接入图片，直接在 SwiftUI View 写紫粉渐变 + Text "Qwish"
- 但 NG 要的是 SVG 一致视觉，建议用方案 A

---

## 四、Sub 3：5 张 App Store 截图（Chrome 截图法）

### 4.1 操作步骤（在 MacBook Air 或 Windows Chrome 都行）

1. Chrome 打开 `public\assets\ios\screenshot-templates.html`
2. 右侧浮窗有切换按钮
3. 点 `单图模式（截图）`（橙色按钮）→ 进入纯净背景
4. 按 `F12` / `Cmd+Opt+I` → 切设备模式
5. 设备下拉选 `Edit`/`Custom` → 添加：
   - 名称：`iPhone 14 Pro Max`
   - 宽：1290
   - 高：2796
   - DPR：1
6. 选这个自定义设备
7. 点 `1 · 首页精灵岛` 按钮
8. 右键页面空白处 → `截图` → `全屏截图` → PNG 自动下载
9. 重复点 `2 · 精灵详情`... `5 · 排行榜`，每张都截一遍
10. 收到 5 张 PNG，文件名建议：`qwish-screenshot-1.png` ~ `qwish-screenshot-5.png`

### 4.2 6.5" 和 5.5" 截图（同模板复用）

App Store 强制 3 档机型尺寸：

| 机型 | 屏幕分辨率 | DevTools 自定义 |
|---|---|---|
| 6.7" iPhone 14 Pro Max | 1290×2796 | 1290 × 2796 |
| 6.5" iPhone 11 Pro Max | 1242×2688 | 1242 × 2688 |
| 5.5" iPhone 8 Plus | 1242×2208 | 1242 × 2208 |

**省力做法**：只做 6.7"，6.5" 和 5.5" 让 Apple 自动缩放（App Store Connect 上传 6.7" 时勾选 `Use for all sizes`）。

### 4.3 5 张截图主题

| # | 主题 | 卖点 |
|---|---|---|
| 1 | 首页精灵岛 | "校园宠物 Qwish · 边学习边养成" |
| 2 | 精灵详情 | "装备进化 · 六维满级" |
| 3 | 装备库 | "5 套炫酷套装 · 11 档品质" |
| 4 | 会员中心 | "三档会员特权" |
| 5 | 排行榜 | "同学 PK 榜 · 周月总" |

---

## 五、Sub 4：App Store Connect 上传

### 5.1 登录

1. 打开 `https://appstoreconnect.apple.com`
2. 用 NG 的 Apple Developer 账号登录
3. 选 Qwish App → `App 信息`

### 5.2 上传图标

- `App 信息` → `常规` → `App Store Icon`
- 拖 `app-icon-1024.png`（必须 1024×1024，无 alpha，PNG，≤5MB）

### 5.3 上传截图

- 左侧 `1.0 准备提交` → `App 预览和屏幕快照`
- 选 `6.7" 显示屏`（iPhone 14 Pro Max 系列）
- 拖 5 张 PNG（1290×2796）
- 拖动调整顺序（第一张最重要，会出现在搜索结果）
- 同样方法上传 6.5" 和 5.5"（如果不复用）

### 5.4 比例规则（不能错）

- **图标**：方形 1024×1024，**无 alpha**（PNG 必须不透明）
- **截图**：竖屏比例必须匹配机型，**不能加自己的状态栏 emoji**（我们用 SF 字符已合规）
- **不允许**：截图里出现其他 App 名、Apple logo、价格 tag、未授权艺术品

---

## 六、常见坑

### 6.1 图标审核被拒

- `Guideline 2.3.7 - Performance - Accurate Metadata`：图标和实际 App UI 风格差太大 → 我们的 Qwish 球图标 + 实际 App 主题色一致，OK
- `1024 有 alpha 通道` → sips 转一遍即可（见 2.1）
- `图标圆角` → 别自己加圆角，Apple 会自动加

### 6.2 启动屏黑屏

- iOS 13+ 必须用 `LaunchScreen.storyboard`，不能再用 `LaunchImage.imageset`
- Storyboard 里图片必须 `Content Mode: Aspect Fill`，否则两边留白

### 6.3 截图被拒

- 不能有 `Coming Soon` 等占位字
- 不能含真实学生姓名/头像 → 我们用 "小明/小红" 已脱敏
- 价格信息必须和实际 IAP 一致 → V1=10/V2=20/V3=30，已对齐

---

## 七、NG 必做操作清单（落地）

```
[ ] 1. 用图片查看器打开 D:\pet-paradise\pet-paradise\public\assets\ios\app-icon-1024.png
[ ] 2. DevTools 截图 1024×1024 PNG，去 alpha → app-icon-1024.png
[ ] 3. MacBook Air 打开 Xcode → AppIcon → 拖入 PNG → Single Size 自动生成 12 档
[ ] 4. 同样方法处理 launch-screen.svg → 3 档 PNG → Xcode LaunchScreen.storyboard
[ ] 5. Chrome 打开 screenshot-templates.html → 单图模式 → 5 次截图
[ ] 6. App Store Connect 上传：1024 图标 + 5 张 6.7" 截图
[ ] 7. 提交审核
```

---

> 有问题找叶澜（视觉设计），落码找柯林（前端），上架问题找产品 NG。
> v1.4.26 · 2026-05-26
