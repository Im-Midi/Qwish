# 校园宠物 - Windows 开发踩坑记录

> 持续更新，新坑往下追加。日期 + 现象 + 根因 + 教训 + 正确做法 五段式。

本文档面向接手本项目的工程师 / Agent，记录在 Windows + Sandbox bash + Node Express 混合环境下反复踩过的坑。所有"教训"都是真实出过事故、付出过返工代价的。读完再动代码，能省好几个小时。

---

## 1. Sandbox bash 写操作会污染 Windows 真实文件

### 事发时间
2026-05-23

### 现象
某 Agent 误把 sandbox mount 里看到的"截断版本"当成磁盘真相，用 `cat >>` 在 sandbox 文件末尾 append 一段补丁代码。同步回 Windows 真实文件时，补丁被叠加到已有合法函数后面，污染 `game-logic.mjs` 第 23 行附近，留下 `st req`（`const req` 被截断的残骸）。server 重启时 Node 直接抛 SyntaxError，启动失败。

### 根因
Sandbox 看到的 mount 视图与 Windows 真实文件并不一致（见第 2 坑）。在不一致的视图上做 append/overwrite 类操作，写回时是按 sandbox 那份脏视图覆盖磁盘，必然污染。

### 教训
**绝对不允许用 sandbox bash 写 mount 路径下的文件。** 以下命令全部禁止：
- `cat >> file`
- `echo > file` / `echo >> file`
- `sed -i ...`
- `mv` 覆盖现有文件
- `rm` 真实文件
- `>` 重定向到 mount 路径

### 正确做法
- 所有代码改动一律走 **Edit 工具**（针对 Windows 真实路径）
- 需要批量改动时，依然多次 Edit，不要绕 sandbox
- sandbox bash 只用于**只读**操作（grep / wc / node --check 等），且结果要交叉验证

---

## 2. Sandbox mount 严重滞后 Windows 真实文件

### 现象
Linux sandbox 下 `/sessions/<id>/mnt/pet-paradise/` 经常是**几小时前的旧版本**，行号能差几百行。`wc -l`、`tail`、`node --check` 经常报 "unexpected end of input" 或显示文件提前截断。

### 根因
Mount 同步有显著延迟（实测可达数十分钟到几小时），且对刚刚通过 Edit 工具改完的文件几乎一定不同步。

### 教训
**两个数据源的权威性必须分清楚：**
- Read 工具看到的 = Windows 真实磁盘（**信这个**）
- sandbox bash 看到的 = mount 缓存（**可能假**）

任何"sandbox 显示和我预期不一致"的情况，**默认是 mount 滞后**，不要据此推断真实磁盘有问题。

### 实例
- 2026-05-23：上一 Agent 用 sandbox Glob 显示 `creatures/` 目录 PNG 只到 `100.png`，于是判断 101-110 资产缺失。实际 Windows 真实路径下 `101.png` ~ `110.png` 都在
- 同日：`normalize.mjs` 在 Windows 真实路径下 190 行，sandbox 里只看到 117 行就截断，差出来的 73 行其实早写入了磁盘

### 正确做法
- 看代码行号、文件长度：用 Read（Windows 真实）
- sandbox 跑 lint/check 报错：先用 Read 复核同一文件再下结论
- 不在乎绝对行数时（比如 grep 某关键字是否存在）可以用 sandbox，但出现矛盾时一律以 Read 为准

---

## 3. Write 工具在 Windows 写已有文件末尾会污染 NUL 字节

### 现象
用 Write 工具覆盖已有文件后，文件末尾或中间出现 NUL（`\0`）字节。表现为：
- `node` 解析 .mjs 报奇怪的 SyntaxError
- `cmd` 跑 .bat 行为异常
- 浏览器加载 .html / .css / .json 解析失败
- 整个文件作废，肉眼看不出问题

### 根因
Write 工具在 Windows 上对**已存在**文件做整文件重写时，底层写流程会引入 NUL 污染（已多次复现）。新建文件不受影响。

### 教训
**永远用 Edit 改已有文件。Write 只用于创建新文件。** 适用所有文本类型：`.json` / `.mjs` / `.js` / `.bat` / `.css` / `.html` / `.md` / `.sql` 一律如此。

