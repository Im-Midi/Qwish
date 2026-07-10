// scripts/cutover-question-bank-mysql.mjs
//
// v1.3.46 陆衡 A-P1-1（题库 MySQL cutover 轻量版）：
// 只把 server/data/question-bank/*.json 的 templates + words 上传到 MySQL
// （question_templates / question_materials），不生成 questions 表的具体题。
//
// 与 scripts/migrate-question-bank-mysql.mjs 的区别：
//   - migrate-question-bank-mysql.mjs：upsert subjects/templates/materials + 调 factory 生成 1000 题/学科 灌入 questions 表（耗时 5-10 分钟）
//   - 本脚本：只 upsert subjects/templates/materials（< 5 秒），让 server/index.mjs 的
//     mysqlQuestionBankGenerate（DB 模板 + factory 实时生成）能立刻工作。
//
// 用法：
//   npm run mysql:cutover:question-bank
//
// 之后 buildQuestionSet 在 DATA_STORE=mysql 下会按以下顺序：
//   1) mysqlQuestionSet（questions 表已存题）
//   2) mysqlQuestionBankGenerate（DB 模板 + factory 实时生成）—— 本脚本启用的链路
//   3) generateQuestionSet（JSON dev fallback）

import 'dotenv/config';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import mysql from 'mysql2/promise';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const QUESTION_BANK_DIR = process.env.PET_PARADISE_QUESTION_BANK_DIR || path.join(ROOT, 'server/data/question-bank');
const TARGET_PER_SUBJECT = Number(process.env.QUESTION_TARGET_PER_SUBJECT || 1000);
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

async function loadBanks() {
  const files = (await readdir(QUESTION_BANK_DIR)).filter(f => f.endsWith('.json')).sort();
  const banks = [];
  for (const file of files) {
    const data = JSON.parse(await readFile(path.join(QUESTION_BANK_DIR, file), 'utf8'));
    if (data?.subject) banks.push(data);
  }
  return banks;
}

async function main() {
  const start = Date.now();
  console.log(`[cutover] config: host=${config.host} db=${config.database} user=${config.user}`);
  const conn = await mysql.createConnection(config);
  const banks = await loadBanks();
  const stats = [];
  for (const [idx, bank] of banks.entries()) {
    await conn.execute(
      `INSERT INTO question_subjects (subject, display_name, target_approved_count, sort_order)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE display_name=VALUES(display_name), target_approved_count=VALUES(target_approved_count), sort_order=VALUES(sort_order)`,
      [bank.subject, subjectNames[bank.subject] || bank.subject, TARGET_PER_SUBJECT, idx]
    );
    let tpl = 0, mat = 0;
    for (const t of bank.templates || []) {
      await conn.execute(
        `INSERT INTO question_templates (subject, template_key, kind, min_grade, enabled, config)
         VALUES (?, ?, ?, ?, ?, CAST(? AS JSON))
         ON DUPLICATE KEY UPDATE kind=VALUES(kind), min_grade=VALUES(min_grade), enabled=VALUES(enabled), config=VALUES(config)`,
        [bank.subject, t.id, t.kind || t.id, Number(t.minGrade || 1), t.enabled !== false, JSON.stringify(t)]
      );
      tpl += 1;
    }
    for (const w of bank.words || []) {
      const hash = sha(stable(w));
      await conn.execute(
        `INSERT INTO question_materials (subject, material_hash, payload, source, enabled)
         VALUES (?, ?, CAST(? AS JSON), 'json-seed', TRUE)
         ON DUPLICATE KEY UPDATE payload=VALUES(payload), source=VALUES(source), enabled=TRUE`,
        [bank.subject, hash, JSON.stringify(w)]
      );
      mat += 1;
    }
    stats.push({ subject: bank.subject, templates: tpl, materials: mat });
    console.log(`[cutover] ${bank.subject}: templates=${tpl} materials=${mat}`);
  }
  await conn.end();
  console.log(`[cutover] done in ${((Date.now() - start) / 1000).toFixed(1)}s`);
  console.log(JSON.stringify({ ok: true, stats }, null, 2));
}

main().catch(err => { console.error(err); process.exit(1); });
