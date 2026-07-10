// server/routes/knowledge-ladder.mjs
// 知识天梯 — v1.3.0（沈喆 / 2026-05-24）
// NG 需求：每周六开放，接 DeepSeek API（NG 在 .env 配 DEEPSEEK_API_KEY）出题，
// 答对得 1.5x exp，每 10 题随机抽装备（凡→紫概率递减）。
//
// ===== 历史教训（v1.3.51 沈喆 / 2026-05-25 NG push back 写入）=====
// **"题目不存在或已下线" 是本路由的祖传 P0 回归**，已在 v1.3.22 / v1.3.35 / v1.3.50 各修过一次：
//   - v1.3.22: MySQL 模式 db.knowledgeLadderQuestions 字段缺失 → 加 mysql 查询路径
//   - v1.3.35: dedupe id 同步丢失 → newRecord.id 改成 dup.id
//   - v1.3.50: retry 退出后 newRecord.id 没同步 → 加 lastDupId 跨循环跟踪
// 根因：/answer 只用 id 查 MySQL，任何 retry / dedupe / 跨节点同步小 bug
// → 前端拿到的 id 在后端找不到 → 用户看到 "题目不存在"。
//
// **v1.3.51 设计治本**（任何动 retry / dedupe / id 同步代码必须配套测端到端 verify）：
//   /next 返回三件套：{ id, fingerprint, answerToken }
//     - fingerprint = sha256(question + choices.join('|')).slice(0,16) → 内容指纹
//     - answerToken = HMAC-SHA256(SESSION_SECRET, id:fingerprint:correctAnswer).slice(0,32) → 密封答案
//   /answer 三道防线（前提：前端把三件套都回传）：
//     1) id 命中 MySQL → 直接 verify
//     2) id 没命中 → 按 fingerprint 反查 MySQL → 命中再 verify
//     3) fingerprint 也没命中 → HMAC 验 answerToken → 通过即判对错（不写题库但写 audit）
//   旧前端（不带 fingerprint/answerToken）→ 仅走防线 1（向后兼容，与 v1.3.50 行为一致）。
//
// **未来改动者注意**：动 fetchDeepSeekQuestion / publicQuestion / /next /answer 任何字段
// 都必须确保前端拿到的 id + fingerprint + answerToken 与后端真值一致。
// 测试 checklist：
//   [ ] /next 命中 cache 题路径返回完整 3 件套
//   [ ] /next 命中 dedupe redirect 路径返回的是 dup.id 而非 attempted.id（v1.3.35 教训）
//   [ ] /next 命中 retry 退出后路径返回 lastDupId（v1.3.50 教训）
//   [ ] /answer 防线 1/2/3 都能正确判对错
//   [ ] /answer 旧前端（无 fingerprint/answerToken）仍能正常工作
// =================================================================
//
// ===== 与 PM 整合契约 =====
// 在 index.mjs 末尾追加：
//   import { registerKnowledgeLadderRoutes } from './routes/knowledge-ladder.mjs';
//   registerKnowledgeLadderRoutes(app, { requireAuth, requireAdmin, loadDb, mutateDb });
//
// ===== db schema 追加（PM 在 normalize / migration 兜底） =====
// db.knowledgeLadderQuestions[]:
//   {
//     id: 'kl-<ts>-<rand>',
//     question: '题面',
//     choices: ['A选项', 'B选项', 'C选项', 'D选项'],
//     answer: 'A' | 'B' | 'C' | 'D',
//     explanation: '简短解析',
//     subject: 'math' | 'chinese' | 'english' | 'science' | 'logic' | 'history' | 'geography',
//     grade: 1..12,
//     difficulty: 1..5,
//     source: 'deepseek' | 'manual',
//     createdAt: ISO,
//     hidden?: true,                 // admin 软删除
//   }
//
// db.users[].knowledgeLadder:
//   {
//     totalAnswered: number,         // 全程答题数（决定每 10 题装备抽奖）
//     correctAnswered: number,
//     todayAnswered: number,
//     todayDateKey: 'YYYY-MM-DD',    // UTC+8 当天 key，跨天清零 todayAnswered
//     lastAnsweredAt: ISO | null,
//     answeredQuestionIds: string[], // 已答题 id（去重抽题）
//   }
//
// ===== 环境变量 =====
// DEEPSEEK_API_KEY                  — DeepSeek API 密钥（空时走 stub）
// KNOWLEDGE_LADDER_FORCE_OPEN=1     — 强制开放（dev/QA 用，生产留空）

// 张策 PM hotfix 2026-05-24 第 11 轮：DeepSeek 文档 https://api-docs.deepseek.com/zh-cn/
// - base_url 是 https://api.deepseek.com（无 /v1）→ endpoint /chat/completions
// - deepseek-chat 仍可用到 2026/07/24（出题场景稳定优先，先用 deepseek-chat 而不是 v4-pro
//   因为 v4-pro 默认走思考模式需要 thinking 参数 + 可能与 response_format json_object 不兼容，
//   返回 content 为空导致 NG"取题失败 缺 choices[0].message.content"）
const DEEPSEEK_URL = 'https://api.deepseek.com/chat/completions';
const DEEPSEEK_MODEL = 'deepseek-chat';

// ===== 陆衡 v1.3.10：MySQL 专门表（knowledge_ladder_questions）双轨支持 =====
// helpers 集中在 server/store/knowledge-ladder-mysql.mjs；
// 本文件按 DATA_STORE=mysql 触发开关，JSON 写入保持永远走（双轨），不阻塞主流程。
// 连接策略：就近 createConnection / end（出题非高频）。
// PM 集成提示：MySQL 模式启动时需调 ensureSchema，参考本文件末尾注释。
import {
  ensureSchema as ensureLadderMysqlSchema,
  insertKnowledgeLadderQuestion as insertLadderMysql,
  listKnowledgeLadderQuestions as listLadderMysql,
  softDeleteKnowledgeLadderQuestion as softDeleteLadderMysql,
  hardDeleteLadderMysql,
  listRecentQuestionTextsLadderMysql,
  findUnansweredLadderMysql,
} from '../store/knowledge-ladder-mysql.mjs';

// v1.7.2 陆衡+沈喆（学科细分 B 方案）：学科分类单一真相。
// 天梯海岸 / 越级校验 / 出题 base 映射 / DeepSeek prompt 真实学科 label 全部走它，
// 不再写死 SUBJECTS 数组（SUBJECTS 仅保留为基础 7 学科向后兼容白名单）。
import {
  subjectsForGrade,
  isSubjectAllowedForGrade,
  subjectBaseOf,
  subjectLabelOf,
  gradeStage as taxonomyGradeStage,
} from '../data/subject-taxonomy.mjs';

// v1.3.51 沈喆：fingerprint / answerToken / prompt 模板支持
import { createHash, createHmac } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  pickTemplateForRequest as pickPromptTemplate,
  renderTemplate as renderPromptTemplate,
  ageToBucket as promptAgeToBucket,
  seedDefaultsIfMissing as seedPromptDefaults,
} from '../store/prompt-templates.mjs';

// v1.3.54 沈喆+陆衡：prompt 拆文件持久化
// NG 需求：prompt 单独放文件里调用，admin 后台可编辑并直写文件，方便管理员调优。
// 文件路径：server/data/prompts/knowledge-ladder.json
// 加载时机：模块加载时一次性 readFileSync；运行时可调 readPromptTemplatesFromFile() 强刷
// 写入时机：admin PATCH/RESET 同时双轨写 db.promptTemplates + writeFileSync 该文件
const __klFilename = fileURLToPath(import.meta.url);
const __klDirname = dirname(__klFilename);
export const PROMPT_FILE_PATH_KNOWLEDGE_LADDER = resolvePath(__klDirname, '..', 'data', 'prompts', 'knowledge-ladder.json');
export const PROMPT_FILE_RELATIVE_KNOWLEDGE_LADDER = 'server/data/prompts/knowledge-ladder.json';

// 文件读：返回数组（与硬编码 DEFAULT_PROMPT_TEMPLATES 同构）
export function readPromptTemplatesFromFile() {
  try {
    if (!existsSync(PROMPT_FILE_PATH_KNOWLEDGE_LADDER)) {
      console.warn(`[prompt-templates] file missing: ${PROMPT_FILE_PATH_KNOWLEDGE_LADDER} → fallback to hardcoded`);
      return null;
    }
    const raw = readFileSync(PROMPT_FILE_PATH_KNOWLEDGE_LADDER, 'utf8');
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) {
      console.warn('[prompt-templates] file content is not array → fallback to hardcoded');
      return null;
    }
    return arr;
  } catch (e) {
    console.warn(`[prompt-templates] read file failed: ${e.message} → fallback to hardcoded`);
    return null;
  }
}

// 文件写：原子写（先写 tmp 再 rename 跨平台不一定原子，这里用直接覆盖 + 容错）
// 入参：templates 数组（剥离 history / 运行时元数据，只保留必要 5 字段）
export function writePromptTemplatesToFile(templates) {
  try {
    const dir = dirname(PROMPT_FILE_PATH_KNOWLEDGE_LADDER);
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    const clean = (Array.isArray(templates) ? templates : []).map(t => ({
      id: t.id,
      scenario: t.scenario,
      subject: t.subject || null,
      ageBucket: t.ageBucket || null,
      description: t.description || '',
      systemPart: t.systemPart || '',
      template: t.template || '',
    }));
    writeFileSync(PROMPT_FILE_PATH_KNOWLEDGE_LADDER, JSON.stringify(clean, null, 2), 'utf8');
    return true;
  } catch (e) {
    console.warn(`[prompt-templates] writeFile failed (non-fatal, db 仍生效): ${e.message}`);
    return false;
  }
}

function buildLadderMysqlConfig() {
  return {
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || 'pet_paradise',
    password: process.env.MYSQL_PASSWORD || 'pet_paradise_dev',
    database: process.env.MYSQL_DATABASE || 'pet_paradise_dev',
  };
}
async function withLadderMysqlConn(fn) {
  // 懒加载 mysql2 避免 JSON 模式 require 失败
  const mysqlMod = await import('mysql2/promise');
  const conn = await mysqlMod.default.createConnection(buildLadderMysqlConfig());
  try {
    return await fn(conn);
  } finally {
    try { await conn.end(); } catch (_) { /* ignore */ }
  }
}

// ===== 成本控制（沈喆 2026-05-24 真实联调）=====
// 单进程内累计 DeepSeek 调用次数，重启清零。NG 联调阶段防误打无限循环烧钱。
// 上限 200 次/天，超出返回 503，由 PM 后续在 admin 端做 cron 重置即可。
// ===== v1.3.45 B-P0-2（沈喆 2026-05-24）：迁 Redis =====
// Redis 可用 → INCR kl:deepseek:daily:<dateKey> + EXPIRE 48h；多实例集群统一计数
// Redis 不可用 → fallback in-memory Map（与原逻辑等价，开发模式不强依赖 Redis）
import { getRedis, isRedisAvailable } from '../store/redis-client.mjs';

const DAILY_CALL_LIMIT = 200; // 默认兜底值；运行时优先读 db.config.deepseekDailyLimit（件2 沈喆 v1.7.2）
const REDIS_KEY_PREFIX = 'kl:deepseek:daily:';
const REDIS_TTL_SECONDS = 86400 * 2; // 48h 保护期（防跨天边界丢失）

let dailyCallCount = 0;
let dailyCallDateKey = null; // 日期变了自动清零（in-memory fallback 用）

// ===== 件2（沈喆 v1.7.2）：每日上限改可配置 =====
// NG 要后台可编辑。上限从 db.config.deepseekDailyLimit 读，读不到 → 200。
// _moduleDeps.loadDb 已在 setModuleDeps 注入；getDailyLimit 是 async（peek/bump 本就 async）。
// 短缓存（5s）避免每次 INCR/peek 都打一次 loadDb（MySQL 模式 loadDb 不便宜）。
let _dailyLimitCache = { value: DAILY_CALL_LIMIT, at: 0 };
async function getDailyLimit() {
  const now = Date.now();
  if (now - _dailyLimitCache.at < 5000) return _dailyLimitCache.value;
  let limit = DAILY_CALL_LIMIT;
  try {
    if (_moduleDeps && typeof _moduleDeps.loadDb === 'function') {
      const db = await _moduleDeps.loadDb();
      const raw = Number(db?.config?.deepseekDailyLimit);
      if (Number.isFinite(raw) && raw >= 1 && raw <= 100000) {
        limit = Math.round(raw);
      }
    }
  } catch (e) {
    // 读不到配置 → 用默认 200，绝不让计数逻辑挂掉
    console.warn('[deepseek] getDailyLimit fallback to default:', e?.message || e);
  }
  _dailyLimitCache = { value: limit, at: now };
  return limit;
}

function _inMemoryBump(key, limit) {
  if (dailyCallDateKey !== key) {
    dailyCallDateKey = key;
    dailyCallCount = 0;
  }
  dailyCallCount += 1;
  return { dailyCallCount, remaining: Math.max(0, limit - dailyCallCount), dateKey: key, limit };
}
function _inMemoryPeek(key, limit) {
  if (dailyCallDateKey !== key) return { dailyCallCount: 0, remaining: limit, dateKey: key, limit };
  return { dailyCallCount, remaining: Math.max(0, limit - dailyCallCount), dateKey: key, limit };
}

async function bumpDailyCounter() {
  const key = beijingDateKey();
  const limit = await getDailyLimit();
  // 先试 Redis；任何环节失败 / 不可用 → fallback
  try {
    if (await isRedisAvailable()) {
      const client = await getRedis();
      if (client) {
        const redisKey = REDIS_KEY_PREFIX + key;
        // 用 pipeline 一次往返：INCR + EXPIRE
        const pipe = client.multi();
        pipe.incr(redisKey);
        pipe.expire(redisKey, REDIS_TTL_SECONDS);
        const results = await pipe.exec();
        // ioredis exec 返回 [[err, val], ...]
        const incrPair = Array.isArray(results) ? results[0] : null;
        const count = Array.isArray(incrPair) ? Number(incrPair[1]) : NaN;
        if (Number.isFinite(count) && count > 0) {
          return {
            dailyCallCount: count,
            remaining: Math.max(0, limit - count),
            dateKey: key,
            limit,
          };
        }
      }
    }
  } catch (err) {
    console.warn('[deepseek] redis bump failed, fallback in-memory:', err?.message || err);
  }
  return _inMemoryBump(key, limit);
}

