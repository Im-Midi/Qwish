import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('shop/gacha layout diagnostics captures MacBook Air and mobile evidence', async () => {
  const script = await readFile(path.join(ROOT, 'scripts/diagnose-shop-gacha-layout.mjs'), 'utf8');
  const pkg = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));

  assert.equal(pkg.scripts['prelaunch:shop-gacha-layout'], 'node scripts/diagnose-shop-gacha-layout.mjs');
  assert.match(script, /MacBook Air 1440x800/);
  assert.match(script, /iPhone logical 390x844/);
  assert.match(script, /shop-gacha-layout-screenshots-\$\{stamp\}/);
  assert.match(script, /shop-gacha-layout-diagnostics-\$\{stamp\}\.json/);
  assert.match(script, /--headless=new/);
  assert.match(script, /--disable-dev-shm-usage/);
  assert.match(script, /Page\.captureScreenshot/);
  assert.match(script, /document\.documentElement\.scrollWidth - innerWidth/);
  assert.match(script, /brokenImages/);
  assert.match(script, /age:\s*14/);
  assert.match(script, /grade:\s*8/);
  assert.match(script, /当前用户/);
  assert.match(script, /#shopNavBtn/);
  assert.match(script, /terminateChild/);
  assert.match(script, /SIGKILL/);
  assert.match(script, /overflowingElements/);
  assert.match(script, /#gachaSingleBtn/);
  assert.match(script, /#gachaTenBtn/);
  assert.match(script, /\.star-shop-buy-btn/);
});
