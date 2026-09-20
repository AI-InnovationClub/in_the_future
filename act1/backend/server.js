'use strict';
/**
 * ============================================================================
 * 《in the future》 Act I —— Node.js 后端（阶段五：命令注入 → 真实 Docker 容器）
 * ----------------------------------------------------------------------------
 * 职责：
 *   1. 提供静态托管（frontend/index.html），单入口游玩；
 *   2. 提供 WebSocket 端点 /ws，为“每个玩家会话”创建一台隔离的
 *      alpine 容器（ruan-<sessionId>）；
 *   3. 玩家命令经【白名单 + 参数校验】后，由 docker exec 在容器内执行；
 *   4. 容器 30 分钟无活动自动销毁（绝不持久化）；
 *   5. 严格安全：非 root、断网、只读根、tmpfs 限额、drop capabilities 等。
 *
 * 安全要点（务必阅读 README.md）：
 *   - 绝不把玩家原始输入直接拼进 shell 字符串；一律 spawn 参数数组；
 *   - 白名单之外的命令直接拒绝；参数以 '-' 开头视为伪装参数拒绝；
 *   - 禁止路径穿越 '..'
 * ============================================================================
 */

const http = require('http');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');

/* 游戏引擎（剧情/文件系统/密码判定都在后端，前端只渲染） */
const { GameEngine } = require('./game');
const game = new GameEngine();

/* ---------------------------------------------------------------------------
 * 轻量依赖：仅 ws（WebSocket）。静态托管与 API 用原生 http 实现，
 * 便于在无网络环境（离线装包困难）也能跑：见 README「离线依赖说明」。
 * ------------------------------------------------------------------------- */
let WebSocketServer;
try {
  ({ WebSocketServer } = require('ws'));
} catch (e) {
  // 允许在没有安装 ws 时启动，仅打印提示（/ws 将不可用，前端自动回退演示模式）
  WebSocketServer = null;
  console.warn('[warn] 未检测到 ws 模块：WebSocket 远程容器不可用（前端将进入演示模式）。');
  console.warn('       请先执行：npm install  （或 npm install ws）');
}

/* ============================== 配置 ==================================== */
const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, '..', 'frontend');
const IMAGE = process.env.RUAN_IMAGE || 'in-the-future/ruan-server:latest';
// 安全限制（与 README / Dockerfile 保持一致）
const CONTAINER_LIMITS = {
  memory: '128m',
  memorySwap: '128m',
  cpus: '0.5',
  pidsLimit: '128',
  idleTimeoutMs: 30 * 60 * 1000, // 30 分钟无活动自动销毁
};
// 命令白名单（只允许这些可执行文件；参数数量也做上限）
const WHITELIST = new Set([
  'ls', 'cat', 'whoami', 'pwd', 'echo', 'id', 'date', 'wc',
  'head', 'tail', 'file', 'xxd', 'base64', 'openssl',
]);
const MAX_ARGS = 8;            // 每条命令最多允许参数个数（防止滥用）
const MAX_CMD_LEN = 200;       // 命令总长上限

/* ============================ SessionStore ==============================
 * 会话映射（内存 Map，不持久化）：sessionId -> { container, ws, lastActive }
 * 多人共用时，每个玩家注入会话完全隔离（一玩家一容器）。
 * ======================================================================== */
class SessionStore {
  constructor() { this.map = new Map(); }
  create(id) {
    const s = { id, container: null, ws: null, lastActive: Date.now(), execQueue: Promise.resolve() };
    this.map.set(id, s);
    return s;
  }
  get(id) { return this.map.get(id); }
  remove(id) { this.map.delete(id); }
  touch(id) { const s = this.map.get(id); if (s) s.lastActive = Date.now(); }
  all() { return [...this.map.values()]; }
}
const sessions = new SessionStore();

/* ========================== ContainerManager ============================
 * 容器生命周期：create / exec / destroy。命名 ruan-<sessionId>。
 * 严格安全参数（不可在运行时弱化）：
 *   --network none  --read-only  --cap-drop=ALL  --security-opt=no-new-privileges
 *   --tmpfs /tmp:rw,size=16m    --tmpfs /home/ruan:rw,size=32m
 *   --memory=128m --memory-swap=128m --cpus=0.5 --pids-limit=128
 *   -u ruan（非 root）
 * ======================================================================== */
