# 校园宠物 - NG 需求决策记录

> 持续更新。NG 每提一个产品/设计决策，往下追加。每条决策含：编号 / 提出时间 / NG 原话（如有）/ 决策内容 / 实施状态 / 关联文件。

> Tech Lead: 陆衡。最后更新：2026-05-23。

---

## 1. 跳过绑定页（Casual 模式默认 bound:true）

- **提出时间**：2026-05-23
- **NG 原话**："Casual 模式根本不需要校园信息，让用户进来就玩，不要逼着填 4 步。"
- **决策内容**：register handler 在新建 user 对象时默认写入 `bound: true`，跳过手机号/年级/身份/头像 4 步绑定流程。Casual 模式不强制校园相关字段。`normalize.mjs` 增加 fallback：老用户若 `bound` 字段缺失且 mode 为 casual 且无 school/grade/position 字段，则自动放行 `bound = true`，避免历史账号被强制回绑定页。
- **实施状态**：✅ 已落地
- **关联文件**：
  - `server/index.mjs:961`（register handler user 对象 `bound: true`）
  - `server/normalize.mjs`（casual fallback 逻辑）

---

## 2. 注册页 input 必须有可见 label

- **提出时间**：2026-05-23
- **NG 原话**："只写 placeholder 是不行的，用户一打字就看不到提示了。"
- **决策内容**：注册页年龄、年级 input 必须用 `<label>` 包裹，label 文字常驻可见。不能只依赖 placeholder（输入后即消失，用户忘记字段含义）。
- **实施状态**：✅ 已落地
- **关联文件**：`client/views/register.html`（或注册组件模板）

---

## 3. 年龄/年级范围放宽

- **提出时间**：2026-05-23
- **NG 原话**："我们不限制年龄段，幼儿园也能玩，成人也能玩。"
- **决策内容**：
  - 年龄输入范围：`0-120`（不再限制 4-18）
  - 年级输入范围：`0-15`（不再限制 1-12，允许 0 表示学龄前、15 表示研究生等）
  - 用户自填，不做强校验。
- **实施状态**：✅ 已落地
- **关联文件**：register form 的 `min` / `max` 属性

---

## 4. 删除 onboarding "跳过" 按钮

- **提出时间**：2026-05-23
- **NG 原话**："welcome aboard 卡上有'跳过'按钮太丑了，主按钮就够了。"
- **决策内容**：onboarding "welcome aboard" 卡片删除"跳过"按钮，只保留主按钮。
- **实施状态**：✅ 已落地
- **关联文件**：`client/components/onboarding.js`（或对应卡片渲染逻辑）

---

## 5. onboarding 主按钮文案与行为分支

- **提出时间**：2026-05-23
- **NG 原话**："能开球就直接开，开不了就送他去仓库看，不要多余跳转。"
- **决策内容**：
  - `canOpen === true`：按钮文字"开新手精灵球"，点击直接调用 `openStarterBallNow()`（无需先进 warehouse）。
  - `canOpen === false`：按钮文字"去精灵仓库"，按钮带 `data-go-view="warehouse"`。
- **实施状态**：✅ 已落地
- **关联文件**：onboarding 主按钮渲染逻辑

---

## 6. onboarding dismissed 状态按账号隔离

- **提出时间**：2026-05-23
- **NG 原话**："一个账号点掉了，另一个账号也不显示，这是 bug。"
- **决策内容**：localStorage `dismissed` key 后缀拼接 `user.id`（例如 `onboarding.dismissed.${userId}`），实现按账号隔离。避免在同一浏览器切换账号时，A 账号 dismiss 导致 B 账号也不显示 onboarding。
- **实施状态**：✅ 已落地
- **关联文件**：onboarding 持久化逻辑

---

## 7. Sidebar 用户模块右上角小齿轮

- **提出时间**：2026-05-23
- **NG 原话**："用户卡右上角放个齿轮，点开弹模态框改资料。"
- **决策内容**：sidebar 用户信息模块右上角增加齿轮图标按钮，点击弹出用户资料编辑模态框。
- **实施状态**：✅ 已落地
- **关联文件**：`client/components/sidebar-user.*`

---

## 8. 可编辑字段：仅 username

