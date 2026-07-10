# Pet Paradise 运维手册（Operations Runbook）

版本：v1.6 (2026-06-04)
维护人：陆衡（Tech Lead）
受众：值班同学 / NG / 临时接手的工程师

> 本文档解决"凌晨 3 点出问题怎么办"。每一节都给出**精确命令**和**预期输出**，无须翻代码。
> 配套：`docs/DEPLOYMENT_GUIDE.md`（部署）/ `docs/RELEASE_CHECKLIST_v1_FINAL.md`（上线）。

---

## 1. 启停

### 1.1 本地 Windows

| 动作 | 操作 |
|---|---|
| 启动 | 双击 `D:\pet-paradise\start-server.bat` |
| 停止 | 在弹出的黑窗口里按 `Ctrl+C`，或直接关闭窗口 |
| 重启 | 关窗口 → 重新双击 bat |
| 端口冲突时强杀 | `netstat -ano | findstr :5177` 找到 PID → `taskkill /F /PID <PID>` |

启动成功标志：黑窗口出现 `[server] listening on http://localhost:5177`。

### 1.2 Linux systemd

```bash
sudo systemctl start    pet-paradise    # 启动
sudo systemctl stop     pet-paradise    # 停止
sudo systemctl restart  pet-paradise    # 重启
sudo systemctl status   pet-paradise    # 状态
sudo systemctl reload   pet-paradise    # （不支持，等同 restart）
sudo journalctl -u pet-paradise -f      # 实时日志
```

预期 `status` 输出：`Active: active (running)`，绿色 dot。

### 1.3 Docker

```bash
docker compose up -d           # 启动
docker compose stop app        # 停止
docker compose restart app     # 重启
docker compose logs -f app     # 跟日志
docker compose ps              # 状态（看 healthy）
```

---

## 2. 日志

### 2.1 位置

| 部署形态 | 日志路径 |
|---|---|
| 应用内文件日志 | 生产默认启用，写入 `${PET_PARADISE_LOG_DIR:-<repo>/logs}/server-YYYY-MM-DD.log`；超过 `${PET_PARADISE_LOG_MAX_BYTES:-52428800}` 自动切到 `.1/.2`，单文件保持 `< 50MB` |
| Windows bat | 生产可设置 `PET_PARADISE_ENABLE_FILE_LOGS=1` 和 `PET_PARADISE_LOG_DIR=D:\pet-paradise\logs`；控制台仍保留输出 |
| systemd | 应用内文件日志 + `journalctl -u pet-paradise`；也可由 unit 额外重定向到 `/var/log/pet-paradise/server.log` |
| Docker | 应用内文件日志（需挂载 `PET_PARADISE_LOG_DIR` volume）+ `docker compose logs app` |

应用内文件日志环境变量：

- `PET_PARADISE_ENABLE_FILE_LOGS=1`：开发/测试环境显式启用文件日志；生产环境默认启用。
- `PET_PARADISE_DISABLE_FILE_LOGS=1`：关闭应用内文件日志，仅保留控制台/journal/Docker 日志。
- `PET_PARADISE_LOG_DIR=/var/log/pet-paradise`：指定日志目录。
- `PET_PARADISE_LOG_MAX_BYTES=52428800`：单文件上限，默认 50MB。
- `PET_PARADISE_LOG_TZ_OFFSET_HOURS=8`：日志文件日期按 UTC+8 归档。

### 2.2 常用 tail / grep

```bash
# Linux
tail -f /var/log/pet-paradise/server-$(date +%F).log
tail -n 200 /var/log/pet-paradise/server-$(date +%F).log

# 关键字搜索
grep -i "error\|exception\|unhandled\|EADDRINUSE" /var/log/pet-paradise/server-*.log
grep "SESSION_SECRET" /var/log/pet-paradise/server-*.log

# Windows PowerShell
Get-Content D:\pet-paradise\logs\server-*.log -Tail 200 -Wait
Select-String -Path D:\pet-paradise\logs\server-*.log -Pattern "error|exception"
```

### 2.3 错误关键字索引

| 关键字 | 含义 | 跳到 |
|---|---|---|
| `EADDRINUSE` | 端口被占 | §4.1 |
| `SyntaxError` / `Unexpected token` | server 代码语法错（多半 hotfix 没清理干净） | §4.2 |
| `Cannot find module` | 依赖缺失，要重跑 `npm install` | §4.2 |
| `SESSION_SECRET must be at least 32 characters` | 启动期环境变量缺 | §4.3 |
| `ENOENT: ... db.json` | 数据文件丢了 | §4.4 |
| `403 Forbidden` 大量集中出现 | CSRF / 会话失效 | §4.3 |
| `requireAuth: not bound` | v1.5 active-pet 校验拒绝（非问题，PM 决策） | — |

### 2.4 上线日反馈值班

首发用户反馈渠道以站内反馈为准，外部群号 / 邮箱 / 表单 URL 由 NG 确认后再补充，未确认前不要发布占位联系方式。

| 观察项 | 入口 / 命令 | 处理口径 |
|---|---|---|
| 用户反馈 | `/admin.html#user-feedbacks` | 上线首小时每 15 分钟检查一次，之后每小时检查一次 |
| 未读反馈 API | `curl -H "Authorization: Bearer <admin-token>" "https://pet.example.com/api/admin/user-feedbacks?status=unread"` | `summary.unread > 0` 时优先阅读并回复 |
| 用户端入口 | `会员中心 -> 意见反馈` | 每用户每日 2 条、单条 500 字，回复会显示在用户历史中 |
| 浏览器错误 | `/admin.html#client-errors` 或 `npm run client-errors:check -- --url https://pet.example.com --max 0` | 与用户反馈交叉确认，P0/P1 先止血 |
| iOS 原生诊断 | `/admin.html#client-errors`，筛 `source=ios-native-profile` 或 `userAgent=QwishNative/iOS SwiftUI` | 与 TestFlight / 用户反馈交叉确认；带 Bearer 时可关联用户 |
| 服务健康 | `npm run healthcheck -- --url https://pet.example.com/api/health` | 异常时按 §5.2 回滚 |

上线当天分类处理：

- **P0**：无法登录、大面积 500、支付/发货错误、数据损坏、学习/抽卡/商城主流程不可用。先暂停扩大灰度，必要时回滚。
- **P1**：图片裂图、局部页面卡住、反馈集中但可绕过。优先修复并在公告里同步处理进度。
- **P2**：文案、样式、单个用户配置问题。后台回复用户，进入次日修复清单。

---

## 3. 备份

### 3.1 关键数据

| 文件/目录 | 说明 | 是否必备 |
|---|---|---|
| `server/data/db.json` | 主库（用户/精灵/战斗历史） | **必备** |
| `server/data/db.json.bak.*` | 自动滚动备份 | 由 store 自己写 |
| `server/data/question-bank/` | 题库 | 必备（量大但很少变） |
| `server/data/learning-paths/` | 学习路径 | 必备 |
| MySQL 库 | DATA_STORE=mysql 时 | 见 §3.4 |

### 3.2 Linux 每日 cron 备份脚本

`/opt/pet-paradise/scripts/backup-daily.sh`：

```bash
#!/usr/bin/env bash
set -euo pipefail

cd /opt/pet-paradise

export PET_PARADISE_DAILY_BACKUP_ROOT=/var/backups/pet-paradise/daily
export PET_PARADISE_DAILY_BACKUP_RETENTION_DAYS=30
export PET_PARADISE_DAILY_BACKUP_KEEP_MIN=3

npm run backup:daily -- --json
```

crontab：

```cron
# 每天 03:15 备份
15 3 * * *  /opt/pet-paradise/scripts/backup-daily.sh >> /var/log/pet-paradise/backup.log 2>&1
```

首次安装后立即手跑一次：

```bash
cd /opt/pet-paradise
PET_PARADISE_DAILY_BACKUP_ROOT=/var/backups/pet-paradise/daily npm run backup:daily -- --json
cat /var/backups/pet-paradise/daily/latest-daily-backup.json
```

预期输出含 `"ok": true`，且 `latest-daily-backup.json` 指向最新 `daily-YYYYMMDD-HHMMSS/` 目录。

### 3.3 Windows 简易备份（PowerShell 计划任务）

`D:\pet-paradise\pet-paradise\scripts\backup-daily.ps1`：

```powershell
$ErrorActionPreference = "Stop"
Set-Location "D:\pet-paradise\pet-paradise"

$env:PET_PARADISE_DAILY_BACKUP_ROOT = "D:\pet-paradise-backups\daily"
$env:PET_PARADISE_DAILY_BACKUP_RETENTION_DAYS = "30"
$env:PET_PARADISE_DAILY_BACKUP_KEEP_MIN = "3"

New-Item -ItemType Directory -Force -Path "D:\pet-paradise\logs" | Out-Null
npm run backup:daily -- --json *>> "D:\pet-paradise\logs\backup.log"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
```

创建每日 03:15 计划任务：

```powershell
schtasks /Create /TN "pet-paradise-daily-backup" /SC DAILY /ST 03:15 /TR "powershell -NoProfile -ExecutionPolicy Bypass -File D:\pet-paradise\pet-paradise\scripts\backup-daily.ps1"
```

首次安装后手跑一次：

```powershell
cd D:\pet-paradise\pet-paradise
$env:PET_PARADISE_DAILY_BACKUP_ROOT = "D:\pet-paradise-backups\daily"
npm run backup:daily -- --json
Get-Content D:\pet-paradise-backups\daily\latest-daily-backup.json
```

### 3.4 MySQL 备份（可选）

```bash
mysqldump --single-transaction -u pet_paradise -p pet_paradise \
  | gzip > /var/backups/pet-paradise/mysql-$(date +%F).sql.gz
```

### 3.5 恢复演练

每月一次，挑一份备份恢复到测试目录，启服务，验证 admin 登录通 + 任意用户精灵列表正常。**没演练过的备份等于没备份。**

每日备份目录结构由 `npm run backup:daily` 生成，目录内包含 `db.json`、题库、学习路径、prompt、宠物配置、技能配置、星辉商城配置和 `backup-manifest.json`。恢复时先读 `latest-daily-backup.json`，确认 `db.sha256`，再停服覆盖数据文件。

上线前最后一份冷备必须额外跑自动演练：

```bash
npm run backup:verify -- \
  --latest /var/backups/pet-paradise/prelaunch/latest-prelaunch-backup.json \
  --json
```

该命令会只读校验 `latest-prelaunch-backup.json`、`backup-manifest.json`、`db.json` sha256、必备数据切片，并把冷备复制到临时目录做一次恢复演练；不会覆盖线上 `server/data/db.json`。预期输出含：

```json
{
  "ok": true,
  "restored": { "rehearsed": true },
  "restoreRemoved": true
}
```

### 3.6 命名与保留策略

| 类型 | 命名 | 保留 |
|---|---|---|
| JSON 每日备份 | `daily-YYYYMMDD-HHMMSS/` + `latest-daily-backup.json` 指针 | 30 天，且至少保留最近 3 份 |
| MySQL 每日备份 | `mysql-YYYY-MM-DD.sql.gz` | 30 天 |
| 上线前冷备 | `prelaunch-YYYYMMDD-HHMMSS-<git-short>/` + `latest-prelaunch-backup.json` 指针 | 至少保留最近 10 份或 30 天内全部 |

`latest-daily-backup.json` 永远指向最新一份每日备份；`latest-prelaunch-backup.json` 永远指向最新一份上线前冷备。回滚时不要凭肉眼挑目录，先读 latest 指针。

### 3.7 iOS 原生 SwiftPM smoke

iOS 正式版不是 WebView 换壳。每次准备 TestFlight / App Store evidence 前，先在 Mac 上跑一次原生 Swift Package smoke：

```bash
npm run ios:swiftpm-smoke -- \
  --report docs/prelaunch/ios-swiftpm-smoke-$(date +%F).json \
  --json
```

预期输出含 `"ok": true`、`"nativeDeliveryAudit": { "ok": true, ... }`、`"forbiddenWrapperMatches": []`、`"forbiddenDependencyMatches": []`，且四个 product 都通过：

- `QwishCoreSmoke`
- `QwishUISmoke`
- `QwishAppSmoke`
- `QwishAnimationSmoke`

这份 JSON 只证明 native package 层可编译运行，且 Swift Package/Xcode manifest、根 `package.json` 与 `package-lock.json` 仍通过原生交付/no-wrapper 依赖审计；不能替代 `ios:native-ui-evidence` 的 Xcode 模拟器/真机截图、`ios:storekit-evidence` 的 StoreKit 沙盒购买材料、或 `ios:animation-evidence` 的原生动画视觉 review 文件。

