# ADR — 排行榜（v1.3.0）

- 日期：2026-05-24
- 作者：柯林（QA/后端）
- 状态：Accepted
- 实施：柯林（`server/routes/leaderboard.mjs`）+ 叶澜（前端 renderLeaderboard）

---

## 1. 背景

v1.0 sidebar 已有「排行榜」入口，但 view 是 stub。
v1.3.0 NG 决策：**学生** 只看同年级榜（避免高年级碾压），**非学生**（教师/家长/admin）看世界榜。

---

## 2. scope 自动规整

```js
const isStudent = String(me.role).toLowerCase() === 'student';
const scope = isStudent ? 'grade' : 'world';
// 忽略 req.query.scope，前端传什么都被覆盖
```

理由：
- 学生若能看世界榜，会看到 6 年级霸榜，自尊心受挫
- 教师/家长有监督诉求，需要看全服分布
- 不让前端「自由切换」，避免学生用 devtools 改请求

**返回字段** `scopeForcedReason`：
- `'student-only-sees-same-grade'`
- `'non-student-sees-world'`
- 让前端解释「为什么我看到的是 X 榜」

---

## 3. totalScore 公式（v1）

```js
totalScore = correctAnswered * 10 + bestStreak * 5
```

| 数据 | 来源 | 权重 |
|---|---|---|
| correctAnswered | `user.learning.correctAnswered` | × 10（累计答对） |
| bestStreak | `user.learning.bestStreak`（兜底 streak） | × 5（最佳连胜） |

设计原则：
1. 简单可解释（学生看得懂）
2. 鼓励长期累积（不被一次爆发刷穿）
3. 连胜加成防躺平（每天答 1 题不连胜的人会被压下去）

未采用：
- ❌ 准确率（容易刷：只答简单题）
- ❌ 答题速度（容易刷：背答案）
- ❌ 装备评分（v1.3 装备系统刚启用，数据少）

---

## 4. 排序规则

```js
function rankCompare(a, b) {
  if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
  if (b.correctAnswered !== a.correctAnswered) return b.correctAnswered - a.correctAnswered;
  return String(a.userId).localeCompare(String(b.userId));  // 稳定排序
}
```

同分按 correctAnswered tiebreak，再 userId 字典序兜底 → 同分顺序永远稳定，刷新不抖。

---

## 5. currentUserRank 处理

```js
const myIndex = ranked.findIndex(r => r.userId === me.id);
const currentUserRank = myIndex >= 0 ? myIndex + 1 : null;
```

返回结构：
- 总在 `currentUserRank` 字段给排名（即使第 200 名也返回 200）
- 若不在 Top 100，额外返回 `currentUserEntry`（完整一行）给前端做「悬浮我」效果

---

## 6. 性能

当前实现：
- 每次请求扫全部 `db.users`（filter + map + sort + slice）
- 复杂度 O(N log N)，N = 用户总数
- 1 万用户实测 < 50ms（in-memory sort）

可接受范围：N < 5 万。
超出后 → 走 v2.0 优化。

---

## 7. v2.0 优化方向

### 7.1 Redis sorted set

```
ZADD leaderboard:world {totalScore} {userId}
ZADD leaderboard:grade:5 {totalScore} {userId}
```

读：
- Top 100：`ZREVRANGE leaderboard:world 0 99 WITHSCORES`，O(log N + 100)
- 我的排名：`ZREVRANK leaderboard:world {userId}`，O(log N)

写：每次 `applyAnswerRewards` 后增量 `ZADD`，无锁。

### 7.2 MySQL 物化视图

若不引 Redis：
- 建表 `user_scores(user_id, grade, total_score, correct_answered, updated_at)`
- 每次答题 trigger 更新
- 查询：`SELECT * FROM user_scores WHERE grade=? ORDER BY total_score DESC LIMIT 100`
- 索引 `(grade, total_score DESC)` 覆盖

### 7.3 实时 rank vs 缓存 rank

- 用户量 < 10K → 每次实时算（当前实现）
- 用户量 > 10K → 缓存 5 分钟（接受 5 分钟延迟换性能）
- 用户量 > 100K → Redis ZSET（毫秒级）

---

## 8. 周期榜（v1.4 留事项）

前端 UI 已有「总分 / 本周 / 本月」三个 tab（叶澜留位置）。
v1.3.0 仅实装「总分」，「本周/本月」disabled。

v1.4 实施需：
- `learning.dailyAnswerLog[]` 按周/月聚合
- 周一 00:00 / 月初快照写历史榜
- 增加 `?period=week|month` 参数

---

## 9. 防作弊

- 服务端 totalScore 永远以 `db.users` 当前数据为准，**不**信任前端传的分
- 答题写入 `learning.correctAnswered` 走现有 `applyAnswerRewards`，复用反作弊（同 IP 限频、同题不重复加分）
- admin 调试号默认 `role: 'admin'` 进世界榜，但运营可在 `db.users[].excludeFromLeaderboard = true` 排除（v1.4 加白名单字段）

---

## 10. 数据曝光

返回字段（已脱敏）：
- 公开：userId / username / displayName / avatar / schoolName / grade
- 隐藏：phone / 真实姓名 / wrongbook / 私聊记录
- `publicUserLite` 风格，比 friend view 还轻