- **提出时间**：2026-05-23
- **NG 原话**："只允许改昵称，别的字段不能改。"
- **决策内容**：模态框内仅 `username` 可编辑，规则：
  - 长度 2-20 字符
  - 允许中文 / 英文 / 数字 / 下划线
  - **不能重名**（忽略大小写比对，例如 `Alice` 与 `alice` 视为重复）
- **实施状态**：✅ 已落地
- **关联文件**：用户资料模态框组件 + 后端校验

---

## 9. 用户模态框只读字段

- **提出时间**：2026-05-23
- **NG 原话**："id、角色、校园、年龄、年级都不能改，展示就行。"
- **决策内容**：模态框内以只读形式展示：用户唯一 `id`、`role`、`schoolName`、`age`、`gradeLevel`。
- **实施状态**：✅ 已落地
- **关联文件**：用户资料模态框组件

---

## 10. 后端 API：PATCH /api/me/username

- **提出时间**：2026-05-23
- **NG 原话**：NG 口头确认走标准 mutateDb 模式
- **决策内容**：新增 `PATCH /api/me/username` 端点，必须遵守：
  - `requireAuth` 中间件
  - CSRF token 校验
  - 使用 `mutateDb` 而非 `loadDb + saveDb`（防并发覆盖）
  - 服务端二次校验长度/字符/重名（忽略大小写）
- **实施状态**：✅ 已落地
- **关联文件**：`server/index.mjs`（route 定义）

---

## 11. 撤销 utility-rail 中间栏

- **提出时间**：2026-05-23
- **NG 原话**："中间那条 rail 太丑了，撤了，恢复到 main 区域。"
- **决策内容**：撤销之前为 dashboard 加的 utility-rail 中间栏布局，恢复内容到 main 区域正常网格内。
- **实施状态**：❌ 撤销（前一版本设计）
- **关联文件**：`client/styles/dashboard.css` + `client/views/home.html`

---

## 12. 删除"逻辑"卡（home-learning-card）

- **提出时间**：2026-05-23
- **NG 原话**："sidebar 已经有学习训练入口，首页不要重复。"
- **决策内容**：首页 dashboard 移除 `home-learning-card`，避免与 sidebar 入口功能重复。
- **实施状态**：✅ 已落地
- **关联文件**：`client/views/home.html`

---

## 13. 删除"更多功能"卡（home-more-card）

- **提出时间**：2026-05-23
- **NG 原话**："sidebar 都有了，首页放'更多功能'就是噪音。"
- **决策内容**：首页 dashboard 移除 `home-more-card`。
- **实施状态**：✅ 已落地
- **关联文件**：`client/views/home.html`

---

## 14. 首页保留 7 张卡

- **提出时间**：2026-05-23
- **NG 原话**：NG 口头确认最终保留 7 张
- **决策内容**：首页 dashboard 仅保留以下 7 张卡片：
  1. `home-today`（欢迎卡）
  2. `home-companion`（等待开启的伙伴）
  3. `home-explore`（去岛找新伙伴）
  4. `home-rewards`（今日奖励）
  5. `streak-tier`（连胜挑战）
  6. `signin`（每日签到）
  7. `home-progress`（学习进度）
- **实施状态**：✅ 已落地
- **关联文件**：`client/views/home.html`

---

## 15. Dashboard 紧凑布局

- **提出时间**：2026-05-23
- **NG 原话**："卡片之间空隙太大，瀑布流自然填满就行。"
- **决策内容**：dashboard grid 设置：
  - `grid-auto-flow: dense`（启用密堆填洞）
  - companion 卡 `grid-row: span 2`（让高卡片自然纵向占两行，其它矮卡片填入空隙）
- **实施状态**：✅ 已落地
- **关联文件**：`client/styles/dashboard.css`

---

## 16. 新手球只发幼宠（第一形态）

- **提出时间**：2026-05-23
- **NG 原话**："新手怎么可能直接拿到进化形态？必须是幼宠。"
- **决策内容**：starter ball pool 严格限制只含**第一形态**（进化链起点）的精灵。后端开球逻辑必须按 `evolveFrom == null` 或显式 starter 白名单筛选。不能掉落已进化形态。
- **实施状态**：✅ 已落地
- **关联文件**：
  - `server/data/pets.json`（或精灵元数据）
  - `server/handlers/openStarterBall.mjs`（或 starter pool 筛选逻辑）

