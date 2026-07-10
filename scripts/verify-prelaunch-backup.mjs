#!/usr/bin/env node
import crypto from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import { access, cp, mkdir, readFile, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REQUIRED_INCLUDES = [
  ['questionBank', 'question-bank'],
  ['learningPaths', 'learning-paths'],
  ['prompts', 'prompts'],
  ['creatures', 'creatures.json'],
  ['creatureMoves', 'creature-moves.json'],
  ['starShopSets', 'star-shop-sets.json'],
];

function usage() {
  return `Usage: node scripts/verify-prelaunch-backup.mjs [options]

Verifies the latest prelaunch cold backup and performs a temporary restore rehearsal
without touching the live server/data/db.json.

Options:
  --latest <file>            latest-prelaunch-backup.json path
  --backup-dir <dir>         verify a specific backup directory instead of a latest pointer
  --restore-root <dir>       temp restore parent (default: OS tmp dir)
  --keep-restore             keep the rehearsed restore directory for inspection
  --allow-missing-includes   do not fail when required data slices are absent
  --allow-dirty-manifest     do not fail when manifest dirtyEntryCount is nonzero
  --json                     print JSON output
  --help                     show this help

Examples:
  npm run backup:verify -- --latest /var/backups/pet-paradise/prelaunch/latest-prelaunch-backup.json
  npm run backup:verify -- --backup-dir /var/backups/pet-paradise/prelaunch/prelaunch-YYYYMMDD-HHMMSS-abcdef0 --json
`;
}

function parseArgs(argv) {
  const args = {
    latest: process.env.PET_PARADISE_LATEST_BACKUP || '',
    backupDir: '',
    restoreRoot: process.env.PET_PARADISE_RESTORE_VERIFY_ROOT || os.tmpdir(),
    keepRestore: false,
    allowMissingIncludes: false,
    allowDirtyManifest: false,
    json: false,
    help: false,
  };
  const defaultRoot = process.env.PET_PARADISE_BACKUP_ROOT || path.join(os.tmpdir(), 'pet-paradise-prelaunch-backups');
  if (!args.latest) args.latest = path.join(defaultRoot, 'latest-prelaunch-backup.json');

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--latest') args.latest = argv[++i];
    else if (arg === '--backup-dir') args.backupDir = argv[++i];
    else if (arg === '--restore-root') args.restoreRoot = argv[++i];
    else if (arg === '--keep-restore') args.keepRestore = true;
    else if (arg === '--allow-missing-includes') args.allowMissingIncludes = true;
    else if (arg === '--allow-dirty-manifest') args.allowDirtyManifest = true;
    else if (arg === '--json') args.json = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }

  if (args.backupDir && String(args.backupDir).startsWith('-')) throw new Error('--backup-dir requires a value');
  if (args.latest && String(args.latest).startsWith('-')) throw new Error('--latest requires a value');
  if (!args.backupDir && !args.latest) throw new Error('Provide --latest or --backup-dir');
  if (!args.restoreRoot || String(args.restoreRoot).startsWith('-')) throw new Error('--restore-root requires a value');

  args.latest = args.latest ? path.resolve(ROOT, args.latest) : '';
  args.backupDir = args.backupDir ? path.resolve(ROOT, args.backupDir) : '';
  args.restoreRoot = path.resolve(ROOT, args.restoreRoot);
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

async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'));
}

async function ensureFileOrDir(file, label) {
  if (!(await pathExists(file))) throw new Error(`${label} missing: ${file}`);
  return stat(file);
}

async function copyIfExists(src, dest) {
  if (!(await pathExists(src))) return false;
  await cp(src, dest, { recursive: true, dereference: false, errorOnExist: false });
  return true;
}

function countDb(db) {
  return {
    users: Array.isArray(db.users) ? db.users.length : 0,
    audit: Array.isArray(db.audit) ? db.audit.length : 0,
    clientErrors: Array.isArray(db.clientErrors) ? db.clientErrors.length : 0,
    keys: Object.keys(db).length,
  };
}

async function resolveBackup(args) {
  if (args.backupDir) {
    const backupDir = args.backupDir;
    return {
      latest: null,
      backupDir,
      manifestPath: path.join(backupDir, 'backup-manifest.json'),
      restoreNotesPath: path.join(backupDir, 'ROLLBACK_RESTORE.md'),
    };
  }

  await ensureFileOrDir(args.latest, 'latest pointer');
  const latest = await readJson(args.latest);
  if (!latest.backupDir) throw new Error(`latest pointer does not contain backupDir: ${args.latest}`);
  if (!latest.manifest) throw new Error(`latest pointer does not contain manifest: ${args.latest}`);
  return {
    latest,
    backupDir: path.resolve(ROOT, latest.backupDir),
    manifestPath: path.resolve(ROOT, latest.manifest),
    restoreNotesPath: latest.restoreNotes ? path.resolve(ROOT, latest.restoreNotes) : '',
  };
}

