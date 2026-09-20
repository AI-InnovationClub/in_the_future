'use strict';
/**
 * ============================================================================
 * 《in the future》 Act I —— 游戏引擎（后端）
 * ----------------------------------------------------------------------------
 * 关键设计：剧情状态机、文件系统、命令解析、密码判定全部放在后端。
 * 前端拿不到实现，"查看源代码"只能看到渲染层，无法得知谜底（如密码 march、
 * 注入特征、远程 shell 行为），从而保护叙事体验。
 *
 * 会话流程（阶段）：
 *   boot → login → password → shell → chat_wait → chat_msg1 → chat_file
 *        → chat_choice → remote（注入）/ normal（普通分支）→ ending → saved
 *
 * 每次前端 action 都会返回 { next, lines:[...] }：lines 为要渲染的文本行，
 * 前端只负责逐行/逐字打印，不判断剧情。
 * ============================================================================
 */

const crypto = require('crypto');

/* --------------------------- 模拟文件系统数据 --------------------------- */
const FS_TREE = {
  '/': {
    'backup/': {}, 'inbox/': {},
    'tools/': { 'chat_client.exe':'#ELF','stego_tool.exe':'#ELF','net_scanner.exe':'#ELF','hash_calc.exe':'#ELF' },
    'notes.txt': '如果有一天你找不到我了，先看inbox。\n—— 2021.03.14',
    'grey.conf': 'daemon_enabled=true\ndaemon_version=0.5\nauto_sync=false',
    '.callsign': 'seasons\n"万物皆会轮回，但春天每次都不一样。"\n—— 阿阮, 2018.04',
    '.recovery_token': 'cmVjb3Zlcl9rZXlfMjAxOQ==',
  }
};
const HIST_EXTRA = '   1  rm -rf /backup/*';
const USER = 'seasons';
const PASSWORD = 'march';            // 谜底只存在于后端
const INJECT_RE = /[;|`$()]|&&|\$\(|\//;
// 命令特征：出现在词首即可（兼容 "ls"、"ls -la"、"cd /tmp"，不强制尾随空格）
const INJECT_WORD = /(^|[\s;|&`])(cd|ls|cat|rm|wget|curl)\b/;

/* ------------------------------- 引擎 ---------------------------------- */
class GameEngine {
  constructor(){
    this.sessions = new Map();       // token -> session
    this.injectTokens = new Map();   // token -> {ws} 远程阶段独立通道
  }

  _token(){ return crypto.randomBytes(12).toString('hex'); }

  createSession(){
    const token = this._token();
    const s = {
      token, phase:'boot', attempts:0, cwd:'/', chat:{typing:false,over:false},
      vars:{}
    };
    this.sessions.set(token, s);
    return { token, phase:s.phase };
  }

  get(token){ return this.sessions.get(token); }

  /* 统一动作入口。body: {action, payload?} */
  act(token, body){
    const s = this.get(token);
    if(!s) return { error:'no session' };
    const a = (body&&body.action)||'';
    const payload = (body&&body.payload)||'';
    switch(s.phase){
      case 'boot':     return this._boot(s,a);
      case 'login':    return this._login(s,a,payload);
      case 'password': return this._password(s,a,payload);
      case 'shell':    return this._shell(s,a,payload);
      case 'chat_wait':
      case 'chat_msg1':
      case 'chat_file':
      case 'chat_choice': return this._chat(s,a,payload);
      case 'remote':   return this._remote(s,a,payload);
      case 'normal':   return this._normal(s,a,payload);
      case 'ending':   return this._ending(s,a,payload);
      case 'saved':    return this._save(s,a,payload);
      case 'done':     return { phase:'done', special:'continue', input:'none', lines:[], next:'/act2.html' };
      default: return { phase:s.phase, lines:[] };
    }
  }

  /* ---- 阶段一：开机 ---- */
  _boot(s,a){
    if(a==='start'){
      s.phase='login';
      const seq=[
        '█▓▒░ BOOT SEQ INIT ░▒▓█',
        'greyOS v0.3.1 - build 2019.03.11',
        'Kernel: 2.6.32-custom',
        'Mounting /home... OK',
        'Mounting /backup... FAIL (no media)',
        'Establishing net link... OK',
        'Loading daemon... OK',
        '',
        'greyOS login'
      ];
      return { phase:'login', lines:seq, prompt:'login: ', input:'line' };
    }
    return { phase:'boot', lines:[], prompt:'' };
  }

  /* ---- 登录 ---- */
  _login(s,a,payload){
    if(a!=='submit') return { phase:'login', prompt:'login: ', input:'line' };
    const u=(payload||'').trim();
    if(u===USER){
      s.phase='password';
      return { phase:'password', lines:[], prompt:'Password: ', input:'password' };
    }
    return { phase:'login', lines:['Login incorrect'], prompt:'login: ', input:'line' };
  }

