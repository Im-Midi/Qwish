#!/usr/bin/env node
import crypto from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import { access, cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_SLICES = [
  ['questionBank', 'question-bank'],
  ['learningPaths', 'learning-paths'],
  ['prompts', 'prompts'],
  ['creatures', 'creatures.json'],
  ['creatureMoves', 'creature-moves.json'],
  ['starShopSets', 'star-shop-sets.json'],
];

function usage() {
  return `Usage: node scripts/backup-daily.mjs [options]

Creates an operational daily backup for db.json and the static data slices needed
to restore a running Qwish instance. This is for daily cron/Task Scheduler jobs;
prelaunch release rollback still uses scripts/prepare-release-rollback.mjs.

Options:
  --backup-root <dir>       Backup root (default: $PET_PARADISE_DAILY_BACKUP_ROOT or /tmp/pet-paradise-daily-backups)
  --db <file>               db.json path (default: $PET_PARADISE_DB_FILE or server/data/db.json)
  --retention-days <n>      Delete daily-* backups older than n days (default: 30)
  --keep-min <n>            Always keep at least n newest backups (default: 3)
  --dry-run                 Validate and print planned paths without writing
  --json                    Print JSON output
  --help                    Show this help

Examples:
  npm run backup:daily -- --backup-root /var/backups/pet-paradise/daily
  npm run backup:daily -- --backup-root D:\\pet-paradise-backups\\daily --json
`;
}

function parseArgs(argv) {
  const args = {
    backupRoot: process.env.PET_PARADISE_DAILY_BACKUP_ROOT || path.join(os.tmpdir(), 'pet-paradise-daily-backups'),
    dbFile: process.env.PET_PARADISE_DB_FILE || path.join(ROOT, 'server/data/db.json'),
    retentionDays: Number(process.env.PET_PARADISE_DAILY_BACKUP_RETENTION_DAYS || 30),
    keepMin: Number(process.env.PET_PARADISE_DAILY_BACKUP_KEEP_MIN || 3),
    dryRun: false,
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--backup-root') args.backupRoot = argv[++i];
    else if (arg === '--db') args.dbFile = argv[++i];
    else if (arg === '--retention-days') args.retentionDays = Number(argv[++i]);
    else if (arg === '--keep-min') args.keepMin = Number(argv[++i]);
    else if (arg === '--dry-run') args.dryRun = true;
    else if (arg === '--json') args.json = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }

  if (!args.backupRoot || String(args.backupRoot).startsWith('-')) throw new Error('--backup-root requires a value');
  if (!args.dbFile || String(args.dbFile).startsWith('-')) throw new Error('--db requires a value');
  if (!Number.isInteger(args.retentionDays) || args.retentionDays < 1) throw new Error('--retention-days must be an integer >= 1');
  if (!Number.isInteger(args.keepMin) || args.keepMin < 0) throw new Error('--keep-min must be an integer >= 0');
  args.backupRoot = path.resolve(ROOT, args.backupRoot);
  args.dbFile = path.resolve(ROOT, args.dbFile);
  return args;
}

async function pathExists(file) {
  try {
    await access(file, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function sha256File(file) {
  const hash = crypto.createHash('sha256');
  hash.update(await readFile(file));
  return hash.digest('hex');
}

async function validateDb(dbFile) {
  const raw = await readFile(dbFile, 'utf8');
  const db = JSON.parse(raw);
  return {
    bytes: Buffer.byteLength(raw),
    users: Array.isArray(db.users) ? db.users.length : 0,
    audit: Array.isArray(db.audit) ? db.audit.length : 0,
    clientErrors: Array.isArray(db.clientErrors) ? db.clientErrors.length : 0,
    keys: Object.keys(db).length,
  };
}

function stampFor(date = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    '-',
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join('');
}

async function copyIfExists(src, dest) {
  if (!(await pathExists(src))) return false;
  await cp(src, dest, { recursive: true, dereference: false, errorOnExist: false });
  return true;
}

async function collectDailyBackups(root) {
  if (!(await pathExists(root))) return [];
  const entries = await readdir(root, { withFileTypes: true });
  const backups = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith('daily-')) continue;
    const dir = path.join(root, entry.name);
    const manifest = path.join(dir, 'backup-manifest.json');
    let createdAt = 0;
    if (await pathExists(manifest)) {
      try {
        const parsed = JSON.parse(await readFile(manifest, 'utf8'));
        createdAt = new Date(parsed.createdAt || 0).getTime();
      } catch {}
    }
    if (!Number.isFinite(createdAt) || createdAt <= 0) createdAt = (await stat(dir)).mtimeMs;
    backups.push({ name: entry.name, dir, createdAt });
  }
  return backups.sort((a, b) => b.createdAt - a.createdAt);
}

async function pruneOldBackups(args, now = Date.now()) {
  const backups = await collectDailyBackups(args.backupRoot);
  const cutoff = now - args.retentionDays * 24 * 3600 * 1000;
  const keep = new Set(backups.slice(0, args.keepMin).map(b => b.dir));
  const pruned = [];
  for (const backup of backups) {
    if (keep.has(backup.dir)) continue;
    if (backup.createdAt >= cutoff) continue;
    if (!args.dryRun) await rm(backup.dir, { recursive: true, force: true });
    pruned.push(backup.dir);
  }
  return pruned;
}

export async function createDailyBackup(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  const dbInfo = await validateDb(args.dbFile);
  const backupDir = path.join(args.backupRoot, `daily-${stampFor()}`);
  const planned = {
    backupDir,
    dbCopy: path.join(backupDir, 'db.json'),
    manifest: path.join(backupDir, 'backup-manifest.json'),
    latest: path.join(args.backupRoot, 'latest-daily-backup.json'),
  };

  if (args.dryRun) {
    const pruned = await pruneOldBackups(args);
    return { ok: true, dryRun: true, backup: { ...planned, db: dbInfo }, retention: { pruned } };
  }

  if (await pathExists(backupDir)) throw new Error(`Backup directory already exists: ${backupDir}`);
  await mkdir(backupDir, { recursive: true });
  try {
    await cp(args.dbFile, planned.dbCopy, { errorOnExist: true, force: false });
    const dataDir = path.dirname(args.dbFile);
    const included = {};
    for (const [key, rel] of DATA_SLICES) {
      included[key] = await copyIfExists(path.join(dataDir, rel), path.join(backupDir, rel));
    }
    const dbSha256 = await sha256File(planned.dbCopy);
    await validateDb(planned.dbCopy);
    const manifest = {
      kind: 'pet-paradise-daily-backup',
      createdAt: new Date().toISOString(),
      repository: ROOT,
      sourceDbFile: args.dbFile,
      backupDir,
      db: { ...dbInfo, sha256: dbSha256, file: 'db.json' },
      included,
      retention: {
        retentionDays: args.retentionDays,
        keepMin: args.keepMin,
      },
    };
    await writeFile(planned.manifest, `${JSON.stringify(manifest, null, 2)}\n`);
    await writeFile(planned.latest, `${JSON.stringify({
      createdAt: manifest.createdAt,
      backupDir,
      manifest: planned.manifest,
      dbSha256,
    }, null, 2)}\n`);
    const pruned = await pruneOldBackups(args);
    return {
      ok: true,
      dryRun: false,
      backup: { ...planned, db: manifest.db, included: manifest.included },
      retention: { retentionDays: args.retentionDays, keepMin: args.keepMin, pruned },
    };
  } catch (err) {
    await rm(backupDir, { recursive: true, force: true });
    throw err;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const result = await createDailyBackup();
    if (result.help) {
      console.log(result.help);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(`[OK] daily backup ready: ${result.backup.backupDir}`);
      console.log(`[OK] db.json sha256=${result.backup.db.sha256 || '(dry-run)'}`);
      console.log(`[OK] latest pointer: ${result.backup.latest}`);
      console.log(`[OK] pruned old backups: ${result.retention.pruned.length}`);
    }
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[backup-daily] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
