# 腾讯云 + 宝塔面板部署 · 校园宠物-Qwish · v1.4.36（2026-05-27）

> NG 服务器：腾讯云轻量 124.220.25.160 + 宝塔面板（aaPanel/BT）
> 总耗时：30 分钟（不算备案）
> 全程**宝塔 Web UI 操作**，不需要命令行（除两条 npm install）

---

## 一、登录宝塔（1 分钟）

腾讯云控制台 → 你的轻量服务器 → 防火墙 → **开放端口 8888**（宝塔默认面板端口，如果你装宝塔时改了端口就开那个）

浏览器：`http://124.220.25.160:8888`（或你装宝塔时改的端口）

输宝塔账号密码登录。

**找不到登录入口/密码？** SSH 进服务器跑：
```bash
bt default      # 显示面板地址 + 账号
```

---

## 二、宝塔软件商店装基础环境（10 分钟）

宝塔 → 左侧 **软件商店** → 搜索并一键安装：

| 软件 | 版本 | 用途 |
|---|---|---|
| **Nginx** | 1.24 / 1.26 | 反代 + HTTPS |
| **MySQL** | **5.7.40 或 8.0** | 数据库（5.7.40 完全兼容 — JSON 列 5.7.8+ 就支持，项目不用 8.0 才有的 JSON_TABLE/CTE/Window）|
| **Redis** | 7.x | DeepSeek dailyCallCount（可选）|
| **PM2 管理器** | 最新 | Node 进程守护 |
| **Node 版本管理** | 最新 | 装 Node 22 |

装完后 **PM2 管理器 → 设置 → Node 版本管理 → 安装 Node 22.x.x → 设为默认**。

---

## 三、宝塔数据库（5 分钟）

宝塔 → **数据库 → 添加数据库**：

| 字段 | 值 |
|---|---|
| 数据库名 | `pet_paradise_prod` |
| 用户名 | `pet_paradise` |
| 密码 | 点"随机生成"按钮 → **复制保存这个密码**（后面 .env 要用） |
| 访问权限 | 本地服务器 |
| 字符集 | utf8mb4 |

确认创建。

---

## 四、上传项目代码（3 分钟）

**方法 A：git clone（推荐）**

宝塔 → **终端**（左下角） → 跑：
```bash
cd /www
git clone <你的 git 仓库 URL> qwish
# 如果代码不在 git，跳到方法 B
```

**方法 B：文件管理上传（无 git）**

1. Windows 把整个 `D:\pet-paradise\pet-paradise` 文件夹用 7-zip 压缩成 zip
2. 宝塔 → **文件** → 进入 `/www/` → 上传 zip → 解压
3. 把解压目录重命名为 `qwish`

最终路径应为 `/www/qwish/`，内含 `server/` `public/` `package.json` 等。

---

## 五、装 npm 依赖（2 分钟，唯一一次命令行）

宝塔 → **终端**：
```bash
cd /www/qwish
npm install --registry=https://registry.npmmirror.com
```

国内淘宝镜像加速，1-2 分钟装完。

---

## 六、宝塔配 .env（5 分钟）

宝塔 → **文件** → 进入 `/www/qwish/` → 复制 `.env.example` → 重命名为 `.env` → 双击编辑：

最少改这 6 处：

```ini
DATA_STORE=mysql
MYSQL_HOST=127.0.0.1
MYSQL_USER=pet_paradise
MYSQL_PASSWORD=刚才宝塔生成的密码（步骤三复制的）
MYSQL_DATABASE=pet_paradise_prod
SESSION_SECRET=随便长字符串32位以上_确保唯一
```

支付宝沙箱（你本地跑通的那套）也粘进来：

```ini
ALIPAY_ENABLED=true
ALIPAY_APP_ID=9021000164617578
ALIPAY_PID=2088721101773577
ALIPAY_APP_PRIVATE_KEY=（你本地填的应用私钥整段）
ALIPAY_PUBLIC_KEY=（你本地填的支付宝公钥整段）
ALIPAY_GATEWAY=https://openapi-sandbox.dl.alipaydev.com/gateway.do
ALIPAY_NOTIFY_URL=http://124.220.25.160:5177/api/payment/callback/alipay
ALIPAY_RETURN_URL=http://124.220.25.160:5177/
```

保存。

---

## 七、初始化数据库 schema（2 分钟）

宝塔 → 终端：
```bash
cd /www/qwish
node server/scripts/setup-mysql.mjs
node server/scripts/migrate-meta-to-tables.mjs
npm run verify:dead-ddl
node server/scripts/verify-v14-persistence.mjs
```

