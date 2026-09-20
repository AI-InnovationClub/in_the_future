# 《in the future》— Act I（第一幕）

网页版终端模拟叙事游戏。深夜 01:47，seasons 打开改装随身电脑「灰机」（greyOS），
在老式聊天软件 CHAT-LEGACY v2.4 上，看到五年前失踪的青梅竹马「阿阮」突然上线……

> 本幕剧情核心不是“解谜难度”，而是**沉浸的节奏与延时的呼吸感**：
> 每一次“对方正在输入……”、每一行逐字出现的消息，都是叙事的一部分。

---

## 1. 项目结构

```
in-the-future-act1/
├── frontend/
│   └── index.html              # 主页面（内联 CSS+JS，可直接双击打开，纯前端体验 Act I 前期）
├── backend/
│   ├── server.js               # Node.js 后端：WebSocket + 隔离 Docker 容器管理（阶段五）
│   ├── package.json
│   └── Dockerfile              # backend 运行镜像
├── docker/
│   ├── ruan-server.Dockerfile  # 小阮旧服务器镜像（alpine:3.20，预置 seed 文件）
│   └── seed/                   # 容器内 /home/ruan 的预置文件
│       ├── readme.txt
│       ├── diary/              # entry_01/02/03.txt.enc（AES-128-CBC 假密文，openssl 格式）
│       ├── projects/           # time_lock.c / legacy_chat_mod.c / grey_patch.diff
│       ├── notes_encrypted/    # 2019_keys.enc
│       ├── .ssh/authorized_keys
│       └── .git/               # 假 git 目录（剧情彩蛋）
├── docker-compose.yml          # 一键编排（backend + 构建 ruan 镜像）
└── README.md                   # 本文件
```

---

## 2. 环境要求

| 体验范围 | 需要的软件 |
|---|---|
| Act I 前期（阶段一 ~ 阶段四：开机/登录/文件系统/聊天/普通分支） | 任意现代浏览器（Chrome / Edge / Firefox / Safari） |
| Act I 隐藏分支（阶段五：命令注入 → 真实 Docker 容器） | 上述浏览器 + **Node.js ≥ 18** + **Docker ≥ 20.10** |
| 一键编排（推荐，免去手工构建） | Docker Compose v2 |

> 没有 Docker 也能完整体验隐藏分支：前端会自动检测后端是否可用，若不可用则进入
> **内置演示模式**（本地仿真远程 shell，离线体验注入剧情）。

---

## 3. 快速开始（三种方式，任选其一）

### 方式 A：纯前端（零依赖，立刻玩）
直接用浏览器打开 `frontend/index.html` 即可体验 **阶段一 ~ 阶段四** 全部流程，
以及隐藏分支的 **演示模式**（不接真实容器）。

### 方式 B：docker compose 一键（推荐，含真实容器）
在项目根目录执行：
```bash
docker compose up --build
# 打开浏览器
#   http://localhost:3000/
```

### 方式 C：手工分步（便于调试）
```bash
# 1) 构建小阮服务器镜像
docker build -t in-the-future/ruan-server:latest \
  -f docker/ruan-server.Dockerfile docker

# 2) 启动后端（需能访问 Docker：默认挂载 /var/run/docker.sock）
cd backend
npm install
node server.js
# 打开 http://localhost:3000/
```

---

## 4. 玩法与触发条件

### 主线流程
1. **开机**：任意按键 → 启动日志 → `login:` 输入 `seasons`
2. **密码**：正确密码为 `march`（阿阮失踪的月份）。试错 1 次无提示；2 次提示
   `Hint: the season she left.`；第 3 次自动填入并登录成功。
3. **文件系统**：`~$` 支持 `ls [-la]`、`cat <file>`、`history`、`clear`、`./tools/chat_client`
   - 试试：`cat notes.txt`、`cat .callsign`、`cat .recovery_token`、`ls -la`、`history`
4. **聊天**：`./tools/chat_client` 启动 CHAT-LEGACY v2.4
   - 观察阿阮从 `○ [offline]` 变为 `● [online]`（绿色 `#00ff41`）
   - 等待 `is typing...`，消息逐字出现
   - 文件卡片 `[FILE] untitled.wav` 出现后：
     - 按 **Y** 接收 → 下载进度 47% → 100% → 结尾
     - 按 **N** 拒绝 → 她留下一句“你不收？那你自己来拿。老地方。今晚。” → 结尾
     - 直接**打字** → “你打的字我收得到。但我不是她。我是她让我找你的人。” → 结尾

