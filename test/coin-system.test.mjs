// test/coin-system.test.mjs
// NG 金币系统改造回归 — Wave v1.0 柯林
//
// 设计说明：
// - NG 决策：金币 = 实付货币等价，不能凭空赠送。
//   * 新用户初始 coins = 0（之前 100，已删）
//   * 老用户已经持有的 coins 不回收（既得利益）
//   * admin 是唯一"无中生有"入口（v1.0 充值由 admin 代发）
//   * 监护人转赠保留（家庭内部转账）
//   * 商城 / 装备 v1.0 占位 503
// - 路由都注册在 server/index.mjs 内部（不是单独 module），难以纯 stub 提取。
//   折中策略：
//   * Section A：直接 import normalizeUser，单元测试新用户/老用户路径
//   * Section B-E：static source-scan 校验 routes 注册 + 关键逻辑存在
//     这种方式不会跑真 server，但能锁住"改了语义/删了路由"的回归
// - sandbox mount 滞后是已知坑 —— 若 file read 报 ENOENT 是 mount lag，不是 bug

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const INDEX_PATH = path.join(REPO_ROOT, 'server', 'index.mjs');

// 读一次，所有静态扫描共用
let src = '';
try {
  src = fs.readFileSync(INDEX_PATH, 'utf8');
} catch (e) {
  // mount lag fallback —— 让后续 test 自己 fail，error 信息更清晰
  src = '';
}

// ----------------------------------------------------------------
// LIVE HTTP helpers
// ----------------------------------------------------------------

let livePhoneSeed = 62000000;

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
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-coins-'));
  const dbFile = path.join(dir, 'db.json');
  const questionBankDir = path.join(dir, 'question-bank');
  const learningPathDir = path.join(dir, 'learning-paths');
  await cp(path.join(REPO_ROOT, 'server', 'data', 'question-bank'), questionBankDir, { recursive: true });
  await cp(path.join(REPO_ROOT, 'server', 'data', 'learning-paths'), learningPathDir, { recursive: true });
  await writeFile(dbFile, JSON.stringify({ users: [], nextUserId: 1, audit: [] }, null, 2));

  const port = 26000 + Math.floor(Math.random() * 10000);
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
  age = 18,
  grade = 12,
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

// ----------------------------------------------------------------
// A. 新用户初始金币
// ----------------------------------------------------------------

test('A1. normalizeUser: 新用户（coins 字段缺失） -> coins === 0', async () => {
  const { normalizeUser } = await import('../server/store/normalize.mjs');
  const fresh = normalizeUser({
    id: 100, phone: '13800000100', username: 'fresh', passwordHash: 'x',
    // 故意不传 coins，模拟新注册路径
  });
  assert.equal(fresh.coins, 0, '新用户初始 coins 必须是 0（NG 决策：不能凭空赠送）');
});

test('A2. normalizeUser: 老用户 coins=100 不回收', async () => {
  const { normalizeUser } = await import('../server/store/normalize.mjs');
  const veteran = normalizeUser({
    id: 1, phone: '13800000001', username: 'old', passwordHash: 'x',
    coins: 100,
  });
  assert.equal(veteran.coins, 100, '老用户已得金币不回收（既得利益）');
});

test('A2b. normalizeUser: 老用户 coins=0 也保留为 0（不是回收）', async () => {
  const { normalizeUser } = await import('../server/store/normalize.mjs');
  const u = normalizeUser({ id: 2, coins: 0 });
  assert.equal(u.coins, 0);
});

test('A2c. normalizeUser: 非法 coins 字符串 -> 0（防脏数据）', async () => {
  const { normalizeUser } = await import('../server/store/normalize.mjs');
  const u = normalizeUser({ id: 3, coins: 'abc' });
  assert.equal(u.coins, 0, '非有限数字回落到 0');
});

test('A3. 注册路径里不出现 coins: 100（防回退）', () => {
  if (!src) return assert.fail('server/index.mjs 读取失败 — 可能是 sandbox mount lag');
  // 匹配 register handler 体里出现 coins 数字字面量
  // 实际写法是默认 0（通过 normalize），所以这里不该出现 coins: 100 / coins:100
  assert.ok(!/coins\s*:\s*100\b/.test(src), '注册路径不应有 coins:100 硬编码');
});

// ----------------------------------------------------------------
// B. admin 赠金币 — static source scan
// ----------------------------------------------------------------

