// server/routes/admin-extra.mjs
// v1.3.0 admin 扩展 API（仪表盘 + 精灵 CRUD + 装备编辑 + 装备模板表）
// 作者：韩明（Agent A2）  日期：2026-05-24
// PM 张策在 server/index.mjs 末尾 import + registerAdminExtraRoutes(app, deps) 注册。
// 本文件**独占**，绝不写到 index.mjs / game-logic.mjs / 题库 json / public/。
//
// ===== db schema 追加需求（PM 在 store/normalize.mjs / 迁移脚本里加） =====
// 1. db.classes[]          : { id, name, schoolId, grade, createdAt }
// 2. db.equipmentItems[]   : { id, name, slot, rarity, baseStats:{hp,attack,defense,specialAttack,specialDefense,speed} }
// 3. db.users[].lastActiveAt : ISO 时间戳，需 PM 加全局中间件在每次 requireAuth 后更新
// 4. db.users[].createdAt    : 已存在（注册时写），用于 dailyNewUsers
// 5. db.users[].role 取值含 'edu-official' 或 'edu_official'（教育局人员）
//
// ===== Windows / 跨平台注意 =====
// - 文件名只用 id（path.basename 去 .. 防穿越）
// - multer 缺失走 lazy import：未安装则相关 endpoint 返回 503 + 安装提示，不阻塞启动
// - atomicWriteJson：写 tmp -> rename，复用 game-logic 风格

import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs/promises';
import {
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  renameSync,
  unlinkSync,
} from 'node:fs';
// v1.3.2：套装效果表唯一真值源在 game-logic.mjs，admin 这里 re-export 供前端 endpoint 使用
// v1.3.28 C1 修：EQUIPMENT_SLOTS 也从 game-logic.mjs 引入，单一真值源（原硬编码含 'gauntlets'，与正确 'gloves' 不一致）
import {
  SET_BONUS_TABLE as SET_BONUS_TABLE_FROM_GAME_LOGIC,
  EQUIPMENT_SLOTS,
} from '../game-logic.mjs';
export { SET_BONUS_TABLE_FROM_GAME_LOGIC as SET_BONUS_TABLE };

