import test from 'node:test';
import assert from 'node:assert/strict';
import {
  flattenEvolutionTree,
  formatEvolutionRequirement,
  generateQuestionSet,
  generateWrongBookReviewSet,
  buildLearningRecommendations,
  evaluateAchievements,
  learningDungeons,
  dungeonLessonConfig,
  applyDungeonCompletionReward,
  applyAnswerRewards,
  questionBankSummary,
  getQuestionBankSubject,
  buildLearningPath,
  getLearningBoosts,
  canPokemonEvolve,
  pokemonEncounterTier,
  weightedEncounterPool,
  catchChance,
  attemptCatch,
  wildRegions,
  getWildRegion,
  recordPokedexSeen,
  recordPokedexCaught,
  buildPokedexView,
  isBaseEvolutionPokemon,
  canDirectCatchPokemon,
  estimatePokemonBattlePower,
  estimateWildPokemonBattlePower,
  resolveWildBattle,
  resolveUserBattle,
  moveCatalog,
  battleTypeEffectiveness,
  buildPokemonMoveSet,
  canSynthesizePokemonStars,
  isZodiacSpecialPokemon,
  resolveEvolutionRequirement,
  synthesizePokemonStars,
} from '../server/game-logic.mjs';

test('flattenEvolutionTree keeps branched two-layer evolution paths', () => {
  const tree = {
    id: 133,
    name: 'eevee',
    evolvesTo: [
      { id: 134, name: 'vaporeon', requirement: { trigger: 'use-item', item: 'water-stone' }, evolvesTo: [] },
      { id: 135, name: 'jolteon', requirement: { trigger: 'use-item', item: 'thunder-stone' }, evolvesTo: [] },
      { id: 136, name: 'flareon', requirement: { trigger: 'use-item', item: 'fire-stone' }, evolvesTo: [] },
    ],
  };
  assert.deepEqual(flattenEvolutionTree(tree).map(n => n.id), [133, 134, 135, 136]);
});

test('formatEvolutionRequirement describes level and item requirements', () => {
  assert.equal(formatEvolutionRequirement({ minLevel: 16 }), 'Lv.16');
  assert.equal(formatEvolutionRequirement({ trigger: 'use-item', item: 'thunder-stone' }), '使用 Thunder Stone');
  assert.equal(formatEvolutionRequirement({ minHappiness: 220, timeOfDay: 'night' }), '亲密度 220 + night');
});

test('generateQuestionSet varies by user and keeps deterministic reproducibility', () => {
  const a = generateQuestionSet({ userId: 1, grade: 3, age: 9, subject: 'math', difficulty: 3, count: 5, date: '2026-05-19' });
  const b = generateQuestionSet({ userId: 2, grade: 3, age: 9, subject: 'math', difficulty: 3, count: 5, date: '2026-05-19' });
  const c = generateQuestionSet({ userId: 1, grade: 4, age: 10, subject: 'math', difficulty: 3, count: 5, date: '2026-05-19' });
  const again = generateQuestionSet({ userId: 1, grade: 3, age: 9, subject: 'math', difficulty: 3, count: 5, date: '2026-05-19' });
  assert.equal(a.length, 5);
  assert.deepEqual(a, again);
  assert.notDeepEqual(a.map(q => q.prompt), b.map(q => q.prompt));
  assert.notDeepEqual(a.map(q => q.prompt), c.map(q => q.prompt));
  assert.equal(new Set(a.map(q => q.id)).size, a.length);
});

test('generateQuestionSet supports expanded math, language, science and logic subjects', () => {
  for (const subject of ['math', 'english', 'chinese', 'science', 'logic']) {
    const set = generateQuestionSet({ userId: 'kid-a', grade: 4, age: 10, subject, difficulty: 3, count: 8, date: '2026-05-20' });
    assert.equal(set.length, 8);
    assert.equal(set.every(q => q.subject === subject), true);
    assert.equal(set.every(q => {
      if (Array.isArray(q.choices)) return q.choices.length >= 2 && q.choices.includes(q.answer);
      return q.answer !== undefined && q.answer !== null;
    }), true);
    assert.equal(new Set(set.map(q => q.knowledgePoint)).size >= 3, true);
  }
});

