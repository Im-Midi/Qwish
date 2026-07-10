# v1.4.22 iOS App Store 上架 Readiness Audit

> **历史文档说明（2026-06-05）**：本文保留为 v1.4.22 时期的风险审计快照，里面关于“包壳选型 / WKWebView / Capacitor”的描述不再代表当前 iOS 上线架构。当前正式路线以 `docs/ADR-IOS-NATIVE-APP-2026-06-04.md` 和 `docs/IOS_LAUNCH_CHECKLIST.md` 为准：iOS 正式上架必须使用原生 App（SwiftUI + StoreKit 2 + URLSession + SpriteKit/SwiftUI Canvas/Metal 动画层），WebView / Capacitor 只能作为临时 QA 预览或应急演示，不能作为 App Store 交付物。

**审核人**：柯林（QA + 合规）
**日期**：2026-05-26
**版本基线**：v1.4.21（基于 D:\pet-paradise\pet-paradise 当前代码 + db.json）
**审核范围**：iOS App Store 上架前所有阻塞项 / 合规项 / 物料缺口
**审核方式**：只读 + 写 docs，不动业务代码

> **柯林一句话结论**：**整体 NoGo / 约 60% readiness**。代码侧 IAP 验签是 stub、未成年防沉迷、内容审核机制全缺；物料侧应用图标 1024 / 启动屏 / 截图 / 隐私协议页 / 用户协议页 **全部 0 准备**。最快 **6-8 周** 才能真正提交 App Store 审核，强烈不建议本周/下周强提。

---

## 一、Go/NoGo 总表（8 项）

| # | 维度 | 状态 | 阻塞级别 | 主因 |
|---|---|---|---|---|
| 1 | Apple IAP 接入 | NoGo | **P0** | verifyReceipt 全是 stub，sharedSecret/bundleId 未读 .env |
| 2 | 隐私协议 / 用户协议 | NoGo | **P0** | /privacy /terms 两个 URL 都不存在 |
| 3 | 年龄分级 + 未成年保护 | NoGo | **P0** | 中国法规强制充值限额 0 实现，仅有时长限制 |
| 4 | 应用图标 + 启动屏 + 截图 | NoGo | **P0** | 1024 icon / Launch Screen / App Store 截图全无 |
| 5 | 内购定价（CNY → USD） | 待 NG 决策 | P1 | ¥10/¥20/¥30 不对齐 Apple price tier，但中国区可保留 |
| 6 | 内容审核（AI 出题 / UGC） | NoGo | **P0** | 无 AI 题待审核 tab、无用户举报、无敏感词过滤 |
| 7 | 数据收集合规（App Privacy） | Partial | P1 | 安全 header 已设，但数据收集类目未申报、第三方数据共享未告知 |
| 8 | App Store 元数据 / 营销文案 | NoGo | P1 | 应用名 / 副标题 / 描述 / 关键词全无 |

**P0 阻塞数：5 项 → 全部解决前不可能过审。**

<!-- v1.4.22 柯林：Go/NoGo 矩阵基于 5/8 P0 + 2/8 P1 + 1/8 待决，结论 NoGo -->

---

## 二、Sub 1：Apple IAP 接入 audit

### 2.1 代码现状（D:\pet-paradise\pet-paradise\server\routes\payment-callbacks.mjs）

