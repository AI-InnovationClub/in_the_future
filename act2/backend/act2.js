'use strict';
/**
 * ============================================================================
 * 《in the future》 Act II "the lost" —— 游戏引擎（后端独占）
 * ----------------------------------------------------------------------------
 * 核心玩法：论坛浏览 + 图片分析（轻度信息收集）
 * 叙事基调：日常中的异常渗透，从好奇到不安，无 jump scare
 *
 * 设计约束（与设定一致）：
 *   · 不出现“时间线/裂缝/装置”等术语，异常一律归因于“图片失真/监控故障”
 *   · afterfuture 的消失轻描淡写
 *   · GUARDIAN 对话简短、神秘、不解释
 *   · 所有交互都有反馈（含失败操作，如私信按钮不可点）
 *
 * 前端只拿到渲染数据（帖子内容、分析文本行），拿不到完整剧情判断逻辑。
 * ============================================================================
 */

/* ─────────────────────── 论坛数据（后端独占） ─────────────────────── */

const BOARDS = [
  { id:'lost',    name:'失物招领',   posts:12 },
  { id:'job',     name:'兼职信息',   posts:31 },
  { id:'tech',    name:'技术宅',     posts:87 },
  { id:'chat',    name:'灌水区',     posts:214 },
  { id:'study',   name:'学习交流',   posts:46 },
];

/* 各版块帖子（真实校园论坛的日常感；tech 里含目标帖 104） */
const BOARD_POSTS = {
  lost: [
    { id:201, title:'[已找到] 在三教 305 捡到一个黑色水杯', author:'小晏', date:'2020-03-02', views:41,
      body:'杯子上有个很小的贴纸，失主看到了私信我。', replies:[
        { f:1, a:'路人甲', d:'2020-03-02 19:20', t:'帮顶，好人一生平安' },
        { f:2, a:'匿名',   d:'2020-03-03 08:11', t:'是不是有划痕的那个？我室友丢过' },
      ]},
    { id:202, title:'[求助] 饭卡丢了，卡号 8xxx231', author:'路人乙', date:'2020-03-08', views:23,
      body:'在食堂二楼打饭的时候还在，回宿舍就没了。', replies:[
        { f:1, a:'老周', d:'2020-03-08 21:40', t:'去失物招领处问问，那儿堆了一箱' },
      ]},
    { id:203, title:'[已找到] 图书馆三楼捡到一副耳机', author:'陈默', date:'2020-03-11', views:17,
      body:'白色，线有点旧。已交到图书馆前台。', replies:[] },
    { id:204, title:'[注意] 体育馆西侧走廊最近别走', author:'匿名', date:'2020-03-13', views:9,
      body:'那边在修监控，地上有电线。', replies:[
        { f:1, a:'路人丙', d:'2020-03-13 22:05', t:'收到，谢谢提醒' },
      ]},
  ],
  job: [
    { id:301, title:'[招聘] 图书馆整理图书，15元/小时', author:'学生会', date:'2020-02-25', views:187,
      body:'每周三、周五下午，共需 4 人，联系学生会办公室。', replies:[
        { f:1, a:'路人甲', d:'2020-02-25 16:30', t:'还招人吗' },
        { f:2, a:'学生会', d:'2020-02-25 17:02', t:'还差 2 个，尽快来' },
      ]},
    { id:302, title:'[兼职] 周末家教，初中数学', author:'路人乙', date:'2020-03-01', views:96,
      body:'家长要求有耐心，最好是师范专业。', replies:[] },
    { id:303, title:'[实习] 某校实验室招数据标注（线上）', author:'afterfuture', date:'2020-03-05', views:63,
      body:'按条计费，多劳多得。详情群里说。', replies:[
        { f:1, a:'小晏', d:'2020-03-05 20:15', t:'已加群，谢谢' },
      ]},
    { id:304, title:'[提醒] 有人在兼职群里发刷单，别信', author:'陈默', date:'2020-03-09', views:44,
      body:'已经有人被骗了 200。', replies:[
        { f:1, a:'老周', d:'2020-03-09 13:22', t:'顶，删了吧' },
      ]},
  ],
  tech: [
    { id:101, title:'[分享] 自己搭的CTF平台，欢迎来玩', author:'afterfuture', date:'2019-11-02', views:1024,
      body:'校内网可访问，题目不难，主要想找几个一起玩的。', replies:[
        { f:1, a:'路人甲', d:'2019-11-02 22:10', t:'大佬，第一题就卡住了' },
        { f:2, a:'小晏',   d:'2019-11-03 09:40', t:'好玩！web 题出得挺有意思' },
      ]},
    { id:102, title:'[技术] 关于 CHAT-LEGACY 的协议分析', author:'afterfuture', date:'2020-01-08', views:336,
      body:'抓包看了一下，这个老软件的通信全程明文，而且消息可以直接构造。挺危险的。', replies:[
        { f:1, a:'陈默', d:'2020-01-08 21:00', t:'这软件还有人用？' },
        { f:2, a:'afterfuture', d:'2020-01-08 21:12', t:'有。而且不少。' },
      ]},
    { id:103, title:'[求助] 校园网老是掉线，有人一样吗', author:'老周', date:'2020-02-27', views:58,
      body:'晚上 11 点之后尤其严重。', replies:[
        { f:1, a:'路人乙', d:'2020-02-27 23:31', t:'一样，我以为是路由器' },
      ]},
    { id:104, title:'[转] 有人能看出这张图哪里不对吗', author:'afterfuture', date:'2020-03-14', views:127, type:'target',
      body:'随手截的监控，感觉有点不对劲。', replies:null },
    { id:105, title:'[灌水] 体育馆什么时候翻修啊', author:'陈默', date:'2020-03-18', views:23,
      body:'地板都快翘起来了。', replies:[
        { f:1, a:'小晏', d:'2020-03-18 15:12', t:'说是暑假，结果一直拖' },
      ]},
  ],
  chat: [
    { id:401, title:'[日常] 今天食堂三楼的糖醋排骨绝了', author:'路人甲', date:'2020-03-12', views:88,
      body:'不知道是不是换厨师了，比上学期好吃太多。', replies:[
        { f:1, a:'小晏',   d:'2020-03-12 12:30', t:'几点去的？我去的时候卖完了' },
        { f:2, a:'路人甲', d:'2020-03-12 12:41', t:'11:40，赶在放学前' },
        { f:3, a:'老周',   d:'2020-03-12 13:02', t:'你们这群干饭人哈哈' },
        { f:4, a:'陈默',   d:'2020-03-12 18:20', t:'明天去试试' },
      ]},
    { id:402, title:'[吐槽] 四教的电梯又坏了', author:'路人乙', date:'2020-03-12', views:52,
      body:'爬了六楼，腿废了。', replies:[
        { f:1, a:'小晏', d:'2020-03-12 16:55', t:'上周就坏过一次吧' },
        { f:2, a:'路人乙', d:'2020-03-12 17:01', t:'是啊，修了两天又坏' },
      ]},
    { id:403, title:'[求助] 有没有一起跑步的，操场晚上七点', author:'小晏', date:'2020-03-13', views:31,
      body:'一个人容易放弃，找个搭子。', replies:[
        { f:1, a:'路人丙', d:'2020-03-13 19:10', t:'我我我，但我跑得慢' },
        { f:2, a:'小晏',   d:'2020-03-13 19:12', t:'没事，慢才要人陪' },
        { f:3, a:'老周',   d:'2020-03-13 20:30', t:'算我一个，但我最多三圈' },
      ]},
    { id:404, title:'[闲聊] 有没有人也觉得最近晚上的操场有点怪', author:'匿名', date:'2020-03-14', views:40,
      body:'说不上来，就是看看手表，感觉时间过得不太对。可能是我熬夜熬多了。', replies:[
        { f:1, a:'路人甲', d:'2020-03-14 23:50', t:'熬夜熬的吧，早点睡' },
        { f:2, a:'匿名',   d:'2020-03-15 00:02', t:'可能吧。当我没说。' },
      ]},
    { id:405, title:'[灌水] 周末有人去市里看电影吗', author:'陈默', date:'2020-03-15', views:26,
      body:'新上的那部，评价还不错。', replies:[
        { f:1, a:'小晏', d:'2020-03-15 10:20', t:'几点场？' },
      ]},
    { id:406, title:'[求助] 谁有三教的课表，发我一份', author:'路人丙', date:'2020-03-16', views:19,
      body:'教务处网站打不开。', replies:[] },
  ],
  study: [
    { id:501, title:'[资料] 高数期末复习提纲（整理版）', author:'小晏', date:'2020-01-05', views:212,
      body:'从老师的 PPT 里抽的，重点都标出来了。', replies:[
        { f:1, a:'路人甲', d:'2020-01-05 21:00', t:'感谢！' },
        { f:2, a:'路人乙', d:'2020-01-06 08:30', t:'救命的资料' },
      ]},
    { id:502, title:'[求助] 有没有推荐的网络安全入门课', author:'路人丙', date:'2020-03-04', views:37,
      body:'老师讲得太快了，跟不上。想自己先补一补基础。', replies:[
        { f:1, a:'陈默', d:'2020-03-04 19:40',
          t:'B站搜凌曦安全，讲得很细',
          link:{ text:'凌曦安全 · B站主页', url:'https://space.bilibili.com/66074656?spm_id_from=333.337.0.0' } },
        { f:2, a:'路人丙', d:'2020-03-04 20:02', t:'谢谢，我去看看' },
      ]},
    { id:503, title:'[讨论] 晚上图书馆四楼能不能小声一点', author:'匿名', date:'2020-03-10', views:28,
      body:'有人在里面打电话，真的很吵。', replies:[
        { f:1, a:'small晏', d:'2020-03-10 20:12', t:'同感' },
      ]},
  ],
};

