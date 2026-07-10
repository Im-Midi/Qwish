# ADR: iOS 正式版采用原生 App

**日期**：2026-06-04
**状态**：Accepted
**决策人**：NG + Codex
**范围**：校园宠物-Qwish iOS 上线、支付、动画资产、客户端工程路线

## 结论

Qwish iOS 正式上线版采用 **原生 iOS App**，首选技术栈为 **SwiftUI + StoreKit 2 + URLSession + SpriteKit/SwiftUI Canvas 动画层**。

现有 Web 版继续作为桌面/浏览器版本、运营后台和产品验证环境。Capacitor/WKWebView 包壳只允许作为短期 QA、真机预览或紧急兜底，不作为 App Store 正式上线架构。

2026-06-04 复核 Apple App Review Guidelines 后再次确认：正式 iOS 版不能按“把现有 Web 塞进容器”的方式上线。WKWebView 可以作为局部能力使用，例如帮助中心、公告、活动规则页或临时 QA 预览，但 App 的首屏、核心导航、账号、商城/抽卡、仓库、野外、战斗和支付必须是原生体验与原生系统能力。

2026-06-05 根据 NG 再次确认：“iOS 不上一个换壳的”。因此后续执行口径冻结为：Web 版继续作为业务验证、桌面端和运营后台；iOS 版独立原生实现核心用户体验，复用后端 API、原创资产、sprite sheet manifest 和玩法规则，但不把整站包进 WebView 作为 App Store 交付物。

2026-06-06 再确认：TestFlight / App Store 交付物只能来自 `ios-native/QwishNative.xcodeproj` 的原生 iOS Application target。任何 WKWebView、Capacitor、Cordova 或把 `public/` 目录加载进容器的方案，只能作为本地 QA 预览或应急演示，不能用于填充 native UI、StoreKit、动画或 App Store evidence。

这不是为了追求技术洁癖，而是为了降低三类风险：

- **审核风险**：Guideline 4.2 明确要求 App 具备超过重新打包网站的功能、内容和 UI。
- **支付风险**：数字商品、会员、游戏货币、抽卡相关购买必须按 Apple IAP / StoreKit 2 合规处理。
- **体验风险**：宠物运动轨迹、PK 特效、抽卡翻牌、弱网缓存和系统返回手势等核心体验，用原生层更容易做到稳定、顺滑、可解释。

## 为什么不做换壳

- App Store Review Guideline 4.2 要求 App 具备超过“重新打包网站”的功能、内容和 UI。Qwish 是学习 + 宠物收集 + 动画战斗产品，正式 iOS 体验应当像 App，而不是网页容器。
- App Store Review Guideline 3.1.1 要求在 App 内解锁数字内容、订阅、游戏货币、关卡或高级功能时使用 Apple In-App Purchase。Qwish 的会员、金币包、改名卡、装备套装都属于数字内容，iOS 端不能显示微信、支付宝或测试支付。
- 原生端可以更可靠地处理 StoreKit、沙盒测试、恢复购买、退款/续订通知、家长控制、离线缓存、系统权限和 App Store 元数据。
- 宠物运动轨迹、PK 战斗特效、抽卡动效在原生端可以用 SpriteKit 或 SwiftUI Canvas 播放 sprite sheet，继续保持“小体积 + 高视觉表现”，不回退 GIF。

官方参考：

- Apple App Review Guidelines 4.2 Minimum Functionality：App 应提供超过重新打包网站的功能、内容和 UI。https://developer.apple.com/app-store/review/guidelines/
- Apple App Review Guidelines 3.1.1 In-App Purchase：数字内容、订阅、游戏货币、付费功能应使用 IAP。https://developer.apple.com/app-store/review/guidelines/#in-app-purchase
- Apple In-App Purchase overview：IAP 应通过 App Store Connect、StoreKit framework 和 In-App Purchase APIs 配置、拉取商品、处理支付并交付商品。https://developer.apple.com/in-app-purchase/
- App Store Connect IAP configuration: https://developer.apple.com/help/app-store-connect/configure-in-app-purchase-settings/overview-for-configuring-in-app-purchases/

## 不提交换壳的执行边界

