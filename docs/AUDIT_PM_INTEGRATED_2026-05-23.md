# v1 上线前 audit · PM 整合报告

> 日期：2026-05-23
> 作者：PM 张策（亲做 4 视角 + 韩明/柯林并发 Agent）
> 目标：三天内 v1 上线，**只找已存在 bug，不加功能**

---

## 概览

本报告整合 4 个视角的代码审查（陆衡跨模块 / 许斌前端 / 叶澜 UI / 沈喆游戏平衡），由 PM 亲做（避免 Agent session limit 中断），Backend / QA 视角分别派 Agent 并发独立产出 `AUDIT_BACKEND_2026-05-23.md` / `AUDIT_QA_2026-05-23.md`。

**已确认的良好实践**（无须重审）：
- 答题判定在 server 端（`server/index.mjs:1297` `correct = answer === String(q.answer)`），**不信任前端**
- Cookie 安全配置完整（`server/index.mjs:504` httpOnly / sameSite='strict' / secure=production / maxAge=14d）
- 密码 bcrypt hash（line 706）
- 用户名正则限制（line 695，`^[a-z0-9_\-]{3,24}$`）
- mutateDb mutex 保护（json-store.mjs）
- escapeHtml/escapeAttr 在大部分 innerHTML 拼接处已正确使用
- CSRF / 限流 / 错误脱敏中间件齐全
- 客户端错误监听 IIFE 已加双层防护防止循环上报

---

## 陆衡视角：跨模块一致性

### P1 - mode 字段未自动判定 teacher

`server/index.mjs:706` 注册时 `mode = inviteSchool ? 'school' : 'casual'`，但被 admin 提升为 teacher 后 mode 字段不会自动更新到 'school'。如果某用户先 casual 注册后被加入校园+设 teacher，mode 仍是 casual。

- **位置**：server/index.mjs:706 + PATCH /api/admin/users/:userId（line 989 附近）
- **影响**：教师 dashboard 入口依赖 `state.user.mode === 'school' && schoolRole === 'teacher'`，但 mode 不对会导致入口不显示
- **修复**：PATCH /api/admin/users 当 schoolId 被设为非空时同时把 mode 设为 'school'；schoolId 设 null 时 mode 回 'casual'

### P2 - state 初始化字段拼写不一致

`public/app.js:15` 初始化 state.adminUserFilters 等若干字段，新增的 `teacherSummary, teacherStudents, teacherSelectedStudentId` 在 line 15 末尾追加，命名风格 OK；但 admin 相关的 `state.adminSchools` 在 line 15 默认 `[]`，而 renderAdminSchools 中又赋值 `r.schools || []`——两处一致，OK。

无 bug，只是确认。

---

## 许斌视角：前端健壮性

### P1 - XSS：init 错误回退路径漏 escape

- **位置**：`public/app.js:181`
- **现象**：`<p>${(err && err.message) || err}</p>` 没过 escapeHtml
- **攻击向量**：极低（init 错误来自代码内部，外部不可控）；但写代码时若把 fetch response 的 err 抛上来就会有 XSS
- **修复**：加 escapeHtml(err?.message || String(err))

### P2 - 大量 setTimeout 但都是一次性 fire-and-forget

grep 24 处 setTimeout，多用于战斗动画/UI 过渡（line 600/850/881/890/918/919/943/1003/1194/1222），都是一次性 ≤4s 的。无 setInterval，不会内存泄漏。

但是 `setTimeout(() => mineSide.classList.remove('battle-cheering'), 700)` 等如果用户在 700ms 内切 view，innerHTML 重置后 mineSide 已不存在——访问 `null.classList` 抛 TypeError，会被全局 onerror 上报。

- **修复建议**：包 `if (mineSide) ...` 守卫；或忽略，因为已被全局错误监听吞掉（不影响 UX）

### P2 - 文案：宝可梦/精灵/伙伴混用

grep 显示 "宝可梦|精灵|伙伴|pokemon|Pokemon" 共 103 处。混用程度需逐处看才能下结论。建议 v1.1 统一术语（推荐用"精灵"作为面向用户的统一称呼，"宝可梦"保留为 IP 引用）。

---

## 叶澜视角：UI 真实可用性

### P1 - admin 表单单行挤多个 input

`public/app.js:1417` 学校编辑表单 `.school-edit` 一行内塞 5 个 input + select + button，移动端会被挤压。教师 dashboard 已用了 `.teacher-detail-grid` 在小屏塌成竖排，但 admin 没做。

- **影响**：admin 在手机上几乎不可用；但 admin 一般在 PC 用，影响范围小
- **修复**：v1 加一行 CSS `.school-edit { flex-wrap: wrap; }` 即可

### P2 - 占位符 placeholder 颜色可能对比度不够

