import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

test('MySQL db.json migration carries social data but never persists world chat snapshot', async () => {
  const script = await readFile(path.join(root, 'scripts/migrate-db-json-mysql.mjs'), 'utf8');

  assert.match(script, /db\.friendships \|\|= \[\]/);
  assert.match(script, /db\.privateMessages \|\|= \[\]/);
  assert.match(script, /DELETE FROM private_messages/);
  assert.match(script, /INSERT INTO private_messages/);
  assert.match(script, /DELETE FROM friendships/);
  assert.match(script, /INSERT INTO friendships/);
  assert.match(script, /canonicalFriendships/);
  assert.match(script, /friendshipPairKey/);
  assert.match(script, /nextFriendshipId/);
  assert.match(script, /nextPrivateMessageId/);

  assert.match(script, /db\.chatMessages\.filter\(m => m\.channel !== 'world'\)/);
  assert.doesNotMatch(script, /for \(const m of db\.chatMessages\) await conn\.execute/);
  assert.match(script, /a\.type === 'chat-message' && a\.channel === 'world'/);
});

test('MySQL schema seeds app_state counters for friends and private messages', async () => {
  const schema = await readFile(path.join(root, 'server/mysql-schema.sql'), 'utf8');
  const setup = await readFile(path.join(root, 'scripts/setup-mysql.mjs'), 'utf8');
  assert.match(schema, /CREATE TABLE IF NOT EXISTS friendships/);
  assert.match(schema, /user_low_id INT AS \(LEAST\(requester_id, addressee_id\)\) STORED/);
  assert.match(schema, /user_high_id INT AS \(GREATEST\(requester_id, addressee_id\)\) STORED/);
  assert.match(schema, /UNIQUE KEY uq_friendships_canonical_pair \(user_low_id, user_high_id\)/);
  assert.match(setup, /ensureCanonicalFriendshipIndex/);
  assert.match(setup, /DROP INDEX uq_friendships_pair/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS private_messages/);
  assert.match(schema, /'nextFriendshipId'/);
  assert.match(schema, /'nextPrivateMessageId'/);
});

test('MySQL schema drafts normalized inventory, pokemon, and pokedex tables without replacing JSON runtime columns', async () => {
  const schema = await readFile(path.join(root, 'server/mysql-schema.sql'), 'utf8');

  assert.match(schema, /pokedex JSON NOT NULL/);
  assert.match(schema, /pokemon JSON NOT NULL/);
  assert.match(schema, /bag JSON NOT NULL/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS user_inventory_items/);
  assert.match(schema, /PRIMARY KEY \(user_id, item_id\)/);
  assert.match(schema, /CHECK \(qty > 0\)/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS user_pokemon/);
  assert.match(schema, /instance_id VARCHAR\(64\) PRIMARY KEY/);
  assert.match(schema, /evolution_history JSON NOT NULL/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS user_pokedex_entries/);
  assert.match(schema, /PRIMARY KEY \(user_id, pokemon_id\)/);
  assert.match(schema, /2026-05-21-003-normalized-inventory-pokemon-draft/);
});

test('MySQL schema and migration include JSON-compatible friend battle history storage', async () => {
  const schema = await readFile(path.join(root, 'server/mysql-schema.sql'), 'utf8');
  const script = await readFile(path.join(root, 'scripts/migrate-db-json-mysql.mjs'), 'utf8');

  assert.match(schema, /CREATE TABLE IF NOT EXISTS battle_history/);
  assert.match(schema, /scope ENUM\('friend'\)/);
  assert.match(schema, /challenger_user_id INT NOT NULL/);
  assert.match(schema, /opponent_user_id INT NOT NULL/);
  assert.match(schema, /payload JSON NOT NULL/);
  assert.match(schema, /2026-05-22-001-battle-history/);
  assert.match(script, /db\.battleHistory \|\|= \[\]/);
  assert.match(script, /DELETE FROM battle_history/);
  assert.match(script, /INSERT INTO battle_history/);
});

