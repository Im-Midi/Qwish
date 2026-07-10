#!/usr/bin/env node
import { execFile } from 'node:child_process';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { inflateSync } from 'node:zlib';

const execFileAsync = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_IDS = [1, 12, 25, 101];
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const RESOURCE_DIR = path.join(ROOT, 'ios-native/Sources/QwishAnimation/Resources/CreatureSheets');
const SOURCE_MANIFEST = path.join(ROOT, 'public/data/creature-animations.json');

function parseArgs(argv) {
  const args = {
    ids: DEFAULT_IDS,
    json: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--json') {
      args.json = true;
    } else if (arg === '--ids') {
      const value = argv[index + 1];
      if (!value) throw new Error('--ids requires a comma-separated value');
      args.ids = value.split(',').map(part => Number(part.trim())).filter(Boolean);
      index += 1;
    } else if (arg.startsWith('--ids=')) {
      args.ids = arg.slice('--ids='.length).split(',').map(part => Number(part.trim())).filter(Boolean);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!args.ids.length) throw new Error('At least one creature id is required');
  return args;
}

async function convertWebpToPng(source, destination) {
  await execFileAsync('sips', ['-s', 'format', 'png', source, '--out', destination], {
    cwd: ROOT,
    maxBuffer: 1024 * 1024,
  });
}

async function listFilesRecursive(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await listFilesRecursive(fullPath));
    else files.push(fullPath);
  }
  return files;
}

function paethPredictor(left, up, upperLeft) {
  const estimate = left + up - upperLeft;
  const leftDistance = Math.abs(estimate - left);
  const upDistance = Math.abs(estimate - up);
  const upperLeftDistance = Math.abs(estimate - upperLeft);
  if (leftDistance <= upDistance && leftDistance <= upperLeftDistance) return left;
  if (upDistance <= upperLeftDistance) return up;
  return upperLeft;
}

function parseRgbaPng(buffer) {
  if (!buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    throw new Error('invalid PNG signature');
  }

  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  const bitDepth = buffer[24];
  const colorType = buffer[25];
  const compression = buffer[26];
  const filterMethod = buffer[27];
  const interlace = buffer[28];
  if (bitDepth !== 8 || colorType !== 6 || compression !== 0 || filterMethod !== 0 || interlace !== 0) {
    throw new Error(`unsupported PNG format: bitDepth=${bitDepth} colorType=${colorType} compression=${compression} filter=${filterMethod} interlace=${interlace}`);
  }

  const idatChunks = [];
  let offset = 8;
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IDAT') idatChunks.push(data);
    offset += length + 12;
    if (type === 'IEND') break;
  }
  if (!idatChunks.length) throw new Error('PNG has no IDAT chunks');

  const raw = inflateSync(Buffer.concat(idatChunks));
  const bytesPerPixel = 4;
  const stride = width * bytesPerPixel;
  const pixels = Buffer.alloc(height * stride);
  let readOffset = 0;
  for (let y = 0; y < height; y += 1) {
    const filter = raw[readOffset];
    readOffset += 1;
    const row = raw.subarray(readOffset, readOffset + stride);
    readOffset += stride;
    const outputRow = pixels.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x += 1) {
      const left = x >= bytesPerPixel ? outputRow[x - bytesPerPixel] : 0;
      const up = y > 0 ? pixels[(y - 1) * stride + x] : 0;
      const upperLeft = y > 0 && x >= bytesPerPixel ? pixels[(y - 1) * stride + x - bytesPerPixel] : 0;
      let value = row[x];
      if (filter === 1) value = (value + left) & 0xff;
      else if (filter === 2) value = (value + up) & 0xff;
      else if (filter === 3) value = (value + Math.floor((left + up) / 2)) & 0xff;
      else if (filter === 4) value = (value + paethPredictor(left, up, upperLeft)) & 0xff;
      else if (filter !== 0) throw new Error(`unsupported PNG row filter ${filter}`);
      outputRow[x] = value;
    }
  }
  return { width, height, pixels };
}

function alphaAt(png, x, y) {
  return png.pixels[(y * png.width + x) * 4 + 3];
}

