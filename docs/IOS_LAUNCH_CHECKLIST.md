# Qwish iOS 原生上架 Checklist

> 上架方向：SwiftUI / UIKit + StoreKit 2 + URLSession + SpriteKit 或 SwiftUI Canvas。
> 30 条全打勾才能进入 TestFlight 外部测试或 App Store Review。
> WebView / Capacitor 包壳只能作为临时 QA 预览，不能作为正式 iOS 上架交付物。
> 结论已冻结：正式 iOS 版不是 Web 换壳；首屏、核心导航、账号、仓库、野外、抽卡、商城、战斗、支付和核心动画都必须由原生工程承载。
> 2026-06-05 再确认：即使 Web/Capacitor 临时预览可用，也不能把它作为 TestFlight/App Store 正式交付物；正式证据只接受 Xcode 原生 App target、SwiftUI 页面、StoreKit 2、Bearer/Keychain 和原生 sprite-sheet 动画。
> 2026-06-06 再确认：上线包必须从 `ios-native/QwishNative.xcodeproj` 的原生 iOS Application target 构建；WebView / Capacitor / Cordova / `public/` 容器包不能填充 iOS 上架 evidence，也不能进入 TestFlight 外测或 App Store Review。
> 当前缺口包：`npm run ios:evidence-pack -- --output-dir docs/prelaunch --json` 会生成 `ios-launch-gate-YYYY-MM-DD.json` 与 `ios-evidence-pack-YYYY-MM-DD.md`，并默认引用最新 `ios-swiftpm-smoke-*.json` 作为 supporting compile evidence。`npm run ios:gate -- --json` 默认读取 `docs/prelaunch/ios-*-evidence-*.json` 的最新文件；要复核指定材料时再显式传四个 evidence 路径。
> 当前执行包：`npm run ios:native-run-pack -- --operator "<测试人>" --device "<iPhone/Simulator/TestFlight>" --backend-url <URL> --output-dir docs/prelaunch --json` 会生成三份 operator checklist 与一份 `ios-native-run-pack-YYYY-MM-DD.md`，把原生 UI、StoreKit 2、原生动画的真实材料路径和最终 `ios:gate` 命令放到同一个入口；它不替代 Xcode/设备截图、StoreKit sandbox 或动画视觉 evidence。也可先用 `npm run ios:native-review-board -- --operator "<测试人>" --device "<iPhone/Simulator/TestFlight>" --backend-url <URL> --output-dir docs/prelaunch --json` 生成一页式 HTML 总览，看清 Native UI、StoreKit 2、Native Animation 三条证据链的缺口；该 review board 仍不替代正式 evidence。原生 UI 截图可先用 `npm run ios:native-ui-capture-pack -- --operator "<测试人>" --device "iPhone 15 Pro" --backend-url <URL> --output-dir docs/prelaunch --json` 生成可执行的 Xcode/simulator 截图 helper；需要批量采第一版图时可加 `--auto-capture --capture-delay <秒>`，SHA 绑定 helper 会先拒绝空文件、文本占位、无效 PNG 签名、低于 320x568 的 compact 截图、低于 768x1024 的 iPad regular 截图和跨屏复用的重复截图内容，但仍必须人工审核 readiness JSON 后才能通过 evidence；原生动画可先用 `npm run ios:animation-review-pack -- ... --auto-record --record-duration <秒> --record-warmup <秒>` 自动定长录制四段候选 MP4，SHA 绑定 helper 会先拒绝空文件、文本占位、无效 PNG/JPEG/MP4/MOV 签名、低于 320x240 的图片和跨 review 复用的重复媒体，但仍必须人工审核 visual-quality JSON；StoreKit 可先用 `npm run ios:storekit-review-pack -- --operator "<测试人>" --device "<iPhone/TestFlight sandbox>" --backend-url <URL> --output-dir docs/prelaunch --json` 生成 7 份 fail-closed 沙盒材料 JSON 模板和 `ios-storekit-sandbox-capture-YYYY-MM-DD.sh` 现场采集 helper；StoreKit SHA 绑定 helper 会拒绝默认模板、`ok=false`、非 JSON、跨 review 复用的重复 JSON 内容、缺交易/订单/履约/后端校验字段的材料；App Store 提审材料可先用 `npm run ios:app-store-review-pack -- --operator "<测试人>" --backend-url <final HTTPS URL> --test-account "<review account note>" --iap-notes "<StoreKit sandbox notes>" --output-dir docs/prelaunch --json` 生成 fail-closed submission readiness、截图生成 helper、SHA 绑定 helper 和 operator checklist；App Store SHA 绑定 helper 会先拒绝空文件、文本占位、无效 PNG 签名、非 1290x2796 的 iPhone 截图、非 2064x2752 的 iPad 截图和跨 iPhone/iPad 槽位复用的重复截图内容；若只想定位 App Store blocker，可先跑 `npm run ios:app-store-diagnostics -- --screenshot-dir <dir> --submission-readiness <readiness.json> --app-store-evidence <file> --report <diagnostics.json> --json`，但诊断不替代正式 evidence；这些 helper 仍不替代正式 evidence。
> 可先执行：`npm run ios:readiness-templates -- --operator "<测试人>" --device "<iPhone/Simulator/TestFlight>" --backend-url <URL> --output-dir docs/prelaunch --json` 生成四份 fail-closed readiness JSON 模板；模板默认 `ok=false`，只用于真实原生测试后填写，不替代 evidence。
> 原生 Swift Package 编译/运行 smoke 可用 `npm run ios:swiftpm-smoke -- --report docs/prelaunch/ios-swiftpm-smoke-YYYY-MM-DD.json --json` 生成；输出必须包含 `nativeDeliveryAudit.ok=true`、`forbiddenWrapperMatches=[]` 与 `forbiddenDependencyMatches=[]`，证明当前 Swift Package/Xcode manifest 和根 npm 依赖仍是原生交付路线；这仍不能替代 Xcode 截图、StoreKit 沙盒购买或原生动画视觉材料。
> 2026-07-10 工具链要求：自 2026-04-28 起，App Store Connect 上传必须使用 Xcode 26 或更高版本并链接 iOS 26 SDK；`ios:xcode-diagnostics` 会拒绝旧 Xcode。Command Line Tools 不能替代完整 Xcode。

