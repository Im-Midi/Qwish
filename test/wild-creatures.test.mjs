// 统一野外精灵捕捉测试。
// 历史资产已删除；野外遭遇现在始终使用原创 Qwish 精灵池。
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const SERVER_INDEX = path.join(ROOT, 'server', 'index.mjs');
const ZODIAC_IDS = new Set([427, 428, 429, 430, 431, 432, 433, 434, 435, 436, 437, 438]);
const ALLOWED_RARITIES = new Set(['common', 'uncommon', 'rare', 'epic', 'legendary']);

test('source: /api/wild/encounter uses the unified creature pool without legacy gates', async () => {
  const src = await readFile(SERVER_INDEX, 'utf8');
  assert.doesNotMatch(src, /req\.query\.v === '2'/, 'encounter should not branch on ?v=2');
  assert.doesNotMatch(src, /req\.query\.type === 'creatures'/, 'encounter should not branch on ?type=creatures');
  assert.match(src, /Array\.from\(creatureById\.values\(\)\)\.filter\(canWildEncounterCreature\)/, 'encounter should use the filtered creature pool');
  assert.match(src, /req\.session\.wildCreature\s*=\s*{/, 'encounter should store a creature encounter in session');
  assert.match(src, /mode: 'creature'/, 'encounter should return mode=creature');
});

test('source: zodiac creatures are blocked from wild encounter and catch', async () => {
  const src = await readFile(SERVER_INDEX, 'utf8');
  const guardBlock = src.match(/function canWildEncounterCreature[\s\S]{0,240}/)?.[0] || '';
  assert.match(guardBlock, /!isZodiacSpecialPokemon\(c\)/, 'wild guard should exclude zodiac creatures');
  assert.match(guardBlock, /!c\.fusionOnly/, 'wild guard should exclude fusion-only creatures');
  assert.match(src, /ZODIAC_WILD_BLOCK_MESSAGE/, 'wild catch should return the zodiac block message if guard is violated');
});

test('source: /api/wild/catch stores captured creatures as normalized pokemon pets', async () => {
  const src = await readFile(SERVER_INDEX, 'utf8');
  assert.match(src, /req\.session\.wildCreature/, 'catch should consume session.wildCreature');
  assert.match(src, /user\.pokemon\.push\(pet\)/, 'catch should push normalized pets into user.pokemon');
  assert.doesNotMatch(src, /user\.creatures\.push\(/, 'catch should not maintain a parallel user.creatures collection');
  assert.match(src, /type: 'wild-catch'/, 'catch should write the unified wild-catch audit event');
});

test('data: creatures.json contains the Qwish pool and marks all zodiac creatures fusion-only', async () => {
  const raw = await readFile(path.join(ROOT, 'server', 'data', 'creatures.json'), 'utf8');
  const data = JSON.parse(raw);
  assert.ok(Array.isArray(data.creatures), 'creatures array');
  assert.equal(data.creatures.length, 438, `expected 438 creatures, got ${data.creatures.length}`);
  for (const c of data.creatures) {
    assert.ok(typeof c.id === 'number', 'id is number');
    assert.ok(typeof c.name === 'string' && c.name.length > 0, 'name is non-empty');
    assert.ok(Array.isArray(c.types) && c.types.length > 0, `creature ${c.id} has types`);
    assert.ok(ALLOWED_RARITIES.has(c.rarity), `creature ${c.id} has valid rarity`);
  }
  const zodiac = data.creatures.filter(c => ZODIAC_IDS.has(Number(c.id)));
  assert.equal(zodiac.length, 12, 'all 12 zodiac creatures are present');
  for (const c of zodiac) {
    assert.equal(c.specialKind, 'zodiac', `creature ${c.id} specialKind`);
    assert.equal(c.fusionOnly, true, `creature ${c.id} fusionOnly`);
    assert.equal(c.uncatchable, true, `creature ${c.id} uncatchable`);
  }
});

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
  const dir = await mkdtemp(path.join(tmpdir(), 'pp-wild-creatures-'));
  const dbFile = path.join(dir, 'db.json');
  const qbDir = path.join(dir, 'question-bank');
  const lpDir = path.join(dir, 'learning-paths');
  await cp(path.join(ROOT, 'server', 'data', 'question-bank'), qbDir, { recursive: true });
  await cp(path.join(ROOT, 'server', 'data', 'learning-paths'), lpDir, { recursive: true });
  await writeFile(dbFile, JSON.stringify({ users: [], nextUserId: 1, audit: [] }, null, 2));
  const port = 25000 + Math.floor(Math.random() * 5000);
  const env = {
    ...process.env,
    PORT: String(port),
    PET_PARADISE_DATA_DIR: dir,
    PET_PARADISE_DB_FILE: dbFile,
    PET_PARADISE_QUESTION_BANK_DIR: qbDir,
    PET_PARADISE_LEARNING_PATH_DIR: lpDir,
    SESSION_SECRET: 'ci-test-secret-32-chars-do-not-use-prod',
    PET_PARADISE_ADMIN_PASSWORD: 'TestAdmin_2026',
    PET_PARADISE_DISABLE_RATELIMIT: '1',
    PET_PARADISE_DISABLE_CSRF: '1',
    PET_PARADISE_DISABLE_MODE_GATING: '1',
    DATA_STORE: 'json',
  };
  const child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: ROOT,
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
      const r = await fetch(base + '/api/health');
      if (r.ok) return { base, dbFile, logs: () => logs };
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 80));
  }
  throw new Error('server did not start: ' + logs);
}

