# 校园宠物 v1.0 上线 Checklist

> 上线日：2026-06-04（上线预备基线；实际发布时间以 NG 最终发布为准）
> 责任人：NG（产品决策）/ Claude PM（技术执行）
> 30 条全打勾才能上线。

---

## 一、环境准备（5 条）

- [x] **1.** `SESSION_SECRET` 已设置 32+ 字符（`openssl rand -hex 32` 生成，避免默认值；`NODE_ENV=production` 时服务端会拒绝弱值）— 2026-06-04 已生成本机预发布 production profile `/Users/ng/.pet-paradise-production.env`（仓库外、权限 600，不提交），并写入脱敏 evidence：`docs/prelaunch/production-env-evidence-2026-06-04.json`；正式迁移到其他生产机时必须在目标机器重跑 `npm run prelaunch:production-env-evidence -- --operator "<执行人>" --report docs/prelaunch/production-env-evidence-YYYY-MM-DD.json --json`。
- [x] **2.** `PET_PARADISE_ADMIN_PASSWORD` 已设置（强密码，12+ 位，含大小写数字符号；生产弱值会拒启）— 同 #1 evidence 已确认 `present=true`、`lengthAtLeast12=true`、大小写/数字/符号齐全，真实密码未写入 Git。
- [x] **3.** `PET_PARADISE_ALLOW_FIRST_ADMIN=0`（首次 admin 已注册完成后立刻关闭；生产设置为 1 会拒启）— 同 #1 evidence 已确认该危险开关未启用。
- [x] **4.** `PET_PARADISE_DISABLE_*` 全部清空（确认无残留 debug / bypass 开关；生产设置为 1 会拒启）— 2026-06-04 在本机预发布 production profile 下执行 `npm run check:prod-env -- --json` 通过；同 #1 evidence 已确认 `PET_PARADISE_DISABLE_RATELIMIT`、`PET_PARADISE_DISABLE_CSRF`、`PET_PARADISE_DISABLE_MODE_GATING`、`PET_PARADISE_DISABLE_STORE_LOCK`、`PAYMENT_STUB_AUTO_PAID`、`KNOWLEDGE_LADDER_FORCE_OPEN` 均未启用。
- [ ] **5.** 防火墙 5177 端口已开（如外网访问）+ 反向代理 HTTPS 已配（Nginx / Caddy）— 2026-06-04 曾用隔离数据的 production-profile 服务在 `127.0.0.1:5188` 完成临时 HTTPS reverse proxy rehearsal；`docs/prelaunch/network-evidence-2026-06-04.json` 现已按最新 CLI schema 刷新为 rehearsal/no-go 记录，明确 `*.loca.lt` / localtunnel / ngrok / trycloudflare 只算演练，不可作为最终上线证据，且当前临时隧道健康检查已不可作为正式材料。localhost、内网 IP、link-local、`.local/.lan/.test/.example` 或无点内网主机名也不能作为 #5 通过条件；正式域名/服务器/防火墙/反代就绪后可先跑 `npm run prelaunch:network-cutover-pack -- --domain <正式域名> --firewall-evidence "<5177/443 规则或反代说明>" --output-dir docs/prelaunch --json` 生成 Caddy/Nginx/核对清单，然后必须重跑 `npm run prelaunch:network-evidence -- --url https://<正式域名> --firewall-mode reverse-proxy --firewall-evidence "<5177/443 规则或反代说明>" --report docs/prelaunch/network-evidence-YYYY-MM-DD.json --json`；最终 evidence 还必须包含 `probes.dns.ok=true` 与 `probes.tls.ok=true`，证明域名可解析且 TLS 证书可信、匹配域名、未过期，生成 `checklist.satisfiedByThisEvidence=true` 后才能打勾。

## 二、数据备份（4 条）