function inspectSpriteSheetPng(buffer, animation) {
  const png = parseRgbaPng(buffer);
  const expectedWidth = animation.sheetWidth;
  const expectedHeight = animation.sheetHeight;
  const frameStrideX = animation.frameWidth + animation.padding;
  const frameStrideY = animation.frameHeight + animation.padding;
  let paddingOpaquePixels = 0;
  let unusedFrameOpaquePixels = 0;

  for (let y = 0; y < png.height; y += 1) {
    for (let x = 0; x < png.width; x += 1) {
      const column = Math.floor(x / frameStrideX);
      const row = Math.floor(y / frameStrideY);
      const xInCell = x - column * frameStrideX;
      const yInCell = y - row * frameStrideY;
      const inFrameCell = column < animation.columns
        && row < animation.rows
        && xInCell < animation.frameWidth
        && yInCell < animation.frameHeight;
      const alpha = alphaAt(png, x, y);
      if (!inFrameCell) {
        if (alpha > 0) paddingOpaquePixels += 1;
        continue;
      }
      const frameIndex = row * animation.columns + column;
      if (frameIndex >= animation.frames && alpha > 0) unusedFrameOpaquePixels += 1;
    }
  }

  const expectedGridWidth = animation.columns * animation.frameWidth + (animation.columns - 1) * animation.padding;
  const expectedGridHeight = animation.rows * animation.frameHeight + (animation.rows - 1) * animation.padding;
  const errors = [
    png.width === expectedWidth ? '' : `PNG width ${png.width} does not match manifest sheetWidth ${expectedWidth}`,
    png.height === expectedHeight ? '' : `PNG height ${png.height} does not match manifest sheetHeight ${expectedHeight}`,
    expectedGridWidth === expectedWidth ? '' : `manifest grid width ${expectedGridWidth} does not match sheetWidth ${expectedWidth}`,
    expectedGridHeight === expectedHeight ? '' : `manifest grid height ${expectedGridHeight} does not match sheetHeight ${expectedHeight}`,
    animation.padding >= 2 ? '' : 'frame padding must be at least 2px for texture bleed guard',
    paddingOpaquePixels === 0 ? '' : `${paddingOpaquePixels} opaque pixels found in frame padding`,
    unusedFrameOpaquePixels === 0 ? '' : `${unusedFrameOpaquePixels} opaque pixels found in unused frame cells`,
  ].filter(Boolean);

  return {
    ok: errors.length === 0,
    pngWidth: png.width,
    pngHeight: png.height,
    expectedGridWidth,
    expectedGridHeight,
    paddingOpaquePixels,
    unusedFrameOpaquePixels,
    transparentPaddingConfirmed: paddingOpaquePixels === 0,
    unusedFramesTransparentConfirmed: unusedFrameOpaquePixels === 0,
    textureBleedGuardConfirmed: animation.padding >= 2 && paddingOpaquePixels === 0,
    errors,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const sourceManifest = JSON.parse(await readFile(SOURCE_MANIFEST, 'utf8'));
  await mkdir(RESOURCE_DIR, { recursive: true });

  const availableCreatureIds = Object.keys(sourceManifest.animations)
    .map(Number)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const animations = Object.fromEntries(availableCreatureIds.map(id => {
    const animation = sourceManifest.animations[String(id)];
    return [String(id), {
      creatureId: id,
      imageName: `creature-sheet-${id}`,
      resource: null,
      sourceWebp: animation.src.replace(/^\//, 'public/'),
      sourceFallback: animation.fallback.replace(/^\//, 'public/'),
      frameWidth: animation.frameWidth,
      frameHeight: animation.frameHeight,
      frames: animation.frames,
      columns: animation.columns,
      rows: animation.rows,
      sheetWidth: animation.sheetWidth,
      sheetHeight: animation.sheetHeight,
      padding: animation.padding,
      fps: animation.fps,
    }];
  }));
  const assetQuality = {};
  const converted = [];

  for (const id of args.ids) {
    const animation = sourceManifest.animations[String(id)];
    if (!animation) throw new Error(`Missing animation manifest for creature ${id}`);

    const sourceWebp = path.join(ROOT, animation.src.replace(/^\//, 'public/'));
    const imageName = `creature-sheet-${id}`;
    const resource = `${imageName}.png`;
    const destination = path.join(RESOURCE_DIR, resource);

    await stat(sourceWebp);
    await convertWebpToPng(sourceWebp, destination);
    const output = await stat(destination);
    const quality = inspectSpriteSheetPng(await readFile(destination), animation);
    if (!quality.ok) {
      throw new Error(`iOS animation asset quality failed for creature ${id}: ${quality.errors.join('; ')}`);
    }

    animations[String(id)].resource = resource;
    assetQuality[String(id)] = quality;
    converted.push({ id, resource, bytes: output.size, assetQuality: quality });
  }

  const gifFiles = (await listFilesRecursive(path.join(ROOT, 'ios-native')))
    .filter(file => file.toLowerCase().endsWith('.gif'))
    .map(file => path.relative(ROOT, file).split(path.sep).join('/'));
  if (gifFiles.length) {
    throw new Error(`GIF files are not allowed in the iOS native bundle: ${gifFiles.join(', ')}`);
  }

  const nativeManifest = {
    version: 1,
    source: 'public/data/creature-animations.json',
    format: 'png-sprite-sheet',
    generatedFrom: 'webp-sheet',
    requiresZeroGif: true,
    includedCreatureIds: args.ids,
    availableCreatureIds,
    assetQuality,
    animations,
  };

  const manifestPath = path.join(RESOURCE_DIR, 'QwishNativeCreatureSheets.json');
  await writeFile(manifestPath, `${JSON.stringify(nativeManifest, null, 2)}\n`);

  const result = { ok: true, resourceDir: RESOURCE_DIR, manifestPath, converted };
  if (args.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    for (const item of converted) {
      console.log(`converted creature ${item.id} -> ${item.resource} (${item.bytes} bytes)`);
    }
    console.log(`wrote ${manifestPath}`);
  }
}

main().catch(error => {
  console.error(error.message);
  process.exit(1);
});
