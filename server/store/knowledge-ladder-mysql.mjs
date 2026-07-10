// server/store/knowledge-ladder-mysql.mjs
//
// v1.3.10 知识天梯 DeepSeek 题库 MySQL 适配层（陆衡 / 2026-05-24）
//
// 背景：
//   - v1.3.x DeepSeek 出题入 JSON store（db.knowledgeLadderQuestions[]）已 work
//   - NG 强调"以后还要用"，DATA_STORE=mysql 模式必须有专门表持久化
//   - 与 v1.4 question_bank_* 系列表划清职责：本表 schema 简单（4 选 1 固定结构），
//     专门承接 DeepSeek 出的天梯题，不复用 question_bank_templates/words
//
// ===== 表结构 =====
//   knowledge_ladder_questions
//     id            PK (kl-<ts>-<rand>)
//     subject       数学/语文/...
//     grade         年级 1-12
//     age           年龄 6-18
//     difficulty    难度 1-5
//     question      题面
//     choices       4 选项 (JSON)
//     answer        'A'|'B'|'C'|'D'
//     explanation   解析
//     source        deepseek | stub | manual
//     hidden        软删除
//     user_id       请求来源用户（可选追踪）
//     created_at
//
// ===== 双写策略 =====
//   knowledge-ladder.mjs /next handler 入库 JSON 后，DATA_STORE=mysql 模式追加一次
//   insertKnowledgeLadderQuestion，失败不阻塞（warn 日志）。
//
// ===== 连接策略 =====
//   不在 helper 内自建 pool。由调用方传入 mysql conn 对象（mysql2/promise）。
//   knowledge-ladder.mjs 双写处会就近 createConnection + end（出题非高频，开销可接受）。

// ============================================================
// 0. DDL（单表，嵌入式）
//   v1.3.45 陆衡：加 status ENUM 字段（admin AI 题审核），默认 'pending'
// ============================================================
export const SCHEMA_DDL = `CREATE TABLE IF NOT EXISTS knowledge_ladder_questions (
  id VARCHAR(64) PRIMARY KEY,
  subject VARCHAR(32) NOT NULL,
  grade TINYINT,
  age TINYINT,
  difficulty TINYINT NOT NULL,
  question TEXT NOT NULL,
  choices JSON NOT NULL,
  answer CHAR(1) NOT NULL,
  explanation TEXT,
  source VARCHAR(16) NOT NULL DEFAULT 'deepseek',
  hidden TINYINT(1) NOT NULL DEFAULT 0,
  user_id INT,
  status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_subject_age_diff (subject, age, difficulty),
  INDEX idx_source_created (source, created_at),
  INDEX idx_hidden_created (hidden, created_at),
  INDEX idx_status_created (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

// v1.3.45 陆衡：模块级 flag 缓存 status 列缺失状态（第 11 坑 ER_BAD_FIELD_ERROR fallback 标准做法）
// 已存在的旧表 ALTER 失败 / 老节点未 ensureSchema → 缓存 + 走 fallback INSERT（无 status），不污染 log
let _statusColumnMissing = false;
let _statusColumnWarnedOnce = false;

function warnStatusColumnMissingOnce() {
  if (_statusColumnWarnedOnce) return;
  _statusColumnWarnedOnce = true;
  console.warn('[kl-mysql] knowledge_ladder_questions.status column missing - falling back to no-status mode. Run `npm run mysql:setup` (or ALTER TABLE knowledge_ladder_questions ADD COLUMN status ENUM(\'pending\',\'approved\',\'rejected\') NOT NULL DEFAULT \'pending\') to enable AI question audit tab.');
}

export function isStatusColumnMissing() {
  return _statusColumnMissing;
}

// ============================================================
// 1. 建表 + ALTER 兼容
// ============================================================
export async function ensureSchema(conn) {
  if (!conn || typeof conn.execute !== 'function') {
    throw new Error('ensureSchema: invalid mysql conn (need mysql2/promise)');
  }
  await conn.execute(SCHEMA_DDL);
  // v1.3.45 陆衡：兼容已存在的旧表（v1.3.10~v1.3.44 没有 status 列）
  // MySQL 5.7 / 8.0 都不支持 ADD COLUMN IF NOT EXISTS（8.0.29+ 才支持），用 try/catch ER_DUP_FIELDNAME
  try {
    await conn.execute(
      `ALTER TABLE knowledge_ladder_questions
         ADD COLUMN status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending'`
    );
    console.log('[kl-mysql] ALTER TABLE: added status column to knowledge_ladder_questions');
    _statusColumnMissing = false;
  } catch (e) {
    if (e && e.code === 'ER_DUP_FIELDNAME') {
      // 列已存在，正常
      _statusColumnMissing = false;
    } else {
      console.warn('[kl-mysql] ALTER add status column failed (will fallback to no-status mode):', e.message);
      _statusColumnMissing = true;
    }
  }
  // 顺便加 status 索引（如果列存在但索引不存在）
  if (!_statusColumnMissing) {
    try {
      await conn.execute(
        `ALTER TABLE knowledge_ladder_questions ADD INDEX idx_status_created (status, created_at)`
      );
    } catch (e) {
      // ER_DUP_KEYNAME 正常
      if (e && e.code !== 'ER_DUP_KEYNAME') {
        // 静默吞，索引不是关键
      }
    }
  }
}