`npm run ios:evidence-pack -- --output-dir docs/prelaunch --json` 会默认读取最新 `docs/prelaunch/ios-swiftpm-smoke-*.json`，并把它列为 supporting native compile evidence。`ios:gate` 也会把最新 SwiftPM smoke 显示在 `ios-native-ui`、`ios-storekit`、`ios-native-animation` blocker 的 `swiftPmSmoke` 详情里，用于快速确认原生 package 是否仍能编译、四个 smoke product 是否通过、nativeDeliveryAudit 是否仍为 no-wrapper 且根 npm 依赖没有 Capacitor/Cordova/React Native/Expo/Ionic 壳依赖；该 supporting evidence 不会让缺少 Xcode/StoreKit/动画人工材料的 iOS gate 变绿。

---

## 4. 常见故障 + 处理

### 4.1 端口被占（5177 起不来）

**症状**：日志 `Error: listen EADDRINUSE: address already in use :::5177`。

```cmd
:: Windows
netstat -ano | findstr :5177
taskkill /F /PID <上一行最后一列的 PID>
```

```bash
# Linux
sudo ss -tlnp | grep :5177
sudo kill -TERM <PID>
# 顽固进程
sudo kill -9 <PID>
```

或临时改端口：`set PORT=5178` / `PORT=5178 systemctl edit pet-paradise`。

### 4.2 server 起不来

**先看日志最后 100 行**，区分三类：

- **`SyntaxError: Unexpected token '*/'`** 或类似：服务端代码被改坏了。
  - 找 `git status` 看脏文件；最常见是 hotfix patch 留了孤立 `*/` 或半截 if。
  - 紧急回滚：`git checkout server/`，再启。
  - 教训参考：`docs/LESSONS_LEARNED_WINDOWS_DEV.md`（2026-05-23 line 3001 那次）。
- **`Cannot find module 'xxx'`**：依赖缺。
  - `cd pet-paradise && npm install`，再启。
  - 如果是 v1.5 新引入的包，确认 `package.json` 有对应 entry。
- **进程立刻退出无报错**：很可能是 `SESSION_SECRET` 缺失被显式 exit。看 §4.3。

### 4.3 用户登录不了 / 大量 401

可能原因：

1. **SESSION_SECRET 变了**：旧 session 全部失效。**正常现象**，让用户重新登录即可。如果不希望发生，**不要在运行中改 SESSION_SECRET**。
2. **服务重启 + cookie secure 不匹配**：生产 `NODE_ENV=production` 会强制 cookie `secure: true`，必须 HTTPS。如果 nginx 没正确传 `X-Forwarded-Proto`，用户拿到的 cookie 无法回传。修 nginx 配置（见 DEPLOYMENT_GUIDE §2.5）。
3. **CSRF token 过期**：让用户强刷一次拿新 token。
4. **admin 自己登不进**：可能 admin 密码忘了。
   ```bash
   # 重置 admin 密码：删 admin 用户，重 seed
   # 1) 备份 db.json
   # 2) 编辑 db.json，把 users[] 里 admin 那条删掉
   # 3) PET_PARADISE_ADMIN_PASSWORD=新密码 npm run seed:admin
   ```
   或直接进 admin 面板（如能登录）→ 用户管理 → 重置密码。

### 4.4 db.json 损坏

**症状**：日志 `SyntaxError: Unexpected end of JSON input in db.json` 或启动后 `/api/me` 全部 500。

```bash
# 1. 立刻停服
sudo systemctl stop pet-paradise

# 2. 看 store 自动备份（json-store 会在每次写入前留备份）
ls -lt /opt/pet-paradise/server/data/db.json*

# 3. 拷最近一份 .bak 到 db.json
cp /opt/pet-paradise/server/data/db.json.bak.<timestamp> \
   /opt/pet-paradise/server/data/db.json

# 4. 验证 JSON 完整
python3 -c "import json; json.load(open('/opt/pet-paradise/server/data/db.json'))"

# 5. 起服
sudo systemctl start pet-paradise
```

如果 .bak 也坏了，用 §3 的每日备份。**用户在故障窗口内的进度会丢，提前沟通。**

### 4.5 PNG / GIF / OGG 资源 404

**症状**：浏览器 console `GET /img/creatures/123.png 404`，图鉴卡片裂图，叫声不响。

排查：

```bash
# 1. 文件确实存在？
ls public/img/creatures/123.png

# 2. 大小写匹配？（Linux 大小写敏感，Windows 不敏感，跨平台部署时常翻车）
ls public/img/creatures/ | grep -i 123

# 3. nginx 路径配置正确？
curl -I https://pet.example.com/img/creatures/123.png

# 4. 是否在 creatures.json 里引用了缺失资源？
grep -n '"id"\s*:\s*123' public/data/creatures.json
```

补救：缺资源时前端会自动 fallback 到占位图（沈喆 v1.5 已加）。但生产应补全。可查 `docs/CREATURE_ASSETS.md` 看完整资源列表。

### 4.6 浏览器 Service Worker 缓存导致老页面

**症状**：用户反馈"修了的 bug 我这里还在"。Hard reload 看 console 是否有 `[SW] activated old version`。

处置：

1. 先看 `public/sw.js` 的 `CACHE_VERSION` 是否在本次发版升了。**每次 server 改动必升版本号**。
2. 让用户在浏览器 DevTools → Application → Service Workers → Unregister，然后 Ctrl+Shift+R。
3. 用户技术能力不够，引导走"无痕窗口验证一次"。
4. 系统性问题：sw.js 顶端有 `KILL_SWITCH`，置 true 后 sw 会自杀（许斌 2026-05-23 加的）。紧急情况打开它发一版，老 sw 自动卸载，再发一版正常 sw。

### 4.7 进程内存涨太大 / 慢

```bash
# 看 RSS
curl http://127.0.0.1:5177/api/health   # 返回里有 memoryUsageMB

# Linux
ps -o pid,rss,cmd -p $(pgrep -f 'node server/index.mjs')

# 简单兜底：重启
sudo systemctl restart pet-paradise
```

JSON 存储模式下 db.json > 50MB 会感觉到慢，是迁 MySQL 的信号（见 `docs/ETL_JSON_TO_MYSQL.md`）。

### 4.8 Fast 3G 首屏复测

上线前或首屏资源改动后，在有 Chrome 的机器上跑：

```bash
npm run perf:first-screen -- --threshold-ms 2000 --report docs/performance/fast3g-first-screen-$(date +%F).json
```

预期输出包含 `[OK]`，并且 `firstScreenReady < 2000ms`、`failed=0`。若失败，优先看输出里的 `largestRequests`：

- `/app.js` / `/styles.css` 过大：确认 Express `compression` 或反向代理 gzip/br 是否启用。
- `/api/pokemon`、`creature-animations.json`、`items.json` 出现在未登录首屏：说明玩法数据又被放回启动链路，需要回退到登录后 `hydrateRuntimeData`。
- `qiwsh-icon.png` 出现在首屏：应改用 `qiwsh-icon-96.png` 或 SVG，512px 大图只给 PWA manifest / App icon 使用。

---

## 5. 升级流程（蓝绿 / in-place）

**核心原则：先备份，再动；动完先验，再放量。**

### 5.0 上线前回滚保障

上线前先生成“代码回滚 tag + 数据冷备”证据。推荐把备份目录放到仓库外部路径（外置盘、云盘同步目录、异机挂载目录），不要只放在项目目录里。

```bash
# 标准发布前：要求 git 工作区干净；缺 tag 时创建 v1.0-rollback；同时生成冷备
npm run release:prepare-rollback -- \
  --create-tag \
  --backup-root /var/backups/pet-paradise/prelaunch

# 生成后立即验证 latest 指针和临时恢复演练
npm run backup:verify -- \
  --latest /var/backups/pet-paradise/prelaunch/latest-prelaunch-backup.json

# 再确认 HEAD、v1.0-rollback、latest 冷备三者没有漂移
npm run release:baseline-check -- \
  --latest /var/backups/pet-paradise/prelaunch/latest-prelaunch-backup.json \
  --json
```

预期输出：

```text
[OK] rollback tag v1.0-rollback ready commit=<short>
[OK] cold backup ready: /var/backups/pet-paradise/prelaunch/prelaunch-YYYYMMDD-HHMMSS-<short>
[OK] db.json sha256=<64 hex>
[OK] backup verified: /var/backups/pet-paradise/prelaunch/prelaunch-YYYYMMDD-HHMMSS-<short>
[OK] release baseline: HEAD=<short>, tag=<short>, backup=<short>
```

如果当前发布树还没提交，脚本会拒绝打 tag，并输出 dirty/untracked 文件数量。不要强行绕过：先提交最终发布代码，或把完整发布包归档为独立 artifact 后再执行。

`release:baseline-check` 会拒绝以下状态：工作区 dirty、HEAD 与 `v1.0-rollback` 不一致、`latest-prelaunch-backup.json` 指向的 commit 与 HEAD 不一致、backup manifest / db sha256 与 latest 指针不一致。提交后如果又跑了 `release:prepare-rollback -- --retag`，务必重新跑一次 baseline check。

只做数据冷备、不碰 git tag：

```bash
npm run release:prepare-rollback -- \
  --skip-tag \
  --backup-root /Volumes/Backup/pet-paradise/prelaunch
```

每份冷备目录包含：

- `db.json`：上线前最后一份数据快照。
- `backup-manifest.json`：commit、tag、db sha256、包含的数据目录、恢复命令。
- `ROLLBACK_RESTORE.md`：人工回滚步骤。
- `latest-prelaunch-backup.json`：写在 backup root 下，指向最新一份冷备。

### 5.0.0a 生产环境脱敏留证

`docs/LAUNCH_CHECKLIST.md` #1-#4 要求生产 `SESSION_SECRET`、admin 密码、首次 admin 开关和所有 debug/bypass 开关都安全。不要把真实 secret 写进文档；在生产机环境变量加载完成后执行：

```bash
NODE_ENV=production \
npm run prelaunch:production-env-evidence -- \
  --operator "NG" \
  --report docs/prelaunch/production-env-evidence-$(date +%F).json \
  --json
```

本命令会：

- 检查 `NODE_ENV=production`。
- 检查 `SESSION_SECRET` 存在、不是占位值、长度至少 32。
- 检查 `PET_PARADISE_ADMIN_PASSWORD` 存在且满足 12+ 位、大小写字母、数字、符号。
- 检查 `PET_PARADISE_ALLOW_FIRST_ADMIN`、`PET_PARADISE_DISABLE_*`、`PAYMENT_STUB_AUTO_PAID`、`KNOWLEDGE_LADDER_FORCE_OPEN` 等危险开关未启用。
- DATA_STORE=mysql 时检查 MySQL 必备变量存在，且密码不是开发默认值。
- 写出脱敏 evidence JSON，只记录布尔状态和错误列表，不写真实 secret 或 admin 密码。

上线总门禁可以显式读取这份 evidence：

```bash
npm run launch:gate -- \
  --production-env-evidence docs/prelaunch/production-env-evidence-YYYY-MM-DD.json \
  --latest /var/backups/pet-paradise/prelaunch/latest-prelaunch-backup.json \
  --json
```

只有 evidence 里的 `checklist.satisfiedByThisEvidence=true` 才能勾 #1-#4。

当前 2026-06-04 预发布留证：

- 私有 profile：`/Users/ng/.pet-paradise-production.env`（仓库外，权限 600，真实 secret / admin 密码不提交）。
- Evidence：`docs/prelaunch/production-env-evidence-2026-06-04.json`。
- 结果：`NODE_ENV=production`，`DATA_STORE=json`，`SESSION_SECRET` 32+ 且非占位，`PET_PARADISE_ADMIN_PASSWORD` 强度通过，首次 admin/debug/bypass/测试支付/知识天梯强制开放开关均未启用。
- 复核：在该 profile 下执行 `npm run check:prod-env -- --json` 通过；`npm run launch:gate -- --latest /Users/ng/pet-paradise-prelaunch-backups/latest-prelaunch-backup.json --json` 中 `production-env` gate 通过。
- 若正式部署迁移到其他机器或改用 MySQL，必须在目标环境重新生成 `production-env-evidence-YYYY-MM-DD.json`；不要复用本机 profile 的密钥。

### 5.0.0 网络 / HTTPS 留证

`docs/LAUNCH_CHECKLIST.md` #5 要求生产入口具备明确的防火墙处理和 HTTPS 反向代理。不要只凭浏览器能打开就打勾；上线前生成一份 evidence JSON：

拿到正式域名前，可先生成 cutover pack。它会写出 DNS / 防火墙 / 反代核对清单、Caddy 模板、Nginx 模板、最终 network evidence 命令，以及同一最终 HTTPS 后端对应的 iOS App Store reviewer backend evidence 命令；它不替代 `launch:gate` 或 `ios:gate` 证据。

```bash
npm run prelaunch:network-cutover-pack -- \
  --operator "NG" \
  --domain qwish.example.com \
  --firewall-evidence "5177 only listens on localhost; 443 open via Caddy/Nginx rule <id>" \
  --test-account "reviewer account stored in App Store Connect notes" \
  --iap-notes "StoreKit sandbox products configured and visible to reviewer" \
  --output-dir docs/prelaunch \
  --json
```

