# 校园宠物 - Qwish

> **校园宠物 - Qwish** 是一款面向 K12 到大学全学段的游戏化教育平台。学生通过**答题升级、抽卡收集、野外捕捉、对战养成**的方式学习，438 只**完全原创**的精灵贯穿其中，覆盖 40 个学科、4 个学段（小学 / 初中 / 高中 / 大学），所有题目**按年级自动出题**。
>
> 当前版本：**v1.8 玩家功能批上线预备版**（package 版本 `1.6.0`；Windows 环境 / Node + Express + 单文件原生 JS 前端）。
> repo / npm 包前缀保留历史内部名 `pet-paradise` / `pp-`，对外正式品牌名为「校园宠物 - Qwish」。

---

## 一句话介绍

校园宠物 - Qwish 把枯燥的刷题变成养成游戏：注册后通过抽卡获得初始精灵，答对题目积累经验，宠物升级、野外捕捉新精灵、参与对战与知识天梯排位。题目按学生所在年级与学科动态生成，老师可在后台查看班级学情。

## 核心功能

- **账号 / 双模式**：注册 / 登录 / 退出；`school`（校园，带教师 dashboard）与 `casual`（休闲自由学习）两种模式。
- **438 只原创精灵**：自创世界观，六维属性 / 类型 / 稀有度 / 身高体重特性 / 详情页展示；包含基础形态、进化形态与 12 生肖合成限定精灵。
- **抽卡系统**：星辉商城支持单抽与十连抽，稀有度加权掉落，只抽未进化基础形态。
- **捕捉系统**：野外按副本(region)等级与稀有度门控随机遭遇，精灵球分普通 / 超级 / 高级等档次，捕捉几率随稀有度变化。
- **答题学习**：按**年级 / 学科 / 难度**生成题目，覆盖 **40 学科 4 学段**，单一真相在 `server/data/subject-taxonomy.mjs`。
- **对战系统**：回合制对战，含技能、伤害结算、对战历史。
- **知识天梯**：按年级 / 年龄出题的排位挑战，含本周 / 本月排行榜。
- **装备系统**：多档品质装备，强化宠物属性。
- **会员 VIP**：free / V1 / V2 / V3 四档，每日共享答题配额逐级提升（10 / 50 / 100 / 300）。
- **成就 / 错题本 / 每日任务 / 学习副本**：成就徽章、错题变式重练、每日目标奖励、按学科划分的学习副本。
- **admin 后台**：用户 / 校园 / 班级 CRUD / 题库 / 学习路径 / 会员监控 / 客户端错误 / 数据仪表盘等多模块。
- **代理 / 分佣 / 支付**：会员售卖与分销体系。

## 技术栈与数据层

- Node + Express 后端，单文件原生 JS 前端（`public/app.js` + `public/styles.css`）。
- 数据层**双轨**：JSON store（本地 `server/data/db.json`）与 MySQL store。生产环境通过 `DATA_STORE=mysql` 走 MySQL 持久化。
- 题库**双表**：常规题库表 + 知识天梯题库表（详见交接文档）。

## 快速开始（Windows）

```powershell
cd D:\pet-paradise\pet-paradise
npm install      # 首次
npm start
```

浏览器打开：

```text
http://localhost:5177
```

注册账号 → 抽卡获得初始精灵 → 开始答题学习。

> 启动方式以 `npm start` 为准（不要双击 bat 文件）。完整 env 与上线配置见 `docs/` 下的部署 / 发布相关文档。

## MySQL 本地验证

默认运行时为 JSON store；未显式设置 `DATA_STORE=mysql` 时，`npm start` / `npm test` 走本地 `server/data/db.json`。

以下脚本显式使用开发主库 `pet_paradise_dev`（避免 shell 中残留的 `MYSQL_DATABASE` 污染主库检查）：

```bash
npm run mysql:setup
npm run mysql:migrate:questions
npm run mysql:migrate:db
npm run mysql:check:questions
```

端到端 MySQL smoke 使用临时库，避免污染主库：

```bash
npm run mysql:smoke
# 或指定临时库 / 端口
npm run mysql:smoke -- --database pet_paradise_smoke_local --port 5197
```

`mysql:smoke` 会在临时库上执行 setup、生成小样本题库、以 `DATA_STORE=mysql` 启动服务并覆盖健康检查、注册、新手球、训练答题与世界聊天；结束后尽量 `DROP DATABASE` 清理。若当前 MySQL 用户无 DROP 权限，脚本会报告清理失败与库名，需手动清理。

## 文档导航

- **新接手人必读**：`docs/MACBOOK_MEMORY_HANDOFF.md`（持续交接记忆，覆盖资产、上线清单、iOS 方向、性能、回滚与近期决策）。
- **开发入门总览**：`docs/DEVELOPMENT_GUIDE.md`。
- 其余专项文档（架构 ADR / 发布清单 / 运维 runbook / 资产规范等）见 `docs/`。
