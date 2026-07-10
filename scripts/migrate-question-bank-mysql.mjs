// 张策 PM 第 18 轮：加 dotenv，npm script 不再需要 Unix 风格内联 env
import 'dotenv/config';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import mysql from 'mysql2/promise';
import { fileURLToPath } from 'node:url';
import { generateQuestionSet } from '../server/game-logic.mjs';

// 张策 PM 第 19 轮 hotfix（NG Windows 报 ENOENT D:\D:\...）：
// 原 `new URL('..', import.meta.url).pathname` 在 Windows 给出 `/D:/...`，path.resolve 拼成 `D:\D:\...` 双前缀。
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const QUESTION_BANK_DIR = process.env.PET_PARADISE_QUESTION_BANK_DIR || path.join(ROOT, 'server/data/question-bank');
const TARGET_PER_SUBJECT = Number(process.env.QUESTION_TARGET_PER_SUBJECT || 1000);
const MAX_ATTEMPT_MULTIPLIER = Number(process.env.QUESTION_GENERATION_ATTEMPT_MULTIPLIER || 10);
// 张策 PM 第 21 轮（NG: history/geography 没中文名）：补 7 学科完整中文映射
const subjectNames = { math: '数学', chinese: '语文', english: '英语', science: '科学', logic: '逻辑', history: '历史', geography: '地理' };

const config = {
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER || 'pet_paradise',
  password: process.env.MYSQL_PASSWORD || 'pet_paradise_dev',
  database: process.env.MYSQL_DATABASE || 'pet_paradise_dev',
};

function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stable(value[k])}`).join(',')}}`;
  return JSON.stringify(value);
}
function sha(value) { return crypto.createHash('sha256').update(String(value)).digest('hex'); }
function normalizePrompt(s = '') { return String(s).replace(/\s+/g, ' ').trim(); }
function canonicalQuestion(q) {
  const choices = [...new Set((q.choices || []).map(String))];
  return { ...q, prompt: normalizePrompt(q.prompt), choices, answer: String(q.answer) };
}

async function loadQuestionBankFiles() {
  const files = (await readdir(QUESTION_BANK_DIR)).filter(f => f.endsWith('.json')).sort();
  const banks = [];
  for (const file of files) {
    const data = JSON.parse(await readFile(path.join(QUESTION_BANK_DIR, file), 'utf8'));
    if (data?.subject) banks.push(data);
  }
  return banks;
}

async function upsertSubjectsTemplatesMaterials(conn, banks) {
  for (const [idx, bank] of banks.entries()) {
    await conn.execute(
      `INSERT INTO question_subjects (subject, display_name, target_approved_count, sort_order)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE display_name=VALUES(display_name), target_approved_count=VALUES(target_approved_count), sort_order=VALUES(sort_order)`,
      [bank.subject, subjectNames[bank.subject] || bank.subject, TARGET_PER_SUBJECT, idx]
    );
    for (const template of bank.templates || []) {
      await conn.execute(
        `INSERT INTO question_templates (subject, template_key, kind, min_grade, enabled, config)
         VALUES (?, ?, ?, ?, ?, CAST(? AS JSON))
         ON DUPLICATE KEY UPDATE kind=VALUES(kind), min_grade=VALUES(min_grade), enabled=VALUES(enabled), config=VALUES(config)`,
        [bank.subject, template.id, template.kind || template.id, Number(template.minGrade || 1), template.enabled !== false, JSON.stringify(template)]
      );
    }
    for (const material of bank.words || []) {
      const materialHash = sha(stable(material));
      await conn.execute(
        `INSERT INTO question_materials (subject, material_hash, payload, source)
         VALUES (?, ?, CAST(? AS JSON), 'json-seed')
         ON DUPLICATE KEY UPDATE payload=VALUES(payload), source=VALUES(source), enabled=TRUE`,
        [bank.subject, materialHash, JSON.stringify(material)]
      );
    }
  }
}

async function approvedCount(conn, subject) {
  const [rows] = await conn.execute('SELECT COUNT(*) AS count FROM questions WHERE subject=? AND status="approved"', [subject]);
  return Number(rows[0]?.count || 0);
}

