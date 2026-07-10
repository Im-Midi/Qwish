import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import mysql from 'mysql2/promise';

const DEFAULT_MAIN_DATABASE = 'pet_paradise_dev';
const ROOT = new URL('..', import.meta.url).pathname;

function argValue(name, fallback = null) {
  const prefix = `--${name}=`;
  const inline = process.argv.find(arg => arg.startsWith(prefix));
  if (inline) return inline.slice(prefix.length);
  const idx = process.argv.indexOf(`--${name}`);
  return idx >= 0 ? process.argv[idx + 1] : fallback;
}

function boolArg(name) {
  return process.argv.includes(`--${name}`);
}

function mysqlBaseConfig({ root = false, database = undefined } = {}) {
  return {
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: root ? (process.env.MYSQL_ROOT_USER || 'root') : (process.env.MYSQL_USER || 'pet_paradise'),
    password: root ? (process.env.MYSQL_ROOT_PASSWORD || '') : (process.env.MYSQL_PASSWORD || 'pet_paradise_dev'),
    database,
    multipleStatements: true,
  };
}

function runNode(script, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script], {
      cwd: ROOT,
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; process.stdout.write(chunk); });
    child.stderr.on('data', chunk => { stderr += chunk; process.stderr.write(chunk); });
    child.on('error', reject);
    child.on('close', code => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(Object.assign(new Error(`${script} exited with ${code}`), { code, stdout, stderr }));
    });
  });
}

async function waitForHealth(baseUrl, timeoutMs = 15000) {
  const start = Date.now();
  let lastError = null;
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return await res.json();
      lastError = new Error(`health status ${res.status}`);
    } catch (err) {
      lastError = err;
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw lastError || new Error('health check timed out');
}

