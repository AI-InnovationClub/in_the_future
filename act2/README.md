# 《in future》— Act II · the lost

第二幕是一间**仿真校园论坛（greyBook BBS）**。seasons 潜入旧论坛寻找 afterfuture
（阿阮）的痕迹：翻旧帖、分析监控截图、在页面内置终端里检索缓存——
日常的每一层纹理下面，都渗出一点“不对劲”。

本幕剧情核心是**日常中的异常渗透**：从好奇到不安，无 jump scare 设计；
所有异常一律归因于“图片失真 / 监控故障”，GUARDIAN 对话简短、神秘、不解释。

> **独立可运行**：本幕从主项目抽取为独立版本，**不需要 Docker、不需要 Act I / III**，
> 只要有 Node.js（≥ 18）就能跑起来。后端**零第三方依赖**（`package.json` 里的
> `ws` 是 Act I 遗留声明，无需安装任何包）。

---

## 1. 项目结构

```
in-the-future-act2/
├── A201.jpg                  # 第二幕监控图（原始版本，剧情道具）
├── A202.png                  # 第二幕监控图（“图片自己变了”后的版本）
├── backend/
│   ├── server.js             # HTTP 服务：静态托管 + Act II API（默认端口 3000）
│   ├── act2.js               # 论坛引擎：版块/帖子/回复/编辑记录/图片检视/
│   │                         #   证据/终端/管理员越权（剧情判断全部在后端）
│   ├── act2-gate.js          # 入口门控：定时开放 + 密钥 + 签名通行证
│   ├── aware.js              # 彩蛋“意识体”：对话树 + 留言板 XSS + whoami 跳转令牌
│   ├── urge.js               # 催更计数器：全局共享 + 每 IP 每分钟 30 次限流
│   └── package.json
├── frontend/
│   ├── index.html            # 首页落地页（回过头去看第一幕的入口）
│   ├── gate.html             # 入口校验页（倒计时 + 密钥输入，从这里进）
│   ├── act2.html             # 论坛主页面（BBS + 终端 + 图片检视 + 记录板）
│   └── whoami.html           # 彩蛋页（与“意识体”对话 + 留言板 XSS）
├── data/
│   └── urge.json             # 催更计数持久化（首次运行自动生成）
├── start.sh                  # macOS / Linux 启动脚本
├── start.bat                 # Windows 启动脚本
└── README.md
```

---

## 2. 环境要求

| 体验范围 | 需要的软件 |
|---|---|
| 全部剧情（论坛 / 终端 / 图片检视 / 彩蛋） | 任意现代浏览器 + Node.js ≥ 18 |

> 后端仅用 Node 内置模块（`http/crypto/fs/path/os`），**无需 `npm install`**。

---

## 3. 快速开始

### 方式 A：启动脚本一键（本地体验推荐）

```bash
./start.sh          # macOS / Linux
start.bat           # Windows（双击亦可）
```

### 方式 B：手工启动

```bash
cd backend
node server.js                 # 默认端口 3000
PORT=8080 node server.js       # 或自定义端口
```

**环境变量：**

| 环境变量 | 说明 | 缺省行为 |
|---|---|---|
| `PORT` | HTTP 监听端口 | `3000` |
| `GZCTF_FLAG` | 平台动态 flag 注入（CTF 部署用）。设置后，XSS 彩蛋揭示的“口令”就是该变量的内容 | `whoamiistrue`（仅本地调试） |
| `ITF_SECRET` | 通行证 Cookie 的 HMAC 签名密钥 | 从本机材料派生（换机器会失效） |

**启动后访问：**

| 地址 | 说明 |
|---|---|
| `http://localhost:3000/gate.html` | **入口校验页**（从这里进） |
| `http://localhost:3000/act2.html` | 论坛主页（未通过校验会 302 回入口） |
| `http://localhost:3000/health` | 健康检查 |

> **CTF 平台部署**：flag 不写死在源码里，启动时注入即可——
> `GZCTF_FLAG="flag{xxxxxxxx-...}" node server.js`。玩家触发留言板 XSS 后，
> 后端回显的“口 令： ...”即为 flag 内容；flag 全程仅存在于后端内存，
> 前端 F12 / 源码中不可见。

---

## 4. 玩法与触发条件

### 主线流程

1. **入口**：`gate.html` 显示距正式开放时间的倒计时；到点后直接可进，
   开发调试时输入测试密钥可提前进入。
2. **论坛**：进入 `act2.html` 后是仿真 BBS——去【技术宅】版块翻旧帖，
   找到 afterfuture 在 2020 年留下的痕迹。
