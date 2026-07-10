# 校园宠物 v1.0 正式发布

> 发布日期：2026-06-04（上线预备基线）
> 版本号：v1.0.0
> 适用对象：小学高年级 / 初中学生 + 家长 + 教师

---

## 发布基线

- **代码回滚点**：`v1.0-rollback`
- **复核命令**：`git rev-parse v1.0-rollback^{}`
- **冷备指针**：`/Users/ng/pet-paradise-prelaunch-backups/latest-prelaunch-backup.json`
- **发布基线漂移检查**：`npm run release:baseline-check -- --latest /Users/ng/pet-paradise-prelaunch-backups/latest-prelaunch-backup.json --json`，确认 HEAD、`v1.0-rollback`、latest 冷备 commit 和 db sha256 一致
- **备份验证**：`npm run backup:verify -- --latest /Users/ng/pet-paradise-prelaunch-backups/latest-prelaunch-backup.json --json`
- **生产环境脱敏留证 CLI**：`npm run prelaunch:production-env-evidence -- --operator <执行人> --report <evidence.json> --json`
- **生产环境 evidence**：`docs/prelaunch/production-env-evidence-2026-06-04.json` 已通过；本机预发布 production profile 位于 `/Users/ng/.pet-paradise-production.env`（仓库外、权限 600、不提交密钥），`SESSION_SECRET`、admin 强密码、危险开关关闭均已脱敏留证；迁移正式生产机时需在目标环境重跑。
- **每日备份 CLI**：`npm run backup:daily -- --backup-root <external-or-mounted-backup-root> --json`
- **每日备份计划留证 CLI**：`npm run prelaunch:daily-schedule-evidence -- --backup-root <daily-backup-root> --schedule-kind <kind> --schedule-evidence "<计划任务说明>" --report <evidence.json> --json`
- **每日备份计划 evidence**：`docs/prelaunch/daily-backup-schedule-evidence-2026-06-04.json` 已通过，本机 macOS LaunchAgent `com.qwish.pet-paradise.daily-backup` 每天 03:15 运行 `backup-daily.mjs`
- **网络 / HTTPS 留证 CLI**：`npm run prelaunch:network-evidence -- --url https://<正式域名> --firewall-mode reverse-proxy --firewall-evidence "<规则说明>" --report <evidence.json> --json`，最终公开域名会同时校验 DNS 解析与 TLS 证书可信/域名匹配/未过期。
- **网络 / HTTPS evidence**：`docs/prelaunch/network-evidence-2026-06-04.json` 是临时 localtunnel HTTPS reverse proxy rehearsal 的 NO-GO 记录；正式域名/服务器变更时必须重跑，并得到 `/api/health` 200/status ok、`probes.dns.ok=true`、`probes.tls.ok=true` 和 `checklist.satisfiedByThisEvidence=true` 才能作为 #5 最终证据。
- **手工 Happy Path 留证 CLI**：`npm run prelaunch:manual-e2e-evidence -- --operator <测试人> --url <最终公网生产URL> --browser <浏览器/设备> --all-pass --animation-reviewed --rewards-reviewed --feel-reviewed --artifact-dir <dir> --require-artifacts --report <evidence.json> --json`，要求 15 条 Happy Path 全过且每条都有截图或视频 artifact；最终 evidence 必须绑定最终公网生产域名，localtunnel/ngrok/Cloudflare Tunnel/localhost/内网地址只可做排练；PNG/JPEG artifact 必须可读且至少 320x240，1x1 占位图、空文件、文本假图、跨 case 复用的重复 artifact 文件会被拒绝；artifact source of truth 为 `docs/E2E_ARTIFACT_MANIFEST.json`
- **手工 Happy Path 执行包 CLI**：`npm run prelaunch:manual-e2e-run-pack -- --operator <测试人> --url <URL> --browser <浏览器/设备> --output-dir docs/prelaunch --json`，汇总 fixture/API/browser readiness、生成 operator checklist、列出正式 artifact 目录与最终 evidence 命令；该执行包不替代 `manual-e2e-evidence-*.json`、15 份正式 artifacts、`manual-e2e-launch-readiness.json` 或人工签字
- **手工 Happy Path artifact pack CLI**：`npm run prelaunch:manual-e2e-artifact-pack -- --operator <测试人> --url <URL> --browser <浏览器/设备> --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD --output-dir docs/prelaunch --json`，按 `docs/E2E_ARTIFACT_MANIFEST.json` 写出 `manual-e2e-artifact-capture-YYYY-MM-DD.sh` 和 `manual-e2e-artifact-guide.md`，用 macOS `screencapture -i` 逐条保存 15 份正式 artifact；同时提示 `npm run prelaunch:manual-e2e-candidate-artifacts -- --url <URL> --timeout-ms 60000 --artifact-dir <dir> --report <candidate.json> --json` 可用真实浏览器 CDP 预填带临时 case marker 的同名 PNG 候选图；不生成假截图、不填写 readiness、不替代人工 Happy Path 或最终 evidence
- **手工 Happy Path review board CLI**：`npm run prelaunch:manual-e2e-review-board -- --operator <测试人> --url <URL> --browser <浏览器/设备> --artifact-dir <正式artifact目录> --candidate-dir <候选artifact目录> --output-dir docs/prelaunch --json`，生成静态 HTML，把 15 条 case、正式/候选缩略图、fail-closed readiness 草稿和最终 evidence 命令放在一页；它仍是人工审阅辅助，不替代正式 artifacts、readiness JSON、人工签字或 `launch:gate`
- **手工 Happy Path readiness 模板 CLI**：`npm run prelaunch:manual-e2e-readiness-template -- --operator <测试人> --url <URL> --browser <浏览器/设备> --artifact-dir <dir> --json`，生成 fail-closed 的 `manual-e2e-launch-readiness.json` 模板；默认 `ok=false`，只供人工跑完 15 条后填写，不替代正式 artifacts 或最终 evidence
- **手工 Happy Path blocker 诊断 CLI**：`npm run prelaunch:manual-e2e-diagnostics -- --artifact-dir <dir> --manual-e2e-evidence <file> --url <最终公网生产URL> --browser <浏览器/设备> --report <manual-e2e-diagnostics.json> --json`，复用正式 `manual-e2e-evidence` 的 artifact/readiness 校验，列出最终域名、15 份正式 artifact、重复/无效 artifact 和 `manual-e2e-launch-readiness.json` 缺口；诊断不替代人工 Happy Path 或最终 evidence
- **F12 Console 留证 CLI**：`npm run prelaunch:console-evidence -- --operator <测试人> --url <URL> --browser <浏览器/设备> --home <说明> --battle <说明> --warehouse <说明> --pokedex <说明> --training <说明> --report <evidence.json> --json`
- **F12 Console evidence**：`docs/prelaunch/console-evidence-2026-06-04.json` 已通过；来源为 Chrome CDP 自动化 smoke，覆盖 home / battle / warehouse / pokedex / training，console errors、runtime exceptions 和 failed requests 均为 0。
- **浏览器矩阵留证 CLI**：`npm run prelaunch:browser-matrix-evidence -- --operator <测试人> --url <URL> --chrome <说明+截图路径> --firefox <说明+截图路径> --edge <说明+截图路径> --screenshot-dir <dir> --require-screenshots --probe-installed --require-installed --report <evidence.json> --json`，记录 Chrome / Firefox / Edge 的本机安装路径、版本和截图文件状态，防止只靠文字说明把未安装或未实际打开页面的浏览器标成通过
- **Edge blocker 诊断 CLI**：`npm run prelaunch:edge-diagnostics -- --screenshot-dir <dir> --url <target-url> --probe-launch --timeout-ms 6000 --report <edge-diagnostics.json> --json`，当 Edge 已安装但无法打开或缺 `edge-home.png` 时，记录 app 版本、xattr、codesign、目标 URL 可达性、截图缺口、headless screenshot / CDP launch probe 结果和修复建议；诊断不替代浏览器矩阵 evidence
- **商城/抽卡视口诊断 CLI**：`npm run prelaunch:shop-gacha-layout -- --screenshot-dir docs/prelaunch/shop-gacha-layout-screenshots-YYYY-MM-DD --report docs/prelaunch/shop-gacha-layout-diagnostics-YYYY-MM-DD.json --json`，在真实浏览器里验证 MacBook Air 1440x800 与移动参考视口下抽卡/装备商城无横向溢出、关键操作在首屏、首屏图片不裂；本轮补充 in-app Browser 截图 evidence：`docs/prelaunch/shop-gacha-layout-diagnostics-2026-06-05.json`
- **外置双备 CLI**：`npm run backup:mirror-external -- --latest <latest-prelaunch-backup.json> --dest <external-1> --dest <external-2> --evidence <evidence.json> --json`
- **外置双备 evidence**：`docs/prelaunch/external-backup-evidence-2026-06-13.json` 已通过，当前 rollback 冷备已镜像到 SynologyDrive 与 iCloud CloudDocs 两处并完成 restore rehearsal
- **上线总门禁**：`npm run launch:gate -- --latest <latest-prelaunch-backup.json> --json` 汇总生产 env、备份、cron、浏览器 smoke、人工验收 evidence 并输出 GO / NO-GO
- **发布证据包 CLI**：`npm run prelaunch:evidence-pack -- --latest <latest-prelaunch-backup.json> --output-dir docs/prelaunch --json`，写出 `launch-gate-*.json` 和 `launch-evidence-pack-*.md`，列明所有 blocker 的下一步命令
- **Web + iOS 合并解阻队列 CLI**：`npm run launch:unblock-queue -- --latest <latest-prelaunch-backup.json> --output-dir docs/prelaunch --json`，同时读取 Web `launch:gate` 与 iOS `ios:gate`，写出 `launch-unblock-queue-*.json/.md`，把人工 Happy Path、Edge 截图、Xcode/StoreKit/原生动画等剩余 blocker 合并成一张执行队列
- **iOS 原生上架门禁**：`npm run ios:gate -- --json` 默认读取最新 `docs/prelaunch/ios-*-evidence-*.json`；正式归档可显式传 `--native-ui-evidence <file> --storekit-evidence <file> --animation-evidence <file> --app-store-evidence <file>` 锁定材料版本，防止把 WebView / Capacitor 预览误标为正式 App Store 上架版本
- **iOS 原生证据包 CLI**：`npm run ios:evidence-pack -- --output-dir docs/prelaunch --json`，写出 `ios-launch-gate-*.json` 和 `ios-evidence-pack-*.md`，列明 SwiftUI、StoreKit 2、原生动画、App Store 物料缺口，并默认引用最新 `ios-swiftpm-smoke-*.json` 作为 supporting native compile evidence
- **iOS 原生执行包 CLI**：`npm run ios:native-run-pack -- --operator <测试人> --device <iPhone/Simulator/TestFlight> --backend-url <URL> --output-dir docs/prelaunch --json`，生成 Native UI、StoreKit 2、Native Animation 三套 operator checklist 和统一执行包；该执行包不替代 Xcode/设备截图、StoreKit sandbox 或原生动画视觉 evidence
- **iOS 原生 review board CLI**：`npm run ios:native-review-board -- --operator <测试人> --device <iPhone/Simulator/TestFlight> --backend-url <URL> --native-ui-dir <dir> --storekit-dir <dir> --animation-dir <dir> --output-dir docs/prelaunch --json`，生成静态 HTML，把 Native UI、StoreKit 2、Native Animation 三条 evidence 缺口、必需文件和最终命令放在一页；它只是操作员审阅辅助，不替代完整 Xcode、真机/模拟器截图、StoreKit sandbox/TestFlight 交易、原生动画视觉 review 或 `ios:gate`
- **iOS 原生 UI 截图采集包 CLI**：`npm run ios:native-ui-capture-pack -- --operator <测试人> --device "iPhone 15 Pro" --ipad-device "iPad Pro 13-inch (M4)" --backend-url <URL> --output-dir docs/prelaunch --json`，在完整 Xcode 机器上生成 simulator 截图 shell，按 `ios:native-ui-evidence` 要求采集 12 张 compact 原生 SwiftUI 截图（基础 7 屏 + 抽卡单抽/十连 + 商城会员/金币道具/套装分段）和 3 张 iPad regular 截图（home/gacha/shop）；默认逐屏 prompt，也可加 `--auto-capture --capture-delay <秒>` 自动启动每个 `QWISH_CAPTURE_TARGET` 后延时截图；SHA 绑定 helper 会先拒绝空文件、文本占位、无效 PNG 签名、低于 320x568 的 compact 截图、低于 768x1024 的 iPad regular 截图和跨屏复用的重复截图内容；最终 `ios:native-ui-evidence` 也会再次拒绝 15 张有效截图之间复用相同 PNG 内容；没有完整 Xcode 或真实截图时保持 fail-closed，自动截图也不替代人工审核和正式 evidence
- **iOS StoreKit review pack CLI**：`npm run ios:storekit-review-pack -- --operator <测试人> --device <iPhone/TestFlight sandbox> --backend-url <URL> --review-dir docs/prelaunch/ios-storekit-review-YYYY-MM-DD --output-dir docs/prelaunch --json`，生成 7 份默认 `ok=false` 的沙盒材料 JSON 模板、StoreKit readiness 模板和 `ios-storekit-sandbox-capture-YYYY-MM-DD.sh`，现场录入真实 Product.products、productId、transactionId、originalTransactionId、orderId、restore 和后端 signed JWS verification / fulfillment 字段；SHA 绑定 helper 会拒绝默认模板、`ok=false`、非 JSON、跨 review 复用的重复 JSON 内容、缺交易/订单/履约/后端校验字段的材料；最终 `ios:storekit-evidence` 也会再次拒绝 7 份有效 review 文件之间复用相同内容；StoreKit readiness 必须绑定同一设备/渠道、backend、review 目录、build/git commit、后端 run id、起止时间和沙盒账号，不替代真实 StoreKit sandbox/TestFlight evidence 或 passing readiness
- **iOS 原生动画 review pack CLI**：`npm run ios:animation-review-pack -- --operator <测试人> --device <iPhone/simulator> --backend-url <URL> --renderer "SwiftUI Canvas" --review-dir docs/prelaunch/ios-animation-review-YYYY-MM-DD --output-dir docs/prelaunch --json`，生成原生 movement / capture / battle / gacha 媒体采集指南、`ios-animation-recording-YYYY-MM-DD.sh` 录屏 helper 和默认 `ok=false` 的 `ios-animation-visual-quality.json`；默认逐段人工开始/停止录屏，也可加 `--auto-record --record-duration <秒> --record-warmup <秒>` 自动启动每个动画采集目标并定长录制候选 MP4；SHA 绑定 helper 会先拒绝空文件、文本占位、无效 PNG/JPEG/MP4/MOV 签名、低于 320x240 的图片和跨 review 复用的重复媒体；视觉质量 JSON 必须把 device、renderer、reviewDir、appBuild、appCommit、startedAt/completedAt 和四段媒体 sha256 绑定到同一次原生运行；不生成假截图/视频，自动录制也不替代真实 native animation evidence 和人工视觉审核
- **iOS readiness 模板 CLI**：`npm run ios:readiness-templates -- --operator <测试人> --device <iPhone/Simulator/TestFlight> --backend-url <URL> --output-dir docs/prelaunch --json`，生成 fail-closed 的 `ios-native-ui-launch-readiness.json`、`ios-storekit-launch-readiness.json`、`ios-animation-visual-quality.json`、`ios-app-store-submission-readiness.json` 模板；native UI 模板包含 `nativeRun` 同运行 metadata 和逐屏 `screenReviews`，StoreKit 模板包含 `storekitRun` 同账号/同 backend/同 build metadata 和逐材料 `fileReviews`，Animation 模板包含 `capture` 同设备/renderer/reviewDir/build/commit/timestamp metadata 和逐媒体 `fileReviews`，默认 `ok=false`，只供真实原生测试后填写，不替代 evidence
- **iOS SwiftPM smoke evidence CLI**：`npm run ios:swiftpm-smoke -- --report docs/prelaunch/ios-swiftpm-smoke-YYYY-MM-DD.json --json`，真实运行 `QwishCoreSmoke`、`QwishUISmoke`、`QwishAppSmoke`、`QwishAnimationSmoke` 并写入 prelaunch JSON，同时要求 `nativeDeliveryAudit.ok=true`、`forbiddenWrapperMatches=[]`、`forbiddenDependencyMatches=[]`，确认 Swift Package/Xcode 工程和根 npm 依赖都没有 WebView/Capacitor/Cordova/React Native/Expo/Ionic 壳路线；这只证明原生层可编译运行，不替代 Xcode 截图、StoreKit 沙盒购买或原生动画视觉材料
- **iOS 原生 App 入口 smoke**：`npm run ios:app-smoke`，编译检查 `QwishApp` SwiftUI `@main` 入口、`QwishAppSupport` 启动配置和 7 个核心屏幕注册；正式上架仍需 Xcode / 模拟器 / 真机 evidence
- **iOS Xcode blocker 诊断 CLI**：`npm run ios:xcode-diagnostics -- --screenshots-dir <dir> --report <ios-xcode-diagnostics.json> --json`，当 native UI blocker 卡在 Command Line Tools、缺完整 Xcode、缺 iPhone/iPad simulator 或缺 15 张原生截图时，记录 Xcode app、active developer dir、`xcodebuild -version`、project list、simctl 和截图缺口；自 2026-04-28 起还会强制要求 Xcode 26+iOS 26 SDK，旧 Xcode 不再误判为可上传；诊断不替代 native UI evidence
- **iOS 原生 UI evidence CLI**：`npm run ios:native-ui-evidence -- --operator <name> --device <simulator/device> --base-url <url> --screenshots-dir <dir> --operator-checklist <checklist.md> --report <file> --json`，可先生成测试人员 checklist，再跑 `QwishAppSmoke` / `QwishUISmoke`、执行 `xcodebuild -version` / `xcodebuild -list`、扫描无 WebView 包壳并要求 12 张 compact 原生 UI 截图和 3 张 iPad regular 截图；最终 evidence 会拒绝跨屏复用相同 PNG 内容；没有完整 Xcode 或模拟器/真机截图时保持 NO-GO
- **iOS StoreKit blocker 诊断 CLI**：`npm run ios:storekit-diagnostics -- --review-dir <dir> --storekit-evidence <file> --report <ios-storekit-diagnostics.json> --json`，当 StoreKit blocker 缺商品拉取、沙盒购买、restore 或后端 Apple IAP verification 材料时，对比 Product ID catalog 与本地 StoreKit manifest，列出 review 文件缺口和最新 evidence 错误；诊断不替代 StoreKit evidence
- **iOS StoreKit 2 evidence CLI**：`npm run ios:storekit-evidence -- --operator <name> --device <simulator/device/TestFlight> --backend-url <url> --review-dir <dir> --operator-checklist <checklist.md> --report <file> --json`，可先生成测试人员 checklist，再跑 `QwishCoreSmoke`、确认 StoreKit 2 / 原生商城 UI / Apple IAP 后端源码 / 本地 StoreKit setup manifest，并要求商品拉取、沙盒购买、恢复购买和后端校验材料；最终 evidence 会拒绝跨 review 复用相同材料内容；没有沙盒材料时保持 NO-GO
- **iOS 原生动画 blocker 诊断 CLI**：`npm run ios:animation-diagnostics -- --review-dir <dir> --animation-evidence <file> --device <same device> --report <ios-animation-diagnostics.json> --json`，当原生动画 blocker 缺 movement/capture/battle/gacha 视觉材料时，确认 review manifest、sprite sheet 源码、UI 接线、0 GIF，并列出视觉 review 文件缺口；诊断不替代动画 evidence
- **iOS 原生动画 evidence CLI**：`npm run ios:animation-evidence -- --operator <name> --device <simulator/device> --renderer "SwiftUI Canvas" --review-dir <dir> --operator-checklist <checklist.md> --report <file> --json`，可先生成测试人员 checklist，再跑 `QwishAnimationSmoke`、读取 `ios-native/Animation/QwishAnimationReviewManifest.json`、确认 sprite sheet / Canvas / 0 GIF，并要求 movement/capture/battle/gacha 真机视觉材料；低于 320x240、占位文件、跨 review 复用的重复视觉文件会被拒绝；没有视觉材料时保持 NO-GO
- **iOS App Store blocker 诊断 CLI**：`npm run ios:app-store-diagnostics -- --screenshot-dir <dir> --submission-readiness <readiness.json> --app-store-evidence <file> --report <ios-app-store-diagnostics.json> --json`，当 App Store 物料 blocker 卡在最终 reviewer backend、截图、隐私标签、Review Notes 或同提审 readiness 时，复用 `ios:app-store-evidence` 的校验逻辑列出 iPhone/iPad 截图、Xcode asset catalog、隐私/审核备注和 readiness 缺口；诊断不替代 App Store evidence
- **iOS App Store 物料 evidence CLI**：`npm run ios:app-store-evidence -- --operator <name> --backend-url <url> --test-account <note> --iap-notes <note> --submission-readiness <readiness.json> --screenshot-dir <dir> --operator-checklist <checklist.md> --report <file> --json`，检查原创 1024 PNG 图标、Launch Screen、原生 iPhone/iPad 截图、App Privacy 标签、打包进 Xcode Resources 的 `PrivacyInfo.xcprivacy`、审核备注、账号删除和未成年人保护；HTML 模板只可用于排版彩排，正式 readiness 必须绑定同一原生 build 的模拟器/真机截图；隐私清单、截图、backend 或同提审 metadata 不完整时保持 NO-GO
- **iOS SwiftUI 骨架**：`ios-native` 已包含 `QwishApp`、`QwishAppSupport`、`QwishUI`、`QwishSessionViewModel`、`QwishAppSmoke` 和 `QwishUISmoke`，覆盖 SwiftUI `@main` 入口、登录、首页、仓库、野外、抽卡、商城、个人中心的原生页面源码骨架，并把 login/register/`/api/me`/logout 接到 `QwishAuthService`；正式上架仍需 Xcode、真机/模拟器和真实 API 数据流 evidence
- **iOS 原生玩法数据源码**：`ios-native` 已包含 `QwishGameService` 和 `QwishGameDashboardViewModel`，把首页、仓库、野外、抽卡、商城接到 `/api/me`、图鉴、野外状态、抽卡信息、`/api/gacha/pull` 单抽/十连和星辉商城接口；正式上架仍需真机/模拟器真实 API evidence
- **iOS StoreKit 2 源码**：`ios-native` 已包含 `QwishStoreKitService`、`QwishStoreKitViewModel` 和 `QwishShopView` 购买按钮，覆盖 Product ID catalog、本地 StoreKit setup manifest、`apple-iap` pending 订单创建、StoreKit 2 商品拉取、购买/恢复/未完成交易补发和 `/api/payment/callback/apple-iap` 后端校验请求；服务端为订单生成 `appAccountToken`，原生购买写入 StoreKit，后端通过 Apple 官方 App Store Server Library 校验 Apple 签名 JWS、证书链、Bundle ID、环境、商品/交易号、撤销状态、原生 Bearer 所有权与订单 UUID 后才发货。`/api/payment/callback/apple-server-notifications-v2` 处理退款、撤销和退款撤回。正式上架仍需 App Store Connect 商品、数字 App ID、沙盒购买/恢复、Notifications V2 和后端发货 evidence
- **iOS 原生动画源码**：`ios-native` 已包含 `QwishAnimation`、`QwishAnimationSmoke`、`QwishNativeAnimationStageView` 和 `ios-native/Animation/QwishAnimationReviewManifest.json`，用 SwiftUI `TimelineView` + `Canvas` 按 sprite sheet、padding、fps 播放帧，并提供仓库 movement、野外 capture、首页 PK、抽卡 gacha 四类原生复核舞台；绘制时做 `displayScale` 物理像素 snap、nearest-neighbor interpolation 和每帧 Canvas 重绘，继续保持 iOS bundle 不依赖 GIF 的方向；正式上架仍需真机视觉 evidence
- **iOS 账号删除源码**：`/api/user/delete-account` 已恢复 App 内发起删除请求，30 天保留期内可撤销；`QwishAuthService` / `QwishSessionViewModel` / `QwishProfileView` 已接入删除状态、申请删除和撤销删除，满足 App Store 5.1.1(v) 的源码路径；正式上架仍需真机 UI evidence 与 App Store Review Notes
- **预发布浏览器 Smoke**：`npm run prelaunch:browser-smoke -- --report docs/prelaunch/browser-smoke-2026-06-04.json --json` 已通过，9 个核心 view、野外 battle API、console error/runtime exception/失败请求均为 0
- **测试状态**：2026-06-05 本地全量 `npm test` 通过，392 tests / 392 pass / 0 fail / 0 skip；结构化证据：`docs/prelaunch/test-status-evidence-2026-06-05.json`

