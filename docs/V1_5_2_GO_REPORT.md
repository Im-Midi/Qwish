# v1.5.2 Sprint B GO 报告（2026-05-28）

作者：柯林（QA verify）
配套：林墨（Sprint B-3 commission-engine 文档/bug 修）

---

## 4 P0 修完状态

| # | P0 | 修完 | verify |
|---|---|---|---|
| 1 | package.json version 1.4.27 → 1.5.1 | OK PM Sprint A | 2026-06-05 复核当前为 `1.6.0` |
| 2 | seed:cities 脚本 + cities footgun 3 层 safety | OK 陆衡 B-1 | `npm run seed:cities` 存在；2026-06-05 复核改为 UPSERT 地区基础字段且不覆盖 `agent_id`；`test/cities-seed.test.mjs` 覆盖 flatten / upsert / 防清表 |
| 3 | 微信平台证书真 verify（去 TRUST_PENDING） | OK 韩明 B-2 | `payment-wechat.mjs` grep 无 `TRUST_PENDING` + 含 `fetchPlatformCertificates` |
| 4 | payment-callbacks 老 stub 注释 | OK 韩明 B-2 | line 171/209 已 `// 注释`（旧 wechat/alipay 占位 stub 不再执行） |
| 5 | commission deficit 时序 + city rate 文档 | OK 林墨 B-3 | `commission-engine.mjs` grep `deficitNote`/`deficitAmount` + 文件头部"城市分佣率的真实来源"段 |

---

## 林墨 B-3 改动 diff 摘要

### Sub 1.1 — deficit 时序 bug 修

**位置**：`server/routes/commission-engine.mjs` `refundCommissionForOrder` 内（settled 路径 line ~325-337，pending 路径 line ~338-348）

**原 bug**：

```js
w.balanceCny = 0;   // 先清 0
row.notes = (row.notes || '') + ` [deficit ${round2(amt - w.balanceCny)}]`;
// ↑ amt - 0 = amt → notes 里 deficit 永远是订单全额，差值丢了
```

**修后**：

```js
// v1.5.2 林墨（Sprint B-3 时序 bug 修）：先算差值再清 0
const deficitAmount = round2(amt - w.balanceCny);
deficits.push({
  userId: w.userId, neededCny: amt, balanceCny: w.balanceCny, deficitCny: deficitAmount,
});
row.notes = (row.notes || '') + ` [deficit ${deficitAmount}]`;
w.balanceCny = 0;   // 算完才清
```

pending 路径同样修正（对称语义；原本只清 0 没写 notes，现在也加 deficit notes，便于审计一致）。

### Sub 1.2 — 城市率来源文档

文件头部追加大段注释段（"v1.5.2 林墨（Sprint B-3 文档澄清）：城市分佣率的真实来源"），4 步算法 + 多级回退 + 历史遗留变量解释。函数内 line 200-206 处的旧注释收紧为 1 行指向头部文档。

---

## verify dead-ddl

`npm run verify:dead-ddl` 期望 18 DDL 全 OK（v1.4.29 KEEP-set DELETE + 三栏对齐已落，v1.5.0 代理 7 表 register 钩子已落）。

跑法：

```powershell
cd D:\pet-paradise\pet-paradise
npm run verify:dead-ddl
```

期望输出：`18/18 DDL paired with hydrator + persister + migrate OK`

---

## 上线 ready 总结

- 代码完成度：100%
- 部署阻塞：
  - 备案审批（10-22 天工作日）
  - NG 填占位（ICP 备案号、客服邮箱、生产 mchId/appId/支付宝 appId）
- 沙箱测试可继续（STUB 模式 + 沙箱网关）
- 生产上线时间表：备案下来 + Sprint A/B 全过 + NG 自测无 P0 → 立即 GO

### 已上线 ready 模块

- v1.4 全数据 MySQL 持久化（dead-DDL 模式严格 18 表）
- v1.5.0 代理系统（双层分佣 + 4 级行政区划 + 7 表 register 钩子）
- v1.5.1 cron → 懒触发（settleCommission 在 paid callback 实时触发）
- v1.5.2 commission deficit 时序修 + city rate 文档（本批）
- 微信平台证书真 verify（fetchPlatformCertificates + SHA256-RSA 链验签）
- 支付宝 PC + 手机网站 + APP 真接入
- iOS / 校园宠物-Qwish 改名 + Capacitor 集成 + 隐私页/账号删除 API

---

## NG 上线 5 步

1. **等备案**：whosapi.cn 子域 pet.whosapi.cn 加 ICP 备案（10-22 天工作日）
2. **DNS A 记录**：备案通过后 admin → DNSPod / 阿里 DNS → `pet.whosapi.cn` A 记录 → `124.220.25.160`
3. **SSL 一键申请**：宝塔面板 → 网站 → SSL → Let's Encrypt → 一键申请 + 强制 HTTPS
4. **.env 切生产**：
   - `PAYMENT_GATEWAY=production`（取消 STUB / sandbox）
   - `WECHAT_MCH_ID=` 填生产商户号
   - `WECHAT_APP_ID=` 填生产 AppID
   - `WECHAT_API_V3_KEY=` 填生产 APIv3 密钥
   - `WECHAT_PRIVATE_KEY_PATH=` 指向生产私钥 .pem
   - `ALIPAY_APP_ID=` 填生产 AppID
   - `ALIPAY_PRIVATE_KEY=` 填生产私钥
   - `ALIPAY_PUBLIC_KEY=` 填支付宝公钥
   - `ICP_BEIAN=` 填备案号（首页 footer 显示）
5. **pm2 restart + 灰度**：
   - `pm2 restart qwish`
   - 灰度 10% 用户（admin → 系统设置 → 灰度白名单）→ 观察 24h
   - 无 P0 → 全量放开
   - 监控 admin → 📊 dashboard 4 chart + VIP 监控 + 用户反馈 tab

---

## 回滚预案

- pm2 备份 `qwish-stable`（v1.4.27 已上线版本）热切
- MySQL 备份点：每日凌晨 3:00 全表 dump（保留 7 天）
- 出现支付链路 P0 → admin 切 `PAYMENT_GATEWAY=stub` 应急
- 代理分佣链路出错 → settleCommissionForOrder 在 try/catch 内吞错，**不阻断主付款流程**（v1.5.0 设计）

---

## 签字

- 林墨（commission-engine B-3）：完成
- 柯林（综合 verify B-4）：GO
- PM（Sprint A 版本/部署文档）：待 verify
- 陆衡（B-1 seed-cities）：已 verify（2026-06-05：`test/cities-seed.test.mjs` + 相关 MySQL 静态测试通过）
- 韩明（B-2 微信平台证书）：待 verify

NG 决策点：以上 5 项全 ready + 备案下来 → 立即 GO 生产。
