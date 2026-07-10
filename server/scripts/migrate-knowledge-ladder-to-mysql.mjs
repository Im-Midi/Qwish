// server/scripts/migrate-knowledge-ladder-to-mysql.mjs
//
// v1.3.10 知识天梯题库 JSON → MySQL 一次性迁移（陆衡 / 2026-05-24）
//
// 用法（PowerShell）：
//   $env:DATA_STORE = "mysql"
//   $env:MYSQL_HOST = "127.0.0.1"
//   $env:MYSQL_USER = "pet_paradise"
//   $env:MYSQL_PASSWORD = "pet_paradise_dev"
//   $env:MYSQL_DATABASE = "pet_paradise_dev"
//   node server/scripts/migrate-knowledge-ladder-to-mysql.mjs
//
// 行为：
//   1. ensureSchema：CREATE TABLE IF NOT EXISTS knowledge_ladder_questions（幂等）
//   2. 读 server/data/db.json → db.knowledgeLadderQuestions[]
//   3. 调 insertKnowledgeLadderQuestion 全量灌入（ON DUPLICATE KEY UPDATE：可重复跑）
//   4. 打印统计：总数 / 按 source / 按 subject / 失败数
//
// 安全：
//   - 只 INSERT/UPDATE，不删除 JSON 任何数据
//   - 失败可重复跑（id 是 PK，重复 id 走 UPDATE 不会重复入库）

import mysql from 'mysql2/promise';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync, existsSync } from 'node:fs';

import {
  ensureSchema,
  insertKnowledgeLadderQuestion,
} from '../store/knowledge-ladder-mysql.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// 项目根 = server/scripts/.. /..
const REPO_ROOT = join(__dirname, '..', '..');
const DB_JSON_PATH = join(REPO_ROOT, 'server', 'data', 'db.json');

const mysqlConfig = {
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER || 'pet_paradise',
  password: process.env.MYSQL_PASSWORD || 'pet_paradise_dev',
  database: process.env.MYSQL_DATABASE || 'pet_paradise_dev',
  multipleStatements: false,
};

function banner(msg) {
  console.log(`[kl-migrate] ${msg}`);
}

async function main() {
  const start = Date.now();
  banner(`config: host=${mysqlConfig.host} db=${mysqlConfig.database} user=${mysqlConfig.user}`);

  if (process.env.DATA_STORE !== 'mysql') {
    banner('WARN: DATA_STORE != "mysql". 脚本只需要 MySQL 连接，继续执行。');
  }

  if (!existsSync(DB_JSON_PATH)) {
    console.error(`[kl-migrate] FATAL: db.json not found: ${DB_JSON_PATH}`);
    process.exit(2);
  }

  let dbJson;
  try {
    dbJson = JSON.parse(readFileSync(DB_JSON_PATH, 'utf8'));
  } catch (err) {
    console.error(`[kl-migrate] FATAL: parse db.json failed: ${err.message}`);
    process.exit(2);
  }
  const bank = Array.isArray(dbJson.knowledgeLadderQuestions) ? dbJson.knowledgeLadderQuestions : [];
  banner(`db.knowledgeLadderQuestions[] size = ${bank.length}`);
  if (bank.length === 0) {
    banner('题库为空，无需迁移。退出。');
    process.exit(0);
  }

  let conn;
  try {
    conn = await mysql.createConnection(mysqlConfig);
    banner('connected to MySQL');
  } catch (err) {
    console.error(`[kl-migrate] FATAL: connect failed: ${err.message}`);
    process.exit(3);
  }

  try {
    banner('step 1/2: ensureSchema (CREATE TABLE IF NOT EXISTS knowledge_ladder_questions)');
    await ensureSchema(conn);

    banner(`step 2/2: insert ${bank.length} questions`);
    const stats = {
      total: bank.length,
      inserted: 0,
      failed: 0,
      bySource: {},
      bySubject: {},
    };

    for (let i = 0; i < bank.length; i++) {
      const q = bank[i];
      try {
        await insertKnowledgeLadderQuestion(conn, {
          id: q.id,
          subject: q.subject,
          grade: q.grade,
          age: q.age,
          difficulty: q.difficulty,
          question: q.question,
          choices: q.choices,
          answer: q.answer,
          explanation: q.explanation,
          source: q.source || 'manual',
          hidden: !!q.hidden,
          userId: null, // db.json 历史数据无 userId 追踪
        });
        stats.inserted += 1;
        const src = q.source || 'manual';
        stats.bySource[src] = (stats.bySource[src] || 0) + 1;
        const sub = q.subject || 'unknown';
        stats.bySubject[sub] = (stats.bySubject[sub] || 0) + 1;
        if ((i + 1) % 50 === 0) banner(`  progress: ${i + 1}/${bank.length}`);
      } catch (err) {
        stats.failed += 1;
        console.error(`[kl-migrate] fail id=${q?.id}: ${err.message}`);
      }
    }

    const elapsed = ((Date.now() - start) / 1000).toFixed(1);
    banner('==== SUMMARY ====');
    banner(`  total      = ${stats.total}`);
    banner(`  inserted   = ${stats.inserted}`);
    banner(`  failed     = ${stats.failed}`);
    banner(`  by source:`);
    for (const [k, v] of Object.entries(stats.bySource).sort()) {
      banner(`    ${k.padEnd(12)} ${v}`);
    }
    banner(`  by subject:`);
    for (const [k, v] of Object.entries(stats.bySubject).sort()) {
      banner(`    ${k.padEnd(12)} ${v}`);
    }
    banner(`done in ${elapsed}s`);
  } catch (err) {
    console.error(`[kl-migrate] FATAL during migrate: ${err.message}`);
    console.error(err.stack);
    process.exit(4);
  } finally {
    try { await conn.end(); } catch { /* ignore */ }
  }
}

main().catch(err => {
  console.error(`[kl-migrate] uncaught: ${err.message}`);
  process.exit(5);
});
