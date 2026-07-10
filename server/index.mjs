// 张策 PM hotfix 2026-05-24 (Bug 天梯不开放根因)：项目原本未加载 .env 文件，
// process.env.DEEPSEEK_API_KEY / KNOWLEDGE_LADDER_FORCE_OPEN 永远 undefined →
// isLadderOpen() 永远 false → NG 无法看到天梯开放。
// 必须在所有其他 import 之前加载 dotenv，否则各模块 top-level 读到的 env 仍是空。
import 'dotenv/config';
import express from 'express';
import session from 'express-session';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import bcrypt from 'bcryptjs';
import mysql from 'mysql2/promise';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { addLearningPathNode, addQuestionBankItem, addQuestionBankMaterial, applyAnswerRewards, applyDungeonCompletionReward, applyHistoricStarGrandfathering, applyWildBattleLossPenalty, attemptCatch, ballMatches, estimateWildPokemonBattlePower, estimatePokemonBattlePower, resolveUserBattle, resolveWildBattle, isBaseEvolutionPokemon, isFinalEvolutionPokemon, isZodiacSpecialPokemon, canDirectCatchPokemon, gachaPool, gachaRoll, gachaRollMany, GACHA_RARITY_WEIGHT, buildLearningPath, buildLearningRecommendations, buildPokedexView, canPokemonEvolve, canSynthesizePokemonStars, catchChance, claimDailyReward, completeLearningPathNode, consumeEvolutionItems, dailyTaskStatus, dungeonLessonConfig, evaluateAchievements, evolutionStatus, expForLevel, findEvolutionNode, formatEvolutionRequirement, generateQuestionSet, generateWrongBookReviewSet, normalizeQuestionBank, getLearningBoosts, getLearningPathConfig, getQuestionBankSubject, getWildRegion, computeGradePromotion, isPromotableStudent, judgeAnswer, learningDungeons, learningDungeonsForGrade, learningPathChallengeConfig, learningPathSummary, moveLearningPathNode, patchLearningPathNode, patchQuestionBankItem, pickWeightedEncounter, pokemonEncounterTier, questionBankSummary, recordDailyAnswer, recordLearningPathChallengeAttempt, recordPokedexCaught, recordPokedexSeen, healPetByPercent, synthesizePokemonStars, wildBallRules, wildRegions, wildRegionSummary } from './game-logic.mjs';
import {
  loadDb,
  saveDb,
  mutateDb,
  loadJson,
  exists,
  defaultProfile,
  defaultBattleStats,
  bagEntryName,
  normalizeBattleStats,
  normalizePet,
  normalizeUser,
  normalizedRuntimeInventoryItems,
  normalizedRuntimePokemon,
  normalizedRuntimePokedexEntries,
  optionalMysqlDate,
} from './store/index.mjs';
import {
  ensureWildProgress,
  pickWildExploreEvent,
  applyWildTaskProgress,
  claimWildTaskReward,
  updateWildChainAfterCatch,
} from './wild-progress.mjs';
// v1.4.0 PM/陆衡：触发 persistence 模块注册 hydrator/persister/schemaInit
// （memberships / prompt-templates / equipment / classes / knowledge-ladder-progress 等
// 全部新表的真表持久化。模块 import 时调 mysql-store.mjs 暴露的 register* 钩子，
// 此后 loadMysqlDb / saveMysqlDb 自动跑这些注册项 —— 不再依赖 users.meta JSON 兜底）
import './store/persistence/index.mjs';
// v1.7.2 陆衡（学科细分 B 方案）：学科分类单一真相（副本越级校验 + base 映射）。
import { isSubjectAllowedForGrade, subjectBaseOf, subjectLabelOf } from './data/subject-taxonomy.mjs';
import { registerTeacherRoutes } from './routes-teacher.mjs';
import { registerSchoolRoleRoutes } from './routes-school-roles.mjs';
// v1.3.0 新 routes（张策 PM 集成 / 2026-05-24）
import { registerEquipmentRoutes } from './routes/equipment.mjs';
import { registerAdminExtraRoutes, getUserMembershipTier, getPokemonOverridesCached, mergePokemonWithOverride, generateInviteCode6 } from './routes/admin-extra.mjs';
// v1.3.46 后台装备管理（韩明 + 叶澜 / 2026-05-24）：11 档品质 + 上传 + roll
import { registerAdminEquipmentRoutes } from './routes/admin-equipment.mjs';
import { registerKnowledgeLadderRoutes } from './routes/knowledge-ladder.mjs';
import { registerLeaderboardRoutes } from './routes/leaderboard.mjs';
// v1.3.2 会员系统（韩明 A2 / 张策 PM 集成 2026-05-24）
import { registerMembershipRoutes } from './routes/membership.mjs';
// v1.3.45 admin 真支付架构（韩明 B-P0-1 / 2026-05-24）
import { registerAdminOrdersRoutes } from './routes/admin-orders.mjs';
import { registerPaymentCallbackRoutes } from './routes/payment-callbacks.mjs';
// v1.4.32 韩明（NG 真支付对接）：微信支付 API v3 真接入（Native PC + H5 手机）
import { registerWechatPayRoutes } from './routes/payment-wechat.mjs';
// v1.4.33 林墨（NG 真支付对接）：支付宝 OpenAPI 真接入（PC 网站 + 手机网站）
import { registerAlipayRoutes } from './routes/payment-alipay.mjs';
// v1.4.9 陆衡 + 韩明：星辉商城 5 套套装售卖（10/25/50/75/100 元）
import { registerStarShopRoutes, mintSetIntoInventory, mintRenameCardIntoBag, mintCoinsIntoUser } from './routes/star-shop.mjs';
// v1.4.26 许斌（iOS 合规 P0）：账号删除 API（App Store 5.1.1(v) 强制）
import { registerAccountRoutes } from './routes/routes-account.mjs';
// v1.4.27 沈喆（NG P0 Bug 反馈模块）：用户端反馈 API（限 2 条/天）
import { registerUserFeedbackRoutes } from './routes/user-feedback.mjs';
// v1.5.0 韩明+沈喆（NG 代理系统）：代理后台 + 邀请码 + 钱包 + 邀请绑定注册
import { registerAgentRoutes } from './routes/agent.mjs';
import { validateRuntimeEnv } from './env-guard.mjs';
import { installFileLogger } from './file-logger.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT || 5177);
const fileLogger = installFileLogger({ root: ROOT });
if (fileLogger.enabled) {
  console.log(`[file-logger] enabled dir=${fileLogger.logDir} maxBytes=${fileLogger.maxBytes}`);
}

// 陆衡 2026-05-24（Bug 17 调研结论）：normalizeUser / friendBattleStats /
// decrementBagItem 等 helper 会 in-place mutate 传入的 user。Bug 17 担心 mutateDb 之外
// 的 read 路径（GET /api/me 等）调用这些 helper 会污染共享缓存且不落盘。
// 已核对 store/json-store.mjs：每次 loadDb 都 readFile + JSON.parse，返回**全新对象**
// （等价于 deep clone，无 in-memory 缓存层）。所以 read 路径下 mutate 只影响临时副本，
// 不存在缓存污染；写入若漏在 mutateDb 内会丢失而非破坏数据。结论：当前不拆 normalize
// 为 read/write 两份，但**新代码必须严格遵守**「只在 mutateDb 回调内 mutate user」。
// mysql 模式同样每请求都查 DB 重组对象，无缓存共享。若未来加 in-memory LRU cache 需
// 重新评估 Bug 17。
const mysqlConfig = { host: process.env.MYSQL_HOST || '127.0.0.1', port: Number(process.env.MYSQL_PORT || 3306), user: process.env.MYSQL_USER || 'pet_paradise', password: process.env.MYSQL_PASSWORD || 'pet_paradise_dev', database: process.env.MYSQL_DATABASE || 'pet_paradise_dev' };

// P0-4 fix: server clock is UTC, but our users are in mainland China (UTC+8).
// `new Date().toISOString().slice(0,10)` would call 00:00-08:00 Beijing local
// "yesterday" -- daily free chat quota / daily task / wild refresh cooldown
// all reset 8 hours late. gameDayKey() returns the Beijing-local YYYY-MM-DD
// for any Date (defaulting to now). If we ever internationalize, switch the
// offset to user.timezone.
const TZ_OFFSET_MS = 8 * 3600 * 1000;
function gameDayKey(d = new Date()) {
  return new Date(d.getTime() + TZ_OFFSET_MS).toISOString().slice(0, 10);
}
// 陆衡 2026-05-24（Bug 19）：野外 encounter session 字段过期 TTL。
// 旧 bug：用户进 encounter → 关 tab → 几天后用新设备登入直接 fetch catch，
// session.wildEncounter 还在就被消化。给 encounter 加 10 分钟有效期。
const WILD_ENCOUNTER_TTL_MS = 10 * 60 * 1000;
function isWildEncounterExpired(enc) {
  if (!enc || !enc.createdAt) return false;
  const ts = new Date(enc.createdAt).getTime();
  if (!Number.isFinite(ts)) return false;
  return (Date.now() - ts) > WILD_ENCOUNTER_TTL_MS;
}
function pendingMandatoryWildBattle(session, userId) {
  const encounter = session?.wildEncounter;
  if (!encounter || encounter.userId !== userId || !encounter.requiresBattle) return null;
  if (isWildEncounterExpired(encounter)) return null;
  const battled = encounter.battleAttempted || encounter.battleWildHpRatio !== undefined || encounter.battleWonAt || encounter.battleByPetInstanceId || encounter.battleTargetFainted;
  return battled ? null : encounter;
}

function validateEnv() {
  return validateRuntimeEnv().warnings.length;
}

// loadDb / saveDb / mutateDb / loadMysqlDb / saveMysqlDb moved to ./store/* in Week 1 Store refactor.
// `mysqlConfig` is kept here because mysqlQuestionSet / adminQuestionBankSummary below still query the question-bank schema directly.

// v1.6.0 陆衡（NG 版权红线清洗）：删除 pokemon.json（1025 只）+ sprite/anim/cry 资产 (~115MB)
// 改为以 server/data/creatures.json（120 只 NG 原创）作为唯一主数据池。
// 关键策略：
//   1) 保留 `pokemon` / `pokemonById` 变量名 + `loadPokemon`-style 行为，避免大爆炸式改下游调用方
//   2) 内部数据源切到 creatures.json（120 只，id 1..120）
//   3) 通过 pokemonToCompatShape() 把 creatures schema 转成老 pokemon schema 兼容形态：
//      - c.spritePath → sprites.icon / sprites.animated / sprites.animatedBest / sprites.showdown
//      - cries.latest → /assets/creatures/cry/{id}.ogg（占位路径，资产可后续补）
//      - c.baseStats → stats（直接展开六维短键），保持下游 readPetBaseStats 兼容
//   4) pokemonById.get(id) 永远返回 compat shape 包装后的对象（透明，调用方无感）
//   5) user.pokemon[].pokemonId 老数据 1..1025 → 路由层 fallback ((id-1) % 120) + 1 安全映射
import { readFileSync, existsSync } from 'node:fs';
const __srvDir = path.dirname(fileURLToPath(import.meta.url));
const CREATURES_PATH = path.join(__srvDir, 'data', 'creatures.json');
let creaturesData = { version: 'qwish-original', creatures: [] };
let creatureById = new Map();
function loadCreatures() {
  try {
    if (existsSync(CREATURES_PATH)) {
      creaturesData = JSON.parse(readFileSync(CREATURES_PATH, 'utf8'));
      creatureById = new Map((creaturesData.creatures || []).map(c => [c.id, c]));
      console.log(`[creatures] loaded ${creatureById.size} creatures from creatures.json`);
    } else {
      console.warn(`[creatures] ${CREATURES_PATH} not found, Qwish creature pool empty`);
    }
  } catch (e) {
    console.error('[creatures] load failed:', e.message);
  }
}
loadCreatures();
// v1.4.23 韩明+陆衡（NG P0 admin 改精灵热更新）：暴露给 admin-extra.mjs，
// 写完 creatures.json 后即时刷 server 端 creatureById Map / creaturesData，
// 避免 GET /api/creatures/:id 永远返回启动时的旧数据。
globalThis._reloadCreaturesCache = () => {
  loadCreatures();
  // v1.6.0 陆衡：热更新同时刷新 pokemonById（创建自 creatures 池），保持下游一致
  _rebuildPokemonByIdFromCreatures();
};

// v1.6.0 陆衡：creatures → pokemon-compat shape 适配函数。
// pokemonById.get(id) 调用方拿到的对象自动经此包装：
//   - sprites.icon / animated / animatedBest / showdown 全部指向 /assets/creatures/{id}.png（静态）
//     动画主链改由前端读取 /data/creature-animations.json 并播放 WebP sheet，避免 GIF 进入 App 包。
//     下游 <img src> 不会 404（静态资源 fallback）
//   - cries.latest 指向 /assets/creatures/cry/{id}.ogg（占位，可缺，前端会 silent fail）
//   - baseStats → stats（短键展开），同时保留 baseStats（v1.4 admin 路径需要）
//   - totalStats 算 baseStats 之和（leaderboard / battle power 老调用方依赖）
//   - evolutionTree 给个 null 默认（老 pet evolution 走 canPokemonEvolve 时会兜底）
// v1.8.1 NG 2026-06-04：GIF 仅作为离线源素材，运行时/上线包不再依赖 GIF。
function pokemonToCompatShape(c) {
  if (!c) return null;
  const bs = c.baseStats || c.stats || {};
  const spritePath = c.spritePath || `/assets/creatures/${c.id}.png`;
  return {
    ...c,
    // v1.4 后端 game-logic / dex 调用方读 .stats 短键（hp/attack/defense/specialAttack/specialDefense/speed）
    stats: {
      hp: Number(bs.hp || 0),
      attack: Number(bs.attack || 0),
      defense: Number(bs.defense || 0),
      'special-attack': Number(bs.specialAttack || bs['special-attack'] || 0),
      'special-defense': Number(bs.specialDefense || bs['special-defense'] || 0),
      speed: Number(bs.speed || 0),
      // 同时保留 camelCase（前端 v1.4.20+ paintAllStatPillsV148 用）
      specialAttack: Number(bs.specialAttack || bs['special-attack'] || 0),
      specialDefense: Number(bs.specialDefense || bs['special-defense'] || 0),
    },
    baseStats: bs,
    totalStats: Object.values(bs).reduce((a, b) => a + Number(b || 0), 0),
    sprites: {
      icon: spritePath,
      front: spritePath,
      animated: spritePath,
      animatedBest: spritePath,
      showdown: spritePath,
      sheet: `/assets/creatures/sheets/${c.id}.webp`,
    },
    cries: { latest: `/assets/creatures/cry/${c.id}.ogg` },
    evolutionTree: c.evolutionTree || c.evolution || null,
    // v1.6.3 陆衡 hotfix（NG P0 "仓库 .map of undefined"）：
    // creatures.json 字段不全（无 abilities/height/weight/moves），
    // 前端 pokemonDetailHtml 直接 p.abilities.map(...) 会炸。
    // partial shape 必须把这些字段补成空数组/0，下游 .map / String() 调用永不 undefined。
    // 任何下游期望"长得像完整 pokemon"的字段，宁可空也不能 missing。
    abilities: Array.isArray(c.abilities) ? c.abilities : [],
    moves: Array.isArray(c.moves) ? c.moves : [],
    types: Array.isArray(c.types) ? c.types : [],
    evolution: Array.isArray(c.evolution) ? c.evolution : (c.evolution ? [c.evolution] : []),
    height: c.height != null ? c.height : 0,
    weight: c.weight != null ? c.weight : 0,
    description: c.description || '',
    displayName: c.displayName || c.name || `精灵 #${c.id}`,
    name: c.name || c.displayName || `creature-${c.id}`,
  };
}

// v1.6.0 陆衡：user.pokemon[].pokemonId 老数据可能在 1..1025 范围（pokemon.json 1025 只时代）
// 通过 ((id-1) % 120) + 1 安全映射到 creatures 池（120 只）。
// id 在 1..120 直接返回；超出范围或非法 → 兜底回 1（嫩芽虫）。
// 这层映射在 pokemonById.get(id) 内部完成，调用方无感。
function _mapLegacyPokemonIdToCreatureId(id) {
  const n = Number(id);
  if (!Number.isFinite(n) || n <= 0) return 1;
  if (n >= 1 && n <= 120) return n;
  return ((n - 1) % 120) + 1;
}

let pokemonById; // 暴露给下游的"伪 pokemon 查询表"，内部走 creatures 池 + compat shape
let pokemon;    // 暴露给下游的"伪 pokemon 数组"，用于 /api/pokemon list 等场景
function _rebuildPokemonByIdFromCreatures() {
  const arr = creaturesData.creatures || [];
  // 真实 id（1..120）→ compat shape 缓存
  const realMap = new Map(arr.map(c => [Number(c.id), pokemonToCompatShape(c)]));
  // pokemonById.get(id) 透明 fallback：1..120 直查；其余走 legacy 映射
  pokemonById = {
    get(id) {
      const n = Number(id);
      if (realMap.has(n)) return realMap.get(n);
      const mapped = _mapLegacyPokemonIdToCreatureId(n);
      return realMap.get(mapped) || null;
    },
    has(id) {
      return !!this.get(id);
    },
    get size() { return realMap.size; },
    values() { return realMap.values(); },
    keys() { return realMap.keys(); },
    entries() { return realMap.entries(); },
    [Symbol.iterator]() { return realMap[Symbol.iterator](); },
  };
  // pokemon 数组（compat shape）—— 老 /api/pokemon list 路由用
  pokemon = arr.map(c => pokemonToCompatShape(c));
}
_rebuildPokemonByIdFromCreatures();

const items = await loadJson(path.join(PUBLIC, 'data/items.json'), []);
const itemByName = new Map(items.map(i => [i.name, i]));
const ZODIAC_POKEMON_IDS = Object.freeze([427, 428, 429, 430, 431, 432, 433, 434, 435, 436, 437, 438]);
const ZODIAC_FUSION_REQUIRED_POKEMON_IDS = Object.freeze([309, 351, 255, 387, 129, 189, 258, 339, 159, 168]);
async function mysqlQuestionSet({ userId, grade = 3, age = 9, subject = 'math', difficulty = 2, count = 5, date = gameDayKey(), focusKnowledgePoint = null } = {}) {
  if (process.env.DATA_STORE !== 'mysql') return null;
  // v1.7.2 NG「给新学科接 base 题库」：questions 表只有老 7 学科×1000 题。
  //   新细分学科（physics/chemistry/政治/几何/体育...）表里 0 题 → 把 subject 映射到 base 引擎学科查。
  //   物理→science / 几何→math / 道德与法治→logic 等，复用 base 学科已有 1000 题。base 7 学科原样。
  const BASE7 = ['math', 'chinese', 'english', 'science', 'logic', 'history', 'geography'];
  // v1.7.x 出题治本（NG 后端 A）(a)：base 映射兜底不再静默落 math。
  //   原 `subjectBaseOf(subject) || 'math'` 会把无映射的新学科（如 体育/音乐）静默查成数学题，
  //   导致英语海岸出数学题类的串档。改为：映射不到 base 时 warn + return null，让上层走
  //   DeepSeek / 天梯兜底真实出题，绝不拿 math 题库冒充。
  const mappedBase = BASE7.includes(subject) ? subject : subjectBaseOf(subject);
  if (!mappedBase) {
    console.warn(`[questionSet] 学科 ${subject} 无 base 映射，跳过 questions 表查询（走 DeepSeek/天梯兜底，不串数学题）`);
    return null;
  }
  const querySubject = mappedBase;
  const lim = Math.max(1, Math.min(20, Number(count || 5)));
  // v1.7.x 出题治本(b)：越级保护。放宽 difficulty 时仍保留 grade <= 用户年级上限，
  //   绝不给小学生出高中题。下方各分支统一用 gradeCap。
  const gradeCap = Math.max(1, Number(grade || 1));
  const conn = await mysql.createConnection(mysqlConfig);
  try {
    const params = [querySubject, gradeCap, Math.max(1, Number(difficulty || 1))];
    let where = 'subject=? AND status="approved" AND grade<=? AND difficulty<=?';
    if (focusKnowledgePoint) { where += ' AND knowledge_point=?'; params.push(String(focusKnowledgePoint)); }
    let [rows] = await conn.execute(
      `SELECT id, subject, knowledge_point AS knowledgePoint, grade, difficulty, prompt, choices, answer
         FROM questions
        WHERE ${where}
        ORDER BY RAND()
        LIMIT ${lim}`,
      params
    );
    // v1.7.2 NG「语文有 1000 题却也没题」根因：grade<=/difficulty<= 过滤太严（题难度/年级都偏高时滤光）。
    //   0 行时放宽：只按 subject 查（忽略 grade/difficulty 上限），保证有题就出，绝不空。
    if (!rows || rows.length === 0) {
      // v1.7.x 出题治本(b)：放宽 difficulty 上限，但**保留 grade<=gradeCap 越级保护**。
      //   原放宽分支把 grade 上限也丢了，会给小学生出高中题。现在只松 difficulty。
      const [relaxed] = await conn.execute(
        `SELECT id, subject, knowledge_point AS knowledgePoint, grade, difficulty, prompt, choices, answer
           FROM questions
          WHERE subject=? AND status="approved" AND grade<=?
          ORDER BY RAND()
          LIMIT ${lim}`,
        [querySubject, gradeCap]
      );
      rows = relaxed;
      if (rows && rows.length) console.warn(`[mysqlQuestionSet] ${querySubject} 严格过滤(grade<=${grade},diff<=${difficulty})为空，已放宽 difficulty（仍守 grade<=${gradeCap}）返回 ${rows.length} 题`);
    }
    // v1.7.2 NG「天梯入库的题也映射给副本用」：questions 表（人工/批量题库）查不到时，
    //   补查天梯 AI 题表 knowledge_ladder_questions（DeepSeek 不断生成入库的新题，含新学科）。
    //   字段对齐：question→prompt，choices/answer/subject/grade/difficulty 同名。只取 hidden=0。
    if (!rows || rows.length === 0) {
      try {
        // v1.7.x 出题治本(c)：补题挡未审核 pending AI 题 + 守 grade<=gradeCap 越级保护。
        //   优先按 status 过滤（只放 approved 或老行 status IS NULL）；老表无 status 列时
        //   ER_BAD_FIELD_ERROR 降级到不带 status 的查询（第 11 坑缺列容错）。
        let klRows;
        try {
          [klRows] = await conn.execute(
            `SELECT id, subject, grade, difficulty, question, choices, answer
               FROM knowledge_ladder_questions
              WHERE subject=? AND hidden=0 AND grade<=? AND (status='approved' OR status IS NULL)
              ORDER BY RAND()
              LIMIT ${lim}`,
            [querySubject, gradeCap]
          );
        } catch (colErr) {
          if (colErr && colErr.code === 'ER_BAD_FIELD_ERROR' && /status/i.test(colErr.sqlMessage || '')) {
            console.warn('[mysqlQuestionSet] knowledge_ladder_questions 无 status 列，降级到无 status 过滤（仍守 grade<=gradeCap）');
            [klRows] = await conn.execute(
              `SELECT id, subject, grade, difficulty, question, choices, answer
                 FROM knowledge_ladder_questions
                WHERE subject=? AND hidden=0 AND grade<=?
                ORDER BY RAND()
                LIMIT ${lim}`,
              [querySubject, gradeCap]
            );
          } else {
            throw colErr;
          }
        }
        if (klRows && klRows.length) {
          console.warn(`[mysqlQuestionSet] ${querySubject} 主题库为空，从天梯题表补 ${klRows.length} 题`);
          return klRows.map(r => {
            let chs = r.choices;
            if (typeof chs === 'string') { try { chs = JSON.parse(chs); } catch { chs = []; } }
            if (!Array.isArray(chs)) chs = [];
            return { id: `kl-${r.id}`, subject: r.subject, difficulty: Number(r.difficulty) || 2, grade: Number(r.grade) || 3, prompt: r.question, choices: chs.map(String), answer: String(r.answer), knowledgePoint: r.subject };
          });
        }
      } catch (klErr) { console.warn(`[mysqlQuestionSet] 天梯题表补题失败(忽略): ${klErr.message}`); }
    }
    // v1.3.36 沈喆 P0 hotfix（NG 英语海岸出数学题）：
    // 原条件 rows.length >= count 过严，凑不齐就 return null → 走 generateQuestionSet → 触发跨学科 fallback math。
    // 改为 rows.length > 0 就用，凑到几题用几题；完全凑不到时 warn 再 null（JSON 题库真实出题，不再串档）。
    //
    // v1.3.39 张策 PM hotfix（NG 英语海岸仍出"小明苹果"数学题）：
    // MySQL questions 表有历史脏行（subject='english' 但 prompt 是 math 内容），早期 migrate / 旧 fallback 污染。
    // 加运行时 prompt 关键词嗅探，剔除明显跨学科错位的行，确保返回的题真匹配 subject；
    // 全部错位时 return null → 走 generateQuestionSet（沈喆补齐 factory 后真出该学科题）。
    if (rows.length > 0) {
      const SUBJECT_HINTS = {
        math: /计算[：:]|小明|苹果|糖果|平均分给|长方形|正方形|周长|面积是多少|分数|小数|百分比|方程|×|÷|＋/,
        chinese: /古诗|拼音|偏旁|笔画|多音字|成语|近义词|反义词|文言|诗句|对偶|课文|句子.*意思|《[^》]+》/,
        english: /[A-Za-z]{3,}|英文|英语|单词|sentence|please|how|in english|translate|complete the/i,
        science: /光合|蒸发|凝固|生物|动物|植物|细胞|器官|元素|化学|物理|磁性|电流|能量|沸点|熔点/,
        logic: /推理|前提.*结论|演绎|归纳|矛盾|逻辑|序列.*下一项|因果关系|条件.*则/,
        history: /朝代|公元前|战争|皇帝|王朝|.*世纪|.*年代发生|起义|变法|条约/,
        geography: /大洲|海洋|气候|经度|纬度|首都|地形|山脉|河流|平原|盆地|沙漠|高原/,
      };
      const otherHints = Object.entries(SUBJECT_HINTS).filter(([s]) => s !== querySubject);
      const cleaned = rows.filter(r => {
        const txt = String(r.prompt || '');
        for (const [otherSubj, re] of otherHints) {
          if (re.test(txt)) {
            console.warn(`[mysqlQuestionSet] DROP wrong-subject row id=${r.id}: requested=${subject} but prompt looks like ${otherSubj}: "${txt.slice(0, 50)}"`);
            return false;
          }
        }
        return true;
      });
      if (cleaned.length > 0) {
        return cleaned.map(r => ({ id: `db-${r.id}`, subject: r.subject, difficulty: Number(r.difficulty), grade: Number(r.grade), prompt: r.prompt, choices: Array.isArray(r.choices) ? r.choices.map(String) : JSON.parse(r.choices || '[]').map(String), answer: String(r.answer), knowledgePoint: r.knowledgePoint }));
      }
      console.warn(`[mysqlQuestionSet] all ${rows.length} ${subject} rows look cross-subject (likely dirty data), falling back to JSON bank`);
    } else {
      console.warn(`[mysqlQuestionSet] subject=${subject} grade=${grade} difficulty<=${difficulty} approved=0, falling back to JSON bank`);
    }
  } finally { await conn.end(); }
  return null;
}
// v1.3.46 陆衡 A-P1-1（题库 MySQL cutover）：
// 从 MySQL question_templates + question_materials 拼一个等价 bank 对象，
// 复用 game-logic.normalizeQuestionBank（同一份 factory）生成等价模板 → 注入 generateQuestionSet。
// 缓存 60s，避免每次出题都全表 SELECT；admin CRUD 改完后会 bump version。
const mysqlBankCache = { at: 0, bank: null, version: 0 };
function bumpMysqlBankCache() { mysqlBankCache.version += 1; mysqlBankCache.at = 0; mysqlBankCache.bank = null; }
async function loadMysqlQuestionBank() {
  const now = Date.now();
  if (mysqlBankCache.bank && (now - mysqlBankCache.at) < 60_000) return mysqlBankCache.bank;
  const conn = await mysql.createConnection(mysqlConfig);
  try {
    const [tplRows] = await conn.execute(
      `SELECT subject, template_key AS id, kind, min_grade AS minGrade, enabled, config
         FROM question_templates
        WHERE enabled = TRUE`
    );
    const [matRows] = await conn.execute(
      `SELECT subject, payload FROM question_materials WHERE enabled = TRUE`
    );
    const bySubject = {};
    for (const t of tplRows) {
      const subj = String(t.subject || '');
      if (!bySubject[subj]) bySubject[subj] = { subject: subj, templates: [], words: [] };
      let cfg = {};
      try { cfg = typeof t.config === 'string' ? JSON.parse(t.config || '{}') : (t.config || {}); } catch { cfg = {}; }
      bySubject[subj].templates.push({
        ...cfg,
        id: cfg.id || String(t.id || ''),
        kind: t.kind || cfg.kind,
        minGrade: Number(t.minGrade || cfg.minGrade || 1),
        enabled: t.enabled !== false && cfg.enabled !== false,
      });
    }
    for (const m of matRows) {
      const subj = String(m.subject || '');
      if (!bySubject[subj]) bySubject[subj] = { subject: subj, templates: [], words: [] };
      let pl = {};
      try { pl = typeof m.payload === 'string' ? JSON.parse(m.payload || '{}') : (m.payload || {}); } catch { pl = {}; }
      bySubject[subj].words.push(pl);
    }
    // 用 game-logic.normalizeQuestionBank 走 factory 注入（与 JSON 路径一致），
    // 单学科失败不影响其他学科（容错 v1.3.38 风格）。
    const bank = {};
    for (const [subj, raw] of Object.entries(bySubject)) {
      try { bank[subj] = normalizeQuestionBank(subj, raw); }
      catch (err) { console.warn(`[mysql-question-bank] normalize fail subject=${subj}: ${err.message}`); }
    }
    mysqlBankCache.bank = bank;
    mysqlBankCache.at = now;
    return bank;
  } finally { await conn.end(); }
}
async function mysqlQuestionBankGenerate(opts = {}) {
  if (process.env.DATA_STORE !== 'mysql') return null;
  try {
    const bank = await loadMysqlQuestionBank();
    if (!bank || !bank[opts.subject || 'math']) return null;
    return generateQuestionSet({ ...opts, bank });
  } catch (err) {
    console.warn(`[mysqlQuestionBankGenerate] fail subject=${opts.subject}: ${err.message}`);
    return null;
  }
}
async function buildQuestionSet(opts = {}) {
  // v1.3.46 陆衡 A-P1-1 三层兜底：
  //   1) DATA_STORE=mysql → mysqlQuestionSet（questions 表已存题，含 v1.3.39 SUBJECT_HINTS 嗅探）
  //   2) DATA_STORE=mysql → mysqlQuestionBankGenerate（DB 模板+factory 实时生成）
  //   3) JSON generateQuestionSet（dev fallback，含 v1.3.45 wrong-subject assert）
  if (process.env.DATA_STORE === 'mysql') {
    // v1.7.2 陆衡（NG: 学习副本选了副本但没题）真因之一：
    // mysqlQuestionSet 里 mysql.createConnection / conn.execute 在 DB 不可达 / questions 表缺失时是 throw（不是返 null），
    // 异常会直接冒泡出 buildQuestionSet → 副本 start 路由没 try/catch → 500，永远走不到下面 JSON 兜底。
    // 这里给 MySQL 两层各自包 try/catch，任何 MySQL 故障都吞掉并优雅回落 JSON generateQuestionSet。
    try {
      const fromStored = await mysqlQuestionSet(opts);
      if (fromStored && fromStored.length) return fromStored;
    } catch (err) {
      console.warn(`[buildQuestionSet] mysqlQuestionSet 抛错，回落 JSON 题库: ${err.message}`);
    }
    try {
      const fromBank = await mysqlQuestionBankGenerate(opts);
      if (fromBank && fromBank.length) return fromBank;
    } catch (err) {
      console.warn(`[buildQuestionSet] mysqlQuestionBankGenerate 抛错，回落 JSON 题库: ${err.message}`);
    }
  }
  // 兜底：JSON（dev / DATA_STORE=json / MySQL 三层都失败时）
  // generateQuestionSet 在 bank[subject] 缺失时会 throw(status=503)，但本兜底固定 subject='math'（JSON 题库一定存在），
  // 调用方副本 start 已把 subject 锁到 math、difficulty=1 后再调一次本函数，保证一定出题。
  return generateQuestionSet(opts);
}
async function adminQuestionBankSummary() {
  const conn = await mysql.createConnection(mysqlConfig);
  try {
    const [rows] = await conn.execute(
      `SELECT s.subject,
              s.display_name AS name,
              s.target_approved_count AS targetCount,
              COALESCE(t.templateCount, 0) AS templateCount,
              COALESCE(t.enabledTemplateCount, 0) AS enabledTemplateCount,
              COALESCE(m.materialCount, 0) AS materialCount,
              COALESCE(q.approvedCount, 0) AS approvedCount,
              COALESCE(q.questionCount, 0) AS totalQuestionCount
         FROM question_subjects s
         LEFT JOIN (
           SELECT subject, COUNT(*) AS templateCount, SUM(enabled = TRUE) AS enabledTemplateCount
             FROM question_templates
            GROUP BY subject
         ) t ON t.subject = s.subject
         LEFT JOIN (
           SELECT subject, COUNT(*) AS materialCount
             FROM question_materials
            WHERE enabled = TRUE
            GROUP BY subject
         ) m ON m.subject = s.subject
         LEFT JOIN (
           SELECT subject, SUM(status='approved') AS approvedCount, COUNT(*) AS questionCount
             FROM questions
            GROUP BY subject
         ) q ON q.subject = s.subject
        WHERE s.enabled = TRUE
        ORDER BY s.sort_order, s.subject`
    );
    return rows.map(r => ({
      subject: r.subject,
      name: r.name,
      templateCount: Number(r.templateCount || 0),
      enabledTemplateCount: Number(r.enabledTemplateCount || 0),
      materialCount: Number(r.materialCount || 0),
      questionCount: Number(r.approvedCount || 0),
      totalQuestionCount: Number(r.totalQuestionCount || 0),
      targetCount: Number(r.targetCount || 1000),
    }));
  } finally { await conn.end(); }
}
const localItemMeta = {
  'exp-candy-s': { displayName: '经验糖果S', category: 'training', sprite: '/assets/ui/spirit-logo.svg', effect: '给当前伙伴增加 30 EXP，用于学习训练后的快速培养。', usable: true, exp: 30 },
  'exp-candy-m': { displayName: '经验糖果M', category: 'training', sprite: '/assets/ui/spirit-logo.svg', effect: '给当前伙伴增加 100 EXP，适合冲刺等级和进化条件。', usable: true, exp: 100 },
  'exp-candy-l': { displayName: '经验糖果L', category: 'training', sprite: '/assets/ui/spirit-logo.svg', effect: '给当前伙伴增加 250 EXP，大幅推进等级成长。', usable: true, exp: 250 },
  'small-horn': { displayName: '小喇叭', category: 'chat', sprite: '/assets/ui/qiwsh-icon.png', effect: '世界频道每日免费发言超过 10 条后，消耗 1 个继续发言。', usable: false },
};