产物：

- `docs/prelaunch/network-cutover-pack-YYYY-MM-DD.json`
- `docs/prelaunch/network-cutover-pack-YYYY-MM-DD.md`
- `docs/prelaunch/network-cutover-caddy-YYYY-MM-DD.Caddyfile`
- `docs/prelaunch/network-cutover-nginx-YYYY-MM-DD.conf`

`network-cutover-pack` 会把域名标为 `public-domain`、`temporary-tunnel`、`example-domain` 或 `private-or-local`。只有 `public-domain` 会显示 `ready-for-final-domain-evidence`；localhost、内网 IP、link-local、`.local/.lan/.test/.example` 或无点内网主机名都会保持 `template-needs-real-domain`。App Store Connect Review Notes、隐私政策 URL、用户协议 URL 和 `ios:app-store-evidence --backend-url` 必须使用同一个最终公开 HTTPS 后端；临时隧道只能彩排，不能作为 reviewer backend 证据。最终 #5 evidence 还必须包含 DNS 解析成功与 TLS 证书可信、匹配域名、未过期的探测结果。

正式域名、TLS 和反代生效后，再生成最终 evidence；此命令会把 DNS 与 TLS 证书探测写入 `probes.dns` / `probes.tls`：

```bash
npm run prelaunch:network-evidence -- \
  --url https://qwish.example.com \
  --firewall-mode reverse-proxy \
  --firewall-evidence "5177 only listens on localhost; 443 open via Caddy/Nginx rule <id>" \
  --report docs/prelaunch/network-evidence-$(date +%F).json \
  --json
```

同一正式域名通过 `/api/health` 后，再生成 iOS App Store reviewer backend evidence。此命令会同时校验 `ios-native/Xcode/QwishApp/Assets.xcassets` 已接入原生 Xcode target，且 `nativeAssetCatalog=true`：包括 AppIcon/AccentColor build setting、Info.plist `LaunchBackground`、18 个 AppIcon PNG 的真实签名与尺寸。由于当前 Xcode target 支持 iPhone+iPad，它还会要求 5 张 1290x2796 iPhone PNG 和 5 张 2064x2752 iPad PNG（见 Apple App Store Connect screenshot specifications: https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications），并在 `ios-app-store-submission-readiness.json` 中分别绑定 `screenshotReviews` 与 `ipadScreenshotReviews`；review pack 的 SHA 绑定 helper 会在写入 readiness 前拒绝跨 iPhone/iPad 槽位复用的重复截图内容。它仍需要真实 reviewer account、StoreKit sandbox notes、隐私标签和 App Store 截图材料；不会替代原生 UI、StoreKit sandbox/TestFlight 或原生动画视觉 evidence：

```bash
npm run ios:app-store-evidence -- \
  --operator "NG" \
  --backend-url https://qwish.example.com \
  --test-account "reviewer account stored in App Store Connect notes" \
  --iap-notes "StoreKit sandbox products configured and visible to reviewer" \
  --submission-readiness docs/prelaunch/ios-app-store-review-$(date +%F)/ios-app-store-submission-readiness.json \
  --screenshot-dir docs/prelaunch/ios-app-store-screenshots-$(date +%F) \
  --operator-checklist docs/prelaunch/ios-app-store-operator-checklist-$(date +%F).md \
  --report docs/prelaunch/ios-app-store-evidence-$(date +%F).json \
  --json
```

本命令会：

- 确认公开入口是 `https://`。
- 拒绝把 `*.loca.lt`、localtunnel、ngrok、trycloudflare 等临时 tunnel 当成最终上线域名；这些 URL 只能用于 rehearsal。
- 拒绝把 localhost、`127.0.0.0/8`、`10.0.0.0/8`、`172.16.0.0/12`、`192.168.0.0/16`、link-local、`.local`、`.lan`、`.test`、`.example` 或无点内网主机名当成最终上线入口；这些只能用于本地/内网 rehearsal。
- 探测 `<url>/api/health`，要求 HTTP 200 且 JSON `status=="ok"`。
- 对最终公开域名探测 DNS，要求至少解析到地址。
- 对最终公开域名建立 TLS 握手，要求系统信任证书、证书匹配域名且未过期。
- 要求记录 `--firewall-mode` 和 `--firewall-evidence`，用于说明 5177 是仅本机反代、直接公网开放，还是内部访问。
- 写出 evidence JSON，字段 `checklist.satisfiedByThisEvidence`、`probes.dns.ok` 和 `probes.tls.ok` 必须都为 `true` 才能勾 #5。

如果健康接口可用但 URL 仍是 `http://`，命令会写 evidence 但保持 no-go。这种结果不能用于上线，只能用于定位“服务活着但 HTTPS/反代未完成”。

当前 2026-06-04 预发布 HTTPS rehearsal 记录：

- Evidence：`docs/prelaunch/network-evidence-2026-06-04.json`。
- 临时 URL：`https://metal-ways-hunt.loca.lt/`。
- 后端：隔离数据目录的 production-profile 服务，监听 `127.0.0.1:5188`；不使用真实用户数据。
- 结果：这是一份临时 localtunnel 反代预演记录，不是最终正式域名；当前文件已按最新 CLI schema 刷新为 NO-GO，明确健康检查、DNS 和 TLS 探测都不能满足正式 #5。
- 限制：`launch:gate` 会把这份 evidence 标记为 rehearsal-only / no-go；localhost、内网 IP、`.local/.lan/.test/.example` 或无点内网主机名也会被拒绝。正式域名、服务器、防火墙或反代配置就绪后，必须在目标环境重跑 `prelaunch:network-evidence`，并让新 evidence 的 `/api/health` 200/status ok、`checklist.satisfiedByThisEvidence=true`、`probes.dns.ok=true`、`probes.tls.ok=true` 后才能勾 #5。

### 5.0.1 外置双备留证

`docs/LAUNCH_CHECKLIST.md` #6 要求至少两份外置备份（U 盘 / 云盘 / 异机任选两类或两处）。不要手拖目录后凭感觉打勾；用 CLI 复制、校验并写 evidence。

当前 2026-06-13 预发布 evidence 已完成：`docs/prelaunch/external-backup-evidence-2026-06-13.json`。当前 rollback 冷备 `prelaunch-20260613-171511-2d31b1e` 已镜像到 SynologyDrive 和 iCloud CloudDocs 两个目的地，并且两个目的地都完成了 restore rehearsal 与 `db.json` sha256 校验。上线总门禁会把该 evidence 作为外置目标清单，并现场读取每个目的地自己的 `latest-prelaunch-backup.json`，确认外置 latest 指向当前 rollback 的 commit、源备份目录名和 `db.json` sha256；如果提交后重新生成 rollback，必须再次运行镜像命令刷新外置 latest。

```bash
npm run backup:mirror-external -- \
  --latest /var/backups/pet-paradise/prelaunch/latest-prelaunch-backup.json \
  --dest /Volumes/QwishBackup/prelaunch \
  --dest /mnt/offsite/qwish/prelaunch \
  --evidence docs/prelaunch/external-backup-evidence-$(date +%F).json \
  --json
```

本命令会：

- 读取 `latest-prelaunch-backup.json` 指向的冷备目录。
- 把完整冷备目录复制到每个 `--dest`。
- 修正每个目的地内的 `backup-manifest.json` 和 `latest-prelaunch-backup.json`，让目的地可独立恢复。
- 对每个目的地执行临时 restore rehearsal，校验 `db.json` sha256 和必备数据切片。
- 写出 evidence JSON，字段 `checklist.satisfiedByThisEvidence` 必须为 `true` 才能勾 #6。

如果只是预演路径，不写文件：

```bash
npm run backup:mirror-external -- \
  --latest /var/backups/pet-paradise/prelaunch/latest-prelaunch-backup.json \
  --dest /Volumes/QwishBackup/prelaunch \
  --dest /mnt/offsite/qwish/prelaunch \
  --dry-run \
  --json
```

### 5.0.1b 每日备份计划任务留证

`docs/LAUNCH_CHECKLIST.md` #7 要求生产环境已安装 daily cron / Task Scheduler，并且至少成功执行过一次。不要只写“已设置”；用 evidence 命令记录计划任务信息，并立即跑一次真实 `backup:daily`：

当前 2026-06-04 预发布 evidence 已完成：`docs/prelaunch/daily-backup-schedule-evidence-2026-06-04.json`。本机已安装 macOS LaunchAgent `com.qwish.pet-paradise.daily-backup`，每天 03:15 执行 `scripts/backup-daily.mjs`，备份根目录为 `/Users/ng/pet-paradise-daily-backups`。仓库内可审计模板为 `ops/launchd/com.qwish.pet-paradise.daily-backup.plist`。

```bash
npm run prelaunch:daily-schedule-evidence -- \
  --backup-root /var/backups/pet-paradise/daily \
  --schedule-kind cron \
  --schedule-evidence "15 3 * * * cd /opt/pet-paradise && npm run backup:daily -- --backup-root /var/backups/pet-paradise/daily --json" \
  --report docs/prelaunch/daily-backup-schedule-evidence-$(date +%F).json \
  --json
```

Windows Task Scheduler 示例：

```bash
npm run prelaunch:daily-schedule-evidence -- \
  --backup-root D:\pet-paradise-backups\daily \
  --schedule-kind windows-task-scheduler \
  --schedule-evidence "TaskName=QwishDailyBackup; Trigger=Daily 03:15; Action=npm run backup:daily -- --backup-root D:\pet-paradise-backups\daily --json" \
  --report docs/prelaunch/daily-backup-schedule-evidence-YYYY-MM-DD.json \
  --json
```

本命令会：

- 记录 scheduler 类型和具体证据。
- 立即执行一次真实 daily backup。
- 写出 `latest-daily-backup.json` 和 `daily-backup-schedule-evidence-*.json`。
- evidence 里的 `scheduleInstalled=true`、`firstRun.ok=true`、`checklist.satisfiedByThisEvidence=true` 必须同时成立，才能勾 #7。

### 5.0.1c 测试状态留证

`docs/LAUNCH_CHECKLIST.md` #11 要求 `npm test` 全绿。每次上线前全量测试完成后，把刚完成的测试总数写成结构化 evidence；不要只改 checklist 里的自然语言数字：

```bash
npm test

npm run prelaunch:test-status-evidence -- \
  --operator "NG" \
  --tests 375 \
  --pass 375 \
  --fail 0 \
  --skip 0 \
  --report docs/prelaunch/test-status-evidence-$(date +%F).json \
  --json
```

`launch:gate` 会优先读取最新 `docs/prelaunch/test-status-evidence-*.json`，要求 `command="npm test"`、`tests===pass`、`fail=0`、`skip=0`、`cancelled=0`、`todo=0`、`checklist.satisfiedByThisEvidence=true`，并且 evidence 里的 `testInventory.hash` 必须匹配当前 `test/*.test.mjs` 测试文件清单，`sourceInventory.hash` 必须匹配当前被测源码/资源清单。新增或修改测试、业务代码、脚本、配置或资源后必须重新跑全量 `npm test` 并刷新 evidence。若 evidence 缺失，门禁会退回读取 checklist 文本，但正式上线前应补齐结构化 evidence，避免测试数量漂移。

当前 2026-06-05 测试状态 evidence：`docs/prelaunch/test-status-evidence-2026-06-05.json`，记录 392 tests / 392 pass / 0 fail / 0 skip。

### 5.0.1d 手工 Happy Path 留证

`docs/LAUNCH_CHECKLIST.md` #12 要求人工跑完 `docs/E2E_TEST_PLAN.md` 的 15 条 Happy Path。自动 browser smoke 只能证明核心页面和 API 没有明显崩，不替代动画、奖励数值和交互手感确认。

可先生成一份执行包，把夹具/API/浏览器 readiness、operator checklist、正式 artifact 目录和最终 evidence 命令放到同一个 Markdown 里。该执行包只用于排班和执行，不会解除 #12 blocker：

```bash
npm run prelaunch:manual-e2e-run-pack -- \
  --operator "NG" \
  --url https://qwish.example.com \
  --browser "Chrome / MacBook Air" \
  --output-dir docs/prelaunch \
  --json
```

预期输出 `status=ready-for-human-run` 时，说明三类非门禁预检都已经准备好，可以安排人工跑 15 条 Happy Path；仍必须保存正式 artifacts、填写 `manual-e2e-launch-readiness.json` 并执行 `prelaunch:manual-e2e-evidence`。

人工执行前先跑一次夹具 dry-run，确认 `qa_bound_001`、`qa_endgame_001`、`qa_teacher_001`、重名用户 `小明`、背包、仓库、错题本、古代遗迹前置和 HP-01 新手机号空置状态都能准备好。该报告只是测试数据准备证据，不会让 #12 自动通过：

```bash
npm run prelaunch:manual-e2e-fixtures -- \
  --db-file server/data/db.json \
  --report docs/prelaunch/manual-e2e-fixtures-$(date +%F).json \
  --json
```

