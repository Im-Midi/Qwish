# QA Overnight Regression Report

Date: 2026-05-22
Role: qa/reviewer
Project: `/Users/ng/pet-paradise`
Constraint observed: no git commit performed.

## 测试范围

- 语法检查：`public/app.js`、`server/index.mjs`、`server/game-logic.mjs`、`scripts/setup-mysql.mjs`、`scripts/migrate-db-json-mysql.mjs`。
- 自动化回归：全量 Node test runner、静态本地资源检查、MySQL 题库完整性检查。
- MySQL runtime smoke：以 `DATA_STORE=mysql` 启动服务，覆盖健康检查、注册、开新手球、开始训练并提交首题、世界聊天、用户搜索、好友申请/接受/列表、好友宝可梦只读视图、私信、好友 PK。

## 执行命令/步骤

```bash
node --check public/app.js \
  && node --check server/index.mjs \
  && node --check server/game-logic.mjs \
  && node --check scripts/setup-mysql.mjs \
  && node --check scripts/migrate-db-json-mysql.mjs

npm test
npm run check
npm run mysql:check:questions
npm run mysql:setup
PORT=5187 DATA_STORE=mysql SESSION_SECRET=qa-smoke-secret node server/index.mjs
PORT=5187 node /tmp/pet-paradise-mysql-smoke.mjs
```

Smoke 脚本临时路径：`/tmp/pet-paradise-mysql-smoke.mjs`。

## 通过项

1. 语法检查通过
   - `public/app.js`
   - `server/index.mjs`
   - `server/game-logic.mjs`
   - `scripts/setup-mysql.mjs`
   - `scripts/migrate-db-json-mysql.mjs`

2. 自动化测试通过
   - `npm test`: 76/76 passed，0 failed。
   - `npm run check`: 本地资源检查通过，结果包含 `pokemon: 1025`、`items: 250`、`icons: 1025`、`animated: 649`、`showdown: 967`、`cries: 1025`。
   - `npm run mysql:check:questions`: 通过；chinese、english、logic、math、science 五科均 `approved: 1000` / `total: 1000` / `passed: true`。
   - `npm run mysql:setup`: 通过；`db: pet_paradise_dev`，MySQL version `9.6.0`。

3. `DATA_STORE=mysql` smoke 通过
   - `/api/health` 返回 `ok: true`、`dataStore: mysql`、`mysqlReady: true`、`remoteRuntimeCalls: false`。
   - 成功注册两个唯一 smoke 用户：`qa_a_mpfpm7kr_3070`、`qa_b_mpfpm7kr_3070`。
   - 两个用户均成功 `/api/open-ball`，返回 starter pet instanceId。
   - 用户 A 成功 `/api/lesson/start` 并 `/api/lesson/answer` 提交首题；训练 session 建立，进度从 0 进入 1/3。本次 smoke 使用占位错误答案，验证的是训练启动、答题写入和响应结构。
   - 世界频道 `/api/chat/messages` 成功发言并可通过 world feed 读回；响应标记 `ephemeral: true`、`storage: memory-and-localStorage`。
   - 用户搜索返回目标用户；好友申请、接受、好友列表均成功。
   - 好友宝可梦只读接口返回 `readonly: true` 且有宝可梦列表。
   - 私信发送 201，接收方 inbox 可读回同一消息。
   - 好友 PK `/api/battle/friend` 成功返回 battle winner，并返回只读 opponent snapshot。

## 失败项与复现

无阻塞失败项。

## 风险与建议

- 非阻塞风险：MySQL smoke 使用开发库 `pet_paradise_dev`，会留下本次 QA 用户、好友关系、私信、审计记录等测试数据。建议后续增加专用 smoke 数据库或在脚本中按前缀清理 `qa_*` 用户及关联数据，避免长期污染手工验证环境。
- 非阻塞风险：服务启动时 Express session MemoryStore 打印生产环境警告；本地 smoke 可接受，但若计划长期运行 MySQL 模式服务，应切换为可持久化/可扩展 session store。
- 非阻塞覆盖缺口：本次 smoke 主要走 API 层，没有用真实浏览器覆盖移动端布局、跨浏览器、刷新后会话恢复和前端交互事件。建议下一轮在同一 MySQL 环境补一轮 Playwright 或手工浏览器 E2E。
- 非阻塞覆盖缺口：训练 smoke 首题使用占位错误答案，没有验证正确答案奖励路径；全量自动化中已有 path challenge pass/fail 覆盖，但 runtime smoke 可进一步加入可解题目或测试专用题库以验证正向奖励。
