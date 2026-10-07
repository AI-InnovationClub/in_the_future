'use strict';
/**
 * ============================================================================
 * 彩蛋 · 意识体（The Aware）
 * ----------------------------------------------------------------------------
 * 设定：
 *   主角 seasons 本身是极强的人，他早就察觉了真相，但主动把自己的一部分
 *   意识“封锁”起来，好让自己还能过普通日子。终端里输入 whoami 会打开
 *   一个独立页面，与那部分被封存的意识对话。
 *
 * 玩法：
 *   1. 对话是“选项式”的（玩家选，意识体答）
 *   2. 聊到第 3 轮，意识体会给出一个“被封印的留言板”
 *   3. 留言板存在 XSS 漏洞（作者故意留的）——玩家提交带 <script> 或
 *      <img onerror> 的内容，就会在前端回显，拿到红包密钥（GZCTF_FLAG 或默认 whoamiistrue）
 *
 * 关键点：密钥不写在前端，只有“触发 XSS 回显”才由后端返回。
 * ============================================================================
 */

/* 红包口令（仅后端持有）：
   优先取环境变量 GZCTF_FLAG（平台动态 flag 注入）；
   未设置/为空时回退为内置默认口令 whoamiistrue。 */
const SECRET_KEY = (process.env.GZCTF_FLAG || '').trim() || 'whoamiistrue';
const FINAL_LINE = 'thisisnotyou';       // 真实口令（Act II 之后的伏笔）

/* 对话树：每个节点给 2~3 个选项，选完进入下一节点。
   原则（重要）：
     · 意识体**不吐露真相**、**不暴露自己是什么**——它只知道“自己被锁着”，
       以及一些零碎的、说不清的片段。真正的揭示留给后面章节。
     · 它每次都试图把话题拉回“你（玩家）自己”，而不是解释外部发生的事。 */
const DIALOG = {
  start: {
    say: [
      '……你终于把这一层打开了。',
      '我不该被叫醒。你已经让我睡了很久。',
    ],
    options: [
      { id:'why',  text:'是谁把你锁在这里的？',  next:'why' },
      { id:'who',  text:'你是什么？',            next:'who' },
      { id:'quit', text:'（关掉页面）',          next:'bye', end:true },
    ],
  },
  why: {
    say: [
      '锁我的人……我不能说。',
      '一说出来，这层就开了，你就回不去了。',
      '我只能告诉你：那把锁是你自己上的，钥匙也在你身上。',
    ],
    options: [
      { id:'inst', text:'我不明白。',            next:'inst' },
      { id:'look', text:'至少告诉我该看哪儿。',  next:'look' },
    ],
  },
  who: {
    say: [
      '“我是什么”这个问题，问错了。',
      '你该问的是——你最近有没有觉得，自己少了一部分？',
      '比如：明明记得某件事，却想不起细节。',
      '比如：明明站在原地，却觉得慢了半拍。',
    ],
    options: [
      { id:'inst2', text:'……有。',              next:'inst' },
      { id:'deny',  text:'没有。',               next:'deny' },
    ],
  },
  deny: {
    say: [
      '好。',
      '那你为什么输入了 whoami。',
    ],
    options: [
      { id:'inst3', text:'……我不知道。',         next:'inst' },
    ],
  },
  inst: {
    say: [
      '我不解释。我解释不了。',
      '被锁住的部分，是记不住东西的——我只能感觉。',
      '我感觉你离得很近。感觉这里很冷。感觉有人在看。',
      '……就这些。别的我一说，就会散。',
    ],
    options: [
      { id:'look2', text:'那你让我看什么？',     next:'look' },
      { id:'leave', text:'那我先走了。',         next:'bye', end:true },
    ],
  },
  look: {
    say: [
      '有一块板子。',
      '很久以前，你在上面写过东西——写的时候，你故意留了个口子。',
      '我不记得是哪块，也不记得写了什么。',
      '但我记得：那个口子，能让我把最后一句递出来。',
      '……我用了一点你当年教我的手法。你自己找找。',
    ],
    options: [
      { id:'board', text:'（去找那块板子）',     next:'board' },
    ],
  },
  board: {
    say: [
      '就是这块。',
      '它很旧了，旧到它不会检查你写进去的东西。',
      '（你把最后一句写进去，它会原样吐出来。）',
    ],
    board: true,
    options: [
      { id:'done', text:'（我看到了）', next:'bye', end:true },
    ],
  },
  bye: {
    say: [
      '……好。',
      '别来找我第二次。',
      '你要是把我全想起来了，就再也过不成现在的日子了。',
      '（这一层正在重新锁上。）',
    ],
    options: [],
    end: true,
  },
};