test('generateWrongBookReviewSet creates same-knowledge variant questions instead of repeating the original', () => {
  const wrong = { question: '计算：9 + 4 = ?', answer: '13', subject: 'math', knowledgePoint: 'add', difficulty: 2 };
  const review = generateWrongBookReviewSet({ wrong, userId: 7, grade: 2, age: 8, count: 3, date: 'retry-seed' });
  assert.equal(review.length, 3);
  assert.equal(review.every(q => q.subject === 'math' && q.knowledgePoint === 'math.arithmetic.add'), true);
  assert.equal(review.some(q => q.prompt !== wrong.question), true);
  assert.equal(review.every(q => q.reviewOf === wrong.question), true);
});

test('learning dungeons map themed areas to subject, difficulty, count, and completion reward', () => {
  const dungeon = learningDungeons().find(d => d.id === 'math-forest');
  assert.equal(dungeon.subject, 'math');
  assert.equal(learningDungeons().some(d => d.subject === 'science'), true);
  assert.equal(learningDungeons().some(d => d.subject === 'logic'), true);
  const cfg = dungeonLessonConfig('math-forest');
  assert.deepEqual({ subject: cfg.subject, difficulty: cfg.difficulty, count: cfg.count }, { subject: 'math', difficulty: 3, count: 6 });
  const user = { bag: [] };
  const reward = applyDungeonCompletionReward(user, cfg, 5, 6);
  assert.equal(reward.item, 'exp-candy-s');
  assert.equal(user.bag.some(i => i.name === 'exp-candy-s' && i.qty === 1), true);
});

test('applyAnswerRewards grants exp, levels up, and can award evolution item on hard correct answer', () => {
  const pet = { pokemonId: 25, level: 1, exp: 95, friendship: 0 };
  const user = { bag: [] };
  const result = applyAnswerRewards({ user, pet, correct: true, difficulty: 5, subject: 'math', streak: 4, seed: 'reward-seed' });
  assert.equal(pet.level > 1, true);
  assert.equal(pet.exp < 100, true);
  assert.equal(pet.friendship > 0, true);
  assert.equal(result.expGained > 0, true);
  assert.equal(user.bag.some(i => /stone|candy|scale|coat/.test(i.name)), true);
});

test('buildLearningRecommendations v2 prioritizes session error rate and adjusts difficulty', () => {
  // v2 算法 (林墨 2026-05-24)：sessions 错误率 (total>=5) 主导弱点，wrongBook 仅做辅助计数
  // 设计：science 在 sessions 错误率 80% (4/5) 应胜过 english 错误率 60% (3/5)
  const user = {
    profile: { age: 10, grade: 4, weakSubjects: ['english'] },
    learning: {
      totalAnswered: 20,
      correctAnswered: 9,
      streak: 0,
      wrongBook: [
        { subject: 'science' }, { subject: 'science' }, { subject: 'logic' }, { subject: 'science' }, { subject: 'math' },
      ],
      sessions: [
        { subject: 'science', correct: 1, total: 5 }, // 错误率 80%
        { subject: 'english', correct: 2, total: 5 }, // 错误率 60%
      ],
    },
    pokemon: [],
  };
  const rec = buildLearningRecommendations(user);
  assert.equal(rec.recommendedSubject, 'science', 'v2 应按 sessions 错误率推 science');
  assert.equal(rec.nextSubject, 'science', 'v2 新字段 nextSubject 与 recommendedSubject 一致');
  assert.equal(rec.difficulty <= 2, true);
  assert.equal(rec.weakSubjects[0].subject, 'science');
  assert.equal(rec.nextActions.some(a => a.includes('科学')), true);
  assert.equal(rec.algoVersion, 'v2');
  assert.equal(rec.ageEff, 10);
});

test('evaluateAchievements calculates learning and pet badges', () => {
  const achievements = evaluateAchievements({
    learning: { totalAnswered: 12, correctAnswered: 10, bestStreak: 6, streak: 2 },
    pokemon: [{ level: 10, evolutionHistory: [{ from: 1, to: 2 }] }],
  });
  const unlocked = new Set(achievements.filter(a => a.unlocked).map(a => a.id));
  assert.equal(unlocked.has('answer-10'), true);
  assert.equal(unlocked.has('accuracy-80'), true);
  assert.equal(unlocked.has('streak-5'), true);
  assert.equal(unlocked.has('pet-lv10'), true);
  assert.equal(unlocked.has('first-evolution'), true);
  assert.equal(achievements.every(a => Number.isFinite(a.progress)), true);
});

