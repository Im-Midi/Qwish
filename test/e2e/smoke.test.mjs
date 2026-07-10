// ============================================================================
// E2E smoke test — v1 上线前最后一波
// 作者：柯林 (QA)
// 风格：选项 A — spawn 真 server + http.fetch（与 test/api.test.mjs 一致）
// 目标：跑通注册 → 开球 → 答题 → 抓野生 → 进化 → 聊天 → 登出/重登 关键用户旅程
//
// 关键约束：
//   - 不依赖 MySQL：默认 DATA_STORE 未设置 → JSON 存储
//   - 不依赖外部 MCP / 网络
//   - 每个 case 独立 spawn 一个 server，独立临时 DB / 题库目录
//   - 不写真实 cwd，只写 tmpdir
// ============================================================================

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

// ---- HTTP helper（同 api.test.mjs，cookie 透传）-----------------------------
async function request(base, method, url, { cookie = '', body } = {}) {
  const res = await fetch(base + url, {
    method,
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { __raw: text }; }
  // set-cookie 可能多段，先粗暴只取第一段
  const setCookie = res.headers.get('set-cookie');
  return {
    status: res.status,
    json,
    cookie: setCookie ? setCookie.split(';')[0] : cookie,
  };
}

// ---- server bootstrap ------------------------------------------------------
async function startServer(t) {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-e2e-'));
  const dbFile = path.join(dir, 'db.json');
  const realQuestionBankDir = path.resolve(import.meta.dirname, '../../server/data/question-bank');
  const questionBankDir = path.join(dir, 'question-bank');
  const realLearningPathDir = path.resolve(import.meta.dirname, '../../server/data/learning-paths');
  const learningPathDir = path.join(dir, 'learning-paths');
  await cp(realQuestionBankDir, questionBankDir, { recursive: true });
  await cp(realLearningPathDir, learningPathDir, { recursive: true });
  await writeFile(dbFile, JSON.stringify({ users: [], nextUserId: 1, audit: [] }, null, 2));
  const port = 26000 + Math.floor(Math.random() * 8000);
  const child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: path.resolve(import.meta.dirname, '../..'),
    env: {
      ...process.env,
      PORT: String(port),
      PET_PARADISE_DATA_DIR: dir,
      PET_PARADISE_DB_FILE: dbFile,
      PET_PARADISE_QUESTION_BANK_DIR: questionBankDir,
      PET_PARADISE_LEARNING_PATH_DIR: learningPathDir,
      SESSION_SECRET: 'e2e-smoke-secret-not-for-prod',
      PET_PARADISE_ALLOW_FIRST_ADMIN: '1',
      PET_PARADISE_DISABLE_RATELIMIT: '1',
      PET_PARADISE_DISABLE_CSRF: '1',
      PET_PARADISE_DISABLE_MODE_GATING: '1',
      PET_PARADISE_DISABLE_LOSS_PENALTY: '1', // 让 wild battle 失败不惩罚，方便 retry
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
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch(base + '/api/health');
      if (res.ok) return { base, dbFile, dir, logs: () => logs };
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 60));
  }
  throw new Error('server did not start within timeout. logs:\n' + logs);
}

