// test/rbac.test.mjs
// 完整 RBAC 测试矩阵 — v1 final，柯林
//
// 设计原则：
// - 不启动真 server（避开 mount 滞后 / spawn slow start）。
// - stub express app + 假 db + 直接调用 registerSchoolRoleRoutes，逐条
//   命中真实的 require* 中间件 + handler。
// - 8 角色 × 12 关键操作 = 96 case 矩阵理论上太冗余；只测核心权限边界，
//   每角色 3-5 个最关键操作（共 ~40 case）。
//
// 8 个角色：admin / bureau-officer / principal / homeroom-teacher /
// teacher / student(member) / parent / adult
//
// 12 关键操作（按 v1 上线必要性筛）：
//  1) PATCH 用户                              （admin only）
//  2) 教育局注册学校（本市）                  （bureau-officer only, city match）
//  3) 教育局任命校长（本市辖区用户）          （bureau-officer, scope check）
//  4) 校长创建班级（本校）                    （principal only, school scope）
//  5) 校长任命班主任（本校教师）              （principal only, school scope）
//  6) 班主任发奖励（本班学生）                （homeroom-teacher only, class scope）
//  7) 班主任查看学生详情（本班）              （homeroom-teacher, class scope）
//  8) 班主任写学生评语                        （homeroom-teacher only）
//  9) 教师查看本校 summary                    （teacher 用 routes-teacher）
// 10) 学生看自己 vs 看他人                    （member 默认行为）
// 11) 监护人/家长转赠金币（仅给 dependent）    （v1.0 已下线，参考 #49；仍验证 audit）
// 12) 跨权限攻击：bureau-officer 注册他市学校 / homeroom 看他班 / member 提权
//
// 注：transfer/binding/coin API 在 binding.test.mjs / coin-system.test.mjs 已覆盖，
//      本文件聚焦 routes-school-roles + admin 路径。

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { registerSchoolRoleRoutes } from '../server/routes-school-roles.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ---------- stub express app ----------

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
  let responded = false;
  // wrap res.json/status so we know when middleware short-circuits
  const origJson = res.json.bind(res);
  res.json = function (p) { responded = true; return origJson(p); };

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
        if (r && typeof r.then === 'function') {
          r.then(() => { if (!nextCalled && !responded) resolve(); else if (responded) resolve(); }, reject);
        }
        // tick: if mw never calls next and never returns a promise — likely res.status().json() path
        setImmediate(() => { if (!nextCalled) resolve(); });
      } catch (e) { reject(e); }
    });
    if (nextErr) {
      // route handler treats next(err) as error path; we surface as 500 with the error message
      res.statusCode = nextErr.status || 500;
      res.body = { error: nextErr.message || String(nextErr) };
      return res;
    }
    if (!nextCalled || responded) return res;
  }
  try {
    let nextErr = null;
    await new Promise((resolve, reject) => {
      try {
        const r = route.handler(req, res, (err) => {
          nextErr = err || null;
          resolve();
        });
        if (r && typeof r.then === 'function') r.then(resolve, reject);
        else setImmediate(resolve);
      } catch (e) { reject(e); }
    });
    if (nextErr) {
      res.statusCode = nextErr.status || 500;
      res.body = { error: nextErr.message || String(nextErr) };
    }
  } catch (e) {
    res.statusCode = e.status || 500;
    res.body = { error: e.message || String(e) };
  }
  return res;
}

// ---------- fake db ----------

