import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

async function request(base, method, url, { cookie = '', bearer = '', csrf = '', body } = {}) {
  const headers = { accept: 'application/json' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (cookie) headers.cookie = cookie;
  if (bearer) headers.authorization = `Bearer ${bearer}`;
  if (csrf) headers['x-csrf-token'] = csrf;
  const res = await fetch(base + url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  if (text) {
    try { json = JSON.parse(text); } catch { json = { raw: text }; }
  }
  return {
    status: res.status,
    json,
    cookie: res.headers.get('set-cookie')?.split(';')[0] || cookie,
  };
}

async function startServer(t) {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-user-feedback-'));
  const dbFile = path.join(dir, 'db.json');
  await writeFile(dbFile, JSON.stringify({ users: [], nextUserId: 1, audit: [] }, null, 2));
  const port = 29000 + Math.floor(Math.random() * 10000);
  const child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: {
      ...process.env,
      NODE_ENV: 'development',
      PORT: String(port),
      PET_PARADISE_DATA_DIR: dir,
      PET_PARADISE_DB_FILE: dbFile,
      SESSION_SECRET: 'user-feedback-live-test-secret-32-chars',
      PET_PARADISE_ADMIN_PASSWORD: 'TestAdmin_2026',
      PET_PARADISE_ALLOW_FIRST_ADMIN: '1',
      PET_PARADISE_DISABLE_RATELIMIT: '1',
      PET_PARADISE_DISABLE_CSRF: '0',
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
  throw new Error('user-feedback live server did not start: ' + logs);
}

async function registerNativeAdmin(base) {
  const res = await request(base, 'POST', '/api/register', {
    body: {
      phone: '13972000001',
      username: 'feedback_admin',
      password: 'secret123',
      passwordConfirm: 'secret123',
      age: 30,
      grade: 12,
      client: 'ios',
      issueApiToken: true,
    },
  });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.user.role, 'admin');
  assert.match(res.json.apiToken.token, /^qwish_/);
  return res;
}

async function registerWebUser(base) {
  const csrf = await request(base, 'GET', '/api/csrf');
  assert.equal(csrf.status, 200, JSON.stringify(csrf.json));
  assert.match(csrf.json.csrfToken, /^[a-f0-9]{32}$/);
  assert.ok(csrf.cookie, 'csrf endpoint should create a web session cookie');

  const res = await request(base, 'POST', '/api/register', {
    cookie: csrf.cookie,
    csrf: csrf.json.csrfToken,
    body: {
      phone: '13972000002',
      username: 'feedback_student',
      password: 'secret123',
      passwordConfirm: 'secret123',
      age: 12,
      grade: 6,
    },
  });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.user.role, 'student');
  assert.match(res.json.csrfToken, /^[a-f0-9]{32}$/);
  return res;
}

test('user feedback channel works end to end with CSRF, daily limit, admin reply, and sanitization', async (t) => {
  const { base, dbFile } = await startServer(t);
  const admin = await registerNativeAdmin(base);
  const user = await registerWebUser(base);

  const first = await request(base, 'POST', '/api/user/feedback', {
    cookie: user.cookie,
    csrf: user.json.csrfToken,
    body: { content: '<b>裂图</b> 商城按钮点不动 & <script>bad()</script>' },
  });
  assert.equal(first.status, 200, JSON.stringify(first.json));
  assert.equal(first.json.todayRemaining, 1);
  assert.equal(first.json.feedback.status, 'unread');
  assert.match(first.json.feedback.content, /裂图/);
  assert.doesNotMatch(first.json.feedback.content, /<[^>]+>/);
  assert.match(first.json.feedback.content, /&amp;/);

  const second = await request(base, 'POST', '/api/user/feedback', {
    cookie: user.cookie,
    csrf: user.json.csrfToken,
    body: { content: '抽卡页面在小屏幕展示不全' },
  });
  assert.equal(second.status, 200, JSON.stringify(second.json));
  assert.equal(second.json.todayRemaining, 0);

  const limited = await request(base, 'POST', '/api/user/feedback', {
    cookie: user.cookie,
    csrf: user.json.csrfToken,
    body: { content: '第三条今天应该被限制' },
  });
  assert.equal(limited.status, 429, JSON.stringify(limited.json));
  assert.match(String(limited.json?.error || ''), /上限/);

  const mine = await request(base, 'GET', '/api/user/feedback/me', { cookie: user.cookie });
  assert.equal(mine.status, 200, JSON.stringify(mine.json));
  assert.equal(mine.json.feedbacks.length, 2);
  assert.equal(mine.json.todayRemaining, 0);
  assert.equal(mine.json.feedbacks[0].content, '抽卡页面在小屏幕展示不全');

  const adminList = await request(base, 'GET', '/api/admin/user-feedbacks?status=unread', {
    bearer: admin.json.apiToken.token,
  });
  assert.equal(adminList.status, 200, JSON.stringify(adminList.json));
  assert.equal(adminList.json.summary.unread, 2);
  assert.equal(adminList.json.feedbacks.length, 2);
  assert.equal(adminList.json.feedbacks[0].user.username, 'feedback_student');

  const detail = await request(base, 'GET', `/api/admin/user-feedbacks/${first.json.feedback.id}`, {
    bearer: admin.json.apiToken.token,
  });
  assert.equal(detail.status, 200, JSON.stringify(detail.json));
  assert.equal(detail.json.feedback.status, 'read');

  const reply = await request(base, 'POST', `/api/admin/user-feedbacks/${first.json.feedback.id}/reply`, {
    bearer: admin.json.apiToken.token,
    body: { reply: '已收到 <b>正在修复</b>，感谢反馈' },
  });
  assert.equal(reply.status, 200, JSON.stringify(reply.json));
  assert.equal(reply.json.feedback.status, 'replied');
  assert.match(reply.json.feedback.adminReply, /已收到/);
  assert.doesNotMatch(reply.json.feedback.adminReply, /<[^>]+>/);

  const mineAfterReply = await request(base, 'GET', '/api/user/feedback/me', { cookie: user.cookie });
  assert.equal(mineAfterReply.status, 200, JSON.stringify(mineAfterReply.json));
  const replied = mineAfterReply.json.feedbacks.find(f => Number(f.id) === Number(first.json.feedback.id));
  assert.ok(replied, 'user should see the original feedback in history');
  assert.equal(replied.status, 'replied');
  assert.match(replied.adminReply, /正在修复/);

  const db = JSON.parse(await readFile(dbFile, 'utf8'));
  assert.equal(db.userFeedbacks.length, 2);
  assert.ok(db.audit.some(e => e.type === 'user-feedback-create' && Number(e.feedbackId) === Number(first.json.feedback.id)));
  assert.ok(db.audit.some(e => e.type === 'admin-feedback-reply' && Number(e.feedbackId) === Number(first.json.feedback.id)));
});