test('MySQL db.json migration statically guards normalized slice data', async () => {
  const script = await readFile(path.join(root, 'scripts/migrate-db-json-mysql.mjs'), 'utf8');
  const schema = await readFile(path.join(root, 'server/mysql-schema.sql'), 'utf8');

  assert.match(script, /normalizedInventoryItems/);
  assert.match(script, /const byItemId = new Map\(\)/);
  assert.match(script, /qty <= 0\) continue/);
  assert.match(script, /normalizedPokemon/);
  assert.match(script, /instanceId: pokemon\.instanceId \|\| `\$\{user\.id\}-\$\{pokemon\.pokemonId\}-\$\{index\}`/);
  assert.match(script, /normalizedPokedexEntries/);
  assert.match(script, /entry === true \? \{ seen: true, caught: true \}/);
  assert.match(script, /DELETE FROM user_pokedex_entries/);
  assert.match(script, /DELETE FROM user_pokemon/);
  assert.match(script, /DELETE FROM user_inventory_items/);
  assert.ok(script.indexOf('DELETE FROM user_pokedex_entries') < script.indexOf('DELETE FROM users'));
  assert.ok(script.indexOf('DELETE FROM user_pokemon') < script.indexOf('DELETE FROM users'));
  assert.ok(script.indexOf('DELETE FROM user_inventory_items') < script.indexOf('DELETE FROM users'));
  assert.match(script, /INSERT INTO user_inventory_items/);
  assert.match(script, /INSERT INTO user_pokemon/);
  assert.match(script, /INSERT INTO user_pokedex_entries/);
  assert.match(script, /JSON\.stringify\(normalizedInventoryItems\(u\)\)/);
  assert.doesNotMatch(script, /JSON\.stringify\(\(u\.bag \|\| \[\]\)\.filter/);
  assert.match(schema, /CONSTRAINT fk_user_inventory_items_user FOREIGN KEY \(user_id\) REFERENCES users\(id\) ON DELETE CASCADE/);
  assert.match(schema, /CONSTRAINT fk_user_pokemon_user FOREIGN KEY \(user_id\) REFERENCES users\(id\) ON DELETE CASCADE/);
  assert.match(schema, /CONSTRAINT fk_user_pokedex_entries_user FOREIGN KEY \(user_id\) REFERENCES users\(id\) ON DELETE CASCADE/);
  assert.match(script, /db\.chatMessages\.filter\(m => m\.channel !== 'world'\)/);
  assert.match(script, /a\.type === 'chat-message' && a\.channel === 'world'/);
});

test('MySQL schema includes co-op dungeon session storage used by runtime load/save', async () => {
  // NOTE: Week 1 Store refactor moved runtime SQL from server/index.mjs to
  // server/store/mysql-store.mjs. This test now greps the SQL in its new home.
  const schema = await readFile(path.join(root, 'server/mysql-schema.sql'), 'utf8');
  const mysqlStore = await readFile(path.join(root, 'server/store/mysql-store.mjs'), 'utf8');
  const script = await readFile(path.join(root, 'scripts/migrate-db-json-mysql.mjs'), 'utf8');

  assert.match(mysqlStore, /SELECT \* FROM coop_dungeon_sessions ORDER BY created_at, id/);
  assert.match(mysqlStore, /INSERT INTO coop_dungeon_sessions/);
  assert.match(script, /db\.coopDungeonSessions \|\|= \[\]/);
  assert.match(script, /INSERT INTO coop_dungeon_sessions/);
  assert.match(script, /nextCoopDungeonSessionId/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS coop_dungeon_sessions/);
  assert.match(schema, /host_user_id INT NOT NULL/);
  assert.match(schema, /partner_user_id INT NOT NULL/);
  assert.match(schema, /payload JSON NOT NULL/);
  assert.match(schema, /'nextCoopDungeonSessionId'/);
});