---

## 一、路线与工程边界（7 条）

- [x] **1.** iOS 正式版采用原生 App 路线，ADR 已 accepted：`docs/ADR-IOS-NATIVE-APP-2026-06-04.md`。
- [x] **2.** 明确禁止把 `public/` 静态站点直接塞进 `WKWebView` / Capacitor 作为正式上架版本。
- [x] **3.** Apple App Review 4.2 与 3.1.1 已写入架构决策，覆盖最小功能与 IAP 合规风险。
- [x] **4.** `ios-native/Package.swift` 已建立 Swift Package 骨架，目标包含 iOS 16，并已有 `QwishApp` SwiftUI `@main` App 入口源码；`ios:swiftpm-smoke` 会真实运行 `QwishAppSmoke` 防回退。
- [x] **5.** `QwishCore` 已提供 `URLSession` API Client；`ios:swiftpm-smoke` 会真实运行 `QwishCoreSmoke` 覆盖登录 token、账号删除、Apple IAP callback request。
- [x] **6.** 原生会话已采用 Bearer token + Keychain，不依赖浏览器 cookie / localStorage / CSRF；`QwishUISmoke` / `QwishCoreSmoke` 覆盖 session view-model 和 token store。
- [x] **7.** `ios-native` 源码、`ios-native/QwishNative.xcodeproj/project.pbxproj`、Swift Package、根 `package.json` 与 `package-lock.json` 当前无 `WKWebView`、`UIWebView`、`WebKit.framework`、`SafariServices.framework`、`Capacitor`、`Cordova`、React Native / Expo / Ionic 或加载 `public/index.html` / `www/index.html` 的主壳代码/依赖；上线前继续用 `npm run ios:swiftpm-smoke -- --json` 和 `npm run ios:gate -- --json` 防回退。
- [x] **7a.** 原生 App 不再内置 `.example` 后端；`QwishAppLaunchConfiguration` 必须从 `QWISH_API_BASE_URL` 读取 HTTPS 后端，缺失 / 非 HTTPS / `.example` 会 fail closed 到原生配置错误页，`QwishAppSmoke` 覆盖该防回退。