// ============================================================
// 2. 工具：record 规范化（防御 choices 不是数组等）
// ============================================================
function normalizeRecord(record) {
  if (!record || typeof record !== 'object') {
    throw new Error('insertKnowledgeLadderQuestion: record must be object');
  }
  const id = String(record.id || '').trim();
  if (!id) throw new Error('insertKnowledgeLadderQuestion: missing id');

  const subject = String(record.subject || '').trim();
  if (!subject) throw new Error('insertKnowledgeLadderQuestion: missing subject');

  const question = String(record.question || '').trim();
  if (!question) throw new Error('insertKnowledgeLadderQuestion: missing question');

  let choices = record.choices;
  if (!Array.isArray(choices)) {
    throw new Error('insertKnowledgeLadderQuestion: choices must be array');
  }
  choices = choices.map(c => String(c));

  const answer = String(record.answer || '').trim().toUpperCase();
  if (!['A', 'B', 'C', 'D'].includes(answer)) {
    throw new Error(`insertKnowledgeLadderQuestion: invalid answer ${record.answer}`);
  }

  const difficulty = Math.max(1, Math.min(5, Number(record.difficulty) || 1));
  const gradeRaw = Number(record.grade);
  const grade = Number.isFinite(gradeRaw) && gradeRaw > 0 ? Math.max(1, Math.min(12, Math.round(gradeRaw))) : null;
  const ageRaw = Number(record.age);
  const age = Number.isFinite(ageRaw) && ageRaw > 0 ? Math.max(6, Math.min(18, Math.round(ageRaw))) : null;

  const source = String(record.source || 'deepseek').trim().toLowerCase();
  const hidden = record.hidden ? 1 : 0;
  const explanation = String(record.explanation || '');
  const userId = Number.isFinite(Number(record.userId)) && Number(record.userId) > 0
    ? Number(record.userId) : null;

  // v1.3.45 陆衡：status 字段默认 'pending'（admin AI 审核）
  const rawStatus = String(record.status || 'pending').trim().toLowerCase();
  const status = ['pending', 'approved', 'rejected'].includes(rawStatus) ? rawStatus : 'pending';

  return { id, subject, grade, age, difficulty, question, choices, answer, explanation, source, hidden, userId, status };
}

