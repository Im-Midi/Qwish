export const WILD_DEFAULT_NODE_ID = 'grassland-meadow';
export const WILD_DEFAULT_REGION_ID = 'grassland';

const WILD_REGION_IDS = ['grassland', 'coast', 'volcano', 'ruins'];
const DEFAULT_NODE_BY_REGION = {
  grassland: 'grassland-meadow',
  coast: 'coast-shallows',
  volcano: 'cavern-vein',
  ruins: 'ruins-staraltar',
};

const EVENT_TYPE_BY_WEIGHT_KEY = {
  wildEncounter: 'wild-encounter',
  emptyStep: 'empty-step',
  itemFind: 'item-find',
  knowledgeSpark: 'knowledge-spark',
  rareTrace: 'rare-trace',
  eliteWarning: 'elite-warning',
};

const EXPLORE_EVENT_TYPES = new Set([
  'wild-encounter',
  'empty-step',
  'item-find',
  'knowledge-spark',
  'rare-trace',
  'elite-warning',
]);

const WILD_REWARD_ITEM_META = {
  'master-ball': { id: 1, name: 'master-ball', displayName: '大师卡牌', category: 'standard-balls', sprite: '/assets/items/1.png' },
  'ultra-ball': { id: 2, name: 'ultra-ball', displayName: '高级卡牌', category: 'standard-balls', sprite: '/assets/items/2.png' },
  'great-ball': { id: 3, name: 'great-ball', displayName: '超级卡牌', category: 'standard-balls', sprite: '/assets/items/3.png' },
  'poke-ball': { id: 4, name: 'poke-ball', displayName: '卡牌收服', category: 'standard-balls', sprite: '/assets/items/4.png' },
  potion: { id: 17, name: 'potion', displayName: '药水', category: 'healing', sprite: '/assets/items/17.png' },
  'super-potion': { id: 26, name: 'super-potion', displayName: '高级药水', category: 'healing', sprite: '/assets/items/26.png' },
  revive: { id: 28, name: 'revive', displayName: '复活药', category: 'revival', sprite: '/assets/items/28.png' },
  'rare-candy': { id: 50, name: 'rare-candy', displayName: '经验糖', category: 'vitamins', sprite: '/assets/items/50.png' },
  'sun-stone': { id: 80, name: 'sun-stone', displayName: '曦光晶石', category: 'evolution', sprite: '/assets/items/80.png' },
  'moon-stone': { id: 81, name: 'moon-stone', displayName: '皎月晶石', category: 'evolution', sprite: '/assets/items/81.png' },
};
const WILD_REWARD_ITEM_META_BY_ID = Object.fromEntries(Object.values(WILD_REWARD_ITEM_META).map(item => [Number(item.id), item]));

function rewardItem(name, qty = 1) {
  return { ...(WILD_REWARD_ITEM_META[name] || { name }), qty };
}