## 二、原生 UI 与账号（5 条）

- [ ] **8.** Xcode App 工程已创建，首屏由 SwiftUI / UIKit 原生视图启动（当前 `ios-native/QwishNative.xcodeproj` 已有原生 iOS Application target，入口为 `Sources/QwishApp/QwishApp.swift`，通过本地 Swift Package 链接 `QwishAppSupport` / `QwishUI`，并已有 `Info.plist` / entitlements / `PrivacyInfo.xcprivacy` / Debug+Release xcconfig；但本机只有 Command Line Tools，缺符合当前上传门槛的 Xcode 26+iOS 26 SDK，也未生成模拟器/真机运行 evidence，所以不能打勾）。
- [ ] **9.** 登录、注册、退出、`/api/me` 已在真机或模拟器跑通（当前 `QwishSessionViewModel` 已有源码通路：login / register / currentUser / logout 走 `QwishAuthService`；真机/模拟器 evidence 未生成前不能打勾）。
- [ ] **10.** 首页、个人中心、仓库、野外、抽卡、商城至少有原生页面骨架和真实 API 数据流（当前源码骨架已覆盖 7 个核心屏幕，`QwishGameService` / `QwishGameDashboardViewModel` 已接入 `/api/me`、图鉴、野外、抽卡信息、`/api/gacha/pull` 单抽/十连和星辉商城数据源；由于 Xcode target 是 universal，`QwishRootView` 已在 compact size class 使用 iPhone TabView，在 regular size class 使用原生 `NavigationSplitView` 侧栏，避免 iPad 只是拉伸版 iPhone；真机/模拟器真实 API evidence 未生成前不能打勾）。
- [ ] **11.** 原生导航符合 iOS 习惯：iPhone compact TabView、iPad regular `NavigationSplitView`、安全区、返回手势、加载态、错误态完整。
- [ ] **12.** 先生成 `docs/prelaunch/ios-native-ui-operator-checklist-YYYY-MM-DD.md`，可用 `npm run ios:native-ui-capture-pack -- --operator <name> --device "iPhone 15 Pro" --ipad-device "iPad Pro 13-inch (M4)" --backend-url <url> --output-dir docs/prelaunch --json` 生成带 prompt 的模拟器截图 helper、`shasum -a 256` 哈希绑定 helper，并在截图目录放入默认 `ok=false`、带 12 条 `screenReviews`、3 条 `ipadScreenReviews` 和 `nativeRun` 同运行 metadata 的 `ios-native-ui-launch-readiness.json` 模板；如果需要快速采集第一版截图，可加 `--auto-capture --capture-delay <秒>` 自动启动每个 `QWISH_CAPTURE_TARGET` 并延时截图，但自动截图仍不替代逐屏人工审核。按清单确认完整 Xcode `xcodebuild` 可用，并从原生 Xcode App target 采集 12 张 compact 真实 PNG（基础 7 屏 + 抽卡单抽/十连 + 商城会员/金币道具/套装分段）和 3 张 iPad regular PNG（home/gacha/shop）；截图目录还必须包含 `ios-native-ui-launch-readiness.json`，确认 SwiftUI 原生运行、无 WebView/browser preview、导航/安全区正常、API 数据真实、12 生肖规则可见、抽卡概率与单抽/十连控件可见、商城 Apple IAP/未成年人限制及三类商品分段可见、商城/抽卡控件不裁切，并确认 iPad regular 使用 `NavigationSplitView` 侧栏而不是手机 TabView 放大布局；其中 `nativeRun` 必须证明 15 张截图来自同一个原生设备/模拟器运行、同一个 backend、同一个原生 build 和同一个 git commit，`screenReviews.<screen>` 与 `ipadScreenReviews.<screen>` 必须逐屏记录 `reviewed=true`、对应 PNG sha256 和人工观察备注；再生成 `docs/prelaunch/ios-native-ui-evidence-YYYY-MM-DD.json`，并通过 `npm run ios:native-ui-evidence -- --operator <name> --device <simulator/device> --base-url <url> --screenshots-dir <dir> --operator-checklist <checklist.md> --report <file> --json` 与 `npm run ios:gate -- --native-ui-evidence <file> --json` 校验；该 evidence 会输出 `nativeDeliveryAudit`，逐项证明 Xcode 原生 application target、SwiftUI `@main`、本地 Swift Package 链接、Info.plist/entitlements/xcconfig、iPad regular sidebar layout 和无 WebKit/Capacitor/web entry，也会拒绝 15 张有效截图之间复用相同 PNG 内容，且 `ios:gate` 会强制要求 `nativeDeliveryAudit.ok=true`，旧格式 native UI evidence 不能通过；没有完整 Xcode 检查、15 张真实模拟器/真机截图、同运行 `nativeRun` 和逐屏 readiness JSON 前不能打勾。

