#!/usr/bin/env node
import bcrypt from 'bcryptjs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultBattleStats, defaultProfile, normalizeUser } from '../server/store/index.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_DB_FILE = path.join(ROOT, 'server/data/db.json');
const DEFAULT_REPORT_FILE = path.join(ROOT, `docs/prelaunch/manual-e2e-fixtures-${shanghaiDateLabel()}.json`);
const RESERVED_NEW_USER_PHONE = '13800000001';
const QA_PASSWORD = 'Test123!';

const QA_USERS = [
  {
    username: 'qa_new_001',
    phone: null,
    purpose: 'Reserved baseline account; HP-01 uses 13800000001 as a phone that must not exist yet.',
    mode: 'fresh',
  },
  {
    username: 'qa_bound_001',
    phone: '13800000002',
    purpose: 'Bound account with five regular pets, capture items, wrongbook, signin and full state for HP-03..HP-15.',
    mode: 'bound',
  },
  {
    username: 'qa_endgame_001',
    phone: '13800000003',
    purpose: 'High-level account for ancient ruins and evolved challenge Happy Paths.',
    mode: 'endgame',
  },
  {
    username: 'qa_teacher_001',
    phone: '13800000005',
    purpose: 'Teacher-position account for role/binding regression checks.',
    mode: 'teacher',
  },
  {
    username: '小明',
    phone: '13800000004',
    purpose: 'Name collision fixture for HP-10 username_taken.',
    mode: 'collision',
  },
];

const HP_COVERAGE = [
  { id: 'E2E-PP-HP-01', fixture: 'Ensures phone 13800000001 is absent before registration.' },
  { id: 'E2E-PP-HP-02', fixture: 'qa_new_001 remains unopened for onboarding reference; HP-01 registered user performs the actual starter-ball flow.' },
  { id: 'E2E-PP-HP-03', fixture: 'qa_bound_001 has an active level 1 pet with exp 0.' },
  { id: 'E2E-PP-HP-04', fixture: 'qa_bound_001 includes three wrongbook entries.' },
  { id: 'E2E-PP-HP-05', fixture: 'qa_bound_001 includes a level 5 active-ready pet and uncleared pathProgress.' },
  { id: 'E2E-PP-HP-06', fixture: 'qa_bound_001 has regular capture balls and level 5+ pets.' },
  { id: 'E2E-PP-HP-07', fixture: 'qa_endgame_001 has an active level 55 pet and evolvedChallenge failCount 0.' },
  { id: 'E2E-PP-HP-08', fixture: 'qa_endgame_001 starts before the three-failure lock so the operator can observe the full transition.' },
  { id: 'E2E-PP-HP-09', fixture: 'qa_bound_001 has at least five warehouse pets for active switching.' },
  { id: 'E2E-PP-HP-10', fixture: 'qa_bound_001 exists and username 小明 is occupied by another user.' },
  { id: 'E2E-PP-HP-11', fixture: 'qa_bound_001 has caught regular pets and a pokedex object.' },
  { id: 'E2E-PP-HP-12', fixture: 'qa_bound_001 signin and streak reward state is reset for operator/mock-time checks.' },
  { id: 'E2E-PP-HP-13', fixture: 'qa_bound_001 has stable state for weekend-banner checks.' },
  { id: 'E2E-PP-HP-14', fixture: 'qa_bound_001 has full desktop-state data for layout switching.' },
  { id: 'E2E-PP-HP-15', fixture: 'qa_bound_001 has active pet, warehouse, learning state and bag data for logout/login recovery.' },
];

