import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import {
  GACHA_RARITY_WEIGHT,
  gachaPool,
} from '../server/game-logic.mjs';

test('gacha pool only includes unevolved base-form pets', () => {
  const pool = gachaPool([
    { id: 1, displayName: 'Base Root', evolution: null },
    { id: 2, displayName: 'Base Tree Root', evolutionTree: { id: 2 } },
    { id: 3, displayName: 'Evolved Tree Child', evolutionTree: { id: 2 } },
    { id: 4, displayName: 'Evolved Chain Child', evolution: [{ id: 1 }] },
  ]);

  assert.deepEqual(pool.map(p => p.id), [1, 2]);
});

test('gacha rarity weights make rarer pets harder to pull', () => {
  assert.ok(GACHA_RARITY_WEIGHT.common > GACHA_RARITY_WEIGHT.uncommon);
  assert.ok(GACHA_RARITY_WEIGHT.uncommon > GACHA_RARITY_WEIGHT.rare);
  assert.ok(GACHA_RARITY_WEIGHT.rare > GACHA_RARITY_WEIGHT.epic);
  assert.ok(GACHA_RARITY_WEIGHT.epic > GACHA_RARITY_WEIGHT.legendary);
});

test('gacha frontend exposes xinghai-inspired pool poster, terminal, collection wall, flip cards, rarity effects, and louder rare audio', async () => {
  const app = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
  const css = await readFile(new URL('../public/styles.css', import.meta.url), 'utf8');
  const server = await readFile(new URL('../server/index.mjs', import.meta.url), 'utf8');

  for (const token of [
    'GACHA_RARITY_META',
    'gacha-shell-xinghai',
    'gacha-pool-poster',
    'gacha-terminal-panel',
    'gacha-silhouette-wall',
    'gacha-result-deck',
    'gacha-stage-charging',
    'gacha-card-cutscene',
    'gacha-xinghai-banner.webp',
    '十连九折',
    '召唤一次',
    '十连召唤',
  ]) {
    assert.match(app + css, new RegExp(token));
  }

  assert.match(app, /common:\s*\{[^}]*volume:\s*0\.35/s);
  assert.match(app, /uncommon:\s*\{[^}]*volume:\s*0\.5/s);
  assert.match(app, /rare:\s*\{[^}]*volume:\s*0\.7/s);
  assert.match(app, /epic:\s*\{[^}]*volume:\s*0\.88/s);
  assert.match(app, /legendary:\s*\{[^}]*volume:\s*1/s);
  assert.match(app, /召唤一次 <b>1<\/b> · 十连 <b>9<\/b>/);
  assert.match(app, /singleCost\)\) \|\| 1/);
  assert.match(app, /tenCost\)\) \|\| 9/);
  assert.match(server, /const GACHA_SINGLE_COST = 1;/);
  assert.match(server, /const GACHA_TEN_COST = 9;/);
  assert.doesNotMatch(app + css + server, /十连保底/);

  for (const rarity of ['common', 'uncommon', 'rare', 'epic', 'legendary']) {
    assert.match(css, new RegExp(`gacha-stage-rarity-${rarity}`));
    assert.match(css, new RegExp(`gacha-screen-${rarity}`));
  }
});
