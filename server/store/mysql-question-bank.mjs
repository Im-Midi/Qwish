// server/store/mysql-question-bank.mjs
//
// v1.4 题库 MySQL 适配层（陆衡 / A3）
//
// 重要：本文件**仅是 module**，v1.3.x 不会被 game-logic.mjs / index.mjs 自动调用。
//      仅由 server/scripts/migrate-question-bank-to-mysql.mjs 一次性脚本调用，
//      用于把 server/data/question-bank/*.json 灌入 MySQL，作为 v1.4 灰度的前置准备。
//
// 配套 ADR：docs/ADR-v1.4-question-bank-mysql-migration-2026-05-24.md
//
// 表结构（4 张新表，与现有 questions / question_subjects 划清职责）：
//   - question_bank_subjects   学科
//   - question_bank_templates  题型模板
//   - question_bank_words      素材池（payload JSON 列）
//   - knowledge_graph_points   知识图谱
//
// 不动 index.mjs / game-logic.mjs / question-bank/*.json，
// v1.4.0 才会接入双读 / 双写。

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, basename, extname } from 'node:path';

// ============================================================
// 0. DDL（嵌入式，避免单独 .sql 文件）
// ============================================================
export const SCHEMA_DDL = [
  `CREATE TABLE IF NOT EXISTS question_bank_subjects (
     id INT PRIMARY KEY AUTO_INCREMENT,
     code VARCHAR(32) NOT NULL UNIQUE,
     name_zh VARCHAR(64) NOT NULL,
     sort_order INT DEFAULT 0,
     is_enabled BOOLEAN DEFAULT TRUE,
     created_at DATETIME DEFAULT CURRENT_TIMESTAMP
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS question_bank_templates (
     id INT PRIMARY KEY AUTO_INCREMENT,
     subject_id INT NOT NULL,
     template_id VARCHAR(128) NOT NULL,
     kind VARCHAR(64) NOT NULL,
     min_grade INT NOT NULL,
     difficulty VARCHAR(16),
     knowledge_point VARCHAR(128),
     is_enabled BOOLEAN DEFAULT TRUE,
     created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
     UNIQUE KEY uniq_subject_template (subject_id, template_id),
     INDEX idx_kind (kind),
     INDEX idx_knowledge_point (knowledge_point),
     FOREIGN KEY (subject_id) REFERENCES question_bank_subjects(id)
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS question_bank_words (
     id INT PRIMARY KEY AUTO_INCREMENT,
     subject_id INT NOT NULL,
     kind VARCHAR(64),
     payload JSON NOT NULL,
     source VARCHAR(32) DEFAULT 'manual',
     created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
     INDEX idx_subject_kind (subject_id, kind),
     FOREIGN KEY (subject_id) REFERENCES question_bank_subjects(id)
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

  `CREATE TABLE IF NOT EXISTS knowledge_graph_points (
     id INT PRIMARY KEY AUTO_INCREMENT,
     point_id VARCHAR(128) NOT NULL UNIQUE,
     subject_code VARCHAR(32),
     chapter VARCHAR(64),
     title VARCHAR(128),
     min_grade INT,
     prerequisites JSON,
     sort_order INT DEFAULT 0
   ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
];

const SUBJECT_NAME_ZH = {
  math: '数学',
  chinese: '语文',
  english: '英语',
  science: '科学',
  logic: '逻辑',
  history: '历史',
  geography: '地理',
};

const SUBJECT_SORT_ORDER = {
  math: 1,
  chinese: 2,
  english: 3,
  science: 4,
  logic: 5,
  history: 6,
  geography: 7,
};

// ============================================================
// 1. 建表
// ============================================================
export async function ensureSchema(mysqlConn) {
  for (const ddl of SCHEMA_DDL) {
    await mysqlConn.execute(ddl);
  }
}

// ============================================================
// 2. 学科 upsert
// ============================================================
async function upsertSubject(mysqlConn, code) {
  const nameZh = SUBJECT_NAME_ZH[code] || code;
  const sortOrder = SUBJECT_SORT_ORDER[code] || 99;
  await mysqlConn.execute(
    `INSERT INTO question_bank_subjects (code, name_zh, sort_order, is_enabled)
       VALUES (?, ?, ?, TRUE)
       ON DUPLICATE KEY UPDATE name_zh=VALUES(name_zh), sort_order=VALUES(sort_order)`,
    [code, nameZh, sortOrder]
  );
  const [rows] = await mysqlConn.execute(
    `SELECT id FROM question_bank_subjects WHERE code=? LIMIT 1`,
    [code]
  );
  return rows[0] ? Number(rows[0].id) : null;
}

// ============================================================
// 3. 模板 upsert
// ============================================================
export async function upsertTemplate(
  mysqlConn,
  subjectCode,
  templateId,
  kind,
  minGrade,
  difficulty,
  knowledgePoint
) {
  const subjectId = await upsertSubject(mysqlConn, subjectCode);
  if (!subjectId) throw new Error(`upsertTemplate: subject ${subjectCode} not found`);
  await mysqlConn.execute(
    `INSERT INTO question_bank_templates
       (subject_id, template_id, kind, min_grade, difficulty, knowledge_point, is_enabled)
       VALUES (?, ?, ?, ?, ?, ?, TRUE)
       ON DUPLICATE KEY UPDATE
         kind=VALUES(kind),
         min_grade=VALUES(min_grade),
         difficulty=VALUES(difficulty),
         knowledge_point=VALUES(knowledge_point)`,
    [
      subjectId,
      String(templateId),
      String(kind || ''),
      Number(minGrade || 1),
      difficulty ? String(difficulty) : null,
      knowledgePoint ? String(knowledgePoint) : null,
    ]
  );
}

// ============================================================
// 4. word upsert（payload JSON 列）
// ============================================================
export async function upsertWord(mysqlConn, subjectCode, kind, payload, source = 'manual') {
  const subjectId = await upsertSubject(mysqlConn, subjectCode);
  if (!subjectId) throw new Error(`upsertWord: subject ${subjectCode} not found`);
  const json = typeof payload === 'string' ? payload : JSON.stringify(payload);
  await mysqlConn.execute(
    `INSERT INTO question_bank_words (subject_id, kind, payload, source)
       VALUES (?, ?, CAST(? AS JSON), ?)`,
    [subjectId, kind ? String(kind) : null, json, String(source || 'manual')]
  );
}

// ============================================================
// 5. 一次性迁移：JSON → MySQL
// ============================================================
export async function migrateQuestionBankFromJson(mysqlConn, jsonDir) {
  if (!existsSync(jsonDir)) {
    throw new Error(`migrateQuestionBankFromJson: dir not found ${jsonDir}`);
  }
  await ensureSchema(mysqlConn);

  const stats = {};
  const files = readdirSync(jsonDir).filter(f => extname(f) === '.json');

  for (const file of files) {
    const subjectCode = basename(file, '.json');
    if (!SUBJECT_NAME_ZH[subjectCode]) {
      // 跳过非学科 JSON（如未来加 _meta.json）
      continue;
    }
    const fullPath = join(jsonDir, file);
    let data;
    try {
      data = JSON.parse(readFileSync(fullPath, 'utf8'));
    } catch (err) {
      console.error(`[migrate] parse fail ${file}: ${err.message}`);
      continue;
    }
    const templates = Array.isArray(data.templates) ? data.templates : [];
    const words = Array.isArray(data.words) ? data.words : [];

    let tplCount = 0;
    for (const tpl of templates) {
      if (!tpl || !tpl.id) continue;
      await upsertTemplate(
        mysqlConn,
        subjectCode,
        tpl.id,
        tpl.kind || '',
        tpl.minGrade || 1,
        tpl.difficulty || null,
        tpl.knowledgePoint || tpl.knowledge_point || null
      );
      tplCount += 1;
    }

    // words 用 INSERT IGNORE 语义（这里没有自然唯一键，所以用"清空 + 重灌"或"追加"，
    // 迁移期采取追加 + source='import' 标记，方便后续去重）
    let wordCount = 0;
    for (const word of words) {
      if (!word) continue;
      try {
        await upsertWord(
          mysqlConn,
          subjectCode,
          word.kind || null,
          word,
          'import'
        );
        wordCount += 1;
      } catch (err) {
        console.error(`[migrate] word fail ${subjectCode}: ${err.message}`);
      }
    }

    stats[subjectCode] = { templates: tplCount, words: wordCount };
    console.log(`[migrate] ${subjectCode}: ${tplCount} templates, ${wordCount} words inserted`);
  }

  return stats;
}

// ============================================================
// 6. 读：load 单学科（结构等价 JSON）
// ============================================================
export async function loadQuestionBankSubjectFromMysql(mysqlConn, subjectCode) {
  const [subjRows] = await mysqlConn.execute(
    `SELECT id FROM question_bank_subjects WHERE code=? AND is_enabled=TRUE LIMIT 1`,
    [subjectCode]
  );
  if (!subjRows[0]) return { subject: subjectCode, templates: [], words: [] };
  const subjectId = Number(subjRows[0].id);

  const [tplRows] = await mysqlConn.execute(
    `SELECT template_id AS id, kind, min_grade AS minGrade,
            difficulty, knowledge_point AS knowledgePoint
       FROM question_bank_templates
      WHERE subject_id=? AND is_enabled=TRUE
      ORDER BY id`,
    [subjectId]
  );

  const [wordRows] = await mysqlConn.execute(
    `SELECT kind, payload
       FROM question_bank_words
      WHERE subject_id=?
      ORDER BY id`,
    [subjectId]
  );

  const templates = tplRows.map(r => {
    const tpl = {
      id: r.id,
      kind: r.kind,
      minGrade: Number(r.minGrade || 1),
    };
    if (r.difficulty) tpl.difficulty = r.difficulty;
    if (r.knowledgePoint) tpl.knowledgePoint = r.knowledgePoint;
    return tpl;
  });

  const words = wordRows.map(r => {
    const payload = typeof r.payload === 'string' ? JSON.parse(r.payload) : r.payload;
    // payload 已经是完整 word 对象（含 kind），直接返回
    return payload;
  });

  return { subject: subjectCode, templates, words };
}

// ============================================================
// 7. 知识图谱：JSON → MySQL
// ============================================================
export async function migrateKnowledgeGraphFromJson(mysqlConn, jsonPath) {
  if (!existsSync(jsonPath)) {
    throw new Error(`migrateKnowledgeGraphFromJson: file not found ${jsonPath}`);
  }
  await ensureSchema(mysqlConn);

  const data = JSON.parse(readFileSync(jsonPath, 'utf8'));
  const subjects = data.subjects || {};
  let count = 0;
  let order = 0;

  for (const [subjectCode, subjectNode] of Object.entries(subjects)) {
    const chapters = subjectNode.chapters || {};
    for (const [chapterCode, chapterNode] of Object.entries(chapters)) {
      const points = chapterNode.points || {};
      for (const [pointCode, pointNode] of Object.entries(points)) {
        const pointId = `${subjectCode}.${chapterCode}.${pointCode}`;
        order += 1;
        await mysqlConn.execute(
          `INSERT INTO knowledge_graph_points
             (point_id, subject_code, chapter, title, min_grade, prerequisites, sort_order)
             VALUES (?, ?, ?, ?, ?, CAST(? AS JSON), ?)
             ON DUPLICATE KEY UPDATE
               subject_code=VALUES(subject_code),
               chapter=VALUES(chapter),
               title=VALUES(title),
               min_grade=VALUES(min_grade),
               prerequisites=VALUES(prerequisites),
               sort_order=VALUES(sort_order)`,
          [
            pointId,
            subjectCode,
            chapterCode,
            String(pointNode.title || pointCode),
            Number(pointNode.minGrade || 1),
            JSON.stringify(pointNode.prerequisites || []),
            order,
          ]
        );
        count += 1;
      }
    }
  }
  console.log(`[migrate] knowledge graph: ${count} points inserted`);
  return { count };
}

// ============================================================
// 8. 读：knowledge graph（重组成 JSON 等价结构）
// ============================================================
export async function loadKnowledgeGraphFromMysql(mysqlConn) {
  const [rows] = await mysqlConn.execute(
    `SELECT point_id, subject_code, chapter, title, min_grade, prerequisites
       FROM knowledge_graph_points
      ORDER BY sort_order, id`
  );

  const out = { version: 1, subjects: {} };
  for (const r of rows) {
    const subjectCode = r.subject_code;
    const chapter = r.chapter;
    // point_id = subject.chapter.pointCode（pointCode 可能含 .）
    const prefix = `${subjectCode}.${chapter}.`;
    const pointCode = r.point_id.startsWith(prefix) ? r.point_id.slice(prefix.length) : r.point_id;
    if (!out.subjects[subjectCode]) {
      out.subjects[subjectCode] = { title: subjectCode, chapters: {} };
    }
    if (!out.subjects[subjectCode].chapters[chapter]) {
      out.subjects[subjectCode].chapters[chapter] = { title: chapter, points: {} };
    }
    const prereq = typeof r.prerequisites === 'string'
      ? JSON.parse(r.prerequisites || '[]')
      : (r.prerequisites || []);
    out.subjects[subjectCode].chapters[chapter].points[pointCode] = {
      title: r.title,
      minGrade: Number(r.min_grade || 1),
      prerequisites: prereq,
    };
  }
  return out;
}
