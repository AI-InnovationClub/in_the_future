'use strict';
/**
 * ============================================================================
 * 《in the future》 Act II —— the lost  ·  独立版后端
 * ----------------------------------------------------------------------------
 * 本文件从主项目 backend/server.js 抽取，只保留第二幕所需内容：
 *   · 论坛引擎（act2.js）       版块 / 帖子 / 回复 / 编辑记录 / 图片检视 / 证据 / 终端
 *   · 会话通行证（act2-gate.js）  HMAC 签名 Cookie，判定全在后端（前端 F12 看不到）
 *   · 意识体彩蛋（aware.js）    whoami 独立页 + 留言板
 *   · 催更计数（urge.js）       全局共享 + 每 IP 每分钟 30 次限流
 *
 * 不包含：Act I（index.html 仅作“回首页”落地页）、Act III、Docker、WebSocket。
 *
 * 启动：node server.js        （默认端口 3000，可用 PORT 覆盖）
 * ============================================================================
 */

const http = require('http');
const path = require('path');
const fs = require('fs');

/* Act II 引擎与入口门控 */
const { Act2Engine } = require('./act2');
const act2 = new Act2Engine();
const gate = require('./act2-gate');

/* 会话通行证签发：任何页面/静态资源访问，若未持有效通行证则补发一个
   （HttpOnly，12h）。这样玩家直接打开 / 即可开始，API 端点靠 Cookie 判定。 */
function ensurePass(req, res) {
  if (!gate.hasValidPass(req)) {
    const p = gate.makePass();
    res.setHeader('Set-Cookie',
      gate.PASS_COOKIE + '=' + encodeURIComponent(p.token) + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + (12*3600));
  }
}

/* 催更计数器（全局共享 + 每 IP 限流，服务端持久化） */
const urge = require('./urge');

/* 彩蛋 · 意识体（whoami 触发，含 XSS 留言板） */
const aware = require('./aware');

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, '..', 'frontend');
const ASSET_DIR  = path.join(__dirname, '..');          // A201.jpg / A202.png
const DATA_DIR   = path.join(__dirname, '..', 'data');  // 催更计数