确认备份完成且目标是 staging/prelaunch JSON DB 后，再显式加 `--apply` 写入。不要把该命令用于生产用户库；MySQL/生产库应由 DBA 按同一账号清单创建临时 QA 数据，并在发布后回收。

```bash
npm run prelaunch:manual-e2e-fixtures -- \
  --db-file server/data/db.json \
  --apply \
  --report docs/prelaunch/manual-e2e-fixtures-$(date +%F).json \
  --json
```

夹具脚本会保持 `13800000001` 不存在，供 HP-01 注册；会准备 `qa_bound_001` 的 5 只普通原创精灵、捕获球、错题本和恢复状态；会准备 `qa_endgame_001` 的 Lv50+ active 精灵与古代遗迹状态；会确保 `小明` 已占用用于 409 重名验证；不会把 12 生肖 `fusionOnly` 宠物塞进野外捕捉相关前置。报告里的 `hpReadinessSummary` 会逐条核验 15 条 Happy Path 关键前置与 2 条跨场景约束；当前 `docs/prelaunch/manual-e2e-fixtures-2026-06-05.json` 为 17/17 通过。

人工执行前也可以跑 API 预检。它会创建临时 JSON DB、应用同一套手工 E2E 夹具、启动临时本地 server，并用真实 HTTP 请求覆盖注册、登录、仓库切换、重名 409、图鉴 438、签到重复保护、连胜奖励、野外非生肖遭遇、无当前遭遇不可捕、抽卡信息和登出/再登录恢复。该报告仍然是非门禁材料，不替代人工截图、视频、动画/奖励/手感复核或最终签字：

```bash
npm run prelaunch:manual-e2e-api-readiness -- \
  --report docs/prelaunch/manual-e2e-api-readiness-$(date +%F).json \
  --json
```

预期输出 `ok=true`，`checkSummary.failed=0`，并且 `replacesManualEvidence=false`、`replacesManualSignoff=false`。如果该命令失败，先修 API/状态问题，再安排人工跑 15 条 Happy Path；不要在 API 预检失败时硬凑人工 evidence。

人工执行前可以先跑非门禁预检，生成 15 张 readiness 截图来排查环境、路由和核心页面渲染问题。该目录刻意使用 `manual-e2e-readiness-artifacts-*`，不会被正式 `launch:gate` 当成 #12 artifact：

```bash
npm run prelaunch:manual-e2e-readiness -- \
  --url https://qwish.example.com \
  --screenshot-dir docs/prelaunch/manual-e2e-readiness-artifacts-$(date +%F) \
  --report docs/prelaunch/manual-e2e-readiness-$(date +%F).json \
  --json
```

readiness 报告只说明可以进入人工 Happy Path 复核，不会替代 `--animation-reviewed`、`--rewards-reviewed`、`--feel-reviewed` 三项人工确认。`launch:gate` 会把最新 `manual-e2e-readiness-*.json` 显示在 `manual-e2e-happy-path` blocker 的 `readinessPreflight` 详情里，也会把最新 `shop-gacha-layout-diagnostics-*.json` 显示为 `shopGachaLayoutDiagnostics`，用于确认商城/抽卡 MacBook Air 与移动参考视口、图片链接和 Console/Network 是否已排雷；最新 `manual-e2e-diagnostics-*.json` 会显示在 `manual-e2e-happy-path.details.manualE2eDiagnostics`，用于定位最终域名、正式 artifacts 和 launch readiness 缺口；但只要真实 `manual-e2e-evidence-*.json`、15 份正式 artifacts 和 `manual-e2e-launch-readiness.json` 缺失，#12 仍是 NO-GO。

当前 2026-06-05 预检材料：`docs/prelaunch/manual-e2e-readiness-2026-06-05.json`，15/15 readiness 截图已生成，console/runtime/failedRequests 均为 0，可作为人工执行前的排雷基线；API 预检材料使用 `docs/prelaunch/manual-e2e-api-readiness-YYYY-MM-DD.json` 命名，`launch:unblock-queue` 会把最新文件列为 supporting evidence，但仍不会解除正式人工 Happy Path blocker。

最终 `manual-e2e-evidence-YYYY-MM-DD.json` 必须绑定最终公网生产域名。localtunnel、ngrok、Cloudflare Tunnel、localhost、局域网或其他临时排练 URL 只能用于预检和截图排雷；即使 15 条 Happy Path、artifact 和 readiness 都填写完整，也不能解除 #12。

若 blocker 不清楚卡在正式 artifact、最终 URL 还是 launch readiness，可先跑诊断。它复用最终 `prelaunch:manual-e2e-evidence` 的 artifact/readiness 校验，输出缺失 case、无效/重复 artifact、正式域名分类和 readiness 错误；诊断不替代人工 Happy Path：

```bash
npm run prelaunch:manual-e2e-diagnostics -- \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD \
  --manual-e2e-evidence docs/prelaunch/manual-e2e-evidence-YYYY-MM-DD.json \
  --url https://qwish.example.com \
  --browser "Chrome / MacBook Air" \
  --report docs/prelaunch/manual-e2e-diagnostics-YYYY-MM-DD.json \
  --json
```

人工执行前先生成可填写清单，把截图、视频和备注统一归档：

```bash
npm run prelaunch:manual-e2e-evidence -- \
  --operator-checklist docs/prelaunch/manual-e2e-operator-checklist-$(date +%F).md \
  --json
```

可以同时生成 fail-closed 的 `manual-e2e-launch-readiness.json` 模板，放进正式 artifact 目录。模板默认 `ok=false`、checks 全为 `false`、defects 全为 `null`，并带 15 条默认未通过的 `caseReviews` 和默认未确认的 `manualRun` metadata；它只用于人工跑完 15 条后填写，不会替代正式截图/视频 artifacts，也不会让 #12 通过：

```bash
npm run prelaunch:manual-e2e-readiness-template -- \
  --operator "NG" \
  --url https://qwish.example.com \
  --browser "Chrome / MacBook Air" \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-$(date +%F) \
  --json
```

清单会读取 `docs/E2E_ARTIFACT_MANIFEST.json` 作为截图/视频 source of truth。建议配套目录：`docs/prelaunch/manual-e2e-artifacts-$(date +%F)/`。每条 Happy Path 至少记录 pass/fail、截图或短视频、奖励/次数观察、动画/手感备注；截图或视频文件按 manifest 里的 `artifactBasename` + `.png` / `.jpg` / `.jpeg` / `.mp4` / `.mov` 命名，例如 `E2E-PP-HP-01.png`。PNG/JPEG 截图必须可读且至少 320x240，1x1 占位图、空文件、文本假图、跨 case 复用的重复 artifact 文件会被拒绝。正式 artifact 目录还必须包含 `manual-e2e-launch-readiness.json`，确认 12 生肖野外不可捕、野外捕捉规则已合并、0 GIF runtime、WebP Sheet + CSS Steps、商城/抽卡 MacBook Air 可完整展示、图片链接完整、动画视觉无黑线/残影、奖励/配额数值正确；其中 `manualRun` 必须绑定同一人工验收 run id、测试 URL、浏览器/设备、app commit、QA 账号池、开始/结束时间，并确认 15 条 Happy Path 与 artifacts 来自同一轮验收；`caseReviews.E2E-PP-HP-xx` 必须逐条记录 `passed=true`、`artifactReviewed=true`、对应 artifact 的 sha256 和具体人工观察备注。它只是执行材料，不会让 #12 自动通过。

正式 artifact 目录也可以先生成 capture pack。它会读取 `docs/E2E_ARTIFACT_MANIFEST.json`，创建 `docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD/`，写出 `manual-e2e-artifact-guide.md`、默认 `ok=false` 的 `manual-e2e-launch-readiness.json` 模板和 `docs/prelaunch/manual-e2e-artifact-capture-YYYY-MM-DD.sh`。capture helper 会打开目标 URL，并用 macOS `screencapture -i` 逐条保存 `E2E-PP-HP-01.png` 到 `E2E-PP-HP-15.png`；capture pack、guide 和 helper 会打印 `shasum -a 256` 命令，用于把 15 份正式 artifact 绑定到 `manual-e2e-launch-readiness.json` 的 `caseReviews.E2E-PP-HP-xx.artifactSha256`，同时保留 fail-closed `manualRun` metadata 供测试人员填写。它不会生成假截图、不会把 readiness 标记通过，也不替代人工 pass/fail、动画/奖励/手感复核或最终 evidence：

```bash
npm run prelaunch:manual-e2e-artifact-pack -- \
  --operator "NG" \
  --url https://qwish.example.com \
  --browser "Chrome / MacBook Air" \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-$(date +%F) \
  --output-dir docs/prelaunch \
  --json
```

如果要减少人工截图负担，可以先跑浏览器 CDP 候选 artifact 命令。它会在真实 Chrome/Edge 会话中生成同名 `E2E-PP-HP-01.png` 到 `E2E-PP-HP-15.png`，并给候选图加一个临时浏览器 case marker，避免多个相同 view 被校验器判定为复用截图；报告会标记 `replacesManualEvidence=false`、`replacesManualSignoff=false`、`requiresHumanReadiness=true`。操作者仍必须复核每条 Happy Path 并填写 `manual-e2e-launch-readiness.json`：

```bash
npm run prelaunch:manual-e2e-candidate-artifacts -- \
  --url https://qwish.example.com \
  --timeout-ms 60000 \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-$(date +%F) \
  --report docs/prelaunch/manual-e2e-candidate-artifacts-$(date +%F).json \
  --json
```

候选图生成后可以单独跑离线质量校验。它会读取 `docs/E2E_ARTIFACT_MANIFEST.json`，逐条检查 `E2E-PP-HP-01.png` 到 `E2E-PP-HP-15.png` 的 PNG 签名、尺寸下限和 sha256 唯一性；它仍然是预检材料，`satisfiedByThisEvidence=false`，不会替代人工 Happy Path、正式 artifact、`manual-e2e-launch-readiness.json` 或最终 evidence：

```bash
npm run prelaunch:manual-e2e-candidate-validate -- \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-$(date +%F) \
  --report docs/prelaunch/manual-e2e-candidate-artifacts-validation-$(date +%F).json \
  --json
```

人工复核候选图时可以生成一个静态 review board，把 15 条 Happy Path、正式/候选 artifact 缩略图、带 15 条 `caseReviews` 的 fail-closed readiness 草稿、`shasum -a 256` 哈希绑定命令和最终 evidence 命令集中在同一个 HTML 页面。该页面只是审阅辅助，不会替代正式截图、readiness JSON 或人工签字：

```bash
npm run prelaunch:manual-e2e-review-board -- \
  --operator "NG" \
  --url https://qwish.example.com \
  --browser "Chrome / MacBook Air" \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-$(date +%F) \
  --candidate-dir docs/prelaunch/manual-e2e-candidate-artifacts-$(date +%F) \
  --output-dir docs/prelaunch \
  --json
```

人工执行时运行生成的 helper：

```bash
bash docs/prelaunch/manual-e2e-artifact-capture-$(date +%F).sh
```

人工跑完后再生成 evidence：

```bash
npm run prelaunch:manual-e2e-evidence -- \
  --operator "NG" \
  --url https://qwish.example.com \
  --browser "Chrome 126 / MacBook Air" \
  --operator-checklist docs/prelaunch/manual-e2e-operator-checklist-$(date +%F).md \
  --all-pass \
  --animation-reviewed \
  --rewards-reviewed \
  --feel-reviewed \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-$(date +%F) \
  --require-artifacts \
  --notes "artifacts: docs/prelaunch/manual-e2e-artifacts-$(date +%F)/; launch readiness: manual-e2e-launch-readiness.json" \
  --report docs/prelaunch/manual-e2e-evidence-$(date +%F).json \
  --json
```

本命令会：

- 从 `docs/E2E_TEST_PLAN.md` 读取全部 `E2E-PP-HP-01` 到 `E2E-PP-HP-15`。
- 校验 `docs/E2E_ARTIFACT_MANIFEST.json` 与 E2E 计划一致，确保 artifact 数量、标题、basename 和允许后缀没有漂移。
- 可先写出一份 operator checklist，方便测试现场逐项留截图、视频和备注。
- 要求 15 条 Happy Path 全部记录为 pass。
- 要求显式确认动画/视觉特效、奖励数值/道具、玩法手感/交互三类人工检查。
- 要求 `--url` 与 `manual-e2e-launch-readiness.json` 里的 `manualRun.testedUrl` 都是最终公网生产域名；临时隧道、本地和内网地址会让 #12 保持 NO-GO。
- `--require-artifacts` 会要求 15 个 manifest 声明的截图或视频文件实际存在。
- `--require-artifacts` 还会要求 artifact 目录中的 `manual-e2e-launch-readiness.json` 通过，任何生肖野外可捕、GIF runtime、商城/抽卡过大、图片缺失、抽卡 UI 不清晰、动画黑线/残影、奖励/配额不一致都会让 #12 保持 NO-GO。
- `manual-e2e-launch-readiness.json` 的 `manualRun` 必须证明 15 条 Happy Path、正式 artifact、QA 账号池和 readiness 签核来自同一轮人工验收；缺 run id、测试 URL/浏览器不匹配、app commit 占位、账号池占位、时间戳无效或同运行确认不是 true 都会让 #12 保持 NO-GO。
- `manual-e2e-launch-readiness.json` 的 15 条 `caseReviews` 必须逐条绑定到对应 artifact sha256；正式 artifact pack 和 review board 会提供 `shasum -a 256` 命令辅助复制哈希。缺 case、未勾选 artifactReviewed、备注过短或 sha256 不匹配都会让 #12 保持 NO-GO。
- 写出 evidence JSON，字段 `checklist.satisfiedByThisEvidence=true` 才能勾 #12。

