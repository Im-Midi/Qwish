// server/store/persistence/feedback-blacklist.mjs
//
// v1.4.28 陆衡（NG 反馈黑名单）：persister
//
// 背景：NG v1.4.28 反馈黑名单后端 —— admin 在用户反馈 tab 右侧可把"骚扰反馈"用户拉黑，
// 拉黑后该 user POST /api/user/feedback 返回 403 FEEDBACK_BLACKLISTED。
// db.feedbackBlacklist[] 必须真表持久化（第 23 坑 dead DDL 预防），重启不丢。
//
// 模式（与 orders / user-feedback 同构）：
//   - registerHydrator：boot 时拉表灌回 db.feedbackBlacklist[]（缺表走 ER_NO_SUCH_TABLE degrade）
//   - registerPersister：saveMysqlDb 调用，KEEP-set DELETE 反删 + UPSERT 写回
//
// 字段映射（db.feedbackBlacklist[].* ↔ feedback_blacklist.*）：
//   userId            ↔ user_id           (PK)
//   reason            ↔ reason
//   blockedByAdminId  ↔ blocked_by_admin_id
//   blockedAt         ↔ blocked_at
import { registerHydrator, registerPersister } from '../mysql-store.mjs';

registerHydrator(async (conn, db) => {
  try {
    const [rows] = await conn.query('SELECT user_id, reason, blocked_by_admin_id, blocked_at FROM feedback_blacklist');
    db.feedbackBlacklist = rows.map(r => ({
      userId: Number(r.user_id),
      reason: r.reason || '',
      blockedByAdminId: r.blocked_by_admin_id != null ? Number(r.blocked_by_admin_id) : null,
      blockedAt: r.blocked_at?.toISOString?.() || r.blocked_at || null,
    }));
  } catch (e) {
    if (e.code === 'ER_NO_SUCH_TABLE') { db.feedbackBlacklist = []; return; }
    throw e;
  }
});

registerPersister(async (conn, db) => {
  const list = Array.isArray(db.feedbackBlacklist) ? db.feedbackBlacklist : [];
  const keepIds = list.map(b => Number(b.userId)).filter(Number.isFinite);
  // KEEP-set DELETE 反删
  if (keepIds.length) {
    const placeholders = keepIds.map(() => '?').join(',');
    await conn.query(`DELETE FROM feedback_blacklist WHERE user_id NOT IN (${placeholders})`, keepIds);
  } else {
    await conn.query('DELETE FROM feedback_blacklist');
  }
  for (const b of list) {
    if (!Number.isFinite(Number(b.userId))) continue;
    await conn.execute(
      `INSERT INTO feedback_blacklist (user_id, reason, blocked_by_admin_id, blocked_at)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE reason=VALUES(reason), blocked_by_admin_id=VALUES(blocked_by_admin_id), blocked_at=VALUES(blocked_at)`,
      [Number(b.userId), b.reason || '', b.blockedByAdminId != null ? Number(b.blockedByAdminId) : null, b.blockedAt ? new Date(b.blockedAt) : new Date()]
    );
  }
});
