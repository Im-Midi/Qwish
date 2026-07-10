#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { prepareManualE2eFixtures } from './prepare-manual-e2e-fixtures.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_REPORT_FILE = path.join(ROOT, `docs/prelaunch/manual-e2e-api-readiness-${shanghaiDateLabel()}.json`);
const QA_PASSWORD = 'Test123!';
const RESERVED_NEW_USER_PHONE = '13800000001';
const ZODIAC_BLOCKED_IDS = new Set((JSON.parse(await readFile(path.join(ROOT, 'server/data/creatures.json'), 'utf8')).creatures || [])
  .filter(creature => creature.fusionOnly || creature.isZodiacSpecial || creature.zodiac)
  .map(creature => Number(creature.id)));

function usage() {
  return `Usage: node scripts/check-manual-e2e-api-readiness.mjs [options]

Runs a temporary local server with manual E2E fixtures and probes high-risk
Happy Path APIs. This is a non-gating preflight: it does not replace human
Happy Path screenshots, animation/reward/feel review, or launch signoff.

Options:
  --report <file>      report path, default docs/prelaunch/manual-e2e-api-readiness-YYYY-MM-DD.json
  --keep-server        keep temp server/data directory for debugging
  --json               print JSON payload
  --help               show this help
`;
}

function shanghaiDateLabel() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function parseArgs(argv) {
  const args = {
    report: DEFAULT_REPORT_FILE,
    keepServer: false,
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--report') args.report = argv[++i];
    else if (arg === '--keep-server') args.keepServer = true;
    else if (arg === '--json') args.json = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!args.report || String(args.report).startsWith('-')) throw new Error('--report requires a value');
  args.report = path.resolve(ROOT, args.report);
  return args;
}

async function sleep(ms) {
  await new Promise(resolve => setTimeout(resolve, ms));
}

async function findFreePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

async function startTempServer(dbFile, dataDir) {
  const port = await findFreePort();
  const child = spawn(process.execPath, ['server/index.mjs'], {
    cwd: ROOT,
    env: {
      ...process.env,
      NODE_ENV: 'development',
      PORT: String(port),
      PET_PARADISE_DATA_DIR: dataDir,
      PET_PARADISE_DB_FILE: dbFile,
      SESSION_SECRET: 'manual-e2e-api-readiness-secret-32-characters',
      PET_PARADISE_ADMIN_PASSWORD: 'ManualE2eApi_2026!',
      PET_PARADISE_ALLOW_FIRST_ADMIN: '0',
      PET_PARADISE_DISABLE_RATELIMIT: '1',
      PET_PARADISE_DISABLE_CSRF: '0',
      PET_PARADISE_DISABLE_MODE_GATING: '1',
      DATA_STORE: 'json',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout.on('data', d => { logs += d; });
  child.stderr.on('data', d => { logs += d; });

  const baseUrl = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 150; i += 1) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return { baseUrl, child, logs: () => logs };
    } catch {}
    await sleep(80);
  }
  child.kill('SIGTERM');
  throw new Error(`temporary server did not start:\n${logs}`);
}

function parseSetCookieHeaders(headers) {
  if (typeof headers.getSetCookie === 'function') return headers.getSetCookie();
  const raw = headers.get('set-cookie');
  return raw ? [raw] : [];
}

class ApiClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.cookies = new Map();
    this.csrfToken = '';
  }

  cookieHeader() {
    return [...this.cookies.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
  }

  rememberCookies(headers) {
    for (const setCookie of parseSetCookieHeaders(headers)) {
      const first = String(setCookie || '').split(';')[0];
      const eq = first.indexOf('=');
      if (eq > 0) this.cookies.set(first.slice(0, eq), first.slice(eq + 1));
    }
  }

  async ensureCsrf() {
    if (this.csrfToken) return;
    const out = await this.request('GET', '/api/csrf', undefined, { skipCsrf: true });
    this.csrfToken = out.body?.csrfToken || '';
  }

  async request(method, route, body, { skipCsrf = false } = {}) {
    const upper = String(method || 'GET').toUpperCase();
    if (!skipCsrf && !['GET', 'HEAD', 'OPTIONS'].includes(upper)) await this.ensureCsrf();
    const headers = { 'Content-Type': 'application/json' };
    const cookie = this.cookieHeader();
    if (cookie) headers.Cookie = cookie;
    if (this.csrfToken && !['GET', 'HEAD', 'OPTIONS'].includes(upper)) headers['x-csrf-token'] = this.csrfToken;
    const res = await fetch(`${this.baseUrl}${route}`, {
      method: upper,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    this.rememberCookies(res.headers);
    let parsed = null;
    const text = await res.text();
    if (text) {
      try { parsed = JSON.parse(text); } catch { parsed = { text }; }
    }
    if (parsed?.csrfToken) this.csrfToken = parsed.csrfToken;
    return { status: res.status, ok: res.ok, body: parsed, text };
  }

  get(route) {
    return this.request('GET', route);
  }

  post(route, body) {
    return this.request('POST', route, body);
  }

  patch(route, body) {
    return this.request('PATCH', route, body);
  }

  async login(phone, password = QA_PASSWORD) {
    return this.post('/api/login', { phone, password });
  }
}

function responseSummary(out) {
  const body = out?.body || {};
  const summary = { status: out?.status };
  if (body.error) summary.error = body.error;
  if (body.code) summary.code = body.code;
  if (body.user) {
    summary.user = {
      id: body.user.id,
      username: body.user.username,
      phone: body.user.phone,
      pokemonCount: body.user.pokemon?.length || 0,
      bagCount: body.user.bag?.length || 0,
      totalAnswered: body.user.learning?.totalAnswered || 0,
      openedStarterBall: body.user.openedStarterBall,
    };
  }
  if (body.summary) summary.summary = body.summary;
  if (body.dayClaimed) summary.dayClaimed = body.dayClaimed;
  if (body.streak != null) summary.streak = body.streak;
  if (body.newStreak != null) summary.newStreak = body.newStreak;
  if (body.pool != null) summary.pool = body.pool;
  if (body.singleCost != null) summary.singleCost = body.singleCost;
  if (body.tenCost != null) summary.tenCost = body.tenCost;
  if (body.rarityWeight) summary.rarityWeight = body.rarityWeight;
  return summary;
}

function check(id, description, ok, details = {}) {
  return { id, description, ok: !!ok, details };
}

function activePets(user = {}) {
  return (user.pokemon || []).filter(pet => pet.active);
}

async function runApiChecks(baseUrl, fixtureReport) {
  const checks = [];

  const registerClient = new ApiClient(baseUrl);
  const register = await registerClient.post('/api/register', {
    phone: RESERVED_NEW_USER_PHONE,
    password: QA_PASSWORD,
    passwordConfirm: QA_PASSWORD,
    username: 'qa_new_manual_api',
    age: 9,
    grade: 3,
  });
  checks.push(check('HP-01-register-reserved-phone', 'Reserved HP-01 phone can register in the prepared temp DB.', register.ok && register.body?.user?.phone === RESERVED_NEW_USER_PHONE, {
    response: responseSummary(register),
    user: register.body?.user ? { id: register.body.user.id, phone: register.body.user.phone, username: register.body.user.username, openedStarterBall: register.body.user.openedStarterBall } : null,
  }));

  const bound = new ApiClient(baseUrl);
  const loginBound = await bound.login('13800000002');
  checks.push(check('auth-login-bound-fixture', 'qa_bound_001 can log in with the documented QA password.', loginBound.ok && loginBound.body?.user?.phone === '13800000002', {
    response: responseSummary(loginBound),
  }));

  const meBefore = await bound.get('/api/me');
  const inactive = (meBefore.body?.user?.pokemon || []).find(pet => !pet.active);
  const switchActive = inactive ? await bound.post('/api/me/active-pet', { instanceId: inactive.instanceId }) : { status: 0, body: null };
  const switchedActivePets = activePets(switchActive.body?.user);
  checks.push(check('HP-09-active-switch', 'Warehouse active-pet switch returns exactly one active pet matching the chosen instance.', switchActive.ok && switchedActivePets.length === 1 && switchedActivePets[0]?.instanceId === inactive?.instanceId, {
    chosenInstanceId: inactive?.instanceId || null,
    response: responseSummary(switchActive),
    activePets: switchedActivePets.map(pet => ({ instanceId: pet.instanceId, pokemonId: pet.pokemonId })),
  }));

  const renameDup = await bound.patch('/api/me/username', { username: '小明' });
  checks.push(check('HP-10-username-duplicate', 'Username collision fixture returns 409 before consuming rename-card state.', renameDup.status === 409 && /用户名|使用|存在/.test(renameDup.body?.error || ''), {
    response: responseSummary(renameDup),
  }));

  const pokedex = await bound.get('/api/pokedex');
  checks.push(check('HP-11-pokedex-total', 'Pokedex API returns all 438 original creatures and captured fixture entries.', pokedex.ok && Number(pokedex.body?.summary?.total || 0) === 438 && Number(pokedex.body?.summary?.caughtCount || 0) >= 5, {
    summary: pokedex.body?.summary || null,
    entryCount: pokedex.body?.entries?.length || 0,
  }));

  const signinStatus = await bound.get('/api/signin/status');
  const signinToday = await bound.post('/api/signin/today', {});
  const signinRepeat = await bound.post('/api/signin/today', {});
  checks.push(check('HP-12-signin-repeat-guard', 'Signin can be claimed once and repeat claim is rejected.', signinStatus.ok && signinStatus.body?.canSignToday === true && signinToday.ok && signinToday.body?.dayClaimed === 1 && signinRepeat.status === 409, {
    before: {
      streak: signinStatus.body?.streak,
      totalSignIns: signinStatus.body?.totalSignIns,
      canSignToday: signinStatus.body?.canSignToday,
      claimedCount: (signinStatus.body?.claimed || []).filter(Boolean).length,
    },
    claim: responseSummary(signinToday),
    repeat: responseSummary(signinRepeat),
  }));

  const endgame = new ApiClient(baseUrl);
  const loginEndgame = await endgame.login('13800000003');
  const streakStatus = await endgame.get('/api/streak/status');
  const streakClaim = await endgame.post('/api/streak/claim/3', {});
  const streakRepeat = await endgame.post('/api/streak/claim/3', {});
  const tier3 = (streakStatus.body?.tiers || []).find(tier => Number(tier.tier) === 3);
  checks.push(check('HP-12-streak-tier-claim', 'Endgame fixture can claim tier-3 streak reward once and repeat claim is rejected.', loginEndgame.ok && streakStatus.ok && tier3?.canClaim === true && streakClaim.ok && streakRepeat.status === 409, {
    login: responseSummary(loginEndgame),
    before: { streak: streakStatus.body?.streak, tier3 },
    claim: responseSummary(streakClaim),
    repeat: responseSummary(streakRepeat),
  }));

  const wildEncounters = [];
  for (let i = 0; i < 12; i += 1) {
    wildEncounters.push(await bound.get('/api/wild/encounter?regionId=grassland'));
  }
  const wildIds = wildEncounters.map(item => Number(item.body?.creature?.id || item.body?.pokemon?.id || 0)).filter(Boolean);
  const zodiacWildIds = wildIds.filter(id => ZODIAC_BLOCKED_IDS.has(id));
  checks.push(check('HP-06-wild-encounters-no-zodiac', 'Wild encounter API samples regular creatures only; 12 zodiac/fusion-only pets stay out of wild capture.', wildEncounters.every(item => item.ok && item.body?.mode === 'creature') && zodiacWildIds.length === 0, {
    sampleCount: wildEncounters.length,
    sampledCreatureIds: wildIds,
    zodiacWildIds,
    failedResponses: wildEncounters.filter(item => !item.ok).map(responseSummary),
  }));

  const freshBound = new ApiClient(baseUrl);
  await freshBound.login('13800000002');
  const invalidCatch = await freshBound.post('/api/wild/catch', { encounterId: 'missing-encounter', ball: 'poke-ball' });
  checks.push(check('HP-06-wild-catch-current-encounter-required', 'Wild catch rejects stale or missing encounter state.', invalidCatch.status === 409, {
    response: responseSummary(invalidCatch),
  }));

  const gachaInfo = await bound.get('/api/gacha/info');
  checks.push(check('cross-cutting-gacha-info', 'Gacha info API exposes pool size, prices and rarity weights for UI disclosure.', gachaInfo.ok && Number(gachaInfo.body?.pool || 0) > 0 && typeof gachaInfo.body?.rarityWeight === 'object', {
    body: responseSummary(gachaInfo),
  }));

  const logout = await bound.post('/api/logout', {});
  const afterLogout = await bound.get('/api/me');
  const relogin = await bound.login('13800000002');
  checks.push(check('HP-15-logout-login-recovery', 'Logout clears session and phone login restores persisted pet/bag/learning state.', logout.ok && afterLogout.body?.user === null && relogin.ok && (relogin.body?.user?.pokemon || []).length >= 5 && (relogin.body?.user?.bag || []).length >= 4, {
    logout: responseSummary(logout),
    afterLogout: afterLogout.body,
    reloginUser: relogin.body?.user ? {
      pokemonCount: relogin.body.user.pokemon?.length || 0,
      bagCount: relogin.body.user.bag?.length || 0,
      totalAnswered: relogin.body.user.learning?.totalAnswered || 0,
    } : null,
  }));

  checks.push(check('fixture-readiness-summary', 'Manual E2E fixture report remains fully ready and explicitly non-replacing.', fixtureReport?.ok === true && fixtureReport?.hpReadinessSummary?.failed === 0 && fixtureReport?.invariants?.replacesManualEvidence === false && fixtureReport?.invariants?.replacesManualSignoff === false, {
    hpReadinessSummary: fixtureReport?.hpReadinessSummary || null,
    invariants: fixtureReport?.invariants || null,
  }));

  return checks;
}

async function stopChild(child) {
  if (!child || child.killed) return;
  child.kill('SIGTERM');
  await Promise.race([
    new Promise(resolve => child.once('exit', resolve)),
    sleep(1000).then(() => {
      if (!child.killed) child.kill('SIGKILL');
    }),
  ]);
}

async function run(options = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'pet-paradise-manual-e2e-api-'));
  const dataDir = path.join(dir, 'data');
  const dbFile = path.join(dataDir, 'db.json');
  let server = null;
  try {
    await mkdir(dataDir, { recursive: true });
    await writeFile(dbFile, `${JSON.stringify({
      users: [],
      nextUserId: 1,
      audit: [],
      clientErrors: [],
      schools: [],
      inviteCodes: [],
      inviteBindings: [],
      userWallets: [],
    }, null, 2)}\n`);
    const fixtureReport = await prepareManualE2eFixtures({
      dbFile,
      report: path.join(dir, 'manual-e2e-fixtures.json'),
      apply: true,
    });
    server = await startTempServer(dbFile, dataDir);
    const checks = await runApiChecks(server.baseUrl, fixtureReport);
    const failed = checks.filter(item => !item.ok);
    const result = {
      ok: failed.length === 0,
      status: failed.length === 0 ? 'ready' : 'blocked',
      createdAt: new Date().toISOString(),
      baseUrl: server.baseUrl,
      tempDataDir: options.keepServer ? dataDir : null,
      reportFile: path.relative(ROOT, options.report),
      replacesManualEvidence: false,
      replacesManualSignoff: false,
      fixtureReport: {
        ok: fixtureReport.ok,
        file: 'temp/manual-e2e-fixtures.json',
        hpReadinessSummary: fixtureReport.hpReadinessSummary,
        invariants: fixtureReport.invariants,
      },
      checkSummary: {
        total: checks.length,
        passed: checks.filter(item => item.ok).length,
        failed: failed.length,
        failedIds: failed.map(item => item.id),
      },
      checks,
      diagnostics: {
        serverLogsTail: failed.length ? server.logs().split('\n').slice(-40).join('\n') : '',
      },
      errors: failed.map(item => `${item.id}: ${item.description}`),
    };
    await mkdir(path.dirname(options.report), { recursive: true });
    await writeFile(options.report, `${JSON.stringify(result, null, 2)}\n`);
    return result;
  } finally {
    if (!options.keepServer) {
      await stopChild(server?.child);
      await rm(dir, { recursive: true, force: true });
    }
  }
}

async function main() {
  try {
    const args = parseArgs(process.argv.slice(2));
    if (args.help) {
      process.stdout.write(usage());
      return;
    }
    const result = await run(args);
    if (args.json) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    else {
      process.stdout.write(`Manual E2E API readiness ${result.ok ? 'ready' : 'blocked'} (${result.checkSummary.passed}/${result.checkSummary.total}). Report: ${result.reportFile}\n`);
      if (result.errors.length) process.stderr.write(`${result.errors.join('\n')}\n`);
    }
    if (!result.ok) process.exitCode = 1;
  } catch (error) {
    process.stderr.write(`${error.stack || error.message}\n`);
    process.exitCode = 1;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
}