function redactWrongBookAnswers(learning = {}) {
  return {
    ...learning,
    wrongBook: (learning.wrongBook || []).map(({ answer, ...entry }) => entry),
  };
}
function itemView(item = {}) {
  const name = item.name || item.id;
  const meta = localItemMeta[name] || itemByName.get(name) || {};
  const category = meta.category || item.category || (String(name).includes('ball') ? 'standard-balls' : 'item');
  const isBall = category.includes('balls') || Object.keys(wildBallRules).includes(name) || String(name).includes('ball');
  const isEvolution = category === 'evolution' || ['stone', 'scale', 'coat', "rock"].some(x => String(name).includes(x));
  const staleRewardEffect = !item.effect || item.effect === '学习挑战奖励';
  return {
    ...item,
    id: item.id || meta.id || `local-${name}`,
    name,
    displayName: meta.displayName || item.displayName || String(name || '').split('-').map(x => x ? x[0].toUpperCase() + x.slice(1) : x).join(' '),
    category,
    qty: Number(item.qty || 0),
    sprite: item.sprite || meta.sprite || '/assets/ui/qiwsh-icon.png',
    effect: staleRewardEffect ? (meta.effect || (isBall ? '野外捕捉时消耗；越高级的球捕捉率越高。' : isEvolution ? '满足进化条件时在进化面板消耗。' : '学习与冒险获得的本地道具。')) : item.effect,
    usable: !!meta.usable,
    useAction: meta.usable ? 'give-exp' : (isBall ? 'wild-catch' : isEvolution ? 'evolution' : 'passive'),
    exp: meta.exp || 0,
  };
}
// publicUser 用于 /api/me 和 /api/register/login 返回—— self 视角，phone 返回完整值。
// 好友/聊天/排行榜场景必须用 publicUserLite（已刻意不暴露 phone）。
// v1.4.2 韩明：第 20 坑第 3 次复发治本（NG："V3 升档了海岸显示 v3，但会员中心还是免费 + V3 按钮还能点"）
// 链路：stub-auto-pay 真升档 u.profile.membership = u.membership = { tier:'v3', expiresAt }，
//   /api/membership/me 走 buildMeResponse 能返回 tier='v3'（海岸读这个端点正确显示）
//   /api/me 走 publicUser，但 publicUser 历史只暴露 `profile: u.profile`，**根本没顶层 membership 字段**
//   → 前端 app.js renderUser() 读 `state.user.membership?.tier` 永远 undefined → 回落 'free'
//   → memberTier='free' → V3 按钮 disabled 判定 currentTier==='v3' 不命中 → V3 仍可点
// 修：publicUser 输出 membership 顶层（来自 profile.membership 兜底 u.membership）+ membershipTier 标量
// （前端许斌已加 fallback：state.user.membership?.tier || state.user.membershipTier）
function publicUser(u, { redactWrongBook = false } = {}) {
  // 收口 membership 安全形状：profile.membership 优先，回落 u.membership 顶层，最末兜底 free 默认
  const rawM = (u.profile && typeof u.profile === 'object' && u.profile.membership)
    || (u.membership && typeof u.membership === 'object' ? u.membership : null);
  const safeM = rawM && typeof rawM === 'object'
    ? {
        tier: String(rawM.tier || 'free').toLowerCase(),
        expiresAt: rawM.expiresAt || null,
        autoRenew: !!rawM.autoRenew,
        purchasedAt: rawM.purchasedAt || null,
      }
    : { tier: 'free', expiresAt: null, autoRenew: false, purchasedAt: null };
  // 过期降级：tier 非 free 但 expiresAt 已过期 → 视作 free（与 getUserMembershipTier 行为一致）
  if (safeM.tier !== 'free' && safeM.expiresAt) {
    const exp = new Date(safeM.expiresAt).getTime();
    if (!Number.isFinite(exp) || exp <= Date.now()) {
      safeM.tier = 'free';
      safeM.expiresAt = null;
    }
  }
  return { id: u.id, username: u.username, phone: u.phone || null, role: u.role, verifyStatus: u.verifyStatus || 'approved', profile: u.profile, learning: redactWrongBook ? redactWrongBookAnswers(u.learning) : u.learning, learningRecommendations: buildLearningRecommendations(u), achievements: evaluateAchievements(u), daily: dailyTaskStatus(u), battleStats: normalizeBattleStats(u.battleStats || defaultBattleStats()), openedStarterBall: !!u.openedStarterBall, pokemon: u.pokemon, bag: (u.bag || []).map(itemView).filter(i => Number(i.qty || 0) > 0), pokedexSummary: buildPokedexView(u, pokemon).summary, schoolId: u.schoolId || null, schoolRole: u.schoolRole || null, mode: u.mode === 'school' ? 'school' : 'casual', parentalConsent: !!u.parentalConsent, guardianUserIds: Array.isArray(u.guardianUserIds) ? u.guardianUserIds : [], teacherUserId: u.teacherUserId ?? null, disabled: !!u.disabled, createdAt: u.createdAt, gradeLevel: u.gradeLevel || null, position: u.position || null, avatarId: Number(u.avatarId) || 1, guardianUserId: u.guardianUserId ?? null, dependentUserIds: Array.isArray(u.dependentUserIds) ? u.dependentUserIds : [], dailyPlayTimeLimitMin: u.dailyPlayTimeLimitMin ?? null, todayPlayTimeMin: Number(u.todayPlayTimeMin) || 0, todayPlayDate: u.todayPlayDate || null, coins: Number(u.coins) || 0, bound: !!u.bound, membership: safeM, membershipTier: safeM.tier };
}
// v1.3.48 韩明：admin 视图加更多字段：verifyStatus / verifyMaterials / verifyRequestedAt / lastActiveAt / classId / className / lastLoginAt
function adminUserView(db, u) {
  const school = u.schoolId ? db.schools.find(s => Number(s.id) === Number(u.schoolId)) : null;
  const cls = u.classId ? (Array.isArray(db.classes) ? db.classes.find(c => Number(c.id) === Number(u.classId)) : null) : null;
  return {
    ...publicUser(u),
    schoolName: school?.name || null,
    classId: u.classId || null,
    className: cls?.name || null,
    pokemonCount: (u.pokemon || []).length,
    bagCount: (u.bag || []).reduce((n, i) => n + Number(i.qty || 1), 0),
    messageCount: (db.chatMessages || []).filter(m => m.userId === u.id).length,
    membershipTier: getUserMembershipTier(u),
    verifyStatus: u.verifyStatus || 'approved',
    verifyMaterials: u.verifyMaterials || null,
    verifyRequestedAt: u.verifyRequestedAt || null,
    verifyReviewedAt: u.verifyReviewedAt || null,
    verifyReviewedBy: u.verifyReviewedBy || null,
    verifyReason: u.verifyReason || null,
    lastActiveAt: u.lastActiveAt || null,
    lastLoginAt: u.lastLoginAt || null,
    totalAnswered: Number(u.learning?.totalAnswered || 0),
    correctAnswered: Number(u.learning?.correctAnswered || 0),
    dependentUserIds: Array.isArray(u.dependentUserIds) ? u.dependentUserIds : [],
  };
}
// v1.3.1 许斌 2026-05-24：lastActiveAt 节流写入。
// 背景：admin-extra.mjs dashboard.onlineUsers 算法依赖 db.users[].lastActiveAt（5min 窗口）。
// 若每次 requireAuth 都 saveDb 会导致写放大（前端轮询 + 战斗 + 学习高频接口）。
// 节流策略：in-memory cache 记录每个 userId 最近一次「计划写入时刻」，30s 内重复请求只在 cache 命中跳过，
// 30s 后才走 mutateDb 真正落盘 ISO 时间戳。lastActiveAt 数据对仪表盘只需分钟级精度，30s 完全够用。
// 性能：peak 100 在线用户 × 2 req/s × 30s 窗口 → 持久化频率从 6000/min 降到 ≤200/min（×30 降幅）。
const lastActiveCache = new Map();
const ACTIVE_PERSIST_THROTTLE_MS = 30 * 1000;
async function touchLastActive(userId) {
  const now = Date.now();
  const last = lastActiveCache.get(userId) || 0;
  if (now - last < ACTIVE_PERSIST_THROTTLE_MS) return; // 节流：30s 内只落盘一次
  lastActiveCache.set(userId, now);
  await mutateDb(async db => {
    const u = db.users.find(x => x.id === userId);
    if (u) u.lastActiveAt = new Date(now).toISOString();
  });
}
// v1.7.x 陆衡：学生每年 9/1 自动升一个年级（惰性升级，登录/加载时补齐）。
// 仅对学生身份（isPromotableStudent）执行；computeGradePromotion 自身幂等，无变化不写库。
// 在 mutateDb 内重新取最新 user 计算并落库 profile.grade + profile.lastGradePromotedYear。
// defensive：任何异常都不阻塞调用方（登录/拉取资料不能因升级失败而 500）。
async function promoteGradeIfDue(userId) {
  try {
    await mutateDb(async db => {
      const u = db.users.find(x => x.id === userId);
      if (!u || !isPromotableStudent(u)) return;
      const r = computeGradePromotion(u.profile, new Date());
      if (!r.promoted) return;
      u.profile.grade = r.grade;
      u.profile.lastGradePromotedYear = r.lastGradePromotedYear;
    });
  } catch (_) { /* defensive：不阻塞登录 / /api/me */ }
}

// Native client auth (iOS SwiftUI / StoreKit app).
// Web continues to use httpOnly cookie + CSRF. Native clients can request a
// Bearer token at login/register and store it in Keychain. Only the sha256 hash
// is persisted in db.users[].apiTokens; plaintext tokens are returned once.
const API_TOKEN_TTL_MS = 30 * 24 * 3600 * 1000;
const API_TOKEN_MAX_PER_USER = 6;
function hasBearerAuth(req) {
  return /^Bearer\s+\S+/i.test(String(req.get?.('authorization') || ''));
}
function bearerTokenFromReq(req) {
  const m = String(req.get?.('authorization') || '').match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : '';
}
function apiTokenHash(token) {
  return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}
function shouldIssueApiToken(req) {
  const body = req.body || {};
  const client = String(body.client || body.platform || '').toLowerCase();
  return body.issueApiToken === true || client === 'native' || client === 'ios' || client === 'iphone';
}
function isNativeTokenIssueRequest(req) {
  return (req.path === '/api/login' || req.path === '/api/register') && shouldIssueApiToken(req);
}
function issueApiTokenForUser(user, { platform = 'ios', label = 'native-app' } = {}) {
  const now = Date.now();
  const token = `qwish_${crypto.randomBytes(32).toString('base64url')}`;
  const rec = {
    id: crypto.randomUUID(),
    tokenHash: apiTokenHash(token),
    label: String(label || 'native-app').slice(0, 40),
    platform: String(platform || 'native').slice(0, 20),
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + API_TOKEN_TTL_MS).toISOString(),
    revokedAt: null,
    lastUsedAt: null,
  };
  const active = Array.isArray(user.apiTokens)
    ? user.apiTokens.filter(t => t && !t.revokedAt && new Date(t.expiresAt || 0).getTime() > now)
    : [];
  active.push(rec);
  user.apiTokens = active.slice(-API_TOKEN_MAX_PER_USER);
  return { token, tokenType: 'Bearer', expiresAt: rec.expiresAt, id: rec.id };
}
async function attachApiTokenSession(req, res, next) {
  const token = bearerTokenFromReq(req);
  if (!token) return next();
  try {
    const hash = apiTokenHash(token);
    const now = Date.now();
    const db = await loadDb();
    let matchedUser = null;
    let matchedToken = null;
    for (const u of (db.users || [])) {
      const tok = (u.apiTokens || []).find(t =>
        t && !t.revokedAt && String(t.tokenHash || '') === hash && new Date(t.expiresAt || 0).getTime() > now
      );
      if (tok) {
        matchedUser = u;
        matchedToken = tok;
        break;
      }
    }
    if (!matchedUser || matchedUser.disabled) {
      req.__apiTokenInvalid = true;
      return next();
    }
    req.__apiTokenAuth = {
      userId: matchedUser.id,
      role: matchedUser.role || 'student',
      tokenId: matchedToken.id || null,
      tokenHash: hash,
    };
    // Compatibility bridge: most existing routes read req.session.userId.
    req.session.userId = matchedUser.id;
    req.session.role = matchedUser.role || 'student';
    req.session.__apiToken = true;
    return next();
  } catch (err) {
    return next(err);
  }
}
async function revokeCurrentApiToken(req) {
  const auth = req.__apiTokenAuth;
  if (!auth?.tokenHash || !auth.userId) return false;
  let revoked = false;
  await mutateDb(async db => {
    const user = (db.users || []).find(u => Number(u.id) === Number(auth.userId));
    if (!user || !Array.isArray(user.apiTokens)) return;
    const tok = user.apiTokens.find(t => String(t.tokenHash || '') === String(auth.tokenHash) && !t.revokedAt);
    if (!tok) return;
    tok.revokedAt = new Date().toISOString();
    revoked = true;
    db.audit = Array.isArray(db.audit) ? db.audit : [];
    db.audit.push({ at: tok.revokedAt, type: 'native-api-token-revoke', userId: user.id, tokenId: tok.id || null });
  });
  return revoked;
}
async function requireActiveUser(req, res, next) {
  if (!req.session.userId) return res.status(401).json({ error: '未登录' });
  const db = await loadDb();
  const user = db.users.find(u => u.id === req.session.userId);
  if (!user || user.disabled) return res.status(403).json({ error: '账号已停用' });
  // 触发节流的 lastActiveAt 持久化，**不阻塞** req（cache miss 时 background fire-and-forget）
  touchLastActive(user.id).catch(err => console.error('[touch-last-active]', err));
  next();
}
function requireAuth(req, res, next) { requireActiveUser(req, res, next).catch(next); }
function requireNativeAuth(req, res, next) {
  if (!hasBearerAuth(req) || req.__apiTokenInvalid || !req.__apiTokenAuth?.userId || !req.session?.__apiToken) {
    return res.status(401).json({ error: '需要有效的原生 Bearer token' });
  }
  requireAuth(req, res, next);
}
function requireAdmin(req, res, next) {
  (async () => {
    if (!req.session.userId || req.session.role !== 'admin') return res.status(403).json({ error: '需要管理员权限' });
    const db = await loadDb();
    const user = db.users.find(u => u.id === req.session.userId);
    if (!user || user.disabled || user.role !== 'admin') return res.status(403).json({ error: user?.disabled ? '账号已停用' : '需要管理员权限' });
    // v1.3.47 张策 PM hotfix（NG："当前在线人数也是假的永远是 0"）：
    // admin 访问 admin 接口时也触发 lastActiveAt 更新，否则 admin 自己开仪表盘时自己不算在线。
    touchLastActive(user.id).catch(err => console.error('[touch-last-active-admin]', err));
    next();
  })().catch(next);
}

// Dual-mode middlewares (Phase A). See docs/PRODUCT_DUAL_MODE_v1.md section 5.2.
// All three short-circuit when PET_PARADISE_DISABLE_MODE_GATING === '1' so existing
// tests / dev flows that pre-date the dual-mode rollout keep passing.
function __modeGatingDisabled() { return process.env.PET_PARADISE_DISABLE_MODE_GATING === '1'; }
function requireSchoolMode(req, res, next) {
  if (__modeGatingDisabled()) return next();
  (async () => {
    if (!req.session.userId) return res.status(401).json({ error: '未登录' });
    const db = await loadDb();
    const user = db.users.find(u => u.id === req.session.userId);
    if (!user || user.disabled) return res.status(403).json({ error: '账号已停用' });
    if (user.mode !== 'school') return res.status(403).json({ error: '该功能仅校园版账号可用', code: 'MODE_REQUIRES_SCHOOL' });
    next();
  })().catch(next);
}
function requireCasualMode(req, res, next) {
  if (__modeGatingDisabled()) return next();
  (async () => {
    if (!req.session.userId) return res.status(401).json({ error: '未登录' });
    const db = await loadDb();
    const user = db.users.find(u => u.id === req.session.userId);
    if (!user || user.disabled) return res.status(403).json({ error: '账号已停用' });
    if (user.mode !== 'casual') return res.status(403).json({ error: '该功能未对当前账号开放', code: 'MODE_REQUIRES_CASUAL' });
    next();
  })().catch(next);
}
function requireAdultOrConsent(req, res, next) {
  if (__modeGatingDisabled()) return next();
  (async () => {
    if (!req.session.userId) return res.status(401).json({ error: '未登录' });
    const db = await loadDb();
    const user = db.users.find(u => u.id === req.session.userId);
    if (!user || user.disabled) return res.status(403).json({ error: '账号已停用' });
    const age = Number(user.profile?.age);
    const adult = Number.isFinite(age) && age >= 14;
    const consented = user.parentalConsent === true;
    if (!adult && !consented) return res.status(403).json({ error: '该功能未对当前账号开放', code: 'MODE_REQUIRES_ADULT_OR_CONSENT' });
    // school-mode users with parentalConsent are explicitly allowed by the doc's signature.
    next();
  })().catch(next);
}

// NG v1.0 多角色 + 监护人中间件（陆衡 ADR + 韩明实现）。
// requireBound：未走过 /api/me/bind 的用户拒绝进入主玩法。许斌前端会拦截 403
// + code=NEEDS_BIND 跳到绑定页。requireGuardianOf 用 self.dependentUserIds 校验
// 双向绑定关系（不允许只看 child.guardianUserId — 避免单向数据导致越权）。
function requireBound(req, res, next) {
  if (__modeGatingDisabled()) return next();
  (async () => {
    if (!req.session.userId) return res.status(401).json({ error: '未登录' });
    const db = await loadDb();
    const user = db.users.find(u => u.id === req.session.userId);
    if (!user || user.disabled) return res.status(403).json({ error: '账号已停用' });
    if (!user.bound) return res.status(403).json({ error: '请先完成账号信息绑定', code: 'NEEDS_BIND', redirect: '/bind' });
    next();
  })().catch(next);
}
function requireGuardianOf(paramName = 'childId') {
  return (req, res, next) => {
    (async () => {
      if (!req.session.userId) return res.status(401).json({ error: '未登录' });
      const childId = Number(req.params[paramName]);
      if (!Number.isFinite(childId)) return res.status(400).json({ error: '参数错误' });
      const db = await loadDb();
      const self = db.users.find(u => u.id === req.session.userId);
      if (!self || self.disabled) return res.status(403).json({ error: '账号已停用' });
      const deps = Array.isArray(self.dependentUserIds) ? self.dependentUserIds.map(Number) : [];
      if (!deps.includes(childId)) return res.status(403).json({ error: '无监护权限', code: 'NOT_GUARDIAN' });
      next();
    })().catch(next);
  };
}

