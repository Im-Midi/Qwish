import { access, readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_ROOT = path.join(ROOT, 'public');
const REQUIRED_UI_ASSETS = [
  'assets/ui/qiwsh-icon.png',
  'assets/ui/spirit-logo.svg',
  'assets/ui/no-pokemon-selected-image.png',
];
const REQUIRED_STAR_SHOP_ASSETS = [
  'assets/star-shop/gacha-xinghai-banner.webp',
  'assets/star-shop/star-compass-emblem-v2.png',
  'assets/star-shop/rename-book.png',
  'assets/star-shop/coins-small-pile.png',
  'assets/star-shop/coins-sack.png',
  'assets/star-shop/coins-small-chest.png',
  'assets/star-shop/coins-large-chest.png',
  'assets/star-shop/coins-mountain.png',
  'assets/star-shop/set-common-training.png',
  'assets/star-shop/set-rare-nature.png',
  'assets/star-shop/set-rare-void.png',
  'assets/star-shop/set-epic-blood.png',
  'assets/star-shop/set-legendary-gold.png',
  'assets/star-shop/items/item-common-helmet.png',
  'assets/star-shop/items/item-common-armor.png',
  'assets/star-shop/items/item-common-weapon.png',
  'assets/star-shop/items/item-common-boots.png',
  'assets/star-shop/items/item-common-necklace.png',
  'assets/star-shop/items/item-common-ring.png',
];
const STAR_SHOP_SLOT_ASSET = {
  helmet: 'helmet',
  armor: 'armor',
  greaves: 'boots',
  boots: 'boots',
  gloves: 'weapon',
  pauldrons: 'armor',
  necklace: 'necklace',
  ring: 'ring',
  mask: 'helmet',
  weapon: 'weapon',
};
const ALLOWED_RARITIES = new Set(['common', 'uncommon', 'rare', 'epic', 'legendary']);
const RUNTIME_REMOTE_ALLOWLIST = new Set();

async function exists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function walkFiles(dir) {
  const out = [];
  async function visit(current) {
    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) await visit(fullPath);
      else if (entry.isFile()) out.push(fullPath);
    }
  }
  if (await exists(dir)) await visit(dir);
  return out;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function localPublicPath(assetPath) {
  const clean = String(assetPath || '').replace(/^\/+/, '');
  return path.join(PUBLIC_ROOT, clean);
}

