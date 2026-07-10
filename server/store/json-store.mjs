// server/store/json-store.mjs
// JSON-file backed store. Extracted from server/index.mjs Week 1 refactor.
// Behaviour is identical to the original loadDb/saveDb pair -- no logic changes.
import { mkdir, readFile, rename, writeFile, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeUser } from './normalize.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DEFAULT_DATA_DIR = path.join(ROOT, 'server/data');

function resolveDataDir() {
  return process.env.PET_PARADISE_DATA_DIR || DEFAULT_DATA_DIR;
}

function resolveDbFile() {
  return process.env.PET_PARADISE_DB_FILE || path.join(resolveDataDir(), 'db.json');
}

export async function exists(file) {
  try { await access(file); return true; } catch { return false; }
}

export async function loadJson(file, fallback) {
  if (!(await exists(file))) return fallback;
  return JSON.parse(await readFile(file, 'utf8'));
}

export async function saveDb(db) {
  const DATA_DIR = resolveDataDir();
  const DB_FILE = resolveDbFile();
  await mkdir(DATA_DIR, { recursive: true });
  const tmp = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, JSON.stringify(db, null, 2));
  await rename(tmp, DB_FILE);
}

export async function loadDb() {
  const DB_FILE = resolveDbFile();
  const db = await loadJson(DB_FILE, null);
  if (db) {
    db.users = (db.users || []).map(normalizeUser);
    db.audit ||= [];
    db.schools ||= [];
    db.chatMessages ||= [];
    db.friendships ||= [];
    db.privateMessages ||= [];
    db.battleHistory ||= [];
    db.coopDungeonSessions ||= [];
    // NG v1.0 多角色扩展（韩明）：班级 + 教育局两张新表，school 加 principalUserId / bureauId。
    db.classes ||= [];
    db.educationBureaus ||= [];
    for (const s of db.schools) {
      if (s.principalUserId === undefined) s.principalUserId = null;
      if (s.bureauId === undefined) s.bureauId = null;
    }
    db.nextFriendshipId ||= (Math.max(0, ...db.friendships.map(x => x.id || 0)) + 1);
    db.nextPrivateMessageId ||= (Math.max(0, ...db.privateMessages.map(x => x.id || 0)) + 1);
    db.nextCoopDungeonSessionId ||= (Math.max(0, ...db.coopDungeonSessions.map(x => Number(String(x.id || '').replace(/^coop-/, '')) || 0)) + 1);
    db.nextSchoolId ||= (Math.max(0, ...db.schools.map(x => x.id || 0)) + 1);
    db.nextChatId ||= (Math.max(0, ...db.chatMessages.map(x => x.id || 0)) + 1);
    db.nextUserId ||= (Math.max(0, ...db.users.map(u => u.id || 0)) + 1);
    db.nextClassId ||= (Math.max(0, ...db.classes.map(x => Number(x.id) || 0)) + 1);
    db.nextBureauId ||= (Math.max(0, ...db.educationBureaus.map(x => Number(x.id) || 0)) + 1);
    return db;
  }
  const initial = {
    users: [], nextUserId: 1,
    schools: [], nextSchoolId: 1,
    chatMessages: [], nextChatId: 1,
    friendships: [], nextFriendshipId: 1,
    privateMessages: [], nextPrivateMessageId: 1,
    battleHistory: [],
    coopDungeonSessions: [], nextCoopDungeonSessionId: 1,
    classes: [], nextClassId: 1,
    educationBureaus: [], nextBureauId: 1,
    audit: [],
  };
  await saveDb(initial);
  return initial;
}
