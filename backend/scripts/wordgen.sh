#!/bin/bash
# word-pk 官方词库「持续生成」后台进程控制脚本
# 用法：./scripts/wordgen.sh start|stop|pause|resume|status|log [行数]|once
# 说明：start 后是不依赖终端的 nohup 常驻进程，关掉终端也会继续跑；
#       pause 只打一个标志文件，进程会在当前批次结束后停住（保留模型服务不被占满）；
#       stop 优雅退出，当前批次写完后退出；重新 start 会自动续跑。
set -u
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PY="$DIR/.venv/bin/python"
DAEMON="$DIR/scripts/wordgen_daemon.py"
GEN_DIR="${WORDGEN_DIR:-$DIR/wordgen}"
PID_FILE="$GEN_DIR/daemon.pid"
STOP_FLAG="$GEN_DIR/stop.flag"
PAUSE_FLAG="$GEN_DIR/pause.flag"
LOG_FILE="$GEN_DIR/daemon.log"

mkdir -p "$GEN_DIR"

running_pid() {
  local pid
  if [ -f "$PID_FILE" ]; then
    pid="$(cat "$PID_FILE" 2>/dev/null || true)"
    if [ -n "${pid}" ] && kill -0 "${pid}" 2>/dev/null; then
      echo "${pid}"
      return 0
    fi
  fi
  return 1
}

cmd="${1:-status}"

case "$cmd" in
  start)
    if pid="$(running_pid)"; then
      echo "词库生成器已在运行（PID ${pid}）"
      exit 0
    fi
    rm -f "$STOP_FLAG"
    cd "$DIR"
    nohup "$PY" "$DAEMON" >> "$LOG_FILE" 2>&1 &
    sleep 2
    if pid="$(running_pid)"; then
      echo "词库生成器已启动（PID ${pid}），日志：$LOG_FILE"
      echo "刚启动会先构建候选词池（几秒），之后每批约 15~25 秒。"
    else
      echo "启动失败，最近日志："
      tail -n 20 "$LOG_FILE" 2>/dev/null || true
      exit 1
    fi
    ;;

  once)
    cd "$DIR"
    WORDGEN_ONCE=1 "$PY" "$DAEMON" 2>&1 | tee -a "$LOG_FILE"
    exit ${PIPESTATUS[0]}
    ;;

  pause)
    touch "$PAUSE_FLAG"
    if pid="$(running_pid)"; then
      echo "已暂停（PID ${pid}）：当前批次结束后停住，再 resume 继续"
    else
      echo "已打上暂停标记（进程当前没在运行）"
    fi
    ;;

  resume)
    rm -f "$PAUSE_FLAG"
    if pid="$(running_pid)"; then
      echo "已恢复运行（PID ${pid}）"
    else
      echo "已清除暂停标记（进程当前没在运行，可执行 start）"
    fi
    ;;

  stop)
    if ! pid="$(running_pid)"; then
      rm -f "$PID_FILE"
      echo "词库生成器当前没在运行"
      exit 0
    fi
    touch "$STOP_FLAG"
    echo "已发送停止请求（PID ${pid}），等当前批次和模型请求结束（最多约 2 分钟）..."
    for _ in $(seq 1 120); do
      if ! kill -0 "${pid}" 2>/dev/null; then
        rm -f "$PID_FILE" "$STOP_FLAG"
        echo "已停止"
        exit 0
      fi
      sleep 1
    done
    echo "仍在收尾中（PID ${pid}），请稍后用 status 查看"
    ;;

  status)
    cd "$DIR"
    "$PY" "$DAEMON" --status
    ;;

  log)
    lines="${2:-40}"
    if [ -f "$LOG_FILE" ]; then
      tail -n "$lines" "$LOG_FILE"
    else
      echo "还没有日志文件：$LOG_FILE"
    fi
    ;;

  *)
    echo "用法: $0 {start|stop|pause|resume|status|log [行数]|once}"
    exit 1
    ;;
esac