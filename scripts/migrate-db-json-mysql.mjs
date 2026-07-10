// 张策 PM 第 18 轮：加 dotenv，npm script 不再需要 Unix 风格内联 env
import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import mysql from 'mysql2/promise';
import { fileURLToPath } from 'node:url';
import { migrateAllExtended } from '../server/store/extended-schema.mjs';

// 张策 PM 第 19 轮 hotfix（NG Windows 报 ENOENT D:\D:\...）：
// 原 `new URL('..', import.meta.url).pathname` 在 Windows 给出 `/D:/...`，
// path.resolve 再拼当前盘符 → `D:\D:\...` 双前缀。
// 修法：fileURLToPath 直接解析成合法 Windows 路径。
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = process.env.PET_PARADISE_DATA_DIR || path.join(ROOT, 'server/data');
const DB_FILE = process.env.PET_PARADISE_DB_FILE || path.join(DATA_DIR, 'db.json');
const config = { host: process.env.MYSQL_HOST || '127.0.0.1', port: Number(process.env.MYSQL_PORT || 3306), user: process.env.MYSQL_USER || 'pet_paradise', password: process.env.MYSQL_PASSWORD || 'pet_paradise_dev', database: process.env.MYSQL_DATABASE || 'pet_paradise_dev' };

function defaultProfile() { return { age: 9, grade: 3, goal: '培养学习习惯', dailyTargetMinutes: 20, weakSubjects: [] }; }
function defaultBattleStats() { return { friend: { total: 0, wins: 0, losses: 0, draws: 0, points: 0, lastBattleAt: null } }; }
function validDate(value) { const d = value ? new Date(value) : new Date(); return Number.isNaN(d.getTime()) ? new Date() : d; }
function friendshipPairKey(a, b) {
  const pair = [Number(a), Number(b)].sort((x, y) => x - y);
  return pair.every(Number.isFinite) && pair[0] !== pair[1] ? `${pair[0]}:${pair[1]}` : null;
}
function canonicalFriendships(friendships = []) {
  const byPair = new Map();
  for (const f of friendships) {
    const key = friendshipPairKey(f.requesterId, f.addresseeId);
    if (!key) continue;
    const current = byPair.get(key);
    if (!current || validDate(f.updatedAt) >= validDate(current.updatedAt)) byPair.set(key, f);
  }
  return Array.from(byPair.values());
}
function optionalDate(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}
function normalizedInventoryItems(user = {}) {
  const byItemId = new Map();
  for (const item of user.bag || []) {
    const itemId = Number(item.id);
    const qty = Number(item.qty || 0);
    if (!Number.isInteger(itemId) || qty <= 0) continue;
    const current = byItemId.get(itemId);
    byItemId.set(itemId, { ...current, ...item, id: itemId, qty: (current?.qty || 0) + qty });
  }
  return Array.from(byItemId.values());
}
function normalizedPokemon(user = {}) {
  return (user.pokemon || [])
    .map((pokemon, index) => ({ ...pokemon, instanceId: pokemon.instanceId || `${user.id}-${pokemon.pokemonId}-${index}` }))
    .filter(pokemon => pokemon.instanceId && Number.isInteger(Number(pokemon.pokemonId)));
}
function normalizedPokedexEntries(user = {}) {
  const pokedex = user.pokedex || {};
  const entries = Array.isArray(pokedex)
    ? pokedex.map(entry => [entry.pokemonId ?? entry.id, entry])
    : Object.entries(pokedex);
  return entries
    .map(([pokemonId, entry]) => ({ pokemonId: Number(pokemonId), entry: entry === true ? { seen: true, caught: true } : (entry || {}) }))
    .filter(({ pokemonId }) => Number.isInteger(pokemonId));
}