---

## 17. 精灵 101-110 重新识别（PNG 实际外观）

- **提出时间**：2026-05-23
- **NG 原话**："美术给的 png 跟我们之前命名的属性根本对不上，按 png 实际画面重新定。"
- **决策内容**：根据美术 PNG 实际画面重新校正 101-110 名称与属性：

| ID  | 名称       | 属性             | PNG 实际外观                |
|-----|-----------|------------------|----------------------------|
| 101 | 幽光葫灯   | ghost + fire     | 紫色万圣灯笼                |
| 102 | 秘语书灵   | psychic + dark   | 紫色魔法书 + 小腿           |
| 103 | 香茗瓷童   | water + steel    | 青花瓷茶杯 + 蒸汽           |
| 104 | 金摆时灵   | steel + psychic  | 金色怀表                    |
| 105 | 炼魂魔釜   | poison + fire    | 紫焰魔法锅                  |
| 106 | 棱晶方灵   | rock + ice       | 青色立方体 + 冰晶           |
| 107 | 流沙时漏   | ground + ghost   | 紫沙金边沙漏                |
| 108 | 雪魂水晶   | ice + fairy      | 水晶球 + 雪花笑脸           |
| 109 | 喜乐小丑   | fairy + fighting | 蓝白小丑木偶                |
| 110 | 触腕海妖   | water + dark     | 橙黄章鱼戴尖帽              |

- **实施状态**：✅ 已落地
- **关联文件**：`server/data/pets.json` (id 101-110)

---

## 18. PNG fallback 三段式

- **提出时间**：2026-05-23
- **NG 原话**："不要破图，最差也得有个占位。"
- **决策内容**：精灵图片加载采用三段式 fallback：
  1. 优先尝试 `.png`
  2. 失败回退 `.svg`
  3. 再失败显示灰底占位块（包含精灵编号 + "图标加载中"文字）
- **实施状态**：✅ 已落地
- **关联文件**：`client/components/pet-icon.js`（或图片组件）

---

## 19. 今日训练按钮滚动到 #lessonForm

- **提出时间**：2026-05-23
- **NG 原话**："点了今日训练没反应，要滚到表单上。"
- **决策内容**：今日训练按钮点击后行为：
  - 切换到 training 视图（如不在该视图）
  - `document.querySelector('#lessonForm').scrollIntoView({ behavior: 'smooth' })`
  - focus 提交按钮
- **背景**：之前用 `data-go-view="training"` 在已经处于 training 视图时是 noop（无任何视觉反馈），用户误以为按钮坏了。
- **实施状态**：✅ 已落地
- **关联文件**：今日训练按钮 click handler

---

## 20. 学习副本进入自动滚动到 #questionBox

- **提出时间**：2026-05-23
- **NG 原话**：NG 口头确认
- **决策内容**：`startDungeon()` 触发后，自动 `document.querySelector('#questionBox').scrollIntoView()`，让用户立刻看到题目区，无需手动滚动。
- **实施状态**：✅ 已落地
- **关联文件**：`startDungeon` 函数

---

## 21. World 频道 ephemeral 消息标记

- **提出时间**：2026-05-23
- **NG 原话**："server 重启 world 消息就没了，前端缓存的那些'幽灵消息'不能让人点赞，否则 404 一堆。"
- **决策内容**：world 频道 admin 公告是 ephemeral 性质：
  - 内存 LRU 80 条后裁剪
  - server 重启 memory 清空
  - 前端 localStorage 可能缓存"幽灵消息"（后端已不存在的旧消息）
  - 这些幽灵消息渲染时点赞按钮 `disabled`，并显示小标签 **"本地缓存"** 提示用户
- **实施状态**：✅ 已落地
- **关联文件**：world 频道渲染组件 + 缓存层

---

## 22. Like API 错误码：410 替代 404

- **提出时间**：2026-05-23
- **NG 原话**："404 让人误以为整个 API 挂了，应该用 410 表示'消息已过期'。"
- **决策内容**：点赞接口找不到 world 消息时：
  - 返回 HTTP `410 Gone`，body 文案"消息已过期"
  - 不再返回误导性的 `404 消息不存在`
