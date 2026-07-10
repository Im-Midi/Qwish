// scripts/cleanup-pokemon-pets.mjs
//
// ⛔ v1.6.3 FROZEN BY NG（PM 决策 2026-05-28）⛔
// NG 转向：不再清洗 user.pokemon[] 旧 >120 ID，保留所有历史数据。
// 理由：未来 120 → 1025 原创资产补齐后，老 pokemonId=500 自动复活成 NG 的 #500 原创。
// 删了就回不来。
//
// 本脚本永久冻结，**严禁运行**。如果未来需要重新启用：
//   1. NG 必须明确再次拍板（推翻 2026-05-28 决策）
//   2. PM 必须 git tag 数据库快照后再跑
//   3. 删除本注释块并恢复原 doc
//
// === 原 v1.6.2 设计文档（仅作历史参考） ===
// 物理删除 user.pokemon[] 里 pokemonId > 120 的旧宝可梦实例，
// 并给被影响用户补发 1 个 poke-ball（精灵球 id=4），idempotent。
// 兼容 JSON + MySQL 双轨。

throw new Error('[FROZEN v1.6.3] cleanup-pokemon-pets.mjs 已被 NG 冻结。保留旧 pokemonId 数据等待 1025 资产复活。如确需运行请联系 PM 解冻。');

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS_DIR = path.join(ROOT, 'docs');
const ITEMS_FILE = path.join(ROOT, 'public', 'data', 'items.json');

// 加载 .env（pet-paradise 历史坑：dotenv 没加载是隐形大坑 → 显式 import）
try {
  const dotenv = await import('dotenv');
  dotenv.config({ path: path.join(ROOT, '.env') });
} catch { /* dotenv 可选 */ }

const APPLY = process.argv.includes('--apply') || process.env.RUN_MODE === 'apply';
// --inline-json 模式：跳过 store facade、直读/直写 db.json（绕过 server/index.mjs 启动副作用）
// 适用：sandbox 测试、最小依赖环境；生产环境（特别是 MySQL）应不带此 flag 走 store facade
const INLINE_JSON = process.argv.includes('--inline-json') || process.env.RUN_MODE_INLINE_JSON === '1';
const SPECIES_THRESHOLD = 120; // > 120 视为旧宝可梦
const STARTER_BALL_ITEM_ID = 4; // poke-ball（普通精灵球）
const STARTER_BALL_QTY = 1;
const CLEANED_FLAG = 'v162PokemonCleanedAt';

async function loadItemMeta() {
  const items = JSON.parse(await readFile(ITEMS_FILE, 'utf8'));
  const ball = items.find(i => Number(i.id) === STARTER_BALL_ITEM_ID);
  if (!ball) throw new Error(`未在 public/data/items.json 找到 itemId=${STARTER_BALL_ITEM_ID}（poke-ball）`);
  return ball;
}

// 走 store facade 同时支持 MySQL 和 JSON
async function loadStore() {
  const mod = await import(path.join(ROOT, 'server', 'store', 'index.mjs'));
  // 触发持久化 registerHydrator/registerPersister（v1.4 之后的标准模式）
  await import(path.join(ROOT, 'server', 'store', 'persistence', 'index.mjs')).catch(() => {});
  return mod;
}

// --inline-json 兜底：直读/直写 server/data/db.json，不 import 任何 server 模块
function inlineJsonStore() {
  const dbFile = process.env.PET_PARADISE_DB_FILE
    || path.join(process.env.PET_PARADISE_DATA_DIR || path.join(ROOT, 'server/data'), 'db.json');
  return {
    async loadDb() {
      const buf = await readFile(dbFile, 'utf8');
      return JSON.parse(buf);
    },
    async saveDb(db) {
      const tmp = `${dbFile}.${process.pid}.${Date.now()}.tmp`;
      await writeFile(tmp, JSON.stringify(db, null, 2));
      const { rename } = await import('node:fs/promises');
      await rename(tmp, dbFile);
    },
    async mutateDb(fn) {
      const db = await this.loadDb();
      await fn(db);
      await this.saveDb(db);
    },
  };
}

function ensureUserMeta(u) {
  if (!u.meta || typeof u.meta !== 'object') u.meta = {};
  return u.meta;
}

