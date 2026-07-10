// server/store/mysql-store.mjs
// MySQL backed store.
//
// Week 1 (refactor): SQL extracted verbatim from server/index.mjs.
// Week 2 wave 1 (this change): write path moved from "global DELETE + bulk
// INSERT" to a per-user UPSERT under one transaction. Goals:
//   - eliminate lost updates when two requests race on the same user (the
//     in-process Mutex covers single-process; row locks here harden us against
//     a second Node process or a future multi-instance deploy)
//   - avoid full-table churn on every write (perf + replication friendliness)
//   - keep audit_events as an append-only log instead of truncating on every
//     save (history was being silently lost beyond 5000 rows)
//
// Scope of this wave: users / user_inventory_items / user_pokemon /
// user_pokedex_entries + audit_events append-only. The remaining tables
// (schools, chat_messages, private_messages, friendships, battle_history,
// coop_dungeon_sessions) keep the legacy DELETE+INSERT shape and will be
// migrated in the next wave.
//
// Tracking which audit rows are already persisted: we stamp the freshly
// loaded db with a non-enumerable `_auditPersistedCount` equal to the
// number of audit rows that came back from MySQL. Any audit pushed during
// the mutateDb critical section sits at indices >= that count, so the save
// path only INSERTs the new tail.
import mysql from 'mysql2/promise';
import crypto from 'node:crypto';
import {
  defaultProfile,
  defaultBattleStats,
  normalizeBattleStats,
  normalizedRuntimeInventoryItems,
  normalizedRuntimePokemon,
  normalizedRuntimePokedexEntries,
  optionalMysqlDate,
  normalizeUser,
} from './normalize.mjs';
import { ensureExtendedSchema } from './extended-schema.mjs';

// ============================================================================
// v1.4.0 PM 张策：extra hydrator/persister/schemaInit 注册钩子
// ============================================================================
// 目的：让 v1.4 多 Agent 并发添加新表持久化时不必都改 mysql-store.mjs（第 21 坑）。
// 每个新表写一个 server/store/persistence/<table>.mjs，在模块加载时调
// register{Hydrator,Persister,SchemaInit}() 把自己挂上来，loadDb/saveDb/ensure
// 时框架自动按注册顺序调用。
//
// 用法（示例）：
//   import { registerHydrator, registerPersister, registerSchemaInit } from '../mysql-store.mjs';
//   registerSchemaInit(async (conn) => { await conn.query(DDL_FOO); });
//   registerHydrator(async (conn, db) => { db.foos = (await conn.query('SELECT ...'))[0]; });
//   registerPersister(async (conn, db) => { for (const f of db.foos || []) await conn.execute('INSERT ... ON DUPLICATE KEY UPDATE ...', [...]); });
//
// 注意：persister 在同一个 saveMysqlDb 事务内（beginTransaction → commit）；
//      throw 会 rollback。hydrator 在 ensureExtendedSchemaOnce 之后跑。
const EXTRA_SCHEMA_INITS = [];
const EXTRA_HYDRATORS = [];
const EXTRA_PERSISTERS = [];
export function registerSchemaInit(fn) { if (typeof fn === 'function') EXTRA_SCHEMA_INITS.push(fn); }
export function registerHydrator(fn) { if (typeof fn === 'function') EXTRA_HYDRATORS.push(fn); }
export function registerPersister(fn) { if (typeof fn === 'function') EXTRA_PERSISTERS.push(fn); }

// 陆衡 v1.3.49（admin 审查）：进程级 flag —— ensureExtendedSchema 只跑一次。
// 背景：extended-schema 里的 user_memberships / equipment_items_templates /
// user_equipment_inventory / pet_equipment_slots / classes 5 张表 + users.last_active_at
// 全靠 ensureExtendedSchema，但 v1.3.46 之前没人调它（dead DDL）。这里在
// loadMysqlDb 第一次跑时调一次，幂等 IF NOT EXISTS，没有副作用。
let _extendedSchemaEnsured = false;
async function ensureExtendedSchemaOnce(conn) {
  if (_extendedSchemaEnsured) return;
  try {
    await ensureExtendedSchema(conn);
    // v1.4.0 PM：跑所有注册的 schema init（新表 DDL）
    for (const init of EXTRA_SCHEMA_INITS) {
      try { await init(conn); }
      catch (e) { console.warn('[mysql-store v1.4 schemaInit] failed (non-fatal):', e.message); }
    }
    _extendedSchemaEnsured = true;
  } catch (err) {
    // 不阻塞 load —— DDL 失败（权限不足 / 老 MySQL 不支持 DATETIME(3)）退化为
    // 跟 v1.3.46 之前一样：扩展表不存在，admin/membership 路由各自的 fallback。
    console.warn('[mysql-store] ensureExtendedSchema failed (non-fatal):', err.message);
    _extendedSchemaEnsured = true; // 不要每次 load 都重试报同一个错
  }
}

// Cap audit rows loaded into memory. We still INSERT every audit event to MySQL
// (audit is append-only), but the in-process db.audit array is bounded so
// route handlers that scan it (filter by type, .slice(-100), etc.) stay cheap.
const AUDIT_INMEM_LIMIT = 5000;

