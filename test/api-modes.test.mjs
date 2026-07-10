// test/api-modes.test.mjs
// Dual-mode (Phase A) mode-gating tests. Runs WITHOUT PET_PARADISE_DISABLE_MODE_GATING
// so we exercise requireAdultOrConsent / requireSchoolMode / requireCasualMode for real.
// See docs/PRODUCT_DUAL_MODE_v1.md Phase A.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

let testPhoneSeed = 50000000;
function normalizeRegisterBody(url, body) {
  if (url !== '/api/register' || !body || typeof body !== 'object') return body;
  return {
    ...body,
    phone: body.phone || `139${String(testPhoneSeed++).padStart(8, '0')}`,
    passwordConfirm: body.passwordConfirm ?? body.password,
  };
}

async function request(base, method, url, { cookie = '', body } = {}) {
  const normalizedBody = normalizeRegisterBody(url, body);
  const res = await fetch(base + url, {
    method,
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: normalizedBody === undefined ? undefined : JSON.stringify(normalizedBody),
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  return { status: res.status, json, cookie: res.headers.get('set-cookie')?.split(';')[0] || cookie };
}

async function startServer(t, { modeGating = true } = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-modes-'));
  const dbFile = path.join(dir, 'db.json');
  const realQuestionBankDir = path.resolve(import.meta.dirname, '../server/data/question-bank');
  const questionBankDir = path.join(dir, 'question-bank');
  const realLearningPathDir = path.resolve(import.meta.dirname, '../server/data/learning-paths');
  const learningPathDir = path.join(dir, 'learning-paths');
  await cp(realQuestionBankDir, questionBankDir, { recursive: true });
  await cp(realLearningPathDir, learningPathDir, { recursive: true });
  await writeFile(dbFile, JSON.stringify({ users: [], nextUserId: 1, audit: [] }, null, 2));
  const port = 24000 + Math.floor(Math.random() * 10000);
  const env = {
    ...process.env,
    PORT: String(port),
    PET_PARADISE_DATA_DIR: dir,
    PET_PARADISE_DB_FILE: dbFile,
    PET_PARADISE_QUESTION_BANK_DIR: questionBankDir,
    PET_PARADISE_LEARNING_PATH_DIR: learningPathDir,
    SESSION_SECRET: 'test-secret',
    PET_PARADISE_ALLOW_FIRST_ADMIN: '1',
    PET_PARADISE_DISABLE_RATELIMIT: '1',
    PET_PARADISE_DISABLE_CSRF: '1',
    DATA_STORE: 'json',
  };
  // The whole point of this file is to NOT pass DISABLE_MODE_GATING when modeGating=true.
  if (!modeGating) env.PET_PARADISE_DISABLE_MODE_GATING = '1';
  const child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env,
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

// Helper: create admin (first registered user is admin under ALLOW_FIRST_ADMIN=1),
// then create a school with a known invite code so we can drive /api/register?inviteCode=.
async function adminBootstrap(base, { age = 30 } = {}) {
  const admin = await request(base, 'POST', '/api/register', {
    body: { username: 'admin_modes', password: 'adminpass1', age, grade: 12 },
  });
  assert.equal(admin.status, 200, 'admin registers');
  // sanity: admin defaults to mode='casual' (no inviteCode passed)
  assert.equal(admin.json.user.mode, 'casual');
  return admin.cookie;
}

test('default /api/register creates a casual-mode user', async t => {
  const { base } = await startServer(t);
  const res = await request(base, 'POST', '/api/register', {
    body: { username: 'casual1', password: 'secret123', age: 18, grade: 12 },
  });
  assert.equal(res.status, 200);
  assert.equal(res.json.user.mode, 'casual');
  assert.equal(res.json.user.parentalConsent, false);
  assert.deepEqual(res.json.user.guardianUserIds, []);
  assert.equal(res.json.user.teacherUserId, null);
});

test('school-invite registration sets mode=school and gating blocks chat / private / search', async t => {
  const { base } = await startServer(t);
  const adminCookie = await adminBootstrap(base);

  // create school with deterministic invite code
  const inviteCode = 'TESTINVITE01';
  const schoolRes = await request(base, 'POST', '/api/admin/schools', {
    cookie: adminCookie,
    body: { name: 'Phase A 测试小学', code: 'phase-a', inviteCode, city: 'Beijing' },
  });
  assert.equal(schoolRes.status, 201, JSON.stringify(schoolRes.json));

  // Registration no longer consumes inviteCode directly; school mode is selected by schoolId.
  const student = await request(base, 'POST', '/api/register', {
    body: { username: 'school_kid', password: 'secret123', age: 10, grade: 4, schoolId: schoolRes.json.school.id },
  });
  assert.equal(student.status, 200, JSON.stringify(student.json));
  assert.equal(student.json.user.mode, 'school');
  assert.equal(student.json.user.parentalConsent, false);

  // /api/me reflects mode
  const me = await request(base, 'GET', '/api/me', { cookie: student.cookie });
  assert.equal(me.status, 200);
  assert.equal(me.json.user.mode, 'school');

  // chat is 403 -- requireAdultOrConsent blocks (age<14 + parentalConsent=false)
  const chat = await request(base, 'POST', '/api/chat/messages', {
    cookie: student.cookie,
    body: { channel: 'world', content: 'hi' },
  });
  assert.equal(chat.status, 403);
  assert.equal(chat.json.code, 'MODE_REQUIRES_ADULT_OR_CONSENT');

  // private message is 403
  const pm = await request(base, 'POST', '/api/private/messages', {
    cookie: student.cookie,
    body: { toUserId: 1, content: 'hi admin' },
  });
  assert.equal(pm.status, 403);

  // user search is 403
  const search = await request(base, 'GET', '/api/users/search?q=admin', { cookie: student.cookie });
  assert.equal(search.status, 403);
});

test('casual user with age >= 14 passes requireAdultOrConsent', async t => {
  const { base } = await startServer(t);
  // adult casual signs up directly
  const adult = await request(base, 'POST', '/api/register', {
    body: { username: 'adult_casual', password: 'secret123', age: 18, grade: 12 },
  });
  assert.equal(adult.status, 200);
  assert.equal(adult.json.user.mode, 'casual');

  // user search succeeds (200 with empty list is fine; we only assert NOT 403)
  const search = await request(base, 'GET', '/api/users/search?q=zzz', { cookie: adult.cookie });
  assert.notEqual(search.status, 403);
});

test('DISABLE_MODE_GATING=1 short-circuits all three middlewares', async t => {
  const { base } = await startServer(t, { modeGating: false });
  // First user is admin -> default casual.
  const admin = await request(base, 'POST', '/api/register', {
    body: { username: 'admin_off', password: 'adminpass1', age: 30 },
  });
  assert.equal(admin.status, 200);
  const inviteCode = 'OFFINVITE01';
  await request(base, 'POST', '/api/admin/schools', {
    cookie: admin.cookie,
    body: { name: 'gating off school', code: 'off', inviteCode },
  });
  const schools = await request(base, 'GET', '/api/admin/schools', { cookie: admin.cookie });
  const school = schools.json.schools.find(s => s.inviteCode === inviteCode);
  const kid = await request(base, 'POST', '/api/register', {
    body: { username: 'kid_off', password: 'secret123', age: 9, grade: 3, schoolId: school.id },
  });
  assert.equal(kid.json.user.mode, 'school');
  // Without the gate, search no longer returns 403.
  const search = await request(base, 'GET', '/api/users/search?q=admin', { cookie: kid.cookie });
  assert.notEqual(search.status, 403);
});