/* 让 TECH_POSTS 指向同一份数据，避免两处不一致 */
const TECH_POSTS = BOARD_POSTS.tech;

// 目标帖的回复楼层（含两处“已删除”）
const TARGET_REPLIES = [
  { floor:1, author:'路人甲',   date:'2020-03-14 21:02', text:'看不出来，就普通监控截图啊', deleted:false },
  { floor:2, author:'小晏',     date:'2020-03-14 21:30', text:'左数第三个窗户那边是不是有东西', deleted:false },
  { floor:3, author:'路人乙',   date:'2020-03-14 22:11', text:'别吓我，我还要走这条走廊', deleted:false },
  { floor:4, author:'老周',     date:'2020-03-14 22:40', text:'放大看确实有点糊，应该是镜头脏了', deleted:false },
  { floor:5, author:'匿名',     date:'2020-03-14 23:05', text:'（该用户已注销）', deleted:false },
  { floor:6, author:'路人丙',   date:'2020-03-14 23:47', text:'@afterfuture 你自己拍的？', deleted:false },
  { floor:7, author:'afterfuture', date:'2020-03-15 00:04', text:'不是，体育馆西侧走廊的监控，我截了一张', deleted:false },
  { floor:8, author:'afterfuture', date:'2020-03-15 00:08',
    text:'我放大看了。那个走廊尽头的东西——不是人。它的影子方向不对。而且它的脸——',
    deleted:true, raw:'我放大看了。那个走廊尽头的东西——不是人。它的影子方向不对。而且它的脸——' },
  { floor:9, author:'afterfuture', date:'2020-03-15 00:12',
    text:'没事了。我看错了。大家散了吧。',
    deleted:true, raw:'没事了。我看错了。大家散了吧。' },
  { floor:10, author:'路人甲', date:'2020-03-16 09:12', text:'楼层怎么少了？', deleted:false },
];

// afterfuture 的个人主页
const AFTERFUTURE_PROFILE = {
  name:'afterfuture',
  level:'Lv.9 技术宅',
  reg:'2016-09-01',
  lastLogin:'2020-06-21',
  signature:'while(true){ wait(); }',
  posts:[
    '[转] 有人能看出这张图哪里不对吗',
    '[分享] 自己搭的CTF平台',
    '[技术] 关于CHAT-LEGACY的协议分析',
  ],
  dmEnabled:false,   // 私信按钮灰色不可点
};

/* 图片分析输出（终端逐行） */
const ANALYZE_LINES = [
  '[深度分析启动]',
  '读取 afterfuture_post_img.jpg ……',
  '──────────────────────────────────────',
  '层分离结果：正常监控画面 / 异常实体×1',
  '',
  '实体 #1：',
  '  位置：走廊中间（画面 x≈51%, y≈51%）',
  '  形态：人形（估算身高 158cm）',
  '  不透明度：11%（极淡）',
  '  边缘重影层数：3 层（递减）',
  '  面部检测：失败（区域空白）',
  '  相位偏移估算：+0.78 秒',
  '',
  '环境异常：',
  '  西侧窗玻璃反光里的走廊，方向是反的；',
  '  据此推算，画面里的影子本该朝东。',
  '  频闪检测：47.3Hz（异常 / 正常 50Hz）',
  '',
  '匹配数据库：Phase-Lost（残影）— 置信度 89%',
  '──────────────────────────────────────',
];

/* GUARDIAN 台词（简短、神秘、不解释） */
const GUARDIAN_LINES = {
  first:  ['你看到了。', '那是她走进去的时候。有人在看。'],
  see:    ['别放大看。', '你看得越清楚，它就越知道你在这里。'],
  after:  ['它不追人。', '它只是……记得活着是什么感觉。'],
  end:    ['又一个。', '循环又开始了一轮。'],
};

/* ─────────────────────── 页面泄露信息嗅探（后端独占规则） ───────────────────────
   玩家浏览论坛时，灰机自动扫描页面里的“泄露内容”（DOM 注释、删除楼层缓存、
   头像 EXIF、在线列表等），逐条报出并给出分析。规则与文案都在后端，
   前端只拿到要打印的行。 */

// 每条嗅探项：trigger（前端浏览到某处触发）→ 输出
const SNIFF = {
  // 进入技术宅版块时：页面源码里的隐藏注释
  board_tech: [
    '┌─ 页面嗅探 ─────────────────────────────┐',
    '[sniff] 检测到 HTTP 响应体积异常：+1.2KB（未渲染内容）',
    '[sniff] 发现 HTML 注释：',
    '        <!-- del_by_author: floor 8,9 backup... id=7fa31c -->',
    '[sniff] 该站点的“已删除楼层”仍保留在静态缓存中。',
    '└────────────────────────────────────────┘',
  ],
  // 打开目标帖：图片元信息
  post_104: [
    '[sniff] 目标图片 EXIF：',
    '        Camera: CH-IPC-2401 (走廊监控)',
    '        Date: 2020-03-14 16:23:07',
    '        GPS: 31.2xxxxx, 121.4xxxxx（体育馆 西侧）',
    '[sniff] 采集时间与阿阮最后上线时间相差 0 秒。',
  ],
  // 阅读回复：还原被删楼层
  replies: [
    '[sniff] 从静态缓存还原 floor=8：',
    '        “……那个走廊尽头的东西——不是人。它的影子方向不对。而且它的脸——”',
    '[sniff] 从静态缓存还原 floor=9：',
    '        “没事了。我看错了。大家散了吧。”',
    '[sniff] 两条删除间隔 4 分钟。作者：afterfuture。',
  ],
  // 打开主页：签名/登录时间
  profile: [
    '[sniff] 用户 afterfuture：',
    '        最后登录 2020-06-21（此后无任何请求记录）',
    '        签名 while(true){ wait(); } → 循环等待，常见于“卡住”的进程',
    '[sniff] 该账号发布的 3 篇帖子中，2 篇与 CHAT-LEGACY 相关。',
  ],
  // 在线人数：3 人的身份
  online: [
    '[sniff] 站点在线列表（3 人）：',
    '        #1 匿名访客（IP 段与本机同网）',
    '        #2 afterfuture（状态：离线 / 会话未过期）',
    '        #3 ???（无 UA，无 Cookie）',
  ],
};

