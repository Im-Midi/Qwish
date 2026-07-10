#!/usr/bin/env node
import 'dotenv/config';
import { constants as fsConstants } from 'node:fs';
import { access, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectEnvWarnings, collectProductionEnvErrors } from '../server/env-guard.mjs';
import { verifyPrelaunchBackup } from './verify-prelaunch-backup.mjs';
import { collectLaunchSourceInventory, collectTestInventory } from './test-inventory.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PRELAUNCH_DIR = path.join(ROOT, 'docs/prelaunch');

function usage() {
  return `Usage: node scripts/launch-gate.mjs [options]

Aggregates launch evidence into one GO/NO-GO report. This does not replace
manual sign-off; it makes missing production evidence explicit.

Options:
  --latest <file>                    prelaunch latest pointer
  --production-env-evidence <file>   redacted evidence from prelaunch:production-env-evidence
  --external-evidence <file>         evidence from backup:mirror-external
  --browser-smoke-report <file>      report from prelaunch:browser-smoke
  --daily-schedule-evidence <file>   production cron/Task Scheduler evidence
  --test-status-evidence <file>      evidence from prelaunch:test-status-evidence
  --manual-e2e-evidence <file>       manual Happy Path evidence
  --console-evidence <file>          manual/production F12 Console evidence
  --browser-matrix-evidence <file>   Chrome/Firefox/Edge evidence
  --network-evidence <file>          firewall + HTTPS reverse proxy evidence
  --report <file>                    write this GO/NO-GO JSON report
  --json                             print JSON
  --help                             show this help

Missing evidence is a NO-GO by design.
`;
}

