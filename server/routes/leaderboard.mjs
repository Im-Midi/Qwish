// server/routes/leaderboard.mjs
// 排行榜后端 API（v1.3.45 林墨：ISO 周 + 自然月真切片 + 10min 缓存）
//                （v1.3.46 叶澜：scope=class 班级维度 + 班级头部聚合）
// 设计契约见 docs/ADR-leaderboard-2026-05-24.md
//
// ===== 路由概览 =====
// GET /api/leaderboard?scope=grade|world|class&period=all|weekly|monthly[&classId=xxx]
//   → Top 100 + 当前用户排名（currentUserRank）+ me 字段（不论是否进 Top）
//   → scope=class 额外返回 classMeta: { classId, className, schoolName, grade,
//                                      memberCount, participatedCount,
//                                      avgScore, top3: [...] }
// GET /api/leaderboard/classes-overview  （v1.3.46 admin/teacher 班级横向对比）
//   → { classes: [{ classId, className, memberCount, avgScore, activeRate,
//                    completionRate }] }
// GET /api/leaderboard/class/:classId/detail  （v1.3.46 班级详情：前 10 + 后 10）
//   → { classMeta, top10, bottom10 }
//
// ===== 业务规则 =====
// scope 自动规整：
//   - req.user.role === 'student'  → 强制 grade（同年级榜）；若主动传 class 且学生本人
//                                    在 classId 班内，允许（"本班榜"）
//   - teacher/admin/principal → 允许 world | grade | class（class 需 classId）
//   - 其他角色 → 强制 world
//
// period（v1.3.45 林墨新增真切片）：
//   - all     ：累计公式，沿用 user.learning.totalAnswered / correctAnswered / bestStreak
//   - weekly  ：本 ISO 周（周一 00:00 UTC+8 起，周日 23:59 止），从
//               user.learning.sessions[] + user.learning.knowledgeLadder.history[] 重算
//   - monthly ：本自然月（每月 1 号 00:00 → 月末 23:59，UTC+8），同上
//
// totalScore 公式（v2 不变）：correct*10 + bestStreak*5 + accuracy*100
//   - weekly/monthly 下，bestStreak 退化为"本周期内的连续答对峰值"（按 history 时间序近似）
//   - accuracy 仍是 correct / total，total=0 时返回 0
//
// ===== 性能 / 缓存 =====
// 模块级 in-memory Map：_leaderboardCache: Map<key, { data, expiresAt }>
//   - key = `${scope}:${period}:${weekOrMonthKey}:${gradeOrAll}`
//   - TTL = 10 分钟
//   - 命中：直接返回 + Cache-Control: max-age=600
//   - 不主动失效（写操作不清缓存），等自然过期
//
// ===== Unit test sketch（给下个 Claude）=====
//   const u = { id:'u1', learning:{
//     totalAnswered:100, correctAnswered:80, bestStreak:7,
//     sessions:[ {at:'2026-05-20T10:00:00+08:00', correct:5, total:5},
//                {at:'2026-05-10T10:00:00+08:00', correct:2, total:8} ],
//     knowledgeLadder:{ history:[ {at:'2026-05-22T12:00:00+08:00', correct:true},
//                                 {at:'2026-05-22T12:01:00+08:00', correct:true} ] }
//   }};
//   period='all'     → correct=80, score≈80*10+7*5+0.8*100=915
//   period='weekly'  (2026-05-24)→ sessions 取 5-20 那条 + history 2 条都进本周
//                    correct=5+2=7, total=5+2=7, accuracy=1.0, score≈70+streak*5+100
//   period='monthly' (2026-05) → sessions 两条都进本月 + history 2 条
//                    correct=5+2+2=9, total=5+2+8=15(history total=1 each)→ 调整算 accuracy
//
// v2.0 优化方向（写注释提醒）：
//   1) Redis ZADD 维护实时 sorted set，O(log N) 写、O(1) 读榜首
//   2) 学生年级榜分桶缓存（key=`lb:grade:${gradeLevel}:${period}`）
//   3) MySQL 路：ladder_history 走 WHERE answered_at BETWEEN ? AND ? + 索引

import { getISOWeekRange, getMonthRange, parseTs } from '../utils/iso-week.mjs';

