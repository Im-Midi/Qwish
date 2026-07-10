#!/usr/bin/env node
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createDailyBackup } from './backup-daily.mjs';

function usage() {
  return `Usage: node scripts/collect-daily-schedule-evidence.mjs [options]

Collects launch checklist #7 evidence for the production daily backup schedule.
It records the scheduler setup and runs one real backup immediately as a first
run proof. The evidence is accepted only when both pieces are present.

Options:
  --backup-root <dir>           daily backup root used by production schedule
  --db <file>                   db.json path, optional
  --schedule-kind <kind>        cron | systemd-timer | windows-task-scheduler | launchd | other
  --schedule-evidence <text>    crontab line, task name, timer name, or operator note
  --retention-days <n>          passed to backup:daily, default 30
  --keep-min <n>                passed to backup:daily, default 3
  --report <file>               write JSON evidence
  --json                        print JSON
  --help                        show this help

Example:
  npm run prelaunch:daily-schedule-evidence -- \\
    --backup-root /var/backups/pet-paradise/daily \\
    --schedule-kind cron \\
    --schedule-evidence "15 3 * * * cd /opt/pet-paradise && npm run backup:daily -- --backup-root /var/backups/pet-paradise/daily --json" \\
    --report docs/prelaunch/daily-backup-schedule-evidence-2026-06-04.json \\
    --json`;
}

function parseArgs(argv) {
  const args = {
    backupRoot: process.env.PET_PARADISE_DAILY_BACKUP_ROOT || '',
    dbFile: process.env.PET_PARADISE_DB_FILE || '',
    scheduleKind: process.env.PET_PARADISE_DAILY_SCHEDULE_KIND || '',
    scheduleEvidence: process.env.PET_PARADISE_DAILY_SCHEDULE_EVIDENCE || '',
    retentionDays: Number(process.env.PET_PARADISE_DAILY_BACKUP_RETENTION_DAYS || 30),
    keepMin: Number(process.env.PET_PARADISE_DAILY_BACKUP_KEEP_MIN || 3),
    report: '',
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--backup-root') args.backupRoot = argv[++i];
    else if (arg === '--db') args.dbFile = argv[++i];
    else if (arg === '--schedule-kind') args.scheduleKind = argv[++i];
    else if (arg === '--schedule-evidence') args.scheduleEvidence = argv[++i];
    else if (arg === '--retention-days') args.retentionDays = Number(argv[++i]);
    else if (arg === '--keep-min') args.keepMin = Number(argv[++i]);
    else if (arg === '--report') args.report = argv[++i];
    else if (arg === '--json') args.json = true;
    else if (arg === '--help' || arg === '-h') args.help = true;
    else throw new Error(`unknown argument: ${arg}`);
  }

  for (const key of ['backupRoot', 'dbFile', 'scheduleKind', 'scheduleEvidence', 'report']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  args.retentionDays = Number.isFinite(args.retentionDays) && args.retentionDays >= 1 ? Math.floor(args.retentionDays) : 30;
  args.keepMin = Number.isFinite(args.keepMin) && args.keepMin >= 0 ? Math.floor(args.keepMin) : 3;
  return args;
}

function scheduleState(args) {
  const allowedKinds = new Set(['cron', 'systemd-timer', 'windows-task-scheduler', 'launchd', 'other']);
  const kind = String(args.scheduleKind || '').trim();
  const evidence = String(args.scheduleEvidence || '').trim();
  const ok = allowedKinds.has(kind) && evidence.length >= 12;
  return {
    ok,
    kind: kind || null,
    evidence: evidence || null,
    allowedKinds: [...allowedKinds],
    error: ok ? null : 'record --schedule-kind and a concrete --schedule-evidence before marking checklist #7 complete',
  };
}

function backupArgs(args) {
  const out = ['--backup-root', args.backupRoot, '--retention-days', String(args.retentionDays), '--keep-min', String(args.keepMin), '--json'];
  if (args.dbFile) out.push('--db', args.dbFile);
  return out;
}

export async function collectDailyScheduleEvidence(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  const schedule = scheduleState(args);
  let firstRun = null;
  const errors = [];
  if (!args.backupRoot) errors.push('missing --backup-root');
  if (!schedule.ok) errors.push(schedule.error);

  if (args.backupRoot) {
    try {
      firstRun = await createDailyBackup(backupArgs(args));
    } catch (err) {
      firstRun = { ok: false, error: err?.message || String(err) };
      errors.push(`first backup run failed: ${firstRun.error}`);
    }
  }

  const firstRunOk = firstRun?.ok === true && firstRun?.dryRun !== true;
  if (!firstRunOk && firstRun && !firstRun.error) errors.push('first backup run did not produce a real backup');

  const ok = schedule.ok === true && firstRunOk;
  const result = {
    ok,
    createdAt: new Date().toISOString(),
    checklist: {
      items: [7],
      satisfiedByThisEvidence: ok,
    },
    scheduleInstalled: schedule.ok === true,
    schedule,
    firstRun: firstRun ? {
      ok: firstRunOk,
      dryRun: firstRun.dryRun === true,
      backupDir: firstRun.backup?.backupDir || null,
      latest: firstRun.backup?.latest || null,
      db: firstRun.backup?.db || null,
      included: firstRun.backup?.included || null,
      retention: firstRun.retention || null,
      error: firstRun.error || null,
    } : { ok: false, error: 'first backup run was not attempted' },
    errors,
  };

  if (args.report) {
    const report = path.resolve(args.report);
    await mkdir(path.dirname(report), { recursive: true });
    await writeFile(report, `${JSON.stringify(result, null, 2)}\n`);
    result.report = report;
  }
  return result;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const result = await collectDailyScheduleEvidence();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else if (result.ok) {
      console.log(`[OK] daily schedule evidence: ${result.schedule.kind} firstRun=${result.firstRun.backupDir}`);
    } else {
      console.error(`[NO-GO] daily schedule evidence incomplete: ${result.errors.join('; ')}`);
      if (result.report) console.error(`[OK] evidence written: ${result.report}`);
    }
    if (!result.ok) process.exitCode = 1;
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[daily-schedule-evidence] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
