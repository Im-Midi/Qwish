// test/teacher.test.mjs
// 教师 dashboard API 测试 — Wave 3-C 柯林
//
// 设计说明：
// - 本文件分两部分。
//   1) 离线 shape 测试：用 stub app + 假 loadDb 直接调用 registerTeacherRoutes，
//      逐条命中每个 router handler，断言 status & 返回 JSON 形状。这部分不依赖
//      真正的 express、不依赖 server/index.mjs 启动，对 mount 滞后/CI 慢启动友好。
//   2) Live integration：spawn 起真实 server/index.mjs，走 admin 建校、提升教师、
//      教师登录和学生进度查询，锁住教师 dashboard 的上线链路。

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerTeacherRoutes } from '../server/routes-teacher.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

// ---------- 基础设施：stub express app + 假请求 ----------

function makeStubApp() {
  const routes = new Map(); // key: METHOD + ' ' + path => { middlewares, handler }
  const register = (method) => (routePath, ...fns) => {
    const handler = fns[fns.length - 1];
    const middlewares = fns.slice(0, -1);
    routes.set(method + ' ' + routePath, { middlewares, handler });
  };
  return {
    get: register('GET'),
    post: register('POST'),
    put: register('PUT'),
    patch: register('PATCH'),
    delete: register('DELETE'),
    _routes: routes,
  };
}

function makeRes() {
  const res = {
    statusCode: 200,
    body: null,
    headers: {},
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
    setHeader(k, v) { this.headers[k] = v; return this; },
  };
  return res;
}

async function runRoute(app, key, req) {
  const route = app._routes.get(key);
  assert.ok(route, `route ${key} not registered`);
  const res = makeRes();
  // 依次执行 middlewares（next-style），最后执行 handler
  for (const mw of route.middlewares) {
    let nextCalled = false;
    let nextErr = null;
    await new Promise((resolve, reject) => {
      try {
        const r = mw(req, res, (err) => {
          nextCalled = true;
          nextErr = err || null;
          resolve();
        });
        if (r && typeof r.then === 'function') r.then(() => { if (!nextCalled) resolve(); }, reject);
        // 如果 middleware 直接 res.json / res.status().json() 而不 next，
        // 也认为 handler chain 终止
        setImmediate(() => { if (!nextCalled) resolve(); });
      } catch (e) { reject(e); }
    });
    if (nextErr) throw nextErr;
    if (!nextCalled) return res; // 中间件提前响应
  }
  await route.handler(req, res);
  return res;
}

// ---------- LIVE HTTP helpers ----------

let livePhoneSeed = 63000000;

