# DEVELOPER_FAQ.md — 新开发者 1 小时上手手册

> 目标读者：刚接手 pet-paradise 的新开发者 / 新 Agent。
> 阅读时长：≈ 60 分钟通读，30 分钟动手跑通。
> 维护者：Tech Lead（陆衡）/ 最后更新 2026-05-24。

---

## 1. 项目快速入门

### 一句话介绍

**pet-paradise 是一个本地优先、Windows 友好的儿童学习宠物养成网页应用，技术栈纯粹到极致：Node 22 + Express + 原生 HTML / CSS / JS，零前端框架（无 React 无 Vue 无 build step）。** 双击 `start-server.bat` 即可在 NG 本机跑起来，db.json 文件即数据库，支持平滑切换 MySQL 后端。

### 设计哲学（必读三条）

1. **本地优先（local-first）** —— 数据先落地 NG 本机 db.json，再考虑同步。所有功能离线可用。
2. **Windows 友好** —— 路径走 `\`、不依赖 POSIX 工具、避免符号链接、所有脚本能在 PowerShell 跑。
3. **零构建** —— 浏览器直接吃 `public/app.js`，没有 webpack / vite / tsc 中间层。改完刷新即生效（后端除外，见 §2）。

### 关键文件地图

```
pet-paradise/
├── server/
│   ├── index.mjs              # Express 入口，路由挂载
│   ├── routes/                # 各模块路由（auth / battle / shop / admin...）
│   ├── store/
│   │   ├── index.mjs          # db 抽象层（json | mysql 切换入口）
│   │   ├── json-store.mjs     # 默认 JSON 实现
│   │   └── mysql-store.mjs    # MySQL 实现（ETL 见 docs/ETL_JSON_TO_MYSQL.md）
│   ├── data/
│   │   ├── questions/         # 题库（按学科 / 年级分文件）
│   │   ├── creatures/         # 精灵元数据（v2 IP 资产）
│   │   └── shop-items.json    # 商城物品
│   ├── lib/                   # 工具函数（auth / rng / battle 引擎）
│   └── middleware/            # 鉴权 / 审计 / 速率限制
├── public/
│   ├── index.html             # 单页 HTML 入口（所有界面在此）
│   ├── app.js                 # 单文件前端 JS（≈ 3000 行，孤立 */ 重灾区）
│   ├── styles.css             # 单文件 CSS
│   └── assets/                # 图片 / 音效
├── db.json                    # 默认数据库（启动时不存在则自动 seed）
├── start-server.bat           # NG 双击启动入口
├── test/                      # node:test 测试套件
├── docs/                      # 所有文档（本文件在此）
└── package.json               # Node 22 / 无前端依赖
```

### 文档入口（按推荐阅读顺序）

| 序号 | 文档 | 用途 |
|------|------|------|
| 1 | `docs/LESSONS_LEARNED_WINDOWS_DEV.md` | Windows 四大坑必读 |
| 2 | `docs/REQUIREMENTS_LOG.md` | 产品需求历史 |
| 3 | `docs/ADR-ARCHITECTURE.md` | 架构决策记录 |
| 4 | `docs/API_REFERENCE.md` | 后端 API 速查 |
| 5 | `docs/E2E_TEST_PLAN.md` | 端到端测试路径 |
| 6 | `docs/OPERATIONS_RUNBOOK.md` | 运维手册 |
| 7 | `docs/RELEASE_CHECKLIST_v1_FINAL.md` | 发版清单 |

---

## 2. 常见踩坑（精简版）

> 完整版见 `docs/LESSONS_LEARNED_WINDOWS_DEV.md`。这里只列每个新人都会踩的五大雷。

### 坑 1：Write 工具污染 NUL 字节

某些 Write 工具调用会在文件末尾写入 NUL（`\0`）或 UTF-16 BOM，导致 Node 加载时 SyntaxError。**症状**：服务起不来或前端纯空白。**自检**：用 `Get-Content -Encoding Byte file.js | Select-Object -First 4` 看前四字节，应该是 ASCII 而不是 `255 254` 或 `0 ...`。

### 坑 2：sandbox bash 写操作污染

sandbox Linux 容器写出来的文件在 Windows 挂载层有时拿到不完整内容，看起来正常但实际缺尾。**铁律：写文件必须走 Windows 工具（Write / Edit），不要用 sandbox bash 重定向写。**

### 坑 3：mount 滞后

NG 本机文件改动后，sandbox 那边 `ls` 看到的可能是旧版本，最长滞后 ~5 秒。**对策**：不要立刻在 sandbox 验证刚写完的文件，至少等一次「文件存在性 + 字节数」校验通过再继续。

### 坑 4：修后端必须重启

Express 不带 hot reload。**改了 `server/**` 的任何文件都必须重启 node 进程，否则你看到的还是旧逻辑。** 报告里必须明确写「已让 NG 重启 server」。

### 坑 5：孤立 `*/` SyntaxError（v1.5 line 3001 教训）

`public/app.js` 单文件 3000+ 行，编辑时如果只删了 `/*` 没删 `*/`，浏览器整个 app.js 直接挂掉，**症状是前端纯白屏、F12 Console 一行红字指向某一行**。**改完必须 `grep -n "\*/" public/app.js` 自检每个 `*/` 都有匹配的 `/*`。**

---

## 3. 调试技巧

### 技巧 1：F12 Console 第一红字

前端有问题 **永远先按 F12 看 Console**。SyntaxError / ReferenceError 会告诉你确切的行号。**不要先怀疑数据、不要先怀疑接口，先看红字。**（2026-05-23 line 3001 孤立 `*/` 教训：浪费 2 小时排查接口才发现是语法错误。）

### 技巧 2：浏览器地址栏直接打 /app.js

打开 `http://localhost:3000/app.js`，看返回内容：
- 返回 JS 源码 → 文件加载正常，问题在 JS 内部
- 返回 HTML（通常是 index.html 或 404 页）→ 静态路由挂了
- 返回 500 / 空 → server 没起来或文件损坏