async function insertQuestion(conn, q, generatedBy) {
  const item = canonicalQuestion(q);
  // 沈喆 v1.4 P0：invalid 明细化（原来只 return invalid:true，477 题全黑盒；现在分 4 类 reason，便于定位 factory bug 或 word schema 错位）
  if (!item.prompt || !item.answer || item.choices.length < 2 || !item.choices.includes(item.answer)) {
    const reason = !item.prompt ? 'no-prompt'
      : !item.answer ? 'no-answer'
      : item.choices.length < 2 ? 'too-few-choices'
      : 'answer-not-in-choices';
    console.warn('[invalid-question]', {
      subject: item.subject,
      kind: item.kind || item.templateKey,
      reason,
      knowledgePoint: item.knowledgePoint,
      choicesLen: item.choices.length,
    });
    return { inserted: false, invalid: true, reason };
  }
  const promptHash = sha(`${item.subject}:${item.knowledgePoint}:${item.prompt}`);
  const fullHash = sha(`${item.subject}:${item.knowledgePoint}:${item.prompt}:${stable(item.choices)}:${item.answer}`);
  const [result] = await conn.execute(
    `INSERT IGNORE INTO questions
      (subject, knowledge_point, template_key, grade, difficulty, prompt, choices, answer, explanation, source, status, prompt_hash, full_hash, generated_by, reviewed_at)
     VALUES (?, ?, ?, ?, ?, ?, CAST(? AS JSON), ?, ?, 'generated', 'approved', ?, ?, ?, NOW(3))`,
    [item.subject, item.knowledgePoint || 'mixed', item.knowledgePoint || 'mixed', Number(item.grade || 1), Number(item.difficulty || 1), item.prompt, JSON.stringify(item.choices), item.answer, item.explanation || null, promptHash, fullHash, generatedBy]
  );
  return { inserted: result.affectedRows === 1, duplicate: result.affectedRows === 0 };
}

async function generateSubject(conn, subject, target) {
  let before = await approvedCount(conn, subject);
  const [jobResult] = await conn.execute(
    `INSERT INTO question_generation_jobs (subject, target_count, status, params, started_at)
     VALUES (?, ?, 'running', CAST(? AS JSON), NOW(3))`,
    [subject, target, JSON.stringify({ target, source: 'json-generator', maxAttemptMultiplier: MAX_ATTEMPT_MULTIPLIER })]
  );
  const jobId = jobResult.insertId;
  let generated = 0, inserted = 0, duplicate = 0, invalid = 0;
  const invalidReasons = {}; // 沈喆 v1.4 P0：按 reason 聚合，写进 jobs.params.invalidReasons
  let current = before;
  const maxAttempts = Math.max(target * MAX_ATTEMPT_MULTIPLIER, 5000);
  for (let attempt = 0; current < target && generated < maxAttempts; attempt++) {
    const grade = 1 + (attempt % 6);
    const difficulty = 1 + (Math.floor(attempt / 6) % 6);
    const date = `db-seed-${subject}-${attempt}`;
    const questions = generateQuestionSet({ userId: `db-seed-${subject}-${attempt}`, grade, age: grade + 6, subject, difficulty, count: 12, date });
    for (const q of questions) {
      generated++;
      const result = await insertQuestion(conn, q, `job:${jobId}`);
      if (result.inserted) { inserted++; current++; }
      else if (result.invalid) {
        invalid++;
        const key = result.reason || 'unknown';
        invalidReasons[key] = (invalidReasons[key] || 0) + 1;
      }
      else duplicate++;
      if (current >= target) break;
    }
  }
  const status = current >= target ? 'completed' : 'shortfall';
  await conn.execute(
    `UPDATE question_generation_jobs
     SET generated_count=?, inserted_count=?, duplicate_count=?, status=?, finished_at=NOW(3),
         params=JSON_SET(params, '$.invalid', ?, '$.invalidReasons', CAST(? AS JSON))
     WHERE id=?`,
    [generated, inserted, duplicate, status, invalid, JSON.stringify(invalidReasons), jobId]
  );
  return { subject, before, approved: current, target, generated, inserted, duplicate, invalid, invalidReasons, status };
}

async function main() {
  const conn = await mysql.createConnection(config);
  const banks = await loadQuestionBankFiles();
  await upsertSubjectsTemplatesMaterials(conn, banks);
  const results = [];
  for (const bank of banks) results.push(await generateSubject(conn, bank.subject, TARGET_PER_SUBJECT));
  const [summary] = await conn.execute(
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
  await conn.end();
  console.log(JSON.stringify({ ok: true, targetPerSubject: TARGET_PER_SUBJECT, results, summary }, null, 2));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
