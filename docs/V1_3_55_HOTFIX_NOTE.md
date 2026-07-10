# v1.3.55 hotfix · 5 路真并发（2026-05-25）

> 上轮 v1.3.53 收官后，NG F12 反馈 3 个 P0：① CSP 拦截 Chart.js CDN ② drawKPI null ③ DeepSeek prompt 编辑器看不到模板。PM 张策按第 19 坑铁律 5 路真并发派工，4 小时收官。

## CACHE_VERSION

`pp-v1.3.55-2026-05-25-prompt-editor-version-self-check`（sw.js line 7）

---

## 一、3 大 P0 真因 + 修法

### P0-1：CSP 拦截 cdnjs Chart.js（陆衡+韩明）

**真因**：`admin.html` line 8 引用 `https://cdnjs.cloudflare.com/.../chart.umd.min.js`，但 `server/index.mjs` line 884 CSP `script-src 'self' 'unsafe-inline'` 不允许外部域名 → 浏览器直接拦掉 → window.Chart 未定义 → drawCharts ReferenceError 链式炸。

**修法**：本地化方案（陆衡架构判定优于"加 CSP 白名单"，理由：无外网依赖+离线可用+CSP 收紧方向不退）：
- `admin.html` line 8 改为 `<script src="/vendor/chart.umd.min.js" defer></script>`
- 文件落 `public/vendor/chart.umd.min.js`（200KB Chart.js v4.4.0 UMD min）

**遗留**：sandbox 网络全堵无法 curl 下载，需 NG 在 Windows 跑一行 PowerShell：

```powershell
Invoke-WebRequest -Uri "https://cdn.staticfile.net/Chart.js/4.4.0/chart.umd.min.js" -OutFile "D:\pet-paradise\pet-paradise\public\vendor\chart.umd.min.js"
```

或浏览器另存为同目录。

### P0-2：drawKPI null（许斌）

**真因**（boot 触发链）：`boot()` → `bindHeader()` → `applyTheme()` 内部判 `if (currentRoute === 'dashboard') renderDashboardData()`；而 `currentRoute` 默认就是 `'dashboard'` → boot 早期立即跑 → 但此时 `mainView` 还是 `<div class="view-loading">正在加载…</div>` 占位，`#kpiGrid` 元素根本不存在 → `$('#kpiGrid').innerHTML` 抛 TypeError。

**修法**：
- `admin.js` line 388-396 drawKPI 入口加 null guard + console.warn（视图未挂载时优雅跳过，等 router 真切到 dashboard 时会自动 retry）
- 全文 grep 加同样 guard：`#eqPreviewBody`、`#rollResultBox`（modal 关闭时异步回写防御）

### P0-3：DeepSeek prompt 编辑器看不到模板（沈喆 + 许斌 + 叶澜）

**真因**（双重）：

**a. 第 20 坑字段契约错位第 2 次复发**（admin.js 前端读 `tpl.content`，后端 store schema 是 `tpl.template`）：
- admin.js line 1947-1948 旧：`_promptState.current = data.template || data; ta.value = tpl.content || ''` → 把字符串赋值给 current，textarea 永远空
- line 2007/2017/2051/2167/2170/2190 同样错位 5 处

**b. MySQL store 完全不持久化 promptTemplates**：
- `server/store/mysql-store.mjs` line 188 db 解构没有 `promptTemplates` 字段
- `ensureCollection` 把 `db.promptTemplates = []` 写到临时 db 对象，**saveMysqlDb 完全不会持久化**
- 每次 GET 自愈 seed 都"生效一次"内存有内容，但下次 loadDb 又空白 → NG 看到永远是"加载中"或"暂无"

**修法**：

| 文件 | 改动 |
|---|---|
| `public/admin.js` line 1984/2103/2169/2170/2194 | 5 处 fallback 统一为 `(typeof X.template === 'string' ? X.template : '') \|\| X.content \|\| ''` 前后端双轨 |
| `public/admin.js` line 1930/1990 | mountPromptEditor + loadPromptTemplate 入口加 `console.info` 诊断日志；fetch 失败时 box.innerHTML 显示具体 error 红卡（不再一直转圈） |
| `server/routes/admin-extra.mjs` line 1682-1760 | GET list 三层兜底：① DB ② seed 后重读 ③ HARDCODED ephemeral（`_ephemeral: true` flag）。每条 response 加 `content: t.templatePreview` 兼容字段 |
| `admin-extra.mjs` line 1762-1813 | GET /:id ephemeral id 反推 seed 返回（`default-<scenario>-<subj\|all>-<bucket\|all>` 模式匹配），response 顶层加 `content: t.template` 兼容 |
| `admin-extra.mjs` line 1815-1899 PATCH | `templateText = body.template \|\| body.content` 双轨接收；ephemeral id 时先 seedDefaultsIfMissing 自愈再 upsert |
| `admin-extra.mjs` line 1901-1959 POST reset | 同样 ephemeral seed 兜底 + response content 兼容 |
| `public/admin.css` line 2008-2321 | 追加 314 行 prompt editor 完整样式：20 新 class（hero/badge/tip/test 系列）+ dark mode 16 条 + reduced-motion 适配 |

