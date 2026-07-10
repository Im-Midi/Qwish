// Static / source-level guarantees for the Week 2 wave-1 MySQL upsert rewrite.
//
// We do NOT spin up a real MySQL connection here (CI lanes that run this
// suite don't have one). Instead we grep server/store/mysql-store.mjs for the
// SQL shapes 陆衡 + 韩明 promised in the design: per-user UPSERT, row-level
// locks, append-only audit, and a single BEGIN/COMMIT transaction.
//
// When the next wave migrates schools / chat_messages / etc., these assertions
// need to expand (or the test file split) -- intentional: any regression to
// the old global-DELETE shape should make this suite fail loudly.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const storePath = path.join(root, 'server/store/mysql-store.mjs');

async function readStore() {
  return readFile(storePath, 'utf8');
}

test('saveMysqlDb wraps writes in a single transaction with READ COMMITTED', async () => {
  const src = await readStore();
  assert.match(src, /SET TRANSACTION ISOLATION LEVEL READ COMMITTED/);
  assert.match(src, /await conn\.beginTransaction\(\)/);
  assert.match(src, /await conn\.commit\(\)/);
  assert.match(src, /await conn\.rollback\(\)/);
});

test('saveMysqlDb takes row-level locks on affected users before mutating', async () => {
  const src = await readStore();
  assert.match(src, /SELECT id FROM users WHERE id IN \([^)]*\) FOR UPDATE/);
  assert.match(src, /lockUserRowsForUpdate/);
  // The lock call must happen inside the transaction (after beginTransaction).
  // We search for the actual call site (await lockUserRowsForUpdate) instead
  // of the bare "FOR UPDATE" string, which also appears in the design comment
  // above the helper.
  const beginIdx = src.indexOf('await conn.beginTransaction()');
  const lockCallIdx = src.indexOf('await lockUserRowsForUpdate(conn');
  const commitIdx = src.indexOf('await conn.commit()');
  assert.ok(beginIdx > 0 && lockCallIdx > beginIdx && lockCallIdx < commitIdx,
    'lockUserRowsForUpdate must be invoked between beginTransaction and commit');
});

test('users / inventory / pokemon / pokedex use ON DUPLICATE KEY UPDATE', async () => {
  const src = await readStore();
  // Each migrated table has exactly one UPSERT site.
  assert.match(src, /INSERT INTO users[\s\S]*?ON DUPLICATE KEY UPDATE/);
  assert.match(src, /INSERT INTO user_inventory_items[\s\S]*?ON DUPLICATE KEY UPDATE/);
  assert.match(src, /INSERT INTO user_pokemon[\s\S]*?ON DUPLICATE KEY UPDATE/);
  assert.match(src, /INSERT INTO user_pokedex_entries[\s\S]*?ON DUPLICATE KEY UPDATE/);
});

