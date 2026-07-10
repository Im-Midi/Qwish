// test/v1.5-battle.test.mjs
// 柯林 v1.5 战斗双轨适配层单元测试（pokemon.stats / creature.baseStats 兼容）
// 纯函数测试，不起 server / 不读 session / 不连 DB；npm test (node --test) 自动扫描本文件。
// 参考：ADR v1.5 战斗公式双轨方案 §5 验收清单。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getEntityType,
  getEntityStats,
  getEntityTypes,
  buildPokemonMoveSet,
  buildMoveSet,
  battleTypeEffectiveness,
  pokemonEncounterTier,
  estimateWildPokemonBattlePower,
  resolveWildBattle,
  moveCatalog,
} from '../server/game-logic.mjs';

// ─── Fixtures：从 creatures.json 抽样 + 手造的 pokemon 风格对象 ─────────────
// pokemon 风格（老结构）：扁平 stats {hp, atk, def, spAtk, spDef, spd}
const pokemonFixture = {
  id: 25, // 皮卡丘风格
  name: 'pikachu',
  displayName: 'Pikachu',
  pokemonId: 25,
  types: ['electric'],
  stats: { hp: 50, atk: 60, def: 40, spAtk: 55, spDef: 50, spd: 90 },
};
// pokemon total = 50+60+40+55+50+90 = 345

// creature 风格（v2 新结构）：baseStats {hp, attack, defense, specialAttack, specialDefense, speed}
// 取自 D:\pet-paradise\pet-paradise\server\data\creatures.json id=1
const creatureGrassBug = {
  id: 1,
  name: '嫩芽虫',
  displayName: '嫩芽虫',
  creatureId: 1,
  types: ['bug', 'grass'],
  baseStats: { hp: 83, attack: 36, defense: 63, specialAttack: 49, specialDefense: 76, speed: 62 },
};
// creatureGrassBug total = 83+36+63+49+76+62 = 369

// creature id=3 涟漪鸭 (water) — 作为防守方触发 grass→water 2x 相克
const creatureWater = {
  id: 3,
  name: '涟漪鸭',
  displayName: '涟漪鸭',
  creatureId: 3,
  types: ['water'],
  baseStats: { hp: 45, attack: 30, defense: 30, specialAttack: 30, specialDefense: 30, speed: 30 },
};

// creature id=100 金鳞龙（legendary dragon）— 高总能力值用于战斗烟雾测试
const creatureDragon = {
  id: 100,
  name: '金鳞龙',
  displayName: '金鳞龙',
  creatureId: 100,
  types: ['dragon'],
  baseStats: { hp: 61, attack: 89, defense: 63, specialAttack: 92, specialDefense: 66, speed: 95 },
};

// ─── 1. statTotal 双源兼容（通过 pokemonEncounterTier.totalStats 间接断言） ─
// 注：statTotal 未 export，所以走对外 API：pokemonEncounterTier 内部调用 statTotal，
// 返回 { totalStats }。这等价于直接验证 statTotal 的两种入口。
test('v1.5: statTotal 兼容 pokemon.stats 与 creature.baseStats 双源', () => {
  const pokeTier = pokemonEncounterTier(pokemonFixture);
  assert.equal(pokeTier.totalStats, 345, 'pokemon.stats 直接累加应为 345');

  const creatureTier = pokemonEncounterTier(creatureGrassBug);
  assert.equal(creatureTier.totalStats, 369, 'creature.baseStats 经适配累加应为 369');

  // 防回归：creature.baseStats 不该被当作 0 / NaN
  assert.ok(creatureTier.totalStats > 0, 'creature 总能力值不能为 0（说明适配层漏读 baseStats）');
});

// ─── 2. getEntityType 判别 ────────────────────────────────────────────────
test('v1.5: getEntityType 正确区分 pokemon / creature / unknown', () => {
  assert.equal(getEntityType(pokemonFixture), 'pokemon');
  assert.equal(getEntityType(creatureGrassBug), 'creature');
  assert.equal(getEntityType(creatureDragon), 'creature');
  // unknown 兜底：空对象 / null
  assert.equal(getEntityType(null), 'unknown');
  assert.equal(getEntityType({}), 'unknown');
  // 仅靠 stats / baseStats 也应能识别（韩明适配层规则）
  assert.equal(getEntityType({ stats: { hp: 1 } }), 'pokemon');
  assert.equal(getEntityType({ baseStats: { hp: 1 } }), 'creature');
});

