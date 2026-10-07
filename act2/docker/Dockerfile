# ============================================================================
# 《in the future》 Act II —— CTF 平台提交版（单容器）
# ----------------------------------------------------------------------------
# greyBook BBS 仿真校园论坛：Node 零依赖后端 + 静态前端，一道题一个容器。
#   - 无 docker.sock、无特权容器、无第二服务；
#   - 后端零第三方依赖，无需 npm install（package.json 中的 ws 为 Act I 遗留声明）；
#   - flag 不写死在源码里：由平台通过 GZCTF_FLAG 环境变量注入，
#     全程仅存在于后端内存（aware.js 持有），前端 F12 / 源码不可见；
#   - 会话存于内存、催更计数持久化到 /app/data（容器销毁即重置）。
#
# 构建（在 act2/ 目录下，注意 -f 指向 docker/Dockerfile）：
#   docker build -f docker/Dockerfile -t ctf/web/in_the_future/act2:latest .
# 运行：
#   docker run -d -p 3000:3000 -e GZCTF_FLAG="flag{xxxxxxxx}" ctf/web/in_the_future/act2:latest
# 平台按局发放容器时无需任何额外参数（健康检查探 /health 即可）。
# ============================================================================
FROM debian:bookworm-slim

# 运行时依赖：
#   nodejs        后端（零第三方依赖，系统源版本即可，≥ bookworm 自带 Node 18）
#   tini          信号转发与僵尸进程回收
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      nodejs \
      tini \
 && rm -rf /var/lib/apt/lists/*

# ---- 应用文件（root:root，运行进程不写源码目录） ----
WORKDIR /app
COPY backend/  /app/backend/
COPY frontend/ /app/frontend/
COPY A201.jpg A202.png /app/
# ---- 催更计数持久化目录：后端运行身份可写 ----
RUN mkdir -p /app/data

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

# tini：正确转发信号、回收僵尸进程
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "/app/backend/server.js"]