### 技巧 3：用 E2E_TEST_PLAN.md 复现路径

`docs/E2E_TEST_PLAN.md` 列了 20+ 个用户路径（注册 / 登录 / 答题 / 战斗 / 抽奖 / 商城）。复现 bug 时先在这里找最接近的路径，按步骤跑，能省一半时间。

### 技巧 4：测试命令分级

```powershell
npm test                                  # 跑全部测试（CI 用）
node --test test/v1.5-battle.test.mjs     # 跑单文件（开发调试用）
node --test --test-name-pattern="login"   # 按名字过滤
```

### 技巧 5：db.json 直接看

JSON 模式下 db.json 就是数据库，**用 VSCode 打开直接看 / 改 / 备份。** 改之前 `cp db.json db.backup.json`，改后重启 server。

---

## 4. 数据库 schema 速查

> 完整定义见 `server/store/json-store.mjs`。下面是主要字段。

### user
```
id            string  uuid
username      string  唯一
passwordHash  string  bcrypt
role          enum    student | parent | teacher | admin
classId       string? 关联班级
coins         number  金币
createdAt     iso8601
lastLoginAt   iso8601
```

### creature（精灵实体 / 精灵图鉴）
```
id            string  uuid
ownerId       string  user.id
templateId    string  指向 data/creatures/*.json
nickname      string
level         number
exp           number
hp / atk / def / spd  number
equipment     object  { weapon, armor, accessory }
capturedAt    iso8601
```

### pokemon（v2 命名兼容字段，部分老接口用 pokemon，新接口用 creature）
> 注意：v1.5 起新代码统一用 `creature`，`pokemon` 仅为兼容遗留接口保留，迁移见 ADR-v2-migration。

### chat（聊天 / 班级讨论）
```
id            string  uuid
classId       string
userId        string
content       string  注意过滤敏感词
createdAt     iso8601
deleted       boolean 软删除
```

### audit（审计日志）
```
id            string  uuid
actorId       string  user.id
action        string  e.g. "user.login" / "shop.purchase"
target        string? 操作对象
payload       object  原始请求摘要
ip            string
createdAt     iso8601
```

---

## 5. 测试运行

### 在哪里跑

