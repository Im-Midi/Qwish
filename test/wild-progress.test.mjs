import test from 'node:test';
import assert from 'node:assert/strict';

import {
  WILD_DEFAULT_NODE_ID,
  WILD_DEFAULT_REGION_ID,
  ensureWildProgress,
  pickWildExploreEvent,
  updateWildChainAfterCatch,
  applyWildTaskProgress,
  claimWildTaskReward,
} from '../server/wild-progress.mjs';

function makeUser(overrides = {}) {
  return {
    id: 'user-1',
    coins: 0,
    bag: [],
    ...overrides,
  };
}

function currentGameDayKey() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

test('ensureWildProgress initializes defaults and three daily tasks', () => {
  const user = makeUser();

  const progress = ensureWildProgress(user, { today: '2026-06-03' });

  assert.equal(progress.currentRegionId, WILD_DEFAULT_REGION_ID);
  assert.equal(progress.currentNodeId, WILD_DEFAULT_NODE_ID);
  assert.equal(progress.chain.regionId, WILD_DEFAULT_REGION_ID);
  assert.equal(progress.chain.count, 0);
  assert.equal(progress.chain.best, 0);
  assert.deepEqual(progress.buffs, { rareTrace: null, starSurge: null });
  assert.deepEqual(progress.regionProgress.grassland, {
    exploreCount: 0,
    encounterCount: 0,
    caughtCount: 0,
    unlockedNodeIds: [WILD_DEFAULT_NODE_ID],
    emptyStreak: 0,
  });
  assert.equal(progress.dailyTasks.date, '2026-06-03');
  assert.deepEqual(progress.dailyTasks.claimedTaskIds, []);
  assert.equal(progress.dailyTasks.tasks.length, 3);
  assert.deepEqual(progress.dailyTasks.tasks.map(t => t.kind), ['explore-region', 'encounter', 'catch']);
  assert.deepEqual(progress.dailyTasks.tasks.map(t => t.label), ['草原巡游', '野外观察', '基础捕捉']);
  assert.equal(Object.hasOwn(progress.dailyTasks.tasks[0].reward, 'coins'), false);
  assert.deepEqual(progress.dailyTasks.tasks[0].reward.items, [
    { id: 4, name: 'poke-ball', displayName: '卡牌收服', category: 'standard-balls', sprite: '/assets/items/4.png', qty: 2 },
    { id: 17, name: 'potion', displayName: '药水', category: 'healing', sprite: '/assets/items/17.png', qty: 1 },
  ]);
});

test('pickWildExploreEvent prevents a third empty-step in a row', () => {
  const user = makeUser({
    wildProgress: {
      chain: { regionId: 'grassland', count: 0, best: 0 },
      regionProgress: {
        grassland: {
          exploreCount: 0,
          encounterCount: 0,
          caughtCount: 0,
          unlockedNodeIds: ['empty-heavy'],
          emptyStreak: 2,
        },
      },
      buffs: { rareTrace: null, starSurge: null },
    },
  });
  const node = {
    id: 'empty-heavy',
    regionId: 'grassland',
    eventWeights: {
      wildEncounter: 0,
      emptyStep: 100,
      itemFind: 0,
      knowledgeSpark: 0,
      rareTrace: 0,
      eliteWarning: 0,
    },
  };

  const event = pickWildExploreEvent({ user, node, seed: 'empty-pity' });

  assert.notEqual(event.type, 'empty-step');
  assert.equal(event.nodeId, 'empty-heavy');
  assert.equal(event.regionId, 'grassland');
  assert.equal(user.wildProgress.regionProgress.grassland.emptyStreak, 2);
  assert.equal(user.wildProgress.regionProgress.grassland.exploreCount, 0);
});

test('updateWildChainAfterCatch records best when switching regions', () => {
  const user = makeUser({
    wildProgress: {
      chain: { regionId: 'grassland', count: 4, best: 4 },
      buffs: { rareTrace: null, starSurge: null },
    },
  });

  const chain = updateWildChainAfterCatch(user, { regionId: 'coast', success: true, evolved: false });

  assert.equal(chain.regionId, 'coast');
  assert.equal(chain.count, 1);
  assert.equal(chain.best, 4);
  assert.equal(user.wildProgress.regionProgress.grassland.bestChain, 4);
});

