# Wild Capture Entertainment Loop Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a replayable Wild Capture exploration loop with map nodes, events, capture chains, daily tasks, and stronger capture feedback while preserving the current evolved-capture and pet HP rules.

**Architecture:** Keep the existing wild encounter, catch, and battle APIs as the combat/capture source of truth. Add a focused server module for wild progress and exploration events, then wire it into `server/index.mjs` through three small API routes and existing catch/encounter hooks. The front end keeps `renderWild()` as the entry point but gains node exploration, event feedback, task HUD, and chain HUD.

**Tech Stack:** Express, vanilla browser JavaScript, CSS, `node:test`, existing JSON persistence via `mutateDb`, existing 16-bit wild assets under `public/assets/wild`.

---

## File Structure

- Modify `public/data/wild-map.json`: add `nodes` to the existing map manifest.
- Create `server/wild-progress.mjs`: wild progress normalization, event selection, task generation, reward claiming, and chain mutation.
- Modify `server/index.mjs`: add `/api/wild/state`, `/api/wild/explore`, `/api/wild/tasks/claim`, and hook catch results into chain/task progress.
- Modify `server/game-logic.mjs`: export any existing helpers needed by `server/wild-progress.mjs`; avoid duplicating catch or battle rules.
- Modify `public/app.js`: load wild state, render map nodes, call explore endpoint, update event/chain/task HUD, preserve existing catch and battle flows.
- Modify `public/styles.css`: add styles for nodes, event feed, chain HUD, task HUD, and capture effect states.
- Create `test/wild-progress.test.mjs`: pure logic coverage for progress, events, chain, tasks.
- Modify `test/game-logic.test.mjs` or `test/core-gameplay-regression.test.mjs` only if existing wild assertions need the new exported helpers.
- Modify `test/public-app-ui-snapshot.test.mjs` only if it snapshots the Wild Capture page and requires stable selectors.

---

### Task 1: Add Map Nodes To The Wild Map Manifest

**Files:**
- Modify: `public/data/wild-map.json`

- [ ] **Step 1: Add `nodes` to the JSON manifest**

Add a top-level `nodes` array after `zones`. Use the same `regionId` values already used by `zones`.

```json
"nodes": [
  {
    "id": "grassland-meadow",
    "regionId": "grassland",
    "name": "新手草丛",
    "x": 0.23,
    "y": 0.72,
    "unlockedByDefault": true,
    "eventWeights": {
      "wildEncounter": 45,
      "emptyStep": 20,
      "itemFind": 15,
      "knowledgeSpark": 10,
      "rareTrace": 8,
      "eliteWarning": 2
    }
  },
  {
    "id": "grassland-flowerfield",
    "regionId": "grassland",
    "name": "微光花田",
    "x": 0.34,
    "y": 0.59,
    "unlockedByDefault": true,
    "eventWeights": {
      "wildEncounter": 44,
      "emptyStep": 18,
      "itemFind": 13,
      "knowledgeSpark": 10,
      "rareTrace": 12,
      "eliteWarning": 3
    }
  },
  {
    "id": "coast-shallows",
    "regionId": "coast",
    "name": "月潮浅滩",
    "x": 0.72,
    "y": 0.72,
    "unlockedByDefault": true,
    "eventWeights": {
      "wildEncounter": 42,
      "emptyStep": 18,
      "itemFind": 14,
      "knowledgeSpark": 9,
      "rareTrace": 12,
      "eliteWarning": 5
    }
  },
  {
    "id": "cavern-vein",
    "regionId": "volcano",
    "name": "晶岩矿脉",
    "x": 0.24,
    "y": 0.25,
    "unlockedByDefault": true,
    "eventWeights": {
      "wildEncounter": 38,
      "emptyStep": 18,
      "itemFind": 14,
      "knowledgeSpark": 8,
      "rareTrace": 15,
      "eliteWarning": 7
    }
  },
  {
    "id": "ruins-staraltar",
    "regionId": "ruins",
    "name": "古星石台",
    "x": 0.72,
    "y": 0.27,
    "unlockedByDefault": true,
    "eventWeights": {
      "wildEncounter": 36,
      "emptyStep": 16,
      "itemFind": 10,
      "knowledgeSpark": 8,
      "rareTrace": 20,
      "eliteWarning": 10
    }
  }
]
```

- [ ] **Step 2: Validate JSON loads**

Run:

```powershell
node -e "const fs=require('fs'); const m=JSON.parse(fs.readFileSync('public/data/wild-map.json','utf8')); console.log(m.nodes.length, m.nodes.every(n=>n.id&&n.regionId&&n.eventWeights));"
```

Expected:

```text
5 true
```

- [ ] **Step 3: Commit map manifest**

Run:

```powershell
git add public/data/wild-map.json
git commit -m "feat: add wild exploration map nodes"
```

---

### Task 2: Add Pure Wild Progress And Event Logic

**Files:**
- Create: `server/wild-progress.mjs`
- Test: `test/wild-progress.test.mjs`

- [ ] **Step 1: Write failing tests for progress defaults**