function remoteUrlsIn(text) {
  const urls = text.match(/https?:\/\/[^\s"'`<>)}]+/g) || [];
  return urls.filter(url => {
    if (/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::|\/|\$|$)/.test(url)) return false;
    if (url === 'http://www.w3.org/2000/svg' || url === 'https://www.w3.org/2000/svg') return false;
    try {
      const parsed = new URL(url);
      if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') return false;
      return !RUNTIME_REMOTE_ALLOWLIST.has(parsed.hostname);
    } catch {
      return true;
    }
  });
}

const creaturesPayload = JSON.parse(await readFile(path.join(ROOT, 'server/data/creatures.json'), 'utf8'));
const creatures = Array.isArray(creaturesPayload) ? creaturesPayload : creaturesPayload.creatures;
const items = JSON.parse(await readFile(path.join(ROOT, 'public/data/items.json'), 'utf8'));
const starShop = JSON.parse(await readFile(path.join(ROOT, 'server/data/star-shop-sets.json'), 'utf8'));
const animationManifest = JSON.parse(await readFile(path.join(ROOT, 'public/data/creature-animations.json'), 'utf8'));
const animations = animationManifest.animations || animationManifest;

assert(Array.isArray(creatures), 'server/data/creatures.json must expose a creatures array');
assert(creatures.length >= 400, `creature dataset too small: ${creatures.length}`);
assert(Array.isArray(items) && items.length >= 100, `item dataset too small: ${items.length}`);
assert(animations && typeof animations === 'object', 'creature animation manifest missing animations map');

const missingCreaturePng = [];
const missingCreatureSheets = [];
const invalidAnimationEntries = [];

for (const creature of creatures) {
  const id = Number(creature.id);
  assert(Number.isFinite(id) && id > 0, `invalid creature id: ${JSON.stringify(creature)}`);
  assert(typeof creature.name === 'string' && creature.name.trim(), `creature ${id} missing name`);
  assert(Array.isArray(creature.types) && creature.types.length > 0, `creature ${id} missing types`);
  assert(ALLOWED_RARITIES.has(String(creature.rarity || '')), `creature ${id} invalid rarity: ${creature.rarity}`);

  const pngPath = path.join(PUBLIC_ROOT, 'assets/creatures', `${id}.png`);
  if (!(await exists(pngPath))) missingCreaturePng.push(id);

  const sheetPath = path.join(PUBLIC_ROOT, 'assets/creatures/sheets', `${id}.webp`);
  if (!(await exists(sheetPath))) missingCreatureSheets.push(id);

  const entry = animations[String(id)] || animations[id];
  if (!entry) {
    invalidAnimationEntries.push({ id, reason: 'missing manifest entry' });
    continue;
  }
  const src = String(entry.src || entry.sheet || '');
  if (!src.endsWith('.webp')) invalidAnimationEntries.push({ id, reason: `manifest src is not webp: ${src}` });
  if (entry.fallback && !String(entry.fallback).endsWith(`/${id}.png`)) invalidAnimationEntries.push({ id, reason: `fallback does not point to ${id}.png` });
  for (const key of ['frameWidth', 'frameHeight', 'frames', 'columns', 'rows', 'sheetWidth', 'sheetHeight']) {
    if (!Number.isFinite(Number(entry[key])) || Number(entry[key]) <= 0) invalidAnimationEntries.push({ id, reason: `invalid ${key}: ${entry[key]}` });
  }
  if (Number(entry.padding) !== 2) invalidAnimationEntries.push({ id, reason: `padding must be 2: ${entry.padding}` });
}

assert(missingCreaturePng.length === 0, `missing creature png assets: ${missingCreaturePng.slice(0, 20).join(', ')}${missingCreaturePng.length > 20 ? '...' : ''}`);
assert(missingCreatureSheets.length === 0, `missing creature webp sheets: ${missingCreatureSheets.slice(0, 20).join(', ')}${missingCreatureSheets.length > 20 ? '...' : ''}`);
assert(invalidAnimationEntries.length === 0, `invalid creature animation entries: ${JSON.stringify(invalidAnimationEntries.slice(0, 10))}`);

const creatureFiles = await walkFiles(path.join(PUBLIC_ROOT, 'assets/creatures'));
const gifFiles = creatureFiles.filter(file => /\.gif$/i.test(file));
assert(gifFiles.length === 0, `gif files are not allowed in creature runtime assets: ${gifFiles.map(file => path.relative(ROOT, file)).join(', ')}`);

const missingItemSprites = [];
for (const item of items) {
  if (!String(item.sprite || '').startsWith('/assets/')) continue;
  if (!(await exists(localPublicPath(item.sprite)))) missingItemSprites.push({ id: item.id, sprite: item.sprite });
}
assert(missingItemSprites.length === 0, `missing local item sprites: ${JSON.stringify(missingItemSprites.slice(0, 20))}`);

const missingUiAssets = [];
for (const asset of REQUIRED_UI_ASSETS) {
  if (!(await exists(path.join(PUBLIC_ROOT, asset)))) missingUiAssets.push(asset);
}
assert(missingUiAssets.length === 0, `missing required UI assets: ${missingUiAssets.join(', ')}`);

const missingStarShopAssets = [];
for (const asset of REQUIRED_STAR_SHOP_ASSETS) {
  if (!(await exists(path.join(PUBLIC_ROOT, asset)))) missingStarShopAssets.push(asset);
}
const shopSets = Array.isArray(starShop?.sets) ? starShop.sets : [];
for (const set of shopSets) {
  const rarity = String(set.rarity || '').toLowerCase();
  assert(ALLOWED_RARITIES.has(rarity), `star shop set ${set.setId || set.name || '?'} invalid rarity: ${set.rarity}`);
  for (const item of (Array.isArray(set.items) ? set.items : [])) {
    const artSlot = STAR_SHOP_SLOT_ASSET[item.slot];
    assert(artSlot, `star shop set ${set.setId || set.name || '?'} has unmapped slot: ${item.slot}`);
    const asset = `assets/star-shop/items/item-${rarity}-${artSlot}.png`;
    if (!(await exists(path.join(PUBLIC_ROOT, asset)))) missingStarShopAssets.push(asset);
  }
}
assert(missingStarShopAssets.length === 0, `missing star shop local assets: ${[...new Set(missingStarShopAssets)].join(', ')}`);

const remoteInRuntime = [];
for (const file of ['public/app.js', 'public/index.html', 'public/styles.css', 'server/index.mjs']) {
  const text = await readFile(path.join(ROOT, file), 'utf8');
  const urls = remoteUrlsIn(text);
  if (urls.length) remoteInRuntime.push({ file, urls });
}
assert(remoteInRuntime.length === 0, `runtime files contain non-allowlisted remote URLs: ${JSON.stringify(remoteInRuntime)}`);

const spriteSheetStats = await stat(path.join(PUBLIC_ROOT, 'data/creature-animations.json'));
console.log(JSON.stringify({
  ok: true,
  creatures: creatures.length,
  creaturePng: creatures.length - missingCreaturePng.length,
  creatureWebpSheets: creatures.length - missingCreatureSheets.length,
  animationManifestEntries: Object.keys(animations).length,
  creatureGifFiles: gifFiles.length,
  items: items.length,
  localItemSprites: items.filter(item => String(item.sprite || '').startsWith('/assets/')).length,
  requiredUiAssets: REQUIRED_UI_ASSETS.length,
  starShopSets: shopSets.length,
  requiredStarShopAssets: new Set([
    ...REQUIRED_STAR_SHOP_ASSETS,
    ...shopSets.flatMap(set => (set.items || []).map(item => `assets/star-shop/items/item-${String(set.rarity || '').toLowerCase()}-${STAR_SHOP_SLOT_ASSET[item.slot] || 'missing'}.png`)),
  ]).size,
  animationManifestBytes: spriteSheetStats.size,
  allowedRemoteRuntimeHosts: [...RUNTIME_REMOTE_ALLOWLIST],
}, null, 2));