// ============================================================
// 3. 单条插入
// ============================================================
export async function insertKnowledgeLadderQuestion(conn, record) {
  if (!conn || typeof conn.execute !== 'function') {
    throw new Error('insertKnowledgeLadderQuestion: invalid mysql conn');
  }
  const r = normalizeRecord(record);
  // 张策 PM 第 33 轮（NG: 数据库甄别重复，不要重复入库）：
  // 按 (subject, question 文本归一化) 查重，命中已有则不插入
  const normalizedQuestion = String(r.question || '').replace(/\s+/g, '').trim();
  if (normalizedQuestion) {
    const [dup] = await conn.execute(
      `SELECT id FROM knowledge_ladder_questions
       WHERE subject = ? AND REPLACE(REPLACE(REPLACE(question, ' ', ''), '\\n', ''), '\\t', '') = ?
       AND hidden = 0 LIMIT 1`,
      [r.subject, normalizedQuestion]
    );
    if (dup && dup.length) {
      console.log('[kl-mysql] dedupe: 已有同题，跳过插入', { existing: dup[0].id, attempted: r.id, subject: r.subject });
      return { id: dup[0].id, deduped: true };
    }
  }
  // v1.3.45 陆衡：带 status INSERT，遇 ER_BAD_FIELD_ERROR（旧表无 status 列）走 fallback
  const baseValues = [
    r.id, r.subject, r.grade, r.age, r.difficulty,
    r.question, JSON.stringify(r.choices), r.answer, r.explanation,
    r.source, r.hidden, r.userId,
  ];
  if (!_statusColumnMissing) {
    try {
      await conn.execute(
        `INSERT INTO knowledge_ladder_questions
           (id, subject, grade, age, difficulty, question, choices, answer, explanation, source, hidden, user_id, status)
           VALUES (?, ?, ?, ?, ?, ?, CAST(? AS JSON), ?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             question=VALUES(question),
             choices=VALUES(choices),
             answer=VALUES(answer),
             explanation=VALUES(explanation),
             source=VALUES(source),
             hidden=VALUES(hidden),
             status=VALUES(status)`,
        [...baseValues, r.status]
      );
      return { id: r.id };
    } catch (err) {
      if (err && err.code === 'ER_BAD_FIELD_ERROR' && /\bstatus\b/i.test(err.sqlMessage || '')) {
        _statusColumnMissing = true;
        warnStatusColumnMissingOnce();
        // 落到下方 fallback
      } else {
        throw err;
      }
    }
  }
  // Fallback：旧表无 status 列（向后兼容 v1.3.10~v1.3.44 schema）
  await conn.execute(
    `INSERT INTO knowledge_ladder_questions
       (id, subject, grade, age, difficulty, question, choices, answer, explanation, source, hidden, user_id)
       VALUES (?, ?, ?, ?, ?, ?, CAST(? AS JSON), ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         question=VALUES(question),
         choices=VALUES(choices),
         answer=VALUES(answer),
         explanation=VALUES(explanation),
         source=VALUES(source),
         hidden=VALUES(hidden)`,
    baseValues
  );
  return { id: r.id };
}

// 张策 PM 第 33 轮：清理已存在的重复题（NG: 删除重复的数据）
export async function dedupeKnowledgeLadderQuestions(conn) {
  if (!conn || typeof conn.execute !== 'function') {
    throw new Error('dedupeKnowledgeLadderQuestions: invalid mysql conn');
  }
  // 按 (subject + 归一化 question) 找重复组，保留 created_at 最早的（最先入库的），其余硬删（丢弃，不保存，不可恢复）
  const [groups] = await conn.execute(
    `SELECT subject, REPLACE(REPLACE(REPLACE(question, ' ', ''), '\\n', ''), '\\t', '') AS norm_q,
            COUNT(*) AS cnt, GROUP_CONCAT(id ORDER BY created_at ASC) AS ids
     FROM knowledge_ladder_questions
     WHERE hidden = 0
     GROUP BY subject, norm_q
     HAVING cnt > 1`
  );
  let softDeleted = 0; // NG 2026-06-03：语义改为"硬删条数"，字段名保留向后兼容调用方
  for (const g of groups) {
    const ids = String(g.ids).split(',');
    const toKeep = ids[0];  // 最早一条保留
    const toDelete = ids.slice(1); // 其余硬删 DELETE
    if (toDelete.length) {
      const placeholders = toDelete.map(() => '?').join(',');
      const [result] = await conn.execute(
        `DELETE FROM knowledge_ladder_questions WHERE id IN (${placeholders})`,
        toDelete
      );
      softDeleted += Number(result?.affectedRows || 0);
    }
  }
  return { duplicateGroups: groups.length, softDeleted };
}