Create `test/wild-progress.test.mjs`:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ensureWildProgress,
  pickWildExploreEvent,
  updateWildChainAfterCatch,
  buildWildDailyTasks,
  applyWildTaskProgress,
  claimWildTaskReward,
} from '../server/wild-progress.mjs';

test('ensureWildProgress initializes current node, chain, region progress, tasks, and buffs', () => {
  const user = { id: 1, bag: [], pokemon: [] };
  const progress = ensureWildProgress(user, { today: '2026-06-03' });
  assert.equal(progress.currentRegionId, 'grassland');
  assert.equal(progress.currentNodeId, 'grassland-meadow');
  assert.deepEqual(progress.chain, { regionId: 'grassland', count: 0, best: 0 });
  assert.equal(progress.regionProgress.grassland.exploreCount, 0);
  assert.equal(progress.dailyTasks.date, '2026-06-03');
  assert.equal(progress.dailyTasks.tasks.length, 3);
  assert.equal(progress.buffs.rareTrace, null);
  assert.equal(progress.buffs.starSurge, null);
});
```

- [ ] **Step 2: Write failing tests for event selection and anti-empty pity**

Append:

```js
test('pickWildExploreEvent uses node weights and prevents more than two empty steps in a row', () => {
  const user = {
    id: 2,
    wildProgress: {
      currentRegionId: 'grassland',
      currentNodeId: 'grassland-meadow',
      chain: { regionId: 'grassland', count: 0, best: 0 },
      regionProgress: { grassland: { exploreCount: 2, encounterCount: 0, caughtCount: 0, unlockedNodeIds: ['grassland-meadow'], emptyStreak: 2 } },
      dailyTasks: { date: '2026-06-03', tasks: [], claimedTaskIds: [] },
      buffs: { rareTrace: null, starSurge: null },
    },
  };
  const event = pickWildExploreEvent({
    user,
    node: { id: 'grassland-meadow', regionId: 'grassland', eventWeights: { emptyStep: 100, wildEncounter: 1 } },
    seed: 'anti-empty',
  });
  assert.notEqual(event.type, 'empty-step');
});
```

- [ ] **Step 3: Write failing tests for chain and task rewards**

Append:

```js
test('updateWildChainAfterCatch increases same-region base catches and clears on region switch', () => {
  const user = { id: 3, wildProgress: ensureWildProgress({ id: 3 }, { today: '2026-06-03' }) };
  const first = updateWildChainAfterCatch(user, { regionId: 'grassland', success: true, evolved: false });
  assert.equal(first.count, 1);
  const second = updateWildChainAfterCatch(user, { regionId: 'grassland', success: true, evolved: false });
  assert.equal(second.count, 2);
  const switched = updateWildChainAfterCatch(user, { regionId: 'coast', success: true, evolved: false });
  assert.equal(switched.regionId, 'coast');
  assert.equal(switched.count, 1);
  assert.equal(switched.best, 2);
});

test('daily tasks progress and claim grants deterministic rewards once', () => {
  const user = { id: 4, bag: [], coins: 0, wildProgress: ensureWildProgress({ id: 4 }, { today: '2026-06-03' }) };
  user.wildProgress.dailyTasks.tasks = buildWildDailyTasks({ today: '2026-06-03', seed: 'tasks' });
  const task = user.wildProgress.dailyTasks.tasks[0];
  task.kind = 'explore-region';
  task.regionId = 'grassland';
  task.target = 2;
  task.reward = { coins: 100, items: [{ name: 'poke-ball', qty: 1 }] };
  applyWildTaskProgress(user, { type: 'explore', regionId: 'grassland' });
  applyWildTaskProgress(user, { type: 'explore', regionId: 'grassland' });
  assert.equal(task.progress, 2);
  assert.equal(task.completed, true);
  const claimed = claimWildTaskReward(user, task.id);
  assert.equal(claimed.ok, true);
  assert.equal(user.coins, 100);
  assert.equal(user.bag.find(i => i.name === 'poke-ball').qty, 1);
  const again = claimWildTaskReward(user, task.id);
  assert.equal(again.ok, false);
  assert.equal(again.status, 409);
});
```

- [ ] **Step 4: Run tests and verify they fail because module is missing**

Run:

```powershell
node --test test/wild-progress.test.mjs
```

Expected: FAIL with module not found for `server/wild-progress.mjs`.

- [ ] **Step 5: Create `server/wild-progress.mjs`**

Create the module with these exports:

```js
const DEFAULT_TODAY = () => new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);

export const WILD_DEFAULT_NODE_ID = 'grassland-meadow';
export const WILD_DEFAULT_REGION_ID = 'grassland';

export function buildWildDailyTasks({ today = DEFAULT_TODAY(), seed = '' } = {}) {
  return [
    { id: `${today}-explore-grassland`, kind: 'explore-region', regionId: 'grassland', label: '在晨露草坡探索 3 次', target: 3, progress: 0, completed: false, reward: { coins: 80, items: [{ name: 'poke-ball', qty: 1 }] } },
    { id: `${today}-encounter-any`, kind: 'encounter', regionId: null, label: '发现 2 次野外精灵', target: 2, progress: 0, completed: false, reward: { coins: 100, items: [{ name: 'great-ball', qty: 1 }] } },
    { id: `${today}-catch-any`, kind: 'catch', regionId: null, label: '成功捕捉 1 只未进化精灵', target: 1, progress: 0, completed: false, reward: { coins: 120, items: [{ name: 'potion', qty: 1 }] } },
  ];
}

