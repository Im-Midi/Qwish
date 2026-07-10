// 张策 PM 第 33 轮 - NG 要求清理 knowledge_ladder_questions 表里的重复题
// 用法：node scripts/dedupe-knowledge-ladder.mjs
// 行为：按 (subject, 归一化 question) 找重复组，保留最早一条，其余软删 (hidden=1)
import 'dotenv/config';
import mysql from 'mysql2/promise';
import { dedupeKnowledgeLadderQuestions } from '../server/store/knowledge-ladder-mysql.mjs';

const config = {
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_PASSWORD || '',
  database: process.env.MYSQL_DATABASE || 'pet_paradise_dev',
};

const conn = await mysql.createConnection(config);
try {
  const [before] = await conn.execute(
    'SELECT COUNT(*) AS total, SUM(hidden) AS hidden_count FROM knowledge_ladder_questions'
  );
  console.log('清理前:', before[0]);

  const result = await dedupeKnowledgeLadderQuestions(conn);
  console.log(`✓ 发现 ${result.duplicateGroups} 组重复题，软删 ${result.softDeleted} 条（保留每组最早一条）`);

  const [after] = await conn.execute(
    'SELECT COUNT(*) AS total, SUM(hidden) AS hidden_count FROM knowledge_ladder_questions'
  );
  console.log('清理后:', after[0]);
} catch (err) {
  console.error('清理失败:', err.message);
} finally {
  await conn.end();
}