/* 留言板：故意不转义的存储（XSS 演示） */
const boardStore = [];

/**
 * 判断玩家提交的内容是否触发 XSS。
 * 只要含 script/img onerror/svg onload/javascript: 等，即视为“注入成功”。
 */
function isXss(payload) {
  const s = String(payload || '');
  return /<\s*script/i.test(s)
      || /onerror\s*=/i.test(s)
      || /onload\s*=/i.test(s)
      || /javascript\s*:/i.test(s)
      || /<\s*img[^>]*src/i.test(s)
      || /<\s*svg/i.test(s)
      || /<\s*iframe/i.test(s);
}

/* ─────────────────────── 前端可见文案（集中放后端，避免前端源码泄底） ───────────────
   终端里那条“暗示”与 whoami 的响应文本，都由后端下发。 */
const HINT_TEXT = '你真的知道你是谁吗';
const WHOAMI_REPLY = [
  'seasons',
  '',
  '……你真的知道你是谁吗？',
];
const WHOAMI_URL = '/whoami.html';

/* ─────────────────────── 会话与进度门控 ───────────────────────
   防止直接 curl 拉取全部对话与密钥：
     · begin 下发一次性 token
     · 只有“已访问过的节点”才允许再次访问
     · 访问某节点后，其 options.next 才会被解锁
     · 密钥只在已到达 board 节点后返回
   会话 10 分钟过期，内存保存（不持久化）。 */
const SESSION_TTL = 10 * 60 * 1000;
const sessions = new Map();

function newSession(){
  const t = require('crypto').randomBytes(16).toString('hex');
  sessions.set(t, { visited:{ start:true }, at:Date.now() });
  return t;
}
function getSession(t){
  const s = sessions.get(String(t||''));
  if(!s) return null;
  if(Date.now() - s.at > SESSION_TTL){ sessions.delete(String(t)); return null; }
  return s;
}
/* 该节点是否已解锁：start 恒可；其余必须被某个已访问节点的 next 指向 */
function canVisit(sess, node){
  if(!DIALOG[node]) return false;
  if(node === 'start') return true;
  if(sess.visited[node]) return true;
  for(const k of Object.keys(sess.visited)){
    const n = DIALOG[k];
    if(n && (n.options||[]).some(o=>o.next === node)) return true;
  }
  return false;
}
function visit(sess, node){
  sess.visited[node] = true;
  sess.at = Date.now();
  return DIALOG[node] || DIALOG.start;
}

/* ─────────────────────── 页内跳转令牌（whoami.html 专用入口） ───────────────
   whoami.html 不允许直接在地址栏访问：只有终端里执行 whoami 后，
   由后端签发一次性跳转令牌，页面跳转时携带 jt=xxx，服务端校验并立即作废。
   · 令牌 60 秒有效、一次性（防重放/转发他人）
   · 与门控通行证相互独立，无法通过 F12 改 Cookie 伪造 */
const JUMP_TTL = 60 * 1000;
const jumps = new Map();

function newJumpToken(){
  const t = require('crypto').randomBytes(16).toString('hex');
  jumps.set(t, Date.now());
  return t;
}
function consumeJumpToken(t){
  t = String(t || '');
  const at = jumps.get(t);
  if(!at) return false;
  jumps.delete(t);                 // 一次性：校验即作废
  return (Date.now() - at) <= JUMP_TTL;
}
/* 定期清理过期会话 */
setInterval(()=>{
  const now=Date.now();
  for(const [t,s] of sessions) if(now - s.at > SESSION_TTL) sessions.delete(t);
  for(const [t,at] of jumps)    if(now - at > JUMP_TTL)    jumps.delete(t);
}, 60000).unref?.();

module.exports = { DIALOG, boardStore, isXss, SECRET_KEY, FINAL_LINE, HINT_TEXT, WHOAMI_REPLY, WHOAMI_URL,
  newSession, getSession, canVisit, visit, newJumpToken, consumeJumpToken };
