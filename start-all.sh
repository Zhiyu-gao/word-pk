#!/bin/bash
# 一键启动 word-pk：文本模型 Qwen3.5-0.8B(8081) + 视觉模型 Qwen3.5-4B(8082) → 后端 FastAPI(8001) → 前端(5174)
# 多端说明：后端监听 0.0.0.0，同一 Wi-Fi 下的手机（含微信小程序真机调试）可以用电脑的局域网 IP 访问。
set -u
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

LAN_IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)"

echo "== 1/4 启动 Qwen3.5-0.8B 文本模型服务（AI 对战对手，8081）=="
if [ -x "$HOME/mlx-qwen/start-qwen08.sh" ]; then
  "$HOME/mlx-qwen/start-qwen08.sh" || echo "模型启动失败，AI 将使用规则引擎兜底"
else
  echo "未找到 $HOME/mlx-qwen/start-qwen08.sh，请先启动本地模型（默认要求 8081 端口）"
fi

echo "== 2/4 启动 Qwen3.5-4B 视觉模型服务（手写本拍照识别，8082）=="
if [ -x "$HOME/mlx-qwen-vlm/start-qwen-vl.sh" ]; then
  "$HOME/mlx-qwen-vlm/start-qwen-vl.sh" || echo "视觉模型启动失败，手写识别暂不可用（其他功能不受影响）"
else
  echo "未找到 $HOME/mlx-qwen-vlm/start-qwen-vl.sh，手写识别将不可用（可用环境变量 OCR_LLM_BASE_URL 指向远端视觉模型）"
fi

echo "== 3/4 启动后端（端口 8001，监听 0.0.0.0）=="
if curl -sS -m 2 http://127.0.0.1:8001/api/health >/dev/null 2>&1; then
  echo "后端已在运行（如果是旧进程只监听 127.0.0.1，真机访问前请重启它）"
else
  cd "$DIR/backend"
  nohup .venv/bin/python -m uvicorn src.main:app --host 0.0.0.0 --port 8001 > /tmp/wordpk-backend.log 2>&1 &
  for _ in $(seq 1 20); do
    curl -sS -m 2 http://127.0.0.1:8001/api/health >/dev/null 2>&1 && break
    sleep 0.5
  done
  echo "后端已启动: http://127.0.0.1:8001"
fi

echo "== 4/4 启动前端（端口 5174）=="
if curl -sS -m 2 http://127.0.0.1:5174/ >/dev/null 2>&1; then
  echo "前端已在运行"
else
  if [ ! -d "$DIR/frontend/dist" ]; then
    (cd "$DIR/frontend" && npm run build)
  fi
  cd "$DIR/frontend"
  HOST=0.0.0.0 nohup node server.mjs > /tmp/wordpk-frontend.log 2>&1 &
  sleep 1
  echo "前端已启动: http://127.0.0.1:5174"
fi

echo ""
echo "Web 端:   http://127.0.0.1:5174"
if [ -n "$LAN_IP" ]; then
  echo "局域网:   网页 http://$LAN_IP:5174 ｜ 小程序服务器地址 http://$LAN_IP:8001"
else
  echo "局域网 IP 未获取到（可手动执行 ipconfig getifaddr en0 查看）"
fi
echo "微信小程序: 用微信开发者工具导入 $DIR/miniprogram 目录（填测试号即可，详情见 miniprogram/README.md）"
echo ""
curl -sS -m 3 http://127.0.0.1:8001/api/health || true
echo ""