test('claimWildTaskReward grants a daily reward only once', () => {
  const user = makeUser();
  ensureWildProgress(user, { today: '2026-06-03' });
  applyWildTaskProgress(user, { type: 'explore', regionId: 'grassland' });
  applyWildTaskProgress(user, { type: 'explore', regionId: 'grassland' });
  applyWildTaskProgress(user, { type: 'explore', regionId: 'grassland' });

  const claimed = claimWildTaskReward(user, 'explore-grassland-3');

  assert.equal(claimed.ok, true);
  assert.deepEqual(claimed.reward, { items: [
    { id: 4, name: 'poke-ball', displayName: '卡牌收服', category: 'standard-balls', sprite: '/assets/items/4.png', qty: 2 },
    { id: 17, name: 'potion', displayName: '药水', category: 'healing', sprite: '/assets/items/17.png', qty: 1 },
  ] });
  assert.equal(user.coins, 0);
  assert.deepEqual(user.bag, [
    { id: 4, name: 'poke-ball', displayName: '卡牌收服', category: 'standard-balls', sprite: '/assets/items/4.png', qty: 2 },
    { id: 17, name: 'potion', displayName: '药水', category: 'healing', sprite: '/assets/items/17.png', qty: 1 },
  ]);
  assert.deepEqual(user.wildProgress.dailyTasks.claimedTaskIds, ['explore-grassland-3']);
  const duplicate = claimWildTaskReward(user, 'explore-grassland-3');
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.reason, 'already-claimed');
  assert.equal(duplicate.message, '奖励已领取');
  const missing = claimWildTaskReward(user, 'missing-task');
  assert.equal(missing.status, 404);
  assert.equal(missing.reason, 'not-found');
  assert.equal(missing.message, '任务不存在');
  assert.equal(user.coins, 0);
  assert.deepEqual(user.bag, [
    { id: 4, name: 'poke-ball', displayName: '卡牌收服', category: 'standard-balls', sprite: '/assets/items/4.png', qty: 2 },
    { id: 17, name: 'potion', displayName: '药水', category: 'healing', sprite: '/assets/items/17.png', qty: 1 },
  ]);
});

test('catch daily task ignores evolved targets', () => {
  const user = makeUser();
  ensureWildProgress(user, { today: '2026-06-03' });
  const notCompleted = claimWildTaskReward(user, 'catch-base-1');
  assert.equal(notCompleted.status, 409);
  assert.equal(notCompleted.reason, 'not-completed');
  assert.equal(notCompleted.message, '任务尚未完成');

  applyWildTaskProgress(user, { type: 'catch', regionId: 'grassland', success: true, evolved: true });
  let catchTask = user.wildProgress.dailyTasks.tasks.find(t => t.id === 'catch-base-1');
  assert.equal(catchTask.progress, 0);
  assert.equal(catchTask.completed, false);
  assert.equal(user.wildProgress.regionProgress.grassland.caughtCount, 0);

  applyWildTaskProgress(user, { type: 'catch', regionId: 'grassland', success: false, evolved: false });
  catchTask = user.wildProgress.dailyTasks.tasks.find(t => t.id === 'catch-base-1');
  assert.equal(catchTask.progress, 0);
  assert.equal(catchTask.completed, false);
  assert.equal(user.wildProgress.regionProgress.grassland.caughtCount, 0);

  applyWildTaskProgress(user, { type: 'catch', regionId: 'grassland', success: true, evolved: false });
  catchTask = user.wildProgress.dailyTasks.tasks.find(t => t.id === 'catch-base-1');
  assert.equal(catchTask.progress, 1);
  assert.equal(catchTask.completed, true);
  assert.equal(user.wildProgress.regionProgress.grassland.caughtCount, 1);
});

test('catch chain update and task progress only count one caught creature', () => {
  const user = makeUser();
  ensureWildProgress(user, { today: '2026-06-03' });

  updateWildChainAfterCatch(user, { regionId: 'grassland', success: true, evolved: false });
  applyWildTaskProgress(user, { type: 'catch', regionId: 'grassland', success: true, evolved: false });

  assert.equal(user.wildProgress.chain.count, 1);
  assert.equal(user.wildProgress.regionProgress.grassland.caughtCount, 1);
});

test('applyWildTaskProgress updates empty-step streak for concrete explore events', () => {
  const user = makeUser();
  ensureWildProgress(user, { today: '2026-06-03' });

  applyWildTaskProgress(user, { type: 'empty-step', regionId: 'grassland' });
  applyWildTaskProgress(user, { type: 'empty-step', regionId: 'grassland' });
  assert.equal(user.wildProgress.regionProgress.grassland.emptyStreak, 2);

  applyWildTaskProgress(user, { type: 'rare-trace', regionId: 'grassland' });
  assert.equal(user.wildProgress.regionProgress.grassland.emptyStreak, 0);
});

