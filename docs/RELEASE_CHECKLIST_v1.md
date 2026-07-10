# 宠物乐园 v1.0 发布检查清单

> Owner: Tech Lead 陆衡  日期: 2026-05-23  端口: 5177  启动: `start-server.bat`

---

## 1. 发布前必查清单

打勾形式逐项确认，**全部勾选才能发**。

### 1.1 安全（红线，缺一不发）
- [ ] CSRF 中间件已启用（`server/middleware/csrf.js`）
- [ ] 限流中间件已启用（登录 / 注册 / API 写接口）
- [ ] 5xx 错误响应已脱敏（不返回 stack / SQL）
- [ ] `SESSION_SECRET` 非默认值，长度 ≥ 32 随机串
- [ ] `PET_PARADISE_ALLOW_FIRST_ADMIN=0`（或未设置）
- [ ] `PET_PARADISE_ADMIN_PASSWORD` 改为强密码（≥ 16 位，含大小写数字符号）
- [ ] Session cookie：`httpOnly=true` / `sameSite=strict` / `secure=true`（HTTPS 环境）

### 1.2 数据
- [ ] MySQL 连接配置就绪（host / port / user / pass / db），或显式选择 JSON store
- [ ] `server/data/*.json` 已做异地备份，定时快照计划已写入 cron
- [ ] `node server/scripts/seed-admin.mjs` 已运行，admin 可登录
- [ ] 开发期测试账号已清理（query users.json 删 demo*/test*）

### 1.3 测试
- [ ] `node --check` 对所有 `.js` 全绿
- [ ] `npm test` 全绿（含 store 抽象的双实现）
- [ ] e2e（登录 / 答题 / 战斗 / 聊天 / admin）通过
- [ ] 手动 smoke：school 模式 + casual 模式各走一遍完整登录—答题—返回首页

### 1.4 性能
- [ ] 题库 359 materials 首次加载 < 1s，二次走缓存
- [ ] 静态资源开启 gzip / br（Express compression）
- [ ] `public/styles.css` < 200KB（当前需 `ls -la` 复核）
- [ ] `public/app.js` bundle size 已评估（必要时切到 Vite build 产物）

### 1.5 监控
- [ ] error log 文件路径确定，logrotate 配好
- [ ] `/api/client-errors` 接口上线、限流、写入审计
- [ ] `audit_events` 表可被 query（或 audit.json 可读）

### 1.6 UI/UX
- [ ] favicon.ico / favicon.svg 就位
- [ ] PWA `manifest.json` 路径正确、icons 完整、`start_url` 正确
- [ ] 移动端底部 5 Tab（首页 / 学习 / 战斗 / 社交 / 我的）全可点
- [ ] 教师 dashboard 入口在 school 模式登录后可见

---

## 2. 必备 env 变量清单

| 变量名 | 必填 | 默认值 | 用途 | 上线建议值 |
|---|---|---|---|---|
| `PORT` | 否 | `5177` | Express 监听端口 | `5177` |
| `SESSION_SECRET` | **是** | 无（dev 有 fallback） | session 签名 | 32+ 位随机 |
| `DATA_STORE` | 否 | `json` | 存储后端 | `mysql`（推荐）/ `json`（小流量） |
| `MYSQL_HOST` | 条件 | `127.0.0.1` | DB 主机 | 内网地址 |
| `MYSQL_PORT` | 否 | `3306` | DB 端口 | `3306` |
| `MYSQL_USER` | 条件 | `root` | DB 用户 | 专用低权用户 |
| `MYSQL_PASSWORD` | 条件 | 空 | DB 密码 | 强密码 |
| `MYSQL_DATABASE` | 条件 | `pet_paradise` | 库名 | `pet_paradise` |
| `PET_PARADISE_ALLOW_FIRST_ADMIN` | 否 | `0` | 允许首启自动建 admin | **`0`**（关闭） |
| `PET_PARADISE_ADMIN_PASSWORD` | 是 | 无 | seed-admin 用 | 强密码 |
| `NODE_ENV` | 是 | `development` | 运行环境 | `production` |
| `LOG_LEVEL` | 否 | `info` | 日志级别 | `info`（出问题切 `debug`） |

> 条件 = `DATA_STORE=mysql` 时必填。

---

## 3. 部署架构