### 隐藏分支（命令注入 → 真实 Docker）
在**聊天输入框**输入包含以下任一特征的内容即可触发：
```
;  |  `  $(  &&  /  cd␣  ls␣  cat␣  rm␣  wget  curl
```
触发后：
- 显示输入校验报错与调试信息泄露（`chatd.c:142 - system() ...`）
- 屏幕**红色闪烁 1 秒** → 注入横幅 → 连接远程服务器
- 进入蓝色（`#00aaff`）远程 shell：`seasons@ruan-server:~$`
  - 可执行：`ls`、`cat readme.txt`、`cat .ssh/authorized_keys`、
    `cat diary/entry_01.txt.enc`、`whoami` 等
  - 等待 5 秒后连接断开，回到本地绿色 shell，进入统一结尾画面

---

## 5. 容器与后端安全设计（阶段五）

每个玩家注入会话 = **一台独立临时容器** `ruan-<sessionId>`，多人互不干扰。

**运行时限制（`docker run` 由 `backend/server.js` 强制传入）：**
```
--network none                      # 完全断网，禁止外联
--read-only                         # 根文件系统只读
--tmpfs /tmp:rw,size=16m            # 仅 /tmp 可写，限额 16MB
--tmpfs /home/ruan:rw,size=32m      # 仅玩家目录可写，限额 32MB
--memory=128m --memory-swap=128m    # 内存与交换封顶
--cpus=0.5                          # CPU 配额
--pids-limit=128                    # 进程数上限
--cap-drop=ALL                      # 去除全部 Linux capabilities
--security-opt=no-new-privileges    # 禁止提权
-u ruan                             # 非 root 用户运行
```

**命令过滤（绝不把玩家原始输入拼进 shell 字符串）：**
- **白名单**：`ls, cat, whoami, pwd, echo, id, date, wc, head, tail, file, xxd, base64, openssl`
- **禁止**：`rm, wget, curl, bash, sh, python, nc, ssh, mkfs` 等（不在白名单一律拒绝）
- **参数过滤**：禁止 `..` 路径穿越；禁止以 `-` 开头的伪装参数；命令总长 ≤ 200 字符
- 实现方式：`child_process.execFile` + 参数数组，杜绝 shell 注入

**生命周期：**
- 连接建立时创建容器；断开或 **30 分钟无活动**自动 `docker rm -f` 销毁
- 会话映射存于内存 `Map`，**不持久化**；容器以 `--rm` 启动，崩溃即清理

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
| `NetworkManager` | 统一网络入口；第一幕返回 mock，探测 `/ws` 可用性 | 替换为真实 API/WebSocket |

> **第一幕可完全脱离后端运行**；仅在触发注入分支且需要“真实容器”时才依赖后端 + Docker。

---

## 7. 常用运维命令

```bash
# 语法自检
cd backend && npm run check

# 查看正在运行的玩家容器（应只有 ruan-<id>）
docker ps --filter "name=ruan-"

# 手动清理所有玩家容器（应急）
docker rm -f $(docker ps -aq --filter "name=ruan-")

# 查看后端日志（compose）
docker compose logs -f backend
```

---

## 8. 注意事项与已知限制

1. **Docker 访问**：`backend` 通过挂载 `/var/run/docker.sock` 管理容器。
   - Linux：确认当前用户加入 `docker` 组，或直接使用 root 运行 compose。
   - Windows / macOS：使用 Docker Desktop（compose 已自动兼容）。
2. **离线依赖（ws）**：若目标环境无法 `npm install`，可将已下载的 `ws` 模块目录
   拷贝进 `backend/node_modules`（本地 `npm install ws` 后打包上传即可），
   `server.js` 会在缺少 `ws` 时降级为“仅静态托管”，前端自动进入演示模式。
3. **演示模式**：隐藏分支在前端**无后端**时会进入本地仿真的远程 shell，
   体验与真实容器一致（仅无法真实执行 `docker exec`）。适合快速预览剧情。
4. **存档**：`Save state to local? [Y/N]` 会把当前状态写入浏览器 `localStorage`；
   选择 `N` 会清除。正式的多端同步存档将在后续章节接入 `saveToDB()`。
5. **安全提醒**：本项目仅在本地/受控环境游玩。容器已严格限制网络与权限，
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
- **日记密文**：`openssl enc -aes-128-cbc -d -in diary/entry_01.txt.enc -pass pass:seasons_seasons_`
  （演示用 16 字节口令：`seasons_seasons_`；容器内 `openssl` 在白名单，可自行解密）
- **`projects/grey_patch.diff`**：解释 daemon 的“维护钩子”是后门来源
- **结尾两句**：`seasons change, but they return.` / `In the future, your messages will reach the right person.`

</details>

---

## 10.  License / 声明

本项目为叙事游戏的 **Act I 技术演示**，仅用于学习与交流。
所有剧情、人物、对话均为虚构；容器中密钥与“后门”均为剧情道具，请勿用于真实环境。