test('question bank summary reads local JSON files for all five subjects', () => {
  const summary = questionBankSummary();
  assert.deepEqual(summary.map(s => s.subject), ['math', 'english', 'chinese', 'science', 'logic', 'history', 'geography']);
  assert.equal(summary.every(s => s.templateCount > 0), true);
  assert.equal(getQuestionBankSubject('english').words.length >= 30, true);
  assert.equal(getQuestionBankSubject('chinese').words.length >= 16, true);
  assert.equal(getQuestionBankSubject('science').words.length >= 13, true);
  assert.equal(getQuestionBankSubject('logic').words.length >= 12, true);
  assert.equal(getQuestionBankSubject('history').templates.length >= 1, true);
  assert.equal(getQuestionBankSubject('geography').templates.length >= 1, true);
  assert.equal(getQuestionBankSubject('science').templates.some(t => t.kind === 'science-animal-class'), true);
});

test('learning path exposes grade-aware ordered nodes and next available lesson', () => {
  const path = buildLearningPath({ profile: { grade: 4 }, learning: { totalAnswered: 7, sessions: [{ subject: 'math', correct: 4, total: 5 }] } });
  assert.equal(path.grade, 4);
  assert.equal(path.nodes.length >= 5, true);
  assert.equal(path.nodes.some(n => n.status === 'completed'), true);
  assert.equal(Boolean(path.nextNode?.id), true);
});

test('type learning boosts increase matching subject rewards without remote calls', () => {
  const boosts = getLearningBoosts({ types: ['electric'], subject: 'logic', difficulty: 3, streak: 0 });
  assert.equal(boosts[0].type, 'electric');
  const basePet = { pokemonId: 1, level: 1, exp: 0, friendship: 0 };
  const boostedPet = { pokemonId: 25, level: 1, exp: 0, friendship: 0 };
  const base = applyAnswerRewards({ user: { bag: [] }, pet: basePet, correct: true, difficulty: 3, subject: 'logic', streak: 0, seed: 'boost' });
  const boosted = applyAnswerRewards({ user: { bag: [] }, pet: boostedPet, correct: true, difficulty: 3, subject: 'logic', streak: 0, seed: 'boost', types: ['electric'] });
  assert.equal(boosted.expGained > base.expGained, true);
  assert.equal(boosted.boosts.length, 1);
});

test('canPokemonEvolve requires level and item when specified', () => {
  const pet = { pokemonId: 25, level: 21, exp: 0 };
  const userWithout = { bag: [] };
  const userWith = { bag: [{ name: 'thunder-stone', displayName: 'Thunder Stone', qty: 1 }] };
  const tree = { id: 25, evolvesTo: [{ id: 26, requirement: { trigger: 'use-item', item: 'thunder-stone' }, evolvesTo: [] }] };
  assert.equal(canPokemonEvolve({ pet, user: userWithout, tree }).canEvolve, false);
  assert.equal(canPokemonEvolve({ pet, user: userWith, tree }).canEvolve, true);
});

test('strong evolution targets add item requirements by rarity and stats', () => {
  const baseReq = { minLevel: 36 };
  const weak = resolveEvolutionRequirement(baseReq, { id: 10, rarity: 'common', types: ['grass'], totalStats: 320 });
  assert.equal(weak.items, undefined);

  const strong = resolveEvolutionRequirement(baseReq, { id: 95, rarity: 'legendary', types: ['dragon'], totalStats: 585 });
  assert.equal(strong.minLevel, 36);
  assert.deepEqual(strong.items, [
    { name: 'dragon-scale', qty: 3 },
    { name: 'rare-candy', qty: 3 },
  ]);
});

test('pokemon synthesis requires same species and same stars, then resets level', () => {
  const target = { instanceId: 'a', pokemonId: 121, level: 44, exp: 72, stars: 2 };
  const material = { instanceId: 'b', pokemonId: 121, level: 12, exp: 5, stars: 2 };
  assert.equal(canSynthesizePokemonStars(target, { ...material, pokemonId: 122 }).ok, false);
  assert.equal(canSynthesizePokemonStars(target, { ...material, stars: 1 }).ok, false);

  const result = synthesizePokemonStars(target, material, { now: '2026-06-03T00:00:00.000Z' });
  assert.equal(result.ok, true);
  assert.equal(result.fromStars, 2);
  assert.equal(result.toStars, 3);
  assert.equal(target.stars, 3);
  assert.equal(target.level, 1);
  assert.equal(target.exp, 0);
  assert.equal(target.starHistory.length, 1);
});

