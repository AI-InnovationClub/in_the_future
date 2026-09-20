# ============================================================================
# 小阮旧服务器镜像（alpine:3.20）——《in the future》Act I 阶段五
# ----------------------------------------------------------------------------
# 预置 /home/ruan 目录结构与“假密文”文件，并创建非 root 用户 ruan。
# 注意：运行时的严格安全限制（--network none / --read-only / --cap-drop=ALL 等）
#       由 backend/server.js 在 docker run 时传入，请勿在此处弱化。
# 构建：
#   docker build -t in-the-future/ruan-server:latest -f docker/ruan-server.Dockerfile docker
# ============================================================================
FROM alpine:3.20

# 安装仅够“看”的工具（openssl 用于演示密文/解密彩蛋；无 curl/wget，镜像本身断网）
RUN apk add --no-cache openssl

# 创建非 root 用户 ruan（uid 固定，便于授权与审计）
RUN adduser -D -u 1000 ruan

# 预置目录结构（/home/ruan-seed 作为种子仓库；运行时 tmpfs 挂载到 /home/ruan，
# 启动脚本会把它复制过去，从而既保留 seed 内容、又满足“仅自家目录可写”的限制）
WORKDIR /home/ruan-seed
RUN mkdir -p diary projects notes_encrypted .ssh .git

# 拷入种子文件（日记密文 / 项目源码 / 密钥备注 / 公钥记录 / 假 git）
COPY seed/readme.txt          /home/ruan-seed/readme.txt
COPY seed/diary/              /home/ruan-seed/diary/
COPY seed/projects/           /home/ruan-seed/projects/
COPY seed/notes_encrypted/    /home/ruan-seed/notes_encrypted/
COPY seed/.ssh/authorized_keys /home/ruan-seed/.ssh/authorized_keys
COPY seed/.git/               /home/ruan-seed/.git/

# 属主与权限：ruan 拥有自家目录；文件默认只读（配合 --read-only 根）
# 权限：种子目录属主 ruan；目录 700、文件 600，密文 400（只读）。
# 运行时 /home/ruan 是空 tmpfs，由启动脚本复制本目录内容并保留权限。
RUN chown -R ruan:ruan /home/ruan-seed \
 && find /home/ruan-seed -type d -exec chmod 700 {} \; \
 && find /home/ruan-seed -type f -exec chmod 600 {} \; \
 && chmod 600 /home/ruan-seed/.ssh/authorized_keys \
 && find /home/ruan-seed -type f -name '*.enc' -exec chmod 400 {} \;

# 把 seed 打成 rootfs 压缩包，供容器首次启动时解压进 /home/ruan（tmpfs）。
# 这样无需以 root 运行即可还原预置文件，既安全又满足“仅自家目录可写”。
RUN mkdir -p /opt \
 && cd /home/ruan-seed && tar czf /opt/ruan-rootfs.tar.gz . \
 && chown ruan:ruan /opt/ruan-rootfs.tar.gz \
 && chmod 644 /opt/ruan-rootfs.tar.gz

# 默认用户（运行时 server.js 以 -u ruan 启动；启动命令会解压 rootfs 到 /home/ruan）
USER ruan
WORKDIR /home/ruan

# 占位 CMD：实际由后端以 `sh -c 'tar xzf ... && exec sleep 3600'` 启动
CMD ["sh", "-c", "while true; do sleep 3600; done"]
