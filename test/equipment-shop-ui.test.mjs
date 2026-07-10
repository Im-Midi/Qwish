import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

test('equipment shop exposes armory layout without dropping purchase utilities', async () => {
  const app = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
  const css = await readFile(new URL('../public/styles.css', import.meta.url), 'utf8');
  const gameLogic = await readFile(new URL('../server/game-logic.mjs', import.meta.url), 'utf8');
  const shopData = JSON.parse(await readFile(new URL('../server/data/star-shop-sets.json', import.meta.url), 'utf8'));
  const itemAssetFiles = new Set(await readdir(new URL('../public/assets/star-shop/items/', import.meta.url)));
  const source = app + css + gameLogic;
  const expectedShopSlots = ['helmet', 'armor', 'greaves', 'boots', 'gloves', 'pauldrons', 'necklace', 'ring', 'mask'];
  const displaySlotsMatch = app.match(/const EQUIPMENT_SHOP_DISPLAY_SLOTS\s*=\s*\[([^\]]+)\]/s);
  assert.ok(displaySlotsMatch);
  const displaySlots = [...displaySlotsMatch[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  assert.deepEqual(displaySlots, expectedShopSlots);
  const petCoreStart = app.indexOf('function renderEquipmentPetCore()');
  const petCoreEnd = app.indexOf('async function initEquipmentShopFxScene()', petCoreStart);
  const hudStart = app.indexOf('function renderEquipmentShopHud()');
  const hudEnd = app.indexOf('async function initEquipmentArmoryScene()', hudStart);
  const equipmentPetFallbackSource = app.slice(petCoreStart, petCoreEnd) + app.slice(hudStart, hudEnd);

  for (const token of [
    'equipment-shop-shell',
    'equipment-armory-panel',
    'equipment-armory-showcase',
    'equipment-armory-canvas',
    'equipment-slot-chip',
    'equipment-market-panel',
    'equipment-set-card',
    'equipment-set-art',
    'equipment-tool-panel',
    'equipment-set-image',
    'equipment-slot-art',
    'equipment-rename-img',
    'coin-pack-img',
    'coin-pack-bonus',
    'equipment-shop-fx-canvas',
    'equipment-item-grid',
    'equipment-item-img',
    'xinghai-equipment-panel',
    'xinghai-equipment-slot',
    'xinghai-equipment-card',
    'star-compass-emblem-v2.png',
    'EQUIPMENT_SHOP_ASSET_BASE',
    'EQUIPMENT_SHOP_DISPLAY_SLOTS',
    'EQUIPMENT_SHOP_ITEM_SLOT_ART',
    'equipmentShopActivePartner',
    'renderEquipmentPetCore',
    'initEquipmentArmoryScene',
    'initEquipmentShopFxScene',
    'equipmentShopItemAsset',
    'equipmentShopRarityColor',
    'no-pokemon-selected-image.png',
  ]) {
    assert.match(source, new RegExp(token));
  }

  assert.match(app, /const EQUIP_SLOTS\s*=\s*\[\.\.\.EQUIPMENT_SHOP_DISPLAY_SLOTS\]/);
  assert.match(app, /equipmentShopItemAsset\(e,\s*slot\)/);
  assert.match(app, /equipmentShopItemAsset\(it,\s*it\.slot\)/);
  assert.doesNotMatch(app, /equipment-hud-tabs[\s\S]{0,320}data-go-view=/);
  assert.doesNotMatch(app, /equipment-hud-tabs[\s\S]{0,320}(我的装备|兑换商店|图鉴)/);
  assert.match(app, /COIN_TOPUP_PRESETS\s*=\s*\[6,\s*30,\s*68,\s*128,\s*288\]/);
  assert.doesNotMatch(app, /九部位锻造台|强化工坊|💎|钻石|宝石|coin-qty-other/);
  assert.match(app, /装备部位 <small><b>\$\{EQUIPMENT_SHOP_DISPLAY_SLOTS\.length\}<\/b>部件<\/small>/);
  assert.match(app, /购买后发放完整 \$\{EQUIPMENT_SHOP_DISPLAY_SLOTS\.length\} 件核心套装/);
  assert.match(css, /main:has\(\.equipment-shop-page\)/);
  assert.match(css, /\.equipment-shop-page\{[\s\S]{1,400}position:relative/);
  assert.doesNotMatch(app + css, /equipment-shop-frame-bg|equipment-shop-frame\.png|16-bit 宠物学习 RPG|equipment-help-dot|装备说明/);
  assert.match(equipmentPetFallbackSource, /EQUIPMENT_SHOP_PET_FALLBACK/);
  assert.doesNotMatch(equipmentPetFallbackSource, /spirit-logo\.svg/);
  assert.match(css, /--slot-radius:clamp\(176px,13vw,216px\)/);
  assert.match(css, /grid-template-rows:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(css, /\.equipment-pet-core img\{[\s\S]{1,220}opacity:1/);
  assert.doesNotMatch(css, /\.equipment-pet-core img\{[\s\S]{1,220}opacity:0/);
  assert.match(css, /@keyframes equipmentItemPulse/);
  assert.doesNotMatch(app, /\beq-slot\b|EQUIP_SLOT_EMOJI|\bit\.icon\b|equipment-icon-fallback/);
  assert.doesNotMatch(app + css, /equipment-wallet-plus|充值金币/);
  for (const rarity of ['common', 'uncommon', 'rare', 'epic', 'legendary']) {
    for (const slot of ['helmet', 'armor', 'weapon', 'boots', 'necklace', 'ring']) {
      assert.equal(itemAssetFiles.has(`item-${rarity}-${slot}.png`), true);
    }
  }
  assert.equal(shopData.sets.every(set => Array.isArray(set.items) && set.items.length === expectedShopSlots.length), true);
  assert.equal(shopData.sets.every(set => expectedShopSlots.every(slot => set.items.some(item => item.slot === slot))), true);
  assert.equal(shopData.sets.every(set => set.setBonus && Object.hasOwn(set.setBonus, '9')), true);
  for (const setId of ['star-shop-common', 'star-shop-uncommon', 'star-shop-rare', 'star-shop-epic', 'star-shop-legendary']) {
    assert.match(gameLogic, new RegExp(`'${setId}'\\s*:`));
    assert.match(app, new RegExp(`'${setId}'\\s*:`));
  }

  for (const preservedHook of [
    'id="starShopGrid"',
    'id="renameCardCard"',
    'id="coinTopupCard"',
    'star-shop-buy-btn',
    'set-card-detail-toggle',
    'buyRenameCardBtn',
    'coinBuyBtn',
  ]) {
    assert.match(app, new RegExp(preservedHook));
  }
});
