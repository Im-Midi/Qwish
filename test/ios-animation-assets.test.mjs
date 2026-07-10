import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';

const resourceRoot = new URL('../ios-native/Sources/QwishAnimation/Resources/CreatureSheets/', import.meta.url);
const expectedCreatureIds = [1, 12, 25, 101];

test('ios native animation resources are real bundled png sprite sheets', async () => {
  const pkg = await readFile(new URL('../ios-native/Package.swift', import.meta.url), 'utf8');
  const animation = await readFile(new URL('../ios-native/Sources/QwishAnimation/QwishSpriteSheetAnimation.swift', import.meta.url), 'utf8');
  const smoke = await readFile(new URL('../ios-native/Sources/QwishAnimationSmoke/main.swift', import.meta.url), 'utf8');
  const generator = await readFile(new URL('../scripts/prepare-ios-animation-assets.mjs', import.meta.url), 'utf8');
  const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  const webManifest = JSON.parse(await readFile(new URL('../public/data/creature-animations.json', import.meta.url), 'utf8'));
  const nativeManifest = JSON.parse(await readFile(new URL('../ios-native/Sources/QwishAnimation/Resources/CreatureSheets/QwishNativeCreatureSheets.json', import.meta.url), 'utf8'));
  const reviewManifest = JSON.parse(await readFile(new URL('../ios-native/Animation/QwishAnimationReviewManifest.json', import.meta.url), 'utf8'));

  assert.match(pkg, /\.target\(name: "QwishAnimation", resources: \[\.process\("Resources"\)\]\)/);
  assert.match(animation, /Bundle\.module/);
  assert.match(animation, /QwishSpriteSheetAssets/);
  assert.match(animation, /QwishNativeCreatureSheets/);
  assert.match(animation, /CreatureSheets/);
  assert.match(animation, /QwishAnimationRenderContract/);
  assert.match(animation, /maxSpritePointSize:\s*CGFloat\s*=\s*112/);
  assert.match(animation, /maxSpriteScale:\s*CGFloat\s*=\s*1\.12/);
  assert.match(animation, /sourceRectPixelSnapping\s*=\s*true/);
  assert.match(animation, /nearestNeighborInterpolation\s*=\s*true/);
  assert.match(animation, /canvasClearsEveryFrame\s*=\s*true/);
  assert.match(animation, /@Environment\(\\\.displayScale\) private var displayScale/);
  assert.match(animation, /snapToDevicePixel/);
  assert.match(animation, /snappedFrameSourceRect/);
  assert.match(animation, /QwishRemoteSpriteSheetLoader/);
  assert.match(animation, /private static let loadedCatalog/);
  assert.match(animation, /URLCache/);
  assert.match(animation, /returnCacheDataElseLoad/);
  assert.match(animation, /maximumAssetBytes = 8 \* 1024 \* 1024/);
  assert.match(animation, /diskCacheBytes = 192 \* 1024 \* 1024/);
  assert.match(animation, /CGImageSourceCreateWithData/);
  assert.match(animation, /path\.hasPrefix\("\/assets\/creatures\/"\)/);
  assert.match(animation, /baseURL\.scheme\?\.lowercased\(\) == "https"/);
  assert.match(animation, /hasSameHTTPSOrigin\(responseURL, as: url\)/);
  assert.match(animation, /responseURL\.path\.hasPrefix\("\/assets\/creatures\/"\)/);
  assert.match(animation, /\.unavailable\(creatureId: creatureId\)/);
  assert.match(generator, /availableCreatureIds/);
  assert.match(smoke, /bundledManifest\(creatureId: 1\)/);
  assert.match(smoke, /resourceExists\(for: manifest\)/);
  assert.match(smoke, /render contract max sprite scale/);
  assert.match(smoke, /device pixel snapping/);
  assert.equal(packageJson.scripts['ios:prepare-animation-assets'], 'node scripts/prepare-ios-animation-assets.mjs');

  assert.equal(nativeManifest.version, 1);
  assert.equal(nativeManifest.source, 'public/data/creature-animations.json');
  assert.equal(nativeManifest.format, 'png-sprite-sheet');
  assert.equal(nativeManifest.generatedFrom, 'webp-sheet');
  assert.equal(nativeManifest.requiresZeroGif, true);
  assert.deepEqual(nativeManifest.includedCreatureIds, expectedCreatureIds);
  const expectedAvailableCreatureIds = Object.keys(webManifest.animations).map(Number).sort((a, b) => a - b);
  assert.equal(expectedAvailableCreatureIds.length, 438);
  assert.deepEqual(nativeManifest.availableCreatureIds, expectedAvailableCreatureIds);
  assert.deepEqual(Object.keys(nativeManifest.animations).map(Number).sort((a, b) => a - b), expectedAvailableCreatureIds);
  assert.ok((await stat(new URL('QwishNativeCreatureSheets.json', resourceRoot))).size < 300 * 1024);
  assert.deepEqual(Object.keys(nativeManifest.assetQuality).map(Number).sort((a, b) => a - b), expectedCreatureIds);
  assert.deepEqual(reviewManifest.renderQualityContract, {
    minFramePaddingPixels: 2,
    maxSpritePointSize: 112,
    maxSpriteScale: 1.12,
    sourceRectPixelSnapping: true,
    nearestNeighborInterpolation: true,
    canvasClearsEveryFrame: true,
    textureBleedGuard: true,
    reducedMotionRequired: true,
  });

  const resourceNames = await readdir(resourceRoot);
  assert.equal(resourceNames.some(name => name.toLowerCase().endsWith('.gif')), false);
  assert.deepEqual(
    resourceNames.filter(name => name.endsWith('.png')).sort(),
    expectedCreatureIds.map(id => `creature-sheet-${id}.png`).sort(),
  );

  const remoteAnimation = nativeManifest.animations['2'];
  assert.equal(remoteAnimation.creatureId, 2);
  assert.equal(remoteAnimation.resource, null);
  assert.equal(remoteAnimation.sourceWebp, 'public/assets/creatures/sheets/2.webp');
  assert.equal(remoteAnimation.sourceFallback, 'public/assets/creatures/2.png');
  for (const field of ['frameWidth', 'frameHeight', 'frames', 'columns', 'rows', 'sheetWidth', 'sheetHeight', 'padding', 'fps']) {
    assert.equal(remoteAnimation[field], webManifest.animations['2'][field], `remote field ${field} should match`);
  }

  for (const id of expectedCreatureIds) {
    const nativeAnimation = nativeManifest.animations[String(id)];
    const webAnimation = webManifest.animations[String(id)];
    assert.ok(nativeAnimation, `missing native animation for ${id}`);
    assert.ok(webAnimation, `missing web animation for ${id}`);
    assert.equal(nativeAnimation.creatureId, id);
    assert.equal(nativeAnimation.imageName, `creature-sheet-${id}`);
    assert.equal(nativeAnimation.resource, `creature-sheet-${id}.png`);
    assert.equal(nativeAnimation.sourceWebp, `public/assets/creatures/sheets/${id}.webp`);
    assert.equal(nativeAnimation.sourceFallback, `public/assets/creatures/${id}.png`);
    for (const field of ['frameWidth', 'frameHeight', 'frames', 'columns', 'rows', 'sheetWidth', 'sheetHeight', 'padding', 'fps']) {
      assert.equal(nativeAnimation[field], webAnimation[field], `field ${field} should match for ${id}`);
    }
    const quality = nativeManifest.assetQuality[String(id)];
    assert.equal(quality.ok, true, `asset quality should pass for ${id}`);
    assert.equal(quality.pngWidth, webAnimation.sheetWidth, `png width should match for ${id}`);
    assert.equal(quality.pngHeight, webAnimation.sheetHeight, `png height should match for ${id}`);
    assert.equal(quality.expectedGridWidth, webAnimation.sheetWidth, `grid width should match for ${id}`);
    assert.equal(quality.expectedGridHeight, webAnimation.sheetHeight, `grid height should match for ${id}`);
    assert.equal(quality.paddingOpaquePixels, 0, `padding should be transparent for ${id}`);
    assert.equal(quality.unusedFrameOpaquePixels, 0, `unused frames should be transparent for ${id}`);
    assert.equal(quality.transparentPaddingConfirmed, true, `transparent padding should be confirmed for ${id}`);
    assert.equal(quality.unusedFramesTransparentConfirmed, true, `unused frame transparency should be confirmed for ${id}`);
    assert.equal(quality.textureBleedGuardConfirmed, true, `texture bleed guard should be confirmed for ${id}`);
    assert.deepEqual(quality.errors, []);

    const png = await readFile(new URL(`creature-sheet-${id}.png`, resourceRoot));
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.ok((await stat(new URL(`creature-sheet-${id}.png`, resourceRoot))).size > 1024);
  }
});
