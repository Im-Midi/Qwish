# Pet Paradise 全面审查与整改方案

审查范围：数据库迁移、题库迁移与规模、后台独立页面、UI/移动端/视觉体系、运行时数据来源。

## 核心结论

当前项目功能推进较快，但底层仍是原型阶段架构：

1. 业务运行仍主要依赖 `server/data/db.json` 与 JSON 文件。
2. MySQL 目前只有建库建表脚手架，没有接入运行时读写。
3. 题库仍是 `server/data/question-bank/*.json` 的模板/素材模式，不是数据库题库。
4. 后台不是独立页面，而是前台 SPA 的 `adminView`。
5. UI 已有 Apple-like 改造，但仍混杂 16-bit 厚重样式、后台表格、长文案和补丁式 CSS。
6. 若目标是长期运营，必须先做数据层与后台架构整改，再继续堆功能。

---

## 当前数据状态

### 仍在 `db.json` 的内容

- users
- schools
- chatMessages
- audit
- 用户学习状态
- 错题本
- 每日任务状态
- 学习路径进度
- 用户宝可梦
- 背包
- 图鉴

当前实际统计：

- users：10
- schools：0
- chatMessages：2
- audit：42

### 仍在 JSON 文件的内容

- 题库：`server/data/question-bank/*.json`
- 学习路径：`server/data/learning-paths/default.json`
- 宝可梦主数据：`public/data/pokemon.json`
- 物品主数据：`public/data/items.json`
- asset manifest：`public/data/asset-manifest.json`

### 仍在代码常量里的内容

- 野外区域
- 精灵球倍率
- 遭遇稀有度规则
- 战斗技能表
- 属性克制表
- 学习副本配置
- 奖励物品池
- 经验糖果本地元数据

---

## MySQL 现状

已有：

- `mysql2`
- `server/mysql-schema.sql`
- `scripts/setup-mysql.mjs`
- `npm run mysql:setup`

但没有：

- MySQL Store/Repository
- `DATA_STORE=mysql` 实际切换
- `db.json -> MySQL` 迁移脚本
- 题库 JSON -> MySQL 迁移脚本
- 学习路径 JSON -> MySQL 迁移脚本
- 宝可梦/物品 JSON -> MySQL 迁移脚本
- 运行时 API 使用 MySQL

结论：**MySQL 尚未真正接入业务运行。**

---

## 题库现状

| 学科 | 模板数 | 素材数 | 当前理论可生成量 |
|---|---:|---:|---:|
| 数学 | 10 | 0 | 远超 1000，因参数化题较多 |
| 英语 | 5 | 31 | 约 135 |
| 语文 | 5 | 16 | 约 80 |
| 科学 | 4 | 13 | 约 38 |
| 逻辑 | 4 | 12 | 数列题充足，素材类不足 |

如果目标是数据库内每学科至少 1000 道已审核题：当前静态入库题量等于 0，每科都需要正式生成、去重、审核、入库。

---

## UI / 后台现状

### 前台

已有：

- PWA meta
- 移动端 bottom tab
- Apple-like 部分样式
- 宝可梦动图、本地资源
- 较多功能闭环

问题：

- 功能过多，移动端 bottom tab 超载。
- Apple-like 和 16-bit 强边框/阴影混杂。
- CSS 后置补丁多，可维护性下降。
- 页面信息密度高，阅读负担较大。

### 后台

当前后台是：

```html
<section id="adminView" class="view hide"></section>
```

并由前台 `app.js` 渲染。

问题：

- 后台不是独立页面。
- 普通前台加载后台代码。
- 后台表格/表单和前台体验混杂。
- 后续题库、数据库、审计、运营管理会越来越难维护。

---

# 整改方案

## Phase 0：冻结继续堆功能，先建立迁移边界

目标：避免继续扩大 JSON 架构债务。

任务：

1. 明确所有写数据 API 的数据归属。
2. 增加 migration 状态检查：`/api/health` 必须真实报告当前 store。
3. 建立 `server/store/` 目录：
   - `json-store.mjs`
   - `mysql-store.mjs`
   - `index.mjs`
4. 所有 route 不再直接操作 `db` 对象，而通过 store 方法。
5. 保留 JSON fallback，先让测试继续通过。

验收：

- `DATA_STORE=json npm test` 通过。
- `DATA_STORE=mysql npm test` 至少能跑健康检查和基础账号流。
- route 中不再大规模直接 `db.users.push()` / `db.audit.push()`。

---

## Phase 1：核心动态数据迁移 MySQL

优先迁移最容易并发冲突的数据：

1. users
2. user_profiles
3. schools
4. school_memberships
5. chat_messages
6. chat_message_likes
7. audit_events
8. user_learning_stats
9. wrong_book_entries
10. learning_sessions
11. user_daily_progress
12. user_path_progress
13. user_pokemon
14. user_bag_items
15. user_pokedex_entries

关键整改：

- `users.id`、`schools.id`、`chat_messages.id` 使用 `AUTO_INCREMENT`。
- 不继续使用 `app_state` 管理 nextId。
- 背包、宝可梦、图鉴拆表，不再塞在 users JSON 里。
- audit 独立分页查询。

迁移脚本：

```text
scripts/migrate-json-to-mysql.mjs
```

迁移后校验：

- 用户数一致
- 宝可梦实例数一致
- 背包非 0 道具数一致
- 聊天数一致
- audit 数一致
- 管理员 admin/admin 可登录

