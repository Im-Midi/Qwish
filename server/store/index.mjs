// server/store/index.mjs
// Store facade: routes DATA_STORE=mysql to mysql-store, else to json-store.
// Public surface (kept identical to the original server/index.mjs signatures):
//   loadDb()                  -> Promise<db>
//   saveDb(db)                -> Promise<void>     (matches former saveMysqlDbOrJson)
//   mutateDb(fn)              -> Promise<result>   (now serialized by Mutex)
//   loadJson(file, fallback)  -> Promise<json>     (auxiliary JSON loader)
//   exists(file)              -> Promise<boolean>
//   Plus normalize helpers re-exported from ./normalize.mjs
//
// In-process Mutex (Week 1 minimum): prevents lost updates when two requests
// race on mutateDb. Single process only.
//
// Week 2 wave 1 update: MySQL writer (saveMysqlDb) now also takes row-level
// SELECT ... FOR UPDATE locks on the affected users inside its transaction,
// so a second Node process / multi-instance deploy is also covered against
// lost updates on the per-user upsert tables. JSON mode is still strictly
// single-process.

import * as jsonStore from './json-store.mjs';
import * as mysqlStore from './mysql-store.mjs';
import { loadJson as _loadJson, exists as _exists } from './json-store.mjs';

export * from './normalize.mjs';
export const loadJson = _loadJson;
export const exists = _exists;

function useMysql() {
  return process.env.DATA_STORE === 'mysql';
}

export async function loadDb() {
  return useMysql() ? await mysqlStore.loadMysqlDb() : await jsonStore.loadDb();
}

// Equivalent to the former saveMysqlDbOrJson(db) helper -- always picks the
// right backend. Kept exported for callers that need a raw save without
// holding the mutex (none today, but room for future direct writes).
export async function saveDb(db) {
  if (useMysql()) await mysqlStore.saveMysqlDb(db);
  else await jsonStore.saveDb(db);
}

// ----- Mutex (Promise queue, no deps) -----
// Why: mutateDb does load -> mutate -> save; two interleaved calls could
// overwrite each other's writes. This serializes the critical section.
// Why skip in tests: api.test.mjs spawns a real server with PET_PARADISE_DATA_DIR
// pointing at a fresh tmpdir per test, so the data is single-tenant within that
// process anyway -- but we still apply the lock there too because the test
// process itself can issue concurrent fetches (Promise.all). The cost is
// negligible (a few microseconds of queueing).
class Mutex {
  constructor() { this._tail = Promise.resolve(); }
  acquire() {
    let release;
    const ticket = new Promise(resolve => { release = resolve; });
    const wait = this._tail.then(() => release);
    this._tail = ticket;
    return wait;
  }
}

const mutex = new Mutex();

// Allow opting out (e.g. for benchmarks or single-flight scripts). Tests run
// with the lock enabled to catch regressions in lock behaviour.
function lockDisabled() {
  return process.env.PET_PARADISE_DISABLE_STORE_LOCK === '1';
}

export async function mutateDb(fn) {
  if (lockDisabled()) {
    const db = await loadDb();
    const result = await fn(db);
    await saveDb(db);
    return result;
  }
  const release = await mutex.acquire();
  try {
    const db = await loadDb();
    const result = await fn(db);
    await saveDb(db);
    return result;
  } finally {
    release();
  }
}

// Exposed for tests that want to assert serialized ordering.
export const __storeInternals = { mutex };
