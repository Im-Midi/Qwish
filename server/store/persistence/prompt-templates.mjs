// server/store/persistence/prompt-templates.mjs
// v1.4.0 沈喆：prompt_templates 真表 hydrate/persist
//
// 背景（NG v1.3.55 实测 root cause）：
//   v1.3.51 引入 db.promptTemplates 数组 + admin 后台编辑入口，但 mysql-store.mjs loadDb
//   完全不持久化 promptTemplates（line 188 db 解构无此字段），mutateDb 写入只在内存，
//   saveMysqlDb 不落 SQL → 每次 server 重启或集群另一台节点 hydrate 都看不到，
//   admin "prompt 编辑器看不到内容" 是必然现象。v1.3.55 三层兜底（自愈 seed + ephemeral）
//   是临时绷带；v1.4.0 本模块为治本：独立表 prompt_templates + hydrator/persister 接管。
//
// 职责：
//   * hydrate：从 prompt_templates 表读 → 挂到 db.promptTemplates 数组（覆盖任何旧内存值）
//   * persist：把 db.promptTemplates 数组 UPSERT 回 prompt_templates 表
//   * ephemeral 模板（_ephemeral === true，三层兜底的 HARDCODED 临时返回）不入库
//
// 表 DDL：DDL_PROMPT_TEMPLATES 在 server/store/extended-schema.mjs（ensureExtendedSchema 自动建表）
//
// 兼容 / 容错（第 11 坑：缺表/缺列必须 fallback，不阻塞 boot）：
//   * 表不存在（ER_NO_SUCH_TABLE）：hydrator 给 db.promptTemplates=[] 静默返回，等 ensureExtendedSchema 下次建
//   * history 列可能写入时是 JSON string / null：parse 兜底
//   * persister 单行失败不阻塞其它行（用 try/catch 包裹每行 execute，记 warn 继续）

import { registerHydrator, registerPersister } from '../mysql-store.mjs';

function toIsoOrNull(v) {
  if (v == null) return null;
  if (typeof v === 'string') return v;
  if (typeof v?.toISOString === 'function') return v.toISOString();
  return null;
}

function parseHistory(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const j = JSON.parse(raw);
      return Array.isArray(j) ? j : [];
    } catch { return []; }
  }
  return [];
}

registerHydrator(async (conn, db) => {
  try {
    const [rows] = await conn.query(
      'SELECT id, scenario, subject, age_bucket, template, description, version, is_global, history, updated_at FROM prompt_templates'
    );
    db.promptTemplates = rows.map(r => ({
      id: r.id,
      scenario: r.scenario,
      subject: r.subject || null,
      ageBucket: r.age_bucket || null,
      template: r.template,
      description: r.description || null,
      version: Number(r.version || 1),
      isGlobal: !!r.is_global,
      // 标记从 DB 来的"真"模板（用于 admin 路由区分 ephemeral / 真行）
      // isDefault：seed id pattern 是 `default-<scenario>-...`，按 id 推回
      isDefault: typeof r.id === 'string' && r.id.startsWith('default-'),
      systemPart: '', // 现表未拆 systemPart 列（v1.3.51 store 也用空串），暂留空兼容
      history: parseHistory(r.history),
      createdAt: null, // DDL 未存 createdAt 列，留 null 保持字段形状
      updatedAt: toIsoOrNull(r.updated_at),
      updatedByAdminId: null, // DDL 未存 admin id 列，留 null（audit 日志另查 db.audit）
    }));
  } catch (e) {
    // 第 11 坑：表不存在静默兜底（ensureExtendedSchema 下次建表后下次 hydrate 就有了）
    if (e && (e.code === 'ER_NO_SUCH_TABLE' || /doesn't exist/i.test(e.message || ''))) {
      db.promptTemplates = [];
      return;
    }
    throw e;
  }
});

registerPersister(async (conn, db) => {
  const list = Array.isArray(db.promptTemplates) ? db.promptTemplates : [];
  for (const t of list) {
    if (!t || !t.id) continue;
    if (t._ephemeral) continue; // ephemeral 不入库（三层兜底临时返回，没有真行身份）
    try {
      const isGlobal = (t.subject == null && t.ageBucket == null) ? 1 : 0;
      await conn.execute(
        `INSERT INTO prompt_templates (id, scenario, subject, age_bucket, template, description, version, is_global, history, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS JSON), CURRENT_TIMESTAMP(3))
         ON DUPLICATE KEY UPDATE
           scenario=VALUES(scenario),
           subject=VALUES(subject),
           age_bucket=VALUES(age_bucket),
           template=VALUES(template),
           description=VALUES(description),
           version=VALUES(version),
           is_global=VALUES(is_global),
           history=VALUES(history),
           updated_at=CURRENT_TIMESTAMP(3)`,
        [
          String(t.id).slice(0, 96),
          String(t.scenario || 'knowledge-ladder').slice(0, 32),
          t.subject ? String(t.subject).slice(0, 32) : null,
          t.ageBucket ? String(t.ageBucket).slice(0, 32) : null,
          String(t.template || ''),
          t.description ? String(t.description).slice(0, 256) : null,
          Number(t.version || 1),
          isGlobal,
          JSON.stringify(Array.isArray(t.history) ? t.history.slice(-30) : []),
        ]
      );
    } catch (e) {
      // 缺表也别阻塞 saveDb（第 11 坑）；单行错误也别影响其它行
      if (e && (e.code === 'ER_NO_SUCH_TABLE' || /doesn't exist/i.test(e.message || ''))) {
        console.warn('[persistence/prompt-templates] prompt_templates 表不存在，跳过 persist（等下次 ensureExtendedSchema 建表）');
        return;
      }
      console.warn(`[persistence/prompt-templates] persist 单行失败 id=${t.id}: ${e.message}`);
    }
  }
});