- 不把 `public/` 静态站点直接塞进 WKWebView/Capacitor 后提交 App Store。
- 不把 Capacitor/Tauri/任意 WebView 打包工具产物标记为正式 iOS 上线版本。
- 不在正式 iOS 版里保留浏览器 cookie/session 依赖；原生端只走 Bearer token + Keychain。
- 不在正式 iOS 版里展示微信、支付宝、钱包抵扣或测试支付入口。
- 不在正式 iOS bundle 里保留 GIF；动画使用 sprite sheet/manifest，由 SpriteKit 或 SwiftUI Canvas 播放。
- Web/Capacitor 只可用于临时真机预览、QA 截图、应急验证；任何这类临时壳都不能被标记为正式上线交付物。
- 可以复用现有后端 API、原创宠物资产、sprite sheet manifest、玩法规则和运营后台；不需要重写服务端或丢掉 Web 版本。

## 原生上线验收口径

执行清单见 `docs/IOS_LAUNCH_CHECKLIST.md`。自动门禁：

```bash
npm run ios:gate -- \
  --native-ui-evidence docs/prelaunch/ios-native-ui-evidence-YYYY-MM-DD.json \
  --storekit-evidence docs/prelaunch/ios-storekit-evidence-YYYY-MM-DD.json \
  --animation-evidence docs/prelaunch/ios-animation-evidence-YYYY-MM-DD.json \
  --app-store-evidence docs/prelaunch/ios-app-store-evidence-YYYY-MM-DD.json \
  --json
```

如果只是想先看当前缺什么，执行：

```bash
npm run ios:evidence-pack -- --output-dir docs/prelaunch --json
```

该命令会写出 iOS no-go 报告和原生 evidence 模板；临时 WebView / Capacitor 预览不能填充这些正式上架 evidence。

该门禁默认 no-go；缺少 Xcode 原生页面、StoreKit 沙盒购买、原生动画和 App Store 物料 evidence 时，不允许把临时 WebView/Capacitor 预览误标为正式 iOS 上架版本。

正式 iOS 交付物必须满足以下标准，才可进入 TestFlight / App Store Review 准备：

- Xcode 工程首屏由 SwiftUI 原生视图启动，不以 `WKWebView` 加载 `public/index.html` 作为主界面。
- 首页、登录注册、仓库、野外、抽卡、商城、个人中心至少有原生 SwiftUI 页面骨架和真实 API 数据流。
- 会话使用 `Authorization: Bearer <token>` + Keychain，不依赖浏览器 cookie、localStorage 或 CSRF token。
- 数字商品购买由 StoreKit 2 拉取商品、购买、恢复购买、监听交易，再提交后端 Apple IAP 校验接口。
- 宠物待机、移动轨迹、PK 战斗、抽卡翻牌等核心动效使用 SpriteKit 或 SwiftUI Canvas 播放 sprite sheet/manifest，不使用 GIF。
- 临时 Capacitor/WKWebView 版本只能用于真机视觉预览、QA 截图或应急演示；它的存在不能抵消原生页面、StoreKit、Keychain 和动画层的验收要求。

## 继续复用的项目资产和能力

- 后端 API：登录/注册、`/api/me`、野外、仓库、抽卡、星辉商城、会员、订单、Apple IAP 回调。
- 原创精灵数据：`server/data/creatures.json`，当前 438 只。
- 运行时动画策略：随包携带 438 条轻量 manifest 和 4 个关键 PNG sheet；其余静态 WebP sheet 从正式 HTTPS 同源按需下载、ImageIO 解码并写入有界磁盘缓存，再由 Canvas 按帧播放。iOS 包保持 0 GIF，也不打包全部约 128.5 MiB sheet。
- 商城与抽卡规则：12 生肖不进入野外捕捉池，只能合成或商城/抽卡获得。
- SpriteCook / imagegen 资产生成流程：SpriteCook 可用且授权记录完整时优先；不可用时优先 `imagegen` 生成自有位图。

## 原生 iOS 模块拆分