- [x] **6.** `db.json` 备份到外置位置（U 盘 / 云盘 / 异机，至少 2 份）— 2026-06-13 已通过 `npm run backup:mirror-external` 生成 `docs/prelaunch/external-backup-evidence-2026-06-13.json`，把当前 rollback 冷备 `prelaunch-20260613-171511-2d31b1e` 镜像到 `/Users/ng/SynologyDrive/QwishBackup/prelaunch` 与 `/Users/ng/Library/Mobile Documents/com~apple~CloudDocs/QwishBackup/prelaunch`，两个目的地均通过 restore rehearsal 与 db sha256 校验；`launch:gate` 会继续读取证据里的外置目标清单，并现场校验每个外置目标的 `latest-prelaunch-backup.json` 是否匹配当前 rollback 的 commit、源备份目录名和 `db.json` sha256，防止旧外置镜像误判通过。
- [x] **7.** daily cron 已 setup（凌晨 03:15 自动备份，Linux cron / Windows Task Scheduler）— 2026-06-04 已安装 macOS LaunchAgent `com.qwish.pet-paradise.daily-backup`，plist 位于 `~/Library/LaunchAgents/com.qwish.pet-paradise.daily-backup.plist`，仓库模板位于 `ops/launchd/com.qwish.pet-paradise.daily-backup.plist`；`npm run prelaunch:daily-schedule-evidence` 已写入 `docs/prelaunch/daily-backup-schedule-evidence-2026-06-04.json`，记录 first run 已生成 `/Users/ng/pet-paradise-daily-backups/daily-20260604-214417`。
- [x] **8.** 备份验证（手动 restore 一次到测试目录，确认可恢复）— `npm run backup:verify -- --latest /Users/ng/pet-paradise-prelaunch-backups/latest-prelaunch-backup.json --json` 已完成临时恢复演练，校验 latest 指针、manifest、db sha256、关键数据切片和 restore copy；`npm run release:baseline-check -- --latest /Users/ng/pet-paradise-prelaunch-backups/latest-prelaunch-backup.json --json` 用于确认 HEAD、`v1.0-rollback`、latest 冷备三者没有漂移；`test/release-rollback.test.mjs` 与 `test/release-baseline.test.mjs` 覆盖相关 CLI。
- [x] **9.** backup 文件命名 + retention 策略明确（每日备份 `daily-YYYYMMDD-HHMMSS/` + `latest-daily-backup.json`，保留 30 天且至少 3 份；上线冷备 `prelaunch-YYYYMMDD-HHMMSS-<git-short>/`）— `docs/OPERATIONS_RUNBOOK.md` §3.6 记录每日备份、MySQL 备份、prelaunch 冷备命名和保留策略。

## 三、代码 & 测试（5 条）