async function liveRequest(base, method, url, { cookie = '', body } = {}) {
  const res = await fetch(base + url, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(cookie ? { cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  return {
    status: res.status,
    json,
    cookie: res.headers.get('set-cookie')?.split(';')[0] || cookie,
  };
}

async function startLiveServer(t) {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-teacher-'));
  const dbFile = path.join(dir, 'db.json');
  const questionBankDir = path.join(dir, 'question-bank');
  const learningPathDir = path.join(dir, 'learning-paths');
  await cp(path.join(REPO_ROOT, 'server', 'data', 'question-bank'), questionBankDir, { recursive: true });
  await cp(path.join(REPO_ROOT, 'server', 'data', 'learning-paths'), learningPathDir, { recursive: true });
  await writeFile(dbFile, JSON.stringify({
    users: [],
    nextUserId: 1,
    schools: [],
    nextSchoolId: 1,
    audit: [],
  }, null, 2));

  const port = 27000 + Math.floor(Math.random() * 10000);
  const child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      PET_PARADISE_DATA_DIR: dir,
      PET_PARADISE_DB_FILE: dbFile,
      PET_PARADISE_QUESTION_BANK_DIR: questionBankDir,
      PET_PARADISE_LEARNING_PATH_DIR: learningPathDir,
      SESSION_SECRET: 'ci-test-secret-32-chars-do-not-use-prod',
      PET_PARADISE_ADMIN_PASSWORD: 'TestAdmin_2026',
      PET_PARADISE_ALLOW_FIRST_ADMIN: '1',
      PET_PARADISE_DISABLE_RATELIMIT: '1',
      PET_PARADISE_DISABLE_CSRF: '1',
      PET_PARADISE_DISABLE_MODE_GATING: '1',
      DATA_STORE: 'json',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let logs = '';
  let exited = false;
  child.stdout.on('data', d => { logs += d; });
  child.stderr.on('data', d => { logs += d; });
  child.once('exit', () => { exited = true; });
  t.after(async () => {
    if (!exited) {
      child.kill('SIGTERM');
      await new Promise(resolve => child.once('exit', resolve));
    }
    await rm(dir, { recursive: true, force: true });
  });

  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 120; i++) {
    try {
      const res = await fetch(base + '/api/health');
      if (res.ok) return { base, dbFile, logs: () => logs };
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 80));
  }
  throw new Error('teacher live server did not start: ' + logs);
}

async function registerLiveUser(base, {
  username,
  phone = `139${String(livePhoneSeed++).padStart(8, '0')}`,
  password = 'secret123',
  age = 18,
  grade = 12,
  schoolId,
  role,
} = {}) {
  const body = { phone, username, password, passwordConfirm: password, age, grade };
  if (schoolId !== undefined) body.schoolId = schoolId;
  if (role) body.role = role;
  const res = await liveRequest(base, 'POST', '/api/register', { body });
  assert.equal(res.status, 200, `register ${username}: ${JSON.stringify(res.json)}`);
  return { ...res, phone, password };
}

async function bootstrapTeacherFixture(t) {
  const server = await startLiveServer(t);
  const { base } = server;
  const admin = await registerLiveUser(base, { username: 't_admin', age: 30, grade: 12 });

  const schoolRes = await liveRequest(base, 'POST', '/api/admin/schools', {
    cookie: admin.cookie,
    body: { name: '教师测试一小', code: 'teacher-live', inviteCode: 'TLIVE001', city: 'Beijing' },
  });
  assert.equal(schoolRes.status, 201, `create school: ${JSON.stringify(schoolRes.json)}`);
  const school = schoolRes.json.school;

  const otherSchoolRes = await liveRequest(base, 'POST', '/api/admin/schools', {
    cookie: admin.cookie,
    body: { name: '教师测试二小', code: 'teacher-other', inviteCode: 'TOTHER001', city: 'Beijing' },
  });
  assert.equal(otherSchoolRes.status, 201, `create other school: ${JSON.stringify(otherSchoolRes.json)}`);
  const otherSchool = otherSchoolRes.json.school;

  const teacher = await registerLiveUser(base, { username: 't_teacher', age: 28, grade: 12 });
  const student = await registerLiveUser(base, { username: 't_student', age: 10, grade: 4, schoolId: school.id });
  const outsideStudent = await registerLiveUser(base, { username: 't_outside', age: 11, grade: 5, schoolId: otherSchool.id });

  const promote = await liveRequest(base, 'PATCH', `/api/admin/users/${teacher.json.user.id}`, {
    cookie: admin.cookie,
    body: { schoolId: school.id, schoolRole: 'teacher' },
  });
  assert.equal(promote.status, 200, `promote teacher: ${JSON.stringify(promote.json)}`);
  assert.equal(promote.json.user.schoolRole, 'teacher');
  assert.equal(promote.json.user.schoolId, school.id);

  const teacherLogin = await liveRequest(base, 'POST', '/api/login', {
    body: { phone: teacher.phone, password: teacher.password },
  });
  assert.equal(teacherLogin.status, 200, `teacher login: ${JSON.stringify(teacherLogin.json)}`);

  return {
    ...server,
    admin,
    school,
    otherSchool,
    teacher,
    teacherCookie: teacherLogin.cookie,
    student,
    outsideStudent,
  };
}

// ---------- 一个最小可用的假数据库 ----------

const GAME_DAY_OFFSET_MS = 8 * 3600 * 1000;
const gameDayISO = (d = new Date()) => new Date(d.getTime() + GAME_DAY_OFFSET_MS).toISOString().slice(0, 10);
const todayISO = () => gameDayISO();
const daysAgoISO = (n) => {
  const d = new Date(Date.now() + GAME_DAY_OFFSET_MS);
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};

function makeFakeDb() {
  return {
    users: [
      // 教师 t1，学校 1
      { id: 1, username: 't1', schoolId: 1, schoolRole: 'teacher', disabled: false,
        learning: { streak: 0, sessions: [] } },
      // 学生 s1，学校 1
      { id: 2, username: 's1', schoolId: 1, schoolRole: 'member', disabled: false,
        learning: {
          streak: 3, bestStreak: 5, wrongBook: [
            { id: 'w1', at: todayISO() + 'T00:00:00.000Z', question: '1+1', answer: '2', given: '3', subject: 'math', difficulty: 'easy', knowledgePoint: 'add' }
          ],
          sessions: [
            { at: todayISO() + 'T00:00:00.000Z', subject: 'math', total: 10, correct: 8 },
            { at: daysAgoISO(2) + 'T00:00:00.000Z', subject: 'english', total: 5, correct: 2 },
          ]},
      },
      // 学生 s2，学校 1（无任何 sessions）
      { id: 3, username: 's2', schoolId: 1, schoolRole: 'member', disabled: false,
        learning: { streak: 0, sessions: [] } },
      // 学生 s3，学校 2（不属于 t1 的学校）
      { id: 4, username: 's3', schoolId: 2, schoolRole: 'member', disabled: false,
        learning: { streak: 0, sessions: [] } },
      // disabled 学生（不应出现在 student 列表里）
      { id: 5, username: 's4_dis', schoolId: 1, schoolRole: 'member', disabled: true,
        learning: { streak: 0, sessions: [] } },
    ],
    schools: [
      { id: 1, name: '一小', active: true },
      { id: 2, name: '二小', active: true },
    ],
  };
}

// 模仿 server/index.mjs 中 requireAuth：仅检查 session
function makeRequireAuth() {
  return function requireAuth(req, res, next) {
    if (!req.session || !req.session.userId) {
      return res.status(401).json({ error: '未登录' });
    }
    next();
  };
}

function buildDeps(dbRef) {
  return {
    requireAuth: makeRequireAuth(),
    loadDb: async () => dbRef.current,
  };
}

// ---------- 测试 ----------

test('registerTeacherRoutes export shape', () => {
  assert.equal(typeof registerTeacherRoutes, 'function');
  // 至少接受 (app, deps) 两个形参
  assert.ok(registerTeacherRoutes.length >= 2, `expected arity>=2 got ${registerTeacherRoutes.length}`);
});

test('registerTeacherRoutes 注册 4 条 teacher 路由', () => {
  const app = makeStubApp();
  const dbRef = { current: makeFakeDb() };
  registerTeacherRoutes(app, buildDeps(dbRef));
  assert.ok(app._routes.has('GET /api/teacher/me'));
  assert.ok(app._routes.has('GET /api/teacher/students'));
  assert.ok(app._routes.has('GET /api/teacher/students/:userId/progress'));
  assert.ok(app._routes.has('GET /api/teacher/school/summary'));
});

test('GET /api/teacher/me 未登录 -> 401', async () => {
  const app = makeStubApp();
  const dbRef = { current: makeFakeDb() };
  registerTeacherRoutes(app, buildDeps(dbRef));
  const res = await runRoute(app, 'GET /api/teacher/me', { session: null });
  assert.equal(res.statusCode, 401);
  assert.match(String(res.body?.error || ''), /未登录/);
});

test('GET /api/teacher/me 非教师 -> 403', async () => {
  const app = makeStubApp();
  const dbRef = { current: makeFakeDb() };
  registerTeacherRoutes(app, buildDeps(dbRef));
  // userId=2 是 s1（学生）
  const res = await runRoute(app, 'GET /api/teacher/me', { session: { userId: 2 } });
  assert.equal(res.statusCode, 403);
  assert.match(String(res.body?.error || ''), /教师/);
});

test('GET /api/teacher/me 教师身份 -> 200 with school + students', async () => {
  const app = makeStubApp();
  const dbRef = { current: makeFakeDb() };
  registerTeacherRoutes(app, buildDeps(dbRef));
  const res = await runRoute(app, 'GET /api/teacher/me', { session: { userId: 1 } });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.school.id, 1);
  assert.equal(res.body.school.name, '一小');
  assert.equal(res.body.teacher.id, 1);
  assert.equal(res.body.teacher.schoolRole, 'teacher');
  // students 只含本校 + 未停用：s1, s2（共 2 个）
  assert.equal(Array.isArray(res.body.students), true);
  assert.equal(res.body.students.length, 2);
});