test('B1. POST /api/admin/users/:userId/grant-coins 已注册', () => {
  if (!src) return assert.fail('server/index.mjs 读取失败 — 可能是 sandbox mount lag');
  assert.match(src,
    /app\.post\(\s*['"]\/api\/admin\/users\/:userId\/grant-coins['"]/,
    'admin grant-coins 路由必须存在');
});

test('B1b. admin grant-coins 路由挂 requireAdmin 中间件', () => {
  if (!src) return assert.fail('server/index.mjs 读取失败 — 可能是 sandbox mount lag');
  // 匹配同一行（router 定义行）里有 requireAdmin
  const m = src.match(/app\.post\(\s*['"]\/api\/admin\/users\/:userId\/grant-coins['"][^)]*\)/);
  assert.ok(m, '应能找到 admin grant-coins 路由定义');
  assert.match(m[0], /requireAdmin/, '必须有 requireAdmin 中间件 -> 非 admin 走 403');
});

test('B2/B3/B4. amount 校验：0 / >100000 / <-100000 -> 400', () => {
  if (!src) return assert.fail('server/index.mjs 读取失败 — 可能是 sandbox mount lag');
  // 取 admin grant-coins handler 体
  const idx = src.indexOf("'/api/admin/users/:userId/grant-coins'");
  assert.ok(idx > 0, '路由定义必须存在');
  const slice = src.slice(idx, idx + 1500);
  // amount === 0 / amount < -100000 / amount > 100000 三个条件都要存在
  assert.match(slice, /amount\s*===\s*0|amount\s*==\s*0/, 'amount===0 必须被拒绝');
  assert.match(slice, /-100000/, '下限 -100000 校验必须存在');
  assert.match(slice, /100000/, '上限 100000 校验必须存在');
  assert.match(slice, /status\(400\)/, 'amount 不合法返回 400');
});

test('B5. amount 负数 = 扣除（newBalance 用 Math.max(0, ...) 不会 < 0）', () => {
  if (!src) return assert.fail('server/index.mjs 读取失败 — 可能是 sandbox mount lag');
  const idx = src.indexOf("'/api/admin/users/:userId/grant-coins'");
  const slice = src.slice(idx, idx + 1500);
  assert.match(slice, /Math\.max\(\s*0\s*,/, '余额必须用 Math.max(0, …) 兜底 -> 扣除不会负数');
});

test('B6. user 不存在 -> 404', () => {
  if (!src) return assert.fail('server/index.mjs 读取失败 — 可能是 sandbox mount lag');
  const idx = src.indexOf("'/api/admin/users/:userId/grant-coins'");
  const slice = src.slice(idx, idx + 1500);
  assert.match(slice, /用户不存在|404/, 'user 找不到必须 404');
  assert.match(slice, /status:\s*404/, '应以 status 404 throw');
});

test('B7. audit log 写入 type=admin-grant-coins', () => {
  if (!src) return assert.fail('server/index.mjs 读取失败 — 可能是 sandbox mount lag');
  const idx = src.indexOf("'/api/admin/users/:userId/grant-coins'");
  const slice = src.slice(idx, idx + 1500);
  assert.match(slice, /db\.audit\.push/, 'audit 必须落库');
  assert.match(slice, /admin-grant-coins/, 'audit type 必须是 admin-grant-coins');
  assert.match(slice, /adminId/, 'audit 必须记 adminId');
  assert.match(slice, /targetUserId/, 'audit 必须记 targetUserId');
});

// ----------------------------------------------------------------
// C. 商城占位
// ----------------------------------------------------------------

test('C1. GET /api/shop -> 503 with message', () => {
  if (!src) return assert.fail('server/index.mjs 读取失败 — 可能是 sandbox mount lag');
  assert.match(src, /app\.get\(\s*['"]\/api\/shop['"]/, 'GET /api/shop 必须注册');
  // 同 handler 体内（取 1200 字符窗口）应有 503 + message
  const m = src.match(/app\.get\(\s*['"]\/api\/shop['"][\s\S]{0,800}?\}\s*\)/);
  assert.ok(m, '/api/shop handler 体可定位');
  assert.match(m[0], /status\(503\)/, '/api/shop 必须返回 503');
  assert.match(m[0], /message/i, '/api/shop 503 体必须带 message');
});

test('C2. POST /api/shop/buy -> 503', () => {
  if (!src) return assert.fail('server/index.mjs 读取失败 — 可能是 sandbox mount lag');
  assert.match(src, /app\.post\(\s*['"]\/api\/shop\/buy['"]/, 'POST /api/shop/buy 必须注册');
  const m = src.match(/app\.post\(\s*['"]\/api\/shop\/buy['"][\s\S]{0,800}?\}\s*\)/);
  assert.ok(m);
  assert.match(m[0], /status\(503\)/, '/api/shop/buy 必须返回 503');
});

test('C2b. GET /api/shop/items -> 503（额外占位）', () => {
  if (!src) return assert.fail('server/index.mjs 读取失败 — 可能是 sandbox mount lag');
  // 这条不在硬性要求里，但顺手覆盖
  if (src.includes("'/api/shop/items'")) {
    const m = src.match(/app\.get\(\s*['"]\/api\/shop\/items['"][\s\S]{0,800}?\}\s*\)/);
    assert.ok(m && /status\(503\)/.test(m[0]), '/api/shop/items 已存在且必须 503');
  }
});

// ----------------------------------------------------------------
// D. 装备系统已实装
// ----------------------------------------------------------------

test('D1. equipment routes are mounted through registerEquipmentRoutes', () => {
  if (!src) return assert.fail('server/index.mjs 读取失败 — 可能是 sandbox mount lag');
  assert.match(src, /import \{ registerEquipmentRoutes \} from ['"]\.\/routes\/equipment\.mjs['"]/, '装备路由模块必须导入');
  assert.match(src, /registerEquipmentRoutes\(app,\s*\{ requireAuth, loadDb, mutateDb/, '装备路由必须挂载到 app');
});

test('D2. equipment module exposes list, pet, equip and unequip endpoints', () => {
  const equipmentSrc = fs.readFileSync(path.join(REPO_ROOT, 'server', 'routes', 'equipment.mjs'), 'utf8');
  for (const route of [
    "app.get('/api/equipment/list'",
    "app.get('/api/equipment/pet/:petId'",
    "app.post('/api/equipment/equip'",
    "app.post('/api/equipment/unequip'",
  ]) {
    assert.match(equipmentSrc, new RegExp(route.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
});

// ----------------------------------------------------------------
// E. 监护人转赠（保留路径）
// ----------------------------------------------------------------

test('E1. POST /api/guardian/grant-coins/:childId 路由仍保留', () => {
  if (!src) return assert.fail('server/index.mjs 读取失败 — 可能是 sandbox mount lag');
  assert.match(src,
    /app\.post\(\s*['"]\/api\/guardian\/grant-coins\/:childId['"]/,
    'guardian grant-coins 路由必须保留（家庭内部转账，不删）');
});

test('E2. guardian grant-coins 挂 requireGuardianOf -> 未绑定关系返回非 200', () => {
  if (!src) return assert.fail('server/index.mjs 读取失败 — 可能是 sandbox mount lag');
  const m = src.match(/app\.post\(\s*['"]\/api\/guardian\/grant-coins\/:childId['"][^)]*\)/);
  assert.ok(m, 'guardian grant-coins 定义可定位');
  assert.match(m[0], /requireGuardianOf/, '必须有 requireGuardianOf 中间件 -> 未绑定 child 直接拒绝');
  assert.match(m[0], /requireAuth/, '同时挂 requireAuth');
});

test('E3. guardian grant-coins 余额不足 -> 4xx 且不放行', () => {
  if (!src) return assert.fail('server/index.mjs 读取失败 — 可能是 sandbox mount lag');
  const idx = src.indexOf("'/api/guardian/grant-coins/:childId'");
  const slice = src.slice(idx, idx + 1500);
  assert.match(slice, /selfCoins\s*<\s*amount|amount\s*>\s*selfCoins|余额不足/,
    '必须校验 self 余额 >= amount');
  assert.match(slice, /status:\s*40[02]|status\(40[02]\)/,
    '余额不足应返回 400 或 402（实际是 402）');
});

test('E4. guardian grant-coins 双向更新 + audit', () => {
  if (!src) return assert.fail('server/index.mjs 读取失败 — 可能是 sandbox mount lag');
  const idx = src.indexOf("'/api/guardian/grant-coins/:childId'");
  const slice = src.slice(idx, idx + 1500);
  assert.match(slice, /self\.coins\s*=/, '必须扣 self.coins');
  assert.match(slice, /child\.coins\s*=/, '必须加 child.coins');
  assert.match(slice, /guardian-grant-coins/, 'audit type=guardian-grant-coins');
});

test('E5. guardian grant-coins 拒绝非正整数 amount', () => {
  if (!src) return assert.fail('server/index.mjs 读取失败 — 可能是 sandbox mount lag');
  const idx = src.indexOf("'/api/guardian/grant-coins/:childId'");
  const slice = src.slice(idx, idx + 1500);
  assert.match(slice, /amount\s*<=\s*0|amount\s*<\s*1|Number\.isInteger/,
    '必须拒绝 0 / 负数 / 小数');
});

// ----------------------------------------------------------------
// LIVE: real HTTP + persisted JSON
// ----------------------------------------------------------------

test('LIVE: spawn server 跑 admin grant-coins 真实 HTTP 流', async t => {
  const { base, dbFile } = await startLiveServer(t);
  const admin = await registerLiveUser(base, { username: 'coin_admin', age: 30, grade: 12 });
  const user = await registerLiveUser(base, { username: 'coin_user', age: 16, grade: 10 });

  const res = await liveRequest(base, 'POST', `/api/admin/users/${user.json.user.id}/grant-coins`, {
    cookie: admin.cookie,
    body: { amount: 250 },
  });

  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.userId, user.json.user.id);
  assert.equal(res.json.coins, 250);
  assert.equal(res.json.delta, 250);

  const db = await readLiveDb(dbFile);
  const stored = db.users.find(u => Number(u.id) === Number(user.json.user.id));
  assert.equal(stored.coins, 250);
  const audit = (db.audit || []).find(a =>
    a.type === 'admin-grant-coins'
    && Number(a.adminId) === Number(admin.json.user.id)
    && Number(a.targetUserId) === Number(user.json.user.id)
  );
  assert.ok(audit, 'admin-grant-coins audit must be persisted');
  assert.equal(audit.amount, 250);
  assert.equal(audit.newBalance, 250);
});

test('LIVE: admin grant-coins 并发竞态（同账户同时充值）', async t => {
  const { base, dbFile } = await startLiveServer(t);
  const admin = await registerLiveUser(base, { username: 'coin_admin2', age: 30, grade: 12 });
  const user = await registerLiveUser(base, { username: 'coin_user2', age: 16, grade: 10 });

  const [first, second] = await Promise.all([
    liveRequest(base, 'POST', `/api/admin/users/${user.json.user.id}/grant-coins`, {
      cookie: admin.cookie,
      body: { amount: 120 },
    }),
    liveRequest(base, 'POST', `/api/admin/users/${user.json.user.id}/grant-coins`, {
      cookie: admin.cookie,
      body: { amount: 80 },
    }),
  ]);
  assert.equal(first.status, 200, JSON.stringify(first.json));
  assert.equal(second.status, 200, JSON.stringify(second.json));

  const db = await readLiveDb(dbFile);
  const stored = db.users.find(u => Number(u.id) === Number(user.json.user.id));
  assert.equal(stored.coins, 200);
  assert.deepEqual(
    (db.audit || [])
      .filter(a => a.type === 'admin-grant-coins' && Number(a.targetUserId) === Number(user.json.user.id))
      .map(a => Number(a.amount))
      .sort((a, b) => a - b),
    [80, 120],
  );
});

test('LIVE: guardian grant-coins 与 admin grant-coins 跨路由并发串行', async t => {
  const { base, dbFile } = await startLiveServer(t);
  const admin = await registerLiveUser(base, { username: 'coin_admin3', age: 30, grade: 12 });
  const parent = await registerLiveUser(base, { username: 'coin_parent', age: 35, grade: 12, role: 'parent' });
  const child = await registerLiveUser(base, { username: 'coin_child', age: 10, grade: 4 });

  const seedParent = await liveRequest(base, 'POST', `/api/admin/users/${parent.json.user.id}/grant-coins`, {
    cookie: admin.cookie,
    body: { amount: 500 },
  });
  assert.equal(seedParent.status, 200, JSON.stringify(seedParent.json));

  const bind = await liveRequest(base, 'POST', '/api/guardian/bind-dependent', {
    cookie: parent.cookie,
    body: { childPhone: child.phone },
  });
  assert.equal(bind.status, 200, JSON.stringify(bind.json));

  const [adminGrant, guardianGrant] = await Promise.all([
    liveRequest(base, 'POST', `/api/admin/users/${parent.json.user.id}/grant-coins`, {
      cookie: admin.cookie,
      body: { amount: 100 },
    }),
    liveRequest(base, 'POST', `/api/guardian/grant-coins/${child.json.user.id}`, {
      cookie: parent.cookie,
      body: { amount: 250 },
    }),
  ]);
  assert.equal(adminGrant.status, 200, JSON.stringify(adminGrant.json));
  assert.equal(guardianGrant.status, 200, JSON.stringify(guardianGrant.json));

  const db = await readLiveDb(dbFile);
  const storedParent = db.users.find(u => Number(u.id) === Number(parent.json.user.id));
  const storedChild = db.users.find(u => Number(u.id) === Number(child.json.user.id));
  assert.equal(storedParent.coins, 350);
  assert.equal(storedChild.coins, 250);
  assert.ok((db.audit || []).some(a =>
    a.type === 'admin-grant-coins'
    && Number(a.targetUserId) === Number(parent.json.user.id)
    && Number(a.amount) === 100
  ));
  assert.ok((db.audit || []).some(a =>
    a.type === 'guardian-grant-coins'
    && Number(a.userId) === Number(parent.json.user.id)
    && Number(a.targetUserId) === Number(child.json.user.id)
    && Number(a.amount) === 250
  ));
});
