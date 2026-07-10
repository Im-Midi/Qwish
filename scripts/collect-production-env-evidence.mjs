#!/usr/bin/env node
import 'dotenv/config';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectEnvWarnings, collectProductionEnvErrors, isTruthyEnv } from '../server/env-guard.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const DANGEROUS_FLAGS = [
  'PET_PARADISE_ALLOW_FIRST_ADMIN',
  'PET_PARADISE_DISABLE_RATELIMIT',
  'PET_PARADISE_DISABLE_CSRF',
  'PET_PARADISE_DISABLE_MODE_GATING',
  'PET_PARADISE_DISABLE_STORE_LOCK',
  'PAYMENT_STUB_AUTO_PAID',
  'KNOWLEDGE_LADDER_FORCE_OPEN',
];

const PLACEHOLDER_SESSION_SECRETS = new Set([
  'change-me-for-local-dev',
  'test-secret',
  'ci-test-secret-32-chars-do-not-use-prod',
]);

function usage() {
  return `Usage: node scripts/collect-production-env-evidence.mjs [options]

Collects redacted launch checklist #1-#4 evidence from the current production
environment. Secret values are never written to the evidence file.

Options:
  --operator <name>             person who ran the production env check
  --report <file>               write evidence JSON
  --notes <text>                optional operator notes
  --json                        print JSON
  --help                        show this help

Example:
  NODE_ENV=production \\
  SESSION_SECRET=<32+ chars> \\
  PET_PARADISE_ADMIN_PASSWORD=<strong password> \\
  npm run prelaunch:production-env-evidence -- \\
    --operator "NG" \\
    --report docs/prelaunch/production-env-evidence-2026-06-04.json \\
    --json
`;
}

function parseArgs(argv) {
  const args = {
    operator: '',
    report: '',
    notes: '',
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--operator') args.operator = argv[++i];
    else if (arg === '--report') args.report = argv[++i];
    else if (arg === '--notes') args.notes = argv[++i];
    else if (arg === '--json') args.json = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  for (const key of ['operator', 'report', 'notes']) {
    if (args[key] && String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  if (args.report) args.report = path.resolve(ROOT, args.report);
  return args;
}

function passwordStrength(password) {
  const value = String(password || '');
  return {
    present: value.length > 0,
    lengthAtLeast12: value.length >= 12,
    hasUpper: /[A-Z]/.test(value),
    hasLower: /[a-z]/.test(value),
    hasDigit: /\d/.test(value),
    hasSymbol: /[^A-Za-z0-9]/.test(value),
    strong: value.length >= 12 && /[A-Z]/.test(value) && /[a-z]/.test(value) && /\d/.test(value) && /[^A-Za-z0-9]/.test(value),
  };
}

function sessionSecretStatus(secret) {
  const value = String(secret || '');
  return {
    present: value.length > 0,
    lengthAtLeast32: value.length >= 32,
    placeholder: PLACEHOLDER_SESSION_SECRETS.has(value),
    strong: value.length >= 32 && !PLACEHOLDER_SESSION_SECRETS.has(value),
  };
}

function collectEvidence({ env = process.env, operator = '', notes = '' } = {}) {
  const productionEnv = { ...env };
  const guardEnv = { ...productionEnv, NODE_ENV: 'production' };
  const warnings = collectEnvWarnings(guardEnv);
  const guardErrors = collectProductionEnvErrors(guardEnv);
  const dangerousFlags = DANGEROUS_FLAGS.map(key => ({
    key,
    enabled: isTruthyEnv(productionEnv[key]),
  }));
  const mysqlRequired = ['MYSQL_HOST', 'MYSQL_USER', 'MYSQL_PASSWORD', 'MYSQL_DATABASE'];
  const mysql = {
    enabled: productionEnv.DATA_STORE === 'mysql',
    requiredPresent: mysqlRequired.map(key => ({ key, present: !!productionEnv[key] })),
    passwordUsesDevDefault: productionEnv.MYSQL_PASSWORD === 'pet_paradise_dev',
  };
  const actualNodeEnv = String(productionEnv.NODE_ENV || '').trim().toLowerCase();
  const errors = [
    ...(actualNodeEnv === 'production' ? [] : ['NODE_ENV 必须为 production']),
    ...guardErrors,
  ];
  const ok = actualNodeEnv === 'production' && guardErrors.length === 0;

  return {
    ok,
    checkedAt: new Date().toISOString(),
    operator,
    notes,
    environment: {
      nodeEnv: actualNodeEnv || null,
      dataStore: productionEnv.DATA_STORE || 'json',
    },
    redacted: {
      sessionSecret: sessionSecretStatus(productionEnv.SESSION_SECRET),
      adminPassword: passwordStrength(productionEnv.PET_PARADISE_ADMIN_PASSWORD),
      dangerousFlags,
      mysql,
    },
    warnings,
    errors,
    checklist: {
      items: [1, 2, 3, 4],
      satisfiedByThisEvidence: ok,
    },
  };
}

export { collectEvidence };

if (import.meta.url === `file://${process.argv[1]}`) {
  (async () => {
    try {
      const args = parseArgs(process.argv.slice(2));
      if (args.help) {
        console.log(usage());
        return;
      }
      if (!args.operator) throw new Error('--operator is required');

      const evidence = collectEvidence({ operator: args.operator, notes: args.notes });
      if (args.report) {
        await mkdir(path.dirname(args.report), { recursive: true });
        await writeFile(args.report, `${JSON.stringify(evidence, null, 2)}\n`);
      }
      if (args.json) console.log(JSON.stringify(evidence, null, 2));
      else if (evidence.ok) console.log(`[OK] production env evidence: operator=${evidence.operator}`);
      else console.error(`[NO-GO] production env evidence incomplete: ${evidence.errors.join('; ')}`);
      process.exitCode = evidence.ok ? 0 : 1;
    } catch (err) {
      console.error(`[production-env-evidence] ${err?.message || err}`);
      process.exitCode = 1;
    }
  })();
}