class ContainerManager {
  constructor() {
    this.image = IMAGE;
    // 定时清理超时容器
    this._sweeper = setInterval(() => this.sweep(), 60 * 1000);
    if (this._sweeper.unref) this._sweeper.unref();
  }

  /* 统一 docker 调用（参数数组，绝不拼接 shell 字符串） */
  _docker(args, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      execFile('docker', args, { timeout: timeoutMs, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
        if (err) {
          const e = new Error(stderr || err.message);
          e.code = err.code;
          return reject(e);
        }
        resolve(stdout);
      });
    });
  }

  /* 校验镜像是否已构建；未构建则给出清晰提示 */
  async ensureImage() {
    try {
      await this._docker(['image', 'inspect', this.image], 5000);
      return true;
    } catch (e) {
      return false;
    }
  }

  /* 为某会话创建并启动隔离容器 */
  async create(sessionId) {
    const name = `ruan-${sessionId}`;
    // /home/ruan 以 tmpfs 挂载（可写、限额、属主 ruan）。镜像在构建阶段已把 seed
    // 打成 rootfs 包（/opt/ruan-rootfs.tar.gz，属主 ruan）。容器以 ruan 启动后
    // 先解压到 /home/ruan 再进入 sleep：既保留预置文件，又满足“仅自家目录可写”。
    const args = [
      'run', '-d', '--rm', '--name', name,
      '-u', 'ruan',
      '-w', '/home/ruan',                  // 工作目录
      '--network', 'none',                 // 断网
      '--read-only',                       // 根只读
      '--tmpfs', '/tmp:rw,size=16m',       // 临时可写区
      '--tmpfs', '/home/ruan:rw,size=32m,uid=1000,gid=1000',
      '--memory', CONTAINER_LIMITS.memory,
      '--memory-swap', CONTAINER_LIMITS.memorySwap,
      '--cpus', CONTAINER_LIMITS.cpus,
      '--pids-limit', String(CONTAINER_LIMITS.pidsLimit),
      '--cap-drop', 'ALL',
      '--security-opt', 'no-new-privileges',
      this.image,
      'sh', '-c', 'tar xzf /opt/ruan-rootfs.tar.gz -C /home/ruan && exec sleep 3600'
    ];
    try {
      await this._docker(args, 20000);
      return name;
    } catch (e) {
      if (/No such image/i.test(e.message)) {
        e.hint = `镜像 ${this.image} 不存在。请先构建：docker build -t ${this.image} -f docker/ruan-server.Dockerfile docker`;
      }
      throw e;
    }
  }

  /* 校验命令并执行（白名单 + 参数安全 + 长度限制） */
  validate(cmdline) {
    if (typeof cmdline !== 'string') return { ok: false, error: 'invalid input' };
    if (cmdline.length === 0 || cmdline.length > MAX_CMD_LEN) return { ok: false, error: 'bad length' };

    const parts = cmdline.trim().split(/\s+/);
    const op = parts[0];
    const args = parts.slice(1);

    if (!WHITELIST.has(op)) return { ok: false, error: `command not allowed: ${op}` };
    if (args.length > MAX_ARGS) return { ok: false, error: 'too many arguments' };

    // 参数过滤：禁止路径穿越；禁止以 '-' 开头伪装参数（避免 --foo 类注入）
    for (const a of args) {
      if (a.includes('..')) return { ok: false, error: 'path traversal detected' };
      if (a.startsWith('-')) return { ok: false, error: 'flags are not allowed' };
      // 危险字符（防 shell 注入双保险；理论上不拼 shell 已免疫）
      if (/[;&|`$()<>]/.test(a)) return { ok: false, error: 'illegal characters' };
    }
    return { ok: true, op, args };
  }

  /* 在容器内执行（串行队列，避免并发把容器打爆）
     cwd：可选，执行前 cd 到该目录（由后端维护，不经过玩家输入校验） */
  async exec(containerName, cmdline, cwd) {
    const v = this.validate(cmdline);
    if (!v.ok) return `bash: ${v.error}\r\n`;

    // 用 docker exec + 参数数组；shell 使用 sh -c 仅为把整条命令交给容器内 shell
    // （命令本体已白名单化，且参数不含危险字符）。cwd 为后端受控值。
    const inner = [v.op, ...v.args].join(' ');
    const script = cwd ? ('cd ' + cwd + ' 2>/dev/null; ' + inner) : inner;
    const args = ['exec', '-i', containerName, 'sh', '-c', script];
    return new Promise((resolve) => {
      execFile('docker', args, { timeout: 10000, maxBuffer: 256 * 1024 }, (err, stdout, stderr) => {
        if (err) {
          // 返回 stderr 让玩家看到正常报错（如文件不存在）
          return resolve((stderr || err.message) + '\r\n');
        }
        resolve(stdout + (stderr ? ('\r\n' + stderr) : ''));
      });
    });
  }

  /* 销毁容器（尽力而为） */
  async destroy(containerName) {
    try { await this._docker(['rm', '-f', containerName], 10000); } catch (e) { /* ignore */ }
  }

  /* 扫描超时会话并销毁（由 setInterval 驱动） */
  async sweep() {
    const now = Date.now();
    for (const s of sessions.all()) {
      if (now - s.lastActive > CONTAINER_LIMITS.idleTimeoutMs) {
        if (s.container) await this.destroy(s.container);
        if (s.ws) { try { s.ws.close(); } catch (e) {} }
        sessions.remove(s.id);
        console.log(`[sweep] 会话 ${s.id} 超时，容器已销毁`);
      }
    }
  }
}
const cm = new ContainerManager();

/* JSON 响应辅助 */
function json(res, obj){
  const s = JSON.stringify(obj);
  res.writeHead(200, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store' });
  res.end(s);
}

/* ======================== HTTP 服务（静态 + 游戏API + 健康检查） ===================== */
const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  // 健康检查（docker-compose / 反向代理用）
  if (url === '/health') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok'); return; }

  /* ---- 游戏 API：/api/game（POST）。body: {action, token, payload} ---- */
  if (url === '/api/game' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 1e5) req.destroy(); });
    req.on('end', () => {
      let j = {};
      try { j = JSON.parse(body || '{}'); } catch (e) {}
      // 新会话
      if (j.action === 'new') {
        const r = game.createSession();
        json(res, r); return;
      }
      const token = j.token;
      if (!token || !game.get(token)) {
        // 会话不存在（多数情况是后端重启导致内存会话失效）。
        // 返回明确标记，前端会提示并引导重开一局，避免卡死在 "bad token"。
        json(res, { error:'bad token', expired:true,
          lines:['[SYSTEM] 会话已失效（服务重启或超时）。','[SYSTEM] 请刷新页面重新开始。'] });
        return;
      }

      // 注入分支：需要 docker exec 的命令
      const sess = game.get(token);
      if (sess.phase === 'remote' && j.action === 'cmd') {
        const cname = sess.containerName;
        if (!cname) { json(res, { lines:['[backend] no container'], prompt:'seasons@ruan-server:~$ ', input:'remote' }); return; }
        const raw = String(j.payload||'').trim();
        const rcwd = sess.rcwd || '/home/ruan';   // 远程工作目录（会话内维护）
        // 远程 cd：由后端维护目录（容器内目录无法跨 exec 保持）
        const m = raw.match(/^cd(?:\s+(.*))?$/);
        if (m) {
          const dest = (m[1]||'').trim();
          const target = dest.startsWith('/') ? dest : (rcwd==='/' ? '' : rcwd) + '/' + dest;
          // 规范化 ./ 与 ../
          const parts=[]; for(const seg of target.split('/')){ if(!seg||seg==='.')continue; if(seg==='..'){parts.pop();continue;} parts.push(seg); }
          const norm='/'+parts.join('/');
          // 校验目录存在（用 ls 探测；不带 flag 以符合白名单参数规则）
          cm.exec(cname, 'ls ' + norm).then((out) => {
            if (/No such file|Permission denied|not found/i.test(out)) {
              json(res, { lines:['cd: '+dest+': No such file or directory'], prompt:'seasons@ruan-server:~$ ', input:'remote' });
            } else {
              sess.rcwd = norm;
              json(res, { lines:[], prompt:'seasons@ruan-server:'+norm.replace('/home/ruan','~')+'$ ', input:'remote' });
            }
          });
          return;
        }
        // 特判：cat 加密文件 —— 给出“密文 + 工具线索”，避免玩家看到乱码不知所措
        const catEnc = raw.match(/^cat\s+(\S+\.enc)\s*$/);
        if (catEnc) {
          const junk=()=>Array.from({length:16},()=> '0123456789abcdef'[Math.floor(Math.random()*16)]).join('');
          const enc = [
            'Salted__'+junk()+junk(),
            junk()+junk(),
            '',
            '[!] 二进制加密数据。开头是 "Salted__" —— 这是 openssl 加密文件的特征头。',
            '[?] 服务器上装了 openssl。用法：openssl enc -d -<算法> -in <文件> -pass pass:<口令>',
            '[?] 她提过一句：密钥是你网名的含义。',
          ];
          json(res, { lines: enc, prompt:'seasons@ruan-server:'+rcwd.replace('/home/ruan','~')+'$ ', input:'remote' });
          return;
        }
        // 特判：help —— 列出远程可用命令（给玩家方向，不剧透谜底）
        if(/^help\s*$/.test(raw)){
          json(res, { lines:[
            'available: ls, cat, cd, pwd, whoami, id, date, wc, head, tail,',
            '           file, xxd, base64, openssl, echo',
            'hint: 试试 file <文件> 判断类型，cat <文件> 查看内容。',
          ], prompt:'seasons@ruan-server:'+rcwd.replace('/home/ruan','~')+'$ ', input:'remote' });
          return;
        }
        // 特判：file 命令 —— 识别文件类型（真 Linux 习惯，也给解密线索）
        const fileCmd = raw.match(/^file\s+(\S+)\s*$/);
        if (fileCmd) {
          const f=fileCmd[1];
          const isEnc=/\.enc$/.test(f);
          const isC=/\.(c|h|diff)$/.test(f);
          const isTxt=/\.(txt|md)$/.test(f);
          const desc = isEnc ? (f+': openssl enc\'d data with salted password (AES-128-CBC)')
                     : isC   ? (f+': C source / text')
                     : isTxt ? (f+': ASCII text')
                     : (f+': data');
          json(res, { lines:[desc], prompt:'seasons@ruan-server:'+rcwd.replace('/home/ruan','~')+'$ ', input:'remote' });
          return;
        }
        // 特判：openssl 解密日记 —— 由于“时间锁”，只能解开前半段
        const osl = raw.match(/^openssl\s+(.*)$/);
        if (osl) {
          const diary = require('./diary');   // 剧情文本（后端独占，前端看不到）
          const r = diary.decryptHalf(rcwd, osl[1]);
          json(res, { lines: r.lines, prompt:'seasons@ruan-server:'+rcwd.replace('/home/ruan','~')+'$ ', input:'remote' });
          return;
        }
        // 普通命令：在会话维护的目录下执行（cwd 由后端受控传入）
        cm.exec(cname, raw, rcwd).then((out) => {
          json(res, { lines: out.split('\n'), prompt:'seasons@ruan-server:'+rcwd.replace('/home/ruan','~')+'$ ', input:'remote' });
        });
        return;
      }
      // 注入分支：断开
      if (sess.phase === 'remote' && j.action === 'disconnect') {
        if (sess.containerName) cm.destroy(sess.containerName);
        const r = game.act(token, { action:'disconnect' });
        json(res, r); return;
      }
      // 聊天阶段推进（延时由前端控制，后端给下一步内容）
      const r = game.act(token, j);
      // 注入分支：后端为会话创建隔离容器，之后 remote 命令经 docker exec
      if (r && r.special === 'inject') {
        cm.ensureImage().then((has) => {
          if (!has) { r.lines.push('[backend] 缺少镜像，请先构建 ruan-server'); json(res, r); return; }
          cm.create(crypto.randomBytes(6).toString('hex')).then((name) => {
            sess.containerName = name; r.container = name; json(res, r);
          }).catch((e) => { r.lines.push('[backend] 容器创建失败：' + e.message); json(res, r); });
        });
        return;
      }
      json(res, r);
    });
    return;
  }

  // 仅允许访问 frontend 内的文件（防目录穿越）
  const safe = path.normalize(url === '/' ? '/index.html' : url).replace(/^(\.\.[/\\])+/, '');
  const file = path.join(PUBLIC_DIR, safe);
  if (!file.startsWith(PUBLIC_DIR)) { res.writeHead(403); res.end('Forbidden'); return; }

  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Cache-Control': 'no-store' }); res.end('Not Found'); return; }
    const ext = path.extname(file).toLowerCase();
    const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.png': 'image/png', '.md': 'text/plain; charset=utf-8',
      '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2' }[ext] || 'application/octet-stream';
    // 关键：禁止缓存，确保玩家每次都能拿到最新的 index.html（修复“改了但浏览器用旧文件”）
    res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store, no-cache, must-revalidate', 'Pragma': 'no-cache', 'Expires': '0' });
    res.end(data);
  });
});

/* ============================ WebSocket /ws =============================
 * 客户端连接后：
 *   - 服务端生成 sessionId，创建隔离容器 ruan-<sessionId>
 *   - 之后每收到一条消息 -> 校验 -> docker exec -> 回传输出
 *   - 连接断开或超时 -> 销毁容器（绝不持久化）
 * ======================================================================== */
if (WebSocketServer) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', async (ws) => {
    // 为新玩家生成隔离会话
    const sessionId = crypto.randomBytes(8).toString('hex');
    const session = sessions.create(sessionId);
    session.ws = ws;

    // 先校验镜像存在，缺失时给前端明确提示（前端会回退演示模式）
    const hasImage = await cm.ensureImage();
    if (!hasImage) {
      ws.send(`[backend] 缺少镜像 ${IMAGE}\r\n`);
      ws.send('[backend] 请先构建镜像（详见 README），本连接将关闭。\r\n');
      ws.close();
      sessions.remove(sessionId);
      return;
    }

    try {
      const name = await cm.create(sessionId);
      session.container = name;
      ws.send(`[connected] session=${sessionId} container=${name}\r\n`);
      ws.send('seasons@ruan-server:~$ ');
      console.log(`[ws] 会话 ${sessionId} 容器 ${name} 已建立`);
    } catch (e) {
      ws.send(`[backend] 容器创建失败：${e.message}\r\n`);
      if (e.hint) ws.send(`[backend] ${e.hint}\r\n`);
      ws.close();
      sessions.remove(sessionId);
      return;
    }

    // 接收玩家命令（串行执行，防止并发打爆容器）
    ws.on('message', async (buf) => {
      sessions.touch(sessionId);
      const cmd = String(buf).replace(/\r?\n$/, '');
      session.execQueue = session.execQueue
        .then(() => cm.exec(session.container, cmd))
        .then((out) => { try { ws.send(out); ws.send('seasons@ruan-server:~$ '); } catch (e) {} })
        .catch((e) => { try { ws.send(`error: ${e.message}\r\n`); ws.send('seasons@ruan-server:~$ '); } catch (_) {} });
    });

    // 断开 -> 立即销毁容器（临时、绝不持久化）
    ws.on('close', async () => {
      if (session.container) await cm.destroy(session.container);
      sessions.remove(sessionId);
      console.log(`[ws] 会话 ${sessionId} 已断开，容器已销毁`);
    });
  });
} else {
  console.warn('[warn] WebSocket 服务未启用（缺少 ws）。仅提供静态托管与 /health。');
}

/* ================================ 启动 ================================== */
server.listen(PORT, () => {
  console.log('《in the future》 Act I backend');
  console.log(`  - 静态页面:      http://localhost:${PORT}/`);
  console.log(`  - 健康检查:      http://localhost:${PORT}/health`);
  console.log(`  - WebSocket:     ws://localhost:${PORT}/ws   （需已安装 ws 且镜像 ${IMAGE} 已构建）`);
});