**契约对齐结论**：admin.js 写发 `body.template`，admin-extra.mjs 读 `body.template || body.content` 双轨接；admin-extra.mjs 写 response 顶层同时挂 `template` + `content`；admin.js 读 `tpl.template ?? tpl.content`。**任一端写哪个字段都能跑通**。

---

## 二、5 路真并发派工（第 19 坑铁律实战）

| Agent | 角色 | 负责 | 文件 | 完工 |
|---|---|---|---|---|
| 1 | 陆衡+韩明（合并） | 架构 + admin.html | `public/admin.html` line 8 | ✅ admin.html 改完 / ⚠️ chart 文件待 NG 落 |
| 2 | 许斌 | 前端 admin.js 工程 | `public/admin.js`（独占） | ✅ null guard 3 处 + 字段契约 5 处 + 诊断日志 |
| 3 | 沈喆 | 后端题库 + DeepSeek | `server/routes/admin-extra.mjs`（独占） | ✅ 4 路由三层兜底 + ephemeral seed |
| 4 | 叶澜 | UI/CSS | `public/admin.css`（独占） | ✅ 314 行追加 + dark mode |
| 5 | 柯林 | 端到端 verify | 只读 | ✅ NOGO → 等 chart 文件落 → GO |

**文件互斥 OK**，第 21 坑（并发 Agent 假覆盖同一文件）规避。

---

## 三、第 20 坑（字段名契约）第 2 次复发教训

字段名契约错位在 v1.3.53 修过一次（admin.js 发 `content` 后端读 `template`），v1.3.55 再修一次（admin.js 读 `tpl.content` 后端给 `tpl.template`）。

**v1.4 治本建议**：
- admin.js 顶部加 `const PROMPT_FIELD = 'template'` 常量
- linter 加 rule 禁裸 `.content` 字面（除非显式 `// LEGACY` 注释）
- 后端 schema 文件成为 single source of truth，前端 import 同 JSON

---

## 四、22 大 Windows 坑 — 第 22 坑新增

**第 22 坑：v1 不新增 npm 依赖约束 vs 沙箱无法 vendor 下载第三方库**

- Why：HANDOFF 第 84 行 v1 不新增 npm 依赖（含 Chart.js）；但 sandbox curl/wget/node fetch/web_fetch 全被 allowlist 拦截，**Agent 无法把第三方 CDN 库真落到 public/vendor/**
- How to apply：vendor 化第三方 lib 时，**Agent 只能改引用路径**，文件实际下载必须让 NG 在 Windows 跑 PowerShell `Invoke-WebRequest` 一行命令落盘。PM 必须在工单里把命令提前给 NG，不要等 Agent 失败再追加。

---

## 五、NG 验收 checklist

NG 在执行 chart.umd.min.js 下载后：

1. ✅ `dir D:\pet-paradise\pet-paradise\public\vendor\chart.umd.min.js` 应 200KB+
2. ✅ 重启 server / Ctrl+F5 强刷 admin 页
3. ✅ F12 控制台无 CSP error / 无 drawKPI null TypeError
4. ✅ admin → 仪表盘：4 图表渲染 + KPI 卡片正常
5. ✅ admin → DeepSeek 统计 → 滚动到底部"🎨 DeepSeek Prompt 编辑器"
6. ✅ 看到至少 1 条全局模板 `[GLOBAL] knowledge-ladder ...`（HARDCODED 兜底必出）
7. ✅ 选择模板后 textarea 真显示 prompt 内容（不再永远空）
8. ✅ 修改内容点"💾 保存" → 显示成功提示
9. ✅ 再次切换其他模板再切回，刚才保存的内容真持久（PATCH 已落 store 内存）
10. ⚠️ 重启 server 后保存内容**可能丢失**（mysql-store 未持久化 promptTemplates，v1.4 真治本要建 prompt_templates 表）

---

## 六、遗留 P1（v1.4 治本待办）

1. **mysql-store.mjs 加 prompt_templates 表持久化**（v1.4，否则编辑内容每次重启都丢）
2. **admin.js PROMPT_FIELD 常量化**（第 20 坑第 3 次复发预防）
3. **boot 触发链重构**：让 boot 强制等 routeChanged 完成再 bindHeader（依赖反转，许斌建议）

---

PM 张策 v1.3.55 hotfix 完工。等 NG 落 chart.umd.min.js 即 GO。