- **实施状态**：✅ 已落地
- **关联文件**：`server/index.mjs` like handler

---

## 23. bound:true 写入位置

- **提出时间**：2026-05-23
- **NG 原话**：NG 口头确认
- **决策内容**：在 `register handler` 内构造 user 对象时，第 961 行附近显式写入 `bound: true,`。该字段位于 user 对象内部（非外层 response），确保持久化进 db。
- **实施状态**：✅ 已落地
- **关联文件**：`server/index.mjs:961`

---

## 24. normalize.mjs casual fallback 规则

- **提出时间**：2026-05-23
- **NG 原话**：NG 口头确认
- **决策内容**：`normalize.mjs` 加入 fallback 规则：
  ```js
  if (!u.bound && u.mode === 'casual' && !u.schoolId && !u.gradeLevel && !u.position) {
    u.bound = true;
  }
  ```
- **目的**：v1.0 之前注册的老用户没有 `bound` 字段，避免登录后被强行拽进绑定页。
- **实施状态**：✅ 已落地
- **关联文件**：`server/normalize.mjs`

---

## 25. mutateDb 强制模式

- **提出时间**：2026-05-23（沿用项目既有约定）
- **NG 原话**："不要再用 loadDb + saveDb 的老套路，并发会丢数据。"
- **决策内容**：所有改 `db.users` / `db.pets` / `db.world` 等数据的操作**必须**走 `mutateDb(fn)` 单一入口：
  - 加锁
  - 读取最新状态
  - 应用 mutation
  - 原子写回
- **禁止**：`const db = loadDb(); db.users.push(x); saveDb(db)` 模式（中间任何 await 都会导致并发覆盖）。
- **实施状态**：✅ 已落地（项目级约定）
- **关联文件**：`server/db.mjs` mutateDb 实现 + 所有 handler

---

## 工程纪律提醒（详见 LESSONS_LEARNED_WINDOWS_DEV.md）

本文档聚焦**产品/设计决策**；以下工程教训沉淀在 [`LESSONS_LEARNED_WINDOWS_DEV.md`](./LESSONS_LEARNED_WINDOWS_DEV.md)，互补使用：

- Write 工具 NUL 字节风险（Windows 写文件意外注入 \\u0000）
- sandbox bash 写操作会污染 Windows 真实文件（mount 双向）
- mount 滞后 vs Read 真实（Edit 后再 Read 可能拿到旧内容，以 Read 为准）
- 纯空白页诊断优先级：先 F12 看 SyntaxError，再看运行时（2026-05-23 line 3001 孤立 `*/` 教训）
- 后端改动必须重启 server（hot reload 不覆盖 .mjs handler）
- 隐式前置条件 = UX 灾难（按钮 noop 不等于按钮坏了，但用户感知一样）

---

## 26. 图鉴列表卡去掉编号和稀有度

- **提出时间**：2026-05-23
- **NG 原话**："新版图鉴里面很多精灵展示了编号和稀有度，这些需要用户点击详情才展现的东西，不要展现在图鉴的精灵列表里"
- **决策内容**：新版图鉴（renderCreaturesPreview / pokedex 列表）的每张精灵卡只保留图 + 名字。编号、稀有度、types、baseStats 全部移到点击进详情模态框后显示。
- **实施状态**：🔄 进行中
- **关联文件**：public/app.js renderCreaturesPreview 相关 line

---

## 27. PC 切 view 后回首页变 mobile 布局

- **提出时间**：2026-05-23
- **NG 原话**："PC版经常点击了副本或者其他地方，回到首页之后变成了mobile版了"
- **决策内容**：响应式 bug。修复 view 切换时残留的 mobile-mode class 或 CSS 选择器。回首页应保持 PC 宽屏布局。
- **实施状态**：🔄 进行中
- **关联文件**：public/app.js renderViews + public/styles.css @media

---

## 28. 野外难度递增 + 古代遗迹提级

