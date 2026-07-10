// server/utils/iso-week.mjs
// ISO 周（周一开始）+ 自然月时间切片 helper（v1.3.45 林墨）
//
// 设计契约（NG v1.4 P0-4 排行榜真切片）：
//   - 所有计算按 UTC+8（北京时间）
//   - ISO 周：周一 00:00:00 UTC+8 → 周日 23:59:59.999 UTC+8
//   - 自然月：每月 1 号 00:00:00 → 月末 23:59:59.999 UTC+8
//   - 返回的 startMs / endMs 是 Date.now() 风格的 epoch 毫秒（UTC 绝对时间），
//     消费方做 `ts >= startMs && ts <= endMs` 比较即可，不需关心时区。
//
// 关键技巧：Node Date 内部存 UTC ms，我们通过 +8h 偏移把"北京时间"伪装成 UTC，
// 算完整周/整月边界后再 -8h 还原成真实 epoch ms。
//
// ===== Unit test sketch（给下个 Claude 看）=====
// 1) getISOWeekRange(new Date('2026-05-24T00:00:00+08:00'))
//    → 2026-05-24 是周日，weekKey='2026-W21'
//    → startMs = Date.parse('2026-05-18T00:00:00+08:00')   // 本周一
//    → endMs   = Date.parse('2026-05-24T23:59:59.999+08:00') // 本周日
// 2) getISOWeekRange(new Date('2026-05-18T08:00:00+08:00')) // 周一上午
//    → 同上 startMs/endMs，weekKey='2026-W21'
// 3) getISOWeekRange(new Date('2026-01-01T10:00:00+08:00')) // 2026-01-01 周四
//    → weekKey='2026-W01'（ISO 周以含周四的那周为该年首周）
// 4) getMonthRange(new Date('2026-05-24T15:30:00+08:00'))
//    → monthKey='2026-05'
//    → startMs = Date.parse('2026-05-01T00:00:00+08:00')
//    → endMs   = Date.parse('2026-05-31T23:59:59.999+08:00')
// 5) getMonthRange(new Date('2026-02-15T00:00:00+08:00'))
//    → monthKey='2026-02', endMs 落在 2026-02-28 23:59:59.999（非闰年）

const BJ_OFFSET_MS = 8 * 60 * 60 * 1000; // UTC+8

// 把 epoch ms 转成"北京时间挂在 UTC 上的虚拟 Date"，再调用 getUTC* 即可读出北京时间的年月日
function toBJDate(ms) {
  return new Date(ms + BJ_OFFSET_MS);
}

// 反向：从"虚拟北京 UTC 时间"还原成真实 epoch ms
function fromBJDate(bjDate) {
  return bjDate.getTime() - BJ_OFFSET_MS;
}

// ISO 周：周一为一周第一天。JS Date.getUTCDay(): 0=Sun..6=Sat → 周一偏移 = (day+6)%7
function isoWeekDayOffset(bjDate) {
  return (bjDate.getUTCDay() + 6) % 7; // 周一=0, 周日=6
}

// ISO 8601 周序号：含本年第一个周四的那周是 W01
function isoWeekNumber(bjDate) {
  // 复制并归零时分秒
  const d = new Date(Date.UTC(bjDate.getUTCFullYear(), bjDate.getUTCMonth(), bjDate.getUTCDate()));
  // 移到当周周四（ISO 周以周四定年份）
  const dayOfWeek = (d.getUTCDay() + 6) % 7; // 周一=0
  d.setUTCDate(d.getUTCDate() - dayOfWeek + 3); // 当周周四
  const isoYear = d.getUTCFullYear();
  // 当年第一个周四
  const firstThursday = new Date(Date.UTC(isoYear, 0, 4));
  const firstDow = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstDow + 3);
  const weekNum = 1 + Math.round((d.getTime() - firstThursday.getTime()) / (7 * 86400000));
  return { isoYear, weekNum };
}

/**
 * 当前时刻所在 ISO 周（按北京时间）的 [startMs, endMs] + weekKey。
 * @param {Date|number} [now=Date.now()]
 * @returns {{ startMs:number, endMs:number, weekKey:string }}
 */
export function getISOWeekRange(now = Date.now()) {
  const nowMs = now instanceof Date ? now.getTime() : Number(now) || Date.now();
  const bj = toBJDate(nowMs);
  const dayOff = isoWeekDayOffset(bj);
  // 本周一 00:00:00 北京（虚拟 UTC）
  const mondayBJ = new Date(Date.UTC(bj.getUTCFullYear(), bj.getUTCMonth(), bj.getUTCDate() - dayOff, 0, 0, 0, 0));
  // 本周日 23:59:59.999 北京
  const sundayBJ = new Date(Date.UTC(bj.getUTCFullYear(), bj.getUTCMonth(), bj.getUTCDate() - dayOff + 6, 23, 59, 59, 999));
  const { isoYear, weekNum } = isoWeekNumber(bj);
  const weekKey = `${isoYear}-W${String(weekNum).padStart(2, '0')}`;
  return {
    startMs: fromBJDate(mondayBJ),
    endMs: fromBJDate(sundayBJ),
    weekKey,
  };
}

/**
 * 当前时刻所在自然月（按北京时间）的 [startMs, endMs] + monthKey。
 * @param {Date|number} [now=Date.now()]
 * @returns {{ startMs:number, endMs:number, monthKey:string }}
 */
export function getMonthRange(now = Date.now()) {
  const nowMs = now instanceof Date ? now.getTime() : Number(now) || Date.now();
  const bj = toBJDate(nowMs);
  const year = bj.getUTCFullYear();
  const month = bj.getUTCMonth(); // 0-11
  const firstBJ = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0));
  // 下月 1 号 00:00 再减 1 毫秒 → 本月末 23:59:59.999
  const lastBJ = new Date(Date.UTC(year, month + 1, 1, 0, 0, 0, 0) - 1);
  const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;
  return {
    startMs: fromBJDate(firstBJ),
    endMs: fromBJDate(lastBJ),
    monthKey,
  };
}

/**
 * 解析任意时间戳（ISO 字符串 / epoch ms / Date）→ epoch ms，失败返回 NaN
 */
export function parseTs(v) {
  if (v == null) return NaN;
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  const t = Date.parse(String(v));
  return Number.isFinite(t) ? t : NaN;
}
