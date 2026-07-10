import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

async function request(base, method, url, { bearer = '', body } = {}) {
  const headers = { accept: 'application/json' };
  if (bearer) headers.authorization = `Bearer ${bearer}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(base + url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  return { status: res.status, json };
}

async function startServer(t) {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-admin-creatures-xss-'));
  const dbFile = path.join(dir, 'db.json');
  const creaturesJson = path.join(dir, 'creatures.json');
  await writeFile(dbFile, JSON.stringify({ users: [], nextUserId: 1, audit: [] }, null, 2));
  await copyFile(path.join(ROOT, 'server/data/creatures.json'), creaturesJson);

  const port = 29000 + Math.floor(Math.random() * 10000);
  const child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: ROOT,
    env: {
      ...process.env,
      NODE_ENV: 'development',
      PORT: String(port),
      PET_PARADISE_DATA_DIR: dir,
      PET_PARADISE_DB_FILE: dbFile,
      PET_PARADISE_CREATURES_JSON: creaturesJson,
      SESSION_SECRET: 'admin-creatures-xss-live-test-secret',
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
      if (res.ok) return { base, creaturesJson, logs: () => logs };
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 80));
  }
  throw new Error('admin creatures XSS live server did not start: ' + logs);
}

async function registerNativeAdmin(base) {
  const res = await request(base, 'POST', '/api/register', {
    body: {
      phone: '13972000001',
      username: 'admin_creatures_xss',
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
  return res.json.apiToken.token;
}

async function readCreature(creaturesJson, id) {
  const data = JSON.parse(await readFile(creaturesJson, 'utf8'));
  const creature = data.creatures.find(c => Number(c.id) === Number(id));
  assert.ok(creature, `expected creature ${id} in temp creatures.json`);
  return creature;
}

function collectStrings(value, out = []) {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach(v => collectStrings(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach(v => collectStrings(v, out));
  return out;
}

function assertNoHtmlMarkers(value) {
  for (const s of collectStrings(value)) {
    assert.doesNotMatch(s, /[<>]/, `raw angle bracket persisted in ${JSON.stringify(s)}`);
    assert.doesNotMatch(s, /onerror|onload/i, `event handler text persisted in ${JSON.stringify(s)}`);
    assert.doesNotMatch(s, /javascript:/i, `javascript URL text persisted in ${JSON.stringify(s)}`);
    assert.doesNotMatch(s, /<script/i, `script tag persisted in ${JSON.stringify(s)}`);
  }
}

test('admin creature PATCH strips HTML from persisted editable fields', async (t) => {
  const { base, creaturesJson } = await startServer(t);
  const token = await registerNativeAdmin(base);

  const patch = await request(base, 'PATCH', '/api/admin/creatures/c-1', {
    bearer: token,
    body: {
      name: '<img src=x onerror=alert(1)>patched<script>Drop</script>',
      displayName: '<b>Patched</b><svg onload=alert(1)>',
      description: '<p>Safe desc</p><a href="javascript:alert(1)">link</a><script>Drop</script>',
      types: ['<script>fire</script>', 'water'],
      rarity: '<b>legendary</b>',
      baseStats: { hp: 999, attack: '<script>', defense: -3, specialAttack: 77, specialDefense: 88, speed: 99 },
      height: '<svg>1',
      weight: '12<script>',
      abilities: ['<img src=x onerror=alert(1)>focus', '<svg onload=alert(1)>guard', '<b>focus</b>'],
      category: '<iframe src=x>Scout',
      evolution: JSON.stringify([
        { id: '<img>1', name: '<b>Base</b>', displayName: '<script>Drop</script>Base', minLevel: 1 },
        { id: '2<script>Drop</script>', name: 'Next<script>Drop</script>', displayName: 'Next<svg onload=1>', minLevel: 16 },
      ]),
    },
  });
  assert.equal(patch.status, 200, JSON.stringify(patch.json));
  assert.equal(patch.json.ok, true);

  const persisted = await readCreature(creaturesJson, 1);
  assertNoHtmlMarkers({
    name: persisted.name,
    displayName: persisted.displayName,
    description: persisted.description,
    abilities: persisted.abilities,
    category: persisted.category,
    evolution: persisted.evolution,
    evolutionTree: persisted.evolutionTree,
  });
  assert.equal(persisted.name, 'patchedDrop');
  assert.equal(persisted.displayName, 'Patched');
  assert.equal(persisted.description, 'Safe desclinkDrop');
  assert.deepEqual(persisted.types, ['water']);
  assert.equal(persisted.rarity, 'common');
  assert.equal(persisted.height, null);
  assert.equal(persisted.weight, null);
  assert.deepEqual(persisted.abilities, ['focus', 'guard']);
  assert.equal(persisted.category, 'Scout');
});

test('admin creature POST strips HTML from newly created creature fields', async (t) => {
  const { base, creaturesJson } = await startServer(t);
  const token = await registerNativeAdmin(base);

  const create = await request(base, 'POST', '/api/admin/creatures', {
    bearer: token,
    body: {
      name: '<b>newCreature</b><img src=x onerror=alert(1)>',
      displayName: '<span>New Creature</span><script>Drop</script>',
      description: '<p>New desc</p><script>Drop</script>',
      types: ['fire', 'ghost'],
      rarity: 'rare',
      baseStats: { hp: 45, attack: 46, defense: 47, specialAttack: 48, specialDefense: 49, speed: 50 },
      height: '1.2',
      weight: '3.4',
      abilities: '<b>spark</b>,<img src=x onerror=alert(1)>watch,<b>spark</b>',
      category: '<script>Drop</script>Cloud',
    },
  });
  assert.equal(create.status, 200, JSON.stringify(create.json));
  assert.equal(create.json.ok, true);
  assert.equal(Array.isArray(create.json.created), true);

  const created = await readCreature(creaturesJson, create.json.created[0]);
  assertNoHtmlMarkers({
    name: created.name,
    displayName: created.displayName,
    description: created.description,
    abilities: created.abilities,
    category: created.category,
  });
  assert.equal(created.name, 'newCreature');
  assert.equal(created.displayName, 'New CreatureDrop');
  assert.equal(created.description, 'New descDrop');
  assert.deepEqual(created.types, ['fire', 'ghost']);
  assert.equal(created.rarity, 'rare');
  assert.equal(created.height, 1.2);
  assert.equal(created.weight, 3.4);
  assert.deepEqual(created.abilities, ['spark', 'watch']);
  assert.equal(created.category, 'DropCloud');
});
