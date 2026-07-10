#!/usr/bin/env node
import crypto from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import { access, cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyPrelaunchBackup } from './verify-prelaunch-backup.mjs';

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
  return `Usage: node scripts/mirror-external-backup.mjs [options]

Copies the latest prelaunch cold backup to at least two external destinations,
rewrites each destination's manifest/latest pointer so it is independently
verifiable, then writes an evidence JSON file for launch checklist item #6.

Options:
  --latest <file>        Source latest-prelaunch-backup.json (default: $PET_PARADISE_LATEST_BACKUP or /tmp/pet-paradise-prelaunch-backups/latest-prelaunch-backup.json)
  --dest <dir>           External destination root. Repeat at least twice.
  --evidence <file>      Write evidence JSON to this file.
  --restore-root <dir>   Temp restore parent for destination verification (default: OS tmp dir)
  --min-dests <n>        Minimum destination count (default: 2)
  --replace              Replace an existing mirrored backup directory at the destination.
  --dry-run              Validate source and print/capture planned destinations without copying.
  --json                 Print JSON output.
  --help                 Show this help.

Examples:
  npm run backup:mirror-external -- \\
    --latest /var/backups/pet-paradise/prelaunch/latest-prelaunch-backup.json \\
    --dest /Volumes/QwishBackup/prelaunch \\
    --dest /Users/ng/CloudDrive/QwishBackup/prelaunch \\
    --evidence docs/prelaunch/external-backup-evidence-$(date +%F).json \\
    --json
`;
}

function parseArgs(argv) {
  const defaultRoot = process.env.PET_PARADISE_BACKUP_ROOT || path.join(os.tmpdir(), 'pet-paradise-prelaunch-backups');
  const args = {
    latest: process.env.PET_PARADISE_LATEST_BACKUP || path.join(defaultRoot, 'latest-prelaunch-backup.json'),
    destinations: [],
    evidence: '',
    restoreRoot: process.env.PET_PARADISE_RESTORE_VERIFY_ROOT || os.tmpdir(),
    minDests: 2,
    replace: false,
    dryRun: false,
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--latest') args.latest = argv[++i];
    else if (arg === '--dest') args.destinations.push(argv[++i]);
    else if (arg === '--evidence') args.evidence = argv[++i];
    else if (arg === '--restore-root') args.restoreRoot = argv[++i];
    else if (arg === '--min-dests') args.minDests = Number(argv[++i]);
    else if (arg === '--replace') args.replace = true;
    else if (arg === '--dry-run') args.dryRun = true;
    else if (arg === '--json') args.json = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }

  if (args.help) return args;

  if (!args.latest || String(args.latest).startsWith('-')) throw new Error('--latest requires a value');
  if (!Number.isInteger(args.minDests) || args.minDests < 1) throw new Error('--min-dests must be an integer >= 1');
  if (!args.restoreRoot || String(args.restoreRoot).startsWith('-')) throw new Error('--restore-root requires a value');
  for (const dest of args.destinations) {
    if (!dest || String(dest).startsWith('-')) throw new Error('--dest requires a value');
  }
  if (args.destinations.length < args.minDests) {
    throw new Error(`At least ${args.minDests} --dest values are required; got ${args.destinations.length}`);
  }

  args.latest = path.resolve(ROOT, args.latest);
  args.destinations = args.destinations.map(d => path.resolve(ROOT, d));
  args.evidence = args.evidence ? path.resolve(ROOT, args.evidence) : '';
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

async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'));
}

async function sha256File(file) {
  const hash = crypto.createHash('sha256');
  hash.update(await readFile(file));
  return hash.digest('hex');
}

function countDb(db) {
  return {
    users: Array.isArray(db.users) ? db.users.length : 0,
    audit: Array.isArray(db.audit) ? db.audit.length : 0,
    clientErrors: Array.isArray(db.clientErrors) ? db.clientErrors.length : 0,
    keys: Object.keys(db).length,
  };
}

async function ensureFileOrDir(file, label) {
  if (!(await pathExists(file))) throw new Error(`${label} missing: ${file}`);
  return stat(file);
}