test('MySQL runtime reads and writes normalized inventory while preserving users.bag JSON fallback', async () => {
  // NOTE: Week 1 Store refactor moved runtime SQL from server/index.mjs to
  // server/store/mysql-store.mjs and the normalization helpers to
  // server/store/normalize.mjs. This test now greps each piece in its new home.
  const mysqlStore = await readFile(path.join(root, 'server/store/mysql-store.mjs'), 'utf8');
  const normalize = await readFile(path.join(root, 'server/store/normalize.mjs'), 'utf8');
  const smoke = await readFile(path.join(root, 'scripts/mysql-smoke.mjs'), 'utf8');

  assert.match(mysqlStore, /SELECT \* FROM user_inventory_items ORDER BY user_id, item_id/);
  assert.match(mysqlStore, /inventoryByUser/);
  assert.match(mysqlStore, /normalizedRuntimeInventoryItems/);
  assert.match(mysqlStore, /inventoryByUser\.get\(Number\(r\.user_id\)\)/);
  assert.match(mysqlStore, /normalizedBag\.length \? normalizedBag : r\.bag/);
  assert.match(mysqlStore, /DELETE FROM user_inventory_items/);
  assert.match(mysqlStore, /INSERT INTO user_inventory_items/);
  assert.match(normalize, /Number\(item\.qty \|\| 0\) <= 0\) continue/);
  assert.match(mysqlStore, /JSON\.stringify\(normalizedRuntimeInventoryItems\(u\)\)/);
  assert.doesNotMatch(mysqlStore, /JSON\.stringify\(\(u\.bag \|\| \[\]\)\.filter/);

  assert.match(smoke, /SELECT item_id AS itemId, item_key AS itemKey, qty, payload FROM user_inventory_items WHERE user_id=\?/);
  assert.match(smoke, /normalizedInventory/);
  assert.match(smoke, /legacyBag/);
});

test('MySQL runtime reads and writes normalized pokemon and pokedex while preserving JSON fallback', async () => {
  // NOTE: Week 1 Store refactor moved runtime SQL from server/index.mjs to
  // server/store/mysql-store.mjs. All grep targets here now live in the new file.
  const mysqlStore = await readFile(path.join(root, 'server/store/mysql-store.mjs'), 'utf8');
  const smoke = await readFile(path.join(root, 'scripts/mysql-smoke.mjs'), 'utf8');

  assert.match(mysqlStore, /SELECT \* FROM user_pokemon ORDER BY user_id, instance_id/);
  assert.match(mysqlStore, /SELECT \* FROM user_pokedex_entries ORDER BY user_id, pokemon_id/);
  assert.match(mysqlStore, /pokemonByUser/);
  assert.match(mysqlStore, /pokedexByUser/);
  assert.match(mysqlStore, /normalizedRuntimePokemon/);
  assert.match(mysqlStore, /normalizedRuntimePokedexEntries/);
  assert.match(mysqlStore, /normalizedPokemon\.length \? normalizedPokemon : r\.pokemon/);
  assert.match(mysqlStore, /Object\.keys\(normalizedPokedex\)\.length \? normalizedPokedex : r\.pokedex/);
  assert.match(mysqlStore, /DELETE FROM user_pokedex_entries/);
  assert.match(mysqlStore, /DELETE FROM user_pokemon/);
  assert.match(mysqlStore, /INSERT INTO user_pokemon/);
  assert.match(mysqlStore, /INSERT INTO user_pokedex_entries/);
  assert.match(mysqlStore, /JSON\.stringify\(normalizedRuntimePokemon\(u\)\)/);
  assert.match(mysqlStore, /JSON\.stringify\(normalizedRuntimePokedexEntries\(u\)\.legacyPokedex\)/);

  assert.match(smoke, /SELECT instance_id AS instanceId, pokemon_id AS pokemonId, payload FROM user_pokemon WHERE user_id=\?/);
  assert.match(smoke, /SELECT pokemon_id AS pokemonId, seen, caught, payload FROM user_pokedex_entries WHERE user_id=\?/);
  assert.match(smoke, /normalizedPokemon/);
  assert.match(smoke, /normalizedPokedex/);
  assert.match(smoke, /legacyPokemon/);
  assert.match(smoke, /legacyPokedex/);
});

