# Pet Paradise Team Handoff — Dynamic Frontend, MySQL, GitHub

## Decision Update

用户已明确放开原先“静态前端 + db.json”的方向，新的项目方向是：

1. 前端可以使用动态页面和 Three.js，但仍要保持本地资源优先，不允许运行时 CDN/远程 API。
2. 后端数据逐步迁移到本地 MySQL 服务，保留测试可控性。
3. 项目开始接入 GitHub，准备上传和 CI。

## Frontend Lane — Three.js / Dynamic App Shell

### 当前已落地

- 安装 `three`。
- 将 Three.js 模块复制到本地：`public/vendor/three.module.min.js`。
- `public/app.js` 从本地 vendor import，不依赖 CDN。
- 首页新增 `#threePetStage`，用 Three.js 渲染轻量动态精灵球/像素乐园舞台。
- `public/styles.css` 增加 `.three-pet-stage` 样式。
- 增加前端安全测试：确认 Three.js 使用本地文件、没有运行时 CDN。

### 下一步任务

1. 把 Three.js 舞台升级为可复用模块：`public/three-stage.js`。
2. 在野外捕捉页加入动态草地/遭遇镜头，但仍显示本地 GIF sprite。
3. 在 PK 页加入回合制镜头切换、技能命中特效、属性克制色彩反馈。
4. 对 `prefers-reduced-motion` 保持降级；移动端默认低功耗渲染。
5. 禁止引入 CDN import、远程纹理、运行时 API 素材下载。

### 验收

```bash
node --check public/app.js
npm test
npm run check
```

并确认浏览器 Network 不出现 CDN/远程素材请求。

## Backend Lane — MySQL Migration

### 当前已落地

- 已通过 Homebrew 安装并启动本地 MySQL：`mysql 9.6.0`。
- 已创建本地数据库：`pet_paradise_dev`。
- 已创建本地测试用户：`pet_paradise` / `pet_paradise_dev`。
- 安装 `mysql2`。
- 新增 `server/mysql-schema.sql`。
- 新增 `scripts/setup-mysql.mjs`。
- 新增 npm script：`npm run mysql:setup`。

### 迁移策略

不要一次性硬切所有 `db.json` 读写。建议两阶段：

1. **兼容阶段**：抽象 `server/store.mjs`，默认 JSON，`DATA_STORE=mysql` 时启用 MySQL。
2. **迁移阶段**：把用户、校园、聊天、audit 先落 MySQL；题库/学习路径仍保留本地 JSON 配置文件。
3. **稳定阶段**：测试覆盖 MySQL store，与现有 API 行为保持一致。

### 建议表职责

- `users`：用户核心 + profile/learning/pokemon/bag JSON 字段。
- `schools`：校园、邀请码、启停状态。
- `chat_messages`：世界/校园聊天。
- `audit_events`：后台操作/捕捉/战斗审计。
- `app_state`：next id 等序列状态。

### 下一阶段正规化方案

详见 `docs/DB_NORMALIZATION_REPOSITORY_PLAN_2026-05-21.md`：优先拆分 `users.pokemon` / `users.bag` / `users.pokedex` / `users.learning`，以 Repository + JSON fallback 方式逐步替代 MySQL snapshot store。

### 验收

```bash
brew services list | grep mysql
mysqladmin ping -u root
npm run mysql:setup
DATA_STORE=mysql npm test
```

`DATA_STORE=mysql npm test` 需要在后端 store 抽象完成后启用。

## GitHub Lane

### 当前已准备

- `gh` 已安装，但尚未登录。
- 当前项目目录还不是 git repo。
- 已新增 GitHub Actions CI：`.github/workflows/ci.yml`。
- `.gitignore` 已忽略 `node_modules/` 和 `server/data/*.json`，避免上传本地 db。

### 上传前必须确认

1. GitHub 仓库名：建议 `pet-paradise`。
2. 可见性：public 还是 private。
3. 使用个人账号还是组织。
4. 是否允许我执行首次 git commit 并 push。

### 推荐上传命令（登录后执行）

```bash
gh auth login --hostname github.com --git-protocol https --web
cd /Users/ng/pet-paradise
git init -b main
git add .
git commit -m "feat: initialize pet paradise"
gh repo create pet-paradise --private --source . --push
```

如果要 public，把 `--private` 改为 `--public`。

## Local Test Admin

本地测试管理员账户通过脚本生成，避免把真实 `server/data/db.json` 上传到 GitHub：

```bash
npm run seed:admin
```

默认账号：`admin`
默认密码：`admin`

可用环境变量覆盖：

```bash
PET_PARADISE_ADMIN_USERNAME=admin PET_PARADISE_ADMIN_PASSWORD=admin npm run seed:admin
```

## Quality Gates

每次合并前执行：

```bash
npm test
npm run check
node --check server/index.mjs
node --check server/game-logic.mjs
node --check public/app.js
npm run mysql:setup
npm run seed:admin
```
