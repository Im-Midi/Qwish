import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function exists(relPath) {
  try {
    await access(path.join(ROOT, relPath));
    return true;
  } catch {
    return false;
  }
}

test('creature sprite runtime uses natural detail sizing and snapped sheet positions', async () => {
  const app = await readFile(path.join(ROOT, 'public/app.js'), 'utf8');
  const css = await readFile(path.join(ROOT, 'public/styles.css'), 'utf8');

  assert.match(app, /--sprite-natural-width:\$\{frameWidth\}px/);
  assert.match(app, /data-sheet-width="\$\{escapeAttr\(String\(sheetWidth\)\)\}"/);
  assert.match(app, /function snapSpriteCssPx\(value\)/);
  assert.match(app, /snapSpriteCssPx\(rec\.sheetWidth \* scaleX\)/);
  assert.match(app, /snapSpriteCssPx\(col \* \(width \+ gapX\)\)/);

  const compactRule = css.match(/\.detail-sprite\.compact-sprite \.creature-sprite-player\{[\s\S]{0,260}?\}/);
  assert.ok(compactRule, 'warehouse/detail compact sprite rule exists');
  assert.match(compactRule[0], /width:min\(var\(--sprite-natural-width,96px\),128px\)/);
  assert.match(compactRule[0], /image-rendering:pixelated/);
  assert.doesNotMatch(compactRule[0], /180px|184px/);
});

test('shop and gacha compact layout keeps MacBook Air controls in view', async () => {
  const app = await readFile(path.join(ROOT, 'public/app.js'), 'utf8');
  const css = await readFile(path.join(ROOT, 'public/styles.css'), 'utf8');

  assert.match(app, /function renderGachaPosterSprites\(\)[\s\S]*?loading="eager"/);
  assert.match(app, /function renderGachaSilhouetteWall\(poolCount = 24\)[\s\S]*?loading="eager"/);
  assert.match(css, /v1\.8\.2: MacBook Air\/iOS compact pass for shop and gacha/);
  assert.match(css, /v1\.8\.4: keep the mobile equipment store transactional/);
  assert.match(css, /@media \(min-width:761px\) and \(max-height:800px\)\{[\s\S]*?\.gacha-terminal-panel \.gacha-stage\{[\s\S]*?min-height:248px/);
  assert.match(css, /@media \(min-width:761px\) and \(max-height:800px\)\{[\s\S]*?\.gacha-terminal-panel \.gacha-btn\{[\s\S]*?min-height:62px/);
  assert.match(css, /\.gacha-silhouette-slot:nth-child\(n\+13\)\{\s*display:none/);
  assert.match(css, /v1\.8\.3: final MacBook Air containment for the equipment shop/);
  assert.match(css, /@media \(min-width:761px\) and \(max-height:860px\)\{[\s\S]*?grid-template-columns:minmax\(0,40%\) minmax\(0,1fr\) !important/);
  assert.match(css, /@media \(min-width:761px\) and \(max-height:860px\)\{[\s\S]*?repeat\(auto-fit,minmax\(126px,1fr\)\) !important/);
});

test('critical shop and gacha image assets exist locally', async () => {
  const required = [
    'public/assets/ui/no-pokemon-selected-image.png',
    'public/assets/star-shop/gacha-xinghai-banner.webp',
    'public/assets/star-shop/star-compass-emblem-v2.png',
    'public/assets/star-shop/rename-book.png',
    'public/assets/star-shop/coins-small-pile.png',
    'public/assets/star-shop/coins-sack.png',
    'public/assets/star-shop/coins-small-chest.png',
    'public/assets/star-shop/coins-large-chest.png',
    'public/assets/star-shop/coins-mountain.png',
    'public/assets/star-shop/set-common-training.png',
    'public/assets/star-shop/set-rare-nature.png',
    'public/assets/star-shop/set-rare-void.png',
    'public/assets/star-shop/set-epic-blood.png',
    'public/assets/star-shop/set-legendary-gold.png',
    'public/assets/creatures/1.png',
    'public/assets/creatures/4.png',
    'public/assets/creatures/7.png',
    'public/assets/creatures/25.png',
    'public/assets/creatures/39.png',
    'public/assets/creatures/52.png',
    'public/assets/creatures/120.png',
  ];
  for (const rel of required) {
    assert.equal(await exists(rel), true, `${rel} should exist`);
  }

  const starShop = JSON.parse(await readFile(path.join(ROOT, 'server/data/star-shop-sets.json'), 'utf8'));
  const slotMap = {
    helmet: 'helmet',
    armor: 'armor',
    greaves: 'boots',
    boots: 'boots',
    gloves: 'weapon',
    pauldrons: 'armor',
    necklace: 'necklace',
    ring: 'ring',
    mask: 'helmet',
  };
  for (const set of starShop.sets || []) {
    for (const item of set.items || []) {
      const slot = slotMap[item.slot];
      assert.ok(slot, `slot ${item.slot} is mapped to an item art family`);
      assert.equal(
        await exists(`public/assets/star-shop/items/item-${set.rarity}-${slot}.png`),
        true,
        `${set.rarity}/${item.slot} should resolve to local item art`,
      );
    }
  }
});

test('frontend runtime stays free of Three.js bundle dependencies', async () => {
  const app = await readFile(path.join(ROOT, 'public/app.js'), 'utf8');
  const css = await readFile(path.join(ROOT, 'public/styles.css'), 'utf8');
  const viteConfig = await readFile(path.join(ROOT, 'vite.config.mjs'), 'utf8');
  const vendorScript = await readFile(path.join(ROOT, 'scripts/vendor-download.ps1'), 'utf8');
  const pkg = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));
  const packageLock = await readFile(path.join(ROOT, 'package-lock.json'), 'utf8');
  const indexHtml = await readFile(path.join(ROOT, 'public/index.html'), 'utf8');
  const adminHtml = await readFile(path.join(ROOT, 'public/admin.html'), 'utf8');
  const runtimeSource = app + css + indexHtml + adminHtml;

  assert.match(app, /function setupHiDpiCanvas/);
  assert.match(app, /function mountCanvasPetStage/);
  assert.match(app, /class="equipment-armory-canvas"/);
  assert.doesNotMatch(runtimeSource, /ensureThree|\/vendor\/three\.module|THREE\./);
  assert.doesNotMatch(runtimeSource, /<script[^>]+three/i);
  assert.doesNotMatch(runtimeSource, /equipment-three|three-pet-stage|threeStageCleanup|equipmentShopThreeCleanup/);
  assert.equal(pkg.dependencies?.three, undefined);
  assert.equal(pkg.devDependencies?.three, undefined);
  assert.doesNotMatch(packageLock, /"three"|node_modules\/three|three\.module|three@/);
  assert.doesNotMatch(viteConfig, /['"]three['"]/);
  assert.doesNotMatch(vendorScript, /three\.module|three\.js|three@/);
  assert.equal(await exists('public/vendor/three.module.min.js'), false);
  assert.equal(await exists('public/vendor/three.core.min.js'), false);
});