- [x] **10.** git 当前 commit 已记录（如有），写入发布日志 `RELEASE_NOTES_v1.0.md`（发布基线以 `v1.0-rollback` tag 和 `/Users/ng/pet-paradise-prelaunch-backups/latest-prelaunch-backup.json` manifest 为准；上线前后用 `npm run release:baseline-check -- --latest /Users/ng/pet-paradise-prelaunch-backups/latest-prelaunch-backup.json --json` 复核）
- [x] **11.** `npm test` 全绿（特别 `v1.5-battle` + `v1.5.1-features` + `v1.5.1-game-logic`）— 2026-06-05 本地全量通过：397 tests，397 pass，0 fail，0 skip；结构化 evidence 已写入 `docs/prelaunch/test-status-evidence-2026-06-05.json`，上线前每次全量测试后用 `npm run prelaunch:test-status-evidence -- --operator "<执行人>" --tests <n> --pass <n> --fail 0 --skip 0 --report docs/prelaunch/test-status-evidence-YYYY-MM-DD.json --json` 更新；`launch:gate` 会校验 evidence 里的 `testInventory.hash` 是否匹配当前 `test/*.test.mjs` 清单，并校验 `sourceInventory.hash` 是否匹配当前被测源码/资源清单，新增或修改测试、业务代码、脚本、配置或资源后必须刷新 evidence；`backup:verify` 已并入 `test/release-rollback.test.mjs`，发布基线漂移检查已并入 `test/release-baseline.test.mjs`，每日备份已并入 `test/daily-backup.test.mjs`，daily schedule evidence 已并入 `test/daily-schedule-evidence.test.mjs`，生产 env evidence 已并入 `test/production-env-evidence.test.mjs`，手工 E2E evidence 与 operator checklist 已并入 `test/manual-e2e-evidence.test.mjs`，手工 E2E 候选 artifact 离线校验已并入 `test/manual-e2e-candidate-artifacts.test.mjs`，手工 E2E 夹具准备已并入 `test/manual-e2e-fixtures.test.mjs`，手工 E2E API readiness 已并入 `test/manual-e2e-api-readiness.test.mjs`，手工 E2E artifact 采集包已并入 `test/manual-e2e-artifact-pack.test.mjs`，手工 E2E 执行包已并入 `test/manual-e2e-run-pack.test.mjs`，手工 E2E review board 已并入 `test/manual-e2e-review-board.test.mjs`，手工 E2E readiness 模板已并入 `test/manual-e2e-readiness-template.test.mjs`，F12 Console evidence 已并入 `test/console-evidence.test.mjs`，浏览器矩阵 evidence 已并入 `test/browser-matrix-evidence.test.mjs`，Edge blocker 诊断已并入 `test/edge-diagnostics.test.mjs`，商城/抽卡视口诊断已并入 `test/shop-gacha-layout-diagnostics.test.mjs`，iOS Xcode blocker 诊断已并入 `test/ios-xcode-diagnostics.test.mjs`，iOS StoreKit blocker 诊断已并入 `test/ios-storekit-diagnostics.test.mjs`，iOS 原生动画 blocker 诊断已并入 `test/ios-animation-diagnostics.test.mjs`，iOS 原生动画资源包已并入 `test/ios-animation-assets.test.mjs`，iOS App Store 法务占位防回退已并入 `test/ios-app-store-evidence.test.mjs`，发布证据包已并入 `test/launch-evidence-pack.test.mjs`，Web + iOS 合并解阻队列已并入 `test/launch-unblock-queue.test.mjs`，iOS 原生证据包已并入 `test/ios-evidence-pack.test.mjs`，iOS 原生执行包已并入 `test/ios-native-run-pack.test.mjs`，iOS 原生 review board 已并入 `test/ios-native-review-board.test.mjs`，iOS 原生 UI capture pack 已并入 `test/ios-native-ui-capture-pack.test.mjs`，iOS StoreKit review pack 已并入 `test/ios-storekit-review-pack.test.mjs`，iOS 原生动画 review pack 已并入 `test/ios-animation-review-pack.test.mjs`，iOS readiness 模板已并入 `test/ios-readiness-templates.test.mjs`，iOS SwiftPM smoke evidence 已并入 `test/ios-swiftpm-smoke-evidence.test.mjs`，iOS 原生上架门禁已并入 `test/ios-launch-gate.test.mjs`，iOS App Store 物料 evidence 已并入 `test/ios-app-store-evidence.test.mjs`，iOS 原生 UI evidence 已并入 `test/ios-native-ui-evidence.test.mjs`，iOS StoreKit 2 evidence 已并入 `test/ios-storekit-evidence.test.mjs`，iOS 原生动画 evidence 已并入 `test/ios-animation-evidence.test.mjs`，测试状态 evidence 已并入 `test/test-status-evidence.test.mjs`，外置双备镜像已并入 `test/external-backup-mirror.test.mjs`，网络正式域名 cutover pack 已并入 `test/network-cutover-pack.test.mjs`，网络/HTTPS evidence 已并入 `test/network-evidence.test.mjs`，上线总门禁已并入 `test/launch-gate.test.mjs`，浏览器预发布 smoke 已并入 `test/prelaunch-browser-smoke.test.mjs`，教师防自助升级已并入 `test/binding.test.mjs`。
- [ ] **12.** 手工 e2e 跑 `docs/E2E_TEST_PLAN.md` Happy Path 15 个全过（辅助自动化：`npm run prelaunch:browser-smoke -- --report docs/prelaunch/browser-smoke-2026-06-04.json --json` 已通过，报告 `ok=true`，覆盖注册、开新手球、9 个核心 view 渲染和野外 battle API；人工跑之前先用 `npm run prelaunch:manual-e2e-fixtures -- --db-file server/data/db.json --report docs/prelaunch/manual-e2e-fixtures-YYYY-MM-DD.json --json` 做夹具 dry-run，确认 `qa_bound_001`、`qa_endgame_001`、`小明`、错题本、捕获球、Lv50+ active pet 和 HP-01 空手机号前置可准备；本轮 `docs/prelaunch/manual-e2e-fixtures-2026-06-05.json` 已记录 `hpReadinessSummary` 17/17 通过；确认备份后才对 staging/prelaunch JSON DB 加 `--apply`；随后可执行非门禁 API 预检 `npm run prelaunch:manual-e2e-api-readiness -- --report docs/prelaunch/manual-e2e-api-readiness-YYYY-MM-DD.json --json`，它会用临时 DB + 真实 server 覆盖注册、登录、仓库切换、重名、图鉴、签到/连胜、野外非生肖、抽卡信息和登出恢复，但不替代人工签字；也可执行非门禁截图预检 `npm run prelaunch:manual-e2e-readiness -- --url <正式/预发URL> --screenshot-dir docs/prelaunch/manual-e2e-readiness-artifacts-YYYY-MM-DD --report docs/prelaunch/manual-e2e-readiness-YYYY-MM-DD.json --json`，它会生成 15 张 `E2E-PP-HP-xx-readiness.png` 帮助排雷；本轮 `docs/prelaunch/manual-e2e-readiness-2026-06-05.json` 已记录 `ok=true`、15/15 readiness 截图、console/runtime/failedRequests 均为 0，说明 Web Happy Path 已可进入人工复核；商城/抽卡 MacBook Air 与移动参考视口可用 `npm run prelaunch:shop-gacha-layout -- --report docs/prelaunch/shop-gacha-layout-diagnostics-YYYY-MM-DD.json --json` 留证，本轮 `docs/prelaunch/shop-gacha-layout-diagnostics-2026-06-05.json` 已记录 4 张截图和 0 横向溢出；人工执行前先用 `npm run prelaunch:manual-e2e-evidence -- --operator-checklist docs/prelaunch/manual-e2e-operator-checklist-YYYY-MM-DD.md --json` 生成可填写清单，并按 `docs/E2E_ARTIFACT_MANIFEST.json` 把截图/视频归档到 `docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD/`，例如 `E2E-PP-HP-01.png` / `.mp4`；PNG/JPEG 截图必须可读且至少 320x240，1x1 占位图、空文件、文本假图、跨 case 复用的重复 artifact 文件都会被拒绝；artifact 目录还必须包含 `manual-e2e-launch-readiness.json`，确认 12 生肖野外不可捕、野外捕捉规则已合并、0 GIF runtime、WebP Sheet + CSS Steps、商城/抽卡 MacBook Air 可完整展示、图片链接完整、动画视觉无黑线/残影、奖励/配额数值正确，并填写 `manualRun.manualRunSessionId`、`testedUrl`、`browser`、`deviceProfile`、`appCommit`、`accountPool`、`startedAt`、`completedAt`、`allCasesFromSameRunConfirmed=true`、`allArtifactsFromSameRunConfirmed=true`，证明 15 条 Happy Path 与正式 artifacts 来自同一轮人工验收；最终 evidence 的 `--url` 与 `manualRun.testedUrl` 必须是最终公网生产域名，localtunnel/ngrok/Cloudflare Tunnel/localhost/内网地址只能做排练，不能解除 #12；人工跑完后执行 `npm run prelaunch:manual-e2e-evidence -- --operator "<测试人>" --url <最终公网生产URL> --browser "<浏览器/设备>" --operator-checklist docs/prelaunch/manual-e2e-operator-checklist-YYYY-MM-DD.md --all-pass --animation-reviewed --rewards-reviewed --feel-reviewed --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD --require-artifacts --notes "artifacts: docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD/; launch readiness: manual-e2e-launch-readiness.json" --report docs/prelaunch/manual-e2e-evidence-YYYY-MM-DD.json --json` 留证；真实人工 evidence、15 份 artifacts、同一人工验收 metadata 与 readiness JSON 未生成前不能打勾）
  - 2026-06-05 新增执行包入口：`npm run prelaunch:manual-e2e-run-pack -- --operator "<测试人>" --url <正式/预发URL> --browser "<浏览器/设备>" --output-dir docs/prelaunch --json`。它会汇总 fixture/API/browser 三类非门禁预检、生成 operator checklist、列出正式 artifact 目录与最终 evidence 命令；`status=ready-for-human-run` 只表示可以安排人工执行，仍不替代 `manual-e2e-evidence-YYYY-MM-DD.json`、15 份正式 artifacts、`manual-e2e-launch-readiness.json` 和人工签字。
  - 2026-06-05 新增正式 artifact 采集包入口：`npm run prelaunch:manual-e2e-artifact-pack -- --operator "<测试人>" --url <正式/预发URL> --browser "<浏览器/设备>" --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD --output-dir docs/prelaunch --json`。它会按 `docs/E2E_ARTIFACT_MANIFEST.json` 写出 `manual-e2e-artifact-capture-YYYY-MM-DD.sh`、`manual-e2e-artifact-guide.md`、`shasum -a 256` 哈希绑定 helper 和默认 `ok=false` 的 `manual-e2e-launch-readiness.json` 模板，用 macOS `screencapture -i` 逐条保存 `E2E-PP-HP-01.png` 到 `E2E-PP-HP-15.png`；也会提示可选 `npm run prelaunch:manual-e2e-candidate-artifacts -- --url <正式/预发URL> --timeout-ms 60000 --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD --report docs/prelaunch/manual-e2e-candidate-artifacts-YYYY-MM-DD.json --json`，通过真实浏览器 CDP 预填带临时 case marker 的同名 PNG 候选图，避免重复 view 被当成复用截图；候选图仍需人工复核并填写 `manual-e2e-launch-readiness.json`，不替代人工 Happy Path 或最终 evidence。
  - 2026-06-05 新增候选 artifact 离线校验入口：`npm run prelaunch:manual-e2e-candidate-validate -- --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD --report docs/prelaunch/manual-e2e-candidate-artifacts-validation-YYYY-MM-DD.json --json`。它会检查 15 张候选 PNG 的签名、尺寸下限和 sha256 唯一性；报告 `satisfiedByThisEvidence=false`，只能作为人工执行前排雷，不能替代人工 Happy Path、正式 artifacts、`manual-e2e-launch-readiness.json` 或最终 evidence。
  - 2026-06-05 新增 review board 入口：`npm run prelaunch:manual-e2e-review-board -- --operator "<测试人>" --url <正式/预发URL> --browser "<浏览器/设备>" --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD --candidate-dir docs/prelaunch/manual-e2e-candidate-artifacts-YYYY-MM-DD --output-dir docs/prelaunch --json`。它生成静态 HTML，把 15 条 case、正式/候选 artifact 缩略图、带 15 条 `caseReviews` 的 fail-closed readiness 草稿、`caseReviews.E2E-PP-HP-xx.artifactSha256` 绑定命令和最终 evidence 命令集中在一页，方便人工审阅；它不替代正式 artifacts、readiness JSON、人工签字或最终 evidence。
  - 2026-06-05 新增 fail-closed readiness 模板入口：`npm run prelaunch:manual-e2e-readiness-template -- --operator "<测试人>" --url <正式/预发URL> --browser "<浏览器/设备>" --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD --json`。它只生成默认 `ok=false` 的 `manual-e2e-launch-readiness.json` 填写模板，并要求人工最终逐条填写 15 个 `caseReviews`（每条绑定对应 artifact sha256、`artifactReviewed=true` 和具体观察备注）；不能替代人工 Happy Path、正式截图/视频 artifacts 或最终 evidence。
  - 2026-06-13 新增 blocker 诊断入口：`npm run prelaunch:manual-e2e-diagnostics -- --artifact-dir docs/prelaunch/manual-e2e-artifacts-YYYY-MM-DD --manual-e2e-evidence docs/prelaunch/manual-e2e-evidence-YYYY-MM-DD.json --url <最终公网生产URL> --browser "<浏览器/设备>" --report docs/prelaunch/manual-e2e-diagnostics-YYYY-MM-DD.json --json`。它只定位 #12 当前缺最终域名、正式 artifacts 还是 `manual-e2e-launch-readiness.json`，不替代人工 Happy Path 或最终 evidence。
