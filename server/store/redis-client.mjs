// server/store/redis-client.mjs
// Redis 适配层 — 沈喆 v1.3.45 任务 B-P0-2（2026-05-24）
//
// 目的：把 knowledge-ladder.mjs 的 dailyCallCount 从进程内 Map 迁到 Redis，
// 支持多实例集群下统一计数。Redis 不可用时自动 fallback in-memory Map，
// 开发模式不强依赖（NG: dev 体验不能因 Redis 缺失崩盘）。
//
// 配置：REDIS_URL（如 redis://127.0.0.1:6379/0）从 .env 读，缺省不连。
// 健康检查 5s timeout；模块级 flag _redisAvailable 缓存，避免每次 ping。
//
// 与第 11 坑契合：try/catch 包裹 + 缺失/失败回退 + 缓存 flag，复用既有套路。

let _redisClient = null;       // ioredis 实例
let _redisAvailable = null;    // null=未探测 / true / false
let _probePromise = null;      // 并发探测去重

const PROBE_TIMEOUT_MS = 5000;

/**
 * 懒加载单例。返回 ioredis 实例或 null（未配置 / 不可用）。
 * 永远不抛，外部用 isRedisAvailable() 判活。
 */
export async function getRedis() {
  if (_redisAvailable === false) return null;
  if (_redisClient) return _redisClient;
  if (!process.env.REDIS_URL) {
    _redisAvailable = false;
    return null;
  }
  try {
    const mod = await import('ioredis');
    const Redis = mod.default || mod.Redis || mod;
    _redisClient = new Redis(process.env.REDIS_URL, {
      lazyConnect: false,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: PROBE_TIMEOUT_MS,
    });
    _redisClient.on('error', (err) => {
      // 不抛、不退出；只标记不可用，调用方走 fallback
      if (_redisAvailable !== false) {
        console.warn('[redis] error event:', err?.message || err);
      }
      _redisAvailable = false;
    });
    _redisClient.on('end', () => {
      _redisAvailable = false;
    });
    return _redisClient;
  } catch (err) {
    console.warn('[redis] init failed (fallback in-memory):', err?.message || err);
    _redisAvailable = false;
    _redisClient = null;
    return null;
  }
}

/**
 * 健康检查（带 5s timeout）。结果缓存到 _redisAvailable，避免每次 ping。
 * 返回 boolean。
 */
export async function isRedisAvailable() {
  if (_redisAvailable === true) return true;
  if (_redisAvailable === false) return false;
  if (_probePromise) return _probePromise;

  _probePromise = (async () => {
    const client = await getRedis();
    if (!client) {
      _redisAvailable = false;
      return false;
    }
    try {
      const result = await Promise.race([
        client.ping(),
        new Promise((_, reject) => setTimeout(
          () => reject(new Error('redis ping timeout')),
          PROBE_TIMEOUT_MS
        )),
      ]);
      _redisAvailable = (result === 'PONG' || result === 'pong');
      if (_redisAvailable) {
        console.log('[redis] available at', process.env.REDIS_URL);
      }
      return _redisAvailable;
    } catch (err) {
      console.warn('[redis] ping failed (fallback in-memory):', err?.message || err);
      _redisAvailable = false;
      return false;
    } finally {
      _probePromise = null;
    }
  })();
  return _probePromise;
}

/**
 * 重置缓存（测试用 / admin 想强制重探）
 */
export function _resetRedisAvailability() {
  _redisAvailable = null;
  _probePromise = null;
}

/**
 * 优雅关闭（PM 集成：进程退出钩子可调）
 */
export async function closeRedis() {
  if (_redisClient) {
    try { await _redisClient.quit(); } catch (_) { /* ignore */ }
    _redisClient = null;
  }
  _redisAvailable = null;
}