test('zodiac special pets are visible special targets but cannot be caught', () => {
  const zodiac = { id: 427, displayName: '星灵子鼠', specialKind: 'zodiac', zodiacAnimal: 'rat', evolutionTree: { id: 427 }, totalStats: 712 };
  assert.equal(isZodiacSpecialPokemon(zodiac), true);
  const user = { id: 77, pokemon: [], bag: [{ name: 'master-ball', qty: 1 }] };
  const caught = attemptCatch({ user, pokemon: zodiac, ball: 'master-ball', seed: 'zodiac' });
  assert.equal(caught.ok, false);
  assert.equal(caught.status, 403);
  assert.equal(user.bag[0].qty, 1);
  assert.equal(user.pokemon.length, 0);
});

test('battle move catalog assigns type moves and resolves effectiveness for replay turns', () => {
  const bulbasaur = { id: 1, name: 'bulbasaur', displayName: 'Bulbasaur', types: ['grass', 'poison'], totalStats: 318, stats: { hp: 45 }, evolutionTree: { id: 1, evolvesTo: [] } };
  const squirtle = { id: 7, name: 'squirtle', displayName: 'Squirtle', types: ['water'], totalStats: 314, stats: { hp: 44 }, evolutionTree: { id: 7, evolvesTo: [] } };
  assert.equal(moveCatalog.vine_whip.label, '藤鞭');
  assert.equal(battleTypeEffectiveness('grass', ['water']), 2);
  assert.equal(battleTypeEffectiveness('electric', ['ground']), 0);
  const moves = buildPokemonMoveSet(bulbasaur, { level: 12 });
  assert.equal(moves.some(m => m.name === 'vine_whip'), true);
  const battle = resolveWildBattle({ user: { id: 1 }, pet: { instanceId: 'p1', level: 16, friendship: 20, exp: 0 }, petPokemon: bulbasaur, targetPokemon: squirtle, seed: 'type-demo' });
  assert.equal(battle.turns.length > 0, true);
  assert.equal(battle.turns.some(t => t.move && t.animation), true);
  assert.equal(battle.turns.some(t => t.effectiveness >= 1), true);
  assert.equal(battle.log.some(line => line.includes('使用')), true);
});

test('wild catch logic consumes cards on success and failure, blocks no-card catch, and master card is not guaranteed', () => {
  const common = { id: 10, name: 'caterpie', displayName: 'Caterpie', totalStats: 195, stats: { hp: 45, attack: 30, defense: 35, specialAttack: 20, specialDefense: 20, speed: 45 } };
  const legendary = { id: 150, name: 'mewtwo', displayName: 'Mewtwo', isLegendary: true, totalStats: 680, stats: { hp: 106, attack: 110, defense: 90, specialAttack: 154, specialDefense: 90, speed: 130 } };

  const successUser = { id: 1, pokemon: [], bag: [{ name: 'poke-ball', displayName: 'Poke Ball', qty: 1 }] };
  const success = attemptCatch({ user: successUser, pokemon: common, ball: 'poke-ball', seed: 'success-seed' });
  assert.equal(success.ok, true);
  assert.equal(successUser.bag.find(i => i.name === 'poke-ball').qty, 0);
  assert.equal(successUser.pokemon.length, 1);
  assert.equal(successUser.pokemon[0].source, 'wild-catch');

  const failUser = { id: 2, pokemon: [], bag: [{ name: 'poke-ball', displayName: 'Poke Ball', qty: 1 }] };
  const fail = attemptCatch({ user: failUser, pokemon: legendary, ball: 'poke-ball', seed: 'failure-seed' });
  assert.equal(fail.ok, true);
  assert.equal(fail.success, false);
  assert.equal(failUser.bag.find(i => i.name === 'poke-ball').qty, 0);
  assert.equal(failUser.pokemon.length, 0);

  const noBallUser = { id: 3, pokemon: [], bag: [] };
  const noBall = attemptCatch({ user: noBallUser, pokemon: common, ball: 'great-ball', seed: 'no-ball' });
  assert.equal(noBall.ok, false);
  assert.equal(noBall.status, 409);
  assert.equal(noBallUser.pokemon.length, 0);

  const masterUser = { id: 4, pokemon: [], bag: [{ name: 'master-ball', displayName: 'Master Ball', qty: 1 }] };
  const master = attemptCatch({ user: masterUser, pokemon: legendary, ball: 'master-ball', seed: 'master' });
  assert.equal(master.ok, true);
  assert.equal(master.chance > 0, true);
  assert.equal(master.chance < 1, true);
  assert.equal(master.success, master.roll < master.chance);
  assert.equal(masterUser.bag.find(i => i.name === 'master-ball').qty, 0);
  assert.equal(masterUser.pokemon.length, master.success ? 1 : 0);
});