async function verifyPrelaunchBackup(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  const resolved = await resolveBackup(args);
  await ensureFileOrDir(resolved.backupDir, 'backup directory');
  await ensureFileOrDir(resolved.manifestPath, 'backup manifest');
  if (resolved.restoreNotesPath) await ensureFileOrDir(resolved.restoreNotesPath, 'restore notes');

  const manifest = await readJson(resolved.manifestPath);
  if (manifest.kind !== 'pet-paradise-prelaunch-cold-backup') {
    throw new Error(`Unexpected manifest kind: ${manifest.kind || '(missing)'}`);
  }
  if (manifest.backupDir && path.resolve(ROOT, manifest.backupDir) !== resolved.backupDir) {
    throw new Error(`Manifest backupDir does not match verified directory: ${manifest.backupDir}`);
  }
  if (manifest.dirtyEntryCount !== 0 && !args.allowDirtyManifest) {
    throw new Error(`Backup was created from a dirty worktree: dirtyEntryCount=${manifest.dirtyEntryCount}`);
  }

  const dbFile = path.join(resolved.backupDir, 'db.json');
  await ensureFileOrDir(dbFile, 'backup db.json');
  const dbSha256 = await sha256File(dbFile);
  if (manifest.db?.sha256 && manifest.db.sha256 !== dbSha256) {
    throw new Error(`db.json sha256 mismatch: manifest=${manifest.db.sha256} actual=${dbSha256}`);
  }
  if (resolved.latest?.dbSha256 && resolved.latest.dbSha256 !== dbSha256) {
    throw new Error(`latest dbSha256 mismatch: latest=${resolved.latest.dbSha256} actual=${dbSha256}`);
  }
  const db = await readJson(dbFile);

  const includeStatus = {};
  const includeErrors = [];
  for (const [key, rel] of REQUIRED_INCLUDES) {
    const included = manifest.included?.[key] === true;
    const exists = await pathExists(path.join(resolved.backupDir, rel));
    includeStatus[key] = { included, exists, path: path.join(resolved.backupDir, rel) };
    if ((!included || !exists) && !args.allowMissingIncludes) {
      includeErrors.push(`${key}:${included ? 'missing file' : 'manifest false'}`);
    }
  }
  if (includeErrors.length) throw new Error(`Required backup slices missing: ${includeErrors.join(', ')}`);

  await mkdir(args.restoreRoot, { recursive: true });
  const restoreDir = path.join(args.restoreRoot, `pet-paradise-restore-verify-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  await mkdir(restoreDir, { recursive: true });
  let restoreRemoved = false;
  try {
    await cp(dbFile, path.join(restoreDir, 'db.json'), { errorOnExist: true, force: false });
    for (const [, rel] of REQUIRED_INCLUDES) {
      await copyIfExists(path.join(resolved.backupDir, rel), path.join(restoreDir, rel));
    }
    const restoredSha256 = await sha256File(path.join(restoreDir, 'db.json'));
    if (restoredSha256 !== dbSha256) throw new Error(`restored db.json sha256 mismatch: ${restoredSha256}`);
    const restoredDb = await readJson(path.join(restoreDir, 'db.json'));
    const result = {
      ok: true,
      latest: args.backupDir ? null : args.latest,
      backupDir: resolved.backupDir,
      manifest: resolved.manifestPath,
      restoreNotes: resolved.restoreNotesPath || null,
      commit: manifest.commit || resolved.latest?.commit || null,
      tag: manifest.tag?.tag || resolved.latest?.tag || null,
      dirtyEntryCount: manifest.dirtyEntryCount,
      db: {
        sha256: dbSha256,
        bytes: (await stat(dbFile)).size,
        ...countDb(db),
      },
      restored: {
        rehearsed: true,
        restoreDir,
        dbSha256: restoredSha256,
        ...countDb(restoredDb),
      },
      includes: includeStatus,
      restoreRemoved,
    };
    if (!args.keepRestore) {
      await rm(restoreDir, { recursive: true, force: true });
      result.restoreRemoved = true;
    }
    return result;
  } catch (err) {
    if (!args.keepRestore) await rm(restoreDir, { recursive: true, force: true });
    throw err;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const result = await verifyPrelaunchBackup();
    if (result.help) {
      console.log(result.help);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(`[OK] backup verified: ${result.backupDir}`);
      console.log(`[OK] db.json sha256=${result.db.sha256} users=${result.db.users} audit=${result.db.audit}`);
      console.log(`[OK] restore rehearsal ${result.restoreRemoved ? 'completed and removed' : `kept at ${result.restored.restoreDir}`}`);
    }
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[backup-verify] ${err?.message || err}`);
    }
    process.exit(1);
  }
}

export { verifyPrelaunchBackup };