let phoneSeed = 30000000;
async function registerAndLogin(base, name = 'wilduser') {
  const phone = `139${String(phoneSeed++).padStart(8, '0')}`;
  const reg = await request(base, 'POST', '/api/register', {
    body: {
      phone,
      username: name,
      password: 'secret123',
      passwordConfirm: 'secret123',
      age: 12,
      grade: 6,
      role: 'student',
    },
  });
  if (reg.status !== 200) throw new Error('register failed: ' + JSON.stringify(reg.json));
  return { cookie: reg.cookie, phone };
}

async function grantMasterBall(dbFile, phone) {
  const db = JSON.parse(await readFile(dbFile, 'utf8'));
  const user = db.users.find(u => u.phone === phone);
  assert.ok(user, `user ${phone} exists`);
  user.bag ||= [];
  user.bag.push({
    id: 1,
    name: 'master-ball',
    displayName: '大师卡牌',
    category: 'standard-balls',
    qty: 50,
    sprite: '/assets/items/1.png',
  });
  await writeFile(dbFile, JSON.stringify(db, null, 2));
}

function assertCreatureResponse(res) {
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.mode, 'creature');
  assert.ok(res.json.encounterId, 'has encounterId');
  assert.ok(res.json.creature, 'has creature object');
  const c = res.json.creature;
  assert.equal(typeof c.id, 'number');
  assert.equal(typeof c.name, 'string');
  assert.ok(Array.isArray(c.types));
  assert.ok(ALLOWED_RARITIES.has(c.rarity));
  assert.equal(typeof res.json.level, 'number');
  assert.equal(ZODIAC_IDS.has(c.id), false, `zodiac creature ${c.id} should not be wild`);
}

test('dynamic: GET /api/wild/encounter returns unified creature mode by default', async t => {
  const { base } = await startServer(t);
  const { cookie } = await registerAndLogin(base, 'wilddefault');
  const res = await request(base, 'GET', '/api/wild/encounter?regionId=grassland', { cookie });
  assertCreatureResponse(res);
});

test('dynamic: removed legacy query params no longer switch behavior', async t => {
  const { base } = await startServer(t);
  const { cookie } = await registerAndLogin(base, 'wildlegacy');
  for (const query of ['?v=2', '?type=creatures']) {
    const res = await request(base, 'GET', `/api/wild/encounter${query}`, { cookie });
    assertCreatureResponse(res);
  }
});

test('dynamic: master-ball catch writes the captured creature into user.pokemon', async t => {
  const { base, dbFile } = await startServer(t);
  const { cookie, phone } = await registerAndLogin(base, 'wildcatch');
  await grantMasterBall(dbFile, phone);

  let encounter = await request(base, 'GET', '/api/wild/encounter?regionId=grassland', { cookie });
  assertCreatureResponse(encounter);
  let caught = await request(base, 'POST', '/api/wild/catch', {
    cookie,
    body: { encounterId: encounter.json.encounterId, ball: 'master-ball' },
  });
  for (let i = 0; i < 49 && caught.status === 200 && caught.json?.success !== true; i++) {
    encounter = await request(base, 'GET', '/api/wild/encounter?regionId=grassland', { cookie });
    assertCreatureResponse(encounter);
    caught = await request(base, 'POST', '/api/wild/catch', {
      cookie,
      body: { encounterId: encounter.json.encounterId, ball: 'master-ball' },
    });
  }
  const caughtId = encounter.json.creature.id;
  assert.equal(caught.status, 200, JSON.stringify(caught.json));
  assert.equal(caught.json.mode, 'creature');
  assert.equal(caught.json.success, true);
  assert.equal(caught.json.creatureId, caughtId);
  assert.equal(caught.json.pet?.pokemonId, caughtId);
  assert.ok(caught.json.user?.pokemon?.some(p => Number(p.pokemonId) === caughtId), 'public user contains captured pet in pokemon');

  const db = JSON.parse(await readFile(dbFile, 'utf8'));
  const user = db.users.find(u => u.phone === phone);
  assert.ok(user.pokemon.some(p => Number(p.pokemonId) === caughtId), 'stored user.pokemon contains captured pet');
  assert.equal(Array.isArray(user.creatures) ? user.creatures.length : 0, 0, 'no parallel user.creatures collection');
  assert.ok(db.audit.some(row => row.type === 'wild-catch' && Number(row.creatureId) === caughtId), 'wild-catch audit exists');
  assert.equal(db.audit.some(row => row.type === 'creature-catch'), false, 'legacy creature-catch audit is absent');
});
