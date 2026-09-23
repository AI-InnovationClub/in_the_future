# 《in future》· CTF Web 叙事游戏

> 深夜 01:47，seasons 打开改装随身电脑「灰机」（greyOS），在老式聊天软件
> CHAT-LEGACY v2.4 上，看到五年前失踪的青梅竹马「阿阮」突然上线……

一个以**沉浸叙事 + 真实命令注入沙箱**为核心的 Web 向 CTF 题目集。玩家在网页版
终端模拟器中体验剧情、翻阅文件系统、进入聊天室；当在聊天输入框触发注入特征后，
后端会真实降权进入同容器内的“小阮旧服务器”沙箱，玩家自此在受限 shell 中解谜。

本幕的核心不是“解谜难度”，而是**沉浸的节奏与延时的呼吸感**——每一次
“对方正在输入……”，每一行逐字出现的消息，都是叙事的一部分。

---

## 目录结构

```
in_the_future/
├── .gitlab-ci.yml        # GitLab CI：自动构建并推送每个 act 的镜像
├── act1/                 # 第一幕（详见 act1/README.md）
│   ├── frontend/         # 前端（单文件 HTML，内联 CSS+JS，可脱离后端跑主线）
│   │   ├── index.html
│   │   └── act2.html     # 下一幕预告页
│   ├── backend/          # Node.js 后端（零第三方依赖，纯内置模块）
│   │   ├── server.js     # 游戏 API + 同容器降权沙箱（setpriv）
│   │   ├── game.js       # 游戏状态机（剧情/谜底在后端，前端只渲染）
│   │   ├── diary.js      # 日记解密剧情模块（谜底文本后端独占）
│   │   └── package.json
│   ├── ruan-server/seed/ # “小阮旧服务器”的剧情种子（仅存在于镜像内）
│   ├── docker/Dockerfile # ★ 单容器镜像（CTF 平台提交用）
│   ├── docker-compose.yml
│   └── README.md         # 第一幕详细说明（玩法/彩蛋/安全设计）
└── README.md             # ← 本文件
```

> 每个 `act*/` 是一个**独立、可单独提交**的题目；镜像仓库固定为项目路径，
> act 名放进 tag（见下方“镜像与 CI”）。

---

## 快速开始

### 方式 A：docker compose 一键（本地体验推荐）

```bash
cd act1
docker compose up --build
# 浏览器打开 http://localhost:3000/
```

### 方式 B：手工构建 / CTF 平台提交

```bash
cd act1
# 构建（-f 指向 docker/Dockerfile，构建上下文是 act1/ 目录）
docker build -f docker/Dockerfile -t ctf/web/in_the_future/act1:latest .

# 运行（无需任何特殊参数/挂载/特权）
docker run -d -p 3000:3000 ctf/web/in_the_future/act1:latest
```

CTF 平台只需要：

- **暴露端口**：`3000`（TCP，HTTP）
- **健康检查**（可选）：`GET /health` 返回 `ok`
- **不需要**：`docker.sock`、`--privileged`、环境变量、第二容器

### 方式 C：本地调试（不进容器）

```bash
cd act1/backend
node server.js          # 需要本机有 nodejs / util-linux(setpriv) / openssl / file / xxd
# 浏览器打开 http://localhost:3000/
```

> 本地调试时后端以你自己的用户身份运行，`setpriv` 降权目标（uid 1001）可能不存在，
> 此时注入分支会提示沙箱未就绪——完整体验请用容器方式。

---

## 环境要求

| 体验范围 | 需要的软件 |
|---|---|
| 剧情前期（开机/登录/文件系统/聊天/普通分支） | 任意现代浏览器 |
| 隐藏分支（命令注入 → 降权沙箱） | 上述浏览器 + 本镜像（内含 Node.js） |
| 构建镜像 | Docker ≥ 20.10（构建后运行无需任何特殊权限） |

后端**零 npm 依赖**（仅 Node 内置模块），构建过程无需联网拉包（基础镜像除外）。

---

## 镜像与 CI

`.gitlab-ci.yml` 会扫描所有 `act*/docker/Dockerfile`，为每个 act 构建一个镜像并推送：

| 源文件 | 产出镜像 |
|---|---|
| `act1/docker/Dockerfile` | `$CI_REGISTRY_IMAGE:act1-latest` |
| `actN/docker/Dockerfile` | `$CI_REGISTRY_IMAGE:actN-latest` |

- 构建上下文为 `actN/` 目录本身（Dockerfile 中 `COPY ruan-server/ backend/ frontend/` 均相对该目录）。
- 仅在 `main` 分支触发。
- 因私有 registry 不支持 buildx 的 attestation/provenance manifest，构建时显式
  `--provenance=false --sbom=false`，否则 push 会报 `blob unknown to registry`。

**新增一幕**：新建 `actN/` 目录，放入 `frontend/`、`backend/`、`ruan-server/seed/`
与 `docker/Dockerfile`，CI 会自动识别并构建，无需修改 `.gitlab-ci.yml`。

---

## 单容器安全设计

为适配 CTF 平台“**一道题目一个容器**”的约束，题目采用**单容器架构**：不再需要
docker.sock 挂载、特权容器或第二镜像；`ruan-server/` 内容只存在于镜像内部，与宿主机
完全隔离。平台按局发放容器（一人一容器），**容器销毁即一切重置**，天然满足“绝不持久化”。

**镜像内的“双世界”：**

| 路径 | 属主/权限 | 说明 |
|---|---|---|
| `/app`（后端源码 + 前端） | `root:root 750` | 沙箱用户**读不到**，隔离谜底源码 |
| `/home/ruan`（剧情种子） | `ruan:ruan 700`（密文 400） | 只有沙箱身份可见，唯一副本在镜像内 |

**执行隔离**（由 `backend/server.js` 在进程层强制，运行时不可弱化）：

```
setpriv --clear-groups --reuid 1001 --regid 1001
        --bounding-set=-all --no-new-privs   # 降权执行，无 capabilities
```

- **无 shell**：`execFile` 直接 exec 白名单二进制（无解释层，杜绝 shell 注入）
- **最小环境变量**：仅 `PATH/HOME/LANG/TERM/PWD`，**不透传容器环境**
  （平台注入的 FLAG 等环境变量不会泄露给沙箱进程）
- **cwd 钳制**：工作目录由后端维护，强制落在 `/home/ruan` 内（越界直接拒绝）
- **命令白名单**：`ls, cat, whoami, pwd, echo, id, date, wc, head, tail, file, xxd, base64, openssl`
- **禁止**：`rm, wget, curl, bash, sh, python, nc, ssh, mkfs` 等；禁止 `..` 穿越、伪装参数；
  命令总长 ≤ 200 字符
- **入口进程**：`tini` 作为 PID 1，正确转发信号、回收僵尸进程

> 详细的安全阶段说明、玩法与彩蛋请见 **[act1/README.md](act1/README.md)**。

---

## 许可证 / 声明

本项目为叙事游戏的**技术演示**，仅用于学习与交流。所有剧情、人物、对话均为虚构；
容器中的密钥与“后门”均为剧情道具，请勿用于真实环境。本项目仅在本地/受控环境游玩，
请勿将后端直接暴露于不可信的公网环境。