// ============================================================================
// Case 1: 注册 + 登录 + /api/me 确认 user 对象
// ============================================================================
test('e2e smoke: 注册 → 登录 → /api/me 返回 user 对象', async t => {
  const { base } = await startServer(t);

  const reg = await request(base, 'POST', '/api/register', {
    body: { username: 'e2e_alice', password: 'secret_alice', age: 9, grade: 3 },
  });
  assert.equal(reg.status, 200, '注册应 200');
  assert.equal(reg.json.user.username, 'e2e_alice');
  assert.ok(reg.json.user.id > 0);

  // /api/me with registered cookie
  const me1 = await request(base, 'GET', '/api/me', { cookie: reg.cookie });
  assert.equal(me1.status, 200);
  assert.ok(me1.json.user, '/api/me 应返回 user 对象');
  assert.equal(me1.json.user.username, 'e2e_alice');

  // logout + 重新登录
  const lo = await request(base, 'POST', '/api/logout', { cookie: reg.cookie });
  assert.equal(lo.status, 200);

  const login = await request(base, 'POST', '/api/login', {
    body: { username: 'e2e_alice', password: 'secret_alice' },
  });
  assert.equal(login.status, 200, '登录应 200');
  assert.equal(login.json.user.username, 'e2e_alice');

  const me2 = await request(base, 'GET', '/api/me', { cookie: login.cookie });
  assert.equal(me2.status, 200);
  assert.ok(me2.json.user);
  assert.equal(me2.json.user.id, reg.json.user.id, '重登 user.id 应保持一致（持久化）');
});

// ============================================================================
// Case 2: 开新手球 → user.pokemon.length === 1
// ============================================================================
test('e2e smoke: 开新手球后 user.pokemon.length === 1', async t => {
  const { base } = await startServer(t);
  const reg = await request(base, 'POST', '/api/register', {
    body: { username: 'e2e_bob', password: 'secret_bob', age: 9, grade: 3 },
  });
  assert.equal(reg.status, 200);
  assert.equal((reg.json.user.pokemon || []).length, 0, '注册时 pokemon 应为 0');

  const open = await request(base, 'POST', '/api/open-ball', { cookie: reg.cookie });
  assert.equal(open.status, 200, '/api/open-ball 应 200');
  assert.equal(open.json.user.pokemon.length, 1, '开球后 pokemon.length 应 === 1');
  assert.ok(open.json.pokemon && open.json.pokemon.id, '应返回得到的 pokemon');
  assert.ok(Array.isArray(open.json.rewards) && open.json.rewards.length > 0, '应返回 rewards 数组');

  // 第二次开球应被拒
  const open2 = await request(base, 'POST', '/api/open-ball', { cookie: reg.cookie });
  assert.equal(open2.status, 409, '二次开球应 409');
});

// ============================================================================
// Case 3: 学习答题 → user.learning.sessions / totalAnswered 增加
// ============================================================================
test('e2e smoke: lesson/start + lesson/answer 一次完整训练', async t => {
  const { base } = await startServer(t);
  const reg = await request(base, 'POST', '/api/register', {
    body: { username: 'e2e_carol', password: 'secret_carol', age: 9, grade: 3 },
  });
  assert.equal(reg.status, 200);
  await request(base, 'POST', '/api/open-ball', { cookie: reg.cookie });

  const start = await request(base, 'POST', '/api/lesson/start', {
    cookie: reg.cookie,
    body: { subject: 'math', difficulty: 2, count: 3 },
  });
  assert.equal(start.status, 200, '/api/lesson/start 应 200');
  assert.ok(start.json.sessionId, '应返回 sessionId');
  assert.ok(start.json.question, '应返回 question');

  // 跑 3 道题，每题先 submit 错误答案 "__wrong__"，再走完
  let done = false;
  let answeredCount = 0;
  for (let i = 0; i < 5 && !done; i++) {
    const ans = await request(base, 'POST', '/api/lesson/answer', {
      cookie: reg.cookie,
      body: { answer: '__definitely_wrong__' },
    });
    assert.equal(ans.status, 200, `第 ${i + 1} 次答题应 200`);
    answeredCount++;
    done = !!ans.json.done;
    assert.equal(typeof ans.json.correct, 'boolean');
  }
  assert.ok(done, 'lesson 应在循环内结束');

  // /api/me 验证 learning.sessions 增加
  const me = await request(base, 'GET', '/api/me', { cookie: reg.cookie });
  assert.equal(me.status, 200);
  assert.ok(me.json.user.learning, 'user.learning 存在');
  assert.equal(
    me.json.user.learning.totalAnswered,
    answeredCount,
    '答题总数应与提交次数一致',
  );
  // sessions 不一定每次答题都新增（done 后才进 sessions），但应至少为 1
  assert.ok(
    (me.json.user.learning.sessions || []).length >= 1,
    'done 后 learning.sessions 应 >= 1',
  );
});