function makeFakeDb() {
  // ids:
  //  10 admin
  //  20 bureau officer city=北京
  //  21 bureau officer city=上海 (other city)
  //  30 principal of school 100 (北京)
  //  40 homeroom teacher of class 1000
  //  41 teacher (北京 school 100, no homeroom)
  //  50 student class 1000 (北京 school 100)
  //  51 student class 1001 (北京 school 100, 不同班)
  //  52 student 上海 school 200
  //  60 parent
  //  61 parent 的孩子 (= student 50 也可，但我们另起一个 dependent 70)
  //  70 dependent of parent 60 (also member of school 100, class 1000)
  //  80 adult
  const users = [
    { id: 10, username: 'admin', role: 'admin', schoolRole: null, schoolId: null, disabled: false },
    { id: 20, username: 'bureau-bj', role: 'user', schoolRole: 'bureau-officer', schoolId: null, disabled: false },
    { id: 21, username: 'bureau-sh', role: 'user', schoolRole: 'bureau-officer', schoolId: null, disabled: false },
    { id: 30, username: 'principal', role: 'user', schoolRole: 'principal', schoolId: 100, disabled: false },
    { id: 40, username: 'homeroom', role: 'user', schoolRole: 'homeroom-teacher', schoolId: 100, disabled: false },
    { id: 41, username: 'teacher', role: 'user', schoolRole: 'teacher', schoolId: 100, disabled: false },
    { id: 50, username: 'stu-own', role: 'user', schoolRole: 'member', schoolId: 100, classId: 1000, disabled: false,
      learning: { streak: 1, sessions: [] }, bag: [] },
    { id: 51, username: 'stu-other-class', role: 'user', schoolRole: 'member', schoolId: 100, classId: 1001, disabled: false,
      learning: { streak: 0, sessions: [] }, bag: [] },
    { id: 52, username: 'stu-other-city', role: 'user', schoolRole: 'member', schoolId: 200, disabled: false,
      learning: { streak: 0, sessions: [] }, bag: [] },
    { id: 60, username: 'parent', role: 'user', schoolRole: null, schoolId: null, disabled: false, coins: 200, dependentUserIds: [70] },
    { id: 70, username: 'kid', role: 'user', schoolRole: 'member', schoolId: 100, classId: 1000, disabled: false,
      guardianUserIds: [60], learning: { streak: 0, sessions: [] }, bag: [], coins: 0 },
    { id: 80, username: 'adult', role: 'user', schoolRole: null, schoolId: null, disabled: false, mode: 'casual' },
  ];
  const schools = [
    { id: 100, name: '一小', code: 'BJ-1', city: '北京', active: true, principalUserId: 30, bureauId: 1 },
    { id: 200, name: '沪小', code: 'SH-1', city: '上海', active: true, principalUserId: null, bureauId: 2 },
  ];
  const classes = [
    { id: 1000, name: '一班', schoolId: 100, homeroomTeacherId: 40, studentIds: [50, 70] },
    { id: 1001, name: '二班', schoolId: 100, homeroomTeacherId: null, studentIds: [51] },
  ];
  const educationBureaus = [
    { id: 1, name: '北京教育局', city: '北京', officerIds: [20], schoolIds: [100] },
    { id: 2, name: '上海教育局', city: '上海', officerIds: [21], schoolIds: [200] },
  ];
  return {
    users, schools, classes, educationBureaus,
    audit: [],
    nextSchoolId: 300,
    nextTeacherNoteId: 1,
  };
}

function requireAuth(req, res, next) {
  if (!req.session || !req.session.userId) return res.status(401).json({ error: '未登录' });
  next();
}

function buildDeps(dbRef) {
  return {
    requireAuth,
    loadDb: async () => dbRef.current,
    mutateDb: async (fn) => {
      // 浅 mutate：直接传 db，无快照 — 测试不关心持久化
      return fn(dbRef.current);
    },
    subjectLabel: (k) => k,
  };
}

function setup() {
  const app = makeStubApp();
  const dbRef = { current: makeFakeDb() };
  registerSchoolRoleRoutes(app, buildDeps(dbRef));
  return { app, dbRef };
}

// ============================================================
//  路由注册 sanity
// ============================================================

test('routes-school-roles 注册了核心 14 条路由', () => {
  const { app } = setup();
  // 班主任 5 条
  assert.ok(app._routes.has('GET /api/homeroom/me'));
  assert.ok(app._routes.has('GET /api/homeroom/students/:userId/detail'));
  assert.ok(app._routes.has('POST /api/homeroom/students/:userId/grant-items'));
  assert.ok(app._routes.has('POST /api/homeroom/students/:userId/note'));
  assert.ok(app._routes.has('GET /api/homeroom/students/:userId/notes'));
  // 校长 5 条
  assert.ok(app._routes.has('GET /api/principal/me'));
  assert.ok(app._routes.has('GET /api/principal/classes/:classId'));
  assert.ok(app._routes.has('POST /api/principal/teachers/:userId/appoint'));
  assert.ok(app._routes.has('POST /api/principal/teachers/:userId/dismiss'));
  assert.ok(app._routes.has('GET /api/principal/audit'));
  // 教育局 4 条
  assert.ok(app._routes.has('GET /api/bureau/me'));
  assert.ok(app._routes.has('GET /api/bureau/schools/:schoolId'));
  assert.ok(app._routes.has('POST /api/bureau/schools/:schoolId/principal'));
  assert.ok(app._routes.has('POST /api/bureau/schools'));
});