test('per-user child tables reconcile via NOT IN delete + upsert (no global truncate)', async () => {
  const src = await readStore();
  assert.match(src, /DELETE FROM user_inventory_items WHERE user_id=\? AND item_id NOT IN/);
  assert.match(src, /DELETE FROM user_pokemon WHERE user_id=\? AND instance_id NOT IN/);
  assert.match(src, /DELETE FROM user_pokedex_entries WHERE user_id=\? AND pokemon_id NOT IN/);
  // The old global-truncate writes against these three tables must be gone.
  // (A bare "DELETE FROM user_inventory_items" without WHERE is the legacy
  // shape. The empty-keep-set fallback uses "WHERE user_id=?" -- still scoped.)
  assert.doesNotMatch(src, /DELETE FROM user_inventory_items\s*['"`)]/);
  assert.doesNotMatch(src, /DELETE FROM user_pokemon\s*['"`)]/);
  assert.doesNotMatch(src, /DELETE FROM user_pokedex_entries\s*['"`)]/);
});

test('users table is reconciled (not globally truncated) so existing rows survive', async () => {
  const src = await readStore();
  // The legacy "DELETE FROM users" with no WHERE used to run unconditionally
  // at the top of saveMysqlDb -- it would discard surviving users on every
  // save. It now only appears as the empty-keep-set fallback inside
  // reapDeletedUsers (db.users == []), which is correct. We assert exactly
  // one occurrence (the fallback) and that it lives inside reapDeletedUsers.
  const occurrences = src.match(/conn\.query\(['"`]DELETE FROM users['"`]\)/g) || [];
  assert.equal(occurrences.length, 1,
    'DELETE FROM users (no WHERE) should appear exactly once, as the empty-keep-set fallback');
  const reapStart = src.indexOf('function reapDeletedUsers');
  const reapEnd = src.indexOf('\n}', reapStart);
  const reapBody = src.slice(reapStart, reapEnd);
  assert.match(reapBody, /DELETE FROM users/,
    'the lone unscoped DELETE FROM users must live inside reapDeletedUsers');
  // The reaper keeps surviving users and only drops those missing from db.users.
  assert.match(src, /DELETE FROM users WHERE id NOT IN/);
  assert.match(src, /reapDeletedUsers/);
});

test('audit_events is append-only: no truncate, no .slice(-5000) on save', async () => {
  const src = await readStore();
  assert.doesNotMatch(src, /DELETE FROM audit_events/);
  // Truncating the in-memory db.audit on save was the historical data loss.
  // The new code uses a `_auditPersistedCount` watermark instead.
  assert.doesNotMatch(src, /\(db\.audit \|\| \[\]\)\.slice\(-5000\)/);
  assert.match(src, /_auditPersistedCount/);
  assert.match(src, /db\.audit \|\| \[\]\)\.slice\(auditPersistedCount\)/);
  assert.match(src, /INSERT INTO audit_events/);
});

test('loadMysqlDb caps in-memory audit and tags the persisted watermark', async () => {
  const src = await readStore();
  assert.match(src, /SELECT \* FROM audit_events ORDER BY id DESC LIMIT \?/);
  assert.match(src, /AUDIT_INMEM_LIMIT/);
  assert.match(src, /tagAuditPersistedCount\(db, audit\.length\)/);
});

test('users UPSERT touches every mutable column but preserves id and created_at', async () => {
  const src = await readStore();
  // Spot-check the field list. If a new mutable user column lands in
  // mysql-schema.sql, this assertion is a deliberate trip-wire to remind
  // whoever added it to extend the UPDATE list too.
  const upsertBlock = src.match(/INSERT INTO users[\s\S]*?ON DUPLICATE KEY UPDATE([\s\S]*?)`,/);
  assert.ok(upsertBlock, 'users INSERT ... ON DUPLICATE KEY UPDATE block missing');
  const updateClause = upsertBlock[1];
  for (const col of [
    'username', 'password_hash', 'role', 'school_id', 'school_role',
    'disabled', 'profile', 'learning', 'daily', 'path_progress',
    'pokedex', 'battle_stats', 'pokemon', 'bag', 'opened_starter_ball',
  ]) {
    assert.match(updateClause, new RegExp(`${col}=VALUES\\(${col}\\)`),
      `users UPSERT is missing column "${col}" -- add it to the ON DUPLICATE KEY UPDATE list`);
  }
  // id and created_at are intentionally NOT in the UPDATE list.
  assert.doesNotMatch(updateClause, /\bid=VALUES\(id\)/);
  assert.doesNotMatch(updateClause, /created_at=VALUES\(created_at\)/);
});

test('users meta persistence is driven by one shared field contract', async () => {
  const src = await readStore();
  const { USER_META_FIELDS } = await import('../server/store/mysql-store.mjs');
  const fields = new Set(USER_META_FIELDS);

  assert.equal(fields.size, USER_META_FIELDS.length, 'USER_META_FIELDS must not contain duplicates');
  for (const field of [
    'evolvedChallenge',
    'battleRetry',
    'wildProgress',
    'equipmentInventory',
    'signin',
    'lastActiveAt',
    'bound',
    'coins',
    'dailyPlayTimeLimitMin',
    'todayPlayTimeMin',
    'todayPlayDate',
    'gradeLevel',
    'position',
    'avatarId',
    'guardianUserId',
    'dependentUserIds',
    'parentalConsent',
    'teacherUserId',
    'guardianUserIds',
    'teacherNotes',
    'mode',
    'creatures',
    'verifyStatus',
    'verifyMaterials',
    'verifyRequestedAt',
    'verifyApprovedAt',
    'verifyRejectedAt',
    'verifyReason',
    'classId',
    'lastLoginAt',
    'membership',
    'apiTokens',
    'knowledgeLadder',
    'provinceCode',
    'cityCode',
    'districtCode',
    'countyCode',
    'isAgent',
  ]) {
    assert.ok(fields.has(field), `USER_META_FIELDS missing ${field}`);
  }

  assert.match(src, /const meta = parseJsonObject\(r\.meta\)/);
  assert.match(src, /\.\.\.pickUserMetaFields\(meta\)/);
  assert.match(src, /const meta = pickUserMetaFields\(u\)/);
  assert.doesNotMatch(src, /MySQL 写路径未追平/);
  assert.doesNotMatch(src, /12 漏失字段|19 漏失字段/);
});
