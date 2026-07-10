import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  flattenRegionTree,
  mysqlConfigFromEnv,
  seedCitiesFromRegions,
} from '../server/scripts/seed-cities-from-regions.mjs';

const root = path.resolve(import.meta.dirname, '..');

test('seed:cities flattens the production china-regions tree for MySQL seeding', async () => {
  const tree = JSON.parse(await readFile(path.join(root, 'public/data/china-regions.json'), 'utf8'));
  const flat = flattenRegionTree(tree);

  assert.equal(flat.length, 3387);
  assert.deepEqual(flat[0], { code: '110000', name: '北京市', level: 1, parentCode: null });
  assert.deepEqual(
    flat.find(r => r.code === '110101'),
    { code: '110101', name: '东城区', level: 3, parentCode: '110100' },
  );
  assert.equal(new Set(flat.map(r => r.code)).size, flat.length);
});

test('seed:cities upserts region metadata without touching agent locks', async () => {
  const calls = [];
  const conn = {
    async execute(sql, params) {
      calls.push({ sql, params });
      return [{ affectedRows: 2, changedRows: 1 }];
    },
    async query(sql) {
      calls.push({ sql, params: [] });
      return [[{ n: 2 }]];
    },
  };

  const result = await seedCitiesFromRegions(conn, [
    { code: '110000', name: '北京市', level: 1, parentCode: null },
    { code: '110101', name: '东城区', level: 3, parentCode: '110100' },
  ]);

  assert.equal(result.ok, true);
  assert.equal(result.attempted, 2);
  assert.equal(result.affectedRows, 4);
  assert.equal(result.changedRows, 2);
  assert.equal(result.tableRows, 2);

  const upsertSql = calls[0].sql;
  assert.match(upsertSql, /INSERT INTO cities/);
  assert.match(upsertSql, /ON DUPLICATE KEY UPDATE/);
  assert.match(upsertSql, /name=VALUES\(name\)/);
  assert.match(upsertSql, /level=VALUES\(level\)/);
  assert.match(upsertSql, /parent_code=VALUES\(parent_code\)/);
  assert.doesNotMatch(upsertSql, /agent_id=VALUES\(agent_id\)|agent_id=NULL/);
  assert.deepEqual(calls[1].params, ['110101', '东城区', 3, '110100']);
});

test('seed:cities script and cities persister keep the launch footguns guarded', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const seedScript = await readFile(path.join(root, 'server/scripts/seed-cities-from-regions.mjs'), 'utf8');
  const persister = await readFile(path.join(root, 'server/store/persistence/cities.mjs'), 'utf8');

  assert.equal(pkg.scripts['seed:cities'], 'node server/scripts/seed-cities-from-regions.mjs');
  assert.match(seedScript, /public', 'data', 'china-regions\.json'/);
  assert.match(seedScript, /ON DUPLICATE KEY UPDATE/);
  assert.doesNotMatch(seedScript, /INSERT IGNORE INTO cities/);
  assert.doesNotMatch(seedScript, /agent_id=VALUES\(agent_id\)|agent_id=NULL/);

  assert.match(persister, /SKIP DELETE for safety/);
  assert.match(persister, /keepCodes\.length === 0 && existingN > 0/);
  assert.match(persister, /keepCodes\.length < 10 && existingN > 100/);
  assert.match(persister, /keepCodes\.length \/ existingN < 0\.8/);
});

test('seed:cities reads MySQL connection settings from environment with safe dev defaults', () => {
  assert.deepEqual(mysqlConfigFromEnv({
    MYSQL_HOST: 'db.internal',
    MYSQL_PORT: '3307',
    MYSQL_USER: 'qwish',
    MYSQL_PASSWORD: 'secret',
    MYSQL_DATABASE: 'qwish_prod',
  }), {
    host: 'db.internal',
    port: 3307,
    user: 'qwish',
    password: 'secret',
    database: 'qwish_prod',
  });

  assert.deepEqual(mysqlConfigFromEnv({}), {
    host: '127.0.0.1',
    port: 3306,
    user: 'pet_paradise',
    password: 'pet_paradise_dev',
    database: 'pet_paradise_dev',
  });
});