- **提出时间**：2026-05-23
- **NG 原话**："野外捕捉的场地应该是难度递增的，野外的小精灵的级别应该都是比较高的，古代遗迹的小精灵我去pk的时候一下就打赢了，可是我是刚注册的新手"
- **决策内容**：野外 region 按难度递增分级。建议：新手草地 lv 3-8 / 中级 lv 12-22 / 高级 lv 28-40 / 古代遗迹 lv 50-65。古代遗迹应该是高难度区，新手不该打赢。沈喆调 wildRegions() 配置。
- **实施状态**：🔄 进行中
- **关联文件**：server/index.mjs wildRegions / /api/wild/encounter

---

## 29. 探索 v2 勾选框 UI 修复

- **提出时间**：2026-05-23
- **NG 原话**："探索v2新版精灵那个勾选框位置不对，跑上面去了，而且还加了个很长的边框"
- **决策内容**：野外捕捉视图里"v2 新版精灵"勾选框位置错乱（跑到顶部），且加了一个无关的长边框。修：checkbox 应该跟随 label 水平排列，去掉错误边框。
- **实施状态**：🔄 进行中
- **关联文件**：public/app.js renderWild + public/styles.css v2-toggle 相关

---

## 30. 野外精灵显示等级

- **提出时间**：2026-05-23
- **NG 原话**："野外精灵也应显示等级"
- **决策内容**：野外捕捉视图的精灵卡片应在精灵图旁显示 "Lv. X" 等级。从 wildEncounter / wildCreature.level 字段读。
- **实施状态**：🔄 进行中
- **关联文件**：public/app.js renderWild 渲染模板

---

## 31. 越稀有的精灵初始属性越高

- **提出时间**：2026-05-23
- **NG 原话**："越稀有的精灵初始属性越高"
- **决策内容**：creatures.json 中 baseStats 按 rarity 递增。期望区间：common 280-320 / rare 330-380 / epic 390-440 / legendary 460-520。校对现有 110 个精灵，调整明显违规的（不全量重写）。
- **实施状态**：🔄 进行中
- **关联文件**：server/data/creatures.json + 设计意图说明

---

## 32. PK 战斗激烈纯音乐

- **提出时间**：2026-05-23
- **NG 原话**："PK中应该有一段激烈的音乐，纯音乐"
- **决策内容**：PK 战斗视图渲染时播放激烈纯音乐 BGM，战斗结束（win/lose/escape）停止。音量默认 0.5，加 mute 按钮 + localStorage 记忆。
- **实施状态**：🔄 进行中
- **关联文件**：public/app.js renderBattle + public/assets/audio/

---

## 33. 已进化挑战失败 3 次当日锁定

- **提出时间**：2026-05-23
- **NG 原话**："寻找已进化挑战应当在战斗失败3次之后当日不可再寻找"
- **决策内容**：用户挑战已进化精灵失败累计 3 次后，当日（UTC+8 gameDayKey）不能再寻找/挑战。需后端 user.evolvedChallenge {date, failCount} 字段，失败时 +1，到 3 抛 423 Locked。前端 UI 显示"今日剩余挑战 X/3"。
- **实施状态**：🔄 进行中
- **关联文件**：server/index.mjs evolved-challenge API + store/normalize.mjs + public/app.js

---

## 34. 精灵仓库选择使用哪只

- **提出时间**：2026-05-23
- **NG 原话**："用户在精灵仓库中可用选择使用哪一只宝可梦，如果只有一只那就是默认，如果超过1只用户可用指定使用哪一只，指定了之后，不论学习还是战斗，默认都选择用户指定的那一只。只需要用户点击精灵仓库中的精灵卡牌下方的"使用"即可，点击之后按钮变成灰色，显示"已使用"其他未使用的精灵下面依然出现使用按钮，使用了就切换成灰色的已使用。"
- **决策内容**：每张精灵卡下加按钮：active=false → "使用"可点 / active=true → "已使用"灰色 disabled。点击切换 active（全局唯一）。学习/战斗读 active 精灵。后端 POST /api/me/active-pet，前端 renderWarehouse 加按钮 + onclick。1 只时自动默认 active=true（已有 normalize 处理）。
- **实施状态**：🔄 进行中
- **关联文件**：server/index.mjs + public/app.js renderWarehouse

---

## 35. 战斗界面双方等级显示