// ============================================================
// 4. 查询单条（缓存抽题用）
//    传 excludeIds 跳过用户已答；按 subject + age 段 + difficulty 命中
// ============================================================
export async function findKnowledgeLadderQuestion(conn, opts = {}) {
  if (!conn || typeof conn.execute !== 'function') {
    throw new Error('findKnowledgeLadderQuestion: invalid mysql conn');
  }
  const subject = opts.subject ? String(opts.subject) : null;
  const difficulty = Number.isFinite(Number(opts.difficulty)) ? Math.max(1, Math.min(5, Number(opts.difficulty))) : null;
  const age = Number.isFinite(Number(opts.age)) ? Math.max(6, Math.min(18, Number(opts.age))) : null;
  const grade = Number.isFinite(Number(opts.grade)) ? Math.max(1, Math.min(12, Number(opts.grade))) : null;
  const excludeIds = Array.isArray(opts.excludeIds) ? opts.excludeIds.filter(x => typeof x === 'string' && x).slice(0, 500) : [];
  const limit = Math.max(1, Math.min(50, Number(opts.limit) || 1));

  // 年龄段（与 knowledge-ladder.mjs 同口径）
  const ageBucket = a => a <= 8 ? 0 : a <= 11 ? 1 : a <= 14 ? 2 : 3;
  let ageMin = null, ageMax = null;
  if (age != null) {
    const b = ageBucket(age);
    [ageMin, ageMax] = b === 0 ? [6, 8] : b === 1 ? [9, 11] : b === 2 ? [12, 14] : [15, 18];
  }

  const where = ['hidden = 0'];
  const params = [];
  if (subject) { where.push('subject = ?'); params.push(subject); }
  if (difficulty != null) { where.push('difficulty = ?'); params.push(difficulty); }
  if (ageMin != null) {
    // 命中条件：题 age 在段内；或题没填 age 但 grade 推出来的 age 在段内
    where.push('((age IS NOT NULL AND age BETWEEN ? AND ?) OR (age IS NULL AND grade IS NOT NULL AND (7 + grade) BETWEEN ? AND ?))');
    params.push(ageMin, ageMax, ageMin, ageMax);
  } else if (grade != null) {
    where.push('grade = ?'); params.push(grade);
  }
  if (excludeIds.length > 0) {
    where.push(`id NOT IN (${excludeIds.map(() => '?').join(',')})`);
    params.push(...excludeIds);
  }

  const sql = `SELECT id, subject, grade, age, difficulty, question, choices, answer, explanation, source, created_at
                 FROM knowledge_ladder_questions
                WHERE ${where.join(' AND ')}
                ORDER BY RAND()
                LIMIT ${limit}`;
  const [rows] = await conn.execute(sql, params);
  if (!rows || rows.length === 0) return null;
  // limit=1 时返回单条，>1 返回数组
  const mapped = rows.map(row => ({
    id: row.id,
    subject: row.subject,
    grade: row.grade == null ? null : Number(row.grade),
    age: row.age == null ? null : Number(row.age),
    difficulty: Number(row.difficulty),
    question: row.question,
    choices: typeof row.choices === 'string' ? JSON.parse(row.choices) : row.choices,
    answer: row.answer,
    explanation: row.explanation || '',
    source: row.source,
    createdAt: row.created_at,
  }));
  return limit === 1 ? mapped[0] : mapped;
}