function safeNumber(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

// ===== 累计（period=all）打分 =====
function computeTotalScoreAll(user) {
  const learning = user.learning || {};
  const correctAnswered = safeNumber(learning.correctAnswered, 0);
  const totalAnswered = safeNumber(learning.totalAnswered, 0);
  const bestStreak = safeNumber(learning.bestStreak, safeNumber(learning.streak, 0));
  const accuracy = totalAnswered > 0 ? correctAnswered / totalAnswered : 0;
  return {
    totalScore: Math.round(correctAnswered * 10 + bestStreak * 5 + accuracy * 100),
    correctAnswered,
    totalAnswered,
    bestStreak,
    accuracy,
  };
}

// ===== 时间切片（period=weekly|monthly）打分 =====
// 从 sessions[] + knowledgeLadder.history[] 过滤 startMs..endMs 区间，重算 correct/total/streak
function computeSlicedScore(user, startMs, endMs) {
  const learning = user.learning || {};
  let correct = 0;
  let total = 0;
  // 时间序事件，用于算切片内的 bestStreak
  const events = []; // {ts, correct:bool, n:number} —— sessions 是聚合（n>=1），history 是单题

  // 1) sessions（lesson + path-challenge）
  const sessions = Array.isArray(learning.sessions) ? learning.sessions : [];
  for (const s of sessions) {
    const ts = parseTs(s.at);
    if (!Number.isFinite(ts) || ts < startMs || ts > endMs) continue;
    const sCorrect = safeNumber(s.correct, 0);
    const sTotal = safeNumber(s.total, 0);
    correct += sCorrect;
    total += sTotal;
    // session 是 batch，近似为"全对则连胜+sCorrect，否则视作中断"
    events.push({ ts, allCorrect: sCorrect === sTotal && sTotal > 0, n: sTotal, correctN: sCorrect });
  }

  // 2) knowledgeLadder.history（天梯逐题）
  const ladderHist = (learning.knowledgeLadder && Array.isArray(learning.knowledgeLadder.history))
    ? learning.knowledgeLadder.history : [];
  for (const h of ladderHist) {
    const ts = parseTs(h.at);
    if (!Number.isFinite(ts) || ts < startMs || ts > endMs) continue;
    const isCorrect = !!h.correct;
    correct += isCorrect ? 1 : 0;
    total += 1;
    events.push({ ts, allCorrect: isCorrect, n: 1, correctN: isCorrect ? 1 : 0 });
  }

  // 3) bestStreak（按时间序近似）
  events.sort((a, b) => a.ts - b.ts);
  let curStreak = 0;
  let bestStreak = 0;
  for (const e of events) {
    if (e.allCorrect) {
      curStreak += e.correctN || 1;
      if (curStreak > bestStreak) bestStreak = curStreak;
    } else {
      // 部分对：把对的累加进 curStreak 再断
      curStreak += e.correctN || 0;
      if (curStreak > bestStreak) bestStreak = curStreak;
      curStreak = 0;
    }
  }

  const accuracy = total > 0 ? correct / total : 0;
  return {
    totalScore: Math.round(correct * 10 + bestStreak * 5 + accuracy * 100),
    correctAnswered: correct,
    totalAnswered: total,
    bestStreak,
    accuracy,
  };
}

function buildScore(user, period, range) {
  if (period === 'weekly' || period === 'monthly') {
    return computeSlicedScore(user, range.startMs, range.endMs);
  }
  return computeTotalScoreAll(user);
}

function normalizeUserForRanking(user, db, period, range) {
  const score = buildScore(user, period, range);
  const school = user.schoolId ? (db.schools || []).find(s => Number(s.id) === Number(user.schoolId)) : null;
  const klass = user.classId ? (db.classes || []).find(c => Number(c.id) === Number(user.classId)) : null;
  return {
    userId: user.id,
    username: user.username || 'unknown',
    displayName: (user.profile && user.profile.displayName) || user.username || 'unknown',
    avatar: safeNumber(user.avatarId, 1),
    schoolId: user.schoolId || null,
    schoolName: school ? school.name : null,
    classId: user.classId || null,
    className: klass ? klass.name : null,
    grade: user.gradeLevel || null,
    role: user.role || null,
    totalScore: score.totalScore,
    correctAnswered: score.correctAnswered,
    totalAnswered: score.totalAnswered,
  };
}

// 排序：分数高的在前；同分按 correctAnswered，再按 userId 稳定排序
function rankCompare(a, b) {
  if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
  if (b.correctAnswered !== a.correctAnswered) return b.correctAnswered - a.correctAnswered;
  return String(a.userId).localeCompare(String(b.userId));
}

// ===== 模块级 10min 缓存 =====
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 分钟
const _leaderboardCache = new Map(); // key → { data, expiresAt }

function cacheGet(key) {
  const hit = _leaderboardCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    _leaderboardCache.delete(key);
    return null;
  }
  return hit.data;
}
function cacheSet(key, data) {
  _leaderboardCache.set(key, { data, expiresAt: Date.now() + CACHE_TTL_MS });
  // 防止泄漏：超 200 条时清最早一批
  if (_leaderboardCache.size > 200) {
    const firstKey = _leaderboardCache.keys().next().value;
    if (firstKey) _leaderboardCache.delete(firstKey);
  }
}
// 测试钩子（unit test 用）
export function _clearLeaderboardCache() { _leaderboardCache.clear(); }