```mermaid
flowchart LR
  Browser[浏览器/PWA] -->|HTTP 5177| Express[Express Server]
  Express -->|静态文件| Public[public/*]
  Express -->|读题库| QB[server/data/question-bank/*.json]
  Express -->|Store 抽象| StoreAbs{DATA_STORE?}
  StoreAbs -->|json| JsonFiles[server/data/users.json<br/>data.json / chat.json / audit.json]
  StoreAbs -->|mysql| MySQL[(MySQL 8<br/>users / schools / chat_messages<br/>audit_events / app_state)]
```

要点：
- 静态资源由 Express 直接 serve，不走 nginx 也能起。
- 题库为只读 JSON，部署随包发布。
- 关键持久化：`users.json` / `data.json` / `chat.json` / `audit.json`；MySQL 模式下用 snapshot 表 + 渐进 Repository 拆分。

---

## 4. 监控指标

### 4.1 应用层
- 进程存活（pm2 / systemd 拉起）
- `GET /healthz` p50 / p99 响应时间，阈值 p99 < 800ms
- 5xx 错误率，阈值 < 1%

### 4.2 业务层
- 注册数（日/小时）
- DAU、双模式分流比
- 题目正确率（按学科 / 难度切片）
- PK 场次、聊天消息数
- 客户端错误数（`/api/client-errors` 计数）

### 4.3 数据库
- MySQL 活跃连接数（< pool max 的 70%）
- 慢查询日志（> 200ms 关注）
- store-lock 等待时间（JSON store 写锁），阈值 < 50ms

### 4.4 文件系统
- `server/data/*.json` 文件大小日增 < 10MB
- `users.json` > 50MB 时必须切 MySQL
- 磁盘水位 < 80%

---

## 5. 回滚预案

### 5.1 触发回滚的红线
- **p99 latency > 3s**（持续 5 分钟）
- **错误率 > 5%**（任一 5 分钟窗口）
- **客户端 JS 报错暴增**（`/api/client-errors` QPS 涨 10×）
- **DB 写入失败率 > 1%**

### 5.2 回滚步骤（按代价递增）
1. **代码回滚**：`git revert <commit>` → `start-server.bat` 重启，<2 分钟。
2. **存储降级**：把 `DATA_STORE` 从 `mysql` 临时切回 `json`（保证服务可用），后续再排查 DB。
3. **配置回退**：恢复上一版本 `.env`、`SESSION_SECRET` 保持不变以免踢全员下线。
4. **数据库**：本次发布**禁止** destructive migration（drop column / drop table）；只允许加列加表加索引，回滚时保留 schema 兼容，不回滚 DDL。

---

## 6. 已知风险（不阻塞发布、需监控）

- **Service Worker 是 noop 自我注销版**：旧 PWA cache 已清理，但有用户首次访问可能拿到 stale shell；监控 7 天客诉。
- **Vite build 需 `npm install` 后才能产出 bundle**：当前 server 直接 serve raw ESM 也能跑；若性能不达标再切 build 产物。
- **GitHub 未推送**：Anthropic plugin OAuth 失败，需走 PAT 路径手工 push；不影响发布，但灾备恢复依赖本地。
- **sandbox mount 严重过时**：仅开发环境问题，生产部署不受影响。
- **题库错答统计粒度粗**：教师 dashboard 当前仅按学科聚合，单题热力图待 v1.1。

---

## 7. 上线后第一周关注

- **教师 dashboard 数据回灌**：班级首登 24h 内是否能看到学生答题流水。
- **题库错误率分布**：按学科 / 难度排序，定位 top 10 最难题，反馈给题库维护者。
- **双模式分流**：school vs casual 注册比、留存比，验证产品定位。
- **留存**：D1 / D3 / D7 留存曲线，school 模式应 > 60% / 40% / 25%。
- **客户端错误 top 5**：每日扫一遍 `/api/client-errors`，热修补丁周中发一次。

---

## 附：发布日 D-Day Checklist（按时间）

- **T-24h**：env 复核、备份当前 `server/data/`、CI 全绿。
- **T-2h**：seed-admin、smoke test、监控告警通道连通性测试。
- **T-0**：发布、5 分钟观察期、p99/错误率正常即对外公告。
- **T+1h**：第一次健康巡检。
- **T+24h**：发首日数据简报（注册 / DAU / 错误 top5）。
