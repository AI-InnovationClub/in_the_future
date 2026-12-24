# 《in future》· CTF Web 叙事游戏

<p align="center">
  <img src="assets/lockup.svg" alt="in the future — CTF Web narrative" width="760">
</p>

> 深夜 01:47，seasons 打开改装随身电脑「灰机」（greyOS），在老式聊天软件
> CHAT-LEGACY v2.4 上，看到五年前失踪的青梅竹马「阿阮」突然上线……

一个以**沉浸叙事 + 真实漏洞沙箱**为核心的 Web 向 CTF 题目集。每幕是一个
独立、可单独提交的题目：

- **Act I** — 网页版终端模拟器：开机、登录、翻文件系统、进入聊天室；
  在聊天输入框触发命令注入特征后，后端真实降权进入同容器内的
  “小阮旧服务器”沙箱，玩家自此在受限 shell 中解谜。
- **Act II（the lost）** — 仿真校园论坛：翻旧帖、分析监控截图、在页面内置
  终端里检索缓存；收集证据、伪装管理员越权，直至揭开“图片自己会动”的真相。

每幕的核心都不是“解谜难度”，而是**沉浸的节奏与延时的呼吸感**——每一次
“对方正在输入……”，每一行逐字出现的消息，都是叙事的一部分。

---

## 目录结构

```
in_the_future/
├── .gitlab-ci.yml        # GitLab CI：自动构建并推送每个 act 的镜像
├── .github/workflows/build.yml # GitHub Actions：同样构建并推送各幕镜像
├── .ci/build-images.sh   # 两套 CI 共用的构建与推送脚本
├── act1/                     # 第一幕（详见 act1/README.md）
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
│   └── README.md         # 第一幕详细说明（玩法/安全设计/彩蛋）
├── act2/                 # 第二幕 the lost（独立可运行，详见 act2/README.md）
│   ├── A201.jpg / A202.png  # 监控截图道具（原始版 / “图片自己变了”版）
│   ├── frontend/         # 落地页 + 入口门控页 + 论坛主页 + 意识体彩蛋页
│   │   ├── index.html    #   首页落地页
│   │   ├── gate.html     #   入口校验页（倒计时 + 密钥，从这里进）
│   │   ├── act2.html     #   论坛主页（BBS + 终端 + 图片检视 + 记录板）
│   │   └── whoami.html   #   彩蛋页（对话树 + 留言板 XSS）
│   ├── backend/          # Node.js 后端（零第三方依赖，纯内置模块）
│   │   ├── server.js     # HTTP 服务：静态托管 + Act II API
│   │   ├── act2.js       # 论坛引擎（剧情/谜底全部在后端）
│   │   ├── act2-gate.js  # 入口门控：定时开放 + 密钥 + 签名通行证
│   │   ├── aware.js      # 意识体彩蛋（XSS 判定 + 跳转令牌）
│   │   ├── urge.js       # 催更计数器（全局共享 + 限流）
│   │   └── package.json
│   ├── data/urge.json    # 催更计数持久化（运行时自动生成）
│   ├── start.sh / start.bat  # 独立版启动脚本
│   ├── docker/Dockerfile # ★ 单容器镜像（CTF 平台提交用）
│   └── README.md         # 第二幕详细说明（玩法/安全设计/彩蛋）
└── README.md             # ← 本文件
```

> 每个 `act*/` 是一个**独立、可单独提交**的题目；镜像仓库固定为项目路径，
> act 名放进 tag（见下方“镜像与 CI”）。Act II 已提供 `act2/docker/Dockerfile`，
> CI 会自动识别并构建。

---

## 快速开始

### 方式 A：docker compose 一键（项目根目录，本地体验推荐）

```bash
# 全部一起起（端口错开，互不冲突）
docker compose up --build

# 或只起其中一幕
docker compose up --build act1    # → http://localhost:3000/
docker compose up --build act2    # → http://localhost:3001/gate.html
```

### 方式 B：手工构建 / CTF 平台提交

```bash
# Act I（构建上下文是 act1/ 目录，-f 指向 docker/Dockerfile）
cd act1
docker build -f docker/Dockerfile -t ctf/web/in_the_future/act1:latest .
docker run -d -p 3000:3000 ctf/web/in_the_future/act1:latest

# Act II（同样方式，入口为 /gate.html）
cd act2
docker build -f docker/Dockerfile -t ctf/web/in_the_future/act2:latest .
docker run -d -p 3000:3000 ctf/web/in_the_future/act2:latest
```

CTF 平台只需要：

- **暴露端口**：`3000`（TCP，HTTP）
- **健康检查**（可选）：`GET /health` 返回 `ok`
- **动态 flag**（可选）：环境变量 `GZCTF_FLAG`
  （Act I 成功解密日记时回显；Act II 由留言板 XSS 回显）
- **不需要**：`docker.sock`、`--privileged`、第二容器

### 方式 C：本地调试（不进容器）

