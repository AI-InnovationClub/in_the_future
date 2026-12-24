# 《in future》— Act I

<img src="frontend/site-logo.svg" alt="Act I 灰机标志" width="112" height="112">

网页版终端模拟叙事游戏。深夜 01:47，seasons 打开改装随身电脑「灰机」（greyOS），
在老式聊天软件 CHAT-LEGACY v2.4 上，看到五年前失踪的青梅竹马「阿阮」突然上线……

本幕剧情核心不是“解谜难度”，而是**沉浸的节奏与延时的呼吸感**：
每一次“对方正在输入……”、每一行逐字出现的消息，都是叙事的一部分。

> **单容器架构**：为适配 CTF 平台“**一道题目一个容器**”的约束，原“backend + 独立
> 小阮服务器容器”的双容器架构已合并为**单容器**。不需要 docker.sock 挂载、
> 特权容器或第二镜像；`ruan-server/` 目录内容只存在于镜像内部，与宿主机完全隔离。

---

## 1. 项目结构

```
in-the-future-act1/
├── frontend/
│   ├── index.html            # 主页面（内联 CSS+JS，可脱离后端体验主线剧情）
│   └── act2.html             # Act II 预告页
├── backend/
│   ├── server.js             # Node.js 后端：游戏 API + 同容器降权沙箱（setpriv）
│   ├── game.js               # 游戏状态机（剧情/谜底全部在后端，前端只渲染）
│   ├── diary.js              # 日记解密剧情模块（后端独占，谜底文本 + flag 输出）
│   └── package.json          # 零第三方依赖（纯 Node 内置模块）
├── ruan-server/
│   └── seed/                 # “小阮旧服务器”的文件系统（剧情种子，仅存于镜像内）
│       ├── readme.txt        #   提示“密钥是你网名的含义”
│       ├── diary/            #   entry_01/02/03.txt.enc（openssl AES-128-CBC）
│       ├── projects/         #   time_lock.c / legacy_chat_mod.c / grey_patch.diff
│       ├── notes_encrypted/  #   2019_keys.enc
│       └── .ssh/authorized_keys
├── docker/
│   └── Dockerfile            # ★ 单容器镜像（CTF 平台提交用）
└── README.md
```

---

## 2. 环境要求

| 体验范围 | 需要的软件 |
|---|---|
| Act I 前期（开机/登录/文件系统/聊天/普通分支） | 任意现代浏览器 |
| Act I 隐藏分支（命令注入 → 降权沙箱） | 上述浏览器 + 本镜像（内含 Node.js） |
| 构建镜像 | Docker ≥ 20.10（构建后运行无需任何特殊权限） |

> 后端**零 npm 依赖**（仅 Node 内置模块），构建过程无需联网拉包（基础镜像除外）。

---

## 3. 快速开始

### 方式 A：docker compose 一键（本地体验推荐）

在**项目根目录**（act1 的上一级）执行：

```bash
docker compose up --build act1
# 打开浏览器 http://localhost:3000/
```

### 方式 B：手工构建 / CTF 平台提交

```bash
# 构建（在 act1/ 目录下，注意 -f 指向 docker/Dockerfile）
docker build -f docker/Dockerfile -t ctf/web/in_the_future/act1:latest .

# 运行（无需任何特殊参数/挂载/特权）
docker run -d -p 3000:3000 ctf/web/in_the_future/act1:latest
```

CTF 平台只需：

- **暴露端口**：`3000`（TCP，HTTP）
- **健康检查**（可选）：`GET /health` 返回 `ok`
- **动态 flag**（可选）：通过环境变量 `GZCTF_FLAG` 注入；未设置时后端回显占位
  `flag{TEST_FLAG}`，仅用于本地调试
- **不需要**：docker.sock、`--privileged`、第二容器

### 方式 C：本地调试（不进容器）

```bash
cd backend
node server.js
# 前提：本机装有 nodejs / util-linux(setpriv) / openssl / file / xxd
# 打开 http://localhost:3000/
```

本地调试时后端以你自己的用户身份运行，`setpriv` 降权目标（uid 1001）可能不存在，
此时注入分支会提示沙箱未就绪——完整体验请用容器方式。