// ============================================================================
// Case 4: 野外捕捉 → bag 内 poke-ball 减 1
// ============================================================================
test('e2e smoke: wild/encounter + wild/catch 减 1 球', async t => {
  const { base } = await startServer(t);
  const reg = await request(base, 'POST', '/api/register', {
    body: { username: 'e2e_dave', password: 'secret_dave', age: 9, grade: 3 },
  });
  await request(base, 'POST', '/api/open-ball', { cookie: reg.cookie });

  // 拿 bag 中初始 poke-ball 数（starter 包里送 5 个）
  const meBefore = await request(base, 'GET', '/api/me', { cookie: reg.cookie });
  const bagBefore = meBefore.json.user.bag || [];
  const ballBefore = bagBefore.find(i => i.name === 'poke-ball')?.qty || 0;
  assert.ok(ballBefore > 0, '应至少有 1 个 poke-ball');

  // 触发 encounter（默认 grassland，mode 不指定 → 直接捕捉路径）
  const enc = await request(base, 'GET', '/api/wild/encounter?regionId=grassland', {
    cookie: reg.cookie,
  });
  assert.equal(enc.status, 200, 'wild/encounter 应 200');
  assert.ok(enc.json.encounterId, '应返回 encounterId');

  // 捕捉
  const cat = await request(base, 'POST', '/api/wild/catch', {
    cookie: reg.cookie,
    body: { encounterId: enc.json.encounterId, ball: 'poke-ball' },
  });
  // catch 可能 success=false（球的概率），但不应是错误码
  assert.equal(cat.status, 200, 'wild/catch 应 200（success 与否取决于概率）');
  assert.ok(typeof cat.json.success === 'boolean');

  // bag 中 poke-ball 应该减 1（不管抓到没抓到，球都消耗）
  const meAfter = await request(base, 'GET', '/api/me', { cookie: reg.cookie });
  const bagAfter = meAfter.json.user.bag || [];
  const ballAfter = bagAfter.find(i => i.name === 'poke-ball')?.qty || 0;
  assert.equal(ballAfter, ballBefore - 1, 'poke-ball 应减 1');
});

// ============================================================================
// Case 5: 进化状态查询（可能不满足条件 → 200 + canEvolve=false，已可接受）
// ============================================================================
test('e2e smoke: /api/evolution/status/:instanceId 返回进化条件视图', async t => {
  const { base } = await startServer(t);
  const reg = await request(base, 'POST', '/api/register', {
    body: { username: 'e2e_eve', password: 'secret_eve', age: 9, grade: 3 },
  });
  const open = await request(base, 'POST', '/api/open-ball', { cookie: reg.cookie });
  const pet = open.json.user.pokemon[0];
  assert.ok(pet && pet.instanceId, 'starter pet 应有 instanceId');

  const evo = await request(base, 'GET', `/api/evolution/status/${pet.instanceId}`, {
    cookie: reg.cookie,
  });
  assert.equal(evo.status, 200, '/api/evolution/status 应 200');
  assert.ok(evo.json.pet, '应返回 pet');
  assert.ok(evo.json.options, '应返回 options 进化视图');

  // 若可进化，就触发一次；否则 skip 该分支
  if (evo.json.options?.canEvolve) {
    const trig = await request(base, 'POST', '/api/evolve', {
      cookie: reg.cookie,
      body: { instanceId: pet.instanceId },
    });
    assert.equal(trig.status, 200);
    assert.ok(trig.json.pet.pokemonId !== pet.pokemonId, '进化后 pokemonId 应变化');
  }
});