async function peekDailyCounter() {
  const key = beijingDateKey();
  const limit = await getDailyLimit();
  try {
    if (await isRedisAvailable()) {
      const client = await getRedis();
      if (client) {
        const val = await client.get(REDIS_KEY_PREFIX + key);
        const count = Number(val || 0);
        return {
          dailyCallCount: count,
          remaining: Math.max(0, limit - count),
          dateKey: key,
          limit,
        };
      }
    }
  } catch (err) {
    console.warn('[deepseek] redis peek failed, fallback in-memory:', err?.message || err);
  }
  return _inMemoryPeek(key, limit);
}

const SUBJECTS = ['math', 'chinese', 'english', 'science', 'logic', 'history', 'geography'];
const EQUIPMENT_SLOTS_LOCAL = ['helmet', 'armor', 'greaves', 'boots', 'gloves', 'pauldrons', 'necklace', 'ring', 'mask'];

// ===== v1.4 B 方案：按学科分独立海岸（沈喆 / 林墨 2026-05-24）=====
// 每海岸独立 progress 50 题封顶；每 10 题掉一件装备（dropCounter）
// NG bug 根因：原 /next 默认 fallback 到 'math' → 所有海岸都出数学题
const PER_SUBJECT_TOTAL = 50;
const EQUIPMENT_DROP_INTERVAL = 10;

function emptySubjectBucket() {
  return { progress: 0, total: PER_SUBJECT_TOTAL, todayAnswered: 0, dropCounter: 0, correctCount: 0 };
}

// 把旧的 knowledgeLadder 进度（单桶）迁移成 bySubject 结构
// 老数据保留：旧 progress/totalAnswered 全部并入 math 海岸（默认数学，符合"老数据是天梯刷过数学"的实情）
function normalizeKnowledgeLadder(user, now = new Date()) {
  if (!user.learning || typeof user.learning !== 'object') user.learning = {};
  let p = user.learning.knowledgeLadder;
  if (!p || typeof p !== 'object') {
    p = user.knowledgeLadder && typeof user.knowledgeLadder === 'object' ? user.knowledgeLadder : null;
  }
  if (!p || typeof p !== 'object') {
    p = {
      totalAnswered: 0,
      correctAnswered: 0,
      todayAnswered: 0,
      todayDateKey: beijingDateKey(now),
      lastAnsweredAt: null,
      answeredQuestionIds: [],
    };
  } else {
    if (typeof p.totalAnswered !== 'number') p.totalAnswered = 0;
    if (typeof p.correctAnswered !== 'number') p.correctAnswered = 0;
    if (typeof p.todayAnswered !== 'number') p.todayAnswered = 0;
    if (!Array.isArray(p.answeredQuestionIds)) p.answeredQuestionIds = [];
    const key = beijingDateKey(now);
    if (p.todayDateKey !== key) {
      p.todayDateKey = key;
      p.todayAnswered = 0;
    }
  }
  // bySubject 初始化（首次访问 / 老用户迁移）
  if (!p.bySubject || typeof p.bySubject !== 'object') {
    p.bySubject = {};
  }
  const todayKey = beijingDateKey(now);
  // v1.7.2 陆衡（学科细分 B 方案）：bySubject 是动态对象，可容纳任意学科 key（含 physics/philosophy 等新学科）。
  // 这里规整「基础 7 学科 + 已存在的任意 key」的并集，保证：
  //   1) 老用户仍有 base 7 桶（迁移/兼容）；
  //   2) 新学科 key 已写入进度的不会被抹掉、也不会因结构残缺崩。
  // 不预建全部细分学科桶（太多且按年级开放），新学科桶在 /next /answer 首次答题时按需懒建。
  const ensureBucketShape = (b) => {
    if (typeof b.progress !== 'number') b.progress = 0;
    if (typeof b.total !== 'number') b.total = PER_SUBJECT_TOTAL;
    if (typeof b.todayAnswered !== 'number') b.todayAnswered = 0;
    if (typeof b.dropCounter !== 'number') b.dropCounter = 0;
    if (typeof b.correctCount !== 'number') b.correctCount = 0;
    if (b.todayDateKey !== todayKey) {
      b.todayDateKey = todayKey;
      b.todayAnswered = 0;
    } else if (!b.todayDateKey) {
      b.todayDateKey = todayKey;
    }
    return b;
  };
  const bucketKeys = new Set([...SUBJECTS, ...Object.keys(p.bySubject)]);
  for (const s of bucketKeys) {
    if (!p.bySubject[s] || typeof p.bySubject[s] !== 'object') {
      p.bySubject[s] = emptySubjectBucket();
    } else {
      ensureBucketShape(p.bySubject[s]);
    }
  }
  // 老用户兼容：第一次发现 bySubject 全空但旧 progress 有值 → 整体迁到 math
  const bySubjectEmpty = SUBJECTS.every(s => (p.bySubject[s].progress || 0) === 0
    && (p.bySubject[s].dropCounter || 0) === 0
    && (p.bySubject[s].correctCount || 0) === 0);
  const oldTotal = Number(p.totalAnswered || 0);
  if (bySubjectEmpty && oldTotal > 0) {
    p.bySubject.math.progress = Math.min(PER_SUBJECT_TOTAL, oldTotal);
    p.bySubject.math.correctCount = Math.min(PER_SUBJECT_TOTAL, Number(p.correctAnswered || 0));
    p.bySubject.math.dropCounter = oldTotal % EQUIPMENT_DROP_INTERVAL;
    p.bySubject.math.todayAnswered = Number(p.todayAnswered || 0);
    p.bySubject.math.todayDateKey = todayKey;
  }
  // 双写：MySQL 模式靠 learning 持久化；JSON 模式两个字段都在
  user.learning.knowledgeLadder = p;
  user.knowledgeLadder = p;
  return p;
}

// ===== 会员档每日上限（沈喆 2026-05-24 v1.3.1，与韩明 A2 会员系统对齐）=====
// user.membership.tier ∈ {'free','v1','v2','v3'} —— 缺失视为 free。
// 历史兼容：user.membershipTier 字符串 / user.membership 直接为字符串 都接受。
const DAILY_LIMITS = { free: 10, v1: 50, v2: 100, v3: 300 };
function getUserTier(user) {
  if (!user || typeof user !== 'object') return 'free';
  let tier = null;
  // 张策 PM 第 28 轮（NG MySQL 模式升级会员后还显示 free）：
  // mysql-store 不持久化 user.membership 顶层，会员真值在 user.profile.membership（profile 是 JSON 列）
  // 读取顺序：profile.membership (MySQL 权威) → user.membership (JSON 老路径) → user.membershipTier (字符串字段)
  const mp = user.profile && user.profile.membership;
  if (mp && typeof mp === 'object') tier = mp.tier;
  if (!tier && user.membership && typeof user.membership === 'object') {
    tier = user.membership.tier;
  } else if (!tier && typeof user.membership === 'string') {
    tier = user.membership;
  }
  if (!tier && typeof user.membershipTier === 'string') tier = user.membershipTier;
  tier = String(tier || 'free').toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(DAILY_LIMITS, tier)) return 'free';
  return tier;
}
function getUserDailyLimit(user) {
  const tier = getUserTier(user);
  return DAILY_LIMITS[tier] || DAILY_LIMITS.free;
}

// ===== 用户年龄读取（沈喆 2026-05-24 v1.3.1）=====
// 权威字段：user.profile.age（normalizeUser 会兜底默认值）；
// 兜底：user.age（极少历史用户），再不济按 grade 估算（age = 8 + grade - 1 = 7 + grade，6 起步）。
function getUserAge(user) {
  if (!user || typeof user !== 'object') return 9;
  const direct = Number(user.profile?.age);
  if (Number.isFinite(direct) && direct > 0) return Math.max(6, Math.min(18, Math.round(direct)));
  const flat = Number(user.age);
  if (Number.isFinite(flat) && flat > 0) return Math.max(6, Math.min(18, Math.round(flat)));
  const grade = Number(user.profile?.grade);
  if (Number.isFinite(grade) && grade > 0) return Math.max(6, Math.min(18, Math.round(7 + grade)));
  return 9; // 默认 9 岁（小三）
}

// 抽奖概率（cum 升序），common 60 / uncommon 25 / rare 10 / epic 4 / legendary 1
const RARITY_TABLE = [
  { rarity: 'common',    threshold: 60,  statTotal: 10, displayName: '凡品' },
  { rarity: 'uncommon',  threshold: 85,  statTotal: 20, displayName: '良品' },
  { rarity: 'rare',      threshold: 95,  statTotal: 35, displayName: '精品' },
  { rarity: 'epic',      threshold: 99,  statTotal: 50, displayName: '极品' },
  { rarity: 'legendary', threshold: 100, statTotal: 80, displayName: '紫品' },
];

const STAT_KEYS = ['hp', 'atk', 'def', 'spAtk', 'spDef', 'spd'];

// ====== 时间工具：UTC+8 周六判定 ======
function beijingNow(now = new Date()) {
  // 把 UTC 时间偏移到北京时间，再用 UTC 字段读"北京时间字段"
  return new Date(now.getTime() + 8 * 3600 * 1000);
}
function isSaturdayBeijing(now = new Date()) {
  return beijingNow(now).getUTCDay() === 6;
}
function beijingDateKey(now = new Date()) {
  const d = beijingNow(now);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
function nextSaturdayBeijingISO(now = new Date()) {
  const d = beijingNow(now);
  const dow = d.getUTCDay();
  // 距离下个周六的天数；如果今天就是周六但已被判 isOpen=true，外层不会调本函数；
  // 这里返回下一个周六 0:00（北京），用作 nextOpenAt
  let delta = (6 - dow + 7) % 7;
  if (delta === 0) delta = 7;
  const next = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + delta, 0, 0, 0));
  // next 是"北京时间 周六 0:00"在 UTC 上的等价时间 - 8h
  return new Date(next.getTime() - 8 * 3600 * 1000).toISOString();
}
function isLadderOpen(now = new Date()) {
  // 张策 PM hotfix 2026-05-24 第 8 轮：NG .env 配置反复出问题（写在 .env.example、dotenv 没装、key 没读到），
  // 给"测试期默认开放"兜底 — v1.3.x 整个测试阶段无条件返回 true，避免任何 env 配置问题阻塞 NG 测试。
  // **v1.4 ship 前必须把下面这行注释掉，恢复周六开放逻辑**。
  if (process.env.KNOWLEDGE_LADDER_FORCE_OPEN === '0') return isSaturdayBeijing(now);  // 显式关闭 = 走周六规则
  return true;  // 默认全开（测试期）
}

// ====== 用户进度兜底 ======
// v1.4 B 方案：ensureUserProgress 现在委托给 normalizeKnowledgeLadder，
// 保证旧字段（totalAnswered/correctAnswered/todayAnswered/answeredQuestionIds）+ bySubject 新结构同步初始化
function ensureUserProgress(user, now = new Date()) {
  return normalizeKnowledgeLadder(user, now);
}

function ensureLadderQuestionBank(db) {
  if (!Array.isArray(db.knowledgeLadderQuestions)) db.knowledgeLadderQuestions = [];
  return db.knowledgeLadderQuestions;
}

// ====== DeepSeek 调用 ======
// 真实调用 https://api.deepseek.com/v1/chat/completions
// 请求体 OpenAI 兼容：{ model, messages, temperature, response_format:{type:'json_object'} }
// 返回 { question, choices, answer, explanation }

// 从 markdown code block 中提取 JSON（DeepSeek 偶尔会用 ```json ... ``` 包裹）
function extractJsonFromMarkdown(text) {
  if (typeof text !== 'string') return null;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    try { return JSON.parse(fenced[1].trim()); } catch (_) { /* fallthrough */ }
  }
  // 退而求其次：找第一个 { 到最后一个 }（贪婪）尝试解析
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start !== -1 && end > start) {
    try { return JSON.parse(text.slice(start, end + 1)); } catch (_) { return null; }
  }
  return null;
}

// 把 answer 规范化为 'A'|'B'|'C'|'D'。
// 容错：1) 大小写；2) 'A选项' → 'A'；3) 选项内容匹配 → index → 字母
function normalizeAnswerLetter(rawAnswer, choices) {
  const s = String(rawAnswer == null ? '' : rawAnswer).trim();
  if (!s) return null;
  // 先取首字符判 ABCD
  const head = s.charAt(0).toUpperCase();
  if (['A', 'B', 'C', 'D'].includes(head)) return head;
  // 全字符串匹配 choices
  if (Array.isArray(choices)) {
    const idx = choices.findIndex(c => String(c).trim() === s);
    if (idx >= 0 && idx < 4) return String.fromCharCode(65 + idx);
    // 模糊：包含关系
    const idx2 = choices.findIndex(c => String(c).trim().includes(s) || s.includes(String(c).trim()));
    if (idx2 >= 0 && idx2 < 4) return String.fromCharCode(65 + idx2);
  }
  return null;
}

