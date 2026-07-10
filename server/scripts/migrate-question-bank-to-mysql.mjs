// server/scripts/migrate-question-bank-to-mysql.mjs
//
// v1.4 一次性迁移脚本（陆衡 / A3）
//
// 用法：
//   $env:DATA_STORE = "mysql"
//   $env:MYSQL_HOST = "127.0.0.1"
//   $env:MYSQL_USER = "pet_paradise"
//   $env:MYSQL_PASSWORD = "pet_paradise_dev"
//   $env:MYSQL_DATABASE = "pet_paradise_dev"
//   node server/scripts/migrate-question-bank-to-mysql.mjs
//
// 行为：
//   1. ensureSchema：建 4 张新表（IF NOT EXISTS，幂等）
//   2. 读 server/data/question-bank/*.json（7 学科）→ MySQL
//   3. 读 server/data/knowledge-graph.json → MySQL
//   4. 打印进度 + 最终统计
//
// 安全：
//   - 本脚本只 INSERT，不删除任何已有数据
//   - JSON 文件全程未修改
//   - 失败可重复跑（templates 走 ON DUPLICATE KEY UPDATE，knowledge_graph 同；
//     words 会重复追加，如需去重在 v1.4.0 灰度切换前再清一次）

import mysql from 'mysql2/promise';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { existsSync } from 'node:fs';

import {
  migrateQuestionBankFromJson,
  migrateKnowledgeGraphFromJson,
  ensureSchema,
} from '../store/mysql-question-bank.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// 项目根 = server/scripts/.. /..
const REPO_ROOT = join(__dirname, '..', '..');
const QUESTION_BANK_DIR = join(REPO_ROOT, 'server', 'data', 'question-bank');
const KNOWLEDGE_GRAPH_PATH = join(REPO_ROOT, 'server', 'data', 'knowledge-graph.json');

const mysqlConfig = {
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER || 'pet_paradise',
  password: process.env.MYSQL_PASSWORD || 'pet_paradise_dev',
  database: process.env.MYSQL_DATABASE || 'pet_paradise_dev',
  multipleStatements: false,
};

function banner(msg) {
  console.log(`[migrate] ${msg}`);
}

async function main() {
  const start = Date.now();
  banner(`config: host=${mysqlConfig.host} db=${mysqlConfig.database} user=${mysqlConfig.user}`);

  if (process.env.DATA_STORE !== 'mysql') {
    banner('WARN: DATA_STORE is not "mysql". Continuing anyway (script only needs MySQL conn).');
  }

  if (!existsSync(QUESTION_BANK_DIR)) {
    console.error(`[migrate] FATAL: question-bank dir not found: ${QUESTION_BANK_DIR}`);
    process.exit(2);
  }
  if (!existsSync(KNOWLEDGE_GRAPH_PATH)) {
    console.error(`[migrate] FATAL: knowledge-graph.json not found: ${KNOWLEDGE_GRAPH_PATH}`);
    process.exit(2);
  }

  let conn;
  try {
    conn = await mysql.createConnection(mysqlConfig);
    banner('connected to MySQL');
  } catch (err) {
    console.error(`[migrate] FATAL: connect failed: ${err.message}`);
    process.exit(3);
  }

  try {
    banner('step 1/3: ensureSchema (CREATE TABLE IF NOT EXISTS x4)');
    await ensureSchema(conn);

    banner('step 2/3: migrate question-bank JSON → MySQL');
    const stats = await migrateQuestionBankFromJson(conn, QUESTION_BANK_DIR);

    banner('step 3/3: migrate knowledge-graph JSON → MySQL');
    const kg = await migrateKnowledgeGraphFromJson(conn, KNOWLEDGE_GRAPH_PATH);

    const elapsed = ((Date.now() - start) / 1000).toFixed(1);
    banner('==== SUMMARY ====');
    const subjectKeys = Object.keys(stats).sort();
    let totalTpl = 0;
    let totalWords = 0;
    for (const code of subjectKeys) {
      const s = stats[code];
      banner(`  ${code.padEnd(10)} templates=${String(s.templates).padStart(4)}  words=${String(s.words).padStart(5)}`);
      totalTpl += s.templates;
      totalWords += s.words;
    }
    banner(`  ----------`);
    banner(`  TOTAL      templates=${String(totalTpl).padStart(4)}  words=${String(totalWords).padStart(5)}`);
    banner(`  knowledge_graph_points=${kg.count}`);
    banner(`done in ${elapsed}s`);
  } catch (err) {
    console.error(`[migrate] FATAL during migrate: ${err.message}`);
    console.error(err.stack);
    process.exit(4);
  } finally {
    try { await conn.end(); } catch { /* ignore */ }
  }
}

main().catch(err => {
  console.error(`[migrate] uncaught: ${err.message}`);
  process.exit(5);
});