// ============================================================
// 5. 分页列表（admin 后台用）
// ============================================================
export async function listKnowledgeLadderQuestions(conn, opts = {}) {
  if (!conn || typeof conn.execute !== 'function') {
    throw new Error('listKnowledgeLadderQuestions: invalid mysql conn');
  }
  const page = Math.max(1, Number(opts.page) || 1);
  const pageSize = Math.max(1, Math.min(200, Number(opts.pageSize) || 50));
  const subject = opts.subject ? String(opts.subject) : null;
  const source = opts.source ? String(opts.source) : null;
  const includeHidden = !!opts.includeHidden;

  const where = [];
  const params = [];
  if (!includeHidden) where.push('hidden = 0');
  if (subject) { where.push('subject = ?'); params.push(subject); }
  if (source) { where.push('source = ?'); params.push(source); }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  // total
  const [cntRows] = await conn.execute(
    `SELECT COUNT(*) AS total FROM knowledge_ladder_questions ${whereSql}`,
    params
  );
  const total = Number(cntRows?.[0]?.total || 0);

  const offset = (page - 1) * pageSize;
  // LIMIT/OFFSET 用插值（pageSize/offset 已是受控正整数）；mysql2 prepared 对 LIMIT 占位有版本差异
  const [rows] = await conn.execute(
    `SELECT id, subject, grade, age, difficulty, question, choices, answer, explanation,
            source, hidden, user_id, created_at
       FROM knowledge_ladder_questions
       ${whereSql}
       ORDER BY created_at DESC, id DESC
       LIMIT ${pageSize} OFFSET ${offset}`,
    params
  );

  const questions = rows.map(row => ({
    id: row.id,
    subject: row.subject,
    grade: row.grade == null ? null : Number(row.grade),
    age: row.age == null ? null : Number(row.age),
    difficulty: Number(row.difficulty),
    question: row.question,
    choices: typeof row.choices === 'string' ? JSON.parse(row.choices) : row.choices,
    answer: row.answer,
    explanation: row.explanation || '',
    source: row.source,
    hidden: !!row.hidden,
    userId: row.user_id == null ? null : Number(row.user_id),
    createdAt: row.created_at,
  }));
  return { total, page, pageSize, questions };
}

// ============================================================
// 5.4 查询某用户某 subject 最近 N 题题面（沈喆 v1.3.40 - 避重 prompt 注入）
//     按该用户答过的题面（answeredQuestionIds + subject 过滤）取最近 N 条 question 文本；
//     若 user_id 维度数据稀薄，退化到该 subject 全局最近 N 条
// ============================================================
export async function listRecentQuestionTextsLadderMysql(conn, opts = {}) {
  if (!conn || typeof conn.execute !== 'function') return [];
  const subject = String(opts.subject || '').trim();
  if (!subject) return [];
  const limit = Math.max(1, Math.min(50, Number(opts.limit) || 10));
  const userId = Number.isFinite(Number(opts.userId)) && Number(opts.userId) > 0 ? Number(opts.userId) : null;
  const answeredIds = Array.isArray(opts.answeredIds)
    ? opts.answeredIds.filter(x => typeof x === 'string' && x).slice(0, 500)
    : [];

  // 优先：用户答过且 subject 匹配 → 最近 N 条题面
  if (answeredIds.length > 0) {
    try {
      const placeholders = answeredIds.map(() => '?').join(',');
      const [rows] = await conn.execute(
        `SELECT id, question FROM knowledge_ladder_questions
         WHERE subject = ? AND hidden = 0 AND id IN (${placeholders})
         ORDER BY created_at DESC
         LIMIT ${limit}`,
        [subject, ...answeredIds]
      );
      if (rows && rows.length) {
        return rows.map(r => String(r.question || '').trim()).filter(Boolean);
      }
    } catch (e) {
      console.warn('[kl-mysql] listRecentByAnswered failed:', e.message);
    }
  }

  // 退化：user_id 维度查最近答过题
  if (userId != null) {
    try {
      const [rows] = await conn.execute(
        `SELECT question FROM knowledge_ladder_questions
         WHERE subject = ? AND hidden = 0 AND user_id = ?
         ORDER BY created_at DESC LIMIT ${limit}`,
        [subject, userId]
      );
      if (rows && rows.length) {
        return rows.map(r => String(r.question || '').trim()).filter(Boolean);
      }
    } catch (e) {
      console.warn('[kl-mysql] listRecentByUserId failed:', e.message);
    }
  }

  // 最终退化：该 subject 全局最近 N 条
  try {
    const [rows] = await conn.execute(
      `SELECT question FROM knowledge_ladder_questions
       WHERE subject = ? AND hidden = 0
       ORDER BY created_at DESC LIMIT ${limit}`,
      [subject]
    );
    return (rows || []).map(r => String(r.question || '').trim()).filter(Boolean);
  } catch (e) {
    console.warn('[kl-mysql] listRecentGlobal failed:', e.message);
    return [];
  }
}

