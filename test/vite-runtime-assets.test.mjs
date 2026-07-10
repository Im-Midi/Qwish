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

test('Vite build preserves runtime public assets for dist preview/static deploys', async () => {
  const viteConfig = await readFile(path.join(ROOT, 'vite.config.mjs'), 'utf8');
  const adminJs = await readFile(path.join(ROOT, 'public/admin.js'), 'utf8');

  assert.match(viteConfig, /const RUNTIME_PUBLIC_PATHS = \[/);
  assert.match(viteConfig, /function preserveRuntimePublicAssets\(\)/);
  assert.match(viteConfig, /name: 'preserve-runtime-public-assets'/);
  assert.match(viteConfig, /plugins: \[preserveRuntimePublicAssets\(\)\]/);

  for (const relPath of ['assets', 'data', 'vendor', 'manifest.json', 'sw.js']) {
    assert.match(viteConfig, new RegExp(`'${relPath.replace('.', '\\.')}'`));
    assert.equal(await exists(path.join('public', relPath)), true, `public/${relPath} should exist`);
  }

  for (const relPath of [
    'public/assets/ui/spirit-logo.svg',
    'public/assets/ui/qiwsh-icon-96.png',
    'public/data/items.json',
    'public/data/creature-animations.json',
    'public/vendor/qrcode-generator.mjs',
  ]) {
    assert.equal(await exists(relPath), true, `${relPath} should exist`);
  }

  assert.doesNotMatch(adminJs, /\/assets\/placeholder\.png/);
  assert.match(adminJs, /\/assets\/ui\/spirit-logo\.svg/);
});
