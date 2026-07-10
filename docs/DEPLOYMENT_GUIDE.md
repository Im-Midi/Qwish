# Pet Paradise 部署指南

版本：v1.5 (2026-05-24)
适用范围：本地 Windows / Linux 服务器 / Docker 三种部署形态
维护人：陆衡（Tech Lead）

---

## 0. 概览

Pet Paradise 是一个 **local-first** 的 Node.js 单体应用：
- 单一入口：`server/index.mjs`（Express 4 + express-session）
- 默认数据存储：JSON 文件（`server/data/db.json`）
- 可选数据存储：MySQL 8（`DATA_STORE=mysql`，仅用于学校多租户/题库扩容场景）
- 前端：静态 ESM，零构建（vite 仅作为开发期 dev server，生产不需要）
- **运行时无外部 API 依赖**，离线可运行

可部署形态对照：

| 部署形态 | 适用场景 | 复杂度 | 当前状态 |
|---|---|---|---|
| 本地 Windows | NG 个人机器 / 单机演示 | 低 | 当前默认 |
| Linux 服务器 | 学校 / 工作室托管 | 中 | 推荐生产 |
| Docker | 多副本 / CI / 易迁移 | 中 | 备选 |

---

## 1. 本地 Windows 部署（NG 当前使用方式）

### 1.1 依赖

| 软件 | 版本要求 | 验证命令 |
|---|---|---|
| Node.js | **22.0.0 及以上**（LTS） | `node -v` |
| npm | 随 Node 自带（10+） | `npm -v` |
| 操作系统 | Windows 10 / 11 | — |

> Node 18 也能跑，但 v1.5 战斗逻辑用到 `structuredClone` 的部分边界行为，建议升到 22。

### 1.2 一次性安装

```cmd
cd D:\pet-paradise\pet-paradise
npm install
```

依赖很轻：`express` / `express-session` / `cookie-parser` / `bcryptjs` / `mysql2`（用不到也无害）/ `three`（前端用，运行时不加载）。安装时长 30s-2min。

### 1.3 启动（NG 双击方式）

双击 `D:\pet-paradise\start-server.bat`，内容已设置好 dev 用的 SESSION_SECRET 和 `PET_PARADISE_ALLOW_FIRST_ADMIN=1`：

```bat
@echo off
cd /d "D:\pet-paradise\pet-paradise"
set SESSION_SECRET=dev-session-secret-32-chars-for-local-development-only
set PET_PARADISE_ALLOW_FIRST_ADMIN=1
echo Starting Pet Paradise server...
echo Browser: http://localhost:5177
node server/index.mjs
pause >nul
```

启动成功标志（控制台）：

```
[server] listening on http://localhost:5177
```

浏览器访问 `http://localhost:5177` 即可。**关闭黑窗口 = 停服**。

### 1.4 端口

默认 `5177`。如需改：`set PORT=8080` 加在 bat 第 3 行之后。

### 1.5 首次启动 checklist

1. **种 admin 账号**：在 `pet-paradise` 目录下运行
   ```cmd
   set PET_PARADISE_ADMIN_PASSWORD=你的强密码
   npm run seed:admin
   ```
   会在 `server/data/db.json` 写入 `username=admin` 的管理员账号。
2. **确认 5177 端口未被占用**：`netstat -ano | findstr :5177`，有结果就要先杀进程或换端口。
3. **Windows Defender 防火墙**：首次启动会弹出"允许网络访问"，勾选"专用网络"即可（公用网络勿勾，除非要让局域网他人访问）。
4. **SESSION_SECRET 强度**：dev 用 bat 里的值即可；如果暴露给他人/局域网/外网，必须改成 32+ 随机字符串。

---

## 2. Linux 服务器部署

### 2.1 环境准备（Ubuntu 22.04 / 24.04）

```bash
# 1. Node 22 LTS（用 NodeSource 源比 apt 自带版本新）
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt update
sudo apt install -y nodejs git

# 2. 验证
node -v   # v22.x.x
npm -v    # 10.x.x
```