应该全 OK。

---

## 八、PM2 守护 Node 进程（3 分钟）

宝塔 → **PM2 管理器** → 添加项目：

| 字段 | 值 |
|---|---|
| 项目名称 | `qwish` |
| 运行目录 | `/www/qwish` |
| 启动文件 | `server/index.mjs`（或 `node_modules/.bin/...` — 简单走 npm 看下面） |
| 启动方式 | `npm start` |
| Node 版本 | 22.x.x |
| 启动用户 | root |

提交 → 启动 → 看到 status 'online' 即成功。

宝塔 → **PM2 管理器 → 项目列表 → 启用开机启动**。

---

## 九、宝塔配网站 + 反向代理 + 域名（10 分钟，等备案）

### A. 备案（**国内法规必须**，10-20 天）

腾讯云控制台 → **备案** → 提交身份证 + 用途（教育）+ 你买的域名。等审核。

### B. 备案过了再做这一步

宝塔 → **网站 → 添加站点**：

| 字段 | 值 |
|---|---|
| 域名 | `qwish.com` `www.qwish.com`（你买的） |
| 根目录 | 不重要（反代用） |
| PHP 版本 | 纯静态/不选（Node 项目） |
| 数据库 | 不创建 |

确认。

进入站点 → **反向代理** → 添加：
- 代理名称：`qwish-node`
- 目标 URL：`http://127.0.0.1:5177`
- 发送域名：`$host`

提交。

### C. 装 SSL 证书

站点 → **SSL → Let's Encrypt** → 勾域名 → 申请。自动 90 天续期。

→ 强制 HTTPS 打勾。

---

## 十、备案没下来前的临时方案（IP 直访）

防火墙开 5177 端口（宝塔 → 安全 → 防火墙），浏览器访问：

```
http://124.220.25.160:5177
```

直接访问 Qwish。**沙箱支付宝可用** + 支付宝异步通知能回到这个 IP（沙箱不要求 HTTPS）。

微信支付**生产**不能用（微信要求 HTTPS 备案域名）。

---

## 十一、Verify checklist

| 项 | 操作 | 期望 |
|---|---|---|
| 宝塔面板可访问 | `http://124.220.25.160:8888` | 登录页 |
| MySQL 跑起来 | 宝塔 → 数据库 | pet_paradise_prod 列表 |
| Node 跑起来 | 宝塔 PM2 管理器 | qwish status online |
| API 通 | 浏览器 `http://124.220.25.160:5177/api/payment/alipay/_health` | 返 enabled:true JSON |
| 用户端可访问 | 浏览器 `http://124.220.25.160:5177` | Qwish 登录页 |
| HTTPS（备案后）| `https://qwish.com` | 200 OK |

---

## 十二、上线后真支付切换

`.env` 改 4 处（拿到生产凭证后）→ 宝塔 PM2 重启 qwish：

```ini
ALIPAY_GATEWAY=https://openapi.alipay.com/gateway.do
ALIPAY_NOTIFY_URL=https://qwish.com/api/payment/callback/alipay
ALIPAY_RETURN_URL=https://qwish.com/
WECHAT_PAY_NOTIFY_URL=https://qwish.com/api/payment/callback/wechat
```

宝塔 PM2 → 项目列表 → qwish → **重启**。

---

## 常见问题

| 问题 | 排查 |
|---|---|
| 宝塔登录不上 | 腾讯云防火墙是否开 8888；SSH 进服务器 `bt 14` 重置密码 |
| 软件商店装不上 | 宝塔 → 系统加固 → 启用 root SSH 临时关；或换 LNMP 一键脚本 |
| PM2 项目起不来 | PM2 管理器 → 项目日志 看错误；多半是 .env 配置错 / MySQL 拒绝连接 |
| 支付宝回调 404 | nginx 反代是否真转发；防火墙 5177/443 |
| 备案没下来想真测 | 走第十节临时方案（IP 直访） |
| Redis 没装 | 不影响 server 启动，DeepSeek dailyCallCount 走内存兜底 |

---

## 给 PM 反馈点

跑完每一节 say "第 X 节 OK"，有错截图终端贴给我。

宝塔图形化大部分步骤鼠标点点就好，**只有第五、第七节需要命令行**（npm install + 4 条 node script），其他全 UI 操作。

---

PM 张策 v1.4.36 宝塔版手册完。
