// server/routes-school-roles.mjs
// 班主任 / 校长 / 教育局 三套 dashboard 后端路由 — v1.0 韩明
// NG 让 v1.0 提前把这三套做了（原规划 v1.1）。仿 routes-teacher.mjs 风格，
// 由 server/index.mjs 在 app.listen 之前调用 registerSchoolRoleRoutes(app, deps) 注册。
//
// 设计取舍（请 NG 关注）:
//   1. 复用 routes-teacher.mjs 内部的指标计算逻辑（subjectStats / last7d / overview），
//      但 routes-teacher.mjs 没 export 这些 helper，本文件就 *直接复制* 一份内联实现。
//      日后抽到 server/lib/student-metrics.mjs 是更干净的方案（v1.1 重构 candidate）。
//   2. 班主任的"本班"作用域来自 db.classes.find(c => c.homeroomTeacherId === user.id)；
//      一个老师只能管一个班（按现有数据模型）。多班主任在 v1.1 再说。
//   3. 校长 audit 端点输出 *本校相关* 条目：粗筛 schoolId === school.id 或
//      targetUserId 是本校用户。教育局同理过滤 bureauId / schoolIds。
//   4. 教育局创建学校 city 强制 === bureau.city（v1.0 不允许跨市），
//      并自动写入 bureau.schoolIds。
//   5. 时长强制 enforcement v1.1 再加（沈喆 + 许斌的 reward 弹窗设计）。

const SUBJECT_KEYS = ['math', 'english', 'chinese', 'science', 'logic'];
const SUBJECT_LABEL_FALLBACK = {
  math: '数学',
  english: '英语',
  chinese: '语文',
  science: '科学',
  logic: '逻辑',
};

// 中国大陆固定 UTC+8。与 server/index.mjs:gameDayKey / routes-teacher.mjs 保持一致。
const TZ_OFFSET_MS = 8 * 3600 * 1000;
function gameDayKey(d = new Date()) {
  return new Date(d.getTime() + TZ_OFFSET_MS).toISOString().slice(0, 10);
}
function todayISO() { return gameDayKey(); }
function dayKey(at) {
  if (!at || typeof at !== 'string') return null;
  const t = Date.parse(at);
  if (!Number.isFinite(t)) return at.slice(0, 10);
  return gameDayKey(new Date(t));
}
function daysAgoISO(n) {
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
  const cutoff = daysAgoISO(6);
  let total = 0, correct = 0;
  for (const s of sessions) {
    const d = dayKey(s && s.at);
    if (!d || d < cutoff) continue;
    total += Number(s.total || 0);
    correct += Number(s.correct || 0);
  }
  return total > 0 ? correct / total : 0;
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
    coins: Number(user.coins || 0),
    avatarId: Number(user.avatarId || 1),
    schoolRole: user.schoolRole || null,
    disabled: !!user.disabled,
  };
}