// ============================================================
// 5.6 查"该用户在该 subject 尚未答过"的题（强制 retry 失败兜底）
// ============================================================
export async function findUnansweredLadderMysql(conn, opts = {}) {
  if (!conn || typeof conn.execute !== 'function') return null;
  const subject = String(opts.subject || '').trim();
  if (!subject) return null;
  const answeredIds = Array.isArray(opts.answeredIds)
    ? opts.answeredIds.filter(x => typeof x === 'string' && x).slice(0, 500)
    : [];
  const difficulty = Number.isFinite(Number(opts.difficulty)) ? Math.max(1, Math.min(5, Number(opts.difficulty))) : null;

  const where = ['subject = ?', 'hidden = 0'];
  const params = [subject];
  if (difficulty != null) { where.push('difficulty = ?'); params.push(difficulty); }
  if (answeredIds.length > 0) {
    where.push(`id NOT IN (${answeredIds.map(() => '?').join(',')})`);
    params.push(...answeredIds);
  }

  try {
    const [rows] = await conn.execute(
      `SELECT id, subject, grade, age, difficulty, question, choices, answer, explanation, source
         FROM knowledge_ladder_questions
        WHERE ${where.join(' AND ')}
        ORDER BY RAND()
        LIMIT 1`,
      params
    );
    if (!rows || !rows.length) return null;
    const r = rows[0];
    let choices = r.choices;
    if (typeof choices === 'string') { try { choices = JSON.parse(choices); } catch { choices = []; } }
    if (!Array.isArray(choices)) choices = [];
    return {
      id: r.id,
      subject: r.subject,
      grade: r.grade,
      age: r.age,
      difficulty: r.difficulty,
      question: r.question,
      choices,
      answer: r.answer,
      explanation: r.explanation || '',
      source: r.source,
    };
  } catch (e) {
    console.warn('[kl-mysql] findUnansweredLadderMysql failed:', e.message);
    return null;
  }
}

// ============================================================
// 5.5 按 id 直接查（张策 PM 第 22 轮 - /answer endpoint 需要）
//
// v1.3.53 沈喆（柯林 P1）：两阶段查 + __hidden 标记
// 旧实现 `WHERE id=? AND hidden=0` → 软删的题返 null →
//   /answer 报"题目状态异常，请刷新页面重试"（v1.3.51 已改文案）
//   用户无法区分"题不存在"vs"题被下架"。
//
// 新实现：先 `WHERE id=?` 拿全部，若 hidden=1 或 status='rejected' →
//   返 { __hidden: true, ...row }；/answer 检测 __hidden → 返 410 GONE
//   + code QUESTION_HIDDEN + error "这道题已被管理员下架"。
// ============================================================
export async function findByIdLadderMysql(conn, id) {
  if (!conn || typeof conn.execute !== 'function') return null;
  const safeId = String(id || '').trim();
  if (!safeId) return null;
  // 先尝试带 status 列查询；若 status 列不存在（_statusColumnMissing 由 ensureSchema 之前的探测设置）
  // 退回不含 status 的查询；两条 SQL 都不含 hidden=0 过滤，由调用方判定。
  let rows;
  try {
    if (_statusColumnMissing) {
      [rows] = await conn.execute(
        `SELECT id, subject, grade, age, difficulty, question, choices, answer, explanation, source, hidden FROM knowledge_ladder_questions WHERE id = ? LIMIT 1`,
        [safeId]
      );
    } else {
      [rows] = await conn.execute(
        `SELECT id, subject, grade, age, difficulty, question, choices, answer, explanation, source, hidden, status FROM knowledge_ladder_questions WHERE id = ? LIMIT 1`,
        [safeId]
      );
    }
  } catch (e) {
    // status 列不存在 → fallback
    if (e && (e.code === 'ER_BAD_FIELD_ERROR' || /Unknown column/i.test(e.message || ''))) {
      _statusColumnMissing = true;
      [rows] = await conn.execute(
        `SELECT id, subject, grade, age, difficulty, question, choices, answer, explanation, source, hidden FROM knowledge_ladder_questions WHERE id = ? LIMIT 1`,
        [safeId]
      );
    } else {
      throw e;
    }
  }
  if (!rows.length) return null;
  const r = rows[0];
  // choices 列是 JSON 类型，mysql2 返回的可能是 array、string 或 object
  let choices = r.choices;
  if (typeof choices === 'string') { try { choices = JSON.parse(choices); } catch { choices = []; } }
  if (!Array.isArray(choices)) choices = [];
  const rec = {
    id: r.id,
    subject: r.subject,
    grade: r.grade,
    age: r.age,
    difficulty: r.difficulty,
    question: r.question,
    choices,
    answer: r.answer,
    explanation: r.explanation || '',
    source: r.source,
    hidden: !!r.hidden,
    status: typeof r.status !== 'undefined' ? r.status : null,
  };
  // v1.3.53 柯林 P1：hidden=1 或 status='rejected' → 标 __hidden，
  // /answer 用这个标记区分 410 GONE vs 真不存在。
  if (rec.hidden || rec.status === 'rejected') {
    rec.__hidden = true;
  }
  return rec;
}

