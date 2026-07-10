// server/routes/routes-account.mjs
// v1.4.26 许斌（iOS 合规 P0 / App Store 强制账号删除入口）：
// Apple App Store Guideline 5.1.1(v) 自 2022-06 起强制要求：
//   "If your app supports account creation, you must also offer account deletion within the app."
//
// v1.8.x iOS 上架恢复：Apple 要求支持账号创建的 App 必须能在 App 内发起账号删除。
// 这里恢复为“删除请求 + 30 天保留期 + 可撤销”，不做立即物理删除；管理员硬/软删仍走
// POST /api/admin/users/:userId/delete。
//
// deps 接口：{ requireAuth, mutateDb }
//   - requireAuth：复用 server/index.mjs 暴露的中间件（会话 + 账号停用检查）
//   - mutateDb：唯一允许 mutate db 的入口，写后自动 saveDb（json / mysql 模式自适应）

const DELETE_RETENTION_DAYS = 30;

function retentionPurgeAt(nowMs) {
  return new Date(nowMs + DELETE_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

function normalizeDeleteReason(value) {
  return String(value || '').trim().slice(0, 300);
}

export function registerAccountRoutes(app, deps = {}) {
  const { requireAuth, mutateDb } = deps;
  if (!requireAuth || !mutateDb) {
    throw new Error('[account] registerAccountRoutes requires { requireAuth, mutateDb }');
  }

  app.post('/api/user/delete-account', requireAuth, async (req, res, next) => {
    try {
      const userId = req.session?.userId;
      const reason = normalizeDeleteReason(req.body?.reason);
      const out = await mutateDb(async (db) => {
        const u = (db.users || []).find(x => Number(x.id) === Number(userId));
        if (!u) throw Object.assign(new Error('用户不存在'), { status: 404 });
        if (u.status === 'deleted') throw Object.assign(new Error('账号已删除'), { status: 409 });
        const now = new Date().toISOString();
        u.status = 'delete_requested';
        u.deleteRequestedAt = u.deleteRequestedAt || now;
        u.deleteScheduledPurgeAt = retentionPurgeAt(Date.parse(u.deleteRequestedAt));
        u.deleteReason = reason || u.deleteReason || null;
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: now,
          type: 'user-delete-account-request',
          userId: u.id,
          deleteScheduledPurgeAt: u.deleteScheduledPurgeAt,
          reason: u.deleteReason,
        });
        return {
          deleteRequestedAt: u.deleteRequestedAt,
          deleteScheduledPurgeAt: u.deleteScheduledPurgeAt,
          status: u.status,
        };
      });
      return res.json({
        ok: true,
        retentionDays: DELETE_RETENTION_DAYS,
        ...out,
        message: `账号删除请求已提交，${DELETE_RETENTION_DAYS} 天保留期内可撤销。`,
      });
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  app.post('/api/user/delete-account/cancel', requireAuth, async (req, res, next) => {
    try {
      const userId = req.session?.userId;
      const out = await mutateDb(async (db) => {
        const u = (db.users || []).find(x => Number(x.id) === Number(userId));
        if (!u) throw Object.assign(new Error('用户不存在'), { status: 404 });
        const hadRequest = !!u.deleteRequestedAt || u.status === 'delete_requested';
        delete u.deleteRequestedAt;
        delete u.deleteScheduledPurgeAt;
        delete u.deleteReason;
        if (u.status === 'delete_requested') u.status = 'active';
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: 'user-delete-account-cancel',
          userId: u.id,
          hadRequest,
        });
        return { status: u.status || 'active', hadRequest };
      });
      return res.json({ ok: true, ...out });
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // 查询当前删除状态（前端"危险区"展示用）
  app.get('/api/user/delete-account/status', requireAuth, async (req, res, next) => {
    try {
      const userId = req.session?.userId;
      // 用 mutateDb 的 read 兼容写法不必要——这里只读，但项目惯例是统一 mutateDb 包装
      // 为减少写放大，改用一次性 read：deps 没传 loadDb，所以我们退到 mutateDb 无 mutate
      // （callback 不写任何字段，但能拿到当前 db 快照）
      const out = await mutateDb(async (db) => {
        const u = (db.users || []).find(x => Number(x.id) === Number(userId));
        if (!u) throw Object.assign(new Error('用户不存在'), { status: 404 });
        return {
          deleteRequestedAt: u.deleteRequestedAt || null,
          deleteScheduledPurgeAt: u.deleteScheduledPurgeAt || null,
          deleteReason: u.deleteReason || null,
          status: u.status || 'active',
          retentionDays: DELETE_RETENTION_DAYS,
        };
      });
      return res.json({ ok: true, ...out });
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });
}