1. App Shell：SwiftUI Tab / NavigationStack，包含首页、仓库、野外、抽卡、商城、个人中心。当前 `ios-native` 已新增 `QwishNative.xcodeproj` 原生 iOS Application target、`QwishApp` SwiftUI `@main` 入口、`QwishAppSupport` 启动配置和 `QwishUI` SwiftPM target，源码层面提供登录、首页、仓库、野外、抽卡、商城、个人中心骨架；个人中心已接入账号删除、原生隐私政策/用户协议/未成年人保护页、用户反馈提交、反馈历史、管理员回复和诊断上报；首页已可用 Bearer API 调 `/api/daily`、`/api/lesson/start`、`/api/lesson/answer`、`/api/daily/claim` 完成每日训练和领奖，调 `/api/learning/path`、`/api/learning/path/:nodeId/challenge/start`、`/api/learning/path/:nodeId/challenge/answer` 完成学习路径节点挑战，调 `/api/knowledge-ladder/status`、`/api/knowledge-ladder/next`、`/api/knowledge-ladder/answer` 完成知识天梯状态、启航出题、fingerprint/answerToken 验证答题，通过 `/api/wrongbook`、`/api/wrongbook/retry`、`/api/lesson/answer` 完成错题本同知识点复练，并通过 `/api/dungeons`、`/api/dungeons/start`、`/api/lesson/answer` 完成学习副本进入、答题和通关奖励结算；首页还可通过 `/api/friends`、`/api/users/search`、`/api/friends/requests*`、`/api/friends/:userId/pokemon`、`/api/private/messages*` 完成原生好友、只读好友宠物和私信流程，通过 `/api/coop/dungeons/sessions*` 完成原生共同副本邀请、加入、开始、提交结算和取消，并通过 `/api/pokedex` 展示已见/已捕获/总数图鉴进度；仓库已可调 `/api/me/active-pet` 切换出战精灵，并结合 `/api/pokemon` 与 `/api/pokedex` 展示物种、属性、稀有度、来源、种族值和图鉴记录；野外已可调 `/api/wild/encounter` + `/api/wild/catch` 完成基础遭遇/捕捉，并可通过 `/api/battle/wild-challenge` + `/api/battle/wild-retry` 处理需要 PK 胜利后才能捕捉的遭遇；抽卡已可调 `/api/gacha/pull` 并在原生页展示 `/api/gacha/info.rarityWeight` 概率公示，商城已在原生页展示 Apple IAP 价格口径、会员权益和未成年人充值限制；可用 `swift run QwishAppSmoke` / `swift run QwishUISmoke` 做编译烟测；正式上架仍需要完整 Xcode 环境、模拟器/真机运行截图和 TestFlight evidence。
2. Auth：原生登录/注册、会话续期、退出；后端已支持 Bearer `apiToken`，原生端不依赖浏览器 cookie 行为。
3. API Client：URLSession + Codable models；统一错误、重试、401 处理。
4. Pet Animation：SwiftUI Canvas 播放 sprite sheet。禁止 GIF；4 个关键场景使用内置 PNG sheet，其他 434 只精灵使用同源 HTTPS WebP sheet 按需缓存，解码失败时只回退同物种静态 PNG。所有远程路径、尺寸、padding 与 fps 均来自随包 manifest，并限制下载大小与缓存容量。
5. Store：StoreKit 2 拉取商品、购买、恢复购买、交易监听；原生商城用 `QwishStoreKitViewModel` 创建 `apple-iap` pending 订单（会员、金币包、星辉套装、改名卡），再把 StoreKit receipt 提交到 `/api/payment/callback/apple-iap`，由后端按订单校验 product id 并发货。
6. Local Cache：随包缓存全量 sprite sheet manifest 和关键离线 PNG；运行时用 16 MiB 内存 / 192 MiB 磁盘 `URLCache` 缓存按需 WebP，支持弱网与重复访问且不膨胀安装包。
7. Compliance：隐私政策、用户协议、账号删除入口、未成年人保护、充值限额、随机抽卡概率展示、App Privacy 填报；源码层面已把抽卡概率、Apple IAP 价格口径、会员权益和未成年人充值限额放入原生 Gacha / Shop 页面。

## 商品 ID 约定

后端和 Web 兼容 guard 已使用以下 product id，原生端必须保持一致：

| 商品 | Apple Product ID |
|---|---|
| V1 会员 | `com.qwish.membership.v1` |
| V2 会员 | `com.qwish.membership.v2` |
| V3 会员 | `com.qwish.membership.v3` |
| 改名卡 | `com.qwish.item.rename_card` |
| 金币包 | `com.qwish.coin_pack.{qty}` |
| 星辉套装 | `com.qwish.starshop.set.{setSuffix}` |

## 分阶段计划

### Phase 0：冻结换壳路线

- `docs/NG_IOS_QUICKSTART_WINDOWS_MAC.md` 标记为历史/临时预览方案。
- Web 端保留 iOS 兼容 guard：如果被包壳运行，数字商品只能进入 Apple IAP bridge，不显示第三方支付。
- 不新增正式 Capacitor 工程，不把 WebView 当上线交付物。

### Phase 1：创建原生 iOS 工程

- 当前 `ios-native/QwishNative.xcodeproj` 已把 `QwishApp` 作为原生 iOS Application target，并通过本地 Swift Package 挂载 `QwishAppSupport` / `QwishUI`。
- SwiftUI 首屏、登录、`/api/me`、首页用户态打通。
- 使用 `/api/register` / `/api/login` 的 `issueApiToken: true` 或 `client: "ios"` 签发 Bearer token，并存入 Keychain。
- 建立 API models 与会话存储；所有 native API 请求带 `Authorization: Bearer <token>`。