function planUser(u) {
  // 跳过已处理用户（idempotent 守护）
  if (ensureUserMeta(u)[CLEANED_FLAG]) {
    return { skip: true, reason: 'already-cleaned', cleanedAt: u.meta[CLEANED_FLAG] };
  }
  const pets = Array.isArray(u.pokemon) ? u.pokemon : [];
  const toRemove = [];
  const toKeep = [];
  for (const pet of pets) {
    const pid = Number(pet?.pokemonId);
    if (Number.isInteger(pid) && pid > SPECIES_THRESHOLD) {
      toRemove.push(pet);
    } else {
      toKeep.push(pet);
    }
  }
  if (toRemove.length === 0) {
    return { skip: true, reason: 'no-old-pokemon' };
  }
  return { skip: false, toRemove, toKeep, removedIds: toRemove.map(p => Number(p.pokemonId)) };
}

function addStarterBall(u, ball) {
  if (!Array.isArray(u.bag)) u.bag = [];
  // 沿用 index.mjs 已有的 bag merge 模式：先按 id 找，没有按 name 找
  let entry = u.bag.find(i => Number(i?.id) === Number(ball.id));
  if (!entry) entry = u.bag.find(i => i?.name === ball.name);
  if (entry) {
    entry.qty = Number(entry.qty || 0) + STARTER_BALL_QTY;
  } else {
    u.bag.push({
      id: ball.id,
      name: ball.name,
      displayName: ball.displayName,
      category: ball.category,
      cost: ball.cost,
      effect: ball.effect,
      sprite: ball.sprite,
      qty: STARTER_BALL_QTY,
    });
  }
}

function userLabel(u) {
  return u.username || u.email || u.phone || `#${u.id}`;
}

function fmtTable(rows) {
  const header = '| userId | username | 待删精灵数 | 待删 pokemonId 列表（前 10） |\n|---|---|---|---|';
  const body = rows.map(r =>
    `| ${r.id} | ${r.username} | ${r.removed} | [${r.ids.slice(0, 10).join(', ')}${r.ids.length > 10 ? ', ...' : ''}] |`
  ).join('\n');
  return `${header}\n${body}`;
}

async function writeReport(filename, content) {
  await mkdir(DOCS_DIR, { recursive: true });
  const file = path.join(DOCS_DIR, filename);
  await writeFile(file, content, 'utf8');
  return file;
}