## 一句话介绍

**本地优先、轻量、像素风的学习游戏 —— 边学题边养小精灵。**

把每一道做对的题，变成一次冒险的能量。

---

## 核心功能

- **438 只原创宠物 / 多属性收集**
  当前运行资源池已完成 438 只原创宠物，配套 PNG、WebP sprite sheet 和动画 manifest。运行时不保留 GIF。iOS 原生包随附 438 条轻量帧元数据和 4 个关键离线 PNG sheet，其余 WebP sheet 从正式 HTTPS 同源按需下载并写入有界缓存；仓库、PK、野外捕捉和抽卡动效使用真实 creature id，不再把未内置宠物错误显示为 1 号精灵。

- **学习训练 + 错题本 + 学习副本**
  题库分学科分章节，做对获得训练值，错题自动归档，连答 10 题解锁副本掉落稀有蛋。

- **野外捕捉 + PK 战斗 + 好友互动**
  多区域探索随机刷新，12 生肖宠物不进入野外捕捉池，只能通过合成或商城/抽卡获得。

- **每日签到 + 连胜挑战 + 任务奖励**
  连续签到、周末双倍、每日任务和野外任务形成留存循环。

- **抽卡 / 星辉商城 / 仓库管理**
  抽卡、装备、星辉套装和仓库展示已经闭环；iOS 正式端数字商品按 StoreKit 2 / Apple IAP 处理。