function hashSeed(seed = '') {
  const text = String(seed);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededRandom(seed) {
  let state = hashSeed(seed) || 0x9e3779b9;
  return () => {
    state += 0x6d2b79f5;
    let next = state;
    next = Math.imul(next ^ (next >>> 15), next | 1);
    next ^= next + Math.imul(next ^ (next >>> 7), next | 61);
    return ((next ^ (next >>> 14)) >>> 0) / 4294967296;
  };
}

function normalizeToday(today) {
  if (today) return String(today);
  return new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function makeRegionProgress(regionId) {
  const unlockedNodeIds = regionId === WILD_DEFAULT_REGION_ID
    ? [WILD_DEFAULT_NODE_ID]
    : [DEFAULT_NODE_BY_REGION[regionId]].filter(Boolean);
  return {
    exploreCount: 0,
    encounterCount: 0,
    caughtCount: 0,
    unlockedNodeIds,
    emptyStreak: 0,
  };
}

function normalizeRegionProgress(regionId, existing = {}) {
  const base = makeRegionProgress(regionId);
  return {
    ...existing,
    exploreCount: Number.isFinite(existing.exploreCount) ? existing.exploreCount : Number(existing.explores) || base.exploreCount,
    encounterCount: Number.isFinite(existing.encounterCount) ? existing.encounterCount : Number(existing.encounters) || base.encounterCount,
    caughtCount: Number.isFinite(existing.caughtCount) ? existing.caughtCount : Number(existing.catches) || base.caughtCount,
    unlockedNodeIds: Array.isArray(existing.unlockedNodeIds) ? [...new Set(existing.unlockedNodeIds)] : base.unlockedNodeIds,
    emptyStreak: Number.isFinite(existing.emptyStreak) ? existing.emptyStreak : 0,
  };
}

function buildRegionProgress(existing = {}) {
  const normalized = Object.fromEntries(
    Object.entries(existing).map(([regionId, regionProgress]) => [
      regionId,
      normalizeRegionProgress(regionId, regionProgress),
    ]),
  );
  for (const regionId of WILD_REGION_IDS) {
    normalized[regionId] = normalizeRegionProgress(regionId, existing[regionId]);
  }
  return normalized;
}

export function buildWildDailyTasks() {
  return [
    {
      id: 'explore-grassland-3',
      kind: 'explore-region',
      regionId: 'grassland',
      label: '草原巡游',
      target: 3,
      progress: 0,
      completed: false,
      reward: { items: [rewardItem('poke-ball', 2), rewardItem('potion', 1)] },
    },
    {
      id: 'encounter-any-2',
      kind: 'encounter',
      regionId: null,
      label: '野外观察',
      target: 2,
      progress: 0,
      completed: false,
      reward: { items: [rewardItem('great-ball', 1), rewardItem('rare-candy', 1)] },
    },
    {
      id: 'catch-base-1',
      kind: 'catch',
      regionId: null,
      label: '基础捕捉',
      target: 1,
      progress: 0,
      completed: false,
      reward: { items: [rewardItem('ultra-ball', 1), rewardItem('super-potion', 1)] },
    },
  ];
}

function normalizeTask(task) {
  const target = Number(task.target) || 0;
  const progress = Number.isFinite(task.progress) ? task.progress : Number(task.progress) || 0;
  return {
    ...task,
    kind: task.kind ?? task.type,
    label: task.label ?? task.title ?? '',
    regionId: Object.hasOwn(task, 'regionId') ? task.regionId : null,
    target,
    progress,
    completed: Boolean(task.completed) || (target > 0 && progress >= target),
    reward: {
      items: Array.isArray(task.reward?.items)
        ? task.reward.items.map(item => {
          const meta = item.name ? WILD_REWARD_ITEM_META[item.name] : WILD_REWARD_ITEM_META_BY_ID[Number(item.id)];
          return { ...(meta || {}), ...item, name: item.name || meta?.name, qty: Number(item.qty) || 0 };
        }).filter(item => item.name && item.qty > 0)
        : Object.entries(task.reward?.items ?? {}).map(([name, qty]) => rewardItem(name, Number(qty) || 0)).filter(item => item.qty > 0),
    },
  };
}

export function ensureWildProgress(user, { today } = {}) {
  if (!user || typeof user !== 'object') {
    throw new TypeError('user is required');
  }

  const date = normalizeToday(today);
  const progress = user.wildProgress && typeof user.wildProgress === 'object' ? user.wildProgress : {};

  progress.currentRegionId ||= WILD_DEFAULT_REGION_ID;
  progress.currentNodeId ||= WILD_DEFAULT_NODE_ID;
  progress.regionProgress = buildRegionProgress(progress.regionProgress);

  const existingChain = progress.chain && typeof progress.chain === 'object' ? progress.chain : {};
  progress.chain = {
    ...existingChain,
    regionId: existingChain.regionId || progress.currentRegionId,
    count: Number.isFinite(existingChain.count) ? existingChain.count : 0,
    best: Math.max(Number(existingChain.best) || 0, Number(existingChain.count) || 0),
    bestByRegion: existingChain.bestByRegion && typeof existingChain.bestByRegion === 'object' ? existingChain.bestByRegion : {},
  };

  const existingBuffs = progress.buffs && typeof progress.buffs === 'object' ? progress.buffs : {};
  progress.buffs = {
    rareTrace: existingBuffs.rareTrace ?? null,
    starSurge: existingBuffs.starSurge ?? null,
  };

  if (!progress.dailyTasks || progress.dailyTasks.date !== date) {
    progress.dailyTasks = {
      date,
      tasks: buildWildDailyTasks({ today: date }),
      claimedTaskIds: [],
    };
  } else {
    progress.dailyTasks = {
      date: progress.dailyTasks.date,
      tasks: Array.isArray(progress.dailyTasks.tasks) ? progress.dailyTasks.tasks.map(normalizeTask) : buildWildDailyTasks({ today: date }),
      claimedTaskIds: Array.isArray(progress.dailyTasks.claimedTaskIds) ? [...new Set(progress.dailyTasks.claimedTaskIds)] : [],
    };
  }

  user.wildProgress = progress;
  return progress;
}

function pickWeightedType(weights, seed) {
  const entries = Object.entries(weights).filter(([, weight]) => weight > 0);
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  if (total <= 0) return 'wild-encounter';

  const random = seededRandom(seed)();
  let cursor = random * total;
  for (const [type, weight] of entries) {
    cursor -= weight;
    if (cursor < 0) return type;
  }
  return entries.at(-1)[0];
}

export function pickWildExploreEvent({ user, node, seed } = {}) {
  if (!node || typeof node !== 'object') {
    throw new TypeError('node is required');
  }

  const progress = ensureWildProgress(user ?? {}, {});
  const regionId = node.regionId ?? progress.currentRegionId;
  const nodeId = node.id ?? progress.currentNodeId;
  progress.currentRegionId = regionId;
  progress.currentNodeId = nodeId;

  const regionProgress = progress.regionProgress[regionId] ?? normalizeRegionProgress(regionId);
  progress.regionProgress[regionId] = regionProgress;

  const rawWeights = node.eventWeights && typeof node.eventWeights === 'object' ? node.eventWeights : {};
  const weights = Object.fromEntries(
    Object.entries(EVENT_TYPE_BY_WEIGHT_KEY).map(([weightKey, type]) => [type, Math.max(0, Number(rawWeights[weightKey]) || 0)]),
  );

  if (regionProgress.emptyStreak >= 2) {
    weights['empty-step'] = 0;
  }
  if (progress.chain.count >= 3) {
    weights['rare-trace'] += 5;
  }
  if (progress.buffs.starSurge) {
    weights['wild-encounter'] += 15;
    weights['empty-step'] = 0;
  }
  if (!Object.values(weights).some(weight => weight > 0)) {
    weights['wild-encounter'] = 1;
  }

  const type = pickWeightedType(weights, seed ?? `${user?.id ?? 'guest'}:${nodeId}:${Date.now()}`);
  if (type === 'rare-trace') {
    progress.buffs.rareTrace = { regionId, nodeId, foundAt: Date.now() };
  }

  return { type, nodeId, regionId };
}

function recordBestChain(progress, regionId, count) {
  if (!regionId) return;
  const best = Math.max(Number(count) || 0, Number(progress.chain.bestByRegion[regionId]) || 0);
  progress.chain.bestByRegion[regionId] = best;
  progress.chain.best = Math.max(Number(progress.chain.best) || 0, best);
  if (progress.regionProgress[regionId]) {
    progress.regionProgress[regionId].bestChain = Math.max(Number(progress.regionProgress[regionId].bestChain) || 0, best);
  }
}

export function updateWildChainAfterCatch(user, { regionId, success, evolved } = {}) {
  const progress = ensureWildProgress(user, {});
  const chain = progress.chain;
  const nextRegionId = regionId || chain.regionId || WILD_DEFAULT_REGION_ID;

  if (chain.regionId !== nextRegionId) {
    recordBestChain(progress, chain.regionId, chain.count);
    chain.regionId = nextRegionId;
    chain.count = 0;
  }

  if (success && !evolved) {
    chain.count += 1;
  } else {
    chain.count = Math.max(0, chain.count - 1);
  }

  recordBestChain(progress, nextRegionId, chain.count);
  if (chain.count >= 10) {
    progress.buffs.starSurge = {
      regionId: nextRegionId,
      chainCount: chain.count,
    };
  }

  return chain;
}

function advanceTask(task, amount = 1) {
  if (!task || task.completed) return;
  task.progress = Math.min(task.target, (Number(task.progress) || 0) + amount);
  task.completed = task.progress >= task.target;
}

export function applyWildTaskProgress(user, event = {}) {
  const progress = ensureWildProgress(user, {});
  const tasks = progress.dailyTasks.tasks;
  const regionId = event.regionId || progress.currentRegionId;
  const regionProgress = progress.regionProgress[regionId];

  if (regionProgress) {
    if (event.type === 'explore' || event.nodeId || EXPLORE_EVENT_TYPES.has(event.type)) {
      regionProgress.exploreCount += 1;
    }
    if (event.type === 'empty-step') {
      regionProgress.emptyStreak += 1;
    } else if (EXPLORE_EVENT_TYPES.has(event.type)) {
      regionProgress.emptyStreak = 0;
    }
    if (event.type === 'encounter' || event.type === 'wild-encounter') {
      regionProgress.encounterCount += 1;
    }
    if (event.type === 'catch' && event.success && !event.evolved) {
      regionProgress.caughtCount += 1;
    }
  }

  if ((event.type === 'explore' || event.nodeId) && regionId === 'grassland') {
    advanceTask(tasks.find(task => task.id === 'explore-grassland-3'));
  }
  if (event.type === 'encounter' || event.type === 'wild-encounter') {
    advanceTask(tasks.find(task => task.id === 'encounter-any-2'));
  }
  if (event.type === 'catch' && event.success && !event.evolved) {
    advanceTask(tasks.find(task => task.id === 'catch-base-1'));
  }

  return progress.dailyTasks;
}

function addBagItem(user, rewardItem) {
  user.bag = Array.isArray(user.bag) ? user.bag : [];
  const existing = user.bag.find(item => (item?.name || item?.id) === rewardItem.name || (rewardItem.id != null && Number(item?.id) === Number(rewardItem.id)));
  if (existing) {
    existing.qty = (Number(existing.qty) || 0) + rewardItem.qty;
    if (existing.name == null && rewardItem.name) existing.name = rewardItem.name;
    if (existing.id == null && rewardItem.id != null) existing.id = rewardItem.id;
  } else {
    user.bag.push({ ...rewardItem });
  }
}

export function claimWildTaskReward(user, taskId) {
  const progress = ensureWildProgress(user, {});
  const task = progress.dailyTasks.tasks.find(candidate => candidate.id === taskId);
  if (!task) {
    return { ok: false, status: 404, reason: 'not-found', message: '任务不存在' };
  }
  if (progress.dailyTasks.claimedTaskIds.includes(taskId)) {
    return { ok: false, status: 409, reason: 'already-claimed', message: '奖励已领取' };
  }
  if (!task.completed) {
    return { ok: false, status: 409, reason: 'not-completed', message: '任务尚未完成' };
  }

  const reward = { items: Array.isArray(task.reward?.items) ? task.reward.items : [] };
  task.reward = reward;
  for (const item of reward.items) {
    addBagItem(user, item);
  }
  progress.dailyTasks.claimedTaskIds.push(taskId);

  return { ok: true, status: 200, task, reward };
}
