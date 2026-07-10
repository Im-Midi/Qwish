// server/routes/commission-lazy-check.mjs
//
// v1.5.1 林墨（NG: 取消 cron 懒触发）：
//   NG 不在宝塔加计划任务。主链路改为 inline 懒触发 — 用户每次访问相关入口时
//   顺手扫一次。本模块提供 2 个 helper 供 agent.mjs 路由 inline 调用：
//
//     1) ensureAgentExpiryChecked(userId)
//        - 任何代理访问 /api/agent/me 时调用
//        - 副作用：if licensed_until < now → agents.status='expired' + audit
//        - 返回：{ agent, daysToExpire } — daysToExpire<0 表示已过期；<30 前端显示 banner
//
//     2) ensurePendingCommissionSettled(userId)
//        - 任何用户访问 /api/wallet 或 /api/agent/commission 时调用
//        - 副作用：commission_history pending 超 7 天 → status='settled' + wallet.balance += amount
//        - 返回：{ settledCount, settledAmount }
//
//   替代 3 个 cron 脚本（cron-agent-expire / cron-settle-commission / cron-agent-license-remind），
//   原脚本保留作 admin 手工触发兜底（仅"长期不登录"边角场景用）。
//
// 约束（与陆衡 v1.5.0 persistence 字段契约一致）：
//   - db.agents[].licensedUntil  : ISO 8601 string
//   - db.agents[].status         : 'active' | 'paused' | 'expired' | 'disabled'
//   - db.commissionHistory[]     : { beneficiaryUserId, status, commissionCny, createdAt, settledAt, ... }
//   - db.userWallets[]           : { userId, balanceCny, pendingCny, withdrawnCny, spentCny, updatedAt }
//   - db.audit[]                 : 审计流水（懒触发的 settle / expire 都会记一条）

const SEVEN_DAYS_MS = 7 * 24 * 3600 * 1000;
const ONE_DAY_MS = 24 * 3600 * 1000;

/**
 * v1.5.1 林墨（NG: 取消 cron 懒触发）：
 * 懒检测 — 代理到期。被 GET /api/agent/me inline 调用。
 *
 * @param {Function} mutateDb  - 来自 deps 的 mutateDb（事务式写入 db 的回调形式）
 * @param {number}   userId    - 当前请求的 userId
 * @returns {Promise<{ agent: object|null, daysToExpire: number|null }>}
 *   - agent 为 null 表示不是代理身份（调用者短路返回）
 *   - daysToExpire 为 null 表示 licensedUntil 未设置；负数=已过期；正数=剩余天数
 */
export async function ensureAgentExpiryChecked(mutateDb, userId) {
  if (!mutateDb || !userId) return { agent: null, daysToExpire: null };
  return await mutateDb(async (db) => {
    const agent = (db.agents || []).find(a => Number(a.userId) === Number(userId));
    if (!agent) return { agent: null, daysToExpire: null };

    const now = Date.now();
    const until = agent.licensedUntil ? new Date(agent.licensedUntil).getTime() : null;
    if (!until || Number.isNaN(until)) {
      return { agent, daysToExpire: null };
    }
    const msLeft = until - now;
    // ceil 向上取（剩 0.3 天显示 1 天到期）；过期向下（已超过 1.2 天显示 -2）
    const daysToExpire = msLeft >= 0
      ? Math.ceil(msLeft / ONE_DAY_MS)
      : Math.floor(msLeft / ONE_DAY_MS);

    // 已过期且 status 非 expired/disabled → 自动转 expired + audit
    if (msLeft <= 0 && agent.status !== 'expired' && agent.status !== 'disabled') {
      const nowIso = new Date().toISOString();
      agent.status = 'expired';
      agent.updatedAt = nowIso;
      if (!Array.isArray(db.audit)) db.audit = [];
      db.audit.push({
        at: nowIso,
        type: 'agent.auto-expired-by-lazy-check',
        userId: Number(userId),
        agentId: agent.id,
        licensedUntil: agent.licensedUntil,
      });
    }
    return { agent, daysToExpire };
  });
}

/**
 * v1.5.1 林墨（NG: 取消 cron 懒触发）：
 * 懒检测 — 7 天保护期 pending → settled。被 GET /api/wallet & /api/agent/commission inline 调用。
 *
 * @param {Function} mutateDb  - 来自 deps 的 mutateDb
 * @param {number}   userId    - 当前请求的 userId
 * @returns {Promise<{ settledCount: number, settledAmount: number }>}
 */
export async function ensurePendingCommissionSettled(mutateDb, userId) {
  if (!mutateDb || !userId) return { settledCount: 0, settledAmount: 0 };
  return await mutateDb(async (db) => {
    const ch = Array.isArray(db.commissionHistory) ? db.commissionHistory : [];
    if (!Array.isArray(db.userWallets)) db.userWallets = [];

    // lazy init 空钱包（避免 settle 时找不到钱包丢钱）
    let w = db.userWallets.find(x => Number(x.userId) === Number(userId));
    if (!w) {
      w = {
        userId: Number(userId),
        balanceCny: 0, pendingCny: 0, withdrawnCny: 0, spentCny: 0,
        updatedAt: new Date().toISOString(),
      };
      db.userWallets.push(w);
    }

    const now = Date.now();
    let settledCount = 0;
    let settledAmount = 0;

    for (const c of ch) {
      if (Number(c.beneficiaryUserId) !== Number(userId)) continue;
      if (c.status !== 'pending') continue;
      const createdMs = c.createdAt ? new Date(c.createdAt).getTime() : 0;
      if (!createdMs || Number.isNaN(createdMs)) continue;
      if (now - createdMs < SEVEN_DAYS_MS) continue;

      const amount = Number(c.commissionCny) || 0;
      c.status = 'settled';
      c.settledAt = new Date().toISOString();
      w.balanceCny = Math.round((Number(w.balanceCny || 0) + amount) * 100) / 100;
      w.pendingCny = Math.max(0, Math.round((Number(w.pendingCny || 0) - amount) * 100) / 100);
      settledCount += 1;
      settledAmount += amount;
    }

    if (settledCount > 0) {
      const nowIso = new Date().toISOString();
      w.updatedAt = nowIso;
      if (!Array.isArray(db.audit)) db.audit = [];
      db.audit.push({
        at: nowIso,
        type: 'commission.lazy-settled',
        userId: Number(userId),
        count: settledCount,
        amount: Math.round(settledAmount * 100) / 100,
      });
    }
    return {
      settledCount,
      settledAmount: Math.round(settledAmount * 100) / 100,
    };
  });
}

export default { ensureAgentExpiryChecked, ensurePendingCommissionSettled };