## 三、StoreKit 2 与数字商品（4 条）

- [ ] **13.** App Store Connect 已创建会员、金币包、星辉套装、改名卡商品，Product ID 与 `docs/ADR-IOS-NATIVE-APP-2026-06-04.md`、`ios-native/StoreKit/QwishStoreKitProductCatalog.json`、`ios-native/StoreKit/QwishLaunchLocalStoreKit.json` 和 Xcode 本地测试配置 `ios-native/StoreKit/QwishLaunch.storekit` 一致；本地 Xcode StoreKit Testing 前需要在原生 App scheme Run Options 挂载这份 `.storekit`。
- [ ] **14.** 原生端使用 StoreKit 2 拉取商品、购买、恢复购买、监听交易，不展示微信、支付宝、钱包抵扣或测试支付入口（当前 `QwishStoreKitService` + `QwishStoreKitViewModel` + `QwishShopView` 已有源码通路：Product ID catalog、本地 StoreKit setup manifest、`Product.products`、会员/金币包/星辉套装/改名卡 Apple IAP 下单、`appAccountToken`、purchase、`AppStore.sync()`、`Transaction.currentEntitlements`、`Transaction.unfinished`、`Transaction.updates`，并把 verified transaction 的 `productID`、`id`、`originalID`、`jwsRepresentation` 随 `/api/payment/callback/apple-iap` 校验请求提交给后端；只有后端确认后才 `finish()`，sandbox evidence 未生成前不能打勾）。
- [ ] **15.** 后端 Apple IAP 校验接口完成沙盒验收，按订单类型校验 product id 和 StoreKit 2 signed transaction 后发货（当前原生端为每个 Apple 订单接收服务端 UUID `appAccountToken`，购买时写入 StoreKit，并提交 `orderId + productId + transactionId + originalTransactionId + signedTransactionInfo`；后端通过 Apple 官方 App Store Server Library 校验 JWS 证书链、Bundle ID、环境、撤销状态、交易号、商品和 `appAccountToken`，且仅允许订单所属用户的原生 Bearer Token 调用。仍缺 App Store Connect 商品、数字 App ID、沙盒账号、真机/TestFlight 购买和后端验收 evidence）。
- [ ] **16.** 先生成 `docs/prelaunch/ios-storekit-operator-checklist-YYYY-MM-DD.md`，可用 `npm run ios:storekit-review-pack -- --operator <name> --device <simulator/device/TestFlight> --backend-url <url> --review-dir docs/prelaunch/ios-storekit-review-YYYY-MM-DD --output-dir docs/prelaunch --json` 生成 7 份默认 `ok=false` 的沙盒材料 JSON 模板、StoreKit readiness 模板和 `ios-storekit-sandbox-capture-YYYY-MM-DD.sh`；真实 StoreKit sandbox/TestFlight 运行前先确认 Xcode scheme Run Options 已挂载 `ios-native/StoreKit/QwishLaunch.storekit`，运行时录入 Product.products、V1/V2/V3、金币包、星辉套装、改名卡、restore 与后端 Apple IAP verification 的 productId、transactionId、originalTransactionId、orderId、signed JWS、`appAccountToken`、fulfillment 和 Notifications V2 字段；SHA 绑定 helper 会拒绝模板、重复材料或缺字段 JSON。`ios-storekit-launch-readiness.json` 必须把同一沙盒/TestFlight 账号、设备、backend、build/git commit、后端 run、时间窗口和逐文件 SHA 绑定到一次真实 StoreKit run；再通过 `ios:storekit-evidence` 与 `ios:gate` 校验。没有六类商品实购、恢复/未完成交易补发、JWS 后端验签、Notifications V2 退款同步和人工签核材料前不能打勾。