test('wild encounter tiers make rare Pokemon less common and harder to catch while better balls improve odds', () => {
  const common = { id: 16, name: 'pidgey', totalStats: 251, stats: { hp: 40, attack: 45, defense: 40, specialAttack: 35, specialDefense: 35, speed: 56 } };
  const rare = { id: 149, name: 'dragonite', totalStats: 600, stats: { hp: 91, attack: 134, defense: 95, specialAttack: 100, specialDefense: 100, speed: 80 } };
  const legendary = { id: 150, name: 'mewtwo', isLegendary: true, totalStats: 680, stats: { hp: 106, attack: 110, defense: 90, specialAttack: 154, specialDefense: 90, speed: 130 } };

  assert.equal(pokemonEncounterTier(common).tier, 'common');
  assert.match(['epic', 'legendary'].join('|'), new RegExp(pokemonEncounterTier(rare).tier));
  assert.equal(pokemonEncounterTier(legendary).tier, 'legendary');
  assert.equal(catchChance({ pokemon: legendary, ball: 'master-ball' }) > catchChance({ pokemon: legendary, ball: 'ultra-ball' }), true);
  assert.equal(catchChance({ pokemon: legendary, ball: 'master-ball' }) < 1, true);
  assert.equal(catchChance({ pokemon: common, ball: 'ultra-ball' }) > catchChance({ pokemon: common, ball: 'great-ball' }), true);
  assert.equal(catchChance({ pokemon: common, ball: 'great-ball' }) > catchChance({ pokemon: common, ball: 'poke-ball' }), true);
  assert.equal(catchChance({ pokemon: legendary, ball: 'poke-ball' }) < catchChance({ pokemon: common, ball: 'poke-ball' }), true);
  const commonFull = catchChance({ pokemon: common, ball: 'poke-ball', hpRatio: 1 });
  const commonLow = catchChance({ pokemon: common, ball: 'poke-ball', hpRatio: 0.2 });
  const rareFull = catchChance({ pokemon: rare, ball: 'poke-ball', hpRatio: 1 });
  const rareLow = catchChance({ pokemon: rare, ball: 'poke-ball', hpRatio: 0.2 });
  assert.equal(commonLow > commonFull, true);
  assert.equal(rareLow > rareFull, true);
  assert.equal((rareLow / rareFull) < (commonLow / commonFull), true);

  const pool = weightedEncounterPool([common, legendary], 'stable-seed');
  const commonEntry = pool.find(x => x.pokemon.id === common.id);
  const legendaryEntry = pool.find(x => x.pokemon.id === legendary.id);
  assert.equal(legendaryEntry.weight < commonEntry.weight, true);
});

test('wild regions expose safe map definitions and bias encounter pools by type and tier', () => {
  const regions = wildRegions();
  assert.equal(regions.length >= 5, true);
  assert.deepEqual(regions.map(r => r.id), ['grassland', 'forest', 'coast', 'volcano', 'ruins']);
  assert.equal(regions.every(r => r.name && r.description && Array.isArray(r.preferredTypes) && r.rarityHint && !('weights' in r)), true);
  assert.equal(getWildRegion('coast').id, 'coast');
  assert.equal(getWildRegion('bad-region'), null);

  const water = { id: 7, name: 'squirtle', types: ['water'], totalStats: 314 };
  const grass = { id: 1, name: 'bulbasaur', types: ['grass'], totalStats: 318 };
  const rareFire = { id: 146, name: 'moltres', types: ['fire', 'flying'], totalStats: 580 };
  const coastPool = weightedEncounterPool([water, grass, rareFire], 'region-test', getWildRegion('coast'));
  const grassPool = weightedEncounterPool([water, grass, rareFire], 'region-test', getWildRegion('grassland'));
  assert.equal(coastPool.find(e => e.pokemon.id === water.id).weight > grassPool.find(e => e.pokemon.id === water.id).weight, true);
  assert.equal(grassPool.find(e => e.pokemon.id === grass.id).weight > coastPool.find(e => e.pokemon.id === grass.id).weight, true);
});