// User fields that do not have first-class users.* columns are persisted in
// users.meta. Keep load/save on this single list so new runtime fields cannot
// be added to one side and silently lost on the other.
export const USER_META_FIELDS = Object.freeze([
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
]);

function parseJsonObject(value) {
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch { value = {}; }
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function pickUserMetaFields(source = {}) {
  const out = {};
  for (const field of USER_META_FIELDS) out[field] = source[field];
  return out;
}

function getMysqlConfig() {
  return {
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || 'pet_paradise',
    password: process.env.MYSQL_PASSWORD || 'pet_paradise_dev',
    database: process.env.MYSQL_DATABASE || 'pet_paradise_dev',
  };
}

// Attach the "already-persisted" audit watermark as non-enumerable so it
// survives JSON.stringify cleanly (it won't leak into payloads or fixtures).
function tagAuditPersistedCount(db, count) {
  Object.defineProperty(db, '_auditPersistedCount', {
    value: count,
    writable: true,
    enumerable: false,
    configurable: true,
  });
}

export async function loadMysqlDb() {
  const conn = await mysql.createConnection(getMysqlConfig());
  try {
    // 陆衡 v1.3.49：第一次 load 时建扩展表（幂等，仅一次）
    await ensureExtendedSchemaOnce(conn);
    const [stateRows] = await conn.query('SELECT state_key AS stateKey, state_value AS stateValue FROM app_state');
    const [userRows] = await conn.query('SELECT * FROM users ORDER BY id');
    const [schoolRows] = await conn.query('SELECT * FROM schools ORDER BY id');
    const [chatRows] = await conn.query('SELECT * FROM chat_messages ORDER BY id');
    // Audit is append-only: load only the most recent slice for in-memory use.
    // Older rows stay in MySQL and remain queryable directly.
    const [auditRowsDesc] = await conn.query('SELECT * FROM audit_events ORDER BY id DESC LIMIT ?', [AUDIT_INMEM_LIMIT]);
    const auditRows = auditRowsDesc.slice().reverse();
    const [friendshipRows] = await conn.query('SELECT * FROM friendships ORDER BY id');
    const [privateRows] = await conn.query('SELECT * FROM private_messages ORDER BY id');
    const [battleRows] = await conn.query('SELECT * FROM battle_history ORDER BY created_at, id');
    const [coopRows] = await conn.query('SELECT * FROM coop_dungeon_sessions ORDER BY created_at, id');
    const [inventoryRows] = await conn.query('SELECT * FROM user_inventory_items ORDER BY user_id, item_id');
    const [pokemonRows] = await conn.query('SELECT * FROM user_pokemon ORDER BY user_id, instance_id');
    const [pokedexRows] = await conn.query('SELECT * FROM user_pokedex_entries ORDER BY user_id, pokemon_id');
    const inventoryByUser = new Map();
    for (const r of inventoryRows) {
      const item = { ...(r.payload || {}), id: Number(r.item_id), name: r.item_key, displayName: r.display_name, category: r.category, qty: Number(r.qty), cost: r.cost === null ? undefined : Number(r.cost), sprite: r.sprite || '', effect: r.effect || undefined };
      const userItems = inventoryByUser.get(Number(r.user_id)) || [];
      userItems.push(item);
      inventoryByUser.set(Number(r.user_id), userItems);
    }
    const pokemonByUser = new Map();
    for (const r of pokemonRows) {
      const pet = { ...(r.payload || {}), instanceId: r.instance_id, pokemonId: Number(r.pokemon_id), nickname: r.nickname, level: Number(r.level || 1), exp: Number(r.exp || 0), friendship: Number(r.friendship || 0), active: !!r.active, source: r.source || 'mysql-normalized', obtainedAt: r.obtained_at?.toISOString?.() || r.obtained_at || new Date().toISOString(), evolutionHistory: r.evolution_history || [] };
      const userPokemon = pokemonByUser.get(Number(r.user_id)) || [];
      userPokemon.push(pet);
      pokemonByUser.set(Number(r.user_id), userPokemon);
    }
    const pokedexByUser = new Map();
    for (const r of pokedexRows) {
      const entry = { ...(r.payload || {}), pokemonId: Number(r.pokemon_id), seenCount: Number(r.payload?.seenCount || (r.seen ? 1 : 0)), caughtCount: Number(r.payload?.caughtCount || (r.caught ? 1 : 0)), firstSeenAt: r.first_seen_at?.toISOString?.() || r.first_seen_at || r.payload?.firstSeenAt || null, firstCaughtAt: r.first_caught_at?.toISOString?.() || r.first_caught_at || r.payload?.firstCaughtAt || null };
      const userPokedex = pokedexByUser.get(Number(r.user_id)) || {};
      userPokedex[String(r.pokemon_id)] = entry;
      pokedexByUser.set(Number(r.user_id), userPokedex);
    }
    const state = Object.fromEntries(stateRows.map(r => [r.stateKey, typeof r.stateValue === 'string' ? JSON.parse(r.stateValue) : r.stateValue]));
    const users = userRows.map(r => {
      const normalizedBag = inventoryByUser.get(Number(r.user_id)) || inventoryByUser.get(Number(r.id)) || [];
      const normalizedPokemon = pokemonByUser.get(Number(r.id)) || [];
      const normalizedPokedex = pokedexByUser.get(Number(r.id)) || {};
      // mysql2 usually parses JSON columns; keep a string fallback for older
      // driver / MySQL combinations.
      const meta = parseJsonObject(r.meta);
      return normalizeUser({
        id: Number(r.id), username: r.username, phone: r.phone || null, passwordHash: r.password_hash, role: r.role, schoolId: r.school_id, schoolRole: r.school_role, disabled: !!r.disabled,
        profile: r.profile, learning: r.learning, daily: r.daily, pathProgress: r.path_progress,
        pokedex: Object.keys(normalizedPokedex).length ? normalizedPokedex : r.pokedex,
        battleStats: r.battle_stats,
        pokemon: normalizedPokemon.length ? normalizedPokemon : r.pokemon,
        bag: normalizedBag.length ? normalizedBag : r.bag,
        openedStarterBall: !!r.opened_starter_ball,
        createdAt: r.created_at?.toISOString?.() || r.created_at,
        ...pickUserMetaFields(meta),
      });
    });
    const schools = schoolRows.map(r => ({ id: Number(r.id), name: r.name, code: r.code, inviteCode: r.invite_code, city: r.city || '', description: r.description || '', active: !!r.active, createdBy: r.created_by, createdAt: r.created_at?.toISOString?.() || r.created_at, principalUserId: r.principal_user_id != null ? Number(r.principal_user_id) : null, bureauId: r.bureau_id != null ? Number(r.bureau_id) : null }));
    const chatMessages = chatRows.filter(r => r.channel !== 'world').map(r => ({ id: Number(r.id), channel: r.channel, schoolId: r.school_id, userId: r.user_id, content: r.content, likes: r.likes || [], hidden: !!r.hidden, createdAt: r.created_at?.toISOString?.() || r.created_at }));
    const audit = auditRows.map(r => ({ at: r.created_at?.toISOString?.() || r.created_at, type: r.event_type, userId: r.actor_user_id, targetUserId: r.target_user_id, schoolId: r.school_id, ...(r.payload || {}) }));
    const friendships = friendshipRows.map(r => ({ id: Number(r.id), requesterId: Number(r.requester_id), addresseeId: Number(r.addressee_id), status: r.status, createdAt: r.created_at?.toISOString?.() || r.created_at, updatedAt: r.updated_at?.toISOString?.() || r.updated_at }));
    const privateMessages = privateRows.map(r => ({ id: Number(r.id), fromUserId: Number(r.from_user_id), toUserId: Number(r.to_user_id), content: r.content, createdAt: r.created_at?.toISOString?.() || r.created_at }));
    const battleHistory = battleRows.map(r => ({ ...(r.payload || {}), id: r.id, scope: r.scope, challengerUserId: Number(r.challenger_user_id), opponentUserId: Number(r.opponent_user_id), winner: r.winner, createdAt: r.created_at?.toISOString?.() || r.created_at }));
    const coopDungeonSessions = coopRows.map(r => ({ ...(r.payload || {}), id: r.id, hostUserId: Number(r.host_user_id), partnerUserId: Number(r.partner_user_id), dungeonId: r.dungeon_id, status: r.status, expiresAt: r.expires_at?.toISOString?.() || r.expires_at, createdAt: r.created_at?.toISOString?.() || r.created_at, updatedAt: r.updated_at?.toISOString?.() || r.updated_at }));
    const db = { users, schools, chatMessages, audit, friendships, privateMessages, battleHistory, coopDungeonSessions, nextUserId: Number(state.nextUserId || Math.max(0, ...users.map(u => u.id || 0)) + 1), nextSchoolId: Number(state.nextSchoolId || Math.max(0, ...schools.map(s => s.id || 0)) + 1), nextChatId: Number(state.nextChatId || Math.max(0, ...chatMessages.map(m => m.id || 0)) + 1), nextFriendshipId: Number(state.nextFriendshipId || Math.max(0, ...friendships.map(f => f.id || 0)) + 1), nextPrivateMessageId: Number(state.nextPrivateMessageId || Math.max(0, ...privateMessages.map(m => m.id || 0)) + 1), nextCoopDungeonSessionId: Number(state.nextCoopDungeonSessionId || Math.max(0, ...coopDungeonSessions.map(s => Number(String(s.id || '').replace(/^coop-/, '')) || 0)) + 1) };
    // Mark every audit row we just loaded as already persisted. Anything that
    // gets pushed onto db.audit during mutateDb is, by definition, new and
    // sits at indices >= this count -- that's what saveMysqlDb will INSERT.
    tagAuditPersistedCount(db, audit.length);
    // v1.4.0 PM：跑所有注册的 hydrator（新表 → db.xxx）。
    // 每个 hydrator 自行决定挂到 db 的哪个字段（如 db.users[i].membership / db.promptTemplates / db.classes 等）。
    for (const hydrate of EXTRA_HYDRATORS) {
      try { await hydrate(conn, db); }
      catch (e) { console.warn('[mysql-store v1.4 hydrator] failed (non-fatal):', e.message); }
    }
    return db;
  } finally { await conn.end(); }
}

// Lock the rows we're about to mutate. With READ COMMITTED + per-row SELECT
// FOR UPDATE we get:
//   - different users writing concurrently: no contention (they lock different
//     PK rows)
//   - same user writing concurrently from two processes: second writer blocks
//     until the first commits -> no lost update
// The in-process Mutex in store/index.mjs is the first line of defence; this
// is the cross-process safety net.
async function lockUserRowsForUpdate(conn, userIds) {
  if (!userIds.length) return;
  const placeholders = userIds.map(() => '?').join(',');
  await conn.query(`SELECT id FROM users WHERE id IN (${placeholders}) FOR UPDATE`, userIds);
}

async function upsertUser(conn, u) {
  // ON DUPLICATE KEY UPDATE mirrors every mutable column. The id column is
  // the PK so it is intentionally absent from the UPDATE clause -- we never
  // re-key an existing user. created_at is also fixed on insert (it is part
  // of the user's identity for audit) so it is not in the UPDATE list.
  const meta = pickUserMetaFields(u);
  // 张策 PM 第 32 轮 hotfix（NG 启动报 Unknown column 'meta'）：
  // 加 fallback —— NG 没跑 mysql:setup 加 meta 列时，自动降级到无 meta INSERT。
  // 模块级 flag 缓存"meta 列不存在"，避免每次都试 + 报 1054 错误污染 log。
  const baseValues = [u.id, u.username, u.phone || null, u.passwordHash, u.role || 'user', u.schoolId || null, u.schoolRole || null, !!u.disabled, JSON.stringify(u.profile || defaultProfile()), JSON.stringify(u.learning || {}), JSON.stringify(u.daily || {}), JSON.stringify(u.pathProgress || {}), JSON.stringify(normalizedRuntimePokedexEntries(u).legacyPokedex), JSON.stringify(normalizeBattleStats(u.battleStats || defaultBattleStats())), JSON.stringify(normalizedRuntimePokemon(u)), JSON.stringify(normalizedRuntimeInventoryItems(u)), !!u.openedStarterBall, u.createdAt ? new Date(u.createdAt) : new Date()];

  if (!_metaColumnMissing) {
    try {
      await conn.execute(
        `INSERT INTO users (id, username, phone, password_hash, role, school_id, school_role, disabled, profile, learning, daily, path_progress, pokedex, battle_stats, pokemon, bag, opened_starter_ball, created_at, meta)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS JSON), CAST(? AS JSON), CAST(? AS JSON), CAST(? AS JSON), CAST(? AS JSON), CAST(? AS JSON), CAST(? AS JSON), CAST(? AS JSON), ?, ?, CAST(? AS JSON))
         ON DUPLICATE KEY UPDATE
           username=VALUES(username), phone=VALUES(phone), password_hash=VALUES(password_hash),
           role=VALUES(role), school_id=VALUES(school_id), school_role=VALUES(school_role),
           disabled=VALUES(disabled), profile=VALUES(profile), learning=VALUES(learning),
           daily=VALUES(daily), path_progress=VALUES(path_progress), pokedex=VALUES(pokedex),
           battle_stats=VALUES(battle_stats), pokemon=VALUES(pokemon), bag=VALUES(bag),
           opened_starter_ball=VALUES(opened_starter_ball), meta=VALUES(meta)`,
        [...baseValues, JSON.stringify(meta)]
      );
      return;
    } catch (err) {
      if (err && err.code === 'ER_BAD_FIELD_ERROR' && /\bmeta\b/i.test(err.sqlMessage || '')) {
        // meta 列不存在 → 缓存 flag + 提示 NG 跑 mysql:setup（一次性 warn 不污染 log）
        _metaColumnMissing = true;
        console.warn('[mysql-store] users.meta column missing - falling back to no-meta INSERT. Run `npm run mysql:setup` to enable meta persistence for USER_META_FIELDS.');
      } else {
        throw err;
      }
    }
  }
  // Fallback：无 meta INSERT（meta 列没建时走这里）
  await conn.execute(
    `INSERT INTO users (id, username, phone, password_hash, role, school_id, school_role, disabled, profile, learning, daily, path_progress, pokedex, battle_stats, pokemon, bag, opened_starter_ball, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS JSON), CAST(? AS JSON), CAST(? AS JSON), CAST(? AS JSON), CAST(? AS JSON), CAST(? AS JSON), CAST(? AS JSON), CAST(? AS JSON), ?, ?)
     ON DUPLICATE KEY UPDATE
       username=VALUES(username), phone=VALUES(phone), password_hash=VALUES(password_hash),
       role=VALUES(role), school_id=VALUES(school_id), school_role=VALUES(school_role),
       disabled=VALUES(disabled), profile=VALUES(profile), learning=VALUES(learning),
       daily=VALUES(daily), path_progress=VALUES(path_progress), pokedex=VALUES(pokedex),
       battle_stats=VALUES(battle_stats), pokemon=VALUES(pokemon), bag=VALUES(bag),
       opened_starter_ball=VALUES(opened_starter_ball)`,
    baseValues
  );
}
// 张策 PM 第 32 轮：模块级 flag 缓存 meta 列缺失状态
let _metaColumnMissing = false;
// v1.7.x 韩明：模块级 flag 缓存 schools.principal_user_id / bureau_id 列缺失状态（第 11 坑）
let _schoolRoleColumnsMissing = false;

async function reconcileUserInventory(conn, u) {
  const items = normalizedRuntimeInventoryItems(u);
  const keepIds = items.map(item => Number(item.id)).filter(Number.isInteger);
  if (keepIds.length) {
    const placeholders = keepIds.map(() => '?').join(',');
    await conn.query(
      `DELETE FROM user_inventory_items WHERE user_id=? AND item_id NOT IN (${placeholders})`,
      [u.id, ...keepIds]
    );
  } else {
    // No items -> drop everything for this user.
    await conn.query('DELETE FROM user_inventory_items WHERE user_id=?', [u.id]);
  }
  for (const item of items) {
    await conn.execute(
      `INSERT INTO user_inventory_items (user_id, item_id, item_key, display_name, category, qty, cost, sprite, effect, payload)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS JSON))
       ON DUPLICATE KEY UPDATE
         item_key=VALUES(item_key),
         display_name=VALUES(display_name),
         category=VALUES(category),
         qty=VALUES(qty),
         cost=VALUES(cost),
         sprite=VALUES(sprite),
         effect=VALUES(effect),
         payload=VALUES(payload)`,
      [u.id, item.id, item.name || String(item.id), item.displayName || item.name || '', item.category || '', item.qty, Number.isFinite(Number(item.cost)) ? Number(item.cost) : null, item.sprite || '', item.effect || null, JSON.stringify(item)]
    );
  }
}

async function reconcileUserPokemon(conn, u) {
  const pets = normalizedRuntimePokemon(u);
  const keepIds = pets.map(p => p.instanceId).filter(Boolean);
  if (keepIds.length) {
    const placeholders = keepIds.map(() => '?').join(',');
    await conn.query(
      `DELETE FROM user_pokemon WHERE user_id=? AND instance_id NOT IN (${placeholders})`,
      [u.id, ...keepIds]
    );
  } else {
    await conn.query('DELETE FROM user_pokemon WHERE user_id=?', [u.id]);
  }
  for (const pet of pets) {
    await conn.execute(
      `INSERT INTO user_pokemon (instance_id, user_id, pokemon_id, nickname, level, exp, friendship, active, source, obtained_at, evolution_history, payload)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS JSON), CAST(? AS JSON))
       ON DUPLICATE KEY UPDATE
         user_id=VALUES(user_id),
         pokemon_id=VALUES(pokemon_id),
         nickname=VALUES(nickname),
         level=VALUES(level),
         exp=VALUES(exp),
         friendship=VALUES(friendship),
         active=VALUES(active),
         source=VALUES(source),
         obtained_at=VALUES(obtained_at),
         evolution_history=VALUES(evolution_history),
         payload=VALUES(payload)`,
      [pet.instanceId, u.id, Number(pet.pokemonId), pet.nickname || '', Number(pet.level || 1), Number(pet.exp || 0), Number(pet.friendship || 0), !!pet.active, pet.source || '', optionalMysqlDate(pet.obtainedAt), JSON.stringify(pet.evolutionHistory || []), JSON.stringify(pet)]
    );
  }
}

async function reconcileUserPokedex(conn, u) {
  const entries = normalizedRuntimePokedexEntries(u).entries;
  const keepIds = entries.map(({ pokemonId }) => pokemonId).filter(Number.isInteger);
  if (keepIds.length) {
    const placeholders = keepIds.map(() => '?').join(',');
    await conn.query(
      `DELETE FROM user_pokedex_entries WHERE user_id=? AND pokemon_id NOT IN (${placeholders})`,
      [u.id, ...keepIds]
    );
  } else {
    await conn.query('DELETE FROM user_pokedex_entries WHERE user_id=?', [u.id]);
  }
  for (const { pokemonId, entry } of entries) {
    await conn.execute(
      `INSERT INTO user_pokedex_entries (user_id, pokemon_id, seen, caught, first_seen_at, first_caught_at, payload)
       VALUES (?, ?, ?, ?, ?, ?, CAST(? AS JSON))
       ON DUPLICATE KEY UPDATE
         seen=VALUES(seen),
         caught=VALUES(caught),
         first_seen_at=VALUES(first_seen_at),
         first_caught_at=VALUES(first_caught_at),
         payload=VALUES(payload)`,
      [u.id, pokemonId, Number(entry.seenCount || 0) > 0 || entry.seen === true, Number(entry.caughtCount || 0) > 0 || entry.caught === true, optionalMysqlDate(entry.firstSeenAt || entry.seenAt), optionalMysqlDate(entry.firstCaughtAt || entry.caughtAt), JSON.stringify(entry)]
    );
  }
}

// ---------------------------------------------------------------------------
// Week 2 wave 2: per-row upsert for the remaining 6 tables.
//
// Strategy:
//   - Build a "keep set" (ids present in db.<collection>) and DELETE rows
//     whose PK is not in that set. This is the reconcile step -- it captures
//     "row removed in memory => row removed in MySQL" without touching rows
//     that still exist.
//   - For each surviving row, INSERT ... ON DUPLICATE KEY UPDATE so the SQL
//     is idempotent. Re-running the same save against unchanged data is a
//     no-op (and crucially does NOT double-write).
//   - Audit stays append-only (handled separately below).
//
// Why not just keep DELETE+INSERT? Two reasons:
//   1) Double-write on each mutate cycle churns auto-inc PKs and breaks
//      replication assumptions.
//   2) Concurrent writers seeing an empty table mid-transaction can serve a
//      stale read between the DELETE and the INSERT. Upsert closes that gap.
// ---------------------------------------------------------------------------

async function reconcileSchools(conn, db) {
  const schools = db.schools || [];
  const keepIds = schools.map(s => Number(s.id)).filter(Number.isInteger);
  if (keepIds.length) {
    const placeholders = keepIds.map(() => '?').join(',');
    await conn.query(`DELETE FROM schools WHERE id NOT IN (${placeholders})`, keepIds);
  } else {
    await conn.query('DELETE FROM schools');
  }
  for (const s of schools) {
    const principal = s.principalUserId != null && Number.isFinite(Number(s.principalUserId)) ? Number(s.principalUserId) : null;
    const bureau = s.bureauId != null && Number.isFinite(Number(s.bureauId)) ? Number(s.bureauId) : null;
    if (!_schoolRoleColumnsMissing) {
      // v1.7.x 韩明（NG 教育局/校长归属持久化）：principal_user_id / bureau_id 两列。
      try {
        await conn.execute(
          `INSERT INTO schools (id, name, code, invite_code, city, description, active, created_by, created_at, principal_user_id, bureau_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             name=VALUES(name),
             code=VALUES(code),
             invite_code=VALUES(invite_code),
             city=VALUES(city),
             description=VALUES(description),
             active=VALUES(active),
             created_by=VALUES(created_by),
             principal_user_id=VALUES(principal_user_id),
             bureau_id=VALUES(bureau_id)`,
          [s.id, s.name, s.code || '', s.inviteCode || s.code || `S-${s.id}`, s.city || '', s.description || '', s.active !== false, s.createdBy || null, s.createdAt ? new Date(s.createdAt) : new Date(), principal, bureau]
        );
        continue;
      } catch (err) {
        // 第 11 坑（缺列 fallback）：老库未跑 ensureExtendedSchema 加列 → 降级到无新列 INSERT。
        // 模块级 flag 缓存，避免每行都试 + 报 ER_BAD_FIELD_ERROR 污染 log。
        if (err && err.code === 'ER_BAD_FIELD_ERROR' && /principal_user_id|bureau_id/i.test(err.sqlMessage || '')) {
          _schoolRoleColumnsMissing = true;
          console.warn('[mysql-store] schools.principal_user_id/bureau_id 列缺失，降级到无归属字段写入（请跑 npm run mysql:setup 加列）');
        } else {
          throw err;
        }
      }
    }
    // fallback：不含 principal/bureau 两列
    await conn.execute(
      `INSERT INTO schools (id, name, code, invite_code, city, description, active, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         name=VALUES(name),
         code=VALUES(code),
         invite_code=VALUES(invite_code),
         city=VALUES(city),
         description=VALUES(description),
         active=VALUES(active),
         created_by=VALUES(created_by)`,
      [s.id, s.name, s.code || '', s.inviteCode || s.code || `S-${s.id}`, s.city || '', s.description || '', s.active !== false, s.createdBy || null, s.createdAt ? new Date(s.createdAt) : new Date()]
    );
  }
}

async function reconcileChatMessages(conn, db) {
  // World channel is volatile (in-memory only). Persist school/etc channels.
  const messages = (db.chatMessages || []).filter(m => m.channel !== 'world');
  const keepIds = messages.map(m => Number(m.id)).filter(Number.isInteger);
  if (keepIds.length) {
    const placeholders = keepIds.map(() => '?').join(',');
    await conn.query(`DELETE FROM chat_messages WHERE id NOT IN (${placeholders})`, keepIds);
  } else {
    await conn.query('DELETE FROM chat_messages');
  }
  for (const m of messages) {
    await conn.execute(
      `INSERT INTO chat_messages (id, channel, school_id, user_id, content, likes, hidden, created_at)
       VALUES (?, ?, ?, ?, ?, CAST(? AS JSON), ?, ?)
       ON DUPLICATE KEY UPDATE
         channel=VALUES(channel),
         school_id=VALUES(school_id),
         user_id=VALUES(user_id),
         content=VALUES(content),
         likes=VALUES(likes),
         hidden=VALUES(hidden)`,
      [m.id, m.channel || 'school', m.schoolId || null, m.userId, m.content || '', JSON.stringify(m.likes || []), !!m.hidden, m.createdAt ? new Date(m.createdAt) : new Date()]
    );
  }
}

async function reconcilePrivateMessages(conn, db) {
  const messages = db.privateMessages || [];
  const keepIds = messages.map(m => Number(m.id)).filter(Number.isInteger);
  if (keepIds.length) {
    const placeholders = keepIds.map(() => '?').join(',');
    await conn.query(`DELETE FROM private_messages WHERE id NOT IN (${placeholders})`, keepIds);
  } else {
    await conn.query('DELETE FROM private_messages');
  }
  for (const m of messages) {
    await conn.execute(
      `INSERT INTO private_messages (id, from_user_id, to_user_id, content, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         from_user_id=VALUES(from_user_id),
         to_user_id=VALUES(to_user_id),
         content=VALUES(content)`,
      [m.id, m.fromUserId, m.toUserId, m.content || '', m.createdAt ? new Date(m.createdAt) : new Date()]
    );
  }
}

async function reconcileFriendships(conn, db) {
  // Friendships table backs both confirmed friends and pending friendRequests
  // -- the `status` column ('pending' / 'accepted' / 'declined') distinguishes
  // them in JSON form.
  const friendships = db.friendships || [];
  const keepIds = friendships.map(f => Number(f.id)).filter(Number.isInteger);
  if (keepIds.length) {
    const placeholders = keepIds.map(() => '?').join(',');
    await conn.query(`DELETE FROM friendships WHERE id NOT IN (${placeholders})`, keepIds);
  } else {
    await conn.query('DELETE FROM friendships');
  }
  for (const f of friendships) {
    await conn.execute(
      `INSERT INTO friendships (id, requester_id, addressee_id, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         requester_id=VALUES(requester_id),
         addressee_id=VALUES(addressee_id),
         status=VALUES(status),
         updated_at=VALUES(updated_at)`,
      [f.id, f.requesterId, f.addresseeId, f.status || 'pending', f.createdAt ? new Date(f.createdAt) : new Date(), f.updatedAt ? new Date(f.updatedAt) : new Date()]
    );
  }
}

async function reconcileBattleHistory(conn, db) {
  // Tail-cap at 5000: only the most recent N battles ever stay in memory or
  // MySQL. Older rows are evicted by the keep-set DELETE below.
  const battles = (db.battleHistory || []).slice(-5000);
  const keepIds = battles.map(b => b.id).filter(v => v != null && v !== '');
  if (keepIds.length) {
    const placeholders = keepIds.map(() => '?').join(',');
    await conn.query(`DELETE FROM battle_history WHERE id NOT IN (${placeholders})`, keepIds);
  } else {
    await conn.query('DELETE FROM battle_history');
  }
  for (const b of battles) {
    const id = b.id || crypto.randomUUID();
    await conn.execute(
      `INSERT INTO battle_history (id, scope, challenger_user_id, opponent_user_id, winner, payload, created_at)
       VALUES (?, ?, ?, ?, ?, CAST(? AS JSON), ?)
       ON DUPLICATE KEY UPDATE
         scope=VALUES(scope),
         challenger_user_id=VALUES(challenger_user_id),
         opponent_user_id=VALUES(opponent_user_id),
         winner=VALUES(winner),
         payload=VALUES(payload)`,
      [id, b.scope || 'friend', b.challengerUserId || b.participants?.challenger?.userId || null, b.opponentUserId || b.participants?.opponent?.userId || null, b.winner || b.battle?.winner || 'unknown', JSON.stringify(b), (b.createdAt || b.at) ? new Date(b.createdAt || b.at) : new Date()]
    );
  }
}

async function reconcileCoopDungeonSessions(conn, db) {
  const sessions = (db.coopDungeonSessions || []).slice(-5000);
  const keepIds = sessions.map(s => s.id).filter(v => v != null && v !== '');
  if (keepIds.length) {
    const placeholders = keepIds.map(() => '?').join(',');
    await conn.query(`DELETE FROM coop_dungeon_sessions WHERE id NOT IN (${placeholders})`, keepIds);
  } else {
    await conn.query('DELETE FROM coop_dungeon_sessions');
  }
  for (const s of sessions) {
    await conn.execute(
      `INSERT INTO coop_dungeon_sessions (id, host_user_id, partner_user_id, dungeon_id, status, payload, expires_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, CAST(? AS JSON), ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         host_user_id=VALUES(host_user_id),
         partner_user_id=VALUES(partner_user_id),
         dungeon_id=VALUES(dungeon_id),
         status=VALUES(status),
         payload=VALUES(payload),
         expires_at=VALUES(expires_at),
         updated_at=VALUES(updated_at)`,
      [s.id, s.hostUserId, s.partnerUserId, s.dungeonId || 'math-forest', s.status || 'invited', JSON.stringify(s), s.expiresAt ? new Date(s.expiresAt) : null, s.createdAt ? new Date(s.createdAt) : new Date(), s.updatedAt ? new Date(s.updatedAt) : new Date()]
    );
  }
}

// Reap users that exist in MySQL but no longer appear in db.users.
// Necessary for the delete-user admin flow. FK cascades drop the per-user
// inventory/pokemon/pokedex rows automatically.
async function reapDeletedUsers(conn, db) {
  const keepIds = (db.users || []).map(u => Number(u.id)).filter(Number.isInteger);
  if (keepIds.length) {
    const placeholders = keepIds.map(() => '?').join(',');
    await conn.query(`DELETE FROM users WHERE id NOT IN (${placeholders})`, keepIds);
  } else {
    await conn.query('DELETE FROM users');
  }
}

export async function saveMysqlDb(db) {
  const conn = await mysql.createConnection(getMysqlConfig());
  try {
    // READ COMMITTED: we never need repeatable-read semantics for the writer
    // (we hold per-user row locks via FOR UPDATE) and READ COMMITTED reduces
    // the gap-locking surface area that would otherwise serialize unrelated
    // writers. No phantom-read risk here because each per-user reconcile
    // operates on a closed set we just computed in memory.
    await conn.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
    await conn.beginTransaction();

    const userIds = (db.users || []).map(u => Number(u.id)).filter(Number.isInteger);
    // Lock the rows we're about to touch so a second writer for the same user
    // is forced to wait at this SELECT until our COMMIT releases the locks.
    await lockUserRowsForUpdate(conn, userIds);

    // Per-user upsert + child-table reconcile. Order matters only for new
    // users: the user row must exist before its child rows due to FKs.
    for (const u of db.users || []) {
      await upsertUser(conn, u);
      await reconcileUserInventory(conn, u);
      await reconcileUserPokemon(conn, u);
      await reconcileUserPokedex(conn, u);
    }
    // Tombstone any users that disappeared from db.users since load. FK
    // cascades remove their child rows. This runs AFTER the upserts so the
    // surviving users are still present when we compute the keep-set.
    await reapDeletedUsers(conn, db);

    // ----- Week 2 wave 2: per-row upsert reconcile for the remaining tables -----
    // schools / chat_messages / private_messages / friendships /
    // battle_history / coop_dungeon_sessions are now idempotent upserts so
    // re-saving an unchanged db is a no-op (no PK churn, no replication
    // thrash). See reconcile* helpers above for details.
    await reconcileSchools(conn, db);
    await reconcileChatMessages(conn, db);
    await reconcilePrivateMessages(conn, db);
    await reconcileFriendships(conn, db);

    // ----- audit_events: append-only -----
    // We INSERT only the audit entries pushed during this mutate cycle. The
    // `_auditPersistedCount` watermark is set by loadMysqlDb to the size of
    // the audit array at load time -- anything past that index is brand new.
    // Falls back to "everything is new" (full append) if the watermark is
    // missing, e.g. when a caller constructs db by hand (tests, scripts).
    const auditPersistedCount = Number.isInteger(db._auditPersistedCount)
      ? db._auditPersistedCount
      : 0;
    const auditTail = (db.audit || []).slice(auditPersistedCount);
    for (const a of auditTail) await conn.execute(
      `INSERT INTO audit_events (event_type, actor_user_id, target_user_id, school_id, entity_type, entity_id, payload, created_at) VALUES (?, ?, ?, ?, ?, ?, CAST(? AS JSON), ?)`,
      [a.type || 'event', a.userId || null, a.targetUserId || null, a.schoolId || null, a.entityType || null, a.entityId || null, JSON.stringify(a), a.at ? new Date(a.at) : new Date()]
    );

    await reconcileBattleHistory(conn, db);
    await reconcileCoopDungeonSessions(conn, db);
    for (const [k, v] of Object.entries({ nextUserId: db.nextUserId || 1, nextSchoolId: db.nextSchoolId || 1, nextChatId: db.nextChatId || 1, nextFriendshipId: db.nextFriendshipId || 1, nextPrivateMessageId: db.nextPrivateMessageId || 1, nextCoopDungeonSessionId: db.nextCoopDungeonSessionId || 1 })) await conn.execute(`INSERT INTO app_state (state_key, state_value) VALUES (?, CAST(? AS JSON)) ON DUPLICATE KEY UPDATE state_value=VALUES(state_value)`, [k, JSON.stringify(v)]);
    // v1.4.0 PM：跑所有注册的 persister（新表写回）— 在同一事务内，throw 触发 rollback
    for (const persist of EXTRA_PERSISTERS) {
      await persist(conn, db);
    }
    await conn.commit();

    // Now that the transaction is durable, advance the audit watermark and
    // trim the in-memory audit array. We mutate db in place because the
    // caller (mutateDb) discards it after save -- but a future caller that
    // reuses the object will see a consistent state.
    if (Array.isArray(db.audit)) {
      if (db.audit.length > AUDIT_INMEM_LIMIT) {
        db.audit.splice(0, db.audit.length - AUDIT_INMEM_LIMIT);
      }
      tagAuditPersistedCount(db, db.audit.length);
    }
  } catch (err) { await conn.rollback(); throw err; }
  finally { await conn.end(); }
}