### 5.0.1d F12 Console 留证

`docs/LAUNCH_CHECKLIST.md` #13 要求首页 / 战斗 / 仓库 / 图鉴 / 训练五个核心页 F12 Console 无红字。可用自动 Chrome CDP smoke 生成结构化 Console health evidence；正式发布前也可以再由人工打开 F12 复核并覆盖同一 evidence：

```bash
npm run prelaunch:console-evidence -- \
  --operator "NG" \
  --url https://qwish.example.com \
  --browser "Chrome 126 / MacBook Air" \
  --home "F12 Console clean for 5s" \
  --battle "F12 Console clean during wild battle" \
  --warehouse "F12 Console clean opening pet warehouse" \
  --pokedex "F12 Console clean opening pokedex" \
  --training "F12 Console clean opening training" \
  --report docs/prelaunch/console-evidence-$(date +%F).json \
  --json
```

本命令会：

- 要求记录测试人、测试 URL 和浏览器 / 设备。
- 要求首页、战斗、仓库、图鉴、训练五个核心页都有 F12 Console 抽查记录。
- 五页默认视为 pass；如某页发现红字，使用 `--battle-status fail` 这类参数记录，门禁会保持 no-go。
- 写出 evidence JSON，字段 `checklist.satisfiedByThisEvidence=true` 才能勾 #13。

当前 2026-06-04 预发布 evidence 已完成：`docs/prelaunch/console-evidence-2026-06-04.json`。本轮证据来源为 `docs/prelaunch/browser-smoke-2026-06-04.json`，记录 Chrome CDP 自动化打开 home / battle / warehouse / pokedex / training，且 `consoleErrors=0`、`runtimeExceptions=0`、`failedRequests=0`。它证明 Console health，不替代 #12 人工 Happy Path 的动画、奖励和手感验收。

### 5.0.1e 浏览器矩阵留证

`docs/LAUNCH_CHECKLIST.md` #14 要求 Chrome / Firefox / Edge 三端测试。先生成 operator checklist：

```bash
npm run prelaunch:browser-matrix-evidence -- \
  --operator-checklist docs/prelaunch/browser-matrix-operator-checklist-$(date +%F).md \
  --json
```

然后按 checklist 完成三端实际打开、流程走查和截图。测完后生成 evidence：

```bash
npm run prelaunch:browser-matrix-evidence -- \
  --operator "NG" \
  --url https://qwish.example.com \
  --chrome "Chrome 126 / MacBook Air / pass: home, wild, gacha, shop; screenshot docs/prelaunch/browser-matrix-screenshots-YYYY-MM-DD/chrome-home.png" \
  --firefox "Firefox 127 / MacBook Air / pass: home, wild, gacha, shop; screenshot docs/prelaunch/browser-matrix-screenshots-YYYY-MM-DD/firefox-home.png" \
  --edge "Edge 126 / MacBook Air / pass: home, wild, gacha, shop; screenshot docs/prelaunch/browser-matrix-screenshots-YYYY-MM-DD/edge-home.png" \
  --screenshot-dir docs/prelaunch/browser-matrix-screenshots-YYYY-MM-DD \
  --require-screenshots \
  --probe-installed \
  --require-installed \
  --operator-checklist docs/prelaunch/browser-matrix-operator-checklist-$(date +%F).md \
  --report docs/prelaunch/browser-matrix-evidence-$(date +%F).json \
  --json
```

如果 Edge 已安装但打不开、命令行 / CDP / GUI 启动探针卡住，先生成 Edge blocker 诊断：

```bash
npm run prelaunch:edge-diagnostics -- \
  --screenshot-dir docs/prelaunch/browser-matrix-screenshots-$(date +%F) \
  --url https://qwish.example.com \
  --probe-launch \
  --timeout-ms 6000 \
  --report docs/prelaunch/edge-diagnostics-$(date +%F).json \
  --json
```

该诊断记录 Edge app 路径、版本、executable、xattr quarantine、codesign、目标 URL 可达性、`edge-home.png` 缺口和下一步建议；带 `--probe-launch` 时还会尝试 Edge headless screenshot 与 CDP `/json/version` 探针。它不会让 #14 自动通过。修复 Edge 并保存真实 `edge-home.png` 后，仍必须重新跑 `prelaunch:browser-matrix-evidence -- --require-screenshots`。

本命令会：

- 要求记录测试人和测试 URL。
- 要求 Chrome / Firefox / Edge 三端都有版本、设备或测试说明。
- `--probe-installed` 会记录本机应用路径和版本；`--require-installed` 会防止只靠文字说明把未安装的浏览器标成通过。
- `--require-screenshots` 会要求 `chrome-home.png`、`firefox-home.png`、`edge-home.png` 三张截图实际存在。
- 三端默认视为 pass；如某端失败，使用 `--firefox-status fail` 这类参数记录，门禁会保持 no-go。
- operator checklist 只是操作清单，不会让 #14 自动通过；必须 Chrome / Firefox / Edge 三端真实 evidence 都 pass，截图存在，字段 `checklist.satisfiedByThisEvidence=true` 才能勾 #14。

### 5.0.1f 商城/抽卡视口诊断

如果 MacBook Air 或移动参考视口反馈“商城 / 抽卡展示不全”或“图片没展示出来”，先跑专门的布局诊断。它会在真实浏览器里进入抽卡和装备商城，检查 1440x800 MacBook Air 与 390x844 移动参考视口的横向溢出、首屏关键操作按钮和首屏图片尺寸，并保存截图：

```bash
npm run prelaunch:shop-gacha-layout -- \
  --screenshot-dir docs/prelaunch/shop-gacha-layout-screenshots-$(date +%F) \
  --report docs/prelaunch/shop-gacha-layout-diagnostics-$(date +%F).json \
  --json
```

当前 Chrome headless evidence 已生成；脚本使用 `--headless=new` 打开真实浏览器 CDP 会话，避免 Chrome 148 旧 headless 在 macOS 上启动远程调试端口失败：

- `docs/prelaunch/shop-gacha-layout-diagnostics-2026-06-06.json`
- `docs/prelaunch/shop-gacha-layout-screenshots-2026-06-06/gacha-macbook-air.png`
- `docs/prelaunch/shop-gacha-layout-screenshots-2026-06-06/equipment-macbook-air.png`
- `docs/prelaunch/shop-gacha-layout-screenshots-2026-06-06/gacha-mobile-ios.png`
- `docs/prelaunch/shop-gacha-layout-screenshots-2026-06-06/equipment-mobile-ios.png`

2026-06-06 结果为 `ok=true`：4/4 场景无横向溢出，关键抽卡/购买按钮在视口内，`brokenImages=0`，`consoleErrors=0`，`runtimeExceptions=0`，`networkFailures=0`。

注意：移动参考截图只用于 Web 响应式体验检查，不是 iOS App Store 原生 evidence。iOS 正式版仍按 §5.0.3 使用 SwiftUI / StoreKit 2 / 原生 sprite sheet 材料。

### 5.0.1g 发布证据包

上线前可以先生成一份“当前缺什么”的证据包。它会运行 `launch:gate`，写出 JSON 报告和 Markdown 缺口清单；每个 blocker 都会带下一步命令。

```bash
npm run prelaunch:evidence-pack -- \
  --latest /Users/ng/pet-paradise-prelaunch-backups/latest-prelaunch-backup.json \
  --output-dir docs/prelaunch \
  --json
```

产物：

- `docs/prelaunch/launch-gate-YYYY-MM-DD.json`：机器可读 GO / NO-GO 报告。
- `docs/prelaunch/launch-evidence-pack-YYYY-MM-DD.md`：人工可读缺口清单和下一步命令。

如果输出 `status: "no-go"`，这是正常保护。按 Markdown 里列出的命令补齐 evidence 后，再跑 §5.0.2 的上线总门禁。

### 5.0.1h Web + iOS 合并解阻队列

如果同时推进 Web 首发和 iOS 原生上架，先生成一份合并解阻队列。它会同时运行 `launch:gate` 和 `ios:gate`，把当前 Web / iOS blockers 按优先级合并到一份 JSON + Markdown。它只整理缺口，不会替代人工 Happy Path、Edge 截图、Xcode/模拟器、StoreKit 沙盒或原生动画视觉证据。

```bash
npm run launch:unblock-queue -- \
  --latest /Users/ng/pet-paradise-prelaunch-backups/latest-prelaunch-backup.json \
  --output-dir docs/prelaunch \
  --json
```

产物：

- `docs/prelaunch/launch-unblock-queue-YYYY-MM-DD.json`：机器可读 Web + iOS blocker 队列。
- `docs/prelaunch/launch-unblock-queue-YYYY-MM-DD.md`：人工可读执行清单，包含每个 blocker 的下一步命令、缺失截图/文件和最终复核命令。

### 5.0.2 上线总门禁（GO / NO-GO）

发布前把所有自动化证据汇总成一份 no-go / go 报告：

```bash
npm run launch:gate -- \
  --latest /var/backups/pet-paradise/prelaunch/latest-prelaunch-backup.json \
  --production-env-evidence docs/prelaunch/production-env-evidence-YYYY-MM-DD.json \
  --external-evidence docs/prelaunch/external-backup-evidence-YYYY-MM-DD.json \
  --browser-smoke-report docs/prelaunch/browser-smoke-2026-06-04.json \
  --daily-schedule-evidence docs/prelaunch/daily-backup-schedule-evidence-YYYY-MM-DD.json \
  --manual-e2e-evidence docs/prelaunch/manual-e2e-evidence-YYYY-MM-DD.json \
  --console-evidence docs/prelaunch/console-evidence-YYYY-MM-DD.json \
  --browser-matrix-evidence docs/prelaunch/browser-matrix-evidence-YYYY-MM-DD.json \
  --network-evidence docs/prelaunch/network-evidence-YYYY-MM-DD.json \
  --report docs/prelaunch/launch-gate-YYYY-MM-DD.json \
  --json
```

`launch:gate` 会聚合：

- 生产 env guard（#1-#4）。
- 生产 env 脱敏 evidence（#1-#4，可显式覆盖当前 shell fallback）。
- 防火墙 + HTTPS 证据（#5）。
- 外置双备 evidence（#6）。
- daily cron / Task Scheduler evidence（#7）。
- latest prelaunch 冷备恢复演练（#8/#27/#28）。
- checklist 测试状态（#11）。
- 自动浏览器 smoke（#12/#13 的辅助证据）。
- 手工 Happy Path、F12、浏览器矩阵 evidence（#12/#13/#14）；手工 Happy Path blocker 还会展示 readiness preflight 和 shop/gacha layout diagnostics 作为非门禁辅助材料。

只要任一 blocker 缺证据，输出就是 `status: "no-go"`，并以非 0 退出。no-go 是正常保护，不要用它当“脚本失败”绕过。

### 5.0.3 iOS 原生上架门禁（App Store GO / NO-GO）

iOS 正式版不走 WebView / Capacitor 换壳。上架前先看 `docs/IOS_LAUNCH_CHECKLIST.md`，然后汇总四类 evidence。`ios:gate` 默认读取 `docs/prelaunch/ios-*-evidence-*.json` 的最新文件；正式归档或复核指定材料时，再显式传四个 evidence 路径。

上线前可先生成 iOS 原生缺口包。它会运行 `ios:gate`，写出 JSON 报告和 Markdown；Markdown 会列出四类缺失 evidence 的 JSON 模板，明确临时 WebView / Capacitor 预览不能满足正式上架：

```bash
npm run ios:evidence-pack -- \
  --output-dir docs/prelaunch \
  --json
```

产物：

- `docs/prelaunch/ios-launch-gate-YYYY-MM-DD.json`：机器可读 iOS GO / NO-GO 报告。
- `docs/prelaunch/ios-evidence-pack-YYYY-MM-DD.md`：人工可读 iOS 原生缺口清单和 evidence 模板。

也可先生成 iOS 原生执行包，把 Native UI、StoreKit 2、Native Animation 三套 operator checklist、材料路径和最终 `ios:gate` 命令放到一个入口。它只指导执行，不会替代真实 Xcode/设备截图、StoreKit sandbox 或原生动画视觉 evidence：

