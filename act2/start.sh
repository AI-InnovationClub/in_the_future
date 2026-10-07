#!/usr/bin/env bash
# 《in the future》 Act II —— 独立版启动脚本（macOS / Linux）
set -e
cd "$(dirname "$0")/backend"

echo "============================================"
echo "  Act II - the lost  (standalone)"
echo "============================================"
echo
echo "  入口:  http://localhost:${PORT:-3000}/gate.html"
echo "  论坛:  http://localhost:${PORT:-3000}/act2.html"
echo
echo "  按 Ctrl+C 停止"
echo

exec node server.js