test('MySQL admin dashboard reads real DB question counts and normalized slice health', async () => {
  const server = await readFile(path.join(root, 'server/index.mjs'), 'utf8');
  const adminJs = await readFile(path.join(root, 'public/admin.js'), 'utf8');

  assert.match(server, /async function adminQuestionBankSummary/);
  assert.match(server, /FROM question_subjects s/);
  assert.match(server, /SUM\(status='approved'\) AS approvedCount/);
  assert.match(server, /questionCount: Number\(r\.approvedCount \|\| 0\)/);
  assert.match(server, /app\.get\('\/api\/admin\/question-bank\/summary', requireAdmin, async/);
  assert.match(server, /process\.env\.DATA_STORE === 'mysql' \? await adminQuestionBankSummary\(\) : questionBankSummary\(\)/);
  assert.match(server, /normalization: \{/);
  assert.match(server, /battleHistory: \{[^}]*storage: process\.env\.DATA_STORE === 'mysql' \? 'mysql:battle_history' : 'json:battleHistory'/s);
  assert.match(server, /coopDungeonSessions: \{[^}]*storage: process\.env\.DATA_STORE === 'mysql' \? 'mysql:coop_dungeon_sessions' : 'json:coopDungeonSessions'/s);
  assert.match(server, /inventoryItems: \{[^}]*storage: process\.env\.DATA_STORE === 'mysql' \? 'mysql:user_inventory_items' : 'json:users\.bag'/s);

  assert.match(adminJs, /questionCount/);
});

test('MySQL smoke and question health remain scriptable', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const server = await readFile(path.join(root, 'server/index.mjs'), 'utf8');
  const checkQuestions = await readFile(path.join(root, 'scripts/check-question-db.mjs'), 'utf8');
  const smoke = await readFile(path.join(root, 'scripts/mysql-smoke.mjs'), 'utf8');

  assert.equal(pkg.scripts['mysql:setup'], 'node scripts/setup-mysql.mjs');
  assert.equal(pkg.scripts['mysql:migrate:questions'], 'node scripts/migrate-question-bank-mysql.mjs');
  assert.equal(pkg.scripts['mysql:migrate:db'], 'node scripts/migrate-db-json-mysql.mjs');
  assert.equal(pkg.scripts['mysql:check:questions'], 'node scripts/check-question-db.mjs');
  assert.equal(pkg.scripts['mysql:smoke'], 'node scripts/mysql-smoke.mjs');
  assert.match(checkQuestions, /STRICT_QUESTION_DB_CHECK/);
  assert.match(checkQuestions, /process\.exit\(1\)/);
  assert.match(smoke, /MYSQL_SMOKE_DATABASE/);
  assert.match(smoke, /Refusing to run destructive smoke against/);
  assert.match(smoke, /QUESTION_TARGET_PER_SUBJECT: '3'/);
  assert.match(smoke, /DROP DATABASE IF EXISTS/);
  assert.match(smoke, /DATA_STORE: 'mysql'/);

  assert.match(server, /app\.get\('\/api\/health'/);
  assert.match(server, /const dataStore = process\.env\.DATA_STORE === 'mysql' \? 'mysql' : 'json'/);
  assert.match(server, /store: dataStore/);
  assert.match(server, /dataStore/);
  assert.match(server, /remoteRuntimeCalls: false/);
  assert.match(server, /mysqlQuestionSet/);
  assert.match(server, /id: `db-\$\{r\.id\}`/);
});

// EOF
