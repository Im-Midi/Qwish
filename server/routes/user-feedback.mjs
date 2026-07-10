// server/routes/user-feedback.mjs
// v1.4.27 沈喆（NG P0 Bug 反馈模块）：用户端反馈 API
//
// 端点：
//   POST /api/user/feedback         body { content }   创建反馈（限 2 条/天/user，北京时区 UTC+8）
//   GET  /api/user/feedback/me      查询自己历史（最多 50 条）+ 今日剩余配额
//
// 数据契约（陆衡 persistence/user-feedback.mjs 真表）：
//   db.userFeedbacks[] = { id, userId, content, status: 'unread'|'read'|'replied',
//                          adminReply, adminUserId, createdAt, updatedAt, repliedAt }
//   db.nextUserFeedbackId : 自增 id 计数器
//
// 安全：
//   - content trim + slice(0, 500)
//   - HTML 转义（admin 邮件 UI 不渲染 HTML，避免 XSS）
//   - 北京时区 UTC+8 计算今日，避免服务器 UTC 跨日错位（gameDayKey 同款口径）
//
// PM 在 server/index.mjs 末尾 import + registerUserFeedbackRoutes(app, deps) 注册。

const TZ_OFFSET_MS = 8 * 3600 * 1000;
const DAILY_LIMIT = 2;
const CONTENT_MAX_LEN = 500;

function beijingDayKey(date) {
  const t = date instanceof Date ? date.getTime() : new Date(date).getTime();
  if (!Number.isFinite(t)) return '';
  return new Date(t + TZ_OFFSET_MS).toISOString().slice(0, 10);
}

function escapeHtml(s) {
  return String(s)
    .replace(/<[^>]*>/g, '') // 先剥 HTML 标签
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function countTodayFeedbacks(feedbacks, userId, todayKey) {
  return (feedbacks || []).filter(f =>
    Number(f.userId) === Number(userId) &&
    beijingDayKey(f.createdAt) === todayKey
  ).length;
}

export function registerUserFeedbackRoutes(app, deps = {}) {
  const { mutateDb, loadDb, requireAuth } = deps;
  if (!mutateDb || !loadDb || !requireAuth) {
    throw new Error('[user-feedback] registerUserFeedbackRoutes 需要 { mutateDb, loadDb, requireAuth }');
  }

  // -------- 创建反馈 --------
  app.post('/api/user/feedback', requireAuth, async (req, res, next) => {
    try {
      const userId = req.session?.userId;
      if (!userId) return res.status(401).json({ error: '未登录' });

      const raw = String(req.body?.content || '').trim().slice(0, CONTENT_MAX_LEN);
      if (!raw) return res.status(400).json({ error: '反馈内容不能为空' });

      const safe = escapeHtml(raw).trim();
      if (!safe) return res.status(400).json({ error: '反馈内容不能为空' });

      const todayKey = beijingDayKey(new Date());

      const out = await mutateDb(async (db) => {
        if (!Array.isArray(db.userFeedbacks)) db.userFeedbacks = [];

        // v1.4.28 沈喆（NG 反馈黑名单）：检查用户是否在黑名单
        const blacklist = Array.isArray(db.feedbackBlacklist) ? db.feedbackBlacklist : [];
        const banned = blacklist.find(b => Number(b.userId) === Number(userId));
        if (banned) {
          throw Object.assign(
            new Error('反馈渠道已暂停，请联系管理员'),
            { status: 403, code: 'FEEDBACK_BLACKLISTED', reason: banned.reason || null, blockedAt: banned.blockedAt }
          );
        }

        const todayCount = countTodayFeedbacks(db.userFeedbacks, userId, todayKey);
        if (todayCount >= DAILY_LIMIT) {
          throw Object.assign(
            new Error(`今日反馈条数已达上限（${DAILY_LIMIT} 条/天）`),
            { status: 429 }
          );
        }

        const maxId = db.userFeedbacks.reduce((m, f) => Math.max(m, Number(f.id) || 0), 0);
        const id = Number(db.nextUserFeedbackId) > maxId
          ? Number(db.nextUserFeedbackId)
          : maxId + 1;
        db.nextUserFeedbackId = id + 1;

        const now = new Date().toISOString();
        const fb = {
          id,
          userId: Number(userId),
          content: safe,
          status: 'unread',
          adminReply: null,
          adminUserId: null,
          createdAt: now,
          updatedAt: now,
          repliedAt: null,
        };
        db.userFeedbacks.push(fb);

        // audit 链路（admin tab 可观察用户操作）
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: now,
          type: 'user-feedback-create',
          userId: Number(userId),
          feedbackId: id,
          contentPreview: safe.slice(0, 80),
        });

        return { fb, todayCount: todayCount + 1 };
      });

      res.json({
        ok: true,
        feedback: out.fb,
        todayRemaining: Math.max(0, DAILY_LIMIT - out.todayCount),
      });
    } catch (err) {
      if (err && err.status) {
        // v1.4.28 沈喆（NG 反馈黑名单）：黑名单错误带 code/reason/blockedAt 透出前端
        const body = { error: err.message };
        if (err.code) body.code = err.code;
        if (err.reason !== undefined) body.reason = err.reason;
        if (err.blockedAt) body.blockedAt = err.blockedAt;
        return res.status(err.status).json(body);
      }
      next(err);
    }
  });

  // -------- 查询自己历史 --------
  app.get('/api/user/feedback/me', requireAuth, async (req, res, next) => {
    try {
      const userId = req.session?.userId;
      if (!userId) return res.status(401).json({ error: '未登录' });

      const db = await loadDb();
      const all = Array.isArray(db.userFeedbacks) ? db.userFeedbacks : [];

      const mine = all
        .filter(f => Number(f.userId) === Number(userId))
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, 50)
        .map(f => ({
          id: f.id,
          content: f.content,
          status: f.status,
          adminReply: f.adminReply,
          createdAt: f.createdAt,
          repliedAt: f.repliedAt,
        }));

      const todayKey = beijingDayKey(new Date());
      const todayCount = countTodayFeedbacks(all, userId, todayKey);

      res.json({
        feedbacks: mine,
        todayRemaining: Math.max(0, DAILY_LIMIT - todayCount),
        dailyLimit: DAILY_LIMIT,
      });
    } catch (err) {
      next(err);
    }
  });
}

export default registerUserFeedbackRoutes;