```bash
npm run ios:native-run-pack -- \
  --operator "NG" \
  --device "iPhone 15 Pro Simulator / iOS 18" \
  --backend-url https://qwish.example.com \
  --output-dir docs/prelaunch \
  --json
```

如果需要先给测试人员一张总览面板，可以生成 iOS native review board。它把 Native UI、StoreKit 2、Native Animation 三条证据链的已有 evidence、缺失文件、准备命令和最终 `ios:gate` 命令集中到一个 HTML；它不替代完整 Xcode、真机/模拟器截图、StoreKit sandbox/TestFlight 交易、原生动画视觉 review 或 passing readiness：

```bash
npm run ios:native-review-board -- \
  --operator "NG" \
  --device "iPhone 15 Pro Simulator / iOS 18" \
  --backend-url https://qwish.example.com \
  --native-ui-dir docs/prelaunch/ios-native-ui-screenshots-$(date +%F) \
  --storekit-dir docs/prelaunch/ios-storekit-review-$(date +%F) \
  --animation-dir docs/prelaunch/ios-animation-review-$(date +%F) \
  --output-dir docs/prelaunch \
  --json
```

如果 Native UI 主要卡在“如何稳定采集原生截图”，可在完整 Xcode 的 Mac 上先生成 capture pack。它会探测 `xcode-select` / `xcodebuild` / `xcrun simctl`，写出 `docs/prelaunch/ios-native-ui-capture-YYYY-MM-DD.sh`，并在截图目录放入默认 `ok=false`、带 12 条 `screenReviews`、3 条 `ipadScreenReviews` 和 `nativeRun` 同运行 metadata 的 `ios-native-ui-launch-readiness.json` 模板；该 shell 会 build 原生 SwiftUI App、boot simulator、install/launch `com.qwish.petparadise`，然后逐屏提示测试人员截图到 `ios-native-ui-login.png`、`ios-native-ui-home.png`、`ios-native-ui-warehouse.png`、`ios-native-ui-wild.png`、`ios-native-ui-gacha.png`、`ios-native-ui-gacha-single.png`、`ios-native-ui-gacha-ten.png`、`ios-native-ui-shop.png`、`ios-native-ui-shop-membership.png`、`ios-native-ui-shop-coins.png`、`ios-native-ui-shop-starshop.png`、`ios-native-ui-profile.png`，并在 iPad regular size class 额外采集 `ios-native-ui-ipad-home.png`、`ios-native-ui-ipad-gacha.png`、`ios-native-ui-ipad-shop.png`；需要快速生成第一版截图时，生成 pack 时可加 `--auto-capture --capture-delay <秒>`，或运行 shell 前设置 `QWISH_IOS_AUTO_CAPTURE=1 QWISH_IOS_CAPTURE_DELAY=<秒>`，脚本会自动启动每个 `QWISH_CAPTURE_TARGET` 后延时截图。当前 universal target 的 `QwishRootView` 在 iPhone compact size class 使用 TabView，在 iPad regular size class 使用 `NavigationSplitView` 侧栏，测试人员采集 iPad 审核截图时应确认不是放大版 iPhone 导航。采集完成后 helper/Markdown 会打印 SHA 绑定命令，用于把 15 张真实 PNG 分别绑定到 `screenReviews.<screen>.screenshotSha256` 和 `ipadScreenReviews.<screen>.screenshotSha256`，并初始化/保留 `nativeRun`；该 helper 会先拒绝空文件、文本占位、无效 PNG 签名、低于 320x568 的 compact 截图、低于 768x1024 的 iPad regular 截图和跨屏复用的重复截图内容，但不会把同运行确认项标绿。最终 `ios:native-ui-evidence` 也会再次拒绝 15 张有效截图之间复用相同 PNG 内容；capture pack 和自动截图都是采集助手，不替代逐屏人工审核或 `ios:native-ui-evidence`，当前机器没有完整 Xcode 时会保持 `status=blocked-before-native-ui-capture`：

```bash
npm run ios:native-ui-capture-pack -- \
  --operator "NG" \
  --device "iPhone 15 Pro" \
  --backend-url https://qwish.example.com \
  --output-dir docs/prelaunch \
  --json
```

也可以先生成三份 fail-closed readiness JSON 模板，避免测试人员漏填 `ios-native-ui-launch-readiness.json`、`ios-storekit-launch-readiness.json` 或 `ios-animation-visual-quality.json`。这些模板默认 `ok=false`，不替代截图、StoreKit sandbox 购买/恢复/后端校验或原生动画视觉 review；真实原生测试后才可改为 `ok=true` 并重新跑 evidence：

```bash
npm run ios:readiness-templates -- \
  --operator "NG" \
  --device "iPhone 15 Pro Simulator / iOS 18" \
  --backend-url https://qwish.example.com \
  --output-dir docs/prelaunch \
  --json
```

StoreKit 沙盒材料可先生成 review pack。它会读取 `ios-native/StoreKit/QwishStoreKitProductCatalog.json`、`ios-native/StoreKit/QwishLaunchLocalStoreKit.json` 与 Xcode 本地测试配置 `ios-native/StoreKit/QwishLaunch.storekit`，在 `docs/prelaunch/ios-storekit-review-YYYY-MM-DD/` 下生成 7 份默认 `ok=false` 的 JSON 模板和 `ios-storekit-launch-readiness.json`，并写出 `docs/prelaunch/ios-storekit-sandbox-capture-YYYY-MM-DD.sh`。真实 Xcode 本地 StoreKit Testing 前，先在原生 App scheme Run Options 挂载 `ios-native/StoreKit/QwishLaunch.storekit`；capture helper 只在真实 sandbox/TestFlight 运行时交互录入 Product.products、V1/V2/V3 会员、金币包、星辉套装、改名卡、restore、后端 signed JWS verification 与 fulfillment 字段；SHA 绑定 helper 会在写入 `fileReviews.<review>.sha256` 前拒绝默认模板、`ok=false`、非 JSON、Product ID 不在 launch catalog、跨 review 复用的重复 JSON 内容、缺交易/订单、缺 signed transaction capture、缺履约/幂等复核、缺 restore Product ID 或后端 signed JWS verification 不完整的材料；最终 `ios:storekit-evidence` 也会再次拒绝 7 份有效 review 文件之间复用相同内容；同一次测试必须记录 `storekitRun.storekitRunSessionId`、设备/渠道、backend URL、review 目录、沙盒/TestFlight 账号、StoreKit 环境、原生 build、git commit、后端 run id 与起止时间，并在 `ios-storekit-launch-readiness.json` 中把 `sameStoreKitRunConfirmed` 与 `allTransactionsFromSameAccount` 置为真实确认；它不填写 passing readiness，不替代真实 StoreKit sandbox/TestFlight evidence：

```bash
npm run ios:storekit-review-pack -- \
  --operator "NG" \
  --device "iPhone 15 Pro / TestFlight sandbox" \
  --backend-url https://qwish.example.com \
  --review-dir docs/prelaunch/ios-storekit-review-$(date +%F) \
  --output-dir docs/prelaunch \
  --json
```

真实 StoreKit run 期间执行：

```bash
bash docs/prelaunch/ios-storekit-sandbox-capture-$(date +%F).sh
```

原生 App 入口 smoke。这个命令会编译检查 `QwishApp` SwiftUI `@main` 入口、`QwishAppSupport` 启动配置和 7 个核心屏幕注册；它只证明源码入口存在，不能替代 Xcode / 模拟器 / 真机 evidence：

```bash
npm run ios:app-smoke
```

如果 `ios-native-ui` blocker 显示 `xcodebuild requires Xcode`、active developer directory 指向 Command Line Tools、Xcode 版本低于 26、12 张 compact 原生截图或 3 张 iPad regular 原生截图缺失，或 `ios-native-ui-launch-readiness.json` 缺失，先生成 Xcode blocker 诊断。它会记录 `/Applications/Xcode.app`、`xcode-select -p`、`xcodebuild -version`、当前 App Store 最低 Xcode 26+iOS 26 SDK 门槛、project list、可用 iPhone/iPad simulator、最新 native UI evidence 错误和截图缺口；截图必须是真实 PNG，诊断会拒绝文本占位、无效 PNG 签名和过小图片；诊断不替代 native UI evidence：

```bash
npm run ios:xcode-diagnostics -- \
  --screenshots-dir docs/prelaunch/ios-native-ui-screenshots-YYYY-MM-DD \
  --report docs/prelaunch/ios-xcode-diagnostics-YYYY-MM-DD.json \
  --json
```

`ios:gate` 会把最新 `ios-xcode-diagnostics-*.json` 摘要显示在 `ios-native-ui.details.xcodeDiagnostics`，并把最新 `ios-swiftpm-smoke-*.json` 摘要显示在 `ios-native-ui.details.swiftPmSmoke`；前者用于确认完整 Xcode、simulator、Xcode project list 或 15 张原生截图缺口，后者用于确认 SwiftPM 原生 package 编译/smoke/no-wrapper 审计状态。两者都不会替代 native UI evidence。

原生 UI evidence 单独采集。这个命令会跑 `swift run QwishAppSmoke` 和 `swift run QwishUISmoke`、执行 `xcodebuild -version` 与 `xcodebuild -list -project ios-native/QwishNative.xcodeproj`、扫描 WebView / Capacitor 包壳标记、确认 SwiftUI App 入口和核心页面源码存在，并输出 `nativeDeliveryAudit`，逐项记录 Xcode 原生 application target、SwiftUI `@main`、本地 Swift Package 链接、Info.plist/entitlements/xcconfig、无 WebKit/Capacitor/web entry、根 npm 依赖无 Capacitor/Cordova/React Native/Expo/Ionic 壳依赖、iPad regular `NavigationSplitView` 代码路径的机器审计结果；`ios:gate` 会强制要求 `nativeDeliveryAudit.ok=true`，旧格式 native UI evidence 即使其它字段为 true 也不能通过。同时要求基础 7 屏、抽卡单抽/十连、商城会员/金币道具/套装分段共 12 张 compact 真实模拟器/真机截图，以及 home/gacha/shop 3 张 iPad regular 截图；截图目录还必须包含 `ios-native-ui-launch-readiness.json`，确认 SwiftUI 原生运行、无 WebView/browser preview、导航/安全区、API 数据、12 生肖规则、抽卡概率与单抽/十连控件、商城 Apple IAP/未成年人限制、三类商品分段可见性，以及 iPad 不是手机 TabView 放大布局。`nativeRun` 必须证明 15 张截图来自同一次原生运行、同一个设备/渠道、同一个 backend、同一个原生 build、同一个 git commit 和同一个截图目录；`screenReviews.<screen>` 与 `ipadScreenReviews.<screen>` 必须用 capture pack 的 `shasum -a 256` 命令绑定对应 PNG sha256 与人工观察备注，且最终 evidence 会拒绝跨屏复用相同 PNG 内容。缺完整 Xcode、缺截图、缺 readiness JSON、缺同运行 `nativeRun`、逐屏 review 绑定不完整或截图内容重复时 evidence 会保持 NO-GO：

先生成测试人员 checklist，按清单确认 Terminal 可使用完整 Xcode 而不是 Command Line Tools，并从 `ios-native/QwishNative.xcodeproj` 原生 App target 采集 12 张 compact PNG 和 3 张 iPad regular PNG，同时填写 `ios-native-ui-launch-readiness.json`；这个 checklist 只是操作清单，不会让门禁通过：

```bash
npm run ios:native-ui-evidence -- \
  --operator-checklist docs/prelaunch/ios-native-ui-operator-checklist-YYYY-MM-DD.md \
  --json
```

```bash
npm run ios:native-ui-evidence -- \
  --operator "NG" \
  --device "iPhone 15 Pro Simulator / iOS 18" \
  --base-url https://qwish.example.com \
  --screenshots-dir docs/prelaunch/ios-native-ui-screenshots-YYYY-MM-DD \
  --operator-checklist docs/prelaunch/ios-native-ui-operator-checklist-YYYY-MM-DD.md \
  --report docs/prelaunch/ios-native-ui-evidence-YYYY-MM-DD.json \
  --json
```

StoreKit 2 evidence 单独采集。这个命令会跑 `swift run QwishCoreSmoke`、确认 `QwishStoreKitService` / `QwishStoreKitViewModel` / `QwishShopView`、Product ID catalog、本地 StoreKit setup manifest、Xcode `.storekit` 配置、`apple-iap` pending 订单创建、StoreKit 2 商品拉取/购买/恢复/未完成交易补发、`appAccountToken` 和 Apple signed JWS 传输，以及后端 `/api/payment/callback/apple-iap` 与 `/api/payment/callback/apple-server-notifications-v2` 源码。后端材料应记录 productId、transactionId、originalTransactionId、orderId、JWS/证书链验证、Bearer 所有权、订单 UUID、fulfillment 和 Notifications V2 退款/撤销结果。readiness 中的 `storekitRun` 必须证明商品拉取、全部购买、恢复和后端验收来自同一沙盒/TestFlight 账号、同一设备/渠道、同一 backend URL、同一 review 目录、同一原生 build/git commit、同一后端 run 和同一时间窗口，`fileReviews.<review>` 必须逐项绑定对应材料 sha256、`reviewed=true` 和人工观察备注。缺真实沙盒材料、同运行 metadata、readiness 签核或逐材料 sha256 绑定时 evidence 会保持 NO-GO：

