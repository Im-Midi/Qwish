// server/store/persistence/prompt-template-backups.mjs
//
// v1.7.2 陆衡：prompt_template_backups 表 schemaInit + hydrate + persist
//
// 背景（dead DDL 第 23 坑预防）：
//   件4（prompt 模板备份）v1.7.2 引入 db.promptTemplateBackups[]，admin-extra.mjs
//   POST /api/admin/prompt-templates/backup push 快照（FIFO 保留 3），还原走列表。
//   但这个数组从未落库 —— DATA_STORE=mysql 下重启即丢，admin 看不到历史备份、无法还原。
//   本模块为治本：DDL + hydrator + persister + barrel 注册 4 件齐。
//
// 模式（与 prompt-templates 同构，JSON 快照型；KEEP-set DELETE + UPSERT）：
//   templates 是 db.promptTemplates 的深拷贝快照（可能较大）→ LONGTEXT，JSON.stringify 存。
//
// 第 11 坑（缺表 fallback）：缺表 ER_NO_SUCH_TABLE → 静默降级，不阻塞 boot。
//
// 字段映射（db.promptTemplateBackups[].* ↔ prompt_template_backups.*）：
//   id            ↔ id            (PK，admin 生成 `pbk-<ts>-<uuid8>`)
//   at            ↔ at
//   note          ↔ note
//   adminId       ↔ admin_id
//   templateCount ↔ template_count
//   templates     ↔ templates     (LONGTEXT，JSON 快照)

import { registerHydrator, registerPersister, registerSchemaInit } from '../mysql-store.mjs';

const DDL_PROMPT_TEMPLATE_BACKUPS = `CREATE TABLE IF NOT EXISTS prompt_template_backups (
  id VARCHAR(96) NOT NULL PRIMARY KEY,
  at DATETIME(3) NULL,
  note VARCHAR(200) NOT NULL DEFAULT '',
  admin_id INT NULL,
  template_count INT NOT NULL DEFAULT 0,
  templates LONGTEXT NULL,
  INDEX idx_ptb_at (at)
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

function parseTemplates(raw) {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const j = JSON.parse(raw);
      return Array.isArray(j) ? j : [];
    } catch { return []; }
  }
  return [];
}

registerSchemaInit(async (conn) => {
  await conn.query(DDL_PROMPT_TEMPLATE_BACKUPS);
});

registerHydrator(async (conn, db) => {
  try {
    const [rows] = await conn.query(
      `SELECT id, at, note, admin_id, template_count, templates
       FROM prompt_template_backups ORDER BY at`
    );
    db.promptTemplateBackups = rows.map(r => ({
      id: r.id,
      at: toIso(r.at),
      note: r.note || '',
      adminId: toNum(r.admin_id),
      templateCount: Number(r.template_count || 0),
      templates: parseTemplates(r.templates),
    }));
  } catch (e) {
    if (e && e.code === 'ER_NO_SUCH_TABLE') {
      db.promptTemplateBackups = Array.isArray(db.promptTemplateBackups) ? db.promptTemplateBackups : [];
      return;
    }
    throw e;
  }
});

registerPersister(async (conn, db) => {
  const list = Array.isArray(db.promptTemplateBackups) ? db.promptTemplateBackups : [];
  const keepIds = list.map(b => (b && b.id != null ? String(b.id) : null)).filter(Boolean);
  // KEEP-set DELETE（FIFO 删掉的旧备份真删行）
  if (keepIds.length) {
    const placeholders = keepIds.map(() => '?').join(',');
    await conn.query(`DELETE FROM prompt_template_backups WHERE id NOT IN (${placeholders})`, keepIds);
  } else {
    await conn.query('DELETE FROM prompt_template_backups');
  }
  for (const b of list) {
    if (!b || b.id == null) continue;
    await conn.execute(
      `INSERT INTO prompt_template_backups (id, at, note, admin_id, template_count, templates)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         at=VALUES(at),
         note=VALUES(note),
         admin_id=VALUES(admin_id),
         template_count=VALUES(template_count),
         templates=VALUES(templates)`,
      [
        String(b.id).slice(0, 96),
        b.at ? new Date(b.at) : null,
        String(b.note || '').slice(0, 200),
        toNum(b.adminId),
        Number(b.templateCount || (Array.isArray(b.templates) ? b.templates.length : 0)),
        JSON.stringify(Array.isArray(b.templates) ? b.templates : []),
      ]
    );
  }
});