- [x] **13.** F12 Console 无红字（首页 / 战斗 / 仓库 / 图鉴 / 训练 五个核心页）— 2026-06-04 已生成 `docs/prelaunch/console-evidence-2026-06-04.json`，来源为已记录的 Chrome CDP 预发布 smoke：`docs/prelaunch/browser-smoke-2026-06-04.json`，覆盖 home / battle / warehouse / pokedex / training，`consoleErrors=0`、`runtimeExceptions=0`、`failedRequests=0`；可用 `npm run prelaunch:console-evidence -- --operator "<测试人>" --url <URL> --browser "<浏览器/设备>" --home "<说明>" --battle "<说明>" --warehouse "<说明>" --pokedex "<说明>" --training "<说明>" --report docs/prelaunch/console-evidence-YYYY-MM-DD.json --json` 重跑或由人工 F12 覆盖；这是 Console 健康证据，不替代 #12 人工 Happy Path 手感/动画/奖励验收。
- [x] **14.** 多浏览器测试（Chrome 最新 / Firefox 最新 / Edge 最新，至少 3 端）— 2026-06-05 已生成 `docs/prelaunch/browser-matrix-evidence-2026-06-05.json`，Chrome / Firefox / Edge 均通过；截图位于 `docs/prelaunch/browser-matrix-screenshots-2026-06-05/`，其中 `edge-home.png` 为 Edge 149.0.4022.52 headless CDP 真实截图（1440x1000）；`docs/prelaunch/edge-diagnostics-2026-06-05.json` 记录 Edge 安装、截图和 CDP 均 OK。