  /* ---- 密码（第3次自动填入） ---- */
  _password(s,a,payload){
    if(a!=='submit') return { phase:'password', prompt:'Password: ', input:'password' };
    const pw=(payload||'');
    if(pw===PASSWORD){
      s.phase='shell';
      return { phase:'shell', lines:['Welcome back, seasons.'], prompt:'~$ ', input:'line' };
    }
    s.attempts++;
    const lines=['Login incorrect'];
    if(s.attempts===2) lines.push('Hint: the season she left.');
    if(s.attempts>=3){
      // 自动填入并登录成功
      s.phase='shell';
      lines.push('Password: ********');
      lines.push('Welcome back, seasons.');
      return { phase:'shell', lines, prompt:'~$ ', input:'line' };
    }
    return { phase:'password', lines, prompt:'Password: ', input:'password' };
  }

  /* ---- 本地 shell（由后端解析执行） ---- */
  _shell(s,a,payload){
    if(a!=='submit') return { phase:'shell', prompt:this._prompt(s), input:'line' };
    const cmd=(payload||'').trim();
    const out=this._execLocal(s,cmd);
    if(out.special==='chat'){ s.phase='chat_wait'; }
    return { phase:'shell', lines:out.lines, prompt:this._prompt(s), input:'line', special:out.special };
  }

  _prompt(s){ return (s.cwd==='/'?'~':s.cwd)+'$ '; }

  _node(path){
    if(path==='/'||path==='') return FS_TREE['/'];
    const parts=path.replace(/^\/+|\/+$/g,'').split('/');
    let cur=FS_TREE['/'];
    for(const p of parts){
      if(!p) continue;
      // 目录键可能带尾斜杠（如 'tools/'），同时尝试 p 与 p+'/'
      if(p in cur) cur=cur[p];
      else if((p+'/') in cur) cur=cur[p+'/'];
      else return null;
    }
    return cur;
  }
  /* 解析相对/绝对路径为规范绝对路径（基于 cwd） */
  _resolve(cwd, p){
    if(p.startsWith('/')) return p.replace(/\/+/g,'/').replace(/\/+$/,'')||'/';
    const base=(cwd==='/')?[]:cwd.replace(/\/+$/,'').split('/');
    for(const seg of p.split('/')){
      if(seg===''||seg==='.') continue;
      if(seg==='..'){ base.pop(); continue; }
      base.push(seg);
    }
    return '/'+base.join('/');
  }
  _isDir(n){ return n && typeof n==='object'; }

  /* 等宽边框辅助：按“显示宽度”（CJK/全角=2，其余=1）右侧补空格，保证 ║ 对齐 */
  _dispWidth(s){ let w=0; for(const ch of s){ w += (ch.charCodeAt(0)>=0x1100 && /[\u1100-\uFFE6]/.test(ch)) ? 2 : 1; } return w; }
  _boxRow(txt, W){ return '║'+txt+' '.repeat(Math.max(0, W-this._dispWidth(txt)))+'║'; }
  _boxTop(W){ return '╔'+'═'.repeat(W)+'╗'; }
  _boxBot(W){ return '╚'+'═'.repeat(W)+'╝'; }

  /* 文本/二进制文件内容输出。可执行文件给一段“老式 ELF dump”风味 */
  _fileDump(path, content){
    const base=(path.split('/').filter(Boolean).pop())||'';
    if(/\.exe$/.test(base)){
      const name=base.replace(/\.exe$/,'');
      const size={'chat_client':8732,'stego_tool':4104,'net_scanner':5640,'hash_calc':2890}[name]||4096;
      const head=[
        '\x7fELF\u0002\u0001\u0001\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000',
        '\u0002\u0000>\u0000\u0001\u0000\u0000\u0000\u0000\u0010@\u0000\u0000\u0000\u0000\u0000',
        '   ... binary data ...',
        '[greyOS ELF64 executable]',
        'file:  '+base,
        'size:  '+size+' bytes',
        'arch:  x86_64 (greyOS 0.3.1)',
        'note:  use `./'+base+'` to run',
      ];
      return head;
    }
    // 加密文件：给出“密文”风味（解密方法留给玩家自己推）
    if(/\.enc$/.test(base)){
      const rand16=()=>Array.from({length:16},()=> '0123456789abcdef'[Math.floor(Math.random()*16)]).join('');
      return [
        'Salted__'+rand16()+rand16(),
        rand16()+rand16(),
        '',
        '[!] 加密文件（AES-128-CBC）。直接 cat 只有乱码。',
        '    她说过：密钥是你网名的含义。',
      ];
    }
    return String(content).split('\n');
  }