function usage() {
  return `Usage: node scripts/prepare-manual-e2e-fixtures.mjs [options]

Prepares JSON-DB QA accounts for the 15 manual Happy Path checks in
docs/E2E_TEST_PLAN.md. Defaults to dry-run; pass --apply to write the DB.

Options:
  --db-file <file>       JSON DB file, default server/data/db.json
  --report <file>        report path, default docs/prelaunch/manual-e2e-fixtures-YYYY-MM-DD.json
  --apply                write the DB file; otherwise dry-run only
  --json                 print JSON payload
  --help                 show this help

Examples:
  npm run prelaunch:manual-e2e-fixtures -- --json
  npm run prelaunch:manual-e2e-fixtures -- \\
    --db-file server/data/db.json \\
    --apply \\
    --report docs/prelaunch/manual-e2e-fixtures-$(date +%F).json \\
    --json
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
    dbFile: DEFAULT_DB_FILE,
    report: DEFAULT_REPORT_FILE,
    apply: false,
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') args.help = true;
    else if (arg === '--db-file') args.dbFile = argv[++i];
    else if (arg === '--report') args.report = argv[++i];
    else if (arg === '--apply') args.apply = true;
    else if (arg === '--json') args.json = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  for (const key of ['dbFile', 'report']) {
    if (!args[key] || String(args[key]).startsWith('-')) throw new Error(`--${key} requires a value`);
  }
  args.dbFile = path.resolve(ROOT, args.dbFile);
  args.report = path.resolve(ROOT, args.report);
  return args;
}

async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'));
}

function regularCreatures(creaturePayload) {
  const creatures = creaturePayload.creatures || [];
  return creatures
    .filter(creature => Number.isInteger(Number(creature.id)))
    .filter(creature => !creature.fusionOnly && !creature.isZodiacSpecial && !creature.zodiac)
    .sort((a, b) => Number(a.id) - Number(b.id));
}

function itemByName(itemsPayload, name) {
  const items = Array.isArray(itemsPayload) ? itemsPayload : (itemsPayload.items || []);
  const item = items.find(candidate => candidate.name === name);
  if (!item) throw new Error(`Missing item fixture: ${name}`);
  return item;
}

function bagEntry(itemsPayload, name, qty) {
  const item = itemByName(itemsPayload, name);
  return {
    id: item.id,
    name: item.name,
    displayName: item.displayName || item.name,
    category: item.category || 'qa-fixture',
    cost: item.cost || 0,
    effect: item.effect || '',
    sprite: item.sprite || `/assets/items/${item.id}.png`,
    qty,
  };
}

function qaBag(itemsPayload, mode) {
  if (mode === 'fresh') return [];
  const entries = [
    bagEntry(itemsPayload, 'poke-ball', mode === 'endgame' ? 12 : 8),
    bagEntry(itemsPayload, 'great-ball', mode === 'endgame' ? 8 : 4),
    bagEntry(itemsPayload, 'ultra-ball', mode === 'endgame' ? 5 : 2),
    bagEntry(itemsPayload, 'potion', 8),
  ];
  const optionalNames = ['rare-candy', 'exp-candy-s', 'rename-card'];
  for (const name of optionalNames) {
    try {
      entries.push(bagEntry(itemsPayload, name, name === 'rename-card' ? 2 : 5));
    } catch {
      // Some historical item catalogs omit these exact helper names; the core
      // Happy Path prerequisites are still covered by balls, pets and state.
    }
  }
  return entries;
}

function makePet(creature, { level, exp = 0, active = false, slot, source = 'manual-e2e-fixture' }) {
  return {
    instanceId: `qa-${creature.id}-${slot}`,
    pokemonId: Number(creature.id),
    nickname: creature.displayName || creature.name || `精灵${creature.id}`,
    level,
    exp,
    friendship: 60,
    obtainedAt: '2026-06-05T00:00:00.000Z',
    source,
    active,
    evolutionHistory: [],
    stars: 0,
    starHistory: [],
    evolutionMaxed: false,
    rarityShift: 0,
    equipment: {},
  };
}

function pokedexForPets(pets) {
  return Object.fromEntries(pets.map(pet => [String(pet.pokemonId), {
    pokemonId: pet.pokemonId,
    seenCount: 1,
    caughtCount: 1,
    firstSeenAt: pet.obtainedAt,
    firstCaughtAt: pet.obtainedAt,
  }]));
}

function wrongBookEntries() {
  return [1, 2, 3].map(index => ({
    id: `qa-wrong-${index}`,
    type: 'single-choice',
    subject: '语文',
    knowledgePoint: `manual-e2e.wrongbook.${index}`,
    question: `人工 E2E 错题本夹具题 ${index}`,
    answer: 'A',
    given: 'B',
    mastered: false,
    createdAt: '2026-06-05T00:00:00.000Z',
  }));
}

function baseUser({ id, username, phone, passwordHash, nowIso }) {
  return {
    id,
    username,
    passwordHash,
    role: 'student',
    openedStarterBall: false,
    pokemon: [],
    bag: [],
    createdAt: nowIso,
    profile: defaultProfile(),
    learning: {
      totalAnswered: 0,
      correctAnswered: 0,
      streak: 0,
      bestStreak: 0,
      wrongBook: [],
      sessions: [],
      streakRewards: { 3: false, 7: false, 14: false, 30: false },
    },
    daily: { date: shanghaiDateLabel(), answered: 0, correct: 0, claimed: false },
    pathProgress: {},
    pokedex: {},
    schoolId: null,
    schoolRole: null,
    disabled: false,
    battleStats: defaultBattleStats(),
    mode: 'casual',
    parentalConsent: false,
    guardianUserIds: [],
    teacherUserId: null,
    signin: { lastDay: null, streak: 0, totalSignIns: 0, claimed: Array(7).fill(false) },
    creatures: [],
    teacherNotes: [],
    phone,
    gradeLevel: 3,
    position: 'student',
    avatarId: 1,
    guardianUserId: null,
    dependentUserIds: [],
    dailyPlayTimeLimitMin: null,
    todayPlayTimeMin: 0,
    todayPlayDate: null,
    coins: 0,
    equipment: [],
    bound: true,
    evolvedChallenge: { date: shanghaiDateLabel(), failCount: 0 },
    equipmentInventory: [],
    membership: { tier: 'free', expiresAt: null, autoRenew: false, purchasedAt: null, history: [] },
    meta: { manualE2eFixture: true, preparedAt: nowIso },
    apiTokens: [],
  };
}

function decorateUser(user, fixture, creatures, itemsPayload) {
  if (fixture.mode === 'fresh') {
    user.bound = false;
    user.openedStarterBall = false;
    user.gradeLevel = null;
    user.position = null;
    return normalizeUser(user);
  }

  if (fixture.mode === 'collision') {
    user.openedStarterBall = true;
    user.pokemon = [makePet(creatures[8], { level: 3, active: true, slot: 'collision' })];
    user.bag = qaBag(itemsPayload, 'bound');
    user.pokedex = pokedexForPets(user.pokemon);
    return normalizeUser(user);
  }

  if (fixture.mode === 'teacher') {
    user.role = 'teacher';
    user.position = 'teacher';
    user.schoolRole = 'teacher';
    user.schoolId = 'qa-school-001';
    user.openedStarterBall = true;
    user.pokemon = [makePet(creatures[7], { level: 6, active: true, slot: 'teacher' })];
    user.bag = qaBag(itemsPayload, 'bound');
    user.pokedex = pokedexForPets(user.pokemon);
    return normalizeUser(user);
  }

  if (fixture.mode === 'endgame') {
    user.openedStarterBall = true;
    user.coins = 3000;
    user.pokemon = [
      makePet(creatures[20], { level: 55, active: true, slot: 'endgame-a' }),
      makePet(creatures[21], { level: 52, slot: 'endgame-b' }),
      makePet(creatures[22], { level: 50, slot: 'endgame-c' }),
    ];
    user.bag = qaBag(itemsPayload, 'endgame');
    user.pokedex = pokedexForPets(user.pokemon);
    user.learning.totalAnswered = 120;
    user.learning.correctAnswered = 105;
    user.learning.streak = 3;
    user.learning.bestStreak = 7;
    user.evolvedChallenge = { date: shanghaiDateLabel(), failCount: 0 };
    user.pathProgress = { ruins: { unlocked: true, cleared: false, lastVisitedAt: null } };
    return normalizeUser(user);
  }

  user.openedStarterBall = true;
  user.coins = 1200;
  user.pokemon = [
    makePet(creatures[0], { level: 1, exp: 0, active: true, slot: 'bound-a' }),
    makePet(creatures[1], { level: 5, slot: 'bound-b' }),
    makePet(creatures[2], { level: 6, slot: 'bound-c' }),
    makePet(creatures[3], { level: 8, slot: 'bound-d' }),
    makePet(creatures[4], { level: 12, slot: 'bound-e' }),
  ];
  user.bag = qaBag(itemsPayload, 'bound');
  user.pokedex = pokedexForPets(user.pokemon);
  user.learning.totalAnswered = 20;
  user.learning.correctAnswered = 17;
  user.learning.streak = 2;
  user.learning.bestStreak = 3;
  user.learning.wrongBook = wrongBookEntries();
  user.pathProgress = { chineseAcademy: { cleared: false } };
  user.signin = { lastDay: null, streak: 0, totalSignIns: 0, claimed: Array(7).fill(false) };
  return normalizeUser(user);
}

function nextUserId(users) {
  return users.reduce((max, user) => Math.max(max, Number(user.id) || 0), 0) + 1;
}

function upsertUser(users, fixture, passwordHash, creatures, itemsPayload, nowIso) {
  const existingIndex = users.findIndex(user => user.username === fixture.username || (fixture.phone && user.phone === fixture.phone));
  const existing = existingIndex >= 0 ? users[existingIndex] : null;
  const id = existing?.id || nextUserId(users);
  const user = {
    ...baseUser({ id, username: fixture.username, phone: fixture.phone, passwordHash, nowIso }),
    ...(existing || {}),
    id,
    username: fixture.username,
    phone: fixture.phone,
    passwordHash,
    meta: { ...(existing?.meta || {}), manualE2eFixture: true, preparedAt: nowIso },
  };
  const prepared = decorateUser(user, fixture, creatures, itemsPayload);
  if (existingIndex >= 0) users[existingIndex] = prepared;
  else users.push(prepared);
  return { action: existingIndex >= 0 ? 'updated' : 'created', user: prepared };
}

function assertNoZodiacPets(users, zodiacIds) {
  const seededUsers = users.filter(user => user.meta?.manualE2eFixture);
  const violations = [];
  for (const user of seededUsers) {
    for (const pet of user.pokemon || []) {
      if (zodiacIds.has(Number(pet.pokemonId))) violations.push({ username: user.username, pokemonId: Number(pet.pokemonId) });
    }
  }
  return violations;
}

function findUser(users, username) {
  return users.find(user => user.username === username) || null;
}

function hasBagItem(user, names, minQty = 1) {
  const accepted = new Set(Array.isArray(names) ? names : [names]);
  return (user?.bag || []).some(item => accepted.has(item.name) && Number(item.qty || 0) >= minQty);
}

function activePet(user) {
  return (user?.pokemon || []).find(pet => pet.active) || null;
}

function readinessCheck(id, description, ok, details = {}) {
  return { id, description, ok: !!ok, details };
}

function buildHpReadinessChecks({ users, creaturePayload, regularCreatures: creatures, zodiacIds }) {
  const allCreatures = creaturePayload.creatures || [];
  const bound = findUser(users, 'qa_bound_001');
  const endgame = findUser(users, 'qa_endgame_001');
  const teacher = findUser(users, 'qa_teacher_001');
  const collision = findUser(users, '小明');
  const fresh = findUser(users, 'qa_new_001');
  const boundActive = activePet(bound);
  const endgameActive = activePet(endgame);
  const typeCount = new Set(allCreatures.flatMap(creature => creature.types || [])).size;
  const fixtureUsers = [fresh, bound, endgame, teacher, collision].filter(Boolean);
  const zodiacFixturePets = fixtureUsers.flatMap(user => (user.pokemon || [])
    .filter(pet => zodiacIds.has(Number(pet.pokemonId)))
    .map(pet => ({ username: user.username, pokemonId: Number(pet.pokemonId) })));

  return [
    readinessCheck('E2E-PP-HP-01', 'Reserved registration phone is absent and fresh QA account stays unopened.', !users.some(user => user.phone === RESERVED_NEW_USER_PHONE) && fresh?.openedStarterBall === false, {
      reservedPhone: RESERVED_NEW_USER_PHONE,
      freshUser: fresh ? { username: fresh.username, openedStarterBall: !!fresh.openedStarterBall, bound: !!fresh.bound } : null,
    }),
    readinessCheck('E2E-PP-HP-02', 'Onboarding can be reviewed from an unopened fresh fixture.', fresh?.openedStarterBall === false && (fresh?.pokemon || []).length === 0, {
      pokemonCount: fresh?.pokemon?.length ?? null,
    }),
    readinessCheck('E2E-PP-HP-03', 'Training starts from a level 1 active pet with zero exp.', boundActive?.level === 1 && Number(boundActive?.exp || 0) === 0, {
      activePet: boundActive ? { instanceId: boundActive.instanceId, level: boundActive.level, exp: boundActive.exp } : null,
    }),
    readinessCheck('E2E-PP-HP-04', 'Wrongbook fixture has three unmastered review items.', (bound?.learning?.wrongBook || []).filter(item => item.mastered !== true).length >= 3, {
      wrongBookCount: bound?.learning?.wrongBook?.length ?? null,
    }),
    readinessCheck('E2E-PP-HP-05', 'Dungeon review has a level 5+ pet and uncleared Chinese academy progress.', (bound?.pokemon || []).some(pet => Number(pet.level || 0) >= 5) && bound?.pathProgress?.chineseAcademy?.cleared === false, {
      level5PlusPets: (bound?.pokemon || []).filter(pet => Number(pet.level || 0) >= 5).length,
      chineseAcademy: bound?.pathProgress?.chineseAcademy || null,
    }),
    readinessCheck('E2E-PP-HP-06', 'Wild beginner capture has capture cards and level 5+ pets.', hasBagItem(bound, ['poke-ball', 'great-ball', 'ultra-ball']) && (bound?.pokemon || []).some(pet => Number(pet.level || 0) >= 5), {
      captureItems: (bound?.bag || []).filter(item => ['poke-ball', 'great-ball', 'ultra-ball'].includes(item.name)).map(item => ({ name: item.name, qty: item.qty })),
    }),
    readinessCheck('E2E-PP-HP-07', 'Ancient ruins failure review has a level 50+ active pet and unlocked ruins.', Number(endgameActive?.level || 0) >= 50 && endgame?.pathProgress?.ruins?.unlocked === true && Number(endgame?.evolvedChallenge?.failCount || 0) === 0, {
      activePet: endgameActive ? { instanceId: endgameActive.instanceId, level: endgameActive.level } : null,
      ruins: endgame?.pathProgress?.ruins || null,
      evolvedChallenge: endgame?.evolvedChallenge || null,
    }),
    readinessCheck('E2E-PP-HP-08', 'Three-failure lock review starts before lockout so the transition can be observed.', Number(endgame?.evolvedChallenge?.failCount || 0) === 0, {
      failCount: endgame?.evolvedChallenge?.failCount ?? null,
    }),
    readinessCheck('E2E-PP-HP-09', 'Warehouse active switch has at least five pets and exactly one active pet.', (bound?.pokemon || []).length >= 5 && (bound?.pokemon || []).filter(pet => pet.active).length === 1, {
      pokemonCount: bound?.pokemon?.length ?? null,
      activeCount: (bound?.pokemon || []).filter(pet => pet.active).length,
    }),
    readinessCheck('E2E-PP-HP-10', 'Username collision and rename-card prerequisites are present.', Boolean(collision) && hasBagItem(bound, 'rename-card'), {
      collisionUsername: collision?.username || null,
      renameCards: (bound?.bag || []).filter(item => item.name === 'rename-card').map(item => ({ qty: item.qty })),
    }),
    readinessCheck('E2E-PP-HP-11', 'Pokedex review has 438 original creatures, 18 types and captured entries.', allCreatures.length === 438 && typeCount >= 18 && Object.keys(bound?.pokedex || {}).length >= 5, {
      creatureTotal: allCreatures.length,
      typeCount,
      caughtEntries: Object.keys(bound?.pokedex || {}).length,
    }),
    readinessCheck('E2E-PP-HP-12', 'Signin and streak reward state starts reset for controlled-time review.', bound?.signin?.lastDay === null && Number(bound?.signin?.streak || 0) === 0 && ['3', '7', '14', '30'].every(tier => bound?.learning?.streakRewards?.[tier] === false), {
      signin: bound?.signin || null,
      streakRewards: bound?.learning?.streakRewards || null,
    }),
    readinessCheck('E2E-PP-HP-13', 'Weekend banner review has stable logged-in state and no user-scoped banner completion flag.', Boolean(bound) && !bound?.meta?.weekendBannerSeen, {
      user: bound ? { username: bound.username, weekendBannerSeen: bound.meta?.weekendBannerSeen || false } : null,
    }),
    readinessCheck('E2E-PP-HP-14', 'Desktop layout switching has full state: pets, bag, pokedex and learning progress.', (bound?.pokemon || []).length >= 5 && (bound?.bag || []).length >= 4 && Object.keys(bound?.pokedex || {}).length >= 5 && Number(bound?.learning?.totalAnswered || 0) >= 20, {
      pokemonCount: bound?.pokemon?.length ?? null,
      bagCount: bound?.bag?.length ?? null,
      pokedexCount: Object.keys(bound?.pokedex || {}).length,
      totalAnswered: bound?.learning?.totalAnswered ?? null,
    }),
    readinessCheck('E2E-PP-HP-15', 'Logout/login state recovery has phone login, active pet, warehouse, bag and learning data.', Boolean(bound?.phone) && Boolean(boundActive) && (bound?.pokemon || []).length >= 5 && (bound?.bag || []).length >= 4 && Number(bound?.learning?.totalAnswered || 0) >= 20, {
      phone: bound?.phone || null,
      activePet: boundActive ? { instanceId: boundActive.instanceId, pokemonId: boundActive.pokemonId } : null,
    }),
    readinessCheck('cross-cutting-zodiac', 'Manual fixtures never seed 12 zodiac/fusion-only pets into catch or warehouse state.', zodiacFixturePets.length === 0, {
      zodiacFusionOnlyCount: zodiacIds.size,
      violations: zodiacFixturePets,
    }),
    readinessCheck('cross-cutting-regular-pool', 'Regular creature pool is large enough for repeat manual runs without touching fusion-only specials.', creatures.length >= 400, {
      regularCreaturePool: creatures.length,
    }),
  ];
}

export async function prepareManualE2eFixtures(options = {}) {
  const args = {
    dbFile: options.dbFile || DEFAULT_DB_FILE,
    report: options.report || DEFAULT_REPORT_FILE,
    apply: !!options.apply,
  };
  const nowIso = new Date().toISOString();
  const [db, creaturePayload, itemsPayload] = await Promise.all([
    readJson(args.dbFile),
    readJson(path.join(ROOT, 'server/data/creatures.json')),
    readJson(path.join(ROOT, 'public/data/items.json')),
  ]);
  const usersBefore = Array.isArray(db.users) ? db.users : [];
  const workingUsers = structuredClone(usersBefore);
  const creatures = regularCreatures(creaturePayload);
  if (creatures.length < 30) throw new Error(`Need at least 30 regular creatures, found ${creatures.length}`);
  const zodiacIds = new Set((creaturePayload.creatures || [])
    .filter(creature => creature.fusionOnly || creature.isZodiacSpecial || creature.zodiac)
    .map(creature => Number(creature.id)));

  const reservedPhoneOwner = workingUsers.find(user => user.phone === RESERVED_NEW_USER_PHONE);
  const errors = [];
  if (reservedPhoneOwner && !String(reservedPhoneOwner.username || '').startsWith('qa_')) {
    errors.push(`Phone ${RESERVED_NEW_USER_PHONE} is already owned by non-QA user ${reservedPhoneOwner.username || reservedPhoneOwner.id}; HP-01 requires it to be absent.`);
  }
  const withoutReservedQaPhone = workingUsers.filter(user => !(user.phone === RESERVED_NEW_USER_PHONE && String(user.username || '').startsWith('qa_')));
  const removedReservedQaUsers = workingUsers.length - withoutReservedQaPhone.length;
  workingUsers.length = 0;
  workingUsers.push(...withoutReservedQaPhone);

  const passwordHash = await bcrypt.hash(QA_PASSWORD, 10);
  const changes = QA_USERS.map(fixture => {
    const result = upsertUser(workingUsers, fixture, passwordHash, creatures, itemsPayload, nowIso);
    return {
      username: fixture.username,
      phone: fixture.phone,
      purpose: fixture.purpose,
      action: result.action,
      pokemonCount: result.user.pokemon.length,
      activePetLevel: result.user.pokemon.find(pet => pet.active)?.level || null,
      bagItems: result.user.bag.map(item => ({ name: item.name, qty: item.qty })),
      password: 'redacted; shared QA password is documented in docs/E2E_TEST_PLAN.md',
    };
  });

  const zodiacViolations = assertNoZodiacPets(workingUsers, zodiacIds);
  if (zodiacViolations.length) errors.push(`Manual E2E fixture contains zodiac/fusion-only pets: ${JSON.stringify(zodiacViolations)}`);
  const hpReadinessChecks = buildHpReadinessChecks({
    users: workingUsers,
    creaturePayload,
    regularCreatures: creatures,
    zodiacIds,
  });
  const failedHpReadinessChecks = hpReadinessChecks.filter(check => !check.ok);
  if (failedHpReadinessChecks.length) {
    errors.push(`Manual E2E HP readiness checks failed: ${failedHpReadinessChecks.map(check => check.id).join(', ')}`);
  }

  const nextPreparedUserId = nextUserId(workingUsers);
  const dbAfter = { ...db, users: workingUsers, nextUserId: Math.max(Number(db.nextUserId || 1), nextPreparedUserId) };
  const report = {
    ok: errors.length === 0,
    createdAt: nowIso,
    mode: args.apply ? 'apply' : 'dry-run',
    dbFile: path.relative(ROOT, args.dbFile),
    reportFile: path.relative(ROOT, args.report),
    writesDb: args.apply,
    reservedNewUserPhone: RESERVED_NEW_USER_PHONE,
    reservedNewUserPhoneAbsentAfterPrepare: !workingUsers.some(user => user.phone === RESERVED_NEW_USER_PHONE),
    removedReservedQaUsers,
    qaPasswordRedacted: true,
    qaPasswordSource: 'docs/E2E_TEST_PLAN.md documents the shared QA password; this report intentionally redacts it.',
    usersBefore: usersBefore.length,
    usersAfter: workingUsers.length,
    nextUserIdAfter: dbAfter.nextUserId,
    changes,
    hpCoverage: HP_COVERAGE,
    hpReadinessSummary: {
      total: hpReadinessChecks.length,
      passed: hpReadinessChecks.filter(check => check.ok).length,
      failed: failedHpReadinessChecks.length,
      failedIds: failedHpReadinessChecks.map(check => check.id),
    },
    hpReadinessChecks,
    invariants: {
      creatureTotal: (creaturePayload.creatures || []).length,
      regularCreaturePool: creatures.length,
      zodiacFusionOnlyCount: zodiacIds.size,
      zodiacPetsInFixtures: zodiacViolations.length,
      noGifRuntimeAssetsRequired: true,
      replacesManualEvidence: false,
      replacesManualSignoff: false,
    },
    errors,
  };

  await mkdir(path.dirname(args.report), { recursive: true });
  await writeFile(args.report, `${JSON.stringify(report, null, 2)}\n`);
  if (args.apply && report.ok) {
    await writeFile(args.dbFile, `${JSON.stringify(dbAfter, null, 2)}\n`);
  }
  return report;
}

async function main() {
  try {
    const args = parseArgs(process.argv.slice(2));
    if (args.help) {
      process.stdout.write(usage());
      return;
    }
    const report = await prepareManualE2eFixtures(args);
    if (args.json) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    else {
      process.stdout.write(`Manual E2E fixtures ${report.ok ? 'ready' : 'blocked'} (${report.mode}). Report: ${report.reportFile}\n`);
      if (report.errors.length) process.stderr.write(`${report.errors.join('\n')}\n`);
    }
    if (!report.ok) process.exitCode = 1;
  } catch (error) {
    process.stderr.write(`${error.stack || error.message}\n`);
    process.exitCode = 1;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
}