test('pokedex records seen on encounter and caught only on successful capture', () => {
  const user = { id: 1, pokedex: {} };
  const pidgey = { id: 16, name: 'pidgey', displayName: 'Pidgey', types: ['normal', 'flying'], totalStats: 251 };
  const mewtwo = { id: 150, name: 'mewtwo', displayName: 'Mewtwo', types: ['psychic'], isLegendary: true, totalStats: 680 };
  recordPokedexSeen(user, pidgey, { now: '2026-05-20T01:00:00.000Z', regionId: 'grassland' });
  recordPokedexSeen(user, pidgey, { now: '2026-05-20T01:05:00.000Z', regionId: 'forest' });
  assert.equal(user.pokedex['16'].seenCount, 2);
  assert.equal(user.pokedex['16'].caughtCount || 0, 0);

  const failUser = { id: 2, pokemon: [], bag: [{ name: 'poke-ball', qty: 1 }], pokedex: {} };
  recordPokedexSeen(failUser, mewtwo, { now: '2026-05-20T02:00:00.000Z', regionId: 'ruins' });
  const fail = attemptCatch({ user: failUser, pokemon: mewtwo, ball: 'poke-ball', seed: 'failure-seed' });
  assert.equal(fail.success, false);
  assert.equal(failUser.pokedex['150'].caughtCount || 0, 0);

  recordPokedexCaught(user, pidgey, { now: '2026-05-20T01:10:00.000Z', regionId: 'grassland' });
  recordPokedexCaught(user, pidgey, { now: '2026-05-20T01:20:00.000Z', regionId: 'grassland' });
  assert.equal(user.pokedex['16'].seenCount, 2);
  assert.equal(user.pokedex['16'].caughtCount, 2);
  assert.equal(user.pokedex['16'].firstCaughtAt, '2026-05-20T01:10:00.000Z');
  assert.equal(user.pokedex['16'].lastCaughtAt, '2026-05-20T01:20:00.000Z');

  const view = buildPokedexView(user, [pidgey, mewtwo]);
  assert.deepEqual(view.summary, { seenCount: 1, caughtCount: 1, total: 2 });
  assert.equal(view.entries[0].pokemon.id, 16);
  assert.equal(view.entries[0].tier, 'common');
  assert.equal('stats' in view.entries[0].pokemon, false);
});

test('pokedex encounter recording normalizes legacy entries without regions', () => {
  const user = {
    id: 3,
    pokedex: {
      25: {
        pokemonId: 25,
        seenCount: 1,
        caughtCount: 0,
        firstSeenAt: '2026-05-20T01:00:00.000Z',
        lastSeenAt: '2026-05-20T01:00:00.000Z',
      },
    },
  };
  const pikachu = { id: 25, name: 'spark-scout', displayName: 'Spark Scout', types: ['electric'], totalStats: 320 };
  recordPokedexSeen(user, pikachu, { now: '2026-05-20T02:00:00.000Z', regionId: 'grassland' });
  recordPokedexCaught(user, pikachu, { now: '2026-05-20T02:05:00.000Z', regionId: 'forest' });
  assert.deepEqual(user.pokedex['25'].regions, ['grassland', 'forest']);
  assert.equal(user.pokedex['25'].seenCount, 2);
  assert.equal(user.pokedex['25'].caughtCount, 1);
});


