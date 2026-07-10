# Wave2 QA regression browser smoke report

时间：2026-05-22 11:11:47 CST
角色：qa/reviewer
项目：/Users/ng/pet-paradise
约束：未执行 git commit

## 测试范围

- 静态语法检查：server、scripts、test 下的 .mjs，以及 public/app.js、public/admin.js。
- 自动化回归：npm test。
- 本地资产完整性：npm run check。
- MySQL 题库健康：npm run mysql:check:questions。
- MySQL smoke：npm run mysql:smoke。
- 浏览器 smoke：
  - /admin 独立只读 dashboard。
  - 首页首屏。
  - 学习页/学习地图。
  - 好友中心 PK history / Replay。

## 执行命令/步骤

```bash
for f in server/*.mjs scripts/*.mjs test/*.mjs public/app.js public/admin.js; do
  node --check "$f"
done

npm test
npm run check
npm run mysql:check:questions
npm run mysql:smoke
```

浏览器 smoke 使用临时 JSON 数据目录启动本地服务，避免改动项目默认 server/data/db.json：

```bash
PET_PARADISE_DATA_DIR=/tmp/pet-paradise-wave2-qa.* \
PET_PARADISE_ADMIN_USERNAME=admin \
PET_PARADISE_ADMIN_PASSWORD=admin \
node scripts/seed-admin.mjs

PORT=5307 PET_PARADISE_DATA_DIR=/tmp/pet-paradise-wave2-qa.* SESSION_SECRET=wave2-qa node server/index.mjs
```

浏览器验证步骤：

1. 登录 admin/admin。
2. 访问 http://127.0.0.1:5307/admin，检查 dashboard 首屏、系统健康、题库卡片、控制台错误。
3. 访问 http://127.0.0.1:5307/，检查首页导航、今日冒险仪表盘、核心入口、伙伴区域、控制台错误。
4. 开启新手精灵球后进入学习训练页，检查学习地图、今日训练、路径节点、学习档案、训练伙伴、控制台错误。
5. 通过 API 准备好友用户、开球、建立好友关系并创建 1 条好友 PK 记录；在浏览器进入好友中心，点击 Replay，检查 PK history / Replay 只读展示和控制台错误。

## 通过项

- node --check：通过，未发现语法错误。
- npm test：通过，85/85。
- npm run check：通过，本地资产统计 pokemon=1025、items=250、icons=1025、animated=649、showdown=967、cries=1025。
- npm run mysql:check:questions：通过，5 科均达到 1000 approved/total：chinese、english、logic、math、science。
- npm run mysql:smoke：通过，临时 smoke DB 创建、题库迁移/检查、DATA_STORE=mysql 服务健康、normalizedInventory=3、legacyBag=3，cleanup 成功。
- /admin 浏览器 smoke：通过；登录后 dashboard 可见，系统健康与 5 科题库卡片显示，未见明显溢出/遮挡/严重对比度问题，控制台无 JS error。
- 首页浏览器 smoke：通过；导航、今日冒险仪表盘、核心入口、伙伴区域可见，未见明显布局问题，控制台无 JS error。
- 学习页浏览器 smoke：通过；开启新手精灵球后学习地图、今日训练、课程路径、学习档案、训练伙伴显示正常，控制台无 JS error。
- 好友 PK replay 浏览器 smoke：通过；好友中心显示好友 PK history，Replay 点击后展示历史 replay 卡片，并明确标注 replay 只读；未出现喂养、训练或好友宝可梦互动入口，控制台无 JS error。

浏览器截图证据：

- /admin: /Users/ng/.hermes/profiles/qa/cache/screenshots/browser_screenshot_cb1102f75f084576a306119411c76c45.png
- 首页: /Users/ng/.hermes/profiles/qa/cache/screenshots/browser_screenshot_5e303bec2eac494fbb4f5406366c744c.png
- 学习页: /Users/ng/.hermes/profiles/qa/cache/screenshots/browser_screenshot_96616461226d4f67902ba621e9ca83a8.png
- 好友 PK replay: /Users/ng/.hermes/profiles/qa/cache/screenshots/browser_screenshot_14d462c49efa413eb53fa8a1c0be3918.png

## 失败项与复现

无阻塞失败。

观察项（非阻塞）：

- 浏览器 /admin smoke 使用临时 JSON 数据目录，因此 dashboard 题库卡片显示的是 JSON 本地题库数量，未达到 1000；正式 MySQL 题库达标已由 `npm run mysql:check:questions` 验证通过。
- 好友 PK replay smoke 中本次随机战斗历史显示 0 回合但仍能展示双方血量与只读 replay 状态；未造成页面错误或阻塞。建议后续如果产品期望 replay 必须包含逐回合动画，可补一条固定种子/固定宠物的浏览器回归用例。

## 风险与建议

- 建议后续增加一条端到端测试，固定创建双方有稳定技能的好友 PK 数据，断言 history 中 turnRows 非空并验证 Replay DOM。
- 建议为 /admin dashboard 增加 DATA_STORE=mysql 浏览器 smoke 或集成断言，覆盖真实 5 科 1000 达标展示。
- 本次未执行 git commit。
