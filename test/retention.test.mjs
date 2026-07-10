// test/retention.test.mjs
// 柯林 v1.1 留存机制测试：连胜阶梯 / 7天签到 / 周末双倍。
// 当前端点状态：weekendDouble 已落地在 game-logic.mjs::applyAnswerRewards；
// /api/streak/* 和 /api/signin/* 端点由韩明实现（任务 #69 in_progress）。
// 端点未上线时本文件用 source 静态扫描 + skip 动态用例，避免 false fail；
// 端点一上线动态用例就会自动生效（不再 skip）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const SERVER_INDEX = path.join(ROOT, 'server', 'index.mjs');
const GAME_LOGIC = path.join(ROOT, 'server', 'game-logic.mjs');
let testPhoneSeed = 60000000;

// ── 公共工具 ─────────────────────────────────────────────────────────
async function request(base, method, url, { cookie = '', body } = {}) {
  const res = await fetch(base + url, {
    method,
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { _raw: text }; }
  const setCookie = res.headers.get('set-cookie');
  return { status: res.status, json, cookie: setCookie ? setCookie.split(';')[0] : cookie };
}

async function startServer(t) {
  const dir = await mkdtemp(path.join(tmpdir(), 'pp-retention-'));
  const dbFile = path.join(dir, 'db.json');
  const qbDir = path.join(dir, 'question-bank');
  const lpDir = path.join(dir, 'learning-paths');
  await cp(path.join(ROOT, 'server', 'data', 'question-bank'), qbDir, { recursive: true });
  await cp(path.join(ROOT, 'server', 'data', 'learning-paths'), lpDir, { recursive: true });
  await writeFile(dbFile, JSON.stringify({ users: [], nextUserId: 1, audit: [] }, null, 2));
  const port = 26000 + Math.floor(Math.random() * 5000);
  const env = {
    ...process.env,
    PORT: String(port),
    PET_PARADISE_DATA_DIR: dir,
    PET_PARADISE_DB_FILE: dbFile,
    PET_PARADISE_QUESTION_BANK_DIR: qbDir,
    PET_PARADISE_LEARNING_PATH_DIR: lpDir,
    SESSION_SECRET: 'ci-test-secret-32-chars-do-not-use-prod',
    PET_PARADISE_ADMIN_PASSWORD: 'TestAdmin_2026',
    PET_PARADISE_ALLOW_FIRST_ADMIN: '1',
    PET_PARADISE_DISABLE_RATELIMIT: '1',
    PET_PARADISE_DISABLE_CSRF: '1',
    PET_PARADISE_DISABLE_MODE_GATING: '1',
    DATA_STORE: 'json',
  };
  const child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout.on('data', d => { logs += d; });
  child.stderr.on('data', d => { logs += d; });
  t.after(async () => {
    child.kill('SIGTERM');
    await new Promise(r => child.once('exit', r));
    await rm(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 120; i++) {
    try { const r = await fetch(base + '/api/health'); if (r.ok) return { base, dbFile, logs: () => logs }; } catch {}
    await new Promise(r => setTimeout(r, 80));
  }
  throw new Error('server did not start: ' + logs);
}

async function registerUser(base, name) {
  const reg = await request(base, 'POST', '/api/register', {
    body: {
      phone: `139${String(testPhoneSeed++).padStart(8, '0')}`,
      username: name,
      password: 'secret123',
      passwordConfirm: 'secret123',
      age: 25,
      grade: 12,
    },
  });
  if (reg.status !== 200) throw new Error('register failed: ' + JSON.stringify(reg.json));
  return reg.cookie;
}

// 检查端点是否存在（用一次 GET 看 404 vs 其它）
async function endpointExists(base, cookie, url) {
  const r = await request(base, 'GET', url, { cookie });
  return r.status !== 404;
}

// ─── 静态：留存端点存在性扫描 ─────────────────────────────────────────
test('source: server/index.mjs 含 /api/streak/status + /api/streak/claim/:tier 端点', async () => {
  const src = await readFile(SERVER_INDEX, 'utf8');
  assert.match(src, /\/api\/streak\/status/, '应有 streak/status');
  assert.match(src, /\/api\/streak\/claim\/:tier/, '应有 streak/claim/:tier');
  assert.match(src, /STREAK_TIERS/, '应有 STREAK_TIERS 常量');
});

test('source: STREAK_TIERS 含 3/7/14/30 四个阶梯', async () => {
  const src = await readFile(SERVER_INDEX, 'utf8');
  const m = src.match(/const STREAK_TIERS = \{([\s\S]*?)\};/);
  assert.ok(m, '找到 STREAK_TIERS 常量');
  for (const t of ['3', '7', '14', '30']) {
    assert.ok(m[1].includes(t + ':') || m[1].includes(`'${t}'`) || m[1].includes(`"${t}"`), `应含阶梯 ${t}`);
  }
});

test('source: 含 /api/signin/status + /api/signin/today + SIGNIN_REWARDS', async () => {
  const src = await readFile(SERVER_INDEX, 'utf8');
  assert.match(src, /\/api\/signin\/status/);
  assert.match(src, /\/api\/signin\/today/);
  assert.match(src, /SIGNIN_REWARDS/, '应有 SIGNIN_REWARDS 数组');
  assert.match(src, /SIGNIN_REWARDS\s*=\s*\[/, 'SIGNIN_REWARDS 是数组');
});

test('source: signin 含断签重置 + 7天上限逻辑', async () => {
  const src = await readFile(SERVER_INDEX, 'utf8');
  // 重置：streak = 1
  assert.match(src, /user\.signin\.streak\s*=\s*1/, '应有断签重置 streak=1');
  // 上限：Math.min(7, ...)
  assert.match(src, /Math\.min\(7/, '应有 7 天上限');
  // 同日 409
  assert.match(src, /今日已签到|409/, '应处理同日重复');
});

test('source: /api/weekend/status 返回 isWeekend boolean + multiplier', async () => {
  const src = await readFile(SERVER_INDEX, 'utf8');
  assert.match(src, /\/api\/weekend\/status/);
  assert.match(src, /isWeekend/);
  assert.match(src, /multiplier/);
});

// ─── B1. 连胜阶梯 ─────────────────────────────────────────────────────
test('streak: GET /api/streak/status 返回 tiers 数组（端点未上线则 skip）', async t => {
  const { base } = await startServer(t);
  const cookie = await registerUser(base, 'streak_u1');
  if (!(await endpointExists(base, cookie, '/api/streak/status'))) {
    t.skip('/api/streak/status 未上线（韩明任务 #69 in_progress）');
    return;
  }
  const res = await request(base, 'GET', '/api/streak/status', { cookie });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.ok(Array.isArray(res.json.tiers), 'tiers 应是数组');
  // 每个 tier 应有 threshold + canClaim 字段
  for (const tier of res.json.tiers) {
    assert.ok('threshold' in tier || 'days' in tier || 'streak' in tier || 'tier' in tier, 'tier 应有阶梯阈值');
    assert.equal(typeof tier.canClaim, 'boolean', 'tier.canClaim 是 boolean');
  }
});

test('streak: streak<3 时所有 tier canClaim=false（端点未上线则 skip）', async t => {
  const { base } = await startServer(t);
  const cookie = await registerUser(base, 'streak_u2');
  if (!(await endpointExists(base, cookie, '/api/streak/status'))) {
    t.skip('/api/streak/status 未上线');
    return;
  }
  const res = await request(base, 'GET', '/api/streak/status', { cookie });
  // 新用户 streak=0
  for (const tier of res.json.tiers || []) {
    assert.equal(tier.canClaim, false, `streak=0 时 tier 应不可领，got ${JSON.stringify(tier)}`);
  }
});

test('streak: POST /api/streak/claim/999 → 400 无效阶梯（端点未上线则 skip）', async t => {
  const { base } = await startServer(t);
  const cookie = await registerUser(base, 'streak_u3');
  const r = await request(base, 'POST', '/api/streak/claim/999', { cookie });
  if (r.status === 404) { t.skip('/api/streak/claim 未上线'); return; }
  assert.ok([400, 409, 422].includes(r.status), `无效阶梯应非 2xx, got ${r.status}`);
});

test('streak: POST /api/streak/claim/3 重复领 → 409（端点未上线则 skip）', async t => {
  const { base } = await startServer(t);
  const cookie = await registerUser(base, 'streak_u4');
  const first = await request(base, 'POST', '/api/streak/claim/3', { cookie });
  if (first.status === 404) { t.skip('/api/streak/claim 未上线'); return; }
  // 新用户 streak=0，第一次本就不该成功；如果 200 那就重复领第二次应 409
  if (first.status === 200) {
    const dup = await request(base, 'POST', '/api/streak/claim/3', { cookie });
    assert.equal(dup.status, 409, '重复领应 409');
  } else {
    assert.ok([400, 409].includes(first.status), `streak 不够应 4xx, got ${first.status}`);
  }
});

// ─── B2. 7 天签到 ─────────────────────────────────────────────────────
test('signin: GET /api/signin/status 含 canSignToday / streak / claimed（端点未上线则 skip）', async t => {
  const { base } = await startServer(t);
  const cookie = await registerUser(base, 'signin_u1');
  if (!(await endpointExists(base, cookie, '/api/signin/status'))) {
    t.skip('/api/signin/status 未上线（韩明任务 #69 in_progress）');
    return;
  }
  const res = await request(base, 'GET', '/api/signin/status', { cookie });
  assert.equal(res.status, 200);
  assert.equal(typeof res.json.canSignToday, 'boolean', 'canSignToday boolean');
  assert.equal(typeof res.json.streak, 'number', 'streak number');
  // claimed 可以是 array 或 object
  assert.ok('claimed' in res.json || 'days' in res.json, '应有 claimed/days');
});

test('signin: 同一天 2 次签到 → 第二次 409（端点未上线则 skip）', async t => {
  const { base } = await startServer(t);
  const cookie = await registerUser(base, 'signin_u2');
  const first = await request(base, 'POST', '/api/signin/today', { cookie });
  if (first.status === 404) { t.skip('/api/signin/today 未上线'); return; }
  assert.equal(first.status, 200, '首次签到应 200');
  const dup = await request(base, 'POST', '/api/signin/today', { cookie });
  assert.equal(dup.status, 409, '同日重复签到应 409');
});

// ─── B3. 周末双倍 ─────────────────────────────────────────────────────
test('weekend: source 含 weekendDouble 逻辑（getUTCDay() 0 或 6）', async () => {
  const src = await readFile(GAME_LOGIC, 'utf8');
  assert.match(src, /weekendDouble/, 'game-logic 应含 weekendDouble 标记');
  assert.match(src, /getUTCDay\(\)/, '应用 getUTCDay() 判周末');
  assert.match(src, /__weekday === 0 \|\| __weekday === 6/, '应判周日(0) 或 周六(6)');
  assert.match(src, /exp \* 2/, 'weekend doubles exp');
});

test('weekend: 周六/周日 applyAnswerRewards 触发 weekendDouble', async t => {
  // 通过 mock Date.now 控制 getUTCDay
  const { applyAnswerRewards } = await import('../server/game-logic.mjs');
  const realNow = Date.now;
  // 2026-05-23 周六 00:00 UTC + 8h offset → Beijing 08:00 周六
  // 我们直接挑一个 UTC 周五 16:00 之后 → +8 后周六 00:00
  // 2026-05-23T00:00:00Z 本身就是周六（UTC 周六）
  const saturdayUTC = new Date('2026-05-23T08:00:00Z').getTime(); // +8h 后仍周六
  const sundayUTC = new Date('2026-05-24T08:00:00Z').getTime();
  const weekdayUTC = new Date('2026-05-20T08:00:00Z').getTime(); // 周三

  function runOnce(ts) {
    Date.now = () => ts;
    const user = { bag: [] };
    const pet = { exp: 0, level: 1, friendship: 0 };
    return applyAnswerRewards({ user, pet, correct: true, difficulty: 2, subject: 'math', streak: 0, seed: 'fixed-seed' });
  }
  try {
    const sat = runOnce(saturdayUTC);
    const sun = runOnce(sundayUTC);
    const wed = runOnce(weekdayUTC);
    assert.equal(sat.weekendDouble, true, '周六应 weekendDouble=true');
    assert.equal(sun.weekendDouble, true, '周日应 weekendDouble=true');
    assert.ok(!wed.weekendDouble, '周三不应 weekendDouble');
    // 经验值：周末应 >= 平日（同样 difficulty/streak 下）
    assert.ok(sat.expGained > wed.expGained, `周六经验 ${sat.expGained} 应 > 平日 ${wed.expGained}`);
  } finally {
    Date.now = realNow;
  }
});

test('weekend: GET /api/weekend/status isWeekend 字段 boolean（端点未上线则 skip）', async t => {
  const { base } = await startServer(t);
  const cookie = await registerUser(base, 'weekend_u1');
  if (!(await endpointExists(base, cookie, '/api/weekend/status'))) {
    t.skip('/api/weekend/status 未上线');
    return;
  }
  const res = await request(base, 'GET', '/api/weekend/status', { cookie });
  assert.equal(res.status, 200);
  assert.equal(typeof res.json.isWeekend, 'boolean');
});
