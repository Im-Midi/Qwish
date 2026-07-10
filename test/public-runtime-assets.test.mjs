import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('runtime QR codes are generated locally without qrserver fallbacks', async () => {
  const app = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
  const css = await readFile(new URL('../public/styles.css', import.meta.url), 'utf8');
  const checkScript = await readFile(new URL('../scripts/check-local-assets.mjs', import.meta.url), 'utf8');
  const vendor = await readFile(new URL('../public/vendor/qrcode-generator.mjs', import.meta.url), 'utf8');
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

  assert.match(app, /function renderLocalQrCode\(/);
  assert.match(app, /import\('\/vendor\/qrcode-generator\.mjs'\)/);
  assert.match(app, /await renderLocalQrCode\(qrBox,\s*r\.code_url/);
  assert.match(app, /await renderLocalQrCode\(imgBox,\s*link \|\| code/);
  assert.match(css, /\.local-qr-code/);
  assert.match(css, /\.qr-error/);
  assert.match(vendor, /Licensed under the MIT license/);
  assert.match(vendor, /export const qrcode/);
  assert.equal(pkg.dependencies['qrcode-generator'], '^2.0.4');

  assert.doesNotMatch(app, /api\.qrserver|create-qr-code/);
  assert.doesNotMatch(checkScript, /api\.qrserver/);
  assert.match(checkScript, /const RUNTIME_REMOTE_ALLOWLIST = new Set\(\);/);

  const { qrcode } = await import('../public/vendor/qrcode-generator.mjs');
  const qr = qrcode(0, 'M');
  qr.addData('https://qwish.local/invite?code=TEST0604', 'Byte');
  qr.make();
  const svg = qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true, title: 'test qr', alt: 'test qr' });
  assert.match(svg, /<svg/);
  assert.match(svg, /<path/);
  assert.ok(qr.getModuleCount() > 0);
});
