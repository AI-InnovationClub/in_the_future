# ============================================================================
# backend 运行镜像（Node.js 20 slim）
# 说明：
#   - 依赖极少（仅 ws）。若离线环境无法 npm install，可将 node_modules 打包
#     进 build 上下文，或参考 README「离线依赖说明」用 vendor 目录。
#   - 本 Dockerfile 的 build context 为“项目根目录”（见 docker-compose.yml），
#     因此可用 backend/ 与 frontend/ 两个目录。
# ============================================================================
FROM node:20-slim

WORKDIR /app
# 先拷贝依赖清单，最大化利用镜像层缓存
COPY backend/package.json ./
# 仅安装生产依赖（锁定版本）
RUN npm install --omit=dev --no-audit --no-fund

# 拷贝后端源码与前端静态文件（单容器自足）
COPY backend/server.js ./
COPY frontend ./frontend

EXPOSE 3000
ENV NODE_ENV=production
CMD ["node", "server.js"]
