// server/routes/admin-equipment.mjs
// v1.3.46 装备管理后台 — 韩明 + 叶澜（NG 拍板需求）
// "管理员通过后台上传新装备完成迭代（不再依赖代码改）"
//
// 11 档品质 enum（顺序：低 → 高）：
//   white / green / darkgreen / blue / darkblue / purple / darkpurple
//   / yellow / darkyellow / red / darkred
//
// 历史兼容（common/uncommon/rare/epic/legendary 5 档 → 11 档映射）：
//   common -> white, uncommon -> green, rare -> blue, epic -> purple, legendary -> red
//
// 数据轨：db.equipmentItems（admin-extra.mjs 已 seed 135 条带 setId 的模板）
// 字段扩展：
//   - rarity: 字符串 11 档 enum（旧数据/旧字符串自动归一）
//   - iconUrl: 装备图标 URL（/assets/equipment/<file> 或外链）
//   - bonusStats: 第二组属性（%加成，可选）
//   - hidden: 软删
//   - enabled: 是否启用（默认 true）
//   - updatedAt: ISO
//
// 6 个新 endpoint：
//   GET    /api/admin/equipments            列表 + 分页 + 筛选
//   GET    /api/admin/equipments/:id        详情
//   POST   /api/admin/equipments            新增
//   PATCH  /api/admin/equipments/:id        编辑
//   DELETE /api/admin/equipments/:id        软删（hidden=true）
//   POST   /api/admin/equipments/roll       roll 工具（随机品质+属性）
//   POST   /api/admin/equipments/upload-icon  上传图标（base64 简版，无 multer 依赖）
//
// 不破坏：v1.3.45 套装 set bonus / v1.3.13 装备穿戴 toggle / v1.3.15 stat-pill bonus / v1.3.44 admin dark mode

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { EQUIPMENT_SLOTS } from '../game-logic.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const ICON_DIR = path.join(REPO_ROOT, 'public', 'assets', 'equipment');

// ============================================================================
// 11 档品质 enum（NG 拍板 2026-05-24）
// ============================================================================

export const RARITY_TIERS = Object.freeze([
  'white',       // 0 最差
  'green',       // 1
  'darkgreen',   // 2
  'blue',        // 3
  'darkblue',    // 4
  'purple',      // 5
  'darkpurple',  // 6
  'yellow',      // 7
  'darkyellow',  // 8
  'red',         // 9
  'darkred',     // 10 最佳
]);

const RARITY_SET = new Set(RARITY_TIERS);

// 旧 5 档 → 新 11 档兼容映射
const LEGACY_RARITY_MAP = Object.freeze({
  common: 'white',
  uncommon: 'green',
  rare: 'blue',
  epic: 'purple',
  legendary: 'red',
});

// 数字 1..11 → 11 档（兼容 v1.3.0 数字 rarity）
const NUMERIC_RARITY_MAP = Object.freeze({
  1: 'white', 2: 'green', 3: 'darkgreen', 4: 'blue', 5: 'darkblue',
  6: 'purple', 7: 'darkpurple', 8: 'yellow', 9: 'darkyellow', 10: 'red', 11: 'darkred',
});

// 任意 rarity 值 → 11 档 enum
export function normalizeRarity(input) {
  if (input == null || input === '') return 'white';
  if (typeof input === 'number' && NUMERIC_RARITY_MAP[input]) return NUMERIC_RARITY_MAP[input];
  const s = String(input).toLowerCase().trim();
  if (RARITY_SET.has(s)) return s;
  if (LEGACY_RARITY_MAP[s]) return LEGACY_RARITY_MAP[s];
  const n = Number(s);
  if (Number.isFinite(n) && NUMERIC_RARITY_MAP[n]) return NUMERIC_RARITY_MAP[n];
  return 'white';
}

// 11 档 → 数字 1..11（兼容老 equipRarityClass 等数字 API）
export function rarityToNumber(rarity) {
  const r = normalizeRarity(rarity);
  return RARITY_TIERS.indexOf(r) + 1;
}

