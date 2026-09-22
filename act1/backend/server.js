'use strict';
/**
 * ============================================================================
 * 《in the future》 Act I —— Node.js 后端（CTF 单容器版：命令注入 → 同容器沙箱）
 * ----------------------------------------------------------------------------
 * 职责：
 *   1. 提供静态托管（frontend/index.html），单入口游玩；
 *   2. 提供 /api/game：游戏状态机 + 注入分支的“远程服务器”沙箱；
 *   3. 玩家命令经【白名单 + 参数校验】后，由 setpriv 降权（uid 1001）执行；
 *   4. 零第三方依赖、无 docker.sock、无特权要求 —— 适配“一道题一个容器”
 *      的 CTF 平台（一次只服务一名玩家，容器销毁即一切重置）。
 *
 * 与旧版（独立 alpine 容器 + docker exec）的差异：
 *   - “小阮旧服务器”的文件系统直接烤进本镜像 /home/ruan（属主 ruan 1001），
 *     玩家命令以 uid 1001 降权执行，体验与真实远程 shell 一致；
 *   - 后端源码 /app 为 root:root 700，沙箱用户读不到（隔离谜底）；
 *   - 沙箱进程环境变量由后端固定注入，不透传容器环境（平台注入的
 *     FLAG 等环境变量不会泄露给沙箱进程）。
 *
 * 安全要点（务必阅读 README.md）：
 *   - 绝不把玩家原始输入拼进 shell 字符串：execFile 直接 exec 白名单二进制；
 *   - 白名单之外的命令直接拒绝；参数以 '-' 开头视为伪装参数拒绝；
 *   - 禁止路径穿越 '..'；remote cd 的落点强制钳制在 /home/ruan 内；
 *   - 沙箱运行身份：--reuid 1001 --regid 1001 --bounding-set=-all --no-new-privs
 * ============================================================================
 */

const http = require('http');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { execFile } = require('child_process');

/* 游戏引擎（剧情/文件系统/密码判定都在后端，前端只渲染） */
const { GameEngine } = require('./game');
const game = new GameEngine();

/* ============================== 配置 ==================================== */
const PORT = Number(process.env.PORT || 3000);
// 静态目录：容器内为 /app/frontend（server.js 在 /app）；本地源码运行时为 ../frontend。
// 以"本文件所在目录"为锚点向下找 frontend/，两种布局通吃。
const PUBLIC_DIR = fs.existsSync(path.join(__dirname, 'frontend'))
  ? path.join(__dirname, 'frontend')
  : path.join(__dirname, '..', 'frontend');
// 沙箱身份与家目录（与 Dockerfile 中创建的 ruan 用户保持一致）
const HOME = '/home/ruan';
const SANDBOX_UID = Number(process.env.SANDBOX_UID || 1001);
const SANDBOX_GID = Number(process.env.SANDBOX_GID || 1001);
// 命令白名单（只允许这些可执行文件；参数数量也做上限）
const WHITELIST = new Set([
  'ls', 'cat', 'whoami', 'pwd', 'echo', 'id', 'date', 'wc',
  'head', 'tail', 'file', 'xxd', 'base64', 'openssl',
]);
const MAX_ARGS = 8;            // 每条命令最多允许参数个数（防止滥用）
const MAX_CMD_LEN = 200;       // 命令总长上限

/* ============================ SandboxManager ============================
 * “小阮旧服务器”沙箱：不再创建独立容器，而是把预置文件系统（/home/ruan）
 * 与降权执行组合在同一容器内。单容器单玩家，天然互不干扰。
 *
 * 严格限制（不可在运行时弱化）：
 *   - 执行身份：setpriv --reuid 1001 --regid 1001 --clear-groups
 *               --bounding-set=-all --no-new-privs
 *   - 无 shell：execFile 直接 exec 白名单二进制（无解释层，杜绝注入）
 *   - 工作目录：强制落在 /home/ruan 内（后端受控，双保险钳制）
 *   - 环境变量：固定最小集（PATH/HOME/LANG/TERM/PWD），不透传容器环境
 * ======================================================================== */
class SandboxManager {
  constructor() {
    this.uid = SANDBOX_UID;
    this.gid = SANDBOX_GID;
    this.home = HOME;
    // 最小环境：绝不透传容器环境变量（平台注入的 FLAG 等不会进入沙箱进程）
    this.env = {
      PATH: '/usr/local/bin:/usr/bin:/bin',
      HOME: this.home,
      LANG: 'C.UTF-8',
      TERM: 'dumb',
    };
  }

  /* 构造降权执行 argv（参数数组，绝不拼接 shell 字符串） */
  _argv(op, args) {
    return [
      'setpriv',
      '--clear-groups',
      '--reuid', String(this.uid),
      '--regid', String(this.gid),
      '--bounding-set=-all',
      '--no-new-privs',
      '--', op, ...args,
    ];
  }