function buildStudentDetail(student, subjectLabel) {
  const sessions = safeSessions(student);

  // subjects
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

  // last7d
  const last7d = [];
  for (let i = 6; i >= 0; i--) {
    last7d.push({ date: daysAgoISO(i), total: 0, correct: 0 });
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

  // wrongBook
  const wb = Array.isArray(student.learning && student.learning.wrongBook) ? student.learning.wrongBook : [];
  const wrongBook = wb.slice(-20).reverse().map(w => ({
    id: w.id, at: w.at, question: w.question, answer: w.answer, given: w.given,
    subject: w.subject, difficulty: w.difficulty, knowledgePoint: w.knowledgePoint,
  }));

  // notes（家长可见，学生不可见 — 仅在班主任/校长视角下展示）
  const notes = Array.isArray(student.teacherNotes) ? student.teacherNotes.slice().reverse() : [];

  return {
    user: {
      id: student.id,
      username: student.username,
      schoolId: student.schoolId || null,
      schoolRole: student.schoolRole || null,
      disabled: !!student.disabled,
      streak: Number((student.learning && student.learning.streak) || 0),
      bestStreak: Number((student.learning && student.learning.bestStreak) || 0),
      coins: Number(student.coins || 0),
      avatarId: Number(student.avatarId || 1),
      lastActiveAt: computeLastActiveAt(sessions),
    },
    subjects,
    last7d,
    wrongBook,
    notes,
  };
}

export function registerSchoolRoleRoutes(app, deps) {
  const { requireAuth, loadDb, mutateDb } = deps;
  const subjectLabel = typeof deps.subjectLabel === 'function'
    ? deps.subjectLabel
    : (key) => SUBJECT_LABEL_FALLBACK[key] || key;

  // ============================================================
  //  A. requireHomeroomTeacher
  // ============================================================
  function requireHomeroomTeacher(req, res, next) {
    (async () => {
      if (!req.session || !req.session.userId) return res.status(401).json({ error: '未登录' });
      const db = await loadDb();
      const user = (db.users || []).find(u => u.id === req.session.userId);
      if (!user || user.disabled) return res.status(403).json({ error: '账号已停用' });
      if (user.schoolRole !== 'homeroom-teacher') {
        return res.status(403).json({ error: '需要班主任权限' });
      }
      const klass = (db.classes || []).find(c => Number(c.homeroomTeacherId) === Number(user.id));
      if (!klass) return res.status(403).json({ error: '账号未绑定任何班级' });
      req._htUser = user;
      req._htClass = klass;
      req._htDb = db;
      next();
    })().catch(next);
  }

  // ============================================================
  //  B. 班主任 API
  // ============================================================
  app.get('/api/homeroom/me', requireAuth, requireHomeroomTeacher, async (req, res) => {
    const db = req._htDb || await loadDb();
    const klass = req._htClass;
    const school = (db.schools || []).find(s => Number(s.id) === Number(klass.schoolId)) || null;
    // v1.7.x 陆衡（班级归属 bug 修）：归班真实源是 user.classId（admin set-class / batch-action 写），
    // klass.studentIds 是 dead 数据从没被填过 → 旧实现列表恒空。统一改按 classId 查询。
    const students = (db.users || [])
      .filter(u => Number(u.classId) === Number(klass.id) && !u.disabled && u.schoolRole !== 'homeroom-teacher')
      .map(studentOverview);
    res.json({
      class: {
        id: klass.id,
        name: klass.name,
        schoolId: klass.schoolId,
        schoolName: school ? school.name : null,
      },
      students,
    });
  });

  app.get('/api/homeroom/students/:userId/detail', requireAuth, requireHomeroomTeacher, async (req, res) => {
    const db = req._htDb || await loadDb();
    const klass = req._htClass;
    const student = (db.users || []).find(u => Number(u.id) === Number(req.params.userId));
    if (!student || Number(student.classId) !== Number(klass.id)) {
      return res.status(404).json({ error: '学生不存在或不在你的班级' });
    }
    res.json(buildStudentDetail(student, subjectLabel));
  });

  app.post('/api/homeroom/students/:userId/grant-items', requireAuth, requireHomeroomTeacher, async (req, res, next) => {
    try {
      const itemName = String(req.body?.itemName || '').trim();
      const qty = Number(req.body?.qty);
      if (!itemName || itemName.length > 40) throw Object.assign(new Error('itemName 必填且不超过 40 字'), { status: 400 });
      if (!Number.isFinite(qty) || qty <= 0 || qty > 999) throw Object.assign(new Error('qty 必须在 1-999'), { status: 400 });
      const out = await mutateDb(async db => {
        const klass = (db.classes || []).find(c => Number(c.homeroomTeacherId) === Number(req.session.userId));
        if (!klass) throw Object.assign(new Error('班级不存在'), { status: 403 });
        const student = db.users.find(u => Number(u.id) === Number(req.params.userId));
        if (!student || Number(student.classId) !== Number(klass.id)) {
          throw Object.assign(new Error('学生不存在或不在你的班级'), { status: 404 });
        }
        student.bag ||= [];
        const existing = student.bag.find(b => b && b.name === itemName);
        if (existing) existing.qty = Number(existing.qty || 0) + qty;
        else student.bag.push({ name: itemName, qty });
        db.audit.push({
          at: new Date().toISOString(),
          type: 'homeroom-grant-items',
          userId: req.session.userId,
          targetUserId: student.id,
          classId: klass.id,
          schoolId: klass.schoolId,
          itemName,
          qty,
        });
        return { ok: true, bag: student.bag };
      });
      res.json(out);
    } catch (err) { next(err); }
  });

  app.post('/api/homeroom/students/:userId/note', requireAuth, requireHomeroomTeacher, async (req, res, next) => {
    try {
      const content = String(req.body?.content || '').trim();
      if (!content) throw Object.assign(new Error('content 必填'), { status: 400 });
      if (content.length > 500) throw Object.assign(new Error('content 不超过 500 字'), { status: 400 });
      const out = await mutateDb(async db => {
        const klass = (db.classes || []).find(c => Number(c.homeroomTeacherId) === Number(req.session.userId));
        if (!klass) throw Object.assign(new Error('班级不存在'), { status: 403 });
        const student = db.users.find(u => Number(u.id) === Number(req.params.userId));
        if (!student || Number(student.classId) !== Number(klass.id)) {
          throw Object.assign(new Error('学生不存在或不在你的班级'), { status: 404 });
        }
        student.teacherNotes ||= [];
        db.nextTeacherNoteId ||= 1;
        const note = {
          id: db.nextTeacherNoteId++,
          content,
          by: req.session.userId,
          at: new Date().toISOString(),
        };
        student.teacherNotes.push(note);
        db.audit.push({
          at: note.at,
          type: 'homeroom-note',
          userId: req.session.userId,
          targetUserId: student.id,
          classId: klass.id,
          schoolId: klass.schoolId,
          noteId: note.id,
        });
        return { note };
      });
      res.status(201).json(out);
    } catch (err) { next(err); }
  });

  app.get('/api/homeroom/students/:userId/notes', requireAuth, requireHomeroomTeacher, async (req, res) => {
    const db = req._htDb || await loadDb();
    const klass = req._htClass;
    const student = (db.users || []).find(u => Number(u.id) === Number(req.params.userId));
    if (!student || Number(student.classId) !== Number(klass.id)) {
      return res.status(404).json({ error: '学生不存在或不在你的班级' });
    }
    const all = Array.isArray(student.teacherNotes) ? student.teacherNotes : [];
    // 只看自己写的
    const notes = all.filter(n => Number(n.by) === Number(req.session.userId))
      .slice().reverse();
    res.json({ notes });
  });

  // ============================================================
  //  C. requirePrincipal
  // ============================================================
  function requirePrincipal(req, res, next) {
    (async () => {
      if (!req.session || !req.session.userId) return res.status(401).json({ error: '未登录' });
      const db = await loadDb();
      const user = (db.users || []).find(u => u.id === req.session.userId);
      if (!user || user.disabled) return res.status(403).json({ error: '账号已停用' });
      if (user.schoolRole !== 'principal') return res.status(403).json({ error: '需要校长权限' });
      const school = (db.schools || []).find(s => Number(s.principalUserId) === Number(user.id));
      if (!school) return res.status(403).json({ error: '账号未绑定任何校园' });
      req._pUser = user;
      req._pSchool = school;
      req._pDb = db;
      next();
    })().catch(next);
  }

  // ============================================================
  //  D. 校长 API
  // ============================================================
  app.get('/api/principal/me', requireAuth, requirePrincipal, async (req, res) => {
    const db = req._pDb || await loadDb();
    const school = req._pSchool;
    const schoolId = Number(school.id);

    const classes = (db.classes || [])
      .filter(c => Number(c.schoolId) === schoolId)
      .map(c => {
        const ht = (db.users || []).find(u => Number(u.id) === Number(c.homeroomTeacherId));
        return {
          id: c.id,
          name: c.name,
          // v1.7.x 陆衡（班级归属 bug 修）：实时按 user.classId 统计，studentIds 是 dead 数据。
          studentCount: (db.users || []).filter(u => Number(u.classId) === Number(c.id) && u.schoolRole !== 'homeroom-teacher').length,
          homeroomTeacher: ht
            ? { id: ht.id, username: ht.username, avatarId: Number(ht.avatarId || 1) }
            : null,
        };
      });

    // 本校所有 schoolRole=teacher/homeroom-teacher 的用户
    const teachers = (db.users || [])
      .filter(u => Number(u.schoolId) === schoolId
        && (u.schoolRole === 'teacher' || u.schoolRole === 'homeroom-teacher')
        && !u.disabled)
      .map(u => ({
        id: u.id,
        username: u.username,
        schoolRole: u.schoolRole,
        avatarId: Number(u.avatarId || 1),
      }));

    // 学生数 = 本校 schoolRole === 'member' 且未 disabled
    const studentUsers = (db.users || []).filter(u =>
      Number(u.schoolId) === schoolId && u.schoolRole === 'member' && !u.disabled);
    const studentCount = studentUsers.length;
    const today = todayISO();
    let activeToday = 0;
    for (const u of studentUsers) {
      const sessions = safeSessions(u);
      if (sessions.some(s => dayKey(s && s.at) === today)) activeToday++;
    }

    res.json({
      school: {
        id: school.id,
        name: school.name,
        code: school.code,
        city: school.city || '',
        bureauId: school.bureauId || null,
      },
      classes,
      teachers,
      studentCount,
      activeToday,
    });
  });

  app.get('/api/principal/classes/:classId', requireAuth, requirePrincipal, async (req, res) => {
    const db = req._pDb || await loadDb();
    const school = req._pSchool;
    const klass = (db.classes || []).find(c =>
      Number(c.id) === Number(req.params.classId) && Number(c.schoolId) === Number(school.id));
    if (!klass) return res.status(404).json({ error: '班级不存在或不属于本校' });

    const ht = (db.users || []).find(u => Number(u.id) === Number(klass.homeroomTeacherId)) || null;
    // v1.7.x 陆衡（班级归属 bug 修）：按 user.classId 查，不依赖 dead 的 studentIds。
    const students = (db.users || [])
      .filter(u => Number(u.classId) === Number(klass.id) && !u.disabled && u.schoolRole !== 'homeroom-teacher')
      .map(studentOverview);

    res.json({
      class: { id: klass.id, name: klass.name, schoolId: klass.schoolId },
      homeroomTeacher: ht
        ? { id: ht.id, username: ht.username, avatarId: Number(ht.avatarId || 1) }
        : null,
      students,
    });
  });

  app.post('/api/principal/teachers/:userId/appoint', requireAuth, requirePrincipal, async (req, res, next) => {
    try {
      const classId = Number(req.body?.classId);
      if (!Number.isFinite(classId)) throw Object.assign(new Error('classId 必填'), { status: 400 });
      const out = await mutateDb(async db => {
        const school = db.schools.find(s => Number(s.principalUserId) === Number(req.session.userId));
        if (!school) throw Object.assign(new Error('校园不存在'), { status: 403 });
        const klass = (db.classes || []).find(c =>
          Number(c.id) === classId && Number(c.schoolId) === Number(school.id));
        if (!klass) throw Object.assign(new Error('班级不存在或不属于本校'), { status: 404 });
        const teacher = db.users.find(u => Number(u.id) === Number(req.params.userId));
        if (!teacher) throw Object.assign(new Error('用户不存在'), { status: 404 });
        if (Number(teacher.schoolId) !== Number(school.id)) {
          throw Object.assign(new Error('该用户不在本校'), { status: 400 });
        }
        if (teacher.schoolRole !== 'teacher' && teacher.schoolRole !== 'homeroom-teacher') {
          throw Object.assign(new Error('该用户不是教师'), { status: 400 });
        }
        klass.homeroomTeacherId = teacher.id;
        teacher.schoolRole = 'homeroom-teacher';
        db.audit.push({
          at: new Date().toISOString(),
          type: 'principal-appoint-homeroom',
          userId: req.session.userId,
          targetUserId: teacher.id,
          classId: klass.id,
          schoolId: school.id,
        });
        return { class: klass, teacher: { id: teacher.id, username: teacher.username, schoolRole: teacher.schoolRole } };
      });
      res.json(out);
    } catch (err) { next(err); }
  });

  app.post('/api/principal/teachers/:userId/dismiss', requireAuth, requirePrincipal, async (req, res, next) => {
    try {
      const reason = String(req.body?.reason || '').trim().slice(0, 200);
      const out = await mutateDb(async db => {
        const school = db.schools.find(s => Number(s.principalUserId) === Number(req.session.userId));
        if (!school) throw Object.assign(new Error('校园不存在'), { status: 403 });
        const teacher = db.users.find(u => Number(u.id) === Number(req.params.userId));
        if (!teacher) throw Object.assign(new Error('用户不存在'), { status: 404 });
        if (Number(teacher.schoolId) !== Number(school.id)) {
          throw Object.assign(new Error('该用户不在本校'), { status: 400 });
        }
        if (teacher.schoolRole !== 'homeroom-teacher') {
          throw Object.assign(new Error('该用户不是班主任'), { status: 400 });
        }
        // 解除班主任绑定
        for (const c of (db.classes || [])) {
          if (Number(c.homeroomTeacherId) === Number(teacher.id)) c.homeroomTeacherId = null;
        }
        teacher.schoolRole = 'teacher';
        db.audit.push({
          at: new Date().toISOString(),
          type: 'principal-dismiss-homeroom',
          userId: req.session.userId,
          targetUserId: teacher.id,
          schoolId: school.id,
          reason: reason || null,
        });
        return { teacher: { id: teacher.id, username: teacher.username, schoolRole: teacher.schoolRole } };
      });
      res.json(out);
    } catch (err) { next(err); }
  });

  app.get('/api/principal/audit', requireAuth, requirePrincipal, async (req, res) => {
    const db = req._pDb || await loadDb();
    const school = req._pSchool;
    const schoolId = Number(school.id);
    const schoolUserIds = new Set((db.users || [])
      .filter(u => Number(u.schoolId) === schoolId)
      .map(u => Number(u.id)));
    const audit = (db.audit || []).filter(a => {
      if (a && Number(a.schoolId) === schoolId) return true;
      if (a && a.targetUserId != null && schoolUserIds.has(Number(a.targetUserId))) return true;
      return false;
    }).slice(-200).reverse();
    res.json({ audit });
  });

  // 校长建班（v1.0 韩明）。之前 POST /api/admin/classes 走 requireAdmin，校长无权限。
  // 现在校长可在本校创建班级；schoolId 强制取 req._pSchool.id，不接受 body 注入。
  app.post('/api/principal/classes', requireAuth, requirePrincipal, async (req, res, next) => {
    try {
      const name = String(req.body?.name || '').trim();
      if (name.length < 1 || name.length > 30) {
        throw Object.assign(new Error('班级名长度需为 1-30 字'), { status: 400 });
      }
      const out = await mutateDb(async db => {
        // 重新从 db 拉学校，避免使用中间件挂的旧引用（mutateDb 内必须用最新 db）
        const school = (db.schools || []).find(s =>
          Number(s.principalUserId) === Number(req.session.userId));
        if (!school) throw Object.assign(new Error('校长未关联学校'), { status: 403 });
        db.classes ||= [];
        db.nextClassId ||= 1;
        const cls = {
          id: db.nextClassId++,
          schoolId: school.id,
          name,
          homeroomTeacherId: null,
          studentIds: [],
          createdAt: new Date().toISOString(),
        };
        db.classes.push(cls);
        db.audit.push({
          at: cls.createdAt,
          type: 'principal-create-class',
          userId: req.session.userId,
          classId: cls.id,
          schoolId: school.id,
        });
        return cls;
      });
      res.status(201).json({ class: out });
    } catch (err) { next(err); }
  });

  // ============================================================
  //  E. requireBureauOfficer
  // ============================================================
  function requireBureauOfficer(req, res, next) {
    (async () => {
      if (!req.session || !req.session.userId) return res.status(401).json({ error: '未登录' });
      const db = await loadDb();
      const user = (db.users || []).find(u => u.id === req.session.userId);
      if (!user || user.disabled) return res.status(403).json({ error: '账号已停用' });
      if (user.schoolRole !== 'bureau-officer') return res.status(403).json({ error: '需要教育局权限' });
      const bureau = (db.educationBureaus || []).find(b =>
        Array.isArray(b.officerIds) && b.officerIds.map(Number).includes(Number(user.id)));
      if (!bureau) return res.status(403).json({ error: '账号未绑定任何教育局' });
      req._bUser = user;
      req._bBureau = bureau;
      req._bDb = db;
      next();
    })().catch(next);
  }

  // ============================================================
  //  F. 教育局 API
  // ============================================================
  app.get('/api/bureau/me', requireAuth, requireBureauOfficer, async (req, res) => {
    const db = req._bDb || await loadDb();
    const bureau = req._bBureau;
    // 学校筛选：优先 bureau.schoolIds，回退到 city 匹配
    const bureauSchoolIds = new Set((bureau.schoolIds || []).map(Number));
    const schools = (db.schools || []).filter(s =>
      bureauSchoolIds.has(Number(s.id))
      || (s.city && bureau.city && s.city === bureau.city));

    const schoolIdSet = new Set(schools.map(s => Number(s.id)));
    const usersInScope = (db.users || []).filter(u =>
      u.schoolId != null && schoolIdSet.has(Number(u.schoolId)) && !u.disabled);

    const totalStudents = usersInScope.filter(u => u.schoolRole === 'member').length;
    const totalTeachers = usersInScope.filter(u =>
      u.schoolRole === 'teacher' || u.schoolRole === 'homeroom-teacher').length;

    const today = todayISO();
    const activeSchools = (() => {
      const set = new Set();
      for (const u of usersInScope) {
        if (u.schoolRole !== 'member') continue;
        const sessions = safeSessions(u);
        if (sessions.some(s => dayKey(s && s.at) === today)) {
          set.add(Number(u.schoolId));
        }
      }
      return set.size;
    })();

    res.json({
      bureau: {
        id: bureau.id,
        name: bureau.name,
        city: bureau.city,
      },
      schools: schools.map(s => ({
        id: s.id,
        name: s.name,
        code: s.code,
        city: s.city || '',
        active: s.active !== false,
        principalUserId: s.principalUserId || null,
      })),
      summary: { totalStudents, totalTeachers, activeSchools },
    });
  });

  app.get('/api/bureau/schools/:schoolId', requireAuth, requireBureauOfficer, async (req, res) => {
    const db = req._bDb || await loadDb();
    const bureau = req._bBureau;
    const school = (db.schools || []).find(s => Number(s.id) === Number(req.params.schoolId));
    if (!school) return res.status(404).json({ error: '学校不存在' });

    const bureauSchoolIds = new Set((bureau.schoolIds || []).map(Number));
    const inScope = bureauSchoolIds.has(Number(school.id))
      || (school.city && bureau.city && school.city === bureau.city);
    if (!inScope) return res.status(403).json({ error: '该学校不属于本教育局辖区' });

    const principal = (db.users || []).find(u => Number(u.id) === Number(school.principalUserId)) || null;
    const classes = (db.classes || [])
      .filter(c => Number(c.schoolId) === Number(school.id))
      .map(c => ({
        id: c.id,
        name: c.name,
        homeroomTeacherId: c.homeroomTeacherId || null,
        // v1.7.x 陆衡（班级归属 bug 修）：实时按 user.classId 统计。
        studentCount: (db.users || []).filter(u => Number(u.classId) === Number(c.id) && u.schoolRole !== 'homeroom-teacher').length,
      }));
    const schoolUsers = (db.users || []).filter(u =>
      Number(u.schoolId) === Number(school.id) && !u.disabled);
    const teacherCount = schoolUsers.filter(u =>
      u.schoolRole === 'teacher' || u.schoolRole === 'homeroom-teacher').length;
    const studentCount = schoolUsers.filter(u => u.schoolRole === 'member').length;

    res.json({
      school: {
        id: school.id,
        name: school.name,
        code: school.code,
        city: school.city || '',
        active: school.active !== false,
      },
      principal: principal
        ? { id: principal.id, username: principal.username, avatarId: Number(principal.avatarId || 1) }
        : null,
      classes,
      teacherCount,
      studentCount,
    });
  });

  app.post('/api/bureau/schools/:schoolId/principal', requireAuth, requireBureauOfficer, async (req, res, next) => {
    try {
      const userId = Number(req.body?.userId);
      if (!Number.isFinite(userId)) throw Object.assign(new Error('userId 必填'), { status: 400 });
      const out = await mutateDb(async db => {
        const bureau = (db.educationBureaus || []).find(b =>
          Array.isArray(b.officerIds) && b.officerIds.map(Number).includes(Number(req.session.userId)));
        if (!bureau) throw Object.assign(new Error('教育局不存在'), { status: 403 });
        const school = db.schools.find(s => Number(s.id) === Number(req.params.schoolId));
        if (!school) throw Object.assign(new Error('学校不存在'), { status: 404 });
        const bureauSchoolIds = new Set((bureau.schoolIds || []).map(Number));
        const inScope = bureauSchoolIds.has(Number(school.id))
          || (school.city && bureau.city && school.city === bureau.city);
        if (!inScope) throw Object.assign(new Error('该学校不属于本教育局辖区'), { status: 403 });

        const user = db.users.find(u => Number(u.id) === userId);
        if (!user) throw Object.assign(new Error('用户不存在'), { status: 404 });
        // 前提：user 已在本市（本教育局辖区任一学校）
        if (user.schoolId == null) {
          throw Object.assign(new Error('该用户尚未加入辖区学校'), { status: 400 });
        }
        const userSchool = db.schools.find(s => Number(s.id) === Number(user.schoolId));
        const userInBureauCity = userSchool && bureau.city && userSchool.city === bureau.city;
        if (!userInBureauCity && !bureauSchoolIds.has(Number(user.schoolId))) {
          throw Object.assign(new Error('该用户不在本教育局辖区'), { status: 400 });
        }
        school.principalUserId = user.id;
        user.schoolId = school.id;
        user.schoolRole = 'principal';
        db.audit.push({
          at: new Date().toISOString(),
          type: 'bureau-appoint-principal',
          userId: req.session.userId,
          targetUserId: user.id,
          schoolId: school.id,
          bureauId: bureau.id,
        });
        return {
          school: { id: school.id, name: school.name, principalUserId: school.principalUserId },
          user: { id: user.id, username: user.username, schoolRole: user.schoolRole },
        };
      });
      res.json(out);
    } catch (err) { next(err); }
  });

  app.post('/api/bureau/schools', requireAuth, requireBureauOfficer, async (req, res, next) => {
    try {
      const name = String(req.body?.name || '').trim();
      const city = String(req.body?.city || '').trim();
      const code = String(req.body?.code || '').trim().slice(0, 32);
      const principalUserId = req.body?.principalUserId != null ? Number(req.body.principalUserId) : null;
      if (name.length < 2 || name.length > 60) throw Object.assign(new Error('学校名称需为 2-60 字'), { status: 400 });
      if (!city) throw Object.assign(new Error('city 必填'), { status: 400 });
      if (!code) throw Object.assign(new Error('code 必填'), { status: 400 });

      const out = await mutateDb(async db => {
        const bureau = (db.educationBureaus || []).find(b =>
          Array.isArray(b.officerIds) && b.officerIds.map(Number).includes(Number(req.session.userId)));
        if (!bureau) throw Object.assign(new Error('教育局不存在'), { status: 403 });
        if (city !== bureau.city) {
          throw Object.assign(new Error(`city 必须等于本教育局所在市（${bureau.city}）`), { status: 400 });
        }
        db.schools ||= [];
        db.nextSchoolId ||= 1;
        // code 唯一性粗校验
        if (db.schools.some(s => s.code === code)) {
          throw Object.assign(new Error('code 已存在'), { status: 409 });
        }
        const school = {
          id: db.nextSchoolId++,
          name,
          code,
          inviteCode: '',  // 教育局创建的学校先不带邀请码，等校长/admin 后续设置
          city,
          description: '',
          active: true,
          bureauId: bureau.id,
          principalUserId: null,
          createdAt: new Date().toISOString(),
          createdBy: req.session.userId,
        };

        if (Number.isFinite(principalUserId)) {
          const principalUser = db.users.find(u => Number(u.id) === principalUserId);
          if (!principalUser) throw Object.assign(new Error('指定的校长用户不存在'), { status: 404 });
          school.principalUserId = principalUser.id;
          principalUser.schoolId = school.id;
          principalUser.schoolRole = 'principal';
        }

        db.schools.push(school);
        bureau.schoolIds = Array.from(new Set([...(bureau.schoolIds || []).map(Number), school.id]));

        db.audit.push({
          at: school.createdAt,
          type: 'bureau-create-school',
          userId: req.session.userId,
          schoolId: school.id,
          bureauId: bureau.id,
        });
        return school;
      });
      res.status(201).json({ school: out });
    } catch (err) { next(err); }
  });
}
