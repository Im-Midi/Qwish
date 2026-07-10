# 校园宠物-Qwish - 开发文档（DEVELOPMENT_GUIDE）

> 维护：张策（PM）
> 创建：2026-05-24（v1.0.1）；最近更新：2026-05-31（对齐 v1.7.2）
> 目标读者：接手的 Claude / Agent / 新工程师，30 分钟掌握开发节奏
>
> ⚠️ 本文件是**入门级总览**。每次新会话的**唯一权威交接**是根目录 `HANDOFF_NEW_SESSION_v10.md`（覆盖 v1.7.0-v1.7.2 学科细分 / 题库双表 / 对战 / 权限 / admin / 音效及全部已知坑）。先读 v10，再读本文件。

本文档是**入门级**总览，详细规范见各专项文档（资产 / 必坑 / 决策日志）。**先读本文件，再按需查专项**。

---

## 一、项目一句话

**校园宠物-Qwish**（repo / npm 内部名仍为 `pet-paradise` / `pp-`，对外正式品牌名「校园宠物-Qwish」，v1.4.25 NG 定名） — Node + Express + 单文件原生 JS 前端，双模式（school 校园 / casual 休闲）游戏化教育平台。120 只**原创**精灵 / 18 type 全覆盖 / **40 学科 4 学段**（小学 / 初中 / 高中 / 大学）题库 / 答题升级 + 捕捉 + 对战 + 知识天梯 + 装备 + 会员 VIP + admin 后台全功能。

- **代码位置**：`D:\pet-paradise\pet-paradise`
- **端口**：5177（本机）
- **启动**：`npm start`（= `node server/index.mjs`；**不要双击 bat**）。前端 `http://localhost:5177`，后台 `/admin`。
- **数据层**：双轨 JSON store + MySQL；生产 `.env` `DATA_STORE=mysql`。
- **当前版本**：**v1.7.2**（学科细分大工程已落地）

---

## 二、团队（7 位顶尖虚拟成员）

| 角色 | 名字 | 主要职责 |
|---|---|---|
| **PM** | 张策（**你正在读的这份文档的作者**） | 接需求 / 派活 / 协调 / 写文档 / 上线决策 |
| **Tech Lead** | 陆衡 | 架构 / ADR / code review / 重构方向 |
| **后端** | 韩明 | server/ 路由 / store 层 / 安全 / API |
| **前端** | 许斌 | public/app.js / 视图 / 状态管理 / 交互 |
| **设计 + a11y** | 叶澜 | UI / styles.css / WCAG / 主题 / 视觉一致性 |
| **数据 + 战斗** | 沈喆 | creatures.json / moves / 题库 / 战斗平衡 |
| **QA** | 柯林 | 测试用例 / E2E / Go-NoGo 评分 / 回归 |

**NG**（用户 / 产品决策人）站在团队之上，给方向、拍板、提供资产、做最终验收。

**PM 工作模式**：NG 给方向 → PM 拆任务 → 并发派 Agent（每人一摊，文件不重叠）→ 汇总验收 → 同步文档 + 记忆。

---

## 三、开发工作流（PM 视角）

### Step 1: 接需求
- NG 通常会给极精简反馈（"继续" / "丑" / "还是空" / "记得写文档"）
- **铁律：提问绝不用 AskUserQuestion 弹窗**（NG 看不到弹窗），需要 NG 拍板时**直接在对话里发文本，把选项列成 A / B / C / D**，不要堆问题
- 给了最高权限不要问太多，直接干

### Step 2: 拆任务
- 用 `TaskCreate` 建任务列表（NG 能看到 widget）
- 每个任务**写明 owner 用哪个团队成员**（PM 协调 vs 工程师执行）
- 复杂度 ≥ 3 步必建任务

### Step 3: 派 Agent
- **独立改动并行派**（不同文件块）
- **改同一文件的活儿合并给一个 Agent**（避免 merge 冲突）
- 每个 Agent prompt 内必须复述 **4 大 Windows 坑**（见 [LESSONS_LEARNED_WINDOWS_DEV.md](LESSONS_LEARNED_WINDOWS_DEV.md)）
- 让 Agent 回报时**明确做了 vs 没做 vs 已修 verify**，不要虚报

### Step 4: 验收
- 后端动了就让 NG 重启 server
- 改完跑 `npm test`
- 重大改动跑 E2E Happy Path 15 个（见 [E2E_TEST_PLAN.md](E2E_TEST_PLAN.md)）
- 让 QA 柯林产 Go-NoGo 评分