// ============================================================================
// Case 6: 聊天发消息 → 世界频道可读取
// ============================================================================
test('e2e smoke: chat 世界频道 send + read', async t => {
  const { base } = await startServer(t);
  const reg = await request(base, 'POST', '/api/register', {
    body: { username: 'e2e_frank', password: 'secret_frank', age: 9, grade: 3 },
  });

  const msg = await request(base, 'POST', '/api/chat/messages', {
    cookie: reg.cookie,
    body: { channel: 'world', content: 'hello from e2e smoke ' + Date.now() },
  });
  assert.equal(msg.status, 200, 'chat POST 应 200（mode-gating 已 disable）');

  const list = await request(base, 'GET', '/api/chat/messages?channel=world', {
    cookie: reg.cookie,
  });
  assert.equal(list.status, 200);
  assert.ok(Array.isArray(list.json.messages), 'messages 应为数组');
  assert.ok(
    list.json.messages.some(m => String(m.content || '').startsWith('hello from e2e smoke')),
    '世界频道应包含刚发送的消息',
  );
});

// ============================================================================
// Case 7: PK（好友战斗）— skip + TODO，单测试用户无好友
// ============================================================================
test('e2e smoke: 好友 PK 流程（需要两个用户 + 加好友）', { skip: '单 session 单用户 e2e 无法覆盖 PK，转交 v1.1 多用户 fixture' }, async () => {
  // TODO(v1.1): 注册 alice + bob → 互相加好友 + accept → POST /api/battle/friend
  // 当前 v1 手动测路径已在 docs/TEST_REPORT_v1_PRELAUNCH.md 中列出
});

// ============================================================================
// Case 8: 登出 + 重登 → 数据持久化（pokemon / bag / learning 都还在）
// ============================================================================
test('e2e smoke: 登出 + 重登后数据持久化', async t => {
  const { base } = await startServer(t);
  const reg = await request(base, 'POST', '/api/register', {
    body: { username: 'e2e_grace', password: 'secret_grace', age: 9, grade: 3 },
  });
  await request(base, 'POST', '/api/open-ball', { cookie: reg.cookie });
  const before = await request(base, 'GET', '/api/me', { cookie: reg.cookie });
  const pokemonBefore = before.json.user.pokemon.length;
  const bagBefore = before.json.user.bag.length;

  // logout
  const lo = await request(base, 'POST', '/api/logout', { cookie: reg.cookie });
  assert.equal(lo.status, 200);

  // logout 后 /api/me 应返回 user: null
  const meAnon = await request(base, 'GET', '/api/me', { cookie: lo.cookie });
  assert.equal(meAnon.status, 200);
  assert.equal(meAnon.json.user, null, '登出后 /api/me.user 应为 null');

  // 重新登录
  const login = await request(base, 'POST', '/api/login', {
    body: { username: 'e2e_grace', password: 'secret_grace' },
  });
  assert.equal(login.status, 200);

  const after = await request(base, 'GET', '/api/me', { cookie: login.cookie });
  assert.equal(after.status, 200);
  assert.equal(after.json.user.pokemon.length, pokemonBefore, 'pokemon 数应持久化');
  assert.equal(after.json.user.bag.length, bagBefore, 'bag 长度应持久化');
  assert.equal(after.json.user.username, 'e2e_grace');
});

// ============================================================================
// Case 9: /api/health 烟雾测（确保 server 起来时报告基本信息）
// ============================================================================
test('e2e smoke: /api/health 烟雾', async t => {
  const { base } = await startServer(t);
  const h = await request(base, 'GET', '/api/health');
  assert.equal(h.status, 200);
  assert.equal(h.json.ok, true);
  assert.ok(typeof h.json.pokemon === 'number' && h.json.pokemon > 0, 'pokemon count > 0');
  assert.ok(typeof h.json.items === 'number' && h.json.items >= 0);
});
