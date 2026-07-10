# NG iOS 上架快速启动 · Windows 开发 + MacBook Air 打包（v1.4.26 · 2026-05-26）

> **2026-06-04 重要更新**：本文件是历史上的 Capacitor 真机预览/临时验证方案，不能再作为正式 App Store 上线路线。正式 iOS 版已决策为原生 SwiftUI + StoreKit，详见 `docs/ADR-IOS-NATIVE-APP-2026-06-04.md`。Capacitor/WKWebView 只能用于短期 QA 或兜底，不能当“换壳 App”提交。

> **总耗时**：4-6 周（含 Apple Developer 注册等审批时间）
> **NG 必做**：Apple Developer 账号注册 + 公司主体信息 + 原生 iOS 工程准备 + MacBook Air Xcode 配置
> **PM 7 Agent 真并发同步推**：Apple IAP + 内容审核 + 未成年保护 + 协议页 + 视觉素材 + 元数据

---

## 一、本周 Day 1 你 Windows 端操作（30 分钟）

### Step 1 注册 Apple Developer 账号（先做 — 审批 1-7 天）

打开 https://developer.apple.com/programs/enroll/ → 选「**Individual / Sole Proprietor**」（个人 ¥688/年）或「**Organization**」（公司 ¥688/年 + 邓白氏 D-U-N-S 号 5-15 天审批）。

**推荐先注册个人**，跑通 TestFlight 内测；真上架前再升级公司主体（不影响审批节奏）。

填写时准备：
- 真实姓名 / 身份证号
- 银行卡 / Apple ID（已开通付款）
- 联系电话 / 邮箱

### Step 2 历史方案：在 Windows 项目根目录装 Capacitor（仅临时预览）

```cmd
cd D:\pet-paradise\pet-paradise

npm install --save @capacitor/core@latest @capacitor/cli@latest
npm install --save @capacitor/ios@latest
npm install --save @capacitor/preferences @capacitor/device @capacitor/app @capacitor/status-bar @capacitor/splash-screen
```

如果国内 npm 慢，先：
```cmd
npm config set registry https://registry.npmmirror.com
```

### Step 3 历史方案：初始化 Capacitor 配置（仅临时预览）

```cmd
npx cap init "校园宠物-Qwish" "com.qwish.app" --web-dir=public
```

回车确认。会在项目根目录生成 `capacitor.config.json`。

### Step 4 历史方案：加 iOS 平台（仅临时预览）

```cmd
npx cap add ios
```

会在项目根目录生成 `ios/` 文件夹（包含 Xcode 项目）。**这一步必须在装 Capacitor 之后跑**。

### Step 5 同步 web 资源到 ios

每次改前端代码后跑：
```cmd
npx cap sync ios
```

这会把 `public/` 内容打包到 `ios/App/App/public/` 让 WKWebView 加载。

### Step 6 git commit + push（让 MacBook Air 能 pull）

```cmd
git add ios/ capacitor.config.json package.json package-lock.json
git commit -m "v1.4.26 Capacitor iOS 项目初始化"
git push
```

---

## 二、MacBook Air 端操作（30 分钟）

### Step 1 装 Xcode（一次性，10-30 分钟下载）

Mac App Store 搜 "Xcode" → 安装（~15GB）→ 打开 → 同意协议 → 安装命令行工具。

### Step 2 拉项目

```bash
cd ~
git clone <你的 git 仓库地址>
cd pet-paradise
npm install
npx cap sync ios
```

### Step 3 打开 Xcode 项目

```bash
npx cap open ios
```

会自动打开 Xcode + ios/App/App.xcworkspace。

### Step 4 配置 Signing & Capabilities（5 分钟）

在 Xcode 顶部选「**App**」target → 「**Signing & Capabilities**」标签 →
- 「Team」下拉选你 Apple Developer 账号
- Bundle Identifier 确认是 `com.qwish.app`
- 勾「Automatically manage signing」

### Step 5 真机调试

iPhone 用 USB 接 MacBook Air → Xcode 顶部 device 下拉选你 iPhone → 点 ▶ Run。
iPhone 上第一次会弹「**信任开发者**」提示 → 设置 → 通用 → VPN 与设备管理 → 信任。

→ **你的 iPhone 上可以临时跑 Qwish 预览版。** 这不是正式原生 iOS App，不能作为上架交付物。

### Step 6 后续每次更新

Windows 改代码 → `npx cap sync ios` + git push → MacBook Air `git pull && npx cap sync ios` → Xcode Run。

---

## 三、TestFlight 内测发布（NG 走完上面步骤后，1-3 天）

详 `docs/V1_4_26_TESTFLIGHT_GUIDE.md`（柯林 v1.4.26 写）。简版：

1. Xcode → Product → Archive → Distribute App → App Store Connect → Upload
2. 等 ~30 分钟，App Store Connect 处理完邮件通知
3. TestFlight tab 加内部测试员（用 Apple ID 邮箱）
4. 测试员手机装 TestFlight app → 接受邀请 → 安装 Qwish 内测版

---

## 四、正式上架（4-6 周）

7 Agent 真并发 sprint 1 完成（v1.4.26 - v1.4.30）后：

| Sprint | 内容 |
|---|---|
| v1.4.26 | 历史 Capacitor 预览 + Apple IAP 后端真接（韩明）+ 内容审核敏感词（沈喆）+ 未成年保护（林墨）+ 隐私协议页（许斌）+ 应用图标启动屏（叶澜）+ 元数据 TestFlight 流程（柯林） |
| 2026-06-04+ | 原生 SwiftUI + StoreKit iOS 工程，替代正式上架路线 |
| v1.4.27-29 | 真机测试 + bug fix + App Review 准备 |
| v1.4.30 | 提交 App Store Review → 等 Apple 审核 1-7 天 |

---

## 五、本周 NG 必须给我的 3 个决策

1. **Apple Developer 账号类型**：个人（推荐）/ 公司
2. **Apple Developer 注册进展**：今天就去 https://developer.apple.com/programs/enroll/
3. **实名认证 SDK**：NCIIC / 阿里实人 / 腾讯实名 / 暂用 stub（v1.5 真接）

回复后我立即同步推 sprint 1 后续工单。

---

## 六、不用等 Apple Developer 账号 就能跑的

Capacitor 预览 + Xcode 真机调试 **不需要 Apple Developer 账号** — Xcode 免费 signing（你的 Apple ID 即可）就能装到自己 iPhone 上看效果，7 天 expire 但可续。

**所以你今天下班前 iPhone 上能看到临时预览版，不用等任何 Apple 审批；正式上架版仍以原生 iOS 工程为准。**

---

PM 张策 v1.4.26 起跑。