## 四、动画、素材与包体（3 条）

- [ ] **17.** 宠物待机、运动轨迹、捕捉、PK、抽卡动效使用 SwiftUI Canvas 播放 sprite sheet（当前 `QwishAnimation` 使用 `TimelineView` + `Canvas`；`QwishNativeCreatureSheets.json` 随包保存 438 只精灵的帧尺寸、列数、padding、fps 与远程路径，仅内置 1/12/25/101 四个审核/离线 PNG sheet；其余精灵从已验证的正式 HTTPS 同源 `/assets/creatures/sheets/{id}.webp` 按需加载并由 ImageIO 解码，失败时只回退到同一物种静态 PNG，不再错误显示 1 号精灵。仓库、首页 PK、当前野外遭遇和最新抽卡结果都传入真实 creature id；真机视觉 evidence 未生成前不能打勾）。
- [ ] **18.** iOS bundle 保持 0 GIF，且不把全部约 128.5 MiB WebP sheet 塞入安装包（当前仅约 190 KiB 全量元数据和四个 PNG sheet 随包；远程 sheet 使用 16 MiB 内存 / 192 MiB 磁盘 `URLCache`，单资源限制 8 MiB 并校验解码尺寸；渲染按 2px padding + fps 计算帧，最大 sprite 112pt、最大 scene scale 1.12，执行 `displayScale` 物理像素 snap、nearest-neighbor interpolation 和逐帧 Canvas 清屏，降低黑线、模糊和残影；完整 production bundle 与真机弱网 evidence 未生成前不能打勾）。
- [ ] **19.** 先生成 `docs/prelaunch/ios-animation-operator-checklist-YYYY-MM-DD.md`，可用 `npm run ios:animation-review-pack -- --operator <name> --device <simulator/device> --backend-url <url> --renderer "SwiftUI Canvas" --review-dir docs/prelaunch/ios-animation-review-YYYY-MM-DD --output-dir docs/prelaunch --json` 生成原生媒体采集指南、`ios-animation-recording-YYYY-MM-DD.sh` 录屏 helper、`shasum -a 256` 哈希绑定 helper 和默认 `ok=false` 的 `ios-animation-visual-quality.json`；需要快速采集候选视频时可加 `--auto-record --record-duration <秒> --record-warmup <秒>`，脚本会按 movement/capture/battle/gacha 自动启动对应 `QWISH_CAPTURE_TARGET` 并定长录制 MP4，但自动录制仍不替代人工视觉审核。按 `ios-native/Animation/QwishAnimationReviewManifest.json` 从原生 Xcode App target 采集 movement / capture / battle / gacha 四类视觉文件；movement 可从仓库出战精灵区域录制，capture 从野外页录制，battle 从首页 PK 演示录制，gacha 从抽卡页录制；`ios-animation-visual-quality.json` 必须把 `capture.nativeRunSessionId`、`capture.device`、`capture.renderer`、`capture.reviewDir`、`capture.appBuild`、`capture.appCommit`、`capture.screenScale`、`capture.captureSource`、`capture.startedAt`、`capture.completedAt`、`capture.sameNativeRunConfirmed=true`、`capture.reducedMotionFallbackReviewed=true` 绑定到同一次原生运行/构建/git commit/review 目录，并把 `fileReviews.<review>.reviewed=true`、对应媒体 `sha256` 和具体 `operatorNote` 逐项绑定到实际 review 文件；再生成 `docs/prelaunch/ios-animation-evidence-YYYY-MM-DD.json`，并通过 `npm run ios:animation-evidence -- --operator <name> --device <simulator/device> --renderer "SwiftUI Canvas" --review-dir <dir> --operator-checklist <checklist.md> --report <file> --json` 与 `npm run ios:gate -- --animation-evidence <file> --json` 校验；review pack 不会生成假截图/视频，低于 320x240、占位文件、跨 review 复用的重复截图/视频、未逐文件哈希绑定或 metadata 仍是占位/与命令参数不一致的视觉质量 JSON 都会被拒绝；没有 4 类真机视觉截图/视频和同一原生运行签核前不能打勾。

