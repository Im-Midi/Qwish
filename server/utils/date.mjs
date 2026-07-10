// v1.4.27 PM 张策（NG 治本 backlog A-2 · 第 24 坑预防）：
// gameDayKey + TZ_OFFSET_MS 统一来源 — 解决 6 副本散落问题（柯林 v1.4.27 第 3 轮 audit F-2）
//
// 历史 6 副本：
//   - server/index.mjs:79-82
//   - server/store/normalize.mjs:38-41
//   - server/routes-school-roles.mjs:28-31
//   - server/routes-teacher.mjs:16-19
//   - server/game-logic.mjs:2818-2819 (__TZ_OFFSET_MS 内联)
//   - server/routes/user-feedback.mjs:20 (沈喆 v1.4.27 刚加)
//
// 本模块作为唯一 source — 新代码必须 import；老 5 副本保留兼容（v1.5 移除），
// 但所有跨文件 TZ 计算应走此模块，避免第 16 坑 todayDateKey 配对再复发。
//
// 设计：
//   - TZ_OFFSET_MS 北京时区 UTC+8 (8 * 3600 * 1000)
//   - gameDayKey(d) 返回 'YYYY-MM-DD' 字符串
//   - 输入可为 Date / 时间戳 / 不传（默认 now）

export const TZ_OFFSET_MS = 8 * 3600 * 1000;

export function gameDayKey(d = new Date()) {
  const t = (d instanceof Date ? d.getTime() : Number(d) || Date.now());
  return new Date(t + TZ_OFFSET_MS).toISOString().slice(0, 10);
}

// 拓展工具：返回北京时区的 Date 对象（注意：toISOString 仍 UTC，仅 getFullYear/getMonth 等返回北京时间）
export function beijingDate(d = new Date()) {
  const t = (d instanceof Date ? d.getTime() : Number(d) || Date.now());
  return new Date(t + TZ_OFFSET_MS);
}

// 校验某 createdAt（ISO 字符串 / Date / 时间戳）是否落在"今日"（北京时间）
export function isTodayBeijing(createdAt) {
  const today = gameDayKey();
  const dayOfCreated = gameDayKey(new Date(createdAt));
  return today === dayOfCreated;
}