---

## 给玩家的体验承诺

- **主线学习不被付费墙卡死**
  学习、仓库和核心养成可直接体验；会员主要影响 AI 出题额度和数字权益，iOS 端按 Apple IAP 合规购买。

- **答题就是变强**
  学习数据真实驱动战力，做题不再是惩罚。

- **账号数据可回滚**
  上线前冷备包含 `db.json`、题库、学习路径、prompt、宠物数据、技能和星辉商城配置，并有 `v1.0-rollback` 回滚点。

- **像素风 + 中文原生**
  字体、文案、UI 全部为中文场景设计，不是翻译稿。

- **响应快**
  战斗动画跳过键随手可按，列表滚动 60fps，老设备友好。

---

## 给家长 / 教师的话

- **学情可见**：家长端 / 教师端可查看孩子答题记录、错题分布、学习时长。
- **时长可控**：内置每日时长上限设置（默认 30 分钟，可调）。
- **无社交风险**：好友关系仅限游戏内昵称，不暴露手机号 / 真实姓名。
- **无第三方广告**：v1.0 不接第三方广告 SDK；数字商品按 Web 支付 / iOS Apple IAP 的合规路径处理。

---

## 已知限制

我们诚实告诉你 v1.0 还不完美的地方：

- 个别宠物动画帧和战斗特效还会继续打磨，但运行时包不再依赖 GIF
- 部分宠物叫声仍在继续补齐（暂用默认音效，不影响战斗）
- 教师端报表导出功能计划在 v1.1 上线
- 暂未支持 iPad 横屏（v1.2 适配）
- 暂未支持深色模式（已立项，详见可行性报告）