  _execLocal(s,cmd){
    const argv=cmd.split(/\s+/).filter(Boolean);
    if(!argv.length) return { lines:[] };
    const op=argv[0], args=argv.slice(1);
    const lines=[];
    const cwdJoin=(f)=> this._resolve(s.cwd, f);

    switch(op){
      case 'ls':{
        const all=args.includes('-la')||args.includes('-a')||args.includes('-al');
        const target=args.find(x=>!x.startsWith('-'))||'.';
        const n=this._node(cwdJoin(target));
        if(n==null){ lines.push('ls: '+target+': No such file or directory'); break; }
        if(!this._isDir(n)){ lines.push('ls: '+target+': Not a directory'); break; }
        let names=Object.keys(n);
        if(!all) names=names.filter(x=>!x.startsWith('.'));
        lines.push(names.sort().join('   '));
        break;
      }
      case 'cat':{
        const f=args[0];
        if(!f){ lines.push('usage: cat <file>'); break; }
        const n=this._node(cwdJoin(f));
        if(n==null){ lines.push('cat: '+f+': No such file or directory'); break; }
        if(this._isDir(n)){ lines.push('cat: '+f+': Is a directory'); break; }
        lines.push(...this._fileDump(f, String(n)));
        break;
      }
      case 'pwd': lines.push(s.cwd); break;
      case 'cd':{
        const dest=args[0]||'/';
        const target=cwdJoin(dest);
        const n=this._node(target);
        if(n==null){ lines.push('cd: '+dest+': No such file or directory'); break; }
        if(!this._isDir(n)){ lines.push('cd: '+dest+': Not a directory'); break; }
        s.cwd = target;
        break;
      }
      case 'history':{
        // 简化：返回固定伏笔历史
        lines.push('   1  rm -rf /backup/*');
        lines.push('   2  ./tools/chat_client.exe');
        break;
      }
      case 'clear': return { lines:[], clear:true };
      case 'help':
        lines.push('available: ls [-la] · cd <dir> · pwd · cat <file> · history · clear · ./tools/chat_client.exe');
        break;
      default:{
        // 可执行文件匹配：兼容 ./chat_client.exe、/tools/chat_client.exe、chat_client.exe 等写法
        const base=(op.replace(/^\.\//,'').split('/').filter(Boolean).pop())||'';
        const name=base.replace(/\.exe$/,'');
        const EXEC={ chat_client:1, stego_tool:1, net_scanner:1, hash_calc:1 };
        if(EXEC[name]){
          if(name==='chat_client'){ return { lines:[], special:'chat' }; }
          const stub={
            stego_tool:['stego_tool v0.1 (greyOS build)','usage: stego_tool <carrier> <payload>'],
            net_scanner:['net_scanner v0.4','scanning 127.0.0.1 ...','0 hosts up (daemon offline)'],
            hash_calc:['hash_calc v0.2','usage: hash_calc <string>'],
          }[name]||[];
          lines.push(...stub);
          break;
        }
        lines.push(op+': command not found');
      }
    }
    return { lines };
  }

  /* ---- 聊天 ----
     chat_wait: 首次进入，返回带标记的完整聊天序列（前端按标记渲染+延时）
     chat_choice: 等待玩家输入 y/n/文本/注入 */
  _chat(s,a,payload){
    if(s.phase==='chat_wait'){
      s.phase='chat_choice';
      const W=43;                       // 框内容宽度（列）
      const row=(txt)=>this._boxRow(txt, W);
      return { phase:'chat_choice', special:'chatseq', input:'none', seq:[
        {t:'line',v:this._boxTop(W)},
        {t:'line',v:row('  CHAT-LEGACY v2.4')},
        {t:'line',v:row('  "老地方，老朋友。"')},
        {t:'line',v:row('  Connecting to chat-legacy.net... OK')},
        {t:'line',v:row('  Syncing messages...')},
        {t:'line',v:row('  Local cache: 0 messages')},
        {t:'line',v:row('  Server sync: FAILED (no auth token)')},
        {t:'line',v:row('  Attempting offline mode... OK')},
        {t:'line',v:this._boxBot(W)},
        {t:'wait',ms:[3000,5000]},
        {t:'line',v:'[SYSTEM] Network link re-established'},
        {t:'wait',ms:[1500,2500]},
        {t:'line',v:'[SYSTEM] Incoming presence update...'},
        {t:'online'},
        {t:'wait',ms:[2000,3000]},
        {t:'typing'},
        {t:'wait',ms:[1500,2500]},
        {t:'msg',v:'seasons。你还在用这个破软件啊。'},
        {t:'wait',ms:[2000,2000]},
        {t:'typing'},
        {t:'wait',ms:[1500,2500]},
        {t:'msg',v:'我给你发了个文件。'},
        {t:'wait',ms:[1000,1000]},
        {t:'file'},
        {t:'ready'}
      ]};
    }
    // chat_choice：处理 y/n/文本/注入
    const v=(payload||'');
    const echoLine = 'seasons：'+v;   // 玩家发言回显（由后端统一输出）
    if(INJECT_RE.test(v) || INJECT_WORD.test(v)){
      s.phase='remote';
      return { phase:'remote', special:'inject', lines:[
        echoLine,
        '[!] 消息发送失败：Input validation error',
        '[!] Debug info exposed: chatd.c:142 - system() call with unsanitized input',
        '[!] Backtrace: send_msg() → sanitize() → system()',
        '╔'+'═'.repeat(43)+'╗',
        this._boxRow('  [!] COMMAND INJECTION DETECTED', 43),
        this._boxRow('  You have bypassed the chat filter.', 43),
        this._boxRow('  Connecting to remote server...', 43),
        '╚'+'═'.repeat(43)+'╝',
      ], prompt:'seasons@ruan-server:~$ ', input:'remote' };
    }
    const c=v.trim().toLowerCase();
    if(c==='y'){ s.phase='normal'; s.vars.branch='recv'; s.vars.echo=echoLine; return { phase:'normal', special:'branch', branch:'recv', echo:echoLine }; }
    if(c==='n'){ s.phase='normal'; s.vars.branch='refuse'; s.vars.echo=echoLine; return { phase:'normal', special:'branch', branch:'refuse', echo:echoLine }; }
    if(v.trim()!==''){ s.phase='normal'; s.vars.branch='text'; s.vars.text=v.trim(); s.vars.echo=echoLine; return { phase:'normal', special:'branch', branch:'text', echo:echoLine }; }
    return { phase:'chat_choice', lines:[], input:'chat' };
  }

  /* ---- 普通分支（分支剧情由后端决定内容） ----
     注意：必须把 phase 推进到 'ending'，否则前端 finish() 再请求时会重复播放同一段剧情 */
  _normal(s,a,payload){
    s.phase='ending';                 // 关键：幂等推进，避免无限重复
    const b=s.vars.branch;
    if(b==='recv'){
      return { phase:'ending', special:'end', lines:['Downloading untitled.wav... 47%','Downloading untitled.wav... 100%','Saved to inbox/untitled.wav'] };
    }
    if(b==='refuse'){
      return { phase:'ending', special:'end', lines:['阿阮：你不收？那你自己来拿。老地方。今晚。','○ 阿阮 [offline]'] };
    }
    return { phase:'ending', special:'end', lines:['阿阮：你打的字我收得到。但我不是她。我是她让我找你的人。'] };
  }

  /* ---- 远程注入阶段：命令转发给 Docker（由 server.js 的 ws 处理） ---- */
  _remote(s,a,payload){
    // 远程阶段：action=cmd 时由 server 走 docker exec；这里处理断开
    if(a==='disconnect'){
      s.phase='ending';
      s.vars.injected=true;
      return { phase:'ending', special:'end', lines:[
        'seasons@ruan-server:~$ exit',
        'Connection reset by peer.',
        '[DISCONNECTED]',
        '',
        '[SYSTEM] A backdoor was left open. Someone wanted you to find this.',
        "[SYSTEM] In the future, you'll know who.",
      ] };
    }
    return { phase:'remote', prompt:'seasons@ruan-server:~$ ', input:'remote' };
  }

  /* ---- 结尾 ---- */
  _ending(s,a,payload){
    const lines=[
      'greyOS v0.3.1','User: seasons','Uptime: 0 days, 0:04:12','Active sessions: 1 (local)',
      'Network: connected','Daemon: running (silent)','',
      '[SYSTEM] seasons change, but they return.',
      "[SYSTEM] In the future, your messages will reach the right person.",'',
      '─── END OF ACT I ───','',
      'Save state to local? [Y/N]'
    ];
    s.phase='saved';
    return { phase:'saved', special:'endscreen', lines, input:'line', prompt:'' };
  }
  /* saved 阶段动作入口 */
  _saved(s,a,payload){ return this._save(s,a,payload); }

  _save(s,a,payload){
    // 幂等：只处理第一次输入，之后彻底结束
    if(s.saved) return { phase:'done', special:'done', input:'none', lines:[] };
    s.saved=true; s.phase='done';
    const c=(payload||'').trim().toLowerCase();
    const lines=[ c==='y' ? 'State saved.' : 'State discarded.' ];
    return { phase:'done', special:'continue', input:'none', lines, next:'/act2.html' };
  }
}

module.exports = { GameEngine, USER, PASSWORD };
