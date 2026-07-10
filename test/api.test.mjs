import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

let testPhoneSeed = 40000000;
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

async function startServer(t) {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-api-'));
  const dbFile = path.join(dir, 'db.json');
  const realQuestionBankDir = path.resolve(import.meta.dirname, '../server/data/question-bank');
  const questionBankDir = path.join(dir, 'question-bank');
  const realLearningPathDir = path.resolve(import.meta.dirname, '../server/data/learning-paths');
  const learningPathDir = path.join(dir, 'learning-paths');
  await cp(realQuestionBankDir, questionBankDir, { recursive: true });
  await cp(realLearningPathDir, learningPathDir, { recursive: true });
  await writeFile(dbFile, JSON.stringify({ users: [], nextUserId: 1, audit: [] }, null, 2));
  const port = 24000 + Math.floor(Math.random() * 10000);
  const child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: { ...process.env, PORT: String(port), PET_PARADISE_DATA_DIR: dir, PET_PARADISE_DB_FILE: dbFile, PET_PARADISE_QUESTION_BANK_DIR: questionBankDir, PET_PARADISE_LEARNING_PATH_DIR: learningPathDir, SESSION_SECRET: 'test-secret', PET_PARADISE_ALLOW_FIRST_ADMIN: '1', PET_PARADISE_DISABLE_RATELIMIT: '1', PET_PARADISE_DISABLE_CSRF: '1', PET_PARADISE_DISABLE_MODE_GATING: '1', DATA_STORE: 'json' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const exitPromise = new Promise(resolve => child.once('exit', resolve));
  let logs = '';
  child.stdout.on('data', d => { logs += d; });
  child.stderr.on('data', d => { logs += d; });
  t.after(async () => {
    child.kill('SIGTERM');
    await exitPromise;
    await rm(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 120; i++) {
    try {
      const res = await fetch(base + '/api/health');
      if (res.ok) return { base, dbFile, questionBankDir, realQuestionBankDir, learningPathDir, realLearningPathDir, logs: () => logs };
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 80));
  }
  throw new Error('server did not start: ' + logs);
}

test('home dashboard data is available from existing APIs without extra backend endpoints', async t => {
  const { base } = await startServer(t);
  const adminPage = await fetch(base + '/admin');
  assert.equal(adminPage.status, 200);
  assert.match(await adminPage.text(), /管理后台|仪表盘/);

  const user = await request(base, 'POST', '/api/register', { body: { username: 'dashboard_api', password: 'secret1', age: 9, grade: 3 } });
  assert.equal(user.status, 200);

  const me = await request(base, 'GET', '/api/me', { cookie: user.cookie });
  assert.equal(me.status, 200);
  assert.ok(me.json.user.daily);
  assert.deepEqual(me.json.user.daily.goals, { answered: 10, correct: 8 });
  assert.equal(typeof me.json.user.learningRecommendations.recommendedSubject, 'string');
  assert.ok(Array.isArray(me.json.user.achievements));
  assert.ok(Array.isArray(me.json.user.pokemon));
  assert.ok(Array.isArray(me.json.user.bag));
  assert.equal(me.json.user.pokedexSummary.total > 0, true);

  const [pathRes, wildRegions, dungeons, pokedexRes, recRes] = await Promise.all([
    request(base, 'GET', '/api/learning/path', { cookie: user.cookie }),
    request(base, 'GET', '/api/wild/regions', { cookie: user.cookie }),
    request(base, 'GET', '/api/dungeons', { cookie: user.cookie }),
    request(base, 'GET', '/api/pokedex', { cookie: user.cookie }),
    request(base, 'GET', '/api/learning/recommendations', { cookie: user.cookie }),
  ]);
  assert.equal(pathRes.status, 200);
  assert.ok(Array.isArray(pathRes.json.path.nodes));
  assert.equal(wildRegions.status, 200);
  assert.equal(wildRegions.json.regions.length >= 5, true);
  assert.equal(dungeons.status, 200);
  assert.ok(Array.isArray(dungeons.json.dungeons));
  assert.equal(pokedexRes.status, 200);
  assert.equal(pokedexRes.json.summary.total, me.json.user.pokedexSummary.total);
  assert.equal(recRes.status, 200);
  assert.ok(recRes.json.recommendations.recommendedSubject);
  assert.ok(Array.isArray(recRes.json.achievements));

  const opened = await request(base, 'POST', '/api/open-ball', { cookie: user.cookie });
  assert.equal(opened.status, 200);
  assert.equal(opened.json.user.pokemon.length, 1);
  assert.equal(opened.json.user.bag.some(i => Number(i.qty || 0) > 0), true);
});

test('API enforces admin question bank access, rejects bad question data, and persists idempotent path completion', async t => {
  const { base, dbFile, questionBankDir, realQuestionBankDir } = await startServer(t);

  let admin = await request(base, 'POST', '/api/register', { body: { username: 'admin_api', password: 'secret1', age: 9, grade: 3 } });
  assert.equal(admin.status, 200);
  let user = await request(base, 'POST', '/api/register', { body: { username: 'user_api', password: 'secret1', age: 9, grade: 3 } });
  assert.equal(user.status, 200);

  const forbidden = await request(base, 'GET', '/api/admin/question-bank/summary', { cookie: user.cookie });
  assert.equal(forbidden.status, 403);

  const adminSummary = await request(base, 'GET', '/api/admin/summary', { cookie: admin.cookie });
  assert.equal(adminSummary.status, 200);
  assert.equal(typeof adminSummary.json.friendshipCount, 'number');
  assert.equal(typeof adminSummary.json.privateMessageCount, 'number');
  assert.equal(typeof adminSummary.json.friendBattleCount, 'number');
  assert.equal(typeof adminSummary.json.totalBattleCount, 'number');

  const realMathBefore = await readFile(path.join(realQuestionBankDir, 'math.json'), 'utf8');
  const tempMathBefore = await readFile(path.join(questionBankDir, 'math.json'), 'utf8');
  const bad = await request(base, 'POST', '/api/admin/question-bank/math/items', { cookie: admin.cookie, body: { id: 'bad-api-test', kind: 'math-add', minGrade: 'oops' } });
  assert.equal(bad.status, 400);
  assert.equal(await readFile(path.join(realQuestionBankDir, 'math.json'), 'utf8'), realMathBefore);
  assert.equal(await readFile(path.join(questionBankDir, 'math.json'), 'utf8'), tempMathBefore);

  const added = await request(base, 'POST', '/api/admin/question-bank/math/items', { cookie: admin.cookie, body: { id: 'api-isolated-add', kind: 'math-add', minGrade: 1 } });
  assert.equal(added.status, 201);
  assert.equal(added.json.item.id, 'api-isolated-add');
  const tempMathAfterAdd = await readFile(path.join(questionBankDir, 'math.json'), 'utf8');
  assert.match(tempMathAfterAdd, /api-isolated-add/);
  assert.equal(await readFile(path.join(realQuestionBankDir, 'math.json'), 'utf8'), realMathBefore);

  const ball = await request(base, 'POST', '/api/open-ball', { cookie: user.cookie });
  assert.equal(ball.status, 200);
  const complete1 = await request(base, 'POST', '/api/learning/path/math-add/complete', { cookie: user.cookie });
  assert.equal(complete1.status, 200);
  assert.equal(complete1.json.completion.alreadyCompleted, false);
  assert.equal(complete1.json.path.nodes.find(n => n.id === 'math-add').status, 'completed');
  const expAfterFirst = complete1.json.user.pokemon[0].exp;
  const candyQtyAfterFirst = complete1.json.user.bag.find(i => i.name === 'exp-candy-s')?.qty || 0;

  const complete2 = await request(base, 'POST', '/api/learning/path/math-add/complete', { cookie: user.cookie });
  assert.equal(complete2.status, 200);
  assert.equal(complete2.json.completion.alreadyCompleted, true);
  assert.equal(complete2.json.user.pokemon[0].exp, expAfterFirst);
  assert.equal((complete2.json.user.bag.find(i => i.name === 'exp-candy-s')?.qty || 0), candyQtyAfterFirst);

  const pathRes = await request(base, 'GET', '/api/learning/path', { cookie: user.cookie });
  assert.equal(pathRes.status, 200);
  assert.equal(pathRes.json.path.nodes.find(n => n.id === 'math-add').status, 'completed');

  const db = JSON.parse(await readFile(dbFile, 'utf8'));
  const stored = db.users.find(u => u.username === 'user_api').pathProgress['math-add'];
  assert.equal(stored.status, 'completed');
  assert.equal(stored.claimed, true);
});

function solveMathPrompt(prompt) {
  const add = /计算：(\d+) \+ (\d+) = \?/.exec(prompt);
  if (add) return String(Number(add[1]) + Number(add[2]));
  throw new Error('Unsupported prompt in challenge test: ' + prompt);
}

test('learning path challenge loop gates locked nodes, binds questions, completes on pass, is idempotent, and records failed attempts', async t => {
  const { base, dbFile } = await startServer(t);
  const user = await request(base, 'POST', '/api/register', { body: { username: 'challenge_api', password: 'secret1', age: 9, grade: 3 } });
  assert.equal(user.status, 200);
  const ball = await request(base, 'POST', '/api/open-ball', { cookie: user.cookie });
  assert.equal(ball.status, 200);

  const locked = await request(base, 'POST', '/api/learning/path/english-vocab-color/challenge/start', { cookie: user.cookie });
  assert.equal(locked.status, 409);

  const started = await request(base, 'POST', '/api/learning/path/math-add/challenge/start', { cookie: user.cookie });
  assert.equal(started.status, 200);
  assert.equal(started.json.mode, 'path-challenge');
  assert.equal(started.json.node.id, 'math-add');
  assert.equal(started.json.question.subject, 'math');
  assert.equal(started.json.question.knowledgePoint, 'math.arithmetic.add');
  assert.equal('answer' in started.json.question, false);
  assert.equal(started.json.progress.count, 3);

  let answerRes;
  let current = started.json.question;
  for (let i = 0; i < started.json.progress.count; i++) {
    answerRes = await request(base, 'POST', '/api/learning/path/math-add/challenge/answer', { cookie: user.cookie, body: { answer: solveMathPrompt(current.prompt) } });
    assert.equal(answerRes.status, 200);
    assert.equal(answerRes.json.correct, true);
    if (!answerRes.json.done) current = answerRes.json.nextQuestion;
  }
  assert.equal(answerRes.json.done, true);
  assert.equal(answerRes.json.challenge.passed, true);
  assert.equal(answerRes.json.challenge.score, 3);
  assert.equal(answerRes.json.path.nodes.find(n => n.id === 'math-add').status, 'completed');
  assert.equal(answerRes.json.path.nodes.find(n => n.id === 'english-vocab-color').status, 'available');
  const candyAfterPass = answerRes.json.user.bag.find(i => i.name === 'exp-candy-s')?.qty || 0;

  const repeatStart = await request(base, 'POST', '/api/learning/path/math-add/challenge/start', { cookie: user.cookie });
  assert.equal(repeatStart.status, 200);
  current = repeatStart.json.question;
  for (let i = 0; i < repeatStart.json.progress.count; i++) {
    answerRes = await request(base, 'POST', '/api/learning/path/math-add/challenge/answer', { cookie: user.cookie, body: { answer: solveMathPrompt(current.prompt) } });
    if (!answerRes.json.done) current = answerRes.json.nextQuestion;
  }
  assert.equal(answerRes.json.challenge.passed, true);
  assert.equal(answerRes.json.challenge.completion.alreadyCompleted, true);
  assert.equal((answerRes.json.user.bag.find(i => i.name === 'exp-candy-s')?.qty || 0), candyAfterPass);

  const failStart = await request(base, 'POST', '/api/learning/path/english-vocab-color/challenge/start', { cookie: user.cookie });
  assert.equal(failStart.status, 200);
  let firstWrongAnswer = null;
  for (let i = 0; i < failStart.json.progress.count; i++) {
    answerRes = await request(base, 'POST', '/api/learning/path/english-vocab-color/challenge/answer', { cookie: user.cookie, body: { answer: '__definitely_wrong__' } });
    assert.equal(answerRes.status, 200);
    if (i === 0) {
      const dbAfterWrong = JSON.parse(await readFile(dbFile, 'utf8'));
      const wrongBook = dbAfterWrong.users.find(u => u.username === 'challenge_api').learning.wrongBook;
      firstWrongAnswer = String(wrongBook.at(-1).answer);
      assert.ok(firstWrongAnswer);
      assert.equal(answerRes.json.user.learning.wrongBook.at(-1).answer, undefined);
      assert.equal(JSON.stringify(answerRes.json.user.learning.wrongBook).includes(firstWrongAnswer), false);
      assert.equal(JSON.stringify(answerRes.json).includes(`"answer":"${firstWrongAnswer}"`), false);
    }
  }
  assert.equal(answerRes.json.challenge.passed, false);
  assert.equal(answerRes.json.path.nodes.find(n => n.id === 'english-vocab-color').status, 'available');

  const db = JSON.parse(await readFile(dbFile, 'utf8'));
  const stored = db.users.find(u => u.username === 'challenge_api');
  assert.equal(stored.pathProgress['math-add'].status, 'completed');
  assert.ok(stored.pathProgress['math-add'].attempts.some(a => a.passed === true && a.score === 3));
  assert.ok(stored.pathProgress['english-vocab-color'].attempts.some(a => a.passed === false));
});

test('admin learning path API enforces admin, validates payloads, isolates writes, and new JSON node can start challenge', async t => {
  const { base, learningPathDir, realLearningPathDir } = await startServer(t);
  const admin = await request(base, 'POST', '/api/register', { body: { username: 'admin_path', password: 'secret1', age: 10, grade: 4 } });
  assert.equal(admin.status, 200);
  const user = await request(base, 'POST', '/api/register', { body: { username: 'user_path', password: 'secret1', age: 10, grade: 4 } });
  assert.equal(user.status, 200);

  const forbidden = await request(base, 'GET', '/api/admin/learning-path/summary', { cookie: user.cookie });
  assert.equal(forbidden.status, 403);

  const realBefore = await readFile(path.join(realLearningPathDir, 'default.json'), 'utf8');
  const tempBefore = await readFile(path.join(learningPathDir, 'default.json'), 'utf8');
  const bad = await request(base, 'POST', '/api/admin/learning-path/default/nodes', { cookie: admin.cookie, body: { id: 'bad-api-node', order: 99, subject: 'math', knowledgePoint: 'add', title: 'Bad', reward: { exp: 1, item: 'exp-candy-s' } } });
  assert.equal(bad.status, 400);
  assert.equal(await readFile(path.join(learningPathDir, 'default.json'), 'utf8'), tempBefore);

  const add = await request(base, 'POST', '/api/admin/learning-path/default/nodes', { cookie: admin.cookie, body: { id: 'math-perimeter', order: 8, subject: 'math', knowledgePoint: 'perimeter', title: '周长挑战', recommendedDifficulty: 2, reward: { exp: 15, item: 'great-ball' } } });
  assert.equal(add.status, 201);
  assert.equal(add.json.node.id, 'math-perimeter');
  const patch = await request(base, 'PATCH', '/api/admin/learning-path/default/nodes/math-perimeter', { cookie: admin.cookie, body: { enabled: false } });
  assert.equal(patch.status, 200);
  assert.equal(patch.json.node.enabled, false);
  const reenable = await request(base, 'PATCH', '/api/admin/learning-path/default/nodes/math-perimeter', { cookie: admin.cookie, body: { enabled: true } });
  assert.equal(reenable.status, 200);
  assert.match(await readFile(path.join(learningPathDir, 'default.json'), 'utf8'), /math-perimeter/);
  assert.equal(await readFile(path.join(realLearningPathDir, 'default.json'), 'utf8'), realBefore);

  const ball = await request(base, 'POST', '/api/open-ball', { cookie: user.cookie });
  assert.equal(ball.status, 200);
  for (const nodeId of ['math-add', 'english-vocab-color', 'chinese-pinyin', 'science-animal-class', 'logic-sequence-plus', 'math-area', 'logic-true-false']) {
    const completed = await request(base, 'POST', `/api/learning/path/${nodeId}/complete`, { cookie: user.cookie });
    assert.equal(completed.status, 200, nodeId);
  }
  const start = await request(base, 'POST', '/api/learning/path/math-perimeter/challenge/start', { cookie: user.cookie });
  assert.equal(start.status, 200);
  assert.equal(start.json.node.id, 'math-perimeter');
  assert.equal(start.json.question.subject, 'math');
  assert.equal(start.json.question.knowledgePoint, 'math.geometry.perimeter');
  assert.equal('answer' in start.json.question, false);
});

test('learning path API rejects bad challengeCount without changing files and bad JSON is controlled', async t => {
  const { base, learningPathDir } = await startServer(t);
  const admin = await request(base, 'POST', '/api/register', { body: { username: 'admin_bad_path', password: 'secret1', age: 10, grade: 4 } });
  assert.equal(admin.status, 200);
  const user = await request(base, 'POST', '/api/register', { body: { username: 'user_bad_path', password: 'secret1', age: 10, grade: 4 } });
  assert.equal(user.status, 200);

  const file = path.join(learningPathDir, 'default.json');
  const before = await readFile(file, 'utf8');
  const badAdd = await request(base, 'POST', '/api/admin/learning-path/default/nodes', { cookie: admin.cookie, body: { id: 'bad-count-add', order: 88, subject: 'math', knowledgePoint: 'add', title: 'Bad count add', recommendedDifficulty: 2, reward: { exp: 1, item: 'exp-candy-s' }, challengeCount: 'abc' } });
  assert.equal(badAdd.status, 400);
  assert.match(badAdd.json.error, /challengeCount/);
  assert.equal(await readFile(file, 'utf8'), before);

  const badPatch = await request(base, 'PATCH', '/api/admin/learning-path/default/nodes/math-add', { cookie: admin.cookie, body: { challengeCount: null } });
  assert.equal(badPatch.status, 400);
  assert.match(badPatch.json.error, /challengeCount/);
  assert.equal(await readFile(file, 'utf8'), before);

  await writeFile(file, '{ bad json');
  const badJson = await request(base, 'GET', '/api/learning/path', { cookie: user.cookie });
  assert.equal(badJson.status, 500);
  assert.equal(badJson.json.error, '学习路径配置错误');
  const health = await request(base, 'GET', '/api/health');
  assert.equal(health.status, 200);
  if ('ok' in health.json) assert.equal(health.json.ok, true);
  if ('dataStore' in health.json) assert.equal(health.json.dataStore, 'json');
  if ('remoteRuntimeCalls' in health.json) assert.equal(health.json.remoteRuntimeCalls, false);
});

test('admin learning path API validates chapter and moves nodes with normalized order', async t => {
  const { base, learningPathDir, realLearningPathDir } = await startServer(t);
  const admin = await request(base, 'POST', '/api/register', { body: { username: 'admin_chapter', password: 'secret1', age: 10, grade: 4 } });
  assert.equal(admin.status, 200);

  const file = path.join(learningPathDir, 'default.json');
  const realFile = path.join(realLearningPathDir, 'default.json');
  const before = await readFile(file, 'utf8');
  const realBefore = await readFile(realFile, 'utf8');

  const badAdd = await request(base, 'POST', '/api/admin/learning-path/default/nodes', { cookie: admin.cookie, body: { id: 'bad-chapter-api', order: 88, subject: 'math', knowledgePoint: 'add', title: 'Bad', recommendedDifficulty: 2, reward: { exp: 1, item: 'exp-candy-s' }, chapter: 'x'.repeat(41) } });
  assert.equal(badAdd.status, 400);
  assert.match(badAdd.json.error, /chapter/);
  assert.equal(await readFile(file, 'utf8'), before);

  const badPatch = await request(base, 'PATCH', '/api/admin/learning-path/default/nodes/math-add', { cookie: admin.cookie, body: { chapter: '' } });
  assert.equal(badPatch.status, 400);
  assert.match(badPatch.json.error, /chapter/);
  assert.equal(await readFile(file, 'utf8'), before);

  const patched = await request(base, 'PATCH', '/api/admin/learning-path/default/nodes/math-add', { cookie: admin.cookie, body: { chapter: '新手村' } });
  assert.equal(patched.status, 200);
  assert.equal(patched.json.node.chapter, '新手村');

  const badMove = await request(base, 'POST', '/api/admin/learning-path/default/nodes/math-add/move', { cookie: admin.cookie, body: { direction: 'sideways' } });
  assert.equal(badMove.status, 400);
  assert.match(badMove.json.error, /direction/);

  const moveDown = await request(base, 'POST', '/api/admin/learning-path/default/nodes/math-add/move', { cookie: admin.cookie, body: { direction: 'down' } });
  assert.equal(moveDown.status, 200);
  assert.deepEqual(moveDown.json.path.nodes.map(n => n.order), Array.from({ length: moveDown.json.path.nodes.length }, (_, i) => i + 1));
  assert.equal(new Set(moveDown.json.path.nodes.map(n => n.order)).size, moveDown.json.path.nodes.length);
  assert.equal(moveDown.json.path.nodes[1].id, 'math-add');
  assert.equal(await readFile(realFile, 'utf8'), realBefore);
});

test('admin learning path audit records actor and old/new diffs for patch/toggle/move, forbidden users do not audit', async t => {
  const { base, dbFile } = await startServer(t);
  const admin = await request(base, 'POST', '/api/register', { body: { username: 'admin_audit', password: 'secret1', age: 10, grade: 4 } });
  assert.equal(admin.status, 200);
  const user = await request(base, 'POST', '/api/register', { body: { username: 'user_audit', password: 'secret1', age: 10, grade: 4 } });
  assert.equal(user.status, 200);

  const beforeForbidden = JSON.parse(await readFile(dbFile, 'utf8')).audit.length;
  const forbidden = await request(base, 'PATCH', '/api/admin/learning-path/default/nodes/math-add', { cookie: user.cookie, body: { title: '用户不应成功' } });
  assert.equal(forbidden.status, 403);
  assert.equal(JSON.parse(await readFile(dbFile, 'utf8')).audit.length, beforeForbidden);

  const detailBefore = await request(base, 'GET', '/api/admin/learning-path/default', { cookie: admin.cookie });
  const originalTitle = detailBefore.json.nodes.find(n => n.id === 'math-add').title;
  const patch = await request(base, 'PATCH', '/api/admin/learning-path/default/nodes/math-add', { cookie: admin.cookie, body: { title: '审计标题', challengeCount: 4 } });
  assert.equal(patch.status, 200);
  const toggle = await request(base, 'PATCH', '/api/admin/learning-path/default/nodes/math-add', { cookie: admin.cookie, body: { enabled: false } });
  assert.equal(toggle.status, 200);
  const move = await request(base, 'POST', '/api/admin/learning-path/default/nodes/math-add/move', { cookie: admin.cookie, body: { direction: 'down' } });
  assert.equal(move.status, 200);

  const db = JSON.parse(await readFile(dbFile, 'utf8'));
  const patchAudit = db.audit.find(a => a.action === 'learning_path_node_patch' && a.nodeId === 'math-add' && a.changes?.title);
  assert.equal(patchAudit.actor.userId, admin.json.user.id);
  assert.equal(patchAudit.actor.username, 'admin_audit');
  assert.equal(patchAudit.pathId, 'default');
  assert.equal(patchAudit.changes.title.old, originalTitle);
  assert.equal(patchAudit.changes.title.new, '审计标题');
  assert.equal(patchAudit.changes.challengeCount.old, 3);
  assert.equal(patchAudit.changes.challengeCount.new, 4);
  assert.ok(patchAudit.before.title);
  assert.equal(patchAudit.after.title, '审计标题');

  const toggleAudit = db.audit.find(a => a.action === 'learning_path_node_toggle' && a.nodeId === 'math-add');
  assert.equal(toggleAudit.changes.enabled.old, true);
  assert.equal(toggleAudit.changes.enabled.new, false);

  const moveAudit = db.audit.find(a => a.action === 'learning_path_node_move' && a.nodeId === 'math-add');
  assert.equal(moveAudit.direction, 'down');
  assert.deepEqual(moveAudit.changes.order, { old: 1, new: 2 });
  assert.equal(moveAudit.before.order, 1);
  assert.equal(moveAudit.after.order, 2);
});

test('bag API enriches item icons/effects and exp candy can be used on the active pet', async t => {
  const { base, dbFile } = await startServer(t);
  const user = await request(base, 'POST', '/api/register', { body: { username: 'bag_use_api', password: 'secret1', age: 9, grade: 3 } });
  assert.equal(user.status, 200);
  const ball = await request(base, 'POST', '/api/open-ball', { cookie: user.cookie });
  assert.equal(ball.status, 200);
  let db = JSON.parse(await readFile(dbFile, 'utf8'));
  const stored = db.users.find(u => u.username === 'bag_use_api');
  stored.pokemon[0].level = 1;
  stored.pokemon[0].exp = 0;
  stored.bag.push({ name: 'exp-candy-m', displayName: 'Exp Candy M', qty: 1 }, { name: 'great-ball', displayName: 'Great Ball', qty: 1 });
  await writeFile(dbFile, JSON.stringify(db, null, 2));

  const me = await request(base, 'GET', '/api/me', { cookie: user.cookie });
  const candy = me.json.user.bag.find(i => i.name === 'exp-candy-m');
  const greatBall = me.json.user.bag.find(i => i.name === 'great-ball');
  assert.equal(candy.sprite, '/assets/ui/spirit-logo.svg');
  assert.equal(candy.useAction, 'give-exp');
  assert.equal(candy.exp, 100);
  assert.match(candy.effect, /100 EXP/);
  assert.equal(greatBall.sprite, '/assets/items/3.png');
  assert.equal(greatBall.useAction, 'wild-catch');
  assert.match(greatBall.effect, /wild Pokémon|捕捉|收服/);

  const deniedBallUse = await request(base, 'POST', '/api/bag/use', { cookie: user.cookie, body: { itemName: 'great-ball' } });
  assert.equal(deniedBallUse.status, 400);

  const used = await request(base, 'POST', '/api/bag/use', { cookie: user.cookie, body: { itemName: 'exp-candy-m', instanceId: stored.pokemon[0].instanceId } });
  assert.equal(used.status, 200);
  assert.equal(used.json.result.expGained, 100);
  assert.equal(used.json.result.levelsGained, 1);
  assert.equal(used.json.pet.level, 2);
  assert.equal(used.json.pet.exp, 0);
  assert.equal((used.json.user.bag.find(i => i.name === 'exp-candy-m')?.qty || 0), 0);
});

test('wild encounter API creates safe session-bound encounters and catch consumes balls', async t => {
  const { base, dbFile } = await startServer(t);
  const user = await request(base, 'POST', '/api/register', { body: { username: 'wild_api', password: 'secret1', age: 9, grade: 3 } });
  assert.equal(user.status, 200);
  let db = JSON.parse(await readFile(dbFile, 'utf8'));
  const stored = db.users.find(u => u.username === 'wild_api');
  stored.bag.push({ name: 'poke-ball', displayName: 'Poke Ball', qty: 2 }, { name: 'master-ball', displayName: 'Master Ball', qty: 50 });
  await writeFile(dbFile, JSON.stringify(db, null, 2));

  const before = await request(base, 'GET', '/api/me', { cookie: user.cookie });
  const beforeBalls = before.json.user.bag.find(i => i.name === 'poke-ball').qty;
  const encounter = await request(base, 'GET', '/api/wild/encounter', { cookie: user.cookie });
  assert.equal(encounter.status, 200);
  assert.ok(encounter.json.encounterId);
  assert.ok(encounter.json.pokemon.id);
  assert.equal('stats' in encounter.json.pokemon, false);
  assert.equal('evolutionTree' in encounter.json.pokemon, false);
  assert.deepEqual(Object.keys(encounter.json.catchRates).sort(), ['great-ball', 'master-ball', 'poke-ball', 'ultra-ball'].sort());
  const afterEncounter = await request(base, 'GET', '/api/me', { cookie: user.cookie });
  assert.equal(afterEncounter.json.user.bag.find(i => i.name === 'poke-ball').qty, beforeBalls);

  const staleEncounterId = encounter.json.encounterId;
  const nextEncounter = await request(base, 'GET', '/api/wild/encounter', { cookie: user.cookie });
  assert.equal(nextEncounter.status, 200);
  const staleCatch = await request(base, 'POST', '/api/wild/catch', { cookie: user.cookie, body: { encounterId: staleEncounterId, ball: 'poke-ball' } });
  assert.equal(staleCatch.status, 409);

  let caught = await request(base, 'POST', '/api/wild/catch', { cookie: user.cookie, body: { encounterId: nextEncounter.json.encounterId, ball: 'master-ball' } });
  for (let i = 0; i < 49 && (caught.status === 409 || (caught.status === 200 && caught.json?.success !== true)); i++) {
    const fresh = await request(base, 'GET', '/api/wild/encounter', { cookie: user.cookie });
    assert.equal(fresh.status, 200);
    caught = await request(base, 'POST', '/api/wild/catch', { cookie: user.cookie, body: { encounterId: fresh.json.encounterId, ball: 'master-ball' } });
  }
  assert.equal(caught.status, 200);
  assert.equal(caught.json.success, true);
  assert.equal(caught.json.pet.source, 'wild-catch');
  assert.equal((caught.json.user.bag.find(i => i.name === 'master-ball')?.qty || 0) < 50, true);
});

test('wild catch API rejects no-ball attempts and does not add Pokemon', async t => {
  const { base, dbFile } = await startServer(t);
  const user = await request(base, 'POST', '/api/register', { body: { username: 'wild_noball', password: 'secret1', age: 9, grade: 3 } });
  assert.equal(user.status, 200);
  const encounter = await request(base, 'GET', '/api/wild/encounter', { cookie: user.cookie });
  assert.equal(encounter.status, 200);
  const denied = await request(base, 'POST', '/api/wild/catch', { cookie: user.cookie, body: { encounterId: encounter.json.encounterId, ball: 'ultra-ball' } });
  assert.equal(denied.status, 400);
  const db = JSON.parse(await readFile(dbFile, 'utf8'));
  assert.equal(db.users.find(u => u.username === 'wild_noball').pokemon.length, 0);
});

test('wild regions API, region encounters, and pokedex seen/caught endpoints', async t => {
  const { base, dbFile } = await startServer(t);
  const user = await request(base, 'POST', '/api/register', { body: { username: 'region_dex', password: 'secret1', age: 9, grade: 3 } });
  assert.equal(user.status, 200);
  let db = JSON.parse(await readFile(dbFile, 'utf8'));
  const stored = db.users.find(u => u.username === 'region_dex');
  stored.bag.push({ name: 'poke-ball', displayName: 'Poke Ball', qty: 3 }, { name: 'master-ball', displayName: 'Master Ball', qty: 50 });
  await writeFile(dbFile, JSON.stringify(db, null, 2));

  const regions = await request(base, 'GET', '/api/wild/regions', { cookie: user.cookie });
  assert.equal(regions.status, 200);
  assert.equal(regions.json.regions.length >= 5, true);
  assert.equal(regions.json.regions.some(r => r.id === 'coast'), true);
  assert.equal(regions.json.regions.every(r => r.id && r.name && r.description && r.rarityHint && !('weights' in r)), true);

  const bad = await request(base, 'GET', '/api/wild/encounter?regionId=nope', { cookie: user.cookie });
  assert.equal(bad.status, 400);

  const before = await request(base, 'GET', '/api/me', { cookie: user.cookie });
  const beforeBalls = before.json.user.bag.find(i => i.name === 'poke-ball').qty;
  const encounter = await request(base, 'GET', '/api/wild/encounter?regionId=coast', { cookie: user.cookie });
  assert.equal(encounter.status, 200);
  assert.equal(encounter.json.region.id, 'coast');
  assert.equal(encounter.json.region.name, regions.json.regions.find(r => r.id === 'coast').name);
  const afterEncounter = await request(base, 'GET', '/api/me', { cookie: user.cookie });
  assert.equal(afterEncounter.json.user.bag.find(i => i.name === 'poke-ball').qty, beforeBalls);
  db = JSON.parse(await readFile(dbFile, 'utf8'));
  const seenUser = db.users.find(u => u.username === 'region_dex');
  assert.equal(seenUser.pokedex[String(encounter.json.pokemon.id)].seenCount, 1);
  assert.equal(seenUser.pokedex[String(encounter.json.pokemon.id)].caughtCount || 0, 0);

  const dexSeen = await request(base, 'GET', '/api/pokedex', { cookie: user.cookie });
  assert.equal(dexSeen.status, 200);
  assert.equal(dexSeen.json.summary.seenCount, 1);
  assert.equal(dexSeen.json.summary.caughtCount, 0);
  assert.equal(dexSeen.json.entries[0].seen, true);
  assert.equal(dexSeen.json.entries[0].caught, false);
  assert.equal('stats' in dexSeen.json.entries[0].pokemon, false);

  let caughtEncounter = encounter;
  let caught = await request(base, 'POST', '/api/wild/catch', { cookie: user.cookie, body: { encounterId: caughtEncounter.json.encounterId, ball: 'master-ball' } });
  for (let i = 0; i < 49 && caught.status === 200 && caught.json?.success !== true; i++) {
    caughtEncounter = await request(base, 'GET', '/api/wild/encounter?regionId=coast', { cookie: user.cookie });
    assert.equal(caughtEncounter.status, 200);
    caught = await request(base, 'POST', '/api/wild/catch', { cookie: user.cookie, body: { encounterId: caughtEncounter.json.encounterId, ball: 'master-ball' } });
  }
  assert.equal(caught.status, 200);
  assert.equal(caught.json.success, true);
  const caughtId = caughtEncounter.json.pokemon.id;
  db = JSON.parse(await readFile(dbFile, 'utf8'));
  const caughtUser = db.users.find(u => u.username === 'region_dex');
  const caughtEntry = caughtUser.pokedex[String(caughtId)];
  assert.equal(caughtEntry.caughtCount, 1);
  assert.ok(caughtEntry.firstCaughtAt);
  assert.ok(caughtEntry.lastCaughtAt);

  const dexCaught = await request(base, 'GET', '/api/pokedex', { cookie: user.cookie });
  assert.equal(dexCaught.json.summary.caughtCount, 1);
  const dexCaughtEntry = dexCaught.json.entries.find(e => Number(e.pokemon.id) === Number(caughtId));
  assert.equal(dexCaughtEntry.caughtCount, 1);
});


test('friend requests, private messages, and readonly friend pokemon APIs work safely', async t => {
  const { base } = await startServer(t);
  const a = await request(base, 'POST', '/api/register', { body: { username: 'friend_a', password: 'secret1', age: 9, grade: 3 } });
  const b = await request(base, 'POST', '/api/register', { body: { username: 'friend_b', password: 'secret1', age: 9, grade: 3 } });
  await request(base, 'POST', '/api/open-ball', { cookie: b.cookie });
  const search = await request(base, 'GET', '/api/users/search?q=friend_b', { cookie: a.cookie });
  assert.equal(search.status, 200);
  assert.equal(search.json.users[0].username, 'friend_b');
  const deniedPm = await request(base, 'POST', '/api/private/messages', { cookie: a.cookie, body: { toUserId: b.json.user.id, content: 'hi' } });
  assert.equal(deniedPm.status, 403);
  const reqFriend = await request(base, 'POST', '/api/friends/requests', { cookie: a.cookie, body: { targetUserId: b.json.user.id } });
  assert.equal(reqFriend.status, 201);
  assert.equal(reqFriend.json.request.status, 'pending');
  const reversePending = await request(base, 'POST', '/api/friends/requests', { cookie: b.cookie, body: { targetUserId: a.json.user.id } });
  assert.equal(reversePending.status, 409);
  const bList = await request(base, 'GET', '/api/friends', { cookie: b.cookie });
  assert.equal(bList.json.pending.length, 1);
  assert.equal(bList.json.pending[0].direction, 'incoming');
  const accepted = await request(base, 'POST', `/api/friends/requests/${reqFriend.json.request.id}/accept`, { cookie: b.cookie });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.json.friend.status, 'accepted');
  const reverseAccepted = await request(base, 'POST', '/api/friends/requests', { cookie: b.cookie, body: { targetUserId: a.json.user.id } });
  assert.equal(reverseAccepted.status, 409);
  const sent = await request(base, 'POST', '/api/private/messages', { cookie: a.cookie, body: { toUserId: b.json.user.id, content: 'hello friend' } });
  assert.equal(sent.status, 201);
  const inbox = await request(base, 'GET', `/api/private/messages/${a.json.user.id}`, { cookie: b.cookie });
  assert.equal(inbox.status, 200);
  assert.equal(inbox.json.messages[0].content, 'hello friend');
  const friendPokemon = await request(base, 'GET', `/api/friends/${b.json.user.id}/pokemon`, { cookie: a.cookie });
  assert.equal(friendPokemon.status, 200);
  assert.equal(friendPokemon.json.readonly, true);
  assert.equal(friendPokemon.json.pokemon[0].canPlayCry, false);
  assert.equal(friendPokemon.json.pokemon[0].canInteract, false);
  assert.equal(friendPokemon.json.pokemon[0].cry, null);
  const removed = await request(base, 'DELETE', `/api/friends/${b.json.user.id}`, { cookie: a.cookie });
  assert.equal(removed.status, 200);
  const deniedAfterDelete = await request(base, 'GET', `/api/private/messages/${b.json.user.id}`, { cookie: a.cookie });
  assert.equal(deniedAfterDelete.status, 403);
});

test('friend battle API stays hard-disabled and does not write battle history', async t => {
  const { base, dbFile } = await startServer(t);
  const a = await request(base, 'POST', '/api/register', { body: { username: 'battle_friend_a', password: 'secret1', age: 9, grade: 3 } });
  const b = await request(base, 'POST', '/api/register', { body: { username: 'battle_friend_b', password: 'secret1', age: 9, grade: 3 } });
  await request(base, 'POST', '/api/open-ball', { cookie: a.cookie });
  await request(base, 'POST', '/api/open-ball', { cookie: b.cookie });

  const reqFriend = await request(base, 'POST', '/api/friends/requests', { cookie: a.cookie, body: { targetUserId: b.json.user.id } });
  assert.equal(reqFriend.status, 201);
  const accepted = await request(base, 'POST', `/api/friends/requests/${reqFriend.json.request.id}/accept`, { cookie: b.cookie });
  assert.equal(accepted.status, 200);

  const db = JSON.parse(await readFile(dbFile, 'utf8'));
  const storedA = db.users.find(u => u.username === 'battle_friend_a');
  const storedB = db.users.find(u => u.username === 'battle_friend_b');
  const challengerBefore = structuredClone(storedA.pokemon[0]);
  const opponentBefore = structuredClone(storedB.pokemon[0]);

  const battle = await request(base, 'POST', '/api/battle/friend', { cookie: a.cookie, body: { targetUserId: b.json.user.id } });
  assert.equal(battle.status, 403);
  assert.equal(battle.json.code, 'PK_BATTLE_DISABLED');

  const aHistory = await request(base, 'GET', '/api/battle/history?scope=friend', { cookie: a.cookie });
  assert.equal(aHistory.status, 200);
  assert.equal(aHistory.json.scope, 'friend');
  assert.equal(aHistory.json.battles.length, 0);
  assert.equal(aHistory.json.summary.total, 0);
  assert.equal(aHistory.json.summary.wins, 0);
  assert.equal(aHistory.json.summary.losses, 0);
  assert.equal(aHistory.json.summary.draws, 0);
  const afterDb = JSON.parse(await readFile(dbFile, 'utf8'));
  assert.deepEqual(afterDb.users.find(u => u.username === 'battle_friend_a').pokemon[0], challengerBefore);
  assert.deepEqual(afterDb.users.find(u => u.username === 'battle_friend_b').pokemon[0], opponentBefore);
  assert.equal((afterDb.battleHistory || []).length, 0);
});

test('co-op dungeon session API requires friendships, supports invite/join/status/start/results, and never mutates partner pets', async t => {
  const { base, dbFile } = await startServer(t);
  const host = await request(base, 'POST', '/api/register', { body: { username: 'coop_host', password: 'secret1', age: 9, grade: 3 } });
  const partner = await request(base, 'POST', '/api/register', { body: { username: 'coop_partner', password: 'secret1', age: 9, grade: 3 } });
  const stranger = await request(base, 'POST', '/api/register', { body: { username: 'coop_stranger', password: 'secret1', age: 9, grade: 3 } });
  await request(base, 'POST', '/api/open-ball', { cookie: host.cookie });
  await request(base, 'POST', '/api/open-ball', { cookie: partner.cookie });
  await request(base, 'POST', '/api/open-ball', { cookie: stranger.cookie });

  const strangerDenied = await request(base, 'POST', '/api/coop/dungeons/sessions', { cookie: host.cookie, body: { friendUserId: stranger.json.user.id, dungeonId: 'math-forest' } });
  assert.equal(strangerDenied.status, 403);

  const reqFriend = await request(base, 'POST', '/api/friends/requests', { cookie: host.cookie, body: { targetUserId: partner.json.user.id } });
  assert.equal(reqFriend.status, 201);
  const accepted = await request(base, 'POST', `/api/friends/requests/${reqFriend.json.request.id}/accept`, { cookie: partner.cookie });
  assert.equal(accepted.status, 200);

  const created = await request(base, 'POST', '/api/coop/dungeons/sessions', { cookie: host.cookie, body: { friendUserId: partner.json.user.id, dungeonId: 'math-forest' } });
  assert.equal(created.status, 201);
  assert.equal(created.json.session.status, 'invited');
  assert.equal(created.json.session.host.id, host.json.user.id);
  assert.equal(created.json.session.partner.id, partner.json.user.id);
  assert.equal(created.json.session.dungeon.id, 'math-forest');
  assert.equal(created.json.session.permissions.canJoin, false);
  assert.equal(created.json.session.permissions.canCancel, true);
  assert.equal('passwordHash' in created.json.session.partner, false);
  assert.ok(created.json.session.expiresAt);

  const strangerReadDenied = await request(base, 'GET', `/api/coop/dungeons/sessions/${created.json.session.id}`, { cookie: stranger.cookie });
  assert.equal(strangerReadDenied.status, 404);

  const partnerStatus = await request(base, 'GET', `/api/coop/dungeons/sessions/${created.json.session.id}`, { cookie: partner.cookie });
  assert.equal(partnerStatus.status, 200);
  assert.equal(partnerStatus.json.session.permissions.canJoin, true);

  const joined = await request(base, 'POST', `/api/coop/dungeons/sessions/${created.json.session.id}/join`, { cookie: partner.cookie });
  assert.equal(joined.status, 200);
  assert.equal(joined.json.session.status, 'ready');
  assert.equal(joined.json.session.joinedAt, joined.json.session.updatedAt);

  const startedByPartnerDenied = await request(base, 'POST', `/api/coop/dungeons/sessions/${created.json.session.id}/start`, { cookie: partner.cookie });
  assert.equal(startedByPartnerDenied.status, 403);

  const started = await request(base, 'POST', `/api/coop/dungeons/sessions/${created.json.session.id}/start`, { cookie: host.cookie });
  assert.equal(started.status, 200);
  assert.equal(started.json.session.status, 'in-progress');
  assert.equal(started.json.session.startedAt, started.json.session.updatedAt);

  let db = JSON.parse(await readFile(dbFile, 'utf8'));
  const partnerPetBefore = structuredClone(db.users.find(u => u.username === 'coop_partner').pokemon[0]);
  const hostPetBefore = structuredClone(db.users.find(u => u.username === 'coop_host').pokemon[0]);
  const result = await request(base, 'POST', `/api/coop/dungeons/sessions/${created.json.session.id}/results`, { cookie: host.cookie, body: { correct: 3, total: 5, petInstanceId: hostPetBefore.instanceId } });
  assert.equal(result.status, 200);
  assert.equal(result.json.session.status, 'completed');
  assert.equal(result.json.session.result.submissions.length, 1);
  assert.equal(result.json.session.result.submissions[0].user.id, host.json.user.id);
  assert.equal(result.json.reward.userId, host.json.user.id);
  assert.equal(result.json.reward.petInstanceId, hostPetBefore.instanceId);

  db = JSON.parse(await readFile(dbFile, 'utf8'));
  const partnerPetAfter = db.users.find(u => u.username === 'coop_partner').pokemon[0];
  assert.deepEqual(partnerPetAfter, partnerPetBefore);
  assert.equal(db.coopDungeonSessions.length, 1);
  assert.equal(db.coopDungeonSessions[0].status, 'completed');
  assert.equal(db.coopDungeonSessions[0].result.submissions[0].userId, host.json.user.id);

  const cancelDone = await request(base, 'POST', `/api/coop/dungeons/sessions/${created.json.session.id}/cancel`, { cookie: partner.cookie });
  assert.equal(cancelDone.status, 409);

  db.coopDungeonSessions[0].status = 'invited';
  db.coopDungeonSessions[0].expiresAt = '2000-01-01T00:00:00.000Z';
  db.coopDungeonSessions[0].cancelledAt = null;
  await writeFile(dbFile, JSON.stringify(db, null, 2));
  const expiredJoin = await request(base, 'POST', `/api/coop/dungeons/sessions/${created.json.session.id}/join`, { cookie: partner.cookie });
  assert.equal(expiredJoin.status, 410);
});

test('world chat is ephemeral server memory and is not written to db.json', async t => {
  const { base, dbFile } = await startServer(t);
  const a = await request(base, 'POST', '/api/register', { body: { username: 'world_a', password: 'secret1', age: 9, grade: 3 } });
  const b = await request(base, 'POST', '/api/register', { body: { username: 'world_b', password: 'secret1', age: 9, grade: 3 } });
  const posted = await request(base, 'POST', '/api/chat/messages', { cookie: a.cookie, body: { channel: 'world', content: 'temporary hello' } });
  assert.equal(posted.status, 201);
  assert.equal(posted.json.ephemeral, true);
  assert.match(String(posted.json.message.id), /^w-/);
  const read = await request(base, 'GET', '/api/chat/messages?channel=world', { cookie: b.cookie });
  assert.equal(read.json.ephemeral, true);
  assert.equal(read.json.storage, 'memory-and-localStorage');
  assert.equal(read.json.messages.some(m => m.content === 'temporary hello'), true);
  const db = JSON.parse(await readFile(dbFile, 'utf8'));
  assert.equal((db.chatMessages || []).some(m => m.channel === 'world' || m.content === 'temporary hello'), false);
  assert.equal((db.audit || []).some(audit => audit.type === 'chat-message' && audit.channel === 'world'), false);
});

test('world chat enforces 10 free daily messages and consumes small horn after quota', async t => {
  const { base, dbFile } = await startServer(t);
  const user = await request(base, 'POST', '/api/register', { body: { username: 'horn_user', password: 'secret1', age: 9, grade: 3 } });
  for (let i = 0; i < 10; i++) {
    const sent = await request(base, 'POST', '/api/chat/messages', { cookie: user.cookie, body: { channel: 'world', content: `free ${i}` } });
    assert.equal(sent.status, 201);
    assert.equal(sent.json.quota.remainingFree, Math.max(0, 9 - i));
  }
  const blocked = await request(base, 'POST', '/api/chat/messages', { cookie: user.cookie, body: { channel: 'world', content: 'need horn' } });
  assert.equal(blocked.status, 402);
  assert.equal(blocked.json.code, 'WORLD_CHAT_QUOTA');
  assert.equal(blocked.json.quota.requiresSmallHorn, true);
  let db = JSON.parse(await readFile(dbFile, 'utf8'));
  const stored = db.users.find(u => u.username === 'horn_user');
  stored.bag.push({ name: 'small-horn', displayName: '小喇叭', qty: 1 });
  await writeFile(dbFile, JSON.stringify(db, null, 2));
  const sentWithHorn = await request(base, 'POST', '/api/chat/messages', { cookie: user.cookie, body: { channel: 'world', content: 'horn msg', useSmallHorn: true } });
  assert.equal(sentWithHorn.status, 201);
  assert.equal(sentWithHorn.json.usedSmallHorn, true);
  db = JSON.parse(await readFile(dbFile, 'utf8'));
  const after = db.users.find(u => u.username === 'horn_user');
  assert.equal((after.bag || []).some(i => i.name === 'small-horn'), false);
  assert.equal(after.daily.worldChat.count, 11);
});

test('school, chat, and admin membership APIs enforce campus boundaries', async t => {
  const { base } = await startServer(t);
  const admin = await request(base, 'POST', '/api/register', { body: { username: 'school_admin', password: 'secret1', age: 9, grade: 3 } });
  assert.equal(admin.status, 200);
  const forbidden = await request(base, 'POST', '/api/admin/schools', { body: { name: 'Nope' } });
  assert.equal(forbidden.status, 403);
  const alpha = await request(base, 'POST', '/api/admin/schools', { cookie: admin.cookie, body: { name: 'Alpha School', code: 'ALPHA', city: 'Hangzhou' } });
  assert.equal(alpha.status, 201);
  const beta = await request(base, 'POST', '/api/admin/schools', { cookie: admin.cookie, body: { name: 'Beta School', code: 'BETA' } });
  assert.equal(beta.status, 201);
  const publicSchools = await request(base, 'GET', '/api/schools');
  assert.equal(publicSchools.status, 200);
  assert.equal(publicSchools.json.schools.length, 2);
  const aUser = await request(base, 'POST', '/api/register', { body: { username: 'alpha_user', password: 'secret1', age: 9, grade: 3, schoolId: alpha.json.school.id } });
  const bUser = await request(base, 'POST', '/api/register', { body: { username: 'beta_user', password: 'secret1', age: 9, grade: 3, schoolId: beta.json.school.id } });
  assert.equal(aUser.json.user.schoolId, alpha.json.school.id);
  const msg = await request(base, 'POST', '/api/chat/messages', { cookie: aUser.cookie, body: { channel: 'school', content: '<img src=x onerror=alert(1)>' } });
  assert.equal(msg.status, 201);
  const aRead = await request(base, 'GET', '/api/chat/messages?channel=school', { cookie: aUser.cookie });
  assert.equal(aRead.json.messages.length, 1);
  assert.equal(aRead.json.messages[0].content, '<img src=x onerror=alert(1)>');
  const bRead = await request(base, 'GET', '/api/chat/messages?channel=school', { cookie: bUser.cookie });
  assert.equal(bRead.json.messages.length, 0);
  const kick = await request(base, 'DELETE', `/api/admin/schools/${alpha.json.school.id}/members/${aUser.json.user.id}`, { cookie: admin.cookie });
  assert.equal(kick.status, 200);
  assert.equal(kick.json.user.schoolId, null);
  const noSchoolPost = await request(base, 'POST', '/api/chat/messages', { cookie: aUser.cookie, body: { channel: 'school', content: 'hello' } });
  assert.equal(noSchoolPost.status, 403);
});

test('admin users API supports search, campus/disabled filters, and pagination', async t => {
  const { base } = await startServer(t);
  const admin = await request(base, 'POST', '/api/register', { body: { username: 'admin_users', password: 'secret1', age: 9, grade: 3 } });
  assert.equal(admin.status, 200);
  const alpha = await request(base, 'POST', '/api/admin/schools', { cookie: admin.cookie, body: { name: 'Alpha Users', code: 'AU' } });
  const beta = await request(base, 'POST', '/api/admin/schools', { cookie: admin.cookie, body: { name: 'Beta Users', code: 'BU' } });
  assert.equal(alpha.status, 201);
  assert.equal(beta.status, 201);
  const alphaUser = await request(base, 'POST', '/api/register', { body: { username: 'alpha_filter', password: 'secret1', schoolId: alpha.json.school.id } });
  const betaUser = await request(base, 'POST', '/api/register', { body: { username: 'beta_filter', password: 'secret1', schoolId: beta.json.school.id } });
  const socialUser = await request(base, 'POST', '/api/register', { body: { username: 'social_filter', password: 'secret1' } });
  assert.equal(alphaUser.status, 200);
  assert.equal(betaUser.status, 200);
  assert.equal(socialUser.status, 200);
  const disabled = await request(base, 'PATCH', `/api/admin/users/${betaUser.json.user.id}`, { cookie: admin.cookie, body: { disabled: true } });
  assert.equal(disabled.status, 200);

  const forbidden = await request(base, 'GET', '/api/admin/users', { cookie: alphaUser.cookie });
  assert.equal(forbidden.status, 403);

  const summary = await request(base, 'GET', '/api/admin/summary', { cookie: admin.cookie });
  assert.equal(summary.status, 200);
  assert.equal(summary.json.userCount, 4);
  assert.equal('users' in summary.json, false);

  const searched = await request(base, 'GET', '/api/admin/users?search=alpha', { cookie: admin.cookie });
  assert.equal(searched.status, 200);
  assert.deepEqual(searched.json.users.map(u => u.username), ['alpha_filter']);
  assert.equal(searched.json.pagination.total, 1);
  assert.equal(searched.json.filters.search, 'alpha');

  const campus = await request(base, 'GET', `/api/admin/users?schoolId=${alpha.json.school.id}`, { cookie: admin.cookie });
  assert.deepEqual(campus.json.users.map(u => u.username), ['alpha_filter']);
  assert.equal(campus.json.filters.schoolId, alpha.json.school.id);

  const social = await request(base, 'GET', '/api/admin/users?schoolId=none', { cookie: admin.cookie });
  assert.deepEqual(social.json.users.map(u => u.username), ['admin_users', 'social_filter']);

  const disabledOnly = await request(base, 'GET', '/api/admin/users?disabled=true', { cookie: admin.cookie });
  assert.deepEqual(disabledOnly.json.users.map(u => u.username), ['beta_filter']);
  assert.equal(disabledOnly.json.filters.disabled, true);

  const page1 = await request(base, 'GET', '/api/admin/users?page=1&pageSize=2', { cookie: admin.cookie });
  const page2 = await request(base, 'GET', '/api/admin/users?page=2&pageSize=2', { cookie: admin.cookie });
  assert.deepEqual(page1.json.users.map(u => u.username), ['admin_users', 'alpha_filter']);
  assert.deepEqual(page2.json.users.map(u => u.username), ['beta_filter', 'social_filter']);
  assert.deepEqual(page1.json.pagination, { page: 1, pageSize: 2, total: 4, pageCount: 2, hasPrev: false, hasNext: true });
  assert.equal(page2.json.pagination.hasPrev, true);
  assert.equal(page2.json.pagination.hasNext, false);

  const selfDisable = await request(base, 'PATCH', `/api/admin/users/${admin.json.user.id}`, { cookie: admin.cookie, body: { disabled: true } });
  assert.equal(selfDisable.status, 403);
  const disabledAdminBlocked = await request(base, 'GET', '/api/admin/users', { cookie: admin.cookie });
  assert.equal(disabledAdminBlocked.status, 200);
});

test('registration split, active school validation, SPA /school fallback, and admin user campus changes', async t => {
  const { base, dbFile } = await startServer(t);
  const admin = await request(base, 'POST', '/api/register', { body: { username: 'split_admin', password: 'secret1', age: 9, grade: 3 } });
  assert.equal(admin.status, 200);
  assert.equal(admin.json.user.schoolId, null);

  const normal = await request(base, 'POST', '/api/register', { body: { username: 'plain_user', password: 'secret1', age: 9, grade: 3 } });
  assert.equal(normal.status, 200);
  assert.equal(normal.json.user.schoolId, null);

  const page = await fetch(base + '/school');
  assert.equal(page.status, 200);
  assert.match(await page.text(), /authView/);

  const alpha = await request(base, 'POST', '/api/admin/schools', { cookie: admin.cookie, body: { name: 'Split Alpha', code: 'SA', inviteCode: 'CLASS-A' } });
  const beta = await request(base, 'POST', '/api/admin/schools', { cookie: admin.cookie, body: { name: 'Split Beta', code: 'SB' } });
  assert.equal(alpha.status, 201);
  assert.equal(beta.status, 201);
  assert.equal(alpha.json.school.inviteCode, 'CLASS-A');
  assert.ok(beta.json.school.inviteCode);
  const inactive = await request(base, 'PATCH', `/api/admin/schools/${beta.json.school.id}`, { cookie: admin.cookie, body: { active: false } });
  assert.equal(inactive.status, 200);

  const publicSchools = await request(base, 'GET', '/api/schools');
  assert.deepEqual(publicSchools.json.schools.map(s => s.id), [alpha.json.school.id]);
  assert.equal('inviteCode' in publicSchools.json.schools[0], false);
  const invite = await request(base, 'GET', '/api/school-invites/class-a');
  assert.equal(invite.status, 200);
  assert.equal(invite.json.school.id, alpha.json.school.id);
  const invited = await request(base, 'POST', '/api/register', { body: { username: 'invite_user', password: 'secret1', age: 9, grade: 3, inviteCode: 'class-a' } });
  assert.equal(invited.status, 200);
  assert.equal(invited.json.user.schoolId, null);
  assert.equal(invited.json.user.mode, 'casual');
  const mismatchInvite = await request(base, 'POST', '/api/register', { body: { username: 'invite_mismatch', password: 'secret1', schoolId: beta.json.school.id, inviteCode: 'CLASS-A' } });
  assert.equal(mismatchInvite.status, 400);
  const badInvite = await request(base, 'GET', '/api/school-invites/nope');
  assert.equal(badInvite.status, 400);

  const campus = await request(base, 'POST', '/api/register', { body: { username: 'campus_user', password: 'secret1', age: 9, grade: 3, schoolId: alpha.json.school.id } });
  assert.equal(campus.status, 200);
  assert.equal(campus.json.user.schoolId, alpha.json.school.id);
  const bad = await request(base, 'POST', '/api/register', { body: { username: 'bad_school_user', password: 'secret1', schoolId: 9999 } });
  assert.equal(bad.status, 400);
  const inactiveReg = await request(base, 'POST', '/api/register', { body: { username: 'inactive_school_user', password: 'secret1', schoolId: beta.json.school.id } });
  assert.equal(inactiveReg.status, 400);

  const pull = await request(base, 'PATCH', `/api/admin/users/${normal.json.user.id}`, { cookie: admin.cookie, body: { schoolId: alpha.json.school.id } });
  assert.equal(pull.status, 200);
  assert.equal(pull.json.user.schoolId, alpha.json.school.id);
  assert.equal(pull.json.user.schoolName, 'Split Alpha');
  const disable = await request(base, 'PATCH', `/api/admin/users/${normal.json.user.id}`, { cookie: admin.cookie, body: { disabled: true } });
  assert.equal(disable.status, 200);
  assert.equal(disable.json.user.disabled, true);
  const disabledLogin = await request(base, 'POST', '/api/login', { body: { username: 'plain_user', password: 'secret1' } });
  assert.equal(disabledLogin.status, 403);
  const kick = await request(base, 'DELETE', `/api/admin/schools/${alpha.json.school.id}/members/${normal.json.user.id}`, { cookie: admin.cookie });
  assert.equal(kick.status, 200);
  assert.equal(kick.json.user.schoolId, null);

  const db = JSON.parse(await readFile(dbFile, 'utf8'));
  assert.equal(db.users.find(u => u.username === 'plain_user').schoolId, null);
  assert.equal(db.users.find(u => u.username === 'plain_user').disabled, true);
});

test('wild encounter ignores legacy battle mode and uses unified direct creature catch', async t => {
  const { base } = await startServer(t);
  const user = await request(base, 'POST', '/api/register', { body: { username: 'battle_user', password: 'secret1', age: 9, grade: 3 } });
  assert.equal(user.status, 200);
  const open = await request(base, 'POST', '/api/open-ball', { cookie: user.cookie });
  assert.equal(open.status, 200);
  const encounter = await request(base, 'GET', '/api/wild/encounter?regionId=grassland&mode=battle', { cookie: user.cookie });
  assert.equal(encounter.status, 200);
  assert.equal(encounter.json.mode, 'creature');
  assert.equal(encounter.json.requiresBattle, false);
  const caught = await request(base, 'POST', '/api/wild/catch', { cookie: user.cookie, body: { encounterId: encounter.json.encounterId, ball: 'poke-ball' } });
  assert.equal(caught.status, 200);
  assert.equal(caught.json.mode, 'creature');
  assert.equal(typeof caught.json.success, 'boolean');
  const afterCatch = await request(base, 'GET', '/api/me', { cookie: user.cookie });
  const ballsAfterCatch = afterCatch.json.user.bag.find(i => (i.name || i.id) === 'poke-ball')?.qty || 0;
  assert.equal(ballsAfterCatch, 4);
});
// end of api.test.mjs — sync-touch 2026-05-23