// ============================================================
// 5.7 admin AI 题审核（v1.3.45 陆衡）
//     - listPendingLadderQuestionsMysql：列出 status='pending' 题
//     - reviewLadderQuestionMysql：UPDATE 单条 status + hidden
//     - reviewLadderQuestionsBatchMysql：批量
//     全部带 _statusColumnMissing fallback：列不存在 → 返回空 / 不操作 + 不抛
// ============================================================
export async function listPendingLadderQuestionsMysql(conn, opts = {}) {
  if (!conn || typeof conn.execute !== 'function') {
    return { total: 0, page: 1, pageSize: 0, questions: [], statusColumnMissing: true };
  }
  if (_statusColumnMissing) {
    return { total: 0, page: 1, pageSize: 0, questions: [], statusColumnMissing: true };
  }
  const page = Math.max(1, Number(opts.page) || 1);
  const pageSize = Math.max(1, Math.min(200, Number(opts.pageSize) || 50));
  const subject = opts.subject ? String(opts.subject) : null;

  const where = [`status = 'pending'`];
  const params = [];
  if (subject) { where.push('subject = ?'); params.push(subject); }
  const whereSql = `WHERE ${where.join(' AND ')}`;

  try {
    const [cntRows] = await conn.execute(
      `SELECT COUNT(*) AS total FROM knowledge_ladder_questions ${whereSql}`,
      params
    );
    const total = Number(cntRows?.[0]?.total || 0);
    const offset = (page - 1) * pageSize;
    const [rows] = await conn.execute(
      `SELECT id, subject, grade, age, difficulty, question, choices, answer, explanation,
              source, hidden, user_id, status, created_at
         FROM knowledge_ladder_questions
         ${whereSql}
         ORDER BY created_at DESC, id DESC
         LIMIT ${pageSize} OFFSET ${offset}`,
      params
    );
    const questions = rows.map(row => ({
      id: row.id,
      subject: row.subject,
      grade: row.grade == null ? null : Number(row.grade),
      age: row.age == null ? null : Number(row.age),
      difficulty: Number(row.difficulty),
      question: row.question,
      choices: typeof row.choices === 'string' ? JSON.parse(row.choices) : (Array.isArray(row.choices) ? row.choices : []),
      answer: row.answer,
      explanation: row.explanation || '',
      source: row.source,
      hidden: !!row.hidden,
      userId: row.user_id == null ? null : Number(row.user_id),
      status: row.status || 'pending',
      createdAt: row.created_at,
    }));
    return { total, page, pageSize, questions, statusColumnMissing: false };
  } catch (err) {
    if (err && err.code === 'ER_BAD_FIELD_ERROR' && /\bstatus\b/i.test(err.sqlMessage || '')) {
      _statusColumnMissing = true;
      warnStatusColumnMissingOnce();
      return { total: 0, page, pageSize, questions: [], statusColumnMissing: true };
    }
    throw err;
  }
}