  /* 底层 execFile 包装（自检用） */
  _exec(argv, timeoutMs, opts = {}) {
    return new Promise((resolve, reject) => {
      execFile(argv[0], argv.slice(1), { timeout: timeoutMs, maxBuffer: 256 * 1024, ...opts },
        (err, stdout, stderr) => {
          if (err) {
            const e = new Error(stderr || err.message);
            e.code = err.code;
            return reject(e);
          }
          resolve(stdout);
        });
    });
  }

  /* 启动自检：setpriv 可用 / 沙箱用户存在 / 家目录就绪 */
  async ensureReady() {
    try {
      await this._exec(['setpriv', '--version'], 5000);
    } catch (e) {
      console.error('[sandbox] 缺少 setpriv（util-linux）：' + e.message);
      return false;
    }
    try {
      const passwd = fs.readFileSync('/etc/passwd', 'utf8');
      const line = passwd.split('\n').find((l) => Number(l.split(':')[2]) === this.uid);
      if (!line) {
        console.error(`[sandbox] /etc/passwd 中不存在 uid=${this.uid} 的用户`);
        return false;
      }
      fs.statSync(this.home);
      console.log(`[sandbox] 就绪：${line.split(':')[0]}(${this.uid}) @ ${this.home}`);
      return true;
    } catch (e) {
      console.error('[sandbox] 沙箱环境不完整：' + e.message);
      return false;
    }
  }