async function loadSource(latestPath) {
  await ensureFileOrDir(latestPath, 'source latest pointer');
  const latest = await readJson(latestPath);
  if (!latest.backupDir) throw new Error(`latest pointer does not contain backupDir: ${latestPath}`);
  if (!latest.manifest) throw new Error(`latest pointer does not contain manifest: ${latestPath}`);

  const backupDir = path.resolve(ROOT, latest.backupDir);
  const manifestPath = path.resolve(ROOT, latest.manifest);
  await ensureFileOrDir(backupDir, 'source backup directory');
  await ensureFileOrDir(manifestPath, 'source backup manifest');
  if (latest.restoreNotes) await ensureFileOrDir(path.resolve(ROOT, latest.restoreNotes), 'source restore notes');

  const manifest = await readJson(manifestPath);
  if (manifest.kind !== 'pet-paradise-prelaunch-cold-backup') {
    throw new Error(`Unexpected source manifest kind: ${manifest.kind || '(missing)'}`);
  }
  if (manifest.dirtyEntryCount !== 0) {
    throw new Error(`Source backup was created from a dirty worktree: dirtyEntryCount=${manifest.dirtyEntryCount}`);
  }

  const dbFile = path.join(backupDir, 'db.json');
  await ensureFileOrDir(dbFile, 'source backup db.json');
  const dbSha256 = await sha256File(dbFile);
  if (manifest.db?.sha256 && manifest.db.sha256 !== dbSha256) {
    throw new Error(`source db.json sha256 mismatch: manifest=${manifest.db.sha256} actual=${dbSha256}`);
  }
  if (latest.dbSha256 && latest.dbSha256 !== dbSha256) {
    throw new Error(`source latest dbSha256 mismatch: latest=${latest.dbSha256} actual=${dbSha256}`);
  }

  const included = {};
  const missing = [];
  for (const [key, rel] of REQUIRED_INCLUDES) {
    const exists = await pathExists(path.join(backupDir, rel));
    included[key] = exists && manifest.included?.[key] === true;
    if (!included[key]) missing.push(key);
  }
  if (missing.length) throw new Error(`source backup is missing required slices: ${missing.join(', ')}`);

  const db = await readJson(dbFile);
  return {
    latestPath,
    latest,
    backupDir,
    manifestPath,
    restoreNotesPath: latest.restoreNotes ? path.resolve(ROOT, latest.restoreNotes) : '',
    manifest,
    backupName: path.basename(backupDir),
    db: {
      sha256: dbSha256,
      bytes: (await stat(dbFile)).size,
      ...countDb(db),
    },
    included,
  };
}

function samePath(a, b) {
  return path.resolve(a) === path.resolve(b);
}

async function writeMirrorRestoreNotes(file, source, targetBackupDir) {
  const sourceDbFile = source.manifest.sourceDbFile || path.join(ROOT, 'server/data/db.json');
  const tagName = source.manifest.tag?.tag || source.latest.tag || 'v1.0-rollback';
  const lines = [
    '# Qwish External Backup Mirror Restore',
    '',
    `Mirrored at: ${new Date().toISOString()}`,
    `Source backup: ${source.backupDir}`,
    `Mirror backup: ${targetBackupDir}`,
    `Git tag: ${tagName}`,
    `Commit: ${source.manifest.commit || source.latest.commit || '-'}`,
    `db.json sha256: ${source.db.sha256}`,
    '',
    '## Restore',
    '',
    '```bash',
    'sudo systemctl stop pet-paradise',
    `git checkout ${tagName}`,
    `cp "${path.join(targetBackupDir, 'db.json')}" "${sourceDbFile}"`,
    `node -e "JSON.parse(require('fs').readFileSync('${sourceDbFile.replace(/'/g, "'\\''")}','utf8')); console.log('db.json ok')"`,
    'sudo systemctl start pet-paradise',
    'npm run healthcheck -- --url http://127.0.0.1:5177/api/health',
    '```',
    '',
  ];
  await writeFile(file, `${lines.join('\n')}\n`);
}

