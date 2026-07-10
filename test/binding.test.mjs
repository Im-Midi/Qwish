// test/binding.test.mjs
// 多角色绑定 + 监护人 + admin 强化 API 测试 — Wave v1.0 柯林
//
// 设计说明：
// - 风格沿用 test/teacher.test.mjs：stub express app + 假 loadDb，直接调
//   register*Routes 注册的 handler，断言 status & JSON 形状。
//   * 不 spawn server / 不依赖 mount lag
//   * 不读真磁盘 / 不接 MySQL
// - 接口契约引用 docs/ADR-multi-role-binding-2026-05-23.md §4，并同步
//   docs/LAUNCH_CHECKLIST.md 的 guardian-bind 防手机号枚举要求。
//
// TODO（柯林，v1.1）：
//   1) 把 LIVE 段补全，用 spawn server 跑端到端
//   2) /api/guardian/set-time-limit/:childId 用例补到 5 个
//   3) admin/bureaus / admin/classes 任命链做完整链路用例

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { registerBindingRoutes } from '../server/routes-binding.mjs';

// ---------- 基础设施：stub express app ----------

function makeStubApp() {
  const routes = new Map();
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
  return {
    statusCode: 200,
    body: null,
    headers: {},
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
    setHeader(k, v) { this.headers[k] = v; return this; },
  };
}

async function runRoute(app, key, req) {
  const route = app._routes.get(key);
  assert.ok(route, `route ${key} not registered`);
  const res = makeRes();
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
        setImmediate(() => { if (!nextCalled) resolve(); });
      } catch (e) { reject(e); }
    });
    if (nextErr) throw nextErr;
    if (!nextCalled) return res;
  }
  await route.handler(req, res);
  return res;
}

// ---------- 假数据库 ----------

const GRADE_LEVELS = [
  'kindergarten', 'g1', 'g2', 'g3', 'g4', 'g5', 'g6',
  'mg1', 'mg2', 'mg3', 'hg1', 'hg2', 'hg3',
  'college', 'master', 'phd',
];
const POSITIONS = ['student', 'parent', 'teacher', 'adult'];

function defaultUser(over = {}) {
  return {
    id: 0,
    phone: null,
    username: 'u',
    passwordHash: 'x',
    createdAt: new Date().toISOString(),
    lastLoginAt: null,
    gradeLevel: null,
    position: null,
    avatarId: 1,
    guardianUserId: null,
    dependentUserIds: [],
    dailyPlayTimeLimitMin: null,
    todayPlayTimeMin: 0,
    todayPlayDate: '',
    coins: 100,
    bound: false,
    schoolId: null,
    classId: null,
    schoolRole: 'member',
    disabled: false,
    items: [],
    ...over,
  };
}

function makeFakeDb() {
  return {
    users: [
      // 1: 未绑定的新用户
      defaultUser({ id: 1, username: 'newbie', phone: '13800000001' }),
      // 2: 已绑定的家长（监护人）
      defaultUser({ id: 2, username: 'mom', phone: '13800000002',
        bound: true, gradeLevel: 'adult'.includes('adult') ? 'college' : 'g1',
        position: 'parent', coins: 500, dependentUserIds: [3] }),
      // 3: 已绑定的小学生（已被 2 绑定）— 12 岁
      defaultUser({ id: 3, username: 'kid', phone: '13800000003',
        bound: true, gradeLevel: 'g5', position: 'student',
        coins: 50, guardianUserId: 2, dailyPlayTimeLimitMin: 60 }),
      // 4: 已绑定的高中生（≥16 岁）— 用于 bind-dependent 年龄拒绝
      defaultUser({ id: 4, username: 'teen', phone: '13800000004',
        bound: true, gradeLevel: 'hg2', position: 'student',
        coins: 0 }),
      // 5: admin
      defaultUser({ id: 5, username: 'root', phone: '13800000005',
        bound: true, schoolRole: 'admin', coins: 9999 }),
      // 6: 普通家长（未绑定孩子，余额低）
      defaultUser({ id: 6, username: 'dad', phone: '13800000006',
        bound: true, position: 'parent', coins: 5 }),
    ],
    schools: [],
    classes: [],
    educationBureaus: [],
    auditLogs: [],
  };
}