### 2.2 部署代码

```bash
# 假设部署到 /opt/pet-paradise
sudo mkdir -p /opt/pet-paradise
sudo chown $USER:$USER /opt/pet-paradise

# 方式 A：git clone（推荐）
cd /opt
git clone <仓库地址> pet-paradise

# 方式 B：从 NG 本机拷打包
# 本地：rsync -avz --exclude=node_modules ./pet-paradise/ user@server:/opt/pet-paradise/

cd /opt/pet-paradise
npm install --omit=dev   # 生产不装 vite
```

### 2.3 配置环境变量

新建 `/opt/pet-paradise/.env.production`（不要提交到 git）：

```bash
NODE_ENV=production
PORT=5177
SESSION_SECRET=<openssl rand -hex 32 生成的 64 字符串>
PET_PARADISE_ADMIN_PASSWORD=<强密码>
# v1.5 战斗灰度开关，正式开放再设 1
PET_PARADISE_V15_BATTLE=0
# 数据目录（默认 server/data，单独挂盘时改）
# PET_PARADISE_DATA_DIR=/var/lib/pet-paradise
```

权限锁紧：`chmod 600 .env.production`

首次启动前种 admin：

```bash
cd /opt/pet-paradise
set -a; source .env.production; set +a
npm run seed:admin
```

### 2.4 systemd 服务

创建 `/etc/systemd/system/pet-paradise.service`：

```ini
[Unit]
Description=Pet Paradise Node Server
After=network.target

[Service]
Type=simple
User=www-data
Group=www-data
WorkingDirectory=/opt/pet-paradise
EnvironmentFile=/opt/pet-paradise/.env.production
ExecStart=/usr/bin/node server/index.mjs
Restart=on-failure
RestartSec=5
StandardOutput=append:/var/log/pet-paradise/server.log
StandardError=append:/var/log/pet-paradise/server.err.log
# 安全加固
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ReadWritePaths=/opt/pet-paradise/server/data /var/log/pet-paradise

[Install]
WantedBy=multi-user.target
```

启用：

```bash
sudo mkdir -p /var/log/pet-paradise
sudo chown www-data:www-data /var/log/pet-paradise /opt/pet-paradise/server/data
sudo systemctl daemon-reload
sudo systemctl enable --now pet-paradise
sudo systemctl status pet-paradise
```

### 2.5 nginx 反代 + HTTPS

`/etc/nginx/sites-available/pet-paradise.conf`：

```nginx
server {
    listen 80;
    server_name pet.example.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name pet.example.com;

    ssl_certificate     /etc/letsencrypt/live/pet.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/pet.example.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;

    # 静态资源直出（可选优化，省一跳）
    location ~* \.(png|gif|ogg|webp|svg|js|css|woff2)$ {
        root /opt/pet-paradise/public;
        try_files $uri @app;
        expires 7d;
    }

    location @app {
        proxy_pass http://127.0.0.1:5177;
    }

    location / {
        proxy_pass http://127.0.0.1:5177;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $http_x_forwarded_proto;
        proxy_read_timeout 60s;
    }

    client_max_body_size 5m;
}
```

启用：

```bash
sudo ln -s /etc/nginx/sites-available/pet-paradise.conf /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
# 申请证书
sudo certbot --nginx -d pet.example.com
```

> **重要**：server/index.mjs 里 cookie 在 `NODE_ENV=production` 时强制 `secure: true`，所以必须走 HTTPS，否则用户登不上。

### 2.6 防火墙

```bash
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
# 不要把 5177 暴露到公网
sudo ufw enable
```

---

## 3. Docker 部署

### 3.1 Dockerfile

放在 `pet-paradise/Dockerfile`：

```dockerfile
FROM node:22-alpine AS base
WORKDIR /app

# 1) 先装依赖（利用缓存）
COPY package.json package-lock.json* ./
RUN npm install --omit=dev && npm cache clean --force

# 2) 拷源码
COPY . .

# 3) 运行期目录
RUN mkdir -p /app/server/data && chown -R node:node /app

ENV NODE_ENV=production
ENV PORT=5177
EXPOSE 5177

USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:5177/api/health || exit 1

CMD ["node", "server/index.mjs"]
```