**承诺**：以上每一条都有明确的版本计划，不会成为"永远的下个版本"。

---

## 上线安排

- **准备日**：2026-06-04
  - 服务器扩容到位
  - 监控告警通道连通
  - 客服值班表确认

- **内测 24h**：以 NG 最终发布时间为准
  - 邀请制：首批 200 位种子用户
  - 收集 P0 反馈，热修通道开启

- **公开版**：首批灰度稳定后逐步开放
  - 按手机号尾号灰度（10% → 50% → 100%）
  - 全量时间以灰度稳定性和 NG 决策为准

- **稳定窗口**：发布后 72h 团队全员在线响应

---

## 升级指南（老内测用户）

- 老存档全量保留，自动适配 v1.5 战斗层
- 首次登录会有 5 秒"精灵体检"动画，请勿强退
- 装备数据需要确认一次（弹窗引导，3 秒）
- 如遇问题：设置 → 关于 → 一键重置（不删档，只清缓存）

---

## 反馈渠道

我们认真对待每一条反馈：

- **应用内**：会员中心 → 意见反馈（首发主渠道）
- **后台处理**：管理员进入 `/admin.html#user-feedbacks` 查看、标记和回复
- **每日额度**：每名用户每日最多 2 条，单条最多 500 字
- **外部渠道**：群号 / 邮箱 / 表单 URL 由 NG 确认后再补充；未确认前不发布占位联系方式
- **紧急 bug**：值班同学同时观察 `/admin.html#client-errors` 和站内反馈，必要时按 `docs/LAUNCH_CHECKLIST.md` 回滚 SOP 处理

---

## 致谢

感谢 200+ 内测用户提交的 38 条核心反馈，让 v1.0 真正"能用 / 好玩 / 不掉链子"。

感谢每一位答错题还在坚持的小朋友 —— 你们才是这个游戏的主角。

---

> **v1.0 不是终点，是第一只精灵破壳的那一刻。**
>
> —— 校园宠物开发组 / 2026-06-04
