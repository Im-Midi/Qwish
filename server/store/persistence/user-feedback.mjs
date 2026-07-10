// server/store/persistence/user-feedback.mjs
//
// v1.4.27 陆衡（NG P0 Bug 反馈模块）：user_feedbacks hydrate + persist
//
// 背景：NG 在会员中心要"反馈入口邮件式给管理员"。v1.4.22 派工时未真落 ——
// db.userFeedbacks 只有内存兜底，没有 DDL/hydrator/persister，server 重启反馈即丢 →
// admin 后台拉到空数组。第 23 坑 dead DDL 第 4 次预防治本。
//
// 模式（与 orders / payment-providers 同构）：
//   - registerHydrator：boot 时拉表灌回 db.userFeedbacks[]（缺表走 ER_NO_SUCH_TABLE degrade）
//   - registerPersister：saveMysqlDb 调用，KEEP-set UPSERT 写回
//   - admin 路由不应硬删，建议走 status 标记 archived（本轮简化不做）
//
// 字段映射（db.userFeedbacks[].* ↔ user_feedbacks.*）：
//   id           ↔ id            (AUTO_INCREMENT；客户端提交时由 store 分配 nextUserFeedbackId)
//   userId       ↔ user_id
//   content      ↔ content
//   status       ↔ status        ('unread' | 'read' | 'replied')
//   adminReply   ↔ admin_reply
//   adminUserId  ↔ admin_user_id
//   createdAt    ↔ created_at
//   updatedAt    ↔ updated_at
//   repliedAt    ↔ replied_at

import { registerHydrator, registerPersister } from '../mysql-store.mjs';

registerHydrator(async (conn, db) => {
  try {
    const [rows] = await conn.query('SELECT * FROM user_feedbacks ORDER BY id');
    db.userFeedbacks = rows.map(r => ({
      id: Number(r.id),
      userId: Number(r.user_id),
      content: r.content,
      status: r.status || 'unread',
      adminReply: r.admin_reply || null,
      adminUserId: r.admin_user_id != null ? Number(r.admin_user_id) : null,
      createdAt: r.created_at?.toISOString?.() || r.created_at,
      updatedAt: r.updated_at?.toISOString?.() || r.updated_at,
      repliedAt: r.replied_at?.toISOString?.() || r.replied_at || null,
    }));
    db.nextUserFeedbackId = (db.userFeedbacks || []).reduce(
      (m, f) => Math.max(m, Number(f.id) || 0),
      0
    ) + 1;
  } catch (e) {
    // 第 11 坑（缺表 fallback）：ER_NO_SUCH_TABLE 安静降级，等下次 ensureExtendedSchema 把表建出来。
    if (e && e.code === 'ER_NO_SUCH_TABLE') return;
    throw e;
  }
});

registerPersister(async (conn, db) => {
  // v1.4.29 PM（NG P0 删除内容还在 真根因）：
  // v1.4.28 沈喆加 DELETE /api/admin/user-feedbacks/:id 真删（splice 内存），但本 persister
  // 之前是纯 UPSERT 无 DELETE → MySQL 表保留旧条 → 下次 loadDb hydrator 把旧条复活 → admin 视为"删除无效"。
  // 修：加 KEEP-set DELETE 反删（与 orders / feedback-blacklist 同构）。
  const list = Array.isArray(db.userFeedbacks) ? db.userFeedbacks : [];
  const keepIds = list.map(f => Number(f.id)).filter(Number.isFinite);
  if (keepIds.length) {
    const placeholders = keepIds.map(() => '?').join(',');
    await conn.query(`DELETE FROM user_feedbacks WHERE id NOT IN (${placeholders})`, keepIds);
  } else {
    await conn.query('DELETE FROM user_feedbacks');
  }
  // UPSERT 不变
  for (const f of list) {
    if (!f || !f.id) continue;
    await conn.execute(
      `INSERT INTO user_feedbacks (id, user_id, content, status, admin_reply, admin_user_id, created_at, updated_at, replied_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         content=VALUES(content),
         status=VALUES(status),
         admin_reply=VALUES(admin_reply),
         admin_user_id=VALUES(admin_user_id),
         updated_at=CURRENT_TIMESTAMP(3),
         replied_at=VALUES(replied_at)`,
      [
        Number(f.id),
        Number(f.userId),
        String(f.content || ''),
        String(f.status || 'unread'),
        f.adminReply || null,
        f.adminUserId != null ? Number(f.adminUserId) : null,
        f.createdAt ? new Date(f.createdAt) : new Date(),
        f.updatedAt ? new Date(f.updatedAt) : new Date(),
        f.repliedAt ? new Date(f.repliedAt) : null,
      ]
    );
  }
});