test('ensureWildProgress uses Asia Shanghai date by default', () => {
  const originalNow = Date.now;
  try {
    Date.now = () => Date.parse('2026-06-02T16:30:00.000Z');
    const user = makeUser();
    const progress = ensureWildProgress(user);
    assert.equal(progress.dailyTasks.date, '2026-06-03');

    Date.now = () => Date.parse('2026-06-03T16:30:00.000Z');
    const nextUser = makeUser();
    const nextProgress = ensureWildProgress(nextUser);
    assert.equal(nextProgress.dailyTasks.date, '2026-06-04');
  } finally {
    Date.now = originalNow;
  }
});

test('ensureWildProgress preserves and normalizes unknown region progress', () => {
  const user = makeUser({
    wildProgress: {
      regionProgress: {
        moonfield: {
          exploreCount: 2,
          customFlag: true,
        },
      },
    },
  });

  const progress = ensureWildProgress(user, { today: '2026-06-03' });

  assert.equal(progress.regionProgress.moonfield.customFlag, true);
  assert.deepEqual(progress.regionProgress.moonfield, {
    exploreCount: 2,
    customFlag: true,
    encounterCount: 0,
    caughtCount: 0,
    unlockedNodeIds: [],
    emptyStreak: 0,
  });
  assert.equal(progress.regionProgress.grassland.exploreCount, 0);
});

test('claimWildTaskReward merges rewards into legacy id based bag entries', () => {
  const user = makeUser({
    bag: [{ id: 4, qty: 5 }],
  });
  ensureWildProgress(user, { today: '2026-06-03' });
  applyWildTaskProgress(user, { type: 'explore', regionId: 'grassland' });
  applyWildTaskProgress(user, { type: 'explore', regionId: 'grassland' });
  applyWildTaskProgress(user, { type: 'explore', regionId: 'grassland' });

  const claimed = claimWildTaskReward(user, 'explore-grassland-3');

  assert.equal(claimed.ok, true);
  assert.deepEqual(user.bag, [
    { id: 4, qty: 7, name: 'poke-ball' },
    { id: 17, name: 'potion', displayName: '药水', category: 'healing', sprite: '/assets/items/17.png', qty: 1 },
  ]);
});

test('claimWildTaskReward ignores legacy coin rewards in wild tasks', () => {
  const today = currentGameDayKey();
  const user = makeUser({
    coins: 12,
    wildProgress: {
      dailyTasks: {
        date: today,
        claimedTaskIds: [],
        tasks: [{
          id: 'legacy-coin-task',
          kind: 'explore-region',
          regionId: 'grassland',
          label: '旧金币任务',
          target: 1,
          progress: 1,
          completed: true,
          reward: { coins: 99, items: [{ name: 'potion', qty: 1 }] },
        }],
      },
    },
  });

  const claimed = claimWildTaskReward(user, 'legacy-coin-task');

  assert.equal(claimed.ok, true);
  assert.equal(user.coins, 12);
  assert.deepEqual(claimed.reward, { items: [
    { id: 17, name: 'potion', displayName: '药水', category: 'healing', sprite: '/assets/items/17.png', qty: 1 },
  ] });
});

test('ensureWildProgress marks existing completed tasks from progress and numeric target', () => {
  const user = makeUser({
    wildProgress: {
      dailyTasks: {
        date: '2026-06-03',
        claimedTaskIds: [],
        tasks: [
          {
            id: 'explore-grassland-3',
            kind: 'explore-region',
            regionId: 'grassland',
            label: '草原巡游',
            target: '3',
            progress: 3,
            completed: false,
            reward: { coins: 0, items: [{ name: 'poke-ball', qty: 2 }, { name: 'potion', qty: 1 }] },
          },
        ],
      },
    },
  });

  const progress = ensureWildProgress(user, { today: '2026-06-03' });
  const task = progress.dailyTasks.tasks[0];

  assert.equal(task.target, 3);
  assert.equal(task.completed, true);
  assert.equal(Object.hasOwn(task.reward, 'coins'), false);
});

test('ensureWildProgress restores reward item names from canonical ids', () => {
  const user = makeUser({
    wildProgress: {
      dailyTasks: {
        date: '2026-06-03',
        claimedTaskIds: [],
        tasks: [
          {
            id: 'legacy-id-reward',
            kind: 'catch',
            regionId: null,
            label: '旧奖励',
            target: 1,
            progress: 1,
            completed: true,
            reward: { coins: 0, items: [{ id: 4, qty: 1 }] },
          },
        ],
      },
    },
  });

  const progress = ensureWildProgress(user, { today: '2026-06-03' });

  assert.deepEqual(progress.dailyTasks.tasks[0].reward.items, [{ id: 4, name: 'poke-ball', displayName: '卡牌收服', category: 'standard-balls', sprite: '/assets/items/4.png', qty: 1 }]);
  assert.equal(Object.hasOwn(progress.dailyTasks.tasks[0].reward, 'coins'), false);
});