async function main() {
  const db = JSON.parse(await readFile(DB_FILE, 'utf8'));
  db.users ||= []; db.schools ||= []; db.chatMessages ||= []; db.audit ||= []; db.friendships ||= []; db.privateMessages ||= []; db.battleHistory ||= []; db.coopDungeonSessions ||= [];
  db.nextUserId ||= Math.max(0, ...db.users.map(u => Number(u.id) || 0)) + 1;
  db.nextSchoolId ||= Math.max(0, ...db.schools.map(s => Number(s.id) || 0)) + 1;
  db.nextChatId ||= Math.max(0, ...db.chatMessages.filter(m => m.channel !== 'world').map(m => Number(m.id) || 0)) + 1;
  db.friendships = canonicalFriendships(db.friendships);
  db.nextFriendshipId ||= Math.max(0, ...db.friendships.map(f => Number(f.id) || 0)) + 1;
  db.nextPrivateMessageId ||= Math.max(0, ...db.privateMessages.map(m => Number(m.id) || 0)) + 1;
  db.nextCoopDungeonSessionId ||= Math.max(0, ...db.coopDungeonSessions.map(s => Number(String(s.id || '').replace(/^coop-/, '')) || 0)) + 1;
  const conn = await mysql.createConnection(config);
  try {
    await conn.beginTransaction();
    await conn.query('DELETE FROM battle_history');
    await conn.query('DELETE FROM coop_dungeon_sessions');
    await conn.query('DELETE FROM user_pokedex_entries');
    await conn.query('DELETE FROM user_pokemon');
    await conn.query('DELETE FROM user_inventory_items');
    await conn.query('DELETE FROM users');
    for (const u of db.users) {
      // 张策 PM 第 30 轮（陆衡 v1.4 P0）：db.json 老用户也要把漏失字段写到 meta JSON 列。
      // 与 server/store/mysql-store.mjs upsertUser 同集合（第 20 坑：两处字段必须对齐，禁手抄差异）。
      // v1.7.x 后端 A：补齐 mysql-store 已有但此处缺的 10 个字段
      //   （verifyStatus/Materials/Requested/Approved/Rejected/Reason、classId、lastLoginAt、
      //    membership、knowledgeLadder、province/city/district/countyCode、isAgent），
      //   否则首迁会把这些字段全部清空，admin 审核状态 / 会员 / 代理身份 / 行政区划丢失。
      const meta = {
        evolvedChallenge: u.evolvedChallenge,
        battleRetry: u.battleRetry,
        equipmentInventory: u.equipmentInventory,
        signin: u.signin,
        lastActiveAt: u.lastActiveAt,
        bound: u.bound,
        coins: u.coins,
        dailyPlayTimeLimitMin: u.dailyPlayTimeLimitMin,
        todayPlayTimeMin: u.todayPlayTimeMin,
        todayPlayDate: u.todayPlayDate,
        gradeLevel: u.gradeLevel,
        position: u.position,
        avatarId: u.avatarId,
        guardianUserId: u.guardianUserId,
        dependentUserIds: u.dependentUserIds,
        parentalConsent: u.parentalConsent,
        teacherUserId: u.teacherUserId,
        guardianUserIds: u.guardianUserIds,
        teacherNotes: u.teacherNotes,
        mode: u.mode,
        creatures: u.creatures,
        // v1.3.48 注册审核 + 班级（与 mysql-store upsertUser 对齐）
        verifyStatus: u.verifyStatus,
        verifyMaterials: u.verifyMaterials,
        verifyRequestedAt: u.verifyRequestedAt,
        verifyApprovedAt: u.verifyApprovedAt,
        verifyRejectedAt: u.verifyRejectedAt,
        verifyReason: u.verifyReason,
        classId: u.classId,
        lastLoginAt: u.lastLoginAt,
        membership: u.membership,
        knowledgeLadder: u.knowledgeLadder,
        // v1.5.0 代理系统：4 级行政区划 + 代理身份冗余
        provinceCode: u.provinceCode,
        cityCode: u.cityCode,
        districtCode: u.districtCode,
        countyCode: u.countyCode,
        isAgent: u.isAgent,
      };
      // v1.7.x 后端 A：补 phone 列（mysql-store upsertUser 有，此处原缺 → 首迁丢手机号）。
      await conn.execute(
        `INSERT INTO users (id, username, phone, password_hash, role, school_id, school_role, disabled, profile, learning, daily, path_progress, pokedex, battle_stats, pokemon, bag, opened_starter_ball, created_at, meta)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS JSON), CAST(? AS JSON), CAST(? AS JSON), CAST(? AS JSON), CAST(? AS JSON), CAST(? AS JSON), CAST(? AS JSON), CAST(? AS JSON), ?, ?, CAST(? AS JSON))`,
        [u.id, u.username, u.phone || null, u.passwordHash, u.role || 'user', u.schoolId || null, u.schoolRole || null, !!u.disabled, JSON.stringify(u.profile || defaultProfile()), JSON.stringify(u.learning || {}), JSON.stringify(u.daily || {}), JSON.stringify(u.pathProgress || {}), JSON.stringify(u.pokedex || {}), JSON.stringify(u.battleStats || defaultBattleStats()), JSON.stringify(u.pokemon || []), JSON.stringify(normalizedInventoryItems(u)), !!u.openedStarterBall, validDate(u.createdAt), JSON.stringify(meta)]
      );
    }
    for (const u of db.users) {
      for (const item of normalizedInventoryItems(u)) await conn.execute(
        `INSERT INTO user_inventory_items (user_id, item_id, item_key, display_name, category, qty, cost, sprite, effect, payload)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS JSON))`,
        [u.id, item.id, item.name || String(item.id), item.displayName || item.name || '', item.category || '', item.qty, Number.isFinite(Number(item.cost)) ? Number(item.cost) : null, item.sprite || '', item.effect || null, JSON.stringify(item)]
      );
      for (const pokemon of normalizedPokemon(u)) await conn.execute(
        `INSERT INTO user_pokemon (instance_id, user_id, pokemon_id, nickname, level, exp, friendship, active, source, obtained_at, evolution_history, payload)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS JSON), CAST(? AS JSON))`,
        [pokemon.instanceId, u.id, Number(pokemon.pokemonId), pokemon.nickname || '', Number(pokemon.level || 1), Number(pokemon.exp || 0), Number(pokemon.friendship || 0), !!pokemon.active, pokemon.source || '', optionalDate(pokemon.obtainedAt), JSON.stringify(pokemon.evolutionHistory || []), JSON.stringify(pokemon)]
      );
      for (const { pokemonId, entry } of normalizedPokedexEntries(u)) await conn.execute(
        `INSERT INTO user_pokedex_entries (user_id, pokemon_id, seen, caught, first_seen_at, first_caught_at, payload)
         VALUES (?, ?, ?, ?, ?, ?, CAST(? AS JSON))`,
        [u.id, pokemonId, entry.seen !== false, !!entry.caught, optionalDate(entry.firstSeenAt || entry.seenAt), optionalDate(entry.firstCaughtAt || entry.caughtAt), JSON.stringify(entry)]
      );
    }
    await conn.query('DELETE FROM schools');
    for (const s of db.schools) await conn.execute(
      `INSERT INTO schools (id, name, code, invite_code, city, description, active, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [s.id, s.name, s.code || '', s.inviteCode || s.code || `S-${s.id}`, s.city || '', s.description || '', s.active !== false, s.createdBy || null, validDate(s.createdAt)]
    );
    await conn.query('DELETE FROM chat_messages');
    for (const m of db.chatMessages.filter(m => m.channel !== 'world')) await conn.execute(
      `INSERT INTO chat_messages (id, channel, school_id, user_id, content, likes, hidden, created_at) VALUES (?, ?, ?, ?, ?, CAST(? AS JSON), ?, ?)`,
      [m.id, m.channel || 'school', m.schoolId || null, m.userId, m.content || '', JSON.stringify(m.likes || []), !!m.hidden, validDate(m.createdAt)]
    );
    await conn.query('DELETE FROM private_messages');
    for (const m of db.privateMessages) await conn.execute(
      `INSERT INTO private_messages (id, from_user_id, to_user_id, content, created_at) VALUES (?, ?, ?, ?, ?)`,
      [m.id, m.fromUserId, m.toUserId, m.content || '', validDate(m.createdAt)]
    );
    await conn.query('DELETE FROM friendships');
    for (const f of db.friendships) await conn.execute(
      `INSERT INTO friendships (id, requester_id, addressee_id, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`,
      [f.id, f.requesterId, f.addresseeId, f.status || 'pending', validDate(f.createdAt), validDate(f.updatedAt)]
    );
    await conn.query('DELETE FROM audit_events');
    for (const a of db.audit.filter(a => !(a.type === 'chat-message' && a.channel === 'world')).slice(-5000)) await conn.execute(
      `INSERT INTO audit_events (event_type, actor_user_id, target_user_id, school_id, entity_type, entity_id, payload, created_at) VALUES (?, ?, ?, ?, ?, ?, CAST(? AS JSON), ?)`,
      [a.type || 'event', a.userId || null, a.targetUserId || null, a.schoolId || null, a.entityType || null, a.entityId || null, JSON.stringify(a), validDate(a.at)]
    );
    for (const b of db.battleHistory.slice(-5000)) await conn.execute(
      `INSERT INTO battle_history (id, scope, challenger_user_id, opponent_user_id, winner, payload, created_at) VALUES (?, ?, ?, ?, ?, CAST(? AS JSON), ?)`,
      [b.id || `${b.challengerUserId || b.participants?.challenger?.userId || 'u'}-${validDate(b.createdAt || b.at).getTime()}`, b.scope || 'friend', b.challengerUserId || b.participants?.challenger?.userId || null, b.opponentUserId || b.participants?.opponent?.userId || null, b.winner || b.battle?.winner || 'unknown', JSON.stringify(b), validDate(b.createdAt || b.at)]
    );
    for (const s of db.coopDungeonSessions.slice(-5000)) await conn.execute(
      `INSERT INTO coop_dungeon_sessions (id, host_user_id, partner_user_id, dungeon_id, status, payload, expires_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, CAST(? AS JSON), ?, ?, ?)`,
      [s.id || `coop-${crypto.randomUUID()}`, s.hostUserId, s.partnerUserId, s.dungeonId || 'math-forest', s.status || 'invited', JSON.stringify(s), optionalDate(s.expiresAt), validDate(s.createdAt), validDate(s.updatedAt)]
    );
    for (const [k, v] of Object.entries({ nextUserId: db.nextUserId, nextSchoolId: db.nextSchoolId, nextChatId: db.nextChatId, nextFriendshipId: db.nextFriendshipId, nextPrivateMessageId: db.nextPrivateMessageId, nextCoopDungeonSessionId: db.nextCoopDungeonSessionId })) await conn.execute(`INSERT INTO app_state (state_key, state_value) VALUES (?, CAST(? AS JSON)) ON DUPLICATE KEY UPDATE state_value=VALUES(state_value)`, [k, JSON.stringify(v)]);
    await conn.execute(`INSERT INTO migration_versions (version, description) VALUES ('2026-05-21-003-normalized-inventory-pokemon-draft', 'Migrated normalized inventory, pokemon, and pokedex draft tables from db.json while preserving JSON columns') ON DUPLICATE KEY UPDATE applied_at=NOW(3)`);
    await conn.execute(`INSERT INTO migration_versions (version, description) VALUES ('2026-05-22-001-battle-history', 'Migrated friend battle history from db.json') ON DUPLICATE KEY UPDATE applied_at=NOW(3)`);

    // v1.4.0 全量数据表迁移（陆衡）：会员/天梯进度/装备模板/用户装备/宠物槽/班级
    // v1.7.x 后端 A 补：教育局（education_bureaus）+ schools.principal_user_id/bureau_id 两列已纳入 migrateAllExtended。
    // 这些表必须在 ensureExtendedSchema 跑过之后才存在；npm run mysql:setup 已经包含。
    const extended = await migrateAllExtended(conn, db);

    // ========================================================================
    // v1.7.x 后端 A — 未覆盖的 persister 驱动表（首迁需手工搬 / 后续补迁）
    // ========================================================================
    // 下列表由 server/store/persistence/*.mjs 的 registerPersister 钩子在运行期
    // saveMysqlDb 时 UPSERT 写回，本一次性迁移脚本**暂未**显式迁移它们。
    // 对全新部署（db.json 里这些数组为空）无影响；对存量 db.json 里已有这些数据的
    // 场景，首次 server 启动后第一次 saveMysqlDb（任一 mutateDb 触发）会把内存里
    // 由 json-store hydrate 出来的数据落库 —— 但前提是 server 以 DATA_STORE=mysql
    // 启动且这些数组已通过 json-store loadDb 进内存。更稳妥的做法是后续给本脚本
    // 加一个「import persistence barrel + 调 saveMysqlDb(db) 一次」的收尾步骤
    // （需要 mysql-store 导出 save 入口；当前未确认导出名，故留 TODO 不盲接）。
    //
    // TODO(后端 A 后续) — 需纳入首迁或确认 saveMysqlDb 收尾覆盖：
    //   orders, agents, cities, invite_codes, invite_bindings, user_wallet,
    //   commission_history, withdraw_requests, user_feedbacks, feedback_blacklist,
    //   class_join_requests, app_config, prompt_templates, prompt_template_backups,
    //   knowledge_ladder_questions
    // 风险：存量 db.json 含上述数据且直接停机迁移 + 冷启动时，若首个 saveMysqlDb
    //   发生在这些数组被 hydrate 之前，可能短窗口内空表。建议迁移后立即触发一次
    //   无害 mutate（如 admin GET 不写、需真 mutate）确保落库，或补显式迁移。
    console.warn('[migrate] 注意：orders/agents/cities/invite_*/wallet/commission/withdraw/feedback*/class_join_requests/app_config/prompt_templates*/knowledge_ladder_questions 等 persister 驱动表未在本脚本显式迁移，见上方 TODO。');
    await conn.execute(`INSERT INTO migration_versions (version, description) VALUES ('2026-05-24-001-v14-extended-tables', 'Migrated memberships, knowledge ladder progress, equipment templates/inventory/pet slots, classes, users.last_active_at') ON DUPLICATE KEY UPDATE applied_at=NOW(3)`);
    // v1.7.x 后端 A：教育局 + 校长/学校归属
    await conn.execute(`INSERT INTO migration_versions (version, description) VALUES ('2026-05-31-001-education-bureaus', 'Migrated education_bureaus + schools.principal_user_id/bureau_id; aligned migrate meta fields to mysql-store upsertUser') ON DUPLICATE KEY UPDATE applied_at=NOW(3)`);

    await conn.commit();
    const inventoryCount = db.users.reduce((sum, u) => sum + normalizedInventoryItems(u).length, 0);
    const pokemonCount = db.users.reduce((sum, u) => sum + normalizedPokemon(u).length, 0);
    const pokedexCount = db.users.reduce((sum, u) => sum + normalizedPokedexEntries(u).length, 0);
    console.log(JSON.stringify({ ok: true, dbFile: DB_FILE, users: db.users.length, schools: db.schools.length, chatMessages: db.chatMessages.filter(m => m.channel !== 'world').length, friendships: db.friendships.length, privateMessages: db.privateMessages.length, battleHistory: db.battleHistory.length, coopDungeonSessions: db.coopDungeonSessions.length, inventoryItems: inventoryCount, pokemon: pokemonCount, pokedexEntries: pokedexCount, audit: db.audit.filter(a => !(a.type === 'chat-message' && a.channel === 'world')).length, extended, nextUserId: db.nextUserId, nextSchoolId: db.nextSchoolId, nextChatId: db.nextChatId, nextFriendshipId: db.nextFriendshipId, nextPrivateMessageId: db.nextPrivateMessageId, nextCoopDungeonSessionId: db.nextCoopDungeonSessionId }, null, 2));
  } catch (err) { await conn.rollback(); throw err; }
  finally { await conn.end(); }
}

main().catch(err => { console.error(err); process.exit(1); });