// 多角色枚举白名单 — /api/me/bind 与 PATCH /api/admin/users/:id 共用。
const GRADE_LEVEL_ENUM = ['kindergarten', 'g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'mg1', 'mg2', 'mg3', 'hg1', 'hg2', 'hg3', 'college', 'master', 'phd'];
const POSITION_ENUM = ['student', 'parent', 'teacher', 'adult'];
const MINOR_GRADES = new Set(['kindergarten', 'g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'mg1', 'mg2', 'mg3']);
// 头像元数据 — 实际 SVG 由 public/assets/avatars/{id}.svg 提供（叶澜画）。
const AVATAR_CATALOG = [
  { id: 1, name: '小学生男 1', tags: ['student', 'male', 'primary'] },
  { id: 2, name: '小学生男 2', tags: ['student', 'male', 'primary'] },
  { id: 3, name: '小学生女 1', tags: ['student', 'female', 'primary'] },
  { id: 4, name: '小学生女 2', tags: ['student', 'female', 'primary'] },
  { id: 5, name: '初中生男 1', tags: ['student', 'male', 'middle'] },
  { id: 6, name: '初中生男 2', tags: ['student', 'male', 'middle'] },
  { id: 7, name: '初中生女 1', tags: ['student', 'female', 'middle'] },
  { id: 8, name: '初中生女 2', tags: ['student', 'female', 'middle'] },
  { id: 9, name: '高中生男 1', tags: ['student', 'male', 'high'] },
  { id: 10, name: '高中生女 1', tags: ['student', 'female', 'high'] },
  { id: 11, name: '大学生男 1', tags: ['student', 'male', 'college'] },
  { id: 12, name: '大学生女 1', tags: ['student', 'female', 'college'] },
  { id: 13, name: '家长男', tags: ['parent', 'male'] },
  { id: 14, name: '家长女', tags: ['parent', 'female'] },
  { id: 15, name: '老师男', tags: ['teacher', 'male'] },
  { id: 16, name: '老师女', tags: ['teacher', 'female'] },
  { id: 17, name: '成人男', tags: ['adult', 'male'] },
  { id: 18, name: '成人女', tags: ['adult', 'female'] },
  { id: 19, name: '通用头像 1', tags: ['neutral'] },
  { id: 20, name: '通用头像 2', tags: ['neutral'] },
];
function randomPick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function starterBagRewards() { const pool = items.filter(i => i.sprite && !String(i.category || '').includes('balls')).slice(0, 180); const count = 2 + Math.floor(Math.random() * 3); const rewards = Array.from({ length: count }, () => ({ ...randomPick(pool), qty: 1 + Math.floor(Math.random() * 3) })); return [...rewards, ballItem('poke-ball', 5)]; }
function ballItem(name, qty = 1) { const item = items.find(i => i.name === name); return item ? { ...item, qty } : { name, displayName: name.split('-').map(x => x[0]?.toUpperCase() + x.slice(1)).join(' '), category: 'standard-balls', qty, sprite: null, effect: '珍贵的捕捉道具' }; }
function decrementBagItem(user, name, qty = 1) {
  const item = (user.bag || []).find(i => i.name === name && Number(i.qty || 0) >= qty);
  if (!item) return false;
  item.qty -= qty;
  user.bag = (user.bag || []).filter(i => Number(i.qty || 0) > 0);
  return true;
}
function worldChatQuota(user, date = gameDayKey()) {
  user.daily ||= { date, answered: 0, correct: 0, claimed: false };
  if (user.daily.date !== date) user.daily = { date, answered: 0, correct: 0, claimed: false };
  user.daily.worldChat ||= { date, count: 0 };
  if (user.daily.worldChat.date !== date) user.daily.worldChat = { date, count: 0 };
  const freeLimit = 10;
  const count = Number(user.daily.worldChat.count || 0);
  const smallHornCount = (user.bag || []).filter(i => i.name === 'small-horn').reduce((sum, i) => sum + Number(i.qty || 0), 0);
  return { date, count, freeLimit, remainingFree: Math.max(0, freeLimit - count), requiresSmallHorn: count >= freeLimit, smallHornCount };
}
function spendWorldChatQuota(user, { useSmallHorn = false } = {}) {
  const quota = worldChatQuota(user);
  if (!quota.requiresSmallHorn) { user.daily.worldChat.count = quota.count + 1; return { ok: true, usedSmallHorn: false, quota: worldChatQuota(user) }; }
  if (!useSmallHorn) return { ok: false, status: 402, reason: '今日世界频道免费发言已用完，需要消耗 1 个小喇叭。', quota };
  if (!decrementBagItem(user, 'small-horn', 1)) return { ok: false, status: 402, reason: '小喇叭不足，完成高难学习副本有小概率获得。', quota };
  user.daily.worldChat.count = quota.count + 1;
  return { ok: true, usedSmallHorn: true, quota: worldChatQuota(user) };
}
function activePet(user, instanceId) { return user.pokemon.find(p => p.instanceId === instanceId) || user.pokemon.find(p => p.active) || user.pokemon[0]; }

function publicUserLite(u = {}) { return { id: u.id, username: u.username, schoolId: u.schoolId || null, disabled: !!u.disabled, pokemonCount: (u.pokemon || []).length }; }
function friendshipPairKey(a, b) { const pair = [Number(a), Number(b)].sort((x, y) => x - y); return pair.every(Number.isFinite) && pair[0] !== pair[1] ? `${pair[0]}:${pair[1]}` : null; }
function friendshipBetween(db, a, b) { const key = friendshipPairKey(a, b); return key ? (db.friendships || []).find(f => friendshipPairKey(f.requesterId, f.addresseeId) === key) : null; }
function areFriends(db, a, b) { return !!friendshipBetween(db, a, b)?.status?.includes('accepted'); }
function friendView(db, f, viewerId) { const otherId = Number(f.requesterId) === Number(viewerId) ? f.addresseeId : f.requesterId; const other = db.users.find(u => Number(u.id) === Number(otherId)); return { id: f.id, status: f.status, direction: Number(f.requesterId) === Number(viewerId) ? 'outgoing' : 'incoming', user: other ? publicUserLite(other) : { id: otherId, username: 'unknown' }, createdAt: f.createdAt, updatedAt: f.updatedAt }; }
function readonlyFriendPokemon(u = {}) { return (u.pokemon || []).map(pet => { const species = pokemonById.get(Number(pet.pokemonId)) || {}; return { instanceId: pet.instanceId, pokemonId: pet.pokemonId, nickname: pet.nickname, level: pet.level, friendship: pet.friendship, active: !!pet.active, obtainedAt: pet.obtainedAt, source: pet.source, displayName: species.displayName || species.name || pet.nickname, types: species.types || [], sprites: species.sprites || {}, canInteract: false, canPlayCry: false, cry: null }; }); }
function privateMessageView(db, m = {}) { const from = db.users.find(u => Number(u.id) === Number(m.fromUserId)); const to = db.users.find(u => Number(u.id) === Number(m.toUserId)); return { id: m.id, fromUserId: m.fromUserId, toUserId: m.toUserId, fromUsername: from?.username || 'unknown', toUsername: to?.username || 'unknown', content: m.content, createdAt: m.createdAt }; }
function battleHistoryView(db, h = {}) {
  const challenger = db.users.find(u => Number(u.id) === Number(h.challengerUserId));
  const opponent = db.users.find(u => Number(u.id) === Number(h.opponentUserId));
  const battle = h.battle || {};
  return {
    id: h.id,
    scope: h.scope || 'friend',
    createdAt: h.createdAt || h.at,
    challenger: challenger ? publicUserLite(challenger) : { id: h.challengerUserId, username: 'unknown' },
    opponent: opponent ? publicUserLite(opponent) : { id: h.opponentUserId, username: 'unknown' },
    winner: h.winner || battle.winner || 'unknown',
    resultForChallenger: h.winner === 'draw' ? 'draw' : h.winner === 'challenger' ? 'win' : h.winner === 'opponent' ? 'loss' : 'unknown',
    reward: h.reward || null,
    battle: {
      mode: battle.mode || 'friend-battle',
      winner: battle.winner || h.winner || 'unknown',
      challengerPower: battle.challengerPower,
      opponentPower: battle.opponentPower,
      challengerHp: battle.challengerHp,
      challengerMaxHp: battle.challengerMaxHp,
      opponentHp: battle.opponentHp,
      opponentMaxHp: battle.opponentMaxHp,
      log: Array.isArray(battle.log) ? battle.log.slice(-3) : [],
    },
  };
}
function friendBattleStats(user = {}) { user.battleStats = normalizeBattleStats(user.battleStats || defaultBattleStats()); return user.battleStats.friend; }
function recordFriendBattleStats(user, outcome, points = 0, at = new Date().toISOString()) {
  const stats = friendBattleStats(user);
  stats.total += 1;
  if (outcome === 'win') stats.wins += 1;
  else if (outcome === 'loss') stats.losses += 1;
  else stats.draws += 1;
  stats.points += Number(points || 0);
  stats.lastBattleAt = at;
  return stats;
}
function applyFriendBattleReward({ winnerUser, winnerPet, winnerRole, battle } = {}) {
  if (!winnerUser || !winnerPet || winnerRole !== 'challenger') return null;
  const reward = { winner: winnerRole, userId: winnerUser.id, petInstanceId: winnerPet.instanceId, exp: 12, friendship: 2, points: 3 };
  winnerPet.exp = Number(winnerPet.exp || 0) + reward.exp;
  winnerPet.friendship = Number(winnerPet.friendship || 0) + reward.friendship;
  recordFriendBattleStats(winnerUser, 'win', reward.points, battle.at);
  return reward;
}
function friendBattleCooldown(db, a, b, now = Date.now()) {
  const cooldownMs = 60_000;
  const key = friendshipPairKey(a, b);
  const latest = (db.battleHistory || [])
    .filter(h => (h.scope || 'friend') === 'friend' && friendshipPairKey(h.challengerUserId, h.opponentUserId) === key)
    .map(h => new Date(h.createdAt || h.at || h.battle?.at || 0).getTime())
    .filter(Number.isFinite)
    .sort((x, y) => y - x)[0];
  if (!latest) return { ok: true, seconds: 0, retryAt: null };
  const remaining = cooldownMs - (now - latest);
  return remaining > 0 ? { ok: false, seconds: Math.ceil(remaining / 1000), retryAt: new Date(latest + cooldownMs).toISOString() } : { ok: true, seconds: 0, retryAt: null };
}
function friendBattleSummaryForUser(histories = [], userId) {
  const summary = { total: histories.length, wins: 0, losses: 0, draws: 0 };
  for (const h of histories) {
    const winner = h.winner || h.battle?.winner;
    if (winner === 'draw') summary.draws += 1;
    else if ((winner === 'challenger' && Number(h.challengerUserId) === Number(userId)) || (winner === 'opponent' && Number(h.opponentUserId) === Number(userId))) summary.wins += 1;
    else if (winner === 'challenger' || winner === 'opponent') summary.losses += 1;
  }
  return summary;
}
function paginationView(page, pageSize, total) { const pageCount = Math.max(1, Math.ceil(total / pageSize)); return { page, pageSize, total, pageCount, hasPrev: page > 1, hasNext: page < pageCount }; }

function safeQuestion(q) {
  // P0 题型扩展（韩明 / 2026-05-24）：剥离所有真值字段。
  // - single-choice: answer
  // - fill-in-blank: answer + answers
  // - true-false: answer
  // - short-answer: answer + keywords + minKeywords + sampleAnswer（参考答案只在结算时显示）
  // P3 排序题（张策 PM hotfix / 2026-05-24）：correctOrder 也是真值，必须剥离
  const { answer, answers, keywords, minKeywords, sampleAnswer, correctOrder, ...safe } = q || {};
  return safe;
}
// v1.7.2 陆衡（副本无题治本守卫）：剔除结构上无法被前端渲染成「可作答卡片」的题。
// 前端 renderQuestion：type 缺省 / single-choice → 渲染 choices 按钮；其它题型有各自输入控件。
// 不可作答的情形：① prompt 为空（守卫已有，这里一并兜住）；② single-choice/缺省 type 但 choices 不足 2 个
// （只剩题干、零按钮的死卡，正是 NG "只显示奖励没题目" 的观感）。其它题型放行（input/对错/排序自带控件）。
// 返回过滤后的数组；调用方若过滤后为空会自动落 math 兜底。
function filterRenderableQuestions(questions) {
  if (!Array.isArray(questions)) return questions;
  return questions.filter(q => {
    if (!q || !q.prompt || !String(q.prompt).trim()) return false;
    const type = q.type || 'single-choice';
    if (type === 'single-choice') {
      return Array.isArray(q.choices) && q.choices.filter(c => c != null && String(c).trim() !== '').length >= 2;
    }
    if (type === 'order') {
      return Array.isArray(q.items) && q.items.length >= 2;
    }
    // fill-in-blank / true-false / short-answer：自带输入控件，题干非空即可作答。
    return true;
  });
}
function displayCorrectAnswer(q) {
  // 用于结算 / 错题本显示。boolean → "对"/"错"；short-answer 用 sampleAnswer；
  // order → 真值顺序拼接（generateQuestionSet 把 sorted.join(' → ') 存到了 q.answer）；其他 → String(answer)。
  if (!q) return '';
  if (q.type === 'true-false') return q.answer ? '对' : '错';
  if (q.type === 'short-answer') return String(q.sampleAnswer ?? q.answer ?? '');
  if (q.type === 'order') return String(q.answer ?? (Array.isArray(q.items) && Array.isArray(q.correctOrder) ? q.correctOrder.map(idx => q.items[idx]).join(' → ') : ''));
  return String(q.answer ?? '');
}
function safeWildPokemon(p) { return { id: p.id, name: p.name, displayName: p.displayName, types: p.types, sprites: p.sprites, totalStats: p.totalStats, rarity: p.rarity, specialKind: p.specialKind || null, zodiacAnimal: p.zodiacAnimal || null, fleeOnAttack: !!p.fleeOnAttack, fusionOnly: !!p.fusionOnly }; }
function wildMapManifest() {
  try {
    const raw = JSON.parse(readFileSync(path.join(PUBLIC, 'data/wild-map.json'), 'utf8'));
    return {
      ...raw,
      zones: Array.isArray(raw?.zones) ? raw.zones : [],
      nodes: Array.isArray(raw?.nodes) ? raw.nodes : [],
    };
  } catch {
    return { zones: [], nodes: [] };
  }
}
function findWildNode(nodeId) {
  const id = String(nodeId || '').trim();
  if (!id) return null;
  return wildMapManifest().nodes.find(node => String(node?.id || '') === id) || null;
}
function addWildBagItem(user, name, qty = 1) {
  if (!name || qty <= 0) return null;
  user.bag = Array.isArray(user.bag) ? user.bag : [];
  const meta = itemByName.get(name) || { name };
  const itemId = meta.id != null ? Number(meta.id) : null;
  const existing = user.bag.find(item => bagEntryName(item) === name || (itemId != null && Number(item?.id) === itemId));
  if (existing) {
    existing.qty = Number(existing.qty || 0) + qty;
    for (const [key, value] of Object.entries(meta)) if (existing[key] == null && value != null) existing[key] = value;
    if (!existing.name) existing.name = name;
  }
  else user.bag.push({ ...meta, name, qty });
  return { ...meta, name, qty };
}
const WILD_EXPLORE_ITEM_REWARDS = [
  { name: 'poke-ball', qty: 1, weight: 34 },
  { name: 'great-ball', qty: 1, weight: 16 },
  { name: 'ultra-ball', qty: 1, weight: 5 },
  { name: 'potion', qty: 1, weight: 22 },
  { name: 'super-potion', qty: 1, weight: 10 },
  { name: 'revive', qty: 1, weight: 4 },
  { name: 'rare-candy', qty: 1, weight: 5 },
  { name: 'sun-stone', qty: 1, weight: 1 },
  { name: 'moon-stone', qty: 1, weight: 1 },
  { name: 'fire-stone', qty: 1, weight: 1 },
  { name: 'water-stone', qty: 1, weight: 1 },
  { name: 'leaf-stone', qty: 1, weight: 1 },
];
function pickWildExploreItemReward() {
  const total = WILD_EXPLORE_ITEM_REWARDS.reduce((sum, item) => sum + Number(item.weight || 0), 0);
  let roll = Math.random() * Math.max(1, total);
  for (const item of WILD_EXPLORE_ITEM_REWARDS) {
    roll -= Number(item.weight || 0);
    if (roll <= 0) return item;
  }
  return WILD_EXPLORE_ITEM_REWARDS[0];
}
function clearWildEncounterBuffs(progress, regionId) {
  if (!progress?.buffs || !regionId) return;
  for (const key of ['rareTrace', 'starSurge']) {
    if (progress.buffs[key]?.regionId === regionId) progress.buffs[key] = null;
  }
}
const wildCatchRates = (p, hpRatio = null, evolvedAfterBattle = false) => Object.fromEntries(Object.keys(wildBallRules).map(ball => [ball, catchChance({ pokemon: p, ball, hpRatio, evolvedAfterBattle })]));
const ZODIAC_WILD_BLOCK_MESSAGE = '生肖灵兽无法在野外捕捉，只能通过合成或星辉商城抽卡获得';
function canWildEncounterCreature(c = {}) {
  return !!(c && Number(c.id) > 0 && !isZodiacSpecialPokemon(c) && !c.fusionOnly);
}
function publicWildCreature(c = {}) {
  return {
    id: c.id,
    name: c.name,
    displayName: c.displayName,
    types: Array.isArray(c.types) ? c.types : [],
    rarity: c.rarity,
    spritePath: c.spritePath || `/assets/creatures/${c.id}.png`,
    baseStats: c.baseStats || c.stats || {},
    description: c.description || '',
  };
}
const COOP_DUNGEON_TTL_MS = 60 * 60 * 1000;
function coopSessionParticipantIds(session = {}) { return [Number(session.hostUserId), Number(session.partnerUserId)].filter(Number.isFinite); }
function coopSessionStatus(session = {}, now = new Date()) {
  if (['cancelled', 'completed', 'expired'].includes(session.status)) return session.status;
  const expiresAt = new Date(session.expiresAt || 0).getTime();
  return Number.isFinite(expiresAt) && expiresAt <= now.getTime() ? 'expired' : (session.status || 'invited');
}
function visibleCoopSession(db, sessionId, userId) {
  const session = (db.coopDungeonSessions || []).find(s => String(s.id) === String(sessionId));
  return session && coopSessionParticipantIds(session).includes(Number(userId)) ? session : null;
}
function assertCoopUsable(session, now = new Date()) {
  const status = coopSessionStatus(session, now);
  if (status === 'expired') throw Object.assign(new Error('共同副本邀请已过期'), { status: 410 });
  if (status === 'cancelled') throw Object.assign(new Error('共同副本已取消'), { status: 409 });
  if (status === 'completed') throw Object.assign(new Error('共同副本已完成'), { status: 409 });
  return status;
}
function coopSubmissionView(db, submission = {}) {
  const user = db.users.find(u => Number(u.id) === Number(submission.userId));
  return { user: user ? publicUserLite(user) : { id: submission.userId, username: 'unknown' }, correct: Number(submission.correct || 0), total: Number(submission.total || 0), accuracy: Number(submission.accuracy || 0), petInstanceId: submission.petInstanceId || null, submittedAt: submission.submittedAt };
}
function coopSessionView(db, session = {}, viewerId) {
  const host = db.users.find(u => Number(u.id) === Number(session.hostUserId));
  const partner = db.users.find(u => Number(u.id) === Number(session.partnerUserId));
  const status = coopSessionStatus(session);
  const isHost = Number(viewerId) === Number(session.hostUserId);
  const isPartner = Number(viewerId) === Number(session.partnerUserId);
  const dungeon = dungeonLessonConfig(String(session.dungeonId || 'math-forest'));
  return {
    id: session.id,
    status,
    dungeon,
    host: host ? publicUserLite(host) : { id: session.hostUserId, username: 'unknown' },
    partner: partner ? publicUserLite(partner) : { id: session.partnerUserId, username: 'unknown' },
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    expiresAt: session.expiresAt,
    joinedAt: session.joinedAt || null,
    startedAt: session.startedAt || null,
    cancelledAt: session.cancelledAt || null,
    completedAt: session.completedAt || null,
    result: session.result ? { ...session.result, submissions: (session.result.submissions || []).map(s => coopSubmissionView(db, s)) } : null,
    permissions: {
      canJoin: isPartner && status === 'invited',
      canStart: isHost && status === 'ready',
      canCancel: (isHost || isPartner) && ['invited', 'ready', 'in-progress'].includes(status),
      canSubmitResult: (isHost || isPartner) && status === 'in-progress',
    },
  };
}
function applyCoopDungeonResultReward(user, pet, submission, now = new Date().toISOString()) {
  if (!user || !pet) return null;
  const correct = Number(submission.correct || 0);
  const total = Math.max(1, Number(submission.total || 1));
  const exp = Math.max(5, correct * 4 + Math.round((correct / total) * 8));
  const friendship = correct >= Math.ceil(total * 0.6) ? 2 : 1;
  pet.exp = Number(pet.exp || 0) + exp;
  pet.friendship = Number(pet.friendship || 0) + friendship;
  return { userId: user.id, petInstanceId: pet.instanceId, exp, friendship, awardedAt: now };
}

function normalizeInviteCode(value = '') { return String(value || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24); }
function generateInviteCode(db, seed = 'PP') {
  const prefix = normalizeInviteCode(seed).replace(/-/g, '').slice(0, 6) || 'PP';
  for (let i = 0; i < 20; i++) {
    const code = `${prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    if (!(db.schools || []).some(s => normalizeInviteCode(s.inviteCode) === code)) return code;
  }
  return `PP-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
}
function schoolPublic(s = {}, { includeInviteCode = false } = {}) { return { id: s.id, name: s.name, code: s.code, ...(includeInviteCode ? { inviteCode: s.inviteCode || '' } : {}), city: s.city || '', description: s.description || '', active: s.active !== false, createdAt: s.createdAt, createdBy: s.createdBy || null }; }
function assertActiveSchool(db, schoolId) {
  if (!schoolId) return null;
  const id = Number(schoolId);
  const school = (db.schools || []).find(s => Number(s.id) === id && s.active !== false);
  if (!school) throw Object.assign(new Error('校园不存在或未启用'), { status: 400 });
  return school;
}
function assertActiveSchoolInvite(db, inviteCode) {
  const code = normalizeInviteCode(inviteCode);
  if (!code) return null;
  const school = (db.schools || []).find(s => normalizeInviteCode(s.inviteCode || s.code) === code && s.active !== false);
  if (!school) throw Object.assign(new Error('邀请码无效或校园未启用'), { status: 400 });
  return school;
}
function safeChatMessage(db, m = {}) {
  const user = db.users.find(u => u.id === m.userId);
  const school = m.schoolId ? db.schools.find(s => s.id === m.schoolId) : null;
  return { id: m.id, channel: m.channel, schoolId: m.schoolId || null, schoolName: school?.name || null, userId: m.userId, username: user?.username || 'unknown', content: m.content, likes: m.likes || [], likeCount: (m.likes || []).length, hidden: !!m.hidden, createdAt: m.createdAt };
}
// 陆衡 2026-05-24（Bug 35 admin N+1）：旧实现对每个 school 都全量 filter users/
// chatMessages，M 校 × N 用户 = M*N 次比较。100 校 × 10k 用户 = 100 万次。
// 一次性按 schoolId 分桶后 O(N+M)。schoolAdminView 接受可选预聚合 buckets，
// 单 school 调用回退到原全扫（保持兼容）。
function buildSchoolBuckets(db) {
  const userBySchool = new Map();
  const msgBySchool = new Map();
  for (const u of (db.users || [])) {
    const k = Number(u.schoolId);
    if (!Number.isFinite(k)) continue;
    if (!userBySchool.has(k)) userBySchool.set(k, []);
    userBySchool.get(k).push(u);
  }
  for (const m of (db.chatMessages || [])) {
    const k = Number(m.schoolId);
    if (!Number.isFinite(k)) continue;
    msgBySchool.set(k, (msgBySchool.get(k) || 0) + 1);
  }
  return { userBySchool, msgBySchool };
}
function schoolAdminView(db, s = {}, buckets = null) {
  const sid = Number(s.id);
  const members = buckets ? (buckets.userBySchool.get(sid) || []) : (db.users || []).filter(u => Number(u.schoolId) === sid);
  const messageCount = buckets ? (buckets.msgBySchool.get(sid) || 0) : (db.chatMessages || []).filter(m => Number(m.schoolId) === sid).length;
  return { ...schoolPublic(s, { includeInviteCode: true }), memberCount: members.length, messageCount, members: members.map(u => adminUserView(db, u)) };
}
function adminUsersList(db, query = {}) {
  const search = String(query.search || query.q || '').trim().toLowerCase();
  const rawSchoolId = query.schoolId === undefined ? 'all' : String(query.schoolId || 'all');
  const rawDisabled = query.disabled === undefined ? 'all' : String(query.disabled || 'all');
  const disabled = rawDisabled === 'true' ? true : rawDisabled === 'false' ? false : 'all';
  // v1.3.48 韩明：上限提到 500 以支持 admin 各角色 tab 的"全量列"展示（前端再做客户端分页）；
  // 默认仍 10 保留旧行为。
  const pageSize = Math.max(1, Math.min(500, Number.parseInt(query.pageSize || '10', 10) || 10));
  // v1.3.48 韩明：支持 role 过滤（admin/student/teacher/homeroom/principal/parent/guardian/edu-official）
  const roleFilter = query.role ? String(query.role).toLowerCase() : null;
  // v1.3.48 韩明：支持 verifyStatus 过滤（pending/approved/rejected）
  const verifyFilter = query.verifyStatus ? String(query.verifyStatus).toLowerCase() : null;
  let users = db.users.map(u => adminUserView(db, u));
  if (search) users = users.filter(u => [u.username, u.phone, u.role, u.schoolName, u.schoolId, u.id].some(v => String(v ?? '').toLowerCase().includes(search)));
  if (rawSchoolId === 'none') users = users.filter(u => !u.schoolId);
  else if (rawSchoolId !== 'all') users = users.filter(u => Number(u.schoolId) === Number(rawSchoolId));
  if (disabled !== 'all') users = users.filter(u => !!u.disabled === disabled);
  if (roleFilter) {
    // homeroom / homeroomTeacher 互通；edu-official / edu_official 互通；parent / guardian 互通
    const aliasMap = {
      homeroom: ['homeroom', 'homeroomTeacher'],
      homeroomteacher: ['homeroom', 'homeroomTeacher'],
      'edu-official': ['edu-official', 'edu_official'],
      edu_official: ['edu-official', 'edu_official'],
      parent: ['parent', 'guardian'],
      guardian: ['parent', 'guardian'],
    };
    const accept = new Set((aliasMap[roleFilter] || [roleFilter]).map(s => s.toLowerCase()));
    users = users.filter(u => accept.has(String(u.role || '').toLowerCase()));
  }
  if (verifyFilter) users = users.filter(u => String(u.verifyStatus || 'approved') === verifyFilter);
  users.sort((a, b) => Number(a.id) - Number(b.id));
  const total = users.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.max(1, Math.min(pageCount, Number.parseInt(query.page || '1', 10) || 1));
  const start = (page - 1) * pageSize;
  return {
    users: users.slice(start, start + pageSize),
    pagination: { page, pageSize, total, pageCount, hasPrev: page > 1, hasNext: page < pageCount },
    filters: { search, schoolId: rawSchoolId === 'all' ? 'all' : rawSchoolId === 'none' ? 'none' : Number(rawSchoolId), disabled, role: roleFilter || 'all', verifyStatus: verifyFilter || 'all' },
  };
}
function canReadChat(user = {}, m = {}) {
  if (m.hidden) return false;
  if (m.channel === 'world') return true;
  if (m.channel === 'school') return !!user.schoolId && Number(user.schoolId) === Number(m.schoolId);
  return false;
}
function diffObjects(before = {}, after = {}, fields = null) {
  const keys = fields || Array.from(new Set([...Object.keys(before || {}), ...Object.keys(after || {})]));
  return keys.reduce((changes, key) => {
    const oldValue = before?.[key];
    const newValue = after?.[key];
    if (JSON.stringify(oldValue) !== JSON.stringify(newValue)) changes[key] = { old: oldValue, new: newValue };
    return changes;
  }, {});
}
function auditActor(db, req) {
  const user = db.users.find(u => u.id === req.session.userId);
  return { userId: req.session.userId, username: user?.username || req.session.username || '' };
}
function learningPathAuditEntry(db, req, { action, pathId, nodeId, before, after, direction, changes }) {
  return { at: new Date().toISOString(), type: action.replaceAll('_', '-'), action, actor: auditActor(db, req), userId: req.session.userId, pathId, nodeId, ...(direction ? { direction } : {}), before, after, changes: changes || diffObjects(before, after) };
}

const app = express();
if (process.env.PET_PARADISE_TRUST_PROXY === '1') {
  app.set('trust proxy', 1);
}
const WORLD_CHAT_LIMIT = 120;
let nextWorldChatId = 1;
// 陆衡 2026-05-24（P2 #6）：进程启动 nonce，避免 server 重启后 id 重置导致
// 前端 localStorage 缓存的旧消息与新消息 id 冲突。
const WORLD_CHAT_PROCESS_NONCE = crypto.randomBytes(4).toString('hex');
const worldChatMessages = [];
function pushWorldChatMessage(msg) { worldChatMessages.push(msg); while (worldChatMessages.length > WORLD_CHAT_LIMIT) worldChatMessages.shift(); return msg; }
function currentWorldMessages() { return worldChatMessages.filter(m => !m.hidden).slice(-80); }

// ===== 安全响应 header（手动设置，避免引入 helmet 包） =====
// R2 audit P0-N1 fix (陆衡发现，韩明实现) -- 上线前必须设置标准安全头。
// 手动设置而非引入 helmet 包：安全头保持显式可审计。
// 注意：script-src 已禁止 inline script / inline event handler。style-src 仍暂时
// 保留 'unsafe-inline'，因为 Web 端还有大量动态 style="" 宽度/布局属性。
app.use((req, res, next) => {
  // 防点击劫持
  res.setHeader('X-Frame-Options', 'DENY');
  // 防 MIME 嗅探
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // Referrer 策略：同源完整、跨源仅 origin
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  // 限制权限（项目不需要相机/麦克风/地理位置/支付）
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  // 防 XSS（旧浏览器，新版浏览器靠 CSP）
  res.setHeader('X-XSS-Protection', '0');
  // CSP：限制 script / style 来源。script-src 不允许 inline；style-src 的
  // 'unsafe-inline' 仅用于现存动态 style=""，后续单独治理。
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; '));
  // HSTS 只在生产 HTTPS 时设置
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  }
  next();
});
// 首屏性能：Express 直接托管 public/ 时，JS/CSS/JSON/HTML 必须压缩传输；
// 反向代理未开 gzip/br 的本地与小型部署也能通过 Fast 3G 门禁。
app.use(compression({ threshold: 1024 }));

app.use(cookieParser());
app.use(express.json({ limit: '1mb' }));
const __sessionSecret = process.env.SESSION_SECRET;
if (!__sessionSecret || __sessionSecret === 'change-me-for-local-dev') {
  console.error('[启动失败] SESSION_SECRET 未配置或仍为默认占位符。请在 .env 中设置一个强随机字符串。可用：\n  node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"');
  process.exit(1);
}
app.use(session({ secret: __sessionSecret, resave: false, saveUninitialized: false, cookie: { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', maxAge: 1000 * 60 * 60 * 24 * 14 } }));
app.use(attachApiTokenSession);

// --- security: in-memory rate limiter (IP-based, no external deps) ---
const __rateLimitDisabled = process.env.NODE_ENV === 'test' || process.env.PET_PARADISE_DISABLE_RATELIMIT === '1';
const __rateLimitState = new Map(); // key -> { hits: [timestamps], lockedUntil: number }
function __rlClientKey(req) {
  // honor X-Forwarded-For only when behind a trusted proxy in future; for now use remoteAddress
  return (req.ip || req.connection?.remoteAddress || req.socket?.remoteAddress || 'unknown') + '|' + (req.path || '');
}
function __rlSweep(now) {
  if (__rateLimitState.size < 1024) return;
  for (const [k, v] of __rateLimitState) {
    if ((v.lockedUntil || 0) < now && (!v.hits.length || v.hits[v.hits.length - 1] < now - 3600_000)) __rateLimitState.delete(k);
  }
}
function createRateLimiter({ windowMs, max, lockMs = 0, key = 'default' }) {
  return function rateLimit(req, res, next) {
    if (__rateLimitDisabled) return next();
    const now = Date.now();
    const k = key + ':' + __rlClientKey(req);
    let bucket = __rateLimitState.get(k);
    if (!bucket) { bucket = { hits: [], lockedUntil: 0 }; __rateLimitState.set(k, bucket); }
    if (bucket.lockedUntil > now) {
      res.setHeader('Retry-After', Math.ceil((bucket.lockedUntil - now) / 1000));
      return res.status(429).json({ error: '请求过于频繁，请稍后再试' });
    }
    // prune hits outside window
    bucket.hits = bucket.hits.filter(t => t > now - windowMs);
    if (bucket.hits.length >= max) {
      if (lockMs > 0) bucket.lockedUntil = now + lockMs;
      res.setHeader('Retry-After', Math.ceil(((lockMs > 0 ? lockMs : windowMs)) / 1000));
      return res.status(429).json({ error: '请求过于频繁，请稍后再试' });
    }
    // record on response when it's a "failure" we want to count; default is to count every attempt
    bucket.hits.push(now);
    __rlSweep(now);
    next();
  };
}
// Login: only count failed attempts (don't punish legitimate logins). We hook into res to drop the hit if 2xx.
function createLoginRateLimiter() {
  const inner = createRateLimiter({ windowMs: 15 * 60_000, max: 5, lockMs: 30 * 60_000, key: 'login' });
  return function loginRateLimit(req, res, next) {
    if (__rateLimitDisabled) return next();
    const k = 'login:' + __rlClientKey(req);
    const now = Date.now();
    let bucket = __rateLimitState.get(k);
    if (!bucket) { bucket = { hits: [], lockedUntil: 0 }; __rateLimitState.set(k, bucket); }
    if (bucket.lockedUntil > now) {
      res.setHeader('Retry-After', Math.ceil((bucket.lockedUntil - now) / 1000));
      return res.status(429).json({ error: '登录失败次数过多，IP 已被临时锁定，请 30 分钟后再试' });
    }
    bucket.hits = bucket.hits.filter(t => t > now - 15 * 60_000);
    if (bucket.hits.length >= 5) {
      bucket.lockedUntil = now + 30 * 60_000;
      res.setHeader('Retry-After', 1800);
      return res.status(429).json({ error: '登录失败次数过多，IP 已被临时锁定，请 30 分钟后再试' });
    }
    // Only record a hit when login fails (401/403). Hook res.json once.
    const origJson = res.json.bind(res);
    res.json = function patchedJson(body) {
      if (res.statusCode === 401 || res.statusCode === 403) bucket.hits.push(Date.now());
      return origJson(body);
    };
    next();
  };
}
const loginRateLimiter = createLoginRateLimiter();
const registerRateLimiter = createRateLimiter({ windowMs: 60 * 60_000, max: 3, lockMs: 0, key: 'register' });

// --- security: CSRF token middleware ---
const __csrfDisabled = process.env.NODE_ENV === 'test' || process.env.PET_PARADISE_DISABLE_CSRF === '1';
function __ensureCsrfToken(req) {
  if (!req.session) return null;
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(16).toString('hex');
  return req.session.csrfToken;
}
function csrfProtect(req, res, next) {
  if (__csrfDisabled) return next();
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return next();
  // 微信/支付宝由 provider 服务器直接回调并自行验签；Apple IAP 是原生客户端携带
  // Bearer token 提交收据。支付路径统一豁免浏览器 CSRF，但 Apple 路径仍强制原生鉴权。
  if (req.path && req.path.startsWith('/api/payment/callback/')) return next();
  // 客户端错误上报必须覆盖首屏/未登录/CSRF token 尚未初始化时的异常；该端点不改用户态，
  // 由自身的 IP / userId 分桶限流保护，避免上报洪水。
  if (req.path === '/api/client-errors') return next();
  // 原生 App 使用 Authorization: Bearer，不依赖浏览器 cookie，天然不属于 CSRF 攻击面。
  // 登录/注册请求可带 issueApiToken/client=ios 直接取 token；Web cookie 路径继续强制 CSRF。
  if (hasBearerAuth(req) || isNativeTokenIssueRequest(req)) return next();
  const sent = req.get('x-csrf-token') || req.body?.csrfToken || '';
  const expected = req.session?.csrfToken;
  if (!expected || !sent || sent !== expected) return res.status(403).json({ error: 'CSRF token 校验失败，请刷新页面后重试' });
  next();
}
app.use(csrfProtect);
// Lightweight endpoint clients can call to obtain/refresh their CSRF token.
app.get('/api/csrf', (req, res) => { const token = __ensureCsrfToken(req); res.json({ csrfToken: token }); });

// maybeEnforcePlayTimeLimit — 监护人时长限制真生效（v1.0 韩明）。
// 之前 /api/guardian/set-time-limit/:childId 只落数据；现在挂到全局，每次请求前检查。
// 跳过白名单：登出、health、me、admin / guardian 通道（监护人必须能改设置 + admin 排查问题）。
// 跨日重置：todayPlayDate !== gameDayKey() 时把 todayPlayTimeMin 视为 0，
// 真正的字段重置在 /api/play-pulse 写入；中间件只读，不 mutate（不要在每次请求都触发 IO）。
function maybeEnforcePlayTimeLimit(req, res, next) {
  if (!req.session || !req.session.userId) return next();
  const p = req.path || '';
  if (p === '/api/logout' || p === '/api/health' || p === '/api/me' || p === '/api/csrf' || p === '/api/play-pulse'
      || p.startsWith('/api/admin') || p.startsWith('/api/guardian')) {
    return next();
  }
  loadDb().then(db => {
    const user = (db.users || []).find(u => u.id === req.session.userId);
    if (!user) return next();
    const limit = Number(user.dailyPlayTimeLimitMin);
    if (!Number.isFinite(limit) || limit <= 0) return next();
    const today = gameDayKey();
    // 跨日：按 0 处理；下次 play-pulse 真正改字段
    const used = (user.todayPlayDate === today) ? Number(user.todayPlayTimeMin || 0) : 0;
    if (used >= limit) {
      return res.status(429).json({
        error: '今日玩耍时间已用完',
        code: 'PLAY_TIME_EXCEEDED',
        limit,
        used,
        message: '今天的学习时间到啦，明天再继续吧！',
      });
    }
    next();
  }).catch(() => next());
}
app.use(maybeEnforcePlayTimeLimit);

const NO_CACHE_STATIC_BASENAMES = new Set([
  'index.html',
  'admin.html',
  'privacy.html',
  'terms.html',
  'app.js',
  'admin.js',
  'styles.css',
  'admin.css',
  'sw.js',
]);
const LONG_CACHE_STATIC_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.svg',
  '.ico',
  '.mp3',
  '.ogg',
  '.wav',
  '.woff',
  '.woff2',
  '.ttf',
  '.otf',
]);

function setPublicFileCacheHeader(res, filePath) {
  const basename = path.basename(filePath);
  const ext = path.extname(filePath).toLowerCase();
  if (NO_CACHE_STATIC_BASENAMES.has(basename) || ext === '.html') {
    res.setHeader('Cache-Control', 'no-cache');
  } else if (LONG_CACHE_STATIC_EXTENSIONS.has(ext)) {
    res.setHeader('Cache-Control', 'public, max-age=604800');
  } else {
    res.setHeader('Cache-Control', 'no-cache');
  }
}

function sendNoCacheFile(res, filePath) {
  res.setHeader('Cache-Control', 'no-cache');
  return res.sendFile(filePath);
}

app.get('/admin', (req, res) => sendNoCacheFile(res, path.join(PUBLIC, 'admin.html')));
// 性能 P0（陆衡）：PNG / WebP / 音频 / 字体等静态资产 7 天浏览器缓存；
// HTML 与入口 JS/CSS 必须 no-cache，否则 NG 改完代码刷新看不到新版。
app.use(express.static(PUBLIC, {
  extensions: ['html'],
  setHeaders: setPublicFileCacheHeader,
}));

// /api/health — public probe endpoint. Sits BEFORE requireAuth-protected routes
// and intentionally exposes nothing sensitive (no user counts, no config, no env).
// External health checkers (load balancer, uptime monitor, k8s liveness) hit this.
app.get('/api/health', (req, res) => {
  const mem = process.memoryUsage();
  const dataStore = process.env.DATA_STORE === 'mysql' ? 'mysql' : 'json';
  res.json({
    ok: true,
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: 'v1.0.0',
    store: dataStore,
    dataStore,
    remoteRuntimeCalls: false,
    uptime: Math.round(process.uptime()),
    memoryUsageMB: Math.round(mem.rss / 1024 / 1024),
  });
});
app.get('/api/me', async (req, res) => {
  const csrfToken = __ensureCsrfToken(req);
  if (!req.session.userId) return res.json({ user: null, csrfToken });
  // 六星系统（ADR-six-star-system-2026-05-24）：登录会话首次访问 /api/me 时
  // 跑一次老用户 grandfathering（Lv100 + 到顶 + stars===0 → 补 1⭐）。
  // applyHistoricStarGrandfathering 自身幂等，命中 0 条时不写库；命中时走 mutateDb。
  const db0 = await loadDb();
  const user0 = db0.users.find(u => u.id === req.session.userId);
  if (user0) {
    const lookup = id => pokemonById.get(Number(id)) || null;
    const needsGrant = (user0.pokemon || []).some(p => {
      const meta = lookup(p.pokemonId);
      return meta && Number(p.level || 1) >= 100 && Number(p.stars || 0) === 0 && isFinalEvolutionPokemon(meta);
    });
    if (needsGrant) {
      try {
        await mutateDb(async db => {
          const u = db.users.find(x => x.id === req.session.userId);
          if (!u) return;
          const granted = applyHistoricStarGrandfathering(u, lookup);
          if (granted.length) db.audit.push({ at: new Date().toISOString(), type: 'star-grandfathering', userId: u.id, granted });
        });
      } catch (_) { /* defensive: 不阻塞 /api/me */ }
    }
  }
  // v1.7.x 陆衡：拉取资料时也惰性补齐年级（覆盖长期不重新登录、仅靠 /api/me 续命的会话）。
  await promoteGradeIfDue(req.session.userId);
  const db = await loadDb();
  const user = db.users.find(u => u.id === req.session.userId);
  res.json({ user: user ? publicUser(user) : null, csrfToken });
});

// PATCH /api/me/username — 用户在 sidebar 齿轮里改昵称。
// 仅 username 一项可改；role / schoolId / 年龄 / 年级 / id 一律不允许此接口动。
// requireAuth + csrfProtect（全局）已经覆盖鉴权 & csrf。
// 重名校验忽略大小写；与自己当前 username 完全相同走 noop 返回 200。
app.patch('/api/me/username', requireAuth, async (req, res, next) => {
  try {
    const raw = req.body?.username;
    if (typeof raw !== 'string') return res.status(400).json({ error: '用户名长度需 2-20 字符' });
    const next_ = raw.trim();
    if (next_.length < 2 || next_.length > 20) return res.status(400).json({ error: '用户名长度需 2-20 字符' });
    if (!/^[A-Za-z0-9_一-龥]+$/.test(next_)) return res.status(400).json({ error: '用户名只能含中英文/数字/下划线' });
    const dbRead = await loadDb();
    const me = dbRead.users.find(u => u.id === req.session.userId);
    if (!me) return res.status(404).json({ error: '用户不存在' });
    // noop：与自己当前 username 完全相同（区分大小写一致才算 noop，否则视为改写）
    if (me.username === next_) return res.json({ user: publicUser(me) });
    const lower = next_.toLowerCase();
    const clash = dbRead.users.find(u => u.id !== me.id && typeof u.username === 'string' && u.username.toLowerCase() === lower);
    if (clash) return res.status(409).json({ error: '该用户名已被使用' });
    const updated = await mutateDb(async db => {
      const user = db.users.find(u => u.id === req.session.userId);
      if (!user) throw Object.assign(new Error('用户不存在'), { status: 404 });
      // mutateDb 内二次重名校验，避免并发窗口
      const dup = db.users.find(u => u.id !== user.id && typeof u.username === 'string' && u.username.toLowerCase() === lower);
      if (dup) throw Object.assign(new Error('该用户名已被使用'), { status: 409 });
      // v1.7.x NG：改名需消耗 1 张改名卡（道具 name='rename-card' / id=251，在星辉商城 ¥10 购买，新注册赠 1 张）。
      // noop（与原名一致）已在上方提前返回，不会走到这里，因此不会白扣卡。
      if (!Array.isArray(user.bag)) user.bag = [];
      const card = user.bag.find(i => i && (i.name === 'rename-card' || Number(i.id) === 251) && Number(i.qty) > 0);
      if (!card) throw Object.assign(new Error('改名需要消耗 1 张改名卡，请到星辉商城购买'), { status: 403, code: 'NEED_RENAME_CARD' });
      user.username = next_;
      // 消耗 1 张：qty-1，归零则从背包移除该条目
      card.qty = Number(card.qty) - 1;
      if (card.qty <= 0) user.bag = user.bag.filter(i => i !== card);
      return user;
    });
    res.json({ user: publicUser(updated) });
  } catch (err) {
    if (err && err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
});

// /api/play-pulse — 前端每 60s ping 一次，用于累计 todayPlayTimeMin。
// 配合 maybeEnforcePlayTimeLimit 实现监护人时长限制。轻量：仅 +1 / 跨日重置。
// 上限 999 防数据异常（>16h 显然刷接口，业务上无意义）。
app.post('/api/play-pulse', requireAuth, async (req, res, next) => {
  try {
    const out = await mutateDb(async db => {
      const user = db.users.find(u => u.id === req.session.userId);
      if (!user) throw Object.assign(new Error('用户不存在'), { status: 404 });
      const today = gameDayKey();
      if (user.todayPlayDate !== today) {
        user.todayPlayDate = today;
        user.todayPlayTimeMin = 0;
      }
      user.todayPlayTimeMin = Math.min(999, Number(user.todayPlayTimeMin || 0) + 1);
      return {
        todayPlayTimeMin: user.todayPlayTimeMin,
        todayPlayDate: user.todayPlayDate,
        dailyPlayTimeLimitMin: user.dailyPlayTimeLimitMin || null,
      };
    });
    res.json({ ok: true, ...out });
  } catch (err) { next(err); }
});

// v1.5 任务#41：用户在精灵仓库中指定使用哪只宝可梦
app.post('/api/me/active-pet', requireAuth, requireBound, async (req, res, next) => {
  try {
    const instanceId = String(req.body?.instanceId || '').trim();
    if (!instanceId) return res.status(400).json({ error: '缺少 instanceId' });
    const result = await mutateDb(async db => {
      const user = db.users.find(u => u.id === req.session.userId);
      if (!user) throw Object.assign(new Error('未登录'), { status: 401 });
      const target = (user.pokemon || []).find(p => p.instanceId === instanceId);
      if (!target) throw Object.assign(new Error('精灵不存在'), { status: 404 });
      for (const pet of user.pokemon) pet.active = (pet.instanceId === instanceId);
      db.audit.push({ at: new Date().toISOString(), type: 'set-active-pet', userId: user.id, instanceId });
      return { user, pet: target };
    });
    res.json({ user: publicUser(result.user), pet: result.pet });
  } catch (err) { next(err); }
});

app.get('/api/learning/recommendations', requireAuth, async (req, res) => { const db = await loadDb(); const user = db.users.find(u => u.id === req.session.userId); if (!user) return res.status(401).json({ error: '未登录' }); res.json({ recommendations: buildLearningRecommendations(user), achievements: evaluateAchievements(user) }); });
app.get('/api/learning/path', requireAuth, async (req, res) => {
  try {
    const db = await loadDb();
    const user = db.users.find(u => u.id === req.session.userId);
    if (!user) return res.status(401).json({ error: '未登录' });
    res.json({ path: buildLearningPath(user) });
  } catch (err) {
    res.status(500).json({ error: '学习路径配置错误' });
  }
});
app.post('/api/learning/path/:nodeId/complete', requireAuth, async (req, res, next) => {
  try {
    const result = await mutateDb(async db => {
      const user = db.users.find(u => u.id === req.session.userId);
      if (!user) throw Object.assign(new Error('未登录'), { status: 401 });
      // 六星系统：注入 pokemonLookup 让 completeLearningPathNode 内部可判定到顶 + Lv100 升星
      const completion = completeLearningPathNode(user, String(req.params.nodeId || ''), { pokemonLookup: id => pokemonById.get(Number(id)) || null });
      if (!completion.ok) throw Object.assign(new Error(completion.reason), { status: completion.status || 409 });
      db.audit.push({ at: new Date().toISOString(), type: completion.alreadyCompleted ? 'learning-path-complete-repeat' : 'learning-path-complete', userId: user.id, nodeId: req.params.nodeId, rewards: completion.rewards });
      return { user, completion };
    });
    res.json({ user: publicUser(result.user), completion: result.completion, path: buildLearningPath(result.user) });
  } catch (err) { next(err); }
});

app.post('/api/learning/path/:nodeId/challenge/start', requireAuth, async (req, res, next) => {
  try {
    const result = await mutateDb(async db => {
      const user = db.users.find(u => u.id === req.session.userId);
      if (!user) throw Object.assign(new Error('未登录'), { status: 401 });
      const config = learningPathChallengeConfig(user, String(req.params.nodeId || ''));
      if (!config.ok) throw Object.assign(new Error(config.reason), { status: config.status || 409 });
      const pet = activePet(user, req.body?.instanceId);
      if (!pet) throw Object.assign(new Error('请先获得一只精灵'), { status: 400 });
      const attemptId = crypto.randomUUID();
      const startedAt = new Date().toISOString();
      let questions;
      try {
        questions = await buildQuestionSet({ userId: user.id, grade: user.profile.grade, age: user.profile.age, subject: config.subject, difficulty: config.difficulty, count: config.count, date: `path:${config.node.id}:${attemptId.slice(0, 8)}`, focusKnowledgePoint: config.focusKnowledgePoint });
      } catch (err) {
        console.warn(`[path-challenge/start] buildQuestionSet 抛错(subject=${config.subject})，走 math 兜底: ${err.message}`);
        questions = null;
      }
      // v1.7.2 陆衡：focusKnowledgePoint 收窄题型时更易出空 / 不可作答；同口径过滤 + math 兜底。
      questions = filterRenderableQuestions(questions);
      if (!Array.isArray(questions) || !questions.length) {
        const fg = Math.min(6, Math.max(1, Number(user.profile.grade) || 1));
        questions = filterRenderableQuestions(generateQuestionSet({ userId: user.id, grade: fg, age: user.profile.age || 9, subject: 'math', difficulty: 1, count: config.count || 5, date: `path-fallback:${attemptId.slice(0, 8)}` }));
      }
      if (!Array.isArray(questions) || !questions.length) {
        throw Object.assign(new Error('题库尚未准备好，请稍后再来'), { status: 503, code: 'NO_QUESTIONS' });
      }
      req.session.pathChallenge = { attemptId, nodeId: config.node.id, subject: config.subject, difficulty: config.difficulty, petInstanceId: pet.instanceId, questions, index: 0, correct: 0, passCorrect: config.passCorrect, startedAt };
      recordLearningPathChallengeAttempt(user, config.node.id, { attemptId, status: 'in-progress', score: 0, total: questions.length, passed: false, startedAt });
      db.audit.push({ at: startedAt, type: 'learning-path-challenge-start', userId: user.id, nodeId: config.node.id, attemptId });
      return { user, config, pet, questions, attemptId };
    });
    res.json({ sessionId: result.attemptId, attemptId: result.attemptId, mode: 'path-challenge', node: result.config.node, passCorrect: result.config.passCorrect, pet: result.pet, question: safeQuestion(result.questions[0]), progress: { index: 0, count: result.questions.length, correct: 0, total: result.questions.length }, answerUrl: `/api/learning/path/${result.config.node.id}/challenge/answer` });
  } catch (err) { next(err); }
});

app.post('/api/learning/path/:nodeId/challenge/answer', requireAuth, async (req, res, next) => {
  try {
    const challenge = req.session.pathChallenge;
    if (!challenge || challenge.nodeId !== String(req.params.nodeId || '')) return res.status(400).json({ error: '请先开始该节点挑战' });
    const q = challenge.questions[challenge.index];
    if (!q) return res.status(400).json({ error: '挑战已结束' });
    // P0 题型扩展（韩明 / 2026-05-24）：path-challenge 同步 judgeAnswer 路由。
    const answer = req.body.answer == null ? '' : (typeof req.body.answer === 'boolean' ? req.body.answer : String(req.body.answer));
    const judged = judgeAnswer(q, answer);
    const correct = !!judged.correct;
    const result = await mutateDb(async db => {
      const user = db.users.find(u => u.id === req.session.userId);
      const pet = activePet(user, challenge.petInstanceId);
      if (!user || !pet) throw Object.assign(new Error('训练宠物不存在'), { status: 404 });
      user.learning.totalAnswered++;
      if (correct) { user.learning.correctAnswered++; user.learning.streak++; challenge.correct++; }
      else { user.learning.streak = 0; user.learning.wrongBook.push({ id: crypto.randomUUID(), at: new Date().toISOString(), question: q.prompt, answer: displayCorrectAnswer(q), given: String(answer), subject: q.subject, difficulty: q.difficulty || challenge.difficulty, knowledgePoint: q.knowledgePoint, source: 'path-challenge', nodeId: challenge.nodeId, type: q.type || 'single-choice' }); }
      user.learning.bestStreak = Math.max(user.learning.bestStreak, user.learning.streak);
      const petInfo = pokemonById.get(pet.pokemonId);
      // 六星系统：透传 petMeta 供 applyAnswerRewards 内部判定到顶 + Lv100 升星
      const reward = applyAnswerRewards({ user, pet, correct, difficulty: challenge.difficulty, subject: challenge.subject, streak: user.learning.streak, seed: `${challenge.attemptId}:${challenge.index}`, types: petInfo?.types || [], petMeta: petInfo || null });
      const hpHeal = correct ? healPetByPercent(pet, petInfo || {}, 0.01 + Math.random() * 0.09) : null;
      const daily = recordDailyAnswer(user, correct, gameDayKey());
      challenge.index++;
      const done = challenge.index >= challenge.questions.length;
      let challengeResult = null;
      let completion = null;
      if (done) {
        const total = challenge.questions.length;
        const passed = challenge.correct >= challenge.passCorrect;
        if (passed) {
          completion = completeLearningPathNode(user, challenge.nodeId, { pokemonLookup: id => pokemonById.get(Number(id)) || null });
          if (!completion.ok) throw Object.assign(new Error(completion.reason), { status: completion.status || 409 });
        }
        const completedAt = new Date().toISOString();
        const attempt = { attemptId: challenge.attemptId, status: 'completed', score: challenge.correct, total, accuracy: Number((challenge.correct / total).toFixed(4)), passCorrect: challenge.passCorrect, passed, startedAt: challenge.startedAt, completedAt };
        recordLearningPathChallengeAttempt(user, challenge.nodeId, attempt);
        user.learning.sessions.push({ sessionId: challenge.attemptId, subject: challenge.subject, difficulty: challenge.difficulty, correct: challenge.correct, total, mode: 'path-challenge', pathNodeId: challenge.nodeId, passed, at: completedAt });
        db.audit.push({ at: completedAt, type: passed ? 'learning-path-challenge-pass' : 'learning-path-challenge-fail', userId: user.id, nodeId: challenge.nodeId, attemptId: challenge.attemptId, correct: challenge.correct, total });
        challengeResult = { ...attempt, completion };
      }
      return { user, pet, reward, hpHeal, daily, done, next: done ? null : safeQuestion(challenge.questions[challenge.index]), challengeResult };
    });
    if (result.done) delete req.session.pathChallenge;
    res.json({ correct, correctAnswer: displayCorrectAnswer(q), reward: result.reward, hpHeal: result.hpHeal, user: publicUser(result.user, { redactWrongBook: true }), pet: result.pet, done: result.done, nextQuestion: result.next, progress: { index: challenge.index, count: challenge.questions.length, correct: challenge.correct, total: challenge.questions.length }, challenge: result.challengeResult, path: buildLearningPath(result.user) });
  } catch (err) { next(err); }
});

// v1.3.48 韩明：注册审核流（NG："所有角色全部加入后台页面审核"）
// teacher / homeroom / principal / edu-official 这 4 类涉及"权限+身份"的角色注册后 verifyStatus='pending'
// student / parent / guardian / admin 默认 'approved'（admin 不可能 pending，student/parent 是普通用户）
const ROLES_REQUIRE_VERIFY = new Set(['teacher', 'homeroom', 'homeroomTeacher', 'principal', 'edu-official', 'edu_official']);
function defaultVerifyStatus(role) {
  const r = String(role || '').toLowerCase();
  return ROLES_REQUIRE_VERIFY.has(r) ? 'pending' : 'approved';
}

app.post('/api/register', registerRateLimiter, async (req, res, next) => {
  try {
    // NG v1: 注册改成 手机号 + 密码×2。username 降级为可改昵称（v1.1 加修改入口）。
    // 老用户用 username 注册的路径已下线，但 /api/login 仍支持 username fallback。
    const phone = String(req.body.phone || '').trim();
    const password = String(req.body.password || '');
    const passwordConfirm = req.body.passwordConfirm == null ? null : String(req.body.passwordConfirm || '');
    const age = Math.max(4, Math.min(18, Number(req.body.age || 9)));
    // v1.5 陆衡：grade 放宽 1-16（13=大一..16=硕博）。大学/硕博暂无专门题库，出题难度处会 clamp 到 12（高中最高难度），但档案存真实年级。
    const grade = Math.max(1, Math.min(16, Number(req.body.grade || Math.max(1, age - 6))));
    if (!/^1[3-9]\d{9}$/.test(phone)) return res.status(400).json({ error: '请输入正确的中国大陆手机号' });
    if (password.length < 6) return res.status(400).json({ error: '密码至少 6 位' });
    // 双重防御：前端 NG 也会校验。如果客户端没传 passwordConfirm（老前端），跳过此校验保持兼容。
    if (passwordConfirm !== null && passwordConfirm !== password) return res.status(400).json({ error: '两次密码输入不一致' });
    // v1.3.48 韩明：注册时可选指定 role，但 admin 不可走 register（防越权），4 类身份角色需 verifyStatus=pending
    const ALLOWED_REGISTER_ROLES = new Set(['student', 'parent', 'guardian', 'teacher', 'homeroom', 'homeroomTeacher', 'principal', 'edu-official']);
    const requestedRole = String(req.body.role || '').toLowerCase();
    const role = ALLOWED_REGISTER_ROLES.has(requestedRole) ? requestedRole : 'student';
    const verifyStatus = (process.env.PET_PARADISE_ALLOW_FIRST_ADMIN === '1') ? 'approved' : defaultVerifyStatus(role);
    // 证明材料（teacher 工号 / principal 证件 / edu-official 单位名 等）可选，admin 审核时参考
    const verifyMaterials = req.body.verifyMaterials && typeof req.body.verifyMaterials === 'object'
      ? { ...req.body.verifyMaterials }
      : null;
    // v1.7.2 陆衡（合并注册接口）：username 改为用户自填（2-20，中英文/数字/下划线，忽略大小写查重）。
    // 兜底：老客户端未传 username 时回退到「用户_<手机号末四位>」自动生成（不硬卡 400）。
    const rawUsername = String(req.body.username || '').trim();
    const defaultNickname = '用户_' + phone.slice(-4);
    // 返佣邀请码（与「学校邀请码 inviteCode」语义区分）：用 agentInviteCode 做返佣绑定。
    const agentCode = String(req.body.agentInviteCode || '').trim().toUpperCase();
    const now = new Date().toISOString();
    let inviteAccepted = false;
    let myInviteCode = null;
    let nativeApiToken = null;
    const issueNativeToken = shouldIssueApiToken(req);
    const user = await mutateDb(async db => {
      // 手机号唯一
      if (db.users.some(u => u.phone === phone)) throw Object.assign(new Error('手机号已注册'), { status: 409 });
      // 兜底：防止老用户曾用手机号当 username 注册，造成 phone-vs-username 撞库
      if (db.users.some(u => u.username === phone)) throw Object.assign(new Error('手机号已注册'), { status: 409 });
      // username：用户自填则校验格式+长度+忽略大小写查重；未填则自动生成并加后缀避重
      let username;
      if (rawUsername) {
        if (rawUsername.length < 2 || rawUsername.length > 20 || !/^[A-Za-z0-9_一-龥]+$/.test(rawUsername)) {
          throw Object.assign(new Error('用户名需 2-20 位，仅限中英文/数字/下划线'), { status: 400 });
        }
        const lower = rawUsername.toLowerCase();
        if (db.users.some(u => String(u.username || '').toLowerCase() === lower)) {
          throw Object.assign(new Error('用户名已存在'), { status: 409 });
        }
        username = rawUsername;
      } else {
        username = defaultNickname;
        let suffix = 0;
        while (db.users.some(u => u.username === username)) { suffix++; username = defaultNickname + '_' + suffix; }
      }
      // v1.7.x NG 收紧：校园邀请码注册入校已停用，改用申请/邀请入班（见 /api/class/* 流程）。
      // 注册不再消费 req.body.inviteCode（学校邀请码）。assertActiveSchoolInvite 函数定义保留
      // （/api/school-invites/:code 与 admin 建校仍引用），仅注册端点不再用它做强制入校。
      // 入校改由显式选校 schoolId（pickedSchool）决定；未选校则一律 casual。
      const pickedSchool = assertActiveSchool(db, req.body.schoolId || null);
      const school = pickedSchool;
      // Dual-mode: 选了 schoolId（学校版）→ school 模式；否则 casual。
      const mode = pickedSchool ? 'school' : 'casual';
      const finalRole = (process.env.PET_PARADISE_ALLOW_FIRST_ADMIN === '1' && db.users.length === 0) ? 'admin' : role;
      const user = { id: db.nextUserId++, phone, username, passwordHash: await bcrypt.hash(password, 10), role: finalRole, verifyStatus, verifyMaterials, verifyRequestedAt: verifyStatus === 'pending' ? new Date().toISOString() : null, verifyReviewedAt: null, verifyReviewedBy: null, verifyReason: null, profile: { ...defaultProfile(), age, grade, goal: req.body.goal || '快乐学习', lastGradePromotedYear: (() => { const s = new Date(Date.now() + 8 * 3600 * 1000); return s.getUTCMonth() + 1 >= 9 ? s.getUTCFullYear() : s.getUTCFullYear() - 1; })() }, learning: { totalAnswered: 0, correctAnswered: 0, streak: 0, bestStreak: 0, wrongBook: [], sessions: [] }, pathProgress: {}, openedStarterBall: false, pokemon: [], bag: [{ name: 'rename-card', qty: 1 }], bound: true, schoolId: school?.id || null, schoolRole: school ? 'member' : null, mode, parentalConsent: false, guardianUserIds: [], teacherUserId: null, createdAt: new Date().toISOString() };
      db.users.push(user); db.audit.push({ at: new Date().toISOString(), type: 'register', username, phone, age, grade, schoolId: school?.id || null, mode, role: finalRole, verifyStatus });
      if (verifyStatus !== 'pending' && issueNativeToken) {
        nativeApiToken = issueApiTokenForUser(user, {
          platform: String(req.body.platform || req.body.client || 'ios'),
          label: 'native-register',
        });
        db.audit.push({ at: new Date().toISOString(), type: 'native-api-token-issue', userId: user.id, tokenId: nativeApiToken.id, source: 'register' });
      }
      // v1.7.2 陆衡（合并返佣绑定，原 /api/auth/register-with-invite 逻辑搬入）：
      // 用户审核中(pending)也立即建好返佣绑定/钱包/个人邀请码（人人有码即可分享）。
      if (!Array.isArray(db.inviteCodes)) db.inviteCodes = [];
      if (!Array.isArray(db.inviteBindings)) db.inviteBindings = [];
      if (!Array.isArray(db.userWallets)) db.userWallets = [];
      // 1) 校验 agentInviteCode（若传）找到 inviter。沈喆契约：邀请码无效不阻断注册，仅标记 inviteAccepted=false（前端 toast）。
      if (agentCode) {
        const inviterRow = db.inviteCodes.find(c => String(c.code || '').toUpperCase() === agentCode);
        if (inviterRow && Number(inviterRow.userId) !== Number(user.id)) {
          const existed = db.inviteBindings.find(b => Number(b.inviteeUserId) === Number(user.id));
          if (!existed) db.inviteBindings.push({ inviteeUserId: user.id, inviterUserId: Number(inviterRow.userId), boundAt: now });
          inviteAccepted = true;
        }
      }
      // 2) 给新用户生成个人邀请码（5% 返佣率）+ 空钱包
      myInviteCode = generateInviteCode6(db.inviteCodes);
      db.inviteCodes.push({ userId: user.id, code: myInviteCode, inviteCommissionRate: 5, createdAt: now });
      db.userWallets.push({ userId: user.id, balanceCny: 0, pendingCny: 0, withdrawnCny: 0, spentCny: 0, updatedAt: now });
      return user;
    });
    // v1.3.48 韩明：pending 角色不直接登录，返回 202 + 提示
    if (user.verifyStatus === 'pending') {
      return res.status(202).json({
        ok: true,
        pendingReview: true,
        user: { id: user.id, username: user.username, role: user.role, verifyStatus: user.verifyStatus },
        inviteAccepted,
        inviteCode: myInviteCode,
        message: '您的账号需要管理员审核通过后才能使用。请耐心等候（一般 24 小时内）',
      });
    }
    req.session.userId = user.id; req.session.role = user.role; const csrfToken = __ensureCsrfToken(req); res.json({ user: publicUser(user), csrfToken, inviteAccepted, inviteCode: myInviteCode, ...(nativeApiToken ? { apiToken: nativeApiToken } : {}) });
  } catch (err) { next(err); }
});

app.post('/api/login', loginRateLimiter, async (req, res) => {
  // NG v1: 优先按 phone 找；fallback 按 username 找以兼容 16 个老用户。
  // v1.1 上线后再考虑强制迁移老 username 用户绑定手机号。
  const phoneInput = String(req.body.phone || '').trim();
  const usernameInput = String(req.body.username || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const issueNativeToken = shouldIssueApiToken(req);
  let nativeApiToken = null;
  const db = await loadDb();
  let user = null;
  if (phoneInput) {
    // phone 字段精确匹配新用户；同一输入再试 username 精确匹配（兼容老用户也填手机号到用户名框）
    user = db.users.find(u => u.phone === phoneInput) || db.users.find(u => u.username === phoneInput.toLowerCase());
  }
  if (!user && usernameInput) {
    user = db.users.find(u => u.phone === usernameInput) || db.users.find(u => u.username === usernameInput);
  }
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) return res.status(401).json({ error: '账号或密码错误' });
  if (user.disabled) return res.status(403).json({ error: '账号已停用，请联系管理员' });
  // v1.3.48 韩明：注册审核流 — verifyStatus 不是 approved 拒绝登录
  // 老用户没此字段视为 approved（向后兼容）
  const vs = user.verifyStatus || 'approved';
  if (vs === 'pending') return res.status(403).json({ error: '您的账号正在审核中，请耐心等候管理员通过', code: 'NEEDS_VERIFY', verifyStatus: 'pending' });
  if (vs === 'rejected') return res.status(403).json({ error: '您的账号审核未通过' + (user.verifyReason ? '：' + user.verifyReason : '，请联系管理员'), code: 'VERIFY_REJECTED', verifyStatus: 'rejected' });
  // v1.7.x 陆衡：登录时惰性补齐年级（每年 9/1 +1，封顶 16）。落库后重新取一遍 user 以返回最新 grade。
  await promoteGradeIfDue(user.id);
  const dbAfter = await loadDb();
  user = dbAfter.users.find(u => u.id === user.id) || user;
  if (issueNativeToken) {
    const out = await mutateDb(async db => {
      const mutable = (db.users || []).find(u => Number(u.id) === Number(user.id));
      if (!mutable) throw Object.assign(new Error('用户不存在'), { status: 404 });
      nativeApiToken = issueApiTokenForUser(mutable, {
        platform: String(req.body.platform || req.body.client || 'ios'),
        label: 'native-login',
      });
      mutable.lastLoginAt = new Date().toISOString();
      db.audit = Array.isArray(db.audit) ? db.audit : [];
      db.audit.push({ at: mutable.lastLoginAt, type: 'native-api-token-issue', userId: mutable.id, tokenId: nativeApiToken.id, source: 'login' });
      return mutable;
    });
    user = out;
  }
  req.session.userId = user.id; req.session.role = user.role; const csrfToken = __ensureCsrfToken(req); res.json({ user: publicUser(user), csrfToken, ...(nativeApiToken ? { apiToken: nativeApiToken } : {}) });
});
app.post('/api/logout', async (req, res, next) => {
  try {
    const revokedApiToken = await revokeCurrentApiToken(req);
    if (req.session && typeof req.session.destroy === 'function') {
      return req.session.destroy(() => res.json({ ok: true, ...(revokedApiToken ? { revokedApiToken: true } : {}) }));
    }
    return res.json({ ok: true, ...(revokedApiToken ? { revokedApiToken: true } : {}) });
  } catch (err) {
    return next(err);
  }
});

app.get('/api/schools', async (req, res) => { const db = await loadDb(); res.json({ schools: (db.schools || []).filter(s => s.active !== false).map(s => schoolPublic(s)) }); });
// v1.7.x NG：校园邀请码注册入校已停用（改用申请/邀请入班）。本只读端点保留（admin 后台可能展示
// school.inviteCode），注册端点 /api/register 已不再消费 inviteCode。
app.get('/api/school-invites/:code', async (req, res, next) => {
  try {
    const db = await loadDb();
    const school = assertActiveSchoolInvite(db, req.params.code);
    res.json({ school: schoolPublic(school), inviteCode: normalizeInviteCode(req.params.code) });
  } catch (err) { next(err); }
});


// v1.3.46 沈喆/许斌（NG P0）：
// - 原只搜 username.toLowerCase().includes(q) → "用户名不可用" 表现是大小写敏感 + 不搜 phone/displayName。
//   现按 username / phone / displayName / nickname 都 LIKE %q% 模糊搜。
// - 模块级 Map<userId, lastSearchAt> 加 30s 频控，命中返 429 + retryAfter（前端按钮倒计时即可读这个）。
const __userSearchLastAt = new Map();
const USER_SEARCH_COOLDOWN_MS = 30 * 1000;
app.get('/api/users/search', requireAuth, requireAdultOrConsent, async (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  if (q.length < 1) return res.json({ users: [] });
  // 频控：30s 一次
  const uid = req.session.userId;
  const now = Date.now();
  const last = __userSearchLastAt.get(uid) || 0;
  const remainMs = last + USER_SEARCH_COOLDOWN_MS - now;
  if (remainMs > 0) {
    res.set('Retry-After', String(Math.ceil(remainMs / 1000)));
    return res.status(429).json({
      error: `搜索过于频繁，请 ${Math.ceil(remainMs / 1000)} 秒后再试`,
      retryAfterMs: remainMs,
      retryAfterSec: Math.ceil(remainMs / 1000),
    });
  }
  __userSearchLastAt.set(uid, now);
  const db = await loadDb();
  const users = db.users.filter(u => {
    if (u.disabled || u.id === uid) return false;
    const username = String(u.username || '').toLowerCase();
    const phone = String(u.phone || '').toLowerCase();
    const displayName = String(u.displayName || u.nickname || u.profile?.displayName || '').toLowerCase();
    return username.includes(q) || (phone && phone.includes(q)) || (displayName && displayName.includes(q));
  }).slice(0, 20).map(publicUserLite);
  res.json({ users, cooldownMs: USER_SEARCH_COOLDOWN_MS });
});
app.get('/api/friends', requireAuth, async (req, res) => {
  const db = await loadDb();
  const list = (db.friendships || []).filter(f => f.requesterId === req.session.userId || f.addresseeId === req.session.userId).map(f => friendView(db, f, req.session.userId));
  res.json({ friends: list.filter(x => x.status === 'accepted'), pending: list.filter(x => x.status === 'pending') });
});
app.post('/api/friends/requests', requireAuth, async (req, res, next) => {
  try {
    const targetUserId = Number(req.body?.targetUserId);
    const out = await mutateDb(async db => {
      const me = db.users.find(u => u.id === req.session.userId); const target = db.users.find(u => u.id === targetUserId && !u.disabled);
      if (!me || !target || target.id === me.id) throw Object.assign(new Error('用户不存在'), { status: 404 });
      const existing = friendshipBetween(db, me.id, target.id);
      if (existing) { if (existing.status === 'rejected') { existing.status = 'pending'; existing.requesterId = me.id; existing.addresseeId = target.id; existing.updatedAt = new Date().toISOString(); return existing; } throw Object.assign(new Error('好友关系已存在或待处理'), { status: 409 }); }
      const now = new Date().toISOString(); const f = { id: db.nextFriendshipId++, requesterId: me.id, addresseeId: target.id, status: 'pending', createdAt: now, updatedAt: now };
      db.friendships.push(f); db.audit.push({ at: now, type: 'friend-request', userId: me.id, targetUserId: target.id, friendshipId: f.id }); return f;
    });
    res.status(201).json({ request: friendView(await loadDb(), out, req.session.userId) });
  } catch (err) { next(err); }
});
app.post('/api/friends/requests/:id/accept', requireAuth, async (req, res, next) => {
  try { const out = await mutateDb(async db => { const f = db.friendships.find(x => Number(x.id) === Number(req.params.id) && x.status === 'pending'); if (!f || f.addresseeId !== req.session.userId) throw Object.assign(new Error('好友申请不存在'), { status: 404 }); f.status = 'accepted'; f.updatedAt = new Date().toISOString(); db.audit.push({ at: f.updatedAt, type: 'friend-accept', userId: req.session.userId, friendshipId: f.id }); return f; }); res.json({ friend: friendView(await loadDb(), out, req.session.userId) }); } catch (err) { next(err); }
});
app.post('/api/friends/requests/:id/reject', requireAuth, async (req, res, next) => {
  try { const out = await mutateDb(async db => { const f = db.friendships.find(x => Number(x.id) === Number(req.params.id) && x.status === 'pending'); if (!f || f.addresseeId !== req.session.userId) throw Object.assign(new Error('好友申请不存在'), { status: 404 }); f.status = 'rejected'; f.updatedAt = new Date().toISOString(); db.audit.push({ at: f.updatedAt, type: 'friend-reject', userId: req.session.userId, friendshipId: f.id }); return f; }); res.json({ request: friendView(await loadDb(), out, req.session.userId) }); } catch (err) { next(err); }
});
app.delete('/api/friends/:userId', requireAuth, async (req, res, next) => {
  try { await mutateDb(async db => { const i = (db.friendships || []).findIndex(f => f.status === 'accepted' && [f.requesterId, f.addresseeId].includes(req.session.userId) && [f.requesterId, f.addresseeId].includes(Number(req.params.userId))); if (i < 0) throw Object.assign(new Error('好友不存在'), { status: 404 }); const [f] = db.friendships.splice(i, 1); db.audit.push({ at: new Date().toISOString(), type: 'friend-delete', userId: req.session.userId, targetUserId: Number(req.params.userId), friendshipId: f.id }); }); res.json({ ok: true }); } catch (err) { next(err); }
});
app.get('/api/friends/:userId/pokemon', requireAuth, async (req, res) => {
  const db = await loadDb(); const targetId = Number(req.params.userId); const target = db.users.find(u => u.id === targetId && !u.disabled);
  if (!target || !areFriends(db, req.session.userId, targetId)) return res.status(404).json({ error: '好友不存在' });
  res.json({ user: publicUserLite(target), pokemon: readonlyFriendPokemon(target), readonly: true });
});
app.get('/api/private/messages/:friendUserId', requireAuth, async (req, res) => {
  const db = await loadDb(); const friendId = Number(req.params.friendUserId);
  if (!areFriends(db, req.session.userId, friendId)) return res.status(403).json({ error: '只能查看好友私信' });
  const messages = (db.privateMessages || []).filter(m => [m.fromUserId, m.toUserId].includes(req.session.userId) && [m.fromUserId, m.toUserId].includes(friendId)).slice(-100).map(m => privateMessageView(db, m));
  res.json({ messages });
});
app.post('/api/private/messages', requireAuth, requireAdultOrConsent, async (req, res, next) => {
  try {
    // P1 (Wave 4): cap content size BEFORE any string ops to defend against
    // 100MB body DoS. express.json('1mb') already bounces giant payloads, but
    // we re-check here as defense in depth and to surface a clean 400 instead
    // of a generic body-parser error. Backend cap 1000 deliberately exceeds
    // the frontend maxLength=500 to leave buffer for future relaxations.
    const rawContent = req.body?.content;
    if (typeof rawContent === 'string' && rawContent.length > 1000) return res.status(400).json({ error: '私信长度超出限制' });
    const toUserId = Number(req.body?.toUserId); const content = String(rawContent || '').trim();
    if (content.length < 1 || content.length > 1000) return res.status(400).json({ error: '私信长度需 1-1000 字' });
    const out = await mutateDb(async db => {
      const to = db.users.find(u => u.id === toUserId && !u.disabled); if (!to || !areFriends(db, req.session.userId, toUserId)) throw Object.assign(new Error('只能给好友发送私信'), { status: 403 });
      const now = new Date().toISOString(); const m = { id: db.nextPrivateMessageId++, fromUserId: req.session.userId, toUserId, content, createdAt: now };
      db.privateMessages.push(m); db.audit.push({ at: now, type: 'private-message', userId: req.session.userId, targetUserId: toUserId, messageId: m.id }); return m;
    });
    res.status(201).json({ message: privateMessageView(await loadDb(), out) });
  } catch (err) { next(err); }
});

app.post('/api/battle/friend', requireAuth, async (req, res, next) => {
  // v1.8 NG 2026-06-01：PK 玩家对战已关闭、功能不允许开放 —— 后端接口硬禁（前端入口已隐藏 PK_BATTLE_ENABLED=false，
  //   此处防直接 POST 绕过）。仅短路返回，下方对战逻辑原样保留未删（resolveUserBattle 属 PK 负责人域，§1）。重开：删掉本 return。
  return res.status(403).json({ error: 'PK 对战功能已关闭', code: 'PK_BATTLE_DISABLED' });
  try {
    const targetUserId = Number(req.body?.targetUserId || req.body?.friendUserId);
    const out = await mutateDb(async db => {
      const challenger = db.users.find(u => u.id === req.session.userId && !u.disabled);
      const opponent = db.users.find(u => u.id === targetUserId && !u.disabled);
      if (!challenger || !opponent || challenger.id === opponent.id) throw Object.assign(new Error('好友不存在'), { status: 404 });
      if (!areFriends(db, challenger.id, opponent.id)) throw Object.assign(new Error('只能挑战已互为好友的玩家'), { status: 403 });
      const cooldown = friendBattleCooldown(db, challenger.id, opponent.id);
      if (!cooldown.ok) throw Object.assign(new Error('好友 PK 冷却中，请稍后再试'), { status: 429, code: 'FRIEND_BATTLE_COOLDOWN', cooldown });
      const challengerPet = activePet(challenger, req.body?.petInstanceId);
      const opponentPet = activePet(opponent);
      if (!challengerPet || !opponentPet) throw Object.assign(new Error('双方都需要至少一只出战精灵'), { status: 400 });
      const challengerPokemon = pokemonById.get(Number(challengerPet.pokemonId));
      const opponentPokemon = pokemonById.get(Number(opponentPet.pokemonId));
      const battle = resolveUserBattle({ challenger, challengerPet, challengerPokemon, opponent, opponentPet, opponentPokemon, seed: `${Date.now()}:${crypto.randomUUID()}` });
      if (!battle.ok) throw Object.assign(new Error(battle.reason), { status: battle.status || 400 });
      const reward = applyFriendBattleReward({ winnerUser: battle.winner === 'challenger' ? challenger : null, winnerPet: battle.winner === 'challenger' ? challengerPet : null, winnerRole: battle.winner, battle });
      if (battle.winner === 'opponent') { recordFriendBattleStats(challenger, 'loss', 0, battle.at); recordFriendBattleStats(opponent, 'win', 0, battle.at); }
      else if (battle.winner === 'draw') { recordFriendBattleStats(challenger, 'draw', 0, battle.at); recordFriendBattleStats(opponent, 'draw', 0, battle.at); }
      else recordFriendBattleStats(opponent, 'loss', 0, battle.at);
      db.battleHistory ||= [];
      db.battleHistory.push({ id: crypto.randomUUID(), scope: 'friend', challengerUserId: challenger.id, opponentUserId: opponent.id, winner: battle.winner, reward, battle, createdAt: battle.at });
      db.audit.push({ at: battle.at, type: 'friend-battle', userId: challenger.id, targetUserId: opponent.id, winner: battle.winner, reward, challengerPetInstanceId: challengerPet.instanceId, opponentPetInstanceId: opponentPet.instanceId });
      return { challenger, opponent, battle, reward };
    });
    res.json({ battle: out.battle, reward: out.reward, user: publicUser(out.challenger), opponent: { user: publicUserLite(out.opponent), pokemon: readonlyFriendPokemon(out.opponent), readonly: true } });
  } catch (err) { next(err); }
});

app.get('/api/battle/history', requireAuth, async (req, res) => {
  const scope = String(req.query.scope || 'friend');
  if (!['friend', 'wild', 'all'].includes(scope)) return res.status(400).json({ error: '暂仅支持 friend/wild/all scope' });
  const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1);
  const pageSize = Math.max(1, Math.min(100, Number.parseInt(req.query.pageSize || req.query.limit || '50', 10) || 50));
  const db = await loadDb();
  const userId = Number(req.session.userId);
  const friendHist = (db.battleHistory || [])
    .filter(h => (h.scope || 'friend') === 'friend' && [Number(h.challengerUserId), Number(h.opponentUserId)].includes(userId));
  // wild battles: 来自 audit log（不进 battleHistory，保持 Phase 1 兼容）
  const wildHist = (db.audit || [])
    .filter(a => a && a.type === 'wild-battle' && Number(a.userId) === userId)
    .map(a => {
      const target = pokemonById.get(Number(a.pokemonId));
      return {
        id: `wild:${a.at}:${a.petInstanceId || ''}`,
        scope: 'wild',
        createdAt: a.at,
        at: a.at,
        winner: a.won ? 'challenger' : 'opponent',
        won: !!a.won,
        wildPokemon: target ? { id: target.id, name: target.name, displayName: target.displayName, types: target.types, sprites: target.sprites } : { id: a.pokemonId },
        petInstanceId: a.petInstanceId,
        regionId: a.regionId || null,
        petPower: a.petPower,
        targetPower: a.targetPower,
      };
    });
  const friendViews = friendHist.map(h => battleHistoryView(db, h));
  const merged = (() => {
    if (scope === 'friend') return friendViews;
    if (scope === 'wild') return wildHist;
    // all
    return friendViews.concat(wildHist);
  })();
  merged.sort((a, b) => String(b.createdAt || b.at || '').localeCompare(String(a.createdAt || a.at || '')));
  const total = merged.length;
  const battles = merged.slice((page - 1) * pageSize, page * pageSize);
  res.json({ scope, battles, summary: friendBattleSummaryForUser(friendHist, userId), pagination: paginationView(page, pageSize, total) });
});

// v1.4.20 PM（NG P0 穿装备六维不加 真根因）：state.pokedex list 加 stats 字段
// 真因：前端 readPetBaseStatsV148 走 state.pokedex 取 dex.stats，但 list API 老返回精简（无 stats）
// → base 全 0 → paintAllStatPillsV148 safety check 跳过 → 穿装备不加属性
// 修：list 也返 stats（每条 ~50 byte，1025 条 ≈ 50KB 一次性，可接受）
// v1.4.21 韩明+沈喆（NG P0 admin 改前端不变 真根因）：合并 pokemon-overrides.json
// 之前 admin 改 p-25 皮卡丘只写到 overrides 文件，list 路由不读 overrides → 用户端永远看原 pokemon.json。
// 现 list 用 mergePokemonWithOverride 把 overrides 项覆盖到 stats / types / name / sprites 等。
// 用户端刷新页面后立即看到改动；当前打开的页面需手动刷一次（短期不做自动 broadcast）。
app.get('/api/pokemon', async (req, res) => {
  const overrides = await getPokemonOverridesCached();
  res.json(pokemon.map(p => {
    const ov = overrides[String(p.id)];
    const merged = ov ? mergePokemonWithOverride(p, ov) : p;
    return {
      id: merged.id,
      name: merged.name,
      displayName: merged.displayName,
      types: merged.types,
      rarity: merged.rarity || 'common', // v1.8 NG：list 漏带 rarity → 仓库全显示"普通"，补上真值
      sprites: merged.sprites,
      stats: merged.stats,
    };
  }));
});
// v1.4.4 陆衡（最后一公里 / NG P0）：dex 详情接口支持注入 owner+equipment+star breakdown
// 调用方传 ?petInstanceId=xxx → 后端找该 user 的对应 pet → 注入 stats.final / totalBonus / base
// 不传 / 未登录 / 实例不存在 → 维持公开图鉴行为（pokemon.json raw + overrides 合并），向后兼容老调用方
// v1.4.21 韩明+沈喆：detail 也合并 overrides — 即使未登录 / 不传 petInstanceId 也要让用户看到 admin 改过的值
app.get('/api/pokemon/:id', async (req, res) => {
  const rawP = pokemonById.get(Number(req.params.id));
  if (!rawP) return res.status(404).json({ error: '未找到精灵' });
  // v1.4.21 韩明+沈喆：先合并 overrides 再走后续逻辑，所有下游（breakdown / base / 公开返回）都看 admin 改后的值
  const overrides = await getPokemonOverridesCached();
  const ov = overrides[String(rawP.id)];
  const p = ov ? mergePokemonWithOverride(rawP, ov) : rawP;

  const petInstanceId = String(req.query.petInstanceId || '').trim();
  if (!petInstanceId || !req.session?.userId) return res.json(p);

  try {
    const db = await loadDb();
    const user = (db.users || []).find(u => Number(u.id) === Number(req.session.userId));
    if (!user) return res.json(p);
    const pet = (user.pokemon || []).find(x => String(x.instanceId) === petInstanceId);
    if (!pet) return res.json(p);

    // 复用 v1.4.4 getEffectiveStatsWithBreakdown（game-logic.mjs line 2977-3065）
    // v1.4.5-rev3 PM（NG bug: Donphan 5⭐ +50 没显示）：
    // 真因 — 之前漏传第三参数 meta=p（pokemon.json raw），导致 pokemonBaseStats(null) → base 全 0
    //   → final = 0 + starBonus(50) + equipBonus(1-4) = 50-54，正好 NG 看到的数。
    // 修：第三参数传 p（dex pokemon raw）让 base 走真 baseStats。
    let breakdown = null;
    try {
      const mod = await import('./game-logic.mjs');
      if (typeof mod.getEffectiveStatsWithBreakdown === 'function') {
        breakdown = mod.getEffectiveStatsWithBreakdown(pet, user, p);
      }
    } catch (_) { /* 兜底：缺失就保持 raw */ }

    // 把 breakdown 嵌入 p.stats 顶层（不破坏原始短键 hp/attack/... 让旧前端继续工作）
    const stats = { ...(p.stats || {}) };
    if (breakdown) {
      stats.base = breakdown.base;
      stats.equipBonus = breakdown.equipBonus;
      stats.setBonus = breakdown.setBonus;
      stats.starBonus = breakdown.starBonus;
      stats.evolBonus = breakdown.evolBonus;
      stats.final = breakdown.final;
      stats.totalBonus = breakdown.totalBonus;
      stats.totalBonusSum = breakdown.totalBonusSum;
      stats.setBonusActive = breakdown.setBonusActive;
    }
    res.json({ ...p, stats, _owned: true, _petInstanceId: petInstanceId });
  } catch (err) {
    console.warn('[/api/pokemon/:id] inject breakdown failed (non-fatal):', err.message);
    res.json(p);
  }
});

// Qwish 原创精灵公开图鉴端点（无需登录，所有用户都能查）
app.get('/api/creatures', async (req, res) => {
  const list = (creaturesData.creatures || []).map(c => ({
    id: c.id,
    name: c.name,
    displayName: c.displayName,
    types: c.types,
    rarity: c.rarity,
    spritePath: c.spritePath,
  }));
  res.json({ version: creaturesData.version, count: list.length, creatures: list });
});
app.get('/api/creatures/:id', async (req, res) => {
  const c = creatureById.get(Number(req.params.id));
  if (!c) return res.status(404).json({ error: '精灵不存在' });
  res.json({ creature: c });
});

app.get('/api/wild/regions', requireAuth, (req, res) => res.json({ regions: wildRegions(), defaultRegionId: 'grassland' }));

app.get('/api/wild/state', requireAuth, async (req, res, next) => {
  try {
    const out = await mutateDb(async db => {
      const user = db.users.find(u => u.id === req.session.userId);
      if (!user) throw Object.assign(new Error('未登录'), { status: 401 });
      const progress = ensureWildProgress(user, { today: gameDayKey() });
      return { progress };
    });
    res.json({ progress: out.progress, regions: wildRegions(), defaultRegionId: 'grassland' });
  } catch (err) { next(err); }
});

app.post('/api/wild/explore', requireAuth, async (req, res, next) => {
  try {
    if (pendingMandatoryWildBattle(req.session, req.session.userId)) {
      return res.status(423).json({ error: '已进化精灵必须先完成 PK，不能直接寻找新的草丛' });
    }
    const node = findWildNode(req.body?.nodeId);
    if (!node) return res.status(404).json({ error: 'wild node not found' });
    const out = await mutateDb(async db => {
      const user = db.users.find(u => u.id === req.session.userId);
      if (!user) throw Object.assign(new Error('未登录'), { status: 401 });
      const progress = ensureWildProgress(user, { today: gameDayKey() });
      const regionProgress = progress.regionProgress[node.regionId];
      const unlocked = node.unlockedByDefault || regionProgress?.unlockedNodeIds?.includes(node.id);
      if (!unlocked) throw Object.assign(new Error('wild node locked'), { status: 403 });
      progress.currentRegionId = node.regionId;
      progress.currentNodeId = node.id;
      const seed = process.env.NODE_ENV === 'test' && req.body?.seed
        ? String(req.body.seed)
        : `${user.id}:${node.id}:${crypto.randomUUID()}`;
      const event = pickWildExploreEvent({ user, node, seed });
      if (event.type === 'wild-encounter') {
        applyWildTaskProgress(user, { type: 'explore', regionId: node.regionId, nodeId: node.id });
        if (user.wildProgress?.regionProgress?.[node.regionId]) user.wildProgress.regionProgress[node.regionId].emptyStreak = 0;
      } else {
        applyWildTaskProgress(user, { type: event.type, regionId: node.regionId, nodeId: node.id });
      }
      if (event.type === 'item-find') {
        const rewardPick = pickWildExploreItemReward();
        event.rewardItem = addWildBagItem(user, rewardPick.name, rewardPick.qty);
      }
      const healPrompt = event.type === 'knowledge-spark';
      db.audit.push({ at: new Date().toISOString(), type: 'wild-explore', userId: user.id, regionId: node.regionId, nodeId: node.id, eventType: event.type });
      return { event, progress: user.wildProgress, user, healPrompt };
    });
    res.json({ event: out.event, progress: out.progress, user: publicUser(out.user), healPrompt: out.healPrompt });
  } catch (err) { next(err); }
});

app.post('/api/wild/tasks/claim', requireAuth, async (req, res, next) => {
  try {
    const out = await mutateDb(async db => {
      const user = db.users.find(u => u.id === req.session.userId);
      if (!user) throw Object.assign(new Error('未登录'), { status: 401 });
      ensureWildProgress(user, { today: gameDayKey() });
      const claimed = claimWildTaskReward(user, String(req.body?.taskId || ''));
      if (!claimed.ok) {
        return { ok: false, status: claimed.status || 400, reason: claimed.reason, message: claimed.message || claimed.reason || 'claim failed', progress: user.wildProgress, user };
      }
      db.audit.push({ at: new Date().toISOString(), type: 'wild-task-claim', userId: user.id, taskId: req.body?.taskId, reward: claimed.reward });
      return { ok: true, reward: claimed.reward, progress: user.wildProgress, user };
    });
    if (!out.ok) return res.status(out.status).json({ reason: out.reason, message: out.message, progress: out.progress, user: publicUser(out.user) });
    res.json({ reward: out.reward, progress: out.progress, user: publicUser(out.user) });
  } catch (err) { next(err); }
});

app.get('/api/pokedex', requireAuth, async (req, res) => {
  const db = await loadDb();
  const user = db.users.find(u => u.id === req.session.userId);
  if (!user) return res.status(401).json({ error: '未登录' });
  res.json(buildPokedexView(user, pokemon));
});

app.get('/api/wild/encounter', requireAuth, async (req, res, next) => {
  try {
    delete req.session.wildEncounter;
    delete req.session.wildCreature;

    if (!creatureById.size) return res.status(503).json({ error: '原创精灵池未加载' });
    const regionId = String(req.query.regionId || 'grassland');
    const region = getWildRegion(regionId);
    if (!region) return res.status(400).json({ error: '未知野外区域' });

    const tw = region.tierWeights || {};
    const base = { common: 0.6, uncommon: 0.25, rare: 0.10, legendary: 0.05 };
    const weighted = {
      common: base.common * (tw.common ?? 1),
      uncommon: base.uncommon * (tw.uncommon ?? 1),
      rare: base.rare * ((tw.rare ?? 1) + (tw.epic ?? 0) * 0.3),
      legendary: base.legendary * (tw.legendary ?? 1),
    };
    const totalW = weighted.common + weighted.uncommon + weighted.rare + weighted.legendary;
    const rarityRoll = Math.random() * Math.max(totalW, 0.001);
    let targetRarity = 'common';
    let acc = 0;
    for (const r of ['common', 'uncommon', 'rare', 'legendary']) {
      acc += weighted[r];
      if (rarityRoll < acc) { targetRarity = r; break; }
    }
    const allWildCreatures = Array.from(creatureById.values()).filter(canWildEncounterCreature);
    let pool = allWildCreatures.filter(c => String(c.rarity || 'common').toLowerCase() === targetRarity);
    if (!pool.length) pool = allWildCreatures;
    if (!pool.length) throw Object.assign(new Error('野外暂时没有可捕捉精灵'), { status: 503 });
    const creature = pool[Math.floor(Math.random() * pool.length)];
    const compat = pokemonToCompatShape(creature);
    const tierInfo = pokemonEncounterTier(compat);
    const encounterId = crypto.randomUUID();
    const now = new Date().toISOString();
    const minL = Math.max(1, Number(region.minLevel ?? 1));
    const maxL = Math.max(minL, Number(region.maxLevel ?? Math.max(minL, 5)));
    const wildLevel = minL + Math.floor(Math.random() * (maxL - minL + 1));

    const result = await mutateDb(async db => {
      const user = db.users.find(u => u.id === req.session.userId);
      if (!user) throw Object.assign(new Error('未登录'), { status: 401 });
      const progress = ensureWildProgress(user, { today: gameDayKey() });
      progress.currentRegionId = region.id;
      recordPokedexSeen(user, compat, { now, regionId: region.id });
      applyWildTaskProgress(user, { type: 'encounter', regionId: region.id, creature, pokemon: compat });
      clearWildEncounterBuffs(user.wildProgress, region.id);
      return { progress: user.wildProgress };
    });
    req.session.wildCreature = {
      encounterId,
      userId: req.session.userId,
      creatureId: creature.id,
      level: wildLevel,
      regionId: region.id,
      createdAt: now,
      encounteredAt: now,
    };
    res.json({
      mode: 'creature',
      encounterId,
      creature: publicWildCreature(creature),
      pokemon: safeWildPokemon(compat),
      level: wildLevel,
      tier: tierInfo.tier,
      tierLabel: tierInfo.label,
      reason: tierInfo.reason,
      region: wildRegionSummary(region.id),
      catchRates: wildCatchRates(compat),
      ballRules: wildBallRules,
      requiresBattle: false,
      isBaseForm: true,
      progress: result.progress,
    });
  } catch (err) { next(err); }
});

app.post('/api/wild/catch', requireAuth, async (req, res, next) => {
  try {
    const encounter = req.session.wildCreature;
    const encounterId = String(req.body?.encounterId || '');
    const ball = String(req.body?.ball || 'poke-ball');
    if (!encounter || encounter.userId !== req.session.userId || encounter.encounterId !== encounterId) {
      delete req.session.wildCreature;
      delete req.session.wildEncounter;
      return res.status(409).json({ error: '只能捕捉当前野外遭遇' });
    }
    if (isWildEncounterExpired(encounter)) {
      delete req.session.wildCreature;
      delete req.session.wildEncounter;
      return res.status(410).json({ error: '本次野外遭遇已超时，请重新探索' });
    }

    const target = creatureById.get(Number(encounter.creatureId));
    if (!target) return res.status(404).json({ error: '遭遇精灵不存在' });
    if (!canWildEncounterCreature(target)) {
      delete req.session.wildCreature;
      delete req.session.wildEncounter;
      return res.status(403).json({ error: ZODIAC_WILD_BLOCK_MESSAGE });
    }

    const compat = pokemonToCompatShape(target);
    const chance = catchChance({ pokemon: compat, ball, hpRatio: null });
    const success = Math.random() < chance;
    const result = await mutateDb(async db => {
      const user = db.users.find(u => u.id === req.session.userId);
      if (!user) throw Object.assign(new Error('未登录'), { status: 401 });
      user.pokemon ||= [];
      user.bag = Array.isArray(user.bag) ? user.bag : [];
      const bagItem = user.bag.find(i => ballMatches(i, ball));
      if (!bagItem || Number(bagItem.qty || 0) <= 0) throw Object.assign(new Error('该卡牌数量不足'), { status: 400 });
      bagItem.qty = Number(bagItem.qty) - 1;
      if (bagItem.qty <= 0) user.bag = user.bag.filter(i => !ballMatches(i, ball));
      const regionId = encounter.regionId || 'grassland';
      let pet = null;
      const now = new Date().toISOString();
      if (success) {
        pet = normalizePet({
          pokemonId: target.id,
          nickname: target.displayName || target.name,
          level: Number(encounter.level || 1),
          exp: 0,
          obtainedAt: now,
          source: 'wild-catch',
          active: user.pokemon.length === 0,
        });
        user.pokemon.push(pet);
        recordPokedexCaught(user, compat, { now, regionId });
      }
      updateWildChainAfterCatch(user, { regionId, success, evolved: false });
      applyWildTaskProgress(user, { type: 'catch', regionId, success, evolved: false, ball, creature: target, pokemon: compat });
      db.audit.push({ at: now, type: 'wild-catch', userId: user.id, pokemonId: target.id, creatureId: target.id, ball, success, chance, tier: pokemonEncounterTier(compat).tier, regionId });
      return { user, pet, progress: user.wildProgress };
    });
    delete req.session.wildCreature;
    delete req.session.wildEncounter;
    res.json({
      mode: 'creature',
      success,
      chance,
      ball,
      creatureId: target.id,
      level: Number(encounter.level || 1),
      creature: publicWildCreature(target),
      pokemon: safeWildPokemon(compat),
      pet: result.pet,
      user: publicUser(result.user),
      progress: result.progress,
    });
  } catch (err) { next(err); }
});


app.post('/api/battle/wild-challenge', requireAuth, async (req, res, next) => {
  try {
    const encounterId = String(req.body?.encounterId || '');
    const petInstanceId = String(req.body?.petInstanceId || '');
    const currentCreatureEncounter = req.session.wildCreature;
    if (currentCreatureEncounter && currentCreatureEncounter.userId === req.session.userId && currentCreatureEncounter.encounterId === encounterId) {
      try {
        const wc = currentCreatureEncounter;
        if (isWildEncounterExpired(wc)) {
          delete req.session.wildCreature;
          delete req.session.wildEncounter;
          return res.status(410).json({ error: '本次野外遭遇已超时，请重新探索' });
        }
        const wildMeta = creatureById.get(Number(wc.creatureId));
        if (!wildMeta) return res.status(404).json({ error: '野生精灵不存在' });
        if (!canWildEncounterCreature(wildMeta)) {
          delete req.session.wildCreature;
          delete req.session.wildEncounter;
          return res.status(403).json({ error: ZODIAC_WILD_BLOCK_MESSAGE });
        }
        const target = pokemonToCompatShape(wildMeta);
        const out = await mutateDb(async db => {
          const user = db.users.find(u => u.id === req.session.userId);
          if (!user) throw Object.assign(new Error('未登录'), { status: 401 });
          user.pokemon ||= [];
          const pet = activePet(user, petInstanceId);
          if (!pet) throw Object.assign(new Error('没有可参战的精灵'), { status: 400 });
          const petInfo = pokemonById.get(Number(pet.pokemonId));
          if (!petInfo) throw Object.assign(new Error('我方精灵资料缺失'), { status: 500 });
          const battle = resolveWildBattle({
            user,
            pet,
            petPokemon: petInfo,
            targetPokemon: target,
            wildLevel: Number(wc.level || 1),
            seed: `creature:${wc.creatureId}:${wc.encounterId}:${req.sessionID || ''}`,
          });
          if (!battle.ok) throw Object.assign(new Error(battle.reason), { status: battle.status || 400 });
          let penalty = null;
          const nowIso = new Date().toISOString();
          if (battle.won === false) {
            penalty = applyWildBattleLossPenalty({ pet, targetPokemon: target, now: nowIso });
            db.audit.push({ at: nowIso, type: 'wild-battle-creature-loss', userId: user.id, creatureId: wildMeta.id, level: wc.level, instanceId: pet.instanceId, penalty: penalty?.applied ? { friendshipDelta: penalty.friendshipDelta, expDelta: penalty.expDelta, fatigueDelta: penalty.fatigueDelta, healingUntil: penalty.healingUntil } : null });
          }
          db.audit.push({ at: nowIso, type: 'wild-battle-creature', userId: user.id, creatureId: wildMeta.id, won: battle.won, petPower: battle.petPower, targetPower: battle.targetPower, instanceId: pet.instanceId });
          return { user, battle, pet, penalty };
        });
        wc.battleAttempted = true;
        wc.battleWildHpRatio = out.battle.wildHpRatio;
        wc.battleTargetFainted = !!out.battle.targetFainted;
        return res.json({
          mode: 'creature',
          battle: out.battle,
          canCatch: out.battle.canCatch,
          catchRates: out.battle.canCatch ? wildCatchRates(target, out.battle.wildHpRatio, false) : wildCatchRates(target),
          user: publicUser(out.user),
          pet: out.pet,
          penalty: out.penalty,
          creature: publicWildCreature(wildMeta),
          pokemon: safeWildPokemon(target),
        });
      } catch (err) { return next(err); }
    }
    const encounter = req.session.wildEncounter;
    if (!encounter || encounter.userId !== req.session.userId || encounter.encounterId !== encounterId) return res.status(409).json({ error: '只能挑战当前野外遭遇' });
    // 陆衡 2026-05-24（Bug 19）：过期 encounter 直接拒绝并清字段。
    if (isWildEncounterExpired(encounter)) { delete req.session.wildEncounter; return res.status(410).json({ error: '本次野外遭遇已超时，请重新探索' }); }
    const target = pokemonById.get(Number(encounter.pokemonId));
    if (!target) return res.status(404).json({ error: '遭遇精灵不存在' });
    if (isZodiacSpecialPokemon(target)) {
      const out = await mutateDb(async db => {
        const user = db.users.find(u => u.id === req.session.userId);
        if (!user) throw Object.assign(new Error('未登录'), { status: 401 });
        db.audit.push({ at: new Date().toISOString(), type: 'zodiac-flee-on-attack', userId: user.id, pokemonId: target.id, regionId: encounter.regionId || null });
        return { user };
      });
      delete req.session.wildEncounter;
      delete req.session.wildCreature;
      return res.json({ fled: true, canCatch: false, battle: null, pokemon: safeWildPokemon(target), user: publicUser(out.user), message: '生肖灵兽受到攻击后化作金光逃走了。' });
    }
    if (canDirectCatchPokemon(target)) return res.status(409).json({ error: '基础形态无需挑战，可直接尝试捕捉' });
    const result = await mutateDb(async db => {
      const user = db.users.find(u => u.id === req.session.userId);
      if (!user) throw Object.assign(new Error('未登录'), { status: 401 });
      const pet = user.pokemon.find(p => p.instanceId === petInstanceId) || activePet(user, petInstanceId);
      if (!pet) throw Object.assign(new Error('请先选择出战精灵'), { status: 400 });
      const petInfo = pokemonById.get(Number(pet.pokemonId));
      const battle = resolveWildBattle({ user, pet, petPokemon: petInfo, targetPokemon: target, wildLevel: Number(encounter.level || 1), seed: `${encounter.encounterId}:${req.sessionID || ''}` });
      if (!battle.ok) throw Object.assign(new Error(battle.reason), { status: battle.status || 400 });
      encounter.battleAttempted = true; encounter.battleWildHp = battle.wildHp; encounter.battleWildMaxHp = battle.wildMaxHp; encounter.battleWildHpRatio = battle.wildHpRatio; encounter.battleTargetFainted = !!battle.targetFainted;
      if (battle.canCatch) { encounter.battleCaptureAllowed = true; encounter.battleWonAt = battle.at; encounter.battleByPetInstanceId = pet.instanceId; } else { encounter.battleCaptureAllowed = false; }
      // 失败惩罚 + 重试机会（沈喆 NG 反馈：失败要"白打"有代价）
      let penalty = null;
      let retryStatus = null;
      let evolvedChallengeStatus = null;
      const nowIso = new Date().toISOString();
      if (!battle.won) {
        penalty = applyWildBattleLossPenalty({ pet, targetPokemon: target, now: nowIso });
        const todayKey = nowIso.slice(0, 10);
        if (!user.battleRetry || user.battleRetry.date !== todayKey) user.battleRetry = { date: todayKey, used: 0 };
        retryStatus = { date: todayKey, used: Number(user.battleRetry.used || 0), max: 3, remaining: Math.max(0, 3 - Number(user.battleRetry.used || 0)) };
        // 张策 PM 第 27 轮（NG: 遭遇时已扣，挑战失败不再二次扣）：
        // failCount 已经在 /api/wild/encounter 触发时 +1，这里失败只读不写，避免双重扣减。
        const ecDay = gameDayKey();
        const ecRead = user.evolvedChallenge && user.evolvedChallenge.date === ecDay ? user.evolvedChallenge : { date: ecDay, failCount: 0 };
        evolvedChallengeStatus = { date: ecRead.date, failCount: Number(ecRead.failCount || 0), max: 3, remaining: Math.max(0, 3 - Number(ecRead.failCount || 0)) };
        db.audit.push({ at: nowIso, type: 'wild-battle-loss', userId: user.id, pokemonId: target.id, petInstanceId: pet.instanceId, penalty: penalty?.applied ? { friendshipDelta: penalty.friendshipDelta, expDelta: penalty.expDelta, fatigueDelta: penalty.fatigueDelta, healingUntil: penalty.healingUntil } : null, regionId: encounter.regionId || null, evolvedChallengeFailCount: Number(ecRead.failCount || 0) });
      } else {
        // 胜利不重置 failCount（NG 反馈："失败 3 次当日锁定"= 累计 3 次失败，不被胜利洗）
        const ecDay = gameDayKey();
        const ecVal = user.evolvedChallenge && user.evolvedChallenge.date === ecDay ? user.evolvedChallenge : { date: ecDay, failCount: 0 };
        evolvedChallengeStatus = { date: ecVal.date, failCount: Number(ecVal.failCount || 0), max: 3, remaining: Math.max(0, 3 - Number(ecVal.failCount || 0)) };
      }
      db.audit.push({ at: nowIso, type: 'wild-battle', userId: user.id, pokemonId: target.id, petInstanceId: pet.instanceId, won: battle.won, petPower: battle.petPower, targetPower: battle.targetPower, regionId: encounter.regionId || null });
      return { user, pet, petInfo, battle, penalty, retryStatus, evolvedChallengeStatus };
    });
    const evolvedAfterBattle = result.battle.canCatch && !canDirectCatchPokemon(target);
    res.json({ battle: result.battle, canCatch: result.battle.canCatch, catchRates: result.battle.canCatch ? wildCatchRates(target, result.battle.wildHpRatio, evolvedAfterBattle) : wildCatchRates(target), user: publicUser(result.user), pet: result.pet, pokemon: safeWildPokemon(target), penalty: result.penalty, retryStatus: result.retryStatus, evolvedChallenge: result.evolvedChallengeStatus });
  } catch (err) { next(err); }
});

// 失败后"再战一次"消费一次重试机会（每用户每日 3 次，受 PET_PARADISE_DISABLE_LOSS_PENALTY 影响）
app.post('/api/battle/wild-retry', requireAuth, async (req, res, next) => {
  try {
    const out = await mutateDb(async db => {
      const user = db.users.find(u => u.id === req.session.userId && !u.disabled);
      if (!user) throw Object.assign(new Error('未登录'), { status: 401 });
      const todayKey = gameDayKey();
      if (!user.battleRetry || user.battleRetry.date !== todayKey) user.battleRetry = { date: todayKey, used: 0 };
      const used = Number(user.battleRetry.used || 0);
      if (used >= 3) throw Object.assign(new Error('今日重试次数已用完，明天再来'), { status: 429, code: 'BATTLE_RETRY_EXHAUSTED' });
      // 韩明 + 沈喆 2026-05-24 (NG 反馈 #46)：已进化挑战 3 次/日 锁定后，再战入口也要挡。
      // wild-challenge 失败分支已经累加过 evolvedChallenge.failCount，retry 不再二次累加，
      // 只读取当前状态：1) 锁定时 423 拒绝再战 2) response 带 evolvedChallenge 供前端同步。
      const ec = user.evolvedChallenge && user.evolvedChallenge.date === todayKey
        ? user.evolvedChallenge
        : { date: todayKey, failCount: 0 };
      if (Number(ec.failCount || 0) >= 3) {
        throw Object.assign(new Error('今日已进化挑战失败 3 次，明日再战'), { status: 423, code: 'EVOLVED_CHALLENGE_LOCKED' });
      }
      user.battleRetry.used = used + 1;
      db.audit.push({ at: new Date().toISOString(), type: 'wild-battle-retry', userId: user.id, used: user.battleRetry.used, evolvedChallengeFailCount: Number(ec.failCount || 0) });
      const evolvedChallenge = { date: ec.date, failCount: Number(ec.failCount || 0), max: 3, remaining: Math.max(0, 3 - Number(ec.failCount || 0)) };
      return { retry: { date: todayKey, used: user.battleRetry.used, max: 3, remaining: Math.max(0, 3 - user.battleRetry.used) }, evolvedChallenge, user };
    });
    res.json({ retry: out.retry, evolvedChallenge: out.evolvedChallenge, user: publicUser(out.user) });
  } catch (err) { next(err); }
});

app.get('/api/battle/opponents', requireAuth, async (req, res) => {
  const db = await loadDb(); const user = db.users.find(u => u.id === req.session.userId); if (!user) return res.status(401).json({ error: '未登录' });
  const sample = pokemon.filter(p => !canDirectCatchPokemon(p)).slice(0, 12).map(p => ({ pokemon: safeWildPokemon(p), targetPower: estimateWildPokemonBattlePower(p) }));
  const pets = (user.pokemon || []).map(pet => ({ pet, pokemon: safeWildPokemon(pokemonById.get(Number(pet.pokemonId)) || {}), power: estimatePokemonBattlePower(pet, pokemonById.get(Number(pet.pokemonId)) || {}) }));
  res.json({ pets, wildEvolved: sample });
});

app.get('/api/chat/channels', requireAuth, async (req, res) => {
  const db = await loadDb(); const user = db.users.find(u => u.id === req.session.userId); if (!user) return res.status(401).json({ error: '未登录' });
  const channels = [{ id: 'world', channel: 'world', name: '世界频道', ephemeral: true, quota: worldChatQuota(user) }];
  if (user.schoolId) channels.push({ id: 'school', channel: 'school', schoolId: user.schoolId, name: '校园频道', ephemeral: false });
  res.json({ channels });
});
app.get('/api/chat/messages', requireAuth, async (req, res) => {
  const db = await loadDb(); const user = db.users.find(u => u.id === req.session.userId); if (!user) return res.status(401).json({ error: '未登录' });
  const channel = String(req.query.channel || 'world');
  if (channel === 'world') return res.json({ messages: currentWorldMessages().map(m => ({ ...safeChatMessage(db, m), live: true })), ephemeral: true, storage: 'memory-and-localStorage' });
  if (channel === 'school' && !user.schoolId) return res.status(403).json({ error: '未加入校园' });
  const messages = (db.chatMessages || []).filter(m => m.channel === channel && canReadChat(user, m)).slice(-80).map(m => safeChatMessage(db, m));
  res.json({ messages, ephemeral: false, storage: 'database' });
});
app.post('/api/chat/messages', requireAuth, requireAdultOrConsent, async (req, res, next) => {
  try {
    const channel = String(req.body?.channel || 'world');
    const content = String(req.body?.content || '').trim();
    if (!['world', 'school'].includes(channel)) return res.status(400).json({ error: '未知频道' });
    if (content.length < 1 || content.length > 280) return res.status(400).json({ error: '消息长度需 1-280 字' });
    if (channel === 'world') {
      // P0-2 fix: wrap read-modify-write in mutateDb so concurrent senders cannot
      // lose-update worldChatQuota.count or small-horn inventory. P0-1 fix: the
      // previous code referenced saveMysqlDbOrJson / saveMysqlDb which never got
      // imported after the Week 1 store refactor (only loadDb/saveDb/mutateDb are
      // imported from ./store/index.mjs) -- every successful world-chat post 500'd.
      let spendOut = null;
      let outMsg = null;
      let dbRef = null;
      try {
        await mutateDb(async db => {
          dbRef = db;
          const user = db.users.find(u => u.id === req.session.userId);
          if (!user) throw Object.assign(new Error('未登录'), { status: 401 });
          const spend = spendWorldChatQuota(user, { useSmallHorn: req.body?.useSmallHorn === true });
          spendOut = spend;
          if (!spend.ok) return; // still persist the user mutation (none expected, but cheap) and bail
          outMsg = pushWorldChatMessage({ id: `w-${Date.now()}-${WORLD_CHAT_PROCESS_NONCE}-${nextWorldChatId++}`, channel: 'world', schoolId: null, userId: user.id, content, likes: [], hidden: false, createdAt: new Date().toISOString() });
        });
      } catch (err) { return next(err); }
      if (!spendOut || !spendOut.ok) {
        return res.status((spendOut && spendOut.status) || 400).json({ error: spendOut && spendOut.reason, quota: spendOut && spendOut.quota, code: 'WORLD_CHAT_QUOTA' });
      }
      return res.status(201).json({ message: { ...safeChatMessage(dbRef, outMsg), live: true }, ephemeral: true, storage: 'memory-and-localStorage', quota: spendOut.quota, usedSmallHorn: spendOut.usedSmallHorn });
    }
    const result = await mutateDb(async db => {
      const user = db.users.find(u => u.id === req.session.userId); if (!user) throw Object.assign(new Error('未登录'), { status: 401 });
      if (!user.schoolId) throw Object.assign(new Error('未加入校园'), { status: 403 });
      const msg = { id: db.nextChatId++, channel, schoolId: user.schoolId, userId: user.id, content, likes: [], hidden: false, createdAt: new Date().toISOString() };
      db.chatMessages.push(msg); db.audit.push({ at: msg.createdAt, type: 'chat-message', userId: user.id, channel, messageId: msg.id, schoolId: msg.schoolId }); return safeChatMessage(db, msg);
    });
    res.status(201).json({ message: result, ephemeral: false, storage: 'database' });
  } catch (err) { next(err); }
});
app.post('/api/chat/messages/:id/like', requireAuth, async (req, res, next) => {
  try {
    const id = String(req.params.id);
    if (id.startsWith('w-')) {
      // 陆衡 + 韩明 2026-05-24（Bug 16）：旧实现直接在 loadDb 之后裸读裸写 worldChatMessages（in-memory 数组），
      // 用户极速双击 / 多 tab 同时点 like 会两个请求都看到旧 likes 数组不含 user.id，于是各自 push，
      // 同一 user.id 会进数组两次。修复：1) 用 mutateDb 串行化整个 like 操作；2) push 前显式 dedupe
      // （即使 mutateDb lock 失败也兜底）。世界消息不落盘，mutateDb 仅用作互斥锁。
      const out = await mutateDb(async db => {
        const user = db.users.find(u => u.id === req.session.userId);
        if (!user) throw Object.assign(new Error('未登录'), { status: 401 });
        const m = worldChatMessages.find(x => String(x.id) === id);
        // P0 fix (NG v1.5 reg): world 消息是 ephemeral 内存存储，server 重启 / 80 条 LRU
        // 后就消失。但前端 localStorage 还缓存着旧消息会渲染出来。旧逻辑用通用 404
        // "消息不存在"误导用户，给出更明确的 410 + 文案，前端可据此提示"已过期"。
        if (!m) throw Object.assign(new Error('该世界消息已过期，无法点赞（世界频道仅保留运行期内存消息）'), { status: 410 });
        m.likes ||= [];
        // 先 dedupe：移除所有重复 user.id（防御已被旧版本写脏的数据）
        m.likes = m.likes.filter((x, i) => m.likes.indexOf(x) === i);
        const i = m.likes.indexOf(user.id);
        if (i >= 0) m.likes.splice(i, 1);
        else m.likes.push(user.id);
        return safeChatMessage(db, m);
      });
      return res.json({ message: out, ephemeral: true });
    }
    const out = await mutateDb(async db => { const user = db.users.find(u => u.id === req.session.userId); const m = db.chatMessages.find(x => Number(x.id) === Number(req.params.id)); if (!user || !m || !canReadChat(user, m)) throw Object.assign(new Error('消息不存在'), { status: 404 }); m.likes ||= []; const i = m.likes.indexOf(user.id); if (i >= 0) m.likes.splice(i, 1); else m.likes.push(user.id); return safeChatMessage(db, m); }); res.json({ message: out, ephemeral: false });
  } catch (err) { next(err); }
});

app.get('/api/admin/schools', requireAdmin, async (req, res) => { const db = await loadDb(); const buckets = buildSchoolBuckets(db); res.json({ schools: (db.schools || []).map(s => schoolAdminView(db, s, buckets)), users: db.users.map(u => adminUserView(db, u)) }); });
app.post('/api/admin/schools', requireAdmin, async (req, res, next) => { try { const out = await mutateDb(async db => { const name = String(req.body?.name || '').trim(); if (name.length < 2 || name.length > 60) throw Object.assign(new Error('校园名称需为 2-60 字'), { status: 400 }); const code = String(req.body?.code || name.toLowerCase().replace(/\s+/g, '-')).trim().slice(0, 32); const inviteCode = normalizeInviteCode(req.body?.inviteCode) || generateInviteCode(db, code || name); if ((db.schools || []).some(s => normalizeInviteCode(s.inviteCode || s.code) === inviteCode)) throw Object.assign(new Error('邀请码已存在'), { status: 409 }); const school = { id: db.nextSchoolId++, name, code, inviteCode, city: String(req.body?.city || '').trim().slice(0, 40), description: String(req.body?.description || '').trim().slice(0, 200), active: req.body?.active !== false, createdAt: new Date().toISOString(), createdBy: req.session.userId }; db.schools.push(school); db.audit.push({ at: school.createdAt, type: 'school-create', userId: req.session.userId, schoolId: school.id }); return schoolPublic(school, { includeInviteCode: true }); }); res.status(201).json({ school: out }); } catch (err) { next(err); } });
app.patch('/api/admin/schools/:schoolId', requireAdmin, async (req, res, next) => { try { const out = await mutateDb(async db => { const school = db.schools.find(s => Number(s.id) === Number(req.params.schoolId)); if (!school) throw Object.assign(new Error('校园不存在'), { status: 404 }); for (const k of ['name','code','city','description']) if (req.body?.[k] !== undefined) school[k] = String(req.body[k]).trim().slice(0, k === 'description' ? 200 : k === 'code' ? 32 : 60); /* P1 fix: code was 60 here but POST is 32 — keep them aligned at 32 */ if (req.body?.inviteCode !== undefined) { const inviteCode = normalizeInviteCode(req.body.inviteCode); if (!inviteCode) throw Object.assign(new Error('邀请码不能为空'), { status: 400 }); if ((db.schools || []).some(s => Number(s.id) !== Number(school.id) && normalizeInviteCode(s.inviteCode || s.code) === inviteCode)) throw Object.assign(new Error('邀请码已存在'), { status: 409 }); school.inviteCode = inviteCode; } if (!school.inviteCode) school.inviteCode = generateInviteCode(db, school.code || school.name); if (req.body?.active !== undefined) school.active = !!req.body.active; db.audit.push({ at: new Date().toISOString(), type: 'school-patch', userId: req.session.userId, schoolId: school.id }); return schoolPublic(school, { includeInviteCode: true }); }); res.json({ school: out }); } catch (err) { next(err); } });
app.post('/api/admin/schools/:schoolId/members', requireAdmin, async (req, res, next) => { try { const out = await mutateDb(async db => { const school = db.schools.find(s => Number(s.id) === Number(req.params.schoolId)); const user = db.users.find(u => Number(u.id) === Number(req.body?.userId)); if (!school || !user) throw Object.assign(new Error('校园或用户不存在'), { status: 404 }); user.schoolId = school.id; user.schoolRole = 'member'; db.audit.push({ at: new Date().toISOString(), type: 'school-member-add', userId: req.session.userId, targetUserId: user.id, schoolId: school.id }); return { school: schoolPublic(school), user: publicUser(user) }; }); res.json(out); } catch (err) { next(err); } });
app.delete('/api/admin/schools/:schoolId/members/:userId', requireAdmin, async (req, res, next) => { try { const out = await mutateDb(async db => { const user = db.users.find(u => Number(u.id) === Number(req.params.userId)); if (!user || Number(user.schoolId) !== Number(req.params.schoolId)) throw Object.assign(new Error('成员不存在'), { status: 404 }); user.schoolId = null; user.schoolRole = null; db.audit.push({ at: new Date().toISOString(), type: 'school-member-remove', userId: req.session.userId, targetUserId: user.id, schoolId: Number(req.params.schoolId) }); return { user: publicUser(user) }; }); res.json(out); } catch (err) { next(err); } });
app.get('/api/admin/chat/messages', requireAdmin, async (req, res) => { const db = await loadDb(); const channel = String(req.query.channel || 'all'); const schoolId = req.query.schoolId ? Number(req.query.schoolId) : null; const messages = (db.chatMessages || []).filter(m => (channel === 'all' || m.channel === channel) && (!schoolId || Number(m.schoolId) === schoolId)); res.json({ messages: messages.slice(-200).reverse().map(m => safeChatMessage(db, m)) }); });
app.get('/api/admin/users', requireAdmin, async (req, res) => { const db = await loadDb(); res.json(adminUsersList(db, req.query)); });
app.patch('/api/admin/users/:userId', requireAdmin, async (req, res, next) => {
  try {
    if (Number(req.params.userId) === Number(req.session.userId)) {
      throw Object.assign(new Error('不能对自己执行此操作'), { status: 403 });
    }
    const out = await mutateDb(async db => {
      const user = db.users.find(u => Number(u.id) === Number(req.params.userId));
      if (!user) throw Object.assign(new Error('用户不存在'), { status: 404 });
      const body = req.body || {};
      const before = {
        schoolId: user.schoolId || null,
        schoolRole: user.schoolRole || null,
        mode: user.mode === 'school' ? 'school' : 'casual',
        disabled: !!user.disabled,
        gradeLevel: user.gradeLevel || null,
        position: user.position || null,
        avatarId: Number(user.avatarId) || 1,
        bound: !!user.bound,
      };
      const requestedRole = body.schoolRole && ['teacher', 'member'].includes(String(body.schoolRole))
        ? String(body.schoolRole)
        : null;

      if (body.schoolId !== undefined) {
        const schoolId = body.schoolId === null || body.schoolId === '' ? null : Number(body.schoolId);
        if (schoolId) {
          const school = db.schools.find(s => Number(s.id) === schoolId && s.active !== false);
          if (!school) throw Object.assign(new Error('校园不存在或未启用'), { status: 400 });
          user.schoolId = school.id;
          user.schoolRole = requestedRole || 'member';
          user.mode = 'school';
        } else {
          user.schoolId = null;
          user.schoolRole = null;
          user.mode = 'casual';
        }
      } else if (body.schoolRole !== undefined) {
        if (body.schoolRole === null || body.schoolRole === '') {
          user.schoolRole = user.schoolId ? 'member' : null;
        } else if (requestedRole) {
          if (!user.schoolId) throw Object.assign(new Error('用户未加入校园，无法设置身份'), { status: 400 });
          user.schoolRole = requestedRole;
        } else {
          throw Object.assign(new Error('schoolRole 仅支持 teacher / member'), { status: 400 });
        }
      }

      if (body.gradeLevel !== undefined) {
        if (body.gradeLevel !== null && !GRADE_LEVEL_ENUM.includes(String(body.gradeLevel))) {
          throw Object.assign(new Error('年级取值无效'), { status: 400 });
        }
        user.gradeLevel = body.gradeLevel || null;
      }
      if (body.position !== undefined) {
        if (body.position !== null && !POSITION_ENUM.includes(String(body.position))) {
          throw Object.assign(new Error('身份取值无效'), { status: 400 });
        }
        user.position = body.position || null;
      }
      if (body.avatarId !== undefined) {
        const avatarId = Number(body.avatarId);
        if (!Number.isInteger(avatarId) || avatarId < 1 || avatarId > 20) {
          throw Object.assign(new Error('头像 ID 无效（1-20）'), { status: 400 });
        }
        user.avatarId = avatarId;
      }
      if (body.bound !== undefined) user.bound = !!body.bound;
      if (body.gradeLevel !== undefined || body.position !== undefined || body.avatarId !== undefined) {
        user.bound = true;
      }
      if (body.disabled !== undefined) user.disabled = !!body.disabled;

      const after = {
        schoolId: user.schoolId || null,
        schoolRole: user.schoolRole || null,
        mode: user.mode === 'school' ? 'school' : 'casual',
        disabled: !!user.disabled,
        gradeLevel: user.gradeLevel || null,
        position: user.position || null,
        avatarId: Number(user.avatarId) || 1,
        bound: !!user.bound,
      };
      db.audit.push({
        at: new Date().toISOString(),
        type: 'admin-user-patch',
        userId: req.session.userId,
        targetUserId: user.id,
        schoolId: user.schoolId || null,
        schoolRole: user.schoolRole || null,
        disabled: !!user.disabled,
        before,
        after,
        changes: diffObjects(before, after),
      });
      return { user: adminUserView(db, user) };
    });
    res.json(out);
  } catch (err) { next(err); }
});
// v1.7.x NG 收紧（账户是宝贵资产）：删号能力上收到 admin。仅软删，不物理移除（保留数据资产）。
// 自删防护：admin 不能删自己。软删 = status='deleted' + disabled=true + deletedAt/deletedBy。
app.post('/api/admin/users/:userId/delete', requireAdmin, async (req, res, next) => {
  try {
    if (Number(req.params.userId) === Number(req.session.userId)) throw Object.assign(new Error('不能对自己执行此操作'), { status: 403 });
    const out = await mutateDb(async db => {
      const user = db.users.find(u => Number(u.id) === Number(req.params.userId));
      if (!user) throw Object.assign(new Error('用户不存在'), { status: 404 });
      const now = new Date().toISOString();
      user.status = 'deleted';
      user.disabled = true;
      user.deletedAt = now;
      user.deletedBy = req.session.userId;
      db.audit ||= [];
      db.audit.push({ at: now, type: 'admin-user-delete', userId: req.session.userId, targetUserId: user.id, username: user.username || null });
      return { user: adminUserView(db, user) };
    });
    res.json(out);
  } catch (err) { next(err); }
});

app.delete('/api/admin/chat/messages/:id', requireAdmin, async (req, res, next) => { try { await mutateDb(async db => { const m = db.chatMessages.find(x => Number(x.id) === Number(req.params.id)); if (!m) throw Object.assign(new Error('消息不存在'), { status: 404 }); m.hidden = true; db.audit.push({ at: new Date().toISOString(), type: 'chat-hide', userId: req.session.userId, messageId: m.id }); }); res.json({ ok: true }); } catch (err) { next(err); } });

// ===== 客户端错误上报（许斌 / 任务 A） =====
// 前端 window.error / unhandledrejection 监听会 POST 这里。
// 不要求登录（未登录页面也可能抛错），但通过简陋限流避免被刷：保留最近 200 条，每 IP 每分钟最多 20 条。
// 任何投递失败都被前端 catch 吞掉，避免循环上报。
const __clientErrorRate = new Map(); // ip -> [timestamps]
// P1 (Wave 4): the Map grew unbounded — every novel IP added an entry that
// was never reclaimed even after its 60s rate-limit window expired. Long-running
// process => slow leak. Fixes:
//   1. Sweep every 5 minutes — drop any IP whose newest timestamp is >60s old.
//   2. Hard cap at 10_000 entries — if we ever overshoot the sweep cadence
//      under abusive load, evict the oldest half so the Map can't be weaponized.
const __CLIENT_ERROR_RATE_MAX = 10_000;
function __sweepClientErrorRate() {
  const now = Date.now();
  for (const [ip, ts] of __clientErrorRate) {
    if (!ts.length || now - ts[ts.length - 1] > 60_000) __clientErrorRate.delete(ip);
  }
  if (__clientErrorRate.size > __CLIENT_ERROR_RATE_MAX) {
    // emergency eviction: drop oldest half by last-touch timestamp
    const entries = [...__clientErrorRate.entries()].sort((a, b) => (a[1][a[1].length-1] || 0) - (b[1][b[1].length-1] || 0));
    for (let i = 0; i < Math.floor(entries.length / 2); i++) __clientErrorRate.delete(entries[i][0]);
  }
}
if (process.env.NODE_ENV !== 'test') {
  const __cerSweep = setInterval(__sweepClientErrorRate, 5 * 60_000);
  if (__cerSweep.unref) __cerSweep.unref();
}
app.post('/api/client-errors', async (req, res) => {
  try {
    const ip = String(req.ip || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
    const now = Date.now();
    // M-4 安全修复（2026-05-24 韩明）：未鉴权 endpoint，攻击者可用代理池灌噪声覆盖真实告警。
    // 登录态用 userId 做 key（每分钟 60 条），匿名态用 IP 做 key（每分钟 3 条 — 正常用户偶发报错足够）。
    const uid = req.session?.userId;
    const rateKey = uid ? `u:${uid}` : `ip:${ip}`;
    const rateLimit = uid ? 60 : 3;
    const bucket = (__clientErrorRate.get(rateKey) || []).filter(t => now - t < 60_000);
    if (bucket.length >= rateLimit) return res.status(429).json({ ok: false, error: 'client error rate limited', code: 'CLIENT_ERROR_RATE_LIMITED' });
    bucket.push(now); __clientErrorRate.set(rateKey, bucket);
    // Defensive inline cap so abusive bursts can't blow past the timer-based sweep.
    if (__clientErrorRate.size > __CLIENT_ERROR_RATE_MAX) __sweepClientErrorRate();
    const body = req.body || {};
    const entry = {
      message: String(body.message || '').slice(0, 500),
      stack: String(body.stack || '').slice(0, 2000),
      url: String(body.url || '').slice(0, 300),
      userAgent: String(body.userAgent || req.headers['user-agent'] || '').slice(0, 200),
      source: String(body.source || 'error').slice(0, 32),
      ts: String(body.ts || new Date().toISOString()).slice(0, 40),
      userId: req.session?.userId || null,
      ip: ip.slice(0, 64),
      at: new Date().toISOString(),
    };
    await mutateDb(async db => { db.clientErrors = (db.clientErrors || []).concat(entry).slice(-200); });
    res.json({ ok: true });
  } catch (err) {
    // 上报本身失败不应再抛 — 静默吞掉
    try { console.error('[client-errors] persist failed:', err?.message || err); } catch {}
    res.status(204).end();
  }
});

app.get('/api/admin/client-errors', requireAdmin, async (req, res) => {
  const db = await loadDb();
  const errors = (db.clientErrors || []).slice(-100).reverse();
  res.json({ errors });
});
app.delete('/api/admin/client-errors', requireAdmin, async (req, res, next) => {
  try {
    const out = await mutateDb(async db => {
      const cleared = Array.isArray(db.clientErrors) ? db.clientErrors.length : 0;
      db.clientErrors = [];
      db.audit ||= [];
      db.audit.push({ at: new Date().toISOString(), type: 'client-errors-clear', userId: req.session.userId, cleared });
      return { ok: true, cleared };
    });
    res.json(out);
  } catch (err) { next(err); }
});

app.get('/api/evolution/status/:instanceId', requireAuth, async (req, res) => {
  const db = await loadDb(); const user = db.users.find(u => u.id === req.session.userId); if (!user) return res.status(401).json({ error: '未登录' });
  const pet = activePet(user, req.params.instanceId); if (!pet) return res.status(404).json({ error: '宠物不存在' });
  const p = pokemonById.get(pet.pokemonId); res.json({ pet, pokemon: p, options: evolutionStatus({ pet, user, tree: p.evolutionTree, pokemonLookup: id => pokemonById.get(Number(id)) || null }) });
});

app.get('/api/wrongbook', requireAuth, async (req, res) => {
  const db = await loadDb(); const user = db.users.find(u => u.id === req.session.userId); if (!user) return res.status(401).json({ error: '未登录' });
  res.json({ wrongBook: (user.learning.wrongBook || []).slice(-100).reverse() });
});

app.post('/api/wrongbook/retry', requireAuth, async (req, res) => {
  const db = await loadDb(); const user = db.users.find(u => u.id === req.session.userId); if (!user) return res.status(401).json({ error: '未登录' });
  const wrongs = user.learning.wrongBook || [];
  const wrong = wrongs.find(w => w.id === req.body.id) || wrongs[Number(req.body.index)] || wrongs[wrongs.length - 1];
  if (!wrong) return res.status(404).json({ error: '暂无错题可重练' });
  const pet = activePet(user, req.body.instanceId); if (!pet) return res.status(400).json({ error: '请先获得一只精灵' });
  const sessionId = crypto.randomUUID();
  const questions = generateWrongBookReviewSet({ wrong, userId: user.id, grade: user.profile.grade, age: user.profile.age, count: 3, date: `${gameDayKey()}:${sessionId.slice(0, 8)}` });
  req.session.lesson = { sessionId, subject: wrong.subject || 'math', difficulty: wrong.difficulty || 2, petInstanceId: pet.instanceId, questions, index: 0, correct: 0, mode: 'wrongbook-review', startedAt: new Date().toISOString() };
  res.json({ sessionId, mode: 'wrongbook-review', pet, question: safeQuestion(questions[0]), progress: { index: 0, count: questions.length, correct: 0, total: questions.length }, reviewOf: wrong });
});

// v1.7.2 陆衡（学科细分 B 方案）：副本列表按用户真实年级动态返回（小学不出现物理化学副本）。
app.get('/api/dungeons', requireAuth, async (req, res, next) => {
  try {
    const db = await loadDb();
    const user = db.users.find(u => u.id === req.session.userId);
    if (!user) return res.status(401).json({ error: '未登录' });
    const grade = Math.max(1, Math.min(16, Number(user.profile?.grade) || 1));
    res.json({ dungeons: learningDungeonsForGrade(grade), grade });
  } catch (err) { next(err); }
});

app.get('/api/coop/dungeons/sessions', requireAuth, async (req, res) => {
  const db = await loadDb();
  const sessions = (db.coopDungeonSessions || [])
    .filter(s => coopSessionParticipantIds(s).includes(Number(req.session.userId)))
    .sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')))
    .map(s => coopSessionView(db, s, req.session.userId));
  res.json({ sessions });
});
app.post('/api/coop/dungeons/sessions', requireAuth, async (req, res, next) => {
  try {
    const friendUserId = Number(req.body?.friendUserId || req.body?.partnerUserId);
    const dungeon = dungeonLessonConfig(String(req.body?.dungeonId || 'math-forest'));
    const out = await mutateDb(async db => {
      const host = db.users.find(u => Number(u.id) === Number(req.session.userId) && !u.disabled);
      const partner = db.users.find(u => Number(u.id) === Number(friendUserId) && !u.disabled);
      if (!host || !partner || host.id === partner.id) throw Object.assign(new Error('好友不存在'), { status: 404 });
      if (!areFriends(db, host.id, partner.id)) throw Object.assign(new Error('只能邀请已互为好友的玩家共同下副本'), { status: 403 });
      if (!activePet(host) || !activePet(partner)) throw Object.assign(new Error('双方都需要至少一只精灵'), { status: 400 });
      db.coopDungeonSessions ||= [];
      const now = new Date();
      const nowIso = now.toISOString();
      const ttlMinutes = Math.max(5, Math.min(180, Number(req.body?.expiresInMinutes || 60)));
      const session = { id: `coop-${db.nextCoopDungeonSessionId++}`, hostUserId: host.id, partnerUserId: partner.id, dungeonId: dungeon.id, status: 'invited', createdAt: nowIso, updatedAt: nowIso, expiresAt: new Date(now.getTime() + ttlMinutes * 60_000).toISOString(), result: null };
      db.coopDungeonSessions.push(session);
      db.audit.push({ at: nowIso, type: 'coop-dungeon-invite', userId: host.id, targetUserId: partner.id, sessionId: session.id, dungeonId: dungeon.id, expiresAt: session.expiresAt });
      return session;
    });
    res.status(201).json({ session: coopSessionView(await loadDb(), out, req.session.userId) });
  } catch (err) { next(err); }
});
app.get('/api/coop/dungeons/sessions/:id', requireAuth, async (req, res) => {
  const db = await loadDb();
  const session = visibleCoopSession(db, req.params.id, req.session.userId);
  if (!session) return res.status(404).json({ error: '共同副本不存在' });
  res.json({ session: coopSessionView(db, session, req.session.userId) });
});
app.post('/api/coop/dungeons/sessions/:id/join', requireAuth, async (req, res, next) => {
  try {
    const out = await mutateDb(async db => {
      const session = visibleCoopSession(db, req.params.id, req.session.userId);
      if (!session) throw Object.assign(new Error('共同副本不存在'), { status: 404 });
      const status = assertCoopUsable(session);
      if (Number(session.partnerUserId) !== Number(req.session.userId) || status !== 'invited') throw Object.assign(new Error('只有被邀请好友可以加入待接受的共同副本'), { status: 403 });
      const now = new Date().toISOString();
      session.status = 'ready';
      session.joinedAt = now;
      session.updatedAt = now;
      db.audit.push({ at: now, type: 'coop-dungeon-join', userId: req.session.userId, sessionId: session.id, dungeonId: session.dungeonId });
      return session;
    });
    res.json({ session: coopSessionView(await loadDb(), out, req.session.userId) });
  } catch (err) { next(err); }
});
app.post('/api/coop/dungeons/sessions/:id/cancel', requireAuth, async (req, res, next) => {
  try {
    const out = await mutateDb(async db => {
      const session = visibleCoopSession(db, req.params.id, req.session.userId);
      if (!session) throw Object.assign(new Error('共同副本不存在'), { status: 404 });
      assertCoopUsable(session);
      const now = new Date().toISOString();
      session.status = 'cancelled';
      session.cancelledAt = now;
      session.updatedAt = now;
      session.cancelledByUserId = req.session.userId;
      db.audit.push({ at: now, type: 'coop-dungeon-cancel', userId: req.session.userId, sessionId: session.id, dungeonId: session.dungeonId });
      return session;
    });
    res.json({ session: coopSessionView(await loadDb(), out, req.session.userId) });
  } catch (err) { next(err); }
});
app.post('/api/coop/dungeons/sessions/:id/start', requireAuth, async (req, res, next) => {
  try {
    const out = await mutateDb(async db => {
      const session = visibleCoopSession(db, req.params.id, req.session.userId);
      if (!session) throw Object.assign(new Error('共同副本不存在'), { status: 404 });
      const status = assertCoopUsable(session);
      if (Number(session.hostUserId) !== Number(req.session.userId)) throw Object.assign(new Error('只有房主可以开始共同副本'), { status: 403 });
      if (status !== 'ready') throw Object.assign(new Error('共同副本需要好友加入后才能开始'), { status: 409 });
      const now = new Date().toISOString();
      session.status = 'in-progress';
      session.startedAt = now;
      session.updatedAt = now;
      db.audit.push({ at: now, type: 'coop-dungeon-start', userId: req.session.userId, sessionId: session.id, dungeonId: session.dungeonId });
      return session;
    });
    res.json({ session: coopSessionView(await loadDb(), out, req.session.userId) });
  } catch (err) { next(err); }
});
app.post('/api/coop/dungeons/sessions/:id/results', requireAuth, async (req, res, next) => {
  try {
    const out = await mutateDb(async db => {
      const session = visibleCoopSession(db, req.params.id, req.session.userId);
      if (!session) throw Object.assign(new Error('共同副本不存在'), { status: 404 });
      const status = assertCoopUsable(session);
      if (status !== 'in-progress') throw Object.assign(new Error('共同副本尚未开始'), { status: 409 });
      const user = db.users.find(u => Number(u.id) === Number(req.session.userId) && !u.disabled);
      const pet = activePet(user, req.body?.petInstanceId);
      if (!user || !pet) throw Object.assign(new Error('提交结果的宠物不存在'), { status: 400 });
      // P0-3 anti-cheat (strategy B quick fix): coop session does not persist
      // server-side question state per participant, so we cannot strictly verify
      // (correct, total) against server records here. Instead we cap them against
      // the dungeon config that defines the session and reject any client claim
      // that exceeds it. NG preference was strategy A, but rewiring coop to keep
      // per-participant server-side lesson state is a multi-day refactor -- B
      // closes the "POST {correct:999,total:999}" hole today.
      const coopDungeon = dungeonLessonConfig(String(session.dungeonId || 'math-forest'));
      const maxTotal = Math.max(1, Math.min(50, Number(coopDungeon && coopDungeon.count) || 5));
      const rawTotal = Number(req.body?.total);
      const rawCorrect = Number(req.body?.correct);
      if (!Number.isFinite(rawTotal) || !Number.isFinite(rawCorrect) || rawTotal < 0 || rawCorrect < 0 || rawCorrect > rawTotal || rawTotal > maxTotal) {
        throw Object.assign(new Error('数据校验失败'), { status: 400, code: 'COOP_RESULT_INVALID' });
      }
      const total = Math.max(1, Math.min(maxTotal, Math.floor(rawTotal) || 1));
      const correct = Math.max(0, Math.min(total, Math.floor(rawCorrect) || 0));
      const now = new Date().toISOString();
      const submission = { userId: user.id, correct, total, accuracy: Number((correct / total).toFixed(4)), petInstanceId: pet.instanceId, submittedAt: now };
      const reward = applyCoopDungeonResultReward(user, pet, submission, now);
      session.result = { completedByUserId: user.id, submissions: [submission], rewards: [reward], summary: { totalCorrect: correct, totalQuestions: total, accuracy: submission.accuracy } };
      session.status = 'completed';
      session.completedAt = now;
      session.updatedAt = now;
      db.audit.push({ at: now, type: 'coop-dungeon-complete', userId: user.id, sessionId: session.id, dungeonId: session.dungeonId, correct, total, reward });
      return { session, reward };
    });
    res.json({ session: coopSessionView(await loadDb(), out.session, req.session.userId), reward: out.reward });
  } catch (err) { next(err); }
});

app.post('/api/dungeons/start', requireAuth, async (req, res, next) => {
  try {
  const db = await loadDb(); const user = db.users.find(u => u.id === req.session.userId); if (!user) return res.status(401).json({ error: '未登录' });
  // v1.7.2 陆衡（学科细分 B 方案）：按用户真实年级解析副本配置 + 越级校验。
  const userGrade = Math.max(1, Math.min(16, Number(user.profile?.grade) || 1));
  const dungeon = dungeonLessonConfig(String(req.body.dungeonId || 'math-forest'), userGrade);
  // dungeon.displaySubject 是细分学科 key（physics/...）；基础学科 displaySubject===base（math/...）。
  //   细分学科做越级校验：不对该年级开放 → 403；基础 7 学科一律放行（向后兼容）。
  const dispSubject = dungeon.displaySubject || dungeon.subject;
  const baseSet = ['math', 'english', 'chinese', 'science', 'logic', 'history', 'geography'];
  if (!baseSet.includes(dispSubject) && !isSubjectAllowedForGrade(dispSubject, userGrade)) {
    return res.status(403).json({
      error: `「${subjectLabelOf(dispSubject)}」副本未对你的年级开放`,
      code: 'DUNGEON_SUBJECT_NOT_ALLOWED_FOR_GRADE',
      subject: dispSubject,
      grade: userGrade,
    });
  }
  const pet = activePet(user, req.body.instanceId); if (!pet) return res.status(400).json({ error: '请先获得一只精灵' });
  const sessionId = crypto.randomUUID();
  // 张策 PM 第 34 轮（NG: 学习副本进不去）：buildQuestionSet 可能返回空数组（generateQuestionSet 无题型时返空 v1.3.20）。
  // 如果空 → 降级用最简单 math 默认题，避免 questions[0] = undefined 报错
  // v1.7.2 陆衡：buildQuestionSet 现已自吞 MySQL 抛错优雅回落；但 dungeon.subject 若是 JSON 无 bank 的学科，
  // generateQuestionSet 仍会 throw(503)，故包 try 单独捕获后走 math 兜底，绝不让整条 start 500。
  let questions;
  // v1.7.2 陆衡：出题 grade 用用户真实年级，但 clamp 到 12（高中最难）——大学(13-16)暂无专门题库，按高中难度出。
  const qGrade = Math.max(1, Math.min(12, Number(user.profile.grade) || 1));
  try {
    questions = await buildQuestionSet({ userId: user.id, grade: qGrade, age: user.profile.age, subject: dungeon.subject, difficulty: dungeon.difficulty, count: dungeon.count, date: `dungeon:${dungeon.id}:${gameDayKey()}:${sessionId.slice(0, 8)}` });
  } catch (err) {
    console.warn(`[dungeons/start] buildQuestionSet 抛错(subject=${dungeon.subject})，走 math 兜底: ${err.message}`);
    questions = null;
  }
  // v1.7.2 陆衡（NG 反复"进副本只显示通关奖励、没题目"真因之一治本）：
  // 前端 renderQuestion 对 type 缺省按 single-choice 渲染 choices 按钮；若一道 single-choice 题
  // choices 为空（历史脏数据 / 未来 DB 题缺 choices 列），渲染出"有题干但零按钮"的死卡 —— 用户既看不到
  // 可点选项、也不会触发 `!question.prompt` 空题守卫 → 主观感受就是"没题目只剩奖励"。
  // 这里在题进 session 前先剔除结构上不可作答的题：prompt 必非空；single-choice / 缺省 type 必须有 ≥2 个 choices；
  // 其他题型（fill-in-blank/true-false/short-answer/order）放行。全被剔光 → 落 math 兜底（一定可作答）。
  questions = filterRenderableQuestions(questions);
  if (!Array.isArray(questions) || !questions.length) {
    // 兜底锁定 math / difficulty=1 / grade clamp 到 1-6（math.json minGrade=1 的题型一定可用），保证一定出题。
    // 注：math 题库 grade>=minGrade 过滤，grade 越高可用题型越多，故高年级本不会空；clamp 仅为双保险 + 出题难度回归易档。
    const fallbackGrade = Math.min(6, Math.max(1, Number(user.profile.grade) || 1));
    console.warn('[dungeons/start] empty questions, fallback to math d1:', { subject: dungeon.subject, difficulty: dungeon.difficulty, grade: user.profile.grade, fallbackGrade });
    questions = filterRenderableQuestions(generateQuestionSet({ userId: user.id, grade: fallbackGrade, age: user.profile.age || 9, subject: 'math', difficulty: 1, count: dungeon.count || 5, date: `dungeon-fallback:${sessionId.slice(0, 8)}` }));
  }
  if (!Array.isArray(questions) || !questions.length) {
    return res.status(503).json({ error: '该副本题库尚未准备好，请稍后再来', code: 'NO_QUESTIONS', dungeon: dungeon.id });
  }
  req.session.lesson = { sessionId, subject: dungeon.subject, difficulty: dungeon.difficulty, petInstanceId: pet.instanceId, questions, index: 0, correct: 0, mode: 'dungeon', dungeon, startedAt: new Date().toISOString() };
  res.json({ sessionId, mode: 'dungeon', dungeon, pet, question: safeQuestion(questions[0]), progress: { index: 0, count: questions.length, correct: 0, total: questions.length } });
  } catch (err) { next(err); }
});

app.get('/api/daily', requireAuth, async (req, res) => {
  const db = await loadDb(); const user = db.users.find(u => u.id === req.session.userId); if (!user) return res.status(401).json({ error: '未登录' });
  res.json({ daily: dailyTaskStatus(user, gameDayKey()) });
});

app.post('/api/bag/use', requireAuth, async (req, res, next) => {
  try {
    const out = await mutateDb(async db => {
      const user = db.users.find(u => u.id === req.session.userId);
      if (!user) throw Object.assign(new Error('未登录'), { status: 401 });
      const itemName = String(req.body?.itemName || req.body?.name || '').trim();
      const meta = localItemMeta[itemName];
      if (!meta?.usable || meta.exp <= 0) throw Object.assign(new Error('该道具不能直接使用；捕捉卡牌用于野外捕捉，进化道具在进化时自动消耗'), { status: 400 });
      const bagItem = (user.bag || []).find(i => i.name === itemName && Number(i.qty || 0) > 0);
      if (!bagItem) throw Object.assign(new Error('背包中没有该道具'), { status: 404 });
      const pet = activePet(user, req.body?.instanceId);
      if (!pet) throw Object.assign(new Error('请先获得一只精灵'), { status: 400 });
      pet.level ||= 1; pet.exp ||= 0; pet.friendship ||= 0;
      const before = { level: pet.level, exp: pet.exp };
      pet.exp += meta.exp;
      pet.friendship += 1;
      let levelsGained = 0;
      while (pet.exp >= expForLevel(pet.level)) { pet.exp -= expForLevel(pet.level); pet.level += 1; levelsGained++; }
      bagItem.qty -= 1;
      user.bag = (user.bag || []).filter(i => Number(i.qty || 0) > 0);
      const usedAt = new Date().toISOString();
      db.audit.push({ at: usedAt, type: 'bag-use', userId: user.id, itemName, petInstanceId: pet.instanceId, exp: meta.exp, levelsGained });
      return { user, pet, item: itemView({ name: itemName, qty: bagItem.qty }), result: { before, after: { level: pet.level, exp: pet.exp }, expGained: meta.exp, levelsGained, usedAt } };
    });
    res.json({ user: publicUser(out.user), pet: out.pet, item: out.item, result: out.result });
  } catch (err) { next(err); }
});

app.post('/api/daily/claim', requireAuth, async (req, res) => {
  const result = await mutateDb(async db => { const user = db.users.find(u => u.id === req.session.userId); const claim = claimDailyReward(user, gameDayKey()); if (!claim.ok) throw Object.assign(new Error(claim.reason), { status: 409 }); db.audit.push({ at: new Date().toISOString(), type: 'daily-claim', userId: user.id, rewards: claim.rewards }); return { user, claim }; });
  res.json({ user: publicUser(result.user), claim: result.claim });
});

// === v1.1 留存机制：连胜阶梯 / 7 天签到 / 周末双倍 ===
// 设计：沈喆 reward 表 + 韩明 server。streakRewards / signin 字段在 normalize.mjs 兜底。
// 阶梯奖励：到达指定连胜天数后手动领取一次；不重复发放；连胜重置不会清空已领标记
// （已领的还是已领，重新到达不会再发）。沈喆的 v1 设计：奖励"够用但不破坏经济"。
const STREAK_TIERS = {
  3: { items: [{ name: 'poke-ball', qty: 1 }, { name: 'exp-candy-s', qty: 1 }], coins: 0 },
  7: { items: [{ name: 'great-ball', qty: 3 }, { name: 'exp-candy-m', qty: 1 }], coins: 0 },
  14: { items: [{ name: 'ultra-ball', qty: 1 }, { name: 'exp-candy-l', qty: 1 }], coins: 0 },
  30: { items: [{ name: 'master-ball', qty: 1 }, { name: 'exp-candy-l', qty: 3 }], coins: 0 },
};

app.get('/api/streak/status', requireAuth, async (req, res) => {
  const db = await loadDb();
  const user = db.users.find(u => u.id === req.session.userId);
  if (!user) return res.status(401).json({ error: '未登录' });
  user.learning.streakRewards ||= { 3: false, 7: false, 14: false, 30: false };
  const streak = Number(user.learning.streak || 0);
  res.json({
    streak,
    bestStreak: Number(user.learning.bestStreak || 0),
    tiers: Object.entries(STREAK_TIERS).map(([tier, reward]) => ({
      tier: Number(tier),
      reward,
      claimed: user.learning.streakRewards[tier] === true,
      canClaim: streak >= Number(tier) && !user.learning.streakRewards[tier],
    })),
  });
});

app.post('/api/streak/claim/:tier', requireAuth, async (req, res, next) => {
  try {
    const tier = Number(req.params.tier);
    if (!STREAK_TIERS[tier]) return res.status(400).json({ error: '无效阶梯' });
    const out = await mutateDb(async db => {
      const user = db.users.find(u => u.id === req.session.userId);
      if (!user) throw Object.assign(new Error('未登录'), { status: 401 });
      user.learning.streakRewards ||= { 3: false, 7: false, 14: false, 30: false };
      if (Number(user.learning.streak || 0) < tier) throw Object.assign(new Error(`连胜不足 ${tier}`), { status: 400 });
      if (user.learning.streakRewards[tier]) throw Object.assign(new Error('该阶梯已领取'), { status: 409 });
      user.learning.streakRewards[tier] = true;
      const reward = STREAK_TIERS[tier];
      for (const it of reward.items) {
        const bag = user.bag.find(b => bagEntryName(b) === it.name);
        if (bag) bag.qty = Number(bag.qty || 0) + it.qty;
        else user.bag.push({ name: it.name, qty: it.qty });
      }
      db.audit.push({ at: new Date().toISOString(), type: 'streak-claim', userId: user.id, tier });
      return { reward, newStreak: user.learning.streak };
    });
    res.json(out);
  } catch (err) { next(err); }
});

// 7 天签到：每日 1 次，连续签到累加 day 1~7；断签整轮重置 + 清 claimed。
// 当天领的奖直接进背包。注意 streak 上限为 7（第 8 天会自然进入下一轮）。
const SIGNIN_REWARDS = [
  { items: [{ name: 'poke-ball', qty: 2 }] },                                  // 第 1 天
  { items: [{ name: 'poke-ball', qty: 3 }] },                                  // 第 2 天
  { items: [{ name: 'exp-candy-s', qty: 1 }] },                                // 第 3 天
  { items: [{ name: 'poke-ball', qty: 5 }] },                                  // 第 4 天
  { items: [{ name: 'great-ball', qty: 1 }] },                                 // 第 5 天
  { items: [{ name: 'great-ball', qty: 2 }] },                                 // 第 6 天
  { items: [{ name: 'ultra-ball', qty: 1 }, { name: 'exp-candy-m', qty: 1 }] },// 第 7 天
];

app.get('/api/signin/status', requireAuth, async (req, res) => {
  const db = await loadDb();
  const user = db.users.find(u => u.id === req.session.userId);
  if (!user) return res.status(401).json({ error: '未登录' });
  user.signin ||= { lastDay: null, streak: 0, totalSignIns: 0, claimed: Array(7).fill(false) };
  const today = gameDayKey();
  res.json({
    streak: user.signin.streak,
    totalSignIns: user.signin.totalSignIns,
    lastDay: user.signin.lastDay,
    today,
    canSignToday: user.signin.lastDay !== today,
    rewards: SIGNIN_REWARDS,
    claimed: user.signin.claimed,
  });
});

app.post('/api/signin/today', requireAuth, async (req, res, next) => {
  try {
    const out = await mutateDb(async db => {
      const user = db.users.find(u => u.id === req.session.userId);
      if (!user) throw Object.assign(new Error('未登录'), { status: 401 });
      user.signin ||= { lastDay: null, streak: 0, totalSignIns: 0, claimed: Array(7).fill(false) };
      const today = gameDayKey();
      if (user.signin.lastDay === today) throw Object.assign(new Error('今日已签到'), { status: 409 });
      // 昨天 = 今天 - 24h，按 UTC+8 计算，跟 gameDayKey() 同口径
      const yesterday = gameDayKey(new Date(Date.now() - 24 * 3600 * 1000));
      if (user.signin.lastDay === yesterday) {
        user.signin.streak = Math.min(7, Number(user.signin.streak || 0) + 1);
      } else {
        user.signin.streak = 1;
        user.signin.claimed = Array(7).fill(false);
      }
      user.signin.lastDay = today;
      user.signin.totalSignIns = Number(user.signin.totalSignIns || 0) + 1;
      const dayIdx = user.signin.streak - 1; // 0..6
      user.signin.claimed[dayIdx] = true;
      const reward = SIGNIN_REWARDS[dayIdx];
      for (const it of reward.items) {
        const bag = user.bag.find(b => bagEntryName(b) === it.name);
        if (bag) bag.qty = Number(bag.qty || 0) + it.qty;
        else user.bag.push({ name: it.name, qty: it.qty });
      }
      db.audit.push({ at: new Date().toISOString(), type: 'signin', userId: user.id, day: dayIdx + 1 });
      return { dayClaimed: dayIdx + 1, reward, streak: user.signin.streak };
    });
    res.json(out);
  } catch (err) { next(err); }
});

// 周末双倍：仅状态查询；真正的经验加成在 game-logic.mjs applyAnswerRewards 函数里
// （UTC+8 周六 / 周日 expGained * 2，并打 result.weekendDouble = true）。
app.get('/api/weekend/status', requireAuth, (req, res) => {
  const beijing = new Date(Date.now() + TZ_OFFSET_MS);
  const day = beijing.getUTCDay();
  const isWeekend = day === 0 || day === 6;
  res.json({
    isWeekend,
    day,
    multiplier: isWeekend ? 2 : 1,
    message: isWeekend ? '今日周末双倍经验！' : '周末来玩享受双倍经验',
  });
});

app.post('/api/open-ball', requireAuth, async (req, res) => {
  const result = await mutateDb(async db => {
    const user = db.users.find(u => u.id === req.session.userId);
    if (!user) throw Object.assign(new Error('未登录'), { status: 401 });
    if (user.openedStarterBall) throw Object.assign(new Error('新手召唤胶囊已经开启'), { status: 409 });
    const starterPool = pokemon.filter(x => Array.isArray(x.evolution) && x.evolution.length > 0 && x.evolution[0].id === x.id);
    const p = randomPick(starterPool.length ? starterPool : pokemon); const rewards = starterBagRewards(); user.openedStarterBall = true;
    user.pokemon.push(normalizePet({ pokemonId: p.id, nickname: p.displayName, obtainedAt: new Date().toISOString(), source: 'starter-ball', active: true }));
    for (const pet of user.pokemon) if (pet.pokemonId !== p.id) pet.active = false;
    for (const item of rewards) { const found = user.bag.find(x => x.id === item.id); if (found) found.qty += item.qty; else user.bag.push(item); }
    db.audit.push({ at: new Date().toISOString(), type: 'open-ball', userId: user.id, pokemonId: p.id, itemIds: rewards.map(r => r.id) });
    return { user, pokemon: p, rewards };
  });
  res.json({ user: publicUser(result.user), pokemon: result.pokemon, rewards: result.rewards });
});

// ===== 抽卡系统（陆衡 2026-06-01，NG 需求）=====
// 货币：金币 user.coins（答题/奖励赚的游戏内币，非真钱）。
// 仅抽未进化基础形态，按 rarity 权重（越稀有越难抽，见 game-logic.GACHA_RARITY_WEIGHT）。
// 价格常量放此处方便 NG 日后调；单抽 1 / 十连 9（十连九折）。
const GACHA_SINGLE_COST = 1;
const GACHA_TEN_COST = 9;

// GET /api/gacha/info：前端展示余额/价格/候选池大小。
app.get('/api/gacha/info', requireAuth, async (req, res, next) => {
  try {
    const db = await loadDb();
    const user = db.users.find(u => u.id === req.session.userId);
    if (!user) throw Object.assign(new Error('未登录'), { status: 401 });
    res.json({
      coins: Number(user.coins) || 0,
      singleCost: GACHA_SINGLE_COST,
      tenCost: GACHA_TEN_COST,
      pool: gachaPool(pokemon).length,
      rarityWeight: GACHA_RARITY_WEIGHT,
    });
  } catch (err) { next(err); }
});

// POST /api/gacha/pull body { count: 1 | 10 }：扣金币 → 抽卡 → 发货 → 返回翻牌结果。
app.post('/api/gacha/pull', requireAuth, async (req, res, next) => {
  try {
    const count = Number(req.body?.count) === 10 ? 10 : 1;
    const cost = count === 10 ? GACHA_TEN_COST : GACHA_SINGLE_COST;
    const out = await mutateDb(async db => {
      const user = db.users.find(u => u.id === req.session.userId);
      if (!user) throw Object.assign(new Error('未登录'), { status: 401 });
      const coins = Number(user.coins) || 0;
      if (coins < cost) {
        const need = count === 10 ? `十连抽需 ${GACHA_TEN_COST} 金币` : `单抽需 ${GACHA_SINGLE_COST} 金币`;
        throw Object.assign(new Error(`金币不足，${need}`), { status: 402 });
      }
      if (!gachaPool(pokemon).length) throw Object.assign(new Error('精灵池暂不可用，请稍后再试'), { status: 503 });

      user.coins = coins - cost;
      const seed = `${user.id}:${Date.now()}:${crypto.randomUUID().slice(0, 8)}`;
      const rolls = gachaRollMany(pokemon, count, seed);
      const now = new Date().toISOString();
      const hadAnyPet = Array.isArray(user.pokemon) && user.pokemon.length > 0;
      const results = [];
      let firstActive = !hadAnyPet; // 用户没有任何精灵时，本批第一只自动出战
      for (const { pokemon: p, rarity } of rolls) {
        const makeActive = firstActive;
        if (firstActive) firstActive = false;
        user.pokemon.push(normalizePet({ pokemonId: p.id, nickname: p.displayName, obtainedAt: now, source: 'gacha', active: makeActive }));
        results.push({
          pokemon: { id: p.id, displayName: p.displayName, types: p.types || [], rarity, sprites: p.sprites || null },
          rarity,
        });
      }
      // 若把某只置为 active，确保唯一出战
      if (!hadAnyPet && results.length) {
        const activeId = results[0].pokemon.id;
        let seen = false;
        for (const pet of user.pokemon) {
          if (pet.pokemonId === activeId && !seen) { pet.active = true; seen = true; }
          else pet.active = false;
        }
      }
      db.audit.push({ at: now, type: 'gacha-pull', userId: user.id, count, coinsSpent: cost, results: results.map(r => ({ pokemonId: r.pokemon.id, rarity: r.rarity })) });
      // v1.8 NG（抽卡精灵实时同步仓库）：返回最新 user，让前端更新 state.user.pokemon，无需强刷。
      return { coins: user.coins, results, user: publicUser(user) };
    });
    res.json({ ok: true, coins: out.coins, results: out.results, user: out.user });
  } catch (err) { next(err); }
});

// v1.8 NG（2026-06-01「宠物可以放生」）：
//   放生一只精灵 → 永久移除；当前出战精灵获得 = 被放生精灵等级 的 exp；
//   累计放生每满 100 只奖励 1 金币（前端 coinReward>0 时播 combo 音效，与天梯一致）。
//   二次确认在前端弹框；后端要求 body.confirm === true 作为服务端兜底，防误触。
//   注：本端点为新增、additive，不触碰 PK/抓捕/商城系统，仅操作 user.pokemon 列表。
app.post('/api/pokemon/release', requireAuth, async (req, res, next) => {
  try {
    const instanceId = String(req.body?.instanceId || '').trim();
    if (!instanceId) return res.status(400).json({ error: '缺少 instanceId' });
    if (req.body?.confirm !== true) return res.status(400).json({ error: '放生需要二次确认' });
    const out = await mutateDb(async db => {
      const user = db.users.find(u => u.id === req.session.userId);
      if (!user) throw Object.assign(new Error('未登录'), { status: 401 });
      user.pokemon = Array.isArray(user.pokemon) ? user.pokemon : [];
      const idx = user.pokemon.findIndex(p => p.instanceId === instanceId);
      if (idx < 0) throw Object.assign(new Error('精灵不存在'), { status: 404 });
      const released = user.pokemon[idx];
      const expGained = Math.max(1, Number(released.level || 1));
      const wasActive = !!released.active;
      const releasedName = released.nickname || `#${released.pokemonId}`;
      user.pokemon.splice(idx, 1);
      // 被放生的是出战精灵 → 把剩余第一只设为唯一出战
      if (wasActive && user.pokemon.length) {
        for (let i = 0; i < user.pokemon.length; i++) user.pokemon[i].active = (i === 0);
      }
      // 经验给当前出战精灵（无则给剩余第一只；若已无精灵则经验落空）
      let expTo = null, levelsGained = 0;
      const recipient = user.pokemon.find(p => p.active) || user.pokemon[0] || null;
      if (recipient) {
        recipient.level ||= 1; recipient.exp ||= 0;
        recipient.exp += expGained;
        while (recipient.exp >= expForLevel(recipient.level)) { recipient.exp -= expForLevel(recipient.level); recipient.level += 1; levelsGained++; }
        expTo = recipient.instanceId;
      }
      // 累计放生数 + 每 100 只奖励 1 金币
      user.releaseCount = Number(user.releaseCount || 0) + 1;
      let coinReward = 0;
      if (user.releaseCount % 100 === 0) { user.coins = Number(user.coins || 0) + 1; coinReward = 1; }
      const at = new Date().toISOString();
      db.audit.push({ at, type: 'pokemon-release', userId: user.id, instanceId, pokemonId: released.pokemonId, releasedName, expGained, expTo, releaseCount: user.releaseCount, coinReward });
      return { user, expGained, expTo, levelsGained, releaseCount: user.releaseCount, coinReward, coins: user.coins, releasedName };
    });
    res.json({
      ok: true,
      user: publicUser(out.user),
      expGained: out.expGained,
      expTo: out.expTo,
      levelsGained: out.levelsGained,
      releaseCount: out.releaseCount,
      coinReward: out.coinReward,
      coins: out.coins,
      releasedName: out.releasedName,
    });
  } catch (err) { next(err); }
});

app.post('/api/lesson/start', requireAuth, async (req, res) => {
  const db = await loadDb(); const user = db.users.find(u => u.id === req.session.userId); if (!user) return res.status(401).json({ error: '未登录' });
  const subject = String(req.body.subject || 'math'); const difficulty = Math.max(1, Math.min(6, Number(req.body.difficulty || 2))); const count = Math.max(3, Math.min(10, Number(req.body.count || 5)));
  const pet = activePet(user, req.body.instanceId); if (!pet) return res.status(400).json({ error: '请先获得一只精灵' });
  const sessionId = crypto.randomUUID();
  let questions;
  try {
    questions = await buildQuestionSet({ userId: user.id, grade: user.profile.grade, age: user.profile.age, subject, difficulty, count, date: gameDayKey() + ':' + sessionId.slice(0, 8) });
  } catch (err) {
    console.warn(`[lesson/start] buildQuestionSet 抛错(subject=${subject})，走 math 兜底: ${err.message}`);
    questions = null;
  }
  // v1.7.2 陆衡：与副本同口径——剔除不可作答题，全空则 math d1 兜底，绝不返回空题 / undefined。
  questions = filterRenderableQuestions(questions);
  if (!Array.isArray(questions) || !questions.length) {
    const fg = Math.min(6, Math.max(1, Number(user.profile.grade) || 1));
    questions = filterRenderableQuestions(generateQuestionSet({ userId: user.id, grade: fg, age: user.profile.age || 9, subject: 'math', difficulty: 1, count, date: `lesson-fallback:${sessionId.slice(0, 8)}` }));
  }
  if (!Array.isArray(questions) || !questions.length) {
    return res.status(503).json({ error: '题库尚未准备好，请稍后再来', code: 'NO_QUESTIONS' });
  }
  req.session.lesson = { sessionId, subject, difficulty, petInstanceId: pet.instanceId, questions, index: 0, correct: 0, startedAt: new Date().toISOString() };
  res.json({ sessionId, pet, question: safeQuestion(questions[0]), progress: { index: 0, count: questions.length, correct: 0, total: questions.length } });
});

app.post('/api/lesson/answer', requireAuth, async (req, res) => {
  const lesson = req.session.lesson; if (!lesson) return res.status(400).json({ error: '请先开始训练' });
  const q = lesson.questions[lesson.index]; if (!q) return res.status(400).json({ error: '训练已结束' });
  // P0 题型扩展（韩明 / 2026-05-24）：单选用 String(answer)，其他题型 body.answer 可能是 boolean/string，统一交给 judgeAnswer。
  const answer = req.body.answer == null ? '' : (typeof req.body.answer === 'boolean' ? req.body.answer : String(req.body.answer));
  const judged = judgeAnswer(q, answer);
  const correct = !!judged.correct;
  const result = await mutateDb(async db => {
    const user = db.users.find(u => u.id === req.session.userId); const pet = activePet(user, lesson.petInstanceId); if (!user || !pet) throw Object.assign(new Error('训练宠物不存在'), { status: 404 });
    user.learning.totalAnswered++; if (correct) { user.learning.correctAnswered++; user.learning.streak++; lesson.correct++; } else { user.learning.streak = 0; user.learning.wrongBook.push({ id: crypto.randomUUID(), at: new Date().toISOString(), question: q.prompt, answer: displayCorrectAnswer(q), given: String(answer), subject: q.subject, difficulty: q.difficulty || lesson.difficulty, knowledgePoint: q.knowledgePoint, type: q.type || 'single-choice' }); }
    user.learning.bestStreak = Math.max(user.learning.bestStreak, user.learning.streak);
    const petInfo = pokemonById.get(pet.pokemonId);
    // 六星系统：透传 petMeta 供 applyAnswerRewards 内部判定到顶 + Lv100 升星
    const reward = applyAnswerRewards({ user, pet, correct, difficulty: lesson.difficulty, subject: lesson.subject, streak: user.learning.streak, seed: `${lesson.sessionId}:${lesson.index}`, types: petInfo?.types || [], petMeta: petInfo || null });
    const hpHeal = correct ? healPetByPercent(pet, petInfo || {}, 0.01 + Math.random() * 0.09) : null;
    const daily = recordDailyAnswer(user, correct, gameDayKey());
    lesson.index++;
    const done = lesson.index >= lesson.questions.length;
    let completionReward = null;
    if (done) {
      if (lesson.mode === 'dungeon') completionReward = applyDungeonCompletionReward(user, lesson.dungeon, lesson.correct, lesson.questions.length, { seed: lesson.sessionId });
      user.learning.sessions.push({ sessionId: lesson.sessionId, subject: lesson.subject, difficulty: lesson.difficulty, correct: lesson.correct, total: lesson.questions.length, mode: lesson.mode || 'training', dungeonId: lesson.dungeon?.id, at: new Date().toISOString() });
      db.audit.push({ at: new Date().toISOString(), type: lesson.mode === 'dungeon' ? 'dungeon-complete' : 'lesson-complete', userId: user.id, correct: lesson.correct, total: lesson.questions.length, dungeonId: lesson.dungeon?.id });
    }
    // v1.7.2 许斌（NG P0 "答对显示英文宠物名"）：pet 只有 nickname（抓捕时可能存了英文 name），
    // 补 species 中文 displayName，前端优先显示中文。
    const petSpecies = pokemonById.get(Number(pet.pokemonId)) || {};
    const petOut = { ...pet, displayName: petSpecies.displayName || petSpecies.name || pet.nickname };
    return { user, pet: petOut, reward, hpHeal, completionReward, done, next: done ? null : safeQuestion(lesson.questions[lesson.index]), correctAnswer: displayCorrectAnswer(q) };
  });
  if (result.done) delete req.session.lesson;
  res.json({ correct, correctAnswer: result.correctAnswer, reward: result.reward, hpHeal: result.hpHeal, completionReward: result.completionReward, user: publicUser(result.user), pet: result.pet, done: result.done, nextQuestion: result.next, progress: { index: lesson.index, count: lesson.questions.length, correct: lesson.correct, total: lesson.questions.length } });
});

app.post('/api/evolve', requireAuth, async (req, res, next) => {
  try {
    const result = await mutateDb(async db => {
      const user = db.users.find(u => u.id === req.session.userId); const pet = activePet(user, req.body.instanceId); if (!pet) throw Object.assign(new Error('宠物不存在'), { status: 404 });
      const p = pokemonById.get(pet.pokemonId); const evo = canPokemonEvolve({ pet, user, tree: p.evolutionTree, pokemonLookup: id => pokemonById.get(Number(id)) || null }); if (!evo.canEvolve) throw Object.assign(new Error('暂未满足进化条件：' + formatEvolutionRequirement(evo.requirement || {})), { status: 409 });
      if (!consumeEvolutionItems(user, evo.requirement || {})) throw Object.assign(new Error('进化道具不足：' + formatEvolutionRequirement(evo.requirement || {})), { status: 409 });
      pet.evolutionHistory ||= [];
      pet.evolutionHistory.push({ from: pet.pokemonId, to: evo.target.id, at: new Date().toISOString(), requirement: evo.requirement || {} }); pet.pokemonId = evo.target.id; pet.nickname = evo.target.displayName || pet.nickname;
      // 六星系统：进化后刷新 evolutionMaxed 缓存（新形态可能到顶 / 也可能仍非到顶）
      try { pet.evolutionMaxed = isFinalEvolutionPokemon(pokemonById.get(pet.pokemonId) || {}); } catch (_) { /* defensive */ }
      // 稀有度浮动（陆衡 2026-05-31，NG 需求）：进化时这一只精灵的个体运气 roll。
      // 1% 几率稀有度 +1 档，1% 几率 -1 档，98% 不变。物种 rarity（creatures.json）永不改；
      // 这里只在「用户实例」上累加偏移量 rarityShift（存 delta，非绝对值，跨多次进化累加）。
      // clamp 在显示/计算有效稀有度那步（前端 shiftRarityFront / 后端 shiftRarity）做，此处只存原始累加值。
      const rarityRoll = Math.random();
      let rarityShifted = 0;
      if (rarityRoll < 0.01) rarityShifted = 1; else if (rarityRoll < 0.02) rarityShifted = -1;
      pet.rarityShift = (Number(pet.rarityShift) || 0) + rarityShifted;
      db.audit.push({ at: new Date().toISOString(), type: 'evolve', userId: user.id, to: pet.pokemonId, requirement: evo.requirement || {}, rarityShifted, rarityShift: pet.rarityShift }); return { user, pet, pokemon: pokemonById.get(pet.pokemonId), rarityShifted };
    });
    res.json({ user: publicUser(result.user), pet: result.pet, pokemon: result.pokemon, rarityShifted: result.rarityShifted });
  } catch (err) { next(err); }
});

// ===== 升星合成：两只同物种、同星级精灵合成为一只更高星精灵 =====
// schema: body = { aInstanceId: string, bInstanceId: string }
app.post('/api/pokemon/synthesize', requireAuth, async (req, res, next) => {
  const aInstanceId = String(req.body?.aInstanceId || '').trim();
  const bInstanceId = String(req.body?.bInstanceId || '').trim();
  try {
    if (!aInstanceId || !bInstanceId) return res.status(400).json({ error: '缺少合成精灵实例' });
    const out = await mutateDb(async db => {
      const user = db.users.find(u => u.id === req.session.userId);
      if (!user) throw Object.assign(new Error('未登录'), { status: 401 });
      user.pokemon = Array.isArray(user.pokemon) ? user.pokemon : [];
      const target = user.pokemon.find(p => p.instanceId === aInstanceId);
      const material = user.pokemon.find(p => p.instanceId === bInstanceId);
      if (!target || !material) throw Object.assign(new Error('精灵不存在'), { status: 404 });
      if (material.active) throw Object.assign(new Error('已出战的精灵不能作为合成材料，请先切换出战精灵'), { status: 409 });
      const check = canSynthesizePokemonStars(target, material);
      if (!check.ok) throw Object.assign(new Error(check.reason), { status: check.status || 409 });
      const now = new Date().toISOString();
      const synthesis = synthesizePokemonStars(target, material, { now });
      if (!synthesis.ok) throw Object.assign(new Error(synthesis.reason), { status: synthesis.status || 409 });
      const materialIndex = user.pokemon.findIndex(p => p.instanceId === bInstanceId);
      const [removed] = user.pokemon.splice(materialIndex, 1);
      if (target.active) {
        for (const pet of user.pokemon) pet.active = pet.instanceId === target.instanceId;
      }
      const meta = pokemonById.get(Number(target.pokemonId)) || {};
      db.audit.push({
        at: now,
        type: 'pokemon-synthesize',
        userId: user.id,
        pokemonId: target.pokemonId,
        targetInstanceId: target.instanceId,
        materialInstanceId: removed?.instanceId || bInstanceId,
        fromStars: synthesis.fromStars,
        toStars: synthesis.toStars,
      });
      return { user, pet: target, pokemon: meta, removed, synthesis };
    });
    res.json({ ok: true, user: publicUser(out.user), pet: out.pet, pokemon: out.pokemon, removed: out.removed, synthesis: out.synthesis });
  } catch (err) { next(err); }
});

// ===== 一键合并升星：服务端原子级联合并所有「同物种 + 同星级」重复精灵（NG 2026-06-03）=====
// 不依赖客户端传 instanceId（避免逐次调用时客户端状态漂移 → "精灵不存在"）；直接在服务器自身
// user.pokemon 上反复合成，级联到没有可合成对为止。出战精灵只升级、绝不被当材料消耗。
app.post('/api/pokemon/auto-merge-stars', requireAuth, async (req, res, next) => {
  try {
    const out = await mutateDb(async db => {
      const user = db.users.find(u => u.id === req.session.userId);
      if (!user) throw Object.assign(new Error('未登录'), { status: 401 });
      user.pokemon = Array.isArray(user.pokemon) ? user.pokemon : [];
      const now = new Date().toISOString();
      let merges = 0;
      const SAFETY = 5000; // 防御性上限，正常远不会触达
      while (merges < SAFETY) {
        // 按 (pokemonId, stars<6) 分组，找第一组可合成的两只（材料必须非出战）。
        const groups = new Map();
        for (const p of user.pokemon) {
          const stars = Math.max(0, Math.min(6, Number(p.stars || 0)));
          if (stars >= 6) continue;
          const key = `${Number(p.pokemonId)}|${stars}`;
          const arr = groups.get(key) || [];
          arr.push(p);
          groups.set(key, arr);
        }
        let target = null, material = null;
        for (const arr of groups.values()) {
          if (arr.length < 2) continue;
          const mat = arr.find(p => !p.active);                        // 材料必须非出战
          if (!mat) continue;
          const tgt = arr.find(p => p.instanceId !== mat.instanceId);  // 目标另一只（出战的会被选为目标→升级保留）
          if (!tgt) continue;
          target = tgt; material = mat; break;
        }
        if (!target || !material) break;                               // 无可合成对 → 结束
        const check = canSynthesizePokemonStars(target, material);
        if (!check.ok) break;                                          // 安全兜底（理论不触发）
        synthesizePokemonStars(target, material, { now });
        const mi = user.pokemon.findIndex(p => p.instanceId === material.instanceId);
        if (mi !== -1) user.pokemon.splice(mi, 1);
        if (target.active) { for (const pet of user.pokemon) pet.active = pet.instanceId === target.instanceId; }
        merges++;
      }
      if (merges > 0) {
        db.audit = Array.isArray(db.audit) ? db.audit : [];
        db.audit.push({ at: now, type: 'pokemon-auto-merge-stars', userId: user.id, merges });
      }
      return { user, merges };
    });
    res.json({ ok: true, user: publicUser(out.user), merges: out.merges });
  } catch (err) { next(err); }
});

app.post('/api/pokemon/zodiac-synthesize', requireAuth, async (req, res, next) => {
  try {
    const zodiacPokemonId = Number(req.body?.zodiacPokemonId || 0);
    if (!ZODIAC_POKEMON_IDS.includes(zodiacPokemonId)) return res.status(400).json({ error: '未知生肖灵兽' });
    const out = await mutateDb(async db => {
      const user = db.users.find(u => u.id === req.session.userId);
      if (!user) throw Object.assign(new Error('未登录'), { status: 401 });
      user.pokemon = Array.isArray(user.pokemon) ? user.pokemon : [];
      const materialInstances = [];
      for (const requiredId of ZODIAC_FUSION_REQUIRED_POKEMON_IDS) {
        const pet = user.pokemon.find(p =>
          Number(p.pokemonId) === Number(requiredId) &&
          Number(p.stars || 0) >= 6 &&
          !p.active &&
          !materialInstances.some(m => m.instanceId === p.instanceId)
        );
        if (!pet) {
          const meta = pokemonById.get(Number(requiredId));
          throw Object.assign(new Error(`缺少 6 星终极精灵：${meta?.displayName || '#' + requiredId}`), { status: 409 });
        }
        materialInstances.push(pet);
      }
      const zodiacMeta = pokemonById.get(zodiacPokemonId);
      if (!zodiacMeta || !isZodiacSpecialPokemon(zodiacMeta)) throw Object.assign(new Error('生肖灵兽元数据缺失'), { status: 500 });
      const materialIds = new Set(materialInstances.map(p => p.instanceId));
      user.pokemon = user.pokemon.filter(p => !materialIds.has(p.instanceId));
      const now = new Date().toISOString();
      const pet = {
        instanceId: `zodiac-${zodiacPokemonId}-${crypto.randomUUID()}`,
        pokemonId: zodiacPokemonId,
        nickname: zodiacMeta.displayName || zodiacMeta.name,
        level: 1,
        exp: 0,
        friendship: 0,
        obtainedAt: now,
        source: 'zodiac-fusion',
        active: user.pokemon.length === 0,
        evolutionHistory: [],
        starHistory: [],
        stars: 0,
        evolutionMaxed: true,
      };
      user.pokemon.push(pet);
      db.audit.push({
        at: now,
        type: 'pokemon-zodiac-synthesize',
        userId: user.id,
        zodiacPokemonId,
        materialPokemonIds: [...ZODIAC_FUSION_REQUIRED_POKEMON_IDS],
        materialInstanceIds: [...materialIds],
      });
      return { user, pet, pokemon: zodiacMeta };
    });
    res.json({ ok: true, user: publicUser(out.user), pet: out.pet, pokemon: out.pokemon, requiredPokemonIds: ZODIAC_FUSION_REQUIRED_POKEMON_IDS });
  } catch (err) { next(err); }
});

app.get('/api/admin/summary', requireAdmin, async (req, res) => {
  const db = await loadDb();
  const activeMessages = (db.chatMessages || []).filter(m => !m.hidden);
  const friendBattles = (db.battleHistory || []).filter(b => (b.scope || 'friend') === 'friend');
  const wildBattleCount = (db.audit || []).filter(a => a.type === 'wild-battle').length;
  res.json({
    userCount: db.users.length,
    audit: db.audit.slice(-100).reverse(),
    normalization: {
      battleHistory: { count: friendBattles.length, storage: process.env.DATA_STORE === 'mysql' ? 'mysql:battle_history' : 'json:battleHistory', status: 'ready' },
      coopDungeonSessions: { count: (db.coopDungeonSessions || []).length, storage: process.env.DATA_STORE === 'mysql' ? 'mysql:coop_dungeon_sessions' : 'json:coopDungeonSessions', status: 'ready' },
      inventoryItems: { count: (db.users || []).reduce((sum, u) => sum + normalizedRuntimeInventoryItems(u).length, 0), storage: process.env.DATA_STORE === 'mysql' ? 'mysql:user_inventory_items' : 'json:users.bag', status: 'ready' },
      pokemon: { count: (db.users || []).reduce((sum, u) => sum + normalizedRuntimePokemon(u).length, 0), storage: process.env.DATA_STORE === 'mysql' ? 'mysql:user_pokemon' : 'json:users.pokemon', status: 'ready' },
      pokedexEntries: { count: (db.users || []).reduce((sum, u) => sum + normalizedRuntimePokedexEntries(u).entries.length, 0), storage: process.env.DATA_STORE === 'mysql' ? 'mysql:user_pokedex_entries' : 'json:users.pokedex', status: 'ready' },
    },
    pokemonCount: pokemon.length,
    itemCount: items.length,
    cryCount: pokemon.filter(p => p.cries?.latest).length,
    remoteRuntimeCalls: false,
    schoolCount: (db.schools || []).length,
    activeSchoolCount: (db.schools || []).filter(s => s.active !== false).length,
    messageCount: activeMessages.length,
    hiddenMessageCount: (db.chatMessages || []).filter(m => m.hidden).length,
    worldMessageCount: activeMessages.filter(m => m.channel === 'world').length,
    schoolMessageCount: activeMessages.filter(m => m.channel === 'school').length,
    privateMessageCount: (db.privateMessages || []).length,
    friendshipCount: (db.friendships || []).length,
    acceptedFriendshipCount: (db.friendships || []).filter(f => f.status === 'accepted').length,
    battleCount: wildBattleCount,
    wildBattleCount,
    friendBattleCount: friendBattles.length,
    totalBattleCount: wildBattleCount + friendBattles.length,
    catchCount: (db.audit || []).filter(a => a.type === 'wild-catch').length,
    registerCount: (db.audit || []).filter(a => a.type === 'register').length,
    disabledUserCount: db.users.filter(u => u.disabled).length,
    schools: (db.schools || []).map(s => schoolAdminView(db, s, buildSchoolBuckets(db))),
    chatMessages: (db.chatMessages || []).slice(-30).reverse().map(m => safeChatMessage(db, m)),
  });
});
app.get('/api/admin/question-bank/summary', requireAdmin, async (req, res, next) => { try { const subjects = process.env.DATA_STORE === 'mysql' ? await adminQuestionBankSummary() : questionBankSummary(); res.json({ subjects }); } catch (err) { next(err); } });
app.get('/api/admin/question-bank/:subject', requireAdmin, (req, res, next) => { try { res.json(getQuestionBankSubject(String(req.params.subject || 'math'))); } catch (err) { next(err); } });
// Qwish 原创精灵 admin —— 热重载（NG 追加精灵不重启）+ 改名
app.post('/api/admin/creatures/reload', requireAdmin, async (req, res) => {
  loadCreatures();
  res.json({ ok: true, count: creatureById.size });
});
// v1.4.22 PM 张策（NG P0 c-95 保存 404 真根因）：
// 此处老 PATCH 路由（v1 早期 v2 backlog，creatureById.get(Number('c-95')=NaN) → 404）
// 与 admin-extra.mjs line 1346 v1.4.5+ 新 PATCH（支持 c-/p- prefix + 真持久化 + overrides）
// **重复注册**，Express 取先注册（index.mjs 在 admin-extra.mjs 之前）→ 新版永不被 hit。
// 删此老路由 → admin-extra.mjs 新版生效 → c-95 保存正常。
// 老的 xss strip 等价逻辑已在 admin-extra.mjs handleCreaturesJsonPatch 内 sanitize 实现。

// v1.5.1 backlog —— v2 全量迁移脚本（admin 一键 user.pokemon -> user.creatures）
// 设计：默认 dry-run=true 只统计；显式 false 才真写库。映射规则 = type 交集优先 + (pokemonId-1)%N+1 兜底。
// 保留 user.pokemon（不删，便于回滚）。详见 docs/ADR-v2-migration-2026-05-23.md。
app.post('/api/admin/migrate-pokemon-to-creatures', requireAdmin, async (req, res, next) => {
  try {
    const dryRun = req.body?.dryRun !== false; // 默认 true，必须显式 false 才真跑
    const start = Date.now();
    if (!creatureById.size) return res.status(503).json({ error: 'creatures pool 未加载' });
    const creatureList = Array.from(creatureById.values());
    const poolSize = creatureList.length;

    // 映射规则：先按 type 交集找第一个匹配的 creature；找不到走 (pokemonId-1) % poolSize + 1 兜底
    const pokemonById = new Map(pokemon.map(p => [Number(p.id), p]));
    function mapPokemonToCreatureId(pokemonId) {
      const pk = pokemonById.get(Number(pokemonId));
      const pkTypes = Array.isArray(pk?.types) ? pk.types.map(t => typeof t === 'string' ? t : t?.type?.name).filter(Boolean) : [];
      if (pkTypes.length) {
        const matched = creatureList.find(c => Array.isArray(c.types) && c.types.some(t => pkTypes.includes(t)));
        if (matched) return matched.id;
      }
      return ((Number(pokemonId) - 1) % poolSize + poolSize) % poolSize + 1;
    }

    let usersAffected = 0, petsMigrated = 0, creaturesCreated = 0;
    await mutateDb(async db => {
      for (const u of db.users) {
        const pets = Array.isArray(u.pokemon) ? u.pokemon : [];
        if (!pets.length) continue;
        u.creatures = Array.isArray(u.creatures) ? u.creatures : [];
        const existingInstanceIds = new Set(u.creatures.map(c => c.instanceId));
        let userTouched = false;
        for (const pet of pets) {
          const newInstanceId = `migrated-${pet.instanceId || pet.pokemonId}`;
          if (existingInstanceIds.has(newInstanceId)) continue; // 幂等
          petsMigrated++;
          if (!dryRun) {
            u.creatures.push({
              instanceId: newInstanceId,
              creatureId: mapPokemonToCreatureId(pet.pokemonId),
              nickname: pet.nickname || '',
              level: Number(pet.level) || 1,
              exp: Number(pet.exp) || 0,
              friendship: Number(pet.friendship) || 0,
              obtainedAt: pet.obtainedAt || new Date().toISOString(),
              source: 'migrated-from-pokemon',
              active: !!pet.active,
              equipment: [],
            });
            creaturesCreated++;
            userTouched = true;
          }
        }
        if (userTouched || (dryRun && pets.length)) usersAffected++;
      }
      if (!dryRun) {
        db.audit.push({ at: new Date().toISOString(), type: 'v2-migration-pokemon-to-creatures', userId: req.session.userId, usersAffected, petsMigrated, creaturesCreated });
      }
    });
    res.json({ dryRun, usersAffected, petsMigrated, creaturesCreated, durationMs: Date.now() - start, poolSize });
  } catch (err) { next(err); }
});

// v1.3.46 陆衡 A-P1-1（题库 MySQL cutover）：
// admin 题库 CRUD：JSON 仍写（dev fallback / audit 兼容），mysql 模式下同步 upsert 到
// question_templates / question_materials；bump MySQL bank 缓存让下一次出题立即生效。
async function syncQuestionBankItemToMysql(subject, item, isMaterial) {
  if (process.env.DATA_STORE !== 'mysql') return;
  const conn = await mysql.createConnection(mysqlConfig);
  try {
    if (isMaterial) {
      const hash = crypto.createHash('sha256').update(`${subject}:${JSON.stringify(item)}`).digest('hex');
      await conn.execute(
        `INSERT INTO question_materials (subject, material_hash, payload, source, enabled)
           VALUES (?, ?, CAST(? AS JSON), 'admin', TRUE)
           ON DUPLICATE KEY UPDATE payload=VALUES(payload), enabled=TRUE`,
        [subject, hash, JSON.stringify(item)]
      );
    } else {
      await conn.execute(
        `INSERT INTO question_templates (subject, template_key, kind, min_grade, enabled, config)
           VALUES (?, ?, ?, ?, ?, CAST(? AS JSON))
           ON DUPLICATE KEY UPDATE kind=VALUES(kind), min_grade=VALUES(min_grade),
                                   enabled=VALUES(enabled), config=VALUES(config)`,
        [subject, String(item.id || ''), String(item.kind || item.id || ''), Number(item.minGrade || 1), item.enabled !== false, JSON.stringify(item)]
      );
    }
    bumpMysqlBankCache();
  } catch (err) {
    console.warn(`[admin/question-bank] mysql sync fail subject=${subject} id=${item?.id}: ${err.message}`);
  } finally { try { await conn.end(); } catch {} }
}
app.post('/api/admin/question-bank/:subject/items', requireAdmin, async (req, res, next) => {
  try {
    const subject = String(req.params.subject || 'math');
    const isMaterial = req.body?.type === 'material';
    const item = isMaterial
      ? addQuestionBankMaterial(subject, req.body.material || {})
      : addQuestionBankItem(subject, req.body || {});
    await syncQuestionBankItemToMysql(subject, item, isMaterial);
    await mutateDb(async db => { db.audit.push({ at: new Date().toISOString(), type: isMaterial ? 'question-bank-material-add' : 'question-bank-add', userId: req.session.userId, subject, itemId: item.id }); });
    res.status(201).json({ item, summary: questionBankSummary() });
  } catch (err) { next(err); }
});
app.patch('/api/admin/question-bank/:subject/items/:id', requireAdmin, async (req, res, next) => {
  try {
    const subject = String(req.params.subject || 'math');
    const item = patchQuestionBankItem(subject, String(req.params.id || ''), req.body || {});
    await syncQuestionBankItemToMysql(subject, item, false);
    await mutateDb(async db => { db.audit.push({ at: new Date().toISOString(), type: 'question-bank-patch', userId: req.session.userId, subject, itemId: item.id }); });
    res.json({ item, summary: questionBankSummary() });
  } catch (err) { next(err); }
});

app.get('/api/admin/learning-path/summary', requireAdmin, (req, res, next) => { try { res.json({ paths: learningPathSummary() }); } catch (err) { next(err); } });
app.get('/api/admin/learning-path/:pathId', requireAdmin, (req, res, next) => { try { res.json(getLearningPathConfig(String(req.params.pathId || 'default'))); } catch (err) { next(err); } });
app.post('/api/admin/learning-path/:pathId/nodes', requireAdmin, async (req, res, next) => {
  try {
    const pathId = String(req.params.pathId || 'default');
    const node = addLearningPathNode(pathId, req.body || {});
    await mutateDb(async db => { db.audit.push(learningPathAuditEntry(db, req, { action: 'learning_path_node_add', pathId, nodeId: node.id, before: null, after: node, changes: diffObjects({}, node) })); });
    res.status(201).json({ node, path: getLearningPathConfig(pathId) });
  } catch (err) { next(err); }
});
app.patch('/api/admin/learning-path/:pathId/nodes/:nodeId', requireAdmin, async (req, res, next) => {
  try {
    const pathId = String(req.params.pathId || 'default');
    const nodeId = String(req.params.nodeId || '');
    const before = getLearningPathConfig(pathId).nodes.find(n => n.id === nodeId);
    const node = patchLearningPathNode(pathId, nodeId, req.body || {});
    const patchKeys = Object.keys(req.body || {});
    const action = patchKeys.length === 1 && patchKeys[0] === 'enabled' ? 'learning_path_node_toggle' : 'learning_path_node_patch';
    await mutateDb(async db => { db.audit.push(learningPathAuditEntry(db, req, { action, pathId, nodeId: node.id, before, after: node, changes: diffObjects(before, node, patchKeys.length ? patchKeys : null) })); });
    res.json({ node, path: getLearningPathConfig(pathId) });
  } catch (err) { next(err); }
});
app.post('/api/admin/learning-path/:pathId/nodes/:nodeId/move', requireAdmin, async (req, res, next) => {
  try {
    const pathId = String(req.params.pathId || 'default');
    const nodeId = String(req.params.nodeId || '');
    const direction = String(req.body?.direction || '');
    const before = getLearningPathConfig(pathId).nodes.find(n => n.id === nodeId);
    const result = moveLearningPathNode(pathId, nodeId, direction);
    await mutateDb(async db => { db.audit.push(learningPathAuditEntry(db, req, { action: 'learning_path_node_move', pathId, nodeId: result.node.id, before, after: result.node, direction, changes: diffObjects(before, result.node, ['order']) })); });
    res.json(result);
  } catch (err) { next(err); }
});

// ===== NG v1.0 多角色 + 监护人 + 绑定 API（韩明） =====
// 实现见陆衡 ADR / 任务 #40。所有 audit 入 db.audit，与现有 type 命名风格保持一致
// （短横线、过去式动词）。

// A. 绑定流程
app.post('/api/me/bind', requireAuth, async (req, res, next) => {
  try {
    const body = req.body || {};
    const gradeLevel = String(body.gradeLevel || '').trim();
    const position = String(body.position || '').trim();
    const avatarId = Number(body.avatarId);
    if (!GRADE_LEVEL_ENUM.includes(gradeLevel)) throw Object.assign(new Error('年级取值无效'), { status: 400 });
    if (!POSITION_ENUM.includes(position)) throw Object.assign(new Error('身份取值无效'), { status: 400 });
    // 安全：自助绑定接口只允许普通身份，特权身份必须由 admin 分配（见 /api/admin/users/:userId schoolRole 字段）
    const SELF_BIND_ALLOWED_POSITIONS = new Set(['student', 'parent', 'adult']);
    if (!SELF_BIND_ALLOWED_POSITIONS.has(position)) {
      throw Object.assign(new Error('角色需由管理员分配，不可自助选择'), { status: 403 });
    }
    if (body.schoolRole !== undefined && body.schoolRole !== null && body.schoolRole !== '' && body.schoolRole !== 'member') {
      throw Object.assign(new Error('角色需由管理员分配，不可自助选择'), { status: 403 });
    }
    if (!Number.isInteger(avatarId) || avatarId < 1 || avatarId > 20) throw Object.assign(new Error('头像 ID 无效（1-20）'), { status: 400 });
    let schoolIdRaw = body.schoolId;
    let inviteCodeRaw = body.inviteCode;
    const age = body.age === undefined || body.age === null || body.age === '' ? null : Number(body.age);
    if (age !== null && (!Number.isFinite(age) || age < 3 || age > 120)) throw Object.assign(new Error('年龄取值无效'), { status: 400 });
    const out = await mutateDb(async db => {
      const user = db.users.find(u => u.id === req.session.userId);
      if (!user) throw Object.assign(new Error('用户不存在'), { status: 404 });
      let school = null;
      if (inviteCodeRaw) school = assertActiveSchoolInvite(db, inviteCodeRaw);
      else if (schoolIdRaw) school = assertActiveSchool(db, schoolIdRaw);
      const before = { gradeLevel: user.gradeLevel, position: user.position, avatarId: user.avatarId, bound: user.bound, schoolId: user.schoolId };
      user.gradeLevel = gradeLevel;
      user.position = position;
      user.avatarId = avatarId;
      if (age !== null) { user.profile ||= {}; user.profile.age = age; }
      // 安全：自助绑定永远只授予 member；teacher/homeroom-teacher/principal/bureau-officer 必须由 admin 分配。
      // 使用 ||= 保护已有数据库中 schoolRole='teacher' 的老教师账号不被降级。
      if (school) { user.schoolId = school.id; user.schoolRole ||= 'member'; }
      user.bound = true;
      db.audit.push({ at: new Date().toISOString(), type: 'me-bind', userId: user.id, before, after: { gradeLevel, position, avatarId, bound: true, schoolId: user.schoolId } });
      return publicUser(user);
    });
    res.json({ user: out });
  } catch (err) { next(err); }
});

// B. 头像列表（不需要 auth — 注册/绑定页未登录也要拿到选项）
app.get('/api/avatars', (req, res) => res.json({ avatars: AVATAR_CATALOG }));

// C. 监护人 API
function guardianDependentView(child = {}) {
  return {
    ...publicUser(child),
    timeLimitMinutes: child.dailyPlayTimeLimitMin ?? null,
    playedMinutesToday: Number(child.todayPlayTimeMin) || 0,
  };
}
function listGuardianDependents(db, self) {
  const ids = new Set((Array.isArray(self.dependentUserIds) ? self.dependentUserIds : []).map(Number));
  for (const user of (db.users || [])) {
    if (Number(user.guardianUserId) === Number(self.id)) ids.add(Number(user.id));
    if (Array.isArray(user.guardianUserIds) && user.guardianUserIds.some(id => Number(id) === Number(self.id))) {
      ids.add(Number(user.id));
    }
  }
  return [...ids].map(id => db.users.find(u => Number(u.id) === Number(id))).filter(Boolean).map(guardianDependentView);
}
app.get('/api/guardian/dependents', requireAuth, async (req, res, next) => {
  try {
    const db = await loadDb();
    const self = db.users.find(u => u.id === req.session.userId);
    if (!self) throw Object.assign(new Error('用户不存在'), { status: 404 });
    if (self.position !== 'parent' && self.role !== 'parent' && self.role !== 'guardian') {
      throw Object.assign(new Error('需要家长身份'), { status: 403 });
    }
    res.json({ dependents: listGuardianDependents(db, self) });
  } catch (err) { next(err); }
});

app.post('/api/guardian/bind-dependent', requireAuth, async (req, res, next) => {
  try {
    const dependentPhone = String(req.body?.dependentPhone || req.body?.childPhone || '').trim();
    if (!dependentPhone) throw Object.assign(new Error('请提供被监护人手机号'), { status: 400 });
    const out = await mutateDb(async db => {
      const self = db.users.find(u => u.id === req.session.userId);
      if (!self) throw Object.assign(new Error('用户不存在'), { status: 404 });
      if (self.position !== 'parent' && self.role !== 'parent' && self.role !== 'guardian') {
        throw Object.assign(new Error('需要家长身份'), { status: 403 });
      }
      const child = db.users.find(u => u.phone && String(u.phone) === dependentPhone);
      // M-1 安全修复（2026-05-24 韩明）：统一失败回复，防手机号 / 年龄 / 绑定状态枚举。
      // 仅 "自己绑自己" 这种自助误操作保留区分（不构成枚举价值）。
      const GUARDIAN_BIND_GENERIC = '无法绑定该手机号，请确认对方信息或联系客服';
      if (!child) throw Object.assign(new Error(GUARDIAN_BIND_GENERIC), { status: 400 });
      if (child.id === self.id) throw Object.assign(new Error('不能将自己设为被监护人'), { status: 400 });
      if (child.guardianUserId != null && Number(child.guardianUserId) !== self.id) throw Object.assign(new Error(GUARDIAN_BIND_GENERIC), { status: 400 });
      const ageOk = Number(child.profile?.age) > 0 && Number(child.profile.age) < 16;
      const gradeOk = child.gradeLevel && MINOR_GRADES.has(child.gradeLevel);
      if (!ageOk && !gradeOk) throw Object.assign(new Error(GUARDIAN_BIND_GENERIC), { status: 400 });
      self.dependentUserIds = Array.from(new Set([...(self.dependentUserIds || []).map(Number), child.id]));
      child.guardianUserId = self.id;
      child.guardianUserIds = Array.from(new Set([...(child.guardianUserIds || []).map(Number), self.id]));
      db.audit.push({ at: new Date().toISOString(), type: 'guardian-bind', userId: self.id, targetUserId: child.id });
      return { self: publicUser(self), child: guardianDependentView(child), dependents: listGuardianDependents(db, self) };
    });
    res.json(out);
  } catch (err) { next(err); }
});

// 监护人转赠金币：等同于家庭内部转账（爸爸的钱给孩子），不是凭空赠送。
// v1.0：监护人余额来自 admin 充值 / 答题奖励 / v1.1 真支付。
// NG 决策：金币 = 实付货币等价，因此家庭充值语义保留。
app.post('/api/guardian/grant-coins/:childId', requireAuth, requireGuardianOf('childId'), async (req, res, next) => {
  try {
    const amount = Number(req.body?.amount);
    if (!Number.isFinite(amount) || amount <= 0 || !Number.isInteger(amount)) throw Object.assign(new Error('金币数量必须为正整数'), { status: 400 });
    const childId = Number(req.params.childId);
    const out = await mutateDb(async db => {
      const self = db.users.find(u => u.id === req.session.userId);
      const child = db.users.find(u => u.id === childId);
      if (!self || !child) throw Object.assign(new Error('用户不存在'), { status: 404 });
      const selfCoins = Number(self.coins) || 0;
      if (selfCoins < amount) throw Object.assign(new Error('金币余额不足'), { status: 402 });
      self.coins = selfCoins - amount;
      child.coins = (Number(child.coins) || 0) + amount;
      db.audit.push({ at: new Date().toISOString(), type: 'guardian-grant-coins', userId: self.id, targetUserId: child.id, amount });
      return { self: publicUser(self), child: guardianDependentView(child), selfCoins: self.coins, childCoins: child.coins, granted: amount };
    });
    res.json(out);
  } catch (err) { next(err); }
});

// admin 赠/扣金币：NG 决策下唯一的"无中生有"入口（v1.0 充值由 admin 代发）。
// 允许负数 = 扣除（后悔可以收回），范围 -100000 ~ 100000 且非零。
app.post('/api/admin/users/:userId/grant-coins', requireAdmin, async (req, res, next) => {
  try {
    const amount = Number(req.body?.amount);
    if (!Number.isFinite(amount) || amount === 0 || amount < -100000 || amount > 100000) {
      return res.status(400).json({ error: '金额必须 -100000 ~ 100000 之间且非零（负数为扣除）' });
    }
    const out = await mutateDb(async db => {
      const user = db.users.find(u => Number(u.id) === Number(req.params.userId));
      if (!user) throw Object.assign(new Error('用户不存在'), { status: 404 });
      const newBalance = Math.max(0, Number(user.coins || 0) + amount);
      user.coins = newBalance;
      db.audit.push({
        at: new Date().toISOString(),
        type: 'admin-grant-coins',
        adminId: req.session.userId,
        targetUserId: user.id,
        amount,
        newBalance,
      });
      return { userId: user.id, coins: user.coins, delta: amount };
    });
    res.json(out);
  } catch (err) { next(err); }
});

// 充值占位 API（v1.0 不接真支付，v1.1 接入支付宝/微信）。
// v1.0 由 admin 通过 /api/admin/users/:userId/admin-topup 代为充值（客服流程）。
app.post('/api/topup/recharge', requireAuth, async (req, res) => {
  res.status(503).json({
    error: '充值即将上线',
    message: 'v1.1 将上线支付宝/微信支付，目前充值入口预留',
    estimatedLaunch: 'v1.1',
    supportedMethods: ['alipay', 'wechat'],
  });
});

app.get('/api/topup/methods', requireAuth, async (req, res) => {
  res.json({
    methods: [
      { id: 'alipay', name: '支付宝', enabled: false, comingSoon: true },
      { id: 'wechat', name: '微信支付', enabled: false, comingSoon: true },
    ],
    note: 'v1.1 上线时这些方法将可用',
  });
});

// admin-topup：客服直接为用户充金币，绕过支付。区别于 grant-coins：
//   * grant-coins 允许负数（扣金币），范围 -100000 ~ 100000
//   * admin-topup 仅允许正数（充值语义），范围 1 ~ 100000，强制 reason 字段
//   * audit type='admin-topup'（财务对账 / 客服流水可单独拉）
app.post('/api/admin/users/:userId/admin-topup', requireAdmin, async (req, res, next) => {
  try {
    const amount = Number(req.body?.amount);
    const reason = String(req.body?.reason || '客服充值').slice(0, 200);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100000 || !Number.isInteger(amount)) {
      return res.status(400).json({ error: 'amount 必须为 1-100000 的正整数' });
    }
    const out = await mutateDb(async db => {
      const user = db.users.find(u => Number(u.id) === Number(req.params.userId));
      if (!user) throw Object.assign(new Error('用户不存在'), { status: 404 });
      const newBalance = Number(user.coins || 0) + amount;
      user.coins = newBalance;
      db.audit.push({
        at: new Date().toISOString(),
        type: 'admin-topup',
        adminId: req.session.userId,
        targetUserId: user.id,
        amount,
        reason,
        newBalance,
      });
      return { userId: user.id, coins: user.coins, amount, reason };
    });
    res.json(out);
  } catch (err) { next(err); }
});

// 金币交易记录（用于客服对账 / 用户查询自己的充值历史）
app.get('/api/admin/coin-transactions', requireAdmin, async (req, res) => {
  const db = await loadDb();
  const types = ['admin-grant-coins', 'admin-topup', 'guardian-grant-coins'];
  const txs = (db.audit || []).filter(a => a && types.includes(a.type)).slice(-200).reverse();
  res.json({ transactions: txs });
});

app.get('/api/me/coin-transactions', requireAuth, async (req, res) => {
  const db = await loadDb();
  const userId = Number(req.session.userId);
  const types = ['admin-grant-coins', 'admin-topup', 'guardian-grant-coins'];
  const txs = (db.audit || []).filter(a =>
    a && types.includes(a.type)
    && (Number(a.targetUserId) === userId || Number(a.userId) === userId)
  ).slice(-100).reverse();
  res.json({ transactions: txs });
});

// 商城占位 API（v1.1 上线真支付 / 金币购买）
app.get('/api/shop', requireAuth, async (req, res) => {
  res.status(503).json({
    error: '商城即将上线',
    message: '请期待 v1.1 商城正式开启',
    estimatedLaunch: 'v1.1'
  });
});

app.get('/api/shop/items', requireAuth, async (req, res) => {
  res.status(503).json({
    error: '商城即将上线',
    message: '商品列表 v1.1 上线'
  });
});

app.post('/api/shop/buy', requireAuth, async (req, res) => {
  res.status(503).json({
    error: '购买功能即将上线',
    message: 'v1.1 上线时支持真支付 / 金币购买'
  });
});

// v1.3.0 装备系统真实启用（陆衡 A1 / 2026-05-24）：原 503 stub 已删，由 routes/equipment.mjs 接管。

app.post('/api/guardian/set-time-limit/:childId', requireAuth, requireGuardianOf('childId'), async (req, res, next) => {
  try {
    const raw = req.body?.minutes;
    let minutes = null;
    if (raw !== null && raw !== undefined && raw !== '') {
      minutes = Number(raw);
      if (!Number.isFinite(minutes) || minutes < 0 || minutes > 24 * 60 || !Number.isInteger(minutes)) throw Object.assign(new Error('时长需为 0-1440 的整数（分钟），传 null 取消限制'), { status: 400 });
    }
    const childId = Number(req.params.childId);
    const out = await mutateDb(async db => {
      const child = db.users.find(u => u.id === childId);
      if (!child) throw Object.assign(new Error('用户不存在'), { status: 404 });
      const before = child.dailyPlayTimeLimitMin ?? null;
      child.dailyPlayTimeLimitMin = minutes;
      // v1.0: 仅落数据，不在 enforcement 路径生效。沈喆 + 许斌 v1.1 接入。
      db.audit.push({ at: new Date().toISOString(), type: 'guardian-set-time-limit', userId: req.session.userId, targetUserId: child.id, before, after: minutes });
      return { child: guardianDependentView(child), childId, dailyPlayTimeLimitMin: minutes };
    });
    res.json(out);
  } catch (err) { next(err); }
});

// D. admin 强化
// 已有 GET /api/admin/users 已通过 adminUsersList 的 search 参数支持模糊匹配 username / schoolName / id；
// 这里加 ?q= 别名兼容前端约定（许斌客户端用 q），phone 已被 adminUserView 间接暴露（publicUser 含 phone）。
app.get('/api/admin/users/search', requireAdmin, async (req, res) => {
  const db = await loadDb();
  const q = String(req.query.q || req.query.search || '').trim().toLowerCase();
  const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1);
  const pageSize = Math.max(1, Math.min(50, Number.parseInt(req.query.pageSize || '10', 10) || 10));
  let users = db.users.map(u => adminUserView(db, u));
  if (q) users = users.filter(u => [u.username, u.phone, u.id].some(v => String(v ?? '').toLowerCase().includes(q)));
  users.sort((a, b) => Number(a.id) - Number(b.id));
  const total = users.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const p = Math.max(1, Math.min(pageCount, page));
  const start = (p - 1) * pageSize;
  res.json({ users: users.slice(start, start + pageSize), pagination: { page: p, pageSize, total, pageCount, hasPrev: p > 1, hasNext: p < pageCount }, filters: { q } });
});

// 扩展 PATCH /api/admin/users/:id —— 接受 gradeLevel/position/avatarId/coins/schoolRole/bound。
// 已有 PATCH 处理 schoolId/schoolRole/disabled；此路由在已有之后注册，会覆盖（express 取最后一个匹配？
// 实际上 express 会按注册顺序匹配第一个，所以下面是「另一条扩展路由」走不同 path 来避免冲突，
// 并向前端推荐使用新路径。已有 PATCH /api/admin/users/:userId 继续兼容旧字段。
app.patch('/api/admin/users/:userId/profile', requireAdmin, async (req, res, next) => {
  try {
    const out = await mutateDb(async db => {
      const user = db.users.find(u => Number(u.id) === Number(req.params.userId));
      if (!user) throw Object.assign(new Error('用户不存在'), { status: 404 });
      const body = req.body || {};
      // 敏感字段拒绝 — passwordHash / id / phone 不在此路由处理
      for (const banned of ['passwordHash', 'password_hash', 'id', 'phone']) {
        if (body[banned] !== undefined) throw Object.assign(new Error(`字段 ${banned} 不允许通过此接口修改`), { status: 400 });
      }
      const before = { gradeLevel: user.gradeLevel, position: user.position, avatarId: user.avatarId, coins: user.coins, schoolRole: user.schoolRole, bound: user.bound };
      if (body.gradeLevel !== undefined) {
        if (body.gradeLevel !== null && !GRADE_LEVEL_ENUM.includes(String(body.gradeLevel))) throw Object.assign(new Error('年级取值无效'), { status: 400 });
        user.gradeLevel = body.gradeLevel || null;
      }
      if (body.position !== undefined) {
        if (body.position !== null && !POSITION_ENUM.includes(String(body.position))) throw Object.assign(new Error('身份取值无效'), { status: 400 });
        user.position = body.position || null;
      }
      if (body.avatarId !== undefined) {
        const aid = Number(body.avatarId);
        if (!Number.isInteger(aid) || aid < 1 || aid > 20) throw Object.assign(new Error('头像 ID 无效（1-20）'), { status: 400 });
        user.avatarId = aid;
      }
      if (body.coins !== undefined) {
        const c = Number(body.coins);
        if (!Number.isFinite(c) || c < 0 || !Number.isInteger(c)) throw Object.assign(new Error('金币数量必须为非负整数'), { status: 400 });
        user.coins = c;
      }
      if (body.schoolRole !== undefined) {
        const role = body.schoolRole === null || body.schoolRole === '' ? null : String(body.schoolRole);
        // 允许的角色集合：member / teacher / homeroom-teacher / principal / bureau-officer
        const allowed = new Set([null, 'member', 'teacher', 'homeroom-teacher', 'principal', 'bureau-officer']);
        if (!allowed.has(role)) throw Object.assign(new Error('schoolRole 取值无效'), { status: 400 });
        user.schoolRole = role;
      }
      if (body.bound !== undefined) user.bound = !!body.bound;
      db.audit.push({ at: new Date().toISOString(), type: 'admin-user-profile-patch', userId: req.session.userId, targetUserId: user.id, before, after: { gradeLevel: user.gradeLevel, position: user.position, avatarId: user.avatarId, coins: user.coins, schoolRole: user.schoolRole, bound: user.bound } });
      return { user: adminUserView(db, user) };
    });
    res.json(out);
  } catch (err) { next(err); }
});

app.post('/api/admin/users/:userId/grant-items', requireAdmin, async (req, res, next) => {
  try {
    const itemName = String(req.body?.itemName || '').trim();
    const qty = Number(req.body?.qty);
    if (!itemName) throw Object.assign(new Error('itemName 必填'), { status: 400 });
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isInteger(qty)) throw Object.assign(new Error('qty 必须为正整数'), { status: 400 });
    const itemDef = itemByName.get(itemName);
    if (!itemDef) throw Object.assign(new Error('道具不存在'), { status: 404 });
    const out = await mutateDb(async db => {
      const user = db.users.find(u => Number(u.id) === Number(req.params.userId));
      if (!user) throw Object.assign(new Error('用户不存在'), { status: 404 });
      user.bag ||= [];
      const existing = user.bag.find(i => i.name === itemName);
      if (existing) existing.qty = Number(existing.qty || 0) + qty;
      else user.bag.push({ ...itemDef, qty });
      db.audit.push({ at: new Date().toISOString(), type: 'admin-grant-items', userId: req.session.userId, targetUserId: user.id, itemName, qty });
      return { user: adminUserView(db, user) };
    });
    res.json(out);
  } catch (err) { next(err); }
});

// 教育局 / 班级
app.post('/api/admin/bureaus', requireAdmin, async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const city = String(req.body?.city || '').trim();
    if (name.length < 2 || name.length > 80) throw Object.assign(new Error('教育局名称需 2-80 字'), { status: 400 });
    if (!city || city.length > 40) throw Object.assign(new Error('city 必填且不超过 40 字'), { status: 400 });
    const out = await mutateDb(async db => {
      db.educationBureaus ||= [];
      db.nextBureauId ||= 1;
      const bureau = { id: db.nextBureauId++, city, name, officerIds: [], schoolIds: [], createdAt: new Date().toISOString() };
      db.educationBureaus.push(bureau);
      db.audit.push({ at: bureau.createdAt, type: 'bureau-create', userId: req.session.userId, bureauId: bureau.id });
      return bureau;
    });
    res.status(201).json({ bureau: out });
  } catch (err) { next(err); }
});

// 教育局列表（admin 后台「教育局管理」tab）
app.get('/api/admin/bureaus', requireAdmin, async (req, res, next) => {
  try {
    const db = await loadDb();
    const usersById = new Map((db.users || []).map(u => [Number(u.id), u]));
    const bureaus = (db.educationBureaus || []).map(b => {
      const officerIds = Array.isArray(b.officerIds) ? b.officerIds : [];
      const schoolIds = Array.isArray(b.schoolIds) ? b.schoolIds : [];
      const officers = officerIds.map(id => {
        const u = usersById.get(Number(id));
        return { id: Number(id), username: u ? (u.username || u.name || `用户${id}`) : null };
      });
      return {
        id: b.id,
        city: b.city,
        name: b.name,
        officerIds,
        schoolIds,
        createdAt: b.createdAt,
        schoolCount: schoolIds.length,
        officerCount: officerIds.length,
        officers
      };
    });
    res.json({ bureaus });
  } catch (err) { next(err); }
});

// 校长 / 校长 → 校园
app.post('/api/admin/schools/:schoolId/principal', requireAdmin, async (req, res, next) => {
  try {
    const userId = Number(req.body?.userId);
    if (!Number.isFinite(userId)) throw Object.assign(new Error('userId 必填'), { status: 400 });
    const out = await mutateDb(async db => {
      const school = db.schools.find(s => Number(s.id) === Number(req.params.schoolId));
      if (!school) throw Object.assign(new Error('校园不存在'), { status: 404 });
      const user = db.users.find(u => Number(u.id) === userId);
      if (!user) throw Object.assign(new Error('用户不存在'), { status: 404 });
      school.principalUserId = user.id;
      user.schoolId = school.id;
      user.schoolRole = 'principal';
      db.audit.push({ at: new Date().toISOString(), type: 'school-set-principal', userId: req.session.userId, targetUserId: user.id, schoolId: school.id });
      return { school: schoolPublic(school), user: publicUserLite(user) };
    });
    res.json(out);
  } catch (err) { next(err); }
});

// 班级（admin 或对应 school 的 principal）
async function isPrincipalOfSchool(req, schoolId) {
  if (req.session.role === 'admin') return true;
  const db = await loadDb();
  const self = db.users.find(u => u.id === req.session.userId);
  if (!self) return false;
  if (self.schoolRole !== 'principal') return false;
  return Number(self.schoolId) === Number(schoolId);
}

app.post('/api/admin/classes', requireAuth, async (req, res, next) => {
  try {
    const schoolId = Number(req.body?.schoolId);
    const name = String(req.body?.name || '').trim();
    if (!Number.isFinite(schoolId)) throw Object.assign(new Error('schoolId 必填'), { status: 400 });
    if (name.length < 1 || name.length > 60) throw Object.assign(new Error('班级名称需 1-60 字'), { status: 400 });
    if (!(await isPrincipalOfSchool(req, schoolId))) return res.status(403).json({ error: '需要管理员或对应校园校长权限' });
    // v1.6.x 陆衡（Bug1/2）：前端 admin.js 发 { name, schoolId, grade, headTeacherId }，
    // 原 inline 版只读 name+schoolId，grade/headTeacherId 被静默丢弃 → 新班无年级无班主任。
    // 这里补读两字段，与 admin-extra 完整版字段对齐；grade 同样 strip+truncate，headTeacherId 校验合法 user id。
    const grade = String(req.body?.grade || '').replace(/<[^>]*>/g, '').slice(0, 20).trim();
    const headTeacherId = (req.body?.headTeacherId != null && req.body?.headTeacherId !== '')
      ? Number(req.body.headTeacherId) : null;
    if (headTeacherId != null && !Number.isFinite(headTeacherId)) {
      throw Object.assign(new Error('headTeacherId 必须为数字'), { status: 400 });
    }
    const out = await mutateDb(async db => {
      const school = db.schools.find(s => Number(s.id) === schoolId);
      if (!school) throw Object.assign(new Error('校园不存在'), { status: 404 });
      if (headTeacherId != null && !(db.users || []).find(u => Number(u.id) === headTeacherId)) {
        throw Object.assign(new Error('headTeacherId 对应用户不存在'), { status: 404 });
      }
      db.classes ||= [];
      db.nextClassId ||= 1;
      const klass = {
        id: db.nextClassId++,
        schoolId,
        name,
        grade,
        headTeacherId,
        // homeroomTeacherId 与 headTeacherId 双挂，兼容 routes-school-roles 老路径
        homeroomTeacherId: headTeacherId,
        studentIds: [],
        createdAt: new Date().toISOString(),
      };
      db.classes.push(klass);
      // 任命班主任时同步该 user 的 schoolRole / schoolId
      if (headTeacherId != null) {
        const teacher = db.users.find(u => Number(u.id) === headTeacherId);
        if (teacher) {
          teacher.schoolId = schoolId;
          teacher.schoolRole = 'homeroom-teacher';
        }
      }
      db.audit.push({ at: klass.createdAt, type: 'class-create', userId: req.session.userId, classId: klass.id, schoolId });
      return klass;
    });
    // 班级变更 → 失效 leaderboard 缓存（与 admin-extra 版一致）
    try { globalThis._clearLeaderboardCache?.(); } catch (_) { /* noop */ }
    res.status(201).json({ class: out });
  } catch (err) { next(err); }
});

app.post('/api/admin/classes/:classId/teacher', requireAuth, async (req, res, next) => {
  try {
    const userId = Number(req.body?.userId);
    if (!Number.isFinite(userId)) throw Object.assign(new Error('userId 必填'), { status: 400 });
    const db0 = await loadDb();
    const klass0 = (db0.classes || []).find(c => Number(c.id) === Number(req.params.classId));
    if (!klass0) return res.status(404).json({ error: '班级不存在' });
    if (!(await isPrincipalOfSchool(req, klass0.schoolId))) return res.status(403).json({ error: '需要管理员或对应校园校长权限' });
    const out = await mutateDb(async db => {
      const klass = db.classes.find(c => Number(c.id) === Number(req.params.classId));
      if (!klass) throw Object.assign(new Error('班级不存在'), { status: 404 });
      const teacher = db.users.find(u => Number(u.id) === userId);
      if (!teacher) throw Object.assign(new Error('用户不存在'), { status: 404 });
      klass.homeroomTeacherId = teacher.id;
      teacher.schoolId = klass.schoolId;
      teacher.schoolRole = 'homeroom-teacher';
      klass.studentIds = Array.from(new Set([...(klass.studentIds || []).map(Number), teacher.id].filter(id => id !== teacher.id)));
      db.audit.push({ at: new Date().toISOString(), type: 'class-set-homeroom-teacher', userId: req.session.userId, targetUserId: teacher.id, classId: klass.id, schoolId: klass.schoolId });
      return { class: klass };
    });
    res.json(out);
  } catch (err) { next(err); }
});

// ============================================================
//  v1.7.x NG 申请入班 / 教师按用户ID邀请入班（陆衡 / 件4）
//  数据结构：db.classJoinRequests[] = {
//    id, classId, userId, initiatedBy:'student'|'teacher', initiatorId,
//    status:'pending'|'approved'|'rejected', createdAt, decidedAt, decidedBy }
//  两条链路：
//    1) 学生申请（POST /api/class/join-request）→ pending，老师/班主任批准后 user.classId 才设上。
//    2) 老师邀请（POST /api/class/invite，输入 userId）→ 直接入班（老师主动拉人，无需学生确认）。
//  权限：admin 放行；校长按 isPrincipalOfSchool(school)；班主任按 class.homeroomTeacherId === self。
//  多班 / 任课老师多对多留第三批。
// ============================================================
// 判定操作者是否有权管理该班（admin / 该校校长 / 该班班主任）。返回 boolean。
async function canManageClass(req, klass) {
  if (!klass) return false;
  if (req.session.role === 'admin') return true;
  if (await isPrincipalOfSchool(req, klass.schoolId)) return true;
  return Number(klass.homeroomTeacherId) === Number(req.session.userId);
}

// 1) 学生申请加入班级
app.post('/api/class/join-request', requireAuth, async (req, res, next) => {
  try {
    const classId = Number(req.body?.classId);
    if (!Number.isFinite(classId)) throw Object.assign(new Error('classId 必填'), { status: 400 });
    const out = await mutateDb(async db => {
      const klass = (db.classes || []).find(c => Number(c.id) === classId);
      if (!klass) throw Object.assign(new Error('班级不存在'), { status: 404 });
      const me = db.users.find(u => Number(u.id) === Number(req.session.userId));
      if (!me) throw Object.assign(new Error('用户不存在'), { status: 404 });
      if (Number(me.classId) === classId) throw Object.assign(new Error('你已在该班级'), { status: 400 });
      db.classJoinRequests ||= [];
      db.nextClassJoinRequestId ||= 1;
      const dup = db.classJoinRequests.find(r => Number(r.classId) === classId && Number(r.userId) === Number(me.id) && r.status === 'pending');
      if (dup) throw Object.assign(new Error('你已有待处理的入班申请'), { status: 409 });
      const now = new Date().toISOString();
      const reqRow = { id: db.nextClassJoinRequestId++, classId, userId: me.id, initiatedBy: 'student', initiatorId: me.id, status: 'pending', createdAt: now, decidedAt: null, decidedBy: null };
      db.classJoinRequests.push(reqRow);
      db.audit ||= [];
      db.audit.push({ at: now, type: 'class-join-request', userId: me.id, targetUserId: me.id, classId, schoolId: klass.schoolId || null });
      return { request: reqRow };
    });
    res.status(201).json(out);
  } catch (err) { next(err); }
});

// 2) 老师/班主任查自己所教班级的待处理申请
app.get('/api/class/join-requests', requireAuth, async (req, res, next) => {
  try {
    const db = await loadDb();
    const me = db.users.find(u => Number(u.id) === Number(req.session.userId));
    if (!me) return res.status(404).json({ error: '用户不存在' });
    // 件4：暂用 homeroomTeacherId 关联自己所教班级（多班留第三批）。admin/校长可见其管辖班级。
    let myClasses;
    if (req.session.role === 'admin') {
      myClasses = (db.classes || []);
    } else if (me.schoolRole === 'principal') {
      myClasses = (db.classes || []).filter(c => Number(c.schoolId) === Number(me.schoolId));
    } else {
      myClasses = (db.classes || []).filter(c => Number(c.homeroomTeacherId) === Number(me.id));
    }
    const classIds = new Set(myClasses.map(c => Number(c.id)));
    const requests = (db.classJoinRequests || [])
      .filter(r => r.status === 'pending' && classIds.has(Number(r.classId)))
      .map(r => {
        const stu = db.users.find(u => Number(u.id) === Number(r.userId));
        const cls = db.classes.find(c => Number(c.id) === Number(r.classId));
        return { id: r.id, classId: r.classId, className: cls?.name || null, userId: r.userId, username: stu?.username || null, initiatedBy: r.initiatedBy, createdAt: r.createdAt };
      });
    res.json({ requests });
  } catch (err) { next(err); }
});

// 3) 批准入班
app.post('/api/class/join-request/:id/approve', requireAuth, async (req, res, next) => {
  try {
    const reqId = Number(req.params.id);
    const db0 = await loadDb();
    const row0 = (db0.classJoinRequests || []).find(r => Number(r.id) === reqId);
    if (!row0) return res.status(404).json({ error: '申请不存在' });
    const klass0 = (db0.classes || []).find(c => Number(c.id) === Number(row0.classId));
    if (!(await canManageClass(req, klass0))) return res.status(403).json({ error: '无权处理该班级申请' });
    const out = await mutateDb(async db => {
      const row = (db.classJoinRequests || []).find(r => Number(r.id) === reqId);
      if (!row) throw Object.assign(new Error('申请不存在'), { status: 404 });
      if (row.status !== 'pending') throw Object.assign(new Error('该申请已处理'), { status: 409 });
      const klass = db.classes.find(c => Number(c.id) === Number(row.classId));
      if (!klass) throw Object.assign(new Error('班级不存在'), { status: 404 });
      const student = db.users.find(u => Number(u.id) === Number(row.userId));
      if (!student) throw Object.assign(new Error('学生不存在'), { status: 404 });
      const now = new Date().toISOString();
      student.classId = klass.id;
      if (klass.schoolId) { student.schoolId = klass.schoolId; if (!student.schoolRole) student.schoolRole = 'member'; }
      row.status = 'approved';
      row.decidedAt = now;
      row.decidedBy = req.session.userId;
      db.audit ||= [];
      db.audit.push({ at: now, type: 'class-join-approve', userId: req.session.userId, targetUserId: student.id, classId: klass.id, schoolId: klass.schoolId || null });
      return { request: row, classId: klass.id, userId: student.id };
    });
    try { globalThis._clearLeaderboardCache?.(); } catch (_) { /* noop */ }
    res.json(out);
  } catch (err) { next(err); }
});

// 4) 驳回入班
app.post('/api/class/join-request/:id/reject', requireAuth, async (req, res, next) => {
  try {
    const reqId = Number(req.params.id);
    const db0 = await loadDb();
    const row0 = (db0.classJoinRequests || []).find(r => Number(r.id) === reqId);
    if (!row0) return res.status(404).json({ error: '申请不存在' });
    const klass0 = (db0.classes || []).find(c => Number(c.id) === Number(row0.classId));
    if (!(await canManageClass(req, klass0))) return res.status(403).json({ error: '无权处理该班级申请' });
    const out = await mutateDb(async db => {
      const row = (db.classJoinRequests || []).find(r => Number(r.id) === reqId);
      if (!row) throw Object.assign(new Error('申请不存在'), { status: 404 });
      if (row.status !== 'pending') throw Object.assign(new Error('该申请已处理'), { status: 409 });
      const klass = db.classes.find(c => Number(c.id) === Number(row.classId));
      const now = new Date().toISOString();
      row.status = 'rejected';
      row.decidedAt = now;
      row.decidedBy = req.session.userId;
      db.audit ||= [];
      db.audit.push({ at: now, type: 'class-join-reject', userId: req.session.userId, targetUserId: row.userId, classId: row.classId, schoolId: klass?.schoolId || null });
      return { request: row };
    });
    res.json(out);
  } catch (err) { next(err); }
});

// 5) 老师/班主任按用户ID邀请入班（直接生效，无需学生确认）
app.post('/api/class/invite', requireAuth, async (req, res, next) => {
  try {
    const classId = Number(req.body?.classId);
    const userId = Number(req.body?.userId);
    if (!Number.isFinite(classId)) throw Object.assign(new Error('classId 必填'), { status: 400 });
    if (!Number.isFinite(userId)) throw Object.assign(new Error('userId 必填'), { status: 400 });
    const db0 = await loadDb();
    const klass0 = (db0.classes || []).find(c => Number(c.id) === classId);
    if (!klass0) return res.status(404).json({ error: '班级不存在' });
    if (!(await canManageClass(req, klass0))) return res.status(403).json({ error: '无权管理该班级' });
    const out = await mutateDb(async db => {
      const klass = db.classes.find(c => Number(c.id) === classId);
      if (!klass) throw Object.assign(new Error('班级不存在'), { status: 404 });
      const target = db.users.find(u => Number(u.id) === userId);
      if (!target) throw Object.assign(new Error('目标用户不存在'), { status: 404 });
      if (Number(target.classId) === classId) throw Object.assign(new Error('该用户已在班级'), { status: 400 });
      const now = new Date().toISOString();
      target.classId = klass.id;
      if (klass.schoolId) { target.schoolId = klass.schoolId; if (!target.schoolRole) target.schoolRole = 'member'; }
      // 记一条 approved 的邀请请求，便于审计与列表一致性
      db.classJoinRequests ||= [];
      db.nextClassJoinRequestId ||= 1;
      db.classJoinRequests.push({ id: db.nextClassJoinRequestId++, classId, userId: target.id, initiatedBy: 'teacher', initiatorId: req.session.userId, status: 'approved', createdAt: now, decidedAt: now, decidedBy: req.session.userId });
      db.audit ||= [];
      db.audit.push({ at: now, type: 'class-invite', userId: req.session.userId, targetUserId: target.id, classId: klass.id, schoolId: klass.schoolId || null });
      return { classId: klass.id, userId: target.id, username: target.username || null };
    });
    try { globalThis._clearLeaderboardCache?.(); } catch (_) { /* noop */ }
    res.status(201).json(out);
  } catch (err) { next(err); }
});

app.post('/api/admin/bureaus/:bureauId/officer', requireAdmin, async (req, res, next) => {
  try {
    const userId = Number(req.body?.userId);
    if (!Number.isFinite(userId)) throw Object.assign(new Error('userId 必填'), { status: 400 });
    const out = await mutateDb(async db => {
      const bureau = (db.educationBureaus || []).find(b => Number(b.id) === Number(req.params.bureauId));
      if (!bureau) throw Object.assign(new Error('教育局不存在'), { status: 404 });
      const user = db.users.find(u => Number(u.id) === userId);
      if (!user) throw Object.assign(new Error('用户不存在'), { status: 404 });
      bureau.officerIds = Array.from(new Set([...(bureau.officerIds || []).map(Number), user.id]));
      user.schoolRole = 'bureau-officer';
      db.audit.push({ at: new Date().toISOString(), type: 'bureau-add-officer', userId: req.session.userId, targetUserId: user.id, bureauId: bureau.id });
      return { bureau, user: publicUserLite(user) };
    });
    res.json(out);
  } catch (err) { next(err); }
});

// E. OAuth 占位 — v1.1 才接入
app.get('/api/auth/qq', (req, res) => res.status(503).json({ error: 'coming-soon', message: 'QQ 登录将在 v1.1 接入' }));
app.get('/api/auth/wechat', (req, res) => res.status(503).json({ error: 'coming-soon', message: '微信登录将在 v1.1 接入' }));

registerTeacherRoutes(app, { requireAuth, loadDb });
registerSchoolRoleRoutes(app, { requireAuth, loadDb, mutateDb });
// v1.3.0 register 块（张策 PM 集成 / 2026-05-24）
// v1.4.4 陆衡 + 韩明（NG P0）：注入 pokemonLookup 让 GET /api/equipment/pet/:petId 能算 stats breakdown
registerEquipmentRoutes(app, { requireAuth, loadDb, mutateDb, pokemonLookup: id => pokemonById.get(Number(id)) || null });
registerAdminExtraRoutes(app, { requireAdmin, loadDb, mutateDb });
// v1.3.46 韩明 + 叶澜：后台装备管理（11 档品质 + 上传 + roll）
registerAdminEquipmentRoutes(app, { requireAdmin, loadDb, mutateDb });
registerKnowledgeLadderRoutes(app, { requireAuth, requireAdmin, loadDb, mutateDb });
registerLeaderboardRoutes(app, { requireAuth, loadDb });
// v1.3.2 会员系统 register（张策 PM 集成 / 2026-05-24）
registerMembershipRoutes(app, { requireAuth, requireAdmin, loadDb, mutateDb });
// v1.3.45 admin 真支付（韩明 B-P0-1 / 2026-05-24）：订单流水 + 支付配置 + 回调
registerAdminOrdersRoutes(app, { requireAdmin, loadDb, mutateDb });
registerPaymentCallbackRoutes(app, { loadDb, mutateDb, requireNativeAuth });
// v1.4.32 韩明（NG 真支付对接）：微信支付 v3 真接入
// payment-callbacks.mjs 现在只注册 Apple IAP 和健康检查；微信同路径假验签 callback
// 已退役且不再注册，因此真微信 callback 由 payment-wechat.mjs 独占。
registerWechatPayRoutes(app, { loadDb, mutateDb, requireAuth });
// v1.4.33 林墨（NG 真支付对接）：支付宝 OpenAPI 真接入
// 支付宝同路径假验签 callback 同样已退役且不再注册；payment-alipay.mjs 独占。
registerAlipayRoutes(app, { loadDb, mutateDb, requireAuth });
// v1.4.9 陆衡 + 韩明：星辉商城 5 套套装（前端 /api/star-shop/* 入口）
registerStarShopRoutes(app, { requireAuth, loadDb, mutateDb });
// v1.4.26 许斌（iOS 合规 P0）：注册账号删除 API（App Store 强制 in-app 删除入口）
registerAccountRoutes(app, { requireAuth, mutateDb });
// v1.4.27 沈喆（NG P0 Bug 反馈模块）：用户端 /api/user/feedback + /api/user/feedback/me
registerUserFeedbackRoutes(app, { requireAuth, loadDb, mutateDb });
// v1.5.0 韩明+沈喆（NG 代理系统）：/api/agent/* + /api/invite/* + /api/wallet/*（v1.7.2 起 register-with-invite 已并入 /api/register）
registerAgentRoutes(app, { requireAuth, loadDb, mutateDb });
// v1.4.9 韩明：把 mintSetIntoInventory 暴露给 admin-extra 的 stub-auto-pay 'set' 分支
// （admin-extra import 星辉模块会产生循环依赖：admin-extra 已在 module 顶部被 index 导入）
// 用 globalThis 单向注入避免环。
globalThis._starShopMintSet = mintSetIntoInventory;
// v1.7.x NG（改名卡）：暴露 mintRenameCardIntoBag 给 stub-auto-pay / 微信 / 支付宝 'rename-card' 分支复用
globalThis._renameCardMint = mintRenameCardIntoBag;
// v1.8 NG（金币充值）：暴露 mintCoinsIntoUser 给 stub-auto-pay / 微信 / 支付宝 'coin-topup' 分支复用
globalThis._coinTopupMint = mintCoinsIntoUser;

// v1.4.26 许斌（iOS 合规 P0）：/privacy 与 /terms 必须返回真实静态 HTML 而非 SPA index.html。
// App Store reviewer 会真访问这俩 URL；若被 SPA fallback 吞掉就只看到空白 SPA → reject。
// express.static 已注册 .html 扩展自动匹配，但 clean URL（无 .html 后缀）需显式 sendFile。
app.get(['/privacy', '/privacy.html'], (req, res) => sendNoCacheFile(res, path.join(PUBLIC, 'privacy.html')));
app.get(['/terms', '/terms.html'], (req, res) => sendNoCacheFile(res, path.join(PUBLIC, 'terms.html')));

app.get(/^\/(?!api).*/, (req, res) => sendNoCacheFile(res, path.join(PUBLIC, 'index.html')));

app.use((err, req, res, next) => {
  const status = Number(err && err.status) || 500;
  const isClientError = status >= 400 && status < 500;
  if (!isClientError) {
    console.error('[server-error]', req?.method, req?.originalUrl || req?.url, err && (err.stack || err.message || err));
  }
  // v1.6.x 陆衡（Bug3 / 第27坑复发）：5xx 默认仍吞成通用文案（不泄露堆栈/内部错误）。
  // 业务级可读 5xx（如"今日额度已满"503 / "AI 请求超时"504 / "JSON 解析失败"502）
  // 须在 throw 时显式 Object.assign(err, { expose: true }) 才透传 err.message。
  const safeMessage = (isClientError || err?.expose === true) ? (err.message || '请求无效') : '服务器错误，请稍后重试';
  res.status(status).json({ error: safeMessage, ...(err && err.code ? { code: err.code } : {}), ...(err && err.cooldown ? { cooldown: err.cooldown } : {}) });
});
try {
  validateEnv();
} catch (err) {
  console.error('[启动失败] 生产环境配置不安全，已拒绝启动。');
  for (const item of err?.errors || []) console.error('[env-error]', item);
  process.exit(1);
}
app.listen(PORT, () => console.log(`Pet Paradise running: http://localhost:${PORT}`));
