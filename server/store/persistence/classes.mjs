// server/store/persistence/classes.mjs
// v1.4.0 林墨：classes 真表 hydrate/persist
//
// 背景（NG 反馈根因）：
//   v1.3.x 起 admin 后台支持班级 CRUD（admin-extra.mjs /api/admin/classes/*）。
//   但 db.classes 在 mysql-store.mjs 里从来没有专属表 —— 仅靠 json-store.mjs 兜底，
//   一旦 DATA_STORE=mysql，CRUD 改动只活在内存里，重启即丢。
//   韩明 v1.3.1 在 extended-schema.mjs 建了 DDL_CLASSES，但 hydrate / persist 一直缺。
//
// 本模块职责（被 server/store/persistence/index.mjs barrel 触发 import 即注册）：
//   * hydrate：从 classes 表读 → 整体覆盖 db.classes 数组
//   * persist：把 db.classes UPSERT 回表；同时 DELETE 那些已经被 admin 删掉的行
//   * 字段名以 admin-extra.mjs CRUD 写入的为准：headTeacherId / schoolId / grade / studentIds
//
// 表 DDL（见 server/store/extended-schema.mjs DDL_CLASSES）：
//   id INT PK, name VARCHAR(60), school_id INT NULL,
//   grade TINYINT NULL, head_teacher_id INT NULL,
//   student_ids JSON NOT NULL, created_at DATETIME NULL,
//   updated_at DATETIME(3) ON UPDATE CURRENT_TIMESTAMP(3)
//
// vs 任务示例 diff（已按真表纠正）：
//   - homeroom_teacher_id → head_teacher_id（实际列名）
//   - gradeLevel/grade_level → grade（TINYINT）
//   - 任务示例缺 grade 字段，本模块补上
//   - hydrate 同时把 head_teacher_id 双挂 headTeacherId + homeroomTeacherId
//     （routes-school-roles.mjs 部分老路径仍读 homeroomTeacherId）
//
// 兼容 / 容错：
//   * 缺表 → 整个 mysql-store 框架 try/catch 包了 hydrator/persister，不阻塞 boot
//     （第 11 坑教训），保险起见本模块再 try ER_NO_SUCH_TABLE
//   * student_ids 可能被旧版本写成 string，做一道 parse 兜底
//   * created_at 可能是 Date / string 两种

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

function toIsoOrNull(v) {
  if (v == null) return null;
  if (typeof v === 'string') return v;
  if (typeof v?.toISOString === 'function') return v.toISOString();
  return null;
}

registerHydrator(async (conn, db) => {
  try {
    const [rows] = await conn.query(
      'SELECT id, name, school_id, grade, head_teacher_id, student_ids, created_at FROM classes ORDER BY id'
    );
    const list = [];
    for (const r of rows) {
      const studentIds = parseJsonArray(r.student_ids);
      const headTeacherId = r.head_teacher_id != null ? Number(r.head_teacher_id) : null;
      list.push({
        id: Number(r.id),
        name: r.name || '',
        schoolId: r.school_id != null ? Number(r.school_id) : null,
        grade: r.grade != null ? Number(r.grade) : null,
        headTeacherId,
        // 双挂兼容：routes-school-roles.mjs 部分老路径读 homeroomTeacherId
        homeroomTeacherId: headTeacherId,
        studentIds,
        createdAt: toIsoOrNull(r.created_at),
      });
    }
    db.classes = list;
  } catch (e) {
    if (e && e.code === 'ER_NO_SUCH_TABLE') {
      db.classes = Array.isArray(db.classes) ? db.classes : [];
      return;
    }
    throw e;
  }
});

registerPersister(async (conn, db) => {
  const list = Array.isArray(db.classes) ? db.classes : [];
  const keepIds = [];
  for (const c of list) {
    if (!c || c.id == null) continue;
    const idNum = Number(c.id);
    if (!Number.isFinite(idNum)) continue;
    keepIds.push(idNum);
    // headTeacherId 优先，老字段 homeroomTeacherId 兜底
    const headTeacherRaw = c.headTeacherId != null ? c.headTeacherId : c.homeroomTeacherId;
    const headTeacherId = headTeacherRaw != null && Number.isFinite(Number(headTeacherRaw))
      ? Number(headTeacherRaw) : null;
    const schoolId = c.schoolId != null && Number.isFinite(Number(c.schoolId))
      ? Number(c.schoolId) : null;
    const grade = c.grade != null && Number.isFinite(Number(c.grade))
      ? Number(c.grade) : null;
    await conn.execute(
      `INSERT INTO classes (id, name, school_id, grade, head_teacher_id, student_ids, created_at)
       VALUES (?, ?, ?, ?, ?, CAST(? AS JSON), ?)
       ON DUPLICATE KEY UPDATE
         name=VALUES(name),
         school_id=VALUES(school_id),
         grade=VALUES(grade),
         head_teacher_id=VALUES(head_teacher_id),
         student_ids=VALUES(student_ids)`,
      [
        idNum,
        String(c.name || '').slice(0, 60),
        schoolId,
        grade,
        headTeacherId,
        JSON.stringify(Array.isArray(c.studentIds) ? c.studentIds : []),
        c.createdAt ? new Date(c.createdAt) : new Date(),
      ]
    );
  }
  // 清理已被 admin 删除的班级行
  if (keepIds.length) {
    const placeholders = keepIds.map(() => '?').join(',');
    await conn.query(`DELETE FROM classes WHERE id NOT IN (${placeholders})`, keepIds);
  } else {
    // 内存全空时也清表，保持权威源 = mysql
    await conn.query('DELETE FROM classes');
  }
});