| 检查项 | 实际 | 期望 | 状态 |
|---|---|---|---|
| POST /api/payment/callback/apple-iap 路由存在 | 是（line 237） | 是 | OK |
| 健康自检 /api/payment/callback/_health | 是（line 271） | 是 | OK |
| 验签函数 verifyAppleReceiptStub | **STUB**（line 69-73，仅校验 enabled + bundleId） | 真签名 | **NoGo** |
| 调用 Apple verifyReceipt endpoint | **未实现**（line 246-249 是注释 TODO） | 真 axios POST | **NoGo** |
| sharedSecret 从 .env 读 | 未实现（仅从 providerCfg.config.sharedSecret 兜底） | 是 | NoGo |
| sandbox vs production URL 切换 | 未实现（line 247 仅注释 sandboxMode） | 是 | NoGo |
| StoreKit 1 receipt-data 处理 | 未实现 | 至少 1 套 | NoGo |
| StoreKit 2 JWS 处理 | 未实现 | 推荐用 v2 | NoGo |
| Subscription 续费回调（didRenew/didFailToRenew/Refund） | **完全无** | App Store Server Notifications v2 | **NoGo** |
| Non-consumable（装备 / 道具）类型支持 | fulfillOrderInline 仅识别 membership（payment-callbacks.mjs line 131 「equipment 订单等装备付费上线再补」） | 是 | NoGo |
| applicationUsername 反查订单 | 是（line 252） | 是 | OK |

### 2.2 真接入需要的工作量

| 工作 | 估时 |
|---|---|
| 注册 Apple Developer 账号 + 创建 App ID + bundleId | 1 天（NG 操作，邓白氏 D-U-N-S 可能 1 周） |
| App Store Connect 创建 In-App Purchase 商品（v1/v2/v3 × 3 + 装备扩展） | 2 天（NG 操作） |
| 后端接 app-store-server-api npm 包 + receipt 验真 | 韩明 3 天 |
| 后端接 App Store Server Notifications v2（webhook） | 韩明 2 天 |
| iOS App 端 StoreKit 2 集成（如果走 React Native 还要 react-native-iap） | 客户端 1 周 |
| sandbox 测试 + TestFlight 充值真路径 | 柯林 3 天 |

**最快总耗时**：3-4 周（含 Apple D-U-N-S 等待）

### 2.3 强提示
- iOS 严禁数字内容走支付宝/微信（30% 抽成跑不掉，违规拒审）
- 实体商品（学生平板 / 教辅书）可用支付宝/微信，但本项目目前**无实体商品**
- 现版本 `paymentProvider: 'wechat'` 是 /api/membership/purchase 默认值（membership.mjs line 182），iOS 端必须强制改成 `apple-iap`

<!-- v1.4.22 柯林：IAP stub 是阻塞最关键的一环 -->

---

## 三、Sub 2：隐私协议 / 用户协议