- **提出时间**：2026-05-23
- **NG 原话**："野外战斗和与好友精灵战斗界面，只要相遇了 就应该显示对方的等级，PK界面也都要显示双方等级"
- **决策内容**：野外战斗 / 好友战斗 / PK 任何相遇/对战界面都要显示双方精灵的 Lv.X。玩家方精灵名旁 + 对手方精灵名旁。
- **实施状态**：🔄 进行中
- **关联文件**：public/app.js renderBattle + challengeFriend replay

---

## 36. v1 pokemon 路径也用 region level 梯度

- **提出时间**：2026-05-23
- **NG 原话**："你之前的野外捕捉分类失效了，在古代遗迹碰到的精灵都只有5级。没有按稀有度递增精灵等级"
- **决策内容**：上一轮决策 28 只给 v2 creature 路径（PET_PARADISE_V15_BATTLE=1 + ?v=2）加了 region level，v1 默认路径仍 hardcode 1-5。修：v1 路径也读 region.minLevel/maxLevel，保证默认行为符合"难度递增"预期。
- **实施状态**：🔄 进行中
- **关联文件**：server/index.mjs /api/wild/encounter v1 分支

---

## 37. 扩展 33 号已进化挑战锁定（再战失败计数 + PK 按钮锁定）

- **提出时间**：2026-05-23
- **NG 原话**："野外捕捉PK 失败之后 现在 再战一次，今日剩3/3次，怎么一直是3/3次？而且寻找已进化挑战 今日已锁定，明日再战 按钮都灰色了，但是PK挑战按钮依然可以按"
- **决策内容**：扩展决策 33（已进化挑战失败锁定）：
  1. `/api/battle/wild-retry`（再战）失败也要 `evolvedChallenge.failCount++`，跟初次挑战失败同等处理。
  2. 前端所有可触发战斗的按钮（"PK 挑战" / "迎战" / wild encounter "挑战"等）都要根据 `state.user.evolvedChallenge.failCount >= 3` disabled + title "今日已锁定，明日再战"。
  3. 锁定只阻挡战斗发起，不阻挡正常野外遭遇/捕捉/图鉴。
- **实施状态**：🔄 进行中
- **关联文件**：server/index.mjs /api/battle/wild-retry + public/app.js wild 视图所有战斗按钮

---

## 38. 精灵详情用 GIF 动态图

- **提出时间**：2026-05-23
- **NG 原话**："新版图鉴以及其他的新版宠物的详情页 精灵应该是一个动态图，我将精灵101号的动态图放在了D:\pet-paradise\pet-paradise\public\assets\creatures\gif文件夹里面，你给他对应上，并且在精灵详情界面展示这个图，以后也如此，记得写入文档"
- **决策内容**：精灵详情模态框优先显示 `/assets/creatures/gif/{id}.gif`，加载失败 fallback 到 PNG/SVG/占位。列表卡片保持 PNG（性能）。后续补 GIF 只需放对应文件，前端自动检测。详细约定见 docs/CREATURE_ASSETS.md。
- **实施状态**：✅ 已落地
- **关联文件**：public/app.js (window.creatureImgFallback + openCreatureDetailModal) / docs/CREATURE_ASSETS.md

---

## 39. 精灵叫声 OGG + 暂存/正式双路径约定

- **提出时间**：2026-05-23
- **NG 原话**："ogg音频和wav你自己选一个，我会将精灵的声音放入D:\pet-paradise\pet-paradise\public\assets\creatures\mp3里面，不论是gif还是mp3 你都应该将他们复制到对应的文件夹里面然后进行链接，这两个文件夹是我放东西的地方，正式上线可能需要你删除的。"
- **决策内容**：
  1. 精灵详情模态加"听叫声"按钮，调 `/assets/creatures/cry/{id}.ogg` 播放（音量 0.6，失败 toast 提示"叫声制作中"）。
  2. **音频格式选 OGG**（理由：体积小 8 倍 + 项目现有 pokemon cries 也是 ogg）
  3. **建立暂存/正式双路径约定**：
     - 暂存区（NG 工作目录，上线删）：`assets/creatures/gif/`（GIF）+ `assets/creatures/mp3/`（音频，名字叫 mp3 但里面可放 ogg/wav）
     - 正式路径（前端引用，上线保留）：`assets/creatures/anim/{id}.gif` + `assets/creatures/cry/{id}.ogg`
  4. **流程**：NG 把素材丢暂存 → Claude PM 选格式 cp 到正式 → 前端按 id 自动拼路径引用
  5. GIF 主图引用路径从 `gif/` 迁移到 `anim/`（fallback 函数同步兼容两条路径以防回滚）
