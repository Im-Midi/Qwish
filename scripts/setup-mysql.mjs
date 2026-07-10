// 张策 PM 第 18 轮 hotfix（NG Windows 报 'MYSQL_DATABASE' 不是命令）：
// npm script 写 `MYSQL_DATABASE=xxx node ...` 是 Unix 风格，Windows cmd 不支持。
// 加 dotenv/config 自动读 .env（dotenv 已装），不再依赖 npm script 内联 env。
import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { ensureExtendedSchema } from '../server/store/extended-schema.mjs';
import { ensureSchema as ensureKnowledgeLadderSchema } from '../server/store/knowledge-ladder-mysql.mjs';

const config = {
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER || 'pet_paradise',
  password: process.env.MYSQL_PASSWORD || 'pet_paradise_dev',
  multipleStatements: true,
};
const database = process.env.MYSQL_DATABASE || 'pet_paradise_dev';

async function ensureColumn(conn, table, column, definition) {
  const [rows] = await conn.query('SELECT COUNT(*) AS count FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?', [table, column]);
  if (Number(rows[0]?.count || 0) === 0) await conn.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}
async function indexExists(conn, table, indexName) {
  const [rows] = await conn.query('SELECT COUNT(*) AS count FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND INDEX_NAME=?', [table, indexName]);
  return Number(rows[0]?.count || 0) > 0;
}
async function ensureCanonicalFriendshipIndex(conn) {
  await ensureColumn(conn, 'friendships', 'user_low_id', 'INT AS (LEAST(requester_id, addressee_id)) STORED');
  await ensureColumn(conn, 'friendships', 'user_high_id', 'INT AS (GREATEST(requester_id, addressee_id)) STORED');
  if (!(await indexExists(conn, 'friendships', 'uq_friendships_canonical_pair'))) {
    await conn.query(`DELETE f1 FROM friendships f1 JOIN friendships f2
      ON LEAST(f1.requester_id, f1.addressee_id) = LEAST(f2.requester_id, f2.addressee_id)
      AND GREATEST(f1.requester_id, f1.addressee_id) = GREATEST(f2.requester_id, f2.addressee_id)
      AND f1.id < f2.id`);
    if (await indexExists(conn, 'friendships', 'uq_friendships_pair')) await conn.query('ALTER TABLE friendships DROP INDEX uq_friendships_pair');
    await conn.query('ALTER TABLE friendships ADD UNIQUE KEY uq_friendships_canonical_pair (user_low_id, user_high_id)');
  }
}

async function main() {
  const schema = await readFile(new URL('../server/mysql-schema.sql', import.meta.url), 'utf8');
  const rootConfig = { ...config, user: process.env.MYSQL_ROOT_USER || 'root', password: process.env.MYSQL_ROOT_PASSWORD || '', database: undefined };
  const root = await mysql.createConnection(rootConfig);
  await root.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`);
  await root.query(`CREATE USER IF NOT EXISTS ?@'localhost' IDENTIFIED BY ?`, [config.user, config.password]);
  await root.query(`GRANT ALL PRIVILEGES ON \`${database}\`.* TO ?@'localhost'`, [config.user]);
  await root.query('FLUSH PRIVILEGES');
  await root.end();

  const conn = await mysql.createConnection({ ...config, database });
  await conn.query(schema);
  await ensureColumn(conn, 'audit_events', 'entity_type', 'VARCHAR(80) NULL');
  await ensureColumn(conn, 'audit_events', 'entity_id', 'VARCHAR(120) NULL');
  await ensureColumn(conn, 'users', 'battle_stats', 'JSON NULL');
  // 张策 PM 第 30 轮（陆衡 v1.4 P0）：users.meta JSON 列收 12+ 漏失字段
  // （evolvedChallenge / battleRetry / equipmentInventory / signin / lastActiveAt /
  // bound / coins / dailyPlayTimeLimitMin / todayPlayTimeMin / todayPlayDate /
  // gradeLevel / position / avatarId / guardianUserId / dependentUserIds /
  // parentalConsent / teacherUserId / guardianUserIds / teacherNotes / mode / creatures）。
  // 不为这些字段单独建列：访问模式都是"用户加载即全读"，无需索引；
  // 集中放 JSON 列省 19 个 ALTER 也避免后续每加字段再 migrate。
  await ensureColumn(conn, 'users', 'meta', 'JSON NULL');
  await ensureCanonicalFriendshipIndex(conn);
  // v1.4.0 全量数据表（陆衡）：会员/天梯进度/装备模板/用户装备/宠物槽/班级 + users.last_active_at
  await ensureExtendedSchema(conn);
  // v1.3.10 知识天梯题库表（陆衡）
  await ensureKnowledgeLadderSchema(conn);
  const [rows] = await conn.query('SELECT DATABASE() AS db, VERSION() AS version');
  await conn.end();
  console.log(JSON.stringify({ ok: true, ...rows[0] }, null, 2));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