function startServer({ database, port }) {
  const child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: ROOT,
    env: {
      ...process.env,
      DATA_STORE: 'mysql',
      MYSQL_DATABASE: database,
      PORT: String(port),
      SESSION_SECRET: `mysql-smoke-${crypto.randomUUID()}`,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', chunk => { stdout += chunk; process.stdout.write(chunk); });
  child.stderr.on('data', chunk => { stderr += chunk; process.stderr.write(chunk); });
  return { child, logs: () => ({ stdout, stderr }) };
}

async function requestJson(url, { method = 'GET', body = undefined, cookie = '' } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  const json = text ? JSON.parse(text) : {};
  if (!res.ok) throw new Error(`${method} ${url} failed ${res.status}: ${text}`);
  return { res, json };
}

async function runApiSmoke(baseUrl, database) {
  const username = `smoke_${Date.now().toString(36)}`;
  const registered = await requestJson(`${baseUrl}/api/register`, {
    method: 'POST',
    body: { username, password: 'smoke-pass-123', age: 9, grade: 3, goal: 'mysql smoke' },
  });
  const cookie = registered.res.headers.get('set-cookie')?.split(';')[0] || '';
  if (!cookie) throw new Error('register did not return a session cookie');

  const openBall = await requestJson(`${baseUrl}/api/open-ball`, { method: 'POST', body: {}, cookie });
  const pet = openBall.json?.user?.pokemon?.[0];
  if (!pet?.instanceId) throw new Error('open-ball did not create a starter pokemon');

  const encounter = await requestJson(`${baseUrl}/api/wild/encounter?regionId=grassland`, { cookie });
  if (!encounter.json?.pokemon?.id) throw new Error('wild encounter did not create a pokedex entry');

  const lesson = await requestJson(`${baseUrl}/api/lesson/start`, {
    method: 'POST',
    body: { subject: 'math', difficulty: 1, count: 3, instanceId: pet.instanceId },
    cookie,
  });
  const answer = lesson.json?.question?.choices?.[0];
  await requestJson(`${baseUrl}/api/lesson/answer`, { method: 'POST', body: { answer }, cookie });

  const chat = await requestJson(`${baseUrl}/api/chat/messages`, {
    method: 'POST',
    body: { channel: 'world', content: 'mysql smoke hello' },
    cookie,
  });
  if (chat.json?.storage !== 'memory-and-localStorage') throw new Error('world chat smoke returned unexpected storage');

  const conn = await mysql.createConnection(mysqlBaseConfig({ database }));
  let normalizedInventory = [];
  let normalizedPokemon = [];
  let normalizedPokedex = [];
  let legacyBag = [];
  let legacyPokemon = [];
  let legacyPokedex = {};
  try {
    const [users] = await conn.execute('SELECT id, bag, pokemon, pokedex FROM users WHERE username=?', [username]);
    const userRow = users[0];
    if (!userRow?.id) throw new Error('mysql smoke user was not persisted');
    legacyBag = Array.isArray(userRow.bag) ? userRow.bag : JSON.parse(userRow.bag || '[]');
    legacyPokemon = Array.isArray(userRow.pokemon) ? userRow.pokemon : JSON.parse(userRow.pokemon || '[]');
    legacyPokedex = userRow.pokedex && typeof userRow.pokedex === 'object' ? userRow.pokedex : JSON.parse(userRow.pokedex || '{}');
    const [items] = await conn.execute('SELECT item_id AS itemId, item_key AS itemKey, qty, payload FROM user_inventory_items WHERE user_id=?', [userRow.id]);
    normalizedInventory = items;
    const [pets] = await conn.execute('SELECT instance_id AS instanceId, pokemon_id AS pokemonId, payload FROM user_pokemon WHERE user_id=?', [userRow.id]);
    normalizedPokemon = pets;
    const [dexEntries] = await conn.execute('SELECT pokemon_id AS pokemonId, seen, caught, payload FROM user_pokedex_entries WHERE user_id=?', [userRow.id]);
    normalizedPokedex = dexEntries;
    if (!normalizedInventory.length) throw new Error('open-ball inventory was not written to user_inventory_items');
    if (!legacyBag.length) throw new Error('open-ball inventory was not preserved in users.bag JSON');
    if (normalizedInventory.some(item => Number(item.qty || 0) <= 0)) throw new Error('non-positive inventory qty persisted to user_inventory_items');
    if (!normalizedPokemon.length) throw new Error('starter pokemon was not written to user_pokemon');
    if (!legacyPokemon.length) throw new Error('starter pokemon was not preserved in users.pokemon JSON');
    if (!normalizedPokedex.length) throw new Error('wild encounter pokedex was not written to user_pokedex_entries');
    if (!Object.keys(legacyPokedex).length) throw new Error('wild encounter pokedex was not preserved in users.pokedex JSON');

    await conn.execute('DELETE FROM user_inventory_items WHERE user_id=?', [userRow.id]);
    await conn.execute('DELETE FROM user_pokemon WHERE user_id=?', [userRow.id]);
    await conn.execute('DELETE FROM user_pokedex_entries WHERE user_id=?', [userRow.id]);
    const fallbackMe = await requestJson(`${baseUrl}/api/me`, { cookie });
    if (!(fallbackMe.json?.user?.bag || []).length) throw new Error('users.bag JSON fallback did not rebuild API bag when normalized inventory was empty');
    if (!(fallbackMe.json?.user?.pokemon || []).length) throw new Error('users.pokemon JSON fallback did not rebuild API pokemon when normalized pokemon was empty');
    const fallbackPokedex = await requestJson(`${baseUrl}/api/pokedex`, { cookie });
    if (!(fallbackPokedex.json?.summary?.seenCount > 0)) throw new Error('users.pokedex JSON fallback did not rebuild API pokedex when normalized pokedex was empty');
  } finally {
    await conn.end();
  }

  return { username, petInstanceId: pet.instanceId, normalizedInventory: normalizedInventory.length, normalizedPokemon: normalizedPokemon.length, normalizedPokedex: normalizedPokedex.length, legacyBag: legacyBag.length, legacyPokemon: legacyPokemon.length, legacyPokedex: Object.keys(legacyPokedex).length };
}

async function dropDatabase(database) {
  const conn = await mysql.createConnection(mysqlBaseConfig({ root: true }));
  try {
    await conn.query(`DROP DATABASE IF EXISTS \`${database}\``);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  } finally {
    await conn.end();
  }
}

async function main() {
  const database = argValue('database', process.env.MYSQL_SMOKE_DATABASE || `pet_paradise_smoke_${Date.now().toString(36)}`);
  const port = Number(argValue('port', process.env.MYSQL_SMOKE_PORT || 5197));
  const keepDatabase = boolArg('keep-database') || process.env.MYSQL_SMOKE_KEEP_DATABASE === '1';
  if (database === DEFAULT_MAIN_DATABASE && !boolArg('allow-main-db')) {
    throw new Error(`Refusing to run destructive smoke against ${DEFAULT_MAIN_DATABASE}; pass --allow-main-db only for deliberate main-db validation.`);
  }

  const env = { MYSQL_DATABASE: database, QUESTION_TARGET_PER_SUBJECT: '3' };
  let server = null;
  let cleanup = { ok: false, skipped: false };
  try {
    console.log(JSON.stringify({ step: 'setup', database }, null, 2));
    await runNode('scripts/setup-mysql.mjs', env);
    console.log(JSON.stringify({ step: 'migrate-questions', database, targetPerSubject: 3 }, null, 2));
    await runNode('scripts/migrate-question-bank-mysql.mjs', env);
    console.log(JSON.stringify({ step: 'check-questions', database }, null, 2));
    await runNode('scripts/check-question-db.mjs', { ...env, STRICT_QUESTION_DB_CHECK: '1' });

    server = startServer({ database, port });
    const baseUrl = `http://127.0.0.1:${port}`;
    const health = await waitForHealth(baseUrl);
    if (health.dataStore !== 'mysql') throw new Error(`expected mysql dataStore, got ${health.dataStore}`);
    const smoke = await runApiSmoke(baseUrl, database);
    console.log(JSON.stringify({ ok: true, database, port, health, smoke }, null, 2));
  } finally {
    if (server) {
      server.child.kill('SIGTERM');
      await new Promise(resolve => server.child.once('close', resolve));
    }
    if (keepDatabase) cleanup = { ok: false, skipped: true, database };
    else cleanup = await dropDatabase(database);
    if (!cleanup.ok) console.error(JSON.stringify({ cleanup, database }, null, 2));
    else console.log(JSON.stringify({ cleanup, database }, null, 2));
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
