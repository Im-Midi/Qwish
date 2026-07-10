# Apple IAP / StoreKit 2 配置手册

> 正式 iOS 路线：原生 SwiftUI + StoreKit 2 + Apple 签名 JWS + 服务端发货。
> 旧 `verifyReceipt` 与共享密钥方案已退役；Apple 已将该接口标记为 deprecated。

## 1. 当前链路

1. 原生 App 以 Bearer Token 创建 `paymentProvider: "apple-iap"` 的 pending 订单。
2. 服务端为订单生成唯一 UUID `appleAppAccountToken` 并返回原生端。
3. 原生端调用 `Product.purchase(options: [.appAccountToken(...)])`。
4. StoreKit 返回 verified transaction 与 `jwsRepresentation`。
5. 原生端提交 `orderId`、商品/交易号和 `signedTransactionInfo`。
6. 后端通过 Apple 官方 `@apple/app-store-server-library` 校验：
   - Apple G2/G3 证书链与签名；
   - Bundle ID 和 StoreKit 环境；
   - product ID、transaction ID、original transaction ID；
   - 撤销状态；
   - Apple 签名内的 `appAccountToken` 与订单 UUID；
   - 原生 Bearer 用户与订单所有者。
7. 交易号全局防重放，通过后才发会员、金币、套装或改名卡权益。

源码入口：

- `ios-native/Sources/QwishCore/QwishStoreKitService.swift`
- `server/routes/payment-callbacks.mjs`
- `server/store/apple-iap-verifier.mjs`
- `server/config/apple-root-certificates/`

## 2. 正式环境变量

```ini
IAP_BUNDLE_ID=com.qwish.petparadise
IAP_APP_APPLE_ID=
IAP_ENVIRONMENT=auto
IAP_ENABLE_ONLINE_CHECKS=true
IAP_XCODE_ROOT_CA_PATH=
```

- `IAP_BUNDLE_ID`：必须与 Xcode 和 App Store Connect 完全一致。
- `IAP_APP_APPLE_ID`：App Store Connect App 信息中的数字 Apple ID。`auto` 与 `production` 必填。
- `IAP_ENVIRONMENT`：
  - `auto`：先按 Production 校验，再尝试 Sandbox，适合审核和正式环境。
  - `sandbox`：只接受 Sandbox/TestFlight 交易。
  - `production`：只接受正式 App Store 交易。
  - `xcode`：只用于本机 StoreKit Testing，生产环境会拒绝启动该验证配置。
- `IAP_ENABLE_ONLINE_CHECKS`：生产保持 `true`，让 Apple 官方库检查证书有效期和撤销状态。
- `IAP_XCODE_ROOT_CA_PATH`：仅本地 Xcode StoreKit Testing 使用，指向 Xcode 导出的 StoreKit Test Certificate `.cer`。

不要再配置 `IAP_SHARED_SECRET`。私钥、测试证书和账号凭证不得提交 Git。

## 3. App Store Connect 准备

1. 创建 Bundle ID：`com.qwish.petparadise`。
2. 创建 App，并把 App 信息页的数字 Apple ID 填入 `IAP_APP_APPLE_ID`。
3. 创建以下首发商品：

| Product ID | 类型 |
|---|---|
| `com.qwish.membership.v1` | Non-Renewing Subscription |
| `com.qwish.membership.v2` | Non-Renewing Subscription |
| `com.qwish.membership.v3` | Non-Renewing Subscription |
| `com.qwish.coin_pack.100` | Consumable |
| `com.qwish.starshop.set.common` | Non-Consumable |
| `com.qwish.item.rename_card` | Consumable |

4. 为所有商品补齐价格、本地化名称、描述和审核截图。
5. 创建 Sandbox Tester；审核账号和密码只放 App Store Connect Review Notes 或安全凭证库。
6. 在 App Store Connect 为 Production 与 Sandbox 配置 App Store Server Notifications V2：
   `https://<backend>/api/payment/callback/apple-server-notifications-v2`。

商品真值文件：

- `ios-native/StoreKit/QwishStoreKitProductCatalog.json`
- `ios-native/StoreKit/QwishLaunchLocalStoreKit.json`
- `ios-native/StoreKit/QwishLaunch.storekit`

## 4. 本地与沙盒模式

### Xcode StoreKit Testing

1. 在 Xcode Scheme 的 StoreKit Configuration 选择 `QwishLaunch.storekit`。
2. 导出 StoreKit Test Certificate。
3. 后端使用：

```ini
IAP_ENVIRONMENT=xcode
IAP_XCODE_ROOT_CA_PATH=/absolute/path/to/StoreKitTestCertificate.cer
IAP_ENABLE_ONLINE_CHECKS=false
```

此模式只能用于本机测试，不可部署到生产。

### TestFlight / App Review

使用：

```ini
IAP_ENVIRONMENT=auto
IAP_BUNDLE_ID=com.qwish.petparadise
IAP_APP_APPLE_ID=<数字 Apple ID>
IAP_ENABLE_ONLINE_CHECKS=true
```

TestFlight 和审核购买通常来自 Sandbox，`auto` 会同时兼容审核与正式交易。

## 5. 自检与验收

启动后检查：

```bash
curl https://<backend>/api/payment/callback/_health
```

必须看到：

- `providerStatus["apple-iap"] === "live"`
- `appleIap.verificationMode === "apple-signed-jws"`
- `appleIap.bundleId === "com.qwish.petparadise"`
- `appleIap.appAppleIdConfigured === true`
- `appleIap.onlineChecks === true`
- `appleIap.errors` 为空数组

完整沙盒验收：

- [ ] 六个 Product ID 均能从 StoreKit 2 加载，价格来自 App Store。
- [ ] V1/V2/V3、金币包、套装、改名卡各完成一次真实 Sandbox 购买。
- [ ] 每个订单有不同的 `appleAppAccountToken`。
- [ ] 后端订单写入 `appleTransactionId`、`appleOriginalTransactionId`、`appleSignedTransactionSha256` 和 `appleVerificationMode`。
- [ ] 同一订单重复提交返回 `alreadyPaid`，权益不重复增加。
- [ ] 同一交易尝试兑换另一订单返回冲突。
- [ ] 另一用户、浏览器 Cookie、无 Bearer Token 调用均被拒绝。
- [ ] 撤销/退款交易不发权益，并验证退款后的权益同步策略。
- [ ] App Store Server Notifications V2 的 `TEST`、`REFUND`、`REVOKE`、`REFUND_REVERSED` 已在 HTTPS 后端验收。
- [ ] 购买完成后再调用 `transaction.finish()`，后端失败时不吞掉未完成交易。

生成 StoreKit 评审材料：

```bash
npm run ios:storekit-review-pack -- \
  --operator "<tester>" \
  --device "<iPhone/TestFlight sandbox>" \
  --backend-url "https://<backend>" \
  --output-dir docs/prelaunch \
  --json
```

## 6. 官方资料

- Apple App Store Server API: <https://developer.apple.com/documentation/appstoreserverapi>
- Apple App Store Server Library: <https://developer.apple.com/documentation/appstoreserverapi/simplifying-your-implementation-by-using-the-app-store-server-library>
- Apple PKI: <https://www.apple.com/certificateauthority/>
- Apple In-App Purchase: <https://developer.apple.com/in-app-purchase/>