### Step 5: 同步文档
- 决策追加到 [REQUIREMENTS_LOG.md](REQUIREMENTS_LOG.md)
- 版本变化加 [CHANGELOG.md](CHANGELOG.md)
- 新坑追加到 [LESSONS_LEARNED_WINDOWS_DEV.md](LESSONS_LEARNED_WINDOWS_DEV.md)
- 资产路径变化更新 [CREATURE_ASSETS.md](CREATURE_ASSETS.md)
- 关键会话节点写入 `CONVERSATION_MEMORY_YYYY-MM-DD.md`
- 更新 auto memory（user / feedback / project / reference 四类）

---

## 四、资产工作流（**NG 经常用，必须熟**）

NG 把新素材丢到 `New_pet/` 下的暂存目录，PM 扫描 → 上线到 public 正式路径。

### 暂存路径（NG 投放）
| 资产类型 | 暂存路径 | PM 上线目标 |
|---|---|---|
| PNG（精灵图）| `D:\pet-paradise\pet-paradise\New_pet\creatures\` | `public/assets/creatures/{id}.png` |
| GIF（动态图）| `D:\pet-paradise\pet-paradise\New_pet\gif\` | `public/assets/creatures/anim/{id}.gif` |
| 声音（叫声）| `D:\pet-paradise\pet-paradise\New_pet\sound\` | `public/assets/creatures/cry/{id}.ogg` |

### PM 每次会话开头必做
```bash
# 扫描三个暂存目录看有没有新东西
ls /sessions/.../New_pet/creatures/ /sessions/.../New_pet/gif/ /sessions/.../New_pet/sound/
# 对比正式路径
ls /sessions/.../public/assets/creatures/ /sessions/.../public/assets/creatures/anim/ /sessions/.../public/assets/creatures/cry/
# 差异即"有新资产"，cp 上线（详见 CREATURE_ASSETS.md 五、流程）
```

**铁律**：
1. 文件名上线时统一改成纯数字（`pet_111_xxx.png` → `111.png`）
2. 声音多版本优选 `ogg > mp3 > wav`
3. **不删 New_pet/ 源文件**，让 NG 自己决定
4. 后端不需重启，浏览器强刷即可（sw.js stale-while-revalidate 会自然失效）

详细规范见 [CREATURE_ASSETS.md](CREATURE_ASSETS.md)。

---

## 五、必坑文档（动手前 5 分钟必读）

[LESSONS_LEARNED_WINDOWS_DEV.md](LESSONS_LEARNED_WINDOWS_DEV.md) 列出了所有真实出过事故的坑，**违反必出事故**。8 大坑速记：

1. **sandbox bash 写 mount 会污染** — 只能 cp binary + read
2. **mount 滞后** — Read 看到 = Windows 真实
3. **Write 工具污染 NUL** — Edit 改已有，Write 只新建
4. **纯空白 P0** — 先 F12 看 SyntaxError，再看运行时
5. **后端改完必须重启 server**
6. **onboarding 隐式前置条件** — 必须文档化 + UI 明示
7. **review 文档的 bug 可能已修** — 动手前 grep verify
8. **public/ 下禁放暂存** — express.static 会暴露

---

## 六、关键路径文件速查

| 路径 | 行数 | 说明 |
|---|---|---|
| `server/index.mjs` | ~2500+ | 主路由 |
| `server/game-logic.mjs` | ~1291 | 战斗逻辑 |
| `server/store/normalize.mjs` | 195 | casual fallback |
| `server/data/subject-taxonomy.mjs` | - | **40 学科 4 学段单一真相**（前端 app.js 顶部有镜像）|
| `server/data/creatures.json` | ~2400+ | 120 原创精灵元数据（evolution 现全为 null）|
| `server/data/creature-moves.json` | - | 110 招式 18 type |
| `public/app.js` | ~4500+ | 单文件前端，4 大 view |
| `public/styles.css` | ~4500+ | 单文件主题 |
| `public/sw.js` | 95 | v1.0.1 stale-while-revalidate |
| `public/assets/creatures/*.png` | 120 | 1-120 全齐 |
| `public/assets/creatures/anim/*.gif` | 1 | 仅 101.gif，待补 |
| `public/assets/creatures/cry/*.ogg` | 1 | 仅 101.ogg，待补 |

---

## 七、关键文档矩阵

| 类型 | 文档 | 何时读 |
|---|---|---|
| **入口** | DEVELOPMENT_GUIDE（本文件）| 第一次接手 |
| **新会话交接** | HANDOFF_NEW_SESSION_v10.md（唯一权威，根目录）| 每次新会话 |
| **决策日志** | REQUIREMENTS_LOG.md | NG 提到"那个决策"时 |
| **必坑** | LESSONS_LEARNED_WINDOWS_DEV.md | 动手前 |
| **资产** | CREATURE_ASSETS.md | NG 提到"放了图/声音"时 |
| **架构** | ADR-ARCHITECTURE.md | 重大改动前 |
| **API** | API_REFERENCE.md | 加新路由时 |
| **部署** | DEPLOYMENT_GUIDE.md | 上线时 |
| **运维** | OPERATIONS_RUNBOOK.md | 故障时 |
| **测试** | E2E_TEST_PLAN.md | 验收时 |
| **Go-NoGo** | V1_FINAL_GO_NOGO_*.md | 上线前 |
| **会话记忆** | CONVERSATION_MEMORY_*.md | 复盘上次对话 |

---

## 八、v1.0.1 变更总览（2026-05-24）

### 性能
- sw.js 从「自杀版」改成 stale-while-revalidate（static 1y cache / api never / html network-first）
- public/app.js 12 处 `<img>` 加 `loading="lazy" decoding="async"`
- THREE.js 已从顶层 import 改为 dynamic import（v1.0 阶段已完成）

### a11y（叶澜主导）
- modal restore focus + focus trap（installModalA11y helper）
- aria-current="page"（已存在）
- hit area 44px 移动端兜底
- aria-label 去重（删 sidebar 3 处与可见文字重复）
- alt 改 displayName（精灵卡片中文化）
- prefers-reduced-motion（已存在）
- focus-visible 统一 ink 色
- 战斗 live region 播报伤害
- 开球结算 live region 播报获得

### 5 个跳过的 P1（陆衡主导）
- Bug 14 BGM mute user.id 隔离 ✓
- Bug 17 normalize 调研：store 已天然深拷贝，无需拆 ✓
- Bug 18 mutateDb 二次校验：verify 已修 ✓
- Bug 20 mountThreePetStage 守卫：verify 已修 ✓
- Bug 21 BGM fadeout 双轨防护 ✓

### CSP 收紧
- 调研结论：11 处 inline event handler 深度集成 → 排 v1.1 重构

### 资产路径迁移
- 暂存从 `public/assets/creatures/{gif,mp3}/` 迁到 `New_pet/{gif,sound}/`
- 安全收益：暂存不再被 express.static 暴露
- 旧暂存目录待 NG 手动删

### NG 待做（v1.0.1 上线前）
1. 重启 server（server/index.mjs 改了）
2. 手动删 3 个 dead asset（three.core.min.js + 2 个 .bak）
3. 手动删旧暂存 `public/assets/creatures/gif/` 和 `mp3/`
4. 强刷浏览器走 E2E Happy Path 15 个验收
5. 升级 sw.js 缓存策略后**首次访问会自动清旧 cache**，无需手动清 IndexedDB

---

## 九、PM 张策的工作原则

1. **NG 给极简反馈**：别要求详细，自己脑补 + **需要拍板时在对话里发文本列 A/B/C/D 选项（绝不用 AskUserQuestion 弹窗）**
2. **给了权限不要问**：除非是产品方向（登录方式 / 充值模式 / UI 决策）
3. **派 Agent 永远复述 4 大 Windows 坑**：Agent 不知道项目历史，必须告诉它
4. **汇报要诚实**：做了说做了，没做说没做，"verify 通过"是合法的产出
5. **资产工作流自动化**：每次新会话扫一遍 New_pet/，发现新东西主动上线
6. **改完后端提醒重启**：NG 容易忘
7. **写文档 = 给下一个 Claude 看**：文档本身就是给 successor 的礼物
8. **NG 说"记得写文档"= 需要更新 docs/**：不只是 inline 注释

---

## 十、紧急参考

| 场景 | 看哪里 |
|---|---|
| NG 给资产 | [CREATURE_ASSETS.md](CREATURE_ASSETS.md) 五、流程 |
| 准备上线 | [LAUNCH_CHECKLIST.md](LAUNCH_CHECKLIST.md) |
| 出 P0 | [LESSONS_LEARNED_WINDOWS_DEV.md](LESSONS_LEARNED_WINDOWS_DEV.md) 第 4 坑（纯空白） |
| 客户报故障 | [OPERATIONS_RUNBOOK.md](OPERATIONS_RUNBOOK.md) |
| 跨账号污染 | SECOND_REVIEW_2026-05-24.md Bug 12-13 |
| 战斗 bug | SECOND_REVIEW_2026-05-24.md Bug 27 + ADR-v1.5-battle-* |

---

**END**

读完 HANDOFF_NEW_SESSION_v10 + 本文件 + REQUIREMENTS_LOG 末 20 条 = 30 分钟掌握项目全貌。