### 正确做法
- 改一行 → Edit
- 改几十行 → 多次 Edit（按段落分批）
- 大规模重写 → 先 Edit 删除旧片段 + Edit 插入新片段，不要图省事用 Write 覆盖
- 创建从未存在的新文件 → Write OK（本文件就是这么创建的）

---

## 4. "纯空白页 + catch 不跑" P0 诊断优先级

### 事发时间
2026-05-23（app.js line 3001 一个孤立的 `*/` 引发的事故）

### 现象
- 首页 `<main>` 区域纯空白
- 侧栏 DOM 在但点了没反应
- 强刷 / 无痕模式 / 清缓存都是空
- `init().catch(...)` 里的兜底也不跑（连 catch 都进不去）

### 历史教训
那一晚浪费了 4 个轮次才定位到 `app.js` 第 3001 行一个孤立的块注释结束符 `*/`：
1. 许斌给 `maybeInject` 加 try/catch — 无效
2. 韩明给 `Promise.all` 加 .catch — 无效
3. 强制注销 service worker / sw.js 自杀 — 无效
4. 通读整个 init 流程找逻辑分支 — 无效

最后才意识到：这组症状的特征是 **SyntaxError 让 module 在 parse 阶段就废了**。模块根本没机会执行，所有运行时层面的 try/catch、Promise.catch、init 防御都跑不到。

### 教训
"DOM 在但 JS 全死 + catch 不跑"= **第一时间怀疑 SyntaxError**，而不是逻辑 bug。

### 正确做法
当出现这组症状时，按以下顺序排查：
1. **F12 Console 第一时间看**有没有 SyntaxError / Unexpected token 红字
2. 浏览器地址栏直接访问报错的 .js 文件，看浏览器解析报告
3. 拿到行号后立刻 Read 上下文（前后 30 行）
4. 在动任何运行时补丁前，先 Grep 扫常见嫌疑：
   - `^\s*\*/\s*$` — 孤立的块注释结束符
   - 未闭合的模板字符串、未闭合的 `{` `(`
   - 中文全角符号混入代码

只要 parse 阶段失败，所有运行时方案都是浪费时间。

---

## 5. 后端代码改动必须重启 Node Express server

### 现象
改完 `server/index.mjs` 加了新的 PATCH / POST 路由，前端调用拿到的响应是 `<!DOCTYPE html ...` 开头的 HTML，前端按 JSON 解析失败抛错。

### 根因
Node Express **不会热重载**。新增的路由没有注册到运行中的进程里，请求落到 Express 默认 404 handler，返回的是 HTML 错误页（不是 JSON）。前端 `await res.json()` 一头撞死。

### 教训
**所有后端代码改动后必须重启 server**，没有例外。

### 正确做法
- 关掉运行 `start-server.bat` 的黑窗（Ctrl+C 或直接关窗）
- 重新双击 `start-server.bat` 启动
- 看到 "Server listening on ..." 后再让前端复测
- 怀疑后端没生效时，先确认窗口是不是早上启动的旧进程

---

## 6. 文案 / UI 隐式前置条件容易被产品忽视

### 事发时间
2026-05-23（新用户开不了新手球事件）

### 现象
新用户上来开不了新手球。最初怀疑 starter API 有 bug，查了半天后端代码全正常。

### 根因
绑定页**有 4 步隐式前置门槛**（手机 → 年级 → 身份 → 头像），4 步全部走完后"新手球"按钮才出现。新用户停留在第 2 步时压根看不见入口，从用户视角看就是"功能没有"。

### 教训
**onboarding 流程里任何"必须先 X 才能 Y"的隐式条件，都必须在文档显式标注 + UI 上有明显提示**（进度条 / "完成绑定后解锁" 提示 / 灰态按钮 + tooltip）。

不要把"前置条件已满足"当成默认假设。新用户和老用户的视图差异是隐性 bug 的高发地。

### 实例 2
`onboardingPrimary` 那个"立即开始：开新手球"按钮，原本的实现只是 `scrollIntoView` 到 `#openBall` 区域，并不真的触发开球。用户点了按钮 → 页面滚一下 → 用户以为已经开球了 → 没领到奖励 → 投诉。