## 四、安全（5 条）

- [x] **15.** H-1 教师身份自助升级 已修（角色字段服务端权威，前端不可改）— `/api/me/bind` 只允许 `student/parent/adult` 自助绑定，`schoolRole=teacher` 返 403；`role=admin` 注册会降级 student，`role=teacher` 注册进入 pending 审核且不可登录；`test/binding.test.mjs` live server 覆盖伪造 admin/teacher、pending login 拒绝、学生访问 `/api/teacher/me` 403。
- [x] **16.** CSRF 全局 protect 工作正常（POST/PUT/PATCH/DELETE 缺 token 返 403）— `test/csrf-live.test.mjs` 在未关闭 CSRF 的真实 server 中覆盖缺 token/错 token 403、正确 token 通过，以及 native Bearer 写入豁免。
- [x] **17.** `guardian-bind` 错误码统一（不泄露用户是否存在） — `test/binding.test.mjs` 覆盖不存在手机号与不可绑定高中生同状态/同文案。
- [x] **18.** `admin creatures` `stripHtml` 防 XSS（管理员录入字段已过滤；`test/admin-creatures-xss-live.test.mjs` 真实 POST/PATCH 落盘回归 + `test/public-app-xss.test.mjs` 前端转义断言）
- [x] **19.** `client-errors` 分桶限流（防上报洪水攻击）— `test/client-errors-live.test.mjs` 覆盖匿名 3 条/分钟限流、CSRF 豁免、admin 查看与清空。

