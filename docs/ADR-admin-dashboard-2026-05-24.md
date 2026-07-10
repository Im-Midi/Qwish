# ADR — Admin 仪表盘（v1.3.0）

- 日期：2026-05-24
- 作者：柯林（QA）
- 状态：Accepted
- 实施：韩明（后端 `/api/admin/dashboard/*`）+ 许斌（admin.html / admin.js）

---

## 1. 背景

v1.0 admin 后台是「列表 + 编辑」纯 CRUD，没有运营视图。
v1.3.0 NG 决策：后台全改，**首页改为仪表盘**，让管理员一眼看到「今日活跃」「新增用户」「在线人数」「学科分布」等核心运营指标。

---

## 2. 指标清单（韩明 dashboard API 输出字段）

GET `/api/admin/dashboard/overview` → JSON：

| 字段 | 类型 | 算法 |
|---|---|---|
| `totalUsers` | number | `db.users.filter(u => !u.disabled).length` |
| `onlineUsers` | number | 最近 5 分钟内有任意 API 请求的 userId 计数（v1 用内存 Map + TTL，v2 换 sessions 表） |
| `dailyNewUsers` | number | `db.users.filter(u => u.createdAt >= todayMidnight).length` |
| `dailyActiveUsers` | number | 当日有 `learning.lastAnsweredAt >= todayMidnight` 的用户数 |
| `weeklyActiveUsers` | number | 同上但 7 天窗口 |
| `totalQuestionsAnswered` | number | sum(users[].learning.totalAnswered) |
| `totalCorrectAnswered` | number | sum(users[].learning.correctAnswered) |
| `overallAccuracy` | number | `totalCorrect / max(1, totalAnswered)` |
| `subjectDistribution` | array | `[{ subject, count, accuracy }]`，按学科聚合答题 |
| `gradeDistribution` | array | `[{ grade, userCount }]`，按年级聚合在校学生 |
| `dailyTrend` | array | 最近 14 天 `[{ date, newUsers, dau, questionsAnswered }]` |
| `topSchools` | array | Top 10 学校按 totalAnswered 排序 |

GET `/api/admin/dashboard/realtime`（10 分钟刷新）：
- onlineUsers
- 最近 1 小时答题数曲线（粒度 5 分钟，12 点）

---

## 3. Chart.js 图表选择

| 数据 | 图表 | 理由 |
|---|---|---|
| `dailyTrend.dau` | 折线（line） | 时间序列，看趋势 |
| `dailyTrend.newUsers` | 柱状（bar） | 离散日数，便于对比 |
| `subjectDistribution` | 饼图（doughnut） | 占比清晰，颜色映射学科 |
| `gradeDistribution` | 横向柱状（bar horizontal） | 年级标签长，横向更清楚 |
| `topSchools` | 横向柱状（bar horizontal） | 学校名长 |
| 答题量 vs 准确率 | 散点（scatter） | 双轴比较，识别「答得多准确率低」的异常用户 |

CDN：`/public/vendor/chart.min.js`（v4.4.x，离线打包，不走外网）

---

## 4. 10 分钟刷新策略

- **总览页**：进入即 fetch，**不**自动 refresh（管理员手动 F5 或点「刷新」按钮）
- **实时面板**：进入开始 `setInterval(fetchRealtime, 600_000)`，离开页面 clearInterval
- **图表数据**：随总览页一起加载，刷新时全量重绘（数据量小，无增量需求）
- 节流：连续点「刷新」按钮 10s 内只发一次请求（前端 debounce）

理由：仪表盘数据是聚合慢查询，10 分钟粒度足以反映运营动态；更密会无端给后端加压。

---

## 5. 数据来源算法细节

### 5.1 onlineUsers（v1 内存版）

```js
const onlineMap = new Map(); // userId -> lastSeenMs
app.use((req, res, next) => {
  if (req.session.userId) onlineMap.set(req.session.userId, Date.now());
  next();
});
function getOnlineCount() {
  const now = Date.now();
  for (const [uid, t] of onlineMap) if (now - t > 5 * 60_000) onlineMap.delete(uid);
  return onlineMap.size;
}
```

**v1 局限**：单进程内存，重启清零；多进程不共享。
**v2 替代**：sessions 表 `lastActiveAt` 索引，查询 `WHERE lastActiveAt > NOW() - INTERVAL 5 MINUTE`。

### 5.2 dailyNewUsers

`todayMidnight = new Date(); todayMidnight.setHours(0,0,0,0);`
按服务器本地时区（项目运行在国内服务器，CST）。

### 5.3 subjectDistribution

遍历 `db.users[].learning.subjects[]`，按 `subject` 聚合 `count` 和 `correct`。
准确率 = correct / max(1, count)，**不**含 daily 任务数据（避免重复）。

### 5.4 dailyTrend（14 天）

按 `users[].learning.dailyAnswerLog[]` 按日期分组。
若历史用户没有该字段（v1.0 前注册）→ 退化为 0 不影响新数据。

---

## 6. 性能上限

- 总览页：10K 用户下 < 300ms（全表扫 + 内存聚合）
- 实时面板：onlineMap 始终 < 1K key，无瓶颈
- v2 替换：聚合下沉 MySQL `GROUP BY`，预计 < 50ms

---

## 7. 安全

- 所有 `/api/admin/dashboard/*` 走 `requireAdmin`
- 不返回任何 PII（phone / 真实姓名），只返回聚合 count
- topSchools 显示学校名（公开信息）

---

## 8. v1.4 留事项

- A/B 测试看板（活跃功能 vs 沉睡功能）
- 单用户深度下钻（点击 dailyTrend 异常点跳详情）
- 导出 CSV（运营要 Excel）
- 学校榜单分页（当前 hardcoded Top 10）