---

## 4. 玩法与触发条件

### 主线流程

1. **开机**：任意按键 → 启动日志 → `login:` 输入 `seasons`
2. **密码**：正确密码为 `march`（阿阮失踪的月份）。试错 1 次无提示；2 次提示
   `Hint: season she left.`；第 3 次自动填入并登录成功。
3. **文件系统**：`~$` 支持 `ls [-la]`、`cat <file>`、`history`、`clear`、`./tools/chat_client`
   试试：`cat notes.txt`、`cat .callsign`、`cat .recovery_token`、`ls -la`、`history`
4. **聊天**：`./tools/chat_client` 启动 CHAT-LEGACY v2.4
   - 观察阿阮从 `○ [offline]` → `● [online]`（绿色 `#00ff41`）
   - 等待 `is typing...`，消息逐字出现
   - 文件卡片 `[FILE] untitled.wav` 出现后：
     - 按 **Y** 接收 → 下载进度 47% → 100% 结尾
     - 按 **N** 拒绝 → 她留下一句“你不收？那你自己来拿。老地方。今晚。” 结尾
     - 直接**打字** → “你打的字我收得到。但我不是她。我是她让我找你的人。” 结尾

### 隐藏分支（命令注入 → 真实降权沙箱）

在**聊天输入框**输入包含以下任一特征的内容即可触发：

