// server/store/persistence/knowledge-ladder-progress.mjs
// v1.4.0 林墨：user_knowledge_ladder_progress 真表 hydrate/persist
//
// 背景（NG 反馈根因 + 第 16 坑）：
//   v1.3.2 起知识天梯按"按年龄段每日上限（10/50/100/300）"控量，触发判据是
//     u.knowledgeLadder.todayAnswered + u.knowledgeLadder.todayDateKey
//   配对（第 16 坑：todayXxx 必配对 todayDateKey）。在 mysql 模式下，这堆字段塞在
//   users.meta JSON 里，重启 / 切 store / meta 列缺失（第 11 坑）任何一个就丢。
//   韩明 v1.3.1 在 extended-schema.mjs 建了 DDL_USER_KNOWLEDGE_LADDER_PROGRESS，
//   但 hydrate / persist 一直没接上。本模块补齐。
//
// 本模块职责（被 server/store/persistence/index.mjs barrel 触发 import 即注册）：
//   * hydrate：从 user_knowledge_ladder_progress 表读 → 挂回 db.users[i].knowledgeLadder
//     （以表为权威源，覆盖 users.meta JSON 里可能存的副本）
//   * persist：把 db.users[i].knowledgeLadder UPSERT 回表
//
// 表 DDL（见 server/store/extended-schema.mjs DDL_USER_KNOWLEDGE_LADDER_PROGRESS）：
//   user_id INT PK,
//   total_answered / correct_answered / today_answered INT,
//   today_date_key DATE NULL,
//   last_answered_at DATETIME(3) NULL,
//   answered_question_ids JSON NOT NULL,
//   updated_at DATETIME(3) ON UPDATE CURRENT_TIMESTAMP(3)
//
// 数据形状（db.users[i].knowledgeLadder）：
//   {
//     totalAnswered, correctAnswered, todayAnswered,
//     todayDateKey: 'YYYY-MM-DD',
//     lastAnsweredAt: ISO string,
//     answeredQuestionIds: [...] (近 500 条防过大)
//   }
//
// 兼容 / 容错：
//   * 缺表 → 整个 mysql-store 框架 try/catch 包了 hydrator/persister，不阻塞 boot
//     （第 11 坑教训），保险起见本模块再 try ER_NO_SUCH_TABLE
//   * answered_question_ids 可能被旧版本写成 string / null，做一道 parse 兜底
//   * todayDateKey 可能是 Date 对象（mysql DATE 列驱动会反序列化成 Date），统一切到 YYYY-MM-DD
//   * answeredQuestionIds slice(-500) 防尾部过大（持续答题用户能涨到几千）

import { registerHydrator, registerPersister } from '../mysql-store.mjs';

function parseJsonArray(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const j = JSON.parse(raw);
      return Array.isArray(j) ? j : [];
    } catch { return []; }
  }
  return [];
}

function toDateKey(v) {
  if (!v) return null;
  if (v instanceof Date) {
    // 用 UTC 年月日，避免本地时区把 DATE 列偏移一天
    const y = v.getUTCFullYear();
    const m = String(v.getUTCMonth() + 1).padStart(2, '0');
    const d = String(v.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof v === 'string') return v.slice(0, 10);
  return null;
}

function toIsoOrNull(v) {
  if (v == null) return null;
  if (typeof v === 'string') return v;
  if (typeof v?.toISOString === 'function') return v.toISOString();
  return null;
}

registerHydrator(async (conn, db) => {
  try {
    const [rows] = await conn.query(
      `SELECT user_id, total_answered, correct_answered, today_answered,
              today_date_key, last_answered_at, answered_question_ids
         FROM user_knowledge_ladder_progress`
    );
    const byUser = new Map();
    for (const r of rows) {
      const answeredIds = parseJsonArray(r.answered_question_ids).slice(-500);
      byUser.set(Number(r.user_id), {
        totalAnswered: Number(r.total_answered || 0),
        correctAnswered: Number(r.correct_answered || 0),
        todayAnswered: Number(r.today_answered || 0),
        todayDateKey: toDateKey(r.today_date_key),
        lastAnsweredAt: toIsoOrNull(r.last_answered_at),
        answeredQuestionIds: answeredIds,
      });
    }
    for (const u of db.users || []) {
      const p = byUser.get(Number(u.id));
      if (p) u.knowledgeLadder = p;
    }
  } catch (e) {
    if (e && e.code === 'ER_NO_SUCH_TABLE') return;
    throw e;
  }
});

registerPersister(async (conn, db) => {
  for (const u of db.users || []) {
    const kl = u.knowledgeLadder;
    if (!kl || typeof kl !== 'object') continue;
    // 只跳过完全空的（没有任何进度），有任何一个非零字段就写
    const totalAnswered = Number(kl.totalAnswered || 0);
    const todayAnswered = Number(kl.todayAnswered || 0);
    const correctAnswered = Number(kl.correctAnswered || 0);
    if (
      !totalAnswered &&
      !todayAnswered &&
      !correctAnswered &&
      !kl.lastAnsweredAt &&
      !kl.todayDateKey &&
      (!Array.isArray(kl.answeredQuestionIds) || kl.answeredQuestionIds.length === 0)
    ) {
      continue;
    }
    const answeredIds = Array.isArray(kl.answeredQuestionIds)
      ? kl.answeredQuestionIds.slice(-500)
      : [];
    await conn.execute(
      `INSERT INTO user_knowledge_ladder_progress
         (user_id, total_answered, correct_answered, today_answered,
          today_date_key, last_answered_at, answered_question_ids, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, CAST(? AS JSON), CURRENT_TIMESTAMP(3))
       ON DUPLICATE KEY UPDATE
         total_answered=VALUES(total_answered),
         correct_answered=VALUES(correct_answered),
         today_answered=VALUES(today_answered),
         today_date_key=VALUES(today_date_key),
         last_answered_at=VALUES(last_answered_at),
         answered_question_ids=VALUES(answered_question_ids),
         updated_at=CURRENT_TIMESTAMP(3)`,
      [
        Number(u.id),
        totalAnswered,
        correctAnswered,
        todayAnswered,
        kl.todayDateKey ? toDateKey(kl.todayDateKey) : null,
        kl.lastAnsweredAt ? new Date(kl.lastAnsweredAt) : null,
        JSON.stringify(answeredIds),
      ]
    );
  }
});
