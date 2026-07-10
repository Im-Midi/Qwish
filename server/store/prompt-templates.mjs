// server/store/prompt-templates.mjs
//
// v1.3.51 DeepSeek Prompt 模板 store（沈喆 / 2026-05-25）
//
// 需求（NG）：admin 在后台能直接改 DeepSeek 出题 prompt 模板，不用改代码、不用重启。
//
// ===== 数据结构 =====
//   db.promptTemplates[]:
//   {
//     id: 'pt-<ts>-<rand>' | seed 时为 'default-<scenario>-<subject?>-<bucket?>',
//     scenario: 'knowledge-ladder',                 // 仅一种场景，扩展余地
//     subject: 'math'|'chinese'|'english'|...|null, // null = 通配该 scenario 全学科
//     ageBucket: '6-8'|'9-11'|'12-14'|'15-18'|null, // null = 通配
//     template: string,                             // 包含 {{var}} 变量
//     systemPart: string,                           // 可选：拆 system / user 两段
//     isDefault: boolean,                           // true = seed 出来的；admin 改写后会变 false
//     createdAt: ISO,
//     updatedAt: ISO,
//     updatedByAdminId: number|null,
//     version: number,                              // 每次 update +1
//     history: [{ template, systemPart, version, updatedAt, updatedByAdminId }],  // 最多 30 条
//     description: string,                          // admin 备注
//   }
//
// ===== 模板变量插值 =====
//   renderTemplate(tpl, vars) — {{key}} → vars[key]，缺失保留原 {{key}} 文本（便于调试）。
//   支持变量：subject / age / grade / stage / gradeLabel / difficulty / avoidBlock 等。
//
// ===== 匹配优先级（pickTemplateForRequest）=====
//   1) scenario + subject + ageBucket 完全匹配
//   2) scenario + subject + ageBucket=null
//   3) scenario + subject=null + ageBucket 匹配
//   4) scenario + subject=null + ageBucket=null（兜底）
//
// 命中 isDefault=true 的也算（首次启动 store 是空的，由 seedDefaults 灌入）。

import { randomUUID } from 'node:crypto';

const HISTORY_MAX = 30;
const VALID_BUCKETS = new Set(['6-8', '9-11', '12-14', '15-18', null]);

function nowIso() { return new Date().toISOString(); }
function newId() {
  return `pt-${Date.now()}-${randomUUID().slice(0, 8)}`;
}

// 把 age 数转成 bucket 字符串
export function ageToBucket(age) {
  const a = Number(age);
  if (!Number.isFinite(a)) return null;
  if (a <= 8) return '6-8';
  if (a <= 11) return '9-11';
  if (a <= 14) return '12-14';
  return '15-18';
}

// 模板变量插值 — {{key}} 替换；缺失保留 {{key}} 原样（避免 silent ""）
export function renderTemplate(tpl, vars = {}) {
  if (typeof tpl !== 'string') return '';
  return tpl.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k) => {
    if (Object.prototype.hasOwnProperty.call(vars, k) && vars[k] != null) {
      return String(vars[k]);
    }
    return `{{${k}}}`;
  });
}

function ensureCollection(db) {
  if (!Array.isArray(db.promptTemplates)) db.promptTemplates = [];
  return db.promptTemplates;
}

// 公开 API ----

export function listPromptTemplates(db, filter = {}) {
  const all = ensureCollection(db);
  let rows = all.slice();
  if (filter.scenario) rows = rows.filter(t => t.scenario === filter.scenario);
  if (filter.subject) rows = rows.filter(t => (t.subject || null) === filter.subject);
  if (typeof filter.ageBucket !== 'undefined') {
    rows = rows.filter(t => (t.ageBucket || null) === (filter.ageBucket || null));
  }
  // 不返回 history（list 视图不需要，详情才回）
  return rows.map(t => ({
    id: t.id,
    scenario: t.scenario,
    subject: t.subject || null,
    ageBucket: t.ageBucket || null,
    isDefault: !!t.isDefault,
    version: Number(t.version || 1),
    description: t.description || '',
    templatePreview: String(t.template || '').slice(0, 200),
    systemPartPreview: String(t.systemPart || '').slice(0, 120),
    updatedAt: t.updatedAt,
    updatedByAdminId: t.updatedByAdminId || null,
  }));
}

export function getPromptTemplate(db, id) {
  const all = ensureCollection(db);
  const t = all.find(x => x.id === id);
  if (!t) return null;
  return {
    ...t,
    history: Array.isArray(t.history) ? t.history.slice() : [],
  };
}