test('GET /api/teacher/students 教师身份 -> students 形状完整', async () => {
  const app = makeStubApp();
  const dbRef = { current: makeFakeDb() };
  registerTeacherRoutes(app, buildDeps(dbRef));
  const res = await runRoute(app, 'GET /api/teacher/students', { session: { userId: 1 } });
  assert.equal(res.statusCode, 200);
  assert.equal(Array.isArray(res.body.students), true);
  // 至少包含 s1
  const s1 = res.body.students.find(s => s.username === 's1');
  assert.ok(s1, 's1 should be in returned students');
  // 必需字段 id, username, accuracy7d, sessionsToday, streak
  for (const key of ['id', 'username', 'accuracy7d', 'sessionsToday', 'streak']) {
    assert.ok(key in s1, `expected key ${key} in student overview, got: ${Object.keys(s1).join(',')}`);
  }
  // s1 今天 math 10 题对 8 题，最近 7 天还包括 2 天前 english 5 对 2 ->
  // accuracy7d = (8+2)/(10+5) = 10/15 ≈ 0.6667
  assert.ok(Math.abs(s1.accuracy7d - 10 / 15) < 1e-9, `accuracy7d=${s1.accuracy7d}`);
  assert.equal(s1.sessionsToday, 1);
  assert.equal(s1.streak, 3);
  // 不应包含 disabled 学生 s4_dis
  assert.equal(res.body.students.some(s => s.username === 's4_dis'), false);
  // 不应包含外校学生 s3
  assert.equal(res.body.students.some(s => s.username === 's3'), false);
});