如果 `ios-storekit` blocker 显示缺 product fetch、沙盒购买、restore、后端 Apple IAP verification review 文件或 StoreKit readiness 签核，先生成 StoreKit blocker 诊断。它会对比 Product ID catalog 和本地 StoreKit manifest、确认源码路径、列出 review 目录里缺失的沙盒材料，并读取最新 StoreKit evidence 错误；诊断不替代 StoreKit evidence：

```bash
npm run ios:storekit-diagnostics -- \
  --review-dir docs/prelaunch/ios-storekit-review-YYYY-MM-DD \
  --storekit-evidence docs/prelaunch/ios-storekit-evidence-YYYY-MM-DD.json \
  --report docs/prelaunch/ios-storekit-diagnostics-YYYY-MM-DD.json \
  --json
```

`ios:gate` 会把最新 `ios-storekit-diagnostics-*.json` 摘要显示在 `ios-storekit.details.storekitDiagnostics`，并把最新 `ios-swiftpm-smoke-*.json` 摘要显示在 `ios-storekit.details.swiftPmSmoke`；前者用于快速确认 Product ID catalog、本地 StoreKit manifest、源码路径、7 份 sandbox review 文件和 readiness 绑定缺口，后者只证明 StoreKit 相关 SwiftPM smoke 和 no-wrapper 审计仍通过。两者都不会替代 StoreKit evidence。

先生成测试人员 checklist，按 `ios-native/StoreKit/QwishStoreKitProductCatalog.json` 和 `ios-native/StoreKit/QwishLaunchLocalStoreKit.json` 创建 App Store Connect / Xcode StoreKit 商品，把 7 份沙盒材料和 `ios-storekit-launch-readiness.json` 放到 checklist 指定的 review 目录；这个 checklist 只是操作清单，不会让门禁通过。若已生成 `ios-storekit-sandbox-capture-YYYY-MM-DD.sh`，可用它把真实 productId、transactionId、originalTransactionId、orderId、restore entitlement 和 backend verification 字段写成 review JSON；review pack 的 SHA 绑定 helper 会先拒绝默认模板、`ok=false`、非 JSON、跨 review 复用的重复 JSON 内容、缺交易/订单/履约/后端校验字段的材料，再把 7 份真实 review JSON 绑定到 readiness；最终 evidence 还会拒绝跨 review 复用相同材料内容。`ios-storekit-launch-readiness.json` 必须由测试人员在复核 Apple IAP only、无微信/支付宝/钱包/测试支付入口、会员 V1/V2/V3 都已购买、restore、后端 signed JWS / `appAccountToken` cross-check、Notifications V2、App Store 价格来源、未成年人限制和履约幂等性后填写，并把 `storekitRun` 与每个 `fileReviews.<review>.sha256` 绑定到同一次真实测试：

```bash
npm run ios:storekit-evidence -- \
  --operator-checklist docs/prelaunch/ios-storekit-operator-checklist-YYYY-MM-DD.md \
  --json
```

```bash
npm run ios:storekit-evidence -- \
  --operator "NG" \
  --device "iPhone 15 Pro / TestFlight sandbox" \
  --backend-url https://qwish.example.com \
  --review-dir docs/prelaunch/ios-storekit-review-YYYY-MM-DD \
  --operator-checklist docs/prelaunch/ios-storekit-operator-checklist-YYYY-MM-DD.md \
  --report docs/prelaunch/ios-storekit-evidence-YYYY-MM-DD.json \
  --json
```

原生动画 evidence 单独采集。这个命令会跑 `swift run QwishAnimationSmoke`、确认 SwiftUI Canvas sprite sheet 播放源码、读取 `ios-native/Animation/QwishAnimationReviewManifest.json`、扫描 iOS 原生目录 0 GIF，并要求 movement / capture / battle / gacha 四类真机视觉截图或视频；四类入口分别是仓库出战精灵、野外捕捉演示、首页 PK 演示、抽卡 reveal 舞台。源码和 review manifest 还必须保留 `QwishAnimationRenderContract`：2px 帧 padding、`displayScale` 物理像素 snap、nearest-neighbor interpolation、每帧 Canvas 重绘、最大 sprite 112pt、最大 scene scale 1.12、texture bleed guard 和 reduced motion。低于 320x240、占位文件、跨 review 复用的重复视觉文件会被拒绝；`ios-animation-visual-quality.json` 还必须在 `capture.nativeRunSessionId`、`capture.device`、`capture.renderer`、`capture.reviewDir`、`capture.appBuild`、`capture.appCommit`、`capture.screenScale`、`capture.captureSource`、`capture.startedAt`、`capture.completedAt`、`capture.sameNativeRunConfirmed=true`、`capture.reducedMotionFallbackReviewed=true` 中绑定同一次原生运行/构建/git commit/review 目录/屏幕 scale，并在 `fileReviews.<review>` 中逐项填写 `reviewed=true`、实际媒体 `sha256` 和具体人工观察备注，哈希不匹配、metadata 占位、metadata 与命令参数不一致或备注过短都会让 evidence 保持 NO-GO；缺视觉材料时 evidence 会保持 NO-GO：

如果 Native Animation 主要卡在“从哪些原生场景录制、文件名怎么命名、视觉质量 JSON 怎么填”，可先生成 animation review pack。它会读取 `ios-native/Animation/QwishAnimationReviewManifest.json`，探测完整 Xcode / simulator，在 `docs/prelaunch/ios-animation-review-YYYY-MM-DD/` 下写出原生 movement / capture / battle / gacha 媒体采集指南、`shasum -a 256` 绑定命令和默认 `ok=false` 的 `ios-animation-visual-quality.json`，同时在 `docs/prelaunch/ios-animation-recording-YYYY-MM-DD.sh` 写出可执行录屏 helper。helper 会 build / install / launch 原生 app，并用 `xcrun simctl io recordVideo` 逐项录制 `ios-animation-movement.mp4`、`ios-animation-capture.mp4`、`ios-animation-battle.mp4`、`ios-animation-gacha.mp4`，录制完成后通过 SHA 绑定 helper 把四个媒体 sha256 写到 `fileReviews.<review>.sha256`；该 helper 会先拒绝空文件、文本占位、无效 PNG/JPEG/MP4/MOV 签名、低于 320x240 的图片和跨 review 复用的重复媒体，并要求人工补齐 `capture.*` 同一原生运行 metadata（device、renderer、reviewDir、appBuild、appCommit、startedAt/completedAt 等）与 reduced-motion fallback review。它不会生成假截图或视频，也不替代 `ios:animation-evidence`：

```bash
npm run ios:animation-review-pack -- \
  --operator "NG" \
  --device "iPhone 15 Pro Simulator / iOS 18" \
  --backend-url https://qwish.example.com \
  --renderer "SwiftUI Canvas" \
  --review-dir docs/prelaunch/ios-animation-review-YYYY-MM-DD \
  --output-dir docs/prelaunch \
  --json
```

如果需要快速生成第一版候选 MP4，可在生成 pack 时增加 `--auto-record --record-duration <秒> --record-warmup <秒>`，或运行生成的 shell 前设置 `QWISH_IOS_ANIMATION_AUTO_RECORD=1 QWISH_IOS_ANIMATION_RECORD_DURATION=<秒> QWISH_IOS_ANIMATION_RECORD_WARMUP=<秒>`。自动录制会按 movement/capture/battle/gacha 启动对应 `QWISH_CAPTURE_TARGET` 并定长写出候选 MP4；这些视频仍必须人工检查清晰度、黑线、残影、抖动、GIF fallback 和控件可见性，填写 `ios-animation-visual-quality.json` 后才可跑正式 evidence：

```bash
npm run ios:animation-review-pack -- \
  --operator "NG" \
  --device "iPhone 15 Pro Simulator / iOS 18" \
  --backend-url https://qwish.example.com \
  --renderer "SwiftUI Canvas" \
  --review-dir docs/prelaunch/ios-animation-review-YYYY-MM-DD \
  --output-dir docs/prelaunch \
  --auto-record \
  --record-duration 8 \
  --record-warmup 3 \
  --json
```

在完整 Xcode 机器上执行生成的 helper：

```bash
bash docs/prelaunch/ios-animation-recording-YYYY-MM-DD.sh
```

如果 `ios-native-animation` blocker 显示缺 movement / capture / battle / gacha 视觉 review 文件，先生成动画 blocker 诊断。它会确认 review manifest、sprite sheet 源码、UI 接线、iOS 原生目录 0 GIF，并列出 review 目录里缺失的四类视觉材料；诊断不替代动画 evidence：

```bash
npm run ios:animation-diagnostics -- \
  --review-dir docs/prelaunch/ios-animation-review-YYYY-MM-DD \
  --animation-evidence docs/prelaunch/ios-animation-evidence-YYYY-MM-DD.json \
  --device "<same simulator/device as ios:animation-evidence>" \
  --report docs/prelaunch/ios-animation-diagnostics-YYYY-MM-DD.json \
  --json
```

`ios:gate` 会把最新 `ios-animation-diagnostics-*.json` 摘要显示在 `ios-native-animation.details.animationDiagnostics`，并把最新 `ios-swiftpm-smoke-*.json` 摘要显示在 `ios-native-animation.details.swiftPmSmoke`；前者用于快速确认 review manifest、sprite sheet / 0 GIF 源码状态、movement / capture / battle / gacha 四类视觉文件和 visual quality readiness 缺口，后者只证明 `QwishAnimationSmoke` 等 SwiftPM smoke 与 no-wrapper 审计仍通过。两者都不会替代 native animation evidence。

先生成测试人员 checklist，按 `ios-native/Animation/QwishAnimationReviewManifest.json` 从 `ios-native/QwishNative.xcodeproj` 原生 App target 录制或截图 4 类动画视觉材料；录制时重点检查 sprite sheet 帧是否清晰、没有黑线、相邻帧残影或过度放大模糊，并确认渲染契约仍是 2px padding、112pt / 1.12 上限、`displayScale` snap、nearest-neighbor 和每帧 Canvas 重绘。填写 `ios-animation-visual-quality.json` 时，先用 review pack 的 SHA 绑定 helper 写入真实媒体哈希；helper 会拒绝空文件、文本占位、无效 PNG/JPEG/MP4/MOV 签名、低于 320x240 的图片和跨 review 复用的重复媒体，之后必须把 `capture.nativeRunSessionId`、`capture.device`、`capture.renderer`、`capture.reviewDir`、`capture.appBuild`、`capture.appCommit`、`capture.screenScale`、`capture.captureSource`、`capture.startedAt`、`capture.completedAt`、`capture.sameNativeRunConfirmed=true`、`capture.reducedMotionFallbackReviewed=true` 填成真实值，并确保 device/renderer/reviewDir 与 evidence 命令一致，再把每个 `fileReviews.<review>.sha256` 绑定到同目录对应的真实媒体文件，并写清人工观察备注。这个 checklist 只是操作清单，不会让门禁通过：

```bash
npm run ios:animation-evidence -- \
  --operator-checklist docs/prelaunch/ios-animation-operator-checklist-YYYY-MM-DD.md \
  --json
```

```bash
npm run ios:animation-evidence -- \
  --operator "NG" \
  --device "iPhone 15 Pro Simulator / iOS 18" \
  --renderer "SwiftUI Canvas" \
  --review-dir docs/prelaunch/ios-animation-review-YYYY-MM-DD \
  --operator-checklist docs/prelaunch/ios-animation-operator-checklist-YYYY-MM-DD.md \
  --report docs/prelaunch/ios-animation-evidence-YYYY-MM-DD.json \
  --json
```

App Store 物料 evidence 单独采集。这个命令会检查原创 1024 PNG 图标、Launch Screen、隐私 / 协议、提交草案、`docs/IOS_APP_PRIVACY_LABELS.json`、打包在 Xcode Resources 中的 `ios-native/Xcode/QwishApp/PrivacyInfo.xcprivacy`、账号删除和未成年人保护。HTML screenshot template 只能做版式彩排；正式 App Store 截图必须来自同一原生 Xcode build 的模拟器/真机运行。`--submission-readiness` 指向的 JSON 必须证明截图、App Store Connect 草稿、Review Notes、隐私标签、最终公开 HTTPS backend、原生 build、git commit 和复核时间来自同一次提审，并把每张截图 SHA 绑定到实际 PNG。自 2026-04-28 起上传必须使用 Xcode 26 或更高版本和 iOS 26 SDK。若隐私清单、政策页、审核备注、截图、backend 或同提审 metadata 不匹配，证据保持 NO-GO：

