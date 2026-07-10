// test/store-json.test.mjs
// Smoke coverage for server/store/* -- focuses on mutateDb serialization.
// Does NOT spawn the full Express server; loads the store module directly
// against a temp directory.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

async function withTmpStore(t) {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-store-'));
  const dbFile = path.join(dir, 'db.json');
  const prev = {
    PET_PARADISE_DATA_DIR: process.env.PET_PARADISE_DATA_DIR,
    PET_PARADISE_DB_FILE: process.env.PET_PARADISE_DB_FILE,
    DATA_STORE: process.env.DATA_STORE,
    PET_PARADISE_DISABLE_STORE_LOCK: process.env.PET_PARADISE_DISABLE_STORE_LOCK,
  };
  process.env.PET_PARADISE_DATA_DIR = dir;
  process.env.PET_PARADISE_DB_FILE = dbFile;
  delete process.env.DATA_STORE;
  delete process.env.PET_PARADISE_DISABLE_STORE_LOCK;
  // Fresh import each time to pick up env -- use a cache-busting query string.
  const mod = await import('../server/store/index.mjs?stamp=' + Date.now());
  t.after(async () => {
    process.env.PET_PARADISE_DATA_DIR = prev.PET_PARADISE_DATA_DIR;
    process.env.PET_PARADISE_DB_FILE = prev.PET_PARADISE_DB_FILE;
    if (prev.DATA_STORE === undefined) delete process.env.DATA_STORE;
    else process.env.DATA_STORE = prev.DATA_STORE;
    if (prev.PET_PARADISE_DISABLE_STORE_LOCK === undefined) delete process.env.PET_PARADISE_DISABLE_STORE_LOCK;
    else process.env.PET_PARADISE_DISABLE_STORE_LOCK = prev.PET_PARADISE_DISABLE_STORE_LOCK;
    await rm(dir, { recursive: true, force: true });
  });
  return { mod, dir, dbFile };
}

test('mutateDb serializes concurrent writers so no update is lost', async t => {
  const { mod, dbFile } = await withTmpStore(t);
  const { mutateDb } = mod;
  const N = 25;
  await Promise.all(Array.from({ length: N }, (_, i) =>
    mutateDb(async db => {
      db.counter = (db.counter || 0) + 1;
      db._who = (db._who || []).concat(i);
    })
  ));
  const raw = JSON.parse(await readFile(dbFile, 'utf8'));
  assert.equal(raw.counter, N, 'counter should equal number of writers');
  assert.equal(raw._who.length, N, 'no writers should be lost');
});

test('mutateDb returns the function result', async t => {
  const { mod } = await withTmpStore(t);
  const { mutateDb } = mod;
  const out = await mutateDb(async db => {
    db.users.push({ id: 1, username: 'a' });
    return { count: db.users.length };
  });
  assert.deepEqual(out, { count: 1 });
});

test('PET_PARADISE_DISABLE_STORE_LOCK opts out (still consistent for single writer)', async t => {
  const { mod } = await withTmpStore(t);
  const { mutateDb } = mod;
  process.env.PET_PARADISE_DISABLE_STORE_LOCK = '1';
  try {
    await mutateDb(async db => { db.flag = true; });
    const db = await mod.loadDb();
    assert.equal(db.flag, true);
  } finally {
    delete process.env.PET_PARADISE_DISABLE_STORE_LOCK;
  }
});
