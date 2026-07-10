# 宠物乐园 v1.0 发布清单 FINAL（v3）

> 作者：Tech Lead 陆衡
> 日期：2026-05-23
> 状态：发布前最终版（v3），合并自 `RELEASE_CHECKLIST_v1.md` + 新增功能
> 上一版：`RELEASE_CHECKLIST_v1.md`

---

## 0. 本版相对 v2 的变更摘要

本次发布功能集相对原 v1.0 规划已显著扩张，原本规划在 v1.1 的 3 套教育向 dashboard
全部提前到 v1.0 落地。本清单合并了所有新增功能的发布门槛。

---

## 1. v1.0 实际交付功能盘点（与发布门槛挂钩）

### 1.1 账户与身份
- [x] 注册改为：手机号 + 密码（两次输入校验）
- [x] 注册绑定流程：4 角色 × 16 年级（学生/家长/教师/管理员系列）
- [x] 监护人绑定孩子 + 监护人 → 孩子转赠金币（单向）
- [x] 删除「注册送金币」（金币 = 真钱等价，严格控发）
- [x] admin 后台：`grant-coins` / `admin-topup` 两个工具

### 1.2 视觉与素材
- [x] 20 个 SVG 头像 + 头像选择 grid（image2 PNG 接入后替换，见 ADR-image2）
- [x] 10 个自制 SVG 精灵（image2 PNG 待替换）
- [x] 商城金色 LOGO Tab（占位资源，等 image2）
- [x] 11 级稀有度色板（v2 装备做准备，v1.0 仅色板上线）

### 1.3 教育向（原 v1.1 提前到 v1.0）
- [x] 班主任 dashboard
- [x] 校长 dashboard
- [x] 教育局 dashboard
- [x] 班级 / 教育局 / 校长 / 班主任 系列共 11 个新 API

### 1.4 安全与运营
- [x] 时长 enforcement（真生效，非占位）
- [x] 客户端错误监听 + admin 后台可查（错误上报）

---

## 2. 发布前必查清单（共 13 项）

### 2.1 环境变量（5 项）
- [ ] `PET_PARADISE_ALLOW_FIRST_ADMIN=0`（关闭首次免密创建 admin 后门）
- [ ] `SESSION_SECRET` ≥ 32 字符强密码（随机生成，禁止复用 dev 值）
- [ ] 所有 `PET_PARADISE_DISABLE_*` 一律删除（不允许任何开关绕过）
- [ ] `PET_PARADISE_ADMIN_PASSWORD` 设置为强密码（≥ 16 字符，含大小写数字符号）
- [ ] `NODE_ENV=production`（确认）
- [ ] `PET_PARADISE_V15_BATTLE=1` 启用 v1.5 跨 creature 战斗（默认关闭；灰度按 ADR-v1.5-battle-creature-alignment §6 Rollout 流程开启）

### 2.2 数据（2 项）
- [ ] `seed-admin` 脚本已跑过，admin 账号可登录
- [ ] 所有测试账号已清理（test*/qa*/staging* 前缀全清）

### 2.3 代码（2 项）
- [ ] `run-final-tests.bat` 全绿（0 红 0 黄）
- [ ] 所有 `.mjs` 文件 `node --check` 通过（语法层 0 错）

### 2.4 资产（1 项）
- [ ] image2 PNG 到位：10 精灵 + 20 头像 + 商城 LOGO + 金币图标（共 32 张）
  - 详见 `ADR-image2-assets-integration.md`
  - PNG 缺失时走 SVG fallback，可发布但需主动告知

### 2.5 路由与安全（2 项）
- [ ] `/api/health` 返 200，JSON 含 `status: ok`
- [ ] CSP header 已设置（`Content-Security-Policy`，禁内联脚本，白名单 assets）

### 2.6 移动端与手工冒烟（2 项）
- [ ] 移动端 5 个 Tab 全部命中 OK（首页 / 精灵 / 战斗 / 商城 / 我的）
- [ ] 手工冒烟：12 步主流程 + 5 个角色（学生 / 家长 / 班主任 / 校长 / 教育局）登录都跑过

---

## 3. 上线日步骤（8 步）

1. **关 server**：`pm2 stop pet-paradise`（或对应 systemd unit）
2. **backup `data/`**：`cp -r data/ data.backup-YYYYMMDD-HHMM/`，校验大小
3. **改 env**：按 §2.1 五项变量逐条替换，`grep -i disable .env` 应为空
4. **seed admin**：`node scripts/seed-admin.mjs`，确认输出 `admin OK`
5. **start server**：`pm2 start pet-paradise`，观察启动 log 无 ERROR
6. **health check**：`curl https://<host>/api/health` 返 200
7. **监控 30 分钟**：错误上报后台 + pm2 logs，无异常爬升
8. **公告上线**：在公告系统 / 群内发版本说明，附回滚联系人

### 回滚触发条件
- 错误率 > 1%
- `/api/health` 连续 3 次非 200
- admin 登录失败

### 回滚步骤
1. `pm2 stop pet-paradise`
2. 回滚 git tag 上一版
3. 恢复 `data.backup-*`
4. 改 env 回上一版
5. 重启 + health check

---

## 4. 责任人

| 区块 | 责任人 |
|------|--------|
| 发布清单本身 | Tech Lead 陆衡 |
| env 与 seed | 后端组 |
| 前端冒烟 | 许斌 |
| image2 资产 | 见 ADR-image2 |
| QA 全绿 | QA 组 |
| 上线公告 | PM |

---

## 5. 引用文档

- `RELEASE_CHECKLIST_v1.md`（上一版）
- `ADR-image2-assets-integration.md`（资产接入）
- `IMAGE2_ASSETS_REQUEST_v1.md`（资产清单）
- `NG_PRELAUNCH_SMOKE_GUIDE.md`（冒烟脚本）
- `RBAC_TEST_PLAN_v1.md`（角色测试）
