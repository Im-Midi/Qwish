# 腾讯云轻量服务器部署 · 校园宠物-Qwish · v1.4.36（2026-05-27）

> NG 服务器：腾讯云轻量 124.220.25.160
> 总耗时：30 分钟（不算备案时间）
> PM 张策手册 · 每步可独立 Verify

---

## 前置准备（你做 5 分钟）

### A. 选系统镜像

腾讯云控制台 → 你的轻量服务器 → 重装系统 → 选 **Ubuntu 22.04 LTS**（推荐，本手册基于此）

### B. 设 root 密码

控制台 → 重置密码 → 设强密码（你记牢）

### C. 开放端口

防火墙 → 添加规则：
- TCP 22（SSH）— 默认开了
- TCP 80（HTTP）— 必加
- TCP 443（HTTPS）— 必加
- TCP 5177（Node 端口）— 测试用，正式后用 nginx 反代可关

---

## 一、SSH 登录服务器（1 分钟）

Windows 打开 PowerShell 或 cmd：

```cmd
ssh root@124.220.25.160
```

输你刚才设的 root 密码 → 进入服务器命令行。

---

## 二、装基础环境（10 分钟，一行命令）

把下面这一大段**整段粘贴**到服务器命令行（root 用户）：

```bash
# 1. 更新系统
apt update && apt upgrade -y

# 2. 装 Node.js 22（NodeSource 官方源）
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt install -y nodejs

# 3. 装 MySQL 8.0
apt install -y mysql-server

# 4. 装 Redis（可选，用于 DeepSeek dailyCallCount）
apt install -y redis-server

# 5. 装 nginx
apt install -y nginx

# 6. 装 PM2（Node 进程守护）
npm install -g pm2

# 7. 装 git
apt install -y git

# 8. Verify
node -v       # 应输出 v22.x.x
npm -v        # 应输出 10.x.x
mysql --version
nginx -v
pm2 -v
```

---

## 三、克隆项目（2 分钟）

```bash
cd /opt
git clone <你的 git 仓库 URL> qwish
# 如果你没有 git 仓库：
# Windows 用 scp 推送
#   scp -r D:\pet-paradise\pet-paradise root@124.220.25.160:/opt/qwish

cd /opt/qwish

# 装 npm 依赖
npm install
```

---

## 四、配 MySQL（5 分钟）

```bash
# 1. 启动 MySQL
systemctl start mysql
systemctl enable mysql

# 2. 创建数据库 + 用户
mysql -u root <<'SQL'
CREATE DATABASE IF NOT EXISTS pet_paradise_prod CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'pet_paradise'@'localhost' IDENTIFIED BY '你的强密码改这里';
GRANT ALL PRIVILEGES ON pet_paradise_prod.* TO 'pet_paradise'@'localhost';
FLUSH PRIVILEGES;
SQL

# 3. 跑 schema 初始化
node server/scripts/setup-mysql.mjs
```

---

## 五、配 .env（3 分钟）

```bash
cd /opt/qwish
cp .env.example .env
nano .env
```

最少改这 6 处（其他保留默认）：

```ini
DATA_STORE=mysql
MYSQL_HOST=127.0.0.1
MYSQL_USER=pet_paradise
MYSQL_PASSWORD=你刚才设的强密码
MYSQL_DATABASE=pet_paradise_prod
SESSION_SECRET=随便一串长字符串_至少32位_确保唯一
```

保存退出（Ctrl+O 回车 → Ctrl+X）。

支付宝/微信 .env（沙箱）填 v1.4.33-34 已确认的那套（你 Windows 本地 .env 整段 scp 过来或重新粘）。

---

## 六、跑迁移 + 启动（2 分钟）

```bash
# 跑 v1.4 数据迁移（meta 19 字段 + 7 表持久化）
node server/scripts/migrate-meta-to-tables.mjs

# verify dead DDL
npm run verify:dead-ddl
# 应见：全 OK，无 dead DDL

# verify 7 表持久化
node server/scripts/verify-v14-persistence.mjs

# 用 PM2 启动 server（守护进程，崩了自动重启）
pm2 start npm --name qwish -- start
pm2 save
pm2 startup
# 执行最后输出的那行（让 PM2 开机自启）

# verify server 跑起来
curl http://localhost:5177/api/payment/alipay/_health
```

