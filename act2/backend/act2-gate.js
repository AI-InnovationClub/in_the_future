'use strict';
/**
 * ============================================================================
 * 《in the future》 Act II "the lost" —— 入口门控（后端独占）
 * ----------------------------------------------------------------------------
 * 规则：
 *   · 正式开放时间：北京时间 2026-09-25 00:00:00
 *   · 在此之前，玩家只能看到倒计时
 *   · 内部测试密钥 afterfuturesarg20060806 可提前进入（仅服务端比对）
 *
 * 安全：门控判定全部在此文件完成，前端只拿到 {open:boolean, remainMs}，
 *       密钥与开放时间不写入任何前端文件，F12 看不到。
 * ============================================================================
 */

const crypto = require('crypto');

// 北京时间 2026-09-25 00:00:00 → UTC 2026-09-24 16:00:00
const OPEN_AT_MS = Date.UTC(2026, 8, 24, 16, 0, 0);

// 内部测试密钥（仅后端持有）
const TEST_KEY = 'afterfuturesarg20060806';

/* ── 通行证（HttpOnly Cookie 签名）────────────────────────────────
   门控通过后下发，签名为服务端 HMAC，客户端无法伪造或延长有效期。 */
const PASS_COOKIE = 'itf_pass';

function passSecret() {
  // 优先用环境变量；否则从本机固定材料派生（重启不失效，但换机器会失效）
  return process.env.ITF_SECRET || ('itf::' + require('os').hostname() + '::act2');
}
function signPass(expMs) {
  const payload = String(expMs);
  const mac = crypto.createHmac('sha256', passSecret()).update(payload).digest('hex').slice(0, 32);
  return payload + '.' + mac;
}
function verifyPass(token) {
  const s = String(token || '');
  const i = s.lastIndexOf('.');
  if (i <= 0) return false;
  const payload = s.slice(0, i), mac = s.slice(i + 1);
  const expect = crypto.createHmac('sha256', passSecret()).update(payload).digest('hex').slice(0, 32);
  if (mac.length !== expect.length) return false;
  if (!crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expect))) return false;
  const exp = Number(payload);
  return Number.isFinite(exp) && Date.now() < exp;
}
/* 会话有效期：12 小时 */
function makePass() {
  const exp = Date.now() + 12 * 3600 * 1000;
  return { token: signPass(exp), exp };
}
/* 从 Cookie 串里取通行证 */
function passFromCookie(cookieHeader) {
  const m = String(cookieHeader || '').match(new RegExp('(?:^|;\\s*)' + PASS_COOKIE + '=([^;]+)'));
  return m ? decodeURIComponent(m[1]) : '';
}
function hasValidPass(req) {
  const t = passFromCookie(req && req.headers && req.headers.cookie);
  return verifyPass(t);
}

/* 是否已到正式开放时间 */
function isOpenNow(now = Date.now()) {
  return now >= OPEN_AT_MS;
}

/* 距离开放还有多少毫秒（已开放则为 0） */
function msToOpen(now = Date.now()) {
  return Math.max(0, OPEN_AT_MS - now);
}

/**
 * 校验进入请求。
 * @param {string} key 玩家提交的密钥（可空）
 * @returns {{ok:boolean, reason?:string, remainMs:number, byKey?:boolean}}
 */
function checkEnter(key) {
  const now = Date.now();
  const remainMs = msToOpen(now);
  const k = String(key == null ? '' : key).trim();

  // 1) 密钥正确 → 放行（内部测试入口）
  if (k && k === TEST_KEY) return { ok: true, remainMs, byKey: true };

  // 2) 已到开放时间 → 放行
  if (isOpenNow(now)) return { ok: true, remainMs: 0 };

  // 3) 未开放且密钥错误 → 拒绝（不回显任何提示，避免试探）
  return { ok: false, reason: 'locked', remainMs };
}

/* 倒计时文案（格式化，供前端展示） */
function countdownText(ms) {
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return `${d} 天 ${pad(h)}:${pad(m)}:${pad(sec)}`;
}

module.exports = { checkEnter, isOpenNow, msToOpen, countdownText, OPEN_AT_MS, makePass, hasValidPass, PASS_COOKIE, TEST_KEY };