- **NG 本机 Windows** —— 唯一可信结果。所有发版判断以本机为准。
- **sandbox** —— 仅用于辅助开发，**结果不可作为发版依据**（mount 滞后 + bash 写污染会让测试假绿）。

### 命令清单

```powershell
# 全套测试
npm test

# 单文件
node --test test/v1.5-battle.test.mjs

# watch 模式（改一次跑一次）
node --test --watch test/

# 只看失败
npm test 2>&1 | findstr /R "fail FAIL"
```

### 加新测试

放到 `test/` 目录，文件名 `*.test.mjs`，用 `node:test` 原生 API：

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('battle damage formula', () => {
  assert.equal(calcDamage(10, 5), 7);
});
```

---

## 6. 贡献流程（新 Agent 接手）

### 阅读顺序（必须按这个顺序）

1. `docs/LESSONS_LEARNED_WINDOWS_DEV.md` —— 不读这个改代码必踩坑
2. `docs/REQUIREMENTS_LOG.md` —— 知道当前要实现什么 / 不能动什么
3. `docs/ADR-ARCHITECTURE.md` —— 知道架构边界
4. `docs/API_REFERENCE.md` —— 接口契约

### 改动前

- **Read 整段上下文**，确认行号和周边逻辑，不要只看 grep 结果就改。
- 改 `public/app.js` 这种长文件前，先记下你要动的函数边界 `{` `}` 行号。

### 改动中

- **改已有文件用 Edit，不要用 Write 整体覆盖。** Write 容易污染 NUL 字节，Edit 只动差异。
- 注释删除要成对：`/* ... */` 删就两端一起删。

### 改动后自检

- `grep -n "\*/" public/app.js` 看每个 `*/` 是否都有对应 `/*`。
- 后端改了：**报告里写明「已让 NG 重启 server」**。
- 加测试到 `test/`，至少覆盖你新加的核心分支。

### 提交节奏

- 一次只改一个关注点（一个 bug 或一个 feature）。
- 改完跑一次 `npm test` 确认无回归。
- 写 CHANGELOG 时标 `v1.5.x` 这种小版本号。

---

## 7. 常见命令 cheatsheet

```powershell
# 启动 server（推荐）
.\start-server.bat

# 启动 server（手动）
node server\index.mjs

# 首次启动 + 允许 seed admin（仅初次）
$env:PET_PARADISE_ALLOW_FIRST_ADMIN=1; node server\index.mjs

# 跑测试
npm test
node --test test\v1.5-battle.test.mjs

# 备份 db.json
Copy-Item db.json "db.backup.$(Get-Date -Format yyyyMMdd-HHmmss).json"

# 查端口占用（默认 3000）
netstat -ano | findstr :3000
taskkill /PID <pid> /F

# 看 server 日志（如果用 start-server.bat）
Get-Content logs\server.log -Tail 50 -Wait

# 切到 MySQL 模式（ETL 完成后）
$env:PET_PARADISE_STORE="mysql"; node server\index.mjs
```

---

## 8. 应急排查 5 类故障

### 故障 1：服务起不来（SyntaxError）

**症状**：`node server/index.mjs` 报 SyntaxError 立即退出。
**排查**：
1. 看错误指向的文件 + 行号
2. 打开该文件该行，**先看是不是孤立 `*/` 或 NUL 字节**（参见 §2 坑 1 / 坑 5）
3. `Get-Content -Encoding Byte file.mjs -TotalCount 8` 看前 8 字节
4. 若是污染：从 git 恢复 / 用 Edit 修复 / 重写该段
**预防**：改完任何 server 文件先 `node --check file.mjs` 校验。

### 故障 2：端口被占（EADDRINUSE）

**症状**：`Error: listen EADDRINUSE: address already in use :::3000`。
**排查**：
```powershell
netstat -ano | findstr :3000     # 拿到 PID
taskkill /PID <pid> /F           # 杀掉
```
**常见元凶**：上次 server 没正常退出 / 双击了两次 start-server.bat。
**预防**：start-server.bat 里加 pre-check，启动前先 kill 旧进程。

### 故障 3：用户登不进

**症状**：账密对但 401，或登录后立刻被踢。
**排查**：
1. F12 Network 看 `/api/auth/login` 返回 —— 401 是密码错，403 是账号锁，500 是后端炸
2. 看 server 终端日志有没有 audit 行
3. 打开 db.json 找该用户，看 `passwordHash` 是否存在 / `role` 是否对
4. 看 session/cookie：F12 Application → Cookies → `pp_session` 是否被 set
5. 若卡在 403：可能触发了速率限制（middleware/rate-limit）或账号被审计标记
**预防**：seed admin 用 `PET_PARADISE_ALLOW_FIRST_ADMIN=1` 一次性，不要重复执行。

### 故障 4：前端纯白屏（SyntaxError P0 教训）

**这是最高优先级，必须按这个顺序排查。**
**排查**：
1. **F12 Console 看第一行红字** —— SyntaxError 会精确指向 `app.js` 某行
2. 不是 SyntaxError 再看运行时错误（ReferenceError / TypeError）
3. 都没有？看 Network：`app.js` 是否 200 + 返回 JS 内容（地址栏直接打 `/app.js` 验证）
4. JS 正常加载但白屏 → 看 `index.html` 里 `<div id="app">` 是否被 JS 接管
**P0 教训（2026-05-23）**：line 3001 孤立 `*/` 导致整个 app.js 解析失败，浏览器渲染 HTML 但所有事件绑定全死。**先 F12 再说，不要先怀疑数据。**

### 故障 5：数据不一致

**症状**：金币变负数 / 精灵丢失 / 等级倒退 / 同一用户两次登录看到不同数据。
**排查**：
1. 看 `audit` 表（`db.json.audit`）找最近相关操作
2. 怀疑并发：JSON store 不是事务安全的，**禁止两个进程同时写 db.json**
3. 怀疑代码路径：grep 该字段的所有写入点，看是否有未走 store 抽象层的直接修改
4. 备份 db.json 后用 `node scripts/repair-db.mjs <userId>` 修复（如果有）
**预防**：所有写操作走 `server/store/index.mjs`，禁止业务代码 `fs.writeFileSync('db.json', ...)`。

---

## 附录 A：FAQ 速答

**Q: 为什么不用 React？**
A: 本地优先 + 零构建 + Windows 友好。儿童学习场景对加载速度和离线能力要求高，原生 JS 够用且最稳。

**Q: db.json 多大会炸？**
A: 经验值 50MB 以内顺滑，100MB 起明显卡。到这个量级走 ETL 切 MySQL，见 `docs/ETL_JSON_TO_MYSQL.md`。

**Q: 我可以用 TypeScript 吗？**
A: 不可以。零构建是硬约束。需要类型提示用 JSDoc `@param` `@returns`。

**Q: 改 CSS 要重启吗？**
A: 不用，刷新浏览器即可（Ctrl+Shift+R 强刷绕缓存）。

**Q: 测试在 sandbox 跑过了能算数吗？**
A: **不算。** 见 §5。必须 NG 本机 Windows 跑过才能进 release notes。

**Q: 找不到某个接口在哪定义？**
A: `grep -r "router.post.*'/your-path'" server/routes/`。

**Q: 我能直接改 db.json 吗？**
A: 开发时可以，**生产环境绝对不行**，必须走 admin API + audit。

---

## 附录 B：求助路径

- 文档没写清楚 → 先翻 `docs/` 同名 / 近义文件
- 文档冲突 → 以日期最新的 ADR 为准
- 代码冲突 → 以 `main` 分支为准，本地分支让位
- 撑不住 → 找 Tech Lead（陆衡），把以下信息一次给齐：
  1. 你做了什么（命令 / 改动）
  2. 期望结果
  3. 实际结果（截图 / 报错原文）
  4. 已经尝试过的排查步骤

---

**End of FAQ.** 通读完这份文档，你应该能：
- 在 NG 本机把 server 跑起来
- 知道改后端要重启 / 改前端先看 F12
- 知道遇到白屏先怀疑 SyntaxError
- 知道哪些操作会让 NG 暴怒（sandbox bash 写文件 / Write 整体覆盖 / 改完不重启）

欢迎加入 pet-paradise。