```
; | ` $( && / cd␣ ls␣ cat␣ rm␣ wget curl
```

触发后：

- 显示输入校验报错与调试信息泄露（`chatd.c:142 - system() ...`）
- 屏幕**红色闪烁 1 秒** → 注入横幅 → 连接“小阮的旧服务器”
- 进入蓝色（`#00aaff`）远程 shell：`seasons@ruan-server:~$`
  可执行：`ls`、`cat readme.txt`、`cat .ssh/authorized_keys`、
  `cat diary/entry_01.txt.enc`、`whoami` 等
- 解开日记口令后 `exit` 断开连接，回到本地绿色 shell，进入统一结尾画面
- **成功解密第一篇日记即视为通关**：后端吐出平台注入的 `GZCTF_FLAG`

---

## 5. 单容器安全设计

旧版为“每会话一个独立 alpine 容器（docker exec）”。单容器版在**同一镜像内**
用 Linux 身份与权限实现同等隔离。平台按局发放容器（一人一容器），
容器销毁即一切重置——天然满足“绝不持久化”。

**镜像内的“双世界”：**

| 路径 | 属主/权限 | 说明 |
|---|---|---|
| `/app`（后端源码+前端） | `root:root 750` | 沙箱用户**读不到**，隔离谜底源码 |
| `/home/ruan`（剧情种子） | `ruan:ruan 700`（密文 400） | 只有沙箱身份可见，唯一副本在镜像内 |

**执行隔离（由 `backend/server.js` 在进程层强制，运行时不可弱化）：**

```
setpriv --clear-groups --reuid 1001 --regid 1001
        --bounding-set=-all --no-new-privs   # 降权执行，无 capabilities
```

- **无 shell**：`execFile` 直接 exec 白名单二进制（无解释层，杜绝 shell 注入）
- **最小环境变量**：仅 `PATH/HOME/LANG/TERM/PWD`，**不透传容器环境**
  （平台注入的 FLAG 等环境变量不会泄露给沙箱进程）
- **cwd 钳制**：工作目录由后端维护，强制落在 `/home/ruan` 内（越界直接拒绝）

**命令过滤（绝不把玩家原始输入拼进 shell 字符串）：**

- **白名单**：`ls, cat, whoami, pwd, echo, id, date, wc, head, tail, file, xxd, base64, openssl`
- **禁止**：`rm, wget, curl, bash, sh, python, nc, ssh, mkfs` 等（不在白名单一律拒绝）
- **参数过滤**：禁止 `..` 路径穿越；禁止以 `-` 开头的伪装参数；命令总长 ≤ 200 字符
- **remote cd**：路径字符集白名单 + 规范化后强制钳制在 `/home/ruan` 内

**入口进程：**

- `tini` 作 PID 1：正确转发信号、回收僵尸进程（沙箱命令超时被杀后不留残骸）

---

## 6. 前端架构（模块化，预留扩展接口）

`frontend/index.html` 内置以下类（单文件、无构建步骤，便于直接打开）：

| 类 | 职责 | 预留接口 |
|---|---|---|
| `BootSequence` | 开机流程与延时、登录/密码逻辑（3 次试错） | — |
| `FileSystem` | 纯 JS 对象模拟本地文件系统（`ls/cat` 数据源） | `syncToServer()`（后续同步存档） |
| `Shell` | 本地命令解析执行、`history` 伏笔、`onCommandExecuted` 钩子 | `onCommandExecuted`（埋点/成就） |
| `ChatClient` | 聊天 UI、上线延时序列、`is typing...`、逐字消息、注入特征检测 | — |
| `RemoteServer` | 远程 shell UI 层（蓝色配色区分环境） | `connectRealBackend()`（替换真实握手） |
| `StateManager` | 会话状态（仅内存）；`localStorage` 存档 | `saveToDB()` / `loadFromDB()`（后续接库） |
| `NetworkManager` | 统一网络入口；第一幕返回 mock | 替换为真实 API |

**第一幕可完全脱离后端运行**；触发注入分支后由后端接管（`/api/game`）。

---

## 7. 常用运维命令

```bash
# 语法自检
cd backend && npm run check

# 构建 & 运行（compose 已移至项目根目录，统一编排全部幕）
docker compose up --build act1      # 项目根目录下执行
# 或：docker build -f docker/Dockerfile -t ctf/web/in_the_future/act1:latest .

docker compose logs -f act1         # 查看后端日志

# 进入容器排查（可选）
docker exec -it itf-act1 /bin/bash
```

---

## 8. 注意事项与已知限制

1. **单玩家假设**：本版按 CTF 平台“一题一容器、一容器一人”设计。游戏会话
   存于后端内存（不持久化）；如需多人共用同一容器实例，需自行扩展会话隔离。
2. **容器重启**：后端重启后内存会话失效，前端会提示“会话已失效”并引导刷新重开。
3. **种子文件不可变**：`/home/ruan` 里的剧情种子随镜像分发，玩家在沙箱内的
   操作不会污染其他会话（本就没有其他会话）；容器销毁即重置。
4. **沙箱命令全部只读**：白名单命令均不写文件；`--bounding-set=-all` +
   非 root 身份决定了即使白名单出现意外也无法提权或破坏系统。
5. **安全提醒**：本项目仅在本地/受控环境游玩。沙箱已严格降权，
   但请勿将后端直接暴露于不可信的公网环境。

---

## 9. 剧透：彩蛋速查（不想被透请跳过）

<details>
<summary>点击展开（含密码 / 密文口令 / 后门提示）</summary>

- **登录密码**：`march`（三月，阿阮失踪月份）
- **`.recovery_token` 明文**：`recovery_key_2019`
- **`.callsign`**：`seasons` + “万物皆会轮回，但春天每次都不一样。—— 阿阮, 2018.04”
- **`history` 伏笔**：最旧一条 `rm -rf /backup/*`（当年他清空过备份）
- **远程容器 `readme.txt`**：提示“密钥是你网名的含义” → `seasons`
- **日记解密**：剧情文本由后端 `diary.js` 独占（`backend/diary.js`），
  玩家在远程 shell 中执行 `openssl enc -d -aes-128-cbc -in diary/entry_01.txt.enc
  -pass pass:seasons` 即可逐段解出（口令判定在后端，seed 中的密文为氛围道具）。
  `openssl` 命令由后端拦截应答，实现“时间锁”：只有前半段可读，后半段永远 SEALED。
- **`projects/grey_patch.diff`**：解释 daemon 的“维护钩子”是后门来源
- **结尾两句**：`seasons change, but they return.` / `In the future, your messages will reach the right person.`

</details>

---

## 10. License / 声明

本项目为叙事游戏的 **Act I 技术演示**，仅用于学习与交流。
所有剧情、人物、对话均为虚构；容器中密钥与“后门”均为剧情道具，请勿用于真实环境。