  /* 为某会话“建立”沙箱（单容器模型下仅做自检与命名，保留旧调用形态） */
  async create(sessionId) {
    const name = `sandbox-${sessionId}`;
    // 以沙箱身份空跑一次 id：确认 setpriv / 用户 / 家目录全部就绪
    await this._exec(this._argv('id', []), 5000, { cwd: this.home, env: this.env });
    console.log(`[sandbox] 会话 ${sessionId} 沙箱就绪（${name}）`);
    return name;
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
      // 危险字符（无 shell 已免疫，双保险）
      if (/[;&|`$()<>]/.test(a)) return { ok: false, error: 'illegal characters' };
    }
    return { ok: true, op, args };
  }

  /* 工作目录钳制：cwd 由后端维护（remote cd 流程已确保在 HOME 内），双保险 */
  _safeCwd(cwd) {
    const c = (typeof cwd === 'string' && cwd.startsWith(this.home + '/')) ? cwd
            : (cwd === this.home ? cwd : this.home);
    return c;
  }

  /* 以沙箱身份执行白名单命令（无 shell，直接 exec 二进制） */
  exec(cmdline, cwd) {
    const v = this.validate(cmdline);
    if (!v.ok) return Promise.resolve(`bash: ${v.error}\r\n`);

    const workdir = this._safeCwd(cwd);
    const argv = this._argv(v.op, v.args);
    return new Promise((resolve) => {
      execFile(argv[0], argv.slice(1), {
        cwd: workdir,
        env: { ...this.env, PWD: workdir },
        timeout: 10000,
        maxBuffer: 256 * 1024,
      }, (err, stdout, stderr) => {
        if (err) {
          // 返回 stderr 让玩家看到正常报错（如文件不存在）
          return resolve((stderr || err.message) + '\r\n');
        }
        resolve(stdout + (stderr ? ('\r\n' + stderr) : ''));
      });
    });
  }

  /* 回收沙箱（单容器模型：文件系统状态随容器销毁自动重置，无需清理进程） */
  async destroy(sandboxName) {
    console.log(`[sandbox] 会话结束，沙箱 ${sandboxName} 已回收`);
  }
}
const sb = new SandboxManager();

/* JSON 响应辅助 */
function json(res, obj){
  const s = JSON.stringify(obj);
  res.writeHead(200, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store' });
  res.end(s);
}

/* ======================== HTTP 服务（静态 + 游戏API + 健康检查） ===================== */
const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  // 健康检查（docker-compose / CTF 平台探活用）
  if (url === '/health') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok'); return; }

  /* ---- 游戏 API：/api/game（POST）。body: {action, token, payload} ---- */
  if (url === '/api/game' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 1e5) req.destroy(); });
    req.on('end', async () => {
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

      // 注入分支：需要沙箱执行的命令
      const sess = game.get(token);
      if (sess.phase === 'remote' && j.action === 'cmd') {
        const sandboxName = sess.containerName;
        if (!sandboxName) { json(res, { lines:['[backend] no sandbox'], prompt:'seasons@ruan-server:~$ ', input:'remote' }); return; }
        const raw = String(j.payload||'').trim();
        const rcwd = sess.rcwd || HOME;          // 远程工作目录（会话内维护）
        // 远程 cd：路径仅允许安全字符集，规范化后强制钳制在沙箱家目录内
        const m = raw.match(/^cd(?:\s+(.*))?$/);
        if (m) {
          const dest = (m[1]||'').trim();
          let target;
          if (dest === '' || dest === '~') target = HOME;
          else if (dest.startsWith('/')) target = dest;
          else target = (rcwd === '/' ? '' : rcwd) + '/' + dest;
          // 字符集白名单（fs.stat 直接探测，无 shell，双保险）
          if (!/^[A-Za-z0-9._\-\/]+$/.test(target)) {
            json(res, { lines:['cd: '+dest+': No such file or directory'], prompt:'seasons@ruan-server:'+rcwd.replace(HOME,'~')+'$ ', input:'remote' });
            return;
          }
          // 规范化 ./ 与 ../
          const parts=[]; for(const seg of target.split('/')){ if(!seg||seg==='.')continue; if(seg==='..'){parts.pop();continue;} parts.push(seg); }
          const norm='/'+parts.join('/');
          // 越界即拒绝：落点必须仍在沙箱家目录内（修复旧版可逃出 /home/ruan 的隐患）
          if (norm !== HOME && !norm.startsWith(HOME + '/')) {
            json(res, { lines:['cd: '+dest+': Permission denied'], prompt:'seasons@ruan-server:'+rcwd.replace(HOME,'~')+'$ ', input:'remote' });
            return;
          }
          // 校验目录存在（直接 fs.stat，root 仅探测存在性；权限由沙箱执行时保证）
          try {
            const st = await fs.promises.stat(norm);
            if (!st.isDirectory()) throw new Error('not a directory');
            sess.rcwd = norm;
            json(res, { lines:[], prompt:'seasons@ruan-server:'+norm.replace(HOME,'~')+'$ ', input:'remote' });
          } catch (e) {
            json(res, { lines:['cd: '+dest+': No such file or directory'], prompt:'seasons@ruan-server:'+rcwd.replace(HOME,'~')+'$ ', input:'remote' });
          }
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
          json(res, { lines: enc, prompt:'seasons@ruan-server:'+rcwd.replace(HOME,'~')+'$ ', input:'remote' });
          return;
        }
        // 特判：help —— 列出远程可用命令（给玩家方向，不剧透谜底）
        if(/^help\s*$/.test(raw)){
          json(res, { lines:[
            'available: ls, cat, cd, pwd, whoami, id, date, wc, head, tail,',
            '           file, xxd, base64, openssl, echo',
            'hint: 试试 file <文件> 判断类型，cat <文件> 查看内容。',
          ], prompt:'seasons@ruan-server:'+rcwd.replace(HOME,'~')+'$ ', input:'remote' });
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
          json(res, { lines:[desc], prompt:'seasons@ruan-server:'+rcwd.replace(HOME,'~')+'$ ', input:'remote' });
          return;
        }
        // 特判：openssl 解密日记 —— 由于“时间锁”，只能解开前半段
        const osl = raw.match(/^openssl\s+(.*)$/);
        if (osl) {
          const diary = require('./diary');   // 剧情文本（后端独占，前端看不到）
          const r = diary.decryptHalf(rcwd, osl[1]);
          json(res, { lines: r.lines, prompt:'seasons@ruan-server:'+rcwd.replace(HOME,'~')+'$ ', input:'remote' });
          return;
        }
        // 普通命令：以沙箱身份在会话维护的目录下执行（cwd 由后端受控传入）
        sb.exec(raw, rcwd).then((out) => {
          json(res, { lines: out.split('\n'), prompt:'seasons@ruan-server:'+rcwd.replace(HOME,'~')+'$ ', input:'remote' });
        });
        return;
      }
      // 注入分支：断开
      if (sess.phase === 'remote' && j.action === 'disconnect') {
        if (sess.containerName) sb.destroy(sess.containerName);
        const r = game.act(token, { action:'disconnect' });
        json(res, r); return;
      }
      // 聊天阶段推进（延时由前端控制，后端给下一步内容）
      const r = game.act(token, j);
      // 注入分支：为会话建立降权沙箱，之后 remote 命令经 setpriv 执行
      if (r && r.special === 'inject') {
        sb.create(crypto.randomBytes(6).toString('hex')).then((name) => {
          sess.containerName = name; r.container = name; json(res, r);
        }).catch((e) => { r.lines.push('[backend] 沙箱初始化失败：' + e.message); json(res, r); });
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

/* ================================ 启动 ================================== */
server.listen(PORT, () => {
  console.log('《in the future》 Act I backend（CTF 单容器版）');
  console.log(`  - 静态页面:      http://localhost:${PORT}/`);
  console.log(`  - 健康检查:      http://localhost:${PORT}/health`);
  console.log(`  - 注入分支沙箱:  ${HOME}（${SANDBOX_UID}，setpriv 降权执行）`);
  sb.ensureReady();
});