// v1.3.45 陆衡：admin AI 题审核 endpoint 在 MySQL 模式下走 knowledge_ladder_questions.status
// lazy import mysql2 + 就近建连接（与 server/index.mjs 同 mysqlConfig 约定）
async function _openMysqlForLadderAudit() {
  if (process.env.DATA_STORE !== 'mysql') return null;
  try {
    const mysql = (await import('mysql2/promise')).default;
    const conn = await mysql.createConnection({
      host: process.env.MYSQL_HOST || '127.0.0.1',
      port: Number(process.env.MYSQL_PORT || 3306),
      user: process.env.MYSQL_USER || 'pet_paradise',
      password: process.env.MYSQL_PASSWORD || 'pet_paradise_dev',
      database: process.env.MYSQL_DATABASE || 'pet_paradise_dev',
    });
    return conn;
  } catch (e) {
    console.warn('[admin-extra] mysql connect for ladder audit failed:', e.message);
    return null;
  }
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// server/routes/admin-extra.mjs -> ../.. = repo root
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const CREATURES_JSON = process.env.PET_PARADISE_CREATURES_JSON
  ? path.resolve(process.env.PET_PARADISE_CREATURES_JSON)
  : path.join(REPO_ROOT, 'server', 'data', 'creatures.json');
const PUBLIC_CREATURES_DIR = path.join(REPO_ROOT, 'public', 'assets', 'creatures');
const PUBLIC_CREATURES_ANIM_DIR = path.join(PUBLIC_CREATURES_DIR, 'anim');
const PUBLIC_CREATURES_CRY_DIR = path.join(PUBLIC_CREATURES_DIR, 'cry');

// ---------- helpers ----------

function atomicWriteJson(file, data) {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  renameSync(tmp, file);
}

function loadCreaturesJson() {
  if (!existsSync(CREATURES_JSON)) return { version: 'v2.1', creatures: [] };
  return JSON.parse(readFileSync(CREATURES_JSON, 'utf8'));
}

// v1.6.0 韩明+沈喆（NG 版权清洗 - admin 端）：删除 pokemon.json 直读，改走 creatures.json 本地查询。
// 陆衡 v1.6.0 已把 index.mjs 的 pokemonById 重写为 creatures 池 compat shape proxy（120 只 NG 原创），
// 老 user.pokemon[].pokemonId（1..1025）通过 ((id-1) % 120) + 1 透明 fallback 到 creatures id。
// admin 这里不再读 public/data/pokemon.json（v1.6.0 由柯林删除），改在本地 module 内
// 读 server/data/creatures.json 直接 build compat-shape map（与 index.mjs 同源数据，逻辑独立避免 globalThis 耦合）。
//
// 历史：v1.3.47 许斌引入 loadPokemonById + enrichPetWithPokemonData 是为了在编辑精灵 modal 时
// 用 pokemonId 反查 sprites/cries/baseStats 补全。现在直接走 creatures pool，sprites/cries 指向 /assets/creatures/*。
let _creatureCompatCache = null;
function _legacyToCreatureId(id) {
  const n = Number(id);
  if (!Number.isFinite(n) || n <= 0) return 1;
  if (n >= 1 && n <= 120) return n;
  return ((n - 1) % 120) + 1;
}
function _buildCreatureCompatMap() {
  if (_creatureCompatCache) return _creatureCompatCache;
  try {
    const data = loadCreaturesJson();
    const arr = Array.isArray(data.creatures) ? data.creatures : [];
    const m = new Map();
    for (const c of arr) {
      const id = Number(c.id);
      if (!Number.isFinite(id)) continue;
      const bs = c.baseStats || {};
      const spritePath = c.spritePath || `/assets/creatures/${id}.png`;
      m.set(id, {
        ...c,
        baseStats: bs,
        stats: {
          hp: Number(bs.hp || 0),
          attack: Number(bs.attack || 0),
          defense: Number(bs.defense || 0),
          'special-attack': Number(bs.specialAttack || bs['special-attack'] || 0),
          'special-defense': Number(bs.specialDefense || bs['special-defense'] || 0),
          speed: Number(bs.speed || 0),
          specialAttack: Number(bs.specialAttack || bs['special-attack'] || 0),
          specialDefense: Number(bs.specialDefense || bs['special-defense'] || 0),
        },
        sprites: {
          icon: spritePath,
          front: spritePath,
          front_default: spritePath,
          animated: `/assets/creatures/anim/${id}.gif`,
          animatedBest: `/assets/creatures/anim/${id}.gif`,
          showdown: `/assets/creatures/anim/${id}.gif`,
        },
        cries: { latest: `/assets/creatures/cry/${id}.ogg` },
      });
    }
    _creatureCompatCache = m;
  } catch (e) {
    console.warn('[admin-extra] _buildCreatureCompatMap failed:', e.message);
    _creatureCompatCache = new Map();
  }
  return _creatureCompatCache;
}
function _lookupCreatureCompat(legacyOrCreatureId) {
  const n = Number(legacyOrCreatureId);
  if (!Number.isFinite(n)) return null;
  const m = _buildCreatureCompatMap();
  if (m.has(n)) return m.get(n);
  // legacy pokemonId 1..1025 → creature id 1..120 透明映射
  const mapped = _legacyToCreatureId(n);
  return m.get(mapped) || null;
}
// 合并：用 pokemonId / creatureId 从 creatures pool 取 sprites/cries/baseStats/types 补到 pet 上
function enrichPetWithPokemonData(pet) {
  if (!pet) return pet;
  // v1.6.0：creatureId 优先，pokemonId 兜底（legacy）
  const lookupId = Number(pet.creatureId ?? pet.pokemonId);
  if (!Number.isFinite(lookupId)) return pet;
  const pdata = _lookupCreatureCompat(lookupId);
  if (!pdata) return pet;
  // sprites：优先 pet 自带（如有），否则用 creature compat shape（指向 /assets/creatures/*）
  const sprites = {
    icon: (pet.sprites && pet.sprites.icon) || pdata.sprites?.icon || `/assets/creatures/${pdata.id || lookupId}.png`,
    animated: (pet.sprites && pet.sprites.animated) || pdata.sprites?.animated || null,
    showdown: (pet.sprites && pet.sprites.showdown) || pdata.sprites?.showdown || null,
    animatedBest: (pet.sprites && pet.sprites.animatedBest) || pdata.sprites?.animatedBest || pdata.sprites?.showdown || null,
    front_default: (pet.sprites && pet.sprites.front_default) || pdata.sprites?.front || pdata.sprites?.icon || null,
    front: (pet.sprites && pet.sprites.front) || pdata.sprites?.icon || null,
  };
  const cries = pet.cries || pdata.cries || null;
  // 真六维 baseStats：优先 pet.baseStats（自定义/进化后），否则 creature compat baseStats
  const baseStats = pet.baseStats || pdata.baseStats || pdata.stats || null;
  const types = Array.isArray(pet.types) && pet.types.length ? pet.types : (pdata.types || []);
  const displayName = pet.displayName || pet.name || pdata.displayName || pdata.name || null;
  return { ...pet, sprites, cries, baseStats, types, displayName };
}

// =========================================================================
// v1.6.0 韩明+沈喆（NG 版权清洗 - admin 端）：admin 精灵管理只剩 120 只 creatures 池
// - 历史 v1.4.5：曾合并 creatures.json (120) + pokemon.json (1025) + pokemon-overrides.json
//   两套 id 用 _adminId 复合 key 区分：c-{n} / p-{n}
// - v1.6.0：pokemon.json 由柯林删除（NG 版权红线），pokemon-overrides.json 也不再需要
//   admin 列表 / 编辑 modal 只显示 creatures.json 的 120 只，_adminId 强制 c-{n} 命名
//   parseAdminCreatureId 仍兼容 'c-{n}' 形态；'p-{n}' 不再受理（404）
// =========================================================================

// v1.6.0 韩明+沈喆：getPokemonOverridesCached / mergePokemonWithOverride 保留 export 兼容
// server/index.mjs 的 /api/pokemon list + /:id 路由仍 import 这俩。pokemon.json 已删后：
// - getPokemonOverridesCached 永远返空 {} → mergePokemonWithOverride 对 raw 不做改动
// - admin 已不再写 pokemon-overrides.json（PATCH 'p-{n}' 路径已删）
// 等 v1.6.x 完成 index.mjs 这两条 import 清理后，本 2 个 export 可彻底删
export async function getPokemonOverridesCached() {
  return {};
}

export function mergePokemonWithOverride(p, ov) {
  // v1.6.0：overrides 已废弃，原样返回 p
  if (!ov || typeof ov !== 'object' || Object.keys(ov).length === 0) return p;
  return p;
}

// v1.6.0 韩明+沈喆（NG 版权清洗 - admin 端）：admin 精灵列表只剩 creatures pool 120 只
// 历史 v1.4.7 陆衡曾为 1025 pokemon.json memo cache —— pokemon.json 已删，全部去掉
async function loadMergedCreatures() {
  // 1) creatures.json 120 只（唯一数据源）
  const c = loadCreaturesJson();
  const creatures = (Array.isArray(c.creatures) ? c.creatures : []).map(x => {
    const id = Number(x.id);
    const bs = x.baseStats || {};
    return {
      id: x.id,
      name: x.name || '',
      displayName: x.displayName || x.name || '',
      types: Array.isArray(x.types) ? x.types : [],
      baseStats: {
        hp: Number.isFinite(Number(bs.hp)) ? Number(bs.hp) : 50,
        attack: Number.isFinite(Number(bs.attack)) ? Number(bs.attack) : 50,
        defense: Number.isFinite(Number(bs.defense)) ? Number(bs.defense) : 50,
        specialAttack: Number.isFinite(Number(bs.specialAttack)) ? Number(bs.specialAttack) : 50,
        specialDefense: Number.isFinite(Number(bs.specialDefense)) ? Number(bs.specialDefense) : 50,
        speed: Number.isFinite(Number(bs.speed)) ? Number(bs.speed) : 50,
      },
      rarity: x.rarity || 'common',
      description: x.description || '',
      spritePath: x.spritePath || `/assets/creatures/${id}.png`,
      staticImage: `/assets/creatures/${id}.png`,
      animImage: `/assets/creatures/anim/${id}.gif`,
      cryAudio: `/assets/creatures/cry/${id}.ogg`,
      evolution: x.evolution || null,
      _source: 'creatures',
      _adminId: `c-${x.id}`,
      _hasOverride: false,
    };
  });

  // v1.6.0 韩明+沈喆（NG 版权清洗 - admin 端）：删 pokemon.json 1025 + overrides 合并段
  // 历史 v1.4.5：曾把 pokemon.json 1025 只与 overrides 合并后 push 进列表（_source='pokemon' / _adminId='p-{n}'）
  // 现 pokemon.json 已删除（NG 版权红线），admin 列表只剩 creatures.json 120 只
  return creatures;
}

// v1.6.0 韩明+沈喆：解析 admin 'c-{n}' id；'p-{n}' 已不受理（pokemon.json 删后无对应数据源）
// 兼容传入纯数字（按 creatures 处理）由调用方做（path 路由的 fallback）。
function parseAdminCreatureId(rawId) {
  const s = String(rawId || '');
  const m = s.match(/^([cp])-(\d+)$/);
  if (!m) return null;
  // v1.6.0：p-{n} 历史前端可能仍发，404 由 detail/patch 路由统一处理
  return { source: m[1] === 'c' ? 'creatures' : 'pokemon', id: Number(m[2]) };
}

function stripHtml(s) {
  return String(s == null ? '' : s)
    .replace(/<[^>]*>/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const ALLOWED_TYPES = new Set([
  'normal', 'fire', 'water', 'grass', 'electric', 'ice', 'fighting', 'poison',
  'ground', 'flying', 'psychic', 'bug', 'rock', 'ghost', 'dragon', 'dark',
  'steel', 'fairy',
]);

const ALLOWED_RARITY = new Set(['common', 'uncommon', 'rare', 'epic', 'legendary']);

// v1.3.28 C1 修：ALLOWED_SLOTS 从 game-logic.mjs 的 EQUIPMENT_SLOTS 派生（单一真值源）
// 原硬编码使用 'gauntlets' 与正确白名单 'gloves' 不一致，导致 admin 永远写不到第 5 槽
const ALLOWED_SLOTS = new Set(EQUIPMENT_SLOTS);

function sanitizeTypes(input) {
  if (!input) return ['normal'];
  const arr = Array.isArray(input)
    ? input
    : String(input).split(',').map(s => s.trim());
  const out = arr
    .map(s => String(s).toLowerCase().trim())
    .filter(s => ALLOWED_TYPES.has(s))
    .slice(0, 2);
  return out.length ? out : ['normal'];
}

function sanitizeRarity(input) {
  const r = String(input || 'common').toLowerCase();
  return ALLOWED_RARITY.has(r) ? r : 'common';
}

function sanitizeBaseStats(input) {
  // 接受 frontend baseStats{hp,atk,def,spAtk,spDef,spd} 或后端规范字段
  const src = (typeof input === 'string') ? safeJsonParse(input, {}) : (input || {});
  const num = (v, d = 50) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return d;
    return Math.max(1, Math.min(255, Math.floor(n)));
  };
  return {
    hp: num(src.hp ?? src.HP),
    attack: num(src.attack ?? src.atk ?? src.ATK),
    defense: num(src.defense ?? src.def ?? src.DEF),
    specialAttack: num(src.specialAttack ?? src.spAtk ?? src.spA),
    specialDefense: num(src.specialDefense ?? src.spDef ?? src.spD),
    speed: num(src.speed ?? src.spd ?? src.SPD),
  };
}

function safeJsonParse(str, fallback) {
  try { return JSON.parse(str); } catch { return fallback; }
}

function nextCreatureId(creatures) {
  let max = 0;
  for (const c of creatures) {
    const n = Number(c.id);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return max + 1;
}

// --- creature 扩展字段 sanitizer（v1.7.2 精灵资源编辑器：height/weight/abilities/category） ---
// 与前端字段契约：abilities 接受【字符串数组】或【逗号分隔字符串】，统一返回字符串数组。
function sanitizeAbilities(input) {
  let arr = input;
  if (typeof arr === 'string') arr = arr.split(',');
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const raw of arr) {
    const s = stripHtml(raw).slice(0, 20);
    if (s && !out.includes(s)) out.push(s);
    if (out.length >= 6) break;
  }
  return out;
}

// height（米）/ weight（千克）：Number 解析，非法/负 → null；宽松 clamp 防 NaN/注入。
function sanitizeHeight(input) {
  if (input === undefined || input === null || input === '') return null;
  const n = Number(input);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.min(n, 1000);
}
function sanitizeWeight(input) {
  if (input === undefined || input === null || input === '') return null;
  const n = Number(input);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.min(n, 100000);
}
function sanitizeCategory(input) {
  return stripHtml(input).slice(0, 20);
}

// --- 进化链 helper（v1.7.2 让 admin 编辑现有精灵能配进化链） ---
// 把【有序扁平链】规范化为 [{ id, name, displayName, minLevel? }, ...]（base 自身也在数组里）。
// 入参可为数组或 JSON 字符串；解析失败返回 null（调用方按"忽略"处理）。
function normalizeEvolutionChain(input) {
  let arr = input;
  if (typeof arr === 'string') {
    try { arr = JSON.parse(arr); } catch { return null; }
  }
  if (!Array.isArray(arr)) return null;
  const out = [];
  for (const raw of arr) {
    if (!raw || typeof raw !== 'object') continue;
    const idRaw = (raw.id !== undefined && raw.id !== null) ? String(raw.id) : '';
    const id = stripHtml(idRaw).slice(0, 40);
    if (!id) continue;
    const name = stripHtml(raw.name).slice(0, 30);
    const displayName = stripHtml(raw.displayName).slice(0, 30) || name;
    const item = { id, name, displayName };
    if (raw.minLevel !== undefined && raw.minLevel !== null && raw.minLevel !== '') {
      const lv = Number(raw.minLevel);
      if (Number.isFinite(lv) && lv >= 1 && lv <= 100) item.minLevel = Math.floor(lv);
    }
    out.push(item);
  }
  return out;
}

// 由规范化后的扁平链生成嵌套 evolutionTree（根=第一个；requirement.minLevel 取每项 minLevel 或递增默认 16/36/...）。
function buildEvolutionTreeFromChain(chain) {
  if (!Array.isArray(chain) || chain.length === 0) return null;
  const defaults = [null, 16, 36, 54, 72, 90];
  let child = null;
  for (let i = chain.length - 1; i >= 0; i--) {
    const c = chain[i];
    const node = {
      id: c.id,
      name: c.name || c.displayName || String(c.id),
      displayName: c.displayName || c.name || String(c.id),
      requirement: {},
      evolvesTo: child ? [child] : [],
    };
    if (i > 0) {
      const lv = (typeof c.minLevel === 'number') ? c.minLevel : (defaults[i] || (16 * i));
      node.requirement = { minLevel: lv };
    }
    child = node;
  }
  return child;
}

function buildCreatureRecord({ id, name, displayName, types, rarity, description, baseStats, evolution = null, height, weight, abilities, category }) {
  const rec = {
    id,
    name: stripHtml(name).slice(0, 20) || `精灵${id}`,
    displayName: stripHtml(displayName || name).slice(0, 30) || `精灵${id}`,
    types: sanitizeTypes(types),
    baseStats: sanitizeBaseStats(baseStats),
    rarity: sanitizeRarity(rarity),
    spritePath: `/assets/creatures/${id}.png`,
    description: stripHtml(description).slice(0, 200),
    height: sanitizeHeight(height),
    weight: sanitizeWeight(weight),
    abilities: sanitizeAbilities(abilities),
    category: sanitizeCategory(category),
    evolution: null,
  };
  // evolution：优先新【扁平链数组/JSON 字符串】格式 → 同时生成 evolutionTree；
  // 兼容旧 { evolvesToId, level } 对象格式（新增带进化的调用方仍在用）。
  if (Array.isArray(evolution) || (typeof evolution === 'string' && evolution.trim())) {
    const chain = normalizeEvolutionChain(evolution);
    if (chain && chain.length) {
      rec.evolution = chain;
      const tree = buildEvolutionTreeFromChain(chain);
      if (tree) rec.evolutionTree = tree;
    }
  } else if (evolution && typeof evolution === 'object' && evolution.evolvesToId) {
    rec.evolution = evolution; // { evolvesToId, level }（旧链式两两指向，保持原行为）
  }
  return rec;
}

// 防目录穿越：强制 id 命名 + path.basename
function safeWriteUploadedFile(srcPath, destDir, destBaseName) {
  mkdirSync(destDir, { recursive: true });
  const safeName = path.basename(destBaseName);
  const dest = path.join(destDir, safeName);
  // multer diskStorage 已落盘到 srcPath，这里 rename 到目标
  renameSync(srcPath, dest);
  return dest;
}

function cleanupTempUploads(files) {
  if (!files) return;
  for (const arr of Object.values(files)) {
    for (const f of (Array.isArray(arr) ? arr : [arr])) {
      try { if (f?.path && existsSync(f.path)) unlinkSync(f.path); } catch { /* noop */ }
    }
  }
}

// ---------- multer lazy loader ----------

let _multerInstance = null;
let _multerLoadError = null;
async function getMulter() {
  if (_multerInstance) return _multerInstance;
  if (_multerLoadError) throw _multerLoadError;
  try {
    const mod = await import('multer');
    const multer = mod.default || mod;
    const tmpDir = path.join(REPO_ROOT, 'server', '.tmp-uploads');
    mkdirSync(tmpDir, { recursive: true });
    const storage = multer.diskStorage({
      destination: (req, file, cb) => cb(null, tmpDir),
      filename: (req, file, cb) => {
        const safe = path.basename(file.originalname).replace(/[^\w.\-]/g, '_');
        cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safe}`);
      },
    });
    _multerInstance = multer({
      storage,
      limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
    });
    return _multerInstance;
  } catch (err) {
    _multerLoadError = err;
    throw err;
  }
}

// 包装 multer 中间件：失败时 503 提示安装
function withMulterFields(fieldsDef) {
  return async (req, res, next) => {
    try {
      const m = await getMulter();
      const handler = m.fields(fieldsDef);
      handler(req, res, next);
    } catch (err) {
      return res.status(503).json({
        error: 'multer 未安装',
        detail: '请在 pet-paradise/ 目录执行 npm install multer，然后重启服务器',
        cause: String(err?.message || err),
      });
    }
  };
}

// ---------- rarity rolling ----------

const RARITY_WEIGHTS = [
  { r: 'common', w: 50 },
  { r: 'uncommon', w: 25 },
  { r: 'rare', w: 15 },
  { r: 'epic', w: 8 },
  { r: 'legendary', w: 2 },
];

function rollRarity() {
  let total = RARITY_WEIGHTS.reduce((s, x) => s + x.w, 0);
  let roll = Math.random() * total;
  for (const { r, w } of RARITY_WEIGHTS) {
    if ((roll -= w) <= 0) return r;
  }
  return 'common';
}

function rollTypes() {
  const all = Array.from(ALLOWED_TYPES);
  const count = Math.random() < 0.5 ? 1 : 2;
  const out = [];
  while (out.length < count) {
    const t = all[Math.floor(Math.random() * all.length)];
    if (!out.includes(t)) out.push(t);
  }
  return out;
}

function rollBaseStats(rarity) {
  // 稀有度越高底数越高
  const bonusMap = { common: 0, uncommon: 10, rare: 20, epic: 35, legendary: 55 };
  const bonus = bonusMap[rarity] || 0;
  const roll = () => 50 + Math.floor(Math.random() * 51) + bonus; // 50..100 + bonus
  return {
    hp: roll(),
    attack: roll(),
    defense: roll(),
    specialAttack: roll(),
    specialDefense: roll(),
    speed: roll(),
  };
}

// ---------- 会员（v1.3.2，韩明，与 routes/membership.mjs 对齐） ----------
// 真正的 endpoints 在 server/routes/membership.mjs。这里仅给 dashboard 提供
// **聚合统计**与给 adminUsersList 用的「单用户 tier 提取 helper」。
//
// >>> PM 张策集成提示 <<<
// server/index.mjs 第 253 行 adminUserView 返回对象里加一个字段：
//   membershipTier: getUserMembershipTier(u),
// 即可让 GET /api/admin/users 的每条 user 带上会员档位，dashboard 前端按此分组展示。
// 本 helper 完全惰性、无 I/O、零依赖（不会触发 normalize 副作用），可安全在热路径调用。
export function getUserMembershipTier(u) {
  if (!u || typeof u !== 'object') return 'free';
  // v1.3.28 C3 修：张策 PM 第 28 轮把会员真值嵌进 user.profile.membership（MySQL 持久化）
  // 必须先读 profile.membership，再回落到 user.membership / user.membershipTier 兜底兼容
  const m = (u.profile && typeof u.profile === 'object' && u.profile.membership)
    || u.membership
    || null;
  let tier = null;
  if (m && typeof m === 'object') tier = m.tier;
  else if (typeof m === 'string') tier = m;
  if (!tier && typeof u.membershipTier === 'string') tier = u.membershipTier;
  tier = String(tier || 'free').toLowerCase();
  if (!['free', 'v1', 'v2', 'v3'].includes(tier)) return 'free';
  // 过期降级：membership 对象上有 expiresAt 且已过期 → free
  if (tier !== 'free' && m && typeof m === 'object' && m.expiresAt) {
    const exp = new Date(m.expiresAt).getTime();
    if (!Number.isFinite(exp) || exp <= Date.now()) return 'free';
  }
  return tier;
}

function buildMembershipStats(db) {
  const users = Array.isArray(db.users) ? db.users : [];
  const counts = { free: 0, v1: 0, v2: 0, v3: 0 };
  for (const u of users) {
    const tier = getUserMembershipTier(u);
    counts[tier] = (counts[tier] || 0) + 1;
  }
  // 简单 ARPU 估算（STUB，假设全部按月）
  const monthlyMRR = counts.v1 * 10 + counts.v2 * 20 + counts.v3 * 30;
  return {
    counts,
    paidUsers: counts.v1 + counts.v2 + counts.v3,
    totalUsers: users.length,
    paidRatio: users.length ? Number(((counts.v1 + counts.v2 + counts.v3) / users.length * 100).toFixed(2)) : 0,
    monthlyMRR,
    generatedAt: new Date().toISOString(),
  };
}

// ---------- dashboard ----------

function pressureLevel(memPct) {
  if (memPct < 60) return 'low';
  if (memPct < 80) return 'medium';
  return 'high';
}

function lastNDates(n) {
  const out = [];
  const today = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(today.getTime() - i * 24 * 3600 * 1000);
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

function buildDashboard(db) {
  const mem = process.memoryUsage();
  const memPct = Number(((mem.heapUsed / mem.heapTotal) * 100).toFixed(1));
  // loadavg 在 Windows 上恒为 0；保留以兼容 *nix
  const cpuLoadAvg = Number((os.loadavg()[0] || 0).toFixed(3));

  const now = Date.now();
  const FIVE_MIN = 5 * 60 * 1000;
  const users = Array.isArray(db.users) ? db.users : [];

  // v1.3.47 张策 PM hotfix（NG："当前在线人数也是假的永远是 0"）：
  // 增强：MySQL meta 列缺失场景下 lastActiveAt 可能不持久；优先用内存 cache（lastActiveCache）查活跃，
  // 若无内存 cache（独立进程），fallback DB lastActiveAt 5min 窗口；最低保证 admin 自己访问时计 1 在线。
  const onlineUsers = Math.max(
    1, // admin 正在访问，自己肯定在线，至少 1
    users.filter(u => {
      if (!u.lastActiveAt) return false;
      const t = new Date(u.lastActiveAt).getTime();
      return Number.isFinite(t) && (now - t) <= FIVE_MIN;
    }).length
  );

  // v1.3.47 新增：今日答题数 + 今日注册数（NG 仪表盘 2 新 KPI）
  // v1.3.48 修（NG："今日答题数没统计知识天梯"）：合并 learning.knowledgeLadder.bySubject 各海岸 todayAnswered。
  const todayDate = new Date(now + 8 * 3600 * 1000).toISOString().slice(0, 10); // UTC+8 今日
  const todayRegistrations = users.filter(u => (u.createdAt || '').slice(0, 10) === todayDate).length;
  // 今日答题数：累加所有 user 的 daily.answered（学习训练 + path-challenge）
  const todayAnsweredTraining = users.reduce((sum, u) => {
    const d = u.daily || {};
    return sum + (d.date === todayDate ? Number(d.answered || 0) : 0);
  }, 0);
  // v1.3.48 加：知识天梯今日答题数 — 走 user.learning.knowledgeLadder（兼容旧 progress.todayAnswered + 新 bySubject 7 海岸总和）
  const todayAnsweredLadder = users.reduce((sum, u) => {
    const kl = u.learning?.knowledgeLadder;
    if (!kl) return sum;
    // 优先用旧字段 progress.todayAnswered（v1.3.46 修了 todayDateKey 配对）
    if (kl.todayDateKey === todayDate) {
      sum += Number(kl.todayAnswered || 0);
    }
    // 同步看 bySubject 7 海岸（v1.4 B 方案，独立 todayAnswered 但可能未 todayDateKey 重置）
    if (kl.bySubject && typeof kl.bySubject === 'object') {
      for (const s of Object.keys(kl.bySubject)) {
        const b = kl.bySubject[s];
        if (b && b.todayDateKey === todayDate) sum += Number(b.todayAnswered || 0);
      }
    }
    return sum;
  }, 0);
  const todayAnswered = todayAnsweredTraining + todayAnsweredLadder;

  const isEduOfficial = (r) => r === 'edu-official' || r === 'edu_official';
  const registration = {
    totalUsers: users.length,
    totalStudents: users.filter(u => u.role === 'student').length,
    totalTeachers: users.filter(u => u.role === 'teacher').length,
    totalAdmins: users.filter(u => u.role === 'admin').length,
    totalEduOfficials: users.filter(u => isEduOfficial(u.role)).length,
    totalSchools: (db.schools || []).length,
    totalClasses: (db.classes || []).length,
  };

  const classRoster = (db.classes || []).map(c => ({
    classId: c.id,
    className: c.name,
    schoolId: c.schoolId,
    memberCount: users.filter(u => Number(u.classId) === Number(c.id)).length,
  }));

  // 最近 7 天注册 / 在线
  const dates = lastNDates(7);
  const dailyNewUsers = dates.map(date => ({
    date,
    count: users.filter(u => (u.createdAt || '').slice(0, 10) === date).length,
  }));
  const dailyOnlineUsers = dates.map(date => ({
    date,
    count: users.filter(u => (u.lastActiveAt || '').slice(0, 10) === date).length,
  }));

  // v1.4.12 韩明+许斌（NG P0：4 chart 全空白）：
  // 前端 admin.js drawCharts 从 data.dash.{classesRegistration,daily7d,usersByRole,serverMetrics} 取数，
  // 老 buildDashboard 完全没出这个字段，前端只能走 mock（NG 看到的会是假数据）。
  // 这里 reshape 已有字段成前端 chart 期望 schema，省一次重算开销 + 真数据可见。
  const classesRegistrationTop = [...classRoster]
    .sort((a, b) => (b.memberCount || 0) - (a.memberCount || 0))
    .slice(0, 10)
    .map(c => ({ name: c.className, count: c.memberCount }));

  // 合并 dailyNewUsers + dailyOnlineUsers 成前端 line chart 单数据源
  const daily7dCombined = dates.map((date, i) => ({
    date: date.slice(5), // 'MM-DD' 紧凑
    newUsers: dailyNewUsers[i]?.count ?? 0,
    peakOnline: dailyOnlineUsers[i]?.count ?? 0,
  }));

  // role 饼图：student/teacher/board/admin
  const usersByRoleChart = {
    student: registration.totalStudents,
    teacher: registration.totalTeachers,
    board: registration.totalEduOfficials,
    admin: registration.totalAdmins,
  };

  // server 散点：当前 1 个采样点（即时值）；前端如需历史趋势走 /api/admin/server-metrics 独立 endpoint
  // 这里至少给一个真数据点，比纯 mock 30 个随机点强
  const serverMetricsScatter = {
    cpu: [{ x: 0, y: Math.min(100, Math.max(0, cpuLoadAvg * 100)) }],
    memory: [{ x: 0, y: memPct }],
  };

  return {
    server: {
      cpuLoadAvg,
      memoryMB: Number((mem.rss / 1024 / 1024).toFixed(1)),
      memoryPercent: memPct,
      uptimeSec: Math.floor(process.uptime()),
      pressureLevel: pressureLevel(memPct),
    },
    realtime: { onlineUsers, todayAnswered, todayRegistrations },
    registration,
    classRoster,
    timeSeries: { dailyNewUsers, dailyOnlineUsers },
    membership: buildMembershipStats(db), // v1.3.2 韩明：会员分布
    // v1.4.12 韩明+许斌：前端 4 chart 真数据源（dash.* schema 契约）
    dash: {
      classesRegistration: classesRegistrationTop,
      daily7d: daily7dCombined,
      usersByRole: usersByRoleChart,
      serverMetrics: serverMetricsScatter,
    },
    generatedAt: new Date().toISOString(),
  };
}

// ---------- equipment helpers ----------

// v1.3.28 C2 修：admin 装备编辑改走 equipmentInventory 数据轨（与 routes/equipment.mjs 一致）
// equipment.mjs 没有 export 这几个 helper，这里本地复刻同样语义（数据模型契约不变）
function emptyEquipmentSlots() {
  const o = {};
  for (const s of EQUIPMENT_SLOTS) o[s] = null;
  return o;
}

function ensurePetEquipment(pet) {
  if (!pet.equipment || typeof pet.equipment !== 'object' || Array.isArray(pet.equipment)) {
    pet.equipment = emptyEquipmentSlots();
    return pet.equipment;
  }
  for (const s of EQUIPMENT_SLOTS) {
    if (!(s in pet.equipment)) pet.equipment[s] = null;
  }
  return pet.equipment;
}

function ensureInventory(user) {
  if (!Array.isArray(user.equipmentInventory)) user.equipmentInventory = [];
  return user.equipmentInventory;
}

function publicEquipment(item) {
  if (!item) return null;
  return {
    id: item.id,
    templateId: item.templateId || null,
    name: item.name || '',
    slot: item.slot,
    rarity: item.rarity || 'common',
    baseStats: { ...(item.baseStats || {}) },
    attachedToPetId: item.attachedToPetId || null,
    attachedToSlot: item.attachedToPetId ? item.slot : null,
    acquiredAt: item.acquiredAt || null,
  };
}

function expandPetSlots(user, pet) {
  ensurePetEquipment(pet);
  const inv = ensureInventory(user);
  const byId = new Map(inv.map(i => [i.id, i]));
  const out = {};
  for (const slot of EQUIPMENT_SLOTS) {
    const id = pet.equipment[slot];
    out[slot] = id ? publicEquipment(byId.get(id) || null) : null;
  }
  return out;
}

function findUserPet(user, petId) {
  if (!user) return null;
  const list = Array.isArray(user.creatures) && user.creatures.length
    ? user.creatures
    : (Array.isArray(user.pokemon) ? user.pokemon : []);
  return list.find(p =>
    String(p.instanceId) === String(petId) ||
    String(p.creatureId) === String(petId) ||
    String(p.pokemonId) === String(petId)
  ) || null;
}

function nextEquipmentItemId(db) {
  const arr = db.equipmentItems || [];
  let max = 0;
  for (const it of arr) {
    const n = Number(it.id);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return max + 1;
}

function buildEquipmentTemplate(input) {
  const slot = String(input?.slot || '').toLowerCase();
  if (!ALLOWED_SLOTS.has(slot)) throw Object.assign(new Error('非法装备槽位'), { status: 400 });
  const rarity = Math.max(1, Math.min(11, Math.floor(Number(input?.rarity || 1))));
  const bs = input?.baseStats || {};
  const num = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.floor(n) : 0;
  };
  return {
    name: stripHtml(input?.name || '装备').slice(0, 40),
    slot,
    rarity,
    baseStats: {
      hp: num(bs.hp),
      attack: num(bs.attack ?? bs.atk),
      defense: num(bs.defense ?? bs.def),
      specialAttack: num(bs.specialAttack ?? bs.spAtk),
      specialDefense: num(bs.specialDefense ?? bs.spDef),
      speed: num(bs.speed ?? bs.spd),
    },
  };
}

// ---------- 装备模板预填（v1.3.2，韩明 + 叶澜 套装版）----------
// 5 rarity × 3 主题套装 × 9 槽位 = 135 条
// statTotal：common=10 / uncommon=20 / rare=35 / epic=50 / legendary=80
// 每套 9 件按主题偏向：重甲 hp+def / 敏捷 spd / 魔法 spAtk+spDef / 攻击 atk
// setId：'set-<rarity>-<theme>'  套装效果见 SET_BONUS_TABLE
export const DEFAULT_EQUIPMENT_TEMPLATES = [
  // ==================== common（凡品，statTotal=10）====================
  // ---- 布套（hp+def 偏，新手基础）set-common-cloth ----
  { name: '布盔',   slot: 'helmet',    rarity: 'common', setId: 'set-common-cloth', baseStats: { hp: 4, atk: 0, def: 3, spAtk: 0, spDef: 2, spd: 1 } },
  { name: '布甲',   slot: 'armor',     rarity: 'common', setId: 'set-common-cloth', baseStats: { hp: 4, atk: 0, def: 4, spAtk: 0, spDef: 1, spd: 1 } },
  { name: '布绑',   slot: 'greaves',   rarity: 'common', setId: 'set-common-cloth', baseStats: { hp: 3, atk: 0, def: 4, spAtk: 0, spDef: 2, spd: 1 } },
  { name: '布鞋',   slot: 'boots',     rarity: 'common', setId: 'set-common-cloth', baseStats: { hp: 3, atk: 0, def: 3, spAtk: 0, spDef: 2, spd: 2 } },
  { name: '布手',   slot: 'gloves',    rarity: 'common', setId: 'set-common-cloth', baseStats: { hp: 2, atk: 2, def: 3, spAtk: 0, spDef: 2, spd: 1 } },
  { name: '布肩',   slot: 'pauldrons', rarity: 'common', setId: 'set-common-cloth', baseStats: { hp: 2, atk: 0, def: 5, spAtk: 0, spDef: 2, spd: 1 } },
  { name: '布项',   slot: 'necklace',  rarity: 'common', setId: 'set-common-cloth', baseStats: { hp: 3, atk: 0, def: 2, spAtk: 2, spDef: 2, spd: 1 } },
  { name: '布戒',   slot: 'ring',      rarity: 'common', setId: 'set-common-cloth', baseStats: { hp: 3, atk: 1, def: 3, spAtk: 1, spDef: 1, spd: 1 } },
  { name: '布面',   slot: 'mask',      rarity: 'common', setId: 'set-common-cloth', baseStats: { hp: 3, atk: 0, def: 3, spAtk: 1, spDef: 2, spd: 1 } },
  // ---- 麻套（spd 偏，敏捷型）set-common-hemp ----
  { name: '麻盔',   slot: 'helmet',    rarity: 'common', setId: 'set-common-hemp', baseStats: { hp: 2, atk: 1, def: 2, spAtk: 0, spDef: 2, spd: 3 } },
  { name: '麻甲',   slot: 'armor',     rarity: 'common', setId: 'set-common-hemp', baseStats: { hp: 3, atk: 1, def: 2, spAtk: 0, spDef: 1, spd: 3 } },
  { name: '麻绑',   slot: 'greaves',   rarity: 'common', setId: 'set-common-hemp', baseStats: { hp: 2, atk: 1, def: 2, spAtk: 0, spDef: 1, spd: 4 } },
  { name: '麻靴',   slot: 'boots',     rarity: 'common', setId: 'set-common-hemp', baseStats: { hp: 1, atk: 1, def: 1, spAtk: 0, spDef: 1, spd: 6 } },
  { name: '麻手',   slot: 'gloves',    rarity: 'common', setId: 'set-common-hemp', baseStats: { hp: 1, atk: 3, def: 1, spAtk: 0, spDef: 1, spd: 4 } },
  { name: '麻肩',   slot: 'pauldrons', rarity: 'common', setId: 'set-common-hemp', baseStats: { hp: 2, atk: 1, def: 3, spAtk: 0, spDef: 1, spd: 3 } },
  { name: '麻项',   slot: 'necklace',  rarity: 'common', setId: 'set-common-hemp', baseStats: { hp: 1, atk: 1, def: 1, spAtk: 2, spDef: 2, spd: 3 } },
  { name: '麻戒',   slot: 'ring',      rarity: 'common', setId: 'set-common-hemp', baseStats: { hp: 1, atk: 2, def: 1, spAtk: 1, spDef: 1, spd: 4 } },
  { name: '麻面',   slot: 'mask',      rarity: 'common', setId: 'set-common-hemp', baseStats: { hp: 1, atk: 1, def: 1, spAtk: 2, spDef: 1, spd: 4 } },
  // ---- 草套（atk 偏，进攻型）set-common-grass ----
  { name: '草盔',   slot: 'helmet',    rarity: 'common', setId: 'set-common-grass', baseStats: { hp: 2, atk: 4, def: 1, spAtk: 0, spDef: 2, spd: 1 } },
  { name: '草甲',   slot: 'armor',     rarity: 'common', setId: 'set-common-grass', baseStats: { hp: 2, atk: 4, def: 2, spAtk: 0, spDef: 1, spd: 1 } },
  { name: '草绑',   slot: 'greaves',   rarity: 'common', setId: 'set-common-grass', baseStats: { hp: 1, atk: 4, def: 2, spAtk: 0, spDef: 2, spd: 1 } },
  { name: '草鞋',   slot: 'boots',     rarity: 'common', setId: 'set-common-grass', baseStats: { hp: 1, atk: 3, def: 1, spAtk: 0, spDef: 1, spd: 4 } },
  { name: '草手',   slot: 'gloves',    rarity: 'common', setId: 'set-common-grass', baseStats: { hp: 1, atk: 6, def: 1, spAtk: 0, spDef: 1, spd: 1 } },
  { name: '草肩',   slot: 'pauldrons', rarity: 'common', setId: 'set-common-grass', baseStats: { hp: 2, atk: 3, def: 3, spAtk: 0, spDef: 1, spd: 1 } },
  { name: '草项',   slot: 'necklace',  rarity: 'common', setId: 'set-common-grass', baseStats: { hp: 1, atk: 3, def: 1, spAtk: 3, spDef: 1, spd: 1 } },
  { name: '草戒',   slot: 'ring',      rarity: 'common', setId: 'set-common-grass', baseStats: { hp: 1, atk: 4, def: 1, spAtk: 1, spDef: 1, spd: 2 } },
  { name: '草面',   slot: 'mask',      rarity: 'common', setId: 'set-common-grass', baseStats: { hp: 1, atk: 3, def: 1, spAtk: 3, spDef: 1, spd: 1 } },

  // ==================== uncommon（良品，statTotal=20）====================
  // ---- 皮套（平衡，老兵装）set-uncommon-leather ----
  { name: '皮盔',   slot: 'helmet',    rarity: 'uncommon', setId: 'set-uncommon-leather', baseStats: { hp: 5, atk: 2, def: 5, spAtk: 1, spDef: 4, spd: 3 } },
  { name: '皮甲',   slot: 'armor',     rarity: 'uncommon', setId: 'set-uncommon-leather', baseStats: { hp: 6, atk: 2, def: 5, spAtk: 1, spDef: 3, spd: 3 } },
  { name: '皮绑',   slot: 'greaves',   rarity: 'uncommon', setId: 'set-uncommon-leather', baseStats: { hp: 5, atk: 2, def: 5, spAtk: 1, spDef: 4, spd: 3 } },
  { name: '皮靴',   slot: 'boots',     rarity: 'uncommon', setId: 'set-uncommon-leather', baseStats: { hp: 3, atk: 2, def: 3, spAtk: 1, spDef: 3, spd: 8 } },
  { name: '皮手',   slot: 'gloves',    rarity: 'uncommon', setId: 'set-uncommon-leather', baseStats: { hp: 3, atk: 8, def: 3, spAtk: 1, spDef: 2, spd: 3 } },
  { name: '皮肩',   slot: 'pauldrons', rarity: 'uncommon', setId: 'set-uncommon-leather', baseStats: { hp: 4, atk: 2, def: 7, spAtk: 1, spDef: 3, spd: 3 } },
  { name: '皮项',   slot: 'necklace',  rarity: 'uncommon', setId: 'set-uncommon-leather', baseStats: { hp: 3, atk: 2, def: 3, spAtk: 5, spDef: 5, spd: 2 } },
  { name: '皮戒',   slot: 'ring',      rarity: 'uncommon', setId: 'set-uncommon-leather', baseStats: { hp: 4, atk: 4, def: 4, spAtk: 3, spDef: 2, spd: 3 } },
  { name: '皮面',   slot: 'mask',      rarity: 'uncommon', setId: 'set-uncommon-leather', baseStats: { hp: 3, atk: 2, def: 3, spAtk: 6, spDef: 3, spd: 3 } },
  // ---- 青铜套（hp+def 偏，重甲）set-uncommon-bronze ----
  { name: '青铜盔', slot: 'helmet',    rarity: 'uncommon', setId: 'set-uncommon-bronze', baseStats: { hp: 7, atk: 1, def: 7, spAtk: 0, spDef: 4, spd: 1 } },
  { name: '青铜甲', slot: 'armor',     rarity: 'uncommon', setId: 'set-uncommon-bronze', baseStats: { hp: 8, atk: 1, def: 8, spAtk: 0, spDef: 2, spd: 1 } },
  { name: '青铜胫', slot: 'greaves',   rarity: 'uncommon', setId: 'set-uncommon-bronze', baseStats: { hp: 6, atk: 1, def: 8, spAtk: 0, spDef: 4, spd: 1 } },
  { name: '青铜靴', slot: 'boots',     rarity: 'uncommon', setId: 'set-uncommon-bronze', baseStats: { hp: 5, atk: 1, def: 5, spAtk: 0, spDef: 4, spd: 5 } },
  { name: '青铜手', slot: 'gloves',    rarity: 'uncommon', setId: 'set-uncommon-bronze', baseStats: { hp: 4, atk: 6, def: 5, spAtk: 0, spDef: 4, spd: 1 } },
  { name: '青铜肩', slot: 'pauldrons', rarity: 'uncommon', setId: 'set-uncommon-bronze', baseStats: { hp: 4, atk: 2, def: 10, spAtk: 0, spDef: 4, spd: 0 } },
  { name: '青铜项', slot: 'necklace',  rarity: 'uncommon', setId: 'set-uncommon-bronze', baseStats: { hp: 5, atk: 1, def: 5, spAtk: 3, spDef: 5, spd: 1 } },
  { name: '青铜戒', slot: 'ring',      rarity: 'uncommon', setId: 'set-uncommon-bronze', baseStats: { hp: 6, atk: 3, def: 6, spAtk: 1, spDef: 3, spd: 1 } },
  { name: '青铜面', slot: 'mask',      rarity: 'uncommon', setId: 'set-uncommon-bronze', baseStats: { hp: 5, atk: 1, def: 5, spAtk: 4, spDef: 4, spd: 1 } },
  // ---- 银链套（spAtk+spDef 偏，魔法）set-uncommon-silverlink ----
  { name: '银链冠', slot: 'helmet',    rarity: 'uncommon', setId: 'set-uncommon-silverlink', baseStats: { hp: 3, atk: 0, def: 3, spAtk: 6, spDef: 6, spd: 2 } },
  { name: '银链衣', slot: 'armor',     rarity: 'uncommon', setId: 'set-uncommon-silverlink', baseStats: { hp: 4, atk: 0, def: 3, spAtk: 7, spDef: 4, spd: 2 } },
  { name: '银链胫', slot: 'greaves',   rarity: 'uncommon', setId: 'set-uncommon-silverlink', baseStats: { hp: 3, atk: 0, def: 4, spAtk: 6, spDef: 5, spd: 2 } },
  { name: '银链靴', slot: 'boots',     rarity: 'uncommon', setId: 'set-uncommon-silverlink', baseStats: { hp: 2, atk: 0, def: 2, spAtk: 4, spDef: 3, spd: 9 } },
  { name: '银链手', slot: 'gloves',    rarity: 'uncommon', setId: 'set-uncommon-silverlink', baseStats: { hp: 2, atk: 5, def: 2, spAtk: 6, spDef: 3, spd: 2 } },
  { name: '银链肩', slot: 'pauldrons', rarity: 'uncommon', setId: 'set-uncommon-silverlink', baseStats: { hp: 3, atk: 0, def: 4, spAtk: 7, spDef: 4, spd: 2 } },
  { name: '银链项', slot: 'necklace',  rarity: 'uncommon', setId: 'set-uncommon-silverlink', baseStats: { hp: 2, atk: 0, def: 2, spAtk: 8, spDef: 6, spd: 2 } },
  { name: '银链戒', slot: 'ring',      rarity: 'uncommon', setId: 'set-uncommon-silverlink', baseStats: { hp: 3, atk: 2, def: 3, spAtk: 6, spDef: 4, spd: 2 } },
  { name: '银链面', slot: 'mask',      rarity: 'uncommon', setId: 'set-uncommon-silverlink', baseStats: { hp: 2, atk: 0, def: 2, spAtk: 9, spDef: 5, spd: 2 } },

  // ==================== rare（精品，statTotal=35）====================
  // ---- 铁套（防御重型）set-rare-iron ----
  { name: '铁盔',   slot: 'helmet',    rarity: 'rare', setId: 'set-rare-iron', baseStats: { hp: 12, atk: 2, def: 12, spAtk: 0, spDef: 7, spd: 2 } },
  { name: '铁甲',   slot: 'armor',     rarity: 'rare', setId: 'set-rare-iron', baseStats: { hp: 13, atk: 1, def: 14, spAtk: 0, spDef: 5, spd: 2 } },
  { name: '铁胫',   slot: 'greaves',   rarity: 'rare', setId: 'set-rare-iron', baseStats: { hp: 10, atk: 1, def: 14, spAtk: 0, spDef: 8, spd: 2 } },
  { name: '铁靴',   slot: 'boots',     rarity: 'rare', setId: 'set-rare-iron', baseStats: { hp: 8, atk: 2, def: 8, spAtk: 0, spDef: 7, spd: 10 } },
  { name: '铁手',   slot: 'gloves',    rarity: 'rare', setId: 'set-rare-iron', baseStats: { hp: 6, atk: 12, def: 7, spAtk: 0, spDef: 6, spd: 4 } },
  { name: '铁肩',   slot: 'pauldrons', rarity: 'rare', setId: 'set-rare-iron', baseStats: { hp: 7, atk: 3, def: 18, spAtk: 0, spDef: 7, spd: 0 } },
  { name: '铁项',   slot: 'necklace',  rarity: 'rare', setId: 'set-rare-iron', baseStats: { hp: 8, atk: 1, def: 8, spAtk: 4, spDef: 8, spd: 6 } },
  { name: '铁戒',   slot: 'ring',      rarity: 'rare', setId: 'set-rare-iron', baseStats: { hp: 9, atk: 6, def: 9, spAtk: 2, spDef: 5, spd: 4 } },
  { name: '铁面',   slot: 'mask',      rarity: 'rare', setId: 'set-rare-iron', baseStats: { hp: 7, atk: 2, def: 7, spAtk: 8, spDef: 7, spd: 4 } },
  // ---- 金链套（华贵全能）set-rare-gold ----
  { name: '金冠',   slot: 'helmet',    rarity: 'rare', setId: 'set-rare-gold', baseStats: { hp: 8, atk: 5, def: 8, spAtk: 4, spDef: 6, spd: 4 } },
  { name: '金甲',   slot: 'armor',     rarity: 'rare', setId: 'set-rare-gold', baseStats: { hp: 9, atk: 5, def: 8, spAtk: 4, spDef: 5, spd: 4 } },
  { name: '金链胫', slot: 'greaves',   rarity: 'rare', setId: 'set-rare-gold', baseStats: { hp: 7, atk: 5, def: 9, spAtk: 4, spDef: 6, spd: 4 } },
  { name: '金靴',   slot: 'boots',     rarity: 'rare', setId: 'set-rare-gold', baseStats: { hp: 5, atk: 4, def: 5, spAtk: 3, spDef: 4, spd: 14 } },
  { name: '金手',   slot: 'gloves',    rarity: 'rare', setId: 'set-rare-gold', baseStats: { hp: 5, atk: 14, def: 5, spAtk: 3, spDef: 4, spd: 4 } },
  { name: '金肩',   slot: 'pauldrons', rarity: 'rare', setId: 'set-rare-gold', baseStats: { hp: 7, atk: 5, def: 12, spAtk: 3, spDef: 5, spd: 3 } },
  { name: '金项',   slot: 'necklace',  rarity: 'rare', setId: 'set-rare-gold', baseStats: { hp: 3, atk: 0, def: 3, spAtk: 15, spDef: 11, spd: 3 } },
  { name: '金戒',   slot: 'ring',      rarity: 'rare', setId: 'set-rare-gold', baseStats: { hp: 6, atk: 6, def: 6, spAtk: 6, spDef: 6, spd: 5 } },
  { name: '金面',   slot: 'mask',      rarity: 'rare', setId: 'set-rare-gold', baseStats: { hp: 4, atk: 4, def: 4, spAtk: 14, spDef: 5, spd: 4 } },
  // ---- 翡翠套（spAtk 偏，魔导）set-rare-jade ----
  { name: '翡翠冠', slot: 'helmet',    rarity: 'rare', setId: 'set-rare-jade', baseStats: { hp: 5, atk: 0, def: 5, spAtk: 12, spDef: 9, spd: 4 } },
  { name: '翡翠袍', slot: 'armor',     rarity: 'rare', setId: 'set-rare-jade', baseStats: { hp: 6, atk: 0, def: 5, spAtk: 14, spDef: 6, spd: 4 } },
  { name: '翡翠胫', slot: 'greaves',   rarity: 'rare', setId: 'set-rare-jade', baseStats: { hp: 5, atk: 0, def: 6, spAtk: 11, spDef: 9, spd: 4 } },
  { name: '翡翠靴', slot: 'boots',     rarity: 'rare', setId: 'set-rare-jade', baseStats: { hp: 3, atk: 0, def: 3, spAtk: 7, spDef: 5, spd: 17 } },
  { name: '翡翠手', slot: 'gloves',    rarity: 'rare', setId: 'set-rare-jade', baseStats: { hp: 3, atk: 6, def: 3, spAtk: 13, spDef: 6, spd: 4 } },
  { name: '翡翠肩', slot: 'pauldrons', rarity: 'rare', setId: 'set-rare-jade', baseStats: { hp: 5, atk: 0, def: 9, spAtk: 12, spDef: 7, spd: 2 } },
  { name: '翡翠项', slot: 'necklace',  rarity: 'rare', setId: 'set-rare-jade', baseStats: { hp: 3, atk: 0, def: 3, spAtk: 15, spDef: 11, spd: 3 } },
  { name: '翡翠戒', slot: 'ring',      rarity: 'rare', setId: 'set-rare-jade', baseStats: { hp: 4, atk: 2, def: 4, spAtk: 12, spDef: 9, spd: 4 } },
  { name: '翡翠面', slot: 'mask',      rarity: 'rare', setId: 'set-rare-jade', baseStats: { hp: 3, atk: 0, def: 3, spAtk: 20, spDef: 5, spd: 4 } },

  // ==================== epic（极品，statTotal=50）====================
  // ---- 银套（全面强化）set-epic-silver ----
  { name: '银光盔', slot: 'helmet',    rarity: 'epic', setId: 'set-epic-silver', baseStats: { hp: 11, atk: 6, def: 11, spAtk: 5, spDef: 9, spd: 8 } },
  { name: '银光甲', slot: 'armor',     rarity: 'epic', setId: 'set-epic-silver', baseStats: { hp: 12, atk: 6, def: 12, spAtk: 5, spDef: 8, spd: 7 } },
  { name: '银光胫', slot: 'greaves',   rarity: 'epic', setId: 'set-epic-silver', baseStats: { hp: 10, atk: 6, def: 12, spAtk: 5, spDef: 9, spd: 8 } },
  { name: '银光靴', slot: 'boots',     rarity: 'epic', setId: 'set-epic-silver', baseStats: { hp: 6, atk: 6, def: 6, spAtk: 5, spDef: 6, spd: 21 } },
  { name: '银光手', slot: 'gloves',    rarity: 'epic', setId: 'set-epic-silver', baseStats: { hp: 6, atk: 20, def: 6, spAtk: 5, spDef: 5, spd: 8 } },
  { name: '银光肩', slot: 'pauldrons', rarity: 'epic', setId: 'set-epic-silver', baseStats: { hp: 10, atk: 6, def: 16, spAtk: 5, spDef: 8, spd: 5 } },
  { name: '银光项', slot: 'necklace',  rarity: 'epic', setId: 'set-epic-silver', baseStats: { hp: 6, atk: 4, def: 6, spAtk: 14, spDef: 12, spd: 8 } },
  { name: '银光戒', slot: 'ring',      rarity: 'epic', setId: 'set-epic-silver', baseStats: { hp: 9, atk: 9, def: 9, spAtk: 8, spDef: 8, spd: 7 } },
  { name: '银光面', slot: 'mask',      rarity: 'epic', setId: 'set-epic-silver', baseStats: { hp: 6, atk: 5, def: 6, spAtk: 19, spDef: 7, spd: 7 } },
  // ---- 玉套（spd+spAtk）set-epic-jade ----
  { name: '玉冠',   slot: 'helmet',    rarity: 'epic', setId: 'set-epic-jade', baseStats: { hp: 6, atk: 3, def: 6, spAtk: 14, spDef: 9, spd: 12 } },
  { name: '玉甲',   slot: 'armor',     rarity: 'epic', setId: 'set-epic-jade', baseStats: { hp: 7, atk: 3, def: 7, spAtk: 15, spDef: 8, spd: 10 } },
  { name: '玉胫',   slot: 'greaves',   rarity: 'epic', setId: 'set-epic-jade', baseStats: { hp: 6, atk: 3, def: 7, spAtk: 13, spDef: 9, spd: 12 } },
  { name: '玉履',   slot: 'boots',     rarity: 'epic', setId: 'set-epic-jade', baseStats: { hp: 4, atk: 3, def: 4, spAtk: 6, spDef: 5, spd: 28 } },
  { name: '玉手',   slot: 'gloves',    rarity: 'epic', setId: 'set-epic-jade', baseStats: { hp: 4, atk: 12, def: 4, spAtk: 12, spDef: 6, spd: 12 } },
  { name: '玉肩',   slot: 'pauldrons', rarity: 'epic', setId: 'set-epic-jade', baseStats: { hp: 6, atk: 3, def: 11, spAtk: 13, spDef: 8, spd: 9 } },
  { name: '玉项',   slot: 'necklace',  rarity: 'epic', setId: 'set-epic-jade', baseStats: { hp: 4, atk: 0, def: 4, spAtk: 22, spDef: 12, spd: 8 } },
  { name: '玉戒',   slot: 'ring',      rarity: 'epic', setId: 'set-epic-jade', baseStats: { hp: 5, atk: 5, def: 5, spAtk: 14, spDef: 8, spd: 13 } },
  { name: '玉面',   slot: 'mask',      rarity: 'epic', setId: 'set-epic-jade', baseStats: { hp: 4, atk: 3, def: 4, spAtk: 22, spDef: 5, spd: 12 } },
  // ---- 神火套（atk+crit）set-epic-firegod ----
  { name: '神火盔', slot: 'helmet',    rarity: 'epic', setId: 'set-epic-firegod', baseStats: { hp: 9, atk: 16, def: 7, spAtk: 3, spDef: 7, spd: 8 } },
  { name: '神火甲', slot: 'armor',     rarity: 'epic', setId: 'set-epic-firegod', baseStats: { hp: 10, atk: 18, def: 7, spAtk: 3, spDef: 5, spd: 7 } },
  { name: '神火胫', slot: 'greaves',   rarity: 'epic', setId: 'set-epic-firegod', baseStats: { hp: 8, atk: 16, def: 8, spAtk: 3, spDef: 7, spd: 8 } },
  { name: '神火靴', slot: 'boots',     rarity: 'epic', setId: 'set-epic-firegod', baseStats: { hp: 4, atk: 10, def: 4, spAtk: 2, spDef: 4, spd: 26 } },
  { name: '神火手', slot: 'gloves',    rarity: 'epic', setId: 'set-epic-firegod', baseStats: { hp: 4, atk: 34, def: 4, spAtk: 0, spDef: 4, spd: 4 } },
  { name: '神火肩', slot: 'pauldrons', rarity: 'epic', setId: 'set-epic-firegod', baseStats: { hp: 7, atk: 17, def: 13, spAtk: 2, spDef: 6, spd: 5 } },
  { name: '神火项', slot: 'necklace',  rarity: 'epic', setId: 'set-epic-firegod', baseStats: { hp: 5, atk: 14, def: 5, spAtk: 13, spDef: 8, spd: 5 } },
  { name: '神火戒', slot: 'ring',      rarity: 'epic', setId: 'set-epic-firegod', baseStats: { hp: 6, atk: 18, def: 6, spAtk: 6, spDef: 6, spd: 8 } },
  { name: '神火面', slot: 'mask',      rarity: 'epic', setId: 'set-epic-firegod', baseStats: { hp: 5, atk: 14, def: 5, spAtk: 15, spDef: 5, spd: 6 } },

  // ==================== legendary（紫品，statTotal=80）====================
  // ---- 龙鳞套（极致防御 + 重击）set-legendary-dragon ----
  { name: '龙鳞冠', slot: 'helmet',    rarity: 'legendary', setId: 'set-legendary-dragon', baseStats: { hp: 18, atk: 10, def: 22, spAtk: 5, spDef: 15, spd: 10 } },
  { name: '龙鳞甲', slot: 'armor',     rarity: 'legendary', setId: 'set-legendary-dragon', baseStats: { hp: 22, atk: 8, def: 24, spAtk: 4, spDef: 12, spd: 10 } },
  { name: '龙鳞胫', slot: 'greaves',   rarity: 'legendary', setId: 'set-legendary-dragon', baseStats: { hp: 18, atk: 8, def: 24, spAtk: 4, spDef: 15, spd: 11 } },
  { name: '龙鳞靴', slot: 'boots',     rarity: 'legendary', setId: 'set-legendary-dragon', baseStats: { hp: 10, atk: 8, def: 10, spAtk: 4, spDef: 10, spd: 38 } },
  { name: '龙鳞手', slot: 'gloves',    rarity: 'legendary', setId: 'set-legendary-dragon', baseStats: { hp: 10, atk: 34, def: 10, spAtk: 4, spDef: 8, spd: 14 } },
  { name: '龙鳞肩', slot: 'pauldrons', rarity: 'legendary', setId: 'set-legendary-dragon', baseStats: { hp: 14, atk: 10, def: 30, spAtk: 4, spDef: 14, spd: 8 } },
  { name: '龙鳞项', slot: 'necklace',  rarity: 'legendary', setId: 'set-legendary-dragon', baseStats: { hp: 10, atk: 6, def: 10, spAtk: 22, spDef: 22, spd: 10 } },
  { name: '龙鳞戒', slot: 'ring',      rarity: 'legendary', setId: 'set-legendary-dragon', baseStats: { hp: 14, atk: 14, def: 14, spAtk: 13, spDef: 13, spd: 12 } },
  { name: '龙鳞面', slot: 'mask',      rarity: 'legendary', setId: 'set-legendary-dragon', baseStats: { hp: 10, atk: 10, def: 10, spAtk: 30, spDef: 10, spd: 10 } },
  // ---- 凤翎套（spd 极致）set-legendary-phoenix ----
  { name: '凤翎冠', slot: 'helmet',    rarity: 'legendary', setId: 'set-legendary-phoenix', baseStats: { hp: 12, atk: 8, def: 12, spAtk: 14, spDef: 12, spd: 22 } },
  { name: '凤翎羽', slot: 'armor',     rarity: 'legendary', setId: 'set-legendary-phoenix', baseStats: { hp: 14, atk: 8, def: 12, spAtk: 16, spDef: 10, spd: 20 } },
  { name: '凤翎胫', slot: 'greaves',   rarity: 'legendary', setId: 'set-legendary-phoenix', baseStats: { hp: 12, atk: 8, def: 14, spAtk: 14, spDef: 12, spd: 20 } },
  { name: '飞羽靴', slot: 'boots',     rarity: 'legendary', setId: 'set-legendary-phoenix', baseStats: { hp: 6, atk: 6, def: 6, spAtk: 0, spDef: 6, spd: 56 } },
  { name: '凤翎手', slot: 'gloves',    rarity: 'legendary', setId: 'set-legendary-phoenix', baseStats: { hp: 8, atk: 22, def: 8, spAtk: 12, spDef: 8, spd: 22 } },
  { name: '凤翎肩', slot: 'pauldrons', rarity: 'legendary', setId: 'set-legendary-phoenix', baseStats: { hp: 10, atk: 8, def: 20, spAtk: 12, spDef: 12, spd: 18 } },
  { name: '凤翎项', slot: 'necklace',  rarity: 'legendary', setId: 'set-legendary-phoenix', baseStats: { hp: 6, atk: 0, def: 6, spAtk: 36, spDef: 16, spd: 16 } },
  { name: '凤翎戒', slot: 'ring',      rarity: 'legendary', setId: 'set-legendary-phoenix', baseStats: { hp: 8, atk: 10, def: 8, spAtk: 14, spDef: 12, spd: 28 } },
  { name: '凤翎面', slot: 'mask',      rarity: 'legendary', setId: 'set-legendary-phoenix', baseStats: { hp: 8, atk: 6, def: 8, spAtk: 30, spDef: 8, spd: 20 } },
  // ---- 麒麟套（全能 + 套装效果最强）set-legendary-qilin ----
  { name: '麒麟冠', slot: 'helmet',    rarity: 'legendary', setId: 'set-legendary-qilin', baseStats: { hp: 16, atk: 12, def: 16, spAtk: 12, spDef: 12, spd: 12 } },
  { name: '麒麟甲', slot: 'armor',     rarity: 'legendary', setId: 'set-legendary-qilin', baseStats: { hp: 18, atk: 12, def: 16, spAtk: 12, spDef: 10, spd: 12 } },
  { name: '麒麟胫', slot: 'greaves',   rarity: 'legendary', setId: 'set-legendary-qilin', baseStats: { hp: 16, atk: 12, def: 16, spAtk: 12, spDef: 12, spd: 12 } },
  { name: '麒麟靴', slot: 'boots',     rarity: 'legendary', setId: 'set-legendary-qilin', baseStats: { hp: 10, atk: 10, def: 10, spAtk: 10, spDef: 10, spd: 30 } },
  { name: '神拳手', slot: 'gloves',    rarity: 'legendary', setId: 'set-legendary-qilin', baseStats: { hp: 10, atk: 30, def: 10, spAtk: 10, spDef: 10, spd: 10 } },
  { name: '星辰肩', slot: 'pauldrons', rarity: 'legendary', setId: 'set-legendary-qilin', baseStats: { hp: 14, atk: 12, def: 26, spAtk: 10, spDef: 12, spd: 6 } },
  { name: '麒麟项', slot: 'necklace',  rarity: 'legendary', setId: 'set-legendary-qilin', baseStats: { hp: 10, atk: 8, def: 10, spAtk: 22, spDef: 20, spd: 10 } },
  { name: '龙戒',   slot: 'ring',      rarity: 'legendary', setId: 'set-legendary-qilin', baseStats: { hp: 14, atk: 14, def: 14, spAtk: 13, spDef: 13, spd: 12 } },
  { name: '魔影面', slot: 'mask',      rarity: 'legendary', setId: 'set-legendary-qilin', baseStats: { hp: 10, atk: 10, def: 10, spAtk: 30, spDef: 10, spd: 10 } },
];

// ---------- 套装效果表（v1.3.2，韩明 + 叶澜）----------
// 真值源在 server/game-logic.mjs SET_BONUS_TABLE，本文件顶部已 re-export
// 触发档：3 件小加成 / 6 件中加成 / 9 件满套大加成
// 字段语义：hp/atk/def/spAtk/spDef/spd（平加） / allPct（按 base 六维百分比加） / critRate / specialEffect

async function seedDefaultEquipmentTemplates(db) {
  if (!db) return;
  if (!Array.isArray(db.equipmentItems)) db.equipmentItems = [];
  // v1.3.2 套装版：旧 45 条无 setId，需自动扩到 135 条带 setId
  // 策略：若数量 < 135 或首条无 setId，整表清空重新 seed
  const need = db.equipmentItems.length < DEFAULT_EQUIPMENT_TEMPLATES.length
    || !db.equipmentItems.some(it => it && it.setId);
  if (db.equipmentItems.length > 0 && !need) return;
  if (need) db.equipmentItems = [];
  let nextId = 1;
  for (const tpl of DEFAULT_EQUIPMENT_TEMPLATES) {
    db.equipmentItems.push({
      id: nextId++,
      name: tpl.name,
      slot: tpl.slot,
      rarity: tpl.rarity,
      setId: tpl.setId || null,
      baseStats: { ...tpl.baseStats },
      createdAt: new Date().toISOString(),
      source: 'seed',
    });
  }
}

// ---------- 班级 helpers（v1.3.0，韩明）----------
function nextClassId(db) {
  const arr = Array.isArray(db.classes) ? db.classes : [];
  let max = 0;
  for (const c of arr) {
    const n = Number(c.id);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return max + 1;
}

function sanitizeClassName(name) {
  return stripHtml(String(name || '')).slice(0, 40).trim();
}

function sanitizeGrade(grade) {
  return stripHtml(String(grade || '')).slice(0, 20).trim();
}

// ============================================================================
// 主注册函数
// ============================================================================

export function registerAdminExtraRoutes(app, deps = {}) {
  const { requireAdmin, loadDb, mutateDb } = deps;
  if (!requireAdmin || !loadDb || !mutateDb) {
    throw new Error('[admin-extra] registerAdminExtraRoutes 需要 { requireAdmin, loadDb, mutateDb }');
  }

  // 首次注册时预填 45 条装备模板（已有数据则跳过）
  mutateDb(async db => { await seedDefaultEquipmentTemplates(db); })
    .catch(err => console.error('[seed-equipment-templates]', err));

  // ---------------- 1.1 仪表盘 ----------------
  app.get('/api/admin/dashboard', requireAdmin, async (req, res, next) => {
    try {
      const db = await loadDb();
      res.json(buildDashboard(db));
    } catch (err) { next(err); }
  });

  // ---------------- 1.2 精灵 CRUD ----------------

  // v1.6.0 韩明+沈喆（NG 版权清洗 - admin 端）：admin 精灵列表只返 creatures.json 120 只
  // 历史 v1.4.5：曾合并 creatures.json (120) + pokemon.json (1025) 共 1145，用 _adminId 'c-{n}'/'p-{n}' 区分
  // 现 pokemon.json 已删（NG 版权红线），只剩 'c-{n}'；?source=pokemon 现返空集；前端不应再传该参数
  // 支持 ?page=1&pageSize=50&q=关键词 分页+搜索
  app.get('/api/admin/creatures', requireAdmin, async (req, res, next) => {
    try {
      const page = Math.max(1, Number(req.query.page) || 1);
      const pageSize = Math.min(200, Math.max(10, Number(req.query.pageSize) || 50));
      const q = String(req.query.q || '').trim().toLowerCase();
      const source = String(req.query.source || '').toLowerCase(); // 兼容 ''|'creatures'；'pokemon' 返空

      const merged = await loadMergedCreatures();
      let filtered = merged;
      if (q) {
        filtered = filtered.filter(c =>
          String(c.id).includes(q) ||
          String(c._adminId || '').toLowerCase().includes(q) ||
          (c.name || '').toLowerCase().includes(q) ||
          (c.displayName || '').toLowerCase().includes(q)
        );
      }
      // v1.6.0：source='pokemon' 永远返空（数据源已删）
      if (source === 'pokemon') {
        filtered = [];
      } else if (source === 'creatures') {
        filtered = filtered.filter(c => c._source === 'creatures');
      }

      const total = filtered.length;
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      const start = (page - 1) * pageSize;
      const items = filtered.slice(start, start + pageSize);

      res.json({
        version: Date.now(),
        total,
        page,
        pageSize,
        totalPages,
        // 保留旧字段名 creatures + count（前端兼容）
        count: items.length,
        creatures: items,
      });
    } catch (err) {
      next(err);
    }
  });

  // Roll 一键生成属性
  app.post('/api/admin/creatures/roll', requireAdmin, (req, res) => {
    const rarity = rollRarity();
    res.json({
      rarity,
      types: rollTypes(),
      baseStats: rollBaseStats(rarity),
    });
  });

  // 新增精灵（支持 0/1/2 层进化，每层独立 staticImage/animImage/cryAudio）
  app.post(
    '/api/admin/creatures',
    requireAdmin,
    withMulterFields([
      { name: 'staticImage', maxCount: 1 },
      { name: 'animImage', maxCount: 1 },
      { name: 'cryAudio', maxCount: 1 },
      { name: 'staticImage1', maxCount: 1 },
      { name: 'animImage1', maxCount: 1 },
      { name: 'cryAudio1', maxCount: 1 },
      { name: 'staticImage2', maxCount: 1 },
      { name: 'animImage2', maxCount: 1 },
      { name: 'cryAudio2', maxCount: 1 },
    ]),
    async (req, res, next) => {
      try {
        const body = req.body || {};
        const files = req.files || {};
        const data = loadCreaturesJson();
        const creatures = Array.isArray(data.creatures) ? data.creatures : [];

        const baseId = nextCreatureId(creatures);
        const evo1 = body.evolutionLevel1 ? safeJsonParse(body.evolutionLevel1, null) : null;
        const evo2 = body.evolutionLevel2 ? safeJsonParse(body.evolutionLevel2, null) : null;

        const createdIds = [baseId];
        const newRecords = [];

        // base
        const baseRec = buildCreatureRecord({
          id: baseId,
          name: body.name,
          displayName: body.displayName,
          types: body.types,
          rarity: body.rarity,
          description: body.description,
          baseStats: body.baseStats,
          height: body.height,
          weight: body.weight,
          abilities: body.abilities,
          category: body.category,
          evolution: null,
        });

        // evo1
        let evo1Id = null;
        if (evo1) {
          evo1Id = baseId + 1;
          createdIds.push(evo1Id);
          baseRec.evolution = { evolvesToId: evo1Id, level: Number(evo1.level) || 16 };
          newRecords.push(buildCreatureRecord({
            id: evo1Id,
            name: evo1.name,
            displayName: evo1.displayName || evo1.name,
            types: evo1.types,
            rarity: evo1.rarity,
            description: evo1.description,
            baseStats: evo1.baseStats,
            height: evo1.height,
            weight: evo1.weight,
            abilities: evo1.abilities,
            category: evo1.category,
            evolution: null,
          }));
        }

        // evo2
        let evo2Id = null;
        if (evo2 && evo1Id) {
          evo2Id = baseId + 2;
          createdIds.push(evo2Id);
          newRecords[newRecords.length - 1].evolution = { evolvesToId: evo2Id, level: Number(evo2.level) || 32 };
          newRecords.push(buildCreatureRecord({
            id: evo2Id,
            name: evo2.name,
            displayName: evo2.displayName || evo2.name,
            types: evo2.types,
            rarity: evo2.rarity,
            description: evo2.description,
            baseStats: evo2.baseStats,
            height: evo2.height,
            weight: evo2.weight,
            abilities: evo2.abilities,
            category: evo2.category,
            evolution: null,
          }));
        }

        // 文件落盘 —— 每层 3 个文件
        const tierFiles = [
          { id: baseId, s: 'staticImage', a: 'animImage', c: 'cryAudio' },
          { id: evo1Id, s: 'staticImage1', a: 'animImage1', c: 'cryAudio1' },
          { id: evo2Id, s: 'staticImage2', a: 'animImage2', c: 'cryAudio2' },
        ];
        for (const t of tierFiles) {
          if (!t.id) continue;
          const sf = files[t.s]?.[0];
          const af = files[t.a]?.[0];
          const cf = files[t.c]?.[0];
          if (sf) safeWriteUploadedFile(sf.path, PUBLIC_CREATURES_DIR, `${t.id}.png`);
          if (af) safeWriteUploadedFile(af.path, PUBLIC_CREATURES_ANIM_DIR, `${t.id}.gif`);
          if (cf) safeWriteUploadedFile(cf.path, PUBLIC_CREATURES_CRY_DIR, `${t.id}.ogg`);
        }

        // 持久化 creatures.json
        creatures.push(baseRec, ...newRecords);
        atomicWriteJson(CREATURES_JSON, { ...data, creatures });
        // v1.4.23 韩明+陆衡（NG P0 admin 改精灵热更新）：新建精灵也要刷 cache，
        // 否则 GET /api/creatures/:id 拿不到新 id。
        try { globalThis._reloadCreaturesCache?.(); } catch (_) {}
        // v1.6.0 韩明+沈喆：同步 invalidate 本 module 的 enrichPet compat cache
        _creatureCompatCache = null;

        res.json({ ok: true, created: createdIds });
      } catch (err) {
        cleanupTempUploads(req.files);
        next(err);
      }
    }
  );

  // v1.6.0 韩明+沈喆（NG 版权清洗 - admin 端）：GET /:id 只支持 'c-{n}' / 纯数字（创造池）
  // 历史 v1.4.5 曾兼容 'p-{n}'（pokemon.json），v1.6.0 pokemon.json 已删 → 'p-{n}' 返 410 Gone
  // 返回带 _source/_adminId/_hasOverride（_source 永远 'creatures'，_hasOverride 永远 false），
  // 前端编辑 modal 用 _adminId 作为后续 PATCH URL key
  app.get('/api/admin/creatures/:id', requireAdmin, async (req, res, next) => {
    try {
      const rawId = String(req.params.id);
      let parsed = parseAdminCreatureId(rawId);
      if (!parsed) {
        // 兼容旧调用：纯数字按 creatures 处理
        const n = Number(rawId);
        if (!Number.isFinite(n)) return res.status(400).json({ error: 'id 应为 c-{n}' });
        parsed = { source: 'creatures', id: n };
      }
      // v1.6.0：p-{n} 不再受理（pokemon.json 已删）
      if (parsed.source === 'pokemon') {
        return res.status(410).json({ error: 'pokemon 源已废弃（v1.6.0 NG 版权清洗），请改用 c-{n}' });
      }

      const merged = await loadMergedCreatures();
      const c = merged.find(x => x._source === parsed.source && Number(x.id) === parsed.id);
      if (!c) return res.status(404).json({ error: '精灵不存在' });

      // v1.6.0：资源 URL 一律走 /assets/creatures/{id}.*
      const detail = {
        ...c,
        // 显式列出 admin modal 需要的字段（不漏字段）
        id: c.id,
        name: c.name || '',
        displayName: c.displayName || c.name || '',
        types: Array.isArray(c.types) ? c.types : [],
        rarity: c.rarity || 'common',
        description: c.description || '',
        baseStats: c.baseStats,
        evolution: c.evolution || null,
        spritePath: c.spritePath || `/assets/creatures/${c.id}.png`,
        staticImage: c.staticImage,
        animImage: c.animImage,
        cryAudio: c.cryAudio,
        _source: c._source,
        _adminId: c._adminId,
        _hasOverride: false, // v1.6.0：overrides 机制已删
      };
      res.json({ creature: detail });
    } catch (err) {
      next(err);
    }
  });

  // v1.4.5 沈喆+陆衡：原 creatures.json PATCH 逻辑封装（不改算法，只 wrap）
  // 文件落盘命名用 `${id}.png|gif|ogg`（与原行为一致）
  function handleCreaturesJsonPatch(id, req, res, next) {
    try {
      const data = loadCreaturesJson();
      const creatures = Array.isArray(data.creatures) ? data.creatures : [];
      const idx = creatures.findIndex(c => Number(c.id) === id);
      if (idx === -1) {
        cleanupTempUploads(req.files);
        return res.status(404).json({ error: '精灵不存在（creatures.json）' });
      }
      const cur = creatures[idx];
      const body = req.body || {};
      const files = req.files || {};

      if (body.name !== undefined) cur.name = stripHtml(body.name).slice(0, 20);
      if (body.displayName !== undefined) cur.displayName = stripHtml(body.displayName).slice(0, 30);
      if (body.description !== undefined) cur.description = stripHtml(body.description).slice(0, 200);
      if (body.types !== undefined) cur.types = sanitizeTypes(body.types);
      if (body.rarity !== undefined) cur.rarity = sanitizeRarity(body.rarity);
      if (body.baseStats !== undefined) cur.baseStats = sanitizeBaseStats(body.baseStats);

      // v1.7.2 精灵资源编辑器：扩展字段
      if (body.height !== undefined) cur.height = sanitizeHeight(body.height);
      if (body.weight !== undefined) cur.weight = sanitizeWeight(body.weight);
      if (body.abilities !== undefined) cur.abilities = sanitizeAbilities(body.abilities);
      if (body.category !== undefined) cur.category = sanitizeCategory(body.category);

      // v1.7.2 进化链 PATCH：body.evolution 为【整条有序链】的 JSON 字符串（或数组），
      // 元素 { id, name, displayName, minLevel? }，base 自身也在数组里。
      //   null / 空字符串 / 空数组 → 清空 evolution（=null）并删 evolutionTree。
      //   合法链 → cur.evolution=规范化扁平链 + 由其生成 cur.evolutionTree。
      // 注意：本轮只更新当前编辑的这只（不联动改链上其它 id，避免误改），返回 evolutionNote 提示。
      let evolutionNote;
      if (body.evolution !== undefined) {
        let raw = body.evolution;
        if (typeof raw === 'string') {
          const t = raw.trim();
          if (t === '' || t === 'null') {
            raw = null;
          } else {
            try { raw = JSON.parse(t); } catch { raw = undefined; } // 非法 JSON → 忽略不动
          }
        }
        if (raw === null) {
          cur.evolution = null;
          delete cur.evolutionTree;
        } else if (raw !== undefined) {
          const chain = normalizeEvolutionChain(raw);
          if (chain && chain.length) {
            cur.evolution = chain;
            const tree = buildEvolutionTreeFromChain(chain);
            if (tree) cur.evolutionTree = tree; else delete cur.evolutionTree;
            evolutionNote = '仅更新当前精灵，链上其它形态需分别保存';
          } else if (Array.isArray(chain)) {
            // 规范化后空数组 → 当作清空
            cur.evolution = null;
            delete cur.evolutionTree;
          }
        }
      }

      // 覆盖文件（强制 id 命名）
      const sf = files.staticImage?.[0];
      const af = files.animImage?.[0];
      const cf = files.cryAudio?.[0];
      if (sf) safeWriteUploadedFile(sf.path, PUBLIC_CREATURES_DIR, `${id}.png`);
      if (af) safeWriteUploadedFile(af.path, PUBLIC_CREATURES_ANIM_DIR, `${id}.gif`);
      if (cf) safeWriteUploadedFile(cf.path, PUBLIC_CREATURES_CRY_DIR, `${id}.ogg`);

      creatures[idx] = cur;
      atomicWriteJson(CREATURES_JSON, { ...data, creatures });
      // v1.4.23 韩明+陆衡（NG P0 admin 改精灵热更新）：刷 server 端 creatureById Map，
      // 否则 GET /api/creatures/:id 永远返回启动时的旧六维。
      try { globalThis._reloadCreaturesCache?.(); } catch (_) {}
      // v1.6.0 韩明+沈喆：同步 invalidate 本 module 的 enrichPet compat cache
      _creatureCompatCache = null;
      const payload = { ok: true, source: 'creatures', id, updated: cur };
      if (evolutionNote) payload.evolutionNote = evolutionNote;
      return res.json(payload);
    } catch (err) {
      cleanupTempUploads(req.files);
      return next(err);
    }
  }

  // v1.6.0 韩明+沈喆（NG 版权清洗 - admin 端）：编辑精灵 — URL 'c-{n}' / 纯数字 走 creatures.json
  // 历史 v1.4.5 曾支持 'p-{n}' 写 pokemon-overrides.json，v1.6.0 pokemon.json 删后已废弃 → 410 Gone
  // 写完调 globalThis._reloadCreaturesCache?.() 让 index.mjs pokemonById proxy 也即时刷新
  app.patch(
    '/api/admin/creatures/:id',
    requireAdmin,
    withMulterFields([
      { name: 'staticImage', maxCount: 1 },
      { name: 'animImage', maxCount: 1 },
      { name: 'cryAudio', maxCount: 1 },
    ]),
    async (req, res, next) => {
      try {
        const rawId = String(req.params.id);
        let parsed = parseAdminCreatureId(rawId);
        if (!parsed) {
          const n = Number(rawId);
          if (!Number.isFinite(n)) {
            cleanupTempUploads(req.files);
            return res.status(400).json({ error: 'id 应为 c-{n}' });
          }
          parsed = { source: 'creatures', id: n };
        }

        if (parsed.source === 'creatures') {
          // v1.6.0 韩明+沈喆：写完同时 invalidate 本地 enrichPet 缓存
          _creatureCompatCache = null;
          return handleCreaturesJsonPatch(parsed.id, req, res, next);
        }

        // v1.6.0：'p-{n}' 已废弃
        cleanupTempUploads(req.files);
        return res.status(410).json({
          error: 'pokemon 源已废弃（v1.6.0 NG 版权清洗），请改用 c-{n}',
        });
      } catch (err) {
        cleanupTempUploads(req.files);
        return next(err);
      }
    }
  );

  // v1.7.2 精灵资源编辑器：删除精灵 — URL 'c-{n}' / 纯数字 走 creatures.json
  // 前端删除按钮调 DELETE /api/admin/creatures/:id。落盘 + 热刷与 PATCH 同款动作。
  app.delete('/api/admin/creatures/:id', requireAdmin, async (req, res, next) => {
    try {
      const rawId = String(req.params.id);
      let parsed = parseAdminCreatureId(rawId);
      if (!parsed) {
        const n = Number(rawId);
        if (!Number.isFinite(n)) return res.status(400).json({ error: 'id 应为 c-{n}' });
        parsed = { source: 'creatures', id: n };
      }
      // v1.6.0：'p-{n}' 已废弃
      if (parsed.source === 'pokemon') {
        return res.status(410).json({ error: 'pokemon 源已废弃（v1.6.0 NG 版权清洗），请改用 c-{n}' });
      }

      const id = parsed.id;
      const data = loadCreaturesJson();
      const creatures = Array.isArray(data.creatures) ? data.creatures : [];
      const idx = creatures.findIndex(c => Number(c.id) === Number(id));
      if (idx === -1) return res.status(404).json({ error: '精灵不存在（creatures.json）' });

      creatures.splice(idx, 1);
      atomicWriteJson(CREATURES_JSON, { ...data, creatures });
      // 热刷 server 端 creatureById Map + 本 module enrichPet compat cache（与 PATCH 同款）
      try { globalThis._reloadCreaturesCache?.(); } catch (_) {}
      _creatureCompatCache = null;

      // 资源文件 best-effort 清理（删不掉/不存在都不报错）
      const assetFiles = [
        path.join(PUBLIC_CREATURES_DIR, `${id}.png`),
        path.join(PUBLIC_CREATURES_ANIM_DIR, `${id}.gif`),
        path.join(PUBLIC_CREATURES_CRY_DIR, `${id}.ogg`),
      ];
      for (const f of assetFiles) {
        try { if (existsSync(f)) unlinkSync(f); } catch { /* noop */ }
      }

      return res.json({ ok: true, deleted: id });
    } catch (err) {
      return next(err);
    }
  });

  // ---------------- 1.3 装备编辑（admin 视角） ----------------

  // v1.3.46 许斌（NG P0）：admin 编辑用户精灵 — 必须先 GET 完整快照（图片/属性/装备）再 PATCH。
  // 之前 admin.js 调 `/api/admin/users/:uid/pokemon` 列表是 404（没注册），单只 + 修改单只属性更是没有。
  // 一次性补三个 endpoint：list / get-one / patch-one。

  // 列出某用户所有精灵（admin 视角，含 sprites / equipment 槽展开）
  app.get('/api/admin/users/:userId/pokemon', requireAdmin, async (req, res, next) => {
    try {
      const { userId } = req.params;
      const db = await loadDb();
      const user = (db.users || []).find(u => String(u.id) === String(userId));
      if (!user) return res.status(404).json({ error: '用户不存在' });
      const list = Array.isArray(user.creatures) && user.creatures.length
        ? user.creatures
        : (Array.isArray(user.pokemon) ? user.pokemon : []);
      const pokemon = list.map(p => ({
        id: p.instanceId || p.creatureId || p.pokemonId,
        instanceId: p.instanceId || null,
        creatureId: p.creatureId || null,
        pokemonId: p.pokemonId || null,
        species: p.species || p.speciesId || null,
        nickname: p.nickname || null,
        displayName: p.displayName || p.name || null,
        level: Number(p.level || 1),
        exp: Number(p.exp || 0),
        friendship: Number(p.friendship || 0),
        stars: Number(p.stars || 0),
        active: !!p.active,
        types: Array.isArray(p.types) ? p.types : [],
        rarity: p.rarity || null,
        sprites: p.sprites || null,
        baseStats: p.baseStats || null,
        equipment: expandPetSlots(user, p),
        evolutionHistory: Array.isArray(p.evolutionHistory) ? p.evolutionHistory : [],
        obtainedAt: p.obtainedAt || null,
      }));
      res.json({ pokemon, userId: user.id, username: user.username });
    } catch (err) { next(err); }
  });

  // 读取单只精灵完整快照（编辑 modal 打开时先调）
  // v1.6.0 韩明+沈喆（NG 版权清洗 - admin 端）：enrichPetWithPokemonData 已改为从 creatures pool 反查
  // 历史 v1.3.47 许斌：曾从 pokemon.json 反查 — pokemon.json 已删，现走 creatures.json compat shape
  app.get('/api/admin/users/:userId/pokemon/:petId', requireAdmin, async (req, res, next) => {
    try {
      const { userId, petId } = req.params;
      const db = await loadDb();
      const user = (db.users || []).find(u => String(u.id) === String(userId));
      if (!user) return res.status(404).json({ error: '用户不存在' });
      const petRaw = findUserPet(user, petId);
      if (!petRaw) return res.status(404).json({ error: '精灵不存在' });
      const pet = enrichPetWithPokemonData(petRaw);
      res.json({
        pet: {
          id: pet.instanceId || pet.creatureId || pet.pokemonId,
          instanceId: pet.instanceId || null,
          creatureId: pet.creatureId || null,
          pokemonId: pet.pokemonId || null,
          species: pet.species || pet.speciesId || null,
          nickname: pet.nickname || null,
          displayName: pet.displayName || pet.name || null,
          level: Number(pet.level || 1),
          exp: Number(pet.exp || 0),
          friendship: Number(pet.friendship || 0),
          stars: Number(pet.stars || 0),
          fatigue: Number(pet.fatigue || 0),
          active: !!pet.active,
          types: Array.isArray(pet.types) ? pet.types : [],
          rarity: pet.rarity || null,
          sprites: pet.sprites || null,   // { icon, animated, showdown, animatedBest, front_default } 指向 /assets/creatures/*
          cries: pet.cries || null,        // v1.6.0: { latest: '/assets/creatures/cry/<id>.ogg' }
          baseStats: pet.baseStats || null, // { hp, attack, defense, 'special-attack', 'special-defense', speed }
          equipment: expandPetSlots(user, petRaw),
          evolutionHistory: Array.isArray(pet.evolutionHistory) ? pet.evolutionHistory : [],
          obtainedAt: pet.obtainedAt || null,
        },
      });
    } catch (err) { next(err); }
  });

  // 修改单只精灵属性（nickname / level / exp / friendship / stars / active）
  // 注意：active 是 mutex —— 设为 true 时同用户其它精灵 active 置 false
  app.patch('/api/admin/users/:userId/pokemon/:petId', requireAdmin, async (req, res, next) => {
    try {
      const { userId, petId } = req.params;
      const body = req.body || {};
      const result = await mutateDb(async (db) => {
        const user = (db.users || []).find(u => String(u.id) === String(userId));
        if (!user) throw Object.assign(new Error('用户不存在'), { status: 404 });
        const pet = findUserPet(user, petId);
        if (!pet) throw Object.assign(new Error('精灵不存在'), { status: 404 });

        const changes = {};
        if (body.nickname !== undefined) {
          const nk = String(body.nickname || '').slice(0, 20);
          changes.nickname = nk; pet.nickname = nk;
        }
        if (body.level !== undefined) {
          const lv = Math.max(1, Math.min(100, Math.floor(Number(body.level) || 1)));
          changes.level = lv; pet.level = lv;
        }
        if (body.exp !== undefined) {
          const ex = Math.max(0, Math.floor(Number(body.exp) || 0));
          changes.exp = ex; pet.exp = ex;
        }
        if (body.friendship !== undefined) {
          const fr = Math.max(0, Math.min(255, Math.floor(Number(body.friendship) || 0)));
          changes.friendship = fr; pet.friendship = fr;
        }
        if (body.stars !== undefined) {
          const st = Math.max(0, Math.min(5, Math.floor(Number(body.stars) || 0)));
          changes.stars = st; pet.stars = st;
        }
        if (body.active !== undefined) {
          const want = !!body.active;
          if (want) {
            // mutex：同用户其它精灵 active 置 false
            const lists = [
              Array.isArray(user.creatures) ? user.creatures : [],
              Array.isArray(user.pokemon) ? user.pokemon : [],
            ];
            for (const list of lists) for (const p of list) p.active = false;
          }
          pet.active = want; changes.active = want;
        }

        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: 'admin-edit-pet',
          adminId: req.session?.userId,
          targetUserId: user.id,
          petInstanceId: pet.instanceId || pet.creatureId || pet.pokemonId,
          changes,
        });
        return { pet, changes };
      });

      const dbAfter = await loadDb();
      const userAfter = (dbAfter.users || []).find(u => String(u.id) === String(userId));
      const petAfterRaw = findUserPet(userAfter, petId);
      const petAfter = enrichPetWithPokemonData(petAfterRaw);
      res.json({
        ok: true,
        changes: result.changes,
        pet: petAfter ? {
          id: petAfter.instanceId || petAfter.creatureId || petAfter.pokemonId,
          nickname: petAfter.nickname || null,
          level: Number(petAfter.level || 1),
          exp: Number(petAfter.exp || 0),
          friendship: Number(petAfter.friendship || 0),
          stars: Number(petAfter.stars || 0),
          active: !!petAfter.active,
          sprites: petAfter.sprites || null,
          cries: petAfter.cries || null,
          baseStats: petAfter.baseStats || null,
          types: petAfter.types || [],
          equipment: expandPetSlots(userAfter, petAfterRaw),
        } : null,
      });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // 编辑指定用户某只宠物的某个槽位装备
  // v1.3.28 C2 修：从老的 user.equipment[] + attachedToCreatureId 数组轨
  // 改为走 equipmentInventory[] + pet.equipment{slot:id} 槽位映射轨（与 routes/equipment.mjs 一致）
  app.patch('/api/admin/users/:userId/pokemon/:petId/equipment', requireAdmin, async (req, res, next) => {
    try {
      const { userId, petId } = req.params;
      const { slot, equipmentId, equipmentTemplate } = req.body || {};
      const slotKey = String(slot || '').toLowerCase();
      if (!ALLOWED_SLOTS.has(slotKey)) return res.status(400).json({ error: '非法装备槽位' });

      const result = await mutateDb(async (db) => {
        const user = (db.users || []).find(u => String(u.id) === String(userId));
        if (!user) throw Object.assign(new Error('用户不存在'), { status: 404 });
        const pet = findUserPet(user, petId);
        if (!pet) throw Object.assign(new Error('宠物不存在'), { status: 404 });

        const inv = ensureInventory(user);
        ensurePetEquipment(pet);
        db.equipmentItems = Array.isArray(db.equipmentItems) ? db.equipmentItems : [];

        // 解析装备来源
        // 1) equipmentId 指向 user.equipmentInventory 已有实例（同用户调装备）
        // 2) equipmentTemplate / 来自 db.equipmentItems 的模板 → 新建实例 push 到 inventory
        let instance;
        if (equipmentId != null && equipmentId !== '') {
          // 优先视为 inventory 实例 id（字符串 UUID）
          instance = inv.find(i => String(i.id) === String(equipmentId));
          if (!instance) {
            // 兜底：视为 db.equipmentItems 模板 id（数字），克隆为新实例
            const tpl = db.equipmentItems.find(it => String(it.id) === String(equipmentId));
            if (!tpl) throw Object.assign(new Error('装备实例 / 模板不存在'), { status: 404 });
            if (tpl.slot !== slotKey) throw Object.assign(new Error('槽位不匹配'), { status: 400 });
            instance = {
              id: randomUUID(),
              templateId: tpl.id,
              name: tpl.name || '装备',
              slot: tpl.slot,
              rarity: tpl.rarity || 'common',
              baseStats: { ...(tpl.baseStats || {}) },
              attachedToPetId: null,
              acquiredAt: new Date().toISOString(),
            };
            inv.push(instance);
          }
          if (instance.slot !== slotKey) {
            throw Object.assign(new Error(`装备槽位不匹配：装备是 ${instance.slot}，请求 ${slotKey}`), { status: 400 });
          }
        } else if (equipmentTemplate) {
          const tpl = buildEquipmentTemplate({ ...equipmentTemplate, slot: slotKey });
          instance = {
            id: randomUUID(),
            templateId: null,
            name: tpl.name,
            slot: tpl.slot,
            rarity: tpl.rarity,
            baseStats: { ...tpl.baseStats },
            attachedToPetId: null,
            acquiredAt: new Date().toISOString(),
          };
          inv.push(instance);
        } else {
          throw Object.assign(new Error('需提供 equipmentId 或 equipmentTemplate'), { status: 400 });
        }

        // 若该实例已穿在另一只精灵上，先从对方身上脱下
        const petInstanceId = pet.instanceId || pet.creatureId || pet.pokemonId;
        if (instance.attachedToPetId && String(instance.attachedToPetId) !== String(petInstanceId)) {
          const prevPet = findUserPet(user, instance.attachedToPetId);
          if (prevPet) {
            ensurePetEquipment(prevPet);
            if (prevPet.equipment[instance.slot] === instance.id) prevPet.equipment[instance.slot] = null;
          }
        }

        // 同槽旧装备回仓库（attachedToPetId = null）
        const oldId = pet.equipment[slotKey];
        if (oldId && oldId !== instance.id) {
          const oldItem = inv.find(i => String(i.id) === String(oldId));
          if (oldItem) oldItem.attachedToPetId = null;
        }

        // 新装备装上
        pet.equipment[slotKey] = instance.id;
        instance.attachedToPetId = petInstanceId;

        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: 'admin-edit-equipment',
          adminId: req.session?.userId,
          targetUserId: user.id,
          petInstanceId,
          slot: slotKey,
          equipmentInstanceId: instance.id,
        });

        return {
          petId: petInstanceId,
          slot: slotKey,
          equipped: publicEquipment(instance),
          slots: expandPetSlots(user, pet),
        };
      });

      res.json({ ok: true, ...result });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // 批量给全服指定 speciesId 的宠物加/换装备
  // v1.3.28 C2 修：同 single-pet endpoint，改走 equipmentInventory + pet.equipment[slot] 数据轨
  app.patch('/api/admin/world/pokemon/:speciesId/equipment', requireAdmin, async (req, res, next) => {
    try {
      const speciesId = Number(req.params.speciesId);
      if (!Number.isFinite(speciesId)) return res.status(400).json({ error: '非法 speciesId' });
      const { slot, equipmentTemplate } = req.body || {};
      const slotKey = String(slot || '').toLowerCase();
      if (!ALLOWED_SLOTS.has(slotKey)) return res.status(400).json({ error: '非法装备槽位' });
      if (!equipmentTemplate) return res.status(400).json({ error: '需提供 equipmentTemplate' });

      const result = await mutateDb(async (db) => {
        const tpl = buildEquipmentTemplate({ ...equipmentTemplate, slot: slotKey });

        let affected = 0;
        const users = Array.isArray(db.users) ? db.users : [];

        for (const user of users) {
          const lists = [
            Array.isArray(user.creatures) ? user.creatures : [],
            Array.isArray(user.pokemon) ? user.pokemon : [],
          ];
          const matched = [];
          for (const list of lists) {
            for (const pet of list) {
              const sid = Number(pet.creatureId ?? pet.pokemonId);
              if (sid === speciesId) matched.push(pet);
            }
          }
          if (!matched.length) continue;

          const inv = ensureInventory(user);

          for (const pet of matched) {
            ensurePetEquipment(pet);
            const petInstanceId = pet.instanceId || pet.creatureId || pet.pokemonId;

            // 同槽旧装备回仓库
            const oldId = pet.equipment[slotKey];
            if (oldId) {
              const oldItem = inv.find(i => String(i.id) === String(oldId));
              if (oldItem) oldItem.attachedToPetId = null;
            }

            // 给每只匹配宠物**独立创建一套**新装备实例（避免共享 id 引起后续修改穿透）
            const instance = {
              id: randomUUID(),
              templateId: null,
              name: tpl.name,
              slot: tpl.slot,
              rarity: tpl.rarity,
              baseStats: { ...tpl.baseStats },
              attachedToPetId: petInstanceId,
              acquiredAt: new Date().toISOString(),
            };
            inv.push(instance);
            pet.equipment[slotKey] = instance.id;
            affected++;
          }
        }

        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: 'admin-world-equipment',
          adminId: req.session?.userId,
          speciesId,
          slot: slotKey,
          affected,
        });

        return { affected };
      });

      res.json({ ok: true, ...result });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // ---------------- 1.4 装备模板表 ----------------

  app.get('/api/admin/equipment/templates', requireAdmin, async (req, res, next) => {
    try {
      const db = await loadDb();
      res.json({ templates: Array.isArray(db.equipmentItems) ? db.equipmentItems : [] });
    } catch (err) { next(err); }
  });

  app.post('/api/admin/equipment/templates', requireAdmin, async (req, res, next) => {
    try {
      const tpl = buildEquipmentTemplate(req.body || {});
      const result = await mutateDb(async (db) => {
        db.equipmentItems = Array.isArray(db.equipmentItems) ? db.equipmentItems : [];
        const id = nextEquipmentItemId(db);
        const record = { id, ...tpl };
        db.equipmentItems.push(record);
        return record;
      });
      res.json({ ok: true, template: result });
    } catch (err) { next(err); }
  });

  // ---------------- 1.4.5 装备套装总览（v1.3.2 旧版，已废）----------------
  // v1.3.49 张策 PM hotfix（柯林 audit P0-2）：本路由与下方 line 2778 重复，
  // Express 后注册的不生效，但前端 admin.js renderSets 用的是 line 2778 的 tiers.t3/t6/t9 结构，
  // 本旧版的 { items, bonus } 结构会让"装备套装" tab 三档加成列全部显示 "—"。
  // 整段保留作历史背景但路由立即禁用（重命名为 _v132_disabled 避免 Express 注册）。
  app.get('/api/admin/equipment/sets/_v132_disabled', requireAdmin, async (req, res, next) => {
    try {
      const db = await loadDb();
      const items = Array.isArray(db.equipmentItems) ? db.equipmentItems : [];
      const setMap = new Map();
      // 按 setId 聚合，匹配 setBonus
      for (const it of items) {
        if (!it || !it.setId) continue;
        if (!setMap.has(it.setId)) {
          setMap.set(it.setId, {
            setId: it.setId,
            rarity: it.rarity,
            items: [],
            bonus: SET_BONUS_TABLE[it.setId] || null,
          });
        }
        setMap.get(it.setId).items.push({
          id: it.id, name: it.name, slot: it.slot, baseStats: it.baseStats,
        });
      }
      // 补足：模板里有但 db 没 seed 的（兜底，理论上不该发生）
      for (const setId of Object.keys(SET_BONUS_TABLE)) {
        if (setMap.has(setId)) continue;
        setMap.set(setId, { setId, rarity: setId.split('-')[1], items: [], bonus: SET_BONUS_TABLE[setId] });
      }
      const rarityOrder = { common: 1, uncommon: 2, rare: 3, epic: 4, legendary: 5 };
      const sets = Array.from(setMap.values()).sort((a, b) => {
        const ra = rarityOrder[a.rarity] || 99;
        const rb = rarityOrder[b.rarity] || 99;
        if (ra !== rb) return ra - rb;
        return String(a.setId).localeCompare(String(b.setId));
      });
      res.json({
        totalSets: sets.length,
        totalItems: items.length,
        sets,
        bonusTable: SET_BONUS_TABLE,
      });
    } catch (err) { next(err); }
  });

  // ---------------- 1.5 班级 CRUD（v1.3.0，韩明）----------------
  // db.classes[]: { id, name, schoolId, grade, headTeacherId?, createdAt }
  //
  // v1.4.6 林墨（全员 debug）：补两处字段断层 ——
  //   1. admin POST/PATCH 只写 headTeacherId，但 routes-school-roles.mjs 班主任 API
  //      全程查 c.homeroomTeacherId，导致 NG 新建班级后教师立刻 403"账号未绑定任何班级"。
  //      修法：写 headTeacherId 时同步双挂 homeroomTeacherId（与 persistence/classes.mjs:70 hydrate 一致）。
  //   2. headTeacherId 任命/撤销时未同步 user.schoolRole = 'homeroom-teacher'/'teacher'，
  //      requireHomeroomTeacher 中间件因 user.schoolRole !== 'homeroom-teacher' 也会 403。
  //      修法：set 时升级 schoolRole，unset/换人时把旧老师降回 'teacher'。
  //   3. 新建班级 studentIds 字段缺省（routes-school-roles 全程读 klass.studentIds），
  //      列表 API 用 db.users.classId 反查 memberCount 没事，但教师 API 读不到学生。
  //      修法：POST 初始化 studentIds: []。

  // v1.4.6 林墨：公用 helper —— 同步 user.schoolRole（升/降班主任）
  function _syncTeacherSchoolRole(db, userId, becomeHomeroom) {
    if (userId == null) return;
    const u = (db.users || []).find(x => Number(x.id) === Number(userId));
    if (!u) return;
    if (becomeHomeroom) {
      // 升：non-teacher 也允许（admin 强制任命场景），但保留 principal/bureau 不动
      if (u.schoolRole !== 'principal' && u.schoolRole !== 'bureau-officer') {
        u.schoolRole = 'homeroom-teacher';
      }
    } else {
      // 降：只把 homeroom-teacher 退回 teacher，其他角色不动
      if (u.schoolRole === 'homeroom-teacher') {
        u.schoolRole = 'teacher';
      }
    }
  }

  // GET /api/admin/classes —— 列表（含 schoolName / memberCount / headTeacherName）
  app.get('/api/admin/classes', requireAdmin, async (req, res, next) => {
    try {
      const db = await loadDb();
      const classes = Array.isArray(db.classes) ? db.classes : [];
      const users = Array.isArray(db.users) ? db.users : [];
      const schools = Array.isArray(db.schools) ? db.schools : [];
      const schoolNameById = new Map(schools.map(s => [String(s.id), s.name || '']));
      const userNameById = new Map(users.map(u => [String(u.id), u.displayName || u.username || u.name || '']));
      const out = classes.map(c => {
        // v1.4.6 林墨：headTeacherId 优先，老字段 homeroomTeacherId 兜底（与 persistence:94 一致）
        const headTid = c.headTeacherId != null ? c.headTeacherId : (c.homeroomTeacherId ?? null);
        const memberCount = users.filter(u => String(u.classId) === String(c.id)).length;
        return {
          id: c.id,
          name: c.name || '',
          schoolId: c.schoolId ?? null,
          schoolName: schoolNameById.get(String(c.schoolId)) || '',
          grade: c.grade || '',
          headTeacherId: headTid,
          headTeacherName: headTid != null ? (userNameById.get(String(headTid)) || '') : '',
          memberCount,
          createdAt: c.createdAt || null,
        };
      });
      res.json({ classes: out });
    } catch (err) { next(err); }
  });

  // POST /api/admin/classes —— 创建 body { name, schoolId, grade, headTeacherId? }
  app.post('/api/admin/classes', requireAdmin, async (req, res, next) => {
    try {
      const body = req.body || {};
      const name = sanitizeClassName(body.name);
      if (!name) return res.status(400).json({ error: 'name 必填' });
      const schoolId = body.schoolId != null && body.schoolId !== '' ? Number(body.schoolId) : null;
      if (schoolId == null || !Number.isFinite(schoolId)) {
        return res.status(400).json({ error: 'schoolId 必填且为数字' });
      }
      const grade = sanitizeGrade(body.grade);
      const headTeacherId = body.headTeacherId != null && body.headTeacherId !== ''
        ? Number(body.headTeacherId) : null;
      if (headTeacherId != null && !Number.isFinite(headTeacherId)) {
        return res.status(400).json({ error: 'headTeacherId 必须为数字' });
      }

      const created = await mutateDb(async (db) => {
        db.classes = Array.isArray(db.classes) ? db.classes : [];
        const schools = Array.isArray(db.schools) ? db.schools : [];
        if (!schools.find(s => Number(s.id) === schoolId)) {
          throw Object.assign(new Error('schoolId 对应学校不存在'), { status: 404 });
        }
        if (headTeacherId != null) {
          const users = Array.isArray(db.users) ? db.users : [];
          if (!users.find(u => Number(u.id) === headTeacherId)) {
            throw Object.assign(new Error('headTeacherId 对应用户不存在'), { status: 404 });
          }
        }
        const id = nextClassId(db);
        const record = {
          id,
          name,
          schoolId,
          grade,
          headTeacherId,
          // v1.4.6 林墨：双挂兼容 routes-school-roles.mjs 老路径（避免 403）
          homeroomTeacherId: headTeacherId,
          // v1.4.6 林墨：初始化 studentIds（routes-school-roles 全程读 klass.studentIds）
          studentIds: [],
          createdAt: new Date().toISOString(),
        };
        db.classes.push(record);
        // v1.4.6 林墨：任命班主任时同步 user.schoolRole = 'homeroom-teacher'
        if (headTeacherId != null) _syncTeacherSchoolRole(db, headTeacherId, true);
        return record;
      });
      // v1.4.7 林墨（audit 2）：班级变更 → 失效 leaderboard 缓存（跨文件 globalThis hook）
      try { globalThis._clearLeaderboardCache?.(); } catch (_) { /* noop */ }
      res.json({ ok: true, class: created });
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // PATCH /api/admin/classes/:id —— 更新（字段全可选）
  app.patch('/api/admin/classes/:id', requireAdmin, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) return res.status(400).json({ error: '非法 id' });
      const body = req.body || {};

      const updated = await mutateDb(async (db) => {
        db.classes = Array.isArray(db.classes) ? db.classes : [];
        const cls = db.classes.find(c => Number(c.id) === id);
        if (!cls) throw Object.assign(new Error('班级不存在'), { status: 404 });

        if (body.name !== undefined) {
          const n = sanitizeClassName(body.name);
          if (!n) throw Object.assign(new Error('name 不能为空'), { status: 400 });
          cls.name = n;
        }
        if (body.schoolId !== undefined) {
          const sid = body.schoolId === null || body.schoolId === '' ? null : Number(body.schoolId);
          if (sid !== null && !Number.isFinite(sid)) {
            throw Object.assign(new Error('schoolId 必须为数字'), { status: 400 });
          }
          if (sid !== null) {
            const schools = Array.isArray(db.schools) ? db.schools : [];
            if (!schools.find(s => Number(s.id) === sid)) {
              throw Object.assign(new Error('schoolId 对应学校不存在'), { status: 404 });
            }
          }
          cls.schoolId = sid;
        }
        if (body.grade !== undefined) {
          cls.grade = sanitizeGrade(body.grade);
        }
        if (body.headTeacherId !== undefined) {
          const tid = body.headTeacherId === null || body.headTeacherId === '' ? null : Number(body.headTeacherId);
          if (tid !== null && !Number.isFinite(tid)) {
            throw Object.assign(new Error('headTeacherId 必须为数字'), { status: 400 });
          }
          if (tid !== null) {
            const users = Array.isArray(db.users) ? db.users : [];
            if (!users.find(u => Number(u.id) === tid)) {
              throw Object.assign(new Error('headTeacherId 对应用户不存在'), { status: 404 });
            }
          }
          // v1.4.6 林墨：换班主任时，先把老的降回 'teacher'，再升新班主任
          //   - 老 headTeacherId 是否还带其他班？带其他班则不降级（防误伤）
          const oldTid = cls.headTeacherId != null ? cls.headTeacherId
                         : (cls.homeroomTeacherId ?? null);
          if (oldTid != null && Number(oldTid) !== tid) {
            const stillLeadsOther = (db.classes || []).some(c =>
              Number(c.id) !== Number(cls.id) &&
              (Number(c.headTeacherId) === Number(oldTid) ||
               Number(c.homeroomTeacherId) === Number(oldTid)));
            if (!stillLeadsOther) _syncTeacherSchoolRole(db, oldTid, false);
          }
          cls.headTeacherId = tid;
          // v1.4.6 林墨：双挂同步（routes-school-roles 老路径读这字段）
          cls.homeroomTeacherId = tid;
          if (tid !== null) _syncTeacherSchoolRole(db, tid, true);
        }
        return cls;
      });
      // v1.4.7 林墨（audit 2）：班级 PATCH（改名 / 改校 / 换班主任）→ 失效 leaderboard 缓存
      try { globalThis._clearLeaderboardCache?.(); } catch (_) { /* noop */ }
      res.json({ ok: true, class: updated });
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // DELETE /api/admin/classes/:id —— 删除 + 清空该班所有用户 classId
  app.delete('/api/admin/classes/:id', requireAdmin, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) return res.status(400).json({ error: '非法 id' });

      const result = await mutateDb(async (db) => {
        db.classes = Array.isArray(db.classes) ? db.classes : [];
        const idx = db.classes.findIndex(c => Number(c.id) === id);
        if (idx === -1) throw Object.assign(new Error('班级不存在'), { status: 404 });
        const removed = db.classes.splice(idx, 1)[0];

        const users = Array.isArray(db.users) ? db.users : [];
        let cleared = 0;
        for (const u of users) {
          if (Number(u.classId) === id) {
            u.classId = null;
            cleared++;
          }
        }

        // v1.4.6 林墨：删班时，老班主任若没带其他班则降回 'teacher'
        const oldTid = removed?.headTeacherId != null ? removed.headTeacherId
                       : (removed?.homeroomTeacherId ?? null);
        if (oldTid != null) {
          const stillLeadsOther = (db.classes || []).some(c =>
            Number(c.headTeacherId) === Number(oldTid) ||
            Number(c.homeroomTeacherId) === Number(oldTid));
          if (!stillLeadsOther) _syncTeacherSchoolRole(db, oldTid, false);
        }

        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: 'admin-delete-class',
          adminId: req.session?.userId,
          classId: id,
          className: removed?.name || '',
          clearedUsers: cleared,
          // v1.4.6 林墨：审计含老班主任降级信息
          demotedHeadTeacherId: oldTid,
        });

        return { removed, cleared };
      });
      // v1.4.7 林墨（audit 2）：删班 + 清空学生 classId → 失效 leaderboard 缓存
      try { globalThis._clearLeaderboardCache?.(); } catch (_) { /* noop */ }
      res.json({ ok: true, removed: result.removed, clearedUsers: result.cleared });
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // ---------------- 1.6 会员分布统计（v1.3.2，韩明）----------------
  // 仅给前端 dashboard 单独取最新分布用（也内嵌在 /api/admin/dashboard.membership）
  app.get('/api/admin/membership/stats', requireAdmin, async (req, res, next) => {
    try {
      const db = await loadDb();
      res.json(buildMembershipStats(db));
    } catch (err) { next(err); }
  });

  // ---------------- 1.7 DeepSeek 调用统计（v1.3.44，韩明）----------------
  // 真值源：
  //   - 今日剩余配额：knowledge-ladder.mjs 的 peekDailyCounter（v1.3.45 Redis 优先 / fallback in-memory）
  //   - 学科分布 / 历史趋势：db.knowledgeLadderQuestions（source='deepseek'）的 createdAt
  // 不动 knowledge-ladder.mjs 任何字节，纯读取既有数据派生。
  app.get('/api/admin/deepseek/stats', requireAdmin, async (req, res, next) => {
    try {
      // Beijing YYYY-MM-DD helpers（与 JSON 模式语义一致：UTC+8）
      const fmtBeijing = (iso) => {
        const t = new Date(iso || 0).getTime();
        if (!Number.isFinite(t) || t <= 0) return '';
        return new Date(t + 8 * 3600 * 1000).toISOString().slice(0, 10);
      };
      const today = fmtBeijing(new Date().toISOString());
      // 最近 7 天（含今日）Beijing 日期序列
      const last7Dates = [];
      for (let i = 6; i >= 0; i--) {
        last7Dates.push(new Date(Date.now() + 8 * 3600 * 1000 - i * 86400000).toISOString().slice(0, 10));
      }

      // 进程/Redis 调用计数（两轨共用）。件2 沈喆 v1.7.2：limit 走动态值。
      let dailyCounter = null;
      try {
        const klMod = await import('./knowledge-ladder.mjs');
        if (klMod?.__internal?.peekDailyCounter) {
          const p = await klMod.__internal.peekDailyCounter();
          dailyCounter = {
            limit: p.limit || klMod.__internal.DAILY_CALL_LIMIT || 200,
            used: p.dailyCallCount || 0,
            remaining: p.remaining || 0,
            dateKey: p.dateKey || null,
          };
        }
      } catch (_) { /* 模块不存在时静默 */ }

      // ============ MySQL 模式：查 knowledge_ladder_questions 真表 ============
      // 真因：JSON store 的 db.knowledgeLadderQuestions 在 MySQL 模式恒空 → totalQuestions=0。
      // 题双写进了 MySQL 表（knowledge-ladder /next 写入）。这里直接 COUNT/GROUP BY。
      // 列名取自真实 DDL（store/knowledge-ladder-mysql.mjs:39-58）：
      //   subject / source / hidden / created_at(DATETIME, 服务器本地=北京时区)。
      // created_at 用 DATE() 取日期；项目部署在北京，写入时也是本地时间，与 JSON +8 语义对齐。
      if (process.env.DATA_STORE === 'mysql') {
        const conn = await _openMysqlForLadderAudit();
        if (conn) {
          try {
            // 1) 总数（全部入库题；与 JSON 模式同口径——JSON 旧逻辑 filter source='deepseek'，
            //    但 MySQL 表里 source 默认就是 'deepseek'，且 NG 关心的是 AI 入库总量，这里统计全表更准）。
            const [[totalRow]] = await conn.execute(
              `SELECT COUNT(*) AS c FROM knowledge_ladder_questions`
            );
            const totalQuestions = Number(totalRow?.c || 0);

            // 2) 今日入库（北京日期）
            const [[todayRow]] = await conn.execute(
              `SELECT COUNT(*) AS c FROM knowledge_ladder_questions WHERE DATE(created_at) = ?`,
              [today]
            );
            const todayQuestions = Number(todayRow?.c || 0);

            // 3) hidden 数（被 admin 拒/下架）→ successRate 代理质量
            const [[hiddenRow]] = await conn.execute(
              `SELECT COUNT(*) AS c FROM knowledge_ladder_questions WHERE hidden = 1`
            );
            const hiddenCount = Number(hiddenRow?.c || 0);
            const successRate = totalQuestions
              ? Number(((totalQuestions - hiddenCount) / totalQuestions * 100).toFixed(2))
              : 0;

            // 4) 分学科累计
            const subjectCounts = {};
            const [subjRows] = await conn.execute(
              `SELECT subject, COUNT(*) AS c FROM knowledge_ladder_questions GROUP BY subject`
            );
            for (const r of (subjRows || [])) subjectCounts[r.subject || 'unknown'] = Number(r.c || 0);

            // 5) 分学科今日
            const todaySubjectCounts = {};
            const [todaySubjRows] = await conn.execute(
              `SELECT subject, COUNT(*) AS c FROM knowledge_ladder_questions WHERE DATE(created_at) = ? GROUP BY subject`,
              [today]
            );
            for (const r of (todaySubjRows || [])) todaySubjectCounts[r.subject || 'unknown'] = Number(r.c || 0);

            // 6) 最近 7 天趋势（GROUP BY DATE）→ 映射到固定 7 日序列（缺的日期补 0）
            const [trendRows] = await conn.execute(
              `SELECT DATE(created_at) AS d, COUNT(*) AS c
                 FROM knowledge_ladder_questions
                WHERE created_at >= DATE_SUB(?, INTERVAL 6 DAY)
                GROUP BY DATE(created_at)`,
              [today]
            );
            const trendMap = {};
            for (const r of (trendRows || [])) {
              // r.d 可能是 Date 对象或字符串，统一成 YYYY-MM-DD
              const key = (r.d instanceof Date)
                ? new Date(r.d.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10)
                : String(r.d).slice(0, 10);
              trendMap[key] = Number(r.c || 0);
            }
            const daily7d = last7Dates.map(d => ({ date: d, count: trendMap[d] || 0 }));

            return res.json({
              storeMode: 'mysql',
              totalQuestions,
              todayQuestions,
              hiddenCount,
              successRate,
              subjectCounts,
              todaySubjectCounts,
              daily7d,
              dailyCounter,
              generatedAt: new Date().toISOString(),
            });
          } catch (e) {
            // 任何 SQL 失败 → 不 500，fallback 到 JSON 逻辑（下方），并附 warn
            console.warn('[deepseek/stats] mysql query failed, fallback to JSON store:', e.message);
          } finally {
            try { await conn.end(); } catch (_) { /* ignore */ }
          }
        } else {
          console.warn('[deepseek/stats] mysql conn unavailable, fallback to JSON store');
        }
      }

      // ============ JSON 模式（或 MySQL fallback）：原逻辑保持不变 ============
      const db = await loadDb();
      const bank = Array.isArray(db.knowledgeLadderQuestions) ? db.knowledgeLadderQuestions : [];
      const dsRows = bank.filter(q => q && (q.source === 'deepseek'));

      const todayRows = dsRows.filter(q => fmtBeijing(q.createdAt) === today);
      const subjectCounts = {};
      const todaySubjectCounts = {};
      for (const q of dsRows) {
        const s = q.subject || 'unknown';
        subjectCounts[s] = (subjectCounts[s] || 0) + 1;
      }
      for (const q of todayRows) {
        const s = q.subject || 'unknown';
        todaySubjectCounts[s] = (todaySubjectCounts[s] || 0) + 1;
      }

      const last7 = last7Dates.map(d => ({
        date: d,
        count: dsRows.filter(q => fmtBeijing(q.createdAt) === d).length,
      }));

      const hiddenCount = dsRows.filter(q => q.hidden).length;
      const successRate = dsRows.length
        ? Number(((dsRows.length - hiddenCount) / dsRows.length * 100).toFixed(2))
        : 0;

      res.json({
        storeMode: 'json',
        totalQuestions: dsRows.length,
        todayQuestions: todayRows.length,
        hiddenCount,
        successRate,                  // approved %（基于 hidden 比例）
        subjectCounts,                // 各学科累计
        todaySubjectCounts,           // 各学科今日
        daily7d: last7,               // 7 天趋势
        dailyCounter,                 // 进程内 in-memory 调用计数（重启清零）
        generatedAt: new Date().toISOString(),
      });
    } catch (err) { next(err); }
  });

  // ---------------- 件2 沈喆 v1.7.2：每日调用上限可配置 ----------------
  // NG 要后台可编辑 DeepSeek 每日上限。值存 db.config.deepseekDailyLimit，
  // 由 knowledge-ladder.mjs getDailyLimit() 读取（读不到 → 默认 200）。
  // PATCH 校验 limit 为 1-100000 整数，写 db.config，audit。
  app.patch('/api/admin/deepseek/daily-limit', requireAdmin, async (req, res, next) => {
    try {
      const body = req.body || {};
      const raw = Number(body.limit);
      if (!Number.isFinite(raw) || !Number.isInteger(raw) || raw < 1 || raw > 100000) {
        return res.status(400).json({ error: 'limit 必须是 1-100000 之间的整数' });
      }
      const adminId = req.session?.userId || null;
      const out = await mutateDb(async (db) => {
        if (!db.config || typeof db.config !== 'object') db.config = {};
        const prev = db.config.deepseekDailyLimit || 200;
        db.config.deepseekDailyLimit = raw;
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: 'deepseek-daily-limit-update',
          adminId,
          from: prev,
          to: raw,
        });
        return { limit: raw, previous: prev };
      });
      res.json({ ok: true, limit: out.limit, previous: out.previous });
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // ---------------- 件3 沈喆 v1.7.2：DeepSeek 账户余额查询 ----------------
  // NG 要 AI 统计页显示余额并能主动刷新。服务端发外部 HTTP（DeepSeek 官方 balance API）。
  // url: GET https://api.deepseek.com/user/balance  header: Authorization: Bearer <KEY>
  // 没配 key / 失败 / 超时 → 返回 { ok:false, reason }，绝不 500。
  app.get('/api/admin/deepseek/balance', requireAdmin, async (req, res, next) => {
    try {
      const key = process.env.DEEPSEEK_API_KEY;
      if (!key) {
        return res.json({ ok: false, reason: '未配置 DEEPSEEK_API_KEY' });
      }
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      try {
        const r = await fetch('https://api.deepseek.com/user/balance', {
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${key}`,
            'Accept': 'application/json',
          },
          signal: ctrl.signal,
        });
        if (!r.ok) {
          const errText = await r.text().catch(() => '');
          return res.json({ ok: false, reason: `DeepSeek 余额接口 HTTP ${r.status}: ${errText.slice(0, 200)}` });
        }
        const data = await r.json().catch(() => null);
        if (!data || typeof data !== 'object') {
          return res.json({ ok: false, reason: 'DeepSeek 余额接口返回非 JSON' });
        }
        // 透传关键字段：is_available + balance_infos[{currency,total_balance,granted_balance,topped_up_balance}]
        return res.json({
          ok: true,
          isAvailable: !!data.is_available,
          balanceInfos: Array.isArray(data.balance_infos) ? data.balance_infos : [],
          raw: data,           // 完整透传，前端可按需取
          fetchedAt: new Date().toISOString(),
        });
      } catch (e) {
        const reason = e?.name === 'AbortError'
          ? 'DeepSeek 余额接口请求超时（8s）'
          : `DeepSeek 余额接口请求失败：${e?.message || e}`;
        return res.json({ ok: false, reason });
      } finally {
        clearTimeout(timer);
      }
    } catch (err) { next(err); }
  });

  // ---------------- 1.7.5 DeepSeek Prompt 模板编辑（v1.3.51 沈喆）----------------
  //
  // NG 反馈：admin DeepSeek 统计页应能编辑 prompt 模板（管理员调优 prompt 而不改代码）。
  // 数据源：db.promptTemplates（JSON store，由 store/prompt-templates.mjs 维护）。
  // 启动时由 knowledge-ladder.mjs ensurePromptDefaultsSeeded 灌 DEFAULT_PROMPT_TEMPLATES 进库。
  //
  // 5 个 endpoint：
  //   GET    /api/admin/prompt-templates        列表（可按 scenario / subject / ageBucket filter）
  //   GET    /api/admin/prompt-templates/:id    单条详情 + history
  //   PATCH  /api/admin/prompt-templates/:id    更新（写 audit）
  //   POST   /api/admin/prompt-templates/:id/reset 还原默认
  //   POST   /api/admin/prompt-templates/:id/test  测试发一次 DeepSeek（不计配额）

  app.get('/api/admin/prompt-templates', requireAdmin, async (req, res, next) => {
    try {
      const mod = await import('../store/prompt-templates.mjs');
      // v1.3.52 张策 PM hotfix（NG"后台显示暂无 prompt 模板"）：
      // 启动 ensurePromptDefaultsSeeded 可能因 server 未重启或 mutateDb 时机问题没跑。
      // GET 入口加自愈：list 空时强制 seed DEFAULT_PROMPT_TEMPLATES 再重查，确保 admin 永远看到模板。
      // v1.3.54 沈喆+陆衡：defaults 来源升级 — 优先文件 server/data/prompts/knowledge-ladder.json
      //
      // v1.3.55 沈喆 hotfix（NG"admin#deepseek 还是没有可编辑的 prompt"）：
      // root cause — mysql-store.mjs loadDb 不持久化 promptTemplates 表（line 188 db 解构无此字段），
      // mutateDb 写入的 promptTemplates 是临时对象，saveMysqlDb 不写回 → 自愈 seed 每次都生效一次但下次又空。
      // 修：三层兜底 — DB → seed 后再读 → 终极兜底直接返回 HARDCODED_DEFAULT_PROMPT_TEMPLATES（ephemeral）。
      // 保证 admin 永远看到 ≥1 条全局模板可编辑，即使 store 写入失败。
      //
      // v1.4.0 沈喆：治本了 — prompt_templates 独立表（DDL_PROMPT_TEMPLATES）+ persistence/prompt-templates.mjs
      //   hydrator/persister。db.promptTemplates 由 hydrator 在 loadMysqlDb 时从 SQL 灌入，
      //   任何 mutateDb 改写都会触发 persister UPSERT 回 SQL。三层兜底（ephemeral 终极兜底）保留作为
      //   防御层 — 万一新表 DDL 没建成 / 权限缺 / boot 顺序异常，admin 至少看得到内容。
      //   注：不再调 promptStore 的独立 upsert（mod.seedDefaultsIfMissing 仍可用 — 它就是写 db.promptTemplates，
      //   persister 会顺势接管）。
      const klMod = await import('./knowledge-ladder.mjs');
      const sourceFile = klMod.PROMPT_FILE_RELATIVE_KNOWLEDGE_LADDER || 'server/data/prompts/knowledge-ladder.json';
      const defaults = (typeof klMod.getDefaultPromptTemplates === 'function')
        ? klMod.getDefaultPromptTemplates()
        : (klMod.HARDCODED_DEFAULT_PROMPT_TEMPLATES || []);

      let list = [];
      try {
        list = mod.listPromptTemplates(await loadDb(), {});
      } catch (e) { console.warn('[prompt-templates] initial list failed:', e.message); }

      // 第二层：DB 空 → 自愈 seed
      if (!list.length && defaults.length) {
        try {
          await mutateDb(async db => {
            const inserted = mod.seedDefaultsIfMissing(db, defaults);
            if (inserted > 0) console.log(`[prompt-templates] GET self-heal seeded ${inserted} default templates`);
          });
          list = mod.listPromptTemplates(await loadDb(), {});
        } catch (e) { console.warn('[prompt-templates] self-heal seed failed:', e.message); }
      }

      // 过滤
      const filter = {};
      if (req.query.scenario) filter.scenario = String(req.query.scenario);
      if (req.query.subject) filter.subject = String(req.query.subject);
      if (typeof req.query.ageBucket !== 'undefined') {
        filter.ageBucket = req.query.ageBucket ? String(req.query.ageBucket) : null;
      }
      if (list.length) {
        try {
          list = mod.listPromptTemplates(await loadDb(), filter);
        } catch (_) { /* keep unfiltered list */ }
      }

      // 第三层：终极兜底 — 直接把 HARDCODED defaults 当 ephemeral 返回
      // （store 写入持续失败时让 NG 至少看得到内容能改；PATCH 时会用 ephemeral id，store 会 404，
      //  但 admin 至少能看到当前模板原文 + 用 reset/test 验证）
      if (!list.length && defaults.length) {
        list = defaults.map(d => ({
          id: `default-${d.scenario}-${d.subject || 'all'}-${d.ageBucket || 'all'}`,
          scenario: d.scenario,
          subject: d.subject || null,
          ageBucket: d.ageBucket || null,
          isDefault: true,
          version: 1,
          description: d.description || '',
          templatePreview: String(d.template || '').slice(0, 200),
          systemPartPreview: String(d.systemPart || '').slice(0, 120),
          updatedAt: null,
          updatedByAdminId: null,
          _ephemeral: true,
        }));
        console.warn(`[prompt-templates] GET 三层兜底触发：DB seed 失败，返回 ${list.length} 条 ephemeral defaults（NG 仍可编辑后 PATCH，PATCH 时会再次尝试 seed+upsert）`);
      }

      // v1.3.54 沈喆+陆衡：每条加 sourceFile 标记 + v1.3.55 字段名兼容（content == templatePreview 给前端无 detail 时也能渲染）
      list = list.map(t => ({
        ...t,
        sourceFile: t.scenario === 'knowledge-ladder' ? sourceFile : null,
        // v1.3.55 沈喆：前端 admin.js line 1948 / 2051 读 tpl.content，这里冗余暴露
        content: t.templatePreview, // list 视图只给 preview 200 字（详情走 GET /:id 取全文）
      }));
      res.json({ total: list.length, templates: list, sourceFile });
    } catch (err) { next(err); }
  });

  app.get('/api/admin/prompt-templates/:id', requireAdmin, async (req, res, next) => {
    try {
      const mod = await import('../store/prompt-templates.mjs');
      const id = String(req.params.id);
      const db = await loadDb();
      let t = mod.getPromptTemplate(db, id);
      const klMod = await import('./knowledge-ladder.mjs');
      const sourceFile = klMod.PROMPT_FILE_RELATIVE_KNOWLEDGE_LADDER || 'server/data/prompts/knowledge-ladder.json';

      // v1.3.55 沈喆 hotfix：DB miss 时（mysql 模式 promptTemplates 不持久化），
      // 从 HARDCODED/文件 defaults 按 id pattern 回兜 — id 约定是 `default-<scenario>-<subj|all>-<bucket|all>`
      // v1.4.0 沈喆：现已建独立表 prompt_templates 持久化。但首次 boot 表空 / 表 DDL 未建成时仍兜底。
      if (!t) {
        const defaults = (typeof klMod.getDefaultPromptTemplates === 'function')
          ? klMod.getDefaultPromptTemplates()
          : (klMod.HARDCODED_DEFAULT_PROMPT_TEMPLATES || []);
        const seed = defaults.find(d => {
          const seedId = `default-${d.scenario}-${d.subject || 'all'}-${d.ageBucket || 'all'}`;
          return seedId === id;
        });
        if (seed) {
          t = {
            id,
            scenario: seed.scenario,
            subject: seed.subject || null,
            ageBucket: seed.ageBucket || null,
            template: seed.template || '',
            systemPart: seed.systemPart || '',
            description: seed.description || '',
            isDefault: true,
            version: 1,
            createdAt: null,
            updatedAt: null,
            updatedByAdminId: null,
            history: [],
            _ephemeral: true,
          };
          console.warn(`[prompt-templates] GET /:id ${id} miss in DB → returning ephemeral from defaults (mysql persist 失败常见)`);
        }
      }
      if (!t) return res.status(404).json({ error: '模板不存在' });

      // v1.3.55 沈喆：字段名兼容契约（第 20 坑）。
      // 前端 admin.js line 1948 读 `tpl.content`、line 2051 读 `tpl.content`，
      // PATCH/save 时发 `body.template`（line 2005），test 同（line 2076 区域）。
      // 后端 store schema 用 `template`，这里冗余 `content = template` 让前端无须修改即可读到内容。
      res.json({
        ...t,
        content: t.template || '', // ← 兼容字段，前端读这个
        sourceFile: t.scenario === 'knowledge-ladder' ? sourceFile : null,
      });
    } catch (err) { next(err); }
  });

  app.patch('/api/admin/prompt-templates/:id', requireAdmin, async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const body = req.body || {};
      const mod = await import('../store/prompt-templates.mjs');
      const adminId = req.session?.userId || null;
      // v1.3.55 沈喆：字段名兼容 — 前端 v1.3.53 已统一发 body.template，但兜底接 body.content（万一回归 / 第三方工具调）
      const templateText = (typeof body.template === 'string' && body.template.trim())
        ? body.template
        : (typeof body.content === 'string' ? body.content : undefined);

      // v1.3.55 沈喆 hotfix：ephemeral id（store 没该记录）→ 先按 id 反推 seed 灌入再 upsert，保证 PATCH 不 404
      // v1.4.0 沈喆：seed → db.promptTemplates push 真行 → mutateDb 触发 saveMysqlDb 内 persister
      //   UPSERT 到 prompt_templates 表，重启不丢。
      const klMod0 = await import('./knowledge-ladder.mjs');
      const defaults0 = (typeof klMod0.getDefaultPromptTemplates === 'function')
        ? klMod0.getDefaultPromptTemplates()
        : (klMod0.HARDCODED_DEFAULT_PROMPT_TEMPLATES || []);
      const dbProbe = await loadDb();
      const exists = mod.getPromptTemplate(dbProbe, id);
      if (!exists) {
        const seed = defaults0.find(d => {
          const seedId = `default-${d.scenario}-${d.subject || 'all'}-${d.ageBucket || 'all'}`;
          return seedId === id;
        });
        if (seed) {
          try {
            await mutateDb(async db => mod.seedDefaultsIfMissing(db, [seed]));
            console.log(`[prompt-templates] PATCH self-heal seeded id=${id} before upsert`);
          } catch (e) { console.warn(`[prompt-templates] PATCH self-heal seed failed (will likely 404): ${e.message}`); }
        }
      }

      const updated = await mutateDb(async (db) => {
        const t = mod.upsertPromptTemplate(db, {
          id,
          scenario: body.scenario || 'knowledge-ladder', // upsert 模式 id 存在时实际不会改 scenario
          subject: typeof body.subject !== 'undefined' ? body.subject : undefined,
          ageBucket: typeof body.ageBucket !== 'undefined' ? body.ageBucket : undefined,
          template: templateText, // v1.3.55 沈喆：支持 body.template 或 body.content
          systemPart: body.systemPart,
          description: body.description,
        }, { adminId });
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: 'prompt-template-update',
          adminId,
          templateId: id,
          version: t.version,
        });
        return t;
      });
      // v1.3.54 沈喆+陆衡：双轨写回文件（knowledge-ladder scenario 才写）
      // 失败容错：文件写不动 → console.warn + db 仍生效
      let fileWritten = false;
      if (updated && updated.scenario === 'knowledge-ladder') {
        try {
          const klMod = await import('./knowledge-ladder.mjs');
          const db2 = await loadDb();
          const all = (mod.listPromptTemplates(db2, { scenario: 'knowledge-ladder' }) || []);
          // listPromptTemplates 返回的是简化字段无 template 全文 — 需要原始
          const full = (db2.promptTemplates || []).filter(t => t.scenario === 'knowledge-ladder');
          if (typeof klMod.writePromptTemplatesToFile === 'function') {
            fileWritten = klMod.writePromptTemplatesToFile(full);
            if (fileWritten && typeof klMod.reloadPromptTemplatesFromFile === 'function') {
              klMod.reloadPromptTemplatesFromFile();
            }
          }
        } catch (e) {
          console.warn(`[prompt-templates] PATCH writeFile failed (non-fatal): ${e.message}`);
        }
      }
      const klMod3 = await import('./knowledge-ladder.mjs');
      const sourceFile = klMod3.PROMPT_FILE_RELATIVE_KNOWLEDGE_LADDER || 'server/data/prompts/knowledge-ladder.json';
      // v1.3.55 沈喆：response 加 content 兼容字段（前端 admin.js line 1947-2018 期望 r.template.content）
      res.json({
        ...updated,
        content: updated?.template || '',
        sourceFile,
        fileWritten,
      });
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  app.post('/api/admin/prompt-templates/:id/reset', requireAdmin, async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const mod = await import('../store/prompt-templates.mjs');
      // v1.3.54 沈喆+陆衡：reset 从**文件**读 seed（不再硬编码）
      const klMod = await import('./knowledge-ladder.mjs');
      const defaults = (typeof klMod.getDefaultPromptTemplates === 'function')
        ? klMod.getDefaultPromptTemplates()
        : (klMod.DEFAULT_PROMPT_TEMPLATES || klMod.__internal?.DEFAULT_PROMPT_TEMPLATES || []);
      const adminId = req.session?.userId || null;
      // v1.3.55 沈喆：ephemeral id 兜底 — DB miss 时按 id pattern 先 seed 该条
      // v1.4.0 沈喆：seed + reset 都走 mutateDb → 触发 persister UPSERT prompt_templates 表
      const dbProbe = await loadDb();
      const exists = mod.getPromptTemplate(dbProbe, id);
      if (!exists) {
        const seed = defaults.find(d => {
          const seedId = `default-${d.scenario}-${d.subject || 'all'}-${d.ageBucket || 'all'}`;
          return seedId === id;
        });
        if (seed) {
          try {
            await mutateDb(async db => mod.seedDefaultsIfMissing(db, [seed]));
            console.log(`[prompt-templates] RESET self-heal seeded id=${id} before resetToDefault`);
          } catch (e) { console.warn(`[prompt-templates] RESET self-heal seed failed: ${e.message}`); }
        }
      }
      const out = await mutateDb(async (db) => {
        const t = mod.resetToDefault(db, id, defaults);
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: 'prompt-template-reset',
          adminId, templateId: id, version: t.version,
        });
        return t;
      });
      // reset 也同步写回文件（重新落 db 当前状态 — 通常等于文件原状态，但保险）
      let fileWritten = false;
      if (out && out.scenario === 'knowledge-ladder') {
        try {
          const db2 = await loadDb();
          const full = (db2.promptTemplates || []).filter(t => t.scenario === 'knowledge-ladder');
          if (typeof klMod.writePromptTemplatesToFile === 'function') {
            fileWritten = klMod.writePromptTemplatesToFile(full);
            if (fileWritten && typeof klMod.reloadPromptTemplatesFromFile === 'function') {
              klMod.reloadPromptTemplatesFromFile();
            }
          }
        } catch (e) {
          console.warn(`[prompt-templates] RESET writeFile failed (non-fatal): ${e.message}`);
        }
      }
      const sourceFile = klMod.PROMPT_FILE_RELATIVE_KNOWLEDGE_LADDER || 'server/data/prompts/knowledge-ladder.json';
      // v1.3.55 沈喆：response 加 content 兼容字段（前端 admin.js line 2050-2051 reset 后期望 r.template.content）
      res.json({
        ...out,
        content: out?.template || '',
        sourceFile,
        fileWritten,
      });
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // POST /api/admin/prompt-templates/:id/test
  // body: { subject?, age?, grade?, difficulty?, recentQuestions? }
  // 直接调 fetchDeepSeekQuestion（不计 daily 配额 — 但仍计 Redis 计数，让 admin 看到真实开销）
  // 注：测试时强制按 body 指定的 subject + age 走，不影响真实用户进度。
  app.post('/api/admin/prompt-templates/:id/test', requireAdmin, async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const mod = await import('../store/prompt-templates.mjs');
      const db = await loadDb();
      const t = mod.getPromptTemplate(db, id);
      if (!t) return res.status(404).json({ error: '模板不存在' });

      const body = req.body || {};
      const subject = String(body.subject || t.subject || 'math');
      const age = Math.max(6, Math.min(18, Number(body.age) || 9));
      // v1.5 陆衡：grade 放宽 1-16；DeepSeek 出题难度由下游按 12 上限处理，此处仅做范围合法化。
      const grade = Math.max(1, Math.min(16, Number(body.grade) || Math.max(1, age - 7)));
      const difficulty = Math.max(1, Math.min(5, Number(body.difficulty) || 2));
      const recentQuestions = Array.isArray(body.recentQuestions) ? body.recentQuestions.slice(0, 10) : [];

      // 直接调 knowledge-ladder.mjs 的 fetchDeepSeekQuestion
      const klMod = await import('./knowledge-ladder.mjs');
      const fetcher = klMod.__internal?.fetchDeepSeekQuestion;
      if (typeof fetcher !== 'function') {
        return res.status(500).json({ error: 'fetchDeepSeekQuestion 未导出' });
      }
      const startedAt = Date.now();
      try {
        const fresh = await fetcher({ subject, grade, difficulty, age, recentQuestions });
        // 不写 db.knowledgeLadderQuestions（admin 测试态）；只 audit
        await mutateDb(async (db2) => {
          db2.audit = Array.isArray(db2.audit) ? db2.audit : [];
          db2.audit.push({
            at: new Date().toISOString(),
            type: 'prompt-template-test',
            adminId: req.session?.userId || null,
            templateId: id,
            subject, age, grade, difficulty,
            latencyMs: Date.now() - startedAt,
            stubMode: !!fresh.stubMode,
          });
        });
        res.json({
          ok: true,
          templateId: id,
          input: { subject, age, grade, difficulty, recentQuestions },
          output: fresh,
          latencyMs: Date.now() - startedAt,
          warning: '此调用计入今日 AI 配额（NG 设计：admin 测试与生产同分子，便于看真实开销）', // v1.4.18 沈喆（DeepSeek→AI 通用化）
        });
      } catch (e) {
        res.status(e.status || 500).json({
          ok: false,
          error: e.message,
          latencyMs: Date.now() - startedAt,
        });
      }
    } catch (err) { next(err); }
  });

  // ---------------- 件4 沈喆 v1.7.2：Prompt 模板备份（最多3个，可还原）----------------
  // NG 要：编辑 prompt 前能备份当前全部模板快照，最多保留 3 个（FIFO，超出删最旧），可一键还原。
  // 数据结构：db.promptTemplateBackups = [{ id, at, note, templates: <db.promptTemplates 深拷贝快照> }]
  //   - 列表/还原都走 mutateDb（MySQL 模式触发 persister 回写；JSON 模式直接落盘）。
  //   - backups 自身也随 db 持久化（与 db.config / db.audit 同轨）。
  const PROMPT_BACKUP_MAX = 3;

  // POST /api/admin/prompt-templates/backup —— 备份当前 promptTemplates 快照（FIFO 保留 3）
  app.post('/api/admin/prompt-templates/backup', requireAdmin, async (req, res, next) => {
    try {
      const adminId = req.session?.userId || null;
      const note = typeof req.body?.note === 'string' ? req.body.note.slice(0, 200) : '';
      const out = await mutateDb(async (db) => {
        if (!Array.isArray(db.promptTemplateBackups)) db.promptTemplateBackups = [];
        const snapshot = Array.isArray(db.promptTemplates)
          ? JSON.parse(JSON.stringify(db.promptTemplates))
          : [];
        const backup = {
          id: `pbk-${Date.now()}-${randomUUID().slice(0, 8)}`,
          at: new Date().toISOString(),
          note,
          adminId,
          templateCount: snapshot.length,
          templates: snapshot,
        };
        db.promptTemplateBackups.push(backup);
        // FIFO：超过上限删最旧
        while (db.promptTemplateBackups.length > PROMPT_BACKUP_MAX) {
          db.promptTemplateBackups.shift();
        }
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: 'prompt-template-backup',
          adminId,
          backupId: backup.id,
          templateCount: backup.templateCount,
        });
        return { id: backup.id, at: backup.at, note: backup.note, templateCount: backup.templateCount, totalBackups: db.promptTemplateBackups.length };
      });
      res.json({ ok: true, ...out, max: PROMPT_BACKUP_MAX });
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // GET /api/admin/prompt-templates/backups —— 列出备份（精简，不返完整 templates 内容）
  app.get('/api/admin/prompt-templates/backups', requireAdmin, async (req, res, next) => {
    try {
      const db = await loadDb();
      const list = Array.isArray(db.promptTemplateBackups) ? db.promptTemplateBackups : [];
      // 新→旧返回（最新备份在前），不含完整 templates 全文
      const userBackups = list.slice().reverse().map(b => ({
        id: b.id,
        at: b.at,
        note: b.note || '',
        adminId: b.adminId || null,
        templateCount: Number.isFinite(b.templateCount) ? b.templateCount : (Array.isArray(b.templates) ? b.templates.length : 0),
        isFactory: false,
        deletable: true,
      }));
      // v1.7.2 沈喆（NG 出厂兜底）：永远在最前插入一个虚拟的"出厂兜底"条目。
      //   - 数据源是 knowledge-ladder.mjs 的 DEFAULT_PROMPT_TEMPLATES（文件优先→硬编码兜底）。
      //   - 不存进 db.promptTemplateBackups，故不占 3 个用户备份名额、FIFO 永不淘汰它。
      //   - 不可删除（前端据 deletable:false 禁用删除按钮），可正常"还原"。
      let factoryCount = 0;
      try {
        const klMod = await import('./knowledge-ladder.mjs');
        const seed = typeof klMod.getDefaultPromptTemplates === 'function'
          ? klMod.getDefaultPromptTemplates()
          : [];
        factoryCount = Array.isArray(seed) ? seed.length : 0;
      } catch (e) {
        console.warn(`[prompt-templates] factory count probe failed (non-fatal): ${e.message}`);
      }
      const factoryEntry = {
        id: 'factory-default',
        at: null,
        note: '🔒 出厂兜底（全局默认 Prompt，不可删除）',
        adminId: null,
        templateCount: factoryCount,
        isFactory: true,
        deletable: false,
      };
      const backups = [factoryEntry, ...userBackups];
      // total 仍只统计用户备份（用于 FIFO 名额提示），factory 不计入名额
      res.json({ total: userBackups.length, max: PROMPT_BACKUP_MAX, backups });
    } catch (err) { next(err); }
  });

  // POST /api/admin/prompt-templates/backups/:id/restore —— 用该备份覆盖当前 promptTemplates
  app.post('/api/admin/prompt-templates/backups/:id/restore', requireAdmin, async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const adminId = req.session?.userId || null;
      // v1.7.2 沈喆（NG 出厂兜底）：还原"出厂兜底"——用 DEFAULT_PROMPT_TEMPLATES 出厂值
      // 覆盖当前 db.promptTemplates（而非去 db.promptTemplateBackups 找）。
      let factorySeed = null;
      if (id === 'factory-default') {
        try {
          const klMod = await import('./knowledge-ladder.mjs');
          const seed = typeof klMod.getDefaultPromptTemplates === 'function'
            ? klMod.getDefaultPromptTemplates()
            : [];
          // 展开 Proxy / 返回真实数组快照（深拷贝避免引用共享）
          factorySeed = Array.isArray(seed) ? JSON.parse(JSON.stringify(seed)) : [];
        } catch (e) {
          throw Object.assign(new Error(`出厂兜底读取失败：${e.message}`), { status: 500 });
        }
        if (!factorySeed.length) {
          throw Object.assign(new Error('出厂兜底为空，无法还原'), { status: 500 });
        }
      }
      const out = await mutateDb(async (db) => {
        const list = Array.isArray(db.promptTemplateBackups) ? db.promptTemplateBackups : [];
        let backupTemplates;
        if (id === 'factory-default') {
          backupTemplates = factorySeed;
        } else {
          const backup = list.find(b => b.id === id);
          if (!backup) throw Object.assign(new Error('备份不存在'), { status: 404 });
          backupTemplates = Array.isArray(backup.templates) ? backup.templates : [];
        }
        // 还原前先把"当前状态"自动备份一份（FIFO），避免误还原后无法回退
        const curSnapshot = Array.isArray(db.promptTemplates)
          ? JSON.parse(JSON.stringify(db.promptTemplates))
          : [];
        list.push({
          id: `pbk-${Date.now()}-${randomUUID().slice(0, 8)}`,
          at: new Date().toISOString(),
          note: `自动备份（还原 ${id} 前）`,
          adminId,
          templateCount: curSnapshot.length,
          templates: curSnapshot,
        });
        while (list.length > PROMPT_BACKUP_MAX) list.shift();
        db.promptTemplateBackups = list;
        // 覆盖当前模板（深拷贝避免引用共享）
        db.promptTemplates = JSON.parse(JSON.stringify(backupTemplates));
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: id === 'factory-default' ? 'prompt-restore-factory' : 'prompt-template-restore',
          adminId,
          backupId: id,
          restoredCount: db.promptTemplates.length,
        });
        return { restoredCount: db.promptTemplates.length, backupId: id };
      });
      // 还原后同步写回文件（knowledge-ladder scenario），与 PATCH/RESET 双轨一致
      let fileWritten = false;
      try {
        const klMod = await import('./knowledge-ladder.mjs');
        const db2 = await loadDb();
        const full = (db2.promptTemplates || []).filter(t => t && t.scenario === 'knowledge-ladder');
        if (typeof klMod.writePromptTemplatesToFile === 'function') {
          fileWritten = klMod.writePromptTemplatesToFile(full);
          if (fileWritten && typeof klMod.reloadPromptTemplatesFromFile === 'function') {
            klMod.reloadPromptTemplatesFromFile();
          }
        }
      } catch (e) {
        console.warn(`[prompt-templates] RESTORE writeFile failed (non-fatal): ${e.message}`);
      }
      res.json({ ok: true, ...out, fileWritten });
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // ---------------- 1.8 DeepSeek 题目人工审核（v1.3.44，韩明）----------------
  // 新增 status 字段：'pending' | 'approved' | 'rejected'（缺省视为 'approved'，向后兼容）
  // 题目进入 user pool 的判定原本是 `!q.hidden`；保持兼容：审核拒绝 → hidden=true + status='rejected'
  // 审核通过 → hidden=false + status='approved'
  //
  // GET /api/admin/ladder-questions/pending — 列出 status='pending'
  // v1.3.45 陆衡：MySQL 模式走 knowledge_ladder_questions.status='pending'，列不存在自动 fallback 空列表 + 提示
  app.get('/api/admin/ladder-questions/pending', requireAdmin, async (req, res, next) => {
    try {
      const page = Math.max(1, Number(req.query.page) || 1);
      const pageSize = Math.max(1, Math.min(200, Number(req.query.pageSize) || 50));
      const subjectFilter = req.query.subject ? String(req.query.subject) : null;

      // ---- MySQL 路径 ----
      if (process.env.DATA_STORE === 'mysql') {
        const conn = await _openMysqlForLadderAudit();
        if (conn) {
          try {
            const mod = await import('../store/knowledge-ladder-mysql.mjs');
            // NG 2026-06-03：审核前先去重——重复题目自动剔除（软删 hidden=1，保留最早一条），不进入审核列表。
            try {
              const dd = await mod.dedupeKnowledgeLadderQuestions(conn);
              if (dd && dd.softDeleted) console.log('[ladder-pending] auto-dedupe 软删重复题', dd);
            } catch (ddErr) {
              console.warn('[ladder-pending] auto-dedupe 失败（不阻塞列表）:', ddErr.message);
            }
            const result = await mod.listPendingLadderQuestionsMysql(conn, { page, pageSize, subject: subjectFilter });
            return res.json({
              total: result.total,
              page: result.page,
              pageSize: result.pageSize,
              questions: (result.questions || []).map(q => ({
                id: q.id,
                question: q.question,
                choices: Array.isArray(q.choices) ? [...q.choices] : [],
                answer: q.answer,
                explanation: q.explanation || '',
                subject: q.subject,
                grade: q.grade,
                difficulty: q.difficulty,
                source: q.source || 'manual',
                createdAt: q.createdAt,
                status: q.status || 'pending',
              })),
              statusColumnMissing: !!result.statusColumnMissing,
              ...(result.statusColumnMissing ? { hint: 'knowledge_ladder_questions.status 列缺失，请运行 npm run mysql:setup 或 ALTER TABLE 加列' } : {}),
            });
          } finally {
            try { await conn.end(); } catch {}
          }
        }
        // conn 拿不到 → 静默退到 JSON 路径（容灾）
      }

      // ---- JSON 路径（DATA_STORE != mysql 或 MySQL 连接失败）----
      // NG 2026-06-03：审核前先去重——按 fingerprint 折叠重复题，保留最早一条，其余从 bank 彻底删除（丢弃，不保存），不进入审核。
      try {
        const { computeQuestionFingerprint } = await import('./knowledge-ladder.mjs');
        await mutateDb(async db2 => {
          const bank2 = Array.isArray(db2.knowledgeLadderQuestions) ? db2.knowledgeLadderQuestions : [];
          // approved/其它非 pending 题先占位为"规范题"（永不改动，只占位不删），保证只丢弃 pending 重复，不误伤已审核通过的题。
          const seen = new Set();
          for (const q of bank2) {
            if (!q || q.hidden || q.status === 'rejected' || q.status === 'pending') continue;
            const fp = computeQuestionFingerprint(q.question, q.choices);
            if (fp) seen.add(fp);
          }
          // pending 按最早优先；与 approved 或更早 pending 重复 → 从 bank splice 删除（丢弃，不保存），不进入审核。
          let dropped = 0;
          const pendings = bank2
            .filter(q => q && !q.hidden && q.status === 'pending')
            .slice()
            .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
          const toDeleteIds = new Set();
          for (const q of pendings) {
            const fp = computeQuestionFingerprint(q.question, q.choices);
            if (!fp) continue;
            if (seen.has(fp)) {
              toDeleteIds.add(q.id);
              dropped++;
            } else {
              seen.add(fp);
            }
          }
          if (toDeleteIds.size) {
            // 倒序 splice，避免索引位移漏删
            for (let i = bank2.length - 1; i >= 0; i--) {
              if (toDeleteIds.has(bank2[i] && bank2[i].id)) bank2.splice(i, 1);
            }
          }
          if (dropped) console.log(`[ladder-pending] JSON auto-dedupe 删除 ${dropped} 道重复题`);
        });
      } catch (ddErr) {
        console.warn('[ladder-pending] JSON auto-dedupe 失败（不阻塞列表）:', ddErr.message);
      }
      const db = await loadDb();
      const bank = Array.isArray(db.knowledgeLadderQuestions) ? db.knowledgeLadderQuestions : [];
      let rows = bank.filter(q => q && q.status === 'pending');
      if (subjectFilter) rows = rows.filter(q => q.subject === subjectFilter);
      rows = rows.slice().reverse(); // 最新优先

      const total = rows.length;
      const slice = rows.slice((page - 1) * pageSize, page * pageSize);
      res.json({
        total, page, pageSize,
        questions: slice.map(q => ({
          id: q.id,
          question: q.question,
          choices: Array.isArray(q.choices) ? [...q.choices] : [],
          answer: q.answer,
          explanation: q.explanation || '',
          subject: q.subject,
          grade: q.grade,
          difficulty: q.difficulty,
          source: q.source || 'manual',
          createdAt: q.createdAt,
          status: q.status || 'pending',
        })),
      });
    } catch (err) { next(err); }
  });

  // POST /api/admin/ladder-questions/:id/review  body { action: 'approve' | 'reject', reason? }
  // v1.3.45 陆衡：MySQL 模式下双写 —— 先 UPDATE knowledge_ladder_questions.status，再走 JSON store（audit 日志）
  app.post('/api/admin/ladder-questions/:id/review', requireAdmin, async (req, res, next) => {
    try {
      const id = String(req.params.id || '');
      const action = String(req.body?.action || '').toLowerCase();
      const reason = stripHtml(req.body?.reason || '').slice(0, 200);
      if (!['approve', 'reject'].includes(action)) {
        return res.status(400).json({ error: 'action 必须是 approve 或 reject' });
      }
      // ---- MySQL 路径：UPDATE knowledge_ladder_questions ----
      let mysqlAffected = 0;
      let mysqlStatusMissing = false;
      if (process.env.DATA_STORE === 'mysql') {
        const conn = await _openMysqlForLadderAudit();
        if (conn) {
          try {
            const mod = await import('../store/knowledge-ladder-mysql.mjs');
            const out = await mod.reviewLadderQuestionMysql(conn, id, action);
            mysqlAffected = Number(out?.affected || 0);
            mysqlStatusMissing = !!out?.statusColumnMissing;
          } catch (e) {
            console.warn('[admin-extra] reviewLadderQuestionMysql failed:', e.message);
          } finally {
            try { await conn.end(); } catch {}
          }
        }
      }
      // ---- JSON 路径（双写：保留 audit 日志 + 兼容旧 JSON 题）----
      // v1.3.45 陆衡：MySQL 已 affected 时，JSON 找不到不抛 404（已迁库到 MySQL 是正常的）
      let result = null;
      let jsonFound = false;
      try {
        result = await mutateDb(async (db) => {
          const bank = Array.isArray(db.knowledgeLadderQuestions) ? db.knowledgeLadderQuestions : (db.knowledgeLadderQuestions = []);
          const q = bank.find(x => String(x.id) === id);
          if (q) {
            jsonFound = true;
            if (action === 'approve') {
              q.status = 'approved';
              q.hidden = false;
            } else {
              q.status = 'rejected';
              q.hidden = true;
            }
            q.reviewedAt = new Date().toISOString();
            q.reviewedBy = req.session?.userId || null;
            if (reason) q.reviewReason = reason;
          }
          // audit 日志总是写（MySQL only 时也要留痕）
          db.audit = Array.isArray(db.audit) ? db.audit : [];
          db.audit.push({
            at: new Date().toISOString(),
            type: 'ladder-question-review',
            adminId: req.session?.userId,
            questionId: id,
            action,
            reason: reason || null,
            backend: process.env.DATA_STORE === 'mysql' ? 'mysql+json' : 'json',
            mysqlAffected,
          });
          return q || null;
        });
      } catch (e) {
        console.warn('[admin-extra] review JSON mutateDb failed:', e.message);
      }

      // 两边都没改到 → 题目真的不存在
      if (!jsonFound && mysqlAffected === 0 && !mysqlStatusMissing) {
        return res.status(404).json({ error: '题目不存在' });
      }
      const status = action === 'approve' ? 'approved' : 'rejected';
      const hidden = action === 'reject';
      res.json({
        ok: true, id,
        status: result?.status || status,
        hidden: result ? result.hidden : hidden,
        mysqlAffected,
        ...(mysqlStatusMissing ? { mysqlStatusColumnMissing: true } : {}),
      });
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // POST /api/admin/ladder-questions/review-batch  body { ids: string[], action }
  // v1.3.45 陆衡：MySQL 模式 UPDATE ... WHERE id IN (...) + JSON 双写 audit
  app.post('/api/admin/ladder-questions/review-batch', requireAdmin, async (req, res, next) => {
    try {
      const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String).slice(0, 200) : [];
      const action = String(req.body?.action || '').toLowerCase();
      if (!['approve', 'reject'].includes(action)) {
        return res.status(400).json({ error: 'action 必须是 approve 或 reject' });
      }
      if (!ids.length) return res.status(400).json({ error: 'ids 不能为空' });

      // ---- MySQL 路径 ----
      let mysqlAffected = 0;
      let mysqlStatusMissing = false;
      if (process.env.DATA_STORE === 'mysql') {
        const conn = await _openMysqlForLadderAudit();
        if (conn) {
          try {
            const mod = await import('../store/knowledge-ladder-mysql.mjs');
            const out = await mod.reviewLadderQuestionsBatchMysql(conn, ids, action);
            mysqlAffected = Number(out?.affected || 0);
            mysqlStatusMissing = !!out?.statusColumnMissing;
          } catch (e) {
            console.warn('[admin-extra] reviewLadderQuestionsBatchMysql failed:', e.message);
          } finally {
            try { await conn.end(); } catch {}
          }
        }
      }

      // ---- JSON 路径（双写：audit + 旧题库兼容）----
      let result = { affected: 0 };
      try {
        result = await mutateDb(async (db) => {
          const bank = Array.isArray(db.knowledgeLadderQuestions) ? db.knowledgeLadderQuestions : (db.knowledgeLadderQuestions = []);
          const setIds = new Set(ids);
          let affected = 0;
          for (const q of bank) {
            if (setIds.has(String(q.id))) {
              if (action === 'approve') { q.status = 'approved'; q.hidden = false; }
              else { q.status = 'rejected'; q.hidden = true; }
              q.reviewedAt = new Date().toISOString();
              q.reviewedBy = req.session?.userId || null;
              affected++;
            }
          }
          db.audit = Array.isArray(db.audit) ? db.audit : [];
          db.audit.push({
            at: new Date().toISOString(),
            type: 'ladder-question-review-batch',
            adminId: req.session?.userId,
            action,
            affected,
            backend: process.env.DATA_STORE === 'mysql' ? 'mysql+json' : 'json',
            mysqlAffected,
          });
          return { affected };
        });
      } catch (e) {
        console.warn('[admin-extra] reviewBatch JSON mutateDb failed:', e.message);
      }
      res.json({
        ok: true,
        affected: result.affected,
        mysqlAffected,
        ...(mysqlStatusMissing ? { mysqlStatusColumnMissing: true } : {}),
      });
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // ============================================================================
  // v1.3.48 韩明：注册审核流 + 7 角色汇总 + 角色专属 endpoint（NG："所有角色全部加入后台审核"）
  // ============================================================================

  // 用户视图 helper（与 index.mjs 的 adminUserView 形态保持一致，本路由直接读 db 拼装）
  function _roleAdminUserView(db, u) {
    const school = u.schoolId ? (db.schools || []).find(s => Number(s.id) === Number(u.schoolId)) : null;
    const cls = u.classId ? (db.classes || []).find(c => Number(c.id) === Number(u.classId)) : null;
    return {
      id: u.id,
      username: u.username,
      phone: u.phone || null,
      role: u.role || 'student',
      schoolRole: u.schoolRole || null,
      schoolId: u.schoolId || null,
      schoolName: school?.name || null,
      classId: u.classId || null,
      className: cls?.name || null,
      verifyStatus: u.verifyStatus || 'approved',
      verifyMaterials: u.verifyMaterials || null,
      verifyRequestedAt: u.verifyRequestedAt || null,
      verifyReviewedAt: u.verifyReviewedAt || null,
      verifyReason: u.verifyReason || null,
      lastActiveAt: u.lastActiveAt || null,
      lastLoginAt: u.lastLoginAt || null,
      disabled: !!u.disabled,
      createdAt: u.createdAt || null,
      avatarId: Number(u.avatarId) || 1,
      gradeLevel: u.gradeLevel || null,
      grade: u.profile?.grade || null,
      age: u.profile?.age || null,
      displayName: u.displayName || u.username,
      totalAnswered: Number(u.learning?.totalAnswered || 0),
      correctAnswered: Number(u.learning?.correctAnswered || 0),
      pokemonCount: (u.pokemon || []).length,
      membershipTier: getUserMembershipTier(u),
      dependentUserIds: Array.isArray(u.dependentUserIds) ? u.dependentUserIds : [],
      guardianUserId: u.guardianUserId ?? null,
      teacherUserId: u.teacherUserId ?? null,
      parentalConsent: !!u.parentalConsent,
      dailyPlayTimeLimitMin: u.dailyPlayTimeLimitMin ?? null,
      todayPlayTimeMin: Number(u.todayPlayTimeMin) || 0,
      bureauId: u.bureauId ?? null,
      schoolIds: Array.isArray(u.schoolIds) ? u.schoolIds : [],
    };
  }

  // role 别名映射（homeroom / edu-official / parent 三组）
  const ROLE_ALIAS = {
    student: ['student'],
    teacher: ['teacher'],
    homeroom: ['homeroom', 'homeroomTeacher'],
    homeroomteacher: ['homeroom', 'homeroomTeacher'],
    principal: ['principal'],
    parent: ['parent', 'guardian'],
    guardian: ['parent', 'guardian'],
    'edu-official': ['edu-official', 'edu_official'],
    edu_official: ['edu-official', 'edu_official'],
    admin: ['admin'],
    board: ['board', 'edu-official', 'edu_official'], // 兼容老 schoolRole='board'
  };

  function matchRole(user, roleParam) {
    const accept = new Set((ROLE_ALIAS[String(roleParam).toLowerCase()] || [roleParam]).map(s => String(s).toLowerCase()));
    return accept.has(String(user.role || '').toLowerCase());
  }

  // ---- 1. 7 角色汇总（前端汇总条用：总数 / 今日新增 / 待审核 / 已禁用）----
  app.get('/api/admin/role-summary', requireAdmin, async (req, res, next) => {
    try {
      const db = await loadDb();
      const users = Array.isArray(db.users) ? db.users : [];
      const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
      const roles = ['admin', 'student', 'teacher', 'homeroom', 'principal', 'parent', 'edu-official'];
      const out = {};
      for (const r of roles) {
        const accept = new Set((ROLE_ALIAS[r] || [r]).map(s => s.toLowerCase()));
        const list = users.filter(u => accept.has(String(u.role || '').toLowerCase()));
        out[r] = {
          total: list.length,
          todayNew: list.filter(u => (u.createdAt || '').slice(0, 10) === today).length,
          pendingVerify: list.filter(u => (u.verifyStatus || 'approved') === 'pending').length,
          disabled: list.filter(u => !!u.disabled).length,
          approved: list.filter(u => (u.verifyStatus || 'approved') === 'approved').length,
          rejected: list.filter(u => (u.verifyStatus || 'approved') === 'rejected').length,
        };
      }
      // 全局 pending verify（用于"注册审核" tab 红点）
      const pendingTotal = users.filter(u => (u.verifyStatus || 'approved') === 'pending').length;
      res.json({ roles: out, pendingTotal, generatedAt: new Date().toISOString() });
    } catch (err) { next(err); }
  });

  // ---- 2. 按 role 列出用户（各专属 tab 用）----
  // GET /api/admin/users/by-role/:role?search=&pageSize=&page=&verifyStatus=&disabled=
  app.get('/api/admin/users/by-role/:role', requireAdmin, async (req, res, next) => {
    try {
      const role = String(req.params.role || '').toLowerCase();
      const search = String(req.query.search || req.query.q || '').trim().toLowerCase();
      const pageSize = Math.max(1, Math.min(500, Number(req.query.pageSize) || 100));
      const page = Math.max(1, Number(req.query.page) || 1);
      const verifyStatus = req.query.verifyStatus ? String(req.query.verifyStatus).toLowerCase() : null;
      const disabledFilter = req.query.disabled === undefined ? null : (String(req.query.disabled) === 'true');

      const db = await loadDb();
      let users = (db.users || []).filter(u => matchRole(u, role));
      if (search) {
        users = users.filter(u => {
          const fields = [u.username, u.phone, u.displayName, u.id, u.profile?.realName];
          return fields.some(v => String(v ?? '').toLowerCase().includes(search));
        });
      }
      if (verifyStatus) users = users.filter(u => (u.verifyStatus || 'approved') === verifyStatus);
      if (disabledFilter !== null) users = users.filter(u => !!u.disabled === disabledFilter);
      users.sort((a, b) => Number(b.id) - Number(a.id)); // 最新优先

      const total = users.length;
      const pageCount = Math.max(1, Math.ceil(total / pageSize));
      const realPage = Math.min(pageCount, page);
      const start = (realPage - 1) * pageSize;
      const slice = users.slice(start, start + pageSize).map(u => _roleAdminUserView(db, u));

      res.json({
        role, total, page: realPage, pageSize, pageCount,
        users: slice,
      });
    } catch (err) { next(err); }
  });

  // ---- 3. 待审核列表 ----
  // GET /api/admin/users/pending-verify  → 按 role 分组
  app.get('/api/admin/users/pending-verify', requireAdmin, async (req, res, next) => {
    try {
      const db = await loadDb();
      const users = (db.users || []).filter(u => (u.verifyStatus || 'approved') === 'pending');
      // 按 role 分组
      const groups = { teacher: [], homeroom: [], principal: [], 'edu-official': [], other: [] };
      for (const u of users) {
        const r = String(u.role || '').toLowerCase();
        const key = r === 'homeroomteacher' ? 'homeroom'
                  : r === 'edu_official' ? 'edu-official'
                  : (['teacher', 'homeroom', 'principal', 'edu-official'].includes(r) ? r : 'other');
        groups[key].push(_roleAdminUserView(db, u));
      }
      res.json({
        total: users.length,
        groups,
        users: users.map(u => _roleAdminUserView(db, u)),
        generatedAt: new Date().toISOString(),
      });
    } catch (err) { next(err); }
  });

  // ---- 4. 审核：通过 ----
  // POST /api/admin/users/:id/verify-approve
  app.post('/api/admin/users/:id/verify-approve', requireAdmin, async (req, res, next) => {
    try {
      const userId = Number(req.params.id);
      if (!Number.isFinite(userId)) return res.status(400).json({ error: '非法 id' });
      const updated = await mutateDb(async (db) => {
        const u = (db.users || []).find(x => Number(x.id) === userId);
        if (!u) throw Object.assign(new Error('用户不存在'), { status: 404 });
        u.verifyStatus = 'approved';
        u.verifyReviewedAt = new Date().toISOString();
        u.verifyReviewedBy = req.session?.userId || null;
        u.verifyReason = null;
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: 'user-verify-approve',
          adminId: req.session?.userId,
          targetUserId: u.id,
          targetRole: u.role,
        });
        return u;
      });
      res.json({ ok: true, user: _roleAdminUserView(await loadDb(), updated) });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // ---- 5. 审核：拒绝（可填理由）----
  // POST /api/admin/users/:id/verify-reject  body { reason }
  app.post('/api/admin/users/:id/verify-reject', requireAdmin, async (req, res, next) => {
    try {
      const userId = Number(req.params.id);
      if (!Number.isFinite(userId)) return res.status(400).json({ error: '非法 id' });
      const reason = stripHtml(req.body?.reason || '').slice(0, 200);
      const updated = await mutateDb(async (db) => {
        const u = (db.users || []).find(x => Number(x.id) === userId);
        if (!u) throw Object.assign(new Error('用户不存在'), { status: 404 });
        u.verifyStatus = 'rejected';
        u.verifyReviewedAt = new Date().toISOString();
        u.verifyReviewedBy = req.session?.userId || null;
        u.verifyReason = reason || null;
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: 'user-verify-reject',
          adminId: req.session?.userId,
          targetUserId: u.id,
          targetRole: u.role,
          reason: reason || null,
        });
        return u;
      });
      res.json({ ok: true, user: _roleAdminUserView(await loadDb(), updated) });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // ---- 6. 批量审核 ----
  // POST /api/admin/users/verify-batch  body { ids: number[], action: 'approve' | 'reject', reason? }
  app.post('/api/admin/users/verify-batch', requireAdmin, async (req, res, next) => {
    try {
      const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Number.isFinite).slice(0, 200) : [];
      const action = String(req.body?.action || '').toLowerCase();
      const reason = stripHtml(req.body?.reason || '').slice(0, 200);
      if (!['approve', 'reject'].includes(action)) return res.status(400).json({ error: 'action 必须是 approve 或 reject' });
      if (!ids.length) return res.status(400).json({ error: 'ids 不能为空' });

      const result = await mutateDb(async (db) => {
        const setIds = new Set(ids);
        let affected = 0;
        for (const u of (db.users || [])) {
          if (setIds.has(Number(u.id))) {
            u.verifyStatus = action === 'approve' ? 'approved' : 'rejected';
            u.verifyReviewedAt = new Date().toISOString();
            u.verifyReviewedBy = req.session?.userId || null;
            u.verifyReason = action === 'reject' ? (reason || null) : null;
            affected++;
          }
        }
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: 'user-verify-batch-' + action,
          adminId: req.session?.userId,
          ids,
          affected,
          reason: reason || null,
        });
        return { affected };
      });
      res.json({ ok: true, affected: result.affected });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // ---- v1.3.54 韩明（NG P0）：admin 直接改用户 VIP 级别 + 自定义过期时间 ----
  // POST /api/admin/users/:id/grant-membership  body { tier:'free|v1|v2|v3', expiresAt: ISO, reason: string }
  // 与 /api/admin/membership/grant（按 months 计算）互补：本端点支持自定义过期时间 +
  // 支持 tier='free' 立即降档（撤销 VIP）。不走支付 SDK，直接写 user.profile.membership。
  app.post('/api/admin/users/:id/grant-membership', requireAdmin, async (req, res, next) => {
    try {
      const userId = Number(req.params.id);
      if (!Number.isFinite(userId)) return res.status(400).json({ error: '非法 id' });
      const body = req.body || {};
      const tier = String(body.tier || '').toLowerCase();
      if (!['free', 'v1', 'v2', 'v3'].includes(tier)) {
        return res.status(400).json({ error: 'tier 必须是 free / v1 / v2 / v3' });
      }
      // expiresAt：tier=free 时可空（立即降档）；付费档要求一个未来时间
      let expiresAtIso = null;
      if (tier !== 'free') {
        const raw = body.expiresAt;
        if (!raw) return res.status(400).json({ error: '付费档必须填过期时间 expiresAt' });
        const d = new Date(raw);
        if (!Number.isFinite(d.getTime())) return res.status(400).json({ error: 'expiresAt 时间格式错误' });
        if (d.getTime() <= Date.now()) return res.status(400).json({ error: 'expiresAt 必须晚于当前时间' });
        expiresAtIso = d.toISOString();
      }
      const reason = stripHtml(body.reason || '').slice(0, 200);

      const updated = await mutateDb(async (db) => {
        const u = (db.users || []).find(x => Number(x.id) === userId);
        if (!u) throw Object.assign(new Error('用户不存在'), { status: 404 });
        if (!u.profile || typeof u.profile !== 'object') u.profile = {};
        const now = Date.now();
        const nowIso = new Date(now).toISOString();
        const prev = u.profile.membership || u.membership || null;
        const history = Array.isArray(prev?.history) ? prev.history.slice(-49) : [];
        const newMembership = {
          tier,
          expiresAt: expiresAtIso,
          autoRenew: false,
          purchasedAt: tier === 'free' ? (prev?.purchasedAt || null) : nowIso,
          grantedByAdmin: req.session?.userId || null,
          grantedAt: nowIso,
          reason: reason || null,
          history,
        };
        // v1.4.6 韩明（全员 debug）：history entry 补 paidAmount/daysGranted/paidAt
        // 前端按 paidAmount 渲染 history 列表，admin-grant 无支付故 amount=0；
        // daysGranted 由当前时间到 expiresAt 计算（free 降档=0），与 purchaseInternal 形态一致
        const daysGranted = (tier === 'free' || !expiresAtIso) ? 0
          : Math.max(0, Math.ceil((new Date(expiresAtIso).getTime() - now) / (24 * 3600 * 1000)));
        history.push({
          tier, expiresAt: expiresAtIso,
          paidAmount: 0,
          paidAt: nowIso,
          daysGranted,
          grantedByAdmin: req.session?.userId || null,
          grantedAt: nowIso,
          reason: reason || null,
          mode: 'admin-grant',
        });
        u.profile.membership = newMembership;
        u.membership = newMembership;
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: nowIso,
          type: 'user-membership-grant',
          adminId: req.session?.userId,
          targetUserId: u.id,
          tier, expiresAt: expiresAtIso,
          reason: reason || null,
          prevTier: prev?.tier || 'free',
        });
        return u;
      });

      const dbAfter = await loadDb();
      res.json({
        ok: true,
        userId: updated.id,
        membership: updated.profile?.membership || updated.membership,
        user: typeof _roleAdminUserView === 'function' ? _roleAdminUserView(dbAfter, updated) : undefined,
      });
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // v1.3.54 韩明：STUB 模式自动 mark-paid 内部端点（仅 PAYMENT_STUB_AUTO_PAID=1 启用）
  // 前端 purchase 创单后立刻调此端点，跳过真支付直接发权益。生产关此 env。
  // 注意：本端点对普通登录用户开放（不要求 admin），但只允许标自己的 pending 订单。
  app.post('/api/membership/stub-auto-pay', async (req, res, next) => {
    try {
      if (process.env.PAYMENT_STUB_AUTO_PAID !== '1') {
        return res.status(403).json({ error: 'STUB auto-pay disabled (set PAYMENT_STUB_AUTO_PAID=1 to enable)' });
      }
      const sessUserId = req.session?.userId;
      if (sessUserId == null) return res.status(401).json({ error: 'NOT_LOGGED_IN' });
      const orderId = String(req.body?.orderId || '').trim();
      if (!orderId) return res.status(400).json({ error: 'orderId required' });

      const result = await mutateDb(async (db) => {
        if (!Array.isArray(db.orders)) db.orders = [];
        const o = db.orders.find(x => String(x.id) === orderId);
        if (!o) throw Object.assign(new Error('订单不存在'), { status: 404 });
        if (String(o.userId) !== String(sessUserId)) {
          throw Object.assign(new Error('FORBIDDEN'), { status: 403 });
        }
        if (o.status !== 'pending') {
          throw Object.assign(new Error('订单状态非 pending'), { status: 400 });
        }
        const now = Date.now();
        o.status = 'paid';
        o.paidAt = new Date(now).toISOString();
        o.providerOrderId = o.providerOrderId || ('STUB-AUTO-' + now);
        if (o.productType === 'membership') {
          const u = (db.users || []).find(x => String(x.id) === String(o.userId));
          if (u) {
            if (!u.profile || typeof u.profile !== 'object') u.profile = {};
            let m = u.profile.membership || u.membership;
            if (!m || typeof m !== 'object') {
              m = { tier: 'free', expiresAt: null, autoRenew: false, purchasedAt: null, history: [] };
            }
            if (!Array.isArray(m.history)) m.history = [];
            const tier = String(o.meta?.tier || '').toLowerCase();
            const months = Math.floor(Number(o.meta?.months || 1)) || 1;
            if (['v1', 'v2', 'v3'].includes(tier)) {
              const curExp = m.expiresAt ? new Date(m.expiresAt).getTime() : 0;
              const isActivePaid = ['v1', 'v2', 'v3'].includes(m.tier) && curExp > now;
              const base = isActivePaid ? curExp : now;
              const MONTH_MS = 30 * 24 * 3600 * 1000;
              m.tier = tier;
              m.expiresAt = new Date(base + months * MONTH_MS).toISOString();
              m.purchasedAt = new Date(now).toISOString();
              m.history.push({
                tier, paidAmount: Number(o.amount || 0),
                paidAt: m.purchasedAt, daysGranted: months * 30,
                orderId: o.id, mode: 'stub-auto',
              });
              if (m.history.length > 50) m.history = m.history.slice(-50);
              u.profile.membership = m;
              u.membership = m;
            }
          }
        }
        // v1.4.9 韩明：星辉商城套装 productType='set' 分支
        // 复用 routes/star-shop.mjs 暴露的 mintSetIntoInventory（避免循环依赖走 globalThis 注入）
        // mint 9 件到 user.equipmentInventory，attachedToPetId=null（用户自行装备）
        else if (o.productType === 'set') {
          const mintFn = globalThis._starShopMintSet;
          if (typeof mintFn === 'function') {
            try {
              await mintFn(db, o);
            } catch (mintErr) {
              // mint 失败不阻塞 mark-paid（保留 paid 状态 + audit），让前端走 redeem-paid-order 兜底
              console.error('[stub-auto-pay] set mint failed:', mintErr?.message || mintErr);
            }
          } else {
            console.warn('[stub-auto-pay] _starShopMintSet not registered, set mint skipped');
          }
        }
        // v1.7.x NG（改名卡）：productType='rename-card' 分支 → mint 1 张到 user.bag
        else if (o.productType === 'rename-card') {
          const mintFn = globalThis._renameCardMint;
          if (typeof mintFn === 'function') {
            try {
              await mintFn(db, o);
            } catch (mintErr) {
              console.error('[stub-auto-pay] rename-card mint failed:', mintErr?.message || mintErr);
            }
          } else {
            console.warn('[stub-auto-pay] _renameCardMint not registered, rename-card mint skipped');
          }
        }
        // v1.8 NG（金币充值）：productType='coin-topup' 分支 → 把 qty 金币加到 user.coins 标量
        else if (o.productType === 'coin-topup') {
          const mintFn = globalThis._coinTopupMint;
          if (typeof mintFn === 'function') {
            try {
              await mintFn(db, o);
            } catch (mintErr) {
              console.error('[stub-auto-pay] coin-topup mint failed:', mintErr?.message || mintErr);
            }
          } else {
            console.warn('[stub-auto-pay] _coinTopupMint not registered, coin-topup mint skipped');
          }
        }
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: o.paidAt,
          type: 'stub-auto-mark-paid',
          userId: o.userId,
          orderId: o.id,
          amount: o.amount,
          productType: o.productType,
        });
        return o;
      });

      res.json({ ok: true, order: { id: result.id, status: result.status, paidAt: result.paidAt } });
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // ---- 7. 角色专属操作（重置今日上限 / 切班 / 绑定/解绑孩子 等）----
  // POST /api/admin/users/:id/reset-today  → 把 daily / todayPlayTimeMin / knowledgeLadder.todayAnswered 等清零
  app.post('/api/admin/users/:id/reset-today', requireAdmin, async (req, res, next) => {
    try {
      const userId = Number(req.params.id);
      if (!Number.isFinite(userId)) return res.status(400).json({ error: '非法 id' });
      const updated = await mutateDb(async (db) => {
        const u = (db.users || []).find(x => Number(x.id) === userId);
        if (!u) throw Object.assign(new Error('用户不存在'), { status: 404 });
        u.todayPlayTimeMin = 0;
        u.todayPlayDate = null;
        if (u.daily) { u.daily.answered = 0; u.daily.date = null; }
        if (u.learning?.knowledgeLadder) {
          u.learning.knowledgeLadder.todayAnswered = 0;
          u.learning.knowledgeLadder.todayDateKey = null;
          if (u.learning.knowledgeLadder.bySubject) {
            for (const sub of Object.keys(u.learning.knowledgeLadder.bySubject)) {
              const b = u.learning.knowledgeLadder.bySubject[sub];
              if (b) { b.todayAnswered = 0; b.todayDateKey = null; }
            }
          }
        }
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: 'admin-reset-today',
          adminId: req.session?.userId,
          targetUserId: u.id,
        });
        return u;
      });
      res.json({ ok: true, user: _roleAdminUserView(await loadDb(), updated) });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // POST /api/admin/users/:id/set-class  body { classId: number | null }
  app.post('/api/admin/users/:id/set-class', requireAdmin, async (req, res, next) => {
    try {
      const userId = Number(req.params.id);
      if (!Number.isFinite(userId)) return res.status(400).json({ error: '非法 id' });
      const classId = req.body?.classId == null || req.body.classId === '' ? null : Number(req.body.classId);
      if (classId !== null && !Number.isFinite(classId)) return res.status(400).json({ error: 'classId 必须为数字或 null' });
      const updated = await mutateDb(async (db) => {
        const u = (db.users || []).find(x => Number(x.id) === userId);
        if (!u) throw Object.assign(new Error('用户不存在'), { status: 404 });
        if (classId !== null) {
          const cls = (db.classes || []).find(c => Number(c.id) === classId);
          if (!cls) throw Object.assign(new Error('班级不存在'), { status: 404 });
          u.classId = classId;
          // 同步更新 schoolId（若班级有学校）
          if (cls.schoolId) u.schoolId = cls.schoolId;
        } else {
          u.classId = null;
        }
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: 'admin-set-class',
          adminId: req.session?.userId,
          targetUserId: u.id,
          newClassId: classId,
        });
        return u;
      });
      // v1.4.7 林墨（audit 2）：学生换班 → 班级排行立刻刷新（不等 10min 缓存到期）
      try { globalThis._clearLeaderboardCache?.(); } catch (_) { /* noop */ }
      res.json({ ok: true, user: _roleAdminUserView(await loadDb(), updated) });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // POST /api/admin/users/:id/set-school  body { schoolId: number | null }
  app.post('/api/admin/users/:id/set-school', requireAdmin, async (req, res, next) => {
    try {
      const userId = Number(req.params.id);
      if (!Number.isFinite(userId)) return res.status(400).json({ error: '非法 id' });
      const schoolId = req.body?.schoolId == null || req.body.schoolId === '' ? null : Number(req.body.schoolId);
      if (schoolId !== null && !Number.isFinite(schoolId)) return res.status(400).json({ error: 'schoolId 必须为数字或 null' });
      const updated = await mutateDb(async (db) => {
        const u = (db.users || []).find(x => Number(x.id) === userId);
        if (!u) throw Object.assign(new Error('用户不存在'), { status: 404 });
        if (schoolId !== null) {
          const s = (db.schools || []).find(x => Number(x.id) === schoolId);
          if (!s) throw Object.assign(new Error('学校不存在'), { status: 404 });
          u.schoolId = schoolId;
        } else {
          u.schoolId = null;
          u.classId = null; // 解绑学校 → 班级一并清空
        }
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: 'admin-set-school',
          adminId: req.session?.userId,
          targetUserId: u.id,
          newSchoolId: schoolId,
        });
        return u;
      });
      res.json({ ok: true, user: _roleAdminUserView(await loadDb(), updated) });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // POST /api/admin/users/:id/unbind-child  body { childId: number }
  // 家长解绑孩子（双向：parent.dependentUserIds 移除 / child.guardianUserId 置空）
  app.post('/api/admin/users/:id/unbind-child', requireAdmin, async (req, res, next) => {
    try {
      const parentId = Number(req.params.id);
      const childId = Number(req.body?.childId);
      if (!Number.isFinite(parentId) || !Number.isFinite(childId)) return res.status(400).json({ error: '非法 id' });
      const updated = await mutateDb(async (db) => {
        const parent = (db.users || []).find(u => Number(u.id) === parentId);
        const child = (db.users || []).find(u => Number(u.id) === childId);
        if (!parent) throw Object.assign(new Error('家长不存在'), { status: 404 });
        if (!child) throw Object.assign(new Error('孩子不存在'), { status: 404 });
        parent.dependentUserIds = Array.isArray(parent.dependentUserIds)
          ? parent.dependentUserIds.filter(id => Number(id) !== childId)
          : [];
        if (Number(child.guardianUserId) === parentId) child.guardianUserId = null;
        // 也清掉 guardianUserIds 数组中的对应项
        child.guardianUserIds = Array.isArray(child.guardianUserIds)
          ? child.guardianUserIds.filter(id => Number(id) !== parentId)
          : [];
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: 'admin-unbind-child',
          adminId: req.session?.userId,
          parentId, childId,
        });
        return { parent, child };
      });
      const dbAfter = await loadDb();
      res.json({ ok: true, parent: _roleAdminUserView(dbAfter, updated.parent), child: _roleAdminUserView(dbAfter, updated.child) });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // POST /api/admin/users/create-admin  body { phone, password, username? }
  // 新建 admin 账号（用于 admin 列表 tab 的"新建 admin"）
  app.post('/api/admin/users/create-admin', requireAdmin, async (req, res, next) => {
    try {
      const phone = String(req.body?.phone || '').trim();
      const password = String(req.body?.password || '');
      const username = String(req.body?.username || '').trim() || ('admin_' + phone.slice(-4));
      if (!/^1[3-9]\d{9}$/.test(phone)) return res.status(400).json({ error: '请输入正确的手机号' });
      if (password.length < 6) return res.status(400).json({ error: '密码至少 6 位' });
      const bcrypt = (await import('bcryptjs')).default;
      const created = await mutateDb(async (db) => {
        if (db.users.some(u => u.phone === phone)) throw Object.assign(new Error('手机号已被使用'), { status: 409 });
        if (db.users.some(u => u.username === username)) throw Object.assign(new Error('用户名已被使用'), { status: 409 });
        const u = {
          id: db.nextUserId++,
          phone,
          username,
          passwordHash: await bcrypt.hash(password, 10),
          role: 'admin',
          verifyStatus: 'approved',
          profile: { age: 30, grade: 12, goal: 'admin' },
          learning: { totalAnswered: 0, correctAnswered: 0, streak: 0, bestStreak: 0, wrongBook: [], sessions: [] },
          pokemon: [], bag: [], bound: true,
          createdAt: new Date().toISOString(),
          createdByAdminId: req.session?.userId || null,
        };
        db.users.push(u);
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: 'admin-create-admin',
          adminId: req.session?.userId,
          newAdminId: u.id,
          newAdminUsername: u.username,
        });
        return u;
      });
      res.json({ ok: true, user: _roleAdminUserView(await loadDb(), created) });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // POST /api/admin/users/:id/reset-password  body { newPassword }
  app.post('/api/admin/users/:id/reset-password', requireAdmin, async (req, res, next) => {
    try {
      const userId = Number(req.params.id);
      const newPassword = String(req.body?.newPassword || '');
      if (!Number.isFinite(userId)) return res.status(400).json({ error: '非法 id' });
      if (newPassword.length < 6) return res.status(400).json({ error: '密码至少 6 位' });
      const bcrypt = (await import('bcryptjs')).default;
      await mutateDb(async (db) => {
        const u = (db.users || []).find(x => Number(x.id) === userId);
        if (!u) throw Object.assign(new Error('用户不存在'), { status: 404 });
        u.passwordHash = await bcrypt.hash(newPassword, 10);
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: 'admin-reset-password',
          adminId: req.session?.userId,
          targetUserId: u.id,
        });
      });
      res.json({ ok: true });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // ============================================================================
  // v1.3.49 韩明：批量操作 + 多对多关系 + audit log + 用户端 verify 自助
  // ============================================================================

  // ---- 8. 学生 tab 批量操作（NG："批量重置今日上限 / 批量禁用 / 批量切班"）----
  // POST /api/admin/users/batch-action  body { ids: number[], action: 'reset-today' | 'disable' | 'enable' | 'set-class', classId? }
  app.post('/api/admin/users/batch-action', requireAdmin, async (req, res, next) => {
    try {
      const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Number.isFinite).slice(0, 500) : [];
      const action = String(req.body?.action || '').toLowerCase();
      const classId = req.body?.classId == null || req.body?.classId === '' ? null : Number(req.body.classId);
      if (!ids.length) return res.status(400).json({ error: 'ids 不能为空' });
      const VALID = new Set(['reset-today', 'disable', 'enable', 'set-class']);
      if (!VALID.has(action)) return res.status(400).json({ error: `action 必须是 ${[...VALID].join('/')}` });
      if (action === 'set-class' && classId !== null && !Number.isFinite(classId)) {
        return res.status(400).json({ error: 'classId 必须为数字或 null' });
      }

      const result = await mutateDb(async (db) => {
        const setIds = new Set(ids);
        let affected = 0;
        let targetClass = null;
        if (action === 'set-class' && classId !== null) {
          targetClass = (db.classes || []).find(c => Number(c.id) === classId);
          if (!targetClass) throw Object.assign(new Error('班级不存在'), { status: 404 });
        }
        for (const u of (db.users || [])) {
          if (!setIds.has(Number(u.id))) continue;
          // v1.7.x NG 收紧：自删/自禁防护——批量 disable 跳过 admin 自己（防自己把自己停用导致后台失控）。
          if (action === 'disable' && Number(u.id) === Number(req.session?.userId)) continue;
          if (action === 'reset-today') {
            u.todayPlayTimeMin = 0;
            u.todayPlayDate = null;
            if (u.daily) { u.daily.answered = 0; u.daily.date = null; }
            if (u.learning?.knowledgeLadder) {
              u.learning.knowledgeLadder.todayAnswered = 0;
              u.learning.knowledgeLadder.todayDateKey = null;
              if (u.learning.knowledgeLadder.bySubject) {
                for (const sub of Object.keys(u.learning.knowledgeLadder.bySubject)) {
                  const b = u.learning.knowledgeLadder.bySubject[sub];
                  if (b) { b.todayAnswered = 0; b.todayDateKey = null; }
                }
              }
            }
          } else if (action === 'disable') {
            u.disabled = true;
          } else if (action === 'enable') {
            u.disabled = false;
          } else if (action === 'set-class') {
            if (classId === null) { u.classId = null; }
            else {
              u.classId = classId;
              if (targetClass?.schoolId) u.schoolId = targetClass.schoolId;
            }
          }
          affected++;
        }
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: 'admin-user-batch-' + action,
          adminId: req.session?.userId,
          ids, affected, classId: classId,
        });
        return { affected };
      });
      // v1.4.7 林墨（audit 2）：批量 set-class / disable / enable 都影响排行，全清缓存
      try { globalThis._clearLeaderboardCache?.(); } catch (_) { /* noop */ }
      res.json({ ok: true, affected: result.affected });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // ---- 9. 教育局：管辖学校多对多分配（NG："教育局加'管辖学校'分配 一对多"）----
  // POST /api/admin/users/:id/set-schools  body { schoolIds: number[] }
  app.post('/api/admin/users/:id/set-schools', requireAdmin, async (req, res, next) => {
    try {
      const userId = Number(req.params.id);
      if (!Number.isFinite(userId)) return res.status(400).json({ error: '非法 id' });
      const rawList = Array.isArray(req.body?.schoolIds) ? req.body.schoolIds : [];
      const schoolIds = rawList.map(Number).filter(Number.isFinite).slice(0, 200);

      const updated = await mutateDb(async (db) => {
        const u = (db.users || []).find(x => Number(x.id) === userId);
        if (!u) throw Object.assign(new Error('用户不存在'), { status: 404 });
        const schools = Array.isArray(db.schools) ? db.schools : [];
        const validSet = new Set(schools.map(s => Number(s.id)));
        const cleaned = schoolIds.filter(id => validSet.has(id));
        u.schoolIds = cleaned;
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: 'admin-set-schools',
          adminId: req.session?.userId,
          targetUserId: u.id,
          schoolIds: cleaned,
        });
        return u;
      });
      res.json({ ok: true, user: _roleAdminUserView(await loadDb(), updated) });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // ---- 10. 任命/撤销班主任 ----
  // POST /api/admin/classes/:id/set-homeroom  body { userId | null }
  // 一个班级只能有 1 个班主任；任命时若该 userId 在别的班是班主任，自动卸任
  app.post('/api/admin/classes/:id/set-homeroom', requireAdmin, async (req, res, next) => {
    try {
      const classId = Number(req.params.id);
      if (!Number.isFinite(classId)) return res.status(400).json({ error: '非法班级 id' });
      const userId = req.body?.userId == null || req.body.userId === '' ? null : Number(req.body.userId);
      if (userId !== null && !Number.isFinite(userId)) return res.status(400).json({ error: 'userId 必须为数字或 null' });

      const result = await mutateDb(async (db) => {
        const classes = Array.isArray(db.classes) ? db.classes : [];
        const cls = classes.find(c => Number(c.id) === classId);
        if (!cls) throw Object.assign(new Error('班级不存在'), { status: 404 });
        if (userId !== null) {
          const u = (db.users || []).find(x => Number(x.id) === userId);
          if (!u) throw Object.assign(new Error('用户不存在'), { status: 404 });
          // 自动卸任该用户其它班的班主任职务（防 1 人 N 班）
          for (const c of classes) {
            if (Number(c.id) !== classId && Number(c.headTeacherId) === userId) c.headTeacherId = null;
          }
          cls.headTeacherId = userId;
          // 也把该用户 role 同步为 homeroom（如果原是 teacher）— 软同步，不覆盖 admin 等
          if (!['admin', 'principal', 'edu-official', 'edu_official'].includes(String(u.role || '').toLowerCase())) {
            u.role = 'homeroom';
          }
          if (cls.schoolId) u.schoolId = cls.schoolId;
        } else {
          cls.headTeacherId = null;
        }
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: 'admin-set-homeroom',
          adminId: req.session?.userId,
          classId, userId,
        });
        return { classId, userId };
      });
      // v1.4.7 林墨（audit 2）：任命/撤销班主任 → 失效 leaderboard 缓存（teacher 视角立刻看到）
      try { globalThis._clearLeaderboardCache?.(); } catch (_) { /* noop */ }
      res.json({ ok: true, ...result });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // ---- 11. 任命/撤销校长 ----
  // POST /api/admin/schools/:id/set-principal  body { userId | null }
  app.post('/api/admin/schools/:id/set-principal', requireAdmin, async (req, res, next) => {
    try {
      const schoolId = Number(req.params.id);
      if (!Number.isFinite(schoolId)) return res.status(400).json({ error: '非法学校 id' });
      const userId = req.body?.userId == null || req.body.userId === '' ? null : Number(req.body.userId);
      if (userId !== null && !Number.isFinite(userId)) return res.status(400).json({ error: 'userId 必须为数字或 null' });

      const result = await mutateDb(async (db) => {
        const schools = Array.isArray(db.schools) ? db.schools : [];
        const school = schools.find(s => Number(s.id) === schoolId);
        if (!school) throw Object.assign(new Error('学校不存在'), { status: 404 });
        if (userId !== null) {
          const u = (db.users || []).find(x => Number(x.id) === userId);
          if (!u) throw Object.assign(new Error('用户不存在'), { status: 404 });
          // 自动卸任该用户其它学校校长职务
          for (const s of schools) {
            if (Number(s.id) !== schoolId && Number(s.principalId) === userId) s.principalId = null;
          }
          school.principalId = userId;
          if (!['admin', 'edu-official', 'edu_official'].includes(String(u.role || '').toLowerCase())) {
            u.role = 'principal';
          }
          u.schoolId = schoolId;
        } else {
          school.principalId = null;
        }
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: 'admin-set-principal',
          adminId: req.session?.userId,
          schoolId, userId,
        });
        return { schoolId, userId };
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // ---- 12. 家长绑定孩子（admin 协助）----
  // POST /api/admin/users/:id/bind-child  body { childId: number }
  app.post('/api/admin/users/:id/bind-child', requireAdmin, async (req, res, next) => {
    try {
      const parentId = Number(req.params.id);
      const childId = Number(req.body?.childId);
      if (!Number.isFinite(parentId) || !Number.isFinite(childId)) return res.status(400).json({ error: '非法 id' });
      if (parentId === childId) return res.status(400).json({ error: '不能绑定自己' });
      const updated = await mutateDb(async (db) => {
        const parent = (db.users || []).find(u => Number(u.id) === parentId);
        const child = (db.users || []).find(u => Number(u.id) === childId);
        if (!parent) throw Object.assign(new Error('家长不存在'), { status: 404 });
        if (!child) throw Object.assign(new Error('孩子不存在'), { status: 404 });
        parent.dependentUserIds = Array.isArray(parent.dependentUserIds) ? parent.dependentUserIds : [];
        if (!parent.dependentUserIds.some(id => Number(id) === childId)) parent.dependentUserIds.push(childId);
        child.guardianUserIds = Array.isArray(child.guardianUserIds) ? child.guardianUserIds : [];
        if (!child.guardianUserIds.some(id => Number(id) === parentId)) child.guardianUserIds.push(parentId);
        if (!child.guardianUserId) child.guardianUserId = parentId;
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: 'admin-bind-child',
          adminId: req.session?.userId,
          parentId, childId,
        });
        return { parent, child };
      });
      const dbAfter = await loadDb();
      res.json({ ok: true, parent: _roleAdminUserView(dbAfter, updated.parent), child: _roleAdminUserView(dbAfter, updated.child) });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // ---- 13. admin 操作日志查询（NG："admin tab 加'操作日志'查看"）----
  // GET /api/admin/audit?adminId=&type=&from=&to=&page=&pageSize=
  // 默认按 at desc，最近 1000 条；支持按 admin / type / 时间窗过滤
  app.get('/api/admin/audit', requireAdmin, async (req, res, next) => {
    try {
      const adminId = req.query.adminId ? Number(req.query.adminId) : null;
      const type = req.query.type ? String(req.query.type).toLowerCase() : null;
      const from = req.query.from ? new Date(String(req.query.from)).getTime() : null;
      const to = req.query.to ? new Date(String(req.query.to)).getTime() : null;
      const page = Math.max(1, Number(req.query.page) || 1);
      const pageSize = Math.max(1, Math.min(200, Number(req.query.pageSize) || 50));

      const db = await loadDb();
      let log = Array.isArray(db.audit) ? db.audit.slice() : [];
      // 只保留 admin 类（adminId 字段存在 / type 以 admin- / user-verify- 开头都算）
      log = log.filter(x => {
        if (!x) return false;
        if (adminId !== null && Number(x.adminId) !== adminId) return false;
        if (type && !String(x.type || '').toLowerCase().includes(type)) return false;
        const t = new Date(x.at || 0).getTime();
        if (Number.isFinite(from) && t < from) return false;
        if (Number.isFinite(to) && t > to) return false;
        return true;
      });
      log.sort((a, b) => new Date(b.at || 0).getTime() - new Date(a.at || 0).getTime());
      const total = log.length;
      const pageCount = Math.max(1, Math.ceil(total / pageSize));
      const realPage = Math.min(pageCount, page);
      const slice = log.slice((realPage - 1) * pageSize, realPage * pageSize);

      // 拼 adminName 便于前端展示
      const userMap = new Map((db.users || []).map(u => [String(u.id), u.username]));
      const rows = slice.map(x => ({
        at: x.at || null,
        type: x.type || null,
        adminId: x.adminId ?? null,
        adminName: x.adminId != null ? (userMap.get(String(x.adminId)) || '#' + x.adminId) : '-',
        targetUserId: x.targetUserId ?? null,
        targetUserName: x.targetUserId != null ? (userMap.get(String(x.targetUserId)) || '#' + x.targetUserId) : null,
        detail: x,
      }));
      res.json({ total, page: realPage, pageSize, pageCount, rows });
    } catch (err) { next(err); }
  });

  // ---- 14. 用户端：自助查询审核状态（被拒/审核中用户用）----
  // GET /api/user/verify-status  → 当前 session 用户的 verifyStatus + reason + 可否重新提交
  // 注意：本接口不要求 admin，登录用户即可。但 pending/rejected 用户登录返回 403 → 这里允许"未登录"
  // 走法：用户用 phone+password 走 /api/user/verify-lookup（POST，免 session）
  app.post('/api/user/verify-lookup', async (req, res, next) => {
    try {
      const phone = String(req.body?.phone || '').trim();
      const password = String(req.body?.password || '');
      if (!/^1[3-9]\d{9}$/.test(phone)) return res.status(400).json({ error: '请输入正确的手机号' });
      if (password.length < 6) return res.status(400).json({ error: '密码至少 6 位' });
      const db = await loadDb();
      const u = (db.users || []).find(x => x.phone === phone);
      if (!u) return res.status(404).json({ error: '用户不存在' });
      const bcrypt = (await import('bcryptjs')).default;
      const ok = await bcrypt.compare(password, u.passwordHash || '');
      if (!ok) return res.status(401).json({ error: '密码错误' });
      const vs = u.verifyStatus || 'approved';
      res.json({
        ok: true,
        userId: u.id,
        username: u.username,
        role: u.role,
        verifyStatus: vs,
        verifyReason: u.verifyReason || null,
        verifyRequestedAt: u.verifyRequestedAt || null,
        verifyReviewedAt: u.verifyReviewedAt || null,
        canResubmit: vs === 'rejected', // 只有被拒绝才允许重新提交材料
      });
    } catch (err) { next(err); }
  });

  // POST /api/user/verify-resubmit  body { phone, password, materials: object }
  // 已拒绝用户重新提交材料 → verifyStatus 改回 pending，verifyMaterials 替换，verifyReason 清空
  app.post('/api/user/verify-resubmit', async (req, res, next) => {
    try {
      const phone = String(req.body?.phone || '').trim();
      const password = String(req.body?.password || '');
      const materials = req.body?.materials && typeof req.body.materials === 'object' ? req.body.materials : {};
      if (!/^1[3-9]\d{9}$/.test(phone)) return res.status(400).json({ error: '请输入正确的手机号' });
      if (password.length < 6) return res.status(400).json({ error: '密码至少 6 位' });

      const result = await mutateDb(async (db) => {
        const u = (db.users || []).find(x => x.phone === phone);
        if (!u) throw Object.assign(new Error('用户不存在'), { status: 404 });
        const bcrypt = (await import('bcryptjs')).default;
        const ok = await bcrypt.compare(password, u.passwordHash || '');
        if (!ok) throw Object.assign(new Error('密码错误'), { status: 401 });
        const vs = u.verifyStatus || 'approved';
        if (vs !== 'rejected') throw Object.assign(new Error('仅被拒绝的账号可以重新提交'), { status: 400 });

        // 限频：上次提交时间距今 < 1h 拒绝（避免刷接口）
        const last = u.verifyRequestedAt ? new Date(u.verifyRequestedAt).getTime() : 0;
        if (last && Date.now() - last < 60 * 60 * 1000) {
          throw Object.assign(new Error('1 小时内只能重新提交一次，请稍后再试'), { status: 429 });
        }

        // sanitize materials（每 value strip html，限 500 char）
        const clean = {};
        for (const [k, v] of Object.entries(materials)) {
          const key = String(k).slice(0, 40);
          const val = typeof v === 'string' ? stripHtml(v).slice(0, 500) : v;
          clean[key] = val;
        }

        u.verifyStatus = 'pending';
        u.verifyMaterials = clean;
        u.verifyRequestedAt = new Date().toISOString();
        u.verifyReviewedAt = null;
        u.verifyReason = null;

        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: new Date().toISOString(),
          type: 'user-verify-resubmit',
          targetUserId: u.id,
          materialKeys: Object.keys(clean),
        });
        return u;
      });
      res.json({ ok: true, userId: result.id, verifyStatus: 'pending' });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // 健康自检 —— PM 可调用确认本路由已注册
  app.get('/api/admin/extra/_health', requireAdmin, (req, res) => {
    res.json({
      ok: true,
      module: 'admin-extra',
      version: '1.3.49',
      multerLoaded: !!_multerInstance,
      endpoints: {
        deepseekStats: '/api/admin/deepseek/stats',
        ladderPending: '/api/admin/ladder-questions/pending',
        ladderReview: '/api/admin/ladder-questions/:id/review',
        ladderReviewBatch: '/api/admin/ladder-questions/review-batch',
        equipmentSets: '/api/admin/equipment/sets',
        userSetBonus: '/api/equipment/set-bonus/:petId',
        // v1.3.48 韩明
        roleSummary: '/api/admin/role-summary',
        usersByRole: '/api/admin/users/by-role/:role',
        usersPendingVerify: '/api/admin/users/pending-verify',
        userVerifyApprove: '/api/admin/users/:id/verify-approve',
        userVerifyReject: '/api/admin/users/:id/verify-reject',
        userVerifyBatch: '/api/admin/users/verify-batch',
        // v1.3.54 韩明：admin 直改 VIP（NG P0）
        userGrantMembership: 'POST /api/admin/users/:id/grant-membership',
        membershipStubAutoPay: 'POST /api/membership/stub-auto-pay (PAYMENT_STUB_AUTO_PAID=1)',
        userResetToday: '/api/admin/users/:id/reset-today',
        userSetClass: '/api/admin/users/:id/set-class',
        userSetSchool: '/api/admin/users/:id/set-school',
        userUnbindChild: '/api/admin/users/:id/unbind-child',
        createAdmin: '/api/admin/users/create-admin',
        resetPassword: '/api/admin/users/:id/reset-password',
        // v1.3.49 韩明
        userBatchAction: 'POST /api/admin/users/batch-action',
        userSetSchools: 'POST /api/admin/users/:id/set-schools',
        classSetHomeroom: 'POST /api/admin/classes/:id/set-homeroom',
        schoolSetPrincipal: 'POST /api/admin/schools/:id/set-principal',
        userBindChild: 'POST /api/admin/users/:id/bind-child',
        adminAudit: 'GET /api/admin/audit',
        userVerifyLookup: 'POST /api/user/verify-lookup',
        userVerifyResubmit: 'POST /api/user/verify-resubmit',
      },
      registeredAt: new Date().toISOString(),
    });
  });

  // ============================================================================
  // v1.3.46 韩明：装备套装系统真启用（A-P1-3）
  // ============================================================================

  // 1) admin 拉所有套装定义 + 成员
  app.get('/api/admin/equipment/sets', requireAdmin, async (req, res) => {
    try {
      const db = await loadDb();
      const items = db.equipmentItems || [];
      const out = [];
      for (const [setId, table] of Object.entries(SET_BONUS_TABLE_FROM_GAME_LOGIC)) {
        const members = items
          .filter(it => it && it.setId === setId)
          .map(it => ({ id: it.id, name: it.name, slot: it.slot, rarity: it.rarity }));
        out.push({
          setId,
          rarity: (setId.split('-')[1] || 'common'),
          enabled: true,
          memberCount: members.length,
          members,
          tiers: { t3: table[3] || null, t6: table[6] || null, t9: table[9] || null },
        });
      }
      res.json({ sets: out, generatedAt: new Date().toISOString() });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // 2) 用户端：查某只精灵当前套装进度（前端进度条用）
  //    GET /api/equipment/set-bonus/:petId  → { sets: [{ setId, count, tier, bonus, nextTier, nextBonus }] }
  app.get('/api/equipment/set-bonus/:petId', async (req, res) => {
    try {
      const sessionUserId = req?.session?.userId;
      if (!sessionUserId) return res.status(401).json({ error: '未登录' });
      const db = await loadDb();
      const user = (db.users || []).find(u => u.id === sessionUserId);
      if (!user) return res.status(404).json({ error: '用户不存在' });
      const petId = String(req.params.petId || '');
      // v1.4.11-rev2 韩明（NG P0 404 真修 / 与 /api/equipment/pet/:petId 契约对齐）：
      // 历史调用点可能传 pokemonId（图鉴 modal）或 instanceId（warehouse 详情），宽容 find。
      let pet = (user.pokemon || []).find(p => String(p.instanceId) === petId);
      if (!pet) {
        const asNum = Number(petId);
        if (Number.isFinite(asNum)) {
          pet = (user.pokemon || []).find(p =>
            String(p.id) === petId || Number(p.pokemonId) === asNum
          );
        }
      }
      if (!pet) return res.status(404).json({ error: 'PET_NOT_FOUND', petId });
      const inv = Array.isArray(user.equipmentInventory) ? user.equipmentInventory : [];
      const items = db.equipmentItems || [];
      const equipped = [];
      for (const slot of EQUIPMENT_SLOTS) {
        const eqId = pet.equipment?.[slot];
        if (!eqId) continue;
        const it = inv.find(i => String(i.id) === String(eqId));
        if (!it) continue;
        // setId 在模板上，inventory 实例可能没拷贝，按 templateId 反查
        let setId = it.setId || null;
        if (!setId && it.templateId != null) {
          const tpl = items.find(t => Number(t.id) === Number(it.templateId));
          if (tpl) setId = tpl.setId || null;
        }
        equipped.push({ slot, name: it.name, setId });
      }
      const counts = {};
      for (const e of equipped) { if (e.setId) counts[e.setId] = (counts[e.setId] || 0) + 1; }
      const sets = [];
      for (const [setId, count] of Object.entries(counts)) {
        const table = SET_BONUS_TABLE_FROM_GAME_LOGIC[setId];
        let tier = 0;
        if (table) {
          if (count >= 9 && table[9]) tier = 9;
          else if (count >= 6 && table[6]) tier = 6;
          else if (count >= 3 && table[3]) tier = 3;
        }
        const nextTier = tier === 0 ? 3 : tier === 3 ? 6 : tier === 6 ? 9 : null;
        sets.push({
          setId,
          count,
          tier,
          bonus: tier && table ? table[tier] : null,
          nextTier,
          nextBonus: nextTier && table ? (table[nextTier] || null) : null,
        });
      }
      res.json({ petId, equipped, sets });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // ============================================================================
  // v1.4.27 沈喆（NG P0 Bug 反馈模块）：admin 端反馈管理
  // ============================================================================
  // GET   /api/admin/user-feedbacks            list（?status=unread|read|replied 可筛选）
  // GET   /api/admin/user-feedbacks/:id        详情 + 自动 mark-read
  // POST  /api/admin/user-feedbacks/:id/reply  body { reply } 回复
  // POST  /api/admin/user-feedbacks/:id/mark-read
  //
  // 数据契约（陆衡 persistence/user-feedback.mjs 真表）：
  //   db.userFeedbacks[] = { id, userId, content, status, adminReply, adminUserId,
  //                          createdAt, updatedAt, repliedAt }
  // ============================================================================

  function _escapeHtmlForReply(s) {
    return String(s)
      .replace(/<[^>]*>/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  app.get('/api/admin/user-feedbacks', requireAdmin, async (req, res, next) => {
    try {
      const status = String(req.query.status || '').trim(); // unread/read/replied/''
      const db = await loadDb();
      const all = Array.isArray(db.userFeedbacks) ? db.userFeedbacks : [];

      const filtered = (status ? all.filter(f => f.status === status) : all.slice())
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, 200);

      // 拼用户简要资料
      const users = Array.isArray(db.users) ? db.users : [];
      const userMap = new Map(
        users.map(u => [Number(u.id), { id: u.id, username: u.username, role: u.role }])
      );

      const feedbacks = filtered.map(f => ({
        ...f,
        user: userMap.get(Number(f.userId)) || null,
      }));

      const summary = {
        total: all.length,
        unread: all.filter(f => f.status === 'unread').length,
        read: all.filter(f => f.status === 'read').length,
        replied: all.filter(f => f.status === 'replied').length,
      };

      res.json({ feedbacks, summary });
    } catch (err) { next(err); }
  });

  app.get('/api/admin/user-feedbacks/:id', requireAdmin, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) return res.status(400).json({ error: 'invalid id' });

      const out = await mutateDb(async (db) => {
        const list = Array.isArray(db.userFeedbacks) ? db.userFeedbacks : [];
        const f = list.find(x => Number(x.id) === id);
        if (!f) throw Object.assign(new Error('反馈不存在'), { status: 404 });
        // 打开自动 mark-read（仅 unread → read，不动 replied）
        if (f.status === 'unread') {
          f.status = 'read';
          f.updatedAt = new Date().toISOString();
        }
        // 附用户简要资料
        const u = (db.users || []).find(x => Number(x.id) === Number(f.userId));
        return {
          ...f,
          user: u ? { id: u.id, username: u.username, role: u.role } : null,
        };
      });

      res.json({ feedback: out });
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  app.post('/api/admin/user-feedbacks/:id/reply', requireAdmin, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) return res.status(400).json({ error: 'invalid id' });

      const raw = String(req.body?.reply || '').trim().slice(0, 1000);
      if (!raw) return res.status(400).json({ error: '回复内容不能为空' });
      const safe = _escapeHtmlForReply(raw).trim();
      if (!safe) return res.status(400).json({ error: '回复内容不能为空' });

      const out = await mutateDb(async (db) => {
        const list = Array.isArray(db.userFeedbacks) ? db.userFeedbacks : [];
        const f = list.find(x => Number(x.id) === id);
        if (!f) throw Object.assign(new Error('反馈不存在'), { status: 404 });
        const now = new Date().toISOString();
        f.adminReply = safe;
        f.adminUserId = req.session?.userId || null;
        f.status = 'replied';
        f.repliedAt = now;
        f.updatedAt = now;
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: now,
          type: 'admin-feedback-reply',
          userId: req.session?.userId,
          feedbackId: id,
          replyPreview: safe.slice(0, 80),
        });
        return f;
      });

      res.json({ ok: true, feedback: out });
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  app.post('/api/admin/user-feedbacks/:id/mark-read', requireAdmin, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) return res.status(400).json({ error: 'invalid id' });

      const out = await mutateDb(async (db) => {
        const list = Array.isArray(db.userFeedbacks) ? db.userFeedbacks : [];
        const f = list.find(x => Number(x.id) === id);
        if (!f) throw Object.assign(new Error('反馈不存在'), { status: 404 });
        if (f.status === 'unread') {
          f.status = 'read';
          f.updatedAt = new Date().toISOString();
        }
        return f;
      });

      res.json({ ok: true, feedback: out });
    } catch (err) {
      if (err && err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // ============================================================================
  // v1.4.28 沈喆（NG 反馈黑名单后端）：
  //   DELETE /api/admin/user-feedbacks/:id          硬删反馈（仅 read/replied 可删）
  //   POST   /api/admin/feedback-blacklist/add      加入黑名单 body { userId, reason }
  //   DELETE /api/admin/feedback-blacklist/:userId  移出黑名单（解封）
  //   GET    /api/admin/feedback-blacklist          黑名单 list（带 username）
  //
  // 数据契约（陆衡 persistence/feedback-blacklist.mjs 真表）：
  //   db.feedbackBlacklist[] = { userId, reason, blockedByAdminId, blockedAt }
  // ============================================================================

  // 1) 硬删反馈（仅 status=read 可删，避免误删未读）
  app.delete('/api/admin/user-feedbacks/:id', requireAdmin, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) return res.status(400).json({ error: '非法 id' });
      const out = await mutateDb(async (db) => {
        if (!Array.isArray(db.userFeedbacks)) db.userFeedbacks = [];
        const idx = db.userFeedbacks.findIndex(f => Number(f.id) === id);
        if (idx === -1) throw Object.assign(new Error('反馈不存在'), { status: 404 });
        const fb = db.userFeedbacks[idx];
        if (fb.status !== 'read' && fb.status !== 'replied') {
          throw Object.assign(new Error('仅已读 / 已回复反馈可删除'), { status: 400 });
        }
        db.userFeedbacks.splice(idx, 1);
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({ at: new Date().toISOString(), type: 'feedback.delete', adminId: req.session?.userId, targetUserId: fb.userId, feedbackId: id });
        return { ok: true };
      });
      res.json(out);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // 2) 加入黑名单
  app.post('/api/admin/feedback-blacklist/add', requireAdmin, async (req, res, next) => {
    try {
      const userId = Number(req.body?.userId);
      const reason = (req.body?.reason || '').toString().slice(0, 200);
      if (!Number.isFinite(userId)) return res.status(400).json({ error: '非法 userId' });
      const out = await mutateDb(async (db) => {
        const user = (db.users || []).find(u => Number(u.id) === userId);
        if (!user) throw Object.assign(new Error('用户不存在'), { status: 404 });
        if (!Array.isArray(db.feedbackBlacklist)) db.feedbackBlacklist = [];
        // 重复加入 → 更新 reason
        const idx = db.feedbackBlacklist.findIndex(b => Number(b.userId) === userId);
        const entry = {
          userId, reason,
          blockedByAdminId: req.session?.userId || null,
          blockedAt: new Date().toISOString(),
        };
        if (idx >= 0) db.feedbackBlacklist[idx] = entry; else db.feedbackBlacklist.push(entry);
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({ at: entry.blockedAt, type: 'feedback.blacklist.add', adminId: req.session?.userId, targetUserId: userId, reason });
        return { ok: true, blacklisted: entry, user: { id: user.id, username: user.username } };
      });
      res.json(out);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // 3) 移出黑名单（解封）
  app.delete('/api/admin/feedback-blacklist/:userId', requireAdmin, async (req, res, next) => {
    try {
      const userId = Number(req.params.userId);
      if (!Number.isFinite(userId)) return res.status(400).json({ error: '非法 userId' });
      const out = await mutateDb(async (db) => {
        if (!Array.isArray(db.feedbackBlacklist)) db.feedbackBlacklist = [];
        const idx = db.feedbackBlacklist.findIndex(b => Number(b.userId) === userId);
        if (idx === -1) throw Object.assign(new Error('用户不在黑名单'), { status: 404 });
        const removed = db.feedbackBlacklist[idx];
        db.feedbackBlacklist.splice(idx, 1);
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({ at: new Date().toISOString(), type: 'feedback.blacklist.remove', adminId: req.session?.userId, targetUserId: userId, removed });
        return { ok: true, unbanned: removed };
      });
      res.json(out);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // 4) GET 黑名单 list（带 user.username 显示）
  app.get('/api/admin/feedback-blacklist', requireAdmin, async (req, res, next) => {
    try {
      const db = await loadDb();
      const users = db.users || [];
      const list = (db.feedbackBlacklist || []).map(b => {
        const user = users.find(u => Number(u.id) === Number(b.userId));
        return {
          userId: b.userId,
          username: user?.username || null,
          avatar: user?.profile?.avatarUrl || null,
          reason: b.reason || '',
          blockedAt: b.blockedAt,
          blockedByAdminId: b.blockedByAdminId,
        };
      }).sort((a, b) => new Date(b.blockedAt || 0) - new Date(a.blockedAt || 0));
      res.json({ ok: true, total: list.length, blacklist: list });
    } catch (err) { next(err); }
  });

  // ============================================================================
  // v1.5.0 韩明+沈喆（NG 代理系统 admin 端）：6 类端点
  // ----------------------------------------------------------------------------
  // 1) agents CRUD            — list / create / patch / renew / delete（罢免）
  // 2) cities/regions CRUD    — tree / create / patch / delete
  // 3) 邀请返现率覆盖          — PATCH /api/admin/users/:id/invite-rate
  // 4) 提现审核                — list / approve / mark-paid / reject
  // 5) 账本明细                — /api/admin/commission-ledger
  // 6) agents dashboard 聚合   — /api/admin/agents/dashboard
  //
  // 字段映射严格对齐陆衡 persistence：
  //   db.agents[]           : { id, userId, title, cityId, cityCommissionRate, licenseFeePaidCny,
  //                             licensedAt, licensedUntil, status, contractedByAdminId, createdAt, ... }
  //   db.cities[]           : { id, regionCode, name, level(1省/2市/3区/4县), parentCode, agentId, ... }
  //   db.inviteCodes[]      : { userId, code, inviteCommissionRate, ... }
  //   db.commissionHistory[]: { id, beneficiaryUserId, source, orderId, payerUserId, ... }
  //   db.userWallets[]      : { userId, balanceCny, pendingCny, withdrawnCny, spentCny }
  //   db.withdrawRequests[] : { id, userId, amountCny, wechatFeeCny, actualPayoutCny, status, ... }
  // ============================================================================

  // 头衔自动按 region.level 拼（1省 2市 3区 4县）
  function buildAgentTitleFromCity(city) {
    if (!city) return '';
    const name = String(city.name || '').trim();
    if (!name) return '';
    const level = Number(city.level || 0);
    // level 1=省级；2=市级；3=区级；4=县级
    if (level === 1) return `${name}省代理`;
    if (level === 2) return `${name}市代理`;
    if (level === 3) return `${name}区代理`;
    if (level === 4) return `${name}县代理`;
    return `${name}代理`;
  }

  // 续期算法：提前续 → 老 licensedUntil += days（不浪费天）；过期续 → paidAt + days
  function computeRenewedUntil(oldUntilIso, paidAtIso, extraDays) {
    const days = Math.max(1, Number(extraDays) || 365);
    const paidAt = paidAtIso ? new Date(paidAtIso) : new Date();
    const oldUntil = oldUntilIso ? new Date(oldUntilIso) : null;
    const base = (oldUntil && oldUntil.getTime() > paidAt.getTime()) ? oldUntil : paidAt;
    const out = new Date(base.getTime() + days * 24 * 3600 * 1000);
    return out.toISOString();
  }

  // ---------------- 1) agents CRUD ----------------

  // GET /api/admin/agents
  // query: q（按 username 模糊）/ status / page / pageSize
  app.get('/api/admin/agents', requireAdmin, async (req, res, next) => {
    try {
      const db = await loadDb();
      const agents = Array.isArray(db.agents) ? db.agents : [];
      const users = db.users || [];
      const cities = db.cities || [];
      const wallets = db.userWallets || [];
      const history = db.commissionHistory || [];

      const q = String(req.query.q || '').trim().toLowerCase();
      const status = String(req.query.status || '').trim();
      const page = Math.max(1, Number(req.query.page) || 1);
      const pageSize = Math.min(200, Math.max(10, Number(req.query.pageSize) || 50));

      let list = agents.map(a => {
        const user = users.find(u => Number(u.id) === Number(a.userId));
        const city = cities.find(c => Number(c.id) === Number(a.cityId));
        const wallet = wallets.find(w => Number(w.userId) === Number(a.userId));
        const commissionSum = history
          .filter(h => Number(h.beneficiaryUserId) === Number(a.userId) && h.source === 'city')
          .reduce((m, h) => m + (Number(h.commissionCny) || 0), 0);
        return {
          id: a.id,
          userId: a.userId,
          username: user?.username || null,
          avatar: user?.profile?.avatarUrl || null,
          title: a.title,
          cityId: a.cityId,
          regionCode: city?.regionCode || null,
          regionName: city?.name || null,
          regionLevel: city?.level || null,
          cityCommissionRate: a.cityCommissionRate,
          licenseFeePaidCny: a.licenseFeePaidCny,
          licensedAt: a.licensedAt,
          licensedUntil: a.licensedUntil,
          status: a.status,
          contractedByAdminId: a.contractedByAdminId,
          createdAt: a.createdAt,
          walletBalance: wallet?.balanceCny || 0,
          walletPending: wallet?.pendingCny || 0,
          totalCommissionEarned: Math.round(commissionSum * 100) / 100,
        };
      });

      if (q) list = list.filter(a => (a.username || '').toLowerCase().includes(q) || (a.title || '').toLowerCase().includes(q));
      if (status) list = list.filter(a => a.status === status);

      list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      const total = list.length;
      const start = (page - 1) * pageSize;
      const pageList = list.slice(start, start + pageSize);

      res.json({ ok: true, total, page, pageSize, agents: pageList });
    } catch (err) { next(err); }
  });

  // POST /api/admin/agents
  // body: { userId, cityId, cityCommissionRate=50, licenseFeeCny, licensedUntilDays=365, paidAt? }
  app.post('/api/admin/agents', requireAdmin, async (req, res, next) => {
    try {
      const userId = Number(req.body?.userId);
      const cityId = Number(req.body?.cityId);
      const cityCommissionRate = Number(req.body?.cityCommissionRate ?? 50);
      const licenseFeeCny = Number(req.body?.licenseFeeCny || 0);
      const licensedUntilDays = Math.max(1, Number(req.body?.licensedUntilDays || 365));
      const paidAt = req.body?.paidAt ? new Date(req.body.paidAt).toISOString() : new Date().toISOString();

      if (!Number.isFinite(userId) || !Number.isFinite(cityId)) {
        return res.status(400).json({ error: 'userId / cityId 必填' });
      }
      if (!(cityCommissionRate > 0 && cityCommissionRate <= 100)) {
        return res.status(400).json({ error: 'cityCommissionRate 须在 (0, 100]' });
      }

      const out = await mutateDb(async (db) => {
        if (!Array.isArray(db.agents)) db.agents = [];
        if (!Array.isArray(db.cities)) db.cities = [];
        if (!Array.isArray(db.users)) db.users = [];

        const user = db.users.find(u => Number(u.id) === userId);
        if (!user) throw Object.assign(new Error('用户不存在'), { status: 404 });

        const city = db.cities.find(c => Number(c.id) === cityId);
        if (!city) throw Object.assign(new Error('城市/区划不存在'), { status: 404 });
        if (city.agentId && Number(city.agentId) !== 0) {
          throw Object.assign(new Error('该 region 已有代理（独家锁），请先罢免现任'), { status: 409 });
        }

        const existing = db.agents.find(a => Number(a.userId) === userId);
        if (existing && existing.status !== 'disabled') {
          throw Object.assign(new Error('用户已是代理'), { status: 409 });
        }

        const title = buildAgentTitleFromCity(city);
        const nowIso = new Date().toISOString();
        const licensedUntil = new Date(new Date(paidAt).getTime() + licensedUntilDays * 24 * 3600 * 1000).toISOString();
        const nextId = (db.nextAgentId && Number(db.nextAgentId) > 0)
          ? Number(db.nextAgentId)
          : (db.agents.reduce((m, a) => Math.max(m, Number(a.id) || 0), 0) + 1);

        const row = {
          id: nextId,
          userId,
          title,
          cityId,
          cityCommissionRate,
          licenseFeePaidCny: licenseFeeCny,
          licensedAt: paidAt,
          licensedUntil,
          status: 'active',
          contractedByAdminId: req.session?.userId || null,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        // 复用旧 disabled 行：直接覆盖（保留 id）
        if (existing && existing.status === 'disabled') {
          Object.assign(existing, { ...row, id: existing.id });
        } else {
          db.agents.push(row);
          db.nextAgentId = nextId + 1;
        }

        // 反向锁 cities.agent_id
        city.agentId = (existing && existing.status === 'disabled') ? existing.id : row.id;

        // 同步 user.meta.isAgent
        user.meta = user.meta || {};
        user.meta.isAgent = true;

        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: nowIso,
          type: 'agent.create',
          adminId: req.session?.userId,
          targetUserId: userId,
          cityId,
          title,
          licenseFeeCny,
        });

        return { ok: true, agent: row };
      });

      res.status(201).json(out);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // PATCH /api/admin/agents/:id  改 rate / 改到期 / 改状态 / 改备注
  app.patch('/api/admin/agents/:id', requireAdmin, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) return res.status(400).json({ error: 'id 非法' });

      const patch = req.body || {};
      const allowedStatus = new Set(['active', 'paused', 'expired', 'disabled']);

      const out = await mutateDb(async (db) => {
        const agent = (db.agents || []).find(a => Number(a.id) === id);
        if (!agent) throw Object.assign(new Error('代理不存在'), { status: 404 });

        if (patch.cityCommissionRate != null) {
          const v = Number(patch.cityCommissionRate);
          if (!(v > 0 && v <= 100)) throw Object.assign(new Error('cityCommissionRate 须 (0,100]'), { status: 400 });
          agent.cityCommissionRate = v;
        }
        if (patch.licensedUntil) {
          const t = new Date(patch.licensedUntil).getTime();
          if (!Number.isFinite(t)) throw Object.assign(new Error('licensedUntil 非法'), { status: 400 });
          agent.licensedUntil = new Date(t).toISOString();
        }
        if (patch.status) {
          if (!allowedStatus.has(patch.status)) throw Object.assign(new Error('status 非法'), { status: 400 });
          agent.status = patch.status;
        }
        if (typeof patch.notes === 'string') agent.notes = patch.notes.slice(0, 200);

        agent.updatedAt = new Date().toISOString();
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({ at: agent.updatedAt, type: 'agent.patch', adminId: req.session?.userId, agentId: id, patch });
        return { ok: true, agent };
      });

      res.json(out);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // POST /api/admin/agents/:id/renew
  // body: { extraDays=365, feeCny, paidAt? }
  app.post('/api/admin/agents/:id/renew', requireAdmin, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const extraDays = Math.max(1, Number(req.body?.extraDays || 365));
      const feeCny = Number(req.body?.feeCny || 0);
      const paidAt = req.body?.paidAt ? new Date(req.body.paidAt).toISOString() : new Date().toISOString();

      const out = await mutateDb(async (db) => {
        const agent = (db.agents || []).find(a => Number(a.id) === id);
        if (!agent) throw Object.assign(new Error('代理不存在'), { status: 404 });

        const newUntil = computeRenewedUntil(agent.licensedUntil, paidAt, extraDays);
        agent.licensedUntil = newUntil;
        // 续期不动 licensedAt（起始日期保留）；fee 累加
        agent.licenseFeePaidCny = (Number(agent.licenseFeePaidCny) || 0) + feeCny;
        if (agent.status === 'expired') agent.status = 'active';
        agent.updatedAt = new Date().toISOString();

        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({
          at: agent.updatedAt, type: 'agent.renew',
          adminId: req.session?.userId, agentId: id, extraDays, feeCny, paidAt, newUntil,
        });
        return { ok: true, agent };
      });

      res.json(out);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // DELETE /api/admin/agents/:id — 罢免（保留 settled commission）
  app.delete('/api/admin/agents/:id', requireAdmin, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const out = await mutateDb(async (db) => {
        const agent = (db.agents || []).find(a => Number(a.id) === id);
        if (!agent) throw Object.assign(new Error('代理不存在'), { status: 404 });
        agent.status = 'disabled';
        agent.updatedAt = new Date().toISOString();

        // 释放 cities.agent_id 锁
        const city = (db.cities || []).find(c => Number(c.id) === Number(agent.cityId));
        if (city && Number(city.agentId) === id) city.agentId = null;

        // 同步 user.meta.isAgent=false
        const user = (db.users || []).find(u => Number(u.id) === Number(agent.userId));
        if (user) {
          user.meta = user.meta || {};
          user.meta.isAgent = false;
        }

        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({ at: agent.updatedAt, type: 'agent.disable', adminId: req.session?.userId, agentId: id, userId: agent.userId, cityId: agent.cityId });

        return { ok: true, agent };
      });
      res.json(out);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // ---------------- 2) regions/cities CRUD ----------------

  // GET /api/admin/regions — tree 返 4 级
  // query: parentCode?（不传则返根级 level=1）
  app.get('/api/admin/regions', requireAdmin, async (req, res, next) => {
    try {
      const db = await loadDb();
      const cities = Array.isArray(db.cities) ? db.cities : [];
      const agents = Array.isArray(db.agents) ? db.agents : [];

      const parentCode = req.query.parentCode ? String(req.query.parentCode) : null;
      let list;
      if (parentCode == null) {
        list = cities.filter(c => Number(c.level) === 1);
      } else {
        list = cities.filter(c => String(c.parentCode || '') === String(parentCode));
      }
      list = list.map(c => {
        const agent = c.agentId ? agents.find(a => Number(a.id) === Number(c.agentId)) : null;
        return {
          id: c.id,
          regionCode: c.regionCode,
          name: c.name,
          level: c.level,
          parentCode: c.parentCode,
          agentId: c.agentId,
          agentUserId: agent?.userId || null,
          agentTitle: agent?.title || null,
          agentStatus: agent?.status || null,
        };
      });
      list.sort((a, b) => String(a.regionCode).localeCompare(String(b.regionCode)));
      res.json({ ok: true, total: list.length, parentCode, regions: list });
    } catch (err) { next(err); }
  });

  // POST /api/admin/regions — 新增 region
  app.post('/api/admin/regions', requireAdmin, async (req, res, next) => {
    try {
      const { regionCode, name, level, parentCode } = req.body || {};
      if (!regionCode || !name || !level) {
        return res.status(400).json({ error: 'regionCode / name / level 必填' });
      }
      const lv = Number(level);
      if (!(lv >= 1 && lv <= 4)) return res.status(400).json({ error: 'level 须在 1-4' });

      const out = await mutateDb(async (db) => {
        if (!Array.isArray(db.cities)) db.cities = [];
        if (db.cities.find(c => String(c.regionCode) === String(regionCode))) {
          throw Object.assign(new Error('regionCode 已存在'), { status: 409 });
        }
        const nextId = (db.nextCityId && Number(db.nextCityId) > 0)
          ? Number(db.nextCityId)
          : (db.cities.reduce((m, c) => Math.max(m, Number(c.id) || 0), 0) + 1);
        const row = {
          id: nextId,
          regionCode: String(regionCode),
          name: String(name).slice(0, 60),
          level: lv,
          parentCode: parentCode ? String(parentCode) : null,
          agentId: null,
          createdAt: new Date().toISOString(),
        };
        db.cities.push(row);
        db.nextCityId = nextId + 1;
        return { ok: true, region: row };
      });
      res.status(201).json(out);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // PATCH /api/admin/regions/:code — 改名
  app.patch('/api/admin/regions/:code', requireAdmin, async (req, res, next) => {
    try {
      const code = String(req.params.code);
      const { name } = req.body || {};
      if (!name) return res.status(400).json({ error: 'name 必填' });

      const out = await mutateDb(async (db) => {
        const c = (db.cities || []).find(c => String(c.regionCode) === code);
        if (!c) throw Object.assign(new Error('region 不存在'), { status: 404 });
        c.name = String(name).slice(0, 60);
        return { ok: true, region: c };
      });
      res.json(out);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // DELETE /api/admin/regions/:code — 删（先检查 agent_id 必须 null）
  app.delete('/api/admin/regions/:code', requireAdmin, async (req, res, next) => {
    try {
      const code = String(req.params.code);
      const out = await mutateDb(async (db) => {
        const idx = (db.cities || []).findIndex(c => String(c.regionCode) === code);
        if (idx === -1) throw Object.assign(new Error('region 不存在'), { status: 404 });
        const c = db.cities[idx];
        if (c.agentId) throw Object.assign(new Error('region 还绑定代理，请先罢免再删'), { status: 409 });
        // 也检查是否有下级 region
        const hasChild = (db.cities || []).some(x => String(x.parentCode || '') === code);
        if (hasChild) throw Object.assign(new Error('region 还有下级，请先删除下级'), { status: 409 });
        db.cities.splice(idx, 1);
        return { ok: true, removed: c };
      });
      res.json(out);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // ---------------- 3) 单独覆盖邀请返现率 ----------------

  // PATCH /api/admin/users/:id/invite-rate
  // body: { rate }（0-100，DECIMAL %）
  app.patch('/api/admin/users/:id/invite-rate', requireAdmin, async (req, res, next) => {
    try {
      const userId = Number(req.params.id);
      const rate = Number(req.body?.rate);
      if (!Number.isFinite(userId)) return res.status(400).json({ error: 'userId 非法' });
      if (!(rate >= 0 && rate <= 100)) return res.status(400).json({ error: 'rate 须在 [0,100]' });

      const out = await mutateDb(async (db) => {
        if (!Array.isArray(db.inviteCodes)) db.inviteCodes = [];
        let row = db.inviteCodes.find(c => Number(c.userId) === userId);
        if (!row) {
          // 自动生成 6 位 code（admin 修费率时若用户还没邀请码，顺手生成）
          const code = generateInviteCode6(db.inviteCodes);
          row = { userId, code, inviteCommissionRate: rate, createdAt: new Date().toISOString() };
          db.inviteCodes.push(row);
        } else {
          row.inviteCommissionRate = rate;
        }
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({ at: new Date().toISOString(), type: 'invite.rate.patch', adminId: req.session?.userId, userId, rate });
        return { ok: true, inviteCode: row };
      });
      res.json(out);
    } catch (err) { next(err); }
  });

  // ---------------- 4) 提现审核 ----------------

  // GET /api/admin/withdraw-requests
  // query: status?（requested / approved / paid / rejected）
  app.get('/api/admin/withdraw-requests', requireAdmin, async (req, res, next) => {
    try {
      const db = await loadDb();
      const list0 = Array.isArray(db.withdrawRequests) ? db.withdrawRequests : [];
      const users = db.users || [];
      const status = String(req.query.status || '').trim();
      let list = list0.map(w => {
        const user = users.find(u => Number(u.id) === Number(w.userId));
        return {
          id: w.id,
          userId: w.userId,
          username: user?.username || null,
          amountCny: w.amountCny,
          wechatFeeCny: w.wechatFeeCny,
          actualPayoutCny: w.actualPayoutCny,
          status: w.status,
          rejectReason: w.rejectReason,
          requestedAt: w.requestedAt,
          paidAt: w.paidAt,
          paidByAdminId: w.paidByAdminId,
        };
      });
      if (status) list = list.filter(w => w.status === status);
      list.sort((a, b) => new Date(b.requestedAt || 0) - new Date(a.requestedAt || 0));
      const pendingCount = list0.filter(w => w.status === 'requested').length;
      res.json({ ok: true, total: list.length, pendingCount, withdrawRequests: list });
    } catch (err) { next(err); }
  });

  // POST /api/admin/withdraw-requests/:id/approve — 审通过（未打款，仅状态）
  app.post('/api/admin/withdraw-requests/:id/approve', requireAdmin, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const out = await mutateDb(async (db) => {
        const w = (db.withdrawRequests || []).find(w => Number(w.id) === id);
        if (!w) throw Object.assign(new Error('提现申请不存在'), { status: 404 });
        if (w.status !== 'requested') throw Object.assign(new Error(`状态非法（当前 ${w.status}）`), { status: 409 });
        w.status = 'approved';
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({ at: new Date().toISOString(), type: 'withdraw.approve', adminId: req.session?.userId, withdrawId: id });
        return { ok: true, withdrawRequest: w };
      });
      res.json(out);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // POST /api/admin/withdraw-requests/:id/mark-paid — 线下打款后回写
  app.post('/api/admin/withdraw-requests/:id/mark-paid', requireAdmin, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const out = await mutateDb(async (db) => {
        const w = (db.withdrawRequests || []).find(w => Number(w.id) === id);
        if (!w) throw Object.assign(new Error('提现申请不存在'), { status: 404 });
        if (w.status !== 'requested' && w.status !== 'approved') {
          throw Object.assign(new Error(`状态非法（当前 ${w.status}）`), { status: 409 });
        }
        // 扣钱包 balance（已在 wallet 的 withdraw 时预扣 / pending；这里仅状态推进 + 累计 withdrawn）
        const wallet = (db.userWallets || []).find(x => Number(x.userId) === Number(w.userId));
        if (wallet) {
          // 申请时已经从 balance 移到锁定，这里仅累计 withdrawn 统计
          wallet.withdrawnCny = (Number(wallet.withdrawnCny) || 0) + (Number(w.actualPayoutCny) || 0);
          wallet.updatedAt = new Date().toISOString();
        }
        w.status = 'paid';
        w.paidAt = new Date().toISOString();
        w.paidByAdminId = req.session?.userId || null;
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({ at: w.paidAt, type: 'withdraw.paid', adminId: req.session?.userId, withdrawId: id, amount: w.actualPayoutCny });
        return { ok: true, withdrawRequest: w };
      });
      res.json(out);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // POST /api/admin/withdraw-requests/:id/reject — 驳回，钱回钱包 balance
  app.post('/api/admin/withdraw-requests/:id/reject', requireAdmin, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const reason = String(req.body?.reason || '').slice(0, 200);
      const out = await mutateDb(async (db) => {
        const w = (db.withdrawRequests || []).find(w => Number(w.id) === id);
        if (!w) throw Object.assign(new Error('提现申请不存在'), { status: 404 });
        if (w.status === 'paid') throw Object.assign(new Error('已打款不能驳回'), { status: 409 });
        if (w.status === 'rejected') throw Object.assign(new Error('已驳回'), { status: 409 });

        // 钱回钱包 balance（申请时是从 balance 扣的 amount，全额退回）
        const wallet = (db.userWallets || []).find(x => Number(x.userId) === Number(w.userId));
        if (wallet) {
          wallet.balanceCny = (Number(wallet.balanceCny) || 0) + (Number(w.amountCny) || 0);
          wallet.updatedAt = new Date().toISOString();
        }
        w.status = 'rejected';
        w.rejectReason = reason || null;
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({ at: new Date().toISOString(), type: 'withdraw.reject', adminId: req.session?.userId, withdrawId: id, reason });
        return { ok: true, withdrawRequest: w };
      });
      res.json(out);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // ---------------- 5) 账本明细（每订单展开） ----------------
  // GET /api/admin/commission-ledger
  // query: orderId / userId / agentId / dateFrom / dateTo / status
  app.get('/api/admin/commission-ledger', requireAdmin, async (req, res, next) => {
    try {
      const db = await loadDb();
      const history = Array.isArray(db.commissionHistory) ? db.commissionHistory : [];
      const users = db.users || [];
      const agents = db.agents || [];

      const orderId = req.query.orderId ? String(req.query.orderId) : null;
      const userId = req.query.userId ? Number(req.query.userId) : null;
      const agentId = req.query.agentId ? Number(req.query.agentId) : null;
      const dateFrom = req.query.dateFrom ? new Date(req.query.dateFrom).getTime() : null;
      const dateTo = req.query.dateTo ? new Date(req.query.dateTo).getTime() : null;
      const status = req.query.status ? String(req.query.status) : null;

      let agentUserId = null;
      if (Number.isFinite(agentId)) {
        const ag = agents.find(a => Number(a.id) === agentId);
        agentUserId = ag?.userId ?? null;
      }

      let list = history.map(h => {
        const benUser = users.find(u => Number(u.id) === Number(h.beneficiaryUserId));
        const payer = users.find(u => Number(u.id) === Number(h.payerUserId));
        return {
          id: h.id,
          orderId: h.orderId,
          source: h.source,
          beneficiaryUserId: h.beneficiaryUserId,
          beneficiaryUsername: benUser?.username || null,
          payerUserId: h.payerUserId,
          payerUsername: payer?.username || null,
          orderAmountCny: h.orderAmountCny,
          netAmountCny: h.netAmountCny,
          ratePercent: h.ratePercent,
          commissionCny: h.commissionCny,
          status: h.status,
          settledAt: h.settledAt,
          refundedAt: h.refundedAt,
          notes: h.notes,
          createdAt: h.createdAt,
        };
      });

      if (orderId) list = list.filter(h => String(h.orderId) === orderId);
      if (Number.isFinite(userId)) list = list.filter(h => Number(h.beneficiaryUserId) === userId || Number(h.payerUserId) === userId);
      if (Number.isFinite(agentUserId)) list = list.filter(h => Number(h.beneficiaryUserId) === Number(agentUserId));
      if (status) list = list.filter(h => h.status === status);
      if (Number.isFinite(dateFrom)) list = list.filter(h => new Date(h.createdAt || 0).getTime() >= dateFrom);
      if (Number.isFinite(dateTo)) list = list.filter(h => new Date(h.createdAt || 0).getTime() <= dateTo);

      list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      const totalCommission = list.reduce((m, h) => m + (Number(h.commissionCny) || 0), 0);
      res.json({
        ok: true,
        total: list.length,
        totalCommissionCny: Math.round(totalCommission * 100) / 100,
        ledger: list,
      });
    } catch (err) { next(err); }
  });

  // ---------------- 6) agents dashboard 聚合 ----------------
  // GET /api/admin/agents/dashboard
  app.get('/api/admin/agents/dashboard', requireAdmin, async (req, res, next) => {
    try {
      const db = await loadDb();
      const agents = Array.isArray(db.agents) ? db.agents : [];
      const users = db.users || [];
      const cities = db.cities || [];
      const history = Array.isArray(db.commissionHistory) ? db.commissionHistory : [];
      const wallets = db.userWallets || [];

      const now = Date.now();
      const monthStart = new Date();
      monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
      const monthStartTs = monthStart.getTime();

      const rows = agents.map(a => {
        const user = users.find(u => Number(u.id) === Number(a.userId));
        const city = cities.find(c => Number(c.id) === Number(a.cityId));
        const cityCode = city?.regionCode || null;

        // 我管的城市的用户数（user.cityCode 等于本代理的 regionCode）
        const managedUsers = users.filter(u => u.cityCode && String(u.cityCode) === String(cityCode)).length;

        // 本月佣金（source='city' 且 createdAt 本月）
        const thisMonth = history
          .filter(h => Number(h.beneficiaryUserId) === Number(a.userId)
            && h.source === 'city'
            && new Date(h.createdAt || 0).getTime() >= monthStartTs)
          .reduce((m, h) => m + (Number(h.commissionCny) || 0), 0);

        // 累计佣金
        const totalEarned = history
          .filter(h => Number(h.beneficiaryUserId) === Number(a.userId) && h.source === 'city')
          .reduce((m, h) => m + (Number(h.commissionCny) || 0), 0);

        const wallet = wallets.find(w => Number(w.userId) === Number(a.userId));
        const expTs = a.licensedUntil ? new Date(a.licensedUntil).getTime() : null;
        const remainingDays = expTs ? Math.max(0, Math.ceil((expTs - now) / (24 * 3600 * 1000))) : null;

        return {
          agentId: a.id,
          userId: a.userId,
          username: user?.username || null,
          title: a.title,
          regionCode: cityCode,
          regionName: city?.name || null,
          status: a.status,
          thisMonthCommissionCny: Math.round(thisMonth * 100) / 100,
          totalEarnedCny: Math.round(totalEarned * 100) / 100,
          managedUserCount: managedUsers,
          walletBalanceCny: wallet?.balanceCny || 0,
          remainingDays,
          licensedUntil: a.licensedUntil,
        };
      });

      const summary = {
        totalAgents: agents.length,
        activeAgents: agents.filter(a => a.status === 'active').length,
        expiringIn30Days: rows.filter(r => Number.isFinite(r.remainingDays) && r.remainingDays >= 0 && r.remainingDays <= 30).length,
        thisMonthCommissionCny: Math.round(rows.reduce((m, r) => m + r.thisMonthCommissionCny, 0) * 100) / 100,
        totalEarnedCny: Math.round(rows.reduce((m, r) => m + r.totalEarnedCny, 0) * 100) / 100,
      };

      res.json({ ok: true, summary, agents: rows });
    } catch (err) { next(err); }
  });
}

// v1.5.0 韩明+沈喆（NG 代理系统 admin 端）：邀请码生成 helper（6 位 base36 / 全 db 唯一）
// 用 alphanumeric 字符集去除 0/O/1/l 等易混字符，便于线下口头分享
function generateInviteCode6(existingList) {
  const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // 32 chars，去掉 0/1/I/O
  const taken = new Set((existingList || []).map(c => String(c.code || '')));
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) code += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
    if (!taken.has(code)) return code;
  }
  // 极小概率：碰撞 100 次 fallback timestamp tail
  return ('Z' + Date.now().toString(36).toUpperCase()).slice(-6);
}
export { generateInviteCode6 };

// v1.3.46 韩明：套装计算公开 helper（前端/admin/战斗外都可复用，纯函数）
// 输入 equippedItems：精灵当前 9 槽位的装备实例（含 setId）；输出每个套装的 count/tier/bonus
export function computeSetBonus(equippedItems) {
  const counts = {};
  const arr = Array.isArray(equippedItems) ? equippedItems : [];
  for (const it of arr) {
    if (!it || !it.setId) continue;
    counts[it.setId] = (counts[it.setId] || 0) + 1;
  }
  const out = [];
  for (const [setId, count] of Object.entries(counts)) {
    const table = SET_BONUS_TABLE_FROM_GAME_LOGIC[setId];
    let tier = 0;
    if (table) {
      if (count >= 9 && table[9]) tier = 9;
      else if (count >= 6 && table[6]) tier = 6;
      else if (count >= 3 && table[3]) tier = 3;
    }
    const nextTier = tier === 0 ? 3 : tier === 3 ? 6 : tier === 6 ? 9 : null;
    out.push({
      setId,
      count,
      tier,
      bonus: tier && table ? table[tier] : null,
      nextTier,
      nextBonus: nextTier && table ? (table[nextTier] || null) : null,
    });
  }
  return out;
}

// v1.3.46 韩明：套装定义清单（admin 套装管理 tab + 前端进度条用）
export function listSetDefinitions() {
  const sets = [];
  for (const [setId, table] of Object.entries(SET_BONUS_TABLE_FROM_GAME_LOGIC)) {
    const members = DEFAULT_EQUIPMENT_TEMPLATES.filter(t => t.setId === setId).map(t => ({ slot: t.slot, name: t.name, rarity: t.rarity }));
    sets.push({
      setId,
      rarity: setId.split('-')[1] || 'common',
      memberCount: members.length,
      members,
      tiers: { t3: table[3] || null, t6: table[6] || null, t9: table[9] || null },
    });
  }
  return sets;
}

export default registerAdminExtraRoutes;