/* ─────────────────────── 搜索（预置关键词） ─────────────────────── */
const SEARCH_INDEX = {
  '监控': [
    { id:104, title:'[转] 有人能看出这张图哪里不对吗', author:'afterfuture', date:'2020-03-14', note:'目标帖' },
    { id:204, title:'[注意] 体育馆西侧走廊最近别走', author:'匿名', date:'2020-03-13' },
    { id:105, title:'[灌水] 体育馆什么时候翻修啊', author:'陈默', date:'2020-03-18' },
  ],
  '体育馆': [
    { id:204, title:'[注意] 体育馆西侧走廊最近别走', author:'匿名', date:'2020-03-13' },
    { id:104, title:'[转] 有人能看出这张图哪里不对吗', author:'afterfuture', date:'2020-03-14', note:'目标帖' },
    { id:105, title:'[灌水] 体育馆什么时候翻修啊', author:'陈默', date:'2020-03-18' },
  ],
  '2019': [
    { id:101, title:'[分享] 自己搭的CTF平台，欢迎来玩', author:'afterfuture', date:'2019-11-02' },
    { id:204, title:'[注意] 体育馆西侧走廊最近别走', author:'匿名', date:'2020-03-13' },
  ],
  'afterfuture': [
    { id:101, title:'[分享] 自己搭的CTF平台，欢迎来玩', author:'afterfuture', date:'2019-11-02' },
    { id:102, title:'[技术] 关于 CHAT-LEGACY 的协议分析', author:'afterfuture', date:'2020-01-08' },
    { id:104, title:'[转] 有人能看出这张图哪里不对吗', author:'afterfuture', date:'2020-03-14', note:'目标帖' },
    // 幽灵结果：已被彻底删除，点进去 404
    { id:999, title:'[ 已删除 ] （数据损坏，无法显示标题）', author:'afterfuture', date:'2020-03-15', ghost:true },
  ],
  '裂缝': [
    { id:999, title:'[ 已删除 ] （数据损坏，无法显示标题）', author:'???', date:'????', ghost:true },
  ],
};

/* ─────────────────────── 图片“越看越不对”（分次凝视结果） ───────────────────────
   玩家在**帖子页面**放大图片并持续观看 → 前端按秒调用 {action:'stare'}，
   后端返回逐步升级的“画面异样”。前端据此给图片叠加强度递增的效果，
   并在图片下方显示旁白（不出现正脸，符合设定）。 */
const STARE_STAGES = [
  { at:3,  fx:1, note:'（走廊尽头那个位置，好像比刚才亮了一点。）' },
  { at:6,  fx:2, note:'（图像边缘的轮廓……比刚才清楚了一点。也许是我眼花。）' },
  { at:10, fx:3, swap:true, note:'（你眨了眨眼。画面好像……和刚才不太一样了。）', guardian:'see' },
  { at:18, fx:4, note:'（屏幕轻微一闪。你确定不是错觉——它在朝这边转。）' },
  { at:28, fx:5, note:'（它的转向很慢。非常慢。但一直没停。）', guardian:'stare_hold' },
  { at:40, fx:6, badEnd:true, note:'我看到你了。', guardian:'stare_bad' },
];

/* 坏结局：被它“注意到”之后（时间线开始与它同步） */
const BAD_ENDING = {
  key:'bad_noticed',
  title:'BAD END · 被看见的人',
  lines:[
    '',
    '─────────────────────────────',
    '  BAD END  ·  被看见的人',
    '─────────────────────────────',
    '',
    '你没有移开视线。',
    '',
    '画面里的走廊开始向两侧拉伸，像被水浸过的照片。',
    '屏幕右下角的时间，跳了一格。',
    '',
    '你抬手看表——指针还在走，但比刚才慢了半拍。',
    '你眨眼的间隔，慢了半拍。',
    '你的呼吸，慢了半拍。',
    '',
    '灰机的风扇声安静下来。',
    '你已经很久没有听见自己的心跳了。',
    '',
    '走廊尽头那个位置，空了。',
    '因为它现在站在你身后——而你，正站在画面里。',
    '',
    '（你想起日记里的那句话：别盯着看。你看得越清楚，',
    '  它就越知道你在这里。）',
    '',
    '—— 你没有退出。你只是从此，开始和它同步。',
    '',
    '─────────────────────────────',
    'the lost  ·  BAD END  ·  按 R 重新开始',
    '─────────────────────────────',
  ],
};

/* GUARDIAN 主动台词表（按触发场景） */
const GUARDIAN_TRIGGERS = {
  stare_long: ['别看了。', '它注意到你了。'],
  stare_hold: ['移开眼睛。', '现在。'],
  stare_bad:  ['晚了。', '它已经记住你了。'],
  repeat_profile: ['你在数他登录过几次？', '答案不会在主页上。'],
  dm: ['发不出去的。', '这个账号……已经没有“人”在后面了。'],
  search_ghost: ['你搜到了不该有的东西。', '有些帖子，是被“抹掉”的，不是被删的。'],
  idle: ['还没走？', '屏幕外的东西，比屏幕里的多。'],
};

/* ─────────────────────── 图片区域检视（放大镜） ───────────────────────
   玩家在图上拖动/点击某块区域 → 后端判断“看的是哪儿”。
   只有画面 43% 处那一小块，才能看到那个极淡的人形。
   区域坐标是相对图片的百分比（x/y 0~100）。 */
/* ─────────────────────── 图片区域检视（放大镜） ───────────────────────
   两张图的构图不同，区域分别标定：
     A201（初始图）：女生在 x≈51% y≈51%，门牌 81/20，西窗 7/54，第三扇窗 34/14
     A202（凝视后换图）：人形在 x≈42% y≈18%
   玩家点击时前端会上报当前图（img: 'A201' | 'A202'）。 */
/* ─────────────────────── 迷你文件系统（供终端 cd/ls/cat/pwd） ───────────────────────
   目录用结尾 '/' 表示；文件值为字符串内容（可为多行）。
   这样 `cd /var/cache/greybook` 能真的进去，`ls`/`cat` 像真系统一样工作。 */
const FS = {
  '/': {
    'home/': {
      'seasons/': {
        'inbox/': {},
        'tools/': {},
        'notes.txt': '如果有一天你找不到我了，先看inbox。\n—— 2021.03.14',
        'grey.conf': 'daemon_enabled=true\ndaemon_version=0.5\nauto_sync=false',
        '.callsign': 'seasons\n"万物皆会轮回，但春天每次都不一样。"\n—— 阿阮, 2018.04',
      }
    },
    'var/': {
      'cache/': {
        'greybook/': {
          'post_104.html': [
            '<!-- 页面静态缓存 · post_104 · 生成于 2020-06-22 00:07 -->',
            '<!-- 该缓存由 afterfuture 的会话生成，早于其最后一次登录 -->',
            '<div class="floor" id="f8">我放大看了。那个走廊尽头的东西——不是人。它的影子方向不对。而且它的脸——</div>',
            '<div class="floor" id="f9" style="display:none">没事了。我看错了。大家散了吧。</div>',
            '<div class="hidden" data-note="del_by_author">楼层删除请求已执行，原文保留在 static_cache/</div>',
          ].join('\n'),
          'session.log': [
            '2020-06-21 23:57  afterfuture 登录  (UA: GreyBook-Admin/1.0)',
            '2020-06-21 23:58  afterfuture  GET /admin.php',
            '2020-06-21 23:59  afterfuture  GET /static_cache/post_104_floor_8.txt',
            '2020-06-22 00:01  afterfuture  DELETE /forum.php?mod=post&id=104',
            '2020-06-22 00:02  afterfuture  POST /forum.php?mod=logout',
            '2020-06-22 00:02  ——— 会话结束 ———',
            '2020-06-22 00:07  <unknown>  GET /forum.php?mod=viewthread&tid=104  (无 UA)',
          ].join('\n'),
          'static_cache/': {
            'post_104_floor_8.txt': 'floor8 [afterfuture 2020-03-15 00:08]\n我放大看了。那个走廊尽头的东西——不是人。\n它的影子方向不对。而且它的脸——\n[附件：cropped_x3.png（已被系统移除）]',
            'post_104_floor_9.txt': 'floor9 [afterfuture 2020-03-15 00:12]\n没事了。我看错了。大家散了吧。\n[编辑记录：本楼层被作者修改 2 次，间隔 4 分钟]',
          }
        }
      }
    }
  }
};