- **实施状态**：✅ 已落地（101.gif 和 101.ogg 已 cp 到正式路径，前端引用切到 anim/ + cry/）
- **关联文件**：public/app.js (openCreatureDetailModal 加叫声按钮 + creatureImgFallback 路径切换) / docs/CREATURE_ASSETS.md (大幅更新含暂存区说明 + OGG 规格 + 上线清理流程)

---

## 40. 接入新精灵 111-120

- **提出时间**：2026-05-24
- **NG 原话**："pet_111_prism_pangolin 到pet120已经就绪，放在了 D:\pet-paradise\pet-paradise\New_pet\creatures，把他们也接入，声音文件还在制作中"
- **决策内容**：
  1. NG 在 `New_pet/creatures/` 提供 10 个 PNG，文件名带英文描述（`pet_{id}_{english}.png`）
  2. Claude PM cp 到 `public/assets/creatures/{id}.png`（纯数字命名，前端按 id 自动拼）
  3. PM Read 每张 PNG 视觉识别 + 写 creatures.json 中文 name / types / baseStats / rarity / description
  4. 110 → 120 精灵总数，全部 18 type 覆盖更平衡
  5. 声音 NG 待补到 `assets/creatures/mp3/{id}.{ogg/wav}` 暂存区，PM 后续 cp 到 `cry/{id}.ogg`
  6. 沿用决策 39 的"暂存/正式双路径"约定
- **实施状态**：✅ 已落地（10 个 PNG cp + creatures.json append + CREATURE_ASSETS.md 更新）
- **关联文件**：public/assets/creatures/111-120.png / server/data/creatures.json L2248-2406 / docs/CREATURE_ASSETS.md 第三批扩充章节

---

## 41. 副本/学习挑战进度 "?/6" + 110 改名"精灵画板"

- **提出时间**：2026-05-24
- **NG 原话**：
  1. "副本挑战出来之后弹出提示 本轮挑战成功率 ?/6 怎么有个问号?"
  2. "#110号精灵改名叫:精灵画板"
- **决策内容**：
  1. **修 "?/6"**：根因 app.js L1984-1985 前端用 `?? '?'` 占位；后端 5 处响应的 progress 字段缺 correct/total。修：前端兜底 0；后端 path-challenge / wrongbook / dungeon / lesson 共 6 处响应 progress 加 `{ correct, total }` 字段。
  2. **110 改名**：PM 之前误识别 110 为"触腕海妖章鱼"，但文件名 `pet_110_paint_palette_pixie` 已说是 paint palette。NG 命名"精灵画板"。types `water+dark` → `normal+fairy`（pixie 仙子系），description 改"顶着画家帽的圆形调色板小妖，颜料能涂出会动的小画。"
- **实施状态**：✅ 已落地（必须重启 server，后端改了 server/index.mjs 6 处）
- **关联文件**：public/app.js L1984-1988 / server/index.mjs L950/994/1722/1862/2055/2080 / server/data/creatures.json id 110

---

## 持续追加

> 本文档为**追加式**记录。NG 每提出一个新的产品/设计决策，由 Tech Lead 在文末 `## N. 标题` 追加新条目，编号递增。
>
> 每条必须包含：编号 / 提出时间 / NG 原话（无原话写"NG 口头确认"）/ 决策内容 / 实施状态 / 关联文件。
>
> 决策被撤销时，原条目**不删除**，仅将"实施状态"改为 ❌ 撤销，并在"决策内容"末尾追加撤销原因 + 撤销时间。保留历史可追溯。
>
> 与 [`LESSONS_LEARNED_WINDOWS_DEV.md`](./LESSONS_LEARNED_WINDOWS_DEV.md) 互补：本文记"做什么"，那里记"怎么做才不踩坑"。

---

_End of REQUIREMENTS_LOG.md_
