# 支付对接指南 — Payment Integration Guide

> v1.4.32 柯林（合规 + 商务） / 2026-05-27
> 适用版本：pet-paradise（校园宠物 Qwish）v1.4.32+
> 适用读者：NG（产品决策人，不写代码） / 财务 / 合规 / 运维

---

## 0. TL;DR — NG 一句话视图

1. 微信支付 / 支付宝 **必须先有营业执照**（个体户/企业均可，**个人不能开微信商户**）
2. 支付宝 **个人可开当面付 + 网页支付**，但限额低（建议先沙箱，正式还是走个体户）
3. Apple IAP 使用原生 StoreKit 2 与 Apple 签名 JWS；需要有效 Apple Developer Program / App Store Connect App、数字 Apple ID 和已审核的 IAP 商品
4. 全流程：申请凭证（3-7 天）→ 填 `.env` → 放证书 → 重启 server → admin 切 production → ¥0.01 小额真机验 → 放大测试

---

## A. 商务凭证申请清单

### A.1 微信支付（pay.weixin.qq.com）

**资质（缺一不可）**：

| 项 | 要求 | 备注 |
|---|---|---|
| 营业执照 | 个体户 / 企业 | **个人不能开微信商户** |
| 银行账户 | 公账（企业必须，个体户也建议公账） | 法人个人卡可作为结算账户但限额 |
| 法人身份证 | 二代身份证正反扫描 | |
| 商户简称 | ≤16 字 | 用户付款时显示 |
| 客服电话 | 真实可呼通 | |
| 经营类目 | 教育游戏类 / 在线教育 | 选错类目会拒批 |
| 网站 ICP | 已备案域名 | 公众号支付/H5 支付必须 |

**审核**：3-7 个工作日（资料齐全 + 类目无歧义）

**审核通过后必拿凭证**：

| 凭证 | 入口 | 备注 |
|---|---|---|
| 商户号 `mchId` | 微信商户平台首页 | 10 位数字 |
| `APPID` | 公众号/小程序/H5 应用关联后 | 32 位字符串 |
| API 密钥 v3 | pay.weixin.qq.com → 账户中心 → API 安全 → APIv3 密钥 → 设置 | 32 位字符串，**只看一次，截图保存** |
| 商户证书 `apiclient_cert.pem` + `apiclient_key.pem` | pay.weixin.qq.com → API 安全 → 申请证书 | 下载后是 .p12，用 openssl 转 pem |
| 证书序列号 `cert_serial_no` | 证书管理页面显示 | 40 位 16 进制 |

**openssl 转 pem 命令**（Windows，可让 PM 帮忙）：
```powershell
# v1.4.32 柯林：在 ./certs/wechat/ 下执行
openssl pkcs12 -in apiclient_cert.p12 -nokeys -out apiclient_cert.pem
openssl pkcs12 -in apiclient_cert.p12 -nocerts -nodes -out apiclient_key.pem
```

---

### A.2 支付宝（open.alipay.com 开放平台）

**资质**：

| 项 | 要求 | 备注 |
|---|---|---|
| 营业执照 | 个体户 / 企业 | **个人可开"当面付 + 网页支付"，限额日 5w** |
| 法人身份证 | 二代身份证 | |
| 银行账户 | 公账 / 法人个人卡 | |
| 应用名称 | 校园宠物 Qwish | |
| 应用图标 | 1024x1024 PNG | |

**流程**：