/* 规范化路径（支持 . / .. / 重复斜杠） */
function normPath(cwd, p){
  const raw = String(p==null ? '' : p);
  let base;
  if(raw === '') return cwd;                       // 空 = 不变
  if(raw.startsWith('/')) base = [];
  else base = (cwd==='/' ? [] : String(cwd).replace(/\/+$/,'').split('/').filter(Boolean));
  for(const seg of raw.split('/')){
    if(seg===''||seg==='.') continue;
    if(seg==='..'){ base.pop(); continue; }
    base.push(seg);
  }
  return '/'+base.join('/');
}
/* 从参数里剥离 -a/-la 之类的开关，返回 { flags, path } */
function splitFlags(arg){
  const toks = String(arg||'').trim().split(/\s+/).filter(Boolean);
  const flags = toks.filter(t=>t.startsWith('-'));
  const path  = toks.filter(t=>!t.startsWith('-')).join(' ');
  return { flags, path };
}
/* 取节点 */
function fsNode(p){
  if(p==='/'||p==='') return FS['/'];
  let cur = FS['/'];
  for(const seg of p.replace(/^\/+|\/+$/g,'').split('/')){
    if(!seg) continue;
    if(cur && seg in cur) cur = cur[seg];
    else if(cur && (seg+'/') in cur) cur = cur[seg+'/'];
    else return null;
  }
  return cur;
}
const isDirNode = n => n && typeof n==='object';

/* ─────────────────────── 证据记录板 ───────────────────────
   玩家探索中发现的异常都会“收录”进记录板（已收集/总数）。
   未收集的显示 [ 未记录 ]，驱动玩家反复探索；也是后续章节的推理材料。 */
const EVIDENCE = [
  { id:'E01', name:'画面 43% 处的人形',   desc:'158cm、不透明度 11%、重影 3 层、面部空白、相位 +0.78s' },
  { id:'E02', name:'图片自己变了',         desc:'凝视到第 10 秒，同一张监控图变成了另一个版本' },
  { id:'E03', name:'8 楼的编辑残留',       desc:'被删前最后一版结尾是“而且它的脸——”（打字中断）' },
  { id:'E04', name:'9 楼的两条记录',       desc:'两条编辑间隔 4 分钟，中间无任何其它操作' },
  { id:'E05', name:'缓存里的会话日志',     desc:'2020-06-21 深夜，afterfuture 用管理员 UA 登录并删帖' },
  { id:'E06', name:'幽灵搜索结果',         desc:'搜索 afterfuture 会返回一条“数据损坏”的记录，点开 404' },
  { id:'E07', name:'后台的幽灵会话',       desc:'在线 3 人，其中 1 条无 UA，创建于 2020-06-21' },
  { id:'E08', name:'被刮花的姓名牌',       desc:'“3-2”门框上的教师姓名牌被人为刮掉，只剩一个字的上半截' },
];

/* ─────────────────────── 图片区域检视（放大镜） ───────────────────────
   A201 / A202 是同一幅监控图的两种状态（同一构图、同一坐标），
   因此只用一套区域表。坐标按玩家实测标定：
     人形（女生）  x≈51% y≈51%
     “3-2”门牌     x≈81% y≈20%
     窗户          x≈7%  y≈54%
     第三扇窗      x≈34% y≈14%
   人形区域的判读结果会随“当前是哪张图”而不同（A202 时反光里没有她）。 */
const IMAGE_ZONES = [
  // 异常实体：画面偏上的人形（实测 x≈43%, y≈17%）
  { id:'figure', ev:'E01', name:'画面 x43% / y17% 处的人形', x:[33,53], y:[6,32],
    lines:[
      '[inspect] 区域增强 ×8 ……',
      '  检测到轮廓：人形（估算身高 158cm）',
      '  不透明度：11%（极淡）',
      '  朝向：背对镜头 / 静止',
      '  边缘重影：3 层（递减）',
      '  面部：检测失败（区域空白）',
      '  相位偏移估算：+0.78 秒',
      '  她与画面主体无任何光影关联 —— 她不“属于”这张照片。',
    ],
    // 图片换成 A202 之后，同一位置的判读会变化
    linesA202:[
      '[inspect] 区域增强 ×8 ……',
      '  同一个位置的人形，现在比刚才清楚了一点。',
      '  她转过来了一点点 —— 只是一点点。',
      '  窗玻璃的反光里没有她。反光里只有空走廊。',
      '[?] 她不在反光里。那她站的这个位置，就不在这条走廊里。',
    ]},
  // 画面里的普通女学生（正常元素，用来做对照）
  { id:'student', name:'走廊里的女生', x:[42,62], y:[34,74],
    lines:[
      '[inspect] 区域增强 ×8 ……',
      '  一名女生，正面朝向镜头，正在走廊里走。',
      '  影子方向正常；边缘无重影；面部清晰可辨。',
      '  对比度、色温、噪点均与画面其余部分一致。',
      '[✓] 无异常。这是这张照片里唯一“正常”的人。',
    ],
    linesA202:[
      '[inspect] 区域增强 ×8 ……',
      '  那名女生还在原地。',
      '  但她的影子，比上一次看到的时候，短了一截。',
      '（可能只是我记错了。可能。）',
    ]},
  { id:'door_sign', ev:'E08', name:'“3-2” 教室门牌', x:[70,92], y:[8,32],
    lines:[
      '[inspect] 区域增强 ×8 ……',
      '  文字识别：3-2',
      '  门框上的教师姓名牌被人为刮花了，只剩一个字的上半截。',
      '  该教室在本校 2019 年后的平面图中，已被合并。',
    ]},
  { id:'win_west', name:'窗户', x:[0,18], y:[38,72],
    lines:[
      '[inspect] 区域增强 ×8 ……',
      '  窗户朝向：西。',
      '  窗玻璃上有反光——但反光里的走廊，方向是反的。',
      '  如果按这个反光推算，光源应该在建筑物背面。',
      '[?] 也就是说：这张照片里的影子，本该朝东。',
    ]},
  { id:'win_third', name:'第三扇窗（人形左侧）', x:[24,44], y:[2,6],
    lines:[
      '[inspect] 区域增强 ×8 ……',
      '  窗台上积灰很厚，但有一段是干净的——像是有人经常靠着站。',
      '  干净区域的宽度，与一个 158cm 的人的肩宽接近。',
    ]},
  { id:'floor', name:'地面', x:[0,100], y:[74,100],
    lines:['[inspect] 地面区域：地砖、拖痕、一个被踩扁的纸杯。',
             '（没有异常。只是很旧的照片。）'] },
  { id:'ceiling', name:'天花板', x:[0,100], y:[0,2],
    lines:['[inspect] 天花板：普通白墙，接缝处有渗水痕迹。'] },
];

function inspectZone(img, x, y){
  const X=Number(x), Y=Number(y);
  const hit = IMAGE_ZONES.find(z => X>=z.x[0] && X<=z.x[1] && Y>=z.y[0] && Y<=z.y[1]);
  if(!hit) return { zone:null, ev:null, lines:['[inspect] 该区域无可识别特征。'] };
  const swap = String(img||'A201').toUpperCase()==='A202';
  const lines = (swap && hit.linesA202) ? hit.linesA202 : hit.lines;
  return { zone:hit.id, zoneName:hit.name, ev:hit.ev||null, lines };
}

/* ─────────────────────── 楼层编辑历史（残留数据） ───────────────────────
   8/9 楼被“删除”，但编辑记录还在：能看到被删前多出来的那半句。 */
const EDIT_HISTORY = {
  8: [
    { rev:1, time:'2020-03-15 00:06', text:'我放大看了。那个走廊尽头的东西——不是人。' },
    { rev:2, time:'2020-03-15 00:08', text:'我放大看了。那个走廊尽头的东西——不是人。它的影子方向不对。' },
    { rev:3, time:'2020-03-15 00:10', text:'我放大看了。那个走廊尽头的东西——不是人。它的影子方向不对。而且它的脸——',
      note:'（第 3 版之后，该楼层被作者删除。第 3 版的最后 4 个字符是打字中断留下的。）' },
    { rev:'del', time:'2020-03-15 00:11', text:'[ 该楼层已被作者删除 ]',
      note:'（8 楼删除后 1 分钟，他在 9 楼重新发了一条。）' },
  ],
  9: [
    { rev:1, time:'2020-03-15 00:12', text:'没事了。我看错了。' },
    { rev:2, time:'2020-03-15 00:16', text:'没事了。我看错了。大家散了吧。',
      note:'（两条编辑间隔 4 分钟。中间没有任何其他操作记录——像是想清楚了什么，又收回了。）' },
    { rev:'del', time:'2020-03-15 00:17', text:'[ 该楼层已被作者删除 ]',
      note:'（随后他也删掉了 9 楼。此后这个账号再没有发过任何内容。）' },
  ],
};

