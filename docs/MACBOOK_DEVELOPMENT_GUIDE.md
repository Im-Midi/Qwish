# MacBook Development Guide

本文件用于把当前 Windows 工作区迁移到 MacBook 后继续开发 Qwish 校园宠物项目。

## 迁移范围

当前 Windows 项目根目录：

```text
D:\pet-paradise\pet-paradise
```

迁移到 MacBook 时建议放到：

```bash
~/Projects/Qwish
```

必须迁移的项目主体：

- `public/`
- `server/`
- `scripts/`
- `test/`
- `docs/`
- `.github/`
- `package.json`
- `package-lock.json`
- `vite.config.mjs`
- `.env.example`
- `.gitignore`
- `README.md`

不要迁移进正式项目仓库的目录和文件：

- `node_modules/`
- `dist/`
- `tmp/`
- `.tmp/`
- `logs/`
- `backups/`
- `.superpowers/`
- `spaces/`
- `test/_*`
- `package.zip`
- `server/data/db.json`
- `server/data/_probe.txt`
- `server/data/*.bak*`
- `mp3/`
- `New_pet/`

`New_pet/` 是生成素材工作区，当前项目运行没有引用其中任何资源。需要保留时可以单独压缩为离线素材档案，不要放进应用仓库。

## Mac 环境

推荐版本：

- Node.js 22 LTS。当前 Windows 用 Node 24 可以跑，但 GitHub Actions 配置是 Node 22。
- npm 使用 lockfile 安装。

首次安装：

```bash
cd ~/Projects/Qwish
npm ci
```

不要从 Windows 复制 `node_modules/` 到 Mac。

## 环境变量

从模板创建本地环境：

```bash
cp .env.example .env
```

至少要设置：

```bash
PORT=5177
SESSION_SECRET=<long-random-secret>
```

生成 `SESSION_SECRET`：

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

注意：

- `.env` 不能提交。
- 当前 `.env.example` 里出现过第三方 API key 示例，公开上传前必须清理并轮换真实密钥。
- 支付相关证书、私钥、`.pem`、`.p12`、`.pfx` 不进仓库。

## 启动

```bash
npm start
```

默认地址：

```text
http://localhost:5177
```

如果端口被占用：

```bash
lsof -i :5177
kill -9 <pid>
```

或临时换端口：

```bash
PORT=5178 npm start
```

## 主要目录

- `public/app.js`：单文件前端主逻辑。
- `public/styles.css`：前端样式。
- `public/index.html`：入口 HTML。
- `public/data/items.json`：道具数据。
- `public/data/wild-map.json`：野外地图节点、区域视觉、特效资源表。
- `public/assets/`：运行期静态资源。
- `server/index.mjs`：Express 主入口，默认端口 `5177`。
- `server/game-logic.mjs`：战斗、抽卡、野外概率、进化、升星、学习题库等核心纯逻辑。
- `server/wild-progress.mjs`：野外捕捉进度、每日委托、连锁、奖励。
- `server/routes/star-shop.mjs`：星辉商城接口。
- `server/data/creatures.json`：当前精灵主数据，现有 438 只。
- `server/data/star-shop-sets.json`：星辉装备套装，当前 5 套，每套 9 件装备。
- `server/data/question-bank/`：本地题库 fallback。
- `server/data/db.json`：本地运行用户数据，不提交。

## 静态资源边界

必须保留：

- `public/assets/creatures/`
- `public/assets/items/`
- `public/assets/star-shop/`
- `public/assets/wild/`
- `public/assets/coin-logo/`
- `public/assets/audio/`
- `public/assets/ui/`
- `public/vendor/three.core.min.js`
- `public/vendor/three.module.min.js`

其中 `three.module.min.js` 依赖 `three.core.min.js`，两个都要保留。

## 当前验证状态

已通过的检查：

```bash
node -e "JSON.parse(require('fs').readFileSync('package.json','utf8')); console.log('package.json ok')"
node --check public/app.js
node --check server/index.mjs
node --check server/game-logic.mjs
node --check server/wild-progress.mjs
node --test test/equipment-shop-ui.test.mjs test/wild-progress.test.mjs test/gacha-shop-experience.test.mjs test/core-gameplay-regression.test.mjs
```

相关回归测试结果：29 pass。

当前不干净的地方：

- `npm run check` 仍是旧 Pokemon 资源检查脚本，读取 `public/data/pokemon.json` 和 `public/assets/pokemon/*`，需要改成 Qwish 原创资源检查。
- `npm test` 在当前 Windows 脏工作区会扫到 `backups/` 和 `test/_edge-*` 浏览器缓存而失败；这些目录不应迁移进 Mac 项目。
- 即使在干净工作区，部分旧测试仍有过时预期，例如 120 只精灵、旧 `/api/pokemon` 文本匹配、旧装备接口 503、注册手机号 fixture 不符合当前大陆手机号校验。

MacBook 上建议先跑目标测试，再逐步修正全量测试：

```bash
node --check public/app.js
node --check server/index.mjs
node --check server/game-logic.mjs
node --check server/wild-progress.mjs
node --test test/equipment-shop-ui.test.mjs test/wild-progress.test.mjs test/gacha-shop-experience.test.mjs test/core-gameplay-regression.test.mjs
```

## Git 状态说明

本次 GitHub 上传已经取消：

- 没有推送成功。
- 没有创建 PR。
- 不要推送本地重型备份分支。
- 之前推送失败的核心原因是把 `New_pet/new` 等生成源目录带进提交，Git pack 约 1.5GB。

迁移到 Mac 后如果重新初始化 Git，先确认 `.gitignore` 包含：

```gitignore
node_modules/
dist/
tmp/
.tmp/
logs/
backups/
.superpowers/
spaces/
New_pet/
mp3/
package.zip
test/_*
server/data/db.json
server/data/_probe.txt
server/data/*.bak*
.env
.env.*
!.env.example
certs/
*.pem
*.p12
*.pfx
apiclient_*
```

正式提交前先跑：

```bash
git status --short
git diff --cached --check
```

不要把运行数据、截图、缓存、备份、生成素材源目录提交。