若 App Store blocker 不清楚卡在截图、最终 reviewer backend、Review Notes、隐私标签还是同提审 readiness，可先跑诊断。它复用 `ios:app-store-evidence` 的校验结果生成摘要，并会被 `ios:gate` 显示在 `ios-app-store-assets.details.appStoreDiagnostics`；诊断不会替代正式 App Store evidence：

```bash
npm run ios:app-store-diagnostics -- \
  --screenshot-dir docs/prelaunch/ios-app-store-screenshots-YYYY-MM-DD \
  --submission-readiness docs/prelaunch/ios-app-store-review-YYYY-MM-DD/ios-app-store-submission-readiness.json \
  --app-store-evidence docs/prelaunch/ios-app-store-evidence-YYYY-MM-DD.json \
  --report docs/prelaunch/ios-app-store-diagnostics-YYYY-MM-DD.json \
  --json
```

先生成测试人员 checklist、原生 `simctl` 截图 helper 和 fail-closed `docs/prelaunch/ios-app-store-review-YYYY-MM-DD/ios-app-store-submission-readiness.json`；按清单补齐 App Store 物料、隐私标签、审核备注、同提审 metadata、复核起止时间和 iPhone/iPad 各 5 张截图。若截图为空、文本占位、PNG 签名无效、尺寸不匹配或跨 iPhone/iPad 槽位重复复用同一张图，review pack 的 SHA 绑定 helper 会先拒绝写入 readiness，正式 evidence 也会拒绝接受这组截图并保持 NO-GO。HTML/Chrome mockup 不能进入正式截图目录：

```bash
npm run ios:app-store-review-pack -- \
  --operator "NG" \
  --backend-url https://qwish.example.com \
  --test-account "reviewer account stored in App Store Connect notes" \
  --iap-notes "StoreKit sandbox products configured and visible to reviewer" \
  --screenshot-dir docs/prelaunch/ios-app-store-screenshots-YYYY-MM-DD \
  --output-dir docs/prelaunch \
  --json

IPHONE_UDID=<booted-iphone-simulator-udid> \
IPAD_UDID=<booted-ipad-simulator-udid> \
bash docs/prelaunch/ios-app-store-screenshot-capture-YYYY-MM-DD.sh
```

```bash
npm run ios:app-store-evidence -- \
  --operator "NG" \
  --backend-url https://qwish.example.com \
  --test-account "reviewer account stored in App Store Connect notes" \
  --iap-notes "StoreKit sandbox products configured and visible to reviewer" \
  --submission-readiness docs/prelaunch/ios-app-store-review-YYYY-MM-DD/ios-app-store-submission-readiness.json \
  --screenshot-dir docs/prelaunch/ios-app-store-screenshots-YYYY-MM-DD \
  --operator-checklist docs/prelaunch/ios-app-store-operator-checklist-YYYY-MM-DD.md \
  --report docs/prelaunch/ios-app-store-evidence-YYYY-MM-DD.json \
  --json
```

补齐真实原生 evidence 后，再跑 iOS 上架总门禁。日常复核可直接取最新 evidence：

```bash
npm run ios:gate -- --json
```

正式归档时建议显式锁定四个 evidence 文件：

```bash
npm run ios:gate -- \
  --native-ui-evidence docs/prelaunch/ios-native-ui-evidence-YYYY-MM-DD.json \
  --storekit-evidence docs/prelaunch/ios-storekit-evidence-YYYY-MM-DD.json \
  --animation-evidence docs/prelaunch/ios-animation-evidence-YYYY-MM-DD.json \
  --app-store-evidence docs/prelaunch/ios-app-store-evidence-YYYY-MM-DD.json \
  --report docs/prelaunch/ios-launch-gate-YYYY-MM-DD.json \
  --json
```

`ios:gate` 会聚合：

- iOS 原生 ADR 和 checklist：确认正式路线不是 WebView 包壳。
- `ios-native` Swift Package：确认 `QwishCore`、Bearer token 和 Keychain 基础能力存在。
- `ios-native` 源码扫描：防止 `WKWebView` / `UIWebView` / `Capacitor` / `public/index.html` 主壳混入正式路径。
- `ios-native` SwiftUI App 入口源码：确认 `QwishApp`、`QwishAppSupport`、`QwishRootView`、Tab / NavigationStack 和 7 个核心屏幕存在；这只证明源码已推进，不能替代真机/模拟器 evidence。
- `ios-native` 会话源码通路：确认 `QwishSessionViewModel` 已把登录、注册、`/api/me` 和退出接到 `QwishAuthService`；这只证明源码存在，不能替代真机/模拟器 API evidence。
- `ios-native` 玩法数据源码通路：确认 `QwishGameService` / `QwishGameDashboardViewModel` 已把首页、仓库、野外、抽卡和商城接到 `/api/me`、`/api/pokemon`、`/api/wild/state`、`/api/gacha/info`、`/api/gacha/pull`、`/api/star-shop/products`；这只证明源码存在，不能替代真机/模拟器 API evidence。
- `ios-native` 原生动画源码：确认 `QwishAnimation` 已提供 SwiftUI `TimelineView` + `Canvas` sprite sheet 播放、`QwishAnimationRenderContract`、padding 帧定位、`displayScale` 物理像素 snap、nearest-neighbor interpolation、每帧 Canvas 重绘、reduced motion、review manifest 和 smoke；这只证明源码存在，不能替代真机视觉 evidence。
- 原生 SwiftUI 页面 evidence：登录、首页、仓库、野外、抽卡、商城、个人中心。
- StoreKit 2 evidence：商品拉取、沙盒购买、恢复购买、后端 Apple IAP 校验。
- 原生动画 evidence：SpriteKit / SwiftUI Canvas / Metal、`ios-native/Animation/QwishAnimationReviewManifest.json`、sprite sheet、0 GIF、运动/捕捉/PK/抽卡人工验收。
- App Store 物料 evidence：1024 icon、Launch Screen、截图、隐私标签、审核备注、账号删除、未成年人保护。

当前没有四类真实 evidence 时，`ios:gate` 输出 `status: "no-go"` 是正确状态。不要把临时 WebView/Capacitor 预览包提交为正式 App Store 版本。

### 5.1 标准 in-place 升级（Linux）

```bash
# 1. 回滚保障（tag + 冷备）
npm run release:prepare-rollback -- --create-tag --backup-root /var/backups/pet-paradise/prelaunch

# 2. 拉新代码（假设 git 部署）
cd /opt/pet-paradise
sudo -u www-data git fetch --tags
sudo -u www-data git checkout v1.5.x

# 3. 装新依赖（package.json 变了才需要）
sudo -u www-data npm install --omit=dev

# 4. 数据迁移（如果版本说明里要求）
# sudo -u www-data node scripts/<migration>.mjs

# 5. 重启
sudo systemctl restart pet-paradise

# 6. 健康验证（见 §6）
curl -fsS http://127.0.0.1:5177/api/health | jq
```

### 5.2 出错回滚

```bash
sudo systemctl stop pet-paradise
cd /opt/pet-paradise
sudo -u www-data git checkout v1.0-rollback
sudo -u www-data npm install --omit=dev
cp /var/backups/pet-paradise/prelaunch/<最新冷备>/db.json server/data/db.json
sudo systemctl start pet-paradise
npm run healthcheck -- --url http://127.0.0.1:5177/api/health
```

### 5.3 验证清单（升级后必走）

- [ ] `/api/health` 200
- [ ] admin 能登录 /admin.html
- [ ] 普通用户能登录、看见自己的精灵
- [ ] 开一次野外战斗（v1.5 战斗开关如果开了，至少走 1 回合到结算）
- [ ] 浏览器 console 无新增红字
- [ ] 看 5 分钟日志，无周期性报错

---

## 6. 健康检查

### 6.1 端点

`GET /api/health` —— **公开**端点，无须登录，专门给探针用，**不暴露任何敏感信息**。

返回：

```json
{
  "ok": true,
  "status": "ok",
  "timestamp": "2026-05-24T10:00:00.000Z",
  "version": "v1.0.0",
  "store": "json",
  "dataStore": "json",
  "remoteRuntimeCalls": false,
  "uptime": 123,
  "memoryUsageMB": 87
}
```

判定健康：HTTP 200 + `status === "ok"`。

### 6.2 接入监控

| 平台 | 配置 |
|---|---|
| 阿里云 / 腾讯云负载均衡 | HTTP 健康检查路径 `/api/health`，间隔 30s，超时 5s，2 次失败下线 |
| Kubernetes | `livenessProbe.httpGet.path: /api/health`，`initialDelaySeconds: 10` |
| 自建 Uptime Kuma / Better Stack / UptimeRobot | URL 监控 `https://pet.example.com/api/health`，HTTP 200，关键字 `"status":"ok"` 或 JSON status=ok |

### 6.3 简易自检脚本

仓库内置：

```bash
npm run healthcheck -- --url http://127.0.0.1:5177/api/health --timeout-ms 5000 --retries 2
npm run healthcheck -- --url https://pet.example.com/api/health --json
```

cron 每 2 分钟跑：

```cron
*/2 * * * *  cd /opt/pet-paradise && npm run healthcheck -- --url https://pet.example.com/api/health --timeout-ms 5000 --retries 2 >> /var/log/pet-paradise/healthcheck.log 2>&1
```

### 6.4 客户端错误上线前清零

`/api/admin/client-errors` 用来观察前端运行时错误。上线前必须清零旧噪声，发布后再观察新错。

先用 admin 账号签一个临时 Bearer token（只在本机 shell 环境里保留，不写进文档/日志）：

```bash
export PET_PARADISE_ADMIN_API_TOKEN="$(curl -sS https://pet.example.com/api/login \
  -H 'content-type: application/json' \
  -d '{"phone":"<admin-phone>","password":"<admin-password>","issueApiToken":true,"client":"ios"}' \
  | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).apiToken.token))")"
```

查看是否有堆积：

```bash
npm run client-errors:check -- --url https://pet.example.com --max 0
```

上线前清零并复查为 0：

```bash
npm run client-errors:check -- --url https://pet.example.com --max 0 --clear
```

上线后 15 分钟再观察：

```bash
npm run client-errors:check -- --url https://pet.example.com --max 0 --json
```

如出现 `[ALERT]`，先打开 `/admin.html#client-errors` 看最新 100 条，确认是否为本次发布引入的新错误；不要再次清空到看不见现场。

---

## 7. 应急联系

| 角色 | 谁 | 负责事项 |
|---|---|---|
| 产品决策 | **NG（南人讷）** | 上下线 / 版本发布 / 是否回滚的最终拍板 |
| 技术支援（PM 协调） | **Claude PM 张策** | 跨角色协调、信息汇总、起夜班 |
| Tech Lead | **陆衡** | 后端 / 部署 / 数据 / 大改架构 |
| 后端 | **韩明** | 路由 / API / store 层 |
| 前端 | **许斌 / 叶澜** | UI / sw / 浏览器侧问题 |
| 游戏策划 | **沈喆** | 战斗数值 / 招式 / 资源 |
| QA | **柯林** | 测试 / 回归 / 验收 |

> **联系方式 / 告警通道由 NG 在上线前补充进 §8。**

---

## 8. 待 NG 补充

以下信息发版前必须落实，本文档此处占位：

- [ ] 生产服务器 IP / 主机名 / SSH 入口
- [ ] 域名 / SSL 证书来源（Let's Encrypt 自动 / 商购）
- [ ] 备份外置目的地（NAS / 对象存储 bucket / 私有机器）
- [ ] 告警通道（钉钉机器人 / 飞书 webhook / 邮件 / 短信，至少一个）
- [ ] 故障升级路径（NG 不在时谁拍板）
- [ ] 数据保留 / 合规要求（用户数据是否需要导出 / 删除流程）
- [ ] MySQL 切换时间表（如果走 mysql 路线）

---

## 附录 A：5 分钟值班速查表

| 现象 | 第一步 |
|---|---|
| 用户说"打不开" | `curl /api/health`，看返回 |
| /api/health 没回 | `systemctl status pet-paradise` → 看 §4.2 |
| 返回 200 但页面空白 | 让用户 F12 看 console，参考 MEMORY: "纯空白 P0 的诊断优先级" |
| 战斗卡住 | 看 `PET_PARADISE_V15_BATTLE` 是否误开；可置 0 重启回退 v1 战斗 |
| 数据像不对 | 立刻 `cp db.json db.json.before-investigate`，再排查 |

## 附录 B：禁止操作

- 不要在生产直接编辑 `db.json`，必先停服 + 备份
- 不要把 `PET_PARADISE_DISABLE_STORE_LOCK=1` 留在生产
- 不要把 `PET_PARADISE_DISABLE_CSRF=1` / `DISABLE_RATELIMIT=1` 留在生产
- 不要在运行中改 `SESSION_SECRET`，会导致所有用户掉线
- 不要在 Windows 上用 sandbox bash 写 server 文件（参考 MEMORY: "pet-paradise Windows 四大坑"）