### Phase 2：StoreKit 2 闭环

- App Store Connect 创建 IAP 商品。
- 原生端拉取商品、购买、恢复购买、交易监听。
- 后端继续校验 Apple product id 与订单类型一致，不信任客户端传入价格或 product id。
- TestFlight + sandbox 账号完成至少会员、金币包、套装、改名卡四类购买。

### Phase 3：玩法 UI 原生化

- 仓库、野外探索、抽卡、商城用 SwiftUI 重建。
- 宠物运动轨迹和 PK 特效迁移到 SpriteKit/Canvas 层。
- 确认 Mac/Web 版本继续作为管理和桌面端，不阻塞 iOS 原生迭代。

### Phase 4：上架准备

- App Icon 1024、Launch Screen、截图、隐私标签、年龄分级、审核备注。
- 未成年人充值限制、实名/监护人策略、抽卡概率展示；当前原生 Gacha / Shop 页面已补源码展示，仍需最终真机截图和 App Store evidence。
- 性能压测：包体、冷启动、弱网、内存峰值、动画帧率。

## 当前代码边界

本轮已把现有 Web/兼容壳的 iOS 支付路径改为 fail-closed：

- iOS 兼容运行时创建订单时传 `paymentProvider: "apple-iap"`。
- `openPaymentMethodModal()` 在 iOS 兼容运行时直接进入 Apple IAP bridge，不渲染微信、支付宝、钱包抵扣或 STUB 测试支付。
- Apple IAP 回调按订单类型映射 product id，收据里没有匹配 product id 时拒绝发货。
- Native API auth 已补：注册/登录可按需签发 Bearer `apiToken`，受保护 API 可用 Bearer token 访问且不需要浏览器 cookie/CSRF；服务端只保存 token hash，`POST /api/logout` 可撤销当前 token。
- `ios-native` 已补 `QwishNative.xcodeproj`、`QwishApp` SwiftUI `@main` 入口和 `QwishUI` SwiftUI 页面骨架：`QwishRootView` 使用 `TabView`，核心屏幕包括登录、首页、仓库、野外、抽卡、商城、个人中心；`QwishHomeView` 已可原生加载每日任务状态、开始 5 题训练、提交训练答案、领取每日奖励，加载学习路径、开始下一节点挑战、提交答案并按后端返回刷新 user/path，也会通过 `/api/knowledge-ladder/status` 展示知识天梯开放状态、今日额度、海岸进度与历史记录，并通过 `/api/knowledge-ladder/next` + `/api/knowledge-ladder/answer` 完成原生天梯启航、答题和 fingerprint/answerToken 校验回传；还会通过 `/api/wrongbook` 展示待复习错题并通过 `/api/wrongbook/retry` + `/api/lesson/answer` 完成同知识点复练，通过 `/api/dungeons` 展示年级可用学习副本并通过 `/api/dungeons/start` + `/api/lesson/answer` 完成副本答题、每日计数和通关奖励结算，通过 `/api/friends`、`/api/users/search`、好友申请/同意/拒绝/删除、`/api/friends/:userId/pokemon` 和 `/api/private/messages*` 完成好友、只读好友宠物、私信记录和发送，通过 `/api/coop/dungeons/sessions*` 完成共同副本会话列表、邀请、加入、开始、提交结算和取消，并通过 `/api/pokedex` 展示图鉴进度；`QwishWarehouseView` 已可原生切换出战精灵并刷新 active pet，同时显示物种属性、稀有度、来源、种族值和图鉴见过/捕获记录；`QwishWildView` 已可原生寻找野外精灵、对需要 PK 的遭遇发起挑战、消耗每日再战次数、胜利后投出可用卡牌捕捉，后端继续负责战斗结算、捕捉资格、捕捉概率、扣球、图鉴和 12 生肖不可野外捕捉规则；`QwishGachaView` 已展示服务端 `rarityWeight` 概率公示和生肖获取限制；`QwishShopView` 已接入 StoreKit 商品加载、恢复购买和 Apple IAP 购买按钮，并展示 App Store 价格口径、V1/V2/V3 会员权益和未成年人充值限制；`QwishAppSmoke` / `QwishCoreSmoke` / `QwishUISmoke` 用于编译烟测。

这只是防止临时包壳误用第三方支付，不代表正式 iOS 仍走 WebView。正式 iOS 必须另建原生客户端。
