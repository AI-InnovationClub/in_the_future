'use strict';
/**
 * ============================================================================
 * 《in the future》 Act II "the lost" —— 会话通行证（后端独占）
 * ----------------------------------------------------------------------------
 * 说明：
 *   · 不再做"定时开放 / 密钥"门控，玩家打开页面即进入论坛；
 *   · 保留**签名通行证 Cookie**（HMAC）作为唯一的会话凭证：
 *       - 每个新玩家由服务端签发（首次访问任意页面时下发）；
 *       - /api/act2/*、/api/aware、图片端点都必须持有效通行证；
 *       - 客户端无法伪造（HMAC）或延长有效期（时间戳参与签名）。
 *
 * 安全：签名与有效期判定全部在此文件完成，前端只拿到普通 Cookie，
 *       无任何可被 F12 直接读取的密钥材料。
 * ============================================================================
 */

const crypto = require('crypto');

/* ── 通行证（HttpOnly Cookie 签名）──────────────────────────────── */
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

module.exports = { makePass, hasValidPass, PASS_COOKIE };