export async function reviewLadderQuestionMysql(conn, id, action) {
  if (!conn || typeof conn.execute !== 'function') {
    return { affected: 0, statusColumnMissing: true };
  }
  if (_statusColumnMissing) {
    return { affected: 0, statusColumnMissing: true };
  }
  const safeId = String(id || '').trim();
  if (!safeId) return { affected: 0 };
  const act = String(action || '').toLowerCase();
  if (!['approve', 'reject'].includes(act)) {
    throw new Error('reviewLadderQuestionMysql: action must be approve or reject');
  }
  const status = act === 'approve' ? 'approved' : 'rejected';
  const hidden = act === 'approve' ? 0 : 1;
  try {
    const [result] = await conn.execute(
      `UPDATE knowledge_ladder_questions SET status = ?, hidden = ? WHERE id = ?`,
      [status, hidden, safeId]
    );
    return { affected: Number(result?.affectedRows || 0), status, hidden: !!hidden };
  } catch (err) {
    if (err && err.code === 'ER_BAD_FIELD_ERROR' && /\bstatus\b/i.test(err.sqlMessage || '')) {
      _statusColumnMissing = true;
      warnStatusColumnMissingOnce();
      return { affected: 0, statusColumnMissing: true };
    }
    throw err;
  }
}

export async function reviewLadderQuestionsBatchMysql(conn, ids, action) {
  if (!conn || typeof conn.execute !== 'function') {
    return { affected: 0, statusColumnMissing: true };
  }
  if (_statusColumnMissing) {
    return { affected: 0, statusColumnMissing: true };
  }
  const safeIds = (Array.isArray(ids) ? ids : []).map(x => String(x || '').trim()).filter(Boolean).slice(0, 200);
  if (!safeIds.length) return { affected: 0 };
  const act = String(action || '').toLowerCase();
  if (!['approve', 'reject'].includes(act)) {
    throw new Error('reviewLadderQuestionsBatchMysql: action must be approve or reject');
  }
  const status = act === 'approve' ? 'approved' : 'rejected';
  const hidden = act === 'approve' ? 0 : 1;
  const placeholders = safeIds.map(() => '?').join(',');
  try {
    const [result] = await conn.execute(
      `UPDATE knowledge_ladder_questions SET status = ?, hidden = ? WHERE id IN (${placeholders})`,
      [status, hidden, ...safeIds]
    );
    return { affected: Number(result?.affectedRows || 0), status, hidden: !!hidden };
  } catch (err) {
    if (err && err.code === 'ER_BAD_FIELD_ERROR' && /\bstatus\b/i.test(err.sqlMessage || '')) {
      _statusColumnMissing = true;
      warnStatusColumnMissingOnce();
      return { affected: 0, statusColumnMissing: true };
    }
    throw err;
  }
}

// ============================================================
// 6. 软删除（admin）
// ============================================================
export async function softDeleteKnowledgeLadderQuestion(conn, id) {
  if (!conn || typeof conn.execute !== 'function') {
    throw new Error('softDeleteKnowledgeLadderQuestion: invalid mysql conn');
  }
  const safeId = String(id || '').trim();
  if (!safeId) throw new Error('softDeleteKnowledgeLadderQuestion: missing id');
  const [result] = await conn.execute(
    `UPDATE knowledge_ladder_questions SET hidden = 1 WHERE id = ?`,
    [safeId]
  );
  return { id: safeId, affectedRows: Number(result?.affectedRows || 0) };
}

// ============================================================
// 6b. 硬删除（admin：下架=丢弃，不保存，不可恢复）
//     NG 2026-06-03：审核下架彻底从表里 DELETE，不再软删 hidden=1。
// ============================================================
export async function hardDeleteLadderMysql(conn, id) {
  if (!conn || typeof conn.execute !== 'function') {
    throw new Error('hardDeleteLadderMysql: invalid mysql conn');
  }
  const safeId = String(id || '').trim();
  if (!safeId) throw new Error('hardDeleteLadderMysql: missing id');
  const [result] = await conn.execute(
    `DELETE FROM knowledge_ladder_questions WHERE id = ?`,
    [safeId]
  );
  return { id: safeId, affectedRows: Number(result?.affectedRows || 0) };
}
