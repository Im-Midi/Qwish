// server/routes-teacher.mjs
// 教师 dashboard 后端路由 — Wave 3-C 韩明
// 由 server/index.mjs 在 app.listen 之前调用 registerTeacherRoutes(app, deps) 注册。

const SUBJECT_KEYS = ['math', 'english', 'chinese', 'science', 'logic'];
const SUBJECT_LABEL_FALLBACK = {
  math: '数学',
  english: '英语',
  chinese: '语文',
  science: '科学',
  logic: '逻辑',
};

// 中国大陆固定 UTC+8。与 server/index.mjs:gameDayKey 保持一致。
// 国际化时改读 user.timezone。
const TZ_OFFSET_MS = 8 * 3600 * 1000;
function gameDayKey(d = new Date()) {
  return new Date(d.getTime() + TZ_OFFSET_MS).toISOString().slice(0, 10);
}

function todayISO() {
  return gameDayKey();
}

function dayKey(at) {
  if (!at || typeof at !== 'string') return null;
  // at 是 UTC ISO 字符串；先转成 UTC+8 再切日期段
  const t = Date.parse(at);
  if (!Number.isFinite(t)) return at.slice(0, 10);
  return gameDayKey(new Date(t));
}

function daysAgoISO(n) {
  // 以 UTC+8 的今天往前 n 天
  const shifted = new Date(Date.now() + TZ_OFFSET_MS);
  shifted.setUTCHours(0, 0, 0, 0);
  shifted.setUTCDate(shifted.getUTCDate() - n);
  return shifted.toISOString().slice(0, 10);
}

function safeSessions(user) {
  const arr = user && user.learning && user.learning.sessions;
  return Array.isArray(arr) ? arr : [];
}

function computeLastActiveAt(sessions) {
  let max = null;
  for (const s of sessions) {
    const at = s && s.at;
    if (typeof at !== 'string') continue;
    if (max === null || at > max) max = at;
  }
  return max;
}

function computeSessionsToday(sessions) {
  const today = todayISO();
  let n = 0;
  for (const s of sessions) {
    if (dayKey(s && s.at) === today) n++;
  }
  return n;
}

function computeAccuracy7d(sessions) {
  const cutoff = daysAgoISO(6); // 含今天共 7 天
  let total = 0;
  let correct = 0;
  for (const s of sessions) {
    const d = dayKey(s && s.at);
    if (!d || d < cutoff) continue;
    total += Number(s.total || 0);
    correct += Number(s.correct || 0);
  }
  return total > 0 ? correct / total : 0;
}

function isStudent(user, schoolId) {
  if (!user) return false;
  if (user.disabled) return false;
  if (user.schoolRole === 'teacher') return false;
  return Number(user.schoolId) === Number(schoolId);
}

function studentOverview(user) {
  const sessions = safeSessions(user);
  return {
    id: user.id,
    username: user.username,
    lastActiveAt: computeLastActiveAt(sessions),
    sessionsToday: computeSessionsToday(sessions),
    accuracy7d: computeAccuracy7d(sessions),
    streak: Number((user.learning && user.learning.streak) || 0),
    schoolRole: user.schoolRole || null,
    disabled: !!user.disabled,
  };
}