## 五、App Store 物料与合规（6 条）

- [ ] **20.** App Icon 1024、Launch Screen、iPhone 截图、必要 iPad 截图已准备（原创星愿/召唤台 App Icon 已替换旧球体构图，`ios-native/Xcode/QwishApp/Assets.xcassets` 已接入原生 Xcode target；由于 `TARGETED_DEVICE_FAMILY = "1,2"` 支持 iPad，正式截图必须来自当前原生 Xcode build 的模拟器/真机运行，HTML screenshot template 只算排版彩排，不能替代 native captures。`ios:app-store-evidence` 会同时校验 5 张 1290x2796 iPhone PNG 和 5 张 2064x2752 iPad PNG，并要求 `nativeAssetCatalog=true`；最终 readiness 还必须绑定 backend、原生 build、git commit、隐私标签、审核备注和每张截图 SHA）。
- [ ] **21.** 隐私政策、用户协议、账号删除入口、未成年人保护说明已在 App 和 Review Notes 可达（当前后端 `/api/user/delete-account` 已恢复 App 内发起删除请求，30 天保留期内可 `/api/user/delete-account/cancel` 撤销；`QwishProfileView` 已有“申请删除账号 / 撤销删除请求”原生按钮，并已通过 SwiftUI `navigationDestination` 打开原生隐私政策、用户协议、未成年人保护说明页；`public/privacy.html` / `public/terms.html` 已删除旧 `[NG 待填]`、管理员邮箱和 ICP 硬占位，并改为 App Store Connect 销售方 / Support URL / 正式域名备案后更新的事实口径；正式提交前仍需用最终 backend、Support URL、Review Notes 重新生成 App Store evidence）。
- [ ] **22.** App Privacy 标签按真实数据采集填写，尤其账号、联系方式、购买、诊断、学习数据；结构化 source of truth 为 `docs/IOS_APP_PRIVACY_LABELS.json`，Xcode target 已打包 `ios-native/Xcode/QwishApp/PrivacyInfo.xcprivacy`。两者必须保持一致并由 `ios:app-store-evidence` 校验；当前原生源码未使用 required-reason API，后续增加 native dependency/API 时必须重新审计。
- [ ] **23.** 抽卡概率、数字商品价格、会员权益、未成年人充值限制在 App 内清晰展示（当前 `QwishGachaView` 已读取 `/api/gacha/info.rarityWeight` 并在原生“概率公示”区展示普通/精良/稀有/史诗/传说比例，同时声明 12 生肖不进入野外捕捉池；`QwishShopView` 已用原生 section 展示 App Store 价格口径、Apple IAP 发货校验、V1/V2/V3 会员每日知识天梯额度和 8/16/18 岁充值限额；正式截图/evidence 未生成前不能打勾）。
- [ ] **24.** 审核备注包含测试账号、后端地址、IAP 沙盒说明、核心玩法入口；发布单明确记录首发 storefront 范围。若包含中国大陆，必须先补齐 App Store Connect 接受的 App 备案/ICP 信息和适用的游戏版号材料；材料未齐则首版排除中国大陆，不填占位编号。
- [ ] **25.** 先生成 `docs/prelaunch/ios-app-store-operator-checklist-YYYY-MM-DD.md` 和 `docs/prelaunch/ios-app-store-review-YYYY-MM-DD/ios-app-store-submission-readiness.json`；推荐用 `npm run ios:app-store-review-pack -- --operator <name> --backend-url <final HTTPS url> --test-account <note> --iap-notes <note> --output-dir docs/prelaunch --json` 同时生成 fail-closed submission readiness、截图生成 helper、SHA 绑定 helper 和 operator checklist。SHA 绑定 helper 和 `ios:app-store-evidence` 都会先拒绝空文件、文本占位、无效 PNG 签名、非 1290x2796 的 iPhone 截图、非 2064x2752 的 iPad 截图和跨 iPhone/iPad 槽位复用的重复截图内容；按清单补齐 App Store 物料、隐私标签、审核备注、同提审 metadata、`submissionRun.startedAt/completedAt`、5 张 iPhone 截图、5 张 iPad 截图及每张截图 sha256；再生成 `docs/prelaunch/ios-app-store-evidence-YYYY-MM-DD.json`，并通过 `npm run ios:app-store-evidence -- --operator <name> --backend-url <url> --test-account <note> --iap-notes <note> --submission-readiness <readiness.json> --screenshot-dir <dir> --operator-checklist <checklist.md> --report <file> --json` 与 `npm run ios:gate -- --app-store-evidence <file> --json` 校验。

