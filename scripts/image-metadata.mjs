import { readFile } from 'node:fs/promises';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_START_OF_FRAME_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3,
  0xc5, 0xc6, 0xc7,
  0xc9, 0xca, 0xcb,
  0xcd, 0xce, 0xcf,
]);

function unavailable(error = 'unsupported or invalid image') {
  return {
    width: 0,
    height: 0,
    hasAlpha: null,
    format: null,
    ok: false,
    error,
  };
}

function pngMetadata(buffer) {
  if (buffer.length < 33 || !buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    return unavailable('invalid PNG signature or IHDR');
  }
  const ihdrLength = buffer.readUInt32BE(8);
  const ihdrType = buffer.subarray(12, 16).toString('ascii');
  if (ihdrLength !== 13 || ihdrType !== 'IHDR') return unavailable('invalid PNG IHDR');

  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  const colorType = buffer[25];
  let hasTransparencyChunk = false;
  let offset = 8;
  while (offset + 12 <= buffer.length) {
    const chunkLength = buffer.readUInt32BE(offset);
    const chunkEnd = offset + 12 + chunkLength;
    if (chunkEnd > buffer.length) return unavailable('truncated PNG chunk');
    const chunkType = buffer.subarray(offset + 4, offset + 8).toString('ascii');
    if (chunkType === 'tRNS') hasTransparencyChunk = true;
    offset = chunkEnd;
    if (chunkType === 'IEND') break;
  }

  const hasAlpha = colorType === 4 || colorType === 6 || hasTransparencyChunk;
  const ok = width > 0 && height > 0;
  return {
    width,
    height,
    hasAlpha,
    format: 'png',
    ok,
    error: ok ? null : 'invalid PNG dimensions',
  };
}

function jpegMetadata(buffer) {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    return unavailable('invalid JPEG signature');
  }

  let offset = 2;
  while (offset + 3 < buffer.length) {
    while (offset < buffer.length && buffer[offset] === 0xff) offset += 1;
    if (offset >= buffer.length) break;
    const marker = buffer[offset];
    offset += 1;
    if (marker === 0xd8 || marker === 0x01) continue;
    if (marker === 0xd9 || marker === 0xda) break;
    if (offset + 2 > buffer.length) return unavailable('truncated JPEG segment');
    const segmentLength = buffer.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > buffer.length) {
      return unavailable('invalid JPEG segment length');
    }
    if (JPEG_START_OF_FRAME_MARKERS.has(marker)) {
      if (segmentLength < 7) return unavailable('invalid JPEG start-of-frame segment');
      const height = buffer.readUInt16BE(offset + 3);
      const width = buffer.readUInt16BE(offset + 5);
      const ok = width > 0 && height > 0;
      return {
        width,
        height,
        hasAlpha: false,
        format: 'jpeg',
        ok,
        error: ok ? null : 'invalid JPEG dimensions',
      };
    }
    offset += segmentLength;
  }
  return unavailable('JPEG dimensions not found');
}

function svgAttribute(tag, name) {
  const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*(["'])(.*?)\\1`, 'i'));
  return match?.[2]?.trim() || '';
}

function svgLength(value) {
  const match = String(value).match(/^([0-9]+(?:\.[0-9]+)?)(?:px)?$/i);
  if (!match) return 0;
  const length = Number(match[1]);
  return Number.isFinite(length) && length > 0 ? length : 0;
}

function svgMetadata(buffer) {
  const text = buffer.toString('utf8');
  const root = text.match(/<svg\b[^>]*>/i)?.[0];
  if (!root) return unavailable('invalid SVG root');

  let width = svgLength(svgAttribute(root, 'width'));
  let height = svgLength(svgAttribute(root, 'height'));
  if (!width || !height) {
    const viewBox = svgAttribute(root, 'viewBox')
      .split(/[\s,]+/)
      .map(Number);
    if (viewBox.length === 4 && viewBox.every(Number.isFinite)) {
      width ||= viewBox[2] > 0 ? viewBox[2] : 0;
      height ||= viewBox[3] > 0 ? viewBox[3] : 0;
    }
  }

  const ok = width > 0 && height > 0;
  return {
    width,
    height,
    hasAlpha: null,
    format: 'svg',
    ok,
    error: ok ? null : 'SVG dimensions not found',
  };
}

export function imageMetadataFromBuffer(buffer) {
  if (!Buffer.isBuffer(buffer)) return unavailable('image data must be a Buffer');
  if (buffer.length >= PNG_SIGNATURE.length && buffer.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    return pngMetadata(buffer);
  }
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xd8) {
    return jpegMetadata(buffer);
  }
  if (buffer.toString('utf8', 0, Math.min(buffer.length, 4096)).match(/<svg\b/i)) {
    return svgMetadata(buffer);
  }
  return unavailable();
}

export async function readImageMetadata(file) {
  try {
    return imageMetadataFromBuffer(await readFile(file));
  } catch (error) {
    return unavailable(error?.message || String(error));
  }
}
