#!/usr/bin/env node
import { constants as fsConstants } from 'node:fs';
import { access, readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_BACKUP_ROOT = process.env.PET_PARADISE_BACKUP_ROOT || '/Users/ng/pet-paradise-prelaunch-backups';

function usage() {
  return `Usage: node scripts/check-release-baseline.mjs [options]

Checks that the code rollback baseline is coherent:
  1) git worktree is clean
  2) HEAD matches v1.0-rollback
  3) latest-prelaunch-backup.json points at the same commit
  4) backup manifest and db sha256 match the latest pointer

Options:
  --latest <file>              latest-prelaunch-backup.json
  --tag <name>                 rollback tag, default v1.0-rollback
  --report <file>              write JSON report
  --allow-dirty                warn instead of fail when the git worktree is dirty
  --head-override <sha>        test-only override for current HEAD
  --tag-override <sha>         test-only override for rollback tag commit
  --dirty-count-override <n>   test-only override for dirty worktree count
  --json                       print JSON
  --help                       show this help

Example:
  npm run release:baseline-check -- \\
    --latest /Users/ng/pet-paradise-prelaunch-backups/latest-prelaunch-backup.json \\
    --json
`;
}

function parseArgs(argv) {
  const args = {
    latest: process.env.PET_PARADISE_LATEST_BACKUP || path.join(DEFAULT_BACKUP_ROOT, 'latest-prelaunch-backup.json'),
    tag: 'v1.0-rollback',
    report: '',
    allowDirty: false,
    headOverride: '',
    tagOverride: '',
    dirtyCountOverride: '',
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--latest') args.latest = argv[++i];
    else if (arg === '--tag') args.tag = argv[++i];
    else if (arg === '--report') args.report = argv[++i];
    else if (arg === '--allow-dirty') args.allowDirty = true;
    else if (arg === '--head-override') args.headOverride = argv[++i];
    else if (arg === '--tag-override') args.tagOverride = argv[++i];
    else if (arg === '--dirty-count-override') args.dirtyCountOverride = argv[++i];
    else if (arg === '--json') args.json = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }

  for (const key of ['latest', 'tag']) {
    if (!args[key] || String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  for (const key of ['report', 'headOverride', 'tagOverride', 'dirtyCountOverride']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  args.latest = path.resolve(ROOT, args.latest);
  if (args.report) args.report = path.resolve(ROOT, args.report);
  return args;
}

function runGit(args) {
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd: ROOT }, (error, stdout, stderr) => {
      if (error) {
        error.stdout = stdout;
        error.stderr = stderr;
        reject(error);
        return;
      }
      resolve(String(stdout).trim());
    });
  });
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
  const buffer = await readFile(file);
  return createHash('sha256').update(buffer).digest('hex');
}

function shortSha(value) {
  return value ? String(value).slice(0, 7) : null;
}

async function collectGitState(args) {
  const head = args.headOverride || await runGit(['rev-parse', 'HEAD']);
  const tagCommit = args.tagOverride || await runGit(['rev-parse', `${args.tag}^{}`]);
  const dirtyEntryCount = args.dirtyCountOverride !== ''
    ? Number(args.dirtyCountOverride)
    : (await runGit(['status', '--short'])).split('\n').filter(Boolean).length;
  return {
    head,
    shortHead: shortSha(head),
    tag: args.tag,
    tagCommit,
    shortTagCommit: shortSha(tagCommit),
    dirtyEntryCount,
  };
}

async function collectBackupState(latestFile) {
  const latest = await readJson(latestFile);
  const backupDir = path.resolve(ROOT, latest.backupDir || '');
  const manifestFile = path.resolve(ROOT, latest.manifest || path.join(backupDir, 'backup-manifest.json'));
  const dbFile = path.join(backupDir, 'db.json');
  const backupDirExists = await pathExists(backupDir);
  const manifestExists = await pathExists(manifestFile);
  const dbExists = await pathExists(dbFile);
  const manifest = manifestExists ? await readJson(manifestFile) : null;
  const actualDbSha256 = dbExists ? await sha256File(dbFile) : null;
  return {
    latestFile,
    latest,
    backupDir,
    manifestFile,
    dbFile,
    backupDirExists,
    manifestExists,
    dbExists,
    manifest,
    actualDbSha256,
  };
}

export async function checkReleaseBaseline(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  const git = await collectGitState(args);
  const backup = await collectBackupState(args.latest);
  const manifestCommit = backup.manifest?.commit || null;
  const latestCommit = backup.latest?.commit || null;
  const manifestDbSha256 = backup.manifest?.db?.sha256 || null;
  const latestDbSha256 = backup.latest?.dbSha256 || null;
  const warnings = [];
  const errors = [
    git.dirtyEntryCount > 0 && !args.allowDirty ? `git worktree is dirty: ${git.dirtyEntryCount} entries` : '',
    git.head !== git.tagCommit ? `HEAD ${git.shortHead} does not match ${git.tag} ${git.shortTagCommit}` : '',
    !backup.backupDirExists ? `latest backupDir is missing: ${backup.backupDir}` : '',
    !backup.manifestExists ? `latest backup manifest is missing: ${backup.manifestFile}` : '',
    !backup.dbExists ? `latest backup db.json is missing: ${backup.dbFile}` : '',
    latestCommit !== git.head ? `latest backup commit ${shortSha(latestCommit)} does not match HEAD ${git.shortHead}` : '',
    manifestCommit !== latestCommit ? `backup manifest commit ${shortSha(manifestCommit)} does not match latest pointer ${shortSha(latestCommit)}` : '',
    latestDbSha256 && backup.actualDbSha256 && latestDbSha256 !== backup.actualDbSha256 ? 'latest pointer dbSha256 does not match backup db.json' : '',
    manifestDbSha256 && backup.actualDbSha256 && manifestDbSha256 !== backup.actualDbSha256 ? 'backup manifest db sha256 does not match backup db.json' : '',
  ].filter(Boolean);

  if (git.dirtyEntryCount > 0 && args.allowDirty) warnings.push(`git worktree is dirty: ${git.dirtyEntryCount} entries`);

  const result = {
    ok: errors.length === 0,
    status: errors.length === 0 ? 'pass' : 'fail',
    checkedAt: new Date().toISOString(),
    git,
    backup: {
      latestFile: backup.latestFile,
      backupDir: backup.backupDir,
      manifestFile: backup.manifestFile,
      dbFile: backup.dbFile,
      latestCommit,
      latestShortCommit: shortSha(latestCommit),
      manifestCommit,
      manifestShortCommit: shortSha(manifestCommit),
      latestDbSha256,
      manifestDbSha256,
      actualDbSha256: backup.actualDbSha256,
      backupDirExists: backup.backupDirExists,
      manifestExists: backup.manifestExists,
      dbExists: backup.dbExists,
    },
    warnings,
    errors,
  };

  if (args.report) {
    await mkdir(path.dirname(args.report), { recursive: true });
    await writeFile(args.report, `${JSON.stringify(result, null, 2)}\n`);
    result.report = args.report;
  }
  return result;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const result = await checkReleaseBaseline();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else if (result.ok) {
      console.log(`[OK] release baseline: HEAD=${result.git.shortHead}, tag=${result.git.shortTagCommit}, backup=${result.backup.latestShortCommit}`);
    } else {
      console.error(`[NO-GO] release baseline drift: ${result.errors.join('; ')}`);
      if (result.report) console.error(`[OK] report: ${result.report}`);
    }
    if (!result.ok) process.exitCode = 1;
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[release-baseline] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