## 五、性能（4 条）

- [x] **20.** THREE.js 动态加载（首屏不阻塞，进入战斗才加载；当前实现已移除 Three.js 运行时/依赖/vendor，战斗与商城视觉走 Canvas，`test/shop-sprite-runtime.test.mjs` 覆盖 package、lockfile、首屏 HTML、runtime、vendor 均无 Three）
- [x] **21.** 静态资源 Cache-Control 7d（PNG / OGG / 字体 长缓存；`test/static-cache-headers-live.test.mjs` 真实 server 覆盖 PNG/WebP/OGG/MP3/SVG 资源 7d 缓存）
- [x] **22.** `html` / `app.js` / `styles.css` no-cache（确保热更新生效；`test/static-cache-headers-live.test.mjs` 覆盖 HTML、app/admin JS/CSS、service worker、SPA fallback no-cache）
- [x] **23.** 首屏加载 < 2s（Chrome DevTools Protocol Fast 3G 实测：FCP 1568ms、首屏可见 1892ms；`npm run perf:first-screen -- --threshold-ms 2000 --report docs/performance/fast3g-first-screen-2026-06-04.json`，`test/first-screen-performance-static.test.mjs` + `test/static-cache-headers-live.test.mjs` 防回退）

## 六、监控（3 条）