---

## 七、配 nginx 反代 + 域名（10 分钟）

### A. 你先去备案（**国内法规必须**，10-20 天）

腾讯云 → 备案 → 提交身份证 + 用途说明（教育） + 服务器 IP。等 10-20 天通过。

### B. 备案通过后，配 nginx

`nano /etc/nginx/sites-available/qwish.conf`：

```nginx
server {
    listen 80;
    server_name qwish.com www.qwish.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name qwish.com www.qwish.com;

    ssl_certificate /etc/letsencrypt/live/qwish.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/qwish.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;

    client_max_body_size 20m;

    location / {
        proxy_pass http://127.0.0.1:5177;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_read_timeout 90;
    }
}
```

```bash
ln -s /etc/nginx/sites-available/qwish.conf /etc/nginx/sites-enabled/
nginx -t  # 测语法
systemctl reload nginx
```

### C. 装免费 HTTPS（Let's Encrypt certbot）

```bash
apt install -y certbot python3-certbot-nginx
certbot --nginx -d qwish.com -d www.qwish.com --non-interactive --agree-tos --email 你的邮箱@xxx.com
```

自动配 HTTPS + 90 天自动续期。

---

## 八、备案下来前临时方案（用 IP 直连）

不等备案就想测试，可以临时**直接 IP 访问**（无 HTTPS，仅测试 → 微信支付**生产不可用**，支付宝沙箱可用）：

```bash
# 防火墙临时开 5177
ufw allow 5177
```

浏览器访问 `http://124.220.25.160:5177` 就能看到 Qwish（如果腾讯云防火墙也开了）。

**这条路只能跑支付宝沙箱**，不能开微信生产支付（微信硬要 https + 备案域名）。

---

## 九、Verify checklist

| 项 | 命令 / 检查 | 期望 |
|---|---|---|
| Node 跑起来 | `pm2 status` | qwish 状态 online |
| MySQL 持久化 | `npm run verify:dead-ddl` | 10 DDL 全 OK |
| 7 表数据 | `node server/scripts/verify-v14-persistence.mjs` | 所有表 hydrate OK |
| 健康检查 | `curl http://localhost:5177/api/payment/alipay/_health` | enabled:true |
| 防火墙 | `ufw status` | 80/443 active |
| nginx | `nginx -t && systemctl status nginx` | active |
| HTTPS | `curl -I https://qwish.com` | 200 OK |
| pm2 开机自启 | reboot → `pm2 status` | qwish 自动起来 |

---

## 十、上线后真支付切换

`.env` 改 4 处（拿到生产凭证后）：

```ini
ALIPAY_GATEWAY=https://openapi.alipay.com/gateway.do      # 沙箱 → 生产
ALIPAY_NOTIFY_URL=https://qwish.com/api/payment/callback/alipay
ALIPAY_RETURN_URL=https://qwish.com/membership

WECHAT_PAY_NOTIFY_URL=https://qwish.com/api/payment/callback/wechat
```

重启 `pm2 restart qwish`。

---

## NG 操作 SOP（如果你只想 SSH 上去跑一行）

```bash
# 上服务器后跑这一段就完事（前提：项目代码已经 scp 到 /opt/qwish）
cd /opt/qwish
bash docs/deploy.sh    # 这个脚本要写，本手册先列步骤
```

`deploy.sh` 我下一轮派陆衡写真一键脚本。本轮你按上面 1-9 节走，10 分钟搞完。

---

## 常见问题

| 问题 | 排查 |
|---|---|
| ssh 连不上 | 腾讯云控制台 → 安全组 → 开放 22 端口 |
| node v22 装不上 | 用 nvm：`curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.7/install.sh \| bash` |
| MySQL 拒绝连接 | `systemctl status mysql` 看是否 active；`mysql -u root` 试登录 |
| 5177 端口被占 | `lsof -i:5177` 看哪个进程；`kill -9 PID` |
| 支付宝回调收不到 | nginx 是否真转发；HTTPS 证书是否有效；防火墙 443 是否开 |
| 备案没下来想真测 | 沙箱 + ngrok 临时跑，等备案下来切真域名 |

---

## 给 PM（我）反馈点

每跑完一节给我说一声"第 X 节 OK"，有错把 console 输出贴给我。10 分钟内你应该能跑到第 6 节。
