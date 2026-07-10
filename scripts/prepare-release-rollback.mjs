#!/usr/bin/env node
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { constants as fsConstants } from 'node:fs';
import { access, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function usage() {
  return `Usage: node scripts/prepare-release-rollback.mjs [options]

Creates the prelaunch rollback guardrails:
  1) verifies the release git tag points at the current clean commit
  2) writes a cold db.json backup with checksum + restore notes

Options:
  --tag <name>              Release rollback tag (default: v1.0-rollback)
  --create-tag              Create the tag when it does not exist
  --retag                   Replace an existing tag that points elsewhere
  --skip-tag                Only create/verify the cold backup
  --backup-root <dir>       Backup root (default: $PET_PARADISE_BACKUP_ROOT or /tmp/pet-paradise-prelaunch-backups)
  --db <file>               db.json path (default: $PET_PARADISE_DB_FILE or server/data/db.json)
  --dry-run                 Validate inputs and print planned paths without writing
  --json                    Print JSON output
  --help                    Show this help

Examples:
  npm run release:prepare-rollback -- --create-tag --backup-root /var/backups/pet-paradise/prelaunch
  npm run release:prepare-rollback -- --skip-tag --backup-root /Volumes/Backup/pet-paradise/prelaunch
`;
}

function parseArgs(argv) {
  const args = {
    tag: 'v1.0-rollback',
    createTag: false,
    retag: false,
    skipTag: false,
    backupRoot: process.env.PET_PARADISE_BACKUP_ROOT || path.join(os.tmpdir(), 'pet-paradise-prelaunch-backups'),
    dbFile: process.env.PET_PARADISE_DB_FILE || path.join(ROOT, 'server/data/db.json'),
    dryRun: false,
    json: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      args.help = true;
    } else if (arg === '--tag') {
      args.tag = argv[++i];
    } else if (arg === '--create-tag') {
      args.createTag = true;
    } else if (arg === '--retag') {
      args.retag = true;
    } else if (arg === '--skip-tag') {
      args.skipTag = true;
    } else if (arg === '--backup-root') {
      args.backupRoot = argv[++i];
    } else if (arg === '--db') {
      args.dbFile = argv[++i];
    } else if (arg === '--dry-run') {
      args.dryRun = true;
    } else if (arg === '--json') {
      args.json = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!args.tag || String(args.tag).startsWith('-')) throw new Error('--tag requires a value');
  if (!args.backupRoot || String(args.backupRoot).startsWith('-')) throw new Error('--backup-root requires a value');
  if (!args.dbFile || String(args.dbFile).startsWith('-')) throw new Error('--db requires a value');
  args.backupRoot = path.resolve(ROOT, args.backupRoot);
  args.dbFile = path.resolve(ROOT, args.dbFile);
  return args;
}

function runGit(args, { allowFailure = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn('git', args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
    child.on('error', reject);
    child.on('close', code => {
      const result = { code, stdout: stdout.trim(), stderr: stderr.trim() };
      if (code === 0 || allowFailure) resolve(result);
      else reject(new Error(`git ${args.join(' ')} failed (${code}): ${result.stderr || result.stdout}`));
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

async function sha256File(file) {
  const hash = crypto.createHash('sha256');
  hash.update(await readFile(file));
  return hash.digest('hex');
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

async function collectGitState() {
  const head = (await runGit(['rev-parse', 'HEAD'])).stdout;
  const shortHead = (await runGit(['rev-parse', '--short', 'HEAD'])).stdout;
  const branch = (await runGit(['branch', '--show-current'], { allowFailure: true })).stdout || null;
  const status = (await runGit(['status', '--porcelain=v1'])).stdout;
  const dirtyEntries = status ? status.split('\n').filter(Boolean) : [];
  return { head, shortHead, branch, dirtyEntries };
}

async function ensureTag(args, gitState) {
  if (args.skipTag) {
    return { checked: false, skipped: true, tag: args.tag };
  }

  if (gitState.dirtyEntries.length) {
    throw Object.assign(new Error(
      `Refusing to prepare ${args.tag}: git worktree has ${gitState.dirtyEntries.length} dirty/untracked entries. Commit or archive the release tree first.`
    ), { code: 'DIRTY_WORKTREE', dirtyEntries: gitState.dirtyEntries });
  }

  const existing = await runGit(['rev-parse', '-q', '--verify', `refs/tags/${args.tag}`], { allowFailure: true });
  if (existing.code === 0) {
    if (existing.stdout === gitState.head) {
      return { checked: true, created: false, replaced: false, tag: args.tag, commit: gitState.head };
    }
    if (!args.retag) {
      throw new Error(`Tag ${args.tag} already points at ${existing.stdout}, not current HEAD ${gitState.head}. Use --retag only when this release commit is final.`);
    }
    await runGit(['tag', '-d', args.tag]);
    await runGit(['tag', '-a', args.tag, '-m', `Prelaunch rollback point ${args.tag}`]);
    return { checked: true, created: false, replaced: true, tag: args.tag, commit: gitState.head };
  }

  if (!args.createTag) {
    throw new Error(`Tag ${args.tag} does not exist. Re-run with --create-tag after the release tree is committed.`);
  }

  await runGit(['tag', '-a', args.tag, '-m', `Prelaunch rollback point ${args.tag}`]);
  return { checked: true, created: true, replaced: false, tag: args.tag, commit: gitState.head };
}

async function validateDb(dbFile) {
  const raw = await readFile(dbFile, 'utf8');
  const parsed = JSON.parse(raw);
  return {
    bytes: Buffer.byteLength(raw),
    users: Array.isArray(parsed.users) ? parsed.users.length : 0,
    audit: Array.isArray(parsed.audit) ? parsed.audit.length : 0,
    clientErrors: Array.isArray(parsed.clientErrors) ? parsed.clientErrors.length : 0,
    keys: Object.keys(parsed).length,
  };
}

async function createBackup(args, gitState, tagState) {
  const dbInfo = await validateDb(args.dbFile);
  const backupName = `prelaunch-${stampFor()}-${gitState.shortHead}`;
  const backupDir = path.join(args.backupRoot, backupName);
  const dataDir = path.dirname(args.dbFile);
  const planned = {
    backupDir,
    dbCopy: path.join(backupDir, 'db.json'),
    manifest: path.join(backupDir, 'backup-manifest.json'),
    restoreNotes: path.join(backupDir, 'ROLLBACK_RESTORE.md'),
    latest: path.join(args.backupRoot, 'latest-prelaunch-backup.json'),
  };

  if (args.dryRun) {
    return { ...planned, dryRun: true, db: dbInfo };
  }

  if (await pathExists(backupDir)) {
    throw new Error(`Backup directory already exists: ${backupDir}`);
  }
  await mkdir(backupDir, { recursive: true });

  try {
    await cp(args.dbFile, planned.dbCopy, { errorOnExist: true, force: false });
    const copiedQuestionBank = await copyIfExists(path.join(dataDir, 'question-bank'), path.join(backupDir, 'question-bank'));
    const copiedLearningPaths = await copyIfExists(path.join(dataDir, 'learning-paths'), path.join(backupDir, 'learning-paths'));
    const copiedPrompts = await copyIfExists(path.join(dataDir, 'prompts'), path.join(backupDir, 'prompts'));
    const copiedCreatures = await copyIfExists(path.join(dataDir, 'creatures.json'), path.join(backupDir, 'creatures.json'));
    const copiedMoves = await copyIfExists(path.join(dataDir, 'creature-moves.json'), path.join(backupDir, 'creature-moves.json'));
    const copiedStarShopSets = await copyIfExists(path.join(dataDir, 'star-shop-sets.json'), path.join(backupDir, 'star-shop-sets.json'));

    const dbSha256 = await sha256File(planned.dbCopy);
    await validateDb(planned.dbCopy);

    const manifest = {
      kind: 'pet-paradise-prelaunch-cold-backup',
      createdAt: new Date().toISOString(),
      repository: ROOT,
      branch: gitState.branch,
      commit: gitState.head,
      shortCommit: gitState.shortHead,
      tag: tagState,
      dirtyEntryCount: gitState.dirtyEntries.length,
      dirtyEntries: gitState.dirtyEntries,
      sourceDbFile: args.dbFile,
      backupDir,
      db: { ...dbInfo, sha256: dbSha256, file: 'db.json' },
      included: {
        questionBank: copiedQuestionBank,
        learningPaths: copiedLearningPaths,
        prompts: copiedPrompts,
        creatures: copiedCreatures,
        creatureMoves: copiedMoves,
        starShopSets: copiedStarShopSets,
      },
      restore: {
        stop: 'sudo systemctl stop pet-paradise',
        checkout: tagState?.tag ? `git checkout ${tagState.tag}` : `git checkout ${gitState.head}`,
        copyDb: `cp ${path.join(backupDir, 'db.json')} ${args.dbFile}`,
        verifyJson: `node -e "JSON.parse(require('fs').readFileSync('${args.dbFile.replaceAll("'", "'\\''")}','utf8')); console.log('db.json ok')"`,
        start: 'sudo systemctl start pet-paradise',
        health: 'npm run healthcheck -- --url http://127.0.0.1:5177/api/health',
      },
    };

    await writeFile(planned.manifest, `${JSON.stringify(manifest, null, 2)}\n`);
    await writeFile(planned.restoreNotes, `# Pet Paradise Prelaunch Rollback Restore

Created: ${manifest.createdAt}
Commit: ${gitState.head}
Rollback tag: ${tagState?.tag || '(tag skipped)'}
Backup dir: ${backupDir}
db.json sha256: ${dbSha256}

## Restore Steps

1. Stop the service.

\`\`\`bash
${manifest.restore.stop}
\`\`\`

2. Check out the rollback code.

\`\`\`bash
${manifest.restore.checkout}
\`\`\`

3. Restore the cold db.json backup.

\`\`\`bash
cp "${path.join(backupDir, 'db.json')}" "${args.dbFile}"
node -e "JSON.parse(require('fs').readFileSync('${args.dbFile.replaceAll("'", "'\\''")}','utf8')); console.log('db.json ok')"
\`\`\`

4. Restart and verify health.

\`\`\`bash
${manifest.restore.start}
npm run healthcheck -- --url http://127.0.0.1:5177/api/health
\`\`\`
`);
    await writeFile(planned.latest, `${JSON.stringify({
      createdAt: manifest.createdAt,
      backupDir,
      manifest: planned.manifest,
      restoreNotes: planned.restoreNotes,
      commit: gitState.head,
      tag: tagState?.tag || null,
      dbSha256,
    }, null, 2)}\n`);

    return { ...planned, dryRun: false, db: manifest.db, included: manifest.included };
  } catch (err) {
    await rm(backupDir, { recursive: true, force: true });
    throw err;
  }
}

export async function prepareReleaseRollback(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) {
    return { help: usage() };
  }
  const gitState = await collectGitState();
  const tagState = await ensureTag(args, gitState);
  const backup = await createBackup(args, gitState, tagState);
  return {
    ok: true,
    dryRun: args.dryRun,
    tag: tagState,
    backup,
    git: {
      branch: gitState.branch,
      commit: gitState.head,
      shortCommit: gitState.shortHead,
      dirtyEntryCount: gitState.dirtyEntries.length,
    },
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const result = await prepareReleaseRollback();
    if (result.help) {
      console.log(result.help);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(`[OK] rollback ${result.tag.skipped ? 'tag skipped' : `tag ${result.tag.tag} ready`} commit=${result.git.shortCommit}`);
      console.log(`[OK] cold backup ready: ${result.backup.backupDir}`);
      console.log(`[OK] db.json sha256=${result.backup.db.sha256 || '(dry-run)'}`);
      console.log(`[OK] manifest: ${result.backup.manifest}`);
    }
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({
        ok: false,
        error: err?.message || String(err),
        code: err?.code || null,
        dirtyEntries: err?.dirtyEntries || undefined,
      }, null, 2));
    } else {
      console.error(`[release-rollback] ${err?.message || err}`);
      if (err?.dirtyEntries?.length) {
        console.error(err.dirtyEntries.slice(0, 20).map(x => `  ${x}`).join('\n'));
        if (err.dirtyEntries.length > 20) console.error(`  ... ${err.dirtyEntries.length - 20} more`);
      }
    }
    process.exit(1);
  }
}
