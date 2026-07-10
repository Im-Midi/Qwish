# 教师 Dashboard - 学生进度评分逻辑 v1

> Owner: 沈喆（Game Designer） · 目标读者: 后端（韩明）/ 前端 / PM
> 状态: Draft v1，待 Backend 评审后冻结字段名

---

## 1. 设计原则

教师场景与学生场景的关注点本质不同：

- **学生场景**：关心"我今天怎么样"——即时反馈、连胜、奖励、宠物成长。数字是"动力"。
- **教师场景**：关心"班里谁今天需要我多看一眼"——批量扫描、异常识别、行动触发。数字是"信号"。

因此教师 dashboard 的指标遵循三条原则：

1. **不暴露绝对排名**。小学生年龄段，任何"全班第 X 名"的呈现都会被家长截图、被同学比较，给孩子贴标签。我们只给"绝对状态分级"（强/中/弱、需关注/安全），不给"相对名次"。
2. **行动导向**。每个数字背后必须能映射到一句"老师下一步做什么"。如果一个数字看完老师不知道做啥，它就不该在首屏。
3. **聚合优先于明细**。教师扫一个班 30 人，每人 3 秒。首屏只给"是否需要打开"，明细藏在二级页。

---

## 2. 核心指标定义

### 2.1 活跃度 activity_score（0-100）

近 7 天的学习投入强度。

```
sessions_7d = count(user.learning.sessions where at >= now - 7d)
days_active_7d = distinct days in sessions_7d
streak_bonus = min(streak, 14) * 2   # 连胜封顶 14 天，避免老用户爆表

activity_score = clamp(
    days_active_7d * 10           # 每活跃一天 +10
  + min(sessions_7d, 14) * 2      # 单次最多记 14 次，防刷
  + streak_bonus,
  0, 100
)
```

分级建议：≥70 活跃，40-69 一般，<40 沉睡。

### 2.2 掌握度 accuracy_score（百分比）

近 7 天正确率。

```
accuracy_7d = sum(correct in 7d) / sum(total in 7d)
```

分级：
- 强 ≥ 85%
- 中 60%-84%
- 弱 < 60%

样本量保护：若 `sum(total in 7d) < 20`，标"样本不足"，不分级。

### 2.3 关心度 attention_score（0-100）⭐ 核心

综合"沉睡 + 退步 + 欠债"。教师列表默认按它排序。

```
no_session_days     = days since last session (cap 14)
accuracy_drop       = max(0, accuracy_prev_7d - accuracy_curr_7d) * 100   # 百分点
wrong_book_pending  = count(wrongBook items not reviewed)

attention_score = clamp(
    no_session_days   * 10
  + accuracy_drop     * 1
  + wrong_book_pending* 2,
  0, 100
)
```

阈值：
- **>70 需紧急关注**（红） —— 文案"近期需要老师陪练"
- **30-70 一般观察**（黄） —— 文案"可以问问最近怎么样"
- **<30 安全**（绿） —— 不在首屏强调

### 2.4 专长 / 薄弱科目

按近 14 天各科目 accuracy 排：

```
per_subject_acc = { subject: sum(correct)/sum(total) for subject in 5科目 }
strongest_subject = argmax(per_subject_acc)   # 仅在样本 ≥ 10 才显示
weakest_subject   = argmin(per_subject_acc)   # 同上
```

薄弱科目优先级高于专长——老师更需要知道短板。

### 2.5 学习节奏 pace

一周 sessions 在 7 天上的分布是否均匀。用变异系数：

```
counts = [sessions on day_i for i in 0..6]
cv = stdev(counts) / mean(counts)   # mean=0 时跳过

pace = "均匀"   if cv < 0.6
pace = "集中"   if 0.6 <= cv < 1.2     # 周末突击型
pace = "断续"   if cv >= 1.2           # 三天打鱼
```

用于提示家长/老师"建议每天一点点"。

---

## 3. UI 呈现优先级

**学生列表默认排序：**

1. **Primary**: `attention_score` DESC（最需要关心的浮到顶上）
2. **Secondary**: `activity_score` ASC（同样需要关心时，越沉睡越靠前）
3. **Tertiary**: 姓氏拼音（稳定 tie-break）

每行卡片首屏元素（从左到右）：
- 学生昵称 + 头像
- 关心度色块（红/黄/绿圆点 + 一句话文案）
- 活跃度数字
- 薄弱科目 tag
- "查看详情"按钮 → 二级页才显示掌握度、节奏、错题分布

---

## 4. 边界条件 / 反作弊

| 情况 | 处理 |
|---|---|
| 学生注册 < 3 天 | 显示"新生"badge，**不**计算 attention_score，不参与默认排序（沉到底部分组） |
| 单日 sessions > 50（疯狂刷） | activity_score 公式里 `min(sessions_7d, 14)` 已封顶；wrongBook 计入按去重题目算 |
| 一段时间无任何 session | no_session_days 封顶 14（超过即认为长期流失，单独 churned 分组） |
| 教师本人产生的 sessions | 班级聚合时按 `schoolRole !== 'teacher'` 过滤掉 |
| 同一题反复刷正确 | total 按题目去重日级别计数（同题同日只算一次） |
| accuracy_prev_7d 不存在（新生第 8 天） | accuracy_drop 取 0，不惩罚 |

---

## 5. v1 实现优先级（给后端韩明）

**MUST（v1 上线必须）**
- activity_score
- accuracy_score（含分级）
- attention_score（含阈值色）
- weakest_subject
- days_active_7d（活跃天数 raw 值，前端要单独展示）

**SHOULD（v1.1 迭代）**
- pace
- strongest_subject
- accuracy_prev_7d 的历史快照存储（v1 可现算，v1.1 落表）

**NICE（v2+）**
- 学生分组（按 attention 自动归桶："需要关心"/"稳定"/"领跑"）
- 学习路径完成度（依赖路径系统先落地）
- 同班匿名对比图（学生侧也能看到自己在班里位置，必须严格匿名）

聚合接口建议：`GET /teacher/class/:schoolId/overview` 返回每个学生上述 MUST 字段；明细页 `GET /teacher/student/:uid/detail`。

---

## 6. 隐私与伦理

教师权限边界：

- **只能看本校**。后端必须强校验 `teacher.schoolId === student.schoolId`，不允许跨校查询，不允许通过 uid 直接拉任意学生。
- **不展示错题原文**。教师页的"错题"只显示"科目 + 题型 + 数量"（例：数学·两位数加法 ×4 题），不显示具体题面与学生答案。原因：教师可能把错题截图当作"成绩单"在家长群转发或在课堂上点名，对小学生心理伤害远大于价值。
- **attention_score 文案去标签化**。绝不用"危险/落后/差生"，统一为"近期需要老师陪练"。颜色用暖色不用警报红。
- **不导出 / 不分享**。教师页禁用截图水印外的导出能力，UI 加水印（教师 ID + 时间戳）防止外传。
- **学生侧不可见 attention_score**。这是给老师的内部信号，孩子不应知道自己被"打了关心分"。