function parseArgs(argv) {
  const defaultBackupRoot = process.env.PET_PARADISE_BACKUP_ROOT || '/Users/ng/pet-paradise-prelaunch-backups';
  const args = {
    latest: process.env.PET_PARADISE_LATEST_BACKUP || path.join(defaultBackupRoot, 'latest-prelaunch-backup.json'),
    productionEnvEvidence: '',
    externalEvidence: '',
    browserSmokeReport: path.join(PRELAUNCH_DIR, 'browser-smoke-2026-06-04.json'),
    dailyScheduleEvidence: '',
    testStatusEvidence: '',
    manualE2eEvidence: '',
    consoleEvidence: '',
    browserMatrixEvidence: '',
    networkEvidence: '',
    report: '',
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--latest') args.latest = argv[++i];
    else if (arg === '--production-env-evidence') args.productionEnvEvidence = argv[++i];
    else if (arg === '--external-evidence') args.externalEvidence = argv[++i];
    else if (arg === '--browser-smoke-report') args.browserSmokeReport = argv[++i];
    else if (arg === '--daily-schedule-evidence') args.dailyScheduleEvidence = argv[++i];
    else if (arg === '--test-status-evidence') args.testStatusEvidence = argv[++i];
    else if (arg === '--manual-e2e-evidence') args.manualE2eEvidence = argv[++i];
    else if (arg === '--console-evidence') args.consoleEvidence = argv[++i];
    else if (arg === '--browser-matrix-evidence') args.browserMatrixEvidence = argv[++i];
    else if (arg === '--network-evidence') args.networkEvidence = argv[++i];
    else if (arg === '--report') args.report = argv[++i];
    else if (arg === '--json') args.json = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }

  for (const key of ['latest', 'browserSmokeReport']) {
    if (!args[key] || String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  for (const key of ['productionEnvEvidence', 'externalEvidence', 'dailyScheduleEvidence', 'testStatusEvidence', 'manualE2eEvidence', 'consoleEvidence', 'browserMatrixEvidence', 'networkEvidence', 'report']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }

  for (const key of Object.keys(args)) {
    if (typeof args[key] === 'string' && args[key]) args[key] = path.resolve(ROOT, args[key]);
  }
  return args;
}

async function pathExists(file) {
  if (!file) return false;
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

async function latestEvidence(prefix) {
  if (!(await pathExists(PRELAUNCH_DIR))) return '';
  const entries = await readdir(PRELAUNCH_DIR);
  const matches = entries
    .filter(name => name.startsWith(prefix) && name.endsWith('.json'))
    .sort();
  return matches.length ? path.join(PRELAUNCH_DIR, matches[matches.length - 1]) : '';
}

function classifyLaunchPublicUrl(value) {
  let hostname = '';
  try {
    hostname = new URL(String(value || '')).hostname.toLowerCase().replace(/^\[|\]$/g, '');
  } catch {}
  const temporaryHostPatterns = [
    /\.loca\.lt$/,
    /\.localtunnel\.me$/,
    /\.ngrok-free\.app$/,
    /\.ngrok\.io$/,
    /\.trycloudflare\.com$/,
  ];
  const temporaryTunnel = temporaryHostPatterns.some(pattern => pattern.test(hostname));
  const privateOrLocal = isPrivateOrLocalHost(hostname);
  const classification = !hostname
    ? 'missing-hostname'
    : temporaryTunnel
      ? 'temporary-tunnel'
      : privateOrLocal
        ? 'private-or-local'
        : 'public-domain';
  return {
    hostname: hostname || null,
    temporaryTunnel,
    privateOrLocal,
    classification,
    productionReady: classification === 'public-domain',
    error: classification === 'temporary-tunnel'
      ? 'temporary tunnel URLs are rehearsal-only; rerun on the final production domain before launch'
      : classification === 'private-or-local'
        ? 'private/local URLs are rehearsal-only; rerun on the final public production domain before launch'
        : classification === 'missing-hostname'
          ? 'missing public hostname'
          : null,
  };
}

function isPrivateOrLocalHost(hostname) {
  if (!hostname) return false;
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) return true;
  if (hostname.endsWith('.local') || hostname.endsWith('.lan')) return true;
  if (hostname.endsWith('.test') || hostname.endsWith('.example') || hostname.endsWith('.invalid')) return true;
  if (!hostname.includes('.') && !hostname.includes(':')) return true;

  const ipv4 = parseIpv4(hostname);
  if (ipv4) {
    const [a, b] = ipv4;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 192 && b === 0) return true;
    if (a === 198 && (b === 18 || b === 19 || b === 51)) return true;
    if (a === 203 && b === 0 && ipv4[2] === 113) return true;
    if (a >= 224) return true;
    return false;
  }

  const ipv6 = hostname.toLowerCase();
  if (ipv6 === '::' || ipv6 === '::1') return true;
  if (ipv6.startsWith('fc') || ipv6.startsWith('fd')) return true;
  if (/^fe[89ab]/.test(ipv6)) return true;
  return false;
}

function parseIpv4(hostname) {
  const parts = hostname.split('.');
  if (parts.length !== 4) return null;
  const numbers = parts.map(part => Number(part));
  if (numbers.some((part, index) => !Number.isInteger(part) || part < 0 || part > 255 || String(part) !== parts[index])) {
    return null;
  }
  return numbers;
}

async function manualE2eReadinessSummary() {
  const evidence = await latestEvidence('manual-e2e-readiness-');
  if (!evidence) {
    return {
      exists: false,
      file: null,
      ok: false,
      readyForHumanRun: false,
      replacesManualEvidence: false,
      caseCount: 0,
      screenshotDir: null,
      consoleErrors: null,
      runtimeExceptions: null,
      failedRequests: null,
      errors: [],
    };
  }
  try {
    const payload = await readJson(evidence);
    const readiness = payload.manualE2eReadiness || {};
    const cases = Array.isArray(readiness.cases) ? readiness.cases : [];
    return {
      exists: true,
      file: evidence,
      ok: payload.ok === true && readiness.readyForHumanRun === true && Number(readiness.caseCount || 0) >= 15,
      readyForHumanRun: readiness.readyForHumanRun === true,
      replacesManualEvidence: readiness.replacesManualEvidence === true,
      caseCount: Number(readiness.caseCount || cases.length || 0),
      requiredHappyPaths: Number(readiness.requiredHappyPaths || 15),
      screenshotDir: readiness.screenshotDir || null,
      consoleErrors: Array.isArray(payload.consoleErrors) ? payload.consoleErrors.length : null,
      runtimeExceptions: Array.isArray(payload.runtimeExceptions) ? payload.runtimeExceptions.length : null,
      failedRequests: Array.isArray(payload.failedRequests) ? payload.failedRequests.length : null,
      errors: payload.errors || [],
    };
  } catch (err) {
    return {
      exists: true,
      file: evidence,
      ok: false,
      readyForHumanRun: false,
      replacesManualEvidence: false,
      caseCount: 0,
      screenshotDir: null,
      consoleErrors: null,
      runtimeExceptions: null,
      failedRequests: null,
      errors: [err.message],
    };
  }
}

async function shopGachaLayoutDiagnosticsSummary() {
  const evidence = await latestEvidence('shop-gacha-layout-diagnostics-');
  if (!evidence) {
    return {
      exists: false,
      file: null,
      ok: false,
      replacesManualEvidence: false,
      runsPassed: 0,
      runsTotal: 0,
      overflowMax: null,
      brokenImages: null,
      consoleErrors: null,
      runtimeExceptions: null,
      networkFailures: null,
      errors: [],
    };
  }
  try {
    const payload = await readJson(evidence);
    const runs = Array.isArray(payload.runs) ? payload.runs : [];
    const overflowMax = runs.length
      ? Math.max(0, ...runs.map(run => Number(run.measurement?.horizontalOverflowPx || 0)))
      : null;
    const brokenImages = runs.reduce((sum, run) => sum + Number(run.measurement?.brokenImages?.length || 0), 0);
    return {
      exists: true,
      file: evidence,
      ok: payload.ok === true && runs.length >= 4 && runs.every(run => run.ok === true),
      replacesManualEvidence: false,
      runsPassed: runs.filter(run => run.ok === true).length,
      runsTotal: runs.length,
      scenarios: runs.map(run => ({
        scenario: run.scenario || null,
        viewport: run.viewport || null,
        ok: run.ok === true,
        screenshot: run.screenshot || null,
        overflow: Number(run.measurement?.horizontalOverflowPx || 0),
        criticalInViewport: run.measurement?.criticalInViewport === true,
        brokenImages: Number(run.measurement?.brokenImages?.length || 0),
      })),
      overflowMax,
      brokenImages,
      consoleErrors: Array.isArray(payload.consoleErrors) ? payload.consoleErrors.length : null,
      runtimeExceptions: Array.isArray(payload.runtimeExceptions) ? payload.runtimeExceptions.length : null,
      networkFailures: Array.isArray(payload.networkFailures) ? payload.networkFailures.length : null,
      errors: payload.errors || [],
    };
  } catch (err) {
    return {
      exists: true,
      file: evidence,
      ok: false,
      replacesManualEvidence: false,
      runsPassed: 0,
      runsTotal: 0,
      overflowMax: null,
      brokenImages: null,
      consoleErrors: null,
      runtimeExceptions: null,
      networkFailures: null,
      errors: [err.message],
    };
  }
}

function summarizeManualE2eDiagnostics(payload, file) {
  if (!file) {
    return {
      file: null,
      available: false,
      ok: false,
      status: 'missing',
      summary: 'No manual E2E diagnostics report found.',
    };
  }
  if (!payload) {
    return {
      file,
      available: false,
      ok: false,
      status: 'missing',
      summary: 'Manual E2E diagnostics report is missing.',
    };
  }
  const artifacts = payload.artifactValidation || {};
  const readiness = payload.readiness || {};
  return {
    file,
    available: true,
    ok: payload.ok === true,
    status: payload.status || (payload.ok === true ? 'pass' : 'blocked'),
    checkedAt: payload.checkedAt || null,
    publicUrl: {
      classification: payload.publicUrl?.classification || null,
      productionReady: payload.publicUrl?.productionReady === true,
      error: payload.publicUrl?.error || null,
    },
    artifactDir: payload.artifactDir || null,
    artifacts: {
      ok: artifacts.ok === true,
      valid: Number(artifacts.valid || 0),
      total: Number(artifacts.total || 0),
      missing: artifacts.missing || [],
      invalid: artifacts.invalid || [],
      duplicateGroups: artifacts.duplicateGroups || [],
    },
    readiness: {
      ok: readiness.ok === true,
      present: readiness.present === true,
      file: readiness.file || null,
      errors: readiness.errors || [],
    },
    recommendationCount: Array.isArray(payload.recommendations) ? payload.recommendations.length : 0,
    recommendations: Array.isArray(payload.recommendations) ? payload.recommendations : [],
    summary: payload.ok === true
      ? 'Manual E2E formal artifacts and launch readiness are prepared for final evidence.'
      : 'Manual E2E evidence still needs final-domain run, formal artifacts, or launch readiness fixes.',
    error: payload.error || null,
  };
}

function gate({ id, checklist = [], ok, status = ok ? 'pass' : 'missing', summary, evidence = null, details = {}, blocker = true }) {
  return {
    id,
    checklist,
    ok: !!ok,
    status: ok ? 'pass' : status,
    blocker: !ok && blocker,
    summary,
    evidence,
    details,
  };
}

async function productionEnvGate(args) {
  const evidence = args.productionEnvEvidence || await latestEvidence('production-env-evidence-');
  if (evidence) {
    try {
      const payload = await readJson(evidence);
      const sessionSecret = payload.redacted?.sessionSecret || {};
      const adminPassword = payload.redacted?.adminPassword || {};
      const dangerousFlags = Array.isArray(payload.redacted?.dangerousFlags) ? payload.redacted.dangerousFlags : [];
      const ok = payload.ok === true
        && payload.environment?.nodeEnv === 'production'
        && payload.checklist?.satisfiedByThisEvidence === true
        && sessionSecret.strong === true
        && adminPassword.strong === true
        && dangerousFlags.every(item => item.enabled === false);
      return gate({
        id: 'production-env',
        checklist: [1, 2, 3, 4],
        ok,
        status: ok ? 'pass' : 'fail',
        summary: ok ? 'Production env evidence is present.' : 'Production env evidence is incomplete.',
        evidence,
        details: {
          operator: payload.operator || null,
          checkedAt: payload.checkedAt || null,
          nodeEnv: payload.environment?.nodeEnv || null,
          dataStore: payload.environment?.dataStore || null,
          sessionSecret,
          adminPassword,
          dangerousFlags,
          mysql: payload.redacted?.mysql || null,
          satisfiedByThisEvidence: payload.checklist?.satisfiedByThisEvidence === true,
          warnings: payload.warnings || [],
          errors: payload.errors || [],
        },
      });
    } catch (err) {
      return gate({
        id: 'production-env',
        checklist: [1, 2, 3, 4],
        ok: false,
        status: 'fail',
        summary: 'Production env evidence could not be parsed.',
        evidence,
        details: { error: err.message },
      });
    }
  }

  const env = { ...process.env, NODE_ENV: 'production' };
  const warnings = collectEnvWarnings(env);
  const errors = collectProductionEnvErrors(env);
  return gate({
    id: 'production-env',
    checklist: [1, 2, 3, 4],
    ok: errors.length === 0,
    status: 'fail',
    summary: errors.length ? 'Production env guard is failing.' : 'Production env guard passed.',
    details: {
      warnings,
      errors,
      evidence: 'No production-env-evidence file found; checked current process.env as a fallback.',
    },
  });
}

async function networkGate(args) {
  const evidence = args.networkEvidence || await latestEvidence('network-evidence-');
  if (!evidence) {
    return gate({
      id: 'firewall-https',
      checklist: [5],
      ok: false,
      summary: 'Missing firewall + HTTPS reverse proxy evidence.',
      details: {
        expectedFile: 'docs/prelaunch/network-evidence-YYYY-MM-DD.json',
        required: ['port/firewall decision', 'HTTPS reverse proxy URL', 'healthcheck URL'],
      },
    });
  }
  try {
    const payload = await readJson(evidence);
    const publicUrl = payload.publicUrl && typeof payload.publicUrl === 'object'
      ? { ...payload.publicUrl, ...classifyLaunchPublicUrl(payload.url) }
      : classifyLaunchPublicUrl(payload.url);
    const dnsOk = payload.probes?.dns?.ok === true;
    const tlsOk = payload.probes?.tls?.ok === true;
    const ok = payload.ok === true
      && payload.https === true
      && payload.healthcheck === true
      && publicUrl.productionReady === true
      && dnsOk
      && tlsOk
      && payload.firewall?.ok === true
      && payload.checklist?.satisfiedByThisEvidence === true;
    return gate({
      id: 'firewall-https',
      checklist: [5],
      ok,
      status: ok ? 'pass' : 'fail',
      summary: ok ? 'Firewall/HTTPS evidence is present.' : 'Firewall/HTTPS evidence is incomplete or rehearsal-only.',
      evidence,
      details: {
        url: payload.url,
        healthUrl: payload.healthUrl,
        https: payload.https === true,
        publicUrl,
        healthcheck: payload.healthcheck === true,
        dns: payload.probes?.dns || null,
        tls: payload.probes?.tls || null,
        firewall: payload.firewall || null,
        satisfiedByThisEvidence: payload.checklist?.satisfiedByThisEvidence === true,
        errors: [...new Set([
          ...(payload.errors || []),
          publicUrl.error || '',
          publicUrl.productionReady && !dnsOk ? 'DNS probe evidence is required for final production domain' : '',
          publicUrl.productionReady && !tlsOk ? 'TLS certificate evidence is required for final production domain' : '',
        ].filter(Boolean))],
      },
    });
  } catch (err) {
    return gate({ id: 'firewall-https', checklist: [5], ok: false, status: 'fail', summary: 'Firewall/HTTPS evidence could not be parsed.', evidence, details: { error: err.message } });
  }
}

async function backupVerifyGate(args) {
  try {
    const verified = await verifyPrelaunchBackup(['--latest', args.latest, '--json']);
    return gate({
      id: 'prelaunch-backup-verify',
      checklist: [8, 27, 28],
      ok: verified.ok === true && verified.restoreRemoved === true,
      status: verified.ok ? 'pass' : 'fail',
      summary: 'Latest prelaunch backup verifies and restores in rehearsal.',
      evidence: args.latest,
      details: {
        backupDir: verified.backupDir,
        commit: verified.commit,
        tag: verified.tag,
        db: verified.db,
        restoreRemoved: verified.restoreRemoved,
      },
    });
  } catch (err) {
    return gate({
      id: 'prelaunch-backup-verify',
      checklist: [8, 27, 28],
      ok: false,
      status: 'fail',
      summary: 'Latest prelaunch backup verification failed.',
      evidence: args.latest,
      details: { error: err.message },
    });
  }
}

async function latestBackupExpectation(latestFile) {
  try {
    const latest = await readJson(latestFile);
    const backupDir = latest.backupDir ? path.resolve(ROOT, latest.backupDir) : '';
    return {
      ok: !!(backupDir && latest.commit && latest.dbSha256),
      latest: latestFile,
      backupDir,
      backupName: backupDir ? path.basename(backupDir) : null,
      commit: latest.commit || null,
      dbSha256: latest.dbSha256 || null,
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      latest: latestFile,
      backupDir: null,
      backupName: null,
      commit: null,
      dbSha256: null,
      error: err.message,
    };
  }
}

function sameResolvedPath(a, b) {
  return !!(a && b) && path.resolve(ROOT, a) === path.resolve(ROOT, b);
}

async function inspectExternalLatest(destination, expected) {
  const latestPath = destination.latest || (destination.destinationRoot ? path.join(destination.destinationRoot, 'latest-prelaunch-backup.json') : '');
  const result = {
    destinationRoot: destination.destinationRoot || null,
    evidenceBackupDir: destination.backupDir || null,
    latest: latestPath || null,
    latestReadable: false,
    commit: null,
    dbSha256: null,
    backupDir: null,
    sourceBackupDir: null,
    commitMatchesLatest: false,
    dbMatchesLatest: false,
    backupNameMatchesLatest: false,
    sourceBackupMatchesLatest: false,
    ok: false,
    error: null,
  };
  if (!latestPath) {
    result.error = 'destination latest pointer missing';
    return result;
  }

  try {
    const latest = await readJson(path.resolve(ROOT, latestPath));
    result.latestReadable = true;
    result.commit = latest.commit || null;
    result.dbSha256 = latest.dbSha256 || null;
    result.backupDir = latest.backupDir || null;
    result.sourceBackupDir = latest.sourceBackupDir || null;
    result.commitMatchesLatest = !!expected.commit && latest.commit === expected.commit;
    result.dbMatchesLatest = !!expected.dbSha256 && latest.dbSha256 === expected.dbSha256;
    result.backupNameMatchesLatest = !!expected.backupName && path.basename(latest.backupDir || '') === expected.backupName;
    result.sourceBackupMatchesLatest = sameResolvedPath(latest.sourceBackupDir, expected.backupDir);
    result.ok = result.commitMatchesLatest
      && result.dbMatchesLatest
      && result.backupNameMatchesLatest
      && result.sourceBackupMatchesLatest;
  } catch (err) {
    result.error = err.message;
  }
  return result;
}

async function externalBackupGate(args) {
  const evidence = args.externalEvidence || await latestEvidence('external-backup-evidence-');
  if (!evidence) {
    return gate({
      id: 'external-backup',
      checklist: [6],
      ok: false,
      summary: 'Missing two-destination external backup evidence.',
      details: {
        command: 'npm run backup:mirror-external -- --latest <latest> --dest <external-1> --dest <external-2> --evidence docs/prelaunch/external-backup-evidence-YYYY-MM-DD.json --json',
      },
    });
  }
  try {
    const payload = await readJson(evidence);
    const destinations = Array.isArray(payload.destinations) ? payload.destinations : [];
    const expectedLatest = await latestBackupExpectation(args.latest);
    const liveDestinations = [];
    for (const destination of destinations) {
      liveDestinations.push(await inspectExternalLatest(destination, expectedLatest));
    }
    const recordedSourceMatchesLatest = {
      backupDir: sameResolvedPath(payload.source?.backupDir, expectedLatest.backupDir),
      commit: !!expectedLatest.commit && payload.source?.commit === expectedLatest.commit,
      dbSha256: !!expectedLatest.dbSha256 && payload.source?.db?.sha256 === expectedLatest.dbSha256,
    };
    const ok = payload.ok === true
      && payload.checklist?.satisfiedByThisEvidence === true
      && destinations.length >= 2
      && destinations.every(d => d.verified === true)
      && expectedLatest.ok === true
      && liveDestinations.every(d => d.ok === true);
    return gate({
      id: 'external-backup',
      checklist: [6],
      ok,
      status: ok ? 'pass' : 'fail',
      summary: ok ? 'External backup latest pointers match the current rollback backup.' : 'External backup evidence is stale or incomplete.',
      evidence,
      details: {
        actualDestinations: destinations.length,
        satisfiedByThisEvidence: payload.checklist?.satisfiedByThisEvidence === true,
        expectedLatest,
        recordedSourceMatchesLatest,
        destinations: destinations.map((d, index) => ({
          destinationRoot: d.destinationRoot,
          backupDir: d.backupDir,
          verified: d.verified,
          dbSha256: d.dbSha256,
          liveLatest: liveDestinations[index],
        })),
      },
    });
  } catch (err) {
    return gate({ id: 'external-backup', checklist: [6], ok: false, status: 'fail', summary: 'External backup evidence could not be parsed.', evidence, details: { error: err.message } });
  }
}

async function dailyScheduleGate(args) {
  const evidence = args.dailyScheduleEvidence || await latestEvidence('daily-backup-schedule-evidence-');
  if (!evidence) {
    return gate({
      id: 'daily-backup-schedule',
      checklist: [7],
      ok: false,
      summary: 'Missing production daily backup schedule evidence.',
      details: {
        expectedFile: 'docs/prelaunch/daily-backup-schedule-evidence-YYYY-MM-DD.json',
        required: ['cron or Task Scheduler entry', 'first successful npm run backup:daily output', 'latest-daily-backup.json path'],
      },
    });
  }
  try {
    const payload = await readJson(evidence);
    const ok = payload.ok === true
      && payload.scheduleInstalled === true
      && payload.firstRun?.ok === true
      && payload.checklist?.satisfiedByThisEvidence === true;
    return gate({
      id: 'daily-backup-schedule',
      checklist: [7],
      ok,
      status: ok ? 'pass' : 'fail',
      summary: ok ? 'Daily backup schedule evidence is present.' : 'Daily backup schedule evidence is incomplete.',
      evidence,
      details: {
        scheduleInstalled: payload.scheduleInstalled === true,
        schedule: payload.schedule || null,
        firstRun: payload.firstRun || null,
        satisfiedByThisEvidence: payload.checklist?.satisfiedByThisEvidence === true,
        errors: payload.errors || [],
      },
    });
  } catch (err) {
    return gate({ id: 'daily-backup-schedule', checklist: [7], ok: false, status: 'fail', summary: 'Daily backup schedule evidence could not be parsed.', evidence, details: { error: err.message } });
  }
}

async function browserSmokeGate(args) {
  try {
    const payload = await readJson(args.browserSmokeReport);
    const ok = payload.ok === true
      && Array.isArray(payload.views) && payload.views.length >= 9
      && Array.isArray(payload.consoleErrors) && payload.consoleErrors.length === 0
      && Array.isArray(payload.runtimeExceptions) && payload.runtimeExceptions.length === 0
      && Array.isArray(payload.failedRequests) && payload.failedRequests.length === 0;
    return gate({
      id: 'automated-browser-smoke',
      checklist: [12, 13],
      ok,
      status: ok ? 'pass' : 'fail',
      summary: ok ? 'Automated browser smoke passed.' : 'Automated browser smoke report is failing.',
      evidence: args.browserSmokeReport,
      details: {
        views: Array.isArray(payload.views) ? payload.views.length : 0,
        battleTurns: payload.battle?.battle?.turns || null,
        consoleErrors: payload.consoleErrors?.length ?? null,
        runtimeExceptions: payload.runtimeExceptions?.length ?? null,
        failedRequests: payload.failedRequests?.length ?? null,
      },
    });
  } catch (err) {
    return gate({ id: 'automated-browser-smoke', checklist: [12, 13], ok: false, status: 'fail', summary: 'Automated browser smoke report missing or invalid.', evidence: args.browserSmokeReport, details: { error: err.message } });
  }
}

async function manualE2eGate(args) {
  const evidence = args.manualE2eEvidence || await latestEvidence('manual-e2e-evidence-');
  const readinessPreflight = await manualE2eReadinessSummary();
  const shopGachaLayoutDiagnostics = await shopGachaLayoutDiagnosticsSummary();
  const manualE2eDiagnosticsFile = await latestEvidence('manual-e2e-diagnostics-');
  const manualE2eDiagnostics = summarizeManualE2eDiagnostics(
    manualE2eDiagnosticsFile ? await readJson(manualE2eDiagnosticsFile).catch(() => null) : null,
    manualE2eDiagnosticsFile,
  );
  if (!evidence) {
    return gate({
      id: 'manual-e2e-happy-path',
      checklist: [12],
      ok: false,
      summary: 'Missing manual Happy Path evidence for docs/E2E_TEST_PLAN.md.',
      details: {
        expectedFile: 'docs/prelaunch/manual-e2e-evidence-YYYY-MM-DD.json',
        artifactManifest: 'docs/E2E_ARTIFACT_MANIFEST.json',
        requiredHappyPaths: 15,
        readinessPreflight,
        shopGachaLayoutDiagnostics,
        manualE2eDiagnostics,
      },
    });
  }
  try {
    const payload = await readJson(evidence);
    const cases = Array.isArray(payload.cases) ? payload.cases : [];
    const hpCases = cases.filter(item => /^E2E-PP-HP-\d{2}$/.test(String(item.id || '')));
    const review = payload.manualReview || {};
    const artifactManifest = payload.artifactManifest || {};
    const launchReadiness = payload.launchReadiness || {};
    const publicUrl = classifyLaunchPublicUrl(payload.url);
    const payloadErrors = Array.isArray(payload.errors) ? payload.errors : [];
    const publicUrlAlreadyReported = payloadErrors.some(error => /temporary tunnel|private\/local URLs|missing public hostname/i.test(String(error || '')));
    const ok = payload.ok === true
      && payload.checklist?.satisfiedByThisEvidence === true
      && publicUrl.productionReady === true
      && Number(payload.happyPathPassed || 0) >= 15
      && hpCases.length >= 15
      && hpCases.every(item => item.status === 'pass')
      && artifactManifest.ok === true
      && Number(artifactManifest.requiredCases || 0) >= 15
      && payload.artifactsSatisfied === true
      && launchReadiness.ok === true
      && review.animationReviewed === true
      && review.rewardsReviewed === true
      && review.feelReviewed === true;
    return gate({
      id: 'manual-e2e-happy-path',
      checklist: [12],
      ok,
      status: ok ? 'pass' : 'fail',
      summary: ok ? 'Manual Happy Path evidence is present.' : 'Manual Happy Path evidence is incomplete.',
      evidence,
      details: {
        operator: payload.operator || null,
        url: payload.url || null,
        publicUrl,
        browser: payload.browser || null,
        happyPathPassed: Number(payload.happyPathPassed || 0),
        happyPathFailed: Number(payload.happyPathFailed || 0),
        happyPathMissing: Number(payload.happyPathMissing || 0),
        caseCount: hpCases.length,
        manualReview: review,
        artifactManifest: {
          file: artifactManifest.file || null,
          ok: artifactManifest.ok === true,
          requiredCases: Number(artifactManifest.requiredCases || 0),
          requiredExtensions: artifactManifest.requiredExtensions || [],
          errors: artifactManifest.errors || [],
        },
        artifactDir: payload.artifactDir || null,
        requireArtifacts: payload.requireArtifacts === true,
        artifactsSatisfied: payload.artifactsSatisfied === true,
        launchReadiness: {
          file: launchReadiness.file || null,
          ok: launchReadiness.ok === true,
          checks: launchReadiness.checks || {},
          defects: launchReadiness.defects || {},
          errors: launchReadiness.errors || [],
        },
        missingArtifacts: payload.missingArtifacts || [],
        readinessPreflight,
        shopGachaLayoutDiagnostics,
        manualE2eDiagnostics,
        satisfiedByThisEvidence: payload.checklist?.satisfiedByThisEvidence === true,
        errors: [
          ...payloadErrors,
          publicUrlAlreadyReported ? '' : publicUrl.error || '',
        ].filter(Boolean),
      },
    });
  } catch (err) {
    return gate({ id: 'manual-e2e-happy-path', checklist: [12], ok: false, status: 'fail', summary: 'Manual Happy Path evidence could not be parsed.', evidence, details: { error: err.message } });
  }
}

async function browserMatrixGate(args) {
  const evidence = args.browserMatrixEvidence || await latestEvidence('browser-matrix-evidence-');
  if (!evidence) {
    return gate({
      id: 'browser-matrix',
      checklist: [14],
      ok: false,
      summary: 'Missing Chrome/Firefox/Edge browser matrix evidence.',
      details: { expectedFile: 'docs/prelaunch/browser-matrix-evidence-YYYY-MM-DD.json', requiredBrowsers: ['Chrome', 'Firefox', 'Edge'] },
    });
  }
  try {
    const payload = await readJson(evidence);
    const browsers = payload.browsers || {};
    const ok = payload.ok === true
      && payload.checklist?.satisfiedByThisEvidence === true
      && payload.screenshotsSatisfied === true
      && ['chrome', 'firefox', 'edge'].every(key => browsers[key]?.ok === true);
    return gate({
      id: 'browser-matrix',
      checklist: [14],
      ok,
      status: ok ? 'pass' : 'fail',
      summary: ok ? 'Browser matrix evidence is present.' : 'Browser matrix evidence is incomplete.',
      evidence,
      details: {
        operator: payload.operator || null,
        url: payload.url || null,
        browsers,
        screenshotsSatisfied: payload.screenshotsSatisfied === true,
        screenshots: payload.screenshots || {},
        requireScreenshots: payload.requireScreenshots === true,
        satisfiedByThisEvidence: payload.checklist?.satisfiedByThisEvidence === true,
        errors: payload.errors || [],
      },
    });
  } catch (err) {
    return gate({ id: 'browser-matrix', checklist: [14], ok: false, status: 'fail', summary: 'Browser matrix evidence could not be parsed.', evidence, details: { error: err.message } });
  }
}

async function consoleEvidenceGate(args) {
  const evidence = args.consoleEvidence || await latestEvidence('console-evidence-');
  if (!evidence) {
    return gate({
      id: 'console-f12',
      checklist: [13],
      ok: false,
      summary: 'Missing manual/production F12 Console evidence.',
      details: {
        expectedFile: 'docs/prelaunch/console-evidence-YYYY-MM-DD.json',
        requiredPages: ['home', 'battle', 'warehouse', 'pokedex', 'training'],
      },
    });
  }
  try {
    const payload = await readJson(evidence);
    const pages = payload.pages || {};
    const requiredPages = Array.isArray(payload.requiredPages) && payload.requiredPages.length
      ? payload.requiredPages
      : ['home', 'battle', 'warehouse', 'pokedex', 'training'];
    const ok = payload.ok === true
      && payload.checklist?.satisfiedByThisEvidence === true
      && requiredPages.every(key => pages[key]?.ok === true);
    return gate({
      id: 'console-f12',
      checklist: [13],
      ok,
      status: ok ? 'pass' : 'fail',
      summary: ok ? 'Manual/production F12 Console evidence is present.' : 'Manual/production F12 Console evidence is incomplete.',
      evidence,
      details: {
        operator: payload.operator || null,
        url: payload.url || null,
        browser: payload.browser || null,
        pages,
        requiredPages,
        satisfiedByThisEvidence: payload.checklist?.satisfiedByThisEvidence === true,
        errors: payload.errors || [],
      },
    });
  } catch (err) {
    return gate({ id: 'console-f12', checklist: [13], ok: false, status: 'fail', summary: 'Manual/production F12 Console evidence could not be parsed.', evidence, details: { error: err.message } });
  }
}

async function testStatusGate(args) {
  const evidence = args.testStatusEvidence || await latestEvidence('test-status-evidence-');
  const currentInventory = await collectTestInventory();
  const currentSourceInventory = await collectLaunchSourceInventory();
  if (evidence) {
    try {
      const payload = await readJson(evidence);
      const evidenceInventory = payload.testInventory || {};
      const evidenceSourceInventory = payload.sourceInventory || {};
      const inventoryOk = evidenceInventory.hash === currentInventory.hash
        && evidenceInventory.fileCount === currentInventory.fileCount;
      const sourceInventoryOk = evidenceSourceInventory.hash === currentSourceInventory.hash
        && evidenceSourceInventory.fileCount === currentSourceInventory.fileCount;
      const ok = payload.ok === true
        && payload.checklist?.satisfiedByThisEvidence === true
        && payload.command === 'npm test'
        && payload.tests === payload.pass
        && payload.fail === 0
        && payload.skip === 0
        && payload.cancelled === 0
        && payload.todo === 0
        && inventoryOk
        && sourceInventoryOk
        && Number.isFinite(Date.parse(String(payload.testedAt || '')));
      return gate({
        id: 'test-status-recorded',
        checklist: [11],
        ok,
        status: ok ? 'pass' : 'fail',
        summary: ok ? `Test status evidence records ${payload.pass} passing npm tests.` : 'Test status evidence is incomplete.',
        evidence,
        details: {
          command: payload.command || null,
          testedAt: payload.testedAt || null,
          tests: payload.tests ?? null,
          pass: payload.pass ?? null,
          fail: payload.fail ?? null,
          skip: payload.skip ?? null,
          cancelled: payload.cancelled ?? null,
          todo: payload.todo ?? null,
          testInventory: {
            ok: inventoryOk,
            evidenceHash: evidenceInventory.hash || null,
            currentHash: currentInventory.hash,
            evidenceFileCount: evidenceInventory.fileCount ?? null,
            currentFileCount: currentInventory.fileCount,
          },
          sourceInventory: {
            ok: sourceInventoryOk,
            evidenceHash: evidenceSourceInventory.hash || null,
            currentHash: currentSourceInventory.hash,
            evidenceFileCount: evidenceSourceInventory.fileCount ?? null,
            currentFileCount: currentSourceInventory.fileCount,
            excluded: currentSourceInventory.excluded,
          },
          errors: payload.errors || [],
        },
        blocker: true,
      });
    } catch (err) {
      return gate({ id: 'test-status-recorded', checklist: [11], ok: false, status: 'fail', summary: 'Test status evidence could not be parsed.', evidence, details: { error: err.message } });
    }
  }

  try {
    const checklist = await readFile(path.join(ROOT, 'docs/LAUNCH_CHECKLIST.md'), 'utf8');
    const match = checklist.match(/(\d+)\s+tests[，,]\s*\1\s+pass[，,]\s*0\s+fail[，,]\s*0\s+skip/);
    const count = match ? Number(match[1]) : 0;
    return gate({
      id: 'test-status-recorded',
      checklist: [11],
      ok: count >= 314,
      status: count >= 314 ? 'pass' : 'missing',
      summary: count >= 314 ? `Checklist records ${count} passing tests; structured test-status evidence is missing.` : 'Checklist test status is missing or stale.',
      evidence: path.join(ROOT, 'docs/LAUNCH_CHECKLIST.md'),
      details: { recordedPassCount: count, fallback: true },
      blocker: true,
    });
  } catch (err) {
    return gate({ id: 'test-status-recorded', checklist: [11], ok: false, status: 'fail', summary: 'Could not read test status from checklist.', details: { error: err.message } });
  }
}

export async function runLaunchGate(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) return { help: usage() };

  const gates = [
    await productionEnvGate(args),
    await networkGate(args),
    await externalBackupGate(args),
    await dailyScheduleGate(args),
    await backupVerifyGate(args),
    await testStatusGate(args),
    await browserSmokeGate(args),
    await manualE2eGate(args),
    await consoleEvidenceGate(args),
    await browserMatrixGate(args),
  ];
  const blockers = gates.filter(g => g.blocker);
  const result = {
    ok: blockers.length === 0,
    status: blockers.length === 0 ? 'go' : 'no-go',
    createdAt: new Date().toISOString(),
    summary: {
      totalGates: gates.length,
      passed: gates.filter(g => g.ok).length,
      blockers: blockers.length,
      blockerIds: blockers.map(g => g.id),
    },
    gates,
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
    const result = await runLaunchGate();
    if (result.help) {
      console.log(result.help);
      process.exit(0);
    } else if (process.argv.includes('--json')) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(`[${result.ok ? 'GO' : 'NO-GO'}] launch gate: ${result.summary.passed}/${result.summary.totalGates} passed, blockers=${result.summary.blockers}`);
      for (const item of result.gates) {
        console.log(`  [${item.ok ? 'OK' : 'BLOCK'}] ${item.id}: ${item.summary}`);
      }
      if (result.report) console.log(`[OK] report: ${result.report}`);
    }
    if (!result.ok) process.exitCode = 1;
  } catch (err) {
    if (process.argv.includes('--json')) {
      console.error(JSON.stringify({ ok: false, status: 'error', error: err?.message || String(err) }, null, 2));
    } else {
      console.error(`[launch-gate] ${err?.message || err}`);
    }
    process.exit(1);
  }
}
