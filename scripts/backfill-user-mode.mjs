// scripts/backfill-user-mode.mjs
// One-shot migration: backfill mode / parentalConsent / guardianUserIds / teacherUserId on every
// existing user in db.json. Run with:
//   node scripts/backfill-user-mode.mjs
// Env:
//   PET_PARADISE_DATA_DIR - override data directory (defaults to server/data)
//   PET_PARADISE_DB_FILE  - override absolute db.json path
//   PET_PARADISE_DRY_RUN  - '1' to print without writing
// All existing users become mode='casual'. The admin (id=1) is left structurally untouched
// except for the four new fields -- role/disabled are NOT modified.
// See docs/PRODUCT_DUAL_MODE_v1.md section 5.4 + Phase A.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = process.env.PET_PARADISE_DATA_DIR || path.join(ROOT, 'server/data');
const DB_FILE = process.env.PET_PARADISE_DB_FILE || path.join(DATA_DIR, 'db.json');
const DRY_RUN = process.env.PET_PARADISE_DRY_RUN === '1';

async function readDb() {
  try {
    return JSON.parse(await readFile(DB_FILE, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') {
      console.error(`[backfill-user-mode] db file not found: ${DB_FILE}`);
      process.exit(2);
    }
    throw err;
  }
}

async function saveDb(db) {
  await mkdir(path.dirname(DB_FILE), { recursive: true });
  const tmp = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, JSON.stringify(db, null, 2));
  await rename(tmp, DB_FILE);
}

function backfillUser(u) {
  const before = {
    mode: u.mode,
    parentalConsent: u.parentalConsent,
    guardianUserIds: u.guardianUserIds,
    teacherUserId: u.teacherUserId,
  };
  let changed = false;
  if (u.mode !== 'school' && u.mode !== 'casual') { u.mode = 'casual'; changed = true; }
  if (typeof u.parentalConsent !== 'boolean') { u.parentalConsent = false; changed = true; }
  if (!Array.isArray(u.guardianUserIds)) { u.guardianUserIds = []; changed = true; }
  if (u.teacherUserId === undefined) { u.teacherUserId = null; changed = true; }
  return { changed, before, after: { mode: u.mode, parentalConsent: u.parentalConsent, guardianUserIds: u.guardianUserIds, teacherUserId: u.teacherUserId } };
}

async function main() {
  const db = await readDb();
  db.users ||= [];
  db.audit ||= [];

  const now = new Date().toISOString();
  const summary = { total: db.users.length, touched: 0, skipped: 0, admin: 0, samples: [] };
  for (const user of db.users) {
    const result = backfillUser(user);
    if (Number(user.id) === 1) summary.admin++;
    if (result.changed) {
      summary.touched++;
      user.updatedAt = now;
      if (summary.samples.length < 5) summary.samples.push({ id: user.id, username: user.username, ...result });
    } else {
      summary.skipped++;
    }
  }

  if (summary.touched > 0) {
    db.audit.push({ at: now, type: 'migration.user.mode.v1', touched: summary.touched, skipped: summary.skipped });
  }

  if (DRY_RUN) {
    console.log(JSON.stringify({ ok: true, dryRun: true, dbFile: DB_FILE, ...summary }, null, 2));
    return;
  }

  await saveDb(db);
  console.log(JSON.stringify({ ok: true, dbFile: DB_FILE, ...summary }, null, 2));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