// ─── 3. getEntityStats 字段映射（驼峰 → 缩写） ────────────────────────────
test('v1.5: getEntityStats 把 creature.baseStats 驼峰字段映射到 atk/def/spAtk/spDef/spd', () => {
  const s = getEntityStats(creatureGrassBug);
  assert.equal(s.hp, 83, 'hp 直传');
  assert.equal(s.atk, 36, 'baseStats.attack → atk');
  assert.equal(s.def, 63, 'baseStats.defense → def');
  assert.equal(s.spAtk, 49, 'baseStats.specialAttack → spAtk');
  assert.equal(s.spDef, 76, 'baseStats.specialDefense → spDef');
  assert.equal(s.spd, 62, 'baseStats.speed → spd');

  // pokemon 风格直接透传
  const p = getEntityStats(pokemonFixture);
  assert.equal(p.hp, 50);
  assert.equal(p.atk, 60);
  assert.equal(p.spd, 90);

  // unknown 兜底：返回全 0，不应抛
  const z = getEntityStats(null);
  assert.deepEqual(z, { hp: 0, atk: 0, def: 0, spAtk: 0, spDef: 0, spd: 0 });
});

// ─── 4. getEntityTypes 取数 ───────────────────────────────────────────────
test('v1.5: getEntityTypes 从 pokemon 和 creature 都能取到 types 数组', () => {
  assert.deepEqual(getEntityTypes(pokemonFixture), ['electric']);
  assert.deepEqual(getEntityTypes(creatureGrassBug), ['bug', 'grass']);
  assert.deepEqual(getEntityTypes(creatureWater), ['water']);
  // 非数组 / 缺失：返回 []
  assert.deepEqual(getEntityTypes({}), []);
  assert.deepEqual(getEntityTypes(null), []);
  assert.deepEqual(getEntityTypes({ types: 'electric' }), [], '非数组 types 应被忽略');
});

// ─── 5. 跨类型相克可激发 + 战斗烟雾 ───────────────────────────────────────
test('v1.5: grass attacker vs water defender 相克可激发，resolveWildBattle 跑通且 turns 非空', () => {
  // buildMoveSet 是 buildPokemonMoveSet 的别名（韩明新增）
  assert.equal(buildMoveSet, buildPokemonMoveSet, 'buildMoveSet 应是 buildPokemonMoveSet 别名');

  // 草虫 attacker 招式集应包含 vine_whip（grass）
  const grassMoves = buildPokemonMoveSet(creatureGrassBug, { level: 5 });
  assert.ok(Array.isArray(grassMoves) && grassMoves.length >= 2, 'creature 招式集应至少包含撞击 + 类型招');
  const moveNames = grassMoves.map(m => m.name);
  assert.ok(moveNames.includes('vine_whip'), 'grass 类型应解锁 vine_whip');

  // 相克：grass vine_whip → water defender 应为 2x
  const eff = battleTypeEffectiveness('vine_whip'.startsWith('vine') ? 'grass' : 'normal', getEntityTypes(creatureWater));
  assert.equal(eff, 2, 'grass → water 相克倍率 = 2');

  // 完整战斗烟雾：creature vs creature，至少跑 1 回合不抛
  const battle = resolveWildBattle({
    user: { id: 1, username: 'tester' },
    pet: { instanceId: 'p1', pokemonId: 1, nickname: '小芽', level: 8, friendship: 50 },
    petPokemon: creatureGrassBug,
    targetPokemon: creatureWater,
    seed: 'v1.5-cross-type-smoke',
    now: '2026-05-23T00:00:00.000Z',
  });
  assert.equal(battle.ok, true, 'resolveWildBattle 应返回 ok:true');
  assert.ok(Array.isArray(battle.turns) && battle.turns.length > 0, 'turns 数组应非空');
  assert.ok(battle.petPower > 0 && battle.targetPower > 0, '双方战力应 > 0（适配层若漏读 baseStats 会塌到 0）');
  // 防回归：估算 power 必须用上 creature baseStats，不该为兜底 0
  assert.ok(estimateWildPokemonBattlePower(creatureDragon) > estimateWildPokemonBattlePower(creatureWater),
    'dragon 总能力 466 应高于 water 总能力 195');
});