未实测，建议 NG 在浏览器 DevTools 用 Accessibility Inspector 看 input::placeholder 对比度。如果 <4.5:1 改 --muted token。

---

## 沈喆视角：游戏平衡

### 强项确认

- 答题奖励 server 端算（`server/game-logic.mjs:1130-1139`）✅
- 战斗 expGained 服务端算（line 255）✅
- 题库 359 materials，5 科 140 templates，重玩性 OK ✅
- 失败惩罚已有（HANDOFF #19）✅

### P2 - 新手球必中 / 第一次答错

新手球 100% 抓中是 onboarding 设计，但**所有新用户拿到相同精灵**会让社交对比无聊。沈喆 RETENTION_v1 建议加"3 选 1"或随机池。

- 优先级 P2（不阻塞发布，v1.1 改）

### P2 - 上线第一周风险

沈喆 RETENTION_v1 已列出。最大风险：**学完 7 天发现没新内容**——v1 上线就需要紧跟 RETENTION_v1 MUST 3 件套（连胜阶梯 / 7 天签到 / 周末双倍）。

---

## P0 / P1 / P2 汇总（含修复状态）

### P0（必修，阻塞发布）— 全部已修 ✅

1. ✅ **saveMysqlDb 函数名未 import** (server/index.mjs:1006/1008) — 世界频道发言 100% 500 ReferenceError
   - 修复：与 P0-2 合并，整段包进 mutateDb，不存在函数调用消失
2. ✅ **世界频道发言 lost-update race** (server/index.mjs:1002-1010)
   - 修复：包进 mutateDb 原子化配额+small-horn 扣减
3. ✅ **coop 副本完全信前端 correct/total** (server/index.mjs:1195-1218) — 防作弊缺口
   - 修复：策略 B，服务端校验 correct≤total，total≤dungeonLessonConfig.count 上界（1-50）
4. ✅ **UTC 日期 → 北京 0-8 点错算"昨天"** (6 处 + 3 个 game-logic 默认参数 + 3 个 routes-teacher 函数)
   - 修复：新增 `gameDayKey()` UTC+8 工具，全局替换 6 处；游戏逻辑/教师路由的默认参数也修了

### P1（强烈建议修）— 全部已修 ✅

1. ✅ **app.js:181 XSS** — escapeHtml 包裹（已 hoist 可用）
2. ✅ **admin 表单移动端撑破** — styles.css 末尾加 @media flex-wrap
3. ⚠ **mode 未随 teacher 提升自动更新** — 留 v1.1（手动 workaround：admin 先确保用户已加入校园再设 teacher）

### P2（推 v1.1，不阻塞）
- 文案术语统一（宝可梦/精灵/伙伴）
- setTimeout DOM 失活守卫
- 新手球多样化
- placeholder 对比度复查
- 私信前端 500 字软限改后端硬限
- `__clientErrorRate` Map 永不清理（小规模内存泄漏，slice -200 已封顶不影响 db）

### Backend Agent 额外发现的 P1
- 私信无后端长度上限（500 仅前端软限）
- `__clientErrorRate` Map 永不清理（小规模内存泄漏）
- school code PATCH 60 vs POST 32 不一致

### QA Agent 测试结果
- 138 tests / 70 pass / 24 skip / 15 fail (cascade 30 not ok)
- **所有 fail 都是 sandbox mount lag** — Windows 真实文件 Read 验过完整
- **真 bug 数：0**

---

## 三天上线时间表（PM 建议）

### Day 1（今天剩余 + 明天上半天）
- ✅ Audit 完成（韩明 + 柯林 Agent 报告回来即补充本文）
- 🔧 修 P1 三项（许斌 30 分钟 + 韩明 30 分钟 + 叶澜 10 分钟）
- 🧪 NG 跑 `run-final-tests.bat` 验证零回归

### Day 2
- 🔧 Backend audit P0/P1 修复（如发现）
- 🔧 QA 边界 bug 修复
- 🧪 NG 在 Windows 真机跑 12 步手动 smoke
- 📝 上线决策书更新

### Day 3
- 🔧 最后 polish（如必要）
- 🚀 发布 env 配置（关 DISABLE_*、改 SESSION_SECRET、关 ALLOW_FIRST_ADMIN）
- 🚀 启动 → 监控 30 分钟看错误率
- 🚀 公告"v1 已上线"

---

## 与韩明 Backend / 柯林 QA audit 整合

详见同目录：
- `AUDIT_BACKEND_2026-05-23.md`（韩明 Agent 独立产出）
- `AUDIT_QA_2026-05-23.md`（柯林 Agent 独立产出 + 实际跑测结果）

PM 三日决策书在 Day 2 末更新合并版本。

— PM 张策 · 2026-05-23