构建：

```bash
docker build -t pet-paradise:v1.5 .
```

### 3.2 docker-compose.yml

```yaml
version: "3.9"

services:
  app:
    image: pet-paradise:v1.5
    build: .
    restart: unless-stopped
    ports:
      - "5177:5177"
    environment:
      NODE_ENV: production
      PORT: 5177
      SESSION_SECRET: ${SESSION_SECRET}
      PET_PARADISE_ADMIN_PASSWORD: ${PET_PARADISE_ADMIN_PASSWORD}
      PET_PARADISE_V15_BATTLE: "0"
      # 切 mysql 时取消注释下面这块
      # DATA_STORE: mysql
      # MYSQL_HOST: mysql
      # MYSQL_PORT: "3306"
      # MYSQL_USER: pet_paradise
      # MYSQL_PASSWORD: ${MYSQL_PASSWORD}
      # MYSQL_DATABASE: pet_paradise
    volumes:
      # 持久化 db.json 和题库
      - ./data:/app/server/data
    depends_on:
      - mysql

  mysql:
    image: mysql:8.0
    restart: unless-stopped
    profiles: ["mysql"]   # 不指定 profile 时不启用
    environment:
      MYSQL_ROOT_PASSWORD: ${MYSQL_ROOT_PASSWORD}
      MYSQL_DATABASE: pet_paradise
      MYSQL_USER: pet_paradise
      MYSQL_PASSWORD: ${MYSQL_PASSWORD}
    volumes:
      - mysql-data:/var/lib/mysql
    ports:
      - "3306:3306"

volumes:
  mysql-data:
```

`.env` 同目录：

```
SESSION_SECRET=<openssl rand -hex 32>
PET_PARADISE_ADMIN_PASSWORD=<强密码>
MYSQL_ROOT_PASSWORD=<强密码>
MYSQL_PASSWORD=<强密码>
```

启动：

```bash
# 纯 JSON 存储（推荐起步）
docker compose up -d app

# 带 MySQL
docker compose --profile mysql up -d
docker compose exec app npm run mysql:setup
docker compose exec app npm run mysql:migrate:db   # 把 db.json 迁过去
```

健康检查：`docker compose ps`，STATUS 列应显示 `healthy`。

---

## 4. 环境变量完整清单

> 抽自 `server/index.mjs` 和 `server/store/*.mjs` 的 `process.env` 引用。

### 4.1 必填

| 变量名 | 说明 | 示例 |
|---|---|---|
| `SESSION_SECRET` | express-session 签名密钥，**必须 32+ 字符**，缺失则启动报错 | `openssl rand -hex 32` 输出 |

### 4.2 强烈建议设置

| 变量名 | 默认值 | 说明 |
|---|---|---|
| `NODE_ENV` | （空） | 生产必须设为 `production`，否则 cookie secure 不开 |
| `PET_PARADISE_ADMIN_PASSWORD` | （空） | `seed-admin` 脚本读这个；不设置时第一次启动会拒绝创建 admin |
| `PORT` | 5177 | HTTP 监听端口 |

### 4.3 数据存储

| 变量名 | 默认值 | 说明 |
|---|---|---|
| `DATA_STORE` | `json` | 设为 `mysql` 切换到 MySQL 存储 |
| `PET_PARADISE_DATA_DIR` | `server/data` | JSON 存储数据目录 |
| `PET_PARADISE_DB_FILE` | `<DATA_DIR>/db.json` | db.json 全路径，可指向外挂盘 |
| `PET_PARADISE_DISABLE_STORE_LOCK` | `0` | 设 `1` 跳过文件锁（**仅诊断用**，并发写会损坏 db.json） |
| `MYSQL_HOST` | `127.0.0.1` | MySQL host |
| `MYSQL_PORT` | `3306` | MySQL port |
| `MYSQL_USER` | `pet_paradise` | MySQL 用户 |
| `MYSQL_PASSWORD` | `pet_paradise_dev` | MySQL 密码（生产**必改**） |
| `MYSQL_DATABASE` | `pet_paradise_dev` | MySQL 库名 |