1. open.alipay.com → 控制台 → 创建应用 → **网页/移动应用**（H5）
2. 应用上线前需企业实名（个人开发者可走"自研应用")
3. 配置应用密钥：
   - 下载 [支付宝开放平台密钥工具 alipay-keytool](https://opendocs.alipay.com/common/02kipl)
   - 生成 RSA2 应用密钥对（默认 PKCS1）
   - **应用私钥**（app_private_key）本地保存，**不上传**
   - **应用公钥** 上传到支付宝开放平台 → 加签管理
   - 上传后下载 **支付宝公钥** alipay_public_key（开放平台分配）
4. 配置回调 URL（生产域名必须 HTTPS）

**审核**：1-3 个工作日

**沙箱**：
- 入口：https://openhome.alipay.com/develop/sandbox
- 沙箱 APPID + 沙箱密钥**立即可用**（无需审核）
- 沙箱买家账号默认送 100w 余额
- **NG 建议**：拿到营业执照前，先用沙箱跑通全链路

---

### A.3 Apple IAP（StoreKit 2 signed JWS）

**账号与配置**：
- 有效 Apple Developer Program 账号
- App Store Connect 已创建 App
- App 内已配置内购商品（Consumable / Non-Consumable / Subscription）

**服务端验证**：
- `IAP_BUNDLE_ID=com.qwish.petparadise`
- `IAP_APP_APPLE_ID=<App Store Connect 数字 Apple ID>`
- `IAP_ENVIRONMENT=auto`
- `IAP_ENABLE_ONLINE_CHECKS=true`
- Apple 官方 `@apple/app-store-server-library` 校验 StoreKit 2 JWS 与 Apple G2/G3 证书链
- App Store Server Notifications V2 URL：`https://<backend>/api/payment/callback/apple-server-notifications-v2`

---

## B. .env 模板（NG 直接复制）

```ini
# v1.4.32 柯林（支付对接）：完整支付环境变量模板
# 拿到凭证后填值，未填的 provider 保持 ENABLED=false 不影响其它功能

# === 微信支付（pay.weixin.qq.com） ===
WECHAT_PAY_ENABLED=false             # 拿到凭证后改 true
WECHAT_PAY_MCHID=                    # 10 位商户号
WECHAT_PAY_APP_ID=                   # 公众号/小程序/H5 应用 appId（32 位）
WECHAT_PAY_API_V3_KEY=               # API v3 密钥 32 位字符串
WECHAT_PAY_CERT_SERIAL_NO=           # 商户证书序列号 40 位 16 进制
WECHAT_PAY_PRIVATE_KEY_PATH=./certs/wechat/apiclient_key.pem   # 商户私钥本地路径（相对 server 启动目录）
WECHAT_PAY_NOTIFY_URL=https://yourdomain.com/api/payment/callback/wechat
WECHAT_PAY_ENVIRONMENT=production    # sandbox / production

# === 支付宝（open.alipay.com） ===
ALIPAY_ENABLED=false                 # 拿到凭证后改 true
ALIPAY_APP_ID=                       # 应用 APPID
ALIPAY_APP_PRIVATE_KEY=              # 应用私钥（RSA2 PEM 单行，换行用 \n 转义）
ALIPAY_PUBLIC_KEY=                   # 支付宝公钥（开放平台下载）
ALIPAY_GATEWAY=https://openapi.alipay.com/gateway.do   # 生产；沙箱 https://openapi-sandbox.dl.alipaydev.com/gateway.do
ALIPAY_NOTIFY_URL=https://yourdomain.com/api/payment/callback/alipay
ALIPAY_RETURN_URL=https://yourdomain.com/membership

# === Apple IAP（StoreKit 2 signed JWS） ===
IAP_BUNDLE_ID=com.qwish.petparadise
IAP_APP_APPLE_ID=                    # App Store Connect 数字 Apple ID
IAP_ENVIRONMENT=auto                 # auto（推荐） / sandbox / production / xcode
IAP_ENABLE_ONLINE_CHECKS=true
IAP_XCODE_ROOT_CA_PATH=              # 仅 Xcode StoreKit Testing 使用

# === 通用支付开关 ===
PAYMENT_STUB_AUTO_PAID=false         # 开发期自动闭环（充值不实扣立到账），生产必须 false
```

**注意事项（v1.4.32 柯林）**：

1. `ALIPAY_APP_PRIVATE_KEY` 的多行 PEM：要么转单行（`\n` 转义），要么改用 `ALIPAY_APP_PRIVATE_KEY_PATH` 指向 .pem 文件（如后端支持）
2. 域名 `yourdomain.com` 上线前替换为真实备案域名
3. `WECHAT_PAY_NOTIFY_URL` / `ALIPAY_NOTIFY_URL` 必须 **HTTPS + 公网可访问**，本地开发用 ngrok / frp 内网穿透
4. **所有密钥都不要 commit 到 git**，参考 .gitignore 第 4 节

---

## C. 沙箱测试流程

### C.1 微信支付沙箱

- 文档：https://pay.weixin.qq.com/wiki/doc/apiv3/wechatpay/wechatpay7_0.shtml
- 沙箱凭证申请：商户平台 → 沙箱环境 → 申请测试号
- 测试限制：单笔金额 ≤0.01 元
- 测试买家：用真实微信 + 真实银行卡（沙箱也是真扣 0.01）

### C.2 支付宝沙箱

- 入口：https://openhome.alipay.com/develop/sandbox
- 沙箱 APPID 自动分配
- 沙箱买家账号送 100w 余额，**不真扣**
- 沙箱网关：`https://openapi-sandbox.dl.alipaydev.com/gateway.do`
- `.env` 切换：`ALIPAY_GATEWAY=https://openapi-sandbox.dl.alipaydev.com/gateway.do`

### C.3 沙箱验证 checklist

- [ ] 下单接口返回 prepay_id / qr_code / form_html 正常
- [ ] 扫码/跳转后能完成支付
- [ ] notify_url 收到回调，订单状态变 paid
- [x] orders 表写入 providerOrderId（防重放）
- [ ] 用户权益（VIP 等级 / 装备库存）真增长
- [ ] 重复回调相同 transaction_id 不重复发放权益（v1.4.26 韩明已做）
- [ ] 若回调丢失，只能在确认渠道真实收款后使用 admin `mark-paid` 兜底；必须填写 `providerOrderId`、`paymentEvidence`、`confirmProviderPaid`

---

## D. NG 全流程（拿到凭证后）

```
[Day 1-7] 申请微信商户 + 支付宝应用（建议同时申请省时间）
   ↓
[Day 8]   收到凭证，开始落地
   ↓
1. 在 D:\pet-paradise\pet-paradise\ 复制 .env.example 为 .env
2. 填入所有凭证（参考 B 章）
3. 创建目录 D:\pet-paradise\pet-paradise\certs\wechat\
4. 放置 apiclient_cert.pem + apiclient_key.pem 到该目录
5. **确认 .gitignore 已含 certs/ 和 *.pem**（参考 .gitignore 检查）
6. 重启 server：cd D:\pet-paradise\pet-paradise; npm run start
7. 登录 admin → 💳 支付配置 → 切 STUB → production
8. 用真账号小额测试：充值 ¥0.01 → 验证扣款 + 权益到账
9. 放大测试：¥10 → 验证 VIP 升级到对应等级
10. 对账：admin → 🧾 订单流水 → 看 paid 订单 + 区分来源标签（wechat/alipay/apple-iap）
```

**2026-06-05 运营兜底加固**：`/api/admin/orders/:id/mark-paid` 只用于“渠道已真实收款但回调失败”的补单场景。缺少渠道付款单号 `providerOrderId`、付款凭证 `paymentEvidence` 和人工确认 `confirmProviderPaid` 时，后端会 fail-closed，不会改 `paid`、不会发权益。

**v1.4.32 柯林警告**：
- 步骤 4 的证书路径必须与 `.env` 中 `WECHAT_PAY_PRIVATE_KEY_PATH` 一致
- 步骤 5 漏做的话证书会被 git commit 公开泄漏，**立即作废重新申请**
- 步骤 7 切 production 前必须先沙箱跑通，否则真钱进真出难追回

---

## E. 退款流程（v1.3.45 已实现；2026-06-05 fail-closed 加固）

### E.1 单笔退款

1. admin → 🧾 订单流水
2. 找到 paid 订单（按 username / orderId / 时间筛）
3. 先在支付渠道后台或渠道 SDK 中完成真实退款
4. 点订单 → 退款按钮 → 填渠道退款单号 `providerRefundId`、退款凭证说明/链接 `refundEvidence`，并确认 `confirmProviderRefunded`
5. 后端校验退款凭证；缺少凭证时 fail-closed，不会把订单标为 `refunded`
6. `providerRefundId` 必须为 6-128 字符，后端不会静默截断；同一个渠道退款单号不可绑定到另一笔订单，复用时返回 409 且不会改订单状态、权益或 audit
7. 后续接入 provider 自动退款 API 后，可把第 3-4 步替换为服务端 SDK 调用：
   - 微信：`/v3/refund/domestic/refunds`
   - 支付宝：`alipay.trade.refund`
8. provider 返回成功或人工凭证通过 → orders 表状态改 refunded，凭证写入 `order.meta.refund`
9. **同步扣回用户权益**：
   - VIP 月费 → 当前 VIP 等级降到退款前
   - 装备购买 → 从用户背包扣回对应装备（如已使用则记 negative balance）
   - 金币充值 → 扣回对应金币数

### E.2 用户钱到账时间

- 微信：原路退回 **1-3 个工作日**（银行卡可能更久）
- 支付宝：原路退回 **当天 ~ 1 个工作日**
- Apple IAP：用户走 Apple 自助退款（reportathon.apple.com），我们端不主动退

### E.3 退款风控（v1.4.32 柯林建议 v1.5 加）

- 单日单用户退款金额限额（防恶意拒付）
- 7 天内同一订单退款次数限 1
- 退款金额 > ¥100 需 admin 二次确认

---

## F. 风控与对账

### F.1 重放防御（2026-06-05 已加固）

- 微信/支付宝/Apple IAP 回调都带唯一 transaction_id
- orders 表 `providerOrderId` 唯一索引：`uq_orders_provider_order_id`
- `providerOrderId` 上限为 128 字符；后台补单、回调兑现和 MySQL 持久化都必须 fail-closed，不能静默截断
- 后端兑现权益前会检查 `providerOrderId` / `providerTransactionId` / `appleTransactionId` 是否已绑定其他订单；命中则返回 success/duplicate 或 409，**不重复 mint 权益**
- 后台 admin `mark-paid` 也受同一规则约束，不能用已经兑现过的渠道付款单号给另一笔订单发权益
- 缺索引会导致同一笔回调被处理多次（用户白嫖）

### F.2 对账 cron（v1.5 待做）

- 每日 1:00 自动拉取微信/支付宝对账文件 API：
  - 微信：`/v3/bill/tradebill`
  - 支付宝：`alipay.data.dataservice.bill.downloadurl.query`
- 对比 orders 表 paid 订单 vs provider 对账单
- 差异告警：邮件 / 飞书 webhook 给 NG + 柯林

### F.3 异常订单告警（admin dashboard 已有）

- "待审核订单" KPI = 状态 unpaid / pending > 30 分钟的订单数
- "今日退款率" KPI = refunded 金额 / paid 金额
- "回调失败率" KPI = 回调 5xx / 回调总数

### F.4 合规提醒（v1.4.32 柯林）

- **未成年人**：v1.4.x 已强制配额上限 + Guardian 限时（GUARDIAN_TIMELIMIT_v1.md）
- **退款窗口**：APP 类内购建议 7 天无理由（参考 Apple IAP 政策）
- **隐私**：支付凭证 + 用户手机号 / 身份证不入应用日志（已在 server/middleware 脱敏）
- **发票**：企业用户充值 ≥ ¥100 提供电子发票（v1.5 接金税）

---

## G. 故障排查

| 症状 | 可能原因 | 排查 |
|---|---|---|
| 下单返回 sign error | API 密钥 / 私钥错 | 检查 .env 中密钥是否首尾空格 / 换行符 |
| 回调不到 server | notify_url 非 HTTPS / 端口未开 | curl 公网 notify_url 看是否 200 |
| 回调到了但订单状态没变 | 验签失败 | server log 找 "verify failed" |
| 用户付钱了但权益没发 | mint 逻辑异常 | orders 表查 paid 但 fulfilled=false 的订单 |
| 重复发放权益 | providerOrderId 唯一索引缺 / 应用层防重放被绕过 | DESC orders; 看 `uq_orders_provider_order_id`；查 audit `replay-blocked` |
| Apple IAP 沙箱 OK，生产 fail | 数字 App ID 缺失或 environment 配错 | 检查 `IAP_APP_APPLE_ID`，并使用 `IAP_ENVIRONMENT=auto` |
| Apple 退款后权益未撤销 | Notifications V2 URL 未配置或验签失败 | 检查 App Store Connect 回调 URL、HTTPS、`apple-iap-notification-v2` audit |

---

## H. 文档维护

| 版本 | 日期 | 作者 | 变更 |
|---|---|---|---|
| v1 | 2026-05-27 | 柯林 v1.4.32 | 初版，覆盖微信/支付宝/Apple IAP 三通道凭证+流程 |
| (待) | | | v1.5 加对账 cron + 发票接口 |

---

## I. 相关文档

- `docs/ADR-equipment-system-2026-05-23.md` — 装备购买权益落库
- `docs/ADMIN_PANEL_STATUS.md` — admin 订单流水 / 支付配置 tab
- `docs/RELEASE_CHECKLIST_v1_FINAL.md` — 上线前支付通道 sanity check
- `.env.example` — 完整环境变量模板
- `.gitignore` — 证书 / 密钥排除规则