---

## Phase 2：题库迁移数据库，并实现每学科 1000 题目标

建议 schema：

1. `question_subjects`
2. `question_templates`
3. `question_materials`
4. `questions`
5. `question_generation_jobs`
6. `question_audit_logs`

题目入库流程：

1. 导入现有 JSON 模板和素材。
2. 批量生成候选题。
3. 计算 `prompt_hash` 与 `full_hash` 去重。
4. 自动质量校验。
5. 进入 `pending_review`。
6. 审核通过变为 `approved`。
7. 前台答题只抽 `approved` 题。

每科目标：

| 学科 | 入库目标 | 策略 |
|---|---:|---|
| 数学 | 1000+ | 参数化生成 + 自动验算 |
| 英语 | 1000+ | 扩 300-500 词/短语 + 句型模板 |
| 语文 | 1000+ | 扩词语/成语/拼音/量词/阅读素材 |
| 科学 | 1000+ | 扩动物/植物/人体/地球/宇宙/物理/化学常识 |
| 逻辑 | 1000+ | 数列参数题 + 分类/条件推理/图形规律素材 |

后台必须显示：

- 每科总题数
- approved 数
- pending_review 数
- rejected 数
- 每知识点覆盖数
- 是否达到 1000 题目标

---

## Phase 3：学习路径、宝可梦、物品、配置入库

### 学习路径

迁移：

- `learning_paths`
- `learning_path_nodes`

后台编辑从写 JSON 改为写 DB。

### 宝可梦和物品主数据

迁移：

- `pokemon_species`
- `items`
- `asset_manifest_entries`

注意：图片、gif、叫声文件不建议塞数据库。数据库只存路径、hash、元数据。

### 游戏配置

逐步迁移：

- wild_regions
- wild_ball_rules
- encounter tier rules
- battle moves
- type effectiveness
- dungeon configs
- reward pools

这些可先迁成配置表，后台可读，后续再支持编辑。

---

## Phase 4：独立后台页面

拆出：

```text
public/admin.html
public/admin.js
public/admin.css
```

前台保留：

```text
public/index.html
public/app.js
public/styles.css
```

服务端新增明确路由：

```js
app.get('/admin', (req, res) => {
  res.sendFile(path.join(PUBLIC, 'admin.html'));
});
```

后台模块：

1. Dashboard
2. 用户管理
3. 校园管理
4. 聊天审核
5. 题库管理
6. 题目审核
7. 题目生成任务
8. 学习路径
9. 宝可梦/物品数据
10. 审计日志
11. 系统健康与迁移状态

验收：

- `/admin` 加载 `admin.html`。
- 前台不包含 `adminView`。
- 前台不加载 `admin.js`。
- 非 admin 访问后台被拒绝或跳转。
- admin 可以完成当前所有后台操作。

---

## Phase 5：UI 全面整改

设计定位：

> Apple-like Learning Companion + Pokémon-inspired Delight

原则：

- Apple-like 是主系统。
- 宝可梦/像素风只做点缀。
- 少阴影、少强边框、少高饱和背景。
- 字体更轻，层级更清楚。
- 每屏只服务一个主要任务。

移动端主导航改为 5 项：

```text
首页 / 伙伴 / 学习 / 探索 / 我的
```

其他入口进入二级页面：

- 背包
- 图鉴
- 错题本
- 每日任务
- 学习副本
- 聊天
- 设置

CSS 整理：

```text
public/styles/
  tokens.css
  base.css
  layout.css
  components.css
  mobile.css
  game.css
  admin.css
```

验收：

- 375px 手机宽度无主要横向溢出。
- 主要点击目标 >= 44px。
- 无明显 text-shadow。
- 大面积 box-shadow 减少到最低。
- 后台表格独立，不污染前台。
- 首页、伙伴、学习、探索主流程视觉统一。

---

## 建议执行顺序

1. Phase 0：Store 抽象与迁移边界。
2. Phase 1：核心动态数据入 MySQL。
3. Phase 2：题库入库 + 每科 1000 题生成/审核系统。
4. Phase 4：独立后台页面，因为题库审核和迁移状态需要后台支撑。
5. Phase 3：学习路径、宝可梦、物品、配置逐步入库。
6. Phase 5：UI 系统化整改贯穿每阶段。

如果要更激进，可以 Phase 2 和 Phase 4 并行，但不建议在 Store 抽象完成前继续扩展后台功能。

---

## 近期最小可交付切片

### Slice A：数据库运行时接入

- 新建 store 层。
- MySQL 支持 users/schools/chat/audit。
- `DATA_STORE=mysql` 可跑基本登录、注册、聊天、后台用户查询。

### Slice B：题库 DB MVP

- 建 question templates/materials/questions 表。
- 导入现有题库 JSON。
- 数学/逻辑先批量生成 1000 approved 题。
- 前台答题从 DB 抽题。

### Slice C：独立后台 MVP

- `/admin` 独立页面。
- Dashboard + 用户 + 题库总览。
- 显示每学科题量达标情况。

---

## 当前不建议做的事

1. 不建议继续在 `db.json` 上新增复杂好友/私信/战斗记录。
2. 不建议继续在 `app.js` 里堆后台管理代码。
3. 不建议把 5000+ 题继续塞 JSON 文件。
4. 不建议把图片/gif/音频二进制塞 MySQL。
5. 不建议一次性硬切所有数据源，应该 store 抽象 + 分域迁移。
