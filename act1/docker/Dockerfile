# ============================================================================
# 《in the future》 Act I —— CTF 平台提交版（单容器）
# ----------------------------------------------------------------------------
# 一道题目一个容器：
#   - "小阮旧服务器"（剧情种子 + 沙箱环境）与 Node 后端合并进同一镜像；
#   - 无 docker.sock、无 --privileged、无第二容器；
#   - ruan-server/ 目录内容只存在于镜像内部（/home/ruan），与宿主机完全隔离。
#
# 构建（在 act1/ 目录下，注意 -f 指向 docker/Dockerfile）：
#   docker build -f docker/Dockerfile -t ctf/web/in_the_future/act1:latest .
# 运行：
#   docker run -d -p 3000:3000 ctf/web/in_the_future/act1:latest
# 平台按局发放容器时无需任何额外参数（健康检查探 /health 即可）。
# ============================================================================
FROM debian:bookworm-slim

# 运行时依赖：
#   nodejs        后端
#   util-linux    setpriv（沙箱降权执行）
#   openssl/file/xxd  玩家在沙箱里"看得见"的工具（能否调用仍由白名单决定）
#   tini          信号转发与僵尸进程回收
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      nodejs \
      util-linux \
      openssl \
      file \
      xxd \
      tini \
 && rm -rf /var/lib/apt/lists/*

# ---- 沙箱用户（uid/gid 固定 1001，与 server.js 中 SANDBOX_UID/GID 一致） ----
RUN groupadd -g 1001 ruan \
 && useradd -d /home/ruan -u 1001 -g 1001 -M -s /usr/sbin/nologin ruan \
 && mkdir -p /home/ruan

# ---- "小阮旧服务器"文件系统（剧情种子，容器内唯一副本，绝不外泄） ----
# 属主 ruan；目录 700、文件 600、密文 400 —— 只有沙箱身份可见/可读。
# 容器销毁即全部重置（平台按局发容器，天然"绝不持久化"）。
COPY ruan-server/seed/ /home/ruan/
RUN chown -R ruan:ruan /home/ruan \
 && find /home/ruan -type d -exec chmod 700 {} \; \
 && find /home/ruan -type f -exec chmod 600 {} \; \
 && find /home/ruan -type f -name '*.enc' -exec chmod 400 {} \;

# ---- 后端 + 前端（root:root 750，沙箱用户不可读 → 谜底源码与种子隔离） ----
WORKDIR /app
COPY backend/ /app/
COPY frontend/ /app/frontend/
RUN chown -R root:root /app \
 && chmod 750 /app \
 && find /app -type f -exec chmod 640 {} \; \
 && chmod 750 /app /app/frontend \
 && find /app/frontend -type d -exec chmod 750 {} \;

ENV NODE_ENV=production
ENV PORT=3000
ENV SANDBOX_UID=1001
ENV SANDBOX_GID=1001

EXPOSE 3000

# tini：正确转发信号、回收僵尸进程（沙箱命令超时被杀后不留残骸）
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "/app/server.js"]