// roll 权重表（NG 给的概率梯度）
const RARITY_ROLL_WEIGHTS = Object.freeze([
  { r: 'white',      w: 50.0 },
  { r: 'green',      w: 20.0 },
  { r: 'darkgreen',  w: 10.0 },
  { r: 'blue',       w:  8.0 },
  { r: 'darkblue',   w:  5.0 },
  { r: 'purple',     w:  3.0 },
  { r: 'darkpurple', w:  2.0 },
  { r: 'yellow',     w:  1.0 },
  { r: 'darkyellow', w:  0.5 },
  { r: 'red',        w:  0.3 },
  { r: 'darkred',    w:  0.2 },
]);

function rollRarity() {
  const total = RARITY_ROLL_WEIGHTS.reduce((s, x) => s + x.w, 0);
  let roll = Math.random() * total;
  for (const { r, w } of RARITY_ROLL_WEIGHTS) {
    if ((roll -= w) <= 0) return r;
  }
  return 'white';
}

// roll 属性：根据品质给基础 stat range
function rollBaseStats(rarity) {
  const tier = rarityToNumber(rarity); // 1..11
  const base = 2 + Math.floor(tier * 1.5);      // 3.5..18.5
  const variance = Math.max(1, Math.floor(tier * 0.8));
  const r = () => base + Math.floor(Math.random() * variance * 2) - variance;
  return {
    hp:             Math.max(0, r()),
    attack:         Math.max(0, r()),
    defense:        Math.max(0, r()),
    specialAttack:  Math.max(0, r()),
    specialDefense: Math.max(0, r()),
    speed:          Math.max(0, r()),
    critical:       Math.random() < (tier / 22) ? Math.floor(Math.random() * (1 + tier)) : 0,
    dodge:          Math.random() < (tier / 22) ? Math.floor(Math.random() * (1 + tier)) : 0,
  };
}

function rollBonusStats(rarity) {
  const tier = rarityToNumber(rarity);
  // 高品质才有 % 加成
  if (tier < 5) return {};
  const pct = Math.max(1, Math.floor(tier - 4)); // 5档=1%, 11档=7%
  return { allPct: pct };
}

// ============================================================================
// helpers
// ============================================================================

const ALLOWED_SLOTS = new Set(EQUIPMENT_SLOTS);

