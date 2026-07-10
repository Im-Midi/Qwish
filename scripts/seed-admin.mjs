import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import bcrypt from 'bcryptjs';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const DATA_DIR = process.env.PET_PARADISE_DATA_DIR || path.join(ROOT, 'server/data');
const DB_FILE = process.env.PET_PARADISE_DB_FILE || path.join(DATA_DIR, 'db.json');
const ADMIN_USERNAME = process.env.PET_PARADISE_ADMIN_USERNAME || 'admin';
const ADMIN_PASSWORD = process.env.PET_PARADISE_ADMIN_PASSWORD;
if (!ADMIN_PASSWORD || ADMIN_PASSWORD.length < 8) {
  console.error('[seed-admin] 必须提供 PET_PARADISE_ADMIN_PASSWORD 环境变量（长度 ≥ 8）。例如：\n  PET_PARADISE_ADMIN_PASSWORD=YourStrongPass npm run seed:admin');
  process.exit(1);
}

function defaultProfile() {
  return { age: 9, grade: 3, goal: '管理员测试账户', dailyTargetMinutes: 20, weakSubjects: [] };
}

async function readDb() {
  try {
    return JSON.parse(await readFile(DB_FILE, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return { users: [], nextUserId: 1, schools: [], nextSchoolId: 1, chatMessages: [], nextChatId: 1, audit: [] };
    throw err;
  }
}

async function saveDb(db) {
  await mkdir(path.dirname(DB_FILE), { recursive: true });
  const tmp = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, JSON.stringify(db, null, 2));
  await rename(tmp, DB_FILE);
}

async function main() {
  const db = await readDb();
  db.users ||= [];
  db.schools ||= [];
  db.chatMessages ||= [];
  db.audit ||= [];
  db.nextUserId ||= Math.max(0, ...db.users.map(u => Number(u.id) || 0)) + 1;
  db.nextSchoolId ||= Math.max(0, ...db.schools.map(s => Number(s.id) || 0)) + 1;
  db.nextChatId ||= Math.max(0, ...db.chatMessages.map(m => Number(m.id) || 0)) + 1;

  const now = new Date().toISOString();
  const existing = db.users.find(u => u.username === ADMIN_USERNAME);
  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
  if (existing) {
    existing.passwordHash = passwordHash;
    existing.role = 'admin';
    existing.disabled = false;
    existing.profile ||= defaultProfile();
    existing.learning ||= { totalAnswered: 0, correctAnswered: 0, streak: 0, bestStreak: 0, wrongBook: [], sessions: [] };
    existing.daily ||= { date: now.slice(0, 10), answered: 0, correct: 0, claimed: false };
    existing.pathProgress ||= {};
    existing.pokedex ||= {};
    existing.pokemon ||= [];
    existing.bag ||= [];
    existing.updatedAt = now;
    db.audit.push({ at: now, type: 'seed-admin-update', userId: existing.id, username: ADMIN_USERNAME });
  } else {
    const user = {
      id: db.nextUserId++,
      username: ADMIN_USERNAME,
      passwordHash,
      role: 'admin',
      profile: defaultProfile(),
      learning: { totalAnswered: 0, correctAnswered: 0, streak: 0, bestStreak: 0, wrongBook: [], sessions: [] },
      daily: { date: now.slice(0, 10), answered: 0, correct: 0, claimed: false },
      pathProgress: {},
      pokedex: {},
      openedStarterBall: false,
      pokemon: [],
      bag: [],
      schoolId: null,
      schoolRole: null,
      disabled: false,
      createdAt: now,
    };
    db.users.push(user);
    db.audit.push({ at: now, type: 'seed-admin-create', userId: user.id, username: ADMIN_USERNAME });
  }

  await saveDb(db);
  console.log(JSON.stringify({ ok: true, username: ADMIN_USERNAME, dbFile: DB_FILE }, null, 2));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