// v1.4.7 林墨（audit 2）：跨文件失效钩子
// admin-extra.mjs 的 classes CRUD / set-homeroom 是写操作，写完后需要让本文件 10min 缓存立刻失效，
// 否则 NG 切班 / 改班主任后，老师 / 学生在 10 分钟内看到的还是旧排行。
// 不让 admin-extra.mjs import 本文件 export（避免循环依赖 + 老 admin 路由文件结构散乱），
// 改挂全局 hook：admin-extra.mjs 调 `globalThis._clearLeaderboardCache?.()` 即可。
// 多次注册会覆盖，但本文件 registerLeaderboardRoutes 仅由 index.mjs 调用一次，安全。
try {
  if (typeof globalThis !== 'undefined') {
    globalThis._clearLeaderboardCache = _clearLeaderboardCache;
  }
} catch (_) { /* noop */ }

function pickEntry(r, rank) {
  return {
    rank,
    userId: r.userId,
    username: r.username,
    displayName: r.displayName,
    avatar: r.avatar,
    schoolName: r.schoolName,
    classId: r.classId,
    className: r.className,
    grade: r.grade,
    totalScore: r.totalScore,
    correctAnswered: r.correctAnswered,
    totalAnswered: r.totalAnswered,
  };
}

// v1.3.46 叶澜：班级聚合统计（基于已经 normalizeUserForRanking 的 ranked 列表）
// 输入是某个班所有学生 normalized 后的数组（已经按 score 排序）
function buildClassMeta(klass, db, rankedInClass, totalMembers) {
  if (!klass) return null;
  const school = klass.schoolId ? (db.schools || []).find(s => Number(s.id) === Number(klass.schoolId)) : null;
  const participated = rankedInClass.filter(r => r.totalAnswered > 0);
  const sumScore = participated.reduce((acc, r) => acc + r.totalScore, 0);
  const avgScore = participated.length > 0 ? Math.round(sumScore / participated.length) : 0;
  const top3 = rankedInClass.slice(0, 3).map((r, i) => pickEntry(r, i + 1));
  return {
    classId: klass.id,
    className: klass.name,
    schoolId: klass.schoolId || null,
    schoolName: school ? school.name : null,
    grade: klass.grade || null,
    memberCount: totalMembers,
    participatedCount: participated.length,
    avgScore,
    top3,
  };
}