```bash
# Act I（完整体验请用容器方式：本地 setpriv 降权目标 uid 1001 可能不存在）
cd act1/backend && node server.js

# Act II（无需 Docker，Node.js ≥ 18 即可）
cd act2 && ./start.sh
# 入口: http://localhost:3000/gate.html
```

> 本地调试时后端以你自己的用户身份运行。Act I 的注入分支在沙箱未就绪时
> 会提示不可用——完整体验请用容器方式。

---

## 环境要求

| 体验范围                                       | 需要的软件                                    |
| ---------------------------------------------- | --------------------------------------------- |
| Act I 前期（开机/登录/文件系统/聊天/普通分支） | 任意现代浏览器                                |
| Act I 隐藏分支（命令注入 → 降权沙箱）         | 上述浏览器 + act1 镜像（内含 Node.js）        |
| Act II 全部剧情（论坛/终端/图片检视/彩蛋）     | 任意现代浏览器 + Node.js ≥ 18                |
| 构建镜像（Act I / Act II）                     | Docker ≥ 20.10（构建后运行无需任何特殊权限） |

两幕后端均**零 npm 依赖**（仅 Node 内置模块），构建/启动无需联网拉包。

---

## 镜像与 CI

`.gitlab-ci.yml` 和 `.github/workflows/build.yml` 共用 `.ci/build-images.sh`，
扫描 `act*/docker/Dockerfile`，为每个 act 构建一个镜像并推送：

| 源文件                     | GitLab CI                          | GitHub Actions                                          |
| -------------------------- | ---------------------------------- | ------------------------------------------------------- |
| `act1/docker/Dockerfile` | `$CI_REGISTRY_IMAGE:act1-latest` | `ghcr.io/ai-innovationclub/in_the_future:act1-latest` |
| `act2/docker/Dockerfile` | `$CI_REGISTRY_IMAGE:act2-latest` | `ghcr.io/ai-innovationclub/in_the_future:act2-latest` |
| `actN/docker/Dockerfile` | `$CI_REGISTRY_IMAGE:actN-latest` | `ghcr.io/ai-innovationclub/in_the_future:actN-latest` |

- 构建上下文为 `actN/` 目录本身（Dockerfile 中 `COPY ruan-server/ backend/ frontend/` 均相对该目录）。
- 仅在 `main` 分支触发。
- 因私有 registry 不支持 buildx 的 attestation/provenance manifest，构建时显式
  `--provenance=false --sbom=false`，否则 push 会报 `blob unknown to registry`。

**GitHub Actions** 使用内置的 `GITHUB_TOKEN` 推送到 GitHub Container Registry（GHCR）。
镜像路径根据当前 GitHub 仓库名自动生成并转为小写，仓库需有对应 GHCR 包的写权限。

**GitLab CI** 使用项目自带的 Registry 凭据。项目需启用 Container Registry，
并配置支持 TLS DinD 的特权 Docker Runner（共享 `/certs/client`）。

**新增一幕**：新建 `actN/` 目录，放入 `frontend/`、`backend/`、`ruan-server/seed/`
与 `docker/Dockerfile`，两个 CI 都会自动识别并构建，无需修改流水线配置。

---

## 单容器安全设计（Act I）

为适配 CTF 平台“**一道题目一个容器**”的约束，Act I 采用**单容器架构**：不再需要
docker.sock 挂载、特权容器或第二镜像；`ruan-server/` 内容只存在于镜像内部，与宿主机
完全隔离。平台按局发放容器（一人一容器），**容器销毁即一切重置**，天然满足“绝不持久化”。

**镜像内的“双世界”：**

| 路径                        | 属主/权限                     | 说明                                   |
| --------------------------- | ----------------------------- | -------------------------------------- |
| `/app`（后端源码 + 前端） | `root:root 750`             | 沙箱用户**读不到**，隔离谜底源码 |
| `/home/ruan`（剧情种子）  | `ruan:ruan 700`（密文 400） | 只有沙箱身份可见，唯一副本在镜像内     |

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

---

## 各幕共通的判定原则

- **谜底与判定全部在后端**：密码、密钥、注入特征、越权方式、剧情分支，
  前端只负责渲染，F12 看不到任何谜底。
- **flag 由环境变量注入**：`GZCTF_FLAG` 未设置时回退为本地调试占位值
  （Act I `flag{TEST_FLAG}` / Act II `whoamiistrue`），仅存在于后端内存。
- **绝不持久化**：会话存于后端内存（Act II 的催更计数除外），容器销毁即一切重置。

> 详细的安全阶段说明、玩法与彩蛋请见各幕 README：
> **[act1/README.md](act1/README.md)** · **[act2/README.md](act2/README.md)**。

---

## 许可证 / 声明

本项目为叙事游戏的**技术演示**，仅用于学习与交流。所有剧情、人物、对话均为虚构；
容器中的密钥与“后门”、论坛中刻意保留的 XSS 均为剧情/教学道具，请勿用于真实环境。
本项目仅在本地/受控环境游玩，请勿将后端直接暴露于不可信的公网环境。