test('GET /api/teacher/students 学生身份 -> 403', async () => {
  const app = makeStubApp();
  const dbRef = { current: makeFakeDb() };
  registerTeacherRoutes(app, buildDeps(dbRef));
  const res = await runRoute(app, 'GET /api/teacher/students', { session: { userId: 2 } });
  assert.equal(res.statusCode, 403);
});

test('GET /api/teacher/students/:userId/progress 教师身份 -> 200 with user/subjects/last7d/wrongBook', async () => {
  const app = makeStubApp();
  const dbRef = { current: makeFakeDb() };
  registerTeacherRoutes(app, buildDeps(dbRef));
  const res = await runRoute(app, 'GET /api/teacher/students/:userId/progress', {
    session: { userId: 1 }, params: { userId: '2' },
  });
  assert.equal(res.statusCode, 200);
  assert.ok(res.body.user);
  assert.equal(res.body.user.id, 2);
  assert.equal(res.body.user.username, 's1');
  assert.equal(res.body.user.streak, 3);
  assert.ok(Array.isArray(res.body.subjects));
  // subjects 应覆盖 math/english/chinese/science/logic
  const keys = res.body.subjects.map(s => s.key).sort();
  assert.deepEqual(keys, ['chinese', 'english', 'logic', 'math', 'science']);
  const math = res.body.subjects.find(s => s.key === 'math');
  assert.equal(math.total, 10);
  assert.equal(math.correct, 8);
  assert.ok(Math.abs(math.rate - 0.8) < 1e-9);
  // last7d 必须是 7 个槽，按升序日期
  assert.equal(Array.isArray(res.body.last7d), true);
  assert.equal(res.body.last7d.length, 7);
  for (let i = 1; i < 7; i++) {
    assert.ok(res.body.last7d[i - 1].date < res.body.last7d[i].date,
      `last7d not ascending: ${res.body.last7d[i - 1].date} vs ${res.body.last7d[i].date}`);
  }
  // wrongBook 至少包含 1 条
  assert.equal(Array.isArray(res.body.wrongBook), true);
  assert.equal(res.body.wrongBook.length, 1);
  assert.equal(res.body.wrongBook[0].id, 'w1');
});