3. **终端**：页面底部或按 `` ` `` 键打开，`help` 看可用命令：
   `ls / cd / pwd / cat / grep / image-analyze / search / sniff-http /
   ua / ua-reset / history / help`，并支持管道（`cat session.log | grep afterfuture | tail 3`）。
4. **图片检视**：点开监控截图放大，**凝视**它——凝视越久，画面越不对劲；
   点击图上可疑区域可收录证据。
5. **越权**：`sniff-http` 会“抓”到一个发往 `/admin.php` 的明文请求，
   响应头泄露了它期望的 User-Agent——照抄就能伪装成管理员，
   看到普通用户看不到的编辑记录与被删楼层原文。
6. **记录板**：右上角收录所有发现的异常（证据 E01–E08），集齐后可开始分析，
   走向结局 `the lost · END`。

### 隐藏彩蛋（意识体 · The Aware）

- 终端里有一句暗示；执行 `whoami` 时后端签发**一次性跳转令牌**（60 秒有效、
  用后即废），凭令牌打开独立页面 `whoami.html`——与主角自我封存的那部分意识对话。
- 聊到第 3 轮会得到一个“被封印的留言板”：它存在**故意留的 XSS 漏洞**，
  提交带 `<script>` / `<img onerror>` 的内容即可触发回显，拿到口令（即 flag）。

### 坏结局

- 凝视监控图到第 40 秒会被它“注意到”——进入 `BAD END · 被看见的人`。

---

## 5. 安全设计

判定逻辑**全部在后端**，前端只拿渲染数据，F12 看不到任何谜底。

| 项目 | 做法 |
|---|---|
| 密钥 / 剧情文本 | **只在后端**，前端源码里搜不到 |
| 入口门控 | 定时开放 + 密钥判定全在 `act2-gate.js`；通过后下发 **HttpOnly 签名 Cookie**（HMAC，12 小时），客户端无法伪造或延长 |
| 未持通行证 | 页面 302 回 `/gate.html`，API 返回 `needPass`，图片返回 403 |
| 管理员判定 | 只认游戏内的 `X-Fake-User-Agent` 请求头（终端 `ua` 命令伪造） |
| 被删楼层原文 | 后端返回，**越权后才能拿到**，前端不留副本 |
| `whoami.html` 入口 | **仅限页内跳转**：地址栏直接访问一律 302 回论坛页；必须持一次性跳转令牌 `?jt=xxx`（60 秒有效、用后即废、不可转发重放） |
| 催更计数 | 全局共享（服务端持久化）+ 每 IP 每分钟 30 次（滑动窗口）+ 单次最小间隔 260ms |
| 静态文件 | 防目录穿越（`path.normalize` + 前缀校验） |
| 请求体 | 限制大小（超限直接断开），JSON 解析失败静默降级 |

---

## 6. 后端架构（模块化，前端只渲染）

| 模块 | 职责 |
|---|---|
| `server.js` | HTTP 服务：静态托管、门控 API、论坛 API（透传请求头用于越权判定）、意识体 API、催更 API |
| `act2.js` | 论坛引擎：版块/帖子/回复/编辑记录/图片分析/证据/终端命令解析（剧情与谜底全部在此） |
| `act2-gate.js` | 定时开放 + 密钥 + HMAC 签名通行证（前端只拿到 `{open, remainMs}`） |
| `aware.js` | 意识体对话树 + 留言板 XSS 判定 + 跳转令牌签发（口令仅此模块持有） |
| `urge.js` | 全局催更计数器（持久化到 `data/urge.json`，重启不丢） |

与主项目的关系：主项目里 Act II 的入口在 Act I 结尾（`showContinue()` → `/act2.html`）；
本独立版直接从 `gate.html` 进入。Act I 只保留首页作落地页，Act III 未包含。

---

## 7. 常用运维命令

```bash
# 语法自检
cd backend && node --check server.js && echo syntax OK

# 启动（前台）
./start.sh                    # 或 cd backend && node server.js

# 以平台 flag 启动（模拟 CTF 部署）
GZCTF_FLAG="flag{test}" PORT=3000 node backend/server.js

# 重置催更计数
rm -f data/urge.json
```

---

## 8. 注意事项与已知限制

1. **单机假设**：会话与状态存于后端内存（催更计数除外），重启即失效；
   如需多人共用实例，需自行扩展会话隔离。
2. **门控时间**：正式开放时间为北京时间 2026-09-25 00:00:00（写死在后端），
   到点前只能倒计时或用测试密钥进入；如需复用请自行修改 `act2-gate.js`。
3. **换机失效**：未设置 `ITF_SECRET` 时签名密钥从本机材料派生，
   换机器/容器后已下发的通行证会失效（玩家重新过门控即可）。
4. **催更计数可重置**：计数存于 `data/urge.json`，删除该文件即归零。
5. **安全提醒**：本项目仅在本地/受控环境游玩。留言板 XSS 是剧情内刻意保留的
   漏洞，且输出仅回显给提交者本人；但请勿将后端直接暴露于不可信的公网环境。

---

## 9. 剧透：彩蛋速查（不想被透请跳过）

<details>
<summary>点击展开（含测试密钥 / 越权方式 / 口令 / 结局）</summary>

- **测试密钥**：`afterfuturesarg20060806`（在开放时间前提前进入）
- **管理员伪装**：`sniff-http /admin.php` 抓到期望 UA
  `GreyBook-Admin/1.0 (compat; MSIE 6.0; 内网 10.12.33.7)`，
  终端执行 `ua GreyBook-Admin/1.0` 后重载论坛即越权成功
- **越权可见**：8 楼被删楼层原文（结尾是“而且它的脸——”，打字中断）、
  9 楼两条间隔 4 分钟的编辑记录、后台幽灵会话（无 UA，创建于 2020-06-21）
- **缓存会话日志**：`/var/cache/greybook/` 下可 `cat` 出 afterfuture 于
  2020-06-21 深夜用管理员 UA 登录并删帖的记录
- **凝视时间线**：第 3/6/10/18/28/40 秒各有变化；第 10 秒图片换成“另一个版本”
  （A201 → A202），第 40 秒进入坏结局 `BAD END · 被看见的人`
- **意识体彩蛋**：终端 `whoami` → 一次性令牌跳转 `whoami.html` → 对话 3 轮
  → 留言板提交 `<script>alert(1)</script>` 触发 XSS 回显 → 得到口令
  （`GZCTF_FLAG`，未设置时为 `whoamiistrue`）
- **真实口令伏笔**：`thisisnotyou`（Act II 之后的剧情线索）
- **结局**：集齐证据分析后进入 `the lost · END`——“这个人也消失了。”

</details>

---

## 10. License / 声明

本项目为叙事游戏的 **Act II 技术演示**，仅用于学习与交流。
所有剧情、人物、论坛帖子与对话均为虚构；留言板 XSS 为剧情内刻意保留的教学演示，
请勿用于真实环境。