export function ensureWildProgress(user = {}, { today = DEFAULT_TODAY() } = {}) {
  user.wildProgress ||= {};
  const p = user.wildProgress;
  p.currentRegionId ||= WILD_DEFAULT_REGION_ID;
  p.currentNodeId ||= WILD_DEFAULT_NODE_ID;
  p.chain ||= { regionId: p.currentRegionId, count: 0, best: 0 };
  p.regionProgress ||= {};
  p.regionProgress.grassland ||= { exploreCount: 0, encounterCount: 0, caughtCount: 0, unlockedNodeIds: [WILD_DEFAULT_NODE_ID], emptyStreak: 0 };
  p.dailyTasks ||= { date: today, tasks: buildWildDailyTasks({ today, seed: String(user.id || '') }), claimedTaskIds: [] };
  if (p.dailyTasks.date !== today) p.dailyTasks = { date: today, tasks: buildWildDailyTasks({ today, seed: String(user.id || '') }), claimedTaskIds: [] };
  p.buffs ||= {};
  if (!('rareTrace' in p.buffs)) p.buffs.rareTrace = null;
  if (!('starSurge' in p.buffs)) p.buffs.starSurge = null;
  return p;
}

function hashString(input) {
  let h = 2166136261;
  for (let i = 0; i < String(input).length; i++) {
    h ^= String(input).charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed) {
  let x = hashString(seed) || 123456789;
  return () => {
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    return ((x >>> 0) / 4294967296);
  };
}

function toEventType(key) {
  return {
    wildEncounter: 'wild-encounter',
    emptyStep: 'empty-step',
    itemFind: 'item-find',
    knowledgeSpark: 'knowledge-spark',
    rareTrace: 'rare-trace',
    eliteWarning: 'elite-warning',
  }[key] || 'empty-step';
}

export function pickWildExploreEvent({ user = {}, node = {}, seed = '' } = {}) {
  const progress = ensureWildProgress(user);
  const region = progress.regionProgress[node.regionId] || { emptyStreak: 0 };
  const weights = { ...(node.eventWeights || { wildEncounter: 45, emptyStep: 20, itemFind: 15, knowledgeSpark: 10, rareTrace: 8, eliteWarning: 2 }) };
  if (Number(region.emptyStreak || 0) >= 2) weights.emptyStep = 0;
  if (progress.chain?.count >= 3) weights.rareTrace = Math.round(Number(weights.rareTrace || 0) * 1.1);
  if (progress.buffs?.starSurge) {
    weights.wildEncounter = Math.max(1, Number(weights.wildEncounter || 0) + 12);
    weights.emptyStep = 0;
  }
  const entries = Object.entries(weights).filter(([, weight]) => Number(weight) > 0);
  const total = entries.reduce((sum, [, weight]) => sum + Number(weight), 0);
  const random = rng(`wild-explore:${seed}:${user.id || ''}:${node.id || ''}`);
  let roll = random() * total;
  for (const [key, weight] of entries) {
    roll -= Number(weight);
    if (roll <= 0) return { type: toEventType(key), nodeId: node.id, regionId: node.regionId };
  }
  return { type: toEventType(entries[entries.length - 1][0]), nodeId: node.id, regionId: node.regionId };
}

export function applyWildTaskProgress(user = {}, event = {}) {
  const progress = ensureWildProgress(user);
  for (const task of progress.dailyTasks.tasks || []) {
    if (task.completed) continue;
    if (task.kind === 'explore-region' && event.type === 'explore' && task.regionId === event.regionId) task.progress = Number(task.progress || 0) + 1;
    if (task.kind === 'encounter' && event.type === 'encounter' && (!task.regionId || task.regionId === event.regionId)) task.progress = Number(task.progress || 0) + 1;
    if (task.kind === 'catch' && event.type === 'catch' && event.success && !event.evolved && (!task.regionId || task.regionId === event.regionId)) task.progress = Number(task.progress || 0) + 1;
    task.completed = Number(task.progress || 0) >= Number(task.target || 1);
  }
  return progress.dailyTasks.tasks;
}

export function updateWildChainAfterCatch(user = {}, { regionId = WILD_DEFAULT_REGION_ID, success = false, evolved = false } = {}) {
  const progress = ensureWildProgress(user);
  const prev = progress.chain || { regionId, count: 0, best: 0 };
  if (prev.regionId !== regionId) progress.chain = { regionId, count: success && !evolved ? 1 : 0, best: Math.max(Number(prev.best || 0), Number(prev.count || 0)) };
  else if (success && !evolved) progress.chain = { regionId, count: Number(prev.count || 0) + 1, best: Math.max(Number(prev.best || 0), Number(prev.count || 0) + 1) };
  else progress.chain = { regionId, count: Math.max(0, Number(prev.count || 0) - 1), best: Math.max(Number(prev.best || 0), Number(prev.count || 0)) };
  if (progress.chain.count >= 10) progress.buffs.starSurge = { regionId, createdAt: new Date().toISOString(), minTier: 'uncommon' };
  return progress.chain;
}

function addRewardItems(user, items = []) {
  user.bag ||= [];
  for (const reward of items) {
    const existing = user.bag.find(i => i.name === reward.name);
    if (existing) existing.qty = Number(existing.qty || 0) + Number(reward.qty || 0);
    else user.bag.push({ name: reward.name, qty: Number(reward.qty || 0) });
  }
}

export function claimWildTaskReward(user = {}, taskId = '') {
  const progress = ensureWildProgress(user);
  const task = (progress.dailyTasks.tasks || []).find(t => t.id === taskId);
  if (!task) return { ok: false, status: 404, reason: '野外委托不存在' };
  if (!task.completed) return { ok: false, status: 409, reason: '野外委托尚未完成' };
  progress.dailyTasks.claimedTaskIds ||= [];
  if (progress.dailyTasks.claimedTaskIds.includes(task.id)) return { ok: false, status: 409, reason: '野外委托奖励已领取' };
  user.coins = Number(user.coins || 0) + Number(task.reward?.coins || 0);
  addRewardItems(user, task.reward?.items || []);
  progress.dailyTasks.claimedTaskIds.push(task.id);
  return { ok: true, task, reward: task.reward };
}
```

- [ ] **Step 6: Run pure logic tests**

Run:

```powershell
node --test test/wild-progress.test.mjs
```

Expected: PASS.

- [ ] **Step 7: Commit pure logic**

Run:

```powershell
git add server/wild-progress.mjs test/wild-progress.test.mjs
git commit -m "feat: add wild exploration progress logic"
```

---

### Task 3: Add Wild State, Explore, And Task Claim APIs

**Files:**
- Modify: `server/index.mjs`
- Test: `test/api.test.mjs` if it already covers authenticated API flows; otherwise add integration cases to `test/wild-progress.test.mjs` only for pure logic.

- [ ] **Step 1: Import wild progress helpers**

In `server/index.mjs`, add:

```js
import {
  ensureWildProgress,
  pickWildExploreEvent,
  applyWildTaskProgress,
  claimWildTaskReward,
} from './wild-progress.mjs';
```

- [ ] **Step 2: Add `GET /api/wild/state` after `/api/wild/regions`**

```js
app.get('/api/wild/state', requireAuth, async (req, res) => {
  const db = await loadDb();
  const user = db.users.find(u => u.id === req.session.userId);
  if (!user) return res.status(401).json({ error: '未登录' });
  const progress = ensureWildProgress(user, { today: gameDayKey() });
  res.json({ progress, regions: wildRegions(), defaultRegionId: progress.currentRegionId || 'grassland' });
});
```

- [ ] **Step 3: Add a local map-node loader**

Near `safeWildPokemon`, add:

```js
function wildMapManifest() {
  try {
    return loadJson(path.join(publicDir, 'data', 'wild-map.json'), { zones: [], nodes: [] });
  } catch {
    return { zones: [], nodes: [] };
  }
}

function findWildNode(nodeId = '') {
  const map = wildMapManifest();
  return (map.nodes || []).find(n => String(n.id) === String(nodeId)) || null;
}
```

- [ ] **Step 4: Add `POST /api/wild/explore`**

Place this route before `/api/wild/encounter`:

```js
app.post('/api/wild/explore', requireAuth, async (req, res, next) => {
  try {
    const nodeId = String(req.body?.nodeId || '');
    const result = await mutateDb(async db => {
      const user = db.users.find(u => u.id === req.session.userId);
      if (!user) throw Object.assign(new Error('未登录'), { status: 401 });
      const node = findWildNode(nodeId);
      if (!node) throw Object.assign(new Error('野外节点不存在'), { status: 404 });
      const progress = ensureWildProgress(user, { today: gameDayKey() });
      const regionProgress = progress.regionProgress[node.regionId] ||= { exploreCount: 0, encounterCount: 0, caughtCount: 0, unlockedNodeIds: [], emptyStreak: 0 };
      const unlocked = node.unlockedByDefault || regionProgress.unlockedNodeIds.includes(node.id);
      if (!unlocked) throw Object.assign(new Error('野外节点未解锁'), { status: 403 });
      progress.currentRegionId = node.regionId;
      progress.currentNodeId = node.id;
      regionProgress.exploreCount = Number(regionProgress.exploreCount || 0) + 1;
      applyWildTaskProgress(user, { type: 'explore', regionId: node.regionId, nodeId: node.id });
      const event = pickWildExploreEvent({ user, node, seed: `${node.id}:${regionProgress.exploreCount}:${req.sessionID || ''}` });
      if (event.type === 'empty-step') regionProgress.emptyStreak = Number(regionProgress.emptyStreak || 0) + 1;
      else regionProgress.emptyStreak = 0;
      if (event.type === 'rare-trace') progress.buffs.rareTrace = { regionId: node.regionId, nodeId: node.id, createdAt: new Date().toISOString() };
      if (event.type === 'item-find') {
        user.bag ||= [];
        const item = user.bag.find(i => i.name === 'poke-ball');
        if (item) item.qty = Number(item.qty || 0) + 1;
        else user.bag.push({ name: 'poke-ball', qty: 1 });
        event.reward = { items: [{ name: 'poke-ball', qty: 1 }] };
      }
      if (event.type === 'knowledge-spark') event.healPrompt = true;
      db.audit.push({ at: new Date().toISOString(), type: 'wild-explore', userId: user.id, nodeId: node.id, regionId: node.regionId, eventType: event.type });
      return { user, progress, event };
    });
    res.json({ event: result.event, progress: result.progress, user: publicUser(result.user) });
  } catch (err) { next(err); }
});
```

- [ ] **Step 5: Add `POST /api/wild/tasks/claim`**

```js
app.post('/api/wild/tasks/claim', requireAuth, async (req, res, next) => {
  try {
    const taskId = String(req.body?.taskId || '');
    const result = await mutateDb(async db => {
      const user = db.users.find(u => u.id === req.session.userId);
      if (!user) throw Object.assign(new Error('未登录'), { status: 401 });
      ensureWildProgress(user, { today: gameDayKey() });
      const claimed = claimWildTaskReward(user, taskId);
      if (!claimed.ok) throw Object.assign(new Error(claimed.reason), { status: claimed.status || 400 });
      db.audit.push({ at: new Date().toISOString(), type: 'wild-task-claim', userId: user.id, taskId, reward: claimed.reward });
      return { user, claimed };
    });
    res.json({ reward: result.claimed.reward, progress: result.user.wildProgress, user: publicUser(result.user) });
  } catch (err) { next(err); }
});
```

- [ ] **Step 6: Run syntax check**

Run:

```powershell
node --check server/index.mjs
```

Expected: no output and exit code 0.

- [ ] **Step 7: Commit API routes**

Run:

```powershell
git add server/index.mjs
git commit -m "feat: add wild exploration APIs"
```

---

### Task 4: Hook Exploration Into Encounter, Catch, And Tasks

**Files:**
- Modify: `server/index.mjs`
- Modify: `server/wild-progress.mjs`
- Test: `test/wild-progress.test.mjs`

- [ ] **Step 1: Export `updateWildChainAfterCatch` and import it**

`server/wild-progress.mjs` already exports `updateWildChainAfterCatch`. In `server/index.mjs`, extend the import:

```js
import {
  ensureWildProgress,
  pickWildExploreEvent,
  applyWildTaskProgress,
  claimWildTaskReward,
  updateWildChainAfterCatch,
} from './wild-progress.mjs';
```

- [ ] **Step 2: Update catch route after successful/failed v1 pokemon catch**

In the v1 branch of `/api/wild/catch`, after `attemptCatch(...)` succeeds and before audit return:

```js
ensureWildProgress(user, { today: gameDayKey() });
updateWildChainAfterCatch(user, {
  regionId: encounter.regionId || 'grassland',
  success: caught.success,
  evolved: !canDirectCatchPokemon(target),
});
applyWildTaskProgress(user, {
  type: 'catch',
  regionId: encounter.regionId || 'grassland',
  pokemon: target,
  success: caught.success,
  evolved: !canDirectCatchPokemon(target),
  ball,
});
```

- [ ] **Step 3: Update v2 creature catch branch with the same chain behavior**

In the v2 `/api/wild/catch` branch, after the `success` value is computed:

```js
ensureWildProgress(user, { today: gameDayKey() });
updateWildChainAfterCatch(user, {
  regionId: wc.regionId || 'grassland',
  success,
  evolved: false,
});
applyWildTaskProgress(user, {
  type: 'catch',
  regionId: wc.regionId || 'grassland',
  success,
  evolved: false,
  ball,
});
```

- [ ] **Step 4: Update encounter route to progress encounter tasks**

In `/api/wild/encounter`, after `recordPokedexSeen(...)` or v2 creature session creation:

```js
ensureWildProgress(user, { today: gameDayKey() });
applyWildTaskProgress(user, { type: 'encounter', regionId: region.id, pokemon: entry.pokemon });
const rp = user.wildProgress.regionProgress[region.id] ||= { exploreCount: 0, encounterCount: 0, caughtCount: 0, unlockedNodeIds: [], emptyStreak: 0 };
rp.encounterCount = Number(rp.encounterCount || 0) + 1;
```

If the v2 branch uses `wc` instead of `entry`, apply the same `type: 'encounter'` event with `regionId`.

- [ ] **Step 5: Consume rare trace and star surge when an encounter is created**

Add this after selecting the encounter target:

```js
if (user.wildProgress?.buffs?.rareTrace?.regionId === region.id) {
  user.wildProgress.buffs.rareTrace = null;
}
if (user.wildProgress?.buffs?.starSurge?.regionId === region.id) {
  user.wildProgress.buffs.starSurge = null;
}
```

This task does not have to rebalance the actual encounter pool yet; it creates the state lifecycle. Weight tuning can be added after the base loop is stable.

- [ ] **Step 6: Add pure tests for chain task progress**

Append to `test/wild-progress.test.mjs`:

```js
test('catch task ignores evolved targets and progresses base captures', () => {
  const user = { id: 5, bag: [], wildProgress: ensureWildProgress({ id: 5 }, { today: '2026-06-03' }) };
  const task = user.wildProgress.dailyTasks.tasks.find(t => t.kind === 'catch');
  task.target = 1;
  applyWildTaskProgress(user, { type: 'catch', regionId: 'grassland', success: true, evolved: true });
  assert.equal(task.progress || 0, 0);
  applyWildTaskProgress(user, { type: 'catch', regionId: 'grassland', success: true, evolved: false });
  assert.equal(task.progress, 1);
  assert.equal(task.completed, true);
});
```

- [ ] **Step 7: Run wild tests**

Run:

```powershell
node --test test/wild-progress.test.mjs
node --test --test-name-pattern "wild|evolved pokemon|resolveWildBattle" test/game-logic.test.mjs test/core-gameplay-regression.test.mjs
```

Expected: both commands PASS.

- [ ] **Step 8: Commit hooks**

Run:

```powershell
git add server/index.mjs server/wild-progress.mjs test/wild-progress.test.mjs
git commit -m "feat: connect wild exploration progress to catches"
```

---

### Task 5: Update The Wild Capture Front End

**Files:**
- Modify: `public/app.js`
- Modify: `public/styles.css`

- [ ] **Step 1: Extend initial state**

In `getInitialState()`, add:

```js
wildProgress: null,
wildLastEvent: null,
wildExploreBusy: false,
```

- [ ] **Step 2: Add `loadWildState()`**

Near `ensureWildMap()`:

```js
async function loadWildState() {
  const res = await api('/api/wild/state');
  state.wildProgress = res.progress || null;
  if (res.user) state.user = res.user;
  return state.wildProgress;
}
```

- [ ] **Step 3: Load state in `renderWild()`**

After loading regions and map:

```js
if (!state.wildProgress) {
  try { await loadWildState(); } catch (e) { console.warn('[wild-state]', e); }
}
```

- [ ] **Step 4: Render nodes instead of only zones**

In `renderWildMapPanel(regionCards)`, add node buttons from `state.wildMap.nodes`:

```js
const nodes = (map?.nodes || []).map(node => {
  const selected = state.wildProgress?.currentNodeId === node.id;
  const style = `left:${node.x * 100}%;top:${node.y * 100}%`;
  return `<button class="wild-map-node ${selected ? 'is-selected' : ''}" data-node-id="${escapeAttr(node.id)}" data-region-id="${escapeAttr(node.regionId)}" style="${escapeAttr(style)}"><span></span><b>${escapeHtml(node.name)}</b></button>`;
}).join('');
```

Insert `${nodes}` inside `.wild-game-map` after `${zones}`.

- [ ] **Step 5: Add exploration HUD**

Create:

```js
function renderWildProgressHud() {
  const p = state.wildProgress || {};
  const chain = p.chain || { count: 0, best: 0 };
  const region = p.regionProgress?.[p.currentRegionId || 'grassland'] || {};
  const tasks = p.dailyTasks?.tasks || [];
  return `<aside class="card wild-progress-hud">
    <div class="wild-chain"><span>捕捉连锁</span><b>${escapeHtml(String(chain.count || 0))}</b><small>最佳 ${escapeHtml(String(chain.best || 0))}</small></div>
    <div class="wild-region-progress"><span>区域探索</span><b>${escapeHtml(String(region.exploreCount || 0))}</b><small>遭遇 ${escapeHtml(String(region.encounterCount || 0))} · 捕捉 ${escapeHtml(String(region.caughtCount || 0))}</small></div>
    <div class="wild-task-list">
      <h3>今日委托</h3>
      ${tasks.map(t => `<button class="wild-task ${t.completed ? 'is-complete' : ''}" data-task-id="${escapeAttr(t.id)}" ${t.completed ? '' : 'disabled'}><b>${escapeHtml(t.label)}</b><span>${escapeHtml(String(t.progress || 0))}/${escapeHtml(String(t.target || 1))}</span></button>`).join('')}
    </div>
  </aside>`;
}
```

- [ ] **Step 6: Add event panel**

Create:

```js
function renderWildEventPanel() {
  const event = state.wildLastEvent;
  if (!event) return `<section class="card wild-event-panel"><h1>野外捕捉</h1><p>选择地图节点，开始探索。</p><button id="wildExploreStep" class="primary">探索一步</button></section>`;
  const labels = {
    'wild-encounter': '发现野外精灵',
    'rare-trace': '发现稀有痕迹',
    'item-find': '发现道具',
    'knowledge-spark': '星辉知识点',
    'elite-warning': '危险痕迹',
    'empty-step': '继续探索',
  };
  return `<section class="card wild-event-panel event-${escapeAttr(event.type)}"><h1>${escapeHtml(labels[event.type] || '野外事件')}</h1><p>${escapeHtml(wildEventCopy(event))}</p><button id="wildExploreStep" class="primary">继续探索</button>${event.type === 'wild-encounter' ? '<button id="wildOpenEncounter">查看遭遇</button>' : ''}${event.type === 'elite-warning' ? '<button id="wildFindElite">追踪危险痕迹</button>' : ''}</section>`;
}

function wildEventCopy(event = {}) {
  if (event.type === 'rare-trace') return '附近留下了稀有精灵的痕迹，下一次同区域遭遇会更有价值。';
  if (event.type === 'item-find') return '你在草丛边发现了补给。';
  if (event.type === 'knowledge-spark') return '星辉能量聚集，答题正确可恢复出战精灵体力。';
  if (event.type === 'elite-warning') return '这里出现了已进化精灵的危险痕迹。';
  if (event.type === 'empty-step') return '没有遭遇，但区域探索度提升了。';
  return '草丛正在晃动，准备进入遭遇。';
}
```

- [ ] **Step 7: Add `exploreWildNode()`**

```js
async function exploreWildNode(nodeId = state.wildProgress?.currentNodeId || 'grassland-meadow') {
  if (state.wildExploreBusy) return;
  state.wildExploreBusy = true;
  try {
    const res = await api('/api/wild/explore', { method: 'POST', body: JSON.stringify({ nodeId }) });
    state.wildLastEvent = res.event || null;
    state.wildProgress = res.progress || state.wildProgress;
    if (res.user) { state.user = res.user; renderUser(); }
    renderWild();
  } catch (e) {
    window.ppToast?.(e.message, 'warning');
  } finally {
    state.wildExploreBusy = false;
  }
}
```

- [ ] **Step 8: Bind node, explore, task, and event buttons**

Extend `bindRegionActions()`:

```js
$$('.wild-map-node').forEach(b => b.onclick = () => exploreWildNode(b.dataset.nodeId));
const exploreBtn = $('#wildExploreStep');
if (exploreBtn) exploreBtn.onclick = () => exploreWildNode();
const eliteBtn = $('#wildFindElite');
if (eliteBtn) eliteBtn.onclick = () => findWildEncounter(state.selectedRegionId, 'battle');
const openEncounterBtn = $('#wildOpenEncounter');
if (openEncounterBtn) openEncounterBtn.onclick = () => findWildEncounter(state.selectedRegionId);
$$('.wild-task.is-complete').forEach(b => b.onclick = () => claimWildTask(b.dataset.taskId));
```

Add:

```js
async function claimWildTask(taskId) {
  try {
    const res = await api('/api/wild/tasks/claim', { method: 'POST', body: JSON.stringify({ taskId }) });
    state.wildProgress = res.progress || state.wildProgress;
    if (res.user) { state.user = res.user; renderUser(); }
    window.ppToast?.('野外委托奖励已领取', 'success');
    renderWild();
  } catch (e) {
    window.ppToast?.(e.message, 'warning');
  }
}
```

- [ ] **Step 9: Place HUD and event panel in `renderWild()`**

When there is no encounter, render:

```js
$('#wildView').innerHTML = `<div class="wild-layout wild-explore-layout">${regionMap}${renderWildEventPanel()}${renderWildProgressHud()}</div>`;
```

When there is an encounter, render existing encounter content plus `${renderWildProgressHud()}` as the right column.

- [ ] **Step 10: Add CSS**

Append near the Wild capture CSS:

```css
.wild-explore-layout{ grid-template-columns:minmax(300px,420px) minmax(0,1fr) minmax(260px,340px); align-items:start; }
.wild-map-node{ position:absolute; z-index:5; transform:translate(-50%,-50%); display:grid; justify-items:center; gap:4px; border:0; background:transparent; color:#ffe8a6; text-shadow:0 2px 4px rgba(0,0,0,.8); }
.wild-map-node span{ width:18px; height:18px; border:2px solid #ffd36a; border-radius:50%; background:#201405; box-shadow:0 0 18px rgba(251,191,36,.75); }
.wild-map-node.is-selected span{ background:#fbbf24; transform:scale(1.2); }
.wild-map-node b{ font-size:11px; white-space:nowrap; }
.wild-progress-hud{ display:grid; gap:12px; background:#07100c; border-color:#c8952e; color:#f9e5aa; }
.wild-chain,.wild-region-progress{ padding:12px; border:1px solid rgba(255,211,106,.32); border-radius:8px; background:linear-gradient(180deg,rgba(255,219,126,.08),rgba(0,0,0,.28)); }
.wild-chain span,.wild-region-progress span{ display:block; color:#d7c69c; font-size:12px; }
.wild-chain b,.wild-region-progress b{ display:block; color:#ffd778; font-size:28px; line-height:1.1; }
.wild-task-list{ display:grid; gap:8px; }
.wild-task-list h3{ margin:0; color:#ffd778; }
.wild-task{ display:grid; grid-template-columns:minmax(0,1fr) auto; gap:8px; text-align:left; border:1px solid rgba(255,211,106,.28); border-radius:8px; background:#0d130e; color:#f9e5aa; padding:10px; }
.wild-task.is-complete{ border-color:#22c55e; box-shadow:0 0 18px rgba(34,197,94,.22); }
.wild-event-panel{ min-height:260px; display:grid; align-content:center; gap:12px; background:linear-gradient(180deg,#fff,var(--pp-sun-soft)); }
.wild-event-panel h1{ margin:0; }
@media(max-width:1100px){ .wild-explore-layout{ grid-template-columns:1fr; } }
```

- [ ] **Step 11: Syntax check front end**

Run:

```powershell
node --check public/app.js
```

Expected: no output and exit code 0.

- [ ] **Step 12: Commit front end**

Run:

```powershell
git add public/app.js public/styles.css
git commit -m "feat: add wild exploration cockpit"
```

---

### Task 6: Capture Feedback Polish And Verification

**Files:**
- Modify: `public/app.js`
- Modify: `public/styles.css`
- Test: `test/public-app-ui-snapshot.test.mjs` if it covers Wild Capture selectors.

- [ ] **Step 1: Add seal effect class in catch flow**

In `catchWildPokemon(ball)`, before the API call:

```js
const sealClass = {
  'poke-ball': 'seal-basic',
  'great-ball': 'seal-super',
  'ultra-ball': 'seal-advanced',
  'master-ball': 'seal-master',
}[ball] || 'seal-basic';
box.innerHTML = `<div class="wild-seal ${escapeAttr(sealClass)}"><span></span><b>${escapeHtml(fmt(ball))} 封印中</b></div>`;
```

- [ ] **Step 2: Add success and failure classes after catch result**

After `res.success` is known:

```js
box.classList.remove('wild-catch-success', 'wild-catch-fail');
box.classList.add(res.success ? 'wild-catch-success' : 'wild-catch-fail');
setTimeout(() => box.classList.remove('wild-catch-success', 'wild-catch-fail'), 1200);
```

- [ ] **Step 3: Add CSS for seal and result pulses**

```css
.wild-seal{ min-height:120px; display:grid; place-items:center; gap:8px; color:#ffe8a6; }
.wild-seal span{ width:82px; height:82px; border-radius:50%; border:3px solid #ffd36a; box-shadow:0 0 28px rgba(251,191,36,.65); animation:wildSealSpin .9s linear infinite; }
.wild-seal.seal-super span{ border-color:#60a5fa; box-shadow:0 0 32px rgba(96,165,250,.7); }
.wild-seal.seal-advanced span{ border-color:#a78bfa; box-shadow:0 0 36px rgba(167,139,250,.72); }
.wild-seal.seal-master span{ border-color:#f472b6; box-shadow:0 0 44px rgba(244,114,182,.82); }
.wild-catch-success{ animation:wildCatchSuccess .9s ease-out; }
.wild-catch-fail{ animation:wildCatchFail .7s ease-out; }
@keyframes wildSealSpin{ to{ transform:rotate(360deg); } }
@keyframes wildCatchSuccess{ 0%{filter:brightness(1)} 40%{filter:brightness(1.45) saturate(1.3)} 100%{filter:brightness(1)} }
@keyframes wildCatchFail{ 0%,100%{transform:translateX(0)} 20%{transform:translateX(-6px)} 40%{transform:translateX(6px)} 60%{transform:translateX(-4px)} 80%{transform:translateX(4px)} }
```

- [ ] **Step 4: Run targeted tests**

Run:

```powershell
node --test test/wild-progress.test.mjs
node --test --test-name-pattern "wild|evolved pokemon|resolveWildBattle" test/game-logic.test.mjs test/core-gameplay-regression.test.mjs
node --check public/app.js
node --check server/index.mjs
node --check server/wild-progress.mjs
```

Expected: all commands PASS.

- [ ] **Step 5: Visual verification**

If the current server on `http://localhost:5177` is stale, restart it on a free port. Use:

```powershell
$env:PORT='5180'; npm start
```

Verify manually or with browser tooling:

- Wild page opens.
- Map nodes render.
- Clicking a node triggers `/api/wild/explore`.
- Event panel updates.
- Task HUD updates.
- Catch chain changes after successful capture.
- 0 HP pet cannot battle.
- Evolved target still requires battle and master card low-probability capture.

- [ ] **Step 6: Commit polish and verification**

Run:

```powershell
git add public/app.js public/styles.css test/public-app-ui-snapshot.test.mjs
git commit -m "feat: polish wild capture exploration feedback"
```

Skip `test/public-app-ui-snapshot.test.mjs` in the commit if it was not modified.

---

## Self-Review Notes

- Spec coverage: map exploration is covered by Tasks 1, 3, and 5; event pool by Tasks 2 and 3; capture chain by Tasks 2 and 4; daily tasks by Tasks 2, 3, and 5; capture feedback by Task 6; evolved capture and pet HP preservation are verified in Task 4 and Task 6 targeted tests.
- Plan scan: no unfinished markers or unspecified implementation steps were found.
- Type consistency: the plan uses `wildProgress`, `currentRegionId`, `currentNodeId`, `chain`, `regionProgress`, `dailyTasks`, `buffs`, `rareTrace`, and `starSurge` consistently across server and front end.