test('GET /api/teacher/students/:userId/progress 学生不属于本校 -> 404', async () => {
  const app = makeStubApp();
  const dbRef = { current: makeFakeDb() };
  registerTeacherRoutes(app, buildDeps(dbRef));
  // userId=4 是 s3（学校 2），t1 是学校 1 的教师
  const res = await runRoute(app, 'GET /api/teacher/students/:userId/progress', {
    session: { userId: 1 }, params: { userId: '4' },
  });
  assert.equal(res.statusCode, 404);
  assert.match(String(res.body?.error || ''), /不存在|不在你的班级/);
});

test('GET /api/teacher/students/:userId/progress 不存在的 userId -> 404', async () => {
  const app = makeStubApp();
  const dbRef = { current: makeFakeDb() };
  registerTeacherRoutes(app, buildDeps(dbRef));
  const res = await runRoute(app, 'GET /api/teacher/students/:userId/progress', {
    session: { userId: 1 }, params: { userId: '99999' },
  });
  assert.equal(res.statusCode, 404);
});

test('GET /api/teacher/school/summary 教师身份 -> 200 with aggregate counters', async () => {
  const app = makeStubApp();
  const dbRef = { current: makeFakeDb() };
  registerTeacherRoutes(app, buildDeps(dbRef));
  const res = await runRoute(app, 'GET /api/teacher/school/summary', { session: { userId: 1 } });
  assert.equal(res.statusCode, 200);
  // s1 + s2 = 2 个学生（s4_dis 停用，s3 外校）
  assert.equal(res.body.totalStudents, 2);
  // 只有 s1 今天有 session
  assert.equal(res.body.activeToday, 1);
  assert.equal(typeof res.body.avgAccuracy, 'number');
  // weakestSubject 在最近 7 天 english 命中率 0.4 < math 0.8，所以是 english
  assert.equal(res.body.weakestSubject, 'english');
});

// ---------- Live integration（end-to-end） ----------

test('LIVE: GET /api/teacher/me 未登录返回 401（spawn server）', async (t) => {
  const { base } = await startLiveServer(t);
  const res = await liveRequest(base, 'GET', '/api/teacher/me');
  assert.equal(res.status, 401);
  assert.match(String(res.json?.error || ''), /未登录/);
});

test('LIVE: GET /api/teacher/students 教师身份返回 200', async (t) => {
  const fx = await bootstrapTeacherFixture(t);

  const me = await liveRequest(fx.base, 'GET', '/api/teacher/me', { cookie: fx.teacherCookie });
  assert.equal(me.status, 200, `teacher me: ${JSON.stringify(me.json)}`);
  assert.equal(me.json.school.id, fx.school.id);
  assert.equal(me.json.teacher.id, fx.teacher.json.user.id);
  assert.equal(me.json.teacher.schoolRole, 'teacher');

  const list = await liveRequest(fx.base, 'GET', '/api/teacher/students', { cookie: fx.teacherCookie });
  assert.equal(list.status, 200, `teacher students: ${JSON.stringify(list.json)}`);
  assert.equal(Array.isArray(list.json.students), true);
  assert.ok(list.json.students.some(s => s.id === fx.student.json.user.id), 'same-school student should be visible');
  assert.equal(list.json.students.some(s => s.id === fx.outsideStudent.json.user.id), false, 'cross-school student must not be visible');
  assert.equal(list.json.students.some(s => s.id === fx.teacher.json.user.id), false, 'teacher must not be listed as a student');
});

test('LIVE: GET /api/teacher/students/:userId/progress 跨校 404', async (t) => {
  const fx = await bootstrapTeacherFixture(t);

  const sameSchool = await liveRequest(fx.base, 'GET', `/api/teacher/students/${fx.student.json.user.id}/progress`, {
    cookie: fx.teacherCookie,
  });
  assert.equal(sameSchool.status, 200, `same-school progress: ${JSON.stringify(sameSchool.json)}`);
  assert.equal(sameSchool.json.user.id, fx.student.json.user.id);
  assert.equal(Array.isArray(sameSchool.json.subjects), true);
  assert.equal(sameSchool.json.last7d.length, 7);

  const crossSchool = await liveRequest(fx.base, 'GET', `/api/teacher/students/${fx.outsideStudent.json.user.id}/progress`, {
    cookie: fx.teacherCookie,
  });
  assert.equal(crossSchool.status, 404);
  assert.match(String(crossSchool.json?.error || ''), /不存在|不在你的班级/);
});