export function registerLeaderboardRoutes(app, { requireAuth, loadDb }) {
  if (!app || !requireAuth || !loadDb) {
    throw new Error('registerLeaderboardRoutes: missing deps {requireAuth, loadDb}');
  }

  // GET /api/leaderboard?scope=grade|world|class&period=all|weekly|monthly[&classId=xxx]
  app.get('/api/leaderboard', requireAuth, async (req, res, next) => {
    try {
      const db = await loadDb();
      const me = db.users.find(u => u.id === req.session.userId);
      if (!me) return res.status(404).json({ error: '用户不存在' });

      const role = String(me.role || '').toLowerCase();
      const isStudent = role === 'student';
      const isStaff = (role === 'teacher' || role === 'admin' || role === 'principal');

      // v1.3.46 叶澜：scope 自动规整（增加 class 维度）
      //   query scope=class → 学生只能看本班；教职允许传 classId 看任意班
      //   query scope=grade → 学生看年级；teacher/admin 也允许（v1.3.46 放宽）
      //   query scope=world → 教职看世界（学生强制 grade，忽略 world）
      const scopeRaw = String(req.query.scope || '').toLowerCase();
      let scope;
      let scopeForcedReason = null;
      if (scopeRaw === 'class') {
        scope = 'class';
      } else if (scopeRaw === 'grade') {
        scope = 'grade';
      } else if (scopeRaw === 'world') {
        if (isStudent) { scope = 'grade'; scopeForcedReason = 'student-only-sees-same-grade'; }
        else scope = 'world';
      } else {
        // 没传：保留 v1.3.45 默认（学生 grade、其他 world）
        scope = isStudent ? 'grade' : 'world';
        scopeForcedReason = isStudent ? 'student-only-sees-same-grade' : 'non-student-sees-world';
      }

      // 决定 targetClassId（仅 scope=class 时用）
      let targetClassId = null;
      let targetClass = null;
      if (scope === 'class') {
        const qClassId = req.query.classId != null && req.query.classId !== ''
          ? Number(req.query.classId) : null;
        if (isStudent) {
          // 学生只能看自己班；忽略 query.classId
          targetClassId = me.classId != null ? Number(me.classId) : null;
        } else if (isStaff) {
          // 教职：query 优先；没传则用自己带的班（homeroomTeacherId/headTeacherId 第一个）
          if (qClassId != null && Number.isFinite(qClassId)) {
            targetClassId = qClassId;
          } else {
            const ownClass = (db.classes || []).find(c =>
              Number(c.homeroomTeacherId) === Number(me.id) ||
              Number(c.headTeacherId) === Number(me.id));
            targetClassId = ownClass ? Number(ownClass.id) : (me.classId != null ? Number(me.classId) : null);
          }
        } else {
          targetClassId = me.classId != null ? Number(me.classId) : null;
        }
        if (targetClassId != null) {
          targetClass = (db.classes || []).find(c => Number(c.id) === Number(targetClassId)) || null;
        }
        if (!targetClass) {
          // 无班可看：降级到 grade（学生）或 world（教职），并标记 reason
          scope = isStudent ? 'grade' : 'world';
          scopeForcedReason = 'no-class-binding-fallback';
          targetClassId = null;
        }
      }

      // period 规整
      const periodRaw = String(req.query.period || 'all').toLowerCase();
      const period = (periodRaw === 'weekly' || periodRaw === 'monthly') ? periodRaw : 'all';

      // 时间范围 + periodKey（用于缓存 key）
      let range = { startMs: 0, endMs: Number.MAX_SAFE_INTEGER };
      let periodKey = 'all';
      if (period === 'weekly') {
        const r = getISOWeekRange(Date.now());
        range = { startMs: r.startMs, endMs: r.endMs };
        periodKey = r.weekKey;
      } else if (period === 'monthly') {
        const r = getMonthRange(Date.now());
        range = { startMs: r.startMs, endMs: r.endMs };
        periodKey = r.monthKey;
      }

      // 缓存 key：scope + period + periodKey + 桶（grade / 'world' / class:<id>）
      let bucket;
      if (scope === 'class') bucket = `class:${targetClassId}`;
      else if (scope === 'grade') bucket = `grade:${String(me.gradeLevel || 'no-grade')}`;
      else bucket = 'world';
      const cacheKey = `${scope}:${period}:${periodKey}:${bucket}`;

      // 命中缓存：复算 me/currentUserRank（个人字段不缓存），其余沿用缓存的 ranked
      const cached = cacheGet(cacheKey);
      let ranked;
      let classMeta = null;
      let totalClassMembers = 0;
      if (cached) {
        ranked = cached.ranked;
        classMeta = cached.classMeta || null;
        totalClassMembers = cached.totalClassMembers || 0;
      } else {
        // 候选集
        let candidates = (db.users || []).filter(u => u && !u.disabled);
        if (scope === 'grade') {
          const myGrade = me.gradeLevel || null;
          candidates = candidates.filter(u => {
            if (String(u.role || '').toLowerCase() !== 'student') return false;
            if (!myGrade) return true;
            return u.gradeLevel === myGrade;
          });
        } else if (scope === 'class') {
          candidates = candidates.filter(u => {
            if (String(u.role || '').toLowerCase() !== 'student') return false;
            return Number(u.classId) === Number(targetClassId);
          });
          totalClassMembers = candidates.length;
        }
        ranked = candidates
          .map(u => normalizeUserForRanking(u, db, period, range))
          .sort(rankCompare);
        if (scope === 'class') {
          classMeta = buildClassMeta(targetClass, db, ranked, totalClassMembers);
        }
        cacheSet(cacheKey, { ranked, classMeta, totalClassMembers });
      }

      res.set('Cache-Control', `max-age=${Math.floor(CACHE_TTL_MS / 1000)}`);

      // 当前用户排名 + me 字段（不论是否进 Top 100）
      const myIndex = ranked.findIndex(r => r.userId === me.id);
      const currentUserRank = myIndex >= 0 ? myIndex + 1 : null;
      const meEntry = myIndex >= 0 ? pickEntry(ranked[myIndex], currentUserRank) : null;

      // Top 100
      const top = ranked.slice(0, 100).map((r, i) => pickEntry(r, i + 1));

      // 兼容字段 currentUserEntry：用户不在 Top 100 时返回
      const currentUserEntry = (currentUserRank && currentUserRank > 100) ? meEntry : null;

      res.json({
        scope,
        scopeForcedReason,
        period,
        periodKey, // 'all' | '2026-W21' | '2026-05'
        rangeStartMs: range.startMs,
        rangeEndMs: range.endMs,
        totalCandidates: ranked.length,
        currentUserRank,
        me: meEntry,             // v1.3.45 新增：当前用户的 entry，独立返回
        currentUserEntry,        // 兼容老前端：不在 Top 100 时显示
        items: top,
        cached: !!cached,
        classMeta,               // v1.3.46 班级头部聚合（scope=class 时有）
      });
    } catch (err) { next(err); }
  });

  // ===== v1.3.46 叶澜：admin/teacher 班级横向对比 =====
  // GET /api/leaderboard/classes-overview?period=all|weekly|monthly
  //   → { classes: [{ classId, className, schoolName, grade,
  //                   memberCount, participatedCount, avgScore,
  //                   activeRate (=participated/member), completionRate }] }
  // 权限：teacher/admin/principal；teacher 只能看自己带的班，admin/principal 看全部（principal 限本校）
  app.get('/api/leaderboard/classes-overview', requireAuth, async (req, res, next) => {
    try {
      const db = await loadDb();
      const me = db.users.find(u => u.id === req.session.userId);
      if (!me) return res.status(404).json({ error: '用户不存在' });
      const role = String(me.role || '').toLowerCase();
      if (role !== 'teacher' && role !== 'admin' && role !== 'principal') {
        return res.status(403).json({ error: '需要教职权限' });
      }

      const periodRaw = String(req.query.period || 'all').toLowerCase();
      const period = (periodRaw === 'weekly' || periodRaw === 'monthly') ? periodRaw : 'all';
      let range = { startMs: 0, endMs: Number.MAX_SAFE_INTEGER };
      let periodKey = 'all';
      if (period === 'weekly') {
        const r = getISOWeekRange(Date.now()); range = { startMs: r.startMs, endMs: r.endMs }; periodKey = r.weekKey;
      } else if (period === 'monthly') {
        const r = getMonthRange(Date.now()); range = { startMs: r.startMs, endMs: r.endMs }; periodKey = r.monthKey;
      }

      // overview 缓存 key
      const overviewBucket = role === 'teacher'
        ? `teacher:${me.id}`
        : (role === 'principal' ? `principal:school:${me.schoolId || 'none'}` : 'admin:all');
      const cacheKey = `overview:${period}:${periodKey}:${overviewBucket}`;
      const cached = cacheGet(cacheKey);
      if (cached) {
        res.set('Cache-Control', `max-age=${Math.floor(CACHE_TTL_MS / 1000)}`);
        return res.json({ classes: cached.classes, cached: true, period, periodKey });
      }

      let classes = Array.isArray(db.classes) ? db.classes.slice() : [];
      if (role === 'teacher') {
        classes = classes.filter(c =>
          Number(c.homeroomTeacherId) === Number(me.id) ||
          Number(c.headTeacherId) === Number(me.id));
      } else if (role === 'principal') {
        classes = classes.filter(c => Number(c.schoolId) === Number(me.schoolId));
      }

      const allUsers = (db.users || []).filter(u => u && !u.disabled && String(u.role || '').toLowerCase() === 'student');

      const rows = classes.map(klass => {
        const members = allUsers.filter(u => Number(u.classId) === Number(klass.id));
        const ranked = members.map(u => normalizeUserForRanking(u, db, period, range)).sort(rankCompare);
        const participated = ranked.filter(r => r.totalAnswered > 0);
        const sumScore = participated.reduce((acc, r) => acc + r.totalScore, 0);
        const sumCorrect = participated.reduce((acc, r) => acc + r.correctAnswered, 0);
        const sumTotal = participated.reduce((acc, r) => acc + r.totalAnswered, 0);
        const avgScore = participated.length > 0 ? Math.round(sumScore / participated.length) : 0;
        const activeRate = members.length > 0 ? Math.round(participated.length * 1000 / members.length) / 10 : 0; // 一位小数
        const completionRate = sumTotal > 0 ? Math.round(sumCorrect * 1000 / sumTotal) / 10 : 0; // 答对率（近似完成率）
        const school = klass.schoolId ? (db.schools || []).find(s => Number(s.id) === Number(klass.schoolId)) : null;
        return {
          classId: klass.id,
          className: klass.name,
          schoolId: klass.schoolId || null,
          schoolName: school ? school.name : null,
          grade: klass.grade || null,
          memberCount: members.length,
          participatedCount: participated.length,
          avgScore,
          activeRate,
          completionRate,
        };
      });
      // 按 avgScore desc 排序
      rows.sort((a, b) => b.avgScore - a.avgScore);

      cacheSet(cacheKey, { classes: rows });
      res.set('Cache-Control', `max-age=${Math.floor(CACHE_TTL_MS / 1000)}`);
      res.json({ classes: rows, cached: false, period, periodKey });
    } catch (err) { next(err); }
  });

  // ===== v1.3.46 叶澜：班级详情 前 10 + 后 10 =====
  // GET /api/leaderboard/class/:classId/detail?period=all|weekly|monthly
  app.get('/api/leaderboard/class/:classId/detail', requireAuth, async (req, res, next) => {
    try {
      const db = await loadDb();
      const me = db.users.find(u => u.id === req.session.userId);
      if (!me) return res.status(404).json({ error: '用户不存在' });
      const role = String(me.role || '').toLowerCase();
      if (role !== 'teacher' && role !== 'admin' && role !== 'principal') {
        return res.status(403).json({ error: '需要教职权限' });
      }
      const classId = Number(req.params.classId);
      if (!Number.isFinite(classId)) return res.status(400).json({ error: 'classId 非法' });
      const klass = (db.classes || []).find(c => Number(c.id) === classId);
      if (!klass) return res.status(404).json({ error: '班级不存在' });
      // teacher 只能查自己带的班
      if (role === 'teacher') {
        const isMine = Number(klass.homeroomTeacherId) === Number(me.id) ||
                       Number(klass.headTeacherId) === Number(me.id);
        if (!isMine) return res.status(403).json({ error: '只能查看自己带的班' });
      } else if (role === 'principal' && Number(klass.schoolId) !== Number(me.schoolId)) {
        return res.status(403).json({ error: '只能查看本校班级' });
      }

      const periodRaw = String(req.query.period || 'all').toLowerCase();
      const period = (periodRaw === 'weekly' || periodRaw === 'monthly') ? periodRaw : 'all';
      let range = { startMs: 0, endMs: Number.MAX_SAFE_INTEGER };
      let periodKey = 'all';
      if (period === 'weekly') {
        const r = getISOWeekRange(Date.now()); range = { startMs: r.startMs, endMs: r.endMs }; periodKey = r.weekKey;
      } else if (period === 'monthly') {
        const r = getMonthRange(Date.now()); range = { startMs: r.startMs, endMs: r.endMs }; periodKey = r.monthKey;
      }

      const cacheKey = `class-detail:${period}:${periodKey}:${classId}`;
      const cached = cacheGet(cacheKey);
      if (cached) {
        res.set('Cache-Control', `max-age=${Math.floor(CACHE_TTL_MS / 1000)}`);
        return res.json({ ...cached, cached: true });
      }

      const members = (db.users || []).filter(u =>
        u && !u.disabled && String(u.role || '').toLowerCase() === 'student' &&
        Number(u.classId) === classId);
      const ranked = members.map(u => normalizeUserForRanking(u, db, period, range)).sort(rankCompare);
      const top10 = ranked.slice(0, 10).map((r, i) => pickEntry(r, i + 1));
      // 后 10：取末尾 10 个；只统计 participated（answered > 0），不足则按原序补
      const bottomPool = ranked.filter(r => r.totalAnswered > 0);
      const bottom10Raw = bottomPool.slice(-10).reverse(); // 反转使最差的在前
      const bottom10 = bottom10Raw.map((r) => {
        const rank = ranked.findIndex(x => x.userId === r.userId) + 1;
        return pickEntry(r, rank);
      });
      const classMeta = buildClassMeta(klass, db, ranked, members.length);

      const payload = { classMeta, top10, bottom10, period, periodKey, cached: false };
      cacheSet(cacheKey, payload);
      res.set('Cache-Control', `max-age=${Math.floor(CACHE_TTL_MS / 1000)}`);
      res.json(payload);
    } catch (err) { next(err); }
  });
}