/* ─────────────────────── 论坛缓存（终端可 cat/grep） ─────────────────────── */
const CACHE_FILES = {
  '/var/cache/greybook/post_104.html': [
    '<!-- 页面静态缓存 · post_104 · 生成于 2020-06-22 00:07 -->',
    '<!-- 该缓存由 afterfuture 的会话生成，早于其最后一次登录 -->',
    '<div class="floor" id="f8">我放大看了。那个走廊尽头的东西——不是人。它的影子方向不对。而且它的脸——</div>',
    '<div class="floor" id="f9" style="display:none">没事了。我看错了。大家散了吧。</div>',
    '<div class="hidden" data-note="del_by_author">楼层删除请求已执行，原文保留在 static_cache/</div>',
  ],
  '/var/cache/greybook/session.log': [
    '2020-06-21 23:57  afterfuture 登录  (UA: GreyBook-Admin/1.0)',
    '2020-06-21 23:58  afterfuture  GET /admin.php',
    '2020-06-21 23:59  afterfuture  GET /static_cache/post_104_floor_8.txt',
    '2020-06-22 00:01  afterfuture  DELETE /forum.php?mod=post&id=104',
    '2020-06-22 00:02  afterfuture  POST /forum.php?mod=logout',
    '2020-06-22 00:02  ——— 会话结束 ———',
    '2020-06-22 00:07  <unknown>  GET /forum.php?mod=viewthread&tid=104  (无 UA)',
  ],
};