async function main() {
  const dataStore = process.env.DATA_STORE === 'mysql' ? 'mysql' : 'json';
  console.log(`[cleanup-pokemon] 模式：${APPLY ? 'APPLY（真改）' : 'DRY-RUN（仅扫描）'}`);
  console.log(`[cleanup-pokemon] 后端：${dataStore}`);
  console.log(`[cleanup-pokemon] 旧宝可梦阈值：pokemonId > ${SPECIES_THRESHOLD}`);

  const ball = await loadItemMeta();
  console.log(`[cleanup-pokemon] 补发道具：itemId=${ball.id} (${ball.name} / ${ball.displayName}) ×${STARTER_BALL_QTY}`);

  const store = INLINE_JSON
    ? (console.log('[cleanup-pokemon] --inline-json 模式：直读 db.json，不走 store facade'), inlineJsonStore())
    : await loadStore();

  // 准备扫描结果容器（DRY-RUN 和 APPLY 都用同一份 plan）
  const plans = [];
  const skipped = [];

  // 用 mutateDb 走锁（即便 DRY-RUN 也走只读 path 内 load 一次）
  // APPLY: 在 mutateDb 内真改；DRY-RUN: 不在 mutateDb 内（避免 saveDb）
  if (APPLY) {
    await store.mutateDb(async (db) => {
      const users = Array.isArray(db.users) ? db.users : [];
      const nowIso = new Date().toISOString();
      for (const u of users) {
        const plan = planUser(u);
        if (plan.skip) { skipped.push({ id: u.id, username: userLabel(u), reason: plan.reason }); continue; }
        // 真改
        u.pokemon = plan.toKeep;
        if (u.pokemon.length && !u.pokemon.some(p => p.active)) u.pokemon[0].active = true;
        addStarterBall(u, ball);
        ensureUserMeta(u)[CLEANED_FLAG] = nowIso;
        plans.push({
          id: u.id,
          username: userLabel(u),
          removed: plan.toRemove.length,
          ids: plan.removedIds,
        });
      }
    });
  } else {
    const db = await store.loadDb();
    const users = Array.isArray(db.users) ? db.users : [];
    for (const u of users) {
      const plan = planUser(u);
      if (plan.skip) { skipped.push({ id: u.id, username: userLabel(u), reason: plan.reason }); continue; }
      plans.push({
        id: u.id,
        username: userLabel(u),
        removed: plan.toRemove.length,
        ids: plan.removedIds,
      });
    }
  }

  const totalUsers = plans.length + skipped.length;
  const totalRemoved = plans.reduce((s, p) => s + p.removed, 0);
  const totalBalls = plans.length * STARTER_BALL_QTY;

  console.log(`[cleanup-pokemon] 扫描用户总数：${totalUsers}`);
  console.log(`[cleanup-pokemon] 受影响用户：${plans.length}`);
  console.log(`[cleanup-pokemon] 待删/已删精灵实例：${totalRemoved}`);
  console.log(`[cleanup-pokemon] 待补/已补精灵球：${totalBalls}`);
  console.log(`[cleanup-pokemon] 跳过用户（已清洗 / 无旧宝可梦）：${skipped.length}`);

  const headLines = [
    `# V1.6.2 宝可梦数据清洗 ${APPLY ? 'APPLY 执行' : 'DRY-RUN'} 报告`,
    ``,
    `- 执行时间：${new Date().toISOString()}`,
    `- 模式：${APPLY ? 'APPLY（已真改）' : 'DRY-RUN（仅扫描）'}`,
    `- 后端：${dataStore}`,
    `- 旧宝可梦识别规则：\`pokemonId > ${SPECIES_THRESHOLD}\` 一律视为旧宝可梦（NG 原创精灵池 1-${SPECIES_THRESHOLD}）`,
    `- 补发道具：itemId=${ball.id}（\`${ball.name}\` / ${ball.displayName}） × ${STARTER_BALL_QTY} / 用户`,
    `- 幂等守卫字段：\`user.meta.${CLEANED_FLAG}\`（已存在则跳过，不重复补球）`,
    ``,
    `## 汇总`,
    ``,
    `- 扫描用户总数：${totalUsers}`,
    `- 受影响用户数：${plans.length}`,
    `- ${APPLY ? '已删' : '待删'}精灵实例数：${totalRemoved}`,
    `- ${APPLY ? '已补' : '待补'}发精灵球数：${totalBalls}（每用户 ${STARTER_BALL_QTY} 个）`,
    `- 精灵球 itemId：${ball.id}（${ball.displayName}）`,
    `- 跳过用户数：${skipped.length}`,
    ``,
  ];

  let body;
  if (plans.length === 0) {
    body = ['## 受影响用户清单', '', `_${totalUsers === 0 ? '当前后端用户表为空，无需清洗（PASS）。' : '所有用户均无旧宝可梦或已被清洗过，无需操作。'}_ `, ''].join('\n');
  } else {
    body = ['## 受影响用户清单', '', fmtTable(plans), ''].join('\n');
  }

  let skipBody = '';
  if (skipped.length) {
    const head = '| userId | username | 跳过原因 |\n|---|---|---|';
    const rows = skipped.slice(0, 100).map(s => `| ${s.id} | ${s.username} | ${s.reason} |`).join('\n');
    const tail = skipped.length > 100 ? `\n_…另有 ${skipped.length - 100} 条跳过，未列出_\n` : '';
    skipBody = `\n## 跳过用户清单（前 100）\n\n${head}\n${rows}\n${tail}`;
  }

  const footer = APPLY
    ? `\n## 执行说明\n\n本次为 APPLY 模式，数据已落库。\n\n- JSON 模式：写入 \`server/data/db.json\`（原子 rename）。\n- MySQL 模式：走 \`saveMysqlDb\` 的 user_pokemon / user_inventory_items 重对账（reconcileUserPokemon / reconcileUserInventory）。\n- 已处理用户打标 \`user.meta.${CLEANED_FLAG}\` = ISO 时间戳。\n`
    : `\n## 下一步\n\n本次仅 DRY-RUN，未修改任何数据。\n\n- NG 看完上表确认无误后，执行真改：\n\n\`\`\`\n# JSON 模式（默认）\nnpm run cleanup:pokemon:apply\n\n# MySQL 模式（生产环境）\nDATA_STORE=mysql npm run cleanup:pokemon:apply\n\`\`\`\n\n- 真改报告会写到 \`docs/V1_6_2_POKEMON_CLEANUP_APPLY_REPORT.md\`。\n- 已处理用户会打 \`user.meta.${CLEANED_FLAG}\` 时间戳标志，重复跑不会再补球（幂等）。\n`;

  const report = headLines.join('\n') + '\n' + body + skipBody + footer;

  const filename = APPLY ? 'V1_6_2_POKEMON_CLEANUP_APPLY_REPORT.md' : 'V1_6_2_POKEMON_CLEANUP_DRYRUN.md';
  const out = await writeReport(filename, report);
  console.log(`[cleanup-pokemon] 报告：${out}`);
  console.log(`[cleanup-pokemon] DONE`);
}

main().catch(err => {
  console.error('[cleanup-pokemon] FAILED:', err);
  process.exit(1);
});
