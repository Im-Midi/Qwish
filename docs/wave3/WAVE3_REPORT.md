# Wave3 QA 总验收报告

生成时间：2026-05-22 13:34:03 CST
项目路径：/Users/ng/pet-paradise
执行角色：QA / reviewer
约束：未执行 git commit

## 测试范围

1. 语法检查
   - public/app.js
   - public/admin.js
   - server/index.mjs
   - server/game-logic.mjs
   - scripts/*.mjs

2. 自动化回归
   - npm test
   - npm run check
   - MYSQL_DATABASE=pet_paradise_dev QUESTION_TARGET_PER_SUBJECT=1000 npm run mysql:check:questions
   - npm run mysql:smoke

3. 浏览器 smoke（DATA_STORE=mysql，http://127.0.0.1:5198）
   - 首页：登录/注册入口、今日冒险仪表盘、新手精灵球流程
   - 学习 / co-op：学习副本入口、好友中心 co-op 邀请区域、发起共同副本邀请
   - 好友 PK replay：好友关系建立后挑战好友，校验 replay 卡片、HP meter、回合日志、效果描述与只读说明
   - /admin：管理员登录后查看 MySQL 只读 dashboard、题库达标、正规化切片状态

## 执行命令/步骤

### 命令行检查

```bash
node --check public/app.js
node --check public/admin.js
node --check server/index.mjs
node --check server/game-logic.mjs
for f in scripts/*.mjs; do node --check "$f"; done
```

结果：通过。

```bash
npm test
```

结果：通过，89/89 tests pass。

```bash
npm run check
```

结果：通过。本地资源检查返回 ok=true，pokemon=1025，items=250，icons=1025，animated=649，showdown=967，cries=1025。

```bash
MYSQL_DATABASE=pet_paradise_dev QUESTION_TARGET_PER_SUBJECT=1000 npm run mysql:check:questions
```

结果：通过。5 个科目均达到 1000/1000 approved：语文、英语、逻辑、数学、科学。

```bash
npm run mysql:smoke
```

结果：通过。临时 MySQL smoke DB 完成 setup、migrate-questions、check-questions、服务 health、normalized inventory/pokemon/pokedex 与 cleanup。

### 浏览器 smoke 步骤

服务状态：使用已运行的 http://127.0.0.1:5198，/api/health 显示：

```json
{"ok":true,"pokemon":1025,"items":250,"cries":1025,"remoteRuntimeCalls":false,"dataStore":"mysql","mysqlReady":true}
```

1. 首页
   - 访问 http://127.0.0.1:5198/
   - 注册测试用户 wave3qa_0522_1328。
   - 验证左侧导航、欢迎页、登录/注册表单正常渲染。
   - 开启新手精灵球，获得初始伙伴与背包奖励。
   - 控制台无 JS error。

2. 学习页 / co-op
   - 进入“学习副本”，验证出战宠物下拉与 5 个副本卡片正常显示。
   - 创建测试好友 w3qa_partner_1329，并为双方开启 starter pet。
   - 建立好友关系后进入“我的好友中心”。
   - 验证 co-op 区域显示好友下拉、副本下拉和“发起邀请”。
   - 点击“发起邀请”，页面显示“已邀请 / 数学森林 / 房主 / 好友 / 过期 / 结果待提交”。
   - 控制台无 JS error。

3. 好友 PK replay
   - 在好友卡片点击“挑战好友”。
   - 页面显示“FRIEND PK REPLAY”、双方名称、胜负徽章、双方 HP meter、技能回合 replay、效果描述（如“效果拔群”）与“只读、不播放好友宝可梦声音、不提供互动入口”说明。
   - 控制台无 JS error。

4. /admin DATA_STORE=mysql
   - 使用 admin/admin 登录管理员会话。
   - 访问 http://127.0.0.1:5198/admin。
   - 验证 dashboard 显示 dataStore=mysql、服务 OK、本地宝可梦 1,025、本地道具 250、运行时远程 API=无。
   - 验证题库 5 科均显示 1,000 / 1,000 已达标。
   - 验证 MySQL 正规化切片均 ready：battle_history、coop_dungeon_sessions、user_inventory_items、user_pokemon、user_pokedex_entries。
   - 控制台无 JS error。

## 通过项

- node --check 覆盖目标 JS/MJS 文件，全部通过。
- npm test 全量回归 89/89 通过。
- 本地资源完整性检查通过，未发现缺失本地核心资源。
- MySQL 题库 pet_paradise_dev 在 QUESTION_TARGET_PER_SUBJECT=1000 下 5 科全部达标。
- mysql:smoke 通过，覆盖临时 DB setup、题库迁移/检查、MySQL runtime health、normalized 数据切片与 cleanup。
- 首页 smoke 通过：未登录、注册、登录后仪表盘、新手球流程均可用。
- 学习副本 smoke 通过：有出战宠物后副本列表正常渲染。
- co-op smoke 通过：好友关系建立后可以发起共同副本邀请，状态卡正常显示。
- 好友 PK replay smoke 通过：挑战后 replay 区块显示胜负、HP、回合技能和只读约束说明。
- /admin DATA_STORE=mysql smoke 通过：管理员可看到 MySQL dashboard、题库达标和正规化切片 ready 状态。
- 浏览器 smoke 全程未观察到 JS console error。

## 失败项与复现

本轮未发现阻塞失败项。

观察项（非阻塞）：
- 注册用户开启新手精灵球后，首页同屏同时出现“PARTNER GET! 获得 Sizzlipede！”状态卡，但“当前伙伴”标题在该次渲染中仍短暂显示“等待开启的伙伴”。进入学习副本后，出战宠物下拉正确显示 Sizzlipede Lv.1，说明数据已写入；建议后续关注首页开球后的局部刷新一致性。
  - 复现步骤：新用户注册 -> 首页点击“开启新手精灵球” -> 观察伙伴舞台标题与 PARTNER GET 状态卡。
  - 实际结果：状态卡显示已获得伙伴，伙伴舞台标题仍显示等待开启。
  - 预期结果：伙伴舞台标题应同步显示已获得伙伴。
  - 优先级建议：P3 / 低，视觉一致性问题，不阻断主流程。

## 风险与建议

- co-op 本轮浏览器 smoke 覆盖到“发起邀请”和状态卡展示；join/start/results 已由自动化与 mysql:smoke 覆盖，但未在浏览器中用双会话完整走完 UI 闭环。建议后续增加 Playwright 双上下文 E2E 覆盖 host/partner 全流程。
- 好友 PK replay 本轮覆盖了即时挑战后 replay 渲染；建议后续补充 history 中 Replay 按钮的浏览器级回放用例，避免只覆盖即时结果卡。
- /admin 依赖管理员账号 admin/admin 的本地开发数据；建议在 QA 文档或测试脚本中明确 MySQL dev 环境 admin seed 策略，降低环境漂移风险。
- 首页新手球局部刷新存在低优先级视觉一致性观察项，建议加入回归断言或修正局部渲染状态。

## 下一步

1. 为 co-op host/partner join/start/submitResult 增加双浏览器上下文 E2E。
2. 为 friend battle history Replay 按钮增加浏览器 smoke 自动化。
3. 修复或确认首页新手球后伙伴舞台标题刷新一致性。
4. 将 Wave3 smoke 中的关键浏览器路径沉淀为可重复执行脚本，减少人工验证成本。