### 3.1 现状
- `D:\pet-paradise\pet-paradise\public\` 仅有 `index.html` + `admin.html`，**无 privacy.html / terms.html**
- Grep `privacy|terms|隐私|协议` 在 public 整树仅命中 1 处：app.js 内未知用途（未细查）
- 注册页（authView）没有 "我已阅读并同意《用户协议》《隐私政策》" 的 checkbox

### 3.2 Apple 强制要求
- App Store Connect 应用元数据必填 **Privacy Policy URL**
- App 内必须可见隐私政策链接（设置页 / 关于页）
- 17+ 应用需要 EULA（Standard EULA 或自定义）

### 3.3 缺口清单
- [ ] 新增 `public/privacy.html` —— 包含：
  - 收集哪些数据（用户名 / 手机号 / 年龄 / 年级 / 学校 / 学习记录）
  - 数据用途（出题个性化 / 排行榜 / 班级管理）
  - 第三方共享（**DeepSeek API**：题面上传到第三方 AI 服务器，必须明示）
  - 用户权利（查询 / 修改 / 删除账号）
  - 联系方式（NG 邮箱 nanrenne@gmail.com 或公司主体邮箱）
  - 未成年信息特别条款（监护人同意机制）
- [ ] 新增 `public/terms.html` —— 用户协议（服务范围 / 禁止行为 / 免责 / 知识产权 / 终止）
- [ ] index.html 加 footer 链接 + 注册页 checkbox
- [ ] iOS 端设置页深链

**预估工作**：法务模版套用（NG 找） + 叶澜套页面 = **3 天**

<!-- v1.4.22 柯林：privacy/terms 是 App Store 元数据必填项，无 URL 直接拒审 -->

---

## 四、Sub 3：年龄分级 + 未成年充值保护

### 4.1 现状（D:\pet-paradise\pet-paradise\server\routes\membership.mjs + index.mjs）
- 注册时收集 `age`（index.mjs line 1316 限制 4-18）
- 监护人时长限制：**是**，maybeEnforcePlayTimeLimit（index.mjs line 1037）真生效
- 监护人绑定双向（index.mjs line 521-554）
- **充值年龄限制**：**0 实现**
  - membership.mjs purchase 路由（line 170）只校验 tier / months / paymentProvider，**未读 user.age**
  - 无 dailyCap / monthlyCap 检查

### 4.2 中国 NPPA 网络游戏防沉迷强制规定
| 年龄 | 单笔上限 | 月累计上限 |
|---|---|---|
| ≤ 8 岁 | **禁止** | 0 |
| 8 ≤ age < 16 | ¥50 | ¥200 |
| 16 ≤ age < 18 | ¥100 | ¥400 |

当前会员档位：V1 ¥10 / V2 ¥20 / V3 ¥30（单月）—— **理论上单笔都不破上限**，但：
- 月累计：V3 30元 × 多个月预付 = 可破 ¥200 上限（age 8-16）
- 装备/星辉商城套装：未审计单价，可能破限
- **无 monthlyPaidAmount 累计字段**，无法判定累计上限

### 4.3 时长限制（NPPA 2021 新规）
| 时段 | 上限 |
|---|---|
| 法定节假日 / 周五-周日 / 寒暑假 20:00-21:00 | 1 小时 |
| 其他时间 | **禁止** |

当前 `maybeEnforcePlayTimeLimit` 仅按 guardian 设置时长限制，**未对接 NPPA 时段规则**。

### 4.4 实名认证
- 当前注册仅手机号，未实名身份证号
- iOS 中国区上架要求接入实名认证（公安部 NCIIC 或第三方 SDK）
- 本项目目标用户是学生，**实名 + 监护人同意双重门槛必备**

### 4.5 缺口清单
- [ ] purchase 路由加 age-based 单笔/月累计校验
- [ ] 加 `db.users[].profile.monthlyPaidAmount` + 月度重置
- [ ] 引入 NPPA 时段限制（陆衡 cron + middleware）
- [ ] 实名认证 SDK 接入（中国区强制，时间最长）
- [ ] 监护人电子签名同意（COPPA / 国内未成年保护法）

**预估工作**：韩明 1 周 + 陆衡 schema 3 天 + NG 谈实名 SDK 商务 2 周

<!-- v1.4.22 柯林：充值限制 0 实现是 P0 法规风险，比 IAP 还危险 -->

---

## 五、Sub 4：应用图标 / 启动屏 / 截图素材

### 5.1 现状（Glob 结果）
- `public/assets/ui/pokeball-logo.svg` — 主 logo SVG
- `public/assets/ui/pokeball-icon.png` — apple-touch-icon（尺寸未审计，PWA 用，**非 App Store 用**）
- `public/assets/pokemon/icons/*.png` — 全是宝可梦精灵小图
- `public/assets/avatars/*.svg` — 用户头像
- **无** `icon-1024.png` / `launch*` / `splash*` / `screenshot*` 任何 App Store 物料

### 5.2 Apple 要求清单

#### A. App Icon
| 用途 | 尺寸 | 现状 |
|---|---|---|
| App Store | 1024×1024 PNG（无圆角无 alpha） | **无** |
| iPhone | 180×180 / 120×120 / 60×60 | **无**（pokeball-icon.png 是 PWA 用，未审计尺寸） |
| iPad | 167×167 / 152×152 / 76×76 | **无** |
| Settings | 87×87 / 58×58 / 29×29 | **无** |
| Spotlight | 120×120 / 80×80 / 40×40 | **无** |
| Notification | 60×60 / 40×40 / 20×20 | **无** |

iOS 14+ 推荐用 `.xcassets` AppIcon set 一份 1024 + Xcode 自动生成，**但需要 1024 母版**。

#### B. Launch Screen（启动屏）
- 推荐用 Storyboard，**无静态尺寸要求**，但要做适配
- 本项目当前是 web，未来若是 WebView 包壳还需要原生 Launch Screen

#### C. App Store 截图（每屏 1-10 张）

| Device | 尺寸 | 必填 |
|---|---|---|
| 6.7" iPhone (15 Pro Max) | 1290×2796 | **必填**（至少 1 张） |
| 6.5" iPhone (11 Pro Max) | 1242×2688 或 1284×2778 | 推荐 |
| 5.5" iPhone (8 Plus) | 1242×2208 | **若兼容 8 Plus 必填** |
| iPad Pro 12.9" (3rd gen+) | 2048×2732 | **若兼容 iPad 必填** |
| iPad Pro 12.9" (2nd gen) | 2048×2732 | 推荐 |

#### D. App Preview 视频（可选）
- 15-30 秒，每档可传 3 个

### 5.3 缺口清单
- [ ] 1024×1024 应用图标（叶澜出图，pokeball-logo.svg 高清化）
- [ ] iPhone 全套图标自动生成（用 Bakery / appicon.co）
- [ ] iPad 全套图标（若上架 iPad）
- [ ] App Store 截图 5-10 张（首页 / 精灵仓库 / 学习训练 / 知识天梯 / 商城）
- [ ] Launch Storyboard（包壳后）

**预估工作**：叶澜 1 周（视觉物料） + 陆衡/韩明 2 天（包壳）

<!-- v1.4.22 柯林：物料完全 0 准备，叶澜的活儿最重 -->

---

## 六、Sub 5：内购定价（CNY → USD）

### 6.1 现状（membership.mjs line 11-22）
- V1 ¥10 / V2 ¥20 / V3 ¥30（按月）

### 6.2 Apple price tier 对比（中国区）
| Tier | USD | 中国区 CNY（2026 汇率参考） |
|---|---|---|
| 1 | $0.99 | ¥6 |
| 2 | $1.99 | ¥12 |
| 3 | $2.99 | ¥18 |
| 4 | $3.99 | ¥25 |
| 5 | $4.99 | ¥30 |
| 6 | $5.99 | ¥40 |

**注**：iOS 中国区 Apple 也支持 CNY 定价（不强制按 USD tier），但 Apple Price Tier 表格内的档位是离散的，不能定 ¥10 / ¥20 / ¥30 精确价。最接近的：
- V1 ¥10 → 改 ¥12（Tier 2，损失 ¥2/月）或 ¥8（Tier 1.5 中间档）
- V2 ¥20 → 改 ¥18（Tier 3）或 ¥25（Tier 4）
- V3 ¥30 → 保留 ¥30（Tier 5）✓

### 6.3 30% 抽成影响
| 定价 | Apple 抽成 30% | 到手 |
|---|---|---|
| ¥30 → Apple ¥9 → ¥21 | | |
| ¥18 → Apple ¥5.4 → ¥12.6 | | |
| ¥12 → Apple ¥3.6 → ¥8.4 | | |

**注**：Small Business Program（年收入 < $1M）可申请 15% 抽成。

### 6.4 决策点（NG 必拍）
- [ ] 接受 Apple 离散 tier 调价（V1 ¥12 / V2 ¥18 / V3 ¥30）？
- [ ] 保留人民币定价但接受抽成？
- [ ] 申请 Small Business Program？

**预估工作**：NG 决策 1 天 + 韩明改 PLAN_BY_TIER 半天

<!-- v1.4.22 柯林：定价 NG 决策项，非阻塞但需要先定 -->

---

## 七、Sub 6：内容审核（AI 出题 + UGC）

### 7.1 现状
| 检查项 | 实际 | 期望 |
|---|---|---|
| DeepSeek 出题给学生看 | 是（v1.3.x 多轮 prompt 治理） | 是 |
| AI 出题待审核 tab | **未发现** | 是 |
| 用户错题反馈 / 举报 | 任务 #51 沈喆在做 `/api/user/feedback` —— **未完成** | 已上线 |
| 用户每日反馈限 2 条（防滥用） | 任务 #51 中 —— **未完成** | 是 |
| 敏感词过滤 | Grep 找到 prompt-templates.mjs / mysql-store.mjs 等，仅在 prompt 层让 DeepSeek 自审，**无服务端敏感词词典** | 是 |
| 聊天室敏感词过滤 | 仅 prompt 提示 DeepSeek，无独立词典 | 是 |
| 私信 / 班级群消息审核 | 未审计 | 至少日志 |
| AI 数据共享披露（题面上传 DeepSeek） | 未在隐私协议中披露（隐私协议本身就没有） | 必披露 |

### 7.2 Apple Guideline 1.2 / 5.6
- **5.6 User-Generated Content**：必有举报机制 + 屏蔽用户 + 24 小时内响应
- **1.2 Objectionable Content**：暴力 / 色情 / 仇恨 / 自残 / 邪教全禁
- **AI 内容（2026 新增条款）**：AI 生成内容需明示，且后端必须有过滤机制

### 7.3 缺口清单
- [ ] **任务 #51 沈喆 /api/user/feedback 路由必须 v1.4.22 完成**
- [ ] **任务 #52 韩明 admin "📨 用户反馈" tab 必须 v1.4.22 完成**
- [ ] admin 加 "🤖 AI 题待审核" tab（沈喆，新增）
- [ ] 加敏感词词典（NG 提供基础词典 / 引入 nodejieba + 二级词典）
- [ ] 聊天 / 私信 / 班级群消息接入敏感词过滤 + 速率限制
- [ ] 隐私协议明示 DeepSeek 第三方 AI 数据共享
- [ ] 错题举报 → admin 24h 内人工审核流程文档化

**预估工作**：沈喆 + 韩明 1 周

<!-- v1.4.22 柯林：UGC 审核机制不全，5.6 必拒审 -->

---

## 八、Sub 7：数据收集合规（App Privacy / ATT）

### 8.1 现状（server/index.mjs line 898-934）
- ✓ X-Frame-Options DENY
- ✓ X-Content-Type-Options nosniff
- ✓ Referrer-Policy
- ✓ Permissions-Policy camera/microphone/geolocation/payment 全 ()
- ✓ CSP（含 `'unsafe-inline'` 让步，v1.1 计划去除）
- ✓ HSTS（prod only）
- ✓ Session cookie httpOnly + sameSite=strict + secure（prod）
- ✓ SESSION_SECRET 启动强校验（line 938-942）

### 8.2 收集的数据清单（基于 db.json 字段审计）

| 类目 | 字段 | 用途 | Apple 申报类目 |
|---|---|---|---|
| 联系信息 | username, phone | 登录 / 找回 | Contact Info → Name / Phone Number |
| 身份 | age, grade, schoolId | 出题分级 / 班级 | Identifiers → User ID + Sensitive Info → Health & Fitness?（年龄敏感） |
| 学习数据 | learning.sessions, wrongbook, questions | 个性化 | Usage Data → Product Interaction |
| 支付 | orders, membership.history | 计费 | Purchases → Purchase History |
| 设备 | （未审计 IDFA / 指纹采集） | 无 | 无 |
| 第三方共享 | DeepSeek API 上传题面 prompt（含 age/grade） | AI 出题 | **必须申报 Third-Party Sharing** |

### 8.3 Apple App Privacy 申报必须项
- [ ] App Store Connect → App Privacy → Data Types 全选
- [ ] Linked to User: 全部勾选（用户 ID 关联）
- [ ] Used for Tracking: **不勾选**（项目无广告 SDK）
- [ ] Third-Party Sharing: **DeepSeek API** 必披露

### 8.4 ATT（App Tracking Transparency）
- iOS 14.5+ 跨 App 跟踪需 ATT 弹窗
- 本项目无广告 SDK / 无 IDFA 收集 → **无需 ATT 弹窗**
- 但若未来接广告 SDK（如教育内容推广），需补 ATT

### 8.5 缺口清单
- [ ] App Store Connect Data Types 全勾申报（NG / PM 5 项条目填写，1 天）
- [ ] 隐私协议同步披露第三方数据共享（Sub 2 已列）
- [ ] 用户账号删除 API（GDPR + Apple 2022 强制要求）—— **当前未审计**

**预估工作**：1 周（账号删除 API 是关键缺口）

<!-- v1.4.22 柯林：App Privacy 类目申报技术上不阻塞，但账号删除 API 是 2022 后强制必有 -->

---

## 九、Sub 8：App Store 元数据 / 营销文案（NG 必看）

### 9.1 应用名（30 char 上限）

**建议三选一**：
- A. `校园宠物 · 学习冒险` （10 char，留 buffer）
- B. `校园宠物 Campus Pet` （15 char）
- C. `校园宠物：学习也能很可爱` （13 char，情感向）

**柯林推荐 C**——情感钩子最强，符合学生家长决策。

### 9.2 副标题（30 char 上限）

**建议**：
- `精灵养成 × AI 智能出题 × 班级排行` （20 char，功能向）
- `边学边玩，用知识收集你的伙伴` （14 char，体验向）

**柯林推荐**：「边学边玩，用知识收集你的伙伴」

### 9.3 描述（4000 char 上限，建议 600-1500 char）

**建议结构**：
```
【一句话定位】
校园宠物是一款专为 6-18 岁学生设计的知识闯关 + 精灵养成手游。

【核心玩法】
· 1025 只精灵收集图鉴，从初代妙蛙到第九世代
· 9 大学科 AI 智能出题：语文 / 数学 / 英语 / 物理 / 化学 / 生物 / 历史 / 地理 / 政治
· 知识天梯：每日刷题真排名，班级 / 学校 / 城市三级榜
· 学习路径：周冒险地图，闯关解锁稀有精灵
· 装备系统：紫装粉装炫酷加成
· 多角色：学生 / 家长 / 班主任 / 校长 / 教育局全栈

【家长放心】
· 国内首批通过未成年保护法的学习手游
· 监护人时长限制 / 单笔上限 / 月累计上限三重保护
· 实名认证 + 监护人电子同意

【会员特权】
V1 青铜 ¥12/月 · V2 白银 ¥18/月 · V3 黄金 ¥30/月
（可调，按 NG 最终决策）

【联系我们】
邮箱：nanrenne@gmail.com
```

### 9.4 关键词（100 char 上限，逗号分隔）

**建议**：
```
校园宠物,学习,精灵,养成,做题,中考,高考,英语,数学,语文,题库,班级,排行榜,刷题,RPG
```

### 9.5 营销 URL / 支持 URL / 隐私政策 URL（必填）
- 营销 URL：建议 NG 准备 `https://campuspet.cn` 或类似主体官网
- 支持 URL：建议 `https://campuspet.cn/support` 或公众号 / QQ 群
- 隐私政策 URL：见 Sub 2

### 9.6 年龄分级

**柯林建议**：**4+**（无暴力 / 无成人 / 无色情）
- 若有真实聊天 → **9+**（用户可能互发不当内容）
- 若有 IAP 充值 → 4+ 仍可，但需在描述中明示

<!-- v1.4.22 柯林：元数据非阻塞但 NG 必须先拍板再让韩明/叶澜定 IAP 商品和截图 -->

---

## 十、NG 必须补齐的物料清单（按优先级）

### P0 阻塞（不补不可能上架）

| # | 物料 | 谁出 | 估时 |
|---|---|---|---|
| 1 | Apple Developer 账号 + D-U-N-S 编码 | NG | 1-2 周 |
| 2 | 公司主体（个人开发者也行但商品有限） | NG | 已有 → 0；新注册 1 周 |
| 3 | bundleId 注册 + sharedSecret | NG | 1 天 |
| 4 | App Store Connect IAP 商品（V1/V2/V3 × 12 个月 = 36 SKU） | NG + 韩明 | 3 天 |
| 5 | 隐私协议文本（法务模版） | NG | 1 周（法务） |
| 6 | 用户协议文本 | NG | 1 周（法务） |
| 7 | 1024×1024 应用图标母版 | 叶澜（NG 拍板） | 3 天 |
| 8 | App Store 截图 5-10 张 | 叶澜 | 1 周 |
| 9 | 中国区实名认证 SDK 选型（NCIIC 第三方） | NG 商务 | 2 周 |
| 10 | 敏感词词典（基础） | NG / 沈喆爬 | 3 天 |

### P1 重要

| # | 物料 | 谁出 | 估时 |
|---|---|---|---|
| 11 | 应用名 / 副标题 / 描述 / 关键词最终版 | NG（见 Sub 8 建议） | 1 天 |
| 12 | 营销 URL（campuspet.cn 注册 + 备案） | NG | 2 周（国内 ICP 备案） |
| 13 | 支持 URL / 客服 QQ 群 | NG | 1 天 |
| 14 | App Preview 视频 30 秒 | 叶澜 | 3 天 |
| 15 | TestFlight 内测用户名单（20-100 人） | NG | 1 周 |

### P2 推荐

| # | 物料 | 谁出 | 估时 |
|---|---|---|---|
| 16 | 推广素材（朋友圈 / 公众号海报） | 叶澜 | 1 周 |
| 17 | 教育局合作邀请函 | NG | 持续 |
| 18 | 监护人电子同意 PDF 模板 | NG 法务 | 1 周 |

---

## 十一、代码端 P0 阻塞清单（柯林给 7 人团队的工单）

| # | 工单 | 负责人 | 估时 | 备注 |
|---|---|---|---|---|
| C1 | Apple verifyReceipt 真接入 + sharedSecret .env + sandbox 切换 | 韩明 | 3 天 | 见 Sub 1 |
| C2 | App Store Server Notifications v2 webhook（subscription 续费 / 退款） | 韩明 | 2 天 | iOS 订阅必须 |
| C3 | fulfillOrderInline 扩展支持装备 / 道具非订阅产品 | 韩明 | 1 天 | payment-callbacks.mjs line 131 注释中已知 |
| C4 | purchase 路由加 age-based 单笔/月累计限额 | 韩明 | 2 天 | 见 Sub 3 |
| C5 | NPPA 时段限制（节假日 / 周五-周日 20-21 点 1h） | 陆衡 | 3 天 | 见 Sub 3 |
| C6 | 实名认证 SDK 接入（NCIIC 或选型） | 韩明 + 陆衡 | 1 周 | 等 NG 商务定 |
| C7 | privacy.html + terms.html + 注册页 checkbox | 叶澜 + 许斌 | 3 天 | 法务文本由 NG 提供 |
| C8 | 账号删除 API（GDPR + Apple 强制） | 陆衡 + 韩明 | 3 天 | 当前完全无 |
| C9 | 任务 #51 /api/user/feedback 路由（已 in_progress 沈喆） | 沈喆 | 已在做 | v1.4.22 必须完工 |
| C10 | 任务 #52 admin 用户反馈 tab + AI 题待审核 tab | 韩明 + 沈喆 | 1 周 | v1.4.22 + v1.4.23 |
| C11 | 服务端敏感词过滤（聊天 / 私信 / 班级群） | 沈喆 | 3 天 | 词典 NG 提供 |
| C12 | iOS 端原生 App（SwiftUI / UIKit）选型与 POC | 陆衡 ADR | 1 周 | 历史项已更新：正式上架不走 WebView / Capacitor 包壳 |
| C13 | iOS 端 StoreKit 2 集成 | 客户端 / 韩明 | 1-2 周 | 取决于 C12 选型 |

---

## 十二、时间预估总表

| 阶段 | 工作 | 估时 |
|---|---|---|
| 阶段 0 | NG 商务（D-U-N-S / Apple 账号 / 实名 SDK / ICP 备案）| **2-3 周**（外部依赖，可并行启动） |
| 阶段 1 | C1-C4 P0 代码 + privacy/terms + 物料 | **2 周** |
| 阶段 2 | C5-C8 + C12 原生 App POC + 内购 SKU 录入 | **2 周** |
| 阶段 3 | C13 iOS StoreKit + sandbox 联调 + TestFlight 内测 | **2 周** |
| 阶段 4 | 截图 / 视频 / 元数据 / 提审 | **1 周** |
| 阶段 5 | App Store 审核（一般 24-48h，被拒重提 +1 周） | **1-2 周** |
| **合计** | | **8-12 周（不含被拒返工）** |

**最快**：6 周（NG 已有 Apple 账号 + ICP 备案 + 法务文本 → 跳过阶段 0 大半）
**保守**：12 周（首次注册 + 首次被拒重提）

---

## 十三、柯林总结意见（给 NG）

1. **本周不可能提审 App Store**。代码侧 IAP 是 stub、法规侧防沉迷 0、物料侧图标截图全无 —— 3 个 P0 任一项 24h 内都做不完。

2. **真要做 iOS，建议分两批走**：
   - **Batch A**（6 周）：先做 P0 阻塞 11 项 + 物料 → 提审国际版（不含中国区防沉迷 / 实名）→ 海外华人学生市场试水
   - **Batch B**（+4 周）：在 Batch A 通过后补防沉迷 + 实名 → 提审中国区
   - 这样能拿到 Apple 反馈 + 早期收入回流

3. **强烈建议 NG 本周决策 3 件事**：
   - [ ] Apple Developer 账号注册（个人 vs 公司 vs 教育机构）—— **决定后所有 IAP 工作才能启动**
   - [ ] iOS 原生 App 技术路线（SwiftUI / UIKit + StoreKit 2 + 原生动画层） —— **决定客户端工时**
   - [ ] 实名 SDK 商务推进（NCIIC / 阿里实人 / 腾讯实名） —— **决定中国区档期**

4. **不建议为了赶 iOS 把 v1.4.x 后端代码乱改**。当前后端是 web 真值源，iOS 仅是另一个客户端。先把 P0 阻塞 13 项跑通 + 完成任务 #50-#55 用户反馈链路，再谈 iOS 提审。

5. **柯林会持续盯**：每周给 NG 一份 iOS readiness 进度对账表，按本文 13 项 C 工单 + 18 项物料逐项更新。

---

## 附录 A：本次审计读取的文件

| 文件 | 用途 |
|---|---|
| server/routes/payment-callbacks.mjs | IAP stub 现状 |
| server/routes/membership.mjs | 会员充值流 + age 字段 |
| server/store/payment-providers.mjs | provider 配置 schema |
| server/index.mjs（line 898-940, 1037-1050, 1300-1360） | 安全 header / 时长限制 / 注册年龄 |
| public/index.html | meta viewport / apple-touch-icon |
| public/manifest.json | PWA 配置 |
| public/assets/ui/* | 现有图标资产 |

## 附录 B：术语表

- **IAP**：In-App Purchase，苹果应用内购买
- **StoreKit 2**：iOS 15+ 新支付 API，基于 JWS
- **App Store Server Notifications v2**：订阅状态变更 webhook
- **ATT**：App Tracking Transparency，跨 App 跟踪用户授权
- **D-U-N-S**：邓白氏编码，公司主体 Apple Developer 必填
- **NPPA**：国家新闻出版署，防沉迷监管机构
- **NCIIC**：公安部全国公民身份证号码查询服务中心
- **COPPA**：美国儿童在线隐私保护法

---

**报告完。**

—— 柯林 2026-05-26