// v1.7.2 陆衡+沈喆（学科细分 B 方案）：
//   - subject：对外的细分学科 key（如 'physics'），仅用于日志/记录。
//   - subjectLabel：真实中文学科名（如 '物理'），喂进 prompt 让 DeepSeek 按真实学科出题。
//   - baseSubject：映射到的现有 7 引擎之一（如 'science'），用于 prompt 模板查找 + 跨学科嗅探基准。
//   向后兼容：旧调用方不传 subjectLabel/baseSubject 时，回落用 subject 当 label、subject 当 base
//   （基础 7 学科 base===key，行为与改前完全一致）。
async function fetchDeepSeekQuestion({ subject, subjectLabel, baseSubject, grade, difficulty, age, recentQuestions, recentWrong }) {
  const labelEff = (subjectLabel && String(subjectLabel).trim()) || subjectLabelOf(subject);
  const baseEff = (baseSubject && String(baseSubject).trim()) || subjectBaseOf(subject) || subject;
  const hasKey = !!(process.env.DEEPSEEK_API_KEY && process.env.DEEPSEEK_API_KEY.trim());
  // 沈喆 2026-05-24 v1.3.1：以 age 为出题主基准（NG 要求按年龄不按年级）。
  // age 没传时按 grade 推算（7 + grade），最终再 clamp 到 [6,18]。
  const ageEff = (() => {
    const a = Number(age);
    if (Number.isFinite(a) && a > 0) return Math.max(6, Math.min(18, Math.round(a)));
    const g = Number(grade);
    if (Number.isFinite(g) && g > 0) return Math.max(6, Math.min(18, Math.round(7 + g)));
    return 9;
  })();
  console.log('[deepseek] calling DeepSeek API:', { subject, subjectLabel: labelEff, baseSubject: baseEff, age: ageEff, grade, difficulty, hasKey });

  if (!hasKey) {
    // stub：DeepSeek 未配置时返回示例题，保证前端联调不阻塞
    console.log('[deepseek] no API key → stub mode');
    return {
      stubMode: true,
      question: `示例题（AI 未配置 / ${labelEff} / ${ageEff}岁 / 难度${difficulty}）：1 + 1 = ?`,
      choices: ['1', '2', '3', '4'],
      answer: 'B',
      explanation: '示例题：AI API Key（DEEPSEEK_API_KEY 环境变量）未设置时的占位返回。',
    };
  }

  // 成本控制：先 peek，如果已经爆了直接抛 503
  const peek = await peekDailyCounter();
  if (peek.remaining <= 0) {
    console.error('[deepseek] DAILY LIMIT EXCEEDED:', peek);
    // 件2 沈喆 v1.7.2：上限文案用动态 limit（peek.limit），不再硬编码 200
    throw Object.assign(new Error(`今日额度已满（${peek.limit || DAILY_CALL_LIMIT}/天），请明日再试`), { status: 503 });
  }

  // === v1.3.51 沈喆：prompt 走 DB 模板（admin 后台可编辑）— 找不到回 文件/HARDCODED 兜底 ===
  // v1.3.54 沈喆+陆衡：DEFAULT_PROMPT_TEMPLATES 现已是 Proxy（文件优先 → HARDCODED 兜底）
  // 派生变量：
  const stage = ageEff <= 8 ? '小学低年级（一二年级）'
              : ageEff <= 11 ? '小学中高年级（三-六年级）'
              : ageEff <= 14 ? '初中（七-九年级）'
              : ageEff <= 16 ? '高中前段（高一高二）'
              : '高中后段 / 大学预科（高三及以上，可含竞赛/高考难度）';
  const gradeLabel = grade ? `${grade} 年级` : '（年级未知，按年龄推算）';
  const ageHint = ageEff <= 11
    ? '使用学生熟悉的生活场景作题面'
    : ageEff <= 14
      ? '可引入抽象推理和符号运算'
      : '可使用学术规范术语和复杂综合应用';

  // 沈喆 v1.3.40：把"该学生最近答过的题面"喂进 prompt，强制 DeepSeek 避开
  const recentList = Array.isArray(recentQuestions)
    ? recentQuestions.map(q => String(q || '').trim()).filter(Boolean).slice(0, 10)
    : [];
  const avoidBlock = recentList.length > 0
    ? `\n\n【避免重复 — 极重要】以下是该学生最近答过的题面，**禁止生成相同或语义高度相似的题**（换数字 / 换场景 / 换知识点都算不同；只换主语不算）：\n${recentList.map((q, i) => `${i + 1}. ${q}`).join('\n')}\n上面这些题任何一道都不能再出。如果想到的题与上面任何一道相似，立刻换一个完全不同知识点重出。\n`
    : '';
  const avoidReminder = recentList.length > 0 ? '（务必避开上面列出的题）' : '';

  // NG 2026-06-03：把"该用户最近答错的题"喂进 prompt，让 AI 针对薄弱知识点补全出题。
  // 规则：取最近 ≤3 道错题；不足 3 道则 2/1 道；1 道都没有 → 整块为空（不附错题、不提补全知识点目标）。
  // 仅"有错题"的用户带这段（recentWrong 由调用方按用户 wrongBook 传入；admin 测试/批量出题无用户 → 空）。
  const wrongList = Array.isArray(recentWrong)
    ? recentWrong
        .map(w => ({
          q: String(w?.question || '').trim(),
          a: String(w?.answer || '').trim(),
          kp: String(w?.knowledgePoint || '').trim(),
        }))
        .filter(w => w.q)
        .slice(0, 3)
    : [];
  const WRONG_BLOCK_MARK = '【补全薄弱知识点';
  const wrongBlock = wrongList.length > 0
    ? `\n\n${WRONG_BLOCK_MARK} — 重要】以下是该学生最近答错的 ${wrongList.length} 道题，说明这些是其薄弱知识点。请优先围绕这些知识点（及相邻的必备基础点）出题，帮助其查漏补缺：\n${wrongList.map((w, i) => `${i + 1}. 题目：${w.q}${w.kp ? `（知识点：${w.kp}）` : ''}${w.a ? `；正确答案：${w.a}` : ''}`).join('\n')}\n请据此出 1 道能巩固上述薄弱知识点的新题（换数字/换情境，不要原样照抄上面的题）。\n`
    : '';
  const wrongReminder = wrongList.length > 0 ? '（请针对上面列出的薄弱知识点出题）' : '';

  // 模板查找：scenario=knowledge-ladder + baseSubject + ageBucket（age 区间映射）
  // v1.7.2 陆衡：模板按 base 7 学科派生（细分学科共用其 base 的模板），admin 不必为每个细分学科建模板。
  const ageBucket = promptAgeToBucket(ageEff);
  let tpl = null;
  try {
    tpl = await resolveLadderPromptTemplate({ subject: baseEff, ageBucket });
  } catch (e) {
    console.warn('[deepseek] template resolve threw, fallback to hardcoded:', e.message);
  }
  // 兜底（双重保险）
  if (!tpl) {
    tpl = DEFAULT_PROMPT_TEMPLATES.find(d =>
      d.scenario === 'knowledge-ladder' && d.subject == null && d.ageBucket == null
    );
  }
  if (!tpl || !tpl.template) {
    throw Object.assign(new Error('prompt 模板缺失：default template seed 未生效'), { status: 500 });
  }

  // v1.7.2 陆衡：prompt 的 {{subject}} 用真实中文学科 label（如 '物理'），不再是 base 'science'，
  //   让 DeepSeek 按真实细分学科出题（NG 要求：物理题不能出成泛科学题）。
  const vars = {
    subject: labelEff,        // 真实学科 label（物理/哲学/...），喂给 prompt
    subjectKey: subject,      // 细分 key（physics/...），模板若需可用
    subjectBase: baseEff,     // base 引擎（science/...）
    subjectLabel: labelEff,   // 显式 label 别名
    age: ageEff,
    grade: grade || '',
    stage,
    gradeLabel,
    ageHint,
    difficulty,
    avoidBlock,
    avoidReminder,
    wrongBlock,
    wrongReminder,
  };
  const systemPrompt = renderPromptTemplate(tpl.systemPart || '', vars);
  let userPrompt = renderPromptTemplate(tpl.template || '', vars);
  // 兜底：若当前模板（admin 自定义或旧 seed）没有 {{wrongBlock}} 占位符，wrongBlock 不会被插值进去；
  // 这里补一次 append，保证"每次出题都带上用户最近错题"（NG 2026-06-03）。已含占位符则不重复。
  if (wrongBlock && !userPrompt.includes(WRONG_BLOCK_MARK)) {
    userPrompt += wrongBlock;
  }
  // v1.4.2 PM/沈喆：DeepSeek response_format=json_object 硬约束 — prompt 必须含 'json' 字样
  // NG 现场报 400 "Prompt must contain the word 'json' in some form" — 文件版 prompt
  // systemPart 是空字符串 + template 没 json 字样 → 拼出来整个 prompt 不含 json → API 拒。
  // 后端兜底：拼完后检测，缺 json 就 system 头追加硬约束句（不破坏 admin 编辑内容）
  const _hasJsonKeyword = (systemPrompt + ' ' + userPrompt).toLowerCase().includes('json');
  const _systemForApi = _hasJsonKeyword
    ? systemPrompt
    : `${systemPrompt}\n\n请严格以 JSON 对象（json object）格式返回，不要 markdown 围栏（不要 \`\`\`json）不要解释文字，仅返回如下结构：\n{"question":"...","choices":["...","...","...","..."],"answer":"A","explanation":"...","knowledgePoint":"...","difficulty":3}`.trim();
  // v1.3.53 沈喆（NG 强调）：暴露用了哪条模板 — 让 NG 在 server log 区分
  // "本次出题用的是 admin 改的还是默认的"
  console.log(`[prompt-template] using template id=${tpl.id} scenario=knowledge-ladder subject=${tpl.subject || 'null'} ageBucket=${tpl.ageBucket || 'null'} version=${tpl.version || 1} isDefault=${!!tpl.isDefault} requestSubject=${subject} requestAgeBucket=${ageBucket}`);
  // 保留旧 [deepseek] using template 日志（v1.3.51 已有），不破坏现有 log grep
  console.log('[deepseek] using template:', {
    templateId: tpl.id,
    isDefault: !!tpl.isDefault,
    version: tpl.version,
    matched: { subject: tpl.subject, ageBucket: tpl.ageBucket },
  });

  const ctrl = new AbortController();
  const timer = setTimeout(() => {
    console.error('[deepseek] TIMEOUT after 12s');
    ctrl.abort();
  }, 12_000);
  const startedAt = Date.now();
  try {
    const res = await fetch(DEEPSEEK_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.DEEPSEEK_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: DEEPSEEK_MODEL,
        messages: [
          { role: 'system', content: _systemForApi },
          { role: 'user', content: userPrompt },
        ],
        // 张策 PM 第 32 轮（NG: DeepSeek finish_reason='length' 被截断）：
        // max_tokens 800 → 2000 防截断；temperature 0.7 → 0.5 降随机性减自我对话
        temperature: 0.5,
        response_format: { type: 'json_object' },
        max_tokens: 2000,
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.error('[deepseek] FAIL:', { status: res.status, body: errText?.slice(0, 500), errorMsg: res.statusText });
      // v1.4.18 沈喆（DeepSeek→AI 通用化）：throw 的 error message 会到前端给用户看，统一改 "AI"；console.error 内部日志 [deepseek] 保留
      throw Object.assign(new Error(`AI HTTP ${res.status}: ${errText.slice(0, 200)}`), { status: 502 });
    }
    const data = await res.json();
    // 张策 PM 2026-05-24 第 11 轮：加超详细日志，让 NG 截图能看到 DeepSeek 真返回什么
    console.log('[deepseek] raw response keys:', Object.keys(data || {}));
    console.log('[deepseek] raw response (first 2000 chars):', JSON.stringify(data).slice(0, 2000));
    let raw = data?.choices?.[0]?.message?.content;
    if (!raw) {
      // 尝试思考模式的 reasoning_content 字段（v4-pro 可能放这里）
      const reasoningContent = data?.choices?.[0]?.message?.reasoning_content;
      if (reasoningContent) {
        console.warn('[deepseek] fallback to reasoning_content');
        raw = reasoningContent;
      }
    }
    if (!raw) {
      console.error('[deepseek] FAIL: empty content. Full data:', JSON.stringify(data).slice(0, 1000));
      // error 字段（API 报错）
      const apiError = data?.error?.message || data?.message;
      if (apiError) {
        throw Object.assign(new Error(`AI API 错误：${apiError}`), { status: 502 });
      }
      throw Object.assign(new Error(`AI 返回结构异常（content 为空）。Top keys: ${Object.keys(data || {}).join(',')}`), { status: 502 });
    }

    // === 解析容错 ===
    // 1) 直接 JSON.parse；失败 → 2) markdown code block 提取；失败 → 3) 抛
    let content = null;
    if (typeof raw === 'object') {
      content = raw;
    } else {
      try { content = JSON.parse(raw); }
      catch (e1) {
        content = extractJsonFromMarkdown(raw);
        if (!content) {
          console.error('[deepseek] FAIL: JSON parse + markdown fallback both failed', { rawPreview: String(raw).slice(0, 300) });
          throw Object.assign(new Error('AI 返回 JSON 解析失败'), { status: 502 });
        }
        console.warn('[deepseek] WARN: extracted JSON from markdown fence (model violated json_object contract)');
      }
    }

    // question 必须有
    if (typeof content.question !== 'string' || !content.question.trim()) {
      console.error('[deepseek] FAIL: invalid question field', { question: content.question });
      throw Object.assign(new Error('AI 返回 question 字段非法'), { status: 502 });
    }

    // choices 容错：非数组 → 抛；少于 4 → 补 X/Y/Z；多于 4 → 截断
    let choices = Array.isArray(content.choices) ? content.choices.map(c => String(c)) : null;
    if (!choices || choices.length === 0) {
      console.error('[deepseek] FAIL: invalid choices field', { choices: content.choices });
      throw Object.assign(new Error('AI 返回 choices 字段非法'), { status: 502 });
    }
    if (choices.length > 4) {
      console.warn('[deepseek] WARN: choices > 4, truncate to 4', { original: choices.length });
      choices = choices.slice(0, 4);
    }
    if (choices.length < 4) {
      // 沈喆 v1.3.49 P1（柯林 audit 建议）：兜底字母 X/Y/Z 改中文（避免英文混入非英语学科）
      console.warn('[deepseek] WARN: choices < 4, padding placeholders', { original: choices.length });
      const filler = ['（选项缺失·甲）', '（选项缺失·乙）', '（选项缺失·丙）'];
      while (choices.length < 4) choices.push(filler[choices.length - 1] || '（选项缺失）');
    }

    // answer 容错（normalizeAnswerLetter 处理大小写 / 选项内容映射）
    const ans = normalizeAnswerLetter(content.answer, choices);
    if (!ans) {
      console.error('[deepseek] FAIL: cannot normalize answer to A/B/C/D', { answer: content.answer, choices });
      throw Object.assign(new Error(`AI 返回 answer 无法识别：${content.answer}`), { status: 502 });
    }
    if (String(content.answer || '').trim().toUpperCase() !== ans) {
      console.warn('[deepseek] WARN: answer normalized', { original: content.answer, normalized: ans });
    }

    // === v1.4.7 沈喆：SUBJECT_HINTS 后置校验 ===
    // 防"出英语却给数学"污染天梯表 — DeepSeek 偶尔串档（如英语 prompt 给出小明苹果），
    // 现在落库前用 index.mjs:193 同一份 SUBJECT_HINTS 嗅探题面，
    // 若题面强匹配其它学科则 throw DEEPSEEK_SUBJECT_MISMATCH 让上层 /next 在硬上限内 retry。
    // 注意：bumpDailyCounter 仍要计数（DeepSeek 已真消耗 token）但 throw 前先算，避免免费 retry 烧钱漏洞。
    //
    // 上层 retry 上限：knowledge-ladder /next 默认 MAX_DEEPSEEK_RETRIES=1，
    // 本错误码追加最多 1 次额外 attempt（共 2 次），无限循环风险已闭环。
    const __SUBJECT_HINTS_VALIDATE = {
      math: /计算[：:]|小明.*苹果|糖果|平均分给|长方形|正方形|周长|面积是多少|分数|小数|百分比|方程|×|÷/,
      chinese: /古诗|拼音|偏旁|笔画|多音字|成语|近义词|反义词|文言|诗句|对偶|课文|句子.*意思|《[^》]+》/,
      english: /[A-Za-z]{5,}\s+[A-Za-z]{3,}|单词的.*意思|please|in english|translate|complete the sentence/i,
      science: /光合|蒸发|凝固|细胞|器官|化学.*反应|物理.*现象|磁性|电流|能量守恒|沸点|熔点/,
      logic: /推理|前提.*结论|演绎|归纳|矛盾|序列.*下一项|因果关系|条件.*则/,
      history: /朝代|公元前|皇帝|王朝|.*世纪发生|起义|变法|条约|战国|秦汉|唐宋元明清/,
      geography: /大洲|海洋|气候带|经度|纬度|首都|地形|山脉|河流|平原|盆地|沙漠|高原/,
    };
    // v1.7.2 陆衡：嗅探基准用 baseEff（细分学科映射到的 base 7 引擎）。
    //   例：physics→base science，物理题面会命中 science 正则，必须按 base 排除，否则误判 mismatch。
    const __qText = String(content.question || '');
    const __mismatch = Object.entries(__SUBJECT_HINTS_VALIDATE)
      .filter(([s]) => s !== baseEff)
      .find(([_, re]) => re.test(__qText));
    if (__mismatch) {
      console.warn(`[deepseek] SUBJECT_MISMATCH: request=${subject}(base=${baseEff}) but question text looks like ${__mismatch[0]}: "${__qText.slice(0, 80)}"`);
      // 仍要 bump 计数（token 已花），再 throw 让上层 retry / 拒绝
      const tickResMismatch = await bumpDailyCounter();
      throw Object.assign(
        new Error(`AI 返回题目学科不符（请求 ${subject}，疑似 ${__mismatch[0]}）`),
        { status: 502, code: 'DEEPSEEK_SUBJECT_MISMATCH', quotaUsed: tickResMismatch.dailyCallCount } // code 保留 DEEPSEEK_* 不动避免前后端契约破坏
      );
    }

    // 成功 → 计数 + 日志
    const tickRes = await bumpDailyCounter();
    const out = {
      question: String(content.question).trim(),
      choices,
      answer: ans,
      explanation: String(content.explanation || '').trim(),
    };
    console.log('[deepseek] response OK:', {
      questionPreview: out.question.slice(0, 50),
      tokenUsage: data.usage,
      latencyMs: Date.now() - startedAt,
      quotaUsed: tickRes.dailyCallCount,
      quotaRemaining: tickRes.remaining,
    });
    return out;
  } catch (err) {
    // AbortError 单独标
    if (err?.name === 'AbortError') {
      // v1.4.6 沈喆（全员 debug）：提示文案与 setTimeout(12_000) 对齐，原 "20s" 是早期默认值残留
      throw Object.assign(new Error('AI 请求超时（12s）'), { status: 504 });
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

// ====== 装备抽奖 ======
function rollRarity() {
  const roll = Math.random() * 100;
  for (const tier of RARITY_TABLE) {
    if (roll < tier.threshold) return tier;
  }
  return RARITY_TABLE[0];
}
function distributeStats(total) {
  // 把 total 随机分配到 6 个 stat 上，整数，每项 ≥0
  const buckets = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < total; i++) {
    buckets[Math.floor(Math.random() * 6)]++;
  }
  const out = {};
  STAT_KEYS.forEach((k, i) => { out[k] = buckets[i]; });
  return out;
}
function randomEquipmentSlot() {
  return EQUIPMENT_SLOTS_LOCAL[Math.floor(Math.random() * EQUIPMENT_SLOTS_LOCAL.length)];
}
function slotChineseName(slot) {
  const map = {
    helmet: '头盔', armor: '铠甲', greaves: '护胫', boots: '战靴', gloves: '战手',
    pauldrons: '肩甲', necklace: '项链', ring: '戒指', mask: '面具',
  };
  return map[slot] || slot;
}
function rollEquipmentReward() {
  const tier = rollRarity();
  const slot = randomEquipmentSlot();
  const baseStats = distributeStats(tier.statTotal);
  const id = `eq-kl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    id,
    templateId: null,
    name: `${tier.displayName}${slotChineseName(slot)}`,
    slot,
    rarity: tier.rarity,
    baseStats,
    attachedToPetId: null,
    acquiredAt: new Date().toISOString(),
    source: 'knowledge-ladder',
  };
}

// ====== 服务端真值脱敏：对外不暴露 answer / explanation ======
// 字段双发（沈喆 2026-05-24 修 v1.3.0 bug）：
//   - 前端 app.js renderKnowledgeLadderQuestion 用 q.prompt / q.knowledgePoint
//   - 后端原本只发 q.question / 无 knowledgePoint
//   - 兼容做法：双发 prompt+question，并把 subject 作为 knowledgePoint fallback
function publicQuestion(q) {
  if (!q) return null;
  const choices = [...(q.choices || [])];
  // v1.3.51 沈喆：fingerprint + answerToken 三件套
  const fingerprint = computeQuestionFingerprint(q.question, choices);
  const answerToken = computeAnswerToken(q.id, fingerprint, q.answer);
  return {
    id: q.id,
    question: q.question,
    prompt: q.question,                              // alias for frontend (柯林 app.js)
    knowledgePoint: q.knowledgePoint || q.subject,   // fallback to subject
    choices,
    subject: q.subject,
    grade: q.grade,
    difficulty: q.difficulty,
    // v1.3.51：前端拿了直接回传，/answer 三道防线用
    fingerprint,
    answerToken,
  };
}

// ============================================================
// v1.3.51 沈喆：fingerprint + answerToken 多维度 verify 设计
// ============================================================
//
// 设计目的（NG push back 设计治本）：
//   /answer 不再只依赖 id 查 MySQL。前端拿到完整 { id, fingerprint, answerToken }，
//   回答时 3 件套一起发回，后端三道防线 verify：
//     防线 1：id 命中 MySQL/JSON → 直接对比 q.answer 与 choice
//     防线 2：id 不命中 → 用 fingerprint 反查 MySQL question_norm 匹配 → 命中再 verify
//     防线 3：fingerprint 也不命中 → HMAC 验 answerToken → 验签通过即判对错（stateless）
//
// 安全 / 隐私：
//   - answerToken 是 HMAC-SHA256（不可逆），用 SESSION_SECRET 当 key，第三方拿不到无法伪造
//   - fingerprint 是 sha256(normalize(question + choices))，公开发出来也无所谓（不是 answer）
//   - 前端只能把 server 之前发的 token 原样回传，无法自己造一个判对的 token
//
// 兼容性：
//   - 旧前端只发 { questionId, choice } → 服务端只能走防线 1，行为与 v1.3.50 完全一致
//   - 新前端 + 老题（fingerprint 列还没回填）也照走防线 1 → 不破坏现有流程

function normalizeForFingerprint(text) {
  return String(text == null ? '' : text)
    .replace(/\s+/g, '')        // 去所有空白
    .replace(/[　]/g, '')   // 全角空格
    .toLowerCase();
}

export function computeQuestionFingerprint(question, choices) {
  const q = normalizeForFingerprint(question);
  const cs = Array.isArray(choices)
    ? choices.map(normalizeForFingerprint).join('|')
    : '';
  return createHash('sha256').update(`${q}::${cs}`).digest('hex').slice(0, 16);
}

function getSessionSecret() {
  // 与 server/index.mjs line 902 一致；线上必须真值，dev fallback 弱 key（仅防低级 bug，不防对手）
  return process.env.SESSION_SECRET || process.env.PET_PARADISE_SESSION_SECRET || 'change-me-for-local-dev';
}

export function computeAnswerToken(id, fingerprint, correctAnswer) {
  const secret = getSessionSecret();
  const payload = `${String(id || '')}:${String(fingerprint || '')}:${String(correctAnswer || '').toUpperCase()}`;
  return createHmac('sha256', secret).update(payload).digest('hex').slice(0, 32);
}

// 试 4 个候选答案，匹配 token → 返回字母；都不匹配 → null
// 用法：用户提交时只发 token + choice，后端用 4 个字母分别算 HMAC 找出 "真值是哪个字母"
//      命中即可对比 choice 判对错。
export function recoverAnswerLetterFromToken({ id, fingerprint, answerToken }) {
  if (!id || !fingerprint || !answerToken) return null;
  for (const letter of ['A', 'B', 'C', 'D']) {
    if (computeAnswerToken(id, fingerprint, letter) === answerToken) return letter;
  }
  return null;
}

// ============================================================
// v1.3.51 沈喆：DEFAULT_PROMPT_TEMPLATES — admin 编辑前的种子值
// 内容从原硬编码 systemPrompt / userPrompt 提取，按 {{var}} 模板化。
// fetchDeepSeekQuestion 启动时调 seedPromptDefaults(db, DEFAULT_PROMPT_TEMPLATES) 灌入。
//
// v1.3.54 沈喆+陆衡：本常量降级为"最后兜底"（文件不在 / 文件损坏时用）。
// 真正运行时优先级：
//   1) db.promptTemplates（admin 改过的） → 由 resolveLadderPromptTemplate 取
//   2) 文件 server/data/prompts/knowledge-ladder.json → 由 getDefaultPromptTemplates() 取
//   3) HARDCODED_DEFAULT_PROMPT_TEMPLATES（本常量）→ 最后兜底
// ============================================================
// v1.5.3 沈喆（NG 题库扩充）：强化避重 + 6 学科多元化
// 关键改动：
// 1) 系统部分加"避重铁律"4 条 + "6 学科多元化要求"段
// 2) template 加 knowledgePoint 示例（含 6 学科典型路径）+ "上次同 subject 已出题面" 标题
// 3) explicit 列出 6 学科 subjects，禁止跨学科漂移（math 不能塞历史人物题）
export const HARDCODED_DEFAULT_PROMPT_TEMPLATES = [
  {
    scenario: 'knowledge-ladder',
    subject: null,
    ageBucket: null,
    description: '知识天梯默认 prompt（所有学科 + 全年龄段兜底）。admin 可按 (subject, ageBucket) 派生更细的版本。v1.5.3 沈喆（NG 题库扩充）强化：避重 + 多元化 6 学科。',
    systemPart: `你是一个教育题库 AI，按"用户实际年龄+年级"生成四选一选择题。

【严格出题流程】（违反任何一条作废）：
1. 先在脑中算出正确答案（数学题真算 / 文科题查事实）
2. 把正确答案放入 choices 数组的某一位（A/B/C/D 任意位置）
3. 编 3 个有迷惑性但**确实错**的干扰项填满 4 个选项
4. answer 字段必须是正确选项的字母（A/B/C/D）
5. **如果你算不出 / 不确定，重新换一道更简单的题，绝对不要硬出**

【返回格式】严格返回 JSON，不要 markdown、不要 \`\`\`、不要前后文字：
{"question":"题面","choices":["选项1","选项2","选项3","选项4"],"answer":"A","explanation":"解析≤50字","knowledgePoint":"subject.chapter.point","difficulty":3}

【字段约束】：
- question: string（≤200 字，中文）
- choices: string[]（恰好 4 个，不要 A./B. 前缀）
- answer: 'A'|'B'|'C'|'D'（必须真正等于 choices 中正确那一位）
- explanation: string（**≤50 字简洁解析**，禁止自我对话/反复修正/"我算错了"等内心独白）
- knowledgePoint: 如 "math.calculus.derivative"、"chinese.poem.tang"、"history.modern.may4"、"geography.climate.monsoon"
- difficulty: 1-5

【避重铁律 - 绝对不可违反】（v1.5.3 沈喆强化）：
1. 同一学生**连续 2 题禁止相同 knowledgePoint**（必须换章节甚至换子学科）
2. 同一学生**连续 3 题禁止相同场景模板**（场景=题面的具体情境，如"切线方程""鸡兔同笼""元素周期表""句型转换"等）
3. **绝对禁止**反复出"f(x)=x³-3x+1 切线""鸡兔同笼""H₂+O₂"这类烂大街题
4. 出题前先在脑里想"这道题我会不会很多人都见过？"如果是，立刻换冷门角度

【6 学科多元化要求】（v1.5.3 沈喆强化）：
本系统覆盖 6 学科：math（数学）/ chinese（语文）/ english（英语）/ science（科学/理化生）/ history（历史）/ geography（地理）。
- 当 user 请求的 subject 是哪个，就必须严格在该学科范围内，**禁止跨学科漂移**
  · 例：subject=math 不能出"鸦片战争是哪年"（那是 history）
  · 例：subject=english 不能出"圆面积公式"（那是 math）
  · 例：subject=history 不能出"光的反射定律"（那是 science）
- 同一学科内必须真覆盖**所有 chapter**：
  · 数学：代数 / 几何 / 概率 / 统计 / 方程 / 函数 / 三角 / 微积分（按学段）轮换
  · 语文：拼音 / 字词 / 古诗 / 文言 / 阅读 / 修辞 / 病句 / 作文 轮换
  · 英语：语法 / 词汇 / 句型 / 时态 / 阅读 / 完形 / 翻译 轮换
  · 科学：物理 / 化学 / 生物 / 地学（按学段）轮换
  · 历史：中国古代 / 中国近现代 / 世界古代 / 世界近现代 / 文化史 轮换
  · 地理：自然地理 / 人文地理 / 区域地理 / 中国地理 / 世界地理 轮换

【绝对禁止】：
- 在 JSON 前加 \`\`\`json
- 选项带 "A. " 前缀
- answer 是选项内容字符串而不是字母
- explanation 超过 80 字或包含自我修正语
- 出"我算不出来"的题
- 跨学科漂移（math 题里塞历史 / english 题里塞数学）
- 连续 2 题 knowledgePoint 相同`,
    template: `用户档案：年龄 {{age}} 岁 / {{gradeLabel}} / 学段：{{stage}}。
请按这个**真实学段**出 1 道 {{subject}} 学科的四选一题，难度 {{difficulty}}/5（1 最易 5 最难）。

【关键约束】
- 题目深度必须真正匹配 {{age}} 岁 {{gradeLabel}} 的认知和课程范围
- 不要降级到小学也不要拔高到研究生
- {{ageHint}}
- **必须严格在 {{subject}} 学科内出题**，禁止跨学科漂移（如 math 必须真考数学，不能塞历史人物题）
- **knowledgePoint 必填**：按 "subject.chapter.point" 格式细分（例：math.algebra.quadratic / chinese.poetry.tang / english.grammar.tense / science.physics.mechanics / history.modern.may4 / geography.climate.monsoon），便于以后按知识点检索 + 避重

【避重强化 - 上次同 subject 已出题面】
{{avoidBlock}}
- 上面列出的题面，**任何相似题（同 knowledgePoint / 同场景 / 仅换数字换主语）都视为重复，必须换完全不同的知识点重出**
- 即便用户连续 5 次问 {{subject}}，也要 5 次都不同 chapter（按上文 6 学科 chapter 列表轮换）
{{wrongBlock}}

【返回 JSON 示例】（严格按此格式）：
{"question":"题面...","choices":["选项1","选项2","选项3","选项4"],"answer":"A","explanation":"解析...","knowledgePoint":"{{subject}}.uncategorized","difficulty":{{difficulty}}}

现在请按 {{age}} 岁 {{gradeLabel}} {{subject}} 出**与上面任何一题都不同 knowledgePoint 不同场景**的 JSON 题{{avoidReminder}}：`,
  },
];

// v1.3.54 启动时一次性加载文件（缓存在模块内存）
// 失败 → null，下游 getDefaultPromptTemplates 回 hardcoded
let _filePromptTemplatesCache = readPromptTemplatesFromFile();
if (_filePromptTemplatesCache && _filePromptTemplatesCache.length) {
  console.log(`[prompt-templates] loaded ${_filePromptTemplatesCache.length} templates from file ${PROMPT_FILE_RELATIVE_KNOWLEDGE_LADDER}`);
}

// 公开 API：取"种子默认"，优先文件 → 兜底硬编码
// 供 admin-extra.mjs GET self-heal seed / POST reset endpoint / ensurePromptDefaultsSeeded 用
export function getDefaultPromptTemplates() {
  if (Array.isArray(_filePromptTemplatesCache) && _filePromptTemplatesCache.length) {
    return _filePromptTemplatesCache;
  }
  return HARDCODED_DEFAULT_PROMPT_TEMPLATES;
}

// 向后兼容：保留 DEFAULT_PROMPT_TEMPLATES export（admin-extra.mjs 1692/1762 行已引用）
// 现在改为 getter — 每次访问都过 getDefaultPromptTemplates，保证文件改了无需重启即生效
export const DEFAULT_PROMPT_TEMPLATES = new Proxy([], {
  get(_t, prop) {
    const arr = getDefaultPromptTemplates();
    const v = arr[prop];
    return typeof v === 'function' ? v.bind(arr) : v;
  },
  has(_t, prop) { return prop in getDefaultPromptTemplates(); },
  ownKeys() { return Reflect.ownKeys(getDefaultPromptTemplates()); },
  getOwnPropertyDescriptor(_t, prop) {
    return Object.getOwnPropertyDescriptor(getDefaultPromptTemplates(), prop);
  },
});

// 强制重读文件（admin PATCH 写回后可调，让其它进程下次 getDefaultPromptTemplates 拿到新内容）
export function reloadPromptTemplatesFromFile() {
  const fresh = readPromptTemplatesFromFile();
  if (fresh) {
    _filePromptTemplatesCache = fresh;
    return true;
  }
  return false;
}

// 模块级 flag：seed 只跑一次，避免每次 /next 都跑
let _promptDefaultsSeeded = false;
async function ensurePromptDefaultsSeeded(deps) {
  if (_promptDefaultsSeeded) return;
  if (!deps || typeof deps.mutateDb !== 'function') return;
  try {
    await deps.mutateDb(async db => {
      const inserted = seedPromptDefaults(db, getDefaultPromptTemplates());
      if (inserted > 0) {
        console.log(`[prompt-templates] seeded ${inserted} default templates into db.promptTemplates (source: ${_filePromptTemplatesCache?.length ? 'file' : 'hardcoded'})`);
      }
    });
    _promptDefaultsSeeded = true;
  } catch (e) {
    console.warn('[prompt-templates] seed failed (non-fatal):', e.message);
  }
}

// 模块级 deps holder — registerKnowledgeLadderRoutes 写入，fetchDeepSeekQuestion 读取
// （fetchDeepSeekQuestion 也被 admin /test endpoint 直接调用，避免再绕一层 callback）
let _moduleDeps = null;
function setModuleDeps(deps) { _moduleDeps = deps; }

// 拿 prompt 模板：v1.3.54 三层兜底
//   1) db.promptTemplates（admin 改过的）
//   2) 文件 server/data/prompts/knowledge-ladder.json（getDefaultPromptTemplates / 文件 cache）
//   3) HARDCODED_DEFAULT_PROMPT_TEMPLATES（文件丢失/损坏时）
async function resolveLadderPromptTemplate({ subject, ageBucket }) {
  if (_moduleDeps && typeof _moduleDeps.loadDb === 'function') {
    try {
      const db = await _moduleDeps.loadDb();
      const hit = pickPromptTemplate(db, {
        scenario: 'knowledge-ladder',
        subject,
        ageBucket,
      });
      if (hit) {
        // v1.3.53 沈喆（NG 强调）：暴露走的是 db 模板（admin 可改）
        console.log(`[prompt-template] resolved from db id=${hit.id} scenario=knowledge-ladder subject=${hit.subject || 'null'} ageBucket=${hit.ageBucket || 'null'} version=${hit.version || 1} isDefault=${!!hit.isDefault}`);
        return hit;
      }
      console.warn(`[prompt-template] db miss for scenario=knowledge-ladder subject=${subject} ageBucket=${ageBucket} → fallback to FILE`);
    } catch (e) {
      console.warn('[prompt-templates] resolve failed, fallback to file/hardcoded:', e.message);
    }
  } else {
    console.warn('[prompt-template] _moduleDeps not set → fallback to FILE (启动顺序问题，应该已经 setModuleDeps)');
  }
  // 第二层：文件
  if (Array.isArray(_filePromptTemplatesCache) && _filePromptTemplatesCache.length) {
    const fileHit = _filePromptTemplatesCache.find(d =>
      d.scenario === 'knowledge-ladder' && (d.subject || null) == (subject || null) && (d.ageBucket || null) == (ageBucket || null)
    ) || _filePromptTemplatesCache.find(d =>
      d.scenario === 'knowledge-ladder' && d.subject == null && d.ageBucket == null
    );
    if (fileHit) {
      console.log(`[prompt-template] resolved from FILE id=${fileHit.id || 'unknown'} scenario=knowledge-ladder source=${PROMPT_FILE_RELATIVE_KNOWLEDGE_LADDER}`);
      return fileHit;
    }
  }
  // 第三层：兜底硬编码
  const def = HARDCODED_DEFAULT_PROMPT_TEMPLATES.find(d =>
    d.scenario === 'knowledge-ladder' && d.subject == null && d.ageBucket == null
  );
  if (def) {
    console.log(`[prompt-template] using HARDCODED fallback scenario=knowledge-ladder subject=null ageBucket=null (file 也丢了 / 启动尚未 setModuleDeps)`);
  }
  return def || null;
}

// ====== 路由注册 ======
export function registerKnowledgeLadderRoutes(app, deps) {
  if (!app || !deps?.requireAuth || !deps?.loadDb || !deps?.mutateDb) {
    throw new Error('registerKnowledgeLadderRoutes: missing deps {requireAuth, loadDb, mutateDb}');
  }
  const { requireAuth, requireAdmin, loadDb, mutateDb } = deps;

  // v1.3.51 沈喆：模块级 deps 注入（fetchDeepSeekQuestion 读 db 拿 prompt 模板用）+ seed defaults
  setModuleDeps({ loadDb, mutateDb });
  ensurePromptDefaultsSeeded({ loadDb, mutateDb }).catch(e => console.warn('[prompt-templates] seed kickoff failed:', e.message));

  // 1.1 GET /api/knowledge-ladder/status — 周六开放状态 + 用户进度
  // v1.4 B 方案：返回 bySubject 7 海岸独立进度；保留 currentProgress/totalQuestions 兼容旧前端
  app.get('/api/knowledge-ladder/status', requireAuth, async (req, res, next) => {
    try {
      const now = new Date();
      const isOpen = isLadderOpen(now);
      // 张策 PM 第 27 轮 hotfix（v1.4 B 方案迁移）：
      // /status 要写回 bySubject 初始化结果（老用户首次访问），所以走 mutateDb 保证持久化迁移
      const out = await mutateDb(async db => {
        const user = db.users.find(u => u.id === req.session.userId);
        if (!user) throw Object.assign(new Error('用户不存在'), { status: 404 });
        const p = normalizeKnowledgeLadder(user, now);
        const todayAnswered = Number(p.todayAnswered || 0);
        const totalAnswered = Number(p.totalAnswered || 0);
        const tier = getUserTier(user);
        const dailyLimit = getUserDailyLimit(user);

        // v1.7.2 陆衡（学科细分 B 方案）：海岸列表按用户真实年级动态生成（小学不出现物理化学）。
        // grade 取 user.profile.grade（1-16），缺失按年龄推算回落，再不济按小学。
        const userGrade = Math.max(1, Math.min(16, Number(user.profile?.grade) || Math.max(1, getUserAge(user) - 7)));
        const gradeSubjects = subjectsForGrade(userGrade); // [{key,label,base}]
        const stage = taxonomyGradeStage(userGrade);

        // bySubject 公开化（只暴露 5 个字段，不要泄漏 todayDateKey 等内部状态）。
        // v1.7.2：按该年级开放的学科枚举（动态），不再写死 7 个；新学科桶懒建。
        const bySubject = {};
        const coasts = [];
        let aggregateProgress = 0;
        for (const sd of gradeSubjects) {
          const s = sd.key;
          const b = (p.bySubject[s] && typeof p.bySubject[s] === 'object') ? p.bySubject[s] : emptySubjectBucket();
          bySubject[s] = {
            progress: Number(b.progress || 0),
            total: PER_SUBJECT_TOTAL,
            todayAnswered: Number(b.todayAnswered || 0),
            dropCounter: Number(b.dropCounter || 0),
            correctCount: Number(b.correctCount || 0),
          };
          aggregateProgress += bySubject[s].progress;
          coasts.push({ key: s, label: sd.label });
        }
        return {
          isOpen,
          nextOpenAt: isOpen ? null : nextSaturdayBeijingISO(now),
          currentSession: isOpen ? { dateKey: beijingDateKey(now) } : null,
          tier,
          dailyLimit,
          dailyUsed: todayAnswered,
          // v1.7.2 陆衡：年级 + 学段 + 该年级开放学科海岸（前端镜像用 coasts 渲染海岸 tab）
          grade: userGrade,
          stage,
          coasts, // [{key,label}] 按年级排序，前端按此渲染海岸列表
          // 旧前端兼容：currentProgress = 当前年级开放海岸 progress 累加；totalQuestions = 海岸数 × 50
          currentProgress: aggregateProgress,
          totalQuestions: coasts.length * PER_SUBJECT_TOTAL,
          bySubject,
          // v1.3.41 张策 PM hotfix（NG"我的记录还没挑战记录"根因：原 v1.3.1 hardcode 占位 []）：
          // 改读 progress.history（由 /answer 写入），返回最近 30 条倒序展示。
          history: Array.isArray(p.history) ? p.history.slice(-30).reverse() : [],
          // 沈喆兼容字段保留
          userProgress: {
            totalAnswered,
            correctAnswered: Number(p.correctAnswered || 0),
            todayAnswered,
            dailyLimit,
            tier,
            nextRewardAt: EQUIPMENT_DROP_INTERVAL - (totalAnswered % EQUIPMENT_DROP_INTERVAL),
          },
        };
      });
      res.json(out);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // 1.2 POST /api/knowledge-ladder/next — 抽下一题（必要时调 DeepSeek）
  // body: { subject (required), difficulty? }
  // v1.7.2 陆衡（学科细分 B 方案）：subject 必填，必须对用户「真实年级」开放（subject-taxonomy 越级校验），
  //   不开放 → 403 SUBJECT_NOT_ALLOWED_FOR_GRADE；老前端的基础 7 学科 key 永远放行（向后兼容）。
  app.post('/api/knowledge-ladder/next', requireAuth, async (req, res, next) => {
    try {
      if (!isLadderOpen()) {
        return res.status(403).json({ error: '知识天梯每周六开放', code: 'LADDER_CLOSED' });
      }
      const rawSubject = req.body?.subject;
      if (!rawSubject) {
        return res.status(400).json({
          error: 'subject required',
          code: 'SUBJECT_INVALID',
          received: null,
        });
      }
      const subject = String(rawSubject);
      const difficulty = Math.max(1, Math.min(5, Number(req.body?.difficulty) || 2));

      // 先看缓存
      const db = await loadDb();
      const user = db.users.find(u => u.id === req.session.userId);
      if (!user) return res.status(404).json({ error: '用户不存在' });

      // 沈喆 2026-05-24 v1.3.1：age 权威字段 user.profile.age；grade 留作 fallback。
      const age = getUserAge(user);
      // v1.7.2 陆衡：realGrade 是用户档案真实年级（1-16），用于「越级校验 + DeepSeek prompt 年级 label」。
      //   初一(grade7) ≠ 高一(grade10)，难度按真实年级出。
      const realGrade = Math.max(1, Math.min(16, Number(user.profile?.grade) || Math.max(1, age - 7)));
      // v1.5 陆衡：出题难度上限按高中（grade 12）。用户档案可存 13-16（大学/硕博），但题库引擎/出题难度
      //   clamp 到 12（高中最难，大学暂无专门题库）。grade 仅用于题库引擎 minGrade 过滤与缓存匹配。
      const grade = Math.max(1, Math.min(12, realGrade));

      // v1.7.2 越级校验：subject 必须对 realGrade 开放。
      //   向后兼容：老前端可能发基础 7 学科 key（math/chinese/english/science/logic/history/geography），
      //   其中 science/logic/history/geography 在严格 taxonomy 里未必对该年级开放，
      //   故基础 7 学科一律放行（不破坏现有天梯），仅对「细分新学科」做越级拦截。
      if (!SUBJECTS.includes(subject) && !isSubjectAllowedForGrade(subject, realGrade)) {
        return res.status(403).json({
          error: `「${subjectLabelOf(subject)}」未对你的年级开放`,
          code: 'SUBJECT_NOT_ALLOWED_FOR_GRADE',
          subject,
          grade: realGrade,
          stage: taxonomyGradeStage(realGrade),
        });
      }
      // v1.7.2：出题用的 base 题库引擎（细分学科映射到现有 7 引擎之一），prompt 用真实 label。
      const baseSubject = subjectBaseOf(subject);
      const subjectLabel = subjectLabelOf(subject);

      // v1.7.2 NG 规格（2026-05-29 二次修正）：删除"每海岸 50 题终身封顶"。
      // 每日上限按会员档（免费 10 / v1 50 / v2 100 / v3 300），跨天自动重置。
      // **关键：所有海岸共享同一个每日总额**（学科已大幅扩充，若每海岸都给 V3 300 题会亏本）。
      // 用 progress.todayAnswered（全局，跨所有海岸累计），不是 bucket 单海岸计数。
      const progress = normalizeKnowledgeLadder(user);
      const bucket = progress.bySubject[subject] || emptySubjectBucket();

      const todayKey = beijingDateKey();
      const totalTodayAnswered = (progress.todayDateKey === todayKey) ? Number(progress.todayAnswered || 0) : 0;
      const tier = getUserTier(user);
      const dailyLimit = getUserDailyLimit(user);
      if (totalTodayAnswered >= dailyLimit) {
        return res.status(403).json({
          error: `今日已答 ${totalTodayAnswered} 题（所有海岸共享），达到${tier === 'free' ? '免费用户' : tier.toUpperCase() + ' 会员'}每日上限 ${dailyLimit} 题，明天再来或升级会员提升额度`,
          code: 'DAILY_LIMIT_REACHED',
          limit: dailyLimit,
          used: totalTodayAnswered,
          tier,
        });
      }

      const answered = new Set((user.knowledgeLadder?.answeredQuestionIds) || []);
      const bank = Array.isArray(db.knowledgeLadderQuestions) ? db.knowledgeLadderQuestions : [];
      // 沈喆 2026-05-24 v1.3.1：优先抽该用户未答过的题；按 subject + 年龄段 + difficulty 过滤。
      // 题库无 age 字段时按 grade 等效（age = 7 + grade）→ 同年龄段视为同段。
      const ageBucket = a => a <= 8 ? 0 : a <= 11 ? 1 : a <= 14 ? 2 : 3;
      const targetBucket = ageBucket(age);
      const cached = bank.find(q => !q.hidden
        && q.subject === subject
        && Number(q.difficulty) === difficulty
        && !answered.has(q.id)
        && (
          (Number(q.age) > 0 && ageBucket(Number(q.age)) === targetBucket) ||
          (!q.age && Number(q.grade) > 0 && ageBucket(7 + Number(q.grade)) === targetBucket)
        ));
      if (cached) {
        return res.json({ ...publicQuestion(cached), source: cached.source || 'cache' });
      }

      // 沈喆 v1.3.40：取该用户该 subject 最近 10 道题面，喂给 DeepSeek 当避重 context。
      // NG bug：v1.3.33 prompt 加了"禁重复"但没传 context，DeepSeek 不知道避哪些题。
      const answeredIds = Array.isArray(user.knowledgeLadder?.answeredQuestionIds)
        ? user.knowledgeLadder.answeredQuestionIds.slice(-50)  // 截后 50 条，避免 MySQL IN 太长
        : [];
      let recentQuestions = [];
      if (process.env.MYSQL_HOST) {
        try {
          recentQuestions = await withLadderMysqlConn(conn =>
            listRecentQuestionTextsLadderMysql(conn, {
              subject, userId: req.session.userId, answeredIds, limit: 10,
            })
          );
        } catch (e) {
          console.warn('[kl-recent] mysql lookup failed:', e.message);
        }
      }
      // JSON 模式 fallback：从 db.knowledgeLadderQuestions 按 answeredIds 反查题面
      if (recentQuestions.length === 0 && Array.isArray(db.knowledgeLadderQuestions)) {
        const lookup = new Map(db.knowledgeLadderQuestions.map(q => [q.id, q]));
        recentQuestions = answeredIds
          .slice().reverse()
          .map(id => lookup.get(id))
          .filter(q => q && q.subject === subject && !q.hidden)
          .slice(0, 10)
          .map(q => String(q.question || '').trim())
          .filter(Boolean);
      }
      console.log('[kl-next] recent avoid list:', { subject, count: recentQuestions.length });

      // NG 2026-06-03：取该用户该 subject 最近答错的 ≤3 道题，喂给 AI 针对薄弱知识点补全出题。
      // 按学科过滤（出题是该学科，错题也取该学科才有补全意义）；无匹配 → 空 → 不带补全块。
      const wrongBookAll = Array.isArray(user.learning?.wrongBook) ? user.learning.wrongBook : [];
      const recentWrong = wrongBookAll
        .filter(w => w && (w.subject === subject || w.subject === baseSubject))
        .slice(-3)
        .reverse()
        .map(w => ({ question: w.question, answer: w.answer, knowledgePoint: w.knowledgePoint }));
      console.log('[kl-next] recent wrong (补全知识点):', { subject, count: recentWrong.length });

      // 缓存不足 → 调 DeepSeek 出新题，并持久化到题库
      // 沈喆 v1.3.40：dedupe 命中 → 强制 retry max 3 次，每次把已命中的题面也加进避重列表
      // 张策 PM v1.3.41 hotfix（NG 一直加载中）：retry 改 1 次（DeepSeek 单次 12s + 1 次 retry = 24s worst case），
      // 而不是 3 次 ×20s = 60s。dedupe 命中已答 → 直接 fallback unanswered 库（不再死磕 DeepSeek）。
      const MAX_DEEPSEEK_RETRIES = 1;
      // v1.4.7 沈喆：DEEPSEEK_SUBJECT_MISMATCH 追加 1 次额外 attempt（共 2 次硬上限，绝不无限循环）
      const MAX_SUBJECT_MISMATCH_RETRIES = 1;
      let subjectMismatchAttempts = 0;
      let fresh = null;
      let newRecord = null;
      let dedupedFromMysql = false;
      let lastDupId = null;  // v1.3.50 张策 PM hotfix（NG"题目不存在或已下线"根因）：
      // v1.3.35 修过的 dedupe id 同步在 v1.3.40 加 retry 时回归 — continue 时 newRecord.id 没改成 dup.id，
      // 退出循环后 line 919 fallback 检测 `answeredIds.includes(newRecord.id)` 永远 false（newRecord.id 是 attempted），
      // 跳过 fallback → 直接把 attempted id 返给前端 → /answer MySQL 找不到 → "题目不存在"。
      // 修法：用 lastDupId 跟踪最近一次 dedupe 命中的真实 dup id，跨循环可用。
      let attemptedAvoid = recentQuestions.slice();
      let attempt = 0;

      while (attempt < MAX_DEEPSEEK_RETRIES) {
        attempt += 1;
        try {
          // v1.7.2 陆衡：传 subjectLabel（真实学科名）+ baseSubject（出题引擎），grade 用真实年级 realGrade。
          fresh = await fetchDeepSeekQuestion({ subject, subjectLabel, baseSubject, grade: realGrade, difficulty, age, recentQuestions: attemptedAvoid, recentWrong });
        } catch (err) {
          // v1.4.7 沈喆：SUBJECT_MISMATCH → 硬上限内 retry，不要 502 给用户
          if (err.code === 'DEEPSEEK_SUBJECT_MISMATCH' && subjectMismatchAttempts < MAX_SUBJECT_MISMATCH_RETRIES) {
            subjectMismatchAttempts += 1;
            console.warn(`[kl-next] subject mismatch retry ${subjectMismatchAttempts}/${MAX_SUBJECT_MISMATCH_RETRIES} for subject=${subject}`);
            // 不消耗 attempt 配额（这是质量重试，不是 dedupe 重试），且把"出错的"语义提示加到 avoid 里
            attemptedAvoid.push(`【上次出题学科错误，请严格出 ${subjectLabel} 学科题目】`);
            attempt -= 1; // 抵消本轮 attempt 自增，硬上限靠 subjectMismatchAttempts 闭环
            continue;
          }
          const status = err.status || 502;
          // v1.4.18 沈喆（DeepSeek→AI 通用化）：error 字符串给前端 toast，code 字段保留 DEEPSEEK_* 不破坏前端 switch
          return res.status(status).json({ error: `AI 出题失败：${err.message}`, code: err.code || 'DEEPSEEK_FAIL' });
        }
        newRecord = {
          id: `kl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          question: fresh.question,
          choices: fresh.choices,
          answer: fresh.answer,
          explanation: fresh.explanation || '',
          // v1.7.2 陆衡：subject 存细分 key（physics/...）；grade 存真实年级 realGrade；
          //   baseSubject 留作出题引擎溯源（admin 审核/检索用）。
          subject, grade: realGrade, difficulty, age, baseSubject,
          knowledgePoint: fresh.knowledgePoint || `${subject}.uncategorized`,
          source: fresh.stubMode ? 'stub' : 'deepseek',
          model: fresh.stubMode ? null : DEEPSEEK_MODEL,
          createdAt: new Date().toISOString(),
          // 沈喆 v1.3.49 P0 hotfix（AI 题审核闭环根因）：
          // 原 newRecord 不写 status → JSON 模式整个 db.knowledgeLadderQuestions 永远无 status，
          // admin-extra `q.status === 'pending'` filter 永远空集 → 审核 tab 看不到任何 DeepSeek 新题。
          // 写入 'pending'：让审核 tab 真展示；hidden=false 保持向后兼容（测试期不阻塞用户答题，
          // admin 主动拒绝才 hidden=true，与 admin-extra.mjs 注释 "缺省视为 approved" 语义一致）。
          status: 'pending',
        };

        // MySQL 双写 + dedupe 探测
        dedupedFromMysql = false;
        if (process.env.MYSQL_HOST) {
          try {
            const result = await withLadderMysqlConn(conn =>
              insertLadderMysql(conn, { ...newRecord, userId: req.session.userId })
            );
            if (result && result.deduped && result.id) {
              dedupedFromMysql = true;
              lastDupId = result.id;  // v1.3.50 PM hotfix：跨循环跟踪，line 919 fallback 用它而非 newRecord.id
              // 把刚命中的"重复"题面加入下一轮避重列表，让 DeepSeek 真换题
              if (newRecord.question && !attemptedAvoid.includes(newRecord.question)) {
                attemptedAvoid.push(newRecord.question);
              }
              // 已答过 → 必须 retry；未答过 → 接受 dup（仍是新内容给该用户）
              if (answeredIds.includes(result.id)) {
                console.log(`[kl-next] dedupe HIT for answered user (attempt ${attempt}/${MAX_DEEPSEEK_RETRIES}) → retry. dup.id=${result.id}`);
                continue; // 跳过本轮，retry
              }
              // dup 但用户没答过 → 接受，把 id 改成 dup
              console.log('[kl-mysql] dedupe redirect (user has not answered):', newRecord.id, '→', result.id);
              newRecord.id = result.id;
            } else {
              console.log('[kl-mysql] insert OK id=', newRecord.id);
            }
          } catch (mysqlErr) {
            console.error('[kl-mysql-dual-write] FAIL (JSON 已存，不阻塞):', mysqlErr.message);
          }
        }
        // 走到这里 = 新题 or dup 但用户没答过 → 跳出 retry 循环
        break;
      }

      // v1.3.50 PM hotfix（NG"题目不存在或已下线"根因）：
      // 原条件 `answeredIds.includes(newRecord.id)` 用 newRecord.id 但 retry continue 时 newRecord.id 没同步成 dup.id，
      // 导致检测永远 false → fallback 跳过 → 把 attempted id 返给前端 → /answer 找不到。
      // 改用 lastDupId 跨循环跟踪真实 dup id。
      if (dedupedFromMysql && lastDupId && answeredIds.includes(lastDupId) && process.env.MYSQL_HOST) {
        console.warn(`[kl-next] ${MAX_DEEPSEEK_RETRIES} retries all hit dedupe-already-answered (dup=${lastDupId}), fallback to unanswered bank`);
        try {
          const unanswered = await withLadderMysqlConn(conn =>
            findUnansweredLadderMysql(conn, { subject, answeredIds, difficulty })
          );
          if (unanswered) {
            console.log('[kl-next] fallback hit unanswered question:', unanswered.id);
            return res.json({ ...publicQuestion(unanswered), source: 'cache-fallback' });
          }
        } catch (e) {
          console.warn('[kl-next] fallback findUnansweredLadderMysql failed:', e.message);
        }
        // 兜底都没题 → 503 友好提示
        return res.status(503).json({
          error: '题库已掏空，请稍后再试或切换其他海岸',
          code: 'LADDER_BANK_EXHAUSTED',
          subject,
        });
      }
      // v1.3.50 第二道防线：dedupe 命中但用户未答 dup（fallback 不触发），但 newRecord.id 仍是 attempted；
      // 把 newRecord.id 强制对齐到 lastDupId（与 v1.3.35 dedupe id 同步语义一致），
      // 保证前端 /answer 提交的 id 与 MySQL 实际存在的 id 一致。
      if (dedupedFromMysql && lastDupId && newRecord && newRecord.id !== lastDupId) {
        console.log(`[kl-next] sync newRecord.id ${newRecord.id} → ${lastDupId} (dedupe redirect after retry exit)`);
        newRecord.id = lastDupId;
      }

      // JSON 模式入库（保留 v1.3.x 双轨：JSON store 始终写）
      await mutateDb(async db2 => {
        const bank2 = ensureLadderQuestionBank(db2);
        // 同 id 跳过（dedupe redirect 后 newRecord.id 可能已经是历史 id）
        if (bank2.some(q => q.id === newRecord.id)) return;
        bank2.push(newRecord);
        db2.audit = db2.audit || [];
        db2.audit.push({
          at: newRecord.createdAt, type: 'knowledge-ladder-question-created',
          userId: req.session.userId, questionId: newRecord.id, source: newRecord.source,
          subject, grade, difficulty, age,
        });
      });

      res.json({ ...publicQuestion(newRecord), source: newRecord.source });
    } catch (err) { next(err); }
  });

  // 1.3 POST /api/knowledge-ladder/answer — 提交答案
  // body: { questionId, choice, fingerprint?, answerToken? }   choice 'A'|'B'|'C'|'D'
  //
  // v1.3.51 沈喆（NG push back 设计治本）：3 道防线 verify
  //   1) id 命中 MySQL/JSON → 直接 verify
  //   2) id 没命中 → 按 fingerprint 反查（JSON 全表扫；MySQL 模式扫最近 N 条）→ 命中再 verify
  //   3) fingerprint 也没命中 → HMAC 验 answerToken → 通过即判对错（不写题库，仅写 audit）
  //   旧前端（不带 fp/token）→ 只走防线 1（v1.3.50 行为兼容）
  //
  // **任何动 retry / dedupe / id 同步代码必须配套测端到端 verify**（v1.3.22/35/50 教训）
  app.post('/api/knowledge-ladder/answer', requireAuth, async (req, res, next) => {
    try {
      if (!isLadderOpen()) {
        return res.status(403).json({ error: '知识天梯每周六开放', code: 'LADDER_CLOSED' });
      }
      // 张策 PM 2026-05-24 第 12 轮：加 server 端日志看真实 body
      console.log('[kl-answer] received body:', JSON.stringify(req.body));
      const questionId = String(req.body?.questionId || '').trim();
      const choice = String(req.body?.choice || '').trim().toUpperCase();
      const clientFingerprint = String(req.body?.fingerprint || '').trim() || null;
      const clientAnswerToken = String(req.body?.answerToken || '').trim() || null;
      if (!questionId || !['A', 'B', 'C', 'D'].includes(choice)) {
        console.error('[kl-answer] reject: questionId=', JSON.stringify(questionId), 'choice=', JSON.stringify(choice));
        return res.status(400).json({
          error: 'questionId / choice 必填且 choice ∈ {A,B,C,D}',
          received: { questionId, choice, bodyKeys: Object.keys(req.body || {}) }
        });
      }
      // === 防线 1：id 查 MySQL ===
      // 张策 PM 第 22 轮 hotfix（NG MySQL 模式报"题目不存在"）：
      // MySQL 模式下 db 不含 knowledgeLadderQuestions 字段，但 /next 已双写 MySQL knowledge_ladder_questions。
      let mysqlQuestion = null;
      let mysqlMod = null;
      if (process.env.MYSQL_HOST) {
        try {
          mysqlMod = await import('../store/knowledge-ladder-mysql.mjs');
          mysqlQuestion = await withLadderMysqlConn(conn => mysqlMod.findByIdLadderMysql ? mysqlMod.findByIdLadderMysql(conn, questionId) : null);
        } catch (e) { console.warn('[kl-answer] mysql id lookup failed:', e.message); }
      }

      // === v1.3.53 沈喆（柯林 P1）：__hidden 标记 → 410 GONE ===
      // findByIdLadderMysql 改成两阶段查后，hidden=1 / status='rejected' 题不再返 null，
      // 而是返 { __hidden: true, ... }。前端能区分"题不存在"vs"题被下架"。
      if (mysqlQuestion && mysqlQuestion.__hidden) {
        console.warn('[kl-answer] QUESTION_HIDDEN: id', questionId, 'hidden=', mysqlQuestion.hidden, 'status=', mysqlQuestion.status);
        return res.status(410).json({
          error: '这道题已被管理员下架',
          code: 'QUESTION_HIDDEN',
          questionId,
        });
      }

      // === 防线 2 准备（id 没命中 → 用 fingerprint 反查）===
      // 先在 /answer handler 外面尝试 fingerprint 反查 MySQL；JSON 模式 fallback 到 mutateDb 内
      let fingerprintMatchedFromMysql = null;
      let defense = 1; // 走到哪一道防线
      if (!mysqlQuestion && clientFingerprint && process.env.MYSQL_HOST && mysqlMod) {
        try {
          // 用现成的 list 接口扫最近一批，前端 fingerprint 命中即 hit
          // 注：knowledge_ladder_questions 没专门 fingerprint 列（v1.3.51 不动 schema，避免 ALTER 风险），
          // 这里按 (subject, question 归一化) 反查；choice 顺序作为防伪信号。
          // 优先级：用前端传的 fingerprint 作为唯一标识，扫最近 200 条（出题非高频，可接受）
          fingerprintMatchedFromMysql = await withLadderMysqlConn(async conn => {
            // 直接 SELECT 最近 200 条（hidden=0）逐条算 fp 比对
            const [rows] = await conn.execute(
              `SELECT id, subject, grade, age, difficulty, question, choices, answer, explanation, source, hidden
               FROM knowledge_ladder_questions
               WHERE hidden = 0
               ORDER BY created_at DESC, id DESC
               LIMIT 200`
            );
            for (const r of (rows || [])) {
              let chs = r.choices;
              if (typeof chs === 'string') { try { chs = JSON.parse(chs); } catch { chs = []; } }
              if (!Array.isArray(chs)) chs = [];
              const fp = computeQuestionFingerprint(r.question, chs);
              if (fp === clientFingerprint) {
                return {
                  id: r.id, subject: r.subject, grade: r.grade, age: r.age, difficulty: r.difficulty,
                  question: r.question, choices: chs, answer: r.answer, explanation: r.explanation || '',
                  source: r.source, hidden: !!r.hidden,
                };
              }
            }
            return null;
          });
          if (fingerprintMatchedFromMysql) {
            console.warn('[kl-answer] DEFENSE 2 HIT: id', questionId, '→ fingerprint', clientFingerprint, '→ mysql.id', fingerprintMatchedFromMysql.id);
            defense = 2;
          }
        } catch (e) { console.warn('[kl-answer] fingerprint mysql lookup failed:', e.message); }
      }

      const out = await mutateDb(async db => {
        const user = db.users.find(u => u.id === req.session.userId);
        if (!user) throw Object.assign(new Error('用户不存在'), { status: 404 });
        const bank = ensureLadderQuestionBank(db);
        // v1.3.53 沈喆（柯林 P1）：JSON 模式也要检测 hidden → 410 GONE
        // 否则 hidden 题在 JSON 模式下会静默 fall through 到 fingerprint/stateless 路径，
        // 用户答完仍然记进度 / 给经验 — 与 MySQL 模式 410 行为不一致。
        const jsonHiddenHit = bank.find(x => x && x.id === questionId && x.hidden);
        if (!mysqlQuestion && jsonHiddenHit) {
          console.warn('[kl-answer] QUESTION_HIDDEN (JSON): id', questionId);
          throw Object.assign(new Error('这道题已被管理员下架'), { status: 410, code: 'QUESTION_HIDDEN' });
        }
        // 防线 1：id 命中（mysql > json）
        let q = mysqlQuestion || bank.find(x => x.id === questionId && !x.hidden);
        if (!q && fingerprintMatchedFromMysql) {
          // 防线 2 (mysql 命中)
          q = fingerprintMatchedFromMysql;
        }
        // 防线 2 (JSON 模式)：id 没命中 → 在 JSON bank 中按 fingerprint 反查
        if (!q && clientFingerprint && Array.isArray(bank) && bank.length) {
          q = bank.find(x => {
            if (!x || x.hidden) return false;
            const fp = computeQuestionFingerprint(x.question, x.choices);
            return fp === clientFingerprint;
          }) || null;
          if (q) {
            console.warn('[kl-answer] DEFENSE 2 HIT (JSON): id', questionId, '→ fingerprint', clientFingerprint, '→ json.id', q.id);
            defense = 2;
          }
        }
        // 防线 3：fingerprint 也没命中 → HMAC 验 answerToken，stateless 判对错
        let stateless = false;
        if (!q && clientFingerprint && clientAnswerToken) {
          const recoveredLetter = recoverAnswerLetterFromToken({
            id: questionId,
            fingerprint: clientFingerprint,
            answerToken: clientAnswerToken,
          });
          if (recoveredLetter) {
            console.warn('[kl-answer] DEFENSE 3 HIT: stateless verify, recovered correctAnswer=', recoveredLetter, 'choice=', choice);
            // 构造一份伪 q（不写题库，仅用作下方判对错与字段聚合）
            q = {
              id: questionId,
              question: '（未找到题目记录，按 answerToken 验签判定）',
              choices: [],
              answer: recoveredLetter,
              explanation: '',
              subject: 'math', // 没题目主体也得给一个 SUBJECTS 兼容值，免得下方 qSubject 把进度写到错的桶
              grade: 0, difficulty: 1,
            };
            defense = 3;
            stateless = true;
          }
        }
        if (!q) {
          // 全部失败 → 400 友好提示
          throw Object.assign(new Error('题目状态异常，请刷新页面重试'), { status: 400, code: 'LADDER_QUESTION_UNVERIFIABLE' });
        }
        // 记录是否走 stateless 路径（下方 audit 用）
        q.__verifyDefense = defense;
        q.__stateless = stateless;

        const progress = ensureUserProgress(user);
        const correct = String(q.answer).toUpperCase() === choice;

        // v1.4 B 方案：拿题目 subject（题目本身有 subject 字段），更新对应 bySubject 桶
        // v1.7.2 陆衡（学科细分 B 方案）：subject 可为任意细分 key（physics/philosophy/...），
        //   bySubject 是动态对象、normalizeKnowledgeLadder 已兼容任意 key，直接按 q.subject 建桶。
        //   仅当 q.subject 缺失（stateless 防线 3 的伪 q）时回落 'math'，保证不写到错桶。
        const qSubject = (q.subject && String(q.subject).trim()) ? String(q.subject) : 'math';
        if (!progress.bySubject[qSubject]) progress.bySubject[qSubject] = emptySubjectBucket();
        const bucket = progress.bySubject[qSubject];
        const todayKey = beijingDateKey();
        if (bucket.todayDateKey !== todayKey) {
          bucket.todayDateKey = todayKey;
          bucket.todayAnswered = 0;
        }

        // 普通题基础经验 10，知识天梯 1.5x = 15；按难度再 *1...*1.5
        const BASE_EXP = 10;
        const expGained = correct
          ? Math.round(BASE_EXP * 1.5 * (1 + (Number(q.difficulty || 1) - 1) * 0.125))
          : 0;
        // v1.3.41 回填刚 push 的 history 条目的 exp 字段（让"我的记录"显示真实 EXP）
        if (Array.isArray(progress.history) && progress.history.length) {
          progress.history[progress.history.length - 1].exp = expGained;
        }

        // 给当前主战 pet 加 exp（找不到也不报错）
        let expAppliedToPetId = null;
        if (correct && expGained > 0) {
          const pet = (user.pokemon || []).find(p => p.active) || (user.pokemon || [])[0];
          if (pet) {
            pet.exp = Number(pet.exp || 0) + expGained;
            expAppliedToPetId = pet.instanceId;
          }
        }

        // 进度累加（旧字段：全局总和，保留兼容）
        progress.totalAnswered = Number(progress.totalAnswered || 0) + 1;
        if (correct) progress.correctAnswered = Number(progress.correctAnswered || 0) + 1;
        // v1.8 NG（金币经济收口）：金币=充值 1:1 硬通货，游戏内唯一产出途径=知识天梯每答对 100 题给 1 金币。
        //   其他玩法（答题/副本/签到/连胜/对战）一律不发金币。用天梯全局 correctAnswered 计数，满 100 整除时 +1。
        let ladderCoinReward = 0;
        if (correct && Number(progress.correctAnswered) % 100 === 0) {
          user.coins = Number(user.coins || 0) + 1;
          ladderCoinReward = 1;
          db.audit.push({ at: new Date().toISOString(), type: 'ladder-coin-reward', userId: user.id, correctAnswered: progress.correctAnswered, coins: user.coins });
        }
        // v1.3.46 张策 PM hotfix（NG："知识天梯今日 0/10 一直不变"根因）：
        // /next line 786-787 用 progress.todayDateKey === todayKey 判定是否跨日，
        // 但写入端从未更新 progress.todayDateKey → 每次重算 todayAnswered 都是 0 → 永远 0/10。
        // 修法：写入时同步 todayDateKey；跨日时先重置 todayAnswered 再 +1。
        const _todayKeyNow = beijingDateKey();
        if (progress.todayDateKey !== _todayKeyNow) {
          progress.todayDateKey = _todayKeyNow;
          progress.todayAnswered = 0;
        }
        progress.todayAnswered = Number(progress.todayAnswered || 0) + 1;
        progress.lastAnsweredAt = new Date().toISOString();
        if (!Array.isArray(progress.answeredQuestionIds)) progress.answeredQuestionIds = [];
        if (!progress.answeredQuestionIds.includes(questionId)) progress.answeredQuestionIds.push(questionId);

        // v1.3.41 张策 PM hotfix（NG"排行榜什么也不显示"根因）：
        // leaderboard 公式按 user.learning.correctAnswered / totalAnswered / bestStreak 算，
        // 但天梯 /answer 从不写 user.learning.*，导致所有用户 learning 维度全 0 → 排行榜空。
        // 修法：知识天梯答题双写 user.learning.*（与天梯 progress 并行累加），让排行榜公式生效。
        if (!user.learning) user.learning = {};
        user.learning.totalAnswered = Number(user.learning.totalAnswered || 0) + 1;
        if (correct) user.learning.correctAnswered = Number(user.learning.correctAnswered || 0) + 1;

        // v1.3.41 张策 PM hotfix（NG"我的记录"为空根因）：
        // /answer 从不 push history → /status 取不到 → 显示"还没有挑战记录，等周六首战"。
        // 修法：每次答题 push 一条到 progress.history（嵌 learning.knowledgeLadder.history），限长 100 条。
        if (!Array.isArray(progress.history)) progress.history = [];
        progress.history.push({
          at: progress.lastAnsweredAt,
          date: beijingDateKey(),
          subject: qSubject,
          questionId,
          correct,
          exp: 0, // 占位，下方 expGained 算出后回填
          total: 1,
        });
        if (progress.history.length > 100) progress.history = progress.history.slice(-100);

        // v1.4 B 方案：bySubject 桶进度累加
        bucket.progress = Math.min(PER_SUBJECT_TOTAL, Number(bucket.progress || 0) + 1);
        bucket.todayAnswered = Number(bucket.todayAnswered || 0) + 1;
        if (correct) bucket.correctCount = Number(bucket.correctCount || 0) + 1;

        // v1.4 B 方案：装备掉落判定按 bySubject[subject].dropCounter（每海岸独立计数）
        // 每 10 题（dropCounter 到 10）掉一件，清零；保留原"每 10 题掉一件"规则
        bucket.dropCounter = Number(bucket.dropCounter || 0) + 1;
        let equipmentReward = null;
        if (bucket.dropCounter >= EQUIPMENT_DROP_INTERVAL) {
          equipmentReward = rollEquipmentReward();
          if (!Array.isArray(user.equipmentInventory)) user.equipmentInventory = [];
          user.equipmentInventory.push(equipmentReward);
          bucket.dropCounter = 0;
        }

        db.audit = db.audit || [];
        db.audit.push({
          at: progress.lastAnsweredAt, type: 'knowledge-ladder-answer',
          userId: user.id, questionId, choice, correct, expGained,
          subject: qSubject,
          totalAnswered: progress.totalAnswered,
          subjectProgress: bucket.progress,
          equipmentRewardId: equipmentReward?.id || null,
          // v1.3.51 沈喆：verify 防线 + 是否 stateless（无题主体走 HMAC）
          verifyDefense: q.__verifyDefense || 1,
          verifyStateless: !!q.__stateless,
          fingerprintProvided: !!clientFingerprint,
          answerTokenProvided: !!clientAnswerToken,
        });

        // 沈喆 2026-05-24：双发 alias rewards{exp, equipment} 对齐前端契约（柯林 app.js）
        const equipmentPublic = equipmentReward
          ? {
              id: equipmentReward.id,
              name: equipmentReward.name,
              slot: equipmentReward.slot,
              rarity: equipmentReward.rarity,
              baseStats: { ...equipmentReward.baseStats },
            }
          : null;
        return {
          correct,
          explanation: q.explanation || '',
          correctAnswer: q.answer,
          expGained,
          expAppliedToPetId,
          subject: qSubject,
          totalAnswered: progress.totalAnswered,
          correctAnswered: progress.correctAnswered,
          coinReward: ladderCoinReward, // v1.8 NG：天梯每答对 100 题奖 1 金币（>0 时前端提示「获得 1 金币」）
          coins: Number(user.coins || 0),
          // v1.4：本海岸进度/掉落计数返回给前端用于卡片刷新
          subjectProgress: bucket.progress,
          subjectTotal: PER_SUBJECT_TOTAL,
          subjectDropCounter: bucket.dropCounter,
          nextRewardAt: EQUIPMENT_DROP_INTERVAL - (bucket.dropCounter % EQUIPMENT_DROP_INTERVAL),
          equipmentReward: equipmentPublic,
          // alias for frontend
          rewards: {
            exp: expGained,
            equipment: equipmentPublic,
          },
        };
      });
      res.json(out);
    } catch (err) {
      if (err.status) {
        // v1.3.53 沈喆：保留 err.code（QUESTION_HIDDEN / LADDER_QUESTION_UNVERIFIABLE 等），
        // 前端按 code 分支提示（410 GONE = 题被下架，区别于 400 状态异常）
        const body = { error: err.message };
        if (err.code) body.code = err.code;
        return res.status(err.status).json(body);
      }
      next(err);
    }
  });

  // 1.5 GET /api/admin/knowledge-ladder/questions — admin 题库列表
  // query: page=1, pageSize=50, subject?, source?, includeHidden=1
  if (requireAdmin) {
    app.get('/api/admin/knowledge-ladder/questions', requireAdmin, async (req, res, next) => {
      try {
        const page = Math.max(1, Number(req.query.page) || 1);
        const pageSize = Math.max(1, Math.min(200, Number(req.query.pageSize) || 50));
        const subjectFilter = req.query.subject ? String(req.query.subject) : null;
        const sourceFilter = req.query.source ? String(req.query.source) : null;
        const includeHidden = String(req.query.includeHidden || '') === '1';

        // 陆衡 v1.3.10：MySQL 模式走专门表分页
        if (process.env.DATA_STORE === 'mysql') {
          try {
            const result = await withLadderMysqlConn(conn =>
              listLadderMysql(conn, {
                page, pageSize,
                subject: subjectFilter,
                source: sourceFilter,
                includeHidden,
              })
            );
            return res.json({
              total: result.total,
              page: result.page,
              pageSize: result.pageSize,
              questions: result.questions.map(q => ({
                id: q.id, question: q.question, choices: [...(q.choices || [])],
                answer: q.answer, explanation: q.explanation || '',
                subject: q.subject, grade: q.grade, difficulty: q.difficulty,
                source: q.source || 'manual', createdAt: q.createdAt, hidden: !!q.hidden,
              })),
            });
          } catch (mysqlErr) {
            console.warn('[kl-mysql-admin-list] failed, fallback to JSON:', mysqlErr.message);
            // 不 return，落到下方 JSON 分支兜底
          }
        }

        const db = await loadDb();
        const bank = Array.isArray(db.knowledgeLadderQuestions) ? db.knowledgeLadderQuestions : [];
        let rows = bank.slice().reverse(); // 最新优先
        if (!includeHidden) rows = rows.filter(q => !q.hidden);
        if (subjectFilter) rows = rows.filter(q => q.subject === subjectFilter);
        if (sourceFilter) rows = rows.filter(q => (q.source || '') === sourceFilter);
        const total = rows.length;
        const slice = rows.slice((page - 1) * pageSize, page * pageSize);
        res.json({
          total, page, pageSize,
          questions: slice.map(q => ({
            id: q.id, question: q.question, choices: [...(q.choices || [])],
            answer: q.answer, explanation: q.explanation || '',
            subject: q.subject, grade: q.grade, difficulty: q.difficulty,
            source: q.source || 'manual', createdAt: q.createdAt, hidden: !!q.hidden,
          })),
        });
      } catch (err) { next(err); }
    });

    // GET /api/admin/knowledge-ladder/quota — 查看今日 DeepSeek 调用配额（沈喆 2026-05-24）
    app.get('/api/admin/knowledge-ladder/quota', requireAdmin, async (_req, res) => {
      // 件2 沈喆 v1.7.2：peekDailyCounter 现已返回动态 limit；spread 覆盖兜底值
      res.json({ limit: DAILY_CALL_LIMIT, ...(await peekDailyCounter()) });
    });

    // POST /api/admin/ai/batch-generate — 一键 AI 出题入库（去重）
    // 沈喆 v1.7.2 件3（NG"23 隐藏题"真相）：之前 /next 出题去重把重复题标 hidden，
    // 现在做成正经的 admin 批量出题：循环调 DeepSeek 出 count 道题 → 入库前查重（fingerprint 比对 JSON bank
    // + MySQL insert 的 deduped 标记）→ 已有则丢弃，统计 inserted/discarded → 返回 { inserted, discarded, total }。
    // body: { subject?, grade?, count? }
    // 注意：100 题 × 单次 DeepSeek ~12s 上限会很慢，count 默认 10、硬上限 100；逐题串行（DeepSeek 限速 + 避重 context）。
    app.post('/api/admin/ai/batch-generate', requireAdmin, async (req, res, next) => {
      try {
        const body = req.body || {};
        // 学科：默认 math；校验在 SUBJECT_DEFS 内（subjectBaseOf 找不到回落 math，但这里要求显式合法）
        const subject = body.subject ? String(body.subject) : 'math';
        const subjectLabel = subjectLabelOf(subject);
        const baseSubject = subjectBaseOf(subject);
        // 年级：默认按学科推断不了 → 用 8（初中）做中位；可由 body.grade 覆盖（1-16）
        const grade = Math.max(1, Math.min(16, Number(body.grade) || 8));
        const age = 7 + grade;
        // 难度：可选，缺省按年级粗分 D2-D4
        const difficulty = Math.max(1, Math.min(6, Number(body.difficulty) || (grade <= 6 ? 2 : grade <= 9 ? 3 : 4)));
        // 数量：默认 10，硬上限 100（NG 要 100，但 DeepSeek 慢，默认小、可调大）
        const count = Math.max(1, Math.min(100, Number(body.count) || 10));

        let inserted = 0;
        let discarded = 0;
        let failed = 0;
        const newRecords = [];
        const avoidList = []; // 喂给 DeepSeek 的避重题面（本批已出的）
        // 当前 JSON bank 的 fingerprint 集合（去重基准之一）
        const db0 = await loadDb();
        const existingBank = Array.isArray(db0.knowledgeLadderQuestions) ? db0.knowledgeLadderQuestions : [];
        const seenFingerprints = new Set(
          existingBank
            .map(q => computeQuestionFingerprint(q.question, q.choices))
            .filter(Boolean)
        );

        let consecutiveFail = 0;
        for (let i = 0; i < count; i++) {
          // 连续 5 次出题失败 → 提前止损（DeepSeek 挂了 / 配额耗尽），避免空转
          if (consecutiveFail >= 5) {
            console.warn('[ai-batch] 连续 5 次出题失败，提前结束。');
            break;
          }
          let fresh;
          try {
            fresh = await fetchDeepSeekQuestion({
              subject, subjectLabel, baseSubject, grade, difficulty, age,
              recentQuestions: avoidList.slice(-10),
            });
          } catch (err) {
            // 配额耗尽（503/PLAY-like）→ 直接停；其它单题失败 → 计 failed 继续
            failed += 1;
            consecutiveFail += 1;
            console.warn(`[ai-batch] 第 ${i + 1}/${count} 题出题失败：${err.message}`);
            if (err.status === 503 || err.code === 'DEEPSEEK_DAILY_LIMIT') {
              console.warn('[ai-batch] 配额耗尽，提前结束。');
              break;
            }
            continue;
          }
          consecutiveFail = 0;

          // 本地 fingerprint 去重（覆盖 JSON 模式 + 本批内部重复）
          const fp = computeQuestionFingerprint(fresh.question, fresh.choices);
          if (seenFingerprints.has(fp)) {
            discarded += 1;
            if (fresh.question) avoidList.push(fresh.question);
            continue;
          }

          const record = {
            id: `kl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            question: fresh.question,
            choices: fresh.choices,
            answer: fresh.answer,
            explanation: fresh.explanation || '',
            subject, grade, difficulty, age, baseSubject,
            knowledgePoint: fresh.knowledgePoint || `${subject}.uncategorized`,
            source: 'deepseek-batch',
            model: DEEPSEEK_MODEL,
            createdAt: new Date().toISOString(),
            status: 'pending',
          };

          // MySQL 模式：用 insert 的 deduped 标记做服务端去重（fingerprint 在 DB 层）
          let dbDeduped = false;
          if (process.env.MYSQL_HOST) {
            try {
              const result = await withLadderMysqlConn(conn =>
                insertLadderMysql(conn, { ...record, userId: req.session.userId })
              );
              if (result && result.deduped) {
                dbDeduped = true;
              } else if (result && result.id) {
                record.id = result.id;
              }
            } catch (mysqlErr) {
              console.warn('[ai-batch-mysql] insert 失败（不阻塞 JSON 入库）:', mysqlErr.message);
            }
          }

          if (dbDeduped) {
            discarded += 1;
            seenFingerprints.add(fp);
            if (fresh.question) avoidList.push(fresh.question);
            continue;
          }

          // 新题 → 记账 + 入 JSON bank（统一 mutateDb 一次性写，避免 N 次落盘）
          seenFingerprints.add(fp);
          newRecords.push(record);
          inserted += 1;
          if (fresh.question) avoidList.push(fresh.question);
        }

        // JSON 模式入库（双轨；批量一次写）
        if (newRecords.length) {
          await mutateDb(async db2 => {
            const bank2 = ensureLadderQuestionBank(db2);
            db2.audit = db2.audit || [];
            for (const rec of newRecords) {
              if (bank2.some(q => q.id === rec.id)) continue;
              bank2.push(rec);
              db2.audit.push({
                at: rec.createdAt, type: 'knowledge-ladder-question-created',
                userId: req.session.userId, questionId: rec.id, source: rec.source,
                subject: rec.subject, grade: rec.grade, difficulty: rec.difficulty, age: rec.age,
              });
            }
          });
        }

        res.json({
          inserted,
          discarded,
          failed,
          total: inserted + discarded,
          requested: count,
          subject,
          subjectLabel,
          grade,
        });
      } catch (err) {
        if (err.status) return res.status(err.status).json({ error: err.message });
        next(err);
      }
    });

    // DELETE /api/admin/knowledge-ladder/questions/:id — 硬删除（丢弃，不保存，不可恢复；双写）
    app.delete('/api/admin/knowledge-ladder/questions/:id', requireAdmin, async (req, res, next) => {
      try {
        const id = String(req.params.id || '');
        // JSON 路径优先（兼容历史 + 兜底）
        let jsonHit = false;
        try {
          await mutateDb(async db => {
            const bank = ensureLadderQuestionBank(db);
            const idx = bank.findIndex(x => x.id === id);
            if (idx !== -1) {
              bank.splice(idx, 1); // 彻底移除该题（丢弃，不保存，不可恢复）
              jsonHit = true;
              db.audit = db.audit || [];
              db.audit.push({
                at: new Date().toISOString(), type: 'knowledge-ladder-question-delete',
                userId: req.session.userId, questionId: id,
              });
            }
          });
        } catch (jsonErr) {
          console.warn('[kl-admin-hard-delete] json mutateDb failed:', jsonErr.message);
        }

        // 陆衡 v1.3.10 → NG 2026-06-03：MySQL 模式同步硬删（DELETE，不再软删 hidden=1）
        let mysqlAffected = 0;
        if (process.env.DATA_STORE === 'mysql') {
          try {
            const r = await withLadderMysqlConn(conn => hardDeleteLadderMysql(conn, id));
            mysqlAffected = Number(r?.affectedRows || 0);
          } catch (mysqlErr) {
            console.warn('[kl-mysql-hard-delete] failed (不阻塞):', mysqlErr.message);
          }
        }

        if (!jsonHit && mysqlAffected === 0) {
          return res.status(404).json({ error: '题目不存在' });
        }
        res.json({ id, deleted: true, mysqlAffected });
      } catch (err) {
        if (err.status) return res.status(err.status).json({ error: err.message });
        next(err);
      }
    });
  }
}

// ===== PM 集成提示（陆衡 v1.3.10）=====
// MySQL 模式启动时建表，把下面这段加到 index.mjs（DATA_STORE==='mysql' 启动路径）：
//
//   if (process.env.DATA_STORE === 'mysql') {
//     try {
//       const m = await import('./store/knowledge-ladder-mysql.mjs');
//       const conn = await mysql.createConnection(mysqlConfig);
//       await m.ensureSchema(conn);
//       await conn.end();
//       console.log('[boot] knowledge_ladder_questions table ensured');
//     } catch (err) {
//       console.warn('[boot] knowledge_ladder_questions ensureSchema failed:', err.message);
//     }
//   }
//
// 题库 JSON → MySQL 一次性迁移：
//   node server/scripts/migrate-knowledge-ladder-to-mysql.mjs

// 测试 / PM 复用导出（不污染默认导出契约）
export const __internal = {
  isLadderOpen,
  isSaturdayBeijing,
  beijingDateKey,
  nextSaturdayBeijingISO,
  fetchDeepSeekQuestion,
  rollRarity,
  rollEquipmentReward,
  distributeStats,
  normalizeAnswerLetter,
  extractJsonFromMarkdown,
  peekDailyCounter,
  DAILY_CALL_LIMIT,
  getDailyLimit, // 件2 沈喆 v1.7.2：动态上限 accessor（读 db.config.deepseekDailyLimit）
  RARITY_TABLE,
  SUBJECTS,
  EQUIPMENT_SLOTS_LOCAL,
  DAILY_LIMITS,
  getUserTier,
  getUserDailyLimit,
  getUserAge,
  normalizeKnowledgeLadder,
  PER_SUBJECT_TOTAL,
  EQUIPMENT_DROP_INTERVAL,
  // v1.3.51 沈喆：导出 fingerprint / answerToken 帮助函数（admin /test endpoint + 单测）
  computeQuestionFingerprint,
  computeAnswerToken,
  recoverAnswerLetterFromToken,
  DEFAULT_PROMPT_TEMPLATES,
};

export default registerKnowledgeLadderRoutes;