### 教训（按钮契约）
**按钮文案承诺什么，handler 就该做什么。** 不要写"立即开始"却只做"滚动到某区域等用户再点一次"这种拐弯的隐式流程。承诺即兑现。

### 正确做法
- onboarding 流程文档画出依赖图，所有"前置条件"列出来
- UI 上对未达到前置条件的入口要明示（灰态 + 文案 "完成 X 后开启"）
- 按钮 handler 与文案做一致性 review，发现"承诺 vs 行为不一致"立即修

---

## 7. Review 文档列的 bug 可能已被前轮顺手修，动手前先 verify

### 事发时间
2026-05-24（v1.0.1 修 5 个跳过 P1 时）

### 现象
SECOND_REVIEW_2026-05-24.md 列出的 Bug 18（`/api/open-ball` mutateDb 内需二次校验 `openedStarterBall`）和 Bug 20（mountThreePetStage 入口需加 cleanup 守卫），工程师按文档描述去改，结果 grep 一看发现两条**早就修了**：
- Bug 18 → server/index.mjs line 2036 已有 `if (user.openedStarterBall) throw 409`
- Bug 20 → public/app.js line 829 已有 `if (threeStageCleanup) threeStageCleanup()`

是上一轮 ADR-v1.5-STATE 修 Bug 11 锁机制时顺手带的，但 review 文档没有同步更新。

### 根因
review 文档是某个时刻的状态快照，不是实时同步的事实。两份 review 之间间隔的修复轮次可能"顺手"修了相邻问题，但漏更新文档。

### 教训
**review 文档列的每条 bug，动手改前必须先 Read 实际行号 + grep 关键词 verify。**

不要把"文档说 X 没修"等同于"X 没修"。

### 正确做法
1. 拿到 review 文档的某条 bug 后，**第一步是 grep 该条修复的关键词或锁机制是否已经在代码里**
2. 用 Read 看文档指的行号附近 ±20 行，确认确实没修再动手
3. 已修但文档没更新的，在汇报时明确标"verify 通过，未改"，**不要为了"看上去做了事"而无意义重写一遍**
4. 文档/代码不一致时，**以代码为准**，事后同步更新 review 文档

---

## 8. public/ 下的子目录是 express.static 暴露面，禁放暂存/工作文件

### 事发时间
2026-05-24（v1.0.1 资产路径迁移）

### 现象
项目历史一度把"NG 投放原始素材的暂存区"放在 `public/assets/creatures/gif/` 和 `public/assets/creatures/mp3/`。`express.static('/public', ...)` 默认会把这两个目录里的所有文件作为静态资源对外提供，任何人都能通过 URL 直接下载，包括：
- 未上线的 WIP 素材（NG 还没决定要不要用）
- 多个 source format（ogg + wav，本来 wav 是 PM 内部转码副本）
- `.bak-before-ui-redesign` 类备份文件（PERFORMANCE_A11Y_REVIEW 已点出）

### 根因
`public/` 是 web 根，下面的所有子目录默认都暴露。把工作目录混在里面，等于把"内部素材库"挂到了公网。

### 教训
**public/ 下只放正式上线引用的文件，暂存/源文件/备份一律在 public/ 外。**

### 正确做法
- 暂存路径放 `D:\pet-paradise\pet-paradise\New_pet\{creatures,gif,sound,...}\`（项目根下，不在 public/）
- 备份文件（如 .bak-*）禁止留在 public 下
- 即使是临时调试，也别在 public/ 下创建 test/ debug/ workspace/ 类目录
- 在 express.static 配置加 `setHeaders` 黑名单 `.bak` `.tmp` 等扩展名做防御性兜底（v1.1 可加）

---

## 持续追加

新坑往这里加。模板：

```
## N. 标题

### 事发时间
YYYY-MM-DD

### 现象
（用户/开发者看到了什么）

### 根因
（为什么会这样）

### 教训
（一句话提炼，让未来的人不再踩）

### 正确做法
（具体可执行的操作）

### 实例（可选）
（具体的代码位置 / 命令 / 截图描述）
```

填坑原则：
- 不写鸡汤，不写"要细心"这种废话
- 现象要可复现、可识别（让别人下次一眼认出来）
- 教训要可操作（能转成 checklist 条目最佳）
- 涉及具体文件 / 行号 / 命令的，直接贴出来