async function mirrorOneDestination({ source, destRoot, args, mirroredAt }) {
  const backupDir = path.join(destRoot, source.backupName);
  const manifestPath = path.join(backupDir, 'backup-manifest.json');
  const restoreNotesPath = path.join(backupDir, 'MIRROR_RESTORE.md');
  const latestPath = path.join(destRoot, 'latest-prelaunch-backup.json');

  if (samePath(destRoot, source.backupDir) || samePath(backupDir, source.backupDir)) {
    throw new Error(`destination cannot be the source backup directory: ${destRoot}`);
  }
  if (args.dryRun) {
    return {
      ok: true,
      dryRun: true,
      destinationRoot: destRoot,
      backupDir,
      manifest: manifestPath,
      latest: latestPath,
      dbSha256: source.db.sha256,
      verified: false,
    };
  }

  if (await pathExists(backupDir)) {
    if (!args.replace) throw new Error(`destination backup already exists; pass --replace to overwrite: ${backupDir}`);
    await rm(backupDir, { recursive: true, force: true });
  }
  await mkdir(destRoot, { recursive: true });
  await cp(source.backupDir, backupDir, { recursive: true, dereference: false, errorOnExist: true, force: false });

  const mirrorManifest = await readJson(manifestPath);
  const originalBackupDir = mirrorManifest.backupDir || source.backupDir;
  mirrorManifest.sourceBackupDir = originalBackupDir;
  mirrorManifest.backupDir = backupDir;
  mirrorManifest.mirror = {
    mirroredAt,
    sourceLatest: source.latestPath,
    sourceBackupDir: source.backupDir,
    destinationRoot: destRoot,
  };
  mirrorManifest.restore = {
    ...(mirrorManifest.restore || {}),
    copyDb: `cp "${path.join(backupDir, 'db.json')}" "${source.manifest.sourceDbFile || path.join(ROOT, 'server/data/db.json')}"`,
  };
  await writeFile(manifestPath, `${JSON.stringify(mirrorManifest, null, 2)}\n`);
  await writeMirrorRestoreNotes(restoreNotesPath, source, backupDir);
  await writeFile(latestPath, `${JSON.stringify({
    createdAt: source.latest.createdAt || source.manifest.createdAt || mirroredAt,
    mirroredAt,
    backupDir,
    manifest: manifestPath,
    restoreNotes: restoreNotesPath,
    commit: source.manifest.commit || source.latest.commit || null,
    tag: source.manifest.tag?.tag || source.latest.tag || null,
    dbSha256: source.db.sha256,
    sourceLatest: source.latestPath,
    sourceBackupDir: source.backupDir,
  }, null, 2)}\n`);

  const verified = await verifyPrelaunchBackup([
    '--backup-dir', backupDir,
    '--restore-root', args.restoreRoot,
    '--json',
  ]);
  return {
    ok: true,
    dryRun: false,
    destinationRoot: destRoot,
    backupDir,
    manifest: manifestPath,
    latest: latestPath,
    restoreNotes: restoreNotesPath,
    dbSha256: verified.db.sha256,
    verified: verified.ok === true && verified.restoreRemoved === true,
    restored: verified.restored,
  };
}

export async function mirrorExternalBackup(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  const mirroredAt = new Date().toISOString();
  const source = await loadSource(args.latest);
  const destinations = [];
  for (const destRoot of args.destinations) {
    destinations.push(await mirrorOneDestination({ source, destRoot, args, mirroredAt }));
  }

  const result = {
    ok: destinations.every(d => d.ok && (args.dryRun || d.verified)),
    dryRun: args.dryRun,
    mirroredAt,
    source: {
      latest: source.latestPath,
      backupDir: source.backupDir,
      manifest: source.manifestPath,
      restoreNotes: source.restoreNotesPath || null,
      commit: source.manifest.commit || source.latest.commit || null,
      tag: source.manifest.tag?.tag || source.latest.tag || null,
      dirtyEntryCount: source.manifest.dirtyEntryCount,
      db: source.db,
      included: source.included,
    },
    destinations,
    checklist: {
      item: 6,
      satisfiedByThisEvidence: !args.dryRun && destinations.length >= args.minDests && destinations.every(d => d.verified),
      requiredDestinations: args.minDests,
      actualDestinations: destinations.length,
    },
  };

  if (args.evidence) {
    await mkdir(path.dirname(args.evidence), { recursive: true });
    await writeFile(args.evidence, `${JSON.stringify(result, null, 2)}\n`);
    result.evidence = args.evidence;
  }
  return result;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const result = await mirrorExternalBackup();
    if (result.help) {
      console.log(result.help);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(`[${result.ok ? 'OK' : 'FAIL'}] mirrored source backup: ${result.source.backupDir}`);
      console.log(`[OK] db.json sha256=${result.source.db.sha256}`);
      for (const dest of result.destinations) {
        console.log(`[${dest.verified || result.dryRun ? 'OK' : 'FAIL'}] ${dest.destinationRoot} -> ${dest.backupDir}`);
      }
      if (result.evidence) console.log(`[OK] evidence: ${result.evidence}`);
    }
    if (!result.help && !result.ok) process.exitCode = 1;
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[backup-mirror] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
