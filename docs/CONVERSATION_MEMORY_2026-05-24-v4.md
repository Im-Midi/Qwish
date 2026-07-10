# Conversation Memory — 2026-05-24 v4（v1.3.0）

- 接上轮：`CONVERSATION_MEMORY_2026-05-24-v3.md`（v1.2.0 题库大扩张）
- 本会话第 4 轮主题：v1.3.0 装备 + admin 重写 + 仪表盘 + DeepSeek 天梯 + 排行榜
- 记录人：柯林（A6）

---

## 1. NG 本轮关键决策

### 决策 D：v1.3.0 全推

NG：「这版别再加题库了，把装备搞上去，后台也太丑给我换。再加个 AI 出题的天梯。」

PM 拆解：
1. **装备系统启用**（v1.0 503 stub → 真实可穿戴 + 影响 effectiveStats）
2. **admin 后台全改**（首页改仪表盘 + 图鉴 CRUD + 装备发放）
3. **仪表盘**（核心运营指标 + Chart.js 4 图表 + 10 分钟刷新）
4. **DeepSeek 知识天梯**（周六开放 + 1.5× exp + 装备掉落）
5. **排行榜**（学生年级榜 / 非学生世界榜 / Top 100）
6. **资产**：NG 又丢了 13 个 OGG 叫声到 `New_pet/sound/`

### 决策 D-1：题库存储反问回答

中途 NG 反问：「题库还放 JSON 行不行？要不要迁 MySQL？」
PM 答：「v1.3.0 继续 JSON，迁库放 v1.4 单独做。JSON 写已经 4000+ 题，性能未到瓶颈（启动加载 < 200ms）。迁库要先做 schema design + 备份脚本 + 双写灰度，需要 1 个完整版本号单独投入。」
NG：「行，记下。」 → 已进 v1.4 留事项。

---

## 2. 6 Agent 并行编排

| Agent | 角色 | 范围 | 文件 |
|---|---|---|---|
| A1 | 陆衡（后端） | 装备系统真实启用 | `server/routes/equipment.mjs` + `game-logic.mjs` 改 |
| A2 | 韩明（后端） | admin 后端 API 重写 | `server/routes/admin-extra.mjs` |
| A3 | 许斌（前端） | admin 前端整页 + 仪表盘 | `public/admin.{html,js,css}` |
| A4 | 叶澜（前端） | 装备栏 UI + 排行榜 UI | `public/app.js`（部分） |
| A5 | 沈喆（后端） | DeepSeek 知识天梯 | `server/routes/knowledge-ladder.mjs` |
| A6 | 柯林（QA/后端） | 排行榜 API + 天梯前端 + 全文档 | `server/routes/leaderboard.mjs` + `app.js`（部分） + `docs/*` |

**冲突防护**：A4 和 A6 都改 `public/app.js`，约定：
- A4：装备栏 + 排行榜函数（叶澜区，在 4476-4763 行附近）
- A6：天梯函数（柯林区，叶澜区之后追加）
- 通过 Edit 而非 Write，避免覆盖整文件

---

## 3. PM 整合环节

PM 张策待执行（task #22）：

```js
// server/index.mjs 末尾 register（柯林给的代码片段）
import { registerEquipmentRoutes } from './routes/equipment.mjs';
import { registerAdminExtraRoutes } from './routes/admin-extra.mjs';
import { registerKnowledgeLadderRoutes } from './routes/knowledge-ladder.mjs';
import { registerLeaderboardRoutes } from './routes/leaderboard.mjs';

// 接在已有 registerTeacherRoutes / registerSchoolRoleRoutes 之后
registerEquipmentRoutes(app, { requireAuth, loadDb, mutateDb });
registerAdminExtraRoutes(app, { requireAuth, requireAdmin, loadDb, mutateDb });
registerKnowledgeLadderRoutes(app, { requireAuth, loadDb, mutateDb });
registerLeaderboardRoutes(app, { requireAuth, loadDb });
```