function cacheList(){
  return Object.keys(CACHE_FILES);
}
function cacheCat(file){
  const key = String(file||'').replace(/^~?\/?/,'/var/cache/greybook/');
  const f = CACHE_FILES[file] || CACHE_FILES[key] ||
            CACHE_FILES[Object.keys(CACHE_FILES).find(k=>k.endsWith(String(file||'').replace(/^.*\//,'')))];
  if(!f) return null;
  return f;
}
function cacheGrep(kw){
  const k=String(kw||'');
  if(!k) return [];
  const out=[];
  for(const [file,lines] of Object.entries(CACHE_FILES)){
    lines.forEach((l,i)=>{ if(l.indexOf(k)>=0) out.push(file+':'+(i+1)+': '+l); });
  }
  return out;
}

/* ─────────────────────── 分析界面（集齐证据后解锁） ───────────────────────
   玩家集满全部证据后，可以“开始分析”：把零散线索串成一条推理链。
   分析结果分步展示（逐条点亮），最终给出本章的阶段性结论。 */
const ANALYSIS_STEPS = [
  { need:['E01'], text:'画面 43% 处有一个人形：158cm，不透明度只有 11%，重影 3 层，面部空白。它不属于这张照片。' },
  { need:['E02'], text:'而这张图，会在你凝视到第 10 秒时，自己变成另一个版本 —— 同一个位置，她转过来了一点。' },
  { need:['E05'], text:'缓存日志里，2020-06-21 深夜，afterfuture 用管理员身份登录，删掉了那个帖子。' },
  { need:['E03','E04'], text:'被删的 8 楼写着“而且它的脸——”，打字到一半停住；9 楼四分钟后改口说“没事了，我看错了”。' },
  { need:['E06'], text:'搜索时还能搜到一条“数据损坏”的记录，点开是 404 —— 它被抹掉了，不是删掉。' },
  { need:['E07'], text:'而后台显示：在线 3 人，其中一条会话没有 UA，创建于 2020-06-21。' },
  { need:['E08'], text:'走廊那间教室的门牌上，姓名被人为刮花了 —— 只剩一个字的上半截。' },
  { need:[], text:'—— 把这些放在一起 ——' },
  { need:[], text:'2020 年 3 月，afterfuture 拍到了走廊里的“她”，发帖求助，几小时后删帖。' },
  { need:[], text:'三个月后（2020-06-21 深夜），他登录论坛后台，删掉了自己的帖子，然后再没上线。' },
  { need:[], text:'他不是唯一一个。你们班的那间教室、那个姓，都被处理过。' },
  { need:[], text:'而那张监控图，至今还挂在一个没人访问的帖子里。' },
  { need:[], text:'只要有人盯它看得足够久 —— 它就会转过身来。' },
  { need:[], text:'……比如现在。' },
];

/* ─────────────────────── 越权：伪装管理员 ───────────────────────
   原理：老站点的权限判断只看请求头（User-Agent / X-Forwarded-For / Referer），
   伪造请求头即可拿到管理员视图。判据只在后端，前端 F12 看不到。 */

/* ─────────────────────── 越权：伪装管理员 ───────────────────────
   游戏内唯一的越权入口：终端命令 `ua GreyBook-Admin/<版本>` 会设置
   X-Fake-User-Agent 请求头（浏览器不允许改真实 UA，所以用这个头模拟）。
   注意：
     · 不再接受真实 User-Agent（否则 curl/脚本可随意伪造，等于零门槛后门）
     · 不再有硬编码的 X-Admin-Token 后门
     · 另外要求同一会话已经过门控（由 server.js 的会话有效性保证） */
const RE_ADMIN_UA = /^GreyBook-Admin\/[\d.]+/i;

function isAdminReq(headers){
  const h = headers || {};
  const fake = String(h['x-fake-user-agent'] || h['X-Fake-User-Agent'] || '');
  return fake ? RE_ADMIN_UA.test(fake.trim()) : false;
}

/* ─────────────────────── 抓包（模拟） ───────────────────────
   终端命令 “sniff-http” / “tcpdump” / “capture” 会“抓”到一个发往
   管理端点 /admin.php 的请求。响应头里泄露了它期望的 User-Agent，
   玩家照抄就能伪装成管理员（越权）。 */
function captureLines(target){
  const t = String(target||'');
  // 不带参数：给出用法与最近一次抓包入口
  if(!t){
    return [
      'usage: sniff-http <host/path>',
      '  例：sniff-http /admin.php',
      '  例：sniff-http greybook.local',
      '（本机未开启混杂模式，只能抓本机与校园网的明文流量。）',
    ];
  }
  // 抓 admin 相关端点：泄露期望 UA
  if(/admin/i.test(t)){
    return [
      '[capture] 正在监听 eth0 ……',
      '─── 捕获到 1 个明文请求 ───',
      'GET /admin.php HTTP/1.1',
      'Host: greybook.local',
      'User-Agent: GreyBook-Admin/1.0 (compat; MSIE 6.0; 内网 10.12.33.7)',
      'Cookie: PHPSESSID=8b1f…（已过期）',
      'Referer: http://greybook.local/admin.php',
      '───────────────────────────',
      '[capture] 该端点在 HTTP/1.1 下未做鉴权校验，',
      '          仅凭 User-Agent 判定身份。',
      '[!] 提示：把请求头里的 User-Agent 改成上面这个，就能以管理员身份访问。',
      '    终端命令： ua GreyBook-Admin/1.0',
    ];
  }
  // 其他目标：给点日常噪音，强化“抓包”真实感
  return [
    '[capture] 正在监听 eth0 ……',
    '─── 捕获到 3 个明文请求 ───',
    'GET /forum.php?mod=forumdisplay&fid=23  → 200 (text/html)',
    'GET /static/img/logo.png                → 304 (image/png)',
    'POST /forum.php?mod=post&action=reply   → 302 (text/html)',
    '───────────────────────────',
    '（没有敏感信息。试试抓 /admin.php。）',
  ];
}


// 管理面板内容（仅管理员可见）
/* 后台可读文件的内容（仅管理员返回；前端不留任何副本） */
const ADMIN_FILES = {
  'post_104_floor_8.txt':
    'floor8 [afterfuture 2020-03-15 00:10]\n' +
    '我放大看了。那个走廊尽头的东西——不是人。\n' +
    '它的影子方向不对。而且它的脸——\n' +
    '[附件：cropped_x3.png（已被系统移除）]',
  'post_104_floor_9.txt':
    'floor9 [afterfuture 2020-03-15 00:16]\n' +
    '没事了。我看错了。大家散了吧。\n' +
    '[编辑记录：本楼层被作者修改 2 次，间隔 4 分钟；最后于 00:17 删除]',
};

const ADMIN_PANEL = {
  title:'GREYBOOK BBS · 管理后台',
  warn:'（你正在以管理员身份浏览——请勿修改任何内容。）',
  items:[
    { k:'在线会话', v:'3 条（其中 1 条无 UA，创建于 2020-06-21）' },
    { k:'删除记录', v:'floor 8,9 —— 作者自删，原文仍保存在 static_cache/' },
    { k:'用户 afterfuture', v:'状态：SUSPENDED（因“发布不实信息”），最后登录 2020-06-21' },
    { k:'用户 小晏',        v:'状态：正常 · 与 afterfuture 有 41 条私信往来' },
    { k:'站内日志',         v:'2020-03-15 00:08 目标帖被编辑 2 次，编辑者 IP 10.12.x.x' },
    { k:'static_cache/',    v:'包含全部已删除楼层原文（可直接读取）' },
  ],
  files:[
    'static_cache/post_104_floor_8.txt',
    'static_cache/post_104_floor_9.txt',
    'moderation/2020-03.log',
    'backup/user_afterfuture.sql',
  ],
};

/* ─────────────────────── 引擎 ─────────────────────── */

class Act2Engine {
  constructor(){ this.sessions = new Map(); }

  create(){
    const id = require('crypto').randomBytes(12).toString('hex');
    const s = {
      id, stage:'forum',
      seenBoards:{}, openedPost:false, savedImg:false, analyzed:false,
      readReplies:false, visitedProfile:false, guardianSaid:{},
      log:[],
    };
    this.sessions.set(id, s);
    return { token:id, stage:s.stage };
  }
  get(id){ return this.sessions.get(id); }

  /* 动作统一入口。req.headers 由 server.js 透传（用于越权判定）。 */
  act(id, body, headers){
    const s = this.get(id);
    if(!s) return { error:'bad token', expired:true };
    const a = (body && body.action) || '';
    switch(a){
      case 'init':      return this._init(s, headers);
      case 'admin':     return this._admin(s, headers, body);
      case 'openBoard': return this._openBoard(s, body);
      case 'openPost':  return this._openPost(s, body);
      case 'readReplies': return this._readReplies(s);
      case 'analyze':   return this._analyze(s);
      case 'saveImage': return this._saveImage(s);
      case 'profile':   return this._profile(s);
      case 'dm':        return this._dm(s);
      case 'guardian':  return this._guardian(s, body);
      case 'sniff':     return this._sniff(s, body);
      case 'capture':   return { lines: captureLines(body && body.target), stage:s.stage };
      case 'search':    return this._search(s, body);
      case 'inspect':   return this._inspect(s, body);
      case 'edits':     return this._edits(s, body, headers);
      case 'cache':     return this._cache(s, body);
      case 'fs':        return this._fs(s, body);
      case 'evidence':  return this._evidence(s, body);
      case 'analyze':   return this._analyze(s);
      case 'pipe':      return this._pipe(s, body);
      case 'stare':     return this._stare(s, body);
      case 'guardianAuto': return this._guardianAuto(s, body);
      case 'history':   return this._history(s);
      case 'help':      return this._help(s);
      case 'end':       return this._end(s);
      default:          return { stage:s.stage, lines:[] };
    }
  }

  _init(s, headers){
    s.isAdmin = isAdminReq(headers);
    return { stage:'forum', boards:BOARDS, online:3,
      admin:s.isAdmin,                       // 前端据此显示“隐藏管理入口”
      lines:[
        'GREYBOOK BBS  ·  校园论坛',
        '（页面加载缓慢，部分样式错位）',
        '',
        '在线人数：3',
        s.isAdmin ? '（检测到管理员凭据：已切换为后台视图）' : '',
      ].filter(l=>l!=='')};
  }

  /* 越权：管理面板。只有识别为管理员请求才返回内容。 */
  _admin(s, headers, body){
    if(!isAdminReq(headers)){
      return { stage:'forum', denied:true,
        lines:['403 Forbidden','你不是管理员。（试试换个方式请求？）'] };
    }
    s.isAdmin = true; s.adminSeen = true;

    // 读取后台文件（内容只在这里返回，前端不存任何副本）
    const want = body && body.file;
    if(want){
      const name = String(want).replace(/^.*\//,'');
      const content = ADMIN_FILES[name];
      if(content==null){
        return { stage:'admin', file:String(want),
          lines:['（该文件为二进制/已锁定，无法读取。）'], content:null };
      }
      s.cacheRead = true;                 // 读过后台文件 → E05 类证据
      return { stage:'admin', file:name, lines:[], content };
    }

    return { stage:'admin', panel:ADMIN_PANEL,
      lines:['已进入管理后台。','（只读模式）'] };
  }

  _openBoard(s, body){
    const bid = body.boardId || 'tech';
    s.seenBoards[bid] = true;
    const b = BOARDS.find(x=>x.id===bid);
    const posts = BOARD_POSTS[bid] || [];
    if(!b || !posts.length){
      return { stage:'board', board:bid, posts:[],
        lines:[(b?b.name:'未知版块')+'  ·  本版暂无帖子'] };
    }
    // 帖子列表只带摘要字段（正文用 openPost 拉取）
    const list = posts.map(p=>({
      id:p.id, title:p.title, author:p.author, date:p.date, views:p.views,
      type:p.type||'normal', replyCount:(p.replies||[]).length,
      excerpt:(p.body||'').slice(0,26),
      hasLink:(p.replies||[]).some(r=>r.link),      // 是否含外链（列表上做醒目标记）
    }));
    return { stage:'board', board:bid, boardName:b.name, posts:list, total:b.posts,
      lines:[b.name+'  ·  共 '+b.posts+' 帖（显示 '+list.length+' 帖）',''] };
  }

  _openPost(s, body){
    const pid = Number(body.postId||0);

    // 幽灵帖（搜索里出现，但实际不存在）
    if(pid === 999){
      s.sawGhost = true;
      return { stage:'board', notFound:true,
        lines:['404 Not Found','该帖子不存在，或已被彻底移除。','（搜索结果里的这条记录，没有任何对应的正文。）'] };
    }

    // 目标帖：特殊处理（图片 + 回复在 readReplies 里给）
    if(pid === 104){
      s.openedPost = true;
      return { stage:'post', postId:104, target:true, post:{
        title:'[转] 有人能看出这张图哪里不对吗',
        author:'afterfuture', date:'2020-03-14', views:127,
        body:'随手截的监控，感觉有点不对劲。',
        image:'/api/act2/img/afterfuture_post_img.jpg',        // 初始：A201
        imageAlt:'/api/act2/img/afterfuture_post_img.png',     // 凝视后：A202
      }};
    }

    // 其他帖子：在所有版块里查找
    let found=null, boardName='', boardId='';
    for(const bid of Object.keys(BOARD_POSTS)){
      const p = BOARD_POSTS[bid].find(x=>x.id===pid);
      if(p){ found=p; boardName=(BOARDS.find(b=>b.id===bid)||{}).name||''; boardId=bid; break; }
    }
    if(!found) return { stage:'board', lines:['帖子不存在或已被删除'], posts:[] };

    return { stage:'post', postId:pid, boardName, boardId,
      post:{ title:found.title, author:found.author, date:found.date,
             views:found.views, body:found.body },
      replies:(found.replies||[]).map(r=>({floor:r.f, author:r.a, date:r.d, text:r.t, deleted:false,
        link:r.link||null })),
    };
  }

  _readReplies(s){
    s.readReplies = true;
    return { stage:'replies', replies:TARGET_REPLIES, closed:2 };
  }

  _saveImage(s){
    s.savedImg = true;
    return { lines:['已保存到：灰机 /home/seasons/inbox/afterfuture_post_img.jpg','（可在终端用命令分析它。）'] };
  }

  _analyze(s){
    s.analyzed = true;
    // 首次分析触发 GUARDIAN 首次对话
    const first = !s.guardianSaid.first;
    if(first) s.guardianSaid.first = true;
    return { stage:'analyze', lines:ANALYZE_LINES,
      guardian: first ? GUARDIAN_LINES.first : null,
      hintAfter: '提示：回到帖子看看回复。' };
  }

  _profile(s){
    s.visitedProfile = true;
    s.profileCount = (s.profileCount||0) + 1;
    return { stage:'profile', profile:AFTERFUTURE_PROFILE,
      guardianAuto: (s.profileCount >= 3) ? GUARDIAN_TRIGGERS.repeat_profile : null };
  }

  _dm(s){
    // 私信不可用：给出明确反馈（不失败无响应）
    return { stage:'profile', dmError:'对方已关闭私信功能（该账号自 2020-06-21 后未再登录）',
      guardianAuto: GUARDIAN_TRIGGERS.dm };
  }

  /* 搜索：预置关键词（含“幽灵结果”，点进去 404） */
  _search(s, body){
    const q = String((body && body.q) || '').trim();
    if(!q) return { stage:s.stage, lines:[
      '搜索：请输入关键词。试试：监控 / 体育馆 / 2019 / afterfuture',
    ]};
    const hit = SEARCH_INDEX[q];
    if(!hit){
      // 未命中：给真实感（并暗示有些词搜不到）
      return { stage:s.stage, lines:[
        '搜索 “'+q+'” —— 共 0 条结果',
        '（试试：监控 / 体育馆 / 2019 / afterfuture）',
      ]};
    }
    s.searchCount = (s.searchCount||0) + 1;
    const ghost = hit.some(x=>x.ghost);
    if(ghost && !s.sawGhost) s.sawGhost = true;
    return { stage:'search', q, results:hit,
      guardianAuto: (ghost && s.searchCount>=1) ? GUARDIAN_TRIGGERS.search_ghost : null };
  }

  /* 图片凝视：按累计秒数逐级返回“画面异样”（fx 强度 + 旁白），供帖子页面显示 */
  _stare(s, body){
    const sec = Number((body && body.sec) || 0);
    s.stareSec = Math.max(s.stareSec||0, sec);
    let fx = 0, note = '', guardian = null, swap = false, badEnd = false;
    for(const st of STARE_STAGES){
      if(sec >= st.at){
        fx = Math.max(fx, st.fx);
        if(!(s.stareShown && s.stareShown[st.at])){
          s.stareShown = s.stareShown || {}; s.stareShown[st.at] = true;
          note = st.note || note;
          if(st.swap){ swap = true; s.imgSwapped = true; }   // 图片换版 → 记录 E02
          if(st.badEnd){ badEnd = true; s.badEnd = true; }   // 被注意到 → 坏结局
          if(st.guardian) guardian = GUARDIAN_TRIGGERS[st.guardian];
        }
      }
    }
    return { stage:'stare', fx, note, swap, badEnd,
      ending: badEnd ? BAD_ENDING : null, guardian };
  }

  /* GUARDIAN 主动说话（按场景，去重） */
  _guardianAuto(s, body){
    const k = (body && body.key) || '';
    if(!GUARDIAN_TRIGGERS[k]) return { lines:[] };
    s.gaSaid = s.gaSaid || {};
    if(s.gaSaid[k]) return { lines:[] };     // 每个场景只说一次
    s.gaSaid[k] = true;
    return { lines: GUARDIAN_TRIGGERS[k] };
  }

  /* 幽灵历史：灰机里留着“不属于主角”的旧命令 */
  _history(s){
    return { stage:s.stage, lines:[
      '   1  ls -la',
      '   2  ./tools/chat_client.exe',
      '   3  openssl enc -d -aes-128-cbc -in diary/entry_01.txt.enc -pass pass:seasons',
      '   4  exit',
      '   ————— 以下记录不属于当前用户 —————',
      '   5  sniff-http /admin.php          [2020-06-21 23:58]',
      '   6  cat static_cache/post_104_floor_8.txt   [2020-06-21 23:59]',
      '   7  rm -rf ~/diary/*.enc           [2020-06-22 00:01]',
      '   8  rm -rf ~/.callsign             [2020-06-22 00:01]',
      '   9  clear                          [2020-06-22 00:02]',
      '',
      '[?] 这些命令的执行者不是 seasons。',
      '[?] 时间：2020-06-22 00:0x —— 也就是 afterfuture 最后登录的当晚。',
    ]};
  }

  /* 图片区域检视 */
  _inspect(s, body){
    const r = inspectZone(body && body.img, body && body.x, body && body.y);
    s.inspected = s.inspected || {};
    s.evidence = s.evidence || {};
    const first = r.zone && !s.inspected[r.zone];
    if(r.zone) s.inspected[r.zone] = true;
    // 收录证据
    let newEvidence = null;
    if(r.ev && !s.evidence[r.ev]){ s.evidence[r.ev] = true; newEvidence = r.ev; }
    // 第一次看清“人形” → GUARDIAN 反应
    let guardian = null;
    if(first && r.zone==='figure')
      guardian = ['你现在看清了。', '她一直在那儿。只是没人看。'];
    return { stage:'inspect', zone:r.zone, zoneName:r.zoneName||'', lines:r.lines, guardian,
      newEvidence, found:Object.keys(s.evidence).length, total:EVIDENCE.length };
  }

  /* 分析：集齐证据后解锁；未集齐则列出还差哪些 */
  _analyze(s){
    // 先同步派生证据（与 _evidence 一致）
    if(s.readEdits){ s.evidence = s.evidence || {}; s.evidence.E03=true; s.evidence.E04=true; }
    if(s.cacheRead && s.evidence) s.evidence.E05 = true;
    if(s.sawGhost && s.evidence)  s.evidence.E06 = true;
    if(s.adminSeen && s.evidence) s.evidence.E07 = true;
    if(s.imgSwapped && s.evidence) s.evidence.E02 = true;
    s.evidence = s.evidence || {};
    s.evidence.E01 = s.evidence.E01 || false;   // 仅由检视人形收录

    const have = s.evidence || {};
    const missing = EVIDENCE.filter(e=>!have[e.id]).map(e=>e.id+' '+e.name);
    if(missing.length){
      return { stage:'analyze', locked:true, missing,
        found: EVIDENCE.length-missing.length, total:EVIDENCE.length,
        lines:[
          '分析需要全部 ' + EVIDENCE.length + ' 条线索。',
          '已收集：' + (EVIDENCE.length-missing.length) + ' / ' + EVIDENCE.length,
          '',
          '还差：',
          ...missing.map(m=>'  · '+m),
        ]};
    }
    s.analyzed = true;
    return { stage:'analyze', locked:false, found:EVIDENCE.length, total:EVIDENCE.length,
      steps: ANALYSIS_STEPS };
  }

  /* 证据记录板：列表 + 进度 */
  _evidence(s, body){
    s.evidence = s.evidence || {};
    if(s.readEdits){
      s.evidence.E03 = true;          // 8 楼编辑残留
      s.evidence.E04 = true;          // 9 楼两条记录
    }
    if(s.cacheRead)  s.evidence.E05 = true;   // 缓存会话日志
    if(s.sawGhost)   s.evidence.E06 = true;   // 幽灵搜索
    if(s.adminSeen)  s.evidence.E07 = true;   // 后台幽灵会话
    if(s.imgSwapped) s.evidence.E02 = true;   // 图片自己变了
    if(body && body.add) s.evidence[body.add]=true;
    const list = EVIDENCE.map(e=>({
      id:e.id,
      name: s.evidence[e.id] ? e.name : '[ 未记录 ]',
      desc: s.evidence[e.id] ? e.desc : '（尚未发现此条。）',
      got: !!s.evidence[e.id],
    }));
    const found = list.filter(x=>x.got).length;
    return { stage:'evidence', list, found, total:EVIDENCE.length,
      canAnalyze: found >= EVIDENCE.length, analyzed: !!s.analyzed };
  }

  /* 管道符：把前一段的输出喂给后一段（grep/cat/ls/wc/head/tail/sort/uniq） */
  _pipe(s, body){
    const stages = (body && body.stages) || [];
    if(!stages.length) return { stage:s.stage, lines:['（空管道）'] };
    let data = null;
    const out = [];
    for(let i=0;i<stages.length;i++){
      const st = String(stages[i]||'').trim();
      const cmd = st.split(/\s+/)[0];
      const arg = st.slice(cmd.length).trim();
      let lines = [];
      if(cmd==='ls'){
        const target = arg ? normPath(s.cwd||'/home/seasons', arg) : (s.cwd||'/home/seasons');
        const n = fsNode(target);
        lines = isDirNode(n) ? Object.keys(n).sort().map(x=>x) : ['ls: '+arg+': No such file or directory'];
      }
      else if(cmd==='cat'){
        const target = normPath(s.cwd||'/home/seasons', arg);
        const n = fsNode(target);
        lines = (n==null) ? ['cat: '+arg+': No such file or directory']
              : isDirNode(n) ? ['cat: '+arg+': Is a directory']
              : String(n).split('\n');
        if(n!=null && !isDirNode(n)) s.cacheRead = true;
      }
      else if(cmd==='grep'){
        const kw = arg.replace(/^["']|["']$/g,'');
        if(data){ lines = kw ? data.filter(l=>l.indexOf(kw)>=0) : data.slice(); }
        else { lines = cacheGrep(kw); }
      }
      else if(cmd==='wc'){ lines = ['      '+((data||[]).length)+' 行']; }
      else if(cmd==='head'){ lines = (data||[]).slice(0, parseInt(arg,10)||5); }
      else if(cmd==='tail'){ lines = (data||[]).slice(-(parseInt(arg,10)||5)); }
      else if(cmd==='sort'){ lines = (data||[]).slice().sort(); }
      else if(cmd==='uniq'){ lines = [...new Set(data||[])]; }
      else { lines = ['bash: '+cmd+': 管道中不支持该命令']; }
      if(cmd==='cat' || cmd==='ls' || (cmd==='grep' && !data)) s.cacheRead = true;
      data = lines;
      if(i===stages.length-1) out.push(...lines);
    }
    return { stage:s.stage, lines:out };
  }

  /* 楼层编辑历史 */
  /* 楼层编辑历史 —— 仅管理员可读（普通玩家会看到“权限不足”） */
  _edits(s, body, headers){
    if(!isAdminReq(headers)){
      // 非管理员：不给内容，只给一句提示（作为“权限受限”的反馈）
      return { stage:'edits', denied:true, lines:[
        '403 Forbidden',
        '楼层编辑记录只对站点管理员开放。',
        '（普通用户看不到被删楼层的原文。）',
      ]};
    }
    const f = Number((body && body.floor) || 0);
    const h = EDIT_HISTORY[f];
    if(!h) return { stage:'edits', admin:true, lines:['（该楼层没有编辑记录。）'] };
    s.readEdits = true;
    return { stage:'edits', admin:true, floor:f, history:h, lines:[] };
  }

  /* 终端文件系统：cd / ls / cat / pwd（像真系统一样可进出目录） */
  _fs(s, body){
    const op = (body && body.op) || 'pwd';
    const arg = (body && body.arg) || '';
    s.cwd = s.cwd || '/home/seasons';
    const out = [];

    if(op==='pwd') return { stage:'fs', cwd:s.cwd, lines:[s.cwd] };

    if(op==='cd'){
      let dest = arg || '/home/seasons';
      if(dest === '~') dest = '/home/seasons';
      else if(dest.startsWith('~/')) dest = '/home/seasons' + dest.slice(1);
      const target = normPath(s.cwd, dest);
      const n = fsNode(target);
      if(n==null) return { stage:'fs', cwd:s.cwd, lines:['cd: '+dest+': No such file or directory'] };
      if(!isDirNode(n)) return { stage:'fs', cwd:s.cwd, lines:['cd: '+dest+': Not a directory'] };
      s.cwd = target;
      return { stage:'fs', cwd:s.cwd, lines:[] };
    }

    if(op==='ls'){
      const sf = splitFlags(arg);
      const showAll = !!(body && body.all) || sf.flags.some(f=>/a/.test(f));
      const target = sf.path ? normPath(s.cwd, sf.path) : s.cwd;
      const n = fsNode(target);
      if(n==null) return { stage:'fs', cwd:s.cwd, lines:['ls: '+sf.path+': No such file or directory'] };
      if(!isDirNode(n)) return { stage:'fs', cwd:s.cwd, lines:[sf.path.replace(/^.*\//,'')] };
      let names = Object.keys(n);
      if(!showAll) names = names.filter(x=>!x.startsWith('.'));
      return { stage:'fs', cwd:s.cwd, lines:[names.sort().join('   ')] };
    }

    if(op==='cat'){
      const target = normPath(s.cwd, arg);
      const n = fsNode(target);
      if(n==null) return { stage:'fs', cwd:s.cwd, lines:['cat: '+arg+': No such file or directory'] };
      if(isDirNode(n)) return { stage:'fs', cwd:s.cwd, lines:['cat: '+arg+': Is a directory'] };
      s.cacheRead = true;                       // 读过缓存内容 → E05
      return { stage:'fs', cwd:s.cwd, lines:String(n).split('\n') };
    }

    return { stage:'fs', cwd:s.cwd, lines:['usage: cd/ls/cat/pwd'] };
  }

  /* 论坛缓存（list / cat / grep） */
  _cache(s, body){
    const op = (body && body.op) || 'list';
    if(op!=='list') s.cacheRead = true;       // 读取/检索缓存内容 → 收录 E05
    if(op==='list') return { stage:'cache', lines:cacheList().map(f=>'-rw-r--r-- ... '+f) };
    if(op==='cat'){
      const f = cacheCat(body && body.file);
      if(!f) return { stage:'cache', lines:['cat: 文件不存在（试试 ls /var/cache/greybook/）'] };
      return { stage:'cache', lines:f };
    }
    if(op==='grep'){
      const r = cacheGrep(body && body.kw);
      if(!r.length) return { stage:'cache', lines:['（无匹配）'] };
      return { stage:'cache', lines:r };
    }
    return { stage:'cache', lines:['usage: /var/cache/greybook'] };
  }

  /* 帮助：列出可用命令，并“含蓄提示”身份伪造这条路 */
  _help(s){
    return { stage:s.stage, lines:[
      'greyos 内置工具：',
      '  ls [-a] [路径]         列出目录',
      '  cd <路径>              切换目录（支持 . 与 ..）',
      '  pwd                    显示当前目录',
      '  cat <文件>             查看文件内容',
      '  grep <关键词>          在论坛缓存里搜索',
      '  image-analyze <文件>   深度分析图片（识别异常实体）',
      '  search <关键词>        搜索论坛帖子',
      '  sniff-http <目标>      抓取明文 HTTP 请求（可看请求头）',
      '  ua <字符串>            伪造 User-Agent 并重新加载论坛',
      '  ua-reset               恢复默认 User-Agent',
      '  history                查看灰机命令历史',
      '  help                   本帮助',
      '',
      '支持管道：cat session.log | grep afterfuture | tail 3',
      '搜索关键词示例：监控 / 体育馆 / 2019 / afterfuture',
      '提示：右上角【记录板】会收录你发现的每一条异常。',
      '      论坛缓存放在 /var/cache/greybook/（可以 cd 进去）。',
    ]};
  }

  /* 页面嗅探：按“已触发过的场景”返回新线索（每条只报一次） */
  _sniff(s, body){
    const where = (body && body.where) || '';
    if(!SNIFF[where]) return { sniff: [] };
    s.sniffed = s.sniffed || {};
    if(s.sniffed[where]) return { sniff: [] };   // 幂等：不重复刷屏
    s.sniffed[where] = true;
    return { sniff: SNIFF[where], sniffedAt: where };
  }

  _guardian(s, body){    const k = body && body.key;
    if(!k) return { lines:[] };
    s.guardianSaid[k] = true;
    return { lines: GUARDIAN_LINES[k] || [] };
  }

  _end(s){
    s.stage = 'ended';
    return { stage:'ended', lines:[
      '',
      '主角关掉了浏览器，合上灰机。',
      '',
      '「这个人也消失了。」',
      '',
      '─────────────────────────────',
      'the lost  ·  END',
      '─────────────────────────────',
    ], guardian: GUARDIAN_LINES.end };
  }
}

module.exports = { Act2Engine, BOARDS, TECH_POSTS, TARGET_REPLIES, AFTERFUTURE_PROFILE, ANALYZE_LINES, GUARDIAN_LINES, SNIFF, SEARCH_INDEX, STARE_STAGES, GUARDIAN_TRIGGERS, BAD_ENDING, IMAGE_ZONES, EDIT_HISTORY, CACHE_FILES, EVIDENCE, ANALYSIS_STEPS };