## 六、真机 QA 与发布节奏（5 条）

- [ ] **26.** iPhone 小屏、标准屏、大屏至少三档真机或模拟器通过核心流程。
- [ ] **27.** 弱网、断网、冷启动、后台恢复、Keychain token 失效、401 重登流程通过。
- [ ] **28.** StoreKit 沙盒购买、未完成交易补发、恢复购买通过；App Store Server Notifications V2 的 `TEST` / `REFUND` / `REVOKE` / `REFUND_REVERSED` 已在最终 HTTPS 后端验收，通知 UUID 幂等且退款/撤销/恢复权益同步策略通过。
- [ ] **29.** TestFlight 内测至少 24 小时，崩溃、内存、动画帧率、客服反馈无 P0/P1。
- [ ] **30.** `npm run ios:gate -- --json` 输出 `status: "go"` 后，才进入 App Store Review；默认读取最新 iOS evidence，正式归档时也可以显式传 `--native-ui-evidence <file> --storekit-evidence <file> --animation-evidence <file> --app-store-evidence <file>` 锁定材料版本。

---

## Evidence JSON 形状

`ios-native-ui-evidence`：

```json
{
  "ok": true,
  "noWebViewWrapper": true,
  "screens": {
    "login": true,
    "home": true,
    "warehouse": true,
    "wild": true,
    "gacha": true,
    "shop": true,
    "profile": true
  },
  "nativeUiReadiness": {
    "ok": true,
    "checks": {
      "nativeSwiftUiConfirmed": true,
      "noWebViewWrapperConfirmed": true,
      "zodiacWildCaptureRuleVisible": true,
      "gachaProbabilityDisclosureVisible": true,
      "shopAppleIapDisclosureVisible": true
    },
    "defects": {
      "webViewOrBrowserPreview": false,
      "croppedOrOverflowingLayout": false,
      "thirdPartyPaymentEntry": false
    }
  }
}
```

`ios-storekit-evidence`：

```json
{
  "ok": true,
  "storeKit2": true,
  "sandboxPurchase": true,
  "restorePurchase": true,
  "backendVerified": true,
  "productIds": [
    "com.qwish.membership.v1",
    "com.qwish.membership.v2",
    "com.qwish.membership.v3",
    "com.qwish.coin_pack.100",
    "com.qwish.starshop.set.common",
    "com.qwish.item.rename_card"
  ],
  "storeKitReadiness": {
    "ok": true,
    "checks": {
      "appleIapOnlyConfirmed": true,
      "noThirdPartyPaymentEntry": true,
      "membershipV1V2V3Purchased": true,
      "backendReceiptVerified": true
    },
    "defects": {
      "thirdPartyPaymentEntry": false,
      "receiptNotVerified": false,
      "duplicateFulfillment": false
    }
  }
}
```

`ios-animation-evidence`：

```json
{
  "ok": true,
  "renderer": "SpriteKit",
  "reviewManifest": {
    "ok": true
  },
  "spriteSheet": true,
  "noGifInBundle": true,
  "reviewed": {
    "movement": true,
    "capture": true,
    "battle": true,
    "gacha": true
  }
}
```

`ios-app-store-evidence`：

```json
{
  "ok": true,
  "icon1024": true,
  "launchScreen": true,
  "nativeAssetCatalog": true,
  "screenshots": true,
  "ipadScreenshots": true,
  "privacyLabels": true,
  "privacyManifest": true,
  "reviewNotes": true,
  "accountDeletion": true,
  "minorProtection": true
}
```
