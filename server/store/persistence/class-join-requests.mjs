// server/store/persistence/class-join-requests.mjs
//
// v1.7.2 陆衡：class_join_requests 表 schemaInit + hydrate + persist
//
// 背景（dead DDL 第 23 坑预防）：
//   件4（申请入班 / 教师按 ID 邀请入班）v1.7.1 引入 db.classJoinRequests[]，
//   index.mjs 的 POST /api/class/join-request、/api/class/invite 等端点 push/改这个数组，
//   但 mysql-store.mjs 从来没有专属表 —— DATA_STORE=mysql 下重启即丢（pending 申请全没）。
//   本模块为治本：DDL + hydrator + persister + barrel 注册 4 件齐。
//
// 模式（与 classes / invite-bindings 同构，数组型 KEEP-set DELETE + UPSERT）：
//   - registerSchemaInit：CREATE TABLE IF NOT EXISTS（在 ensureExtendedSchemaOnce 内跑，幂等）
//   - registerHydrator：boot 时 SELECT * → db.classJoinRequests[]（+ 重算 nextClassJoinRequestId）
//   - registerPersister：saveMysqlDb 内 KEEP-set DELETE + UPSERT 写回
//
// 第 11 坑（缺表 fallback）：缺表 ER_NO_SUCH_TABLE → 静默降级，不阻塞 boot。
//
// 字段映射（db.classJoinRequests[].* ↔ class_join_requests.*）：
//   id            ↔ id            (PK，index.mjs 自增 nextClassJoinRequestId)
//   classId       ↔ class_id
//   userId        ↔ user_id
//   initiatedBy   ↔ initiated_by  ('student' | 'teacher')
//   initiatorId   ↔ initiator_id
//   status        ↔ status        ('pending' | 'approved' | 'rejected')
//   createdAt     ↔ created_at
//   decidedAt     ↔ decided_at
//   decidedBy     ↔ decided_by

import { registerHydrator, registerPersister, registerSchemaInit } from '../mysql-store.mjs';

const DDL_CLASS_JOIN_REQUESTS = `CREATE TABLE IF NOT EXISTS class_join_requests (
  id INT NOT NULL PRIMARY KEY,
  class_id INT NOT NULL,
  user_id INT NOT NULL,
  initiated_by VARCHAR(16) NOT NULL DEFAULT 'student',
  initiator_id INT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending',
  created_at DATETIME NULL,
  decided_at DATETIME NULL,
  decided_by INT NULL,
  INDEX idx_cjr_class (class_id),
  INDEX idx_cjr_user (user_id),
  INDEX idx_cjr_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`;

function toNum(v) {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function toIso(v) {
  if (!v) return null;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'string') return v;
  if (v.toISOString) return v.toISOString();
  return null;
}

registerSchemaInit(async (conn) => {
  await conn.query(DDL_CLASS_JOIN_REQUESTS);
});

registerHydrator(async (conn, db) => {
  try {
    const [rows] = await conn.query(
      `SELECT id, class_id, user_id, initiated_by, initiator_id, status, created_at, decided_at, decided_by
       FROM class_join_requests ORDER BY id`
    );
    db.classJoinRequests = rows.map(r => ({
      id: Number(r.id),
      classId: toNum(r.class_id),
      userId: toNum(r.user_id),
      initiatedBy: r.initiated_by || 'student',
      initiatorId: toNum(r.initiator_id),
      status: r.status || 'pending',
      createdAt: toIso(r.created_at),
      decidedAt: toIso(r.decided_at),
      decidedBy: toNum(r.decided_by),
    }));
    // index.mjs 用 db.nextClassJoinRequestId 自增 id，hydrate 后重算（max+1）
    db.nextClassJoinRequestId = (db.classJoinRequests || [])
      .reduce((m, r) => Math.max(m, Number(r.id) || 0), 0) + 1;
  } catch (e) {
    if (e && e.code === 'ER_NO_SUCH_TABLE') {
      db.classJoinRequests = Array.isArray(db.classJoinRequests) ? db.classJoinRequests : [];
      return;
    }
    throw e;
  }
});

registerPersister(async (conn, db) => {
  const list = Array.isArray(db.classJoinRequests) ? db.classJoinRequests : [];
  const keepIds = list.map(r => Number(r.id)).filter(Number.isFinite);
  // KEEP-set DELETE（被清理 / 拒绝清掉的行真删）
  if (keepIds.length) {
    const placeholders = keepIds.map(() => '?').join(',');
    await conn.query(`DELETE FROM class_join_requests WHERE id NOT IN (${placeholders})`, keepIds);
  } else {
    await conn.query('DELETE FROM class_join_requests');
  }
  for (const r of list) {
    if (!r || !Number.isFinite(Number(r.id))) continue;
    if (!Number.isFinite(Number(r.classId)) || !Number.isFinite(Number(r.userId))) continue;
    await conn.execute(
      `INSERT INTO class_join_requests
         (id, class_id, user_id, initiated_by, initiator_id, status, created_at, decided_at, decided_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         class_id=VALUES(class_id),
         user_id=VALUES(user_id),
         initiated_by=VALUES(initiated_by),
         initiator_id=VALUES(initiator_id),
         status=VALUES(status),
         created_at=VALUES(created_at),
         decided_at=VALUES(decided_at),
         decided_by=VALUES(decided_by)`,
      [
        Number(r.id),
        Number(r.classId),
        Number(r.userId),
        String(r.initiatedBy || 'student').slice(0, 16),
        toNum(r.initiatorId),
        String(r.status || 'pending').slice(0, 16),
        r.createdAt ? new Date(r.createdAt) : null,
        r.decidedAt ? new Date(r.decidedAt) : null,
        toNum(r.decidedBy),
      ]
    );
  }
});