// upsert：id 存在 → 更新（写历史）；不存在 → 创建
//
// v1.3.53 沈喆（NG 强调）：**全局模板（subject=null, ageBucket=null）也要可编辑**。
// 本函数对 isDefault=true 的模板 PATCH **不做拒绝** — 只把 t.isDefault 置 false 标记"已被 admin 改过"。
// 想恢复 seed 默认 → 走 resetToDefault（POST /api/admin/prompt-templates/:id/reset）。
export function upsertPromptTemplate(db, data, opts = {}) {
  const all = ensureCollection(db);
  const adminId = opts.adminId || null;
  if (data.ageBucket != null && !VALID_BUCKETS.has(data.ageBucket)) {
    throw Object.assign(new Error(`ageBucket 非法：${data.ageBucket}（允许 6-8 / 9-11 / 12-14 / 15-18 / null）`), { status: 400 });
  }
  if (!data.scenario) throw Object.assign(new Error('scenario 必填'), { status: 400 });
  if (typeof data.template !== 'string' || !data.template.trim()) {
    throw Object.assign(new Error('template 必填且非空'), { status: 400 });
  }
  const now = nowIso();
  if (data.id) {
    const t = all.find(x => x.id === data.id);
    if (!t) throw Object.assign(new Error('模板不存在'), { status: 404 });
    // 显式：isDefault=true 不阻塞 PATCH（全局模板必须可编辑 — NG v1.3.53 强需求）
    // push 旧版本到 history
    if (!Array.isArray(t.history)) t.history = [];
    t.history.push({
      template: t.template,
      systemPart: t.systemPart || '',
      version: Number(t.version || 1),
      updatedAt: t.updatedAt,
      updatedByAdminId: t.updatedByAdminId || null,
    });
    if (t.history.length > HISTORY_MAX) t.history = t.history.slice(-HISTORY_MAX);
    // 字段更新
    t.template = String(data.template);
    if (typeof data.systemPart === 'string') t.systemPart = data.systemPart;
    if (typeof data.description === 'string') t.description = data.description;
    if (typeof data.subject !== 'undefined') t.subject = data.subject || null;
    if (typeof data.ageBucket !== 'undefined') t.ageBucket = data.ageBucket || null;
    t.isDefault = false; // admin 改过 → 标 false
    t.version = Number(t.version || 1) + 1;
    t.updatedAt = now;
    t.updatedByAdminId = adminId;
    return t;
  }
  // 创建
  const rec = {
    id: newId(),
    scenario: String(data.scenario),
    subject: data.subject || null,
    ageBucket: data.ageBucket || null,
    template: String(data.template),
    systemPart: typeof data.systemPart === 'string' ? data.systemPart : '',
    description: typeof data.description === 'string' ? data.description : '',
    isDefault: false,
    version: 1,
    createdAt: now,
    updatedAt: now,
    updatedByAdminId: adminId,
    history: [],
  };
  all.push(rec);
  return rec;
}

// resetToDefault: 把指定 id 的模板恢复到 DEFAULT_PROMPT_TEMPLATES 对应 seed 内容
// 若该 id 不是 seed 出来的（即用户新建的） → 返回 404
export function resetToDefault(db, id, defaults = []) {
  const all = ensureCollection(db);
  const t = all.find(x => x.id === id);
  if (!t) throw Object.assign(new Error('模板不存在'), { status: 404 });
  // 找 default 库里相同 scenario + subject + ageBucket 的 seed
  const seed = defaults.find(d =>
    d.scenario === t.scenario &&
    (d.subject || null) === (t.subject || null) &&
    (d.ageBucket || null) === (t.ageBucket || null)
  );
  if (!seed) {
    throw Object.assign(new Error('没有对应的默认模板可还原（自定义模板请直接删除）'), { status: 404 });
  }
  // push 当前到 history
  if (!Array.isArray(t.history)) t.history = [];
  t.history.push({
    template: t.template,
    systemPart: t.systemPart || '',
    version: Number(t.version || 1),
    updatedAt: t.updatedAt,
    updatedByAdminId: t.updatedByAdminId || null,
    note: 'reset-snapshot',
  });
  if (t.history.length > HISTORY_MAX) t.history = t.history.slice(-HISTORY_MAX);
  // 覆盖
  t.template = seed.template;
  t.systemPart = seed.systemPart || '';
  t.isDefault = true;
  t.version = Number(t.version || 1) + 1;
  t.updatedAt = nowIso();
  return t;
}

export function listVersions(db, id) {
  const t = (ensureCollection(db)).find(x => x.id === id);
  if (!t) return [];
  return Array.isArray(t.history) ? t.history.slice() : [];
}

// 出题时按 scenario + subject + ageBucket 找最匹配模板
export function pickTemplateForRequest(db, { scenario, subject, ageBucket }) {
  const all = ensureCollection(db);
  const cands = all.filter(t => t.scenario === scenario);
  if (!cands.length) return null;
  // 优先级 4 层（subj + bucket | subj + null | null + bucket | null + null）
  const order = [
    t => (t.subject || null) === subject && (t.ageBucket || null) === ageBucket,
    t => (t.subject || null) === subject && (t.ageBucket || null) == null,
    t => (t.subject || null) == null && (t.ageBucket || null) === ageBucket,
    t => (t.subject || null) == null && (t.ageBucket || null) == null,
  ];
  for (const pred of order) {
    const hit = cands.find(pred);
    if (hit) return hit;
  }
  return null;
}

// seed 默认模板（启动时灌入；只在 store 里没有同 key 的时候插）
// defaults: [{ scenario, subject, ageBucket, template, systemPart, description }]
export function seedDefaultsIfMissing(db, defaults = []) {
  const all = ensureCollection(db);
  let inserted = 0;
  for (const d of defaults) {
    const exists = all.some(t =>
      t.scenario === d.scenario &&
      (t.subject || null) === (d.subject || null) &&
      (t.ageBucket || null) === (d.ageBucket || null)
    );
    if (exists) continue;
    const now = nowIso();
    all.push({
      id: `default-${d.scenario}-${d.subject || 'all'}-${d.ageBucket || 'all'}`,
      scenario: d.scenario,
      subject: d.subject || null,
      ageBucket: d.ageBucket || null,
      template: d.template,
      systemPart: d.systemPart || '',
      description: d.description || '',
      isDefault: true,
      version: 1,
      createdAt: now,
      updatedAt: now,
      updatedByAdminId: null,
      history: [],
    });
    inserted++;
  }
  return inserted;
}

export const __internal = {
  HISTORY_MAX,
  VALID_BUCKETS,
  newId,
  renderTemplate,
};
