import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

test('first-screen performance gate remains scriptable and launch checklist backed by real CDP metrics', async () => {
  const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  const script = await readFile(path.join(root, 'scripts/measure-first-screen.mjs'), 'utf8');
  const report = JSON.parse(await readFile(path.join(root, 'docs/performance/fast3g-first-screen-2026-06-04.json'), 'utf8'));

  assert.equal(pkg.scripts['perf:first-screen'], 'node scripts/measure-first-screen.mjs');
  assert.match(script, /Network\.emulateNetworkConditions/);
  assert.match(script, /firstScreenReadyMs/);
  assert.match(script, /thresholdMs/);
  assert.match(script, /Fast 3G/);

  assert.equal(report.ok, true);
  assert.equal(report.thresholdMs, 2000);
  assert.equal(report.network.label, 'Fast 3G');
  assert.ok(report.metrics.firstScreenReadyMs > 0 && report.metrics.firstScreenReadyMs < 2000);
  assert.ok(report.metrics.firstContentfulPaintMs > 0 && report.metrics.firstContentfulPaintMs < 2000);
  assert.equal(report.metrics.failedRequestCount, 0);
});

test('login first screen does not block on gameplay data or oversized brand art', async () => {
  const app = await readFile(path.join(root, 'public/app.js'), 'utf8');
  const index = await readFile(path.join(root, 'public/index.html'), 'utf8');
  const server = await readFile(path.join(root, 'server/index.mjs'), 'utf8');

  const initStart = app.indexOf('async function init()');
  const initEnd = app.indexOf('// v1.5.0 许斌（代理系统前端）：4 级行政区划缓存', initStart);
  assert.ok(initStart > 0 && initEnd > initStart, 'init block should be locatable');
  const initBlock = app.slice(initStart, initEnd);

  assert.doesNotMatch(initBlock, /api\('\/api\/pokemon'/, 'init must not block first screen on full pokedex');
  assert.doesNotMatch(initBlock, /loadItemNames\(/, 'init must not block first screen on items.json');
  assert.doesNotMatch(initBlock, /loadCreatureAnimations\(/, 'init must not block first screen on animation manifest');
  assert.doesNotMatch(initBlock, /prefetchRegions\(/, 'login first screen must not prefetch region tree');
  assert.match(app, /function hydrateRuntimeData/);
  assert.match(app, /hydrateRuntimeData\(\{ rerender: true \}\)/);
  assert.match(app, /preload = 'none'/);

  assert.match(index, /qiwsh-icon-96\.png/);
  assert.doesNotMatch(index, /<div class="brand"><img src="\/assets\/ui\/qiwsh-icon\.png"/);
  assert.match(index, /rel="icon" type="image\/svg\+xml" href="\/assets\/ui\/spirit-logo\.svg"/);

  assert.match(server, /import compression from 'compression'/);
  assert.match(server, /app\.use\(compression\(\{ threshold: 1024 \}\)\)/);
});