// ---------- middleware stubs ----------

function buildDeps(dbRef) {
  const requireAuth = (req, res, next) => {
    if (!req.session || !req.session.userId) {
      return res.status(401).json({ error: '未登录' });
    }
    next();
  };
  const requireAdmin = (req, res, next) => {
    const user = dbRef.current.users.find(u => u.id === req.session.userId);
    if (!user || user.schoolRole !== 'admin') {
      return res.status(403).json({ error: '需要管理员权限' });
    }
    next();
  };
  return {
    requireAuth,
    requireAdmin,
    loadDb: async () => dbRef.current,
    saveDb: async (db) => { dbRef.current = db; },
  };
}

// ---------- LIVE HTTP helpers ----------

let livePhoneSeed = 61000000;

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

async function startLiveServer(t, { allowFirstAdmin = '1' } = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-binding-'));
  const dbFile = path.join(dir, 'db.json');
  const questionBankDir = path.join(dir, 'question-bank');
  const learningPathDir = path.join(dir, 'learning-paths');
  await cp(path.resolve(import.meta.dirname, '../server/data/question-bank'), questionBankDir, { recursive: true });
  await cp(path.resolve(import.meta.dirname, '../server/data/learning-paths'), learningPathDir, { recursive: true });
  await writeFile(dbFile, JSON.stringify({ users: [], nextUserId: 1, audit: [] }, null, 2));

  const port = 25000 + Math.floor(Math.random() * 10000);
  const child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: {
      ...process.env,
      PORT: String(port),
      PET_PARADISE_DATA_DIR: dir,
      PET_PARADISE_DB_FILE: dbFile,
      PET_PARADISE_QUESTION_BANK_DIR: questionBankDir,
      PET_PARADISE_LEARNING_PATH_DIR: learningPathDir,
      SESSION_SECRET: 'ci-test-secret-32-chars-do-not-use-prod',
      PET_PARADISE_ADMIN_PASSWORD: 'TestAdmin_2026',
      PET_PARADISE_ALLOW_FIRST_ADMIN: allowFirstAdmin,
      PET_PARADISE_DISABLE_RATELIMIT: '1',
      PET_PARADISE_DISABLE_CSRF: '1',
      PET_PARADISE_DISABLE_MODE_GATING: '1',
      DATA_STORE: 'json',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout.on('data', d => { logs += d; });
  child.stderr.on('data', d => { logs += d; });
  t.after(async () => {
    child.kill('SIGTERM');
    await new Promise(resolve => child.once('exit', resolve));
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
  throw new Error('server did not start: ' + logs);
}

async function registerLiveUser(base, {
  username,
  phone = `139${String(livePhoneSeed++).padStart(8, '0')}`,
  password = 'secret123',
  age = 12,
  grade = 5,
  role,
} = {}) {
  const body = { phone, username, password, passwordConfirm: password, age, grade };
  if (role) body.role = role;
  const res = await liveRequest(base, 'POST', '/api/register', { body });
  assert.equal(res.status, 200, `register ${username}: ${JSON.stringify(res.json)}`);
  return { ...res, phone, password };
}

async function readLiveDb(dbFile) {
  return JSON.parse(await readFile(dbFile, 'utf8'));
}

// ============================================================
// 1-3: /api/me/bind 校验 + 成功
// ============================================================

test('POST /api/me/bind 缺 gradeLevel -> 400', {}, async () => {
  const app = makeStubApp();
  const dbRef = { current: makeFakeDb() };
  registerBindingRoutes(app, buildDeps(dbRef));
  const res = await runRoute(app, 'POST /api/me/bind', {
    session: { userId: 1 },
    body: { position: 'student', avatarId: 3 },
  });
  assert.equal(res.statusCode, 400);
  assert.match(String(res.body?.error || ''), /gradeLevel|年级|必填/i);
});

test('POST /api/me/bind 缺 position -> 400', {}, async () => {
  const app = makeStubApp();
  const dbRef = { current: makeFakeDb() };
  registerBindingRoutes(app, buildDeps(dbRef));
  const res = await runRoute(app, 'POST /api/me/bind', {
    session: { userId: 1 },
    body: { gradeLevel: 'g3', avatarId: 3 },
  });
  assert.equal(res.statusCode, 400);
  assert.match(String(res.body?.error || ''), /position|定位|必填/i);
});

test('POST /api/me/bind 缺 avatarId -> 400', {}, async () => {
  const app = makeStubApp();
  const dbRef = { current: makeFakeDb() };
  registerBindingRoutes(app, buildDeps(dbRef));
  const res = await runRoute(app, 'POST /api/me/bind', {
    session: { userId: 1 },
    body: { gradeLevel: 'g3', position: 'student' },
  });
  assert.equal(res.statusCode, 400);
  assert.match(String(res.body?.error || ''), /avatarId|头像|必填/i);
});

test('POST /api/me/bind 枚举校验：gradeLevel=invalid -> 400', {}, async () => {
  const app = makeStubApp();
  const dbRef = { current: makeFakeDb() };
  registerBindingRoutes(app, buildDeps(dbRef));
  const res = await runRoute(app, 'POST /api/me/bind', {
    session: { userId: 1 },
    body: { gradeLevel: 'invalid', position: 'student', avatarId: 3 },
  });
  assert.equal(res.statusCode, 400);
});

test('POST /api/me/bind 枚举校验：position=invalid -> 400', {}, async () => {
  const app = makeStubApp();
  const dbRef = { current: makeFakeDb() };
  registerBindingRoutes(app, buildDeps(dbRef));
  const res = await runRoute(app, 'POST /api/me/bind', {
    session: { userId: 1 },
    body: { gradeLevel: 'g3', position: 'invalid', avatarId: 3 },
  });
  assert.equal(res.statusCode, 400);
});

test('POST /api/me/bind 枚举校验：avatarId=999 -> 400', {}, async () => {
  const app = makeStubApp();
  const dbRef = { current: makeFakeDb() };
  registerBindingRoutes(app, buildDeps(dbRef));
  const res = await runRoute(app, 'POST /api/me/bind', {
    session: { userId: 1 },
    body: { gradeLevel: 'g3', position: 'student', avatarId: 999 },
  });
  assert.equal(res.statusCode, 400);
  assert.match(String(res.body?.error || ''), /avatarId|头像|范围/i);
});

test('POST /api/me/bind 合法 payload -> 200 且 user.bound===true', {}, async () => {
  const app = makeStubApp();
  const dbRef = { current: makeFakeDb() };
  registerBindingRoutes(app, buildDeps(dbRef));
  const res = await runRoute(app, 'POST /api/me/bind', {
    session: { userId: 1 },
    body: { gradeLevel: 'g3', position: 'student', avatarId: 5 },
  });
  assert.equal(res.statusCode, 200, `body=${JSON.stringify(res.body)}`);
  assert.ok(res.body.user, 'response must contain user');
  assert.equal(res.body.user.bound, true);
  assert.equal(res.body.user.gradeLevel, 'g3');
  assert.equal(res.body.user.position, 'student');
  assert.equal(res.body.user.avatarId, 5);
});

// ============================================================
// 4: GET /api/avatars
// ============================================================

test('GET /api/avatars 返回 20 个 { id, name, tags }', {}, async () => {
  const app = makeStubApp();
  const dbRef = { current: makeFakeDb() };
  registerBindingRoutes(app, buildDeps(dbRef));
  const res = await runRoute(app, 'GET /api/avatars', { session: { userId: 1 } });
  assert.equal(res.statusCode, 200);
  assert.ok(Array.isArray(res.body.avatars), 'avatars must be array');
  assert.equal(res.body.avatars.length, 20, `expected 20 avatars got ${res.body.avatars.length}`);
  for (const a of res.body.avatars) {
    assert.ok('id' in a, 'avatar.id missing');
    assert.ok('name' in a, 'avatar.name missing');
    assert.ok('tags' in a, 'avatar.tags missing');
    assert.ok(Array.isArray(a.tags), 'avatar.tags must be array');
  }
  // id 必须是 1..20 唯一
  const ids = res.body.avatars.map(a => a.id).sort((x, y) => x - y);
  assert.deepEqual(ids, Array.from({ length: 20 }, (_, i) => i + 1));
});

// ============================================================
// 5-7: /api/guardian/bind-dependent + dependents
// ============================================================

test('POST /api/guardian/bind-dependent 对不存在/不可绑定手机号统一失败，防枚举', {}, async () => {
  const app = makeStubApp();
  const dbRef = { current: makeFakeDb() };
  registerBindingRoutes(app, buildDeps(dbRef));

  const missing = await runRoute(app, 'POST /api/guardian/bind-dependent', {
    session: { userId: 2 },
    body: { childPhone: '19999999999', childPassword: 'whatever' },
  });

  // teen(id=4) gradeLevel=hg2，高二，按业务约定 ≥16 岁不允许被绑监护人
  const teen = await runRoute(app, 'POST /api/guardian/bind-dependent', {
    session: { userId: 2 },
    body: { childPhone: '13800000004', childPassword: 'x' },
  });

  assert.equal(missing.statusCode, 400);
  assert.equal(teen.statusCode, 400);
  assert.equal(missing.body?.error, teen.body?.error);
  assert.match(String(missing.body?.error || ''), /无法绑定|确认|客服/i);
  assert.doesNotMatch(String(missing.body?.error || ''), /未找到|不存在|年龄|16|高中|大学/i);
});

test('GET /api/guardian/dependents 返回已绑定孩子列表', {}, async () => {
  const app = makeStubApp();
  const dbRef = { current: makeFakeDb() };
  registerBindingRoutes(app, buildDeps(dbRef));
  const res = await runRoute(app, 'GET /api/guardian/dependents', {
    session: { userId: 2 },
  });
  assert.equal(res.statusCode, 200, `body=${JSON.stringify(res.body)}`);
  assert.ok(Array.isArray(res.body.dependents));
  assert.equal(res.body.dependents.length, 1);
  assert.equal(res.body.dependents[0].id, 3);
  assert.equal(res.body.dependents[0].timeLimitMinutes, 60);
});

// ============================================================
// 8-9: /api/guardian/grant-coins
// ============================================================

test('POST /api/guardian/grant-coins 余额不足 -> 4xx', {}, async () => {
  const app = makeStubApp();
  const dbRef = { current: makeFakeDb() };
  // user 6 (dad) coins=5; 先把 kid(3) 重绑到 dad 上
  dbRef.current.users.find(u => u.id === 3).guardianUserId = 6;
  dbRef.current.users.find(u => u.id === 6).dependentUserIds = [3];
  registerBindingRoutes(app, buildDeps(dbRef));
  // 路由可能用 :childId 或 body.childId — 我们两路都送
  const res = await runRoute(app, 'POST /api/guardian/grant-coins/:childId', {
    session: { userId: 6 },
    params: { childId: '3' },
    body: { amount: 50, childId: 3 },
  });
  assert.ok(res.statusCode >= 400 && res.statusCode < 500, `status=${res.statusCode}`);
  assert.match(String(res.body?.error || ''), /余额|不足|insufficient/i);
});

test('POST /api/guardian/grant-coins 成功：self.coins -= amount && child.coins += amount', {}, async () => {
  const app = makeStubApp();
  const dbRef = { current: makeFakeDb() };
  registerBindingRoutes(app, buildDeps(dbRef));
  // mom(2) 500 -> kid(3) 50  转 100
  const res = await runRoute(app, 'POST /api/guardian/grant-coins/:childId', {
    session: { userId: 2 },
    params: { childId: '3' },
    body: { amount: 100, childId: 3 },
  });
  assert.equal(res.statusCode, 200, `body=${JSON.stringify(res.body)}`);
  const self = res.body.self;
  const child = res.body.child;
  assert.ok(self && child, 'must return { self, child }');
  assert.equal(self.coins, 400, `mom should be 500-100=400 got ${self.coins}`);
  assert.equal(child.coins, 150, `kid should be 50+100=150 got ${child.coins}`);
});

// ============================================================
// 9-10: /api/admin/*
// ============================================================

test('POST /api/admin/users/:id/grant-items 非 admin -> 403', {}, async () => {
  const app = makeStubApp();
  const dbRef = { current: makeFakeDb() };
  registerBindingRoutes(app, buildDeps(dbRef));
  // mom (id=2, schoolRole=member) 不是 admin
  const res = await runRoute(app, 'POST /api/admin/users/:id/grant-items', {
    session: { userId: 2 },
    params: { id: '3' },
    body: { items: [{ id: 'lollipop', count: 5 }], coins: 100 },
  });
  assert.equal(res.statusCode, 403);
});

test('PATCH /api/admin/users/:id admin 改 gradeLevel/position/avatarId 成功', {}, async () => {
  const app = makeStubApp();
  const dbRef = { current: makeFakeDb() };
  registerBindingRoutes(app, buildDeps(dbRef));
  // root (id=5, admin) 改 kid (id=3)
  const res = await runRoute(app, 'PATCH /api/admin/users/:id', {
    session: { userId: 5 },
    params: { id: '3' },
    body: { gradeLevel: 'g6', position: 'student', avatarId: 10 },
  });
  assert.equal(res.statusCode, 200, `body=${JSON.stringify(res.body)}`);
  assert.ok(res.body.user, 'must return updated user');
  assert.equal(res.body.user.gradeLevel, 'g6');
  assert.equal(res.body.user.position, 'student');
  assert.equal(res.body.user.avatarId, 10);
});

// ============================================================
// LIVE: spawn server 端到端
// ============================================================

test('LIVE: /api/me/bind 走 spawn server 端到端', async t => {
  const { base, dbFile } = await startLiveServer(t);
  await registerLiveUser(base, { username: 'binding_admin', age: 30, grade: 12 });
  const student = await registerLiveUser(base, { username: 'binding_student', age: 9, grade: 3 });

  const res = await liveRequest(base, 'POST', '/api/me/bind', {
    cookie: student.cookie,
    body: { gradeLevel: 'g3', position: 'student', avatarId: 5 },
  });

  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.user.gradeLevel, 'g3');
  assert.equal(res.json.user.position, 'student');
  assert.equal(res.json.user.avatarId, 5);
  assert.equal(res.json.user.bound, true);

  const db = await readLiveDb(dbFile);
  const stored = db.users.find(u => Number(u.id) === Number(student.json.user.id));
  assert.equal(stored.gradeLevel, 'g3');
  assert.equal(stored.position, 'student');
  assert.equal(stored.avatarId, 5);
  assert.equal(stored.bound, true);
  assert.ok((db.audit || []).some(a => a.type === 'me-bind' && Number(a.userId) === Number(stored.id)));
});

test('LIVE: 用户不能自助升级为 teacher 或 admin', async t => {
  const { base, dbFile } = await startLiveServer(t, { allowFirstAdmin: '0' });

  const fakeAdmin = await liveRequest(base, 'POST', '/api/register', {
    body: {
      phone: '13961009990',
      username: 'bind_fake_admin',
      password: 'secret123',
      passwordConfirm: 'secret123',
      age: 12,
      grade: 6,
      role: 'admin',
    },
  });
  assert.equal(fakeAdmin.status, 200, JSON.stringify(fakeAdmin.json));
  assert.equal(fakeAdmin.json.user.role, 'student');
  assert.equal(fakeAdmin.json.user.verifyStatus, 'approved');

  const teacherAttempt = await liveRequest(base, 'POST', '/api/register', {
    body: {
      phone: '13961009991',
      username: 'bind_fake_teacher',
      password: 'secret123',
      passwordConfirm: 'secret123',
      age: 24,
      grade: 12,
      role: 'teacher',
      verifyMaterials: { staffId: 'T-001' },
    },
  });
  assert.equal(teacherAttempt.status, 202, JSON.stringify(teacherAttempt.json));
  assert.equal(teacherAttempt.json.pendingReview, true);
  assert.equal(teacherAttempt.json.user.role, 'teacher');
  assert.equal(teacherAttempt.json.user.verifyStatus, 'pending');
  assert.equal(teacherAttempt.cookie, '', 'pending teacher registration must not create a logged-in session cookie');

  const pendingLogin = await liveRequest(base, 'POST', '/api/login', {
    body: { phone: '13961009991', password: 'secret123' },
  });
  assert.equal(pendingLogin.status, 403, JSON.stringify(pendingLogin.json));
  assert.equal(pendingLogin.json.code, 'NEEDS_VERIFY');

  const student = await registerLiveUser(base, {
    username: 'bind_no_self_teacher',
    phone: '13961009992',
    age: 10,
    grade: 4,
  });

  const bindTeacherPosition = await liveRequest(base, 'POST', '/api/me/bind', {
    cookie: student.cookie,
    body: { gradeLevel: 'g4', position: 'teacher', avatarId: 15 },
  });
  assert.equal(bindTeacherPosition.status, 403, JSON.stringify(bindTeacherPosition.json));
  assert.match(String(bindTeacherPosition.json?.error || ''), /管理员分配|不可自助/);

  const bindTeacherSchoolRole = await liveRequest(base, 'POST', '/api/me/bind', {
    cookie: student.cookie,
    body: { gradeLevel: 'g4', position: 'student', avatarId: 5, schoolRole: 'teacher' },
  });
  assert.equal(bindTeacherSchoolRole.status, 403, JSON.stringify(bindTeacherSchoolRole.json));
  assert.match(String(bindTeacherSchoolRole.json?.error || ''), /管理员分配|不可自助/);

  const teacherApi = await liveRequest(base, 'GET', '/api/teacher/me', {
    cookie: student.cookie,
  });
  assert.equal(teacherApi.status, 403, JSON.stringify(teacherApi.json));

  const db = await readLiveDb(dbFile);
  const storedStudent = db.users.find(u => Number(u.id) === Number(student.json.user.id));
  const storedPendingTeacher = db.users.find(u => u.phone === '13961009991');
  assert.equal(storedStudent.role, 'student');
  assert.equal(storedStudent.schoolRole || null, null);
  assert.equal(storedStudent.position || null, null);
  assert.equal(storedPendingTeacher.role, 'teacher');
  assert.equal(storedPendingTeacher.verifyStatus, 'pending');
});

test('LIVE: /api/guardian/grant-coins 并发请求保持 self/child 双写一致', async t => {
  const { base, dbFile } = await startLiveServer(t);
  const admin = await registerLiveUser(base, { username: 'binding_root', age: 30, grade: 12 });
  const parent = await registerLiveUser(base, { username: 'binding_parent', age: 35, grade: 12, role: 'parent' });
  const child = await registerLiveUser(base, { username: 'binding_child', age: 10, grade: 4 });

  const topup = await liveRequest(base, 'POST', `/api/admin/users/${parent.json.user.id}/grant-coins`, {
    cookie: admin.cookie,
    body: { amount: 500 },
  });
  assert.equal(topup.status, 200, JSON.stringify(topup.json));

  const bind = await liveRequest(base, 'POST', '/api/guardian/bind-dependent', {
    cookie: parent.cookie,
    body: { childPhone: child.phone },
  });
  assert.equal(bind.status, 200, JSON.stringify(bind.json));

  const [first, second] = await Promise.all([
    liveRequest(base, 'POST', `/api/guardian/grant-coins/${child.json.user.id}`, {
      cookie: parent.cookie,
      body: { amount: 120 },
    }),
    liveRequest(base, 'POST', `/api/guardian/grant-coins/${child.json.user.id}`, {
      cookie: parent.cookie,
      body: { amount: 80 },
    }),
  ]);
  assert.equal(first.status, 200, JSON.stringify(first.json));
  assert.equal(second.status, 200, JSON.stringify(second.json));

  const db = await readLiveDb(dbFile);
  const storedParent = db.users.find(u => Number(u.id) === Number(parent.json.user.id));
  const storedChild = db.users.find(u => Number(u.id) === Number(child.json.user.id));
  assert.equal(storedParent.coins, 300);
  assert.equal(storedChild.coins, 200);
  assert.deepEqual(
    (db.audit || [])
      .filter(a => a.type === 'guardian-grant-coins' && Number(a.userId) === Number(parent.json.user.id))
      .map(a => Number(a.amount))
      .sort((a, b) => a - b),
    [80, 120],
  );
});

test('LIVE: PATCH /api/admin/users/:id 审计写入本地 JSON audit', async t => {
  const { base, dbFile } = await startLiveServer(t);
  const admin = await registerLiveUser(base, { username: 'bind_patch_admin', age: 30, grade: 12 });
  const student = await registerLiveUser(base, { username: 'bind_patch_student', age: 11, grade: 5 });

  const res = await liveRequest(base, 'PATCH', `/api/admin/users/${student.json.user.id}`, {
    cookie: admin.cookie,
    body: { gradeLevel: 'g6', position: 'student', avatarId: 10 },
  });

  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.user.gradeLevel, 'g6');
  assert.equal(res.json.user.position, 'student');
  assert.equal(res.json.user.avatarId, 10);
  assert.equal(res.json.user.bound, true);

  const db = await readLiveDb(dbFile);
  const stored = db.users.find(u => Number(u.id) === Number(student.json.user.id));
  assert.equal(stored.gradeLevel, 'g6');
  assert.equal(stored.position, 'student');
  assert.equal(stored.avatarId, 10);
  assert.equal(stored.bound, true);
  const audit = (db.audit || []).find(a => a.type === 'admin-user-patch' && Number(a.targetUserId) === Number(stored.id));
  assert.ok(audit, 'admin-user-patch audit entry must be persisted');
  assert.equal(audit.after.gradeLevel, 'g6');
  assert.equal(audit.after.position, 'student');
  assert.equal(audit.after.avatarId, 10);
});

test('LIVE: /api/auth/qq 返回 503 coming-soon', async t => {
  const { base } = await startLiveServer(t);
  const res = await liveRequest(base, 'GET', '/api/auth/qq');
  assert.equal(res.status, 503);
  assert.equal(res.json.error, 'coming-soon');
  assert.match(String(res.json.message || ''), /QQ|v1\.1|上线/i);
});

// 自检：确保 GRADE_LEVELS / POSITIONS 跟 ADR §2 对齐（防 sphere drift）
test('ADR §2 枚举常量自检', () => {
  assert.equal(GRADE_LEVELS.length, 16, 'ADR says 16 gradeLevel enum');
  assert.deepEqual(POSITIONS, ['student', 'parent', 'teacher', 'adult']);
});