PM 还要做：
1. 启动验证 `npm run dev`（无错）
2. 烟雾测试 4 项（见 GO_NOGO P3）
3. 跑现有 `npm test`（回归）
4. 13 OGG cp 到 `public/assets/creatures/cry/`（NG 暂存）

---

## 4. 关键 Windows 坑（本轮新踩 / 复用旧坑）

1. **sandbox mount 滞后**：A4 改 app.js 后，bash `wc -l` 仍显示老行数，但 Windows Read 已是新内容。柯林按 Read 为准追加。
2. **app.js 4700+ 行**：必须 Edit anchor，禁止 Write 覆盖。
3. **camelCase view id**：`knowledge-ladder` → `#knowledgeLadderView`（renderViews 已兜底，但 index.html 必须写 camelCase）。
4. **AskUserQuestion 弹窗失败**：NG 不在前面时弹窗会丢，本轮全靠批量决策 D 一次落地，避免中途反问。

---

## 5. 下个会话交接（v1.4.0 准备）

新 Claude 必读：
1. `HANDOFF_NEW_SESSION_v6.md`（待 PM 升 v7）
2. `docs/V1_3_0_GO_NOGO_2026-05-24.md`（本轮验收结果）
3. `docs/CONVERSATION_MEMORY_2026-05-24-v4.md`（本文件）

### v1.4.0 候选清单（按优先级）

| # | 项 | 估时 | 来源 |
|---|---|---|---|
| 1 | **题库迁 MySQL** | L | NG 决策 D-1（本轮反问已记 v1.4） |
| 2 | **DeepSeek 真实 prod 联调** | M | v1.3.0 仅框架，需申请企业 key + 灰度 5% |
| 3 | **装备模板内容填充** | M | 当前 templateId 大多 null，运营要补 100+ 模板 |
| 4 | **班级 CRUD 完善** | S | 当前 admin 仅能改个名，不能创建/解散 |
| 5 | **全服在线人数算法替换** | S | v1.3 用内存 Map，多进程不共享；换 sessions 表 `lastActiveAt` 索引 |
| 6 | 装备强化/重铸 | M | v1.3 留事项 |
| 7 | 排行榜本周/本月榜 | S | v1.3 tab 已 disabled |
| 8 | DeepSeek prompt 防注入加强 | S | v1.3 留事项 |
| 9 | A/B 测试看板（admin） | M | v1.3 留事项 |

### 不要在 v1.4 做（明确推迟）

- 装备交易/赠送（v2.0，反作弊未就绪）
- 套装效果（v1.5+）
- 多端 native（iOS/Android，仍是 web）
- 真名公开榜（永久不做，PII 风险）

---

## 6. 团队风险

- **柯林 v1.3 写文档 7 份** 略超载，下版 PM 应该让陆衡/沈喆分担一两份各自模块的 ADR。
- **沈喆 DeepSeek 框架**：v1.4 真实联调时若 key 申请慢，留 fallback 路径必须能撑 1 个月。
- **资产流程**：NG 仍坚持丢 `New_pet/` 暂存 → PM cp 上线。短期可接受，长期建议 v1.4 加 admin 上传按钮（已在 ADR-admin-creature-crud 中设计）。

---

## 7. 本轮收尾物

代码：
- `server/routes/leaderboard.mjs` 新建
- `public/index.html` 加天梯入口 + view
- `public/app.js` 加 `renderKnowledgeLadder` + 4 个辅助函数

文档（全 docs/）：
1. `ADR-equipment-system-implementation-2026-05-24.md`
2. `ADR-admin-dashboard-2026-05-24.md`
3. `ADR-admin-creature-crud-2026-05-24.md`
4. `ADR-deepseek-knowledge-ladder-2026-05-24.md`
5. `ADR-leaderboard-2026-05-24.md`
6. `V1_3_0_GO_NOGO_2026-05-24.md`
7. `CONVERSATION_MEMORY_2026-05-24-v4.md`（本文件）