export function registerTeacherRoutes(app, deps) {
  const { requireAuth, loadDb } = deps;
  const subjectLabel = typeof deps.subjectLabel === 'function'
    ? deps.subjectLabel
    : (key) => SUBJECT_LABEL_FALLBACK[key] || key;

  function requireTeacher(req, res, next) {
    (async () => {
      if (!req.session || !req.session.userId) {
        return res.status(401).json({ error: '未登录' });
      }
      const db = await loadDb();
      const user = (db.users || []).find(u => u.id === req.session.userId);
      if (!user || user.disabled) {
        return res.status(403).json({ error: '账号已停用' });
      }
      if (user.schoolRole !== 'teacher' || !user.schoolId) {
        return res.status(403).json({ error: '需要教师权限' });
      }
      req._teacherUser = user;
      req._teacherDb = db;
      next();
    })().catch(next);
  }

  app.get('/api/teacher/me', requireAuth, requireTeacher, async (req, res) => {
    const db = req._teacherDb || await loadDb();
    const teacher = req._teacherUser;
    const schoolId = teacher.schoolId;
    const school = (db.schools || []).find(s => Number(s.id) === Number(schoolId)) || null;
    const students = (db.users || [])
      .filter(u => isStudent(u, schoolId))
      .map(studentOverview);
    res.json({
      school: school ? { id: school.id, name: school.name } : { id: schoolId, name: null },
      teacher: { id: teacher.id, username: teacher.username, schoolId, schoolRole: teacher.schoolRole },
      students,
    });
  });

  app.get('/api/teacher/students', requireAuth, requireTeacher, async (req, res) => {
    const db = req._teacherDb || await loadDb();
    const schoolId = req._teacherUser.schoolId;
    const students = (db.users || [])
      .filter(u => isStudent(u, schoolId))
      .map(studentOverview);
    res.json({ students });
  });

  app.get('/api/teacher/students/:userId/progress', requireAuth, requireTeacher, async (req, res) => {
    const db = req._teacherDb || await loadDb();
    const schoolId = req._teacherUser.schoolId;
    const student = (db.users || []).find(u => String(u.id) === String(req.params.userId));
    if (!student || !isStudent(student, schoolId)) {
      return res.status(404).json({ error: '学生不存在或不在你的班级' });
    }
    const sessions = safeSessions(student);

    // subjects 聚合
    const subjects = SUBJECT_KEYS.map(key => {
      let total = 0, correct = 0;
      for (const s of sessions) {
        if ((s && s.subject) === key) {
          total += Number(s.total || 0);
          correct += Number(s.correct || 0);
        }
      }
      return {
        key,
        name: subjectLabel(key),
        total,
        correct,
        rate: total > 0 ? correct / total : 0,
      };
    });

    // last7d: 从今天往前 7 天（含今天），按日期升序
    const last7d = [];
    for (let i = 6; i >= 0; i--) {
      const d = daysAgoISO(i);
      last7d.push({ date: d, total: 0, correct: 0 });
    }
    const idxByDate = new Map(last7d.map((r, i) => [r.date, i]));
    for (const s of sessions) {
      const d = dayKey(s && s.at);
      if (!d) continue;
      const idx = idxByDate.get(d);
      if (idx === undefined) continue;
      last7d[idx].total += Number(s.total || 0);
      last7d[idx].correct += Number(s.correct || 0);
    }

    const wb = Array.isArray(student.learning && student.learning.wrongBook) ? student.learning.wrongBook : [];
    const wrongBook = wb.slice(-20).reverse().map(w => ({
      id: w.id,
      at: w.at,
      question: w.question,
      answer: w.answer,
      given: w.given,
      subject: w.subject,
      difficulty: w.difficulty,
      knowledgePoint: w.knowledgePoint,
    }));

    res.json({
      user: {
        id: student.id,
        username: student.username,
        schoolId: student.schoolId || null,
        schoolRole: student.schoolRole || null,
        disabled: !!student.disabled,
        streak: Number((student.learning && student.learning.streak) || 0),
        bestStreak: Number((student.learning && student.learning.bestStreak) || 0),
        lastActiveAt: computeLastActiveAt(sessions),
      },
      subjects,
      last7d,
      wrongBook,
    });
  });

  app.get('/api/teacher/school/summary', requireAuth, requireTeacher, async (req, res) => {
    const db = req._teacherDb || await loadDb();
    const schoolId = req._teacherUser.schoolId;
    const students = (db.users || []).filter(u => isStudent(u, schoolId));
    const overviews = students.map(studentOverview);

    const totalStudents = students.length;
    const activeToday = overviews.filter(o => o.sessionsToday > 0).length;

    // avgAccuracy: 所有学生 sessions（最近 7 天）加权平均（按答题总量加权）
    const cutoff = daysAgoISO(6);
    let sumTotal = 0, sumCorrect = 0;
    // 同时统计各科目最弱
    const subjectAgg = Object.fromEntries(SUBJECT_KEYS.map(k => [k, { total: 0, correct: 0 }]));
    for (const u of students) {
      const sessions = safeSessions(u);
      for (const s of sessions) {
        const d = dayKey(s && s.at);
        if (!d || d < cutoff) continue;
        const t = Number(s.total || 0);
        const c = Number(s.correct || 0);
        sumTotal += t;
        sumCorrect += c;
        const subj = s && s.subject;
        if (subj && subjectAgg[subj]) {
          subjectAgg[subj].total += t;
          subjectAgg[subj].correct += c;
        }
      }
    }
    const avgAccuracy = sumTotal > 0 ? sumCorrect / sumTotal : 0;

    let weakestSubject = null;
    let weakestRate = Infinity;
    for (const key of SUBJECT_KEYS) {
      const agg = subjectAgg[key];
      if (!agg || agg.total <= 0) continue;
      const rate = agg.correct / agg.total;
      if (rate < weakestRate) {
        weakestRate = rate;
        weakestSubject = key;
      }
    }

    res.json({
      totalStudents,
      activeToday,
      avgAccuracy,
      weakestSubject,
    });
  });
}