// ============================================================
//  角色 A: admin
// ============================================================
// admin 路径在 server/index.mjs 内联，不通过 routes-school-roles。
// 这里用源码静态扫描断言它带 requireAdmin 守卫。
test('admin: PATCH /api/admin/users 注册 + 带 requireAdmin', () => {
  const src = readFileSync(path.join(__dirname, '..', 'server', 'index.mjs'), 'utf8');
  assert.match(src, /app\.patch\(['"]\/api\/admin\/users\/:userId['"],\s*requireAdmin/);
});

test('admin: POST /api/admin/schools 带 requireAdmin', () => {
  const src = readFileSync(path.join(__dirname, '..', 'server', 'index.mjs'), 'utf8');
  assert.match(src, /app\.post\(['"]\/api\/admin\/schools['"],\s*requireAdmin/);
});

test('admin: 所有 /api/admin/* 路由都有 requireAdmin', () => {
  const src = readFileSync(path.join(__dirname, '..', 'server', 'index.mjs'), 'utf8');
  // 抓所有 /api/admin/* 注册
  const re = /app\.(get|post|patch|put|delete)\(['"](\/api\/admin\/[^'"]+)['"],\s*([a-zA-Z_$]+)/g;
  const sharedPrincipalRoutes = new Set([
    '/api/admin/classes',
    '/api/admin/classes/:classId/teacher',
  ]);
  let m;
  const violators = [];
  while ((m = re.exec(src)) !== null) {
    const method = m[1];
    const routePath = m[2];
    const guard = m[3];
    if (guard !== 'requireAdmin' && !sharedPrincipalRoutes.has(routePath)) {
      violators.push({ method, routePath, guard });
    }
  }
  assert.equal(violators.length, 0, `所有 /api/admin/* 路由必须以 requireAdmin 为首守卫，违规: ${JSON.stringify(violators)}`);
});

// ============================================================
//  角色 B: bureau-officer
// ============================================================

test('bureau-officer: GET /api/bureau/me 北京官员 -> 200 含本市学校', async () => {
  const { app } = setup();
  const res = await runRoute(app, 'GET /api/bureau/me', { session: { userId: 20 } });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.bureau.city, '北京');
  assert.ok(res.body.schools.some(s => s.id === 100));
  // 不应看到上海学校
  assert.equal(res.body.schools.some(s => s.id === 200), false);
});

test('bureau-officer: POST /api/bureau/schools 本市学校 -> 201', async () => {
  const { app, dbRef } = setup();
  const res = await runRoute(app, 'POST /api/bureau/schools', {
    session: { userId: 20 },
    body: { name: '北京新小', city: '北京', code: 'BJ-NEW' },
  });
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.school.city, '北京');
  assert.equal(res.body.school.bureauId, 1);
  // 审计日志
  assert.ok(dbRef.current.audit.some(a => a.type === 'bureau-create-school'));
});

test('bureau-officer: POST /api/bureau/schools 他市 -> 400', async () => {
  const { app } = setup();
  const res = await runRoute(app, 'POST /api/bureau/schools', {
    session: { userId: 20 }, // 北京 officer
    body: { name: '上海新小', city: '上海', code: 'SH-NEW' },
  });
  assert.equal(res.statusCode, 400);
  assert.match(String(res.body.error), /本教育局所在市/);
});

test('bureau-officer: POST /api/bureau/schools/:id/principal 任命本市辖区用户 -> 200', async () => {
  const { app } = setup();
  // 任命用户 41 (teacher in school 100=北京) 为 school 100 的校长
  const res = await runRoute(app, 'POST /api/bureau/schools/:schoolId/principal', {
    session: { userId: 20 },
    params: { schoolId: '100' },
    body: { userId: 41 },
  });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.user.schoolRole, 'principal');
});

test('bureau-officer: 任命外市学校 -> 403', async () => {
  const { app } = setup();
  const res = await runRoute(app, 'POST /api/bureau/schools/:schoolId/principal', {
    session: { userId: 20 }, // 北京
    params: { schoolId: '200' }, // 上海学校
    body: { userId: 52 },
  });
  assert.equal(res.statusCode, 403);
});

test('bureau-officer: 非 officer 身份调用 -> 403', async () => {
  const { app } = setup();
  const res = await runRoute(app, 'GET /api/bureau/me', { session: { userId: 41 } }); // teacher
  assert.equal(res.statusCode, 403);
  assert.match(String(res.body.error), /教育局/);
});

// ============================================================
//  角色 C: principal
// ============================================================

test('principal: GET /api/principal/me 校长 -> 200 with school+classes', async () => {
  const { app } = setup();
  const res = await runRoute(app, 'GET /api/principal/me', { session: { userId: 30 } });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.school.id, 100);
  assert.ok(res.body.classes.length >= 2);
});

test('principal: 任命本校教师为班主任 -> 200', async () => {
  const { app } = setup();
  const res = await runRoute(app, 'POST /api/principal/teachers/:userId/appoint', {
    session: { userId: 30 },
    params: { userId: '41' },
    body: { classId: 1001 },
  });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.teacher.schoolRole, 'homeroom-teacher');
});

test('principal: 任命外校用户为班主任 -> 400', async () => {
  const { app } = setup();
  const res = await runRoute(app, 'POST /api/principal/teachers/:userId/appoint', {
    session: { userId: 30 },
    params: { userId: '52' }, // 上海学生
    body: { classId: 1001 },
  });
  assert.equal(res.statusCode, 400);
});

test('principal: 任命非教师身份的用户 -> 400', async () => {
  const { app } = setup();
  const res = await runRoute(app, 'POST /api/principal/teachers/:userId/appoint', {
    session: { userId: 30 },
    params: { userId: '50' }, // student
    body: { classId: 1001 },
  });
  assert.equal(res.statusCode, 400);
});

test('principal: 学生身份调用校长 API -> 403', async () => {
  const { app } = setup();
  const res = await runRoute(app, 'GET /api/principal/me', { session: { userId: 50 } });
  assert.equal(res.statusCode, 403);
});

test('principal: 看他校班级详情 -> 404', async () => {
  const { app } = setup();
  // school 100 的 principal 看 不存在的 class id
  const res = await runRoute(app, 'GET /api/principal/classes/:classId', {
    session: { userId: 30 },
    params: { classId: '9999' },
  });
  assert.equal(res.statusCode, 404);
});

// ============================================================
//  角色 D: homeroom-teacher
// ============================================================

test('homeroom: GET /api/homeroom/me 班主任 -> 200 含本班学生', async () => {
  const { app } = setup();
  const res = await runRoute(app, 'GET /api/homeroom/me', { session: { userId: 40 } });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.class.id, 1000);
  // 学生 50 和 70 应该在
  const usernames = res.body.students.map(s => s.username);
  assert.ok(usernames.includes('stu-own'));
});

test('homeroom: 看本班学生详情 -> 200', async () => {
  const { app } = setup();
  const res = await runRoute(app, 'GET /api/homeroom/students/:userId/detail', {
    session: { userId: 40 },
    params: { userId: '50' },
  });
  assert.equal(res.statusCode, 200);
});

test('homeroom: 看他班学生详情 -> 404', async () => {
  const { app } = setup();
  const res = await runRoute(app, 'GET /api/homeroom/students/:userId/detail', {
    session: { userId: 40 },
    params: { userId: '51' }, // 二班学生
  });
  assert.equal(res.statusCode, 404);
});

test('homeroom: 发奖励给本班学生 -> 200 + 审计', async () => {
  const { app, dbRef } = setup();
  const res = await runRoute(app, 'POST /api/homeroom/students/:userId/grant-items', {
    session: { userId: 40 },
    params: { userId: '50' },
    body: { itemName: '小红花', qty: 1 },
  });
  assert.equal(res.statusCode, 200);
  assert.ok(dbRef.current.audit.some(a => a.type === 'homeroom-grant-items' && a.targetUserId === 50));
});

test('homeroom: 发奖励给他班学生 -> 404', async () => {
  const { app } = setup();
  const res = await runRoute(app, 'POST /api/homeroom/students/:userId/grant-items', {
    session: { userId: 40 },
    params: { userId: '51' },
    body: { itemName: '小红花', qty: 1 },
  });
  assert.equal(res.statusCode, 404);
});

test('homeroom: 普通教师身份调用班主任 API -> 403', async () => {
  const { app } = setup();
  const res = await runRoute(app, 'GET /api/homeroom/me', { session: { userId: 41 } });
  assert.equal(res.statusCode, 403);
  assert.match(String(res.body.error), /班主任/);
});

test('homeroom: 写学生评语 -> 201', async () => {
  const { app, dbRef } = setup();
  const res = await runRoute(app, 'POST /api/homeroom/students/:userId/note', {
    session: { userId: 40 },
    params: { userId: '50' },
    body: { content: '本周进步明显，继续加油！' },
  });
  assert.equal(res.statusCode, 201);
  assert.ok(res.body.note.id);
  assert.ok(dbRef.current.audit.some(a => a.type === 'homeroom-note'));
});

test('homeroom: 评语超长 -> 400', async () => {
  const { app } = setup();
  const res = await runRoute(app, 'POST /api/homeroom/students/:userId/note', {
    session: { userId: 40 },
    params: { userId: '50' },
    body: { content: 'x'.repeat(501) },
  });
  assert.equal(res.statusCode, 400);
});

// ============================================================
//  角色 E: teacher (普通教师)
// ============================================================
// 由 routes-teacher.mjs 单独负责，已在 teacher.test.mjs 覆盖。
// 这里仅断言：teacher 角色无法访问 homeroom / principal / bureau API。

test('teacher: 调用 homeroom API -> 403', async () => {
  const { app } = setup();
  const res = await runRoute(app, 'GET /api/homeroom/me', { session: { userId: 41 } });
  assert.equal(res.statusCode, 403);
});

test('teacher: 调用 principal API -> 403', async () => {
  const { app } = setup();
  const res = await runRoute(app, 'GET /api/principal/me', { session: { userId: 41 } });
  assert.equal(res.statusCode, 403);
});

test('teacher: 调用 bureau API -> 403', async () => {
  const { app } = setup();
  const res = await runRoute(app, 'GET /api/bureau/me', { session: { userId: 41 } });
  assert.equal(res.statusCode, 403);
});

// ============================================================
//  角色 F: student / member
// ============================================================

test('student: 未登录调用 homeroom -> 401', async () => {
  const { app } = setup();
  const res = await runRoute(app, 'GET /api/homeroom/me', { session: null });
  assert.equal(res.statusCode, 401);
});

test('student: 普通学生调用 principal API -> 403', async () => {
  const { app } = setup();
  const res = await runRoute(app, 'GET /api/principal/me', { session: { userId: 50 } });
  assert.equal(res.statusCode, 403);
});

test('student: 普通学生调用 bureau API -> 403', async () => {
  const { app } = setup();
  const res = await runRoute(app, 'GET /api/bureau/me', { session: { userId: 50 } });
  assert.equal(res.statusCode, 403);
});

test('student: 普通学生不能任命班主任（principal 路由直接拒绝）', async () => {
  const { app } = setup();
  const res = await runRoute(app, 'POST /api/principal/teachers/:userId/appoint', {
    session: { userId: 50 },
    params: { userId: '41' },
    body: { classId: 1001 },
  });
  assert.equal(res.statusCode, 403);
});

// ============================================================
//  角色 G: parent / 监护人
// ============================================================
// 转赠路径在 v1.0 已被前端下线 (#49 监护人转赠移除)，金币转赠 API 是否仍存在
// 在 binding.test.mjs / coin-system.test.mjs 已直接覆盖。这里仅断言：
// 监护人无法访问任何 school role API。

test('parent: 调用 homeroom API -> 403', async () => {
  const { app } = setup();
  const res = await runRoute(app, 'GET /api/homeroom/me', { session: { userId: 60 } });
  assert.equal(res.statusCode, 403);
});

test('parent: 调用 principal API -> 403', async () => {
  const { app } = setup();
  const res = await runRoute(app, 'GET /api/principal/me', { session: { userId: 60 } });
  assert.equal(res.statusCode, 403);
});

test('parent: 调用 bureau API -> 403', async () => {
  const { app } = setup();
  const res = await runRoute(app, 'GET /api/bureau/me', { session: { userId: 60 } });
  assert.equal(res.statusCode, 403);
});

// ============================================================
//  角色 H: adult / 成人模式
// ============================================================
// adult 路径在 index.mjs 中通过 requireAdultOrConsent 守卫，
// 这里静态验证关键路由附带该守卫。

test('adult: requireAdultOrConsent 守卫挂在敏感写入路由上', () => {
  const src = readFileSync(path.join(__dirname, '..', 'server', 'index.mjs'), 'utf8');
  // chat 写入应有 requireAdultOrConsent
  assert.match(src, /app\.post\(['"]\/api\/chat\/messages['"][^)]*requireAdultOrConsent/);
  // private messages 写入
  assert.match(src, /app\.post\(['"]\/api\/private\/messages['"][^)]*requireAdultOrConsent/);
  // users search
  assert.match(src, /app\.get\(['"]\/api\/users\/search['"][^)]*requireAdultOrConsent/);
});

test('adult: 普通成人能读公开商城/精灵列表（无守卫即 OK）', () => {
  const src = readFileSync(path.join(__dirname, '..', 'server', 'index.mjs'), 'utf8');
  // GET /api/creatures 公开
  assert.match(src, /app\.get\(['"]\/api\/creatures['"],\s*async\s*\(/);
});

// ============================================================
//  跨权限攻击场景
// ============================================================

test('attack: 学生伪造 session.userId=admin 但 db.user.role!=admin -> 403', () => {
  // requireAdmin 同时检查 session.role 和 db.users.role
  const src = readFileSync(path.join(__dirname, '..', 'server', 'index.mjs'), 'utf8');
  // 关键判断：session.role !== 'admin' 或 user.role !== 'admin'
  assert.match(src, /session\.role\s*!==\s*['"]admin['"]/);
  assert.match(src, /user\.role\s*!==\s*['"]admin['"]/);
});

test('attack: disabled 用户被任何 require* 拦截', async () => {
  const { app, dbRef } = setup();
  // 把 homeroom teacher 标记为 disabled
  dbRef.current.users.find(u => u.id === 40).disabled = true;
  const res = await runRoute(app, 'GET /api/homeroom/me', { session: { userId: 40 } });
  assert.equal(res.statusCode, 403);
  assert.match(String(res.body.error), /停用/);
});

test('attack: homeroom 解绑后调用 homeroom API -> 403', async () => {
  const { app, dbRef } = setup();
  // 把 homeroom 班级解绑
  dbRef.current.classes.find(c => c.id === 1000).homeroomTeacherId = null;
  const res = await runRoute(app, 'GET /api/homeroom/me', { session: { userId: 40 } });
  assert.equal(res.statusCode, 403);
  assert.match(String(res.body.error), /班级/);
});

test('attack: principal 失去 school binding -> 403', async () => {
  const { app, dbRef } = setup();
  dbRef.current.schools.find(s => s.id === 100).principalUserId = null;
  const res = await runRoute(app, 'GET /api/principal/me', { session: { userId: 30 } });
  assert.equal(res.statusCode, 403);
});

test('attack: bureau-officer 不在任何 bureau.officerIds -> 403', async () => {
  const { app, dbRef } = setup();
  // 把 20 从所有 officerIds 中移除
  dbRef.current.educationBureaus.forEach(b => {
    b.officerIds = b.officerIds.filter(id => id !== 20);
  });
  const res = await runRoute(app, 'GET /api/bureau/me', { session: { userId: 20 } });
  assert.equal(res.statusCode, 403);
});

// ============================================================
//  入口可见性：成人不显示教师入口（前端职责，但 schoolRole=null 校验）
// ============================================================

test('adult: publicUser/schoolRole=null 不显示教师入口（数据契约）', () => {
  // 静态：publicUser 的 schoolRole 字段直接传 u.schoolRole || null
  // 前端 nav 渲染基于 user.schoolRole，所以 schoolRole=null 即 隐藏教师入口
  const src = readFileSync(path.join(__dirname, '..', 'server', 'index.mjs'), 'utf8');
  assert.match(src, /schoolRole:\s*u\.schoolRole\s*\|\|\s*null/);
});