/* JSON 响应辅助 */
function json(res, obj){
  const s = JSON.stringify(obj);
  res.writeHead(200, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store' });
  res.end(s);
}

/* ======================== HTTP 服务（静态 + Act II API） ========================= */
const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  // 健康检查
  if (url === '/health') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok'); return; }

    /* ===================== Act II 路由（the lost） ===================== */

    /* 静态页面与静态资源：访问即发通行证（替代原"定时/密钥"门控），
       论坛 API 不再单独发证。 */
    ensurePass(req, res);

    /* 意识体 · 独立会话
       要求：① 持有服务端签发的通行证 Cookie（自动下发，见 ensurePass）
             ② 持有一个本接口自己的会话 token（由 begin 下发）
             ③ 只能按对话进度访问已到达的节点，不能跳读
             ④ 密钥仅在满足前置条件（走到 board 节点）时返回 */
    if (url === '/api/aware' && req.method === 'POST') {
      let body = '';
      req.on('data', (c) => { body += c; if (body.length > 2e5) req.destroy(); });
      req.on('end', () => {
        let j = {};
        try { j = JSON.parse(body || '{}'); } catch (e) {}
        const a = j.action || 'say';

        // ① 门控通行证校验
        if (!gate.hasValidPass(req)) { json(res, { error:'gate', needPass:true, say:[], options:[] }); return; }

        // 终端侧文案（通过门控即可，不含密钥/对话树）
        // 附带一次性跳转令牌：whoami.html 只能凭它跳转进入，地址栏直达无效
        if (a === 'terminal') {
          json(res, { ok:true, hint: aware.HINT_TEXT, whoami: aware.WHOAMI_REPLY,
            url: aware.WHOAMI_URL + '?jt=' + aware.newJumpToken() });
          return;
        }

        // ② 会话：begin 新建，其余动作必须带有效 token
        if (a === 'begin') {
          const t = aware.newSession();
          json(res, { ok:true, token:t, say:[], options:[] });
          return;
        }
        const sess = aware.getSession(j.token);
        if (!sess) { json(res, { error:'nosession', say:[], options:[] }); return; }

        const send = (obj) => json(res, Object.assign({ ok:true }, obj));

        if (a === 'say') {
          const want = String(j.node || 'start');
          // ③ 只能访问已解锁的节点
          if (!aware.canVisit(sess, want)) { send({ say:[], options:[] }); return; }
          const node = aware.visit(sess, want);   // 记录访问，解锁其 next
          send({
            node: want,
            say: node.say || [],
            options: (node.options || []).map(o => ({ id:o.id, text:o.text, next:o.next })),
            board: !!node.board,
            end: !!node.end,
          });
          return;
        }

        if (a === 'board') {
          // ④ 必须先走到留言板节点，否则不返回任何东西
          if (!sess.visited || !sess.visited.board) { send({ echoed:'', seq:[] }); return; }
          const text = String(j.text || '').slice(0, 500);
          if (!text.trim()) { send({ err:'内容为空' }); return; }
          aware.boardStore.push(text);
          const xss = aware.isXss(text);
          const seq = xss
            ? [ { t:'warn', v:'[!] 留言板存在反射型 XSS —— 你写的标签被执行了。' },
                { t:'key',  v:'口 令： ' + aware.SECRET_KEY },
                { t:'say',  v:'（最后一句递出来了。我不该看的——但我看了。）' } ]
            : [ { t:'say', v:'（板子把它当成普通文字存下了。）' },
                { t:'say', v:'（……他说板子有漏洞。漏洞在哪儿？）' } ];
          send({ echoed:text, seq });
          return;
        }

        send({ say:[], options:[] });
      });
      return;
    }

    /* 催更第三章：GET 查询（不计数）；POST 点击 +1（每 IP 每分钟 30 次） */
    if (url === '/api/act2/urge') {
      if (req.method === 'GET') { json(res, urge.peek()); return; }
      if (req.method === 'POST') {
        const r = urge.urge(req);
        json(res, Object.assign(urge.peek(), {
          ok: r.ok, added: r.ok ? 1 : 0,
          remainMs: r.remainMs || 0, reason: r.reason || null,
        }));
        return;
      }
      res.writeHead(405); res.end('Method Not Allowed'); return;
    }

    /* Act II 图片资源：GET /api/act2/img/afterfuture_post_img.png
       图片存放在项目根目录的 A202.png（不直接暴露路径） */
    if (url.indexOf('/api/act2/img/') === 0) {
      if (!gate.hasValidPass(req)) { res.writeHead(403, { 'Cache-Control':'no-store' }); res.end('Forbidden'); return; }
      const isPng = /\.png$/i.test(url);
      const imgPath = path.join(__dirname, '..', isPng ? 'A202.png' : 'A201.jpg');
      fs.readFile(imgPath, (err, data) => {
        if (err) { res.writeHead(404, { 'Cache-Control':'no-store' }); res.end('Not Found'); return; }
        res.writeHead(200, { 'Content-Type': isPng ? 'image/png' : 'image/jpeg', 'Cache-Control':'no-store' });
        res.end(data);
      });
      return;
    }

    /* Act II 游戏 API：POST /api/act2/act  body:{action, token, ...}
       通行证由静态文件下发（ensurePass），此处仅校验。 */
    if (url === '/api/act2/act' && req.method === 'POST') {
      if (!gate.hasValidPass(req)) {
        json(res, { error:'gate', needPass:true,
          lines:['[SYSTEM] 会话无效。','[SYSTEM] 请刷新页面重试。'] });
        return;
      }
      let body = '';
      req.on('data', (c) => { body += c; if (body.length > 1e5) req.destroy(); });
      req.on('end', () => {
        let j = {};
        try { j = JSON.parse(body || '{}'); } catch (e) {}
        // action=init 且未带 token → 创建新会话（原 gate 通过后创建的逻辑）
        if (j.action === 'init' && !j.token) {
          const sess = act2.create();
          j.token = sess.token;
        }
        const r = act2.act(j.token, j, req.headers);   // 透传请求头（用于“伪装管理员”越权判定）
        if (j.action === 'init' && r && !r.error) r.token = j.token;  // 把 token 回给前端
        json(res, r);
      });
      return;
    }


    // 仅允许访问 frontend 内的文件（防目录穿越）
    // `/` 直接进入论坛主页（act2.html 即唯一入口，不再有独立入口页）
    const safe = path.normalize(/[\\/]act2\.html$/i.test(url) || url === '/'
      ? '/act2.html' : url).replace(/^(\.\.[/\\])+/, '');
    const file = path.join(PUBLIC_DIR, safe);
    if (!file.startsWith(PUBLIC_DIR)) { res.writeHead(403); res.end('Forbidden'); return; }

    // whoami.html 仅允许“页内跳转”进入：
    // 必须携带终端 whoami 时后端签发的一次性令牌（?jt=xxx），
    // 地址栏直接输入 /whoami.html 一律 302 回论坛页。
    if (/[\\/]whoami\.html$/i.test(safe)) {
      const jt = new URL(req.url, 'http://localhost').searchParams.get('jt');
      if (!aware.consumeJumpToken(jt)) {
        res.writeHead(302, { 'Location': '/act2.html', 'Cache-Control': 'no-store' });
        res.end();
        return;
      }
    }

    // index.html 已删除；残留请求统一回论坛主页
    if (/[\\/]index\.html$/i.test(safe) || /[\\/]gate\.html$/i.test(safe)) {
      res.writeHead(302, { 'Location': '/', 'Cache-Control': 'no-store' });
      res.end();
      return;
    }

    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404, { 'Cache-Control': 'no-store' }); res.end('Not Found'); return; }
      const ext = path.extname(file).toLowerCase();
      const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.png': 'image/png', '.md': 'text/plain; charset=utf-8',
        '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2' }[ext] || 'application/octet-stream';
      // 关键：禁止缓存，确保玩家每次都能拿到最新的页面（修复“改了但浏览器用旧文件”）
      res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store, no-cache, must-revalidate', 'Pragma': 'no-cache', 'Expires': '0' });
      res.end(data);

  });


});

server.listen(PORT, () => {
  console.log('《in the future》 Act II —— the lost  （独立版）');
  console.log('  - 论坛:      http://localhost:' + PORT + '/');
  console.log('  - 健康检查:  http://localhost:' + PORT + '/health');
  console.log('  - 数据目录:  ' + DATA_DIR);
});