- [x] **24.** `/api/health` 返回 200（curl 验证 + 加入外部 uptime 检测；`test/healthcheck-live.test.mjs` 覆盖真实 200/status=ok/无敏感字段，`npm run healthcheck` 可用于 cron/外部探针，runbook 已给 Uptime Kuma/Better Stack/UptimeRobot 配置）
- [x] **25.** log 文件位置 + 日志轮转（按天滚动，单文件 < 50MB；`server/file-logger.mjs` 生产默认写 `${PET_PARADISE_LOG_DIR:-logs}/server-YYYY-MM-DD.log`，超限切 `.1/.2`，`test/file-logger.test.mjs` 覆盖日期轮转、大小上限和真实 server 落盘）
- [x] **26.** `/api/admin/client-errors` 检查无堆积（上线前执行 `npm run client-errors:check -- --url https://pet.example.com --max 0 --clear` 清零并复查；`test/client-errors-live.test.mjs` 覆盖 CLI 发现堆积失败、清空后为 0、写入 `client-errors-clear` audit；admin 页面仍保留清空按钮）

## 七、回滚预案（2 条）

- [x] **27.** 回滚 git commit 已标记（`v1.0-rollback` tag 已创建；发布树已提交进 Git，`npm run release:prepare-rollback -- --create-tag --backup-root /Users/ng/pet-paradise-prelaunch-backups` 在干净工作区通过，manifest 记录 `dirtyEntryCount: 0`；5 分钟内可 `git checkout v1.0-rollback` 切回）
- [x] **28.** `db.json` 回滚备份就绪（上线前最后一份冷备指针：`/Users/ng/pet-paradise-prelaunch-backups/latest-prelaunch-backup.json`；`backup-manifest.json` 记录 db sha256 `486413ae915c52ab92fbea15d66604d9d93f425b637d537f716b77879a4ac482`，包含 question-bank / learning-paths / prompts / creatures / moves / star-shop sets；`test/release-rollback.test.mjs` 覆盖 CLI 生成冷备与 manifest）

## 八、通讯（2 条）

- [x] **29.** 上线公告已起草（含功能亮点 + 反馈渠道 + 故障联系方式）— `docs/LAUNCH_ANNOUNCEMENT_v1.0.md` 已可用于站内公告/社群通知/App Review notes；`docs/RELEASE_NOTES_v1.0.md` 已撤掉占位群号/邮箱，外部渠道由 NG 确认后再补充。
- [x] **30.** 用户反馈渠道开放（首发主渠道为站内反馈：用户 `会员中心 -> 意见反馈`，管理员 `/admin.html#user-feedbacks`；`docs/OPERATIONS_RUNBOOK.md` §2.4 写入上线日值班节奏；`test/user-feedback-live.test.mjs` 覆盖提交、每日 2 条限额、admin 读取/回复和用户历史展示）

---

**打勾完成后正式 Go。**

未打勾项一律不上线；如有特例由 NG 书面确认豁免理由。

---

## 上线时间线建议

| 时间点 | 动作 | 负责 |
|---|---|---|
| **T-1h** | 跑全部测试 + 完整备份 + 最终代码冻结 | Claude PM |
| **T-30min** | 通知内部团队 + 测试人员就位 | NG |
| **T-15min** | 最后 check + 准备回滚预案 + 心跳监控开启 | Claude PM |
| **T** | 启动 server / 发布公告 | NG |
| **T+15min** | 监控 client-errors + 用户报错 + F12 抽查 | Claude PM |
| **T+1h** | 评估是否扩大灰度（首批 → 全量） | NG + Claude PM |
| **T+24h** | 内测期结束，公开发布；写发布回顾 | NG |

---

## 失败回滚 SOP（3 分钟内）

1. 停 server（`Ctrl+C` 或 `pm2 stop`）
2. `git checkout v1.0-rollback`
3. 恢复冷备：读取 `/Users/ng/pet-paradise-prelaunch-backups/latest-prelaunch-backup.json` 里的 `backupDir`，把该目录下的 `db.json` 覆盖 `server/data/db.json`
4. 重启 server，执行 `npm run healthcheck -- --url http://127.0.0.1:5177/api/health`
5. 公告："发现问题，已回滚到稳定版，预计 X 分钟后重新上线"

---

> 文档版本：v1.1
> 创建日期：2026-05-24；最近更新：2026-06-04
> 维护者：柯林（QA）+ 张策（PM）