function stripHtml(s) {
  return String(s == null ? '' : s)
    .replace(/<[^>]*>/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const STAT_KEYS = ['hp', 'attack', 'defense', 'specialAttack', 'specialDefense', 'speed', 'critical', 'dodge'];
function sanitizeStats(input) {
  const src = (input && typeof input === 'object') ? input : {};
  const out = {};
  for (const k of STAT_KEYS) {
    const alias = { atk: 'attack', def: 'defense', spAtk: 'specialAttack', spDef: 'specialDefense', spd: 'speed', crit: 'critical' };
    const v = src[k] ?? src[Object.keys(alias).find(a => alias[a] === k) || ''];
    const n = Number(v);
    if (Number.isFinite(n) && n !== 0) out[k] = Math.max(-9999, Math.min(9999, Math.floor(n)));
  }
  return out;
}

function sanitizeBonus(input) {
  const src = (input && typeof input === 'object') ? input : {};
  const out = {};
  if (Number.isFinite(Number(src.allPct))) out.allPct = Math.max(-100, Math.min(200, Number(src.allPct)));
  for (const k of STAT_KEYS) {
    const v = src[k];
    const n = Number(v);
    if (Number.isFinite(n) && n !== 0) out[k] = Math.max(-100, Math.min(200, Math.floor(n)));
  }
  if (Number.isFinite(Number(src.critRate))) out.critRate = Math.max(0, Math.min(100, Number(src.critRate)));
  return out;
}

function buildEquipmentRecord(input, opts = {}) {
  const slot = String(input?.slot || '').toLowerCase();
  if (!ALLOWED_SLOTS.has(slot)) {
    const err = new Error(`非法槽位：${slot}，必须是 ${[...ALLOWED_SLOTS].join('/')} 之一`);
    err.status = 400;
    throw err;
  }
  const rarity = normalizeRarity(input?.rarity);
  return {
    name: stripHtml(input?.name || '装备').slice(0, 40) || '装备',
    slot,
    rarity,
    setId: input?.setId ? stripHtml(String(input.setId)).slice(0, 60) : null,
    iconUrl: input?.iconUrl ? stripHtml(String(input.iconUrl)).slice(0, 500) : null,
    baseStats: sanitizeStats(input?.baseStats),
    bonusStats: sanitizeBonus(input?.bonusStats),
    enabled: input?.enabled === undefined ? true : !!input.enabled,
    hidden: !!input?.hidden,
    description: input?.description ? stripHtml(input.description).slice(0, 300) : '',
    ...(opts.preserveCreatedAt && input?.createdAt ? { createdAt: input.createdAt } : {}),
  };
}

function nextEquipmentId(db) {
  const arr = Array.isArray(db.equipmentItems) ? db.equipmentItems : [];
  let max = 0;
  for (const it of arr) {
    const n = Number(it.id);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return max + 1;
}

// 数据迁移：把老 5 档 rarity 升级到 11 档（运行时 lazy，不改库文件）
// 命中条件：rarity 不在 11 档 enum 内（含旧 common/uncommon/rare/epic/legendary、数字、空）
function migrateRarityIfNeeded(item) {
  if (!item) return;
  const cur = item.rarity;
  if (typeof cur === 'string' && RARITY_SET.has(cur)) return;
  item.rarity = normalizeRarity(cur);
}

// ============================================================================
// 上传图标：base64 简版（无 multer 依赖）
// ============================================================================
// POST body: { filename, base64 }（dataURL 也可，自动去前缀）
// 保存到 public/assets/equipment/<id>-<safeFilename>，返回 url 路径

function saveIconBase64({ filename, base64, id }) {
  if (!filename || !base64) {
    throw Object.assign(new Error('filename + base64 必填'), { status: 400 });
  }
  const safeBase = String(filename).replace(/[^\w.\-]/g, '_').slice(0, 80);
  if (!/\.(png|jpe?g|gif|webp|svg)$/i.test(safeBase)) {
    throw Object.assign(new Error('图标仅支持 png/jpg/gif/webp/svg'), { status: 400 });
  }
  // 去 dataURL 前缀
  let payload = String(base64);
  const m = payload.match(/^data:[^;]+;base64,(.*)$/);
  if (m) payload = m[1];
  const buf = Buffer.from(payload, 'base64');
  if (buf.length === 0) throw Object.assign(new Error('base64 解码为空'), { status: 400 });
  if (buf.length > 2 * 1024 * 1024) throw Object.assign(new Error('图标大小超 2MB'), { status: 400 });
  mkdirSync(ICON_DIR, { recursive: true });
  const prefix = id ? `${id}-` : `${Date.now()}-`;
  const fname = `${prefix}${safeBase}`;
  const dest = path.join(ICON_DIR, fname);
  writeFileSync(dest, buf);
  return `/assets/equipment/${fname}`;
}

// ============================================================================
// 主注册函数
// ============================================================================

export function registerAdminEquipmentRoutes(app, deps = {}) {
  const { requireAdmin, loadDb, mutateDb } = deps;
  if (!requireAdmin || !loadDb || !mutateDb) {
    throw new Error('[admin-equipment] registerAdminEquipmentRoutes 需要 { requireAdmin, loadDb, mutateDb }');
  }

  // 1. GET /api/admin/equipments — 列表 + 分页 + 筛选
  app.get('/api/admin/equipments', requireAdmin, async (req, res, next) => {
    try {
      const db = await loadDb();
      const items = Array.isArray(db.equipmentItems) ? db.equipmentItems : [];
      // 运行时迁移老数据
      for (const it of items) migrateRarityIfNeeded(it);

      const page = Math.max(1, Number(req.query.page) || 1);
      const pageSize = Math.max(1, Math.min(500, Number(req.query.pageSize) || 50));
      const search = req.query.search ? String(req.query.search).toLowerCase() : '';
      const slot = req.query.slot ? String(req.query.slot).toLowerCase() : '';
      const rarity = req.query.rarity ? normalizeRarity(req.query.rarity) : '';
      const setId = req.query.setId ? String(req.query.setId) : '';
      const sort = String(req.query.sort || 'createdAt-desc');
      const includeHidden = req.query.includeHidden === '1' || req.query.includeHidden === 'true';

      let rows = items.slice();
      if (!includeHidden) rows = rows.filter(it => !it.hidden);
      if (search) rows = rows.filter(it => String(it.name || '').toLowerCase().includes(search));
      if (slot) rows = rows.filter(it => it.slot === slot);
      if (rarity) rows = rows.filter(it => normalizeRarity(it.rarity) === rarity);
      if (setId) rows = rows.filter(it => it.setId === setId);

      // 排序
      const rarityOrder = (r) => RARITY_TIERS.indexOf(normalizeRarity(r));
      switch (sort) {
        case 'name':            rows.sort((a, b) => String(a.name).localeCompare(String(b.name))); break;
        case 'rarity-asc':      rows.sort((a, b) => rarityOrder(a.rarity) - rarityOrder(b.rarity)); break;
        case 'rarity-desc':     rows.sort((a, b) => rarityOrder(b.rarity) - rarityOrder(a.rarity)); break;
        case 'createdAt-asc':   rows.sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || ''))); break;
        case 'createdAt-desc':
        default:                rows.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      }
      const total = rows.length;
      const slice = rows.slice((page - 1) * pageSize, page * pageSize);
      res.json({
        total, page, pageSize, sort,
        rarities: RARITY_TIERS,
        slots: [...ALLOWED_SLOTS],
        equipments: slice.map(it => ({
          id: it.id,
          name: it.name,
          slot: it.slot,
          rarity: normalizeRarity(it.rarity),
          setId: it.setId || null,
          iconUrl: it.iconUrl || null,
          baseStats: it.baseStats || {},
          bonusStats: it.bonusStats || {},
          enabled: it.enabled !== false,
          hidden: !!it.hidden,
          description: it.description || '',
          createdAt: it.createdAt || null,
          updatedAt: it.updatedAt || null,
          source: it.source || 'admin',
        })),
      });
    } catch (err) { next(err); }
  });

  // 2. GET /api/admin/equipments/:id — 详情
  app.get('/api/admin/equipments/:id', requireAdmin, async (req, res, next) => {
    try {
      const db = await loadDb();
      const items = Array.isArray(db.equipmentItems) ? db.equipmentItems : [];
      const it = items.find(x => String(x.id) === String(req.params.id));
      if (!it) return res.status(404).json({ error: '装备不存在' });
      migrateRarityIfNeeded(it);
      res.json({
        equipment: {
          ...it,
          rarity: normalizeRarity(it.rarity),
        },
      });
    } catch (err) { next(err); }
  });

  // 3. POST /api/admin/equipments — 新增
  app.post('/api/admin/equipments', requireAdmin, async (req, res, next) => {
    try {
      const body = req.body || {};
      const tpl = buildEquipmentRecord(body);
      const result = await mutateDb(async (db) => {
        if (!Array.isArray(db.equipmentItems)) db.equipmentItems = [];
        const id = nextEquipmentId(db);
        const record = {
          id,
          ...tpl,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          source: 'admin',
        };
        db.equipmentItems.push(record);

        // 如果带 iconBase64 + iconFilename，落盘到 public/assets/equipment/
        if (body.iconBase64 && body.iconFilename) {
          try {
            const url = saveIconBase64({ filename: body.iconFilename, base64: body.iconBase64, id });
            record.iconUrl = url;
          } catch (e) {
            // 图标失败不阻断创建，仅日志
            console.warn('[admin-equipment] saveIconBase64 失败:', e.message);
          }
        }

        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: 'admin-equipment-create',
          adminId: req.session?.userId,
          equipmentId: id,
          name: record.name,
          slot: record.slot,
          rarity: record.rarity,
        });

        return record;
      });
      res.json({ ok: true, equipment: result });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // 4. PATCH /api/admin/equipments/:id — 编辑
  app.patch('/api/admin/equipments/:id', requireAdmin, async (req, res, next) => {
    try {
      const id = req.params.id;
      const body = req.body || {};
      const result = await mutateDb(async (db) => {
        const items = Array.isArray(db.equipmentItems) ? db.equipmentItems : (db.equipmentItems = []);
        const it = items.find(x => String(x.id) === String(id));
        if (!it) throw Object.assign(new Error('装备不存在'), { status: 404 });

        // 部分更新（每个字段都可选）
        if (body.name !== undefined) it.name = stripHtml(body.name).slice(0, 40);
        if (body.slot !== undefined) {
          const s = String(body.slot).toLowerCase();
          if (!ALLOWED_SLOTS.has(s)) throw Object.assign(new Error('非法槽位'), { status: 400 });
          it.slot = s;
        }
        if (body.rarity !== undefined) it.rarity = normalizeRarity(body.rarity);
        if (body.setId !== undefined) it.setId = body.setId ? stripHtml(String(body.setId)).slice(0, 60) : null;
        if (body.iconUrl !== undefined) it.iconUrl = body.iconUrl ? stripHtml(String(body.iconUrl)).slice(0, 500) : null;
        if (body.baseStats !== undefined) it.baseStats = sanitizeStats(body.baseStats);
        if (body.bonusStats !== undefined) it.bonusStats = sanitizeBonus(body.bonusStats);
        if (body.enabled !== undefined) it.enabled = !!body.enabled;
        if (body.hidden !== undefined) it.hidden = !!body.hidden;
        if (body.description !== undefined) it.description = stripHtml(body.description).slice(0, 300);
        it.updatedAt = new Date().toISOString();

        if (body.iconBase64 && body.iconFilename) {
          try {
            const url = saveIconBase64({ filename: body.iconFilename, base64: body.iconBase64, id: it.id });
            it.iconUrl = url;
          } catch (e) {
            console.warn('[admin-equipment] saveIconBase64 失败:', e.message);
          }
        }

        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: 'admin-equipment-update',
          adminId: req.session?.userId,
          equipmentId: it.id,
        });

        return it;
      });
      res.json({ ok: true, equipment: result });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // 5. DELETE /api/admin/equipments/:id — 软删
  app.delete('/api/admin/equipments/:id', requireAdmin, async (req, res, next) => {
    try {
      const id = req.params.id;
      const hard = req.query.hard === '1' || req.query.hard === 'true';
      const result = await mutateDb(async (db) => {
        const items = Array.isArray(db.equipmentItems) ? db.equipmentItems : [];
        const idx = items.findIndex(x => String(x.id) === String(id));
        if (idx === -1) throw Object.assign(new Error('装备不存在'), { status: 404 });
        let removed;
        if (hard) {
          removed = items.splice(idx, 1)[0];
        } else {
          items[idx].hidden = true;
          items[idx].updatedAt = new Date().toISOString();
          removed = items[idx];
        }
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: hard ? 'admin-equipment-hard-delete' : 'admin-equipment-soft-delete',
          adminId: req.session?.userId,
          equipmentId: id,
        });
        return removed;
      });
      res.json({ ok: true, equipment: result });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // 6. POST /api/admin/equipments/roll — roll 工具
  //    body: { count?: 1..20, save?: bool, slot?: string, namePrefix?: string }
  //    返回随机品质 + 随机属性。save=true 时直接持久化为新模板。
  app.post('/api/admin/equipments/roll', requireAdmin, async (req, res, next) => {
    try {
      const body = req.body || {};
      const count = Math.max(1, Math.min(20, Number(body.count) || 1));
      const wantSlot = body.slot && ALLOWED_SLOTS.has(String(body.slot).toLowerCase())
        ? String(body.slot).toLowerCase() : null;
      const namePrefix = body.namePrefix ? String(body.namePrefix).slice(0, 20) : 'Roll';
      const wantSave = !!body.save;

      const SLOT_NAMES = {
        helmet: '盔', armor: '甲', greaves: '胫', boots: '靴',
        gloves: '手', pauldrons: '肩', necklace: '项', ring: '戒', mask: '面',
      };
      const slotsAll = [...ALLOWED_SLOTS];

      const rolls = [];
      for (let i = 0; i < count; i++) {
        const slot = wantSlot || slotsAll[Math.floor(Math.random() * slotsAll.length)];
        const rarity = rollRarity();
        const baseStats = rollBaseStats(rarity);
        const bonusStats = rollBonusStats(rarity);
        const name = `${namePrefix}${SLOT_NAMES[slot] || ''}·${rarity}`;
        rolls.push({ name, slot, rarity, baseStats, bonusStats });
      }

      if (wantSave) {
        const saved = await mutateDb(async (db) => {
          if (!Array.isArray(db.equipmentItems)) db.equipmentItems = [];
          const out = [];
          for (const r of rolls) {
            const id = nextEquipmentId(db);
            const rec = {
              id,
              name: r.name,
              slot: r.slot,
              rarity: r.rarity,
              setId: null,
              iconUrl: null,
              baseStats: r.baseStats,
              bonusStats: r.bonusStats,
              enabled: true,
              hidden: false,
              description: 'roll 生成',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              source: 'admin-roll',
            };
            db.equipmentItems.push(rec);
            out.push(rec);
          }
          db.audit = Array.isArray(db.audit) ? db.audit : [];
          db.audit.push({
            at: new Date().toISOString(),
            type: 'admin-equipment-roll-save',
            adminId: req.session?.userId,
            count: out.length,
          });
          return out;
        });
        return res.json({ ok: true, saved: true, rolls: saved });
      }
      res.json({ ok: true, saved: false, rolls });
    } catch (err) { next(err); }
  });

  // 7. POST /api/admin/equipments/upload-icon — 上传图标（base64 简版）
  //    body: { filename, base64, equipmentId? }
  //    成功返回 { url }
  app.post('/api/admin/equipments/upload-icon', requireAdmin, async (req, res, next) => {
    try {
      const body = req.body || {};
      const url = saveIconBase64({
        filename: body.filename,
        base64: body.base64,
        id: body.equipmentId || null,
      });
      // 如果指定 equipmentId，自动写到 iconUrl
      if (body.equipmentId) {
        await mutateDb(async (db) => {
          const items = Array.isArray(db.equipmentItems) ? db.equipmentItems : [];
          const it = items.find(x => String(x.id) === String(body.equipmentId));
          if (it) {
            it.iconUrl = url;
            it.updatedAt = new Date().toISOString();
          }
        });
      }
      res.json({ ok: true, url });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // 健康自检
  app.get('/api/admin/equipments/_health', requireAdmin, (req, res) => {
    res.json({
      ok: true,
      module: 'admin-equipment',
      version: '1.3.46',
      rarities: RARITY_TIERS,
      slots: [...ALLOWED_SLOTS],
      iconDir: existsSync(ICON_DIR) ? ICON_DIR : `${ICON_DIR} (将首次写入时创建)`,
      endpoints: [
        'GET    /api/admin/equipments',
        'GET    /api/admin/equipments/:id',
        'POST   /api/admin/equipments',
        'PATCH  /api/admin/equipments/:id',
        'DELETE /api/admin/equipments/:id',
        'POST   /api/admin/equipments/roll',
        'POST   /api/admin/equipments/upload-icon',
      ],
    });
  });
}

export default registerAdminEquipmentRoutes;