test('evolved pokemon cannot be directly caught unless battle capture is allowed', () => {
  const bulbasaur = { id: 1, name: 'bulbasaur', displayName: 'Bulbasaur', totalStats: 318, evolutionTree: { id: 1 } };
  const ivysaur = { id: 2, name: 'ivysaur', displayName: 'Ivysaur', totalStats: 405, evolutionTree: { id: 1 } };
  assert.equal(isBaseEvolutionPokemon(bulbasaur), true);
  assert.equal(isBaseEvolutionPokemon(ivysaur), false);
  assert.equal(canDirectCatchPokemon(ivysaur), false);
  const blockedUser = { id: 7, pokemon: [], bag: [{ name: 'master-ball', qty: 1 }] };
  const blocked = attemptCatch({ user: blockedUser, pokemon: ivysaur, ball: 'master-ball', seed: 'blocked' });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.status, 403);
  assert.equal(blockedUser.bag[0].qty, 1);
  assert.equal(blockedUser.pokemon.length, 0);
  const greatUser = { id: 8, pokemon: [], bag: [{ name: 'great-ball', qty: 1 }] };
  const greatBlocked = attemptCatch({ user: greatUser, pokemon: ivysaur, ball: 'great-ball', seed: 'allowed', allowEvolved: true, evolvedAfterBattle: true });
  assert.equal(greatBlocked.ok, false);
  assert.equal(greatBlocked.status, 403);
  assert.equal(greatUser.bag[0].qty, 1);

  const allowedUser = { id: 9, pokemon: [], bag: [{ name: 'master-ball', qty: 1 }] };
  const allowed = attemptCatch({ user: allowedUser, pokemon: ivysaur, ball: 'master-ball', seed: 'allowed', allowEvolved: true, evolvedAfterBattle: true });
  assert.equal(allowed.ok, true);
  assert.equal(allowed.chance > 0 && allowed.chance < 0.1, true);
  assert.equal(allowedUser.bag[0].qty, 0);
  assert.equal(allowedUser.pokemon.length, allowed.success ? 1 : 0);
});

test('wild battle power and resolution support evolved challenge capture gate', () => {
  const pet = { instanceId: 'p1', pokemonId: 1, nickname: 'Hero', level: 60, exp: 0, friendship: 220 };
  const petPokemon = { id: 1, totalStats: 318, evolutionTree: { id: 1 } };
  const target = { id: 2, name: 'ivysaur', displayName: 'Ivysaur', totalStats: 405, evolutionTree: { id: 1 } };
  assert.equal(estimatePokemonBattlePower(pet, petPokemon) > estimateWildPokemonBattlePower(target), true);
  const battle = resolveWildBattle({ user: { id: 1 }, pet, petPokemon, targetPokemon: target, seed: 'strong' });
  assert.equal(battle.ok, true);
  assert.equal(Number.isFinite(battle.wildHp), true);
  assert.equal(Number.isFinite(battle.wildMaxHp), true);
  assert.equal(battle.wildHp <= battle.wildMaxHp, true);
  assert.equal(typeof battle.targetFainted, 'boolean');
  assert.equal(battle.won, battle.canCatch);
  assert.equal(Array.isArray(battle.log), true);
  assert.equal(pet.exp > 0, true);
});

test('user battle replay is deterministic and does not mutate either active pet', () => {
  const challengerPet = { instanceId: 'c-active', pokemonId: 1, nickname: 'Leafy', level: 18, exp: 7, friendship: 30, active: true };
  const opponentPet = { instanceId: 'o-active', pokemonId: 7, nickname: 'Shell', level: 16, exp: 11, friendship: 22, active: true };
  const beforeChallenger = structuredClone(challengerPet);
  const beforeOpponent = structuredClone(opponentPet);
  const bulbasaur = { id: 1, name: 'bulbasaur', displayName: 'Bulbasaur', types: ['grass', 'poison'], totalStats: 318, evolutionTree: { id: 1 } };
  const squirtle = { id: 7, name: 'squirtle', displayName: 'Squirtle', types: ['water'], totalStats: 314, evolutionTree: { id: 7 } };

  const replay = resolveUserBattle({
    challenger: { id: 1, username: 'alice' },
    challengerPet,
    challengerPokemon: bulbasaur,
    opponent: { id: 2, username: 'bob' },
    opponentPet,
    opponentPokemon: squirtle,
    seed: 'friend-battle-demo',
    now: '2026-05-22T00:00:00.000Z',
  });

  assert.equal(replay.ok, true);
  assert.equal(replay.mode, 'friend-battle');
  assert.equal(replay.participants.challenger.userId, 1);
  assert.equal(replay.participants.opponent.userId, 2);
  assert.equal(['challenger', 'opponent', 'draw'].includes(replay.winner), true);
  assert.equal(replay.turns.length > 0, true);
  assert.equal(replay.log[0].includes('alice'), true);
  assert.deepEqual(challengerPet, beforeChallenger);
  assert.deepEqual(opponentPet, beforeOpponent);
  assert.deepEqual(resolveUserBattle({ challenger: { id: 1, username: 'alice' }, challengerPet, challengerPokemon: bulbasaur, opponent: { id: 2, username: 'bob' }, opponentPet, opponentPokemon: squirtle, seed: 'friend-battle-demo', now: '2026-05-22T00:00:00.000Z' }), replay);
});
