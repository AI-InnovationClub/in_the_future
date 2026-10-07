'use strict';
/**
 * ============================================================================
 * 「催更第三章」全局计数器（后端）
 * ----------------------------------------------------------------------------
 * 特性：
 *   · 全局共享：所有玩家看到同一个数字（存在服务端文件里，重启不丢）
 *   · 计数上限 99999999，每次 +1
 *   · 防爆破：同一 IP 每分钟最多 30 次（滑动窗口），超出返回剩余等待时间
 *   · 额外保护：单次请求最小间隔（防脚本高频连点）、异常请求直接丢弃
 * ============================================================================
 */

const fs = require('fs');
const path = require('path');

const MAX_COUNT = 99999999;      // 计数上限
const LIMIT_PER_MIN = 30;        // 每 IP 每分钟最多 30 次
const MIN_GAP_MS = 260;          // 同一 IP 两次点击最小间隔（≈4 次/秒，防连点脚本）

const STORE_FILE = path.join(__dirname, '..', 'data', 'urge.json');

/* ------------------------------ 存取 ------------------------------ */
let state = { count: 0, firstAt: null, updatedAt: null };
let dirty = false;

function load() {
  try {
    const raw = fs.readFileSync(STORE_FILE, 'utf8');
    const j = JSON.parse(raw);
    if (j && typeof j.count === 'number') {
      state.count = Math.max(0, Math.min(MAX_COUNT, Math.floor(j.count)));
      state.firstAt = j.firstAt || null;
      state.updatedAt = j.updatedAt || null;
    }
  } catch (e) { /* 首次运行没有文件，忽略 */ }
}
function save() {
  if (!dirty) return;
  dirty = false;
  try {
    fs.mkdirSync(path.dirname(STORE_FILE), { recursive: true });
    fs.writeFileSync(STORE_FILE, JSON.stringify(state), 'utf8');
  } catch (e) { /* 磁盘异常时不影响游戏 */ }
}
load();
setInterval(save, 5000).unref?.();      // 定时落盘

/* ------------------------------ 限流表 ------------------------------ */
// ip -> { times: [ms,...], last: ms }
const buckets = new Map();

function clientIp(req) {
  const h = (req && req.headers) || {};
  const xf = String(h['x-forwarded-for'] || '').split(',')[0].trim();
  return xf || (req && req.socket && req.socket.remoteAddress) || 'unknown';
}

/**
 * 尝试 +1。
 * @returns {{ok:boolean, count:number, remainMs?:number, reason?:string}}
 */
function urge(req) {
  const now = Date.now();
  const ip = clientIp(req);

  let b = buckets.get(ip);
  if (!b) { b = { times: [], last: 0 }; buckets.set(ip, b); }

  // 1) 最小间隔（防高频脚本）
  if (now - b.last < MIN_GAP_MS) {
    return { ok: false, count: state.count, remainMs: MIN_GAP_MS - (now - b.last), reason: 'too-fast' };
  }

  // 2) 滑动窗口：清理 60 秒前的记录
  const winStart = now - 60000;
  b.times = b.times.filter(t => t > winStart);

  if (b.times.length >= LIMIT_PER_MIN) {
    const oldest = b.times[0];
    return { ok: false, count: state.count, remainMs: oldest + 60000 - now, reason: 'rate-limited' };
  }

  // 3) 通过 → 计数
  b.times.push(now);
  b.last = now;

  if (state.count < MAX_COUNT) {
    state.count += 1;
    if (!state.firstAt) state.firstAt = new Date(now).toISOString();
    state.updatedAt = new Date(now).toISOString();
    dirty = true;
  }
  return { ok: true, count: state.count };
}

/* 只读（不计数） */
function peek() {
  return {
    count: state.count,
    max: MAX_COUNT,
    limitPerMin: LIMIT_PER_MIN,
    firstAt: state.firstAt,
    updatedAt: state.updatedAt,
  };
}

/* 清理超过 10 分钟不活跃的 IP，避免内存无限增长 */
setInterval(() => {
  const now = Date.now();
  for (const [ip, b] of buckets) {
    if (now - (b.last || 0) > 600000 && !b.times.length) buckets.delete(ip);
  }
}, 120000).unref?.();

module.exports = { urge, peek, MAX_COUNT, LIMIT_PER_MIN };
