import 'dotenv/config'; // v1.7.2 修：独立脚本须显式加载 .env，否则 MYSQL_USER 读不到→fallback pet_paradise 被拒（NG 报 Access denied 真因）
import mysql from 'mysql2/promise';

const target = Number(process.env.QUESTION_TARGET_PER_SUBJECT || 1000);
const config = {
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER || 'pet_paradise',
  password: process.env.MYSQL_PASSWORD || 'pet_paradise_dev',
  database: process.env.MYSQL_DATABASE || 'pet_paradise_dev',
};

async function main() {
  const conn = await mysql.createConnection(config);
  const [rows] = await conn.execute(
    `SELECT s.subject, s.display_name AS displayName, s.target_approved_count AS target,
            COALESCE(t.templates, 0) AS templates,
            COALESCE(m.materials, 0) AS materials,
            COALESCE(q.approved, 0) AS approved,
            COALESCE(q.total, 0) AS total
       FROM question_subjects s
       LEFT JOIN (SELECT subject, COUNT(*) AS templates FROM question_templates GROUP BY subject) t ON t.subject=s.subject
       LEFT JOIN (SELECT subject, COUNT(*) AS materials FROM question_materials GROUP BY subject) m ON m.subject=s.subject
       LEFT JOIN (SELECT subject, SUM(status='approved') AS approved, COUNT(*) AS total FROM questions GROUP BY subject) q ON q.subject=s.subject
      ORDER BY s.sort_order, s.subject`
  );
  const [jobs] = await conn.execute(
    `SELECT subject, status, generated_count AS generatedCount, inserted_count AS insertedCount, duplicate_count AS duplicateCount, created_at AS createdAt
       FROM question_generation_jobs
      ORDER BY id DESC
      LIMIT 10`
  );
  await conn.end();
  const subjects = rows.map(r => ({ ...r, passed: Number(r.approved || 0) >= Math.min(Number(r.target || target), target) }));
  const ok = subjects.length > 0 && subjects.every(s => s.passed);
  console.log(JSON.stringify({ ok, target, subjects, recentJobs: jobs }, null, 2));
  if (!ok && process.env.STRICT_QUESTION_DB_CHECK === '1') process.exit(1);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