### 4.4 题库 / 学习路径

| 变量名 | 默认值 | 说明 |
|---|---|---|
| `PET_PARADISE_QUESTION_BANK_DIR` | `server/data/question-bank` | 题库 JSON 目录 |
| `PET_PARADISE_LEARNING_PATH_DIR` | `server/data/learning-paths` | 学习路径 JSON 目录 |
| `QUESTION_TARGET_PER_SUBJECT` | `1000` | 迁移脚本目标每科题数 |

### 4.5 灰度 / 开关

| 变量名 | 默认值 | 说明 |
|---|---|---|
| `PET_PARADISE_V15_BATTLE` | `0` | v1.5 战斗系统开关；上线初期建议 `0` |
| `PET_PARADISE_DISABLE_LOSS_PENALTY` | `0` | 野外战败惩罚开关；运营调试用 |
| `PET_PARADISE_DISABLE_MODE_GATING` | `0` | 双模式（家庭/学校）门控，QA 用 |
| `PET_PARADISE_ALLOW_FIRST_ADMIN` | `0` | 设 `1` 允许首次启动通过 API 创建第一个 admin（已 seed 后建议关掉） |

### 4.6 测试 / 开发专用（生产勿设）

| 变量名 | 说明 |
|---|---|
| `PET_PARADISE_DISABLE_RATELIMIT=1` | 关掉速率限制（仅 test） |
| `PET_PARADISE_DISABLE_CSRF=1` | 关掉 CSRF（仅 test） |
| `PET_PARADISE_DRY_RUN=1` | 迁移脚本 dry-run |

---

## 5. 首次启动通用 checklist

每种部署形态首启都要走一遍：

- [ ] Node.js 版本 >= 22（`node -v`）
- [ ] `npm install` 0 error 完成
- [ ] `SESSION_SECRET` 已设置，且长度 >= 32
- [ ] `PET_PARADISE_ADMIN_PASSWORD` 已设置
- [ ] 已运行 `npm run seed:admin`，db.json / mysql 里能查到 admin
- [ ] 目标端口未被占用：`netstat -ano | findstr :5177` (Win) / `ss -tlnp | grep 5177` (Linux)
- [ ] 防火墙规则到位（仅 80/443 对外，5177 不直接暴露）
- [ ] 生产部署：`NODE_ENV=production` + HTTPS 证书就位
- [ ] 健康检查通过：`curl http://127.0.0.1:5177/api/health` 返回 `{"status":"ok",...}`
- [ ] 用 admin 账号能登录 `/admin.html` 后台
- [ ] 浏览器无痕窗口走一遍注册 → 开新手球 → 进战斗，确认基本闭环

完成以上 = 部署可放给小流量真实用户。

---

## 附录 A：目录结构速查

```
pet-paradise/
├── server/
│   ├── index.mjs          # 入口
│   ├── game-logic.mjs
│   ├── store/             # JSON / MySQL 抽象层
│   └── data/
│       ├── db.json        # 默认数据库文件（备份重点）
│       ├── question-bank/
│       └── learning-paths/
├── public/                # 前端静态资源
├── scripts/               # seed-admin / mysql 迁移等
├── docs/                  # ADR / 运营文档（本文件）
└── package.json
```

## 附录 B：相关文档

- `docs/RELEASE_CHECKLIST_v1_FINAL.md` — 上线前验收
- `docs/OPERATIONS_RUNBOOK.md` — 日常运维（启停 / 故障）
- `docs/LESSONS_LEARNED_WINDOWS_DEV.md` — Windows 开发踩坑
- `docs/ETL_JSON_TO_MYSQL.md` — JSON→MySQL 迁移
