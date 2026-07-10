# v1.4.1 hotfix · orders 真表持久化（2026-05-25）

> NG 一句话："前台购买会员，弹出审核中，后台没有要审核的内容"
>
> 真因 30 秒：mysql-store.mjs 完全不持久化 db.orders[]，extended-schema.mjs 也没建 orders 表 → 第 23 坑 dead DDL 极致版（表都没建）。修：陆衡补 DDL + persistence/orders.mjs；韩明 admin orders tab 默认筛 pending + sidebar 红点 + KPI 卡。

## NG 反映链路（修前）

1. 前台 → 会员中心 → 点击购买 V2
2. app.js `/api/membership/purchase` → mutateDb push db.orders[] (status=pending)
3. app.js `/api/membership/stub-auto-pay` → PAYMENT_STUB_AUTO_PAID 未开 → 403 silent catch
4. 前端 toast "已提交申请（ORD-...），admin 审核中"
5. admin → 订单流水 tab → **空白**（db.orders 重启即丢，因为 mysql-store 不持久化）

## 修后链路

1. 前台 → 购买 → /api/membership/purchase → push db.orders → mutateDb → saveDb → **persister 写入 orders 真表**
2. 前端 toast "审核中"
3. admin → 订单流水（**sidebar 红点 + 数字直接显示待审核 N**）
4. 默认筛 pending → 一眼看到刚买的订单
5. 核验渠道真实收款后，点 "标已付" → 填 `providerOrderId` / `paymentEvidence` / 确认已收款 → /api/admin/orders/:id/mark-paid → 升档 + 红点消失

## NG 验收（4 步）

1. `node server\scripts\verify-v14-persistence.mjs` — 应看到 orders 表存在 + 行数 + pending 列表
2. 前台买一次会员（V1 ¥10 即可）
3. 看 admin sidebar 应有红点 + KPI 应显示"待审核订单 N"
4. `npm start` 重启 server
5. admin → 订单流水 → 应仍能看到刚才那条订单（关键："重启不丢"）

## 可选：开启 STUB 自动闭环

如果 NG 想跳过"审核中"直接升档（开发/测试环境）：

`.env` 加一行：

```
PAYMENT_STUB_AUTO_PAID=1
```

重启 server。前台买会员后 `/api/membership/stub-auto-pay` 会自动把订单 mark paid 并升档，前端 toast 改"🎉 升级成功"。

生产环境保持 `PAYMENT_STUB_AUTO_PAID` 未设（默认关）。admin 真审核补单时也必须先确认渠道已真实收款，并提交付款单号与付款凭证；缺凭证时后端不会标 paid。

## 关键改动文件

- server/store/extended-schema.mjs（陆衡：DDL_ORDERS + ALL_DDL）
- server/store/persistence/orders.mjs（陆衡：新建，hydrate/persist）
- server/store/persistence/index.mjs（陆衡：barrel MODULES 加 'orders'）
- server/scripts/migrate-orders-from-json.mjs（陆衡：一次性迁 db.json 历史）
- public/admin.html（韩明：sidebar orders 加 nav-badge）
- public/admin.js（韩明：renderOrders 默认筛 pending + KPI 卡 + sidebar 红点同步）
- server/scripts/verify-v14-persistence.mjs（柯林：TABLES 加 orders + pending 列表）

## 第 23 坑（dead DDL）第 2 次复发记

v1.4.0 修了 6 张老 dead DDL（user_memberships / classes / equipment_*3 / knowledge_ladder_progress），但漏了 orders（**v1.3.45 就已经在用 db.orders[] 但完全没建过表**）。

v1.4.1 治本：未来任何 db.xxx 数组上线，PM 必跑"4 件套审计"：DDL + hydrator + persister + migrate。

## 遗留 P1

- payment_orders 历史归档表（90 天前 orders 移到 orders_archive 表，主表 < 10k 行）
- orders.status 转 ENUM('pending','paid','refunded','failed')（VARCHAR 当前是兜底）
- providerOrderId 唯一索引（防回调重复）—— 2026-06-05 已补：`uq_orders_provider_order_id` + 回调/后台补单应用层复用检查；同日补齐 128 字符上限与老库扩列，超长渠道单号 fail-closed，不静默截断
